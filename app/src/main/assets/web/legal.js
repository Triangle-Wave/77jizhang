'use strict';

window.LedgerLegal = (() => {
  let dialogEl = null;
  let activeTab = 'privacy';

  const DOCS = {
    privacy: {
      title: '77记账隐私政策',
      updated: '更新日期：2026年11月30日 · 生效日期：2026年11月30日',
      sections: [
        {
          h: '一、我们如何收集与使用个人信息（本地优先原则）',
          p: [
            '1. 纯离线记账模式：你无需注册或登录即可完整使用 77记账的日常记账、多账本管理、资产核算、预算看板、心愿储蓄与桌面小组件功能。上述账务数据默认仅保存在你的手机本地私有存储空间中。',
            '2. 邮箱账号与云端同步（可选）：仅当你主动注册、登录或开启云端同步时，我们会收集你填写的电子邮箱地址（用于发送 6 位验证码、登录认证与找回密码），以及你选择同步的加密账本记录、自定义分类及账单/心愿配图。',
          ],
        },
        {
          h: '二、无障碍服务（自动记账）专项透明说明',
          p: [
            '1. 仅在本地按需触发：只有当你在「我的 → 自动记账 · 灵动胶囊」中主动开启无障碍权限后，应用才会在你本人完成微信或支付宝支付并停留在支付成功页时，读取当页交易要素或截取当前支付成功画面进行金额与商户提取。',
            '2. 100% 端侧离线识别：所有票据与支付页面文字识别均由内置于手机本地的 PaddleOCR V6 Tiny 模型离线推理完成，识别过程不连接任何外部 AI 或第三方识别服务器。',
            '3. 严守隐私红线：密码框、验证码输入页、聊天窗口及非目标应用窗口均设有硬性拦截规则，绝不采集、绝不录制；未经你主动登录并开启云同步，本机截屏图片绝不上传至云端。',
          ],
        },
        {
          h: '三、设备权限调用说明',
          p: [
            '1. 无障碍服务与悬浮胶囊提示：用于支付成功页秒记确认，可随时在系统设置或应用内一键关闭。',
            '2. 相册/文件读取（可选）：仅在你主动选择小票图片导入、微信/支付宝官方账单对账或恢复本地 ZIP 备份时由系统文件选择器单次授权读取。',
            '3. 麦克风权限（可选）：仅在你点击语音记账按钮按住说话期间调用，松开即释放。',
          ],
        },
        {
          h: '四、数据存储、加密与安全保护',
          p: [
            '1. 传输与存储安全：云端同步全程强制采用 HTTPS（TLS 1.2+）加密传输；登录密码经高强度单向哈希加盐存储；本机登录凭据受 Android KeyStore 硬件级密钥库加密保护。',
            '2. 本机隐私防护：你可以在「我的 → 应用隐私锁」中启用系统指纹/面容解锁及多任务后台防窥遮挡，验证全程由系统在本地完成，应用不收集任何生物特征信息。',
          ],
        },
        {
          h: '五、你的权利：导出、更正与自助注销账号',
          p: [
            '1. 数据自主导出：你可随时通过「我的 → 账单与备份」导出标准 CSV 表格或包含全量数据的 ZIP 备份包。',
            '2. 自助永久注销云端账号：你可随时前往「我的 → 账号与同步 → 注销云端账号」，验证当前登录密码后立即永久删除云端账号、云端账单、云端原图与心愿照、共享账本成员关系及会员记录（手机本地离线账单默认为你保留，你也可在「数据与隐私」中随时清空本机数据）。',
            '3. 联系与反馈：如对隐私保护有任何疑问或申诉，可通过「我的 → 帮助与反馈」提交工单、加入「77记账」内测微信交流群或添加开发者微信（微信号：gzs-47）联系我们，我们将在 15 个工作日内予以核实与回复。',
          ],
        },
      ],
    },
    terms: {
      title: '77记账用户服务协议',
      updated: '更新日期：2026年11月30日 · 生效日期：2026年11月30日',
      sections: [
        {
          h: '一、协议适用范围与服务内容',
          p: [
            '1. 欢迎使用 77记账客户端及相关云同步服务。77记账致力于提供无广告、本地优先的个人与家庭账务记录、预算规划、资产盘点及个性化整页手绘主题体验。',
            '2. 在注册邮箱账号或使用本软件服务前，请你仔细阅读并充分理解本《用户服务协议》及《隐私政策》。',
          ],
        },
        {
          h: '二、账号注册、使用与安全保管',
          p: [
            '1. 你应使用本人合法持有的真实电子邮箱注册账号，并妥善保管登录密码与离线恢复码。因密码泄露或转借他人使用造成的损失由账号持有人自行承担。',
            '2. 你不得利用托管云同步服务存储、上传或共享任何违反法律法规的内容，不得对托管服务端接口实施恶意刷接口、批量抓取或攻击行为。',
          ],
        },
        {
          h: '三、VIP 会员与主题装扮权益说明',
          p: [
            '1. 77记账的核心离线记账、本地自动识别、默认「奶油蜜桃软糖」主题、基础账本与全量本地备份永久免费。',
            '2. VIP 会员（含月度、年度、终身套餐及兑换码/新人体验）可解锁 100+ 款扩展主题装扮、多设备云端同步扩容（最高 5,000 张高清原图）、多人共享账本发起等增值权益，具体权益明细以应用内「会员中心」公示为准。',
            '3. 若你主动申请注销云端账号，账号关联的剩余 VIP 会员权益与云端数据将随账号一并永久清除且无法恢复，请在操作前提前导出所需备份。',
          ],
        },
        {
          h: '四、知识产权与开源组件声明',
          p: [
            '1. 77记账项目源代码采用 GNU GPL v3.0（GPL-3.0-only）开源许可发布，欢迎在遵守许可证条款的前提下学习、自托管部署与参与开源共建；衍生分发须保持 GPL v3.0 许可并提供对应源码。',
            '2. 本软件集成的第三方开源组件（包括 PaddleOCR、ONNX Runtime、OpenCV、Zip4j 等）均严格遵循其各自开源许可证授权，完整声明可在「关于77记账 → 许可与第三方声明」中查阅。',
          ],
        },
        {
          h: '五、免责与服务变更',
          p: [
            '1. 77记账提供的账单统计、净资产估算与消费洞察仅供个人日常财务整理参考，不构成任何投资、税务或法律建议。',
            '2. 为保障账本数据万无一失，建议未开启云同步的用户定期使用本地 ZIP 备份功能保存重要账目。',
          ],
        },
      ],
    },
  };

  function ensureStyles() {
    if (document.getElementById('ledger-legal-styles')) return;
    const style = document.createElement('style');
    style.id = 'ledger-legal-styles';
    style.textContent = `
      #legal-viewer-dialog {
        box-sizing: border-box;
        width: calc(100% - 28px);
        max-width: 460px;
        max-height: min(82vh, 660px);
        margin: auto;
        padding: 0;
        border: 1px solid var(--t2-glass-border, rgba(255,255,255,.92));
        border-radius: var(--t2-r-sheet, 28px);
        background: var(--t2-surface, #ffffff);
        color: var(--t2-ink, #221b18);
        box-shadow: var(--t2-shadow-modal, 0 16px 40px -12px rgba(88,52,38,.24));
        overflow: hidden;
      }
      #legal-viewer-dialog[open] {
        display: flex;
        flex-direction: column;
      }
      #legal-viewer-dialog::backdrop {
        background: var(--t2-scrim, rgba(38,28,24,.36));
      }
      .lv-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 16px 16px 10px 20px;
        border-bottom: 1px solid var(--t2-line, rgba(50,35,28,.07));
        flex-shrink: 0;
      }
      .lv-title {
        margin: 0;
        font-size: 16.5px;
        font-weight: 800;
        color: var(--t2-ink, #221b18);
        outline: none;
      }
      .lv-close {
        width: 44px;
        height: 44px;
        margin: -6px -6px -6px 0;
        border: none;
        border-radius: var(--t2-r-pill, 999px);
        background: transparent;
        color: var(--t2-ink-2, #5e534d);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        outline: none;
        box-shadow: none;
      }
      .lv-close:focus {
        outline: none;
        box-shadow: none;
      }
      .lv-close:focus-visible .lv-close-disc {
        outline: 2px solid var(--t2-accent, #ea5e44);
        outline-offset: 2px;
      }
      .lv-close-disc {
        width: 32px;
        height: 32px;
        border-radius: var(--t2-r-pill, 999px);
        background: var(--t2-well, #f7f4f1);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 18px;
        line-height: 1;
      }
      .lv-tabs {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 4px;
        margin: 12px 20px 4px;
        padding: 3px;
        border-radius: var(--t2-r-pill, 999px);
        background: var(--t2-track, #f2ece7);
        flex-shrink: 0;
      }
      .lv-tab {
        height: 34px;
        border: none;
        border-radius: var(--t2-r-pill, 999px);
        background: transparent;
        color: var(--t2-ink-2, #5e534d);
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
      }
      .lv-tab[aria-selected="true"] {
        background: var(--t2-surface, #ffffff);
        color: var(--t2-accent, #ea5e44);
        font-weight: 700;
        box-shadow: var(--t2-shadow-soft, 0 4px 12px -4px rgba(145,102,82,.12));
      }
      .lv-body {
        flex: 1;
        overflow-y: auto;
        padding: 10px 20px 28px;
        -webkit-overflow-scrolling: touch;
        -webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 calc(100% - 22px), transparent 100%);
        mask-image: linear-gradient(to bottom, #000 0%, #000 calc(100% - 22px), transparent 100%);
      }
      .lv-updated {
        margin: 0 0 12px;
        font-size: 11.5px;
        color: var(--t2-muted, #8c8079);
      }
      .lv-sec {
        margin-bottom: 14px;
      }
      .lv-sec h3 {
        margin: 0 0 6px;
        font-size: 13.5px;
        font-weight: 700;
        color: var(--t2-ink, #221b18);
      }
      .lv-sec p {
        margin: 0 0 6px;
        font-size: 12.5px;
        line-height: 1.62;
        color: var(--t2-ink-2, #5e534d);
      }
      .lv-foot {
        padding: 12px 20px 18px;
        border-top: 1px solid var(--t2-line, rgba(50,35,28,.07));
        flex-shrink: 0;
      }
      .lv-ok-btn {
        width: 100%;
        height: 44px;
        border: none;
        border-radius: var(--t2-r-pill, 999px);
        background: var(--t2-cta, linear-gradient(110deg, #ffa062 0%, #fa6552 100%));
        color: #ffffff;
        font-size: 14.5px;
        font-weight: 700;
        box-shadow: var(--t2-cta-shadow-sm, 0 5px 12px -4px rgba(250,101,82,.38));
        cursor: pointer;
      }
      .account-delete-entry-wrap {
        display: flex;
        justify-content: center;
        padding: 8px 16px 28px;
      }
      #account-profile-delete-account {
        min-height: 40px;
        padding: 0 18px;
        border: 1px solid rgba(204, 56, 51, 0.22);
        border-radius: var(--t2-r-pill, 999px);
        background: rgba(255, 234, 233, 0.45);
        color: var(--t2-danger-ink, #cc3833);
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
      }
      .del-acc-sheet {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .del-acc-warn {
        padding: 12px 14px;
        border-radius: var(--t2-r-md, 16px);
        background: var(--t2-danger-soft, #ffeae9);
        color: var(--t2-danger-ink, #cc3833);
        font-size: 12.5px;
        line-height: 1.55;
      }
      .del-acc-safe {
        padding: 10px 14px;
        border-radius: var(--t2-r-md, 16px);
        background: var(--t2-mint-bg, #dcf5ea);
        color: var(--t2-mint-ink, #237855);
        font-size: 12.5px;
        line-height: 1.5;
      }
      .del-acc-field label {
        display: block;
        margin: 0 0 6px;
        font-size: 13px;
        font-weight: 600;
        color: var(--t2-ink-2, #5e534d);
      }
      .del-acc-field input {
        box-sizing: border-box;
        width: 100%;
        min-height: 44px;
        padding: 10px 14px;
        border: 1px solid var(--t2-line, rgba(50,35,28,.07));
        border-radius: var(--t2-r-md, 16px);
        background: var(--t2-well, #f7f4f1);
        color: var(--t2-ink, #221b18);
        font-size: 14px;
      }
      .del-acc-error {
        margin: 0;
        min-height: 18px;
        font-size: 12.5px;
        color: var(--t2-danger-ink, #cc3833);
      }
      .del-acc-actions {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 10px;
        margin-top: 2px;
      }
      .del-acc-cancel, .del-acc-confirm {
        height: 44px;
        border: none;
        border-radius: var(--t2-r-pill, 999px);
        font-size: 14px;
        font-weight: 700;
      }
      .del-acc-cancel {
        background: var(--t2-well, #f7f4f1);
        color: var(--t2-ink-2, #5e534d);
      }
      .del-acc-confirm {
        background: var(--t2-danger, #f25a55);
        color: #ffffff;
      }
      .del-acc-confirm:disabled, .del-acc-cancel:disabled {
        opacity: 0.6;
      }
    `;
    document.head.append(style);
  }

  function renderDialogContent() {
    if (!dialogEl) return;
    const doc = DOCS[activeTab] || DOCS.privacy;
    const titleEl = dialogEl.querySelector('#lv-doc-title');
    const bodyEl = dialogEl.querySelector('#lv-doc-body');
    if (titleEl) titleEl.textContent = doc.title;
    dialogEl.querySelectorAll('[data-lv-tab]').forEach(btn => {
      btn.setAttribute('aria-selected', String(btn.dataset.lvTab === activeTab));
    });
    if (bodyEl) {
      bodyEl.innerHTML = `<p class="lv-updated">${doc.updated}</p>` + doc.sections.map(sec => `
        <section class="lv-sec">
          <h3>${sec.h}</h3>
          ${sec.p.map(line => `<p>${line}</p>`).join('')}
        </section>
      `).join('');
      bodyEl.scrollTop = 0;
    }
  }

  function ensureDialog() {
    ensureStyles();
    if (dialogEl && dialogEl.isConnected) return dialogEl;
    dialogEl = document.createElement('dialog');
    dialogEl.id = 'legal-viewer-dialog';
    dialogEl.setAttribute('aria-labelledby', 'lv-doc-title');
    dialogEl.innerHTML = `
      <header class="lv-head">
        <h2 class="lv-title" id="lv-doc-title" tabindex="-1">77记账隐私政策</h2>
        <button type="button" class="lv-close" data-lv-close aria-label="关闭协议弹窗"><span class="lv-close-disc" aria-hidden="true">×</span></button>
      </header>
      <div class="lv-tabs" role="tablist" aria-label="切换协议类型">
        <button type="button" class="lv-tab" role="tab" data-lv-tab="privacy" aria-selected="true">隐私政策</button>
        <button type="button" class="lv-tab" role="tab" data-lv-tab="terms" aria-selected="false">用户协议</button>
      </div>
      <div class="lv-body" id="lv-doc-body"></div>
      <footer class="lv-foot">
        <button type="button" class="lv-ok-btn" data-lv-agree>我已阅读并了解</button>
      </footer>
    `;
    dialogEl.addEventListener('click', ev => {
      const tabBtn = ev.target.closest('[data-lv-tab]');
      if (tabBtn) {
        activeTab = tabBtn.dataset.lvTab === 'terms' ? 'terms' : 'privacy';
        renderDialogContent();
        return;
      }
      if (ev.target.closest('[data-lv-agree]')) {
        const regAgree = document.getElementById('entry-reg-agree');
        if (regAgree && !regAgree.checked) {
          regAgree.checked = true;
          regAgree.dispatchEvent(new Event('change', { bubbles: true }));
        }
        close();
        return;
      }
      if (ev.target.closest('[data-lv-close]') || ev.target === dialogEl) {
        close();
      }
    });
    document.body.append(dialogEl);
    return dialogEl;
  }

  function open(kind = 'privacy') {
    activeTab = kind === 'terms' ? 'terms' : 'privacy';
    const dlg = ensureDialog();
    renderDialogContent();
    if (!dlg.open) {
      if (typeof dlg.showModal === 'function') dlg.showModal();
      else dlg.setAttribute('open', '');
      dlg.querySelector('#lv-doc-title')?.focus?.({ preventScroll: true });
    }
  }

  function close() {
    if (dialogEl && dialogEl.open) dialogEl.close();
  }

  document.addEventListener('click', ev => {
    const trigger = ev.target.closest('[data-open-legal]');
    if (!trigger) return;
    ev.preventDefault();
    open(trigger.dataset.openLegal || 'privacy');
  });

  ensureStyles();
  return { open, close };
})();
