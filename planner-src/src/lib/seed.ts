import type { AppState, ShoppingList } from './types';
import { DEFAULT_TEMPLATES } from './choreTemplates';
import { DEFAULT_CONSCIOUS_SETTINGS } from './conscious-buying';

import { newUuid } from './uuid';

/** Id novo: UUID v4 (o banco só aceita uuid — ver src/lib/uuid.ts). */
export function uid(): string {
  return newUuid();
}

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function nowTime(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const DEFAULT_SHOPPING_LISTS: ShoppingList[] = [
  { id: 'mercado', name: 'Mercado', icon: 'cart', isCustom: false, createdAt: new Date().toISOString() },
  { id: 'farmacia', name: 'Farmácia', icon: 'pharmacy', isCustom: false, createdAt: new Date().toISOString() },
  { id: 'quitanda', name: 'Quitanda', icon: 'produce', isCustom: false, createdAt: new Date().toISOString() },
  { id: 'limpeza', name: 'Limpeza', icon: 'cleaning', isCustom: false, createdAt: new Date().toISOString() },
];

export function seedState(): AppState {
  return {
    currentPerson: 'marcos',
    // Guia de primeira vez (P2-11): pendente até o casal concluir ou pular.
    guide: { status: 'pending' },
    // Tarefas de exemplo são tarefas de verdade — nunca hábitos. Hábitos
    // vivem em `habits` (tela Hábitos, com marcação por dia); semear o
    // mesmo nome aqui e lá duplicava o item em Hábitos, Tarefas e Hoje
    // (P1-7). A migração em privacy.ts tira as cópias de dados salvos.
    tasks: [
      // isSeed: o guia (P2-11) só conta tarefa adicionada pelo casal.
      { id: uid(), title: 'Agendar revisão do carro', owner: 'ambos', done: false, priority: 'media', createdAt: new Date().toISOString(), isSeed: true },
      { id: uid(), title: 'Trocar o filtro do bebedouro', owner: 'marcos', done: false, priority: 'baixa', createdAt: new Date().toISOString(), isSeed: true },
    ],
    events: [
      { id: uid(), title: 'Consulta com a ginecologista', date: todayISO(), time: '15:00', kind: 'consulta', owner: 'rhayanne', remindMinutesBefore: 60 },
    ],
    habits: [
      { id: uid(), name: 'Treino', owner: 'marcos', targetPerWeek: 3, color: '#2563EB' },
      { id: uid(), name: 'Beber 2L de água', owner: 'marcos', targetPerWeek: 7, color: '#0EA5E9' },
      { id: uid(), name: 'Ler 10 páginas', owner: 'rhayanne', targetPerWeek: 5, color: '#E85D75' },
    ],
    habitLogs: [],
    goals: [
      {
        id: uid(),
        title: 'Guardar para o Réveillon',
        owner: 'ambos',
        year: 2027,
        steps: [
          { id: uid(), title: 'Definir o valor total do casal', done: true },
          { id: uid(), title: 'Separar R$ 100 por semana', done: false },
          { id: uid(), title: 'Confirmar o lugar até novembro', date: '2026-11-30', done: false },
        ],
      },
    ],
    bills: [
      // Conta de exemplo de verdade, com valor: conta sem valor (o antigo
      // "Aluguel R$ 0,00") não é conta — não aparece na lista nem no total.
      { id: uid(), name: 'Internet', amount: 129.9, dueDay: 15, payer: 'rhayanne', paidMonths: [] },
    ],
    healthLogs: [],
    notes: [],
    templates: DEFAULT_TEMPLATES,
    activeRun: null,
    history: [],
    shoppingLists: DEFAULT_SHOPPING_LISTS,
    shoppingItems: [],
    purchases: [],
    pantry: [],
    wishlist: [],
    priceHistory: [],
    conscious: { ...DEFAULT_CONSCIOUS_SETTINGS, cofrinho: { ...DEFAULT_CONSCIOUS_SETTINGS.cofrinho, contributions: [] } },
  };
}
