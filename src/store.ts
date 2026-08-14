import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, ensureDataDir, STATE_PATH } from "./config.js";

export type SentRecord = {
  nickname: string;
  awemeId: string;
  status: "sent" | "failed" | "skipped";
  reason?: string;
  at: string;
};

type State = {
  sent: Record<string, SentRecord>;
  processedVideos: string[];
  daily: { date: string; count: number };
};

function today() {
  return new Date().toISOString().slice(0, 10);
}

function empty(): State {
  return { sent: {}, processedVideos: [], daily: { date: today(), count: 0 } };
}

export function loadState(): State {
  ensureDataDir();
  if (!fs.existsSync(STATE_PATH)) return empty();
  const state = JSON.parse(fs.readFileSync(STATE_PATH, "utf8")) as State;
  if (state.daily?.date !== today()) {
    state.daily = { date: today(), count: 0 };
  }
  state.sent ??= {};
  state.processedVideos ??= [];
  return state;
}

export function saveState(state: State) {
  ensureDataDir();
  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
}

export function alreadySent(secUid: string) {
  const rec = loadState().sent[secUid];
  return rec?.status === "sent";
}

export function markSent(secUid: string, rec: SentRecord) {
  const state = loadState();
  state.sent[secUid] = rec;
  if (!state.processedVideos.includes(rec.awemeId)) {
    state.processedVideos.push(rec.awemeId);
  }
  if (rec.status === "sent") state.daily.count += 1;
  saveState(state);
}

export function dailyCount() {
  return loadState().daily.count;
}

export function listSent() {
  return loadState().sent;
}

const LAST_SCAN_PATH = path.join(DATA_DIR, "last-scan.json");

export function saveLastScan(data: unknown) {
  ensureDataDir();
  fs.writeFileSync(LAST_SCAN_PATH, JSON.stringify(data, null, 2));
}

export function loadLastScan(): unknown | null {
  ensureDataDir();
  if (!fs.existsSync(LAST_SCAN_PATH)) return null;
  return JSON.parse(fs.readFileSync(LAST_SCAN_PATH, "utf8"));
}
