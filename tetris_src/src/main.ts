import { COR, VIDA_RASTRO, desenharMiniaturas, desenharTabuleiro, type Rastro } from "./desenho.ts";
import { Jogo, LARGURA, PROXIMAS, VISIVEIS, type Evento } from "./motor.ts";
import { Som } from "./som.ts";

const app = document.getElementById("app") as HTMLElement;
const som = new Som();
const temToque = matchMedia("(pointer: coarse)").matches;
if (temToque) document.body.classList.add("com-toque");

const ATRASO_REPETICAO = 0.16; // segurando para o lado: espera isto e depois repete
const REPETICAO = 0.045;
const NIVEIS_INICIAIS = [1, 5, 10, 15];

let jogo: Jogo | null = null;
let quadro = 0;
let antes = 0;
let pausado = false;
let fimMostrado = false;
let desdeFim = 0;
let rastros: Rastro[] = [];
let observador: ResizeObserver | null = null;
let trava: WakeLockSentinel | null = null;

const numero = (chave: string): number => Number(localStorage.getItem(chave)) || 0;
let nivelEscolhido = NIVEIS_INICIAIS.includes(numero("tetris-nivel")) ? numero("tetris-nivel") : 1;

const vibrar = (ms: number | number[]): void => { if (temToque) navigator.vibrate?.(ms); };

// ---------------- direção segurada (teclado e botões) ----------------

const teclas = new Set<string>();
const dedos = new Map<number, string>(); // dedo -> botão apertado
const lados: number[] = []; // direções seguradas; vale a última apertada
let esperaLado = 0;

function apertarLado(dx: -1 | 1): void {
  soltarLado(dx);
  lados.push(dx);
  esperaLado = ATRASO_REPETICAO;
  if (!pausado) jogo?.mover(dx);
}
function soltarLado(dx: number): void {
  const i = lados.indexOf(dx);
  if (i < 0) return;
  lados.splice(i, 1);
  esperaLado = ATRASO_REPETICAO;
}
function soltarTudo(): void {
  teclas.clear();
  dedos.clear();
  lados.length = 0;
  gesto = null;
  marcarBotoes();
}

const descendo = (): boolean => teclas.has("ArrowDown") || teclas.has("KeyS") || [...dedos.values()].includes("baixo");

function comando(b: string): void {
  if (!jogo || pausado) return;
  if (b === "horario") jogo.girar(1);
  else if (b === "antihorario") jogo.girar(-1);
  else if (b === "queda") jogo.derrubar();
  else if (b === "guardar") jogo.guardar();
}

const TECLA: Record<string, string> = {
  ArrowUp: "horario", KeyX: "horario", KeyW: "horario",
  KeyZ: "antihorario", ControlLeft: "antihorario", ControlRight: "antihorario",
  Space: "queda",
  KeyC: "guardar", ShiftLeft: "guardar", ShiftRight: "guardar",
};
const DIRECAO: Record<string, -1 | 1> = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };

addEventListener("keydown", (e) => {
  if (!jogo || e.metaKey || e.altKey) return;
  som.iniciar();
  const cartao = document.querySelector<HTMLButtonElement>(".cartao:not(.escondido) .botao.destaque");
  if (cartao && (e.code === "Enter" || e.code === "Space")) { e.preventDefault(); if (!e.repeat) cartao.click(); return; }
  if (e.code === "KeyP" || e.code === "Escape") { if (!e.repeat) alternarPausa(); return; }
  if (e.code === "KeyM") { alternarSom(); return; }
  if (e.code === "KeyN") { alternarMusica(); return; }
  if (e.code.startsWith("Arrow") || e.code === "Space") e.preventDefault();
  if (e.repeat) return; // a repetição é controlada pelo jogo
  teclas.add(e.code);
  if (e.code in DIRECAO) apertarLado(DIRECAO[e.code]);
  else if (e.code in TECLA) comando(TECLA[e.code]);
});
addEventListener("keyup", (e) => {
  teclas.delete(e.code);
  const dx = DIRECAO[e.code];
  if (dx && !Object.keys(DIRECAO).some((k) => DIRECAO[k] === dx && teclas.has(k))) soltarLado(dx);
});
addEventListener("blur", () => soltarTudo());

function marcarBotoes(): void {
  const ativos = [...dedos.values()];
  document.querySelectorAll<HTMLElement>(".tecla").forEach((b) => b.classList.toggle("apertada", ativos.includes(b.dataset.b ?? "")));
}

// ---------------- gestos sobre o tabuleiro ----------------

interface Gesto { id: number; x: number; y: number; x0: number; y0: number; inicio: number; eixo: "" | "x" | "y" }
let gesto: Gesto | null = null;

const tamanhoCasa = (): number => (document.getElementById("c-tab")?.clientWidth ?? 300) / LARGURA;

addEventListener("pointerdown", (e) => {
  if (!jogo) return;
  const alvo = e.target as HTMLElement;
  const b = alvo.closest<HTMLElement>("[data-b]")?.dataset.b;
  if (b) {
    e.preventDefault();
    som.iniciar();
    alvo.releasePointerCapture?.(e.pointerId);
    dedos.set(e.pointerId, b);
    marcarBotoes();
    if (b === "esquerda") apertarLado(-1);
    else if (b === "direita") apertarLado(1);
    else comando(b);
    return;
  }
  if (gesto || pausado || !alvo.closest("#palco") || (e.pointerType === "mouse" && e.button !== 0)) return;
  e.preventDefault();
  som.iniciar();
  gesto = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, inicio: performance.now(), eixo: "" };
});

// arrastar para o lado move uma coluna por casa; arrastar para baixo desce junto com o dedo
addEventListener("pointermove", (e) => {
  const g = gesto;
  if (!g || e.pointerId !== g.id || !jogo || pausado) return;
  const casa = tamanhoCasa();
  if (!g.eixo) {
    const dx = Math.abs(e.clientX - g.x0), dy = Math.abs(e.clientY - g.y0);
    if (Math.max(dx, dy) < 12) return;
    g.eixo = dx > dy ? "x" : "y";
  }
  if (g.eixo === "x") {
    while (Math.abs(e.clientX - g.x) >= casa * 0.9) {
      const dx = e.clientX > g.x ? 1 : -1;
      g.x += dx * casa * 0.9;
      jogo.mover(dx);
    }
  } else {
    while (e.clientY - g.y >= casa) {
      g.y += casa;
      jogo.descer();
    }
  }
});

for (const ev of ["pointerup", "pointercancel"] as const) {
  addEventListener(ev, (e) => {
    const b = dedos.get(e.pointerId);
    if (b) {
      dedos.delete(e.pointerId);
      if (b === "esquerda") soltarLado(-1);
      if (b === "direita") soltarLado(1);
      marcarBotoes();
      return;
    }
    const g = gesto;
    if (!g || e.pointerId !== g.id) return;
    gesto = null;
    if (ev === "pointercancel") return;
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    const duracao = performance.now() - g.inicio;
    const casa = tamanhoCasa();
    if (!g.eixo && duracao < 350) comando("horario"); // toque simples gira
    else if (g.eixo === "y" && duracao < 300 && Math.abs(dy) > casa * 2 && Math.abs(dy) > Math.abs(dx) * 1.5) {
      comando(dy > 0 ? "queda" : "guardar"); // peteleco para baixo solta, para cima guarda
    }
  });
}
addEventListener("contextmenu", (e) => { if (jogo) e.preventDefault(); });

// ---------------- telas ----------------

function desenharMenu(): void {
  const recorde = numero("tetris-recorde");
  app.innerHTML = `
  <div class="tela">
    <h1 class="logo">${[..."TETRIS"].map((l, i) => `<span style="--c:${Object.values(COR)[[6, 2, 3, 4, 0, 5][i]]}">${l}</span>`).join("")}</h1>
    <div class="escolha"><span>Começar no nível</span>
      ${NIVEIS_INICIAIS.map((n) => `<button class="botao ${n === nivelEscolhido ? "escolhido" : ""}" data-a="nivel" data-n="${n}">${n}</button>`).join("")}
    </div>
    <button class="botao destaque grande" data-a="jogar">Jogar</button>
    <div class="escolha">
      <button class="botao" data-a="som">${rotuloSom()}</button>
      <button class="botao" data-a="musica">${rotuloMusica()}</button>
    </div>
    ${recorde ? `<div class="sub">Recorde: <b>${recorde.toLocaleString("pt-BR")}</b> pontos · <b>${numero("tetris-recorde-linhas")}</b> linhas</div>` : ""}
    <div class="sub ajuda">
      ${temToque
        ? "No tabuleiro: <b>toque</b> gira, <b>arraste</b> para os lados ou para baixo, <b>peteleco para baixo</b> solta a peça e <b>para cima</b> guarda. Os botões fazem o mesmo; tocar em <b>Guardada</b> troca a peça."
        : "<b>← →</b> movem · <b>↑</b> ou <b>X</b> gira · <b>Z</b> gira ao contrário · <b>↓</b> desce rápido · <b>Espaço</b> solta · <b>C</b> guarda · <b>P</b> pausa · <b>M</b> sons · <b>N</b> música."}
    </div>
    <a class="voltar" href="../index.html#arcade">← todos os jogos</a>
  </div>`;
}

const rotuloSom = (): string => (som.ligado ? "🔊 Sons: sim" : "🔇 Sons: não");
const rotuloMusica = (): string => (som.musicaLigada ? "🎵 Música: sim" : "🎵 Música: não");
function alternarSom(): void { som.alternar(); atualizarRotulos(); }
function alternarMusica(): void { som.alternarMusica(); atualizarRotulos(); }
function atualizarRotulos(): void {
  document.querySelectorAll('[data-a="som"]').forEach((b) => (b.textContent = b.classList.contains("icone") ? (som.ligado ? "🔊" : "🔇") : rotuloSom()));
  document.querySelectorAll('[data-a="musica"]').forEach((b) => {
    if (b.classList.contains("icone")) b.classList.toggle("desligado", !som.musicaLigada);
    else b.textContent = rotuloMusica();
  });
}

function comecar(): void {
  som.iniciar();
  som.recomecarMusica();
  jogo = new Jogo(nivelEscolhido);
  pausado = false;
  fimMostrado = false;
  desdeFim = 0;
  rastros = [];
  soltarTudo();
  app.innerHTML = `
  <div id="jogo">
    <div class="barra">
      <button class="icone" data-a="pausa" title="Pausa (P)">⏸</button>
      <button class="icone" data-a="som" title="Sons (M)">${som.ligado ? "🔊" : "🔇"}</button>
      <button class="icone ${som.musicaLigada ? "" : "desligado"}" data-a="musica" title="Música (N)">🎵</button>
    </div>
    <div class="caixa guardada" data-b="guardar" title="Guardar peça (C)"><span>Guardada</span><canvas id="c-guardada"></canvas></div>
    <div class="placar">
      <div class="pontos"><span>Pontos</span><b id="pontos">0</b></div>
      <div><span>Nível</span><b id="nivel">1</b></div>
      <div><span>Linhas</span><b id="linhas">0</b></div>
      <div class="recorde"><span>Recorde</span><b id="recorde">${numero("tetris-recorde").toLocaleString("pt-BR")}</b></div>
    </div>
    <div id="palco"><div class="moldura"><canvas id="c-tab"></canvas><div id="anuncio"></div></div></div>
    <div class="caixa proximas"><span>Próximas</span><canvas id="c-prox"></canvas></div>
    <div class="botoes esq">
      <div class="tecla" data-b="esquerda">◀</div><div class="tecla" data-b="direita">▶</div>
      <div class="tecla larga" data-b="baixo">▼ descer</div>
    </div>
    <div class="botoes dir">
      <div class="tecla" data-b="antihorario">↺</div><div class="tecla" data-b="horario">↻</div>
      <div class="tecla larga soltar" data-b="queda">⤓ soltar</div>
    </div>
    <div class="cartao escondido" id="cartao"></div>
  </div>`;
  observador?.disconnect();
  observador = new ResizeObserver(medir);
  observador.observe(document.getElementById("palco") as HTMLElement);
  document.querySelectorAll(".caixa").forEach((e) => observador!.observe(e));
  medir();
  void pedirTrava();
  cancelAnimationFrame(quadro);
  antes = performance.now();
  quadro = requestAnimationFrame(rodar);
}

function medir(): void {
  const palco = document.getElementById("palco");
  const tab = document.getElementById("c-tab") as HTMLCanvasElement | null;
  if (!palco || !tab) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  // casas com um número inteiro de pixels, para as linhas não borrarem
  const casa = Math.max(4, Math.floor(Math.min((palco.clientWidth - 6) / LARGURA, (palco.clientHeight - 6) / VISIVEIS) * dpr));
  tab.width = casa * LARGURA;
  tab.height = casa * VISIVEIS;
  tab.style.width = `${tab.width / dpr}px`;
  tab.style.height = `${tab.height / dpr}px`;
  for (const id of ["c-guardada", "c-prox"]) {
    const c = document.getElementById(id) as HTMLCanvasElement;
    c.width = Math.max(1, Math.round(c.clientWidth * dpr));
    c.height = Math.max(1, Math.round(c.clientHeight * dpr));
  }
}

function sair(): void {
  cancelAnimationFrame(quadro);
  observador?.disconnect();
  if (jogo) guardarRecorde(jogo);
  jogo = null;
  soltarTudo();
  void trava?.release();
  trava = null;
  desenharMenu();
}

async function pedirTrava(): Promise<void> {
  try {
    if ("wakeLock" in navigator && !trava) {
      trava = await navigator.wakeLock.request("screen");
      trava.addEventListener("release", () => { trava = null; });
    }
  } catch { /* sem suporte */ }
}

function cartao(titulo: string, texto: string, botoes: string): void {
  const el = document.getElementById("cartao");
  if (!el) return;
  el.innerHTML = `<h1>${titulo}</h1><div class="sub">${texto}</div>${botoes}<button class="botao" data-a="menu">Menu</button>`;
  el.classList.remove("escondido");
}
const esconderCartao = (): void => document.getElementById("cartao")?.classList.add("escondido");

function alternarPausa(): void {
  if (!jogo || jogo.estado === "fim") return;
  pausado = !pausado;
  soltarTudo();
  if (pausado) cartao("Pausa", `Nível ${jogo.nivel} · ${jogo.linhas} linhas`, `<button class="botao destaque" data-a="continuar">Continuar</button><button class="botao" data-a="jogar">Recomeçar</button>`);
  else esconderCartao();
}

function guardarRecorde(j: Jogo): boolean {
  if (j.pontos <= numero("tetris-recorde")) return false;
  localStorage.setItem("tetris-recorde", String(j.pontos));
  localStorage.setItem("tetris-recorde-linhas", String(j.linhas));
  return true;
}

function anunciar(titulo: string, detalhe: string, forte: boolean): void {
  const el = document.getElementById("anuncio");
  if (!el) return;
  const d = document.createElement("div");
  d.className = forte ? "forte" : "";
  d.innerHTML = `<b>${titulo}</b><small>${detalhe}</small>`;
  d.addEventListener("animationend", () => d.remove());
  el.appendChild(d);
}

function tremer(): void {
  const m = document.querySelector<HTMLElement>(".moldura");
  if (!m) return;
  m.classList.remove("tremer");
  void m.offsetWidth; // reinicia a animação
  m.classList.add("tremer");
}

// ---------------- laço ----------------

function texto(id: string, v: string): void {
  const e = document.getElementById(id);
  if (e && e.textContent !== v) e.textContent = v;
}

function reagir(j: Jogo, e: Evento): void {
  som.tocar(e);
  // a peça mudou: o arrasto em andamento não vale para a próxima
  if (e.t === "travar" || e.t === "guardar") gesto = null;
  if (e.t === "queda") {
    vibrar(15);
    if (e.casas > 1) rastros.push({ colunas: e.colunas, de: e.de, ate: e.de + e.casas, cor: COR[e.tipo], idade: 0 });
  } else if (e.t === "jogada") {
    anunciar(e.nome, `+${e.pontos.toLocaleString("pt-BR")}`, e.linhas >= 4);
    if (e.linhas >= 4) { tremer(); vibrar([40, 40, 80]); } else if (e.linhas) vibrar(30);
  } else if (e.t === "nivel") anunciar(`Nível ${j.nivel}`, "mais rápido!", false);
}

function rodar(agora: number): void {
  const j = jogo;
  if (!j) return;
  quadro = requestAnimationFrame(rodar);
  const dt = Math.min(0.1, Math.max(0, (agora - antes) / 1000)); // aba que ficou parada não dá um salto no tempo
  antes = agora;
  if (!pausado) {
    const lado = lados[lados.length - 1];
    if (lado) {
      esperaLado -= dt;
      while (esperaLado <= 0) {
        esperaLado += REPETICAO;
        if (!j.mover(lado)) break;
      }
      esperaLado = Math.max(0, esperaLado);
    }
    for (const e of j.passo(dt, descendo())) reagir(j, e);
    for (const r of rastros) r.idade += dt;
    rastros = rastros.filter((r) => r.idade < VIDA_RASTRO);
    if (j.estado !== "fim") som.musica(j.nivel);
  }

  desenharTabuleiro(document.getElementById("c-tab") as HTMLCanvasElement, j, rastros);
  desenharMiniaturas(document.getElementById("c-guardada") as HTMLCanvasElement, [j.guardada], 1, j.jaGuardou);
  const prox = document.getElementById("c-prox") as HTMLCanvasElement;
  desenharMiniaturas(prox, j.fila, prox.width > prox.height * 1.4 ? 2 : PROXIMAS);
  texto("pontos", j.pontos.toLocaleString("pt-BR"));
  texto("nivel", String(j.nivel));
  texto("linhas", String(j.linhas));
  if (j.pontos > numero("tetris-recorde")) texto("recorde", j.pontos.toLocaleString("pt-BR"));

  if (j.estado === "fim" && !fimMostrado) {
    desdeFim += dt;
    if (desdeFim < 0.8) return;
    fimMostrado = true;
    const novo = guardarRecorde(j);
    cartao("Fim de jogo", `${novo ? "🏆 <b>Novo recorde!</b><br>" : ""}Pontos: <b>${j.pontos.toLocaleString("pt-BR")}</b><br>Linhas: <b>${j.linhas}</b> · Nível: <b>${j.nivel}</b>`, `<button class="botao destaque" data-a="jogar">Jogar de novo</button>`);
  }
}

// ---------------- cliques ----------------

app.addEventListener("click", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-a]");
  if (!el || el.disabled) return;
  el.blur(); // senão a barra de espaço "clica" no botão de novo
  switch (el.dataset.a) {
    case "jogar": if (jogo) guardarRecorde(jogo); comecar(); break;
    case "menu": sair(); break;
    case "pausa": case "continuar": alternarPausa(); break;
    case "som": som.iniciar(); alternarSom(); break;
    case "musica": som.iniciar(); alternarMusica(); break;
    case "nivel":
      nivelEscolhido = Number(el.dataset.n);
      localStorage.setItem("tetris-nivel", String(nivelEscolhido));
      desenharMenu();
      break;
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    if (jogo) { guardarRecorde(jogo); if (!pausado) alternarPausa(); }
    return;
  }
  void verificarVersao();
  if (jogo) void pedirTrava();
});
addEventListener("pagehide", () => { if (jogo) guardarRecorde(jogo); });

// ---------------- versão: celular guarda a página antiga ----------------

async function verificarVersao(): Promise<void> {
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}versao.json?t=${Date.now()}`, { cache: "no-store" });
    const v = String((await r.json()).v || "");
    if (!v || v === __VERSAO__ || document.querySelector(".nova-versao")) return;
    const u = new URL(location.href);
    u.searchParams.set("v", v);
    if (!jogo) { location.replace(u.toString()); return; }
    const b = document.createElement("button");
    b.className = "nova-versao";
    b.textContent = "Nova versão disponível — tocar para atualizar";
    b.onclick = () => location.replace(u.toString());
    document.body.appendChild(b);
  } catch { /* sem rede ou em desenvolvimento */ }
}
void verificarVersao();

// gancho para testes automáticos: só existe no modo de desenvolvimento (some no build)
if (import.meta.env.DEV) Object.defineProperty(window, "__tetris", { get: () => jogo });

desenharMenu();
