import type { Metadata } from "next";
import AccessPage from "./AccessPage";

export const metadata: Metadata = { title: "Access" };

export default async function Access() {
  return <AccessPage />;
}
