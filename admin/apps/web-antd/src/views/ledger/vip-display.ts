import type { VipCodeStatus, VipPlanCode, VipStatus } from '#/api/ledger';

export const vipPlanNames: Record<VipPlanCode, string> = {
  monthly: '月度 VIP',
  yearly: '年度 VIP',
  lifetime: '终身 VIP',
};

export const vipStatusNames: Record<VipStatus, string> = {
  ordinary: '普通用户',
  active: 'VIP',
  expired: '已到期',
  revoked: '已撤销',
};

export const vipStatusColors: Record<VipStatus, string> = {
  ordinary: 'default',
  active: 'gold',
  expired: 'warning',
  revoked: 'error',
};

export const vipCodeStatusNames: Record<VipCodeStatus, string> = {
  unused: '未使用',
  redeemed: '已核销',
  expired: '已过期',
  voided: '已作废',
};

export const vipCodeStatusColors: Record<VipCodeStatus, string> = {
  unused: 'processing',
  redeemed: 'success',
  expired: 'warning',
  voided: 'default',
};

export async function copyText(text: string) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fallback for non-HTTPS contexts or restricted clipboard permissions.
    }
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.append(textarea);
  textarea.select();
  const copied = document.execCommand('copy');
  textarea.remove();
  if (!copied) throw new Error('复制失败，请手动复制');
}
