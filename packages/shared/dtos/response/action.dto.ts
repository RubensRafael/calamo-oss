import type { ActionDefinition, ActionVersion, HttpMethod } from "@calamo/db";
import type {
  ActionInputDto,
  ActionType,
  StepDto,
} from "../request/action.dto";

export class ActionVersionResponseDto {
  id: string;
  actionId: string;
  steps: StepDto[];
  inputs: ActionInputDto[];
  publishedBy: string;
  createdAt: string;

  constructor(data: ActionVersion) {
    this.id = data.id;
    this.actionId = data.actionId;
    this.steps = (data.steps as unknown as StepDto[]) ?? [];
    this.inputs = (data.inputs as unknown as ActionInputDto[]) ?? [];
    this.publishedBy = data.publishedBy;
    this.createdAt = data.createdAt.toISOString();
  }
}

export class ActionResponseDto {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  type: ActionType;
  method: HttpMethod | null;
  path: string | null;
  inputs: ActionInputDto[];
  steps: StepDto[];
  publishedVersionId: string | null;
  createdAt: string;
  updatedAt: string;

  constructor(data: ActionDefinition) {
    this.id = data.id;
    this.projectId = data.projectId;
    this.name = data.name;
    this.description = data.description;
    this.type = data.type;
    this.method = data.method;
    this.path = data.path;
    this.inputs = (data.inputs as unknown as ActionInputDto[]) ?? [];
    this.steps = (data.steps as unknown as StepDto[]) ?? [];
    this.publishedVersionId = data.publishedVersionId ?? null;
    this.createdAt = data.createdAt.toISOString();
    this.updatedAt = data.updatedAt.toISOString();
  }
}
