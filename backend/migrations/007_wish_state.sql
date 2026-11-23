begin;

create table public.wishes (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null, name text not null, target_cents bigint not null check(target_cents>0),
  status text not null check(status in ('ACTIVE','FULFILLED','TERMINATED')),
  is_pinned boolean not null, sort_order integer not null, saved_cents bigint not null check(saved_cents between 0 and 9007199254740991),
  created_at bigint not null, updated_at bigint not null check(updated_at>=created_at),
  fulfilled_at bigint, actual_spend_cents bigint check(actual_spend_cents>0), memorial_photo_key text,
  fulfillment_bill_uid uuid, terminated_at bigint, terminated_saved_cents bigint check(terminated_saved_cents>=0),
  transfer_to_wish_id uuid, primary key(user_id,id),
  check ((status='FULFILLED')=(fulfilled_at is not null)),
  check ((status='TERMINATED')=(terminated_at is not null and terminated_saved_cents is not null)),
  check (transfer_to_wish_id is null or transfer_to_wish_id<>id)
);
create index wishes_active_order on public.wishes(user_id,status,is_pinned desc,sort_order,created_at desc,id);
create index wishes_archive_order on public.wishes(user_id,(coalesce(fulfilled_at,terminated_at)) desc,id desc) where status<>'ACTIVE';
create table public.wish_records (
  user_id uuid not null, id uuid not null, wish_id uuid not null, record_type text not null,
  amount_cents bigint not null, deposit_account_id uuid, account_name text, related_wish_id uuid,
  created_at bigint not null, updated_at bigint not null check(updated_at>=created_at), deleted_at bigint,
  primary key(user_id,id), foreign key(user_id,wish_id) references public.wishes(user_id,id) on delete cascade,
  check ((record_type in ('DEPOSIT','TRANSFER_IN') and amount_cents>0) or
         (record_type in ('WITHDRAW','TRANSFER_OUT') and amount_cents<0)),
  check ((record_type in ('TRANSFER_IN','TRANSFER_OUT'))=(related_wish_id is not null)),
  check (deleted_at is null or (record_type in ('DEPOSIT','WITHDRAW') and deleted_at between created_at and updated_at))
);
create index wish_records_timeline on public.wish_records(user_id,wish_id,deleted_at,created_at desc,id desc);
create index wish_records_earmarks on public.wish_records(user_id,deposit_account_id,wish_id) where deleted_at is null;
create unique index ledger_bill_idempotency on public.ledger_items(user_id,(data->'record'->>'idempotencyKey'))
  where kind='record' and not deleted and data->'record'->>'idempotencyKey' is not null;
alter table public.wishes enable row level security;
alter table public.wish_records enable row level security;
revoke all on public.wishes,public.wish_records from public,anon,authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('wish-photos','wish-photos',false,6291456,array['image/jpeg']);
create policy own_wish_photos on storage.objects for all to authenticated
using(bucket_id='wish-photos' and (storage.foldername(name))[1]=(select auth.uid())::text and (select public.ledger_user_enabled()))
with check(bucket_id='wish-photos' and name~'^[0-9a-f-]{36}/[0-9a-f]{64}\.jpg$'
  and (storage.foldername(name))[1]=(select auth.uid())::text and (select public.ledger_user_enabled()));

-- ledger_items remains the versioned write journal; these typed rows are its atomic indexes.
create function ledger_private.project_wish() returns trigger language plpgsql set search_path='' as $$
declare d jsonb:=new.data;
begin
  if new.kind='savings_goal' then
    insert into public.wishes(user_id,id,name,target_cents,status,is_pinned,sort_order,saved_cents,
      created_at,updated_at,fulfilled_at,actual_spend_cents,memorial_photo_key,fulfillment_bill_uid,
      terminated_at,terminated_saved_cents,transfer_to_wish_id)
    values(new.user_id,new.key::uuid,d->>'name',(d->>'target')::bigint,d->>'status',(d->>'isPinned')::boolean,
      (d->>'sortOrder')::integer,(d->>'savedCents')::bigint,(d->>'createdAt')::bigint,(d->>'updatedAt')::bigint,
      (d->>'fulfilledAt')::bigint,(d->>'actualSpendCents')::bigint,d->>'memorialPhotoKey',(d->>'fulfillmentBillUid')::uuid,
      (d->>'terminatedAt')::bigint,(d->>'terminatedSavedCents')::bigint,(d->>'transferToWishUid')::uuid)
    on conflict(user_id,id) do update set name=excluded.name,target_cents=excluded.target_cents,
      status=excluded.status,is_pinned=excluded.is_pinned,sort_order=excluded.sort_order,saved_cents=excluded.saved_cents,
      updated_at=excluded.updated_at,fulfilled_at=excluded.fulfilled_at,actual_spend_cents=excluded.actual_spend_cents,
      memorial_photo_key=excluded.memorial_photo_key,fulfillment_bill_uid=excluded.fulfillment_bill_uid,
      terminated_at=excluded.terminated_at,terminated_saved_cents=excluded.terminated_saved_cents,transfer_to_wish_id=excluded.transfer_to_wish_id;
  else
    insert into public.wish_records(user_id,id,wish_id,record_type,amount_cents,deposit_account_id,account_name,related_wish_id,
      created_at,updated_at,deleted_at)
    values(new.user_id,new.key::uuid,(d->>'goalUid')::uuid,d->>'recordType',(d->>'amount')::bigint,(d->>'accountUid')::uuid,
      d->>'accountName',(d->>'relatedWishUid')::uuid,(d->>'at')::bigint,(d->>'updatedAt')::bigint,(d->>'deletedAt')::bigint)
    on conflict(user_id,id) do update set amount_cents=excluded.amount_cents,deposit_account_id=excluded.deposit_account_id,
      account_name=excluded.account_name,updated_at=excluded.updated_at,deleted_at=excluded.deleted_at;
  end if;
  return new;
end $$;
create trigger project_wish after insert or update on public.ledger_items
  for each row when (new.kind in ('savings_goal','savings_movement')) execute function ledger_private.project_wish();

-- Old linked entries already adjusted the balance. Keep their label, not a second earmark.
do $$
declare u uuid; r record; rev bigint;
begin
  for u in select user_id from public.ledger_sync_state order by user_id loop
    select revision into rev from public.ledger_sync_state where user_id=u for update;
    for r in
      with totals as (
        select m.data->>'goalUid' as goal, min((m.data->>'at')::bigint) as first_at,
          sum((m.data->>'amount')::bigint * case when (m.data->>'withdrawal')::boolean then -1 else 1 end) as saved
        from public.ledger_items m where m.user_id=u and m.kind='savings_movement' and not m.deleted group by 1
      )
      select i.kind,i.key,case i.kind
        when 'savings_goal' then i.data||jsonb_build_object('status','ACTIVE','isPinned',false,'sortOrder',0,
          'savedCents',coalesce(t.saved,0),'createdAt',coalesce(t.first_at,0),'updatedAt',coalesce(t.first_at,0),
          'fulfilledAt',null,'actualSpendCents',null,'memorialPhotoKey',null,'fulfillmentBillUid',null,
          'terminatedAt',null,'terminatedSavedCents',null,'transferToWishUid',null)
        when 'savings_movement' then (i.data-'withdrawal')||jsonb_build_object('recordType',
          case when (i.data->>'withdrawal')::boolean then 'WITHDRAW' else 'DEPOSIT' end,
          'amount',(i.data->>'amount')::bigint * case when (i.data->>'withdrawal')::boolean then -1 else 1 end,
          'accountUid',null,'relatedWishUid',null,'updatedAt',i.data->'at','deletedAt',null)
        else i.data||jsonb_build_object('updatedAt',0,'deletedAt',null) end as data
      from public.ledger_items i left join totals t on t.goal=i.key and i.kind='savings_goal'
      where i.user_id=u and i.kind in ('savings_goal','savings_movement','payment_plan') and not i.deleted
      order by i.kind,i.key
    loop
      rev:=rev+1;
      update public.ledger_items set data=r.data,version=rev where user_id=u and kind=r.kind and key=r.key;
    end loop;
    update public.ledger_sync_state set revision=rev where user_id=u;
  end loop;
end $$;

create function ledger_private.wish_saved(p_user uuid,p_wish uuid) returns bigint
language plpgsql stable set search_path='' as $$
declare saved numeric;
begin
  if exists(select 1 from public.wish_records where user_id=p_user and wish_id=p_wish and deleted_at is null
    group by deposit_account_id having sum(amount_cents)<0) then
    raise exception '不能使对应账户的专款小于零' using errcode='22023';
  end if;
  select coalesce(sum(amount_cents),0) into saved from public.wish_records where user_id=p_user and wish_id=p_wish and deleted_at is null;
  if saved>9007199254740991 then raise exception '累计储蓄金额过大' using errcode='22023'; end if;
  return saved::bigint;
end $$;

create function ledger_private.assert_wish_totals() returns trigger language plpgsql security definer set search_path='' as $$
declare w public.wishes;
begin
  select * into w from public.wishes where user_id=new.user_id and id=(to_jsonb(new)->>tg_argv[0])::uuid;
  if found and w.saved_cents<>ledger_private.wish_saved(w.user_id,w.id) then
    raise exception '心愿与存取明细金额不一致' using errcode='22023';
  end if;
  return new;
end $$;
create constraint trigger wish_totals after insert or update on public.wishes
  deferrable initially deferred for each row execute function ledger_private.assert_wish_totals('id');
create constraint trigger wish_record_totals after insert or update on public.wish_records
  deferrable initially deferred for each row execute function ledger_private.assert_wish_totals('wish_id');

create function ledger_private.validate_plan_v2(k text,item_key text,d jsonb) returns void
language plpgsql set search_path='' as $$
declare extra text[]; v bigint;
begin
  if k='payment_paid' then perform ledger_private.validate_plan_item(k,item_key,d); return; end if;
  extra:=case k
    when 'savings_goal' then array['status','isPinned','sortOrder','savedCents','createdAt','updatedAt','fulfilledAt',
      'actualSpendCents','memorialPhotoKey','fulfillmentBillUid','terminatedAt','terminatedSavedCents','transferToWishUid']
    when 'savings_movement' then array['recordType','relatedWishUid','updatedAt','deletedAt']
    else array['updatedAt','deletedAt'] end;
  if not(d ?& extra) then raise exception '请升级记账 App 后再操作计划' using errcode='PT409'; end if;
  perform ledger_private.plan_integer(d,'updatedAt',0,4102444800000);
  if k='savings_goal' then
    perform ledger_private.validate_plan_item(k,item_key,d-extra);
    perform ledger_private.plan_integer(d,'createdAt',0,4102444800000);
    perform ledger_private.plan_integer(d,'savedCents',0,9007199254740991);
    if jsonb_typeof(d->'isPinned') is distinct from 'boolean' or d->>'status' not in ('ACTIVE','FULFILLED','TERMINATED')
      or jsonb_typeof(d->'sortOrder') is distinct from 'number' or d->>'sortOrder' !~ '^-?[0-9]+$'
      or (d->>'memorialPhotoKey' is not null and d->>'memorialPhotoKey' !~ '^[0-9a-f]{64}\.jpg$')
      or (d->>'status'<>'FULFILLED' and (d->>'actualSpendCents' is not null or d->>'memorialPhotoKey' is not null or d->>'fulfillmentBillUid' is not null))
      or (d->>'status'<>'TERMINATED' and (d->>'terminatedAt' is not null or d->>'terminatedSavedCents' is not null or d->>'transferToWishUid' is not null)) then
      raise exception '心愿状态无效' using errcode='22023';
    end if;
    if d->>'actualSpendCents' is not null then perform ledger_private.plan_integer(d,'actualSpendCents',1,99999999999); end if;
    if d->>'terminatedSavedCents' is not null then perform ledger_private.plan_integer(d,'terminatedSavedCents',0,9007199254740991); end if;
    if d->>'fulfilledAt' is not null then perform ledger_private.plan_integer(d,'fulfilledAt',1,4102444800000); end if;
    if d->>'terminatedAt' is not null then perform ledger_private.plan_integer(d,'terminatedAt',1,4102444800000); end if;
  elsif k='savings_movement' then
    perform item_key::uuid;
    if not(d ?& array['goalUid','at','amount','note','accountUid','accountName']) or
      (d-extra-array['goalUid','at','amount','note','accountUid','accountName'])<>'{}'::jsonb
      or jsonb_typeof(d->'amount') is distinct from 'number' or d->>'amount' !~ '^-?[0-9]+$'
      or jsonb_typeof(d->'note') is distinct from 'string' or length(d->>'note')>120
      or (d->>'accountName' is not null and (jsonb_typeof(d->'accountName')<>'string' or length(d->>'accountName') not between 1 and 40)) then
      raise exception '存取明细无效' using errcode='22023';
    end if;
    v:=(d->>'amount')::bigint;
    if v not between -9007199254740991 and 9007199254740991 or
       (d->>'recordType' in ('DEPOSIT','WITHDRAW') and v not between -99999999999 and 99999999999) then
      raise exception '存取金额无效' using errcode='22023';
    end if;
    perform ledger_private.plan_integer(d,'at',1,4102444800000);
    if d->>'deletedAt' is not null then perform ledger_private.plan_integer(d,'deletedAt',1,4102444800000); end if;
  else
    perform ledger_private.validate_plan_item(k,item_key,d-extra);
    if d->>'deletedAt' is not null then perform ledger_private.plan_integer(d,'deletedAt',1,4102444800000); end if;
  end if;
end $$;

revoke all on function ledger_private.project_wish(),ledger_private.wish_saved(uuid,uuid),
  ledger_private.assert_wish_totals(),ledger_private.validate_plan_v2(text,text,jsonb) from public,anon,authenticated;

create or replace function ledger_private.ledger_push_changes(p_request_id uuid,p_changes jsonb,p_plan_action boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); c jsonb; d jsonb; k text; item_key text; actual bigint; rev bigint; field text;
  result jsonb:='[]'; replay public.ledger_pushes; identity jsonb; hash text; owner_kind text; owner_key text;
  new_plans jsonb:='{}';
begin
  if u is null then raise exception '请先登录' using errcode='28000'; end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or p_request_id is null or jsonb_array_length(p_changes)<1 or pg_column_size(p_changes)>16777216
    or (jsonb_array_length(p_changes)>200 and not exists(
      select 1 from jsonb_array_elements(p_changes) e where e->>'kind' in ('savings_movement','payment_paid'))) then
    raise exception '同步请求无效或过大' using errcode='22023';
  end if;
  insert into public.ledger_sync_state(user_id) values(u) on conflict do nothing;
  select revision into rev from public.ledger_sync_state where user_id=u for update;
  select * into replay from public.ledger_pushes where user_id=u and request_id=p_request_id;
  if found then
    if replay.changes<>p_changes then raise exception '同步请求标识重复' using errcode='22023'; end if;
    return replay.result;
  end if;
  if exists(select 1 from jsonb_array_elements(p_changes) e group by e->>'kind',e->>'key' having count(*)>1) then
    raise exception '同步记录重复' using errcode='22023';
  end if;
  for c in select value from jsonb_array_elements(p_changes) order by case when value->>'kind' in ('savings_movement','payment_paid') then 1 else 0 end,
      value->>'kind',value->>'key' loop
    k:=c->>'kind'; item_key:=c->>'key'; d:=c->'data';
    if k is null or k not in ('record','account','category','savings_goal','savings_movement','payment_plan','payment_paid') or item_key is null or length(item_key) not between 1 and 80
      or not (c ?& array['expectedVersion','deleted','data']) or jsonb_typeof(c->'deleted')<>'boolean'
      or jsonb_typeof(c->'expectedVersion') is distinct from 'number' or (c->>'expectedVersion')!~'^[0-9]+$' then
      raise exception '同步字段无效' using errcode='22023';
    end if;
    select version into actual from public.ledger_items where user_id=u and kind=k and key=item_key;
    if k in ('savings_goal','savings_movement','payment_plan','payment_paid') and (c->>'deleted')::boolean then
      raise exception '不能删除计划或已确认明细' using errcode='22023';
    end if;
    if (k='payment_paid' or (k='savings_movement' and not p_plan_action)) and actual is not null then
      if k='payment_paid' then raise exception '本期已缴，请勿重复确认' using errcode='PT409'; end if;
      raise exception '存取明细已存在' using errcode='PT409';
    end if;
    if coalesce(actual,0)<>(c->>'expectedVersion')::bigint then
      raise exception '账本已在其他设备更新，请处理同步冲突' using errcode='PT409';
    end if;
    if not (c->>'deleted')::boolean then
      if jsonb_typeof(d)<>'object' then raise exception '同步数据无效' using errcode='22023'; end if;
      if k='record' then
        perform public.ledger_validate_record(d);
        if d->'record'->>'sourceType' is not null then
          if d->'record'->>'sourceType'<>'WISH_FULFILL' or d->'record'->>'sourceRefId' is null
            or d->'record'->>'idempotencyKey' is null or d->'record'->>'direction'<>'EXPENSE' then
            raise exception '账单来源无效' using errcode='22023';
          end if;
          perform (d->'record'->>'sourceRefId')::uuid,(d->'record'->>'idempotencyKey')::uuid;
        elsif d->'record'->>'sourceRefId' is not null or d->'record'->>'idempotencyKey' is not null then
          raise exception '账单来源无效' using errcode='22023';
        end if;
        if actual is not null and exists(select 1 from public.ledger_items i where i.user_id=u and i.kind=k and i.key=item_key and not i.deleted and
          (i.data->'record'->>'sourceType',i.data->'record'->>'sourceRefId',i.data->'record'->>'idempotencyKey')
          is distinct from (d->'record'->>'sourceType',d->'record'->>'sourceRefId',d->'record'->>'idempotencyKey')) then
          raise exception '不能修改账单来源' using errcode='22023';
        end if;
        if d->'record'->>'uid'<>item_key then raise exception '账单标识不一致' using errcode='22023'; end if;
        for hash in select e->>'asset' from jsonb_array_elements(d->'history') e where e->>'asset' is not null
          union select d->>'icon' where d->>'icon' is not null loop
          if hash!~'^[0-9a-f]{64}$' or not exists(select 1 from storage.objects where bucket_id='ledger-media' and name=u::text||'/'||hash) then
            raise exception '账单图片尚未上传' using errcode='22023';
          end if;
        end loop;
      elsif k='account' then
        foreach field in array array['uid','name','description','kind','type'] loop
          if jsonb_typeof(d->field) is distinct from 'string' then raise exception '账户字段无效' using errcode='22023'; end if;
        end loop;
        if not(d ?& array['uid','name','description','amountCents','kind','type']) or d->>'uid'<>item_key
          or length(btrim(d->>'name')) not between 1 and 40 or d->>'name'<>btrim(d->>'name') or length(d->>'description')>80
          or d->>'type' not in ('ASSET','LIABILITY') or d->>'kind' not in ('bank','alipay','wechat','cash','custom','bank_icbc','bank_abc','bank_boc','bank_ccb','bank_bocom')
          or jsonb_typeof(d->'amountCents') is distinct from 'number' or (d->>'amountCents')!~'^[0-9]+$' or (d->>'amountCents')::bigint not between 0 and 99999999999 then
          raise exception '资产账户无效' using errcode='22023';
        end if;
        perform (d->>'uid')::uuid;
      elsif k='category' then
        if jsonb_typeof(d->'name') is distinct from 'string' or jsonb_typeof(d->'direction') is distinct from 'string' then
          raise exception '分类字段无效' using errcode='22023';
        end if;
        if not(d ?& array['name','direction']) or d->>'direction' not in ('EXPENSE','INCOME')
          or length(btrim(d->>'name')) not between 1 and 40 or d->>'name'<>btrim(d->>'name') or item_key<>((d->>'direction')||':'||(d->>'name')) then
          raise exception '分类无效' using errcode='22023';
        end if;
      else
        perform ledger_private.validate_plan_v2(k,item_key,d);
        if k='savings_goal' and not p_plan_action and actual is not null and exists(
          select 1 from public.ledger_items i where i.user_id=u and i.kind=k and i.key=item_key and
            (i.data->>'status'<>'ACTIVE' or
             (i.data-array['name','target','icon','mode','installmentDay','installmentAmount','targetDate','remind','updatedAt'])<>
             (d-array['name','target','icon','mode','installmentDay','installmentAmount','targetDate','remind','updatedAt']))
        ) then raise exception '心愿状态已变更，请重新打开' using errcode='PT409'; end if;
        if k in ('savings_movement','payment_paid') then
          owner_kind:=case k when 'savings_movement' then 'savings_goal' else 'payment_plan' end;
          owner_key:=case k when 'savings_movement' then d->>'goalUid' else split_part(item_key,':',1) end;
          if not exists(select 1 from public.ledger_items
                         where user_id=u and kind=owner_kind and key=owner_key and not deleted) then
            raise exception '对应的计划不存在' using errcode='22023';
          end if;
          -- Ordinary sync may import results only together with a new plan.
          -- Later amount changes must use the online action.
          if not p_plan_action and not (new_plans ? (owner_kind||':'||owner_key)) then
            raise exception '请在线提交存取或缴费' using errcode='22023';
          end if;
        elsif actual is null then
          new_plans:=new_plans||jsonb_build_object(k||':'||item_key,true);
        end if;
      end if;
    end if;
    if k='record' then
      delete from public.ledger_identity_keys where user_id=u and record_key=item_key;
      if not(c->>'deleted')::boolean and d->'record'->>'state'='POSTED' then
        for identity in select value from jsonb_array_elements(d->'record'->'identities') loop
          begin
            insert into public.ledger_identity_keys values(u,identity->>'scope',identity->>'value',item_key);
          exception when unique_violation then raise exception '同一交易已有账单，请核对后删除重复记录' using errcode='23505';
          end;
        end loop;
      end if;
    end if;
    rev:=rev+1;
    insert into public.ledger_items(user_id,kind,key,version,deleted,data)
      values(u,k,item_key,rev,(c->>'deleted')::boolean,case when (c->>'deleted')::boolean then null else d end)
      on conflict(user_id,kind,key) do update set version=excluded.version,deleted=excluded.deleted,data=excluded.data;
    result:=result||jsonb_build_array(jsonb_build_object('kind',k,'key',item_key,'version',rev));
  end loop;
  update public.ledger_sync_state set revision=rev where user_id=u;
  insert into public.ledger_pushes(user_id,request_id,changes,result) values(u,p_request_id,p_changes,result);
  return result;
end $$;

create or replace function public.ledger_plan_action(p_request_id uuid,p_intent jsonb,p_plan_version bigint,p_account_version bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  u uuid:=auth.uid(); action text:=p_intent->>'action'; plan_key text:=p_intent->>'planUid';
  account_key text:=p_intent->>'accountUid'; active_plan public.ledger_items; account public.ledger_items;
  replay public.ledger_pushes; period date; starts date; due date; receipt_key text; record_key text;
  should_record boolean;
  amount bigint; balance bigint; at_ms bigint;
  changes jsonb:='[]'; entry jsonb; bill jsonb; intent jsonb:=jsonb_build_object('planAction',p_intent);
begin
  if not public.ledger_user_enabled() then raise exception '账号已停用或登录已失效' using errcode='42501'; end if;
  if p_request_id is null or jsonb_typeof(p_intent) is distinct from 'object'
    or pg_column_size(p_intent)>4096 or action is null or action <> 'paid'
    or plan_key is null or not(p_intent ? 'accountUid') then
    raise exception '提交字段无效' using errcode='22023';
  end if;
  amount:=ledger_private.plan_integer(p_intent,'amount',1,99999999999);

  insert into public.ledger_sync_state(user_id) values(u) on conflict do nothing;
  perform 1 from public.ledger_sync_state where user_id=u for update;
  select * into replay from public.ledger_pushes where user_id=u and request_id=p_request_id;
  if found then
    if replay.changes<>intent then
      raise exception '此表单已提交过，请刷新后重新打开' using errcode='PT409';
    end if;
    return replay.result;
  end if;

  select * into active_plan from public.ledger_items where user_id=u and
    kind='payment_plan' and key=plan_key and not deleted and data->>'deletedAt' is null;
  if not found then raise exception '对应的计划不存在' using errcode='PT404'; end if;

  period:=ledger_private.plan_date((p_intent->>'period')||'-01');
  receipt_key:=plan_key||':'||to_char(period,'YYYY-MM');
  if exists(select 1 from public.ledger_items where user_id=u and kind='payment_paid' and key=receipt_key) then
    raise exception '本期已缴，请勿重复确认' using errcode='PT409';
  end if;
  if jsonb_typeof(p_intent->'record') is distinct from 'boolean' then
    raise exception '入账选项无效' using errcode='22023';
  end if;
  should_record:=(p_intent->>'record')::boolean;
  if not should_record and account_key is not null then
    raise exception '不记入账单时不能扣减资产' using errcode='22023';
  end if;

  if active_plan.version is distinct from p_plan_version then
    raise exception '计划已在其他设备更新，请重新打开' using errcode='PT409';
  end if;
  if account_key is not null then
    select * into account from public.ledger_items
      where user_id=u and kind='account' and key=account_key and not deleted and data->>'type'='ASSET';
    if not found then raise exception '所选资产已不存在，请重新选择' using errcode='PT404'; end if;
    if account.version is distinct from p_account_version then
      raise exception '资产已在其他设备更新，请重试' using errcode='PT409';
    end if;
    balance:=(account.data->>'amountCents')::bigint - amount;
    if balance<0 then raise exception '资产余额不足' using errcode='22023'; end if;
    changes:=changes||jsonb_build_array(jsonb_build_object('kind','account','key',account_key,
      'expectedVersion',account.version,'deleted',false,'data',jsonb_set(account.data,'{amountCents}',to_jsonb(balance))));
  end if;

  at_ms:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
  starts:=(active_plan.data->>'starts')::date;
  if period<date_trunc('month',starts)::date or
    (not (active_plan.data->>'repeat')::boolean and period<>date_trunc('month',starts)::date) then
    raise exception '此期已变更，请刷新后重试' using errcode='PT409';
  end if;
  due:=case when (active_plan.data->>'repeat')::boolean then
    period+least((active_plan.data->>'day')::integer-1,((period+interval '1 month')::date-period)-1)
    else starts end;
  if should_record then
    record_key:=gen_random_uuid()::text;
    bill:=jsonb_build_object('uid',record_key,'source','MANUAL','origin','payment-plan','text','','receivedAt',at_ms,
      'amount',amount,'direction','EXPENSE','merchant',active_plan.data->>'name',
      'category',case active_plan.data->>'kind' when 'rent' then '居住' when 'utilities' then '居住'
        when 'phone' then '通讯' when 'internet' then '通讯' else '其他' end,
      'occurredAt',at_ms,'transactionId',null,'reliable',true,'timeExplicit',true,'state','POSTED',
      'reason','','note','缴费计划 · '||to_char(due,'YYYY-MM-DD'),'identities','[]'::jsonb);
    entry:=jsonb_build_object('sequence',1,'at',at_ms,'kind','payment','amountCents',amount,'refundedCents',0,
      'rawText','','refundMode','cumulative','refundId',null,'refundAmountCents',null,'asset',null);
    changes:=changes||jsonb_build_array(jsonb_build_object('kind','record','key',record_key,'expectedVersion',0,
      'deleted',false,'data',jsonb_build_object('record',bill,'history',jsonb_build_array(entry),'duplicateUid',null,'icon',null)));
  end if;
  entry:=jsonb_build_object('due',to_char(due,'YYYY-MM-DD'),'name',active_plan.data->>'name',
    'amount',active_plan.data->'amount','kind',active_plan.data->>'kind','paidAt',at_ms,'paidAmount',amount,
    'recordUid',record_key,'accountUid',account_key,'accountName',account.data->>'name');
  changes:=changes||jsonb_build_array(jsonb_build_object('kind','payment_paid','key',receipt_key,
    'expectedVersion',0,'deleted',false,'data',entry));

  perform ledger_private.ledger_push_changes(p_request_id,changes,true);
  -- Journal the original intent, not derived balances, so an explicit resend can
  -- recover a lost response even after another device's successful write.
  update public.ledger_pushes set changes=intent,result='{"ok":true}'::jsonb where user_id=u and request_id=p_request_id;
  return '{"ok":true}'::jsonb;
end $$;

create or replace function public.ledger_admin_plans(
  p_actor uuid, p_user uuid, p_kind text, p_page integer, p_size integer
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare owner_name text; result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  if p_kind not in ('savings_goal','payment_plan') or p_page<1 or p_size not between 1 and 100 then
    raise exception '计划查询参数无效' using errcode='22023';
  end if;
  select split_part(u.email,'@',1) into owner_name from auth.users u where u.id=p_user and u.deleted_at is null;
  if not found then raise exception '账号不存在' using errcode='PT404'; end if;

  with matched as materialized (
    select i.key,i.data from public.ledger_items i
    where i.user_id=p_user and i.kind=p_kind and not i.deleted
  ), page as (
    select * from matched order by data->>'name',key
    limit p_size offset (p_page::bigint-1)*p_size
  ), entries as (
    select p_user as user_id,owner_name as username,p.key as uid,p_kind as kind,p.data->>'name' as name,
      (p.data->>'target')::bigint as target_cents,(p.data->>'amount')::bigint as amount_cents,
      (p.data->>'repeat')::boolean as repeats,p.data->>'starts' as starts,(p.data->>'day')::integer as day,
      case when p_kind='savings_goal' then (p.data->>'savedCents')::bigint end as saved_cents
    from page p
  )
  select jsonb_build_object(
    'items',coalesce((select jsonb_agg(to_jsonb(e) order by e.name,e.uid) from entries e),'[]'::jsonb),
    'total',(select count(*) from matched)
  ) into result;
  return result;
end $$;

create or replace function public.ledger_admin_plan_entries(
  p_actor uuid, p_user uuid, p_kind text, p_plan uuid, p_page integer, p_size integer
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  if p_kind not in ('savings_goal','payment_plan') or p_page<1 or p_size not between 1 and 100 then
    raise exception '计划查询参数无效' using errcode='22023';
  end if;
  if not exists(select 1 from public.ledger_items i join auth.users u on u.id=i.user_id
    where i.user_id=p_user and i.kind=p_kind and i.key=p_plan::text and not i.deleted and u.deleted_at is null) then
    raise exception '计划不存在' using errcode='PT404';
  end if;

  with matched as materialized (
    select i.key,(i.data->>'at')::bigint as occurred_at,abs((i.data->>'amount')::bigint) as amount_cents,
      (i.data->>'amount')::bigint<0 as withdrawal,i.data->>'accountName' as account_name,i.data->>'note' as note,
      null::text as period,null::text as due,null::text as record_uid
    from public.ledger_items i where p_kind='savings_goal' and i.user_id=p_user
      and i.kind='savings_movement' and not i.deleted and i.data->>'deletedAt' is null and i.data->>'goalUid'=p_plan::text
    union all
    select i.key,(i.data->>'paidAt')::bigint,(i.data->>'paidAmount')::bigint,
      null,i.data->>'accountName',null,split_part(i.key,':',2),i.data->>'due',b.key
    from public.ledger_items i
    left join public.ledger_items b on b.user_id=i.user_id and b.kind='record'
      and b.key=i.data->>'recordUid' and not b.deleted
    where p_kind='payment_plan' and i.user_id=p_user and i.kind='payment_paid'
      and not i.deleted and i.key like p_plan::text||':%'
  ), page as (
    select * from matched order by occurred_at desc,key desc
    limit p_size offset (p_page::bigint-1)*p_size
  )
  select jsonb_build_object(
    'items',coalesce((select jsonb_agg(to_jsonb(p) order by p.occurred_at desc,p.key desc) from page p),'[]'::jsonb),
    'total',(select count(*) from matched)
  ) into result;
  return result;
end $$;

notify pgrst,'reload schema';
commit;
