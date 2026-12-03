// Jogador automático usado para conferir o equilíbrio: segue uma lista de compras razoável.

import { RODADA_FINAL, type TipoTorre } from "../src/dados.ts";
import { Jogo, type Torre } from "../src/motor.ts";

// [torre, melhorias no caminho 1, no caminho 2]
const COMPRAS: [TipoTorre, number, number][] = [
  ["dardo", 0, 0], ["tachinha", 0, 0], ["dardo", 2, 2], ["tachinha", 2, 2], ["gelo", 0, 1], ["bomba", 1, 1],
  ["atirador", 2, 0], ["bananeira", 2, 0], ["dardo", 3, 2], ["bomba", 3, 2], ["tachinha", 3, 2],
  ["atirador", 2, 2], ["super", 0, 1], ["super", 2, 2], ["atirador", 3, 2], ["bomba", 2, 3],
  ["super", 3, 2], ["atirador", 3, 2], ["super", 2, 3], ["atirador", 3, 2], ["super", 3, 2],
];

// o lugar que enxerga o maior pedaço do caminho
function melhorLugar(j: Jogo, alcance: number): [number, number] {
  let melhor: [number, number] = [0, 0];
  let nota = -1;
  const r = Math.min(alcance || 60, 160);
  const pontos: [number, number][] = [];
  for (let d = 0; d < j.caminho.comprimento; d += 20) pontos.push(j.caminho.ponto(d));
  for (let x = 24; x < 940; x += 14) for (let y = 24; y < 580; y += 14) {
    if (!j.cabe(x, y)) continue;
    const v = pontos.filter(([px, py]) => Math.hypot(px - x, py - y) < r).length;
    if (v > nota) { nota = v; melhor = [x, y]; }
  }
  return melhor;
}

export function jogarSozinho(mapa: number, dif: number): { rodada: number; venceu: boolean; vidas: number; torres: number } {
  const j = new Jogo(mapa, dif);
  let i = 0;
  let atual: Torre | null = null;
  const comprar = (): void => {
    while (i < COMPRAS.length) {
      const [tipo, a, b] = COMPRAS[i];
      if (!atual) {
        const [x, y] = tipo === "atirador" || tipo === "bananeira" ? melhorLugar(j, 30) : melhorLugar(j, tipo === "tachinha" || tipo === "gelo" ? 80 : 140);
        atual = j.colocar(tipo, x, y);
        if (!atual) return;
        if (tipo === "atirador") atual.alvo = "forte";
      }
      // primeiro o caminho principal (o de mais níveis), alternando
      const quer: [number, number] = [a, b];
      for (const c of (a >= b ? [0, 1] : [1, 0]) as (0 | 1)[]) {
        while (atual.niveis[c] < quer[c]) if (!j.melhorar(atual, c)) return;
      }
      atual = null;
      i++;
    }
  };
  while (j.estado !== "perdeu" && j.rodada < RODADA_FINAL) {
    comprar();
    j.comecarRodada();
    let t = 0;
    while (j.estado === "rodando" && t < 20000) { j.passo(1 / 30); if (++t % 90 === 0) comprar(); }
  }
  return { rodada: j.rodada, venceu: j.venceu, vidas: j.vidas, torres: j.torres.length };
}
