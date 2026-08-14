import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DATA_DIR = path.join(ROOT, "data");
export const PROFILE_DIR = path.join(DATA_DIR, "chrome-profile");
export const STATE_PATH = path.join(DATA_DIR, "state.json");
export const CONFIG_PATH = path.join(ROOT, "config.json");

export type AppConfig = {
  maxVideoLikes: number;
  scanLimit: number;
  sendLimit: number;
  dailyLimit: number;
  minDelayMs: number;
  maxDelayMs: number;
  template: string;
  requireFemale: boolean;
  multicaWebhookUrl: string;
};

const DEFAULTS: AppConfig = {
  maxVideoLikes: 500,
  scanLimit: 30,
  sendLimit: 5,
  dailyLimit: 12,
  minDelayMs: 40_000,
  maxDelayMs: 80_000,
  template: "你好，刚刷到你的作品觉得很有意思，想认识一下～",
  requireFemale: true,
  multicaWebhookUrl: "",
};

export function loadConfig(): AppConfig {
  if (!fs.existsSync(CONFIG_PATH)) return { ...DEFAULTS };
  const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8")) as Partial<AppConfig>;
  return { ...DEFAULTS, ...raw };
}

export function saveConfig(patch: Partial<AppConfig>): AppConfig {
  const next = { ...loadConfig(), ...patch };
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2) + "\n");
  return next;
}

export function ensureDataDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(PROFILE_DIR, { recursive: true });
}
