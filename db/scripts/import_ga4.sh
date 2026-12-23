#!/usr/bin/env sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
PROJECT_ROOT=$(CDPATH= cd -- "$SCRIPT_DIR/../.." && pwd)
CSV_FILE="${1:-$PROJECT_ROOT/data/unfold_ga4_events.csv}"

if [ ! -f "$CSV_FILE" ]; then
  echo "Error: CSV dataset not found at: $CSV_FILE" >&2
  exit 1
fi

if [ -f "$PROJECT_ROOT/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$PROJECT_ROOT/.env"
  set +a
fi

PG_USER="${POSTGRES_USER:-unfold_admin}"
PG_DB="${POSTGRES_DB:-unfold}"
PG_RO_USER="${POSTGRES_READONLY_USER:-unfold_reader}"

run_psql() {
  docker compose -f "$PROJECT_ROOT/docker-compose.yaml" exec -T postgres \
    psql -v ON_ERROR_STOP=1 --username "$PG_USER" --dbname "$PG_DB" "$@"
}

echo "[1/5] Applying idempotent Phase 3 schema extensions..."
run_psql < "$PROJECT_ROOT/db/init/05_ga4_schema_extensions.sql"

echo "[2/5] Loading raw GA4 events from $CSV_FILE into raw_ga4_events..."
{
  cat <<'EOSQL'
BEGIN;
CREATE TEMP TABLE tmp_ga4_stage (
    user_id TEXT NOT NULL,
    case_id TEXT NOT NULL,
    event_time TIMESTAMPTZ NOT NULL,
    event_name TEXT NOT NULL,
    device_category TEXT NOT NULL,
    first_user_source TEXT NOT NULL
) ON COMMIT DROP;
\copy tmp_ga4_stage (user_id, case_id, event_time, event_name, device_category, first_user_source) FROM STDIN WITH (FORMAT csv, HEADER true)
EOSQL
  cat "$CSV_FILE"
  printf '\n'
  cat <<'EOSQL'
\.
INSERT INTO raw_ga4_events (
    user_id,
    case_id,
    event_time,
    event_name,
    device_category,
    first_user_source
)
SELECT
    TRIM(user_id),
    TRIM(case_id),
    event_time,
    TRIM(event_name),
    TRIM(device_category),
    TRIM(first_user_source)
FROM tmp_ga4_stage
ON CONFLICT (case_id, event_time, event_name, user_id) DO NOTHING;
COMMIT;
EOSQL
} | run_psql

echo "[3/5] Deriving sequential cohort records for GA4 — Real E-commerce Journey..."
run_psql < "$PROJECT_ROOT/db/scripts/derive_ga4_process.sql"

echo "[4/5] Applying GA4 analytics and ML feature views..."
run_psql < "$PROJECT_ROOT/db/init/06_ga4_views.sql"

echo "[5/5] Refreshing read-only SELECT privileges for $PG_RO_USER..."
run_psql -v ro_user="$PG_RO_USER" <<'EOSQL'
SELECT format('GRANT SELECT ON ALL TABLES IN SCHEMA public TO %I', :'ro_user')
\gexec
EOSQL

echo "GA4 import complete. Summary:"
run_psql -c "SELECT total_raw_events, unique_sessions, unique_users, sessions_with_observed_purchase, sequential_purchase_sessions, observed_non_completion_sessions, sessions_with_skipped_stage, sessions_with_out_of_order_stage FROM vw_ga4_data_quality_diagnostics;"
