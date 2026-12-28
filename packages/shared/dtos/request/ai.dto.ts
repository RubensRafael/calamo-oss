export const AI_INTENTS = [
  "ask",
  "create_object",
  "add_field",
  "edit_field",
  "delete_field",
  "add_step",
  "update_step",
  "add_input",
] as const;

export type AiIntent = (typeof AI_INTENTS)[number];

export interface AiChatMessage {
  role: "user" | "assistant";
  content: string;
}

export type AiPageContext =
  | { type: "object"; objectId: string }
  | { type: "action"; actionId: string };
