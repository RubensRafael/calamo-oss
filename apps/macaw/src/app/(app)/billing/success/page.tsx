import type { Metadata } from "next";
import BillingSuccessPage from "./BillingSuccessPage";

export const metadata: Metadata = { title: "Billing" };

export default async function BillingSuccess() {
  return <BillingSuccessPage />;
}
