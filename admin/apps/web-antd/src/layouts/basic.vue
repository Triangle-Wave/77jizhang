<script setup lang="ts">
import { BasicLayout,UserDropdown } from '@vben/layouts';
import { useUserStore } from '@vben/stores';
import { useAuthStore } from '#/store';
const user=useUserStore(),auth=useAuthStore();
const avatarUrl=`${import.meta.env.BASE_URL}ledger-icon.png`;
</script>
<template>
  <BasicLayout :avatar="avatarUrl" :text="user.userInfo?.realName" @logout="auth.logout(false)" @clear-preferences-and-logout="auth.logout(false)">
    <template #user-dropdown><UserDropdown :avatar="avatarUrl" :menus="[]" :text="user.userInfo?.realName" description="管理员" @logout="auth.logout(false)" @clear-preferences-and-logout="auth.logout(false)" /></template>
  </BasicLayout>
</template>
