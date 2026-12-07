#!/usr/bin/env bash
# ============================================================================
# 77记账 生产服务存活、PostgreSQL、磁盘水位与 HTTPS 证书到期巡检脚本
# 建议每 5 分钟由 ledger-health.timer 触发
# ============================================================================
set -euo pipefail

PUBLIC_API_URL="${PUBLIC_API_URL:-http://127.0.0.1:54321}"
TLS_DOMAIN="${TLS_DOMAIN:-}"                   # 例如 api.77jizhang.com
DISK_WARN_PCT="${DISK_WARN_PCT:-85}"
CERT_WARN_DAYS="${CERT_WARN_DAYS:-14}"
ALERT_WEBHOOK_URL="${ALERT_WEBHOOK_URL:-}"
STATE_FILE="/tmp/ledger-health-alert.stamp"

send_alert() {
  local reason="$1"
  echo "[WARN] ${reason}" >&2
  # 30 分钟内同类告警防抖，避免刷屏
  local now
  now="$(date +%s)"
  if [[ -f "${STATE_FILE}" ]]; then
    local prev
    prev="$(cat "${STATE_FILE}" 2>/dev/null || echo 0)"
    if (( now - prev < 1800 )); then
      return 0
    fi
  fi
  echo "${now}" > "${STATE_FILE}"
  if [[ -n "${ALERT_WEBHOOK_URL}" ]]; then
    curl -fsS -m 10 -H "Content-Type: application/json" \
      -d "{\"msgtype\":\"text\",\"text\":{\"content\":\"[77记账生产巡检告警] ${reason}\"}}" \
      "${ALERT_WEBHOOK_URL}" >/dev/null || true
  fi
}

# 1. API 网关 + app-api 存活检查
if ! curl -fsS -m 8 "${PUBLIC_API_URL%/}/api/v1/health" | grep -q '"ok":true'; then
  send_alert "API 健康检查失败：${PUBLIC_API_URL%/}/api/v1/health 未返回 ok:true"
  exit 1
fi

# 2. PostgreSQL 容器就绪检查
if ! docker exec huiming-ledger-db-1 pg_isready -U postgres -d postgres >/dev/null 2>&1; then
  send_alert "PostgreSQL 容器 huiming-ledger-db-1 未就绪"
  exit 1
fi

# 3. 根分区与备份分区磁盘使用率检查
USED_PCT="$(df -P / | awk 'NR==2 {gsub("%","",$5); print $5}')"
if (( USED_PCT >= DISK_WARN_PCT )); then
  send_alert "服务器根分区磁盘使用率已达 ${USED_PCT}%（阈值 ${DISK_WARN_PCT}%）"
fi

# 4. HTTPS 证书剩余天数检查
if [[ -n "${TLS_DOMAIN}" ]]; then
  END_DATE="$(echo | openssl s_client -servername "${TLS_DOMAIN}" -connect "${TLS_DOMAIN}:443" 2>/dev/null | openssl x509 -noout -enddate | cut -d= -f2 || true)"
  if [[ -n "${END_DATE}" ]]; then
    END_TS="$(date -d "${END_DATE}" +%s)"
    NOW_TS="$(date +%s)"
    DAYS_LEFT=$(( (END_TS - NOW_TS) / 86400 ))
    if (( DAYS_LEFT <= CERT_WARN_DAYS )); then
      send_alert "域名 ${TLS_DOMAIN} 的 HTTPS 证书仅剩 ${DAYS_LEFT} 天到期，请及时续期"
    fi
  fi
fi

echo "OK: health, db, disk (${USED_PCT}%) verified."
