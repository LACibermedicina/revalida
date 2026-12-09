// Praticar com IA sozinho: a IA sorteia o tema onde você mais precisa treinar; você escolhe só dificuldade e tempo.
// Sem escolha: dificuldade média, tempo da estação e 15 itens de checklist.
import React, { useCallback, useEffect, useState } from 'react';
import PraticaIA from './PraticaIA.jsx';
import Mascote from './Mascote.jsx';
import HistoricoEstacoes from './Historico.jsx';
import './solo.css';
import Seletor from './Seletor.jsx';
import BotaoIcone, { FilaBotoes } from './BotaoIcone.jsx';

const NIVEIS = [['facil', 'Fácil', '🌱'], ['medio', 'Médio', '⚡'], ['dificil', 'Difícil', '🔥']];
const TEMPOS = [[null, 'Padrão (10 min)'], [8, '8 min'], [10, '10 min'], [15, '15 min'], [20, '20 min']];
const AREAS = { clinica_medica: 'Clínica médica', cirurgia: 'Cirurgia', ginecologia_obstetricia: 'Ginecologia e obstetrícia', pediatria: 'Pediatria', mfc: 'Medicina de família' };

export default function TelaSolo({ token, api, aoPraticarEstacao, estacaoInicial = null, aoConsumir }) {
  const [exec, setExec] = useState(null);   // estação em andamento com o paciente IA
  const [info, setInfo] = useState(null);
  const [dif, setDif] = useState('medio');
  const [tempo, setTempo] = useState(null);
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState('');
  const [pronta, setPronta] = useState(null);
  const [hist, setHist] = useState([]);
  const [girando, setGirando] = useState(false);
  const [modo, setModo] = useState(null);   // qual botão está trabalhando: gerar | banco | pronta

  const sortear = useCallback(async () => {
    setGirando(true); setErro('');
    try { setInfo(await api('/api/solo/sugestao', { token })); } catch (e) { setErro(e.message); }
    setTimeout(() => setGirando(false), 500);
  }, [api, token]);
  const carregarHist = useCallback(() => api('/api/solo/historico', { token }).then((r) => setHist(r.itens)).catch(() => setHist([])), [api, token]);
  useEffect(() => { sortear(); carregarHist(); }, [sortear, carregarHist]);

  const iniciar = async () => {
    setModo('gerar'); setGerando(true); setErro(''); setPronta(null);
    try {
      const s = info?.sugestao;
      const corpo = { dificuldade: dif, ...(tempo ? { tempo } : {}), ...(s ? { tema: s.tema, area: s.area } : {}) };
      setPronta(await api('/api/solo/iniciar', { metodo: 'POST', token, corpo }));
      carregarHist();
    } catch (e) { setErro(e.message); }
    setGerando(false);
  };

  const comPaciente = async (corpo, qual = 'banco') => {
    setErro(''); setModo(qual); setGerando(true);
    try { const r = await api('/api/solo/praticar', { metodo: 'POST', token, corpo }); setExec(r.execucao_id); } catch (e) {
      // estação que veio de outra tela (bloco de 5, sugestão…) e não existe mais ou é de outra conta: explica e segue
      setErro(e.codigo === 'ESTACAO_INEXISTENTE' ? 'Essa estação não está mais disponível para você. Gere uma nova ou sorteie uma do banco.' : e.message);
    }
    setGerando(false);
  };
  useEffect(() => { if (estacaoInicial) { aoConsumir?.(); comPaciente({ estacao_id: estacaoInicial }, 'pronta'); } }, [estacaoInicial]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = info?.sugestao;
  if (exec) return <PraticaIA execId={exec} token={token} api={api} aoSair={() => { setExec(null); carregarHist(); }} aoNova={() => { setExec(null); setPronta(null); carregarHist(); }} />;
  return (
    <div className="solo" data-testid="tela-solo">
      <h2>Praticar com IA sozinho</h2>
      <p className="sub">A IA escolhe o tema entre os que você mais precisa treinar. Você só decide a dificuldade e o tempo.</p>

      <section className={`solo-sorteio${girando ? ' girando' : ''}`} aria-live="polite">
        <span className="solo-dado" aria-hidden="true">🎲</span>
        {s ? (<div><p className="solo-area">{s.area_nome}</p><h3 data-testid="solo-tema">{s.tema}</h3><p className="sub">{s.motivo}</p></div>)
          : (<div><h3>Tema surpresa</h3><p className="sub">Ainda sem histórico: a IA escolhe um tema para começar.</p></div>)}
        <BotaoIcone icone="dado" rotulo="Sortear outro tema" dica="A IA escolhe outro tema entre os que você mais precisa treinar" onClick={sortear} disabled={gerando || girando} ocupado={girando} data-testid="solo-sortear" />
      </section>

      <fieldset className="solo-niveis">
        <legend>Dificuldade</legend>
        {NIVEIS.map(([v, r, ic]) => (
          <button key={v} type="button" className={`solo-nivel${dif === v ? ' on' : ''}`} aria-pressed={dif === v} onClick={() => setDif(v)} data-testid={`solo-dif-${v}`}><span aria-hidden="true">{ic}</span>{r}</button>))}
      </fieldset>
      <label className="campo"><span>Tempo</span>
        <Seletor value={tempo ?? ''} onChange={(e) => setTempo(e.target.value ? Number(e.target.value) : null)} data-testid="solo-tempo">
          {TEMPOS.map(([v, r]) => <option key={r} value={v ?? ''}>{r}</option>)}</Seletor></label>
      <p className="sub">Checklist: {info?.padroes?.itens ?? 15} itens.</p>

      {erro && <p className="erro" role="alert">{erro}</p>}
      {info && info.ia === false && <p className="erro" role="alert">A IA não está configurada neste servidor. Peça ao administrador para configurá-la.</p>}
      <FilaBotoes>
        <BotaoIcone icone="varinha" destaque rotulo="Gerar e praticar" textoOcupado="A IA está montando a estação…" dica="A IA cria uma estação nova com este tema, na dificuldade e no tempo escolhidos"
          onClick={iniciar} disabled={gerando || (info && info.ia === false)} ocupado={gerando && modo === 'gerar'} data-testid="solo-iniciar" />
        <BotaoIcone icone="banco" rotulo="Estação aleatória do banco" textoOcupado="Preparando o paciente IA…" dica="Sorteia uma estação já pronta do banco e o Epi faz o paciente"
          onClick={() => comPaciente({}, 'banco')} disabled={gerando} ocupado={gerando && modo === 'banco'} data-testid="solo-banco" />
      </FilaBotoes>

      {pronta && (
        <section className="solo-pronta" data-testid="solo-pronta">
          <h3>Sua estação está pronta</h3>
          <p className="sub">O nome fica em segredo até você terminar, como na prova.</p>
          <p className="sub">{AREAS[pronta.area]} · {pronta.tempo_min} min · {pronta.itens} itens de checklist</p>
          {pronta.avisos?.map((a) => <p key={a} className="sub">⚠ {a}</p>)}
          <FilaBotoes className="esq">
            <BotaoIcone icone="solo" destaque rotulo="Praticar agora com o paciente IA" textoOcupado="Preparando o paciente IA…" dica="O Epi faz o paciente e corrige no final"
              onClick={() => comPaciente({ estacao_id: pronta.estacao_id }, 'pronta')} disabled={gerando} ocupado={gerando && modo === 'pronta'} data-testid="solo-praticar" />
            <BotaoIcone icone="sala" rotulo="Praticar com outra pessoa" dica="Abre uma sala com vídeo com esta estação na fila" onClick={() => aoPraticarEstacao?.(pronta.estacao_id)} data-testid="solo-sala" />
          </FilaBotoes>
        </section>)}

      {hist.length > 0 && (
        <section><h3>Últimas práticas solo</h3>
          <ul className="solo-hist">{hist.map((h) => (
            <li key={h.id}><b>{h.tema}</b> <span className="sub">{AREAS[h.area]} · {h.dificuldade} · {h.tempo_min} min · {new Date(h.criado_em).toLocaleDateString('pt-BR')}</span>
              <BotaoIcone tamanho="p" icone="repetir" rotulo="Praticar de novo" dica="Abre uma sala com esta estação" lado="baixo" onClick={() => aoPraticarEstacao?.(h.estacao_id)} /></li>))}</ul></section>)}
      <HistoricoEstacoes token={token} api={api} />
    </div>
  );
}
