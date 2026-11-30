// Bots: só olham a própria mão, o topo do lixo e quantas cartas os outros têm.

import { CORES, achar, jogaveis, type Carta, type Cor, type Partida } from "./regras.ts";

// a cor que mais aparece na mão (para escolher depois de um coringa)
export function melhorCor(mao: Carta[], rnd: () => number = Math.random): Cor {
  let melhor: Cor = CORES[Math.floor(rnd() * 4)];
  let n = 0;
  for (const cor of CORES) {
    const k = mao.filter((c) => c.cor === cor).length;
    if (k > n) { n = k; melhor = cor; }
  }
  return melhor;
}

// qual carta jogar (ou null para comprar / passar). Guarda os coringas e ataca quem está quase ganhando.
export function escolherCarta(p: Partida, chave: string, rnd: () => number = Math.random): Carta | null {
  const j = achar(p, chave);
  if (!j) return null;
  const ids = new Set(jogaveis(p, chave));
  const opcoes = j.mao.filter((c) => ids.has(c.id));
  if (opcoes.length === 0) return null;
  const n = p.jogadores.length;
  const proximo = p.jogadores[(((p.vez + p.direcao) % n) + n) % n];
  const perigo = proximo.mao.length <= 2;
  const nota = (c: Carta): number => {
    let v = rnd() * 2;
    if (c.cor === null) v += perigo && c.v === "+4" ? 20 : -6;
    else {
      v += j.mao.filter((x) => x.cor === c.cor).length; // continua na cor em que tem mais
      if (c.v === "+2" || c.v === "pula" || c.v === "inverte") v += perigo ? 14 : 2;
    }
    return v;
  };
  return opcoes.sort((a, b) => nota(b) - nota(a))[0];
}
