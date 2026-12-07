const storageKey = "dessertTreasurer.v1";
const tauriInvoke = window.__TAURI__?.core?.invoke;
const tauriStorageEnabled = typeof tauriInvoke === "function";
const tauriCommandNames = {
  loadState: "load_state",
  saveState: "save_state",
  saveStateChanges: "save_state_changes",
  storeReceipts: "store_receipts",
  getReceipt: "get_receipt",
  getAllReceipts: "get_all_receipts",
  deleteReceipts: "delete_receipts",
  clearReceipts: "clear_receipts",
  importReceipts: "import_receipts",
  printMonthlyReport: "print_monthly_report",
  openExternalUrl: "open_external_url",
  parseMemberSpreadsheet: "parse_member_spreadsheet",
  importMemberSpreadsheetUrl: "import_member_spreadsheet_url",
  defaultBackupFolder: "default_backup_folder",
  autoBackupInfo: "auto_backup_info",
  saveRestorePoint: "save_restore_point",
  defaultExportFolder: "default_export_folder",
  writeExportFile: "write_export_file"
};
// Commands that change the data on this computer; refused while the app is read-only.
const nativeWriteActions = new Set(["saveState", "saveStateChanges", "storeReceipts", "deleteReceipts", "clearReceipts", "importReceipts", "saveRestorePoint"]);
const nativeStorageCall = (action, payload = {}) => {
  if (!tauriStorageEnabled) return Promise.reject(new Error("native storage unavailable"));
  if (storageReadOnly && nativeWriteActions.has(action)) return Promise.reject(new Error(readOnlyMessage));
  return tauriInvoke(tauriCommandNames[action] || action, payload);
};
// When the saved data cannot be read, the app opens empty and read-only: saving that empty book
// would overwrite the real one, and syncing it would empty the cloud ledger.
let storageReadOnly = false;
const readOnlyMessage = "無法讀取這台電腦上的資料，app 目前為唯讀模式，變更不會儲存也不會同步。請關閉後重新開啟。";
const categories = {
  income: {
    "社費與會費": ["期初社費", "單次活動費", "補繳"],
    "活動收入": ["工作坊報名費", "市集收入", "甜點販售"],
    "補助與贊助": ["學校補助", "系學會補助", "外部贊助"],
    "退款與調整": ["押金退回", "廠商退款", "帳務調整"]
  },
  // Built-in until the first web sync; after that the backend's list, kept in state.expenseCategories.
  expense: {
    "食材與耗材": ["乳品", "蛋與油脂", "粉類", "糖與巧克力", "餡料與醬", "包材"],
    "器具與設備": ["烤模", "量測工具", "小型器具", "設備維修"],
    "活動與課程": ["講師費", "場地費", "佈置", "交通搬運"],
    "行政庶務": ["文具印刷", "平台手續費", "保險", "雜支"],
    "退款與調整": ["退費", "差額補款", "帳務調整"]
  }
};

const statusText = {
  pending: "待審核",
  approved: "已核准",
  paid: "已付款",
  rejected: "退回"
};

const sectionMeta = {
  overview: ["總覽", "帳戶餘額、待辦事項與每月收支。"],
  ledger: ["記帳", "按月份或日期區間查看收入支出，點一筆即可編輯。"],
  reimburse: ["報銷", "追蹤代墊申請、憑證與付款狀態。"],
  accounts: ["對帳", "管理現金與銀行帳戶，完成每月餘額核對。"],
  people: ["人員", "管理社員名單、活動參加與繳費狀態。"],
  trash: ["垃圾桶", "刪除項目保留 30 天，可在到期前還原。"],
  backup: ["資料管理", "自動備份、匯出報表，或從備份檔還原。"],
  settings: ["設定", "雲端帳本同步、收支分類，以及匯入試算表時可辨識的欄位同義詞。"]
};

// Built-in spreadsheet header aliases. Settings store only the aliases added to or removed from these lists,
// so aliases added here in later versions reach everyone who has not removed them.
const importHeaderDefaults = {
  people: {
    name: ["姓名", "名字", "name", "membername", "學生姓名", "系級姓名", "系級與姓名", "系級及姓名", "科系姓名", "系所姓名", "系別姓名", "姓名系級"],
    studentId: ["學號", "學生學號", "學生編號", "studentid", "studentnumber", "studentno"],
    department: ["系別", "系所", "科系", "學系", "系級", "系別年級", "班級", "department", "major", "departmentgrade"],
    email: ["電子郵件", "電子郵件地址", "電子郵箱", "email", "emailaddress", "emailbox", "mail", "e-mail"]
  },
  activity: {
    attendance: ["參加狀態", "參與狀態", "出席狀態", "參加", "出席", "attendance", "attendancestatus", "participation", "participationstatus"],
    payment: ["匯款狀態", "繳費狀態", "繳款狀態", "付款狀態", "對帳狀態", "匯款", "繳費", "繳款", "付款", "payment", "paymentstatus", "paid", "paidstatus"],
    paidAt: ["匯款日期", "繳費日期", "繳款日期", "付款日期", "匯款時間", "繳費時間", "繳款時間", "付款時間", "paymentdate", "paymenttime", "paidat"],
    transferLastFive: ["匯款後五碼", "匯款後5碼", "帳號後五碼", "帳號後5碼", "匯款帳號後五碼", "匯款帳號末五碼", "轉帳後五碼", "末五碼", "transferlastfive", "accountlastfive"]
  }
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));
const fmt = new Intl.NumberFormat("zh-TW", { style: "currency", currency: "TWD", maximumFractionDigits: 0 });
const dateFmt = new Intl.DateTimeFormat("zh-TW", { year: "numeric", month: "2-digit", day: "2-digit" });
const dayMs = 24 * 60 * 60 * 1000;
const retentionDays = 30;
const receiptDbName = "dessertTreasurer.receipts.v1";
const receiptStoreName = "receipts";
const accountTypeText = { cash: "現金", bank: "銀行帳戶", other: "其他" };

function dateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const today = () => dateKey();
const uid = () => crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random());
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char]));
const accountDigits = (value) => String(value || "").replace(/\D/g, "").slice(0, 14);
const normalizeStudentId = (value) => String(value || "").trim().toLocaleUpperCase("en-US").slice(0, 30);
const normalizeTransferLastFive = (value) => {
  const digits = String(value ?? "").normalize("NFKC").trim();
  return /^\d{5}$/.test(digits) ? digits : "";
};
const normalizeEmail = (value) => {
  const email = String(value || "").trim().toLocaleLowerCase("en-US").slice(0, 160);
  return !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
};
const normalizeMemberImportLink = (value) => {
  const link = String(value || "").trim().slice(0, 2048);
  try {
    const url = new URL(link);
    return url.protocol === "https:" && url.hostname && url.hostname !== "localhost" && !url.hostname.endsWith(".local") ? link : "";
  } catch {
    return "";
  }
};

const hasLegacyPersonGrades = (saved) => Array.isArray(saved?.people) && saved.people.some((person) => Object.hasOwn(person || {}, "grade"));

function cloudLinkUrl(value) {
  const text = String(value || "").trim();
  try {
    const url = new URL(text);
    return /^https?:$/.test(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

// A receipt field holding only links (synced web claims list one per receipt) shows each as a link.
function claimReceiptMarkup(receipt) {
  const urls = String(receipt || "").trim().split(/\s+/).map(cloudLinkUrl);
  if (!urls.length || !urls.every(Boolean)) return escapeHtml(receipt || "");
  return urls.map((url, index) => `<a class="cloud-link" href="${escapeHtml(url)}" data-open-cloud-link="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(url)}">收據${urls.length > 1 ? ` ${index + 1}` : ""}</a>`).join(" ");
}

const webSyncUrlPattern = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
function normalizeWebSync(saved) {
  const url = String(saved?.url || "").trim();
  return {
    url: webSyncUrlPattern.test(url) ? url : "",
    secret: String(saved?.secret || "").trim().slice(0, 200),
    lastSyncedAt: typeof saved?.lastSyncedAt === "string" ? saved.lastSyncedAt : ""
  };
}

async function openCloudLink(url) {
  if (!cloudLinkUrl(url)) return toast("這不是有效的雲端連結。", "error");
  try {
    if (tauriStorageEnabled) await nativeStorageCall("openExternalUrl", { url });
    else window.open(url, "_blank", "noopener,noreferrer");
  } catch {
    toast("無法開啟雲端連結，請確認預設瀏覽器設定。", "error");
  }
}

function defaultAccounts() {
  return [
    { id: "cash", name: "現金", type: "cash", accountNumber: "", qrCodeDataUrl: "", qrCodeName: "", openingDate: today(), openingBalance: 0, active: true },
    { id: "club-bank", name: "社團帳戶", type: "bank", accountNumber: "", qrCodeDataUrl: "", qrCodeName: "", openingDate: today(), openingBalance: 0, active: true }
  ];
}

// The activity a claim was filed under: its own field, or for a web claim synced before that field,
// the 活動／社課：… line of its note.
function claimActivity(claim) {
  return claim?.activity || claim?.note?.match(/活動／社課：(.+)/)?.[1].trim() || "";
}

// A claim payment's note: who was paid, the claim's activity and its receipt.
function claimPaymentNote(claim) {
  const activity = claimActivity(claim);
  return [claim.person, activity && `活動：${activity}`, claim.receipt || "無憑證註記"].filter(Boolean).join("｜");
}

function normalizeState(saved = {}) {
  const accounts = Array.isArray(saved.accounts) && saved.accounts.length
    ? saved.accounts.map((account) => ({
        ...account,
        accountNumber: accountDigits(account.accountNumber),
        qrCodeDataUrl: /^data:image\/(png|jpeg|webp|gif);base64,/i.test(account.qrCodeDataUrl || "") ? account.qrCodeDataUrl : "",
        qrCodeName: String(account.qrCodeName || ""),
        openingDate: isValidDateValue(account.openingDate) ? account.openingDate : "",
        openingBalance: Number(account.openingBalance) || 0,
        active: !account.deletedAt
      }))
    : defaultAccounts();
  const accountIds = new Set(accounts.map((account) => account.id));
  const fallbackAccountId = accounts.find((account) => account.active)?.id || accounts[0].id;
  const normalizeEntry = (entry) => ({
    ...entry,
    method: entry.method === "社團帳戶" ? "轉帳" : entry.method,
    accountId: accountIds.has(entry.accountId)
      ? entry.accountId
      : entry.method === "現金" && accountIds.has("cash")
        ? "cash"
        : accountIds.has("club-bank")
          ? "club-bank"
          : fallbackAccountId
  });
  const entries = Array.isArray(saved.entries) ? saved.entries.map(normalizeEntry) : [];
  accounts.forEach((account) => {
    if (account.openingDate) return;
    const earliestEntry = entries
      .filter((entry) => entry.accountId === account.id && isValidDateValue(entry.date))
      .map((entry) => entry.date)
      .sort()[0];
    account.openingDate = earliestEntry || today();
  });
  const normalizeClaim = (claim, linkedOverride) => {
    const linkedEntry = linkedOverride || entries.find((entry) => entry.claimId === claim.id);
    const hasPayment = claim.status === "paid" && linkedEntry;
    return {
      ...claim,
      status: claim.status === "paid" && !hasPayment ? "approved" : claim.status,
      paymentDate: hasPayment ? (claim.paymentDate || linkedEntry.date || claim.date) : "",
      paymentAccountId: hasPayment ? (claim.paymentAccountId || linkedEntry.accountId || "") : "",
      attachments: Array.isArray(claim.attachments) ? claim.attachments : []
    };
  };
  const claims = Array.isArray(saved.claims) ? saved.claims.map(normalizeClaim) : [];
  const claimsById = new Map(claims.map((claim) => [claim.id, claim]));
  entries.forEach((entry) => {
    if (!entry.claimId) return;
    const claim = claimsById.get(entry.claimId);
    if (!claim || claim.status !== "paid") return;
    const accountId = accountIds.has(claim.paymentAccountId) ? claim.paymentAccountId : entry.accountId;
    Object.assign(entry, {
      date: claim.paymentDate || entry.date || claim.date,
      type: "expense",
      title: `報銷：${claim.title}`,
      parent: claim.parent,
      child: claim.child,
      amount: Number(claim.amount),
      method: accounts.find((account) => account.id === accountId)?.type === "cash" ? "現金" : "轉帳",
      accountId,
      note: claimPaymentNote(claim)
    });
  });
  const trash = Array.isArray(saved.trash) ? saved.trash.map((item) => ({
    ...item,
    record: item.kind === "entry"
      ? normalizeEntry(item.record || {})
      : normalizeClaim(item.record || {}, item.linkedEntry),
    linkedEntry: item.linkedEntry ? normalizeEntry(item.linkedEntry) : undefined
  })) : [];
  const payees = Array.isArray(saved.payees) ? saved.payees.map((payee) => ({
    id: String(payee.id || uid()),
    name: String(payee.name || "").slice(0, 160),
    bank: String(payee.bank || "").slice(0, 160),
    accountNumber: accountDigits(payee.accountNumber),
    qrCodeDataUrl: /^data:image\/(png|jpeg|webp|gif);base64,/i.test(payee.qrCodeDataUrl || "") ? payee.qrCodeDataUrl : "",
    qrCodeName: String(payee.qrCodeName || "").slice(0, 500)
  })).filter((payee) => payee.name && payee.accountNumber) : [];
  const people = Array.isArray(saved.people) ? saved.people.map((person) => ({
    id: String(person.id || uid()),
    name: String(person.name || "").trim().slice(0, 80),
    studentId: normalizeStudentId(person.studentId),
    department: String(person.department || "").trim().slice(0, 100),
    email: normalizeEmail(person.email)
  })).filter((person) => person.name && person.studentId) : [];
  const personIds = new Set(people.map((person) => person.id));
  const activities = Array.isArray(saved.activities) ? saved.activities.map((activity) => {
    const seen = new Set();
    const attendance = Array.isArray(activity.attendance) ? activity.attendance
      .filter((item) => item && personIds.has(item.personId) && !seen.has(item.personId) && ["attending", "not_attending"].includes(item.status) && seen.add(item.personId))
      .map((item) => ({
        personId: item.personId,
        status: item.status,
        paid: item.status === "attending" && Boolean(item.paid),
        paidAt: item.status === "attending" && Boolean(item.paid) ? normalizePaymentTime(item.paidAt) : "",
        transferLastFive: normalizeTransferLastFive(item.transferLastFive)
      })) : [];
    const importLinkUrl = normalizeMemberImportLink(activity.importLink?.url);
    return {
      id: String(activity.id || uid()),
      name: String(activity.name || "").trim().slice(0, 160),
      date: isValidDateValue(activity.date) ? activity.date : today(),
      fee: Math.max(0, Number(activity.fee) || 0),
      note: String(activity.note || "").trim().slice(0, 500),
      attendance,
      rosterOrder: Array.isArray(activity.rosterOrder)
        ? [...new Set(activity.rosterOrder.filter((personId) => personIds.has(personId)))]
        : [],
      importLink: importLinkUrl
        ? { url: importLinkUrl, lastSyncedAt: typeof activity.importLink?.lastSyncedAt === "string" ? activity.importLink.lastSyncedAt : "" }
        : null
    };
  }).filter((activity) => activity.name) : [];
  const memberImportLinkUrl = normalizeMemberImportLink(saved.memberImportLink?.url);
  const memberImportLink = memberImportLinkUrl
    ? {
        url: memberImportLinkUrl,
        lastSyncedAt: typeof saved.memberImportLink?.lastSyncedAt === "string" ? saved.memberImportLink.lastSyncedAt : ""
      }
    : null;
  const normalizeSynonymList = (value) => Array.isArray(value)
    ? [...new Set(value.map((item) => String(item || "").trim().slice(0, 100)).filter((item) => item && normalizeImportHeader(item)))].slice(0, 30)
    : [];
  // Older saves kept one full list per field: "editable" lists replaced the defaults, "legacy" lists extended them.
  const normalizeSynonymField = (scope, field) => {
    const savedField = saved.importSynonyms?.[scope]?.[field];
    if (Array.isArray(savedField)) {
      return splitImportSynonymChanges(normalizeSynonymList(savedField), importHeaderDefaults[scope][field], saved.importSynonyms.mode === "editable");
    }
    return { added: normalizeSynonymList(savedField?.added), removed: normalizeSynonymList(savedField?.removed) };
  };
  const importSynonyms = Object.fromEntries(Object.entries(importHeaderDefaults).map(([scope, fields]) => [
    scope,
    Object.fromEntries(Object.keys(fields).map((field) => [field, normalizeSynonymField(scope, field)]))
  ]));

  return {
    entries,
    claims,
    trash,
    accounts,
    payees,
    people,
    activities,
    memberImportLink,
    importSynonyms,
    webSync: normalizeWebSync(saved.webSync),
    // The cloud ledger version these books are based on, and whether they hold unsent changes.
    ledgerSync: {
      version: Number.isInteger(saved.ledgerSync?.version) && saved.ledgerSync.version > 0 ? saved.ledgerSync.version : 0,
      dirty: Boolean(saved.ledgerSync?.dirty)
    },
    autoBackup: { folder: String(saved.autoBackup?.folder || "").trim().slice(0, 1000) },
    // Where exports are written in the desktop app; empty means the Downloads folder.
    exportFolder: String(saved.exportFolder || "").trim().slice(0, 1000),
    expenseCategories: normalizeCategoryTree(saved.expenseCategories),
    reconciliations: Array.isArray(saved.reconciliations) ? saved.reconciliations : [],
    lastBackupAt: typeof saved.lastBackupAt === "string" ? saved.lastBackupAt : "",
    lockedMonths: Array.isArray(saved.lockedMonths) ? [...new Set(saved.lockedMonths)] : []
  };
}

// A parent → children list from the backend, or null when it is missing or malformed.
function normalizeCategoryTree(tree) {
  if (!tree || typeof tree !== "object" || Array.isArray(tree)) return null;
  const clean = (value) => String(value || "").trim().slice(0, 30);
  const entries = Object.entries(tree).slice(0, 30)
    .map(([parent, children]) => [clean(parent), Array.isArray(children) ? [...new Set(children.map(clean).filter(Boolean))].slice(0, 30) : []])
    .filter(([parent, children]) => parent && parent !== "其他" && children.length);
  return entries.length ? Object.fromEntries(entries) : null;
}

// The app's expense lists follow what the last sync brought from the backend.
function applyExpenseCategories() {
  if (state.expenseCategories) categories.expense = state.expenseCategories;
}

function emptyImportSynonyms() {
  return Object.fromEntries(Object.entries(importHeaderDefaults).map(([scope, fields]) => [
    scope,
    Object.fromEntries(Object.keys(fields).map((field) => [field, { added: [], removed: [] }]))
  ]));
}

function splitImportSynonymChanges(aliases, defaults, replacesDefaults) {
  const aliasKeys = new Set(aliases.map(normalizeImportHeader));
  const defaultKeys = new Set(defaults.map(normalizeImportHeader));
  return {
    added: aliases.filter((alias) => !defaultKeys.has(normalizeImportHeader(alias))),
    removed: replacesDefaults ? defaults.filter((alias) => !aliasKeys.has(normalizeImportHeader(alias))) : []
  };
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
    return normalizeState(saved);
  } catch {
    return normalizeState();
  }
}

function normalizeSearchValue(value) {
  return String(value ?? "").normalize("NFKC").toLocaleLowerCase("zh-TW").replace(/\s+/g, " ").trim();
}

function matchesSearch(values, query) {
  const terms = normalizeSearchValue(query).split(" ").filter(Boolean);
  if (!terms.length) return true;
  const searchable = normalizeSearchValue(values.join(" "));
  return terms.every((term) => searchable.includes(term));
}

let state = loadState();
let selectedMonth = today().slice(0, 7);
// The month the 記帳 list shows.
let ledgerMonth = selectedMonth;
let removeAccountQr = false;
let pendingAccountQrDataUrl = "";
let removePayeeQr = false;
let pendingPayeeQrDataUrl = "";
let attachmentPreviewUrl = "";
let pendingAppAction = null;
let calendarTarget = null;
let calendarMonth = new Date();
let calendarMode = "days";
let monthlyReportPrintActive = false;
let nativeSaveQueue = Promise.resolve();
let nativeSavePending = null;
// What native storage holds, as stateSnapshot() describes it; null until it is known.
let persistedState = null;
let selectedTrashIds = new Set();
let trashPurgeTimer = null;
// The activity whose roster is open, its status filter, and the people ticked for a batch change.
let selectedActivityId = "";
let rosterFilter = "attending";
let rosterSelection = new Set();
let rosterVisibleIds = [];
let pendingPersonImport = null;
let pendingActivityImport = null;
let memberImportSyncing = false;
let activityImportSyncing = new Set();
