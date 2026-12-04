#!/usr/bin/env bash
# Installs Postgres 16 in /home/morph/aurora-pg (no sudo, no Docker).
# Listens only on 127.0.0.1:5432 so it is not on the public internet.
set -euo pipefail

ROOT="${HOME}/aurora-pg"
PREFIX="${ROOT}/env"
DATA="${ROOT}/data"
PWFILE="${ROOT}/.pw"
SCHEMA="${ROOT}/schema.sql"
PASSWORD="${POSTGRES_PASSWORD:?POSTGRES_PASSWORD must be set}"

mkdir -p "${ROOT}"
umask 077
printf '%s\n' "${PASSWORD}" > "${PWFILE}"
chmod 600 "${PWFILE}"

export MAMBA_ROOT_PREFIX="${HOME}/.local/micromamba"
MICROMAMBA="${HOME}/.local/bin/micromamba"

if [[ ! -x "${MICROMAMBA}" ]]; then
  mkdir -p "${HOME}/.local/bin" "${MAMBA_ROOT_PREFIX}"
  curl -Ls https://micro.mamba.pm/api/micromamba/linux-64/latest | tar -xvj -C /tmp bin/micromamba
  mv /tmp/bin/micromamba "${MICROMAMBA}"
  chmod +x "${MICROMAMBA}"
fi

if [[ ! -x "${PREFIX}/bin/postgres" ]]; then
  "${MICROMAMBA}" create -y -p "${PREFIX}" -c conda-forge postgresql=16
fi

export PATH="${PREFIX}/bin:${PATH}"

if [[ ! -f "${DATA}/PG_VERSION" ]]; then
  initdb -D "${DATA}" --locale=C.UTF-8 --encoding=UTF8 --auth-local=trust --auth-host=scram-sha-256
  cat >> "${DATA}/postgresql.conf" <<'EOF'
listen_addresses = 'localhost'
port = 5432
logging_collector = on
log_directory = 'log'
log_filename = 'postgresql-%Y-%m-%d.log'
log_statement = 'mod'
log_connections = on
log_disconnections = on
EOF
  cat > "${DATA}/pg_hba.conf" <<'EOF'
local   all             all                                     trust
host    all             all             127.0.0.1/32            scram-sha-256
host    all             all             ::1/128                 scram-sha-256
EOF
fi

cat > "${ROOT}/start.sh" <<EOF
#!/usr/bin/env bash
set -euo pipefail
export PATH="${PREFIX}/bin:\$PATH"
if pg_isready -h 127.0.0.1 -p 5432 -q; then
  exit 0
fi
pg_ctl -D "${DATA}" -l "${ROOT}/pg.log" start
EOF
chmod 700 "${ROOT}/start.sh"

"${ROOT}/start.sh"
for _ in 1 2 3 4 5 6 7 8 9 10; do
  pg_isready -h 127.0.0.1 -p 5432 -q && break
  sleep 1
done
pg_isready -h 127.0.0.1 -p 5432 -q

psql -d postgres -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aurora') THEN
    CREATE ROLE aurora LOGIN PASSWORD '${PASSWORD}';
  ELSE
    ALTER ROLE aurora WITH LOGIN PASSWORD '${PASSWORD}';
  END IF;
END
\$\$;
SELECT 'CREATE DATABASE aurora OWNER aurora'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'aurora')\\gexec
GRANT ALL PRIVILEGES ON DATABASE aurora TO aurora;
SQL

psql -d aurora -v ON_ERROR_STOP=1 -f "${SCHEMA}"
psql -d aurora -v ON_ERROR_STOP=1 -c "GRANT ALL ON ALL TABLES IN SCHEMA public TO aurora;"
psql -d aurora -v ON_ERROR_STOP=1 -c "GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO aurora;"
psql -d aurora -v ON_ERROR_STOP=1 -c "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO aurora;"
psql -d aurora -v ON_ERROR_STOP=1 -c "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO aurora;"

# Start on reboot, without touching the other sites' cron jobs.
CRON_LINE="@reboot sleep 25 && ${ROOT}/start.sh"
(crontab -l 2>/dev/null | grep -v "${ROOT}/start.sh" || true; echo "${CRON_LINE}") | crontab -

echo "READY"
psql -d aurora -c "\\dt"
