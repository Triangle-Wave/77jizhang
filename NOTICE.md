# 来源与第三方许可

77记账项目源代码（客户端、核心解析引擎、服务端配置与管理后台应用层）采用 **GNU GPL v3.0（GPL-3.0-only）** 开源许可，全文见 [LICENSE](LICENSE)。第三方开源基础库、识别模型、字体及商标资源保留各自原有许可和署名，不将第三方基础库、识别模型或商标声明为自研或独占所有。

项目现使用「77记账」名称；改名不改变既有用户数据格式与第三方组件署名。

## 历史参考记录

早期版本曾复用或参考 [AutoAccountingOrg/AutoAccounting](https://github.com/AutoAccountingOrg/AutoAccounting) 的 OCR 封装和远程配置实现；相应业务实现后来已移除或替换，当前应用不以该项目作为运行依赖。此处仅记录历史来源，不表示当前业务代码仍复用其实现。核查基线为 `34b38f82ca9ad6d7905c715c66891977f8809c88`；原有授权与第三方权利保持有效。

## 当前默认 V6 构建

| 内容 | 用途 | 许可 / 声明 |
| --- | --- | --- |
| PaddleOCR Android SDK、V6 Tiny 模型 | 本地检测与识别 | Apache-2.0；固定源码与模型哈希见 `third_party/ocr-runtime/config/upstream-lock.json` |
| ONNX Runtime 1.21.1 reduced | 模型执行 | MIT 及完整 ThirdPartyNotices；固定构建见 `third_party/ocr-runtime/config/ledger-v6-runtime-lock.json` |
| Eigen | ONNX 数值运算 | MPL-2.0 及上游文件级许可；固定原始源码随仓库提供 |
| OpenCV 4.12.0 minimal | 图片处理 | Apache-2.0；内部 libpng / libjpeg-turbo 保持自身许可 |
| LLVM libc++ | 原生 C++ 运行库 | Apache-2.0 with LLVM Exceptions 及完整 NDK 通知 |
| AndroidX、Kotlin/coroutines、Guava ListenableFuture、JetBrains Annotations、JSpecify | 基础运行功能 | 发布者 Apache-2.0 声明及构件内原文 |
| Zip4j 2.11.5 | 官方账单加密 ZIP 内存流式解压 | Apache-2.0（Maven 构件 `net.lingala.zip4j:zip4j:2.11.5`） |
| Font Awesome Free 6.5.2 | CSS 与字体图标 | CSS MIT；woff2 字体 SIL OFL 1.1；SVG/JS 图标 CC BY 4.0 |
| Vue Vben Admin (`admin/`) | 业务管理后台框架 | MIT；上游仓库与固定提交见 `admin/UPSTREAM` 与 `admin/LICENSE` |
| Supabase Self-Hosted (`backend/upstream/`) | 自托管云同步与认证后端编排 | Apache-2.0（固定 `self-hosted/v0.8.4`） |

当前 V6 不打包 ML Kit。随包 Maven 目录按实际运行坐标过滤，不能将旧 ML Kit 的“65 个组件”作为 V6 数量。生成清单包含坐标、SHA-256 和原文链接，可在“关于 → 许可与第三方声明”离线查看。ONNX 汇总通知也覆盖本精简构建未启用的模块，不以通知出现与否推断实际链接结果。

原生许可、对应源码与复现说明见 [third_party/ocr-runtime/README.md](third_party/ocr-runtime/README.md)。SDK 原始文件保持固定；CPU arena 策略适配器带有衍生与修改声明。模型权重没有改成自有模型。

This software is based in part on the work of the Independent JPEG Group.

## 历史 ML Kit

早期版本使用过 Google ML Kit，当前构建已移除该引擎及构建入口。基础通知目录仅保留当前 V6 所需的依赖声明；实际随包组件以生成的许可清单为准。历史分发的 SDK 仍适用其原有条款。

## 构建工具

Gradle Wrapper 使用 Apache-2.0；Release 网页构建工具 javascript-obfuscator 使用 BSD-2-Clause，原声明位于 `tools/web-protection/`，生成资产会保留。源码保留可编辑 JavaScript，构建产物的压缩或混淆不改变源码许可。

## 字体、品牌与参考

- Font Awesome 来自 [FortAwesome/Font-Awesome 6.5.2](https://github.com/FortAwesome/Font-Awesome/tree/6.5.2)，完整许可在 `app/src/main/assets/web/vendor/LICENSE.txt`，不删除署名。
- 五家银行标识来自官网，仅用于识别账户类型，权利属于各银行，不表示服务关系或背书。来源见下方“银行图标来源”。GPL 不授予银行商标权，也不替代标识使用所需授权。
- 77记账当前启动图标为使用 OpenAI 图像生成工具制作的「藕粉零钱包」；通知图标为自绘单色矢量。源码许可不提供第三方品牌背书或商标许可。
- 视觉参考为用户提供的 HTML ZIP，来源与摘要见下方“视觉参考来源”。原型原件没有独立开源许可，公共源码导出排除其原始 HTML、CSS 和归档；来源记录保留，不将第三方参考改标为 GPL。

分发者需核对实际版本中的第三方依赖与素材范围，并保留第三方组件所要求的许可原文与署名声明。

## 银行图标来源

采集时间：2026-10-19。均从对应银行首页 HTML 或其加载的 CSS 定位资源，不依赖第三方图标服务。只裁切图形标识，不重绘或改变配色，透明画布统一为 80 × 80；运行时按 36 CSS px 等比显示。

| 银行 | 官网原始资源 | 裁切范围（像素，左上右下） |
| --- | --- | --- |
| 工商银行 | https://v.icbc.com.cn/userfiles/Resources/ICBC/shouye/images/2017/logo.png | 78,0,117,41 |
| 农业银行 | https://www.abchina.com/cn/images/logo_ue2.png | 0,0,47,48 |
| 中国银行 | https://www.boc.cn/images/boc2013_logo.png | 0,0,51,49 |
| 建设银行 | https://image4.ccb.com/cn/home/company/v3/images/img/20150828_1440745919/20151201084052927594.png | 0,0,39,40 |
| 交通银行 | https://www.bankcomm.com/BankCommSite/shtml/jyjr/cn/images/logo_img_1004.png | 0,11,34,51 |

打包文件：`app/src/main/assets/web/banks/*.png`。品牌标识权利仍属于各银行，仅用于展示用户自行维护的账户类型。银行选择不会建立银行连接，也不会读取卡号、余额或交易。

## 视觉参考来源

当前用户提供 ZIP：记账-version1.0-20261016-141311-533.zip

SHA-256：`b1d41f7fa82c345be8bfda6c9488a80680883e11e8d2d869c4b009cc5365c3ff`

原型原件不随项目分发。新版新增手动记账、圆环统计、账户资产和首页待确认入口。原稿演示记录、资产金额、密钥输入仅作原型参考，应用接入真实本地数据及离线 OCR。

前版：记账-version1.0-20261016-135232-679.zip，SHA-256 `b360b498a461b64ae40f148aa66b1eeabb299ab5e52fe4cc2b018bf6b1582381`。

原件未提供独立开源许可；保留摘要和来源记录不代表授予其再分发权。当前项目软件许可见根目录 LICENSE，第三方开源范围见 NOTICE.md。
