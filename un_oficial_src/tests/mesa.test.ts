import assert from "node:assert/strict";
import { Mesa, VEZ_SEM_DONO_MS, VOLTA_MS, type Msg } from "../src/mesa.ts";
import type { Vista } from "../src/regras.ts";

function semente(s: number): () => number {
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function conferir(mesa: Mesa): void {
  const p = mesa.p;
  if (!p) return;
  const ids = [...p.jogadores.flatMap((j) => j.mao), ...p.monte, ...p.lixo].map((c) => c.id);
  assert.equal(ids.length, 108, "carta perdida ou duplicada");
  assert.equal(new Set(ids).size, 108);
  assert.ok(p.vez >= 0 && p.vez < p.jogadores.length, "vez fora da mesa");
  assert.ok(p.jogadores.length >= 2 && p.jogadores.length <= 6);
}

// rodadas só de bots, com gente entrando e saindo no meio o tempo todo
{
  let rodadas = 0, entradas = 0, saidas = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const rnd = semente(seed);
    const mesa = new Mesa(() => {}, "host", semente(seed * 7 + 1));
    mesa.entrar("host", "Anfitrião", 0);
    mesa.definirBots(1 + (seed % 5));
    assert.ok(mesa.iniciar(0));
    let agora = 0, passos = 0, visitante = 0;
    const dentro: string[] = [];
    while (mesa.fase === "jogo" && mesa.p!.fase === "jogando") {
      agora += 3000;
      mesa.tick(agora);
      // as pessoas conectadas (anfitrião e visitantes) também jogam na própria vez
      if (mesa.p?.fase === "jogando") {
        const quem = mesa.p.jogadores[mesa.p.vez];
        const pessoa = mesa.humanos.find((h) => h.uid === quem.chave && h.conectado);
        if (pessoa) {
          const antes = mesa.p.avisoId;
          for (const x of [...quem.mao]) { mesa.receber(quem.chave, { t: "jogar", id: x.id, cor: "R" }, agora); if (!mesa.p || mesa.p.avisoId !== antes) break; }
          if (mesa.p && mesa.p.avisoId === antes) {
            mesa.receber(quem.chave, { t: "comprar" }, agora);
            if (mesa.p?.jogadores[mesa.p.vez]?.chave === quem.chave) mesa.receber(quem.chave, { t: "passar" }, agora);
          }
        }
      }
      const sorte = rnd();
      if (sorte < 0.04) { const uid = "v" + visitante++; if (mesa.entrar(uid, uid, agora)) { dentro.push(uid); entradas++; } }
      else if (sorte < 0.06 && dentro.length) { mesa.remover(dentro.splice(Math.floor(rnd() * dentro.length), 1)[0], agora); saidas++; }
      else if (sorte < 0.065 && dentro.length) mesa.caiu(dentro[Math.floor(rnd() * dentro.length)], agora);
      conferir(mesa);
      assert.ok(++passos < 6000, `rodada não termina (seed ${seed})`);
    }
    if (mesa.p) { assert.ok(mesa.p.vencedor); rodadas++; }
  }
  console.log(`ok - ${rodadas} rodadas terminam com gente entrando (${entradas}) e saindo (${saidas}) no meio`);
}

// entrar no meio: recebe a vista do jogo na hora; mesa cheia de bots cede um lugar
{
  const rec = new Map<string, Msg>();
  const mesa = new Mesa((u, m) => rec.set(u, m), "a", semente(3));
  mesa.entrar("a", "Ana", 0);
  mesa.definirBots(2);
  mesa.iniciar(0);
  assert.ok(mesa.entrar("b", "Beto", 5000));
  const vb = rec.get("b") as unknown as Vista;
  assert.equal(vb.t, "estado");
  assert.equal(vb.mao.length, 7);
  assert.equal(vb.jogadores.length, 4);
  for (const u of ["c", "d"]) mesa.entrar(u, u, 6000);
  assert.equal(mesa.p!.jogadores.length, 6);
  const botsAntes = mesa.p!.jogadores.filter((j) => j.chave.startsWith("bot:"));
  assert.equal(botsAntes.length, 2);
  const maoDoBot = botsAntes[0].mao.map((c) => c.id).join();
  assert.ok(mesa.entrar("e", "Edu", 7000)); // assume um bot
  assert.equal(mesa.p!.jogadores.length, 6);
  assert.equal(mesa.p!.jogadores.find((j) => j.chave === "e")!.mao.map((c) => c.id).join(), maoDoBot);
  assert.ok(mesa.entrar("f", "Fê", 7000)); // assume o último bot
  assert.equal(mesa.entrar("g", "Gil", 7000), false); // 6 pessoas: não cabe
  assert.equal(rec.get("g")!.t, "cheia");
  console.log("ok - entra no meio, substitui bots quando a mesa enche e recusa a sétima pessoa");
}

// cair e voltar mantém a mão; passado o tempo, o lugar é liberado; a vez de quem caiu não trava
{
  const mesa = new Mesa(() => {}, "a", semente(8));
  mesa.entrar("a", "Ana", 0);
  mesa.entrar("b", "Beto", 0);
  mesa.entrar("c", "Caio", 0);
  mesa.iniciar(0);
  const p = mesa.p!;
  p.vez = 1; // vez do Beto
  const mao = p.jogadores[1].mao.map((c) => c.id).join();
  mesa.caiu("b", 10000);
  assert.equal(mesa.tick(10000 + VEZ_SEM_DONO_MS - 500), false); // ainda espera
  assert.ok(mesa.entrar("b", "Beto", 12000));
  assert.equal(p.jogadores[1].mao.map((c) => c.id).join(), mao);
  mesa.caiu("b", 20000);
  assert.ok(mesa.tick(20000 + VEZ_SEM_DONO_MS + 100)); // joga a vez sozinho
  assert.notEqual(p.jogadores[p.vez].chave, "b");
  assert.equal(p.jogadores.length, 3);
  mesa.tick(20000 + VOLTA_MS + 100);
  assert.equal(p.jogadores.length, 2); // liberou o lugar
  mesa.receber("c", { t: "sair" }, 90000); // sobrou 1: volta para a sala
  assert.equal(mesa.fase, "sala");
  console.log("ok - queda guarda o lugar, não trava a vez, libera depois; com 1 só volta à sala");
}

// só o anfitrião comanda a sala; sala exige 2 jogadores; limite de bots
{
  const mesa = new Mesa(() => {}, "a", semente(9));
  mesa.entrar("a", "Ana", 0);
  assert.equal(mesa.iniciar(0), false);
  mesa.receber("x", { t: "bots", n: 3 }, 0);
  assert.equal(mesa.bots, 0);
  mesa.receber("a", { t: "bots", n: 99 }, 0);
  assert.equal(mesa.bots, 5);
  mesa.entrar("b", "Beto", 0);
  assert.equal(mesa.bots, 4); // abriu espaço para a pessoa
  mesa.receber("b", { t: "iniciar" }, 0);
  assert.equal(mesa.fase, "sala");
  mesa.receber("a", { t: "iniciar" }, 0);
  assert.equal(mesa.fase, "jogo");
  mesa.receber("b", { t: "sala" }, 0);
  mesa.receber("b", { t: "proxima" }, 0);
  assert.equal(mesa.p!.rodada, 1);
  console.log("ok - comandos da sala só do anfitrião");
}
