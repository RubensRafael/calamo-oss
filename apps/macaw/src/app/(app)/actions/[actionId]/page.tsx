import type { Metadata } from "next";
import { ActionBuilder } from "./components/ActionBuilder";

export const metadata: Metadata = { title: "Action Builder" };

interface PageProps {
  params: Promise<{ actionId: string }>;
}

export default async function ActionBuilderPage({ params }: PageProps) {
  const { actionId } = await params;
  return <ActionBuilder actionId={actionId} />;
}
