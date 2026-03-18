import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const DEFAULT_TRACE_PATH = path.join(os.homedir(), ".openclaw", "logs", "pie-prompt-trace.jsonl");

let traceFilePath: string | null = null;

function getTracePath(): string {
  if (!traceFilePath) {
    traceFilePath = process.env.PIE_TRACE_FILE || DEFAULT_TRACE_PATH;
    const dir = path.dirname(traceFilePath);
    fs.mkdirSync(dir, { recursive: true });
  }
  return traceFilePath;
}

export function appendTraceEntry(entry: Record<string, unknown>): void {
  const line = JSON.stringify(entry) + "\n";
  fs.appendFileSync(getTracePath(), line, "utf8");
}
