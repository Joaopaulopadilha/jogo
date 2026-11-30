// A mesa do anfitrião: sala de espera, bots, rodadas e o entra-e-sai no meio da partida. Não sabe se o jogador está
// no mesmo aparelho ou longe: tudo que sai vai pela função `enviar(uid, mensagem)`.

import { escolherCarta, melhorCor } from "./bot.ts";
import {
  MAX_JOGADORES, achar, atual, comecarRodada, comprar, dizerUno, entrarNaPartida, jogar, novaPartida, passar, pegar, sairDaPartida,
  vistaPara, type Cor, type Partida,
} from "./regras.ts";

export type Msg = { t: string; [k: string]: unknown };

export interface Humano { uid: string; nome: string; conectado: boolean; desde: number }

const NOMES_BOT = ["Seu Zé", "Dona Maria", "Tião", "Chica", "Juca", "Nena"];
export const VOLTA_MS = 45000; // quem cai tem esse tempo para voltar ao mesmo lugar
export const VEZ_SEM_DONO_MS = 6000; // na vez de quem caiu, a mesa compra e passa para o jogo não travar
const TEMPO_PEGAR_MS = 2600; // os bots dão esse tempo antes de pegar quem esqueceu o UNO

export class Mesa {
  fase: "sala" | "jogo" = "sala";
  readonly humanos: Humano[] = [];
  p: Partida | null = null;
  bots = 0; // quantos bots o anfitrião quer na mesa
  private proximoBot = 0;
  private acaoEm = 0;
  private vulneravelDesde = 0;
  private ultimoVulneravel: string | null = null;

  constructor(private readonly enviar: (uid: string, m: Msg) => void, readonly hostUid: string, private readonly rnd: () => number = Math.random) {}

  private ehBot = (chave: string): boolean => chave.startsWith("bot:");
  private novoBot(): { chave: string; nome: string } {
    const k = this.proximoBot++;
    return { chave: `bot:${k}`, nome: NOMES_BOT[k % NOMES_BOT.length] };
  }

  // ---------------- entrar e sair ----------------

  // entra (na sala ou no meio da partida) ou volta depois de cair. Devolve false se não houver vaga.
  entrar(uid: string, nome: string, agora = Date.now()): boolean {
    nome = nome.trim().slice(0, 16) || "Jogador";
    const h = this.humanos.find((x) => x.uid === uid);
    if (h) {
      h.conectado = true;
      h.nome = nome;
      const j = this.p && achar(this.p, uid);
      if (j) j.nome = nome;
      this.transmitir();
      return true;
    }
    if (this.humanos.length >= MAX_JOGADORES) {
      this.enviar(uid, { t: "cheia", motivo: "A mesa já tem 6 pessoas." });
      return false;
    }
    this.humanos.push({ uid, nome, conectado: true, desde: agora });
    const p = this.p;
    if (this.fase === "jogo" && p) {
      if (!entrarNaPartida(p, uid, nome, this.rnd)) {
        // mesa cheia: assume o lugar (e a mão) de um bot
        const bot = p.jogadores.find((j) => this.ehBot(j.chave))!;
        if (p.vulneravel === bot.chave) p.vulneravel = null;
        p.aviso = `${nome} entrou no lugar de ${bot.nome}`;
        p.avisoId++;
        bot.chave = uid;
        bot.nome = nome;
        bot.pontos = 0;
        bot.vitorias = 0;
      }
      this.acaoEm = Math.max(this.acaoEm, agora + 1200);
    } else if (this.humanos.length + this.bots > MAX_JOGADORES) this.bots = MAX_JOGADORES - this.humanos.length;
    this.transmitir();
    return true;
  }

  // a ligação caiu: guarda o lugar por um tempo
  caiu(uid: string, agora = Date.now()): void {
    const h = this.humanos.find((x) => x.uid === uid);
    if (!h) return;
    if (this.fase === "sala") this.humanos.splice(this.humanos.indexOf(h), 1);
    else { h.conectado = false; h.desde = agora; }
    this.transmitir();
  }

  // saiu de vez (tocou em "Sair" ou passou do tempo)
  remover(uid: string, agora = Date.now()): void {
    const i = this.humanos.findIndex((x) => x.uid === uid);
    if (i < 0) return;
    this.humanos.splice(i, 1);
    if (this.p) {
      sairDaPartida(this.p, uid, this.rnd);
      this.acaoEm = Math.max(this.acaoEm, agora + 1200);
      if (this.p.jogadores.length < 2) this.voltarSala();
    }
    this.transmitir();
  }

  // ---------------- sala e rodadas ----------------

  definirBots(n: number): void {
    if (this.fase !== "sala" || !Number.isInteger(n)) return;
    this.bots = Math.max(0, Math.min(MAX_JOGADORES - this.humanos.length, n));
    this.transmitir();
  }

  iniciar(agora = Date.now()): boolean {
    if (this.fase !== "sala") return false;
    const quem = this.humanos.filter((h) => h.conectado).map((h) => ({ chave: h.uid, nome: h.nome }));
    const bots = Math.min(this.bots, MAX_JOGADORES - quem.length);
    this.proximoBot = 0;
    for (let k = 0; k < bots; k++) quem.push(this.novoBot());
    if (quem.length < 2) return false;
    this.p = novaPartida(quem, this.rnd);
    this.fase = "jogo";
    this.acaoEm = agora + 1800;
    this.transmitir();
    return true;
  }

  private voltarSala(): void {
    this.fase = "sala";
    this.p = null;
    for (const h of [...this.humanos]) if (!h.conectado) this.humanos.splice(this.humanos.indexOf(h), 1);
    this.bots = Math.min(this.bots, MAX_JOGADORES - this.humanos.length);
  }

  // ---------------- mensagens dos jogadores ----------------

  receber(uid: string, m: Msg, agora = Date.now()): void {
    if (m.t === "sair") { if (uid !== this.hostUid) this.remover(uid, agora); return; }
    if (uid === this.hostUid) {
      if (m.t === "bots") { this.definirBots(Number(m.n)); return; }
      if (m.t === "iniciar") { this.iniciar(agora); return; }
      if (m.t === "sala") { if (this.fase === "jogo") { this.voltarSala(); this.transmitir(); } return; }
      if (m.t === "proxima" && this.p?.fase === "fim" && this.p.jogadores.length >= 2) {
        comecarRodada(this.p, this.rnd);
        this.acaoEm = agora + 1800;
        this.transmitir();
        return;
      }
    }
    const p = this.p;
    if (this.fase !== "jogo" || !p || !achar(p, uid)) return;
    let mudou = false;
    if (m.t === "jogar") mudou = jogar(p, uid, Number(m.id), m.cor as Cor | undefined, this.rnd);
    else if (m.t === "comprar") mudou = comprar(p, uid, this.rnd);
    else if (m.t === "passar") mudou = passar(p, uid);
    else if (m.t === "uno") mudou = dizerUno(p, uid);
    else if (m.t === "pegar") mudou = pegar(p, uid, this.rnd);
    if (mudou) {
      this.acaoEm = Math.max(this.acaoEm, agora + 1100);
      this.transmitir();
    }
  }

  // ---------------- bots e andamento ----------------

  // chamada várias vezes por segundo
  tick(agora = Date.now()): boolean {
    // quem caiu e não voltou libera o lugar
    for (const h of [...this.humanos]) {
      if (this.fase === "jogo" && !h.conectado && h.uid !== this.hostUid && agora - h.desde >= VOLTA_MS) { this.remover(h.uid, agora); return true; }
    }
    const p = this.p;
    if (this.fase !== "jogo" || !p || p.fase !== "jogando") return false;

    // um bot atento pega quem esqueceu o UNO (depois de um tempinho, para a pessoa ter chance)
    if (p.vulneravel !== this.ultimoVulneravel) { this.ultimoVulneravel = p.vulneravel; this.vulneravelDesde = agora; }
    if (p.vulneravel && agora - this.vulneravelDesde >= TEMPO_PEGAR_MS) {
      const bot = p.jogadores.find((j) => this.ehBot(j.chave) && j.chave !== p.vulneravel);
      if (bot) { pegar(p, bot.chave, this.rnd); this.acaoEm = agora + 900; this.transmitir(); return true; }
    }

    if (agora < this.acaoEm) return false;
    const j = atual(p);
    if (!this.ehBot(j.chave)) {
      const h = this.humanos.find((x) => x.uid === j.chave);
      if (!h || h.conectado || agora - Math.max(h.desde, this.acaoEm) < VEZ_SEM_DONO_MS) return false;
      if (p.comprada !== null) passar(p, j.chave);
      else if (comprar(p, j.chave, this.rnd) && atual(p) === j) passar(p, j.chave);
    } else {
      const c = escolherCarta(p, j.chave, this.rnd);
      if (c) {
        if (j.mao.length === 2 && this.rnd() < 0.85) dizerUno(p, j.chave); // às vezes esquece
        jogar(p, j.chave, c.id, c.cor === null ? melhorCor(j.mao.filter((x) => x !== c), this.rnd) : undefined, this.rnd);
      } else if (p.comprada !== null) passar(p, j.chave);
      else comprar(p, j.chave, this.rnd);
    }
    this.acaoEm = agora + 1100 + this.rnd() * 700;
    this.transmitir();
    return true;
  }

  // ---------------- saída ----------------

  transmitir(): void {
    if (this.fase === "sala" || !this.p) {
      for (const h of this.humanos) {
        if (!h.conectado) continue;
        this.enviar(h.uid, { t: "sala", bots: this.bots, jogadores: this.humanos.map((x) => ({ nome: x.nome, eu: x.uid === h.uid, host: x.uid === this.hostUid })) });
      }
      return;
    }
    const info = (chave: string): { bot: boolean; conectado: boolean } =>
      this.ehBot(chave) ? { bot: true, conectado: true } : { bot: false, conectado: !!this.humanos.find((h) => h.uid === chave)?.conectado };
    for (const h of this.humanos) if (h.conectado) this.enviar(h.uid, { ...vistaPara(this.p, h.uid, info) });
  }
}
