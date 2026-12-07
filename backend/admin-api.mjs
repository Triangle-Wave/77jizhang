import { createCipheriv,createDecipheriv,createHash,randomBytes,timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { readFileSync } from 'node:fs';
import { getThemeWorkspace } from './theme-catalog.mjs';

const env=Object.fromEntries(readFileSync(new URL('.env',import.meta.url),'utf8').split(/\r?\n/).filter(line=>/^[A-Z_]+=/.test(line)).map(line=>{const n=line.indexOf('=');return[line.slice(0,n),line.slice(n+1)]}));
const cookieKey=Buffer.from(env.ADMIN_COOKIE_KEY,'hex');
if(cookieKey.length!==32)throw Error('Run node backend/setup.mjs to configure ADMIN_COOKIE_KEY');
const origin=new URL(env.SUPABASE_PUBLIC_URL).origin;
const apiBase=(env.SUPABASE_INTERNAL_URL||env.SUPABASE_PUBLIC_URL).replace(/\/$/,'');
const adminBase=('/'+(env.ADMIN_BASE_PATH||'/').trim().replace(/^\/+|\/+$/g,'')+'/').replace(/^\/\/$/,'/');
const cookieName='huiming_admin';
const rateProof=createHash('sha256').update('ledger-rate-source-v1\0').update(env.SERVICE_ROLE_KEY).digest('hex');
function ratePeer(request){
  const [proof,ip]=String(request.headers['x-ledger-rate-source']||'').split(' ');
  if(ip&&isIP(ip)&&/^[0-9a-f]{64}$/.test(proof)&&timingSafeEqual(Buffer.from(rateProof),Buffer.from(proof)))return ip;
  return request.socket.remoteAddress;
}
const loginWindow=600000,loginAttempts=new Map();
function trimAttempts(bucket,now){
  bucket.failures=bucket.failures.filter(t=>t>now-loginWindow);
}
const loginSweep=setInterval(()=>{
  const now=Date.now();
  for(const [key,bucket] of loginAttempts){
    trimAttempts(bucket,now);
    if(!bucket.inFlight&&!bucket.failures.length&&bucket.blocked<=now)loginAttempts.delete(key);
  }
},60000);
loginSweep.unref();
function limited(response,ms){
  response.setHeader('Retry-After',String(Math.max(1,Math.ceil(ms/1000))));
  fail(429,'登录尝试过于频繁，请稍后再试');
}
async function passwordGrant(request,response,ident,password){
  const key=ratePeer(request)+'|'+ident,now=Date.now();
  let bucket=loginAttempts.get(key);
  if(!bucket){
    if(loginAttempts.size>=16384)limited(response,60000);
    bucket={failures:[],blocked:0,inFlight:0};loginAttempts.set(key,bucket);
  }
  trimAttempts(bucket,now);
  if(bucket.blocked>now)limited(response,bucket.blocked-now);
  if(bucket.inFlight>=Math.max(1,5-bucket.failures.length))limited(response,1000);
  bucket.inFlight++;
  const loginEmail=ident.includes('@')?ident:ident+'@users.huiming.app';
  try{
    const signed=await supabase('/auth/v1/token?grant_type=password',{method:'POST',token:env.ANON_KEY,body:{email:loginEmail,password}});
    if(loginAttempts.get(key)===bucket)loginAttempts.delete(key);
    return signed;
  }catch(error){
    if(error.badCredentials){
      const time=Date.now();
      trimAttempts(bucket,time);bucket.failures.push(time);
      if(bucket.failures.length>=5)bucket.blocked=time+Math.min(loginWindow,30000*2**(bucket.failures.length-5));
    }
    throw error;
  }finally{
    bucket.inFlight--;
    if(!bucket.inFlight&&!bucket.failures.length&&loginAttempts.get(key)===bucket)loginAttempts.delete(key);
  }
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const vipPlanCodes=['monthly','yearly','lifetime'];
const vipCodeStatuses=['unused','redeemed','expired','voided'];
const ticketCategories=['recognition','sync_vip','suggestion','other'];
const ticketStatuses=['open','replied','closed'];
const pollStatuses=['in_progress','planned','shipped'];
const noticeAudiences=['all','non_vip_or_trial','expired_vip','active_vip'];
const vipPlanLabels={monthly:'月度 VIP',yearly:'年度 VIP',lifetime:'终身 VIP'};
const vipCodeStatusLabels={unused:'待使用',redeemed:'已核销',expired:'已过期',voided:'已作废'};
const validCents=value=>Number.isInteger(value)&&value>0&&value<=2147483647;
function csvCell(value){
  const raw=value===null||value===undefined?'':String(value);
  const safe=/^[=+\-@]/.test(raw)?`'${raw}`:raw;
  return /[",\r\n]/.test(safe)?`"${safe.replace(/"/g,'""')}"`:safe;
}
function ticketId(value){if(!uuid.test(value))fail(400,'工单编号无效');return value}
class ApiError extends Error {constructor(status,message){super(message);this.status=status}}
function fail(status,message){throw new ApiError(status,message)}

async function supabase(path,{body,method='GET',token=env.SERVICE_ROLE_KEY,binary=false}={}){
  let response;
  try{
    response=await fetch(apiBase+path,{method,headers:{apikey:env.ANON_KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  }catch{throw new ApiError(503,'数据服务暂不可用')}
  if(response.status>=500)throw new ApiError(502,'数据服务暂不可用');
  if(binary&&response.ok)return{bytes:Buffer.from(await response.arrayBuffer()),mime:response.headers.get('content-type')};
  const text=await response.text();
  const data=text?JSON.parse(text):null;
  if(!response.ok){
    const detail=data?.message||data?.msg||data?.error_description||data?.error||'请求失败';
    const isLogin=path==='/auth/v1/token?grant_type=password';
    const badCredentials=isLogin&&(data?.error_code==='invalid_credentials'||detail==='Invalid login credentials');
    const message=!isLogin?detail:badCredentials?'用户名或密码错误':response.status===429?'登录尝试过于频繁，请稍后再试':
      data?.error_code==='user_banned'?'账号已停用':data?.error_code==='email_not_confirmed'?'账号尚未启用':'登录请求失败';
    const status=data?.code==='40001'||data?.code==='PT409'?409:response.status;
    const error=new ApiError(status,message);
    error.badCredentials=badCredentials;
    throw error;
  }
  return data;
}
const rpc=(name,body)=>supabase('/rest/v1/rpc/'+name,{method:'POST',body});

function seal(session){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',cookieKey,iv);const data=Buffer.concat([cipher.update(JSON.stringify(session),'utf8'),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64url')}
function readSession(request){
  const value=request.headers.cookie?.split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1);
  if(!value)fail(401,'请先登录');
  try{const bytes=Buffer.from(value,'base64url'),decipher=createDecipheriv('aes-256-gcm',cookieKey,bytes.subarray(0,12));decipher.setAuthTag(bytes.subarray(12,28));return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8'))}
  catch{fail(401,'登录已失效，请重新登录')}
}
function setSession(response,session){response.setHeader('Set-Cookie',`${cookieName}=${seal(session)}; HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=86400${origin.startsWith('https:')?'; Secure':''}`)}
function clearSession(response){response.setHeader('Set-Cookie',`${cookieName}=; HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=0${origin.startsWith('https:')?'; Secure':''}`)}
function checkCsrf(request,session){const sent=Buffer.from(request.headers['x-csrf-token']||''),expected=Buffer.from(session.nonce);if(sent.length!==expected.length||!timingSafeEqual(sent,expected))fail(403,'请求校验失败，请重新登录')}
async function authenticated(request,response){
  const session=readSession(request);
  if(session.expires_at<=Date.now()/1000+60){
    const refreshed=await supabase('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:session.refresh_token},token:env.ANON_KEY});
    Object.assign(session,{access_token:refreshed.access_token,refresh_token:refreshed.refresh_token,expires_at:refreshed.expires_at});setSession(response,session);
  }
  const user=await supabase('/auth/v1/user',{token:session.access_token});
  if(user.app_metadata.ledger_admin!==true)fail(403,'没有后台访问权限');
  if(user.banned_until&&Date.parse(user.banned_until)>Date.now())fail(403,'账号已停用');
  if(request.method!=='GET')checkCsrf(request,session);
  return{session,user};
}
function displayAccount(email=''){
  const clean=String(email||'').trim().toLowerCase();
  return clean.endsWith('@users.huiming.app')?clean.split('@')[0]:clean;
}
function info(user){
  const name=displayAccount(user.email);
  return{userId:user.id,username:name,realName:name,avatar:`${adminBase}ledger-icon.png`,desc:'管理员',roles:['ledger_admin'],homePath:'/workspace'};
}
function pageParams(url){const page=Number(url.searchParams.get('page')||1),size=Number(url.searchParams.get('size')||20);if(!Number.isInteger(page)||page<1||!Number.isInteger(size)||size<1||size>100)fail(400,'分页参数无效');return{p_page:page,p_size:size}}
function userId(value){if(!uuid.test(value))fail(400,'用户编号无效');return value}
function planKind(value){if(!['savings_goal','payment_plan'].includes(value))fail(400,'计划类型无效');return value}
async function body(request){const chunks=[];let size=0;for await(const chunk of request){size+=chunk.length;if(size>65536)fail(413,'请求内容过大');chunks.push(chunk)}try{return JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}')}catch{fail(400,'请求格式错误')}}
async function rawBody(request,limit=2097152){const chunks=[];let size=0;for await(const chunk of request){size+=chunk.length;if(size>limit)fail(413,'图片不能超过 2MB');chunks.push(chunk)}return Buffer.concat(chunks)}
function detectImageType(buf){
  if(buf.length>=8&&buf[0]===0x89&&buf[1]===0x50&&buf[2]===0x4e&&buf[3]===0x47&&buf[4]===0x0d&&buf[5]===0x0a&&buf[6]===0x1a&&buf[7]===0x0a)
    return {mime:'image/png',ext:'png'};
  if(buf.length>=3&&buf[0]===0xff&&buf[1]===0xd8&&buf[2]===0xff)
    return {mime:'image/jpeg',ext:'jpg'};
  if(buf.length>=12&&buf.subarray(0,4).toString('ascii')==='RIFF'&&buf.subarray(8,12).toString('ascii')==='WEBP')
    return {mime:'image/webp',ext:'webp'};
  return null;
}
async function uploadPublicOpsImage(objectPath,bytes,mime){
  let response;
  try{
    response=await fetch(apiBase+'/storage/v1/object/ops-public/'+objectPath,{
      method:'POST',
      headers:{apikey:env.ANON_KEY,Authorization:'Bearer '+env.SERVICE_ROLE_KEY,'Content-Type':mime,'x-upsert':'true','cache-control':'3600'},
      body:bytes,
      signal:AbortSignal.timeout(15000),
    });
  }catch{throw new ApiError(503,'存储服务暂不可用')}
  if(response.status>=500)throw new ApiError(502,'存储服务暂不可用');
  if(!response.ok){
    const text=await response.text().catch(()=>'');
    let detail='上传二维码图片失败';
    try{const d=text?JSON.parse(text):null;detail=d?.message||d?.error||detail}catch{}
    throw new ApiError(response.status,detail);
  }
  return '/storage/v1/object/public/ops-public/'+objectPath;
}
const opsQrUrlPattern=/^\/storage\/v1\/object\/public\/ops-public\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.(?:png|jpg|jpeg|webp)$/;
function send(response,data,status=200){response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});response.end(JSON.stringify({code:status>=400?status:0,...(status>=400?{message:data}:{data})}))}

export async function handleAdminApi(request,response){
  const url=new URL(request.url,'http://admin');
  if(!url.pathname.startsWith('/api/admin/'))return false;
  const path=url.pathname.slice('/api/admin'.length);
  try{
    if(request.method!=='GET'&&request.headers.origin!==origin)fail(403,'请求来源无效');
    if(path==='/auth/login'&&request.method==='POST'){
      const input=await body(request),ident=String(input.username||'').trim().toLowerCase();
      const validIdent=ident.includes('@')
        ? (ident.length<=254&&!ident.endsWith('@users.huiming.app')&&/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(ident))
        : /^[a-z0-9_]{3,32}$/.test(ident);
      if(!validIdent||typeof input.password!=='string'||input.password.length<7)fail(400,'请输入正确的管理员账号和密码');
      const signed=await passwordGrant(request,response,ident,input.password);
      if(signed.user.app_metadata.ledger_admin!==true){await supabase('/auth/v1/logout?scope=local',{method:'POST',token:signed.access_token});fail(403,'没有后台访问权限')}
      const session={access_token:signed.access_token,refresh_token:signed.refresh_token,expires_at:signed.expires_at,nonce:randomBytes(32).toString('base64url')};
      setSession(response,session);send(response,{csrfToken:session.nonce,user:info(signed.user)});return true;
    }
    if(path==='/auth/logout'&&request.method==='POST'){
      const session=readSession(request);checkCsrf(request,session);
      try{await supabase('/auth/v1/logout?scope=local',{method:'POST',token:session.access_token})}
      finally{clearSession(response)}
      send(response,null);
      return true;
    }
    const{session,user}=await authenticated(request,response),actor={p_actor:user.id};
    const themeRoute=/^\/themes\/([a-z0-9-]+)\/(.+)$/.exec(path);
    if(themeRoute && request.method==='GET'){
      const [,themeId,resource]=themeRoute;
      const workspace=getThemeWorkspace(themeId);
      if(!workspace)fail(404,'没有这个主题');
      if(resource==='catalog'){
        const {p_page,p_size}=pageParams(url);
        const view=url.searchParams.get('view')||workspace.views[0];
        if(!workspace.views.includes(view))fail(400,'该主题没有此清单');
        const query=(url.searchParams.get('query')||'').trim().toLowerCase();
        if(query.length>200)fail(400,'搜索内容过长');
        const result=await workspace.list({
          view,query,kind:url.searchParams.get('kind'),module:url.searchParams.get('module'),
          work:url.searchParams.get('work'),gap:url.searchParams.get('gap'),
        },p_page,p_size);
        send(response,{...result,theme:workspace.theme,referenceTheme:workspace.referenceTheme});
        return true;
      }
      const scene=/^scenes\/([a-z0-9-]+)$/.exec(resource);
      if(scene && workspace.getScene){
        const detail=await workspace.getScene(scene[1]);
        if(!detail)fail(404,'没有这个主题界面');
        send(response,detail);return true;
      }
      const shot=/^screenshots\/([a-z0-9-]+)\/([a-z0-9-]+)$/.exec(resource);
      if(shot && workspace.getScreenshot){
        const image=await workspace.getScreenshot(shot[1],shot[2]);
        if(!image)fail(404,'没有这张主题截图');
        response.writeHead(200,{'Content-Type':'image/webp','Content-Length':image.length,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
        response.end(image);return true;
      }
      fail(404,'没有这份主题资料');
    }
    if(path==='/user/info'&&request.method==='GET'){send(response,info(user));return true}
    if(path==='/auth/codes'&&request.method==='GET'){send(response,['ledger:read','ledger:write','users:manage','audit:read']);return true}
    if(path==='/summary'&&request.method==='GET'){send(response,await rpc('ledger_admin_summary',actor));return true}
    if(path==='/growth-overview'&&request.method==='GET'){
      const daysParam=Number(url.searchParams.get('days')||30);
      if(!Number.isInteger(daysParam)||![7,14,30,90].includes(daysParam))fail(400,'统计周期须为 7 / 14 / 30 / 90 天');
      send(response,await rpc('ledger_admin_growth_overview',{...actor,p_days:daysParam}));
      return true;
    }
    if(path==='/users'&&request.method==='GET'){send(response,await rpc('ledger_admin_users',{...actor,p_query:url.searchParams.get('query')||''}));return true}
    const sync=/^\/users\/([0-9a-f-]+)\/sync$/.exec(path);
    if(sync&&request.method==='GET'){
      send(response,await rpc('ledger_admin_user_sync',{...actor,p_user:userId(sync[1])}));
      return true;
    }
    const books=/^\/users\/([0-9a-f-]+)\/books$/.exec(path);
    if(books&&request.method==='GET'){
      send(response,await rpc('ledger_admin_user_books',{...actor,p_user:userId(books[1])}));
      return true;
    }
    if(path==='/plans'&&request.method==='GET'){
      send(response,await rpc('ledger_admin_plans',{...actor,...pageParams(url),
        p_user:userId(url.searchParams.get('userId')),p_kind:planKind(url.searchParams.get('kind'))}));
      return true;
    }
    const entries=/^\/plans\/([0-9a-f-]+)\/(savings_goal|payment_plan)\/([0-9a-f-]+)\/entries$/.exec(path);
    if(entries&&request.method==='GET'){
      if(!uuid.test(entries[3]))fail(400,'计划编号无效');
      send(response,await rpc('ledger_admin_plan_entries',{...actor,...pageParams(url),
        p_user:userId(entries[1]),p_kind:entries[2],p_plan:entries[3]}));
      return true;
    }
    if(path==='/reports'&&request.method==='GET'){
      const month=url.searchParams.get('month'),direction=url.searchParams.get('direction'),zone=url.searchParams.get('zone');
      if(!/^(20[0-9]{2}|2100)-(0[1-9]|1[0-2])$/.test(month)||!['EXPENSE','INCOME'].includes(direction)||!zone)
        fail(400,'统计筛选无效');
      send(response,await rpc('ledger_admin_report',{...actor,p_user:userId(url.searchParams.get('userId')),
        p_month:month,p_direction:direction,p_zone:zone}));
      return true;
    }
    const vip=/^\/users\/([0-9a-f-]+)\/vip$/.exec(path);
    if(vip&&request.method==='PATCH'){
      const input=await body(request);
      if(!['save','revoke'].includes(input.operation)||!Number.isInteger(input.version)||input.version<0||input.version>2147483647)
        fail(400,'会员操作或版本无效');
      if(input.operation==='save'){
        if(!vipPlanCodes.includes(input.planCode))fail(400,'套餐无效');
        if(input.planCode==='lifetime'?input.expiresOn!==null:typeof input.expiresOn!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(input.expiresOn))
          fail(400,'到期日无效');
      }
      send(response,await rpc('ledger_admin_save_vip',{...actor,p_user:userId(vip[1]),p_operation:input.operation,
        p_version:input.version,p_plan_code:input.operation==='save'?input.planCode:null,p_expires_on:input.operation==='save'?input.expiresOn:null}));
      return true;
    }
    if(path==='/vip-plans'&&request.method==='GET'){send(response,await rpc('ledger_admin_vip_plans',actor));return true}
    if(path==='/ops-config'&&request.method==='GET'){send(response,await rpc('ledger_admin_get_ops_config',actor));return true}
    if(path==='/ops-config/qr-image'&&request.method==='POST'){
      const bytes=await rawBody(request,2097152);
      if(bytes.length<64)fail(400,'请选择有效的二维码图片（PNG / JPG / WebP）');
      const detected=detectImageType(bytes);
      if(!detected)fail(400,'仅支持 PNG、JPG 或 WebP 格式的二维码图片');
      const hash=createHash('sha256').update(bytes).digest('hex');
      const publicUrl=await uploadPublicOpsImage(`community-qr/${hash}.${detected.ext}`,bytes,detected.mime);
      send(response,{url:publicUrl,mime:detected.mime,size:bytes.length});
      return true;
    }
    if(path==='/ops-config'&&request.method==='PATCH'){
      const input=await body(request);
      if(!Number.isInteger(input.version)||input.version<1||input.version>2147483647)fail(400,'配置版本无效');
      const patch=input.patch;
      if(!patch||typeof patch!=='object'||Array.isArray(patch))fail(400,'配置参数无效');
      const allowed=new Set([
        'vipChannelEnabled','vipChannelTitle','vipChannelBody','vipChannelCopyLabel','vipChannelCopyValue','vipChannelQrUrl',
        'noticeEnabled','noticeId','noticeTitle','noticeBody',
        'noticeAudience','noticeMinVersionCode','noticeMaxVersionCode',
        'latestVersionName','latestVersionCode','releaseNotes','downloadUrl',
      ]);
      for(const key of Object.keys(patch))if(!allowed.has(key))fail(400,`包含不允许的配置字段：${key}`);
      if(patch.vipChannelEnabled!==undefined&&typeof patch.vipChannelEnabled!=='boolean')fail(400,'购卡指引开关格式无效');
      if(patch.vipChannelTitle!==undefined&&(typeof patch.vipChannelTitle!=='string'||[...patch.vipChannelTitle.trim()].length<2||[...patch.vipChannelTitle.trim()].length>40))
        fail(400,'指引标题需为 2 至 40 个字符');
      if(patch.vipChannelBody!==undefined&&(typeof patch.vipChannelBody!=='string'||[...patch.vipChannelBody.trim()].length>600))
        fail(400,'指引说明不能超过 600 个字符');
      if(patch.vipChannelCopyLabel!==undefined&&(typeof patch.vipChannelCopyLabel!=='string'||[...patch.vipChannelCopyLabel.trim()].length>32))
        fail(400,'复制按钮文案不能超过 32 个字符');
      if(patch.vipChannelCopyValue!==undefined&&(typeof patch.vipChannelCopyValue!=='string'||[...patch.vipChannelCopyValue.trim()].length>200))
        fail(400,'复制内容不能超过 200 个字符');
      if(patch.vipChannelQrUrl!==undefined){
        if(typeof patch.vipChannelQrUrl!=='string')fail(400,'群二维码图片地址格式无效');
        const trimmedQr=patch.vipChannelQrUrl.trim();
        if(trimmedQr&&([...trimmedQr].length>300||(!/^https:\/\/\S+$/.test(trimmedQr)&&!opsQrUrlPattern.test(trimmedQr))))
          fail(400,'群二维码地址须为空、后台上传地址或 https:// 链接（不超过 300 字符）');
      }
      if(patch.noticeEnabled!==undefined&&typeof patch.noticeEnabled!=='boolean')fail(400,'公告开关格式无效');
      if(patch.noticeId!==undefined&&(typeof patch.noticeId!=='string'||[...patch.noticeId.trim()].length>40||(patch.noticeId.trim()&&!/^[A-Za-z0-9._-]+$/.test(patch.noticeId.trim()))))
        fail(400,'公告标识需为不超过 40 位的字母、数字、点、下划线或连字符');
      if(patch.noticeTitle!==undefined&&(typeof patch.noticeTitle!=='string'||[...patch.noticeTitle.trim()].length>60))
        fail(400,'公告标题不能超过 60 个字符');
      if(patch.noticeBody!==undefined&&(typeof patch.noticeBody!=='string'||[...patch.noticeBody.trim()].length>400))
        fail(400,'公告内容不能超过 400 个字符');
      if(patch.noticeAudience!==undefined&&(typeof patch.noticeAudience!=='string'||!noticeAudiences.includes(patch.noticeAudience.trim())))
        fail(400,'公告投放人群无效');
      if(patch.noticeMinVersionCode!==undefined&&patch.noticeMinVersionCode!==null&&(!Number.isInteger(patch.noticeMinVersionCode)||patch.noticeMinVersionCode<1||patch.noticeMinVersionCode>2147483647))
        fail(400,'最低版本构建号必须为空或正整数');
      if(patch.noticeMaxVersionCode!==undefined&&patch.noticeMaxVersionCode!==null&&(!Number.isInteger(patch.noticeMaxVersionCode)||patch.noticeMaxVersionCode<1||patch.noticeMaxVersionCode>2147483647))
        fail(400,'最高版本构建号必须为空或正整数');
      if(Number.isInteger(patch.noticeMinVersionCode)&&Number.isInteger(patch.noticeMaxVersionCode)&&patch.noticeMinVersionCode>patch.noticeMaxVersionCode)
        fail(400,'最低版本构建号不能大于最高版本构建号');
      if(patch.latestVersionName!==undefined&&(typeof patch.latestVersionName!=='string'||[...patch.latestVersionName.trim()].length<1||[...patch.latestVersionName.trim()].length>32))
        fail(400,'最新版本号需为 1 至 32 个字符');
      if(patch.latestVersionCode!==undefined&&(!Number.isInteger(patch.latestVersionCode)||patch.latestVersionCode<1||patch.latestVersionCode>2147483647))
        fail(400,'版本构建号必须为正整数');
      if(patch.releaseNotes!==undefined&&(typeof patch.releaseNotes!=='string'||[...patch.releaseNotes.trim()].length>1000))
        fail(400,'更新说明不能超过 1000 个字符');
      if(patch.downloadUrl!==undefined){
        if(typeof patch.downloadUrl!=='string')fail(400,'下载链接格式无效');
        const trimmedUrl=patch.downloadUrl.trim();
        if(trimmedUrl&&([...trimmedUrl].length>300||!/^https:\/\/\S+$/.test(trimmedUrl)))
          fail(400,'下载链接必须为空或以 https:// 开头且不超过 300 个字符');
      }
      send(response,await rpc('ledger_admin_save_ops_config',{...actor,p_version:input.version,p_patch:patch}));
      return true;
    }
    if(path==='/vip-plans'&&request.method==='PATCH'){
      const {plans}=await body(request);
      if(!Array.isArray(plans)||plans.length!==vipPlanCodes.length||
        !vipPlanCodes.every(code=>plans.some(plan=>plan?.code===code))||
        plans.some(plan=>!validCents(plan.priceCents)||!Number.isInteger(plan.version)||plan.version<1||plan.version>2147483647||
          (plan.renewalPriceCents!==null&&(plan.code!=='monthly'||!validCents(plan.renewalPriceCents)))))
        fail(400,'套餐价格或版本无效');
      await rpc('ledger_admin_save_vip_plans',{...actor,p_plans:plans});
      send(response,null);return true;
    }
    if(path==='/vip-codes'&&request.method==='GET'){
      const query=(url.searchParams.get('query')||'').trim();
      if([...query].length>120)fail(400,'搜索内容过长');
      const planCode=url.searchParams.get('planCode')||'';
      if(planCode&&!vipPlanCodes.includes(planCode))fail(400,'套餐无效');
      const status=url.searchParams.get('status')||'';
      if(status&&!vipCodeStatuses.includes(status))fail(400,'兑换码状态无效');
      send(response,await rpc('ledger_admin_vip_codes',{...actor,...pageParams(url),
        p_query:query,p_plan_code:planCode||null,p_status:status||null}));
      return true;
    }
    if(path==='/vip-codes/batches'&&request.method==='GET'){
      const query=(url.searchParams.get('query')||'').trim();
      if([...query].length>120)fail(400,'搜索内容过长');
      send(response,await rpc('ledger_admin_vip_batch_stats',{...actor,p_query:query}));
      return true;
    }
    if(path==='/vip-codes'&&request.method==='POST'){
      const input=await body(request);
      const redeemUntil=input.redeemUntil??null;
      const note=input.note??'';
      if(!vipPlanCodes.includes(input.planCode))fail(400,'套餐无效');
      if(!Number.isInteger(input.count)||input.count<1||input.count>200)fail(400,'生成数量须在 1 至 200 之间');
      if(redeemUntil!==null&&(typeof redeemUntil!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(redeemUntil)))
        fail(400,'兑换截止日无效');
      if(typeof note!=='string'||[...note.trim()].length>120)fail(400,'备注不能超过 120 字');
      send(response,await rpc('ledger_admin_create_vip_codes',{...actor,p_plan_code:input.planCode,
        p_count:input.count,p_redeem_until:redeemUntil,p_note:note.trim()}));
      return true;
    }
    if(path==='/vip-codes/export'&&request.method==='GET'){
      const query=(url.searchParams.get('query')||'').trim();
      if([...query].length>120)fail(400,'搜索内容过长');
      const planCode=url.searchParams.get('planCode')||'';
      if(planCode&&!vipPlanCodes.includes(planCode))fail(400,'套餐无效');
      const rawStatus=url.searchParams.get('status');
      let status='unused';
      if(rawStatus!==null){
        if(rawStatus===''||rawStatus==='all')status=null;
        else if(vipCodeStatuses.includes(rawStatus))status=rawStatus;
        else fail(400,'兑换码状态无效');
      }
      const format=(url.searchParams.get('format')||'json').toLowerCase();
      if(!['json','csv','txt'].includes(format))fail(400,'导出格式无效');
      const rows=await rpc('ledger_admin_export_vip_codes',{...actor,p_query:query,p_plan_code:planCode||null,p_status:status});
      if(format==='csv'){
        const lines=[
          '兑换码,套餐档位,状态,兑换截止日,批次备注,创建时间',
          ...rows.map(r=>[
            r.code,
            vipPlanLabels[r.plan_code]||r.plan_code,
            vipCodeStatusLabels[r.effective_status]||r.effective_status,
            r.redeem_until||'',
            r.note||'',
            r.created_at||'',
          ].map(csvCell).join(',')),
        ];
        const bytes=Buffer.from('\uFEFF'+lines.join('\r\n')+'\r\n','utf8');
        response.writeHead(200,{
          'Content-Type':'text/csv; charset=utf-8',
          'Content-Length':bytes.length,
          'Content-Disposition':'attachment; filename="vip-codes.csv"',
          'Cache-Control':'private, no-store',
          'X-Content-Type-Options':'nosniff',
          'X-Export-Count':String(rows.length),
        });
        response.end(bytes);return true;
      }
      if(format==='txt'){
        const content=rows.length?rows.map(r=>r.code).join('\r\n')+'\r\n':'';
        const bytes=Buffer.from(content,'utf8');
        response.writeHead(200,{
          'Content-Type':'text/plain; charset=utf-8',
          'Content-Length':bytes.length,
          'Content-Disposition':'attachment; filename="vip-codes.txt"',
          'Cache-Control':'private, no-store',
          'X-Content-Type-Options':'nosniff',
          'X-Export-Count':String(rows.length),
        });
        response.end(bytes);return true;
      }
      send(response,rows);return true;
    }
    const voidVipCode=/^\/vip-codes\/([0-9a-f-]+)\/void$/.exec(path);
    if(voidVipCode&&request.method==='POST'){
      send(response,await rpc('ledger_admin_void_vip_code',{...actor,p_id:userId(voidVipCode[1])}));
      return true;
    }
    if(path==='/tickets'&&request.method==='GET'){
      const filters={};
      const query=(url.searchParams.get('query')||'').trim();
      if([...query].length>120)fail(400,'搜索内容过长');
      if(query)filters.query=query;
      const status=url.searchParams.get('status')||'';
      if(status){if(!ticketStatuses.includes(status))fail(400,'工单状态无效');filters.status=status}
      const category=url.searchParams.get('category')||'';
      if(category){if(!ticketCategories.includes(category))fail(400,'工单分类无效');filters.category=category}
      const vipOnly=url.searchParams.get('vipOnly');
      if(vipOnly==='true'||vipOnly==='1')filters.vipOnly=true;
      const owner=url.searchParams.get('userId');
      if(owner)filters.userId=userId(owner);
      send(response,await rpc('ledger_admin_tickets',{...actor,...pageParams(url),p_filters:filters}));
      return true;
    }
    const ticketDetail=/^\/tickets\/([0-9a-f-]+)$/.exec(path);
    if(ticketDetail&&request.method==='GET'){
      send(response,await rpc('ledger_admin_ticket',{...actor,p_ticket:ticketId(ticketDetail[1])}));
      return true;
    }
    const ticketReply=/^\/tickets\/([0-9a-f-]+)\/reply$/.exec(path);
    if(ticketReply&&request.method==='POST'){
      const input=await body(request);
      const replyBody=typeof input.body==='string'?input.body.trim():'';
      if([...replyBody].length<1||[...replyBody].length>1000)fail(400,'回复内容需为 1 至 1000 个字符');
      if(input.close!==undefined&&typeof input.close!=='boolean')fail(400,'结单标识无效');
      send(response,await rpc('ledger_admin_reply_ticket',{...actor,p_ticket:ticketId(ticketReply[1]),p_body:replyBody,p_close:Boolean(input.close)}));
      return true;
    }
    const ticketRewardVip=/^\/tickets\/([0-9a-f-]+)\/reward-vip$/.exec(path);
    if(ticketRewardVip&&request.method==='POST'){
      const input=await body(request);
      if(!Number.isInteger(input.days)||input.days<1||input.days>365)fail(400,'赠送 VIP 天数须为 1 至 365 的整数');
      if(input.body!==undefined&&input.body!==null&&typeof input.body!=='string')fail(400,'回复内容格式无效');
      const replyBody=typeof input.body==='string'?input.body.trim():'';
      if([...replyBody].length>1000)fail(400,'回复内容不能超过 1000 个字符');
      if(input.close!==undefined&&typeof input.close!=='boolean')fail(400,'结单标识无效');
      send(response,await rpc('ledger_admin_ticket_reward_vip',{
        ...actor,
        p_ticket:ticketId(ticketRewardVip[1]),
        p_days:input.days,
        p_body:replyBody||null,
        p_close:Boolean(input.close),
      }));
      return true;
    }
    const ticketClose=/^\/tickets\/([0-9a-f-]+)\/close$/.exec(path);
    if(ticketClose&&request.method==='POST'){
      send(response,await rpc('ledger_admin_close_ticket',{...actor,p_ticket:ticketId(ticketClose[1])}));
      return true;
    }
    if(path==='/feature-polls'&&request.method==='GET'){
      const filters={};
      const query=(url.searchParams.get('query')||'').trim();
      if([...query].length>120)fail(400,'搜索内容过长');
      if(query)filters.query=query;
      const status=url.searchParams.get('status')||'';
      if(status){if(!pollStatuses.includes(status))fail(400,'议题状态无效');filters.status=status}
      const isActive=url.searchParams.get('isActive')||'';
      if(isActive){if(!['true','false'].includes(isActive))fail(400,'展示状态无效');filters.isActive=isActive}
      send(response,await rpc('ledger_admin_feature_polls',{...actor,...pageParams(url),p_filters:filters}));
      return true;
    }
    const validatePollPayload=(input)=>{
      const code=typeof input.code==='string'?input.code.trim().toLowerCase():'';
      if(!/^[a-z0-9][a-z0-9_-]{1,47}$/.test(code))fail(400,'议题标识须为 2 至 48 位小写字母、数字、下划线或连字符');
      const title=typeof input.title==='string'?input.title.trim():'';
      if([...title].length<2||[...title].length>60)fail(400,'议题标题需为 2 至 60 个字符');
      const summary=typeof input.summary==='string'?input.summary.trim():'';
      if([...summary].length<4||[...summary].length>160)fail(400,'价值说明需为 4 至 160 个字符');
      const status=typeof input.status==='string'?input.status.trim():'';
      if(!pollStatuses.includes(status))fail(400,'议题状态无效');
      if(typeof input.isActive!=='boolean')fail(400,'展示开关格式无效');
      if(!Number.isInteger(input.sortOrder)||input.sortOrder<0||input.sortOrder>9999)fail(400,'排序权重须为 0 至 9999 的整数');
      return {code,title,summary,status,isActive:input.isActive,sortOrder:input.sortOrder};
    };
    if(path==='/feature-polls'&&request.method==='POST'){
      const input=await body(request);
      const payload=validatePollPayload(input);
      send(response,await rpc('ledger_admin_save_feature_poll',{...actor,p_id:null,p_version:null,p_payload:payload}));
      return true;
    }
    const pollItem=/^\/feature-polls\/([0-9a-f-]+)$/.exec(path);
    if(pollItem&&request.method==='PATCH'){
      if(!uuid.test(pollItem[1]))fail(400,'议题编号无效');
      const input=await body(request);
      if(!Number.isInteger(input.version)||input.version<1||input.version>2147483647)fail(400,'议题版本号无效');
      const payload=validatePollPayload(input);
      send(response,await rpc('ledger_admin_save_feature_poll',{...actor,p_id:pollItem[1],p_version:input.version,p_payload:payload}));
      return true;
    }
    if(path==='/records'&&request.method==='GET'){
      const filters={};for(const key of ['query','userId','direction','state','category','bookUid','start','end'])if(url.searchParams.get(key))filters[key]=url.searchParams.get(key);
      if(filters.userId)userId(filters.userId);
      if(filters.direction&&!['EXPENSE','INCOME'].includes(filters.direction))fail(400,'收支类型无效');
      if(filters.state&&!['POSTED','REVIEW'].includes(filters.state))fail(400,'账单状态无效');
      if(filters.category&&[...filters.category].length>1024)fail(400,'分类名称过长');
      if(filters.bookUid&&filters.bookUid!=='__default__'&&!uuid.test(filters.bookUid))fail(400,'账本筛选无效');
      send(response,await rpc('ledger_admin_records',{...actor,...pageParams(url),p_filters:filters}));return true;
    }
    const record=/^\/records\/([0-9a-f-]+)\/([0-9a-f-]+)$/.exec(path);
    if(record&&request.method==='GET'){send(response,await rpc('ledger_admin_record',{...actor,p_user:userId(record[1]),p_key:userId(record[2])}));return true}
    if(record&&request.method==='PATCH'){
      const input=await body(request);if(!Number.isSafeInteger(input.version)||input.version<1)fail(400,'账单版本无效');
      send(response,await rpc('ledger_admin_update_record',{...actor,p_user:userId(record[1]),p_key:userId(record[2]),p_version:input.version,p_patch:input.patch}));return true;
    }
    if(path==='/assets'&&request.method==='GET'){const kind=url.searchParams.get('kind');if(!['account','category','ledger_book'].includes(kind))fail(400,'查询类型无效');const owner=url.searchParams.get('userId');send(response,await rpc('ledger_admin_assets',{...actor,p_kind:kind,p_user:owner?userId(owner):null}));return true}
    if(path==='/audit'&&request.method==='GET'){send(response,await rpc('ledger_admin_audit',{...actor,...pageParams(url)}));return true}
    const media=/^\/media\/([0-9a-f-]+)\/([0-9a-f]{64})$/.exec(path);
    if(media&&request.method==='GET'){
      const file=await supabase('/storage/v1/object/authenticated/ledger-media/'+userId(media[1])+'/'+media[2],{binary:true});
      response.writeHead(200,{'Content-Type':file.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});response.end(file.bytes);return true;
    }
    const action=/^\/users\/([0-9a-f-]+)\/(enabled|password)$/.exec(path);
    if(action&&request.method==='POST'){
      const target=userId(action[1]),input=await body(request);
      if(action[2]==='enabled'&&typeof input.enabled!=='boolean')fail(400,'账号状态无效');
      if(action[2]==='password'&&(typeof input.password!=='string'||input.password.length<7||input.password.length>128))fail(400,'密码需为 7 至 128 位');
      const operation=action[2]==='password'?'user.password_reset':input.enabled?'user.enable':'user.disable';
      const audit=await rpc('ledger_admin_user_action_start',{...actor,p_user:target,p_action:operation,p_after:action[2]==='password'?{passwordReset:true}:{enabled:input.enabled}});
      try{
        await supabase('/auth/v1/admin/users/'+target,{method:'PUT',body:action[2]==='password'?{password:input.password}:{ban_duration:input.enabled?'none':'876000h'}});
        await rpc('ledger_admin_user_action_finish',{...actor,p_id:audit,p_success:true});
      }catch(error){await rpc('ledger_admin_user_action_finish',{...actor,p_id:audit,p_success:false,p_error:error.message});throw error}
      send(response,null);return true;
    }
    fail(404,'接口不存在');
  }catch(error){if(error.status===401)clearSession(response);send(response,error instanceof ApiError?error.message:'后台服务暂不可用',error instanceof ApiError?error.status:500)}
  return true;
}
