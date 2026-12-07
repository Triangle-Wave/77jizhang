'use strict';

const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const [sourceArgument, outputArgument, mode, materialPath, proofPath] = process.argv.slice(2);
if (!sourceArgument || !outputArgument || !['debug', 'release'].includes(mode)) {
  throw new Error('Usage: node prepare-assets.cjs <source-assets> <generated-output> <debug|release>');
}
const source = path.resolve(sourceArgument);
const output = path.resolve(outputArgument);
const buildRoot = path.resolve(source, '../../..', 'build');

// Build cleanup is restricted to an explicit generated output directory, never the source tree.
const allowedOutput = output.includes(`${path.sep}generated${path.sep}ledgerAssets${path.sep}`) ||
  new RegExp(`[\\\\/]generated[\\\\/]assets[\\\\/]prepare[A-Za-z0-9]+LedgerAssets$`).test(output);
if (!allowedOutput || !output.startsWith(buildRoot + path.sep) ||
    output === source || source.startsWith(output + path.sep) || output.startsWith(source + path.sep)) {
  throw new Error(`Output must be a separate generated/ledgerAssets/<variant> directory: ${source} -> ${output}`);
}


const EXCLUDED_WEB_DOC_EXTS = new Set(['.md', '.markdown', '.map', '.ts', '.mts']);

function shouldExcludeWebEntry(relPosix, isRelease) {
  if (!relPosix.startsWith('web/')) return false;
  const ext = path.posix.extname(relPosix).toLowerCase();
  if (EXCLUDED_WEB_DOC_EXTS.has(ext)) return true;
  if (isRelease && path.posix.basename(relPosix).startsWith('.')) return true;
  return false;
}

// fs.cpSync aborts natively on Windows paths containing non-ASCII characters (seen on
// Node 22.22.3), so copy the plain files and folders under assets/ explicitly.
function copyTree(from, to, relPrefix = '') {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const relPosix = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    if (shouldExcludeWebEntry(relPosix, mode === 'release')) continue;
    const sourcePath = path.join(from, entry.name);
    const targetPath = path.join(to, entry.name);
    if (entry.isDirectory()) copyTree(sourcePath, targetPath, relPosix);
    else if (entry.isFile()) fs.copyFileSync(sourcePath, targetPath);
    else throw new Error(`Unsupported asset entry: ${sourcePath}`);
  }
}

function walkFiles(dir, relPrefix = '', acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) walkFiles(full, rel, acc);
    else if (entry.isFile()) acc.push({ full, rel });
  }
  return acc;
}

function minifyCssSafe(css) {
  let out = '';
  let i = 0;
  const len = css.length;
  let quote = '';
  while (i < len) {
    const ch = css[i];
    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < len) {
        out += css[i + 1];
        i += 2;
        continue;
      }
      if (ch === quote) quote = '';
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '/' && css[i + 1] === '*') {
      i += 2;
      while (i + 1 < len && !(css[i] === '*' && css[i + 1] === '/')) i += 1;
      i += 2;
      if (out.length > 0 && !/[\s{:;,}(]/.test(out[out.length - 1])) {
        out += ' ';
      }
      continue;
    }
    if (ch === ' ' || ch === '\r' || ch === '\n' || ch === '\t' || ch === '\f') {
      // Preserve whitespace after `+`, `-`, `*`, `/`, `>`, `~`, `)` so calc()/min()/max()/selectors stay spec-valid.
      if (out.length > 0 && !/[\s{:;,}(]/.test(out[out.length - 1])) {
        out += ' ';
      }
      i += 1;
      continue;
    }
    // Never trim space before `:` (descendant pseudo-selectors like `#sheet :is(...)` / `#sheet :focus-visible`),
    // `(` (`@media (...) and (...)`), or `+`/`-` inside `calc()`.
    if (/[{;},)]/.test(ch) && out.endsWith(' ')) {
      out = out.slice(0, -1);
    }
    out += ch;
    i += 1;
  }
  return out.trim();
}

function minifyHtmlSafe(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

function deriveSeed(relPosix, content) {
  const digest = crypto.createHash('sha256').update('77-ledger-obf-v2:').update(relPosix).update(':').update(content).digest();
  const raw = digest.readUInt32BE(0) & 0x7fffffff;
  return raw === 0 ? 1 : raw;
}

function deriveShortPrefix(relPosix) {
  const hex = crypto.createHash('sha256').update('77-prefix:').update(relPosix).digest('hex').slice(0, 4);
  return `_h${hex}_`;
}

function hmacHex(key, relPosix, bytes) {
  const mac = crypto.createHmac('sha256', key);
  mac.update('77L-WEB-V1\0', 'utf8');
  mac.update(relPosix, 'utf8');
  mac.update('\0', 'utf8');
  mac.update(bytes);
  return mac.digest('hex');
}

fs.rmSync(output, { recursive: true, force: true });
copyTree(source, output);
const repoRoot = path.resolve(source, '../../../..');
fs.copyFileSync(path.join(repoRoot, 'LICENSE'), path.join(output, 'licenses', 'project-license.txt'));

{
  const pyCandidates = [process.env.LEDGER_PYTHON, 'python', 'python3'].filter(Boolean);
  const packScript = path.join(repoRoot, 'scripts', 'package-theme-packs.py');
  const scriptArgs = [
    packScript,
    '--source-web', path.join(source, 'web'),
    '--generated-web', path.join(output, 'web'),
    '--packs-out', path.join(repoRoot, 'backend', 'theme-packs'),
    '--cache-dir', path.join(repoRoot, '.gradle', 'theme-pack-cache'),
  ];
  let ran = false;
  let lastErr = null;
  for (const pyBin of pyCandidates) {
    try {
      execFileSync(pyBin, scriptArgs, { stdio: 'inherit' });
      ran = true;
      break;
    } catch (err) {
      lastErr = err;
      if (err && err.code === 'ENOENT') continue;
      throw err;
    }
  }
  if (!ran) throw lastErr || new Error('Python interpreter not found for package-theme-packs.py');
}

if (mode === 'release') {
  const material = fs.readFileSync(materialPath);
  if (material.length !== 64) throw new Error('Invalid release asset material');
  const master = Buffer.from(material.subarray(0, 32).map((b, i) => b ^ material[i + 32]));
  const derive = label => crypto.createHmac('sha256', master).update(label).digest();
  const cipherKey = derive('77L-CIPHER-V2'), sealKey = derive('77L-SEAL-V2'), nonceKey = derive('77L-NONCE-V2');
  const plainDigests = Object.create(null);
  const JavaScriptObfuscator = require('javascript-obfuscator');
  fs.copyFileSync(
    path.join(__dirname, 'LICENSE.javascript-obfuscator.BSD'),
    path.join(output, 'web', 'vendor', 'javascript-obfuscator-LICENSE.txt'),
  );

  const webRoot = path.join(output, 'web');
  const allWebFiles = walkFiles(webRoot, 'web').sort((a, b) => a.rel.localeCompare(b.rel));

  let jsCount = 0;
  let cssCount = 0;
  let rawJsBytes = 0;
  let obfJsBytes = 0;

  // Top-level functions, window namespaces and object property names form the cross-script
  // and Java bridge contract across index.html; obfuscating all local scopes, IIFE internals,
  // constants and string arrays protects implementation logic without breaking WebView calls.
  const RESERVED_GLOBALS = [
    '^LedgerNative$', '^LedgerUi$', '^LedgerUI$', '^PermissionUi$',
    '^LedgerThemes$', '^CloudAccount$', '^PlanSavings$', '^LedgerVip$',
    '^LedgerLiveFx$', '^LedgerSupport$', '^LedgerBooks$', '^LedgerEnhancements$',
    '^AccountProfile$', '^LedgerRecovery$', '^ThemeTwoAbout$', '^LedgerAssetCfo$',
    '^LedgerThemePacks$', '^LedgerLegal$', '^LedgerEmailAuth$',
    '^LedgerHaptics$', '^FluidMotion$', '^window$', '^document$', '^native$',
  ];

  for (const item of allWebFiles) {
    if (item.rel.startsWith('web/vendor/')) continue;
    const ext = path.posix.extname(item.rel).toLowerCase();
    if (ext === '.js') {
      const original = fs.readFileSync(item.full, 'utf8');
      rawJsBytes += Buffer.byteLength(original, 'utf8');
      const transformed = JavaScriptObfuscator.obfuscate(original, {
        target: 'browser-no-eval',
        seed: deriveSeed(item.rel, original),
        compact: true,
        simplify: true,
        renameGlobals: false,
        renameProperties: false,
        identifierNamesGenerator: 'hexadecimal',
        identifiersPrefix: deriveShortPrefix(item.rel),
        stringArray: true,
        stringArrayThreshold: 0.75,
        stringArrayEncoding: ['base64'],
        stringArrayRotate: true,
        stringArrayShuffle: true,
        stringArrayIndexShift: true,
        stringArrayCallsTransform: true,
        stringArrayCallsTransformThreshold: 0.5,
        stringArrayWrappersCount: 2,
        stringArrayWrappersChainedCalls: true,
        stringArrayWrappersType: 'function',
        splitStrings: false,
        numbersToExpressions: false,
        controlFlowFlattening: false,
        deadCodeInjection: false,
        selfDefending: false,
        debugProtection: false,
        disableConsoleOutput: true,
        sourceMap: false,
        reservedNames: RESERVED_GLOBALS,
      }).getObfuscatedCode();
      new vm.Script(transformed, { filename: item.rel });
      fs.writeFileSync(item.full, transformed, 'utf8');
      obfJsBytes += Buffer.byteLength(transformed, 'utf8');
      jsCount += 1;
    } else if (ext === '.css') {
      const original = fs.readFileSync(item.full, 'utf8');
      const minified = minifyCssSafe(original);
      fs.writeFileSync(item.full, minified, 'utf8');
      cssCount += 1;
    } else if (ext === '.html') {
      const original = fs.readFileSync(item.full, 'utf8');
      const minified = minifyHtmlSafe(original);
      fs.writeFileSync(item.full, minified, 'utf8');
    }
  }

  // Seal every packaged file under web/ with keyed HMAC-SHA256 verified by C++ JNI at runtime.
  // Note: avoid leading dot so Android aapt2 default ignoreAssetsPattern does not strip the seal file.
  const SEAL_REL = 'web/asset-seal.manifest';
  const finalWebFiles = walkFiles(webRoot, 'web')
    .filter((f) => f.rel !== SEAL_REL)
    .sort((a, b) => a.rel.localeCompare(b.rel));
  const records = [];
  const masterMac = crypto.createHmac('sha256', sealKey);
  masterMac.update(`77L-MASTER-V1\0${finalWebFiles.length}\0`, 'utf8');
  for (const item of finalWebFiles) {
    let bytes = fs.readFileSync(item.full);
    if (/\.(js|css)$/.test(item.rel) || item.rel === 'web/index.html') {
      const digest = crypto.createHash('sha256').update(bytes).digest();
      plainDigests[item.rel] = digest.toString('hex');
      const nonce = crypto.createHmac('sha256', nonceKey).update(item.rel).update('\0').update(digest).digest().subarray(0, 12);
      const cipher = crypto.createCipheriv('chacha20', cipherKey, Buffer.concat([Buffer.alloc(4), nonce]));
      bytes = Buffer.concat([Buffer.from('77W2'), nonce, cipher.update(bytes), cipher.final()]);
      fs.writeFileSync(item.full, bytes);
    }
    const mac = hmacHex(sealKey, item.rel, bytes);
    records.push(`${mac} ${item.rel}`);
    masterMac.update(`${mac}:${item.rel}\n`, 'utf8');
  }
  const sealContent = `#77SEAL1 ${finalWebFiles.length} ${masterMac.digest('hex')}\n${records.join('\n')}\n`;
  fs.writeFileSync(path.join(webRoot, 'asset-seal.manifest'), sealContent, 'utf8');
  fs.mkdirSync(path.dirname(proofPath), { recursive: true });
  fs.writeFileSync(proofPath, JSON.stringify(plainDigests));

  process.stdout.write(
    `Protected release web assets: ${jsCount} JS (${rawJsBytes} -> ${obfJsBytes} bytes), ${cssCount} CSS minified, ${finalWebFiles.length} files sealed.\n`,
  );
}
