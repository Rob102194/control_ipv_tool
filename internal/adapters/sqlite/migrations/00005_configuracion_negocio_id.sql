-- +goose Up
-- Identidad estable de esta BD (a qué negocio pertenece). La genera la
-- aplicación al arrancar si está vacía y no vuelve a cambiar: separa los
-- backups de varios negocios y evita restaurar los de otro.
ALTER TABLE configuracion ADD COLUMN negocio_id VARCHAR(36) NOT NULL DEFAULT '';

-- +goose Down
ALTER TABLE configuracion DROP COLUMN negocio_id;
