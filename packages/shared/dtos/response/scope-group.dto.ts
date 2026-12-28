import type { ScopeGroup } from "@calamo/db";

export class ScopeGroupDto {
  id: string;
  name: string;
  slug: string;
  actionIds: string[];
  createdAt: string;

  constructor(data: ScopeGroup) {
    this.id = data.id;
    this.name = data.name;
    this.slug = data.slug;
    this.actionIds = data.actionIds;
    this.createdAt = data.createdAt.toISOString();
  }
}
