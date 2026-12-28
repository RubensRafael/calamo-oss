-- CreateTable
CREATE TABLE "ProjectAuthConfig" (
    "projectId" TEXT NOT NULL,
    "logoUrl" TEXT,
    "primaryColor" TEXT,
    "instructionText" TEXT,

    CONSTRAINT "ProjectAuthConfig_pkey" PRIMARY KEY ("projectId")
);

-- AddForeignKey
ALTER TABLE "ProjectAuthConfig" ADD CONSTRAINT "ProjectAuthConfig_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
