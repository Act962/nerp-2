# WMS — espelho do WMS do cliente (SWMS do Armazém Carvalho, sobre o Winthor)

> Teste real de integração: o galpão de um cliente que já opera, no WMS do NERP e no Órbita Station, sem o cliente trocar de sistema.
> Feature: `src/features/wms` (adapter `espelho-erp`) + `src/features/erp-sync` (conexão Oracle, trava de leitura)
> Criado em: 2026-11-04 · Status: 🚧 implementada, em teste ponta a ponta
> Depende de: [`wms-p2a-tarefas.md`](./wms-p2a-tarefas.md) (origem `ERP`, capacidades), [`wms-p2c-picking-pulmao.md`](./wms-p2c-picking-pulmao.md) (picking e pulmão)

---

## Situação atual

- A Gotham (org de teste) tem a conexão `WINTHOR_ORACLE` ativa com o Oracle do Armazém Carvalho (schema `LGCARVALHO`).
- **O Armazém Carvalho não usa o WMS do Winthor:**
  - usa um WMS à parte, no schema `SWMS`, no modo **misto** (picking e pulmão);
  - a filial do galpão é a **2**.
- **O NERP já lê um galpão espelhado** (`source = ERP`, só leitura, spec wms-p2a), mas nada traz o SWMS para as tabelas do WMS.
- Da Gotham, só 2 produtos vieram do Winthor; o estoque por filial (`ProductBranchStock`) está vazio.

## O que existe no SWMS (lido pelo mapeamento, 2026-11-04)

| Tabela | O que é | Linhas | Usado como |
| --- | --- | --- | --- |
| `TBCMS0020` | Endereço: `RUA`, `NUMPREDIO`, `NUMNIVEL` (0 = chão), `NUMAPTO`, `CODENDERECO`, `CHAVESEQ`, `CODBARRAENDERECO`, `BLOQUEIO`, `CODFILIAL` | ~3.000 | Ruas, prédios, níveis e aptos |
| `TBCMS0051` | Pulmão (índice `IND_PULMAO`): `CODPROD`, `CODENDERECO`, `NUMLOTE`, `QTDESTOQUE`, `QTDESTOQUERESERV`, `DATAVALIDADE`, `BLOQUEIO` | ~1.900 | Lotes no pulmão |
| `TBSWMS0069` | Picking (`PK_PICKIN_69`): `CHAVESEQ` (endereço), `CODPROD`, `QTDESTOQUE`, `QTDRESERVADA`, `QTDBLOQUEADA`, `CAPACIDADEPICKING`, `PERCREABASTECIMENTO`, `DTVALIDADE`, `NUMLOTE` | ~1.700 | Picking fixo e saldo do picking |
| `PCPRODUT` / `PCEST` (LGCARVALHO) | Cadastro e estoque por filial | — | Produto e saldo (já mapeados) |

- **Ruas:** 9 de porta-palete (1 a 9), até 37 prédios por rua e níveis de 0 a 5.
- **Ruas especiais:** a 50 e a 99 têm poucos endereços. A primeira passada confirma o que são e, se forem área (avaria, expedição), elas viram área de chão.
- **Ligações que a primeira passada confere com dados reais, antes de gravar:**
  - `TBSWMS0069.CHAVESEQ` = `TBCMS0020.CHAVESEQ`;
  - `TBCMS0051.CODENDERECO` = `TBCMS0020.CODENDERECO`.

## Regra de ouro

**O Oracle do cliente é só lido.**
- Toda consulta passa pela trava `erp-sync/server/read-only-sql.ts` (só `SELECT`/`WITH`).
- Nenhum `INSERT`, `UPDATE`, `DELETE`, DDL ou procedure no Oracle, nem como teste.
- A escrita é só no Postgres do NERP.

## Princípio: mapeamento, não código do cliente

Nada do espelho conhece o SWMS (ou qualquer outro WMS) pelo nome:
- nenhuma tabela, coluna ou regra do Carvalho fica no código;
- o WMS do cliente entra pelo **mapeamento de banco que já existe** (`features/mapeamento-banco`), como produto e estoque: o NERP define os campos de que precisa e cada empresa salva de onde vem cada um;
- outro cliente, com outro WMS (ou o WMS do próprio Winthor), preenche o mesmo formulário com as tabelas dele;
- **nada é inventado:** o que o mapeamento não traz fica vazio e aparece como pendência, nunca como dado fictício.

## O que muda

**1. Tipos novos no mapeamento** (`domain/alvos.ts`), com campos, obrigatórios e conversões como os de hoje:

| Tipo | Campos (obrigatórios em negrito) | Para quê |
| --- | --- | --- |
| `enderecoWms` | **rua**, **prédio**, **nível**, **apto**, filial, código de barras, bloqueado (booleano), papel (picking/pulmão/área, texto mapeado por valores) | Estrutura do galpão |
| `loteWms` | **código do produto**, **endereço** (os 4 campos ou uma chave do endereço), **quantidade**, lote, validade, reservado, bloqueado | Lotes por endereço (pulmão, picking ou área) |
| `lotePickingWms` | os mesmos campos de `loteWms` | Saldo do picking quando o WMS guarda em tabela à parte do pulmão |
| `pickingWms` | **código do produto**, **endereço**, capacidade (máximo), mínimo **ou** % de reabastecimento | Picking fixo, mínimo e máximo |

- **Junções:** quando o endereço vem por uma chave interna (como `CHAVESEQ` no SWMS), o mapeamento usa a junção que já existe hoje (base + `juncao`). O código não sabe que coluna é.
- **Nível do chão:** conversão nova "o ERP conta o nível a partir de 0", na lista fechada de conversões.
- **Ferramentas:** o mapeamento é feito com o que já existe:
  - a tela "Mapeamento de banco";
  - o MCP (sugerir, validar, testar com um código real, salvar, simular);
  - **a importação só roda com a confirmação de quem configurou.**
- **Perfil automático:** só para um WMS padrão de mercado. O SWMS do Carvalho é sob medida e é mapeado à mão, uma vez, e salvo na conexão da Gotham.

**2. Importação do WMS** (`application/importar.ts`, estendido; escrita no adapter do NERP):

| Do mapeamento | Para o WMS do NERP (`source = ERP`, `externalId` da linha) |
| --- | --- |
| `enderecoWms` | `Planogram` (rua) → `PlanogramFixture` (prédio) → `PlanogramModule` (apto) → `PlanogramShelf` (nível) |
| `loteWms` | `PlanogramItem` no endereço |
| `pickingWms` | `PlanogramShelf.fixedProductId`, `pickingMinQty`, `pickingMaxQty`; galpão em `MISTO` se houver picking |
| bloqueado = sim | Ocorrência `BLOQUEIO` aberta, origem `ERP` |

- **Ordem:** produto → estoque da filial → endereço → lote → picking. Produto que o lote cita e não existe no NERP é trazido do cadastro (`produto` já mapeado), sem sobrescrever o que já existe.
- **Idempotente:**
  - `upsert` por `(organizationId, source, externalId)`;
  - o que sumiu do ERP sai do espelho;
  - rodar duas vezes dá o mesmo galpão.
- **Volume:** leitura em lotes de 1.000 e escrita em blocos por rua, numa transação só de escrita por bloco (regra 18).
- **Simular antes:** `simular_importacao` mostra quantas ruas, endereços, lotes e pickings vão ser criados, mudados ou removidos, antes de gravar.

**3. Galpão e planta** (configuração do galpão, nada fixo no código):
- **O galpão espelhado é criado pelo usuário** em "Novo galpão", com origem "ERP", a filial e o mapeamento que ele usa. O sync não inventa galpão.
- **Medidas da planta** ficam nas configurações do galpão, com campos próprios:
  - largura do vão;
  - profundidade;
  - altura do nível;
  - corredor entre ruas;
  - ordem das ruas.

  O ERP não tem medida física, então quem configura informa. O formulário vem preenchido com um valor inicial, que a pessoa confirma.
- **Primeira importação:** posiciona os porta-paletes por essas medidas. Depois, posição e tamanho se ajustam no editor do Órbita (spec 0138), e as passadas seguintes não mexem na posição.

**4. Quando roda:** botão "Sincronizar com o ERP" na tela do galpão espelhado; quem pediu e a hora ficam em `sourceSyncedAt`. **Nada de cron novo neste teste (S11).**

**5. No Órbita (Gotham Codex):**
- uma sala NERP nova ligada ao galpão espelhado;
- o Station já lê `source = ERP` e mostra "espelho do ERP da empresa de HH:MM";
- sem código novo previsto.

**6. O Armazém Carvalho, neste teste, é só uma configuração:**
- o mapeamento salvo na conexão da Gotham (SWMS: `TBCMS0020` endereços, `TBCMS0051` pulmão, `TBSWMS0069` picking, filial 2);
- o galpão criado com as medidas que você informar.

**7. Nível dividido (vãos):** no CD comum o chão é picking com muitos aptos pequenos e os níveis de cima têm 2 paletes. O prédio tem a largura dos **vãos** (o nível com menos aptos × largura do vão); o nível com mais aptos divide essa mesma largura. Cada endereço leva `widthMm` e `xMm` no contrato do galpão, e o Órbita desenha cada apto no lugar certo. Sem isso, a rua 2 do Carvalho daria 590 m; com isso, ~212 m.

**8. Planta do espelho** (opções na janela "Sincronizar com o ERP", nada fixo para um cliente):
- **Prédio só de chão** (sem nível acima) tem a largura padrão do galpão (os vãos mais comuns entre os prédios com nível acima), com os aptos de picking divididos dentro.
- **Ímpares e pares frente a frente:** a rua vira um corredor com prédios ímpares de um lado e pares do outro, de frente para o corredor; a fileira de pares de uma rua fica costas com costas com a de ímpares da seguinte. A janela já vem marcada se o galpão foi desenhado assim.
- **Refazer a planta:** reposiciona e remede os prédios que já existem com as medidas e o arranjo informados. Sem ela, só prédio novo usa as medidas.
- **Chão como nível 0:** a máscara do endereço aceita `NIVEL0` (ex.: `RUA-PREDIO-NIVEL0-APTO`), para o código bater com o WMS que conta o chão como 0. A placa de nível do Órbita segue a mesma máscara.

## Mapeamento usado no teste (Carvalho, salvo na conexão da Gotham)

| Tipo | Origem | Filtro |
| --- | --- | --- |
| `enderecoWms` | `TBCMS0020` (nível com "conta a partir de 0") | `CODFILIAL = 2` |
| `estoque` (Winthor) | `PCEST` + `PCFILIAL` | `CODFILIAL = 2` (só o CD; a filial 1 é loja) |
| `loteWms` | `TBCMS0051` (pulmão), endereço por `CODENDERECO` | `CODFILIAL = 2` |
| `lotePickingWms` | `TBSWMS0090` (saldo do picking por lote), endereço por `CHAVESEQ` | — |
| `pickingWms` | `TBSWMS0069` (capacidade e % de reabastecimento); o saldo dela vem sempre vazio | — |

- **Ruas 50 e 99** entraram como porta-palete: o SWMS as cadastra com prédio, nível e apto como as outras.
- **CD real:** cerca de 35 × 36 m, 6 a 7 corredores de estante de carga média costas com costas (visita de 05/11 traz as medidas). O SWMS não guarda código de endereço escrito: só os números e a etiqueta `TPEND-<CODENDERECO>`.
- **Ensaio sem gravar:** 3.354 endereços, 3.241 lotes, 1.739 pickings, 2.095 produtos; avisos de 68 lotes sem endereço e 1 picking repetido.

## O que fica só leitura (regra do modo ERP)

**Só no ERP do cliente:** endereçar, mover, ocorrência, tarefa, reposição e picking. O NERP não escreve no SWMS. O que mudar no Carvalho aparece na próxima sincronização.

**Pode mudar no NERP:** só a planta (posição e medida dos porta-paletes e áreas), porque ela é do NERP e não existe no SWMS. Para isso, o espelho permite "salvar áreas" e posicionar os porta-paletes.

## Segurança de dados

- **O que entra no banco de desenvolvimento:** estoque real do cliente (produtos, quantidades, lotes, validade). Não há dado pessoal: o SWMS lido não tem cliente nem funcionário.
- **Acesso ao Oracle:**
  - só a credencial já cifrada da conexão da Gotham;
  - ninguém lê a senha;
  - nada sai do servidor para o navegador.
- **Conferência de empresa:** o sync só roda para a organização dona da conexão.

## Critérios de aceite

- [ ] **CA-1:** nenhuma consulta ao Oracle sai sem passar pela trava de leitura (teste da trava com `UPDATE` → recusado).
- [ ] **CA-2:** com o mapeamento do SWMS salvo, a primeira importação monta o galpão criado pelo usuário com as ruas, prédios e níveis do SWMS e o modo misto.
- [ ] **CA-2b:** nenhum nome de tabela ou coluna do SWMS no código (`grep` em `src/` não acha `TBCMS`/`SWMS`).
- [ ] **CA-3:** o total de lotes e quantidades por produto bate com a soma do SWMS da filial 2 (conferência por amostra de 10 produtos).
- [ ] **CA-4:** picking com produto fixo, mínimo e máximo vindos da capacidade e do % de reabastecimento.
- [ ] **CA-5:** segunda passada sem mudança no SWMS → nada criado nem apagado.
- [ ] **CA-6:** no Órbita, a sala do Armazém Carvalho mostra o galpão, a seção Picking e "espelho do ERP da empresa de HH:MM".
- [ ] **CA-7:** endereçar, mover, tarefa e picking no galpão espelhado → recusados ("gerenciado no ERP").

## Pendências

- [x] Revisão desta spec.
- [x] Mapeamento do SWMS salvo e ligações conferidas no dado.
- [ ] Bloqueado = ocorrência `BLOQUEIO`: **não implementado** neste teste.
- [ ] Editor de planta do Órbita no galpão espelhado (capacidade "planta" no modo ERP).
- [ ] `simular_importacao` para o espelho: hoje o ensaio é por script.

## Changelog

- 2026-11-04: spec criada. Org de teste: Gotham (NERP) e Gotham Codex (Órbita), que já estão ligadas.
- 2026-11-04: refeita a pedido: nada fixo para o SWMS. O WMS do cliente entra por tipos novos no mapeamento de banco; o Carvalho é só um mapeamento salvo e um galpão configurado.
- 2026-11-04: implementada. Tipo novo `lotePickingWms`, nível dividido em vãos (`widthMm`/`xMm`), botão "Sincronizar com o ERP" e origem no "Novo galpão". Bloqueio como ocorrência ficou de fora.
- 2026-11-04: planta do espelho: prédio só de chão com largura padrão, ímpares e pares frente a frente, "Refazer a planta" e máscara `NIVEL0`. Estoque do Carvalho filtrado na filial 2. Primeira sincronização levou 18 min: precisa ficar mais rápida antes de uso real.
