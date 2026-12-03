# STATION — visão do produto

> O mapa do STATION como negócio: o que é, quem paga, o que entra agora e o que fica adiado. Não é spec de código; serve para as próximas specs não se contradizerem.
> Criado em: 2026-11-22 · Atualizado em: 2026-11-22
> Status: 📋 Em revisão (aguarda aprovação do Weydson)

---

## 1. O que é

O STATION é **tecnologia para a loja vender, separar e entregar melhor**.

A equipe da própria loja executa. O STATION organiza, mede e orienta. Ele não emprega quem separa nem quem entrega.

- **NERP:** gestão da empresa (estoque, financeiro, fiscal, WMS).
- **STATION:** experiência de compra e atendimento ao consumidor.
- **Órbita:** relacionamento e inteligência (CRM, WhatsApp, Astro).

O nome continua STATION. JUNTOL e ORBIX foram descartados em 22/11/2026. Não há troca de marca nem de domínio.

## 2. Para quem

| Quem | O que ganha |
| --- | --- |
| Cliente | Compra online, acompanha o pedido e sabe quem preparou |
| Equipe da loja | Sabe o que separar, em que ordem e por onde andar |
| Logística | Sabe o que sai, para onde e com que cuidado |
| Gestor | Vê erros, faltas, tempo e custo do canal digital |

## 3. Os cinco problemas que resolve

1. O cliente precisa confiar em quem prepara a compra.
2. O funcionário precisa saber exatamente como separar.
3. A loja precisa controlar erros, faltas e substituições.
4. O gestor precisa conhecer custo e produtividade do canal digital.
5. O consumidor precisa de previsão de entrega.

## 4. Como ganha dinheiro

| Fonte | Cobrança |
| --- | --- |
| Diagnóstico e auditoria | Pagamento único |
| Implantação e treinamento | Pagamento único |
| Plataforma | Mensalidade por unidade |
| Módulos adicionais | Mensalidade adicional ou uso |
| Mídia da indústria na Loja 3D | Futuro |

**Planos (preços são hipótese, só o piloto confirma):**

| Plano | Preço de teste | O que libera | Situação no código |
| --- | --- | --- | --- |
| Essencial | R$ 497/mês | Fila de pedidos, acompanhamento da separação, ocorrências, indicadores básicos | A fazer: [`station-separacao-de-pedidos.md`](./station-separacao-de-pedidos.md) |
| Experience | R$ 997/mês | + acompanhamento do cliente, avaliação, substituições, rota dentro da loja, gestão de entrega | A fazer: mesma spec, etapas 2 e 3 |
| Enterprise | R$ 1.997/mês | + várias unidades, integrações, indicadores avançados, relatórios | Spec própria, depois do piloto |

Como o plano liga e desliga cada função ainda não está decidido. Fica para a spec de indicadores, depois do piloto, para não criar trava de plano antes de saber o que a loja usa.

## 5. O que já existe e é reaproveitado

- Compra online, checkout e página do pedido do cliente (catálogo).
- Tarefas de separação, conferência e carregamento do WMS (`WarehouseTask`).
- Ocorrências de avaria, vencido e devolução (`StockOccurrence`).
- Entrega própria com veículo e motorista (`DeliveryLoad`).
- "Onde está o produto?" no mapa da loja (`tradegram-public/locate-product.ts`).
- Mapa das lojas (TradeGram) e Loja 3D.
- Frete do catálogo: retirada, entrega, fixo ou por kg, grátis acima de X.

## 6. Ordem das entregas

Cada uma com spec própria.

1. **Separação de pedidos** — [`station-separacao-de-pedidos.md`](./station-separacao-de-pedidos.md).
2. **Indicadores do gestor** — erros, faltas, tempo e avaliação por loja e por pessoa.
3. **Entrega integrada (Uber e iFood)** — quando houver resposta comercial deles.
4. **O que está adiado** (seção 7).

## 7. Adiado, com a condição para voltar

| Ideia | Por que não agora | Volta quando |
| --- | --- | --- |
| Coletadores parceiros | Vira empresa de mão de obra: contratação, risco trabalhista, capital de giro | Houver lojas pagando e pedindo, e parecer jurídico |
| Frete compartilhado | Exige muitas compras ao mesmo tempo para o mesmo bairro | Houver volume de pedidos por bairro para medir |
| Frota própria e veículos elétricos | Exige capital | Depois de receita recorrente |
| Mídia da indústria na Loja 3D | Precisa de audiência primeiro | Houver lojas 3D com visitas medidas |
| Conta e carrinho únicos entre lojas | Só faz sentido com várias lojas no mesmo bairro | Junto com o frete compartilhado |
| "Separador favorito" | Depende da escala da equipe da loja | Depois de a avaliação rodar um tempo |

**O que conferi sobre Uber e iFood em 22/11/2026:**
- Uber Direct opera no Brasil e integra por API.
- Envios iFood (2026) entrega pedidos feitos fora do app, por API.
- **Sem confirmação:** coleta em duas lojas na mesma viagem, um contrato para várias lojas, e atendimento em Teresina. Só o comercial deles responde.

Fontes: [Uber Direct](https://www.uber.com/pt-BR/blog/uber-direct), [MundoLogística](https://mundologistica.com.br/noticias/envios-ifood-entregas-pedidos-fora-plataforma), [Mobile Time](https://www.mobiletime.com.br/noticias/16/09/2026/ifood-logistica-fora-app/).

## 8. Piloto de 90 dias

- **Dias 1 a 30:** escolher a loja, entender como ela separa hoje, **medir antes de implantar**.
- **Dias 31 a 60:** equipe da loja usando o STATION, cliente acompanhando, faltas e substituições registradas.
- **Dias 61 a 90:** comparar com a medição inicial e confirmar se a loja paga a mensalidade.

**O que medir, antes e depois:**
- pedidos com erro (item errado ou faltando sem aviso);
- tempo entre o pagamento e o pedido pronto;
- nota do cliente;
- recompra em 30 dias;
- horas de suporte nossas por loja.

Sem equipe própria e sem veículo nesse período.

**Segmento:** supermercado é o mais difícil (muitos itens, perecíveis, trocas). Pet shop e perfumaria são candidatos mais simples. O que decide é pedidos digitais por mês, ticket, recompra, qualidade do cadastro e disposição de pagar.

## 9. Segurança de dados

- Dado de cliente de uma loja nunca aparece para outra loja.
- Quem separa vê o pedido e o primeiro nome do cliente, sem telefone nem endereço.
- O endereço só aparece para quem entrega.
- O cliente vê só o primeiro nome do funcionário.
- Avaliação individual de funcionário só para o gestor da loja.

## 10. Pendências que não são de código

- [ ] **Loja piloto:** qual loja e de que segmento (Weydson).
- [ ] **Uber e iFood:** as três perguntas da seção 7 (Weydson, comercial).
- [ ] **Preços dos planos:** validar no piloto.
- [ ] **Contrato de implantação:** quem responde por erro de separação é a loja; precisa estar escrito (advogado).

## Changelog

- **2026-11-22** — Criada. Substitui a ideia do JUNTOL (marketplace de frete) pela de tecnologia para a loja.
