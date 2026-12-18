// Listing, reviewing, editing and withdrawing claims, receipts and the overview totals.

// ---- Treasurer review ----

// A claim as the treasurer's review list shows it.
function reviewedClaim(row, positions) {
  return {
    ...claimFromRow(row),
    applicantEmail: cellText(row[COL["申請人 email"]]),
    applicantName: cellText(row[COL["申請人姓名"]]),
    // People removed from 權限表 keep their claims, filed under 已離任.
    applicantPosition: positions.get(cellText(row[COL["申請人 email"]]).toLowerCase()) || "已離任",
    reviewer: cellText(row[COL["審核人"]]),
    reviewedAt: cellText(row[COL["審核時間"]])
  };
}

function positionsByEmail() {
  return new Map(permissionRows().map((cells) => [String(cells[0]).trim().toLowerCase(), positionOf(cells)]));
}

function listAllRequests(user, payload) {
  requireTreasurer(user);
  const status = typeof payload.status === "string" ? payload.status : "";
  const positions = positionsByEmail();
  return dataRows(CLAIM_SHEET, CLAIM_HEADER.length)
    .filter((row) => !status || cellText(row[COL["狀態"]]) === status)
    .map((row) => reviewedClaim(row, positions))
    .sort(newestFirst);
}

// One claim for the treasurer's detail page, or null once it is gone.
function getRequest(user, payload) {
  requireTreasurer(user);
  const id = typeof payload.id === "string" ? payload.id.trim() : "";
  const row = id && dataRows(CLAIM_SHEET, CLAIM_HEADER.length).find((cells) => cellText(cells[COL["id"]]) === id);
  return row ? reviewedClaim(row, positionsByEmail()) : null;
}

function reviewRequest(user, payload) {
  requireTreasurer(user);
  const id = typeof payload.id === "string" ? payload.id.trim() : "";
  const target = REVIEW_STATUSES.includes(payload.status) ? payload.status : "";
  if (!target) throw appError("bad_request", "不支援的審核動作。");
  const note = requiredText(payload.note, LIMITS.description, "審核備註", target === STATUS_REJECTED);
  return withLock(() => {
    const rows = dataRows(CLAIM_SHEET, CLAIM_HEADER.length);
    const index = rows.findIndex((row) => cellText(row[COL["id"]]) === id);
    if (!id || index < 0) throw missingClaim();
    const status = cellText(rows[index][COL["狀態"]]);
    if (status === target) throw appError("invalid", `這筆申請已經是「${status}」。`);
    // Leaving 已付款 takes the payment out of the ledger as well. The sheet goes first and is put back
    // if the ledger refuses (a locked month) or fails, so the two never disagree.
    const before = rows[index].slice(COL["狀態"], COL["狀態"] + 5);
    setSheetStatus(index, target, user.email, note);
    try {
      revokePayment(id, target);
    } catch (error) {
      tab(CLAIM_SHEET).getRange(index + 2, COL["狀態"] + 1, 1, 5).setValues([before.map((cell) => safeCell(cellText(cell)))]);
      throw error;
    }
    forgetSummary();
    appendLog(user.email, `reviewRequest:${target}`, id);
    return { id, status: target };
  });
}

// 狀態 through 更新時間 are five columns in a row, written as one range. Call inside withLock.
function setSheetStatus(index, status, email, note) {
  const now = new Date().toISOString();
  tab(CLAIM_SHEET).getRange(index + 2, COL["狀態"] + 1, 1, 5)
    .setValues([[status, email, now, note, now].map(safeCell)]);
}

// Receipts are served through the backend, so nobody needs direct access to the Drive folder.
// The caller names a claim and a position, never a Drive file id.
function getAttachment(user, payload) {
  const id = typeof payload.id === "string" ? payload.id.trim() : "";
  const row = dataRows(CLAIM_SHEET, CLAIM_HEADER.length).find((cells) => cellText(cells[COL["id"]]) === id);
  if (!id || !row || !(user.role === "treasurer" || ownsRow(user, row))) throw missingClaim();
  const fileId = Number.isInteger(payload.index) ? attachmentIds(row)[payload.index] : null;
  if (!fileId) throw appError("not_found", "找不到這個附件。");
  let blob;
  try {
    blob = DriveApp.getFileById(fileId).getBlob();
  } catch (error) {
    console.error(error);
    throw appError("not_found", "附件已不在雲端硬碟，可能被移動或刪除。");
  }
  return { name: blob.getName(), type: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
}

// The applicant edits their own claim: any field, the activity and the receipts. A paid claim keeps
// its amount and status; an approved or rejected one goes back to 待審核 for another look.
// The form sends an id for each edit, so a retry after a lost reply gets the saved result instead of
// adding its receipts twice.
const EDIT_CACHE_SECONDS = 21600;

function editRequest(user, payload) {
  const id = typeof payload.id === "string" ? payload.id.trim() : "";
  const cache = CacheService.getScriptCache();
  const editKey = typeof payload.editId === "string" && CLAIM_ID_PATTERN.test(payload.editId) ? `edit:${user.email}:${payload.editId}` : "";
  const saved = () => (editKey ? JSON.parse(cache.get(editKey) || "null") : null);
  const earlier = saved();
  if (earlier) return earlier;
  const added = decodeAttachments(payload.attachments);
  const owner = (user.name || user.email.split("@")[0]).replace(/[^\p{L}\p{N}_-]/gu, "") || "applicant";
  const findRow = () => {
    const rows = dataRows(CLAIM_SHEET, CLAIM_HEADER.length);
    const index = rows.findIndex((row) => cellText(row[COL["id"]]) === id);
    if (!id || index < 0 || !ownsRow(user, rows[index])) throw missingClaim();
    return { index, row: rows[index] };
  };

  // First pass: check the claim and settle the folder, so files can be written outside the lock.
  const plan = withLock(() => {
    const { row } = findRow();
    const current = attachmentIds(row);
    const keep = Array.isArray(payload.keep) ? current.filter((_, position) => payload.keep.includes(position)) : current;
    if (keep.length + added.length > LIMITS.files) throw appError("invalid", `一次最多上傳 ${LIMITS.files} 個附件。`);
    const moving = Boolean(payload.activityId || payload.activityName);
    const date = validateClaim({ ...payload, amount: 1 }).date;
    const activity = moving ? null : { folder: claimFolder(row, current), label: cellText(row[COL["活動／社課"]]) };
    return { keep, removed: current.filter((fileId) => !keep.includes(fileId)), activity, moving, date };
  });
  if (plan.moving) plan.activity = resolveActivity(payload, plan.date.slice(0, 7));

  const created = [];
  try {
    added.forEach((file, position) => {
      const name = `${Utilities.formatDate(new Date(), TIME_ZONE, "yyyy-MM-dd")}_${owner}_${id}_${Date.now()}_${position + 1}.${file.extension}`;
      created.push(plan.activity.folder.createFile(Utilities.newBlob(file.bytes, file.mimeType, name)));
    });
    const result = withLock(() => {
      const done = saved();
      if (done) return { done };
      const { index, row } = findRow();
      const status = cellText(row[COL["狀態"]]);
      const claim = validateClaim({ ...payload, amount: status === STATUS_PAID ? Number(row[COL["金額"]]) : payload.amount });
      const next = row.slice();
      next[COL["消費日期"]] = claim.date;
      next[COL["金額"]] = claim.amount;
      next[COL["主項目"]] = claim.parent;
      next[COL["副項目"]] = claim.child;
      next[COL["活動／社課"]] = plan.activity.label;
      if (plan.moving) next[COL["活動資料夾 id"]] = plan.activity.folder.getId();
      next[COL["店家"]] = claim.vendor;
      next[COL["說明"]] = claim.description;
      next[COL["附件"]] = [...plan.keep, ...created.map((file) => file.getId())].join(",");
      if (status === STATUS_REJECTED || status === STATUS_APPROVED) next[COL["狀態"]] = STATUS_PENDING;
      next[COL["更新時間"]] = new Date().toISOString();
      claimTab().getRange(index + 2, 1, 1, CLAIM_HEADER.length).setValues([next.map((cell) => safeCell(cellText(cell)))]);
      appendLog(user.email, "editRequest", id);
      forgetSummary();
      const edited = claimFromRow(next);
      if (editKey) cache.put(editKey, JSON.stringify(edited), EDIT_CACHE_SECONDS);
      return edited;
    });
    if (result.done) {
      created.forEach((file) => {
        try { file.setTrashed(true); } catch (cleanupError) { console.error(cleanupError); }
      });
      return result.done;
    }
    // Receipts follow a changed activity into its folder; removed ones go to the Drive trash. Receipts
    // that could not move are counted, so the applicant is told they stayed in the old folder.
    let unmoved = 0;
    if (plan.moving) plan.keep.forEach((fileId) => {
      try {
        DriveApp.getFileById(fileId).moveTo(plan.activity.folder);
      } catch (error) {
        console.error(error);
        unmoved += 1;
      }
    });
    plan.removed.forEach((fileId) => {
      try { DriveApp.getFileById(fileId).setTrashed(true); } catch (error) { console.error(error); }
    });
    return unmoved ? { ...result, unmoved } : result;
  } catch (error) {
    created.forEach((file) => {
      try { file.setTrashed(true); } catch (cleanupError) { console.error(cleanupError); }
    });
    throw error;
  }
}

// The folder a claim's receipts live in: its activity folder by id, else its first receipt's folder,
// else the activity folder of the same name in its purchase month or the month before (claims sent
// before the id was kept), else the purchase month's folder. A folder deleted by hand in Drive is
// skipped, so new receipts never land in the trash. Call inside withLock.
function claimFolder(row, fileIds) {
  const folderId = cellText(row[COL["活動資料夾 id"]]);
  const lookups = [
    () => folderId && DriveApp.getFolderById(folderId),
    () => fileIds.length && DriveApp.getFileById(fileIds[0]).getParents().next()
  ];
  for (const lookup of lookups) {
    try {
      const folder = lookup();
      if (folder && !folder.isTrashed()) return folder;
    } catch (error) {
      console.error(error);
    }
  }
  const month = cellText(row[COL["消費日期"]]).slice(0, 7);
  const label = cellText(row[COL["活動／社課"]]);
  for (const name of [month, monthBefore(month)]) {
    const match = activityFolders(findMonthFolder(name)).find((item) => item.label === label);
    if (match) return match.folder;
  }
  return monthFolder(month);
}

// Removes the claim row and moves its receipts to the Drive trash; the claim goes to the ledger's
// trash, from which the web's 垃圾桶 can restore both for 30 days.
function withdrawRequest(user, payload) {
  const id = typeof payload.id === "string" ? payload.id.trim() : "";
  if (!id) throw missingClaim();
  const fileIds = withLock(() => {
    const rows = dataRows(CLAIM_SHEET, CLAIM_HEADER.length);
    const index = rows.findIndex((row) => cellText(row[COL["id"]]) === id);
    const row = rows[index];
    if (!row || !(user.role === "treasurer" || ownsRow(user, row))) throw missingClaim();
    if (!WITHDRAWABLE.includes(cellText(row[COL["狀態"]]))) {
      throw appError("invalid", "已核准或已付款的申請不能撤銷，請聯絡總務。");
    }
    // The ledger's trash first: if writing it fails, the row stays and nothing is lost.
    trashWithdrawnClaim(row, attachmentIds(row));
    tab(CLAIM_SHEET).deleteRow(index + 2);
    appendLog(user.email, "withdrawRequest", id);
    forgetSummary();
    return attachmentIds(row);
  });
  fileIds.forEach((fileId) => {
    try { DriveApp.getFileById(fileId).setTrashed(true); } catch (error) { console.error(error); }
  });
  return { id };
}

// Totals only, worked out from the ledger with the latest claims merged in (not saved).
// syncedAt is when the ledger last changed; only the treasurer gets the review count.
function getSummary(user) {
  const cache = CacheService.getScriptCache();
  let summary = JSON.parse(cache.get(SUMMARY_CACHE_KEY) || "null");
  if (!summary) {
    const doc = readLedger();
    const rows = dataRows(CLAIM_SHEET, CLAIM_HEADER.length);
    if (doc) mergeSheetClaims(doc.ledger, sheetClaims(rows));
    summary = {
      items: doc ? summaryRows(doc.ledger, currentMonth()) : [],
      syncedAt: doc ? doc.savedAt : "",
      pendingReview: rows.filter((row) => cellText(row[COL["狀態"]]) === STATUS_PENDING).length
    };
    cache.put(SUMMARY_CACHE_KEY, JSON.stringify(summary), SUMMARY_CACHE_SECONDS);
  }
  // Only the treasurer gets the review count.
  if (user.role !== "treasurer") delete summary.pendingReview;
  return summary;
}
