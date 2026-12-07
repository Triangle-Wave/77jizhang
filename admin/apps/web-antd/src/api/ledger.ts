import { resetAllStores } from '@vben/stores';
import { router } from '#/router';
import { requestClient } from './request';

export interface BillRow {
  user_id: string;
  username: string;
  uid: string;
  version: number;
  merchant: string;
  category: string;
  amount_cents: number | null;
  direction: 'EXPENSE' | 'INCOME' | null;
  state: 'POSTED' | 'REVIEW';
  source: string;
  origin: string;
  occurred_at: number;
  note: string;
  reason: string;
  transaction_id: string | null;
  refund: Refund | null;
  image_count: number;
  book_uid?: string;
  book_name?: string;
}
export interface Refund {
  provider: string;
  originalAmountCents: number;
  refundedCents: number;
  mode: string;
  refundId: string | null;
}
export interface Capture {
  sequence: number;
  at: number;
  kind: string;
  amountCents: number | null;
  refundedCents: number;
  rawText: string;
  asset: string | null;
}
export interface BillDetail {
  user_id: string;
  username: string;
  uid: string;
  version: number;
  book_uid?: string;
  book_name?: string;
  data: {
    record: {
      uid: string;
      merchant: string;
      category: string;
      amount: number | null;
      direction: 'EXPENSE' | 'INCOME' | null;
      occurredAt: number;
      origin: string;
      source: string;
      state: 'POSTED' | 'REVIEW';
      note: string;
      reason: string;
      text: string;
      transactionId: string | null;
      bookUid?: string | null;
      refund?: Refund;
    };
    history: Capture[];
  };
}
export type VipPlanCode = 'monthly' | 'yearly' | 'lifetime';
export type VipStatus = 'ordinary' | 'active' | 'expired' | 'revoked';
export type VipCodeStatus = 'unused' | 'redeemed' | 'expired' | 'voided';
export interface VipPlan {
  code: VipPlanCode;
  priceCents: number;
  renewalPriceCents: number | null;
  version: number;
}
export interface VipMembership {
  status: VipStatus;
  planCode: VipPlanCode;
  startsAt: string;
  expiresAt: string | null;
  expiresOn: string | null;
  revokedAt: string | null;
  isTrial?: boolean;
  version: number;
}
export type VipChange =
  | { operation: 'save'; version: number; planCode: VipPlanCode; expiresOn: string | null }
  | { operation: 'revoke'; version: number };
export interface VipCodeRow {
  id: string;
  code: string;
  plan_code: VipPlanCode;
  status: 'unused' | 'redeemed' | 'voided';
  effective_status: VipCodeStatus;
  note: string;
  redeem_until: string | null;
  created_at: string;
  created_by_name: string;
  redeemed_at: string | null;
  redeemed_by: string | null;
  redeemed_username: string | null;
  voided_at: string | null;
}
export interface CreateVipCodesPayload {
  planCode: VipPlanCode;
  count: number;
  redeemUntil: string | null;
  note: string;
}
export interface CreateVipCodesResult {
  codes: string[];
  count: number;
}
export interface VipBatchStatRow {
  batch_note: string;
  batch_label: string;
  plan_code: VipPlanCode;
  total_count: number;
  redeemed_count: number;
  unused_count: number;
  expired_count: number;
  voided_count: number;
  redemption_rate_pct: number;
  active_sync_users: number;
  latest_created_at: string | null;
  latest_redeemed_at: string | null;
}
export interface VipTopInviterRow {
  user_id: string;
  username: string;
  invite_code: string;
  invited_count: number;
  reward_days: number;
  latest_invited_at: string;
}
export interface VipReferralSummary {
  total_referrals: number;
  referrals_7d: number;
  referrals_30d: number;
  unique_inviters: number;
  total_reward_days: number;
  top_inviters: VipTopInviterRow[];
}
export interface VipBatchStatsResponse {
  batches: VipBatchStatRow[];
  referrals: VipReferralSummary;
}
export interface UserRow {
  id: string;
  username: string;
  email?: string | null;
  enabled: boolean;
  administrator: boolean;
  bill_count: number;
  custom_book_count: number;
  shared_book_count?: number;
  cloud_media_count?: number;
  cloud_media_limit?: number;
  created_at: string;
  last_sign_in_at: string | null;
  vip: VipMembership | null;
}
export interface UserBookRow {
  book_uid: string;
  filter_value: string;
  name: string;
  icon: string;
  is_default: boolean;
  bill_count: number;
  posted_count: number;
}
export type TicketCategory = 'recognition' | 'sync_vip' | 'suggestion' | 'other';
export type TicketStatus = 'open' | 'replied' | 'closed';
export interface TicketRow {
  id: string;
  user_id: string;
  username: string;
  category: TicketCategory;
  subject: string;
  status: TicketStatus;
  vip_priority: boolean;
  unread_by_user: boolean;
  created_at: string;
  updated_at: string;
  vip: VipMembership | null;
  message_count: number;
  last_sender_role: 'user' | 'admin' | null;
  last_preview: string | null;
}
export interface TicketMessage {
  id: string;
  sender_role: 'user' | 'admin';
  sender_name: string;
  body: string;
  created_at: string;
}
export interface TicketDetail {
  id: string;
  user_id: string;
  username: string;
  user_enabled: boolean;
  vip: VipMembership | null;
  category: TicketCategory;
  subject: string;
  status: TicketStatus;
  vip_priority: boolean;
  diagnostics: Record<string, boolean | number | string> | null;
  unread_by_user: boolean;
  created_at: string;
  updated_at: string;
  messages: TicketMessage[];
}
export interface AuditRow {
  id: string;
  actor_name: string;
  target_name: string;
  target_key: string | null;
  action: string;
  before_values: Record<string, unknown>;
  after_values: Record<string, unknown>;
  status: 'pending' | 'succeeded' | 'failed';
  error: string | null;
  created_at: string;
}
export type AccountBucket = 'LIQUID' | 'STEADY' | 'GROWTH' | 'RESERVE' | 'DEBT';
export type AssetKind = 'account' | 'category' | 'ledger_book';

export interface AssetRow {
  user_id: string;
  username: string;
  key: string;
  version: number;
  bill_count?: number;
  total_expense_cents?: number;
  data: {
    uid?: string;
    name: string;
    description?: string;
    amountCents?: number;
    kind?: string;
    type?: 'ASSET' | 'LIABILITY';
    bucket?: AccountBucket;
    direction?: 'EXPENSE' | 'INCOME';
    icon?: string;
    sortOrder?: number;
    totalBudgetCents?: number | null;
    createdAt?: number;
    updatedAt?: number;
  };
}
export interface PageResult<T> {
  items: T[];
  total: number;
}
export interface SummaryChannels {
  autoCapture: number;
  shake: number;
  imageImport: number;
  statementImport: number;
  manual: number;
}
export interface Summary {
  users: number;
  newUsers7d: number;
  activeSyncUsers7d: number;
  activeSyncUsers30d: number;
  activeVipCount: number;
  trialClaimedCount: number;
  trialConvertedCount: number;
  vipCodesTotal: number;
  vipCodesRedeemed: number;
  vipCodesUnused: number;
  cloudMediaObjectsTotal?: number;
  freeQuotaReachedUsersCount?: number;
  openTicketsCount: number;
  openVipTicketsCount: number;
  ticketCategories?: Record<TicketCategory, number>;
  records: number;
  pending: number;
  reviewRatePct?: number;
  pending7d?: number;
  sharedBooksCount?: number;
  sharedBookMembersCount?: number;
  channels: SummaryChannels;
  pendingRecords: BillRow[];
  openTickets?: TicketRow[];
  recentActions: AuditRow[];
}
export type AdminSummary = Summary;
export const getSummary = () => requestClient.get<Summary>('/summary');
export const getUsers = (query = '') => requestClient.get<UserRow[]>('/users', { params: { query } });
export const getUserBooks = (userId: string) => requestClient.get<UserBookRow[]>(`/users/${userId}/books`);
export const getRecords = (params: Record<string, unknown>) =>
  requestClient.get<PageResult<BillRow>>('/records', { params });
export const getRecord = (row: Pick<BillRow, 'user_id' | 'uid'>) =>
  requestClient.get<BillDetail>(`/records/${row.user_id}/${row.uid}`);
export const saveRecord = (detail: BillDetail, patch: { merchant: string; category: string; note: string }) =>
  requestClient.request<BillDetail>(`/records/${detail.user_id}/${detail.uid}`, {
    method: 'PATCH',
    data: { version: detail.version, patch },
  });
export const getAssets = (kind: AssetKind, userId?: string) =>
  requestClient.get<AssetRow[]>('/assets', { params: { kind, userId } });
export const getAudit = (page = 1, size = 20) =>
  requestClient.get<PageResult<AuditRow>>('/audit', { params: { page, size } });
export const setUserEnabled = (id: string, enabled: boolean) =>
  requestClient.post(`/users/${id}/enabled`, { enabled });
export const setUserPassword = (id: string, password: string) =>
  requestClient.post(`/users/${id}/password`, { password });
export const saveVip = (id: string, data: VipChange) =>
  requestClient.request<VipMembership>(`/users/${id}/vip`, { method: 'PATCH', data });
export const getVipPlans = () => requestClient.get<VipPlan[]>('/vip-plans');
export const saveVipPlans = (plans: VipPlan[]) =>
  requestClient.request<null>('/vip-plans', { method: 'PATCH', data: { plans } });
export const getVipCodes = (params: Record<string, unknown>) =>
  requestClient.get<PageResult<VipCodeRow>>('/vip-codes', { params });
export const getVipCodeBatchStats = (query?: string) =>
  requestClient.get<VipBatchStatsResponse>('/vip-codes/batches', {
    params: query?.trim() ? { query: query.trim() } : {},
  });
export const createVipCodes = (data: CreateVipCodesPayload) =>
  requestClient.post<CreateVipCodesResult>('/vip-codes', data);
export const voidVipCode = (id: string) => requestClient.post<VipCodeRow>(`/vip-codes/${id}/void`);
export async function exportVipCodesFile(
  format: 'csv' | 'txt',
  params: { query?: string; planCode?: VipPlanCode; status?: VipCodeStatus | 'all' },
) {
  const search = new URLSearchParams({ format });
  if (params.query?.trim()) search.set('query', params.query.trim());
  if (params.planCode) search.set('planCode', params.planCode);
  search.set('status', params.status ?? 'unused');
  const response = await fetch(`/api/admin/vip-codes/export?${search.toString()}`, {
    credentials: 'include',
  });
  if (response.status === 401) {
    resetAllStores();
    await router.replace('/auth/login');
    throw new Error('登录已失效，请重新登录');
  }
  if (!response.ok) {
    let messageText = '导出失败';
    try {
      const payload = await response.json();
      if (typeof payload?.message === 'string') messageText = payload.message;
    } catch {
      // Ignore JSON parse fallback
    }
    throw new Error(messageText);
  }
  const count = Number(response.headers.get('x-export-count') || 0);
  const blob = await response.blob();
  return { blob, count };
}
export interface RewardTicketVipPayload {
  days: number;
  body?: string;
  close?: boolean;
}
export const getTickets = (params: Record<string, unknown>) =>
  requestClient.get<PageResult<TicketRow>>('/tickets', { params });
export const getTicket = (id: string) => requestClient.get<TicketDetail>(`/tickets/${id}`);
export const replyTicket = (id: string, data: { body: string; close?: boolean }) =>
  requestClient.post<TicketDetail>(`/tickets/${id}/reply`, data);
export const rewardTicketVip = (id: string, data: RewardTicketVipPayload) =>
  requestClient.post<TicketDetail>(`/tickets/${id}/reward-vip`, data);
export const closeTicket = (id: string) => requestClient.post<TicketDetail>(`/tickets/${id}/close`);
export const mediaUrl = (user: string, hash: string) => `/api/admin/media/${user}/${hash}`;

export type PlanKind = 'savings_goal' | 'payment_plan';
export interface PlanRow {
  user_id: string;
  username: string;
  uid: string;
  kind: PlanKind;
  name: string;
  target_cents: number | null;
  saved_cents: number | null;
  amount_cents: number | null;
  repeats: boolean | null;
  starts: string | null;
  day: number | null;
}
export interface PlanEntry {
  key: string;
  occurred_at: number;
  amount_cents: number;
  withdrawal: boolean | null;
  account_name: string | null;
  note: string | null;
  period: string | null;
  due: string | null;
  record_uid: string | null;
}
export type LedgerDirection = 'EXPENSE' | 'INCOME';
export interface ReportFilters {
  userId: string;
  month: string;
  direction: LedgerDirection;
}
export type ReportForm = Omit<ReportFilters, 'userId'> & { userId?: string };
export interface LedgerReport {
  total_cents: number;
  categories: { category: string; amount_cents: number; bill_count: number }[];
  days: { day: string; amount_cents: number | null; cumulative_cents: number | null }[];
}
export interface UserSync {
  username: string;
  email?: string | null;
  posted_count: number;
  revision: number | null;
  last_app_push: string | null;
  vip?: VipMembership | null;
  cloud_media_used?: number;
  cloud_media_limit?: number;
  custom_book_count?: number;
  shared_book_count?: number;
}

export type OpsNoticeAudience = 'all' | 'non_vip_or_trial' | 'expired_vip' | 'active_vip';

export interface OpsConfig {
  vipChannelEnabled: boolean;
  vipChannelTitle: string;
  vipChannelBody: string;
  vipChannelCopyLabel: string;
  vipChannelCopyValue: string;
  vipChannelQrUrl: string;
  noticeEnabled: boolean;
  noticeId: string;
  noticeTitle: string;
  noticeBody: string;
  noticeAudience: OpsNoticeAudience;
  noticeMinVersionCode: number | null;
  noticeMaxVersionCode: number | null;
  latestVersionName: string;
  latestVersionCode: number;
  releaseNotes: string;
  downloadUrl: string;
  version: number;
  updatedAt: string;
  updated_at: string;
}

export type OpsConfigPatch = Partial<Omit<OpsConfig, 'updated_at' | 'updatedAt' | 'version'>>;

export const getOpsConfig = () => requestClient.get<OpsConfig>('/ops-config');
export const saveOpsConfig = (version: number, patch: OpsConfigPatch) =>
  requestClient.request<OpsConfig>('/ops-config', {
    method: 'PATCH',
    data: { version, patch },
  });
export const uploadOpsQrImage = async (file: File) => {
  const bytes = await file.arrayBuffer();
  return requestClient.post<{ mime: string; size: number; url: string }>('/ops-config/qr-image', bytes, {
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
  });
};

export interface GrowthFunnelSummary {
  registeredUsers: number;
  syncedUsers: number;
  syncActivationRatePct: number;
  trialClaimedUsers: number;
  trialClaimRatePct: number;
  trialConvertedUsers: number;
  trialConversionRatePct: number;
  paidActiveVipUsers: number;
  referredUsers: number;
}

export interface GrowthDailyRow {
  day: string;
  newUsers: number;
  activatedUsers: number;
  pushActiveUsers: number;
  trialClaims: number;
  codesRedeemed: number;
  referralsCount: number;
}

export interface GrowthCohortRow {
  cohortWeek: string;
  cohortSize: number;
  syncedCount: number;
  d1Retained: number | null;
  d1RatePct: number | null;
  d7Retained: number | null;
  d7RatePct: number | null;
  d30Retained: number | null;
  d30RatePct: number | null;
  vipConvertedCount: number;
  vipConvertedPct: number;
}

export interface GrowthVersionRow {
  version: string;
  userCount: number;
  ticketCount: number;
  lastSeenAt: string | null;
}

export interface GrowthOverviewResponse {
  days: number;
  funnel: GrowthFunnelSummary;
  dailyTrend: GrowthDailyRow[];
  cohorts: GrowthCohortRow[];
  versions: GrowthVersionRow[];
}

export const getGrowthOverview = (days: 7 | 14 | 30 | 90 = 30) =>
  requestClient.get<GrowthOverviewResponse>('/growth-overview', { params: { days } });

export const getPlans = (userId: string, kind: PlanKind, page: number, size: number) =>
  requestClient.get<PageResult<PlanRow>>('/plans', { params: { userId, kind, page, size } });
export const getPlanEntries = (plan: PlanRow, page: number, size: number) =>
  requestClient.get<PageResult<PlanEntry>>(`/plans/${plan.user_id}/${plan.kind}/${plan.uid}/entries`, {
    params: { page, size },
  });
export const getLedgerReport = (filters: ReportFilters) =>
  requestClient.get<LedgerReport>('/reports', {
    params: { ...filters, zone: Intl.DateTimeFormat().resolvedOptions().timeZone },
  });
export const getUserSync = (userId: string) => requestClient.get<UserSync>(`/users/${userId}/sync`);

export type FeaturePollStatus = 'in_progress' | 'planned' | 'shipped';

export interface FeaturePollRow {
  id: string;
  code: string;
  title: string;
  summary: string;
  status: FeaturePollStatus;
  is_active: boolean;
  sort_order: number;
  votes_count: number;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface FeaturePollSavePayload {
  code: string;
  title: string;
  summary: string;
  status: FeaturePollStatus;
  isActive: boolean;
  sortOrder: number;
}

export const getFeaturePolls = (params: {
  page: number;
  size: number;
  query?: string;
  status?: FeaturePollStatus;
  isActive?: 'true' | 'false';
}) => requestClient.get<PageResult<FeaturePollRow>>('/feature-polls', { params });

export const createFeaturePoll = (data: FeaturePollSavePayload) =>
  requestClient.post<FeaturePollRow>('/feature-polls', data);

export const updateFeaturePoll = (id: string, version: number, data: FeaturePollSavePayload) =>
  requestClient.request<FeaturePollRow>(`/feature-polls/${id}`, {
    method: 'PATCH',
    data: { ...data, version },
  });
