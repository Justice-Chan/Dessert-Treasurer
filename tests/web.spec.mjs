// Tests for the web dashboard (web/), served at /dashboard/ with a stand-in for the Apps Script
// backend. Sign-in is skipped by starting with a stored token, as a reload in the same tab does.
import { expect, test } from "@playwright/test";

const pad = (number) => String(number).padStart(2, "0");
const now = new Date();
const month = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
const today = `${month}-${pad(now.getDate())}`;
const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
const previousMonth = `${lastMonth.getFullYear()}-${pad(lastMonth.getMonth() + 1)}`;
const earlier = new Date(now.getFullYear(), now.getMonth() - 2, 1);
const monthBefore = `${earlier.getFullYear()}-${pad(earlier.getMonth() + 1)}`;
const monthEnd = `${month}-${pad(new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate())}`;

const treasurer = { email: "t@example.com", role: "treasurer", position: "總務", name: "總務" };
const officer = { email: "o@example.com", role: "officer", position: "活動", name: "幹部" };
const expense = { "食材與耗材": ["乳品", "粉類"], "行政庶務": ["雜支"] };
const income = { "社費與會費": ["補繳"] };

const claim = (id, status, applicantEmail, extra = {}) => ({
  id, status, applicantEmail, applicantName: applicantEmail.split("@")[0], applicantPosition: "活動", date: `${month}-01`,
  amount: 380, parent: "食材與耗材", child: "粉類", activity: "社課", vendor: "", description: "", attachmentCount: 0,
  createdAt: `${month}-01T00:00:00Z`, editable: "full", month, canWithdraw: status === "待審核" || status === "退回", reviewNote: "", ...extra
});

// Answers the dashboard's calls from memory, as backend/*.js would, and records each call.
function mockBackend(user) {
  const backend = {
    user,
    calls: [],
    claims: [claim("c1", "已核准", "o@example.com"), claim("c2", "待審核", "t@example.com", { amount: 120, child: "乳品" }), claim("c3", "待審核", "o@example.com", { amount: 60 })],
    ledger: {
      version: 1,
      entries: [
        { id: "e1", date: `${month}-01`, type: "income", parent: "社費與會費", child: "補繳", amount: 300, accountId: "cash", note: "林同學", claimId: "" },
        { id: "e2", date: `${month}-01`, type: "expense", parent: "行政庶務", child: "雜支", amount: 50, accountId: "cash", note: "膠帶", claimId: "" },
        { id: "e3", date: "2025-10-03", type: "expense", parent: "行政庶務", child: "雜支", amount: 90, accountId: "cash", note: "甲｜無憑證註記", claimId: "c9", activity: "杜拜巧克力" }
      ],
      accounts: [
        { id: "cash", name: "現金", type: "cash", openingDate: "2026-01-01", openingBalance: 1000, deletedAt: "" },
        { id: "bank", name: "社團帳戶", type: "bank", openingDate: "2026-01-01", openingBalance: 5000, deletedAt: "" }
      ],
      payments: [],
      months: { [month]: { balance: 6250, accounts: [{ name: "現金", amount: 1250 }, { name: "社團帳戶", amount: 5000 }], income: 300, expense: 50 } },
      lockedUntil: "",
      categories: { income, expense },
      trash: [
        { id: "t1", kind: "claim", deletedAt: new Date().toISOString(), date: `${month}-01`, type: "expense", amount: 60, parent: "食材與耗材", child: "粉類", note: "", person: "幹部", activity: "社課" },
        { id: "t2", kind: "entry", deletedAt: "2020-01-01T00:00:00Z", date: `${month}-01`, type: "income", amount: 30, parent: "社費與會費", child: "補繳", note: "林同學", person: "", activity: "" }
      ]
    },
    handle(action, payload) {
      const ledger = backend.ledger;
      switch (action) {
        case "whoami": return { ...backend.user, categories: expense, limits: { files: 5, fileBytes: 5242880, category: 30 } };
        case "getSummary": return { items: [], syncedAt: "" };
        case "getLedger": return ledger;
        case "listActivities": return payload.month === month
          ? [{ id: "a1", name: "社課", label: "社課", month }, { id: "a2", name: "杜拜巧克力", label: "杜拜巧克力", month: previousMonth }]
          : [{ id: "a2", name: "杜拜巧克力", label: "杜拜巧克力", month: previousMonth }, { id: "a3", name: "期初大會", label: "期初大會", month: monthBefore }];
        case "submitRequest": return { id: "c-new" };
        case "listMyRequests": return backend.claims.filter((item) => item.applicantEmail === backend.user.email);
        case "listAllRequests": return backend.claims.filter((item) => !payload.status || item.status === payload.status);
        case "saveEntry": {
          const entry = { ...payload.entry, id: payload.entry.id || "e-new", claimId: "" };
          ledger.entries = [...ledger.entries.filter((item) => item.id !== entry.id), entry];
          return ledger;
        }
        case "restoreTrash":
          ledger.trash = ledger.trash.filter((item) => item.id !== payload.id);
          return ledger;
        case "trashEntry":
          ledger.entries = ledger.entries.filter((item) => item.id !== payload.id);
          return ledger;
        case "payClaim":
          backend.claims.find((item) => item.id === payload.id).status = "已付款";
          ledger.payments.push({ id: payload.id, date: payload.date, accountId: payload.accountId });
          return ledger;
        default: throw new Error(`not in the stand-in: ${action}`);
      }
    }
  };
  return backend;
}

async function openDashboard(page, user, view = "overview", setup = () => {}) {
  const backend = mockBackend(user);
  setup(backend);
  await page.route("https://accounts.google.com/**", (route) => route.fulfill({
    contentType: "text/javascript",
    body: "window.google = { accounts: { id: { initialize() {}, renderButton() {}, prompt() {}, disableAutoSelect() {} } } };"
  }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
  await page.route("https://script.google.com/**", async (route) => {
    const { action, payload } = JSON.parse(route.request().postData());
    backend.calls.push([action, payload]);
    // A test may hold an action's answer back, to see what happens meanwhile.
    if (backend.hold?.[action]) await backend.hold[action];
    let body;
    try {
      body = { ok: true, data: backend.handle(action, payload) };
    } catch (error) {
      body = { ok: false, error: { code: "invalid", message: error.message } };
    }
    await route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url");
  await page.addInitScript(({ token, view, user }) => {
    sessionStorage.setItem("dashboard-id-token", token);
    sessionStorage.setItem("dashboard-view", view);
    sessionStorage.setItem("dashboard-user", JSON.stringify(user));
  }, { token: `x.${payload}.y`, view, user });
  await page.goto("/dashboard/");
  return backend;
}

const drawerItems = (page) => page.locator("#drawer li:not([hidden]) button").evaluateAll((buttons) => buttons.map((button) => button.firstChild.textContent.trim()));

test("the treasurer's drawer has the ledger and no My claims; an officer's has the reverse", async ({ page, browser }) => {
  await openDashboard(page, treasurer);
  await expect(page.locator("#overview")).toBeVisible();
  expect(await drawerItems(page)).toEqual(["總覽", "記帳", "新增報帳", "審核報帳", "垃圾桶"]);
  const other = await browser.newPage();
  await openDashboard(other, officer);
  await expect(other.locator("#overview")).toBeVisible();
  expect(await drawerItems(other)).toEqual(["總覽", "我的申請", "新增報帳"]);
  await other.close();
});

test("the ledger page shows the backend's figures, groups by day and filters", async ({ page }) => {
  await openDashboard(page, treasurer, "ledger");
  await expect(page.locator("#ledgerBalance")).toHaveText("$6,250");
  await expect(page.locator("#ledgerAccounts")).toHaveText("現金 $1,250 · 社團帳戶 $5,000");
  await expect(page.locator("#ledgerNet")).toHaveText("+$250");
  await expect(page.locator(".ledger-day")).toHaveCount(1);
  await expect(page.locator(".ledger-day")).toContainText("+$250");
  await expect(page.locator("#ledgerCount")).toHaveText("2 筆");
  await page.locator('[data-ledger-filter="expense"]').click();
  await expect(page.locator("#ledgerCount")).toHaveText("1 筆");
  await expect(page.locator("#ledgerList")).toContainText("雜支");
  await expect(page.locator("#ledgerList")).not.toContainText("補繳");
  // No month after this one, and none before the first the backend sent.
  await expect(page.locator("#ledgerNext")).toBeDisabled();
  await expect(page.locator("#ledgerPrev")).toBeDisabled();
});

test("the ledger search covers every month and finds a claim payment by its activity", async ({ page }) => {
  await openDashboard(page, treasurer, "ledger");
  await page.locator("#ledgerSearch").fill("杜拜");
  await expect(page.locator("#ledgerCount")).toHaveText("1 筆 · −$90");
  await expect(page.locator(".ledger-day")).toContainText("2025/10/3");
  await expect(page.locator("#ledgerList")).toContainText("報銷付款 · 甲 · 杜拜巧克力 · 現金");
  await page.locator("#ledgerSearch").fill("");
  await expect(page.locator("#ledgerCount")).toHaveText("2 筆");
});

test("adding and deleting an entry goes through the backend", async ({ page }) => {
  const backend = await openDashboard(page, treasurer, "ledger");
  await expect(page.locator("#ledgerBalance")).toHaveText("$6,250");
  await page.locator("#newEntry").click();
  await expect(page.locator("#entryFormTitle")).toHaveText("新增收支");
  await expect(page.locator("#entryDelete")).toBeHidden();
  await page.locator("#entryAmount").fill("80");
  await page.locator("#entryAccount").selectOption("bank");
  await page.locator("#entryNote").fill("海報");
  await page.locator("#entrySubmit").click();
  await expect(page.locator("#message")).toHaveText("已新增這筆紀錄。");
  const saved = backend.calls.find(([action]) => action === "saveEntry")[1].entry;
  expect(saved).toMatchObject({ id: "", type: "expense", date: today, parent: "食材與耗材", child: "乳品", amount: 80, accountId: "bank", note: "海報" });

  page.once("dialog", (dialog) => dialog.accept());
  await page.locator("#ledgerList button", { hasText: "海報" }).click();
  await expect(page.locator("#entryFormTitle")).toHaveText("編輯收支");
  await page.locator("#entryDelete").click();
  await expect(page.locator("#message")).toHaveText("已刪除這筆紀錄。");
  expect(backend.calls.find(([action]) => action === "trashEntry")[1]).toEqual({ id: "e-new" });
  await expect(page.locator("#ledgerList")).not.toContainText("海報");
});

test("entries in a locked month cannot be opened", async ({ page }) => {
  await openDashboard(page, treasurer, "ledger", (backend) => { backend.ledger.lockedUntil = monthEnd; });
  await expect(page.locator("#ledgerLocked")).toBeVisible();
  await page.locator("#ledgerList button", { hasText: "膠帶" }).click();
  await expect(page.locator("#message")).toContainText("已鎖定");
  await expect(page.locator("#entryForm")).toBeHidden();
});

test("a reload loads its page alongside whoami instead of after it", async ({ page }) => {
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const backend = await openDashboard(page, treasurer, "review", (stand) => { stand.hold = { whoami: held }; });
  // The list arrives while whoami is still out.
  await expect(page.locator("#reviewList button")).toHaveCount(2);
  expect(backend.calls.map(([action]) => action).sort()).toEqual(["listAllRequests", "whoami"]);
  release();
  // whoami's categories arrive, and the page is not loaded a second time.
  await expect.poll(() => page.evaluate(() => Object.keys(categories).length)).toBeGreaterThan(0);
  expect(backend.calls.filter(([action]) => action === "listAllRequests")).toHaveLength(1);
  await expect(page.locator("#message")).toBeHidden();
});

test("the review list filters by status without asking again, and is drawn at once when reopened", async ({ page }) => {
  const backend = await openDashboard(page, treasurer, "review");
  const listings = () => backend.calls.filter(([action]) => action === "listAllRequests").length;
  await expect(page.locator("#reviewList button")).toHaveCount(2);
  await page.locator("#reviewStatus").selectOption("已核准");
  await expect(page.locator("#reviewList button")).toHaveCount(1);
  await page.locator("#reviewStatus").selectOption("");
  await expect(page.locator("#reviewList button")).toHaveCount(3);
  expect(listings()).toBe(1);
  // Back from a claim: the list shows at once, without 載入中…, while a fresh copy loads.
  let release;
  backend.hold = { listAllRequests: new Promise((resolve) => { release = resolve; }) };
  await page.locator("#reviewList button").first().click();
  await page.locator("#detailBack").click();
  await expect(page.locator("#reviewList button")).toHaveCount(3);
  await expect(page.locator("#message")).toBeHidden();
  release();
  await expect.poll(listings).toBe(2);
});

test("paying a claim asks for a date and an account", async ({ page }) => {
  const backend = await openDashboard(page, treasurer, "review");
  await page.locator("#reviewStatus").selectOption("已核准");
  await page.locator("#reviewList button").first().click();
  await expect(page.locator("#detail")).toBeVisible();
  // For an approved claim, paying is the first choice, so its fields show at once.
  await expect(page.locator("#reviewNextStatus")).toHaveValue("已付款");
  await expect(page.locator("#payFields")).toBeVisible();
  await page.locator("#reviewNextStatus").selectOption("退回");
  await expect(page.locator("#payFields")).toBeHidden();
  await page.locator("#reviewNextStatus").selectOption("已付款");
  await expect(page.locator("#applyStatus")).toHaveText("記錄付款");
  // Claims are usually paid from the club's bank account.
  await expect(page.locator("#payAccount")).toHaveValue("bank");
  await page.locator("#applyStatus").click();
  await expect(page.locator("#message")).toHaveText("已記錄付款，帳本已扣款。");
  expect(backend.calls.find(([action]) => action === "payClaim")[1]).toEqual({ id: "c1", date: today, accountId: "bank", note: "" });
});

test("the treasurer edits their own claim from its detail page and returns there", async ({ page }) => {
  const backend = await openDashboard(page, treasurer, "review");
  await expect(page.locator("#reviewList")).toContainText("本人");
  await page.locator("#reviewList button", { hasText: "本人" }).click();
  await expect(page.locator("#detailEdit")).toBeVisible();
  await page.locator("#detailEdit button").click();
  await expect(page.locator("#claimFormTitle")).toHaveText("修改報帳");
  await expect(page.locator("#claimAmount")).toHaveValue("120");
  await page.locator("#claimCancel").click();
  await expect(page.locator("#detail")).toBeVisible();
  // Saving returns to the detail page, which looks up that one claim again.
  backend.handle = ((handle) => (action, payload) => {
    if (action === "editRequest") return { ...backend.claims.find((item) => item.id === payload.id), unmoved: 1 };
    if (action === "getRequest") return backend.claims.find((item) => item.id === payload.id);
    return handle(action, payload);
  })(backend.handle);
  await page.locator("#detailEdit button").click();
  await page.locator("#claimSubmit").click();
  await expect(page.locator("#message")).toHaveText("已儲存修改；有 1 張收據沒能移到新的活動資料夾，仍在原資料夾。");
  expect(backend.calls.find(([action]) => action === "editRequest")[1].editId).toMatch(/^[0-9a-f-]{36}$/);
  await expect(page.locator("#detail")).toBeVisible();
  expect(backend.calls.find(([action]) => action === "getRequest")[1]).toEqual({ id: "c2" });
  // Someone else's claim has no edit button.
  await page.locator("#detailBack").click();
  await page.locator("#reviewList button", { hasNotText: "本人" }).first().click();
  await expect(page.locator("#detailEdit")).toBeHidden();
});

test("an officer's claim opens for editing, where a pending one can be withdrawn", async ({ page }) => {
  const backend = await openDashboard(page, officer, "myClaims");
  await expect(page.locator("#claimList button")).toHaveCount(2);
  await page.locator("#claimList button", { hasText: "已核准" }).click();
  await expect(page.locator("#claimFormTitle")).toHaveText("修改報帳");
  await expect(page.locator("#claimWithdraw")).toBeHidden();
  await page.locator("#claimCancel").click();
  await page.locator("#claimList button", { hasText: "待審核" }).click();
  await expect(page.locator("#claimWithdraw")).toBeVisible();
  backend.handle = ((handle) => (action, payload) => (action === "withdrawRequest" ? { id: payload.id } : handle(action, payload)))(backend.handle);
  page.once("dialog", (dialog) => dialog.accept());
  await page.locator("#claimWithdraw").click();
  await expect(page.locator("#message")).toHaveText("已撤銷這筆申請。");
  expect(backend.calls.find(([action]) => action === "withdrawRequest")[1]).toEqual({ id: "c3" });
  await expect(page.locator("#myClaims")).toBeVisible();
});

test("the activity menu covers the purchase month and the month before, and follows the date", async ({ page }) => {
  const backend = await openDashboard(page, officer, "claimForm");
  const groups = () => page.locator("#claimActivity optgroup").evaluateAll((items) => items.map((item) => item.label));
  await expect(page.locator("#claimActivity option")).toHaveText(["社課", "杜拜巧克力", "其他（新活動）"]);
  expect(await groups()).toEqual([`${Number(month.slice(5))} 月`, `${Number(previousMonth.slice(5))} 月`]);
  expect(backend.calls.find(([action]) => action === "listActivities")[1]).toEqual({ month });
  await page.locator("#claimActivity").selectOption("杜拜巧克力");
  await page.locator("#claimDateButton").click();
  await page.locator("#calendarPrev").click();
  await page.locator("#calendarDays button:not(:disabled)", { hasText: /^15$/ }).click();
  await expect(page.locator("#claimActivity option")).toHaveText(["杜拜巧克力", "期初大會", "其他（新活動）"]);
  expect(backend.calls.filter(([action]) => action === "listActivities").pop()[1]).toEqual({ month: previousMonth });
  // The pick stays on the same activity.
  await expect(page.locator("#claimActivity")).toHaveValue("a2");
  await page.locator("#claimActivity").selectOption("期初大會");
  await page.locator("#claimAmount").fill("90");
  await page.locator("#claimSubmit").click();
  await expect.poll(() => backend.calls.find(([action]) => action === "submitRequest")?.[1]).toMatchObject({ date: `${previousMonth}-15`, activityId: "a3", id: expect.stringMatching(/^[0-9a-f-]{36}$/) });
});

test("the treasurer's 垃圾桶 lists what was deleted and restores it", async ({ page }) => {
  const backend = await openDashboard(page, treasurer, "trash");
  await expect(page.locator("#trashCount")).toHaveText("2 筆");
  await expect(page.locator("#trashList li").first()).toContainText("報帳 · 食材與耗材 / 粉類");
  await expect(page.locator("#trashList li").first()).toContainText("幹部 · 社課 · 還剩 30 天");
  await expect(page.locator("#trashList li").nth(1)).toContainText("還剩 0 天");
  await page.locator("#trashList li").first().getByRole("button", { name: "還原" }).click();
  await expect(page.locator("#message")).toHaveText("已還原這筆報帳，收據也一併放回。");
  expect(backend.calls.find(([action]) => action === "restoreTrash")[1]).toEqual({ id: "t1" });
  await expect(page.locator("#trashCount")).toHaveText("1 筆");
});
