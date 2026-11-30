// Regras do Uno (108 cartas, até 6 jogadores). Os jogadores são identificados por uma chave (não pelo lugar), porque
// gente pode entrar e sair no meio da partida. Este arquivo não conhece rede nem tela.

export type Cor = "R" | "Y" | "G" | "B"; // vermelho, amarelo, verde, azul
export type Valor = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "pula" | "inverte" | "+2" | "coringa" | "+4";
export interface Carta { id: number; cor: Cor | null; v: Valor } // cor null = coringas

export const CORES: Cor[] = ["R", "Y", "G", "B"];
export const NOME_COR: Record<Cor, string> = { R: "vermelho", Y: "amarelo", G: "verde", B: "azul" };
export const CARTAS_INICIAIS = 7;
export const MAX_JOGADORES = 6;
export const PUNICAO_UNO = 2;

export interface JogadorUno { chave: string; nome: string; mao: Carta[]; disse: boolean; pontos: number; vitorias: number }
export type Fase = "jogando" | "fim";

export interface Partida {
  jogadores: JogadorUno[]; // na ordem da mesa
  monte: Carta[];
  lixo: Carta[]; // o topo é o último
  corAtual: Cor;
  vez: number; // índice em jogadores
  direcao: 1 | -1;
  comprada: number | null; // carta que quem está na vez acabou de comprar (pode jogá-la ou passar)
  acumulado: number; // cartas de +2/+4 empilhadas: quem está na vez responde com outra ou compra tudo
  vulneravel: string | null; // ficou com 1 carta sem dizer "UNO": pode ser pego até o próximo jogar
  fase: Fase;
  vencedor: string | null;
  pontosDaRodada: number;
  rodada: number;
  aviso: string;
  avisoId: number;
}

export function baralho(): Carta[] {
  const b: Carta[] = [];
  const por = (cor: Cor | null, v: Valor): void => { b.push({ id: b.length, cor, v }); };
  for (const cor of CORES) {
    por(cor, "0");
    for (const v of ["1", "2", "3", "4", "5", "6", "7", "8", "9", "pula", "inverte", "+2"] as Valor[]) { por(cor, v); por(cor, v); }
  }
  for (let i = 0; i < 4; i++) { por(null, "coringa"); por(null, "+4"); }
  return b;
}

export function embaralhar<T>(a: T[], rnd: () => number = Math.random): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const ehNumero = (v: Valor): boolean => v.length === 1;
export const valorEmPontos = (c: Carta): number => (c.cor === null ? 50 : ehNumero(c.v) ? Number(c.v) : 20);

export function nomeCarta(c: Carta): string {
  const v = c.v === "pula" ? "Pula" : c.v === "inverte" ? "Inverte" : c.v === "coringa" ? "Coringa" : c.v === "+4" ? "+4" : c.v;
  return c.cor ? `${v} ${NOME_COR[c.cor]}` : v;
}

function avisar(p: Partida, texto: string): void {
  p.aviso = texto;
  p.avisoId++;
}

export const atual = (p: Partida): JogadorUno => p.jogadores[p.vez];
export const achar = (p: Partida, chave: string): JogadorUno | undefined => p.jogadores.find((j) => j.chave === chave);

export function novaPartida(quem: { chave: string; nome: string }[], rnd: () => number = Math.random): Partida {
  const p: Partida = {
    jogadores: quem.map((q) => ({ ...q, mao: [], disse: false, pontos: 0, vitorias: 0 })),
    monte: [], lixo: [], corAtual: "R", vez: 0, direcao: 1, comprada: null, acumulado: 0, vulneravel: null,
    fase: "jogando", vencedor: null, pontosDaRodada: 0, rodada: 0, aviso: "", avisoId: 0,
  };
  comecarRodada(p, rnd);
  return p;
}

export function comecarRodada(p: Partida, rnd: () => number = Math.random): void {
  const b = embaralhar(baralho(), rnd);
  for (const j of p.jogadores) { j.mao = b.splice(0, CARTAS_INICIAIS); j.disse = false; }
  // a carta que abre é sempre um número (cartas de ação voltam para o meio do monte)
  const i = b.findIndex((c) => c.cor !== null && ehNumero(c.v));
  const [abre] = b.splice(i, 1);
  p.lixo = [abre];
  p.corAtual = abre.cor!;
  p.monte = b;
  p.direcao = 1;
  p.vez = p.rodada % p.jogadores.length; // cada rodada começa um adiante
  p.comprada = null;
  p.acumulado = 0;
  p.vulneravel = null;
  p.fase = "jogando";
  p.vencedor = null;
  p.pontosDaRodada = 0;
  p.rodada++;
  avisar(p, `Rodada ${p.rodada}: ${atual(p).nome} começa`);
}

// ---------------- o que pode ser jogado ----------------

export function podeJogar(p: Partida, c: Carta): boolean {
  const topo = p.lixo[p.lixo.length - 1];
  // com cartas de compra empilhadas só vale responder: +4 em cima de +2 ou +4; +2 só em cima de +2
  if (p.acumulado > 0) return c.v === "+4" || (c.v === "+2" && topo.v === "+2");
  if (c.cor === null) return true; // coringa e +4 valem a qualquer momento
  return c.cor === p.corAtual || c.v === topo.v;
}

export function jogaveis(p: Partida, chave: string): number[] {
  const j = achar(p, chave);
  if (!j || p.fase !== "jogando" || atual(p) !== j) return [];
  return j.mao.filter((c) => (p.comprada === null || c.id === p.comprada) && podeJogar(p, c)).map((c) => c.id);
}

// tira cartas do monte (embaralhando o lixo quando acaba); devolve quantas conseguiu
function dar(p: Partida, j: JogadorUno, n: number, rnd: () => number): number {
  let dadas = 0;
  for (let k = 0; k < n; k++) {
    if (p.monte.length === 0 && p.lixo.length > 1) {
      const topo = p.lixo.pop()!;
      p.monte = embaralhar(p.lixo, rnd);
      p.lixo = [topo];
    }
    const c = p.monte.pop();
    if (!c) break; // todas as cartas estão nas mãos
    j.mao.push(c);
    dadas++;
  }
  if (j.mao.length > 2) j.disse = false;
  return dadas;
}

const seguinte = (p: Partida, passos = 1): number => {
  const n = p.jogadores.length;
  return (((p.vez + p.direcao * passos) % n) + n) % n;
};

function passarVez(p: Partida, passos = 1): void {
  p.vez = seguinte(p, passos);
  p.comprada = null;
}

// quando o próximo age, acabou o tempo de pegar quem esqueceu o "UNO"
function fecharJanela(p: Partida, quemAgiu: string): void {
  if (p.vulneravel && p.vulneravel !== quemAgiu) p.vulneravel = null;
}

export function jogar(p: Partida, chave: string, id: number, cor?: Cor, rnd: () => number = Math.random): boolean {
  const j = achar(p, chave);
  if (!j || !jogaveis(p, chave).includes(id)) return false;
  const c = j.mao.find((x) => x.id === id)!;
  if (c.cor === null && !CORES.includes(cor as Cor)) return false; // coringa precisa escolher a cor
  fecharJanela(p, chave);
  j.mao.splice(j.mao.indexOf(c), 1);
  p.lixo.push(c);
  p.corAtual = c.cor ?? cor!;
  p.comprada = null;
  avisar(p, `${j.nome} jogou ${nomeCarta(c)}${c.cor === null ? ` → ${NOME_COR[p.corAtual]}` : ""}`);

  if (j.mao.length === 1 && !j.disse) p.vulneravel = chave;
  else if (p.vulneravel === chave) p.vulneravel = null;

  let passos = 1;
  if (c.v === "inverte") {
    if (p.jogadores.length === 2) passos = 2; // a dois, inverter é o mesmo que pular
    else p.direcao = p.direcao === 1 ? -1 : 1;
  } else if (c.v === "pula") {
    passos = 2;
  }
  const soma = c.v === "+2" ? 2 : c.v === "+4" ? 4 : 0;
  p.acumulado += soma;

  if (j.mao.length === 0) {
    // acabou com uma carta de compra: o próximo compra mesmo assim (conta nos pontos)
    if (p.acumulado > 0) dar(p, p.jogadores[seguinte(p)], p.acumulado, rnd);
    p.acumulado = 0;
    vencer(p, j);
    return true;
  }
  passarVez(p, passos);
  if (soma > 0) {
    const alvo = atual(p);
    const jogada = `${j.nome} jogou ${nomeCarta(c)}${c.cor === null ? ` → ${NOME_COR[p.corAtual]}` : ""}`;
    // quem não tem como responder compra na hora
    if (alvo.mao.some((x) => podeJogar(p, x))) avisar(p, `${jogada}: ${alvo.nome} responde ou compra ${p.acumulado}`);
    else {
      avisar(p, `${jogada}: ${alvo.nome} compra ${p.acumulado} e perde a vez`);
      pagar(p, alvo, rnd);
    }
  }
  return true;
}

// compra tudo o que está empilhado e perde a vez
function pagar(p: Partida, j: JogadorUno, rnd: () => number): void {
  const n = p.acumulado;
  p.acumulado = 0;
  dar(p, j, n, rnd);
  passarVez(p);
}

function vencer(p: Partida, j: JogadorUno): void {
  p.pontosDaRodada = p.jogadores.reduce((s, o) => s + o.mao.reduce((t, c) => t + valorEmPontos(c), 0), 0);
  j.pontos += p.pontosDaRodada;
  j.vitorias++;
  p.vencedor = j.chave;
  p.fase = "fim";
  p.vulneravel = null;
  avisar(p, `${j.nome} venceu a rodada!`);
}

export function comprar(p: Partida, chave: string, rnd: () => number = Math.random): boolean {
  const j = achar(p, chave);
  if (!j || p.fase !== "jogando" || atual(p) !== j || p.comprada !== null) return false;
  fecharJanela(p, chave);
  if (p.vulneravel === chave) p.vulneravel = null;
  if (p.acumulado > 0) {
    avisar(p, `${j.nome} comprou ${p.acumulado} e perdeu a vez`);
    pagar(p, j, rnd);
    return true;
  }
  const n = dar(p, j, 1, rnd);
  const c = n ? j.mao[j.mao.length - 1] : null;
  avisar(p, `${j.nome} comprou uma carta`);
  if (c && podeJogar(p, c)) p.comprada = c.id; // pode jogar a que comprou, ou passar
  else passarVez(p);
  return true;
}

export function passar(p: Partida, chave: string): boolean {
  if (p.fase !== "jogando" || atual(p)?.chave !== chave || p.comprada === null) return false;
  avisar(p, `${atual(p).nome} passou`);
  passarVez(p);
  return true;
}

// pode gritar "UNO": com 2 cartas na própria vez (antes de jogar) ou já com 1
export function podeDizerUno(p: Partida, chave: string): boolean {
  const j = achar(p, chave);
  if (!j || p.fase !== "jogando" || j.disse) return false;
  return j.mao.length === 1 || (j.mao.length === 2 && atual(p) === j && jogaveis(p, chave).length > 0);
}

export function dizerUno(p: Partida, chave: string): boolean {
  if (!podeDizerUno(p, chave)) return false;
  const j = achar(p, chave)!;
  j.disse = true;
  if (p.vulneravel === chave) p.vulneravel = null;
  avisar(p, `${j.nome}: UNO!`);
  return true;
}

export function pegar(p: Partida, chave: string, rnd: () => number = Math.random): boolean {
  const quem = achar(p, chave);
  if (!quem || p.fase !== "jogando" || !p.vulneravel || p.vulneravel === chave) return false;
  const alvo = achar(p, p.vulneravel)!;
  p.vulneravel = null;
  dar(p, alvo, PUNICAO_UNO, rnd);
  avisar(p, `${quem.nome} pegou ${alvo.nome} sem dizer UNO: +${PUNICAO_UNO} cartas`);
  return true;
}

// ---------------- entrar e sair no meio ----------------

// o recém-chegado senta de modo que seja o último a jogar a partir de agora
export function entrarNaPartida(p: Partida, chave: string, nome: string, rnd: () => number = Math.random): boolean {
  if (achar(p, chave) || p.jogadores.length >= MAX_JOGADORES) return false;
  const novo: JogadorUno = { chave, nome, mao: [], disse: false, pontos: 0, vitorias: 0 };
  if (p.direcao === 1) {
    p.jogadores.splice(p.vez, 0, novo);
    p.vez++;
  } else p.jogadores.splice(p.vez + 1, 0, novo);
  if (p.fase === "jogando") dar(p, novo, CARTAS_INICIAIS, rnd);
  avisar(p, `${nome} entrou na partida`);
  return true;
}

export function sairDaPartida(p: Partida, chave: string, rnd: () => number = Math.random): boolean {
  const i = p.jogadores.findIndex((j) => j.chave === chave);
  if (i < 0) return false;
  const eraAVez = i === p.vez;
  const [j] = p.jogadores.splice(i, 1);
  // as cartas voltam para o monte
  p.monte = embaralhar([...p.monte, ...j.mao], rnd);
  if (p.vulneravel === chave) p.vulneravel = null;
  const n = p.jogadores.length;
  if (n === 0) { p.vez = 0; return true; }
  if (i < p.vez) p.vez--;
  else if (eraAVez) {
    // a vez passa para quem vinha depois, no sentido do jogo
    p.vez = p.direcao === 1 ? i % n : (i - 1 + n) % n;
    p.comprada = null;
    p.acumulado = 0; // a punição era dele: some junto
  }
  if (p.vez >= n) p.vez = 0;
  avisar(p, `${j.nome} saiu da partida`);
  return true;
}

// ---------------- o que cada um enxerga ----------------

export interface VistaJogador { chave: string; nome: string; qtd: number; disse: boolean; bot: boolean; conectado: boolean; pontos: number; vitorias: number }

export interface Vista {
  t: "estado";
  eu: number; // meu índice em jogadores
  jogadores: VistaJogador[];
  mao: Carta[];
  topo: Carta;
  corAtual: Cor;
  vez: number;
  direcao: 1 | -1;
  noMonte: number;
  jogaveis: number[];
  podeComprar: boolean;
  podePassar: boolean;
  acumulado: number;
  podeUno: boolean;
  alvo: string | null; // nome de quem posso pegar sem UNO
  fase: Fase;
  vencedor: string | null; // nome
  euVenci: boolean;
  pontosDaRodada: number;
  rodada: number;
  aviso: string;
  avisoId: number;
}

export function vistaPara(p: Partida, chave: string, info: (chave: string) => { bot: boolean; conectado: boolean }): Vista {
  const eu = p.jogadores.findIndex((j) => j.chave === chave);
  const j = p.jogadores[eu];
  const minhaVez = p.fase === "jogando" && eu === p.vez;
  const alvo = p.vulneravel && p.vulneravel !== chave ? achar(p, p.vulneravel) : undefined;
  return {
    t: "estado",
    eu,
    jogadores: p.jogadores.map((o) => ({ chave: o.chave === chave ? "eu" : String(p.jogadores.indexOf(o)), nome: o.nome, qtd: o.mao.length, disse: o.disse, ...info(o.chave), pontos: o.pontos, vitorias: o.vitorias })),
    mao: j?.mao ?? [],
    topo: p.lixo[p.lixo.length - 1],
    corAtual: p.corAtual,
    vez: p.vez,
    direcao: p.direcao,
    noMonte: p.monte.length,
    jogaveis: jogaveis(p, chave),
    podeComprar: minhaVez && p.comprada === null,
    podePassar: minhaVez && p.comprada !== null,
    acumulado: p.acumulado,
    podeUno: podeDizerUno(p, chave),
    alvo: alvo?.nome ?? null,
    fase: p.fase,
    vencedor: p.vencedor ? achar(p, p.vencedor)?.nome ?? "" : null,
    euVenci: p.vencedor === chave,
    pontosDaRodada: p.pontosDaRodada,
    rodada: p.rodada,
    aviso: p.aviso,
    avisoId: p.avisoId,
  };
}
