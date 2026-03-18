import { createHash } from "node:crypto";

export type PromptSection = {
  name: string;
  tier: 1 | 2 | 3;
  content: string;
  charCount: number;
  tokenCountEstimate: number;
  contentHash: string;
};

// Known section names -> stability tiers
const TIER_MAP: Record<string, 1 | 2 | 3> = {
  // Tier 1: global static -- same across all sessions/agents
  preamble: 1,
  Safety: 1,
  "OpenClaw CLI Quick Reference": 1,
  "Silent Replies": 1,
  Heartbeats: 1,
  "Reasoning Format": 1,

  // Tier 2: session static -- same within a session
  Tooling: 2,
  "Tool Call Style": 2,
  "Skills (mandatory)": 2,
  "Memory Recall": 2,
  "OpenClaw Self-Update": 2,
  "Model Aliases": 2,
  Workspace: 2,
  Documentation: 2,
  Sandbox: 2,
  "Authorized Senders": 2,
  "Current Date & Time": 2,
  "Workspace Files (injected)": 2,
  "Reply Tags": 2,
  Messaging: 2,
  Voice: 2,
  "Voice (TTS)": 2,
  Runtime: 2,
  Reactions: 2,

  // Tier 3: dynamic -- changes per turn
  "Project Context": 3,
  "Group Chat Context": 3,
  "Subagent Context": 3,
};

const DEFAULT_TIER: 1 | 2 | 3 = 3;

function sha256(content: string): string {
  return createHash("sha256").update(content).digest("hex").slice(0, 16);
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function getTier(sectionName: string): 1 | 2 | 3 {
  return TIER_MAP[sectionName] ?? DEFAULT_TIER;
}

/**
 * Parse an assembled system prompt into sections by ## / # headers.
 * The text before the first header is labeled "preamble".
 */
export function parseSections(systemPrompt: string): PromptSection[] {
  const headerPattern = /^(#{1,2})\s+(.+)$/gm;
  const sections: PromptSection[] = [];

  let lastIndex = 0;
  let lastSectionName = "preamble";

  for (const match of systemPrompt.matchAll(headerPattern)) {
    // Capture content from lastIndex to this match
    const content = systemPrompt.slice(lastIndex, match.index).trim();
    if (content || lastSectionName === "preamble") {
      sections.push(buildSection(lastSectionName, content));
    }

    lastSectionName = match[2].trim();
    lastIndex = (match.index ?? 0) + match[0].length;
  }

  // Capture trailing content after last header
  const trailing = systemPrompt.slice(lastIndex).trim();
  if (trailing) {
    sections.push(buildSection(lastSectionName, trailing));
  }

  return sections;
}

function buildSection(name: string, content: string): PromptSection {
  return {
    name,
    tier: getTier(name),
    content,
    charCount: content.length,
    tokenCountEstimate: estimateTokens(content),
    contentHash: sha256(content),
  };
}

export type TierBreakdown = Record<1 | 2 | 3, { chars: number; tokens: number; pct: number }>;

/**
 * Compute per-tier character/token breakdown.
 */
export function computeTierBreakdown(sections: PromptSection[]): TierBreakdown {
  const totals = { chars: 0, tokens: 0 };
  const perTier: Record<number, { chars: number; tokens: number }> = {
    1: { chars: 0, tokens: 0 },
    2: { chars: 0, tokens: 0 },
    3: { chars: 0, tokens: 0 },
  };

  for (const s of sections) {
    perTier[s.tier].chars += s.charCount;
    perTier[s.tier].tokens += s.tokenCountEstimate;
    totals.chars += s.charCount;
    totals.tokens += s.tokenCountEstimate;
  }

  const result: TierBreakdown = {} as TierBreakdown;
  for (const tier of [1, 2, 3] as const) {
    result[tier] = {
      chars: perTier[tier].chars,
      tokens: perTier[tier].tokens,
      pct: totals.tokens > 0 ? Math.round((perTier[tier].tokens / totals.tokens) * 1000) / 10 : 0,
    };
  }

  return result;
}
