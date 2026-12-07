'use strict';

window.ThemeTwoSocialPosters = (() => {
  const POSTER_W = 1080;
  const POSTER_H = 1440;
  const FONT_SANS = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, -apple-system, sans-serif';
  const PAX_STORAGE_KEY = 't2_book_poster_pax_v1';

  const BOOK_ICON_ART = {
    travel: { file: 'flight', label: '旅行专项' },
    home: { file: 'household', label: '家庭专项' },
    decor: { file: 'furniture', label: '装修专项' },
    work: { file: 'business', label: '工作专项' },
    wedding: { file: 'party', label: '婚礼专项' },
    car: { file: 'car', label: '爱车专项' },
    study: { file: 'education', label: '学习专项' },
    baby: { file: 'baby', label: '亲子专项' },
    pet: { file: 'pet', label: '宠物专项' },
    gift: { file: 'gift', label: '礼金专项' },
    daily: { file: 'travel-route', label: '专项账本' },
  };

  const GEAR_ICON_ART = {
    laptop: { file: 'office', label: '电脑办公' },
    mobile: { file: 'phone', label: '手机平板' },
    camera: { file: 'photography', label: '影像音频' },
    gamepad: { file: 'entertainment', label: '游戏娱乐' },
    dumbbell: { file: 'fitness', label: '运动健身' },
    home: { file: 'appliances', label: '品质家电' },
    car: { file: 'bicycle', label: '出行装备' },
    bag: { file: 'shopping', label: '箱包穿搭' },
    sparkles: { file: 'membership', label: '会员年卡' },
  };

  const artCache = new Map();
  let repaintHook = null;

  function assetsRoot() {
    return window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/';
  }

  function preloadIcon(artFile) {
    if (!artFile || typeof Image === 'undefined') return null;
    if (window.location?.protocol === 'file:') return null;
    const cached = artCache.get(artFile);
    if (cached) return cached.ready ? cached.img : null;
    const entry = { img: null, ready: false };
    artCache.set(artFile, entry);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      entry.img = img;
      entry.ready = true;
      if (typeof repaintHook === 'function') repaintHook();
    };
    img.src = `${assetsRoot()}category-icons/${artFile}.png`;
    return null;
  }

  function readTokens() {
    const cs = typeof document !== 'undefined' && document.documentElement
      ? getComputedStyle(document.documentElement)
      : null;
    const tok = (name, fallback) => {
      const v = cs?.getPropertyValue(name)?.trim();
      return v || fallback;
    };
    return {
      canvasBase: tok('--t2-canvas-base', '#fffbf7'),
      glowPeach: tok('--t2-canvas-glow-peach', '#ffe7e6'),
      glowCream: tok('--t2-canvas-glow-cream', '#fff3de'),
      surface: tok('--t2-surface', '#ffffff'),
      surfaceSoft: tok('--t2-surface-soft', '#fffefd'),
      well: tok('--t2-well', '#f7f4f1'),
      wellSoft: tok('--t2-well-soft', '#f9f6f3'),
      track: tok('--t2-track', '#f2ece7'),
      ink: tok('--t2-ink', '#221b18'),
      ink2: tok('--t2-ink-2', '#5e534d'),
      muted: tok('--t2-muted', '#8c8079'),
      faint: tok('--t2-faint', '#b5aba5'),
      accent: tok('--t2-accent', '#ea5e44'),
      accentStrong: tok('--t2-accent-strong', '#d94f35'),
      accentSoft: tok('--t2-accent-soft', '#fff0ea'),
      peachBg: tok('--t2-peach-bg', '#ffe4de'),
      peachInk: tok('--t2-peach-ink', '#c84b36'),
      mintBg: tok('--t2-mint-bg', '#dcf5ea'),
      mintSoft: tok('--t2-mint-soft', '#eefbf4'),
      mintInk: tok('--t2-mint-ink', '#237855'),
      skyBg: tok('--t2-sky-bg', '#e0efff'),
      skyInk: tok('--t2-sky-ink', '#2f69a6'),
      butterBg: tok('--t2-butter-bg', '#fff0c7'),
      butterInk: tok('--t2-butter-ink', '#965f14'),
      butterFill: tok('--t2-butter-fill', '#f2b43c'),
      lavenderBg: tok('--t2-lavender-bg', '#efe6ff'),
      lavenderInk: tok('--t2-lavender-ink', '#6c48a3'),
    };
  }

  function esc(val) {
    if (typeof window.escapeText === 'function') return window.escapeText(val);
    return String(val ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function fmtMoney(cents) {
    const abs = Math.abs(Number(cents || 0));
    if (typeof window.money === 'function') return window.money(abs);
    return (abs / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function fmtCompact(cents) {
    return fmtMoney(cents).replace(/\.00$/, '');
  }

  function fmtYuan(cents) {
    const n = Number(cents || 0);
    return `${n < 0 ? '-' : ''}¥${fmtMoney(n)}`;
  }

  function fmtCompactYuan(cents) {
    return fmtYuan(cents).replace(/\.00$/, '');
  }

  function fmtDotDate(ms) {
    if (!ms) return '';
    if (typeof window.localTime === 'function') {
      return window.localTime(Number(ms)).slice(0, 10).replace(/-/g, '.');
    }
    const d = new Date(Number(ms));
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}.${m}.${day}`;
  }

  function formatBookDateRange(firstMs, lastMs, spanDays) {
    const start = fmtDotDate(firstMs);
    const end = fmtDotDate(lastMs);
    const days = Math.max(1, Number(spanDays || 1));
    if (!start && !end) return `历时 ${days} 天`;
    if (!end || start === end) return `${start} · ${days} 天`;
    const sameYear = start.slice(0, 4) === end.slice(0, 4);
    const endPart = sameYear ? end.slice(5) : end;
    return `${start} - ${endPart} · ${days} 天`;
  }

  function readPaxStore() {
    try {
      const raw = localStorage.getItem(PAX_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function writePaxStore(bookUid, pax) {
    if (!bookUid) return;
    try {
      const next = readPaxStore();
      next[bookUid] = pax;
      localStorage.setItem(PAX_STORAGE_KEY, JSON.stringify(next));
    } catch (_) {}
  }

  function truncateCanvasText(ctx, text, maxWidth) {
    const str = String(text || '');
    if (ctx.measureText(str).width <= maxWidth) return str;
    let out = str;
    while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
      out = out.slice(0, -1);
    }
    return `${out}…`;
  }

  function fillRoundRect(ctx, x, y, w, h, r, fill, stroke = null, lw = 1) {
    const radius = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.lineWidth = lw;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }

  function drawSparkle(ctx, cx, cy, size, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx, cy - size);
    ctx.quadraticCurveTo(cx, cy, cx + size, cy);
    ctx.quadraticCurveTo(cx, cy, cx, cy + size);
    ctx.quadraticCurveTo(cx, cy, cx - size, cy);
    ctx.quadraticCurveTo(cx, cy, cx, cy - size);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawLockVector(ctx, cx, cy, size, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const w = size * 0.78;
    const h = size * 0.56;
    const bx = cx - w / 2;
    const by = cy - h * 0.15;
    fillRoundRect(ctx, bx, by, w, h, 3, null, color, 2.1);
    ctx.beginPath();
    ctx.arc(cx, by, w * 0.3, Math.PI, 0, false);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, by + h * 0.5, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawScissorsVector(ctx, cx, cy, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx - 7, cy - 6, 4.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx - 7, cy + 6, 4.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 3, cy - 4);
    ctx.lineTo(cx + 12, cy + 5);
    ctx.moveTo(cx - 3, cy + 4);
    ctx.lineTo(cx + 12, cy - 5);
    ctx.stroke();
    ctx.restore();
  }

  function drawMortarboardMini(ctx, cx, cy, scale, color) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(13, -2);
    ctx.lineTo(0, 4);
    ctx.lineTo(-13, -2);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-7, 2);
    ctx.lineTo(-7, 7);
    ctx.quadraticCurveTo(0, 11, 7, 7);
    ctx.lineTo(7, 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(11, -1);
    ctx.lineTo(11, 7);
    ctx.stroke();
    ctx.restore();
  }

  function drawMedalMini(ctx, cx, cy, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy - 2, 7.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 4.5, cy + 4.5);
    ctx.lineTo(cx - 6, cy + 12);
    ctx.lineTo(cx, cy + 9.5);
    ctx.lineTo(cx + 6, cy + 12);
    ctx.lineTo(cx + 4.5, cy + 4.5);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy - 2, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawMiniStar(ctx, cx, cy, outerR, color) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outerR : outerR * 0.44;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawArcText(ctx, text, cx, cy, radius, startAngle, isBottom, extraGapPx = 0) {
    const chars = Array.from(text);
    const widths = chars.map((ch, idx) => ctx.measureText(ch).width + (idx < chars.length - 1 ? extraGapPx : 0));
    const totalArc = widths.reduce((sum, w) => sum + w, 0) / radius;
    let angle = isBottom ? startAngle + totalArc / 2 : startAngle - totalArc / 2;
    chars.forEach((ch, idx) => {
      const w = widths[idx];
      const charAngle = w / radius;
      const midAngle = isBottom ? angle - charAngle / 2 : angle + charAngle / 2;
      ctx.save();
      ctx.translate(cx + Math.cos(midAngle) * radius, cy + Math.sin(midAngle) * radius);
      ctx.rotate(isBottom ? midAngle - Math.PI / 2 : midAngle + Math.PI / 2);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ch, 0, 0);
      ctx.restore();
      angle += isBottom ? -charAngle : charAngle;
    });
  }

  function drawCircularStamp(ctx, cx, cy, r, angleRad, topArcText, centerText, bottomArcText, pal) {
    const stampColor = pal.accent || '#ea5e44';
    const stampDeep = pal.accentStrong || '#d94f35';
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angleRad);

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 240, 234, 0.90)';
    ctx.fill();
    ctx.lineWidth = 4.2;
    ctx.strokeStyle = stampColor;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, r - 9, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(234, 94, 68, 0.56)';
    ctx.stroke();

    const ruleW = r * 0.56;
    ctx.beginPath();
    ctx.moveTo(-ruleW, -22);
    ctx.lineTo(ruleW, -22);
    ctx.moveTo(-ruleW, 22);
    ctx.lineTo(ruleW, 22);
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(234, 94, 68, 0.44)';
    ctx.stroke();

    drawMiniStar(ctx, -(r - 18), 0, 4.4, stampColor);
    drawMiniStar(ctx, r - 18, 0, 4.4, stampColor);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 25px ${FONT_SANS}`;
    ctx.fillStyle = stampColor;
    ctx.fillText(truncateCanvasText(ctx, centerText, r * 1.44), 0, 1);

    ctx.font = `800 13px ${FONT_SANS}`;
    ctx.fillStyle = stampDeep;
    drawArcText(ctx, topArcText, 0, 0, r - 23, -Math.PI / 2, false, 1.5);
    ctx.font = `700 12.5px ${FONT_SANS}`;
    drawArcText(ctx, bottomArcText, 0, 0, r - 22, Math.PI / 2, true, 1.2);
    ctx.restore();
  }

  function drawBrandFooter(ctx, y, slogan, pal) {
    const boxW = 34;
    ctx.font = `600 22px ${FONT_SANS}`;
    const textW = ctx.measureText(slogan).width;
    const totalW = boxW + 14 + textW;
    const startX = POSTER_W / 2 - totalW / 2;

    const logoGrad = ctx.createLinearGradient(startX, y - 17, startX + boxW, y + 17);
    logoGrad.addColorStop(0, window.LedgerThemes?.isThemeThree?.() ? '#3B82F6' : '#FFA062');
    logoGrad.addColorStop(1, window.LedgerThemes?.isThemeThree?.() ? '#1D4ED8' : '#FA6552');
    fillRoundRect(ctx, startX, y - 17, boxW, boxW, 10, logoGrad);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 17px ${FONT_SANS}`;
    ctx.fillStyle = pal.surface;
    ctx.fillText('77', startX + boxW / 2, y + 1);

    ctx.textAlign = 'left';
    ctx.font = `600 22px ${FONT_SANS}`;
    ctx.fillStyle = pal.ink2;
    ctx.fillText(slogan, startX + boxW + 14, y + 1);
  }

  function drawThermalReceiptPath(ctx, x, y, w, h, teethCount, toothH, notchY, notchR) {
    const step = w / teethCount;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let i = 0; i < teethCount; i++) {
      const px = x + (i + 0.5) * step;
      const ex = x + (i + 1) * step;
      ctx.lineTo(px, y - toothH);
      ctx.lineTo(ex, y);
    }
    ctx.lineTo(x + w, notchY - notchR);
    ctx.arc(x + w, notchY, notchR, -Math.PI / 2, Math.PI / 2, true);
    ctx.lineTo(x + w, y + h);
    for (let i = teethCount - 1; i >= 0; i--) {
      const px = x + (i + 0.5) * step;
      const sx = x + i * step;
      ctx.lineTo(px, y + h + toothH);
      ctx.lineTo(sx, y + h);
    }
    ctx.lineTo(x, notchY + notchR);
    ctx.arc(x, notchY, notchR, Math.PI / 2, -Math.PI / 2, true);
    ctx.closePath();
  }

  function drawTicketDiplomaPath(ctx, x, y, w, h, r, notchY, notchR) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, notchY - notchR);
    ctx.arc(x + w, notchY, notchR, -Math.PI / 2, Math.PI / 2, true);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, notchY + notchR);
    ctx.arc(x, notchY, notchR, Math.PI / 2, -Math.PI / 2, true);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  function drawOrnamentalCornerFrame(ctx, x, y, w, h, cut, strokeStyle, lw) {
    ctx.save();
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(x + cut, y);
    ctx.lineTo(x + w - cut, y);
    ctx.arc(x + w, y, cut, Math.PI, Math.PI / 2, true);
    ctx.lineTo(x + w, y + h - cut);
    ctx.arc(x + w, y + h, cut, -Math.PI / 2, Math.PI, true);
    ctx.lineTo(x + cut, y + h);
    ctx.arc(x, y + h, cut, 0, -Math.PI / 2, true);
    ctx.lineTo(x, y + cut);
    ctx.arc(x, y, cut, Math.PI / 2, 0, true);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  function drawDeterministicBarcode(ctx, x, y, maxRightX, height, seedStr, color) {
    const base = [3, 1, 2, 1, 4, 2, 1, 3, 2, 1, 1, 3, 2, 4, 1, 2, 1, 3, 1, 2, 3, 1, 2, 1, 4, 2, 1, 2, 3, 1, 2, 1];
    const hash = Array.from(String(seedStr || '77')).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    let bx = x;
    ctx.fillStyle = color;
    for (let idx = 0; idx < base.length; idx++) {
      if (bx > maxRightX) break;
      const w = base[(idx + hash) % base.length] * 3.6;
      if (idx % 2 === 0) ctx.fillRect(bx, y, w, height);
      bx += w + (idx % 3 === 0 ? 5.5 : 4.2);
    }
  }

  /* ==================== Book Data Normalization ==================== */
  function buildBookCategoryMix(report, pal) {
    const raw = Array.isArray(report?.topCategories) ? report.topCategories.filter(c => Number(c?.amountCents || 0) > 0) : [];
    const totalExp = Math.max(1, Number(report?.expenseCents || 0));
    const palette = ['#FA7A5C', '#5B95DF', '#45B889', pal.butterFill || '#F2B43C'];
    if (!raw.length) {
      return [{ name: '日常支出', sharePct: 100, amountCents: totalExp, color: palette[0] }];
    }
    let items = [];
    if (raw.length <= 4) {
      items = raw.map(c => ({
        name: String(c.name || '其他'),
        amountCents: Number(c.amountCents || 0),
        sharePct: Number(c.sharePct || 0),
      }));
    } else {
      const head = raw.slice(0, 3);
      const restAmt = raw.slice(3).reduce((s, c) => s + Number(c.amountCents || 0), 0);
      const headShare = head.reduce((s, c) => s + Number(c.sharePct || 0), 0);
      items = head.map(c => ({
        name: String(c.name || '其他'),
        amountCents: Number(c.amountCents || 0),
        sharePct: Number(c.sharePct || 0),
      }));
      items.push({
        name: '其他去向',
        amountCents: restAmt,
        sharePct: Math.max(0, Math.round((100 - headShare) * 10) / 10),
      });
    }
    const sumPct = items.reduce((s, it) => s + it.sharePct, 0);
    if (sumPct < 99 && items.length < 4) {
      items.push({
        name: '其他去向',
        amountCents: Math.max(0, totalExp - items.reduce((s, it) => s + it.amountCents, 0)),
        sharePct: Math.round((100 - sumPct) * 10) / 10,
      });
    }
    return items.map((it, idx) => ({
      ...it,
      color: palette[idx % palette.length],
    }));
  }

  function buildTopStores(report) {
    const totalExp = Math.max(1, Number(report?.expenseCents || 0));
    const apiMerchants = Array.isArray(report?.topMerchants) ? report.topMerchants : [];
    if (apiMerchants.length) {
      return apiMerchants.slice(0, 5).map(m => ({
        name: String(m.merchant || m.category || '日常消费'),
        category: String(m.category || ''),
        count: Math.max(1, Number(m.count || 1)),
        amountCents: Number(m.amountCents || 0),
        sharePct: Number(m.sharePct ?? Math.round((Number(m.amountCents || 0) * 1000) / totalExp) / 10),
      }));
    }
    const recent = Array.isArray(report?.recentRecords) ? report.recentRecords.filter(r => r && r.direction !== 'INCOME' && Number(r.amountCents || 0) > 0) : [];
    if (recent.length) {
      const grouped = new Map();
      for (const r of recent) {
        const key = String(r.merchant || '').trim() || String(r.category || '').trim() || '日常消费';
        const cur = grouped.get(key) || { name: key, category: String(r.category || ''), count: 0, amountCents: 0 };
        cur.count += 1;
        cur.amountCents += Number(r.amountCents || 0);
        grouped.set(key, cur);
      }
      return [...grouped.values()]
        .sort((a, b) => b.count - a.count || b.amountCents - a.amountCents)
        .slice(0, 5)
        .map(m => ({
          ...m,
          sharePct: Math.round((m.amountCents * 1000) / totalExp) / 10,
        }));
    }
    const cats = Array.isArray(report?.topCategories) ? report.topCategories : [];
    return cats.slice(0, 5).map(c => ({
      name: String(c.name || '消费分类'),
      category: '',
      count: Math.max(1, Number(c.count || 1)),
      amountCents: Number(c.amountCents || 0),
      sharePct: Number(c.sharePct || 0),
    }));
  }

  /* ==================== BOOK STYLE 1: Creamy Thermal Receipt ==================== */
  function drawBookReceiptPoster(ctx, book, report, state, pal) {
    const bg = ctx.createLinearGradient(0, 0, POSTER_W, POSTER_H);
    bg.addColorStop(0, pal.canvasBase);
    bg.addColorStop(0.55, '#FFF3EC');
    bg.addColorStop(1, '#FFE6DF');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, POSTER_W, POSTER_H);

    const gTL = ctx.createRadialGradient(180, 160, 20, 180, 160, 480);
    gTL.addColorStop(0, 'rgba(255, 243, 222, 0.86)');
    gTL.addColorStop(1, 'rgba(255, 243, 222, 0)');
    ctx.fillStyle = gTL;
    ctx.fillRect(0, 0, 680, 680);

    const gBR = ctx.createRadialGradient(900, 1260, 20, 900, 1260, 480);
    gBR.addColorStop(0, 'rgba(255, 198, 182, 0.42)');
    gBR.addColorStop(1, 'rgba(255, 198, 182, 0)');
    ctx.fillStyle = gBR;
    ctx.fillRect(420, 780, 660, 660);

    ctx.fillStyle = 'rgba(234, 94, 68, 0.08)';
    for (let gx = 32; gx < POSTER_W; gx += 42) {
      for (let gy = 32; gy < POSTER_H; gy += 42) {
        if (gx > 76 && gx < POSTER_W - 76 && gy > 64 && gy < POSTER_H - 96) continue;
        ctx.beginPath();
        ctx.arc(gx, gy, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    drawSparkle(ctx, 56, 220, 14, 'rgba(255, 255, 255, 0.92)');
    drawSparkle(ctx, POSTER_W - 52, 340, 18, 'rgba(255, 255, 255, 0.92)');
    drawSparkle(ctx, 52, 1140, 12, 'rgba(250, 122, 92, 0.34)');

    const rx = 86;
    const ry = 74;
    const rw = POSTER_W - 172;
    const rh = 1254;
    const tearY = 1032;

    ctx.save();
    drawThermalReceiptPath(ctx, rx, ry, rw, rh, 38, 10, tearY, 20);
    ctx.shadowColor = 'rgba(138, 78, 58, 0.17)';
    ctx.shadowBlur = 42;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 16;
    const paperGrad = ctx.createLinearGradient(rx, ry, rx, ry + rh);
    paperGrad.addColorStop(0, pal.surface);
    paperGrad.addColorStop(0.75, pal.surfaceSoft);
    paperGrad.addColorStop(1, '#FFF9F5');
    ctx.fillStyle = paperGrad;
    ctx.fill();
    ctx.restore();

    ctx.save();
    drawThermalReceiptPath(ctx, rx, ry, rw, rh, 38, 10, tearY, 20);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(234, 94, 68, 0.10)';
    ctx.stroke();
    ctx.restore();

    // Receipt top bar
    const shortUid = String(book.uid || '7701').replace(/^book[-_]?/i, '').replace(/[^A-Za-z0-9]/g, '').slice(-6).toUpperCase() || '7701';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = `700 19px ${FONT_SANS}`;
    ctx.fillStyle = pal.muted;
    ctx.fillText(`RECEIPT NO. 77-${shortUid}`, 136, 124);

    const safeText = state.hideAmounts ? '已隐藏绝对金额 · 仅晒占比与店名' : '个人留档 · 含真实支出金额';
    ctx.font = `700 18.5px ${FONT_SANS}`;
    const safeW = ctx.measureText(safeText).width + 58;
    const safeX = POSTER_W - 136 - safeW;
    fillRoundRect(
      ctx, safeX, 104, safeW, 38, 19,
      state.hideAmounts ? pal.mintBg : pal.accentSoft,
      state.hideAmounts ? '#A6E1C6' : 'rgba(250, 118, 92, 0.34)',
      1.2
    );
    drawLockVector(ctx, safeX + 24, 123, 16, state.hideAmounts ? pal.mintInk : pal.accentStrong);
    ctx.fillStyle = state.hideAmounts ? pal.mintInk : pal.accentStrong;
    ctx.textAlign = 'left';
    ctx.fillText(safeText, safeX + 40, 124);

    // Die-cut book icon sticker
    const iconMeta = BOOK_ICON_ART[book.icon] || BOOK_ICON_ART.daily;
    const stickerImg = preloadIcon(iconMeta.file);
    ctx.save();
    ctx.translate(186, 224);
    ctx.rotate(-0.10);
    ctx.save();
    ctx.shadowColor = 'rgba(138, 86, 66, 0.16)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 6;
    ctx.beginPath();
    ctx.arc(0, 0, 52, 0, Math.PI * 2);
    ctx.fillStyle = pal.surface;
    ctx.fill();
    ctx.restore();
    if (stickerImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, 45, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(stickerImg, -45, -45, 90, 90);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, 45, 0, Math.PI * 2);
      ctx.fillStyle = pal.skyBg;
      ctx.fill();
    }
    fillRoundRect(ctx, -46, 32, 92, 26, 13, pal.accent || '#FA6552');
    ctx.textAlign = 'center';
    ctx.font = `800 15px ${FONT_SANS}`;
    ctx.fillStyle = pal.surface;
    ctx.fillText(iconMeta.label, 0, 46);
    ctx.restore();

    // Date & peer header
    const paxSuffix = state.pax > 1 ? ` · ${state.pax} 人同行` : '';
    const dateStr = `${formatBookDateRange(report.firstOccurredAt, report.lastOccurredAt, report.spanDays)}${paxSuffix}`;
    ctx.font = `700 19.5px ${FONT_SANS}`;
    const dateW = Math.min(682, ctx.measureText(dateStr).width + 34);
    fillRoundRect(ctx, 262, 166, dateW, 34, 17, pal.accentSoft, 'rgba(250, 118, 92, 0.28)', 1.2);
    ctx.textAlign = 'left';
    ctx.fillStyle = pal.accentStrong;
    ctx.fillText(truncateCanvasText(ctx, dateStr, 648), 279, 184);

    const bookTitle = `${book.name || '专项账本'} · 结单`;
    let titleFontSize = 44;
    ctx.font = `900 ${titleFontSize}px ${FONT_SANS}`;
    if (ctx.measureText(bookTitle).width > 682) {
      titleFontSize = 36;
      ctx.font = `900 ${titleFontSize}px ${FONT_SANS}`;
    }
    ctx.fillStyle = pal.ink;
    ctx.fillText(truncateCanvasText(ctx, bookTitle, 682), 262, 236);

    const expCount = Number(report.expenseCount || 0);
    const incCount = Number(report.incomeCount || 0);
    const subCopy = `专款专用 · 共 ${expCount} 笔支出${incCount > 0 ? ` · ${incCount} 笔收入` : ''}已归档结单`;
    ctx.font = `500 21px ${FONT_SANS}`;
    ctx.fillStyle = pal.muted;
    ctx.fillText(truncateCanvasText(ctx, subCopy, 682), 262, 278);

    // Double thermal dashed divider
    ctx.save();
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = 'rgba(94, 83, 77, 0.24)';
    ctx.lineWidth = 1.6;
    [312, 320].forEach(yy => {
      ctx.beginPath();
      ctx.moveTo(136, yy);
      ctx.lineTo(POSTER_W - 136, yy);
      ctx.stroke();
    });
    ctx.restore();

    // Anchor 1: Compact Category Composition Bar
    const mix = buildBookCategoryMix(report, pal);
    ctx.textAlign = 'left';
    ctx.font = `800 20px ${FONT_SANS}`;
    ctx.fillStyle = pal.muted;
    ctx.fillText('CATEGORY MIX · 消费分类构成', 136, 358);

    ctx.textAlign = 'right';
    ctx.font = `600 19px ${FONT_SANS}`;
    ctx.fillStyle = pal.faint;
    ctx.fillText(`${mix.length} 大核心去向 · 占比 100%`, POSTER_W - 136, 358);

    const barX = 136;
    const barY = 386;
    const barW = POSTER_W - 272;
    const barGap = mix.length > 1 ? 6 : 0;
    const usableW = barW - barGap * (mix.length - 1);
    let cxCursor = barX;
    mix.forEach((cat, idx) => {
      const pct = Math.max(2, Number(cat.sharePct || 0));
      const segW = idx === mix.length - 1
        ? Math.max(8, barX + barW - cxCursor)
        : Math.max(12, Math.round((usableW * pct) / 100));
      fillRoundRect(ctx, cxCursor, barY, segW, 22, 11, cat.color);
      cxCursor += segW + barGap;
    });

    // Balanced edge-to-edge legend
    const legItems = mix.map(cat => {
      const shortName = truncateCanvasText({ measureText: t => ({ width: t.length * 20 }) }, cat.name, 96);
      ctx.font = `700 20px ${FONT_SANS}`;
      const displayName = truncateCanvasText(ctx, shortName, 92);
      const nw = ctx.measureText(displayName).width;
      const pctLabel = `${Math.round(cat.sharePct)}%`;
      ctx.font = `800 20px ${FONT_SANS}`;
      const pw = ctx.measureText(pctLabel).width;
      return { ...cat, displayName, pctLabel, nw, totalW: 20 + nw + 7 + pw };
    });
    const legTotalW = legItems.reduce((s, it) => s + it.totalW, 0);
    const legGap = legItems.length > 1 ? Math.max(14, (barW - legTotalW) / (legItems.length - 1)) : 0;
    let legX = barX;
    legItems.forEach(item => {
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.arc(legX + 6.5, 438, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.textAlign = 'left';
      ctx.font = `700 20px ${FONT_SANS}`;
      ctx.fillStyle = pal.ink;
      ctx.fillText(item.displayName, legX + 20, 438);
      ctx.font = `800 20px ${FONT_SANS}`;
      ctx.fillStyle = pal.ink2;
      ctx.fillText(item.pctLabel, legX + 20 + item.nw + 7, 438);
      legX += item.totalW + legGap;
    });

    ctx.save();
    ctx.setLineDash([5, 6]);
    ctx.strokeStyle = 'rgba(94, 83, 77, 0.20)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(136, 474);
    ctx.lineTo(POSTER_W - 136, 474);
    ctx.stroke();
    ctx.restore();

    // Anchor 2: Top 5 Stores / Highlights
    const stores = buildTopStores(report);
    const rankStyles = [
      { bg: pal.peachBg, ink: pal.peachInk },
      { bg: pal.butterBg, ink: pal.butterInk },
      { bg: pal.mintBg, ink: pal.mintInk },
      { bg: pal.skyBg, ink: pal.skyInk },
      { bg: pal.lavenderBg, ink: pal.lavenderInk },
    ];

    ctx.textAlign = 'left';
    ctx.font = `800 22px ${FONT_SANS}`;
    ctx.fillStyle = pal.ink;
    ctx.fillText('TOP 5 FAVORITES · 打卡最多与重点去向', 136, 514);

    ctx.textAlign = 'right';
    ctx.font = `700 19px ${FONT_SANS}`;
    ctx.fillStyle = pal.muted;
    ctx.fillText(state.hideAmounts ? '频次 · 支出占比' : '频次 · 实付金额', POSTER_W - 136, 514);

    stores.forEach((st, idx) => {
      const ryRow = 582 + idx * 86;
      const rs = rankStyles[idx % rankStyles.length];
      fillRoundRect(ctx, 136, ryRow - 20, 40, 40, 20, rs.bg);
      ctx.textAlign = 'center';
      ctx.font = `800 19px ${FONT_SANS}`;
      ctx.fillStyle = rs.ink;
      ctx.fillText(`0${idx + 1}`, 156, ryRow + 1);

      const rightText = state.hideAmounts ? `${Number(st.sharePct || 0).toFixed(1)}%` : `¥${fmtMoney(st.amountCents)}`;
      ctx.textAlign = 'right';
      ctx.font = `800 27px ${FONT_SANS}`;
      ctx.fillStyle = idx === 0 ? pal.accent : pal.ink;
      ctx.fillText(rightText, POSTER_W - 136, ryRow + 1);
      const rightW = ctx.measureText(rightText).width;

      const tagLabel = st.category && st.category !== st.name
        ? `×${st.count}次 · ${st.category.slice(0, 4)}`
        : `×${st.count}次`;
      ctx.font = `700 18px ${FONT_SANS}`;
      const tagW = ctx.measureText(tagLabel).width + 22;

      const maxNameW = Math.max(180, POSTER_W - 136 - rightW - 44 - tagW - 192 - 14);
      ctx.textAlign = 'left';
      ctx.font = `700 26px ${FONT_SANS}`;
      const dispName = truncateCanvasText(ctx, st.name, Math.min(360, maxNameW));
      ctx.fillStyle = pal.ink;
      ctx.fillText(dispName, 192, ryRow + 1);
      const nameW = ctx.measureText(dispName).width;

      const tagX = 192 + nameW + 14;
      fillRoundRect(ctx, tagX, ryRow - 15, tagW, 30, 15, pal.well);
      ctx.textAlign = 'center';
      ctx.font = `700 18px ${FONT_SANS}`;
      ctx.fillStyle = pal.ink2;
      ctx.fillText(tagLabel, tagX + tagW / 2, ryRow + 1);

      const dotStart = Math.ceil((tagX + tagW + 16) / 13) * 13;
      const dotEnd = POSTER_W - 136 - rightW - 18;
      if (dotEnd - dotStart > 22) {
        ctx.fillStyle = 'rgba(140, 128, 121, 0.36)';
        for (let dx = dotStart; dx < dotEnd; dx += 13) {
          ctx.beginPath();
          ctx.arc(dx, ryRow + 2, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    });

    // Tear-off perforation
    drawScissorsVector(ctx, 146, tearY, pal.muted);
    ctx.save();
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = 'rgba(94, 83, 77, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(172, tearY);
    ctx.lineTo(POSTER_W - 136, tearY);
    ctx.stroke();
    ctx.restore();

    // Bottom Summary Stub
    const expCents = Number(report.expenseCents || 0);
    const totalBudget = book.totalBudgetCents != null && Number(book.totalBudgetCents) > 0 ? Number(book.totalBudgetCents) : null;
    const usedPct = totalBudget ? Number(report.budgetUsedPct ?? Math.round((expCents * 1000) / totalBudget) / 10) : null;
    const over = usedPct !== null && usedPct > 100;
    const perCapitaCents = Math.round(expCents / Math.max(1, state.pax));

    ctx.textAlign = 'left';
    ctx.font = `800 20px ${FONT_SANS}`;
    ctx.fillStyle = pal.muted;
    ctx.fillText('PER-CAPITA & BUDGET · 人均节奏与预算执行率', 136, 1076);

    let heroMain = '';
    let pillLabel = '';
    let pillGood = true;
    let stubSub = '';

    if (state.hideAmounts) {
      if (usedPct !== null) {
        heroMain = `${usedPct.toFixed(1)}%`;
        const diffPct = Math.abs(100 - usedPct).toFixed(1);
        pillLabel = over ? `超支 ${diffPct}%` : `省下 ${diffPct}% 预算`;
        pillGood = !over;
      } else {
        heroMain = `${expCount} 笔`;
        pillLabel = '圆满归档';
        pillGood = true;
      }
      stubSub = state.pax > 1
        ? `${state.pax} 人同行 AA 档 · 敏感总额已隐藏`
        : `历时 ${Math.max(1, Number(report.spanDays || 1))} 天 · 敏感总额已隐藏`;
    } else if (state.pax > 1) {
      heroMain = `¥${fmtCompact(perCapitaCents)}`;
      pillLabel = usedPct !== null ? `人均 · 预算 ${usedPct.toFixed(1)}%` : `${state.pax} 人 AA 人均`;
      pillGood = !over;
      stubSub = totalBudget
        ? `总实付 ¥${fmtMoney(expCents)} / 总预算 ¥${fmtMoney(totalBudget)}`
        : `总实付 ¥${fmtMoney(expCents)} · 共 ${expCount} 笔支出`;
    } else {
      heroMain = usedPct !== null ? `${usedPct.toFixed(1)}%` : `¥${fmtMoney(expCents)}`;
      if (totalBudget) {
        const diffCents = Math.abs(totalBudget - expCents);
        pillLabel = over ? `超支 ¥${fmtCompact(diffCents)}` : `结余 ¥${fmtCompact(diffCents)}`;
        pillGood = !over;
        stubSub = `总实付 ¥${fmtMoney(expCents)} / 总预算 ¥${fmtMoney(totalBudget)}`;
      } else {
        pillLabel = `共 ${expCount} 笔`;
        pillGood = true;
        stubSub = `历时 ${Math.max(1, Number(report.spanDays || 1))} 天 · 专项累计实付`;
      }
    }

    let heroSize = 80;
    ctx.font = `900 ${heroSize}px ${FONT_SANS}`;
    while (heroSize > 52 && ctx.measureText(heroMain).width > 340) {
      heroSize -= 6;
      ctx.font = `900 ${heroSize}px ${FONT_SANS}`;
    }
    ctx.fillStyle = over ? pal.accentStrong : pal.accent;
    ctx.fillText(heroMain, 136, 1146);
    const heroW = ctx.measureText(heroMain).width;

    ctx.font = `700 19.5px ${FONT_SANS}`;
    const maxPillW = Math.max(120, 710 - (136 + heroW + 16));
    const dispPill = truncateCanvasText(ctx, pillLabel, maxPillW - 28);
    const badgeW = ctx.measureText(dispPill).width + 28;
    fillRoundRect(
      ctx, 136 + heroW + 16, 1127, badgeW, 38, 19,
      pillGood ? pal.mintBg : pal.peachBg,
      pillGood ? '#A6E1C6' : 'rgba(235, 138, 120, 0.45)',
      1.2
    );
    ctx.textAlign = 'center';
    ctx.fillStyle = pillGood ? pal.mintInk : pal.peachInk;
    ctx.fillText(dispPill, 136 + heroW + 16 + badgeW / 2, 1147);

    ctx.textAlign = 'left';
    ctx.font = `600 22px ${FONT_SANS}`;
    ctx.fillStyle = pal.ink2;
    ctx.fillText(truncateCanvasText(ctx, stubSub, 560), 136, 1204);

    drawDeterministicBarcode(ctx, 138, 1232, 580, 42, book.uid || book.name, '#2E2420');
    ctx.textAlign = 'left';
    ctx.font = `600 16.5px ${FONT_SANS}`;
    ctx.fillStyle = pal.muted;
    ctx.fillText(`* 77-BOOK-${shortUid}-${fmtDotDate(report.lastOccurredAt || Date.now()).replace(/\./g, '')} *`, 138, 1290);

    drawCircularStamp(
      ctx, 824, 1172, 84, -0.22,
      '77记账 · 专项审计',
      over ? '超支归档' : '圆满结单',
      over ? 'OVER BUDGET' : 'BUDGET PASSED',
      pal
    );

    drawBrandFooter(ctx, 1388, '77记账 · 把每一次出发都温柔存档', pal);
  }

  /* ==================== BOOK STYLE 2: Postcard Summary ==================== */
  function drawBookPostcardPoster(ctx, book, report, state, pal) {
    const bg = ctx.createLinearGradient(0, 0, POSTER_W, POSTER_H);
    bg.addColorStop(0, pal.canvasBase);
    bg.addColorStop(0.5, '#F4FAFF');
    bg.addColorStop(1, '#FFF1EC');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, POSTER_W, POSTER_H);

    fillRoundRect(ctx, 72, 82, POSTER_W - 144, 1236, 40, pal.surface, 'rgba(50, 35, 28, 0.06)', 1.5);

    const iconMeta = BOOK_ICON_ART[book.icon] || BOOK_ICON_ART.daily;
    const stickerImg = preloadIcon(iconMeta.file);

    // Top Hero Card inside Postcard
    const heroGrad = ctx.createLinearGradient(112, 122, POSTER_W - 112, 470);
    heroGrad.addColorStop(0, '#EDF6FF');
    heroGrad.addColorStop(0.55, '#FFF8F2');
    heroGrad.addColorStop(1, '#FFECE6');
    fillRoundRect(ctx, 112, 122, POSTER_W - 224, 348, 30, heroGrad, 'rgba(114, 169, 232, 0.22)', 1.5);

    // Postage Stamp top-right
    fillRoundRect(ctx, POSTER_W - 266, 152, 120, 136, 16, pal.surface, 'rgba(234, 94, 68, 0.34)', 2);
    if (stickerImg) {
      ctx.drawImage(stickerImg, POSTER_W - 244, 168, 76, 76);
    } else {
      ctx.beginPath();
      ctx.arc(POSTER_W - 206, 206, 34, 0, Math.PI * 2);
      ctx.fillStyle = pal.peachBg;
      ctx.fill();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 15px ${FONT_SANS}`;
    ctx.fillStyle = pal.accent;
    ctx.fillText('77 POST', POSTER_W - 206, 266);

    ctx.textAlign = 'left';
    ctx.font = `700 20px ${FONT_SANS}`;
    ctx.fillStyle = pal.skyInk;
    ctx.fillText(`${iconMeta.label} · 纪念明信片`, 152, 174);

    ctx.font = `900 46px ${FONT_SANS}`;
    ctx.fillStyle = pal.ink;
    ctx.fillText(truncateCanvasText(ctx, book.name || '专项账本', 560), 152, 240);

    const paxSuffix = state.pax > 1 ? ` · ${state.pax} 人同行` : '';
    ctx.font = `600 22px ${FONT_SANS}`;
    ctx.fillStyle = pal.ink2;
    ctx.fillText(truncateCanvasText(ctx, `${formatBookDateRange(report.firstOccurredAt, report.lastOccurredAt, report.spanDays)}${paxSuffix}`, 560), 152, 294);

    const safeTag = state.hideAmounts ? '已隐藏敏感金额 · 安心晒单' : '个人完整账单留档';
    ctx.font = `700 19px ${FONT_SANS}`;
    const stW = ctx.measureText(safeTag).width + 44;
    fillRoundRect(ctx, 152, 356, stW, 40, 20, state.hideAmounts ? pal.mintBg : pal.accentSoft);
    ctx.fillStyle = state.hideAmounts ? pal.mintInk : pal.accentStrong;
    ctx.textAlign = 'center';
    ctx.fillText(safeTag, 152 + stW / 2, 377);

    // 3 Stat Pills
    const expCents = Number(report.expenseCents || 0);
    const totalBudget = book.totalBudgetCents != null && Number(book.totalBudgetCents) > 0 ? Number(book.totalBudgetCents) : null;
    const usedPct = totalBudget ? Number(report.budgetUsedPct ?? Math.round((expCents * 1000) / totalBudget) / 10) : null;
    const perCapitaCents = Math.round(expCents / Math.max(1, state.pax));

    const kpis = [
      {
        label: state.hideAmounts ? (usedPct !== null ? '预算执行' : '消费笔数') : (state.pax > 1 ? `人均(${state.pax}人)` : '累计支出'),
        val: state.hideAmounts
          ? (usedPct !== null ? `${usedPct.toFixed(1)}%` : `${report.expenseCount || 0} 笔`)
          : (state.pax > 1 ? `¥${fmtCompact(perCapitaCents)}` : `¥${fmtCompact(expCents)}`),
        accent: true,
      },
      { label: '跨度时长', val: `${Math.max(1, Number(report.spanDays || 1))} 天`, accent: false },
      {
        label: state.pax > 1 ? '同行人数' : '记录笔数',
        val: state.pax > 1 ? `${state.pax} 人` : `${report.expenseCount || 0} 笔`,
        accent: false,
      },
    ];
    const boxW = (POSTER_W - 224 - 32) / 3;
    kpis.forEach((k, idx) => {
      const bx = 112 + idx * (boxW + 16);
      fillRoundRect(ctx, bx, 502, boxW, 134, 24, pal.wellSoft, 'rgba(50, 35, 28, 0.06)', 1);
      ctx.textAlign = 'left';
      ctx.font = `600 20px ${FONT_SANS}`;
      ctx.fillStyle = pal.muted;
      ctx.fillText(k.label, bx + 26, 544);
      ctx.font = `900 38px ${FONT_SANS}`;
      ctx.fillStyle = k.accent ? pal.accent : pal.ink;
      ctx.fillText(truncateCanvasText(ctx, k.val, boxW - 52), bx + 26, 598);
    });

    // Top 4 Categories Progress Bars
    const mix = buildBookCategoryMix(report, pal);
    ctx.textAlign = 'left';
    ctx.font = `800 24px ${FONT_SANS}`;
    ctx.fillStyle = pal.ink;
    ctx.fillText('支出构成概览', 118, 688);

    mix.forEach((cat, idx) => {
      const cy = 744 + idx * 70;
      ctx.textAlign = 'left';
      ctx.font = `700 24px ${FONT_SANS}`;
      ctx.fillStyle = pal.ink;
      ctx.fillText(truncateCanvasText(ctx, cat.name, 260), 118, cy);

      ctx.textAlign = 'right';
      ctx.font = `700 23px ${FONT_SANS}`;
      ctx.fillStyle = pal.ink2;
      const valTxt = state.hideAmounts ? `${Number(cat.sharePct || 0).toFixed(1)}%` : `¥${fmtMoney(cat.amountCents)} · ${Number(cat.sharePct || 0).toFixed(1)}%`;
      ctx.fillText(valTxt, POSTER_W - 118, cy);

      fillRoundRect(ctx, 118, cy + 20, POSTER_W - 236, 14, 7, pal.track);
      const fillW = Math.max(18, Math.min(POSTER_W - 236, ((POSTER_W - 236) * Number(cat.sharePct || 0)) / 100));
      fillRoundRect(ctx, 118, cy + 20, fillW, 14, 7, cat.color);
    });

    // Postcard bottom stamp strip
    ctx.save();
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = 'rgba(94, 83, 77, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(118, 1044);
    ctx.lineTo(POSTER_W - 118, 1044);
    ctx.stroke();
    ctx.restore();

    const stores = buildTopStores(report).slice(0, 3);
    ctx.textAlign = 'left';
    ctx.font = `800 21px ${FONT_SANS}`;
    ctx.fillStyle = pal.muted;
    ctx.fillText('最值得 / 常去 TOP 3', 118, 1094);
    stores.forEach((st, idx) => {
      const sy = 1146 + idx * 46;
      ctx.font = `700 23px ${FONT_SANS}`;
      ctx.fillStyle = pal.ink;
      ctx.fillText(`0${idx + 1} · ${truncateCanvasText(ctx, st.name, 430)}（${st.count}次）`, 118, sy);
    });

    const over = usedPct !== null && usedPct > 100;
    drawCircularStamp(
      ctx, 834, 1178, 82, -0.18,
      '77记账 · 专项审计',
      over ? '超支归档' : '圆满结单',
      over ? 'OVER BUDGET' : 'BUDGET PASSED',
      pal
    );

    drawBrandFooter(ctx, 1384, '77记账 · 把每一次出发都温柔存档', pal);
  }

  /* ==================== 3D Soft-Clay Equipment Art ==================== */
  function drawMortarboardCap3D(ctx, cx, cy, rotRad) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotRad);

    ctx.beginPath();
    ctx.moveTo(-34, 4);
    ctx.lineTo(-34, 20);
    ctx.quadraticCurveTo(0, 31, 34, 20);
    ctx.lineTo(34, 4);
    ctx.closePath();
    ctx.fillStyle = '#4A3E3A';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#332A27';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, -23);
    ctx.lineTo(56, 0);
    ctx.lineTo(0, 21);
    ctx.lineTo(-56, 0);
    ctx.closePath();
    const capTopGrad = ctx.createLinearGradient(-40, -20, 40, 20);
    capTopGrad.addColorStop(0, '#5E504B');
    capTopGrad.addColorStop(1, '#3D322E');
    ctx.fillStyle = capTopGrad;
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#332A27';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, -1);
    ctx.quadraticCurveTo(33, 2, 41, 23);
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#F5B236';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, -1, 5.2, 0, Math.PI * 2);
    ctx.fillStyle = '#FFDA7B';
    ctx.fill();
    fillRoundRect(ctx, 34, 21, 13, 20, 6.5, '#F5B236', '#B87A14', 2);
    ctx.restore();
  }

  function drawGearHeroArtwork(ctx, cx, cy, item, badgeText, pal) {
    const showCap = Boolean(item.isPaidOffTarget || Number(item.recoupSurplusCents || 0) > 0 || item.status === 'RETIRED');
    const gearArt = GEAR_ICON_ART[item.icon] || GEAR_ICON_ART.laptop;
    const sticker = item.icon !== 'camera' ? preloadIcon(gearArt.file) : null;

    ctx.save();
    ctx.translate(cx, cy);

    // Soft pedestal shadow
    const podGrad = ctx.createRadialGradient(0, 98, 10, 0, 98, 175);
    podGrad.addColorStop(0, showCap ? 'rgba(69, 184, 137, 0.22)' : 'rgba(250, 122, 92, 0.20)');
    podGrad.addColorStop(1, 'rgba(69, 184, 137, 0)');
    ctx.fillStyle = podGrad;
    ctx.beginPath();
    ctx.ellipse(0, 98, 175, 34, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(130, 88, 72, 0.14)';
    ctx.beginPath();
    ctx.ellipse(0, 94, 124, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    if (item.icon === 'camera') {
      fillRoundRect(ctx, 72, -88, 36, 20, 10, '#FA6552', '#6A544C', 3.5);
      fillRoundRect(ctx, -46, -94, 82, 32, 14, '#FFE7DD', '#6A544C', 3.5);

      const bodyX = -134;
      const bodyY = -72;
      const bodyW = 268;
      const bodyH = 164;

      ctx.save();
      ctx.shadowColor = 'rgba(130, 90, 74, 0.16)';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 10;
      const bodyGrad = ctx.createLinearGradient(0, bodyY, 0, bodyY + bodyH);
      bodyGrad.addColorStop(0, '#FFF2EC');
      bodyGrad.addColorStop(1, '#FFDED3');
      fillRoundRect(ctx, bodyX, bodyY, bodyW, bodyH, 38, bodyGrad);
      ctx.restore();

      ctx.save();
      fillRoundRect(ctx, bodyX, bodyY, bodyW, bodyH, 38, null);
      ctx.clip();
      const wrapGrad = ctx.createLinearGradient(0, -18, 0, bodyY + bodyH);
      wrapGrad.addColorStop(0, '#D4F5E5');
      wrapGrad.addColorStop(1, '#9DDDC0');
      ctx.fillStyle = wrapGrad;
      ctx.fillRect(bodyX, -18, bodyW, 118);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.fillRect(bodyX, bodyY, bodyW, 12);

      ctx.strokeStyle = 'rgba(106, 84, 76, 0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bodyX, -18);
      ctx.lineTo(bodyX + bodyW, -18);
      ctx.stroke();
      ctx.restore();

      fillRoundRect(ctx, bodyX, bodyY, bodyW, bodyH, 38, null, '#6A544C', 4);

      ctx.fillStyle = 'rgba(35, 120, 85, 0.25)';
      for (let gx = -108; gx <= -84; gx += 12) {
        for (let gy = 8; gy <= 56; gy += 12) {
          ctx.beginPath();
          ctx.arc(gx, gy, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      fillRoundRect(ctx, -104, -56, 36, 26, 8, '#E0EFFF', '#6A544C', 3);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.arc(-93, -47, 4, 0, Math.PI * 2);
      ctx.fill();

      fillRoundRect(ctx, 76, -54, 34, 22, 8, '#FFF0C7', '#6A544C', 3);

      const lx = 14;
      const ly = 14;
      ctx.fillStyle = 'rgba(35, 100, 74, 0.18)';
      ctx.beginPath();
      ctx.arc(lx, ly + 8, 66, 0, Math.PI * 2);
      ctx.fill();

      const r1Grad = ctx.createLinearGradient(lx - 64, ly - 64, lx + 64, ly + 64);
      r1Grad.addColorStop(0, '#FFFFFF');
      r1Grad.addColorStop(1, '#F3EAE4');
      ctx.beginPath();
      ctx.arc(lx, ly, 64, 0, Math.PI * 2);
      ctx.fillStyle = r1Grad;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#6A544C';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(lx, ly, 49, 0, Math.PI * 2);
      ctx.fillStyle = '#E8E0DB';
      ctx.fill();
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = '#6A544C';
      ctx.stroke();

      const glassGrad = ctx.createLinearGradient(lx - 34, ly - 34, lx + 34, ly + 34);
      glassGrad.addColorStop(0, '#4E82B5');
      glassGrad.addColorStop(0.55, '#2F557D');
      glassGrad.addColorStop(1, '#1E3652');
      ctx.beginPath();
      ctx.arc(lx, ly, 36, 0, Math.PI * 2);
      ctx.fillStyle = glassGrad;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#6A544C';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(lx, ly, 17, 0, Math.PI * 2);
      ctx.fillStyle = '#182A3E';
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.beginPath();
      ctx.ellipse(lx - 13, ly - 14, 9.5, 5.2, -0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(lx + 15, ly + 13, 3.6, 0, Math.PI * 2);
      ctx.fill();

      if (showCap) {
        drawMortarboardCap3D(ctx, -78, -94, -0.22);
      }
    } else {
      // Soft-Clay Marshmallow Medallion + Real Sticker + Optional 3D Graduation Cap
      ctx.save();
      ctx.shadowColor = 'rgba(130, 90, 74, 0.16)';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 10;
      ctx.beginPath();
      ctx.arc(0, 0, 96, 0, Math.PI * 2);
      ctx.fillStyle = pal.surface;
      ctx.fill();
      ctx.restore();

      ctx.beginPath();
      ctx.arc(0, 0, 96, 0, Math.PI * 2);
      ctx.lineWidth = 4;
      ctx.strokeStyle = showCap ? '#88D4B2' : 'rgba(250, 122, 92, 0.45)';
      ctx.stroke();

      if (sticker) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, 82, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(sticker, -82, -82, 164, 164);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, 82, 0, Math.PI * 2);
        ctx.fillStyle = pal.mintBg;
        ctx.fill();
      }

      if (showCap) {
        drawMortarboardCap3D(ctx, -64, -78, -0.24);
      }
    }

    if (badgeText) {
      ctx.save();
      ctx.translate(178, -88);
      ctx.rotate(0.08);
      ctx.font = `800 17px ${FONT_SANS}`;
      const bw = Math.max(92, ctx.measureText(badgeText).width + 32);
      fillRoundRect(
        ctx, -bw / 2, -18, bw, 36, 18,
        showCap ? pal.mintBg : pal.accentSoft,
        showCap ? '#76CCA4' : 'rgba(250, 118, 92, 0.36)',
        1.6
      );
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = showCap ? pal.mintInk : pal.accentStrong;
      ctx.fillText(badgeText, 0, 1);
      ctx.restore();
    }

    drawSparkle(ctx, -188, -40, 15, '#F5B236');
    drawSparkle(ctx, 194, 30, 13, '#FA7A5C');
    drawSparkle(ctx, -168, 56, 10, '#45B889');
    ctx.restore();
  }

  function deriveGearCopy(item, hideAmounts) {
    const isRetired = item.status === 'RETIRED';
    const byUse = item.mode === 'PER_USE';
    const surplus = Number(item.recoupSurplusCents || 0);
    const resale = Number(item.resaleCents || 0);
    const useCount = Number(item.useCount || 0);
    const days = Math.max(1, Number(item.holdingDays || 1));
    const pct = item.targetProgressPct != null ? Number(item.targetProgressPct) : null;
    const unitWaiting = byUse && useCount === 0 && Number(item.netCostCents || 0) > 0;
    const paidOff = Boolean(item.isPaidOffTarget || surplus > 0);
    const gearArt = GEAR_ICON_ART[item.icon] || GEAR_ICON_ART.laptop;

    let heroNum = '';
    let heroSuffix = '';
    let stageBadge = '';
    let ribbonText = '';
    let quoteText = '';

    if (surplus > 0) {
      heroNum = hideAmounts ? '¥0.00' : `+${fmtCompactYuan(surplus)}`;
      heroSuffix = hideAmounts ? ' / 天 · 净赚毕业！' : ' 净赚 · 已毕业！';
      stageBadge = '倒赚回本';
      ribbonText = `二手转卖溢价回血 · 共服役 ${days} 天，每分热爱都值回票价！`;
      quoteText = `毕业寄语：陪伴 ${days} 天转手还溢价回血，理财天花板！`;
    } else if (unitWaiting) {
      heroNum = `${days} 天`;
      heroSuffix = ' · 待首秀打卡';
      stageBadge = '按次待打卡';
      ribbonText = item.targetUnitCents
        ? `目标单次线 ≤ ${fmtYuan(item.targetUnitCents)}/次 · 打卡一次立即摊薄`
        : '记下每次使用打卡，亲眼见证单次成本变薄';
      quoteText = '服役寄语：好装备不能吃灰，点亮第一次使用打卡！';
    } else if (paidOff) {
      heroNum = fmtYuan(item.primaryUnitCostCents);
      heroSuffix = ` ${String(item.unitSuffix || '/天').replace('/', '/ ')} · 已光荣回本！`;
      stageBadge = pct != null ? `回本 ${pct}%` : '已回本';
      ribbonText = item.targetUnitCents != null
        ? `超越目标线 ${fmtYuan(item.targetUnitCents)}${item.unitSuffix || '/天'}${pct != null ? `（达成率 ${pct}%）` : ''} · 之后每天都是白赚！`
        : `已陪伴 ${days} 天 · 光荣达成目标成本线！`;
      if (byUse) {
        quoteText = `毕业寄语：累计打卡 ${useCount} 次成功回本，热爱从不吃灰！`;
      } else if (Number(item.dailyCostCents || 0) <= 250) {
        quoteText = `毕业寄语：买前肉疼三天，用满 ${days} 天比矿泉水还划算！`;
      } else {
        quoteText = `毕业寄语：买前肉疼三天，用满 ${days} 天约每天半杯美式！`;
      }
    } else if (isRetired) {
      heroNum = fmtYuan(item.primaryUnitCostCents);
      heroSuffix = ` ${String(item.unitSuffix || '/天').replace('/', '/ ')} · 圆满退役`;
      stageBadge = `服役 ${days}天`;
      ribbonText = resale > 0 && !hideAmounts
        ? `二手回血 ${fmtCompactYuan(resale)} · 最终净花费 ${fmtCompactYuan(item.netCostCents)}`
        : `圆满退役归档 · 一共陪伴走过 ${days} 天日常时光`;
      quoteText = `退役寄语：谢谢陪伴 ${days} 天，体面告别交接下一程！`;
    } else {
      heroNum = fmtYuan(item.primaryUnitCostCents);
      heroSuffix = ` ${String(item.unitSuffix || '/天').replace('/', '/ ')} · 摊薄中`;
      stageBadge = pct != null ? `进度 ${pct}%` : `第 ${days}天`;
      ribbonText = item.targetUnitCents != null && pct != null
        ? `目标 ≤ ${fmtYuan(item.targetUnitCents)}${item.unitSuffix || '/天'}（已完成 ${pct}%）· 继续陪伴更划算`
        : `当前日均 ${fmtYuan(item.dailyCostCents)}/天 · 时间是最好的摊薄器`;
      quoteText = `服役寄语：再多陪我走一段路，成本还会继续往下降！`;
    }

    const col2Label = isRetired && resale > 0 ? '二手回血 & 原价' : '出勤打卡 & 原价';
    const col2Big = isRetired && resale > 0
      ? (hideAmounts ? '已回血归档' : fmtCompactYuan(resale))
      : `累计 ${useCount} 次`;
    const col2Sub = hideAmounts
      ? '购入原价 ¥ ****（已隐去）'
      : `购入实付 ${fmtCompactYuan(item.purchaseCents)}`;

    const stampCenter = surplus > 0 || paidOff ? '光荣回本' : isRetired ? '圆满退役' : '长期主义';
    const stampBottom = surplus > 0 || paidOff ? '准予毕业 · 认证' : isRetired ? '光荣退役 · 归档' : '服役打卡 · 认证';

    return {
      isRetired,
      byUse,
      surplus,
      resale,
      useCount,
      days,
      pct,
      paidOff,
      gearArt,
      heroNum,
      heroSuffix,
      stageBadge,
      ribbonText,
      quoteText,
      col2Label,
      col2Big,
      col2Sub,
      stampCenter,
      stampBottom,
    };
  }

  /* ==================== GEAR STYLE 1: Payback Diploma ==================== */
  function drawGearDiplomaPoster(ctx, item, state, pal) {
    const info = deriveGearCopy(item, state.hideAmounts);
    const isMintTone = info.paidOff;

    const bg = ctx.createLinearGradient(0, 0, POSTER_W, POSTER_H);
    bg.addColorStop(0, pal.canvasBase);
    bg.addColorStop(0.48, isMintTone ? '#F2FBF6' : '#FFF6F0');
    bg.addColorStop(1, pal.accentSoft);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, POSTER_W, POSTER_H);

    const gTL = ctx.createRadialGradient(180, 210, 20, 180, 210, 480);
    gTL.addColorStop(0, isMintTone ? 'rgba(186, 238, 214, 0.50)' : 'rgba(255, 224, 214, 0.55)');
    gTL.addColorStop(1, 'rgba(186, 238, 214, 0)');
    ctx.fillStyle = gTL;
    ctx.fillRect(0, 0, 720, 720);

    const gTR = ctx.createRadialGradient(920, 220, 20, 920, 220, 460);
    gTR.addColorStop(0, 'rgba(255, 208, 194, 0.44)');
    gTR.addColorStop(1, 'rgba(255, 208, 194, 0)');
    ctx.fillStyle = gTR;
    ctx.fillRect(420, 0, 660, 720);

    drawSparkle(ctx, 48, 180, 14, 'rgba(69, 184, 137, 0.35)');
    drawSparkle(ctx, POSTER_W - 46, 290, 16, 'rgba(250, 122, 92, 0.34)');
    drawSparkle(ctx, 48, 1140, 12, 'rgba(245, 178, 54, 0.42)');

    const tx = 76;
    const ty = 72;
    const tw = POSTER_W - 152;
    const th = 1252;
    const notchY = 956;
    const notchR = 26;

    ctx.save();
    drawTicketDiplomaPath(ctx, tx, ty, tw, th, 40, notchY, notchR);
    ctx.shadowColor = 'rgba(72, 110, 92, 0.16)';
    ctx.shadowBlur = 44;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 16;
    ctx.fillStyle = pal.surface;
    ctx.fill();
    ctx.restore();

    ctx.save();
    drawTicketDiplomaPath(ctx, tx, ty, tw, th, 40, notchY, notchR);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = isMintTone ? 'rgba(69, 184, 137, 0.22)' : 'rgba(234, 94, 68, 0.18)';
    ctx.stroke();
    ctx.restore();

    drawOrnamentalCornerFrame(ctx, 108, 104, POSTER_W - 216, 822, 18, isMintTone ? 'rgba(69, 184, 137, 0.30)' : 'rgba(234, 94, 68, 0.24)', 1.8);
    drawOrnamentalCornerFrame(ctx, 108, 988, POSTER_W - 216, 304, 16, 'rgba(234, 94, 68, 0.20)', 1.5);

    ctx.textBaseline = 'middle';
    const certTag = info.paidOff
      ? '装备回本荣誉毕业证 · PAYBACK DIPLOMA'
      : info.isRetired
        ? '装备退役归档纪念证 · RETIRED ARCHIVE'
        : '装备长期陪伴里程碑 · GEAR CHRONICLE';
    ctx.font = `800 20.5px ${FONT_SANS}`;
    const ctW = ctx.measureText(certTag).width + 78;
    const ctX = POSTER_W / 2 - ctW / 2;
    fillRoundRect(
      ctx, ctX, 132, ctW, 44, 22,
      isMintTone ? pal.mintBg : pal.accentSoft,
      isMintTone ? '#88D4B2' : 'rgba(250, 118, 92, 0.34)',
      1.4
    );
    drawMortarboardMini(ctx, ctX + 28, 154, 1.05, isMintTone ? pal.mintInk : pal.accentStrong);
    ctx.textAlign = 'left';
    ctx.fillStyle = isMintTone ? pal.mintInk : pal.accentStrong;
    ctx.fillText(certTag, ctX + 48, 155);

    const shortId = String(item.uid || '').replace(/^gear[-_]?/i, '').replace(/[^A-Za-z0-9]/g, '').slice(-4).toUpperCase() || String(info.days).padStart(4, '0');
    const serialLeft = `NO. 77-GEAR-${shortId}   ·   `;
    const serialRight = state.hideAmounts
      ? '已隐去购入原价（仅晒日均与陪伴天数）'
      : `购入实付 ${fmtCompactYuan(item.purchaseCents)} · 个人留档`;
    ctx.font = `600 19.5px ${FONT_SANS}`;
    const slW = ctx.measureText(serialLeft).width;
    const srW = ctx.measureText(serialRight).width;
    const sx0 = POSTER_W / 2 - (slW + 22 + srW) / 2;
    ctx.fillStyle = pal.muted;
    ctx.textAlign = 'left';
    ctx.fillText(serialLeft, sx0, 198);
    drawLockVector(ctx, sx0 + slW + 9, 197, 15, state.hideAmounts ? pal.mintInk : pal.accentStrong);
    ctx.fillStyle = state.hideAmounts ? pal.mintInk : pal.accentStrong;
    ctx.fillText(serialRight, sx0 + slW + 22, 198);

    // Stage Card
    const stageGrad = ctx.createLinearGradient(142, 228, POSTER_W - 142, 622);
    stageGrad.addColorStop(0, isMintTone ? '#EFFAF4' : '#FFF7F1');
    stageGrad.addColorStop(0.55, '#FFF8F2');
    stageGrad.addColorStop(1, '#FFEFE9');
    fillRoundRect(ctx, 142, 228, POSTER_W - 284, 396, 32, stageGrad, isMintTone ? 'rgba(69, 184, 137, 0.18)' : 'rgba(234, 94, 68, 0.16)', 1.5);

    drawGearHeroArtwork(ctx, POSTER_W / 2, 404, item, info.stageBadge, pal);

    const gearTag = `${info.gearArt.label} · ${info.byUse ? '按次打卡' : '按天陪伴'}`;
    ctx.font = `700 18.5px ${FONT_SANS}`;
    const gtW = ctx.measureText(gearTag).width + 28;
    ctx.font = `800 32px ${FONT_SANS}`;
    const rawName = String(item.name || '我的装备');
    const dispGearName = truncateCanvasText(ctx, rawName, 740 - gtW - 24);
    const gnW = ctx.measureText(dispGearName).width;
    const lx0 = POSTER_W / 2 - (gnW + 14 + gtW) / 2;

    ctx.textAlign = 'left';
    ctx.fillStyle = pal.ink;
    ctx.fillText(dispGearName, lx0, 574);

    fillRoundRect(ctx, lx0 + gnW + 14, 557, gtW, 34, 17, pal.peachBg, 'rgba(235, 138, 120, 0.36)', 1.2);
    ctx.textAlign = 'center';
    ctx.font = `700 18.5px ${FONT_SANS}`;
    ctx.fillStyle = pal.peachInk;
    ctx.fillText(gearTag, lx0 + gnW + 14 + gtW / 2, 575);

    // Hero Headline
    ctx.textAlign = 'center';
    ctx.font = `600 22px ${FONT_SANS}`;
    ctx.fillStyle = pal.ink2;
    ctx.fillText(
      info.paidOff ? '经时间复利见证，本装备摊薄成本已成功跌破目标线' : '真实记录大件持有成本，让时间摊薄每一份热爱',
      POSTER_W / 2, 678
    );

    let numFont = 92;
    let sufFont = 42;
    ctx.font = `900 ${numFont}px ${FONT_SANS}`;
    let numW = ctx.measureText(info.heroNum).width;
    ctx.font = `900 ${sufFont}px ${FONT_SANS}`;
    let sufW = ctx.measureText(info.heroSuffix).width;
    while (numFont > 62 && numW + sufW > 810) {
      numFont -= 8;
      sufFont -= 4;
      ctx.font = `900 ${numFont}px ${FONT_SANS}`;
      numW = ctx.measureText(info.heroNum).width;
      ctx.font = `900 ${sufFont}px ${FONT_SANS}`;
      sufW = ctx.measureText(info.heroSuffix).width;
    }
    const hx0 = POSTER_W / 2 - (numW + sufW) / 2;
    ctx.textAlign = 'left';
    ctx.font = `900 ${numFont}px ${FONT_SANS}`;
    ctx.fillStyle = pal.accent;
    ctx.fillText(info.heroNum, hx0, 768);

    ctx.font = `900 ${sufFont}px ${FONT_SANS}`;
    ctx.fillStyle = pal.ink;
    ctx.fillText(info.heroSuffix, hx0 + numW, 774);

    // Ribbon Pill
    ctx.font = `800 21px ${FONT_SANS}`;
    const dispRibbon = truncateCanvasText(ctx, info.ribbonText, 760);
    const spW = ctx.measureText(dispRibbon).width + 66;
    const spX = POSTER_W / 2 - spW / 2;
    fillRoundRect(
      ctx, spX, 836, spW, 50, 25,
      isMintTone ? pal.mintBg : pal.butterBg,
      isMintTone ? '#76CCA4' : 'rgba(235, 188, 92, 0.50)',
      1.5
    );
    drawMedalMini(ctx, spX + 30, 858, isMintTone ? pal.mintInk : pal.butterInk);
    ctx.textAlign = 'left';
    ctx.fillStyle = isMintTone ? pal.mintInk : pal.butterInk;
    ctx.fillText(dispRibbon, spX + 50, 862);

    // Perforation
    ctx.save();
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = 'rgba(94, 83, 77, 0.24)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(118, notchY);
    ctx.lineTo(POSTER_W - 118, notchY);
    ctx.stroke();
    ctx.restore();

    // Stub Columns
    ctx.textAlign = 'left';
    ctx.font = `700 20px ${FONT_SANS}`;
    ctx.fillStyle = pal.muted;
    ctx.fillText(info.isRetired ? '总服役时长' : '服役陪伴时长', 142, 1028);

    ctx.font = `900 44px ${FONT_SANS}`;
    ctx.fillStyle = pal.ink;
    ctx.fillText(`${info.isRetired ? '服役' : '陪伴'} ${info.days} 天`, 142, 1082);

    ctx.font = `500 19.5px ${FONT_SANS}`;
    ctx.fillStyle = pal.muted;
    const startIso = String(item.purchasedDate || '').replace(/-/g, '.');
    ctx.fillText(startIso ? `自 ${startIso} 入列服役` : '持续服役记录中', 142, 1130);

    ctx.strokeStyle = 'rgba(50, 35, 28, 0.09)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(436, 1020);
    ctx.lineTo(436, 1144);
    ctx.stroke();

    ctx.font = `700 20px ${FONT_SANS}`;
    ctx.fillStyle = pal.muted;
    ctx.fillText(info.col2Label, 468, 1028);

    ctx.font = `900 44px ${FONT_SANS}`;
    ctx.fillStyle = pal.mintInk;
    ctx.fillText(truncateCanvasText(ctx, info.col2Big, 260), 468, 1082);

    ctx.font = `500 19.5px ${FONT_SANS}`;
    ctx.fillStyle = pal.muted;
    ctx.fillText(truncateCanvasText(ctx, info.col2Sub, 265), 468, 1130);

    ctx.font = `600 18.5px ${FONT_SANS}`;
    const dispQuote = truncateCanvasText(ctx, info.quoteText, 558);
    const qW = Math.min(595, Math.max(460, ctx.measureText(dispQuote).width + 40));
    fillRoundRect(ctx, 142, 1186, qW, 46, 23, pal.well, 'rgba(50, 35, 28, 0.06)', 1);
    ctx.textAlign = 'left';
    ctx.fillStyle = pal.ink2;
    ctx.fillText(dispQuote, 162, 1210);

    drawCircularStamp(ctx, 836, 1134, 84, -0.20, '77装备研究院', info.stampCenter, info.stampBottom, pal);
    drawBrandFooter(ctx, 1388, '77记账 · 把大件交给时间慢慢回本', pal);
  }

  /* ==================== GEAR STYLE 2: Mid-Service Report Card ==================== */
  function drawGearReportPoster(ctx, item, state, pal) {
    const info = deriveGearCopy(item, state.hideAmounts);
    const bg = ctx.createLinearGradient(0, 0, POSTER_W, POSTER_H);
    bg.addColorStop(0, pal.canvasBase);
    bg.addColorStop(0.55, '#FFF5EE');
    bg.addColorStop(1, '#FFEBE3');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, POSTER_W, POSTER_H);

    fillRoundRect(ctx, 72, 76, POSTER_W - 144, 1246, 40, pal.surface, 'rgba(50, 35, 28, 0.06)', 1.5);

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = `800 22px ${FONT_SANS}`;
    ctx.fillStyle = pal.accent;
    ctx.fillText('GEAR SERVICE REPORT · 装备服役报告', 120, 142);

    const safeTag = state.hideAmounts ? '已隐藏原价' : '含实付原价';
    ctx.font = `700 19px ${FONT_SANS}`;
    const sw = ctx.measureText(safeTag).width + 36;
    fillRoundRect(ctx, POSTER_W - 120 - sw, 122, sw, 38, 19, state.hideAmounts ? pal.mintBg : pal.accentSoft);
    ctx.textAlign = 'center';
    ctx.fillStyle = state.hideAmounts ? pal.mintInk : pal.accentStrong;
    ctx.fillText(safeTag, POSTER_W - 120 - sw / 2, 142);

    const cardGrad = ctx.createLinearGradient(118, 188, POSTER_W - 118, 536);
    cardGrad.addColorStop(0, info.paidOff ? '#EFFAF4' : '#FFF4ED');
    cardGrad.addColorStop(1, '#FFEBE5');
    fillRoundRect(ctx, 118, 188, POSTER_W - 236, 352, 32, cardGrad, 'rgba(234, 94, 68, 0.14)', 1.5);

    drawGearHeroArtwork(ctx, POSTER_W / 2, 344, item, info.stageBadge, pal);

    ctx.textAlign = 'center';
    ctx.font = `900 36px ${FONT_SANS}`;
    ctx.fillStyle = pal.ink;
    ctx.fillText(truncateCanvasText(ctx, item.name || '我的装备', 760), POSTER_W / 2, 496);

    // Main Amortized Readout
    fillRoundRect(ctx, 118, 572, POSTER_W - 236, 260, 30, pal.wellSoft, 'rgba(50, 35, 28, 0.05)', 1);
    ctx.textAlign = 'left';
    ctx.font = `700 22px ${FONT_SANS}`;
    ctx.fillStyle = pal.muted;
    ctx.fillText(info.byUse ? '当前单次打卡成本' : '当前持有日均成本', 158, 624);

    ctx.font = `900 84px ${FONT_SANS}`;
    ctx.fillStyle = info.paidOff ? pal.mintInk : pal.accent;
    ctx.fillText(info.heroNum, 158, 704);
    const hw = ctx.measureText(info.heroNum).width;

    ctx.font = `800 34px ${FONT_SANS}`;
    ctx.fillStyle = pal.ink2;
    ctx.fillText(truncateCanvasText(ctx, info.heroSuffix, 450), 158 + hw + 6, 714);

    const pct = info.pct != null ? Math.max(0, Math.min(100, info.pct)) : (info.paidOff ? 100 : Math.min(92, Math.round((info.days / 365) * 100)));
    fillRoundRect(ctx, 158, 774, POSTER_W - 316, 18, 9, pal.track);
    fillRoundRect(ctx, 158, 774, Math.max(24, ((POSTER_W - 316) * pct) / 100), 18, 9, info.paidOff ? '#45B889' : '#FA7A5C');

    // 3 Telemetry Tiles
    const tiles = [
      { label: info.isRetired ? '服役时长' : '陪伴天数', val: `${info.days} 天` },
      { label: info.byUse ? '日均参考' : '单次参考', val: info.byUse ? `${fmtYuan(item.dailyCostCents)}/天` : (info.useCount > 0 && item.perUseCostCents != null ? `${fmtYuan(item.perUseCostCents)}/次` : `${info.useCount} 次`) },
      { label: state.hideAmounts ? '原价隐私' : '购入实付', val: state.hideAmounts ? '¥ ****' : fmtCompactYuan(item.purchaseCents) },
    ];
    const tw = (POSTER_W - 236 - 32) / 3;
    tiles.forEach((t, idx) => {
      const tx = 118 + idx * (tw + 16);
      fillRoundRect(ctx, tx, 862, tw, 168, 26, pal.wellSoft, 'rgba(50, 35, 28, 0.05)', 1);
      ctx.textAlign = 'left';
      ctx.font = `600 20px ${FONT_SANS}`;
      ctx.fillStyle = pal.muted;
      ctx.fillText(t.label, tx + 26, 912);
      ctx.font = `900 36px ${FONT_SANS}`;
      ctx.fillStyle = pal.ink;
      ctx.fillText(truncateCanvasText(ctx, t.val, tw - 52), tx + 26, 974);
    });

    ctx.textAlign = 'left';
    ctx.font = `600 22px ${FONT_SANS}`;
    ctx.fillStyle = pal.ink2;
    ctx.fillText(truncateCanvasText(ctx, info.quoteText, 580), 128, 1142);

    ctx.font = `500 20px ${FONT_SANS}`;
    ctx.fillStyle = pal.muted;
    ctx.fillText(`入列日期 ${String(item.purchasedDate || '').replace(/-/g, '.')} · 累计打卡 ${info.useCount} 次`, 128, 1192);

    drawCircularStamp(ctx, 836, 1166, 82, -0.18, '77装备研究院', info.stampCenter, info.stampBottom, pal);
    drawBrandFooter(ctx, 1384, '77记账 · 把大件交给时间慢慢回本', pal);
  }

  /* ==================== Shared Bottom Drawer Controller ==================== */
  function openPosterDrawer({ title, tagPrefix, stageTone, styles, initialStyle, allowPax, initialPax, bookUid, renderCanvas }) {
    if (typeof window.showSheet !== 'function') return false;

    const state = {
      style: initialStyle || styles[0].key,
      hideAmounts: true, // Strictly default ON for social privacy
      pax: Math.max(1, Math.min(20, Number(initialPax || 1))),
    };

    const styleButtonsHtml = styles.map(s => `
      <button type="button" class="sp-style-btn" data-sp-style="${s.key}" aria-pressed="${state.style === s.key}">${esc(s.label)}</button>
    `).join('');

    const paxHtml = allowPax ? `
      <div class="sp-pax-chip" aria-label="调整同行人均人数">
        <span>同行</span>
        <button type="button" class="sp-pax-btn" id="sp-pax-dec" aria-label="减少人数"${state.pax <= 1 ? ' disabled' : ''}>−</button>
        <strong id="sp-pax-val">${state.pax}人</strong>
        <button type="button" class="sp-pax-btn" id="sp-pax-inc" aria-label="增加人数"${state.pax >= 20 ? ' disabled' : ''}>＋</button>
      </div>` : '';

    window.showSheet(
      title,
      `<div class="sp-top-bar">
        <div class="sp-style-seg" role="group" aria-label="切换海报版式">${styleButtonsHtml}</div>
        <button type="button" class="sp-privacy-pill" id="sp-privacy-toggle" role="switch" aria-checked="true">
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.2" y="7.2" width="9.6" height="6.4" rx="2"/><path d="M5.2 7.2V5.3a2.8 2.8 0 0 1 5.6 0v1.9"/></svg>
          <span>隐藏金额</span>
          <span class="sp-mini-switch" aria-hidden="true"><i></i></span>
        </button>
      </div>
      <div class="sp-poster-stage" id="sp-poster-stage" data-tone="${stageTone}">
        ${paxHtml}
        <canvas id="sp-poster-canvas" class="sp-poster-canvas" width="${POSTER_W}" height="${POSTER_H}" aria-label="${esc(title)}预览"></canvas>
      </div>
      <div class="sp-drawer-actions">
        <button type="button" class="sp-action-btn is-secondary" id="sp-save-album">
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.5v7.5m0 0-2.8-2.8M8 10l2.8-2.8"/><path d="M3 11.5v1.3A1.2 1.2 0 0 0 4.2 14h7.6a1.2 1.2 0 0 0 1.2-1.2v-1.3"/></svg>
          <span>保存相册</span>
        </button>
        <button type="button" class="sp-action-btn is-primary" id="sp-share-card">
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="3.5" r="1.8"/><circle cx="4" cy="8" r="1.8"/><circle cx="12" cy="12.5" r="1.8"/><path d="M5.6 7.1 10.4 4.4M5.6 8.9l4.8 2.7"/></svg>
          <span>分享卡片</span>
        </button>
      </div>`,
      't2-book-poster'
    );

    const canvas = document.getElementById('sp-poster-canvas');
    const privBtn = document.getElementById('sp-privacy-toggle');
    const stageEl = document.getElementById('sp-poster-stage');

    const repaint = () => {
      if (!canvas) return;
      renderCanvas(canvas, state);
      document.querySelectorAll('[data-sp-style]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.spStyle === state.style));
      });
      if (privBtn) {
        privBtn.setAttribute('aria-checked', String(state.hideAmounts));
      }
      if (allowPax) {
        const valEl = document.getElementById('sp-pax-val');
        const decEl = document.getElementById('sp-pax-dec');
        const incEl = document.getElementById('sp-pax-inc');
        if (valEl) valEl.textContent = `${state.pax}人`;
        if (decEl) decEl.disabled = state.pax <= 1;
        if (incEl) incEl.disabled = state.pax >= 20;
      }
    };

    repaintHook = () => {
      if (document.getElementById('sp-poster-canvas') === canvas) repaint();
    };

    repaint();

    document.querySelectorAll('[data-sp-style]').forEach(btn => {
      btn.onclick = () => {
        const nextStyle = btn.dataset.spStyle;
        if (!nextStyle || nextStyle === state.style) return;
        state.style = nextStyle;
        window.LedgerHaptics?.perform?.('step');
        repaint();
      };
    });

    if (privBtn) {
      privBtn.onclick = () => {
        state.hideAmounts = !state.hideAmounts;
        repaint();
      };
    }

    if (allowPax) {
      const decEl = document.getElementById('sp-pax-dec');
      const incEl = document.getElementById('sp-pax-inc');
      if (decEl) {
        decEl.onclick = () => {
          if (state.pax <= 1) return;
          state.pax -= 1;
          writePaxStore(bookUid, state.pax);
          window.LedgerHaptics?.perform?.('tick');
          repaint();
        };
      }
      if (incEl) {
        incEl.onclick = () => {
          if (state.pax >= 20) return;
          state.pax += 1;
          writePaxStore(bookUid, state.pax);
          window.LedgerHaptics?.perform?.('tick');
          repaint();
        };
      }
    }

    if (stageEl) {
      let touchStartX = 0;
      stageEl.addEventListener('touchstart', e => {
        touchStartX = e.changedTouches?.[0]?.clientX || 0;
      }, { passive: true });
      stageEl.addEventListener('touchend', e => {
        const dx = (e.changedTouches?.[0]?.clientX || 0) - touchStartX;
        if (Math.abs(dx) < 38 || styles.length < 2) return;
        const idx = styles.findIndex(s => s.key === state.style);
        const nextIdx = (idx + (dx < 0 ? 1 : styles.length - 1)) % styles.length;
        state.style = styles[nextIdx].key;
        window.LedgerHaptics?.perform?.('step');
        repaint();
      }, { passive: true });
    }

    const exportPoster = mode => {
      if (!canvas) return;
      let dataUrl = '';
      try {
        dataUrl = canvas.toDataURL('image/png');
        if (dataUrl.length > 11_400_000) {
          const scaled = document.createElement('canvas');
          scaled.width = Math.round(POSTER_W * 0.75);
          scaled.height = Math.round(POSTER_H * 0.75);
          const sctx = scaled.getContext('2d');
          sctx.drawImage(canvas, 0, 0, scaled.width, scaled.height);
          dataUrl = scaled.toDataURL('image/png');
        }
      } catch (_) {
        window.notify?.('生成海报图片失败，请重试');
        return;
      }

      const b = window.LedgerNative || (typeof native !== 'undefined' ? native : null);
      if (!b || typeof b.exportPosterCard !== 'function') {
        window.notify?.('请在 Android 应用中保存或分享海报');
        return;
      }

      let res;
      try {
        res = JSON.parse(b.exportPosterCard(JSON.stringify({
          mode,
          tag: `${tagPrefix}-${state.style}-${state.hideAmounts ? 'safe' : 'full'}`,
          base64Png: dataUrl,
        })));
      } catch (_) {
        window.notify?.('海报导出失败，请稍后重试');
        return;
      }

      if (!res?.ok) {
        window.LedgerHaptics?.perform?.('reject');
        window.notify?.(res?.error || '海报导出失败');
        return;
      }

      window.LedgerHaptics?.perform?.('confirm');
      window.notify?.(mode === 'save' ? '已保存至系统相册 Pictures/77记账' : '正在调起系统分享');
    };

    const saveBtn = document.getElementById('sp-save-album');
    const shareBtn = document.getElementById('sp-share-card');
    if (saveBtn) saveBtn.onclick = () => exportPoster('save');
    if (shareBtn) shareBtn.onclick = () => exportPoster('share');
    return true;
  }

  /* ==================== Public Entry Points ==================== */
  function drawBookPosterCanvas(canvas, book, report, state) {
    canvas.width = POSTER_W;
    canvas.height = POSTER_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pal = readTokens();
    if (state.style === 'postcard') drawBookPostcardPoster(ctx, book, report, state, pal);
    else drawBookReceiptPoster(ctx, book, report, state, pal);
  }

  function drawGearPosterCanvas(canvas, item, state) {
    canvas.width = POSTER_W;
    canvas.height = POSTER_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pal = readTokens();
    if (state.style === 'report') drawGearReportPoster(ctx, item, state, pal);
    else drawGearDiplomaPoster(ctx, item, state, pal);
  }

  function openBookPoster(book, report) {
    if (!book || !report || Number(report.expenseCount || 0) <= 0 || Number(report.expenseCents || 0) <= 0) {
      window.LedgerHaptics?.perform?.('reject');
      window.notify?.('该账本暂无实付支出记录，记一笔后再生成结单小票吧');
      return false;
    }
    const storedPax = readPaxStore()[book.uid];
    const sharedPax = book.shared?.isShared && Number(book.shared.memberCount || 1) > 1
      ? Number(book.shared.memberCount)
      : 1;
    const initialPax = storedPax || sharedPax;
    const shortTag = String(book.uid || 'book').replace(/[^A-Za-z0-9]/g, '').slice(0, 8) || 'book';

    return openPosterDrawer({
      title: '专项结单晒单卡',
      tagPrefix: `book-${shortTag}`,
      stageTone: 'peach',
      styles: [
        { key: 'receipt', label: '奶油小票' },
        { key: 'postcard', label: '结项明信片' },
      ],
      initialStyle: 'receipt',
      allowPax: true,
      initialPax,
      bookUid: book.uid,
      renderCanvas: (canvas, state) => drawBookPosterCanvas(canvas, book, report, state),
    });
  }

  function openGearPoster(item, opts = {}) {
    if (!item || !item.uid) return false;
    const paidOrRetired = Boolean(item.isPaidOffTarget || Number(item.recoupSurplusCents || 0) > 0 || item.status === 'RETIRED');
    const shortTag = String(item.uid || 'gear').replace(/[^A-Za-z0-9]/g, '').slice(0, 8) || 'gear';
    const initialStyle = opts.style || (paidOrRetired ? 'diploma' : 'report');

    return openPosterDrawer({
      title: paidOrRetired ? '装备回本毕业证' : '装备服役打卡卡',
      tagPrefix: `gear-${shortTag}`,
      stageTone: paidOrRetired ? 'mint' : 'peach',
      styles: [
        { key: 'diploma', label: '回本毕业证' },
        { key: 'report', label: '服役中期卡' },
      ],
      initialStyle,
      allowPax: false,
      initialPax: 1,
      bookUid: '',
      renderCanvas: (canvas, state) => drawGearPosterCanvas(canvas, item, state),
    });
  }

  return {
    openBookPoster,
    openGearPoster,
    drawBookPosterCanvas,
    drawGearPosterCanvas,
  };
})();
