# 主题二视觉设计规范（v1.0 · 奶油蜜桃软糖风）

> 本文档是 `themes/theme-2`（主题二）及 Android 原生 `ui/theme/second/` 的**唯一权威视觉标准**。后续所有主题二页面、弹窗、选择器、JS 动态注入样式、Canvas 海报及原生面板均须严格遵守本规范，不得擅自混入羊皮纸、牛皮纸、暗砖红或复古衬线风格。

---

## 一、风格定位与五大视觉基因

主题二的视觉定位为 **奶油蜜桃软糖风（Soft Kawaii Clay / Pastel Cream-Peach UI）**：

1. **高明度粉奶柔光画布**：页面底色接近纯白（`#FFFBF7`），顶部左右角点缀极淡的蜜桃腮红粉（`#FFE7E6`）与奶油鹅黄（`#FFF3DE`）柔光，整体保持“白、亮、透、有气色”，绝不泛黄发暗。
2. **纯白大圆角棉花糖无框浮卡**：业务卡片与弹窗主体使用纯净白色（`#FFFFFF`），圆角为 `20px ~ 28px`，**不画深棕实线边框**，仅以极浅白高光描边（`rgba(255, 255, 255, .92)`）或极轻微暖粉分割线搭配柔和漫反射阴影“浮”在画布上。
3. **果冻渐变发光主按钮（Jelly CTA）**：主按钮、FAB、选中 Tab 胶囊、激活开关与主进度条统一使用明亮的 **蜜桃橘 → 珊瑚红渐变（`linear-gradient(110deg, #FFA062 0%, #FA6552 100%)`）**，全圆胶囊造型，配顶部白色内高光与同色系珊瑚光晕阴影。
4. **马卡龙五色粉彩语义体系**：状态标签、分类圆底、快捷添加胶囊及规则徽章按语义分别采用 **蜜桃粉、薄荷绿、天空蓝、奶油黄、香芋紫** 五色粉彩，活泼明快、各司其职，禁止全员灰黄。
5. **Q 版圆头描边贴纸与 3D 软陶情绪化图标**：主视觉空状态插画保留 3D 软陶/玻璃糖果感；列表/分类/心愿图标保持 **正圆马卡龙浅底 + 圆润暖棕描边贴纸风**，全站统一无衬线现代圆润字体。

---

## 二、权威 `--t2-*` Token 清单

所有主题二样式统一引用 `foundation/theme-tokens.css` 中定义的 `--t2-*` Token（同时该文件会同步映射主题二作用域下的 `--hm-*` 变量）：

### 1. 画布与表面层级

| Token | 标准值 | 用途 |
| --- | --- | --- |
| `--t2-canvas-base` | `#fffbf7` | 页面/窗口底色基准 |
| `--t2-canvas-flat` | `#fffbf6` | 纯色底兜底、Android 状态栏/导航栏底色 |
| `--t2-canvas-glow-peach` | `#ffe7e6` | 顶部右上角蜜桃腮红柔光 |
| `--t2-canvas-glow-cream` | `#fff3de` | 顶部左上角奶油鹅黄柔光 |
| `--t2-canvas` | 复合双径向柔光 + 线性暖白渐变 | 全站页面画布标准背景 |
| `--t2-surface` | `#ffffff` | 标准浮卡、居中/底部弹窗主体 |
| `--t2-surface-soft` | `#fffefd` | 次级纯白浮层 |
| `--t2-surface-peach` | `linear-gradient(125deg, #fff5e6 0%, #fff0ea 60%, #ffeae8 100%)` | Hero 重点卡（资产总卡、账号卡、月报/总结重点卡） |
| `--t2-well` | `#f7f4f1` | 输入框、次按钮、分组内槽、关闭圆钮底 |
| `--t2-well-hover` | `#efeae5` | 内槽/次按钮按下或高亮态 |
| `--t2-well-active` | `#e8e1db` | 内槽深按下态 |
| `--t2-track` | `#f2ece7` | 进度条空轨、分段控制器底槽、关闭态开关轨 |
| `--t2-glass` | `rgba(255, 255, 255, .86)` | 悬浮奶白胶囊按钮底色 |
| `--t2-glass-border` | `rgba(255, 255, 255, .92)` | 浮卡/悬浮胶囊顶高光边框 |
| `--t2-scrim` | `rgba(38, 28, 24, .36)` | 标准弹窗遮罩 |
| `--t2-scrim-strong` | `rgba(38, 28, 24, .46)` | 深层或图片查看器遮罩 |

### 2. 文字与分割线

| Token | 标准值 | 用途 |
| --- | --- | --- |
| `--t2-ink` | `#221b18` | 主标题、核心正文、金额主字 |
| `--t2-ink-2` | `#5e534d` | 次级正文、次按钮文字、表单标签 |
| `--t2-muted` | `#8c8079` | 辅助说明、时间戳、次级元数据 |
| `--t2-faint` | `#b5aba5` | 输入占位符、禁用文字、弱箭头 |
| `--t2-line` | `rgba(50, 35, 28, .07)` | 极轻分割线、白卡微弱外轮廓 |
| `--t2-line-strong` | `rgba(50, 35, 28, .12)` | 较明确分隔线、默认虚线框线 |

### 3. 主品牌珊瑚蜜桃 & 果冻渐变

| Token | 标准值 | 用途 |
| --- | --- | --- |
| `--t2-accent` | `#ea5e44` | 重点金额、激活文字、链接、焦距色 |
| `--t2-accent-strong` | `#d94f35` | 浅蜜桃底上的加深强调字色 |
| `--t2-accent-deep` | `#c4412a` | 深珊瑚强调文字 |
| `--t2-accent-soft` | `#fff0ea` | 浅蜜桃胶囊/选中行/轻提示底 |
| `--t2-accent-soft-2` | `#ffe5db` | 浅蜜桃按下/加深底 |
| `--t2-accent-border` | `rgba(250, 118, 92, .32)` | 选中框线 |
| `--t2-cta` | `linear-gradient(110deg, #ffa062 0%, #fa6552 100%)` | 主按钮、FAB、开关开态、主进度条 |
| `--t2-cta-press` | `linear-gradient(110deg, #f29152 0%, #eb5442 100%)` | 主按钮按下态 |
| `--t2-cta-shadow` | `0 8px 18px -6px rgba(250, 101, 82, .42), inset 0 1px 0 rgba(255, 255, 255, .36)` | 大主按钮果冻发光阴影 |
| `--t2-cta-shadow-sm` | `0 5px 12px -4px rgba(250, 101, 82, .38), inset 0 1px 0 rgba(255, 255, 255, .32)` | 中小胶囊果冻发光阴影 |
| `--t2-focus-ring` | `0 0 0 3px rgba(250, 101, 82, .16)` | 输入框焦点柔光环 |

### 4. 马卡龙五色粉彩盘 & 危险语义

| 语义色系 | 背景 Token / 值 | 文字 Token / 值 | 边框/扩展 Token |
| --- | --- | --- | --- |
| **蜜桃粉** | `--t2-peach-bg: #ffe4de` | `--t2-peach-ink: #c84b36` | `--t2-peach-edge: rgba(235, 138, 120, .38)` |
| **薄荷绿** | `--t2-mint-bg: #dcf5ea` | `--t2-mint-ink: #237855` | `--t2-mint-edge: rgba(88, 185, 142, .36)` / `--t2-mint-cta` / `--t2-mint-shadow` |
| **天空蓝** | `--t2-sky-bg: #e0efff` | `--t2-sky-ink: #2f69a6` | `--t2-sky-edge: rgba(114, 169, 232, .38)` |
| **奶油黄** | `--t2-butter-bg: #fff0c7` | `--t2-butter-ink: #965f14` | `--t2-butter-edge: rgba(235, 188, 92, .42)` |
| **香芋紫** | `--t2-lavender-bg: #efe6ff` | `--t2-lavender-ink: #6c48a3` | `--t2-lavender-edge: rgba(164, 134, 218, .38)` |
| **危险红** | `--t2-danger-soft: #ffeae9` / `--t2-danger: #f25a55` | `--t2-danger-ink: #cc3833` | `--t2-danger-press: #df4944` / `--t2-danger-shadow` |

### 5. 阴影、圆角、字体与微动效

- **三档阴影**：
  - `--t2-shadow-card`: `0 8px 24px -8px rgba(158, 108, 86, .14), 0 1px 3px rgba(158, 108, 86, .05)`（普通白卡）
  - `--t2-shadow-soft`: `0 4px 12px -4px rgba(145, 102, 82, .12)`（弹窗内列表项/轻卡）
  - `--t2-shadow-pill`: `0 4px 12px -4px rgba(145, 102, 82, .16), inset 0 1px 1px rgba(255, 255, 255, .92)`（悬浮奶白胶囊）
  - `--t2-shadow-modal`: `0 16px 40px -12px rgba(88, 52, 38, .24), 0 2px 8px rgba(88, 52, 38, .06)`（弹窗外壳）
- **圆角阶梯**：
  - `--t2-r-sm: 12px`（小内块）
  - `--t2-r-md: 16px`（输入框、内嵌照片槽、子块）
  - `--t2-r-lg: 20px`（弹窗内卡片行、紧凑面板）
  - `--t2-r-card: 24px`（页面主卡片）
  - `--t2-r-sheet: 28px`（居中弹窗全角 / 底部 Sheet 上双角）
  - `--t2-r-pill: 999px`（所有按钮、筛选器、标签、开关、进度条）
- **字体栈与数字对齐**：
  - 全局无衬线 `--t2-font-sans`；所有金额/百分比/日期数启用 `font-variant-numeric: tabular-nums`。
  - **禁止引入任何古典衬线体**（如 `Noto Serif`、`Georgia`、`Cambria`、`Times New Roman`）。
- **微动效**：在 `@media (prefers-reduced-motion: no-preference)` 下按钮按下使用 `transform: scale(.96)`（约 `140ms cubic-bezier(.2, .8, .2, 1)`）。

---

## 三、组件级硬性标准

### 1. 弹窗（居中 Modal / 底部 Sheet / Picker）
- **主体背景**：必须是纯白 `var(--t2-surface)`（`#ffffff`），严禁使用泛黄纸底 `#fcf8ef`；阴影使用 `var(--t2-shadow-modal)`。
- **遮罩（`::backdrop`）**：统一使用 `var(--t2-scrim)`，**禁止设置 `backdrop-filter`**（保持与 `FluidMotion` 性能约束一致）。
- **顶部栏**：底部弹层居中放置浅暖灰抓手条（`#e5ddd7`）；居中圆润粗体标题；右上角 `30~36px` 圆关闭按钮使用 `var(--t2-well)` 底 + `var(--t2-ink-2)` 图标（关闭按钮须保持在滚动区域之外，且热区 `>= 44px`）。
- **底栏双按钮**：等高 `44~48px` 全圆胶囊，主操作用 `var(--t2-cta)` + `var(--t2-cta-shadow-sm)`，次操作用 `var(--t2-well)` 无框胶囊。

### 2. 按钮 4 级唯一体系
1. **Primary（主操作）**：`var(--t2-cta)` 蜜桃果冻渐变 + `var(--t2-r-pill)` 全圆胶囊 + `var(--t2-cta-shadow)` 橘红发光阴影 + 纯白 `650~700` 字重文字。
2. **Puff White（画布悬浮轻按钮）**：`var(--t2-glass)` 奶白微透胶囊 + `1px solid var(--t2-glass-border)` + `var(--t2-shadow-pill)` 柔阴影（用于顶栏月份选择、月报入口、快速添加、搜索/帮助圆钮）。
3. **Secondary（卡片/弹窗内次按钮）**：`var(--t2-well)` 无框胶囊 + `var(--t2-ink-2)` 字，按下态为 `var(--t2-well-hover)`。
4. **Macaron Chip（快捷入口 / 标签操作）**：马卡龙五色胶囊或浅蜜桃 `var(--t2-accent-soft)` 胶囊，禁止使用棕色硬描边白底小方按钮。

### 3. 分段控制器与筛选胶囊
- **画布独立胶囊组**：未选中为 `var(--t2-glass)` + `var(--t2-shadow-pill)`；选中为 `var(--t2-cta)` + `var(--t2-cta-shadow-sm)` + 纯白文字。
- **卡片/弹窗内分段槽**：槽底 `var(--t2-track)`，激活滑块为 `var(--t2-surface)` + `var(--t2-shadow-soft)` + `var(--t2-accent)` 粗体字。

### 4. 输入框与表单
- 独立输入框采用 `height >= 44px`、`border-radius: var(--t2-r-md)`、`background: var(--t2-well)`、`border: 1px solid var(--t2-line)`。
- 聚焦时切换为 `background: var(--t2-surface)`、`border-color: var(--t2-accent)`、`box-shadow: var(--t2-focus-ring)`。

### 5. Android 原生端对齐（`ui/theme/second/` 与 `res/values/theme_two.xml`）
- `statusBarColor`、`navigationBarColor`、`windowBackground`、`ThemeTwoAppearance.canvas/systemBar` 统一为 `#FFFBF6`（`Color.rgb(255, 251, 246)`）。
- `colorAccent` 与主强调色统一为 `#EA5E44`；`ThemeTwoAlertDialog` 背景为 `#FFFFFF`、主文字为 `#221B18`。
- `ThemeTwoPanel` 外壳使用纯白 `28dp` 圆角无硬棕框；主按钮与识别浮条采用 `#FFA062 -> #FA6552` 渐变胶囊；次按钮使用 `#F7F4F1` 无框胶囊；微信悬浮审核卡片与开关全部对齐珊瑚蜜桃与马卡龙语义色。

---

## 四、“反屎黄”六条一票否决红线

任何主题二新增或修改代码在提交前只要触发以下任意一条，即视为不符合主题二规范：

1. **禁止屎黄 / 牛皮纸 / 羊皮纸色块**：严禁将 `#fcf8ef`、`#f7f2e9`、`#f6f2e9`、`#f6f0eb`、`#f8f3eb`、`#f4ede2`、`#f6eee3`、`#f6efe4`、`#f3eadc`、`#f0e8d8`、`#efdec5`、`#f3dfc0`、`#e2d2bc`、`#f7eedb`、`#c8a786`、`#efe6da`、`#efe5d6`、`#f4e3cc`、`#ead9c4`、`#dfc9b0`、`#e8dccb`、`#e2d3be`、`#dccab7`、`#d8c6b0`、`#e6d8c5`、`#eadfce`、`#f5e8d6`、`#f2e8d9`、`#f6ecde`、`#fbf5ec`、`#faf6ef`、`#fcf5ea`、`#fffaf0` 用作画布、卡片、弹窗、按钮或徽章底色（VIP 专属勋章/流金卡片的局部点缀除外，且不得扩散至普通页面或弹层主体）。
2. **禁止暗沉猪肝红平涂**：主 CTA 与选中态严禁使用 `#a63f26`、`#b94d33`、`#8e331d`、`#b54f34`、`#a74128`，必须使用 `--t2-cta` 或 `--t2-accent`（`#ea5e44`）。
3. **禁止棕色硬描边**：卡片、列表行、次按钮、输入框严禁使用 `#dccab7`、`#e2d3be`、`#e8dccb`、`#d8c6b0` 等棕色硬框线。
4. **禁止硬方角按钮**：按钮、开关、标签、筛选器必须保持 `999px`（`var(--t2-r-pill)`）全圆胶囊，严禁退化为 `8px ~ 12px` 小圆角矩形。
5. **禁止复古衬线或暗黑硬混搭**：普通业务页面及弹层（账单、日趋势、年度总结、统计、资产、高级搜索等）严禁使用 `Noto Serif` / `Georgia` / `Cambria` 衬线体或突然切为黑底金字。
6. **禁止绕过 Token 私写硬编码色值**：所有 WebView CSS 与 JS 注入样式必须使用 `var(--t2-*)`，不得另造局部暖黄变量；且必须兼容 Android 11 WebView（禁用 `color-mix()`、`@layer`、CSS nesting、`@property`）。

---

## 五、验收与回归命令

```powershell
# 1. 色值/字体红线扫描（主题二 CSS 中禁用色与衬线数均应为 0）
$root = "app\src\main\assets\web\themes\theme-2"
Get-ChildItem $root -Recurse -Filter "*.css" | ForEach-Object {
  $text = Get-Content $_.FullName -Raw
  $mud = ([regex]::Matches($text, '(?i)#(fcf8ef|f7f2e9|f6f2e9|f6f0eb|f8f3eb|f4ede2|f6eee3|f6efe4|f3eadc|f0e8d8|efdec5|f3dfc0|e2d2bc|f7eedb|c8a786|efe6da|efe5d6|f4e3cc|ead9c4|dfc9b0|e8dccb|e2d3be|dccab7|d8c6b0|e6d8c5|eadfce|f5e8d6|f2e8d9|f6ecde|fbf5ec|faf6ef|fcf5ea|fffaf0)')).Count
  $brick = ([regex]::Matches($text, '(?i)#(a63f26|b94d33|8e331d|b54f34|a74128)')).Count
  if ($mud -gt 0 -or $brick -gt 0) { "$($_.Name): mud=$mud brick=$brick" }
}

# 2. 重拍主题二脱敏预览图
$env:PLAYWRIGHT_MODULE = "$PWD\tools\ui-checks\node_modules\playwright"
node scripts/capture-theme2-previews.cjs

# 3. 运行全套浏览器回归检查（全部必须 PASS）
Get-ChildItem scripts/check-*.cjs | ForEach-Object { node $_.FullName }

# 4. 源码公开合规检查
python scripts/check-public-source.py
```
