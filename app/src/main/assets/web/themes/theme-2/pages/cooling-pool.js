'use strict';

function themeTwoCoolingPoolPage(assets) {
  const backIcon = `<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg>`;
  return `
  <section id="cooling-pool" class="screen app cooling-pool-page" aria-labelledby="cooling-pool-title">
    <header class="cp-header">
      <button type="button" id="cooling-pool-back" class="cp-back-btn" aria-label="返回">${backIcon}</button>
      <h1 id="cooling-pool-title" tabindex="-1">购物冷静期</h1>
      <div class="cp-header-actions" id="cooling-pool-head-acts" hidden>
        <button type="button" id="cooling-pool-top-act" class="cp-top-act">＋ 寄存</button>
      </div>
    </header>
    <div id="cooling-pool-body" class="cp-body"></div>
  </section>`;
}

window.ThemeTwoCoolingPool = (() => {
  const COOLING_TYPES = [
    { key: 'digital', art: 'office', tone: 'sky', label: '数码', fullLabel: '数码外设', category: '购物', defaultHours: 168, placeholder: '如：降噪耳机、机械键盘' },
    { key: 'fashion', art: 'clothing', tone: 'peach', label: '穿搭', fullLabel: '穿搭鞋包', category: '服饰', defaultHours: 72, placeholder: '如：冲锋衣、跑鞋、通勤包' },
    { key: 'beauty', art: 'beauty', tone: 'lavender', label: '美妆', fullLabel: '美妆个护', category: '购物', defaultHours: 72, placeholder: '如：护肤礼盒、香水、吹风机' },
    { key: 'home', art: 'lighting', tone: 'butter', label: '居家', fullLabel: '居家好物', category: '日用', defaultHours: 72, placeholder: '如：咖啡机、氛围灯、四件套' },
    { key: 'game', art: 'entertainment', tone: 'mint', label: '潮玩', fullLabel: '游戏潮玩', category: '娱乐', defaultHours: 72, placeholder: '如：游戏卡带、手办、周边' },
    { key: 'food', art: 'dessert', tone: 'butter', label: '美食', fullLabel: '零食茶饮', category: '餐饮', defaultHours: 24, placeholder: '如：精品咖啡豆、甜品礼盒' },
  ];

  const DURATION_SEGMENTS = [
    { hours: 24, short: '24小时', badge: '24h', hint: '睡一觉再看', desc: '小额试水 · 睡一觉再决定' },
    { hours: 72, short: '3天', badge: '3天', hint: '经典过滤', desc: '经典冷静期 · 过滤多数冲动' },
    { hours: 168, short: '7天', badge: '7天', hint: '跨周末思考', desc: '跨越周末再看 · 过滤种草上头' },
    { hours: 336, short: '14天', badge: '14天', hint: '重度防吃灰', desc: '长周期冷静 · 彻底检验是否刚需' },
  ];

  const REASON_CHIPS = ['限时凑单', '博主种草', '旧物想升级', '犒劳自己', '直播上头'];

  const SOBER_CHECKS = [
    { key: 'no_dup', label: '家里无替代品' },
    { key: 'high_freq', label: '近30天高频用' },
    { key: 'full_price', label: '不打折也愿买' },
  ];

  const ui = {
    view: 'list',          // list | create | decide
    filter: 'active',      // active | matured | history
    returnPage: 'home',
    directExternal: false,
    editingId: 0,
    decidingId: 0,
    decideInitForId: 0,
    decideAmount: '',
    soberChecks: { no_dup: false, high_freq: false, full_price: false },
    syncToLedger: true,
    syncToGear: null,
    confirmDeleteId: 0,
    wishNudge: null,
    nudgeTimer: 0,
    clipboardOffer: null,
    clipCheckedOnce: false,
    dismissedClipSig: '',
    showPasteBox: false,
    pasteText: '',
    regretByType: null,
    draft: null,
    photoReqId: '',
    recognizingPhoto: false,
    tickTimer: 0,
  };

  function el(id) { return document.getElementById(id); }
  function assetsRoot() { return window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/'; }
  function esc(v) {
    if (typeof window.escapeText === 'function') return window.escapeText(v);
    return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fmtYuan(cents) {
    const n = Number(cents || 0);
    const abs = Math.abs(n);
    const body = typeof window.money === 'function'
      ? window.money(abs)
      : (abs / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `${n < 0 ? '-' : ''}¥${body}`;
  }
  function fmtCompactYuan(cents) {
    return fmtYuan(cents).replace(/\.00$/, '');
  }
  function centsToInputYuan(cents) {
    const n = Number(cents || 0);
    if (n <= 0) return '';
    return n % 100 === 0 ? String(n / 100) : (n / 100).toFixed(2);
  }
  function parseYuanToCents(raw) {
    const cleaned = String(raw ?? '').trim().replace(/^¥/, '').replace(/,/g, '');
    if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
    const [y, f = ''] = cleaned.split('.');
    const total = Number(y) * 100 + Number(f.padEnd(2, '0'));
    return Number.isSafeInteger(total) && total > 0 ? total : null;
  }
  function currentMonthIso() {
    if (typeof window.localMonth === 'function') return window.localMonth(Date.now());
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }
  function fmtShortDateTime(ms) {
    if (!ms) return '';
    const d = new Date(Number(ms));
    if (Number.isNaN(d.getTime())) return '';
    const pad = n => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  function fmtShortDate(ms) {
    if (!ms) return '';
    const d = new Date(Number(ms));
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, '0')}`;
  }
  function localDateIso() {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  function gearPresetForItem(item) {
    const s = `${item?.name || ''} ${item?.category || ''} ${item?.reason || ''}`;
    if (/相机|镜头|大疆|pocket|摄影|三脚架/i.test(s)) return { category: '影像器材', icon: 'camera' };
    if (/手机|iphone|耳机|音箱|音响|手表|手环|充电/i.test(s)) return { category: '数码装备', icon: 'mobile' };
    if (/switch|ps5|xbox|steam|游戏|卡带|手办|盲盒|潮玩|掌机/i.test(s)) return { category: '游戏潮玩', icon: 'gamepad' };
    if (/健身|球拍|羽毛球|网球|露营|帐篷|单车|骑行|跑步|运动/i.test(s)) return { category: '运动户外', icon: 'dumbbell' };
    if (/护肤|口红|精华|面霜|香水|美妆|吹风机|美容/i.test(s)) return { category: '美妆个护', icon: 'sparkles' };
    if (item?.category === '服饰' || /鞋|靴|衣|裤|裙|外套|冲锋衣|羽绒服|穿搭|包/i.test(s)) return { category: '穿搭鞋包', icon: 'bag' };
    if (item?.category === '日用' || /咖啡机|空气炸锅|扫地|洗地|投影|台灯|床品|四件套|家电|家具|工学椅/i.test(s)) return { category: '居家好物', icon: 'home' };
    return { category: '数码装备', icon: 'laptop' };
  }
  function durationShortLabel(hours) {
    const h = Number(hours || 72);
    if (h === 24) return '24h';
    if (h === 72) return '3天';
    if (h === 168) return '7天';
    if (h === 336) return '14天';
    return h >= 24 && h % 24 === 0 ? `${h / 24}天` : `${h}h`;
  }
  function formatCountdown(remainingMs, matured) {
    const ms = Number(remainingMs || 0);
    if (matured || ms <= 0) return '冷静已满期 · 可拍板';
    const totalMins = Math.max(1, Math.ceil(ms / 60000));
    if (totalMins < 60) return `还剩 ${totalMins} 分钟`;
    const totalHours = Math.floor(totalMins / 60);
    const remMins = totalMins % 60;
    if (totalHours < 24) {
      return remMins > 0 ? `还剩 ${totalHours}小时${remMins}分` : `还剩 ${totalHours}小时`;
    }
    const days = Math.floor(totalHours / 24);
    const remHours = totalHours % 24;
    return remHours > 0 ? `还剩 ${days}天${remHours}小时` : `还剩 ${days}天`;
  }
  function formatShortCountdown(remainingMs, matured) {
    const ms = Number(remainingMs || 0);
    if (matured || ms <= 0) return '已满期';
    const totalMins = Math.max(1, Math.ceil(ms / 60000));
    if (totalMins < 60) return `${totalMins}分`;
    const totalHours = Math.floor(totalMins / 60);
    if (totalHours < 24) return `${totalHours}小时`;
    const days = Math.floor(totalHours / 24);
    const remHours = totalHours % 24;
    return remHours > 0 ? `${days}天${remHours}h` : `${days}天`;
  }
  function typeMeta(key) {
    return COOLING_TYPES.find(t => t.key === key) || COOLING_TYPES[0];
  }
  function inferTypeKeyFromItem(item) {
    const s = `${item?.name || ''} ${item?.category || ''} ${item?.reason || ''}`;
    if (/护肤|口红|精华|面霜|香水|美妆|面膜|防晒|洗护|吹风机|美容/i.test(s)) return 'beauty';
    if (item?.category === '服饰' || /鞋|靴|衣|裤|裙|外套|冲锋衣|羽绒服|穿搭|帽|围巾/i.test(s)) return 'fashion';
    if (item?.category === '日用' || /咖啡机|空气炸锅|扫地|洗地|投影|台灯|香薰|床品|四件套|收纳|锅|杯|家电|家具/i.test(s)) return 'home';
    if (item?.category === '娱乐' || /switch|ps5|xbox|steam|游戏|卡带|手办|盲盒|潮玩|周边|演唱会|演出|门票/i.test(s)) return 'game';
    if (item?.category === '餐饮' || /咖啡|奶茶|零食|蛋糕|甜品|巧克力|茶|酒|火锅|美食/i.test(s)) return 'food';
    return 'digital';
  }
  function inferVisualForItem(item) {
    const typeKey = inferTypeKeyFromItem(item);
    const tone = typeMeta(typeKey).tone;
    const s = `${item?.name || ''} ${item?.category || ''} ${item?.reason || ''}`;
    if (/耳机|音箱|音响|麦克风|黑胶|听歌|专辑/i.test(s)) return { art: 'music', tone };
    if (/相机|镜头|大疆|pocket|摄影|三脚架/i.test(s)) return { art: 'photography', tone };
    if (/iphone|ipad|手机|平板|键盘|鼠标|笔记本|电脑|macbook|显示器|显卡|数码|充电/i.test(s)) return { art: 'office', tone };
    if (/switch|ps5|xbox|steam|游戏|卡带|手办|盲盒|潮玩|周边|演唱会|演出|门票/i.test(s)) return { art: 'entertainment', tone };
    if (/护肤|口红|精华|面霜|香水|美妆|面膜|防晒|洗护|吹风机|美容/i.test(s)) return { art: 'beauty', tone };
    if (/鞋|靴|衣|裤|裙|外套|冲锋衣|羽绒服|穿搭|帽|围巾/i.test(s)) return { art: 'clothing', tone };
    if (/健身|球拍|羽毛球|网球|露营|帐篷|单车|骑行|游泳|瑜伽|筋膜枪|户外/i.test(s)) return { art: 'fitness', tone: 'mint' };
    if (/咖啡机|空气炸锅|扫地|洗地|家电/i.test(s)) return { art: 'appliances', tone };
    if (/投影|影院|电影/i.test(s)) return { art: 'cinema', tone };
    if (/台灯|氛围灯|灯/i.test(s)) return { art: 'lighting', tone };
    if (/椅|桌|沙发|柜|家具|工学椅/i.test(s)) return { art: 'furniture', tone };
    if (/床品|四件套|被|枕/i.test(s)) return { art: 'linen', tone };
    if (/锅|杯|壶|收纳/i.test(s)) return { art: 'cookware', tone };
    if (/香薰/i.test(s)) return { art: 'home', tone };
    if (/咖啡|奶茶|零食|蛋糕|甜品|巧克力|茶|酒|火锅|美食/i.test(s)) return { art: 'dessert', tone };
    if (/课|会员|vip|年卡|订阅|书|专栏|考试|培训/i.test(s)) return { art: 'classes', tone: 'lavender' };
    if (item?.category === '服饰') return { art: 'clothing', tone };
    if (item?.category === '日用') return { art: 'appliances', tone };
    if (item?.category === '娱乐') return { art: 'entertainment', tone };
    if (item?.category === '餐饮') return { art: 'dessert', tone };
    if (item?.category === '教育') return { art: 'classes', tone: 'lavender' };
    return { art: 'shopping', tone };
  }
  function photoUrlForKey(key) {
    const clean = String(key || '').trim();
    if (!clean) return '';
    if (clean.startsWith('data:') || clean.startsWith('http://') || clean.startsWith('https://')) return clean;
    return `https://appassets.androidplatform.net/cooling-photo/${clean}`;
  }
  function previewFullPhoto(key, title = '种草截图') {
    const previewUrl = photoUrlForKey(key);
    if (!previewUrl) return;
    if (typeof window.showSheet === 'function' && window.LedgerThemes?.overlay) {
      window.showSheet(title || '种草截图', window.LedgerThemes.overlay('capture-image', { escapeText: esc, previewUrl }));
      el('sheet')?.classList.add('capture-viewer');
    }
  }
  function stickerImg(artName, cls = 'cp-sticker') {
    return `<img class="category-image ${cls}" src="${assetsRoot()}category-icons/${artName}.png" alt="" draggable="false">`;
  }
  function capsuleClayImg(cls = 'cp-clay-art') {
    return `<img class="${cls}" src="${assetsRoot()}cooling-capsule-clay.webp" alt="" decoding="async" draggable="false">`;
  }
  function scanGlyphSvg() {
    return `<svg class="cp-inline-svg" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
      <rect x="2.2" y="3" width="13.6" height="12" rx="3" fill="none" stroke="currentColor" stroke-width="1.6"/>
      <circle cx="6.4" cy="7.2" r="1.3" fill="currentColor"/>
      <path d="m3.5 13 3.7-3.4 2.7 2.4 2.2-1.9 2.4 2.9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
  }
  function linkGlyphSvg() {
    return `<svg class="cp-inline-svg" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
      <path d="M7.5 10.5a3.5 3.5 0 0 0 5 0l2.1-2.1a3.5 3.5 0 0 0-5-5l-1.1 1.1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M10.5 7.5a3.5 3.5 0 0 0-5 0L3.4 9.6a3.5 3.5 0 0 0 5 5l1.1-1.1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
    </svg>`;
  }
  function editGlyphSvg() {
    return `<svg class="cp-inline-svg" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
      <path d="m12.3 2.8 2.9 2.9L6.4 14.5l-3.6.7.7-3.6 8.8-8.8Z" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/>
    </svg>`;
  }
  function toast(msg) {
    if (typeof window.notify === 'function') window.notify(msg);
  }
  function bridgeObj() {
    return (typeof native !== 'undefined' && native) || window.LedgerNative || null;
  }
  function callNative(method, ...args) {
    const b = bridgeObj();
    if (!b || typeof b[method] !== 'function') return null;
    try { return JSON.parse(b[method](...args)); }
    catch (_) { return { ok: false, error: '操作读取失败，请重试' }; }
  }
  function readSafeBudget() {
    const res = callNative('safeToSpendOverview', currentMonthIso());
    return res && res.ok ? res : null;
  }
  function readActiveWishGoal(preferredId = 0) {
    const goals = typeof ledgerView !== 'undefined' ? ledgerView?.summary?.plans?.goals : null;
    if (!Array.isArray(goals)) return null;
    if (preferredId) {
      const exact = goals.find(g => Number(g.id) === Number(preferredId) && Number(g.target || 0) > Number(g.saved || 0));
      if (exact) return exact;
    }
    return goals.find(g => Number(g.target || 0) > Number(g.saved || 0)) || null;
  }

  /* ---------- Client-side E-commerce Share / Link Parser ---------- */
  function parseShoppingTextClient(raw) {
    const trimmed = String(raw || '').trim().slice(0, 800);
    if (trimmed.length < 2) return null;
    if (/(?<![A-Z0-9])77(?:VIP|BOOK|INV)[-A-Z0-9]{4,32}/i.test(trimmed)) return null;

    const urlMatch = trimmed.match(/https?:\/\/\S+/i);
    let sourceUrl = '';
    if (urlMatch) {
      const candidateUrl = urlMatch[0].replace(/[)）\]】」』,，.。;；!！]+$/g, '');
      if (/^https:\/\//i.test(candidateUrl) && candidateUrl.length >= 10 && candidateUrl.length <= 300) {
        sourceUrl = 'https://' + candidateUrl.slice(8);
      }
    }

    const withoutTokens = trimmed
      .replace(/https?:\/\/\S+/gi, ' ')
      .replace(/\b\d{1,2}\s*[¥￥]\s*/g, ' ')
      .replace(/[¥￥$€£¢₳][A-Za-z0-9]{5,20}[¥￥$€£¢₳]?/g, ' ')
      .replace(/(?:\b(?:CZ|HU|MF|CA)\d{4}\b|tk=[A-Za-z0-9]+)/gi, ' ');

    const priceRegex = /(券后价?|到手价?|折后价?|预估到手|秒杀价?|特惠价?|实付|合计|现价)?\s*[¥￥]\s*([0-9]{1,6}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?)/g;
    let bestPriceCents = null;
    let bestPriceScore = -9999;
    let m;
    while ((m = priceRegex.exec(withoutTokens)) !== null) {
      const prefix = m[1] || '';
      const cleanedNum = (m[2] || '').replace(/,/g, '');
      const cents = parseYuanToCents(cleanedNum);
      if (!cents) continue;
      const before = withoutTokens.slice(Math.max(0, m.index - 8), m.index);
      if (!prefix && /(?:立减|满\s*\d+\s*减|优惠|省|定金)\s*$/.test(before)) continue;
      let score = 20;
      if (prefix) score += 50;
      if (cents >= 100 && cents <= 5000000) score += 15;
      if (score > bestPriceScore) {
        bestPriceScore = score;
        bestPriceCents = cents;
      }
    }

    const badgePrefix = /^(?:【[^】]{1,8}】|\[[^\]]{1,8}\]|天猫超市|天猫国际|天猫|淘宝|京东超市|京东自营|自营|百亿补贴|品牌直降|官方正品|新品上市|新品|热销|爆款)\s*/;
    const uiChromeExact = /^(?:店铺|客服|收藏|购物车|加入购物车|立即购买|领券购买|单独购买|发起拼单|去结算|先用后付|分享|关注|评价|宝贝评价|商品详情|猜你喜欢|为你推荐|全部宝贝|进店逛逛|去看看|查看全部|展开|收起|更多|返回)$/;
    const candidates = [];

    const quoteRegex = /[「『]([^」』]{3,72})[」』]/g;
    let qm;
    while ((qm = quoteRegex.exec(withoutTokens)) !== null) {
      const cand = qm[1].replace(badgePrefix, '').replace(/\s+/g, ' ').trim();
      if (cand.length >= 3 && cand.length <= 60 && !['手机淘宝', '淘宝', '京东', '拼多多', '小红书', '抖音'].includes(cand)) {
        if (!candidates.includes(cand)) candidates.push(cand);
      }
    }

    const stripped = withoutTokens
      .replace(/^\s*\d{1,2}(?:\.\d{1,2})?\s*(?:复制打开|復製打开|[!！🔑🔐📲🛒🎁🧧✨💬:/]+)\s*/g, ' ')
      .replace(/(?:点击链接直接打开|或者\s*淘宝搜索直接打开|淘宝搜索直接打开|复制本段信息|打开【?手机淘宝】?即可查看|复制打开(?:抖音|小红书)[^，,。\n]*[，,。]?|长按复制此条消息|直接打开)/g, ' ')
      .replace(/(?:限时)?官方立减\s*\d+(?:\.\d{1,2})?\s*元?/g, ' ')
      .replace(priceRegex, ' ')
      .replace(/[「」『』]/g, ' ');

    for (const part of stripped.split(/[\n\r|｜；;]/)) {
      const clean = part.replace(/\s+/g, ' ').replace(badgePrefix, '').trim();
      if (clean.length < 3 || clean.length > 60) continue;
      if (uiChromeExact.test(clean)) continue;
      if (/^[0-9.,¥￥\s+-]+$/.test(clean)) continue;
      if (!candidates.includes(clean)) candidates.push(clean);
    }

    const bestTitle = candidates[0] || '';
    if (!bestTitle && !bestPriceCents) return null;

    const sample = bestTitle || stripped;
    const typeKey = inferTypeKeyFromItem({ name: sample, category: '', reason: '' });
    return {
      name: bestTitle.slice(0, 60),
      amountYuan: bestPriceCents ? centsToInputYuan(bestPriceCents) : '',
      sourceUrl,
      typeKey,
      candidates: candidates.filter(c => c && c !== bestTitle).slice(0, 2),
    };
  }

  function clearWishNudge() {
    if (ui.nudgeTimer) {
      clearTimeout(ui.nudgeTimer);
      ui.nudgeTimer = 0;
    }
    ui.wishNudge = null;
  }
  function recordWishNudge(id, itemName, savedCents) {
    clearWishNudge();
    if (!(Number(savedCents) > 0)) return;
    const wish = readActiveWishGoal();
    const hasWish = Boolean(wish && typeof window.depositToGoal === 'function');
    ui.wishNudge = {
      id: Number(id || 0),
      itemName: String(itemName || '心动好物').slice(0, 32),
      savedCents: Number(savedCents),
      goalId: hasWish ? wish.id : 0,
      goalName: hasWish ? (wish.name || '心愿目标') : '',
    };
    if (!hasWish) {
      ui.nudgeTimer = setTimeout(() => {
        ui.nudgeTimer = 0;
        if (ui.wishNudge && !ui.wishNudge.goalId) {
          ui.wishNudge = null;
          if (typeof page === 'string' && page === 'cooling-pool' && ui.view === 'list') render();
        }
      }, 6500);
    }
  }
  function afterMutation(syncLedger = false) {
    window.NextGenGrowth?.syncAll?.();
    window.ThemeTwoHome?.refresh?.();
    if (syncLedger && typeof window.refresh === 'function') {
      window.refresh(true);
    }
  }

  function makeDraft(presetKey, fromItem = null) {
    if (fromItem) {
      return {
        typeKey: inferTypeKeyFromItem(fromItem),
        name: fromItem.name || '',
        amount: centsToInputYuan(fromItem.amountCents),
        coolingHours: Number(fromItem.coolingHours || 72),
        hoursCustomized: true,
        reason: fromItem.reason || '',
        photoKey: fromItem.photoKey || '',
        sourceUrl: fromItem.sourceUrl || '',
        ocrCandidates: [],
        ocrStatus: '',
      };
    }
    const meta = typeMeta(presetKey || 'digital');
    return {
      typeKey: meta.key,
      name: '',
      amount: '',
      coolingHours: meta.defaultHours,
      hoursCustomized: false,
      reason: '',
      photoKey: '',
      sourceUrl: '',
      ocrCandidates: [],
      ocrStatus: '',
    };
  }

  function nextReqId() {
    return `cp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function applyDraftParsed(d, parsed) {
    if (!d || !parsed) return;
    if (parsed.typeKey && !ui.editingId) {
      d.typeKey = typeMeta(parsed.typeKey).key;
      if (!d.hoursCustomized) d.coolingHours = typeMeta(d.typeKey).defaultHours;
    }
    if (parsed.name) d.name = String(parsed.name).slice(0, 60);
    if (parsed.amountYuan) d.amount = String(parsed.amountYuan);
    if (parsed.sourceUrl) d.sourceUrl = String(parsed.sourceUrl);
    if (Array.isArray(parsed.candidates)) {
      d.ocrCandidates = parsed.candidates.filter(c => c && c !== d.name).slice(0, 2);
    }
  }

  function openPasteCreate() {
    stopTicker();
    ui.editingId = 0;
    ui.decidingId = 0;
    ui.confirmDeleteId = 0;
    clearWishNudge();
    ui.directExternal = false;
    ui.recognizingPhoto = false;
    ui.draft = makeDraft(null, null);
    ui.draft.clipboardChecked = true;

    const clipRes = callNative('detectClipboardShoppingDraft');
    if (clipRes?.ok && clipRes.draft) {
      ui.dismissedClipSig = clipRes.signature || '';
      ui.clipboardOffer = null;
      applyDraftParsed(ui.draft, clipRes.draft);
      ui.showPasteBox = false;
      ui.pasteText = '';
      ui.view = 'create';
      render();
      const screen = el('cooling-pool');
      if (screen) screen.scrollTop = 0;
      el('cooling-pool-title')?.focus({ preventScroll: true });
      toast('已从剪贴板自动识别商品信息');
      return;
    }

    ui.showPasteBox = true;
    ui.pasteText = '';
    ui.view = 'create';
    render();
    const screen = el('cooling-pool');
    if (screen) screen.scrollTop = 0;
    el('cp-paste-input')?.focus();
  }

  function requestCoolingPhoto(recognize = true, startInCreate = false) {
    const b = bridgeObj();
    if (!b || typeof b.pickCoolingPhoto !== 'function') {
      toast('请在 Android 应用内导入商品截图');
      return;
    }
    if (startInCreate && ui.view !== 'create') {
      ui.editingId = 0;
      ui.decidingId = 0;
      ui.confirmDeleteId = 0;
      ui.directExternal = false;
      ui.showPasteBox = false;
      ui.draft = makeDraft(null, null);
      ui.view = 'create';
      render();
    }
    const reqId = nextReqId();
    ui.photoReqId = reqId;
    b.pickCoolingPhoto(reqId, Boolean(recognize));
  }

  function receivePhoto(payload) {
    if (!payload || payload.requestId !== ui.photoReqId) return;
    if (payload.cancelled) {
      ui.recognizingPhoto = false;
      return;
    }
    if (payload.error) {
      ui.recognizingPhoto = false;
      toast(payload.error);
      if (ui.view === 'create') render();
      return;
    }
    if (!ui.draft) ui.draft = makeDraft(null, null);
    if (payload.key) ui.draft.photoKey = payload.key;
    ui.recognizingPhoto = Boolean(payload.recognizing);

    if (payload.recognizing) {
      ui.draft.ocrStatus = '正在离线提取商品名与价格…';
    } else if (payload.parsed) {
      const p = payload.parsed;
      const filled = [];
      if (p.typeKey && !ui.editingId) {
        ui.draft.typeKey = typeMeta(p.typeKey).key;
        if (!ui.draft.hoursCustomized) {
          ui.draft.coolingHours = typeMeta(ui.draft.typeKey).defaultHours;
        }
      }
      if (p.name && !ui.draft.name.trim()) {
        ui.draft.name = String(p.name).slice(0, 60);
        filled.push('名称');
      }
      if (p.amountYuan && !ui.draft.amount.trim()) {
        ui.draft.amount = String(p.amountYuan);
        filled.push('价格');
      }
      const cands = Array.isArray(p.candidates) ? p.candidates.filter(c => c && c !== ui.draft.name) : [];
      ui.draft.ocrCandidates = cands.slice(0, 2);
      ui.draft.ocrStatus = filled.length
        ? `已提取${filled.join('与')} · 点图看原图`
        : '已保留原图 · 请核对名称与价格';
    } else if (payload.ocrError) {
      ui.draft.ocrStatus = payload.ocrError;
    } else {
      ui.draft.ocrStatus = '已关联商品图片 · 点缩略图可看原图';
    }

    if (ui.view !== 'create') {
      ui.view = 'create';
    }
    render();
  }

  function stopTicker() {
    if (ui.tickTimer) {
      clearInterval(ui.tickTimer);
      ui.tickTimer = 0;
    }
  }

  function ensureTicker(hasActiveCooling) {
    stopTicker();
    if (!hasActiveCooling) return;
    ui.tickTimer = setInterval(() => {
      if (document.hidden || typeof page !== 'string' || page !== 'cooling-pool' || ui.view !== 'list') {
        stopTicker();
        return;
      }
      if (!ui.confirmDeleteId) render();
    }, 30000);
  }

  function syncHeader(hasRecords = false) {
    const titleEl = el('cooling-pool-title');
    const actsWrap = el('cooling-pool-head-acts');
    if (!titleEl || !actsWrap) return;
    if (ui.view === 'create') {
      titleEl.textContent = ui.editingId ? '编辑冷静好物' : '寄存心动好物';
      actsWrap.hidden = true;
    } else if (ui.view === 'decide') {
      titleEl.textContent = '冷静期核对';
      actsWrap.hidden = true;
    } else {
      titleEl.textContent = titleEl.dataset.listTitle || '购物冷静期';
      actsWrap.hidden = !hasRecords;
    }
    document.title = titleEl.textContent;
  }

  function bindChrome() {
    const backBtn = el('cooling-pool-back');
    const addBtn = el('cooling-pool-top-act');
    if (backBtn && !backBtn._cpBound) {
      backBtn._cpBound = true;
      backBtn.onclick = () => back();
    }
    if (addBtn && !addBtn._cpBound) {
      addBtn._cpBound = true;
      addBtn.onclick = () => openEditor();
    }
  }

  function captureReturnRoute() {
    const prevPage = typeof page === 'string' ? page : 'home';
    if (prevPage && prevPage !== 'cooling-pool') {
      ui.returnPage = prevPage;
    }
  }

  function leaveModule() {
    stopTicker();
    clearWishNudge();
    ui.confirmDeleteId = 0;
    ui.showPasteBox = false;
    ui.pasteText = '';
    document.title = '77记账';
    const dest = ui.returnPage && ui.returnPage !== 'cooling-pool' ? ui.returnPage : 'home';
    if (typeof go === 'function') go(dest, null, false);
    if (dest === 'home') {
      document.querySelector('[data-service="cooling"]')?.focus({ preventScroll: true });
    }
  }

  function open(initialTab = 'active', presetKey = null) {
    if (!el('cooling-pool')) return false;
    bindChrome();
    captureReturnRoute();
    ui.editingId = 0;
    ui.decidingId = 0;
    ui.confirmDeleteId = 0;
    clearWishNudge();
    ui.clipboardOffer = null;
    ui.clipCheckedOnce = false;
    ui.recognizingPhoto = false;
    ui.showPasteBox = false;
    ui.pasteText = '';

    if (initialTab === 'create') {
      ui.view = 'create';
      ui.directExternal = ui.returnPage !== 'home';
      ui.draft = makeDraft(presetKey, null);
    } else {
      ui.view = 'list';
      ui.directExternal = false;
      ui.filter = ['active', 'matured', 'history'].includes(initialTab) ? initialTab : 'active';
      ui.draft = null;
    }

    if (typeof go === 'function' && page !== 'cooling-pool') {
      go('cooling-pool', null, false);
    }
    const ok = render();
    const screen = el('cooling-pool');
    if (screen) screen.scrollTop = 0;
    el('cooling-pool-title')?.focus({ preventScroll: true });
    if (typeof remember === 'function') remember();
    return ok;
  }

  function openEditor(opts = {}) {
    stopTicker();
    ui.decidingId = 0;
    ui.confirmDeleteId = 0;
    clearWishNudge();
    ui.clipboardOffer = null;
    ui.directExternal = false;
    ui.recognizingPhoto = false;
    ui.showPasteBox = false;
    ui.pasteText = '';
    ui.editingId = opts.item ? Number(opts.item.id || 0) : 0;
    ui.draft = makeDraft(opts.presetKey || null, opts.item || null);
    ui.view = 'create';
    render();
    const screen = el('cooling-pool');
    if (screen) screen.scrollTop = 0;
    el('cooling-pool-title')?.focus({ preventScroll: true });
    if (typeof remember === 'function') remember();
  }

  function openDecision(id) {
    if (!el('cooling-pool')) return false;
    stopTicker();
    bindChrome();
    const external = typeof page === 'string' && page !== 'cooling-pool';
    if (external) captureReturnRoute();
    ui.directExternal = external;
    ui.editingId = 0;
    ui.decidingId = Number(id || 0);
    ui.decideInitForId = 0;
    ui.decideAmount = '';
    ui.soberChecks = { no_dup: false, high_freq: false, full_price: false };
    ui.syncToLedger = true;
    ui.syncToGear = null;
    ui.confirmDeleteId = 0;
    ui.showPasteBox = false;
    clearWishNudge();
    ui.view = 'decide';
    if (typeof go === 'function' && page !== 'cooling-pool') {
      go('cooling-pool', null, false);
    }
    render();
    const screen = el('cooling-pool');
    if (screen) screen.scrollTop = 0;
    el('cooling-pool-title')?.focus({ preventScroll: true });
    if (typeof remember === 'function') remember();
    return true;
  }

  function openFromNotification(id) {
    if (!el('cooling-pool')) return false;
    const data = callNative('coolingPoolOverview');
    const activeItems = Array.isArray(data?.activeItems) ? data.activeItems : [];
    const targetId = Number(id || 0);
    if (targetId > 0 && activeItems.some(i => Number(i.id) === targetId)) {
      return openDecision(targetId);
    }
    const hasMatured = activeItems.some(i => Boolean(i.matured) || Number(i.remainingMs || 0) <= 0);
    return open(hasMatured ? 'matured' : 'active');
  }

  function openFromShare(rawPayload) {
    if (!el('cooling-pool')) return false;
    let payload = rawPayload;
    if (typeof rawPayload === 'string') {
      try { payload = JSON.parse(rawPayload); } catch (_) { payload = {}; }
    }
    stopTicker();
    bindChrome();
    captureReturnRoute();
    ui.editingId = 0;
    ui.decidingId = 0;
    ui.confirmDeleteId = 0;
    ui.wishNudge = null;
    ui.clipboardOffer = null;
    ui.showPasteBox = false;
    ui.directExternal = true;
    ui.view = 'create';

    const p = payload?.parsed || null;
    ui.draft = makeDraft(p?.typeKey || null, null);
    ui.draft.clipboardChecked = true;
    if (payload?.requestId) ui.photoReqId = String(payload.requestId);
    if (payload?.key) ui.draft.photoKey = String(payload.key);
    ui.recognizingPhoto = Boolean(payload?.recognizing);

    if (p) applyDraftParsed(ui.draft, p);
    if (ui.recognizingPhoto) {
      ui.draft.ocrStatus = '正在离线提取商品名与价格…';
    } else if (ui.draft.photoKey) {
      ui.draft.ocrStatus = payload?.ocrError || (ui.draft.name || ui.draft.amount ? '已从分享提取信息 · 点图看原图' : '已保留分享图片 · 请核对名称与价格');
    }

    if (typeof go === 'function' && page !== 'cooling-pool') {
      go('cooling-pool', null, false);
    }
    render();
    const screen = el('cooling-pool');
    if (screen) screen.scrollTop = 0;
    el('cooling-pool-title')?.focus({ preventScroll: true });
    if (ui.draft.name || ui.draft.photoKey) {
      toast(ui.draft.photoKey ? '已载入分享截图' : '已识别分享商品，请核对后开启冷静');
    }
    return true;
  }

  function focusItem(uid) {
    if (!el('cooling-pool')) return false;
    const ok = open('active');
    if (!ok) return false;
    if (!uid) return true;
    const screen = el('cooling-pool');
    const card = screen?.querySelector(`[data-cooling-uid="${CSS.escape(uid)}"]`);
    if (!card) {
      window.ThemeTwoHome?.refresh?.();
      toast('该项目已决策或不在冷静池中');
      return true;
    }
    card.classList.add('is-highlighted');
    card.scrollIntoView({ block: 'center', behavior: 'smooth' });
    card.focus({ preventScroll: true });
    setTimeout(() => card.classList.remove('is-highlighted'), 2200);
    return true;
  }

  function back() {
    if (window.ThemeTwoFieldPicker?.back?.()) return true;
    if (el('sheet')?.open) { window.closeSheet?.(); return true; }

    if (ui.confirmDeleteId) {
      ui.confirmDeleteId = 0;
      render();
      return true;
    }

    if (ui.view === 'decide' || ui.view === 'create') {
      const leaveDirectly = ui.directExternal;
      ui.editingId = 0;
      ui.decidingId = 0;
      ui.draft = null;
      ui.recognizingPhoto = false;
      ui.directExternal = false;
      ui.showPasteBox = false;
      ui.pasteText = '';
      if (leaveDirectly) {
        leaveModule();
        return true;
      }
      ui.view = 'list';
      render();
      el('cooling-pool-title')?.focus({ preventScroll: true });
      if (typeof remember === 'function') remember();
      return true;
    }

    leaveModule();
    return true;
  }

  function state() {
    return {
      filter: ui.filter,
      returnPage: ui.returnPage,
    };
  }

  function restore(saved) {
    if (!el('cooling-pool')) return;
    ui.filter = ['active', 'matured', 'history'].includes(saved?.filter) ? saved.filter : 'active';
    ui.returnPage = saved?.returnPage && saved.returnPage !== 'cooling-pool' ? saved.returnPage : 'home';
    ui.view = 'list';
    ui.editingId = 0;
    ui.decidingId = 0;
    ui.confirmDeleteId = 0;
    ui.draft = null;
    ui.directExternal = false;
    ui.showPasteBox = false;
    ui.pasteText = '';
    bindChrome();
    if (typeof go === 'function') go('cooling-pool', null, false);
    render();
  }

  function renderError(body, msg) {
    stopTicker();
    syncHeader(false);
    body.innerHTML = `<section class="cp-onboard-card" role="alert">
      <div class="cp-onboard-hero">
        <div class="cp-onboard-art">${capsuleClayImg()}</div>
        <h2>冷静池读取失败</h2>
        <p>${esc(msg)}</p>
        <div class="cp-form-actions">
          <button type="button" class="cp-primary-pill" id="cp-retry-btn">重新加载</button>
        </div>
      </div>
    </section>`;
    el('cp-retry-btn').onclick = () => render();
  }

  /* =========================================================================
   * View 1: Main Shopping Cooling-Off Module
   * ========================================================================= */
  function renderDockHtml(hasClipHint = false) {
    return `<div class="cp-cockpit-dock" role="group" aria-label="快捷寄存方式">
      <button type="button" class="cp-dock-btn" id="cp-dock-scan">
        <span class="cp-dock-ico is-sky">${scanGlyphSvg()}</span>
        <span>识图寄存</span>
      </button>
      <button type="button" class="cp-dock-btn" id="cp-dock-paste">
        <span class="cp-dock-ico is-lavender">${linkGlyphSvg()}${hasClipHint ? '<i class="cp-dock-dot" aria-hidden="true"></i>' : ''}</span>
        <span>口令速填</span>
      </button>
      <button type="button" class="cp-dock-btn" id="cp-dock-manual">
        <span class="cp-dock-ico is-peach">${editGlyphSvg()}</span>
        <span>手填寄存</span>
      </button>
    </div>`;
  }

  function bindDockEvents() {
    el('cp-dock-scan')?.addEventListener('click', () => requestCoolingPhoto(true, true));
    el('cp-dock-paste')?.addEventListener('click', () => openPasteCreate());
    el('cp-dock-manual')?.addEventListener('click', () => openEditor());
  }

  function renderListView(body, data) {
    ui.regretByType = data.regretByType || {};
    const activeItems = Array.isArray(data.activeItems) ? data.activeItems : [];
    const rawHistory = Array.isArray(data.historyItems) ? data.historyItems : [];
    const historyItems = [...rawHistory].sort((a, b) => Number(b.resolvedAt || b.createdAt || 0) - Number(a.resolvedAt || a.createdAt || 0));
    const maturedItems = activeItems.filter(i => Boolean(i.matured) || Number(i.remainingMs || 0) <= 0);

    const activeCount = activeItems.length;
    const abandonedCount = Number(data.abandonedCount || historyItems.filter(i => i.status === 'ABANDONED').length);
    const downgradeCount = Number(data.downgradeCount || 0);
    const downgradeSavedCents = Number(data.downgradeSavedCents || 0);
    const totalSavedCents = Number(data.totalSavedCents || 0);
    const hasAnyData = activeCount > 0 || historyItems.length > 0 || abandonedCount > 0 || totalSavedCents > 0;

    if (!ui.clipCheckedOnce) {
      ui.clipCheckedOnce = true;
      const clipRes = callNative('detectClipboardShoppingDraft');
      if (clipRes?.ok && clipRes.draft && clipRes.signature && clipRes.signature !== ui.dismissedClipSig) {
        ui.clipboardOffer = { signature: clipRes.signature, draft: clipRes.draft };
      }
    }

    const hasClipHint = Boolean(ui.clipboardOffer);
    syncHeader(hasAnyData);
    ensureTicker(activeCount > 0);

    // 1. Brand-New Empty State: Soft Clay Capsule Stage + 3-Step Flow + Integrated Dock + 6 Category Sheet
    if (!hasAnyData) {
      body.innerHTML = `
        <section class="cp-onboard-card" aria-label="购物冷静期引导">
          <div class="cp-onboard-hero">
            <span class="cp-tag is-peach">理性消费防护舱</span>
            <div class="cp-onboard-art">${capsuleClayImg()}</div>
            <h2>心动先封存，让时间替你把关</h2>
            <p>刷到直播间好价或种草测评先别下单，丢进时间胶囊冷却几天，上头退潮后再清醒拍板。</p>
            <ol class="cp-flow-steps" aria-label="三步降温流程">
              <li><b>1</b><span>识图/口令</span></li>
              <li><b>2</b><span>倒计时降温</span></li>
              <li><b>3</b><span>满期省钱</span></li>
            </ol>
          </div>
          ${renderDockHtml(hasClipHint)}
        </section>

        <section class="cp-preset-sheet" aria-label="常买品类快速封存">
          <header class="cp-preset-head">
            <h3>常买品类快速封存</h3>
            <span>自动匹配建议冷静期</span>
          </header>
          <div class="cp-preset-grid">
            ${COOLING_TYPES.map(t => `
              <button type="button" class="cp-preset-tile" data-preset-key="${t.key}">
                <span class="cp-orb is-sm is-tone-${t.tone}">${stickerImg(t.art)}</span>
                <span class="cp-preset-copy">
                  <strong>${esc(t.fullLabel)}</strong>
                  <small>建议 ${durationShortLabel(t.defaultHours)}</small>
                </span>
              </button>`).join('')}
          </div>
        </section>`;

      bindDockEvents();
      body.querySelectorAll('[data-preset-key]').forEach(btn => {
        btn.onclick = () => openEditor({ presetKey: btn.dataset.presetKey });
      });
      return;
    }

    // 2. Populated Workbench
    const frozenCents = activeItems.reduce((sum, i) => sum + Number(i.amountCents || 0), 0);
    const safeBudget = activeCount > 0 ? readSafeBudget() : null;
    const purchasedItems = historyItems.filter(i => i.status === 'PURCHASED');
    const purchasedSpentCents = purchasedItems.reduce((sum, i) => sum + Number(i.amountCents || 0), 0);
    const totalResolved = abandonedCount + purchasedItems.length;
    const interceptPct = totalResolved > 0 ? Math.round((abandonedCount / totalResolved) * 100) : 0;

    // Decide hero primary metric without EVER repeating the same number in the KPI row below
    const showSavedHero = ui.filter === 'history' || (activeCount === 0 && totalSavedCents > 0);
    const heroLabel = showSavedHero
      ? (downgradeSavedCents > 0 && abandonedCount === 0 ? '累计理性省下' : '累计拔草省下')
      : '当前降温冻结';
    const heroAmount = fmtYuan(showSavedHero ? totalSavedCents : frozenCents);

    let heroPillHtml = '';
    if (maturedItems.length > 0) {
      heroPillHtml = `<span class="cp-tag is-butter">✨ ${maturedItems.length} 件满期待拍板</span>`;
    } else if (showSavedHero && abandonedCount > 0) {
      heroPillHtml = `<span class="cp-tag is-mint">🛡️ 已成功拔草 ${abandonedCount} 次</span>`;
    } else if (activeCount > 0) {
      heroPillHtml = `<span class="cp-tag is-peach">🫧 ${activeCount} 件冷静防护中</span>`;
    } else {
      heroPillHtml = `<span class="cp-tag is-lavender">📦 共 ${historyItems.length} 条记录</span>`;
    }

    const nearestItem = activeItems[0] || null;
    const nearestCountdown = nearestItem
      ? (Boolean(nearestItem.matured) || Number(nearestItem.remainingMs || 0) <= 0
        ? '已满期可拍板'
        : formatShortCountdown(nearestItem.remainingMs, false))
      : '暂无';

    let heroSubNote = '';
    if (showSavedHero) {
      if (downgradeCount > 0) {
        heroSubNote = `已拔草 ${abandonedCount} 次 · 砍价少花 ${downgradeCount} 笔`;
      } else if (abandonedCount > 0) {
        heroSubNote = `已成功拦截 ${abandonedCount} 次冲动消费`;
      } else {
        heroSubNote = '理性消费战绩持续累积中';
      }
    } else if (maturedItems.length > 0) {
      heroSubNote = `${activeCount} 件在池 · ${maturedItems.length} 件已可清醒拍板`;
    } else if (nearestItem) {
      heroSubNote = `「${esc(String(nearestItem.name || '').slice(0, 12))}」最快 ${nearestCountdown}解锁`;
    }

    // Build 3 orthogonal KPI columns (zero duplicate values with heroAmount!)
    let kpis = [];
    if (!showSavedHero) {
      const kpi1Val = totalSavedCents > 0 ? fmtCompactYuan(totalSavedCents) : '待解锁';
      const kpi1Tone = totalSavedCents > 0 ? ' is-mint' : '';

      let kpi2Label = '最快解锁';
      let kpi2Val = nearestCountdown;
      let kpi2Tone = maturedItems.length > 0 ? ' is-accent' : '';
      if (safeBudget?.configured && frozenCents > 0 && Number(safeBudget.remainingPoolAfterFixedCents || 0) > 0) {
        const pct = Math.min(999, Math.round((frozenCents / Number(safeBudget.remainingPoolAfterFixedCents)) * 100));
        kpi2Label = '占自由预算';
        kpi2Val = `${pct}%`;
        kpi2Tone = pct >= 50 ? ' is-accent' : '';
      }

      const kpi3Label = totalResolved > 0 ? '冲动拦截率' : '已满期';
      const kpi3Val = totalResolved > 0 ? `${interceptPct}%` : `${maturedItems.length} 件`;

      kpis = [
        { label: '累计拔草省下', val: kpi1Val, tone: kpi1Tone },
        { label: kpi2Label, val: kpi2Val, tone: kpi2Tone },
        { label: kpi3Label, val: kpi3Val, tone: '' },
      ];
    } else {
      const kpi1Val = activeCount > 0 ? fmtCompactYuan(frozenCents) : '¥0';
      const kpi2Val = totalResolved > 0 ? `${interceptPct}%` : '—';
      let kpi3Label = '少花差价';
      let kpi3Val = downgradeSavedCents > 0 ? fmtCompactYuan(downgradeSavedCents) : `${historyItems.length} 笔`;
      if (downgradeSavedCents <= 0) kpi3Label = '已归档决策';

      kpis = [
        { label: '当前冷静冻结', val: kpi1Val, tone: activeCount > 0 ? ' is-accent' : '' },
        { label: '冲动拦截率', val: kpi2Val, tone: interceptPct >= 50 ? ' is-mint' : '' },
        { label: kpi3Label, val: kpi3Val, tone: downgradeSavedCents > 0 ? ' is-mint' : '' },
      ];
    }

    const activeNudgeGoal = ui.wishNudge?.goalId ? readActiveWishGoal(ui.wishNudge.goalId) : null;
    const wishNudgeHtml = ui.wishNudge
      ? `<div class="cp-wish-nudge" role="status">
          <span class="cp-wish-nudge-copy">${activeNudgeGoal
            ? `已省 <strong>${fmtCompactYuan(ui.wishNudge.savedCents)}</strong> →「${esc(activeNudgeGoal.name)}」`
            : `已拔草省下 <strong>${fmtCompactYuan(ui.wishNudge.savedCents)}</strong>`}</span>
          <div class="cp-wish-nudge-acts">
            ${ui.wishNudge.id ? '<button type="button" class="cp-nudge-ghost" id="cp-nudge-undo">撤销</button>' : ''}
            ${activeNudgeGoal ? '<button type="button" class="cp-nudge-btn" id="cp-nudge-deposit">存入心愿</button>' : ''}
            <button type="button" class="cp-nudge-close" id="cp-nudge-dismiss" aria-label="关闭提示">×</button>
          </div>
        </div>`
      : '';

    let contentHtml = '';
    if (ui.filter === 'history') {
      contentHtml = historyItems.length
        ? renderVictorySheet({
          historyItems,
          abandonedCount,
          purchasedSpentCents,
          totalSavedCents,
          downgradeCount,
          downgradeSavedCents,
          totalResolved,
          interceptPct,
        })
        : renderInlineEmpty('暂无已归档的战绩', '完成「拔草省钱」或「确认入手」后会汇总在这里。', '＋ 寄存一件', 'cp-inline-add');
    } else {
      const sourceList = ui.filter === 'matured' ? maturedItems : activeItems;
      if (sourceList.length) {
        contentHtml = `<div class="cp-list">${sourceList.map(item => renderActiveCapsule(item, safeBudget)).join('')}</div>`;
      } else if (ui.filter === 'matured' && activeCount > 0) {
        contentHtml = renderInlineEmpty('还没有满期等待拍板的商品', '时间胶囊仍在温和降温中，到期会自动提醒你。', `查看冷静中 (${activeCount})`, 'cp-go-active');
      } else {
        contentHtml = renderInlineEmpty('当前没有正在冷静的商品', '点击上方「识图寄存」或「口令速填」，把心动好物暂存进来。', '＋ 寄存一件', 'cp-inline-add');
      }
    }

    body.innerHTML = `
      <section class="cp-cockpit" aria-label="购物冷静期主控舱">
        <div class="cp-cockpit-stage">
          <div class="cp-cockpit-top">
            ${heroPillHtml}
            <span class="cp-cockpit-meta">${historyItems.length > 0 ? `已归档 ${historyItems.length} 笔` : '时间胶囊防护中'}</span>
          </div>
          <div class="cp-cockpit-main">
            <div class="cp-cockpit-figure">
              <span class="cp-hero-label">${heroLabel}</span>
              <strong class="cp-hero-amount${showSavedHero ? ' is-mint' : ''}">${heroAmount}</strong>
              <p class="cp-hero-sub">${heroSubNote}</p>
            </div>
            <div class="cp-cockpit-art" aria-hidden="true">${capsuleClayImg()}</div>
          </div>
          <dl class="cp-cockpit-kpis">
            ${kpis.map(k => `
              <div>
                <dt>${k.label}</dt>
                <dd class="${k.tone}">${esc(k.val)}</dd>
              </div>`).join('')}
          </dl>
        </div>
        ${renderDockHtml(hasClipHint)}
      </section>

      ${wishNudgeHtml}

      <div class="cp-seg-tabs" role="tablist" aria-label="冷静池分组">
        <button type="button" role="tab" data-cp-filter="active" aria-selected="${ui.filter === 'active'}">
          <span>冷静中</span>${activeCount ? `<em class="cp-tab-num">${activeCount}</em>` : ''}
        </button>
        <button type="button" role="tab" data-cp-filter="matured" aria-selected="${ui.filter === 'matured'}">
          <span>待拍板</span>${maturedItems.length ? `<em class="cp-tab-num is-butter">${maturedItems.length}</em>` : ''}
        </button>
        <button type="button" role="tab" data-cp-filter="history" aria-selected="${ui.filter === 'history'}">
          <span>拔草战绩</span>${historyItems.length ? `<em class="cp-tab-num">${historyItems.length}</em>` : ''}
        </button>
      </div>

      ${contentHtml}`;

    bindDockEvents();
    el('cp-go-active')?.addEventListener('click', () => { ui.filter = 'active'; render(); });
    el('cp-inline-add')?.addEventListener('click', () => openEditor());
    el('cp-nudge-dismiss')?.addEventListener('click', () => { clearWishNudge(); render(); });
    el('cp-nudge-undo')?.addEventListener('click', () => {
      const nudge = ui.wishNudge;
      clearWishNudge();
      if (!nudge?.id) return;
      const res = callNative('reopenCoolingItem', JSON.stringify({ id: nudge.id, mode: 'UNDO' }));
      if (!res?.ok) {
        toast(res?.error || '撤销失败，请重试');
        return;
      }
      ui.filter = 'active';
      render();
      afterMutation(false);
      toast('已撤销拔草，恢复原冷静倒计时');
    });
    el('cp-nudge-deposit')?.addEventListener('click', () => {
      const nudge = ui.wishNudge;
      const goal = nudge ? readActiveWishGoal(nudge.goalId) : null;
      clearWishNudge();
      render();
      if (goal && typeof window.depositToGoal === 'function') {
        window.depositToGoal(goal, nudge.savedCents, `冷静池拔草：${nudge.itemName}`);
      }
    });

    const byId = new Map([...activeItems, ...historyItems].map(i => [Number(i.id), i]));

    body.querySelectorAll('[data-cp-filter]').forEach(btn => {
      btn.onclick = () => {
        ui.filter = btn.dataset.cpFilter;
        ui.confirmDeleteId = 0;
        render();
        if (typeof remember === 'function') remember();
      };
    });

    body.querySelectorAll('[data-cp-zoom]').forEach(btn => {
      btn.onclick = () => {
        const item = byId.get(Number(btn.dataset.cpZoom));
        if (item?.photoKey) previewFullPhoto(item.photoKey, item.name);
      };
    });

    body.querySelectorAll('[data-cp-edit]').forEach(btn => {
      btn.onclick = () => {
        const item = byId.get(Number(btn.dataset.cpEdit));
        if (item) openEditor({ item });
      };
    });

    body.querySelectorAll('[data-cp-feedback]').forEach(btn => {
      btn.onclick = () => {
        const id = Number(btn.dataset.cpFeedback);
        const item = byId.get(id);
        if (!item) return;
        const targetVal = btn.dataset.fbVal || '';
        const nextVal = item.regretFeedback === targetVal ? '' : targetVal;
        const res = callNative('markCoolingFeedback', JSON.stringify({ id, feedback: nextVal }));
        if (!res?.ok) {
          toast(res?.error || '评价保存失败，请重试');
          return;
        }
        render();
        if (nextVal === 'REGRET') toast('已记下「有点吃灰」，下次同品类寄存时会温和提醒你');
        else if (nextVal === 'WORTH_IT') toast('已标记为「常伴超值」');
      };
    });

    body.querySelectorAll('[data-cp-match-confirm]').forEach(btn => {
      btn.onclick = () => {
        const id = Number(btn.dataset.cpMatchConfirm);
        const targetItem = byId.get(id);
        const m = targetItem?.matchedRecord;
        if (!targetItem || !m) return;
        const res = callNative('resolveCoolingItem', JSON.stringify({
          id,
          resolution: 'PURCHASED',
          syncToLedger: false,
          finalAmountCents: Number(m.amountCents || targetItem.amountCents),
          linkedRecordUid: String(m.uid || ''),
        }));
        if (!res?.ok) {
          toast(res?.error || '核销失败，请重试');
          return;
        }
        const nextCheck = callNative('coolingPoolOverview');
        if (nextCheck?.ok && (!nextCheck.activeItems || !nextCheck.activeItems.length) && ui.filter === 'active') {
          ui.filter = 'history';
        }
        render();
        afterMutation(false);
        const diff = Number(res.savedDiffCents || 0);
        toast(diff > 0 ? `已关联原账单核销 · 少花 ${fmtCompactYuan(diff)}` : '已关联原账单核销，不会重复记账');
      };
    });

    body.querySelectorAll('[data-cp-match-dismiss]').forEach(btn => {
      btn.onclick = () => {
        const id = Number(btn.dataset.cpMatchDismiss);
        const targetItem = byId.get(id);
        const uid = targetItem?.matchedRecord?.uid;
        if (!uid) return;
        callNative('dismissCoolingMatch', JSON.stringify({ id, recordUid: String(uid) }));
        render();
      };
    });

    body.querySelectorAll('[data-cp-reopen]').forEach(btn => {
      btn.onclick = () => {
        const id = Number(btn.dataset.cpReopen);
        const targetItem = byId.get(id);
        const res = callNative('reopenCoolingItem', JSON.stringify({ id, mode: 'RESTART' }));
        if (!res?.ok) {
          toast(res?.error || '重新开启失败，请重试');
          return;
        }
        ui.confirmDeleteId = 0;
        ui.filter = 'active';
        render();
        afterMutation(false);
        toast(`已将「${targetItem?.name || '好物'}」重新放回冷静池`);
      };
    });

    body.querySelectorAll('[data-cp-abandon]').forEach(btn => {
      btn.onclick = () => {
        const id = Number(btn.dataset.cpAbandon);
        const targetItem = byId.get(id);
        const amt = Number(btn.dataset.cpAmt || targetItem?.amountCents || 0);
        const res = callNative('resolveCoolingItem', JSON.stringify({
          id,
          resolution: 'ABANDONED',
          syncToLedger: false,
        }));
        if (!res?.ok) {
          toast(res?.error || '操作失败，请重试');
          return;
        }
        ui.confirmDeleteId = 0;
        recordWishNudge(id, targetItem?.name || '心动好物', amt);
        const nextCheck = callNative('coolingPoolOverview');
        if (nextCheck?.ok && (!nextCheck.activeItems || !nextCheck.activeItems.length) && ui.filter === 'active') {
          ui.filter = 'history';
        }
        render();
        afterMutation(false);
        const wish = readActiveWishGoal();
        toast(wish ? `拔草立省 ${fmtYuan(amt)} · 可一键存入「${wish.name}」` : `理性拔草成功！立省 ${fmtYuan(amt)}`);
      };
    });

    body.querySelectorAll('[data-cp-decide]').forEach(btn => {
      btn.onclick = () => openDecision(Number(btn.dataset.cpDecide));
    });

    body.querySelectorAll('[data-cp-ask-del]').forEach(btn => {
      btn.onclick = () => {
        ui.confirmDeleteId = Number(btn.dataset.cpAskDel);
        render();
      };
    });

    body.querySelectorAll('[data-cp-cancel-del]').forEach(btn => {
      btn.onclick = () => {
        ui.confirmDeleteId = 0;
        render();
      };
    });

    body.querySelectorAll('[data-cp-confirm-del]').forEach(btn => {
      btn.onclick = () => {
        const id = Number(btn.dataset.cpConfirmDel);
        const res = callNative('resolveCoolingItem', JSON.stringify({
          id,
          resolution: 'DELETE',
          syncToLedger: false,
        }));
        if (!res?.ok) {
          toast(res?.error || '删除失败，请重试');
          return;
        }
        ui.confirmDeleteId = 0;
        render();
        afterMutation(false);
        toast('已移除记录');
      };
    });
  }

  function renderInlineEmpty(title, desc, btnLabel, btnId) {
    return `<section class="cp-inline-empty">
      <img class="cp-inline-clay" src="${assetsRoot()}cooling-capsule-clay.webp" alt="" aria-hidden="true">
      <div class="cp-inline-empty-copy">
        <strong>${esc(title)}</strong>
        <span>${esc(desc)}</span>
      </div>
      <button type="button" class="cp-soft-pill is-accent" id="${btnId}">${esc(btnLabel)}</button>
    </section>`;
  }

  function renderVisualSlot(item, sizeCls = '') {
    const url = photoUrlForKey(item.photoKey);
    if (url) {
      return `<button type="button" class="cp-thumb-btn${sizeCls ? ` ${sizeCls}` : ''}" data-cp-zoom="${item.id}" aria-label="查看 ${esc(item.name)} 种草原图">
        <img src="${esc(url)}" alt="" decoding="async" draggable="false">
        <span class="cp-thumb-badge" aria-hidden="true">原图</span>
      </button>`;
    }
    const vis = inferVisualForItem(item);
    return `<span class="cp-orb is-tone-${vis.tone}${sizeCls ? ` ${sizeCls}` : ''}">${stickerImg(vis.art)}</span>`;
  }

  function renderActiveCapsule(item, safeBudget) {
    const matured = Boolean(item.matured) || Number(item.remainingMs || 0) <= 0;
    const pct = matured ? 100 : Math.max(6, Math.min(100, Number(item.progressPct || 0)));
    const countdownText = formatCountdown(item.remainingMs, matured);
    const extCount = Number(item.extendedCount || 0);
    const typeLabel = typeMeta(inferTypeKeyFromItem(item)).label;
    const confirmingDel = ui.confirmDeleteId === Number(item.id);
    const matched = !confirmingDel ? item.matchedRecord : null;

    let stageText = '降温中';
    let stageCls = 'is-sky';
    if (matured) {
      stageText = '已满期';
      stageCls = 'is-mint';
    } else if (pct < 35) {
      stageText = '上头期';
      stageCls = 'is-peach';
    }

    let impactTag = '';
    const dailyAllow = Number(safeBudget?.todayAllowanceCents || 0);
    if (safeBudget?.configured && dailyAllow > 0) {
      const days = (Number(item.amountCents || 0) / dailyAllow).toFixed(1).replace(/\.0$/, '');
      impactTag = `约 ${days} 天安心花`;
    } else {
      const wish = readActiveWishGoal();
      if (wish && Number(wish.target) > Number(wish.saved || 0)) {
        const gap = Math.max(1, Number(wish.target) - Number(wish.saved || 0));
        const wPct = Math.min(100, Math.max(1, Math.round((Number(item.amountCents || 0) / gap) * 100)));
        impactTag = `省下可推心愿 +${wPct}%`;
      }
    }

    const matchHtml = matched
      ? `<div class="cp-match-row" role="status">
          <span class="cp-match-copy"><span class="cp-match-shop">已记账「${esc(matched.merchant)}」</span><strong class="cp-match-amt">${fmtCompactYuan(matched.amountCents)}</strong></span>
          <div class="cp-match-acts">
            <button type="button" class="cp-match-btn" data-cp-match-confirm="${item.id}">直接核销</button>
            <button type="button" class="cp-nudge-close" data-cp-match-dismiss="${item.id}" aria-label="不是这笔账单">×</button>
          </div>
        </div>`
      : '';

    const notesHtml = (item.reason || impactTag)
      ? `<div class="cp-thermo-notes">
          ${item.reason ? `<span class="cp-thermo-quote">“${esc(item.reason)}”</span>` : '<span></span>'}
          ${impactTag ? `<span class="cp-thermo-impact">${esc(impactTag)}</span>` : ''}
        </div>`
      : '';

    return `<article class="cp-capsule${matured ? ' is-matured' : ''}" data-cooling-id="${item.id}" data-cooling-uid="${esc(item.uid)}" tabindex="-1">
      <div class="cp-capsule-top">
        ${renderVisualSlot(item)}
        <div class="cp-capsule-info">
          <h3>${esc(item.name)}</h3>
          <p class="cp-capsule-meta">${esc(typeLabel)} · 设${esc(durationShortLabel(item.coolingHours))}${extCount > 0 ? ` · 已续期${extCount}次` : ''}</p>
        </div>
        <div class="cp-capsule-price">
          <strong>${fmtYuan(item.amountCents)}</strong>
          <span class="cp-tag ${stageCls}">${stageText}</span>
        </div>
      </div>

      <div class="cp-thermo-well">
        <div class="cp-thermo-axis">
          <span>封存 ${esc(fmtShortDate(item.createdAt) || '今日')}</span>
          <strong class="cp-thermo-rem${matured ? ' is-mint' : ''}">${esc(countdownText)}</strong>
          <span>解锁 ${esc(fmtShortDate(item.maturesAt) || '满期')}</span>
        </div>
        <div class="cp-thermo-bar" aria-label="冷静进度 ${pct}%">
          <i class="${matured ? 'is-mint' : ''}" style="width:${pct}%"></i>
        </div>
        ${notesHtml}
      </div>

      ${matchHtml}

      ${confirmingDel
        ? `<div class="cp-capsule-foot is-confirm">
            <span class="cp-confirm-txt">确认移除这件冷静好物？</span>
            <div class="cp-item-btns">
              <button type="button" class="cp-mini-btn" data-cp-cancel-del="${item.id}">保留</button>
              <button type="button" class="cp-mini-btn is-danger" data-cp-confirm-del="${item.id}">移除</button>
            </div>
          </div>`
        : `<div class="cp-capsule-foot">
            <div class="cp-foot-left">
              <button type="button" class="cp-text-del" data-cp-edit="${item.id}">编辑</button>
              <button type="button" class="cp-text-del" data-cp-ask-del="${item.id}" aria-label="移除 ${esc(item.name)}">移除</button>
            </div>
            <div class="cp-item-btns">
              <button type="button" class="cp-mini-btn" data-cp-decide="${item.id}">${matured ? '去拍板' : '核对'}</button>
              <button type="button" class="cp-mini-btn is-mint" data-cp-abandon="${item.id}" data-cp-amt="${item.amountCents}">拔草省钱</button>
            </div>
          </div>`}
    </article>`;
  }

  function renderVictorySheet(ctx) {
    const {
      historyItems,
      abandonedCount,
      purchasedSpentCents,
      totalSavedCents,
      downgradeCount,
      downgradeSavedCents,
      totalResolved,
      interceptPct,
    } = ctx;

    const totalVolume = Math.max(1, totalSavedCents + purchasedSpentCents);
    const savedRatio = Math.round((totalSavedCents / totalVolume) * 100);
    const regretEntries = Object.entries(ui.regretByType || {}).filter(([, v]) => Number(v?.count || 0) > 0);
    const topRegret = regretEntries.sort((a, b) => Number(b[1].count) - Number(a[1].count))[0];

    const rowsHtml = historyItems.map(item => {
      const isAbandoned = item.status === 'ABANDONED';
      const confirmingDel = ui.confirmDeleteId === Number(item.id);
      const resolvedDate = fmtShortDate(item.resolvedAt || item.createdAt);
      const fb = String(item.regretFeedback || '');
      const ageMs = Date.now() - Number(item.resolvedAt || item.createdAt || Date.now());
      const isMonthReview = ageMs >= 30 * 86400000;
      const priceDropSaved = !isAbandoned ? Number(item.priceDropSavedCents || 0) : 0;

      const feedbackHtml = !isAbandoned && !confirmingDel
        ? `<div class="cp-feedback-row" role="group" aria-label="入手回访评价">
            <span class="cp-fb-label${!fb && isMonthReview ? ' is-due' : ''}">${!fb && isMonthReview ? '满月回访 · 值吗？' : '使用回访'}</span>
            <div class="cp-fb-pills">
              <button type="button" class="cp-fb-pill is-worth" data-cp-feedback="${item.id}" data-fb-val="WORTH_IT" aria-pressed="${fb === 'WORTH_IT'}">${fb === 'WORTH_IT' ? '✓ ' : ''}常伴超值</button>
              <button type="button" class="cp-fb-pill is-regret" data-cp-feedback="${item.id}" data-fb-val="REGRET" aria-pressed="${fb === 'REGRET'}">${fb === 'REGRET' ? '✓ ' : ''}有点吃灰</button>
            </div>
          </div>`
        : '';

      return `<article class="cp-vrow" data-cooling-id="${item.id}" data-cooling-uid="${esc(item.uid)}" tabindex="-1">
        <div class="cp-vrow-main">
          ${renderVisualSlot(item, 'is-sm')}
          <div class="cp-vrow-copy">
            <div class="cp-vrow-title">
              <h3>${esc(item.name)}</h3>
              <span class="cp-tag ${isAbandoned ? 'is-mint' : 'is-neutral'}">${isAbandoned ? '理性拔草' : '冷静入手'}</span>
            </div>
            <p class="cp-vrow-sub">${esc(resolvedDate)} · ${esc(durationShortLabel(item.coolingHours))}${item.reason ? ` · “${esc(item.reason)}”` : ''}</p>
          </div>
          <div class="cp-vrow-side">
            <div class="cp-vrow-amt-line">
              ${priceDropSaved > 0 ? `<em class="cp-diff-pill">少花${fmtCompactYuan(priceDropSaved)}</em>` : ''}
              <strong class="${isAbandoned ? 'is-mint' : 'is-muted'}">${isAbandoned ? `+${fmtCompactYuan(item.amountCents)}` : fmtCompactYuan(item.amountCents)}</strong>
            </div>
            ${!confirmingDel ? `<span class="cp-hist-acts">${isAbandoned ? `<button type="button" class="cp-text-reopen" data-cp-reopen="${item.id}">再冷静</button>` : ''}<button type="button" class="cp-text-del" data-cp-ask-del="${item.id}" aria-label="删除 ${esc(item.name)}">删除</button></span>` : ''}
          </div>
        </div>
        ${feedbackHtml}
        ${confirmingDel ? `<div class="cp-capsule-foot is-confirm">
          <span class="cp-confirm-txt">删除这条战绩记录？</span>
          <div class="cp-item-btns">
            <button type="button" class="cp-mini-btn" data-cp-cancel-del="${item.id}">取消</button>
            <button type="button" class="cp-mini-btn is-danger" data-cp-confirm-del="${item.id}">删除</button>
          </div>
        </div>` : ''}
      </article>`;
    }).join('');

    return `<section class="cp-victory-sheet" aria-label="理性消费战报">
      <header class="cp-victory-head">
        <div class="cp-victory-top">
          <div>
            <strong>理性拦截胜率 ${interceptPct}%</strong>
            <small>共 ${totalResolved} 次冷静拍板 · 拦截 ${abandonedCount} 次${downgradeCount > 0 ? ` · 少花差价 ${downgradeCount} 笔` : ''}</small>
          </div>
          <span class="cp-tag is-mint">省 ${fmtCompactYuan(totalSavedCents)}</span>
        </div>
        <div class="cp-ratio-bar" aria-label="省钱与入手占比">
          <span class="cp-ratio-saved" style="width:${Math.max(4, savedRatio)}%"></span>
        </div>
        <div class="cp-ratio-legend">
          <span><i class="is-mint"></i>理性省下 ${fmtCompactYuan(totalSavedCents)}</span>
          <span><i class="is-peach"></i>冷静入手 ${fmtCompactYuan(purchasedSpentCents)}</span>
        </div>
        ${topRegret ? `<p class="cp-regret-tip">💡 吃灰预警：过往「${esc(typeMeta(topRegret[0]).label)}」类有 ${Number(topRegret[1].count)} 件标为吃灰，下次建议选 7~14 天冷静期</p>` : ''}
      </header>
      <div class="cp-victory-rows">${rowsHtml}</div>
    </section>`;
  }

  /* =========================================================================
   * View 2: Editorial Create / Edit View + Smart Share / Photo Import
   * ========================================================================= */
  function renderCreateView(body) {
    stopTicker();
    syncHeader(false);
    if (!ui.draft) ui.draft = makeDraft(null, null);
    if (ui.regretByType === null) {
      const ov = callNative('coolingPoolOverview');
      ui.regretByType = ov?.ok ? (ov.regretByType || {}) : {};
    }
    const d = ui.draft;
    if (!ui.editingId && !d.clipboardChecked && !d.name.trim() && !d.amount.trim() && !d.photoKey) {
      d.clipboardChecked = true;
      const clipRes = callNative('detectClipboardShoppingDraft');
      if (clipRes?.ok && clipRes.draft && clipRes.signature && clipRes.signature !== ui.dismissedClipSig) {
        ui.clipboardOffer = { signature: clipRes.signature, draft: clipRes.draft };
      }
    }

    const activeMeta = typeMeta(d.typeKey);
    const safeBudget = readSafeBudget();
    const activeWish = readActiveWishGoal();
    const photoUrl = photoUrlForKey(d.photoKey);

    const showClipOffer = Boolean(ui.clipboardOffer && !ui.editingId && !d.name.trim() && !d.amount.trim());
    const clipDraft = showClipOffer ? ui.clipboardOffer.draft : null;
    const clipTitleShort = clipDraft?.name ? String(clipDraft.name).slice(0, 18) + (String(clipDraft.name).length > 18 ? '…' : '') : '电商商品';
    const clipPricePart = clipDraft?.amountYuan ? ` ¥${clipDraft.amountYuan}` : '';
    const clipBarHtml = showClipOffer
      ? `<div class="cp-clip-bar" id="cp-clip-bar" role="status">
          <span class="cp-clip-copy">检测到剪贴板「${esc(clipTitleShort)}」${esc(clipPricePart)}</span>
          <div class="cp-clip-acts">
            <button type="button" class="cp-clip-fill" id="cp-clip-apply">一键填入</button>
            <button type="button" class="cp-nudge-close" id="cp-clip-dismiss" aria-label="忽略剪贴板提示">×</button>
          </div>
        </div>`
      : '';

    const stageVisualHtml = photoUrl
      ? `<button type="button" class="cp-stage-thumb" id="cp-stage-zoom" aria-label="点击查看完整截图">
          <img src="${esc(photoUrl)}" alt="" decoding="async" draggable="false">
          <span class="cp-thumb-badge" aria-hidden="true">原图</span>
        </button>`
      : `<div class="cp-stage-orb">
          <span class="cp-orb is-lg is-tone-${activeMeta.tone}" id="cp-stage-sticker">${stickerImg(activeMeta.art)}</span>
          <small id="cp-stage-cat">${esc(activeMeta.label)}</small>
        </div>`;

    const importToolsHtml = photoUrl
      ? `<div class="cp-photo-filled-strip">
          <div class="cp-photo-meta">
            <strong>${ui.recognizingPhoto ? '正在离线识别图文…' : '已保留商品原图'}</strong>
            <small>${esc(d.ocrStatus || '点击右上缩略图可放大核对原图')}</small>
          </div>
          <div class="cp-photo-acts">
            <button type="button" class="cp-link-act" id="cp-repick-photo">换图</button>
            <button type="button" class="cp-link-act is-muted" id="cp-clear-photo">移除</button>
          </div>
        </div>`
      : `<div class="cp-import-bar" role="group" aria-label="智能导入">
          <button type="button" class="cp-import-item" id="cp-pick-photo-ocr">${scanGlyphSvg()}<span>截图识别填单</span></button>
          <button type="button" class="cp-import-item${ui.showPasteBox ? ' is-open' : ''}" id="cp-toggle-paste">${linkGlyphSvg()}<span>粘贴口令/链接</span></button>
        </div>`;

    const pasteDrawerHtml = !photoUrl && ui.showPasteBox
      ? `<div class="cp-paste-drawer">
          <input type="text" id="cp-paste-input" value="${esc(ui.pasteText)}" placeholder="粘贴淘宝 / 京东 / 拼多多 / 小红书分享口令" autocomplete="off">
          <button type="button" class="cp-mini-btn is-accent" id="cp-paste-parse">提取</button>
        </div>`
      : '';

    const ocrCandHtml = Array.isArray(d.ocrCandidates) && d.ocrCandidates.length
      ? `<div class="cp-ocr-cands" role="group" aria-label="识别备选商品名">
          <span>备选名称：</span>
          ${d.ocrCandidates.map(c => `<button type="button" class="cp-whisper-chip" data-ocr-cand="${esc(c)}">${esc(c)}</button>`).join('')}
        </div>`
      : '';

    body.innerHTML = `
      <form id="cp-create-form" class="cp-sheet-form" novalidate>
        ${clipBarHtml}

        <section class="cp-editor-stage" aria-label="预计金额与预览">
          <div class="cp-editor-amount-col">
            <span class="cp-editor-caption">预计花费</span>
            <label class="cp-stage-amount${d.amount.trim() ? '' : ' is-empty'}" id="cp-amount-figure" for="cp-amount">
              <b>¥</b>
              <span class="cp-amount-sizer">
                <span class="cp-amount-mirror" id="cp-amount-mirror" aria-hidden="true">${esc(d.amount || '0.00')}</span>
                <input type="text" inputmode="decimal" id="cp-amount" value="${esc(d.amount)}" placeholder="0.00" autocomplete="off" required>
              </span>
            </label>
            <p class="cp-forecast-pill" id="cp-live-preview" aria-live="polite"></p>
          </div>
          ${stageVisualHtml}
        </section>

        <section class="cp-import-card" aria-label="快速识别与口令填入">
          ${importToolsHtml}
          ${pasteDrawerHtml}
        </section>

        <div class="cp-sheet-card">
          <div class="cp-orb-picker" role="radiogroup" aria-label="选择商品品类">
            ${COOLING_TYPES.map(t => `
              <button type="button" class="cp-orb-choice" role="radio" data-pick-type="${t.key}" aria-checked="${d.typeKey === t.key}">
                <span class="cp-orb is-tone-${t.tone}">${stickerImg(t.art)}</span>
                <small>${esc(t.label)}</small>
              </button>`).join('')}
          </div>

          <label class="cp-row-field" for="cp-name">
            <span class="cp-row-label">想买什么</span>
            <input type="text" id="cp-name" maxlength="60" value="${esc(d.name)}" placeholder="${esc(activeMeta.placeholder)}" autocomplete="off" required>
          </label>
          ${ocrCandHtml}

          <div class="cp-dur-block">
            <div class="cp-dur-head">
              <span class="cp-row-label">冷静时长</span>
              <small id="cp-unlock-hint"></small>
            </div>
            <div class="cp-dur-matrix" role="radiogroup" aria-label="选择冷静倒计时长">
              ${DURATION_SEGMENTS.map(seg => `
                <button type="button" class="cp-dur-option" role="radio" data-pick-hours="${seg.hours}" aria-checked="${d.coolingHours === seg.hours}">
                  <strong>${seg.short}</strong>
                  <span>${seg.hint}</span>
                </button>`).join('')}
            </div>
          </div>

          <div class="cp-reason-block">
            <label class="cp-row-field is-borderless" for="cp-reason">
              <span class="cp-row-label">心动原因</span>
              <input type="text" id="cp-reason" maxlength="120" value="${esc(d.reason)}" placeholder="选填，期满回看最清醒" autocomplete="off">
            </label>
            <div class="cp-whisper-chips" role="group" aria-label="快捷原因标签">
              ${REASON_CHIPS.map(txt => `<button type="button" class="cp-whisper-chip" data-reason-chip="${esc(txt)}" aria-pressed="${d.reason === txt}">${esc(txt)}</button>`).join('')}
            </div>
          </div>
        </div>

        <p id="cp-form-error" class="cp-error-msg" role="alert" hidden></p>

        <div class="cp-form-actions">
          <button type="button" class="cp-well-pill" id="cp-create-cancel">取消</button>
          <button type="submit" class="cp-primary-pill">${ui.editingId ? '保存修改' : '开启冷静倒计时'}</button>
        </div>
      </form>`;

    const nameEl = el('cp-name');
    const amtEl = el('cp-amount');
    const amtFigEl = el('cp-amount-figure');
    const amtMirrorEl = el('cp-amount-mirror');
    const reasonEl = el('cp-reason');
    const previewEl = el('cp-live-preview');
    const unlockEl = el('cp-unlock-hint');

    function syncDraft() {
      d.name = nameEl.value;
      d.amount = amtEl.value;
      d.reason = reasonEl.value;
      const trimmedAmt = d.amount.trim();
      if (amtMirrorEl) amtMirrorEl.textContent = trimmedAmt || amtEl.placeholder || '0.00';
      if (amtFigEl) amtFigEl.classList.toggle('is-empty', !trimmedAmt);
    }

    function updateHints() {
      syncDraft();
      const unlockMs = Date.now() + Number(d.coolingHours || 72) * 3600000;
      if (unlockEl) unlockEl.textContent = ui.editingId ? `设 ${durationShortLabel(d.coolingHours)}冷静期` : `${fmtShortDateTime(unlockMs)} 解锁`;

      const cents = parseYuanToCents(d.amount);
      const segMeta = DURATION_SEGMENTS.find(s => s.hours === d.coolingHours) || DURATION_SEGMENTS[1];
      const regretBucket = !ui.editingId ? ui.regretByType?.[d.typeKey] : null;
      const regretCount = Number(regretBucket?.count || 0);
      const regretPrefix = regretCount > 0 ? `曾吃灰${regretCount}件 · ` : '';

      if (!cents) {
        if (regretCount > 0) {
          previewEl.className = 'cp-forecast-pill is-warn';
          previewEl.textContent = `过往「${typeMeta(d.typeKey).label}」有 ${regretCount} 件吃灰 · 建议多缓几天`;
        } else {
          previewEl.className = 'cp-forecast-pill';
          previewEl.textContent = segMeta.desc;
        }
        return;
      }

      if (activeWish) {
        const gap = Math.max(1, Number(activeWish.target) - Number(activeWish.saved || 0));
        const wishPct = Math.min(100, Math.max(1, Math.round((cents / gap) * 100)));
        if (safeBudget?.configured && Number(safeBudget.remainingPoolAfterFixedCents || 0) > 0) {
          const bPct = Math.min(999, Math.round((cents / Number(safeBudget.remainingPoolAfterFixedCents)) * 100));
          previewEl.className = bPct >= 50 || regretCount > 0 ? 'cp-forecast-pill is-warn' : 'cp-forecast-pill';
          previewEl.textContent = `${regretPrefix}占自由预算 ${bPct}% · 省下推心愿 +${wishPct}%`;
          return;
        }
        previewEl.className = regretCount > 0 ? 'cp-forecast-pill is-warn' : 'cp-forecast-pill';
        previewEl.textContent = `${regretPrefix}拔草可让心愿「${activeWish.name}」+${wishPct}%`;
        return;
      }

      if (safeBudget?.configured) {
        const dailyAllow = Number(safeBudget.todayAllowanceCents || 0);
        const remPool = Number(safeBudget.remainingPoolAfterFixedCents || 0);
        if (remPool <= 0) {
          previewEl.className = 'cp-forecast-pill is-warn';
          previewEl.textContent = `${regretPrefix}本月自由预算已用尽 · 忍住即避免超支 ${fmtCompactYuan(cents)}`;
          return;
        }
        const pct = Math.min(999, Math.round((cents / remPool) * 100));
        const eqDays = dailyAllow > 0 ? (cents / dailyAllow).toFixed(1).replace(/\.0$/, '') : null;
        previewEl.className = pct >= 50 || regretCount > 0 ? 'cp-forecast-pill is-warn' : 'cp-forecast-pill';
        previewEl.textContent = `${regretPrefix}占剩余自由预算 ${pct}%${eqDays ? ` · 约 ${eqDays} 天安心花` : ''}`;
        return;
      }

      previewEl.className = regretCount > 0 ? 'cp-forecast-pill is-warn' : 'cp-forecast-pill';
      previewEl.textContent = `${regretPrefix}期满拔草立省 ${fmtYuan(cents)}（归类：${typeMeta(d.typeKey).category}）`;
    }

    el('cp-create-cancel')?.addEventListener('click', () => back());
    el('cp-stage-zoom')?.addEventListener('click', () => previewFullPhoto(d.photoKey, d.name || '种草截图'));

    el('cp-clip-dismiss')?.addEventListener('click', () => {
      if (ui.clipboardOffer?.signature) ui.dismissedClipSig = ui.clipboardOffer.signature;
      ui.clipboardOffer = null;
      el('cp-clip-bar')?.remove();
    });
    el('cp-clip-apply')?.addEventListener('click', () => {
      const offer = ui.clipboardOffer;
      if (!offer?.draft) return;
      ui.dismissedClipSig = offer.signature || '';
      ui.clipboardOffer = null;
      applyDraftParsed(d, offer.draft);
      render();
      toast('已填入剪贴板商品信息');
    });

    el('cp-toggle-paste')?.addEventListener('click', () => {
      syncDraft();
      ui.showPasteBox = !ui.showPasteBox;
      render();
      if (ui.showPasteBox) el('cp-paste-input')?.focus();
    });

    function runPasteExtract() {
      const inputEl = el('cp-paste-input');
      const raw = inputEl ? inputEl.value : ui.pasteText;
      ui.pasteText = raw;
      const parsed = parseShoppingTextClient(raw);
      if (!parsed) {
        toast('未识别到商品名称或价格，请完整粘贴商品分享文案');
        inputEl?.focus();
        return;
      }
      syncDraft();
      applyDraftParsed(d, parsed);
      ui.showPasteBox = false;
      ui.pasteText = '';
      render();
      toast('已从分享口令提取商品信息');
    }

    el('cp-paste-parse')?.addEventListener('click', runPasteExtract);
    el('cp-paste-input')?.addEventListener('input', e => {
      ui.pasteText = e.target.value;
    });
    el('cp-paste-input')?.addEventListener('paste', e => {
      const text = e.clipboardData?.getData('text') || '';
      if (text.trim()) {
        setTimeout(() => {
          const parsed = parseShoppingTextClient(el('cp-paste-input')?.value || text);
          if (parsed) runPasteExtract();
        }, 20);
      }
    });

    function syncReasonChipState() {
      const cur = reasonEl.value.trim();
      body.querySelectorAll('[data-reason-chip]').forEach(chip => {
        chip.setAttribute('aria-pressed', String(cur === chip.dataset.reasonChip));
      });
    }

    el('cp-pick-photo-ocr')?.addEventListener('click', () => {
      syncDraft();
      requestCoolingPhoto(true, false);
    });
    el('cp-repick-photo')?.addEventListener('click', () => {
      syncDraft();
      requestCoolingPhoto(!d.name.trim() || !d.amount.trim(), false);
    });
    el('cp-clear-photo')?.addEventListener('click', () => {
      syncDraft();
      d.photoKey = '';
      d.ocrCandidates = [];
      d.ocrStatus = '';
      render();
    });

    body.querySelectorAll('[data-ocr-cand]').forEach(chip => {
      chip.onclick = () => {
        nameEl.value = chip.dataset.ocrCand;
        syncDraft();
      };
    });

    body.querySelectorAll('[data-pick-type]').forEach(btn => {
      btn.onclick = () => {
        d.typeKey = btn.dataset.pickType;
        const meta = typeMeta(d.typeKey);
        body.querySelectorAll('[data-pick-type]').forEach(b => b.setAttribute('aria-checked', String(b === btn)));
        nameEl.placeholder = meta.placeholder;
        const stageOrb = el('cp-stage-sticker');
        const stageCat = el('cp-stage-cat');
        if (stageOrb) {
          stageOrb.className = `cp-orb is-lg is-tone-${meta.tone}`;
          stageOrb.innerHTML = stickerImg(meta.art);
        }
        if (stageCat) stageCat.textContent = meta.label;
        if (!d.hoursCustomized && !ui.editingId) {
          d.coolingHours = meta.defaultHours;
          body.querySelectorAll('[data-pick-hours]').forEach(b => {
            b.setAttribute('aria-checked', String(Number(b.dataset.pickHours) === d.coolingHours));
          });
        }
        updateHints();
      };
    });

    body.querySelectorAll('[data-pick-hours]').forEach(btn => {
      btn.onclick = () => {
        d.coolingHours = Number(btn.dataset.pickHours || 72);
        d.hoursCustomized = true;
        body.querySelectorAll('[data-pick-hours]').forEach(b => b.setAttribute('aria-checked', String(b === btn)));
        updateHints();
      };
    });

    body.querySelectorAll('[data-reason-chip]').forEach(chip => {
      chip.onclick = () => {
        const val = chip.dataset.reasonChip;
        reasonEl.value = reasonEl.value.trim() === val ? '' : val;
        syncDraft();
        syncReasonChipState();
      };
    });

    nameEl.addEventListener('input', syncDraft);
    amtEl.addEventListener('input', updateHints);
    reasonEl.addEventListener('input', () => {
      syncDraft();
      syncReasonChipState();
    });

    updateHints();

    el('cp-create-form').onsubmit = e => {
      e.preventDefault();
      syncDraft();
      const errEl = el('cp-form-error');
      const cleanName = d.name.trim();
      const amountCents = parseYuanToCents(d.amount);

      if (!cleanName) {
        errEl.textContent = '请填写想买的商品名称';
        errEl.hidden = false;
        nameEl.focus();
        return;
      }
      if (!amountCents) {
        errEl.textContent = '请输入大于 0 的预计金额（最多两位小数）';
        errEl.hidden = false;
        amtEl.focus();
        return;
      }
      errEl.hidden = true;

      const meta = typeMeta(d.typeKey);
      const payload = {
        name: cleanName,
        amountCents,
        category: meta.category,
        reason: d.reason.trim(),
        coolingHours: d.coolingHours,
        photoKey: d.photoKey || '',
        sourceUrl: d.sourceUrl || '',
      };
      const isEdit = Boolean(ui.editingId);
      if (isEdit) payload.id = ui.editingId;

      const res = callNative(isEdit ? 'updateCoolingItem' : 'addCoolingItem', JSON.stringify(payload));
      if (!res?.ok) {
        errEl.textContent = res?.error || '保存失败，请重试';
        errEl.hidden = false;
        return;
      }

      ui.editingId = 0;
      ui.draft = null;
      ui.recognizingPhoto = false;
      ui.directExternal = false;
      ui.showPasteBox = false;
      ui.pasteText = '';
      ui.view = 'list';
      if (!isEdit) ui.filter = 'active';
      render();
      const screen = el('cooling-pool');
      if (screen) screen.scrollTop = 0;
      afterMutation(false);
      toast(isEdit ? `已更新「${cleanName}」` : `已封存 · 开启 ${durationShortLabel(d.coolingHours)}冷静倒计时`);
    };
  }

  /* =========================================================================
   * View 3: Perforated Rational Check Ticket
   * ========================================================================= */
  function soberVerdictInfo() {
    const count = SOBER_CHECKS.filter(s => ui.soberChecks[s.key]).length;
    if (count === 3) return { cls: 'is-mint', text: '3/3 真实刚需 · 可安心入手' };
    if (count === 2) return { cls: 'is-butter', text: '2/3 基本刚需 · 再核对预算' };
    return { cls: 'is-peach', text: `${count}/3 冲动风险偏高 · 建议拔草` };
  }

  function renderDecideView(body, data) {
    stopTicker();
    syncHeader(false);
    const activeItems = Array.isArray(data.activeItems) ? data.activeItems : [];
    const item = activeItems.find(i => Number(i.id) === Number(ui.decidingId));
    if (!item) {
      toast('该项目已决策或不在冷静池中');
      ui.decidingId = 0;
      ui.view = 'list';
      renderListView(body, data);
      return;
    }

    const matchedRec = item.matchedRecord || null;
    if (ui.decideInitForId !== Number(item.id)) {
      ui.decideInitForId = Number(item.id);
      if (matchedRec && Number(matchedRec.amountCents || 0) > 0) {
        ui.decideAmount = centsToInputYuan(matchedRec.amountCents);
        ui.syncToLedger = false;
      } else {
        ui.decideAmount = centsToInputYuan(item.amountCents);
        ui.syncToLedger = true;
      }
    } else if (!ui.decideAmount) {
      ui.decideAmount = centsToInputYuan(item.amountCents);
    }
    const itemTypeKey = inferTypeKeyFromItem(item);
    const canSyncGear = itemTypeKey !== 'food';
    if (ui.syncToGear === null) {
      ui.syncToGear = canSyncGear && (itemTypeKey === 'digital' || Number(item.amountCents || 0) >= 19900);
    }
    const matured = Boolean(item.matured) || Number(item.remainingMs || 0) <= 0;
    const vis = inferVisualForItem(item);
    const photoUrl = photoUrlForKey(item.photoKey);
    const sourceUrl = String(item.sourceUrl || '').trim();
    const safeBudget = readSafeBudget();
    const verdict = soberVerdictInfo();

    const heroMediaHtml = photoUrl
      ? `<button type="button" class="cp-receipt-photo" id="cp-receipt-zoom" aria-label="点击查看完整种草截图">
          <img src="${esc(photoUrl)}" alt="" decoding="async" draggable="false">
          <span class="cp-thumb-badge" aria-hidden="true">看原图</span>
        </button>`
      : `<span class="cp-orb is-lg is-tone-${vis.tone}">${stickerImg(vis.art)}</span>`;

    body.innerHTML = `
      <div class="cp-receipt-wrap">
        <section class="cp-ticket" aria-label="冷静期核对票据">
          <div class="cp-ticket-head">
            <span class="cp-tag ${matured ? 'is-mint' : 'is-butter'}">${matured ? `✨ 已完成 ${durationShortLabel(item.coolingHours)}冷静` : `🫧 距满期${formatCountdown(item.remainingMs, false)}`}</span>
            ${heroMediaHtml}
            <h2>${esc(item.name)}</h2>
            <label class="cp-receipt-amt-edit" for="cp-decide-amt" title="点击可修改最终实付金额">
              <b>¥</b>
              <span class="cp-amount-sizer">
                <span class="cp-amount-mirror" id="cp-decide-amt-mirror" aria-hidden="true">${esc(ui.decideAmount)}</span>
                <input type="text" inputmode="decimal" id="cp-decide-amt" value="${esc(ui.decideAmount)}" aria-label="实付金额（可按券后价微调）">
              </span>
              <svg class="cp-edit-pen" viewBox="0 0 16 16" aria-hidden="true"><path d="m11.4 2.4 2.2 2.2L5.5 12.7l-3 .8.8-3 8.1-8.1Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>
            </label>
            <p class="cp-decide-diff" id="cp-decide-diff" hidden></p>
            ${item.reason ? `<blockquote class="cp-ticket-quote">封存时写下：“${esc(item.reason)}”</blockquote>` : ''}
          </div>

          <div class="cp-ticket-notch" aria-hidden="true"></div>

          <div class="cp-sober-box" aria-label="清醒度自检三问">
            <div class="cp-sober-head">
              <span>清醒度自检</span>
              <em class="cp-tag ${verdict.cls}" id="cp-sober-verdict">${verdict.text}</em>
            </div>
            <div class="cp-sober-chips" role="group">
              ${SOBER_CHECKS.map(chk => `<button type="button" class="cp-sober-chip" data-sober-key="${chk.key}" aria-pressed="${Boolean(ui.soberChecks[chk.key])}">${ui.soberChecks[chk.key] ? '✓ ' : ''}${chk.label}</button>`).join('')}
            </div>
          </div>

          <dl class="cp-receipt-pairs">
            <div class="cp-pair">
              <dt>入账分类</dt>
              <dd>${esc(item.category || '购物')}${photoUrl ? ' · 含原图凭证' : ''}</dd>
            </div>
            ${sourceUrl ? `<div class="cp-pair">
              <dt>商品来源</dt>
              <dd><button type="button" class="cp-extend-link" id="cp-open-source-url">打开原商品链接 ›</button></dd>
            </div>` : ''}
            ${safeBudget?.configured ? `<div class="cp-pair">
              <dt>入手后自由预算</dt>
              <dd id="cp-decide-budget-dd"></dd>
            </div>` : ''}
            <div class="cp-pair cp-switch-pair">
              <div class="cp-switch-copy">
                <dt>同步记入当前账本</dt>
                <small>${matchedRec ? '已匹配同款入账记录 · 默认关闭防重记' : (photoUrl ? '附带商品原图 · 自动记账已开可关' : '自动记账已开启时可关防重记')}</small>
              </div>
              <button type="button" role="switch" id="cp-sync-switch" class="cp-switch" aria-checked="${ui.syncToLedger}" aria-label="同步记入当前账本"></button>
            </div>
            ${canSyncGear ? `<div class="cp-pair cp-switch-pair">
              <div class="cp-switch-copy">
                <dt>同步建档至装备成本</dt>
                <small>按天追踪持有日均成本与回本进度</small>
              </div>
              <button type="button" role="switch" id="cp-gear-switch" class="cp-switch" aria-checked="${Boolean(ui.syncToGear)}" aria-label="同步建档至装备成本"></button>
            </div>` : ''}
            <div class="cp-pair cp-extend-pair">
              <dt>还拿不定主意？</dt>
              <button type="button" class="cp-extend-link" id="cp-decide-extend">再缓 3 天 ›</button>
            </div>
          </dl>
        </section>

        <p id="cp-decide-error" class="cp-error-msg" role="alert" hidden></p>

        <div class="cp-decide-actions">
          <button type="button" class="cp-mint-pill" id="cp-decide-abandon">拔草省 ${fmtCompactYuan(item.amountCents)}</button>
          <button type="button" class="cp-primary-pill" id="cp-decide-confirm-buy">确认入手</button>
        </div>
      </div>`;

    const decideAmtInput = el('cp-decide-amt');
    const decideMirror = el('cp-decide-amt-mirror');
    const budgetDd = el('cp-decide-budget-dd');
    const diffEl = el('cp-decide-diff');

    function syncDecidePrice() {
      ui.decideAmount = decideAmtInput.value;
      if (decideMirror) decideMirror.textContent = ui.decideAmount.trim() || '0.00';
      const curCents = parseYuanToCents(ui.decideAmount) || Number(item.amountCents || 0);
      const origCents = Number(item.originalAmountCents || item.amountCents || 0);
      if (diffEl) {
        if (curCents > 0 && curCents < origCents) {
          diffEl.textContent = `比原估少花 ${fmtCompactYuan(origCents - curCents)} · 确认后自动计入省钱战绩`;
          diffEl.hidden = false;
        } else {
          diffEl.hidden = true;
        }
      }
      if (budgetDd && safeBudget?.configured) {
        const remPool = Number(safeBudget.remainingPoolAfterFixedCents || 0);
        const afterBuy = remPool - curCents;
        budgetDd.className = afterBuy < 0 ? 'is-warn' : '';
        budgetDd.textContent = afterBuy >= 0 ? `还剩 ${fmtYuan(afterBuy)}` : `将超支 ${fmtYuan(Math.abs(afterBuy))}`;
      }
    }

    decideAmtInput.addEventListener('input', syncDecidePrice);
    syncDecidePrice();

    el('cp-receipt-zoom')?.addEventListener('click', () => previewFullPhoto(item.photoKey, item.name));
    el('cp-open-source-url')?.addEventListener('click', () => {
      const b = bridgeObj();
      if (b && typeof b.openCoolingSourceUrl === 'function') {
        const opened = b.openCoolingSourceUrl(sourceUrl);
        if (!opened) toast('商品链接无效');
      } else {
        toast('正在浏览器打开原商品链接');
      }
    });

    body.querySelectorAll('[data-sober-key]').forEach(chip => {
      chip.onclick = () => {
        const k = chip.dataset.soberKey;
        ui.soberChecks[k] = !ui.soberChecks[k];
        const on = Boolean(ui.soberChecks[k]);
        const def = SOBER_CHECKS.find(s => s.key === k);
        chip.setAttribute('aria-pressed', String(on));
        chip.textContent = `${on ? '✓ ' : ''}${def.label}`;
        const vEl = el('cp-sober-verdict');
        if (vEl) {
          const nextV = soberVerdictInfo();
          vEl.className = `cp-tag ${nextV.cls}`;
          vEl.textContent = nextV.text;
        }
      };
    });

    const sw = el('cp-sync-switch');
    sw.onclick = () => {
      ui.syncToLedger = !ui.syncToLedger;
      sw.setAttribute('aria-checked', String(ui.syncToLedger));
    };

    const gearSw = el('cp-gear-switch');
    if (gearSw) {
      gearSw.onclick = () => {
        ui.syncToGear = !ui.syncToGear;
        gearSw.setAttribute('aria-checked', String(Boolean(ui.syncToGear)));
      };
    }

    el('cp-decide-extend').onclick = () => {
      const res = callNative('extendCoolingItem', JSON.stringify({ id: Number(item.id), extraHours: 72 }));
      if (!res?.ok) {
        toast(res?.error || '延时失败，请重试');
        return;
      }
      ui.decidingId = 0;
      ui.directExternal = false;
      ui.view = 'list';
      ui.filter = 'active';
      render();
      afterMutation(false);
      toast('已延长 3 天冷静期，不着急做决定');
    };

    el('cp-decide-abandon').onclick = () => {
      const res = callNative('resolveCoolingItem', JSON.stringify({
        id: Number(item.id),
        resolution: 'ABANDONED',
        syncToLedger: false,
      }));
      if (!res?.ok) {
        const errEl = el('cp-decide-error');
        errEl.textContent = res?.error || '操作失败，请重试';
        errEl.hidden = false;
        return;
      }
      recordWishNudge(item.id, item.name, item.amountCents);
      ui.decidingId = 0;
      ui.directExternal = false;
      ui.view = 'list';
      ui.filter = 'history';
      render();
      const screen = el('cooling-pool');
      if (screen) screen.scrollTop = 0;
      afterMutation(false);
      const wish = readActiveWishGoal();
      toast(wish ? `立省 ${fmtYuan(item.amountCents)} · 可存入心愿「${wish.name}」` : `理性拔草成功！立省 ${fmtYuan(item.amountCents)}`);
    };

    el('cp-decide-confirm-buy').onclick = () => {
      const finalCents = parseYuanToCents(ui.decideAmount);
      const errEl = el('cp-decide-error');
      if (!finalCents) {
        errEl.textContent = '请输入大于 0 的有效实付金额';
        errEl.hidden = false;
        decideAmtInput.focus();
        return;
      }
      errEl.hidden = true;
      const syncToLedger = Boolean(ui.syncToLedger);
      const syncToGear = Boolean(canSyncGear && ui.syncToGear);
      const linkedRecordUid = !syncToLedger && matchedRec?.uid ? String(matchedRec.uid) : '';
      const res = callNative('resolveCoolingItem', JSON.stringify({
        id: Number(item.id),
        resolution: 'PURCHASED',
        syncToLedger,
        finalAmountCents: finalCents,
        linkedRecordUid,
      }));
      if (!res?.ok) {
        errEl.textContent = res?.error || '确认入手失败，请重试';
        errEl.hidden = false;
        return;
      }
      let gearSaved = false;
      if (syncToGear) {
        const gearPreset = gearPresetForItem(item);
        const gearRes = callNative('saveGearItem', JSON.stringify({
          name: String(item.name || '好物装备').slice(0, 48),
          category: gearPreset.category,
          icon: gearPreset.icon,
          purchaseCents: finalCents,
          purchasedDate: localDateIso(),
          mode: 'DAILY',
          sourceRecordUid: res.recordUid ? String(res.recordUid) : '',
          note: '来自购物冷静期确认入手',
        }));
        gearSaved = Boolean(gearRes?.ok);
      }
      ui.decidingId = 0;
      ui.syncToGear = null;
      ui.directExternal = false;
      ui.view = 'list';
      const nextCheck = callNative('coolingPoolOverview');
      if (nextCheck?.ok && (!nextCheck.activeItems || !nextCheck.activeItems.length)) {
        ui.filter = 'history';
      }
      render();
      const screen = el('cooling-pool');
      if (screen) screen.scrollTop = 0;
      afterMutation(syncToLedger);
      if (syncToLedger && gearSaved) toast('已记入账单，并同步建档至装备成本');
      else if (gearSaved) toast('已确认入手，并同步建档至装备成本');
      else toast(syncToLedger ? '已确认入手并同步记入账单' : '已标记为冷静后入手');
    };
  }

  function render() {
    const body = el('cooling-pool-body');
    if (!body) return false;
    bindChrome();

    if (ui.view === 'create') {
      renderCreateView(body);
      return true;
    }

    const data = callNative('coolingPoolOverview');
    if (!data?.ok) {
      renderError(body, data?.error || '读取购物冷静池失败，请重试');
      return false;
    }

    if (ui.view === 'decide') renderDecideView(body, data);
    else renderListView(body, data);
    return true;
  }

  function refresh() {
    if (typeof page === 'string' && page === 'cooling-pool' && ui.view === 'list') render();
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && typeof page === 'string' && page === 'cooling-pool' && ui.view === 'list') {
      render();
    }
  });

  return {
    open,
    openEditor,
    openDecision,
    openFromNotification,
    openFromShare,
    focusItem,
    receivePhoto,
    render,
    refresh,
    back,
    state,
    restore,
  };
})();
