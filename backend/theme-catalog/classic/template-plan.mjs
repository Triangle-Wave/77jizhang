const family = (id, name, contract, base, { reuse = false, adapt = {} } = {}) => ({
  id, name, contract, base, reuse, adapt,
});

// Only the base members share a template contract. Variants are related work,
// not interchangeable bindings or additional copies of the shared template.
export const templates = [
  family('confirm-actions', '操作确认', '说明正文和取消、确认两个动作，没有输入字段。保留每个界面的动作绑定。', [
    'discard-record', 'delete-record', 'duplicate-record', 'delete-account', 'refund-confirm',
  ], { reuse: true, adapt: {
    logout: '退出时还需要展示请求错误，不能省略错误区域或复用删除动作。',
  } }),
  family('selection-list', '选择列表', '底部弹层逐行选择，选中后返回原页面。', ['stats-direction'], { adapt: {
    'refund-original': '候选账单行还要展示商户、时间和金额，保留空列表和下一步确认。',
  } }),
  family('page-editors', '表单编辑', '全页表单，共用返回、顶栏保存和底部保存的骨架。', ['goal-editor'], { adapt: {
    'payment-editor': '共用编辑外壳，保留缴费周期、日期、提醒及扣款资产的字段联动。',
  } }),
  family('book-flow', '收支页签', '同一排 data-filter 按钮即时切换收支，使用 aria-pressed 标记当前项。', [
    'ledger-flow', 'stats-flow',
  ], { reuse: true, adapt: {
    'manual-flow': '手动记账使用带图标的 data-type 按钮，并联动记账分类，不触发账单筛选。',
  } }),
  family('inline-radio', '双项单选', 'fieldset 内两项互斥选择，每项由原生 radio 和文本标签组成。', [
    'wish-savings-mode', 'account-asset-kind',
  ], { reuse: true }),
  family('inline-select', '表单内选择', '表单内一行 label、字段名和原生 select；替换选项而不是替换提交逻辑。', [
    'wish-fulfill-category', 'wish-movement-account',
  ], { reuse: true, adapt: {
    'wish-installment-day': '在定期定额时才显示，保留日序号及 installmentDay 绑定。',
    'payment-cycle': '另有当前值和箭头，切换后显示不同的日期字段。',
    'account-bank': '银行字段嵌在账户类型条件行中，保留银行选项和关联类型的显隐。',
  } }),
  family('asset-choice', '资产选择', '保留资产选择的关联语义，选项和字段外壳分别核对。', [], { adapt: {
    'payment-account-field': '与确认已缴共用选项片段；表单行另有摘要、箭头和初始禁用。',
    'payment-confirm-account': '与计划编辑共用资产选项；确认区使用独立 label/select，跟随入账开关。',
    'wish-movement-asset': '保留存入、转出时不同的候选资产、余额说明和不关联条件。',
  } }),
  family('date-field', '日期字段', '原生 date 字段嵌入表单，不另做系统日期窗。', ['wish-fulfill-date'], { adapt: {
    'wish-target-date': '目标日期可不填，另有当前日期摘要与箭头。',
    'payment-date': '单次缴费内嵌独立日期控件，由缴费周期决定显示。',
  } }),
  family('timing-fields', '时间双字段', '同类表单内的两列时间设置，字段含义和联动不同。', ['payment-monthly'], { adapt: {
    'payment-reminder': '复用两列布局，换为提醒日期和时间，保留不提醒分支。',
  } }),
  family('icon-options', '图标选项', '成组的带图标单选项，保留应用各自的选项值。', ['payment-category'], { adapt: {
    'account-kind': '选项按资产负债类型动态生成，账户类别图标和文案布局不同。',
    'wish-icon': '只展示图标，读屏名称和选中状态由原生 radio 保留。',
  } }),
  family('segmented-filter', '列表分段筛选', '同一列表内互斥筛选，保留当前项和计数。', ['wish-history-filter'], { adapt: {
    'assets-filter': '账户筛选是滑动条，只有全部显示计数，不能照搬历史心愿的三列网格。',
  } }),
  family('sheet-menu', '弹层操作菜单', '底部弹层内的操作列表，逐行触发对应动作。', ['wish-actions'], { adapt: {
    'backup-tools': '菜单项另有格式或用途说明；文件选择和处理进度仍由各自流程负责。',
  } }),
  family('record-panels', '记录详情', '可共用记录编辑外壳，已入账详情和识别任务的正文不能互换。', ['record-detail'], { adapt: {
    'recognition-record': '复用 record-frame，分别处理识别中、失败和待确认的字段与操作。',
  } }),
  family('native-info', '原生说明页', 'Android 原生嵌入式说明页，不与 WebView 弹层合并。', ['about'], { adapt: {
    privacy: '正文下方有原生固定操作栏，保留截图授权和诊断入口。',
    licenses: '保留声明链接和返回关于页的导航。',
  } }),
  ...[
    ['home', '首页概览'], ['payment-paid', '只读详情'],
    ['capture-history', '截图查看'], ['recognition-banner', '原生提示'],
    'monthly-budget', 'pending-bills', 'ledger', 'import', 'expense-category', 'stats', 'trend',
    'manual', 'raw-text', 'category-manager', 'stats-category', 'month', 'record-classification',
    'transaction-time', 'category-catalog', 'expense-category-filter', 'plans', 'goal-detail',
    'wish-archive', 'plan-read-error', 'payment-confirm', 'wish-pin', 'wish-movement',
    'wish-fulfill', 'wish-terminate', 'wish-movement-edit-delete', 'wish-end-target', 'assets',
    'account-add', 'account-balance', 'account-profile', 'vip-benefits', 'vip-plans', 'login-register',
    'attach-book', 'conflict-list', 'conflict-resolution', 'vip-plan', 'settings', 'help',
    'file-progress', 'permissions', 'export-format', 'offline-notice', 'diagnostics', 'shake-status',
    'wechat-recognition', 'disable-recognition', 'csv-import', 'restore-backup', 'debug-connection',
    'themes', 'theme-preview', 'bottom-nav', 'feedback', 'monthly-review', 'asset-checkup',
  ].map((item) => {
    const [id, name] = Array.isArray(item) ? item : [item];
    return family(id, name, '', [id]);
  }),
];

// These are gaps in the reference inventory, not a claim that theme two has
// shipped. A missing screenshot for a registered state is detected from disk.
export const coverageGaps = [
  {
    id: 'import-capture-preview',
    kind: 'surface',
    familyId: 'capture-history',
    name: '单张识别截图预览',
    module: '账单',
    entry: '底栏＋ → 截图导入 → 识别完成后点击截图',
    note: '单张图片和只读说明，无历史轮播与序号；与原始截图历史分开适配。',
    locations: [
      ['app.js', 'function viewOrPickImage()'],
      ['themes/classic/overlays/views.js', '"capture-image":'],
    ],
  },
  ...[
    ['ledger', 'ledger-read-error', '读取失败', '账本读取失败时，账单列表显示错误和重试，日趋势不可进入。',
      'app.js', 'renderTimeline(`<p class="sheet-copy" role="alert">'],
    ['stats', 'stats-read-error', '读取失败', '总额不显示为零，排名区展示读取失败内容。',
      'app.js', 'ranking.innerHTML=statsReadFailure(statsSnapshotError'],
    ['trend', 'trend-read-error', '读取失败', '周视图进入错误状态，显示失败原因。',
      'trend-page.js', 'function renderTrendError(reason)'],
    ['goal-detail', 'goal-movements-empty', '无存取记录', '存取历史首次读取成功但没有记录时展示空态。',
      'plan-details.js', 'if(!result.rows.length&&reset)history.innerHTML'],
    ['goal-detail', 'goal-movements-error', '存取记录读取失败', '存取历史读取失败时提供重试。',
      'plan-details.js', "more.textContent='重试';more.onclick=()=>loadWishMovements(reset)"],
    ['wish-archive', 'wish-archive-empty', '暂无历史心愿', '当前筛选没有匹配心愿时展示空态。',
      'wish-lifecycle.js', 'empty.hidden=list.childElementCount!==0'],
    ['wish-archive', 'wish-archive-read-error', '读取失败', '读取失败时展示错误并保留重试。',
      'wish-lifecycle.js', "more.textContent='重试';more.onclick=()=>readWishArchive(reset)"],
    ['account-balance', 'account-balance-invalid', '金额校验失败', '金额未通过校验时保留表单和字段错误。',
      'asset-account-editor.js', "const field=bindAccountAmount(input,$('account-balance-amount-error')"],
  ].map(([sceneId, id, name, note, file, anchor]) => ({
    kind: 'state', sceneId, id, name, note, locations: [[file, anchor]],
  })),
];
