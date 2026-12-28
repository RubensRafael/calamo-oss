"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Pencil, Sparkles } from "lucide-react";
import { useTeam } from "@/contexts/TeamContext";
import { useProject } from "@/contexts/ProjectContext";
import { useQuery } from "@/hooks/use-query";
import { getObject } from "@/data/services/objects.api";
import { Spinner } from "@/components/ui/spinner";
import { Button } from "@/components/ui/button";
import { TextH1, TextMuted, TextSmall } from "@/components/ui/typography";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AiPanel } from "@/components/ai/AiPanel";
import { EditObjectLabelsDialog } from "./EditObjectLabelsDialog";
import { FieldsTab } from "./FieldsTab";
import { ScaffoldsTab } from "./ScaffoldsTab";

interface ObjectDetailProps {
  objectId: string;
}

export function ObjectDetail({ objectId }: ObjectDetailProps) {
  const { currentTeam } = useTeam();
  const { currentProject } = useProject();
  const [aiOpen, setAiOpen] = useState(false);
  const [editingLabels, setEditingLabels] = useState(false);
  const [fieldRefreshTrigger, setFieldRefreshTrigger] = useState(0);

  const {
    data: object,
    isLoading,
    refetch,
  } = useQuery(async () => {
    const result = await getObject(objectId);
    return result.data ?? null;
  }, [objectId]);

  if (!currentTeam || !currentProject) {
    return (
      <TextMuted>Select a team with a project to view this object.</TextMuted>
    );
  }

  if (isLoading && !object) {
    return (
      <div className="flex justify-center p-8">
        <Spinner />
      </div>
    );
  }

  if (!object) {
    return (
      <div>
        <Link href="/tables">
          <Button variant="ghost">
            <ArrowLeft />
            Back to tables
          </Button>
        </Link>
        <TextMuted className="mt-4">Object not found.</TextMuted>
      </div>
    );
  }

  return (
    <div className="-mx-6 -my-5 flex h-[calc(100dvh-3rem)]">
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto p-6">
        <div className="flex items-start justify-between">
          <div>
            <Link href="/tables">
              <Button variant="ghost" size="sm" className="-ml-3 mb-1">
                <ArrowLeft />
                Tables
              </Button>
            </Link>
            <TextH1 className="font-mono">{object.pluralName}</TextH1>
            <div className="flex items-center gap-1">
              <TextSmall className="text-muted-foreground">
                {object.singularLabel} / {object.pluralLabel}
              </TextSmall>
              <Button
                variant="ghost"
                size="icon"
                className="h-5 w-5 text-muted-foreground hover:text-foreground"
                onClick={() => setEditingLabels(true)}
              >
                <Pencil className="h-3 w-3" />
              </Button>
            </div>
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

        <Tabs defaultValue="fields" className="mt-6">
          <TabsList>
            <TabsTrigger value="fields">Fields</TabsTrigger>
            <TabsTrigger value="scaffolds">Scaffolds</TabsTrigger>
          </TabsList>
          <TabsContent value="fields" className="mt-4">
            <FieldsTab
              objectId={object.id}
              refreshTrigger={fieldRefreshTrigger}
            />
          </TabsContent>
          <TabsContent value="scaffolds" className="mt-4">
            <ScaffoldsTab object={object} />
          </TabsContent>
        </Tabs>
      </div>

      <EditObjectLabelsDialog
        object={editingLabels ? object : null}
        onClose={() => setEditingLabels(false)}
        onSaved={() => void refetch()}
      />

      {aiOpen && (
        <AiPanel
          onClose={() => setAiOpen(false)}
          onMutated={() => {
            void refetch();
            setFieldRefreshTrigger((n) => n + 1);
          }}
          pageContext={{ type: "object", objectId: object.id }}
        />
      )}
    </div>
  );
}
