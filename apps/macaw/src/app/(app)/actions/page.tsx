import type { Metadata } from "next";
import ActionsPage from "./ActionsPage";

export const metadata: Metadata = { title: "Actions" };

export default async function Actions() {
  return <ActionsPage />;
}
