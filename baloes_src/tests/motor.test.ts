import assert from "node:assert/strict";
import { BALOES, DIFICULDADES, MAPAS, ORDEM_TORRES, RODADA_FINAL, TORRES, peso, rodada, type TipoBalao, type TipoTorre } from "../src/dados.ts";
import { Jogo, type Torre } from "../src/motor.ts";
import { jogarSozinho } from "./robo.ts";

let n = 0;
function teste(nome: string, fn: () => void): void {
  fn();
  n++;
  console.log("ok -", nome);
}
const rico = (mapa = 0, dif = 1): Jogo => { const j = new Jogo(mapa, dif); j.dinheiro = 1e6; return j; };
// um lugar válido o mais perto possível de um ponto do caminho
function perto(j: Jogo, d: number): [number, number] {
  const [px, py] = j.caminho.ponto(d);
  for (let r = 30; r < 300; r += 4) for (let a = 0; a < 6.28; a += 0.2) {
    const x = px + Math.cos(a) * r, y = py + Math.sin(a) * r;
    if (j.cabe(x, y)) return [x, y];
  }
  throw new Error("sem lugar");
}
const torre = (j: Jogo, tipo: TipoTorre, d = 300, a = 0, b = 0): Torre => {
  const t = j.colocar(tipo, ...perto(j, d))!;
  assert.ok(t, "colocou " + tipo);
  for (let i = 0; i < a; i++) assert.ok(j.melhorar(t, 0));
  for (let i = 0; i < b; i++) assert.ok(j.melhorar(t, 1));
  return t;
};
// solta um balão parado ao lado da torre e roda um instante
function atacar(tipoTorre: TipoTorre, tipoBalao: TipoBalao, a = 0, b = 0): { estourou: boolean; jogo: Jogo } {
  const j = rico();
  torre(j, tipoTorre, 300, a, b);
  j.comecarRodada();
  (j as any).fila = [];
  const alvo = (j as any).criar(tipoBalao, 300);
  for (let i = 0; i < 90 && alvo.vivo; i++) { alvo.d = 300; j.passo(1 / 60); }
  return { estourou: !alvo.vivo, jogo: j };
}

teste("todas as rodadas são legíveis e crescem em força", () => {
  const forca = (r: number) => rodada(r).reduce((s, g) => s + g.n * peso(g.tipo), 0);
  for (let r = 1; r <= 80; r++) for (const g of rodada(r)) assert.ok(BALOES[g.tipo] && g.n > 0 && g.intervalo > 0, `rodada ${r}`);
  assert.ok(forca(10) > forca(1) && forca(25) > forca(10) && forca(40) > forca(25) && forca(60) > forca(40));
});

teste("não dá para construir no caminho, fora do mapa ou em cima de outra torre", () => {
  for (let m = 0; m < MAPAS.length; m++) {
    const j = rico(m);
    for (let d = 40; d < j.caminho.comprimento - 40; d += 50) {
      const [x, y] = j.caminho.ponto(d);
      assert.equal(j.cabe(x, y), false);
    }
    assert.equal(j.cabe(-5, 300), false);
    const t = torre(j, "dardo");
    assert.equal(j.cabe(t.x + 10, t.y), false);
  }
});

teste("comprar desconta, vender devolve 70% e sem dinheiro não compra", () => {
  const j = new Jogo(0, 1);
  const t = torre(j, "dardo");
  assert.equal(j.dinheiro, 650 - 200);
  j.vender(t);
  assert.equal(j.dinheiro, 650 - 200 + 140);
  assert.equal(j.colocar("super", ...perto(j, 300)), null);
});

teste("só um caminho de melhoria chega ao nível 3", () => {
  for (const tipo of ORDEM_TORRES) {
    const j = rico();
    const t = torre(j, tipo, 300, 3, 2);
    assert.equal(j.melhorar(t, 1), false, tipo);
    assert.equal(j.melhorar(t, 0), false, tipo);
    assert.equal(TORRES[tipo].caminhos[0].length, 3);
    assert.equal(TORRES[tipo].caminhos[1].length, 3);
  }
});

teste("imunidades: chumbo, preto e branco", () => {
  assert.equal(atacar("dardo", "chumbo").estourou, false);
  assert.equal(atacar("bomba", "chumbo").estourou, true);
  assert.equal(atacar("bomba", "preto").estourou, false);
  assert.equal(atacar("dardo", "preto").estourou, true);
  assert.equal(atacar("gelo", "branco", 2, 0).estourou, false);
  assert.equal(atacar("gelo", "vermelho", 2, 0).estourou, true);
  assert.equal(atacar("tachinha", "chumbo", 3, 0).estourou, true);
  assert.equal(atacar("atirador", "chumbo").estourou, false);
  assert.equal(atacar("atirador", "chumbo", 2, 0).estourou, true);
});

teste("estourar uma camada revela a de dentro e paga $1", () => {
  const j = new Jogo(0, 1);
  const b = (j as any).criar("verde", 100);
  (j as any).ferir(b, 1, "corte", null);
  assert.deepEqual(j.baloes.filter((x) => x.vivo).map((x) => x.tipo), ["azul"]);
  assert.equal(j.dinheiro, 651);
});

teste("dano que sobra atravessa as camadas", () => {
  const j = new Jogo(0, 1);
  const b = (j as any).criar("verde", 100);
  (j as any).ferir(b, 3, "corte", null);
  assert.equal(j.baloes.filter((x) => x.vivo).length, 0);
});

teste("gelo para o balão", () => {
  const j = rico();
  torre(j, "gelo", 300);
  j.comecarRodada();
  (j as any).fila = [];
  const b = (j as any).criar("vermelho", 300);
  j.passo(1 / 60);
  const d = b.d;
  for (let i = 0; i < 30; i++) j.passo(1 / 60);
  assert.equal(b.d, d);
});

teste("sem torres, os balões escapam e tiram vidas até perder", () => {
  const j = new Jogo(2, 2);
  let perdeu = false;
  for (let r = 0; r < 40 && !perdeu; r++) {
    j.comecarRodada();
    for (let i = 0; i < 20000 && j.estado === "rodando"; i++) if (j.passo(1 / 30).some((e) => e.t === "perdeu")) perdeu = true;
  }
  assert.ok(perdeu);
  assert.equal(j.vidas, 0);
  assert.equal(j.comecarRodada(), false);
});

teste("fim de rodada paga bônus e a bananeira rende", () => {
  const j = rico();
  torre(j, "bananeira");
  j.comecarRodada();
  (j as any).fila = [];
  const antes = j.dinheiro;
  j.passo(1 / 60);
  assert.equal(j.estado, "espera");
  assert.equal(j.dinheiro - antes, 101 + 80);
});

teste("salvar e carregar mantém tudo", () => {
  const j = rico(1, 0);
  torre(j, "bomba", 200, 1, 2);
  torre(j, "dardo", 500);
  j.rodada = 12;
  const k = Jogo.carregar(JSON.parse(JSON.stringify(j.salvar())));
  assert.deepEqual(k.salvar(), j.salvar());
  assert.deepEqual(k.atributos(k.torres[0]), j.atributos(j.torres[0]));
});

// equilíbrio: um jogador automático que só compra o que um jogador comum compraria
for (let m = 0; m < MAPAS.length; m++) {
  for (let d = 0; d < DIFICULDADES.length; d++) {
    teste(`robô: ${MAPAS[m].nome} ${DIFICULDADES[d].nome}`, () => {
      const r = jogarSozinho(m, d);
      console.log(`     chegou à rodada ${r.rodada}${r.venceu ? " (venceu)" : ""}, vidas ${r.vidas}, torres ${r.torres}`);
      if (d === 0) assert.ok(r.venceu, "no fácil dá para vencer");
      assert.ok(r.rodada >= 20, "não é impossível no começo");
    });
  }
}

teste("poucas torres baratas não vencem", () => {
  const j = new Jogo(0, 1);
  for (const d of [200, 500, 800]) torre(j, "dardo", d);
  while (j.estado !== "perdeu" && j.rodada < RODADA_FINAL) {
    j.comecarRodada();
    for (let i = 0; i < 20000 && j.estado === "rodando"; i++) j.passo(1 / 30);
  }
  assert.equal(j.estado, "perdeu");
  console.log("     3 torres de dardo caem na rodada", j.rodada);
});

console.log(`${n} testes ok`);
