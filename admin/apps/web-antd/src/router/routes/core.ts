import type { RouteRecordRaw } from 'vue-router';
import { LOGIN_PATH } from '@vben/constants';
const fallbackNotFoundRoute:RouteRecordRaw={path:'/:path(.*)*',name:'FallbackNotFound',component:()=>import('#/views/_core/fallback/not-found.vue'),meta:{hideInMenu:true,hideInTab:true,title:'页面不存在'}};
const coreRoutes:RouteRecordRaw[]=[
  {path:'/',name:'Root',component:()=>import('#/layouts/basic.vue'),redirect:'/workspace',meta:{hideInBreadcrumb:true,title:'首页'},children:[]},
  {path:'/auth',name:'Authentication',component:()=>import('#/layouts/auth.vue'),redirect:LOGIN_PATH,meta:{hideInTab:true,title:'登录'},children:[
    {path:'login',name:'Login',component:()=>import('#/views/_core/authentication/login.vue'),meta:{title:'登录'}},
  ]},
];
export {coreRoutes,fallbackNotFoundRoute};
