// Sons sintetizados, sem arquivos. Os estouros são limitados para não virarem um chiado.

export type NomeSom = "estouro" | "explosao" | "colocar" | "melhorar" | "vender" | "rodada" | "fimRodada" | "escapou" | "venceu" | "perdeu" | "nao";

export class Som {
  private ctx: AudioContext | null = null;
  private ultimo: Partial<Record<NomeSom, number>> = {};
  ligado = localStorage.getItem("baloes-som") !== "0";

  // o navegador só libera áudio depois de um toque ou tecla
  iniciar(): void {
    this.ctx ??= new AudioContext();
    void this.ctx.resume();
  }

  alternar(): boolean {
    this.ligado = !this.ligado;
    localStorage.setItem("baloes-som", this.ligado ? "1" : "0");
    return this.ligado;
  }

  private nota(freq: number, dur: number, tipo: OscillatorType, vol: number, quando: number, ate?: number): void {
    const ctx = this.ctx!;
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

  tocar(nome: NomeSom): void {
    if (!this.ctx || !this.ligado) return;
    const t = this.ctx.currentTime;
    const minimo = nome === "estouro" ? 0.055 : nome === "explosao" ? 0.12 : nome === "escapou" ? 0.25 : 0;
    if (t - (this.ultimo[nome] ?? -9) < minimo) return;
    this.ultimo[nome] = t;
    const seq = (notas: number[], dt: number, tipo: OscillatorType = "triangle", vol = 0.12): void => notas.forEach((f, i) => this.nota(f, dt * 1.4, tipo, vol, t + i * dt));
    switch (nome) {
      case "estouro": this.nota(520 + Math.random() * 260, 0.05, "square", 0.04, t, 180); break;
      case "explosao": this.nota(130, 0.2, "sawtooth", 0.09, t, 35); break;
      case "colocar": seq([330, 495], 0.06); break;
      case "melhorar": seq([523, 659, 880], 0.06); break;
      case "vender": seq([660, 440], 0.07); break;
      case "rodada": seq([392, 523], 0.09); break;
      case "fimRodada": seq([659, 784, 1047], 0.07); break;
      case "escapou": this.nota(220, 0.25, "sawtooth", 0.1, t, 90); break;
      case "venceu": seq([523, 659, 784, 1047, 784, 1047, 1319], 0.12, "square", 0.09); break;
      case "perdeu": seq([494, 440, 370, 294, 196], 0.18); break;
      case "nao": this.nota(150, 0.12, "square", 0.06, t); break;
    }
  }
}
