// Validating and submitting claims, receipts and their activity folders.

// ---- Claims ----

function requiredText(value, max, label, required) {
  const text = typeof value === "string" ? value.trim() : "";
  if (required && !text) throw appError("invalid", `請填寫${label}。`);
  if (text.length > max) throw appError("invalid", `${label}最多 ${max} 個字。`);
  return text;
}

function validateClaim(payload) {
  const date = typeof payload.date === "string" ? payload.date : "";
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw appError("invalid", "請填寫正確的消費日期。");
  }
  const today = Utilities.formatDate(new Date(), TIME_ZONE, "yyyy-MM-dd");
  if (date > today || date < LIMITS.earliestDate) throw appError("invalid", "消費日期不能是未來，也不能太久以前。");

  const amount = payload.amount;
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 1 || amount > LIMITS.amount) {
    throw appError("invalid", `金額必須是 1 到 ${LIMITS.amount} 之間的整數。`);
  }

  // Like the desktop app, a category may be one of CATEGORIES or free text typed under 其他.
  const parent = requiredText(payload.parent, LIMITS.category, "主項目", true);
  const child = requiredText(payload.child, LIMITS.category, "副項目", true);
  if (parent === OTHER_CATEGORY || child === OTHER_CATEGORY) throw appError("invalid", "選擇「其他」時請填寫自訂項目名稱。");

  return {
    date,
    amount,
    parent,
    child,
    vendor: requiredText(payload.vendor, LIMITS.shortText, "店家", false),
    description: requiredText(payload.description, LIMITS.description, "說明", false)
  };
}

function startsWith(bytes, signature, offset) {
  const start = offset || 0;
  return bytes.length >= start + signature.length
    && signature.every((value, index) => (bytes[start + index] & 0xff) === value);
}

// Receipts are optional: small purchases often have none, or only a paper slip.
function decodeAttachments(attachments) {
  if (attachments === undefined) return [];
  if (!Array.isArray(attachments)) throw appError("bad_request", "附件格式不正確。");
  if (attachments.length > LIMITS.files) throw appError("invalid", `一次最多上傳 ${LIMITS.files} 個附件。`);
  return attachments.map((attachment) => {
    const type = attachment && Object.prototype.hasOwnProperty.call(FILE_TYPES, attachment.type) ? FILE_TYPES[attachment.type] : null;
    if (!type || typeof attachment.data !== "string") throw appError("invalid", "附件只接受 JPG、PNG、HEIC 或 PDF。");
    if (attachment.data.length * 0.75 > LIMITS.fileBytes) throw appError("invalid", "照片太大，請壓縮後再上傳。");
    let bytes;
    try {
      bytes = Utilities.base64Decode(attachment.data);
    } catch (error) {
      throw appError("invalid", "附件讀取失敗，請重新選擇檔案。");
    }
    if (!type.matches(bytes)) throw appError("invalid", "附件只接受 JPG、PNG、HEIC 或 PDF。");
    return { bytes, mimeType: attachment.type, extension: type.extension };
  });
}

// Receipts are filed by the month of the purchase date (YYYY-MM), then by activity, under the configured folder.
function currentMonth() {
  return Utilities.formatDate(new Date(), TIME_ZONE, "yyyy-MM");
}

function findMonthFolder(month) {
  const matches = DriveApp.getFolderById(property("DRIVE_FOLDER_ID")).getFoldersByName(month);
  while (matches.hasNext()) {
    const folder = matches.next();
    if (!folder.isTrashed()) return folder;
  }
  return null;
}

// Call inside withLock so two submissions cannot create the same folder twice.
function monthFolder(month) {
  return findMonthFolder(month) || DriveApp.getFolderById(property("DRIVE_FOLDER_ID")).createFolder(month);
}

// Activity folders are named "泡芙實作課（第二堂）": sessions of the same course are counted over the
// semester (August to January, February to July).
const SESSION_SUFFIX = /\s*[（(]第\s*([0-9一二三四五六七八九十]+)\s*堂[）)]\s*$/;
const CHINESE_DIGITS = "零一二三四五六七八九";

function chineseNumber(number) {
  if (number < 10) return CHINESE_DIGITS[number];
  if (number >= 100) return String(number);
  const tens = Math.floor(number / 10);
  return `${tens > 1 ? CHINESE_DIGITS[tens] : ""}十${number % 10 ? CHINESE_DIGITS[number % 10] : ""}`;
}

function parseChineseNumber(text) {
  if (/^\d+$/.test(text)) return Number(text);
  if (!text.includes("十")) return CHINESE_DIGITS.indexOf(text);
  const [tens, ones] = text.split("十");
  return (tens ? CHINESE_DIGITS.indexOf(tens) : 1) * 10 + (ones ? CHINESE_DIGITS.indexOf(ones) : 0);
}

const sessionLabel = (name, session) => `${name}（第${chineseNumber(session)}堂）`;

// An activity folder's name and session; a folder without a session is shown as named.
function parseActivityFolder(folder) {
  const name = folder.getName();
  const suffix = name.match(SESSION_SUFFIX);
  if (!suffix) return { folder, id: folder.getId(), name, session: 0, label: name };
  const base = name.slice(0, suffix.index).trim();
  const session = parseChineseNumber(suffix[1]);
  return { folder, id: folder.getId(), name: base, session, label: sessionLabel(base, session) };
}

function activityFolders(month) {
  if (!month) return [];
  const folders = [];
  const iterator = month.getFolders();
  while (iterator.hasNext()) {
    const folder = iterator.next();
    if (!folder.isTrashed()) folders.push(parseActivityFolder(folder));
  }
  return folders.sort((a, b) => a.name.localeCompare(b.name, "zh-Hant") || a.session - b.session);
}

// The six months (YYYY-MM) of the semester a month falls in.
function semesterMonths(month) {
  const [year, number] = month.split("-").map(Number);
  const [startYear, startMonth] = number >= 8 ? [year, 8] : number === 1 ? [year - 1, 8] : [year, 2];
  return Array.from({ length: 6 }, (_, index) => {
    const value = startMonth + index;
    return `${startYear + Math.floor((value - 1) / 12)}-${String(((value - 1) % 12) + 1).padStart(2, "0")}`;
  });
}

// The claim form lists the activities of the purchase month and the month before, since a claim for
// an activity is often sent after the month turns. Listing Drive folders is slow, so each month's list
// is kept for a few minutes. Creating an activity clears it; a folder made or renamed by hand in Drive
// shows up once the cache runs out.
const ACTIVITY_CACHE_SECONDS = 300;
const activityCacheKey = (month) => `activities:${month}`;

function monthBefore(month) {
  const [year, number] = month.split("-").map(Number);
  return number === 1 ? `${year - 1}-12` : `${year}-${String(number - 1).padStart(2, "0")}`;
}

function monthActivities(month) {
  const cache = CacheService.getScriptCache();
  const cached = cache.get(activityCacheKey(month));
  if (cached) return JSON.parse(cached);
  const activities = activityFolders(findMonthFolder(month)).map(({ id, name, label }) => ({ id, name, label, month }));
  cache.put(activityCacheKey(month), JSON.stringify(activities), ACTIVITY_CACHE_SECONDS);
  return activities;
}

function listActivities(user, payload) {
  const month = /^\d{4}-\d{2}$/.test(payload.month || "") ? payload.month : currentMonth();
  return [...monthActivities(month), ...monthActivities(monthBefore(month))];
}

// Claims follow their activity folder's name: a folder renamed in Drive renames the activity on its
// claims, and the ledger takes the new name at its next merge. Claims sent before the folder id was
// kept get it here, from the folder of the same name in their purchase month or the month before, so
// a later rename reaches them too. Runs before the daily email, or by hand. Returns the rows changed.
function followActivityNames() {
  const rows = dataRows(CLAIM_SHEET, CLAIM_HEADER.length);
  const labels = new Map();
  const currentLabel = (folderId) => {
    if (!labels.has(folderId)) {
      let label = null;
      try {
        const folder = DriveApp.getFolderById(folderId);
        if (!folder.isTrashed()) label = parseActivityFolder(folder).label;
      } catch (error) {
        console.error(error);
      }
      labels.set(folderId, label);
    }
    return labels.get(folderId);
  };
  // Worked out outside the lock, since Drive is slow; applied only to rows still as they were seen.
  const changes = new Map();
  rows.forEach((row) => {
    const label = cellText(row[COL["活動／社課"]]);
    const kept = cellText(row[COL["活動資料夾 id"]]);
    let folderId = kept;
    if (!folderId) {
      const month = cellText(row[COL["消費日期"]]).slice(0, 7);
      if (!label || !/^\d{4}-\d{2}$/.test(month)) return;
      const match = [month, monthBefore(month)].flatMap((name) => monthActivities(name)).find((item) => item.label === label);
      if (!match) return;
      folderId = match.id;
    }
    const current = currentLabel(folderId);
    if (current && (current !== label || folderId !== kept)) {
      changes.set(cellText(row[COL["id"]]), { label, kept, next: { label: current, folderId } });
    }
  });
  if (!changes.size) return 0;
  return withLock(() => {
    const sheet = claimTab();
    let changed = 0;
    dataRows(CLAIM_SHEET, CLAIM_HEADER.length).forEach((row, index) => {
      const change = changes.get(cellText(row[COL["id"]]));
      if (!change || cellText(row[COL["活動／社課"]]) !== change.label || cellText(row[COL["活動資料夾 id"]]) !== change.kept) return;
      sheet.getRange(index + 2, COL["活動／社課"] + 1).setValue(safeCell(change.next.label));
      sheet.getRange(index + 2, COL["活動資料夾 id"] + 1).setValue(change.next.folderId);
      changed += 1;
    });
    if (changed) {
      appendLog("系統", `followActivityNames:${changed}`, "");
      forgetSummary();
    }
    return changed;
  });
}

// For the desktop app's claim form: this month's and last month's activity names, newest month first.
function recentActivityLabels() {
  return [...new Set(listActivities(null, {}).map((activity) => activity.label))];
}

// Picks an existing activity folder of the month or the month before by id, or creates one in the
// month for a typed name, as its next session in the semester. Takes the lock itself, only to create:
// listing the semester's other months is slow, so it happens outside, and only the month the new
// folder goes in is listed again under the lock. Call outside withLock.
function resolveActivity(payload, monthName = currentMonth()) {
  const id = typeof payload.activityId === "string" ? payload.activityId.trim() : "";
  if (id) {
    const match = [monthName, monthBefore(monthName)]
      .flatMap((name) => activityFolders(findMonthFolder(name)))
      .find((item) => item.id === id);
    if (!match) throw appError("invalid", "這個活動資料夾已不存在，請重新選擇。");
    return { folder: match.folder, label: match.label };
  }
  const typed = requiredText(payload.activityName, LIMITS.shortText, "活動／社課", true);
  const name = typed.replace(SESSION_SUFFIX, "").trim();
  if (!name || /[\/\\]/.test(name)) throw appError("invalid", "活動名稱不能是空白，也不能包含斜線。");
  const sameName = (item) => item.name === name;
  const otherMonths = semesterMonths(monthName)
    .filter((other) => other !== monthName)
    .flatMap((other) => activityFolders(findMonthFolder(other)).filter(sameName));
  return withLock(() => {
    const month = monthFolder(monthName);
    const earlier = [...otherMonths, ...activityFolders(month).filter(sameName)];
    const label = sessionLabel(name, Math.max(earlier.length, ...earlier.map((item) => item.session)) + 1);
    const folder = month.createFolder(label);
    CacheService.getScriptCache().remove(activityCacheKey(monthName));
    return { folder, label };
  });
}

function submitRequest(user, payload) {
  const claim = validateClaim(payload);
  const files = decodeAttachments(payload.attachments);
  // The form sends its own id, so a retry after a lost reply finds the claim instead of sending it twice.
  const id = typeof payload.id === "string" && CLAIM_ID_PATTERN.test(payload.id) ? payload.id.toLowerCase() : Utilities.getUuid();
  const sent = () => {
    const row = dataRows(CLAIM_SHEET, CLAIM_HEADER.length).find((cells) => cellText(cells[COL["id"]]) === id);
    if (row && !ownsRow(user, row)) throw appError("invalid", "申請編號重複，請重新整理頁面後再送出。");
    return Boolean(row);
  };
  if (sent()) return { id };
  const now = new Date().toISOString();
  const owner = (user.name || user.email.split("@")[0]).replace(/[^\p{L}\p{N}_-]/gu, "") || "applicant";
  const activity = resolveActivity(payload, claim.date.slice(0, 7));
  const folder = activity.folder;
  const created = [];
  const discard = () => created.forEach((file) => {
    try { file.setTrashed(true); } catch (cleanupError) { console.error(cleanupError); }
  });
  try {
    files.forEach((file, index) => {
      const name = `${claim.date}_${owner}_${id}_${index + 1}.${file.extension}`;
      created.push(folder.createFile(Utilities.newBlob(file.bytes, file.mimeType, name)));
    });
    const duplicate = withLock(() => {
      if (sent()) return true;
      const row = [];
      row[COL["id"]] = id;
      row[COL["建立時間"]] = now;
      row[COL["申請人 email"]] = user.email;
      row[COL["申請人姓名"]] = user.name;
      row[COL["消費日期"]] = claim.date;
      row[COL["金額"]] = claim.amount;
      row[COL["主項目"]] = claim.parent;
      row[COL["副項目"]] = claim.child;
      row[COL["活動／社課"]] = activity.label;
      row[COL["店家"]] = claim.vendor;
      row[COL["說明"]] = claim.description;
      row[COL["附件"]] = created.map((file) => file.getId()).join(",");
      row[COL["狀態"]] = STATUS_PENDING;
      row[COL["審核人"]] = "";
      row[COL["審核時間"]] = "";
      row[COL["審核備註"]] = "";
      row[COL["更新時間"]] = now;
      row[COL["活動資料夾 id"]] = folder.getId();
      claimTab().appendRow(row.map(safeCell));
      appendLog(user.email, "submitRequest", id);
      forgetSummary();
      return false;
    });
    if (duplicate) discard();
  } catch (error) {
    discard();
    throw error;
  }
  return { id };
}

function claimFromRow(row) {
  const status = cellText(row[COL["狀態"]]);
  return {
    id: cellText(row[COL["id"]]),
    createdAt: cellText(row[COL["建立時間"]]),
    date: cellText(row[COL["消費日期"]]),
    amount: Number(row[COL["金額"]]) || 0,
    parent: cellText(row[COL["主項目"]]),
    child: cellText(row[COL["副項目"]]),
    activity: cellText(row[COL["活動／社課"]]),
    vendor: cellText(row[COL["店家"]]),
    description: cellText(row[COL["說明"]]),
    attachmentCount: attachmentIds(row).length,
    status,
    canWithdraw: WITHDRAWABLE.includes(status),
    editable: status === STATUS_PAID ? "fixedAmount" : "full",
    reviewNote: cellText(row[COL["審核備註"]])
  };
}

function attachmentIds(row) {
  return cellText(row[COL["附件"]]).split(",").filter(Boolean);
}

function ownsRow(user, row) {
  return cellText(row[COL["申請人 email"]]).toLowerCase() === user.email;
}

function newestFirst(a, b) {
  return b.createdAt.localeCompare(a.createdAt);
}

function requireTreasurer(user) {
  if (user.role !== "treasurer") throw appError("forbidden", "只有總務可以執行這個操作。");
}

function missingClaim() {
  return appError("not_found", "找不到這筆申請，可能已經被撤銷。");
}

function listMyRequests(user) {
  return dataRows(CLAIM_SHEET, CLAIM_HEADER.length)
    .filter((row) => ownsRow(user, row))
    .map(claimFromRow)
    .sort(newestFirst);
}
