<script setup lang="ts">
import type { UserRow } from '#/api/ledger';
import type { VxeTableGridOptions } from '#/adapter/vxe-table';

import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Page, useVbenDrawer, useVbenModal, VbenTableAction } from '@vben/common-ui';
import { Alert, Button, Descriptions, message, Tag } from 'ant-design-vue';

import { useVbenForm, z } from '#/adapter/form';
import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getUsers, setUserEnabled, setUserPassword } from '#/api/ledger';
import LoadError from './load-error.vue';
import { errorMessage, searchFormConfig, time } from './shared';
import UserSyncDetail from './user-sync-detail.vue';
import { vipStatusColors, vipStatusNames } from './vip-display';
import VipMember from './vip-member.vue';
import VipPlans from './vip-plans.vue';

const error = ref('');
const selected = ref<UserRow>();
const passwordError = ref('');
const statusError = ref('');
const mobileQuery = typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)') : null;
const isMobile = ref(mobileQuery?.matches ?? false);
const [VipMemberModal, vipMember] = useVbenModal<UserRow>({ connectedComponent: VipMember });
const [VipPlansModal, vipPlans] = useVbenModal({ connectedComponent: VipPlans });
const [SyncDrawer, syncDrawer] = useVbenDrawer<string>({ connectedComponent: UserSyncDetail });

function buildColumns(mobile: boolean): VxeTableGridOptions<UserRow>['columns'] {
  return [
    { field: 'username', title: '账号 / 邮箱', minWidth: 212, showOverflow: false, slots: { default: 'account' } },
    { field: 'administrator', title: '权限', width: 88, showOverflow: false, slots: { default: 'role' } },
    { field: 'enabled', title: '状态', align: 'center', width: 70, showOverflow: false, slots: { default: 'state' } },
    { field: 'vip', title: '会员', minWidth: 102, showOverflow: false, slots: { default: 'vip' } },
    { field: 'bill_count', title: '账单', align: 'right', width: 58, slots: { default: 'billCount' } },
    { field: 'cloud_media_count', title: '云端原图', align: 'right', width: 88, showOverflow: false, slots: { default: 'cloudMedia' } },
    { field: 'custom_book_count', title: '账本', align: 'right', width: 68, showOverflow: false, slots: { default: 'bookCount' } },
    { field: 'created_at', title: '注册时间', minWidth: 144, showOverflow: false, formatter: ({ cellValue }) => time(cellValue) },
    { field: 'last_sign_in_at', title: '最近登录', minWidth: 144, showOverflow: false, formatter: ({ cellValue }) => time(cellValue) },
    {
      title: '操作',
      align: 'center',
      showOverflow: false,
      ...(mobile ? { minWidth: 184 } : { fixed: 'right', width: 184 }),
      slots: { default: 'action' },
    },
  ];
}

const [Grid, gridApi] = useVbenVxeGrid<UserRow, { query?: string }>({
  formOptions: {
    ...searchFormConfig,
    schema: [{
      component: 'Input',
      componentProps: { allowClear: true, placeholder: '搜索注册邮箱或用户名' },
      fieldName: 'query',
      label: '账号',
    }],
  },
  gridOptions: {
    align: 'left',
    columns: buildColumns(isMobile.value),
    emptyText: '暂无记录',
    height: isMobile.value ? '' : 'auto',
    pagerConfig: { pageSize: 20, pageSizes: [10, 20, 50, 100] },
    proxyConfig: {
      ajax: {
        query: async ({ page }, { query }: { query?: string }) => {
          error.value = '';
          const rows = await getUsers(query);
          const start = (page.currentPage - 1) * page.pageSize;
          return { items: rows.slice(start, start + page.pageSize), total: rows.length };
        },
        queryError: ({ response }) => { error.value = errorMessage(response); },
      },
    },
    rowConfig: { keyField: 'id', isHover: true },
    toolbarConfig: { custom: true, refresh: false, zoom: true },
  } satisfies VxeTableGridOptions<UserRow>,
  tableTitle: '用户列表',
});

function syncMobile(event: MediaQueryListEvent) {
  isMobile.value = event.matches;
}
watch(isMobile, (mobile) => {
  gridApi.setGridOptions({
    columns: buildColumns(mobile),
    height: mobile ? '' : 'auto',
  });
});
onMounted(() => mobileQuery?.addEventListener('change', syncMobile));
onBeforeUnmount(() => mobileQuery?.removeEventListener('change', syncMobile));

const [PasswordForm, passwordForm] = useVbenForm<{ password: string }>({
  commonConfig: {
    componentProps: { class: 'w-full' },
    formFieldProps: { validateOn: ['blur'] },
  },
  handleSubmit: savePassword,
  layout: 'vertical',
  schema: [{
    component: 'InputPassword',
    componentProps: { autocomplete: 'new-password', maxlength: 128, placeholder: '至少 7 位' },
    defaultValue: '',
    fieldName: 'password',
    label: '新密码',
    rules: z.string().min(7, '密码至少需要 7 位').max(128, '密码不能超过 128 位'),
  }],
  scrollToFirstError: true,
  showDefaultActions: false,
  submitOnEnter: true,
});

const [PasswordModal, passwordModal] = useVbenModal({
  title: '重设密码',
  confirmText: '保存',
  cancelText: '取消',
  onConfirm: () => passwordForm.validateAndSubmit(),
  async onOpenChange(open) {
    if (open) {
      passwordError.value = '';
      await passwordForm.reset();
    }
  },
});

const [StatusModal, statusModal] = useVbenModal({
  cancelText: '取消',
  async onConfirm() {
    statusError.value = '';
    statusModal.lock();
    try {
      await setUserEnabled(selected.value!.id, !selected.value!.enabled);
      message.success('已保存');
      await statusModal.close();
      await gridApi.query();
    } catch (failure) {
      statusError.value = errorMessage(failure);
    } finally {
      statusModal.unlock();
    }
  },
});

const statusState = statusModal.useStore();

function resetPassword(row: UserRow) {
  selected.value = row;
  passwordModal.open();
}

async function savePassword(values: { password: string }) {
  passwordError.value = '';
  passwordModal.lock();
  try {
    await setUserPassword(selected.value!.id, values.password);
    message.success('已保存');
    await passwordModal.close();
    await gridApi.query();
  } catch (failure) {
    passwordError.value = errorMessage(failure);
  } finally {
    passwordModal.unlock();
  }
}

function toggle(row: UserRow) {
  selected.value = row;
  statusError.value = '';
  statusModal.setState({
    title: row.enabled ? '停用这个账号？' : '启用这个账号？',
    confirmText: row.enabled ? '停用' : '启用',
  }).open();
}
</script>

<template>
  <Page :auto-content-height="!isMobile">
    <LoadError v-if="error" :message="error" @retry="() => gridApi.query()" />
    <Grid v-show="!error" :key="isMobile ? 'mobile' : 'desktop'">
      <template #toolbar-tools>
        <Button @click="() => vipPlans.open()">套餐设置</Button>
      </template>
      <template #account="{ row }">
        <span class="break-all">{{ row.email || row.username }}</span>
      </template>
      <template #role="{ row }">
        <Tag :color="row.administrator ? 'processing' : 'default'">{{ row.administrator ? '管理员' : '普通用户' }}</Tag>
      </template>
      <template #state="{ row }">
        <Tag :color="row.enabled ? 'success' : 'error'">{{ row.enabled ? '正常' : '已停用' }}</Tag>
      </template>
      <template #vip="{ row }">
        <div class="flex flex-col items-start gap-0.5 leading-tight">
          <div class="flex flex-wrap items-center gap-1">
            <Tag :color="vipStatusColors[row.vip?.status ?? 'ordinary']" class="!m-0">{{ vipStatusNames[row.vip?.status ?? 'ordinary'] }}</Tag>
            <Tag v-if="row.vip?.isTrial && row.vip?.status === 'active'" color="cyan" class="!m-0">体验中</Tag>
          </div>
          <span v-if="row.vip?.status === 'active'" class="text-muted-foreground text-xs tabular-nums">{{ row.vip.expiresOn ?? '终身有效' }}</span>
          <span v-else-if="row.vip?.status === 'expired'" class="text-muted-foreground text-xs tabular-nums">{{ row.vip.expiresOn }}</span>
        </div>
      </template>
      <template #billCount="{ row }">
        <span class="tabular-nums">{{ row.bill_count }}</span>
      </template>
      <template #cloudMedia="{ row }">
        <Tag
          v-if="row.vip?.status !== 'active' && (row.cloud_media_count ?? 0) >= (row.cloud_media_limit ?? 50)"
          color="warning"
        >
          满额
        </Tag>
        <span class="tabular-nums">
          {{ row.cloud_media_count ?? 0 }} / {{ row.cloud_media_limit ?? (row.vip?.status === 'active' ? 5000 : 50) }}
        </span>
      </template>
      <template #bookCount="{ row }">
        <span class="tabular-nums">{{ row.custom_book_count ?? 0 }}</span>
        <span v-if="(row.shared_book_count ?? 0) > 0" class="text-muted-foreground ml-1 tabular-nums">
          · 共享 {{ row.shared_book_count }}
        </span>
      </template>
      <template #action="{ row }">
        <VbenTableAction align="center" :actions="[
          { text: '管理会员', onClick: () => vipMember.setData(row).open() },
          { text: '同步详情', onClick: () => syncDrawer.setData(row.id).open() },
        ]" :dropdown-actions="[
          { text: '重设密码', onClick: () => resetPassword(row) },
          { text: row.enabled ? '停用' : '启用', danger: row.enabled, ifShow: !row.administrator, onClick: () => toggle(row) },
        ]" />
      </template>
    </Grid>
    <VipMemberModal @saved="() => gridApi.query()" />
    <VipPlansModal />
    <SyncDrawer />
    <PasswordModal>
      <Descriptions :column="1" size="small" class="mb-4">
        <Descriptions.Item label="账号">{{ selected?.email || selected?.username }}</Descriptions.Item>
      </Descriptions>
      <PasswordForm />
      <Alert v-if="passwordError" type="error" show-icon :message="passwordError" class="mt-4" />
    </PasswordModal>
    <StatusModal>
      <p>{{ selected?.email || selected?.username }}</p>
      <Alert v-if="statusError" type="error" show-icon :message="statusError" class="mt-4" />
      <template #footer>
        <Button :disabled="statusState.submitting" @click="() => statusModal.close()">取消</Button>
        <Button type="primary" :danger="selected?.enabled" :loading="statusState.submitting" @click="statusModal.onConfirm">
          {{ selected?.enabled ? '停用' : '启用' }}
        </Button>
      </template>
    </StatusModal>
  </Page>
</template>
