// Sons e música sintetizados (sem arquivos). A música é a canção popular russa "Korobeiniki", de domínio público.

import type { Evento } from "./motor.ts";

const NOTA: Record<string, number> = { A4: 440, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880 };
const COLCHEIA = 0.2;
// [nota ou "-" para pausa, duração em colcheias]
const MELODIA = (
  "E5:2 B4:1 C5:1 D5:2 C5:1 B4:1 A4:2 A4:1 C5:1 E5:2 D5:1 C5:1 B4:3 C5:1 D5:2 E5:2 C5:2 A4:2 A4:2 -:2 " +
  "-:1 D5:2 F5:1 A5:2 G5:1 F5:1 E5:3 C5:1 E5:2 D5:1 C5:1 B4:2 B4:1 C5:1 D5:2 E5:2 C5:2 A4:2 A4:2 -:2"
).split(" ").map((x) => x.split(":")).map(([n, d]) => ({ freq: NOTA[n] ?? 0, dur: Number(d) }));

export class Som {
  private ctx: AudioContext | null = null;
  private proxima = 0;
  private indice = 0;
  ligado = localStorage.getItem("tetris-som") !== "0";
  musicaLigada = localStorage.getItem("tetris-musica") !== "0";

  // o navegador só libera áudio depois de um toque ou tecla
  iniciar(): void {
    this.ctx ??= new AudioContext();
    void this.ctx.resume();
  }

  alternar(): boolean {
    this.ligado = !this.ligado;
    localStorage.setItem("tetris-som", this.ligado ? "1" : "0");
    return this.ligado;
  }

  alternarMusica(): boolean {
    this.musicaLigada = !this.musicaLigada;
    localStorage.setItem("tetris-musica", this.musicaLigada ? "1" : "0");
    return this.musicaLigada;
  }

  recomecarMusica(): void {
    this.indice = 0;
    this.proxima = 0;
  }

  private nota(freq: number, dur: number, tipo: OscillatorType, vol: number, quando: number, ate?: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = tipo;
    o.frequency.setValueAtTime(freq, quando);
    if (ate) o.frequency.exponentialRampToValueAtTime(ate, quando + dur);
    g.gain.setValueAtTime(vol, quando);
    g.gain.exponentialRampToValueAtTime(0.001, quando + dur);
    o.connect(g).connect(ctx.destination);
    o.start(quando);
    o.stop(quando + dur + 0.02);
  }

  tocar(e: Evento): void {
    if (!this.ctx || !this.ligado) return;
    const t = this.ctx.currentTime;
    const seq = (notas: number[], dt: number, tipo: OscillatorType = "square", vol = 0.09): void => notas.forEach((f, i) => this.nota(f, dt * 1.4, tipo, vol, t + i * dt));
    switch (e.t) {
      case "mover": this.nota(210, 0.04, "square", 0.04, t); break;
      case "girar": this.nota(420, 0.07, "square", 0.05, t, 640); break;
      case "guardar": seq([520, 390], 0.06, "triangle", 0.12); break;
      case "queda": this.nota(170, 0.14, "sawtooth", 0.12, t, 50); break;
      case "travar": this.nota(130, 0.07, "triangle", 0.14, t, 90); break;
      case "jogada":
        if (e.linhas >= 4) seq([523, 659, 784, 1047, 1319, 1568], 0.06, "square", 0.1);
        else seq([523, 659, 784, 1047].slice(0, e.linhas + 1), 0.07);
        break;
      case "nivel": seq([392, 523, 659, 784, 1047], 0.09, "triangle", 0.15); break;
      case "fim": seq([494, 440, 370, 294, 196], 0.16, "triangle", 0.18); break;
    }
  }

  // chamada a cada quadro enquanto se joga: agenda só um pouquinho à frente, então pausar silencia
  musica(nivel: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicaLigada) return;
    const agora = ctx.currentTime;
    if (this.proxima < agora) this.proxima = agora + 0.05;
    const passo = COLCHEIA / (1 + Math.min(nivel, 15) * 0.018); // acelera um pouco com o nível
    while (this.proxima < agora + 0.15) {
      const n = MELODIA[this.indice];
      if (n.freq) {
        this.nota(n.freq, n.dur * passo * 0.95, "square", 0.028, this.proxima);
        this.nota(n.freq / 4, n.dur * passo * 0.7, "triangle", 0.06, this.proxima);
      }
      this.proxima += n.dur * passo;
      this.indice = (this.indice + 1) % MELODIA.length;
    }
  }
}
