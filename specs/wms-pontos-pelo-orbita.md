# WMS: avisar o Órbita quando uma etapa termina (pontos e meta)

> Par da spec 0143 do Órbita Station (pontos por etapa e meta do dia).
> Feature: `src/features/wms` · Criado em: 2026-11-05 · Status: ✅ aprovada · Peso: leve

## O que muda

**Quando o NERP avisa.** Logo depois de gravar cada etapa, fora da transação (regra 18):

| Etapa (`step`) | Quando | `refId` | Quem fez (`userId`) |
| --- | --- | --- | --- |
| `separacao`, `conferencia`, `reposicao`, `armazenagem`, `carregamento`, `movimentacao`, `inventario` | tarefa concluída (`concluirTarefa`) | id da tarefa | `assigneeId` |
| `carregamento_carga` | carga marcada como carregada | id da carga | `loadedById` |
| `entrega` | carga entregue | id da carga | `deliveredById` |
| `recebimento` | compra recebida (`purchase/process`) | id da compra | quem processou |
| `ocorrencia` | avaria ou vencido registrado | id da ocorrência | `reportedById` |

**O que vai no aviso:** `{ step, refId, userId, userEmail, warehouseId, saleNumber?, occurredAt }`.

**Como vai:**
- assinado com a chave da integração Órbita da empresa, pelo mesmo cliente que já envia os pedidos do catálogo;
- **uma empresa do NERP pode estar ligada a mais de uma empresa do Órbita** (reconexão por outra conta). O aviso vai para cada chave ativa, até uma responder "pontuado"; cada empresa do Órbita só pontua quem é membro dela, e a mesma etapa nunca pontua duas vezes;
- roda depois da resposta ao usuário (a tela não espera), com até 8 s por chave, sem nova tentativa e sem Inngest. Se falhar, só registra no log.

**Quando não vai:**
- **Empresa sem Órbita ligado:** não manda nada.
- **Galpão espelhado do ERP:** não tem tarefa no NERP, então não manda.

## Segurança de dados

- Vai só o necessário para dar o ponto: a etapa, o id dela, o galpão, o número do pedido e o id e o e-mail de quem fez.
- Sem cliente, valor, endereço ou produto.

## Critérios de aceite

- [ ] **CA-1:** concluir uma tarefa → um aviso ao Órbita com os campos acima.
- [x] **CA-2:** Órbita fora do ar ou lento → a etapa conclui do mesmo jeito, sem esperar o Órbita.
- [ ] **CA-3:** empresa sem Órbita ligado → nenhum aviso.
- [ ] **CA-4:** carga carregada, carga entregue, compra recebida e ocorrência registrada → um aviso cada.

## Changelog

- 2026-11-05: spec criada.
- 2026-11-05: avisa todas as etapas, não só as tarefas; o aviso leva o galpão.
- 2026-11-05: teste local achou a empresa do NERP dev ligada a duas do Órbita, e o aviso ia só para a chave mais nova. Agora tenta cada chave; tempo de 3 s para 8 s (o aviso não segura a tela).
