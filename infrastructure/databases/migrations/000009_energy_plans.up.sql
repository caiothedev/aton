-- Planos de uso da bateria. O serviço energy-planner calcula e grava; quem opera a
-- instalação aprova ou cancela pela API. Nenhum plano vira comando para equipamentos.

CREATE TABLE energy_plans (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id text NOT NULL,
    site_id text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
    -- Um plano cujo prazo acabou também expirou, mesmo que ninguém tenha mudado esta
    -- coluna: quem lê compara ends_at.
    status text NOT NULL DEFAULT 'proposed'
        CHECK (status IN ('proposed', 'approved', 'cancelled', 'expired')),
    model_version text NOT NULL,
    currency text NOT NULL,
    -- Do plano e da estratégia de referência.
    costs jsonb NOT NULL,
    inputs jsonb NOT NULL,
    forecasts jsonb NOT NULL,
    intervals jsonb NOT NULL,
    -- A última decisão de uma pessoa.
    decided_at timestamptz,
    decided_by uuid REFERENCES users,
    FOREIGN KEY (organization_id, site_id) REFERENCES sites ON DELETE CASCADE
);

-- Um plano novo expira o anterior, então só há um à espera de decisão.
CREATE UNIQUE INDEX energy_plans_proposed_idx ON energy_plans (organization_id, site_id)
WHERE status = 'proposed';
CREATE INDEX energy_plans_site_idx ON energy_plans (organization_id, site_id, created_at DESC, id DESC);

-- A última tentativa de planejar cada instalação e, se não houve plano, o que faltou.
CREATE TABLE planning_checks (
    organization_id text NOT NULL,
    site_id text NOT NULL,
    -- NULL enquanto nenhuma tentativa terminou.
    checked_at timestamptz,
    next_check_at timestamptz NOT NULL,
    problems text[] NOT NULL DEFAULT '{}',
    PRIMARY KEY (organization_id, site_id),
    FOREIGN KEY (organization_id, site_id) REFERENCES sites ON DELETE CASCADE
);

-- Só o que uma pessoa decide vai para a auditoria.
CREATE TRIGGER audit AFTER UPDATE OF decided_at ON energy_plans
FOR EACH ROW EXECUTE FUNCTION audit('plan', 'id');

ALTER TABLE energy_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE planning_checks ENABLE ROW LEVEL SECURITY;

CREATE POLICY members_read ON energy_plans FOR SELECT TO aton_api
    USING (current_role_in(organization_id) IS NOT NULL);
CREATE POLICY operators_decide ON energy_plans FOR UPDATE TO aton_api
    USING (
        current_role_in(organization_id) IN ('owner', 'admin', 'operator')
        AND status IN ('proposed', 'approved')
    )
    WITH CHECK (decided_by = current_user_id() AND status IN ('approved', 'cancelled'));
CREATE POLICY members_read ON planning_checks FOR SELECT TO aton_api
    USING (current_role_in(organization_id) IS NOT NULL);
GRANT SELECT, UPDATE (status, decided_at, decided_by) ON energy_plans TO aton_api;
GRANT SELECT ON planning_checks TO aton_api;

CREATE POLICY planner_all ON energy_plans TO aton_planner USING (true);
CREATE POLICY planner_all ON planning_checks TO aton_planner USING (true);
CREATE POLICY planner_read ON sites FOR SELECT TO aton_planner USING (true);
CREATE POLICY planner_read ON assets FOR SELECT TO aton_planner USING (true);
CREATE POLICY planner_read ON tariffs FOR SELECT TO aton_planner USING (true);
CREATE POLICY planner_read ON latest_readings FOR SELECT TO aton_planner USING (true);
GRANT SELECT, INSERT, DELETE, UPDATE (status) ON energy_plans TO aton_planner;
GRANT SELECT, INSERT, UPDATE ON planning_checks TO aton_planner;
GRANT SELECT ON sites, assets, tariffs, latest_readings, solar_hourly, load_hourly TO aton_planner;
