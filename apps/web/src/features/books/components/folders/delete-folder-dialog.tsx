"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useDeleteBookFolder } from "../../hooks/use-books";

export function DeleteFolderDialog({
  folder,
  parentName,
  booksInside,
  foldersInside,
  onOpenChange,
  onDeleted,
}: {
  folder: { id: string; name: string } | null;
  parentName: string;
  booksInside: number;
  foldersInside: number;
  onOpenChange: (open: boolean) => void;
  onDeleted?: () => void;
}) {
  const remove = useDeleteBookFolder();
  const parts = [
    booksInside > 0 && `${booksInside} ${booksInside === 1 ? "book" : "books"}`,
    foldersInside > 0 &&
      `${foldersInside} ${foldersInside === 1 ? "subpasta" : "subpastas"}`,
  ].filter(Boolean);

  return (
    <AlertDialog open={!!folder} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Excluir a pasta “{folder?.name}”?</AlertDialogTitle>
          <AlertDialogDescription>
            {parts.length > 0
              ? `Nenhum book é apagado: ${parts.join(" e ")} ${
                  booksInside + foldersInside === 1 ? "vai" : "vão"
                } para ${parentName}.`
              : "A pasta está vazia."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              if (!folder) return;
              remove.mutate(
                { id: folder.id },
                {
                  onSuccess: () => {
                    onOpenChange(false);
                    onDeleted?.();
                  },
                },
              );
            }}
          >
            Excluir pasta
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
