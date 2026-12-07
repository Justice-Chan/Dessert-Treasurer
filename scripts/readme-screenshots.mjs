// Retakes the README screenshots in docs/images/ from made-up records.
// Run `node scripts/dev-server.mjs` first, then `node scripts/readme-screenshots.mjs`.
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const out = "docs/images";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1380, height: 860 }, deviceScaleFactor: 2 });
await page.goto("http://localhost:8080/app/");
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForFunction(() => document.querySelector("#entryDate")?.value);

await page.evaluate(() => {
  const [cash, bank] = state.accounts;
  Object.assign(cash, { name: "社團現金", openingDate: "2026-09-01", openingBalance: 8000 });
  Object.assign(bank, { name: "社團帳戶", openingDate: "2026-09-01", openingBalance: 28000 });
  // Last month, so no record is dated after today; the overview and 記帳 open on it.
  const monthBefore = (value) => dateKey(new Date(Number(value.slice(0, 4)), Number(value.slice(5)) - 2, 1)).slice(0, 7);
  const month = monthBefore(today().slice(0, 7));
  const previous = monthBefore(month);
  selectedMonth = month;
  ledgerMonth = month;
  const day = (value, inMonth = month) => `${inMonth}-${String(value).padStart(2, "0")}`;
  let n = 0;
  const entry = (date, type, parent, child, amount, note = "", account = cash, method = "現金") =>
    ({ id: `shot-e${++n}`, date, type, title: child, parent, child, amount, method, accountId: account.id, note });
  state.entries = [
    entry(day(8, previous), "income", "社費與會費", "期初社費", 18000, "上學期社費 60 人", bank, "轉帳"),
    entry(day(15, previous), "expense", "活動與課程", "場地費", 1200, "期初社大"),
    entry(day(22, previous), "expense", "食材與耗材", "粉類", 860, "全聯"),
    entry(day(2), "income", "社費與會費", "單次活動費", 7200, "戚風蛋糕課 24 人", bank, "轉帳"),
    entry(day(4), "expense", "食材與耗材", "乳品", 1450, "鮮奶油、奶油"),
    entry(day(9), "expense", "活動與課程", "場地費", 1500, "烘焙教室", bank, "轉帳"),
    entry(day(14), "expense", "器具與設備", "小型器具", 980, "擠花袋、刮刀"),
    entry(day(18), "income", "社費與會費", "單次活動費", 4800, "司康課 16 人", bank, "轉帳"),
    entry(day(21), "expense", "食材與耗材", "糖與巧克力", 640, "司康課材料"),
    entry(day(24), "expense", "行政庶務", "文具印刷", 210, "海報紙")
  ];
  const claim = (id, date, person, activity, parent, child, amount, status, extra = {}) =>
    ({ id, date, person, activity, title: child, parent, child, amount, status, paymentDate: "", paymentAccountId: "", receipt: "", attachments: [], note: "", ...extra });
  state.claims = [
    claim("2b0f6a52-6f0e-4c39-9d1e-0a6f00000001", day(25), "林小芸", "司康課", "食材與耗材", "餡料與醬", 520, "pending"),
    claim("2b0f6a52-6f0e-4c39-9d1e-0a6f00000002", day(20), "陳柏宇", "戚風蛋糕課", "活動與課程", "佈置", 760, "approved"),
    claim("2b0f6a52-6f0e-4c39-9d1e-0a6f00000003", day(12), "王思妤", "戚風蛋糕課", "器具與設備", "小型器具", 980, "paid", { paymentDate: day(14), paymentAccountId: cash.id }),
    claim("2b0f6a52-6f0e-4c39-9d1e-0a6f00000004", day(3), "張家豪", "", "行政庶務", "雜支", 120, "rejected")
  ];
  state.entries.find((item) => item.child === "小型器具").claimId = state.claims[2].id;
  state.people = ["吳宜庭", "李承恩", "周芷涵", "黃冠宇", "蔡佩珊", "許庭瑋"].map((name, i) =>
    ({ id: `shot-p${i}`, name, studentId: `F7411${String(i).padStart(4, "0")}`, department: "外文系", email: "" }));
  state.activities = [{
    id: "shot-a1", name: "司康課", date: day(18), fee: 300,
    attendance: state.people.map((person, i) => ({ personId: person.id, status: "attending", paid: i < 4 }))
  }];
  render();
});

const shot = async (section, file) => {
  await page.evaluate((name) => document.querySelector(`[data-section="${name}"]`).click(), section);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/${file}` });
};
await shot("overview", "overview.png");
await shot("ledger", "ledger.png");
await shot("reimburse", "claims.png");
await browser.close();
