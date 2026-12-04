#!/usr/bin/env bash
set -euo pipefail
LINE="15 3 * * * /home/morph/aurora-pg/backup.sh >> /home/morph/aurora-pg/backup.log 2>&1"
(crontab -l 2>/dev/null | grep -v aurora-pg/backup.sh || true; echo "${LINE}") | crontab -
echo "backup cron installed"
crontab -l | grep aurora-pg
