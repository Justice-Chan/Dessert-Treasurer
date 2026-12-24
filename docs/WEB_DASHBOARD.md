# Web dashboard: status and handover

Officers sign in with Google, submit reimbursement claims with receipt photos and follow their review; the treasurer reviews claims, pays them and keeps the books on the web. This note records what is built, how to deploy it, the decisions behind it and what remains.

Live site: <https://justice-chan.github.io/Dessert-Treasurer/>

## Parts

| Part | Location | Hosted on |
| --- | --- | --- |
| Dashboard (plain HTML/CSS/JS, no build step; scripts load in order, `main.js` last) | `web/` | GitHub Pages, deployed by `.github/workflows/deploy-pages.yml` on pushes that touch `web/` |
| Backend (`Code.js` handles requests; `Sheet`, `Claims`, `Review`, `Ledger`, `Report`, `Sync`, `Backup` by feature) | `backend/*.js`, `backend/appsscript.json` | Google Apps Script web app, runs as the deploying account |
| Data | Google Sheet (tabs: 權限表, 報帳申請, 操作紀錄) and a Drive folder holding receipts, monthly backups and the shared ledger `甜點社帳本.json` | The deploying account's Google Drive |
| Desktop app | `frontend/`, `src-tauri/` | The treasurer's computer; rebuild after app changes with `npm run update:mac` |

The dashboard posts `{action, idToken, payload}` to the backend. The backend verifies the Google ID token (cached by its hash until it expires) and checks the position in 權限表 on every call, from a copy kept five minutes (someone not in it is looked up again, so additions apply at once; removals and position changes within five minutes); the page hides controls only for convenience. The desktop app calls `syncLedger` with `SYNC_SECRET` instead.

Script Properties on the Apps Script project: `OAUTH_CLIENT_ID`, `SHEET_ID`, `DRIVE_FOLDER_ID` (the parent folder: receipts go into `YYYY-MM/activity（第N堂）` by purchase month, sessions counted per semester), `SYNC_SECRET` (at least 32 random characters). `LEDGER_FOLDER_ID` (optional) is the folder for the shared ledger, the monthly reports and `備份`; without it they go in `DRIVE_FOLDER_ID`. `LEDGER_FILE_ID` is written by the script when the app first uploads its books, and `BACKUP_FOLDER_ID` when the monthly backup first finds or makes `備份` (or when `checkSetup` runs), so that folder can be renamed or moved afterwards. `NOTICE_SENT_AT` is when the daily claim email last ran. Run `checkSetup` in the Apps Script editor to diagnose a wrong value or a missing backup schedule.

## Run and deploy

Preview the dashboard at `http://localhost:8080/` and the desktop app's UI at `/app/`, both read from disk:

```bash
node scripts/dev-server.mjs
```

Google sign-in works locally only from an origin listed on the OAuth client. `npm run check:web` parses every dashboard and backend file, `npm run test:backend` runs the backend's unit tests in Node, and `npm run test:ui` runs the app's and the dashboard's browser tests (`tests/web.spec.mjs` serves `web/` at `/dashboard/` with a stand-in backend); CI runs all three.

Deploy the backend (needs `backend/.clasp.json`, copied from `.clasp.json.example`, and a `clasp login`):

```bash
cd backend && clasp push --force && clasp create-deployment -i <deployment id from web/config.js> -d "<what changed>"
```

Reusing the deployment id keeps the URL in `web/config.js` valid. Pushing to `main` deploys the dashboard. When a change adds an OAuth scope to `appsscript.json`, run any function in the editor once to grant it, or the web app fails until then. On a new deployment, run `setupMonthlyBackup`, `setupMonthlyReport` and `setupDailyNotice` once each to schedule the backup, the report and the daily claim email.

Secrets never enter the repo: `.clasp.json`, `.clasprc.json` and `client_secret*.json` are git-ignored. `web/config.js` holds only the public OAuth client id and backend URL.

## Decisions

- Statuses match the app: 待審核, 已核准, 已付款, 退回. Expense categories live only in `CATEGORIES` in `backend/Code.js`: the web form reads them and the app takes them on each sync. 其他 accepts custom text.
- Withdrawal: the applicant (own claims) or the treasurer (any claim) may withdraw while a claim is 待審核 or 退回. The claim goes to the ledger's trash with its row first, then the row is deleted and receipts go to the Drive trash; a row stays in 操作紀錄.
- The treasurer can move a claim to any status on the web. Choosing 已付款 asks for a date and account and records the payment in the ledger; moving a paid claim to another status removes that payment; if the ledger refuses (a locked month), the Sheet row is put back. A payment recorded in the app sets the Sheet to 已付款 on the next sync, and one taken back in the app returns the row to the claim's status.
- 權限表 columns: email, position (職位), name, note. Position 總務 has the treasurer's rights; any other position (活動, 教學…) is an officer, shown in the drawer and used by the review filter. An empty position means no access. The note is for people only. Claims from people no longer listed are filed under 已離任.
- Shared ledger: entries, claims with payments, accounts, payees, reconciliations, locked months and the trash live in one JSON file in Drive, read and written by the web (treasurer only) and the app. People, activities and settings stay in the app. Every write raises a version. The app uploads its changes record by record, each with the record as it last agreed with the cloud; a record the web changed meanwhile keeps the web's version (with its payment entries, for a claim), and every other change goes in. A whole copy goes up only on the first upload, or after a change was left unsent when the app closed, and is refused if the cloud moved on. Reads merge the claims Sheet in; withdrawing a claim moves it to the trash at once. The treasurer's 垃圾桶 page on the web restores trashed entries and claims; a withdrawn claim gets its Sheet row back and its receipts out of the Drive trash, which only the web can do. The overview totals are worked out from the ledger and kept for five minutes, cleared by any change to the ledger or the claims; nothing is copied into the Sheet. The Sheet holds name, Gmail and position only.
- The app keeps a link to each receipt and does not download photos.
- No bank details are collected.
- Sign-in lasts for the tab: the Google ID token is kept in sessionStorage until it expires (one hour), then Google's auto sign-in renews it. Signing out clears it and turns auto sign-in off. On a reload the page's data is requested alongside `whoami` rather than after it (except the claim form, which needs the categories).
- Receipts are optional, for small purchases with no receipt or only a paper slip.
- The claim form makes the claim's id when it opens, so sending it again after a lost reply finds the saved claim instead of filing it twice.
- A trigger copies the whole Sheet and the shared ledger into `備份` at 03:00 on the 1st of each month and keeps the newest twelve copies of each; older ones go to the Drive trash. Nothing in the Sheet is cleared.
- Applicants can edit everything on their own claims in any status, the activity and receipts included, except the amount once 已付款. An approved or rejected claim returns to 待審核; a paid one keeps its status. Changing the activity moves the receipts into the new activity folder of the claim's month, and the applicant is told how many could not move; removed receipts go to the Drive trash. Each edit carries an id made when the form opens, so a retry after a lost reply returns the saved result (kept six hours) instead of adding receipts twice. The ledger takes the edits, except the amount of a paid claim, and keeps a paid claim's expense in the same category.
- Every claim names an activity. The form lists the activity folders of the purchase month and the month before, grouped by month; 其他 creates a new folder in the purchase month named 泡芙實作課（第一堂）, the session counted over the semester. Receipts go into the chosen folder, whose id the claim keeps in 活動資料夾 id, so renaming the folder in Drive does not lose it; claims sent before that column existed find their folder by name. Before the daily email, `followActivityNames` gives claims their folder's current name (the ledger follows on its next merge) and fills in the folder id of older claims whose folder still has their name. The column's header is added the first time a claim is written. The list is cached for five minutes and cleared when an activity is created, so a folder added by hand in Drive can take that long to appear.
- The app syncs when it opens, after each change, when its window regains focus and on demand. Changes made offline stay marked and upload on the next sync. The overview shows when the ledger last changed and, for the treasurer, how many claims await review.
- Merging the Sheet: the web decides 待審核, 已核准 and 退回; a claim becomes paid only with a payment, which has a date and an account. A paid claim ignores later web status changes, and one marked 已付款 on the Sheet without a payment is flagged for one. Claim ids must be UUIDs, and the app runs under a content security policy. A claim in the ledger's trash is not taken again. An unpaid claim deleted straight from the Sheet goes to the trash; a paid one stays. The secret is stored in the app's data file and stripped from backups.
- The review list is loaded whole once and filtered by status and position in the browser; opening it again draws the last copy at once while a fresh one loads.
- Every request logs `action ms outcome` (e.g. `getLedger 1830 ms ok`), shown per run on the Apps Script Executions page, to find slow actions.
- The treasurer has no My claims page: their own claims show as 本人 in the review list, with a 修改 button on the detail page.
- At 21:00 each day, `dailyNotice` emails everyone holding 總務 in 權限表 the claims waiting for review that were sent or edited since its last run, with the number waiting in all; a day with none sends nothing, and a treasurer's own claims are left out. One email a day at most, so a burst of claims after an activity is one message.
- At noon on the 1st, `monthlyReport` saves the month just ended as 甜點社N月月結報表.pdf in the ledger folder, with the same figures and tables as the app's 月結報表. Running it again replaces that month's report.
- The web's 記帳 page shows a month's entries and the figures the backend works out for it (month-end balance per account, income, expense, and the date up to which the books are locked), so the page applies no accounting rules of its own. Its search covers every month and matches a claim payment by its claim's activity too. It adds, edits or deletes entries; deleted ones go to the app's trash. Locking months and reconciling stay in the app.

## Status

| Phase | State |
| --- | --- |
| 0 Technical validation | Done |
| 1 Officer side: sign-in, submit, list, withdraw | Live, tested on a phone |
| 2 Treasurer side: review, set any status, withdraw, view receipts, position filter, filtered total | Live, tested with real claims |
| Redesign: overview first, side navigation, light and dark themes, ASCII landing art | Live; phone performance of the landing animation not yet confirmed |
| 3 App sync | Live, synced against the real Sheet |
| Activity folders, receipts optional, sign-in kept per tab | Live, tested with real claims and officers |
| Claim editing: any field, activity and receipts | Live; amount and folder moves tested |
| 4 Handover guide, monthly backup | Done; officers check the site and message each other |
| Daily claim email to the treasurer | Live, scheduled at 21:00 |
| 5 Shared cloud ledger: web 記帳 page and payments on the web | Live, synced with the app |
| Monthly PDF report and ledger backups | Live |

## Remaining work

- **Trial run.** A week of real use by a few officers, collecting what feels slow or unclear.
- **Yearly archive (later).** Move paid claims of a past school year to another tab or Sheet once the list grows.

The handover guide for the next treasurer is [HANDOVER.md](HANDOVER.md).

## Open items

- The backend, Sheet and OAuth client belong to a personal Google account. Move them to a club account before real use: redeploy, then update `web/config.js` and the OAuth client's authorised origins.
- The shared Drive folder is owned by a former officer's personal account. Run `driveInventory` in the editor (read-only) to see which items the deploying account owns, which can be moved keeping their ids, and which belong to someone else and are used by claims (★).
- The landing animation is drawn in the browser each frame; if it stutters on older phones, lower the phone detail in `cakeScene()` in `web/art.js`.
- The favicon is a stand-in cut from the club logo; replace it with a simpler drawing that reads at 32px.
