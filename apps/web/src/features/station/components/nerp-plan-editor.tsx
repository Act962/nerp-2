"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, RotateCw, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EDITABLE_AREA_TYPES, type AreaChange, type EditableAreaType, type GalpaoV1 } from "../domain/galpao-v1";
import type { StationEngine } from "../engine/station-engine";
import { DOCK_AREA_NAME } from "../engine/dock-trucks";
import { useProposeStationMissingAreas, useSaveStationWarehouseAreas } from "../hooks/use-station";
import { boxOf, overlaps, PLAN_MIN_SIDE_M, rectOf, rotateQuarter, snapToGrid, type PlanBox, type PlanRect } from "../lib/plan-rect";

const glass = "rounded-2xl border border-white/10 bg-black/70 text-white backdrop-blur-xl";

const AREA_TYPE_LABELS: Record<EditableAreaType, string> = {
  ENTRANCE: "Recebimento",
  SECTOR: "Separação",
  EXIT: "Expedição / doca",
  DEPOSIT: "Armazenagem",
  RESTRICTED_AREA: "Avarias, vencidos ou área restrita",
  AISLE: "Pista / corredor",
};

interface Draft {
  key: string;
  /** `null`: área nova, ainda não existe no NERP. */
  id: string | null;
  updatedAt: string | null;
  type: EditableAreaType;
  name: string;
  rect: PlanRect;
  isDeleted: boolean;
}

const isEditableType = (type: string): type is EditableAreaType => (EDITABLE_AREA_TYPES as readonly string[]).includes(type);

function draftsOf(snapshot: GalpaoV1): Draft[] {
  return snapshot.areas.flatMap((area) => {
    const geometry = area.geometry as Partial<PlanRect> & { kind?: string } | null;
    if (!isEditableType(area.type) || geometry?.kind !== "RECT" || !area.updatedAt) return [];
    const rect = { x: geometry.x ?? 0, y: geometry.y ?? 0, width: geometry.width ?? 0, height: geometry.height ?? 0, rotation: geometry.rotation ?? 0 };
    if (rect.width <= 0 || rect.height <= 0) return [];
    return [{ key: area.id, id: area.id, updatedAt: area.updatedAt, type: area.type, name: area.name ?? "", rect, isDeleted: false }];
  });
}

/** Por que a área não pode ser gravada (fora do galpão, pequena demais ou em cima de porta-palete); `null` se pode. */
function problemOf(draft: Draft, widthM: number, lengthM: number, rackBoxes: PlanBox[]): string | null {
  const box = boxOf(draft.rect);
  const isInside = box.centerX - box.spanX / 2 >= -0.01 && box.centerY - box.spanY / 2 >= -0.01 && box.centerX + box.spanX / 2 <= widthM + 0.01 && box.centerY + box.spanY / 2 <= lengthM + 0.01;
  if (!isInside) return "Fica fora do galpão";
  if (box.spanX < PLAN_MIN_SIDE_M || box.spanY < PLAN_MIN_SIDE_M) return "Menor que 1 × 1 m";
  if (draft.type !== "AISLE" && rackBoxes.some((rackBox) => overlaps(box, rackBox))) return "Está em cima de um porta-palete";
  return null;
}

const sameRect = (first: PlanRect, second: PlanRect) =>
  (["x", "y", "width", "height", "rotation"] as const).every((field) => Math.abs(first[field] - second[field]) < 0.001);

/**
 * Editor da planta do galpão (spec 0138): o Órbita desenha e o NERP grava. Lugar, tamanho, giro, nome e tipo das áreas
 * e da pista; vagas, paletes e medidas continuam só no NERP.
 */
export function NerpPlanEditor({ engine, roomKey, snapshot, onClose }: { engine: StationEngine; roomKey: string; snapshot: GalpaoV1; onClose: () => void }) {
  const [drafts, setDrafts] = useState<Draft[]>(() => draftsOf(snapshot));
  // Ponto de partida = a planta que veio do NERP agora (depois de gravar, ela é relida).
  const original = useMemo(() => new Map(draftsOf(snapshot).map((draft) => [draft.key, draft])), [snapshot]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [isLeaving, setIsLeaving] = useState(false);
  const save = useSaveStationWarehouseAreas();
  const proposeMissing = useProposeStationMissingAreas();
  const { widthM, lengthM } = snapshot.warehouse;

  // Porta-palete tem endereço e estoque: área (menos a pista) não pode cobrir um.
  const rackBoxes = useMemo(
    () => snapshot.racks.flatMap((rack) => (!rack.floorArea && rack.placement ? [boxOf(rack.placement)] : [])),
    [snapshot.racks],
  );
  const visible = drafts.filter((draft) => !draft.isDeleted);
  const editorAreas = useMemo(
    () =>
      drafts
        .filter((draft) => !draft.isDeleted)
        .map((draft) => {
          // Só o que foi mexido é conferido: área antiga fora da regra (doca em faixa estreita) não trava o "Salvar".
          const before = original.get(draft.key);
          const isTouched = !before || before.type !== draft.type || !sameRect(before.rect, draft.rect);
          return { key: draft.key, type: draft.type, rect: draft.rect, problem: isTouched ? problemOf(draft, widthM, lengthM, rackBoxes) : null };
        }),
    [drafts, original, widthM, lengthM, rackBoxes],
  );
  const problems = editorAreas.flatMap((area) => (area.problem ? [{ draft: visible.find((draft) => draft.key === area.key)!, problem: area.problem }] : []));
  const changes: AreaChange[] = drafts.flatMap((draft): AreaChange[] => {
    const area = { type: draft.type, name: draft.name.trim() || null, geometry: draft.rect };
    if (!draft.id) return draft.isDeleted ? [] : [{ kind: "create", area }];
    const before = original.get(draft.key);
    if (draft.isDeleted) return [{ kind: "delete", id: draft.id, expectedUpdatedAt: draft.updatedAt ?? "" }];
    const isChanged = !before || before.type !== draft.type || before.name !== draft.name || !sameRect(before.rect, draft.rect);
    return isChanged ? [{ kind: "update", id: draft.id, expectedUpdatedAt: draft.updatedAt ?? "", area }] : [];
  });

  const update = (key: string, patch: Partial<Draft>) => setDrafts((current) => current.map((draft) => (draft.key === key ? { ...draft, ...patch } : draft)));

  useEffect(() => {
    engine.setAreaEditor({
      areas: editorAreas,
      selectedKey,
      onSelect: setSelectedKey,
      onChange: (key, rect) => setDrafts((current) => current.map((draft) => (draft.key === key ? { ...draft, rect } : draft))),
    });
  }, [engine, editorAreas, selectedKey]);
  useEffect(() => () => engine.setAreaEditor(null), [engine]);

  const selected = visible.find((draft) => draft.key === selectedKey) ?? null;
  const selectedBox = selected ? boxOf(selected.rect) : null;
  const isDockArea = (draft: Draft) => draft.type === "EXIT" && DOCK_AREA_NAME.test(original.get(draft.key)?.name.trim() ?? "");

  const addArea = () => {
    const key = `nova-${Date.now()}`;
    const box = { centerX: snapToGrid(widthM / 2), centerY: snapToGrid(lengthM / 2), spanX: 4, spanY: 3 };
    setDrafts((current) => [...current, { key, id: null, updatedAt: null, type: "SECTOR", name: "", rect: rectOf(box, 0), isDeleted: false }]);
    setSelectedKey(key);
  };

  // Recebimento, Separação, Expedição, Avarias e Vencidos que faltam entram como rascunho: a pessoa ajusta e salva.
  const addMissingAreas = () =>
    proposeMissing.mutate(
      { roomKey },
      {
        onSuccess: ({ areas }) => {
          const pendingNames = new Set(drafts.filter((draft) => !draft.id && !draft.isDeleted).map((draft) => draft.name));
          const fresh = areas.filter((area) => !pendingNames.has(area.name ?? ""));
          if (fresh.length === 0) return toast.info("O galpão já tem as áreas do processo.");
          const stamp = Date.now();
          setDrafts((current) => [
            ...current,
            ...fresh.map((area, index) => ({ key: `padrao-${stamp}-${index}`, id: null, updatedAt: null, type: area.type, name: area.name ?? "", rect: area.geometry, isDeleted: false })),
          ]);
          toast.success(`${fresh.length} área(s) no rascunho: ajuste o tamanho e clique em Salvar.`);
        },
        onError: (error) => toast.error(error.message || "Não deu para ler as áreas."),
      },
    );

  const resize = (side: "spanX" | "spanY", value: number) => {
    if (!selected || !selectedBox || !Number.isFinite(value)) return;
    update(selected.key, { rect: rectOf({ ...selectedBox, [side]: Math.max(PLAN_MIN_SIDE_M, snapToGrid(value)) }, selected.rect.rotation) });
  };

  const submit = () => {
    if (changes.length === 0) return onClose();
    save.mutate(
      { roomKey, changes },
      {
        onSuccess: ({ results }) => {
          const saved = results.filter((result) => result.status === "ok").length;
          const conflicts = results.filter((result) => result.status === "conflict").length;
          const refused = results.flatMap((result) => (result.status === "refused" ? [result.reason] : []));
          if (saved > 0) toast.success(`${saved} mudança(s) gravada(s)`);
          results.forEach((result, index) => {
            const change = changes[index];
            if (result.status !== "ok" || !result.slots || change.kind === "delete") return;
            const name = change.area.name || AREA_TYPE_LABELS[change.area.type];
            toast.info(`${name}: ${result.slots.before} → ${result.slots.after} vagas`);
          });
          if (conflicts > 0) toast.warning(`${conflicts} área(s) mudaram enquanto você editava. Recarreguei a planta; refaça a mudança.`);
          refused.forEach((reason) => toast.error(reason));
          onClose();
        },
        onError: (error) => toast.error(error.message || "Não deu para gravar."),
      },
    );
  };

  return (
    <div className={`pointer-events-auto absolute right-4 top-20 z-30 w-80 space-y-3 p-4 ${glass}`}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs uppercase tracking-wider text-white/60">Editar planta</p>
          <p className="text-[11px] leading-snug text-white/55">Arraste a área para mover e os cantos para mudar o tamanho. Paletes, vagas e medidas vêm do cadastro do WMS.</p>
        </div>
        <button type="button" aria-label="Fechar" onClick={() => (changes.length > 0 ? setIsLeaving(true) : onClose())}>
          <X className="size-4 text-white/60" />
        </button>
      </div>

      {isLeaving && (
        <div className="space-y-2 rounded-xl bg-white/10 p-3 text-xs">
          <p>Há {changes.length} mudança(s) sem gravar. Sair mesmo assim?</p>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => setIsLeaving(false)}>
              Continuar editando
            </Button>
            <Button size="sm" variant="destructive" onClick={onClose}>
              Sair sem gravar
            </Button>
          </div>
        </div>
      )}

      <div className="flex gap-2">
        <Button size="sm" variant="secondary" className="flex-1" onClick={addArea}>
          <Plus /> Nova área
        </Button>
        <Button size="sm" variant="secondary" className="flex-1" disabled={proposeMissing.isPending} onClick={addMissingAreas}>
          {proposeMissing.isPending ? "Lendo…" : "Áreas que faltam"}
        </Button>
      </div>

      {selected && selectedBox ? (
        <div className="space-y-2 border-t border-white/10 pt-3 text-xs">
          <label className="block space-y-1">
            <span className="text-white/60">Nome</span>
            <Input value={selected.name} maxLength={60} placeholder={AREA_TYPE_LABELS[selected.type]} onChange={(event) => update(selected.key, { name: event.target.value })} className="h-8 border-white/15 bg-white/5 text-white" />
          </label>
          <label className="block space-y-1">
            <span className="text-white/60">Tipo</span>
            <select value={selected.type} onChange={(event) => update(selected.key, { type: event.target.value as EditableAreaType })} className="h-8 w-full rounded-md border border-white/15 bg-black/60 px-2 text-white">
              {EDITABLE_AREA_TYPES.map((type) => (
                <option key={type} value={type}>
                  {AREA_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-white/60">Largura (m)</span>
              <MeasureInput key={`${selected.key}-spanX-${selectedBox.spanX}`} value={selectedBox.spanX} onCommit={(value) => resize("spanX", value)} />
            </label>
            <label className="space-y-1">
              <span className="text-white/60">Comprimento (m)</span>
              <MeasureInput key={`${selected.key}-spanY-${selectedBox.spanY}`} value={selectedBox.spanY} onCommit={(value) => resize("spanY", value)} />
            </label>
          </div>
          {editorAreas.find((area) => area.key === selected.key)?.problem && <p className="text-destructive">{editorAreas.find((area) => area.key === selected.key)?.problem}</p>}
          {isDockArea(selected) && <p className="text-warning">Esta é uma doca: mudar o nome ou apagar muda a carga dela de lugar no 3D.</p>}
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" className="flex-1" onClick={() => update(selected.key, { rect: rotateQuarter(selected.rect) })}>
              <RotateCw /> Girar 90°
            </Button>
            <Button
              size="sm"
              variant="destructive"
              className="flex-1"
              onClick={() => {
                if (selected.id) update(selected.key, { isDeleted: true });
                else setDrafts((current) => current.filter((draft) => draft.key !== selected.key));
                setSelectedKey(null);
              }}
            >
              <Trash2 /> Apagar
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-xs text-white/55">Clique numa área do piso para editar.</p>
      )}

      {problems.length > 0 && (
        <p className="text-xs text-destructive">
          {problems.length} área(s) com problema: {problems[0].draft.name || AREA_TYPE_LABELS[problems[0].draft.type]}, {problems[0].problem.toLowerCase()}.
        </p>
      )}
      <div className="flex gap-2 border-t border-white/10 pt-3">
        <Button
          size="sm"
          variant="ghost"
          className="flex-1"
          disabled={changes.length === 0 || save.isPending}
          onClick={() => {
            setDrafts(draftsOf(snapshot));
            setSelectedKey(null);
          }}
        >
          Descartar
        </Button>
        <Button size="sm" className="flex-1" disabled={changes.length === 0 || problems.length > 0 || save.isPending} onClick={submit}>
          {save.isPending ? "Gravando…" : `Salvar${changes.length ? ` (${changes.length})` : ""}`}
        </Button>
      </div>
    </div>
  );
}

/** Medida digitada: vale ao sair do campo ou no Enter, para "1,5" não virar "15" no meio da digitação. */
function MeasureInput({ value, onCommit }: { value: number; onCommit: (value: number) => void }) {
  const commit = (text: string) => {
    const parsed = Number(text.replace(",", "."));
    if (Number.isFinite(parsed) && parsed > 0) onCommit(parsed);
  };
  return (
    <Input
      inputMode="decimal"
      defaultValue={String(value).replace(".", ",")}
      onBlur={(event) => commit(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") commit(event.currentTarget.value);
      }}
      className="h-8 border-white/15 bg-white/5 text-white"
    />
  );
}
