import assert from "node:assert/strict";
import {
  atual, baralho, comprar, dizerUno, entrarNaPartida, jogar, jogaveis, novaPartida, passar, pegar, sairDaPartida, vistaPara,
  type Carta, type Cor, type Partida, type Valor,
} from "../src/regras.ts";

let ok = 0;
function teste(nome: string, f: () => void): void {
  f();
  ok++;
  console.log("ok -", nome);
}

let prox = 1000;
const c = (cor: Cor | null, v: Valor): Carta => ({ id: prox++, cor, v });
// partida montada à mão: n jogadores, topo escolhido, vez do 0
function montar(maos: Carta[][], topo: Carta = c("R", "5"), monte: Carta[] = [c("G", "1"), c("G", "2"), c("G", "3"), c("G", "4"), c("G", "6"), c("G", "7"), c("G", "8"), c("G", "9")]): Partida {
  const p = novaPartida(maos.map((_, i) => ({ chave: "j" + i, nome: "J" + i })));
  p.jogadores.forEach((j, i) => (j.mao = [...maos[i]]));
  p.lixo = [topo];
  p.corAtual = topo.cor!;
  p.monte = [...monte];
  p.vez = 0;
  return p;
}
const resto = (): Carta[] => [c("Y", "1"), c("Y", "2"), c("Y", "3")];

teste("baralho oficial: 108 cartas", () => {
  const b = baralho();
  assert.equal(b.length, 108);
  assert.equal(new Set(b.map((x) => x.id)).size, 108);
  assert.equal(b.filter((x) => x.cor === "R").length, 25);
  assert.equal(b.filter((x) => x.v === "0").length, 4);
  assert.equal(b.filter((x) => x.v === "+4").length, 4);
  assert.equal(b.filter((x) => x.v === "coringa").length, 4);
});

teste("começo: 7 cartas cada, abre com número, de 2 a 6 jogadores", () => {
  for (let n = 2; n <= 6; n++) {
    const p = novaPartida(Array.from({ length: n }, (_, i) => ({ chave: String(i), nome: String(i) })));
    assert.ok(p.jogadores.every((j) => j.mao.length === 7));
    assert.ok(p.lixo[0].v.length === 1 && p.lixo[0].cor !== null);
    assert.equal(p.monte.length, 108 - 7 * n - 1);
  }
});

teste("vale mesma cor, mesmo símbolo ou coringa", () => {
  const mao = [c("R", "1"), c("B", "5"), c("B", "7"), c(null, "coringa")];
  const p = montar([mao, resto()]);
  assert.deepEqual(jogaveis(p, "j0"), [mao[0].id, mao[1].id, mao[3].id]);
  assert.equal(jogar(p, "j0", mao[2].id), false);
  assert.equal(jogar(p, "j1", p.jogadores[1].mao[0].id), false); // não é a vez
});

teste("coringa exige cor; +4 vale a qualquer momento", () => {
  const coringa = c(null, "coringa"), quatro = c(null, "+4");
  const p = montar([[coringa, quatro, c("R", "1"), c("G", "1")], resto(), resto()]);
  assert.ok(jogaveis(p, "j0").includes(quatro.id)); // mesmo tendo a cor da mesa
  assert.equal(jogar(p, "j0", coringa.id), false);
  assert.ok(jogar(p, "j0", coringa.id, "B"));
  assert.equal(p.corAtual, "B");
  const q = montar([[quatro, c("G", "1"), c("G", "2")], resto(), resto()]);
  assert.ok(jogar(q, "j0", quatro.id, "G"));
  assert.equal(q.jogadores[1].mao.length, 7); // +4
  assert.equal(atual(q).chave, "j2"); // perdeu a vez
});

teste("pula, +2 e inverte (a dois, inverte vale como pula)", () => {
  const p = montar([[c("R", "pula"), c("R", "1"), c("R", "2")], resto(), resto()]);
  jogar(p, "j0", p.jogadores[0].mao[0].id);
  assert.equal(atual(p).chave, "j2");
  const q = montar([[c("R", "+2"), c("R", "1"), c("R", "2")], resto(), resto()]);
  jogar(q, "j0", q.jogadores[0].mao[0].id);
  assert.equal(q.jogadores[1].mao.length, 5);
  assert.equal(atual(q).chave, "j2");
  const r = montar([[c("R", "inverte"), c("R", "1"), c("R", "2")], resto(), resto()]);
  jogar(r, "j0", r.jogadores[0].mao[0].id);
  assert.equal(r.direcao, -1);
  assert.equal(atual(r).chave, "j2");
  const s = montar([[c("R", "inverte"), c("R", "1"), c("R", "2")], resto()]);
  jogar(s, "j0", s.jogadores[0].mao[0].id);
  assert.equal(atual(s).chave, "j0");
});

teste("comprar: se a carta serve pode jogar só ela ou passar; senão passa sozinho", () => {
  const guardada = c("R", "9");
  const p = montar([[c("B", "1"), guardada, c("B", "2")], resto()], c("R", "5"), [c("R", "3")]);
  assert.ok(comprar(p, "j0"));
  assert.equal(atual(p).chave, "j0");
  assert.deepEqual(jogaveis(p, "j0"), [p.comprada]); // só a comprada
  assert.equal(comprar(p, "j0"), false);
  assert.ok(passar(p, "j0"));
  assert.equal(atual(p).chave, "j1");
  const q = montar([[c("B", "1")], resto()], c("R", "5"), [c("G", "3")]);
  comprar(q, "j0");
  assert.equal(atual(q).chave, "j1");
  assert.equal(passar(q, "j1"), false); // não pode passar sem comprar
});

teste("monte vazio: o lixo vira monte", () => {
  const p = montar([[c("B", "1")], resto()], c("R", "5"), []);
  p.lixo = [c("G", "1"), c("G", "2"), c("R", "5")];
  comprar(p, "j0");
  assert.equal(p.jogadores[0].mao.length, 2);
  assert.equal(p.lixo.length, 1);
  assert.equal(p.lixo[0].v, "5");
});

teste("UNO: quem diz fica protegido; quem esquece pode ser pego até o próximo agir", () => {
  const a = c("R", "1");
  const p = montar([[a, c("R", "2")], resto(), resto()]);
  assert.ok(dizerUno(p, "j0"));
  jogar(p, "j0", a.id);
  assert.equal(p.vulneravel, null);
  assert.equal(pegar(p, "j1"), false);

  const b = c("R", "1");
  const q = montar([[b, c("R", "2")], [c("R", "3"), ...resto()], resto()]);
  jogar(q, "j0", b.id); // esqueceu
  assert.equal(q.vulneravel, "j0");
  assert.equal(vistaPara(q, "j2", () => ({ bot: false, conectado: true })).alvo, "J0");
  assert.equal(pegar(q, "j0"), false);
  assert.ok(pegar(q, "j2"));
  assert.equal(q.jogadores[0].mao.length, 3);

  const d = c("R", "1");
  const r = montar([[d, c("R", "2")], [c("R", "3"), ...resto()], resto()]);
  jogar(r, "j0", d.id);
  jogar(r, "j1", r.jogadores[1].mao[0].id); // o próximo jogou: acabou a chance
  assert.equal(pegar(r, "j2"), false);

  const e = c("R", "1");
  const s = montar([[e, c("R", "2")], resto(), resto()]);
  jogar(s, "j0", e.id);
  assert.ok(dizerUno(s, "j0")); // lembrou antes de alguém pegar
  assert.equal(pegar(s, "j1"), false);
});

teste("bater: vence, soma os pontos das mãos dos outros (e o +2 final conta)", () => {
  const ult = c("R", "+2");
  const p = montar([[ult], [c("B", "7"), c(null, "coringa")], [c("G", "pula")]], c("R", "5"), [c("Y", "3"), c("Y", "4")]);
  assert.ok(jogar(p, "j0", ult.id));
  assert.equal(p.fase, "fim");
  assert.equal(p.vencedor, "j0");
  assert.equal(p.pontosDaRodada, 7 + 50 + 3 + 4 + 20);
  assert.equal(p.jogadores[0].vitorias, 1);
});

teste("entrar no meio: 7 cartas e é o último a jogar, nos dois sentidos", () => {
  for (const direcao of [1, -1] as const) {
    const p = montar([resto(), resto(), resto()], c("R", "5"), baralho().slice(0, 30));
    p.vez = 1;
    p.direcao = direcao;
    assert.ok(entrarNaPartida(p, "novo", "Novo"));
    assert.equal(atual(p).chave, "j1"); // continua a vez de quem estava
    assert.equal(p.jogadores.find((j) => j.chave === "novo")!.mao.length, 7);
    const ordem: string[] = [];
    for (let k = 0; k < 4; k++) ordem.push(p.jogadores[(((p.vez + direcao * k) % 4) + 4) % 4].chave);
    assert.equal(ordem[3], "novo", "direção " + direcao + ": " + ordem.join(","));
    assert.equal(entrarNaPartida(p, "novo", "Novo"), false);
  }
});

teste("máximo de 6 jogadores", () => {
  const p = montar(Array.from({ length: 6 }, resto), c("R", "5"), baralho().slice(0, 30));
  assert.equal(entrarNaPartida(p, "x", "X"), false);
});

teste("sair no meio: cartas voltam ao monte e a vez segue certa", () => {
  for (const direcao of [1, -1] as const) {
    for (let vez = 0; vez < 4; vez++) {
      for (let sai = 0; sai < 4; sai++) {
        const p = montar([resto(), resto(), resto(), resto()]);
        p.vez = vez;
        p.direcao = direcao;
        const monte = p.monte.length;
        const esperado = sai === vez ? p.jogadores[(((vez + direcao) % 4) + 4) % 4].chave : p.jogadores[vez].chave;
        assert.ok(sairDaPartida(p, "j" + sai));
        assert.equal(p.jogadores.length, 3);
        assert.equal(p.monte.length, monte + 3);
        assert.equal(atual(p).chave, esperado, `dir ${direcao} vez ${vez} sai ${sai}`);
      }
    }
  }
});

teste("ninguém enxerga a mão dos outros", () => {
  const p = novaPartida([{ chave: "uid-secreto-a", nome: "A" }, { chave: "uid-secreto-b", nome: "B" }]);
  const v = JSON.stringify(vistaPara(p, "uid-secreto-a", () => ({ bot: false, conectado: true })));
  for (const x of p.jogadores[1].mao) if (x.id !== p.lixo[0].id) assert.ok(!v.includes(`"id":${x.id},`));
  assert.ok(!v.includes("uid-secreto"), "a identidade dos jogadores não vai para a tela dos outros");
});

const todos = (p: Partida): number => p.jogadores.reduce((s, j) => s + j.mao.length, 0) + p.monte.length + p.lixo.length;
const muitas = (): Carta[] => baralho().slice(0, 40);

teste("+4 em cima de +2: escolhe a cor e a soma passa adiante", () => {
  const dois = c("R", "+2"), quatro = c(null, "+4");
  const p = montar([[dois, c("R", "1"), c("R", "2")], [quatro, c("R", "9"), c("Y", "1")], resto()], c("R", "5"), muitas());
  jogar(p, "j0", dois.id);
  assert.equal(p.acumulado, 2);
  assert.equal(atual(p).chave, "j1");
  assert.equal(p.jogadores[1].mao.length, 3); // ainda não comprou: pode responder
  assert.deepEqual(jogaveis(p, "j1"), [quatro.id]); // o 9 vermelho não vale agora
  assert.equal(jogar(p, "j1", quatro.id), false); // precisa da cor
  assert.ok(jogar(p, "j1", quatro.id, "B"));
  assert.equal(p.corAtual, "B");
  // o j2 não tem como responder: compra 6 e perde a vez
  assert.equal(p.jogadores[2].mao.length, 3 + 6);
  assert.equal(p.acumulado, 0);
  assert.equal(atual(p).chave, "j0");
});

teste("+2 em cima de +2 vale; +2 em cima de +4 não; +4 em cima de +4 vale", () => {
  const a = c("R", "+2"), b = c("G", "+2");
  const p = montar([[a, c("R", "1"), c("R", "2")], [b, c("Y", "1"), c("Y", "2")], [c("B", "+2"), c(null, "+4"), c("Y", "3")]], c("R", "5"), muitas());
  jogar(p, "j0", a.id);
  assert.ok(jogar(p, "j1", b.id));
  assert.equal(p.acumulado, 4);
  const [azul, quatro] = p.jogadores[2].mao;
  assert.deepEqual(jogaveis(p, "j2"), [azul.id, quatro.id]);
  assert.ok(jogar(p, "j2", quatro.id, "Y"));
  assert.equal(p.jogadores[0].mao.length, 2 + 8); // j0 não responde

  const q4 = c(null, "+4"), outro = c(null, "+4"), mais2 = c("G", "+2");
  const q = montar([[q4, c("R", "1"), c("R", "2")], [mais2, outro, c("Y", "2")], resto()], c("R", "5"), muitas());
  jogar(q, "j0", q4.id, "G");
  assert.deepEqual(jogaveis(q, "j1"), [outro.id]);
  assert.equal(jogar(q, "j1", mais2.id), false);
  assert.ok(jogar(q, "j1", outro.id, "R"));
  assert.equal(q.jogadores[2].mao.length, 3 + 8);
});

teste("quem pode responder também pode preferir comprar a soma toda", () => {
  const a = c("R", "+2");
  const p = montar([[a, c("R", "1"), c("R", "2")], [c(null, "+4"), c("Y", "1")], resto()], c("R", "5"), muitas());
  jogar(p, "j0", a.id);
  const v = vistaPara(p, "j1", () => ({ bot: false, conectado: true }));
  assert.equal(v.acumulado, 2);
  assert.equal(v.podeComprar, true);
  const antes = todos(p);
  assert.ok(comprar(p, "j1"));
  assert.equal(p.jogadores[1].mao.length, 4);
  assert.equal(p.acumulado, 0);
  assert.equal(atual(p).chave, "j2");
  assert.equal(todos(p), antes);
});

teste("acabar com uma carta de compra soma o que estava empilhado; quem sai leva a punição junto", () => {
  const a = c("R", "+2"), ult = c(null, "+4");
  const p = montar([[a, c("R", "1"), c("R", "2")], [ult], [c("G", "1")]], c("R", "5"), muitas());
  jogar(p, "j0", a.id);
  assert.ok(jogar(p, "j1", ult.id, "G"));
  assert.equal(p.fase, "fim");
  assert.equal(p.jogadores[2].mao.length, 1 + 6);

  const d = c("R", "+2");
  const q = montar([[d, c("R", "1"), c("R", "2")], [c(null, "+4"), c("Y", "1")], resto()], c("R", "5"), muitas());
  jogar(q, "j0", d.id);
  sairDaPartida(q, "j1");
  assert.equal(q.acumulado, 0);
  assert.equal(atual(q).chave, "j2");
});

console.log(`\n${ok} testes passaram`);
