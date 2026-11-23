begin;

create function public.ledger_backup_snapshot() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); result jsonb;
begin
  if not public.ledger_user_enabled() then raise exception '账号已停用或登录已失效' using errcode='42501'; end if;
  select jsonb_build_object('user_id',u,'items',coalesce(jsonb_agg(jsonb_build_object('kind',kind,'key',key,'data',data)
    order by kind,key),'[]'))
  into result from public.ledger_items where user_id=u and not deleted;
  return result;
end $$;

create function public.ledger_backup_merge(p_items jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); batch jsonb; imported integer:=0;
begin
  if not public.ledger_user_enabled() then raise exception '账号已停用或登录已失效' using errcode='42501'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or pg_column_size(p_items)>134217728
    or exists(select 1 from jsonb_array_elements(p_items) e group by e->>'kind',e->>'key' having count(*)>1) then
    raise exception '备份内容无效或重复' using errcode='22023';
  end if;
  insert into public.ledger_sync_state(user_id) values(u) on conflict do nothing;
  perform 1 from public.ledger_sync_state where user_id=u for update;
  for batch in
    with new_rows as (
      select e->>'kind' as kind,e->>'key' as key,e->'data' as data
      from jsonb_array_elements(p_items) e
      where not exists(select 1 from public.ledger_items i where i.user_id=u and i.kind=e->>'kind' and i.key=e->>'key')
        and not exists(select 1 from public.ledger_items i where i.user_id=u and
          ((e->>'kind'='savings_movement' and i.kind='savings_goal' and i.key=e->'data'->>'goalUid') or
           (e->>'kind'='payment_paid' and i.kind='payment_plan' and i.key=split_part(e->>'key',':',1))))
    ), numbered as (
      select *,row_number() over(order by case when kind in ('savings_movement','payment_paid') then 1 else 0 end,kind,key) as n
      from new_rows
    )
    select jsonb_agg(ledger_private.wish_change(kind,key,0,data) order by n) from numbered group by (n-1)/50 order by (n-1)/50
  loop
    perform ledger_private.ledger_push_changes(gen_random_uuid(),batch,true);
    imported:=imported+jsonb_array_length(batch);
  end loop;
  return jsonb_build_object('imported',imported);
end $$;

revoke all on function public.ledger_backup_snapshot(),public.ledger_backup_merge(jsonb) from public,anon;
grant execute on function public.ledger_backup_snapshot(),public.ledger_backup_merge(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
