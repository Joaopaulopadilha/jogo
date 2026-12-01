import { FORMAS, LARGURA, OCULTAS, TEMPO_LIMPEZA, VISIVEIS, type Jogo, type Tipo } from "./motor.ts";

export const COR: Record<Tipo, string> = { I: "#35dcf5", J: "#5472ff", L: "#ff9a2e", O: "#ffd43b", S: "#42d977", T: "#bd5cff", Z: "#ff4b6b" };

export interface Rastro { colunas: number[]; de: number; ate: number; cor: string; idade: number }
export const VIDA_RASTRO = 0.18;

function bloco(g: CanvasRenderingContext2D, x: number, y: number, c: number, cor: string): void {
  const m = Math.max(1, c * 0.04);
  const b = Math.max(2, c * 0.16);
  const l = c - 2 * m;
  g.fillStyle = cor;
  g.fillRect(x + m, y + m, l, l);
  g.fillStyle = "rgba(255,255,255,.45)"; // luz em cima e à esquerda
  g.fillRect(x + m, y + m, l, b);
  g.fillRect(x + m, y + m + b, b, l - b);
  g.fillStyle = "rgba(0,0,0,.35)"; // sombra embaixo e à direita
  g.fillRect(x + m + b, y + m + l - b, l - b, b);
  g.fillRect(x + m + l - b, y + m + b, b, l - 2 * b);
}

export function desenharTabuleiro(canvas: HTMLCanvasElement, jogo: Jogo, rastros: Rastro[]): void {
  const g = canvas.getContext("2d")!;
  const c = canvas.width / LARGURA;
  g.fillStyle = "#070a12";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.strokeStyle = "rgba(140,170,255,.09)";
  g.lineWidth = 1;
  g.beginPath();
  for (let x = 1; x < LARGURA; x++) { g.moveTo(x * c, 0); g.lineTo(x * c, canvas.height); }
  for (let y = 1; y < VISIVEIS; y++) { g.moveTo(0, y * c); g.lineTo(canvas.width, y * c); }
  g.stroke();

  for (const r of rastros) {
    const forca = Math.max(0, 1 - r.idade / VIDA_RASTRO);
    g.globalAlpha = forca * 0.3;
    g.fillStyle = r.cor;
    for (const x of r.colunas) g.fillRect(x * c, (r.de - OCULTAS) * c, c, (r.ate - r.de) * c);
    g.globalAlpha = 1;
  }

  for (let y = OCULTAS; y < OCULTAS + VISIVEIS; y++) {
    for (let x = 0; x < LARGURA; x++) {
      const t = jogo.tabuleiro[y][x];
      if (t) bloco(g, x * c, (y - OCULTAS) * c, c, jogo.estado === "fim" ? "#4a5268" : COR[t]);
    }
  }

  // linhas sendo apagadas: clarão que fecha para o meio
  if (jogo.estado === "limpando") {
    const f = Math.max(0, jogo.tempoLimpeza / TEMPO_LIMPEZA);
    for (const y of jogo.limpando) {
      const topo = (y - OCULTAS) * c;
      g.fillStyle = "#070a12";
      g.fillRect(0, topo, canvas.width, c);
      g.fillStyle = `rgba(255,255,255,${0.35 + 0.65 * f})`;
      g.fillRect((canvas.width * (1 - f)) / 2, topo + 1, canvas.width * f, c - 2);
    }
    return;
  }

  if (jogo.estado !== "jogando") return;
  const cor = COR[jogo.peca.tipo];
  for (const [x, y] of jogo.casas()) if (y >= OCULTAS) bloco(g, x * c, (y - OCULTAS) * c, c, cor);
}

// desenha peças soltas (guardada e próximas), empilhadas ou lado a lado conforme o formato do quadro
export function desenharMiniaturas(canvas: HTMLCanvasElement, pecas: (Tipo | null)[], lugares: number, apagada = false): void {
  const g = canvas.getContext("2d")!;
  g.clearRect(0, 0, canvas.width, canvas.height);
  const deitado = canvas.width > canvas.height * 1.4;
  const lw = deitado ? canvas.width / lugares : canvas.width;
  const lh = deitado ? canvas.height : canvas.height / lugares;
  pecas.slice(0, lugares).forEach((t, i) => {
    if (!t) return;
    const casas = FORMAS[t][0];
    const xs = casas.map(([x]) => x), ys = casas.map(([, y]) => y);
    const w = Math.max(...xs) - Math.min(...xs) + 1, h = Math.max(...ys) - Math.min(...ys) + 1;
    const c = Math.floor(Math.min(lw / 4.4, lh / 2.5)) * (i === 0 ? 1 : 0.85);
    const ox = (deitado ? i * lw : 0) + (lw - w * c) / 2;
    const oy = (deitado ? 0 : i * lh) + (lh - h * c) / 2;
    g.globalAlpha = apagada ? 0.35 : 1;
    for (const [x, y] of casas) bloco(g, ox + (x - Math.min(...xs)) * c, oy + (y - Math.min(...ys)) * c, c, COR[t]);
  });
  g.globalAlpha = 1;
}
