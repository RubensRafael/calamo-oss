import type {
  ActionInputDto,
  ActionType,
  HttpMethodDto,
  StepDto,
} from "../../dtos/request/action.dto";
import type { CommandCatalogItemDto } from "../../dtos/response/command.dto";
import type { ObjectFieldRef } from "../object-field-ref";

export interface ValidationError {
  field: string;
  message: string;
  code?: string;
}

export interface ValidatableAction {
  name: string;
  type: ActionType;
  method: HttpMethodDto | null;
  path: string | null;
  inputs: ActionInputDto[];
  steps: StepDto[];
}

export interface SiblingActionRef {
  name: string;
  type: ActionType;
  inputs: ActionInputDto[];
  steps: StepDto[];
}

export interface ValidationContext {
  /** Other actions in the same project (excluding self). */
  siblingActions: SiblingActionRef[];
  /** Catalog of registered engine commands. */
  commandsCatalog: CommandCatalogItemDto[];
  /** Plural names of objects in the same project. */
  knownPlurals: Set<string>;
  /** Slugs of scope groups in the same project. Omit to skip scope group validation. */
  knownScopeGroupSlugs?: Set<string>;
  /** Fields per object plural; empty map disables shape checks. */
  objectFields: Map<string, ObjectFieldRef[]>;
  /** The action's own name, used to reject self-invocation. */
  selfName: string;
}
