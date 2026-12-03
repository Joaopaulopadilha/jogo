// Regras do jogo, sem nada de tela: balões no caminho, torres atirando, dinheiro, vidas e rodadas.

import {
  ALTURA, BALOES, DIFICULDADES, LARGURA, MAPAS, MEIA_ESTRADA, RAIO_TORRE, RODADA_FINAL, TORRES, peso, rodada,
  type Atributos, type Dano, type TipoBalao, type TipoTorre,
} from "./dados.ts";

export interface Balao { id: number; tipo: TipoBalao; vida: number; d: number; x: number; y: number; gelado: number; lento: number; atraso: number; vivo: boolean }
export type Alvo = "primeiro" | "ultimo" | "forte" | "perto";
export const ALVOS: Alvo[] = ["primeiro", "ultimo", "forte", "perto"];
export interface Torre { id: number; tipo: TipoTorre; x: number; y: number; niveis: [number, number]; alvo: Alvo; espera: number; angulo: number; gasto: number; estouros: number }
export interface Projetil { x: number; y: number; vx: number; vy: number; resta: number; perfura: number; atingidos: Set<number>; a: Atributos; torre: Torre; modelo: "dardo" | "tachinha" | "bomba" | "espinho" | "plasma" }
export type Efeito =
  | { t: "estouro"; x: number; y: number; cor: string }
  | { t: "explosao"; x: number; y: number; raio: number }
  | { t: "anel"; x: number; y: number; raio: number; cor: string }
  | { t: "raio"; x: number; y: number; x2: number; y2: number }
  | { t: "escapou"; vidas: number }
  | { t: "fimRodada"; ganho: number }
  | { t: "venceu" }
  | { t: "perdeu" };

export type Estado = "espera" | "rodando" | "perdeu";

export interface Salvo { mapa: number; dif: number; rodada: number; dinheiro: number; vidas: number; venceu: boolean; torres: [TipoTorre, number, number, number, number, Alvo, number, number][] }

// ---------------- caminho ----------------

export class Caminho {
  private trechos: { x: number; y: number; dx: number; dy: number; ini: number; comp: number }[] = [];
  comprimento = 0;
  constructor(pontos: [number, number][]) {
    for (let i = 1; i < pontos.length; i++) {
      const [x, y] = pontos[i - 1];
      const comp = Math.hypot(pontos[i][0] - x, pontos[i][1] - y);
      this.trechos.push({ x, y, dx: (pontos[i][0] - x) / comp, dy: (pontos[i][1] - y) / comp, ini: this.comprimento, comp });
      this.comprimento += comp;
    }
  }
  ponto(d: number): [number, number] {
    let t = this.trechos[0];
    for (const s of this.trechos) { if (s.ini > d) break; t = s; }
    const k = Math.min(t.comp, d - t.ini);
    return [t.x + t.dx * k, t.y + t.dy * k];
  }
  distancia(px: number, py: number): number {
    let menor = Infinity;
    for (const t of this.trechos) {
      const k = Math.max(0, Math.min(t.comp, (px - t.x) * t.dx + (py - t.y) * t.dy));
      menor = Math.min(menor, Math.hypot(px - t.x - t.dx * k, py - t.y - t.dy * k));
    }
    return menor;
  }
}

// ---------------- jogo ----------------

export class Jogo {
  readonly mapa: number;
  readonly dif: number;
  readonly caminho: Caminho;
  rodada = 0; // última rodada começada
  dinheiro: number;
  vidas: number;
  estado: Estado = "espera";
  venceu = false;
  baloes: Balao[] = [];
  torres: Torre[] = [];
  projeteis: Projetil[] = [];
  private fila: { tipo: TipoBalao; t: number }[] = [];
  private relogio = 0;
  private proximoId = 1;
  private efeitos: Efeito[] = [];

  constructor(mapa = 0, dif = 1) {
    this.mapa = mapa;
    this.dif = dif;
    this.caminho = new Caminho(MAPAS[mapa].caminho);
    this.dinheiro = DIFICULDADES[dif].dinheiro;
    this.vidas = DIFICULDADES[dif].vidas;
  }

  // ---------- torres ----------

  preco(valor: number): number {
    return Math.round((valor * DIFICULDADES[this.dif].preco) / 5) * 5;
  }

  atributos(t: Torre): Atributos {
    const def = TORRES[t.tipo];
    const a = { ...def.base };
    def.caminhos.forEach((c, i) => c.slice(0, t.niveis[i]).forEach((mm) => mm.aplica(a)));
    return a;
  }

  cabe(x: number, y: number): boolean {
    if (x < RAIO_TORRE || x > LARGURA - RAIO_TORRE || y < RAIO_TORRE || y > ALTURA - RAIO_TORRE) return false;
    if (this.caminho.distancia(x, y) < MEIA_ESTRADA + RAIO_TORRE - 4) return false;
    return this.torres.every((t) => Math.hypot(t.x - x, t.y - y) >= RAIO_TORRE * 2 - 2);
  }

  colocar(tipo: TipoTorre, x: number, y: number): Torre | null {
    const custo = this.preco(TORRES[tipo].preco);
    if (this.estado === "perdeu" || custo > this.dinheiro || !this.cabe(x, y)) return null;
    this.dinheiro -= custo;
    const t: Torre = { id: this.proximoId++, tipo, x, y, niveis: [0, 0], alvo: "primeiro", espera: 0, angulo: -Math.PI / 2, gasto: custo, estouros: 0 };
    this.torres.push(t);
    return t;
  }

  // só um dos dois caminhos pode passar do 2º nível
  podeMelhorar(t: Torre, c: 0 | 1): boolean {
    const n = t.niveis[c];
    return n < 3 && !(n === 2 && t.niveis[1 - c] === 3);
  }

  melhorar(t: Torre, c: 0 | 1): boolean {
    if (this.estado === "perdeu" || !this.podeMelhorar(t, c)) return false;
    const custo = this.preco(TORRES[t.tipo].caminhos[c][t.niveis[c]].preco);
    if (custo > this.dinheiro) return false;
    this.dinheiro -= custo;
    t.gasto += custo;
    t.niveis[c]++;
    return true;
  }

  valorVenda(t: Torre): number {
    return Math.round(t.gasto * 0.7);
  }

  vender(t: Torre): void {
    const i = this.torres.indexOf(t);
    if (i < 0) return;
    this.torres.splice(i, 1);
    this.dinheiro += this.valorVenda(t);
  }

  // ---------- rodadas ----------

  comecarRodada(): boolean {
    if (this.estado !== "espera") return false;
    this.rodada++;
    this.estado = "rodando";
    this.relogio = 0;
    let t = 0;
    for (const g of rodada(this.rodada)) {
      for (let i = 0; i < g.n; i++) { this.fila.push({ tipo: g.tipo, t }); t += g.intervalo; }
      t += 0.4;
    }
    return true;
  }

  restantes(): number {
    return this.fila.length + this.baloes.length;
  }

  private criar(tipo: TipoBalao, d: number): Balao {
    // a partir da rodada final, os grandes ficam mais resistentes a cada rodada
    const reforco = tipo === "zepelim" || tipo === "ceramica" ? 1 + Math.max(0, this.rodada - RODADA_FINAL) * 0.06 : 1;
    const [x, y] = this.caminho.ponto(d);
    const b: Balao = { id: this.proximoId++, tipo, vida: Math.round(BALOES[tipo].vida * reforco), d, x, y, gelado: 0, lento: 0, atraso: 0, vivo: true };
    this.baloes.push(b);
    return b;
  }

  // ---------- dano ----------

  // devolve true se o golpe fez efeito; "marcar" recebe os balões que saíram de dentro
  private ferir(b: Balao, dano: number, tipo: Dano, torre: Torre | null, marcar?: Set<number>): boolean {
    const def = BALOES[b.tipo];
    if (!b.vivo || dano <= 0 || def.imune.includes(tipo)) return false;
    if (dano < b.vida) { b.vida -= dano; return true; }
    const sobra = dano - b.vida;
    b.vivo = false;
    this.dinheiro += 1;
    if (torre) torre.estouros++;
    this.efeitos.push({ t: "estouro", x: b.x, y: b.y, cor: def.cor });
    def.filhos.forEach((f, i) => {
      const filho = this.criar(f, Math.max(0, b.d - i * 9));
      filho.gelado = b.gelado;
      filho.lento = b.lento;
      marcar?.add(filho.id);
      if (sobra > 0) this.ferir(filho, sobra, tipo, torre, marcar); // o dano que sobra atravessa para dentro
    });
    return true;
  }

  private explodir(x: number, y: number, raio: number, a: Atributos, torre: Torre): void {
    this.efeitos.push({ t: "explosao", x, y, raio });
    let n = 0;
    for (const b of this.baloes.slice()) {
      if (n >= a.perfura) break;
      if (b.vivo && Math.hypot(b.x - x, b.y - y) <= raio + BALOES[b.tipo].raio) { n++; this.ferir(b, a.dano, "explosao", torre); }
    }
  }

  // ---------- ataque ----------

  private escolher(t: Torre, a: Atributos): Balao | null {
    let melhor: Balao | null = null;
    let nota = -Infinity;
    for (const b of this.baloes) {
      if (!b.vivo || b.d <= 0) continue;
      const dist = Math.hypot(b.x - t.x, b.y - t.y);
      if (dist > a.alcance + BALOES[b.tipo].raio) continue;
      // não desperdiça tiro em quem é imune (explosão e gelo ainda acertam os vizinhos)
      if (a.tipoDano === "corte" && BALOES[b.tipo].imune.includes("corte")) continue;
      const v = t.alvo === "primeiro" ? b.d : t.alvo === "ultimo" ? -b.d : t.alvo === "perto" ? -dist : peso(b.tipo) * 10000 + b.d;
      if (v > nota) { nota = v; melhor = b; }
    }
    return melhor;
  }

  private atirar(t: Torre, a: Atributos, alvo: Balao): void {
    t.angulo = Math.atan2(alvo.y - t.y, alvo.x - t.x);
    if (t.tipo === "atirador") {
      this.efeitos.push({ t: "raio", x: t.x, y: t.y, x2: alvo.x, y2: alvo.y });
      this.ferir(alvo, a.dano, a.tipoDano, t);
      return;
    }
    if (t.tipo === "gelo") {
      this.efeitos.push({ t: "anel", x: t.x, y: t.y, raio: a.alcance, cor: "#bdf0ff" });
      let n = 0;
      for (const b of this.baloes.slice()) {
        if (n >= a.perfura || !b.vivo || Math.hypot(b.x - t.x, b.y - t.y) > a.alcance + BALOES[b.tipo].raio) continue;
        if (b.tipo === "zepelim" || BALOES[b.tipo].imune.includes(a.tipoDano)) continue;
        n++;
        b.gelado = Math.max(b.gelado, a.congela);
        b.lento = Math.max(b.lento, a.lentidao ? a.congela + a.lentidao : 0);
        if (a.dano) this.ferir(b, a.dano, a.tipoDano, t);
      }
      return;
    }
    if (a.fogo) {
      this.efeitos.push({ t: "anel", x: t.x, y: t.y, raio: a.alcance, cor: "#ff8a2a" });
      let n = 0;
      for (const b of this.baloes.slice()) {
        if (n >= a.perfura) break;
        if (b.vivo && Math.hypot(b.x - t.x, b.y - t.y) <= a.alcance + BALOES[b.tipo].raio) { n++; this.ferir(b, a.dano, a.tipoDano, t); }
      }
      return;
    }
    const emVolta = t.tipo === "tachinha";
    const bomba = t.tipo === "bomba";
    const vel = bomba ? 420 : emVolta ? 330 : t.tipo === "super" ? 900 : a.espinhos ? 330 : 640;
    const alcance = emVolta ? a.alcance : a.espinhos ? a.alcance * 2.2 : a.alcance * 1.35;
    const modelo = bomba ? "bomba" : emVolta ? "tachinha" : a.espinhos ? "espinho" : t.tipo === "super" && a.tipoDano === "energia" ? "plasma" : "dardo";
    for (let i = 0; i < a.tiros; i++) {
      const ang = emVolta ? (i / a.tiros) * Math.PI * 2 : t.angulo + (i - (a.tiros - 1) / 2) * 0.2;
      this.projeteis.push({
        x: t.x, y: t.y, vx: Math.cos(ang) * vel, vy: Math.sin(ang) * vel,
        resta: alcance / vel, perfura: bomba ? 1 : a.perfura, atingidos: new Set(), a, torre: t, modelo,
      });
    }
  }

  private moverProjeteis(dt: number): void {
    for (const p of this.projeteis) {
      // passos curtos para não atravessar um balão sem encostar
      const passos = Math.max(1, Math.ceil((Math.hypot(p.vx, p.vy) * dt) / 10));
      for (let s = 0; s < passos && p.perfura > 0; s++) {
        p.x += (p.vx * dt) / passos;
        p.y += (p.vy * dt) / passos;
        const folga = p.modelo === "espinho" ? 14 : 4;
        for (const b of this.baloes) {
          if (!b.vivo || p.atingidos.has(b.id) || Math.hypot(b.x - p.x, b.y - p.y) > BALOES[b.tipo].raio + folga) continue;
          p.atingidos.add(b.id);
          if (p.modelo === "bomba") {
            p.perfura = 0;
            this.explodir(p.x, p.y, p.a.explosao, p.a, p.torre);
            for (let i = 0; i < p.a.estilhacos; i++) {
              const ang = (i / p.a.estilhacos) * Math.PI * 2;
              this.explodir(p.x + Math.cos(ang) * p.a.explosao, p.y + Math.sin(ang) * p.a.explosao, p.a.explosao * 0.6, p.a, p.torre);
            }
          } else {
            const fez = this.ferir(b, p.a.dano, p.a.tipoDano, p.torre, p.atingidos);
            p.perfura = fez ? p.perfura - 1 : 0; // bateu no que não fura: o projétil acaba
          }
          break;
        }
      }
      p.resta -= dt;
    }
    this.projeteis = this.projeteis.filter((p) => p.perfura > 0 && p.resta > 0);
  }

  // ---------- tempo ----------

  // avança o jogo em passos pequenos (chamar com dt <= 1/30) e devolve o que aconteceu
  passo(dt: number): Efeito[] {
    if (this.estado !== "rodando") return this.efeitos.splice(0);
    this.relogio += dt;
    while (this.fila.length && this.fila[0].t <= this.relogio) this.criar(this.fila.shift()!.tipo, 0);

    const pressa = DIFICULDADES[this.dif].velocidade;
    let escaparam = 0;
    for (const b of this.baloes) {
      if (b.gelado > 0) b.gelado -= dt;
      else b.d += BALOES[b.tipo].vel * pressa * (b.lento > 0 ? 0.5 : 1) * dt;
      if (b.lento > 0) b.lento -= dt;
      if (b.d >= this.caminho.comprimento) { b.vivo = false; escaparam += peso(b.tipo) - BALOES[b.tipo].vida + b.vida; continue; }
      [b.x, b.y] = this.caminho.ponto(b.d);
    }
    if (escaparam) {
      this.vidas = Math.max(0, this.vidas - escaparam);
      this.efeitos.push({ t: "escapou", vidas: escaparam });
    }
    this.baloes = this.baloes.filter((b) => b.vivo);

    if (this.vidas <= 0) {
      this.estado = "perdeu";
      this.efeitos.push({ t: "perdeu" });
      return this.efeitos.splice(0);
    }

    for (const t of this.torres) {
      t.espera -= dt;
      if (t.espera > 0) continue;
      const a = this.atributos(t);
      if (a.renda) continue;
      const alvo = this.escolher(t, a);
      if (!alvo) continue;
      t.espera = a.recarga;
      this.atirar(t, a, alvo);
    }
    this.moverProjeteis(dt);
    this.baloes = this.baloes.filter((b) => b.vivo);

    if (!this.fila.length && !this.baloes.length) this.fimDaRodada();
    return this.efeitos.splice(0);
  }

  private fimDaRodada(): void {
    this.estado = "espera";
    this.projeteis = [];
    let ganho = 100 + this.rodada;
    let cura = 0;
    for (const t of this.torres) {
      t.espera = 0;
      const a = this.atributos(t);
      ganho += a.renda;
      cura += a.cura;
    }
    this.dinheiro += ganho;
    this.vidas = Math.min(Math.max(this.vidas, DIFICULDADES[this.dif].vidas), this.vidas + cura);
    this.efeitos.push({ t: "fimRodada", ganho });
    if (this.rodada === RODADA_FINAL && !this.venceu) { this.venceu = true; this.efeitos.push({ t: "venceu" }); }
  }

  // ---------- salvar (entre rodadas) ----------

  salvar(): Salvo {
    return {
      mapa: this.mapa, dif: this.dif, rodada: this.rodada, dinheiro: this.dinheiro, vidas: this.vidas, venceu: this.venceu,
      torres: this.torres.map((t) => [t.tipo, t.x, t.y, t.niveis[0], t.niveis[1], t.alvo, t.gasto, t.estouros]),
    };
  }

  static carregar(s: Salvo): Jogo {
    const j = new Jogo(s.mapa, s.dif);
    j.rodada = s.rodada;
    j.dinheiro = s.dinheiro;
    j.vidas = s.vidas;
    j.venceu = s.venceu;
    j.torres = s.torres.map(([tipo, x, y, a, b, alvo, gasto, estouros]) => ({ id: j.proximoId++, tipo, x, y, niveis: [a, b], alvo, espera: 0, angulo: -Math.PI / 2, gasto, estouros }));
    return j;
  }
}
