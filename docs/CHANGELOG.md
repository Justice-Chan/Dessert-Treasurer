# Changelog

All notable user-facing changes are recorded here.

## Unreleased

- Reloading the web loads the page's data alongside sign-in instead of after it, one request sooner.
- The review list switches status filters without a new request, and coming back from a claim shows the list at once while it refreshes.
- The backend logs each request's action, time and outcome on the Apps Script Executions page.
- Renaming an activity folder in Drive renames the activity on its claims and in the ledger, at the daily 21:00 run; older claims get their folder id then too.
- `driveInventory`, run by hand in the Apps Script editor, lists who owns the receipt and ledger folders' contents before moving them to another account. It changes nothing.
- The treasurer gets one email a day at 21:00 listing claims waiting for review that were sent or edited since the last one, and none on a day without new claims. Run `setupDailyNotice` once after deploying.
- Changing a claim's activity tells the applicant when some receipts could not move to the new folder.
- Moving a paid claim to another status puts the sheet row back if the ledger refuses, so the two stay in step.
- Saving a claim edit again after a lost reply no longer adds its receipts twice.
- Claims keep their activity folder's id (new 活動資料夾 id column), so new receipts still find the folder after it is renamed in Drive.
- Sending a claim again after a lost reply no longer files it twice: the form makes the claim's id when it opens.
- 權限表 is kept for five minutes instead of read on every call; someone just added can still sign in at once.
- Creating a new activity folder lists the semester's other months outside the lock, so claims sent at the same time wait less.
- After editing their own claim, the treasurer's detail page fetches that one claim instead of the whole list.
- A claim paid in the app shows 已付款 to its applicant after the next sync; a payment taken back in the app sets the claim's status back on the web.
- Withdrawing a claim saves it to the ledger's trash before deleting its sheet row, so a failed ledger write no longer loses the row.
- The web has a 垃圾桶 for the treasurer: entries deleted and claims withdrawn, on the web or in the app, can be restored for 30 days. A withdrawn claim returns with its sheet row and its receipts; the app's 垃圾桶 points to the web for those.
- Claims have an 活動 field in the app, chosen from the app's activities or typed. Web claims carry the activity they were filed under; the 報銷 list shows it under the category, and searches and the claims CSV include it.
- The web claim form lists the activities of the purchase date's month and the month before, grouped by month, and receipts are filed under that month's folder instead of the month the claim was sent.
- New activity folders are named 泡芙實作課（第一堂）, （第二堂）…, counting sessions over the semester (Aug–Jan, Feb–Jul). The old 01_ folder names are no longer read.
- The web claim form has a short 怎麼填？ guide for officers.
- Writing the cloud ledger no longer checks that the file sits in LEDGER_FOLDER_ID, one Drive call fewer per write.
- The app's claim 活動 list offers the web's activity folders of this month and last month first, so both sides use the same names.
- Claims sent before the new folder names were renamed to their folder's new name (a one-time script, since removed).
- 總覽's latest records show only the rows that fit whole beside the month card.
- `scripts/readme-screenshots.mjs` retakes the README screenshots from made-up records.
- The web's 記帳 page has a search covering every month, which also finds a claim payment by its claim's activity; it shows the count and net of what it found, and claim payments show who was paid and the activity instead of receipt links.
- A claim payment's expense notes the claim's activity (甲｜活動：杜拜巧克力｜receipt), in the app and on the web, so CSV and PDF reports show it too; existing payments take it on the next sync.
- The copy kept when data moved to one row per record (state-before-records.json) is deleted 30 days after it was written.
- The monthly backup remembers its folder by id, so renaming or moving 備份 in Drive no longer starts a second folder.
- 記帳's search also finds a claim payment by its claim's activity, applicant and note, and the row names the activity under the category (報銷付款 · 甲 · 杜拜巧克力).

## 0.3.0 - 2026-11-28

### Web dashboard and cloud ledger

- Officers submit claims on the web dashboard (Google sign-in) with an activity and optional receipt photos, and can edit their claims until paid; the treasurer reviews, sets any status and records payments there.
- The books (entries, claims, accounts, payees, reconciliations, locked months, trash) live in a shared cloud ledger on Google Drive. The app syncs when it opens, after each change, when its window regains focus and from 同步雲端帳本, uploading record by record: a record the web changed meanwhile keeps the web's version. People, activities and settings stay in the app.
- The web has a 記帳 page for the treasurer, with figures worked out by the backend. Expense categories are edited in one place in the backend and reach the app on each sync.
- On the 1st, the backend copies the claims sheet and the ledger into 備份 (twelve of each kept) and saves last month's 月結報表 as a PDF beside the ledger.

### Pages

- 總覽 shows each account's balance; the latest records beside the month's 收入 / 支出 / 淨額 with 支出分類 bars; and a 待辦 row (claims to review or pay, activity fees owed, last month not yet locked) whose items open the page that settles them.
- 記帳 and 報銷 share one layout: figures and filters in a side column beside the list, with records added and edited in dialogs. 記帳 shows a month (‹ ›) or a date range; its 收入 / 支出 / 淨額 filter by type, and a search without a range covers every month. 報銷 counts claims by status, which filters the list. Rows show dates as 11/22 and keep actions in a 刪除 button or an 操作 menu.
- 對帳 shows accounts as cards with the current balance and payees as a short table, both edited in dialogs; account numbers copy on a click. 月結對帳 fills every account of a month at once, allows 鎖定月份 only when all match, and keeps a history with a print button per month.
- 人員 leads with the lists; people and activities are edited in dialogs. Activity rosters use a switch for attending and a tag for paid, filter by their status figures, take batch 已繳 / 未繳 / 參加 from 標記為, and drop manual drag ordering. A linked sheet syncs from ＋ 新增人員 and 名單操作.
- The backup page (資料管理) shows the automatic backup's time and folder, exports a full JSON backup or CSV reports to a chosen folder, and restores after showing what a file holds and saving the current books first. 清空資料 is on the trash page; 載入範例 is gone; categories moved into 設定.
- Colours carry one meaning each: expenses in ink with a minus sign, income in teal-green, waiting items in amber, and red only for deleting, errors and reconciliation differences. Lists sit in their card with one line under the header.

### Data safety

- Quitting writes a full backup (甜點社帳務自動備份_MM-DD.json) to a chosen folder, Google Drive for desktop by default, only when the books changed.
- Data is stored one record per row and only changes are saved. Existing data moves over on first launch, after a copy is kept as state-before-records.json.
- If the saved data cannot be read at launch, the app opens read-only: nothing is saved or synced, so an empty book cannot overwrite the real one or the cloud ledger.
- macOS packages are ad-hoc signed; the window no longer flashes dark while loading.

## 0.2.2

- Replaced the activity roster's visible payment-time field with editable transfer-account last five digits; payment times remain stored for automatic paid-participant ordering.
- Added configurable spreadsheet headers for transfer-account suffixes and included the values in full backups.
- Preserved existing account suffixes and payment timestamps when their columns are absent from an activity import.
- Imports match names that carry a department and grade label, such as "外文119 黃小明".
- Import previews list each skipped row and the reason; a name shared by several people is no longer matched by guesswork.
- Activity rosters list unpaid participants first and return to the top after a payment change.
- Grouped actions into dropdown menus: 資料管理 (sample data, clear data), 名單操作 (import, unpaid list) and 連線管理 (sync, disconnect).
- Tables keep focus and scroll position when an unrelated change is saved.
- Imports split grades written without digits, such as "資工二 黃小明", into department and name.
- Closing the window waits briefly so the last change is saved.
- New built-in import header aliases apply after an update unless removed in Settings.

## 0.2.1 (Unreleased)

- Added Windows x64 installer configuration and a manual CI build workflow for internal previews; Windows device acceptance testing is still required.
- Replaced macOS-specific spreadsheet downloads and external-link commands with shared cross-platform implementations.
- Moved spreadsheet link downloads off the UI thread and retained bounded HTTPS downloads.
- Spreadsheet import for people and activity attendance, including public spreadsheet links and optional startup synchronization.
- Editable import-header synonyms in Settings.
- Faster initial view rendering and improved activity roster management.
- Prevented import settings from removing all name or student ID header synonyms.

## 0.2.0 - 2026-09-20

- Tauri macOS App with local SQLite storage and attachment management.
- Income, expense, reimbursement, reconciliation, people and activity fee workflows.
- JSON full backup, readable CSV export, 30-day trash and attachment previews.
- Monthly reconciliation report with macOS PDF print support.
- Playwright coverage for key bookkeeping, reimbursement, trash and report workflows.
