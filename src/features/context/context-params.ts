/**
 * Nomes dos parâmetros de URL do contexto de trabalho (PP-98) — a única
 * fonte, usada tanto por quem os lê/escreve (`WorkContextProvider`) quanto
 * por quem monta links com eles sem passar pelo provider (`contextHref`).
 * Dois lugares escrevendo o mesmo literal à mão divergem em silêncio: um
 * rename de um lado vira um parâmetro que o outro lado não lê, e o contexto
 * se perde na navegação sem nenhum erro.
 */
export const COMPANY_PARAM = 'empresa'
export const UNIT_PARAM = 'sala'
export const PERIOD_PARAM = 'periodo'
