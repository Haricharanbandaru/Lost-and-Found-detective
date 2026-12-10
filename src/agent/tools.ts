export const AGENT_TOOL_NAMES = [
  "analyze_item",
  "find_matches",
  "prepare_verification",
  "finish_without_match",
] as const;

export type AgentToolName = (typeof AGENT_TOOL_NAMES)[number];

export interface AgentFunctionDeclaration {
  type: "function";
  name: AgentToolName;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, { type: string; description: string }>;
    required: string[];
  };
}

export const AGENT_TOOL_DECLARATIONS: Record<AgentToolName, AgentFunctionDeclaration> = {
  analyze_item: {
    type: "function",
    name: "analyze_item",
    description:
      "Analyze the reported item's image and text description to extract structured attributes and compute its semantic embedding.",
    parameters: {
      type: "object",
      properties: {
        reason: { type: "string", description: "Short reason why analysis is the next step." },
      },
      required: ["reason"],
    },
  },
  find_matches: {
    type: "function",
    name: "find_matches",
    description:
      "Pre-filter opposite-type items by location, time, and category, then score candidate matches using attributes, embeddings, time, and distance.",
    parameters: {
      type: "object",
      properties: {
        reason: { type: "string", description: "Short reason for searching matches now." },
      },
      required: ["reason"],
    },
  },
  prepare_verification: {
    type: "function",
    name: "prepare_verification",
    description:
      "Generate private ownership verification questions for the top matched pair and notify both parties that verification is ready.",
    parameters: {
      type: "object",
      properties: {
        reason: {
          type: "string",
          description: "Short reason for starting ownership verification.",
        },
      },
      required: ["reason"],
    },
  },
  finish_without_match: {
    type: "function",
    name: "finish_without_match",
    description:
      "Stop the workflow for now when no candidate item meets the minimum match threshold, notifying the reporter that monitoring continues.",
    parameters: {
      type: "object",
      properties: {
        reason: { type: "string", description: "Short summary when no match was found." },
      },
      required: ["reason"],
    },
  },
};
