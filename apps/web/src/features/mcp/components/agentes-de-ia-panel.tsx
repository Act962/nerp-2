"use client";

import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { BotIcon, KeyRoundIcon, PlusIcon } from "lucide-react";
import { type ReactNode, useState, useSyncExternalStore } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CAMINHO_DO_MCP } from "../escopos";
import {
  useAgentes,
  useCriarChaveDeAgente,
  useDesconectarAgente,
  useRevogarChaveDeAgente,
} from "../hooks/use-agentes";
import { Copiavel } from "./conectar-agente";

// Aba "Agentes de IA" das configurações: o endereço do MCP, o passo a passo de
// cada agente, as conexões OAuth da pessoa (valem para todas as empresas dela)
// e as chaves fixas (desta empresa). O agente age com as permissões dela, então
// cada um vê e desliga só o que é seu.

const semAssinatura = () => () => {};

function quando(iso: string | null): string {
  if (!iso) return "nunca";
  return formatDistanceToNow(new Date(iso), { addSuffix: true, locale: ptBR });
}

function Passos({ children }: { children: ReactNode }) {
  return (
    <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
      {children}
    </ol>
  );
}

interface Guia {
  id: string;
  nome: string;
  conteudo: (url: string) => ReactNode;
}

const GUIAS: Guia[] = [
  {
    id: "chatgpt",
    nome: "ChatGPT",
    conteudo: (url) => (
      <Passos>
        <li>
          Na barra lateral do ChatGPT, abra <b>Plugins</b> e escolha{" "}
          <b>Adicionar › Adicionar servidor MCP personalizado</b>.
        </li>
        <li>
          Dê o nome <b>NERP</b> e, em <b>Conexão › URL do servidor</b>, cole o
          endereço. Em Autenticação, deixe <b>OAuth</b>.
          <Copiavel valor={url} rotulo="endereço" />
        </li>
        <li>
          Marque <b>Entendo e quero continuar</b> e confirme.
        </li>
        <li>
          Na janela <b>Conectar a NERP</b>, escolha Conectar: entre no NERP e
          clique em <b>Permitir</b>.
        </li>
      </Passos>
    ),
  },
  {
    id: "claude",
    nome: "Claude",
    conteudo: (url) => (
      <Passos>
        <li>
          No claude.ai ou no Claude Desktop, abra{" "}
          <b>Configurações › Conectores › Adicionar conector personalizado</b>.
        </li>
        <li>
          Nome <b>NERP</b> e o endereço:
          <Copiavel valor={url} rotulo="endereço" />
        </li>
        <li>
          Clique em <b>Conectar</b>, entre no NERP e permita.
        </li>
        <li>
          No Claude Code (terminal):
          <Copiavel
            valor={`claude mcp add --transport http nerp ${url}`}
            rotulo="comando"
          />
          e depois rode <code>/mcp</code> para entrar.
        </li>
      </Passos>
    ),
  },
  {
    id: "codex",
    nome: "Codex",
    conteudo: (url) => (
      <Passos>
        <li>
          Adicione o servidor:
          <Copiavel
            valor={`codex mcp add nerp --url ${url}`}
            rotulo="comando"
          />
        </li>
        <li>
          Entre com a sua conta do NERP:
          <Copiavel valor="codex mcp login nerp" rotulo="comando" />
        </li>
        <li>
          Em servidor ou CI, sem navegador, use uma <b>chave de acesso</b> (logo
          abaixo) numa variável:
          <Copiavel
            valor={`codex mcp add nerp --url ${url} --bearer-token-env-var NERP_TOKEN`}
            rotulo="comando"
          />
        </li>
      </Passos>
    ),
  },
  {
    id: "cursor",
    nome: "Cursor",
    conteudo: (url) => (
      <Passos>
        <li>
          Abra <b>Cursor Settings › MCP › Add new MCP server</b> (ou edite{" "}
          <code>~/.cursor/mcp.json</code>) e cole:
          <Copiavel
            valor={JSON.stringify({ mcpServers: { nerp: { url } } }, null, 2)}
            rotulo="configuração"
          />
        </li>
        <li>
          Clique em <b>Login</b> ao lado do NERP e permita o acesso.
        </li>
      </Passos>
    ),
  },
  {
    id: "vscode",
    nome: "VS Code",
    conteudo: (url) => (
      <Passos>
        <li>
          Crie <code>.vscode/mcp.json</code> no projeto (ou rode{" "}
          <b>MCP: Add Server</b>) com:
          <Copiavel
            valor={JSON.stringify(
              { servers: { nerp: { type: "http", url } } },
              null,
              2,
            )}
            rotulo="configuração"
          />
        </li>
        <li>
          Clique em <b>Start</b> acima do servidor e autorize no NERP.
        </li>
      </Passos>
    ),
  },
  {
    id: "gemini",
    nome: "Gemini CLI",
    conteudo: (url) => (
      <Passos>
        <li>
          Adicione o servidor:
          <Copiavel
            valor={`gemini mcp add --transport http nerp ${url}`}
            rotulo="comando"
          />
        </li>
        <li>
          Dentro do Gemini CLI, entre com:
          <Copiavel valor="/mcp auth nerp" rotulo="comando" />
        </li>
      </Passos>
    ),
  },
  {
    id: "outro",
    nome: "Outro agente",
    conteudo: (url) => (
      <Passos>
        <li>
          Transporte <b>Streamable HTTP</b>, no endereço:
          <Copiavel valor={url} rotulo="endereço" />
        </li>
        <li>
          Se o agente suporta <b>OAuth</b> (descoberta automática), basta o
          endereço: ele abre a tela do NERP para você permitir.
        </li>
        <li>
          Se não suporta, crie uma <b>chave de acesso</b> abaixo e mande no
          cabeçalho <code>Authorization: Bearer &lt;chave&gt;</code>.
        </li>
      </Passos>
    ),
  },
];

function NovaChave({ limiteAtingido }: { limiteAtingido: boolean }) {
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState("");
  const [gerada, setGerada] = useState<string | null>(null);
  const criar = useCriarChaveDeAgente();

  function fechar(proximo: boolean) {
    setAberto(proximo);
    if (!proximo) {
      setNome("");
      setGerada(null);
    }
  }

  return (
    <>
      <Button
        size="sm"
        disabled={limiteAtingido}
        onClick={() => setAberto(true)}
      >
        <PlusIcon />
        Criar chave
      </Button>
      <Dialog open={aberto} onOpenChange={fechar}>
        <DialogContent>
          {gerada ? (
            <>
              <DialogHeader>
                <DialogTitle>Copie a chave agora</DialogTitle>
                <DialogDescription>
                  Ela não aparece de novo. Guarde num cofre de senhas ou na
                  variável de ambiente do agente.
                </DialogDescription>
              </DialogHeader>
              <Copiavel valor={gerada} rotulo="chave" />
              <DialogFooter>
                <Button onClick={() => fechar(false)}>Pronto</Button>
              </DialogFooter>
            </>
          ) : (
            <form
              className="flex flex-col gap-4"
              onSubmit={(evento) => {
                evento.preventDefault();
                criar.mutate(
                  { nome },
                  { onSuccess: ({ chave }) => setGerada(chave) },
                );
              }}
            >
              <DialogHeader>
                <DialogTitle>Nova chave de acesso</DialogTitle>
                <DialogDescription>
                  Para agentes sem OAuth (CI, scripts). A chave age em seu nome,
                  nesta empresa, com as suas permissões.
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-2">
                <Label htmlFor="nome-da-chave">Nome</Label>
                <Input
                  id="nome-da-chave"
                  placeholder="Ex.: Codex no servidor"
                  maxLength={50}
                  value={nome}
                  onChange={(evento) => setNome(evento.target.value)}
                  autoFocus
                />
              </div>
              <DialogFooter>
                <Button
                  type="submit"
                  disabled={!nome.trim() || criar.isPending}
                >
                  Criar
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Confirmar({
  titulo,
  descricao,
  acao,
  onConfirmar,
  pendente,
}: {
  titulo: string;
  descricao: string;
  acao: string;
  onConfirmar: () => void;
  pendente: boolean;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant="outline" disabled={pendente}>
          {acao}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{titulo}</AlertDialogTitle>
          <AlertDialogDescription>{descricao}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirmar}>{acao}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function Linha({
  icone,
  nome,
  detalhe,
  children,
}: {
  icone: ReactNode;
  nome: string;
  detalhe: string;
  children: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 py-3">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground [&_svg]:size-4">
        {icone}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-sm">{nome}</p>
        <p className="truncate text-muted-foreground text-xs">{detalhe}</p>
      </div>
      {children}
    </li>
  );
}

export function AgentesDeIaPanel() {
  const { data, isLoading } = useAgentes();
  const desconectar = useDesconectarAgente();
  const revogar = useRevogarChaveDeAgente();
  // A origem só existe no navegador: no servidor sai o caminho, e o React
  // troca pelo endereço completo depois da hidratação, sem divergir.
  const origem = useSyncExternalStore(
    semAssinatura,
    () => window.location.origin,
    () => "",
  );
  const url = `${origem}${CAMINHO_DO_MCP}`;
  const limiteAtingido = data
    ? data.chaves.length >= data.limiteDeChaves
    : false;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Servidor MCP do NERP</CardTitle>
          <CardDescription>
            Ligue o ChatGPT, o Claude ou outro agente de IA ao NERP. O agente
            age em seu nome, em todas as empresas em que você está, e só vê e
            faz o que você pode fazer na tela de cada uma. Hoje: Book de PDV,
            Fornecedores, Lojas e Mapas, Calendário de Ações, Promotores, App
            Promotor, Mapa de Campo, Produtos, Estoque e Tabelas de preço.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Copiavel valor={url} rotulo="endereço do servidor" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Como conectar</CardTitle>
          <CardDescription>Escolha o seu agente.</CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="chatgpt">
            <TabsList className="h-auto flex-wrap">
              {GUIAS.map((guia) => (
                <TabsTrigger key={guia.id} value={guia.id}>
                  {guia.nome}
                </TabsTrigger>
              ))}
            </TabsList>
            {GUIAS.map((guia) => (
              <TabsContent key={guia.id} value={guia.id} className="mt-4">
                {guia.conteudo(url)}
              </TabsContent>
            ))}
          </Tabs>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Agentes conectados</CardTitle>
          <CardDescription>
            Conexões que você permitiu. Valem para todas as suas empresas;
            desconectar corta o acesso a todas na hora.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-12 w-full" />
          ) : data?.conexoes.length ? (
            <ul className="divide-y">
              {data.conexoes.map((conexao) => (
                <Linha
                  key={conexao.clientId}
                  icone={<BotIcon />}
                  nome={conexao.nome}
                  detalhe={`Conectado ${quando(conexao.conectadoEm)} · último uso ${quando(conexao.usadoEm)}`}
                >
                  <Confirmar
                    titulo={`Desconectar ${conexao.nome}?`}
                    descricao="O agente perde o acesso ao NERP agora, em todas as suas empresas. Para voltar, é preciso conectar de novo."
                    acao="Desconectar"
                    pendente={desconectar.isPending}
                    onConfirmar={() =>
                      desconectar.mutate({ clientId: conexao.clientId })
                    }
                  />
                </Linha>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">
              Nenhum agente conectado ainda.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <CardTitle>Chaves de acesso</CardTitle>
            <CardDescription>
              Para agentes que não fazem OAuth. Trate como senha.
            </CardDescription>
          </div>
          <NovaChave limiteAtingido={limiteAtingido} />
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {isLoading ? (
            <Skeleton className="h-12 w-full" />
          ) : data?.chaves.length ? (
            <ul className="divide-y">
              {data.chaves.map((chave) => (
                <Linha
                  key={chave.id}
                  icone={<KeyRoundIcon />}
                  nome={chave.nome}
                  detalhe={`Criada ${quando(chave.criadaEm)} · último uso ${quando(chave.usadaEm)}`}
                >
                  <Confirmar
                    titulo={`Revogar "${chave.nome}"?`}
                    descricao="Quem usa esta chave perde o acesso agora. Não dá para desfazer."
                    acao="Revogar"
                    pendente={revogar.isPending}
                    onConfirmar={() => revogar.mutate({ id: chave.id })}
                  />
                </Linha>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">
              Nenhuma chave criada.
            </p>
          )}
          {limiteAtingido && data ? (
            <p className="text-muted-foreground text-xs">
              Você chegou ao limite de {data.limiteDeChaves} chaves. Revogue uma
              que não usa mais para criar outra.
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
