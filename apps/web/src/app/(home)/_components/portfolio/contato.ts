/** Dados de contato do portfólio — um lugar só para o rodapé e os botões. */
export const CONTATO = {
  email: "suportetecniconasa@gmail.com",
  endereco: [
    "Diamond Center",
    "Av. Universitária, 750 – Fátima",
    "Teresina – PI, 64049-494",
  ],
  mapa: "https://www.google.com/maps/search/?api=1&query=Av.+Universit%C3%A1ria%2C+750+-+F%C3%A1tima%2C+Teresina+-+PI%2C+64049-494",
  // Preencher quando a conta existir: o ícone só aparece com o endereço certo.
  instagram: null as string | null,
};

export function linkFalarComEquipe(assunto = "Quero conhecer o NERP") {
  return `mailto:${CONTATO.email}?subject=${encodeURIComponent(assunto)}`;
}
