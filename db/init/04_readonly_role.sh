#!/bin/sh
set -eu

RO_USER="${POSTGRES_READONLY_USER:-unfold_reader}"
RO_PASS="${POSTGRES_READONLY_PASSWORD:?POSTGRES_READONLY_PASSWORD must be set}"

psql -v ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" \
  --dbname "$POSTGRES_DB" \
  -v ro_user="$RO_USER" \
  -v ro_pass="$RO_PASS" <<'EOSQL'
SELECT format('CREATE ROLE %I WITH LOGIN PASSWORD %L', :'ro_user', :'ro_pass')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'ro_user')
\gexec

SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE', :'ro_user', :'ro_pass')
\gexec

SELECT format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), :'ro_user')
\gexec

SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'ro_user')
\gexec

SELECT format('GRANT SELECT ON ALL TABLES IN SCHEMA public TO %I', :'ro_user')
\gexec

SELECT format('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO %I', :'ro_user')
\gexec
EOSQL
