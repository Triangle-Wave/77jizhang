#!/usr/bin/env node
/**
 * Generate cryptographically strong production secrets into backend/.env.production
 * Usage:
 *   node backend/ops/init-production-env.mjs --domain https://api.77jizhang.com [--out backend/.env.production]
 */
import { createHmac, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const opsDir = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(opsDir, '..');

const args = process.argv.slice(2);
function readArg(flag, fallback = '') {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1].trim() : fallback;
}

const domain = readArg('--domain', 'https://api.77jizhang.com').replace(/\/+$/, '');
if (!domain.startsWith('https://')) {
  console.error('Error: --domain must start with https:// for Release builds.');
  process.exit(1);
}
const outFile = path.resolve(readArg('--out', path.join(backendDir, '.env.production')));
if (existsSync(outFile) && !args.includes('--force')) {
  console.error(`Refusing to overwrite existing ${outFile} without --force`);
  process.exit(1);
}

const jwtSecret = randomBytes(48).toString('hex');
function signSupabaseJwt(role) {
  const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const payload = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
    role,
    iss: 'supabase',
    iat: now,
    exp: now + 10 * 365 * 86400,
  })}`;
  const sig = createHmac('sha256', jwtSecret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

const replacements = {
  POSTGRES_PASSWORD: randomBytes(32).toString('hex'),
  JWT_SECRET: jwtSecret,
  ANON_KEY: signSupabaseJwt('anon'),
  SERVICE_ROLE_KEY: signSupabaseJwt('service_role'),
  ADMIN_COOKIE_KEY: randomBytes(32).toString('hex'),
  VIP_WEBHOOK_SECRET: randomBytes(32).toString('hex'),
  DASHBOARD_USERNAME: 'jizhang77_ops',
  DASHBOARD_PASSWORD: randomBytes(24).toString('base64url'),
  SECRET_KEY_BASE: randomBytes(48).toString('base64'),
  REALTIME_DB_ENC_KEY: randomBytes(8).toString('hex'),
  VAULT_ENC_KEY: randomBytes(16).toString('hex'),
  PG_META_CRYPTO_KEY: randomBytes(32).toString('hex'),
  S3_PROTOCOL_ACCESS_KEY_ID: randomBytes(16).toString('hex'),
  S3_PROTOCOL_ACCESS_KEY_SECRET: randomBytes(32).toString('hex'),
  SUPABASE_PUBLIC_URL: domain,
  API_EXTERNAL_URL: `${domain}/auth/v1`,
};

let content = readFileSync(path.join(backendDir, '.env.production.example'), 'utf8');
for (const [key, val] of Object.entries(replacements)) {
  const re = new RegExp(`^${key}=.*$`, 'm');
  content = re.test(content) ? content.replace(re, `${key}=${val}`) : `${content}\n${key}=${val}\n`;
}

writeFileSync(outFile, content, { mode: 0o600 });
console.log(`Generated production environment at: ${outFile}`);
console.log('Next steps: configure RESEND_API_KEY or SMTP_* credentials, copy to backend/.env on production server, and run docker compose up -d && node backend/migrate.mjs');
