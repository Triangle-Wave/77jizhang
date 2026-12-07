<p align="center">
  <img src="app/src/main/assets/web/themes/theme-2/assets/app-icon.webp" width="92" height="92" alt="77 Ledger" />
</p>

<h1 align="center">77 Ledger (77记账)</h1>

<p align="center"><strong>An offline-first, open-source Android personal finance & auto-bookkeeping suite powered by on-device PP-OCRv6 Tiny, hand-crafted themes, and optional self-hosted Supabase sync.</strong></p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPLv3-blue.svg" alt="License: GPL v3" /></a>
  <a href="https://github.com/ssq123123/77jizhang/actions/workflows/android.yml"><img src="https://github.com/ssq123123/77jizhang/actions/workflows/android.yml/badge.svg" alt="Android CI" /></a>
  <a href="https://github.com/ssq123123/77jizhang/releases/latest"><img src="https://img.shields.io/github/v/release/ssq123123/77jizhang?include_prereleases&label=Release" alt="Latest Release" /></a>
  <img src="https://img.shields.io/badge/Android-11%2B%20(ARM64)-3DDC84?logo=android&logoColor=white" alt="Android 11+" />
  <img src="https://img.shields.io/badge/OCR-PP--OCRv6%20Tiny%20(On--Device)-orange" alt="PP-OCRv6 Tiny" />
  <img src="https://img.shields.io/badge/Self--Host-Supabase%20%2B%20Vben-3ECF8E?logo=supabase&logoColor=white" alt="Supabase + Vben" />
</p>

<p align="center">
  <a href="README.md">简体中文</a> · <strong>English</strong>
</p>

<p align="center">
  <a href="https://github.com/ssq123123/77jizhang/releases/latest">Download APK</a> ·
  <a href="docs/THEME_PACKS.md">Theme Packs</a> ·
  <a href="#self-hosted-backend--admin-console">Self-Hosting</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="https://github.com/ssq123123/77jizhang/discussions">Discussions</a>
</p>

---

## Why 77 Ledger?

- **Offline-First & Privacy-Respecting**: Auto-capture, on-device OCR, ledgers, natural-language ledger queries, and encrypted/ZIP backups all work **100% locally without creating an account**. No SMS permissions, no notification-listener scraping, no ads, and no third-party analytics SDKs.
- **No Root or Xposed Required**: Uses Android Accessibility + system capture to detect supported WeChat Pay / Alipay payment confirmation screens and displays a **Dynamic Capsule** overlay to categorize, switch books, tag `#reimburse`, or undo within 2 seconds.
- **Trimmed On-Device PP-OCRv6 Tiny**: Bundles ~5.95 MiB weights with custom-built, operator-trimmed ONNX Runtime and OpenCV AARs to extract final paid amounts, merchants, timestamps, order numbers, and cropped merchant icons locally—releasing sessions immediately after each request.
- **Full-Page Hand-Crafted Themes + Extensible Packs**: Ships lean with 2 polished built-in themes (*Cream Peach* & *Sea Glass*, plus a classic fallback), and supports SHA-256 verified standalone original theme packs via GitHub Releases.
- **Complete Self-Hostable Stack**: Includes the Android app (`app/` + `core/`), a pinned **Supabase self-hosted backend (`backend/`)**, a **Vue Vben Admin console (`admin/`)**, and a zero-dependency **product landing page (`website/`)**.

## Highlights (v1.0.1)

- **Dynamic Capsule Auto-Capture**: Instant payment recognition on supported WeChat Pay and Alipay receipt pages, plus shake-to-capture, screenshot import, and calculator-keypad manual entry.
- **True Liquid Net Worth Engine**: Separates earmarked savings jars, upcoming recurring bills, and liabilities from gross assets to calculate genuinely spendable cash and runway.
- **Two-Level Categories & On-Device Ask-Ledger**: 12 primary categories, 26 subcategories, merchant auto-rules, and local natural-language queries (e.g., *"How much did I spend on coffee this year?"*).
- **Multi-Book, Split-Bill (AA) & Reimbursements**: Independent ledgers, minimal-transfer group settlement, H5 shareable summaries, and exportable reimbursement packs.
- **Home Screen Widgets V2**: 4×2 budget & 28-day heatmap widget, 2×2 today's spend widget, and 1-tap sticker quick-entry widgets with 5 built-in skins.
- **24 Clay Milestone Badges**: Zero-streak-anxiety cumulative milestones that never reset.
- **Backups, Statement Reconciliation & Optional Cloud Sync**: Full local ZIP backup, CSV import/export, official WeChat/Alipay statement reconciliation, and optional self-hosted Supabase sync with per-record conflict resolution.

## Screenshots

All screenshots below are rendered directly from the app using **100% synthetic sample data**:

| Home · Budget Cockpit | Ledger · Subcategories | Manual Calculator Entry |
| :---: | :---: | :---: |
| <img src=".github/screenshots/ui-home.webp" width="250" alt="Home and Monthly Budget Cockpit" /> | <img src=".github/screenshots/ui-ledger.webp" width="250" alt="Ledger with Subcategories" /> | <img src=".github/screenshots/ui-manual.webp" width="250" alt="Manual Entry Keypad" /> |

| Spending Analytics | True Liquid Net Worth | Profile & Milestones |
| :---: | :---: | :---: |
| <img src=".github/screenshots/ui-statistics.webp" width="250" alt="Spending Analytics" /> | <img src=".github/screenshots/ui-assets.webp" width="250" alt="True Liquid Net Worth" /> | <img src=".github/screenshots/ui-settings.webp" width="250" alt="Profile and Milestones" /> |

## Repository Layout

| Path | Description |
| --- | --- |
| [`app/`](app/) | Android client: accessibility capture queue, local PP-OCRv6 runtime, SQLite storage, backups, widgets, and WebView UI |
| [`core/`](core/) | Pure Kotlin domain library: money math, payment page detector, receipt parser, and deduplication rules |
| [`third_party/ocr-runtime/`](third_party/ocr-runtime/) | Custom-trimmed ONNX Runtime & OpenCV ARM64/x86_64 AARs, pinned locks, and upstream notices |
| [`backend/`](backend/) | Self-hosted Supabase (`v0.8.4`) stack, SQL migrations, RLS policies, admin gateway, and ops scripts |
| [`admin/`](admin/) | Vue Vben Admin (Ant Design Vue) operations & management console |
| [`website/`](website/) | Zero-dependency static showcase website with interactive capsule and widget demos |
| [`scripts/`](scripts/) | Build asset preparation, secret/license hygiene checks, theme packager, and Playwright UI tests |
| [`docs/`](docs/) | Theme pack architecture and community authoring guide |

## Quick Start

### Build the Android Client from Source

Prerequisites: **JDK 21**, **Python 3.11+**, **Node.js 22**, Android SDK **Platform 36**, **Build Tools 35.0.0**, and **NDK 27.1.12297006**.

```bash
# 1. Fetch and SHA-256 verify pinned Paddle SDK & PP-OCRv6 Tiny models
python3 scripts/prepare-ledger-build.py

# 2. Run unit tests and Android Lint
./gradlew :core:test :app:testDebugUnitTest :app:lintDebug

# 3. Assemble an ARM64 Debug APK (app/build/outputs/apk/debug/)
./gradlew -PledgerAbi=arm64-v8a :app:assembleDebug
```

### Self-Hosted Backend & Admin Console

No server is required for offline bookkeeping. To enable multi-device cloud sync and shared ledgers on your own infrastructure:

```bash
node backend/setup.mjs
cd backend
docker compose up -d
node migrate.mjs
```

The API and admin gateway default to `http://127.0.0.1:54321`. Secrets stay strictly inside the gitignored `backend/.env` and are never embedded in the Android APK. See [`backend/ops/systemd/README.md`](backend/ops/systemd/README.md) for production HTTPS, SMTP, and automated backup setup.

## On-Device OCR Benchmark Summary

Evaluated on the same 19-image payment receipt dataset (13 authorized real receipts + 6 synthetic edge cases) with the exact same parser:

| Standalone Research Build | PP-OCRv6 Tiny (Trimmed) | ML Kit Chinese |
| --- | ---: | ---: |
| Final Paid Amount Accuracy (real) | **10 / 10** | 9 / 10 |
| Exact Order ID Match | **7 / 7** | 6 / 7 |
| Warm Median Latency (x86_64 API 30) | **464 ms** | 1,140 ms |
| Standalone ARM64 Research APK | 20.44 MiB | 13.94 MiB |

Full methodology, SHA-256 digests, and caveats (including production low-memory arena settings) are published in [`.github/benchmarks/ocr-selection.json`](.github/benchmarks/ocr-selection.json) and [`third_party/ocr-runtime/README.md`](third_party/ocr-runtime/README.md).

## Contributing & Community

Contributions of all kinds are welcome—payment parser rules (`core/`), original copyright-clean theme packs (`docs/THEME_PACKS.md`), Android device compatibility reports, i18n translations, and self-hosting guides!

- Read [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md) before opening a PR.
- Report security or privacy-boundary issues privately following [SECURITY.md](SECURITY.md).
- Join [GitHub Discussions](https://github.com/ssq123123/77jizhang/discussions), open an [Issue](https://github.com/ssq123123/77jizhang/issues), or add maintainer WeChat **`gzs-47`** (note `77jizhang`) to join the community group.

## License

77 Ledger is licensed under the **[GNU General Public License v3.0 (GPL-3.0-only)](LICENSE)**. Third-party open-source dependencies, models, and asset attributions are listed in [`NOTICE.md`](NOTICE.md).
