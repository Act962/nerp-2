import { requireAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/db";
import { z } from "zod";

// Estrela é do usuário logado, não da organização (como no Drive).
export const toggleBookStar = base
  .use(requireAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(z.object({ bookId: z.string(), starred: z.boolean() }))
  .output(z.object({ starred: z.boolean() }))
  .handler(async ({ input, context, errors }) => {
    const book = await prisma.book.findFirst({
      where: { id: input.bookId, organizationId: context.org.id },
      select: { id: true },
    });
    if (!book) throw errors.NOT_FOUND({ message: "Book não encontrado" });

    const key = { userId: context.user.id, bookId: book.id };
    if (input.starred) {
      await prisma.bookStar.upsert({
        where: { userId_bookId: key },
        create: key,
        update: {},
      });
    } else {
      await prisma.bookStar.deleteMany({ where: key });
    }
    return { starred: input.starred };
  });
