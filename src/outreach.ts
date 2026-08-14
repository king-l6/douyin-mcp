import type { Page } from "playwright";
import { getPage, isLoggedIn, jitter, login, sleep } from "./browser.js";
import { loadConfig, type AppConfig } from "./config.js";
import { alreadySent, dailyCount, markSent, saveLastScan } from "./store.js";

export type LikedVideo = {
  awemeId: string;
  desc: string;
  diggCount: number;
  secUid: string;
  uid: string;
  nickname: string;
  signature: string;
  gender: number;
  uniqueId: string;
};

export type Candidate = LikedVideo & { reason: string };
export type SendResult = {
  nickname: string;
  secUid: string;
  awemeId: string;
  diggCount: number;
  status: "sent" | "failed" | "skipped";
  reason: string;
};

const FEMALE_HINT = /小姐姐|女生|女孩|女装|宝妈|妈妈桑|本姑娘|女大学生|女主播/;
const MALE_HINT = /小哥哥|男生|汉子|大叔|纯爷们/;

function parseAweme(item: any): LikedVideo | null {
  const author = item?.author;
  const awemeId = String(item?.aweme_id ?? "");
  const secUid = String(author?.sec_uid ?? "");
  if (!awemeId || !secUid) return null;
  if (author?.enterprise_verify_reason) return null;
  return {
    awemeId,
    desc: String(item?.desc ?? ""),
    diggCount: Number(item?.statistics?.digg_count ?? 0),
    secUid,
    uid: String(author?.uid ?? ""),
    nickname: String(author?.nickname ?? ""),
    signature: String(author?.signature ?? ""),
    gender: Number(author?.gender ?? 0),
    uniqueId: String(author?.unique_id || author?.short_id || ""),
  };
}

function femaleReason(v: LikedVideo): string | null {
  if (v.gender === 1 || MALE_HINT.test(`${v.nickname} ${v.signature}`)) return null;
  if (v.gender === 2) return "资料性别=女";
  if (FEMALE_HINT.test(`${v.nickname} ${v.signature}`)) return "昵称/简介像女生";
  return null;
}

async function clickFirst(page: Page, selectors: string[], timeout = 4000) {
  for (const sel of selectors) {
    const loc = page.locator(sel).first();
    try {
      if (await loc.count()) {
        await loc.click({ timeout });
        return true;
      }
    } catch {
      continue;
    }
  }
  return false;
}

export async function collectLikedVideos(limit: number): Promise<LikedVideo[]> {
  const page = await getPage();
  if (!(await isLoggedIn())) await login();

  const found = new Map<string, LikedVideo>();
  const onResponse = async (res: { url: () => string; json: () => Promise<any> }) => {
    const url = res.url();
    if (!url.includes("/aweme/favorite") && !url.includes("/aweme/v1/web/aweme/favorite")) return;
    try {
      const data = await res.json();
      for (const item of data?.aweme_list ?? []) {
        const video = parseAweme(item);
        if (video) found.set(video.awemeId, video);
      }
    } catch {
      // ignore non-json
    }
  };
  page.on("response", onResponse);

  try {
    await page.goto("https://www.douyin.com/user/self", { waitUntil: "domcontentloaded" });
    await sleep(2500);
    await clickFirst(page, [
      '[data-e2e="user-tab-like"]',
      'span:has-text("喜欢")',
      'div[role="tab"]:has-text("喜欢")',
      'div:has-text("喜欢"):visible',
    ]);
    await sleep(2500);

    for (let i = 0; i < 10 && found.size < limit; i++) {
      await page.mouse.wheel(0, 1800);
      await sleep(1800);
    }
  } finally {
    page.off("response", onResponse);
  }

  if (found.size === 0) {
    throw new Error("没抓到喜欢列表。确认已登录，且主页「喜欢」能打开。");
  }
  return [...found.values()].slice(0, limit);
}

function genderLabel(gender: number) {
  if (gender === 1) return "男";
  if (gender === 2) return "女";
  return "未知";
}

export type VideoRow = {
  nickname: string;
  uniqueId: string;
  diggCount: number;
  gender: number;
  genderText: string;
  desc: string;
  url: string;
  secUid: string;
  awemeId: string;
  status: "hit" | "skip";
  reason: string;
};

export function classifyVideos(videos: LikedVideo[], cfg: AppConfig) {
  const stats = {
    hit: 0,
    highLikes: 0,
    male: 0,
    unknownGender: 0,
    alreadySent: 0,
    duplicate: 0,
  };
  const seen = new Set<string>();
  const rows: VideoRow[] = [];
  const candidates: Candidate[] = [];

  for (const v of videos) {
    const base = {
      nickname: v.nickname,
      uniqueId: v.uniqueId,
      diggCount: v.diggCount,
      gender: v.gender,
      genderText: genderLabel(v.gender),
      desc: v.desc.slice(0, 40),
      url: `https://www.douyin.com/video/${v.awemeId}`,
      secUid: v.secUid,
      awemeId: v.awemeId,
    };

    if (seen.has(v.secUid)) {
      stats.duplicate += 1;
      rows.push({ ...base, status: "skip", reason: "同一作者已出现过" });
      continue;
    }
    if (alreadySent(v.secUid)) {
      stats.alreadySent += 1;
      rows.push({ ...base, status: "skip", reason: "已经私信过" });
      continue;
    }
    if (v.diggCount >= cfg.maxVideoLikes) {
      stats.highLikes += 1;
      rows.push({ ...base, status: "skip", reason: `赞数 ${v.diggCount} ≥ ${cfg.maxVideoLikes}` });
      continue;
    }
    if (v.gender === 1 || MALE_HINT.test(`${v.nickname} ${v.signature}`)) {
      stats.male += 1;
      rows.push({ ...base, status: "skip", reason: "判定为男生" });
      continue;
    }

    const female = femaleReason(v);
    if (cfg.requireFemale && !female) {
      stats.unknownGender += 1;
      rows.push({ ...base, status: "skip", reason: "性别未知，资料里看不出是女生" });
      continue;
    }

    seen.add(v.secUid);
    stats.hit += 1;
    const reason = female ?? "赞数达标（未强制女生）";
    rows.push({ ...base, status: "hit", reason });
    candidates.push({ ...v, reason });
  }

  return { rows, candidates, stats };
}

export function pickCandidates(videos: LikedVideo[], cfg: AppConfig): Candidate[] {
  return classifyVideos(videos, cfg).candidates;
}

async function typeAndSend(page: Page, text: string) {
  const focused = await clickFirst(page, [
    ".DraftEditor-editor [contenteditable='true']",
    ".DraftEditor-root [contenteditable='true']",
    "[contenteditable='true']",
    "textarea",
  ]);
  if (!focused) return false;
  await sleep(400);
  await page.keyboard.type(text, { delay: 40 });
  await sleep(400);
  const sent = await clickFirst(page, [
    "button:has-text('发送')",
    "[class*='send-btn']",
    "[class*='sendButton']",
  ]);
  if (!sent) await page.keyboard.press("Enter");
  await sleep(1200);
  const body = await page.locator("body").innerText();
  if (/无法发送|对方设置|消息发送失败|已达上限|频繁/.test(body)) return false;
  return true;
}

export async function sendDm(candidate: Candidate, template: string): Promise<SendResult> {
  const page = await getPage();
  const text = template.replaceAll("{nickname}", candidate.nickname);
  await page.goto(`https://www.douyin.com/user/${candidate.secUid}`, {
    waitUntil: "domcontentloaded",
  });
  await sleep(2500);

  const opened = await clickFirst(page, [
    "button:has-text('发私信')",
    "span:has-text('发私信')",
    "button:has-text('私信')",
    "span:has-text('私信')",
    "[class*='send-message']",
  ]);
  if (!opened) {
    return { ...base(candidate), status: "failed", reason: "主页没有私信按钮（对方可能关了陌生人私信）" };
  }
  await sleep(2000);
  const ok = await typeAndSend(page, text);
  if (!ok) {
    return { ...base(candidate), status: "failed", reason: "输入框或发送失败" };
  }
  return { ...base(candidate), status: "sent", reason: "已发送" };
}

function base(c: Candidate): Omit<SendResult, "status" | "reason"> {
  return {
    nickname: c.nickname,
    secUid: c.secUid,
    awemeId: c.awemeId,
    diggCount: c.diggCount,
  };
}

export async function scanLikes(limit?: number) {
  const cfg = loadConfig();
  const videos = await collectLikedVideos(limit ?? cfg.scanLimit);
  const { rows, candidates, stats } = classifyVideos(videos, cfg);
  const result = {
    scanned: videos.length,
    requireFemale: cfg.requireFemale,
    maxVideoLikes: cfg.maxVideoLikes,
    stats,
    hint:
      stats.hit === 0 && stats.unknownGender > 0
        ? "点赞扫到了，但作者性别大多未知。可在工作台关掉「必须像女生」，或看表格里每条的跳过原因。"
        : stats.hit === 0 && stats.highLikes > 0
          ? "扫到的作品赞数都 ≥ 阈值。把 maxVideoLikes 调高，或换一批低赞作品点赞后再扫。"
          : "",
    candidates: candidates.map((c) => ({
      nickname: c.nickname,
      uniqueId: c.uniqueId,
      diggCount: c.diggCount,
      gender: c.gender,
      reason: c.reason,
      desc: c.desc.slice(0, 40),
      url: `https://www.douyin.com/video/${c.awemeId}`,
      secUid: c.secUid,
      awemeId: c.awemeId,
    })),
    videos: rows,
  };
  saveLastScan(result);
  return result;
}

export async function runOutreach(opts?: { limit?: number; sendLimit?: number }) {
  const cfg = loadConfig();
  const videos = await collectLikedVideos(opts?.limit ?? cfg.scanLimit);
  const candidates = pickCandidates(videos, cfg);
  const room = Math.max(0, cfg.dailyLimit - dailyCount());
  const sendLimit = Math.min(opts?.sendLimit ?? cfg.sendLimit, room, candidates.length);
  const results: SendResult[] = [];

  for (let i = 0; i < sendLimit; i++) {
    const c = candidates[i]!;
    const result = await sendDm(c, cfg.template);
    markSent(c.secUid, {
      nickname: c.nickname,
      awemeId: c.awemeId,
      status: result.status,
      reason: result.reason,
      at: new Date().toISOString(),
    });
    results.push(result);
    if (i < sendLimit - 1 && result.status === "sent") {
      await sleep(jitter(cfg.minDelayMs, cfg.maxDelayMs));
    }
  }

  return {
    scanned: videos.length,
    matched: candidates.length,
    dailyLeft: cfg.dailyLimit - dailyCount(),
    template: cfg.template,
    results,
    skippedBecauseDailyCap: sendLimit < candidates.length,
  };
}
