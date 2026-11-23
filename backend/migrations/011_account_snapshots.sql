begin;

alter table public.ledger_items drop constraint ledger_items_kind_check,
  add constraint ledger_items_kind_check check
    (kind in ('record','account','category','savings_goal','savings_movement','payment_plan','payment_paid','account_snapshot'));

create index if not exists ledger_account_snapshots_by_account on public.ledger_items (user_id,(data->>'accountUid'))
  where kind='account_snapshot' and not deleted;

create or replace function ledger_private.validate_account_snapshot(item_key text,d jsonb) returns void
language plpgsql immutable set search_path='' as $$
declare
  uuid_pattern constant text:='^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
  fields constant text[]:=array[
    'uid','accountUid','accountName','accountKind','accountType',
    'previousCents','amountCents','description','eventType','batchUid','recordedAt'
  ];
  field text;
  ev text;
begin
  if jsonb_typeof(d) is distinct from 'object' or not(d ?& fields) or d-fields<>'{}'::jsonb then
    raise exception '资产快照字段无效' using errcode='22023';
  end if;
  foreach field in array array['uid','accountUid','accountName','accountKind','accountType','description','eventType'] loop
    if jsonb_typeof(d->field) is distinct from 'string' then
      raise exception '资产快照文本字段无效' using errcode='22023';
    end if;
  end loop;
  ev:=d->>'eventType';
  if d->>'uid'<>item_key or (d->>'uid')!~uuid_pattern or (d->>'accountUid')!~uuid_pattern
    or length(btrim(d->>'accountName')) not between 1 and 40 or d->>'accountName'<>btrim(d->>'accountName')
    or length(d->>'description')>80
    or not ledger_private.valid_account_kind(d->>'accountKind')
    or d->>'accountType' not in ('ASSET','LIABILITY')
    or ev not in ('CREATED','UPDATED','CHECKUP','IMPORTED','DELETED')
    or (d->'batchUid'<>'null'::jsonb and (jsonb_typeof(d->'batchUid')<>'string' or (d->>'batchUid')!~uuid_pattern))
    or jsonb_typeof(d->'amountCents') is distinct from 'number' or (d->>'amountCents')!~'^[0-9]+$'
    or (d->>'amountCents')::bigint not between 0 and 99999999999
    or (ev='DELETED' and (d->>'amountCents')::bigint<>0)
    or jsonb_typeof(d->'recordedAt') is distinct from 'number' or (d->>'recordedAt')!~'^[0-9]+$'
    or (d->>'recordedAt')::bigint not between 1 and 4102444800000 then
    raise exception '资产快照内容无效' using errcode='22023';
  end if;
  if ev='CREATED' then
    if d->'previousCents'<>'null'::jsonb then
      raise exception '新建资产快照原余额须为空' using errcode='22023';
    end if;
  elsif ev='IMPORTED' then
    if d->'previousCents'<>'null'::jsonb and (
      jsonb_typeof(d->'previousCents') is distinct from 'number'
      or (d->>'previousCents')!~'^[0-9]+$'
      or (d->>'previousCents')::bigint not between 0 and 99999999999
    ) then
      raise exception '导入资产快照原余额无效' using errcode='22023';
    end if;
  else
    if jsonb_typeof(d->'previousCents') is distinct from 'number'
      or (d->>'previousCents')!~'^[0-9]+$'
      or (d->>'previousCents')::bigint not between 0 and 99999999999 then
      raise exception '资产快照原余额无效' using errcode='22023';
    end if;
  end if;
end $$;

revoke all on function ledger_private.validate_account_snapshot(text,jsonb) from public,anon,authenticated;

create or replace function ledger_private.ledger_push_changes(p_request_id uuid,p_changes jsonb,p_plan_action boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); c jsonb; d jsonb; k text; item_key text; actual bigint; existing_data jsonb; rev bigint; field text;
  result jsonb:='[]'; replay public.ledger_pushes; identity jsonb; hash text; owner_kind text; owner_key text;
  new_plans jsonb:='{}';
begin
  if u is null then raise exception '请先登录' using errcode='28000'; end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or p_request_id is null or jsonb_array_length(p_changes)<1 or pg_column_size(p_changes)>16777216
    or (jsonb_array_length(p_changes)>200 and not exists(
      select 1 from jsonb_array_elements(p_changes) e where e->>'kind' in ('savings_movement','payment_paid','account_snapshot'))) then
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
    if k is null or k not in ('record','account','category','savings_goal','savings_movement','payment_plan','payment_paid','account_snapshot') or item_key is null or length(item_key) not between 1 and 80
      or not (c ?& array['expectedVersion','deleted','data']) or jsonb_typeof(c->'deleted')<>'boolean'
      or jsonb_typeof(c->'expectedVersion') is distinct from 'number' or (c->>'expectedVersion')!~'^[0-9]+$' then
      raise exception '同步字段无效' using errcode='22023';
    end if;
    select version,data into actual,existing_data from public.ledger_items where user_id=u and kind=k and key=item_key;
    if k in ('savings_goal','savings_movement','payment_plan','payment_paid','account_snapshot') and (c->>'deleted')::boolean then
      raise exception '不能删除计划或已确认明细' using errcode='22023';
    end if;
    if k='account_snapshot' then
      perform ledger_private.validate_account_snapshot(item_key,d);
      if actual is not null then
        if existing_data=d then
          result:=result||jsonb_build_array(jsonb_build_object('kind',k,'key',item_key,'version',actual));
          continue;
        end if;
        raise exception '资产快照不可修改' using errcode='PT409';
      end if;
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
          or d->>'type' not in ('ASSET','LIABILITY') or not ledger_private.valid_account_kind(d->>'kind')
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
      elsif k='account_snapshot' then
        null;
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

create or replace function public.ledger_backup_merge(p_items jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); batch jsonb; imported integer:=0; ms bigint:=(extract(epoch from clock_timestamp())*1000)::bigint;
begin
  if not public.ledger_user_enabled() then raise exception '账号已停用或登录已失效' using errcode='42501'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or pg_column_size(p_items)>134217728
    or exists(select 1 from jsonb_array_elements(p_items) e group by e->>'kind',e->>'key' having count(*)>1) then
    raise exception '备份内容无效或重复' using errcode='22023';
  end if;
  insert into public.ledger_sync_state(user_id) values(u) on conflict do nothing;
  perform 1 from public.ledger_sync_state where user_id=u for update;
  for batch in
    with incoming as (
      select e->>'kind' as kind,e->>'key' as key,e->'data' as data from jsonb_array_elements(p_items) e
    ), new_rows as (
      select kind,key,data from incoming e
      where not exists(select 1 from public.ledger_items i where i.user_id=u and i.kind=e.kind and i.key=e.key)
        and not exists(select 1 from public.ledger_items i where i.user_id=u and
          ((e.kind='savings_movement' and i.kind='savings_goal' and i.key=e.data->>'goalUid') or
           (e.kind='payment_paid' and i.kind='payment_plan' and i.key=split_part(e.key,':',1))))
    ), baseline_snapshots as (
      select 'account_snapshot'::text as kind,s.uid as key,
        jsonb_build_object(
          'uid',s.uid,'accountUid',a.key,'accountName',a.data->>'name',
          'accountKind',a.data->>'kind','accountType',a.data->>'type',
          'previousCents',null,'amountCents',a.data->'amountCents',
          'description',a.data->>'description','eventType','CREATED',
          'batchUid',null,'recordedAt',ms
        ) as data
      from new_rows a
      cross join lateral (select gen_random_uuid()::text as uid) s
      where a.kind='account'
        and not exists(select 1 from incoming x where x.kind='account_snapshot' and x.data->>'accountUid'=a.key)
        and not exists(select 1 from public.ledger_items i where i.user_id=u and i.kind='account_snapshot' and not i.deleted and i.data->>'accountUid'=a.key)
    ), combined as (
      select * from new_rows
      union all
      select * from baseline_snapshots
    ), numbered as (
      select *,row_number() over(order by case when kind in ('savings_movement','payment_paid') then 1 else 0 end,kind,key) as n
      from combined
    )
    select jsonb_agg(ledger_private.wish_change(kind,key,0,data) order by n) from numbered group by (n-1)/50 order by (n-1)/50
  loop
    perform ledger_private.ledger_push_changes(gen_random_uuid(),batch,true);
    imported:=imported+jsonb_array_length(batch);
  end loop;
  return jsonb_build_object('imported',imported);
end $$;

notify pgrst,'reload schema';
commit;
