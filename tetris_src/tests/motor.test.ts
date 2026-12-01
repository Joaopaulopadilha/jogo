import assert from "node:assert/strict";
import { ALTURA, FORMAS, Jogo, LARGURA, MAX_ADIAMENTOS, OCULTAS, TIPOS, TRAVA, intervalo, type Tipo } from "../src/motor.ts";

let n = 0;
function teste(nome: string, fn: () => void): void {
  fn();
  n++;
  console.log("ok -", nome);
}

function sorteioFixo(semente = 1): () => number {
  let s = semente;
  return () => ((s = (s * 48271) % 2147483647) / 2147483647);
}
const novo = (nivel = 1): Jogo => new Jogo(nivel, sorteioFixo());
const por = (j: Jogo, tipo: Tipo, x = 3, y = OCULTAS, giro = 0): void => { j.peca = { tipo, x, y, giro }; };
// desenha as linhas de baixo do tabuleiro: "#" ocupado, "." vazio
function montar(j: Jogo, linhas: string[]): void {
  linhas.forEach((l, i) => {
    j.tabuleiro[ALTURA - linhas.length + i] = [...l].map((c) => (c === "#" ? "Z" : null));
  });
}
const terminarLimpeza = (j: Jogo) => j.passo(1);

teste("cada peça tem 4 casas em todos os giros", () => {
  for (const t of TIPOS) for (const g of FORMAS[t]) assert.equal(new Set(g.map(String)).size, 4);
});

teste("saco de 7: cada grupo de 7 peças tem uma de cada", () => {
  const j = novo();
  const saidas: Tipo[] = [j.peca.tipo];
  while (saidas.length < 70) {
    j.derrubar();
    j.tabuleiro.forEach((l) => l.fill(null));
    if (j.estado === "limpando") terminarLimpeza(j);
    saidas.push(j.peca.tipo);
  }
  for (let i = 0; i < 70; i += 7) assert.equal(new Set(saidas.slice(i, i + 7)).size, 7);
});

teste("a peça não atravessa as paredes", () => {
  const j = novo();
  for (const t of TIPOS) {
    por(j, t);
    while (j.mover(-1));
    assert.equal(Math.min(...j.casas().map(([x]) => x)), 0);
    while (j.mover(1));
    assert.equal(Math.max(...j.casas().map(([x]) => x)), LARGURA - 1);
  }
});

teste("giro encostado na parede usa o deslocamento", () => {
  const j = novo();
  por(j, "I", 0, 10, 1);
  while (j.mover(-1));
  assert.ok(j.girar(1), "o I em pé na parede consegue deitar");
  assert.ok(j.casas().every(([x]) => x >= 0 && x < LARGURA));
});

teste("quatro giros voltam à posição original", () => {
  const j = novo();
  for (const t of TIPOS) {
    por(j, t, 3, 10);
    const antes = JSON.stringify(j.peca);
    for (let i = 0; i < 4; i++) j.girar(1);
    assert.equal(JSON.stringify(j.peca), antes);
  }
});

teste("queda direta pontua 2 por linha e trava na hora", () => {
  const j = novo();
  por(j, "O", 4);
  const dist = j.fantasmaY() - j.peca.y;
  j.derrubar();
  assert.equal(j.pontos, dist * 2);
  assert.equal(j.tabuleiro[ALTURA - 1][4], "O");
});

teste("Tetris vale 800 x nível e o seguinte vale 50% a mais", () => {
  const j = novo();
  const quatro = () => {
    j.tabuleiro.forEach((l) => l.fill(null));
    montar(j, ["#.........", "#########.", "#########.", "#########.", "#########."]);
    por(j, "I", 7, OCULTAS, 1); // em pé na coluna 9
    const antes = j.pontos;
    const dist = j.fantasmaY() - j.peca.y;
    j.derrubar();
    return j.pontos - antes - dist * 2;
  };
  assert.equal(quatro(), 800);
  terminarLimpeza(j);
  assert.equal(j.linhas, 4);
  assert.equal(quatro(), 800 * 1.5 + 50);
});

teste("linhas cheias somem e o resto desce", () => {
  const j = novo();
  montar(j, ["#.........", "####..####"]);
  por(j, "O", 4);
  j.derrubar();
  assert.equal(j.estado, "limpando");
  terminarLimpeza(j);
  assert.equal(j.linhas, 1);
  assert.equal(j.tabuleiro[ALTURA - 1].map((c) => (c ? "#" : ".")).join(""), "#...##....");
});

teste("tabuleiro limpo dá bônus", () => {
  const j = novo();
  montar(j, ["####..####", "####..####"]);
  por(j, "O", 4);
  j.derrubar();
  const eventos = terminarLimpeza(j);
  assert.ok(eventos.some((e) => e.t === "jogada" && e.nome === "Tabuleiro limpo!" && e.pontos === 2000));
});

teste("giro em T é reconhecido", () => {
  const j = novo();
  montar(j, ["###.......", "##...#####", "###.######"]);
  por(j, "T", 2, ALTURA - 3, 1);
  assert.ok(j.girar(1));
  j.derrubar();
  const ev = j.passo(0).find((e) => e.t === "jogada");
  assert.ok(ev && ev.t === "jogada" && ev.nome === "Giro T · Duplo", JSON.stringify(ev));
  assert.equal(ev.pontos, 1200);
});

teste("guardar troca a peça só uma vez por turno", () => {
  const j = novo();
  const primeira = j.peca.tipo, segunda = j.fila[0];
  assert.ok(j.guardar());
  assert.equal(j.guardada, primeira);
  assert.equal(j.peca.tipo, segunda);
  assert.equal(j.guardar(), false);
  j.derrubar();
  assert.ok(j.guardar());
  assert.equal(j.peca.tipo, primeira);
});

teste("no chão a peça espera meio segundo antes de travar", () => {
  const j = novo();
  por(j, "O", 4, ALTURA - 2);
  j.passo(TRAVA - 0.05);
  assert.equal(j.tabuleiro[ALTURA - 1][4], null);
  j.passo(0.1);
  assert.equal(j.tabuleiro[ALTURA - 1][4], "O");
});

teste("mexer sem parar não segura a peça para sempre", () => {
  const j = novo();
  por(j, "O", 4, ALTURA - 2);
  let i = 0;
  while (j.tabuleiro[ALTURA - 1].every((c) => !c) && i < 100) {
    j.passo(TRAVA * 0.8);
    j.mover(i++ % 2 ? 1 : -1);
  }
  assert.ok(i <= MAX_ADIAMENTOS + 2, `travou depois de ${i} movimentos`);
});

teste("gravidade acelera com o nível", () => {
  assert.equal(intervalo(1), 1);
  for (let l = 2; l <= 20; l++) assert.ok(intervalo(l) < intervalo(l - 1));
  const j = novo();
  por(j, "T", 3, 6);
  j.passo(1.001);
  assert.equal(j.peca.y, 7);
  j.passo(0.2, true);
  assert.ok(j.peca.y >= 10, "queda acelerada");
});

teste("sobe de nível a cada 10 linhas, a partir do nível escolhido", () => {
  const j = novo(3);
  for (let i = 0; i < 30; i++) {
    j.tabuleiro.forEach((l) => l.fill(null));
    montar(j, ["####..####"]);
    por(j, "O", 4);
    j.derrubar();
    terminarLimpeza(j);
  }
  assert.equal(j.linhas, 30);
  assert.equal(j.nivel, 4);
});

teste("o jogo acaba quando a pilha chega ao topo", () => {
  const j = novo();
  for (let i = 0; i < 100 && j.estado !== "fim"; i++) j.derrubar();
  assert.equal(j.estado, "fim");
  assert.equal(j.mover(1), false);
});

teste("1000 partidas aleatórias sem erro nem casa perdida", () => {
  const r = sorteioFixo(99);
  for (let p = 0; p < 1000; p++) {
    const j = new Jogo(1 + Math.floor(r() * 15), r);
    for (let i = 0; i < 600 && j.estado !== "fim"; i++) {
      const a = Math.floor(r() * 8);
      if (a === 0) j.mover(-1);
      else if (a === 1) j.mover(1);
      else if (a === 2) j.girar(1);
      else if (a === 3) j.girar(-1);
      else if (a === 4) j.guardar();
      else if (a === 5 && r() < 0.5) j.derrubar();
      else j.passo(r() * 0.4, a === 6);
      assert.equal(j.tabuleiro.length, ALTURA);
      if (j.estado === "jogando") assert.ok(j.cabe(j.peca), "peça sobreposta");
    }
  }
});

console.log(`${n} testes ok`);
