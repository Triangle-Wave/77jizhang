import { defineOverridesPreferences } from '@vben/preferences';

const logoSource = `${import.meta.env.BASE_URL}ledger-icon.png`;

export const brandingPreferences = {
  app: { name: import.meta.env.VITE_APP_TITLE, defaultAvatar: logoSource },
  logo: { source: logoSource, sourceDark: logoSource },
};

export const overridesPreferences=defineOverridesPreferences({
  app:{...brandingPreferences.app,defaultHomePath:'/workspace',locale:'zh-CN',accessMode:'frontend',compact:false,
    enablePreferences:false,enableCopyPreferences:false,enableCheckUpdates:false,enableRefreshToken:false},
  copyright:{enable:false},
  logo:brandingPreferences.logo,
  theme:{mode:'light',fontSize:14},
  widget:{languageToggle:false,timezone:false,notification:false,lockScreen:false,refresh:false,fullscreenButtonPosition:'user-dropdown'},
  shortcutKeys:{globalLockScreen:false,globalPreferences:false},
  tabbar:{showRefresh:false},
});
