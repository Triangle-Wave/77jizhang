'use strict';

window.ThemeTwoAutoRules = (() => {
  const GENERIC_MERCHANTS = new Set(['未填写商户', '微信支付', '微信红包', '转账', '扫二维码付款', '二维码收款']);
  const CORPORATE_RE = /(有限责任公司|股份有限公司|有限公司|分公司|管理中心|信息科技|网络科技|电子商务|餐饮管理|商贸|个体工商户|特约商户)/;

  const SVG = {
    flowArrow: '<svg width="16" height="10" viewBox="0 0 18 10" fill="none" aria-hidden="true"><path d="M1 5h14M12 1.5L15.5 5 12 8.5" stroke="var(--t2-accent)" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    shortArrow: '<svg width="12" height="9" viewBox="0 0 13 10" fill="none" aria-hidden="true"><path d="M1 5h9.5M7.5 2L10.8 5 7.5 8" stroke="var(--t2-accent)" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    sparkle: '<svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 1l1.8 4.4L14 7.2l-4.2 1.8L8 13.4 6.2 9 2 7.2l4.2-1.8L8 1z"/></svg>',
    moon: '<svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M13.2 10.4A5.8 5.8 0 015.6 2.8a6 6 0 107.6 7.6z"/></svg>',
    sunset: '<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 10a4 4 0 018 0M2 12.5h12M8 3v2"/></svg>',
    bolt: '<svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M9.2 1.5L3.5 9h4.1l-.8 5.5L12.5 7H8.4l.8-5.5z"/></svg>',
    book: '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="3" y="2" width="10" height="12" rx="2.2" fill="var(--t2-accent)"/><path d="M5.5 2v12" stroke="#fff" stroke-width="1.2" opacity=".75"/></svg>',
    edit: '<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.5 2.5l2 2L6 12H4v-2l7.5-7.5z"/></svg>',
  };

  const DOT_TONES = ['is-sky', 'is-mint', 'is-butter', 'is-lavender'];

  let activeFilter = 'all';
  let draftState = null;
  let sheetCloseCleanup = null;
  let previewTimer = null;
  let lifecycleWired = false;

  function syncBodyModeClass() {
    const sc = document.getElementById('backup-center');
    const isAutoRules = Boolean(
      sc &&
      typeof page !== 'undefined' &&
      page === 'backup-center' &&
      (sc.dataset.step === 'merchant-rules' || sc.dataset.step === 'merchant-rule-editor'),
    );
    document.body?.classList.toggle('view-auto-rules', isAutoRules);
  }

  function ensureLifecycleWired() {
    if (lifecycleWired || !window.LedgerLifecycle?.on) return;
    lifecycleWired = true;
    window.LedgerLifecycle.on('page', () => syncBodyModeClass());
    window.LedgerLifecycle.on('backup-render', () => syncBodyModeClass());
  }

  function bridge() {
    return window.LedgerNative || (typeof native !== 'undefined' ? native : null);
  }

  function esc(val) {
    if (typeof window.escapeText === 'function') return window.escapeText(val);
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function safeParse(raw) {
    if (!raw) return null;
    if (typeof raw === 'object') return raw;
    try { return JSON.parse(raw); } catch (_) { return null; }
  }

  function isRememberable(name) {
    const clean = String(name || '').trim();
    return Boolean(clean) && !GENERIC_MERCHANTS.has(clean);
  }

  function fmtMoneyCents(cents) {
    const num = Number(cents || 0) / 100;
    return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.?0+$/, '');
  }

  function fmtExactYuan(cents) {
    return (Number(cents || 0) / 100).toFixed(2);
  }

  function expenseCategories() {
    if (typeof window.categoryOptions === 'function') {
      const list = window.categoryOptions('expense').map(([name]) => name).filter(Boolean);
      if (list.length) return [...new Set(list)];
    }
    if (typeof categories !== 'undefined' && Array.isArray(categories?.expense) && categories.expense.length) {
      return [...new Set(categories.expense)];
    }
    return ['餐饮', '交通', '购物', '日用', '娱乐', '服饰', '居住', '医疗', '其他'];
  }

  function subcategoriesOf(cat) {
    if (!cat) return [];
    if (typeof window.subcategoriesFor === 'function') {
      return [...(window.subcategoriesFor(cat, 'expense') || [])];
    }
    const presets = {
      '餐饮': ['三餐', '咖啡茶饮', '外卖水果', '聚餐'],
      '交通': ['公共交通', '打车', '高铁机票', '养车加油'],
      '购物': ['日用百货', '数码电器', '美妆护肤'],
      '日用': ['居家清洁', '个护纸品'],
      '居住': ['房租房贷', '水电燃气', '物业宽带'],
      '娱乐': ['影音会员', '游戏周边', '运动演出'],
      '医疗': ['门诊挂号', '常备药品', '体检齿科'],
    };
    return presets[cat] || [];
  }

  function loadBooks() {
    const b = bridge();
    if (!b?.ledgerBooks) return [];
    const curMonth = typeof month !== 'undefined' ? month : new Date().toISOString().slice(0, 7);
    const parsed = safeParse(b.ledgerBooks(curMonth));
    return parsed?.ok && Array.isArray(parsed.books) ? parsed.books.filter(x => x && x.uid) : [];
  }

  function categoryStickerHtml(category, subCategory = '') {
    if (typeof ThemeTwoCategoryIcons !== 'undefined' && ThemeTwoCategoryIcons?.billArt) {
      return ThemeTwoCategoryIcons.billArt({ category, subCategory, direction: 'EXPENSE' }, category, 'EXPENSE');
    }
    const assets = window.LedgerThemes?.asset ? window.LedgerThemes.asset('category-icons/default.png') : 'themes/theme-2/assets/category-icons/default.png';
    return `<img class="category-image" src="${esc(assets)}" alt="" draggable="false"/>`;
  }

  function clayIllustrationUrl() {
    return window.LedgerThemes?.asset ? window.LedgerThemes.asset('auto-rules-clay.webp') : 'themes/theme-2/assets/auto-rules-clay.webp';
  }

  function jsRuleMatches(rule, merchant, amountCents, occurredAtMs) {
    const m = String(merchant || '').trim();
    if (!m) return false;
    if (Number(rule.minAmountCents || 0) > 0 && Number(amountCents || 0) < Number(rule.minAmountCents)) return false;
    const afterHr = Number(rule.afterHour ?? -1);
    if (afterHr >= 0 && afterHr <= 23) {
      const hr = new Date(occurredAtMs || Date.now()).getHours();
      const okHr = afterHr >= 20 ? (hr >= afterHr || hr < 5) : (hr >= afterHr);
      if (!okHr) return false;
    }
    if (rule.matchMode === 'CONTAINS') {
      const kw = String(rule.merchantName || '').trim().toLowerCase();
      return Boolean(kw) && m.toLowerCase().includes(kw);
    }
    return m.toLowerCase() === String(rule.merchantName || '').trim().toLowerCase();
  }

  function jsFallbackWorkspace() {
    const b = bridge();
    const rawRules = b?.merchantCategoryRules ? safeParse(b.merchantCategoryRules()) : null;
    const rules = Array.isArray(rawRules?.rules) ? rawRules.rules : [];
    const rawAliases = b?.payeeAliases ? safeParse(b.payeeAliases()) : null;
    const aliases = Array.isArray(rawAliases?.items) ? rawAliases.items : [];
    const recs = (typeof records !== 'undefined' && Array.isArray(records) ? records : [])
      .filter(r => r && (r.direction === 'EXPENSE' || r.type === 'expense') && r.state !== 'DELETED');

    const now = new Date();
    const ymPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    let monthExp = 0;
    let monthHit = 0;
    let reimburseCents = 0;
    let latestHit = null;

    for (const r of recs) {
      const occ = Number(r.occurredAt || Date.now());
      const d = new Date(occ);
      const inM = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` === ymPrefix;
      if (inM) monthExp++;
      const amt = Number(r.amountCents ?? r.amount ?? 0);
      const hit = rules.find(rl => rl.matchMode === 'EXACT' && jsRuleMatches(rl, r.merchant, amt, occ))
        || rules.filter(rl => rl.matchMode === 'CONTAINS')
          .sort((a, z) => (z.merchantName?.length || 0) - (a.merchantName?.length || 0))
          .find(rl => jsRuleMatches(rl, r.merchant, amt, occ));
      if (hit) {
        if (inM) monthHit++;
        if (hit.autoReimburse && amt > 0) reimburseCents += amt;
        if (!latestHit && r.merchant) {
          latestHit = {
            merchant: r.merchant,
            amountCents: amt,
            category: hit.category,
            subCategory: hit.subCategory || '',
            autoReimburse: Boolean(hit.autoReimburse),
            autoTag: hit.autoTag || '',
          };
        }
      }
    }

    const totalMatched = rules.reduce((s, x) => s + Number(x.matchingBillCount || 0), 0);
    const aliasPurified = aliases.reduce((s, x) => s + Number(x.hitCount || 0), 0);

    const byMerch = new Map();
    for (const r of recs) {
      const m = String(r.merchant || '').trim();
      if (!isRememberable(m)) continue;
      if (rules.some(rl => jsRuleMatches(rl, m, r.amountCents || 0, r.occurredAt || Date.now()))) continue;
      const cur = byMerch.get(m) || { merchantName: m, count: 0, cat: r.category || '其他', sub: r.subCategory || '' };
      cur.count++;
      byMerch.set(m, cur);
    }
    const validCats = expenseCategories();
    const pickValidCat = c => (validCats.includes(c) ? c : validCats[0] || '餐饮');
    const discoveries = [...byMerch.values()]
      .sort((a, z) => z.count - a.count)
      .slice(0, 3)
      .map(item => ({
        merchantName: item.merchantName,
        count: item.count,
        reason: item.cat === '其他' ? '散落「其他」' : '未设规则',
        suggestedCategory: /铁塔|充电|滴滴|打车/.test(item.merchantName) ? pickValidCat('交通') : pickValidCat(item.cat === '其他' ? '餐饮' : item.cat),
        suggestedSubCategory: /铁塔|充电/.test(item.merchantName) ? '养车加油' : (/瑞幸|咖啡|星巴克/.test(item.merchantName) ? '咖啡茶饮' : ''),
        suggestedAfterHour: -1,
        suggestedAutoReimburse: false,
      }));

    const aliasSet = new Set(aliases.map(a => String(a.rawPayee || '').toLowerCase()));
    const aliasCandidates = [...byMerch.values()]
      .filter(x => CORPORATE_RE.test(x.merchantName) && !aliasSet.has(x.merchantName.toLowerCase()))
      .slice(0, 2)
      .map(x => ({
        rawPayee: x.merchantName,
        suggestedDisplayName: x.merchantName.replace(/（[^）]*）|\([^)]*\)/g, '').replace(CORPORATE_RE, '').slice(0, 8) || x.merchantName.slice(0, 6),
        count: x.count,
      }));

    return {
      ok: true,
      rules,
      aliases,
      discoveries,
      aliasCandidates,
      hotMerchants: [...byMerch.keys()].slice(0, 4),
      sampleBills: [],
      stats: {
        ruleCount: rules.length,
        aliasCount: aliases.length,
        monthMatchedCount: monthHit,
        monthExpenseCount: monthExp,
        hitRatePct: monthExp > 0 ? Math.min(100, Math.round((monthHit * 100) / monthExp)) : 0,
        totalMatchedCount: totalMatched,
        reimburseProtectedCents: reimburseCents,
        aliasPurifiedCount: aliasPurified,
        latestHit,
      },
    };
  }

  function loadWorkspace() {
    const b = bridge();
    if (b?.autoRulesWorkspace) {
      const parsed = safeParse(b.autoRulesWorkspace());
      if (parsed?.ok) return parsed;
    }
    return jsFallbackWorkspace();
  }

  function starterRecipes() {
    const cats = expenseCategories();
    const hasCat = name => (cats.includes(name) ? name : cats[0] || '餐饮');
    const validSub = (cat, sub) => {
      const subs = subcategoriesOf(cat);
      return subs.includes(sub) ? sub : (subs[0] || '');
    };
    const cFood = hasCat('餐饮');
    const cTrans = hasCat('交通');
    const cShop = cats.includes('购物') ? '购物' : hasCat('日用');
    return [
      {
        id: 'coffee',
        cat: cFood,
        sub: validSub(cFood, '咖啡茶饮'),
        name: '早八咖啡茶饮',
        line1: '含「瑞幸」关键词',
        targetText: `${cFood}${validSub(cFood, '咖啡茶饮') ? ' · ' + validSub(cFood, '咖啡茶饮') : ''}`,
        preset: { matchMode: 'CONTAINS', merchantName: '瑞幸', category: cFood, subCategory: validSub(cFood, '咖啡茶饮'), afterHour: -1, minAmountCents: 0, autoTag: '咖啡', autoReimburse: false },
      },
      {
        id: 'night-taxi',
        cat: cTrans,
        sub: validSub(cTrans, '打车'),
        name: '深夜加班打车',
        line1: '21:00后 · 含「滴滴」',
        targetText: `${cTrans}·${validSub(cTrans, '打车') || '出行'} + 待报销`,
        preset: { matchMode: 'CONTAINS', merchantName: '滴滴', category: cTrans, subCategory: validSub(cTrans, '打车'), afterHour: 21, minAmountCents: 0, autoTag: '加班', autoReimburse: true },
      },
      {
        id: 'late-takeout',
        cat: cFood,
        sub: validSub(cFood, '外卖水果'),
        name: '夜宵外卖打标',
        line1: '21:00后 · 含「外卖」',
        targetText: `${cFood} + #夜宵`,
        preset: { matchMode: 'CONTAINS', merchantName: '外卖', category: cFood, subCategory: validSub(cFood, '外卖水果'), afterHour: 21, minAmountCents: 0, autoTag: '夜宵', autoReimburse: false },
      },
      {
        id: 'supermarket',
        cat: cShop,
        sub: validSub(cShop, '日用百货'),
        name: '商超家庭采购',
        line1: '满 ¥200 · 含「山姆」',
        targetText: `${cShop}${validSub(cShop, '日用百货') ? ' · ' + validSub(cShop, '日用百货') : ''}`,
        preset: { matchMode: 'CONTAINS', merchantName: '山姆', category: cShop, subCategory: validSub(cShop, '日用百货'), afterHour: -1, minAmountCents: 20000, autoTag: '囤货', autoReimburse: false },
      },
    ];
  }

  /* ---------- Overlay Bottom Sheet Helper ---------- */
  function ensureSheetHost() {
    let host = document.getElementById('ar-overlay-scrim');
    if (!host) {
      host = document.createElement('div');
      host.id = 'ar-overlay-scrim';
      host.className = 'ar-sheet-scrim';
      host.hidden = true;
      document.body.appendChild(host);
      host.addEventListener('click', e => {
        if (e.target === host) closeOverlaySheet();
      });
    }
    return host;
  }

  function closeOverlaySheet() {
    const host = document.getElementById('ar-overlay-scrim');
    if (!host || host.hidden) return false;
    host.hidden = true;
    host.innerHTML = '';
    if (typeof sheetCloseCleanup === 'function') {
      const fn = sheetCloseCleanup;
      sheetCloseCleanup = null;
      fn();
    }
    return true;
  }

  function openOverlaySheet(titleHtml, bodyHtml, onMount, returnFocusEl = null) {
    const host = ensureSheetHost();
    host.innerHTML = `
      <div class="ar-sheet-panel" role="dialog" aria-modal="true" aria-labelledby="ar-sheet-title">
        <span class="ar-grabber" aria-hidden="true"></span>
        <header class="ar-sheet-head">
          <h3 id="ar-sheet-title">${titleHtml}</h3>
          <button type="button" class="ar-sheet-close" id="ar-sheet-close-btn" aria-label="关闭">
            <span class="ar-sheet-close-face" aria-hidden="true">✕</span>
          </button>
        </header>
        <div class="ar-sheet-body" id="ar-sheet-body">${bodyHtml}</div>
      </div>`;
    host.hidden = false;
    sheetCloseCleanup = () => {
      if (returnFocusEl && typeof returnFocusEl.focus === 'function') {
        returnFocusEl.focus({ preventScroll: true });
      }
    };
    document.getElementById('ar-sheet-close-btn').onclick = () => closeOverlaySheet();
    if (typeof onMount === 'function') onMount(document.getElementById('ar-sheet-body'));
  }

  /* ---------- Screen 06: Live Rule Sandbox Sheet ---------- */
  function openSandboxSheet(ws, triggerEl) {
    const dynamicSamples = (Array.isArray(ws?.sampleBills) ? ws.sampleBills : [])
      .filter(s => s && !/滴滴/.test(s.merchant))
      .slice(0, 2)
      .map(s => ({
        label: `${s.merchant.slice(0, 5)} ¥${fmtMoneyCents(s.amountCents)}`,
        merchant: s.merchant,
        amountYuan: fmtExactYuan(s.amountCents),
        hour: Number(s.hour ?? 12),
      }));

    const defaults = [
      { label: '深夜滴滴 ¥48', merchant: '滴滴出行科技有限公司', amountYuan: '48.00', hour: 22 },
      ...dynamicSamples,
      { label: '瑞幸 ¥18.5', merchant: '瑞幸咖啡（北京）有限公司', amountYuan: '18.50', hour: 9 },
      { label: '铁塔能源 ¥6', merchant: '铁塔能源有限公司', amountYuan: '6.00', hour: 19 },
    ].slice(0, 3);

    const initSample = defaults[0];
    const hourOpts = Array.from({ length: 24 }, (_, h) => {
      const hh = String(h).padStart(2, '0') + ':30';
      return `<option value="${h}"${h === initSample.hour ? ' selected' : ''}>${hh}</option>`;
    }).join('');

    openOverlaySheet(
      `<span style="color:var(--t2-accent);display:inline-flex;">${SVG.sparkle}</span> 规则分拣试算台`,
      `
        <div class="ar-hot-row" id="ar-sb-samples">
          <span>样板：</span>
          ${defaults.map((s, idx) => `
            <button type="button" class="ar-time-chip" data-sb-sample="${idx}" aria-pressed="${idx === 0}">
              ${s.hour >= 20 || s.hour < 5 ? SVG.moon : ''}${esc(s.label)}
            </button>`).join('')}
        </div>
        <div class="ar-sb-inputs">
          <div class="ar-sb-field">
            <label for="ar-sb-merchant">模拟收款商户</label>
            <input id="ar-sb-merchant" type="text" maxlength="80" value="${esc(initSample.merchant)}" autocomplete="off"/>
          </div>
          <div class="ar-sb-field">
            <label for="ar-sb-amount">支出金额</label>
            <div class="ar-sb-amt-row">
              <span class="ar-sb-yen">¥</span>
              <input id="ar-sb-amount" type="text" inputmode="decimal" maxlength="10" value="${esc(initSample.amountYuan)}"/>
            </div>
          </div>
          <div class="ar-sb-field">
            <label for="ar-sb-hour">发生时间</label>
            <div class="ar-sb-select-wrap">
              <select id="ar-sb-hour" data-skip-inline-choice="true">${hourOpts}</select>
              <span class="ar-sb-caret" aria-hidden="true">▾</span>
            </div>
          </div>
        </div>
        <div class="ar-trace-list" id="ar-sb-trace"></div>
      `,
      body => {
        const mInput = body.querySelector('#ar-sb-merchant');
        const aInput = body.querySelector('#ar-sb-amount');
        const hSelect = body.querySelector('#ar-sb-hour');
        const traceEl = body.querySelector('#ar-sb-trace');

        const syncSampleSelection = () => {
          const curM = (mInput.value || '').trim();
          const curA = parseFloat(aInput.value || '0');
          const curH = parseInt(hSelect.value || '12', 10);
          body.querySelectorAll('[data-sb-sample]').forEach(btn => {
            const s = defaults[Number(btn.dataset.sbSample || 0)];
            const matched = Boolean(
              s &&
              s.merchant === curM &&
              Math.abs(parseFloat(s.amountYuan) - curA) < 0.005 &&
              Number(s.hour) === curH,
            );
            btn.setAttribute('aria-pressed', String(matched));
          });
        };

        const runSim = () => {
          const rawM = (mInput.value || '').trim();
          const amtNum = parseFloat(aInput.value || '0');
          const amtCents = Number.isFinite(amtNum) && amtNum >= 0 ? Math.round(amtNum * 100) : 0;
          const hr = parseInt(hSelect.value || '12', 10);
          if (!rawM) {
            traceEl.innerHTML = `<div class="ar-trace-card"><div class="ar-trace-body"><div class="ar-trace-desc">请输入任意商户名称以实时透视分拣结果</div></div></div>`;
            return;
          }

          let sim = null;
          const b = bridge();
          if (b?.simulateAutoRule) {
            sim = safeParse(b.simulateAutoRule(JSON.stringify({ merchant: rawM, amountCents: amtCents, hour: hr })));
          }
          if (!sim?.ok) {
            const occMs = new Date().setHours(hr, 30, 0, 0);
            const aliasFound = (ws?.aliases || []).find(x => String(x.rawPayee || '').toLowerCase() === rawM.toLowerCase());
            const effM = aliasFound ? aliasFound.displayName : rawM;
            const rules = ws?.rules || [];
            const matched = rules.find(rl => rl.matchMode === 'EXACT' && jsRuleMatches(rl, effM, amtCents, occMs))
              || rules.filter(rl => rl.matchMode === 'CONTAINS').find(rl => jsRuleMatches(rl, effM, amtCents, occMs));
            sim = {
              ok: true,
              rawMerchant: rawM,
              effectiveMerchant: effM,
              aliasMatched: Boolean(aliasFound),
              suggestedCleanName: CORPORATE_RE.test(rawM) ? rawM.replace(CORPORATE_RE, '').slice(0, 6) : null,
              priorityReason: matched ? `满足「${matched.merchantName}」触发条件` : '未命中已建规则，将按默认分类入账',
              matchedRule: matched ? { ...matched, index: rules.indexOf(matched) + 1 } : null,
            };
          }

          const step1Right = sim.aliasMatched
            ? `<span style="color:var(--t2-mint-ink);">✓ 已净化</span>`
            : (sim.suggestedCleanName ? `<button type="button" class="ar-hot-chip" id="ar-sb-quick-alias">净化为「${esc(sim.suggestedCleanName)}」›</button>` : `<span>原样保留</span>`);
          const step1Desc = sim.aliasMatched
            ? `命中店名词典 → 自动展示为「${esc(sim.effectiveMerchant)}」`
            : `当前展示店名为「${esc(sim.effectiveMerchant)}」`;

          const mr = sim.matchedRule;
          const step2Right = mr
            ? `<span style="color:var(--t2-accent-strong);">命中规则 #${mr.index || 1}</span>`
            : `<button type="button" class="ar-hot-chip" id="ar-sb-create-rule" style="background:var(--t2-accent-soft);color:var(--t2-accent-strong);">＋ 以此建规则 ›</button>`;

          const finalCat = mr ? mr.category : '其他';
          const finalSub = mr ? (mr.subCategory || '') : '';
          const chips = [];
          chips.push(`<span class="ar-mchip is-sky">${esc(finalCat)}${finalSub ? '·' + esc(finalSub) : ''}</span>`);
          if (mr?.autoTag) chips.push(`<span class="ar-mchip is-lavender">#${esc(mr.autoTag)}</span>`);
          if (mr?.autoReimburse) chips.push(`<span class="ar-mchip is-peach">待报销</span>`);
          if (mr?.targetBookName) chips.push(`<span class="ar-mchip is-mint">→ ${esc(mr.targetBookName)}</span>`);

          traceEl.innerHTML = `
            <div class="ar-trace-card">
              <span class="ar-trace-num">1</span>
              <div class="ar-trace-body">
                <div class="ar-trace-head"><span>STEP 1 · 店名美化词典</span>${step1Right}</div>
                <div class="ar-trace-desc">${step1Desc}</div>
              </div>
            </div>
            <div class="ar-trace-card">
              <span class="ar-trace-num">2</span>
              <div class="ar-trace-body">
                <div class="ar-trace-head"><span>STEP 2 · 规则优先级匹配</span>${step2Right}</div>
                <div class="ar-trace-desc">${esc(sim.priorityReason || '')}</div>
              </div>
            </div>
            <div class="ar-trace-card is-final">
              <span class="ar-trace-num">${mr ? '✓' : '•'}</span>
              <div class="ar-trace-body">
                <div class="ar-trace-head">
                  <span style="color:var(--t2-accent-strong);">STEP 3 · 最终入账效果预览</span>
                  <span>${mr ? '0 人工干预' : '默认兜底'}</span>
                </div>
                <div class="ar-mock-bill">
                  <span class="ar-orb" style="width:2.15rem;height:2.15rem;">
                    ${categoryStickerHtml(finalCat, finalSub)}
                  </span>
                  <div style="min-width:0;">
                    <div style="font-size:.8rem;font-weight:800;color:var(--t2-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(sim.effectiveMerchant)}</div>
                    <div class="ar-rule-chips" style="margin-top:.16rem;">${chips.join('')}</div>
                  </div>
                  <span class="ar-mock-amt">-¥${fmtExactYuan(amtCents)}</span>
                </div>
              </div>
            </div>`;

          const quickAliasBtn = traceEl.querySelector('#ar-sb-quick-alias');
          if (quickAliasBtn && sim.suggestedCleanName) {
            quickAliasBtn.onclick = () => {
              saveAliasAction(rawM, sim.suggestedCleanName, true, () => {
                ws = loadWorkspace();
                runSim();
              });
            };
          }
          const createRuleBtn = traceEl.querySelector('#ar-sb-create-rule');
          if (createRuleBtn) {
            createRuleBtn.onclick = () => {
              const targetM = sim.effectiveMerchant || rawM;
              closeOverlaySheet();
              openEditor(null, {
                matchMode: targetM.length <= 6 ? 'CONTAINS' : 'EXACT',
                merchantName: targetM,
                afterHour: hr >= 20 || hr < 5 ? 21 : -1,
              });
            };
          }
        };

        body.querySelectorAll('[data-sb-sample]').forEach(btn => {
          btn.onclick = () => {
            const idx = Number(btn.dataset.sbSample || 0);
            const picked = defaults[idx];
            if (!picked) return;
            mInput.value = picked.merchant;
            aInput.value = picked.amountYuan;
            hSelect.value = String(picked.hour);
            hSelect.dispatchEvent(new Event('change', { bubbles: true }));
            syncSampleSelection();
            runSim();
          };
        });
        mInput.oninput = () => { syncSampleSelection(); runSim(); };
        aInput.oninput = () => { syncSampleSelection(); runSim(); };
        hSelect.onchange = () => { syncSampleSelection(); runSim(); };
        syncSampleSelection();
        runSim();
      },
      triggerEl,
    );
  }

  /* ---------- Alias Save / Delete & Bottom Sheet ---------- */
  function saveAliasAction(rawPayee, displayName, applyHistory, onDone) {
    const b = bridge();
    if (!b?.savePayeeAlias) {
      if (typeof notify === 'function') notify('请在 Android 应用中保存店名映射');
      return;
    }
    const res = safeParse(b.savePayeeAlias(JSON.stringify({ rawPayee, displayName, applyHistory })));
    if (!res?.ok) {
      if (typeof notify === 'function') notify(res?.error || '保存店名映射失败');
      return false;
    }
    if (typeof refresh === 'function') refresh(true);
    const updated = Number(res.updatedRecordsCount || 0);
    if (typeof notify === 'function') {
      notify(updated > 0 ? `已净化为「${displayName}」· 更新 ${updated} 笔历史账单` : `已记住店名「${displayName}」`);
    }
    if (typeof onDone === 'function') onDone(res);
    return true;
  }

  function openAliasEditorSheet(existing = null, triggerEl = null) {
    const isEdit = Boolean(existing?.rawPayee);
    openOverlaySheet(
      isEdit ? '编辑店名净化映射' : '新增店名净化映射',
      `
        <form id="ar-alias-sheet-form" class="ar-shell" style="margin:0;" novalidate>
          <div style="display:flex;flex-direction:column;gap:.42rem;">
            <label for="ar-alias-raw" class="ar-cond-label">账单原始收款方（如工商全称）</label>
            <input id="ar-alias-raw" class="ar-text-input" style="padding-right:.8rem;" type="text" maxlength="80"
              placeholder="例如：上海拉扎斯信息科技有限公司" value="${esc(existing?.rawPayee || '')}" ${isEdit ? 'readonly' : 'required'}/>
          </div>
          <div style="display:flex;flex-direction:column;gap:.42rem;">
            <label for="ar-alias-clean" class="ar-cond-label">替换后的清爽店名</label>
            <input id="ar-alias-clean" class="ar-text-input" style="padding-right:.8rem;" type="text" maxlength="40"
              placeholder="例如：饿了么、瑞幸咖啡、铁塔充电" value="${esc(existing?.displayName || '')}" required/>
          </div>
          <label class="ar-sync-check">
            <input type="checkbox" id="ar-alias-history" checked/>
            <span>同步将历史账单中的同名商户净化为新店名</span>
          </label>
          <p class="ar-field-error" id="ar-alias-err" role="alert"></p>
          <div class="ar-dual-bar">
            ${isEdit
              ? `<button type="button" class="ar-btn-cancel" id="ar-alias-del" style="background:var(--t2-danger-soft);color:var(--t2-danger-ink);">删除映射</button>`
              : `<button type="button" class="ar-btn-cancel" id="ar-alias-cancel">取消</button>`}
            <button type="submit" class="ar-btn-save">保存映射</button>
          </div>
        </form>
      `,
      body => {
        const rawEl = body.querySelector('#ar-alias-raw');
        const cleanEl = body.querySelector('#ar-alias-clean');
        const histEl = body.querySelector('#ar-alias-history');
        const errEl = body.querySelector('#ar-alias-err');
        const cancelBtn = body.querySelector('#ar-alias-cancel');
        const delBtn = body.querySelector('#ar-alias-del');

        if (cancelBtn) cancelBtn.onclick = () => closeOverlaySheet();
        if (delBtn && existing?.rawPayee) {
          delBtn.onclick = () => {
            const b = bridge();
            const res = b?.deletePayeeAlias ? safeParse(b.deletePayeeAlias(existing.rawPayee)) : null;
            if (res?.ok) {
              closeOverlaySheet();
              if (typeof notify === 'function') notify('已移除该条店名映射');
              openHub();
            } else if (typeof notify === 'function') {
              notify(res?.error || '删除失败');
            }
          };
        }
        body.querySelector('#ar-alias-sheet-form').onsubmit = e => {
          e.preventDefault();
          errEl.textContent = '';
          const rawPayee = (rawEl.value || '').trim();
          const displayName = (cleanEl.value || '').trim();
          if (!rawPayee || !displayName) {
            errEl.textContent = '请填写原始收款方与清爽店名';
            return;
          }
          if (rawPayee === displayName) {
            errEl.textContent = '新店名与原始名称相同，无需映射';
            return;
          }
          if (saveAliasAction(rawPayee, displayName, Boolean(histEl.checked), () => {
            closeOverlaySheet();
            activeFilter = 'aliases';
            openHub();
          }) === false) {
            errEl.textContent = '保存失败，请检查输入名称';
          }
        };
      },
      triggerEl,
    );
  }

  /* ---------- Screen 04: 2-Tier Category & Subcategory Sticker Sheet ---------- */
  function openCategoryPickerSheet(currentCat, currentSub, onSelect, triggerEl) {
    const cats = expenseCategories();
    let pickedCat = cats.includes(currentCat) ? currentCat : (cats[0] || '餐饮');

    const renderContent = () => {
      const subs = subcategoriesOf(pickedCat);
      const isDirectCat = pickedCat === currentCat && !currentSub;
      return `
        <div class="ar-cat-grid">
          ${cats.map(c => {
            const isPicked = c === pickedCat;
            return `
              <button type="button" class="ar-cat-cell" data-pick-cat="${esc(c)}" aria-pressed="${isPicked}">
                ${isPicked ? '<span class="ar-cat-check" aria-hidden="true">✓</span>' : ''}
                <span class="ar-cat-orb">${categoryStickerHtml(c, '')}</span>
                <span>${esc(c)}</span>
              </button>`;
          }).join('')}
        </div>
        <div class="ar-subcat-well">
          <div class="ar-subcat-head">
            <span>「${esc(pickedCat)}」下属二级子类（点选即完成）</span>
            <button type="button" class="ar-manage-sub-link" id="ar-open-cat-mgr">管理子类 ›</button>
          </div>
          <div class="ar-subcat-pills">
            <button type="button" class="ar-sub-pill" data-pick-sub="" aria-pressed="${isDirectCat}">
              ${isDirectCat ? '' : '<span class="ar-sub-dot" aria-hidden="true"></span>'}直入${esc(pickedCat)}大类${isDirectCat ? ' ✓' : ''}
            </button>
            ${subs.map((s, idx) => {
              const active = pickedCat === currentCat && currentSub === s;
              const dotTone = DOT_TONES[idx % DOT_TONES.length];
              return `
                <button type="button" class="ar-sub-pill" data-pick-sub="${esc(s)}" aria-pressed="${active}">
                  ${active ? '' : `<span class="ar-sub-dot ${dotTone}" aria-hidden="true"></span>`}${esc(s)}${active ? ' ✓' : ''}
                </button>`;
            }).join('')}
          </div>
        </div>`;
    };

    openOverlaySheet(
      '选择自动归类目标',
      renderContent(),
      body => {
        const bind = () => {
          body.querySelectorAll('[data-pick-cat]').forEach(btn => {
            btn.onclick = () => {
              pickedCat = btn.dataset.pickCat;
              const subs = subcategoriesOf(pickedCat);
              if (!subs.length) {
                onSelect(pickedCat, '');
                closeOverlaySheet();
                return;
              }
              body.innerHTML = renderContent();
              bind();
            };
          });
          body.querySelectorAll('[data-pick-sub]').forEach(btn => {
            btn.onclick = () => {
              onSelect(pickedCat, btn.dataset.pickSub || '');
              closeOverlaySheet();
            };
          });
          const mgrBtn = body.querySelector('#ar-open-cat-mgr');
          if (mgrBtn) {
            mgrBtn.onclick = () => {
              closeOverlaySheet();
              if (typeof window.openCategoryManager === 'function') {
                window.openCategoryManager('expense');
              } else if (typeof window.go === 'function') {
                window.go('expense-category');
              }
            };
          }
        };
        bind();
      },
      triggerEl,
    );
  }

  /* ---------- Target Book Picker Sheet ---------- */
  function openBookPickerSheet(books, currentUid, onSelect, triggerEl) {
    const items = [{ uid: '', name: '保持当前所在账本', sub: '不跨账本分流' }, ...books.map(b => ({ uid: b.uid, name: b.name, sub: '命中时自动归入该账本' }))];
    openOverlaySheet(
      '选择自动分流账本',
      `<div class="ar-subcat-pills" style="flex-direction:column;align-items:stretch;">
        ${items.map(item => {
          const active = (currentUid || '') === item.uid;
          return `
            <button type="button" class="ar-sub-pill" data-pick-book="${esc(item.uid)}" aria-pressed="${active}" style="justify-content:space-between;height:2.65rem;">
              <span><b>${esc(item.name)}</b> <small style="opacity:.75;margin-left:.3rem;">${esc(item.sub)}</small></span>
              <span>${active ? '✓' : ''}</span>
            </button>`;
        }).join('')}
      </div>`,
      body => {
        body.querySelectorAll('[data-pick-book]').forEach(btn => {
          btn.onclick = () => {
            onSelect(btn.dataset.pickBook || '');
            closeOverlaySheet();
          };
        });
      },
      triggerEl,
    );
  }

  /* ---------- Quick Rule Save Helper ---------- */
  function executeSaveRule(payload, existingKey = '') {
    const b = bridge();
    if (!b?.saveMerchantCategoryRule) {
      if (typeof notify === 'function') notify('请在 Android 应用中保存智能规则');
      return { ok: false, error: '当前环境暂不支持写入规则' };
    }
    const res = safeParse(b.saveMerchantCategoryRule(JSON.stringify(payload)));
    if (!res?.ok) return { ok: false, error: res?.error || '规则保存失败' };
    if (existingKey && res.rule?.merchantKey && res.rule.merchantKey !== existingKey && b.deleteMerchantCategoryRule) {
      safeParse(b.deleteMerchantCategoryRule(existingKey));
    }
    if (typeof refresh === 'function') refresh(true);
    return res;
  }

  /* ---------- Screen 01 / 02 / 05: Main Hub ---------- */
  function buildFilterStripHtml(rules, aliasCount) {
    const catCounts = new Map();
    let reimburseCount = 0;
    for (const r of rules) {
      catCounts.set(r.category, (catCounts.get(r.category) || 0) + 1);
      if (r.autoReimburse) reimburseCount++;
    }
    const topCats = [...catCounts.entries()].sort((a, z) => z[1] - a[1]).slice(0, 2);
    const tabs = [{ id: 'all', label: `全部 ${rules.length}` }];
    for (const [cat, cnt] of topCats) {
      tabs.push({ id: `cat:${cat}`, label: `${cat} ${cnt}` });
    }
    if (reimburseCount > 0 || rules.length > 0) {
      tabs.push({ id: 'reimburse', label: `待报销 ${reimburseCount}` });
    }
    tabs.push({ id: 'aliases', label: `店名美化 ${aliasCount}` });

    if (!tabs.some(t => t.id === activeFilter)) activeFilter = 'all';

    return `
      <div class="ar-filter-strip" role="tablist" aria-label="归类规则筛选">
        ${tabs.map(t => `
          <button type="button" role="tab" class="ar-filter-pill" data-ar-filter="${esc(t.id)}" aria-selected="${activeFilter === t.id}">
            <span class="ar-filter-face">${esc(t.label)}</span>
          </button>`).join('')}
      </div>`;
  }

  function buildDiscoveriesHtml(discoveries) {
    if (!Array.isArray(discoveries) || !discoveries.length) return '';
    return `
      <section class="ar-sec-block" aria-label="账本智能发现">
        <div class="ar-sec-head">
          <h2><span style="color:var(--t2-accent);display:inline-flex;">${SVG.sparkle}</span> 账本智能发现 · ${discoveries.length} 项待归整</h2>
          <span>基于本机近期账单</span>
        </div>
        <div class="ar-white-card">
          ${discoveries.map((d, idx) => {
            const dest = `${d.suggestedCategory}${d.suggestedSubCategory ? ' · ' + d.suggestedSubCategory : ''}${d.suggestedAutoReimburse ? ' + 待报销' : ''}`;
            return `
              <div class="ar-disc-row">
                <span class="ar-orb">${categoryStickerHtml(d.suggestedCategory, d.suggestedSubCategory)}</span>
                <div class="ar-disc-main" data-disc-edit="${idx}" role="button" tabindex="0">
                  <div class="ar-disc-title">${esc(d.merchantName)} <small>· 近期 ${Number(d.count || 1)} 笔</small></div>
                  <div class="ar-disc-sub"><span class="ar-disc-reason">${esc(d.reason || '未设规则')}</span> ${SVG.shortArrow} <b>建议 ${esc(dest)}</b></div>
                </div>
                <button type="button" class="ar-soft-hit" data-disc-apply="${idx}">
                  <span class="ar-soft-face">一键归类 ›</span>
                </button>
              </div>`;
          }).join('')}
        </div>
      </section>`;
  }

  function buildRecipesHtml() {
    const recipes = starterRecipes();
    return `
      <section class="ar-sec-block" aria-label="懒人场景配方">
        <div class="ar-sec-head">
          <h2>懒人场景配方</h2>
          <span>点按 1 秒启用</span>
        </div>
        <div class="ar-white-card">
          <div class="ar-recipe-grid">
            ${recipes.map((rc, idx) => `
              <button type="button" class="ar-recipe-cell" data-recipe-idx="${idx}">
                <div class="ar-recipe-top">
                  <span class="ar-recipe-orb">${categoryStickerHtml(rc.cat, rc.sub)}</span>
                  <span class="ar-recipe-plus" aria-hidden="true">+</span>
                </div>
                <div class="ar-recipe-name">${esc(rc.name)}</div>
                <div class="ar-recipe-desc">${esc(rc.line1)}<br/>→ <em>${esc(rc.targetText)}</em></div>
              </button>`).join('')}
          </div>
        </div>
      </section>`;
  }

  function buildAliasViewHtml(ws) {
    const aliases = ws.aliases || [];
    const candidates = ws.aliasCandidates || [];
    const stats = ws.stats || {};
    const claySrc = clayIllustrationUrl();
    const topPair = aliases[0] || { rawPayee: '上海拉扎斯信息科技', displayName: '饿了么' };

    const commonPresets = [
      { rawPayee: '上海拉扎斯信息科技有限公司', suggestedDisplayName: '饿了么', cat: '餐饮' },
      { rawPayee: '北京三快在线科技有限公司', suggestedDisplayName: '美团', cat: '餐饮' },
      { rawPayee: '铁塔能源有限公司', suggestedDisplayName: '铁塔充电', cat: '交通' },
    ];

    return `
      <div class="ar-shell">
        <section class="ar-hero">
          <div class="ar-hero-top">
            <div class="ar-hero-copy">
              <span class="ar-status-chip"><i class="ar-status-dot"></i>店名记忆词典 · 已净化 ${Number(stats.aliasPurifiedCount || 0)} 笔</span>
              <h2 class="ar-hero-title">告别冗长工商全称</h2>
              <p class="ar-hero-sub">导入账单或识屏遇到生硬公司名，自动替换成清爽店名</p>
            </div>
            <img class="ar-hero-art" src="${esc(claySrc)}" alt="" draggable="false"/>
          </div>
          <div class="ar-hero-tray">
            <div class="ar-tray-flow">
              <span class="ar-tray-raw is-strike">${esc(topPair.rawPayee)}</span>
              ${SVG.flowArrow}
              <span class="ar-tray-dest is-mint">${SVG.sparkle} ${esc(topPair.displayName)}</span>
            </div>
            <button type="button" class="ar-cta-hit" id="ar-add-alias-btn">
              <span class="ar-cta-face">＋ 新增净化</span>
            </button>
          </div>
        </section>

        ${buildFilterStripHtml(ws.rules || [], aliases.length)}

        ${candidates.length ? `
          <section class="ar-sec-block" aria-label="待净化冗长收款方">
            <div class="ar-sec-head">
              <h2><span style="color:var(--t2-accent);display:inline-flex;">${SVG.sparkle}</span> 待净化冗长收款方 · ${candidates.length} 项</h2>
              <span>自动识别工商全称后缀</span>
            </div>
            <div class="ar-white-card">
              ${candidates.map((c, idx) => `
                <div class="ar-disc-row">
                  <span class="ar-orb">${categoryStickerHtml('购物', '')}</span>
                  <div class="ar-disc-main">
                    <div class="ar-disc-title">${esc(c.rawPayee)}</div>
                    <div class="ar-disc-sub"><span class="ar-disc-reason">近期 ${Number(c.count || 1)} 笔</span> ${SVG.shortArrow} <b>建议净化为 ${esc(c.suggestedDisplayName)}</b></div>
                  </div>
                  <button type="button" class="ar-soft-hit" data-adopt-alias="${idx}">
                    <span class="ar-soft-face">采纳 ›</span>
                  </button>
                </div>`).join('')}
            </div>
          </section>` : ''}

        <section class="ar-sec-block" aria-label="已生效的店名映射">
          <div class="ar-sec-head">
            <h2>${aliases.length ? `已生效的店名映射 (${aliases.length})` : '常见平台工商全称一键净化'}</h2>
            <span>改单勾选“记住店名”自动收录</span>
          </div>
          <div class="ar-white-card">
            ${aliases.length ? aliases.map((item, idx) => `
              <button type="button" class="ar-alias-row" data-edit-alias="${idx}">
                <span class="ar-alias-pair">
                  <span class="ar-raw-corp">${esc(item.rawPayee)}</span>
                  ${SVG.shortArrow}
                  <span class="ar-clean-shop">${esc(item.displayName)}</span>
                </span>
                <span class="ar-rule-tail">${Number(item.hitCount || 0)} 笔 <i>›</i></span>
              </button>`).join('') : commonPresets.map((p, idx) => `
              <div class="ar-disc-row">
                <span class="ar-orb">${categoryStickerHtml(p.cat, '')}</span>
                <div class="ar-disc-main">
                  <div class="ar-disc-title">${esc(p.rawPayee)}</div>
                  <div class="ar-disc-sub"><span class="ar-disc-reason">导单常见全称</span> ${SVG.shortArrow} <b>净化为 ${esc(p.suggestedDisplayName)}</b></div>
                </div>
                <button type="button" class="ar-soft-hit" data-preset-alias="${idx}">
                  <span class="ar-soft-face">启用 ›</span>
                </button>
              </div>`).join('')}
          </div>
        </section>
      </div>`;
  }

  function buildRulesHubHtml(ws, bookMap) {
    const rules = ws.rules || [];
    const aliases = ws.aliases || [];
    const stats = ws.stats || {};
    const claySrc = clayIllustrationUrl();

    // Screen 01: Cold-Start Empty State (1:1 aligned to Design Board 01!)
    if (!rules.length) {
      const sampleCat = expenseCategories()[0] || '餐饮';
      const sampleSub = subcategoriesOf(sampleCat).includes('咖啡茶饮') ? '咖啡茶饮' : '';
      const shortSub = sampleSub === '咖啡茶饮' ? '咖啡' : sampleSub;
      return `
        <div class="ar-shell">
          <section class="ar-hero">
            <div class="ar-hero-top">
              <div class="ar-hero-copy">
                <span class="ar-status-chip"><i class="ar-status-dot"></i>识屏与导单实时分拣</span>
                <h2 class="ar-hero-title">给常去的小店定好座位</h2>
                <p class="ar-hero-sub">付款识屏与导入账单时，自动归分类、贴标签、分账本</p>
              </div>
              <img class="ar-hero-art" src="${esc(claySrc)}" alt="" draggable="false"/>
            </div>
            <div class="ar-hero-tray">
              <div class="ar-tray-flow">
                <span class="ar-tray-orb">${categoryStickerHtml(sampleCat, sampleSub)}</span>
                <span class="ar-tray-raw">瑞幸 ¥18.5</span>
                ${SVG.flowArrow}
                <span class="ar-tray-dest">${esc(sampleCat)}${shortSub ? '·' + esc(shortSub) : ''}</span>
              </div>
              <button type="button" class="ar-cta-hit" id="merchant-rule-add-btn">
                <span class="ar-cta-face">＋ 新建规则 ›</span>
              </button>
            </div>
            <div class="ar-cold-alias-bar">
              <span>导单遇到「某某科技有限公司」冗长店名？</span>
              <button type="button" class="ar-inline-link" data-ar-filter="aliases">店名美化词典${aliases.length ? ' · ' + aliases.length : ''} ›</button>
            </div>
          </section>

          ${buildDiscoveriesHtml(ws.discoveries)}
          ${buildRecipesHtml()}
        </div>`;
    }

    // Screen 02: Active Rules Workbench
    const filteredRules = rules.filter(r => {
      if (activeFilter === 'reimburse') return Boolean(r.autoReimburse);
      if (activeFilter.startsWith('cat:')) return r.category === activeFilter.slice(4);
      return true;
    });

    const latest = stats.latestHit;
    const traySampleRule = rules[0];
    const trayCat = latest ? latest.category : traySampleRule.category;
    const traySub = latest ? (latest.subCategory || '') : (traySampleRule.subCategory || '');
    const trayRaw = latest
      ? `${latest.merchant} -¥${fmtMoneyCents(latest.amountCents)}`
      : `${traySampleRule.merchantName}`;
    const trayDest = latest
      ? (latest.autoReimburse ? '待报销' : `${latest.category}${latest.subCategory ? '·' + latest.subCategory : ''}`)
      : `${traySampleRule.category}${traySampleRule.subCategory ? '·' + traySampleRule.subCategory : ''}`;

    const monthCount = Number(stats.monthMatchedCount || 0);
    const totalCount = Number(stats.totalMatchedCount || 0);
    const kpiPrimaryNum = stats.monthExpenseCount > 0 ? monthCount : totalCount;
    const kpiCaption = stats.monthExpenseCount > 0 ? '本月无感自动归整' : '累计无感自动归整';
    const reimburseYuan = fmtMoneyCents(stats.reimburseProtectedCents || 0);

    return `
      <div class="ar-shell">
        <section class="ar-hero">
          <div class="ar-hero-top">
            <div class="ar-hero-copy">
              <span class="ar-status-chip"><i class="ar-status-dot"></i>${rules.length} 条规则守护中 · 精确优先</span>
              <div class="ar-hero-kicker">${kpiCaption}</div>
              <div class="ar-hero-kpi-row">
                <span class="ar-hero-kpi-num">${kpiPrimaryNum}</span>
                <span class="ar-hero-kpi-unit">笔账单</span>
                ${stats.monthExpenseCount > 0 ? `<span class="ar-rate-pill">命中率 ${Number(stats.hitRatePct || 0)}%</span>` : ''}
              </div>
            </div>
            <img class="ar-hero-art" src="${esc(claySrc)}" alt="" draggable="false"/>
          </div>
          <div class="ar-hero-tray">
            <div class="ar-tray-flow">
              <span class="ar-tray-orb">${categoryStickerHtml(trayCat, traySub)}</span>
              <span class="ar-tray-raw">${esc(trayRaw)}</span>
              ${SVG.shortArrow}
              <span class="ar-tray-dest">${esc(trayDest)}</span>
            </div>
            <button type="button" class="ar-cta-hit" id="merchant-rule-add-btn">
              <span class="ar-cta-face">＋ 新建规则</span>
            </button>
          </div>
          <div class="ar-hero-metrics">
            <div class="ar-metric-col"><small>累计归整</small><b>${totalCount} 笔</b></div>
            <div class="ar-metric-col"><small>报销自动隔离</small><b>¥${esc(reimburseYuan)}</b></div>
            <button type="button" class="ar-metric-col" id="ar-jump-aliases">
              <small>店名美化词典</small>
              <b class="is-accent">${aliases.length} 项生效 ›</b>
            </button>
          </div>
        </section>

        ${buildFilterStripHtml(rules, aliases.length)}

        <div class="ar-white-card">
          ${filteredRules.length ? filteredRules.map(rule => {
            const chips = [];
            if (rule.matchMode === 'CONTAINS') chips.push('<span class="ar-mchip is-sky">含关键词</span>');
            else chips.push('<span class="ar-mchip is-well">精确商户</span>');
            if (Number(rule.afterHour ?? -1) >= 0) {
              const hh = String(rule.afterHour).padStart(2, '0');
              chips.push(`<span class="ar-mchip is-butter">${rule.afterHour >= 20 ? SVG.moon : ''}${hh}:00后</span>`);
            }
            if (Number(rule.minAmountCents || 0) > 0) {
              chips.push(`<span class="ar-mchip is-butter">满 ¥${esc(fmtMoneyCents(rule.minAmountCents))}</span>`);
            }
            if (rule.autoReimburse) chips.push('<span class="ar-mchip is-peach">自动待报销</span>');
            if (rule.autoTag) chips.push(`<span class="ar-mchip is-lavender">#${esc(rule.autoTag)}</span>`);
            if (rule.targetBookUid) {
              const bName = bookMap[rule.targetBookUid] || '指定账本';
              chips.push(`<span class="ar-mchip is-mint">→ ${esc(bName)}</span>`);
            }
            const destLabel = `${rule.category}${rule.subCategory ? ' · ' + rule.subCategory : ''}`;
            return `
              <button type="button" class="ar-rule-row" data-edit-rule="${esc(rule.merchantKey)}">
                <span class="ar-orb">${categoryStickerHtml(rule.category, rule.subCategory || '')}</span>
                <span class="ar-rule-main">
                  <span class="ar-rule-line1">
                    <span class="ar-rule-merchant">${esc(rule.merchantName)}</span>
                    ${SVG.shortArrow}
                    <span class="ar-rule-dest">${esc(destLabel)}</span>
                  </span>
                  <span class="ar-rule-chips">${chips.join('')}</span>
                </span>
                <span class="ar-rule-tail">${Number(rule.matchingBillCount || 0)} 笔 <i aria-hidden="true">›</i></span>
              </button>`;
          }).join('') : `
            <div class="ar-disc-row" style="justify-content:center;padding:1.4rem 1rem;">
              <span style="font-size:.78rem;color:var(--t2-muted);">该筛选下暂无规则，点上方「全部」查看或新建规则</span>
            </div>`}
        </div>

        ${activeFilter === 'all' ? buildDiscoveriesHtml(ws.discoveries) : ''}
      </div>`;
  }

  function openHub() {
    ensureLifecycleWired();
    closeOverlaySheet();
    const ws = loadWorkspace();
    const books = loadBooks();
    const bookMap = Object.fromEntries(books.map(b => [b.uid, b.name]));
    const html = activeFilter === 'aliases' ? buildAliasViewHtml(ws) : buildRulesHubHtml(ws, bookMap);

    const body = window.showBackupForm('自动归类', html, 'merchant-rules');
    syncBodyModeClass();
    if (window.ThemeTwoBackup?.setHeaderSlot) {
      window.ThemeTwoBackup.setHeaderSlot(
        `<button type="button" class="ar-top-pill-hit" id="ar-open-sandbox"><span class="ar-top-pill-face">${SVG.sparkle} 试算台</span></button>`,
        slot => {
          const sbBtn = slot.querySelector('#ar-open-sandbox');
          if (sbBtn) sbBtn.onclick = () => openSandboxSheet(ws, sbBtn);
        },
      );
    }

    if (!body) return;

    requestAnimationFrame(() => {
      const selectedPill = body.querySelector('.ar-filter-pill[aria-selected="true"]');
      selectedPill?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    });

    const addBtn = body.querySelector('#merchant-rule-add-btn');
    if (addBtn) addBtn.onclick = () => openEditor(null);

    const jumpAliases = body.querySelector('#ar-jump-aliases');
    if (jumpAliases) {
      jumpAliases.onclick = () => {
        activeFilter = 'aliases';
        openHub();
      };
    }

    body.querySelectorAll('[data-ar-filter]').forEach(tab => {
      tab.onclick = () => {
        activeFilter = tab.dataset.arFilter || 'all';
        openHub();
      };
    });

    body.querySelectorAll('[data-edit-rule]').forEach(row => {
      row.onclick = () => {
        const found = (ws.rules || []).find(r => r.merchantKey === row.dataset.editRule);
        if (found) openEditor(found);
      };
    });

    const discoveries = ws.discoveries || [];
    body.querySelectorAll('[data-disc-apply]').forEach(btn => {
      btn.onclick = () => {
        const d = discoveries[Number(btn.dataset.discApply || 0)];
        if (!d) return;
        const res = executeSaveRule({
          merchantName: d.merchantName,
          category: d.suggestedCategory,
          subCategory: d.suggestedSubCategory || '',
          applyToHistory: true,
          matchMode: 'EXACT',
          targetBookUid: null,
          autoTag: '',
          autoReimburse: Boolean(d.suggestedAutoReimburse),
          minAmountCents: 0,
          afterHour: Number(d.suggestedAfterHour ?? -1),
        });
        if (res?.ok) {
          const updated = Number(res.updatedCount || 0);
          if (typeof notify === 'function') {
            notify(updated > 0 ? `已归类「${d.merchantName}」· 同步更新 ${updated} 笔账单` : `已为「${d.merchantName}」建立归类规则`);
          }
          openHub();
        } else if (typeof notify === 'function') {
          notify(res?.error || '创建规则失败');
        }
      };
    });

    body.querySelectorAll('[data-disc-edit]').forEach(el => {
      el.onclick = () => {
        const d = discoveries[Number(el.dataset.discEdit || 0)];
        if (!d) return;
        openEditor(null, {
          matchMode: 'EXACT',
          merchantName: d.merchantName,
          category: d.suggestedCategory,
          subCategory: d.suggestedSubCategory || '',
          afterHour: Number(d.suggestedAfterHour ?? -1),
          autoReimburse: Boolean(d.suggestedAutoReimburse),
        });
      };
    });

    const recipes = starterRecipes();
    body.querySelectorAll('[data-recipe-idx]').forEach(cell => {
      cell.onclick = () => {
        const rc = recipes[Number(cell.dataset.recipeIdx || 0)];
        if (rc) openEditor(null, rc.preset);
      };
    });

    const addAliasBtn = body.querySelector('#ar-add-alias-btn');
    if (addAliasBtn) addAliasBtn.onclick = () => openAliasEditorSheet(null, addAliasBtn);

    const candidates = ws.aliasCandidates || [];
    body.querySelectorAll('[data-adopt-alias]').forEach(btn => {
      btn.onclick = () => {
        const c = candidates[Number(btn.dataset.adoptAlias || 0)];
        if (!c) return;
        saveAliasAction(c.rawPayee, c.suggestedDisplayName, true, () => openHub());
      };
    });

    const commonPresets = [
      { rawPayee: '上海拉扎斯信息科技有限公司', suggestedDisplayName: '饿了么' },
      { rawPayee: '北京三快在线科技有限公司', suggestedDisplayName: '美团' },
      { rawPayee: '铁塔能源有限公司', suggestedDisplayName: '铁塔充电' },
    ];
    body.querySelectorAll('[data-preset-alias]').forEach(btn => {
      btn.onclick = () => {
        const p = commonPresets[Number(btn.dataset.presetAlias || 0)];
        if (!p) return;
        saveAliasAction(p.rawPayee, p.suggestedDisplayName, true, () => openHub());
      };
    });

    body.querySelectorAll('[data-edit-alias]').forEach(row => {
      row.onclick = () => {
        const item = (ws.aliases || [])[Number(row.dataset.editAlias || 0)];
        if (item) openAliasEditorSheet(item, row);
      };
    });
  }

  /* ---------- Screen 03: Block Rule Builder ---------- */
  function openEditor(existing = null, preset = null) {
    ensureLifecycleWired();
    closeOverlaySheet();
    const isEdit = Boolean(existing?.merchantKey);
    const ws = loadWorkspace();
    const cats = expenseCategories();
    const books = loadBooks();
    const bookMap = Object.fromEntries(books.map(b => [b.uid, b.name]));

    const src = existing || preset || {};
    const state = {
      existingKey: existing?.merchantKey || '',
      matchMode: src.matchMode === 'CONTAINS' ? 'CONTAINS' : 'EXACT',
      merchantName: src.merchantName || '',
      category: cats.includes(src.category) ? src.category : (cats[0] || '餐饮'),
      subCategory: src.subCategory || '',
      minAmountYuan: Number(src.minAmountCents || 0) > 0 ? fmtExactYuan(src.minAmountCents) : '',
      afterHour: Number(src.afterHour ?? -1),
      autoTag: (src.autoTag || '').replace(/^#+/, ''),
      targetBookUid: src.targetBookUid || '',
      autoReimburse: Boolean(src.autoReimburse),
      applyHistory: true,
      previewCount: Number(existing?.matchingBillCount || 0),
    };
    draftState = state;

    const hotWords = [
      ...(Array.isArray(ws.hotMerchants) ? ws.hotMerchants.map(w => w.slice(0, 6)) : []),
      '瑞幸', '滴滴', '美团', '山姆',
    ].filter((v, i, arr) => v && arr.indexOf(v) === i).slice(0, 4);

    const timePresets = [
      { v: -1, label: '全天', icon: '' },
      { v: 21, label: '21:00后', icon: SVG.moon },
      { v: 18, label: '18:00后', icon: SVG.sunset },
      { v: 12, label: '12:00后', icon: '' },
    ];
    if (state.afterHour >= 0 && !timePresets.some(t => t.v === state.afterHour)) {
      timePresets.push({ v: state.afterHour, label: `${String(state.afterHour).padStart(2, '0')}:00后`, icon: '' });
    }

    const title = isEdit ? '编辑智能规则' : '新建智能规则';
    const html = `
      <form id="merchant-rule-form" class="ar-shell" data-rule-key="${esc(state.existingKey)}" novalidate>
        <section class="ar-live-card" aria-live="polite">
          <div class="ar-live-head">
            <span style="display:inline-flex;align-items:center;gap:.24rem;">${SVG.sparkle} 规则流水线实时预览</span>
            <span class="ar-hit-pill" id="ar-live-hit-pill">${SVG.bolt} 匹配历史 ${state.previewCount} 笔支出</span>
          </div>
          <div class="ar-live-formula">
            <span class="ar-live-if" id="ar-live-if-text"></span>
            <span class="ar-live-then-group">
              ${SVG.flowArrow}
              <span class="ar-live-then" id="ar-live-then-chips"></span>
            </span>
          </div>
        </section>

        <section class="ar-builder-card">
          <div class="ar-block-title">
            <span class="ar-step-tag ar-mchip is-sky">IF 条件</span>
            <span>当支出账单满足</span>
          </div>
          <div class="ar-seg-track" role="group" aria-label="匹配方式">
            <button type="button" class="ar-seg-btn" data-rule-mode="EXACT" aria-pressed="${state.matchMode === 'EXACT'}">精确商户名称</button>
            <button type="button" class="ar-seg-btn" data-rule-mode="CONTAINS" aria-pressed="${state.matchMode === 'CONTAINS'}">包含关键词</button>
          </div>
          <div class="ar-input-wrap">
            <input id="merchant-rule-name" class="ar-text-input" type="text" maxlength="120" autocomplete="off"
              aria-label="商户或关键词"
              placeholder="${state.matchMode === 'CONTAINS' ? '输入关键词，如：瑞幸、滴滴、充电' : '输入精确商户，如：山姆会员商店'}"
              value="${esc(state.merchantName)}"/>
            <span class="ar-input-hint" id="ar-mode-hint">${state.matchMode === 'CONTAINS' ? '2~40 字' : '精确全名'}</span>
          </div>
          <div class="ar-hot-row">
            <span>账本热词：</span>
            ${hotWords.map(w => `<button type="button" class="ar-hot-chip" data-hot-word="${esc(w)}">${esc(w)}</button>`).join('')}
          </div>
          <div class="ar-cond-row">
            <span class="ar-cond-label">消费时段</span>
            <div class="ar-time-chips">
              ${timePresets.map(tp => `
                <button type="button" class="ar-time-chip" data-after-hour="${tp.v}" aria-pressed="${state.afterHour === tp.v}">
                  ${tp.icon}${esc(tp.label)}
                </button>`).join('')}
            </div>
          </div>
          <div class="ar-cond-row">
            <label for="merchant-rule-min-amount" class="ar-cond-label">金额门槛（选填）</label>
            <span class="ar-amt-pill">
              <span>满 ¥</span>
              <input id="merchant-rule-min-amount" class="ar-amt-input" type="text" inputmode="decimal" maxlength="10"
                placeholder="0 不限" value="${esc(state.minAmountYuan)}"/>
              ${SVG.edit}
            </span>
          </div>
        </section>

        <section class="ar-builder-card">
          <div class="ar-block-title">
            <span class="ar-step-tag ar-mchip is-peach">THEN 动作</span>
            <span>自动执行分拣</span>
          </div>
          <div class="ar-then-list">
            <div class="ar-then-row">
              <div class="ar-then-key">
                <b>自动归入分类</b>
                <small>支持直达二级子类</small>
              </div>
              <button type="button" class="ar-cat-trigger" id="ar-cat-picker-btn">
                <span class="ar-cat-mini-orb" id="ar-cat-mini-orb">${categoryStickerHtml(state.category, state.subCategory)}</span>
                <span id="ar-cat-picker-label">${esc(state.category)}${state.subCategory ? ' · ' + esc(state.subCategory) : ''}</span>
                <span aria-hidden="true">▾</span>
              </button>
            </div>
            <div class="ar-then-row">
              <div class="ar-then-key"><b>分流至目标账本</b></div>
              <button type="button" class="ar-book-trigger" id="ar-book-picker-btn">
                ${SVG.book}
                <span id="ar-book-picker-label">${esc(state.targetBookUid ? (bookMap[state.targetBookUid] || '指定账本') : '保持当前账本')}</span>
                <span aria-hidden="true">▾</span>
              </button>
            </div>
            <div class="ar-then-row">
              <div class="ar-then-key"><label for="merchant-rule-auto-tag"><b>自动附加 #标签</b></label></div>
              <span class="ar-tag-pill-box">
                <span>#</span>
                <input id="merchant-rule-auto-tag" class="ar-tag-input" type="text" maxlength="20" autocomplete="off"
                  placeholder="选填" value="${esc(state.autoTag)}"/>
                ${SVG.edit}
              </span>
            </div>
            <div class="ar-then-row">
              <div class="ar-then-key">
                <b>自动标为待报销</b>
                <small>同步开启预算隔离，不占生活预算</small>
              </div>
              <button type="button" role="switch" class="ar-jelly-switch" id="ar-reimburse-switch" aria-label="自动标为待报销" aria-checked="${state.autoReimburse}">
                <span class="ar-switch-knob"></span>
              </button>
            </div>
          </div>
        </section>

        <div class="ar-editor-foot">
          <label class="ar-sync-check">
            <input type="checkbox" id="merchant-rule-apply-history" checked/>
            <span id="ar-sync-copy">保存后立即同步刷新历史匹配的账单</span>
          </label>
          <p class="ar-field-error" id="merchant-rule-error" role="alert"></p>
          <div class="ar-dual-bar">
            <button type="button" class="ar-btn-cancel" id="merchant-rule-cancel">取消</button>
            <button type="submit" class="ar-btn-save" id="merchant-rule-submit">保存并生效</button>
          </div>
        </div>
      </form>`;

    const body = window.showBackupForm(title, html, 'merchant-rule-editor');
    syncBodyModeClass();
    if (window.ThemeTwoBackup?.setHeaderSlot) {
      if (isEdit) {
        window.ThemeTwoBackup.setHeaderSlot(
          `<button type="button" class="ar-top-pill-hit" id="ar-delete-rule-top"><span class="ar-top-pill-face is-danger">删除</span></button>`,
          slot => {
            const delBtn = slot.querySelector('#ar-delete-rule-top');
            if (!delBtn) return;
            delBtn.onclick = () => {
              const b = bridge();
              if (!b?.deleteMerchantCategoryRule) {
                if (typeof notify === 'function') notify('请在 Android 应用中删除规则');
                return;
              }
              const res = safeParse(b.deleteMerchantCategoryRule(state.existingKey));
              if (!res?.ok) {
                if (typeof notify === 'function') notify(res?.error || '删除失败');
                return;
              }
              if (typeof refresh === 'function') refresh(true);
              if (typeof notify === 'function') notify(`已删除规则「${existing.merchantName}」`);
              openHub();
            };
          },
        );
      } else {
        window.ThemeTwoBackup.setHeaderSlot('');
      }
    }

    if (!body) return;

    const nameInput = body.querySelector('#merchant-rule-name');
    const modeHint = body.querySelector('#ar-mode-hint');
    const minInput = body.querySelector('#merchant-rule-min-amount');
    const tagInput = body.querySelector('#merchant-rule-auto-tag');
    const catBtn = body.querySelector('#ar-cat-picker-btn');
    const catOrb = body.querySelector('#ar-cat-mini-orb');
    const catLabel = body.querySelector('#ar-cat-picker-label');
    const bookBtn = body.querySelector('#ar-book-picker-btn');
    const bookLabel = body.querySelector('#ar-book-picker-label');
    const reimbSwitch = body.querySelector('#ar-reimburse-switch');
    const applyCheck = body.querySelector('#merchant-rule-apply-history');
    const syncCopy = body.querySelector('#ar-sync-copy');
    const liveIf = body.querySelector('#ar-live-if-text');
    const liveThen = body.querySelector('#ar-live-then-chips');
    const liveHit = body.querySelector('#ar-live-hit-pill');
    const errEl = body.querySelector('#merchant-rule-error');

    const computeMinCents = () => {
      const txt = (minInput.value || '').trim();
      if (!txt || !/^\d+(?:\.\d{1,2})?$/.test(txt)) return 0;
      return Math.round(Number(txt) * 100);
    };

    const refreshPreviewCount = () => {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(() => {
        const cleanName = (nameInput.value || '').trim();
        const minCents = computeMinCents();
        let cnt = 0;
        const b = bridge();
        if (b?.previewAutoRule) {
          const parsed = safeParse(b.previewAutoRule(JSON.stringify({
            matchMode: state.matchMode,
            merchantName: cleanName,
            minAmountCents: minCents,
            afterHour: state.afterHour,
          })));
          if (parsed?.ok) cnt = Number(parsed.matchingCount || 0);
        } else if (cleanName && typeof records !== 'undefined' && Array.isArray(records)) {
          const probe = { matchMode: state.matchMode, merchantName: cleanName, minAmountCents: minCents, afterHour: state.afterHour };
          cnt = records.filter(r => r && (r.direction === 'EXPENSE' || r.type === 'expense') && jsRuleMatches(probe, r.merchant, r.amountCents || 0, r.occurredAt || Date.now())).length;
        }
        state.previewCount = cnt;
        liveHit.innerHTML = `${SVG.bolt} 匹配历史 ${cnt} 笔支出`;
        syncCopy.innerHTML = cnt > 0
          ? `保存后立即同步刷新历史匹配的 <b style="color:var(--t2-accent-strong);">${cnt} 笔</b> 账单`
          : '保存后对后续新入账与历史匹配账单立即生效';
      }, 60);
    };

    const syncLiveFormula = () => {
      state.merchantName = (nameInput.value || '').trim();
      state.minAmountYuan = (minInput.value || '').trim();
      state.autoTag = (tagInput.value || '').trim().replace(/^#+/, '');

      const condParts = [];
      if (state.merchantName) {
        condParts.push(state.matchMode === 'CONTAINS' ? `含「${state.merchantName}」` : `「${state.merchantName}」`);
      } else {
        condParts.push(state.matchMode === 'CONTAINS' ? '输入关键词…' : '输入商户名…');
      }
      if (state.afterHour >= 0) condParts.push(`${String(state.afterHour).padStart(2, '0')}:00后`);
      const minCents = computeMinCents();
      if (minCents > 0) condParts.push(`满¥${fmtMoneyCents(minCents)}`);
      liveIf.textContent = condParts.join(' · ');

      const thenChips = [];
      thenChips.push(`<span class="ar-mchip is-peach">${esc(state.category)}${state.subCategory ? '·' + esc(state.subCategory) : ''}</span>`);
      if (state.autoReimburse) thenChips.push('<span class="ar-mchip is-mint">待报销</span>');
      else if (state.autoTag) thenChips.push(`<span class="ar-mchip is-lavender">#${esc(state.autoTag)}</span>`);
      else if (state.targetBookUid) {
        thenChips.push(`<span class="ar-mchip is-sky">→ ${esc(bookMap[state.targetBookUid] || '指定账本')}</span>`);
      }
      liveThen.innerHTML = thenChips.join('');
      refreshPreviewCount();
    };

    body.querySelectorAll('[data-rule-mode]').forEach(btn => {
      btn.onclick = () => {
        state.matchMode = btn.dataset.ruleMode === 'CONTAINS' ? 'CONTAINS' : 'EXACT';
        body.querySelectorAll('[data-rule-mode]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.ruleMode === state.matchMode)));
        nameInput.placeholder = state.matchMode === 'CONTAINS' ? '输入关键词，如：瑞幸、滴滴、充电' : '输入精确商户，如：山姆会员商店';
        modeHint.textContent = state.matchMode === 'CONTAINS' ? '2~40 字' : '精确全名';
        syncLiveFormula();
      };
    });

    body.querySelectorAll('[data-hot-word]').forEach(chip => {
      chip.onclick = () => {
        nameInput.value = chip.dataset.hotWord || '';
        syncLiveFormula();
        nameInput.focus({ preventScroll: true });
      };
    });

    body.querySelectorAll('[data-after-hour]').forEach(chip => {
      chip.onclick = () => {
        state.afterHour = parseInt(chip.dataset.afterHour || '-1', 10);
        body.querySelectorAll('[data-after-hour]').forEach(x => x.setAttribute('aria-pressed', String(parseInt(x.dataset.afterHour, 10) === state.afterHour)));
        syncLiveFormula();
      };
    });

    nameInput.oninput = syncLiveFormula;
    minInput.oninput = syncLiveFormula;
    tagInput.oninput = syncLiveFormula;

    catBtn.onclick = () => {
      openCategoryPickerSheet(state.category, state.subCategory, (nextCat, nextSub) => {
        state.category = nextCat;
        state.subCategory = nextSub;
        catOrb.innerHTML = categoryStickerHtml(nextCat, nextSub);
        catLabel.textContent = `${nextCat}${nextSub ? ' · ' + nextSub : ''}`;
        syncLiveFormula();
      }, catBtn);
    };

    bookBtn.onclick = () => {
      openBookPickerSheet(books, state.targetBookUid, nextUid => {
        state.targetBookUid = nextUid;
        bookLabel.textContent = nextUid ? (bookMap[nextUid] || '指定账本') : '保持当前账本';
        syncLiveFormula();
      }, bookBtn);
    };

    reimbSwitch.onclick = () => {
      state.autoReimburse = !state.autoReimburse;
      reimbSwitch.setAttribute('aria-checked', String(state.autoReimburse));
      syncLiveFormula();
    };

    body.querySelector('#merchant-rule-cancel').onclick = () => openHub();

    body.querySelector('#merchant-rule-form').onsubmit = e => {
      e.preventDefault();
      errEl.textContent = '';
      const merchantName = (nameInput.value || '').trim();
      if (state.matchMode === 'CONTAINS') {
        if (merchantName.length < 2 || merchantName.length > 40 || merchantName.includes('#')) {
          errEl.textContent = '关键词需输入 2 至 40 个字符，且不能包含 #';
          nameInput.focus();
          return;
        }
        if (cats.includes(merchantName)) {
          errEl.textContent = '关键词不能直接与分类名称相同，请填写具体品牌或特征词';
          nameInput.focus();
          return;
        }
      } else if (!isRememberable(merchantName)) {
        errEl.textContent = '请输入具体的消费商户名称（不含微信支付/转账等通用词）';
        nameInput.focus();
        return;
      }

      const minText = (minInput.value || '').trim();
      if (minText && !/^\d+(?:\.\d{1,2})?$/.test(minText)) {
        errEl.textContent = '最低金额格式无效（最多支持两位小数）';
        minInput.focus();
        return;
      }
      const minAmountCents = minText ? Math.round(Number(minText) * 100) : 0;
      const autoTag = (tagInput.value || '').trim().replace(/^#+/, '');
      if (autoTag && /[\s#,，;；/、]/.test(autoTag)) {
        errEl.textContent = '标签不能包含空格、逗号或特殊符号';
        tagInput.focus();
        return;
      }

      const res = executeSaveRule({
        merchantName,
        category: state.category,
        subCategory: state.subCategory,
        applyToHistory: Boolean(applyCheck.checked),
        matchMode: state.matchMode,
        targetBookUid: state.targetBookUid || null,
        autoTag,
        autoReimburse: state.autoReimburse,
        minAmountCents,
        afterHour: state.afterHour,
      }, state.existingKey);

      if (!res?.ok) {
        errEl.textContent = res?.error || '规则保存失败，请重试';
        return;
      }
      const updated = Number(res.updatedCount || 0);
      if (typeof notify === 'function') {
        notify(updated > 0 ? `规则已生效 · 同步刷新 ${updated} 笔历史账单` : '智能归类规则已保存');
      }
      if (activeFilter === 'aliases') activeFilter = 'all';
      openHub();
    };

    syncLiveFormula();
  }

  function count() {
    const b = bridge();
    if (!b?.merchantCategoryRules) return 0;
    const parsed = safeParse(b.merchantCategoryRules());
    return Array.isArray(parsed?.rules) ? parsed.rules.length : 0;
  }

  function handleBack() {
    if (closeOverlaySheet()) return true;
    const screen = document.getElementById('backup-center');
    if (screen && screen.dataset.step === 'merchant-rule-editor') {
      openHub();
      return true;
    }
    return false;
  }

  function captureState() {
    const screen = document.getElementById('backup-center');
    const step = screen?.dataset?.step || 'merchant-rules';
    return {
      step,
      filter: activeFilter,
      draft: step === 'merchant-rule-editor' && draftState ? { ...draftState } : null,
    };
  }

  function restoreState(saved) {
    if (!saved) return;
    if (saved.filter) activeFilter = saved.filter;
    openHub();
    if (saved.step === 'merchant-rule-editor' && saved.draft) {
      const ws = loadWorkspace();
      const existing = saved.draft.existingKey
        ? (ws.rules || []).find(r => r.merchantKey === saved.draft.existingKey)
        : null;
      openEditor(existing, saved.draft);
    }
  }

  return {
    openHub,
    openEditor,
    count,
    handleBack,
    captureState,
    restoreState,
    closeOverlaySheet,
  };
})();
