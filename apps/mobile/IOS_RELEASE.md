# App Store release handoff

Started 14 November 2026, after Android went live on Google Play. Use this with [CHANGELOG.md](CHANGELOG.md), [PLAY_RELEASE.md](PLAY_RELEASE.md) and the store copy in `../../docs/APP_STORE_LISTING.md`. Record each build ID, build number and App Store Connect result here.

## Status

| Item | Status |
|---|---|
| Apple Developer Program | Not joined yet (owner signing up, individual) |
| Bundle ID | `com.doudoustudios.firebuddy` (same as Android) |
| App version | `1.0.0` |
| Build number | Set by EAS (`appVersionSource: remote`, `autoIncrement`) |
| Devices | iPhone only (`supportsTablet: false`, owner 14 Nov 2026), so no iPad screenshots |
| Export compliance | Answered in `app.json` (`ITSAppUsesNonExemptEncryption: false`) |
| iOS build | Not started |
| TestFlight | Not started |
| App Store review | Not started |

## Steps

1. **Join the Apple Developer Program** at developer.apple.com/programs (US$99 a year). An individual account shows the owner's name as seller; an organisation shows DouDou Studios but needs a D-U-N-S number.
2. **Build** (owner runs it, because it asks for the Apple ID and a two-factor code), from `apps/mobile`:
   ```
   npx eas-cli build -p ios --profile production
   ```
   Sign in, then answer **Yes** to letting EAS create the distribution certificate and provisioning profile.
3. **Upload to App Store Connect**:
   ```
   npx eas-cli submit -p ios --latest
   ```
   It can create the App Store Connect app record. The build appears in TestFlight after processing (10 to 30 minutes).
4. **TestFlight on a real iPhone.** This is the first iOS build, so check: welcome and tour, add and edit transactions, Excel, CSV and Money Manager import, encrypted backup and restore, CSV export and share sheet, the 9pm reminder permission, DouDou on and off, dark mode, keyboard covering inputs.
5. **Listing** in App Store Connect from `docs/APP_STORE_LISTING.md`: text, 6.9 inch iPhone screenshots, App Privacy answers, age rating, review notes.
6. **Submit for review.** Apple usually answers within 1 to 3 days.

## Open items

- iPhone screenshots: done for a first release. Six 1320 × 2868 PNGs in `docs/store-assets/phone-gallery/upload-ios/`, made from the Play layout. Swap in sharper iPhone captures after TestFlight if wanted.
- Support URL: Apple needs a web page with contact details. GitHub Pages only serves `/privacy/` and `/terms/`; either add a `/support/` page to `packages/shared/scripts/render-legal-site.mjs` or use the privacy page, which lists the contact email.
- Zero data retention with OpenAI is still pending, so App Privacy must not claim requests are deleted straight away.
