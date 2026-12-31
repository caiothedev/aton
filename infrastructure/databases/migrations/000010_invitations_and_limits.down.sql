REVOKE SELECT (organization_id, site_id, id, type) ON assets FROM aton_processor;
DROP POLICY processor_read ON assets;
DROP TABLE auth.rate_limits;
-- audit() continua escondendo as duas colunas: nenhuma outra tabela as tem.
DROP FUNCTION accept_invitation, find_invitation;
DROP TABLE invitations;
