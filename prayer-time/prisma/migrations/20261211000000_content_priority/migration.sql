-- M3 Prioritas dan Timeline: tandai konten prioritas.
-- Selama ada konten prioritas yang sedang tayang, layar hanya memutar konten prioritas.
-- Konten lama otomatis bukan prioritas.

-- AlterTable
ALTER TABLE "content" ADD COLUMN     "is_priority" BOOLEAN NOT NULL DEFAULT false;
