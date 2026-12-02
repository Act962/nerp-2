// Registro central das páginas que exigem permissão. Toda nova página admin
// deve declarar sua chave aqui para entrar no painel de "Permissões".
export const PAGE_PERMISSIONS = [
  {
    key: "dashboard",
    label: "Dashboard",
    href: "/dashboard",
  },
  {
    key: "dashboard-org",
    label: "Dashboard da organização (editor)",
    href: "/dashboard-organizacao",
  },
  {
    key: "pedidos",
    label: "Pedidos",
    href: "/pedidos",
  },
  {
    key: "vendas",
    label: "Frente de caixa",
    href: "/vendas",
  },
  {
    key: "caixa",
    label: "Caixa (sessão)",
    href: "/vendas/caixa",
  },
  {
    key: "midia-pdv",
    label: "Mídia do PDV",
    href: "/vendas/midia",
  },
  {
    key: "cupom-designer",
    label: "Editor de cupom",
    href: "/vendas/cupons",
  },
  {
    key: "produtos",
    label: "Produtos",
    href: "/produtos",
  },
  {
    key: "precos",
    label: "Tabelas de preço",
    href: "/precos",
  },
  {
    key: "estoque",
    label: "Estoque",
    href: "/estoque",
  },
  {
    key: "clientes",
    label: "Clientes",
    href: "/clientes",
  },
  {
    key: "catalogo",
    label: "Catálogo Online",
    href: "/catalogo",
  },
  {
    key: "catalogo-promocional",
    label: "Catálogo Promocional",
    href: "/catalogo-promocional",
  },
  {
    key: "fornecedores",
    label: "Fornecedores",
    href: "/fornecedores",
  },
  {
    key: "financeiro",
    label: "Financeiro",
    href: "/financeiro",
  },
  {
    key: "trade-painel",
    label: "Painel do Trade",
    href: "/trade/painel",
  },
  {
    key: "trade-calendario",
    label: "Calendário de Ações",
    href: "/trade/calendario",
  },
  {
    key: "mapa-de-campo",
    label: "Mapa de Campo",
    href: "/trade/mapa-de-campo",
  },
  {
    key: "lojas",
    label: "Lojas e Mapas",
    href: "/lojas",
  },
  {
    key: "books",
    label: "Books de PDV",
    href: "/books",
  },
  {
    key: "trade-cadastros",
    label: "Cadastros de Trade",
    href: "/trade/cadastros",
  },
  {
    key: "catalogo-pdv",
    label: "Catálogo PDV",
    href: "/trade/catalogo-pdv",
  },
  {
    key: "promotor",
    label: "Promotor (captura)",
    href: "/promotor",
  },
  {
    key: "vendedor",
    label: "Vendedor (campo)",
    href: "/vendedor",
  },
  {
    key: "forca-vendas",
    label: "App Força de Vendas (campo)",
    href: "/forca-de-vendas",
  },
  {
    key: "forca-vendas-gestao",
    label: "Força de Vendas — gestão (pedidos, carteiras, vendedores, avisos)",
    href: "/vendas/forca-de-vendas",
  },
  {
    key: "planograma",
    label: "Planograma",
    href: "/trade/planograma",
  },
  {
    key: "qr-preco",
    label: "App QR Preço",
    href: "/trade/qr-preco",
  },
  {
    key: "tradegram",
    label: "TradeGram",
    href: "/trade/tradegram",
  },
  {
    key: "contratos",
    label: "Contratos",
    href: "/trade/contratos",
  },
  {
    key: "distribuidores",
    label: "Distribuidores",
    href: "/trade/distribuidores",
  },
  {
    key: "diretorio",
    label: "Diretório de Empresas",
    href: "/trade/diretorio",
  },
  {
    key: "cupons",
    label: "Cupons",
    href: "/trade/cupons",
  },
  {
    key: "insights",
    label: "Insights do Cliente",
    href: "/trade/insights",
  },
  {
    key: "plano",
    label: "Plano & Assinatura",
    href: "/trade/plano",
  },
  {
    key: "promotor-vinculos",
    label: "Vínculos de Promotores",
    href: "/trade/promotor-vinculos",
  },
  {
    key: "trade-interesses",
    label: "Interesses (TradeGram)",
    href: "/trade/interesses",
  },
  {
    key: "colaboradores",
    label: "Colaboradores",
    href: "/colaboradores",
  },
  {
    key: "station",
    label: "Station (empresa em 3D)",
    href: "/station",
  },
  {
    key: "ranking",
    label: "Ranking de Equipes",
    href: "/ranking",
  },
  {
    key: "whatsapp",
    label: "WhatsApp e CRM",
    href: "/whatsapp",
  },
  {
    key: "integracoes",
    label: "Integrações",
    href: "/integracoes",
  },
  {
    key: "aplicativos",
    label: "Aplicativos offline (download)",
    href: "/aplicativos",
  },
  {
    key: "configuracoes",
    label: "Configurações",
    href: "/configuracoes",
  },
] as const;

export type PagePermissionKey = (typeof PAGE_PERMISSIONS)[number]["key"];

export const PAGE_PERMISSION_KEYS = PAGE_PERMISSIONS.map((p) => p.key);

// Permissões de AÇÃO (não abrem página, não entram no menu): liberam um botão
// específico. Aparecem no painel de Permissões junto com as de página.
export const ACTION_PERMISSIONS = [
  {
    key: "books-aprovar",
    label: "Aprovar fotos de Books",
  },
  {
    key: "mapa-ver-todos",
    label: "Ver o trajeto de todos os promotores",
  },
  {
    key: "caixa-abrir",
    label: "Abrir o caixa",
  },
  {
    key: "caixa-fechar",
    label: "Fechar o caixa",
  },
  {
    key: "caixa-sangria",
    label: "Fazer sangria no caixa",
  },
  {
    key: "caixa-suprimento",
    label: "Fazer suprimento no caixa",
  },
  {
    key: "autorizar-cancelamento",
    label: "Autorizar cancelamento/remoção de item no PDV",
  },
  {
    // Sem esta ação, quem tem a página "Catálogo Promocional" abre e só
    // CONSULTA (criar/editar/excluir bloqueados no servidor).
    key: "catalogo-promocional-editar",
    label: "Editar catálogos promocionais",
  },
  {
    key: "estoque-entrada-processar",
    label: "Processar entrada de nota (mexe em estoque, custo e financeiro)",
  },
  {
    // Sem esta ação, quem tem a gestão da Força de Vendas acompanha os pedidos
    // mas não aprova desconto, crédito nem bonificação.
    key: "forca-vendas-aprovar",
    label: "Aprovar e faturar pedidos da Força de Vendas",
  },
  // Spec estoque-seguranca-repositor: `estoque` só abre as páginas; alterar saldo, foto ou medida exige a ação.
  { key: "estoque-movimentar", label: "Dar entrada e saída manual no estoque" },
  { key: "estoque-contar", label: "Contar produtos no inventário" },
  {
    key: "estoque-ajustar",
    label: "Abrir e aplicar inventário e ajustar saldo",
  },
  { key: "produto-trocar-foto", label: "Trocar a foto do produto" },
  { key: "produto-medir", label: "Informar as medidas do produto" },
  { key: "estoque-repor", label: "Pedir e concluir reposição" },
  { key: "estoque-entregar", label: "Executar tarefas do depósito (WMS)" },
  {
    // Spec wms-p1-ocorrencias: descartar baixa o saldo e vira perda; quem registrou não aprova a própria.
    key: "estoque-aprovar-perda",
    label:
      "Aprovar descarte e recuperar mercadoria com ocorrência (avaria, vencido…)",
  },
] as const;

export type ActionPermissionKey = (typeof ACTION_PERMISSIONS)[number]["key"];

// Tudo que um admin pode atribuir a um membro no painel de Permissões.
export const ASSIGNABLE_PERMISSIONS: { key: string; label: string }[] = [
  ...PAGE_PERMISSIONS.map((page) => ({ key: page.key, label: page.label })),
  ...ACTION_PERMISSIONS.map((action) => ({
    key: action.key,
    label: action.label,
  })),
];

const ASSIGNABLE_KEYS = new Set(ASSIGNABLE_PERMISSIONS.map(({ key }) => key));

/**
 * Separa o que pode ser gravado do que não existe. Chave que o membro já tinha fica, mesmo desconhecida aqui (pode ser
 * de um módulo de outra versão do sistema): salvar um item não pode apagar os outros.
 */
export function sanitizePermissions(
  requested: readonly string[],
  current: readonly string[] = [],
): { permissions: string[]; unknown: string[] } {
  const held = new Set(current);
  const unique = [...new Set(requested)];
  return {
    permissions: unique.filter(
      (key) => ASSIGNABLE_KEYS.has(key) || held.has(key),
    ),
    unknown: unique.filter(
      (key) => !ASSIGNABLE_KEYS.has(key) && !held.has(key),
    ),
  };
}

/** Ações que substituem o antigo "quem tem a página Estoque mexe no saldo". */
export const STOCK_ACTION_KEYS = [
  "estoque-movimentar",
  "estoque-contar",
  "estoque-ajustar",
] as const;

// Agrupa as permissões atribuíveis pelos MÓDULOS do menu lateral, para o painel
// de Permissões ficar organizado como a sidebar. A ordem espelha o menu. Inclui
// chaves de módulos que ainda vivem em outras branches (ex.: caixa, midia-pdv) —
// `getGroupedAssignablePermissions` filtra as que não existem, então listar
// aqui é seguro e já deixa pronto quando aquelas branches entrarem. Qualquer
// chave nova não mapeada cai automaticamente no grupo "Outros".
export const PERMISSION_GROUPS: { module: string; keys: string[] }[] = [
  { module: "Dashboard", keys: ["dashboard", "dashboard-org"] },
  {
    module: "Produtos",
    keys: ["produtos", "precos", "produto-trocar-foto", "produto-medir"],
  },
  {
    module: "Frente de caixa",
    keys: [
      "vendas",
      "caixa",
      "midia-pdv",
      "cupom-designer",
      "caixa-abrir",
      "caixa-fechar",
      "caixa-sangria",
      "caixa-suprimento",
      "autorizar-cancelamento",
    ],
  },
  { module: "Pedidos", keys: ["pedidos"] },
  {
    module: "Força de Vendas",
    keys: ["forca-vendas", "forca-vendas-gestao", "forca-vendas-aprovar"],
  },
  {
    module: "Estoque",
    keys: [
      "estoque",
      "estoque-entrada-processar",
      "estoque-aprovar-perda",
      ...STOCK_ACTION_KEYS,
      "estoque-repor",
      "estoque-entregar",
    ],
  },
  { module: "Clientes", keys: ["clientes"] },
  { module: "Fornecedores", keys: ["fornecedores"] },
  { module: "Financeiro", keys: ["financeiro"] },
  {
    module: "Trade Marketing",
    keys: [
      "trade-painel",
      "trade-calendario",
      "mapa-de-campo",
      "lojas",
      "books",
      "trade-cadastros",
      "catalogo-pdv",
      "planograma",
      "tradegram",
      "trade-interesses",
      "promotor",
      "vendedor",
      "qr-preco",
      "distribuidores",
      "diretorio",
      "cupons",
      "insights",
      "plano",
      "promotor-vinculos",
      "books-aprovar",
      "mapa-ver-todos",
    ],
  },
  { module: "Colaborador", keys: ["colaboradores"] },
  { module: "Station", keys: ["station"] },
  { module: "Ranking de Equipes", keys: ["ranking"] },
  { module: "WhatsApp e CRM", keys: ["whatsapp"] },
  { module: "Integrações", keys: ["integracoes"] },
  { module: "Catálogo Online", keys: ["catalogo"] },
  { module: "Catálogo Promocional", keys: ["catalogo-promocional"] },
  { module: "Configurações", keys: ["configuracoes"] },
];

// Monta os grupos de permissão com rótulos, só com as chaves que realmente
// existem em ASSIGNABLE_PERMISSIONS. Chaves atribuíveis fora de todos os grupos
// caem em "Outros" — nada some se um módulo novo esquecer de se registrar.
export function getGroupedAssignablePermissions(): {
  module: string;
  permissions: { key: string; label: string }[];
}[] {
  const labelByKey = new Map(
    ASSIGNABLE_PERMISSIONS.map((permission) => [
      permission.key,
      permission.label,
    ]),
  );
  const used = new Set<string>();
  const groups = PERMISSION_GROUPS.map((group) => ({
    module: group.module,
    permissions: group.keys.flatMap((key) => {
      const label = labelByKey.get(key);
      if (label === undefined) return [];
      used.add(key);
      return [{ key, label }];
    }),
  })).filter((group) => group.permissions.length > 0);

  const leftover = ASSIGNABLE_PERMISSIONS.filter(
    (permission) => !used.has(permission.key),
  );
  if (leftover.length > 0) {
    groups.push({ module: "Outros", permissions: leftover });
  }
  return groups;
}

// Cargos oferecidos ao convidar/alterar um membro. "owner" existe no plugin
// organization mas fica de fora: virar dono é transferência, não convite.
export const INVITABLE_ROLE_VALUES = ["admin", "member"] as const;

export type InvitableRole = (typeof INVITABLE_ROLE_VALUES)[number];

export const INVITABLE_ROLES: {
  value: InvitableRole;
  label: string;
  description: string;
}[] = [
  {
    value: "admin",
    label: "Administrador",
    description: "Vê todas as páginas e gerencia membros e convites.",
  },
  {
    value: "member",
    label: "Membro",
    description: "Vê apenas as páginas liberadas nas permissões.",
  },
];

// ── Cargo no Trade ──────────────────────────────────────────────────────────
// Papel de campo, NÃO permissão. Fica fora do `role` porque o Better Auth
// valida `role` contra os cargos do plugin organization (owner/admin/member) e
// recusaria valores próprios; e porque coordenar o trade não implica ver mais
// páginas — quem decide acesso continua sendo `role` + `permissions`.
export const TRADE_ROLE_VALUES = [
  "COORDENADOR_TRADE",
  "SUPERVISOR",
  "VENDEDOR",
  "PROMOTOR",
] as const;

export type TradeRoleValue = (typeof TRADE_ROLE_VALUES)[number];

export const TRADE_ROLES: {
  value: TradeRoleValue;
  label: string;
  description: string;
}[] = [
  {
    value: "COORDENADOR_TRADE",
    label: "Coordenador(a) de Trade",
    description: "Aprova as fotos dos promotores e responde pelas indústrias.",
  },
  {
    value: "SUPERVISOR",
    label: "Supervisor",
    description: "Acompanha os promotores em campo.",
  },
  {
    value: "VENDEDOR",
    label: "Vendedor(a)",
    description:
      "Vende em campo. Abre o App Vendedor com a aba 'Estou aqui' pra registrar presença ao vivo.",
  },
  {
    value: "PROMOTOR",
    label: "Promotor(a)",
    description:
      "Fotografa PDVs no App Promotor. Também pode consultar (sem editar) Lojas e Fornecedores.",
  },
];

export function tradeRoleLabel(
  value: string | null | undefined,
): string | null {
  if (!value) return null;
  return TRADE_ROLES.find((role) => role.value === value)?.label ?? value;
}

// `role` chega do banco como string livre; estreita para um cargo convidável.
export function toInvitableRole(
  role: string | null | undefined,
): InvitableRole {
  return INVITABLE_ROLE_VALUES.find((value) => value === role) ?? "member";
}

const ROLE_LABELS: Record<string, string> = {
  owner: "Dono",
  admin: "Administrador",
  member: "Membro",
};

export function roleLabel(role: string | null | undefined): string {
  if (!role) return ROLE_LABELS.member;
  return ROLE_LABELS[role] ?? role;
}

// Roles do plugin organization do Better Auth que sempre veem tudo.
const ROLES_WITH_FULL_ACCESS = new Set(["owner", "admin"]);

export function hasFullAccess(role: string | null | undefined): boolean {
  if (!role) return false;
  return ROLES_WITH_FULL_ACCESS.has(role);
}

interface MemberLike {
  role: string;
  permissions: string[] | null | undefined;
}

export function memberHasPermission(
  member: MemberLike | null | undefined,
  key: PagePermissionKey,
): boolean {
  if (!member) return false;
  if (hasFullAccess(member.role)) return true;
  return (member.permissions ?? []).includes(key);
}

interface MemberWithTradeRole extends MemberLike {
  tradeRole?: string | null;
}

// Páginas que o cargo PROMOTOR enxerga sem ter a permissão explícita — só
// consulta (ver `isReadOnlyViewer`), nunca criar/editar/excluir. O promotor
// precisa achar endereço/contato de loja e indústria em campo sem virar
// gestor desses cadastros.
const PROMOTOR_READ_ONLY_PAGES: readonly PagePermissionKey[] = [
  "lojas",
  "fornecedores",
];

/** Enxerga a página — por permissão explícita OU pela concessão somente-leitura do cargo PROMOTOR. */
export function canViewPage(
  member: MemberWithTradeRole | null | undefined,
  key: PagePermissionKey,
): boolean {
  if (memberHasPermission(member, key)) return true;
  return (
    member?.tradeRole === "PROMOTOR" && PROMOTOR_READ_ONLY_PAGES.includes(key)
  );
}

/**
 * A visão vem só da concessão do cargo PROMOTOR (não da permissão explícita)
 * — quem chama usa isto para esconder criar/editar/excluir na tela.
 */
export function isReadOnlyViewer(
  member: MemberWithTradeRole | null | undefined,
  key: PagePermissionKey,
): boolean {
  return !memberHasPermission(member, key) && canViewPage(member, key);
}

// Versão genérica pra permissões de ação (chave livre, ex.: "books-aprovar").
export function memberCan(
  member: MemberLike | null | undefined,
  key: string,
): boolean {
  if (!member) return false;
  if (hasFullAccess(member.role)) return true;
  return (member.permissions ?? []).includes(key);
}

interface CalendarManagerLike extends MemberLike {
  tradeRole?: string | null;
}

// Cargos de LIDERANÇA de campo — de propósito sem PROMOTOR nem VENDEDOR aqui:
// os dois são cargos de campo, não de liderança, e `isFieldLeadership` decide
// se libera gestão de calendário e visão do trajeto de todo mundo. Com
// VENDEDOR na lista, um vendedor via a localização da equipe inteira; quem
// precisar disso recebe `mapa-ver-todos`/`trade-calendario` explicitamente
// (`scripts/vendedores-sem-lideranca.ts` lista quem perdeu o acesso).
const FIELD_LEADERSHIP_TRADE_ROLES = new Set<string>([
  "COORDENADOR_TRADE",
  "SUPERVISOR",
]);

/**
 * Pode criar/editar eventos do calendário.
 *
 * Três portas: owner/admin, quem tem cargo no Trade (coordenação/supervisão) e
 * quem recebeu a permissão da página. Promotor sem nenhuma delas só lê e cria
 * as próprias anotações.
 *
 * Vive aqui, e não no `org-access.ts`, porque componentes "use client"
 * precisam da mesma resposta para mostrar ou não o botão "Novo evento" — e
 * aquele arquivo é `server-only`.
 */
function isFieldLeadership(
  member: CalendarManagerLike | null | undefined,
): boolean {
  if (!member) return false;
  if (hasFullAccess(member.role)) return true;
  return Boolean(
    member.tradeRole && FIELD_LEADERSHIP_TRADE_ROLES.has(member.tradeRole),
  );
}

export function canManageCalendar(
  member: CalendarManagerLike | null | undefined,
): boolean {
  return isFieldLeadership(member) || memberCan(member, "trade-calendario");
}

/**
 * Vê o trajeto dos OUTROS no Mapa de Campo. Quem não passa aqui abre a página
 * normalmente, mas enxerga só o próprio dia.
 *
 * Separado da chave da página de propósito: juntar as duas entregaria a um
 * promotor o histórico de localização da equipe inteira só por ele ter o item
 * no menu.
 */
export function canSeeAllTrails(
  member: CalendarManagerLike | null | undefined,
): boolean {
  return isFieldLeadership(member) || memberCan(member, "mapa-ver-todos");
}

// ── Visibilidade de módulos ─────────────────────────────────────────────────
// Camada SEPARADA das permissões: permissão é segurança ("pode acessar"),
// visibilidade é organização da tela ("quero ver"). Esconder um módulo nunca
// bloqueia a rota — quem tiver permissão e a URL continua entrando.

// Dashboard e Configurações não são ocultáveis: sem elas o usuário perderia o
// caminho de volta pra própria tela que religa os módulos.
export const ALWAYS_VISIBLE_MODULE_KEYS = [
  "dashboard",
  "configuracoes",
] as const;

const ALWAYS_VISIBLE_KEYS = new Set<string>(ALWAYS_VISIBLE_MODULE_KEYS);

export const HIDEABLE_MODULES = PAGE_PERMISSIONS.filter(
  (page) => !ALWAYS_VISIBLE_KEYS.has(page.key),
);

export function isModuleHideable(key: string): boolean {
  return !ALWAYS_VISIBLE_KEYS.has(key);
}

interface ModuleVisibilityInput {
  orgDisabledModules?: string[] | null;
  userHiddenModules?: string[] | null;
}

// Um módulo aparece no menu quando as três camadas concordam: tem permissão,
// a empresa usa o módulo, e o usuário não escondeu.
export function isModuleVisible(
  key: string,
  { orgDisabledModules, userHiddenModules }: ModuleVisibilityInput,
): boolean {
  if (!isModuleHideable(key)) return true;
  if ((orgDisabledModules ?? []).includes(key)) return false;
  return !(userHiddenModules ?? []).includes(key);
}

// Resolve a primeira página acessível por uma lista de permissões (para usar
// como fallback de redirect quando o usuário cai numa rota proibida).
export function firstAllowedHref(
  member: MemberLike | null | undefined,
): string | null {
  if (!member) return null;
  if (hasFullAccess(member.role)) return "/dashboard";
  for (const page of PAGE_PERMISSIONS) {
    if ((member.permissions ?? []).includes(page.key)) return page.href;
  }
  return null;
}
