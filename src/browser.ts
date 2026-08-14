import { chromium, type BrowserContext, type Page } from "playwright";
import { ensureDataDir, PROFILE_DIR } from "./config.js";

const STEALTH = `
Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
window.chrome = { runtime: {}, loadTimes() {}, csi() {}, app: {} };
Object.defineProperty(navigator, 'languages', { get: () => ['zh-CN', 'zh', 'en'] });
`;

const SESSION_COOKIES = new Set(["sessionid", "sid_guard", "sid_ucp_v1", "sessionid_ss"]);

let context: BrowserContext | null = null;
let page: Page | null = null;

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function jitter(min: number, max: number) {
  return Math.floor(min + Math.random() * (max - min));
}

const launchOpts = {
  headless: false,
  viewport: { width: 1280, height: 860 },
  locale: "zh-CN",
  timezoneId: "Asia/Shanghai",
  args: ["--disable-blink-features=AutomationControlled"],
};

export async function getPage(): Promise<Page> {
  if (page && !page.isClosed()) return page;
  ensureDataDir();
  try {
    context = await chromium.launchPersistentContext(PROFILE_DIR, {
      ...launchOpts,
      channel: "chrome",
    });
  } catch {
    context = await chromium.launchPersistentContext(PROFILE_DIR, launchOpts);
  }
  await context.addInitScript(STEALTH);
  page = context.pages()[0] ?? (await context.newPage());
  page.setDefaultTimeout(20_000);
  return page;
}

export async function isLoggedIn(): Promise<boolean> {
  if (!context) return false;
  const cookies = await context.cookies("https://www.douyin.com");
  return cookies.some((c) => SESSION_COOKIES.has(c.name) && Boolean(c.value));
}

export async function login(): Promise<string> {
  const p = await getPage();
  await p.goto("https://www.douyin.com", { waitUntil: "domcontentloaded" });
  await sleep(2000);
  if (await isLoggedIn()) return "已登录";

  for (const sel of ["text=登录", "button:has-text('登录')", "span:has-text('登录')"]) {
    const btn = p.locator(sel).first();
    if (await btn.count()) {
      await btn.click({ timeout: 3000 }).catch(() => undefined);
      break;
    }
  }

  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    if (await isLoggedIn()) return "登录成功";
    await sleep(2000);
  }
  throw new Error("扫码超时，请再跑一次 login");
}

export async function closeBrowser() {
  if (context) await context.close();
  context = null;
  page = null;
}
