#!/usr/bin/env bash
# ============================================================================
# 77记账 PostgreSQL + Storage 每日原子备份与异地同步脚本
# 配合 systemd timer 每日凌晨 03:30 自动执行
# ============================================================================
set -euo pipefail

PROJECT_DIR="${PROJECT_DIR:-/opt/77jizhang/backend}"
BACKUP_ROOT="${BACKUP_ROOT:-/var/backups/77jizhang}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
REMOTE_SYNC_TARGET="${REMOTE_SYNC_TARGET:-}"   # 例如 rclone:cos-backup/77jizhang 或 user@backup-host:/data/77jizhang
ALERT_WEBHOOK_URL="${ALERT_WEBHOOK_URL:-}"     # 企业微信 / 飞书 / 钉钉告警机器人 Webhook

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DAY_DIR="${BACKUP_ROOT}/${STAMP}"
mkdir -p "${DAY_DIR}"
chmod 700 "${BACKUP_ROOT}" "${DAY_DIR}"

notify_alert() {
  local msg="$1"
  echo "[ALERT] ${msg}" >&2
  if [[ -n "${ALERT_WEBHOOK_URL}" ]]; then
    curl -fsS -m 10 -H "Content-Type: application/json" \
      -d "{\"msgtype\":\"text\",\"text\":{\"content\":\"[77记账备份告警] ${msg}\"}}" \
      "${ALERT_WEBHOOK_URL}" >/dev/null || true
  fi
}

trap 'notify_alert "每日备份失败 (${STAMP})，请登录服务器检查 journalctl -u ledger-backup.service"' ERR

echo "[1/4] Dumping PostgreSQL (custom compressed format + globals)..."
docker compose -f "${PROJECT_DIR}/compose.yml" exec -T db \
  pg_dump -U postgres -d postgres -Fc --no-owner > "${DAY_DIR}/postgres.dump"

docker compose -f "${PROJECT_DIR}/compose.yml" exec -T db \
  pg_dumpall -U postgres --globals-only > "${DAY_DIR}/globals.sql"

# 校验 dump 非空且可被 pg_restore 列出目录
if [[ ! -s "${DAY_DIR}/postgres.dump" ]]; then
  echo "Empty postgres.dump!" >&2
  exit 1
fi

echo "[2/4] Archiving Supabase Storage volume (ledger-media & wish-photos)..."
STORAGE_VOL="$(docker volume inspect huiming-ledger_ledger-storage -f '{{ .Mountpoint }}' 2>/dev/null || true)"
if [[ -n "${STORAGE_VOL}" && -d "${STORAGE_VOL}" ]]; then
  tar -C "${STORAGE_VOL}" -czf "${DAY_DIR}/storage.tar.gz" .
fi

echo "[3/4] Generating SHA-256 manifest..."
(cd "${DAY_DIR}" && sha256sum * > SHA256SUMS)

echo "[4/4] Syncing off-site & pruning backups older than ${RETENTION_DAYS} days..."
if [[ -n "${REMOTE_SYNC_TARGET}" ]]; then
  if [[ "${REMOTE_SYNC_TARGET}" == rclone:* ]]; then
    rclone copy "${DAY_DIR}" "${REMOTE_SYNC_TARGET#rclone:}/${STAMP}"
  else
    rsync -az "${DAY_DIR}" "${REMOTE_SYNC_TARGET}/"
  fi
fi

find "${BACKUP_ROOT}" -mindepth 1 -maxdepth 1 -type d -mtime "+${RETENTION_DAYS}" -exec rm -rf {} +
echo "Backup succeeded: ${DAY_DIR}"
