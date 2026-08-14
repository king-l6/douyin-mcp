import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { closeBrowser, getPage, isLoggedIn, login } from "./browser.js";
import { runOutreach, scanLikes } from "./outreach.js";
import { listSent } from "./store.js";

function text(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

async function main() {
  const cmd = process.argv[2];
  if (cmd === "login" || cmd === "outreach" || cmd === "scan") {
    try {
      if (cmd === "login") {
        console.error(await login());
      } else if (cmd === "scan") {
        console.log(JSON.stringify(await scanLikes(), null, 2));
      } else {
        console.log(JSON.stringify(await runOutreach(), null, 2));
      }
    } finally {
      await closeBrowser();
    }
    return;
  }

  const server = new McpServer({ name: "douyin-outreach", version: "1.0.0" });

  server.tool("login", "打开抖音网页版，扫码登录并保存登录态", async () => {
    const msg = await login();
    return text({ ok: true, message: msg });
  });

  server.tool("login_status", "检查当前是否已登录抖音网页版", async () => {
    await getPage();
    return text({ loggedIn: await isLoggedIn() });
  });

  server.tool(
    "scan_likes",
    "扫描我的抖音「喜欢」列表，找出点赞数低于阈值且作者像女生的作品，只列不发",
    { limit: z.number().int().min(1).max(80).optional() },
    async ({ limit }) => text(await scanLikes(limit)),
  );

  server.tool(
    "run_outreach",
    "扫描点赞列表，给符合条件（女生 + 作品赞数<500）的作者直接发固定模板私信，不再二次确认",
    {
      limit: z.number().int().min(1).max(80).optional(),
      sendLimit: z.number().int().min(1).max(20).optional(),
    },
    async ({ limit, sendLimit }) => text(await runOutreach({ limit, sendLimit })),
  );

  server.tool("list_sent", "查看已经私信过的用户，避免重复发送", async () =>
    text(listSent()),
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

process.on("SIGINT", () => closeBrowser().finally(() => process.exit(0)));
process.on("SIGTERM", () => closeBrowser().finally(() => process.exit(0)));

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
