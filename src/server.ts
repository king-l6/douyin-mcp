import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { closeBrowser, isLoggedIn, login } from "./browser.js";
import { loadConfig, ROOT, saveConfig, type AppConfig } from "./config.js";
import { runOutreach, scanLikes } from "./outreach.js";
import { dailyCount, listSent, loadLastScan } from "./store.js";

const PORT = Number(process.env.PORT || 3780);
const WEB_DIR = path.join(ROOT, "web");

type Job = {
  id: string;
  type: "scan" | "outreach" | "login";
  status: "running" | "ok" | "error";
  startedAt: string;
  finishedAt?: string;
  result?: unknown;
  error?: string;
};

let job: Job | null = null;

function json(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function readBody(req: http.IncomingMessage) {
  return new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c as Buffer));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function startJob(type: Job["type"], run: () => Promise<unknown>) {
  if (job?.status === "running") {
    throw new Error("已有任务在跑，等它结束");
  }
  job = {
    id: String(Date.now()),
    type,
    status: "running",
    startedAt: new Date().toISOString(),
  };
  const current = job;
  run()
    .then((result) => {
      if (job?.id !== current.id) return;
      job = { ...current, status: "ok", finishedAt: new Date().toISOString(), result };
    })
    .catch((err) => {
      if (job?.id !== current.id) return;
      job = {
        ...current,
        status: "error",
        finishedAt: new Date().toISOString(),
        error: err instanceof Error ? err.message : String(err),
      };
    });
  return job;
}

async function triggerMultica(payload: unknown) {
  const url = loadConfig().multicaWebhookUrl.trim();
  if (!url) throw new Error("还没填 Multica Webhook。到 Multica 自动化里加 Webhook 触发器，把 URL 贴进配置。");
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": `douyin-${Date.now()}`,
    },
    body: JSON.stringify({ event: "douyin.outreach", eventPayload: payload }),
  });
  const text = await res.text();
  try {
    return { status: res.status, body: JSON.parse(text) };
  } catch {
    return { status: res.status, body: text };
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host}`);
  try {
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      const html = fs.readFileSync(path.join(WEB_DIR, "index.html"));
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/status") {
      json(res, 200, {
        loggedIn: await isLoggedIn().catch(() => false),
        dailyCount: dailyCount(),
        config: loadConfig(),
        job,
        lastScan: loadLastScan(),
        sent: listSent(),
      });
      return;
    }

    if (req.method === "PUT" && url.pathname === "/api/config") {
      const patch = JSON.parse((await readBody(req)) || "{}") as Partial<AppConfig>;
      json(res, 200, saveConfig(patch));
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/login") {
      json(res, 200, await startJob("login", () => login()));
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/scan") {
      json(res, 200, await startJob("scan", () => scanLikes()));
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/outreach") {
      json(res, 200, await startJob("outreach", () => runOutreach()));
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/multica/trigger") {
      const payload = JSON.parse((await readBody(req)) || "{}");
      json(res, 200, await triggerMultica(payload));
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/job") {
      json(res, 200, job);
      return;
    }

    json(res, 404, { error: "not found" });
  } catch (err) {
    json(res, 500, { error: err instanceof Error ? err.message : String(err), job });
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.error(`工作台: http://127.0.0.1:${PORT}`);
});

process.on("SIGINT", () => closeBrowser().finally(() => process.exit(0)));
process.on("SIGTERM", () => closeBrowser().finally(() => process.exit(0)));
