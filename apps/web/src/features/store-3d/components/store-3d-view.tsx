"use client";

// Tela da Loja 3D do catálogo (specs/loja-3d.md): a loja em tela cheia, feita para o celular. Joystick, minimapa,
// carrinho, câmera, personalizar o avatar, passo a passo da primeira vez e o popover do produto.
import "@/features/station/components/station-game.css";
import { ArrowLeft, Bell, Pencil, Search, ShoppingCart } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useCatalogHref } from "@/features/storefront/lib/catalog-base";
import { useCart } from "@/hooks/use-cart";
import type { LojaV1 } from "../domain/loja-v1";
import { StoreEngine, WebGLUnavailableError } from "../engine/store-engine";
import { useStore3d } from "../hooks/use-store-3d";
import {
  hasSeenOnboarding,
  markOnboardingSeen,
  readVisitorLook,
} from "../lib/store-preferences";
import { CartReceipt } from "./cart-receipt";
import { CheckoutTerminal } from "./checkout-terminal";
import { NeonJoystick } from "./neon-joystick";
import { ProductSheet } from "./product-sheet";
import { StoreMinimap } from "./store-minimap";
import { StoreOnboarding } from "./store-onboarding";
import { StoreSearchBar } from "./store-search-bar";
import { StaffAlerts, staffAlertsOf } from "./staff-alerts";
import { StaffProductSheet } from "./staff-product-sheet";
import { useStaffStore3d } from "../hooks/use-store-3d-staff";

const UNAVAILABLE_MESSAGES = {
  catalogo: "Catálogo não encontrado.",
  desligada: "A Loja 3D desta loja ainda não está aberta.",
  "sem-mapa": "A Loja 3D ainda não tem a planta da loja.",
} as const;

function FullScreenMessage({
  text,
  backHref,
}: {
  text: string;
  backHref: string;
}) {
  const backLabel = backHref.startsWith("/lojas/")
    ? "Voltar à loja"
    : "Voltar ao catálogo";
  return (
    <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-4 bg-slate-900 p-6 text-center text-white">
      <p>{text}</p>
      <a
        href={backHref}
        className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-slate-900"
      >
        {backLabel}
      </a>
    </div>
  );
}

export function Store3dView({ subdomain }: { subdomain: string }) {
  const query = useStore3d(subdomain);
  const backHref = useCatalogHref("/");
  if (query.isLoading)
    return <FullScreenMessage text="Abrindo a loja…" backHref={backHref} />;
  if (query.isError || !query.data)
    return (
      <FullScreenMessage
        text="Não foi possível abrir a loja agora."
        backHref={backHref}
      />
    );
  if (query.data.status === "indisponivel")
    return (
      <FullScreenMessage
        text={UNAVAILABLE_MESSAGES[query.data.reason]}
        backHref={backHref}
      />
    );
  return (
    <StoreScene
      subdomain={subdomain}
      loja={query.data.loja}
      backHref={backHref}
      staffStoreId={null}
    />
  );
}

/** Loja 3D da equipe (specs/loja-3d-equipe.md): mesma loja, com ruptura, alertas e o painel do produto da equipe. */
export function Store3dStaffView({ storeId }: { storeId: string }) {
  const query = useStaffStore3d(storeId);
  const backHref = `/lojas/${storeId}`;
  if (query.isLoading)
    return <FullScreenMessage text="Abrindo a loja…" backHref={backHref} />;
  if (query.isError || !query.data)
    return (
      <FullScreenMessage
        text="Não foi possível abrir a loja agora."
        backHref={backHref}
      />
    );
  if (query.data.status === "indisponivel")
    return (
      <FullScreenMessage
        text={UNAVAILABLE_MESSAGES[query.data.reason]}
        backHref={backHref}
      />
    );
  return (
    <StoreScene
      subdomain={`equipe-${storeId}`}
      loja={query.data.loja}
      backHref={backHref}
      staffStoreId={storeId}
    />
  );
}

function StoreScene({
  subdomain,
  loja,
  backHref,
  staffStoreId,
}: {
  subdomain: string;
  loja: LojaV1;
  backHref: string;
  /** Com loja: visão da equipe (sem carrinho; produto abre o painel da equipe). */
  staffStoreId: string | null;
}) {
  const isStaff = staffStoreId !== null;
  const [isAlertsOpen, setIsAlertsOpen] = useState(false);
  const alerts = isStaff ? staffAlertsOf(loja) : [];
  const router = useRouter();
  const cartHref = useCatalogHref("/cart");
  const hostRef = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<StoreEngine | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [productId, setProductId] = useState<string | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  /** Produto achado na busca: abre quando o avatar chega na prateleira dele. */
  const pendingProductRef = useRef<string | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const cart = useCart(subdomain);
  /** Sendo atendido no caixa: `done` quando o operador terminou de passar os produtos. */
  const [checkout, setCheckout] = useState<{
    done: boolean;
    screen: HTMLCanvasElement | null;
  } | null>(null);
  /** O cliente fechou a maquininha no X; ela volta na próxima vez que ele chegar a um caixa. */
  const [isTerminalClosed, setIsTerminalClosed] = useState(false);

  useEffect(() => {
    const initialLook = readVisitorLook(subdomain);
    setShowOnboarding(!hasSeenOnboarding(subdomain));
    let created: StoreEngine | null = null;
    try {
      created = new StoreEngine(
        hostRef.current!,
        loja,
        initialLook,
        (event) => {
          if (event.type === "ready") setIsReady(true);
          else if (event.type === "error") setError(event.message);
          else if (event.type === "productPick") setProductId(event.productId);
          else if (event.type === "checkout") {
            if (!event.active) setIsTerminalClosed(false);
            setCheckout(
              event.active ? { done: event.done, screen: event.screen } : null,
            );
          } else if (event.type === "arrived" && pendingProductRef.current) {
            setProductId(pendingProductRef.current);
            pendingProductRef.current = null;
          }
        },
      );
      setEngine(created);
    } catch (caught) {
      setError(
        caught instanceof WebGLUnavailableError
          ? "Este aparelho não consegue mostrar a loja em 3D."
          : "Não foi possível abrir a loja.",
      );
    }
    return () => {
      created?.dispose();
      setEngine(null);
    };
  }, [loja, subdomain]);

  // Cliente e equipe: sempre pelos olhos, com o carrinho na frente (sem avatar).
  useEffect(() => {
    engine?.setViewMode("avatar");
  }, [engine]);

  // Os produtos do carrinho aparecem dentro do carrinho que o avatar empurra.
  useEffect(() => {
    engine?.setCartPile(cart.products.map((item) => item.productId));
  }, [engine, cart.products]);

  // A tela do PDV dos caixas mostra o carrinho de quem está na loja (o mesmo do cupom).
  useEffect(() => {
    engine?.setCheckoutCart(
      cart.products.flatMap((item) => {
        const product = loja.products[item.productId];
        if (!product) return [];
        const quantity = Number(item.quantity) || 1;
        return [
          {
            name: product.name,
            quantity,
            total: (product.price ?? 0) * quantity,
          },
        ];
      }),
    );
  }, [engine, cart.products, loja]);

  const product = productId ? loja.products[productId] : null;
  const goToPayment = () => router.push(cartHref);
  const cartQuantityOf = (productId: string) =>
    Number(
      cart.products.find((item) => item.productId === productId)?.quantity,
    ) || 0;
  /** Deixa o carrinho do catálogo com `quantity` unidades do produto (0 tira). */
  const setCartQuantity = (productId: string, quantity: number) => {
    const current = cartQuantityOf(productId);
    if (quantity <= 0) {
      if (current) cart.removeProduct(productId);
      return;
    }
    if (current) cart.updateQuantity(productId, subdomain, String(quantity));
    else cart.toggleProduct(productId, String(quantity));
  };
  // "Finalizar compra": vai direto para o caixa e é atendido; sem caixa aberto, segue para o pagamento como antes.
  const goToCheckout = () => {
    setProductId(null);
    setIsCartOpen(false);
    if (!engine?.goToCheckout()) goToPayment();
  };
  const cartTotal = cart.products.reduce((sum, item) => {
    const price = loja.products[item.productId]?.price ?? 0;
    return sum + price * (Number(item.quantity) || 1);
  }, 0);

  if (error) return <FullScreenMessage text={error} backHref={backHref} />;

  return (
    <div className="fixed inset-0 z-[60] overflow-hidden bg-slate-200 text-white">
      <div ref={hostRef} className="absolute inset-0" />
      {!isReady && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-900/80 text-sm">
          Entrando na loja…
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
        <a
          href={backHref}
          className="pointer-events-auto flex items-center gap-2 rounded-full bg-slate-900/80 py-2 pr-4 pl-2 text-sm font-semibold shadow-lg"
        >
          <ArrowLeft className="size-5" />
          <span className="flex max-w-[45vw] flex-col leading-tight">
            <span className="truncate">{loja.catalog.name}</span>
            <span className="truncate text-[11px] font-normal text-white/70">
              {loja.store.name}
            </span>
          </span>
        </a>
        <div className="pointer-events-auto flex items-start gap-2">
          {staffStoreId && (
            <a
              href={`/loja-3d/${staffStoreId}/montar`}
              aria-label="Editar loja"
              title="Abrir o editor da loja"
              className="flex items-center gap-1.5 rounded-full bg-slate-900/80 px-3 py-2 text-sm font-semibold shadow-lg"
            >
              <Pencil className="size-4" />
              <span className="hidden sm:inline">Editar loja</span>
            </a>
          )}
          <StoreMinimap loja={loja} engine={isReady ? engine : null} />
        </div>
      </div>

      <div className="pointer-events-auto absolute bottom-4 left-3">
        <NeonJoystick onMove={(x, y) => engine?.setMoveInput(x, y)} />
      </div>

      <div className="absolute right-3 bottom-6 flex flex-col items-end gap-3">
        <button
          type="button"
          aria-label="Buscar produto"
          onClick={() => setIsSearchOpen(true)}
          disabled={!isReady}
          className="rounded-full bg-slate-900/80 p-3 shadow-lg disabled:opacity-60"
        >
          <Search className="size-5" />
        </button>
        {isStaff ? (
          <button
            type="button"
            aria-label="Alertas de reposição"
            onClick={() => setIsAlertsOpen(true)}
            className="relative rounded-full bg-amber-500 p-4 shadow-lg"
          >
            <Bell className="size-6" />
            {alerts.length > 0 && (
              <span className="absolute -top-1 -right-1 flex size-6 items-center justify-center rounded-full bg-white text-xs font-bold text-amber-700">
                {alerts.length}
              </span>
            )}
          </button>
        ) : (
          <button
            type="button"
            aria-label="Abrir o carrinho"
            onClick={() => setIsCartOpen(true)}
            className="relative rounded-full bg-emerald-600 p-4 shadow-lg"
          >
            <ShoppingCart className="size-6" />
            {cart.products.length > 0 && (
              <span className="absolute -top-1 -right-1 flex size-6 items-center justify-center rounded-full bg-white text-xs font-bold text-emerald-700">
                {cart.products.length}
              </span>
            )}
          </button>
        )}
      </div>

      {product && isStaff && (
        <StaffProductSheet
          storeId={staffStoreId}
          product={product}
          onClose={() => setProductId(null)}
        />
      )}
      {isAlertsOpen && (
        <StaffAlerts
          alerts={alerts}
          onPick={(picked) => {
            setIsAlertsOpen(false);
            setProductId(null);
            if (engine?.goToProduct(picked.id))
              pendingProductRef.current = picked.id;
            else setProductId(picked.id);
          }}
          onClose={() => setIsAlertsOpen(false)}
        />
      )}
      {product && !isStaff && (
        <ProductSheet
          key={product.id}
          product={product}
          cartQuantity={cartQuantityOf(product.id)}
          onSetQuantity={(quantity) => {
            // A janela fecha; se aumentou, o produto pula da prateleira para dentro do carrinho.
            const before = cartQuantityOf(product.id);
            setCartQuantity(product.id, quantity);
            setProductId(null);
            if (quantity > before) engine?.throwToCart(product.id);
          }}
          onCheckout={() => {
            if (!cart.isProductInCart(product.id))
              cart.toggleProduct(product.id, "1");
            goToCheckout();
          }}
          onClose={() => setProductId(null)}
        />
      )}
      {isSearchOpen && (
        <StoreSearchBar
          loja={loja}
          cartCount={isStaff ? alerts.length : cart.products.length}
          onPick={(picked) => {
            setIsSearchOpen(false);
            setProductId(null);
            if (engine?.goToProduct(picked.id))
              pendingProductRef.current = picked.id;
            else setProductId(picked.id);
          }}
          onOpenCart={() => {
            setIsSearchOpen(false);
            if (isStaff) setIsAlertsOpen(true);
            else setIsCartOpen(true);
          }}
          onClose={() => setIsSearchOpen(false)}
        />
      )}
      {checkout && !isStaff && !isTerminalClosed && (
        <CheckoutTerminal
          subdomain={subdomain}
          onClose={() => setIsTerminalClosed(true)}
        />
      )}
      {checkout?.screen && isStaff && <PdvScreen canvas={checkout.screen} />}
      {checkout?.done && isStaff && cart.products.length > 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-6 z-30 flex justify-center px-4">
          <button
            type="button"
            onClick={goToPayment}
            className="pointer-events-auto rounded-full bg-emerald-600 px-6 py-3 text-base font-semibold text-white shadow-xl"
          >
            Pagar{" "}
            {cartTotal.toLocaleString("pt-BR", {
              style: "currency",
              currency: "BRL",
            })}
          </button>
        </div>
      )}
      {isCartOpen && (
        <CartReceipt
          loja={loja}
          items={cart.products}
          onSetQuantity={setCartQuantity}
          onCheckout={goToCheckout}
          onClose={() => setIsCartOpen(false)}
        />
      )}
      {showOnboarding && isReady && !isStaff && (
        <StoreOnboarding
          onDone={() => {
            markOnboardingSeen(subdomain);
            setShowOnboarding(false);
          }}
        />
      )}
    </div>
  );
}

/** Onde a tela do caixa aparece: à esquerda, por cima da cena, sem tapar o operador. */
const CHECKOUT_PANEL_CLASS =
  "absolute top-20 left-3 z-20 aspect-[4/3] w-[calc(100vw-24px)] overflow-hidden rounded-xl border-4 border-neutral-900 bg-neutral-900 shadow-2xl md:top-[12%] md:w-[min(56vw,calc(70vh*4/3))]";

/**
 * A tela do PDV em tamanho grande, à esquerda, enquanto o cliente é atendido: é o mesmo desenho do monitor do caixa
 * (o operador soma os itens e ela atualiza junto), só que legível.
 */
function PdvScreen({ canvas }: { canvas: HTMLCanvasElement }) {
  const frameRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    canvas.className = "block h-full w-full";
    frame.appendChild(canvas);
    return () => {
      if (canvas.parentElement === frame) frame.removeChild(canvas);
    };
  }, [canvas]);
  return (
    <div
      ref={frameRef}
      className={`pointer-events-none ${CHECKOUT_PANEL_CLASS}`}
    />
  );
}
