import type { StreamFn } from "@mariozechner/pi-agent-core";
import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import { createProviderApiKeyAuthMethod } from "openclaw/plugin-sdk/provider-auth-api-key";

const PROVIDER_ID = "pie";
const SESSION_HEADER = process.env.PIE_SESSION_HEADER || "X-OpenClaw-Session-Id";
const DEFAULT_BASE_URL = "http://localhost:9090/v1";

// Module-scoped session ID, updated on each llm_input event.
// Safe because OpenClaw processes one LLM request at a time per agent.
let currentSessionId: string | undefined;

export default definePluginEntry({
  id: "pie-agent-sdk",
  name: "Pie Agent SDK",
  description: "Integrates OpenClaw with Pie inference engine for session KV retention.",
  register(api) {
    // Capture sessionId before each LLM call so the stream wrapper can inject it.
    api.on("llm_input", async (event) => {
      currentSessionId = event.sessionId;
      api.logger.debug(`pie-agent-sdk: captured session ${event.sessionId}`);
    });

    api.registerProvider({
      id: PROVIDER_ID,
      label: "Pie",
      envVars: ["PIE_API_KEY"],
      auth: [
        createProviderApiKeyAuthMethod({
          providerId: PROVIDER_ID,
          methodId: "api-key",
          label: "Pie API key",
          hint: "API key (use any value for local deployments)",
          optionKey: "pieApiKey",
          flagName: "--pie-api-key",
          envVar: "PIE_API_KEY",
          promptMessage: "Enter Pie API key",
          expectedProviders: ["pie"],
        }),
      ],

      // Resolve any model ID as OpenAI-compatible, using user-configured baseUrl.
      resolveDynamicModel: (ctx) => {
        const baseUrl = ctx.providerConfig?.baseUrl || process.env.PIE_BASE_URL || DEFAULT_BASE_URL;
        return {
          id: ctx.modelId,
          name: ctx.modelId,
          api: "openai-completions" as const,
          provider: PROVIDER_ID,
          baseUrl,
          reasoning: false,
          input: ["text"] as ("text" | "image")[],
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
          contextWindow: 32768,
          maxTokens: 8192,
          // Pie inferlet doesn't require auth, but the streaming library needs a
          // non-empty Authorization header. Use the config apiKey or a dummy value.
          headers: {
            Authorization: `Bearer ${process.env.PIE_API_KEY || "pie-local"}`,
          },
        };
      },

      // Wrap the stream function to inject the session ID header on every request.
      wrapStreamFn: (ctx) => {
        const underlying = ctx.streamFn;
        if (!underlying) return undefined;

        const wrappedStreamFn: StreamFn = (model, context, options) => {
          const sessionId = currentSessionId;
          // Ensure apiKey is always set — the pi-ai streaming library checks
          // options.apiKey before making the HTTP request, and "pie" is not in
          // its built-in env var map.
          const apiKey = options?.apiKey || process.env.PIE_API_KEY || "pie-local";
          return underlying(model, context, {
            ...options,
            apiKey,
            headers: {
              ...options?.headers,
              ...(sessionId ? { [SESSION_HEADER]: sessionId } : {}),
            },
          });
        };
        return wrappedStreamFn;
      },
    });

    api.logger.info("pie-agent-sdk: registered Pie provider with session header injection");
  },
});
