// Preparing to move the receipts folder to another account. driveInventory is run by hand from the
// Apps Script editor and changes nothing: it lists who owns each folder and file under
// DRIVE_FOLDER_ID and LEDGER_FOLDER_ID, which items owned by someone else the claims or the ledger
// point to, and who owns the sheet, the ledger and the backups. Items this script's account owns
// keep their ids when moved; the others need their owner to hand them over, or a copy with new ids.

const INVENTORY_LIST_LIMIT = 200;

function ownerOf(item) {
  try {
    const owner = item.getOwner();
    return owner ? owner.getEmail() : "（共用雲端硬碟）";
  } catch (error) {
    return "（無法讀取）";
  }
}

// Every folder and file under a folder, outside the trash, with its path.
function walkFolder(folder, path, visit) {
  const folders = folder.getFolders();
  while (folders.hasNext()) {
    const child = folders.next();
    if (child.isTrashed()) continue;
    const childPath = `${path}/${child.getName()}`;
    visit(child, childPath, "folder");
    walkFolder(child, childPath, visit);
  }
  const files = folder.getFiles();
  while (files.hasNext()) {
    const file = files.next();
    if (!file.isTrashed()) visit(file, `${path}/${file.getName()}`, "file");
  }
}

// Drive ids the books point to: receipts and activity folders on the sheet, receipt links on the
// ledger's claims, and the receipts of withdrawn claims kept for restoring.
function referencedDriveIds() {
  const ids = new Set();
  dataRows(CLAIM_SHEET, CLAIM_HEADER.length).forEach((row) => {
    attachmentIds(row).forEach((id) => ids.add(id));
    const folderId = cellText(row[COL["活動資料夾 id"]]);
    if (folderId) ids.add(folderId);
  });
  const doc = readLedger();
  if (doc) {
    doc.ledger.claims.forEach((claim) => {
      for (const match of String((claim && claim.receipt) || "").matchAll(/\/d\/([\w-]{10,})/g)) ids.add(match[1]);
    });
    doc.ledger.trash.forEach((item) => (item.fileIds || []).forEach((id) => ids.add(id)));
  }
  return ids;
}

function driveInventory() {
  const props = PropertiesService.getScriptProperties();
  const ledger = ledgerFile();
  // The script's own account: it owns My Drive's root, and the ledger file it created.
  let me = ownerOf(DriveApp.getRootFolder());
  if (me.startsWith("（") && ledger) me = ownerOf(ledger);
  const referenced = referencedDriveIds();
  const visited = new Set();
  const lines = [`執行帳號：${me}`, `報帳與帳本引用的雲端硬碟項目：${referenced.size} 個`];

  const roots = [["收據資料夾", props.getProperty("DRIVE_FOLDER_ID")], ["帳本資料夾", props.getProperty(LEDGER_FOLDER_PROPERTY)]]
    .filter(([, id], index, list) => id && list.findIndex(([, other]) => other === id) === index);
  roots.forEach(([label, id]) => {
    let root;
    try {
      root = DriveApp.getFolderById(id);
    } catch (error) {
      lines.push("", `${label}：無法開啟（${error.message}）`);
      return;
    }
    const counts = {};
    const others = [];
    const add = (item, path, kind) => {
      const owner = ownerOf(item);
      visited.add(item.getId());
      counts[owner] = counts[owner] || { folder: 0, file: 0 };
      counts[owner][kind] += 1;
      if (owner !== me) others.push({ path, kind, owner, used: referenced.has(item.getId()) });
    };
    add(root, root.getName(), "folder");
    walkFolder(root, root.getName(), add);

    lines.push("", `${label}「${root.getName()}」，擁有者 ${ownerOf(root)}`);
    Object.entries(counts).forEach(([owner, count]) => {
      lines.push(`  ${owner === me ? "執行帳號" : owner}：資料夾 ${count.folder} 個、檔案 ${count.file} 個`);
    });
    if (others.length) {
      const used = others.filter((item) => item.used).length;
      lines.push(`  不屬於執行帳號：${others.length} 個，其中 ${used} 個被報帳或帳本引用（標 ★）`);
      others.slice(0, INVENTORY_LIST_LIMIT).forEach((item) => {
        lines.push(`  ${item.used ? "★" : "・"} ${item.path}${item.kind === "folder" ? "/" : ""}（${item.owner}）`);
      });
      if (others.length > INVENTORY_LIST_LIMIT) lines.push(`  …另有 ${others.length - INVENTORY_LIST_LIMIT} 個未列出`);
    } else {
      lines.push("  全部屬於執行帳號，搬移後 id 不變。");
    }
  });

  // Referenced items outside both folders, e.g. moved away by hand.
  const outside = [...referenced].filter((id) => !visited.has(id));
  if (outside.length) lines.push("", `不在上述資料夾裡、但被引用的項目：${outside.length} 個（可能已刪除或被移到別處）`);

  lines.push("", "其他：");
  const single = (label, open) => {
    try {
      const item = open();
      lines.push(`  ${label}：${item ? `${item.getName()}，擁有者 ${ownerOf(item)}` : "尚未建立"}`);
    } catch (error) {
      lines.push(`  ${label}：無法開啟（${error.message}）`);
    }
  };
  single("試算表", () => DriveApp.getFileById(property("SHEET_ID")));
  single("雲端帳本", () => ledger);
  single("備份資料夾", () => {
    const id = props.getProperty(BACKUP_FOLDER_PROPERTY);
    return id ? DriveApp.getFolderById(id) : null;
  });

  lines.forEach((line) => console.log(line));
  return lines;
}
