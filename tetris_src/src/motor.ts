// Regras do Tetris, sem nada de tela: peças e giros (SRS), saco de 7, guardar, queda, trava e pontos.

export const LARGURA = 10;
export const OCULTAS = 4; // linhas acima da área visível, onde dá para girar
export const VISIVEIS = 20;
export const ALTURA = OCULTAS + VISIVEIS;
export const TRAVA = 0.5; // segundos parado no chão até a peça travar
export const MAX_ADIAMENTOS = 15; // mexer na peça adia a trava só até aqui
export const TEMPO_LIMPEZA = 0.28;
export const NIVEL_MAX = 20;
export const PROXIMAS = 5;

export type Tipo = "I" | "J" | "L" | "O" | "S" | "T" | "Z";
export const TIPOS: Tipo[] = ["I", "J", "L", "O", "S", "T", "Z"];
export type Casa = Tipo | null;
export type XY = [number, number];

const BASE: Record<Tipo, { lado: number; casas: XY[] }> = {
  I: { lado: 4, casas: [[0, 1], [1, 1], [2, 1], [3, 1]] },
  J: { lado: 3, casas: [[0, 0], [0, 1], [1, 1], [2, 1]] },
  L: { lado: 3, casas: [[2, 0], [0, 1], [1, 1], [2, 1]] },
  O: { lado: 2, casas: [[0, 0], [1, 0], [0, 1], [1, 1]] },
  S: { lado: 3, casas: [[1, 0], [2, 0], [0, 1], [1, 1]] },
  T: { lado: 3, casas: [[1, 0], [0, 1], [1, 1], [2, 1]] },
  Z: { lado: 3, casas: [[0, 0], [1, 0], [1, 1], [2, 1]] },
};

// FORMAS[tipo][giro] = casas ocupadas dentro do quadrado da peça
export const FORMAS = Object.fromEntries(
  TIPOS.map((t) => {
    const { lado, casas } = BASE[t];
    const giros: XY[][] = [casas];
    for (let g = 1; g < 4; g++) giros.push(t === "O" ? casas : giros[g - 1].map(([x, y]) => [lado - 1 - y, x] as XY));
    return [t, giros];
  }),
) as Record<Tipo, XY[][]>;

// deslocamentos tentados quando o giro não cabe ("wall kick" do SRS), com y para baixo
const CHUTES: Record<string, XY[]> = {
  "01": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "10": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  "12": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  "21": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "23": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  "32": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "30": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "03": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
};
const CHUTES_I: Record<string, XY[]> = {
  "01": [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  "10": [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  "12": [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
  "21": [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  "23": [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  "32": [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  "30": [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  "03": [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
};

export interface Peca { tipo: Tipo; giro: number; x: number; y: number }
export type Estado = "jogando" | "limpando" | "fim";
export type Evento =
  | { t: "mover" } | { t: "girar" } | { t: "guardar" } | { t: "travar" } | { t: "fim" }
  | { t: "queda"; casas: number; colunas: number[]; de: number; tipo: Tipo } // de onde a peça saiu (para o rastro)
  | { t: "jogada"; linhas: number; nome: string; pontos: number }
  | { t: "nivel"; nivel: number };

// segundos que a peça leva para descer uma linha
export const intervalo = (nivel: number): number => {
  const n = Math.min(nivel, NIVEL_MAX) - 1;
  return Math.pow(0.8 - n * 0.007, n);
};

const PONTOS_LINHAS = [0, 100, 300, 500, 800];
const PONTOS_GIRO_T = [400, 800, 1200, 1600];
const PONTOS_MINI = [100, 200, 400];
const NOMES = ["", "Simples", "Duplo", "Triplo", "TETRIS"];

export class Jogo {
  tabuleiro: Casa[][] = Array.from({ length: ALTURA }, () => Array<Casa>(LARGURA).fill(null));
  peca!: Peca;
  fila: Tipo[] = [];
  guardada: Tipo | null = null;
  jaGuardou = false;
  estado: Estado = "jogando";
  pontos = 0;
  linhas = 0;
  nivel: number;
  combo = -1;
  emSequencia = false; // última limpeza foi Tetris ou giro em T: a próxima dessas vale 50% a mais
  limpando: number[] = [];
  tempoLimpeza = 0;
  private eventos: Evento[] = [];
  private gravidade = 0;
  private trava = 0;
  private adiamentos = 0;
  private maisBaixo = 0;
  private giroChute = -1; // >= 0 se a última ação foi um giro (qual deslocamento foi usado)

  readonly inicial: number;
  private sorteio: () => number;

  constructor(inicial = 1, sorteio: () => number = Math.random) {
    this.inicial = inicial;
    this.sorteio = sorteio;
    this.nivel = inicial;
    this.surgir(this.proxima());
  }

  // ---------- peças ----------

  private proxima(): Tipo {
    while (this.fila.length <= PROXIMAS) {
      const saco = [...TIPOS];
      for (let i = saco.length - 1; i > 0; i--) {
        const j = Math.floor(this.sorteio() * (i + 1));
        [saco[i], saco[j]] = [saco[j], saco[i]];
      }
      this.fila.push(...saco);
    }
    return this.fila.shift()!;
  }

  casas(p: Peca = this.peca): XY[] {
    return FORMAS[p.tipo][p.giro].map(([x, y]) => [p.x + x, p.y + y]);
  }

  private ocupada(x: number, y: number): boolean {
    return x < 0 || x >= LARGURA || y >= ALTURA || y < 0 || this.tabuleiro[y][x] !== null;
  }

  cabe(p: Peca): boolean {
    return this.casas(p).every(([x, y]) => !this.ocupada(x, y));
  }

  private surgir(tipo: Tipo): void {
    // o I fica numa linha só: sobe uma para a parte de baixo aparecer na primeira linha visível
    this.peca = { tipo, giro: 0, x: tipo === "O" ? 4 : 3, y: tipo === "I" ? OCULTAS - 1 : OCULTAS };
    this.gravidade = 0;
    this.trava = 0;
    this.adiamentos = 0;
    this.maisBaixo = this.peca.y;
    this.giroChute = -1;
    if (!this.cabe(this.peca)) {
      // última chance: nascer uma linha acima
      this.peca.y -= 1;
      if (!this.cabe(this.peca)) this.acabar();
    }
  }

  private acabar(): void {
    this.estado = "fim";
    this.eventos.push({ t: "fim" });
  }

  noChao(): boolean {
    return !this.cabe({ ...this.peca, y: this.peca.y + 1 });
  }

  // onde a peça vai parar se for solta
  fantasmaY(): number {
    let y = this.peca.y;
    while (this.cabe({ ...this.peca, y: y + 1 })) y++;
    return y;
  }

  private adiar(): void {
    if (this.adiamentos < MAX_ADIAMENTOS && (this.trava > 0 || this.noChao())) {
      this.adiamentos++;
      this.trava = 0;
    }
  }

  private desceu(): void {
    this.giroChute = -1;
    if (this.peca.y > this.maisBaixo) {
      this.maisBaixo = this.peca.y;
      this.adiamentos = 0;
      this.trava = 0;
    }
  }

  // ---------- comandos ----------

  mover(dx: number): boolean {
    if (this.estado !== "jogando") return false;
    const p = { ...this.peca, x: this.peca.x + dx };
    if (!this.cabe(p)) return false;
    this.peca = p;
    this.giroChute = -1;
    this.adiar();
    this.eventos.push({ t: "mover" });
    return true;
  }

  girar(sentido: 1 | -1): boolean {
    if (this.estado !== "jogando" || this.peca.tipo === "O") return false;
    const de = this.peca.giro;
    const para = (de + sentido + 4) % 4;
    const tabela = this.peca.tipo === "I" ? CHUTES_I : CHUTES;
    const chutes = tabela[`${de}${para}`];
    for (let i = 0; i < chutes.length; i++) {
      const p = { ...this.peca, giro: para, x: this.peca.x + chutes[i][0], y: this.peca.y + chutes[i][1] };
      if (!this.cabe(p)) continue;
      this.peca = p;
      this.giroChute = i;
      this.adiar();
      this.eventos.push({ t: "girar" });
      return true;
    }
    return false;
  }

  // desce uma linha a pedido do jogador (vale 1 ponto)
  descer(): boolean {
    if (this.estado !== "jogando" || this.noChao()) return false;
    this.peca.y++;
    this.gravidade = 0;
    this.pontos++;
    this.desceu();
    return true;
  }

  derrubar(): void {
    if (this.estado !== "jogando") return;
    const antes = this.casas();
    const origem = { colunas: [...new Set(antes.map(([x]) => x))], de: Math.min(...antes.map(([, y]) => y)), tipo: this.peca.tipo };
    const alvo = this.fantasmaY();
    const casas = alvo - this.peca.y;
    if (casas > 0) this.giroChute = -1;
    this.peca.y = alvo;
    this.pontos += casas * 2;
    this.eventos.push({ t: "queda", casas, ...origem });
    this.travar();
  }

  guardar(): boolean {
    if (this.estado !== "jogando" || this.jaGuardou) return false;
    const antes = this.guardada;
    this.guardada = this.peca.tipo;
    this.jaGuardou = true;
    this.eventos.push({ t: "guardar" });
    this.surgir(antes ?? this.proxima());
    return true;
  }

  // ---------- tempo ----------

  // avança o relógio; "rapido" = segurando para baixo. Devolve o que aconteceu desde a última chamada.
  passo(dt: number, rapido = false): Evento[] {
    if (this.estado === "limpando") {
      this.tempoLimpeza -= dt;
      if (this.tempoLimpeza <= 0) this.remover();
    } else if (this.estado === "jogando") {
      const normal = intervalo(this.nivel);
      const cada = rapido ? Math.min(0.04, normal / 20) : normal;
      if (this.noChao()) {
        this.gravidade = 0;
        this.trava += dt;
        if (this.trava >= TRAVA || this.adiamentos >= MAX_ADIAMENTOS) this.travar();
      } else {
        this.gravidade += dt;
        while (this.gravidade >= cada && !this.noChao()) {
          this.gravidade -= cada;
          this.peca.y++;
          if (rapido) this.pontos++;
          this.desceu();
        }
      }
    }
    return this.eventos.splice(0);
  }

  // ---------- trava, linhas e pontos ----------

  // giro em T: a peça T entrou girando e tem 3 dos 4 cantos ocupados
  private tipoDeGiroT(): "" | "cheio" | "mini" {
    const p = this.peca;
    if (p.tipo !== "T" || this.giroChute < 0) return "";
    const cantos: XY[] = [[0, 0], [2, 0], [2, 2], [0, 2]]; // sentido horário a partir do alto à esquerda
    const cheios = cantos.map(([x, y]) => this.ocupada(p.x + x, p.y + y));
    if (cheios.filter(Boolean).length < 3) return "";
    const frente = cheios[p.giro] && cheios[(p.giro + 1) % 4];
    return frente || this.giroChute === 4 ? "cheio" : "mini";
  }

  private travar(): void {
    const giroT = this.tipoDeGiroT();
    const casas = this.casas();
    for (const [x, y] of casas) this.tabuleiro[y][x] = this.peca.tipo;
    this.eventos.push({ t: "travar" });

    const cheias: number[] = [];
    this.tabuleiro.forEach((l, y) => { if (l.every((c) => c !== null)) cheias.push(y); });
    const n = cheias.length;

    let base = giroT === "cheio" ? PONTOS_GIRO_T[n] : giroT === "mini" ? PONTOS_MINI[n] ?? PONTOS_MINI[2] : PONTOS_LINHAS[n];
    const nomes: string[] = [];
    if (giroT) nomes.push(giroT === "mini" ? "Mini giro T" : "Giro T");
    if (n) nomes.push(NOMES[n]);
    if (n) {
      const especial = n === 4 || giroT !== "";
      if (especial && this.emSequencia) { base *= 1.5; nomes.unshift("Em sequência"); }
      this.emSequencia = especial;
      this.combo++;
      if (this.combo > 0) { base += 50 * this.combo; nomes.push(`Combo ${this.combo}`); }
    } else this.combo = -1;
    const ganhos = Math.round(base * this.nivel);
    this.pontos += ganhos;
    if (n || giroT) this.eventos.push({ t: "jogada", linhas: n, nome: nomes.join(" · "), pontos: ganhos });

    // travou inteira acima da área visível: acabou
    if (!n && casas.every(([, y]) => y < OCULTAS)) { this.acabar(); return; }
    this.jaGuardou = false;
    if (n) {
      this.estado = "limpando";
      this.limpando = cheias;
      this.tempoLimpeza = TEMPO_LIMPEZA;
    } else this.surgir(this.proxima());
  }

  private remover(): void {
    const n = this.limpando.length;
    const resto = this.tabuleiro.filter((_, y) => !this.limpando.includes(y));
    this.tabuleiro = [...Array.from({ length: n }, () => Array<Casa>(LARGURA).fill(null)), ...resto];
    this.limpando = [];
    this.linhas += n;
    if (resto.every((l) => l.every((c) => c === null))) {
      const bonus = 2000 * this.nivel;
      this.pontos += bonus;
      this.eventos.push({ t: "jogada", linhas: 0, nome: "Tabuleiro limpo!", pontos: bonus });
    }
    const novo = Math.min(NIVEL_MAX, Math.max(this.inicial, 1 + Math.floor(this.linhas / 10)));
    if (novo > this.nivel) { this.nivel = novo; this.eventos.push({ t: "nivel", nivel: novo }); }
    this.estado = "jogando";
    this.surgir(this.proxima());
  }
}
