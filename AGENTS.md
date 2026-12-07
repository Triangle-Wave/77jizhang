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
