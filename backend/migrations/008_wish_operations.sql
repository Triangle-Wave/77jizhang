begin;

create function ledger_private.wish_change(k text, key text, ver bigint, d jsonb) returns jsonb
language sql immutable set search_path='' as $$
  select jsonb_build_object('kind',k,'key',key,'expectedVersion',ver,'deleted',false,'data',d);
$$;

create function ledger_private.wish_record_data(w uuid, a bigint, t text, ms bigint,
  account uuid, label text, note text, related uuid default null) returns jsonb
language sql immutable set search_path='' as $$
  select jsonb_build_object('goalUid',w,'amount',a,'recordType',t,'at',ms,'updatedAt',ms,'deletedAt',null,
    'accountUid',account,'accountName',label,'note',note,'relatedWishUid',related);
$$;

-- Aggregate the effective row set including this transaction's prospective entries.
create function ledger_private.wish_sum_after(u uuid,w uuid,p_changes jsonb) returns bigint
language plpgsql stable set search_path='' as $$
declare saved numeric; negative boolean;
begin
  with changed as (
    select e->>'key' as key,e->'data' as data from jsonb_array_elements(p_changes) e
    where e->>'kind'='savings_movement'
  ), effective as (
    select deposit_account_id,amount_cents from public.wish_records r where r.user_id=u and r.wish_id=w and r.deleted_at is null
      and not exists(select 1 from changed c where c.key=r.id::text)
    union all
    select (data->>'accountUid')::uuid,(data->>'amount')::bigint from changed where data->>'goalUid'=w::text and data->>'deletedAt' is null
  ), buckets as (select sum(amount_cents) as amount from effective group by deposit_account_id)
  select coalesce(sum(amount),0),coalesce(bool_or(amount<0),false) into saved,negative from buckets;
  if negative then raise exception '不能使对应账户的专款小于零' using errcode='22023'; end if;
  if saved>9007199254740991 then raise exception '累计储蓄金额过大' using errcode='22023'; end if;
  return saved;
end $$;

create function public.ledger_wish_action(p_request_id uuid,p_wish_id uuid,p_action text,p_payload jsonb,
  p_expected_version bigint default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); w public.wishes; target public.wishes; target_id uuid; src public.ledger_items;
  dst public.ledger_items; movement public.ledger_items; replay public.ledger_pushes; b record;
  request jsonb:=jsonb_build_object('wishId',p_wish_id,'action',p_action,'payload',p_payload);
  changes jsonb:='[]'; extra jsonb:='{}'; d jsonb; a bigint; ms bigint; account uuid; label text; rt text;
  record_id uuid; bill_uid uuid; category text; bill_date date; zone text; remark text; photo text; bill jsonb; capture jsonb;
begin
  if not public.ledger_user_enabled() then raise exception '账号已停用或登录已失效' using errcode='42501'; end if;
  if p_request_id is null or p_wish_id is null or jsonb_typeof(p_payload) is distinct from 'object'
    or pg_column_size(p_payload)>8192 or coalesce(p_action,'') not in ('deposit','withdraw','edit_record','delete_record','pin','fulfill','terminate') then
    raise exception '心愿提交参数无效' using errcode='22023';
  end if;
  insert into public.ledger_sync_state(user_id) values(u) on conflict do nothing;
  perform 1 from public.ledger_sync_state where user_id=u for update;
  select * into replay from public.ledger_pushes where user_id=u and request_id=p_request_id;
  if found then
    if replay.changes<>request then raise exception '此表单已提交，请重新打开' using errcode='PT409'; end if;
    return replay.result;
  end if;
  if p_action='terminate' then
    if coalesce(p_payload->>'dispose_mode','') not in ('TRANSFER_TO_WISH','RELEASE_ONLY') then
      raise exception '请选择有效的终止方式' using errcode='22023';
    end if;
    if p_payload->>'dispose_mode'='TRANSFER_TO_WISH' then
      target_id:=(p_payload->>'target_wish_id')::uuid;
      if target_id is null or target_id=p_wish_id then raise exception '请选择另一个进行中的心愿' using errcode='22023'; end if;
    end if;
  end if;

  perform 1 from public.wishes where user_id=u and (id=p_wish_id or id=target_id) order by id for update;
  select * into w from public.wishes where user_id=u and id=p_wish_id;
  if not found then raise exception '心愿不存在' using errcode='PT404'; end if;
  if w.status<>'ACTIVE' then raise exception '心愿已归档' using errcode='PT409'; end if;
  select * into src from public.ledger_items where user_id=u and kind='savings_goal' and key=p_wish_id::text;
  if p_expected_version is not null and src.version<>p_expected_version then
    raise exception '心愿已在其他设备更新，请重新打开' using errcode='PT409';
  end if;
  ms:=greatest(w.updated_at,floor(extract(epoch from clock_timestamp())*1000)::bigint);
  if target_id is not null then
    select * into target from public.wishes where user_id=u and id=target_id;
    if not found then raise exception '目标心愿不存在' using errcode='PT404'; end if;
    if target.status<>'ACTIVE' then raise exception '目标心愿已归档' using errcode='PT409'; end if;
    if w.saved_cents=0 then raise exception '没有可结转的金额' using errcode='22023'; end if;
    select * into dst from public.ledger_items where user_id=u and kind='savings_goal' and key=target_id::text;
    ms:=greatest(ms,target.updated_at);
  end if;
  if (p_action in ('deposit','withdraw','edit_record')) and p_payload ? 'deposit_account_id' then
    account:=(p_payload->>'deposit_account_id')::uuid;
    if account is not null then
      select data->>'name' into label from public.ledger_items
      where user_id=u and kind='account' and not deleted and key=account::text and data->>'type'='ASSET';
      if not found then raise exception '所选资产不存在' using errcode='PT404'; end if;
    end if;
  end if;

  case p_action
  when 'deposit','withdraw' then
    a:=ledger_private.plan_integer(p_payload,'amount_cents',1,99999999999);
    if p_action='deposit' and (p_payload->>'fill')::boolean is true and a<>w.target_cents-w.saved_cents then
      raise exception '补齐金额已变化，请重新选择' using errcode='PT409';
    end if;
    rt:=case p_action when 'deposit' then 'DEPOSIT' else 'WITHDRAW' end;
    if rt='WITHDRAW' then a:=-a; end if;
    d:=ledger_private.wish_record_data(w.id,a,rt,ms,account,label,coalesce(p_payload->>'note',''));
    changes:=changes||jsonb_build_array(ledger_private.wish_change('savings_movement',p_request_id::text,0,d));
  when 'edit_record','delete_record' then
    record_id:=(p_payload->>'record_id')::uuid;
    select * into movement from public.ledger_items where user_id=u and kind='savings_movement' and not deleted
      and key=record_id::text and data->>'goalUid'=w.id::text and data->>'deletedAt' is null;
    if not found then raise exception '流水不存在' using errcode='PT404'; end if;
    if movement.data->>'recordType' not in ('DEPOSIT','WITHDRAW') then
      raise exception '结转流水不可修改或删除' using errcode='PT409';
    end if;
    d:=movement.data||jsonb_build_object('updatedAt',ms);
    if p_action='delete_record' then
      d:=d||jsonb_build_object('deletedAt',ms);
    else
      if not(p_payload ?| array['amount_cents','deposit_account_id']) then raise exception '没有需要修改的字段' using errcode='22023'; end if;
      if p_payload ? 'amount_cents' then
        a:=ledger_private.plan_integer(p_payload,'amount_cents',1,99999999999);
        if d->>'recordType'='WITHDRAW' then a:=-a; end if;
        d:=d||jsonb_build_object('amount',a);
      end if;
      if p_payload ? 'deposit_account_id' then d:=d||jsonb_build_object('accountUid',account,'accountName',label); end if;
    end if;
    changes:=changes||jsonb_build_array(ledger_private.wish_change('savings_movement',movement.key,movement.version,d));
  when 'pin' then
    if jsonb_typeof(p_payload->'is_pinned') is distinct from 'boolean' then raise exception '置顶字段无效' using errcode='22023'; end if;
    extra:=jsonb_build_object('isPinned',p_payload->'is_pinned');
  when 'fulfill' then
    a:=ledger_private.plan_integer(p_payload,'actual_spend_cents',1,99999999999);
    photo:=p_payload->>'memorial_photo_key';
    if photo is not null and (photo!~'^[0-9a-f]{64}\.jpg$' or not exists(
      select 1 from storage.objects where bucket_id='wish-photos' and name=u::text||'/'||photo
    )) then raise exception '留念照尚未上传' using errcode='22023'; end if;
    if jsonb_typeof(p_payload->'sync_to_ledger') is distinct from 'boolean' then
      raise exception '请选择是否同步记账' using errcode='22023';
    end if;
    if (p_payload->>'sync_to_ledger')::boolean then
      d:=p_payload->'ledger_payload';
      category:=d->>'category_id';
      if category is null or left(category,8)<>'EXPENSE:' or (substring(category from 9) not in
        ('餐饮','交通','购物','娱乐','居住','医疗','教育','服饰','日用','通讯','人情','其他') and not exists(
          select 1 from public.ledger_items i where i.user_id=u and i.kind='category' and i.key=category and not i.deleted
        )) then raise exception '请选择有效的支出分类' using errcode='22023'; end if;
      bill_date:=ledger_private.plan_date(d->>'bill_date');
      zone:=coalesce(d->>'timezone','Asia/Shanghai');
      if not exists(select 1 from pg_catalog.pg_timezone_names where name=zone) then raise exception '账单时区无效' using errcode='22023'; end if;
      remark:=coalesce(d->>'remark','');
      if length(remark)>500 then raise exception '备注不能超过 500 字' using errcode='22023'; end if;
      bill_uid:=gen_random_uuid();
      bill:=jsonb_build_object('uid',bill_uid,'source','MANUAL','origin','wish-fulfill','text','','receivedAt',ms,
        'amount',a,'direction','EXPENSE','merchant',w.name,'category',substring(category from 9),
        'occurredAt',(extract(epoch from (bill_date::timestamp at time zone zone))*1000)::bigint,'transactionId',null,
        'reliable',true,'timeExplicit',true,'state','POSTED','reason','','note',remark,'identities','[]'::jsonb,
        'sourceType','WISH_FULFILL','sourceRefId',w.id,'idempotencyKey',p_request_id);
      capture:=jsonb_build_object('sequence',1,'at',ms,'kind','payment','amountCents',a,'refundedCents',0,
        'rawText','','refundMode','cumulative','refundId',null,'refundAmountCents',null,'asset',null);
      changes:=changes||jsonb_build_array(ledger_private.wish_change('record',bill_uid::text,0,jsonb_build_object(
        'record',bill,'history',jsonb_build_array(capture),'duplicateUid',null,'icon',null)));
    end if;
    extra:=jsonb_build_object('status','FULFILLED','fulfilledAt',ms,'actualSpendCents',a,
      'memorialPhotoKey',photo,'fulfillmentBillUid',bill_uid);
  when 'terminate' then
    if target_id is not null then
      for b in select deposit_account_id,max(account_name) as label,sum(amount_cents)::bigint as saved
        from public.wish_records where user_id=u and wish_id=w.id and deleted_at is null
        group by deposit_account_id having sum(amount_cents)>0 order by deposit_account_id
      loop
        d:=ledger_private.wish_record_data(w.id,-b.saved,'TRANSFER_OUT',ms,b.deposit_account_id,b.label,'',target_id);
        changes:=changes||jsonb_build_array(ledger_private.wish_change('savings_movement',gen_random_uuid()::text,0,d));
        d:=ledger_private.wish_record_data(target_id,b.saved,'TRANSFER_IN',ms,b.deposit_account_id,b.label,'',w.id);
        changes:=changes||jsonb_build_array(ledger_private.wish_change('savings_movement',gen_random_uuid()::text,0,d));
      end loop;
      d:=dst.data||jsonb_build_object('savedCents',ledger_private.wish_sum_after(u,target_id,changes),'updatedAt',ms);
      changes:=changes||jsonb_build_array(ledger_private.wish_change('savings_goal',dst.key,dst.version,d));
    end if;
    extra:=jsonb_build_object('status','TERMINATED','terminatedAt',ms,'terminatedSavedCents',w.saved_cents,'transferToWishUid',target_id);
  end case;

  d:=src.data||jsonb_build_object('savedCents',ledger_private.wish_sum_after(u,w.id,changes),'updatedAt',ms)||extra;
  changes:=changes||jsonb_build_array(ledger_private.wish_change('savings_goal',src.key,src.version,d));
  perform ledger_private.ledger_push_changes(p_request_id,changes,true);
  d:=jsonb_build_object('ok',true,'wish_id',w.id,'status',d->>'status','bill_id',bill_uid);
  update public.ledger_pushes set changes=request,result=d where user_id=u and request_id=p_request_id;
  return d;
end $$;

create function public.ledger_plans_overview(p_month text,p_today date default (now() at time zone 'Asia/Shanghai')::date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); month_start date:=ledger_private.plan_date(p_month||'-01');
  month_end date:=(month_start+interval '1 month')::date; result jsonb;
begin
  if not public.ledger_user_enabled() then raise exception '账号已停用或登录已失效' using errcode='42501'; end if;
  with active as (
    select w.*,to_jsonb(w)-'user_id'||jsonb_build_object('ready_to_fulfill',w.saved_cents>=w.target_cents) as row
    from public.wishes w where w.user_id=u and w.status='ACTIVE'
  ), paid as (
    select split_part(i.key,':',1) as id,i.data->>'name' as name,(i.data->>'due')::date as due,
      (i.data->>'amount')::bigint as amount_cents,(i.data->>'paidAmount')::bigint as paid_cents,'PAID'::text as status
    from public.ledger_items i where i.user_id=u and i.kind='payment_paid' and not i.deleted and split_part(i.key,':',2)=p_month
  ), unpaid as (
    select i.key as id,i.data->>'name' as name,
      case when (i.data->>'repeat')::boolean then month_start+least((i.data->>'day')::integer-1,month_end-month_start-1)
        else (i.data->>'starts')::date end as due,(i.data->>'amount')::bigint as amount_cents
    from public.ledger_items i where i.user_id=u and i.kind='payment_plan' and not i.deleted and i.data->>'deletedAt' is null
      and (i.data->>'starts')::date<month_end and ((i.data->>'repeat')::boolean or (i.data->>'starts')::date>=month_start)
      and not exists(select 1 from paid p where p.id=i.key)
  ), entries as (
    select * from paid union all
    select u.*,null::bigint,case when u.due<p_today then 'OVERDUE' when u.due<=p_today+3 then 'DUE_SOON' else 'PENDING' end from unpaid u
  )
  select jsonb_build_object('month',p_month,'wishes',jsonb_build_object(
    'items',coalesce((select jsonb_agg(a.row order by a.is_pinned desc,a.sort_order,a.created_at desc,a.id) from active a),'[]'),
    'total_active_saved_cents',coalesce((select sum(saved_cents) from active),0),
    'archived_count',(select count(*) from public.wishes where user_id=u and status<>'ACTIVE')),
    'payment_plans',jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(e) order by e.status='PAID',e.due,e.id) from entries e),'[]'),
      'pending_cents',coalesce((select sum(amount_cents) from unpaid),0),'paid_cents',coalesce((select sum(paid_cents) from paid),0),
      'due_soon_cents',coalesce((select sum(amount_cents) from entries where status='DUE_SOON'),0))) into result;
  return result;
end $$;

create function public.ledger_wishes_archive(p_filter text default 'ALL',p_before bigint default null,
  p_before_id uuid default null,p_zone text default 'Asia/Shanghai') returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); result jsonb;
begin
  if not public.ledger_user_enabled() then raise exception '账号已停用或登录已失效' using errcode='42501'; end if;
  if p_filter is null or p_filter not in ('ALL','FULFILLED','TERMINATED') or (p_before is null)<>(p_before_id is null)
    or not exists(select 1 from pg_catalog.pg_timezone_names where name=p_zone) then
    raise exception '历史心愿查询参数无效' using errcode='22023';
  end if;
  with archived as (
    select w.*,coalesce(w.fulfilled_at,w.terminated_at) as archived_at,
      case when w.created_at=0 then 1 else greatest(1,
        (to_timestamp(coalesce(w.fulfilled_at,w.terminated_at)::numeric/1000) at time zone p_zone)::date-
        (to_timestamp(w.created_at::numeric/1000) at time zone p_zone)::date) end as duration_days
    from public.wishes w where user_id=u and status<>'ACTIVE'
  ), selected as (
    select a.* from archived a where (p_filter='ALL' or a.status=p_filter)
      and (p_before is null or (a.archived_at,a.id)<(p_before,p_before_id))
    order by a.archived_at desc,a.id desc limit 21
  ), page as (
    select s.*,t.name as transfer_target_wish_name,
      (select count(*) from public.wish_records r where r.user_id=u and r.wish_id=s.id
        and r.deleted_at is null and r.record_type='DEPOSIT') as checkin_count
    from (select * from selected order by archived_at desc,id desc limit 20) s
    left join public.wishes t on t.user_id=u and t.id=s.transfer_to_wish_id
  )
  select jsonb_build_object(
    'total_spend_cents',coalesce((select sum(coalesce(actual_spend_cents,saved_cents)) from archived where status='FULFILLED'),0),
    'fulfilled_count',(select count(*) from archived where status='FULFILLED'),
    'terminated_count',(select count(*) from archived where status='TERMINATED'),
    'average_duration_days',coalesce((select avg(duration_days) from archived where status='FULFILLED'),0),
    'items',coalesce((select jsonb_agg(to_jsonb(p)-'user_id' order by archived_at desc,id desc) from page p),'[]'),
    'has_more',(select count(*) from selected)>20) into result;
  return result;
end $$;

create function public.ledger_assets_overview() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); result jsonb;
begin
  if not public.ledger_user_enabled() then raise exception '账号已停用或登录已失效' using errcode='42501'; end if;
  with earmarks as (
    select r.deposit_account_id,sum(r.amount_cents) as earmarked_cents
    from public.wish_records r join public.wishes w on w.user_id=r.user_id and w.id=r.wish_id
    where r.user_id=u and w.status='ACTIVE' and r.deleted_at is null and r.deposit_account_id is not null
    group by r.deposit_account_id
  ), accounts as (
    select i.key as id,i.data->>'name' as name,i.data->>'type' as type,i.data->>'kind' as kind,
      (i.data->>'amountCents')::bigint as balance_cents,coalesce(e.earmarked_cents,0) as earmarked_cents
    from public.ledger_items i left join earmarks e on e.deposit_account_id=i.key::uuid and i.data->>'type'='ASSET'
    where i.user_id=u and i.kind='account' and not i.deleted
  ), cards as (
    select a.*,a.balance_cents-a.earmarked_cents as disposable_cents,(a.balance_cents<a.earmarked_cents) as is_earmark_exceeded
      from accounts a
  ), totals as (
    select coalesce(sum(case type when 'ASSET' then balance_cents else -balance_cents end),0) as net_worth_cents,
      coalesce(sum(earmarked_cents),0) as total_earmarked_cents from cards
  )
  select to_jsonb(t)||jsonb_build_object('disposable_net_worth_cents',net_worth_cents-total_earmarked_cents,
    'accounts',coalesce((select jsonb_agg(to_jsonb(c) order by type,name,id) from cards c),'[]')) into result from totals t;
  return result;
end $$;

revoke all on function ledger_private.wish_change(text,text,bigint,jsonb),
  ledger_private.wish_record_data(uuid,bigint,text,bigint,uuid,text,text,uuid),
  ledger_private.wish_sum_after(uuid,uuid,jsonb) from public,anon,authenticated;
revoke all on function public.ledger_wish_action(uuid,uuid,text,jsonb,bigint),
  public.ledger_plans_overview(text,date),public.ledger_wishes_archive(text,bigint,uuid,text),public.ledger_assets_overview()
  from public,anon;
grant execute on function public.ledger_wish_action(uuid,uuid,text,jsonb,bigint),
  public.ledger_plans_overview(text,date),public.ledger_wishes_archive(text,bigint,uuid,text),public.ledger_assets_overview()
  to authenticated;
notify pgrst,'reload schema';
commit;
