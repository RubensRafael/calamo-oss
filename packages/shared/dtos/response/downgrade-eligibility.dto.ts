export class ProjectDowngradeCheckDto {
  id: string;
  slug: string;
  rowCount: number;
  rowLimit: number;
  eligible: boolean;

  constructor(
    id: string,
    slug: string,
    rowCount: number,
    rowLimit: number,
    eligible: boolean,
  ) {
    this.id = id;
    this.slug = slug;
    this.rowCount = rowCount;
    this.rowLimit = rowLimit;
    this.eligible = eligible;
  }
}

export class DowngradeEligibilityResponseDto {
  eligible: boolean;
  projectCount: number;
  projectLimit: number;
  projects: ProjectDowngradeCheckDto[];

  constructor(
    eligible: boolean,
    projectCount: number,
    projectLimit: number,
    projects: ProjectDowngradeCheckDto[],
  ) {
    this.eligible = eligible;
    this.projectCount = projectCount;
    this.projectLimit = projectLimit;
    this.projects = projects;
  }
}
