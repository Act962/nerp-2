"use client";

import { parseAsStringLiteral, useQueryState } from "nuqs";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { InvitationsPanel } from "@/features/invitations/components/invitations-panel";
import { JoinLinkCard } from "@/features/invitations/components/join-link-card";
import { AgentesDeIaPanel } from "@/features/mcp/components/agentes-de-ia-panel";
import { MembersPanel } from "@/features/members/components/members-panel";
import { useCurrentMember } from "@/features/members/hooks/use-members";
import { hasFullAccess } from "@/lib/permissions";
import { ModulesPanel } from "./modules-panel";
import { PermissionsPanel } from "./permissions-panel";
import { PdvSecurityPanel } from "./pdv-security-panel";

// A aba vai na URL (`?aba=agentes`) para o MCP poder devolver um link direto
// para "Agentes de IA".
const ABAS = [
  "members",
  "invitations",
  "permissions",
  "modules",
  "pdv",
  "agentes",
] as const;

export function OrganizationSettingsTabs() {
  const { member } = useCurrentMember();
  const canManage = hasFullAccess(member?.role);
  const [aba, setAba] = useQueryState(
    "aba",
    parseAsStringLiteral(ABAS).withDefault("members"),
  );

  return (
    <Tabs
      value={aba}
      onValueChange={(valor) => setAba(valor as (typeof ABAS)[number])}
    >
      <TabsList data-jornada="config-abas">
        <TabsTrigger value="members">Membros</TabsTrigger>
        <TabsTrigger data-jornada="config-aba-convites" value="invitations">
          Convites
        </TabsTrigger>
        <TabsTrigger data-jornada="config-aba-permissoes" value="permissions">
          Permissões
        </TabsTrigger>
        <TabsTrigger data-jornada="config-aba-modulos" value="modules">
          Módulos
        </TabsTrigger>
        <TabsTrigger value="pdv">PDV</TabsTrigger>
        <TabsTrigger value="agentes">Agentes de IA</TabsTrigger>
      </TabsList>

      <TabsContent value="members" className="mt-4">
        <MembersPanel
          canManage={canManage}
          currentMemberId={member?.id ?? null}
        />
      </TabsContent>

      <TabsContent value="invitations" className="mt-4 space-y-4">
        <JoinLinkCard canManage={canManage} />
        <InvitationsPanel canManage={canManage} />
      </TabsContent>

      <TabsContent value="permissions" className="mt-4">
        <PermissionsPanel />
      </TabsContent>

      <TabsContent value="modules" className="mt-4">
        <ModulesPanel />
      </TabsContent>

      <TabsContent value="pdv" className="mt-4">
        <PdvSecurityPanel />
      </TabsContent>

      <TabsContent value="agentes" className="mt-4">
        <AgentesDeIaPanel />
      </TabsContent>
    </Tabs>
  );
}
