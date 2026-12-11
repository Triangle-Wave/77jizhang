<p align="center">
  <img src="app/src/main/assets/web/themes/theme-2/assets/app-icon.webp" width="92" height="92" alt="77记账" />
</p>

<h1 align="center">77记账 · 77 Ledger</h1>

<p align="center"><strong>离线优先的 Android 开源自动记账全栈方案：付款秒弹灵动胶囊，原创手绘主题，算清真正可花的钱。</strong></p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPLv3-blue.svg" alt="License: GPL v3" /></a>
  <a href="https://github.com/ssq123123/77jizhang/actions/workflows/android.yml"><img src="https://github.com/ssq123123/77jizhang/actions/workflows/android.yml/badge.svg" alt="Android CI" /></a>
  <a href="https://github.com/ssq123123/77jizhang/releases/latest"><img src="https://img.shields.io/github/v/release/ssq123123/77jizhang?include_prereleases&label=Release" alt="Latest Release" /></a>
  <img src="https://img.shields.io/badge/Android-11%2B%20(ARM64)-3DDC84?logo=android&logoColor=white" alt="Android 11+" />
  <img src="https://img.shields.io/badge/OCR-PP--OCRv6%20Tiny%20(On--Device)-orange" alt="PP-OCRv6 Tiny" />
  <img src="https://img.shields.io/badge/Self--Host-Supabase%20%2B%20Vben-3ECF8E?logo=supabase&logoColor=white" alt="Supabase + Vben" />
</p>

<p align="center">
  <strong>简体中文</strong> · <a href="README_EN.md">English</a>
</p>

<p align="center">
  <a href="https://github.com/ssq123123/77jizhang/releases/latest">下载 Android APK</a> ·
  <a href="docs/THEME_PACKS.md">独立原创主题包</a> ·
  <a href="#自托管后端与管理后台">自托管部署</a> ·
  <a href=".github/REFERENCE.md">详细文档与 FAQ</a> ·
  <a href="CONTRIBUTING.md">参与贡献</a> ·
  <a href="https://github.com/ssq123123/77jizhang/discussions">社区讨论</a>
</p>

---

## 为什么选择 77记账？

- **离线优先，隐私自主**：支付识别、OCR、账本存储、自然语言问账与本地备份均可在**不登录账号、完全离线**的状态下运行；不声明短信权限、不监听通知栏、不接入第三方广告或商业埋点。
- **无需 Root / Xposed**：基于 Android 无障碍服务与系统截图能力，在微信、支付宝付款成功页自动弹出**果冻灵动胶囊**，2 秒无感入账并支持当场改分类、切账本或一键撤销。
- **端侧裁剪 PP-OCRv6 Tiny**：5.95 MiB 离线权重 + 定制裁剪的 ONNX Runtime / OpenCV 原生运行库，本地提取实付金额、商户、时间、订单号与商户 Logo，并在单次请求后即时释放内存会话。
- **整页手绘原创主题架构**：仓库内置轻量核心主题（默认「奶油蜜桃软糖」+「浅海琉璃」+ 经典回退模式），并支持通过独立 Release 主题包与 SHA-256 校验按需扩展更多纯原创整页重绘主题。
- **全栈可自部署**：除 Android 客户端外，仓库完整开源了 **Supabase 自托管后端（`backend/`）**、**Vue Vben 管理后台（`admin/`）** 与 **零依赖静态官网（`website/`）**，支持个人或家庭私有化云同步。

## 核心能力（v1.0.1）

- **支付自动秒记与灵动胶囊**：识别受支持的微信、支付宝等支付成功页，顶部弹出灵动胶囊自动入账，支持点按原地改分类、切账本、标 `#待报销` 或一键撤销；漏记时支持摇一摇补记、控制中心「识屏记账」磁贴按需识别、一句话智能速记或导入截图补录。
- **内置核心主题 + 独立主题包**：默认提供「奶油蜜桃软糖」与「浅海琉璃」两套高完成度主题（含算式软糖键盘、定制插画与触感反馈），并可通过 [独立原创主题包指南](docs/THEME_PACKS.md) 按需安装或自制更多原创整页主题。
- **桌面微件家族 V2**：提供「月度预算与 28 天热力看板（4×2）」「今日支出（2×2）」与「贴纸一键秒记（2×2 / 1×1）」原生桌面小组件，支持 5 款核心皮肤切换。
- **二级分类树与纯端侧问账**：内置 12 大类 26 子类及商户自动归类规则；全能搜索支持本地自然语言问账（如「今年咖啡花了多少」），秒出总额、笔数、均价与月度分布。
- **三层真家底与泛资产台账**：剥离受限专款、近期固定账单与负债，算清眼下真正能花的可用净资产与自由生活跑道；涵盖心愿储蓄罐、信用卡账期、分期摊销、装备按天回本、购物冷静期与借垫人情簿。
- **多账本、免装 H5 多人 AA 与复盘**：支持多账本独立核算、账单批量迁移、最少转账 AA 结算与报销单导出，以及月度消费光谱与隐私脱敏复盘海报。
- **24 枚软陶里程碑勋章**：零连签焦虑、只增不减的正向陪伴勋章展柜。
- **备份对账与可选云同步**：支持本地 ZIP 完整备份、标准 CSV / 钱迹格式导入导出、微信与支付宝官方账单本地内存流式对账；按需连接自托管 Supabase 后开启多端增量同步与逐条冲突裁决。

## 界面预览

以下截图均来自应用真实渲染，全部使用**合成示例数据**（零真实隐私信息）：

| 服务首页 · 钱袋驾驶舱 | 账本明细 · 二级分类 | 软糖算式键盘记账 |
| :---: | :---: | :---: |
| <img src=".github/screenshots/ui-home.webp" width="250" alt="服务首页与月度钱袋驾驶舱" /> | <img src=".github/screenshots/ui-ledger.webp" width="250" alt="账本明细与二级分类" /> | <img src=".github/screenshots/ui-manual.webp" width="250" alt="奶油软糖算式键盘" /> |

| 收支光谱 · 消费洞察 | 我的资产 · 三层真家底 | 我的 · 勋章架与版本提醒 |
| :---: | :---: | :---: |
| <img src=".github/screenshots/ui-statistics.webp" width="250" alt="收支统计与消费洞察" /> | <img src=".github/screenshots/ui-assets.webp" width="250" alt="我的资产与三层真家底" /> | <img src=".github/screenshots/ui-settings.webp" width="250" alt="个人页与勋章展柜" /> |

<details>
<summary>展开查看 24 枚勋章墙、二级分类、全能问账、热敏小票详情与备份对账</summary>

| 24 枚里程碑软陶勋章墙 | 全场景二级分类树 | 全能搜索与本地问账 |
| :---: | :---: | :---: |
| <img src=".github/screenshots/ui-milestones.webp" width="250" alt="24枚软陶勋章墙" /> | <img src=".github/screenshots/ui-categories.webp" width="250" alt="二级分类树管理" /> | <img src=".github/screenshots/ui-search.webp" width="250" alt="全能搜索与本地问账" /> |

| 版本更新日志弹窗 | 热敏小票账单详情 | 备份中心与加密对账 |
| :---: | :---: | :---: |
| <img src=".github/screenshots/ui-about-updates.webp" width="250" alt="版本更新日志弹窗" /> | <img src=".github/screenshots/ui-record-detail.webp" width="250" alt="热敏小票账单详情" /> | <img src=".github/screenshots/ui-backup.webp" width="250" alt="备份中心与加密对账" /> |

| 每日收支趋势 | 截图识别结果 | 授权设置汇总 |
| :---: | :---: | :---: |
| <img src=".github/screenshots/ui-daily-trend.webp" width="250" alt="每日收支趋势" /> | <img src=".github/screenshots/ui-recognized-bill.webp" width="250" alt="截图识别结果" /> | <img src=".github/screenshots/ui-permission-summary.webp" width="250" alt="授权设置汇总" /> |

</details>

## 仓库架构

| 目录 | 职责说明 |
| --- | --- |
| [`app/`](app/) | Android 客户端：无障碍采集队列、本地 OCR、SQLite 账本、备份恢复、桌面微件与 WebView 界面 |
| [`core/`](core/) | 纯 Kotlin 领域核心：金额模型、支付页面判定、账单语义解析与跨前后台去重规则（无 Android 依赖） |
| [`third_party/ocr-runtime/`](third_party/ocr-runtime/) | 裁剪后的 ONNX Runtime / OpenCV 原生 AAR、模型锁文件与第三方许可说明 |
| [`backend/`](backend/) | 自托管 Supabase（`v0.8.4`）编排、PostgreSQL 迁移、RLS 策略、管理网关与运维脚本 |
| [`admin/`](admin/) | 基于 Vue Vben Admin（Ant Design Vue）的业务与运营管理后台 |
| [`website/`](website/) | 零外部依赖的产品介绍静态官网，内置灵动胶囊与桌面微件交互演示 |
| [`scripts/`](scripts/) | 构建输入准备、安全合规检查、主题包打包与 Playwright 浏览器回归脚本 |
| [`docs/`](docs/) | 独立主题包架构说明与扩展开发文档 |

## 快速开始

### 1. 直接安装体验（Android 11+ ARM64）

1. 前往 [GitHub Releases](https://github.com/ssq123123/77jizhang/releases/latest) 下载 `77-ledger-*-arm64-v8a.apk`（同页提供 SHA-256 校验值与构建来源清单）。
2. 安装后即可纯离线手动记账；如需付款自动秒记，前往「我的 → 自动记账 · 灵动胶囊」开启微信 / 支付宝开关并按引导授权「77记账 · 页面识别」。
3. 换机或卸载前，请通过「我的 → 账单与备份」导出完整 ZIP 备份。

### 2. 从源码构建 Android 客户端

环境要求：**JDK 21**、**Python 3.11+**、**Node.js 22**、Android SDK **Platform 36** / **Build Tools 35.0.0** / **NDK 27.1.12297006**。

```bash
# 1. 拉取并校验锁定版本的 Paddle SDK 与 PP-OCRv6 Tiny 模型（SHA-256 校验）
python3 scripts/prepare-ledger-build.py

# 2. 运行核心测试、Android 单元测试与 Lint
./gradlew :core:test :app:testDebugUnitTest :app:lintDebug

# 3. 构建 ARM64 Debug APK（输出在 app/build/outputs/apk/debug/）
./gradlew -PledgerAbi=arm64-v8a :app:assembleDebug
```

> Windows PowerShell 请将 `./gradlew` 替换为 `.\gradlew.bat`，并将 `python3` 替换为 `python`。更多 DBG 热更新与打包细节见 [.github/REFERENCE.md](.github/REFERENCE.md#从源码构建)。

### 3. 自托管后端与管理后台

仅需纯本机离线记账时，**无需部署后端**。如需多端云同步、共享账本或后台管理，可一键启动自托管 Supabase：

```bash
# 初始化本地随机密钥并生成 backend/.env（已在 .gitignore 中忽略，不会入库）
node backend/setup.mjs

# 启动容器并执行数据库迁移
cd backend
docker compose up -d
node migrate.mjs
```

- API 与管理网关默认监听 `http://127.0.0.1:54321`（USB 真机联调可使用 `adb reverse tcp:54321 tcp:54321`）。
- Android 客户端构建时仅读取公开的 API 地址与 `anon key`，服务端密钥不进入客户端。
- 生产环境部署、HTTPS 反代、邮件发信与自动备份配置详见 [`backend/ops/systemd/README.md`](backend/ops/systemd/README.md)。

## 技术深度

### 为什么选择 PP-OCRv6 Tiny？

支付账单识别更关心**实付金额、订单号、退款状态与可控包体**。我们在同一批 **19 张图片**（13 张授权真实截图 + 6 张合成边界图）和同一账单解析器下实测对比了 ML Kit Chinese、PP-OCRv5 mobile 与 PP-OCRv6 tiny：

| 历史同图实测（单引擎研究包） | PP-OCRv6 Tiny 精简版 | ML Kit Chinese |
| --- | ---: | ---: |
| 模型权重体积 | ~5.95 MiB | 内置捆绑 |
| 真实支出最终金额正确 | **10 / 10** | 9 / 10 |
| 最终订单号精确匹配 | **7 / 7** | 6 / 7 |
| 暖态 OCR 中位数（x86_64 API 30） | **464 ms** | 1,140 ms |
| ARM64 独立研究 APK 体积 | 20.44 MiB | 13.94 MiB |

- 通过按模型算子裁剪 ONNX Runtime 与 OpenCV 模块，研究包体积从 53.48 MiB 压缩至 20.44 MiB，且未量化模型权重或删减中文词典。
- 生产应用默认关闭 CPU arena、串行解码与识别、每次请求结束释放引擎会话，控制后台内存常驻。
- 完整口径与原始摘要哈希见 [`.github/benchmarks/ocr-selection.json`](.github/benchmarks/ocr-selection.json)，运行库构建与修改说明见 [`third_party/ocr-runtime/README.md`](third_party/ocr-runtime/README.md)。

### 无障碍兼容与隐私边界

- 针对部分微信支付成功页在普通无障碍服务下返回空根节点的问题，我们通过同设备只读 **A→B→A** 对照验证并提供了可完整审查的[兼容入口](app/src/main/java/com/google/android/accessibility/selecttospeak/SelectToSpeakService.kt)（仅继承本应用 `ScreenCaptureService`，系统显示名仍为「77记账 · 页面识别」，`isAccessibilityTool=false`，未引入任何外部闭源库）。
- **严格隐私前置拦截**：密码页、验证页、可编辑输入框、不可读空树与系统 `FLAG_SECURE` 保护窗口一律跳过截图；不申请 `READ_SMS`、`RECEIVE_SMS` 或通知监听权限。详见 [.github/REFERENCE.md](.github/REFERENCE.md#微信成功页的兼容入口与验证)。

## 开源路线图与参与共建

我们非常欢迎开发者、设计师与记账爱好者一起完善 77记账！以下是优先欢迎的贡献方向：

- **支付与账单解析适配**：补充不同版本微信 / 支付宝 / 银行账单与主流商城收银台的解析规则与合成单测（`core/`）。
- **纯原创整页主题包**：按 [主题包规范](docs/THEME_PACKS.md) 创作无第三方版权 IP 风险的原创主题包与配色方案。
- **端侧能力增强**：更多机型 ARM64 实机识别延迟 / 功耗基准数据、多币种与更多第三方账单导入模板。
- **自托管与生态**：Docker 一键部署增强、文档完善与多语言（i18n）支持。

提交 PR 前请阅读 [贡献指南（CONTRIBUTING.md）](CONTRIBUTING.md) 与 [行为准则（CODE_OF_CONDUCT.md）](CODE_OF_CONDUCT.md)；发现安全或隐私边界问题请遵循 [安全报告指引（SECURITY.md）](SECURITY.md)。版本演进记录见 [CHANGELOG.md](CHANGELOG.md)。

## 社区交流

- **GitHub Discussions**：[功能建议、自部署交流与使用问答](https://github.com/ssq123123/77jizhang/discussions)
- **GitHub Issues**：[缺陷反馈与需求追踪](https://github.com/ssq123123/77jizhang/issues)
- **LINUX DO**：[linux.do](https://linux.do/) · 真诚、友善、团结、专业，欢迎佬友交流体验与共建。
- **微信交流群**：添加维护者微信号 **`gzs-47`**（备注 `77记账`）拉你进开源交流群。

## 开源许可

- 本项目源代码与自研内容采用 **[GNU General Public License v3.0 (GPL-3.0-only)](LICENSE)** 协议开源。你可以自由使用、研究、修改和再分发，分发衍生作品时须遵循 GPL v3.0 对应的源码公开与同协议分发要求。
- 第三方开源组件、模型权重（PaddleOCR / ONNX Runtime / OpenCV / Vue Vben Admin / Supabase 等）与素材归属及原始许可声明详见 [`NOTICE.md`](NOTICE.md)。
