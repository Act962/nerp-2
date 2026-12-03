import { Suspense } from "react";
import { ConsentimentoDoAgente } from "@/features/mcp/components/consentimento-do-agente";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <ConsentimentoDoAgente />
    </Suspense>
  );
}
