import { notFound } from "next/navigation";
import { hawkFetch } from "@/lib/api";
import type { EmailConversationDetailResponseDto } from "@calamo/shared";
import { replyAction, resolveAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const res = await hawkFetch(`/admin/emails/conversations/${id}`);
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error("Failed to load conversation");

  const conversation = (await res.json()) as EmailConversationDetailResponseDto;

  const replyWithId = replyAction.bind(null, id);
  const resolveWithId = resolveAction.bind(null, id);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">{conversation.subject}</h1>
          <p className="mt-1 text-sm text-gray-500">
            {conversation.fromName
              ? `${conversation.fromName} <${conversation.fromEmail}>`
              : conversation.fromEmail}
          </p>
        </div>

        {conversation.status === "OPEN" && (
          <form action={resolveWithId}>
            <button
              type="submit"
              className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Mark resolved
            </button>
          </form>
        )}
      </div>

      <div className="space-y-4">
        {conversation.messages.map((message) => (
          <div
            key={message.id}
            className={`rounded-xl border p-5 ${
              message.direction === "INBOUND"
                ? "border-gray-200 bg-white"
                : "border-blue-100 bg-blue-50"
            }`}
          >
            <div className="mb-3 flex items-center justify-between gap-4">
              <span className="text-sm font-medium">
                {message.direction === "INBOUND"
                  ? (message.fromName ?? message.fromEmail)
                  : "You"}
              </span>
              <time className="text-xs text-gray-400">
                {new Date(message.sentAt).toLocaleString()}
              </time>
            </div>

            {message.htmlBody ? (
              <div
                className="prose prose-sm max-w-none"
                dangerouslySetInnerHTML={{ __html: message.htmlBody }}
              />
            ) : (
              <p className="text-sm text-gray-400 italic">
                Body not available.
              </p>
            )}
          </div>
        ))}
      </div>

      {conversation.status === "OPEN" && (
        <div className="rounded-xl border border-gray-200 bg-white p-5">
          <h2 className="mb-3 text-sm font-medium">Reply</h2>
          <form action={replyWithId} className="space-y-3">
            <textarea
              name="bodyContent"
              required
              rows={6}
              placeholder="Write your reply..."
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-900 focus:ring-1 focus:ring-gray-900"
            />
            <button
              type="submit"
              className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700"
            >
              Send reply
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
