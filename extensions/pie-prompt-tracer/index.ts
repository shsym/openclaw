import type { OpenClawPluginApi } from "openclaw/plugin-sdk/pie-prompt-tracer";

const plugin = {
  id: "pie-prompt-tracer",
  name: "Pie Prompt Tracer",
  description: "Traces LLM prompt structure for Pie prefix cache analysis.",
  configSchema: { type: "object" as const, properties: {} },
  register(api: OpenClawPluginApi) {
    api.logger.info("pie-prompt-tracer: loaded");

    api.on("llm_input", async (event) => {
      api.logger.debug(`pie-prompt-tracer: llm_input runId=${event.runId} model=${event.model}`);
    });

    api.on("llm_output", async (event) => {
      api.logger.debug(`pie-prompt-tracer: llm_output runId=${event.runId}`);
    });
  },
};

export default plugin;
