-- Baseline: skema yang sudah ada di DB produksi (dibuat Liquibase/Spring).
-- Untuk DB yang sudah ada, JANGAN jalankan file ini; tandai saja sebagai sudah diterapkan:
--   npx prisma migrate resolve --applied 0_init
-- Untuk DB baru (lokal), file ini membuat tabel dari nol.

-- CreateTable
CREATE TABLE IF NOT EXISTS "admin_user" (
    "id" BIGSERIAL NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "password" VARCHAR(255) NOT NULL,
    "full_name" VARCHAR(255),

    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "content" (
    "id" BIGSERIAL NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "content_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "study_session" (
    "id" BIGSERIAL NOT NULL,
    "place" VARCHAR(255),
    "date" DATE NOT NULL,
    "time" TIME(6) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "has_image" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "study_session_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "user_email_key" ON "admin_user"("email");

