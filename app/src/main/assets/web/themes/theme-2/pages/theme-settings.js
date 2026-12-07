'use strict';

const themePackWidgetSkins = {};

const ThemeTwoThemeSettingsPages = (() => {
  const SEARCH_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
  const SHIELD_SVG = '<svg class="t2-ts-shield" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>';
  const WAND_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 4-1 1 4 4 1-1a2.83 2.83 0 1 0-4-4Z"/><path d="m13 6-8.5 8.5a2.12 2.12 0 1 0 3 3L16 9"/><path d="M6 5v3M4.5 6.5h3"/></svg>';

  return {
    themes: assets => `
   <section class="screen app theme-page t2-theme-studio" id="themes" aria-labelledby="themes-title" inert>
    <header class="account-add-header t2-ts-topbar">
     <button type="button" class="theme-back" id="themes-back" aria-label="返回我的"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
     <h1 id="themes-title" tabindex="-1">主题与装扮</h1>
     <div class="t2-ts-topbar-right">
      <button type="button" class="t2-top-icon-btn" id="t2-top-search-btn" aria-label="搜索主题皮肤">${SEARCH_SVG}</button>
      <button type="button" class="t2-ts-puff-pill" id="t2-open-widget-sheet" hidden>＋添至桌面</button>
     </div>
    </header>

    <nav class="t2-mod-tabs" id="t2-studio-tabs" role="tablist" aria-label="装扮子板块">
     <button type="button" class="t2-mod-tab is-active" role="tab" id="t2-tab-btn-boutique" data-studio-tab="boutique" aria-selected="true" aria-controls="t2-panel-boutique">
      <span>主题馆</span><em id="t2-tab-theme-count">2</em>
     </button>
     <button type="button" class="t2-mod-tab" role="tab" id="t2-tab-btn-widgets" data-studio-tab="widgets" aria-selected="false" aria-controls="t2-panel-widgets">
      <span>组件与贴纸</span><em>124</em>
     </button>
     <button type="button" class="t2-mod-tab" role="tab" id="t2-tab-btn-details" data-studio-tab="details" aria-selected="false" aria-controls="t2-panel-details">
      <span>胶囊与细节</span>
     </button>
    </nav>

    <div class="t2-ts-body" id="t2-ts-body">
     <!-- Panel 1: Theme Boutique (107 Skins) -->
     <div class="t2-studio-panel" id="t2-panel-boutique" data-studio-panel="boutique" role="tabpanel" aria-labelledby="t2-tab-btn-boutique">
      <!-- Compact Active Wardrobe Strip -->
      <div class="t2-wardrobe-card" id="t2-wardrobe-card">
       <div class="t2-wardrobe-main">
        <div class="t2-wb-avatar" aria-hidden="true">
         <img id="t2-wb-img" src="${assets}about-purse-clay.webp" alt=""/>
        </div>
        <div class="t2-wb-copy">
         <div class="t2-wb-eyebrow"><i class="t2-wb-dot" aria-hidden="true"></i><span>当前穿戴 · 组件与图标已同步</span></div>
         <strong class="t2-wb-title" id="t2-wb-title">奶油蜜桃软糖</strong>
        </div>
        <button type="button" class="t2-wb-pill" id="t2-open-preview-top">试装台 ›</button>
       </div>

       <div class="t2-aura-bar" id="t2-wardrobe-aura" data-card-subaction="true" role="group" aria-label="顶栏柔光气色" hidden>
        <span class="t2-aura-label">顶栏气色</span>
        <div class="t2-aura-pills">
         <button type="button" class="t2-aura-pill" data-card-subaction="true" data-aura="peach" aria-pressed="true"><i class="t2-aura-dot is-peach"></i>蜜桃</button>
         <button type="button" class="t2-aura-pill" data-card-subaction="true" data-aura="mint" aria-pressed="false"><i class="t2-aura-dot is-mint"></i>薄荷</button>
         <button type="button" class="t2-aura-pill" data-card-subaction="true" data-aura="sky" aria-pressed="false"><i class="t2-aura-dot is-sky"></i>晴空</button>
         <button type="button" class="t2-aura-pill" data-card-subaction="true" data-aura="lavender" aria-pressed="false"><i class="t2-aura-dot is-lav"></i>香芋</button>
        </div>
       </div>

       <div class="t2-aura-bar t3-finish-bar" id="t2-wardrobe-finish" data-card-subaction="true" role="group" aria-label="浅海琉璃光感" hidden>
        <span class="t2-aura-label">琉璃光感</span>
        <div class="t2-aura-pills">
         <button type="button" class="t2-aura-pill t3-finish-pill" data-card-subaction="true" data-finish="aqua" aria-label="海盐晴波" aria-pressed="true"><i class="t2-aura-dot is-t3-klein"></i>晴波</button>
         <button type="button" class="t2-aura-pill t3-finish-pill" data-card-subaction="true" data-finish="pearl" aria-label="幻彩贝母" aria-pressed="false"><i class="t2-aura-dot is-t3-graphite"></i>贝母</button>
         <button type="button" class="t2-aura-pill t3-finish-pill" data-card-subaction="true" data-finish="kelp" aria-label="薄荷浅滩" aria-pressed="false"><i class="t2-aura-dot is-t3-glacier"></i>浅滩</button>
         <button type="button" class="t2-aura-pill t3-finish-pill" data-card-subaction="true" data-finish="coral" aria-label="珊瑚晚汐" aria-pressed="false"><i class="t2-aura-dot is-t3-signal"></i>珊瑚</button>
        </div>
       </div>
      </div>

      <!-- Master Theme List Container (Flagship Rail + Discovery + 2-Column Poster Wall) -->
      <div class="theme-list" id="theme-list"></div>

      <template id="theme-card-template">
       <article class="theme-card" tabindex="0" role="button">
        <strong data-theme-title></strong>
        <span class="theme-current" data-theme-current hidden>当前使用中</span>
        <span class="theme-vip-tag" data-theme-vip hidden>VIP 专属</span>
        <span class="theme-available" data-theme-available hidden>可用</span>
        <img data-cover="home" alt=""/>
        <img data-cover="ledger" alt=""/>
       </article>
      </template>
     </div>

     <!-- Panel 2: Desktop Widgets & Category Stickers -->
     <div class="t2-studio-panel" id="t2-panel-widgets" data-studio-panel="widgets" role="tabpanel" aria-labelledby="t2-tab-btn-widgets" hidden>
      <section class="t2-ts-card t2-widget-card" id="t2-widget-gallery" aria-labelledby="t2-widget-title">
       <div class="t2-sec-head">
        <div class="t2-sec-head-left">
         <h2 id="t2-widget-title">同款桌面小组件</h2>
         <span class="t2-sec-sub">3 种尺寸 · 点按卡片即添</span>
        </div>
       </div>

       <div class="t2-desktop-wallpaper" id="t2-widget-wallpaper" data-preview-skin="classic_peach">
        <button type="button" class="t2-w-4x2" data-pin-widget="budget" aria-label="添加月度预算与消费热力桌面小组件">
         <div class="t2-w-budget-left">
          <div class="t2-w-eyebrow"><span id="t2-w-month-label">本月剩余可花</span><b id="t2-w-pace-badge">稳健</b></div>
          <div class="t2-w-big-num" id="t2-w-remain-num">¥3,128<small>.00</small></div>
          <div class="t2-w-sub-line" id="t2-w-sub-line">今日安心花 <strong>¥625</strong> · 已用 61%</div>
          <div class="t2-w-prog"><i id="t2-w-prog-bar" style="width:61%"></i></div>
         </div>
         <div class="t2-w-heatmap-right" aria-hidden="true">
          <div class="t2-w-heat-head"><span>消费节律</span><b id="t2-w-zero-days">21天零花</b></div>
          <div class="t2-heat-grid" id="t2-w-heat-grid"></div>
         </div>
        </button>

        <div class="t2-w-row-bottom">
         <button type="button" class="t2-w-2x2" data-pin-widget="compact" aria-label="添加今日快记小方卡桌面小组件">
          <div class="t2-w-top-wrap">
           <div class="t2-w-top-row">
            <span class="t2-w-mini-cap" id="t2-w-today-cap">今日支出 · 2笔</span>
            <span class="t2-w-plus-orb" aria-hidden="true">+</span>
           </div>
           <div class="t2-w-mid-num" id="t2-w-today-amt">¥56.50</div>
          </div>
          <div class="t2-w-mini-bill">
           <span class="t2-w-mini-merchant"><img id="t2-w-today-ico" src="${assets}category-icons/coffee.png" alt=""/><span id="t2-w-today-name">瑞幸咖啡</span></span>
           <strong id="t2-w-today-last">-18.5</strong>
          </div>
         </button>

         <button type="button" class="t2-w-2x2" data-pin-widget="quicktap" aria-label="添加分类贴纸秒记桌面小组件">
          <div class="t2-w-top-row">
           <span class="t2-w-mini-cap">贴纸点按秒记</span>
           <span class="t2-w-spec-tag">4×1 / 2×2</span>
          </div>
          <div class="t2-w-quick-grid" aria-hidden="true">
           <span class="t2-w-quick-item"><img src="${assets}category-icons/dining.png" alt=""/><span>三餐</span></span>
           <span class="t2-w-quick-item"><img src="${assets}category-icons/coffee.png" alt=""/><span>咖啡</span></span>
           <span class="t2-w-quick-item"><img src="${assets}category-icons/metro.png" alt=""/><span>地铁</span></span>
           <span class="t2-w-quick-item"><img src="${assets}category-icons/online.png" alt=""/><span>网购</span></span>
          </div>
         </button>
        </div>
       </div>

       <div class="t2-skin-sync-row">
        <span class="t2-skin-sync-label">${WAND_SVG}<span id="t2-widget-sync-label">跟随当前穿戴主题自动换肤</span></span>
        <button type="button" class="switch" id="t2-widget-sync-switch" role="switch" aria-checked="true" aria-labelledby="t2-widget-sync-label"><span class="switch-thumb"></span></button>
       </div>

       <div class="t2-widget-skin-shelf">
        <div class="t2-widget-skin-bar" id="t2-widget-skin-bar" role="group" aria-label="桌面微件软陶色系">
         <button type="button" class="t2-w-skin-pill" data-widget-skin="classic_peach" aria-pressed="true">
          <i class="t2-w-skin-dot is-classic_peach" aria-hidden="true"></i>
          <span>奶油蜜桃</span>
         </button>
         <button type="button" class="t2-w-skin-pill" data-widget-skin="mint_soda" aria-pressed="false">
          <i class="t2-w-skin-dot is-mint_soda" aria-hidden="true"></i>
          <span>薄荷海盐</span>
          <em class="t2-w-skin-vip">VIP</em>
         </button>
         <button type="button" class="t2-w-skin-pill" data-widget-skin="taro_velvet" aria-pressed="false">
          <i class="t2-w-skin-dot is-taro_velvet" aria-hidden="true"></i>
          <span>香芋奶冻</span>
          <em class="t2-w-skin-vip">VIP</em>
         </button>
         <button type="button" class="t2-w-skin-pill" data-widget-skin="gilt_honey" aria-pressed="false">
          <i class="t2-w-skin-dot is-gilt_honey" aria-hidden="true"></i>
          <span>流金蜜桃</span>
          <em class="t2-w-skin-vip">VIP</em>
         </button>
         <button type="button" class="t2-w-skin-pill" data-widget-skin="nordic_titanium" data-fallback-skin="1" aria-pressed="false"><i class="t2-w-skin-dot" style="background:#0e7490" aria-hidden="true"></i><span>浅海琉璃</span><em class="t2-w-skin-vip">VIP</em></button>
        </div>
        <button type="button" class="t2-w-skin-more" id="t2-open-all-widget-skins">
         <b id="t2-widget-skin-total">5</b>
         <span>全部微件›</span>
        </button>
       </div>
      </section>

      <section class="t2-ts-card" id="t2-sticker-studio" aria-labelledby="t2-sticker-title">
       <div class="t2-sec-head">
        <div class="t2-sec-head-left">
         <h2 id="t2-sticker-title">分类贴纸工坊</h2>
         <span class="t2-sec-sub">全员免费 · 支持相册自制</span>
        </div>
        <button type="button" class="t2-sec-link" id="t2-open-sticker-all">全部 124 枚 ›</button>
       </div>

       <div class="t2-sticker-shelf" id="t2-sticker-shelf" role="group" aria-label="精选分类贴纸">
        <button type="button" class="t2-sticker-item is-selected" data-sticker-sample="0" aria-pressed="true">
         <span class="t2-sticker-orb"><img src="${assets}category-icons/coffee.png" alt=""/></span>
         <span>咖啡</span>
        </button>
        <button type="button" class="t2-sticker-item" data-sticker-sample="1" aria-pressed="false">
         <span class="t2-sticker-orb"><img src="${assets}category-icons/hotpot.png" alt=""/></span>
         <span>火锅</span>
        </button>
        <button type="button" class="t2-sticker-item" data-sticker-sample="2" aria-pressed="false">
         <span class="t2-sticker-orb"><img src="${assets}category-icons/camping.png" alt=""/></span>
         <span>露营</span>
        </button>
        <button type="button" class="t2-sticker-item" data-sticker-sample="3" aria-pressed="false">
         <span class="t2-sticker-orb"><img src="${assets}category-icons/beauty.png" alt=""/></span>
         <span>美妆</span>
        </button>
        <button type="button" class="t2-sticker-item" data-sticker-sample="4" aria-pressed="false">
         <span class="t2-sticker-orb"><img src="${assets}category-icons/pet.png" alt=""/></span>
         <span>萌宠</span>
        </button>
        <button type="button" class="t2-sticker-item is-diy" id="t2-sticker-diy">
         <span class="t2-sticker-diy-orb">＋</span>
         <span class="t2-diy-txt">自制</span>
        </button>
       </div>

       <div class="t2-receipt-preview" id="t2-receipt-preview">
        <div class="t2-rp-left">
         <img id="t2-rp-img" src="${assets}category-icons/coffee.png" alt=""/>
         <div class="t2-rp-copy">
          <strong class="t2-rp-title" id="t2-rp-title">精品手冲咖啡</strong>
          <span class="t2-rp-sub" id="t2-rp-sub">实时预览 · 餐饮 / 咖啡茶饮</span>
         </div>
        </div>
        <div class="t2-rp-right">
         <strong class="t2-rp-amt" id="t2-rp-amt">-¥38.50</strong>
         <button type="button" class="t2-rp-chip" id="t2-rp-change">换贴纸 ›</button>
        </div>
       </div>
      </section>
     </div>

     <!-- Panel 3: Dynamic Capsule, Poster & Comfort Details -->
     <div class="t2-studio-panel" id="t2-panel-details" data-studio-panel="details" role="tabpanel" aria-labelledby="t2-tab-btn-details" hidden>
      <div class="t2-bento-two">
       <button type="button" class="t2-bento-tile" id="t2-bento-capsule">
        <span class="t2-bento-art is-peach" aria-hidden="true">
         <span class="t2-mini-capsule-demo">
          <img src="${assets}category-icons/coffee.png" alt=""/>
          <span>瑞幸</span>
          <em>-¥18.5</em>
          <b>餐饮▾</b>
         </span>
        </span>
        <strong class="t2-bento-title">灵动识别胶囊</strong>
        <span class="t2-bento-meta"><span>付款页同款果冻岛</span><b>去定制 ›</b></span>
       </button>

       <button type="button" class="t2-bento-tile" id="t2-bento-poster">
        <span class="t2-bento-art is-sky" aria-hidden="true">
         <span class="t2-poster-pair">
          <span class="t2-mini-poster is-p1">
           <b>11月小票</b>
           <em>60.9%</em>
           <i></i><i class="is-short"></i>
          </span>
          <span class="t2-mini-poster is-p2">
           <small>VOL.11</small>
           <b>月度画报</b>
           <span class="t2-mini-ring"></span>
          </span>
         </span>
        </span>
        <strong class="t2-bento-title">晒单与月报画风</strong>
        <span class="t2-bento-meta"><span>小票 / 杂志双版式</span><b>预览 ›</b></span>
       </button>
      </div>

      <section class="t2-comfort-card" aria-label="显示与触感细节">
       <div class="t2-pref-row is-font-row">
        <div class="t2-pref-left">
         <span class="t2-pref-ico is-sky" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19l4.5-12h1L14 19M5.8 14.5h6.4M16.5 19l3-8h.6l3 8M17.4 16.5h4.2"/></svg>
         </span>
         <div class="t2-pref-copy">
          <strong>金额与正文字号</strong>
          <span>大字关怀排版与<b class="t2-nowrap-plain">数字对齐</b></span>
         </div>
        </div>
        <div class="t2-seg-mini" id="t2-font-comfort" role="group" aria-label="金额与正文字号">
         <button type="button" data-font-mode="standard" aria-pressed="true">标准</button>
         <button type="button" data-font-mode="large" aria-pressed="false">舒适大字</button>
        </div>
       </div>

       <div class="t2-pref-row is-switch-row">
        <div class="t2-pref-left">
         <span class="t2-pref-ico is-peach" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="4" width="10" height="16" rx="2.5"/><path d="M3.8 9.5a5 5 0 0 0 0 5M20.2 9.5a5 5 0 0 1 0 5"/></svg>
         </span>
         <div class="t2-pref-copy">
          <strong id="t2-studio-haptics-label">换装与点按微振</strong>
          <span>切幕、换贴纸与键盘<b class="t2-nowrap-plain">轻振反馈</b></span>
         </div>
        </div>
        <button type="button" class="switch" id="t2-studio-haptics-switch" role="switch" aria-checked="true" aria-labelledby="t2-studio-haptics-label"><span class="switch-thumb"></span></button>
       </div>
      </section>

      <p class="t2-safe-note">${SHIELD_SVG}<span>装扮仅存本机，切换不影响账本与<b class="t2-nowrap-plain">云端数据</b></span></p>
     </div>
    </div>
   </section>`,

    'theme-preview': assets => `
   <section class="screen app theme-page t2-preview-screen" id="theme-preview" data-preview-theme="theme-2" aria-labelledby="theme-preview-title" inert>
    <header class="account-add-header t2-ts-topbar">
     <button type="button" class="theme-back" id="theme-preview-back" aria-label="返回主题与装扮"><svg class="budget-icon" aria-hidden="true"><use href="${assets}budget-icons.svg#chevron-right"/></svg></button>
     <h1 id="theme-preview-title" tabindex="-1"></h1>
     <div class="t2-ts-topbar-right">
      <span class="theme-current t2-preview-badge-current" id="theme-preview-current" hidden><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8l3 3 7-7"/></svg>使用中</span>
      <span class="t2-preview-badge-free" id="t2-preview-alt-badge" hidden>免费常驻</span>
     </div>
    </header>

    <div class="theme-preview-content t2-preview-body">
     <div class="theme-preview-stage t2-device-stage" id="theme-preview-stage">
      <div class="t2-stage-aura" aria-hidden="true"></div>
      <div class="t2-carousel-track">
       <button type="button" class="t2-peek-card is-left" id="t2-peek-prev" aria-label="查看上一幕"><img id="t2-peek-prev-img" alt=""/></button>
       <div class="t2-device-frame">
        <span class="t2-device-speaker" aria-hidden="true"></span>
        <div class="t2-device-screen">
         <img id="theme-preview-image" alt=""/>
         <div class="theme-image-error" id="theme-image-error" hidden>
          <p role="alert">图片加载失败</p>
          <button type="button" class="primary" id="theme-image-retry">重试</button>
         </div>
        </div>
        <span class="t2-preview-mascot-badge" id="t2-preview-mascot-badge" aria-hidden="true"><img id="t2-preview-mascot-img" alt=""/></span>
       </div>
       <button type="button" class="t2-peek-card is-right" id="t2-peek-next" aria-label="查看下一幕"><img id="t2-peek-next-img" alt=""/></button>
      </div>
     </div>

     <div class="theme-preview-controls">
      <div class="theme-scenes" id="theme-scenes" role="group" aria-label="主题画面">
       <button type="button" data-scene="home" aria-pressed="true">首页</button>
       <button type="button" data-scene="ledger" aria-pressed="false">账单</button>
       <button type="button" data-scene="manual" aria-pressed="false">＋记账</button>
       <button type="button" data-scene="plans" aria-pressed="false">计划</button>
       <button type="button" data-scene="settings" aria-pressed="false">我的</button>
       <button type="button" data-scene="picker" aria-label="月份选择" aria-pressed="false">月份</button>
      </div>
      <div class="theme-ledger-views" id="theme-ledger-views" role="group" aria-label="账单画面" hidden></div>
     </div>

     <footer class="theme-preview-footer t2-control-dock">
      <div class="t2-fit-perks" id="t2-fit-perks">
       <span class="t2-fit-perks-copy"><b id="t2-scene-step">1/6 首页</b> · <span id="t2-scene-desc">14 项高频账务工作台与月预算进度一屏直达</span></span>
      </div>

      <div class="t2-filmstrip-wrap" id="t2-filmstrip-wrap">
       <div class="t2-filmstrip-head">
        <strong id="t2-filmstrip-title">同系列一秒快切对比</strong>
        <span>不用返回列表 · 点按即试</span>
       </div>
       <div class="t2-filmstrip" id="t2-preview-filmstrip" role="group" aria-label="同系列快速试装对比"></div>
      </div>

      <p id="theme-apply-error" role="alert" hidden></p>

      <div class="t2-dock-footer">
       <div class="t2-dock-copy" id="t2-dock-status-wrap">
        <div class="t2-dock-title" id="t2-dock-title"><i class="t2-dock-dot" id="t2-dock-dot"></i><span id="t2-dock-title-text">当前正在使用该主题</span></div>
        <div class="t2-dock-sub" id="t2-dock-sub">全站 26 页 · 原生弹窗与小组件已同步</div>
       </div>
       <label class="t2-sync-widget-check" id="t2-sync-widget-wrap" hidden>
        <input type="checkbox" id="t2-sync-widget-input" checked/>
        <span class="t2-sync-box" aria-hidden="true">✓</span>
        <span>同步换上同款桌面微件</span>
       </label>
       <div class="t2-dock-actions">
        <button type="button" class="t2-dock-customize-btn" id="t2-preview-customize" hidden>去换贴纸 ›</button>
        <button type="button" class="primary t2-dock-apply-btn" id="apply-theme" hidden>应用主题</button>
       </div>
      </div>
     </footer>
    </div>
   </section>`
  };
})();

window.ThemeTwoAppearanceStudio = (() => {
  const AURA_KEY = 'ledger.t2.aura';
  const FINISH_KEY = 'ledger.t3.finish';
  const FONT_KEY = 'ledger.t2.fontComfort';
  const AUTO_WIDGET_KEY = 'ledger.t2.widgetAutoSync';
  const VALID_AURAS = new Set(['peach', 'mint', 'sky', 'lavender']);
  const VALID_FINISHES = new Set(['aqua', 'pearl', 'kelp', 'coral']);
  const AURA_NAMES = { peach: '蜜桃腮红', mint: '薄荷晴风', sky: '晴空云朵', lavender: '香芋微风' };
  const FINISH_NAMES = { aqua: '海盐晴波', pearl: '幻彩贝母', kelp: '薄荷浅滩', coral: '珊瑚晚汐' };
  const SCENE_ORDER = ['home', 'ledger', 'manual', 'plans', 'settings', 'picker'];

  const CAT_ICONS = {
    all: '<svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 1.2c.45 3.4 1.5 4.45 4.9 4.9-3.4.45-4.45 1.5-4.9 4.9-.45-3.4-1.5-4.45-4.9-4.9 3.4-.45 4.45-1.5 4.9-4.9Z"/><circle cx="12.8" cy="12.4" r="1.1"/></svg>',
    cute: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="4" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="20" cy="16" r="2"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.04Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z"/></svg>',
    game: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="6" x2="10" y1="12" y2="12"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="15" x2="15.01" y1="13" y2="13"/><line x1="18" x2="18.01" y1="11" y2="11"/><rect width="20" height="12" x="2" y="6" rx="6"/></svg>',
    anime: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 16.5A4.5 4.5 0 1 1 7.5 12 4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 1 1 4.5 4.5 4.5 4.5 0 1 1-4.5 4.5"/></svg>',
    guofeng: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6M12 3v3"/><ellipse cx="12" cy="12" rx="6" ry="6"/><path d="M9 18h6M12 18v3"/></svg>',
    cinema: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="M7 4v16M17 4v16M2 12h20"/></svg>',
    forest: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>',
  };

  const CATEGORIES = [
    ['all', '精选'],
    ['cute', '萌宠治愈'],
    ['game', '游戏奇旅'],
    ['anime', '动漫次元'],
    ['guofeng', '国风雅集'],
    ['cinema', '光影艺术'],
    ['forest', '森系生活'],
  ];

  // [cat, tone, stageClass, tag, mascotRel, badgeLabel, searchAliases, dot1, dot2, dot3]
  const THEME_CATALOG = {};

  const FEATURED_ORDER = [];

  const FLAGSHIP_META = {
    'theme-2': {
      tag: '常驻免费 · 旗舰',
      title: '奶油蜜桃软糖',
      desc: '粉奶柔光 · 软陶贴纸与果冻岛',
      mascot: 'themes/theme-2/assets/about-purse-clay.webp',
      beads: ['#fa6552', '#ffc2b4', '#8ce0b8', '#d8c8ff'],
      variant: 'is-peach',
    },
    'theme-3': {
      tag: 'FLAGSHIP · 新旗舰',
      title: '浅海琉璃',
      desc: '浮光水波 · 吹制琉璃与海獭',
      mascot: 'themes/theme-3/assets/objects/sea-otter.webp',
      beads: ['#2a95a8', '#74d2c6', '#f7c9b6', '#fce6a6'],
      variant: 'is-seaglass',
    },
  };

  const SCENE_META = {
    'theme-3': {
      home: ['1/6 首页', '浅海浮光水波顶栏、吹制琉璃摆件与海獭钱袋中枢'],
      ledger: ['2/6 账单', '海盐雾白折页账单、琉璃珠分类图标与日趋势'],
      manual: ['3/6 记账', '3D 吹制琉璃分类标与磨砂海玻璃鹅卵石键帽'],
      plans: ['4/6 计划', '海星许愿琉璃瓶、周期缴费与冷静期冰晶'],
      settings: ['5/6 我的', '珍珠耳机小海獭、琉璃金库与跨端胶囊装扮'],
      picker: ['6/6 月份', '浅海清透圆角弹层与年度收支节律选择面板'],
    },
    'theme-2': {
      home: ['1/6 首页', '14 项高频账务工作台与月预算进度一屏直达'],
      ledger: ['2/6 账单', '收支分组白卡、手绘分类贴纸与日趋势联动'],
      manual: ['3/6 记账', '124 枚马卡龙分类贴纸与二级分类丝滑展开'],
      plans: ['4/6 计划', '心愿储蓄罐、固定缴费与购物冷静期画廊'],
      settings: ['5/6 我的', '灵动胶囊、时光手账与全套隐私守护中心'],
      picker: ['6/6 月份', '纯白棉花糖圆角弹层与果冻胶囊选中态'],
    },
  };

  const STICKER_SAMPLES = [
    { icon: 'coffee', cat: '餐饮', sub: '咖啡茶饮', title: '精品手冲咖啡', amt: '-¥38.50' },
    { icon: 'hotpot', cat: '餐饮', sub: '聚餐请客', title: '周末老友火锅', amt: '-¥168.00' },
    { icon: 'camping', cat: '娱乐', sub: '运动演出', title: '湖畔露营天幕', amt: '-¥240.00' },
    { icon: 'beauty', cat: '购物', sub: '美妆护肤', title: '修护精华面霜', amt: '-¥299.00' },
    { icon: 'pet', cat: '日用', sub: '商超采买', title: '猫咪冻干主粮', amt: '-¥128.00' },
  ];

  let activeTab = 'boutique';
  let activeCat = 'all';
  let activeTone = 'all';
  let onlyFreeOrUnlocked = false;
  let searchQuery = '';
  let activeSampleIdx = 0;
  let previewContext = { id: 'theme-2', current: 'theme-2', scene: 'home', locked: false, themes: null };
  let lastListState = { current: 'theme-2', vip: false, themes: null };
  let bound = false;

  function escHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function readStorage(key, fallback = '') {
    try { return localStorage.getItem(key) || fallback; } catch (_) { return fallback; }
  }
  function writeStorage(key, val) {
    try { localStorage.setItem(key, val); } catch (_) {}
  }

  const BESPOKE_MASCOT_OVERRIDES = new Set();

  function shortFilmName(tid, rawTitle) {
    const clean = String(rawTitle || tid)
      .replace(/[A-Za-z0-9Éé]+/g, '')
      .replace(/\s+/g, '')
      .split(/[·｜|]/)[0];
    if (clean.includes('与') && clean.indexOf('与') >= 2 && clean.indexOf('与') <= 4) {
      return clean.slice(0, clean.indexOf('与'));
    }
    if (clean.includes('的') && clean.indexOf('的') >= 2 && clean.indexOf('的') <= 4) {
      return clean.slice(0, clean.indexOf('的'));
    }
    return clean.slice(0, 4) || rawTitle.slice(0, 4);
  }

  function themeEntryMeta(themeId, packOrigImg = '') {
    if (FLAGSHIP_META[themeId]) {
      const f = FLAGSHIP_META[themeId];
      return {
        cat: 'all',
        tone: themeId === 'theme-2' ? 'warm' : 'cool',
        stage: themeId === 'theme-2' ? 'peach' : 'aqua',
        tag: '旗舰底座',
        mascotSrc: f.mascot,
        badge: f.tag,
        kw: f.title + ' ' + f.desc,
        dots: f.beads.slice(0, 3),
      };
    }
    const row = THEME_CATALOG[themeId];
    const rootPrefix = `themes/${themeId}/`;
    if (row) {
      const preferredMascot = (!BESPOKE_MASCOT_OVERRIDES.has(themeId) && packOrigImg)
        ? packOrigImg
        : (rootPrefix + row[4]);
      return {
        cat: row[0],
        tone: row[1],
        stage: row[2],
        tag: row[3],
        mascotSrc: preferredMascot,
        badge: row[5],
        kw: row[6],
        dots: [row[7], row[8], row[9]],
      };
    }
    return {
      cat: 'cute',
      tone: 'warm',
      stage: 'peach',
      tag: '精绘装扮',
      mascotSrc: packOrigImg || `${rootPrefix}assets/objects/books.webp`,
      badge: '',
      kw: '',
      dots: ['#fa6552', '#88c9a8', '#8ab8e8'],
    };
  }

  function openTab(tabName) {
    const valid = new Set(['boutique', 'widgets', 'details']);
    activeTab = valid.has(tabName) ? tabName : 'boutique';
    const root = document.getElementById('themes');
    if (!root) return;
    root.querySelectorAll('[data-studio-tab]').forEach(btn => {
      const on = btn.dataset.studioTab === activeTab;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', String(on));
    });
    root.querySelectorAll('[data-studio-panel]').forEach(panel => {
      panel.hidden = panel.dataset.studioPanel !== activeTab;
    });
    const searchBtn = document.getElementById('t2-top-search-btn');
    const widgetTopBtn = document.getElementById('t2-open-widget-sheet');
    if (searchBtn) searchBtn.hidden = activeTab !== 'boutique';
    if (widgetTopBtn) widgetTopBtn.hidden = activeTab !== 'widgets';
    if (activeTab === 'widgets') {
      refreshWidgetGallery();
    }
  }

  function currentAura() {
    const raw = readStorage(AURA_KEY, 'peach');
    return VALID_AURAS.has(raw) ? raw : 'peach';
  }

  function applyAura(aura, announce = false) {
    const next = VALID_AURAS.has(aura) ? aura : 'peach';
    writeStorage(AURA_KEY, next);
    if (next === 'peach') delete document.documentElement.dataset.t2Aura;
    else document.documentElement.dataset.t2Aura = next;
    syncAuraButtons(next);
    if (announce && typeof notify === 'function') {
      notify(`顶栏气色已切换为「${AURA_NAMES[next]}」`);
    }
  }

  function syncAuraButtons(active = currentAura()) {
    const root = document.getElementById('themes');
    if (!root) return;
    root.querySelectorAll('.t2-aura-pill[data-aura]').forEach(btn => {
      const isOn = btn.dataset.aura === active;
      btn.classList.toggle('is-active', isOn);
      btn.setAttribute('aria-pressed', String(isOn));
    });
  }

  function currentFinish() {
    const raw = readStorage(FINISH_KEY, 'aqua');
    const legacy = { klein: 'aqua', graphite: 'pearl', glacier: 'kelp', signal: 'coral' };
    const mapped = legacy[raw] || raw;
    return VALID_FINISHES.has(mapped) ? mapped : 'aqua';
  }

  function applyFinish(finish, announce = false) {
    const next = VALID_FINISHES.has(finish) ? finish : 'aqua';
    writeStorage(FINISH_KEY, next);
    if (next === 'aqua') delete document.documentElement.dataset.t3Finish;
    else document.documentElement.dataset.t3Finish = next;
    syncFinishButtons(next);
    if (announce && typeof notify === 'function') {
      notify(`琉璃光感已切换为「${FINISH_NAMES[next]}」`);
    }
  }

  function syncFinishButtons(active = currentFinish()) {
    const root = document.getElementById('themes');
    if (!root) return;
    root.querySelectorAll('.t3-finish-pill[data-finish]').forEach(btn => {
      const isOn = btn.dataset.finish === active;
      btn.classList.toggle('is-active', isOn);
      btn.setAttribute('aria-pressed', String(isOn));
    });
  }

  function isComfortLarge() {
    return readStorage(FONT_KEY, 'standard') === 'large';
  }

  function applyFontComfort(mode, announce = false) {
    const large = mode === 'large';
    writeStorage(FONT_KEY, large ? 'large' : 'standard');
    const sysScale = Number(window.__systemFontScale) || 1;
    if (document.body) {
      document.body.classList.toggle('large-text', large || sysScale >= 1.4);
    }
    syncFontButtons();
    if (announce && typeof notify === 'function') {
      notify(large ? '已开启舒适大字排版' : '已恢复标准字号排版');
    }
  }

  function syncFontButtons() {
    const wrap = document.getElementById('t2-font-comfort');
    if (!wrap) return;
    const large = isComfortLarge();
    wrap.querySelectorAll('button[data-font-mode]').forEach(btn => {
      const on = (btn.dataset.fontMode === 'large') === large;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', String(on));
    });
  }

  function syncHapticsSwitch() {
    const sw = document.getElementById('t2-studio-haptics-switch');
    if (!sw || !window.LedgerHaptics) return;
    sw.setAttribute('aria-checked', String(!!window.LedgerHaptics.enabled()));
  }

  function assetsBase() {
    return window.LedgerThemes?.asset?.('') || 'themes/theme-2/assets/';
  }

  function iconApi() {
    return typeof ThemeTwoCategoryIcons !== 'undefined' ? ThemeTwoCategoryIcons : null;
  }

  function renderStickerSample(idx) {
    activeSampleIdx = Math.max(0, Math.min(STICKER_SAMPLES.length - 1, Number(idx) || 0));
    const sample = STICKER_SAMPLES[activeSampleIdx];
    const shelf = document.getElementById('t2-sticker-shelf');
    if (shelf) {
      shelf.querySelectorAll('.t2-sticker-item[data-sticker-sample]').forEach(btn => {
        const on = Number(btn.dataset.stickerSample) === activeSampleIdx;
        btn.classList.toggle('is-selected', on);
        btn.setAttribute('aria-pressed', String(on));
      });
    }
    const iconSrc = `${assetsBase()}category-icons/${sample.icon}.png`;
    const rpImg = document.getElementById('t2-rp-img');
    const rpTitle = document.getElementById('t2-rp-title');
    const rpSub = document.getElementById('t2-rp-sub');
    const rpAmt = document.getElementById('t2-rp-amt');
    if (rpImg) rpImg.src = iconSrc;
    if (rpTitle) rpTitle.textContent = sample.title;
    if (rpSub) rpSub.textContent = `实时预览 · ${sample.cat} / ${sample.sub}`;
    if (rpAmt) rpAmt.textContent = sample.amt;
  }

  function refreshWidgetGallery() {
    const grid = document.getElementById('t2-w-heat-grid');
    if (!grid) return;

    const fallbackPattern = [
      'm','m','p','m','m','m','p',
      'm','m','m','c','m','m','m',
      'p','m','m','m','p','m','m',
      'm','p','m','','','','',
    ];

    try {
      const hasLive = typeof records !== 'undefined' && Array.isArray(records) && records.length > 0;
      if (!hasLive) {
        grid.innerHTML = fallbackPattern.map(k => `<i class="t2-hm-cell${k ? ' is-' + k : ''}"></i>`).join('');
        return;
      }

      const now = new Date();
      const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const pad = n => String(n).padStart(2, '0');
      const todayKey = `${ym}-${pad(now.getDate())}`;
      const posted = records.filter(r => r && r.state === 'POSTED' && r.direction === 'EXPENSE');
      const monthExp = posted.filter(r => typeof localMonth === 'function' && localMonth(r.occurredAt) === ym);
      const todayExp = monthExp.filter(r => typeof localTime === 'function' && localTime(r.occurredAt).slice(0, 10) === todayKey);

      const totalMonthCents = monthExp.reduce((s, r) => s + (Number(r.amountCents || r.cents || 0) || 0), 0);
      const totalTodayCents = todayExp.reduce((s, r) => s + (Number(r.amountCents || r.cents || 0) || 0), 0);

      let budgetCents = 0;
      try {
        if (window.LedgerNative?.monthlyBudgetSummary) {
          const b = JSON.parse(window.LedgerNative.monthlyBudgetSummary(ym));
          budgetCents = Number(b?.totalBudgetCents || b?.budgetCents || 0) || 0;
        }
      } catch (_) {}

      const fmtIntDec = cents => {
        const v = Math.max(0, Math.round(cents)) / 100;
        const [whole, dec] = v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).split('.');
        return { whole, dec };
      };

      const monthLabelEl = document.getElementById('t2-w-month-label');
      const paceBadgeEl = document.getElementById('t2-w-pace-badge');
      const remainNumEl = document.getElementById('t2-w-remain-num');
      const subLineEl = document.getElementById('t2-w-sub-line');
      const progBarEl = document.getElementById('t2-w-prog-bar');

      const mNum = now.getMonth() + 1;
      if (budgetCents > 0) {
        const rem = Math.max(0, budgetCents - totalMonthCents);
        const pct = Math.min(100, Math.round((totalMonthCents / budgetCents) * 100));
        const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
        const remDays = Math.max(1, daysInMonth - now.getDate() + 1);
        const safeDaily = Math.round(rem / remDays / 100);
        const parts = fmtIntDec(rem);
        if (monthLabelEl) monthLabelEl.textContent = `${mNum}月剩余可花`;
        if (paceBadgeEl) paceBadgeEl.textContent = pct <= 80 ? '稳健' : '留意';
        if (remainNumEl) remainNumEl.innerHTML = `¥${parts.whole}<small>.${parts.dec}</small>`;
        if (subLineEl) subLineEl.innerHTML = `今日安心花 <strong>¥${safeDaily}</strong> · 已用 ${pct}%`;
        if (progBarEl) progBarEl.style.width = `${Math.max(6, pct)}%`;
      } else {
        const parts = fmtIntDec(totalMonthCents);
        if (monthLabelEl) monthLabelEl.textContent = `${mNum}月累计支出`;
        if (paceBadgeEl) paceBadgeEl.textContent = `${monthExp.length}笔`;
        if (remainNumEl) remainNumEl.innerHTML = `¥${parts.whole}<small>.${parts.dec}</small>`;
        if (subLineEl) subLineEl.innerHTML = `点按可设月预算 · <span class="t2-nowrap">实时同步</span>`;
        if (progBarEl) progBarEl.style.width = monthExp.length ? '46%' : '14%';
      }

      const byDay = new Map();
      monthExp.forEach(r => {
        const d = Number(localTime(r.occurredAt).slice(8, 10));
        if (d >= 1 && d <= 31) byDay.set(d, (byDay.get(d) || 0) + (Number(r.amountCents || r.cents || 0) || 0));
      });
      const todayDate = now.getDate();
      let zeroCount = 0;
      const cells = [];
      for (let d = 1; d <= 28; d++) {
        if (d > todayDate) {
          cells.push('');
        } else {
          const c = byDay.get(d) || 0;
          if (c === 0) { zeroCount++; cells.push('m'); }
          else if (c < 15000) cells.push('p');
          else cells.push('c');
        }
      }
      grid.innerHTML = cells.map(k => `<i class="t2-hm-cell${k ? ' is-' + k : ''}"></i>`).join('');
      const zeroEl = document.getElementById('t2-w-zero-days');
      if (zeroEl) zeroEl.textContent = `${zeroCount}天零花`;

      const todayCapEl = document.getElementById('t2-w-today-cap');
      const todayAmtEl = document.getElementById('t2-w-today-amt');
      const todayNameEl = document.getElementById('t2-w-today-name');
      const todayLastEl = document.getElementById('t2-w-today-last');
      const todayIcoEl = document.getElementById('t2-w-today-ico');

      const tParts = fmtIntDec(totalTodayCents);
      if (todayCapEl) todayCapEl.textContent = `今日支出 · ${todayExp.length}笔`;
      if (todayAmtEl) todayAmtEl.textContent = `¥${tParts.whole}.${tParts.dec}`;
      const latest = todayExp[0] || monthExp[0];
      if (latest) {
        const latestAmt = ((Number(latest.amountCents || latest.cents || 0) || 0) / 100).toFixed(1);
        if (todayNameEl) todayNameEl.textContent = String(latest.merchant || latest.category || '日常消费').slice(0, 6);
        if (todayLastEl) todayLastEl.textContent = `-${latestAmt}`;
        if (todayIcoEl && typeof ThemeTwoCategoryIcons !== 'undefined' && ThemeTwoCategoryIcons.source) {
          todayIcoEl.src = ThemeTwoCategoryIcons.source(latest.category || '餐饮', 'expense');
        }
      }
    } catch (_) {
      grid.innerHTML = fallbackPattern.map(k => `<i class="t2-hm-cell${k ? ' is-' + k : ''}"></i>`).join('');
    }
  }

  function pinWidget(kind) {
    window.LedgerHaptics?.perform?.('confirm');
    const names = {
      budget: '月度预算与消费热力（4×2）',
      compact: '今日快记小方卡（2×2）',
      quicktap: '贴纸点按秒记（4×1）',
    };
    const label = names[kind] || names.budget;
    if (!window.LedgerNative?.requestPinThemeWidget) {
      if (typeof notify === 'function') notify(`请在手机桌面长按空白处添加「${label}」`);
      return;
    }
    try {
      const res = JSON.parse(window.LedgerNative.requestPinThemeWidget(kind));
      if (typeof closeSheet === 'function' && document.getElementById('sheet')?.open) closeSheet();
      if (res?.ok) {
        if (typeof notify === 'function') notify(`已唤起系统桌面添加：${label}`);
      } else if (typeof notify === 'function') {
        notify(res?.error || `请长按系统桌面空白处添加「${label}」`);
      }
    } catch (_) {
      if (typeof notify === 'function') notify(`请长按系统桌面空白处添加「${label}」`);
    }
  }

  function openWidgetPinSheet() {
    if (typeof showSheet !== 'function') {
      pinWidget('budget');
      return;
    }
    const base = assetsBase();
    showSheet('添加同款桌面小组件', `
      <div class="t2-widget-picker-sheet">
        <p class="t2-wps-lead">小组件自动跟随当前主题配色与分类贴纸更新，点按即可<span class="t2-nowrap">固定到系统桌面。</span></p>
        <div class="t2-wps-list">
          <button type="button" class="t2-wps-item" data-sheet-pin="budget">
            <span class="t2-wps-badge is-peach">4×2</span>
            <span class="t2-wps-copy">
              <strong>月度预算与消费热力</strong>
              <small>展示本月剩余可花、安心花与 <span class="t2-nowrap">28 天零花节律</span></small>
            </span>
            <span class="t2-wps-action">添加</span>
          </button>
          <button type="button" class="t2-wps-item" data-sheet-pin="compact">
            <span class="t2-wps-badge is-mint">2×2</span>
            <span class="t2-wps-copy">
              <strong>今日快记小方卡</strong>
              <small>查看今日支出与最近入账，<span class="t2-nowrap">右上角秒记一笔</span></small>
            </span>
            <span class="t2-wps-action">添加</span>
          </button>
          <button type="button" class="t2-wps-item" data-sheet-pin="quicktap">
            <span class="t2-wps-badge is-lav"><img src="${base}category-icons/coffee.png" alt=""/></span>
            <span class="t2-wps-copy">
              <strong>分类贴纸秒记坞</strong>
              <small>桌面直接点按三餐、咖啡、地铁等<span class="t2-nowrap">贴纸入账</span></small>
            </span>
            <span class="t2-wps-action">添加</span>
          </button>
        </div>
      </div>
    `, 't2-book-widget-pin');
    const sheet = document.getElementById('sheet');
    sheet?.querySelectorAll('[data-sheet-pin]').forEach(btn => {
      btn.onclick = () => pinWidget(btn.dataset.sheetPin);
    });
  }

  function defaultWidgetSkinForTheme(targetThemeId) {
    const cur = targetThemeId || LedgerThemes.current();
    const packId = cur.replace(/^theme-/, '').replaceAll('-', '_');
    if (Object.hasOwn(themePackWidgetSkins, packId)) return packId;
    const map = {
      'theme-3': 'nordic_titanium',
    };
    return map[cur] || 'classic_peach';
  }

  function openAllWidgetSkinsSheet() {
    const skinBar = document.getElementById('t2-widget-skin-bar');
    if (!skinBar || typeof showSheet !== 'function') return;
    const seen = new Set();
    const items = [];
    skinBar.querySelectorAll('[data-widget-skin]').forEach(btn => {
      const sid = btn.dataset.widgetSkin;
      if (!sid || seen.has(sid)) return;
      seen.add(sid);
      const label = btn.querySelector('span')?.textContent?.trim() || sid;
      const active = btn.getAttribute('aria-pressed') === 'true';
      const dotEl = btn.querySelector('.t2-w-skin-dot');
      const dotClass = dotEl ? dotEl.className : 't2-w-skin-dot';
      const dotStyle = dotEl?.getAttribute('style') || '';
      items.push({ sid, label, active, dotClass, dotStyle });
    });

    showSheet(`全部桌面微件皮肤（${items.length} 款）`, `
      <div class="t2-all-skins-sheet">
        <div class="t2-ass-search">
          <input type="search" id="t2-ass-input" placeholder="搜索微件名称（如：蜜桃、海盐、琉璃）" autocomplete="off"/>
        </div>
        <div class="t2-ass-grid" id="t2-ass-grid">
          ${items.map(it => `
            <button type="button" class="t2-ass-chip${it.active ? ' is-on' : ''}" data-pick-skin="${escHtml(it.sid)}" data-skin-label="${escHtml(it.label)}">
              <i class="${escHtml(it.dotClass)}" ${it.dotStyle ? `style="${escHtml(it.dotStyle)}"` : ''} aria-hidden="true"></i>
              <span>${escHtml(it.label)}</span>
            </button>
          `).join('')}
        </div>
      </div>
    `, 't2-book-widget-pin');

    const sheet = document.getElementById('sheet');
    const input = sheet?.querySelector('#t2-ass-input');
    const grid = sheet?.querySelector('#t2-ass-grid');
    input?.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      grid?.querySelectorAll('[data-pick-skin]').forEach(el => {
        const match = !q || el.dataset.skinLabel.toLowerCase().includes(q) || el.dataset.pickSkin.toLowerCase().includes(q);
        el.hidden = !match;
      });
    });
    grid?.addEventListener('click', ev => {
      const target = ev.target.closest('[data-pick-skin]');
      if (!target) return;
      const sid = target.dataset.pickSkin;
      if (typeof closeSheet === 'function') closeSheet();
      const orig = skinBar.querySelector(`[data-widget-skin="${sid}"]`);
      orig?.click();
    });
  }

  function themeOrder(themeId) {
    const n = window.LedgerThemes?.orderOf?.(themeId);
    return Number.isInteger(n) && n > 0 ? n : 9999;
  }

  function orderBadgeText(order) {
    return Number.isInteger(order) && order > 0 && order < 9999 ? `#${order}` : '';
  }

  function buildFlagshipCardDom(card, id, current, showVipLock, theme) {
    const meta = FLAGSHIP_META[id];
    const order = theme?.order ?? themeOrder(id);
    const numLabel = orderBadgeText(order);
    const isCurrent = id === current;
    const isGenuinelyFree = card.dataset.vipTheme ? card.dataset.vipTheme === 'false' : (id === 'theme-2');
    card.className = `theme-card t2-flagship-card ${meta.variant}${isCurrent ? ' is-active-theme' : ''}`;
    card.dataset.themeOrder = String(order);
    card.dataset.free = String(isGenuinelyFree);
    card.dataset.tone = id === 'theme-2' ? 'warm' : 'cool';
    card.dataset.searchText = `${meta.title} ${meta.desc} ${meta.tag} ${id} #${order} 主题${order} ${String(order).padStart(2, '0')} 旗舰 ${isGenuinelyFree ? '免费' : 'vip'}`.toLowerCase();
    card.innerHTML = `
      <div class="t2-fc-left">
        <div class="t2-fc-top">
          <div class="t2-fc-badges">
            ${numLabel ? `<span class="t2-fc-num" data-theme-num>${escHtml(numLabel)}</span>` : ''}
            <span class="t2-fc-badge is-wearing" data-theme-current ${isCurrent ? '' : 'hidden'}><i></i>当前穿戴</span>
            <span class="theme-vip-tag t2-fc-vip" data-theme-vip ${showVipLock ? '' : 'hidden'}>VIP 专属</span>
            <span class="t2-fc-badge" data-theme-available ${(isCurrent || showVipLock) ? 'hidden' : ''}>${escHtml(meta.tag)}</span>
            ${showVipLock ? `<span class="t2-fc-edition">${escHtml(meta.tag)}</span>` : ''}
          </div>
          <h3 class="t2-fc-title" data-theme-title>${escHtml(meta.title)}</h3>
          <p class="t2-fc-desc">${escHtml(meta.desc)}</p>
        </div>
        <div class="t2-fc-bottom">
          <span class="t2-fc-beads" aria-hidden="true">
            ${meta.beads.map(c => `<i style="background:${c}"></i>`).join('')}
          </span>
          <span class="t2-fc-cta">${isCurrent ? '使用中 · 预览 ›' : '试装 6 幕 ›'}</span>
        </div>
      </div>
      <div class="t2-fc-stage" aria-hidden="true">
        <span class="t2-fc-phone is-back"><img data-cover="ledger" src="${escHtml(theme?.preview?.ledger || '')}" alt="" loading="lazy"/></span>
        <span class="t2-fc-phone is-front"><img data-cover="home" src="${escHtml(theme?.preview?.home || '')}" alt="" loading="lazy"/></span>
        <img class="t2-fc-mascot" src="${escHtml(meta.mascot)}" alt="" loading="lazy"/>
      </div>
    `;
  }

  const ART_ONLY_THEMES = new Set();

  function buildPosterCardDom(card, id, titleText, current, showVipLock, theme) {
    const origImg = card.querySelector('img:not([data-cover])')?.getAttribute('src') || '';
    const meta = themeEntryMeta(id, origImg);
    const order = theme?.order ?? themeOrder(id);
    const numLabel = orderBadgeText(order);
    const isCurrent = id === current;
    const artOnly = ART_ONLY_THEMES.has(id);
    const homeSrc = theme?.preview?.home || `themes/${id}/previews/home.webp`;

    card.className = `theme-card t2-poster-card${isCurrent ? ' is-active-theme' : ''}`;
    card.dataset.themeOrder = String(order);
    card.dataset.cat = meta.cat;
    card.dataset.tone = meta.tone;
    const isGenuinelyFree = card.dataset.vipTheme ? card.dataset.vipTheme === 'false' : (!showVipLock && !lastListState.vip);
    card.dataset.free = String(isGenuinelyFree);
    card.dataset.searchText = `${titleText} ${meta.tag} ${meta.badge} ${meta.kw} ${id} #${order} 主题${order} ${String(order).padStart(2, '0')}`.toLowerCase();

    const customBadgeHtml = meta.badge && !isCurrent && !showVipLock
      ? `<span class="t2-poster-tag is-editorial">${escHtml(meta.badge)}</span>`
      : '';

    card.innerHTML = `
      <div class="t2-poster-stage is-stage-${escHtml(meta.stage)}${artOnly ? ' is-art-only' : ''}">
        <div class="t2-poster-badges">
          <span class="t2-poster-tag is-wearing" data-theme-current ${isCurrent ? '' : 'hidden'}><i></i>穿戴中</span>
          <span class="theme-vip-tag t2-poster-vip" data-theme-vip ${showVipLock ? '' : 'hidden'}>${escHtml(meta.badge || 'VIP 专属')}</span>
          <span class="t2-poster-tag is-avail" data-theme-available ${(isCurrent || showVipLock || customBadgeHtml) ? 'hidden' : ''}>可用</span>
          ${customBadgeHtml}
        </div>
        ${numLabel ? `<span class="t2-poster-num" data-theme-num>${escHtml(numLabel)}</span>` : ''}
        ${artOnly ? '' : `<div class="t2-poster-phone" aria-hidden="true"><img data-cover="home" src="${escHtml(homeSrc)}" alt="" loading="lazy" decoding="async"/></div>`}
        <img class="t2-poster-mascot" src="${escHtml(meta.mascotSrc)}" alt="" loading="lazy" decoding="async"/>
      </div>
      <div class="t2-poster-plaque">
        <strong class="t2-poster-title" data-theme-title>${escHtml(titleText)}</strong>
        <div class="t2-poster-meta">
          <span class="t2-poster-dots" aria-hidden="true">
            ${meta.dots.map(c => `<i style="background:${c}"></i>`).join('')}
            <b>${escHtml(meta.tag)}</b>
          </span>
          <span class="t2-poster-go${isCurrent ? ' is-on' : ''}">${isCurrent ? '使用中' : '试装 ›'}</span>
        </div>
      </div>
    `;

    const phoneImg = card.querySelector('.t2-poster-phone img');
    if (phoneImg) {
      phoneImg.onerror = () => {
        card.querySelector('.t2-poster-stage')?.classList.add('is-art-only');
      };
    }
    const mascotImg = card.querySelector('.t2-poster-mascot');
    if (mascotImg) {
      mascotImg.onerror = () => {
        mascotImg.src = `${assetsBase()}about-purse-clay.webp`;
      };
    }
  }

  function applyPosterFilters() {
    const list = document.getElementById('theme-list');
    if (!list) return;
    const grid = list.querySelector('#t2-poster-grid');
    if (!grid) return;

    const q = searchQuery.trim().toLowerCase();
    let visibleCount = 0;

    grid.querySelectorAll('.t2-poster-card').forEach(card => {
      const catOk = activeCat === 'all' || card.dataset.cat === activeCat;
      const toneOk = activeTone === 'all'
        ? true
        : activeTone === 'unlocked'
          ? card.dataset.free === 'true'
          : card.dataset.tone === activeTone;
      const freeOk = !onlyFreeOrUnlocked || card.dataset.free === 'true';
      const searchOk = !q || (card.dataset.searchText || '').includes(q);
      const show = catOk && toneOk && freeOk && searchOk;
      card.hidden = !show;
      if (show) visibleCount++;
    });

    const flagshipWrap = list.querySelector('#t2-flagship-wrap');
    let flagshipVisible = 0;
    if (flagshipWrap) {
      const hideForCat = activeCat !== 'all';
      flagshipWrap.querySelectorAll('.t2-flagship-card').forEach(card => {
        const toneOk = activeTone === 'all'
          ? true
          : activeTone === 'unlocked'
            ? card.dataset.free === 'true'
            : card.dataset.tone === activeTone;
        const freeOk = !onlyFreeOrUnlocked || card.dataset.free === 'true';
        const searchOk = !q || (card.dataset.searchText || '').includes(q);
        const show = !hideForCat && toneOk && freeOk && searchOk;
        card.hidden = !show;
        if (show) flagshipVisible++;
      });
      flagshipWrap.hidden = flagshipVisible === 0;
      const dotsWrap = flagshipWrap.querySelector('#t2-flagship-dots');
      if (dotsWrap) dotsWrap.hidden = flagshipVisible <= 1;
    }

    const filtering = Boolean(q) || activeCat !== 'all' || activeTone !== 'all' || onlyFreeOrUnlocked;
    const totalVisible = visibleCount + flagshipVisible;

    const countEl = list.querySelector('#t2-poster-count');
    if (countEl) {
      countEl.textContent = filtering
        ? `筛选 ${totalVisible} 款`
        : `共 ${visibleCount} 款`;
    }

    const emptyEl = list.querySelector('#t2-poster-empty');
    if (emptyEl) emptyEl.hidden = totalVisible > 0;

    list.querySelectorAll('[data-cat-pill]').forEach(btn => {
      const on = btn.dataset.catPill === activeCat;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    list.querySelectorAll('[data-tone-pill]').forEach(btn => {
      const on = btn.dataset.tonePill === activeTone;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    const freeChip = list.querySelector('#t2-filter-free-btn');
    if (freeChip) {
      freeChip.classList.toggle('is-on', onlyFreeOrUnlocked);
      freeChip.setAttribute('aria-pressed', String(onlyFreeOrUnlocked));
    }
    const clearBtn = list.querySelector('#t2-theme-search-clear');
    if (clearBtn) clearBtn.hidden = !searchQuery;
  }

  function updateWardrobeBar(current, themes) {
    const titleEl = document.getElementById('t2-wb-title');
    const imgEl = document.getElementById('t2-wb-img');
    const auraBar = document.getElementById('t2-wardrobe-aura');
    const finishBar = document.getElementById('t2-wardrobe-finish');

    const curTitle = FLAGSHIP_META[current]?.title || themes?.get?.(current)?.title || current;
    if (titleEl) titleEl.textContent = curTitle;
    if (imgEl) {
      const meta = themeEntryMeta(current);
      imgEl.src = meta.mascotSrc;
      imgEl.onerror = () => { imgEl.src = `${assetsBase()}about-purse-clay.webp`; };
    }
    if (auraBar) auraBar.hidden = current !== 'theme-2';
    if (finishBar) finishBar.hidden = current !== 'theme-3';
  }

  function syncList(payload) {
    if (!LedgerThemes.isExtended()) return;
    const list = document.getElementById('theme-list');
    if (!list) return;

    const cur = payload?.current || LedgerThemes.current();
    const vip = Boolean(payload?.vip);
    const themes = payload?.themes || lastListState.themes;
    lastListState = { current: cur, vip, themes };

    const totalCount = themes?.size || 2;
    const tabCountEl = document.getElementById('t2-tab-theme-count');
    if (tabCountEl) tabCountEl.textContent = String(totalCount);

    updateWardrobeBar(cur, themes);

    const rawCards = [...list.querySelectorAll(':scope > .theme-card')];
    if (!rawCards.length) return;

    const cardById = new Map(rawCards.map(c => [c.dataset.theme, c]));
    const flagshipOrder = ['theme-2', 'theme-3']
      .filter(fid => cardById.has(fid))
      .sort((a, b) => themeOrder(a) - themeOrder(b));

    const flagshipWrap = document.createElement('div');
    flagshipWrap.className = 't2-flagship-wrap';
    flagshipWrap.id = 't2-flagship-wrap';
    flagshipWrap.innerHTML = `
      <div class="t2-sec-head t2-boutique-sec-head">
        <div class="t2-sec-head-left">
          <h2 class="t2-boutique-h2">殿堂旗舰底座</h2>
          <span class="t2-sec-sub">全站 26 页独立架构</span>
        </div>
        <span class="t2-carousel-dots" id="t2-flagship-dots" aria-hidden="true">${flagshipOrder.map((_, idx) => `<i${idx === 0 ? ' class="is-on"' : ''}></i>`).join('')}</span>
      </div>
      <div class="t2-flagship-track" id="t2-flagship-track"></div>
    `;
    const flagshipTrack = flagshipWrap.querySelector('#t2-flagship-track');

    for (const fid of flagshipOrder) {
      const card = cardById.get(fid);
      if (!card) continue;
      const showVipLock = !card.querySelector('[data-theme-vip]')?.hidden;
      buildFlagshipCardDom(card, fid, cur, showVipLock, themes?.get?.(fid));
      flagshipTrack.append(card);
      cardById.delete(fid);
    }

    flagshipTrack.addEventListener('scroll', () => {
      const dots = flagshipWrap.querySelectorAll('#t2-flagship-dots i');
      if (!dots.length) return;
      const idx = Math.min(dots.length - 1, Math.max(0, Math.round(flagshipTrack.scrollLeft / 260)));
      dots.forEach((d, i) => d.classList.toggle('is-on', i === idx));
    }, { passive: true });

    // Count categories for pill badges
    const catCounts = { all: cardById.size, cute: 0, game: 0, anime: 0, guofeng: 0, cinema: 0, forest: 0 };
    for (const [tid] of cardById) {
      const c = themeEntryMeta(tid).cat;
      if (catCounts[c] !== undefined) catCounts[c]++;
    }

    const discoveryEl = document.createElement('div');
    discoveryEl.className = 't2-discovery-bar';
    discoveryEl.innerHTML = `
      <div class="t2-search-row">
        <label class="t2-search-box" for="t2-theme-search">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input type="search" id="t2-theme-search" placeholder="搜索主题名或色系…" value="${escHtml(searchQuery)}" autocomplete="off"/>
          <button type="button" class="t2-search-clear" id="t2-theme-search-clear" aria-label="清空搜索" ${searchQuery ? '' : 'hidden'}>×</button>
        </label>
        <button type="button" class="t2-filter-chip${onlyFreeOrUnlocked ? ' is-on' : ''}" id="t2-filter-free-btn" aria-pressed="${onlyFreeOrUnlocked}">仅看免费</button>
      </div>
      <div class="t2-cat-rail" id="t2-cat-rail" role="group" aria-label="主题审美与IP分类">
        ${CATEGORIES.map(([key, label]) => `
          <button type="button" class="t2-cat-pill${activeCat === key ? ' is-on' : ''}" data-cat-pill="${key}" aria-pressed="${activeCat === key}">
            ${CAT_ICONS[key] || ''}
            <span>${label}</span>
            ${key !== 'all' ? `<em>${catCounts[key]}</em>` : ''}
          </button>
        `).join('')}
      </div>
      <div class="t2-subfilter-row">
        <div class="t2-swatch-filters" role="group" aria-label="色系与状态筛选">
          <button type="button" class="t2-sf-tag" data-tone-pill="all" aria-pressed="true">综合推荐</button>
          <button type="button" class="t2-sf-tag" data-tone-pill="warm" aria-pressed="false">奶油暖色</button>
          <button type="button" class="t2-sf-tag" data-tone-pill="cool" aria-pressed="false">森系清透</button>
          <button type="button" class="t2-sf-tag" data-tone-pill="gold" aria-pressed="false">流金复古</button>
        </div>
        <span class="t2-poster-count" id="t2-poster-count"></span>
      </div>
    `;

    // Order poster cards automatically by 1-based canonical theme order (theme-4=#3 ... #107)
    const sortedExtended = [...cardById.entries()].sort(([a], [b]) => {
      const oa = themeOrder(a);
      const ob = themeOrder(b);
      return oa !== ob ? oa - ob : a.localeCompare(b);
    });

    const gridEl = document.createElement('div');
    gridEl.className = 't2-poster-grid';
    gridEl.id = 't2-poster-grid';

    for (const [tid, card] of sortedExtended) {
      const titleText = card.querySelector('[data-theme-title]')?.textContent?.trim() || themes?.get?.(tid)?.title || tid;
      const showVipLock = !card.querySelector('[data-theme-vip]')?.hidden;
      buildPosterCardDom(card, tid, titleText, cur, showVipLock, themes?.get?.(tid));
      gridEl.append(card);
    }

    const emptyEl = document.createElement('div');
    emptyEl.className = 't2-poster-empty';
    emptyEl.id = 't2-poster-empty';
    emptyEl.hidden = true;
    emptyEl.innerHTML = `
      <p>没有找到匹配的装扮主题</p>
      <button type="button" class="t2-reset-filter-btn" id="t2-reset-filters">清空搜索与筛选条件</button>
    `;

    list.replaceChildren(flagshipWrap, discoveryEl, gridEl, emptyEl);

    // Bind discovery controls
    const searchInput = discoveryEl.querySelector('#t2-theme-search');
    const clearBtn = discoveryEl.querySelector('#t2-theme-search-clear');
    const freeBtn = discoveryEl.querySelector('#t2-filter-free-btn');

    searchInput?.addEventListener('input', () => {
      searchQuery = searchInput.value;
      applyPosterFilters();
    });
    clearBtn?.addEventListener('click', () => {
      searchQuery = '';
      if (searchInput) {
        searchInput.value = '';
        searchInput.focus();
      }
      applyPosterFilters();
    });
    freeBtn?.addEventListener('click', () => {
      window.LedgerHaptics?.perform?.('tick');
      onlyFreeOrUnlocked = !onlyFreeOrUnlocked;
      applyPosterFilters();
    });
    discoveryEl.querySelectorAll('[data-cat-pill]').forEach(btn => {
      btn.onclick = () => {
        window.LedgerHaptics?.perform?.('step');
        activeCat = btn.dataset.catPill;
        applyPosterFilters();
      };
    });
    discoveryEl.querySelectorAll('[data-tone-pill]').forEach(btn => {
      btn.onclick = () => {
        window.LedgerHaptics?.perform?.('tick');
        activeTone = btn.dataset.tonePill;
        applyPosterFilters();
      };
    });
    emptyEl.querySelector('#t2-reset-filters')?.addEventListener('click', () => {
      activeCat = 'all';
      activeTone = 'all';
      onlyFreeOrUnlocked = false;
      searchQuery = '';
      if (searchInput) searchInput.value = '';
      applyPosterFilters();
    });

    syncAuraButtons();
    syncFinishButtons();
    applyPosterFilters();
  }

  function renderPreviewFilmstrip(activeId, themes) {
    const strip = document.getElementById('t2-preview-filmstrip');
    if (!strip || !themes) return;

    const activeMeta = themeEntryMeta(activeId);
    const targetCat = activeMeta.cat;

    // Pick peers from the same aesthetic category (or flagship peers if flagship)
    let pool;
    if (FLAGSHIP_META[activeId]) {
      pool = ['theme-2', 'theme-3'].filter(tid => themes.has(tid));
    } else {
      const sameCat = [...themes.keys()]
        .filter(tid => !FLAGSHIP_META[tid] && themeEntryMeta(tid).cat === targetCat)
        .sort((a, b) => themeOrder(a) - themeOrder(b));
      if (!sameCat.includes(activeId)) sameCat.unshift(activeId);
      const pos = sameCat.indexOf(activeId);
      const start = Math.max(0, Math.min(pos - 1, sameCat.length - 5));
      pool = sameCat.slice(start, start + 5);
    }

    strip.innerHTML = pool.slice(0, 5).map(tid => {
      const meta = themeEntryMeta(tid);
      const rawTitle = FLAGSHIP_META[tid]?.title || themes.get(tid)?.title || tid;
      const shortName = shortFilmName(tid, rawTitle);
      const isOn = tid === activeId;
      return `
        <button type="button" class="t2-film-item${isOn ? ' is-on' : ''}" data-film-theme="${escHtml(tid)}" aria-pressed="${isOn}">
          <span class="t2-film-thumb"><img src="${escHtml(meta.mascotSrc)}" alt="" loading="lazy"/></span>
          <span class="t2-film-name">${escHtml(shortName)}</span>
        </button>
      `;
    }).join('');

    strip.querySelectorAll('.t2-film-thumb img').forEach(img => {
      img.onerror = () => { img.src = `${assetsBase()}about-purse-clay.webp`; };
    });
  }

  function syncPreview({ id, current, scene, locked, theme, themes }) {
    if (!LedgerThemes.isExtended()) return;
    previewContext = { id, current, scene, locked, themes };
    const screen = document.getElementById('theme-preview');
    if (screen) screen.dataset.previewTheme = id;

    const altBadge = document.getElementById('t2-preview-alt-badge');
    if (altBadge) {
      altBadge.hidden = id === current;
      const entryMeta = themeEntryMeta(id);
      altBadge.textContent = id === 'theme-2'
        ? '免费常驻'
        : (entryMeta.badge || (locked ? 'VIP 专属' : '可启用'));
    }

    const mascotBadge = document.getElementById('t2-preview-mascot-badge');
    const mascotImg = document.getElementById('t2-preview-mascot-img');
    if (mascotBadge && mascotImg) {
      const entryMeta = themeEntryMeta(id);
      mascotBadge.hidden = false;
      mascotImg.src = entryMeta.mascotSrc;
      mascotImg.onerror = () => { mascotBadge.hidden = true; };
    }

    const meta = (SCENE_META[id] || SCENE_META['theme-2'])[scene] || SCENE_META['theme-2'].home;
    const stepEl = document.getElementById('t2-scene-step');
    const descEl = document.getElementById('t2-scene-desc');
    if (stepEl) stepEl.textContent = meta[0];
    if (descEl) descEl.textContent = meta[1];

    const idx = Math.max(0, SCENE_ORDER.indexOf(scene));
    const prevIdx = (idx + SCENE_ORDER.length - 1) % SCENE_ORDER.length;
    const nextIdx = (idx + 1) % SCENE_ORDER.length;
    const prevBtn = document.getElementById('t2-peek-prev');
    const nextBtn = document.getElementById('t2-peek-next');
    const prevImg = document.getElementById('t2-peek-prev-img');
    const nextImg = document.getElementById('t2-peek-next-img');
    if (prevBtn && prevImg && theme?.preview) {
      prevBtn.hidden = false;
      prevImg.src = theme.preview[SCENE_ORDER[prevIdx]];
    }
    if (nextBtn && nextImg && theme?.preview) {
      nextBtn.hidden = false;
      nextImg.src = theme.preview[SCENE_ORDER[nextIdx]];
    }

    renderPreviewFilmstrip(id, themes);

    const isCur = id === current;
    const statusWrap = document.getElementById('t2-dock-status-wrap');
    const syncWrap = document.getElementById('t2-sync-widget-wrap');
    const dockDot = document.getElementById('t2-dock-dot');
    const dockTitle = document.getElementById('t2-dock-title-text');
    const dockSub = document.getElementById('t2-dock-sub');
    const custBtn = document.getElementById('t2-preview-customize');

    if (statusWrap) statusWrap.hidden = !isCur;
    if (syncWrap) syncWrap.hidden = isCur;
    if (dockDot) dockDot.hidden = !isCur;
    if (dockTitle) dockTitle.textContent = isCur ? '当前正在使用该主题' : '切换后全站即时焕新';
    if (dockSub) {
      dockSub.textContent = isCur
        ? '全站 26 页 · 原生弹窗与小组件已同步'
        : '账本、预算与历史明细 100% 原样保留';
    }
    if (custBtn) {
      custBtn.hidden = !isCur;
      custBtn.textContent = LedgerThemes.isThemeThree() ? '去换琉璃标 ›' : '去换贴纸 ›';
    }
  }

  function stepPreviewScene(delta) {
    const idx = Math.max(0, SCENE_ORDER.indexOf(previewContext.scene));
    const nextIdx = (idx + delta + SCENE_ORDER.length) % SCENE_ORDER.length;
    window.LedgerThemeSettings?.selectScene?.(SCENE_ORDER[nextIdx]);
  }

  function bindOnce() {
    if (bound || !LedgerThemes.isExtended()) return;
    const pageEl = document.getElementById('themes');
    if (!pageEl) return;
    bound = true;

    if (LedgerThemes.isThemeThree()) {
      applyFinish(currentFinish(), false);
      const stTitle = document.getElementById('t2-sticker-title');
      const rpChangeEl = document.getElementById('t2-rp-change');
      if (stTitle) stTitle.textContent = '分类琉璃摆件工坊';
      if (rpChangeEl) rpChangeEl.textContent = '换琉璃标 ›';
    } else {
      applyAura(currentAura(), false);
    }
    applyFontComfort(isComfortLarge() ? 'large' : 'standard', false);
    syncHapticsSwitch();
    renderStickerSample(0);

    // Sub-module 3-tab switching
    const tabsWrap = document.getElementById('t2-studio-tabs');
    tabsWrap?.addEventListener('click', ev => {
      const btn = ev.target.closest('[data-studio-tab]');
      if (!btn) return;
      window.LedgerHaptics?.perform?.('step');
      openTab(btn.dataset.studioTab);
    });

    // Top-right search shortcut in Boutique tab
    const topSearchBtn = document.getElementById('t2-top-search-btn');
    if (topSearchBtn) {
      topSearchBtn.onclick = () => {
        openTab('boutique');
        const input = document.getElementById('t2-theme-search');
        if (input) {
          input.scrollIntoView({ behavior: 'smooth', block: 'center' });
          input.focus();
        }
      };
    }

    // Wardrobe aura & finish mood controls
    pageEl.querySelectorAll('.t2-aura-pill[data-aura]').forEach(btn => {
      btn.onclick = event => {
        event.stopPropagation();
        window.LedgerHaptics?.perform?.('step');
        applyAura(btn.dataset.aura, true);
      };
    });
    pageEl.querySelectorAll('.t3-finish-pill[data-finish]').forEach(btn => {
      btn.onclick = event => {
        event.stopPropagation();
        window.LedgerHaptics?.perform?.('step');
        applyFinish(btn.dataset.finish, true);
      };
    });

    const openTop = document.getElementById('t2-open-preview-top');
    if (openTop) {
      openTop.onclick = () => {
        window.LedgerHaptics?.perform?.('light');
        window.LedgerThemeSettings?.openPreview?.(LedgerThemes.current(), 'home');
      };
    }

    const openAllStickers = document.getElementById('t2-open-sticker-all');
    if (openAllStickers) {
      openAllStickers.onclick = () => {
        window.LedgerHaptics?.perform?.('light');
        iconApi()?.showManager?.('expense');
      };
    }

    const shelf = document.getElementById('t2-sticker-shelf');
    if (shelf) {
      shelf.addEventListener('click', event => {
        const sampleBtn = event.target.closest('[data-sticker-sample]');
        if (sampleBtn) {
          window.LedgerHaptics?.perform?.('tick');
          renderStickerSample(Number(sampleBtn.dataset.stickerSample));
        }
      });
    }

    const openSamplePicker = () => {
      window.LedgerHaptics?.perform?.('light');
      const sample = STICKER_SAMPLES[activeSampleIdx] || STICKER_SAMPLES[0];
      const icons = iconApi();
      if (icons?.openStickerPicker) {
        icons.openStickerPicker('expense', sample.cat);
      } else {
        icons?.showManager?.('expense');
      }
    };
    const diyBtn = document.getElementById('t2-sticker-diy');
    const rpChange = document.getElementById('t2-rp-change');
    if (diyBtn) diyBtn.onclick = openSamplePicker;
    if (rpChange) rpChange.onclick = openSamplePicker;

    const openWidgetSheetBtn = document.getElementById('t2-open-widget-sheet');
    if (openWidgetSheetBtn) openWidgetSheetBtn.onclick = openWidgetPinSheet;

    const skinBar = document.getElementById('t2-widget-skin-bar');
    const wallpaper = document.getElementById('t2-widget-wallpaper');
    const totalSkinsEl = document.getElementById('t2-widget-skin-total');
    if (skinBar) {
      // Remove fallback pills when the active theme's manifest injected its own bespoke swatch pill.
      const seenSkins = new Map();
      for (const btn of [...skinBar.querySelectorAll('[data-widget-skin]')]) {
        const sid = btn.dataset.widgetSkin;
        if (!sid) continue;
        const prev = seenSkins.get(sid);
        if (!prev) {
          seenSkins.set(sid, btn);
        } else if (prev.dataset.fallbackSkin === '1' && btn.dataset.fallbackSkin !== '1') {
          prev.remove();
          seenSkins.set(sid, btn);
        } else {
          btn.remove();
        }
      }
      if (totalSkinsEl) totalSkinsEl.textContent = String(seenSkins.size);
    }

    const openAllSkinsBtn = document.getElementById('t2-open-all-widget-skins');
    if (openAllSkinsBtn) openAllSkinsBtn.onclick = openAllWidgetSkinsSheet;

    const syncWidgetSw = document.getElementById('t2-widget-sync-switch');
    const isAutoSyncOn = () => readStorage(AUTO_WIDGET_KEY, '1') !== '0';
    if (syncWidgetSw) {
      syncWidgetSw.setAttribute('aria-checked', String(isAutoSyncOn()));
      syncWidgetSw.onclick = () => {
        const next = !isAutoSyncOn();
        writeStorage(AUTO_WIDGET_KEY, next ? '1' : '0');
        syncWidgetSw.setAttribute('aria-checked', String(next));
        window.LedgerHaptics?.perform?.('step');
        if (next) {
          const targetSkin = defaultWidgetSkinForTheme();
          const btn = skinBar?.querySelector(`[data-widget-skin="${targetSkin}"]`);
          btn?.click();
        }
      };
    }

    const syncWidgetSkinUi = (activeId, vipOn) => {
      if (wallpaper) wallpaper.dataset.previewSkin = activeId || 'classic_peach';
      if (wallpaper) {
        const pack = themePackWidgetSkins[activeId];
        wallpaper.toggleAttribute('data-widget-pack', !!pack);
        if (pack) {
          const art = new URL('themes/theme-' + activeId.replaceAll('_', '-') + '/assets/', document.baseURI).href;
          wallpaper.style.setProperty('--wr-paper', pack[1]);
          wallpaper.style.setProperty('--wr-accent', pack[2]);
          for (const part of ['mark', 'add', 'voice'])
            wallpaper.style.setProperty('--wr-' + part, `url("${art}objects/widget-${part}.webp")`);
          for (const key of ['dining', 'coffee', 'metro', 'online'])
            wallpaper.style.setProperty('--wr-' + key, `url("${art}category-icons/${key}.png")`);
        }
      }
      skinBar?.querySelectorAll('[data-widget-skin]').forEach(btn => {
        const sid = btn.dataset.widgetSkin;
        btn.setAttribute('aria-pressed', String(sid === activeId));
        const vipBadge = btn.querySelector('.t2-w-skin-vip');
        if (vipBadge) vipBadge.hidden = !!vipOn;
      });
    };

    const isVipNow = () => {
      if (window.LedgerVip?.isActive?.()) return true;
      try {
        return !!(window.LedgerNative?.cloudState && JSON.parse(window.LedgerNative.cloudState())?.vipActive);
      } catch (_) {
        return false;
      }
    };
    const refreshWidgetSkinFromNative = () => {
      try {
        if (window.LedgerNative?.widgetSkinState) {
          const st = JSON.parse(window.LedgerNative.widgetSkinState());
          if (st?.ok) {
            syncWidgetSkinUi(st.effectiveSkin || defaultWidgetSkinForTheme(), !!st.vipActive);
            return;
          }
        }
      } catch (_) {}
      syncWidgetSkinUi(defaultWidgetSkinForTheme(), isVipNow());
    };
    refreshWidgetSkinFromNative();

    if (skinBar) {
      skinBar.addEventListener('click', event => {
        const btn = event.target.closest('[data-widget-skin]');
        if (!btn) return;
        const targetSkin = btn.dataset.widgetSkin;
        const labelText = btn.querySelector('span')?.textContent || '限定皮肤';
        window.LedgerHaptics?.perform?.('step');
        syncWidgetSkinUi(targetSkin, Boolean(window.LedgerVip?.isActive?.()));
        if (!window.LedgerNative?.applyWidgetSkin) return;
        const applySkinNow = () => {
          try {
            const res = JSON.parse(window.LedgerNative.applyWidgetSkin(targetSkin));
            if (res?.vipRequired) {
              if (window.LedgerVip?.openPaywallSheet) {
                window.LedgerVip.openPaywallSheet({
                  perk: 'widget_skins',
                  previewNote: `你正在预览「${labelText}」软陶微件色系，解锁后手机桌面全部 3 款小组件将同步换新。`,
                  onUnlocked: applySkinNow,
                  origin: 'themes',
                });
                const sheetEl = document.getElementById('sheet');
                if (sheetEl) {
                  sheetEl.addEventListener('close', () => {
                    if (!isVipNow()) refreshWidgetSkinFromNative();
                  }, { once: true });
                } else {
                  refreshWidgetSkinFromNative();
                }
              } else {
                refreshWidgetSkinFromNative();
              }
              return;
            }
            if (res?.ok) {
              syncWidgetSkinUi(res.effectiveSkin || targetSkin, Boolean(window.LedgerVip?.isActive?.()));
              const friendly = (res.label && res.label !== targetSkin) ? res.label : labelText;
              if (typeof notify === 'function') notify(`桌面微件皮肤已切换为「${friendly}」`);
            } else {
              refreshWidgetSkinFromNative();
            }
          } catch (_) {
            refreshWidgetSkinFromNative();
          }
        };
        applySkinNow();
      });
    }
    window.LedgerLifecycle?.on?.('vip-account-changed', refreshWidgetSkinFromNative);

    pageEl.querySelectorAll('[data-pin-widget]').forEach(btn => {
      btn.onclick = () => pinWidget(btn.dataset.pinWidget);
    });

    const bentoCapsule = document.getElementById('t2-bento-capsule');
    if (bentoCapsule) {
      bentoCapsule.onclick = () => {
        window.LedgerHaptics?.perform?.('light');
        if (typeof openRecognitionSettings === 'function') openRecognitionSettings('themes');
      };
    }

    const bentoPoster = document.getElementById('t2-bento-poster');
    if (bentoPoster) {
      bentoPoster.onclick = () => {
        window.LedgerHaptics?.perform?.('light');
        if (window.LedgerAssetCfo?.openMonthlyReview) {
          window.LedgerAssetCfo.openMonthlyReview(null, 'themes');
        } else if (typeof go === 'function') {
          go('monthly-review');
        }
      };
    }

    const fontWrap = document.getElementById('t2-font-comfort');
    if (fontWrap) {
      fontWrap.addEventListener('click', event => {
        const btn = event.target.closest('button[data-font-mode]');
        if (!btn) return;
        window.LedgerHaptics?.perform?.('step');
        applyFontComfort(btn.dataset.fontMode, true);
      });
    }

    const hapSw = document.getElementById('t2-studio-haptics-switch');
    if (hapSw) {
      hapSw.onclick = () => {
        window.LedgerHaptics?.toggle?.();
        syncHapticsSwitch();
      };
    }

    window.LedgerLifecycle?.on?.('haptics', syncHapticsSwitch);
    window.LedgerLifecycle?.on?.('categoryIconsChanged', () => {
      renderStickerSample(activeSampleIdx);
      refreshWidgetGallery();
    });

    const prevPeek = document.getElementById('t2-peek-prev');
    const nextPeek = document.getElementById('t2-peek-next');
    if (prevPeek) prevPeek.onclick = () => stepPreviewScene(-1);
    if (nextPeek) nextPeek.onclick = () => stepPreviewScene(1);

    // Quick-compare filmstrip in Fitting Room
    const filmstrip = document.getElementById('t2-preview-filmstrip');
    filmstrip?.addEventListener('click', ev => {
      const btn = ev.target.closest('[data-film-theme]');
      if (!btn) return;
      const targetId = btn.dataset.filmTheme;
      if (!targetId || targetId === previewContext.id) return;
      window.LedgerHaptics?.perform?.('step');
      window.LedgerThemeSettings?.openPreview?.(targetId, previewContext.scene || 'home');
    });

    const previewStage = document.getElementById('theme-preview-stage');
    if (previewStage) {
      let touchX = null, touchY = null;
      previewStage.addEventListener('touchstart', e => {
        if (e.touches.length === 1) {
          touchX = e.touches[0].clientX;
          touchY = e.touches[0].clientY;
        }
      }, { passive: true });
      previewStage.addEventListener('touchend', e => {
        if (touchX == null || !e.changedTouches.length) return;
        const dx = e.changedTouches[0].clientX - touchX;
        const dy = e.changedTouches[0].clientY - touchY;
        touchX = null;
        touchY = null;
        if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.35) {
          stepPreviewScene(dx < 0 ? 1 : -1);
        }
      }, { passive: true });
    }

    const previewCust = document.getElementById('t2-preview-customize');
    if (previewCust) {
      previewCust.onclick = () => {
        if (typeof go === 'function') go('themes');
        openTab('widgets');
        requestAnimationFrame(() => {
          document.getElementById('t2-sticker-studio')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          openSamplePicker();
        });
      };
    }
  }

  function onEnterPage() {
    bindOnce();
    syncAuraButtons();
    syncFinishButtons();
    syncFontButtons();
    syncHapticsSwitch();
    renderStickerSample(activeSampleIdx);
    refreshWidgetGallery();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindOnce, { once: true });
  } else {
    queueMicrotask(bindOnce);
  }

  function onThemeApplied(appliedThemeId) {
    const syncInput = document.getElementById('t2-sync-widget-input');
    if (syncInput?.checked && window.LedgerNative?.applyWidgetSkin) {
      try {
        const matchingSkin = defaultWidgetSkinForTheme(appliedThemeId || previewContext.id);
        window.LedgerNative.applyWidgetSkin(matchingSkin);
      } catch (_) {}
    }
  }

  return {
    syncList,
    syncPreview,
    onEnterPage,
    onThemeApplied,
    openTab,
    isComfortLarge,
    catalogMeta: themeEntryMeta,
    categories: CATEGORIES,
    flagshipMeta: FLAGSHIP_META,
    shortTitle: shortFilmName,
  };
})();
