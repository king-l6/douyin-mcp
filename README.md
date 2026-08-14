# 抖音点赞私信

扫你自己的「喜欢」列表：作品赞数低于阈值、作者像女生，就用固定文案私信。同一人只发一次。

上次 `npm run scan` 扫到 30 条但 `candidates` 为空，是因为抖音网页里很多人性别是「未知」，被滤掉了，不是没扫到点赞。工作台会列出每条的跳过原因。

## 工作台（推荐）

```bash
cd "/Users/bilibili/Desktop/ai工程/douyin-mcp"
npm install
npm run web
```

打开 http://127.0.0.1:3780

- 扫码登录 / 扫描点赞 / 直接私信
- 关掉「必须像女生」就只按赞数筛
- 可把 Multica 自动化的 Webhook 贴进去，点「交给 Multica」

## CLI

```bash
npm run login
npm run scan
npm run outreach
```

## Multica 自动化

见 `multica/README.md`。给智能体挂上本仓库 MCP，再建一条 Autopilot（时间表或 Webhook），Runbook 用 `multica/runbook.md`。

## 规则

配置在 `config.json`：文案 `template`、赞数上限 `maxVideoLikes`、是否强制女生 `requireFemale`。

对方关了陌生人私信会记失败并跳过。自动化有封号风险，先用小号试。
