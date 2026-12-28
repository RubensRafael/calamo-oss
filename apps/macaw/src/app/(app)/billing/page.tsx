import type { Metadata } from "next";
import BillingPage from "./BillingPage";

export const metadata: Metadata = { title: "Billing" };

export default async function Billing() {
  return <BillingPage />;
}
