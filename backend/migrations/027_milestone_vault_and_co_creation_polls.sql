begin;

-- ============================================================================
-- 1. 扩展 ledger_items 支持 user_milestone 追加同步（幂等保留最早解锁时间）
-- ============================================================================

alter table public.ledger_items drop constraint ledger_items_kind_check,
  add constraint ledger_items_kind_check check (
    kind in (
      'record','account','category',
      'savings_goal','savings_movement','payment_plan','payment_paid',
      'account_snapshot','ledger_book','merchant_rule','monthly_budget',
      'installment_plan','credit_card_cycle','user_milestone'
    )
  );

create or replace function ledger_private.validate_user_milestone(item_key text, d jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  req_fields constant text[] := array['code','uid','unlockedAt','snapshotSummary'];
  allowed_codes constant text[] := array[
    'FIRST_RECORD','HUNDRED_BILLS','SIX_MONTHS',
    'COOLING_SAVER','BUDGET_SURPLUS',
    'FIRST_CHECKUP','RUNWAY_HALF_YEAR','WISH_FULFILLED',
    'CO_CREATOR'
  ];
begin
  if item_key is null or not (item_key = any(allowed_codes)) then
    raise exception '里程碑勋章标识无效' using errcode='22023';
  end if;
  if jsonb_typeof(d) is distinct from 'object'
    or not (d ?& req_fields)
    or (d - req_fields) <> '{}'::jsonb then
    raise exception '里程碑勋章字段无效' using errcode='22023';
  end if;
  if jsonb_typeof(d->'code') is distinct from 'string'
    or (d->>'code') <> item_key then
    raise exception '里程碑勋章代码不一致' using errcode='22023';
  end if;
  if jsonb_typeof(d->'uid') is distinct from 'string'
    or (d->>'uid') !~ uuid_pattern then
    raise exception '里程碑勋章唯一标识无效' using errcode='22023';
  end if;
  if jsonb_typeof(d->'unlockedAt') is distinct from 'number'
    or (d->>'unlockedAt') !~ '^[0-9]+$'
    or (d->>'unlockedAt')::bigint not between 1 and 4102444800000 then
    raise exception '里程碑勋章解锁时间无效' using errcode='22023';
  end if;
  if jsonb_typeof(d->'snapshotSummary') is distinct from 'string'
    or char_length(d->>'snapshotSummary') > 240 then
    raise exception '里程碑勋章纪念摘要无效' using errcode='22023';
  end if;
end $$;

revoke all on function ledger_private.validate_user_milestone(text, jsonb) from public, anon, authenticated;

create or replace function ledger_private.ledger_push_changes(p_request_id uuid, p_changes jsonb, p_plan_action boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := auth.uid();
  c jsonb;
  d jsonb;
  k text;
  item_key text;
  actual bigint;
  existing_data jsonb;
  rev bigint;
  field text;
  result jsonb := '[]';
  replay public.ledger_pushes;
  identity jsonb;
  hash text;
  owner_kind text;
  owner_key text;
  new_plans jsonb := '{}';
begin
  if u is null then
    raise exception '请先登录' using errcode='28000';
  end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or p_request_id is null or jsonb_array_length(p_changes)<1 or pg_column_size(p_changes)>16777216
    or (jsonb_array_length(p_changes)>200 and not exists(
      select 1 from jsonb_array_elements(p_changes) e
      where e->>'kind' in (
        'savings_movement','payment_paid','account_snapshot','ledger_book',
        'merchant_rule','monthly_budget','installment_plan','credit_card_cycle','user_milestone'
      ))) then
    raise exception '同步请求无效或过大' using errcode='22023';
  end if;

  insert into public.ledger_sync_state(user_id) values(u) on conflict do nothing;
  select revision into rev from public.ledger_sync_state where user_id=u for update;
  select * into replay from public.ledger_pushes where user_id=u and request_id=p_request_id;
  if found then
    if replay.changes<>p_changes then
      raise exception '同步请求标识重复' using errcode='22023';
    end if;
    return replay.result;
  end if;
  if exists(select 1 from jsonb_array_elements(p_changes) e group by e->>'kind',e->>'key' having count(*)>1) then
    raise exception '同步记录重复' using errcode='22023';
  end if;

  for c in select value from jsonb_array_elements(p_changes)
    order by case
      when value->>'kind'='ledger_book' then -1
      when value->>'kind' in ('savings_movement','payment_paid') then 1
      else 0 end,
      value->>'kind',value->>'key' loop
    k := c->>'kind';
    item_key := c->>'key';
    d := c->'data';
    if k is null or k not in (
        'record','account','category','savings_goal','savings_movement',
        'payment_plan','payment_paid','account_snapshot','ledger_book',
        'merchant_rule','monthly_budget','installment_plan','credit_card_cycle','user_milestone'
      )
      or item_key is null or length(item_key) not between 1 and 80
      or not (c ?& array['expectedVersion','deleted','data']) or jsonb_typeof(c->'deleted')<>'boolean'
      or jsonb_typeof(c->'expectedVersion') is distinct from 'number' or (c->>'expectedVersion')!~'^[0-9]+$' then
      raise exception '同步字段无效' using errcode='22023';
    end if;

    select version,data into actual,existing_data from public.ledger_items where user_id=u and kind=k and key=item_key;
    if k in ('savings_goal','savings_movement','payment_plan','payment_paid','account_snapshot','user_milestone') and (c->>'deleted')::boolean then
      raise exception '不能删除计划、里程碑或已确认明细' using errcode='22023';
    end if;
    if k='account_snapshot' then
      perform ledger_private.validate_account_snapshot(item_key,d);
      if actual is not null then
        if existing_data=d then
          result := result || jsonb_build_array(jsonb_build_object('kind',k,'key',item_key,'version',actual));
          continue;
        end if;
        raise exception '资产快照不可修改' using errcode='PT409';
      end if;
    end if;
    if k='user_milestone' then
      perform ledger_private.validate_user_milestone(item_key,d);
      if actual is not null and existing_data is not null then
        if coalesce(actual,0)<>(c->>'expectedVersion')::bigint and not p_plan_action then
          raise exception '账本已在其他设备更新，请处理同步冲突' using errcode='PT409';
        end if;
        -- Strictly keep the earliest unlock timestamp across devices & backups.
        if (existing_data->>'unlockedAt')::bigint <= (d->>'unlockedAt')::bigint then
          result := result || jsonb_build_array(jsonb_build_object('kind',k,'key',item_key,'version',actual));
          continue;
        end if;
      end if;
    end if;
    if (k='payment_paid' or (k='savings_movement' and not p_plan_action)) and actual is not null then
      if k='payment_paid' then
        raise exception '本期已缴，请勿重复确认' using errcode='PT409';
      end if;
      raise exception '存取明细已存在' using errcode='PT409';
    end if;
    if coalesce(actual,0)<>(c->>'expectedVersion')::bigint then
      raise exception '账本已在其他设备更新，请处理同步冲突' using errcode='PT409';
    end if;

    if not (c->>'deleted')::boolean then
      if jsonb_typeof(d)<>'object' then
        raise exception '同步数据无效' using errcode='22023';
      end if;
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
        if d->'record'->>'uid'<>item_key then
          raise exception '账单标识不一致' using errcode='22023';
        end if;
        for hash in select e->>'asset' from jsonb_array_elements(d->'history') e where e->>'asset' is not null
          union select d->>'icon' where d->>'icon' is not null loop
          if hash!~'^[0-9a-f]{64}$' or not exists(select 1 from storage.objects where bucket_id='ledger-media' and name=u::text||'/'||hash) then
            raise exception '账单图片尚未上传' using errcode='22023';
          end if;
        end loop;
      elsif k='account' then
        foreach field in array array['uid','name','description','kind','type'] loop
          if jsonb_typeof(d->field) is distinct from 'string' then
            raise exception '账户字段无效' using errcode='22023';
          end if;
        end loop;
        if not(d ?& array['uid','name','description','amountCents','kind','type'])
          or d - array['uid','name','description','amountCents','kind','type','bucket'] <> '{}'::jsonb
          or d->>'uid'<>item_key
          or length(btrim(d->>'name')) not between 1 and 40 or d->>'name'<>btrim(d->>'name') or length(d->>'description')>80
          or d->>'type' not in ('ASSET','LIABILITY') or not ledger_private.valid_account_kind(d->>'kind')
          or jsonb_typeof(d->'amountCents') is distinct from 'number' or (d->>'amountCents')!~'^[0-9]+$' or (d->>'amountCents')::bigint not between 0 and 99999999999 then
          raise exception '资产账户无效' using errcode='22023';
        end if;
        if d ? 'bucket' then
          if jsonb_typeof(d->'bucket') is distinct from 'string'
            or not ledger_private.valid_account_bucket(d->>'bucket', d->>'type') then
            raise exception '账户资金分层无效' using errcode='22023';
          end if;
        else
          d := d || jsonb_build_object('bucket', ledger_private.default_account_bucket(d->>'kind', d->>'type'));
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
      elsif k='ledger_book' then
        perform ledger_private.validate_ledger_book(item_key, d);
        if actual is null and not p_plan_action then
          if (select count(*) from public.ledger_items i where i.user_id=u and i.kind='ledger_book' and not i.deleted and i.key<>item_key) >= 20 then
            raise exception '自定义账本最多创建 20 个' using errcode='22023';
          end if;
        end if;
      elsif k='merchant_rule' then
        perform ledger_private.validate_merchant_rule(item_key, d);
      elsif k='monthly_budget' then
        perform ledger_private.validate_monthly_budget(item_key, d);
      elsif k='installment_plan' then
        perform ledger_private.validate_installment_plan(item_key, d);
      elsif k='credit_card_cycle' then
        perform ledger_private.validate_credit_card_cycle(item_key, d);
      elsif k in ('account_snapshot','user_milestone') then
        null;
      else
        perform ledger_private.validate_plan_v2(k,item_key,d);
        if k='savings_goal' and not p_plan_action and actual is not null and exists(
          select 1 from public.ledger_items i where i.user_id=u and i.kind=k and i.key=item_key and
            (i.data->>'status'<>'ACTIVE' or
             (i.data-array['name','target','icon','mode','installmentDay','installmentAmount','targetDate','remind','updatedAt'])<>
             (d-array['name','target','icon','mode','installmentDay','installmentAmount','targetDate','remind','updatedAt']))
        ) then
          raise exception '心愿状态已变更，请重新打开' using errcode='PT409';
        end if;
        if k in ('savings_movement','payment_paid') then
          owner_kind := case k when 'savings_movement' then 'savings_goal' else 'payment_plan' end;
          owner_key := case k when 'savings_movement' then d->>'goalUid' else split_part(item_key,':',1) end;
          if not exists(select 1 from public.ledger_items
                         where user_id=u and kind=owner_kind and key=owner_key and not deleted) then
            raise exception '对应的计划不存在' using errcode='22023';
          end if;
          if not p_plan_action and not (new_plans ? (owner_kind||':'||owner_key)) then
            raise exception '请在线提交存取或缴费' using errcode='22023';
          end if;
        elsif actual is null then
          new_plans := new_plans || jsonb_build_object(k||':'||item_key,true);
        end if;
      end if;
    end if;

    if k='record' then
      delete from public.ledger_identity_keys where user_id=u and record_key=item_key;
      if not(c->>'deleted')::boolean and d->'record'->>'state'='POSTED' then
        for identity in select value from jsonb_array_elements(d->'record'->'identities') loop
          begin
            insert into public.ledger_identity_keys values(u,identity->>'scope',identity->>'value',item_key);
          exception when unique_violation then
            raise exception '同一交易已有账单，请核对后删除重复记录' using errcode='23505';
          end;
        end loop;
      end if;
    end if;

    rev := rev + 1;
    insert into public.ledger_items(user_id,kind,key,version,deleted,data)
      values(u,k,item_key,rev,(c->>'deleted')::boolean,case when (c->>'deleted')::boolean then null else d end)
      on conflict(user_id,kind,key) do update set version=excluded.version,deleted=excluded.deleted,data=excluded.data;
    result := result || jsonb_build_array(jsonb_build_object('kind',k,'key',item_key,'version',rev));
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
      select e->>'kind' as kind, e->>'key' as key,
        case
          when e->>'kind' = 'account' and jsonb_typeof(e->'data') = 'object' and not ((e->'data') ? 'bucket') then
            (e->'data') || jsonb_build_object('bucket', ledger_private.default_account_bucket(e->'data'->>'kind', e->'data'->>'type'))
          else e->'data'
        end as data
      from jsonb_array_elements(p_items) e
    ), new_rows as (
      select e.kind, e.key, e.data, coalesce(m.version, 0::bigint) as expected_ver
      from incoming e
      left join public.ledger_items m on m.user_id=u and m.kind='user_milestone' and m.key=e.key and e.kind='user_milestone'
      where (
          not exists(select 1 from public.ledger_items i where i.user_id=u and i.kind=e.kind and i.key=e.key)
          or (
            e.kind = 'user_milestone'
            and m.version is not null
            and jsonb_typeof(e.data->'unlockedAt') = 'number'
            and (e.data->>'unlockedAt') ~ '^[0-9]+$'
            and (e.data->>'unlockedAt')::bigint < (m.data->>'unlockedAt')::bigint
          )
        )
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
        ) as data,
        0::bigint as expected_ver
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
      select *,row_number() over(
        order by case
          when kind='ledger_book' then -1
          when kind in ('savings_movement','payment_paid') then 1
          else 0 end,
          kind,key
      ) as n
      from combined
    )
    select jsonb_agg(ledger_private.wish_change(kind,key,expected_ver,data) order by n) from numbered group by (n-1)/50 order by (n-1)/50
  loop
    perform ledger_private.ledger_push_changes(gen_random_uuid(),batch,true);
    imported:=imported+jsonb_array_length(batch);
  end loop;
  return jsonb_build_object('imported',imported);
end $$;

-- ============================================================================
-- 2. 「77共创实验室」路线图投票表、触发器、严格 RLS 与种子议题
-- ============================================================================

create table if not exists public.feature_polls (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9][a-z0-9_-]{1,47}$'),
  title text not null check (char_length(btrim(title)) between 2 and 60),
  summary text not null check (char_length(btrim(summary)) between 4 and 160),
  status text not null default 'planned' check (status in ('in_progress', 'planned', 'shipped')),
  is_active boolean not null default true,
  sort_order integer not null default 100 check (sort_order between 0 and 9999),
  votes_count integer not null default 0 check (votes_count >= 0),
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp()
);

create index if not exists feature_polls_active_order_idx
  on public.feature_polls(is_active, sort_order asc, created_at asc);

create table if not exists public.feature_poll_votes (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.feature_polls(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default statement_timestamp(),
  unique (poll_id, user_id)
);

create index if not exists feature_poll_votes_user_idx
  on public.feature_poll_votes(user_id, created_at desc);

create or replace function ledger_private.trg_sync_feature_poll_votes_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_poll uuid;
begin
  target_poll := case when tg_op = 'DELETE' then old.poll_id else new.poll_id end;
  update public.feature_polls
    set votes_count = (
      select count(*)::integer
      from public.feature_poll_votes
      where poll_id = target_poll
    )
    where id = target_poll;
  return null;
end $$;

revoke all on function ledger_private.trg_sync_feature_poll_votes_count() from public, anon, authenticated;

drop trigger if exists trg_feature_poll_votes_sync_count on public.feature_poll_votes;
create trigger trg_feature_poll_votes_sync_count
  after insert or delete on public.feature_poll_votes
  for each row execute function ledger_private.trg_sync_feature_poll_votes_count();

alter table public.feature_polls enable row level security;
alter table public.feature_poll_votes enable row level security;

revoke all on public.feature_polls, public.feature_poll_votes from public, anon, authenticated;
grant select on public.feature_polls to anon, authenticated;
grant select, insert, delete on public.feature_poll_votes to authenticated;

drop policy if exists feature_polls_select_active on public.feature_polls;
create policy feature_polls_select_active on public.feature_polls
  for select to anon, authenticated
  using (is_active = true);

drop policy if exists feature_poll_votes_select_own on public.feature_poll_votes;
create policy feature_poll_votes_select_own on public.feature_poll_votes
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists feature_poll_votes_insert_own on public.feature_poll_votes;
create policy feature_poll_votes_insert_own on public.feature_poll_votes
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.ledger_user_enabled()
    and exists (
      select 1
      from public.feature_polls p
      where p.id = poll_id
        and p.is_active = true
        and p.status <> 'shipped'
    )
  );

drop policy if exists feature_poll_votes_delete_own on public.feature_poll_votes;
create policy feature_poll_votes_delete_own on public.feature_poll_votes
  for delete to authenticated
  using (
    user_id = auth.uid()
    and public.ledger_user_enabled()
  );

-- 预置首批高质量打磨议题种子数据（真实初始票数 = 0）
insert into public.feature_polls(code, title, summary, status, is_active, sort_order)
values
  ('bank-sms-local-parse', '银行动账短信与邮箱账单本机解析', '纯端侧离线识别主流银行动账通知与月结账单，无需上传任何财务明细', 'in_progress', true, 10),
  ('widget-soft-clay-skin', '奶油蜜桃桌面微件皮肤', '为桌面快捷记账与今日安全可花微件换上马卡龙软陶配色与圆润质感', 'in_progress', true, 20),
  ('shared-book-budget-sync', '共享账本联合月预算与提醒', '支持双人或家庭共享账本独立绑定月度预算，实时协同掌控公共开支', 'planned', true, 30),
  ('annual-clay-poster-theme', '年度回忆与人生账单主题信笺', '提供多款可一键隐藏具体金额的年终纪念长图与软陶手账信纸模板', 'planned', true, 40),
  ('milestone-vault-companion', '软陶里程碑勋章馆', '零焦虑、只增不减的正向陪伴成就体系，记录每一段清醒自律的财务旅程', 'shipped', true, 50)
on conflict (code) do nothing;

-- ============================================================================
-- 3. App 端共创投票 RPC（匿名可读活跃议题与票数，登录态安全增删本人投票）
-- ============================================================================

create or replace function public.ledger_feature_polls_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
  viewer_active boolean := false;
begin
  if viewer is not null then
    viewer_active := public.ledger_user_enabled();
  end if;

  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'code', p.code,
          'title', p.title,
          'summary', p.summary,
          'status', p.status,
          'sortOrder', p.sort_order,
          'votesCount', p.votes_count,
          'votedByMe', case
            when viewer is not null and viewer_active then
              exists (
                select 1
                from public.feature_poll_votes v
                where v.poll_id = p.id and v.user_id = viewer
              )
            else false
          end,
          'updatedAt', p.updated_at
        )
        order by
          case p.status when 'in_progress' then 0 when 'planned' then 1 else 2 end,
          p.sort_order asc,
          p.created_at asc
      )
      from public.feature_polls p
      where p.is_active = true
    ), '[]'::jsonb)
  );
end $$;

create or replace function public.ledger_feature_poll_toggle_vote(
  p_poll_id uuid,
  p_vote boolean default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  poll_row public.feature_polls;
  already_voted boolean;
  want_vote boolean;
  next_count integer;
begin
  if owner_id is null then
    raise exception '请先登录账号后再参与共创投票' using errcode='28000';
  end if;
  if not public.ledger_user_enabled() then
    raise exception '账号已停用或登录已失效' using errcode='42501';
  end if;
  perform 1 from auth.users where id = owner_id and deleted_at is null for no key update;
  if not found then
    raise exception '账号已停用或登录已失效' using errcode='42501';
  end if;
  if p_poll_id is null then
    raise exception '议题标识无效' using errcode='22023';
  end if;

  select * into poll_row
  from public.feature_polls
  where id = p_poll_id
  for update;
  if not found or not poll_row.is_active then
    raise exception '该共创议题不存在或已下线' using errcode='PT404';
  end if;
  if poll_row.status = 'shipped' then
    raise exception '该特性已上线，感谢大家的共同期待' using errcode='22023';
  end if;

  select exists (
    select 1 from public.feature_poll_votes
    where poll_id = p_poll_id and user_id = owner_id
  ) into already_voted;

  want_vote := coalesce(p_vote, not already_voted);

  if want_vote then
    insert into public.feature_poll_votes(poll_id, user_id)
      values (p_poll_id, owner_id)
      on conflict (poll_id, user_id) do nothing;
  else
    delete from public.feature_poll_votes
      where poll_id = p_poll_id and user_id = owner_id;
  end if;

  select votes_count into next_count
  from public.feature_polls
  where id = p_poll_id;

  return jsonb_build_object(
    'pollId', p_poll_id,
    'code', poll_row.code,
    'voted', want_vote,
    'votesCount', next_count
  );
end $$;

revoke all on function public.ledger_feature_polls_list() from public;
grant execute on function public.ledger_feature_polls_list() to anon, authenticated;

revoke all on function public.ledger_feature_poll_toggle_vote(uuid, boolean) from public, anon;
grant execute on function public.ledger_feature_poll_toggle_vote(uuid, boolean) to authenticated;

-- ============================================================================
-- 4. Vben 后台共创议题管理 RPC 与审计日志约束扩展（service_role）
-- ============================================================================

alter table public.admin_audit_logs
  drop constraint admin_audit_logs_action_check,
  drop constraint admin_audit_logs_check,
  add constraint admin_audit_logs_action_check check (action in (
    'record.update','user.enable','user.disable','user.password_reset',
    'vip.grant','vip.adjust','vip.revoke','vip.plan_price',
    'vip.code_create','vip.code_void',
    'ticket.reply','ticket.close','ticket.reward_vip',
    'ops.config_update',
    'poll.create','poll.update'
  )),
  add constraint admin_audit_logs_check check (
    case
      when action in ('vip.plan_price','vip.code_create') then
        target_user_id is null and target_key is not null and target_key in ('monthly','yearly','lifetime')
      when action in ('vip.code_void','poll.create','poll.update') then
        target_user_id is null and target_key is not null
      when action in ('ticket.reply','ticket.close','ticket.reward_vip') then
        target_user_id is not null and target_key is not null
      when action = 'ops.config_update' then
        target_user_id is null and target_key = 'global'
      else target_user_id is not null
    end
  );

create or replace function public.ledger_admin_feature_polls(
  p_actor uuid,
  p_filters jsonb default '{}',
  p_page integer default 1,
  p_size integer default 20
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  cleaned_query text := btrim(coalesce(p_filters->>'query', ''));
  f_status text := nullif(btrim(coalesce(p_filters->>'status', '')), '');
  f_active_raw text := nullif(btrim(coalesce(p_filters->>'isActive', '')), '');
  f_active boolean;
  result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  if p_page is null or p_page < 1 or p_size is null or p_size not between 1 and 100 then
    raise exception '分页参数无效' using errcode='22023';
  end if;
  if f_status is not null and f_status not in ('in_progress','planned','shipped') then
    raise exception '议题状态筛选无效' using errcode='22023';
  end if;
  if f_active_raw is not null then
    if f_active_raw not in ('true','false') then
      raise exception '上架状态筛选无效' using errcode='22023';
    end if;
    f_active := (f_active_raw = 'true');
  end if;

  with rows as (
    select
      p.id,
      p.code,
      p.title,
      p.summary,
      p.status,
      p.is_active,
      p.sort_order,
      p.votes_count,
      p.version,
      p.created_at,
      p.updated_at
    from public.feature_polls p
    where (f_status is null or p.status = f_status)
      and (f_active is null or p.is_active = f_active)
      and (
        cleaned_query = ''
        or concat_ws(' ', p.code, p.title, p.summary) ilike '%' || cleaned_query || '%'
      )
  ), page as (
    select *
    from rows
    order by is_active desc, sort_order asc, updated_at desc, id desc
    limit p_size offset (p_page - 1) * p_size
  )
  select jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(
        to_jsonb(page)
        order by page.is_active desc, page.sort_order asc, page.updated_at desc, page.id desc
      )
      from page
    ), '[]'::jsonb),
    'total', (select count(*) from rows)
  ) into result;

  return result;
end $$;

create or replace function public.ledger_admin_save_feature_poll(
  p_actor uuid,
  p_id uuid default null,
  p_version integer default null,
  p_payload jsonb default '{}'
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  now_ts timestamptz := statement_timestamp();
  cleaned_code text;
  cleaned_title text;
  cleaned_summary text;
  cleaned_status text;
  next_active boolean;
  next_sort integer;
  old_row public.feature_polls;
  saved_row public.feature_polls;
begin
  perform ledger_private.require_admin(p_actor);
  if p_payload is null or jsonb_typeof(p_payload) is distinct from 'object' then
    raise exception '议题参数无效' using errcode='22023';
  end if;

  if jsonb_typeof(p_payload->'code') is distinct from 'string' then
    raise exception '议题标识格式无效' using errcode='22023';
  end if;
  cleaned_code := lower(btrim(p_payload->>'code'));
  if cleaned_code !~ '^[a-z0-9][a-z0-9_-]{1,47}$' then
    raise exception '议题标识须为 2 至 48 位小写字母、数字、下划线或连字符' using errcode='22023';
  end if;

  if jsonb_typeof(p_payload->'title') is distinct from 'string' then
    raise exception '议题标题格式无效' using errcode='22023';
  end if;
  cleaned_title := btrim(p_payload->>'title');
  if char_length(cleaned_title) not between 2 and 60 then
    raise exception '议题标题需为 2 至 60 个字符' using errcode='22023';
  end if;

  if jsonb_typeof(p_payload->'summary') is distinct from 'string' then
    raise exception '价值说明格式无效' using errcode='22023';
  end if;
  cleaned_summary := btrim(p_payload->>'summary');
  if char_length(cleaned_summary) not between 4 and 160 then
    raise exception '价值说明需为 4 至 160 个字符' using errcode='22023';
  end if;

  if jsonb_typeof(p_payload->'status') is distinct from 'string' then
    raise exception '议题状态格式无效' using errcode='22023';
  end if;
  cleaned_status := btrim(p_payload->>'status');
  if cleaned_status not in ('in_progress','planned','shipped') then
    raise exception '议题状态须为打磨中、规划中或已上线' using errcode='22023';
  end if;

  if jsonb_typeof(p_payload->'isActive') is distinct from 'boolean' then
    raise exception '展示开关格式无效' using errcode='22023';
  end if;
  next_active := (p_payload->>'isActive')::boolean;

  if jsonb_typeof(p_payload->'sortOrder') is distinct from 'number'
    or (p_payload->>'sortOrder') !~ '^[0-9]+$'
    or (p_payload->>'sortOrder')::integer not between 0 and 9999 then
    raise exception '排序权重须为 0 至 9999 的整数' using errcode='22023';
  end if;
  next_sort := (p_payload->>'sortOrder')::integer;

  if p_id is null then
    begin
      insert into public.feature_polls(
        code, title, summary, status, is_active, sort_order, votes_count, version, created_at, updated_at
      ) values (
        cleaned_code, cleaned_title, cleaned_summary, cleaned_status, next_active, next_sort, 0, 1, now_ts, now_ts
      ) returning * into saved_row;
    exception when unique_violation then
      raise exception '议题标识「%」已存在，请更换其他标识', cleaned_code using errcode='23505';
    end;

    insert into public.admin_audit_logs(
      actor_id, target_user_id, target_key, action, before_values, after_values, status, finished_at
    ) values (
      p_actor,
      null,
      saved_row.code,
      'poll.create',
      '{}'::jsonb,
      to_jsonb(saved_row),
      'succeeded',
      now()
    );
  else
    if p_version is null or p_version < 1 then
      raise exception '议题版本号无效' using errcode='22023';
    end if;

    select * into old_row
    from public.feature_polls
    where id = p_id
    for update;
    if not found then
      raise exception '共创议题不存在' using errcode='PT404';
    end if;
    if old_row.version <> p_version then
      raise exception '议题已被其他管理员更新，请刷新后重试' using errcode='PT409';
    end if;

    begin
      update public.feature_polls
      set code = cleaned_code,
          title = cleaned_title,
          summary = cleaned_summary,
          status = cleaned_status,
          is_active = next_active,
          sort_order = next_sort,
          version = old_row.version + 1,
          updated_at = now_ts
      where id = p_id
      returning * into saved_row;
    exception when unique_violation then
      raise exception '议题标识「%」已被占用', cleaned_code using errcode='23505';
    end;

    insert into public.admin_audit_logs(
      actor_id, target_user_id, target_key, action, before_values, after_values, status, finished_at
    ) values (
      p_actor,
      null,
      saved_row.code,
      'poll.update',
      to_jsonb(old_row),
      to_jsonb(saved_row),
      'succeeded',
      now()
    );
  end if;

  return to_jsonb(saved_row);
end $$;

revoke all on function
  public.ledger_admin_feature_polls(uuid, jsonb, integer, integer),
  public.ledger_admin_save_feature_poll(uuid, uuid, integer, jsonb)
  from public, anon, authenticated;

grant execute on function
  public.ledger_admin_feature_polls(uuid, jsonb, integer, integer),
  public.ledger_admin_save_feature_poll(uuid, uuid, integer, jsonb)
  to service_role;

notify pgrst, 'reload schema';
commit;
