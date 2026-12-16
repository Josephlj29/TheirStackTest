-- Add lookup and profile types without changing existing searches. Apply once before saving real runs.
BEGIN;
INSERT INTO scr."T_Proveedor" ("Codigo","Nombre","UrlBase","UsuarioCreacion","UsuarioModificacion")
VALUES ('peopledatalabs','People Data Labs','https://api.peopledatalabs.com','carga.inicial','carga.inicial'),
       ('lusha','Lusha','https://api.lusha.com','carga.inicial','carga.inicial')
ON CONFLICT ("Codigo") DO NOTHING;
INSERT INTO scr."T_ConsultaTipo" ("Codigo","Nombre","Endpoint","IdProveedor","UsuarioCreacion","UsuarioModificacion")
SELECT p."Codigo" || '.persona', 'Perfil profesional (' || p."Nombre" || ')',
  CASE WHEN p."Codigo"='lusha' THEN '/v3/contacts/search' ELSE '/v5/person/enrich' END, p."Id",'carga.inicial','carga.inicial'
FROM scr."T_Proveedor" p WHERE p."Codigo" IN ('peopledatalabs','lusha')
ON CONFLICT ("Codigo") DO NOTHING;
COMMIT;
