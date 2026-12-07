'use strict';

/**
 * Produces obfuscated, comment-stripped production bundles for public web surfaces
 * (`website/` and `backend/pwa/`) into `output/protected-web/` without modifying
 * editable development sources.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const OBFUSCATOR_MODULE = path.join(ROOT, 'tools', 'web-protection', 'node_modules', 'javascript-obfuscator');
if (!fs.existsSync(OBFUSCATOR_MODULE)) {
  throw new Error('Missing tools/web-protection/node_modules. Run: npm ci --prefix tools/web-protection --ignore-scripts');
}
const JavaScriptObfuscator = require(OBFUSCATOR_MODULE);

const OUTPUT_ROOT = path.join(ROOT, 'output', 'protected-web');

function minifyCssSafe(css) {
  let out = '';
  let i = 0;
  let quote = '';
  while (i < css.length) {
    const ch = css[i];
    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < css.length) {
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
      while (i + 1 < css.length && !(css[i] === '*' && css[i + 1] === '/')) i += 1;
      i += 2;
      if (out.length > 0 && !/[\s{:;,}(]/.test(out[out.length - 1])) out += ' ';
      continue;
    }
    if (/\s/.test(ch)) {
      if (out.length > 0 && !/[\s{:;,}(]/.test(out[out.length - 1])) out += ' ';
      i += 1;
      continue;
    }
    if (/[{;},)]/.test(ch) && out.endsWith(' ')) out = out.slice(0, -1);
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

function protectDirectory(srcDir, dstDir, surfaceName) {
  if (!fs.existsSync(srcDir)) return 0;
  fs.mkdirSync(dstDir, { recursive: true });
  let count = 0;
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.name.endsWith('.map') || entry.name.endsWith('.md')) continue;
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      count += protectDirectory(srcPath, dstPath, `${surfaceName}/${entry.name}`);
      continue;
    }
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (ext === '.js') {
      const raw = fs.readFileSync(srcPath, 'utf8');
      const seed = (crypto.createHash('sha256').update(`${surfaceName}/${entry.name}:${raw}`).digest().readUInt32BE(0) & 0x7fffffff) || 1;
      const prefix = `_w${crypto.createHash('sha256').update(`${surfaceName}/${entry.name}`).digest('hex').slice(0, 4)}_`;
      const obf = JavaScriptObfuscator.obfuscate(raw, {
        target: 'browser-no-eval',
        seed,
        compact: true,
        simplify: true,
        renameGlobals: false,
        renameProperties: false,
        identifierNamesGenerator: 'hexadecimal',
        identifiersPrefix: prefix,
        stringArray: true,
        stringArrayThreshold: 0.8,
        stringArrayEncoding: ['base64'],
        stringArrayRotate: true,
        stringArrayShuffle: true,
        stringArrayIndexShift: true,
        stringArrayCallsTransform: true,
        stringArrayCallsTransformThreshold: 0.5,
        stringArrayWrappersCount: 2,
        stringArrayWrappersChainedCalls: true,
        stringArrayWrappersType: 'function',
        disableConsoleOutput: true,
        selfDefending: true,
        sourceMap: false,
      }).getObfuscatedCode();
      new vm.Script(obf, { filename: `${surfaceName}/${entry.name}` });
      fs.writeFileSync(dstPath, obf, 'utf8');
      count += 1;
    } else if (ext === '.css') {
      fs.writeFileSync(dstPath, minifyCssSafe(fs.readFileSync(srcPath, 'utf8')), 'utf8');
      count += 1;
    } else if (ext === '.html') {
      fs.writeFileSync(dstPath, minifyHtmlSafe(fs.readFileSync(srcPath, 'utf8')), 'utf8');
      count += 1;
    } else {
      fs.copyFileSync(srcPath, dstPath);
      count += 1;
    }
  }
  return count;
}

fs.rmSync(OUTPUT_ROOT, { recursive: true, force: true });
const websiteFiles = protectDirectory(path.join(ROOT, 'website'), path.join(OUTPUT_ROOT, 'website'), 'website');
const pwaFiles = protectDirectory(path.join(ROOT, 'backend', 'pwa'), path.join(OUTPUT_ROOT, 'pwa'), 'pwa');
process.stdout.write(`Protected public web bundles -> ${OUTPUT_ROOT} (website: ${websiteFiles} files, pwa: ${pwaFiles} files)\n`);
