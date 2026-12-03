import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { PdvPhotoSource, PhotoLocationStatus } from "@/generated/prisma/enums";
import { hammingDistance } from "@/features/promotor/lib/photo-fingerprint";
import { distanceMeters } from "@/lib/geo-distance";
import prisma from "@/lib/db";
import { z } from "zod";
import { assertSupplierInOrg } from "../pdv-photo/assert-relations";
import { refreshStorePositionFromPhotos } from "./_store-position";

// Acima deste limiar de Hamming os dHash já divergem o bastante para serem
// fotos diferentes da mesma gôndola; abaixo, é a mesma imagem reenviada.
const PERCEPTUAL_REUSE_THRESHOLD = 8;

// Acima disto a captura está longe demais do pino confiável da loja escolhida —
// provável loja errada / foto fora do local. Só marca (nunca bloqueia).
const OFFSITE_METERS = 300;

// Amostras de foto que tornam o pino da loja confiável o bastante pra servir de
// referência de "está no local". Espelha RELIABLE_SAMPLES do _store-position.
const RELIABLE_SAMPLES = 3;

// Captura do promotor: a foto já vem carimbada (código + nome + data + geo) e
// enviada ao R2 pelo client; aqui só criamos o PdvPhoto com os metadados.
export const capturePromotorPhoto = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      storeId: z.string(),
      supplierId: z.string(),
      photoKey: z.string(),
      code: z.string().optional(),
      // Impressão digital invisível da imagem CRUA (não carimbada) — trava
      // anti-reuso. Opcionais para não quebrar clients antigos.
      imageHash: z.string().optional(),
      perceptualHash: z.string().optional(),
      source: z.enum(PdvPhotoSource).optional(),
      // Rascunho por padrão (fica na Galeria App); `submitNow` envia direto pra
      // fila da coordenadora no mesmo gesto ("Enviar agora").
      submitNow: z.boolean().default(false),
      capturedAt: z.string().optional(),
      latitude: z.number().optional(),
      longitude: z.number().optional(),
      capturedAccuracy: z.number().optional(),
      locationStatus: z.enum(PhotoLocationStatus).optional(),
      capturedCity: z.string().optional(),
      capturedState: z.string().optional(),
      // Endereço resolvido no reverse-geocode da captura. Serve de prova de
      // onde a foto foi tirada e alimenta o endereço da loja quando vazio.
      capturedAddress: z.string().optional(),
      capturedRoad: z.string().optional(),
      capturedHouseNumber: z.string().optional(),
      capturedSuburb: z.string().optional(),
      /** A composição no celular não conseguiu carregar o selo da indústria. */
      sealMissing: z.boolean().default(false),
    }),
  )
  .output(
    z.object({
      id: z.string(),
      possibleReuse: z.boolean(),
      offSite: z.boolean(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    // Agente de IA (MCP): a imagem não passou pela câmera do app — sem
    // carimbo, sem GPS. Nada do que ele disser sobre local, data ou origem
    // vale: entra como AGENTE_IA, direto na fila da coordenadora (com alerta)
    // e marcada sem selo, para ela carimbar ao aprovar. Sem coordenada, também
    // não move o pino da loja.
    const captura = context.isAgente
      ? {
          storeId: input.storeId,
          supplierId: input.supplierId,
          photoKey: input.photoKey,
          code: input.code,
          imageHash: input.imageHash,
          perceptualHash: input.perceptualHash,
          source: PdvPhotoSource.AGENTE_IA,
          submitNow: true,
          sealMissing: true,
          locationStatus: PhotoLocationStatus.UNKNOWN,
          capturedAt: undefined,
          latitude: undefined,
          longitude: undefined,
          capturedAccuracy: undefined,
          capturedCity: undefined,
          capturedState: undefined,
          capturedAddress: undefined,
          capturedRoad: undefined,
          capturedHouseNumber: undefined,
          capturedSuburb: undefined,
        }
      : input;

    // Perfil incompleto trava a captura. A tela já bloqueia antes, mas a regra
    // vive aqui: sem rosto e telefone a foto entra no book sem quem responda
    // por ela, e é isso que a obrigatoriedade existe para impedir.
    const profile = await prisma.user.findUnique({
      where: { id: context.user.id },
      select: { image: true, whatsapp: true },
    });
    if (!profile?.image || !profile?.whatsapp) {
      throw errors.FORBIDDEN({
        message:
          "Complete seu perfil (foto do rosto e WhatsApp) antes de capturar fotos",
      });
    }

    const store = await prisma.store.findFirst({
      where: { id: captura.storeId, organizationId: context.org.id },
      select: {
        id: true,
        latitude: true,
        longitude: true,
        geoSource: true,
        geoSampleCount: true,
      },
    });
    if (!store) throw errors.NOT_FOUND({ message: "Loja não encontrada" });

    await assertSupplierInOrg(captura.supplierId, context.org.id, errors);

    // Loja com pino confiável (ajustado à mão OU firmado por ≥3 fotos): se a
    // captura tem GPS e está longe dele, marca "fora do local". Nunca bloqueia.
    const reliablePin =
      store.latitude !== null &&
      store.longitude !== null &&
      (store.geoSource === "MANUAL" ||
        (store.geoSource === "FOTO" &&
          store.geoSampleCount >= RELIABLE_SAMPLES));
    const offSite =
      reliablePin &&
      captura.latitude !== undefined &&
      captura.longitude !== undefined &&
      distanceMeters(
        { latitude: captura.latitude, longitude: captura.longitude },
        {
          latitude: store.latitude as number,
          longitude: store.longitude as number,
        },
      ) > OFFSITE_METERS;
    // Sem exigência de vínculo promotor↔loja/indústria: qualquer membro da org
    // (perfil completo já checado acima) registra foto de qualquer loja +
    // indústria da sua organização. O escopo continua sendo a org — a loja é
    // buscada por `organizationId` e o `assertSupplierInOrg` garante a mesma
    // coisa para a indústria; nada aqui alcança dados de outra empresa.

    // Checagem de reuso (NUNCA bloqueia — só marca pra coordenadora). Escopo
    // loja+indústria: a mesma gôndola ao longo dos meses. Match forte = mesmo
    // SHA-256 (arquivo idêntico); match fraco = dHash perto (mesma foto salva
    // de novo/recomprimida).
    let possibleReuse = false;
    let reuseOfId: string | null = null;
    if (captura.imageHash || captura.perceptualHash) {
      const candidates = await prisma.pdvPhoto.findMany({
        where: {
          organizationId: context.org.id,
          storeId: captura.storeId,
          supplierId: captura.supplierId,
          OR: [
            ...(captura.imageHash ? [{ imageHash: captura.imageHash }] : []),
            ...(captura.perceptualHash
              ? [{ perceptualHash: { not: null } }]
              : []),
          ],
        },
        select: { id: true, imageHash: true, perceptualHash: true },
        orderBy: { capturedAt: "asc" },
        take: 500,
      });
      const match = candidates.find((c) => {
        if (captura.imageHash && c.imageHash === captura.imageHash) return true;
        if (
          captura.perceptualHash &&
          c.perceptualHash &&
          hammingDistance(captura.perceptualHash, c.perceptualHash) <=
            PERCEPTUAL_REUSE_THRESHOLD
        ) {
          return true;
        }
        return false;
      });
      if (match) {
        possibleReuse = true;
        reuseOfId = match.id;
      }
    }

    const photo = await prisma.pdvPhoto.create({
      data: {
        organizationId: context.org.id,
        storeId: captura.storeId,
        supplierId: captura.supplierId,
        code: captura.code,
        photos: [captura.photoKey],
        source: captura.source ?? PdvPhotoSource.APP_CAMERA,
        imageHash: captura.imageHash ?? null,
        perceptualHash: captura.perceptualHash ?? null,
        possibleReuse,
        reuseOfId,
        // Rascunho na Galeria App até enviar; "Enviar agora" já submete.
        submittedAt: captura.submitNow ? new Date() : null,
        offSite,
        capturedAt: captura.capturedAt
          ? new Date(captura.capturedAt)
          : new Date(),
        promoterName: context.user.name ?? null,
        sealMissing: captura.sealMissing,
        capturedCity: captura.capturedCity ?? null,
        capturedState: captura.capturedState ?? null,
        capturedAddress: captura.capturedAddress ?? null,
        capturedLatitude: captura.latitude ?? null,
        capturedLongitude: captura.longitude ?? null,
        capturedAccuracy: captura.capturedAccuracy ?? null,
        // Confia no status do cliente; sem ele, infere pelo par de coordenadas.
        locationStatus:
          captura.locationStatus ??
          (captura.latitude !== undefined && captura.longitude !== undefined
            ? PhotoLocationStatus.OK
            : PhotoLocationStatus.UNKNOWN),
        createdById: context.user.id,
      },
      select: { id: true },
    });

    // A posição da loja nasce do trabalho de campo: o promotor está na porta
    // quando fotografa. Best-effort — nunca derruba a captura. Se a foto está
    // fora do local (offSite), NÃO usamos ela pra mover o pino já confiável.
    if (
      !offSite &&
      captura.latitude !== undefined &&
      captura.longitude !== undefined
    ) {
      await refreshStorePositionFromPhotos({
        organizationId: context.org.id,
        storeId: store.id,
        place: {
          road: captura.capturedRoad ?? null,
          houseNumber: captura.capturedHouseNumber ?? null,
          suburb: captura.capturedSuburb ?? null,
          city: captura.capturedCity ?? null,
          state: captura.capturedState ?? null,
          label: captura.capturedAddress ?? null,
        },
      });
    }

    return { id: photo.id, possibleReuse, offSite };
  });
