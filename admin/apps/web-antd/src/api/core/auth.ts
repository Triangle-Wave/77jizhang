import { requestClient } from '#/api/request';
export namespace AuthApi {
  export interface LoginParams {username?:string;password?:string}
  export interface LoginResult {csrfToken:string}
}
export const loginApi=(data:AuthApi.LoginParams)=>requestClient.post<AuthApi.LoginResult>('/auth/login',data);
export const logoutApi=()=>requestClient.post('/auth/logout');
export const getAccessCodesApi=()=>requestClient.get<string[]>('/auth/codes');
