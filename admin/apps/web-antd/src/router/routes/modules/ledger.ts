import type { RouteRecordRaw } from 'vue-router';
const routes:RouteRecordRaw[]=[
  {path:'/workspace',name:'Workspace',component:()=>import('#/views/ledger/workspace.vue'),meta:{title:'工作台',icon:'lucide:layout-dashboard',order:0,authority:['ledger_admin']}},
  {path:'/users',name:'Users',component:()=>import('#/views/ledger/users.vue'),meta:{title:'用户管理',icon:'lucide:users',order:1,authority:['ledger_admin']}},
  {path:'/growth',name:'GrowthFunnel',component:()=>import('#/views/ledger/growth-funnel.vue'),meta:{title:'增长与留存',icon:'lucide:trending-up',order:2,authority:['ledger_admin']}},
  {path:'/vip-codes',name:'VipCodes',component:()=>import('#/views/ledger/vip-codes.vue'),meta:{title:'兑换码管理',icon:'lucide:ticket',order:3,authority:['ledger_admin']}},
  {path:'/ops-config',name:'OpsConfig',component:()=>import('#/views/ledger/ops-config.vue'),meta:{title:'运营与版本',icon:'lucide:sliders-horizontal',order:4,authority:['ledger_admin']}},
  {path:'/tickets',name:'Tickets',component:()=>import('#/views/ledger/tickets.vue'),meta:{title:'客服工单',icon:'lucide:message-square-text',order:5,authority:['ledger_admin']}},
  {path:'/records',name:'Records',component:()=>import('#/views/ledger/records.vue'),meta:{title:'账单管理',icon:'lucide:receipt-text',order:6,authority:['ledger_admin'],fullPathKey:false}},
  {path:'/assets',name:'Assets',component:()=>import('#/views/ledger/assets.vue'),meta:{title:'资产与分类',icon:'lucide:wallet-cards',order:7,authority:['ledger_admin']}},
  {path:'/plans',name:'LifePlans',component:()=>import('#/views/ledger/life-plans.vue'),meta:{title:'生活计划',icon:'lucide:calendar-days',order:8,authority:['ledger_admin']}},
  {path:'/reports',name:'BillReports',component:()=>import('#/views/ledger/bill-reports.vue'),meta:{title:'账单统计',icon:'lucide:chart-no-axes-column',order:9,authority:['ledger_admin']}},
  {
    path: '/themes',
    name: 'Themes',
    redirect: '/themes/classic',
    meta: { title: '主题', icon: 'lucide:palette', order: 10, authority: ['ledger_admin'] },
    children: [
      {
        path: 'classic',
        name: 'ThemesClassic',
        component: () => import('#/views/theme/index.vue'),
        props: { themeId: 'classic' },
        meta: { title: '主题一 · 77记账经典', authority: ['ledger_admin'] },
      },
      {
        path: 'theme-2',
        name: 'ThemesTwo',
        component: () => import('#/views/theme/theme-plan.vue'),
        props: { themeId: 'theme-2' },
        meta: { title: '主题二', authority: ['ledger_admin'] },
      },
    ],
  },
  {path:'/co-creation',name:'CoCreation',component:()=>import('#/views/ledger/feature-polls.vue'),meta:{title:'共创实验室',icon:'lucide:flask-conical',order:11,authority:['ledger_admin']}},
  {path:'/audit',name:'Audit',component:()=>import('#/views/ledger/audit.vue'),meta:{title:'操作日志',icon:'lucide:scroll-text',order:12,authority:['ledger_admin']}},
];
export default routes;
