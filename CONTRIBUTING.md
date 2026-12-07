# 参与贡献

欢迎参与 **77记账（77 Ledger）** 的开源共建！提交代码前请阅读 [README](README.md)、[行为准则](CODE_OF_CONDUCT.md)、[NOTICE](NOTICE.md) 与 [LICENSE](LICENSE)。

本项目源代码与自研资产采用 **GNU General Public License v3.0 (`GPL-3.0-only`)** 协议开源（详见 [LICENSE](LICENSE)）；第三方开源组件保留原始许可、来源及修改说明。请确保你提交的代码、插画与素材完全原创或具备 GPL-3.0 兼容授权，严禁提交第三方受版权保护的商业 IP 角色/商标，也不要提交无权公开或未脱敏的个人账单数据。

## 新手友好贡献方向（Good First Issues）

- **支付解析与规则单测（`core/`）**：纯 Kotlin、无 Android 环境依赖，适合快速上手贡献新收银台/账单字段解析规则与边界用例。
- **纯原创主题包（`docs/THEME_PACKS.md`）**：按主题包规范设计并验证原创整页配色与插画资源包（不侵入核心主包体积）。
- **文档、翻译与自部署脚本**：完善中英文文档、常见机型无障碍授权指南、Docker/Nginx 自托管配置示例。
- **前端与 Vben 后台优化**：严格遵循下方「业务后台开发规范」及 Playwright 视觉回归。

## 开发流程

1. 按[构建说明](.github/REFERENCE.md#从源码构建)准备固定 SDK、模型和原生 AAR，再创建主题明确的分支。
2. 保持数据库升级、备份兼容和权限边界；行为变化应在 PR 中说明。
3. 运行受影响的测试。公开提交的测试夹具只使用合成数据；本地业务后台验收使用现有真实服务和数据库，见下文规范。禁止提交真实交易、截图、密钥或未脱敏诊断。
4. 说明问题、修改后的行为、验证命令和未覆盖范围；界面变化提供同尺寸、同状态的改前 / 改后截图。

## 业务后台开发规范

本节是后续后台开发、修复和验收的强制约束，适用于 `admin/` 及 `backend/` 中的管理后台接口。不适用于 Android / WebView 页面，也不以 Supabase Studio 代替业务后台。

### 先查证，再实施

- 后台采用 Vben Admin 的 Ant Design Vue 应用。先查 `admin/apps/web-antd/package.json`、现有页面、适配器和相关接口，再查对应的 [Vben 官方文档](https://doc.vben.pro/guide/introduction/vben.html)。不得凭印象拼组件、猜参数或编造接口。
- 官方文档的示例可能使用其他 UI 库或不同版本。实际 API 以项目已安装版本的类型、源码和适配器为准，不照抄 `antdv-next` 等其他应用的导入，不擅自升级或更换组件库。
- 新增功能、菜单、页面结构或业务流程前，先只读核对代码与数据，按用户要求复述业务流程、改动范围、不做内容和默认做法，获得确认后实施。已确认的范围不再为实现细节反复提问。
- 标准页面沿用已确认的 Vben 设计，不自行重设计。是否需要效果图遵循用户当前指令；不能以“优化界面”为由增加指标、图表、操作或更改业务口径。

### 组件必须复用

| 场景 | 必须优先使用的现有能力 |
| --- | --- |
| 页面和导航 | `@vben/common-ui` 的 `Page`、现有布局和 `src/router/routes/modules/`；保留统一登录、侧栏、面包屑与标签页 |
| 业务列表与搜索 | 从 `#/adapter/vxe-table` 导入 `useVbenVxeGrid`，通过 `formOptions` 和 `gridOptions` 配置 |
| 编辑与改密表单 | 从 `#/adapter/form` 导入 `useVbenForm`、`z`，复用组件适配器及字段校验 |
| 详情与确认 | `useVbenDrawer`、`useVbenModal`，复用其加载、底栏和提交锁定能力 |
| 行内操作 | `VbenTableAction`，集中承载现有详情、编辑、启停等动作 |
| 描述、标签、图片、分段和统计 | 项目现有 Ant Design Vue `Descriptions`、`Tag`、`Image.PreviewGroup`、`Tabs`、`Statistic` 等标准组件 |

依据：[Vben 表格](https://doc.vben.pro/components/common-ui/vben-vxe-table.html)、[Vben 表单](https://doc.vben.pro/components/common-ui/vben-form.html)、[Vben 抽屉](https://doc.vben.pro/components/common-ui/vben-drawer.html)。

- 不再逐页手拼独立的行内搜索表单、分页、表格及校验体系。账本页面复用 `src/views/ledger/shared.ts` 中的搜索配置、金额和时间格式化；跨模块共同需求确实出现时再整理共享位置，不预建抽象。
- 原生 Ant Design Vue 组件并非禁用。应在 Vben 页面、适配器及交互体系内合理组合，不绕过现成封装另造一套后台组件，也不为已有能力安装平行组件库。
- 组件确有能力缺口时，先查源码，再在应用适配层作满足当前需求的最小扩展并说明原因；不得为页面美化直接改 Vben 核心包、覆盖全局样式或移除原生能力。

### 统一布局与密度

- 列表页采用 `Page auto-content-height` 配合 `Grid`，不再给 Grid 额外套一层 Card。搜索区、分隔、工具栏、表头和分页使用 Grid 自带结构。
- 延续当前标准密度：`app.compact=false`、主题字号 `14`、Vxe 表格 `medium`。通过统一偏好和适配器调整，不逐页缩小字号、压控件或添加样式补丁。
- 搜索控件占满各自栅格，标签对齐；沿用单列、`md` 两列、`xl` 三列的响应式配置，不让下拉框随占位字伸缩，不硬编码整页宽高。列最小宽度和固定操作列通过表格原生属性按内容设置。
- 文本左对齐、金额和数量右对齐；金额使用整数分对应的统一格式化及 `tabular-nums`，不在各页另写浮点金额计算。状态使用标准 Tag，常用操作固定在表格右侧。
- 混排 Ant 组件的纵向分区使用 `flex flex-col gap-4` 等现有布局类，避免组件自身 `margin` 覆盖 `space-y-*` 导致间距失效。复用现有主题、圆角、边框与间距，不新建一套 CSS、字体或配色。
- 不添加巨大标题、解释卡片、重复刷新、无接口支撑的导出或装饰性图表。工作台只展示有真实接口支撑的统计和队列。
- 详情保持窄屏全宽、桌面合理宽度，关闭和保存留在原生固定底栏；截图先展示缩略图，点击原生预览查看完整图，不让原图挤占编辑区域。

### 数据与交互必须真实

- 从 `src/api/` 使用统一请求客户端连接现有接口。列表沿用 `proxyConfig.ajax.query` 及真实响应结构；查询和重置回到第一页，翻页继续使用最近一次已提交的筛选条件。分页参数遵循现有接口限制，不把当前页数量当成总数。
- 保留日期范围、收支、状态与用户筛选的原有语义，不擅自改变日期边界或时区口径。跨用户列表使用包含用户身份的稳定行键，不能假定不同用户的记录编号互不重复。
- 区分加载、成功空结果和请求失败。只有成功且无数据时显示“暂无记录”；失败必须显示原因和重试，不把失败转换成空数组、默认金额或成功提示，也不偷偷自动重试。
- 表单复用字段校验，在失焦或提交后反馈具体错误，不在刚打开时批量报错。校验规则先核对实际接口；加载未完成时不能保存，提交期间使用原生锁定，失败保留输入，成功后再提示“已保存”并更新列表。
- 权限必须由服务端校验，隐藏按钮不是权限控制。保留 HttpOnly 会话、CSRF 校验、私有图片访问和操作审计；服务密钥不得进入前端或公开文件。

### 业务边界不能顺手改动

- 未经用户明确确认，不改账号隔离、离线记账、同步冲突、版本校验、退款关系、金额口径及管理员权限。界面重构不得新增业务字段、数据表、迁移、开关、旧数据兼容或猜测式兜底。
- 沿用现有账单可修改范围：商户、分类和备注；退款账单原商户保持只读，金额及退款数据不因编辑被改变。保存仍使用真实版本校验，冲突明确提示，不覆盖新版本。
- 资产余额由用户手动维护，后台资产与分类页保持只读；不能根据账单自动重新计算或修改余额。普通 App 用户不会自动获得后台权限，管理员账号不能通过账号启停操作被停用。

### 实施与验收

- 复用当前项目的开发服务和 HMR；后台 JavaScript、TypeScript、样式和表单修改不触发 Android 构建。先核对端口归属及启动配置，不擅自另开服务、切端口或停止其他项目进程。
- 使用现有真实本地前端、后端、数据库和正常账号验证，不搭临时实例、模拟接口、假权限或演示页面。需要操作的数据直接在本地库准备，并保留可继续办理的样例、入口和标识；私有验收数据不进入 Git。
- 只跑本次直接相关的检查，通过后不重复跑；纯样式只看实际渲染，功能修改必须在真实页面走关键操作。涉及权限、金额、并发或写入时，核对拒绝访问、真实落库、版本冲突及审计等受影响分支。类型检查通过不代表功能可用。
- UI 设计决策遵循已确认的 Vben 约束，由 UI 子代理负责；交付前由独立 UI 子代理查看实际渲染截图，复评层次、密度、尺寸、间距及遮挡。不能以开发者自检代替，也不能声称完成未执行的复评。
- 检查桌面及 `320px`、`390px` 窄屏：筛选完整、无页面横向溢出、原生侧栏默认不遮挡内容、表格自身可横向滚动、详情底栏可操作。截图等待原生动画和图片加载完成，不拿入场中间帧判断布局错误。
- 不操作生产或远程服务器，除非用户当前明确要求。联系真实客户、真实付款或调用收费外部接口须另获授权；页面不显示本地环境、模拟或开发进度说明。

可参考当前 `src/views/ledger/` 下的工作台、用户、账单、资产分类、日志及详情实现；实现与本规范冲突时，修正实现，不另立一套页面规则。

## 代码归属

- `app/src/main/java/net/ankio/ledger/capture/`：权限、页面采集、摇动监听和识别队列。
- `app/src/main/java/net/ankio/ledger/ocr/`：本地识别入口、模型适配、识别会话与商户图标处理。
- `app/src/main/java/net/ankio/ledger/data/`：账本存储、查询、备份恢复和导入导出。
- `app/src/main/java/net/ankio/ledger/ui/` 与 `app/src/main/assets/web/`：Android 窗口、WebView 桥接和界面。
- `core/src/main/kotlin/net/ankio/ledger/core/`：不依赖 Android 的金额、解析、页面判定与去重规则。
- `admin/apps/web-antd/`：Vben 业务后台及应用适配器，遵循上方后台开发规范。
- `backend/`：Supabase 服务配置、数据库迁移与管理后台接口，不承载前端组件或公开服务密钥。

只有一个内置 OCR 实现，统一使用主源码目录。纯业务规则放入 `core`；采集、识别与持久化各自负责自己的边界，不再添加远程 AI 或单应用的转发包装层。数据库、备份和系统服务标识的兼容需要独立评估。

## 检查命令

```sh
python3 scripts/check-public-source.py
python3 scripts/prepare-ledger-build.py
bash ./gradlew -PledgerPython=python3 :core:test :app:testDebugUnitTest :app:lintDebug
```

浏览器回归使用锁定的开发依赖：

```sh
npm ci --prefix tools/ui-checks --ignore-scripts --no-audit --no-fund
npx --prefix tools/ui-checks playwright install chromium
PLAYWRIGHT_MODULE="$PWD/tools/ui-checks/node_modules/playwright" node scripts/check-record-motion.cjs
PLAYWRIGHT_MODULE="$PWD/tools/ui-checks/node_modules/playwright" node scripts/check-tab-navigation.cjs
PLAYWRIGHT_MODULE="$PWD/tools/ui-checks/node_modules/playwright" node scripts/check-ledger-optimization.cjs
PLAYWRIGHT_MODULE="$PWD/tools/ui-checks/node_modules/playwright" node scripts/check-ledger-search.cjs
```

Windows 使用 `gradlew.bat`，通过 `$env:PLAYWRIGHT_MODULE` 设置模块路径。新依赖须说明用途、许可和包体影响；原生库或模型更新须同步锁文件、通知、复现步骤与回归结果。

## 支付自动识别回归检查点

微信 / 支付宝适配、窗口读取、截图队列或去重变更，应按影响范围验证以下行为，并在 PR 中说明实际测试的应用版本、系统、设备及未覆盖项：

- **触发与时序**：首次进入成功页，无需退出重进或打开77记账；处理中到来的新事件可继续检查，迟到的节点响应须重新确认当前窗口。截图成功后离开页面仍能完成本地识别；截图前目标改变须停止采集。
- **可读性与金额**：覆盖可见文本、内容描述、分组和深层节点；区分实付、原价与优惠券 / 奖励。只有营销金额或多个真实金额冲突时应拒绝自动识别。
- **隐私边界**：空树、密码 / 验证 / 可编辑控件、遍历被截断及未知窗口不得请求截图；摇一摇也不能绕过敏感页面检查。历史详情不作为即时付款自动采集。
- **跨前后台去重**：同一成功页在切后台返回、窗口重建、服务重连后仍只入账一次；新付款流程中的第二笔同金额交易可以入账。微信、支付宝分别验证，并检查交易号优先和无交易号两条路径。
- **权限与运行状态**：自动识别无需开启摇一摇，不依赖通知、悬浮窗授权或额外前台服务；电池优化撤销后刷新，自启动和任务加锁的人工确认可重置、重开，不将人工记录写成实时系统授权。

对应入口：核心规则 [PaymentPageDetectorTest](core/src/test/kotlin/net/ankio/ledger/core/PaymentPageDetectorTest.kt)，Android 集成 [WechatAutoPaymentTest](app/src/androidTest/java/net/ankio/ledger/WechatAutoPaymentTest.kt)（含支付宝场景）、[PaymentVisitsTest](app/src/androidTest/java/net/ankio/ledger/PaymentVisitsTest.kt)、[PaymentRecognitionQueueTest](app/src/androidTest/java/net/ankio/ledger/PaymentRecognitionQueueTest.kt)、[BackgroundSettingsSyncTest](app/src/androidTest/java/net/ankio/ledger/BackgroundSettingsSyncTest.kt) 与 [PermissionTrimTest](app/src/androidTest/java/net/ankio/ledger/PermissionTrimTest.kt)。涉及合成支付应用的集成用例需先准备其测试夹具，不能在装有真实微信或支付宝的个人设备上用同包名夹具覆盖安装。

合成页面与模拟器用例用于验证链路和边界，不代替真实付款应用的兼容性、功耗或性能测试；记录耗时时应区分节点读取、截图、OCR、落库与提示，不把历史单引擎 OCR 耗时当作完整无感记账延迟。当前 CI 的具体必跑范围以 [Android workflow](.github/workflows/android.yml) 为准。

## Issue 与 PR

缺陷报告需提供应用版本、Android / 设备型号、最少复现步骤、预期与实际结果。识别问题使用合成或完全脱敏的图片，不把单一设备验证写成所有机型兼容。安全问题遵循 [SECURITY.md](SECURITY.md)。
