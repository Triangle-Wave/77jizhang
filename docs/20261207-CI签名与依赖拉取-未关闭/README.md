# CI 签名与依赖拉取修复

## 问题点

1. `Prepare and verify pinned V6 build inputs` 在 GitHub Actions 上失败，报 `urllib.error.HTTPError: HTTP Error 403: rate limit exceeded`。
   原因：`scripts/prepare-paddle-sdk.py` 用未认证请求访问 `api.github.com`，共享 runner 出口 IP 触发未认证速率限制（60 次/小时）。

2. 加认证后同一处改为 `HTTP Error 400: Bad Request`。
   原因：`Authorization` 头被加到全部请求，包括百度 BOS 上的模型包下载地址 `paddle-model-ecology.bj.bcebos.com`，对象存储拒绝带该头的请求。

3. 签名步骤的 alias 与发布 keystore 不匹配。
   原因：`.github/workflows/android.yml` 的 `apksigner` 使用 `huiming-ledger`，实际 keystore 的别名是 `ledger`，签名会失败。

## 处理

- `scripts/prepare-paddle-sdk.py` 的 `get()` 读取 `GITHUB_TOKEN`，仅对 `api.github.com`、`*.github.com`、`*githubusercontent.com` 追加 `Authorization`。
- `.github/workflows/android.yml` 的 `verify` 与 `ARM64 APK` 两个 prepare 步骤注入 `GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}`。
- 签名命令的 `--ks-key-alias` 改为 `ledger`。

## 验证

- `python -m py_compile scripts/prepare-paddle-sdk.py` 通过。
- 首次构建 `47844336767` 验证认证与下载链路。
- 签名产物需在 `ARM64 APK` job 产出 `ci-artifacts/*.apk` 后确认。

## 状态

未关闭：等待签名构建通过。
