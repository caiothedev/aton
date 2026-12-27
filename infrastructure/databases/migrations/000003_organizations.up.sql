-- Organizações, usuários e vínculos. O papel aton_api só enxerga o que o usuário da
-- requisição pode ver: a API informa quem ele é em app.user_id, por transação, e as
-- políticas abaixo decidem. Sem app.user_id, nenhuma linha aparece.

CREATE TABLE organizations (
    -- O mesmo identificador usado nos tópicos MQTT e nas leituras.
    id text PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
    name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Identidade no provedor OIDC. O e-mail pode mudar e não identifica ninguém.
    issuer text NOT NULL,
    subject text NOT NULL,
    email text,
    name text,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (issuer, subject)
);

CREATE TABLE memberships (
    organization_id text NOT NULL REFERENCES organizations ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    role text NOT NULL CHECK (role IN ('owner', 'admin', 'operator', 'viewer')),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, user_id)
);

CREATE INDEX memberships_user_id_idx ON memberships (user_id);

CREATE FUNCTION current_user_id() RETURNS uuid
LANGUAGE sql STABLE
RETURN nullif(current_setting('app.user_id', true), '')::uuid;

-- Papel do usuário atual na organização, ou NULL. SECURITY DEFINER porque é usada
-- pela política da própria tabela memberships.
CREATE FUNCTION current_role_in(organization text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
    SELECT role FROM memberships
    WHERE organization_id = organization AND user_id = current_user_id()
$$;

-- Encontra ou cadastra quem acabou de se autenticar. É a única forma de a API
-- escrever em users.
CREATE FUNCTION sign_in(token_issuer text, token_subject text, token_email text, token_name text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
    found_id uuid;
BEGIN
    SELECT id INTO found_id FROM users
    WHERE issuer = token_issuer AND subject = token_subject
        AND email IS NOT DISTINCT FROM token_email AND name IS NOT DISTINCT FROM token_name;
    IF found_id IS NULL THEN
        INSERT INTO users (issuer, subject, email, name)
        VALUES (token_issuer, token_subject, token_email, token_name)
        ON CONFLICT (issuer, subject) DO UPDATE SET email = excluded.email, name = excluded.name
        RETURNING id INTO found_id;
    END IF;
    RETURN found_id;
END
$$;

-- Cria a organização já com o usuário atual como proprietário.
CREATE FUNCTION create_organization(new_id text, new_name text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
    INSERT INTO organizations (id, name) VALUES (new_id, new_name);
    INSERT INTO memberships (organization_id, user_id, role)
    VALUES (new_id, current_user_id(), 'owner');
END
$$;

CREATE FUNCTION keep_an_owner() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
    -- O bloqueio impede que dois proprietários se removam ao mesmo tempo.
    PERFORM 1 FROM organizations WHERE id = OLD.organization_id FOR UPDATE;
    IF FOUND AND NOT EXISTS (
        SELECT 1 FROM memberships WHERE organization_id = OLD.organization_id AND role = 'owner'
    ) THEN
        RAISE EXCEPTION 'organization % would have no owner', OLD.organization_id
            USING ERRCODE = 'AT001';
    END IF;
    RETURN NULL;
END
$$;

CREATE TRIGGER keep_an_owner AFTER DELETE OR UPDATE ON memberships
FOR EACH ROW WHEN (OLD.role = 'owner') EXECUTE FUNCTION keep_an_owner();

ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;

CREATE POLICY members_read ON organizations FOR SELECT TO aton_api
    USING (current_role_in(id) IS NOT NULL);
CREATE POLICY managers_update ON organizations FOR UPDATE TO aton_api
    USING (current_role_in(id) IN ('owner', 'admin'));

CREATE POLICY members_read ON memberships FOR SELECT TO aton_api
    USING (current_role_in(organization_id) IS NOT NULL);
-- Só um proprietário cria, altera ou remove outro proprietário.
CREATE POLICY managers_insert ON memberships FOR INSERT TO aton_api
    WITH CHECK (
        current_role_in(organization_id) = 'owner'
        OR (current_role_in(organization_id) = 'admin' AND role <> 'owner')
    );
CREATE POLICY managers_update ON memberships FOR UPDATE TO aton_api
    USING (
        current_role_in(organization_id) = 'owner'
        OR (current_role_in(organization_id) = 'admin' AND role <> 'owner')
    );
CREATE POLICY managers_delete ON memberships FOR DELETE TO aton_api
    USING (
        user_id = current_user_id()
        OR current_role_in(organization_id) = 'owner'
        OR (current_role_in(organization_id) = 'admin' AND role <> 'owner')
    );

-- A subconsulta também passa pelas políticas, então só alcança organizações em comum.
CREATE POLICY colleagues_read ON users FOR SELECT TO aton_api
    USING (
        id = current_user_id()
        OR EXISTS (SELECT 1 FROM memberships WHERE memberships.user_id = users.id)
    );

GRANT SELECT, UPDATE (name) ON organizations TO aton_api;
GRANT SELECT, INSERT, UPDATE (role), DELETE ON memberships TO aton_api;
GRANT SELECT ON users TO aton_api;

REVOKE EXECUTE ON FUNCTION current_role_in, sign_in, create_organization, keep_an_owner FROM PUBLIC;
GRANT EXECUTE ON FUNCTION current_role_in, sign_in, create_organization TO aton_api;
