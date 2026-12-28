"use client";

import { createContext, useContext, useState } from "react";
import {
  planLimits,
  ProjectResponseDto,
  ObjectResponseDto,
  ActionResponseDto,
  FieldResponseDto,
} from "@calamo/shared";
import { useTeam } from "./TeamContext";
import {
  createProject as api_createProject,
  listProjects as api_listProjects,
} from "@/data/services/projects.api";
import { listObjects, listObjectFields } from "@/data/services/objects.api";
import { listActions } from "@/data/services/actions.api";
import { displayArrayToastErrors } from "@/lib/utils";
import { useQuery } from "@/hooks/use-query";
import { useMutation } from "@/hooks/use-mutation";

interface CreateResult {
  data: ProjectResponseDto | null;
  errors: string[] | null;
  fields?: Record<string, string | undefined>;
}

interface ProjectContextType {
  projects: ProjectResponseDto[];
  currentProject: ProjectResponseDto | null;
  selectProject: (id: string) => void;
  canCreateProject: boolean;
  isLoading: boolean;
  createProject: (slug: string) => Promise<CreateResult>;
  refreshProjects: () => Promise<void>;
  objects: ObjectResponseDto[];
  refreshObjects: () => Promise<void>;
  actions: ActionResponseDto[];
  isActionsLoading: boolean;
  refreshActions: () => Promise<void>;
  objectFields: Record<string, FieldResponseDto[]>;
  refreshObjectFields: () => Promise<void>;
}

// Stable empty defaults — `?? []` / `?? {}` literals create a new reference
// each render, which destabilises useMemo deps in consumers and can trigger
// validator-effect loops.
const EMPTY_OBJECTS: ObjectResponseDto[] = [];
const EMPTY_ACTIONS: ActionResponseDto[] = [];
const EMPTY_OBJECT_FIELDS: Record<string, FieldResponseDto[]> = {};

const ProjectContext = createContext<ProjectContextType | undefined>(undefined);

export function ProjectProvider({ children }: { children: React.ReactNode }) {
  const { currentTeam } = useTeam();

  const {
    data: projectsData,
    isLoading,
    refetch,
    setData,
  } = useQuery<ProjectResponseDto[]>(async () => {
    if (!currentTeam?.id) return [];
    const result = await api_listProjects(currentTeam.id);
    return result.data ?? [];
  }, [currentTeam?.id]);

  const projects = projectsData ?? [];
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    null,
  );
  const currentProject =
    projects.find((p) => p.id === selectedProjectId) ?? projects[0] ?? null;

  const { data: objectsData, refetch: refetchObjects } = useQuery<
    ObjectResponseDto[]
  >(async () => {
    if (!currentProject?.id) return [];
    const result = await listObjects(currentProject.id);
    return result.data ?? [];
  }, [currentProject?.id]);

  const {
    data: actionsData,
    isLoading: isActionsLoading,
    refetch: refetchActions,
  } = useQuery<ActionResponseDto[]>(async () => {
    if (!currentProject?.id) return [];
    const result = await listActions(currentProject.id);
    return result.data ?? [];
  }, [currentProject?.id]);

  // Single fetch per project — the action editor reuses it across opens.
  const { data: objectFieldsData, refetch: refetchObjectFields } = useQuery<
    Record<string, FieldResponseDto[]>
  >(async () => {
    if (!currentProject?.id) return {};
    const result = await listObjectFields(currentProject.id);
    return result.data ?? {};
  }, [currentProject?.id]);

  const { mutate: createProjectMutation, isLoading: isCreating } = useMutation(
    async (slug: string): Promise<CreateResult> => {
      if (!currentTeam?.id) {
        return { data: null, errors: ["No team selected"] };
      }
      const result = await api_createProject(currentTeam.id, slug);
      if (result.errors) {
        displayArrayToastErrors(result.errors);
        return {
          data: null,
          errors: result.errors,
          fields: {
            slug: result.rawErrors?.fields?.slug?.[0],
          },
        };
      }
      setData([...projects, result.data]);
      return { data: result.data, errors: null };
    },
  );

  const value: ProjectContextType = {
    projects,
    currentProject,
    selectProject: setSelectedProjectId,
    canCreateProject: currentTeam
      ? currentTeam.plan === "PRO" ||
        projects.length < planLimits(currentTeam.plan).maxProjects
      : false,
    isLoading: isLoading || isCreating,
    createProject: createProjectMutation,
    async refreshProjects() {
      await refetch();
    },
    objects: objectsData ?? EMPTY_OBJECTS,
    async refreshObjects() {
      await refetchObjects();
    },
    actions: actionsData ?? EMPTY_ACTIONS,
    isActionsLoading,
    async refreshActions() {
      await refetchActions();
    },
    objectFields: objectFieldsData ?? EMPTY_OBJECT_FIELDS,
    async refreshObjectFields() {
      await refetchObjectFields();
    },
  };

  return (
    <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>
  );
}

export function useProject() {
  const ctx = useContext(ProjectContext);
  if (!ctx) {
    throw new Error("useProject must be used within a ProjectProvider");
  }
  return ctx;
}
