'use strict';

{
  const root = 'themes/theme-2/';
  LedgerThemes.register({
    id: 'theme-2',
    title: '主题二',
    root,
    styles: [
        "foundation/v21.css",
        "foundation/app.css",
        "overlays/permission.css",
        "foundation/settings-v30.css",
        "foundation/polish-base.css",
        "pages/polish-ledger.css",
        "pages/polish-stats.css",
        "pages/screenshot-review.css",
        "pages/trend.css",
        "pages/trend-month.css",
        "pages/polish-assets.css",
        "pages/asset-account-editor.css",
        "pages/asset-cfo.css",
        "pages/asset-review-editor.css",
        "pages/polish-settings.css",
        "pages/vip.css",
        "overlays/polish-record.css",
        "overlays/polish-manual.css",
        "overlays/polish-setup.css",
        "pages/budget-home.css",
        "overlays/monthly-budget.css",
        "overlays/action-confirm.css",
        "pages/plan-savings.css",
        "pages/plan-details.css",
        "pages/wish-lifecycle.css",
        "pages/expense-category.css",
        "pages/account-profile.css",
        "pages/theme-settings.css",
        "overlays/sheet-motion.css",
        "overlays/stats-category.css",
        "pickers/category-icons.css",
        "pickers/selection-list.css",
        "pickers/month-picker.css",
        "pickers/form-pickers.css",
        "overlays/warm-sheets.css",
        "pages/nextgen-growth.css"
    ],
    shell: ThemeTwoThemeShell,
    pages: Object.assign({}, ThemeTwoBookPages, ThemeTwoPlanPages, ThemeTwoProfilePages, ThemeTwoEditorForms, ThemeTwoThemeSettingsPages,
      { 'screenshot-review': ThemeTwoScreenshotReviewPage, 'asset-review-editor': ThemeTwoAssetReviewPage }),
    overlays: {...ThemeTwoThemeOverlays, ...ThemeTwoThemeOverlayFrames, ...ThemeTwoThemePermissionViews, ...ThemeTwoMonthlyBudget},
    pickers: {...ThemeTwoThemePickers, ...ThemeTwoThemePickerFields, ...ThemeTwoThemePickerOptions},
    components: ThemeTwoThemeComponents,
    preview: Object.fromEntries(['home', 'ledger', 'manual', 'plans', 'settings', 'picker'].map(scene =>
      [scene, root + 'previews/' + (scene === 'manual' ? 'manual-category-icons' : scene) + '.webp']))
  });
}
