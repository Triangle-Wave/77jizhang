<script setup lang="ts">
import type { VbenFormSchema } from '@vben/common-ui';
import { AuthenticationLogin,z } from '@vben/common-ui';
import { Alert } from 'ant-design-vue';
import { useAuthStore } from '#/store';
const auth=useAuthStore();
const identRule=z.string().trim().min(3,'请输入管理员邮箱或账号').max(254,'账号长度超限').refine(
  v=>v.includes('@')?(!v.toLowerCase().endsWith('@users.huiming.app')&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)):/^[a-zA-Z0-9_]{3,32}$/.test(v),
  '请输入正确的管理员邮箱或账号',
);
const formSchema:VbenFormSchema[]=[
  {fieldName:'username',label:'管理员邮箱 / 账号',component:'VbenInput',componentProps:{placeholder:'管理员邮箱或账号',autocomplete:'username',name:'username','aria-label':'管理员邮箱或账号',autocapitalize:'none',autocorrect:'off',spellcheck:false},rules:identRule},
  {fieldName:'password',label:'密码',component:'VbenInputPassword',componentProps:{placeholder:'密码',autocomplete:'current-password',name:'password','aria-label':'密码'},rules:z.string().min(7,'密码至少需要 7 位')},
];
</script>
<template>
  <div><AuthenticationLogin title="登录" :form-schema="formSchema" :loading="auth.loginLoading"
    :show-code-login="false" :show-qrcode-login="false" :show-register="false"
    :show-forget-password="false" :show-third-party-login="false" :show-remember-me="false"
    submit-button-text="登录" @submit="auth.authLogin">
    <template #subTitle><span /></template>
  </AuthenticationLogin><Alert v-if="auth.loginError" type="error" :message="auth.loginError" show-icon class="mt-4" /></div>
</template>
