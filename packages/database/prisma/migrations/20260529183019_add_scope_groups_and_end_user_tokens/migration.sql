-- CreateTable
CREATE TABLE "ScopeGroup" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "actionIds" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScopeGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EndUserToken" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "scopeGroupId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),

    CONSTRAINT "EndUserToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ScopeGroup_projectId_idx" ON "ScopeGroup"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "ScopeGroup_projectId_slug_key" ON "ScopeGroup"("projectId", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "EndUserToken_tokenHash_key" ON "EndUserToken"("tokenHash");

-- CreateIndex
CREATE INDEX "EndUserToken_projectId_idx" ON "EndUserToken"("projectId");

-- AddForeignKey
ALTER TABLE "ScopeGroup" ADD CONSTRAINT "ScopeGroup_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EndUserToken" ADD CONSTRAINT "EndUserToken_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EndUserToken" ADD CONSTRAINT "EndUserToken_scopeGroupId_fkey" FOREIGN KEY ("scopeGroupId") REFERENCES "ScopeGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;
