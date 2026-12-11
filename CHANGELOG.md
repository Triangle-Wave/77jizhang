# 更新日志 · Changelog

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 规范与语义化版本（Semantic Versioning）。

## [1.0.3] - 2026-12-12

### 新增
- **控制中心「识屏记账」磁贴**：快捷设置面板中新增按钮式磁贴，点一次识别一次当前账单页，与摇一摇共用同一采集流程。无需常驻后台服务，由用户自行决定识别时机。
- 磁贴点击后自动收起快捷面板再采集：特权后端执行 `cmd statusbar collapse`，无障碍后端使用 `GLOBAL_ACTION_DISMISS_NOTIFICATION_SHADE`（Android 12 及以上）。收起面板只折叠系统面板本身，不向任何应用注入点击或按键。

### 修复
- 修复特权后端摇一摇完全无响应：`PrivilegeRuntime` 的采集主流程 `session` 为延迟初始化，启动流程只访问了页面监听器，`session` 从未创建，导致初始化标记恒为 false，`captureOnShake()` 静默跳过。
- AIDL 新增方法时同步递增 `UserServiceArgs.version`，避免连到旧进程时抛 `NoSuchMethodError`。

## [1.0.2] - 2026-12-10

### 新增
- **Shizuku 特权识屏**：不开无障碍也能识别支付页，通过 `IAccessibilityManager.registerUiTestAutomationService` 以 shell 身份注册 `UiAutomation`，读取窗口、节点树与截图。
- **识别方式三档选择**：自动、Shizuku 特权、无障碍，自动档优先特权、不可用时回退无障碍。
- 特权后端以 UserService 执行 `screencap -p` 截图，按窗口边界裁剪；反馈降级为 Toast，不使用无障碍浮层权限。

## [1.0.1] - 2026-12-07（开源发布版）

### 开源与合规
- 恢复全仓库 **GNU General Public License v3.0 (`GPL-3.0-only`)** 开源许可，同步对齐应用内许可展示、用户协议、第三方声明（`NOTICE.md`）与自动化回归测试。
- 精简主仓库主题体积：默认内置 3 套核心主题（`classic` 经典回退、`theme-2` 奶油蜜桃软糖、`theme-3` 浅海琉璃），将独立原创主题拆分至独立 Release 主题包机制（`docs/THEME_PACKS.md`），彻底剥离潜在第三方 IP 风险素材并大幅缩小 Git 克隆体积。
- 清理仓库中的测试个人邮箱、姓名与过期微信群二维码图片，无远端热更二维码时自动降级展示维护者微信号与 GitHub Discussions 入口。
- 完整开源自托管 Supabase 后端（`backend/`）、Vue Vben 管理后台（`admin/`）与静态官网（`website/`），并补充中英双语 README、行为准则与贡献指南。

### 修复
- 修复 `.github/workflows/release.yml` 校验包名仍为历史 `net.ankio.ledger` 的问题，统一对齐 `app.jizhang77.ledger`。
- 扩展 `scripts/check-public-source.py` 密钥与合规扫描范围至 `backend/`、`admin/`、`website/` 与 `docs/`。

## [1.0.0-beta.1] - 2026-12

### 新增
- **支付自动秒记与灵动胶囊**：微信、支付宝支付成功页顶部弹出果冻灵动胶囊，支持 2 秒无感入账、原地改分类、切账本、标 `#待报销` 与一键撤销。
- **桌面微件家族 V2**：4×2 月度预算与 28 天热力看板、2×2 今日支出与贴纸点按秒记小组件，内置 5 套核心桌面皮肤。
- **全场景二级分类与纯端侧问账**：12 大类 26 子类分类树、商户自动归类规则、全能搜索与本地自然语言问账小票。
- **三层真家底与泛资产台账**：区分心愿专款、固定账期与负债，核算可用净资产与自由生活跑道；支持心愿储蓄罐、信用卡账期、分期摊销、装备按天回本、购物冷静期与借垫人情簿。
- **多账本、免装 H5 多人 AA 与 24 枚软陶里程碑勋章**。
- **可选自托管云同步与 Vben 业务管理后台**：支持基于自托管 Supabase 的增量同步、逐条冲突裁决、本地 ZIP / CSV 备份与微信/支付宝官方账单对账。

## [0.6.0-v6] - 2026-11

### 新增与优化
- 引入「奶油蜜桃软糖」整页主题二与软糖算式键盘。
- 落地微信支付成功页无障碍兼容入口（经 A/B/A 真机对照验证）与跨前后台支付身份去重。

## [0.5.84-v6] - 2026-10

### 新增与优化
- 切换至端侧裁剪版 **PP-OCRv6 Tiny**（5.95 MiB 权重 + 精简 ONNX Runtime / OpenCV 运行库），关闭 CPU arena 并按请求释放会话。
- 同图自动定位并裁剪 128×128 商户图标（PNG / 无损 WebP 择小保存）。
