import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const DEFAULT_TRACE_DIR = path.join(os.homedir(), ".openclaw", "logs", "pie-trace");

let traceDir: string | null = null;

function getTraceDir(): string {
  if (!traceDir) {
    traceDir = process.env.PIE_TRACE_DIR || DEFAULT_TRACE_DIR;
    fs.mkdirSync(traceDir, { recursive: true });
    fs.mkdirSync(path.join(traceDir, "snapshots"), { recursive: true });
  }
  return traceDir;
}

/**
 * Append a lightweight trace entry to the JSONL log.
 */
export function appendTraceEntry(entry: Record<string, unknown>): void {
  const line = JSON.stringify(entry) + "\n";
  fs.appendFileSync(path.join(getTraceDir(), "trace.jsonl"), line, "utf8");
}

/**
 * Store a full section content snapshot, deduplicated by content hash.
 * Only writes if the hash hasn't been seen before.
 */
export function storeSnapshot(hash: string, snapshot: {
  name: string;
  tier: number;
  content: string;
  firstSeen: string;
}): void {
  const snapshotPath = path.join(getTraceDir(), "snapshots", `${hash}.json`);
  if (fs.existsSync(snapshotPath)) {
    return; // already stored
  }
  fs.writeFileSync(snapshotPath, JSON.stringify(snapshot, null, 2), "utf8");
}

/**
 * Store the full assembled system prompt for a request.
 * Written as {runId}.prompt.txt for easy diffing.
 */
export function storeFullPrompt(runId: string, systemPrompt: string): void {
  const promptPath = path.join(getTraceDir(), "prompts", `${runId}.txt`);
  fs.mkdirSync(path.dirname(promptPath), { recursive: true });
  fs.writeFileSync(promptPath, systemPrompt, "utf8");
}
