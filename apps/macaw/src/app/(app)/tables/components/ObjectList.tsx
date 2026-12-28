"use client";

import Link from "next/link";
import { KeyRound, Link2, Plus, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useTeam } from "@/contexts/TeamContext";
import { useProject } from "@/contexts/ProjectContext";
import {
  Card,
  CardContent,
  CardDescription,
  CardTitle,
} from "@/components/ui/card";
import { TextMuted, TextSmall } from "@/components/ui/typography";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useMutation } from "@/hooks/use-mutation";
import { setupProjectUsers } from "@/data/services/projects.api";
import { CreateObjectModal } from "./CreateObjectModal";
import { ManyToManyModal } from "./ManyToManyModal";

export function ObjectList() {
  const { currentTeam } = useTeam();
  const { currentProject, objects, objectFields, refreshObjects, refreshActions, refreshObjectFields } =
    useProject();
  const { mutate: runSetup, isLoading: settingUpUsers } = useMutation(
    async () => {
      const result = await setupProjectUsers(currentProject!.id);
      if (result.errors) {
        toast.error(result.errors[0]);
        return;
      }
      toast.success("User auth set up successfully");
      await refreshObjects();
      await refreshActions();
      await refreshObjectFields();
    },
  );

  if (!currentTeam || !currentProject) {
    return (
      <TextMuted>Select a team with a project to manage tables.</TextMuted>
    );
  }

  // User auth is set up if any object has a PASSWORD-type field.
  const userAuthConfigured = Object.values(objectFields).some((fields) =>
    fields.some((f) => f.type === "PASSWORD"),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-end gap-2">
        {!userAuthConfigured && (
          <Button
            variant="outline"
            onClick={() => void runSetup()}
            disabled={settingUpUsers}
          >
            {settingUpUsers ? <Spinner /> : <ShieldCheck />}
            Set up User Auth
          </Button>
        )}
        <ManyToManyModal
          projectId={currentProject.id}
          onSuccess={refreshObjects}
          trigger={
            <Button variant="outline">
              <Link2 />
              Many-to-Many
            </Button>
          }
        />
        <CreateObjectModal
          projectId={currentProject.id}
          onSuccess={refreshObjects}
          trigger={
            <Button>
              <Plus />
              New Object
            </Button>
          }
        />
      </div>

      {!userAuthConfigured && objects.length === 0 && (
        <div className="rounded-lg border border-dashed border-border p-6 text-center space-y-2">
          <KeyRound className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="text-[13px] font-medium">No objects yet</p>
          <p className="text-[12px] text-muted-foreground">
            Create an object to define your data model, or set up User Auth to
            get a pre-configured users object with register and login actions.
          </p>
        </div>
      )}

      {objects.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {objects.map((obj) => {
            const hasPasswordField = (objectFields[obj.pluralName] ?? []).some(
              (f) => f.type === "PASSWORD",
            );
            return (
              <Link key={obj.id} href={`/tables/${obj.id}`}>
                <Card className="hover:border-primary/50 transition-all cursor-pointer h-full">
                  <CardContent className="space-y-2">
                    <div className="flex items-center gap-2">
                      <CardTitle>{obj.pluralLabel}</CardTitle>
                      {hasPasswordField && (
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      )}
                    </div>
                    <CardDescription>
                      <span className="font-mono">{obj.pluralName}</span>
                    </CardDescription>
                    <TextSmall className="text-xs">
                      Singular: {obj.singularLabel}
                    </TextSmall>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
