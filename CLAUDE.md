# Dessert Treasurer

The treasurer's books for a university dessert club. Three parts share one cloud ledger:

- `frontend/` + `src-tauri/`: the desktop app (Tauri). Local data in SQLite, one row per record.
- `web/`: the web dashboard on GitHub Pages (claims for officers, review, 記帳 and 垃圾桶 for the treasurer). Deploys itself on push of `web/**`.
- `backend/`: Apps Script, deployed with clasp. All `.gs` files share one global scope, so a function name used twice silently overrides (e.g. `previousMonth` is in Report.js).

Docs: `docs/ARCHITECTURE.md`, `docs/WEB_DASHBOARD.md` (backend, Script Properties, data model), `docs/DEVELOPMENT.md`, `docs/HANDOVER.md`, `docs/CHANGELOG.md`.

## Commands

Node and cargo are not on the default PATH:

```bash
export PATH="$HOME/.local/share/fnm/node-versions/v24.21.0/installation/bin:$HOME/.cargo/bin:$PATH"
```

- `npx playwright test`: app (`tests/app.spec.mjs`) and web (`tests/web.spec.mjs`, mocked backend) UI tests
- `npm run test:backend`: backend unit tests in a Node VM with stand-ins for Google services
- `npm run check:web`: syntax check of `web/` and `backend/`
- `npm run test:build`; Rust: `cargo test`, `cargo fmt`, `cargo clippy` in `src-tauri/`
- Preview: `.claude/launch.json` config `dev` on port 8080; web at `/`, app at `/app/`. 1380x880 is the app's window size.
- README screenshots: `node scripts/readme-screenshots.mjs` with the dev server running.

Deploy the backend (only when the user asks):

```bash
cd backend && clasp push --force && clasp create-deployment -i AKfycbxV8KaQFw1Om6_t4p0XyyizwN48v08IuVWtLDaNQeh7ZKMA_KlkwROfHKIrnagdJM7a -d "<what changed>"
```

`clasp push` does not remove a file deleted locally; check with `clasp pull` into a scratch copy. Functions are run by hand in the Apps Script editor (`clasp run` is not set up).

## Working here

- Ask before commit, push or deploy. Small backend changes stay in git; deploy for bigger ones.
- UI text is Traditional Chinese (Taiwan). Code, comments and commit messages are English and short.
- Add user-facing changes to the Unreleased section of `docs/CHANGELOG.md`.
- Run the tests for every part a change touches; a backend action the web calls needs a test in `tests/backend.mjs`.
- When editing with a script, assert each replaced text occurs once: a repeated snippet once broke `getLedger`.
