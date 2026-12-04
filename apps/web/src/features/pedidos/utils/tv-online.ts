// Regras da TV de pedidos online. Sem I/O: o servidor usa `primeiroNome`, a
// tela usa o resto.

/**
 * Só o primeiro nome do cliente: a TV fica à vista de quem está na loja.
 * "maria clara souza" → "Maria". Sem nome → "Cliente".
 */
export function primeiroNome(nome: string | null | undefined): string {
  const primeiro = nome?.trim().split(/\s+/)[0];
  if (!primeiro) return "Cliente";
  return (
    primeiro.charAt(0).toLocaleUpperCase("pt-BR") +
    primeiro.slice(1).toLocaleLowerCase("pt-BR")
  );
}

/**
 * Ids que chegaram agora e a tela ainda não tinha visto — os que tocam o som.
 * Na primeira leitura (`vistos` nulo) nada é novo: o que já estava na fila
 * quando a TV abriu não deve apitar.
 */
export function pedidosQueChegaram(
  vistos: ReadonlySet<string> | null,
  atuais: readonly string[],
): string[] {
  if (vistos === null) return [];
  return atuais.filter((id) => !vistos.has(id));
}

/** "agora", "há 5 min", "há 2 h", "há 3 dias" — quanto o pedido está esperando. */
export function haQuantoTempo(desde: string, agora: Date): string {
  const minutos = Math.floor(
    (agora.getTime() - new Date(desde).getTime()) / 60000,
  );
  if (minutos < 1) return "agora";
  if (minutos < 60) return `há ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `há ${horas} h`;
  const dias = Math.floor(horas / 24);
  return dias === 1 ? "há 1 dia" : `há ${dias} dias`;
}
