import { Mesa } from "./mesa.ts";
import { Anfitriao, Convidado, normalizarPalavra, palavraAleatoria, type Msg } from "./rede.ts";
import { CORES, MAX_JOGADORES, NOME_COR, nomeCarta, type Carta, type Valor, type Vista } from "./regras.ts";

// ---------------- estado do aparelho ----------------

const app = document.getElementById("app") as HTMLElement;
const faixa = document.getElementById("faixa") as HTMLElement;
const toast = document.getElementById("toast") as HTMLElement;

function lerUid(): string {
  let u = localStorage.getItem("unoficial-uid");
  if (!u) {
    u = (crypto.randomUUID?.() ?? String(Math.random()).slice(2) + Date.now()).replace(/-/g, "").slice(0, 32);
    localStorage.setItem("unoficial-uid", u);
  }
  return u;
}
const uid = lerUid();
let nome = localStorage.getItem("unoficial-nome") || "";

type Tela = "menu" | "conectando" | "sala" | "jogo";
let tela: Tela = "menu";
let mesa: Mesa | null = null; // só existe no aparelho do anfitrião (e no jogo contra bots)
let anf: Anfitriao | null = null;
let conv: Convidado | null = null;
let giro = 0;
let palavraSala = ""; // vazio = jogo só contra bots, sem sala
let erroMenu = "";
let textoConexao = "";
let ultimaSala: { bots: number; jogadores: { nome: string; eu: boolean; host: boolean }[] } | null = null;
let vista: Vista | null = null;
let escolhendoCor = -1; // id do coringa esperando a cor
let avisoVisto = -1;
let idsAntes = new Set<number>();
let novas = new Set<number>();
let rodadaVista = 0;
let eraMinhaVez = false;
let trava: WakeLockSentinel | null = null;

const esc = (s: unknown): string => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

// ---------------- ligação mesa <-> tela <-> rede ----------------

function receber(m: Msg): void {
  if (m.t === "sala") {
    if (tela === "jogo") anunciar("A partida acabou: voltamos para a sala", false);
    ultimaSala = m as unknown as NonNullable<typeof ultimaSala>;
    vista = null;
    tela = "sala";
    desenhar();
  } else if (m.t === "estado") {
    const v = m as unknown as Vista;
    if (tela !== "jogo" || v.rodada !== rodadaVista) {
      avisoVisto = -1;
      idsAntes = new Set(v.mao.map((c) => c.id));
      novas = new Set();
      escolhendoCor = -1;
      rodadaVista = v.rodada;
    } else {
      const chegaram = v.mao.filter((c) => !idsAntes.has(c.id));
      if (chegaram.length) novas = new Set(chegaram.map((c) => c.id));
      idsAntes = new Set(v.mao.map((c) => c.id));
    }
    vista = v;
    tela = "jogo";
    desenhar();
  } else if (m.t === "cheia") {
    sairParaMenu(String(m.motivo || "Não foi possível entrar."));
  } else if (m.t === "versao") {
    sairParaMenu("O anfitrião está com outra versão do jogo. Atualize a página e tente de novo.");
  }
}

function criarMesa(): Mesa {
  const m = new Mesa((dest, msg) => {
    if (dest === uid) receber(msg);
    else anf?.enviar(dest, msg);
  }, uid);
  mesa = m;
  giro = window.setInterval(() => m.tick(), 250);
  return m;
}

function agir(m: Msg): void {
  if (mesa) mesa.receber(uid, m);
  else conv?.enviar(m);
}

function fecharTudo(): void {
  clearInterval(giro);
  anf?.fechar();
  const c = conv;
  if (c) {
    c.enviar({ t: "sair" }); // avisa que saiu de vez, para o lugar vagar na hora
    setTimeout(() => c.fechar(), 300);
  }
  anf = null;
  conv = null;
  mesa = null;
  vista = null;
  ultimaSala = null;
  rodadaVista = 0;
  palavraSala = "";
  faixa.classList.add("escondido");
  toast.innerHTML = "";
}

function sairParaMenu(erro = ""): void {
  fecharTudo();
  erroMenu = erro;
  tela = "menu";
  desenhar();
}

function guardarNome(): void {
  const el = document.getElementById("nome") as HTMLInputElement | null;
  if (el) nome = el.value.trim().slice(0, 16);
  if (!nome) nome = "Jogador";
  localStorage.setItem("unoficial-nome", nome);
}

function jogarContraBots(n: number): void {
  guardarNome();
  fecharTudo();
  const m = criarMesa();
  m.entrar(uid, nome);
  m.definirBots(n);
  m.iniciar();
}

function criarSala(tentativa = 0): void {
  guardarNome();
  fecharTudo();
  palavraSala = palavraAleatoria();
  const m = criarMesa();
  tela = "sala";
  desenhar();
  anf = new Anfitriao(palavraSala, {
    aoAbrir: () => { m.entrar(uid, nome); },
    aoErro: (tipo) => {
      if (tipo === "palavra-em-uso" && tentativa < 5) criarSala(tentativa + 1);
      else sairParaMenu("Não consegui abrir a sala (" + tipo + "). Verifique a internet.");
    },
    aoEntrou: (l) => { m.entrar(l.uid, l.nome); },
    aoSaiu: (l) => { m.caiu(l.uid); },
    aoMensagem: (l, msg) => { m.receber(l.uid, msg); },
  });
}

function entrarNaSala(): void {
  guardarNome();
  const p = normalizarPalavra((document.getElementById("palavra") as HTMLInputElement | null)?.value ?? "");
  if (!p) { erroMenu = "Digite a palavra da sala."; desenhar(); return; }
  fecharTudo();
  palavraSala = p;
  tela = "conectando";
  textoConexao = "Conectando...";
  desenhar();
  conv = new Convidado(p, uid, nome, {
    aoConectar: () => { faixa.classList.add("escondido"); },
    aoDesconectar: () => { faixa.textContent = "Conexão perdida. Reconectando..."; faixa.classList.remove("escondido"); },
    aoMensagem: receber,
    aoEstado: (t) => { textoConexao = t; if (tela === "conectando") desenhar(); },
  });
}

const linkDaSala = (): string => `${location.origin}${location.pathname}?sala=${encodeURIComponent(palavraSala)}`;

// ---------------- telas ----------------

async function pedirTrava(): Promise<void> {
  try {
    if ("wakeLock" in navigator && !trava) {
      trava = await navigator.wakeLock.request("screen");
      trava.addEventListener("release", () => { trava = null; });
    }
  } catch { /* sem permissão ou sem suporte */ }
}

function desenhar(): void {
  if (tela === "jogo") void pedirTrava();
  else { void trava?.release(); trava = null; eraMinhaVez = false; }
  if (tela === "menu") desenharMenu();
  else if (tela === "conectando") desenharConectando();
  else if (tela === "sala") desenharSala();
  else if (vista) desenharJogo(vista);
}

function desenharMenu(): void {
  const sala = new URLSearchParams(location.search).get("sala") ?? "";
  app.innerHTML = `
  <div class="tela">
    <div class="logo">UNOFICIAL</div>
    <div class="sub">De 2 a ${MAX_JOGADORES} jogadores, online por palavra de sala. Dá para entrar com a partida em andamento.</div>
    <div class="bloco">
      <h2>Seu nome</h2>
      <input type="text" id="nome" maxlength="16" placeholder="Como você quer ser chamado" value="${esc(nome)}" autocomplete="off" />
    </div>
    <div class="bloco">
      <h2>Jogar com amigos</h2>
      <button class="botao ouro" data-a="criar">Criar sala</button>
      <div class="linha">
        <input type="text" id="palavra" maxlength="16" placeholder="palavra da sala" value="${esc(sala)}" autocomplete="off" autocapitalize="off" />
        <button class="botao destaque" data-a="entrar" style="flex:0 0 auto">Entrar</button>
      </div>
    </div>
    <div class="bloco">
      <h2>Contra quantos bots?</h2>
      <div class="linha">${[1, 2, 3, 4, 5].map((n) => `<button class="botao" data-a="bots" data-n="${n}">${n}</button>`).join("")}</div>
    </div>
    <div class="erro">${esc(erroMenu)}</div>
    <details>
      <summary>Como jogar</summary>
      <ul>
        <li>Cada um começa com <b>7 cartas</b>. Na sua vez, jogue uma da mesma <b>cor</b> ou do mesmo <b>símbolo</b> da mesa, ou um coringa.</li>
        <li>Sem carta para jogar, <b>compre</b> uma. Se ela servir, você pode jogar na hora ou passar.</li>
        <li><b>⊘</b> pula o próximo · <b>⇄</b> inverte o sentido (a dois, pula) · <b>+2</b> o próximo compra 2 e perde a vez.</li>
        <li><b>Coringa</b> escolhe a cor · <b>+4</b> escolhe a cor, vale a qualquer momento e o próximo compra 4.</li>
        <li><b>Acumulando:</b> quem recebe um +2 pode jogar outro <b>+2</b> ou um <b>+4</b> por cima; sobre um +4, só outro <b>+4</b>. A soma passa adiante, e quem não responder compra tudo.</li>
        <li>Ficando com uma carta, toque em <b>UNO!</b>. Quem esquecer pode ser pego e compra 2, até o próximo jogar.</li>
        <li>Vence quem acabar as cartas. Os pontos das mãos dos outros vão para o vencedor.</li>
      </ul>
    </details>
    <a class="voltar" href="../index.html">← todos os jogos</a>
  </div>`;
}

function desenharConectando(): void {
  app.innerHTML = `
  <div class="tela">
    <div class="logo">UNOFICIAL</div>
    <div class="bloco">
      <h2>Sala</h2>
      <div class="palavra">${esc(palavraSala)}</div>
      <div class="sub">${esc(textoConexao)}</div>
      <button class="botao" data-a="menu">Cancelar</button>
    </div>
  </div>`;
}

function desenharSala(): void {
  const s = ultimaSala;
  const humanos = s?.jogadores.length ?? 0;
  const bots = s?.bots ?? 0;
  const lista = s
    ? s.jogadores.map((j) => `<div class="item"><span>${esc(j.nome)}${j.eu ? " (você)" : ""}</span><span class="tag">${j.host ? "ANFITRIÃO" : ""}</span></div>`).join("")
    : `<div class="sub">Abrindo a sala...</div>`;
  app.innerHTML = `
  <div class="tela">
    <div class="logo">UNOFICIAL</div>
    ${palavraSala ? `<div class="bloco">
      <h2>${mesa ? "Sua sala" : "Sala"}</h2>
      <div class="palavra">${esc(palavraSala)}</div>
      <div class="sub">Passe essa palavra ou o link. Dá para entrar mesmo depois de começar.</div>
      <button class="botao" data-a="copiar">Copiar link</button>
    </div>` : ""}
    <div class="bloco"><h2>Pessoas (${humanos}/${MAX_JOGADORES})</h2><div class="lista">${lista}</div></div>
    ${mesa ? `
    <div class="bloco">
      <h2>Bots na mesa</h2>
      <div class="contador"><button class="botao" data-a="menos" ${bots > 0 ? "" : "disabled"}>−</button><b>${bots}</b><button class="botao" data-a="mais" ${humanos + bots < MAX_JOGADORES ? "" : "disabled"}>+</button></div>
      <div class="sub">Se a mesa encher, quem chegar assume o lugar de um bot.</div>
      <button class="botao destaque" data-a="comecar" ${s && humanos + bots >= 2 ? "" : "disabled"}>Começar</button>
      ${s && humanos + bots < 2 ? `<div class="sub">Espere alguém entrar ou adicione um bot.</div>` : ""}
    </div>` : `<div class="sub">Aguardando o anfitrião começar a partida...</div>`}
    <button class="botao" data-a="menu">Sair da sala</button>
  </div>`;
}

// ---------------- a mesa de jogo ----------------

const SIMBOLO: Partial<Record<Valor, string>> = { pula: "⊘", inverte: "⇄", coringa: "★" };

function cartaHtml(c: Carta, extra = "", attrs = "", tag = "div"): string {
  const s = SIMBOLO[c.v] ?? c.v;
  const classes = c.cor ? `c-${c.cor}` : "coringas";
  return `<${tag} class="carta ${classes} ${extra}" title="${esc(nomeCarta(c))}" ${attrs}><span class="canto">${s}</span><span class="oval"></span><span class="meio">${s}</span><span class="canto baixo">${s}</span></${tag}>`;
}

const VERSO = `<div class="carta verso"><span class="oval"></span><span class="meio">UNOFICIAL</span></div>`;
const ordemValor = (v: Valor): number => ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "pula", "inverte", "+2", "coringa", "+4"].indexOf(v);
const ordenar = (mao: Carta[]): Carta[] => [...mao].sort((a, b) => (a.cor ? CORES.indexOf(a.cor) : 9) - (b.cor ? CORES.indexOf(b.cor) : 9) || ordemValor(a.v) - ordemValor(b.v));

function anunciar(texto: string, grito: boolean): void {
  const el = document.createElement("div");
  el.className = "aviso" + (grito ? " grito" : "");
  el.textContent = texto;
  toast.appendChild(el);
  while (toast.childElementCount > 2) toast.firstElementChild?.remove();
  setTimeout(() => el.remove(), 2500);
}

function desenharJogo(v: Vista): void {
  const jogando = v.fase === "jogando";
  const minhaVez = jogando && v.vez === v.eu;
  if (minhaVez && !eraMinhaVez) { try { navigator.vibrate?.(45); } catch { /* ignora */ } }
  eraMinhaVez = minhaVez;
  if (!v.jogaveis.includes(escolhendoCor)) escolhendoCor = -1;

  if (v.avisoId !== avisoVisto) {
    avisoVisto = v.avisoId;
    if (v.aviso && jogando) anunciar(v.aviso, v.aviso.endsWith(": UNO!"));
  }
  if (!jogando) toast.innerHTML = "";

  const eu = v.jogadores[v.eu];
  const n = v.jogadores.length;
  // os outros aparecem na ordem de quem vem depois de mim
  const outros = Array.from({ length: n - 1 }, (_, k) => (v.eu + k + 1) % n)
    .map((i) => {
      const j = v.jogadores[i];
      return `<div class="jogador ${jogando && v.vez === i ? "vez" : ""} ${j.conectado ? "" : "fora"}">
        ${j.qtd === 1 ? `<span class="selo">${j.disse ? "UNO!" : "1!"}</span>` : ""}
        <div class="nome">${esc(j.nome)}${j.bot ? " 🤖" : ""}</div>
        <div class="qtd"><i></i>${j.qtd}</div>
        <div class="info">${j.conectado ? `${j.pontos} pts` : "sem conexão"}</div>
      </div>`;
    })
    .join("");

  let status = "";
  if (minhaVez && v.acumulado > 0) status = `Responda com <b>${v.topo.v === "+2" ? "+2 ou +4" : "+4"}</b> ou compre <b>${v.acumulado}</b>`;
  else if (jogando && v.acumulado > 0) status = `<b>${esc(v.jogadores[v.vez].nome)}</b> responde ou compra ${v.acumulado}`;
  else if (minhaVez) status = v.podePassar ? "Jogue a carta que comprou ou <b>passe</b>" : v.jogaveis.length ? "<b>Sua vez!</b>" : "<b>Sua vez:</b> nada serve, compre no baralho";
  else if (jogando) status = `Vez de <b>${esc(v.jogadores[v.vez].nome)}</b>`;

  let acoes = "";
  if (v.podeUno) acoes += `<button class="botao ouro grito" data-a="uno">UNO!</button>`;
  if (v.alvo) acoes += `<button class="botao vermelho grito" data-a="pegar">Pegar ${esc(v.alvo)}!</button>`;
  if (v.podePassar) acoes += `<button class="botao" data-a="passar">Passar</button>`;

  const serve = new Set(v.jogaveis);
  const mao = ordenar(v.mao)
    .map((c) => cartaHtml(c, `${serve.has(c.id) ? "serve" : minhaVez ? "apagada" : ""} ${novas.has(c.id) ? "nova" : ""}`, `data-a="carta" data-id="${c.id}"`, "button"))
    .join("");

  let cortina = "";
  if (escolhendoCor >= 0) {
    cortina = `<div class="cortina"><h1>Escolha a cor</h1><div class="cores">${CORES.map((c) => `<button class="c-${c}" data-a="cor" data-c="${c}">${NOME_COR[c]}</button>`).join("")}</div><button class="botao" data-a="cancelar-cor">Cancelar</button></div>`;
  } else if (v.fase === "fim") {
    const linhas = [...v.jogadores].sort((a, b) => b.pontos - a.pontos)
      .map((j) => `<tr><td>${esc(j.nome)}${j.bot ? " 🤖" : ""}</td><td>${j.pontos} pts</td><td>🏆 ${j.vitorias}</td><td>${j.qtd} 🂠</td></tr>`).join("");
    cortina = `<div class="cortina ${v.euVenci ? "" : "perdeu"}">
      <h1>${v.euVenci ? "Você venceu! 🎉" : `${esc(v.vencedor)} venceu`}</h1>
      <div class="sub">+${v.pontosDaRodada} pontos nesta rodada</div>
      <table class="placar">${linhas}</table>
      ${mesa ? `<button class="botao destaque" data-a="proxima">Próxima rodada</button><button class="botao" data-a="voltarsala">Voltar à sala</button>` : `<div class="sub">Aguardando o anfitrião...</div>`}
      <button class="botao" data-a="menu">Sair</button>
    </div>`;
  }

  const rolagem = app.querySelector(".mao");
  const [sx, sy] = [rolagem?.scrollLeft ?? 0, rolagem?.scrollTop ?? 0];
  app.innerHTML = `
  <div id="jogo">
    <div class="topo">
      <button data-a="sair">Sair</button>
      ${palavraSala ? `<button class="sala-bt" data-a="copiar" title="Copiar o link para chamar mais gente">Sala <b>${esc(palavraSala)}</b> 🔗</button>` : ""}
      <div class="rodada">R${v.rodada} · ${eu.pontos} pts</div>
    </div>
    <div class="mesa">
      <div class="adversarios">${outros}</div>
      <div class="centro">
        <button class="pilha" data-a="comprar" ${v.podeComprar ? "" : "disabled"}>${VERSO}<span>Comprar${v.acumulado > 0 ? ` ${v.acumulado}` : ""}</span></button>
        <div class="descarte"><div class="anel" style="--cor: var(--${v.corAtual})">${cartaHtml(v.topo)}</div><span>${NOME_COR[v.corAtual]}</span></div>
        <div class="sentido" title="Sentido do jogo">${v.direcao === 1 ? "↻" : "↺"}</div>
      </div>
    </div>
    <div class="base">
      <div class="status">${status}</div>
      <div class="acoes">${acoes}</div>
      <div class="mao">${mao}</div>
    </div>
    ${cortina}
  </div>`;
  const nova = app.querySelector(".mao");
  if (nova) { nova.scrollLeft = sx; nova.scrollTop = sy; }
}

// ---------------- cliques ----------------

app.addEventListener("click", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-a]");
  if (!el || (el as HTMLButtonElement).disabled) return;
  switch (el.dataset.a) {
    case "bots": jogarContraBots(Number(el.dataset.n)); break;
    case "criar": criarSala(); break;
    case "entrar": entrarNaSala(); break;
    case "menu": sairParaMenu(); break;
    case "sair": if (confirm(mesa && palavraSala ? "Você é o anfitrião: sair encerra a partida para todos. Sair?" : "Sair da partida?")) sairParaMenu(); break;
    case "mais": agir({ t: "bots", n: (ultimaSala?.bots ?? 0) + 1 }); break;
    case "menos": agir({ t: "bots", n: (ultimaSala?.bots ?? 0) - 1 }); break;
    case "comecar": agir({ t: "iniciar" }); break;
    case "voltarsala": agir({ t: "sala" }); break;
    case "proxima": agir({ t: "proxima" }); break;
    case "copiar":
      void navigator.clipboard?.writeText(linkDaSala()).then(() => anunciar("Link da sala copiado", false));
      break;
    case "comprar": agir({ t: "comprar" }); break;
    case "passar": agir({ t: "passar" }); break;
    case "uno": agir({ t: "uno" }); break;
    case "pegar": agir({ t: "pegar" }); break;
    case "carta": {
      const v = vista;
      if (!v) break;
      const c = v.mao.find((x) => x.id === Number(el.dataset.id));
      if (!c) break;
      if (!v.jogaveis.includes(c.id)) {
        if (v.vez === v.eu) anunciar(v.acumulado > 0 ? `Agora só ${v.topo.v === "+2" ? "+2 ou +4" : "+4"} (ou compre ${v.acumulado})` : "Essa carta não serve agora", false);
        break;
      }
      if (c.cor === null) { escolhendoCor = c.id; desenhar(); }
      else agir({ t: "jogar", id: c.id });
      break;
    }
    case "cor": {
      const id = escolhendoCor;
      escolhendoCor = -1;
      agir({ t: "jogar", id, cor: el.dataset.c });
      desenhar();
      break;
    }
    case "cancelar-cor": escolhendoCor = -1; desenhar(); break;
  }
});

app.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.target as HTMLElement).id === "palavra") entrarNaSala();
});

// ---------------- versão: celular guarda a página antiga ----------------

function irParaVersao(v: string): void {
  const u = new URL(location.href);
  u.searchParams.set("v", v);
  location.replace(u.toString());
}

async function verificarVersao(): Promise<void> {
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}versao.json?t=${Date.now()}`, { cache: "no-store" });
    const v = String((await r.json()).v || "");
    if (!v || v === __VERSAO__) return;
    if (tela === "menu") { irParaVersao(v); return; }
    if (document.querySelector(".nova-versao")) return;
    const b = document.createElement("button");
    b.className = "nova-versao";
    b.textContent = "Nova versão disponível — tocar para atualizar";
    b.onclick = () => irParaVersao(v);
    document.body.appendChild(b);
  } catch { /* sem rede ou sem versao.json (desenvolvimento) */ }
}
void verificarVersao();
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  void verificarVersao();
  if (tela === "jogo") void pedirTrava();
});
setInterval(() => void verificarVersao(), 5 * 60 * 1000);

desenhar();
