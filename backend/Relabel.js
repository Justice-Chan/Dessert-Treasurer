// One-time, December 2026: activity folders were renamed by hand from 01_泡芙實作課 to
// 泡芙實作課（第一堂）, but claims sent before still carry the old names. In the Apps Script editor, run
// previewActivityRelabel to log what would change, then applyActivityRelabel to write it. The app and
// the web pick up the new names on their next sync. Delete this file once it has been run.

function previewActivityRelabel() {
  logRelabels(activityRelabels());
}

function applyActivityRelabel() {
  withLock(() => {
    const changes = activityRelabels();
    logRelabels(changes);
    const sheet = tab(CLAIM_SHEET);
    changes.filter((change) => change.label).forEach((change) => {
      sheet.getRange(change.index + 2, COL["活動／社課"] + 1).setValue(safeCell(change.label));
    });
    appendLog("Apps Script editor", "relabelActivities", String(changes.filter((change) => change.label).length));
    forgetSummary();
  });
}

function logRelabels(changes) {
  changes.forEach((change) => console.log(change.label
    ? `${change.id}: ${change.current} → ${change.label}`
    : `${change.id}: ${change.current} → 找不到對應的資料夾，未修改`));
  console.log(`共 ${changes.filter((change) => change.label).length} 筆要改，${changes.filter((change) => !change.label).length} 筆找不到。`);
}

// Rows whose activity differs from their folder's name: label is the new name, or "" when no folder
// could be told apart.
function activityRelabels() {
  return dataRows(CLAIM_SHEET, CLAIM_HEADER.length)
    .map((row, index) => ({ index, id: cellText(row[COL["id"]]), current: cellText(row[COL["活動／社課"]]), label: relabelFor(row) }))
    .filter((change) => change.current && change.label !== change.current);
}

// A claim's folder is its first receipt's folder; without receipts, the one folder in its months
// that has the old name's activity.
function relabelFor(row) {
  const current = cellText(row[COL["活動／社課"]]);
  const fileId = attachmentIds(row)[0];
  if (fileId) {
    try {
      const folder = parseActivityFolder(DriveApp.getFileById(fileId).getParents().next());
      return folder.label || current;
    } catch (error) {
      console.error(error);
    }
  }
  const name = current.replace(/（第 \d+ 堂）$/, "").replace(SESSION_SUFFIX, "").trim();
  const candidates = [...new Set([claimMonth(row), submittedMonth(row)])]
    .flatMap((month) => activityFolders(findMonthFolder(month)))
    .filter((folder) => folder.name === name);
  if (candidates.some((folder) => folder.label === current)) return current;
  const renamed = candidates.filter((folder) => folder.label);
  if (!candidates.length) return current;
  return renamed.length === 1 && candidates.length === 1 ? renamed[0].label : "";
}
