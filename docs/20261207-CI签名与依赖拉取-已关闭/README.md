# CI 签名与依赖拉取修复

## 问题点

1. `Prepare and verify pinned V6 build inputs` 在 GitHub Actions 上失败，报 `urllib.error.HTTPError: HTTP Error 403: rate limit exceeded`。
   原因：`scripts/prepare-paddle-sdk.py` 用未认证请求访问 `api.github.com`，共享 runner 出口 IP 触发未认证速率限制。

2. 加认证后同一处改为 `HTTP Error 400: Bad Request`。
   原因：`Authorization` 头被加到全部请求，包括百度 BOS 上的模型包地址 `paddle-model-ecology.bj.bcebos.com`，对象存储拒绝带该头的请求。

3. 签名步骤的 alias 与发布 keystore 不匹配。
   原因：`.github/workflows/android.yml` 的 `apksigner` 使用 `huiming-ledger`，keystore 的实际别名是 `ledger`。

## 处理

- `scripts/prepare-paddle-sdk.py` 的 `get()` 读取 `GITHUB_TOKEN`，仅对 `api.github.com`、`*.github.com`、`*githubusercontent.com` 追加 `Authorization`。
- `.github/workflows/android.yml` 的 `verify` 与 `ARM64 APK` 两个 prepare 步骤注入 `GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}`。
- 签名命令的 `--ks-key-alias` 改为 `ledger`。

## 验证

运行 `47844336767`（提交 `bf0a8be`）：

- `hygiene` 通过。
- `ARM64 APK` 通过，产出 `android-arm64` artifact，47 MB。
- `apksigner verify` 输出 `Verified using v3 scheme (APK Signature Scheme v3): true`，签名者 `CN=77 Ledger Release, OU=Release, O=Triangle-Wave, L=Beijing, ST=Beijing, C=CN`。

## 已知上游基线问题

同一 run 中：

- `verify` 的 `OfficialReconciliationAndEncryptedZipTest > threeColumnDiffHandlesExclusiveOneToOneManualMatchingAndTxIdBinding` 在 `OfficialReconciliationAndEncryptedZipTest.kt:190` 断言失败。
- `browser` 的 `check-help-feedback.cjs` 导航断言失败，期望 `{ b1: true, p1: 'help-feedback', b2: true, p2: 'settings' }`。

上游仓库提交 `3910582`、`60af528` 的 Android run 同样失败，属既有基线问题，与本仓库改动无关。

## 状态

已关闭。
