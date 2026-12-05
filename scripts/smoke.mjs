import { chromium } from "playwright-core";
import fs from "node:fs";

const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const base = "http://127.0.0.1:4317";
const out = ".review";
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ executablePath: edge, headless: true });

async function login(page, email) {
  await page.goto(base, { waitUntil: "networkidle" });
  await page.locator(".auth-demo__account", { hasText: email }).click();
  await page.waitForURL(/\/(lecturer|student|admin)/, { timeout: 15000 });
  await page.waitForTimeout(700);
}

async function visit(page, path, name, fullPage = true) {
  const errors = [];
  const listener = (msg) => {
    if (msg.type() === "error" && !msg.text().includes("401")) errors.push(msg.text());
  };
  const pageErrors = [];
  page.on("console", listener);
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto(base + path, { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/${name}.png`, fullPage });
  console.log(`VISIT ${path} -> h1=${(await page.locator("h1").first().innerText().catch(() => "?"))} errors=${errors.concat(pageErrors).join(" || ") || "none"}`);
  page.off("console", listener);
}

const lecturer = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const lp = await lecturer.newPage();
await login(lp, "Dr. Amara Mensah");
const liveHref = await lp.locator('a:has-text("Open live session")').getAttribute("href").catch(() => null);
await visit(lp, "/lecturer/courses", "lecturer-courses");
await visit(lp, "/lecturer/courses/1", "lecturer-course-detail");
await visit(lp, "/lecturer/sessions", "lecturer-sessions");
await visit(lp, "/lecturer/sessions/new", "lecturer-start-session");
if (liveHref) {
  await visit(lp, liveHref, "lecturer-live");
  await visit(lp, liveHref.replace("/live", "/review"), "lecturer-review");
} else {
  console.log("No live session link");
}
await visit(lp, "/lecturer/reports", "lecturer-reports", false);

const student = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const sp = await student.newPage();
await login(sp, "Kwame Boateng");
await visit(sp, "/student", "student-home", false);
await visit(sp, "/student/scan", "student-scan", false);
await visit(sp, "/student/history", "student-history", false);
await visit(sp, "/student/alerts", "student-alerts", false);
await visit(sp, "/student/profile", "student-profile", false);

const admin = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const ap = await admin.newPage();
await login(ap, "Nana Adjei");
await visit(ap, "/admin", "admin-overview");
await visit(ap, "/admin/users", "admin-users");
await visit(ap, "/admin/venues", "admin-venues");
await visit(ap, "/admin/policies", "admin-policies");
await visit(ap, "/admin/audit", "admin-audit");

await browser.close();
