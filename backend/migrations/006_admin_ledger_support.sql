begin;

create function public.ledger_admin_plans(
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
      case when p_kind='savings_goal' then (
        select coalesce(sum((m.data->>'amount')::bigint *
          case when (m.data->>'withdrawal')::boolean then -1 else 1 end),0)
        from public.ledger_items m where m.user_id=p_user and m.kind='savings_movement'
          and not m.deleted and m.data->>'goalUid'=p.key
      ) end as saved_cents
    from page p
  )
  select jsonb_build_object(
    'items',coalesce((select jsonb_agg(to_jsonb(e) order by e.name,e.uid) from entries e),'[]'::jsonb),
    'total',(select count(*) from matched)
  ) into result;
  return result;
end $$;

create function public.ledger_admin_plan_entries(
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
    select i.key,(i.data->>'at')::bigint as occurred_at,(i.data->>'amount')::bigint as amount_cents,
      (i.data->>'withdrawal')::boolean as withdrawal,i.data->>'accountName' as account_name,i.data->>'note' as note,
      null::text as period,null::text as due,null::text as record_uid
    from public.ledger_items i where p_kind='savings_goal' and i.user_id=p_user
      and i.kind='savings_movement' and not i.deleted and i.data->>'goalUid'=p_plan::text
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

create function public.ledger_admin_report(
  p_actor uuid, p_user uuid, p_month text, p_direction text, p_zone text
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare start_date date; end_date date; today date; start_ms bigint; end_ms bigint; result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  if p_month !~ '^(20[0-9]{2}|2100)-(0[1-9]|1[0-2])$' or p_direction not in ('EXPENSE','INCOME')
    or not exists(select 1 from pg_catalog.pg_timezone_names where name=p_zone) then
    raise exception '统计筛选无效' using errcode='22023';
  end if;
  if not exists(select 1 from auth.users u where u.id=p_user and u.deleted_at is null) then
    raise exception '账号不存在' using errcode='PT404';
  end if;
  start_date:=(p_month||'-01')::date;
  end_date:=(start_date+interval '1 month')::date;
  today:=(now() at time zone p_zone)::date;
  start_ms:=(extract(epoch from (start_date::timestamp at time zone p_zone))*1000)::bigint;
  end_ms:=(extract(epoch from (end_date::timestamp at time zone p_zone))*1000)::bigint;

  with posted as materialized (
    select b.category,b.amount_cents,(to_timestamp(b.occurred_at/1000.0) at time zone p_zone)::date as day
    from ledger_private.bills b where b.user_id=p_user and b.direction=p_direction and b.state='POSTED'
      and b.occurred_at>=start_ms and b.occurred_at<end_ms
  ), categories as (
    select category,sum(amount_cents) as amount_cents,count(*) as bill_count from posted group by category
  ), daily as (
    select day,sum(amount_cents) as amount_cents from posted group by day
  ), last_day as (
    select least(end_date-1,greatest(today,max(day))) as day from daily having count(*)>0
  ), calendar as (
    select start_date+g.offset_day as day
    from last_day l cross join lateral generate_series(0,l.day-start_date) as g(offset_day)
  ), trend as (
    select c.day,case when c.day<=today or d.day is not null then coalesce(d.amount_cents,0) end as amount_cents,
      case when c.day<=today or d.day is not null
        then sum(coalesce(d.amount_cents,0)) over(order by c.day) end as cumulative_cents
    from calendar c left join daily d on d.day=c.day
  )
  select jsonb_build_object(
    'total_cents',coalesce((select sum(amount_cents) from posted),0),
    'categories',coalesce((select jsonb_agg(to_jsonb(c) order by c.amount_cents desc,c.category) from categories c),'[]'::jsonb),
    'days',coalesce((select jsonb_agg(to_jsonb(t) order by t.day) from trend t),'[]'::jsonb)
  ) into result;
  return result;
end $$;

create function public.ledger_admin_user_sync(p_actor uuid,p_user uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  select jsonb_build_object('username',split_part(u.email,'@',1),'revision',s.revision,
    'posted_count',(select count(*) from ledger_private.bills b where b.user_id=u.id and b.state='POSTED'),
    'last_app_push',(select max(p.created_at) from public.ledger_pushes p where p.user_id=u.id))
  into result from auth.users u left join public.ledger_sync_state s on s.user_id=u.id
  where u.id=p_user and u.deleted_at is null;
  if not found then raise exception '账号不存在' using errcode='PT404'; end if;
  return result;
end $$;

create or replace function public.ledger_admin_records(p_actor uuid,p_filters jsonb default '{}',p_page integer default 1,p_size integer default 20) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  if p_page<1 or p_size not between 1 and 100 then raise exception '分页参数无效' using errcode='22023'; end if;
  with filtered as materialized (
    select * from ledger_private.bills b
    where (p_filters->>'userId' is null or b.user_id=(p_filters->>'userId')::uuid)
      and (p_filters->>'direction' is null or b.direction=p_filters->>'direction')
      and (p_filters->>'state' is null or b.state=p_filters->>'state')
      and (p_filters->>'category' is null or b.category=p_filters->>'category')
      and (p_filters->>'start' is null or b.occurred_at>=(p_filters->>'start')::bigint)
      and (p_filters->>'end' is null or b.occurred_at<(p_filters->>'end')::bigint)
      and (coalesce(p_filters->>'query','')='' or concat_ws(' ',b.username,b.merchant,b.note,b.transaction_id) ilike '%'||(p_filters->>'query')||'%')
  ), page as (select * from filtered order by occurred_at desc,uid desc limit p_size offset (p_page-1)*p_size)
  select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),'total',(select count(*) from filtered)) into result;
  return result;
end $$;

revoke execute on function public.ledger_admin_plans(uuid,uuid,text,integer,integer),
  public.ledger_admin_plan_entries(uuid,uuid,text,uuid,integer,integer),
  public.ledger_admin_report(uuid,uuid,text,text,text),public.ledger_admin_user_sync(uuid,uuid)
  from public,anon,authenticated;
grant execute on function public.ledger_admin_plans(uuid,uuid,text,integer,integer),
  public.ledger_admin_plan_entries(uuid,uuid,text,uuid,integer,integer),
  public.ledger_admin_report(uuid,uuid,text,text,text),public.ledger_admin_user_sync(uuid,uuid)
  to service_role;

commit;
