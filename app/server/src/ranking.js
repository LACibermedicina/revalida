// Comunidade na mesa: quem está online agora e o ranking geral da plataforma, mais o atalho de videochamada 1×1.
//  • pontos  = soma das notas das estações finalizadas como candidato (sala, randômico, trilha, prática com IA);
//  • média   = média do aproveitamento (nota ÷ máximo do PEP, em %), por estação;
//  • índice  = média × log2(1 + estações): a quantidade de estações multiplica a média, com retorno decrescente
//              (1 estação = ×1, 3 = ×2, 7 = ×3, 15 = ×4…), para quem faz uma estação boa não passar quem treina muito e bem;
//  • posição = ordem pelo índice (desempate: mais estações, mais pontos). Só entra quem tem ao menos 1 estação.
// Nada de e-mail: só nome. Pessoas com bloqueio entre si não se veem nas listas (a posição continua a mesma).
import { idValido, rota, Limitador } from './seguranca.js';

export const multiplicador = (n) => Math.log2(1 + Math.max(0, Number(n) || 0));
export const indice = (media, n) => Math.round((Number(media) || 0) * multiplicador(n) * 10) / 10;

const SQL_RANK = `
  with x as (
    select e.candidato_id uid, e.nota::float8 nota,
           (select coalesce(sum(p.pontos_total), 0) from pep_itens p where p.estacao_id = i.estacao_id)::float8 maximo
      from execucoes e join ciclo_itens i on i.id = e.item_id
     where e.estado = 'finalizada' and e.nota is not null),
  r as (
    select uid, count(*)::int estacoes, round(sum(nota)::numeric, 1)::float8 pontos,
           round(coalesce(avg(case when maximo > 0 then least(100, greatest(0, nota / maximo * 100)) end), 0)::numeric, 1)::float8 media
      from x group by uid),
  k as (
    select u.id, u.nome, (u.visto_em > now() - interval '90 seconds') online, r.estacoes, r.pontos, r.media,
           round((r.media * ln(1 + r.estacoes) / ln(2))::numeric, 1)::float8 indice
      from r join usuarios u on u.id = r.uid
     where u.ativo and (u.suspenso_ate is null or u.suspenso_ate <= now())),
  p as (select k.*, rank() over (order by indice desc, estacoes desc, pontos desc)::int posicao, count(*) over ()::int total from k)`;

export function registrarRanking(app, { q, autenticar }) {
  const U = (req) => req.usuario.id;
  const livre = (a, b) => `not exists (select 1 from bloqueios b where (b.bloqueador_id = ${a} and b.bloqueado_id = ${b}) or (b.bloqueador_id = ${b} and b.bloqueado_id = ${a}))`;
  const limiteChamada = new Limitador({ max: 10, janelaMs: 10 * 60e3 });

  app.get('/api/comunidade/painel', autenticar, rota(async (req, res) => {
    const eu = U(req);
    const [online, top, minha] = await Promise.all([
      q(`${SQL_RANK}
         select u.id, u.nome, coalesce(p.estacoes, 0) estacoes, coalesce(p.pontos, 0) pontos, coalesce(p.media, 0) media,
                coalesce(p.indice, 0) indice, p.posicao
           from usuarios u left join p on p.id = u.id
          where u.ativo and u.id <> $1 and u.visto_em > now() - interval '90 seconds'
            and (u.suspenso_ate is null or u.suspenso_ate <= now()) and ${livre('$1::uuid', 'u.id')}
          order by p.posicao nulls last, u.nome limit 60`, [eu]),
      q(`${SQL_RANK}
         select p.id, p.nome, p.online, p.estacoes, p.pontos, p.media, p.indice, p.posicao, (p.id = $1) eu
           from p where p.id = $1 or ${livre('$1::uuid', 'p.id')} order by p.posicao, p.nome limit 20`, [eu]),
      q(`${SQL_RANK} select estacoes, pontos, media, indice, posicao, total from p where id = $1`, [eu]),
    ]);
    const total = (await q(`${SQL_RANK} select count(*)::int n from p`)).rows[0].n;
    res.json({ online: online.rows, ranking: top.rows, eu: minha.rows[0] ?? { estacoes: 0, pontos: 0, media: 0, indice: 0, posicao: null }, total,
      formula: 'índice = média (%) × log₂(1 + estações)' });
  }));

  // Videochamada 1×1: cria uma sala só para os dois (desfeita 6 h depois de vazia) e convida a pessoa, que precisa estar online.
  app.post('/api/comunidade/videochamada', autenticar, rota(async (req, res) => {
    const alvo = req.body?.usuario_id; const eu = U(req);
    if (!idValido(alvo) || alvo === eu) return res.status(400).json({ erro: 'Escolha uma pessoa online.' });
    if (limiteChamada.excedeu(eu)) return res.status(429).json({ erro: 'Muitas chamadas em pouco tempo. Aguarde alguns minutos.' });
    const ok = (await q(`select nome from usuarios where id = $1 and ativo and visto_em > now() - interval '90 seconds'
        and (suspenso_ate is null or suspenso_ate <= now()) and not rv_bloqueados($1, $2)`, [alvo, eu])).rows[0];
    if (!ok) return res.status(409).json({ erro: 'Essa pessoa não está online agora.', codigo: 'NAO_ONLINE' });
    limiteChamada.registrar(eu);
    const nome = `Videochamada: ${req.usuario.nome ?? 'colega'} e ${ok.nome}`.slice(0, 80);
    const sala = (await q('select rv_sala_criar($1,$2,$3) as id', [eu, nome, 6])).rows[0].id;
    await q('select rv_convite_criar($1,$2,$3)', [sala, eu, alvo]);
    await q('insert into notificacoes (usuario_id, tipo, dados) values ($1,$2,$3)', [alvo, 'videochamada', JSON.stringify({ sala_id: sala, de: req.usuario.nome ?? '' })]).catch(() => {});
    res.status(201).json({ sala_id: sala });
  }));
}
