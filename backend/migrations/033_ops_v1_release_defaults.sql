begin;

-- 升级默认运营配置为 1.0.0 正式版口径，替换国内无法直连的 GitHub 下载占位与过时主题二文案
update public.app_ops_config
set
  vip_channel_body = E'1. 访问官方发卡小店或添加专属客服微信选购月度 / 年度 / 终身卡；\n2. 获取 77VIP 开头的 16 位兑换码后，点击本页「使用兑换码开通」即可秒级激活 100+ 款主题装扮、5,000 张高清原图云同步与多人共享账本特权。',
  notice_id = 'ops_2026_11_v100',
  notice_title = '77记账 v1.0 正式版上线',
  notice_body = '全新 1.0 正式版就绪：安装包大幅瘦身、100+ 款整页手绘主题按需换装、真实邮箱安全验证与桌面微件家族全面升级。',
  latest_version_name = '1.0.0',
  latest_version_code = 100,
  release_notes = E'1. 安装包轻量瘦身至 50MB 级，100+ 套整页重绘主题支持云端按需秒下与本机校验缓存；\n2. 邮箱验证码注册/找回密码、注册协议透明授权与云端账号自助注销闭环；\n3. 本机离线 PP-OCRv6 灵动胶囊支付秒记、三层净活钱核算与桌面微件家族 V2；\n4. 全场景二级分类树、24 枚软陶里程碑勋章与微信/支付宝加密账单流式对账。',
  download_url = case
    when download_url like '%github.com%' or btrim(download_url) = ''
      then 'https://77jizhang.com/downloads/77jizhang-latest.apk'
    else download_url
  end,
  version = version + 1,
  updated_at = statement_timestamp()
where id = 1;

notify pgrst, 'reload schema';
commit;
