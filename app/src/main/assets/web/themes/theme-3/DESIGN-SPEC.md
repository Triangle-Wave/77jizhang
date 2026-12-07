# 77记账 · 主题三（浅海琉璃 · 浅海浮光琉璃风）权威视觉与交互设计规范

> **定位**：独立完整装扮包 `themes/theme-3/`（VIP 专属旗舰主题），与经典主题（海岸极简）、主题二（奶油蜜桃软糖）、主题四（奶盖猫窝毛毡）、主题五（零钱牧场像素）形成完全差异化的**清凉治愈、手作吹制海玻璃与晴日浅海水波焦散（Sunlit Shallow-Ocean Caustics & Hand-Blown Iridescent Sea-Glass）**微缩立体世界。

## 1. 核心材质与世界观
1. **晴日浅海水波焦散顶栏（`assets/ocean-caustics.webp`）**：清透水蓝阳光折射波纹与四角幻彩贝母贝壳、水滴气泡，向下自然融化至海盐冰雾白（`#EEF8FA`）。
2. **14 枚无底框 3D 吹制海玻璃摆件（`assets/objects/*.webp`）**：乳白磨砂海玻璃、幻彩珍珠贝母、软木塞玻璃漂流瓶与海水绿宝箱，直接悬浮于浅海波光与磨砂白卡之上。
3. **果冻小海獭钱袋中枢（`assets/budget-cockpit-clay.webp`）**：怀抱鎏金 `¥` 珍珠币的半透明水青紫渐变小海獭，搭配四角晶莹露珠高光边框与青绿幻彩气泡进度条。
4. **悬浮海玻璃鹅卵石底栏与钻石加号晶石**：贝壳小屋、琉璃账卷、切面海蓝钻石 `+` 晶石、琉璃日历与幻彩珍珠球。
5. **124 枚琉璃分类图标（`assets/category-icons/*.png`）**：38 枚 3D 吹制琉璃微缩摆件 + 86 枚晴光海玻璃弧面宝石（Cabochon Pebbles）。

## 2. 色彩系统与四款琉璃光感
- **主画布**：`#EEF8FA`（海盐晴冰） / `#FFFFFF`（磨砂白琉璃卡）
- **文字墨色**：深海青岩 `#132E35` / 次级 `#385963` / 辅助 `#668792`
- **主按钮（海蓝果冻 CTA）**：`linear-gradient(180deg, #5CE0DC 0%, #26AEC0 54%, #168CA3 100%)`，内嵌水滴白高光。
- **四款可切换琉璃光感（`data-t3-finish`）**：
  - `aqua`（默认）：海盐晴波
  - `pearl`：幻彩贝母
  - `kelp`：薄荷浅滩
  - `coral`：珊瑚晚汐

## 3. 平台硬约束守则
- `#sheet`、`#sheet .fluid-surface`、`#manual-panel .fluid-surface`、`#record-panel` 严禁投影且保持 `opacity: 1` 纯白不透明背景。
- `dialog::backdrop` 与 `#sheet::backdrop` 严禁 `backdrop-filter`。
- `#primary-navigation` 保持固定几何尺寸与按钮独立点击热区，确保 `FluidMotion` 记账展开锚点测量精准。
- 全面兼容 Android 11 WebView（不使用 `color-mix()`、`@layer`、CSS Nesting 或 `@property`）。
