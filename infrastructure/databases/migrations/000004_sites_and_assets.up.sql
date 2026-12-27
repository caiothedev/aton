-- Instalações, equipamentos, credenciais, tarifas e auditoria. O isolamento segue o
-- da migração anterior: membros leem, proprietários e administradores escrevem.

-- Telemetria anterior ao cadastro ganha uma organização sem membros, para que
-- ninguém assuma as leituras criando uma organização com o mesmo identificador.
INSERT INTO organizations (id, name)
SELECT organization_id, organization_id FROM (
    SELECT organization_id FROM battery_readings
    UNION SELECT organization_id FROM grid_readings
    UNION SELECT organization_id FROM load_readings
    UNION SELECT organization_id FROM solar_readings
) AS readings
ON CONFLICT DO NOTHING;

CREATE TABLE sites (
    organization_id text NOT NULL REFERENCES organizations ON DELETE CASCADE,
    id text NOT NULL CHECK (id ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
    name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    timezone text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, id)
);

COMMENT ON COLUMN sites.timezone IS 'Nome IANA, usado na apresentação e nas tarifas';

CREATE TABLE assets (
    organization_id text NOT NULL,
    site_id text NOT NULL,
    id text NOT NULL CHECK (id ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
    type text NOT NULL CHECK (type IN (
        'SOLAR_ARRAY', 'SOLAR_INVERTER', 'BATTERY_SYSTEM', 'SMART_METER', 'GRID_CONNECTION', 'ENERGY_LOAD'
    )),
    name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    -- Sem leitura há mais tempo que isto, o equipamento é tratado como atrasado.
    stale_after_seconds integer NOT NULL DEFAULT 300 CHECK (stale_after_seconds BETWEEN 1 AND 604800),
    -- Limites operacionais. Os campos de cada tipo são validados pela API.
    configuration jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(configuration) = 'object'),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, site_id, id),
    FOREIGN KEY (organization_id, site_id) REFERENCES sites ON DELETE CASCADE
);

-- O EMQX consulta esta tabela a cada conexão. A senha é aleatória, de 192 bits; por
-- isso um hash rápido basta.
CREATE TABLE device_credentials (
    organization_id text NOT NULL,
    site_id text NOT NULL,
    asset_id text NOT NULL,
    username text NOT NULL UNIQUE
        GENERATED ALWAYS AS (organization_id || '/' || site_id || '/' || asset_id) STORED,
    password_hash text NOT NULL,
    salt text NOT NULL,
    changed_at timestamptz NOT NULL DEFAULT now(),
    revoked_at timestamptz,
    PRIMARY KEY (organization_id, site_id, asset_id),
    FOREIGN KEY (organization_id, site_id, asset_id) REFERENCES assets ON DELETE CASCADE
);

-- Uma tarifa vale de valid_from até a próxima da mesma instalação.
CREATE TABLE tariffs (
    organization_id text NOT NULL,
    site_id text NOT NULL,
    valid_from date NOT NULL,
    name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    -- Preços fora dos períodos.
    import_price_per_kwh numeric(12, 6) NOT NULL CHECK (import_price_per_kwh >= 0),
    export_price_per_kwh numeric(12, 6) NOT NULL CHECK (export_price_per_kwh >= 0),
    periods jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(periods) = 'array'),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, site_id, valid_from),
    FOREIGN KEY (organization_id, site_id) REFERENCES sites ON DELETE CASCADE
);

CREATE TABLE audit_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    organization_id text NOT NULL REFERENCES organizations ON DELETE CASCADE,
    occurred_at timestamptz NOT NULL DEFAULT now(),
    -- NULL quando a mudança não veio da API.
    user_id uuid REFERENCES users,
    request_id text,
    action text NOT NULL,
    target text NOT NULL,
    -- Só os campos que mudaram, cada um com "before" e "after".
    changes jsonb NOT NULL
);

CREATE INDEX audit_events_organization_idx ON audit_events (organization_id, id DESC);

-- Registra a mudança na mesma transação que a fez. Argumentos: o nome do recurso e as
-- colunas que o identificam dentro da organização.
CREATE FUNCTION audit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
    hidden CONSTANT text[] := ARRAY['password_hash', 'salt', 'username', 'created_at'];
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

CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON organizations
FOR EACH ROW EXECUTE FUNCTION audit('organization', 'id');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON memberships
FOR EACH ROW EXECUTE FUNCTION audit('member', 'user_id');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON sites
FOR EACH ROW EXECUTE FUNCTION audit('site', 'id');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON assets
FOR EACH ROW EXECUTE FUNCTION audit('asset', 'site_id', 'id');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON device_credentials
FOR EACH ROW EXECUTE FUNCTION audit('credential', 'site_id', 'asset_id');
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON tariffs
FOR EACH ROW EXECUTE FUNCTION audit('tariff', 'site_id', 'valid_from');

ALTER TABLE sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE device_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE tariffs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY members_read ON sites FOR SELECT TO aton_api
    USING (current_role_in(organization_id) IS NOT NULL);
CREATE POLICY managers_insert ON sites FOR INSERT TO aton_api
    WITH CHECK (current_role_in(organization_id) IN ('owner', 'admin'));
CREATE POLICY managers_update ON sites FOR UPDATE TO aton_api
    USING (current_role_in(organization_id) IN ('owner', 'admin'));

CREATE POLICY members_read ON assets FOR SELECT TO aton_api
    USING (current_role_in(organization_id) IS NOT NULL);
CREATE POLICY managers_insert ON assets FOR INSERT TO aton_api
    WITH CHECK (current_role_in(organization_id) IN ('owner', 'admin'));
CREATE POLICY managers_update ON assets FOR UPDATE TO aton_api
    USING (current_role_in(organization_id) IN ('owner', 'admin'));

CREATE POLICY members_read ON device_credentials FOR SELECT TO aton_api
    USING (current_role_in(organization_id) IS NOT NULL);
CREATE POLICY managers_insert ON device_credentials FOR INSERT TO aton_api
    WITH CHECK (current_role_in(organization_id) IN ('owner', 'admin'));
CREATE POLICY managers_update ON device_credentials FOR UPDATE TO aton_api
    USING (current_role_in(organization_id) IN ('owner', 'admin'));
CREATE POLICY active_only ON device_credentials FOR SELECT TO aton_emqx
    USING (revoked_at IS NULL);

CREATE POLICY members_read ON tariffs FOR SELECT TO aton_api
    USING (current_role_in(organization_id) IS NOT NULL);
CREATE POLICY managers_insert ON tariffs FOR INSERT TO aton_api
    WITH CHECK (current_role_in(organization_id) IN ('owner', 'admin'));
CREATE POLICY managers_update ON tariffs FOR UPDATE TO aton_api
    USING (current_role_in(organization_id) IN ('owner', 'admin'));
CREATE POLICY managers_delete ON tariffs FOR DELETE TO aton_api
    USING (current_role_in(organization_id) IN ('owner', 'admin'));

CREATE POLICY managers_read ON audit_events FOR SELECT TO aton_api
    USING (current_role_in(organization_id) IN ('owner', 'admin'));

GRANT SELECT, INSERT, UPDATE (name, timezone) ON sites TO aton_api;
GRANT SELECT, INSERT, UPDATE (name, stale_after_seconds, configuration) ON assets TO aton_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON tariffs TO aton_api;
GRANT SELECT ON audit_events TO aton_api;
-- A API grava o hash, mas não consegue lê-lo de volta.
GRANT SELECT (organization_id, site_id, asset_id, changed_at, revoked_at),
    INSERT (organization_id, site_id, asset_id, password_hash, salt),
    UPDATE (password_hash, salt, changed_at, revoked_at)
    ON device_credentials TO aton_api;
GRANT SELECT (username, password_hash, salt, revoked_at) ON device_credentials TO aton_emqx;

REVOKE EXECUTE ON FUNCTION audit FROM PUBLIC;
