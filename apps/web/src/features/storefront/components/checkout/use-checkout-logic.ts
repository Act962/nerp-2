import { useState, useMemo, useEffect } from "react";
import { quantidadeComUnidade } from "@/features/storefront/lib/unidade";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useMutation } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";
import {
  useUserHasHydrated,
  useUserStore,
} from "../../../../context/catalog/use-cart-session";
import { useCatalogSettings } from "@/features/storefront/hooks/use-catalog-settings";
import {
  deliveryMethodsConfig,
  paymentMethodsConfig,
} from "../../types/payments";
import { useCart } from "@/hooks/use-cart";
import { useQueryProductsOfCart } from "@/features/products/hooks/use-products";
import { useCatalogBase } from "@/features/storefront/lib/catalog-base";
import { isSignedOutError } from "@/features/storefront/hooks/use-catalog-customer";
import { useOrbitaCheckout } from "@/features/storefront/hooks/use-orbita-checkout";
import { normalizePhone } from "@/utils/format-phone";

export function useCheckoutLogic(subdomain: string) {
  const router = useRouter();
  const [deliveryMethod, setDeliveryMethod] = useState<string>("");
  const [paymentMethod, setPaymentMethod] = useState<string>("");
  const [address, setAddress] = useState("");
  const [observations, setObservations] = useState("");
  // Guest info — usado só no modo APPROVAL quando o cliente não está logado.
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const { products, clearOrganizationCart } = useCart(subdomain);
  const catalogBase = useCatalogBase();
  const { user, signOut } = useUserStore();
  // Sessão do cliente vencida: o aparelho esquece a conta e a tela volta a pedir o login (ou o nome do convidado).
  const onCheckoutError = (error: Error) => {
    if (isSignedOutError(error)) signOut();
    toast.error(error.message);
  };
  const { data: catalogSettings } = useCatalogSettings({ subdomain });
  const userHasHydrated = useUserHasHydrated();

  const { data: productsOfCart } = useQueryProductsOfCart({
    subdomain,
    productIds: products.map((product) => product.productId),
  });

  const findAndConvertQuantity = (productId: string) => {
    const product = products.find((product) => product.productId === productId);
    return Number(product?.quantity || 0);
  };

  const cartItems = productsOfCart?.map((item) => ({
    id: item.id,
    name: item.name,
    salePrice: item.salePrice,
    unit: item.unit,
    quantity: findAndConvertQuantity(item.id),
  }));

  const purchase = useMutation(
    orpc.checkout.purchaseAssas.mutationOptions({
      onSuccess: (data) => {
        window.location.href = data.url;
      },
      onError: onCheckoutError,
    }),
  );

  const kitchenPurchase = useMutation(
    orpc.checkout.kitchenCheckout.mutationOptions({
      onSuccess: (data) => {
        clearOrganizationCart();
        router.push(
          `${catalogBase}/checkout/sucesso?pedido=${data.saleNumber}&venda=${data.saleId}`,
        );
      },
      onError: onCheckoutError,
    }),
  );

  // Modo APPROVAL — pedido vai pra fila de aprovação no PDV. Após criar, a
  // tela de sucesso mostra o número do pedido pra o cliente apresentar no
  // caixa (`?pedido=42`).
  const approvalPurchase = useMutation(
    orpc.checkout.approvalCheckout.mutationOptions({
      onSuccess: (data) => {
        clearOrganizationCart();
        router.push(
          `${catalogBase}/checkout/sucesso?pedido=${data.saleNumber}&venda=${data.saleId}`,
        );
      },
      onError: onCheckoutError,
    }),
  );

  // Modo ORBITA — o pedido vai ao Órbita, que negocia e cobra. A tela de
  // sucesso acompanha a resposta dele pelo id da venda (`?venda=`).
  const orbitaPurchase = useOrbitaCheckout();

  const availablePaymentMethods = useMemo(() => {
    return catalogSettings?.paymentMethodSettings.filter(
      (method) => method in paymentMethodsConfig,
    );
  }, [catalogSettings?.paymentMethodSettings]);

  const availableDeliveryMethods = useMemo(() => {
    return catalogSettings?.deliveryMethods.filter(
      (method) => method in deliveryMethodsConfig,
    );
  }, [catalogSettings?.deliveryMethods]);

  const subtotal = productsOfCart?.reduce(
    (sum: number, item) =>
      sum +
      item.salePrice *
        Number(
          products.find((product) => product.productId === item.id)?.quantity,
        ),
    0,
  );

  const totalWeight = products.reduce(
    (sum: number, item) => sum + 2 * Number(item.quantity),
    0,
  );

  const calculateFreight = () => {
    const {
      freightOptions,
      freightChargeType,
      freightFixedValue,
      freightValuePerKg,
      freeShippingEnabled,
      freeShippingMinValue,
    } = catalogSettings || {};

    if (freeShippingEnabled && subtotal >= Number(freeShippingMinValue)) {
      return 0;
    }

    if (freightOptions === "FREE_SHIPPING") {
      return 0;
    }

    if (
      freightOptions === "NO_SHIPPING" ||
      freightOptions === "NEGOTIATE_WHATSAPP"
    ) {
      return 0;
    }

    if (freightChargeType === "FIXED") {
      return Number(freightFixedValue);
    } else if (freightChargeType === "PER_KG") {
      return Number(freightValuePerKg) * totalWeight;
    }

    return 0;
  };

  const freightValue = calculateFreight();
  const total = subtotal + freightValue;

  const isFreeShippingApplied =
    catalogSettings?.freeShippingEnabled &&
    subtotal >= Number(catalogSettings?.freeShippingMinValue) &&
    freightValue === 0;

  useEffect(() => {
    if (
      availablePaymentMethods &&
      availablePaymentMethods.length > 0 &&
      !paymentMethod
    ) {
      setPaymentMethod(availablePaymentMethods[0]);
    }
  }, [availablePaymentMethods, paymentMethod]);

  useEffect(() => {
    if (
      availableDeliveryMethods &&
      availableDeliveryMethods.length > 0 &&
      !deliveryMethod
    ) {
      setDeliveryMethod(availableDeliveryMethods[0]);
    }
  }, [availableDeliveryMethods, deliveryMethod]);

  const getPaymentMethodLabel = (method: string): string => {
    return (
      paymentMethodsConfig[method as keyof typeof paymentMethodsConfig]
        ?.label || method
    );
  };

  const getDeliveryMethodLabel = (method: string): string => {
    return (
      deliveryMethodsConfig[method as keyof typeof deliveryMethodsConfig]
        ?.label || method
    );
  };

  const isKitchenMode = catalogSettings?.operationMode === "KITCHEN";
  const isApprovalMode = catalogSettings?.operationMode === "APPROVAL";
  const isOrbitaMode = catalogSettings?.operationMode === "ORBITA";

  // Catálogo sem preço fora dos modos com pedido no sistema: o "Pedir orçamento" abre o WhatsApp
  // da loja com a lista pronta, sem valores. Pagamento e entrega ficam opcionais.
  const storeWhatsappDigits = normalizePhone(
    catalogSettings?.whatsappNumber ?? "",
  );
  const isQuoteByWhatsapp =
    catalogSettings?.showPrices === false &&
    !isOrbitaMode &&
    !isApprovalMode &&
    !isKitchenMode &&
    storeWhatsappDigits.length >= 10;

  const sendQuoteByWhatsapp = () => {
    if (!cartItems?.length) {
      toast.error("Seu orçamento está vazio");
      return;
    }
    if (deliveryMethod === "DELIVERY_HOME" && !address.trim()) {
      toast.error("Por favor, informe o endereço de entrega");
      return;
    }
    const lines = ["Olá! Gostaria de um orçamento destes itens:", ""];
    cartItems.forEach((item, index) => {
      lines.push(
        `${index + 1}. ${item.name} — ${quantidadeComUnidade(item.quantity, item.unit)}`,
      );
    });
    const details = [
      deliveryMethod
        ? `*Entrega:* ${getDeliveryMethodLabel(deliveryMethod)}`
        : null,
      deliveryMethod === "DELIVERY_HOME"
        ? `*Endereço:* ${address.trim()}`
        : null,
      paymentMethod
        ? `*Pagamento:* ${getPaymentMethodLabel(paymentMethod)}`
        : null,
      observations.trim() ? `*Observação:* ${observations.trim()}` : null,
    ].filter((line): line is string => line !== null);
    if (details.length > 0) lines.push("", ...details);
    // Número salvo sem o 55 (só DDD + número) ganha o código do país; com 55 vai como está.
    const phone =
      storeWhatsappDigits.length <= 11
        ? `55${storeWhatsappDigits}`
        : storeWhatsappDigits;
    window.open(
      `https://wa.me/${phone}?text=${encodeURIComponent(lines.join("\n"))}`,
      "_blank",
    );
    toast.success("Abrindo o WhatsApp da loja…");
    clearOrganizationCart();
    router.push(`${catalogBase}/`);
  };

  const checkoutWithOrbita = (
    cartProducts: Array<{ id: string; quantity: number }>,
  ) => {
    // Só DDD + número: o 55 e o 9º dígito o Órbita resolve ao achar o cliente no WhatsApp.
    const phone = guestPhone.replace(/\D/g, "");
    if (phone.length < 10 || phone.length > 11) {
      toast.error("Informe seu WhatsApp com DDD, ex.: (86) 99999-0000");
      return;
    }
    const name = guestName.trim();
    if (!user?.id && !name) {
      toast.error("Informe seu nome pra a loja te identificar");
      return;
    }

    const trimmedAddress = address.trim();
    orbitaPurchase.mutate(
      {
        domain: subdomain,
        products: cartProducts,
        ...(user?.id ? { customerId: user.id } : { guest: { name, phone } }),
        phone,
        delivery: {
          method: deliveryMethod
            ? getDeliveryMethodLabel(deliveryMethod)
            : null,
          address:
            deliveryMethod === "DELIVERY_HOME" && trimmedAddress
              ? trimmedAddress
              : null,
        },
        notes: observations.trim() || undefined,
      },
      {
        onError: (error) => {
          if (isSignedOutError(error)) signOut();
        },
        onSuccess: (data) => {
          clearOrganizationCart();
          router.push(
            `${catalogBase}/checkout/sucesso?pedido=${data.saleNumber}&venda=${data.saleId}`,
          );
        },
      },
    );
  };

  const onCheckout = () => {
    if (isQuoteByWhatsapp) {
      sendQuoteByWhatsapp();
      return;
    }
    const products = productsOfCart?.map((item) => ({
      id: item.id.toString(),
      quantity: findAndConvertQuantity(item.id),
    }));

    if (isOrbitaMode) {
      if (!products?.length) return;
      checkoutWithOrbita(products);
      return;
    }

    if (isApprovalMode) {
      // Logado → passa customerId; senão exige nome (guest.name é required).
      if (user?.id) {
        approvalPurchase.mutate({
          domain: subdomain,
          products,
          customerId: user.id,
          notes: observations.trim() || undefined,
        });
      } else {
        const name = guestName.trim();
        if (!name) {
          toast.error("Informe seu nome pra a loja te identificar");
          return;
        }
        approvalPurchase.mutate({
          domain: subdomain,
          products,
          guest: {
            name,
            phone: guestPhone.trim() || undefined,
          },
          notes: observations.trim() || undefined,
        });
      }
      return;
    }

    if (isKitchenMode) {
      kitchenPurchase.mutate({
        domain: subdomain,
        products,
        notes: observations.trim() || undefined,
      });
      return;
    }

    purchase.mutate({
      domain: subdomain,
      products,
    });
  };

  return {
    deliveryMethod,
    setDeliveryMethod,
    paymentMethod,
    setPaymentMethod,
    address,
    setAddress,
    observations,
    setObservations,
    availablePaymentMethods,
    availableDeliveryMethods,
    cartItems,
    subtotal,
    freightValue,
    total,
    isFreeShippingApplied,
    catalogSettings,
    isQuoteByWhatsapp,
    onCheckout,
    purchase,
    isKitchenMode,
    isApprovalMode,
    isOrbitaMode,
    guestName,
    setGuestName,
    guestPhone,
    setGuestPhone,
    isCheckoutPending:
      purchase.isPending ||
      kitchenPurchase.isPending ||
      approvalPurchase.isPending ||
      orbitaPurchase.isPending,
    router,
    userHasHydrated,
    user,
  };
}
