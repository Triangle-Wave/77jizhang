<script setup lang="ts">
import { BasicLayout,UserDropdown } from '@vben/layouts';
import { useUserStore } from '@vben/stores';
import { useAuthStore } from '#/store';
const user=useUserStore(),auth=useAuthStore();
</script>
<template>
  <BasicLayout avatar="/ledger-icon.png" :text="user.userInfo?.realName" @logout="auth.logout(false)" @clear-preferences-and-logout="auth.logout(false)">
    <template #user-dropdown><UserDropdown avatar="/ledger-icon.png" :menus="[]" :text="user.userInfo?.realName" description="管理员" @logout="auth.logout(false)" @clear-preferences-and-logout="auth.logout(false)" /></template>
  </BasicLayout>
</template>
