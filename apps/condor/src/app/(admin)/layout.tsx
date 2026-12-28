import Link from "next/link";
import { logoutAction } from "./actions";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen">
      <aside className="flex w-56 flex-col border-r border-gray-200 bg-white px-4 py-6">
        <div className="mb-8">
          <span className="text-lg font-semibold">Condor</span>
        </div>

        <nav className="flex-1 space-y-1">
          <Link
            href="/emails/conversations"
            className="block rounded-lg px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
          >
            Support Inbox
          </Link>
        </nav>

        <form action={logoutAction}>
          <button
            type="submit"
            className="w-full rounded-lg px-3 py-2 text-left text-sm text-gray-500 hover:bg-gray-100"
          >
            Sign out
          </button>
        </form>
      </aside>

      <main className="flex-1 overflow-auto p-8">{children}</main>
    </div>
  );
}
