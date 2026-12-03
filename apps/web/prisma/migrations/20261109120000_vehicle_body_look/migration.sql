-- Cor e logo do baú de cada veículo no galpão 3D do Station (specs/station-galpao.md, "Visual do baú por veículo").
ALTER TABLE "vehicles" ADD COLUMN "bodyColor" TEXT,
ADD COLUMN "bodyLogoKey" TEXT;
