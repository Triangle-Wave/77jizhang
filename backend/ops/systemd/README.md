# 77记账 生产部署、发信配置与每日备份监控指南

## 1. 初始化生产环境随机强密钥与清理测试账号
```bash
# 1) 生成全新随机密钥（替换本地开发示例密钥）
node backend/ops/init-production-env.mjs --domain https://api.你的正式域名.com --out backend/.env

# 2) 编辑 backend/.env 填入邮件服务密钥（推荐阿里云邮件推送 / 腾讯云 SES / Resend，并配置域名 SPF + DKIM + DMARC）
vim backend/.env

# 3) 启动容器并执行数据库迁移
docker compose -f backend/compose.yml up -d
node backend/migrate.mjs

# 4) 清理任何测试管理员或验收账号，随后创建唯一正式管理员账号
docker compose -f backend/compose.yml exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 < backend/ops/clean-test-accounts.sql
```

## 2. 启用 Systemd 每日自动备份与 5 分钟存活监控

将以下单元写入 `/etc/systemd/system/` 并启用：

### `/etc/systemd/system/ledger-backup.service`
```ini
[Unit]
Description=77JiZhang Daily PostgreSQL & Storage Backup
After=docker.service

[Service]
Type=oneshot
Environment=PROJECT_DIR=/opt/77jizhang/backend
Environment=BACKUP_ROOT=/var/backups/77jizhang
Environment=RETENTION_DAYS=30
Environment=REMOTE_SYNC_TARGET=
Environment=ALERT_WEBHOOK_URL=
ExecStart=/bin/bash /opt/77jizhang/backend/ops/backup-ledger.sh
```

### `/etc/systemd/system/ledger-backup.timer`
```ini
[Unit]
Description=Run 77JiZhang Backup Daily at 03:30

[Timer]
OnCalendar=*-*-* 03:30:00
Persistent=true
RandomizedDelaySec=120

[Install]
WantedBy=timers.target
```

### `/etc/systemd/system/ledger-health.service`
```ini
[Unit]
Description=77JiZhang Production Health, Disk & TLS Monitor
After=docker.service

[Service]
Type=oneshot
Environment=PUBLIC_API_URL=http://127.0.0.1:54321
Environment=TLS_DOMAIN=api.你的正式域名.com
Environment=ALERT_WEBHOOK_URL=
ExecStart=/bin/bash /opt/77jizhang/backend/ops/healthcheck-ledger.sh
```

### `/etc/systemd/system/ledger-health.timer`
```ini
[Unit]
Description=Run 77JiZhang Healthcheck Every 5 Minutes

[Timer]
OnBootSec=2min
OnUnitActiveSec=5min

[Install]
WantedBy=timers.target
```

启用命令：
```bash
chmod +x /opt/77jizhang/backend/ops/*.sh
systemctl daemon-reload
systemctl enable --now ledger-backup.timer ledger-health.timer
```

## 3. Release 签名密钥冷备清单（切勿丢失！）
正式版签名密钥已生成于本地未追踪目录 `.gradle/ledger-security/`：
- `.gradle/ledger-security/release-signing.jks`（正式签名证书库）
- `.gradle/ledger-security/keystore.properties`（签名口令与别名）
- `.gradle/ledger-security/asset-material.bin`（Web 资产加密种子）

**务必将以上 3 个文件加密冷备至至少 2 处离线介质（如加密 U 盘 + 密码管理器附件）**。一旦丢失 `release-signing.jks`，后续发版将无法覆盖升级老用户手机上的 `app.jizhang77.ledger`！
