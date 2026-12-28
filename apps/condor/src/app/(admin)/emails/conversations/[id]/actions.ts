"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hawkFetch } from "@/lib/api";

export async function replyAction(conversationId: string, formData: FormData) {
  const bodyContent = formData.get("bodyContent") as string;

  const res = await hawkFetch(
    `/admin/emails/conversations/${conversationId}/reply`,
    {
      method: "POST",
      body: JSON.stringify({ bodyContent }),
    },
  );

  if (!res.ok) {
    redirect(`/emails/conversations/${conversationId}?error=reply`);
  }

  revalidatePath(`/emails/conversations/${conversationId}`);
}

export async function resolveAction(conversationId: string) {
  await hawkFetch(`/admin/emails/conversations/${conversationId}/resolve`, {
    method: "PATCH",
  });

  revalidatePath(`/emails/conversations/${conversationId}`);
  redirect("/emails/conversations");
}
