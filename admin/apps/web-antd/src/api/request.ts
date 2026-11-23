import { RequestClient,defaultResponseInterceptor,errorMessageResponseInterceptor } from '@vben/request';
import { resetAllStores,useAccessStore } from '@vben/stores';
import { message } from 'ant-design-vue';
import { router } from '#/router';
export const requestClient=new RequestClient({baseURL:'/api/admin',responseReturn:'data',withCredentials:true});
requestClient.addRequestInterceptor({fulfilled:async(config)=>{
  // Authentication is the HttpOnly cookie. Vben's access state holds the real CSRF nonce, not a JWT.
  const nonce=useAccessStore().accessToken;
  if(nonce)config.headers['X-CSRF-Token']=nonce;
  return config;
}});
requestClient.addResponseInterceptor(defaultResponseInterceptor({codeField:'code',dataField:'data',successCode:0}));
requestClient.addResponseInterceptor({rejected:async(error)=>{
  if(typeof error.response?.data?.message==='string')error.message=error.response.data.message;
  if(error.response?.status===401){resetAllStores();await router.replace('/auth/login')}
  throw error;
}});
requestClient.addResponseInterceptor(errorMessageResponseInterceptor((text,error)=>message.error(error.response?.data?.message||text)));
export const baseRequestClient=requestClient;
