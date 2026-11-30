import { buildAiContext } from "./ai.context.service.js";
import { generateInsights } from "./insights.engine.js";
import { generateSuggestions } from "./suggestions.engine.js";
import { respond } from "./chatbot.engine.js";
import { chatWithLlm } from "./ai.llm.service.js";

class AiService {
  async getInsights({ workspaceId, userId }) {
    const ctx = await buildAiContext({ workspaceId, userId });
    return {
      workspaceType: ctx.workspaceType,
      insights: generateInsights(ctx),
    };
  }

  async getSuggestions({ workspaceId, userId }) {
    const ctx = await buildAiContext({ workspaceId, userId });
    return {
      workspaceType: ctx.workspaceType,
      suggestions: generateSuggestions(ctx),
    };
  }

  async getOverview({ workspaceId, userId }) {
    const ctx = await buildAiContext({ workspaceId, userId });
    return {
      workspaceType: ctx.workspaceType,
      insights: generateInsights(ctx),
      suggestions: generateSuggestions(ctx),
    };
  }

  async chat({ workspaceId, userId, message, history = [], section = null }) {
    const ctx = await buildAiContext({ workspaceId, userId });
    // Screen context from the app — the LLM prompt uses it to bias
    // answers toward the section the member is looking at.
    ctx.section = section;

    // Prefer the LLM (Groq) when configured — it understands arbitrary
    // phrasing and can pull live workspace data through tools. Any
    // failure falls back to the deterministic engine so chat never
    // goes down with the AI provider.
    if (process.env.GROQ_API_KEY) {
      try {
        const llm = await chatWithLlm({
          message,
          history: Array.isArray(history) ? history : [],
          ctx,
          userId,
        });
        if (llm?.reply) {
          return {
            workspaceType: ctx.workspaceType,
            reply: llm.reply,
            provider: "llm",
            toolsUsed: llm.toolsUsed,
          };
        }
      } catch {
        // fall through to the rule-based engine
      }
    }

    const result = respond(message, ctx);
    return {
      workspaceType: ctx.workspaceType,
      provider: "rules",
      ...result,
    };
  }
}

export default new AiService();
