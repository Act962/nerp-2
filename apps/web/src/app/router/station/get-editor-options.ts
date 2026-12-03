import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/db";
import { loadStationAccess } from "./_access";

const PEOPLE_READ = 500;

/** Galpões, membros e colaboradores que o editor da estação oferece. Só para quem edita (spec station.md, seção 5). */
export const getEditorOptions = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .handler(async ({ context, errors }) => {
    const organizationId = context.org.id;
    const access = await loadStationAccess(organizationId, context.user.id);
    if (!access.canEdit) throw errors.FORBIDDEN({ message: "Só o dono ou um admin monta as salas." });

    const [warehouses, members, collaborators] = await Promise.all([
      prisma.floorPlan.findMany({
        where: { organizationId, purpose: "WMS" },
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, widthM: true, heightM: true, store: { select: { name: true } } },
      }),
      prisma.member.findMany({ where: { organizationId }, take: PEOPLE_READ, select: { user: { select: { id: true, name: true } } } }),
      prisma.collaborator.findMany({ where: { organizationId, isActive: true }, take: PEOPLE_READ, orderBy: { name: "asc" }, select: { id: true, name: true, role: true } }),
    ]);
    return {
      warehouses: warehouses.map((warehouse) => ({ id: warehouse.id, name: warehouse.name, storeName: warehouse.store.name, widthM: warehouse.widthM, lengthM: warehouse.heightM })),
      people: members.map((member) => member.user).sort((first, second) => first.name.localeCompare(second.name, "pt-BR")),
      collaborators,
    };
  });
