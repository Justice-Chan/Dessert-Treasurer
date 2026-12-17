// The treasurer's 垃圾桶: entries deleted and claims withdrawn on the web or in the desktop app, kept
// in the shared ledger for 30 days. Restoring goes through the backend, which also puts a withdrawn
// claim's sheet row and receipts back.

const trashDays = 30;

async function openTrash() {
  show("trash");
  if (ledger) renderTrash();
  else showMessage("載入中…", false, true);
  try {
    await loadLedger();
    renderTrash();
    showMessage("");
  } catch (error) {
    reportError(error);
  }
}

function renderTrash() {
  const items = [...(ledger.trash || [])].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  $("#trashList").replaceChildren(...items.map(trashRow));
  $("#trashCount").textContent = `${items.length} 筆`;
  $("#trashEmpty").hidden = items.length > 0;
}

function trashRow(item) {
  const amount = item.type === "income" ? item.amount : -item.amount;
  const top = element("div", "claim-line");
  top.append(element("span", "", `${item.kind === "entry" ? "收支" : "報帳"} · ${item.parent} / ${item.child}`), element("strong", `claim-amount ${item.type}`, signed(amount)));
  const left = Math.max(0, trashDays - Math.floor((Date.now() - new Date(item.deletedAt).getTime()) / 86400000));
  const meta = element("div", "claim-meta", [item.date, item.person, item.activity, item.note, `還剩 ${left} 天`].filter(Boolean).join(" · "));
  const body = element("div", "review-row-body");
  body.append(top, meta);
  const restore = element("button", "link", "還原");
  restore.type = "button";
  restore.addEventListener("click", () => restoreTrashItem(item, restore));
  const row = element("div", "row trash-row");
  row.append(body, restore);
  const entry = element("li");
  entry.append(row);
  return entry;
}

async function restoreTrashItem(item, button) {
  button.disabled = true;
  showMessage("還原中…", false, true);
  try {
    ledger = await callBackend("restoreTrash", { id: item.id });
    renderTrash();
    showMessage(item.kind === "entry" ? "已還原這筆收支。" : "已還原這筆報帳，收據也一併放回。");
  } catch (error) {
    button.disabled = false;
    reportError(error);
  }
}
