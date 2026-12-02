import prisma from "@/lib/db";
import { Header } from "../../../features/storefront/components/header";
import { notFound } from "next/navigation";
import { Footer } from "../../../features/storefront/components/footer";
import type { Metadata, Viewport } from "next";
import type { CSSProperties } from "react";
// `constructUrl` e não `useConstructUrl`: as duas são a MESMA função (o "hook"
// só a repassa), mas aqui estamos em `generateMetadata`, que não é componente.
// Chamar algo com nome de hook fora de um componente — e ainda dentro de um
// ternário — é erro de lint, e é erro de leitura também.
import { constructUrl } from "@/hooks/use-construct-url";
import { headers } from "next/headers";
import { CatalogBaseProvider } from "@/features/storefront/lib/catalog-base";
import {
  descricaoCurta,
  ROBOTS_VITRINE,
  storeCanonical,
} from "@/features/storefront/lib/seo";
import {
  TEMA_PADRAO_CATALOGO,
  isHexValido,
  tintaSobre,
} from "@/features/storefront/lib/cores";
import { AstroDaLoja } from "@/features/storefront/components/astro-da-loja";
import { VitrineClara } from "@/features/storefront/components/vitrine-clara";
import { InstalarApp } from "@/features/storefront/components/instalar-app";
import { ofertasDaVitrine } from "@/features/storefront/server/ofertas";

interface StoreFrontLayoutProps {
  children: React.ReactNode;
  params: Promise<{ subdomain: string }>;
}

async function getOrganization(subdomain: string) {
  const org = await prisma.organization.findUnique({
    where: { subdomain, verifiedAt: { not: null } },
    include: {
      catalogSettings: true,
    },
  });

  return org;
}

/**
 * O metadata da vitrine.
 *
 * A raiz do app é `noindex` (ver `src/app/layout.tsx`) porque quase tudo aqui
 * é tela de sistema. A loja é a exceção: é comércio, é público e o cliente
 * quer ser achado. Por isso é aqui que a indexação é ligada de volta — e por
 * isso o `robots` aparece explicitamente, em vez de ficar subentendido.
 *
 * As telas de app do subtree (carrinho, checkout, conta, login) desligam de
 * novo, cada uma no próprio arquivo: o `robots` do segmento mais profundo
 * ganha do de cima.
 */
export async function generateMetadata({
  params,
}: StoreFrontLayoutProps): Promise<Metadata> {
  const { subdomain } = await params;

  const org = await getOrganization(subdomain);

  if (!org) {
    // Loja inexistente é 404 no `SubdomainLayout` logo abaixo. Metadata de
    // uma página que não existe não deve ser indexável — sem isto o endereço
    // errado entra no índice com um título bonito.
    return {
      title: "Organização não encontrada",
      robots: { index: false, follow: false },
    };
  }

  const { catalogSettings } = org;

  const titulo = catalogSettings?.metaTitle || org.name;
  const descricao = descricaoCurta(
    catalogSettings?.metaDescription ||
      `Catálogo e loja on-line de ${org.name}.`,
  );
  const canonical = storeCanonical(subdomain, "/");
  const logo = constructUrl(catalogSettings?.logo ?? "");
  // Mesmo prefixo dos links da vitrine: `/catalogo/<slug>` no modo caminho, vazio no subdomínio.
  const catalogBase = (await headers()).get("x-catalog-base") ?? "";

  return {
    title: titulo,
    description: descricao,
    robots: ROBOTS_VITRINE,
    // O mesmo catálogo responde em `loja.dominio.com` e em
    // `dominio.com/catalogo/<slug>`; sem canonical isso é conteúdo duplicado.
    // Ver `features/storefront/lib/seo.ts`.
    ...(canonical ? { alternates: { canonical } } : {}),
    openGraph: {
      type: "website",
      siteName: org.name,
      locale: "pt_BR",
      title: titulo,
      description: descricao,
      ...(canonical ? { url: canonical } : {}),
      ...(logo ? { images: [{ url: logo, alt: org.name }] } : {}),
    },
    twitter: {
      // `summary` e não `summary_large_image`: a logo da loja é quadrada e
      // pequena; num cartão largo ela apareceria esticada ou cortada.
      card: "summary",
      title: titulo,
      description: descricao,
      ...(logo ? { images: [logo] } : {}),
    },
    icons: logo ? [{ url: logo, type: "image/png" }] : [],
    // Instalável como app: abre em tela cheia, sem a barra do navegador.
    manifest: `${catalogBase}/app-manifest`,
    appleWebApp: { capable: true, title: titulo, statusBarStyle: "default" },
  };
}

/** Cor da barra do sistema no celular = cor da loja (no app instalado e no navegador). */
export async function generateViewport({
  params,
}: StoreFrontLayoutProps): Promise<Viewport> {
  const { subdomain } = await params;
  const org = await getOrganization(subdomain);
  const theme = org?.catalogSettings?.theme;
  return { themeColor: isHexValido(theme) ? theme : TEMA_PADRAO_CATALOGO };
}

export default async function SubdomainLayout({
  children,
  params,
}: StoreFrontLayoutProps) {
  const { subdomain } = await params;

  const org = await getOrganization(subdomain);

  if (!org) {
    notFound();
  }

  if (!org.catalogSettings) {
    notFound();
  }

  const settings = org.catalogSettings;
  const ofertas = settings.showOffersButton
    ? await ofertasDaVitrine(org.id, settings.offerCatalogIds)
    : [];

  // Modo caminho (/catalogo/{slug}/...) coloca "/catalogo/{slug}" no header
  // via middleware; modo subdomínio deixa vazio (hostname resolve o tenant).
  const hdrs = await headers();
  const catalogBase = hdrs.get("x-catalog-base") ?? "";

  /*
    A cor de fundo escolhida na Personalização.

    Além do `background-color`, ela redefine `--background` e `--foreground`
    para a subárvore: a vitrine inteira é desenhada com os tokens do tema, e
    pintar só o `div` deixaria texto preto sobre um fundo escuro. Sem cor
    cadastrada nada disso existe e vale o neutro de sempre.
  */
  const fundo = isHexValido(settings.backgroundColor)
    ? settings.backgroundColor
    : null;
  // A cor do tema vira a `--primary` da loja: todo botão padrão do carrinho,
  // do checkout e da conta passa a falar a cor da marca, sem estilo à mão.
  const tema = isHexValido(settings.theme)
    ? settings.theme
    : TEMA_PADRAO_CATALOGO;
  const estiloDaLoja = {
    ["--primary" as string]: tema,
    ["--primary-foreground" as string]: tintaSobre(tema),
    ["--ring" as string]: tema,
    ...(fundo && {
      backgroundColor: fundo,
      ["--background" as string]: fundo,
      ["--foreground" as string]: tintaSobre(fundo),
      color: tintaSobre(fundo),
    }),
  } as CSSProperties;

  return (
    <CatalogBaseProvider base={catalogBase}>
      <VitrineClara />
      <script
        // biome-ignore lint/security/noDangerouslySetInnerHtml: literal fixo, sem dado do usuário.
        dangerouslySetInnerHTML={{
          __html: 'document.documentElement.classList.add("vitrine-clara")',
        }}
      />
      <div
        className={`vitrine-loja min-h-screen flex flex-col${fundo ? "" : " bg-accent-foreground/5"}`}
        style={estiloDaLoja}
      >
        <Header
          settings={{
            subdomain,
            metaTitle: settings.metaTitle,
            theme: settings.theme,
            headerColor: settings.headerColor,
            organizationId: org.id,
            bannerImage: settings.logo,
            allowOrders: settings.allowOrders,
            showPrices: settings.showPrices,
            ofertas,
            showCategoryNav: settings.showCategoryNav,
            hasStore3d: Boolean(settings.store3dStoreId),
          }}
        />
        {/* O `pb` no celular abre espaço para a barra inferior fixa. */}
        <main className="flex-1 pb-24 sm:pb-0">{children}</main>
        <InstalarApp
          subdomain={subdomain}
          loja={settings.metaTitle || org.name}
          logo={settings.logo ? constructUrl(settings.logo) : null}
        />
        {settings.astroEnabled && (
          <AstroDaLoja
            subdomain={subdomain}
            loja={settings.metaTitle || org.name}
            whatsapp={settings.showWhatsapp ? settings.whatsappNumber : null}
          />
        )}
        <Footer
          settings={{
            theme: settings.theme,
            address: settings.address,
            cep: settings.cep,
            paymentMethodSettings: settings.paymentMethodSettings,
            deliveryMethods: settings.deliveryMethods,
            whatsappNumber: settings.whatsappNumber,
            showWhatsapp: settings.showWhatsapp,
            contactEmail: settings.contactEmail,
            district: settings.district,
            number: settings.number,
            instagram: settings.instagram,
            facebook: settings.facebook,
            twitter: settings.twitter,
            tiktok: settings.tiktok,
            youtube: settings.youtube,
            kwai: settings.kwai,
            deliverySpecialInfo: settings.deliverySpecialInfo,
          }}
        />
      </div>
    </CatalogBaseProvider>
  );
}
