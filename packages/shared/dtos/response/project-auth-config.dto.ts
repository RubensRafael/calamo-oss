import type { ProjectAuthConfig } from "@calamo/db";

export class ProjectAuthConfigDto {
  logoUrl: string | null;
  primaryColor: string | null;
  instructionText: string | null;

  constructor(
    data: Pick<
      ProjectAuthConfig,
      "logoUrl" | "primaryColor" | "instructionText"
    >,
  ) {
    this.logoUrl = data.logoUrl;
    this.primaryColor = data.primaryColor;
    this.instructionText = data.instructionText;
  }
}
