begin;

create table public.vip_redemption_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^77VIP-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
  plan_code text not null references public.vip_plans(code),
  status text not null default 'unused' check (status in ('unused','redeemed','voided')),
  note text not null default '' check (length(note) <= 120),
  redeem_until date,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default statement_timestamp(),
  redeemed_by uuid references auth.users(id) on delete set null,
  redeemed_at timestamptz,
  voided_by uuid references auth.users(id) on delete set null,
  voided_at timestamptz,
  check ((status = 'redeemed') = (redeemed_at is not null)),
  check ((status = 'voided') = (voided_at is not null)),
  check (not (redeemed_at is not null and voided_at is not null))
);

create index vip_redemption_codes_created_idx on public.vip_redemption_codes(created_at desc, id desc);
alter table public.vip_redemption_codes enable row level security;
revoke all on public.vip_redemption_codes from public,anon,authenticated;

alter table public.admin_audit_logs
  drop constraint admin_audit_logs_action_check,
  drop constraint admin_audit_logs_check,
  add constraint admin_audit_logs_action_check check (action in (
    'record.update','user.enable','user.disable','user.password_reset',
    'vip.grant','vip.adjust','vip.revoke','vip.plan_price',
    'vip.code_create','vip.code_void'
  )),
  add constraint admin_audit_logs_check check (
    case
      when action in ('vip.plan_price','vip.code_create') then
        target_user_id is null and target_key is not null and target_key in ('monthly','yearly','lifetime')
      when action = 'vip.code_void' then
        target_user_id is null and target_key is not null
      else target_user_id is not null
    end
  );

create or replace function public.ledger_admin_audit(p_actor uuid,p_page integer default 1,p_size integer default 20) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  if p_page<1 or p_size not between 1 and 100 then raise exception '分页参数无效' using errcode='22023'; end if;
  with page as (
    select a.*,split_part(actor.email,'@',1) as actor_name,coalesce(split_part(target.email,'@',1),a.target_key,'会员套餐') as target_name
    from public.admin_audit_logs a join auth.users actor on actor.id=a.actor_id left join auth.users target on target.id=a.target_user_id
    order by a.created_at desc,a.id desc limit p_size offset(p_page-1)*p_size
  ) select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(page) order by created_at desc,id desc) from page),'[]'::jsonb),
    'total',(select count(*) from public.admin_audit_logs)) into result;
  return result;
end $$;

create function public.ledger_admin_vip_codes(
  p_actor uuid,
  p_query text default '',
  p_plan_code text default null,
  p_status text default null,
  p_page integer default 1,
  p_size integer default 20
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  today_cn date := (statement_timestamp() at time zone 'Asia/Shanghai')::date;
  cleaned_query text := btrim(coalesce(p_query,''));
  result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  if p_page<1 or p_size not between 1 and 100 then
    raise exception '分页参数无效' using errcode='22023';
  end if;
  if p_plan_code is not null and p_plan_code not in ('monthly','yearly','lifetime') then
    raise exception '套餐无效' using errcode='22023';
  end if;
  if p_status is not null and p_status not in ('unused','redeemed','expired','voided') then
    raise exception '兑换码状态无效' using errcode='22023';
  end if;

  with rows as materialized (
    select
      c.id,
      c.code,
      c.plan_code,
      c.status,
      case
        when c.status='unused' and c.redeem_until is not null and c.redeem_until<today_cn then 'expired'
        else c.status
      end as effective_status,
      c.note,
      c.redeem_until,
      c.created_at,
      split_part(creator.email,'@',1) as created_by_name,
      c.redeemed_at,
      c.redeemed_by,
      split_part(redeemer.email,'@',1) as redeemed_username,
      c.voided_at
    from public.vip_redemption_codes c
    join auth.users creator on creator.id=c.created_by
    left join auth.users redeemer on redeemer.id=c.redeemed_by
  ), filtered as materialized (
    select * from rows r
    where (p_plan_code is null or r.plan_code=p_plan_code)
      and (p_status is null or r.effective_status=p_status)
      and (cleaned_query='' or concat_ws(' ',r.code,r.note,r.redeemed_username) ilike '%'||cleaned_query||'%')
  ), page as (
    select * from filtered order by created_at desc,id desc limit p_size offset (p_page-1)*p_size
  )
  select jsonb_build_object(
    'items',coalesce((select jsonb_agg(to_jsonb(page) order by created_at desc,id desc) from page),'[]'::jsonb),
    'total',(select count(*) from filtered)
  ) into result;
  return result;
end $$;

create function public.ledger_admin_create_vip_codes(
  p_actor uuid,
  p_plan_code text,
  p_count integer,
  p_redeem_until date default null,
  p_note text default ''
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  today_cn date := (statement_timestamp() at time zone 'Asia/Shanghai')::date;
  cleaned_note text := btrim(coalesce(p_note,''));
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  byte_indices integer[] := array[0,1,2,3,4,5,7,9,10,11,12,13];
  raw bytea;
  candidate text;
  inserted_code text;
  generated_codes text[] := '{}';
  i integer;
begin
  perform ledger_private.require_admin(p_actor);
  if p_plan_code is null or p_plan_code not in ('monthly','yearly','lifetime') then
    raise exception '套餐无效' using errcode='22023';
  end if;
  if p_count is null or p_count not between 1 and 200 then
    raise exception '生成数量须在 1 至 200 之间' using errcode='22023';
  end if;
  if length(cleaned_note)>120 then
    raise exception '备注不能超过 120 字' using errcode='22023';
  end if;
  if p_redeem_until is not null and p_redeem_until<today_cn then
    raise exception '兑换截止日不能早于今天' using errcode='22023';
  end if;

  while coalesce(array_length(generated_codes,1),0)<p_count loop
    raw := decode(replace(gen_random_uuid()::text,'-',''),'hex');
    candidate := '77VIP-';
    for i in 1..12 loop
      if i in (5,9) then
        candidate := candidate||'-';
      end if;
      candidate := candidate||substr(alphabet,(get_byte(raw,byte_indices[i]) & 31)+1,1);
    end loop;
    inserted_code := null;
    insert into public.vip_redemption_codes(code,plan_code,note,redeem_until,created_by)
      values(candidate,p_plan_code,cleaned_note,p_redeem_until,p_actor)
      on conflict(code) do nothing
      returning code into inserted_code;
    if inserted_code is not null then
      generated_codes := array_append(generated_codes,inserted_code);
    end if;
  end loop;

  insert into public.admin_audit_logs(actor_id,target_key,action,before_values,after_values,status,finished_at)
    values(
      p_actor,
      p_plan_code,
      'vip.code_create',
      '{}'::jsonb,
      jsonb_build_object('planCode',p_plan_code,'codeCount',p_count,'redeemUntil',p_redeem_until,'note',cleaned_note),
      'succeeded',
      now()
    );

  return jsonb_build_object('codes',to_jsonb(generated_codes),'count',p_count);
end $$;

create function public.ledger_admin_void_vip_code(p_actor uuid,p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  current_code public.vip_redemption_codes;
  updated_code public.vip_redemption_codes;
  result jsonb;
begin
  perform ledger_private.require_admin(p_actor);
  select * into current_code from public.vip_redemption_codes where id=p_id for update;
  if not found then
    raise exception '兑换码不存在' using errcode='PT404';
  end if;
  if current_code.status='redeemed' then
    raise exception '已核销的兑换码不能作废' using errcode='22023';
  end if;
  if current_code.status='voided' then
    raise exception '该兑换码已作废' using errcode='22023';
  end if;

  update public.vip_redemption_codes
    set status='voided',voided_by=p_actor,voided_at=statement_timestamp()
    where id=p_id
    returning * into updated_code;

  insert into public.admin_audit_logs(actor_id,target_key,action,before_values,after_values,status,finished_at)
    values(
      p_actor,
      updated_code.code,
      'vip.code_void',
      jsonb_build_object('code',updated_code.code,'planCode',updated_code.plan_code,'codeStatus','unused'),
      jsonb_build_object('code',updated_code.code,'planCode',updated_code.plan_code,'codeStatus','voided'),
      'succeeded',
      now()
    );

  select jsonb_build_object(
    'id',c.id,
    'code',c.code,
    'plan_code',c.plan_code,
    'status',c.status,
    'effective_status','voided',
    'note',c.note,
    'redeem_until',c.redeem_until,
    'created_at',c.created_at,
    'created_by_name',split_part(creator.email,'@',1),
    'redeemed_at',c.redeemed_at,
    'redeemed_by',c.redeemed_by,
    'redeemed_username',split_part(redeemer.email,'@',1),
    'voided_at',c.voided_at
  ) into result
  from public.vip_redemption_codes c
  join auth.users creator on creator.id=c.created_by
  left join auth.users redeemer on redeemer.id=c.redeemed_by
  where c.id=updated_code.id;

  return result;
end $$;

create function public.ledger_redeem_vip_code(p_code text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  owner_id uuid := auth.uid();
  cleaned text;
  formatted text;
  today_cn date := (statement_timestamp() at time zone 'Asia/Shanghai')::date;
  current_member public.vip_memberships;
  current_status text;
  code_row public.vip_redemption_codes;
  next_plan text;
  base_date date;
  next_end_date date;
  next_end_at timestamptz;
begin
  if owner_id is null then
    raise exception '请先登录' using errcode='28000';
  end if;
  if not public.ledger_user_enabled() then
    raise exception '账号已停用或登录已失效' using errcode='42501';
  end if;

  cleaned := regexp_replace(upper(btrim(coalesce(p_code,''))),'[\s-]+','','g');
  if cleaned !~ '^77VIP[A-HJ-NP-Z2-9]{12}$' then
    raise exception '兑换码格式无效，请核对后重试' using errcode='22023';
  end if;
  formatted := '77VIP-'||substr(cleaned,6,4)||'-'||substr(cleaned,10,4)||'-'||substr(cleaned,14,4);

  perform 1 from auth.users where id=owner_id and deleted_at is null for no key update;
  if not found then
    raise exception '账号已停用或登录已失效' using errcode='42501';
  end if;
  select * into current_member from public.vip_memberships where user_id=owner_id for update;
  select * into code_row from public.vip_redemption_codes where code=formatted for update;

  if not found then
    raise exception '兑换码不存在，请核对后重试' using errcode='PT404';
  end if;
  if code_row.status='redeemed' then
    raise exception '该兑换码已被使用' using errcode='PT409';
  end if;
  if code_row.status='voided' then
    raise exception '该兑换码已失效' using errcode='22023';
  end if;
  if code_row.redeem_until is not null and today_cn>code_row.redeem_until then
    raise exception '该兑换码已过兑换有效期' using errcode='22023';
  end if;

  current_status := ledger_private.vip_status(current_member);
  if current_status='active' and current_member.plan_code='lifetime' then
    raise exception '当前已是终身 VIP，无需兑换' using errcode='22023';
  end if;

  if code_row.plan_code='lifetime' then
    next_plan := 'lifetime';
    next_end_at := null;
  else
    if current_status='active' then
      base_date := ((current_member.expires_at at time zone 'Asia/Shanghai')-interval '1 microsecond')::date;
      next_end_date := (base_date + case when code_row.plan_code='yearly' then interval '1 year' else interval '1 month' end)::date;
      next_plan := case when current_member.plan_code='yearly' or code_row.plan_code='yearly' then 'yearly' else 'monthly' end;
    else
      next_end_date := (today_cn + case when code_row.plan_code='yearly' then interval '1 year' else interval '1 month' end)::date;
      next_plan := code_row.plan_code;
    end if;
    next_end_at := ((next_end_date+1)::timestamp at time zone 'Asia/Shanghai');
  end if;

  update public.vip_redemption_codes
    set status='redeemed',redeemed_by=owner_id,redeemed_at=statement_timestamp()
    where id=code_row.id;

  insert into public.vip_memberships as existing(user_id,plan_code,starts_at,expires_at)
    values(owner_id,next_plan,statement_timestamp(),next_end_at)
    on conflict(user_id) do update set
      plan_code=excluded.plan_code,
      starts_at=case when current_status='active' then existing.starts_at else excluded.starts_at end,
      expires_at=excluded.expires_at,
      revoked_at=null,
      version=existing.version+1;

  return public.ledger_vip_overview();
end $$;

revoke all on function
  public.ledger_admin_vip_codes(uuid,text,text,text,integer,integer),
  public.ledger_admin_create_vip_codes(uuid,text,integer,date,text),
  public.ledger_admin_void_vip_code(uuid,uuid)
  from public,anon,authenticated;
grant execute on function
  public.ledger_admin_vip_codes(uuid,text,text,text,integer,integer),
  public.ledger_admin_create_vip_codes(uuid,text,integer,date,text),
  public.ledger_admin_void_vip_code(uuid,uuid)
  to service_role;

revoke all on function public.ledger_redeem_vip_code(text) from public,anon;
grant execute on function public.ledger_redeem_vip_code(text) to authenticated;

notify pgrst,'reload schema';
commit;
