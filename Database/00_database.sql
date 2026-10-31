CREATE ROLE gestion WITH LOGIN PASSWORD 'cambia_esta_clave';

CREATE DATABASE gestion_equipos
  WITH OWNER = gestion
       ENCODING = 'UTF8'
       TEMPLATE = template0;

ALTER DATABASE gestion_equipos SET timezone TO 'America/Tijuana';
