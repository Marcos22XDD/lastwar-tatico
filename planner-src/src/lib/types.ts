/** Tipos do Planner do Casal (Expo). UI e mensagens em português.
 * Portado do app Next.js (planner-do-casal-app/src/lib/types.ts),
 * com os campos de privacidade ("Só meu") e o módulo Compras. */

export type PersonId = 'marcos' | 'rhayanne';

/** "Para quem é?" — o ÚNICO campo de destinação de tarefas, eventos e metas. */
export type Assignee = PersonId | 'ambos';

export const PEOPLE: Record<PersonId, { name: string; short: string; color: string }> = {
  marcos: { name: 'Marcos', short: 'M', color: '#2563EB' },
  rhayanne: { name: 'Rhayanne', short: 'R', color: '#E85D75' },
};

export type Priority = 'baixa' | 'media' | 'alta';

/**
 * "Só meu": quando isPrivate é true, o item pertence a UM perfil e NUNCA
 * é sincronizado nem exibido para o outro parceiro. Regra aplicada em
 * três lugares: flag no dado, filtro no cliente (store) e RLS no banco
 * (migrations 0002 e 0005). Saúde e notas são privadas por padrão; tarefas,
 * hábitos, eventos e metas usam o `owner` ("Para quem é?") para decidir
 * quem vê: 'ambos' aparece para os dois, 'marcos'/'rhayanne' só para um.
 * `isPrivate` é ortogonal e vence sobre o `owner` (ver src/lib/privacy.ts).
 */
export interface PrivateFields {
  /** Dono do item privado. Obrigatório quando isPrivate=true. */
  privateOwner?: PersonId;
  isPrivate?: boolean;
}

export interface Task extends PrivateFields {
  id: string;
  title: string;
  owner: Assignee;
  done: boolean;
  dueDate?: string; // YYYY-MM-DD
  priority: Priority;
  createdAt: string;
  updatedAt?: string;
  /** true só nas tarefas de exemplo do seed. O guia de primeira vez
   *  (P2-11) usa isto para saber se o casal já adicionou uma tarefa de
   *  verdade — sem ele, as 2 tarefas de exemplo contariam como progresso. */
  isSeed?: boolean;
}

export interface CalendarEvent extends PrivateFields {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time?: string; // HH:MM
  kind: 'consulta' | 'prazo' | 'aniversario' | 'outro';
  owner: Assignee;
  notes?: string;
  remindMinutesBefore: number;
  updatedAt?: string;
}

export interface Habit extends PrivateFields {
  id: string;
  name: string;
  owner: PersonId;
  targetPerWeek: number;
  color: string;
  updatedAt?: string;
}

export interface HabitLog {
  habitId: string;
  date: string; // YYYY-MM-DD
}

export interface GoalStep {
  id: string;
  title: string;
  /** Prazo do passo, ISO AAAA-MM-DD. Sem data, não há vencimento
   *  (o passo fica só pendente) — ver isOverdueStep em dates.ts. */
  date?: string;
  done: boolean;
}

export interface Goal extends PrivateFields {
  id: string;
  title: string;
  owner: Assignee;
  year: number;
  steps: GoalStep[];
  updatedAt?: string;
}

export interface Bill extends PrivateFields {
  id: string;
  name: string;
  amount: number; // em reais
  dueDay: number; // dia do mês 1..31
  payer: PersonId;
  paidMonths: string[]; // "2026-12"
  updatedAt?: string;
}

/** Saúde é SEMPRE privada: nunca vai para o outro parceiro. */
export interface HealthLog {
  id: string;
  person: PersonId;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  systolic?: number;
  diastolic?: number;
  feeling: 'bem' | 'ok' | 'tonta' | 'cansada' | 'mal';
  note?: string;
}

/** Anotações: privadas por padrão (decisão do casal). */
export interface Note {
  id: string;
  person: PersonId;
  title: string;
  body: string;
  isPrivate: boolean;
  createdAt: string;
  updatedAt?: string;
}

/** ——— Passa o Bastão ——— */

export interface ChoreTemplateStep {
  id: string;
  title: string;
  durationMin: number;
  waitAfterPreviousMin: number;
  /** Etapa privada ("Só meu"): o título nunca aparece em notificação. */
  isPrivate?: boolean;
}

export interface ChoreTemplate {
  id: string;
  name: string;
  steps: ChoreTemplateStep[];
}

export type ChoreStepStatus = 'waiting' | 'running' | 'paused' | 'ringing' | 'done' | 'cancelled';

export interface ChoreStepRun {
  id: string;
  templateStepId: string;
  title: string;
  status: ChoreStepStatus;
  holder: PersonId;
  endsAt?: string;
  remainingMs?: number;
  handoffs: number;
  doneBy?: PersonId;
  doneAt?: string;
  /** Copiado do template na criação do run: etapa privada nunca vaza em notificação. */
  isPrivate?: boolean;
}

export interface ChoreRun {
  id: string;
  templateId: string;
  templateName: string;
  startedAt: string;
  steps: ChoreStepRun[];
  urgent: boolean;
  cancelled: boolean;
}

export interface ChoreHistoryEntry {
  id: string;
  date: string;
  title: string;
  doneBy: PersonId;
  handoffs: number;
}

/** ——— Compras ——— */

export type ShoppingListId = string; // 'mercado' | 'farmacia' | 'quitanda' | 'limpeza' | custom
export type Unit = 'kg' | 'g' | 'L' | 'ml' | 'mg' | 'un';

export interface ShoppingList {
  id: string;
  name: string;
  icon: string; // id do ícone da lista (ex. 'cart'); emojis antigos salvos no aparelho ainda são aceites e mapeados em resolveListIcon
  isCustom: boolean;
  createdAt: string;
}

export interface ShoppingItem {
  id: string;
  listId: string;
  name: string;
  qty?: number;
  unit?: Unit;
  price?: number; // preço pago / estimado, em reais
  store?: string; // onde foi comprado
  bought: boolean;
  boughtAt?: string; // YYYY-MM-DD
  month: string; // "2026-12" — mês da lista
  createdAt: string;
  updatedAt?: string;
  /** Essencial (remédio, básico da casa, reparo urgente) — nunca conta como "coisinha". */
  essential?: boolean;
}

export interface PurchaseRecord {
  id: string;
  itemName: string;
  listId: string;
  qty?: number;
  unit?: Unit;
  price?: number;
  store?: string;
  date: string; // YYYY-MM-DD
  /** Essencial — nunca conta como "coisinha" no detector. */
  essential?: boolean;
}

export interface PantryItem {
  id: string;
  name: string;
  listId: string;
  qty?: number;
  unit?: Unit;
  /** Dias estimados que o produto dura em casa (aprendido do histórico).
   *  null = sem dados suficientes (menos de 2 compras) — nunca inventar. */
  cycleDays: number | null;
  lastBoughtAt: string; // YYYY-MM-DD
  /** Data em que o app perguntou "ainda tem?" pela última vez. */
  lastAskedAt?: string;
  dismissedUntil?: string; // YYYY-MM-DD — "ainda temos" adia 7 dias
}

export type WishlistSource = 'mercado-livre' | 'shopee' | 'amazon' | 'magalu' | 'ifood' | 'outro';

export interface WishlistItem extends PrivateFields {
  id: string;
  name: string;
  targetPrice?: number; // preço-alvo do casal
  averagePrice?: number; // média calculada do histórico de preços
  lowestPrice?: number;
  lowestStore?: string;
  /** Link da oferta — aberto só quando o casal toca em "Ir para Oferta". */
  offerUrl?: string;
  source?: WishlistSource;
  /** true quando o preço atual está abaixo da média ou do alvo. */
  belowAverage?: boolean;
  lastCheckedAt?: string;
  createdAt: string;
  /** ——— Compra Consciente ——— */
  /** Motivo anotado na hora de desejar ("para o home office", "presente"). */
  reason?: string;
  /** "O que te fisgou?" — gatilho que despertou a vontade (opcional, ver positive.ts). */
  trigger?: import('./positive').TriggerId;
  /** Valor já jogado no cofrinho ao desistir (evita contar duas vezes). */
  movedToCofrinho?: boolean;
  status: import('./conscious-buying').WishlistStatus;
  /** Fim do resfriamento (ISO). Calculado na criação, pela técnica ativa. */
  coolingEndsAt?: string;
  /** Respostas do checklist PIPA (inspirado em Nádia Pace — ver conscious-buying.ts). */
  pipa?: import('./conscious-buying').PipaAnswers;
  /** Quem já tocou em "concordo" (aprovação em dupla). */
  approvals?: PersonId[];
  /** Quando foi liberado / comprado / desistiu (ISO, para o resumo do mês). */
  decidedAt?: string;
}

export interface PricePoint {
  id: string;
  wishlistId: string;
  price: number;
  store: string;
  checkedAt: string; // ISO
}

/** ——— Guia de primeira vez (P2-11) ——— */

/** 'pending' = nunca concluído nem pulado; 'done'/'skipped' nunca mais aparece. */
export type GuideStatus = 'pending' | 'done' | 'skipped';

export interface GuideState {
  status: GuideStatus;
}

export interface AppState {
  currentPerson: PersonId;
  /** Guia de primeira vez (P2-11): 3 passos até a primeira vitória. */
  guide: GuideState;
  tasks: Task[];
  events: CalendarEvent[];
  habits: Habit[];
  habitLogs: HabitLog[];
  goals: Goal[];
  bills: Bill[];
  healthLogs: HealthLog[];
  notes: Note[];
  templates: ChoreTemplate[];
  activeRun: ChoreRun | null;
  history: ChoreHistoryEntry[];
  // Compras
  shoppingLists: ShoppingList[];
  shoppingItems: ShoppingItem[];
  purchases: PurchaseRecord[];
  pantry: PantryItem[];
  wishlist: WishlistItem[];
  priceHistory: PricePoint[];
  /** Compra Consciente: técnica ativa, limites, cofrinho, teto de coisinhas. */
  conscious: import('./conscious-buying').ConsciousSettings;
}
