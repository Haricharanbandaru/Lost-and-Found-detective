import { AI_PROMPTS } from "@/config/prompts";
import type { ItemRecord } from "@/domain/schemas";
import { getServerEnv } from "@/lib/env";
import { logSafeWarn } from "@/lib/logger";
import { sanitizeUntrustedText, wrapUntrustedXml } from "@/lib/sanitize";
import {
  GEMINI_INTERACTION_REQUEST_OPTIONS,
  getGeminiClient,
  withGeminiTimeout,
  type GeminiClientLike,
} from "@/services/gemini-client";
import { AGENT_TOOL_DECLARATIONS, type AgentToolName } from "./tools";

export interface SelectedAgentTool {
  tool: AgentToolName;
  actor: "gemini-agent" | "system";
  reason: string;
}

export function getAllowedToolsForAgentStep(
  item: ItemRecord,
  hasSearchedMatches: boolean,
  hasMatches: boolean,
): AgentToolName[] {
  if (item.status === "reported") {
    return ["analyze_item"];
  }
  if (item.status === "analysed") {
    if (hasMatches) {
      return ["prepare_verification"];
    }
    return hasSearchedMatches ? ["finish_without_match"] : ["find_matches", "finish_without_match"];
  }
  if (item.status === "matched") {
    return ["prepare_verification"];
  }
  return [];
}

export function selectNextToolFallback(
  item: ItemRecord,
  hasSearchedMatches: boolean,
  hasMatches: boolean,
): SelectedAgentTool | null {
  if (item.status === "reported") {
    return {
      tool: "analyze_item",
      actor: "system",
      reason: "Rule-based fallback selected attribute analysis for new report.",
    };
  }
  if (item.status === "analysed" && !hasSearchedMatches) {
    return {
      tool: "find_matches",
      actor: "system",
      reason: "Rule-based fallback selected candidate matching after analysis.",
    };
  }
  if (item.status === "analysed" && hasSearchedMatches && !hasMatches) {
    return {
      tool: "finish_without_match",
      actor: "system",
      reason: "No candidate exceeded match threshold; monitoring for future reports.",
    };
  }
  if (item.status === "matched") {
    return {
      tool: "prepare_verification",
      actor: "system",
      reason: "Rule-based fallback initiated private ownership verification.",
    };
  }
  return null;
}

function extractToolSelection(
  steps: ReadonlyArray<{ type: string; name?: string; arguments?: unknown }>,
  allowedTools: AgentToolName[],
): SelectedAgentTool | null {
  const fnStep = steps.find((step) => step.type === "function_call");
  if (!fnStep?.name) {
    return null;
  }
  const chosenName = allowedTools.find((name) => name === fnStep.name);
  if (!chosenName) {
    return null;
  }
  const rawArgs = fnStep.arguments;
  const reasonArg =
    typeof rawArgs === "object" && rawArgs !== null && "reason" in rawArgs
      ? rawArgs.reason
      : undefined;
  const reason =
    typeof reasonArg === "string" && reasonArg.trim().length > 0
      ? sanitizeUntrustedText(reasonArg, 180)
      : `Gemini agent selected ${chosenName}.`;
  return { tool: chosenName, actor: "gemini-agent", reason };
}

export async function pickNextToolWithGemini(
  item: ItemRecord,
  allowedTools: AgentToolName[],
  contextSummary: string,
  clientOverride?: GeminiClientLike | null,
): Promise<SelectedAgentTool | null> {
  if (allowedTools.length === 0) {
    return null;
  }
  const client = clientOverride !== undefined ? clientOverride : getGeminiClient();
  if (!client) {
    return null;
  }

  try {
    const env = getServerEnv();
    const prompt = [
      `Item ID: ${item.id}`,
      `Item Type: ${item.type}`,
      `Current Status: ${item.status}`,
      `Workflow Context: ${contextSummary}`,
      wrapUntrustedXml("item_title", item.title, 120),
      AI_PROMPTS.agentOrchestratorInstruction,
    ].join("\n");

    const interaction = await withGeminiTimeout(
      client.interactions.create(
        {
          model: env.GEMINI_MODEL,
          system_instruction: AI_PROMPTS.agentOrchestratorSystem,
          input: prompt,
          tools: allowedTools.map((name) => AGENT_TOOL_DECLARATIONS[name]),
          store: false,
        },
        GEMINI_INTERACTION_REQUEST_OPTIONS,
      ),
    );
    return extractToolSelection(interaction.steps, allowedTools);
  } catch (error) {
    logSafeWarn(
      "agent-tool-selector",
      `Tool selection fallback: ${error instanceof Error ? error.message : "unknown"}`,
    );
    return null;
  }
}
