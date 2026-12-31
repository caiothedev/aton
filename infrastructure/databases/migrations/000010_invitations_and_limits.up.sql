-- Convites por e-mail, limites de tentativas compartilhados entre instâncias da API e o
-- tipo dos equipamentos para o processador conferir as leituras.

-- Apagado ao ser aceito ou cancelado: a auditoria guarda o que aconteceu. O banco só tem
-- o hash do token; o próprio só existe no e-mail.
CREATE TABLE invitations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id text NOT NULL REFERENCES organizations ON DELETE CASCADE,
    email text NOT NULL CHECK (email = lower(email) AND length(email) BETWEEN 3 AND 254),
    role text NOT NULL CHECK (role IN ('owner', 'admin', 'operator', 'viewer')),
    token_hash bytea NOT NULL UNIQUE,
    invited_by uuid REFERENCES users ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    -- Convidar de novo troca o convite anterior.
    UNIQUE (organization_id, email)
);

ALTER TABLE invitations ENABLE ROW LEVEL SECURITY;
CREATE POLICY managers_read ON invitations FOR SELECT TO aton_api
    USING (current_role_in(organization_id) IN ('owner', 'admin'));
-- Como nos vínculos, só um proprietário lida com outro.
CREATE POLICY managers_insert ON invitations FOR INSERT TO aton_api
    WITH CHECK (
        invited_by = current_user_id()
        AND (
            current_role_in(organization_id) = 'owner'
            OR (current_role_in(organization_id) = 'admin' AND role <> 'owner')
        )
    );
CREATE POLICY managers_update ON invitations FOR UPDATE TO aton_api
    USING (
        current_role_in(organization_id) = 'owner'
        OR (current_role_in(organization_id) = 'admin' AND role <> 'owner')
    )
    WITH CHECK (
        invited_by = current_user_id()
        AND (
            current_role_in(organization_id) = 'owner'
            OR (current_role_in(organization_id) = 'admin' AND role <> 'owner')
        )
    );
CREATE POLICY managers_delete ON invitations FOR DELETE TO aton_api
    USING (
        current_role_in(organization_id) = 'owner'
        OR (current_role_in(organization_id) = 'admin' AND role <> 'owner')
    );
GRANT SELECT (id, organization_id, email, role, invited_by, created_at, expires_at),
    INSERT (organization_id, email, role, token_hash, invited_by, expires_at),
    UPDATE (role, token_hash, invited_by, created_at, expires_at),
    DELETE
    ON invitations TO aton_api;

-- O convite de um token, para quem o recebeu ver antes de aceitar.
CREATE FUNCTION find_invitation(hash bytea)
RETURNS TABLE (organization_id text, organization_name text, email text, role text, expires_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
    SELECT o.id, o.name, i.email, i.role, i.expires_at
    FROM invitations i JOIN organizations o ON o.id = i.organization_id
    WHERE i.token_hash = hash AND i.expires_at > now()
$$;

-- Torna o usuário atual membro e apaga o convite. Um membro mantém o papel que já tem.
-- Não exige o e-mail confirmado: só quem recebe e-mails naquele endereço tem o token, e
-- por isso aceitar também o confirma.
CREATE FUNCTION accept_invitation(hash bytea) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
    invitation invitations;
BEGIN
    -- O bloqueio faz um segundo aceite simultâneo não encontrar mais o convite.
    SELECT * INTO invitation FROM invitations
    WHERE token_hash = hash AND expires_at > now() FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'invitation not found' USING ERRCODE = 'AT002';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM users WHERE id = current_user_id() AND lower(email) = invitation.email
    ) THEN
        RAISE EXCEPTION 'invitation belongs to another e-mail' USING ERRCODE = 'AT003';
    END IF;
    INSERT INTO memberships (organization_id, user_id, role)
    VALUES (invitation.organization_id, current_user_id(), invitation.role)
    ON CONFLICT DO NOTHING;
    DELETE FROM invitations WHERE id = invitation.id;
    UPDATE auth.users SET email_verified = true
    WHERE lower(email) = invitation.email AND NOT email_verified;
    RETURN invitation.organization_id;
END
$$;

REVOKE EXECUTE ON FUNCTION find_invitation, accept_invitation FROM PUBLIC;
GRANT EXECUTE ON FUNCTION find_invitation, accept_invitation TO aton_api;

-- Igual à da migração 4, mas também esconde o hash e quem convidou, que já é o autor.
CREATE OR REPLACE FUNCTION audit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
    hidden CONSTANT text[] := ARRAY[
        'password_hash', 'salt', 'username', 'created_at', 'token_hash', 'invited_by'
    ];
    before jsonb := '{}';
    after jsonb := '{}';
    changed jsonb;
    organization text;
BEGIN
    IF TG_OP <> 'INSERT' THEN before := to_jsonb(OLD); END IF;
    IF TG_OP <> 'DELETE' THEN after := to_jsonb(NEW); END IF;
    organization := coalesce(
        after ->> 'organization_id', before ->> 'organization_id', after ->> 'id', before ->> 'id'
    );
    -- Apagar a organização inteira leva junto a auditoria dela.
    IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM organizations WHERE id = organization) THEN
        RETURN NULL;
    END IF;
    SELECT coalesce(jsonb_object_agg(key, jsonb_build_object('before', before -> key, 'after', after -> key)), '{}')
    INTO changed
    FROM (SELECT jsonb_object_keys(before || after) AS key) AS keys
    WHERE before -> key IS DISTINCT FROM after -> key
        AND key <> 'organization_id' AND key <> ALL (hidden);
    IF changed = '{}' THEN RETURN NULL; END IF;

    INSERT INTO audit_events (organization_id, user_id, request_id, action, target, changes)
    SELECT organization, current_user_id(), nullif(current_setting('app.request_id', true), ''),
        TG_ARGV[0] || CASE TG_OP WHEN 'INSERT' THEN '.created' WHEN 'UPDATE' THEN '.updated' ELSE '.deleted' END,
        string_agg((before || after) ->> key, '/' ORDER BY position),
        changed
    FROM unnest(TG_ARGV[1:]) WITH ORDINALITY AS keys (key, position);
    RETURN NULL;
END
$$;
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON invitations
FOR EACH ROW EXECUTE FUNCTION audit('invitation', 'email');

-- Tentativas em uma janela de tempo. A chave é um HMAC: a tabela não guarda e-mails nem
-- endereços. Perder as contagens em uma queda do banco é aceitável, daí UNLOGGED.
CREATE UNLOGGED TABLE auth.rate_limits (
    key text PRIMARY KEY,
    count integer NOT NULL,
    expires_at timestamptz NOT NULL
);
CREATE INDEX rate_limits_expires_at_idx ON auth.rate_limits (expires_at);
GRANT SELECT, INSERT, UPDATE, DELETE ON auth.rate_limits TO aton_auth;

-- O processador recusa a leitura de um tipo diferente do cadastrado.
CREATE POLICY processor_read ON assets FOR SELECT TO aton_processor USING (true);
GRANT SELECT (organization_id, site_id, id, type) ON assets TO aton_processor;
