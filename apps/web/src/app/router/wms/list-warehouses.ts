import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/db";
import { z } from "zod";

export const listWarehouses = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({}))
  .handler(async ({ context }) => {
    const floorPlans = await prisma.floorPlan.findMany({
      where: { organizationId: context.org.id, purpose: "WMS" },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        widthM: true,
        heightM: true,
        ceilingHeightM: true,
        branchCode: true,
        addressMask: true,
        store: { select: { id: true, name: true } },
        _count: { select: { wmsStreets: true } },
      },
    });

    return {
      warehouses: floorPlans.map((floorPlan) => ({
        id: floorPlan.id,
        name: floorPlan.name,
        storeId: floorPlan.store.id,
        storeName: floorPlan.store.name,
        widthM: floorPlan.widthM,
        lengthM: floorPlan.heightM,
        ceilingHeightM: floorPlan.ceilingHeightM,
        branchCode: floorPlan.branchCode,
        addressMask: floorPlan.addressMask,
        streetCount: floorPlan._count.wmsStreets,
      })),
    };
  });
