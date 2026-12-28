import type { Metadata } from "next";
import DataPage from "./DataPage";

export const metadata: Metadata = { title: "Data Browser" };

export default async function Data() {
  return <DataPage />;
}
