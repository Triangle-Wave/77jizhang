// An entry describes a surface the user sees, not a renderer or a DOM fragment.
const catalog = [];
function group(module, kind, rows) {
  for (const [id, name, entry, refs, variants = 'default:常态'] of rows) {
    const states = variants.split('|').map((descriptor) => {
      const [id, name] = descriptor.split(':');
      return { id, name };
    });
    catalog.push({ id, name, module, kind, entry, refs: refs.split(' '), states });
  }
}

group('首页', '页面', [
  ['home', '首页', '底栏 → 首页', 'home life-home-view', 'default:有数据|no-budget:未设预算|unavailable:读取失败'],
  ['monthly-review', '月度财务复盘', '首页或统计 → 月报', 'monthly-review', 'default:有数据|empty:暂无收支'],
]);
group('首页', '弹窗', [
  ['monthly-budget', '月预算', '首页 → 月预算', 'monthly-budget life-home-plan-field', 'default:编辑|invalid:输入校验'],
  ['pending-bills', '待确认账单', '首页 → 待确认账单', 'pending-bills life-home-list app-recognition-row', 'default:有待确认|empty:暂无记录'],
]);

group('账单', '页面', [
  ['ledger', '账单', '底栏 → 账单', 'ledger ledger-flow app-render app-render-2 app-ledger-record-row app-ledger-record-row-2 app-timeline-markup app-timeline-markup-2 app-row app-swipe-row app-ledger-icon app-ledger-icon-2 app-ledger-icon-3', 'default:支出|income:收入|search:搜索|empty:无账单'],
  ['record-detail', '账单详情', '账单 → 点开一条账单', 'record-frame app-render-record-page app-render-capture-gallery', 'default:查看|edit:编辑|refund:含退款'],
  ['import', '截图智能导入', '底栏＋ → 截图导入', 'import', 'default:选择截图|working:识别中|error:识别失败'],
  ['expense-category', '支出分类明细', '首页 → 点击支出分类', 'expense-category expense-category-filter expense-category-render-expense-category-summary expense-category-expense-category-share expense-category-expense-category-legend expense-category-expense-category-row expense-category-expense-category-row-2 expense-category-html', 'default:有明细|empty:无明细'],
  ['stats', '统计', '账单 → 统计', 'stats stats-flow app-entries app-category-badge app-stats-group app-stats-read-failure app-draw-stats app-draw-stats-2 app-draw-stats-3', 'default:支出|income:收入|all:全部|empty:无账单'],
  ['trend', '日趋势', '账单 → 日趋势', 'trend trend-page-create-week trend-page-render-trend-error', 'default:周次|day:当日明细'],
]);
group('账单', '弹窗', [
  ['manual', '手动记账', '底栏 → ＋', 'manual manual-frame manual-flow app-manual-option', 'default:支出|income:收入|invalid:输入校验'],
  ['recognition-record', '未入账的识别记录', '账单 → 点击一条识别任务', 'record-frame app-recognition-row', 'default:识别中|failed:识别失败|review:待确认'],
  ['capture-history', '原始截图', '账单详情 → 原始截图', 'capture-history capture-image app-capture-description', 'default:单张|multiple:多张'],
  ['raw-text', '识别原文', '识别记录 → 识别原文', 'raw-text'],
  ['refund-confirm', '确认关联原账单', '退款记录 → 选择原账单 → 确认', 'refund-confirm'],
  ['discard-record', '放弃账单修改', '账单详情 → 编辑 → 有未保存修改时返回', 'discard-record'],
  ['duplicate-record', '疑似重复保存', '保存疑似重复的账单', 'duplicate-record'],
  ['delete-record', '删除确认', '账单详情或识别记录 → 删除', 'delete-record', 'default:删除账单|task:删除识别记录'],
  ['category-manager', '管理分类', '手动记账 → 全部分类 → 管理分类', 'category-manager', 'default:分类列表|edit:编辑分类'],
  ['stats-category', '统计分类明细', '账单 → 统计 → 点击分类排名', 'stats-category'],
]);
group('账单', '选择器', [
  ['month', '选择月份', '首页、账单、统计或计划 → 月份', 'month', 'default:账本月份|plans:缴费月份'],
  ['ledger-flow', '账单收支切换', '账单 → 票夹页签', 'ledger-flow'],
  ['manual-flow', '记账收支切换', '手动记账 → 支出／收入', 'manual-flow'],
  ['record-classification', '分类与收支方向', '账单详情 → 编辑 → 分类', 'record-classification', 'default:一般账单|refund:退款账单'],
  ['transaction-time', '修改交易时间', '账单详情 → 编辑 → 交易时间', 'transaction-time'],
  ['category-catalog', '全部分类', '手动记账 → 全部', 'category-catalog app-manual-option'],
  ['expense-category-filter', '分类明细筛选', '支出分类明细 → 子分类', 'expense-category-filter'],
  ['stats-flow', '统计收支范围', '统计 → 支出／收入／全部', 'stats-flow'],
  ['stats-direction', '分类排名方向', '统计 → 分类方向', 'stats-direction'],
  ['refund-original', '选择退款对应原账单', '未关联的退款账单 → 关联原账单', 'refund-original', 'default:有可关联账单|empty:无可关联账单'],
]);

group('计划', '页面', [
  ['plans', '计划', '底栏 → 计划', 'plans plan-details-plan-chevron plan-details-payment-icon plan-details-payment-icon-2 plan-details-badge plan-details-view', 'default:有计划|empty:暂无未缴'],
  ['goal-editor', '心愿编辑', '计划 → 添加心愿；或心愿详情 → 编辑', 'goal-editor wish-icon wish-savings-mode wish-installment-day wish-target-date plan-savings-wish-card-icon plan-savings-wish-card-icon-2', 'default:新建|edit:编辑|fixed:定期定额'],
  ['goal-detail', '心愿详情', '计划 → 心愿储蓄 → 点开心愿', 'goal-detail plan-details-load-wish-movements wish-lifecycle-wish-record-row wish-lifecycle-wish-record-row-2', 'default:进行中|reached:已攒满'],
  ['wish-archive', '历史心愿', '计划 → 心愿储蓄 → 历史心愿', 'wish-archive wish-history-filter wish-lifecycle-view wish-lifecycle-wish-archive-card wish-lifecycle-wish-archive-card-2 wish-lifecycle-wish-archive-card-3 wish-lifecycle-wish-archive-card-4', 'default:全部|done:已圆梦|terminated:已终止'],
  ['payment-editor', '缴费计划编辑', '计划 → 新建缴费；或已有计划 → 编辑', 'payment-editor payment-category payment-cycle payment-date payment-monthly payment-reminder payment-account-field payment-account-options', 'default:单次|monthly:每月重复|edit:编辑'],
]);
group('计划', '弹窗', [
  ['plan-read-error', '计划读取失败', '打开计划相关操作，数据读取失败', 'plan-read-error'],
  ['payment-confirm', '确认已缴', '计划 → 待缴项目 → 确认已缴', 'payment-confirm payment-confirm-account payment-account-options', 'default:确认|linked:记入账单'],
  ['payment-paid', '已缴详情', '计划 → 已缴项目', 'payment-paid'],
  ['wish-actions', '心愿操作', '心愿详情 → 更多', 'wish-actions wish-lifecycle-wish-chevron'],
  ['wish-pin', '心愿置顶确认', '心愿详情 → 更多 → 置顶或取消置顶', 'delete-wish wish-lifecycle-show-wish-form', 'default:置顶|unpin:取消置顶'],
  ['wish-movement', '心愿存取', '心愿详情 → 存入一笔或转出取钱', 'wish-movement wish-movement-asset', 'default:存入|withdraw:转出'],
  ['wish-fulfill', '完成心愿', '心愿详情 → 达成拔草', 'wish-fulfill wish-fulfill-category wish-fulfill-date wish-lifecycle-fulfill-wish', 'default:不入账|record:同时记账'],
  ['wish-terminate', '终止心愿', '心愿详情 → 更多 → 终止心愿', 'wish-terminate wish-end-target', 'default:解除专款|transfer:转入其他心愿'],
  ['wish-movement-edit-delete', '存取记录操作', '心愿详情 → 存取明细左滑', 'wish-movement-edit-delete wish-movement-account', 'default:修改记录|delete:删除确认'],
]);
group('计划', '选择器', [
  ['wish-icon', '心愿图标', '心愿编辑 → 图标', 'wish-icon'],
  ['wish-savings-mode', '攒钱模式', '心愿编辑 → 攒钱模式', 'wish-savings-mode'],
  ['wish-installment-day', '每月存入日', '心愿编辑 → 定期定额 → 定额计划', 'wish-installment-day'],
  ['wish-target-date', '心愿目标日期', '心愿编辑 → 目标日期', 'wish-target-date'],
  ['wish-history-filter', '历史心愿筛选', '历史心愿 → 状态', 'wish-history-filter'],
  ['payment-category', '缴费分类', '缴费计划编辑 → 分类', 'payment-category'],
  ['payment-cycle', '缴费周期', '缴费计划编辑 → 周期', 'payment-cycle'],
  ['payment-date', '单次缴费日期', '缴费计划编辑 → 单次 → 缴费日期', 'payment-date'],
  ['payment-monthly', '每月缴费日期', '缴费计划编辑 → 每月重复 → 缴费日期', 'payment-monthly'],
  ['payment-reminder', '缴费提醒', '缴费计划编辑 → 提前提醒', 'payment-reminder'],
  ['payment-account-field', '缴费扣款资产', '缴费计划编辑 → 扣款资产', 'payment-account-field payment-account-options'],
  ['payment-confirm-account', '确认已缴扣款资产', '确认已缴 → 扣款资产', 'payment-confirm-account payment-account-options'],
  ['wish-fulfill-category', '达成心愿入账分类', '达成拔草 → 同步记一笔 → 分类', 'wish-fulfill-category'],
  ['wish-fulfill-date', '达成心愿入账日期', '达成拔草 → 同步记一笔 → 入账日期', 'wish-fulfill-date'],
  ['wish-end-target', '终止心愿专款去向', '终止心愿 → 选择专款去向', 'wish-end-target'],
  ['wish-movement-asset', '心愿存取关联资产', '心愿存入或转出 → 关联资产', 'wish-movement-asset', 'default:存入|withdraw:转出'],
  ['wish-movement-account', '存取记录关联资产', '修改存取记录 → 关联资产', 'wish-movement-account'],
]);

group('资产', '页面', [
  ['assets', '我的资产', '我的 → 我的资产', 'assets assets-filter app-accounts app-draw-assets app-account-symbol app-account-symbol-2', 'default:显示余额|hidden:隐藏余额|empty:无账户'],
  ['account-add', '账户编辑', '我的资产 → 添加账户；或选择账户后编辑', 'account-add account-kind account-asset-kind account-bank account-bank-option account-kind-option', 'default:添加资产|debt:添加负债|edit:编辑账户'],
  ['asset-checkup', '资产盘点', '我的资产 → 盘点', 'asset-checkup', 'default:盘点向导|report:盘点报告'],
]);
group('资产', '弹窗', [
  ['account-balance', '调整账户余额', '我的资产 → 点击账户', 'account-balance asset-account-editor-open-account-balance'],
  ['delete-account', '删除账户确认', '账户编辑 → 删除账户', 'delete-account'],
]);
group('资产', '选择器', [
  ['assets-filter', '账户分组筛选', '我的资产 → 全部／资产／负债', 'assets-filter'],
  ['account-asset-kind', '资产负债类型', '添加账户 → 资产／负债', 'account-asset-kind'],
  ['account-kind', '账户类型', '账户编辑 → 账户类型', 'account-kind account-kind-option'],
  ['account-bank', '选择银行', '账户编辑 → 银行账户 → 选择银行', 'account-bank account-bank-option'],
]);

group('账号', '页面', [
  ['account-profile', '个人页', '我的 → 已登录账号卡片', 'account-profile', 'default:已同步|error:同步失败'],
  ['vip-benefits', 'VIP 权益', '有效会员 → 我的 → VIP', 'vip-benefits', 'default:有效会员'],
  ['vip-plans', 'VIP 套餐', 'VIP 权益 → 查看套餐', 'vip-plans vip-plan vip-plan-option', 'default:月度|yearly:年度|lifetime:终身'],
]);
group('账号', '弹窗', [
  ['login-register', '登录与注册', '我的 → 未登录账号卡片', 'login-register', 'default:登录|register:注册|invalid:校验失败'],
  ['attach-book', '连接账本', '首次登录未连接的账本', 'attach-book'],
  ['conflict-list', '同步冲突列表', '个人页 → 同步冲突', 'conflict-list cloud-conflicts'],
  ['conflict-resolution', '处理同步冲突', '同步冲突 → 点开一条记录', 'conflict-resolution cloud-details cloud-details-2 cloud-details-3 cloud-details-4'],
  ['logout', '退出登录确认', '个人页 → 退出登录', 'logout'],
]);
group('账号', '选择器', [
  ['vip-plan', 'VIP 套餐选择', '开通 VIP → 选择套餐', 'vip-plan vip-plan-option'],
]);

group('设置', '页面', [
  ['settings', '我的', '底栏 → 我的', 'settings', 'default:未登录|account:已登录'],
]);
group('设置', '弹窗', [
  ['help', '如何记账', '我的 → 右上角问号', 'help sheet-frame'],
  ['backup-tools', '账单与备份', '我的 → 账单与备份', 'backup-tools'],
  ['file-progress', '文件处理进度', '导入／导出／恢复实际处理中', 'file-progress'],
  ['permissions', '识别授权引导', '我的 → 开启支付识别或摇一摇', 'permissions-frame permission-icon permission-button permission-link permission-note permission-hero permission-progress permission-hint permission-close-button permission-accessibility permission-restricted permission-background-detail permission-background-detail-2 permission-background permission-summary permission-render', 'default:系统限制|accessibility:无障碍授权|battery:电池管理|autostart:自启动|task-lock:最近任务加锁|summary:授权汇总'],
]);
group('设置', '选择器', [
  ['export-format', '导出账单格式', '我的 → 账单与备份 → 导出全部账单', 'export-format'],
]);
group('设置', '原生界面', [
  ['privacy', '数据与隐私', '我的 → 数据与隐私', 'PRIVACY privacy-web'],
  ['about', '关于77记账', '我的 → 关于77记账', 'ABOUT about-web'],
  ['licenses', '许可与第三方声明', '关于77记账 → 许可与第三方声明', 'LICENSES'],
  ['offline-notice', '离线许可详情', '许可与第三方声明 → 各声明', 'OFFLINE_NOTICE', 'default:项目协议|dependencies:第三方依赖|icons:字体图标'],
  ['diagnostics', '调试与诊断', '数据与隐私 → 调试与诊断', 'DIAGNOSTICS', 'default:未记录|active:正在记录'],
  ['shake-status', '摇一摇运行状态', '我的 → 点击摇一摇识别文字', 'SHAKE_STATUS', 'default:已关闭|enabled:已运行'],
  ['wechat-recognition', '微信支付识别说明', '进入微信支付识别说明', 'WECHAT_RECOGNITION'],
  ['disable-recognition', '关闭识别确认', '我的 → 点击已开启的识别开关', 'DISABLE_RECOGNITION', 'default:关闭支付识别|shake:关闭摇一摇'],
  ['csv-import', '导入账单预览', '账单与备份 → 导入账单 → 选择 CSV', 'CSV_IMPORT', 'default:可导入|invalid:有无效项'],
  ['restore-backup', '恢复备份确认', '账单与备份 → 恢复备份 → 选择文件', 'native-backup-confirmation'],
  ['debug-connection', '页面连接失败', '调试版 → 界面资源连接失败', 'DEBUG_CONNECTION'],
]);

group('主题', '页面', [
  ['themes', '主题列表', '我的 → 主题', 'themes'],
  ['theme-preview', '主题画面', '主题 → 77记账经典', 'theme-preview', 'default:首页|ledger:账单|manual:记账|picker:选择器'],
]);
group('通用', '公共界面', [
  ['bottom-nav', '底部导航', '首页、账单、计划和我的 → 底栏', 'shell'],
  ['feedback', '操作反馈与撤销', '完成操作后；删除账单后的撤销条', 'shell app-show-undo', 'default:操作提示|undo:可撤销'],
]);
group('通用', '原生界面', [
  ['recognition-banner', '识别浮条', '微信／支付宝支付页或摇一摇识别后', 'native-recognition-banner', 'default:识别中|success:已记账|error:识别失败'],
]);

export const scenes = catalog;
