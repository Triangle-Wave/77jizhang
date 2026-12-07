# 业务后台开发约束

本节适用于 `admin/` 及 `backend/` 中的管理后台接口；不要将后台组件规范套到 Android / WebView 页面。

开始任何后台任务前，必须阅读 [CONTRIBUTING.md 的业务后台开发规范](CONTRIBUTING.md#业务后台开发规范)，并核对实际安装版本、现有适配器和相关接口。这是实施约束，不是可选建议。

- 严格复用 Vben 的页面、表格、表单、抽屉、弹窗与行内操作能力；不凭印象另造组件、布局或 CSS，不混入其他 UI 库的示例代码。
- 新功能、菜单、页面结构和业务流程先按用户要求确认；已确认后持续完成实施和验证，不再为实现细节反复提问。
- 界面优化不授权修改金额、退款、余额、账号隔离、同步、版本校验或权限规则，也不授权操作远程服务。
- 复用现有真实本地服务、数据库与正常账号，在实际页面验证；不能使用 mock、假权限、演示页或“编译通过”代替验收。
- UI 方案及实际截图复评按贡献指南交由 UI 子代理；保持标准密度和窄屏可操作，不以开发者自检宣布视觉通过。
- 保留其他对话的未提交工作，只改当前任务需要的内容，不回滚、覆盖或提交无关改动。

# 主题二（Android / WebView）视觉约束

本节适用于 `app/src/main/assets/web/themes/theme-2/`、涉及 `theme-2` 的共享前端脚本注入样式以及 `app/src/main/java/net/ankio/ledger/ui/theme/second/` 与 `app/src/main/res/values/theme_two.xml`。

- 修改或新增任何主题二页面、弹窗、选择器、按钮、标签或原生浮层前，必须先阅读 [主题二视觉设计规范](app/src/main/assets/web/themes/theme-2/DESIGN-SPEC.md)，严格遵循“奶油蜜桃软糖风”标准与“反屎黄”六条红线。
- 必须复用 `app/src/main/assets/web/themes/theme-2/foundation/theme-tokens.css` 定义的 `--t2-*`（及覆盖映射后的 `--hm-*`）设计 Token；严禁在页面 CSS、JS 内联样式或原生代码中硬编码羊皮纸/牛皮纸黄底、暗猪肝红平涂、棕色硬框线、小圆角方按钮或古典衬线体。
- 不修改 `themes/classic/`；保持 `FluidMotion` 交互边界、弹窗遮罩无 `backdrop-filter` 以及所有无障碍与触控热区约束。


# 主题三（Android / WebView）视觉约束

本节适用于 `app/src/main/assets/web/themes/theme-3/`、涉及扩展主题（`isExtended`）的共享脚本以及 `app/src/main/java/net/ankio/ledger/ui/theme/third/` 与 `app/src/main/res/values/theme_three.xml`。

- 修改或新增任何主题三页面、弹窗、选择器、按钮、图标或原生浮层前，必须先阅读 [主题三视觉设计规范](app/src/main/assets/web/themes/theme-3/DESIGN-SPEC.md)，严格遵循“冰川钛银 · 瑞士精密效率风”标准与主题三六条红线。
- 必须复用 `app/src/main/assets/web/themes/theme-3/foundation/theme-tokens.css` 定义的 `--t3-*` Token 及 `swiss-precision.css` 精密发丝边框/博朗立体机械键帽规范；严禁混入蜜桃粉橘色值、暖棕投影或手绘卡通圆贴纸。
- 保持 `FluidMotion` 交互边界、弹窗纯白不透明且无 `box-shadow`、遮罩无 `backdrop-filter` 以及所有无障碍与窄屏触控约束。

# 衍生版开发约束

本节适用于本仓库维护的衍生版本，与上文及 `CONTRIBUTING.md` 冲突时以本节为准。

## 定位与分发

- 本项目是上游的 GPL-3.0 衍生版本，通过 GitHub Release 分发 APK，不提交应用商店。
- 修改与新增代码以 GPL-3.0 发布，源码地址写入 README 与 Release 说明。

## 识屏路线

- 识屏主通道为 Shizuku 特权通道：Shizuku 拉起特权进程，经 `IAccessibilityManager.registerUiTestAutomationService` 注册 UiAutomation 客户端，获取节点树、窗口事件、截图与手势注入。
- 特权通道可用时不需要用户在系统设置中开启无障碍服务；无障碍服务作为可选降级通道保留。
- 识别结果确认使用 `TYPE_APPLICATION_OVERLAY` 悬浮窗，需要 `SYSTEM_ALERT_WINDOW` 权限；常驻进程使用前台服务。`CONTRIBUTING.md`「支付自动识别回归检查点」中「不依赖通知、悬浮窗授权或额外前台服务」一条按本节执行。
- 其余回归检查点继续有效：空树、密码、验证码与可编辑控件不得请求截图；同一成功页跨前后台只入账一次；人工确认不写成实时系统授权。
- 改动识屏链路时同步更新 `PaymentPageDetectorTest`、`WechatAutoPaymentTest`、`PaymentVisitsTest`、`PaymentRecognitionQueueTest`、`BackgroundSettingsSyncTest`、`PermissionTrimTest`。

## 分期模型

- 分期计划挂在具体记录上，`installment_plans` 以 `record_uid` 为主键。
- 新增字段使用 `CREATE TABLE IF NOT EXISTS` 配合 `PRAGMA table_info` 的幂等 ALTER 写法，不提升 `LedgerStore` 的数据库版本号。
- 分期平台通过 provider 记录区分信用卡、花呗、京东白条与其他渠道；账单日、还款日与提醒对全部平台生效，年费规则只对信用卡生效。
- 纯计算与判定规则放入 `core`，持久化放入 `data`。

## 构建

- 构建、单元测试、仪器化测试与签名全部在 GitHub Actions 完成，本机不作编译。
- 签名材料由仓库 secrets 提供：`ANDROID_KEYSTORE_BASE64`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_CERT_SHA256`，签名别名为 `ledger`。
- 原生 OCR 输入由 `scripts/prepare-ledger-build.py` 生成到 `.tools/ocr-ab`，该目录不进入版本库。
- 拉取 GitHub 资源时携带 `GITHUB_TOKEN`，避免未认证请求的速率限制。

## 界面

- 主题二与主题三的视觉约束按上文执行，衍生开发不降低标准。

