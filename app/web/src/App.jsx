import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { criarSalaVideo } from './video.js';
import Instalador from './Instalador.jsx';
import TelaEstacoes from './Estacoes.jsx';
import TelaCiclos from './Salas.jsx';
import TelaEstudo from './Estudo.jsx';
import TelaPainel from './Painel.jsx';
import { Icone } from './Icones.jsx';
import { ConvitesRecebidos } from './SalaExtras.jsx';
import TelaAnalise from './Analise.jsx';
import TelaComunidade from './Comunidade.jsx';
import TelaDesempenho from './Desempenho.jsx';
import TelaSolo from './Solo.jsx';
import Logo, { Wordmark } from './Logo.jsx';
import Contagem, { recarregarProva } from './Contagem.jsx';
import VideoFlutuante from './VideoFlutuante.jsx';
import EpiAssistente from './EpiAssistente.jsx';
import { bloco } from './bloco.js';
import { chamada } from './chamada.js';
import Mesa from './Mesa.jsx';
import { GRUPOS, RESUMO, TELAS, useEstadoMesa, useJanelas, useAvisos } from './useMesa.js';
import CenaLogin from './CenaLogin.jsx';
import ZoomTela from './ZoomTela.jsx';
import TelaPodcast from './Podcast.jsx';
import EscolhaInicial from './Inicio.jsx';
import { AdminDenuncias } from './Seguranca.jsx';
import { gravarModo, podeTrocarVersao } from './dispositivo.js';
import Seletor from './Seletor.jsx';

/* Relógio de bolso: atalho discreto, sempre no canto, para a versão mini (/watch/). */
function RelogioDeBolso() {
  return (
    <button type="button" className="rel-bolso" aria-label="Abrir a versão relógio (mini)" title="Versão relógio (mini)"
      onClick={() => {
        try { const t = JSON.parse(window.localStorage.getItem('rp-auth'))?.token; if (t) window.localStorage.setItem('rv-watch', t); } catch { /* sem sessão */ }
        gravarModo(window.localStorage, 'relogio'); window.location.assign('/watch/');
      }}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M10 2.5h4M12 2.5v2.2" /><circle cx="12" cy="13.5" r="7.5" /><circle cx="12" cy="13.5" r="5.6" strokeWidth="0.8" />
        <path d="M12 9.8v3.9l2.6 1.6" /><path d="M18.2 6.2l1.3-1.3" />
      </svg>
    </button>
  );
}

/* ---------- utilidades ---------- */
/** Modo de simulação (?simulacao=1): mostra só o login/cena do mascote, sem servidor, sem sessão e sem enviar nada. */
const SIMULACAO = typeof window !== 'undefined' && (window.__SIMULACAO__ === true || new URLSearchParams(window.location.search).has('simulacao'));
const api = async (caminho, { metodo = 'GET', corpo, token } = {}) => {
  if (SIMULACAO) throw new Error('Modo de simulação: nada é enviado ao servidor.');
  const r = await fetch(caminho, {
    method: metodo,
    headers: {
      ...(corpo ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && token) window.dispatchEvent(new Event('rp-401')); // sessão encerrada no servidor (bloqueio, troca de senha…)
    // `detalhes` (lista do que falta/está inválido) e `codigo` seguem junto para as telas poderem mostrá-los
    throw Object.assign(new Error(dados.erro || 'Algo deu errado. Tente de novo.'), { detalhes: dados.detalhes, codigo: dados.codigo, status: r.status, dados });
  }
  return dados;
};
const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
const REGRAS_SENHA = (v) => ({ len: v.length >= 10, let: /[A-Za-z]/.test(v), num: /\d/.test(v) });
const senhaOk = (v) => { const r = REGRAS_SENHA(v); return r.len && r.let && r.num && v.length <= 128; };
const fmtN = (n) => String(Number(n).toFixed(n % 1 ? 1 : 0)).replace('.', ',');
const NOMES_AREA = { clinica_medica: 'Clínica', cirurgia: 'Cirurgia', ginecologia_obstetricia: 'GO', pediatria: 'Pediatria', mfc: 'MFC' };
const CORES_AREA = { clinica_medica: 'var(--mar)', pediatria: 'var(--menta)', cirurgia: 'var(--uva)', ginecologia_obstetricia: 'var(--sol)', mfc: 'var(--coral)' };

function Anel({ frac, cor, grande, children }) {
  const C = 314.16;
  return (
    <div className={`anel${grande ? ' grande' : ''}`}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle className="trilho" cx="60" cy="60" r="50" />
        <circle className="arco" cx="60" cy="60" r="50" stroke={cor} strokeDasharray={C}
          strokeDashoffset={C * (1 - Math.min(1, Math.max(0, frac)))}
          style={grande ? { transition: 'stroke-dashoffset .9s linear, stroke .4s' } : undefined} />
      </svg>
      <div className="num">{children}</div>
    </div>
  );
}

/* ---------- ENTRAR ---------- */
function TelaEntrar({ aoEntrar, aviso = '' }) {
  const [modo, setModo] = useState('entrar');
  const [msg, setMsg] = useState(aviso);
  const [erro, setErro] = useState('');
  const [etapa, setEtapa] = useState(1);
  const [token, setToken] = useState('');
  const [f, setF] = useState({ nome: '', email: '', senha: '' });
  const [ocupado, setOcupado] = useState(false);
  const regras = { len: f.senha.length >= 10, let: /[A-Za-z]/.test(f.senha), num: /\d/.test(f.senha) };
  const mud = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const entrar = async () => {
    setOcupado(true); setErro(''); setMsg('');
    try {
      const r = await api('/api/auth/entrar', { metodo: 'POST', corpo: { email: f.email, senha: f.senha } });
      aoEntrar(r);
    } catch (e) { setErro(e.message); } finally { setOcupado(false); }
  };
  const criar = async () => {
    setErro('');
    if (f.nome.trim().length < 2) return setErro('Informe seu nome.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) return setErro('Informe um e-mail válido.');
    if (!(regras.len && regras.let && regras.num)) return setErro('A senha ainda não cumpre as regras abaixo.');
    setOcupado(true);
    try {
      const r = await api('/api/auth/registrar', { metodo: 'POST', corpo: { nome: f.nome, email: f.email, senha: f.senha, token } });
      setModo('entrar'); setEtapa(1); setToken(''); setMsg(r.mensagem);
    } catch (e) { setErro(e.message); } finally { setOcupado(false); }
  };
  const recuperar = async () => {
    setErro(''); setMsg('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) return setErro('Informe um e-mail válido.');
    setOcupado(true);
    try {
      const r = await api('/api/auth/recuperar', { metodo: 'POST', corpo: { email: f.email } });
      setMsg(r.mensagem);
    } catch (e) { setErro(e.message); } finally { setOcupado(false); }
  };
  const pedir = async () => {
    setErro(''); setMsg('');
    if (f.nome.trim().length < 2) return setErro('Informe seu nome.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) return setErro('Informe um e-mail válido.');
    try {
      const r = await api('/api/acesso/solicitar', { metodo: 'POST', corpo: { nome: f.nome, email: f.email } });
      setMsg(r.mensagem);
    } catch (e) { setErro(e.message); }
  };

  return (
    <div className="tela login">
      <CenaLogin />
      <div className="login-form">
      <h1 className="hero">Treine a 2ª fase <em>em dupla</em>, com cronômetro e vídeo.</h1>

      <div className="seg" role="tablist" aria-label="Como você quer acessar">
        {[['entrar', 'Entrar'], ['token', 'Tenho um token'], ['pedir', 'Pedir acesso']].map(([m, rot]) => (
          <button key={m} type="button" role="tab" aria-selected={modo === m} onClick={() => { setModo(m); setErro(''); setMsg(''); }}>{rot}</button>
        ))}
      </div>

      {modo === 'entrar' && (<>
        <p className="sub">Entre com e-mail e senha.</p>
        <div className="campo"><label htmlFor="e-email">E-mail</label>
          <input id="e-email" type="email" autoComplete="email" value={f.email} onChange={mud('email')} /></div>
        <div className="campo"><label htmlFor="e-senha">Senha</label>
          <input id="e-senha" type="password" autoComplete="current-password" value={f.senha} onChange={mud('senha')}
            onKeyDown={(e) => e.key === 'Enter' && entrar()} /></div>
        <div className={`msg${erro ? ' e' : ''}`} role="status">{erro || msg}</div>
        <button className="btn" type="button" disabled={ocupado} onClick={entrar}>{ocupado ? 'Entrando…' : 'Entrar'}</button>
        <button type="button" className="ln" onClick={() => { setModo('recuperar'); setErro(''); setMsg(''); }}>Esqueci minha senha</button>
      </>)}

      {modo === 'recuperar' && (<>
        <p className="sub">Informe o e-mail da conta. Se ela existir, enviamos um link para criar uma nova senha (vale 60 minutos).</p>
        <div className="campo"><label htmlFor="rc-email">E-mail</label>
          <input id="rc-email" type="email" autoComplete="email" value={f.email} onChange={mud('email')}
            onKeyDown={(e) => e.key === 'Enter' && recuperar()} /></div>
        <div className={`msg${erro ? ' e' : ''}`} role="status">{erro || msg}</div>
        <button className="btn" type="button" disabled={ocupado} onClick={recuperar}>{ocupado ? 'Enviando…' : 'Enviar link'}</button>
        <button type="button" className="ln" onClick={() => { setModo('entrar'); setErro(''); setMsg(''); }}>← Voltar para entrar</button>
      </>)}

      {modo === 'token' && (<>
        <div className="passos" aria-label="Etapas do cadastro">
          <span className={`passo${etapa === 1 ? ' on' : ''}`}>1 · Token</span>
          <span className={`passo${etapa === 2 ? ' on' : ''}`}>2 · Seus dados</span>
        </div>
        {etapa === 1 ? (<>
          <p className="sub">Digite o token que o administrador enviou. Ele vale para um único cadastro e tem prazo.</p>
          <div className="campo"><label htmlFor="tk-token">Token de cadastro</label>
            <input id="tk-token" autoComplete="off" autoCapitalize="none" spellCheck="false" placeholder="cole o token aqui"
              value={token} onChange={(e) => setToken(e.target.value)} /></div>
          <div className="msg e" role="alert">{erro}</div>
          <button className="btn menta" type="button" onClick={() => {
            if (!token.trim()) return setErro('Informe o token de cadastro. Se você não tem um, use "Pedir acesso".');
            setErro(''); setEtapa(2);
          }}>Continuar</button>
        </>) : (<>
          <div className="tokok"><span>✓ Token informado</span>
            <button type="button" className="ln" onClick={() => setEtapa(1)}>Corrigir token</button></div>
          <div className="campo"><label htmlFor="tk-nome">Nome</label><input id="tk-nome" autoComplete="name" value={f.nome} onChange={mud('nome')} /></div>
          <div className="campo"><label htmlFor="tk-email">E-mail</label><input id="tk-email" type="email" autoComplete="email" value={f.email} onChange={mud('email')} placeholder="o mesmo e-mail do pedido" /></div>
          <div className="campo"><label htmlFor="tk-senha">Senha</label><input id="tk-senha" type="password" autoComplete="new-password" value={f.senha} onChange={mud('senha')} /></div>
          <div className="regras">
            <span className={regras.len ? 'ok' : ''}>{regras.len ? '✓' : '○'} 10+ caracteres</span>
            <span className={regras.let ? 'ok' : ''}>{regras.let ? '✓' : '○'} uma letra</span>
            <span className={regras.num ? 'ok' : ''}>{regras.num ? '✓' : '○'} um número</span>
          </div>
          <div className="msg e" role="alert">{erro}</div>
          <button className="btn menta" type="button" disabled={ocupado} onClick={criar}>{ocupado ? 'Criando…' : 'Criar conta'}</button>
        </>)}
      </>)}

      {modo === 'pedir' && (<>
        <p className="sub">Sem token? Peça ao administrador. Isso não cria conta: você se cadastra depois, com o token que receber.</p>
        <div className="campo"><label htmlFor="pd-nome">Nome</label><input id="pd-nome" autoComplete="name" value={f.nome} onChange={mud('nome')} /></div>
        <div className="campo"><label htmlFor="pd-email">E-mail</label><input id="pd-email" type="email" autoComplete="email" value={f.email} onChange={mud('email')} /></div>
        <div className={`msg${erro ? ' e' : ''}`} role="status">{erro || msg}</div>
        <button className="btn coral" type="button" onClick={pedir}>Enviar pedido</button>
      </>)}

      <div className="aviso">Cadastro só com token de acesso.</div>
      </div>
    </div>
  );
}

/* ---------- REDEFINIR SENHA (link do e-mail) ---------- */
function TelaRedefinir({ token, aoConcluir, aoCancelar }) {
  const [senha, setSenha] = useState('');
  const [conf, setConf] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const r = REGRAS_SENHA(senha);
  const salvar = async () => {
    setErro('');
    if (!senhaOk(senha)) return setErro('A senha ainda não cumpre as regras abaixo.');
    if (senha !== conf) return setErro('As senhas não são iguais.');
    setOcupado(true);
    try {
      const x = await api('/api/auth/redefinir', { metodo: 'POST', corpo: { token, senha } });
      aoConcluir(x.mensagem);
    } catch (e) { setErro(e.message); } finally { setOcupado(false); }
  };
  return (
    <div className="tela estreita">
      <span className="marca marca-grande"><Logo tamanho={64} /><Wordmark /></span>
      <h1 className="hero">Crie uma <em>nova senha</em></h1>
      <p className="sub">Escolha uma senha que você não usa em outros lugares.</p>
      <div className="campo"><label htmlFor="rd-senha">Nova senha</label>
        <input id="rd-senha" type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} /></div>
      <div className="campo"><label htmlFor="rd-conf">Repita a senha</label>
        <input id="rd-conf" type="password" autoComplete="new-password" value={conf} onChange={(e) => setConf(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && salvar()} /></div>
      <div className="regras">
        <span className={r.len ? 'ok' : ''}>{r.len ? '✓' : '○'} 10+ caracteres</span>
        <span className={r.let ? 'ok' : ''}>{r.let ? '✓' : '○'} uma letra</span>
        <span className={r.num ? 'ok' : ''}>{r.num ? '✓' : '○'} um número</span>
      </div>
      <div className="msg e" role="alert">{erro}</div>
      <button className="btn menta" type="button" disabled={ocupado} onClick={salvar}>{ocupado ? 'Salvando…' : 'Salvar nova senha'}</button>
      <button type="button" className="ln" onClick={aoCancelar}>Cancelar</button>
    </div>
  );
}

/* ---------- CONTA ---------- */
function TelaConta({ sessaoAuth, token, aoAtualizar, aoSair }) {
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [msg, setMsg] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const r = REGRAS_SENHA(nova);
  const trocar = async () => {
    setErro(''); setMsg('');
    if (!senhaOk(nova)) return setErro('A nova senha ainda não cumpre as regras abaixo.');
    setOcupado(true);
    try {
      const x = await api('/api/auth/trocar-senha', { metodo: 'POST', token, corpo: { atual, nova } });
      aoAtualizar({ token: x.token, usuario: x.usuario, senhaProvisoria: false });
      setAtual(''); setNova(''); setMsg('Senha trocada. Os outros aparelhos foram desconectados.');
    } catch (e) { setErro(e.message); } finally { setOcupado(false); }
  };
  const papel = { root: 'Administrador raiz', admin: 'Administrador', moderador: 'Moderador', usuario: 'Usuário' }[sessaoAuth.usuario.papel_app] || '';
  return (
    <div className="tela estreita">
      <div className="topo"><div className="quem"><div className="sub">{papel}</div><h2 style={{ fontSize: '1.3rem' }}>{sessaoAuth.usuario.nome}</h2></div></div>
      {sessaoAuth.senhaProvisoria && <div className="aviso">Sua senha é provisória e conhecida por quem configurou o sistema. Troque-a agora.</div>}
      <div className="cartao" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="sec">Trocar senha</div>
        <div className="campo"><label htmlFor="cs-atual">Senha atual</label>
          <input id="cs-atual" type="password" autoComplete="current-password" value={atual} onChange={(e) => setAtual(e.target.value)} /></div>
        <div className="campo"><label htmlFor="cs-nova">Nova senha</label>
          <input id="cs-nova" type="password" autoComplete="new-password" value={nova} onChange={(e) => setNova(e.target.value)} /></div>
        <div className="regras">
          <span className={r.len ? 'ok' : ''}>{r.len ? '✓' : '○'} 10+ caracteres</span>
          <span className={r.let ? 'ok' : ''}>{r.let ? '✓' : '○'} uma letra</span>
          <span className={r.num ? 'ok' : ''}>{r.num ? '✓' : '○'} um número</span>
        </div>
        <div className={`msg${erro ? ' e' : ''}`} role="status">{erro || msg}</div>
        <button className="btn menta" type="button" disabled={ocupado} onClick={trocar}>{ocupado ? 'Salvando…' : 'Trocar senha'}</button>
      </div>
      <button className="btn coral" type="button" onClick={aoSair}>Sair da conta</button>
    </div>
  );
}

/* ---------- ADMINISTRAÇÃO (moderador, admin e root; o servidor confere cada ação) ---------- */
const PRAZOS = [['24', '24 h'], ['72', '72 h'], ['168', '7 dias']];
const ROTULO_PAPEL_APP = { usuario: 'usuário', moderador: 'moderador', admin: 'admin', root: 'root' };
const dataCurta = (iso) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

function TelaAdmin({ token, usuario }) {
  const euRoot = usuario.papel_app === 'root';
  const ehAdmin = euRoot || usuario.papel_app === 'admin';
  const abas = [...(ehAdmin ? [['pedidos', 'Pedidos'], ['tokens', 'Tokens'], ['usuarios', 'Usuários']] : []), ...(ehAdmin ? [['denuncias', 'Denúncias'], ['registro', 'Registro']] : []), ...(euRoot ? [['sistema', 'Sistema']] : [])];
  const [aba, setAba] = useState(abas[0][0]);
  const [cx, setCx] = useState({ aba: '', lista: [] });   // lista + a aba a que ela pertence (evita mostrar dados da aba anterior)
  const dados = cx.aba === aba ? cx.lista : [];
  const [busca, setBusca] = useState('');
  const [msg, setMsg] = useState('');
  const [erro, setErro] = useState('');
  const [segredo, setSegredo] = useState(null);      // { titulo, valor, nota } — aparece uma vez
  const [form, setForm] = useState({ email: '', nota: '', validadeH: '72', usosMax: '1' });
  const [prazo, setPrazo] = useState({});

  const carregar = async () => {
    setErro('');
    const rota = { pedidos: '/api/admin/pedidos', tokens: '/api/admin/tokens', usuarios: `/api/admin/usuarios?busca=${encodeURIComponent(busca)}`, registro: '/api/admin/auditoria' }[aba];
    const daAba = aba;
    if (aba === 'sistema' || aba === 'denuncias') { setCx({ aba: daAba, lista: [] }); return; }
    try { setCx({ aba: daAba, lista: await api(rota, { token }) }); } catch (e) { setErro(e.message); setCx({ aba: daAba, lista: [] }); }
  };
  useEffect(() => { setMsg(''); carregar(); }, [aba]); // eslint-disable-line react-hooks/exhaustive-deps

  const agir = async (caminho, metodo, corpo, ok) => {
    setErro(''); setMsg('');
    try { const r = await api(caminho, { metodo, token, corpo }); if (ok) ok(r); await carregar(); return r; }
    catch (e) { setErro(e.message); }
  };
  const copiar = (t) => navigator.clipboard?.writeText(t).then(() => setMsg('Copiado.')).catch(() => setMsg('Selecione e copie à mão.'));

  return (
    <div className="tela admin">
      <div className="topo"><div className="quem"><div className="sub">{euRoot ? 'Painel do administrador raiz' : ehAdmin ? 'Painel do administrador' : 'Painel do moderador'}</div><h2 style={{ fontSize: '1.3rem' }}>Administração</h2></div></div>
      <div className="seg rolavel" role="tablist">
        {abas.map(([k, rot]) => <button key={k} type="button" role="tab" aria-selected={aba === k} onClick={() => setAba(k)}>{rot}</button>)}
      </div>

      {segredo && (
        <div className="cartao segredo-box" role="status">
          <div className="sec">{segredo.titulo}</div>
          <code className="segredo">{segredo.valor}</code>
          {segredo.nota && <p className="sub">{segredo.nota}</p>}
          <p className="sub">Guarde agora: por segurança, não será mostrado de novo.</p>
          <div className="midia"><button className="btn mini" type="button" onClick={() => copiar(segredo.valor)}>Copiar</button>
            <button className="btn mini coral" type="button" onClick={() => setSegredo(null)}>Fechar</button></div>
        </div>
      )}
      <div className={`msg${erro ? ' e' : ''}`} role="status">{erro || msg}</div>

      {aba === 'pedidos' && (dados.length === 0 ? <p className="sub">Nenhum pedido pendente.</p> : dados.map((p) => (
        <div className="cartao item-adm" key={p.id}>
          <b>{p.nome}</b><small>{p.email} · {dataCurta(p.criado_em)}</small>
          {p.mensagem && <p className="sub">“{p.mensagem}”</p>}
          <div className="acoes">
            <Seletor aria-label="Validade do token" value={prazo[p.id] || '72'} onChange={(e) => setPrazo({ ...prazo, [p.id]: e.target.value })}>
              {PRAZOS.map(([v, r]) => <option key={v} value={v}>{r}</option>)}</Seletor>
            <button className="btn mini menta" type="button" onClick={() => agir(`/api/admin/pedidos/${p.id}/aprovar`, 'POST', { validadeH: Number(prazo[p.id] || 72) },
              (r) => setSegredo({ titulo: `Token para ${p.nome}`, valor: r.token, nota: r.emailEnviado ? 'Também enviado por e-mail.' : 'E-mail não enviado: envie você o token.' }))}>Aprovar</button>
            <button className="btn mini coral" type="button" onClick={() => window.confirm('Recusar este pedido?') && agir(`/api/admin/pedidos/${p.id}/recusar`, 'POST')}>Recusar</button>
          </div>
        </div>
      )))}

      {aba === 'tokens' && (<>
        <div className="cartao" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="sec">Novo token</div>
          <input aria-label="E-mail (opcional)" type="email" placeholder="e-mail da pessoa (opcional)" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <input aria-label="Nota" placeholder="nota (opcional)" maxLength={120} value={form.nota} onChange={(e) => setForm({ ...form, nota: e.target.value })} />
          <div className="acoes">
            <Seletor aria-label="Validade" value={form.validadeH} onChange={(e) => setForm({ ...form, validadeH: e.target.value })}>{PRAZOS.map(([v, r]) => <option key={v} value={v}>{r}</option>)}</Seletor>
            {euRoot ? <input aria-label="Usos" type="number" min="1" max="100" style={{ width: 90 }} value={form.usosMax} onChange={(e) => setForm({ ...form, usosMax: e.target.value })} /> : <span className="sub">1 uso</span>}
          </div>
          <button className="btn menta" type="button" onClick={() => agir('/api/admin/tokens', 'POST',
            { email: form.email || undefined, nota: form.nota || undefined, validadeH: Number(form.validadeH), ...(euRoot ? { usosMax: Number(form.usosMax) } : {}) },
            (r) => setSegredo({ titulo: 'Token criado', valor: r.token }))}>Criar token</button>
        </div>
        <div className="sec">Tokens ativos</div>
        {dados.length === 0 ? <p className="sub">Nenhum.</p> : dados.map((t) => (
          <div className="cartao item-adm" key={t.id}>
            <b>{t.tipo}{t.email_preso ? ` · ${t.email_preso}` : ''}</b>
            <small>{t.usos}/{t.usos_max} usos · {t.expira_em ? `vence ${dataCurta(t.expira_em)}` : 'sem prazo'}{t.nota ? ` · ${t.nota}` : ''}</small>
            <div className="acoes"><button className="btn mini coral" type="button" onClick={() => window.confirm('Revogar este token?') && agir(`/api/admin/tokens/${t.id}/revogar`, 'POST')}>Revogar</button></div>
          </div>))}
      </>)}

      {aba === 'usuarios' && (<>
        <div className="codigo"><input aria-label="Buscar" placeholder="buscar por nome ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && carregar()} />
          <button className="btn mini" type="button" onClick={carregar}>Buscar</button></div>
        {dados.map((u) => {
          const intocavel = u.papel_app === 'root' || u.id === usuario.id || (!euRoot && !['usuario', 'moderador'].includes(u.papel_app));
          return (
            <div className="cartao item-adm" key={u.id}>
              <b>{u.nome} <span className={`tag ${u.ativo ? 'vivo' : 'espera'}`}>{u.ativo ? ROTULO_PAPEL_APP[u.papel_app] : 'bloqueado'}</span></b>
              <small>{u.email}</small>
              {!intocavel && (
                <div className="acoes">
                  <button className="btn mini coral" type="button" onClick={() => agir(`/api/admin/usuarios/${u.id}`, 'PATCH', { ativo: !u.ativo })}>{u.ativo ? 'Bloquear' : 'Desbloquear'}</button>
                  {u.ativo && <button className="btn mini" type="button" onClick={() => agir(`/api/admin/usuarios/${u.id}/redefinicao`, 'POST', undefined,
                    (r) => setSegredo({ titulo: `Link de senha de ${u.nome}`, valor: r.link, nota: `Vale ${r.validadeMin} minutos. Entregue à pessoa por um canal seguro.` }))}>Link de senha</button>}
                  {euRoot && <Seletor aria-label="Papel" value={u.papel_app} onChange={(e) => agir(`/api/admin/usuarios/${u.id}`, 'PATCH', { papel_app: e.target.value })}>
                    {['usuario', 'moderador', 'admin'].map((p) => <option key={p} value={p}>{ROTULO_PAPEL_APP[p]}</option>)}</Seletor>}
                </div>)}
            </div>);
        })}
      </>)}

      {aba === 'sistema' && <><ConfigProva token={token} /><SistemaRoot token={token} /></>}
      {aba === 'denuncias' && <AdminDenuncias api={api} token={token} />}

      {aba === 'registro' && dados.map((a) => (
        <div className="cartao item-adm" key={a.id}><b>{a.acao.replaceAll('_', ' ')}</b><small>{a.ator || 'sistema'} · {a.alvo || '—'} · {dataCurta(a.criado_em)}</small></div>))}
    </div>
  );
}

/* ---------- SISTEMA (só root): reinstalar e limpar banco ---------- */
/** Data da próxima prova prática: aparece na contagem regressiva do app (Início, mesa e login). */
function ConfigProva({ token }) {
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    api('/api/admin/config', { token }).then((r) => {
      const d = r.config?.PROVA_DATA?.valor || '';
      setF({ dia: d.split('T')[0] || '', hora: d.split('T')[1] || '08:00', nome: r.config?.PROVA_NOME?.valor || '', amb: r.config?.PROVA_DATA?.origem === 'ambiente' });
    }).catch((e) => setMsg(e.message));
  }, [token]);
  const salvar = async () => {
    setMsg('');
    try {
      await api('/api/admin/config', { metodo: 'POST', token, corpo: { PROVA_DATA: f.dia ? `${f.dia}T${f.hora || '08:00'}` : '', PROVA_NOME: f.nome } });
      recarregarProva(); setMsg('Data salva. A contagem já está usando a nova data.');
    } catch (e) { setMsg(e.message); }
  };
  if (!f) return msg ? <p className="msg e">{msg}</p> : null;
  return (
    <div className="cartao" data-testid="config-prova" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="sec">Contagem para a prova prática</div>
      <p className="sub">Data e horário de Brasília da próxima 2ª etapa. Em branco, vale a data prevista pelo Inep (27/03/2027).</p>
      <div className="acoes">
        <label className="campo">Dia<input type="date" value={f.dia} disabled={f.amb} onChange={(e) => setF({ ...f, dia: e.target.value })} /></label>
        <label className="campo">Hora<input type="time" value={f.hora} disabled={f.amb} onChange={(e) => setF({ ...f, hora: e.target.value })} /></label>
      </div>
      <label className="campo">Nome mostrado<input value={f.nome} maxLength={80} disabled={f.amb} placeholder="Revalida 2026 · 2ª etapa (prova prática)" onChange={(e) => setF({ ...f, nome: e.target.value })} /></label>
      <div className="acoes"><button type="button" className="btn mini menta" onClick={salvar} disabled={f.amb}>Salvar data</button></div>
      {msg && <p className="sub" role="status">{msg}</p>}
      <Contagem compacta />
    </div>
  );
}

function SistemaRoot({ token }) {
  const [f, setF] = useState({ senha: '', confirmacao: '', apagarEstacoes: false });
  const [acao, setAcao] = useState(null); // 'reinstalar' | 'limpar-banco'
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const FRASE = { 'reinstalar': 'REINSTALAR', 'limpar-banco': 'APAGAR TUDO' };
  const executar = async () => {
    setErro(''); setOcupado(true);
    try {
      await api(`/api/admin/instalacao/${acao}`, { metodo: 'POST', token, corpo: { senha: f.senha, confirmacao: f.confirmacao, apagarEstacoes: f.apagarEstacoes } });
      try { localStorage.removeItem('rp-auth'); } catch { /* ok */ }
      window.location.reload(); // o instalador reaberto assume a tela
    } catch (e) { setErro(e.message); } finally { setOcupado(false); }
  };
  return (
    <div className="cartao" style={{ display: 'flex', flexDirection: 'column', gap: 10 }} data-testid="sistema">
      <div className="sec">Instalação do sistema</div>
      <p className="sub">Só você (root) pode reabrir o instalador. Enquanto ele estiver aberto, todos os visitantes veem o instalador; o código aparece no log do servidor.</p>
      {!acao && (<>
        <button className="btn mini" type="button" onClick={() => setAcao('reinstalar')}>Reinstalar o sistema (mantém os dados)</button>
        <button className="btn mini coral" type="button" onClick={() => setAcao('limpar-banco')}>Limpar o banco de dados…</button>
      </>)}
      {acao && (<>
        <div className="aviso">{acao === 'reinstalar'
          ? 'O instalador será reaberto. Usuários, salas e avaliações continuam; você passa de novo pelas etapas.'
          : 'APAGA todos os usuários (inclusive você), salas, avaliações, comentários e tokens, e reabre o instalador. Não dá para desfazer.'}</div>
        {acao === 'limpar-banco' && (
          <label className="chave-audio"><input type="checkbox" checked={f.apagarEstacoes} onChange={(e) => setF({ ...f, apagarEstacoes: e.target.checked })} /><span>Apagar também as estações e checklists</span></label>
        )}
        <label className="campo">Sua senha<input type="password" value={f.senha} autoComplete="current-password" onChange={(e) => setF({ ...f, senha: e.target.value })} /></label>
        <label className="campo">Digite <b>{FRASE[acao]}</b> para confirmar<input value={f.confirmacao} autoComplete="off" onChange={(e) => setF({ ...f, confirmacao: e.target.value })} /></label>
        {erro && <div className="msg e" role="alert">{erro}</div>}
        <div className="acoes">
          <button className="btn mini" type="button" onClick={() => { setAcao(null); setErro(''); setF({ senha: '', confirmacao: '', apagarEstacoes: false }); }}>Cancelar</button>
          <button className="btn mini coral" type="button" disabled={ocupado || !f.senha || f.confirmacao !== FRASE[acao]} onClick={executar}>Confirmar</button>
        </div>
      </>)}
    </div>
  );
}

/* ---------- TILE DE VÍDEO ---------- */
function Tile({ nome, track, demo, alt }) {
  const ref = useRef(null);
  useEffect(() => {
    if (track && ref.current) { track.play(ref.current); return () => { try { track.stop(); } catch {} }; }
  }, [track]);
  return (
    <div className={`tile${alt ? ' a' : ''}`}>
      {demo && <span className="demo-tag">demo</span>}
      {track ? <div ref={ref} style={{ position: 'absolute', inset: 0 }} /> : <div className="ini" aria-hidden="true">{nome[0]?.toUpperCase()}</div>}
      <span className="nome">{nome}</span>
    </div>
  );
}

/* ---------- SALA ---------- */
function TelaSala({ sessaoId, token, usuario, aoSair }) {
  const [dados, setDados] = useState(null);
  const [meuPapel, setMeuPapel] = useState(null);
  const [timer, setTimer] = useState({ status: 'parado', restante_ms: 0 });
  const [videos, setVideos] = useState({});   // uid -> {track, nome}
  const [participantes, setParticipantes] = useState([]);
  const [marcas, setMarcas] = useState({});
  const [placar, setPlacar] = useState({ total: 0, max: 0 });
  const [resultado, setResultado] = useState(null);
  const [comentarios, setComentarios] = useState([]);
  const [textoComent, setTextoComent] = useState('');
  const [erro, setErro] = useState('');
  const [avisoVideo, setAvisoVideo] = useState('');
  const [mic, setMic] = useState(false);
  const [cam, setCam] = useState(false);
  const [demo, setDemo] = useState(false);
  const [conectando, setConectando] = useState(true);
  const [audioObs, setAudioObs] = useState(false);       // o chefe liberou o áudio dos observadores?
  const [podeAudio, setPodeAudio] = useState(false);     // eu posso usar o microfone? (decisão do servidor)
  const [somBloqueado, setSomBloqueado] = useState(false);
  const [confete, setConfete] = useState(false);
  const refs = useRef({ socket: null, video: null });

  const souAvaliador = meuPapel === 'avaliador_ator';
  const souObservador = meuPapel === 'observador';
  const controlaTimer = souAvaliador || dados?.sessao?.modo === 'solo';

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const d = await api(`/api/sessoes/${sessaoId}`, { token });
        if (!vivo) return;
        setDados(d); setMeuPapel(d.meuPapel); setTimer(d.timer);
        setParticipantes(d.participantes); setComentarios(d.comentarios);
        if (d.resultado) setResultado({ nota: d.resultado.nota, max: d.resultado.nota_max });

        const socket = io({ auth: { token } });
        refs.current.socket = socket;
        socket.emit('sala:entrar', { sessaoId }, () => {});
        socket.on('timer:estado', (t) => vivo && setTimer(t));
        socket.on('sala:presenca', (p) => vivo && setParticipantes(p));
        socket.on('pep:placar', (p) => vivo && setPlacar(p));
        socket.on('comentario:novo', (c) => vivo && setComentarios((l) => [...l, c]));
        socket.on('sessao:finalizada', (r) => {
          if (!vivo) return;
          setResultado(r); setConfete(true);
          setTimer((t) => ({ ...t, status: 'parado' }));
        });

        setAudioObs(Boolean(d.sessao.audio_observadores));
        socket.on('video:permissao', (p) => {
          if (!vivo) return;
          setAudioObs(Boolean(p.audio_observadores));
          refs.current.video?.sincronizar?.().then((pd) => { if (vivo && pd) setPodeAudio(Boolean(pd.audio)); });
        });
        // o vídeo abre sozinho; se falhar (rede), tenta de novo quando a estação começar
        refs.current.iniciarVideo = async () => {
          if (refs.current.video || refs.current.abrindo || !vivo) return;
          refs.current.abrindo = true; setConectando(true);
          try {
            const video = await criarSalaVideo({
              sessaoId, tokenAuth: token,
              aoMudar: (ev) => {
                if (!vivo) return;
                if (ev.tipo === 'video') setVideos((v) => ({ ...v, [ev.uid]: { track: ev.track, nome: ev.local ? 'Você' : 'Participante' } }));
                if (ev.tipo === 'saiu-video' || ev.tipo === 'saiu') setVideos((v) => { const n = { ...v }; delete n[ev.uid]; return n; });
              },
              aoErro: (m) => vivo && setAvisoVideo(m),
              aoPermissao: (a) => vivo && setPodeAudio(a),
              aoSomBloqueado: (b) => vivo && setSomBloqueado(b),
            });
            if (!vivo) { video.sair?.(); return; }
            refs.current.video = video;
            setPodeAudio(Boolean(video.pode?.audio));
            if (video.modo === 'demo') { setDemo(true); const pr = d.meuPapel !== 'observador'; setCam(pr); setMic(pr); }
            else { setCam(video.cameraLigada()); setMic(video.microfoneLigado()); }
          } catch (e) { vivo && setAvisoVideo(e.message || 'Vídeo indisponível.'); }
          finally { refs.current.abrindo = false; vivo && setConectando(false); }
        };
        await refs.current.iniciarVideo();
      } catch (e) { vivo && setErro(e.message); }
    })();
    return () => {
      vivo = false;
      refs.current.socket?.disconnect();
      refs.current.video?.sair?.();
    };
  }, [sessaoId, token]);

  // ao iniciar a estação o vídeo já tem de estar aberto: se ainda não conectou, tenta agora
  useEffect(() => {
    if (timer.status === 'rodando') refs.current.iniciarVideo?.();
  }, [timer.status]);

  // cronômetro local (1s) enquanto o servidor diz "rodando"
  useEffect(() => {
    if (timer.status !== 'rodando') return;
    const iv = setInterval(() => setTimer((t) => ({ ...t, restante_ms: Math.max(0, t.restante_ms - 1000) })), 1000);
    return () => clearInterval(iv);
  }, [timer.status]);

  if (erro) return <div className="tela"><div className="msg e" role="alert">{erro}</div><button className="btn" onClick={aoSair}>Voltar</button></div>;
  if (!dados) return <div className="tela"><p className="sub">Abrindo a sala…</p></div>;

  const total = dados.sessao.duracao_min * 60000;
  const rest = timer.restante_ms;
  const restS = Math.ceil(rest / 1000);
  const corTimer = restS <= 60 ? 'var(--coral)' : restS <= 180 ? 'var(--sol)' : 'var(--mar)';
  const estadoTimer = rest <= 0 ? 'Tempo esgotado'
    : timer.status === 'rodando' ? 'Em andamento'
    : timer.restante_ms === total ? 'Pronto para começar' : 'Pausado';
  const acaoTimer = timer.status === 'rodando' ? 'pausar' : timer.restante_ms === total ? 'iniciar' : 'retomar';
  const maxPep = dados.pep.reduce((n, i) => n + Number(i.pontos_total), 0);
  const observadores = participantes.filter((p) => p.papel === 'observador');
  const papelRotulo = souAvaliador ? 'Você é avaliador(a)' : souObservador ? 'Você está observando' : 'Você é candidato(a)';

  const marcar = (item, nivel) => {
    setMarcas((m) => ({ ...m, [item.id]: nivel }));
    refs.current.socket?.emit('pep:marcar', { pepItemId: item.id, nivel });
  };
  const finalizar = () => {
    if (!window.confirm('Finalizar a avaliação? Itens sem marcação contam como 0.')) return;
    refs.current.socket?.emit('pep:finalizar');
  };
  const enviarComentario = () => {
    const texto = textoComent.trim();
    if (!texto) return;
    refs.current.socket?.emit('comentario:novo', { texto, tempoMs: total - rest });
    setTextoComent('');
  };

  return (
    <div className="tela sala-tela">
      {confete && <Confete aoFim={() => setConfete(false)} />}
      <div className="col">
      <div className="topo">
        <div className="quem"><div className="sub">{papelRotulo}</div>
          <h2 style={{ fontSize: '1.25rem' }}>{dados.sessao.titulo}</h2></div>
      </div>

      {avisoVideo && <div className="aviso" role="status">{avisoVideo}</div>}
      <div className="videos" aria-label="Vídeo da sala">
        {demo ? (<>
          <Tile nome="Candidato" demo alt={false} />
          <Tile nome="Você" demo alt />
        </>) : (
          Object.entries(videos).length ? Object.entries(videos).map(([uid, v], i) => (
            <Tile key={uid} nome={v.nome} track={v.track} alt={i % 2 === 1} />
          )) : <Tile nome={conectando ? 'Conectando vídeo…' : usuario.nome} />
        )}
      </div>
      {somBloqueado && <button className="btn mini menta" type="button" onClick={() => refs.current.video?.retomarSom()}>🔈 Tocar para ouvir a sala</button>}
      <div className="midia" role="group" aria-label="Câmera e microfone">
        <button className="btn mini" type="button" aria-pressed={cam} onClick={async () => {
          const alvo = !cam;
          const v = refs.current.video;
          const feito = v?.modo === 'agora' ? await v.alternarCam(alvo) : alvo;
          setCam(alvo ? Boolean(feito) : false);
        }}>{cam ? '📷 Fechar câmera' : '📷 Abrir câmera'}</button>
        {(!souObservador || podeAudio) ? (
          <button className="btn mini" type="button" aria-pressed={mic} onClick={async () => {
            const alvo = !mic;
            const v = refs.current.video;
            const feito = v?.modo === 'agora' ? await v.alternarMic(alvo) : alvo;
            setMic(alvo ? Boolean(feito) : false);
          }}>{mic ? '🎙 Microfone ligado' : '🔇 Microfone mudo'}</button>
        ) : (
          <button className="btn mini" type="button" disabled aria-disabled="true" title="O chefe da sala ainda não liberou o áudio dos observadores">🔇 Áudio liberado só pelo chefe</button>
        )}
      </div>
      {souAvaliador && dados.sessao.modo === 'dupla' && !resultado && (
        <label className="cartao chave-audio">
          <input type="checkbox" checked={audioObs} onChange={async (e) => {
            const liberado = e.target.checked;
            setAudioObs(liberado);
            try { await api(`/api/sessoes/${sessaoId}/audio-observadores`, { metodo: 'PATCH', corpo: { liberado }, token }); }
            catch (err) { setAudioObs(!liberado); setAvisoVideo(err.message); }
          }} />
          <span><b>Liberar o microfone dos observadores</b><small>{audioObs ? 'Liberado: observadores podem falar.' : 'Bloqueado (padrão): observadores só ouvem e podem abrir a câmera.'}</small></span>
        </label>
      )}

      <div className="cartao timer">
        <Anel grande frac={1 - rest / total} cor={corTimer}><span>{fmt(restS)}</span></Anel>
        <div className="ctl">
          <div className="estado" role="timer">{estadoTimer}</div>
          {controlaTimer && !resultado && (
            <button className="btn menta" type="button" disabled={rest <= 0}
              onClick={() => refs.current.socket?.emit('timer:acao', { acao: acaoTimer })}>
              {timer.status === 'rodando' ? '⏸ Pausar' : timer.restante_ms === total ? '▶ Iniciar' : '▶ Retomar'}
            </button>
          )}
          {dados.sessao.modo === 'dupla' && (
            <button className="ln" type="button" style={{ textAlign: 'left' }}
              onClick={() => navigator.clipboard?.writeText(sessaoId)}>🔗 copiar código da sala</button>
          )}
        </div>
      </div>

      <div className="plateia">
        <span className="cabecas" aria-hidden="true">
          {observadores.slice(0, 5).map((o, i) => <i key={i} style={{ background: ['var(--coral)', 'var(--sol)', 'var(--uva)', 'var(--menta)', 'var(--mar)'][i % 5] }} />)}
        </span>
        {observadores.length} observador(es) assistindo
      </div>

      {souAvaliador && dados.sessao.script_ator && (
        <div className="cartao"><div className="sec" style={{ marginBottom: 6 }}>Script do paciente simulado</div>
          <p className="sub" style={{ fontSize: '.9rem' }}>{dados.sessao.script_ator}</p></div>
      )}

      </div>
      <div className="col">
      {dados.pep.length > 0 && (souAvaliador || dados.sessao.modo === 'solo') && !resultado && (<>
        <div className="sec">Checklist</div>
        <div className="pep">
          {dados.pep.map((it, i) => {
            const niveis = [['nao_realizado', '0', 'z'], ...(it.pontos_parcial != null ? [['parcial', fmtN(it.pontos_parcial), 'p']] : []), ['total', fmtN(it.pontos_total), 't']];
            return (
              <div className={`item${it.critico ? ' crit' : ''}`} key={it.id}>
                {it.critico && <span className="crit-t">ITEM CRÍTICO</span>}
                <p>{i + 1}. {it.descricao}</p>
                <div className="niveis" role="group" aria-label={`Pontuação do item ${i + 1}`}>
                  {niveis.map(([n, rot, cls]) => (
                    <button key={n} type="button" className={`nv ${cls}`}
                      aria-pressed={marcas[it.id] === n} onClick={() => marcar(it, n)}>{rot}</button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        <div className="cartao" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="placar"><b>{fmtN(placar.total)}</b><small>/ {fmtN(placar.max || maxPep)} pts</small></div>
          <button className="btn coral" type="button" style={{ flex: 1 }} onClick={finalizar}>Finalizar</button>
        </div>
      </>)}

      {souObservador && !resultado && (<>
        <div className="sec">Seus comentários (só você vê durante a prova)</div>
        <div className="codigo">
          <input placeholder={`comentário aos ${fmt(total / 1000 - restS)}`} value={textoComent}
            onChange={(e) => setTextoComent(e.target.value)} maxLength={500}
            onKeyDown={(e) => e.key === 'Enter' && enviarComentario()} />
          <button className="btn mini menta" type="button" onClick={enviarComentario}>Anotar</button>
        </div>
        <div className="coment">
          {comentarios.map((c, i) => (
            <div className="c" key={c.id || i}><small>{fmt(Math.floor((c.tempo_ms || 0) / 1000))}</small><b>{c.autor}:</b> {c.texto}</div>
          ))}
        </div>
      </>)}

      {resultado && (
        <div className="cartao resultado">
          <div className="sec">Avaliação finalizada 🎉</div>
          <b>{fmtN(resultado.nota)}</b>
          <div className="sub">de {fmtN(resultado.max)} pontos</div>
          <button className="btn" type="button" style={{ marginTop: 10 }} onClick={aoSair}>Voltar ao painel</button>
        </div>
      )}
      </div>
    </div>
  );
}

function Confete({ aoFim }) {
  useEffect(() => { const t = setTimeout(aoFim, 2600); return () => clearTimeout(t); }, [aoFim]);
  const reduz = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduz) return null;
  const cores = ['--mar', '--menta', '--coral', '--sol', '--uva'];
  return (
    <div className="confete" aria-hidden="true">
      {Array.from({ length: 42 }).map((_, i) => (
        <i key={i} style={{
          left: `${Math.random() * 100}%`, background: `var(${cores[i % 5]})`,
          animationDelay: `${Math.random() * 0.5}s`, animationDuration: `${1.2 + Math.random() * 0.9}s`,
        }} />
      ))}
    </div>
  );
}

/* ---------- RAIZ ---------- */
const lerHashRedefinir = () => {
  const m = window.location.hash.match(/^#\/redefinir\/([0-9a-f]{64})$/i);
  if (m) window.history.replaceState(null, '', window.location.pathname + window.location.search); // tira o token da barra de endereço
  return m ? m[1].toLowerCase() : null;
};

export default function App() {
  const [sessaoAuthR, setSessaoAuth] = useState(() => {
    try { return JSON.parse(localStorage.getItem('rp-auth')); } catch { return null; }
  });
  const sessaoAuth = SIMULACAO ? null : sessaoAuthR;
  const [tela, setTelaBase] = useState('painel');
  const areaRef = useRef(null);
  const jan = useJanelas(areaRef);
  const mesaRef = useRef(false);
  const setTela = useCallback((t) => { setTelaBase(t); if (mesaRef.current) jan.abrir(t); }, [jan.abrir]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [shell, setShell] = useState(() => { try { return localStorage.getItem('rv_shell') === 'classico' ? 'classico' : 'mesa'; } catch { return 'mesa'; } });
  const trocarShell = (v) => { setShell(v); try { localStorage.setItem('rv_shell', v); } catch { /* sem storage */ } };
  const [largo, setLargo] = useState(() => document.documentElement.dataset.layout === 'largo');
  useEffect(() => {
    const ler = () => setLargo(document.documentElement.dataset.layout === 'largo');
    window.addEventListener('resize', ler); const t = setTimeout(ler, 50); return () => { window.removeEventListener('resize', ler); clearTimeout(t); };
  }, []);
  const [estacaoIA, setEstacaoIA] = useState(null);   // estação escolhida na lista para praticar com o paciente IA
  const [sala, setSala] = useState(null); // {id, papel}
  const [tokenSenha, setTokenSenha] = useState(lerHashRedefinir);
  const [aviso, setAviso] = useState('');
  const [analiseId, setAnaliseId] = useState(null); // execução cujo painel de análise está aberto
  const [sugestao, setSugestao] = useState(null); // estação sugerida pela trilha de estudo para a próxima sala
  const [comando, setComando] = useState(null); // pedido vindo do menu da versão desktop: { tela, aba }
  const [instalado, setInstalado] = useState(SIMULACAO ? true : null); // null = descobrindo
  // início de cada sessão: trilha guiada ou plataforma (a escolha vale até fechar a aba)
  const [escolheu, setEscolheu] = useState(() => { try { return sessionStorage.getItem('rv_modo_ok') === '1'; } catch { return false; } });
  const marcarEscolha = () => { setEscolheu(true); try { sessionStorage.setItem('rv_modo_ok', '1'); } catch { /* sem storage */ } };
  const [dispositivo, setDispositivo] = useState(() => document.documentElement.dataset.dispositivo || 'desktop');
  useEffect(() => {
    const ler = () => setDispositivo(document.documentElement.dataset.dispositivo || 'desktop'); // dispositivo.js atualiza ao redimensionar
    window.addEventListener('resize', ler); return () => window.removeEventListener('resize', ler);
  }, []);

  // versão desktop (Electron): os itens do menu nativo pedem uma tela; no navegador comum isso não existe
  const [chaveCiclos, setChaveCiclos] = useState(0);
  const [menuModo, setMenuModo] = useState(() => { try { const v = localStorage.getItem('rv_menu_modo'); return ['cheio', 'icones', 'oculto'].includes(v) ? v : (localStorage.getItem('rv_menu_oculto') === '1' ? 'oculto' : 'cheio'); } catch { return 'cheio'; } });
  const menuOculto = menuModo === 'oculto';
  const trocarMenu = (m) => { setMenuModo(m); try { localStorage.setItem('rv_menu_modo', m); } catch { /* sem storage */ } };
  useEffect(() => window.revalidaDesktop?.aoComando?.((c) => {
    if (c?.tela === 'estacoes') { setComando({ ...c, n: Date.now() }); setTela('estacoes'); }
    else if (c?.tela === 'catalogo') { setComando({ tela: 'estacoes', aba: c.aba === 'temas' ? 'temas' : c.aba === 'importar' ? 'importar' : 'catalogo', n: Date.now() }); setTela('estacoes'); }   // o catálogo agora é uma aba de Estações
    else if (c?.tela === 'estudo') { setComando({ ...c, n: Date.now() }); setTela('estudo'); }
    else if (c?.tela === 'ciclos') setTela('ciclos');
  }), []);

  useEffect(() => {
    if (SIMULACAO) return;
    fetch('/api/instalacao/estado').then((r) => r.json()).then((d) => setInstalado(d.instalado !== false)).catch(() => setInstalado(true));
  }, []);

  const guardar = (r) => { localStorage.setItem('rp-auth', JSON.stringify(r)); setSessaoAuth(r); };
  const entrar = (r) => { guardar(r); setTela('painel'); setAviso(''); };
  const abrirAnalise = (id) => { setAnaliseId(id); setTela('analise'); };
  const sair = (motivo = '') => { chamada.sair(); bloco.limpar(); try { sessionStorage.removeItem('rv_modo_ok'); } catch { /* sem storage */ } setEscolheu(false); localStorage.removeItem('rp-auth'); setSessaoAuth(null); setSala(null); setTela('entrar'); setAviso(motivo); };
  const abrirSala = (id, papel) => { setSala({ id, papel }); setTela('sala'); };
  // atalho direto que o Epi oferece: abre a tela (e a aba, quando houver)
  const irParaEpi = (t, aba) => { if (aba) setComando({ tela: t, aba, n: Date.now() }); setTela(t); };
  const abrirSalaCiclos = (id) => { try { sessionStorage.setItem('rv_sala', id); } catch { /* sem storage */ } setChaveCiclos((k) => k + 1); setTela('ciclos'); };

  useEffect(() => {
    const aoCair = () => sair('Sua sessão terminou. Entre novamente.');
    const aoHash = () => { const t = lerHashRedefinir(); if (t) setTokenSenha(t); };
    window.addEventListener('rp-401', aoCair);
    window.addEventListener('hashchange', aoHash);
    return () => { window.removeEventListener('rp-401', aoCair); window.removeEventListener('hashchange', aoHash); };
  }, []);

  // a tela de carregamento sai quando a primeira tela estiver completa. O painel avisa sozinho (aoCarregar);
  // qualquer outra primeira tela (login, instalador, redefinição…) está completa assim que o estado da instalação é conhecido.
  const primeiraTelaCompleta = instalado !== null && (!instalado || !sessaoAuth || tokenSenha || tela !== 'painel');
  useEffect(() => { if (primeiraTelaCompleta) window.__boot?.pronto(); }, [primeiraTelaCompleta]);

  const papelApp = sessaoAuth?.usuario?.papel_app;
  const mesaOn = shell === 'mesa' && largo && instalado === true && !!sessaoAuth && !tokenSenha;
  mesaRef.current = mesaOn;
  const mesaEstado = useEstadoMesa(api, sessaoAuth?.token);
  const avisos = useAvisos(api, sessaoAuth?.token, mesaOn);
  const abriuInicio = useRef(false);
  useEffect(() => { if (mesaOn && escolheu && !abriuInicio.current) { abriuInicio.current = true; jan.abrir(tela === 'painel' ? 'painel' : tela); } if (!sessaoAuth) abriuInicio.current = false; }, [mesaOn, escolheu, sessaoAuth]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (mesaOn && jan.topo && jan.topo !== tela) setTelaBase(jan.topo); }, [mesaOn, jan.topo]);   // eslint-disable-line react-hooks/exhaustive-deps
  const abrirFavorito = (f, modo) => {
    if (f.tipo === 'tela') setTela(f.ref);
    else if (f.tipo === 'estacao') {
      if (modo === 'sala') { setSugestao(f.ref); setChaveCiclos((k) => k + 1); setTela('ciclos'); } else { setEstacaoIA(f.ref); setTela('solo'); }
    } else { setComando({ tela: 'estudo', aba: 'cartoes', tema: f.ref, n: Date.now() }); setTela('estudo'); }
  };
  const favoritarEstacao = (e) => mesaEstado.salvar((st) => (st.favoritos.some((f) => f.tipo === 'estacao' && f.ref === e.id) || st.favoritos.length >= 60 ? st : { ...st, favoritos: [...st.favoritos, { tipo: 'estacao', ref: e.id, rotulo: e.titulo, x: 0, y: 0 }] }));
  const ehAdminApp = ['admin', 'root'].includes(papelApp);   // a fila de revisão de estações agora fica em Estações → Em revisão

  const telaAuth = (t, emJanela = false) => {
  if (t === 'sala' && sala) {
    return <TelaSala key={sala.id} sessaoId={sala.id} token={sessaoAuth.token} usuario={sessaoAuth.usuario} aoSair={() => setTela('painel')} />;
  }
  if (t === 'estacoes') {
    return <TelaEstacoes favoritar={mesaOn ? favoritarEstacao : null} token={sessaoAuth.token} usuario={sessaoAuth.usuario} api={api} comando={comando} aoPraticar={(id) => { setSugestao(id); setChaveCiclos((k) => k + 1); setTela('ciclos'); }} aoPraticarIA={(id) => { setEstacaoIA(id); setTela('solo'); }} />;
  }
  if (t === 'ciclos') {
    return <TelaCiclos key={chaveCiclos} token={sessaoAuth.token} usuario={sessaoAuth.usuario} api={api} sugestao={sugestao} aoAnalise={abrirAnalise} aoRevisar={() => { setComando({ tela: 'estudo', aba: 'erros', n: Date.now() }); setTela('estudo'); }} />;
  }
  if (t === 'comunidade') {
    return <TelaComunidade token={sessaoAuth.token} usuario={sessaoAuth.usuario} api={api} aoAbrirSala={abrirSalaCiclos} />;
  }
  if (t === 'solo') {
    return <TelaSolo estacaoInicial={estacaoIA} aoConsumir={() => setEstacaoIA(null)} token={sessaoAuth.token} usuario={sessaoAuth.usuario} api={api} aoPraticarEstacao={(id) => { setSugestao(id); setChaveCiclos((k) => k + 1); setTela('ciclos'); }} />;
  }
  if (t === 'podcast') {
    return <TelaPodcast token={sessaoAuth.token} usuario={sessaoAuth.usuario} api={api} />;
  }
  if (t === 'desempenho') {
    return <TelaDesempenho token={sessaoAuth.token} api={api} />;
  }
  if (t === 'estudo') {
    return <TelaEstudo token={sessaoAuth.token} usuario={sessaoAuth.usuario} api={api} comando={comando} aoAnalise={abrirAnalise} aoPraticar={(id) => { setSugestao(id); setTela('ciclos'); }} />;
  }
  if (t === 'analise' && analiseId) {
    return <TelaAnalise key={analiseId} execId={analiseId} token={sessaoAuth.token} api={api} aoVoltar={() => setTela('painel')}
      aoPraticar={(id) => { setSugestao(id); setTela('ciclos'); }}
      aoCartoes={(tema, aba = 'cartoes') => { setComando({ tela: 'estudo', aba, tema, n: Date.now() }); setTela('estudo'); }}
      aoNovaEstacao={(id) => { setComando({ tela: 'estacoes', abrir: id, nota: 'Estação nova criada pela IA com outra abordagem, dando ênfase aos pontos que você escolheu. Revise tudo antes de publicar.', n: Date.now() }); setTela('estacoes'); }} />;
  }
  if (t === 'conta') {
    return <TelaConta sessaoAuth={sessaoAuth} token={sessaoAuth.token} aoAtualizar={guardar} aoSair={() => sair()} />;
  }
  if (t === 'admin' && ehAdminApp) {
    return <TelaAdmin token={sessaoAuth.token} usuario={sessaoAuth.usuario} />;
  }
  if (emJanela && ['sala', 'analise', 'admin'].includes(t)) return <div className="tela"><p className="sub">Nada para mostrar aqui agora.</p></div>;
  return (
    <TelaPainel usuario={sessaoAuth.usuario} token={sessaoAuth.token} api={api}
      aoPraticar={(id) => { setSugestao(id); setChaveCiclos((k) => k + 1); setTela('ciclos'); }}
      aoPraticarIA={(id) => { setEstacaoIA(id); setTela('solo'); }}
      aoIr={(dest, cmd = {}) => { setComando({ tela: dest, ...cmd, n: Date.now() }); setTela(dest); }}
      aoAbrirSala={abrirSalaCiclos} aoAbrirSalaAntiga={abrirSala} aoAnalise={abrirAnalise} aoCarregar={() => window.__boot?.pronto()} widgets={emJanela} />
  );
  };

  let conteudo;
  if (instalado === null) {
    conteudo = <div className="tela"><p className="sub">Carregando…</p></div>;
  } else if (instalado === false && !tokenSenha) {
    conteudo = <Instalador aoConcluir={() => { setInstalado(true); setAviso('Instalação concluída! Entre com a conta de administrador.'); }} />;
  } else if (tokenSenha) {
    conteudo = <TelaRedefinir token={tokenSenha}
      aoConcluir={(m) => { setTokenSenha(null); sair(m); }}
      aoCancelar={() => setTokenSenha(null)} />;
  } else if (!sessaoAuth) {
    conteudo = <TelaEntrar aoEntrar={entrar} aviso={aviso} />;
  } else {
    conteudo = telaAuth(tela);
  }
  const sobrepostos = (<>
    {instalado && sessaoAuth && !tokenSenha && !escolheu && !sessaoAuth.senhaProvisoria && (
      <EscolhaInicial api={api} token={sessaoAuth.token} nome={sessaoAuth.usuario?.nome} aoPlataforma={marcarEscolha} aoAbrirSala={(id) => { marcarEscolha(); abrirSalaCiclos(id); }} />
    )}
    {instalado && sessaoAuth && !tokenSenha && sessaoAuth.senhaProvisoria && tela !== 'conta' && (
      <button type="button" className="faixa" onClick={() => setTela('conta')}>⚠ Sua senha é provisória. Toque para trocar.</button>
    )}
    {podeTrocarVersao(dispositivo) && <RelogioDeBolso />}
    {instalado && sessaoAuth && !tokenSenha && <ConvitesRecebidos api={api} token={sessaoAuth.token} aoEntrar={(id) => { try { sessionStorage.setItem('rv_sala', id); } catch { /* sem storage */ } setChaveCiclos((k) => k + 1); setTela('ciclos'); }} />}
  </>);
  if (mesaOn) {
    return (
      <Mesa usuario={sessaoAuth.usuario} token={sessaoAuth.token} api={api} jan={jan} estado={mesaEstado.estado} salvar={mesaEstado.salvar} avisos={avisos}
        renderTela={(t) => telaAuth(t, true)} ehAdmin={ehAdminApp} aoFavorito={abrirFavorito} aoSair={() => sair()} aoClassico={() => trocarShell('classico')}
        aoSobrepor={sobrepostos} areaRef={areaRef} temSala={!!sala}>
        <VideoFlutuante aoAbrirSala={() => abrirSalaCiclos(chamada.atual().salaId)} />
        <EpiAssistente mesa pronto={escolheu && !sessaoAuth.senhaProvisoria} tela={jan.topo ?? 'painel'} temPainel={Boolean(jan.topo)} irPara={irParaEpi} api={api} token={sessaoAuth.token} />
      </Mesa>
    );
  }

  return (
    <div className={`app${menuOculto ? ' menu-oculto' : ''}${menuModo === 'icones' ? ' menu-icones' : ''}`}>
      <div className="blobs" aria-hidden="true"><i className="blob b1" /><i className="blob b2" /><i className="blob b3" /><i className="blob b4" /><i className="fundo-bot" /></div>
      {instalado && sessaoAuth && !tokenSenha && !escolheu && !sessaoAuth.senhaProvisoria && (
        <EscolhaInicial api={api} token={sessaoAuth.token} nome={sessaoAuth.usuario?.nome} aoPlataforma={marcarEscolha} aoAbrirSala={(id) => { marcarEscolha(); abrirSalaCiclos(id); }} />
      )}
      {instalado && sessaoAuth && !tokenSenha && sessaoAuth.senhaProvisoria && tela !== 'conta' && (
        <button type="button" className="faixa" onClick={() => setTela('conta')}>⚠ Sua senha é provisória. Toque para trocar.</button>
      )}
      {podeTrocarVersao(dispositivo) && <RelogioDeBolso />}
      {SIMULACAO && <div className="sim-fita" role="status">Modo de simulação · nada é enviado</div>}
      {sessaoAuth && <VideoFlutuante aoAbrirSala={() => abrirSalaCiclos(chamada.atual().salaId)} />}
      {sessaoAuth && instalado && !tokenSenha && <EpiAssistente pronto={escolheu && !sessaoAuth.senhaProvisoria} tela={tela} temPainel={tela !== 'painel'} irPara={irParaEpi} api={api} token={sessaoAuth.token} />}
      {conteudo}
      {instalado && sessaoAuth && !tokenSenha && <ConvitesRecebidos api={api} token={sessaoAuth.token} aoEntrar={(id) => { try { sessionStorage.setItem('rv_sala', id); } catch { /* sem storage */ } setChaveCiclos((k) => k + 1); setTela('ciclos'); }} />}
      {instalado && sessaoAuth && !tokenSenha && (
        <div className="menu-alterna-grupo">
          <button type="button" className="menu-alterna" aria-controls="menu-principal" aria-expanded={!menuOculto} aria-label={menuOculto ? 'Mostrar menu' : 'Ocultar menu'} title={menuOculto ? 'Mostrar menu' : 'Ocultar menu'}
            onClick={() => trocarMenu(menuOculto ? 'cheio' : 'oculto')}><Icone nome="menu" /></button>
          {!menuOculto && <button type="button" className="menu-texto" aria-pressed={menuModo === 'icones'} title={menuModo === 'icones' ? 'Mostrar o texto do menu' : 'Esconder o texto do menu'} aria-label={menuModo === 'icones' ? 'Mostrar o texto do menu' : 'Esconder o texto do menu'}
            onClick={() => trocarMenu(menuModo === 'icones' ? 'cheio' : 'icones')}>{menuModo === 'icones' ? 'Aa' : 'A'}</button>}
        </div>
      )}
      {instalado && sessaoAuth && !tokenSenha && <div className="faixa-marca" aria-hidden="true"><Logo tamanho={34} /><Wordmark /></div>}
      {instalado && sessaoAuth && !tokenSenha && (
        <nav className="nav" id="menu-principal" aria-label="Navegação" hidden={menuOculto}>
          <span className="marca nav-marca"><Logo tamanho={menuModo === 'icones' ? 44 : 88} />{menuModo !== 'icones' && <Wordmark />}</span>
          <ZoomTela />
          <button type="button" data-tela="painel" aria-current={tela === 'painel' ? 'page' : undefined} onClick={() => setTela('painel')}><span className="ni" aria-hidden="true"><Icone nome="inicio" /></span>Início</button>
          {GRUPOS.map((g) => (
            <div key={g.id} className="nav-grupo" role="group" aria-label={g.nome} style={{ '--gcor': g.cor }}>
              <p className="nav-grupo-tit" aria-hidden="true">{g.nome}</p>
              {g.telas.filter((t) => !['notas', 'notificacoes'].includes(t) && (t !== 'admin' || ehAdminApp)).map((t) => (
                <button key={t} type="button" data-tela={t} aria-current={tela === t ? 'page' : undefined} disabled={t === 'sala' && !sala}
                  onClick={() => (t !== 'sala' || sala) && setTela(t)} style={t === 'sala' && !sala ? { opacity: .4 } : undefined} title={RESUMO[t]}>
                  <span className="ni" aria-hidden="true"><Icone nome={TELAS[t][1]} /></span>{TELAS[t][0]}
                </button>))}
            </div>
          ))}
          {largo && <button type="button" data-testid="modo-mesa" onClick={() => trocarShell('mesa')}><span className="ni" aria-hidden="true"><Icone nome="mesa" /></span>Modo mesa</button>}
          <button type="button" onClick={() => sair()}><span className="ni" aria-hidden="true"><Icone nome="sair" /></span>Sair</button>
                </nav>
      )}
    </div>
  );
}
