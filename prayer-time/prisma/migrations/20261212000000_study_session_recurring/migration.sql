-- M4 Kajian Rutin dan Non-rutin: kajian bisa sekali atau rutin mingguan.
-- Kajian lama otomatis `type = 'once'` (default), kolom date/time dan datanya tidak berubah.
-- Kajian rutin: `start_date`/`end_date` = rentang berlaku, sesi per minggu di study_session_slot,
-- libur per sesi (kajian + tanggal + jam) di study_session_holiday.

-- AlterTable
ALTER TABLE "study_session" ADD COLUMN     "type" VARCHAR(10) NOT NULL DEFAULT 'once',
ADD COLUMN     "start_date" DATE,
ADD COLUMN     "end_date" DATE;

-- CreateTable
CREATE TABLE "study_session_slot" (
    "id" BIGSERIAL NOT NULL,
    "study_session_id" BIGINT NOT NULL,
    "day_of_week" SMALLINT NOT NULL,
    "time" TIME(6) NOT NULL,

    CONSTRAINT "study_session_slot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "study_session_holiday" (
    "id" BIGSERIAL NOT NULL,
    "study_session_id" BIGINT NOT NULL,
    "date" DATE NOT NULL,
    "time" TIME(6) NOT NULL,

    CONSTRAINT "study_session_holiday_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "study_session_slot_study_session_id_idx" ON "study_session_slot"("study_session_id");

-- CreateIndex
CREATE UNIQUE INDEX "study_session_holiday_study_session_id_date_time_key" ON "study_session_holiday"("study_session_id", "date", "time");

-- AddForeignKey
ALTER TABLE "study_session_slot" ADD CONSTRAINT "study_session_slot_study_session_id_fkey" FOREIGN KEY ("study_session_id") REFERENCES "study_session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "study_session_holiday" ADD CONSTRAINT "study_session_holiday_study_session_id_fkey" FOREIGN KEY ("study_session_id") REFERENCES "study_session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Aturan nilai
ALTER TABLE "study_session" ADD CONSTRAINT "study_session_type_check"
    CHECK ("type" IN ('once', 'weekly'));
ALTER TABLE "study_session_slot" ADD CONSTRAINT "study_session_slot_day_of_week_check"
    CHECK ("day_of_week" BETWEEN 0 AND 6);
