import { FOLDER_COLORS } from "@/features/books/lib/book-folders";
import { z } from "zod";

export const folderNameSchema = z
  .string()
  .trim()
  .min(1, "Informe o nome da pasta")
  .max(80, "Nome da pasta muito longo");

export const folderColorSchema = z.enum(FOLDER_COLORS);
