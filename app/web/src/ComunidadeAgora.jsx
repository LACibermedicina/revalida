// Comunidade agora (caixa do Início na mesa): quem está online, o ranking geral da plataforma e a sua posição.
// Em cada pessoa: conversar (chat dentro da própria caixa) e videochamada (cria uma sala só para os dois e chama a pessoa).
// Índice do ranking = média (%) × log₂(1 + estações): treinar mais multiplica a média, com retorno decrescente.
import React, { useCallback, useEffect, useRef, useState } from 'react';

const num = (n, casas = 1) => (n == null ? '–' : Number(n).toLocaleString('pt-BR', { maximumFractionDigits: casas }));
const inicial = (nome) => String(nome || '?').trim().charAt(0).toUpperCase();
const MEDALHA = { 1: '🥇', 2: '🥈', 3: '🥉' };

function Conversa({ com, api, token, aoVoltar, aoVideo }) {
  const [itens, setItens] = useState([]);
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  const fim = useRef(null);
  const ler = useCallback(() => api(`/api/mensagens/${com.id}`, { token }).then((r) => { setItens(r.itens); setErro(''); }).catch((e) => setErro(e.message)), [api, token, com.id]);
  useEffect(() => { ler(); const t = setInterval(ler, 5000); return () => clearInterval(t); }, [ler]);
  useEffect(() => { fim.current?.scrollIntoView({ block: 'end' }); }, [itens.length]);
  const enviar = async (e) => {
    e.preventDefault(); const t = texto.trim(); if (!t) return;
    try { const m = await api(`/api/mensagens/${com.id}`, { metodo: 'POST', token, corpo: { texto: t } }); setItens((l) => [...l, m]); setTexto(''); setErro(''); } catch (x) { setErro(x.message); }
  };
  return (
    <div className="ca-conversa" data-testid="ca-conversa">
      <div className="ca-conv-topo">
        <button type="button" className="ca-voltar" onClick={aoVoltar} aria-label="Voltar à lista">‹</button>
        <span className="ca-av" aria-hidden="true">{inicial(com.nome)}</span><b>{com.nome}</b>
        <button type="button" className="ca-acao" onClick={() => aoVideo(com)} title={`Videochamada com ${com.nome}`} aria-label={`Videochamada com ${com.nome}`}>📹</button>
      </div>
      <ul className="ca-msgs" aria-live="polite">
        {itens.length === 0 && <li className="ca-vazio">Diga oi para {com.nome.split(' ')[0]} 👋</li>}
        {itens.map((m) => <li key={m.id} className={m.minha ? 'minha' : ''}>{m.texto}</li>)}
        <li ref={fim} aria-hidden="true" className="ca-fim" />
      </ul>
      {erro && <p className="ca-erro" role="alert">{erro}</p>}
      <form className="ca-enviar" onSubmit={enviar}>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva uma mensagem…" aria-label={`Mensagem para ${com.nome}`} maxLength={1000} />
        <button type="submit" className="btn mini menta" disabled={!texto.trim()}>Enviar</button>
      </form>
    </div>
  );
}

export default function ComunidadeAgora({ api, token, aoAbrirSala }) {
  const [d, setD] = useState(null);
  const [aba, setAba] = useState('online');
  const [com, setCom] = useState(null);
  const [info, setInfo] = useState(false);
  const [aviso, setAviso] = useState('');
  const carregar = useCallback(() => api('/api/comunidade/painel', { token }).then(setD).catch(() => {}), [api, token]);
  useEffect(() => { carregar(); const t = setInterval(carregar, 30000); return () => clearInterval(t); }, [carregar]);

  const video = async (p) => {
    setAviso('');
    try {
      const r = await api('/api/comunidade/videochamada', { metodo: 'POST', token, corpo: { usuario_id: p.id } });
      setAviso(`Chamando ${p.nome.split(' ')[0]}… a sala abriu para você.`);
      aoAbrirSala?.(r.sala_id);
    } catch (e) { setAviso(e.message); }
  };

  if (com) return <Conversa com={com} api={api} token={token} aoVoltar={() => { setCom(null); carregar(); }} aoVideo={video} />;

  const eu = d?.eu; const lista = aba === 'online' ? d?.online ?? [] : d?.ranking ?? [];
  return (
    <section className="ca" aria-label="Comunidade agora" data-testid="comunidade-agora">
      <div className="ca-eu">
        <span className="ca-pos" title="Sua posição no ranking geral">{eu?.posicao ? <>#{eu.posicao}<small>de {d.total}</small></> : '–'}</span>
        <div className="ca-eu-num">
          <span><b>{num(eu?.indice)}</b><small>índice</small></span>
          <span><b>{num(eu?.pontos)}</b><small>pontos</small></span>
          <span><b>{eu?.estacoes ?? 0}</b><small>estações</small></span>
          <span><b>{eu?.estacoes ? `${num(eu.media, 0)}%` : '–'}</b><small>média</small></span>
        </div>
        <button type="button" className="ca-info" aria-expanded={info} onClick={() => setInfo((v) => !v)} title="Como o ranking é calculado">ⓘ</button>
      </div>
      {info && <p className="ca-formula">O <b>índice</b> é a sua média de aproveitamento (%) multiplicada por log₂(1 + estações feitas): 1 estação vale ×1, 3 valem ×2, 7 valem ×3. Assim, treinar mais pesa, mas a qualidade continua contando. <b>Pontos</b> são a soma das notas.</p>}
      {!eu?.posicao && d && <p className="ca-dica">Faça sua primeira estação para entrar no ranking.</p>}

      <div className="ca-abas" role="tablist">
        <button type="button" role="tab" aria-selected={aba === 'online'} onClick={() => setAba('online')}><i className="ca-ponto" />Online <b>{d?.online?.length ?? 0}</b></button>
        <button type="button" role="tab" aria-selected={aba === 'ranking'} onClick={() => setAba('ranking')}>🏆 Ranking</button>
      </div>
      <ul className="ca-lista">
        {d && lista.length === 0 && <li className="ca-vazio">{aba === 'online' ? 'Ninguém mais online agora.' : 'O ranking começa com a primeira estação finalizada.'}</li>}
        {lista.map((p) => (
          <li key={p.id} className={p.eu ? 'ca-eu-linha' : ''}>
            <span className="ca-rank">{p.posicao ? (MEDALHA[p.posicao] ?? `#${p.posicao}`) : '·'}</span>
            <span className="ca-av" aria-hidden="true">{inicial(p.nome)}{(aba === 'online' || p.online) && <i className="ca-ponto" />}</span>
            <span className="ca-nome"><b>{p.eu ? 'Você' : p.nome}</b><small>{p.estacoes ? `${p.estacoes} estaç${p.estacoes === 1 ? 'ão' : 'ões'} · ${num(p.media, 0)}% · ${num(p.pontos)} pts` : 'sem estações ainda'}</small></span>
            <span className="ca-ind" title="Índice">{p.estacoes ? num(p.indice) : ''}</span>
            {!p.eu && (
              <span className="ca-acoes">
                <button type="button" className="ca-acao" onClick={() => setCom(p)} title={`Conversar com ${p.nome}`} aria-label={`Conversar com ${p.nome}`}>💬</button>
                {(aba === 'online' || p.online) && <button type="button" className="ca-acao" onClick={() => video(p)} title={`Videochamada com ${p.nome}`} aria-label={`Videochamada com ${p.nome}`}>📹</button>}
              </span>
            )}
          </li>
        ))}
      </ul>
      {aviso && <p className="ca-erro" role="status">{aviso}</p>}
    </section>
  );
}
