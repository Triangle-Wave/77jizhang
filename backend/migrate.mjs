import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));
function sql(query) {
  const result = spawnSync('docker', ['compose','exec','-T','db','psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-At'],
    { cwd: root, input: query, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr || result.error?.message);
  return result.stdout.trim();
}
sql('create table if not exists public.ledger_schema_migrations(name text primary key, applied_at timestamptz not null default now()); revoke all on public.ledger_schema_migrations from anon,authenticated;');
for (const name of readdirSync(path.join(root,'migrations')).filter(name=>/^\d+.*\.sql$/.test(name)).sort()) {
  if (sql(`select count(*) from public.ledger_schema_migrations where name='${name}'`) === '1') continue;
  const source = readFileSync(path.join(root,'migrations',name),'utf8');
  sql(source.replace(/commit;\s*$/, `insert into public.ledger_schema_migrations(name) values('${name}');\ncommit;`));
  console.log(`Applied ${name}`);
}
