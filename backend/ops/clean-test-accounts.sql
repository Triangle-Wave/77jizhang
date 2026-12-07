-- ============================================================================
-- 生产库上线前清理本地测试管理员与验收测试账号脚本
-- 使用方式（在正式服务器上线开放注册前执行）：
--   docker compose -f backend/compose.yml exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 < backend/ops/clean-test-accounts.sql
-- ============================================================================

begin;

-- 1. 解绑并清理验收脚本遗留的测试管理员与合成账号（保留正式管理员账号，如有自定义正式账号请先核对）
with doomed_users as (
  select id, email
  from auth.users
  where lower(email) like 'vip_accept_%@%'
     or lower(email) like 'v022_adm_%@%'
     or lower(email) like 'test_%@%'
     or lower(email) like 'accept_%@%'
     or lower(email) in (
       'vip_accept_admin@users.huiming.app'
     )
)
delete from public.admin_audit_logs
where actor_id in (select id from doomed_users)
   or target_user_id in (select id from doomed_users);

with doomed_users as (
  select id
  from auth.users
  where lower(email) like 'vip_accept_%@%'
     or lower(email) like 'v022_adm_%@%'
     or lower(email) like 'test_%@%'
     or lower(email) like 'accept_%@%'
     or lower(email) in (
       'vip_accept_admin@users.huiming.app'
     )
)
delete from public.vip_redemption_codes
where created_by in (select id from doomed_users);

delete from auth.users
where lower(email) like 'vip_accept_%@%'
   or lower(email) like 'v022_adm_%@%'
   or lower(email) like 'test_%@%'
   or lower(email) like 'accept_%@%'
   or lower(email) in (
     'vip_accept_admin@users.huiming.app'
   );

-- 2. 清空测试期验证码临时表
truncate table public.email_verification_codes;

commit;
