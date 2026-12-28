import type { Metadata } from "next";
import BillingCancelPage from "./BillingCancelPage";

export const metadata: Metadata = { title: "Billing" };

export default async function BillingCancel() {
  return <BillingCancelPage />;
}
