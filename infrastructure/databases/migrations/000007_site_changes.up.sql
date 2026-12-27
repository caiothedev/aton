-- Avisa a API que algo mudou em uma instalação, para as conexões em tempo real. O
-- aviso só diz onde: quem o recebe relê os dados com as permissões do usuário. Avisos
-- iguais na mesma transação viram um só.
CREATE FUNCTION notify_site_change() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    PERFORM pg_notify('site_changes', NEW.organization_id || '/' || NEW.site_id);
    RETURN NULL;
END
$$;

CREATE TRIGGER notify_change AFTER INSERT OR UPDATE ON latest_readings
FOR EACH ROW EXECUTE FUNCTION notify_site_change();
CREATE TRIGGER notify_change AFTER INSERT OR UPDATE OF acknowledged_at, resolved_at ON alerts
FOR EACH ROW EXECUTE FUNCTION notify_site_change();
CREATE TRIGGER notify_change AFTER INSERT OR UPDATE ON assets
FOR EACH ROW EXECUTE FUNCTION notify_site_change();
