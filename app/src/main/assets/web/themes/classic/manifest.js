'use strict';

{
  const root = 'themes/classic/';
  LedgerThemes.register({
    id: 'classic',
    title: '77记账经典',
    root,
    styles: [
        "foundation/v21.css",
        "foundation/app.css",
        "overlays/permission.css",
        "foundation/settings-v30.css",
        "foundation/polish-base.css",
        "pages/polish-ledger.css",
        "pages/polish-stats.css",
        "pages/trend.css",
        "pages/polish-assets.css",
        "pages/asset-account-editor.css",
        "pages/asset-cfo.css",
        "pages/polish-settings.css",
        "pages/vip.css",
        "overlays/polish-record.css",
        "overlays/polish-manual.css",
        "overlays/polish-setup.css",
        "pages/budget-home.css",
        "pages/plan-savings.css",
        "pages/plan-details.css",
        "pages/wish-lifecycle.css",
        "pages/expense-category.css",
        "pages/account-profile.css",
        "pages/theme-settings.css",
        "pages/nextgen-growth.css",
        "../theme-2/pages/statement-reconcile.css"
    ],
    shell: ClassicThemeShell,
    pages: Object.assign({}, ClassicBookPages, ClassicPlanPages, ClassicProfilePages, ClassicEditorForms, ClassicThemeSettingsPages),
    overlays: {...ClassicThemeOverlays, ...ClassicThemeOverlayFrames, ...ClassicThemePermissionViews},
    pickers: {...ClassicThemePickers, ...ClassicThemePickerFields, ...ClassicThemePickerOptions},
    components: ClassicThemeComponents,
    preview: Object.fromEntries(['home', 'ledger', 'manual', 'plans', 'settings', 'picker'].map(scene => [scene, root + 'previews/' + scene + '.webp']))
  });
}
