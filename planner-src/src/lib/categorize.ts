/**
 * Categorização local de produtos — primeira tentativa, sem IA e sem custo.
 *
 * Regra da tela de Compras (melhoria pedida pelo Marcos sobre o app do
 * Gemini): NÃO há lista suspensa ao lado do campo do produto.
 * - Se uma aba de lista está aberta (ex.: Quitanda), o item vai para ela.
 * - Se está na visão "Todas", o dicionário abaixo decide (Dorflex →
 *   Farmácia, maçã → Quitanda, sabão → Limpeza). Se não houver match,
 *   vai para Mercado e a IA só é chamada quando o casal pedir
 *   (gerador do mês, métrica 2) — nunca para cada item digitado.
 *
 * O dicionário é propositalmente pequeno e em português; o app aprende
 * com o histórico do casal (ver pantry.ts / store: um produto que o
 * casal sempre compra numa lista passa a ser categorizado nela).
 */
import type { ShoppingListId } from './types';

const DICT: Array<{ list: ShoppingListId; words: string[] }> = [
  {
    list: 'farmacia',
    words: ['dorflex', 'dipirona', 'paracetamol', 'ibuprofeno', 'remédio', 'remedio', 'vitamina', 'xarope', 'antitérmico', 'antitermico', 'pomada', 'curativo', 'band-aid', 'protetor solar', 'shampoo', 'condicionador', 'sabonete', 'escova de dente', 'pasta de dente', 'desodorante', 'fralda'],
  },
  {
    list: 'quitanda',
    words: ['maçã', 'maca', 'banana', 'laranja', 'limão', 'limao', 'tomate', 'cebola', 'alho', 'batata', 'cenoura', 'alface', 'couve', 'abacaxi', 'mamão', 'mamao', 'uva', 'morango', 'abacate', 'pimentão', 'pimentao', 'pepino', 'beterraba', 'mandioca', 'abóbora', 'abobora'],
  },
  {
    list: 'limpeza',
    words: ['sabão', 'sabao', 'detergente', 'água sanitária', 'agua sanitaria', 'desinfetante', 'amaciante', 'alvejante', 'esponja', 'vassoura', 'rodo', 'pano de chão', 'pano de chao', 'saco de lixo', 'lustra', 'limpa vidro', 'álcool', 'alcool'],
  },
  {
    list: 'mercado',
    words: ['arroz', 'feijão', 'feijao', 'leite', 'pão', 'pao', 'café', 'cafe', 'açúcar', 'acucar', 'sal', 'óleo', 'oleo', 'azeite', 'macarrão', 'macarrao', 'farinha', 'ovo', 'queijo', 'presunto', 'manteiga', 'margarina', 'frango', 'carne', 'peixe', 'iogurte', 'biscoito', 'chocolate', 'suco', 'refrigerante', 'água', 'agua'],
  },
];

function norm(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function categorizeLocal(name: string): ShoppingListId | null {
  const n = norm(name);
  for (const entry of DICT) {
    if (entry.words.some((w) => n.includes(norm(w)))) return entry.list;
  }
  return null;
}

/** Sugestões complementares do gerador (métrica 2): pares que costumam
 *  ir juntos na compra do casal. É uma heurística local e transparente —
 *  não é uma IA dizendo que "sabe" o que o casal precisa. */
export const COMPLEMENT_PAIRS: Record<string, string[]> = {
  macarrao: ['molho de tomate', 'queijo ralado'],
  arroz: ['feijão'],
  feijao: ['arroz'],
  cafe: ['açúcar', 'leite'],
  pao: ['manteiga', 'queijo'],
  frango: ['arroz', 'batata'],
  sabao: ['amaciante'],
};
