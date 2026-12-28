"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { planLimits } from "@calamo/shared";
import { useUser } from "@/contexts/UserContext";
import { useTeam } from "@/contexts/TeamContext";
import { useProject } from "@/contexts/ProjectContext";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { TextH1 } from "@/components/ui/typography";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { slugify } from "@/lib/slugify";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { PlanBadge } from "@/components/usage/usage-bits";
import { EXTRA_PROJECT_NOTE } from "@/components/plan/plan-definitions";
import { HomePageNoTeams } from "./components/HomePageNoTeams";
import { ProjectUsageCard } from "./components/ProjectUsageCard";
import { ProjectUsagePanel } from "./components/ProjectUsagePanel";
import { projectApiUrl } from "@/lib/project-url";

export default function HomePage() {
  const { user } = useUser();
  const { currentTeam } = useTeam();
  const { projects, isLoading, canCreateProject, createProject } = useProject();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugLocked, setSlugLocked] = useState(false);
  const [slugError, setSlugError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  const handleNameChange = (value: string) => {
    setName(value);
    if (!slugLocked) setSlug(slugify(value));
  };

  const handleSlugChange = (value: string) => {
    setSlugLocked(true);
    setSlug(slugify(value));
  };

  const resetForm = () => {
    setName("");
    setSlug("");
    setSlugLocked(false);
    setSlugError(undefined);
  };

  if (!user) return null;
  const teams = user.memberships?.map((membership) => membership.team) ?? [];
  if (teams.length === 0) return <HomePageNoTeams />;
  if (!currentTeam) return null;

  const limits = planLimits(currentTeam.plan);
  const isPro = currentTeam.plan === "PRO";
  const atProjectLimit = !isPro && projects.length >= limits.maxProjects;
  const selected =
    projects.find((project) => project.id === selectedId) ??
    projects[0] ??
    null;

  const handleCreate: React.FormEventHandler<HTMLFormElement> = async (e) => {
    e.preventDefault();
    if (!slug.trim()) return;
    setSubmitting(true);
    setSlugError(undefined);
    const result = await createProject(slug.trim());
    setSubmitting(false);
    if (result.errors) {
      setSlugError(result.fields?.slug ?? result.errors[0]);
      return;
    }
    resetForm();
    setCreating(false);
    if (result.data) setSelectedId(result.data.id);
  };

  return (
    <div className="mx-auto max-w-6xl">
      {/* Header */}
      <div className="mb-8 flex flex-wrap items-center gap-3">
        <TextH1 className="!text-[20px]">{currentTeam.name}</TextH1>
        <PlanBadge plan={currentTeam.plan} />
        <span className="inline-flex items-center rounded-md border border-border bg-background px-2 py-0.5 text-[11px] text-muted-foreground">
          Projects
          <span className="ml-1 font-medium text-foreground">
            {projects.length} / {limits.maxProjects}
            {isPro && projects.length > limits.maxProjects && (
              <span className="ml-0.5 text-muted-foreground font-normal">
                {" "}
                included
              </span>
            )}
          </span>
        </span>
        <div className="flex-1" />
        <TooltipProvider delayDuration={150}>
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <button
                  type="button"
                  disabled={atProjectLimit}
                  onClick={() => { setCreating((value) => !value); resetForm(); }}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors",
                    atProjectLimit
                      ? "cursor-not-allowed bg-muted text-muted-foreground"
                      : "bg-primary text-primary-foreground hover:bg-primary/90",
                  )}
                >
                  <Plus className="h-3.5 w-3.5" />
                  New project
                </button>
              </span>
            </TooltipTrigger>
            {atProjectLimit && (
              <TooltipContent>
                <span className="text-[12px]">
                  Upgrade to PRO for more projects.
                </span>
              </TooltipContent>
            )}
            {isPro && projects.length >= limits.maxProjects && (
              <TooltipContent>
                <span className="text-[12px]">{EXTRA_PROJECT_NOTE}</span>
              </TooltipContent>
            )}
          </Tooltip>
        </TooltipProvider>
      </div>

      {/* Inline create form */}
      {creating && canCreateProject && (
        <form onSubmit={handleCreate} className="mb-6 flex flex-wrap items-end gap-3">
          <Field>
            <FieldLabel htmlFor="project-name">Name</FieldLabel>
            <Input
              id="project-name"
              autoFocus
              placeholder="My project"
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              className="h-9 w-56 text-[12.5px]"
            />
          </Field>
          <Field data-invalid={!!slugError}>
            <FieldLabel htmlFor="project-slug">Slug</FieldLabel>
            <Input
              id="project-slug"
              placeholder="my-project"
              value={slug}
              onChange={(e) => handleSlugChange(e.target.value)}
              className="h-9 w-48 font-mono text-[12.5px]"
            />
            {slug && (
              <p className="font-mono text-[11px] text-muted-foreground">
                {projectApiUrl(`${currentTeam.slug}-${slug}`)}/
              </p>
            )}
            {slugError && <FieldError>{slugError}</FieldError>}
          </Field>
          <Button type="submit" size="sm" disabled={submitting || !slug.trim()}>
            {submitting ? <Spinner /> : "Create"}
          </Button>
        </form>
      )}

      {/* Projects grid */}
      {isLoading && projects.length === 0 ? (
        <Card className="flex items-center justify-center py-12">
          <Spinner />
        </Card>
      ) : projects.length === 0 ? (
        <Card className="flex flex-col items-center justify-center gap-2 p-12 text-center">
          <div className="text-[14px] font-medium text-foreground">
            No projects yet
          </div>
          <p className="max-w-md text-[12.5px] text-muted-foreground">
            Create your first project to start designing objects and actions.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => (
            <ProjectUsageCard
              key={project.id}
              projectId={project.id}
              slug={project.slug}
              selected={selected?.id === project.id}
              onSelect={() => setSelectedId(project.id)}
            />
          ))}
        </div>
      )}

      {/* Selected project usage detail */}
      {selected && (
        <div className="mt-8">
          <ProjectUsagePanel projectId={selected.id} slug={selected.slug} />
        </div>
      )}
    </div>
  );
}
