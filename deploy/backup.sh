#!/usr/bin/env bash
# Nightly custom-format dump of the Aurora register. Stored next to Postgres,
# outside any web root. Checksums let you prove a dump was not altered.
set -euo pipefail

ROOT="${HOME}/aurora-pg"
export PATH="${ROOT}/env/bin:${PATH}"
BACKUP_DIR="${ROOT}/backups"
KEEP_DAYS=90
STAMP=$(date -u +%Y-%m-%dT%H%MZ)
PWFILE="${ROOT}/.pw"

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

if [[ ! -f "${PWFILE}" ]]; then
  echo "missing ${PWFILE}" >&2
  exit 1
fi

export PGPASSWORD
PGPASSWORD=$(tr -d '\n' < "${PWFILE}")

pg_isready -h 127.0.0.1 -p 5432 -q

DUMP="${BACKUP_DIR}/aurora-${STAMP}.dump"
pg_dump -h 127.0.0.1 -U aurora -d aurora --format=custom --file="${DUMP}"
chmod 600 "${DUMP}"
sha256sum "${DUMP}" >> "${BACKUP_DIR}/checksums.sha256"

find "${BACKUP_DIR}" -name 'aurora-*.dump' -mtime +"${KEEP_DAYS}" -delete
echo "backed up ${DUMP}"
