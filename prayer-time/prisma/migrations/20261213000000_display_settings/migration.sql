-- M5 Layar V2: pengaturan jeda iqamah per sholat dan batas "menjelang sholat".
-- Satu baris (id = 1) dengan nilai default; hanya menambah tabel.

-- CreateTable
CREATE TABLE "display_setting" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "iqamah_subuh" SMALLINT NOT NULL DEFAULT 15,
    "iqamah_dzuhur" SMALLINT NOT NULL DEFAULT 10,
    "iqamah_ashar" SMALLINT NOT NULL DEFAULT 10,
    "iqamah_maghrib" SMALLINT NOT NULL DEFAULT 5,
    "iqamah_isya" SMALLINT NOT NULL DEFAULT 10,
    "pre_prayer_minutes" SMALLINT NOT NULL DEFAULT 10,

    CONSTRAINT "display_setting_pkey" PRIMARY KEY ("id")
);

-- Nilai default
INSERT INTO "display_setting" ("id") VALUES (1);
