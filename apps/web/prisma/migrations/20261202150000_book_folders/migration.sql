-- Pastas de books (explorador estilo Drive em /books) e estrela por usuário.
CREATE TABLE "book_folders" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "parentId" TEXT,
    "name" TEXT NOT NULL,
    "color" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "book_folders_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "book_folders_organizationId_idx" ON "book_folders"("organizationId");
CREATE INDEX "book_folders_parentId_idx" ON "book_folders"("parentId");

ALTER TABLE "book_folders" ADD CONSTRAINT "book_folders_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "book_folders" ADD CONSTRAINT "book_folders_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "book_folders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "books" ADD COLUMN "folderId" TEXT;
CREATE INDEX "books_folderId_idx" ON "books"("folderId");
ALTER TABLE "books" ADD CONSTRAINT "books_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "book_folders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "book_stars" (
    "userId" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "book_stars_pkey" PRIMARY KEY ("userId","bookId")
);

CREATE INDEX "book_stars_bookId_idx" ON "book_stars"("bookId");

ALTER TABLE "book_stars" ADD CONSTRAINT "book_stars_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "book_stars" ADD CONSTRAINT "book_stars_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "books"("id") ON DELETE CASCADE ON UPDATE CASCADE;
