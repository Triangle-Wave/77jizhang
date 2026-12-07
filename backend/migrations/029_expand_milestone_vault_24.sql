begin;

-- ============================================================================
-- 扩展里程碑勋章馆同步白名单至 24 枚（保留全部 9 枚既有标识，新增 15 枚正向行为勋章）
-- 延续单调只增不减、跨端合并保留最早解锁时间（unlockedAt）与严格字段校验
-- ============================================================================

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
    -- 第一章：记账初体验与长情 (6)
    'FIRST_RECORD','HUNDRED_BILLS','SIX_MONTHS',
    'MEMORY_KEEPER','THOUSAND_BILLS','TWELVE_MONTHS',
    -- 第二章：理性克制与自律 (6)
    'COOLING_SAVER','BUDGET_SURPLUS','ON_TIME_KEEPER',
    'COOLING_MASTER','BUDGET_THREE_MONTHS','REIMBURSE_CLEARED',
    -- 第三章：财富掌控与圆梦 (6)
    'FIRST_CHECKUP','RUNWAY_HALF_YEAR','WISH_FULFILLED',
    'THREE_BUCKETS','RUNWAY_ONE_YEAR','THREE_WISHES',
    -- 第四章：共创与同行荣誉 (6)
    'AUTO_CAPTURE_TWENTY','NEAT_ORGANIZER','LONG_TERM_GEAR',
    'SHARED_COMPANION','VAULT_GUARDIAN','CO_CREATOR'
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

commit;
