# Google Play release handoff

Updated 14 November 2026. Use this with [CHANGELOG.md](CHANGELOG.md) and the store copy in `../../docs/PLAY_STORE_LISTING.md`. Record the next build ID, version code, checks, and Play Console result here after each release attempt.

## Current Android build: SDK 58, spreadsheet import and transaction rows

| Item | Status |
|---|---|
| App version | `1.0.0` |
| Android version code | `12` |
| EAS build | `0943d975-bfc5-4e85-91cd-5971f0ce6481` ([build and logs](https://expo.dev/accounts/firebuddyx/projects/firebuddy/builds/0943d975-bfc5-4e85-91cd-5971f0ce6481)) |
| Build result | Finished successfully; `jarsigner -verify` passed |
| Current upload file | `release/firebuddy-1.0.0-12.aab` (73,801,866 bytes; ignored by Git) |
| Bundle SHA-256 | `26ED4BE78766621268C007D50E554E9AB7502C817A49ED8568C3A3AE88EA2CE3` |
| Manifest | `com.doudoustudios.firebuddy`, version code `12`, Expo SDK `58.0.0`, compile SDK `37`, target API `36` |
| Upload certificate SHA-256 | `11:1B:4D:10:7B:70:BF:B9:62:16:B4:D6:53:8F:6E:D8:19:FD:EA:76:3A:96:C9:C4:BD:B3:6F:2F:DE:3A:16:0B` (same as earlier builds) |
| Play Console | **Live in production** since 14 November 2026: full rollout, 178 countries and regions. Uploaded to closed testing on 13 November; added to production from the bundle library. Only open recommendation: deprecated edge-to-edge APIs inside React Native and Material libraries (not a blocker) |

Built on 9 November 2026 from the uncommitted working tree after the owner asked to publish. It is the first native build since the 25 October Expo SDK 58 upgrade and includes everything in `CHANGELOG.md` up to the 9 November transaction row entries, including Excel and CSV import, Money Manager backup import and planner monthly totals. The JavaScript bundle inside the `.aab` was checked for strings from the 9 November import and transaction row changes.

Version code `11` (`dab8eb7b-a690-4eb5-a69b-7c3119f60a88`) failed in Gradle `checkReleaseAarMetadata`: the SDK 58 modules require compile SDK 37 and `app.json` still pinned 36. `compileSdkVersion` is now 37; `targetSdkVersion` stays 36, which meets Play's API 36 requirement. Version 11 produced no artifact.

Checks before the build: mobile lint, `typecheck:mobile`, `typecheck:shared`, 125 vitest tests and 12 Node test runner tests passed. `bundletool validate` was not run because bundletool is not installed on this machine. `expo install --check` lists patch updates (for example `react-native` 0.88.1, `expo-router` 58.0.30) that were not applied. A fresh install on a phone has not been checked.

## Previous Android build: Wealth card save correction

| Item | Status |
|---|---|
| App version | `1.0.0` |
| Android version code | `10` |
| EAS build | `0ade88e5-12c5-4cc4-b387-878e64591696` ([build and logs](https://expo.dev/accounts/firebuddyx/projects/firebuddy/builds/0ade88e5-12c5-4cc4-b387-878e64591696)) |
| Build result | Finished successfully; downloaded bundle validation and signature verification passed |
| Current upload file | `release/firebuddy-1.0.0-10.aab` (74,814,288 bytes; ignored by Git) |
| Bundle SHA-256 | `5BF0868D71C291A15B46B13B07E07F0E6CFF0CDD6DDC0BCFBBF0BFEB3FBE90AF` |
| Manifest | `com.doudoustudios.firebuddy`, version code `10`, target API `36` |
| Upload certificate SHA-256 | `11:1B:4D:10:7B:70:BF:B9:62:16:B4:D6:53:8F:6E:D8:19:FD:EA:76:3A:96:C9:C4:BD:B3:6F:2F:DE:3A:16:0B` |
| Play Console upload | Not started |

The owner resumed builds on 20 October 2026 after the Wealth card correction passed verification. This production build includes automatic transaction account creation for Wealth cards and repair of existing saved cards. The downloaded JavaScript bundle contains the `wealth-card-account:` migration marker, confirming the correction is present in the built artifact. The upload archive was 24.5 MB after applying the root EAS ignore rules. A fresh native install has not been checked during this build turn.

## Previous source verification

The source fixes credit cards added only through Wealth by creating or reusing their transaction account. Eight store/provider integration tests verify creation, picker availability, purchases, persistence, legacy repair, and restore. The seven card balance tests, mobile typecheck, and lint passed. Version code 9 contains only the earlier picker ordering change and does **not** include this save-flow correction. Do not upload version 9 as containing this fix.

## Most recent built artifact: picker ordering only

| Item | Status |
|---|---|
| App version | `1.0.0` |
| Android version code | `9` reserved by EAS on 20 October 2026 |
| EAS build | `cec15a3e-cfbe-4ce6-9b22-8662f6fdfd31` ([build and logs](https://expo.dev/accounts/firebuddyx/projects/firebuddy/builds/cec15a3e-cfbe-4ce6-9b22-8662f6fdfd31)) |
| Build result | Finished successfully; `bundletool validate` and `jarsigner -verify` passed |
| Previous upload file | `release/firebuddy-1.0.0-9.aab` (74,813,983 bytes; ignored by Git; missing the Wealth card save fix) |
| Bundle SHA-256 | `828924AA9E2D4F56720DCBEEF187B6586B49E0EE53BB2EF72AA0C6481FB0F110` |
| Manifest | `com.doudoustudios.firebuddy`, version code `9`, target API `36` |
| Upload certificate SHA-256 | `11:1B:4D:10:7B:70:BF:B9:62:16:B4:D6:53:8F:6E:D8:19:FD:EA:76:3A:96:C9:C4:BD:B3:6F:2F:DE:3A:16:0B` |
| Play Console upload | Not started |

## Previous Android build

| Item | Status |
|---|---|
| Package | `com.doudoustudios.firebuddy` |
| App version | `1.0.0` |
| Android version code | `8` reserved by EAS on 19 October 2026 |
| EAS build | `cddb1045-d5f7-4c35-a10b-f0d5bbdef462` ([build and logs](https://expo.dev/accounts/firebuddyx/projects/firebuddy/builds/cddb1045-d5f7-4c35-a10b-f0d5bbdef462)) |
| Build profile | `production`, Android App Bundle, remote signing, production environment |
| Build result | Finished successfully |
| Local upload file | `release/firebuddy-1.0.0-8.aab` (74,813,972 bytes; ignored by Git) |
| Bundle SHA-256 | `03CF4B23C71C2CAE2A10B6371AC13F72A2A3F3532B04C1F30D84B50AB704E51C` |
| Upload certificate SHA-256 | `11:1B:4D:10:7B:70:BF:B9:62:16:B4:D6:53:8F:6E:D8:19:FD:EA:76:3A:96:C9:C4:BD:B3:6F:2F:DE:3A:16:0B` |
| Play Console upload | Not started |

The version code 8 bundle predates the 20 October account picker fix. Do not upload that file as the current release. EAS reads `.easignore` from the monorepo root; an archive inspection after adding it there confirmed that future archives exclude prior `.aab` files and retain the mobile app and shared package. The version code 9 source archive was uploaded before that root ignore fix, so its transfer was larger, but the generated bundle validates.

`app.json` sets Android compile and target API 36. Google Play requires API 36 or higher for new app submissions from 31 August 2026. The production EAS environment provides `EXPO_PUBLIC_API_BASE_URL`, `EXPO_PUBLIC_SUPABASE_URL`, and `EXPO_PUBLIC_SUPABASE_ANON_KEY`; never put their values in this file. `.easignore` excludes local environment files and native credentials from the build archive.

## Checks before upload

- Mobile typecheck, lint, card balance tests, reminder tests, and recent account/net worth display tests passed during 19 to 20 October 2026. The current version code 9 bundle passed `bundletool validate`; its manifest reports package `com.doudoustudios.firebuddy` and target API `36`. `jarsigner` verified its upload signature. The self-signed upload certificate is expected with Play App Signing; check that its fingerprint matches Play Console's upload certificate.
- Expo Doctor passed 19 of 21 checks. It reported several SDK 57 version differences and a duplicate local copy of `@expo/metro-runtime`. Resolve these before release if the cloud build or device testing shows a problem; a clean EAS install may differ from this local installation.
- The privacy policy URL in the listing, `https://yonghui-x.github.io/fireBuddy/privacy/`, returned HTTP 200 on 19 October 2026. The published page was last updated on 13 October; compare it with the current in-app policy before Play review.
- Inspect a fresh Play delivered install on an Android phone, including Welcome, narrow Wealth/Accounts/Transactions layouts, card purchase and repayment, backup and restore, DouDou Off and On, the 9 pm reminder, and the notification icon. The earlier Android debug install and unit checks do not replace this test.
- Review the existing `docs/PLAY_STORE_LISTING.md` copy and screenshots against the final app. In particular, remove claims for features not present in the build and complete the Play Console Data safety, content rating, audience, financial features, and app access forms truthfully.

## Upload path

1. Use `release/firebuddy-1.0.0-12.aab`. Versions 8 to 10 are older artifacts; 11 failed and has no file. Keep the bundle outside source control and use the Play Console **Internal testing** or **Closed testing** track first.
2. In Play Console, open the FireBuddy app, create a release in the chosen track, upload the `.aab`, add the release notes from `docs/PLAY_STORE_LISTING.md`, and save the release as a draft for review.
3. Complete all Play Console setup items and review the warnings shown for the bundle. For personal developer accounts created after 13 November 2023, Google requires a closed test with at least 12 testers opted in continuously for 14 days before applying for production access.

Suggested first test release notes, within Google's 500 character limit:

```text
<en-US>
First FireBuddy test release. Track income, spending, accounts and credit card debt; explore net worth and FIRE projections; and try optional DouDou guidance. Records stay on your device, with encrypted backups and an optional daily reminder.
</en-US>
```

The current `eas.json` submission profile selects the `alpha` track with `releaseStatus: draft`. This document does not mean the app has been uploaded or published.

Sources: [Google Play target API policy](https://support.google.com/googleplay/android-developer/answer/11926878), [release preparation](https://support.google.com/googleplay/android-developer/answer/9859348), and [personal account testing](https://support.google.com/googleplay/android-developer/answer/14151465).
