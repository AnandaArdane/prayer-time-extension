-- M1 Waktu Tayang Konten: kolom jadwal di content + grup gambar (content_image).
-- Konten lama otomatis bernilai schedule_mode = 'always' dan duration_seconds = 6.

-- AlterTable
ALTER TABLE "content" ADD COLUMN     "auto_disabled_at" TIMESTAMPTZ(6),
ADD COLUMN     "days_of_week" SMALLINT[] DEFAULT ARRAY[]::SMALLINT[],
ADD COLUMN     "duration_seconds" SMALLINT NOT NULL DEFAULT 6,
ADD COLUMN     "end_date" DATE,
ADD COLUMN     "end_time" VARCHAR(5),
ADD COLUMN     "minutes_after" SMALLINT NOT NULL DEFAULT 0,
ADD COLUMN     "minutes_before" SMALLINT NOT NULL DEFAULT 0,
ADD COLUMN     "prayers" VARCHAR(10)[] DEFAULT ARRAY[]::VARCHAR(10)[],
ADD COLUMN     "schedule_mode" VARCHAR(20) NOT NULL DEFAULT 'always',
ADD COLUMN     "start_date" DATE,
ADD COLUMN     "start_time" VARCHAR(5);

-- CreateTable
CREATE TABLE "content_image" (
    "id" BIGSERIAL NOT NULL,
    "content_id" BIGINT NOT NULL,
    "order_index" INTEGER NOT NULL DEFAULT 0,
    "file_key" VARCHAR(255) NOT NULL,

    CONSTRAINT "content_image_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "content_image_content_id_order_index_idx" ON "content_image"("content_id", "order_index");

-- AddForeignKey
ALTER TABLE "content_image" ADD CONSTRAINT "content_image_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "content"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Aturan nilai
ALTER TABLE "content" ADD CONSTRAINT "content_schedule_mode_check"
    CHECK ("schedule_mode" IN ('always', 'fixed_time', 'prayer_relative'));
ALTER TABLE "content" ADD CONSTRAINT "content_duration_seconds_check"
    CHECK ("duration_seconds" BETWEEN 3 AND 60);

-- Data: file lama tersimpan di S3 dengan key = id konten; pindahkan jadi satu baris content_image.
INSERT INTO "content_image" ("content_id", "order_index", "file_key")
SELECT c."id", 0, c."id"::text
FROM "content" c
WHERE NOT EXISTS (SELECT 1 FROM "content_image" ci WHERE ci."content_id" = c."id");
