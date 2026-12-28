import type { Metadata } from "next";
import ApiKeysPage from "./ApiKeysPage";

export const metadata: Metadata = { title: "API Keys" };

export default async function ApiKeys() {
  return <ApiKeysPage />;
}
