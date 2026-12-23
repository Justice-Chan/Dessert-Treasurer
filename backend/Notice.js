// A daily email to the treasurer: claims waiting for review that were sent or edited since the last
// one. A day with none sends nothing. The recipients are whoever holds 總務 in 權限表, so a new
// treasurer gets it without a code change; a treasurer's own claims are left out.

const NOTICE_HOUR = 21;
const NOTICE_PROPERTY = "NOTICE_SENT_AT";
const SITE_URL = "https://justice-chan.github.io/Dessert-Treasurer/";

function dailyNotice() {
  // Folder renames first, so the email shows the current names; a failure there does not stop it.
  try {
    followActivityNames();
  } catch (error) {
    console.error(error);
  }
  const props = PropertiesService.getScriptProperties();
  const since = props.getProperty(NOTICE_PROPERTY);
  // Taken before reading, so a claim written while this runs is listed next time.
  const now = new Date().toISOString();
  // The first run only starts the count, rather than listing every claim ever sent.
  if (!since) return props.setProperty(NOTICE_PROPERTY, now);

  const treasurers = permissionRows(true)
    .filter((cells) => positionOf(cells) === TREASURER_POSITION)
    .map((cells) => String(cells[0]).trim().toLowerCase())
    .filter(Boolean);
  // With nobody to tell, the claims wait for the next run that has someone.
  if (!treasurers.length) return console.log("權限表沒有總務，未寄出通知。");

  const pending = dataRows(CLAIM_SHEET, CLAIM_HEADER.length).filter((row) => cellText(row[COL["狀態"]]) === STATUS_PENDING);
  const fresh = pending.filter((row) => cellText(row[COL["更新時間"]]) > since
    && !treasurers.includes(cellText(row[COL["申請人 email"]]).toLowerCase()));
  if (fresh.length) {
    const lines = fresh.map((row) => {
      const activity = cellText(row[COL["活動／社課"]]);
      return `・${cellText(row[COL["消費日期"]])}　${cellText(row[COL["申請人姓名"]])}　${activity ? `${activity}　` : ""}${Number(row[COL["金額"]]) || 0} 元`;
    });
    MailApp.sendEmail({
      to: treasurers.join(","),
      subject: `甜點社報帳：${fresh.length} 筆待審核`,
      name: "甜點社報帳",
      body: [
        "上次通知後新送出或修改後待審核的報帳：",
        "",
        ...lines,
        "",
        `目前待審核共 ${pending.length} 筆。`,
        `審核：${SITE_URL}`
      ].join("\n")
    });
  }
  props.setProperty(NOTICE_PROPERTY, now);
}

// Run once from the Apps Script editor. Replaces any earlier schedule, so running it again is safe.
// Counting starts now: claims sent before it are not mailed.
function setupDailyNotice() {
  ScriptApp.getProjectTriggers()
    .filter((trigger) => trigger.getHandlerFunction() === "dailyNotice")
    .forEach((trigger) => ScriptApp.deleteTrigger(trigger));
  ScriptApp.newTrigger("dailyNotice").timeBased().everyDays(1).atHour(NOTICE_HOUR).inTimezone(TIME_ZONE).create();
  PropertiesService.getScriptProperties().setProperty(NOTICE_PROPERTY, new Date().toISOString());
  console.log(`已排程：每天 ${NOTICE_HOUR} 點寄出待審核報帳摘要（沒有新的就不寄）。`);
}
