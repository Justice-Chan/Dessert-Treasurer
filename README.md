<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="96" height="96" alt="Dessert Treasurer app icon" />
</p>

<h1 align="center">Dessert Treasurer</h1>

<p align="center">
  Club finances, from the first receipt to the monthly close.<br />
  A desktop app for bookkeeping, reimbursements, and activity fees, sharing its books with a web dashboard.
</p>

<p align="center">
  <a href="https://github.com/Justice-Chan/Dessert-Treasurer/releases/download/v0.2.2/Dessert.Treasurer_0.2.2_aarch64.dmg"><img src="https://img.shields.io/badge/Download-macOS-355E4B?style=for-the-badge&amp;logo=apple&amp;logoColor=white" alt="Download Dessert Treasurer 0.2.2 for macOS" /></a>
  <a href="https://github.com/Justice-Chan/Dessert-Treasurer/releases/download/v0.2.2/Dessert.Treasurer_0.2.2_x64-setup.exe"><img src="https://img.shields.io/badge/Download-Windows%20x64-806529?style=for-the-badge&amp;logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0NDggNTEyIj48IS0tISBGb250IEF3ZXNvbWUgRnJlZSA2LjcuMiBieSBAZm9udGF3ZXNvbWUgLSBodHRwczovL2ZvbnRhd2Vzb21lLmNvbSBMaWNlbnNlIC0gaHR0cHM6Ly9mb250YXdlc29tZS5jb20vbGljZW5zZS9mcmVlIChJY29uczogQ0MgQlkgNC4wLCBGb250czogU0lMIE9GTCAxLjEsIENvZGU6IE1JVCBMaWNlbnNlKSBDb3B5cmlnaHQgMjAyNCBGb250aWNvbnMsIEluYy4gLS0%2BPHBhdGggZmlsbD0id2hpdGUiIGQ9Ik0wIDkzLjdsMTgzLjYtMjUuM3YxNzcuNEgwVjkzLjd6bTAgMzI0LjZsMTgzLjYgMjUuM1YyNjguNEgwdjE0OS45em0yMDMuOCAyOEw0NDggNDgwVjI2OC40SDIwMy44djE3Ny45em0wLTM4MC42djE4MC4xSDQ0OFYzMkwyMDMuOCA2NS43eiIvPjwvc3ZnPg%3D%3D" alt="Download Dessert Treasurer 0.2.2 Windows x64 preview installer" /></a>
  <a href="docs/USER_GUIDE.md"><img src="https://img.shields.io/badge/Guide-Installation-45515A?style=for-the-badge" alt="Read the user guide" /></a>
</p>

<p align="center">
  macOS 13+ / Apple Silicon &middot; Windows 11 x64 preview &middot; Traditional Chinese interface<br />
  <a href="#features">Features</a> &middot;
  <a href="#getting-started">Getting started</a> &middot;
  <a href="#data-and-backups">Data and backups</a> &middot;
  <a href="#web-dashboard">Web dashboard</a> &middot;
  <a href="#development">Development</a>
</p>

> **[! IMPORTANT !]**<br>
> **Unsigned builds:** The app is not signed with an Apple Developer ID and has not been notarized by Apple. macOS downloads may be blocked or reported as damaged; Windows may show an unknown-publisher warning since the installer is unsigned. See the [User guide](docs/USER_GUIDE.md) for installation instructions.<br>
> **Downloads are version 0.2.2:** Both buttons download installers from the same [Pre-release](https://github.com/Justice-Chan/Dessert-Treasurer/releases/tag/v0.2.2), with the Windows [SHA-256 checksum file](https://github.com/Justice-Chan/Dessert-Treasurer/releases/download/v0.2.2/Dessert.Treasurer_0.2.2_x64-setup.exe.sha256) and installation notes. The source is at 0.3.0 (cloud ledger, new overview), which has no installer yet; see the [Changelog](docs/CHANGELOG.md).

## At a Glance

Designed for student club treasurers: record a purchase, pay an officer's claim, follow up on activity fees, check account balances, and close the month without juggling spreadsheets. Officers submit claims on the web; the books are shared between the web and the app, and people and activities stay on the treasurer's computer.

<p align="center">
  <img width="1000" alt="Overview: account balances, latest records, the month's income and expense, and to-dos" src="docs/images/overview.png" />
</p>

<p align="center">
  <img width="49%" alt="Ledger: the month's figures and filters beside the list" src="docs/images/ledger.png" />
  <img width="49%" alt="Claims: counts by status and filters beside the list" src="docs/images/claims.png" />
</p>


## Features

| Area | What you can do |
| --- | --- |
| **Overview** | See every account's balance, the latest records, the month's income and expense by category, and what is waiting: claims to review or pay, unpaid activity fees, an unlocked month. |
| **Bookkeeping** | Record income and expenses month by month or over a date range, by category and account. Search covers every month. |
| **Reimbursements** | Claims submitted on the web arrive with their receipt links; review, pay, or revoke them, or add one by hand. |
| **Cloud ledger** | Entries, claims, accounts and reconciliations sync record by record with the web dashboard; changes made offline upload later. |
| **Accounts and reports** | Manage cash and bank accounts and payees, reconcile every account at month-end, lock the month, and print the monthly report. |
| **People and activities** | Keep member details, track attendance and fees with a switch and a paid tag, mark several people at once, and export unpaid lists. |
| **Spreadsheet imports** | Import Excel, OpenDocument, CSV, or TSV files, or connect a public spreadsheet link with optional startup synchronization. |
| **Import matching** | Recognize columns in any order with editable synonyms. Match registered people by name or student ID, skip duplicates, and fill missing details. |
| **Backups and recovery** | A full backup on quit to a folder of your choice, monthly cloud backups, JSON and CSV exports, restore with a safety copy, and a 30-day Trash. |

## Getting Started

### Install on macOS

1. Download the DMG using the macOS button above. Version notes are available on [Releases](https://github.com/Justice-Chan/Dessert-Treasurer/releases).
2. Open the DMG and drag `Dessert Treasurer.app` to **Applications**.
3. Open the app from Applications.

If macOS blocks the app, follow the [User guide](docs/USER_GUIDE.md#if-macos-blocks-the-app). Only apply its workaround to a download you trust.

### Windows preview

1. Download the Windows installer using the button above.
2. Download its checksum file from the Pre-release and verify the installer before running it.
3. Run the `-setup.exe` installer and open the app from the Start menu.

The preview targets Windows 11 x64 (Intel/AMD). It shares the macOS app's source code and full-backup format. Installation, native interactions, cross-platform restore and PDF output have not completed real-device acceptance testing. Read the [Windows installation guidance](docs/USER_GUIDE.md#windows-preview) before using the preview.

### Set up your club

1. In **Settings**, enter the cloud ledger URL and sync key from the backend administrator. The first sync uploads this computer's books or brings down the cloud copy.
2. Open **Reconciliation** and add the club's cash and bank accounts with their opening balances.
3. Add income and expenses in **Ledger** as they occur, here or on the web.
4. Pay approved claims in **Claims**; officers submit them on the web.
5. Add members in **People**, then create an activity before recording participation and payments.
6. At the end of each month, reconcile every account in **Reconciliation** and lock the month.

### Find the right workspace

| When you need to... | Use this area |
| --- | --- |
| Record a club payment or expense | **Ledger** |
| Track a receipt and reimbursement | **Claims** |
| Check a cash or bank balance | **Reconciliation** |
| Add members and import a roster | **People** |
| Track attendance and activity fees | **People > Activities** |
| Recover a recently deleted record | **Trash** |
| See what needs attention | **Overview** |
| Protect or move your records | **Backup** (export and restore) |
| Connect to the cloud ledger | **Settings** |

## Data and Backups

The app keeps everything in a local SQLite store. The books (entries, claims, accounts, payees, reconciliations, locked months, trash) also live in a cloud ledger on the club's Google Drive, shared with the web dashboard; people, activities and settings stay on the computer. Cloud receipt links open externally.

- Quitting the app writes a full backup to a chosen folder, such as Google Drive for desktop, keeping the latest.
- The backend copies the cloud ledger and the claims sheet into a backup folder on the 1st of each month and keeps twelve of each.
- Export a full JSON backup before moving computers. Restoring shows what a file holds and saves the current data first.
- If the local data cannot be read, the app opens read-only, so an empty book never overwrites the real one.
- Deleted records stay in Trash for 30 days. Permanently deleted records and attachments cannot be recovered.

For storage locations, recovery and moving computers, read the [User guide](docs/USER_GUIDE.md#local-data-and-attachments).

## Web dashboard

Officers sign in with Google at <https://justice-chan.github.io/Dessert-Treasurer/>, submit claims with receipt photos, and follow their review. The treasurer reviews and pays claims and keeps the books there too. A Google Apps Script backend keeps the claims sheet, receipts, the cloud ledger, monthly backups and a monthly PDF report. Deployment and design notes are in [Web dashboard](docs/WEB_DASHBOARD.md); the next treasurer's checklist is in [Handover](docs/HANDOVER.md).

## Development

Built with **Tauri 2, Rust, SQLite, and HTML/CSS/JavaScript**; the web dashboard is plain HTML/CSS/JavaScript on GitHub Pages with a **Google Apps Script** backend. CI runs checks on macOS and Windows; a manual workflow produces Windows installers.

Start with the [development environment guide](docs/DEVELOPMENT.md) for tool setup and the [architecture guide](docs/ARCHITECTURE.md) for the source map.

<details>
<summary><strong>Repository layout</strong></summary>

```text
frontend/     Desktop app interface, styles, and JavaScript organized by feature
src-tauri/    Rust, SQLite, and Tauri native code
web/          Web dashboard (GitHub Pages)
backend/      Apps Script backend: claims, cloud ledger, reports, backups
assets/       Reusable app icon source files
tests/        Build checks, backend unit tests, and Playwright UI tests
scripts/      Build, signing, installation, and local test-server helpers
docs/         Guides, screenshots, and release documentation
dist/         Generated frontend output (not committed)
```

See [Architecture](docs/ARCHITECTURE.md) for the source map and build flow. Edit files in `frontend/`, not the generated files in `dist/`.

</details>

## Documentation

| Guide | Purpose |
| --- | --- |
| [User guide](docs/USER_GUIDE.md) | Install on macOS or Windows, find stored data, and manage backups and recovery. |
| [Development](docs/DEVELOPMENT.md) | Set up tools, run tests, build installers, and prepare releases. |
| [Architecture](docs/ARCHITECTURE.md) | Navigate the frontend, native code, and build flow. |
| [Web dashboard](docs/WEB_DASHBOARD.md) | Status, deployment and decisions for the web dashboard and its backend. |
| [Handover](docs/HANDOVER.md) | For the next treasurer, in Chinese: the parts of the system, handover day, the monthly routine and troubleshooting. |
| [Changelog](docs/CHANGELOG.md) | Review changes between versions. |

For bugs and suggestions, [open an issue](https://github.com/Justice-Chan/Dessert-Treasurer/issues). Do not include real financial records, member details, or backups. Read [Contributing](docs/CONTRIBUTING.md) before opening a pull request; report security or data-safety concerns privately through [Security](docs/SECURITY.md).

## License

No open-source license has been granted for this repository. Public source access does not grant permission to reuse or redistribute the code. Contact the maintainer for permission.
