import type { AccountBucket, AuditRow, TicketCategory, TicketStatus, VipPlanCode } from '#/api/ledger';
import type { VbenFormProps } from '#/adapter/form';

import { ref, shallowRef } from 'vue';
import dayjs from 'dayjs';

import { getUsers } from '#/api/ledger';
import { vipPlanNames } from './vip-display';

export const searchFormConfig = {
  collapsed: false,
  commonConfig: { componentProps: { class: 'w-full' }, labelWidth: 'auto' },
  resetButtonOptions: { content: '重置' },
  showCollapseButton: false,
  submitButtonOptions: { content: '查询' },
  submitOnEnter: true,
  wrapperClass: 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3',
} satisfies Partial<VbenFormProps>;

export function money(cents: number | null) {
  return cents === null ? '未识别金额' : `¥ ${(cents / 100).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function time(value: number | string | null) {
  return value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '暂无记录';
}

export const actionNames: Record<string, string> = {
  'record.update': '修改账单', 'user.enable': '启用账号',
  'user.disable': '停用账号', 'user.password_reset': '重设密码',
  'vip.grant': '开通会员', 'vip.adjust': '调整会员', 'vip.revoke': '撤销会员',
  'vip.plan_price': '修改套餐价格',
  'vip.code_create': '生成兑换码', 'vip.code_void': '作废兑换码',
  'ticket.reply': '回复工单', 'ticket.close': '关闭工单', 'ticket.reward_vip': '工单奖励会员',
  'poll.create': '创建共创议题', 'poll.update': '更新共创议题',
  'ops.config_update': '更新运营配置',
};
export const featurePollStatusNames: Record<'in_progress' | 'planned' | 'shipped', string> = {
  in_progress: '打磨中',
  planned: '规划中',
  shipped: '已上线',
};
export const featurePollStatusColors: Record<'in_progress' | 'planned' | 'shipped', string> = {
  in_progress: 'processing',
  planned: 'purple',
  shipped: 'success',
};
export const ticketCategoryNames: Record<TicketCategory, string> = {
  recognition: '账单识别',
  sync_vip: '同步与会员',
  suggestion: '功能建议',
  other: '其他问题',
};
export const ticketStatusNames: Record<TicketStatus, string> = {
  open: '待处理',
  replied: '已回复',
  closed: '已结单',
};
export const ticketStatusColors: Record<TicketStatus, string> = {
  open: 'warning',
  replied: 'processing',
  closed: 'default',
};
export const resultNames: Record<string, string> = {
  pending: '处理中', succeeded: '已完成', failed: '失败',
};

export function auditTargetName(row: AuditRow) {
  if (row.action === 'vip.plan_price' || row.action === 'vip.code_create') {
    return vipPlanNames[row.target_key as VipPlanCode] ?? row.target_name;
  }
  if (row.action === 'vip.code_void') return row.target_key ?? row.target_name;
  if (row.action === 'poll.create' || row.action === 'poll.update') return row.target_name || row.target_key || '共创议题';
  if (row.action === 'ops.config_update') return '运营与版本配置';
  return row.target_name;
}

export const accountBucketNames: Record<AccountBucket, string> = {
  LIQUID: '活钱日常',
  STEADY: '稳健储蓄',
  GROWTH: '生钱投资',
  RESERVE: '保障固产',
  DEBT: '负债',
};

export const accountBucketColors: Record<AccountBucket, string> = {
  LIQUID: 'processing',
  STEADY: 'success',
  GROWTH: 'purple',
  RESERVE: 'gold',
  DEBT: 'orange',
};

const accountKindLabels: Record<string, string> = {
  bank: '银行卡',
  bank_icbc: '工商银行',
  bank_abc: '农业银行',
  bank_boc: '中国银行',
  bank_ccb: '建设银行',
  bank_bocom: '交通银行',
  bank_cmb: '招商银行',
  bank_psbc: '邮储银行',
  bank_citic: '中信银行',
  bank_spdb: '浦发银行',
  bank_cib: '兴业银行',
  bank_pingan: '平安银行',
  bank_cmbc: '民生银行',
  bank_ceb: '光大银行',
  bank_cgb: '广发银行',
  bank_hxb: '华夏银行',
  bank_bob: '北京银行',
  bank_bos: '上海银行',
  bank_nbcb: '宁波银行',
  bank_mybank: '网商银行',
  bank_webank: '微众银行',
  bank_hsbc: '汇丰银行',
  bank_bochk: '中银香港',
  bank_za: '众安银行',
  wechat: '微信',
  alipay: '支付宝',
  cash: '现金',
  wallet: '电子钱包',
  pay_union: '云闪付',
  pay_ecny: '数字人民币',
  pay_jd: '京东小金库',
  pay_douyin: '抖音零钱',
  pay_meituan: '美团零钱',
  pay_paypal: 'PayPal',
  pay_wise: 'Wise',
  pay_apple: 'Apple 账户',
  pre_transit: '交通卡',
  pre_shop: '商超购物卡',
  pre_meal: '饭卡',
  pre_member: '会员储值卡',
  crypto: '加密资产',
  cry_binance: '币安 Binance',
  cry_okx: '欧易 OKX',
  cry_bitget: 'Bitget',
  cry_bybit: 'Bybit',
  cry_coinbase: 'Coinbase',
  cry_gate: 'Gate.io',
  cry_kraken: 'Kraken',
  cry_htx: '火币 HTX',
  cry_metamask: 'MetaMask',
  cry_okxweb3: 'OKX Web3 钱包',
  cry_phantom: 'Phantom 钱包',
  cry_trust: 'Trust Wallet',
  cry_imtoken: 'imToken 钱包',
  cry_ledger: 'Ledger 冷钱包',
  cry_trezor: '硬件冷钱包',
  cry_defi: '链上 DeFi',
  invest: '投资理财',
  inv_stock: 'A股证券',
  inv_futu: '富途牛牛',
  inv_tiger: '老虎证券',
  inv_ibkr: '盈透 IBKR',
  inv_longbr: '长桥证券',
  inv_schwab: '嘉信理财',
  inv_fund: '基金账户',
  inv_yuebao: '货币基金',
  inv_wealth: '银行理财',
  inv_gold: '黄金资产',
  inv_bond: '债券国债',
  reserve: '五险一金',
  res_housing: '住房公积金',
  res_medical: '医保个人账户',
  res_pension: '个人养老金',
  res_annuity: '企业年金',
  res_insure: '保单现金价值',
  claim: '应收与固产',
  clm_loan: '借出款',
  clm_deposit: '押金',
  clm_reimb: '待报销款',
  clm_salary: '应收款',
  fix_house: '房产',
  fix_car: '车辆',
  fix_collect: '贵重藏品',
  credit: '信用卡',
  paylater: '信用付',
  dbt_huabei: '蚂蚁花呗',
  dbt_baitiao: '京东白条',
  dbt_fenfu: '微信分付',
  dbt_douyin: '抖音月付',
  dbt_meituan: '美团月付',
  loan: '消费贷',
  dbt_jiebei: '蚂蚁借呗',
  dbt_weilidai: '微粒贷',
  dbt_jintiao: '京东金条',
  dbt_bankloan: '银行消费贷',
  dbt_margin: '融资杠杆负债',
  mortgage: '房车贷',
  dbt_house: '商业房贷',
  dbt_gjjloan: '公积金房贷',
  dbt_car: '车贷',
  dbt_study: '助学贷款',
  payable: '应付款项',
  dbt_friend: '亲友借款',
  dbt_bill: '待付款项',
  dbt_tax: '待缴税费',
  custom: '其他账户',
};

export function accountKindName(kind?: string) {
  if (!kind) return '其他账户';
  if (accountKindLabels[kind]) return accountKindLabels[kind];
  if (kind.startsWith('bank_')) return '银行卡';
  return kind;
}

export const bookIconNames: Record<string, string> = {
  daily: '日常',
  travel: '旅行',
  home: '家庭',
  work: '工作',
  study: '学习',
  baby: '亲子',
  car: '爱车',
  pet: '宠物',
  wedding: '婚礼',
  gift: '礼金',
};

export function errorMessage(failure: unknown) {
  return failure instanceof Error ? failure.message : String(failure);
}

export function sourceName(source: string, origin = '') {
  if (source === 'OCR') return origin.startsWith('payment_auto:') ? '自动记账' : '摇一摇';
  if (source === 'IMAGE') return '截图导入';
  if (source === 'MANUAL') return '手动记账';
  return source === 'SMS' ? '短信识别' : '通知识别';
}

export function useLoad<T>(request: () => Promise<T>) {
  const data = shallowRef<T | null>(null);
  const loading = ref(false);
  const error = ref('');
  let latest = 0;

  async function load() {
    const requestId = ++latest;
    loading.value = true;
    error.value = '';
    try {
      const next = await request();
      if (requestId === latest) data.value = next;
    } catch (failure) {
      if (requestId === latest) error.value = errorMessage(failure);
    } finally {
      if (requestId === latest) loading.value = false;
    }
  }
  return { data, loading, error, load };
}

export function useLedgerUserSelect() {
  const users = useLoad(getUsers);
  const selectProps = () => ({
    allowClear: true,
    loading: users.loading.value,
    options: users.data.value?.map((user) => ({ label: user.username, value: user.id })),
    optionFilterProp: 'label',
    placeholder: '请选择用户',
    showSearch: true,
  });
  return { ...users, selectProps };
}
