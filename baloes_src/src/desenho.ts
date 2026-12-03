// Tudo o que aparece no campo, desenhado em coordenadas lógicas (960x600). Em pé, o campo é girado 90 graus.

import { ALTURA, BALOES, LARGURA, MAPAS, MEIA_ESTRADA, RAIO_TORRE, TORRES, type Mapa, type TipoTorre } from "./dados.ts";
import type { Balao, Efeito, Jogo, Projetil, Torre } from "./motor.ts";

type G = CanvasRenderingContext2D;

function circulo(g: G, x: number, y: number, r: number, cor: string): void {
  g.fillStyle = cor;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

// ---------------- cenário ----------------

export function fundo(g: G, mapa: Mapa): void {
  g.fillStyle = mapa.chao;
  g.fillRect(0, 0, LARGURA, ALTURA);
  let s = 7;
  const r = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  for (let i = 0; i < 260; i++) circulo(g, r() * LARGURA, r() * ALTURA, 2 + r() * 7, mapa.detalhe);
  const traco = (largura: number, cor: string): void => {
    g.strokeStyle = cor;
    g.lineWidth = largura;
    g.lineJoin = "round";
    g.lineCap = "round";
    g.beginPath();
    mapa.caminho.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  };
  traco(MEIA_ESTRADA * 2 + 8, mapa.borda);
  traco(MEIA_ESTRADA * 2, mapa.estrada);
  // setas mostrando o sentido
  g.fillStyle = mapa.borda;
  g.globalAlpha = 0.55;
  for (let i = 1; i < mapa.caminho.length; i++) {
    const [x1, y1] = mapa.caminho[i - 1], [x2, y2] = mapa.caminho[i];
    const comp = Math.hypot(x2 - x1, y2 - y1);
    for (let d = 70; d < comp - 40; d += 120) {
      g.save();
      g.translate(x1 + ((x2 - x1) * d) / comp, y1 + ((y2 - y1) * d) / comp);
      g.rotate(Math.atan2(y2 - y1, x2 - x1));
      g.beginPath();
      g.moveTo(9, 0); g.lineTo(-6, -8); g.lineTo(-6, 8);
      g.fill();
      g.restore();
    }
  }
  g.globalAlpha = 1;
}

// ---------------- torres ----------------

export function desenharTorre(g: G, tipo: TipoTorre, x: number, y: number, angulo: number, niveis: [number, number] = [0, 0]): void {
  const cor = TORRES[tipo].cor;
  g.save();
  g.translate(x, y);
  circulo(g, 2, 4, RAIO_TORRE - 2, "rgba(0,0,0,.25)");
  if (tipo === "bananeira") {
    g.fillStyle = "#8a5a2b";
    g.fillRect(-4, -4, 8, 20);
    g.fillStyle = "#2f8f3a";
    for (let i = 0; i < 5; i++) {
      g.save();
      g.rotate((i / 5) * Math.PI * 2);
      g.beginPath();
      g.ellipse(11, 0, 13, 6, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    for (const [bx, by] of [[-5, 1], [5, 2], [0, 7]]) circulo(g, bx, by, 4.5, cor);
  } else {
    circulo(g, 0, 0, RAIO_TORRE - 2, "#e9dfc8");
    circulo(g, 0, 0, RAIO_TORRE - 5, cor);
    g.rotate(angulo);
    if (tipo === "tachinha") {
      g.fillStyle = "#f4f4f4";
      for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.fillRect(8, -2.5, 11, 5); }
      circulo(g, 0, 0, 8, "#8d2a5c");
    } else if (tipo === "gelo") {
      g.strokeStyle = "#fff";
      g.lineWidth = 3;
      for (let i = 0; i < 6; i++) { g.rotate(Math.PI / 3); g.beginPath(); g.moveTo(0, 0); g.lineTo(13, 0); g.moveTo(8, 0); g.lineTo(12, 4); g.moveTo(8, 0); g.lineTo(12, -4); g.stroke(); }
    } else if (tipo === "bomba") {
      g.fillStyle = "#1c1f27";
      g.fillRect(-4, -9, 27, 18);
      g.fillStyle = "#ff9a2e";
      g.fillRect(17, -9, 5, 18);
      circulo(g, -2, 0, 11, "#2b2f3a");
    } else {
      // boneco visto de cima: ombros, cabeça e a arma apontada
      if (tipo === "atirador") { g.fillStyle = "#22252b"; g.fillRect(0, 2, 29, 5); g.fillRect(8, -1, 8, 4); }
      else if (tipo === "dardo") { g.fillStyle = "#ece7d8"; g.fillRect(4, 6, 17, 3); circulo(g, 22, 7.5, 3.5, "#c4372f"); }
      else { g.fillStyle = "#d62f2f"; g.beginPath(); g.moveTo(-3, -12); g.lineTo(-21, 0); g.lineTo(-3, 12); g.fill(); g.fillStyle = "#ffe14d"; g.fillRect(8, -2, 14, 4); }
      circulo(g, 0, -8, 5, cor);
      circulo(g, 0, 8, 5, cor);
      circulo(g, 1, 0, 9, tipo === "atirador" ? "#42592b" : "#f0c39a");
      if (tipo === "super") { g.fillStyle = "#d62f2f"; g.fillRect(5, -8, 4, 16); }
    }
    g.rotate(-angulo);
  }
  // pontinhos de melhoria
  niveis.forEach((n, c) => { for (let i = 0; i < n; i++) circulo(g, (c ? 5 : -5) + (c ? i : -i) * 5.5, RAIO_TORRE - 1, 2.6, c ? "#4de2c2" : "#ffd166"); });
  g.restore();
}

export function icone(tipo: TipoTorre): string {
  const c = document.createElement("canvas");
  c.width = c.height = 96;
  const g = c.getContext("2d")!;
  g.scale(1.75, 1.75);
  desenharTorre(g, tipo, 27, 26, -Math.PI / 2);
  return c.toDataURL();
}

// ---------------- balões ----------------

function desenharBalao(g: G, b: Balao, giro: number, proximo: [number, number]): void {
  const def = BALOES[b.tipo];
  g.save();
  g.translate(b.x, b.y);
  if (b.tipo === "zepelim") {
    g.rotate(Math.atan2(proximo[1] - b.y, proximo[0] - b.x));
    g.fillStyle = "#28519c";
    g.beginPath(); g.moveTo(-34, 0); g.lineTo(-56, -22); g.lineTo(-50, 0); g.lineTo(-56, 22); g.fill();
    g.fillStyle = def.cor;
    g.beginPath(); g.ellipse(0, 0, 48, 27, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#e9eefc";
    g.fillRect(-6, -26, 12, 52);
    g.fillStyle = "rgba(255,255,255,.35)";
    g.beginPath(); g.ellipse(8, -12, 22, 6, 0, 0, Math.PI * 2); g.fill();
    g.rotate(-Math.atan2(proximo[1] - b.y, proximo[0] - b.x) - giro);
    g.fillStyle = "rgba(0,0,0,.55)";
    g.fillRect(-32, -46, 64, 8);
    g.fillStyle = "#6ee05a";
    g.fillRect(-31, -45, 62 * Math.max(0, Math.min(1, b.vida / def.vida)), 6);
    g.restore();
    return;
  }
  g.rotate(-giro); // o balão fica "em pé" mesmo com o campo girado
  const r = def.raio;
  g.fillStyle = def.cor;
  g.beginPath(); g.moveTo(0, r - 1); g.lineTo(-4, r + 5); g.lineTo(4, r + 5); g.fill();
  g.beginPath(); g.ellipse(0, 0, r * 0.92, r * 1.08, 0, 0, Math.PI * 2);
  if (b.tipo === "arcoiris") {
    const grad = g.createLinearGradient(0, -r, 0, r);
    ["#ff4b4b", "#ffb02e", "#ffe94d", "#45d06a", "#3aa0ff", "#a45cff"].forEach((c, i) => grad.addColorStop(i / 5, c));
    g.fillStyle = grad;
  }
  g.fill();
  g.lineWidth = 1.5;
  g.strokeStyle = "rgba(0,0,0,.45)";
  g.stroke();
  if (b.tipo === "ceramica") {
    g.strokeStyle = "#5e3612";
    g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(-r * 0.9, -2); g.lineTo(r * 0.9, -2); g.moveTo(-r * 0.8, 6); g.lineTo(r * 0.8, 6); g.stroke();
    const dano = 1 - b.vida / def.vida; // rachaduras conforme apanha
    g.lineWidth = 1.5;
    g.beginPath();
    for (let i = 0; i < Math.floor(dano * 8); i++) { const a = i * 2.4; g.moveTo(0, 0); g.lineTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.9); g.lineTo(Math.cos(a + 0.4) * r * 0.8, Math.sin(a + 0.4) * r * 0.7); }
    g.stroke();
  }
  if (b.tipo === "chumbo") { for (const [x, y] of [[-6, 5], [6, 5], [0, -9]]) circulo(g, x, y, 1.8, "#3e454e"); }
  circulo(g, -r * 0.32, -r * 0.42, r * 0.2, "rgba(255,255,255,.7)");
  if (b.gelado > 0) {
    g.fillStyle = "rgba(190,240,255,.6)";
    g.beginPath(); g.ellipse(0, 0, r, r * 1.15, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#fff"; g.stroke();
  }
  g.restore();
}

function desenharProjetil(g: G, p: Projetil): void {
  g.save();
  g.translate(p.x, p.y);
  g.rotate(Math.atan2(p.vy, p.vx));
  if (p.modelo === "bomba") { circulo(g, 0, 0, 7, "#15171d"); circulo(g, -6, 0, 3, "#ff9a2e"); }
  else if (p.modelo === "espinho") {
    g.fillStyle = "#43474f";
    for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.beginPath(); g.moveTo(8, -4); g.lineTo(18, 0); g.lineTo(8, 4); g.fill(); }
    circulo(g, 0, 0, 11, "#5b616c");
  } else if (p.modelo === "plasma") { g.fillStyle = "#ff3df0"; g.fillRect(-10, -2.5, 20, 5); g.fillStyle = "#fff"; g.fillRect(-4, -1, 10, 2); }
  else if (p.modelo === "tachinha") { g.fillStyle = "#f2f2f2"; g.fillRect(-5, -1.5, 10, 3); }
  else { g.fillStyle = "#4a3320"; g.fillRect(-9, -1.5, 15, 3); g.fillStyle = "#e8e8e8"; g.beginPath(); g.moveTo(6, -3.5); g.lineTo(12, 0); g.lineTo(6, 3.5); g.fill(); }
  g.restore();
}

// ---------------- efeitos ----------------

interface Vivo { e: Efeito; idade: number; dura: number }

export class Efeitos {
  private lista: Vivo[] = [];
  somar(e: Efeito): void {
    const dura = e.t === "estouro" ? 0.22 : e.t === "explosao" ? 0.25 : e.t === "anel" ? 0.35 : e.t === "raio" ? 0.08 : 0;
    if (dura && this.lista.length < 220) this.lista.push({ e, idade: 0, dura });
  }
  limpar(): void { this.lista = []; }
  desenhar(g: G, dt: number): void {
    this.lista = this.lista.filter((v) => (v.idade += dt) < v.dura);
    for (const { e, idade, dura } of this.lista) {
      const k = idade / dura;
      g.globalAlpha = 1 - k;
      if (e.t === "estouro") {
        g.strokeStyle = e.cor;
        g.lineWidth = 4;
        g.beginPath();
        for (let i = 0; i < 7; i++) { const a = i * 0.9; g.moveTo(e.x + Math.cos(a) * (6 + k * 14), e.y + Math.sin(a) * (6 + k * 14)); g.lineTo(e.x + Math.cos(a) * (12 + k * 20), e.y + Math.sin(a) * (12 + k * 20)); }
        g.stroke();
      } else if (e.t === "explosao") {
        circulo(g, e.x, e.y, e.raio * (0.4 + 0.6 * k), "#ffab2e");
        circulo(g, e.x, e.y, e.raio * 0.5 * (1 - k * 0.5), "#fff0a8");
      } else if (e.t === "anel") {
        g.strokeStyle = e.cor;
        g.lineWidth = 7;
        g.beginPath(); g.arc(e.x, e.y, e.raio * (0.3 + 0.7 * k), 0, Math.PI * 2); g.stroke();
      } else if (e.t === "raio") {
        g.strokeStyle = "#fff6c0";
        g.lineWidth = 2.5;
        g.beginPath(); g.moveTo(e.x, e.y); g.lineTo(e.x2, e.y2); g.stroke();
      }
      g.globalAlpha = 1;
    }
  }
}

// ---------------- quadro ----------------

export interface Marcacao { tipo: TipoTorre; x: number; y: number; alcance: number; valido: boolean }

function alcance(g: G, x: number, y: number, r: number, valido: boolean): void {
  if (r <= 0 || r > 1000) return;
  g.fillStyle = valido ? "rgba(255,255,255,.18)" : "rgba(255,40,40,.25)";
  g.strokeStyle = valido ? "rgba(255,255,255,.8)" : "rgba(255,60,60,.9)";
  g.lineWidth = 2;
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
}

export function quadroDoJogo(
  canvas: HTMLCanvasElement, base: HTMLCanvasElement, girado: boolean, jogo: Jogo, efeitos: Efeitos, dt: number,
  selecionada: Torre | null, colocando: Marcacao | null,
): void {
  const g = canvas.getContext("2d")!;
  const escala = canvas.width / (girado ? ALTURA : LARGURA);
  g.setTransform(escala, 0, 0, escala, 0, 0);
  if (girado) { g.translate(ALTURA, 0); g.rotate(Math.PI / 2); }
  const giro = girado ? Math.PI / 2 : 0;
  g.drawImage(base, 0, 0, LARGURA, ALTURA);
  if (selecionada) alcance(g, selecionada.x, selecionada.y, jogo.atributos(selecionada).alcance, true);
  for (const t of jogo.torres) desenharTorre(g, t.tipo, t.x, t.y, t.angulo, t.niveis);
  // os de trás primeiro, para os da frente ficarem por cima
  for (const b of [...jogo.baloes].sort((a, z) => a.d - z.d)) {
    if (b.vivo) desenharBalao(g, b, giro, b.tipo === "zepelim" ? jogo.caminho.ponto(b.d + 12) : [b.x, b.y]);
  }
  for (const p of jogo.projeteis) desenharProjetil(g, p);
  efeitos.desenhar(g, dt);
  if (colocando) {
    alcance(g, colocando.x, colocando.y, colocando.alcance || RAIO_TORRE, colocando.valido);
    g.globalAlpha = 0.75;
    desenharTorre(g, colocando.tipo, colocando.x, colocando.y, -Math.PI / 2);
    g.globalAlpha = 1;
  }
}

// cenário pronto numa imagem, para não redesenhar a cada quadro
export function cenario(indice: number, largura = LARGURA * 1.5): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = largura;
  c.height = (largura * ALTURA) / LARGURA;
  const g = c.getContext("2d")!;
  g.scale(largura / LARGURA, largura / LARGURA);
  fundo(g, MAPAS[indice]);
  return c;
}
