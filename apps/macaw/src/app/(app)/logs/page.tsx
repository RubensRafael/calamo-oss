import type { Metadata } from "next";
import LogsPage from "./LogsPage";

export const metadata: Metadata = { title: "Logs" };

export default async function Logs() {
  return <LogsPage />;
}
