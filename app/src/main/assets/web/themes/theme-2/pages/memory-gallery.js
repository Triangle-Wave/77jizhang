'use strict';

function themeTwoMemoryGalleryPage(assets) {
  const backIcon = `<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg>`;
  const eyeIcon = `<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#eye-line"/></svg>`;
  const downIcon = `<svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-down"/></svg>`;
  return `
  <section id="memory-gallery" class="screen app memory-gallery-page" aria-labelledby="memory-gallery-title" inert>
    <header class="ml-header">
      <button type="button" id="memory-gallery-back" class="ml-back-btn" aria-label="返回">${backIcon}</button>
      <h1 id="memory-gallery-title" tabindex="-1">时光手账</h1>
      <div class="ml-header-right">
        <button type="button" id="ml-privacy-toggle" class="ml-eye-pill" aria-label="隐藏金额" aria-pressed="false">${eyeIcon}</button>
        <button type="button" id="ml-book-picker" class="ml-book-pill" aria-haspopup="dialog" aria-label="切换账本">
          <span id="ml-book-label">全部账本</span>${downIcon}
        </button>
      </div>
    </header>

    <nav class="ml-filter-bar" id="ml-filter-bar" aria-label="手账记忆筛选">
      <button type="button" class="ml-filter-pill is-active" data-ml-filter="ALL" aria-pressed="true">全部记忆</button>
      <button type="button" class="ml-filter-pill" data-ml-filter="PHOTO" aria-pressed="false">带图票据</button>
      <button type="button" class="ml-filter-pill" data-ml-filter="WISH" aria-pressed="false">心愿圆梦</button>
      <button type="button" class="ml-filter-pill" data-ml-filter="HIGHLIGHT" aria-pressed="false">高光大额</button>
    </nav>

    <div id="memory-gallery-stream" class="ml-stream" aria-live="polite"></div>

    <div id="ml-detail-overlay" hidden role="dialog" aria-modal="true" aria-label="记忆票根详情"></div>
  </section>`;
}

window.ThemeTwoMemoryLane = (() => {
  const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
  const SEASON_CHAPTERS = [
    '一月岁初', '二月早春', '三月春分', '四月清明',
    '五月立夏', '六月仲夏', '七月盛夏', '八月晚夏',
    '九月早秋', '十月深秋', '十一月初冬', '十二月岁末',
  ];
  const CHAPTER_WHISPERS = ['拾起吉光片羽', '旧日微光', '慢煮生活碎片', '光影留痕'];
  const CLAY_STAMPS = [
    'annual-clay-feast.webp',
    'annual-clay-bloom.webp',
    'annual-clay-night.webp',
    'wish-dream-clay.webp',
  ];

  const ui = {
    filter: 'ALL',
    bookScope: 'ALL',
    includeAllBookBills: false,
    returnPage: 'settings',
    items: [],
    books: [],
    nextCursor: null,
    hasMore: false,
    loading: false,
    error: '',
    selectedId: '',
    detailFace: 'front',
    observer: null,
  };

  function el(id) { return document.getElementById(id); }
  function assetsRoot() { return window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/'; }
  function esc(v) {
    if (typeof window.escapeText === 'function') return window.escapeText(v);
    return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function isMasked() {
    try {
      return typeof assetsHidden !== 'undefined' && Boolean(assetsHidden);
    } catch (_) {
      return false;
    }
  }
  function nativeBridge() {
    return window.LedgerNative || null;
  }

  function formatPostmark(ms) {
    const d = new Date(Number(ms || 0));
    if (Number.isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const dow = WEEKDAYS[d.getDay()] || '日';
    return `${y}.${m}.${day} · 周${dow}`;
  }

  function formatFullPostmark(ms) {
    const d = new Date(Number(ms || 0));
    if (Number.isNaN(d.getTime())) return '';
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${formatPostmark(ms)} ${hh}:${mm}`;
  }

  function formatStampMonthDay(ms) {
    const d = new Date(Number(ms || 0));
    if (Number.isNaN(d.getTime())) return '记忆';
    return `${String(d.getMonth() + 1).padStart(2, '0')}·${String(d.getDate()).padStart(2, '0')}`;
  }

  function chapterMeta(ms, groupIdx) {
    const d = new Date(Number(ms || 0));
    const y = Number.isNaN(d.getTime()) ? new Date().getFullYear() : d.getFullYear();
    const m = Number.isNaN(d.getTime()) ? 0 : d.getMonth();
    return {
      key: `${y}-${String(m + 1).padStart(2, '0')}`,
      label: `${y} · ${SEASON_CHAPTERS[m] || `${m + 1}月`}`,
      whisper: CHAPTER_WHISPERS[groupIdx % CHAPTER_WHISPERS.length],
    };
  }

  function formatCompactAmount(item) {
    if (isMasked() || item.masked || item.amountCents == null) return '¥****';
    const cents = Math.abs(Number(item.amountCents || 0));
    const prefix = item.direction === 'INCOME' ? '+' : '';
    if (cents % 100 === 0) {
      return `${prefix}¥${Math.round(cents / 100).toLocaleString('en-US')}`;
    }
    const formatted = typeof window.money === 'function'
      ? window.money(cents)
      : (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `${prefix}¥${formatted}`;
  }

  function formatSplitAmountHtml(item) {
    if (isMasked() || item.masked || item.amountCents == null) {
      return '<span class="ml-amt-sym">¥</span><span class="ml-amt-int">****</span>';
    }
    const cents = Math.abs(Number(item.amountCents || 0));
    const prefix = item.direction === 'INCOME' ? '+' : '';
    const full = typeof window.money === 'function'
      ? window.money(cents)
      : (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const dot = full.indexOf('.');
    const intPart = dot >= 0 ? full.slice(0, dot) : full;
    const decPart = dot >= 0 ? full.slice(dot) : '';
    return `<span class="ml-amt-sym">${prefix}¥</span><span class="ml-amt-int">${esc(intPart)}</span>${decPart ? `<span class="ml-amt-dec">${esc(decPart)}</span>` : ''}`;
  }

  function resolveBadge(item) {
    if (item.isWishFulfilled) return { text: '✦ 心愿圆梦', tone: 'mint', tape: 'is-mint' };
    if (item.hasPhoto) return { text: '带图票据', tone: 'sky', tape: 'is-sky' };
    if (item.isHighlight) return { text: '高光大额', tone: 'lavender', tape: 'is-lavender' };
    if (Array.isArray(item.tags) && item.tags.length) return { text: '甜蜜印记', tone: 'peach', tape: 'is-peach' };
    return { text: '手账留念', tone: 'peach', tape: 'is-peach' };
  }

  function resolveCategoryIconHtml(item) {
    if (typeof ThemeTwoCategoryIcons !== 'undefined' && typeof ThemeTwoCategoryIcons.billArt === 'function') {
      return ThemeTwoCategoryIcons.billArt(item, item.category || '其他', item.direction || 'EXPENSE');
    }
    const assets = assetsRoot();
    return `<img class="category-image" src="${assets}category-icons/default.png" alt="" decoding="async"/>`;
  }

  function resolveStampAsset(item, idxHint = 0) {
    const assets = assetsRoot();
    if (item.isWishFulfilled) return `${assets}wish-dream-clay.webp`;
    const seed = Math.abs(Number(item.recordId || item.wishId || idxHint));
    return `${assets}${CLAY_STAMPS[seed % CLAY_STAMPS.length]}`;
  }

  function resolveTagText(item) {
    if (Array.isArray(item.tags) && item.tags.length) return `#${item.tags[0]}`;
    if (item.isWishFulfilled) return '#心愿达成';
    if (item.bookUid && item.bookName) return `#${item.bookName}`;
    return `#${item.category || '生活片段'}`;
  }

  function resolveStoryText(item) {
    if (item.story) return item.story;
    if (item.isWishFulfilled) {
      const days = Number(item.wishSavedDays || 1);
      return `心愿罐存满 ${days} 天，把期待变成掌心真实的光亮`;
    }
    if (item.hasPhoto) return `留存一张 ${item.bookName || '日常'} 的票据记忆`;
    if (item.isHighlight) return `记下这笔值得铭记的 ${item.category || '生活'} 开销`;
    return `把这一刻的心意收进 ${item.bookName || '生活'} 手账`;
  }

  function syncChrome() {
    const titleEl = el('memory-gallery-title');
    const eyeBtn = el('ml-privacy-toggle');
    const bookLabel = el('ml-book-label');
    const filterBar = el('ml-filter-bar');

    if (titleEl) {
      if (ui.bookScope !== 'ALL' && ui.bookScope !== 'DEFAULT') {
        const match = ui.books.find(b => b.uid === ui.bookScope);
        titleEl.textContent = match ? `${match.name} · 手账` : '专项手账';
      } else {
        titleEl.textContent = '时光手账';
      }
    }

    if (eyeBtn) {
      const hiddenNow = isMasked();
      eyeBtn.setAttribute('aria-pressed', String(hiddenNow));
      eyeBtn.setAttribute('aria-label', hiddenNow ? '显示金额' : '隐藏金额');
      const eyeSvg = hiddenNow
        ? `<svg class="budget-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 10.6a2.8 2.8 0 0 0 3.8 3.8"/><path d="M9.9 5.2A10 10 0 0 1 12 5c6 0 9.5 7 9.5 7a16.6 16.6 0 0 1-3.3 4.3"/><path d="M6.6 6.6C4 8.3 2.5 12 2.5 12s3.5 7 9.5 7c1.6 0 3.1-.4 4.4-1"/></svg>`
        : `<svg class="budget-icon" aria-hidden="true"><use href="${assetsRoot()}budget-icons.svg#eye-line"/></svg>`;
      eyeBtn.innerHTML = eyeSvg;
    }

    if (bookLabel) {
      if (ui.bookScope === 'ALL') bookLabel.textContent = '全部账本';
      else if (ui.bookScope === 'DEFAULT') bookLabel.textContent = '日常生活';
      else {
        const match = ui.books.find(b => b.uid === ui.bookScope);
        bookLabel.textContent = match ? match.name : '当前账本';
      }
    }

    if (filterBar) {
      filterBar.querySelectorAll('[data-ml-filter]').forEach(btn => {
        const active = btn.dataset.mlFilter === ui.filter;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
    }
  }

  function renderVisualFrame(item, badge, variant, idxHint) {
    const catHtml = resolveCategoryIconHtml(item);
    const lazyAttr = idxHint >= 4 ? ' loading="lazy"' : '';
    if (item.hasPhoto && item.thumbUrl) {
      const cornerHtml = variant === 'stub' ? '' : `<span class="ml-corner-sticker is-${badge.tone}">${esc(badge.text)}</span>`;
      const stickerHtml = variant === 'stub' ? '' : `<span class="ml-cat-sticker" aria-hidden="true">${catHtml}</span>`;
      if (variant === 'stub') {
        return `<div class="ml-stub-thumb-box"><img src="${esc(item.thumbUrl)}" alt=""${lazyAttr} decoding="async" draggable="false"/></div>`;
      }
      return `
        <div class="ml-polaroid-media">
          <img class="ml-polaroid-photo" src="${esc(item.thumbUrl)}" alt="${esc(item.title)}"${lazyAttr} decoding="async" draggable="false"/>
          ${cornerHtml}
          ${stickerHtml}
        </div>`;
    }
    const stampSrc = resolveStampAsset(item, idxHint);
    if (variant === 'stub') {
      return `<div class="ml-stub-thumb-box is-sticker"><img src="${esc(stampSrc)}" alt=""${lazyAttr} decoding="async" draggable="false"/></div>`;
    }
    return `
      <div class="ml-stamp-window is-${badge.tone}">
        <img class="ml-stamp-clay-img" src="${esc(stampSrc)}" alt=""${lazyAttr} decoding="async" draggable="false"/>
        <span class="ml-corner-sticker is-${badge.tone}">${esc(badge.text)}</span>
        <span class="ml-stamp-postage-ring" aria-hidden="true">${esc(formatStampMonthDay(item.occurredAt))}</span>
      </div>`;
  }

  function renderCard(item, variant, idxHint) {
    const badge = resolveBadge(item);
    const amtText = formatCompactAmount(item);
    const storyText = resolveStoryText(item);
    const tagText = resolveTagText(item);
    const postmark = formatPostmark(item.occurredAt);
    const isInc = item.direction === 'INCOME';
    const visual = renderVisualFrame(item, badge, variant, idxHint);
    const aria = `${item.title}，${amtText}，${postmark}`;

    if (variant === 'stub') {
      return `
        <article class="ml-polaroid-card is-ticket-stub" tabindex="0" role="button" data-memory-id="${esc(item.id)}" aria-label="${esc(aria)}">
          ${visual}
          <div class="ml-stub-copy">
            <div class="ml-stub-top-line">
              <span class="ml-stub-title-badge">
                <h3 class="ml-polaroid-title">${esc(item.title)}</h3>
                <span class="ml-inline-badge is-${badge.tone}">${esc(badge.text.replace(/^✦\s*/, ''))}</span>
              </span>
              <strong class="ml-polaroid-amount${isInc ? ' is-income' : ''}">${esc(amtText)}</strong>
            </div>
            <p class="ml-polaroid-story">${esc(storyText)}</p>
            <div class="ml-polaroid-postmark-row">
              <span class="ml-postmark-stamp">${esc(postmark)}</span>
              <span class="ml-tag-chip is-${badge.tone}">${esc(tagText)}</span>
            </div>
          </div>
        </article>`;
    }

    const cardClass = variant === 'featured' ? 'is-featured' : variant === 'left' ? 'is-col-left' : 'is-col-right';
    return `
      <article class="ml-polaroid-card ${cardClass}" tabindex="0" role="button" data-memory-id="${esc(item.id)}" aria-label="${esc(aria)}">
        <span class="ml-washi-tape ${badge.tape}" aria-hidden="true"></span>
        ${visual}
        <div class="ml-polaroid-chin">
          <div class="ml-polaroid-title-row">
            <h3 class="ml-polaroid-title">${esc(item.title)}</h3>
            <strong class="ml-polaroid-amount${isInc ? ' is-income' : ''}">${esc(amtText)}</strong>
          </div>
          <p class="ml-polaroid-story">${esc(storyText)}</p>
          <div class="ml-polaroid-postmark-row">
            <span class="ml-postmark-stamp">${esc(postmark)}</span>
            <span class="ml-tag-chip is-${badge.tone}">${esc(tagText)}</span>
          </div>
        </div>
      </article>`;
  }

  function renderStream() {
    const stream = el('memory-gallery-stream');
    if (!stream) return;
    syncChrome();

    if (ui.error && !ui.items.length) {
      stream.innerHTML = `
        <section class="ml-error-card" role="alert">
          <h2>手账暂未翻开</h2>
          <p>${esc(ui.error)}</p>
          <button type="button" class="ml-retry-pill" id="ml-retry-btn">重新加载</button>
        </section>`;
      el('ml-retry-btn').onclick = () => loadGallery(true);
      return;
    }

    if (!ui.items.length && !ui.loading) {
      const assets = assetsRoot();
      const emptyCopy = ui.filter === 'PHOTO'
        ? '记账时附上支付截图或留念照片，这里就会排满你的拍立得墙'
        : ui.filter === 'WISH'
          ? '当心愿罐存入最后一枚硬币并点亮留念照，它会出现在这里'
          : ui.filter === 'HIGHLIGHT'
            ? '大额里程碑消费与高光时刻会自动收进这一页手账'
            : '用标签 #记录故事，或保存账单截图与心愿照，第一页时光画廊便会开启';
      stream.innerHTML = `
        <section class="ml-empty-card">
          <img class="ml-empty-art" src="${assets}annual-clay-night.webp" alt="" draggable="false"/>
          <h2>这一页手账还是空白的</h2>
          <p>${esc(emptyCopy)}</p>
        </section>`;
      return;
    }

    const groups = [];
    let currentGroup = null;
    ui.items.forEach((item, index) => {
      const meta = chapterMeta(item.occurredAt, groups.length);
      if (!currentGroup || currentGroup.key !== meta.key) {
        currentGroup = { ...meta, items: [] };
        groups.push(currentGroup);
      }
      currentGroup.items.push({ item, index });
    });

    const htmlParts = groups.map((group, gIdx) => {
      const cardsHtml = [];
      let pos = 0;
      const list = group.items;
      if (list.length > 0 && gIdx === 0) {
        cardsHtml.push(renderCard(list[0].item, 'featured', list[0].index));
        pos = 1;
      }
      while (pos < list.length) {
        if (pos + 1 < list.length) {
          const left = renderCard(list[pos].item, 'left', list[pos].index);
          const right = renderCard(list[pos + 1].item, 'right', list[pos + 1].index);
          cardsHtml.push(`<div class="ml-stagger-grid">${left}${right}</div>`);
          pos += 2;
          if (pos < list.length) {
            cardsHtml.push(renderCard(list[pos].item, 'stub', list[pos].index));
            pos += 1;
          }
        } else {
          cardsHtml.push(renderCard(list[pos].item, 'stub', list[pos].index));
          pos += 1;
        }
      }
      return `
        <section class="ml-chapter-group" aria-label="${esc(group.label)}">
          <div class="ml-chapter-row">
            <span class="ml-chapter-label">${esc(group.label)}</span>
            <span class="ml-chapter-line" aria-hidden="true"></span>
            <span class="ml-chapter-note">${esc(group.whisper)}</span>
          </div>
          ${cardsHtml.join('')}
        </section>`;
    });

    if (ui.hasMore) {
      htmlParts.push(`
        <div id="ml-load-sentinel" class="ml-load-sentinel">
          <button type="button" id="ml-load-more-btn" class="ml-more-btn">${ui.loading ? '正在翻阅更多记忆…' : '继续翻阅更早记忆'}</button>
        </div>`);
    }

    stream.innerHTML = htmlParts.join('');
    setupSentinelObserver();
  }

  function setupSentinelObserver() {
    if (ui.observer) {
      ui.observer.disconnect();
      ui.observer = null;
    }
    const sentinel = el('ml-load-sentinel');
    const moreBtn = el('ml-load-more-btn');
    if (moreBtn) {
      moreBtn.onclick = () => loadGallery(false);
    }
    if (!sentinel || !ui.hasMore || typeof IntersectionObserver !== 'function') return;
    const rootEl = el('memory-gallery');
    ui.observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting) && ui.hasMore && !ui.loading) {
        loadGallery(false);
      }
    }, { root: rootEl || null, rootMargin: '160px 0px' });
    ui.observer.observe(sentinel);
  }

  function loadGallery(reset = true) {
    if (ui.loading) return false;
    const b = nativeBridge();
    if (!b || typeof b.memoryGallery !== 'function') {
      ui.error = '需要 Android 记账服务读取时光手账';
      renderStream();
      return false;
    }
    if (reset) {
      ui.items = [];
      ui.nextCursor = null;
      ui.hasMore = false;
      ui.error = '';
    }
    ui.loading = true;
    try {
      const payload = {
        filter: ui.filter,
        bookScope: ui.bookScope,
        includeAllBookBills: ui.includeAllBookBills,
        limit: 20,
        maskAmounts: isMasked(),
      };
      if (!reset && ui.nextCursor) {
        payload.cursorOccurredAt = ui.nextCursor.occurredAt;
        payload.cursorSortKey = ui.nextCursor.sortKey;
      }
      const parsed = JSON.parse(b.memoryGallery(JSON.stringify(payload)));
      if (!parsed?.ok) {
        ui.error = parsed?.error || '读取时光手账失败';
        ui.loading = false;
        renderStream();
        return false;
      }
      if (Array.isArray(parsed.books)) ui.books = parsed.books;
      const nextItems = Array.isArray(parsed.items) ? parsed.items : [];
      if (reset) {
        ui.items = nextItems;
      } else {
        const seen = new Set(ui.items.map(it => it.id));
        nextItems.forEach(it => {
          if (!seen.has(it.id)) ui.items.push(it);
        });
      }
      ui.nextCursor = parsed.nextCursor || null;
      ui.hasMore = Boolean(parsed.hasMore && ui.nextCursor);
      ui.error = '';
      ui.loading = false;
      renderStream();
      return true;
    } catch (_) {
      ui.error = '读取时光手账失败，请重试';
      ui.loading = false;
      renderStream();
      return false;
    }
  }

  function currentDetailItem() {
    if (!ui.selectedId) return null;
    return ui.items.find(it => it.id === ui.selectedId) || null;
  }

  function renderDetailOverlay() {
    const overlay = el('ml-detail-overlay');
    const item = currentDetailItem();
    if (!overlay) return;
    if (!item) {
      overlay.hidden = true;
      overlay.innerHTML = '';
      return;
    }

    const badge = resolveBadge(item);
    const storyText = resolveStoryText(item);
    const fullPostmark = formatFullPostmark(item.occurredAt);
    const shotSrc = item.originalScreenshotUrl || item.fullImageUrl || '';
    const canFlip = Boolean(shotSrc);
    const face = canFlip && ui.detailFace === 'back' ? 'back' : 'front';
    const tags = Array.isArray(item.tags) && item.tags.length ? item.tags : [resolveTagText(item).replace(/^#/, '')];
    const zeroDays = Number(item.monthZeroSpendDays || 0);
    const contextSub = item.isWishFulfilled
      ? `心愿罐历时 ${Number(item.wishSavedDays || 1)} 天圆满达成`
      : zeroDays > 0
        ? `当月 ${zeroDays} 天零消费自律 · 值得留念的一刻`
        : `${item.category || '日常'}分类下的一段手账记忆`;

    const flipSwitchHtml = canFlip ? `
      <div class="ml-flip-segment" role="tablist" aria-label="切换纪念面与原始凭证">
        <button type="button" class="ml-flip-tab${face === 'front' ? ' is-active' : ''}" data-ml-face="front" role="tab" aria-selected="${face === 'front'}">拍立得纪念面</button>
        <button type="button" class="ml-flip-tab${face === 'back' ? ' is-active' : ''}" data-ml-face="back" role="tab" aria-selected="${face === 'back'}">↻ 原始支付截图</button>
      </div>` : '<span></span>';

    let cardHtml = '';
    if (face === 'back' && canFlip) {
      const captionTitle = item.hasScreenshot ? '原始支付凭证截图' : '心愿达成留念照片';
      cardHtml = `
        <article class="ml-ticket-card">
          <span class="ml-washi-tape ${badge.tape}" aria-hidden="true"></span>
          <div class="ml-ticket-back">
            <div class="ml-back-shot-frame">
              <img src="${esc(shotSrc)}" alt="${esc(item.title)}原始图片" decoding="async"/>
            </div>
            <div class="ml-back-caption">
              <strong>${esc(captionTitle)}</strong>
              <span>${esc(formatPostmark(item.occurredAt))} · ${esc(formatCompactAmount(item))}</span>
            </div>
          </div>
        </article>`;
    } else {
      const heroVisual = item.hasPhoto && item.fullImageUrl
        ? `<div class="ml-ticket-photo-wrap">
             <img src="${esc(item.fullImageUrl)}" alt="${esc(item.title)}" decoding="async"/>
             <span class="ml-photo-postmark">${esc(fullPostmark)}</span>
             <span class="ml-corner-sticker is-${badge.tone}">${esc(badge.text)}</span>
           </div>`
        : `<div class="ml-ticket-photo-wrap is-stamp">
             <img src="${esc(resolveStampAsset(item, 0))}" alt="" decoding="async"/>
             <span class="ml-photo-postmark">${esc(fullPostmark)}</span>
             <span class="ml-corner-sticker is-${badge.tone}">${esc(badge.text)}</span>
           </div>`;

      const miniReceiptHtml = item.hasScreenshot
        ? `<button type="button" class="ml-mini-receipt" data-ml-face="back" aria-label="点击翻转查看原始支付截图">
             <span class="ml-mini-receipt-dot">✓</span>
             <span class="ml-mini-receipt-label">原始支付凭证</span>
             <strong class="ml-mini-receipt-amt">${esc(formatCompactAmount(item))}</strong>
             <span class="ml-mini-receipt-lines" aria-hidden="true"><span></span><span></span><span></span></span>
             <span class="ml-mini-receipt-chip">点按翻面</span>
           </button>`
        : '';

      cardHtml = `
        <article class="ml-ticket-card">
          <span class="ml-washi-tape ${badge.tape}" aria-hidden="true"></span>
          <div class="ml-ticket-upper">
            ${heroVisual}
            <div class="ml-ticket-meta-head">
              <div class="ml-ticket-identity">
                <span class="ml-ticket-cat-orb" aria-hidden="true">${resolveCategoryIconHtml(item)}</span>
                <div class="ml-ticket-titles">
                  <h2>${esc(item.title)}</h2>
                  <div class="ml-ticket-tags">
                    ${tags.slice(0, 3).map(t => `<span class="ml-tag-chip is-${badge.tone}">#${esc(t)}</span>`).join('')}
                  </div>
                </div>
              </div>
              <strong class="ml-ticket-amount${item.direction === 'INCOME' ? ' is-income' : ''}">${formatSplitAmountHtml(item)}</strong>
            </div>
            <p class="ml-story-quote">“${esc(storyText)}”</p>
          </div>
          <div class="ml-tear-divider" aria-hidden="true"><span class="ml-tear-line"></span></div>
          <div class="ml-ticket-stub">
            <div class="ml-stub-context">
              <span class="ml-stub-kicker">当时账本上下文</span>
              <p class="ml-stub-book">${esc(item.bookName || '日常生活')} · ${esc(item.category || '日常')}</p>
              <p class="ml-stub-desc">${esc(contextSub)}</p>
              ${item.isWishFulfilled ? `<span class="ml-stub-milestone">心愿相册留念 · 第 ${Number(item.wishSavedDays || 1)} 天</span>` : ''}
            </div>
            ${miniReceiptHtml}
          </div>
        </article>`;
    }

    const actions = [];
    if (canFlip) {
      actions.push(`<button type="button" class="ml-action-capsule" id="ml-detail-flip-btn">${face === 'front' ? '↻ 翻转看原图' : '↻ 回到纪念面'}</button>`);
    }
    if (item.recordId) {
      actions.push('<button type="button" class="ml-action-capsule" id="ml-detail-edit-btn">✎ 编辑手账话</button>');
      actions.push('<button type="button" class="ml-action-capsule is-primary" id="ml-detail-record-btn">✦ 原账单上下文</button>');
    } else if (item.wishId) {
      actions.push('<button type="button" class="ml-action-capsule is-primary" id="ml-detail-wish-btn">✦ 心愿纪念档案</button>');
    }

    overlay.hidden = false;
    overlay.innerHTML = `
      <div class="ml-detail-shell">
        <div class="ml-detail-topbar">
          <span aria-hidden="true"></span>
          ${flipSwitchHtml}
          <button type="button" class="ml-detail-close" id="ml-detail-close" aria-label="关闭详情">×</button>
        </div>
        ${cardHtml}
        <div class="ml-detail-actions">${actions.join('')}</div>
      </div>`;

    overlay.onclick = e => {
      if (e.target === overlay) closeDetail();
    };
    el('ml-detail-close').onclick = () => closeDetail();
    overlay.querySelectorAll('[data-ml-face]').forEach(btn => {
      btn.onclick = () => {
        ui.detailFace = btn.dataset.mlFace === 'back' ? 'back' : 'front';
        renderDetailOverlay();
      };
    });
    const flipBtn = el('ml-detail-flip-btn');
    if (flipBtn) {
      flipBtn.onclick = () => {
        ui.detailFace = ui.detailFace === 'back' ? 'front' : 'back';
        renderDetailOverlay();
      };
    }
    const editBtn = el('ml-detail-edit-btn');
    if (editBtn) editBtn.onclick = () => openStoryEditorSheet(item);
    const recBtn = el('ml-detail-record-btn');
    if (recBtn) {
      recBtn.onclick = () => {
        const rid = Number(item.recordId || 0);
        closeDetail();
        if (rid > 0 && typeof window.openRecord === 'function') {
          window.openRecord(rid);
        }
      };
    }
    const wishBtn = el('ml-detail-wish-btn');
    if (wishBtn) {
      wishBtn.onclick = () => {
        closeDetail();
        if (window.ThemeTwoWishSavings?.open) {
          window.ThemeTwoWishSavings.open('archive');
        }
      };
    }
  }

  function openDetail(memoryId) {
    ui.selectedId = memoryId;
    ui.detailFace = 'front';
    renderDetailOverlay();
    el('ml-detail-close')?.focus({ preventScroll: true });
  }

  function closeDetail() {
    if (!ui.selectedId) return false;
    const previousId = ui.selectedId;
    ui.selectedId = '';
    ui.detailFace = 'front';
    renderDetailOverlay();
    const card = el('memory-gallery-stream')?.querySelector(`[data-memory-id="${CSS.escape(previousId)}"]`);
    card?.focus?.({ preventScroll: true });
    return true;
  }

  function openStoryEditorSheet(item) {
    if (typeof window.showSheet !== 'function') return;
    const tagsLine = Array.isArray(item.tags) && item.tags.length
      ? `将保留标签：${item.tags.map(t => `#${t}`).join(' ')}`
      : '仅更新这一刻的简短消费故事备注';
    window.showSheet('编辑手账话', `
      <div class="ml-note-sheet">
        <textarea id="ml-story-input" class="ml-note-textarea" maxlength="400" placeholder="写下一句当时的小故事或心情…">${esc(item.story || '')}</textarea>
        <div class="ml-note-tags-hint">${esc(tagsLine)}</div>
        <div class="ml-note-actions">
          <button type="button" class="ml-note-cancel" id="ml-story-cancel">取消</button>
          <button type="button" class="ml-note-save" id="ml-story-save">保存手账话</button>
        </div>
      </div>`);
    const input = el('ml-story-input');
    input?.focus();
    el('ml-story-cancel').onclick = () => window.closeSheet?.();
    el('ml-story-save').onclick = () => {
      const b = nativeBridge();
      if (!b || typeof b.updateMemoryNote !== 'function') {
        window.notify?.('需要 Android 记账服务保存手账话');
        return;
      }
      try {
        const res = JSON.parse(b.updateMemoryNote(JSON.stringify({
          recordId: Number(item.recordId),
          story: input?.value || '',
        })));
        if (!res?.ok) {
          window.notify?.(res?.error || '保存手账话失败');
          return;
        }
        item.story = res.story || '';
        if (Array.isArray(res.tags)) item.tags = res.tags;
        window.closeSheet?.();
        renderStream();
        renderDetailOverlay();
        window.notify?.('已记下新的手账话');
      } catch (_) {
        window.notify?.('保存手账话失败，请重试');
      }
    };
  }

  function openBookPickerSheet() {
    if (typeof window.showSheet !== 'function') return;
    const options = [
      { uid: 'ALL', name: '全部账本', sub: '汇总日常、旅行与心愿记忆' },
      ...ui.books.map(b => ({
        uid: b.uid,
        name: b.name,
        sub: b.isDefault ? '默认主账本' : '专项账本 · 可看全部消费手账',
      })),
    ];
    window.showSheet('选择手账账本', `
      <div class="ml-book-sheet">
        ${options.map(opt => {
          const active = ui.bookScope === opt.uid;
          return `
            <button type="button" class="sheet-row" data-ml-book-pick="${esc(opt.uid)}" aria-pressed="${active}">
              <span><strong>${esc(opt.name)}</strong><br><small>${esc(opt.sub)}</small></span>
              <span class="ml-tag-chip ${active ? 'is-peach' : 'is-sky'}">${active ? '当前' : '切换'}</span>
            </button>`;
        }).join('')}
      </div>`);
    el('sheet')?.querySelectorAll('[data-ml-book-pick]').forEach(btn => {
      btn.onclick = () => {
        const picked = btn.dataset.mlBookPick || 'ALL';
        ui.bookScope = picked;
        ui.includeAllBookBills = picked !== 'ALL' && picked !== 'DEFAULT';
        window.closeSheet?.();
        loadGallery(true);
        if (typeof remember === 'function') remember();
      };
    });
  }

  function bindChrome() {
    const backBtn = el('memory-gallery-back');
    const eyeBtn = el('ml-privacy-toggle');
    const bookBtn = el('ml-book-picker');
    const filterBar = el('ml-filter-bar');
    const stream = el('memory-gallery-stream');

    if (backBtn && !backBtn._mlBound) {
      backBtn._mlBound = true;
      backBtn.onclick = () => back();
    }
    if (eyeBtn && !eyeBtn._mlBound) {
      eyeBtn._mlBound = true;
      eyeBtn.onclick = () => {
        if (typeof window.setAssetsHidden === 'function') {
          window.setAssetsHidden(!isMasked());
        } else {
          loadGallery(true);
        }
      };
    }
    if (bookBtn && !bookBtn._mlBound) {
      bookBtn._mlBound = true;
      bookBtn.onclick = () => openBookPickerSheet();
    }
    if (filterBar && !filterBar._mlBound) {
      filterBar._mlBound = true;
      filterBar.onclick = e => {
        const btn = e.target.closest('[data-ml-filter]');
        if (!btn) return;
        const nextFilter = btn.dataset.mlFilter || 'ALL';
        if (nextFilter === ui.filter) return;
        ui.filter = nextFilter;
        loadGallery(true);
        if (typeof remember === 'function') remember();
      };
    }
    if (stream && !stream._mlBound) {
      stream._mlBound = true;
      stream.onclick = e => {
        const card = e.target.closest('[data-memory-id]');
        if (!card) return;
        openDetail(card.dataset.memoryId);
      };
      stream.onkeydown = e => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const card = e.target.closest('[data-memory-id]');
        if (!card) return;
        e.preventDefault();
        openDetail(card.dataset.memoryId);
      };
    }
  }

  function open(opts = {}) {
    const screen = el('memory-gallery');
    if (!screen) return false;
    bindChrome();

    const prevPage = typeof page === 'string' ? page : 'settings';
    if (opts.returnPage) {
      ui.returnPage = opts.returnPage;
    } else if (prevPage && prevPage !== 'memory-gallery') {
      ui.returnPage = prevPage;
    }

    ui.filter = opts.filter || 'ALL';
    ui.bookScope = opts.bookScope || 'ALL';
    ui.includeAllBookBills = Boolean(opts.includeAllBookBills);
    ui.selectedId = '';
    ui.detailFace = 'front';
    renderDetailOverlay();

    if (typeof go === 'function' && prevPage !== 'memory-gallery') {
      go('memory-gallery', null, false);
    }
    const ok = loadGallery(true);
    if (ok && (opts.focusRecordId || opts.focusWishId)) {
      const targetId = opts.focusRecordId ? `rec:${opts.focusRecordId}` : `wish:${opts.focusWishId}`;
      if (ui.items.some(it => it.id === targetId)) {
        openDetail(targetId);
      }
    }
    screen.scrollTop = 0;
    el('memory-gallery-title')?.focus({ preventScroll: true });
    if (typeof remember === 'function') remember();
    return ok;
  }

  function back() {
    if (el('sheet')?.open) {
      window.closeSheet?.();
      return true;
    }
    if (ui.selectedId) {
      return closeDetail();
    }
    const dest = ui.returnPage && ui.returnPage !== 'memory-gallery' ? ui.returnPage : 'settings';
    if (typeof go === 'function') go(dest, null, false);
    return true;
  }

  function state() {
    return {
      filter: ui.filter,
      bookScope: ui.bookScope,
      includeAllBookBills: ui.includeAllBookBills,
      returnPage: ui.returnPage,
      selectedId: ui.selectedId,
      detailFace: ui.detailFace,
    };
  }

  function restore(saved) {
    if (!el('memory-gallery')) return;
    ui.filter = saved?.filter || 'ALL';
    ui.bookScope = saved?.bookScope || 'ALL';
    ui.includeAllBookBills = Boolean(saved?.includeAllBookBills);
    ui.returnPage = saved?.returnPage && saved.returnPage !== 'memory-gallery' ? saved.returnPage : 'settings';
    bindChrome();
    if (typeof go === 'function') go('memory-gallery', null, false);
    loadGallery(true);
    if (saved?.selectedId && ui.items.some(it => it.id === saved.selectedId)) {
      ui.selectedId = saved.selectedId;
      ui.detailFace = saved.detailFace === 'back' ? 'back' : 'front';
      renderDetailOverlay();
    }
  }

  function syncPrivacy() {
    syncChrome();
    if (typeof page === 'string' && page === 'memory-gallery') {
      loadGallery(true);
    } else if (ui.items.length) {
      renderStream();
      if (ui.selectedId) renderDetailOverlay();
    }
  }

  function refreshPage() {
    if (typeof page === 'string' && page === 'memory-gallery') {
      const prevSelected = ui.selectedId;
      const prevFace = ui.detailFace;
      loadGallery(true);
      if (prevSelected && ui.items.some(it => it.id === prevSelected)) {
        ui.selectedId = prevSelected;
        ui.detailFace = prevFace;
        renderDetailOverlay();
      }
    }
  }

  return {
    open,
    back,
    state,
    restore,
    refresh: refreshPage,
    syncPrivacy,
    closeDetail,
  };
})();
