// Ranking geral e online da comunidade; videochamada 1×1. Postgres real.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { criarApp, criarBanco, criarQ } from './ajuda.mjs';
import { registrarRanking, multiplicador, indice } from '../src/ranking.js';

const bd = criarBanco('rv_ranking'); const q = criarQ(bd.nome); const { app, chamar } = criarApp();
before(() => registrarRanking(app, { q, autenticar: (req, _r, p) => { req.usuario = { id: req.headers.authorization.split(' ')[1], nome: 'Eu' }; p(); } }));
after(() => bd.derrubar());
const uid = async (n, online = true) => (await q(`insert into usuarios (nome,email,senha_hash,visto_em) values ($1,$2,'x',${online ? 'now()' : "now() - interval '1 hour'"}) returning id`, [n, `${n}${Math.random()}@x.com`])).rows[0].id;

test('multiplicador cresce com retorno decrescente', () => {
  assert.equal(multiplicador(0), 0); assert.equal(multiplicador(1), 1); assert.equal(multiplicador(3), 2); assert.equal(multiplicador(7), 3);
  assert.equal(indice(80, 3), 160); assert.equal(indice(null, 5), 0);
});

test('painel: online, ranking por índice, minha posição, bloqueio esconde', async () => {
  const ana = await uid('Ana'), beto = await uid('Beto'), caio = await uid('Caio', false), dani = await uid('Dani');
  const est = (await q(`insert into estacoes (titulo, area, status) values ('E','cirurgia','aprovada') returning id`)).rows[0].id;
  await q(`insert into pep_itens (estacao_id, secao, descricao, pontos_total, ordem) values ($1,'A','x',10,1)`, [est]);
  const sala = (await q(`insert into salas (dono_id, admin_id) values ($1,$1) returning id`, [dani])).rows[0].id;
  let pos = 1;
  const fazer = async (quem, notas) => {
    const ciclo = (await q(`insert into ciclos (sala_id, admin_id, candidato_id, estado) values ($1,$2,$3,'encerrado') returning id`, [sala, dani, quem])).rows[0].id;
    for (const n of notas) {
      const it = (await q(`insert into ciclo_itens (ciclo_id, estacao_id, posicao) values ($1,$2,$3) returning id`, [ciclo, est, pos++])).rows[0].id;
      await q(`insert into execucoes (sala_id, ciclo_id, item_id, estado, avaliador_id, candidato_id, finalizada_em, nota) values ($1,$2,$3,'finalizada',$4,$5,now(),$6)`, [sala, ciclo, it, dani, quem, n]);
    }
  };
  await fazer(ana, [10]);          // 100% em 1 estação → índice 100
  await fazer(beto, [8, 8, 8]);    // 80% em 3 → índice 160
  await fazer(caio, [5, 5, 5, 5, 5, 5, 5]); // 50% em 7 → índice 150
  const r = (await chamar('GET', '/api/comunidade/painel', { token: ana })).corpo;
  assert.deepEqual(r.ranking.map((x) => [x.nome, x.posicao, x.indice]), [['Beto', 1, 160], ['Caio', 2, 150], ['Ana', 3, 100]]);
  assert.equal(r.eu.posicao, 3); assert.equal(r.eu.pontos, 10); assert.equal(r.eu.media, 100); assert.equal(r.total, 3);
  assert.deepEqual(r.online.map((x) => x.nome), ['Beto', 'Dani'], 'online sem mim, sem quem saiu; quem não fez estação vai ao fim');
  assert.equal(r.online[0].posicao, 1); assert.equal(r.online[1].posicao, null);
  await q('insert into bloqueios (bloqueador_id, bloqueado_id) values ($1,$2)', [beto, ana]);
  const r2 = (await chamar('GET', '/api/comunidade/painel', { token: ana })).corpo;
  assert.ok(!r2.ranking.some((x) => x.nome === 'Beto') && !r2.online.some((x) => x.nome === 'Beto'));
  assert.equal(r2.eu.posicao, 3, 'a posição não muda com o bloqueio');
});

test('videochamada: só com quem está online, cria sala e convite', async () => {
  const a = await uid('Eva'), b = await uid('Fabio'), c = await uid('Gil', false);
  assert.equal((await chamar('POST', '/api/comunidade/videochamada', { token: a, corpo: { usuario_id: a } })).status, 400);
  assert.equal((await chamar('POST', '/api/comunidade/videochamada', { token: a, corpo: { usuario_id: c } })).status, 409);
  const r = await chamar('POST', '/api/comunidade/videochamada', { token: a, corpo: { usuario_id: b } });
  assert.equal(r.status, 201);
  const conv = (await q(`select c.estado, s.nome from convites_sala c join salas s on s.id = c.sala_id where c.sala_id = $1 and c.convidado_id = $2`, [r.corpo.sala_id, b])).rows[0];
  assert.equal(conv.estado, 'pendente'); assert.match(conv.nome, /^Videochamada:/);
  assert.equal((await q(`select count(*)::int n from notificacoes where usuario_id = $1 and tipo = 'videochamada'`, [b])).rows[0].n, 1);
});
