// Unit tests for the Apps Script backend. The files run in one Node context, as Apps Script runs
// them in one global scope, with small stand-ins for the Google services they touch.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { createContext, runInContext } from "node:vm";

const backend = new URL("../backend/", import.meta.url);

// A Drive-like folder: children are listed through hasNext/next iterators.
function folder(name, id = name, children = []) {
  return {
    trashed: false,
    created: [],
    getName: () => name,
    getId: () => id,
    isTrashed() { return this.trashed; },
    getFolders: () => iterate(children),
    getFoldersByName: (wanted) => iterate(children.filter((child) => child.getName() === wanted)),
    createFolder(childName) {
      const child = folder(childName, `new-${childName}`);
      children.push(child);
      this.created.push(childName);
      return child;
    }
  };
}

function iterate(items) {
  let index = 0;
  return { hasNext: () => index < items.length, next: () => items[index++] };
}

async function loadBackend({ month = folder("2026-11"), others = [], secret = "s".repeat(32) } = {}) {
  const root = folder("receipts", "root", [month, ...others]);
  const cache = new Map();
  let uuidCount = 0;
  const context = createContext({
    console,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (name) => ({ SYNC_SECRET: secret, DRIVE_FOLDER_ID: "root" })[name] || null }) },
    DriveApp: { getFolderById: () => root },
    CacheService: { getScriptCache: () => ({ get: (key) => cache.get(key) ?? null, put: (key, value) => cache.set(key, value), remove: (key) => cache.delete(key) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (text) => ({ setMimeType: () => JSON.parse(text) }) },
    Utilities: {
      getUuid: () => `uuid-${(uuidCount += 1)}`,
      formatDate: (date, zone, pattern) => {
        const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date).split("-");
        return pattern.replace("yyyy", y).replace("MM", m).replace("dd", d);
      }
    }
  });
  const files = (await readdir(backend)).filter((name) => name.endsWith(".js")).sort();
  for (const name of files) runInContext(await readFile(new URL(name, backend), "utf8"), context, { filename: name });
  return { run: (code) => runInContext(code, context), month, cache };
}

const claim = (extra = {}) => ({ date: "2026-11-01", amount: 320, parent: "食材與耗材", child: "乳品", vendor: "", description: "", ...extra });

test("claims are validated before they are saved", async () => {
  const { run } = await loadBackend();
  const validate = run("validateClaim");
  assert.equal(validate(claim()).amount, 320);
  assert.throws(() => validate(claim({ date: "2099-01-01" })), /未來/);
  assert.throws(() => validate(claim({ amount: 3.5 })), /整數/);
  assert.throws(() => validate(claim({ parent: "其他" })), /自訂/);
});

test("cells that would start a formula are kept as text", async () => {
  const { run } = await loadBackend();
  const safeCell = run("safeCell");
  assert.equal(safeCell("=SUM(A1)"), "'=SUM(A1)");
  assert.equal(safeCell("-5"), "'-5");
  assert.equal(safeCell("全聯"), "全聯");
});

test("folders named with a session show it in Chinese numerals", async () => {
  const month = folder("2026-11", "m", [folder("泡芙實作課（第十二堂）"), folder("泡芙實作課(第2堂)"), folder("野餐")]);
  const { run } = await loadBackend({ month });
  const labels = Array.from(run("activityFolders")(month), (item) => [item.name, item.session, item.label].join("|"));
  assert.deepEqual(labels, ["泡芙實作課|2|泡芙實作課（第二堂）", "泡芙實作課|12|泡芙實作課（第十二堂）", "野餐|0|野餐"]);
  assert.deepEqual(Array.from(run("semesterMonths")("2027-01")), ["2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01"]);
  assert.deepEqual(Array.from(run("semesterMonths")("2027-02")), ["2027-02", "2027-03", "2027-04", "2027-05", "2027-06", "2027-07"]);
});

test("a typed activity is the next session of the semester and clears the cached list", async () => {
  const month = folder("2026-11", "m", [folder("野餐（第一堂）"), folder("野餐（第二堂）")]);
  const { run, cache } = await loadBackend({ month });
  cache.set("activities:2026-11", "[]");
  assert.equal(run("resolveActivity")({ activityName: "野餐（第九堂）" }, "2026-11").label, "野餐（第三堂）");
  assert.equal(run("resolveActivity")({ activityName: "餅乾" }, "2026-11").label, "餅乾（第一堂）");
  assert.deepEqual([...month.created], ["野餐（第三堂）", "餅乾（第一堂）"]);
  assert.equal(cache.has("activities:2026-11"), false);
});

test("an activity id from another month is refused", async () => {
  const { run } = await loadBackend({ month: folder("2026-11", "m", [folder("野餐（第一堂）", "a1")]) });
  assert.throws(() => run("resolveActivity")({ activityId: "elsewhere" }, "2026-11"), /不存在/);
});

test("the claim form lists the month and the month before, and either month's activity can be picked", async () => {
  const before = folder("2026-10", "m10", [folder("萬聖節（第一堂）", "a10")]);
  const { run } = await loadBackend({ month: folder("2026-11", "m11", [folder("野餐（第一堂）", "a11")]), others: [before] });
  const listed = Array.from(run("listActivities")({}, { month: "2026-11" }), (item) => `${item.month} ${item.label}`);
  assert.deepEqual(listed, ["2026-11 野餐（第一堂）", "2026-10 萬聖節（第一堂）"]);
  assert.equal(run("resolveActivity")({ activityId: "a10" }, "2026-11").label, "萬聖節（第一堂）");
  assert.equal(run("monthBefore")("2027-01"), "2026-12");
});

test("the sync secret must match exactly", async () => {
  const { run } = await loadBackend();
  const verify = run("verifySyncSecret");
  assert.doesNotThrow(() => verify("s".repeat(32)));
  assert.throws(() => verify("s".repeat(31)), /金鑰/);
  assert.throws(() => verify(undefined), /金鑰/);
});

test("an unknown action is refused before any sign-in check", async () => {
  const { run } = await loadBackend();
  const reply = run("doPost")({ postData: { contents: JSON.stringify({ action: "dropTables" }) } });
  assert.equal(reply.ok, false);
  assert.equal(reply.error.code, "bad_request");
});

test("each request logs its action, time and outcome", async () => {
  const { run } = await loadBackend();
  const logged = run(`(() => { const logged = []; console = { ...console, log: (line) => logged.push(line) }; return logged; })()`);
  run("doPost")({ postData: { contents: JSON.stringify({ action: "dropTables" }) } });
  run("doPost")({ postData: { contents: "not json" } });
  assert.match(logged[0], /^dropTables \d+ ms bad_request$/);
  assert.match(logged[1], /^\? \d+ ms bad_request$/);
});

// ---- Shared ledger ----

// Values made inside the context have its own prototypes, so compare plain copies.
const plain = (value) => JSON.parse(JSON.stringify(value));
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const sheetClaim = (n, status, extra = {}) => ({
  id: id(n), status, date: "2026-11-02", amount: 450, parent: "食材與耗材", child: "乳品", activity: "社課",
  vendor: "", description: "", reviewNote: "", applicantEmail: `p${n}@example.com`, applicantName: `幹部${n}`, receiptLinks: [], ...extra
});
const emptyLedger = () => ({
  entries: [], claims: [], trash: [], reconciliations: [], payees: [], lockedMonths: [],
  accounts: [{ id: "cash", name: "現金", type: "cash", openingDate: "2026-01-01", openingBalance: 1000 }]
});

// Keeps the ledger file and the claims sheet in memory.
async function loadLedgerBackend(sheet = [], withdrawn = []) {
  const backend = await loadBackend();
  const store = { doc: null, sheet, withdrawn, statuses: [] };
  backend.run("(store) => { globalThis.store = store; }")(store);
  backend.run(`
    readLedger = () => store.doc && JSON.parse(JSON.stringify(store.doc));
    writeLedger = (ledger, version) => (store.doc = JSON.parse(JSON.stringify({ version, savedAt: "now", ledger })));
    sheetClaims = () => store.sheet;
    dataRows = () => store.sheet.map((claim) => { const row = []; row[COL["id"]] = claim.id; row[COL["狀態"]] = claim.status; return row; });
    setSheetStatus = (index, status) => { store.statuses.push([store.sheet[index].id, status]); store.sheet[index].status = status; };
    appendLog = () => {};
  `);
  const treasurer = { email: "t@example.com", role: "treasurer" };
  return { ...backend, store, call: (name, payload) => JSON.parse(JSON.stringify(backend.run(name)(treasurer, payload))) };
}

test("the sheet's claims are merged into the ledger", async () => {
  const { run } = await loadBackend();
  const ledger = emptyLedger();
  ledger.claims.push(
    { id: id(2), source: "web", status: "pending", amount: 100 },
    { id: id(3), source: "web", status: "paid", amount: 450, parent: "食材與耗材", child: "乳品", title: "乳品" }
  );
  ledger.entries.push({ id: "e3", claimId: id(3), type: "expense", amount: 450, parent: "食材與耗材", child: "乳品" });
  ledger.trash.push({ id: "t", kind: "claim", record: { id: id(5) } });
  const remote = [sheetClaim(2, "已付款", { amount: 520 }), sheetClaim(3, "已核准", { amount: 999, child: "包材" }), sheetClaim(4, "待審核"), sheetClaim(5, "待審核")];
  assert.equal(run("mergeSheetClaims")(ledger, remote), true);
  const byId = Object.fromEntries(ledger.claims.map((claim) => [claim.id, claim]));
  assert.deepEqual(plain(Object.keys(byId).sort()), [id(2), id(3), id(4)]);
  // Marked paid on the web only: still approved, with a reminder to record the payment.
  assert.equal(byId[id(2)].status, "approved");
  assert.equal(byId[id(2)].webPaid, true);
  assert.equal(byId[id(2)].amount, 520);
  // Paid here: keeps amount and status, follows the category, and so does its expense.
  assert.equal(byId[id(3)].amount, 450);
  assert.equal(byId[id(3)].status, "paid");
  assert.equal(ledger.entries[0].child, "包材");
  assert.equal(run("mergeSheetClaims")(ledger, remote), false);
  // Deleted from the sheet while unpaid: to the trash.
  run("mergeSheetClaims")(ledger, remote.slice(0, 2));
  assert.deepEqual(plain(ledger.trash.map((item) => item.record.id)), [id(5), id(4)]);
});

test("the overview totals follow the app's rules", async () => {
  const { run } = await loadBackend();
  const ledger = emptyLedger();
  ledger.entries.push(
    { id: "a", type: "income", amount: 300, date: "2026-11-03", accountId: "cash", parent: "社費與會費" },
    { id: "b", type: "expense", amount: 50, date: "2026-11-04", accountId: "cash", parent: "行政庶務" },
    { id: "c", type: "expense", amount: 70, date: "2026-11-05", accountId: "cash", claimId: id(9) }
  );
  ledger.claims.push({ id: id(8), status: "pending", amount: 200, date: "2026-11-01", parent: "食材與耗材" });
  const rows = Object.fromEntries(Array.from(run("summaryRows")(ledger, "2026-11"), (row) => [row.label, row.amount]));
  assert.equal(rows["帳面餘額"], 1250);
  assert.equal(rows["本月收入"], 300);
  assert.equal(rows["本月支出"], 250);
  assert.equal(rows["待處理報銷"], 200);
  assert.equal(rows["食材與耗材"], 200);
});

test("the app's upload is refused when the cloud ledger moved on", async () => {
  const { run, store } = await loadLedgerBackend([sheetClaim(1, "待審核")]);
  const sync = (payload) => JSON.parse(JSON.stringify(run("syncLedger")(payload)));
  assert.equal(sync({}).ledger, null);
  const first = sync({ baseVersion: 0, ledger: emptyLedger() });
  assert.equal(first.version, 1);
  assert.equal(first.ledger.claims[0].id, id(1));
  const stale = sync({ baseVersion: 0, ledger: { ...emptyLedger(), lockedMonths: ["2026-10"] } });
  assert.equal(stale.conflict, true);
  assert.deepEqual(plain(store.doc.ledger.lockedMonths), []);
  assert.equal(sync({ baseVersion: 1, ledger: { ...first.ledger, lockedMonths: ["2026-10"] } }).version, 2);
  assert.deepEqual(plain(store.doc.ledger.lockedMonths), ["2026-10"]);
});

test("a payment recorded in the app reaches the sheet, and taking it back there undoes it", async () => {
  const { run, store } = await loadLedgerBackend([sheetClaim(1, "已核准"), sheetClaim(2, "已付款")]);
  const sync = (payload) => plain(run("syncLedger")(payload));
  const first = sync({ baseVersion: 0, ledger: emptyLedger() });
  // Marked 已付款 by hand with no payment: left for the treasurer to record.
  assert.deepEqual(plain(store.statuses), []);
  const approved = first.ledger.claims.find((item) => item.id === id(1));
  const paid = { ...approved, status: "paid", paymentDate: "2026-11-05", paymentAccountId: "cash" };
  sync({ baseVersion: 1, patch: { records: { claims: [{ id: id(1), base: approved, next: paid }] } } });
  assert.deepEqual(plain(store.statuses), [[id(1), "已付款"]]);
  sync({ baseVersion: 2, patch: { records: { claims: [{ id: id(1), base: paid, next: { ...approved, status: "pending" } }] } } });
  assert.deepEqual(plain(store.statuses), [[id(1), "已付款"], [id(1), "待審核"]]);
  assert.equal(store.doc.ledger.claims.find((item) => item.id === id(1)).status, "pending");
  assert.equal(store.doc.ledger.claims.find((item) => item.id === id(2)).webPaid, true);
});

test("a withdrawal keeps its sheet row when the ledger cannot take the claim", async () => {
  const { run } = await loadBackend();
  const calls = run(`(() => {
    const calls = [];
    const row = []; row[COL["id"]] = "c1"; row[COL["申請人 email"]] = "p@example.com"; row[COL["狀態"]] = STATUS_PENDING;
    dataRows = () => [row];
    tab = () => ({ deleteRow: (n) => calls.push("deleteRow " + n) });
    appendLog = () => calls.push("log");
    trashWithdrawnClaim = () => { calls.push("ledger"); if (globalThis.failLedger) throw new Error("too big"); };
    return calls;
  })()`);
  const officer = { email: "p@example.com", role: "officer" };
  run("globalThis.failLedger = true");
  assert.throws(() => run("withdrawRequest")(officer, { id: "c1" }), /too big/);
  assert.deepEqual(plain(calls), ["ledger"]);
  run("globalThis.failLedger = false");
  run("withdrawRequest")(officer, { id: "c1" });
  assert.deepEqual(plain(calls), ["ledger", "ledger", "deleteRow 2", "log"]);
});

test("a claim sent twice with the same id is saved once", async () => {
  const { run } = await loadBackend({ month: folder("2026-11", "m", [folder("社課", "a1")]) });
  const rows = run(`(() => {
    const rows = [];
    dataRows = () => rows;
    tab = () => ({ appendRow: (row) => rows.push(row), getLastColumn: () => CLAIM_HEADER.length });
    appendLog = () => {};
    return rows;
  })()`);
  const officer = { email: "p@example.com", name: "幹部", role: "officer" };
  const payload = claim({ id: id(1), activityId: "a1" });
  assert.equal(run("submitRequest")(officer, payload).id, id(1));
  assert.equal(run("submitRequest")(officer, payload).id, id(1));
  assert.equal(rows.length, 1);
  assert.equal(rows[0][run("COL")["活動資料夾 id"]], "a1");
  assert.throws(() => run("submitRequest")({ ...officer, email: "q@example.com" }, payload), /重複/);
});

test("an edit sent twice with the same id is saved once", async () => {
  const { run } = await loadBackend();
  const writes = run(`(() => {
    const writes = [];
    const row = []; row[COL["id"]] = "c1"; row[COL["申請人 email"]] = "p@example.com"; row[COL["狀態"]] = STATUS_APPROVED;
    row[COL["消費日期"]] = "2026-11-01"; row[COL["金額"]] = 100;
    dataRows = () => [row];
    claimTab = () => ({ getRange: () => ({ setValues: (values) => writes.push(values) }) });
    appendLog = () => {};
    return writes;
  })()`);
  const officer = { email: "p@example.com", name: "乙", role: "officer" };
  const edit = claim({ id: "c1", editId: id(6), amount: 200 });
  assert.equal(run("editRequest")(officer, edit).amount, 200);
  assert.equal(run("editRequest")(officer, edit).status, "待審核");
  assert.equal(writes.length, 1);
  run("editRequest")(officer, { ...edit, editId: id(7) });
  assert.equal(writes.length, 2);
});

test("an edit reports receipts that could not follow a changed activity", async () => {
  const { run } = await loadBackend({ month: folder("2026-11", "m", [folder("社課", "a1")]) });
  run(`(() => {
    const row = []; row[COL["id"]] = "c1"; row[COL["申請人 email"]] = "p@example.com"; row[COL["狀態"]] = STATUS_PENDING;
    row[COL["消費日期"]] = "2026-11-01"; row[COL["金額"]] = 100; row[COL["附件"]] = "f1,f2";
    dataRows = () => [row];
    claimTab = () => ({ getRange: () => ({ setValues: () => {} }) });
    appendLog = () => {};
    console = { ...console, error: () => {} };
    DriveApp.getFileById = (fileId) => ({ moveTo: () => { if (fileId === "f2") throw new Error("gone"); } });
  })()`);
  const result = run("editRequest")({ email: "p@example.com", role: "officer" }, claim({ id: "c1", activityId: "a1" }));
  assert.equal(result.unmoved, 1);
  assert.equal(result.activity, "社課");
});

test("a review the ledger refuses puts the sheet row back", async () => {
  const { run } = await loadBackend();
  const writes = run(`(() => {
    const writes = [];
    const row = []; row[COL["id"]] = "c1"; row[COL["狀態"]] = STATUS_PAID; row[COL["審核人"]] = "t@example.com";
    row[COL["審核時間"]] = "2026-11-05T00:00:00Z"; row[COL["審核備註"]] = ""; row[COL["更新時間"]] = "2026-11-05T00:00:00Z";
    dataRows = () => [row];
    setSheetStatus = (index, status) => writes.push(["status", status]);
    tab = () => ({ getRange: () => ({ setValues: (values) => writes.push(["restore", ...values[0]]) }) });
    revokePayment = () => { throw appError("invalid", "這個日期會影響已鎖定月份的帳面"); };
    appendLog = () => {};
    return writes;
  })()`);
  assert.throws(() => run("reviewRequest")({ email: "t@example.com", role: "treasurer" }, { id: "c1", status: "已核准" }), /鎖定/);
  assert.deepEqual(plain(writes), [["status", "已核准"], ["restore", "已付款", "t@example.com", "2026-11-05T00:00:00Z", "", "2026-11-05T00:00:00Z"]]);
});

test("a claim's receipts go to its activity folder by id, even after the folder is renamed", async () => {
  const renamed = folder("野餐（改名）", "a1");
  const { run } = await loadBackend({ month: folder("2026-11", "m", [renamed]) });
  run("(renamed) => { const root = DriveApp.getFolderById('root'); DriveApp.getFolderById = (folderId) => (folderId === 'a1' ? renamed : root); }")(renamed);
  const row = (folderId) => run(`(() => { const row = []; row[COL["消費日期"]] = "2026-11-02"; row[COL["活動／社課"]] = "野餐（第一堂）"; row[COL["活動資料夾 id"]] = ${JSON.stringify(folderId)}; return row; })()`);
  assert.equal(run("claimFolder")(row("a1"), []).getId(), "a1");
  // Sent before the id was kept: the old name no longer matches, so the month's folder.
  assert.equal(run("claimFolder")(row(""), []).getId(), "m");
});

test("a column added to the claims tab gets its header the first time a claim is written", async () => {
  const { run } = await loadBackend();
  const calls = run(`(() => {
    const calls = [];
    const range = (row, column, rows, columns) => ({
      setNumberFormat: (format) => calls.push(["format", column, columns, format]),
      setValues: (values) => calls.push(["header", column, values[0]])
    });
    tab = () => ({ getLastColumn: () => 17, getMaxColumns: () => 26, getMaxRows: () => 1000, getRange: range });
    return calls;
  })()`);
  run("claimTab")();
  assert.deepEqual(plain(calls), [["format", 18, 1, "@"], ["header", 18, ["活動資料夾 id"]]]);
});

test("a new activity's folder is made under the lock, and the semester's other months are listed outside it", async () => {
  const before = folder("2026-10", "m10", [folder("野餐（第一堂）")]);
  const month = folder("2026-11", "m11");
  const { run } = await loadBackend({ month, others: [before] });
  run("withLock = ((take) => (task) => { globalThis.locked = true; try { return take(task); } finally { globalThis.locked = false; } })(withLock)");
  const seen = [];
  for (const item of [before, month]) {
    const list = item.getFolders;
    item.getFolders = () => { seen.push(`${item.getName()} ${run("Boolean(globalThis.locked)")}`); return list(); };
  }
  assert.equal(run("resolveActivity")({ activityName: "野餐" }, "2026-11").label, "野餐（第二堂）");
  assert.deepEqual(seen, ["2026-10 false", "2026-11 true"]);
});

test("權限表 is kept for a few minutes and read again for someone not in it", async () => {
  const { run } = await loadBackend();
  const sheet = run(`(() => {
    const sheet = { reads: 0, rows: [["email", "職位", "姓名"], ["a@example.com", "總務", "甲", "備註"]] };
    verifyIdToken = (token) => token;
    spreadsheet = () => ({ getSheetByName: () => ({ getDataRange: () => ({ getValues: () => { sheet.reads += 1; return sheet.rows; } }) }) });
    return sheet;
  })()`);
  assert.equal(run("authorize")("a@example.com").role, "treasurer");
  run("authorize")("a@example.com");
  assert.equal(sheet.reads, 1);
  sheet.rows.push(["b@example.com", "活動", "乙"]);
  assert.equal(run("authorize")("b@example.com").role, "officer");
  assert.equal(sheet.reads, 2);
  assert.throws(() => run("authorize")("c@example.com"), /無權限/);
});

test("the treasurer's detail page gets one claim, or null once it is gone", async () => {
  const { run } = await loadBackend();
  run(`dataRows = () => [(() => { const row = []; row[COL["id"]] = "c1"; row[COL["申請人 email"]] = "p@example.com"; row[COL["狀態"]] = STATUS_PENDING; return row; })()];
    permissionRows = () => [["p@example.com", "活動", "乙"]];`);
  const treasurer = { email: "t@example.com", role: "treasurer" };
  const found = plain(run("getRequest")(treasurer, { id: "c1" }));
  assert.equal(found.applicantPosition, "活動");
  assert.equal(found.status, "待審核");
  assert.equal(run("getRequest")(treasurer, { id: "c9" }), null);
  assert.throws(() => run("getRequest")({ email: "p@example.com", role: "officer" }, { id: "c1" }), /總務/);
});

test("the daily email lists claims waiting for review since the last one, and nothing on a quiet day", async () => {
  const { run } = await loadBackend();
  const state = run(`(() => {
    const state = { props: {}, sent: [], people: [["t@example.com", "總務", "總務"], ["p@example.com", "活動", "乙"]] };
    PropertiesService = { getScriptProperties: () => ({ getProperty: (name) => state.props[name] || null, setProperty: (name, value) => { state.props[name] = value; } }) };
    MailApp = { sendEmail: (mail) => state.sent.push(mail) };
    permissionRows = () => state.people;
    followActivityNames = () => 0;
    const row = (email, name, status, updated, amount) => {
      const cells = [];
      cells[COL["申請人 email"]] = email; cells[COL["申請人姓名"]] = name; cells[COL["狀態"]] = status;
      cells[COL["更新時間"]] = updated; cells[COL["消費日期"]] = "2026-12-20"; cells[COL["金額"]] = amount; cells[COL["活動／社課"]] = "社課";
      return cells;
    };
    state.rows = [
      row("p@example.com", "乙", STATUS_PENDING, "2026-12-22T05:00:00.000Z", 320),
      row("t@example.com", "總務", STATUS_PENDING, "2026-12-22T06:00:00.000Z", 50),
      row("p@example.com", "乙", STATUS_PENDING, "2026-12-20T05:00:00.000Z", 80),
      row("p@example.com", "乙", STATUS_APPROVED, "2026-12-22T07:00:00.000Z", 90)
    ];
    dataRows = () => state.rows;
    return state;
  })()`);
  // The first run only starts the count.
  run("dailyNotice")();
  assert.equal(state.sent.length, 0);
  assert.ok(state.props.NOTICE_SENT_AT);

  state.props.NOTICE_SENT_AT = "2026-12-21T13:00:00.000Z";
  run("dailyNotice")();
  assert.equal(state.sent.length, 1);
  const mail = plain(state.sent[0]);
  assert.equal(mail.to, "t@example.com");
  assert.equal(mail.subject, "甜點社報帳：1 筆待審核");
  assert.match(mail.body, /・2026-12-20　乙　社課　320 元/);
  assert.doesNotMatch(mail.body, /50 元|80 元|90 元/);
  assert.match(mail.body, /目前待審核共 3 筆/);

  // Nothing new since: no email.
  run("dailyNotice")();
  assert.equal(state.sent.length, 1);

  // Nobody holds 總務: nothing is sent and the count does not move.
  state.props.NOTICE_SENT_AT = "2026-12-21T13:00:00.000Z";
  state.people = [["p@example.com", "活動", "乙"]];
  run("dailyNotice")();
  assert.equal(state.sent.length, 1);
  assert.equal(state.props.NOTICE_SENT_AT, "2026-12-21T13:00:00.000Z");
});

test("claims follow their activity folder's new name, and older claims get the folder id", async () => {
  const renamed = folder("野餐（第二堂）", "a1");
  const baking = folder("烘焙課", "a2");
  const { run } = await loadBackend({ month: folder("2026-11", "m", [renamed, baking]) });
  const writes = run(`((folders) => {
    const writes = [];
    const root = DriveApp.getFolderById("root");
    DriveApp.getFolderById = (id) => {
      if (id === "root") return root;
      if (folders[id]) return folders[id];
      throw new Error("gone");
    };
    console = { ...console, error: () => {} };
    const row = (id, label, folderId) => {
      const cells = [];
      cells[COL["id"]] = id; cells[COL["活動／社課"]] = label; cells[COL["活動資料夾 id"]] = folderId; cells[COL["消費日期"]] = "2026-11-03";
      return cells;
    };
    const rows = [row("c1", "野餐（第一堂）", "a1"), row("c2", "烘焙課", ""), row("c3", "舊活動", "lost"), row("c4", "烘焙課", "a2")];
    dataRows = () => rows;
    claimTab = () => ({ getRange: (line, column) => ({ setValue: (value) => writes.push([line, column, value]) }) });
    appendLog = () => {};
    return writes;
  })`)({ a1: renamed, a2: baking });
  assert.equal(run("followActivityNames")(), 2);
  const COL = run("COL");
  const label = COL["活動／社課"] + 1;
  const folderColumn = COL["活動資料夾 id"] + 1;
  assert.deepEqual(plain(writes), [[2, label, "野餐（第二堂）"], [2, folderColumn, "a1"], [3, label, "烘焙課"], [3, folderColumn, "a2"]]);
});

test("the Drive inventory lists who owns what, and marks items the books point to", async () => {
  const { run } = await loadBackend();
  const lines = run(`(() => {
    const item = (name, id, owner, folders = [], files = []) => ({
      getName: () => name, getId: () => id, isTrashed: () => false,
      getOwner: () => ({ getEmail: () => owner }),
      getFolders: () => { let i = 0; return { hasNext: () => i < folders.length, next: () => folders[i++] }; },
      getFiles: () => { let i = 0; return { hasNext: () => i < files.length, next: () => files[i++] }; }
    });
    const mine = "me@example.com";
    const receipt = item("r1.jpg", "r1", mine);
    const handmade = item("手動.jpg", "h1", "old@example.com");
    const loose = item("筆記.txt", "n1", "old@example.com");
    const activity = item("社課（第一堂）", "a1", mine, [], [receipt, handmade]);
    const month = item("2026-11", "m1", mine, [activity], [loose]);
    const root = item("收據", "root", "old@example.com", [month]);
    const ledger = item("甜點社帳本.json", "ledger", mine);
    const props = { DRIVE_FOLDER_ID: "root", LEDGER_FILE_ID: "ledger", SHEET_ID: "sheet" };
    PropertiesService = { getScriptProperties: () => ({ getProperty: (name) => props[name] || null }) };
    DriveApp = {
      getRootFolder: () => item("我的雲端硬碟", "my", mine),
      getFolderById: (id) => ({ root })[id],
      getFileById: (id) => ({ ledger, sheet: item("Access Sheet", "sheet", mine) })[id]
    };
    const row = []; row[COL["附件"]] = "r1,h1,x9"; row[COL["活動資料夾 id"]] = "a1";
    dataRows = () => [row];
    readLedger = () => null;
    console = { ...console, log: () => {} };
    return driveInventory();
  })()`);
  const text = plain(lines).join("\n");
  assert.match(text, /執行帳號：me@example.com/);
  assert.match(text, /執行帳號：資料夾 2 個、檔案 1 個/);
  assert.match(text, /old@example.com：資料夾 1 個、檔案 2 個/);
  assert.match(text, /★ 收據\/2026-11\/社課（第一堂）\/手動.jpg（old@example.com）/);
  assert.match(text, /・ 收據\/2026-11\/筆記.txt/);
  assert.match(text, /不在上述資料夾裡、但被引用的項目：1 個/);
  assert.match(text, /雲端帳本：甜點社帳本.json，擁有者 me@example.com/);
});

test("the web's ledger page gets the books with their monthly figures", async () => {
  const { call, run } = await loadLedgerBackend();
  run("writeLedger")(emptyLedger(), 3);
  const view = call("getLedger");
  assert.equal(view.version, 3);
  assert.equal(typeof view.months, "object");
});

test("entries saved on the web respect locked months and claim payments", async () => {
  const { call, run, store } = await loadLedgerBackend();
  run("writeLedger")({ ...emptyLedger(), lockedMonths: ["2026-10"] }, 1);
  const entry = { type: "income", date: "2026-11-03", parent: "社費與會費", child: "補繳", amount: 200, accountId: "cash" };
  const view = call("saveEntry", { entry });
  assert.equal(view.version, 2);
  assert.equal(view.entries[0].amount, 200);
  assert.equal(store.doc.ledger.entries[0].method, "現金");
  assert.throws(() => call("saveEntry", { entry: { ...entry, date: "2026-10-31" } }), /鎖定/);
  assert.throws(() => call("saveEntry", { entry: { ...entry, amount: 2.5 } }), /正整數/);
  assert.throws(() => call("saveEntry", { entry: { ...entry, accountId: "nope" } }), /帳戶/);
  call("trashEntry", { id: view.entries[0].id });
  assert.equal(store.doc.ledger.entries.length, 0);
  assert.equal(store.doc.ledger.trash[0].kind, "entry");
});

test("paying a claim on the web books the expense, and leaving 已付款 takes it back", async () => {
  const { call, run, store } = await loadLedgerBackend([sheetClaim(1, "已核准")]);
  run("writeLedger")(emptyLedger(), 1);
  const view = call("payClaim", { id: id(1), date: "2026-11-05", accountId: "cash" });
  assert.deepEqual(view.payments, [{ id: id(1), date: "2026-11-05", accountId: "cash" }]);
  assert.equal(view.entries[0].amount, 450);
  // The expense notes who was paid and the claim's activity, and the web's view carries the activity.
  assert.equal(store.doc.ledger.entries[0].note, "幹部1｜活動：社課｜無憑證註記");
  assert.equal(view.entries[0].activity, "社課");
  assert.equal(store.doc.ledger.claims[0].activity, "社課");
  assert.deepEqual(plain(store.statuses), [[id(1), "已付款"]]);
  assert.throws(() => call("payClaim", { id: id(1), date: "2026-11-05", accountId: "cash" }), /已經記錄付款/);
  run("revokePayment")(id(1), "已核准");
  assert.equal(store.doc.ledger.entries.length, 0);
  assert.equal(store.doc.ledger.claims[0].status, "approved");
});

test("the monthly report shows the month's figures, entries and claims", async () => {
  const { run } = await loadBackend();
  const ledger = emptyLedger();
  ledger.entries.push(
    { id: "a", type: "income", amount: 3000, date: "2026-10-03", accountId: "cash", parent: "社費與會費", child: "期初社費", title: "期初社費" },
    { id: "b", type: "expense", amount: 1250, date: "2026-10-09", accountId: "cash", parent: "食材與耗材", child: "乳品", claimId: id(1) },
    { id: "c", type: "expense", amount: 99, date: "2026-11-01", accountId: "cash", parent: "行政庶務", child: "雜支" }
  );
  ledger.claims.push(
    { id: id(1), status: "paid", amount: 1250, date: "2026-10-08", paymentDate: "2026-10-09", person: "<王小明>", title: "乳品" },
    { id: id(2), status: "approved", amount: 400, date: "2026-10-20", person: "李小華", title: "包材" }
  );
  ledger.reconciliations.push({ month: "2026-10", accountId: "cash", actualBalance: 2750, calculatedBalance: 2750 });
  const html = run("monthlyReportHtml")(ledger, "2026-10", "2026/11/01 12:00");
  for (const text of ["2026 年 10 月", "月結已核對", "$3,000", "$1,250", "$1,750", "$400", "期初社費", "&lt;王小明&gt;", "已核准"]) assert.ok(html.includes(text), text);
  assert.ok(!html.includes("雜支"));
});

test("only the newest twelve copies of a backup are kept", async () => {
  const { run } = await loadBackend();
  const files = Array.from({ length: 14 }, (_, n) => ({ name: `甜點社帳本 備份 ${n}`, created: n, trashed: false }));
  files.push({ name: "Access Sheet 備份 1", created: 0, trashed: false });
  const folder = { getFiles: () => iterate(files.map((file) => ({ getName: () => file.name, getDateCreated: () => file.created, setTrashed: (value) => { file.trashed = value; } }))) };
  assert.equal(run("keepNewest")(folder, "甜點社帳本 備份"), 12);
  assert.deepEqual(files.filter((file) => file.trashed).map((file) => file.name), ["甜點社帳本 備份 0", "甜點社帳本 備份 1"]);
});

test("the backup folder is remembered by id, so renaming it keeps the backups together", async () => {
  const { run } = await loadBackend();
  const props = { DRIVE_FOLDER_ID: "root" };
  const backups = folder("備份", "b1");
  const root = folder("ledger", "root", [backups]);
  const byId = { root, b1: backups };
  const global = run("globalThis");
  global.PropertiesService = { getScriptProperties: () => ({ getProperty: (name) => props[name] || null, setProperty: (name, value) => { props[name] = value; } }) };
  global.DriveApp = { getFolderById: (id) => byId[id] };
  const backupFolder = run("backupFolder");

  assert.equal(backupFolder().getId(), "b1");
  assert.equal(props.BACKUP_FOLDER_ID, "b1");
  // Renamed in Drive: the name no longer matches, the id still does.
  byId.b1 = folder("備份（每月快照）", "b1");
  root.getFoldersByName = () => iterate([]);
  assert.equal(backupFolder().getName(), "備份（每月快照）");
  assert.deepEqual([...root.created], []);
  // Trashed: a new 備份 is made and remembered.
  byId.b1.trashed = true;
  assert.equal(backupFolder().getName(), "備份");
  assert.equal(props.BACKUP_FOLDER_ID, "new-備份");
});

test("a withdrawn claim moves to the trash with its row, and the web's 垃圾桶 puts it back", async () => {
  const { call, run, store } = await loadLedgerBackend();
  Object.assign(store, { appended: [], untrashed: [] });
  run(`appendClaimRow = (row) => store.appended.push(row); untrashFiles = (ids) => store.untrashed.push(...ids);`);
  run("writeLedger")({ ...emptyLedger(), claims: [{ id: id(1), source: "web", status: "pending", amount: 450 }, { id: id(2), status: "paid" }] }, 1);
  const row = (n) => run(`(() => { const row = []; row[COL["id"]] = ${JSON.stringify(id(n))}; row[COL["金額"]] = 450; return row; })()`);
  run("trashWithdrawnClaim")(row(1), ["f1"]);
  run("trashWithdrawnClaim")(row(2), []);
  assert.deepEqual(plain(store.doc.ledger.claims.map((claim) => claim.id)), [id(2)]);
  assert.equal(store.doc.ledger.trash.length, 1);
  const view = call("getLedger");
  assert.deepEqual(plain(view.trash.map((item) => [item.kind, item.amount])), [["claim", 450]]);

  const restored = call("restoreTrash", { id: view.trash[0].id });
  assert.deepEqual(restored.trash, []);
  assert.deepEqual(plain(store.doc.ledger.claims.map((claim) => claim.id)).sort(), [id(1), id(2)]);
  assert.equal(plain(store.appended)[0][run("COL")["id"]], id(1));
  assert.deepEqual(plain(store.untrashed), ["f1"]);
  assert.throws(() => call("restoreTrash", { id: view.trash[0].id }), /找不到/);
});

test("a trashed entry comes back, unless its month is locked or its claim is gone", async () => {
  const { call, run, store } = await loadLedgerBackend();
  const entry = { id: "e1", type: "expense", date: "2026-11-03", parent: "行政庶務", child: "雜支", amount: 50, accountId: "cash" };
  const trash = (record, n) => ({ id: `t${n}`, kind: "entry", deletedAt: "2026-11-04T00:00:00Z", record });
  run("writeLedger")({ ...emptyLedger(), trash: [trash(entry, 1), trash({ ...entry, id: "e2", date: "2026-10-03" }, 2), trash({ ...entry, id: "e3", claimId: id(9) }, 3)], lockedMonths: ["2026-10"] }, 1);
  call("restoreTrash", { id: "t1" });
  assert.deepEqual(plain(store.doc.ledger.entries.map((item) => item.id)), ["e1"]);
  assert.throws(() => call("restoreTrash", { id: "t2" }), /鎖定/);
  assert.throws(() => call("restoreTrash", { id: "t3" }), /先還原那筆報銷/);
});

test("the app's changes go in record by record, and the web's edits to the same records win", async () => {
  const { run, store } = await loadLedgerBackend();
  const entry = (n, amount, extra = {}) => ({ id: `e${n}`, type: "expense", amount, date: "2026-11-02", accountId: "cash", ...extra });
  const claim = { id: id(7), status: "approved", amount: 300 };
  run("writeLedger")({ ...emptyLedger(), entries: [entry(1, 10), entry(2, 20)], claims: [claim] }, 1);
  // Meanwhile the web edited e2 and paid the claim.
  run("writeLedger")({ ...emptyLedger(), entries: [entry(1, 10), entry(2, 25), entry(9, 300, { claimId: id(7) })], claims: [{ ...claim, status: "paid" }] }, 2);
  const reply = JSON.parse(JSON.stringify(run("syncLedger")({
    baseVersion: 1,
    patch: {
      records: {
        entries: [
          { id: "e1", base: entry(1, 10), next: entry(1, 11) },
          { id: "e2", base: entry(2, 20), next: entry(2, 21) },
          { id: "e3", base: null, next: entry(3, 30) },
          { id: "e8", base: null, next: entry(8, 300, { claimId: id(7) }) }
        ],
        claims: [{ id: id(7), base: claim, next: { ...claim, status: "paid" , paymentDate: "2026-11-03" } }]
      },
      lockedMonths: { added: ["2026-10"] }
    }
  })));
  const amounts = Object.fromEntries(store.doc.ledger.entries.map((item) => [item.id, item.amount]));
  assert.deepEqual(amounts, { e1: 11, e2: 25, e3: 30, e9: 300 });
  assert.equal(reply.skipped, 3);
  assert.equal(reply.version, 3);
  assert.deepEqual(plain(store.doc.ledger.lockedMonths), ["2026-10"]);
});

test("the web's ledger view carries each month's figures and the locked date", async () => {
  const { run } = await loadBackend();
  const ledger = { ...emptyLedger(), lockedMonths: ["2026-09", "2026-08"] };
  ledger.accounts[0].openingDate = "2026-09-15";
  ledger.entries.push({ id: "a", type: "income", amount: 300, date: "2026-10-03", accountId: "cash" }, { id: "b", type: "expense", amount: 50, date: "2026-10-04", accountId: "cash" });
  const view = plain(run("ledgerView")({ version: 1, savedAt: "", ledger }));
  assert.equal(view.lockedUntil, "2026-09-30");
  assert.equal(Object.keys(view.months)[0], "2026-09");
  assert.deepEqual(view.months["2026-09"], { balance: 1000, accounts: [{ name: "現金", amount: 1000 }], income: 0, expense: 0 });
  assert.deepEqual(view.months["2026-10"], { balance: 1250, accounts: [{ name: "現金", amount: 1250 }], income: 300, expense: 50 });
});
