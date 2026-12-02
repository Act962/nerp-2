"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckIcon } from "lucide-react";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import {
  useCreateBookFolder,
  useUpdateBookFolder,
} from "../../hooks/use-books";
import { FOLDER_COLORS } from "../../lib/book-folders";
import { FOLDER_COLOR_LABEL, FolderIcon } from "./folder-icon";

const folderSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Informe o nome da pasta")
    .max(80, "Nome da pasta muito longo"),
  color: z.enum(FOLDER_COLORS),
});

type FolderForm = z.infer<typeof folderSchema>;

// Cria (com `parentId`) ou renomeia (com `folder`). A cor vai junto nos dois.
export function FolderFormDialog({
  open,
  onOpenChange,
  parentId = null,
  folder,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  parentId?: string | null;
  folder?: { id: string; name: string; color: string | null };
  onCreated?: (id: string) => void;
}) {
  const create = useCreateBookFolder();
  const update = useUpdateBookFolder();
  const isEdit = !!folder;

  const form = useForm<FolderForm>({
    resolver: zodResolver(folderSchema),
    defaultValues: { name: "", color: "gray" },
  });

  useEffect(() => {
    if (!open) return;
    form.reset({
      name: folder?.name ?? "",
      color: FOLDER_COLORS.find((c) => c === folder?.color) ?? "gray",
    });
  }, [open, folder, form]);

  const onSubmit = (values: FolderForm) => {
    if (folder) {
      update.mutate(
        { id: folder.id, name: values.name, color: values.color },
        { onSuccess: () => onOpenChange(false) },
      );
      return;
    }
    create.mutate(
      { name: values.name, color: values.color, parentId },
      {
        onSuccess: ({ id }) => {
          onOpenChange(false);
          onCreated?.(id);
        },
      },
    );
  };

  const pending = create.isPending || update.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Renomear pasta" : "Nova pasta"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(onSubmit)}>
          <FieldGroup>
            <Controller
              name="name"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="book-folder-name">Nome</FieldLabel>
                  <Input
                    {...field}
                    id="book-folder-name"
                    autoFocus
                    autoComplete="off"
                    placeholder="Ex.: Pepsico"
                    aria-invalid={fieldState.invalid}
                  />
                  {fieldState.invalid && (
                    <FieldError errors={[fieldState.error]} />
                  )}
                </Field>
              )}
            />
            <Controller
              name="color"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel>Cor</FieldLabel>
                  <div className="flex flex-wrap gap-1.5">
                    {FOLDER_COLORS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        title={FOLDER_COLOR_LABEL[color]}
                        aria-label={FOLDER_COLOR_LABEL[color]}
                        aria-pressed={field.value === color}
                        onClick={() => field.onChange(color)}
                        className={cn(
                          "relative grid size-9 place-items-center rounded-md border transition-colors hover:bg-muted",
                          field.value === color &&
                            "border-primary ring-1 ring-primary",
                        )}
                      >
                        <FolderIcon color={color} />
                        {field.value === color && (
                          <CheckIcon className="absolute -right-1 -top-1 size-3.5 rounded-full bg-primary p-0.5 text-primary-foreground" />
                        )}
                      </button>
                    ))}
                  </div>
                </Field>
              )}
            />
          </FieldGroup>
          <DialogFooter className="mt-6">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Spinner />}
              {isEdit ? "Salvar" : "Criar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
