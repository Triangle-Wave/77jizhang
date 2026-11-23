import type { Recordable } from '@vben/types';
import { ref } from 'vue';
import { defineStore } from 'pinia';
import { useRouter } from 'vue-router';
import { resetAllStores,useAccessStore,useUserStore } from '@vben/stores';
import { loginApi,logoutApi,getUserInfoApi,getAccessCodesApi } from '#/api';
export const useAuthStore=defineStore('auth',()=>{
  const access=useAccessStore(),user=useUserStore(),router=useRouter(),loginLoading=ref(false),loginError=ref('');
  async function fetchUserInfo(){const info=await getUserInfoApi();user.setUserInfo(info);return info}
  async function authLogin(input:Recordable<any>,onSuccess?:()=>void|Promise<void>){
    loginLoading.value=true;loginError.value='';
    try{
      const session=await loginApi(input);access.setAccessToken(session.csrfToken);
      const info=await fetchUserInfo();access.setAccessCodes(await getAccessCodesApi());access.setLoginExpired(false);
      if(onSuccess)await onSuccess();else await router.push(info.homePath);
      return{userInfo:info};
    }catch(failure){resetAllStores();loginError.value=failure instanceof Error?failure.message:String(failure);return{userInfo:null}}
    finally{loginLoading.value=false}
  }
  async function logout(_redirect=true){
    try{await logoutApi()}finally{resetAllStores();access.setLoginExpired(false);await router.replace('/auth/login')}
  }
  function $reset(){loginLoading.value=false;loginError.value=''}
  return{authLogin,fetchUserInfo,logout,loginLoading,loginError,$reset};
});
