// Tabelas do jogo: balões, torres e melhorias, mapas, rodadas e dificuldades.

export const LARGURA = 960;
export const ALTURA = 600;
export const MEIA_ESTRADA = 22; // metade da largura do caminho
export const RAIO_TORRE = 20;
export const RODADA_FINAL = 40;

// ---------------- balões ----------------

export type TipoBalao = "vermelho" | "azul" | "verde" | "amarelo" | "rosa" | "preto" | "branco" | "chumbo" | "arcoiris" | "ceramica" | "zepelim";
export type Dano = "corte" | "explosao" | "gelo" | "energia";

export interface DefBalao { nome: string; cor: string; vel: number; vida: number; filhos: TipoBalao[]; raio: number; imune: Dano[] }

export const BALOES: Record<TipoBalao, DefBalao> = {
  vermelho: { nome: "Vermelho", cor: "#e5393f", vel: 58, vida: 1, filhos: [], raio: 13, imune: [] },
  azul: { nome: "Azul", cor: "#2f86e8", vel: 76, vida: 1, filhos: ["vermelho"], raio: 14, imune: [] },
  verde: { nome: "Verde", cor: "#4caf3d", vel: 98, vida: 1, filhos: ["azul"], raio: 15, imune: [] },
  amarelo: { nome: "Amarelo", cor: "#ffd21f", vel: 150, vida: 1, filhos: ["verde"], raio: 15, imune: [] },
  rosa: { nome: "Rosa", cor: "#ff6fae", vel: 180, vida: 1, filhos: ["amarelo"], raio: 15, imune: [] },
  preto: { nome: "Preto", cor: "#23252b", vel: 98, vida: 1, filhos: ["rosa", "rosa"], raio: 12, imune: ["explosao"] },
  branco: { nome: "Branco", cor: "#f2f4f8", vel: 108, vida: 1, filhos: ["rosa", "rosa"], raio: 12, imune: ["gelo"] },
  chumbo: { nome: "Chumbo", cor: "#7d8794", vel: 54, vida: 1, filhos: ["preto", "preto"], raio: 15, imune: ["corte", "gelo"] },
  arcoiris: { nome: "Arco-íris", cor: "#b45cff", vel: 125, vida: 1, filhos: ["preto", "branco"], raio: 16, imune: [] },
  ceramica: { nome: "Cerâmica", cor: "#b9763c", vel: 135, vida: 10, filhos: ["arcoiris", "arcoiris"], raio: 17, imune: [] },
  zepelim: { nome: "Zepelim", cor: "#3567c9", vel: 38, vida: 200, filhos: ["ceramica", "ceramica", "ceramica", "ceramica"], raio: 40, imune: ["gelo"] },
};

// quantas vidas um balão tira se escapar (tudo o que tem dentro)
export function peso(t: TipoBalao): number {
  const d = BALOES[t];
  return d.vida + d.filhos.reduce((s, f) => s + peso(f), 0);
}

// ---------------- torres ----------------

export type TipoTorre = "dardo" | "tachinha" | "bomba" | "gelo" | "atirador" | "super" | "bananeira";

export interface Atributos {
  alcance: number;
  recarga: number; // segundos entre ataques
  dano: number;
  perfura: number; // quantos balões cada projétil (ou explosão) atinge
  tiros: number; // projéteis por ataque
  tipoDano: Dano;
  explosao: number; // raio da explosão
  estilhacos: number; // explosões menores depois da principal
  congela: number; // segundos parado
  lentidao: number; // segundos lento depois de descongelar
  fogo: boolean; // anel em volta em vez de projéteis
  espinhos: boolean; // projétil grande
  renda: number; // dinheiro por rodada
  cura: number; // vidas por rodada
}

const BASE: Atributos = { alcance: 120, recarga: 1, dano: 1, perfura: 1, tiros: 1, tipoDano: "corte", explosao: 0, estilhacos: 0, congela: 0, lentidao: 0, fogo: false, espinhos: false, renda: 0, cura: 0 };

export interface Melhoria { nome: string; preco: number; texto: string; aplica: (a: Atributos) => void }
export interface DefTorre { nome: string; preco: number; cor: string; texto: string; base: Atributos; caminhos: [Melhoria[], Melhoria[]] }

const m = (nome: string, preco: number, texto: string, aplica: Melhoria["aplica"]): Melhoria => ({ nome, preco, texto, aplica });

export const TORRES: Record<TipoTorre, DefTorre> = {
  dardo: {
    nome: "Dardo", preco: 200, cor: "#a8743d", texto: "Barata e boa no começo. Não fura chumbo.",
    base: { ...BASE, alcance: 125, recarga: 0.9, perfura: 2 },
    caminhos: [
      [m("Ponta afiada", 140, "Fura +1 balão", (a) => (a.perfura += 1)), m("Navalha", 220, "Fura +2 balões", (a) => (a.perfura += 2)),
        m("Bola de espinhos", 650, "Projétil grande, fura 20", (a) => { a.perfura = 20; a.espinhos = true; a.dano = 2; })],
      [m("Mira longa", 100, "Mais alcance", (a) => (a.alcance += 30)), m("Mãos rápidas", 190, "Atira mais rápido", (a) => (a.recarga *= 0.72)),
        m("Três dardos", 480, "Lança 3 de uma vez", (a) => (a.tiros = 3))],
    ],
  },
  tachinha: {
    nome: "Tachinhas", preco: 280, cor: "#e0569b", texto: "Dispara para todos os lados. Ótima nas curvas.",
    base: { ...BASE, alcance: 80, recarga: 1.3, tiros: 8 },
    caminhos: [
      [m("Mais rápida", 150, "Atira mais rápido", (a) => (a.recarga *= 0.75)), m("Turbo", 260, "Ainda mais rápido", (a) => (a.recarga *= 0.7)),
        m("Anel de fogo", 900, "Queima tudo em volta, até chumbo", (a) => { a.fogo = true; a.tipoDano = "energia"; a.dano = 2; a.perfura = 40; a.alcance += 10; })],
      [m("Alcance", 120, "Mais alcance", (a) => (a.alcance += 18)), m("Doze", 220, "12 tachinhas", (a) => (a.tiros = 12)),
        m("Chuva", 520, "16 tachinhas que furam 2", (a) => { a.tiros = 16; a.perfura += 1; a.alcance += 10; })],
    ],
  },
  bomba: {
    nome: "Canhão", preco: 500, cor: "#4a4f5c", texto: "Explode vários, inclusive chumbo. Não afeta preto.",
    base: { ...BASE, alcance: 140, recarga: 1.4, perfura: 18, tipoDano: "explosao", explosao: 52 },
    caminhos: [
      [m("Bomba maior", 260, "Explosão maior", (a) => { a.explosao += 20; a.perfura += 8; }), m("Pólvora forte", 500, "Dano 2", (a) => (a.dano = 2)),
        m("Demolidora", 1500, "Dano 6", (a) => (a.dano = 6))],
      [m("Cano longo", 200, "Mais alcance", (a) => (a.alcance += 35)), m("Recarga", 320, "Atira mais rápido", (a) => (a.recarga *= 0.7)),
        m("Fragmentação", 900, "Solta explosões menores", (a) => (a.estilhacos = 6))],
    ],
  },
  gelo: {
    nome: "Gelo", preco: 400, cor: "#6fd6f5", texto: "Congela quem está perto. Não pega branco nem chumbo.",
    base: { ...BASE, alcance: 80, recarga: 2.4, dano: 0, perfura: 25, tipoDano: "gelo", congela: 1.2 },
    caminhos: [
      [m("Gelo duro", 220, "Congela por mais tempo", (a) => (a.congela += 0.5)), m("Estalactite", 380, "Também causa dano", (a) => (a.dano = 1)),
        m("Zero absoluto", 1200, "Congela qualquer balão, menos zepelim", (a) => { a.tipoDano = "energia"; a.dano = 2; })],
      [m("Vento frio", 150, "Mais alcance", (a) => (a.alcance += 22)), m("Arrepio", 280, "Ficam lentos depois", (a) => (a.lentidao = 2)),
        m("Nevasca", 850, "Congela bem mais vezes", (a) => (a.recarga *= 0.6))],
    ],
  },
  atirador: {
    nome: "Atirador", preco: 350, cor: "#5b7a3a", texto: "Alcança o mapa inteiro. Tiro certeiro.",
    base: { ...BASE, alcance: 2000, recarga: 1.5, dano: 2 },
    caminhos: [
      [m("Calibre maior", 320, "Dano 4", (a) => (a.dano = 4)), m("Anti-chumbo", 900, "Dano 8 e fura chumbo", (a) => { a.dano = 8; a.tipoDano = "energia"; }),
        m("Aleijador", 2600, "Dano 28", (a) => (a.dano = 28))],
      [m("Gatilho leve", 260, "Atira mais rápido", (a) => (a.recarga *= 0.7)), m("Semiautomático", 550, "Ainda mais rápido", (a) => (a.recarga *= 0.7)),
        m("Metralhadora", 2000, "Atira sem parar", (a) => (a.recarga *= 0.35))],
    ],
  },
  super: {
    nome: "Super", preco: 2500, cor: "#2f6fe0", texto: "Atira rápido demais. Cara, mas decide o jogo.",
    base: { ...BASE, alcance: 150, recarga: 0.09 },
    caminhos: [
      [m("Visão ampla", 1000, "Mais alcance", (a) => (a.alcance += 40)), m("Laser", 2500, "Fura chumbo e fura 2", (a) => { a.tipoDano = "energia"; a.perfura = 2; }),
        m("Plasma", 4500, "Dano 2 e fura 4", (a) => { a.dano = 2; a.perfura = 4; })],
      [m("Dardo duplo", 900, "Fura +1", (a) => (a.perfura += 1)), m("Três dardos", 2800, "Lança 3 de uma vez", (a) => (a.tiros = 3)),
        m("Fúria", 5000, "Quase o dobro de velocidade", (a) => (a.recarga *= 0.6))],
    ],
  },
  bananeira: {
    nome: "Bananeira", preco: 800, cor: "#f2c81d", texto: "Não ataca: rende dinheiro a cada rodada.",
    base: { ...BASE, alcance: 0, recarga: 99, dano: 0, renda: 80 },
    caminhos: [
      [m("Mais cachos", 350, "+$50 por rodada", (a) => (a.renda += 50)), m("Adubo", 700, "+$90 por rodada", (a) => (a.renda += 90)),
        m("Plantação", 2200, "+$280 por rodada", (a) => (a.renda += 280))],
      [m("Vitamina", 400, "+1 vida por rodada", (a) => (a.cura += 1)), m("Feira", 600, "+$70 por rodada", (a) => (a.renda += 70)),
        m("Hospital", 1500, "+5 vidas por rodada", (a) => (a.cura += 5))],
    ],
  },
};
export const ORDEM_TORRES: TipoTorre[] = ["dardo", "tachinha", "atirador", "gelo", "bomba", "bananeira", "super"];

// ---------------- mapas ----------------

export interface Mapa { nome: string; nivel: string; chao: string; detalhe: string; estrada: string; borda: string; caminho: [number, number][] }

export const MAPAS: Mapa[] = [
  {
    nome: "Campo", nivel: "caminho longo", chao: "#6fae45", detalhe: "#639f3c", estrada: "#d8b577", borda: "#a8854c",
    caminho: [[-30, 120], [220, 120], [220, 480], [420, 480], [420, 90], [640, 90], [640, 320], [520, 320], [520, 500], [800, 500], [800, 200], [990, 200]],
  },
  {
    nome: "Deserto", nivel: "caminho médio", chao: "#e2c27c", detalhe: "#d5b169", estrada: "#9c7a52", borda: "#6f5436",
    caminho: [[-30, 500], [160, 500], [160, 130], [380, 130], [380, 400], [600, 400], [600, 130], [820, 130], [820, 630]],
  },
  {
    nome: "Neve", nivel: "caminho curto", chao: "#dfeaf3", detalhe: "#cddcea", estrada: "#8fa6bd", borda: "#62798f",
    caminho: [[480, -30], [480, 150], [180, 150], [180, 430], [780, 430], [780, 250], [990, 250]],
  },
];

// ---------------- dificuldades ----------------

export interface Dificuldade { nome: string; vidas: number; preco: number; velocidade: number; dinheiro: number }
export const DIFICULDADES: Dificuldade[] = [
  { nome: "Fácil", vidas: 200, preco: 0.85, velocidade: 0.9, dinheiro: 750 },
  { nome: "Médio", vidas: 120, preco: 1, velocidade: 1, dinheiro: 650 },
  { nome: "Difícil", vidas: 60, preco: 1.12, velocidade: 1.12, dinheiro: 650 },
];

// ---------------- rodadas ----------------

export interface Grupo { tipo: TipoBalao; n: number; intervalo: number }

const SIGLA: Record<string, TipoBalao> = { r: "vermelho", a: "azul", g: "verde", y: "amarelo", p: "rosa", k: "preto", w: "branco", c: "chumbo", i: "arcoiris", m: "ceramica", z: "zepelim" };

// "r20/0.5" = 20 vermelhos, um a cada 0,5 s
const RODADAS = [
  "r18/0.8", "r30/0.55", "r20/0.5 a8/0.7", "r25/0.4 a18/0.5", "a30/0.45 r10/0.2",
  "r15/0.3 a15/0.4 g6/0.6", "a25/0.35 g14/0.5", "r20/0.2 a20/0.3 g18/0.45", "g32/0.35", "a60/0.18 g10/0.4",
  "g28/0.3 y6/0.6", "a20/0.2 g20/0.3 y12/0.45", "a30/0.15 g25/0.25 y14/0.4", "g30/0.25 y22/0.35", "r30/0.1 g20/0.2 y20/0.3 p6/0.5",
  "g40/0.18 y20/0.3 p10/0.4", "y40/0.25", "g60/0.12 p15/0.35", "y30/0.22 p20/0.3 k4/0.7", "k10/0.5 w8/0.6",
  "y40/0.18 p30/0.22", "w16/0.4 k16/0.4", "g30/0.1 c3/1.2 p30/0.2", "p40/0.15 c4/1 k12/0.35", "y60/0.1 w20/0.3 k20/0.3",
  "p50/0.12 i6/0.8 c5/0.9", "r120/0.05 y60/0.1 p45/0.12", "c10/0.6 i12/0.5", "y70/0.08 i16/0.35 k25/0.2", "c8/0.7 i20/0.35 m3/1.2",
  "k40/0.15 w40/0.15 c10/0.5", "i30/0.25 m8/0.8", "p100/0.06 i25/0.2 c12/0.4", "m15/0.55 i20/0.25", "c16/0.35 i40/0.18 m10/0.6",
  "m25/0.4 p60/0.08", "i60/0.12 m18/0.45 c14/0.35", "m35/0.3 c20/0.25", "i50/0.1 m40/0.28", "m10/0.4 z1/1 m15/0.5",
];

export function rodada(n: number): Grupo[] {
  if (n <= RODADAS.length) {
    return RODADAS[n - 1].split(" ").map((g) => {
      const [, sigla, qtd, intervalo] = /^([a-z])(\d+)\/([\d.]+)$/.exec(g)!;
      return { tipo: SIGLA[sigla], n: Number(qtd), intervalo: Number(intervalo) };
    });
  }
  // modo livre: cada vez mais cerâmicas e zepelins
  const extra = n - RODADAS.length;
  return [
    { tipo: "ceramica", n: 20 + extra * 3, intervalo: Math.max(0.08, 0.3 - extra * 0.01) },
    { tipo: "zepelim", n: 1 + Math.floor(extra / 3), intervalo: 2.5 },
    { tipo: "arcoiris", n: 20 + extra * 4, intervalo: 0.08 },
  ];
}
