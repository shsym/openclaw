import { createHash } from "node:crypto";
import type { OpenClawPluginApi } from "openclaw/plugin-sdk/core";
import { parseSections, computeTierBreakdown } from "./section-parser.js";
import { appendTraceEntry, storeSnapshot, storeFullPrompt } from "./trace-writer.js";

type PreviousTurnState = {
  sectionHashes: Map<string, string>; // name -> hash
  systemPromptHash: string;
};

const plugin = {
  id: "pie-prompt-tracer",
  name: "Pie Prompt Tracer",
  description: "Traces LLM prompt structure for Pie prefix cache analysis.",
  configSchema: { type: "object" as const, properties: {} },
  register(api: OpenClawPluginApi) {
    let previousTurn: PreviousTurnState | null = null;
    const pendingRequests = new Map<string, number>(); // runId -> startMs

    api.logger.info("pie-prompt-tracer: loaded");

    api.on("llm_input", async (event) => {
      const startMs = Date.now();
      pendingRequests.set(event.runId, startMs);

      // Parse system prompt sections
      const systemPrompt = event.systemPrompt ?? event.prompt ?? "";
      const sections = parseSections(systemPrompt);
      const tierBreakdown = computeTierBreakdown(sections);

      // Store full prompt and section content snapshots (deduplicated by hash)
      const ts = new Date().toISOString();
      storeFullPrompt(event.runId, systemPrompt);
      for (const section of sections) {
        storeSnapshot(section.contentHash, {
          name: section.name,
          tier: section.tier,
          content: section.content,
          firstSeen: ts,
        });
      }

      // Compute system prompt hash
      const systemPromptHash = createHash("sha256")
        .update(systemPrompt)
        .digest("hex")
        .slice(0, 16);

      // Compute prefix analysis vs previous turn
      const sectionHashMatches: Record<string, boolean> = {};
      let stablePrefixTokens = 0;
      let prefixBroken = false;

      for (const section of sections) {
        if (previousTurn && !prefixBroken) {
          const prevHash = previousTurn.sectionHashes.get(section.name);
          const matches = prevHash === section.contentHash;
          sectionHashMatches[section.name] = matches;
          if (matches) {
            stablePrefixTokens += section.tokenCountEstimate;
          } else {
            prefixBroken = true;
          }
        } else {
          sectionHashMatches[section.name] = false;
        }
      }

      const totalTokensEstimate = sections.reduce((sum, s) => sum + s.tokenCountEstimate, 0);

      // Estimate message tokens
      const messages = event.historyMessages as Array<{
        role?: string;
        content?: string;
      }>;
      const messageRoles = messages.map((m) => m.role ?? "unknown");
      const messageTotalChars = messages.reduce(
        (sum, m) => sum + (typeof m.content === "string" ? m.content.length : 0),
        0,
      );
      const messageTokensEstimate = Math.max(1, Math.ceil(messageTotalChars / 4));

      // Write trace entry
      appendTraceEntry({
        ts: new Date().toISOString(),
        event: "llm_request",
        runId: event.runId,
        sessionId: event.sessionId,
        provider: event.provider,
        model: event.model,
        systemPrompt: {
          totalChars: systemPrompt.length,
          totalTokensEstimate,
          hash: systemPromptHash,
          sections: sections.map((s) => ({
            name: s.name,
            tier: s.tier,
            chars: s.charCount,
            tokensEstimate: s.tokenCountEstimate,
            hash: s.contentHash,
          })),
          tierBreakdown,
        },
        messages: {
          count: messages.length,
          totalChars: messageTotalChars,
          totalTokensEstimate: messageTokensEstimate,
          roles: messageRoles,
        },
        totalPromptTokensEstimate: totalTokensEstimate + messageTokensEstimate,
        prefixAnalysis: {
          systemPromptHashMatch: previousTurn?.systemPromptHash === systemPromptHash,
          sectionHashMatches,
          stablePrefixTokensEstimate: stablePrefixTokens,
          stablePrefixPct:
            totalTokensEstimate > 0
              ? Math.round((stablePrefixTokens / totalTokensEstimate) * 1000) / 10
              : 0,
        },
      });

      // Update previous turn state
      previousTurn = {
        sectionHashes: new Map(sections.map((s) => [s.name, s.contentHash])),
        systemPromptHash,
      };
    });

    api.on("llm_output", async (event) => {
      const startMs = pendingRequests.get(event.runId);
      pendingRequests.delete(event.runId);
      const durationMs = startMs ? Date.now() - startMs : undefined;

      appendTraceEntry({
        ts: new Date().toISOString(),
        event: "llm_response",
        runId: event.runId,
        sessionId: event.sessionId,
        provider: event.provider,
        model: event.model,
        completionTokens: event.usage?.output ?? null,
        promptTokens: event.usage?.input ?? null,
        cacheRead: event.usage?.cacheRead ?? null,
        durationMs,
      });
    });
  },
};

export default plugin;
