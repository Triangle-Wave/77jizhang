begin;

create table public.vip_plans (
  code text primary key check (code in ('monthly','yearly','lifetime')),
  price_cents integer not null check (price_cents > 0),
  renewal_price_cents integer check (renewal_price_cents is null or (code='monthly' and renewal_price_cents > 0))
);

insert into public.vip_plans(code,price_cents)
values ('monthly',600),('yearly',6800),('lifetime',12800);

create table public.vip_memberships (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan_code text not null references public.vip_plans(code),
  starts_at timestamptz not null default statement_timestamp(),
  expires_at timestamptz,
  check ((plan_code='lifetime' and expires_at is null)
    or (plan_code<>'lifetime' and expires_at is not null and expires_at>starts_at))
);

alter table public.vip_plans enable row level security;
alter table public.vip_memberships enable row level security;
revoke all on public.vip_plans,public.vip_memberships from public,anon,authenticated;

create function public.ledger_vip_overview() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  owner_id uuid := auth.uid();
  member public.vip_memberships;
  account_status text := 'guest';
begin
  if owner_id is not null then
    if not public.ledger_user_enabled() then
      raise exception '账号已停用或登录已失效' using errcode='42501';
    end if;
    select * into member from public.vip_memberships where user_id=owner_id;
    account_status := case
      when not found then 'ordinary'
      when member.starts_at>statement_timestamp() then 'ordinary'
      when member.expires_at<=statement_timestamp() then 'expired'
      else 'active' end;
  end if;

  return jsonb_build_object(
    'userId',owner_id,
    'status',account_status,
    'membership',case when account_status in ('active','expired') then
      jsonb_build_object('planCode',member.plan_code,'startsAt',member.starts_at,'expiresAt',member.expires_at)
    end,
    'plans',(select jsonb_agg(jsonb_build_object(
      'code',code,'priceCents',price_cents,'renewalPriceCents',renewal_price_cents)
      order by array_position(array['monthly','yearly','lifetime'],code))
      from public.vip_plans)
  );
end $$;

revoke all on function public.ledger_vip_overview() from public;
grant execute on function public.ledger_vip_overview() to anon,authenticated;

commit;
