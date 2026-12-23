CREATE TABLE "WebsiteContent" (
  "id" INTEGER NOT NULL DEFAULT 1,
  "headline" TEXT NOT NULL DEFAULT 'We Build Dreams',
  "introduction" TEXT,
  "about" TEXT,
  "services" TEXT,
  "logoData" TEXT,
  "heroData" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WebsiteContent_pkey" PRIMARY KEY ("id")
);
