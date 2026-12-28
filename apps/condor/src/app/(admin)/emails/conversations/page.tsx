import Link from "next/link";
import { hawkFetch } from "@/lib/api";
import type { EmailConversationResponseDto } from "@calamo/shared";

export const dynamic = "force-dynamic";

export default async function ConversationsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const filter = status === "RESOLVED" ? "RESOLVED" : "OPEN";

  const res = await hawkFetch(
    `/admin/emails/conversations?status=${filter}`,
  );
  const conversations = res.ok
    ? ((await res.json()) as EmailConversationResponseDto[])
    : [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Support Inbox</h1>

        <div className="flex gap-2">
          <Link
            href="/emails/conversations?status=OPEN"
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${filter === "OPEN" ? "bg-gray-900 text-white" : "border border-gray-300 text-gray-700 hover:bg-gray-50"}`}
          >
            Open
          </Link>
          <Link
            href="/emails/conversations?status=RESOLVED"
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${filter === "RESOLVED" ? "bg-gray-900 text-white" : "border border-gray-300 text-gray-700 hover:bg-gray-50"}`}
          >
            Resolved
          </Link>
        </div>
      </div>

      {conversations.length === 0 ? (
        <p className="text-sm text-gray-500">No conversations.</p>
      ) : (
        <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white">
          {conversations.map((conversation) => (
            <li key={conversation.id}>
              <Link
                href={`/emails/conversations/${conversation.id}`}
                className="flex items-start justify-between gap-4 px-5 py-4 hover:bg-gray-50"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {conversation.subject}
                  </p>
                  <p className="mt-0.5 text-sm text-gray-500">
                    {conversation.fromName
                      ? `${conversation.fromName} <${conversation.fromEmail}>`
                      : conversation.fromEmail}
                  </p>
                </div>
                <time className="shrink-0 text-xs text-gray-400">
                  {new Date(conversation.updatedAt).toLocaleDateString()}
                </time>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
