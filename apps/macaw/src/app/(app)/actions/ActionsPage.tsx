"use client";

import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ActionList } from "./components/ActionList";
import { ApiReferenceTab } from "./components/ApiReferenceTab";
import { TextH1, TextMuted } from "@/components/ui/typography";

export default function ActionsPage() {
  return (
    <div>
      <div className="mb-6">
        <TextH1 className="mb-2">Actions</TextH1>
        <TextMuted>
          Compose logic by chaining commands. Each action declares typed inputs
          and an ordered list of steps.
        </TextMuted>
      </div>
      <Tabs defaultValue="actions">
        <TabsList>
          <TabsTrigger value="actions">Actions</TabsTrigger>
          <TabsTrigger value="api">API Reference</TabsTrigger>
        </TabsList>
        <TabsContent value="actions" className="mt-4">
          <ActionList />
        </TabsContent>
        <TabsContent value="api" className="mt-4">
          <ApiReferenceTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
