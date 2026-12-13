// Botão de ação padrão: um ladrilho quadrado, sempre do mesmo tamanho, com o ícone ilustrado em 3D (anima ao passar o
// mouse ou focar). O nome não fica escrito no botão: aparece num balãozinho discreto, com uma seta apontando o botão,
// ao passar o mouse ou focar pelo teclado (em telas de toque, o nome fica sempre visível embaixo, pequeno).
//   <BotaoIcone icone="varinha" rotulo="Gerar e praticar" dica="A IA cria uma estação nova…" onClick={…} destaque />
// ocupado: anel girando em volta e o texto de andamento no balão (e lido por leitores de tela).
import React, { forwardRef, useId } from 'react';
import { Icone } from './Icones.jsx';

const BotaoIcone = forwardRef(function BotaoIcone({ icone, rotulo, dica, ocupado = false, textoOcupado, destaque = false, tamanho = 'm', lado = 'cima', className = '', ...resto }, ref) {
  const id = useId();
  const nome = ocupado && textoOcupado ? textoOcupado : rotulo;
  return (
    <span className={`bi-caixa bi-${tamanho} bi-lado-${lado}${ocupado ? ' bi-ocupado' : ''} ${className}`}>
      <button ref={ref} type="button" className={`bi${destaque ? ' bi-destaque' : ''}`} aria-label={nome} aria-describedby={dica ? id : undefined} aria-busy={ocupado || undefined} {...resto}>
        <span className="bi-ic"><Icone nome={icone} /></span><span className="bi-sr">{nome}</span>
      </button>
      <span className="bi-dica" role="tooltip" id={id}>
        <b>{nome}</b>{dica && !ocupado && <small>{dica}</small>}
      </span>
      <span className="bi-nome" aria-hidden="true">{nome}</span>
    </span>
  );
});
export default BotaoIcone;

/** Fileira de botões de ação, centralizada e com o mesmo espaçamento. */
export const FilaBotoes = ({ children, className = '', ...resto }) => <div className={`bi-fila ${className}`} {...resto}>{children}</div>;
