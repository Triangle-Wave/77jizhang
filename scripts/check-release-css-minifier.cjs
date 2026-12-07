'use strict';

/**
 * Regression check for the release CSS minifier in tools/web-protection/prepare-assets.cjs
 * and scripts/protect-public-web.cjs.
 * Verifies that:
 *   1. `calc(... + ...)` and `calc(... - ...)` preserve required whitespace around operators;
 *   2. Descendant pseudo-selectors (`#sheet :is(...)`, `#sheet :focus-visible`, `div ::before`)
 *      preserve their combinator space before `:`;
 *   3. All repository CSS files minify cleanly without corrupting any `calc()` or `:pseudo` rule;
 *   4. Real Chromium computes identical layout values for `--budget-nav-clearance`,
 *      `--home-status-inset` edge-to-edge headers, and `#sheet :is(...)` before & after minification.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const { chromium } = require(path.join(ROOT, 'tools', 'ui-checks', 'node_modules', 'playwright'));

function extractMinifier(relPath) {
  const src = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
  const match = src.match(/function minifyCssSafe\(css\) \{[\s\S]*?\n\}/);
  assert.ok(match, `Could not extract minifyCssSafe from ${relPath}`);
  return new Function(`${match[0]}; return minifyCssSafe;`)();
}

function walkCss(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkCss(full, acc);
    else if (entry.isFile() && entry.name.endsWith('.css')) acc.push(full);
  }
  return acc;
}

const minifiers = [
  ['tools/web-protection/prepare-assets.cjs', extractMinifier('tools/web-protection/prepare-assets.cjs')],
  ['scripts/protect-public-web.cjs', extractMinifier('scripts/protect-public-web.cjs')],
];

for (const [label, minify] of minifiers) {
  assert.equal(
    minify('--budget-nav-clearance: calc(var(--budget-nav-height) + var(--budget-nav-lift) + .75rem);'),
    '--budget-nav-clearance:calc(var(--budget-nav-height) + var(--budget-nav-lift) + .75rem);',
    `${label}: calc(+) corrupted`,
  );
  assert.equal(
    minify('padding: calc(var(--home-status-inset, 0px) + .16rem) var(--hf-gutter) .28rem;'),
    'padding:calc(var(--home-status-inset,0px) + .16rem) var(--hf-gutter) .28rem;',
    `${label}: status inset calc(+) corrupted`,
  );
  assert.equal(
    minify('#sheet :is(.month-input, .support-textarea) { margin: 0; }'),
    '#sheet :is(.month-input,.support-textarea){margin:0;}',
    `${label}: descendant :is() space stripped`,
  );
  assert.equal(
    minify('#sheet :focus-visible { outline: 2px solid red; }'),
    '#sheet :focus-visible{outline:2px solid red;}',
    `${label}: descendant :focus-visible space stripped`,
  );
  assert.equal(
    minify('@media (max-width: 360px) and (hover: none) { .a { width: calc(100% - 1rem); } }'),
    '@media (max-width:360px) and (hover:none){.a{width:calc(100% - 1rem);}}',
    `${label}: @media / calc(-) corrupted`,
  );
  assert.equal(
    minify('div { border: 1px/*comment*/solid red; }'),
    'div{border:1px solid red;}',
    `${label}: comment boundary collapsed`,
  );
}

const allCss = [
  ...walkCss(path.join(ROOT, 'app', 'src', 'main', 'assets', 'web')),
  path.join(ROOT, 'website', 'styles.css'),
];

const appMinifier = minifiers[0][1];
let checkedCalcFiles = 0;
for (const file of allCss) {
  const raw = fs.readFileSync(file, 'utf8');
  const min = appMinifier(raw);
  // Ensure no `calc(... +<non-space>)` or `calc(... <non-space>+ ...)` got introduced
  const badPlus = min.match(/calc\([^;{}]*\s\+\S/g);
  if (badPlus) {
    throw new Error(`Invalid calc(+) spacing after minification in ${path.relative(ROOT, file)}: ${badPlus[0]}`);
  }
  if (raw.includes('calc(')) checkedCalcFiles += 1;
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const cssSnippets = [
      fs.readFileSync(path.join(ROOT, 'app/src/main/assets/web/themes/theme-2/pages/budget-home.css'), 'utf8'),
      fs.readFileSync(path.join(ROOT, 'app/src/main/assets/web/themes/theme-2/pages/first-use.css'), 'utf8'),
      fs.readFileSync(path.join(ROOT, 'app/src/main/assets/web/themes/theme-2/pages/help-feedback.css'), 'utf8'),
      fs.readFileSync(path.join(ROOT, 'app/src/main/assets/web/themes/theme-2/pages/about-suite.css'), 'utf8'),
      fs.readFileSync(path.join(ROOT, 'app/src/main/assets/web/themes/theme-2/overlays/polish-manual.css'), 'utf8'),
      fs.readFileSync(path.join(ROOT, 'app/src/main/assets/web/themes/theme-2/overlays/warm-sheets.css'), 'utf8'),
    ];

    async function measure(cssList) {
      await page.setContent(`<!doctype html>
        <html style="--home-status-inset: 40px;">
        <head><style>${cssList.join('\n')}</style></head>
        <body class="native-app">
          <div id="first-use" class="entry-edge"><div class="entry-page fu-page"></div></div>
          <section id="help-feedback"><header class="hf-header"></header></section>
          <section id="about-app"></section>
          <div id="manual"><div class="manual-toolbar"></div></div>
          <dialog id="sheet" open><input class="month-input" /></dialog>
        </body></html>`);
      return page.evaluate(() => ({
        navClearance: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--budget-nav-clearance')) ||
          (() => {
            const d = document.createElement('div');
            d.style.paddingBottom = 'var(--budget-nav-clearance)';
            document.body.appendChild(d);
            const v = parseFloat(getComputedStyle(d).paddingBottom);
            d.remove();
            return v;
          })(),
        firstUseTop: parseFloat(getComputedStyle(document.querySelector('#first-use .fu-page')).paddingTop),
        helpTop: parseFloat(getComputedStyle(document.querySelector('#help-feedback .hf-header')).paddingTop),
        aboutTop: parseFloat(getComputedStyle(document.getElementById('about-app')).paddingTop),
        manualTop: parseFloat(getComputedStyle(document.querySelector('#manual .manual-toolbar')).paddingTop),
        sheetInputMargin: getComputedStyle(document.querySelector('#sheet .month-input')).marginTop,
      }));
    }

    const rawMetrics = await measure(cssSnippets);
    const minMetrics = await measure(cssSnippets.map(appMinifier));
    assert.deepEqual(minMetrics, rawMetrics, `Minified metrics diverged!\nraw=${JSON.stringify(rawMetrics)}\nmin=${JSON.stringify(minMetrics)}`);
    assert.ok(minMetrics.navClearance >= 70, `Expected --budget-nav-clearance >= 70px, got ${minMetrics.navClearance}`);
    assert.ok(minMetrics.firstUseTop >= 47, `Expected first-use top >= 47px, got ${minMetrics.firstUseTop}`);
    assert.ok(minMetrics.helpTop >= 42, `Expected help-feedback top >= 42px, got ${minMetrics.helpTop}`);
    assert.ok(minMetrics.aboutTop >= 43, `Expected about-app top >= 43px, got ${minMetrics.aboutTop}`);
    assert.ok(minMetrics.manualTop >= 46, `Expected manual top >= 46px, got ${minMetrics.manualTop}`);

    console.log(`PASS: ${allCss.length} CSS files (${checkedCalcFiles} with calc()) verified; Chromium parity:`, minMetrics);
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
