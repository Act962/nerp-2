import { ORPCError } from "@orpc/server";
import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { avatarLookSchema } from "@/features/station/lib/avatar-look";
import { ITEM_ROLES, ROLES_WITH_PERSON, itemAcceptsRole, type ItemRole } from "@/features/station/layout/decor-catalog";
import { MAX_ITEMS_PER_STATION, PLACEMENT_PROBLEM_TEXT, createPlacementContext, decorObstacle, validatePlacement, type PlacedDecor } from "@/features/station/layout/decor-placement";
import { defaultRoomPieces } from "@/features/station/layout/default-furniture";
import { ensureFurnitureItems, pieceRows } from "@/features/station/server/furniture-items";
import { resolveLayout } from "@/features/station/layout/station-layout";
import { parseStationSettings } from "@/features/station/lib/station-settings";
import prisma from "@/lib/db";
import { z } from "zod";
import { firstName, loadStationAccess } from "./_access";

// Decoração da estação (spec station.md, RF-4). Ver: permissão `station`; colocar, mover e tirar: owner e admin.
// O posto de um móvel pode ser de um membro (com login) ou de um colaborador (sem login), nunca dos dois.

const coordinate = z.number().finite().min(-200).max(200);
const placementInput = { x: coordinate, z: coordinate, quarterTurns: z.number().int().min(0).max(3) };
const itemSelect = {
  id: true,
  itemKey: true,
  x: true,
  z: true,
  quarterTurns: true,
  version: true,
  updatedAt: true,
  role: true,
  roleUserId: true,
  roleCollaboratorId: true,
  roleCollaborator: { select: { name: true, stationAvatar: true } },
} as const;
const ITEMS_READ_LIMIT = MAX_ITEMS_PER_STATION + 50;

type ItemRow = {
  id: string;
  itemKey: string;
  x: number;
  z: number;
  quarterTurns: number;
  version: number;
  updatedAt: Date;
  role: string | null;
  roleUserId: string | null;
  roleCollaboratorId: string | null;
  roleCollaborator: { name: string; stationAvatar: unknown } | null;
};
type PersonOfRole = { name: string; look: unknown };

/** Nome e aparência de quem ocupa o posto do membro, nesta empresa (a aparência é do `Member`). */
async function membersOfRoles(organizationId: string, rows: readonly ItemRow[]): Promise<Map<string, PersonOfRole>> {
  const userIds = [...new Set(rows.flatMap((row) => (row.roleUserId ? [row.roleUserId] : [])))];
  if (!userIds.length) return new Map();
  const members = await prisma.member.findMany({ where: { organizationId, userId: { in: userIds } }, select: { userId: true, stationAvatar: true, user: { select: { name: true } } } });
  return new Map(members.map((member) => [member.userId, { name: member.user.name, look: member.stationAvatar }]));
}

const toItemRole = (role: string | null): ItemRole | null => ITEM_ROLES.find((known) => known === role) ?? null;

/** Linha do banco no formato da regra de posição (a função vem como texto da coluna). */
const toPlacedDecor = (row: ItemRow): PlacedDecor => ({ ...row, role: toItemRole(row.role) });

/** Item como a tela usa: a função tipada e só o primeiro nome de quem ocupa o posto. */
function toItem(row: ItemRow, people: ReadonlyMap<string, PersonOfRole>) {
  const { roleCollaborator, role, ...rest } = row;
  const person: PersonOfRole | null = row.roleUserId
    ? (people.get(row.roleUserId) ?? null)
    : roleCollaborator
      ? { name: roleCollaborator.name, look: roleCollaborator.stationAvatar }
      : null;
  return {
    ...rest,
    role: toItemRole(role),
    roleUserName: person ? firstName(person.name) : null,
    // Operador e estoquista do galpão aparecem com o avatar deles; sem avatar salvo, o motor usa o padrão.
    roleUserLook: avatarLookSchema.safeParse(person?.look).data ?? null,
  };
}

async function toItems(organizationId: string, rows: readonly ItemRow[]) {
  const people = await membersOfRoles(organizationId, rows);
  return rows.map((row) => toItem(row, people));
}

const toOneItem = async (organizationId: string, row: ItemRow) => (await toItems(organizationId, [row]))[0];

async function requireEditor(organizationId: string, userId: string) {
  const access = await loadStationAccess(organizationId, userId);
  if (!access.canEdit) throw new ORPCError("FORBIDDEN", { message: "Só o dono ou um admin decora a estação." });
  return access;
}

/** Estação, itens colocados e as salas abertas para quem grava: tudo que a regra de posição precisa. */
async function loadPlacementState(organizationId: string, userId: string) {
  const [station, access] = await Promise.all([
    prisma.station.findUnique({ where: { organizationId }, select: { id: true, templateKey: true, roomNames: true, rooms: true, version: true, furnitureAsItems: true } }),
    requireEditor(organizationId, userId),
  ]);
  if (!station) throw new ORPCError("NOT_FOUND", { message: "A estação desta empresa ainda não foi criada." });
  const items = await prisma.stationItem.findMany({ where: { stationId: station.id }, select: itemSelect, take: ITEMS_READ_LIMIT });
  const settings = parseStationSettings(station);
  const layout = resolveLayout(settings.templateKey, settings.roomNames, settings.rooms);
  const isRoomOpen = (room: { kind: Parameters<typeof access.canOpenRoom>[0] }) => access.canOpenRoom(room.kind);
  const placementContext = (rows: readonly ItemRow[]) => createPlacementContext(layout, rows.map(toPlacedDecor), isRoomOpen, station.furnitureAsItems);
  return { station, items, layout, isRoomOpen, placementContext };
}

function rejectPlacement(problem: keyof typeof PLACEMENT_PROBLEM_TEXT): never {
  throw new ORPCError("BAD_REQUEST", { message: PLACEMENT_PROBLEM_TEXT[problem], data: { problem } });
}

/** Itens da estação da empresa ativa. */
export const listItems = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .handler(async ({ context, errors }) => {
    const organizationId = context.org.id;
    if (!(await loadStationAccess(organizationId, context.user.id)).canView) throw errors.FORBIDDEN({ message: "Sem acesso ao Station." });
    await ensureFurnitureItems(organizationId, context.user.id);
    const station = await prisma.station.findUnique({ where: { organizationId }, select: { id: true } });
    if (!station) return { items: [] };
    const rows = await prisma.stationItem.findMany({ where: { stationId: station.id }, select: itemSelect, orderBy: { createdAt: "asc" }, take: ITEMS_READ_LIMIT });
    return { items: await toItems(organizationId, rows) };
  });

/** Coloca um item novo (RF-2). A mesma `requestKey` devolve o mesmo item, sem duplicar (RF-4). */
export const placeItem = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ requestKey: z.string().uuid(), itemKey: z.string().min(1).max(80), ...placementInput }))
  .handler(async ({ input, context }) => {
    const organizationId = context.org.id;
    const existing = await prisma.stationItem.findUnique({
      where: { organizationId_requestKey: { organizationId, requestKey: input.requestKey } },
      select: itemSelect,
    });
    if (existing) {
      if (existing.itemKey !== input.itemKey) throw new ORPCError("CONFLICT", { message: "Pedido repetido com outro item.", data: { problem: "REQUEST_KEY_REUSED" } });
      return { item: await toOneItem(organizationId, existing) };
    }

    const { station, items, placementContext } = await loadPlacementState(organizationId, context.user.id);
    if (items.length >= MAX_ITEMS_PER_STATION) {
      throw new ORPCError("BAD_REQUEST", {
        message: `A estação já tem ${MAX_ITEMS_PER_STATION} itens. Tire algum para colocar outro.`,
        data: { problem: "LIMIT_REACHED" },
      });
    }
    const result = validatePlacement(placementContext(items), input);
    if (!result.ok) rejectPlacement(result.problem);

    try {
      const item = await prisma.stationItem.create({
        data: {
          organizationId,
          stationId: station.id,
          itemKey: input.itemKey,
          requestKey: input.requestKey,
          x: input.x,
          z: input.z,
          quarterTurns: input.quarterTurns,
          createdById: context.user.id,
          updatedById: context.user.id,
        },
        select: itemSelect,
      });
      return { item: await toOneItem(organizationId, item) };
    } catch (error) {
      // Dois envios da mesma chave ao mesmo tempo (CB-1): o segundo devolve o que o primeiro criou.
      if ((error as { code?: string } | null)?.code !== "P2002") throw error;
      const item = await prisma.stationItem.findUniqueOrThrow({
        where: { organizationId_requestKey: { organizationId, requestKey: input.requestKey } },
        select: itemSelect,
      });
      return { item: await toOneItem(organizationId, item) };
    }
  });

/** Move ou gira um item. Grava só com a versão lida; se alguém mexeu antes, `CONFLICT` com o item atual (D-2). */
export const moveItem = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ id: z.string().min(1), version: z.number().int().min(0), ...placementInput }))
  .handler(async ({ input, context }) => {
    const organizationId = context.org.id;
    const { items, placementContext } = await loadPlacementState(organizationId, context.user.id);
    const current = items.find((item) => item.id === input.id);
    if (!current) throw new ORPCError("NOT_FOUND", { message: "Item não encontrado." });
    const result = validatePlacement(placementContext(items), {
      itemKey: current.itemKey,
      x: input.x,
      z: input.z,
      quarterTurns: input.quarterTurns,
      ignoreId: current.id,
    });
    if (!result.ok) rejectPlacement(result.problem);

    const { count } = await prisma.stationItem.updateMany({
      where: { id: input.id, organizationId, version: input.version },
      data: { x: input.x, z: input.z, quarterTurns: input.quarterTurns, updatedById: context.user.id, version: { increment: 1 } },
    });
    const row = await prisma.stationItem.findFirst({ where: { id: input.id, organizationId }, select: itemSelect });
    if (!row) throw new ORPCError("NOT_FOUND", { message: "Item não encontrado." });
    const item = await toOneItem(organizationId, row);
    if (count === 0) throw new ORPCError("CONFLICT", { message: "Outra pessoa mexeu neste item antes de você.", data: { item } });
    return { item };
  });

/** Tira o item da estação. Grátis, então ele é apagado (RF-8). */
export const pickUpItem = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ id: z.string().min(1), version: z.number().int().min(0) }))
  .handler(async ({ input, context }) => {
    const organizationId = context.org.id;
    await requireEditor(organizationId, context.user.id);
    const { count } = await prisma.stationItem.deleteMany({ where: { id: input.id, organizationId, version: input.version } });
    if (count > 0) return { id: input.id };
    const row = await prisma.stationItem.findFirst({ where: { id: input.id, organizationId }, select: itemSelect });
    if (!row) throw new ORPCError("NOT_FOUND", { message: "Item não encontrado." });
    throw new ORPCError("CONFLICT", { message: "Outra pessoa mexeu neste item antes de você.", data: { item: await toOneItem(organizationId, row) } });
  });

/**
 * Função do móvel (spec 0131, RF-57): cadeira de atendente, de espera, lugar de fila ou mesa de trabalho. A pessoa de
 * "Quem senta aqui" / "De quem é" precisa ser membro da empresa (RNF-11). Mesma conferência de versão do mover.
 */
export const setItemRole = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      id: z.string().min(1),
      version: z.number().int().min(0),
      role: z.enum(ITEM_ROLES as [ItemRole, ...ItemRole[]]).nullable(),
      roleUserId: z.string().min(1).max(64).nullable(),
      /** Colaborador sem login no posto. Vence `roleUserId` quando os dois chegam. */
      roleCollaboratorId: z.string().min(1).max(64).nullable().default(null),
    }),
  )
  .handler(async ({ input, context }) => {
    const organizationId = context.org.id;
    await requireEditor(organizationId, context.user.id);
    const current = await prisma.stationItem.findFirst({ where: { id: input.id, organizationId }, select: { itemKey: true } });
    if (!current) throw new ORPCError("NOT_FOUND", { message: "Item não encontrado." });
    if (!itemAcceptsRole(current.itemKey, input.role)) throw new ORPCError("BAD_REQUEST", { message: "Este móvel não aceita essa função." });
    const acceptsPerson = input.role !== null && ROLES_WITH_PERSON.includes(input.role);
    const roleCollaboratorId = acceptsPerson ? input.roleCollaboratorId : null;
    const roleUserId = acceptsPerson && !roleCollaboratorId ? input.roleUserId : null;
    if (roleUserId) {
      const member = await prisma.member.findFirst({ where: { organizationId, userId: roleUserId }, select: { id: true } });
      if (!member) throw new ORPCError("BAD_REQUEST", { message: "Essa pessoa não é desta empresa." });
    }
    if (roleCollaboratorId) {
      const collaborator = await prisma.collaborator.findFirst({ where: { organizationId, id: roleCollaboratorId }, select: { id: true } });
      if (!collaborator) throw new ORPCError("BAD_REQUEST", { message: "Esse colaborador não é desta empresa." });
    }

    const { count } = await prisma.stationItem.updateMany({
      where: { id: input.id, organizationId, version: input.version },
      data: { role: input.role, roleUserId, roleCollaboratorId, updatedById: context.user.id, version: { increment: 1 } },
    });
    const row = await prisma.stationItem.findFirst({ where: { id: input.id, organizationId }, select: itemSelect });
    if (!row) throw new ORPCError("NOT_FOUND", { message: "Item não encontrado." });
    const item = await toOneItem(organizationId, row);
    if (count === 0) throw new ORPCError("CONFLICT", { message: "Outra pessoa mexeu neste item antes de você.", data: { item } });
    return { item };
  });

/**
 * "Pôr os móveis padrão" de uma sala (spec 0131, RF-56): os mesmos móveis que a sala nasce tendo. Móvel que cairia em
 * cima de outro item fica de fora; o resto entra. Conta para o limite de itens da estação.
 */
export const placeRoomDefaults = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ roomKey: z.string().regex(/^(top|bottom)-\d{1,2}$/) }))
  .handler(async ({ input, context }) => {
    const organizationId = context.org.id;
    const { station, items, layout } = await loadPlacementState(organizationId, context.user.id);
    const room = layout.rooms.find((candidate) => candidate.key === input.roomKey);
    if (!room) throw new ORPCError("NOT_FOUND", { message: "Sala não encontrada. Salve a estação antes." });
    const taken = items.map((item) => decorObstacle(toPlacedDecor(item))).filter((obstacle) => obstacle !== null);
    const pieces = defaultRoomPieces(room).filter((piece) => {
      const obstacle = decorObstacle({ id: "", itemKey: piece.itemKey, x: piece.x, z: piece.z, quarterTurns: piece.quarterTurns });
      if (!obstacle) return true;
      return !taken.some((other) => Math.abs(other.x - obstacle.x) < other.halfWidth + obstacle.halfWidth && Math.abs(other.z - obstacle.z) < other.halfDepth + obstacle.halfDepth);
    });
    if (items.length + pieces.length > MAX_ITEMS_PER_STATION) {
      throw new ORPCError("BAD_REQUEST", { message: `A estação chegaria a mais de ${MAX_ITEMS_PER_STATION} itens. Tire alguns antes.`, data: { problem: "LIMIT_REACHED" } });
    }
    const rows = pieceRows(pieces, { organizationId, stationId: station.id, userId: context.user.id });
    if (rows.length) await prisma.stationItem.createMany({ data: rows });
    return { placed: rows.length, skipped: defaultRoomPieces(room).length - rows.length };
  });
