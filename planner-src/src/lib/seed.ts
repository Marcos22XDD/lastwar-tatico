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
  // Sem dados inventados (refino 22/12): o app abre vazio e elegante,
  // com o guia de primeira vez apontando a primeira ação. Só nascem
  // os templates do Bastão e as listas padrão de compras — estrutura,
  // não dado do casal. Quem já tinha o seed antigo salvo perde os
  // exemplos na migração (purgeSeedExamples em privacy.ts).
  return {
    currentPerson: 'marcos',
    guide: { status: 'pending' },
    tasks: [],
    events: [],
    habits: [],
    habitLogs: [],
    goals: [],
    bills: [],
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
