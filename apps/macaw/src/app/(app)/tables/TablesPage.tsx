"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ObjectList } from "./components/ObjectList";
import { SchemaHistoryTab } from "./components/SchemaHistoryTab";
import { TextH1, TextMuted } from "@/components/ui/typography";
import { Button } from "@/components/ui/button";
import { AiPanel } from "@/components/ai/AiPanel";
import { useProject } from "@/contexts/ProjectContext";

export default function TablesPage() {
  const [aiOpen, setAiOpen] = useState(false);
  const { refreshObjects } = useProject();

  return (
    <div className="-mx-6 -my-5 flex h-[calc(100dvh-3rem)]">
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto p-6">
        <div className="flex items-start justify-between">
          <div className="mb-6">
            <TextH1 className="mb-2">Tables</TextH1>
            <TextMuted>
              Define the objects (tables) that hold your team&apos;s data.
            </TextMuted>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setAiOpen((v) => !v)}
            className="mt-1"
          >
            <Sparkles className="h-3.5 w-3.5" />
            AI
          </Button>
        </div>
        <Tabs defaultValue="objects">
          <TabsList>
            <TabsTrigger value="objects">Objects</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
          </TabsList>
          <TabsContent value="objects" className="mt-4">
            <ObjectList />
          </TabsContent>
          <TabsContent value="history" className="mt-4">
            <SchemaHistoryTab />
          </TabsContent>
        </Tabs>
      </div>

      {aiOpen && (
        <AiPanel onClose={() => setAiOpen(false)} onMutated={refreshObjects} />
      )}
    </div>
  );
}
