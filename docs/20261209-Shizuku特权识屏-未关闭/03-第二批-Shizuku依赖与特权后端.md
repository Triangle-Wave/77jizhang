# 第二批：Shizuku 依赖与特权采集后端

## 改动点

- `app/build.gradle.kts`：接入 `dev.rikka.shizuku:api:13.1.5` 与 `provider:13.1.5`。
- `AndroidManifest.xml`：声明 ShizukuProvider、`moe.shizuku.privileged.api` 查询与只读 `PrivilegeUserService`。
- `app/proguard-rules.pro`：保留 Shizuku 与反射访问的系统隐藏接口。
- `core/PrivilegeState.kt`：七态状态机及 `ready` / `needsInstall` / `needsStart` / `needsPermission` 判定。
- `privilege/ShizukuBridge.kt`：状态判定、授权请求、UserService 绑定、binder 死亡监听；所有调用 `runCatching` 兜底。
- `IPrivilegeUserService.aidl` 的 `screencap()` 以 shell 身份执行 `screencap -p`，通过管道返回 PNG 字节流读端；写端在独立线程关闭，避免阻塞 Binder 线程。
- `privilege/PrivilegeAutomation.kt`：以 shell 身份构造并注册 `UiAutomation`。
- `privilege/PrivilegeEngine.kt`：`CaptureEngine` 的特权实现，复用 `readPageTree` 与采集探针。
- `privilege/PrivilegeRuntime.kt`：连接生命周期；本批不接入 `CaptureHost`。
- 测试：`core/PrivilegeStateTest.kt`、`app/androidTest/PrivilegeFallbackTest.kt`。

## 注册链路与反射点

`PrivilegeAutomation.connect()` 依次完成：

1. 按类名解析 `android.app.IUiAutomationConnection` 与 `IAccessibilityManager$Stub.TRANSACTION_registerUiTestAutomationService`。
2. 从 `SystemServiceHelper.getSystemService(Context.ACCESSIBILITY_SERVICE)` 取 binder，经 `ShizukuBinderWrapper` 包装为 shell 身份。
3. 构造 `AccessibilityServiceInfo`，`setCapabilities(int)` 通过反射调用，能力常量同样反射读取。
4. 以 `Proxy.newProxyInstance` 实现连接接口；`connect(client, flags)` 时把 `client` 与 service info 按事务码 Parcel 写入并 transact 到系统；SDK 34+ 额外写入 `userId`（Android 13 的 `registerUiTestAutomationService` 为 4 参数，不能写 userId）。
5. 反射调用 `UiAutomation(Looper, IUiAutomationConnection)` 构造器与 `connect(int)`；flags 反射读取 `FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES`。

每个反射点单独 `runCatching`，失败写入 `executionLog` 的 `privilege_automation` stage 并返回 false。事务码不写死数字。

## 已知限制

- 本批不接线 `CaptureHost` / `CaptureSession`；特权后端尚不参与实际采集。
- 隐藏接口签名与 capability 常量依赖 OEM 系统，缺失时后端标记 `FAILED`，由第三批决定降级策略。

## 验证

本机不执行构建与测试。`:core:test` 覆盖状态判定；仪器化测试覆盖未安装 Shizuku 时的状态与连接失败不崩溃。真机特权注册与截图能力待后续批次验证。
