# 独立原创主题包架构与创作指南

为了让开源主仓库保持轻快（避免数百 MB 插画图片拖慢 `git clone` 与安装包体积），同时严格杜绝第三方版权 IP 风险，**77记账（77 Ledger）** 采用**「轻量核心内置 + 独立原创主题包按需扩展」**的架构。

---

## 1. 主仓库内置的 3 套核心主题

以下 3 套核心主题随主仓库与 APK 默认内置，开箱即用、100% 离线可用：

| 主题 ID | 展示名称 | 角色与说明 |
| --- | --- | --- |
| `theme-2` | **奶油蜜桃软糖** | 默认主主题。柔亮粉奶底色、软糖立体图标、算式软糖键盘与钱袋驾驶舱。 |
| `theme-3` | **浅海琉璃** | 内置清爽海玻璃主题。晴日水波焦散质感、吹制海玻璃图标与配套算式键盘。 |
| `classic` | 经典账页（回退模式） | 极简高对比度轻量界面，用作系统兼容与内部回退兜底。 |

配套原生桌面微件（Widget V2）默认内置 5 套核心配色皮肤：`CLASSIC_PEACH`、`MINT_SODA`、`TARO_VELVET`、`GILT_HONEY`、`NORDIC_TITANIUM`。

---

## 2. 独立原创主题包机制（`ThemePackManager`）

应用内已实现基于 **SHA-256 完整性校验 + 原子解压安装** 的动态主题包加载器 [`ThemePackManager.kt`](../app/src/main/java/net/ankio/ledger/ui/theme/ThemePackManager.kt)：

- **构建期配置资源源**：通过 Gradle 属性 `-PthemePackBaseUrl=https://your-host/theme-packs/`（或自托管 Supabase 静态目录 / GitHub Releases 附件直链）指定 `manifest.json` 与 `<theme-id>.zip` 的下载地址。
- **本地完整性与路径安全校验**：
  - 仅允许安装合法主题 ID（`^[a-z0-9][a-z0-9-]{1,40}$`）；
  - 下载后严格校验压缩包及包内逐文件 SHA-256，防止被篡改或 Zip Slip 路径穿越；
  - 主题包仅存放静态 CSS、插画 WebP/SVG 与 `manifest.js` 元数据，隔离存储于应用私有目录 `files/theme-packs/<id>/`。

---

## 3. 如何打包自制原创主题包

你可以参考 `app/src/main/assets/web/themes/theme-3/` 的目录结构创作新的纯原创主题，然后使用仓库脚本打包生成 `.zip` 与 `manifest.json`：

```bash
python3 scripts/package-theme-packs.py --out output/my-theme-packs
```

脚本会自动跳过内置核心主题（`classic`、`theme-2`、`theme-3`），为新主题生成：
- `<theme-id>.zip`：包含主题样式、插画与 `previews/` 预览图；
- `manifest.json`：包含每个主题包的 `zipSha256`、`zipBytes`、`fileCount` 及包内所有文件的 SHA-256 校验表。

---

## 4. 社区主题贡献版权红线（必读）

我们非常欢迎社区设计师和开发者通过 GitHub Releases 或 PR 分享原创主题包！提交或分享前请务必遵守以下红线：

1. **100% 原创或明确公有领域（Public Domain）**：仅接受作者完全原创美术作品，或已明确进入全球公有领域的历史名画/传统纹样（如 19 世纪经典油画、传统建筑与民俗器物）。
2. **严禁第三方商业 IP**：**禁止**包含任何受版权或商标保护的动漫、游戏、电影、潮玩角色、品牌 Logo 或近似变体（如迪士尼/皮克斯、任天堂、三丽鸥、日漫、手游角色等）。
3. **开源许可兼容**：提交至主仓库或官方主题包合集的主题须采用 **GNU GPL v3.0** 或 **CC-BY-SA 4.0 / CC0** 等兼容自由许可，并在 `NOTICE.md` 中如实声明素材来源。
4. **视觉与无障碍底线**：遵守暗/亮色文本对比度不低于 WCAG AA 标准（正文 ≥ 4.5:1），不得使用 `backdrop-filter` 造成中低端 Android WebView 掉帧，并确保在 `320px` 窄屏与 `1.5x` 大字体下无横向溢出。
