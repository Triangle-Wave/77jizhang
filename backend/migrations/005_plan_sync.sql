begin;

alter table public.ledger_items drop constraint ledger_items_kind_check,
  add constraint ledger_items_kind_check check
    (kind in ('record','account','category','savings_goal','savings_movement','payment_plan','payment_paid'));

create index ledger_savings_movements_by_goal on public.ledger_items (user_id,(data->>'goalUid'))
  where kind='savings_movement' and not deleted;

create function ledger_private.plan_integer(d jsonb,field text,minimum bigint,maximum bigint) returns bigint
language plpgsql immutable set search_path='' as $$
declare n bigint;
begin
  if jsonb_typeof(d->field) is distinct from 'number' or (d->>field)!~'^[0-9]+$' then
    raise exception '计划数值字段无效：%',field using errcode='22023';
  end if;
  n:=(d->>field)::bigint;
  if n not between minimum and maximum then
    raise exception '计划数值超出范围：%',field using errcode='22023';
  end if;
  return n;
end $$;

create function ledger_private.plan_date(v text) returns date
language plpgsql immutable set search_path='' as $$
begin
  if v is null or v!~'^(20[0-9]{2}|2100)-[0-9]{2}-[0-9]{2}$' then
    raise exception '计划日期无效' using errcode='22023';
  end if;
  return v::date;
end $$;

create function ledger_private.validate_plan_item(k text, item_key text, d jsonb) returns void
language plpgsql immutable set search_path='' as $$
declare
  uuid_pattern constant text:='^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
  fields text[];
begin
  fields:=case k
    when 'savings_goal' then array['name','target','icon','mode','installmentDay','installmentAmount','targetDate','remind']
    when 'savings_movement' then array['goalUid','amount','at','note','accountUid','accountName','withdrawal']
    when 'payment_plan' then array['name','amount','kind','repeat','starts','day','remindDays','remindAt','autoRecord','accountUid']
    when 'payment_paid' then array['due','name','amount','kind','paidAt','paidAmount','recordUid','accountUid','accountName']
  end;
  if jsonb_typeof(d) is distinct from 'object' or not(d ?& fields) or d-fields<>'{}'::jsonb
    or (case k when 'payment_paid' then split_part(item_key,':',1) else item_key end)!~uuid_pattern
    or (d->>'accountUid' is not null and (d->>'accountUid')!~uuid_pattern)
    or (d->>'accountName' is not null and (jsonb_typeof(d->'accountName')<>'string' or length(d->>'accountName') not between 1 and 40))
    or (k<>'savings_movement' and (jsonb_typeof(d->'name') is distinct from 'string'
        or length(btrim(d->>'name')) not between 1 and 40)) then
    raise exception '计划字段无效' using errcode='22023';
  end if;
  if k='savings_goal' then
    perform ledger_private.plan_integer(d,'target',1,99999999999);
    if jsonb_typeof(d->'remind') is distinct from 'boolean'
      or coalesce(d->>'icon','') not in ('pig','travel','camera','gift','laptop')
      or coalesce(d->>'mode','') not in ('FREE','FIXED')
      or ((d->>'remind')::boolean and d->>'targetDate' is null) then
      raise exception '心愿设置无效' using errcode='22023';
    end if;
    if d->>'targetDate' is not null then perform ledger_private.plan_date(d->>'targetDate'); end if;
    if d->>'mode'='FIXED' then
      perform ledger_private.plan_integer(d,'installmentDay',1,31);
      perform ledger_private.plan_integer(d,'installmentAmount',1,99999999999);
    elsif d->>'installmentDay' is not null or d->>'installmentAmount' is not null then
      raise exception '自由存不需要固定存入金额或日期' using errcode='22023';
    end if;
  else
    perform ledger_private.plan_integer(d,'amount',1,99999999999);
    if k='savings_movement' then
      perform ledger_private.plan_integer(d,'at',1,4102444800000);
      if coalesce(d->>'goalUid','')!~uuid_pattern or jsonb_typeof(d->'withdrawal') is distinct from 'boolean'
        or jsonb_typeof(d->'note') is distinct from 'string' or length(d->>'note')>120
        or ((d->>'accountUid' is null)<>(d->>'accountName' is null)) then
        raise exception '存取明细无效' using errcode='22023';
      end if;
      return;
    end if;
    if coalesce(d->>'kind','') not in ('other','rent','utilities','phone','internet') then
      raise exception '缴费分类无效' using errcode='22023';
    end if;
    if k='payment_plan' then
      perform ledger_private.plan_date(d->>'starts');
      perform ledger_private.plan_integer(d,'day',1,31);
      if d->>'remindDays' is not null then perform ledger_private.plan_integer(d,'remindDays',0,30); end if;
      if jsonb_typeof(d->'repeat') is distinct from 'boolean' or jsonb_typeof(d->'autoRecord') is distinct from 'boolean'
        or coalesce(d->>'remindAt','')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or (not (d->>'autoRecord')::boolean and d->>'accountUid' is not null) then
        raise exception '缴费计划设置无效' using errcode='22023';
      end if;
    else
      perform ledger_private.plan_date(d->>'due');
      perform ledger_private.plan_integer(d,'paidAt',1,4102444800000);
      perform ledger_private.plan_integer(d,'paidAmount',1,99999999999);
      if item_key<>split_part(item_key,':',1)||':'||left(d->>'due',7)
        or (d->>'recordUid' is not null and (d->>'recordUid')!~uuid_pattern)
        or (d->>'accountUid' is not null and (d->>'accountName' is null or d->>'recordUid' is null)) then
        raise exception '缴费结果无效' using errcode='22023';
      end if;
    end if;
  end if;
end $$;

create function ledger_private.ledger_push_changes(p_request_id uuid,p_changes jsonb,p_plan_action boolean) returns jsonb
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
    if k in ('savings_movement','payment_paid') and actual is not null then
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
        perform ledger_private.validate_plan_item(k,item_key,d);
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

-- The existing public RPC continues to enforce enablement and keeps its signature.
create or replace function ledger_private.ledger_push(p_request_id uuid,p_changes jsonb) returns jsonb
language sql security definer set search_path='' as $$
  select ledger_private.ledger_push_changes(p_request_id,p_changes,false);
$$;

create function public.ledger_plan_action(p_request_id uuid,p_intent jsonb,p_plan_version bigint,p_account_version bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  u uuid:=auth.uid(); action text:=p_intent->>'action'; plan_key text:=p_intent->>'planUid';
  account_key text:=p_intent->>'accountUid'; active_plan public.ledger_items; account public.ledger_items;
  replay public.ledger_pushes; period date; starts date; due date; receipt_key text; record_key text;
  paid boolean:=action='paid'; withdrawing boolean:=action='withdraw'; should_record boolean;
  amount bigint; balance bigint; saved numeric; at_ms bigint;
  changes jsonb:='[]'; entry jsonb; bill jsonb; intent jsonb:=jsonb_build_object('planAction',p_intent);
begin
  if not public.ledger_user_enabled() then raise exception '账号已停用或登录已失效' using errcode='42501'; end if;
  if p_request_id is null or jsonb_typeof(p_intent) is distinct from 'object'
    or pg_column_size(p_intent)>4096 or action is null or action not in ('deposit','withdraw','paid')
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
    kind=case when paid then 'payment_plan' else 'savings_goal' end and key=plan_key and not deleted;
  if not found then raise exception '对应的计划不存在' using errcode='PT404'; end if;

  if paid then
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
    balance:=(account.data->>'amountCents')::bigint + case when withdrawing then amount else -amount end;
    if balance<0 then raise exception '资产余额不足' using errcode='22023'; end if;
    if balance>99999999999 then raise exception '转入后资产余额过大' using errcode='22023'; end if;
    changes:=changes||jsonb_build_array(jsonb_build_object('kind','account','key',account_key,
      'expectedVersion',account.version,'deleted',false,'data',jsonb_set(account.data,'{amountCents}',to_jsonb(balance))));
  end if;

  at_ms:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
  if paid then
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
  else
    if jsonb_typeof(p_intent->'fill') is distinct from 'boolean' or jsonb_typeof(p_intent->'note') is distinct from 'string'
      or length(p_intent->>'note')>120 then
      raise exception '存取字段无效' using errcode='22023';
    end if;
    select coalesce(sum((data->>'amount')::bigint * case when (data->>'withdrawal')::boolean then -1 else 1 end),0)
      into saved from public.ledger_items where user_id=u and kind='savings_movement' and not deleted and data->>'goalUid'=plan_key;
    if withdrawing and amount>saved then raise exception '转出金额不能超过已存金额' using errcode='22023'; end if;
    if not withdrawing then
      if saved+amount>99999999999 then raise exception '累计储蓄金额过大' using errcode='22023'; end if;
      if (p_intent->>'fill')::boolean and amount<>(active_plan.data->>'target')::bigint-saved then
        raise exception '补齐金额已变化，请重新选择' using errcode='PT409';
      end if;
    end if;
    entry:=jsonb_build_object('goalUid',plan_key,'amount',amount,'at',at_ms,'note',p_intent->>'note',
      'withdrawal',withdrawing,'accountUid',account_key,'accountName',account.data->>'name');
    changes:=changes||jsonb_build_array(jsonb_build_object('kind','savings_movement','key',p_request_id::text,
      'expectedVersion',0,'deleted',false,'data',entry));
  end if;

  perform ledger_private.ledger_push_changes(p_request_id,changes,true);
  -- Journal the original intent, not derived balances, so an explicit resend can
  -- recover a lost response even after another device's successful write.
  update public.ledger_pushes set changes=intent,result='{"ok":true}'::jsonb where user_id=u and request_id=p_request_id;
  return '{"ok":true}'::jsonb;
end $$;

revoke all on function ledger_private.plan_integer(jsonb,text,bigint,bigint),ledger_private.plan_date(text),
  ledger_private.validate_plan_item(text,text,jsonb),ledger_private.ledger_push_changes(uuid,jsonb,boolean)
  from public,anon,authenticated;
revoke all on function public.ledger_plan_action(uuid,jsonb,bigint,bigint) from public,anon;
grant execute on function public.ledger_plan_action(uuid,jsonb,bigint,bigint) to authenticated;

notify pgrst,'reload schema';
commit;
