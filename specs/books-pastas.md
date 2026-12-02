# Books — Pastas, estrela e busca (estilo Google Drive)

> Organizar os books em pastas compartilhadas da organização, com subpastas,
> arrastar e soltar, estrela por usuário, cor de pasta e busca em todos os níveis.
> Feature: `apps/web/src/features/books` + `apps/web/src/app/router/{book,book-folder}` + `apps/web/src/app/(main)/(rest)/books`
> Criado em: 2026-12-02 · Atualizado em: 2026-12-02
> Status: 🟡 Em andamento

---

## Situacao atual

A aba **Books** de `/books` lista todos os books da organização numa grade
única (Capas/Lista), com filtros de data, indústria e loja e três contadores
(completos, em montagem, enviados). Com dezenas de books por mês e por
indústria, achar um book importante virou rolagem. Não existe nenhum conceito
de pasta no schema.

Arquivos principais:
- `apps/web/src/features/books/components/books-screen.tsx` — abas, contadores e estado de navegação (pasta aberta)
- `apps/web/src/features/books/components/books-list.tsx` — barra do explorador, filtros, pastas e books (Capas/Lista)
- `apps/web/src/features/books/components/books-grid.tsx` — cartões de book (capa, estrela, arraste, menu)
- `apps/web/src/features/books/components/folders/*` — cartões de pasta, caminho, diálogos (nova/renomear, mover, excluir)
- `apps/web/src/features/books/lib/book-folders.ts` — árvore de pastas (caminho, descendentes, contagem) — função pura, com teste
- `apps/web/src/app/router/book-folder/*` — list/create/update/move/delete
- `apps/web/src/app/router/book/{move,toggle-star,list}.ts`
- `prisma/schema.prisma` — `BookFolder`, `BookStar`, `Book.folderId`

---

## Decisoes tomadas

- **Pastas compartilhadas na organização** — uma estrutura só para a equipe toda; quem move, move para todos. `BookFolder.organizationId` + regra de multi-tenancy manual em todas as procedures.
- **1 pasta por book + subpastas** — `Book.folderId` (null = raiz). Pasta tem `parentId` (null = raiz). Mover pasta valida ciclo (não entra em si mesma nem num descendente).
- **Pastas são manuais** — book novo cai na raiz; nada é criado sozinho. Os filtros de data/indústria/loja e Capas/Lista continuam valendo dentro de qualquer pasta.
- **Grade mostra o conteúdo direto da pasta** (como o Drive); **os contadores contam a pasta inteira** (com subpastas), para "quantos completos em Pepsico" fazer sentido.
- **Estrela é por usuário** (`BookStar` com chave `userId+bookId`) — como no Drive, marcar não muda nada para o resto da equipe.
- **Excluir pasta nunca apaga book** — subpastas e books sobem um nível, numa transação. As FKs usam `ON DELETE SET NULL` como rede de segurança.
- **Cor da pasta é uma chave da paleta** (`gray`, `blue`, `red`, …), não hex livre — o tema claro/escuro resolve o tom.
- **Busca e filtro "Com estrela" são no cliente** — `book.list` já devolve todos os books da org; a busca olha nome do book, indústria e nome de pasta em todos os níveis e mostra o local de cada resultado.
- **Pasta aberta fica na URL** (`/books?aba=books&pasta=<id>`) — link compartilhável e o voltar do navegador funciona.
- **Mesma permissão de `/books`** — as procedures seguem as demais de `book/` (auth + org); não há chave nova em `PAGE_PERMISSIONS`.

---

## Pendencias

### Funcional

- [x] **Schema + migration** — `book_folders`, `book_stars`, `books.folderId`.
- [x] **Procedures** — `bookFolder.{list,create,update,move,delete}`, `book.move`, `book.toggleStar`; `book.list` devolve `folderId` e `starred`.
- [x] **Explorador** — caminho clicável, pastas em cima, books embaixo, Nova pasta, menu da pasta (abrir, renomear, cor, mover, excluir).
- [x] **Mover** — arrastar o book (ou a pasta) até uma pasta ou um nível do caminho; "Mover para…" com árvore e "Nova pasta aqui"; aviso com Desfazer.
- [x] **Estrela** — botão na capa e no menu; chip "Com estrela" junta de todas as pastas e mostra o local.
- [x] **Busca** — books e pastas em todos os níveis, com o local de cada um e "Mostrar no local".

### Qualidade de codigo

- [x] **Teste da árvore** — `book-folders.test.ts` (caminho, descendentes, contagem, ciclo).
- [x] **Teste de integração multi-tenant** — `tests/integration/book-folder.test.ts`: duas orgs; a A não lista, cria dentro, renomeia, move, exclui nem dá estrela em nada da B; ciclo barrado; excluir pasta sobe o conteúdo.
- [x] **Mover pasta em transação** — `book-folder/move.ts` trava as pastas da org (`FOR UPDATE`) e checa o ciclo dentro da transação, para dois movimentos cruzados simultâneos não criarem ciclo.

---

## Melhorias futuras (nao urgentes)

- Seleção múltipla (Ctrl/Shift + clique) para mover vários books de uma vez — `book.move` já aceita uma lista.
- Criar o book já dentro da pasta aberta.
- Pasta "ligada" a uma indústria, sugerindo o destino ao criar o book.
