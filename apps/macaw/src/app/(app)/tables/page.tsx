import type { Metadata } from "next";
import TablesPage from "./TablesPage";

export const metadata: Metadata = { title: "Tables" };

export default async function Tables() {
  return <TablesPage />;
}
