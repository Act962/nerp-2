-- PROPOSTA para revisão (spec station.md, seção 4). NÃO está em prisma/migrations: só vai para lá com o ok do dev,
-- como prisma/migrations/20261107120000_station/migration.sql. Só cria tabelas e adiciona colunas opcionais:
-- nada existente muda de valor.

-- CreateTable
CREATE TABLE "stations" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "templateKey" TEXT NOT NULL DEFAULT 'galpao',
    "roomNames" JSONB,
    "rooms" JSONB,
    "version" INTEGER NOT NULL DEFAULT 0,
    "furnitureAsItems" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "station_items" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "stationId" TEXT NOT NULL,
    "itemKey" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "x" DOUBLE PRECISION NOT NULL,
    "z" DOUBLE PRECISION NOT NULL,
    "quarterTurns" INTEGER NOT NULL DEFAULT 0,
    "role" TEXT,
    "roleUserId" TEXT,
    "roleCollaboratorId" TEXT,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "station_items_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "member" ADD COLUMN "stationAvatar" JSONB;

-- AlterTable
ALTER TABLE "collaborators" ADD COLUMN "stationAvatar" JSONB,
ADD COLUMN "userId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "stations_organizationId_key" ON "stations"("organizationId");
CREATE UNIQUE INDEX "station_items_organizationId_requestKey_key" ON "station_items"("organizationId", "requestKey");
CREATE INDEX "station_items_stationId_idx" ON "station_items"("stationId");
CREATE INDEX "station_items_stationId_role_idx" ON "station_items"("stationId", "role");
CREATE UNIQUE INDEX "collaborators_organizationId_userId_key" ON "collaborators"("organizationId", "userId");

-- AddForeignKey
ALTER TABLE "stations" ADD CONSTRAINT "stations_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "station_items" ADD CONSTRAINT "station_items_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "station_items" ADD CONSTRAINT "station_items_stationId_fkey" FOREIGN KEY ("stationId") REFERENCES "stations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "station_items" ADD CONSTRAINT "station_items_roleUserId_fkey" FOREIGN KEY ("roleUserId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "station_items" ADD CONSTRAINT "station_items_roleCollaboratorId_fkey" FOREIGN KEY ("roleCollaboratorId") REFERENCES "collaborators"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "collaborators" ADD CONSTRAINT "collaborators_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
