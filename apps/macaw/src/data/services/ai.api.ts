import { responseHandler } from "../helpers/responseHandler";
import type { AiIntent, AiChatMessage, AiPageContext, AiChatResponseDto } from "@calamo/shared";

export async function aiChat(
  projectId: string,
  messages: AiChatMessage[],
  intent: AiIntent,
  pageContext?: AiPageContext,
) {
  return responseHandler<AiChatResponseDto>(
    `/projects/${projectId}/ai/chat`,
    {
      method: "POST",
      body: { messages, intent, pageContext },
    },
  );
}
