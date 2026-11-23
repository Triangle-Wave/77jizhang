import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { randomBytes, createHmac } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));
const upstream = readFileSync(path.join(root, 'upstream/docker-compose.yml'), 'utf8');
const keep = new Set(['studio', 'api-gw', 'auth', 'rest', 'storage', 'imgproxy', 'meta', 'db']);
const sections = upstream.split(/^volumes:\s*$/m)[0].split(/(?=^  [a-z][a-z0-9-]*:\s*$)/m);
let compose = sections.filter(section => {
  const name = section.match(/^  ([a-z][a-z0-9-]*):/);
  return !name || keep.has(name[1]);
}).map(section => section.startsWith('  imgproxy:')
  ? section.replace('./volumes/storage:/var/lib/storage:z', 'ledger-storage:/var/lib/storage:ro')
  : section).join('').replace('name: supabase', 'name: huiming-ledger')
  .replace(/^    container_name:.*\r?\n/gm, '')
  .replace(/- \$\{API_GW_HTTP_PORT[^\n]+/g, '- "127.0.0.1:${API_GW_HTTP_PORT}:8000"')
  .replace('./volumes/db/data:/var/lib/postgresql/data:Z', 'ledger-db:/var/lib/postgresql/data')
  .replace('./volumes/storage:/var/lib/storage:z', 'ledger-storage:/var/lib/storage')
  .replace(/\.\/volumes\//g, './upstream/volumes/');
compose += '\nvolumes:\n  db-config:\n  ledger-db:\n  ledger-storage:\n';
compose = compose.replace('    image: supabase/postgres:', '    shm_size: 128mb\n    image: supabase/postgres:');
compose = compose.replace('      GOTRUE_JWT_AUD: authenticated', '      GOTRUE_PASSWORD_MIN_LENGTH: 7\n      GOTRUE_JWT_AUD: authenticated');
const appApi = [
  '  app-api:',
  '    image: python:3.12-slim-bookworm',
  '    restart: unless-stopped',
  '    user: "65534:65534"',
  '    command: ["python", "-B", "/srv/app-api.py"]',
  '    environment:',
  '      ANON_KEY: ${ANON_KEY}',
  '      SUPABASE_PUBLIC_URL: ${SUPABASE_PUBLIC_URL}',
  '    volumes:',
  '      - ./app-api.py:/srv/app-api.py:ro',
  '    depends_on:',
  '      rest:',
  '        condition: service_healthy',
  '      storage:',
  '        condition: service_healthy',
].join('\n');
compose = compose.replace(/^  api-gw:/m, appApi+'\n\n  api-gw:');
writeFileSync(path.join(root, 'compose.yml'), compose);
for (const dir of ['snippets', 'functions']) mkdirSync(path.join(root, 'upstream/volumes', dir), { recursive: true });

const envPath = path.join(root, '.env');
if (!existsSync(envPath)) {
  const secret = randomBytes(48).toString('hex');
  const token = role => {
    const enc = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const body = `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({ role, iss: 'supabase', iat: Math.floor(Date.now()/1000), exp: Math.floor(Date.now()/1000)+10*365*86400 })}`;
    return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
  };
  const values = {
    COMPOSE_FILE: 'compose.yml', POSTGRES_PASSWORD: randomBytes(32).toString('hex'), JWT_SECRET: secret,
    ANON_KEY: token('anon'), SERVICE_ROLE_KEY: token('service_role'),
    DASHBOARD_USERNAME: 'huiming', DASHBOARD_PASSWORD: randomBytes(24).toString('base64url'),
    SECRET_KEY_BASE: randomBytes(64).toString('hex'), VAULT_ENC_KEY: randomBytes(16).toString('hex'),
    PG_META_CRYPTO_KEY: randomBytes(32).toString('hex'), REALTIME_DB_ENC_KEY: randomBytes(16).toString('hex'),
    S3_PROTOCOL_ACCESS_KEY_ID: randomBytes(16).toString('hex'), S3_PROTOCOL_ACCESS_KEY_SECRET: randomBytes(32).toString('hex'),
    SUPABASE_PUBLIC_URL: 'http://127.0.0.1:54321', API_EXTERNAL_URL: 'http://127.0.0.1:54321',
    SITE_URL: 'https://appassets.androidplatform.net', API_GW_HTTP_PORT: '54321',
    STUDIO_DEFAULT_ORGANIZATION: '77记账', STUDIO_DEFAULT_PROJECT: '77记账',
    ENABLE_EMAIL_AUTOCONFIRM: 'true', ENABLE_ANONYMOUS_USERS: 'false', ENABLE_PHONE_SIGNUP: 'false',
    JWT_EXPIRY: '3600', GOTRUE_PASSWORD_MIN_LENGTH: '7',
    PGRST_DB_SCHEMAS: 'public,storage,graphql_public',
  };
  let env = readFileSync(path.join(root, '.env.example'), 'utf8');
  for (const [key, value] of Object.entries(values)) {
    const line = new RegExp(`^${key}=.*$`, 'm');
    env = line.test(env) ? env.replace(line, `${key}=${value}`) : `${env}\n${key}=${value}\n`;
  }
  writeFileSync(envPath, env, { mode: 0o600 });
}
if(!/^ADMIN_COOKIE_KEY=/m.test(readFileSync(envPath,'utf8'))){
  writeFileSync(envPath,readFileSync(envPath,'utf8')+'\nADMIN_COOKIE_KEY='+randomBytes(32).toString('hex')+'\n',{mode:0o600});
}
console.log('Supabase self-hosted/v0.8.4 configured. Private credentials: backend/.env');
