-- Loja 3D do catálogo online (specs/loja-3d.md, D-5): a loja cujo mapa vira a Loja 3D. Nulo = desligada.
ALTER TABLE "catalog_settings" ADD COLUMN "store3dStoreId" TEXT;
