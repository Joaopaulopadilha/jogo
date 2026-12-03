import { ALTURA, DIFICULDADES, LARGURA, MAPAS, ORDEM_TORRES, RODADA_FINAL, TORRES, rodada, type TipoBalao, type TipoTorre } from "./dados.ts";
import { Efeitos, cenario, icone, quadroDoJogo } from "./desenho.ts";
import { ALVOS, Jogo, type Alvo, type Efeito, type Salvo, type Torre } from "./motor.ts";
import { Som } from "./som.ts";

const app = document.getElementById("app") as HTMLElement;
const som = new Som();
const temToque = matchMedia("(pointer: coarse)").matches;
if (temToque) document.body.classList.add("com-toque");

const DT = 1 / 60;
const NOME_ALVO: Record<Alvo, string> = { primeiro: "Primeiro", ultimo: "Último", forte: "Mais forte", perto: "Mais perto" };
const ICONES = Object.fromEntries(ORDEM_TORRES.map((t) => [t, icone(t)])) as Record<TipoTorre, string>;
// aviso quando um balão com truque aparece pela primeira vez
const AVISOS: Partial<Record<TipoBalao, string>> = {
  preto: "Balão preto: explosões não pegam",
  branco: "Balão branco: o gelo não pega",
  chumbo: "Chumbo: só explosão, fogo ou energia",
  ceramica: "Cerâmica: aguenta várias pancadas",
  zepelim: "ZEPELIM chegando!",
};

let jogo: Jogo | null = null;
let base: HTMLCanvasElement;
const efeitos = new Efeitos();
let selecionada: Torre | null = null;
let colocando: TipoTorre | null = null;
let mira: { x: number; y: number } | null = null; // onde a torre nova vai ficar
let girado = false;
let pausado = false;
let velocidade = 1;
let automatico = localStorage.getItem("baloes-auto") === "1";
let quadro = 0;
let antes = 0;
let sobra = 0;
let esperaAuto = 0;
let assinatura = "";
let observador: ResizeObserver | null = null;
let trava: WakeLockSentinel | null = null;

const numero = (chave: string): number => Number(localStorage.getItem(chave)) || 0;
let mapaEscolhido = Math.min(MAPAS.length - 1, numero("baloes-mapa"));
let difEscolhida = localStorage.getItem("baloes-dif") === null ? 1 : Math.min(2, numero("baloes-dif"));
const dinheiroTexto = (v: number): string => `$${v.toLocaleString("pt-BR")}`;

// ---------------- salvar ----------------

function lerSalvo(): Salvo | null {
  try {
    const s = JSON.parse(localStorage.getItem("baloes-salvo") ?? "null") as Salvo | null;
    return s && MAPAS[s.mapa] && DIFICULDADES[s.dif] && s.torres.every((t) => TORRES[t[0]]) ? s : null;
  } catch { return null; }
}

// só entre rodadas: o que se faz durante uma rodada vale quando ela termina
function salvar(): void {
  if (jogo && jogo.estado === "espera" && (jogo.rodada > 0 || jogo.torres.length)) localStorage.setItem("baloes-salvo", JSON.stringify(jogo.salvar()));
}

// ---------------- menu ----------------

function desenharMenu(): void {
  const s = lerSalvo();
  app.innerHTML = `
  <div class="tela">
    <h1 class="logo"><span>Estoura</span> <span>Balões</span></h1>
    ${s ? `<button class="botao destaque" data-a="continuar-salvo">Continuar: ${MAPAS[s.mapa].nome} · ${DIFICULDADES[s.dif].nome} · rodada ${s.rodada + 1}</button>` : ""}
    <div class="mapas">${MAPAS.map((m, i) => {
      const r = numero(`baloes-recorde-${i}-${difEscolhida}`);
      return `<button class="mapa ${i === mapaEscolhido ? "escolhido" : ""}" data-a="mapa" data-n="${i}">
        <img src="${cenario(i, 240).toDataURL()}" alt="" /><b>${m.nome}</b><small>${m.nivel}${r ? ` · 🏆 ${r}` : ""}</small></button>`;
    }).join("")}</div>
    <div class="escolha">${DIFICULDADES.map((d, i) => `<button class="botao ${i === difEscolhida ? "escolhido" : ""}" data-a="dif" data-n="${i}">${d.nome}<small>${d.vidas} vidas</small></button>`).join("")}</div>
    <button class="botao ${s ? "" : "destaque"} grande" data-a="novo">Novo jogo</button>
    <div class="sub">
      Coloque torres ao lado do caminho e não deixe os balões escaparem. Sobreviva às <b>${RODADA_FINAL} rodadas</b>.<br>
      ${temToque
        ? "Toque numa torre da loja, toque no campo para escolher o lugar e confirme. Toque numa torre já colocada para melhorar ou vender."
        : "Clique numa torre da loja (ou <b>1–7</b>) e clique no campo. Clique numa torre para melhorar. <b>Espaço</b> começa a rodada ou acelera · <b>P</b> pausa · <b>Esc</b> cancela · <b>M</b> som."}
    </div>
    <a class="voltar" href="../index.html#tabuleiro">← todos os jogos</a>
  </div>`;
}

// ---------------- partida ----------------

function abrir(j: Jogo): void {
  som.iniciar();
  jogo = j;
  base = cenario(j.mapa);
  efeitos.limpar();
  selecionada = null;
  colocando = null;
  mira = null;
  pausado = false;
  velocidade = 1;
  assinatura = "";
  sobra = 0;
  app.innerHTML = `
  <div id="jogo">
    <div class="topo">
      <button class="icone" data-a="pausa" title="Pausa (P)">⏸</button>
      <div class="ficha vidas" title="Vidas">❤ <b id="vidas"></b></div>
      <div class="ficha dinheiro" title="Dinheiro"><b id="dinheiro"></b></div>
      <div class="ficha" title="Rodada">🎈 <b id="rodada"></b></div>
      <button class="icone" data-a="som" title="Som (M)">${som.ligado ? "🔊" : "🔇"}</button>
    </div>
    <div id="palco"><canvas id="campo"></canvas><div id="aviso"></div></div>
    <div class="painel">
      <div id="loja"></div>
      <div class="comandos">
        <button class="botao destaque" data-a="rodada" id="b-rodada"></button>
        <button class="botao auto ${automatico ? "escolhido" : ""}" data-a="auto" title="Começar as rodadas sozinho">Auto</button>
      </div>
    </div>
    <div class="cartao escondido" id="cartao"></div>
  </div>`;
  observador?.disconnect();
  observador = new ResizeObserver(medir);
  observador.observe(document.getElementById("palco") as HTMLElement);
  medir();
  ligarCampo();
  void pedirTrava();
  cancelAnimationFrame(quadro);
  antes = performance.now();
  quadro = requestAnimationFrame(rodar);
}

function medir(): void {
  const palco = document.getElementById("palco");
  const c = document.getElementById("campo") as HTMLCanvasElement | null;
  if (!palco || !c) return;
  const w = palco.clientWidth, h = palco.clientHeight;
  girado = Math.min(w / ALTURA, h / LARGURA) > Math.min(w / LARGURA, h / ALTURA); // gira o campo se assim ele fica maior
  const lw = girado ? ALTURA : LARGURA, lh = girado ? LARGURA : ALTURA;
  const escala = Math.max(0.1, Math.min(w / lw, h / lh));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  c.style.width = `${lw * escala}px`;
  c.style.height = `${lh * escala}px`;
  c.width = Math.round(lw * escala * dpr);
  c.height = Math.round(lh * escala * dpr);
}

// posição do dedo ou do mouse nas coordenadas do campo
function noCampo(e: PointerEvent): { x: number; y: number } {
  const r = (document.getElementById("campo") as HTMLElement).getBoundingClientRect();
  const u = (e.clientX - r.left) / r.width, v = (e.clientY - r.top) / r.height;
  return girado ? { x: v * LARGURA, y: ALTURA - u * ALTURA } : { x: u * LARGURA, y: v * ALTURA };
}

function ligarCampo(): void {
  const c = document.getElementById("campo") as HTMLElement;
  let dedo = false;
  c.addEventListener("pointerdown", (e) => {
    if (!jogo || pausado || e.button > 0) return;
    e.preventDefault();
    som.iniciar();
    const p = noCampo(e);
    if (colocando) {
      mira = p;
      dedo = true;
      c.setPointerCapture(e.pointerId);
      if (e.pointerType === "mouse") confirmar(e.shiftKey);
      return;
    }
    const folga = e.pointerType === "mouse" ? 22 : 36;
    const perto = jogo.torres.map((t) => ({ t, d: Math.hypot(t.x - p.x, t.y - p.y) })).filter((x) => x.d < folga).sort((a, b) => a.d - b.d)[0];
    selecionada = perto?.t ?? null;
  });
  c.addEventListener("pointermove", (e) => {
    if (colocando && (e.pointerType === "mouse" || dedo)) mira = noCampo(e);
  });
  for (const ev of ["pointerup", "pointercancel"] as const) c.addEventListener(ev, () => (dedo = false));
  c.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") mira = null; });
  c.addEventListener("contextmenu", (e) => { e.preventDefault(); cancelar(); });
}

function escolherTorre(tipo: TipoTorre): void {
  if (!jogo) return;
  selecionada = null;
  if (colocando === tipo) { cancelar(); return; }
  colocando = tipo;
  mira = null;
}

function cancelar(): void {
  colocando = null;
  mira = null;
  selecionada = null;
}

function confirmar(manter = false): void {
  if (!jogo || !colocando || !mira) return;
  const t = jogo.colocar(colocando, mira.x, mira.y);
  if (!t) {
    som.tocar("nao");
    if (jogo.preco(TORRES[colocando].preco) > jogo.dinheiro) avisar("Dinheiro insuficiente");
    return;
  }
  som.tocar("colocar");
  if (!manter) colocando = null;
  mira = null;
  salvar();
}

// ---------------- painel ----------------

// refeito só quando algo muda, para os botões não "piscarem" na hora do clique
function atualizarPainel(): void {
  const j = jogo!;
  const loja = document.getElementById("loja");
  if (!loja) return;
  let chave: string;
  if (selecionada) {
    const t = selecionada;
    const pode = ([0, 1] as const).map((c) => j.podeMelhorar(t, c) && j.preco(TORRES[t.tipo].caminhos[c][t.niveis[c]].preco) <= j.dinheiro);
    chave = `t${t.id}.${t.niveis}.${t.alvo}.${pode}.${Math.floor(t.estouros / 10)}`;
  } else if (colocando) chave = `c${colocando}.${temToque}.${!!mira && j.cabe(mira.x, mira.y)}`;
  else chave = `l${ORDEM_TORRES.map((t) => +(j.preco(TORRES[t].preco) <= j.dinheiro))}`;
  if (chave === assinatura) return;
  assinatura = chave;

  if (selecionada) {
    const t = selecionada, def = TORRES[t.tipo];
    const botoes = ([0, 1] as const).map((c) => {
      const n = t.niveis[c];
      const pontos = [0, 1, 2].map((i) => `<i class="${i < n ? "cheio" : ""}"></i>`).join("");
      const m = def.caminhos[c][n];
      if (!m || !j.podeMelhorar(t, c)) return `<button class="melhoria" disabled><span class="pontos">${pontos}</span><b>${n === 3 ? def.caminhos[c][2].nome : "Bloqueado"}</b><small>${n === 3 ? "no máximo" : "o outro caminho já chegou ao 3"}</small></button>`;
      const preco = j.preco(m.preco);
      return `<button class="melhoria" data-a="melhorar" data-n="${c}" ${preco <= j.dinheiro ? "" : "disabled"}><span class="pontos">${pontos}</span><b>${m.nome}</b><small>${m.texto}</small><em>${dinheiroTexto(preco)}</em></button>`;
    }).join("");
    const atira = def.base.renda === 0 && t.tipo !== "gelo" && t.tipo !== "tachinha";
    loja.innerHTML = `
      <div class="cabeca"><img src="${ICONES[t.tipo]}" alt="" /><div><b>${def.nome}</b><small>${def.base.renda ? `rende ${dinheiroTexto(j.atributos(t).renda)} por rodada` : `${t.estouros} estouros`}</small></div><button class="icone" data-a="fechar" title="Fechar (Esc)">✕</button></div>
      <div class="melhorias">${botoes}</div>
      <div class="linha">
        ${atira ? `<button class="botao" data-a="alvo" title="Em quem atirar">🎯 ${NOME_ALVO[t.alvo]}</button>` : ""}
        <button class="botao vender" data-a="vender">Vender ${dinheiroTexto(j.valorVenda(t))}</button>
      </div>`;
  } else if (colocando) {
    const def = TORRES[colocando];
    const bom = !!mira && j.cabe(mira.x, mira.y);
    loja.innerHTML = `
      <div class="cabeca"><img src="${ICONES[colocando]}" alt="" /><div><b>${def.nome}</b><small>${dinheiroTexto(j.preco(def.preco))}</small></div></div>
      <p>${def.texto}</p>
      <p class="dica">${temToque ? "Toque no campo para escolher o lugar." : "Clique no campo para colocar. Shift coloca várias."}</p>
      <div class="linha">
        ${temToque ? `<button class="botao destaque" data-a="confirmar" ${bom ? "" : "disabled"}>✔ Colocar</button>` : ""}
        <button class="botao" data-a="fechar">✖ Cancelar</button>
      </div>`;
  } else {
    loja.innerHTML = `<div class="torres">${ORDEM_TORRES.map((t, i) => {
      const preco = j.preco(TORRES[t].preco);
      return `<button class="torre ${preco <= j.dinheiro ? "" : "cara"}" data-a="comprar" data-t="${t}" title="${TORRES[t].texto} (${i + 1})"><img src="${ICONES[t]}" alt="" /><b>${TORRES[t].nome}</b><small>${dinheiroTexto(preco)}</small></button>`;
    }).join("")}</div>`;
  }
}

function texto(id: string, v: string): void {
  const e = document.getElementById(id);
  if (e && e.textContent !== v) e.textContent = v;
}

function avisar(t: string): void {
  const el = document.getElementById("aviso");
  if (!el) return;
  const d = document.createElement("div");
  d.textContent = t;
  d.addEventListener("animationend", () => d.remove());
  el.replaceChildren(d);
}

// ---------------- rodadas ----------------

function comecarRodada(): void {
  const j = jogo;
  if (!j) return;
  salvar();
  if (!j.comecarRodada()) return;
  som.tocar("rodada");
  const novo = rodada(j.rodada).map((g) => g.tipo).find((t) => AVISOS[t] && !Array.from({ length: j.rodada - 1 }, (_, i) => rodada(i + 1)).some((r) => r.some((g) => g.tipo === t)));
  if (novo) avisar(AVISOS[novo]!);
}

function botaoRodada(): void {
  if (!jogo) return;
  if (jogo.estado === "espera") comecarRodada();
  else velocidade = velocidade === 3 ? 1 : velocidade + 1;
}

function cartao(titulo: string, corpo: string, botoes: string): void {
  const el = document.getElementById("cartao");
  if (!el) return;
  el.innerHTML = `<h1>${titulo}</h1><div class="sub">${corpo}</div>${botoes}<button class="botao" data-a="menu">Menu</button>`;
  el.classList.remove("escondido");
}
const esconderCartao = (): void => document.getElementById("cartao")?.classList.add("escondido");

function alternarPausa(): void {
  if (!jogo || jogo.estado === "perdeu") return;
  pausado = !pausado;
  if (pausado) cartao("Pausa", `${MAPAS[jogo.mapa].nome} · ${DIFICULDADES[jogo.dif].nome}<br>O jogo é salvo no começo e no fim de cada rodada.`, `<button class="botao destaque" data-a="continuar">Continuar</button><button class="botao" data-a="novo">Recomeçar</button>`);
  else esconderCartao();
}

function guardarRecorde(j: Jogo): void {
  const chave = `baloes-recorde-${j.mapa}-${j.dif}`;
  const feitas = j.estado === "espera" ? j.rodada : j.rodada - 1; // rodadas completas
  if (feitas > numero(chave)) localStorage.setItem(chave, String(feitas));
}

function reagir(j: Jogo, e: Efeito): void {
  efeitos.somar(e);
  if (e.t === "estouro") som.tocar("estouro");
  else if (e.t === "explosao") som.tocar("explosao");
  else if (e.t === "escapou") {
    som.tocar("escapou");
    if (temToque) navigator.vibrate?.(40);
    const v = document.querySelector(".ficha.vidas");
    v?.classList.remove("pisca");
    void (v as HTMLElement | null)?.offsetWidth;
    v?.classList.add("pisca");
  } else if (e.t === "fimRodada") {
    som.tocar("fimRodada");
    avisar(`Rodada ${j.rodada} vencida · +${dinheiroTexto(e.ganho)}`);
    guardarRecorde(j);
    salvar();
    esperaAuto = 0.8;
  } else if (e.t === "venceu") {
    som.tocar("venceu");
    pausado = true;
    cartao("Vitória! 🎉", `Você segurou as ${RODADA_FINAL} rodadas com <b>${j.vidas}</b> vidas.<br>Quer continuar no modo livre, cada vez mais difícil?`, `<button class="botao destaque" data-a="continuar">Modo livre</button>`);
  } else if (e.t === "perdeu") {
    som.tocar("perdeu");
    guardarRecorde(j);
    localStorage.removeItem("baloes-salvo");
    cancelar();
    cartao("Os balões passaram", `Você chegou à rodada <b>${j.rodada}</b> em ${MAPAS[j.mapa].nome} (${DIFICULDADES[j.dif].nome}).`, `<button class="botao destaque" data-a="novo">Tentar de novo</button>`);
  }
}

// ---------------- laço ----------------

function rodar(agora: number): void {
  const j = jogo;
  if (!j) return;
  quadro = requestAnimationFrame(rodar);
  const dt = Math.min(0.1, Math.max(0, (agora - antes) / 1000)); // aba que ficou parada não dá um salto no tempo
  antes = agora;
  if (!pausado) {
    sobra += dt * velocidade;
    while (sobra >= DT && !pausado) {
      sobra -= DT;
      for (const e of j.passo(DT)) reagir(j, e);
    }
    if (automatico && j.estado === "espera" && j.rodada > 0 && (esperaAuto -= dt) <= 0) comecarRodada();
  }
  const marca = colocando && mira ? { tipo: colocando, ...mira, alcance: TORRES[colocando].base.alcance, valido: j.cabe(mira.x, mira.y) && j.preco(TORRES[colocando].preco) <= j.dinheiro } : null;
  quadroDoJogo(document.getElementById("campo") as HTMLCanvasElement, base, girado, j, efeitos, pausado ? 0 : dt, selecionada, marca);
  texto("vidas", String(j.vidas));
  texto("dinheiro", dinheiroTexto(j.dinheiro));
  const atual = j.estado === "espera" ? j.rodada + 1 : j.rodada;
  texto("rodada", atual <= RODADA_FINAL ? `${atual}/${RODADA_FINAL}` : String(atual));
  texto("b-rodada", j.estado === "rodando" ? `⏩ ${velocidade}×` : `▶ Rodada ${j.rodada + 1}`);
  atualizarPainel();
}

function sair(): void {
  cancelAnimationFrame(quadro);
  observador?.disconnect();
  if (jogo) guardarRecorde(jogo);
  salvar();
  jogo = null;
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

// ---------------- teclado e cliques ----------------

addEventListener("keydown", (e) => {
  if (!jogo || e.metaKey || e.ctrlKey || e.altKey) return;
  som.iniciar();
  if (e.code === "KeyM") { alternarSom(); return; }
  if (e.code === "KeyP") { alternarPausa(); return; }
  if (e.code === "Escape") { if (colocando || selecionada) cancelar(); else alternarPausa(); return; }
  if (e.code === "Space") {
    e.preventDefault();
    if (e.repeat) return;
    const destaque = document.querySelector<HTMLButtonElement>(".cartao:not(.escondido) .botao.destaque");
    if (destaque) destaque.click(); else botaoRodada();
    return;
  }
  const n = Number(e.key);
  if (!pausado && n >= 1 && n <= ORDEM_TORRES.length) escolherTorre(ORDEM_TORRES[n - 1]);
});

function alternarSom(): void {
  const ligado = som.alternar();
  const b = document.querySelector('[data-a="som"]');
  if (b) b.textContent = ligado ? "🔊" : "🔇";
}

function novoJogo(): void {
  localStorage.removeItem("baloes-salvo");
  abrir(new Jogo(mapaEscolhido, difEscolhida));
}

app.addEventListener("click", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-a]");
  if (!el || el.disabled) return;
  el.blur(); // senão a barra de espaço "clica" no botão de novo
  switch (el.dataset.a) {
    case "mapa": mapaEscolhido = Number(el.dataset.n); localStorage.setItem("baloes-mapa", String(mapaEscolhido)); desenharMenu(); break;
    case "dif": difEscolhida = Number(el.dataset.n); localStorage.setItem("baloes-dif", String(difEscolhida)); desenharMenu(); break;
    case "novo":
      // não apaga uma partida salva sem querer
      if (!jogo && lerSalvo() && !confirm("Começar um jogo novo apaga a partida salva. Continuar?")) break;
      if (jogo) { mapaEscolhido = jogo.mapa; difEscolhida = jogo.dif; }
      novoJogo();
      break;
    case "continuar-salvo": { const s = lerSalvo(); if (s) abrir(Jogo.carregar(s)); break; }
    case "menu": sair(); break;
    case "pausa": alternarPausa(); break;
    case "continuar": pausado = false; esconderCartao(); break;
    case "som": som.iniciar(); alternarSom(); break;
    case "rodada": botaoRodada(); break;
    case "auto":
      automatico = !automatico;
      esperaAuto = 0.3;
      localStorage.setItem("baloes-auto", automatico ? "1" : "0");
      el.classList.toggle("escolhido", automatico);
      break;
    case "comprar": escolherTorre(el.dataset.t as TipoTorre); break;
    case "confirmar": confirmar(); break;
    case "fechar": cancelar(); break;
    case "melhorar":
      if (jogo && selecionada && jogo.melhorar(selecionada, Number(el.dataset.n) as 0 | 1)) { som.tocar("melhorar"); salvar(); }
      break;
    case "alvo": if (selecionada) { selecionada.alvo = ALVOS[(ALVOS.indexOf(selecionada.alvo) + 1) % ALVOS.length]; salvar(); } break;
    case "vender": if (jogo && selecionada) { jogo.vender(selecionada); selecionada = null; som.tocar("vender"); salvar(); } break;
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) { if (jogo && !pausado && jogo.estado === "rodando") alternarPausa(); return; }
  void verificarVersao();
  if (jogo) void pedirTrava();
});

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
if (import.meta.env.DEV) Object.defineProperty(window, "__baloes", { get: () => jogo });

desenharMenu();
