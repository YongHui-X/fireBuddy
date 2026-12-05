# Mobile change log

Keep a dated entry here for each future mobile change. Record what changed, any data or build impact, and the checks that actually ran. Add the newest entry first. This file is a handoff record, not a claim that a change has shipped to users.

## 2026-12-05: Home card title "Spending"

- **Change:** Home's Spending breakdown card is now titled "Spending", so the title stays on one line beside View more on narrow phones. Insights keeps "Spending breakdown".
- **Data:** none.
- **Checks:** `typecheck:mobile` and `lint:mobile`. Not checked in the browser (Expo web was stopped for low memory) or on a device.

## 2026-12-05: Rename built-in categories, and a single Money Pulse bar

- **Rename:** every category shows the pencil and opens "Edit category". Built-in ones (Food, Salary, Govt money and the rest) show only Name and, for expenses, Monthly budget, under "Built-in categories keep their type, icon and colour."; they still cannot be deleted. Added categories are unchanged.
- **Names kept:** the one-time short name upgrade (Food & Drink to Food and so on) now runs once behind category migration key `short_names`, so a built-in renamed back to a long name is not shortened again.
- **Privacy:** new shared `isOwnCategoryName` in `demo-data.ts`; DouDou's masking now treats a renamed built-in as the person's own words, like a custom category (`hooks/use-ember.ts`).
- **Money Pulse bar:** one continuous rounded bar instead of two separate rounded pills with a gap; a thin line in the card colour marks where expenses end and savings start (only when both are above zero, or while amounts are hidden).
- **Data:** names are edited in place, so transactions, budgets and backups keep pointing at the same category id. PROJECT_BRIEF updated.
- **Checks:** `typecheck:shared`, `typecheck:mobile`, `lint:mobile` clean; shared vitest 78 passed (new `tests/own-category-name.test.ts`), `test:store` 35 passed. Browser (Expo web, 360px): renamed Food to Makan, saw it on the grid with the "Makan updated." toast, reloaded and it stayed, then renamed it back to Food; built-in sheet shows only Name and budget; the Money Pulse bar is one piece with the dividing line.
- **Not verified:** on a device.

## 2026-12-05: Card titles match Category budgets

- **What:** every card that covers a period now has a short title with the period below it in small grey text, like Category budgets. Home: "Money Pulse" (was "December Money Pulse") over "December 2026", and Spending breakdown over "December 2026" (was "December 2026 expenses by category"). Insights: Money Pulse, Spending breakdown, Spending by account, Expense trend and Top spending all show the period label ("December 2026", "This week") below the title; the extra words ("by category", "most used first", "Daily totals, 1 Dec – 5 Dec", "Largest 5 expenses") are gone. Recent transactions keeps "Newest five entries" since it has no period.
- **Data:** none. `MoneyPulseCard` takes an optional `periodLabel` for the line under the title.
- **Checks:** `typecheck:mobile` and `lint:mobile` clean. Browser (Expo web, app squeezed to 360px): Home's Money Pulse, Category budgets, Spending breakdown and Recent transactions titles and Insights' Money Pulse, Spending breakdown, Expense trend and Top spending titles each sit on one line with "December 2026" below.
- **Not verified:** Spending by account (not shown with the demo data), and on a device.

## 2026-12-05: Govt money income category

- **What:** new built-in income category "Govt money" (blue `#4C9BE8`, bank building icon) for GST Vouchers, CDC vouchers and other payouts, placed before Other in Categories › Income and the Add transaction picker.
- **Existing installs:** added once on launch like Insurance and Subscriptions (category migration key `govt_money`); deleting it afterwards is respected, and an own income category already called Govt money stops it being added. New and demo datasets include it.
- **Data:** `govtMoneyCategory` (id `...0016`) in `packages/shared/src/demo-data.ts`. `withBuiltInCategory` now checks the name against the built-in's own type and places income built-ins before Other income (expense ones still go before Others).
- **Checks:** `typecheck:shared`, `typecheck:mobile`, `lint:mobile` clean; shared vitest 75 and `test:store` 35 passed. Browser (Expo web): Categories › Income shows Govt money before Other.
- **Note:** during the browser check a hot reload marked the migration done before the new category existed, so it was not added; after clearing that flag a clean load added it. Only a development hot reload can hit this, but the migration flag is still saved before the categories are, as it was for Insurance and Subscriptions.
- **Not verified:** on a device.

## 2026-12-05: Home Money Pulse shows expected income before payday, plus View more

- **Why:** with salary on the 25th, Home's Money Pulse showed S$0 income and "Add income" from the 1st to the 24th, so the month's savings were unknown until payday. The owner also asked about a period selector on Home and chose View more instead.
- **Expected income:** until any income is recorded this month, the card shows "Expected income" with the amount and "Due 25 Dec" (recurring income rules still due later this month, every weekly occurrence counted) or "Based on last month" (last month's income). The bar and line use it: "On track to save 40% this month", or "Expenses are above your expected income by S$X". Once income is recorded the card shows actuals as before. Nothing is stored.
- **View more:** the Money Pulse header has View more, opening Insights for this month like Spending breakdown. Insights' own Money Pulse has no link and no estimate.
- **Data:** none. New shared `expectedMonthIncome(transactions, rules, monthKey, today)` in `packages/shared/src/ledger.ts`, mobile `useExpectedIncome`, and `MoneyPulseCard` takes optional `expected` and `onViewMore`. PROJECT_BRIEF and PRD updated.
- **Checks:** shared vitest 75 passed (new `tests/expected-income.test.ts`, 7 cases), `typecheck:shared`, `typecheck:mobile`, `lint:mobile` clean, `test:store` 35 passed.
- **Browser check (Expo web, Claude in Chrome):** with December income removed from a backed up copy of the web data, the card showed "Expected income S$5,348, Based on last month" and "On track to save 78% this month"; with a test monthly income rule on the 25th it showed "S$5,000, Due 25 Dec". View more opened Insights on December 2026 (Month). Hide amounts masked the amount, bar and percentage. With income restored it showed actual Income again. Data restored afterwards.
- **Not verified:** on a device (Expo Go was crashing at launch) and at phone width (the Chrome window stays desktop width).

## 2026-12-05: Save changes pop up for Move to Debts / Assets

- **Move asks to save:** the owner noticed a move happened as soon as a type was picked, with no "Save changes?" like other edits. Picking a type now opens a pop up with no title and one centred line, for example "Are you sure you want to change Maribank credit card from Assets to Debts?" (the owner's wording; earlier versions had a "Save changes?" title and named the type). `ConfirmDialog` now takes an optional title and centres the message when there is none. Save moves it and shows the toast; Cancel leaves it unchanged.
- Checks run: `npm run typecheck:mobile`, `npm run lint:mobile` (clean).
- Not verified: no emulator or phone run yet; the picker closing as the pop up opens follows the same pattern as the ⋯ menu opening the picker.

## 2026-12-01: Move asks for the new type, deleted accounts show in Recent updates

- **Keyboard:** the owner confirmed the 29 Nov fix works on their Oppo Find X10 (ColorOS).
- **Move to Debts / Assets asks for the type:** the "Move to Debts?" confirm is replaced by a picker titled "Move “name” to Debts" (or Assets). It lists the types for the new side with a short hint, and picking one is the confirmation; closing it cancels. Debts offer Mortgage, Loan, Credit card and Other; Assets offer Account, Investment, Property and Other. Credit card was added after owner feedback: the moved debt gets its own card in Accounts through `withWealthCardAccounts` (now also run after a move), the same as adding a card debt in Wealth, and its hint says "Also adds a card in Accounts". CPF is not offered because it needs its CPF account. New shared `moveTargetTypes`; `movedPositionKindChanges` and the store's `movePositionKind` take the chosen type (anything not allowed falls back to Other). The toast now says "moved to Debts as Loan" instead of "Tap it to set the type".
- **Deleted accounts in Recent updates:** deleting an account now adds an archived record with no values (`closedAs: 'account_deleted'`) so Wealth shows "Account deleted · date", like a deleted card. A credit card account deleted from Accounts records "Card deleted". `closedAs` and `WealthHistoryEntry.kind` gain `account_deleted`; older data is unaffected.
- **Recent updates order:** the owner saw "Account deleted" listed below a Brokerage contribution dated 5 Dec, a future date. `recentWealthHistory` now sorts newest first by when each update was made (a value or contribution by `createdAt`, an archived or deleted item by `archivedAt`), with the shown date as a tie breaker. A backdated value saved today now also shows near the top.
- **Added accounts in Recent updates:** each account now adds a line with no amount, "Account added" (or "Card added" for a credit card), placed by when it was created. `recentWealthHistory` takes an optional `accounts` list; `WealthHistoryEntry.kind` gains `account_added` and `card_added`, with the account id as `positionId`, and `useWealth().positionName` falls back to account names. When an account is deleted its "added" line goes with it, and the "Account deleted" line stays. Demo accounts are dated 1 Jan 2026, so they sort below recent activity. Shared vitest 68 passed (new: added account and card lines), `test:wealth` 24, `test:store` 35, typechecks and lint clean.
- **Demo data future date:** the demo Brokerage contribution was always dated the 5th of this month, so from the 1st to the 4th it sat in the future. It now uses `seedDate`, as the demo transactions do, so it is never after today (on the 1st it is dated the 1st). Shared vitest 67 passed (new: demo values and contributions are never after today, for the 1st, 4th, 5th and 31st).
- Checks run: `npm run typecheck:shared`, `npm run typecheck:mobile`, `npm run lint:mobile` (clean). Shared vitest 66 passed (new: an account deleted today sits above a contribution saved earlier with a later date). Earlier in the day: shared vitest 65 passed (new: `moveTargetTypes`, moving with a chosen type including Credit card and the fallback to Other, the Account deleted history entry). `test:wealth` 24, `test:store` 35 (new: moving an investment to Debts as a credit card creates a linked card account named after it; deleting an account leaves an `account_deleted` record), `test:wealth-card` 8, `test:card` 9.
- Not verified: no emulator or phone run of the type picker or the Account deleted line yet.

## 2026-11-29: Keyboard retry fixed, vertical ⋯, move and transfer for every item, delete removes the Wealth row, Save changes pop up

- **Keyboard on Add transaction (third try):** the owner still saw no keyboard on their phone. Cause: React Native ignores `focus()` on a field it already counts as focused, so after `autoFocus` (or the first focus) failed to raise the keyboard, the retry did nothing. `autoFocus` is removed; the amount is focused when the sheet finishes opening, and at 0.25 s, 0.6 s and 1.1 s, if no keyboard shows, the field is blurred and focused again.
- **Vertical ⋯:** the row and sheet menus (Wealth, Accounts) and the Transactions toolbar now use `EllipsisVertical`.
- **Move to Debts / Assets for every item except a card:** `canMovePositionKind` now only rules out a card. CPF moves like any item (its CPF account is cleared). A row that follows a cash or bank account becomes a separate item with today's value (an automatic balance is saved as an item first), and the account gets `trackBalance: false` so its money is not counted twice; the account stays for its transactions. Moving now asks first ("Move to Debts?" with what changes).
- **Transfer money for every item except a card:** a transfer can now move money between accounts and Wealth items that follow no account (investments, CPF, property, loans, other). `AccountTransfer` gains optional `fromPositionId` / `toPositionId` (an item side has an empty account id), so existing data and backups stay valid. New shared `withTransferredValues`: into an asset adds, out of an asset takes away, into a debt pays it down (never below zero), out of a debt adds to it, counted from the item's latest entered value. The picker shows each place with Account, its type, or "Debt · type". Transactions and the CSV name item sides; a deleted item shows as "Deleted item". A card row offers "Pay this card", which opens its repayment sheet.
- **Deleting an account removes its Wealth balance:** before, `deleteAccount` kept the linked balance as a manual item, so a deleted account still showed in Wealth. It now deletes that item with its values. The delete sheet says "Its balance in Wealth is removed too."
- **Save changes pop up:** saving an edit to a Wealth item or an account shows "Save changes?" listing each changed field, old to new (new `lib/edit-summary.ts`). Nothing changed closes the sheet without asking. A linked account's rename now waits for that confirmation too.
- Docs: PRD 6.4.2 item 4 update and new item 5 (transfers with Wealth items).
- Checks run:
  - `npm run typecheck:shared`, `npm run typecheck:mobile`, `npm run lint:mobile` (clean).
  - Shared vitest 62 passed (new: move rule for every item, three `withTransferredValues` tests).
  - `test:wealth` 24 (new transfer choice, item side and pop up tests; the balance entry test now confirms through the pop up), `test:store` 33, `test:wealth-card` 8, `test:card` 9, `test:transaction-entry` 16, `test:display` 3.
  - Android emulator (FireBuddy_Verify, Expo Go 58.0.6, demo data after the welcome step as "Test"):
    - Add transaction: the keyboard was up on 4 of 4 opens when each sheet had fully closed first. A run that reopened before the previous sheet had closed missed once.
    - DBS Savings ⋯: Edit, Transfer money, Move to Debts, Archive, Delete account. Transfer of S$1,000 to Brokerage: DBS S$13,142 → S$12,142, Brokerage S$47,000 → S$48,000, net worth unchanged.
    - OCBC 360 Move to Debts: the pop up showed, then it moved with S$5,813 and left Assets.
    - Brokerage edit to S$50,000: the pop up listed "Value: S$48,000.00 → S$50,000.00", and Save applied it.
    - A new account with no balance, and one with a saved S$500 balance, were each deleted from the Wealth ⋯ and disappeared from Wealth and Accounts.
- Not verified: iOS; the owner's phone (the keyboard fix especially); the Accounts edit pop up on a device; moving CPF; a transfer out of a loan.

## 2026-11-28: ⋯ menus in Wealth and Accounts, move between Assets and Debts, keyboard on open fixed

- **Keyboard on Add transaction (second try):** the owner still saw no keyboard. On the Android emulator the very first open after launch also showed none (`mInputShown=false`), so the fixed 0.32 s delay could be too early. The amount is now focused when the sheet's opening animation finishes. A new `BottomSheet` `onOpened` option does this. If no keyboard shows 0.4 s later, the amount is focused once more. Emulator: keyboard up on a cold start and on four repeat opens.
- **⋯ menus:**
  - Every Wealth row has a ⋯ beside it, outside the row's own button. The item's edit sheet has the same ⋯ beside Close, through a new `BottomSheet` `headerAction` option. It closes the sheet and opens the row's menu.
  - Items that follow an account offer Edit, Transfer money, Archive (when a balance was entered) and Delete account. Delete account uses the same sheet as Accounts, and when it is blocked the menu says why.
  - Card rows offer Edit and Archive or delete card.
  - Other items offer Edit, Move to Debts or Move to Assets, Archive, and Delete.
  - The "Transfer money" and "Archive" buttons were removed from the edit sheet footer.
- **Move to Debts / Assets:**
  - New store `movePositionKind`, using the shared `canMovePositionKind` and `movedPositionKindChanges`. Values and history stay, and the type becomes Other.
  - A debt loses the FI, emergency fund, retirement account and CPF settings and leaves the plan's assets. An asset loses its loan terms.
  - Rows that follow an account, and CPF, cannot move.
  - The toast says "… moved to Debts. Tap it to set the type."
- **Delete an item:** new store `deletePosition` permanently removes the item, its values and contributions, and drops it from the plan. It asks first and points to Archive as the way to keep history. Rows that follow an account are removed by deleting the account instead.
- **Accounts:**
  - Each account row has a ⋯ (the chevron is gone), with Edit, Transfer money, Make default and Delete account. When deleting is blocked, the reason shows under Delete account.
  - The edit sheet's footer is just Save. Transfer, Make default and Delete moved to its ⋯.
  - The delete checks moved into `useAccountUsage().accountDeleteBlock`, so Accounts and Wealth give the same reason.
- Checks run:
  - `npm run typecheck:shared`, `npm run typecheck:mobile`, `npm run lint:mobile` (clean).
  - Shared vitest 59 passed, including 3 new tests for moving between lists.
  - `test:wealth` (21; the balance entry test now mocks `IconButton`), `test:store` (33), `test:wealth-card`, `test:card` and `test:transaction-entry` all pass.
  - Android emulator (FireBuddy_Verify, Expo Go 58.0.6, demo data):
    - Brokerage ⋯ showed Edit, Move to Debts, Archive and Delete. Move to Debts moved it with its S$47,000 and the toast, and net worth updated. The edit sheet ⋯ opened the same menu with Move to Assets, which moved it back as Other.
    - DBS Savings ⋯ showed Edit, Transfer money, Archive and Delete account. Transfer money opened Transfer with DBS Savings as From.
    - Accounts rows show ⋯. DBS Altitude's menu shows Delete account greyed with "Open this card in Wealth to archive or delete it."
- Not verified:
  - iOS.
  - The owner's phone.
  - Delete (item) and Delete account were not confirmed through on the emulator.
  - A moved item keeps its old contributions in Recent updates.

## 2026-11-28: Owner test round: keyboard on open, card deleted in Recent updates, transfer from an account, planner tweaks

- **Add transaction:** a new transaction focuses the amount once the sheet has slid in (about 0.3 s), so the keyboard comes up without tapping. `autoFocus` alone was unreliable inside the Modal on Android. Editing a transaction still opens without the keyboard.
- **Recent updates (Wealth):** archiving or deleting a card adds a "Card archived" or "Card deleted" row on that day, above that day's values, with no amount or delete button. Any other archived position shows "Archived". New optional `closedAs` on `WealthPosition`. `recentWealthHistory` takes the positions as an optional fourth argument. A card that never had a stored debt gets an archived record with no values (new store action `addClosedCardRecord`), so it still shows. Backups carry the field as part of positions; no new slice.
- **Transfer from an account:** a cash or bank account's sheet has "Transfer money", in both Wealth and Accounts. It opens Transfer with that account as From. It only shows when there are at least two cash or bank accounts.
- **Set up plan, Home step:** "Fill it in for me" now sits above "Age you'll buy".
- **Planner, Recommended actions:** "Or mix smaller steps of each in Try a scenario." now reads "You may also use Try a scenario below to test different scenarios without editing your plan."
- **Cash is optional:** a Cash wallet account with no balance no longer counts as missing. It is no longer named in "Missing: …", no longer makes net worth partial on Home, Wealth or the planner, and no longer makes DouDou's snapshot "missing". Bank accounts with no balance still count. `selectMobileWealth` takes the Cash wallet ids, and the missing names list moved there from `useWealth`.
- Checks run:
  - `npm run typecheck:shared`, `npm run typecheck:mobile`, `npm run lint:mobile`.
  - Shared vitest 56 passed, with the new `tests/wealth-history.test.ts`.
  - Mobile suites `test:wealth` (21), `test:store` (33), `test:wealth-card`, `test:card`, `test:plan`, `test:display` and `test:transaction-entry` all pass.
  - Three Wealth tests that expected a blank Cash wallet to make net worth partial were updated to the new rule; the DouDou one now uses a blank bank account instead. The balance entry test mocks `lucide-react-native`.
- Not verified: no phone, emulator or browser run for this round.

## 2026-11-27: Insights amount cut off on some Android phones

- Owner report (screenshot, OnePlus or Oppo phone, dark mode): in Insights the Food row showed "S$2" instead of about S$221, while the donut showed S$221. The figure was right; the text was cut off.
- Likely cause: `AppText` turned on Android's balanced line breaking for every wrapping text, including single words such as amounts. On some phones this measures the word slightly too narrow and drops its end. Not reproduced on the Pixel emulator (light and dark, font scale 1.15, slice tapped, amounts growing a digit while open), so the fix is defensive.
- Fix: `AppText` no longer applies balanced (Android) or push out (iOS) line breaking to a string with no spaces. The amounts in the Insights category list and in Spending by account are one line and never shrink (`numberOfLines={1}`, `flexShrink: 0`).
- Checks run: `npm run typecheck:mobile`, `npm run lint:mobile`; Android emulator (FireBuddy_Verify, Expo Go 58.0.6) Insights renders every amount in full before and after the change.
- Not verified: the owner's phone. If it still happens there, the next step is `textBreakStrategy="simple"` for all text on Android.
- Also checked on the emulator: the keyboard change below works with a real Android keyboard (dragging the Add transaction form hides it). Two test expenses (S$3 Food, S$100 Health) and the welcome step were added to the emulator only.

## 2026-11-27: Keyboard hides when scrolling Add transaction

- Owner request: while typing the amount, scrolling down the Add transaction sheet now hides the keyboard; tapping the amount (or any field) brings it back.
- `BottomSheet` has a new `dismissKeyboardOnScroll` option (ScrollView `keyboardDismissMode="on-drag"`), off by default and on for Add transaction only. Scrolling done by the app itself, such as jumping to the first error, does not hide the keyboard. No data change.
- Checks run: `npm run typecheck:mobile`, `npm run lint:mobile`. Expo web: amount focused, scrolling the sheet moved focus off it, tapping it again focused it.
- Not verified: iOS keyboard. Android emulator keyboard checked later the same day.

## 2026-11-25: Spending by account in Insights

- Owner request: see which card or account is used most each month.
- Insights has a new "Spending by account" card under the category breakdown. It lists each account with expenses in the chosen range (Day, Week, Month, Year or a picked month): name and last four digits, amount, a bar in the account colour, then share, type (Credit card, Bank, Cash, E-wallet) and number of expenses. Most used first. Archived accounts show when they were used, tagged "Archived". Income and expenses with no account are left out. Amounts follow the hide amounts setting.
- New shared `summariseSpendingByAccount` in `packages/shared/src/ledger.ts`, used by `useInsights`; new `components/insights/AccountSpendingCard.tsx`. No data or storage change.
- Checks run: new `packages/shared/tests/account-spending.test.ts` (3 tests; shared suite 54 passed), `npm run typecheck:shared`, `npm run typecheck:mobile`, `npm run lint:mobile`. Expo web Insights (this month, demo data): DBS Altitude S$761.51 (65%, 9 expenses), OCBC 360 S$187.30, GrabPay S$103.90, Cash S$64.80, DBS Savings S$58.20, adding up to the S$1,176 total, with no orphaned text.
- Not verified: phone or emulator; tapping an account to filter Transactions (not built).

## 2026-11-25: CPF from salary, transfers, card archive, FIRE Planner fixes

- Owner review round (PRD 6.4.2 and 6.6.1; PROJECT_BRIEF "Mobile fixes batch").
- **CPF from salary:** each Wealth CPF line (OA, SA/RA, MA) shows its latest entered balance plus each completed month's CPF since then. CPF is worked out from the FIRE plan's gross pay: employee plus employer share, by age band, PR graduated rates, the S$8,000 and S$102,000 ceilings, and the bonus in December. A month counts once it has ended, so a balance entered in November gains November's CPF in December. The row says "Includes S$X from salary since <date>". Nothing is stored; entering a new balance restarts the count. Past months use today's gross pay. MediSave above the Basic Healthcare Sum is not moved to SA in this view. The planner reads the new totals when it takes CPF from Wealth. New shared `cpfContributionsSince`, `cpfSalaryAdditions` and `withCpfFromSalary`. The per-month split was refactored out of `projectCpf` and is shared with it.
- **Transfers:** Wealth › + › Transfer moves money between two cash or bank accounts. Both balances update. A transfer is never income or spending, so it is left out of Insights, budgets and the ledger maths. It shows in Transactions as "Transfer · From → To", where tapping it deletes it. CSV export writes it as type `transfer`. It is saved in a new slice `firebuddy_mobile_account_transfers_v1` (`accountTransfers` in backups, optional, checked on restore). An account used by a transfer cannot be deleted until the transfer is removed.
- **Card archive or delete:** card sheet › "Archive or delete card".
  - Archive moves what is owed to a new debt or an existing one, archives the card's debt, and marks the account `archivedAt`. The card then never returns as an empty "Balance needed" debt (the reported bug). An archived card is hidden from the transaction account picker and tagged "Archived" in Accounts.
  - Delete removes the card at once when nothing uses it. Otherwise it asks whether to move its transactions and repeats to another account or "Delete them too". Its repayments are removed either way.
  - Archiving now archives before unlinking, so no new card account is created.
- **FIRE Projection chart:**
  - axis amounts are compact (S$500k, S$1M);
  - one-off money coming in (CPF at 55, a retirement account unlocking) gets a green dot, a step and a key entry such as "CPF at 55 2049";
  - with two stages the key names each line ("Go part-time", "Part-time ends"), and the second line is dotted;
  - foot and age labels that would overlap go on a second row instead of disappearing.
- **Planner hero:** "Add balances to see progress" is gone. When balances are missing, a line names them ("Missing: Gold") with an "Add balance" button to Wealth.
- **Set up plan:**
  - Segmented options stay on one line ("Plan to buy" no longer wraps).
  - "Fill it in for me" replaces the singles and couples price list. Pick a housing type and single or dual income; dual halves the budget, downpayment and loan, noted "Your half of the home". Prices are now keyed by housing type (`HOME_TYPES`).
  - Spending now has a "Your average: S$X a month. Tap to use" chip.
  - Retirement spending reads "How much you will spend per month in retirement", with no info text.
- Checks:
  - Shared and mobile typechecks and mobile lint pass.
  - Shared vitest: 51 tests, including the new `cpf-from-salary.test.ts`. It caught a bug, now fixed, where rerunning `withCpfFromSalary` counted its own computed value as the new starting balance.
  - Mobile: `test:wealth` (21, including the new `transfers.test.ts`), `test:wealth-card`, `test:store` (33; slice counts raised by one for the new transfer slice), `test:plan`, `test:salary`, `test:currency`, `test:import`, `test:transaction-entry`, `test:card` and `test:display` all pass.
- Checked in Chrome on Expo web (port 8091, demo data plus injected test records, restored afterwards):
  - CPF OA S$20,000 on 15 Sep showed S$22,990 on 25 Nov, which is 2 months of OA on S$6,500;
  - a S$200 transfer moved Test DBS from 1,000 to 800 and Test OCBC from 500 to 700, with net worth unchanged, and appeared in Transactions;
  - archiving Test Card moved S$300 to "Test Card balance" with no "Balance needed" row, and survived a reload;
  - the Barista chart showed the CPF at 55 step and the new key;
  - Fill it in for me with BTO 4-room and dual income filled 278,000, 24,486 OA, 45,014 cash and 946 a month;
  - the spending chip replaced a typed 500;
  - "Plan to buy" stayed on one line at 360px.
  - The browser check also caught a button nested inside a button: an (i) inside the Wealth CPF row. It was replaced with the dated caption.
- Not verified:
  - no phone or emulator run;
  - "Delete card" with transactions was not clicked through in the browser;
  - the navy hero background does not show in Chrome screenshots of this dev build, so the "Add balance" contrast was judged from the button style.
  - The pre-existing `accessibilityElementsHidden` and `importantForAccessibility` console warnings come from components/brand/Doudou.tsx and are unchanged.

## 2026-11-15: Accounts count again as estimates; DouDou handles an unmarked emergency fund

- Wealth: a cash or bank account with transactions and no entered balance counts again, worked out from its transactions from zero (PRD 6.4.1, 5a and 5a-1). Its row says "Estimated from transactions", and Home and Wealth say "Estimated net worth" with the reason in the tooltip. This reverses the 28 October rule for these accounts only: accounts with no transactions and cards without an entered balance still say "Balance needed". Net worth, monthly change, FIRE progress and DouDou's net worth use the estimate. Nothing is stored and no saved record changes.
- Changing a setting such as Emergency fund on an estimated account now saves, keeping the value shown as today's balance. Before, the change was dropped unless the balance was retyped (app/wealth.tsx).
- DouDou: when no asset is marked as the emergency fund, the phone no longer sends a runway of zero months. It sends the three and six month targets, a yes or no flag `emergencyFundMarked` and no runway, and the answer ends with "No emergency fund is marked yet. Open a cash account in Wealth and switch on Emergency fund." The backend prompt (apps/backend/services/rag_service.py) tells the model to give the guideline and targets in that case. The flag is a new field in the masked emergency section; it holds no amount or name.
- Files: lib/fire-buddy-store.tsx, lib/wealth-display.ts, hooks/use-wealth.ts, hooks/use-ember.ts, components/wealth/PositionRow.tsx, components/home/HomeCards.tsx, app/wealth.tsx; packages/shared/src/personal-snapshot.ts and snapshot-scope.ts; PRD, PROJECT_BRIEF.md and mobile README updated.
- Checks: mobile and shared typechecks, mobile lint, 146 mobile vitest tests (two wealth tests rewritten for the new rule), `test:display`, 48 shared snapshot tests in apps/web (two new), web typecheck and 319 backend unit tests passed.
- Not verified: no phone, emulator or browser check of the new labels at narrow widths. The original "not enough reliable context" answer was not reproduced, so its exact cause (weak article search or the model refusing) is unconfirmed, and the DouDou eval was not rerun after the prompt change. The backend change needs a deploy; the phone changes need a new build.

## 2026-11-15: Owner's findings after updating to 1.0.0 (12); currency prompt removed, terms notice shortened

- Owner report after updating a phone to build 12: the updated terms notice wrapped badly, the currency confirmation button was long and cramped, expenses were kept but Wealth showed S$0, and DouDou answered "not enough reliable context" to an emergency fund question.
- Currency: an install or restored backup from before currency settings no longer shows "Confirm account currency". It quietly takes the currency the phone already shows (`CurrencyConfirmation` in components/profile/CurrencySettingsSheet.tsx). Amounts are unchanged. The Currency settings button now says "Save".
- Terms notice (components/profile/LegalNotice.tsx): tick box labels are now "I agree to the Terms of use" and "I've read the Privacy policy" so each fits one line, and the message is shorter.
- Wealth S$0: caused by the 28 October rule "require confirmed balances" (entry below); the owner confirmed their records were kept. Not reproduced on a device. Fixed in the entry above.
- DouDou: not reproduced against the live backend (local Supabase was not running). Improved in the entry above.
- Checks: mobile typecheck, lint and `test:store` (33 tests) passed. Not checked on a phone or emulator. Not in a store build.

## 2026-11-14: Data safety: no overwrite after a failed read, ledger saved by month, backups checked before restore

- **Why (owner):** chose "Data safety only" from the code review below (PRD 2.4, rules 1 to 4).
- **A failed read no longer wipes records.** If saved records cannot be read at launch, the app shows "Could not open your records" with Try again (`components/brand/LoadError.tsx`) and loads and saves nothing. Before, it loaded an empty dataset and saved it over the real one. A ledger row that is not valid JSON is treated the same way, so a truly corrupt store now stays on this screen instead of silently starting empty.
- **The ledger is saved one row per month** (`lib/record-persistence.ts`, `lib/storage-keys.ts`): `firebuddy_mobile_transactions_month_v1_<YYYY-MM>` plus the index `firebuddy_mobile_transaction_months_v1`. An edit writes only the month it touches. Transactions without a valid date go to an `undated` row.
- **Data effect, one way:** on the first launch after updating, the old single row `firebuddy_mobile_transactions_v3` is read, written out as month rows, and only then removed. An older build cannot read the new rows.
- **Failed saves are no longer silent:** a toast says "Could not save your last change. Check your phone storage." The change is written again with the next edit.
- **Restore checks every record first** (`packages/shared/src/backup-records.ts`, used by `hooks/use-backup.ts`): a damaged file is refused with "This backup is damaged (…). Nothing was changed."
- **One slice's upgrade can no longer fail the whole launch** (`upgraded()` in `lib/fire-buddy-store.tsx`).
- **Build effect:** new config plugin `plugins/with-async-storage-size.js` in `app.json` raises Android's AsyncStorage cap from 6 MB to 100 MB (`AsyncStorage_db_size_in_MB`). It applies only from the next native build; the JavaScript changes do not need it.
- **Checks run:** `vitest run` (146 tests pass, including 8 new store tests and 13 backup tests; `card-debt` and `wealth-display` are Node test runner files and pass under `test:card` and `test:display`), mobile and shared type checks, mobile lint, and `expo config --type introspect` shows the gradle property.
- **Checked on an Android emulator (15 Nov 2026, Android 16 Play image, new AVD `FireBuddy_StorageTest`):**
  - **Play build 1.0.0 (12), from `release/firebuddy-1.0.0-12.aab` re-signed with the debug key:** imported two 4,000 row CSV files (8,000 transactions), force stopped, relaunched. The log showed `SQLiteBlobTooBigException: Row too big to fit into CursorWindow` and every transaction was gone; only the empty current month remained. With 4,000 rows the data survived a relaunch, so the limit is between 4,000 and 8,000 rows. The data loss in the live build is confirmed.
  - **Same native shell with this change's JavaScript bundle, installed as an update over 4,000 rows saved by build 12:** all rows and totals were intact after the update (the old single row moved to month rows). After importing the second file (8,000 total), a force stop and relaunch kept everything: October showed the same 231 rows and totals as before the relaunch, with no storage error in the log.
- **Unverified:** a physical phone; a real EAS build (the emulator test swapped the JavaScript bundle into build 12, so the 100 MB cap from the new config plugin was not in it); the retry screen on a device; iOS. Codex test writing and review did not run: Codex reported its configured model `gpt-6.1-sol` is not supported on the signed in account, so the tests here were written without it.

## 2026-11-14: Code review; data safety and device security proposed (docs only)

- **Why (owner):** asked for an evaluation of the app on Android and iOS for performance, UX and security.
- **What was done:** a read of the code and installed library sources. Nothing was run on a phone or simulator, and no app code changed.
- **Main findings:**
  - A failed read at launch hydrates an empty dataset, which is then saved over the real records (`lib/fire-buddy-store.tsx`, the `.catch` after `multiGet`).
  - The ledger is one AsyncStorage row. Android cannot read a row over about 2 MB (about 5,000 transactions) and caps the store at 6 MB. Not reproduced on a phone.
  - Restore only checks the top level shape of a backup.
  - `android:allowBackup` is `true`, so the phone's own backup can hold the records; no app lock; backup key stretching is at the low end.
- **Docs:** PRD new section 2.4 and Phase 2.1; `PROJECT_BRIEF.md` mobile privacy direction; two items on the `docs/PRIVACY.md` operational checklist.
- **Owner decision (same day):** Android device backup stays on and the privacy wording changes (PRD 2.4, rule 8). `packages/shared/src/legal.ts` is unchanged until the device security step.
- **Checks run:** none; docs only.
- **Unverified:** every finding on a physical phone; all of iOS (no build yet).

## 2026-11-14: iPhone only for the App Store; Android live on Google Play

- **Why (owner):** Android 1.0.0 (12) went live on Google Play on 14 November (full rollout, 178 countries). The owner asked to start the App Store version and chose iPhone only.
- **Build effect:** `app.json` `ios.supportsTablet` true → false. iPads can still run the app in iPhone mode; Apple no longer needs iPad screenshots. No Android effect.
- **Docs:** new `IOS_RELEASE.md` (steps and status) and `docs/APP_STORE_LISTING.md` (listing, App Privacy, review notes).
- **Store images:** six App Store iPhone screenshots (1320 × 2868) in `docs/store-assets/phone-gallery/upload-ios/`, rendered from the Play gallery with a new `?size=ios` canvas and `export-ios.ps1`.
- **Checks run:** none needed beyond reviewing the JSON; no code changed.
- **Unverified:** no iOS build has been made yet; the owner is still joining the Apple Developer Program.

## 2026-11-09: Android production build 1.0.0 (12); compile SDK 37

- **Why (owner):** asked to publish to the Play Store.
- **Build fix:** `app.json` `expo-build-properties` `compileSdkVersion` 36 → 37. The first build after the SDK 58 upgrade (version code 11) failed because SDK 58 modules require compile SDK 37. `targetSdkVersion` stays 36.
- **Artifact:** EAS build `0943d975-bfc5-4e85-91cd-5971f0ce6481`, `release/firebuddy-1.0.0-12.aab`, signature verified. Details in `PLAY_RELEASE.md`.
- **Checks run:** mobile lint, mobile and shared type checks, all vitest and Node test runner suites passed.
- **Unverified:** a phone install of this build; `bundletool validate`; Play Console upload not done (first upload must be manual).

## 2026-11-09: Transaction rows show one name, no category line

- **Why (owner):** a name with a category under it gave two pieces of information that could conflict. The category is one tap away in the details.
- **Rows (`TransactionRow`):** the left side is now a single line, vertically centred. It shows the transaction's name, or the category when the transaction has no name. The category line under a name is removed. The repeat mark for recurring copies sits beside the name. The right side is unchanged: the amount, with the account under it (on Insights, the date). The unused `meta` prop is removed. The screen reader label still includes the category.
- **Checked in the browser** (Expo web, headless Chromium, 390 and 340 px) on Transactions, Home Recent transactions and Insights Top spending.
- **Checks run:** mobile `tsc --noEmit` and ESLint on `TransactionRow.tsx` clean.
- **Unverified:** on the phone.

## 2026-11-09: Transaction rows split left and right; no repeated category; Duplicate back out of details

- **Why (owner):** "Travel · DBS Altitude" read poorly. The owner chose "split left and right". Transactions saved without a name showed the category twice.
- **Rows (`TransactionRow`, used by Transactions, Home Recent transactions, Insights Top spending and the import preview):**
  - The left side has the description, with the category under it.
  - The right side has the amount, with the account under it.
  - No dot separator. New `trailingMeta` prop.
- **Insights Top spending** shows the date under the amount instead of "date · category".
- **Unnamed transactions:** when the description is empty, equals the category name (what Add transaction saves for a blank name), or reads "Unnamed expense/income", the row shows the category once as its title with no line under it.
- **Transaction details:** the Duplicate button added earlier today is removed (owner). The sheet is back to Edit and Delete with icons. Long press on a row still offers Edit / Duplicate / Delete.
- **Checked in the browser** (Expo web, headless Chromium, demo data with one entry renamed to its category, 390 and 340 px) on Transactions, Home and Insights. The amount and account stay on the right, long descriptions shorten on the left, and the unnamed entry shows "Others" over nothing with "Cash" on the right.
- **Checks run:** mobile `tsc --noEmit` and ESLint on the changed files clean.
- **Unverified:** on the phone.

## 2026-11-09: No ⋯ button on transaction rows

- **Why (owner):** the ⋯ button took room from the category and account line ("Others · Cash").
- **Transactions list:** rows no longer show the ⋯ button, so the "Category · Account" line and the description get that width.
  - Tapping a row still opens Transaction details.
  - Long press still opens the quick Edit / Duplicate / Delete menu, now described by an accessibility hint.
- **Transaction details:** the sheet gains a Duplicate button between Edit and Delete when the screen supports it (Transactions does), so tapping a row reaches everything the ⋯ menu did. With three buttons the icons are left off, so the labels fit at 340 px.
- **Code:** `TransactionRow` drops the menu `IconButton` (`onMenu` is long press only); `TransactionDetailsSheet` takes an optional `onDuplicate`.
- **Checked in the browser** (Expo web, headless Chromium, demo data, 390 and 340 px): rows without the button, the details sheet with Edit / Duplicate / Delete, and Duplicate adding the copy with "Transaction duplicated."
- **Checks run:** mobile `tsc --noEmit` and ESLint on the three changed files clean.
- **Unverified:** long press on the phone.

## 2026-11-09: "View all" on Insights Top spending opens Transactions for the same period

- **Why (owner):** from Insights, see the list of transactions for the period being looked at.
- **Insights:** the Top spending card has a "View all" text button at its top right, the same compact text button as Home's Recent transactions. It shows only when the period has expenses.
  - **Month, or a picked month:** it opens Transactions on that month (the `month` param, as after saving a transaction).
  - **Day, Week or Year:** it opens Transactions with that date range applied as the custom date filter (new `from` and `to` params). The range shows in the period header and as a removable chip, and other filters and the search are cleared.
  - The list shows all transactions in the period (income too), not only expenses.
- **Transactions:**
  - A one day range now reads as a single date ("9 Nov") rather than "9 Nov – 9 Nov".
  - The header's Expenses and Income figures keep the sign with the amount (a no break space). Long totals step down from 22 to 18 or 15 px so they fit on one line. Before this, a year's total split "-" and "S$21,820.87" onto separate lines.
- **Checked in the browser** (Expo web, headless Chromium, 390 px, demo data). Month opens Nov 2026. Week opens "3 Nov – 9 Nov" with its chip. Year opens "1 Jan – 9 Nov", where the totals now fit on one line.
- **Checks run:** mobile `tsc --noEmit` and ESLint on `app/insights.tsx` and `app/(tabs)/transactions.tsx` clean.
- **Unverified:** on the phone.

## 2026-11-09: Template link hidden once a file is chosen

- **Why (owner):** after picking a Money Manager backup, a CSV or an Excel file, "Get the template" is no longer useful.
- **Change:** the Import screen shows "Get the template" only before a file is chosen. Once one is picked, the card holds just the file row (and Sheet for multi-sheet Excel). The link comes back if the screen is reset.
- **Checks run:** mobile `tsc --noEmit` and ESLint on `app/import-transactions.tsx` clean.
- **Unverified:** on screen.

## 2026-11-09: Clearer empty planner sheets; row labels wrap

- **Empty monthly sheet:** a sheet with month headings but no amounts (a planner not filled in yet) used to open as rows with every column "Not in this file". It now shows "This sheet has months but no amounts yet. Fill in some months, then import it." The sheet picker lists it as "Monthly totals, none filled in yet".
- **Row labels wrap:** setting row labels (`SettingRow` in `components/ui/ListRow.tsx`) now wrap to two lines instead of being cut off. "Income or expense" was showing as "Income or expe…" next to a long value. This applies everywhere `SettingRow` is used.
- **Checked in the browser** (Expo web through headless Chromium, 390 px wide) with the owner's converted workbook. The sheet picker, all columns guessed, no categories left to match, review 117 rows (income S$32,126.00), "Imported 117 transactions.", and January 2024 in Transactions showing S$2,320 income and S$287 expenses.
- **Checks run:** `npm run test:import` 28 passed, mobile `tsc --noEmit` and ESLint on changed files clean.
- **Not changed, seen while testing:** in dev the browser shows React warnings ("React does not recognize the … prop", "<button> cannot contain a nested …"). These come from existing screens.
- **Unverified:** on the phone.

## 2026-11-08: Import picks the sheet and reads planners' monthly totals

- **Why:** the owner's spreadsheet planner has 14 sheets, and its cash flow sheet lists categories down the side and months across. The import read only the first sheet, here a net worth list, so nothing useful came through.
- **Sheet picker:** an Excel file with more than one sheet shows a Sheet row. Each sheet in the picker says what FireBuddy finds in it: monthly totals, rows with dates and amounts, or neither. The first readable sheet opens by default.
- **Monthly totals:** a sheet with month headings across a row (JAN, January, Jan 2024, Jan-24) becomes one transaction per filled cell, dated the last day of that month, noted "<row name>, monthly total". The year comes from the headings or a year row like 2024; when there is none, a Year row lets the person pick it. Section headings set the type: "income" means income, "invest" means money put into investments (category Investments, then the usual Wealth, left out or spending choice), and anything like Expenses, Essentials or Others means expenses. With headings, the summary rows above the first one are left out. Total, average and rate rows, the Total and Avg columns, and empty, zero or error cells are left out. The Columns card is replaced by a short Monthly totals card (Year when needed, account).
- **Code:** new `packages/shared/src/spreadsheet-import.ts` (`readMonthlyTotals`, `prepareImportSheet`); `pickImportFile` now returns every sheet; the hook gains `workbook`, `chooseSheet` and `chooseYear`. The 5,000 row limit is checked per sheet.
- **Checked against the owner's planner** (read on this computer only, not committed). Its Cashflow sheet gave 117 rows for 2024 and every other sheet was left alone. Income matches the sheet's own totals in all 12 months, and expenses match May to December. In January to April the sheet's expense total includes spending that isn't broken down by category, so only the itemised bills come through for those months.
- **Checks run:** `npm run test:import` 28 passed (4 new, made up data), `npm run test:store` 12 passed, `typecheck:shared` and mobile `tsc --noEmit` clean, ESLint on changed mobile files clean.
- **Unverified:** on screen, and on the phone.

## 2026-11-07: Imported contributions can raise the holding's value; total put in on Wealth

- **Why:** the owner imported investment contributions and saw no change in net worth. That is by design (net worth reads each holding's latest value, and contributions don't change it), and the contributions were also hard to find: Wealth's Recent updates lists only the 10 newest entries, so 2023 contributions don't show.
- **Import switch (owner's choice, "ask during import"):** with Contributions in Wealth, the Investments card shows "Also add $X to <holding>'s value", with the current value under it. On by default only when the holding's value is $0; otherwise off so a value already entered isn't counted twice. When on, the import saves a new value dated today (current value plus the contributions), which moves net worth. The review line says what the value becomes.
- **Wealth:** each asset row shows "Put in $X", the total of its contributions (`contributed` on `PositionView`).
- **Checks run:** mobile `tsc --noEmit` and ESLint on changed files clean, `npm run test:import` 24 passed, `npm run test:store` 12 passed.
- **Unverified:** on screen. The owner's earlier import isn't changed: its contributions stay recorded, and its holding's value is still whatever it was.

## 2026-11-07: Investments from an import go to Wealth

- **Investments card:** when a file has money put into investments (an expense in a category named Investments), the import shows an Investments card with the row count and total, and "Record as": **Contributions in Wealth** (default when there is an investment holding), **Leave them out** or **Spending** (owner's choice: default to Wealth, all three offered). With Wealth, a Holding row picks the investment holding; with no holding the Wealth choice is disabled with "Add an investment holding in Wealth first" and the rows are left out.
- **Recording:** contributions are added in the same single update as the transactions (`addTransactions(inputs, contributions)`), dated as in the file, with the note when it differs from the category name. A contribution already in that holding on the same date and amount is skipped. They record money put in and don't change the holding's value, which still comes from its snapshots. The review lists them ("Also 2 contributions to Syfe in Wealth, $800.00"), and the toast names both.
- **Shared:** `ImportInvestmentMode`, preview `investments` count and total, `toImportContributions` in `transaction-import.ts`.
- **Checks run:** `npm run test:import` 24 passed (new contribution case), `npm run test:store` 12 passed, mobile `tsc --noEmit`, `typecheck:shared` and ESLint on changed files clean.
- **Unverified:** on screen (browser or phone). The bank account the import adds to isn't reduced by the money invested, the same as for transfers.

## 2026-11-07: Subscriptions category, new categories from the import, investments left out

- **Subscriptions:** new built-in expense category (violet `#6b4fd8`, repeat icon), added once before Others on existing installs like Insurance was (`withBuiltInCategory`, category migration key `subscriptions`); deleting it afterwards is respected, and an own expense category already called Subscriptions stops it being added.
- **Add as a new category:** the import's category picker now starts with "Add as a new category", which opens the usual category sheet with the file's name (emoji removed) filled in. Saving it adds the category and maps those rows to it.
- **Investments:** expense rows in a category named Investments are left out as "Investments (add them in Wealth)", since FireBuddy keeps investments in Wealth, not spending. Income in such a category is still imported. The owner's 2023 backup has 2 such rows.
- **Alignment:** a long value on a settings style row (such as the account name on the import screen) now wraps within the right half and stays flush right, instead of leaving a gap. This applies to every `SettingRow`.
- **Checks run:** `npm run test:import` 23 passed (new investment case), `npm run test:store` 12 passed, mobile `tsc --noEmit`, `typecheck:shared` and ESLint on changed files clean. Colour checked with the palette validator: at least 14.2 apart from every existing category colour in normal vision.
- **Unverified:** browser and phone; the browser tool would not attach to the page this time, so the alignment, the new picker option and the Subscriptions category are untested on screen.

## 2026-11-07: Plainer income or expense choice, wrong type warning

- **Wording:** the import's Income or expense choices now read "A column says it", "Amounts below zero are expenses", "Every row is an expense", "Every row is income".
- **Trap removed:** "Amounts below zero are expenses" is only offered when the file has amounts below zero. Money Manager writes every amount as positive, so that choice turned every row into income and the review showed $0 expenses (what the owner saw: Food and Subscriptions listed as income).
- **Warning:** the review now says when rows will be added as one type but their category exists in FireBuddy only as the other ("16 rows (Food, Subscriptions) will be added as income, but those are expense categories in FireBuddy"). New `typeMismatch` on the preview and `hasNegativeAmounts` in `transaction-import.ts`.
- **Checks run:** `npm run test:import` 22 passed (new mismatch case), mobile `tsc --noEmit`, `typecheck:shared` and ESLint on changed files clean. The owner's two backups read as expected: every Food, Subscriptions and other spending row is Expense and the column is picked automatically.
- **Unverified:** on the phone and in the browser. Not reproduced: opened fresh, the screen reads the Type column; how the owner's screen ended up with every row as income isn't confirmed.

## 2026-11-07: Picked files open on Android

- **Fix:** the owner's Metro log showed the real cause of the `.mmbak` failure: `FileSystemFile.bytes` rejected with "Missing 'READ' permission". Expo Go won't read the copy the document picker puts in the app cache. On Android the import and Restore backup now read the picked file straight from its `content://` address (`copyToCacheDirectory: false`, `PICK_COPIES_TO_CACHE` in `lib/import-file.ts`), so no copy is made and nothing is deleted. iOS and the browser are unchanged. This affected CSV, Excel and backup files alike.
- **Checks run:** mobile `tsc --noEmit`, ESLint on `lib/import-file.ts` and `lib/backup-file.ts` clean, `npm run test:import` 21 passed.
- **Unverified:** the retry on the owner's Android phone; a standalone (EAS) build; picking from Google Drive.

## 2026-11-07: Toasts only tick on success; clearer backup errors

- **Toasts:** `notify(message, tone)` takes `'success'` (default, tick), `'error'` (red warning sign) or `'info'` (no sign). Failures no longer show a tick: file and backup errors, sharing not available, export failures, blocked notifications. The email fallback on Profile is `'info'`.
- **Backup errors:** the owner's phone showed the general "could not be read, save as CSV" message for a `.mmbak`. Error checks now use the error name (`isSqliteReadError`, `isMoneyManagerBackupError`) instead of `instanceof`, which fails for Error subclasses when Babel's `hermes-v0` profile rewrites classes. A backup that still fails now says so and points to Money Manager's Excel export, and development builds log the real cause as `[import] could not read`.
- **Checks run:** `npm run test:import` 21 passed, `npm run test:store` 12 passed, mobile `tsc --noEmit`, `typecheck:shared` and ESLint on changed files clean. The reader, compiled with babel-preset-expo under both `hermes-stable` and `hermes-v0`, read both real backups (36 and 35 rows) and tagged a junk file correctly.
- **Unverified:** the cause on the phone. The reader is fine under both phone compile profiles, so the remaining suspect is opening the picked file there (`File.bytes()` on the cache copy). Needs a retry with the Metro log.

## 2026-11-07: Import from a Money Manager backup, emoji category names, balance adjustments

- **Three routes:** Import transactions now also takes a Money Manager backup (`.mmbak`) besides CSV and Excel. Copy on Profile, the Transactions ⋯ menu and the import screen names all three.
- **Backup reading:** a `.mmbak` is Money Manager's SQLite database. New pure TypeScript `packages/shared/src/sqlite-reader.ts` reads its tables from the bytes (no native module, no network); `money-manager-backup.ts` turns them into Date, Type, Amount, Currency, Category, Note, Account rows, so the usual columns, category matching, duplicates and review apply. Deleted records are left out, subcategories roll up to the main category (their name is the note when there is none), transfers and balance adjustments are labelled and left out. Backups up to 25 MB; over 5,000 records asks for a yearly Excel export instead.
- **Matching:** category names now match without emoji ("🍜 Food" matches Food, "💰Salary" matches Salary), and a row with no note takes the category name without its emoji.
- **Balance adjustments** ("Balance adjustment", Money Manager's "Modified Bal.") are left out and shown under their own reason.
- **Checks run:** `npm run test:import` 21 passed (synthetic backup fixture with multi page tables and overflowing notes, plus the owner's two real backups); `npm run test:store` 12 passed; mobile `tsc --noEmit`, `typecheck:shared` and ESLint on changed mobile files clean. Browser (Expo web): the owner's 2023 backup previewed 27 rows to add, 4 balance adjustments and 4 transfers left out, Lunch under Food, Salary and Shopping matched. Import not committed in the browser.
- **Unverified:** a `.mmbak` picked on a real Android or iPhone (file picker access and Hermes speed on a large backup); Money Manager iOS backups (layout assumed the same); DO_TYPE 8 assumed to be the other side of a balance adjustment.
- **Files:** real backups moved to `apps/mobile/local-fixtures/money-manager/`, now in `.gitignore`. New synthetic fixture `lib/fixtures/money-manager-sample.mmbak` (fake data only).

## 2026-11-07: Import transactions from CSV or Excel

- **New screen, Import transactions:** opened from Profile › Your data and from the Transactions ⋯ menu ("Import from a file"). Pick a CSV, .xlsx or .xls file; columns are guessed from their names (Money Manager style, FireBuddy's own export and the template are recognised) and each can be changed; date order (day, month or year first) is detected, defaulting to day first; income or expense comes from a column, the amount's sign, or one type for the whole file; one account for the batch, or account names matched where the file has them.
- **Categories:** names with no exact match of the same type are listed with their row counts; tap to pick an existing category, otherwise Uncategorised. Nothing is created automatically (owner's choice).
- **Review:** rows to add, income and expense totals, date range, rows left out by reason (transfers, unreadable dates or amounts, zero, dated after today, other currencies), possible duplicates (same date, type, amount and note) off unless included, and the first 20 rows as they will appear. "Import N transactions" adds them in one update and opens Transactions. A row with no note takes its category name as the note.
- **Template:** "Get the template" shares `firebuddy-import-template.csv` (Date, Type, Amount, Category, Description, Account, two examples).
- **Privacy:** read on the phone only; the picker's cached copy is deleted after reading. No network call.
- **Data and build:** new shared `transaction-import.ts`; `lib/import-file.ts`; `hooks/use-transaction-import.ts`; `app/import-transactions.tsx` (registered in `_layout.tsx`); store `addTransactions` (one dispatch, one save, unique IDs). **New dependency:** `xlsx` (SheetJS) 0.20.3 from `cdn.sheetjs.com` (npm's 0.18.5 has known advisories), imported lazily. Excel date cells are converted from the cell value, not its display format, so a US formatted sheet can't swap day and month. `package-lock.json` updated by the install; its diff against HEAD also carries the earlier uncommitted Expo 58 upgrade.
- **Checks run:** `npm run test:import` (14 passed: CSV parsing, column guesses, dates, amounts, skip reasons, category mapping, duplicates, FireBuddy export round trip, template), `npm run test:store` (12 passed), mobile `tsc --noEmit`, `npm run typecheck:shared`, ESLint on changed files. Expo web on 8081 with demo data: a Money Manager style CSV (4 added, transfer left out, "Bubble tea" mapped to Food, rows landed in Transactions with right dates and amounts), re-importing it (all 4 flagged as duplicates, nothing to add), and an .xlsx with real date cells and signed amounts (3 rows, dates 3, 4 and 25 Oct, types from the sign). The web console's nested button warning comes from the existing Transactions row, not this screen.
- **Not checked:** narrow phone width (the browser resize did not apply), the share sheet for the template, and a real Money Manager export on a phone; worth trying one before the Play release.

## 2026-11-07: Money Pulse savings message simplified, and shown in Insights for a month or the year

- **Home Money Pulse:** the note now reads "You saved X% of your income this month, great job!" (above 50%), "keep it up!" (15% to 50%) or "you can do better!" (below 15%). The second line ("S$X remained after S$Y of expenses in November") is removed, and so is the savings % beside the Savings legend amount, since the note already gives it. While amounts are hidden the note shows only the masked rate, without the praise, so the band does not hint at the rate. Overspending and no income notes are unchanged.
- **Insights:** when one month is in view (the Month range, or a month picked with Pick month), the same Money Pulse card sits under the hero: that month's income, expenses and savings bar, and the savings line, which says "this month" for the current month and "in October 2026" for a picked one. The Year range shows it too, for 1 January to today ("2026 Money Pulse", "You saved X% of your income this year"). Day and Week show none, being too short for a savings rate. The card uses the same dates as the Insights hero, so its expenses match Total expenses (capped at today). The spending breakdown, trend, top spending and CSV export stay expense only.
- **Data:** none. `MoneyPulseCard` takes an optional `periodPhrase`; new shared `getPeriodSummary(items, start, end)` in `packages/shared/src/ledger.ts` (`getMonthSummary` now shares its loop) and mobile `usePeriodSummary`, which Insights reads for the dates in view.
- **Docs:** AGENTS.md (the expense only Insights rule now notes this exception), PRD (Insights), PROJECT_BRIEF.
- **Checks run:** mobile `tsc --noEmit`, `npm run typecheck:shared`, and ESLint on the changed files clean; a scratch tsx run confirmed `getPeriodSummary` sums only dates inside the bounds. Not checked on screen.

## 2026-11-07: Wealth hero rearranged, assets broken down by type

- **Aligned figures:** under net worth every figure is now a row, label on the left and amount on the right, all the same height. Before, "Total assets" had an (i) and "Debts" did not, so their amounts sat at different heights.
- **Assets breakdown:** "Assets" leads, with a bar split by type (Cash blue, Investments green, CPF purple, called Retirement outside Singapore, Property orange, Other slate) and a legend row per type with its amount. Empty types are left out. While amounts are hidden the bar shows equal grey segments. The old assets vs debts bar, which had no label, is gone.
- **Then:** Debts (only when there are debts) and FI assets with its (i). The Assets (i) is removed, since the breakdown shows what counts.
- **Text:** the toolbar line "What you own and what you owe..." is removed; the sections are titled "Assets" and "Debts" without "(balances in SGD)".
- **Data:** none stored. New `assetBreakdown` in `lib/wealth-display.ts` (part of `selectMobileWealth`, so `useWealth` exposes it); new `components/wealth/WealthHeroFigures.tsx`; `FiAssetsFigure.tsx` removed (no longer used).
- **Checks run:** `npm run test:wealth` (14 passed, including a new breakdown test: grouping, order, unvalued skipped, sum equals total), mobile `tsc --noEmit` and ESLint clean. Colours checked with the dataviz validator against both hero navies: separation and 3:1 contrast pass; the lightness band and Other's grey chroma are flagged, accepted for the lively palette and offset by the legend labels.
- **Not verified:** not viewed on screen (the browser tool was unavailable this turn). Needs a look on a phone, including narrow widths, light and dark mode and hidden amounts.

## 2026-11-05: Category names no longer split mid-word in Add transaction

- **Fix:** on Android, a one-word category name wider than its tile in the Add transaction grid was split across two lines (for example "Transpor" / "t"). One-word names now stay on one line and shrink to fit (down to 70%). Names with spaces ("Food & Drink", "Bills & Utilities") still wrap between words onto two lines and shrink if a word still overflows.
- **Data:** none. `app/add-transaction.tsx` only.
- **Checks run:** mobile `tsc --noEmit` and ESLint clean.
- **Not verified:** on a native phone. `adjustsFontSizeToFit` has no effect on Expo web, so the browser can't show the fix. Needs a check in Expo Go or a new build on a narrow Android phone.

## 2026-11-01: Income outlook labels aligned, title before number

- **Chart labels line up:** ages above and years below are now drawn inside the chart (like the FIRE projection chart), centred on the start, the income ceiling ring and the end. Before, "2040" was a round decade tick drawn outside the chart, so it sat beside the ceiling (mid 2039) rather than on it.
- **Title, then number:** under the chart, "Now" then the pay, and "In {year}" then the pay and today's $. Ages moved onto the chart.
- **No odd icon:** the ceiling row lost its ring icon; it is a plain row like the others, reading "Predicted income ceiling at age X ({year})".
- **Data:** none. Presentation only (`IncomeChart.tsx`, `IncomeOutlookCard.tsx`). PRD rule 23, `PROJECT_BRIEF.md` and the README are updated.
- **Checks run:** `npm run test:salary` (15 passed), mobile `tsc --noEmit` and ESLint clean. On Expo web at a 380px column with the demo plan, the measured label centres match the ring (x 191.5 and 192 against 191.8) and the end labels stay inside the chart without clashing.
- **Not verified:** browser screenshots stalled, so the look was checked by measurement, not by eye. Light mode, hidden amounts and a native phone are unchecked.

## 2026-11-01: Dev server pinned to port 8081

- `npm run dev:mobile`, `npm start` and `npm run web` now pass `--port 8081`, so Metro no longer drifts to 8082 between runs. If 8081 is still taken, Expo asks before using another port. No app or data changes. Not run yet after the change.

## 2026-11-01: Income outlook figures on the chart, clearer wording

- **Chart carries the figures:** the separate Now and In {year} tiles are gone. The pay chart is taller, with a light fill, dots at both ends and round year ticks (2030, 2040...). Under its left end: pay now and "Now, age X". Under its right end: pay in the last working month, "In {year}, age X" and the today's $ figure.
- **Predicted income ceiling:** "Raises stop at 50" is now "Predicted income ceiling at age 50, in {year}", shown as a ring and dashed guide on the line plus a row with the pay then. The Edit plan field is renamed "Predicted income ceiling at age", with the help text "Your pay stops rising at this age. Leave it blank to keep raises until you stop working." The validation message now reads "Set the income ceiling age to a whole number from 18 to 100." and still opens the pay step.
- **Wording without hyphens or dashes:** "Pay after CPF now", "Yearly income now, with bonus", "Share of pay after CPF you invest" (non SG: "Share of pay you invest"), and a plainer (i) line.
- **Edit plan preview:** now shows the chart too; it still leaves out the investing share.
- **Narrow phones:** every row's label and figure stack the same way when they do not fit side by side.
- **Data:** `incomeOutlook` adds ages at both ends and the ceiling's pay, and puts the ceiling month on the line so the chart bends there. `IncomeSparkline` is replaced by `components/fire/IncomeChart.tsx`. No stored data or plan fields change, so there is no migration. The FIRE maths is unchanged.
- **Docs:** PRD rule 23, `PROJECT_BRIEF.md` and the README are updated.
- **Checks run:** `npm run test:salary` (15 passed), `tsc --noEmit` for mobile, `npm run typecheck:shared` and ESLint on the changed files are all clean. Checked in the browser (Expo web) in the Edit plan preview at full width and at 340px, dark mode.
- **Not verified:** the Planner card on a native phone, light mode, and privacy masking on the new layout.

## 2026-10-31: One colour family per category

- **New colours:** Bills (pink) and Entertainment (pastel orchid) looked alike, so each built-in category now has its own colour family:
  - Food orange #fe860b
  - Transport blue #268bfc
  - Shopping coral red #e5535c
  - Bills purple #ac84f9
  - Health sunny yellow #e5c226
  - Entertainment aqua #3ecce2
  - Travel green #40a449
  - Insurance pink #f587c3
  - Others stays slate.
- **Validator results:**
  - Neighbours: deltaE 20.9, and 15.8 colour-blind.
  - Every pair: at least 14.2 (orange and yellow), up from 13.9.
  - Dark card: all pass 3:1.
  - White card: as before, some fall below 3:1 and some sit above the lightness band, so labels stay beside every colour.
  - Icon glyphs on their tiles, 30% darker through `glyphColor`, keep at least 3.18:1 (yellow is the lowest).
- **Swatch picker:** the eight new colours, then slate, mint and periwinkle. Coral was dropped because it matched orange.
- **Data effect:** built-in categories on any earlier default, including both drafts below, move to the new colour on launch. Picked colours are kept.
- **Checks run:**
  - Shared vitest: 31 passed.
  - Web `sharedCategoryPalette.test.ts`: 3 passed.
  - test:store: 12 passed.
  - Shared typecheck passed.
- **Not verified:** native visual check in light and dark mode.

## 2026-10-31: Lively category colours

- **Colours:** the category set from the entry below was swapped for brighter, pastel-leaning colours with no brown, mustard or deep green:
  - Food orange #f2803a
  - Transport aqua #2ec4d6
  - Shopping sunny yellow #f0b92b
  - Bills pink #e8649b
  - Health blue #4a8cf0
  - Entertainment pastel orchid #f5a0d8
  - Travel leaf green #6cc04a
  - Insurance lavender #b47cf7
  - Others stays slate.
- **Separation (dataviz validator):**
  - Every pair, in any order: at least deltaE 13.9. The original set's closest pair was 7.1.
  - Neighbours: 25.0, and 13.0 colour-blind.
- **Trade-off (validator):**
  - The colours are lighter than its recommended band: yellow and orchid on white, most of them on dark.
  - On white, six fall below 3:1 contrast. On the dark card all pass 3:1.
  - Relief for this: charts keep category names and percentages beside every colour.
  - Icon glyphs on their pale tiles now use the new `glyphColor` (`constants/tokens.ts`), which draws them 30% darker on light cards so they keep at least 3.2:1. This applies to CategoryAvatar, the category sheet, the account list, the account sheet and the account delete sheet. Tiles, slices and dots keep the bright colour.
- **Swatch picker:** starts with the new eight, then slate, coral, mint and periwinkle. The darker purple, rose, sage and forest tones were removed.
- **Data effect:** built-in categories on any earlier default colour (including the first draft below) move to the new one on launch. Picked colours are kept.
- **Checks run:**
  - Shared vitest: 31 passed.
  - Web `sharedCategoryPalette.test.ts`: 3 passed.
  - test:store: 12 passed.
  - Shared and mobile typechecks passed.
  - ESLint on the six touched mobile files passed.
- **Not verified:** native visual check of Insights, Home's breakdown, the category grid and accounts in light and dark mode. Light slices next to the white card are the thing to look at.

## 2026-10-31: Clearly different category colours

- **New colours:** built-in expense categories have a new colour set (`CATEGORY_CHART_PALETTE` in `packages/shared`): Food orange, Transport cyan, Shopping mustard, Bills blue, Health raspberry, Entertainment lime, Travel purple, Insurance green. Others stays slate. Before, Food, Bills and Travel were all orange-ish, and Transport and Insurance were both blue.
- **Checks on the set:** it passes the dataviz palette validator on the light (#ffffff) and dark (#27282d) cards:
  - Neighbouring categories: normal-vision deltaE 21.5, colour-blind deltaE 10.5.
  - Every pair in any order: at least 13.2. The old set's closest pair was 7.1.
  - Contrast: at least 3:1.
- **Data effect:** on launch, built-in categories still wearing an earlier default colour (the first greens or the 4 Oct palette) move to the new colour. Colours people picked themselves are kept. No backend or migration.
- **Swatch picker:** it starts with the new eight. Four extra tones that looked like palette colours were dropped. A saved category or account that uses one keeps its colour; the picker just shows no swatch selected.
- **Shared code:** the web app's demo categories pick up the new colours, because they come from the same shared palette. Web's own swatch list is unchanged.
- **Checks run:**
  - New `packages/shared/tests/category-palette.test.ts`: the shared suite passed, 31 tests.
  - Web `sharedCategoryPalette.test.ts`: 3 passed.
  - test:store: 12 passed.
  - Shared and mobile typechecks passed.
- **Not verified:** native visual check of Insights, Home's breakdown and the category list.

## 2026-10-31: Wealth Debts section always shown, EF tag

- **Debts card always shows:** Wealth's Debts card now appears even with no debts, with its Add button and "Add a mortgage, loan or credit card." The hero's debts figure and bar still show only when there is a debt.
- **Separate add sheets:** the Debts Add button opens a debt-only sheet titled "Add a debt", with no tabs. The Assets Add sheet now switches between Asset and Contribution only. The + menu is unchanged: "Add debt" opens the debt-only sheet.
- **EF tag:** the Emergency fund tag in the asset list now reads "EF" instead of "Em.F".
- No data, maths or build changes. PRD rule 31 is updated.
- **Checks run:** mobile typecheck, ESLint on the three changed files, test:wealth (13 passed) and test:wealth-card (8 passed).
- **Not verified:** native visual check of the empty Debts card and both add sheets.

## 2026-10-30: Fewer numbers on the Home hero

- Home's hero now shows two figures: net worth and its change this month. It no longer shows the "Total assets / Debts" line, its (i), or the FI assets figure. All three stay on the Wealth hero.
- Tapping the net worth figure opens Wealth. Screen readers still read the figure, with the hint "Opens Wealth".
- The "Add current balance" and "Add your savings in Wealth" links are unchanged. No data, maths or build changes.
- Updated `PROJECT_BRIEF.md` (new Home hero bullet; FI assets is now on Wealth only) and PRD rule 32 (marked superseded).
- Checks run: mobile typecheck and ESLint on `components/home/HomeCards.tsx`. No tests cover this headline.
- Not verified: native visual check of the hero, including spacing when there is no monthly change.

## 2026-10-29: Income outlook follows the goal year

- The Income outlook now reads pay up to the goal date (the typed retirement or go-part-time month), not the hero's earliest realistic date. Its year now matches the timeline, the retirement budget and "Amount needed in {year}". Before, a Barista plan could show part-time in 2046 on the timeline but 2048 on this card.
- The column label is now "In {year}" for every FIRE type, in the Planner and in Edit plan.
- The card moved below "Monthly budget in retirement".
- The (i) is one short line instead of a three-item list.
- No maths, data or build changes. PRD rule 23, `PROJECT_BRIEF.md` and the README are updated. The brief's leftover "must be at least the current age" line for "Raises stop at age" is corrected, because that check was not added.
- Checks run: mobile typecheck, ESLint on the three changed files, and test:salary (15 passed).
- Not verified: native visual check of the moved card.

## 2026-10-29: Faster launch and Income outlook

- **Launch:** the full DouDou intro (about 3.25s) now plays only on the first launch, before the welcome. Later launches fade from the splash into Home in about 0.5s, and taps work during the fade (`LaunchScreen` `variant="quick"`). Reminder rescheduling waits until the intro is gone.
- **Launch, build effect:** the 7 fonts are now bundled through the `expo-font` plugin `fonts` array in `app.json`, so Android has them before the first frame. This needs a new dev or EAS build. On iOS, and in Expo Go, `useFonts` still loads them at runtime as before.
- **Launch, work removed:**
  - `lib/supabase.ts` now requires supabase-js and the URL polyfill on first use, so they no longer run at startup.
  - The store builds the demo dataset only when a slice is missing. A "Start fresh" dataset never fills a missing slice with demo records.
  - The first save after launch skips slices that match what was just read (`createRecordPersistence().prime`), instead of rewriting every record.
  - `withLinkedBalances` (shared) is now a single pass instead of dates × transactions. Its output is unchanged.
- **Income outlook replaces Salary outlook** in the Planner:
  - It compares Now with "At FIRE · {year}", using the hero's realistic date. That is "At part-time" for Barista FIRE and "At your goal" when the plan isn't on track yet.
  - The FIRE figure is pay in the last working month, in Actual $ with today's $ beneath. Today's $ uses the same base as the rest of the Planner (end of last month).
  - A small pay line marks where raises stop.
  - Below it: take-home after CPF (citizens and PRs only), yearly income incl. bonus, and the share of take-home invested.
  - The card is hidden when pay is 0. Edit plan shows a compact version, without the chart, under the bonus field, and it now includes the bonus.
- "Salary ceiling at age" is now "Raises stop at age". "Save 10% more" is now based on take-home pay, so it matches the card; previously it used gross pay plus bonus. The FIRE maths and stored plan fields are unchanged, so no migration is needed.
- **Checks run:**
  - Passed: mobile typecheck, shared typecheck and mobile lint.
  - Passed: test:salary (new `incomeOutlook` cases), test:store (new "no rewrite on relaunch" case), test:card, test:wealth-card, test:wealth, test:plan, test:currency, test:display, test:reminder and test:transaction-entry.
  - Passed: the shared vitest suite, including a new `linked-balances` equivalence test that checks the new balance code against the old algorithm on 200 random ledgers.
  - Failed: `npm run test:web` has 129 component render tests failing with `Cannot read properties of null (reading 'useRef')`. That looks like a duplicate React install, not these changes; web logic tests pass.
- **Not verified:**
  - Launch timing on a device or release APK.
  - The bundled-font effect, which needs a new build.
  - Native visual checks of the new card at narrow widths, dark mode and masked mode.

## 2026-10-28: Explain Salary outlook in its tooltip

- Updated app/fire-planner.tsx with three short tooltip lines explaining today's purchasing power, future monthly pay and the effect of inflation or a salary ceiling age. Existing visible labels, layout, calculations and stored inputs are unchanged.
- Reviewed the presentation from code: the three-row comparison is suitable; clearer buying-power and actual-pay labels with the year shown once are recommended for a later layout edit. Native visual checks were not run. No behavior tests were added for this copy-only change.
- Mobile typecheck and mobile lint passed.

## 2026-10-28: Prefill loan end dates and allow CPF balance edits

- Loan until now has an editable default 25 years from today or a future loan start, with a future-year placeholder instead of 1990. Changing an automatic loan start moves its automatic end; saved and manually entered end dates remain intact. The info button explains the assumption.
- OA, SA and MA can be edited after selecting Use my CPF balances, with the existing text and labels preserved. The first edit captures the visible balances for this plan only; Wealth records stay unchanged. Planner, CPF/home previews and DouDou use the edited figures after saving. Unedited plans still follow Wealth.
- Updated app/fire-plan-edit.tsx, components/ui/YearField.tsx, hooks/use-fire-plan.ts and hooks/use-ember.ts. Added components/fire/CpfBalanceFields.tsx and lib/plan-inputs.ts, plus input/control regressions under test:plan. Added optional mobile plan metadata cpfBalancesEdited, retained through device storage and encrypted backups; no shared contracts, web behavior, dependencies or backup format changes. Updated README and store restoration regression.
- Passed test:plan (6), test:salary (10), test:store (11), test:wealth (13), mobile typecheck and mobile lint. Checks cover future defaults, manual dates, editable CPF controls, zero balances, preserved labels, plan-only calculation inputs and restoration of edited CPF metadata.
- Native Android and iPhone visual, keyboard and narrow-width checks were not run. No release build.

## 2026-10-28: Default salary growth to Match inflation

- Set up plan now selects Match inflation for new plans and older plans without a saved salary choice or rate. Explicit saved choices and legacy rates, including zero raises, remain unchanged. Today's purchasing power stays level until any salary ceiling age; future pay follows inflation. The demo remains at 3% custom growth until age 50.
- Updated lib/salary-plan.ts, lib/salary-plan.test.ts, lib/salary-fields.test.mjs and README.md. No storage migration, dependency or build changes. This default can change CPF and FIRE projections for older plans with no salary assumptions.
- Passed salary tests (10), store regressions (11), mobile typecheck and mobile lint. Native checks were not run.

## 2026-10-28: Clean up Wealth and salary projections

- Removed Wealth hero captions, position and liability counts, and the Home missing-balance count chip. Partial net worth, balance-entry actions and individual Balance needed rows remain. Recent updates is hidden when empty; populated history and delete actions remain without the subtitle.
- The salary editor labels both values with the selected retirement year and removes its repeated assumptions summary, monthly amount ceiling and currency-basis controls. Salary ceiling at age freezes pay at that age; blank continues raises until retirement. Unchanged salary remains the default.
- Updated app/wealth.tsx, components/home/HomeCards.tsx, app/fire-plan-edit.tsx, components/fire/SalaryFields.tsx, lib/salary-plan.ts, lib/fire-buddy-store.tsx, hooks/use-ember.ts and lib/demo-refresh.ts. Mobile calculations ignore legacy amount ceilings, including CPF and previews; saving clears them. Shared engine and web behavior are unchanged. Untouched demo plans refresh to 3% raises until age 50 without an amount ceiling; edited demos remain intact. Updated mobile README and salary/store tests. No dependencies, backup-format changes or release build.
- Passed test:salary (10), test:store (11), test:wealth (13), mobile typecheck, shared typecheck and mobile lint. Coverage includes flat/inflation/custom pay, age plateaus, CPF salary-path consistency, legacy plans, untouched/edited demos, reloads and encrypted backup restoration. Source checks confirmed removed captions and controls are absent.
- Native Android and iPhone visual, keyboard and picker checks were not run; narrow phone layouts remain unverified.

## 2026-10-28: Simplify Salary outlook labels

- Updated app/fire-planner.tsx labels to "2054 in today's $" and "2054 in future's $", using the plan's retirement year. Removed the repeated salary assumptions line. Calculations and saved inputs are unchanged.
- Mobile typecheck passed. No behavior tests or native checks were run for this copy edit.

## 2026-10-28: Shorten salary copy and record the concise-copy rule

- Added a permanent product-copy rule to mobile AGENTS.md: keep new and updated feature text short, avoid repeated explanations, and distinguish salary from CPF contributions and payouts.
- Shortened Salary outlook to Now and two year-labelled figures for today's money and future dollars, with a Monthly pay before CPF subtitle in Singapore. Removed the repeated explanatory paragraph and the Gross monthly pay at retirement labels. Shortened the editor preview, salary controls and assumption summary. Changes cover app/fire-planner.tsx, app/fire-plan-edit.tsx, components/fire/SalaryFields.tsx and lib/salary-plan.ts. Calculations and saved data are unchanged.
- Nine salary tests, mobile typecheck and mobile lint passed. Native visual checks remain pending; no release build.

## 2026-10-28: Update the net worth definition

- Updated the shared Home and Wealth Net worth tooltip in lib/wealth-display.ts to "Value of your assets minus outstanding liabilities or debts." No calculation, data or build changes.
- Mobile typecheck passed. No behavior tests or native checks were needed for this copy edit.

## 2026-10-28: Make salary growth explicit and model salary plateaus

- Edit plan now offers Keep salary unchanged (the default), Match inflation and Custom increase. Custom growth requires an entered annual percentage. Growing salaries can have a monthly ceiling in today's money or fixed future dollars and an age when all nominal increases stop. Limits cannot reduce entered current pay. The salary outlook and editor show today's purchasing power separately from future-dollar pay, with active assumptions visible. Monthly investing retains its separate settings.
- Added lib/salary-plan.ts and components/fire/SalaryFields.tsx; updated app/fire-plan-edit.tsx, app/fire-planner.tsx, hooks/use-fire-plan.ts and hooks/use-ember.ts. The shared salary helper in packages/shared/src/retirement.ts applies the rate, ceiling and stopping age for the outlook and CPF. Draft CPF/home previews wait for valid salary settings. Optional salaryGrowth, salaryCeiling and salaryRaisesStopAge fields extend RetirementPlan in packages/shared/src/types.ts and survive device persistence and backup restoration without a database migration or dependency addition. Older non-mobile callers retain their existing fallback; no web or backend implementation was changed.
- Mobile plans with an entered legacy increment retain it. A missing increment now means no salary increases on mobile, which can lower projected CPF balances and change FIRE results from the earlier implicit inflation assumption. Reading a plan does not rewrite its stored fields; saving records the explicit choice.
- Updated mobile seeding and lib/demo-refresh.ts: the demo starts at 6,500 gross monthly pay, assumes 3% annual raises, caps pay at a fixed 9,000 in future dollars and stops raises at age 50. Untouched older demo plans receive these settings even during the same month. Edited demo plans and production records are preserved; the shared web demo remains unchanged. Updated PROJECT_BRIEF.md and mobile README.
- Passed 60 mobile Vitest tests covering salary defaults and controls, fixed and inflation-adjusted ceilings, stopping ages, CPF consistency, restored settings, demo refresh, store, wealth, card and currency regressions; passed all 27 shared tests, including existing salary regressions. Mobile, shared and web typechecks, mobile lint and tracked-file whitespace checks passed. No Android device was attached; native Android/iPhone pickers, keyboards, narrow layouts and visual acceptance remain pending. No release build or Play upload.

## 2026-10-28: Shorten the net worth explanation

- Removed "This can be negative" from the shared mobile Net worth tooltip in lib/wealth-display.ts. Home and Wealth now say "Everything you own, minus everything you owe." Calculations and saved records are unchanged.
- Investigated the preloaded salary projection: demo pay is 6,500, inflation is 3%, and annual salary increment is absent. The existing salary helper uses inflation when that field is blank, producing about 14,726 at age 60 from October 2026. Entering 0 keeps nominal pay flat. No salary assumptions, CPF projections or demo records were changed.
- Mobile typecheck passed. Verified the compound-growth figures directly with Node. No behavior tests or native device checks were run for the tooltip copy change.

## 2026-10-28: Separate net worth from FI assets and require confirmed balances

- Supersedes the inclusion rule in the earlier entry below. Home and Wealth keep Net worth as the headline, counting all active valued assets (including full property values, CPF and retirement accounts) less all debts, with negative results preserved. FI assets is a separate smaller figure with its own explanation. Include in FI changes only that selected asset total; existing selections and the retirement calculation engine remain intact. New property entries still default to FI off.
- Cash, bank and card accounts without an entered linked snapshot now say Balance needed, including unused accounts. Transactions alone never establish a confirmed opening balance. Explicit automatic balance exclusions are respected. The headline marks Partial net worth and provides Add current balance; no valued positions means an unavailable headline. Assets, debts and missing balances explain the partial total. Monthly changes are hidden unless both dates are complete. The planner's net worth display also marks incomplete totals and hides progress based on them; its projection, asset selections, access ages and repayment assumptions are unchanged.
- Current balance entry reuses dated snapshots and the linked cutoff so existing activity is included once. Explicit zero confirms zero, bank overdrafts retain their sign, and later transactions and same-day corrections update balances. Card principal repayments remain transfers. Unconfirmed cards use balance confirmation before editing saved debt details, without saving temporary row IDs or prefilling an assumed zero. DouDou uses the same dated selector and omits incomplete net worth before section selection and masking.
- Changed wealth-display.ts, fire-buddy-store.tsx, card-debt.ts, use-wealth.ts, use-ember.ts, HomeCards.tsx, WealthSheets.tsx, PositionRow.tsx, CardDebtSheet.tsx, AccountSheet.tsx, app/wealth.tsx and the planner's display. Added FiAssetsFigure.tsx and component balance-entry tests; extended total/card tests and test:wealth, and added the Expo alias to vitest.config.mjs. Updated the root PROJECT_BRIEF.md and mobile README. No production dependencies, backend API, web, persisted schema, inferred upgrade balances or inferred restored balances. Existing user records are retained; previously provisional totals can become unavailable or partial until balances are entered.
- Validation: focused real-store totals and DouDou masking, component entry, existing card-flow/provider, store and currency regression tests passed; card history tests passed. Mobile and shared typechecks and mobile lint passed. Native Android and iPhone screen, tooltip, narrow-width and keyboard interaction acceptance remains pending: no Android device was attached, and iPhone testing is unavailable here. No release build, Play upload or device acceptance claim.

## 2026-10-28: Make Wealth inclusion update net worth consistently

- Home and Wealth now calculate net worth from available assets plus property/restricted assets explicitly included in FI, less all debts. New property entries default to excluded; saved choices are preserved. Removed the zero floor so adding an asset also visibly updates a negative net worth. Total assets still includes all active assets, and monthly changes use the same inclusion rule at both dates.
- Added a Net worth tooltip beside its heading on Home and Wealth. Moved the inclusion explanation out of Total assets, renamed the asset switch to "Include in FI" and explained its effect. The tooltip states that liquid assets count, housing is excluded by default and the switch can include housing or restricted assets. DouDou's on-device net worth fact uses the same calculation before section selection and masking.
- Updated wealth-display.ts, use-wealth.ts, use-ember.ts, WealthSheets.tsx, HomeCards.tsx and app/wealth.tsx; added wealth-totals.test.mjs and test:wealth, replaced the old zero-floor assertion, and documented the rule in README. No record migration, dependencies, backend or web changes. Existing balances and asset inclusion flags are retained; displayed totals can change to reflect the corrected rule.
- Passed four real-provider Wealth total tests covering negative balances, property opt-in/value edits/reload/opt-out, restricted assets/archive and monthly changes; eight existing card-flow tests; 20 currency/privacy tests; three display/account-order tests; mobile typecheck, lint and whitespace checks. Native tooltip layout and physical-phone interaction remain unverified. No release build or Play upload.

## 2026-10-28: Lighten the DouDou chat copy

- Removed the account-currency explanation and the masking/identifier paragraph from the chat screen. Replaced the topic-specific subtitle with "Big questions? Let’s chat.", shortened the welcome to "Your money buddy, one question at a time." and made the active composer prompt "What’s on your mind?" for every country. Kept a short educational-use footer.
- Changed app/ember.tsx only, plus this log. Consent, privacy controls, country-aware starter questions, calculations and chat behavior remain unchanged. No data, dependency or build configuration changes.
- Mobile typecheck, lint and whitespace checks passed. Native phone rendering remains unverified; no behavior tests or release build were needed for this copy edit.

## 2026-10-28: Align the phone firewall rule with the local Supabase port

- Found that the existing private-network Windows Firewall rule still allowed the old Supabase API port 54321 after the local service moved to 28021. Computer-local health checks did not detect this incoming phone connection blocker.
- Updated the existing FireBuddy Metro and Supabase development rule with Windows administrator approval to allow TCP 8081 and 28021 on private networks. No app code, records, credentials or production configuration changed.
- Read back the enabled inbound private-network rule and port filter to confirm 8081 and 28021. Isolated anonymous authentication, consent and profile checks returned HTTP 200, with temporary account cleanup returning 204. Physical iPhone access and chat streaming still require a device retry. No app unit tests or release build were run for this operating-system configuration change.

## 2026-10-27: Restore local DouDou connectivity for phone testing

- Diagnosed Windows excluding TCP ports 54314–54413, which included the local Supabase API/database ports. The gateway appeared healthy inside Docker but had no published authentication endpoint; restarting its process or network endpoint did not restore the mapping. CLI startup then confirmed the database port bind was forbidden by Windows.
- Moved this project's local Supabase API/database/utility ports from 543xx to available 280xx ports in supabase/config.toml. Updated only the local Supabase URLs in mobile .env.local and backend .env, retaining credentials. Restored the local stack through Supabase's data-preserving backup/start workflow, reloaded backend configuration and restarted Expo on LAN port 8081 so phones receive the new URL. Updated mobile README and .env.example with API 28021 and the Android USB forward command. App logic, mobile records, authentication rules and production endpoints are unchanged.
- Verified Supabase authentication health and backend health over 192.168.1.27 return HTTP 200. An isolated temporary anonymous session successfully called the consent/profile PUT and authenticated profile GET (both 200), then was deleted through the backend account endpoint (204). The iOS development bundle also returned HTTP 200, Supabase configuration parsed successfully and tracked-file whitespace checks passed. No keys, tokens or financial records were logged. No app unit tests were run because application code did not change. Native iPhone access and answer streaming still require a device retry after reloading Expo Go. No release build or Play upload was performed.

## 2026-10-26: Require a transaction category

- Add/Edit now requires Amount, Account and Category for both expenses and income. Remove the optional category label, retain an explicit choice on a second tap, and keep new entries unselected until the user chooses. Existing uncategorised records are unchanged, but editing or duplicating one requires a category before saving.
- Extend validation scrolling to the category grid after Amount and Account are complete. Missing Category closes the account list, dismisses the keyboard and announces its validation message. Updated add-transaction.tsx, transaction-entry.ts, use-transaction-validation-focus.ts and their tests.
- All 16 transaction-entry/dropdown/focus tests, mobile typecheck, lint and tracked-file whitespace checks passed. Physical phone interaction remains unverified. No data migration, dependency or release build changes.

## 2026-10-26: Return Save validation to the missing required field

- Saving from the bottom of Add/Edit now scrolls to the first invalid required field. Amount takes priority and receives input focus when both amount and account are missing. If only Account is missing, dismiss the keyboard, scroll to its field and expand the inline choices. Existing error messages stay visible and are announced for accessibility.
- Added use-transaction-validation-focus.ts, connected its scroll/input refs and measured field positions in add-transaction.tsx, and extended test:transaction-entry with six redirect regression tests. Redirects wait for validation layout and cancel when superseded or the screen unmounts. No records, save rules, dependencies or data formats change.
- All 13 transaction-entry/dropdown/focus tests, mobile typecheck, lint and tracked-file whitespace checks passed. Physical phone scrolling and keyboard animation remain unverified. No release build or Play upload was performed.

## 2026-10-26: Keep the account dropdown arrow visible in both states

- AccountDropdown now renders a separate down chevron when closed and up chevron while accounts are visible. Pin the indicator to the right edge in a contrasting area and reserve text space so long labels cannot push it outside the field. This replaces SVG rotation; tapping the field still expands/collapses choices inline.
- Updated AccountDropdown.tsx and its interaction test to check down/up states, selection collapse and manual collapse/reopen. All seven transaction-entry/dropdown tests, mobile typecheck, lint and tracked-file whitespace checks passed. Native rendering remains unverified. No data, dependencies or release build changes.

## 2026-10-26: One foreign amount with an automatic account-currency estimate

- Add/Edit now has one amount input in the selected currency, defaulting to the setup currency. A 15 MYR entry stays 15 MYR, with a small grey estimated SGD equivalent beside it (wrapping below on narrow layouts). Removed charged/received, original-amount and manual transaction-rate controls. Account selection remains inline and required; all other entry defaults remain intact. The recurring editor uses the same single-input conversion behavior.
- Added a conversion hook and a Frankfurter daily reference-rate client. Only currency codes are requested over HTTPS, without entered amounts, dates, descriptions, IDs or authentication. Conversion uses the shared decimal maths on the phone. Requests are shared; fresh public rates are cached for 24 hours, with a maximum seven-day offline fallback and an eight-second network timeout. Failed lookups preserve the visible input and require Retry before saving a foreign entry. Backdated new entries use the current estimate, not a historical quote.
- Store the original amount/currency and the account equivalent using existing fields, so Insights, balances, CSV and backups use the existing account-currency path. Reopening an existing foreign edit/duplicate keeps the saved exact equivalent without a lookup; editing its amount reuses the saved conversion. Unchanged saved amounts and fixed recurring copies are never automatically repriced. No record migration, API key or production dependency was added.
- Updated Add transaction, ForeignAmountFields, RecurringSheet, transaction-entry helpers, the new use-transaction-amount hook and exchange-rates client/tests, mobile README and test:currency script. Updated PROJECT_BRIEF.md, docs/PRIVACY.md and the phone privacy notice to disclose this requested exception to the earlier no-network-with-AI-off direction. Bumped the phone legal version to 2026-10-26, so existing installs use the existing updated-terms notice.
- Passed 20 currency/rate/entry tests, seven account-entry/dropdown tests, nine storage tests and eight Wealth card tests, plus mobile typecheck/lint, shared typecheck and tracked-file whitespace checks. Live currency-pair HTTP smoke returned a valid MYR/SGD quote. Tests cover saved originals, Insights equivalents, stale responses, offline/cache failures, timeout/retry, rate validation and setup-currency entry making no rate request. Native keyboard, visual/narrow-phone and end-to-end live-provider saving remain unverified. No release build or Play upload was performed.

## 2026-10-26: Preserve the amount while editing and choosing currency

- Stop clearing the main amount when transaction currency changes. Reselecting the current currency also preserves saved foreign metadata. Edit/duplicate routes initialise from their source once if the record arrives after the screen mounts, without resetting later user edits.
- Changed add-transaction.tsx, ForeignAmountFields.tsx and its regression test. Five currency tests, seven transaction entry/dropdown tests, mobile typecheck, lint and tracked-file whitespace checks passed. Native editing/reload verification remains unverified. No record migrations, dependencies, release build or Play upload.
- The requested removal of conversion controls is pending clarification of whether currency means the setup currency or a separate currency for each transaction. Existing account-currency totals are not silently relabelled or converted.

## 2026-10-26: Make the account dropdown clearer

- Updated AccountDropdown with a compact outlined field and a larger, higher-contrast chevron in a fixed area on the right. The arrow rotates when expanded. The inline choices have their own outline beneath the field, and the list no longer grows to fill unused space. Account selection and required-field rules are unchanged.
- Seven transaction entry/dropdown tests, mobile typecheck, lint and component whitespace checks passed. Native visual and narrow-phone checks remain unverified. No data format changes, dependencies, release build or Play upload.

## 2026-10-26: Simplify currency selection and transaction entry

- Remove explanatory paragraphs from the currency selection/settings screens and the reporting rate helper text, retaining currency choices, rate input, timestamp and validation errors.
- Put amount first and account directly beneath it in Add transaction. Entering an amount reveals a scrollable inline account dropdown without opening a modal or interrupting typing. Choosing an account collapses it. Credit cards retain their existing order and Add account remains available at the end.
- New transactions no longer preselect an account or category. Amount and an existing account are the only fields requiring user input; date defaults to today, category can be left empty or deselected, and description/tags/repeating stay optional. Existing edit/duplicate values are retained. Optional foreign amounts and repeat schedules still validate when used. Shared/web validation and record formats are unchanged; no dependencies or migrations were added.
- Changed the transaction route, added AccountDropdown and mobile transaction-entry helpers, updated currency components, and added the mobile test:transaction-entry script. Seven entry/dropdown tests, four currency tests and eight Wealth card tests passed. Mobile typecheck, lint and tracked-file whitespace checks passed. The first dropdown test attempt exposed an unresolved test alias; relative component imports corrected it and the rerun passed.
- Native visual verification, narrow-phone layout and keyboard interaction remain unverified because no emulator was open. No release build or Play upload was performed.

## 2026-10-25: Prevent Expo Go notification startup crash

- Check Expo's native Expo Go marker before loading the reminder notification module, retaining the existing store client and web guards. This prevents the missing ExpoTopicSubscriptionModule startup error when executionEnvironment alone does not identify Expo Go. Reminders remain disabled in Expo Go and available in native development and release builds. No record formats, stored reminder preferences or dependencies change.
- Added runtime regression checks for Expo Go reporting bare, the store client fallback, Android/iOS native builds and web. All six reminder tests, mobile typecheck and mobile lint passed. Physical phone reload and native reminder delivery remain unverified. No native release build or Play upload was performed.

## 2026-10-25: Match Expo Go SDK 58

- Upgrade mobile to Expo 58.0.19 with its supported Expo modules, React 19.3, React Native 0.88 and native libraries so the project matches Expo Go 58. Add Expo Sharing's required config plugin. Align root React development dependencies to remove duplicate React installations; web retains its declared dependencies.
- Adapt native component refs to instance types, update custom tab presses to Router's emitter/navigateToTab API, and replace removed InteractionManager scheduling with animation frames. The tour continues retrying measurement while Home settles. Device record formats are unchanged.
- Checks passed: mobile typecheck, mobile lint without warnings, Expo dependency compatibility, Expo Doctor (20/20), Android production JavaScript export, two reminder tests and nine storage tests. The first storage run timed out starting its worker during bundling; the retry passed. Export reported an existing @noble/hashes export fallback warning. npm reported nine dependency audit findings, not remediated in this compatibility change.
- Physical Expo Go launch, navigation and welcome tour remain unverified. Local generated Android files were not regenerated; native development/release builds need SDK 58 regeneration before building. No APK/AAB, EAS build or Play upload was performed.

## 2026-10-25: Foreign transactions and reporting currency

- Add foreign income and expenses with an original amount/currency and an authoritative account charge or receipt. Choose an actual charged amount or a manual exchange rate with its direction shown. Both amounts survive edits, duplication, fixed recurring copies, backup and CSV; returning to account currency removes foreign metadata without losing the charged amount. Recurring entry explains that saved amounts remain fixed until updated.
- Establish one fixed account currency during welcome. Existing datasets and old restored backups ask for confirmation, proposing the previously selected currency and explaining the old relabelling behavior. Numeric values are preserved; old Wealth currency labels align to the confirmed account currency. Country changes are separate.
- Profile now offers reporting currency and a positive manual account-to-reporting rate, saved with its update time in the financial dataset. Summary totals and chart money labels convert for display and show an estimate notice. Calculation inputs, transaction entries and account balances stay in account currency. Returning to account currency uses one. Hidden amount mode covers original, account and reporting amounts; the FIRE chart hides while amounts are hidden. DouDou calculations and restored monetary facts use account currency and no new raw data or foreign metadata is sent.
- Decimal integer conversion uses explicit ISO currency precision and half up rounding, rejecting invalid/nonpositive inputs, overflow and transaction conversions rounding to zero. No rate service, network calls or production dependencies were added. Modern backups restore currency settings and are persisted before reporting success; malformed settings fail before replacement. Mobile CSV replaces the fixed SGD heading with explicit account currency and appends original details/effective rate, with matching repayment columns. Existing web/backend export behavior is retained.
- Verification passed: shared tests (27), mobile foreign entry/privacy tests (4), persistence/restart/restore tests (9), Wealth card tests (8), card balance/repayment CSV tests (8), Wealth display tests (4), and reminders (2). Shared and mobile typechecks and mobile lint passed. New `npm run test:currency --workspace=@firebuddy/mobile` covers both input methods for foreign income/expense, switching and clearing currency, invalid rates and hidden amounts. Store tests include legacy confirmation, modern/old backup restore and report changes leaving stored records/balances unchanged.
- No Android device was attached, so native narrow layouts, physical offline operation and manual native save/reload remain unverified. No release build or publishing was performed.

## 2026-10-25: Reduce record saving and shell render work

- Save only changed record collections after hydration. Adding a transaction writes the transaction collection instead of serialising and writing all twelve stored values. Storage keys and file formats are unchanged.
- Queue writes and resets in order, write the full replacement dataset after clearing, and retry all collections on the next edit after a failed or partial storage operation. Backup restore and existing Wealth card hydration remain supported.
- Separate loading/toast status from the record context so record edits do not rerender the shell through that subscription, and toast changes do not rerender record consumers. Move the daily reminder subscription into its own component and index account/category lookups by ID.
- Added `npm run test:store --workspace=@firebuddy/mobile`: seven checks cover changed writes, skipped history serialisation, render isolation, reload, backup restore/reset, delayed write ordering and failure recovery. All seven passed, along with the eight Wealth card checks and two reminder checks. Mobile typecheck and lint passed.
- These checks verify less work and persistence correctness, not frame rate or perceived latency on a phone. A physical Android release profile and navigation/save smoke remain unverified. No release build or Play upload was performed.

## 2026-10-20: Build the corrected Wealth card flow

- The owner resumed Android builds after verifying the Wealth card correction. EAS completed production version code `10`, build `0ade88e5-12c5-4cc4-b387-878e64591696`. The signed bundle is saved at `release/firebuddy-1.0.0-10.aab` and has not been uploaded to Play Console.
- Verified bundle validity, package name, version code `10`, API `36`, SHA-256 file hash, and the existing upload certificate. The built JavaScript contains the Wealth card account migration marker. Prior flow, balance, typecheck, and lint results remain applicable; no source changes were made for this build. A fresh native install was not checked in this turn.

## 2026-10-20: Fix Wealth-created cards missing from Add transaction

- Corrected the underlying save flow: adding a credit card in Wealth now saves its transaction account and linked debt together. The earlier picker ordering change did not fix this missing account record.
- Existing active Wealth credit cards are paired with transaction accounts when local records load or a backup restores. A matching unused card account is reused; otherwise a new card account is created. Debt IDs, dated balances, and purchase history are preserved. Same-name bank accounts and separate debts are kept distinct, and other loans and archived entries are left alone.
- Removed the card-only **Not linked** option because unlinking a card would make it unavailable as the same transaction account again. Cash balances retain their separate-money option.
- Verified eight store and provider integration checks with `npm run test:wealth-card`, including Wealth save to transaction picker, a purchase increasing the same debt, persistence and reload, legacy repair, matching account reuse, and backup restore. The seven existing card balance tests, mobile typecheck, and lint also passed. No browser or native app surface was available for a visual check.
- No build was requested or run for this correction. Version code 9 does not contain it. Further builds are on hold until the owner requests one.

## 2026-10-20: Make credit cards easy to find when adding a transaction

- The Add transaction account picker now puts saved credit card accounts first and shows an account type icon and label on every option. Other accounts remain selectable in their prior order. The saved transaction account default is unchanged.
- The picker already included all saved accounts in its data source. This change makes a newly appended card visible near the top and distinguishes it from bank and cash accounts. A Wealth debt without a linked credit card account is still a manual debt, not a transaction account.
- Picker ordering test, mobile typecheck, and lint passed. The version code 8 Play bundle was built before this change and must be replaced for this UI fix to ship.
- EAS built replacement Android version code 9. The downloaded `.aab` passed bundle validation and signature checks; its manifest has the expected package and API 36 target. EAS archives this monorepo from the repository root, so the ignore rules were also placed at the root. A fresh archive inspection confirmed future archives exclude prior `.aab` files while retaining the mobile app and shared package.

## 2026-10-19: Credit cards, net worth display, and account selection

- Credit card accounts appear as debts in Wealth and remain selectable when adding transactions. Purchases increase the card amount owed, credits and repayments reduce it, and a repayment also reduces the paying cash or bank account. Repayments are transfers rather than income or expenses, appear in activity and Transactions, and are included in filters, CSV, local storage, and encrypted backups. Existing debt and card records are preserved. A card can start with an opening amount owed, and dated balance corrections are available.
- Net worth shown on Home, Wealth, and FIRE Planner stops at zero when debts exceed assets. Debt amounts in Wealth are shown as positive amounts owed. The underlying balance calculation still subtracts debt, so repayment accounting and monthly change retain their actual values.
- The Add transaction sheet now starts with the account from the most recently saved manual transaction. It falls back to the account default and keeps an account the user selects while the sheet is open. Automatic recurring copies do not change this choice.
- The card debt sheet now has a pencil beside **Amount owed**. It opens the dated balance editor in place of the former full width **Correct amount owed** button.
- The shared country picker no longer shows the “Singapore gets CPF, SRS and HDB tools” help text.
- Native notification configuration now uses the transparent white DouDou icon with a gold tint on Android and explicitly uses the FireBuddy app icon on iOS. Icon appearance still needs confirmation in freshly installed native builds.

Checks recorded during this work: card balance tests, reminder tests, shared tests and typecheck, mobile typecheck and lint, and recent account/net worth display tests passed. An earlier Android debug build was installed for inspection. A browser surface was unavailable in the later UI check, so the narrow layout and fresh native notification icons remain unverified.

## 2026-10-19: Play upload preparation

- Set Android compile and target API to 36 in the Expo build configuration. Built a signed production Android App Bundle with EAS as app version `1.0.0`, version code `8`, and downloaded it to the ignored `release/` folder.
- Added this change log, a mobile agent note to keep it updated, and `PLAY_RELEASE.md` with the build details, verification, and Play Console handoff. Updated the mobile README and kept release bundles out of Git and future EAS archives.
- The bundle passed `bundletool validate`; package name, version code, target API, file hash, and upload signature were checked. Play Console upload and a fresh install from a testing track remain to be done.

## Release handoff

See [PLAY_RELEASE.md](PLAY_RELEASE.md) for the current Google Play preparation status and upload steps. Update both files after a release build or Play Console action.
