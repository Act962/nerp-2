import { base } from "@/app/middlewares/base";
import prisma from "@/lib/db";
import z from "zod";
import { startCustomerSession } from "@/features/storefront/server/customer-session";
import { compare } from "bcrypt";

/** Hash de uma senha que ninguém tem, para o tempo de resposta não denunciar e-mail inexistente. */
const ABSENT_USER_HASH =
  "$2b$08$NMwLTMtpt9thyhFSs/Mqn.Z9QbY0LnFRoqd5MOCLMAJxuxxctt0kC";

export const loginCatalog = base
  .route({
    method: "POST",
    summary: "fazer login no catálogo",
    tags: ["settings-catalog"],
  })
  .input(
    z.object({
      email: z.string(),
      password: z.string().min(8),
      subdomain: z.string(),
    }),
  )
  .handler(async ({ input, errors }) => {
    const organization = await prisma.organization.findUnique({
      where: {
        subdomain: input.subdomain,
      },
    });

    if (!organization) {
      throw errors.NOT_FOUND();
    }

    const user = await prisma.catalogUser.findUnique({
      where: {
        organizationId_email: {
          organizationId: organization.id,
          email: input.email,
        },
      },
    });

    // Mesma resposta para e-mail que não existe e senha errada: não revela quem é cliente. A conta é feita nos dois casos.
    const isPasswordRight = await compare(
      input.password,
      user?.passwordHash ?? ABSENT_USER_HASH,
    );
    if (!user || !isPasswordRight) {
      throw errors.BAD_REQUEST({ message: "E-mail ou senha inválidos" });
    }

    await startCustomerSession(user);
    return {
      userWithoutPassword: { id: user.id, email: user.email, name: user.name },
    };
  });
