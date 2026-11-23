import assert from 'node:assert/strict';
import { readFileSync,writeFileSync } from 'node:fs';
import { randomUUID,createHash } from 'node:crypto';

const env=Object.fromEntries(readFileSync(new URL('.env',import.meta.url),'utf8').split(/\r?\n/).filter(line=>/^[A-Z_]+=/.test(line)).map(line=>{const n=line.indexOf('=');return [line.slice(0,n),line.slice(n+1)]}));
const privatePath=new URL('acceptance.private.json',import.meta.url);
const account=JSON.parse(readFileSync(privatePath,'utf8'));
async function request(path,body,token,method='POST',mime='application/json') {
  const response=await fetch(env.SUPABASE_PUBLIC_URL+path,{signal:AbortSignal.timeout(30000),method,headers:{apikey:env.ANON_KEY,...(token?{Authorization:`Bearer ${token}`} : {}),'Content-Type':mime,'x-upsert':'true'},body:body===undefined?undefined:mime==='application/json'?JSON.stringify(body):body});
  const text=await response.text();let data;
  try{data=JSON.parse(text)}catch{data=text}
  return {status:response.status,data};
}
const owner=await request('/auth/v1/token?grant_type=password',{email:account.email,password:account.password});
assert.equal(owner.status,200,JSON.stringify(owner.data));
const second=await request(account.secondUserId?'/auth/v1/token?grant_type=password':'/auth/v1/signup',
  {email:account.secondEmail,password:account.secondPassword});
assert.equal(second.status,200,JSON.stringify(second.data));
account.secondUserId=second.data.user.id;
const token=owner.data.access_token,other=second.data.access_token;
const now=Date.now();
const record=(merchant,amount,direction='EXPENSE',state='POSTED')=>{
  const uid=randomUUID();return {kind:'record',key:uid,expectedVersion:0,deleted:false,data:{record:{uid,source:'MANUAL',origin:'manual',text:'',receivedAt:now,amount,direction,merchant,category:direction==='INCOME'?'工资':'餐饮',occurredAt:now,transactionId:null,reliable:true,timeExplicit:true,state,reason:state==='REVIEW'?'请补全商户后确认':'',note:'',identities:[]},history:[],duplicateUid:null,icon:null}};
};
const manual=record('咖啡',3280);
const review=record('',12900,'EXPENSE','REVIEW');
const refund=record('书店',10000);
refund.data.record.source='IMAGE';refund.data.record.origin='image';refund.data.record.text='微信支付 原付149.00 已退49.00 实付100.00';
refund.data.record.transactionId='HM'+now;refund.data.record.identities=[{scope:'wechat',value:'HM'+now}];
refund.data.record.refund={provider:'wechat',originalAmountCents:14900,refundedCents:4900,mode:'cumulative',refundId:null};
const image=readFileSync(new URL('../app/src/main/res/drawable-nodpi/zhiyu_icon.png',import.meta.url));
const hash=createHash('sha256').update(image).digest('hex');
assert.equal((await request(`/storage/v1/object/ledger-media/${owner.data.user.id}/${hash}`,image,token,'POST','image/png')).status,200);
const history=(sequence,kind,amountCents,refundedCents)=>({sequence,at:now+sequence,kind,amountCents,refundedCents,rawText:refund.data.record.text,refundMode:'cumulative',refundId:null,refundAmountCents:null,asset:hash});
refund.data.history=[history(1,'payment',14900,0),history(2,'partial_refund',10000,4900)];
const asset={kind:'account',key:randomUUID(),expectedVersion:0,deleted:false,data:{uid:'',name:'储蓄卡',description:'',amountCents:500000,kind:'bank_icbc',type:'ASSET'}};asset.data.uid=asset.key;
const category={kind:'category',key:'EXPENSE:宠物',expectedVersion:0,deleted:false,data:{name:'宠物',direction:'EXPENSE'}};
const existingCategory=await request('/rest/v1/ledger_items?kind=eq.category&key=eq.'+encodeURIComponent(category.key),undefined,token,'GET');
assert.equal(existingCategory.status,200);
if(existingCategory.data.length)category.expectedVersion=existingCategory.data[0].version;
const changes=[manual,review,refund,asset,category],requestId=randomUUID();
const pushed=await request('/rest/v1/rpc/ledger_push',{p_request_id:requestId,p_changes:changes},token);
assert.equal(pushed.status,200,JSON.stringify(pushed.data));
const versions=Object.fromEntries(pushed.data.map(item=>[item.key,item.version]));
const replay=await request('/rest/v1/rpc/ledger_push',{p_request_id:requestId,p_changes:changes},token);
assert.deepEqual(replay.data,pushed.data);
console.log('PASS: real signup/login, private image upload, atomic bill/refund write, idempotent replay');

const pulled=await request('/rest/v1/rpc/ledger_pull',{p_after:0,p_limit:2},token);
assert.equal(pulled.status,200);assert.equal(pulled.data.items.length,2);assert.equal(pulled.data.hasMore,true);
const remainder=await request('/rest/v1/rpc/ledger_pull',{p_after:pulled.data.cursor},token);
assert(remainder.data.items.some(item=>item.key===refund.key));
assert.deepEqual((await request(`/rest/v1/ledger_items?user_id=eq.${owner.data.user.id}`,undefined,other,'GET')).data,[]);
const denied=await request('/rest/v1/ledger_items',{user_id:owner.data.user.id,kind:'category',key:'EXPENSE:他人',version:99,deleted:false,data:{name:'他人',direction:'EXPENSE'}},other);
assert(denied.status>=400);
assert((await request(`/storage/v1/object/authenticated/ledger-media/${owner.data.user.id}/${hash}`,undefined,other,'GET')).status>=400);
assert((await request('/rest/v1/rpc/ledger_pull',{p_after:0})).status>=400);
console.log('PASS: incremental pull, user isolation, denied direct writes, denied cross-user images, denied anonymous access');

const invalid=structuredClone(refund);invalid.expectedVersion=versions[refund.key];invalid.data.record.amount=10001;
const rejected=await request('/rest/v1/rpc/ledger_push',{p_request_id:randomUUID(),p_changes:[invalid]},token);
assert(rejected.status>=400,JSON.stringify(rejected));
const unchanged=await request(`/rest/v1/ledger_items?key=eq.${refund.key}`,undefined,token,'GET');
assert.equal(unchanged.data[0].version,versions[refund.key]);assert.equal(unchanged.data[0].data.record.amount,10000);
const invalidNull=structuredClone(manual);invalidNull.expectedVersion=versions[manual.key];invalidNull.data.record.merchant=null;
assert((await request('/rest/v1/rpc/ledger_push',{p_request_id:randomUUID(),p_changes:[invalidNull]},token)).status>=400);
const duplicate=structuredClone(refund);duplicate.key=randomUUID();duplicate.data.record.uid=duplicate.key;duplicate.expectedVersion=0;
const duplicateResponse=await request('/rest/v1/rpc/ledger_push',{p_request_id:randomUUID(),p_changes:[duplicate]},token);
assert.equal(duplicateResponse.data.code,'23505');
console.log('PASS: invalid refund rollback, null-field validation, duplicate transaction rejection');

const updateA=structuredClone(manual),updateB=structuredClone(manual);
updateA.expectedVersion=updateB.expectedVersion=versions[manual.key];updateA.data.record.note='手机端编辑';updateB.data.record.note='另一设备编辑';
const race=await Promise.all([updateA,updateB].map(change=>request('/rest/v1/rpc/ledger_push',{p_request_id:randomUUID(),p_changes:[change]},token)));
assert.equal(race.filter(result=>result.status===200).length,1);assert.equal(race.filter(result=>result.status===409&&result.data.code==='PT409').length,1);
const balance=await request(`/rest/v1/ledger_items?key=eq.${asset.key}`,undefined,token,'GET');assert.equal(balance.data[0].data.amountCents,500000);
const erased=record('月票',6000),created=await request('/rest/v1/rpc/ledger_push',{p_request_id:randomUUID(),p_changes:[erased]},token);
const removed=await request('/rest/v1/rpc/ledger_push',{p_request_id:randomUUID(),p_changes:[{kind:'record',key:erased.key,expectedVersion:created.data[0].version,deleted:true,data:null}]},token);
assert.equal(removed.status,200);
const tombstone=await request('/rest/v1/rpc/ledger_pull',{p_after:created.data[0].version},token);assert(tombstone.data.items.some(item=>item.key===erased.key&&item.deleted));
const otherBill=record('工资',800000,'INCOME');assert.equal((await request('/rest/v1/rpc/ledger_push',{p_request_id:randomUUID(),p_changes:[otherBill]},other)).status,200);
const refreshed=await request('/auth/v1/token?grant_type=refresh_token',{refresh_token:owner.data.refresh_token});assert.equal(refreshed.status,200);assert(refreshed.data.access_token);
console.log('PASS: concurrent edits reject stale versions, independent asset balance, deletion tombstones, refresh token');
account.samples={manual:manual.key,review:review.key,refund:refund.key,asset:asset.key,otherBill:otherBill.key};
writeFileSync(privatePath,JSON.stringify(account,null,2));
console.log('Acceptance accounts and actionable records retained in backend/acceptance.private.json');
