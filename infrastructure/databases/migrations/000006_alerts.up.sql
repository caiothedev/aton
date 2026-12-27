-- Alertas e eventos de domínio. O serviço alert-monitor abre e resolve alertas; quem
-- opera a instalação os reconhece pela API; o outbox-relay publica os eventos.

-- Última mensagem recusada de cada equipamento. Só o alert-monitor a acessa.
CREATE TABLE latest_rejections (
    organization_id text NOT NULL,
    site_id text NOT NULL,
    asset_id text NOT NULL,
    rejected_at timestamptz NOT NULL,
    reason text NOT NULL,
    PRIMARY KEY (organization_id, site_id, asset_id)
);

CREATE TABLE alerts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id text NOT NULL,
    site_id text NOT NULL,
    asset_id text NOT NULL,
    rule text NOT NULL,
    severity text NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
    -- Reconhecer não depende da resolução: um alerta já resolvido ainda pode ser visto
    -- e reconhecido por alguém.
    status text NOT NULL GENERATED ALWAYS AS (CASE
        WHEN resolved_at IS NOT NULL THEN 'resolved'
        WHEN acknowledged_at IS NOT NULL THEN 'acknowledged'
        ELSE 'open'
    END) STORED,
    -- O valor e o limite no momento da abertura.
    details jsonb NOT NULL,
    opened_at timestamptz NOT NULL DEFAULT now(),
    acknowledged_at timestamptz,
    acknowledged_by uuid REFERENCES users,
    -- Desde quando a condição não ocorre. O alerta só é resolvido depois de um tempo
    -- assim, para um valor que oscila no limite não abrir vários.
    clear_since timestamptz,
    resolved_at timestamptz,
    FOREIGN KEY (organization_id, site_id, asset_id) REFERENCES assets ON DELETE CASCADE
);

-- No máximo um alerta ativo por equipamento e regra: avaliar de novo não duplica.
CREATE UNIQUE INDEX alerts_active_idx ON alerts (organization_id, site_id, asset_id, rule)
WHERE resolved_at IS NULL;
CREATE INDEX alerts_organization_idx ON alerts (organization_id, opened_at DESC, id DESC);

-- Mensagens à espera de publicação, gravadas na transação da mudança que descrevem e
-- apagadas depois que o Redpanda as confirma.
CREATE TABLE outbox (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    topic text NOT NULL,
    message_key text NOT NULL,
    message jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION utc_text(instant timestamptz) RETURNS text
LANGUAGE sql STABLE
RETURN to_char(instant AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"');

-- Contrato: packages/contracts/schemas/alert-event.v1.schema.json.
CREATE FUNCTION publish_alert_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
    transitions text[] := '{}';
    transition text;
BEGIN
    IF TG_OP = 'INSERT' THEN
        transitions := ARRAY['alert.opened'];
    ELSE
        IF OLD.acknowledged_at IS NULL AND NEW.acknowledged_at IS NOT NULL THEN
            transitions := transitions || 'alert.acknowledged'::text;
        END IF;
        IF OLD.resolved_at IS NULL AND NEW.resolved_at IS NOT NULL THEN
            transitions := transitions || 'alert.resolved'::text;
        END IF;
    END IF;
    FOREACH transition IN ARRAY transitions LOOP
        INSERT INTO outbox (topic, message_key, message) VALUES (
            'alert.events',
            NEW.organization_id || '/' || NEW.site_id || '/' || NEW.asset_id,
            jsonb_build_object(
                'event_id', gen_random_uuid(),
                'event_type', transition,
                'schema_version', 1,
                'occurred_at', utc_text(now()),
                'organization_id', NEW.organization_id,
                'site_id', NEW.site_id,
                'asset_id', NEW.asset_id,
                'correlation_id', NEW.id,
                'payload', jsonb_strip_nulls(jsonb_build_object(
                    'alert_id', NEW.id,
                    'rule', NEW.rule,
                    'severity', NEW.severity,
                    'status', NEW.status,
                    'opened_at', utc_text(NEW.opened_at),
                    'acknowledged_at', utc_text(NEW.acknowledged_at),
                    'acknowledged_by', NEW.acknowledged_by,
                    'resolved_at', utc_text(NEW.resolved_at),
                    'details', NEW.details
                ))
            )
        );
    END LOOP;
    RETURN NULL;
END
$$;
REVOKE EXECUTE ON FUNCTION publish_alert_event FROM PUBLIC;

CREATE TRIGGER publish_event AFTER INSERT OR UPDATE ON alerts
FOR EACH ROW EXECUTE FUNCTION publish_alert_event();
-- Só o que uma pessoa faz vai para a auditoria.
CREATE TRIGGER audit AFTER UPDATE OF acknowledged_at ON alerts
FOR EACH ROW EXECUTE FUNCTION audit('alert', 'id');

ALTER TABLE alerts ENABLE ROW LEVEL SECURITY;
CREATE POLICY members_read ON alerts FOR SELECT TO aton_api
    USING (current_role_in(organization_id) IS NOT NULL);
CREATE POLICY operators_acknowledge ON alerts FOR UPDATE TO aton_api
    USING (current_role_in(organization_id) IN ('owner', 'admin', 'operator'))
    WITH CHECK (acknowledged_by = current_user_id());
GRANT SELECT, UPDATE (acknowledged_at, acknowledged_by) ON alerts TO aton_api;

CREATE POLICY monitor_all ON alerts TO aton_monitor USING (true);
CREATE POLICY monitor_read ON assets FOR SELECT TO aton_monitor USING (true);
CREATE POLICY monitor_read ON latest_readings FOR SELECT TO aton_monitor USING (true);
CREATE POLICY monitor_read ON device_credentials FOR SELECT TO aton_monitor USING (true);
GRANT SELECT, INSERT, UPDATE (clear_since, resolved_at) ON alerts TO aton_monitor;
GRANT SELECT, INSERT, UPDATE ON latest_rejections TO aton_monitor;
GRANT SELECT ON assets, latest_readings TO aton_monitor;
GRANT SELECT (organization_id, site_id, asset_id, revoked_at) ON device_credentials TO aton_monitor;

GRANT SELECT, DELETE ON outbox TO aton_relay;

-- Corrige um deadlock: a auditoria roda antes e deixa em organizations o bloqueio da
-- chave estrangeira, que conflita com FOR UPDATE. Com duas saídas simultâneas, cada
-- uma esperava a outra. FOR NO KEY UPDATE convive com ele e ainda serializa as saídas.
CREATE OR REPLACE FUNCTION keep_an_owner() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
    PERFORM 1 FROM organizations WHERE id = OLD.organization_id FOR NO KEY UPDATE;
    IF FOUND AND NOT EXISTS (
        SELECT 1 FROM memberships WHERE organization_id = OLD.organization_id AND role = 'owner'
    ) THEN
        RAISE EXCEPTION 'organization % would have no owner', OLD.organization_id
            USING ERRCODE = 'AT001';
    END IF;
    RETURN NULL;
END
$$;
