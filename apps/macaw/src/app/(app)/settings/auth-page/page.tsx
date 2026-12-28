import type { Metadata } from "next";
import AuthPageSettingsPage from "./AuthPageSettingsPage";

export const metadata: Metadata = { title: "Auth Page" };

export default async function AuthPageSettings() {
  return <AuthPageSettingsPage />;
}
