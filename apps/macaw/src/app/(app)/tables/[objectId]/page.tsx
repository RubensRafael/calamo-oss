import type { Metadata } from "next";
import { ObjectDetail } from "./components/ObjectDetail";

export const metadata: Metadata = { title: "Tables" };

interface PageProps {
  params: Promise<{ objectId: string }>;
}

export default async function ObjectPage({ params }: PageProps) {
  const { objectId } = await params;
  return <ObjectDetail objectId={objectId} />;
}
