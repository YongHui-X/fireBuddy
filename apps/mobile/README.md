# FireBuddy Mobile App

The Expo SDK 57 native app for FireBuddy on Android and iOS. It follows the same
forest-and-lime design system as the web app: `constants/tokens.ts` mirrors
`apps/web/src/styles/tokens.css`, and the phone rules in `DESIGN.md` ("Mobile and Touch") apply.

For recent work and release handoff, see [CHANGELOG.md](CHANGELOG.md) and [PLAY_RELEASE.md](PLAY_RELEASE.md).

## What is here

**Net worth** is all active, valued assets minus all active, valued debts and can be negative.
Property counts at its full current value, with the mortgage recorded separately once. CPF and
retirement balances count regardless of their **Include in FI** switch. **FI assets** is the separate
total of valued assets with that switch on, including assets available only later. It is not a
retirement affordability result. New property entries default to FI off; existing selections and
the retirement engine's separate asset selections and access ages are preserved.

Home and Wealth share `lib/wealth-display.ts` through `useWealth`. All active accounts are visible
even without transactions, except accounts explicitly excluded from automatic balance tracking.
A cash or bank account with transactions and no entered balance is estimated from those
transactions, from zero (owner, 15 Nov 2026): its row says **Estimated from transactions**, it
counts in every total, and the headline says **Estimated net worth**. Entering a balance replaces
the estimate. Accounts with no transactions, and cards without an entered balance, say
**Balance needed** and contribute nothing to totals. The headline says **Partial net worth** when any balance is missing and shows
an unavailable figure when nothing is valued, with **Add current balance** opening the entry flow.
The asset and debt breakdown includes confirmed values only. Monthly changes require complete
values at both dates; DouDou omits incomplete net worth before masking its relevant sections.

Enter today's current balance in Wealth, including activity already recorded. Entering **0**
confirms zero. Bank balances accept a minus sign for overdrafts. Linked snapshots include prior
activity and only apply later transactions, including later entries on the same day. Corrections
replace that day's baseline. Card purchases reduce wealth once; principal repayments transfer
cash to the debt without reducing net worth again. Interest recorded as spending reduces it.
Upgrade and backup restoration preserve entered values without inferring balances or changing
the persisted format. No backend or web behavior changes.

## Import transactions

Profile › Your data › Import transactions (also the Transactions ⋯ menu) reads a CSV or Excel
file, or a Money Manager backup (.mmbak), on the phone, guesses the columns, asks for a FireBuddy category for any unknown category
name, previews and then adds the rows in one go. The parsing and preview are pure functions in
`packages/shared/src/transaction-import.ts`; file reading (SheetJS for Excel, loaded only on
this path) is in `lib/import-file.ts`. A `.mmbak` is read by `money-manager-backup.ts` through
the pure TypeScript `sqlite-reader.ts` (no native module). Run `npm run test:import`; it uses the
synthetic `lib/fixtures/money-manager-sample.mmbak` (fake data), and also checks real backups put
in `local-fixtures/money-manager/`, which git ignores because they hold personal records.

From `apps/mobile`, run `npm run test:wealth`, `npm run test:card`, `npm run test:wealth-card`,
`npm run test:store`, `npm run test:currency`, `npm run typecheck` and `npm run lint`.
Native acceptance remains pending on Android and iPhone: inspect both figures and tooltips at
narrow widths, enter cash/bank/card balances (including zero and overdrafts), log later activity,
correct the same day's balance, and confirm a card repayment leaves net worth unchanged.

## Salary projections and Income outlook

- Salary growth defaults to **Match inflation** for new plans and older plans without a saved choice or rate. Saved choices and legacy rates are preserved. **Keep salary unchanged** and **Custom increase** remain available; custom growth requires an annual percentage.
- **Predicted income ceiling at age** freezes salary at the amount reached then. Blank continues increases until retirement.
- The Planner's **Income outlook** card sits below the retirement budget and leads with a chart of monthly pay from now to **In {year}**, the goal year (the part-time year for Barista FIRE), so it matches the timeline and budget. Ages (above) and years (below) are drawn on the chart, centred on the start, the predicted income ceiling (ring and dashed guide) and the end. Under each end a title comes before the amount; the FIRE end is pay in the last working month, in Actual $ with today's $ beneath. The ceiling is a plain row with its age, year and pay. Pay after CPF (SG), yearly income with bonus and the share of pay invested sit below. Card copy avoids hyphens and dashes. `incomeOutlook` in `lib/salary-plan.ts` owns the maths; `components/fire/IncomeOutlookCard.tsx` renders it.
- Mobile ignores legacy monthly amount ceilings in the planner, CPF, DouDou and previews. Saving clears that field and preserves other plan inputs. Reading or restoring a backup does not rewrite it.
- `lib/salary-plan.ts` owns mobile defaults and draft conversion. The shared salary engine retains amount ceiling support and existing web behavior.
- The mobile demo assumes 3% annual increases until age 50 with no amount ceiling. Only untouched previous demo plans refresh; edited plans are preserved.
- Wealth keeps partial totals and balance-entry actions, removes hero captions and counts, and shows Recent updates only when populated.

Run `npm run test:salary`, `npm run test:store` and `npm run test:wealth` for regressions. Native Android and iPhone layout and interaction checks remain separate.

## Launch

- The full DouDou intro (`components/brand/LaunchScreen.tsx`) plays only on the first launch, before the welcome. Later launches use a short fade, and touches pass through once it starts.
- Fonts are bundled through the `expo-font` plugin in `app.json`, so this needs a new native build. `useFonts` stays as the Expo Go fallback.
- Supabase loads only when DouDou needs a session. Boot skips demo seeding outside the demo, unchanged record rewrites, and reminder rescheduling until after the intro.

## Planner loan dates and CPF inputs

- Loan until starts 25 years from now or a future loan start. It is an editable assumption; saved end dates are preserved.
- OA, SA and MA remain editable under Use my CPF balances. Editing saves plan-only CPF figures; Wealth remains unchanged. Unedited plans continue following Wealth.
- Mobile keeps the optional `cpfBalancesEdited` flag with the plan so calculations, reloads and backups preserve these edits. Shared and web behavior are unchanged.
- Run `npm run test:plan` for loan defaults and CPF input regressions.
