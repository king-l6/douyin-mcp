# 接到 Multica 自动化

[Multica](https://multica.ai/docs/zh/autopilots) 的自动化（Autopilot）可以按时间或 Webhook 叫醒智能体。智能体再调本仓库的 MCP，去扫点赞、发私信。

## 1. 给智能体挂上 MCP

在 Multica 里创建/编辑智能体，MCP 填：

```json
{
  "mcpServers": {
    "douyin-outreach": {
      "command": "npx",
      "args": ["tsx", "/Users/bilibili/Desktop/ai工程/douyin-mcp/src/index.ts"],
      "cwd": "/Users/bilibili/Desktop/ai工程/douyin-mcp"
    }
  }
}
```

智能体指令可直接用 `agent-instructions.md`。

本机要先 `npm run login` 扫过码，运行时那台电脑上 Chrome 登录态还在。

## 2. 建一条自动化

Multica 侧边栏 → 自动化 → 空白创建：

- 名称：抖音低赞点赞私信
- 执行方：上一步那个智能体
- 输出模式：仅运行（不需要 issue 就选这个）
- Runbook：复制 `runbook.md`
- 触发：时间表，例如 `0 21 * * *`，时区 `Asia/Shanghai`（每天 21:00）

也可以再加一个 Webhook 触发器。把生成的 URL 填进工作台「Multica 自动化 Webhook URL」，或 `config.json` 的 `multicaWebhookUrl`。工作台点「交给 Multica」就会 POST 过去。

## 3. 本机工作台

```bash
npm run web
```

打开 http://127.0.0.1:3780

扫描结果会列出每条为什么被跳过。上次 `candidates: []` 就是性别未知被滤掉，不是没扫到点赞。
