import { describe, expect, it } from 'vitest';
import { scheduleForStep, isOverdue, isRinging, formatCountdown, GRACE_MINUTES, effectiveNotificationTimes, passRescheduleTimes } from './alarm';
import { buildHandoffContent, buildRingContent, isBastaoNotificationData, type StepNotificationContent } from './notificationContent';
import { categorizeLocal } from './categorize';
import { estimateCycleDays, isNearEnd, migratePantry, updatePantryOnPurchase } from './pantry';
import { isBillAmountValid, migrateBills } from './bills';
import { averagePrice, isBelowAverage } from './pricing';
import { generateMonthList, latestPurchasePerProduct, normalizeProductName } from './shopping';
import {
  buildMonthSummary, canRelease, cofrinhoProgress, coolingEndsAt, coolingHoursFor,
  DEFAULT_CONSCIOUS_SETTINGS, detectCoisinhas, emptyPipa, isCoolingDone,
  previousMonth, savedByGivingUp, verdictFor,
  type ConsciousSettings,
} from './conscious-buying';
import type { PantryItem, PurchaseRecord, WishlistItem } from './types';
import type { Bill } from './types';
import {
  effectiveOwner, effectivePrivateOwner, filterVisible, isVisibleTo,
  migrateHabit, migrateHabitTasks, migrateStoredState, migrateTask, normalizeAssignee,
  normalizeHabitOwner, normalizeTitle,
} from './privacy';
import type { Habit, HabitLog, Task } from './types';
import { seedState, todayISO } from './seed';
import {
  buildVictories, buildWeeklySummary, consciousDecisionsInWindow, countTriggers,
  habitsDoneInWindow, milestonesHit, movedToCofrinhoTotal, nextMilestone,
  nextUnlock, savedByGivingUpInWindow, savingProgress, triggerLabel, victoryPot,
} from './positive';
import { parseIntegerInput, parseMoneyInput, parseOptionalMoney, validateConsciousDraft, type ConsciousDraftInput } from './settings-validation';
import { formatDateBR, isOverdueStep, isValidISODate, migrateGoalStepDates, overdueSteps, parseDateInput } from './dates';
import { guideProgress, hasUserData, isGuideComplete, nextGuideStep } from './first-run-guide';
import type { Goal } from './types';

function wish(over: Partial<WishlistItem> = {}): WishlistItem {
  return {
    id: 'w', name: 'Airfryer', createdAt: '2026-12-01T10:00:00',
    status: 'resfriando', coolingEndsAt: '2026-12-08T10:00:00',
    pipa: emptyPipa(), approvals: [], ...over,
  };
}

describe('alarme do Bastão', () => {
  it('tolerância é 5 min, ou 0 se urgente', () => {
    const start = new Date('2026-12-07T10:00:00');
    const normal = scheduleForStep({ runId: 'r', stepIndex: 0, startsAt: start, durationMin: 40, urgent: false });
    expect(normal.handoffAt.getTime() - normal.ringAt.getTime()).toBe(GRACE_MINUTES * 60_000);
    const urgent = scheduleForStep({ runId: 'r', stepIndex: 0, startsAt: start, durationMin: 40, urgent: true });
    expect(urgent.handoffAt.getTime()).toBe(urgent.ringAt.getTime());
  });
  it('ringing dentro da tolerância, overdue depois dela', () => {
    const s = scheduleForStep({ runId: 'r', stepIndex: 0, startsAt: new Date('2026-12-07T10:00:00'), durationMin: 10, urgent: false });
    expect(isRinging(s, new Date('2026-12-07T10:12:00'))).toBe(true);
    expect(isOverdue(s, new Date('2026-12-07T10:12:00'))).toBe(false);
    expect(isOverdue(s, new Date('2026-12-07T10:16:00'))).toBe(true);
  });
  it('formatCountdown', () => {
    expect(formatCountdown(90_000)).toBe('01:30');
    expect(formatCountdown(3_660_000)).toBe('1:01:00');
  });
});

describe('categorização local', () => {
  it('Dorflex vai para farmácia, maçã para quitanda, sabão para limpeza', () => {
    expect(categorizeLocal('Dorflex')).toBe('farmacia');
    expect(categorizeLocal('maçã fuji')).toBe('quitanda');
    expect(categorizeLocal('sabão em pó')).toBe('limpeza');
  });
  it('produto desconhecido não inventa lista', () => {
    expect(categorizeLocal('coisa esquisita xyz')).toBeNull();
  });
});

describe('despensa', () => {
  it('estima o ciclo pela média dos intervalos', () => {
    const purchases: PurchaseRecord[] = [
      { id: '1', itemName: 'Sabão', listId: 'limpeza', date: '2026-10-01' },
      { id: '2', itemName: 'Sabão', listId: 'limpeza', date: '2026-10-31' },
      { id: '3', itemName: 'Sabão', listId: 'limpeza', date: '2026-11-30' },
    ];
    expect(estimateCycleDays(purchases)).toBe(30);
  });
  it('pergunta aos 80% do ciclo', () => {
    const item: PantryItem = { id: 'p', name: 'Sabão', listId: 'limpeza', cycleDays: 30, lastBoughtAt: '2026-12-01' };
    expect(isNearEnd(item, '2026-12-20')).toBe(false); // 19 dias < 24
    expect(isNearEnd(item, '2026-12-26')).toBe(true); // 25 dias >= 24
  });
});

describe('preço', () => {
  it('média dos últimos 30 dias', () => {
    const now = new Date('2026-12-07T12:00:00');
    expect(averagePrice([
      { id: '1', wishlistId: 'w', price: 100, store: 'ML', checkedAt: '2026-12-01T00:00:00' },
      { id: '2', wishlistId: 'w', price: 200, store: 'ML', checkedAt: '2026-12-06T00:00:00' },
      { id: '3', wishlistId: 'w', price: 999, store: 'ML', checkedAt: '2026-10-01T00:00:00' },
    ], now)).toBe(150);
  });
  it('abaixo da média ou do alvo', () => {
    expect(isBelowAverage({ id: 'w', name: 'Airfryer', status: 'resfriando', averagePrice: 500, lowestPrice: 450, createdAt: '' })).toBe(true);
    expect(isBelowAverage({ id: 'w', name: 'TV', status: 'resfriando', averagePrice: 2000, lowestPrice: 2100, targetPrice: 1900, createdAt: '' })).toBe(false);
  });
});

describe('gerador da lista do mês', () => {
  it('métrica 1 puxa só as listas escolhidas', () => {
    const purchases: PurchaseRecord[] = [
      { id: '1', itemName: 'Arroz', listId: 'mercado', date: '2026-11-15' },
      { id: '2', itemName: 'Dorflex', listId: 'farmacia', date: '2026-11-15' },
    ];
    const p = generateMonthList({ metric: 'nossas-listas', selectedLists: ['mercado'], purchases });
    expect(p.items.map((i) => i.name)).toEqual(['Arroz']);
  });
  it('métrica 2 essencial exige 2+ compras', () => {
    const purchases: PurchaseRecord[] = [
      { id: '1', itemName: 'Arroz', listId: 'mercado', date: '2026-10-15' },
      { id: '2', itemName: 'Arroz', listId: 'mercado', date: '2026-11-15' },
      { id: '3', itemName: 'Azeite', listId: 'mercado', date: '2026-11-15' },
    ];
    const p = generateMonthList({ metric: 'ia', type: 'essencial', purchases });
    expect(p.items.map((i) => i.name)).toContain('Arroz');
    expect(p.items.map((i) => i.name)).not.toContain('Azeite');
  });
});

describe('compra consciente — resfriamento', () => {
  const base: ConsciousSettings = DEFAULT_CONSCIOUS_SETTINGS;
  it('padrão é 7 dias', () => {
    expect(coolingHoursFor(120, base)).toBe(7 * 24);
    expect(coolingEndsAt('2026-12-01T10:00:00Z', 120, base)).toBe('2026-12-08T10:00:00.000Z');
  });
  it('escalonada: 24h / 7 dias / 30 dias', () => {
    const esc: ConsciousSettings = { ...base, technique: 'escalonada' };
    expect(coolingHoursFor(30, esc)).toBe(24);
    expect(coolingHoursFor(120, esc)).toBe(7 * 24);
    expect(coolingHoursFor(500, esc)).toBe(30 * 24);
    expect(coolingHoursFor(undefined, esc)).toBe(7 * 24); // sem preço, meio-termo
  });
  it('resfriamento ainda não acabou antes do prazo', () => {
    expect(isCoolingDone(wish(), new Date('2026-12-05T10:00:00'))).toBe(false);
    expect(isCoolingDone(wish(), new Date('2026-12-08T10:00:01'))).toBe(true);
  });
  it('liberar exige resfriamento + PIPA; PIPA com um "não" trava', () => {
    const now = new Date('2026-12-09T10:00:00');
    expect(canRelease(wish(), base, now).ok).toBe(false); // PIPA não respondido
    const pipaOk = wish({ pipa: { preciso: true, imediatamente: true, possoPagar: true, menorPreco: true } });
    expect(canRelease(pipaOk, base, now).ok).toBe(true);
    const pipaNao = wish({ pipa: { preciso: true, imediatamente: false, possoPagar: true, menorPreco: true } });
    expect(canRelease(pipaNao, base, now).ok).toBe(false);
  });
  it('aprovação em dupla: só libera com os dois', () => {
    const s: ConsciousSettings = { ...base, dualApprovalEnabled: true, dualApprovalThreshold: 200, pipaEnabled: false };
    const now = new Date('2026-12-09T10:00:00');
    const item = wish({ targetPrice: 300, approvals: ['marcos'] });
    expect(canRelease(item, s, now).ok).toBe(false);
    expect(canRelease({ ...item, approvals: ['marcos', 'rhayanne'] }, s, now).ok).toBe(true);
    // Abaixo do valor, não precisa de dupla.
    expect(canRelease(wish({ targetPrice: 100, approvals: [] }), s, now).ok).toBe(true);
  });
});

describe('compra consciente — coisinhas e veredito', () => {
  const s: ConsciousSettings = {
    ...DEFAULT_CONSCIOUS_SETTINGS,
    monthlyIncome: 5000, desiresBudget: 300, coisinhasCap: 150, smallItemThreshold: 50,
  };
  const purchases: PurchaseRecord[] = [
    { id: '1', itemName: 'Chaveiro', listId: 'mercado', price: 15, date: '2026-11-05' },
    { id: '2', itemName: 'Caneca', listId: 'mercado', price: 35, date: '2026-11-10' },
    { id: '3', itemName: 'Dipirona', listId: 'farmacia', price: 20, date: '2026-11-12', essential: true },
    { id: '4', itemName: 'Arroz 5kg', listId: 'mercado', price: 120, date: '2026-11-15' },
  ];
  it('detector soma só as pequenas não essenciais', () => {
    const d = detectCoisinhas(purchases, '2026-11', s);
    expect(d.count).toBe(2);
    expect(d.total).toBe(50);
    expect(d.capReached).toBe(false);
  });
  it('resumo do mês passado + veredito verde / amarelo / vermelho', () => {
    const summary = buildMonthSummary({
      month: '2026-11', bills: [{ id: 'b', name: 'Aluguel', amount: 2000, dueDay: 10, payer: 'marcos', paidMonths: [] }],
      purchases, wishlist: [], settings: s,
    });
    // Saídas: 2000 fixos + 190 compras = 2190; sobra 2810.
    expect(summary.leftover).toBe(2810);
    expect(summary.coisinhasTotal).toBe(50);
    expect(verdictFor(100, summary)).toBe('verde');
    expect(verdictFor(280, summary)).toBe('amarelo'); // cabe na sobra, estoura o orçamento de desejos (300 - 50 = 250)
    expect(verdictFor(3000, summary)).toBe('vermelho');
    expect(verdictFor(100, { ...summary, leftover: null })).toBe('sem-dados');
  });
  it('desistir soma no total economizado', () => {
    expect(savedByGivingUp([
      wish({ status: 'desistiu', targetPrice: 400 }),
      wish({ status: 'desistiu', targetPrice: 120 }),
      wish({ status: 'comprado', targetPrice: 999 }),
    ])).toBe(520);
  });
  it('mês anterior de janeiro é dezembro do ano anterior', () => {
    expect(previousMonth('2027-01')).toBe('2026-12');
    expect(previousMonth('2026-12')).toBe('2026-11');
  });
});

describe('compra consciente — cofrinho', () => {
  it('progresso soma as contribuições dos dois', () => {
    const s: ConsciousSettings = {
      ...DEFAULT_CONSCIOUS_SETTINGS,
      cofrinho: {
        enabled: true, goalName: 'Viagem', goalAmount: 1000, monthlyContribution: 200,
        contributions: [
          { id: '1', person: 'marcos', amount: 200, month: '2026-11', date: '2026-11-05' },
          { id: '2', person: 'rhayanne', amount: 200, month: '2026-11', date: '2026-11-06' },
          { id: '3', person: 'marcos', amount: 100, month: '2026-12', date: '2026-12-03' },
        ],
      },
    };
    const p = cofrinhoProgress(s, '2026-12');
    expect(p.saved).toBe(500);
    expect(p.pct).toBe(50);
    expect(p.remaining).toBe(500);
    expect(p.thisMonth).toBe(100);
  });
});

describe('reforço positivo — "O que te fisgou?" / Radar do desejo', () => {
  it('conta os gatilhos da semana, do mais comum ao menos comum, e ignora os antigos', () => {
    const now = new Date('2026-12-07T12:00:00');
    const list: WishlistItem[] = [
      wish({ name: 'A', trigger: 'promocao', createdAt: '2026-12-06T10:00:00' }),
      wish({ name: 'B', trigger: 'promocao', createdAt: '2026-12-05T10:00:00' }),
      wish({ name: 'C', trigger: 'tedio', createdAt: '2026-12-06T10:00:00' }),
      wish({ name: 'D', trigger: 'promocao', createdAt: '2026-11-20T10:00:00' }), // fora da semana
      wish({ name: 'E', createdAt: '2026-12-06T10:00:00' }), // sem gatilho
    ];
    const r = countTriggers(list, 7, now);
    expect(r.total).toBe(3);
    expect(r.top?.trigger).toBe('promocao');
    expect(r.counts.map((c) => [c.trigger, c.count])).toEqual([['promocao', 2], ['tedio', 1]]);
    expect(triggerLabel('promocao')).toBe('Promoção');
  });
});

describe('reforço positivo — sequência gentil e "Já se pagou?"', () => {
  const purchases: PurchaseRecord[] = [
    { id: '1', itemName: 'Chaveiro', listId: 'mercado', price: 15, date: '2026-12-05' },
  ];
  it('sequência conta os dias sem impulso e guarda a melhor, mesmo zerando hoje', () => {
    const v = buildVictories({
      wishlist: [wish({ createdAt: '2026-12-05T10:00:00' })],
      purchases, settings: DEFAULT_CONSCIOUS_SETTINGS, month: '2026-12',
      today: new Date('2026-12-07T12:00:00'),
    });
    // Impulso dia 05; dias 06 e 07 limpos.
    expect(v.streak.current).toBe(2);
    expect(v.streak.best).toBe(2);
    expect(v.streak.started).toBe(true);
    const v2 = buildVictories({
      wishlist: [], purchases: [{ id: '2', itemName: 'Caneca', listId: 'mercado', price: 35, date: '2026-12-07' }],
      settings: DEFAULT_CONSCIOUS_SETTINGS, month: '2026-12', today: new Date('2026-12-07T12:00:00'),
    });
    expect(v2.streak.current).toBe(0); // hoje teve impulso — recomeça, sem vergonha
    expect(v2.streak.best).toBe(0);
  });
  it('"Já se pagou?": só conta o guardado, com marcos 25/50/75/100', () => {
    const s: ConsciousSettings = {
      ...DEFAULT_CONSCIOUS_SETTINGS,
      savingGoal: { monthlyAmount: 20, paydayDay: 5, paidMonths: [] },
      cofrinho: {
        enabled: true, goalName: '', goalAmount: 0, monthlyContribution: 0,
        contributions: [
          { id: '1', person: 'marcos', amount: 20, month: '2026-12', date: '2026-12-05', source: 'guardado' },
          { id: '2', person: 'rhayanne', amount: 100, month: '2026-12', date: '2026-12-06', source: 'manual' },
        ],
      },
    };
    const p = savingProgress(s, '2026-12', new Date('2026-12-07T12:00:00'));
    expect(p.savedThisMonth).toBe(20); // o manual não conta na meta de se pagar
    expect(p.pct).toBe(100);
    expect(p.hit).toEqual([25, 50, 75, 100]);
    expect(p.next).toBeNull();
    expect(p.paidThisMonth).toBe(false);
    expect(p.paydayReached).toBe(true);
    expect(milestonesHit(60)).toEqual([25, 50]);
    expect(nextMilestone(60)).toBe(75);
  });
  it('pote de conquistas não conta o mesmo real duas vezes', () => {
    const s: ConsciousSettings = {
      ...DEFAULT_CONSCIOUS_SETTINGS,
      cofrinho: {
        enabled: true, goalName: 'Airfryer', goalAmount: 500, monthlyContribution: 0,
        contributions: [
          { id: '1', person: 'marcos', amount: 120, month: '2026-12', date: '2026-12-05', source: 'desistiu' },
          { id: '2', person: 'rhayanne', amount: 100, month: '2026-12', date: '2026-12-06', source: 'guardado' },
        ],
      },
    };
    const list: WishlistItem[] = [
      wish({ name: 'Boné', status: 'desistiu', targetPrice: 120 }),
      wish({ name: 'Airfryer', status: 'resfriando', targetPrice: 400 }),
    ];
    // Economizado 120 + guardado 220 − já jogado 120 = 220.
    expect(movedToCofrinhoTotal(s)).toBe(120);
    expect(victoryPot(list, s)).toBe(220);
    // Com R$ 220, ainda não dá para a Airfryer de R$ 400 — cobre 55%.
    expect(nextUnlock(list, s).nearest?.coveragePct).toBe(55);
  });
});

describe('resumo semanal — P2-13 (só dados reais, sem inventar)', () => {
  const now = new Date('2026-12-07T12:00:00');
  const weekList: WishlistItem[] = [
    wish({ name: 'Boné', status: 'desistiu', targetPrice: 80, trigger: 'promocao', createdAt: '2026-12-06T10:00:00', decidedAt: '2026-12-06T10:00:00' }),
    wish({ name: 'Tênis', status: 'desistiu', targetPrice: 300, createdAt: '2026-11-20T10:00:00', decidedAt: '2026-11-20T10:00:00' }), // fora da semana
    wish({ name: 'Caneca', status: 'desistiu', targetPrice: 50, createdAt: '2026-12-05T10:00:00' }), // sem decidedAt — não entra
    wish({ name: 'Livro', status: 'liberado', targetPrice: 40, createdAt: '2026-12-05T10:00:00', decidedAt: '2026-12-05T10:00:00' }),
  ];

  it('economizado e decisões da semana só contam decisão COM data dentro da janela', () => {
    expect(savedByGivingUpInWindow(weekList, 7, now)).toBe(80); // só o Boné
    expect(consciousDecisionsInWindow(weekList, 7, now)).toBe(2); // Boné + Livro
  });

  it('hábitos feitos na semana contam só os registros dentro da janela', () => {
    const logs: HabitLog[] = [
      { habitId: 'h1', date: '2026-12-07' },
      { habitId: 'h1', date: '2026-12-05' },
      { habitId: 'h2', date: '2026-11-28' }, // fora da semana
    ];
    expect(habitsDoneInWindow(logs, 7, now)).toBe(2);
  });

  it('resumo vazio é honesto: hasData false, sem número inventado', () => {
    const s = buildWeeklySummary({
      wishlist: [], habitLogs: [], settings: DEFAULT_CONSCIOUS_SETTINGS,
      month: '2026-12', today: now,
    });
    expect(s.hasData).toBe(false);
    expect(s.habitsDone).toBe(0);
    expect(s.decisions).toBe(0);
    expect(s.savedThisWeek).toBe(0);
    expect(s.topTrigger).toBeUndefined();
  });

  it('resumo cheio: hábitos, decisões, economizado, "Já se pagou?" e gatilho — tudo real', () => {
    const settings: ConsciousSettings = {
      ...DEFAULT_CONSCIOUS_SETTINGS,
      savingGoal: { monthlyAmount: 20, paydayDay: 5, paidMonths: ['2026-12'] },
      cofrinho: {
        enabled: true, goalName: '', goalAmount: 0, monthlyContribution: 0,
        contributions: [
          { id: '1', person: 'marcos', amount: 20, month: '2026-12', date: '2026-12-05', source: 'guardado' },
        ],
      },
    };
    const s = buildWeeklySummary({
      wishlist: weekList,
      habitLogs: [{ habitId: 'h1', date: '2026-12-07' }, { habitId: 'h1', date: '2026-12-06' }],
      settings, month: '2026-12', today: now,
    });
    expect(s.hasData).toBe(true);
    expect(s.habitsDone).toBe(2);
    expect(s.decisions).toBe(2);
    expect(s.savedThisWeek).toBe(80);
    expect(s.saving.paidThisMonth).toBe(true);
    expect(s.saving.savedThisMonth).toBe(20);
    expect(s.saving.pct).toBe(100);
    expect(s.topTrigger?.trigger).toBe('promocao');
  });
});

describe('privacidade P0-2 — "Para quem é?" (assignee)', () => {
  const t = (over: Partial<Task> = {}): Task => ({
    id: 't', title: 'T', owner: 'ambos', done: false, priority: 'media',
    createdAt: '2026-12-07T10:00:00', ...over,
  });

  it('normalizeAssignee: válido passa, ausente/lixo vira ambos (nunca Só meu)', () => {
    expect(normalizeAssignee('marcos')).toBe('marcos');
    expect(normalizeAssignee('rhayanne')).toBe('rhayanne');
    expect(normalizeAssignee('ambos')).toBe('ambos');
    expect(normalizeAssignee(undefined)).toBe('ambos');
    expect(normalizeAssignee(null)).toBe('ambos');
    expect(normalizeAssignee('Marcos')).toBe('ambos');
    expect(normalizeAssignee('')).toBe('ambos');
  });

  it('tarefa Para Marcos não aparece para Rhayanne, e vice-versa', () => {
    expect(isVisibleTo(t({ owner: 'marcos' }), 'rhayanne')).toBe(false);
    expect(isVisibleTo(t({ owner: 'marcos' }), 'marcos')).toBe(true);
    expect(isVisibleTo(t({ owner: 'rhayanne' }), 'marcos')).toBe(false);
    expect(isVisibleTo(t({ owner: 'rhayanne' }), 'rhayanne')).toBe(true);
    expect(isVisibleTo(t({ owner: 'ambos' }), 'marcos')).toBe(true);
    expect(isVisibleTo(t({ owner: 'ambos' }), 'rhayanne')).toBe(true);
  });

  it('"Só meu" vence sobre o owner e sem dono não aparece para ninguém', () => {
    // Dado inconsistente antigo: owner diz ambos, mas é privado do Marcos.
    expect(isVisibleTo(t({ owner: 'ambos', isPrivate: true, privateOwner: 'marcos' }), 'rhayanne')).toBe(false);
    expect(isVisibleTo(t({ owner: 'ambos', isPrivate: true, privateOwner: 'marcos' }), 'marcos')).toBe(true);
    // Privado sem dono conhecido: fail closed.
    expect(isVisibleTo(t({ isPrivate: true }), 'marcos')).toBe(false);
    expect(isVisibleTo(t({ isPrivate: true }), 'rhayanne')).toBe(false);
    // Privado do outro, mesmo com owner igual ao meu.
    expect(isVisibleTo(t({ owner: 'marcos', isPrivate: true, privateOwner: 'rhayanne' }), 'marcos')).toBe(false);
    expect(isVisibleTo(t({ owner: 'marcos', isPrivate: true, privateOwner: 'rhayanne' }), 'rhayanne')).toBe(true);
  });

  it('cenário do bug: Rhayanne vê ambos + dela + Só meu dela; Marcos, o espelho', () => {
    const tasks: Task[] = [
      t({ id: '1', title: 'Para Marcos', owner: 'marcos' }),
      t({ id: '2', title: 'Para Rhayanne', owner: 'rhayanne' }),
      t({ id: '3', title: 'Para os dois', owner: 'ambos' }),
      t({ id: '4', title: 'Só meu Marcos', owner: 'marcos', isPrivate: true, privateOwner: 'marcos' }),
      t({ id: '5', title: 'Só meu Rhayanne', owner: 'rhayanne', isPrivate: true, privateOwner: 'rhayanne' }),
    ];
    expect(filterVisible(tasks, 'rhayanne').map((x) => x.id)).toEqual(['2', '3', '5']);
    expect(filterVisible(tasks, 'marcos').map((x) => x.id)).toEqual(['1', '3', '4']);
  });

  it('hábitos do seed: Rhayanne só vê "Ler"; Marcos vê "Treino" e "Beber água"', () => {
    const h = (over: Partial<Habit> = {}): Habit => ({
      id: 'h', name: 'H', owner: 'marcos', targetPerWeek: 3, color: '#2563EB', ...over,
    });
    const habits: Habit[] = [
      h({ id: '1', name: 'Treino', owner: 'marcos' }),
      h({ id: '2', name: 'Beber 2L de água', owner: 'marcos' }),
      h({ id: '3', name: 'Ler 10 páginas', owner: 'rhayanne' }),
    ];
    expect(filterVisible(habits, 'rhayanne').map((x) => x.name)).toEqual(['Ler 10 páginas']);
    expect(filterVisible(habits, 'marcos').map((x) => x.name)).toEqual(['Treino', 'Beber 2L de água']);
  });

  it('migração: tarefa sem owner vira ambos; privado sem dono herda o owner pessoa', () => {
    const legacy = { id: 'x', title: 'Antiga', done: false, priority: 'media', createdAt: '' } as unknown as Task;
    const m = migrateTask(legacy);
    expect(m.owner).toBe('ambos');
    expect(m.isPrivate).toBe(false);
    expect(m.privateOwner).toBeUndefined();
    const priv = migrateTask(t({ owner: 'marcos', isPrivate: true, privateOwner: undefined }));
    expect(priv.privateOwner).toBe('marcos');
    // Privado + ambos + sem dono: continua privado sem dono (invisível — fail closed).
    const orphan = migrateTask(t({ owner: 'ambos', isPrivate: true, privateOwner: undefined }));
    expect(orphan.isPrivate).toBe(true);
    expect(orphan.privateOwner).toBeUndefined();
    // Não privado nunca carrega privateOwner sobrando.
    expect(migrateTask(t({ owner: 'marcos', privateOwner: 'marcos' })).privateOwner).toBeUndefined();
  });

  it('migração de hábito: dono inválido cai para o perfil salvo; privado herda o dono', () => {
    const legacy = { id: 'h', name: 'H', targetPerWeek: 3, color: '#fff' } as unknown as Habit;
    expect(normalizeHabitOwner((legacy as { owner?: unknown }).owner, 'rhayanne')).toBe('rhayanne');
    expect(migrateHabit({ ...legacy, owner: 'marcos' }, 'rhayanne').owner).toBe('marcos');
    expect(migrateHabit({ ...legacy, owner: 'marcos', isPrivate: true }, 'rhayanne').privateOwner).toBe('marcos');
  });

  it('"Só meu" na criação força o assignee para quem cria', () => {
    expect(effectiveOwner('marcos', true, 'rhayanne')).toBe('rhayanne');
    expect(effectiveOwner('ambos', true, 'marcos')).toBe('marcos');
    expect(effectiveOwner('rhayanne', false, 'marcos')).toBe('rhayanne');
    expect(effectiveOwner(undefined, false, 'marcos')).toBe('ambos');
    expect(effectivePrivateOwner('ambos', true, 'rhayanne')).toBe('rhayanne');
    expect(effectivePrivateOwner('marcos', true, 'rhayanne')).toBe('marcos');
    expect(effectivePrivateOwner('marcos', false, 'rhayanne')).toBeUndefined();
  });

  it('migrateStoredState: estado salvo misto migra sem apagar nada', () => {
    const s = seedState();
    s.currentPerson = 'rhayanne';
    s.tasks = [
      t({ id: '1', title: 'Para Marcos', owner: 'marcos' }),
      { id: '2', title: 'Sem owner', done: false, priority: 'media', createdAt: '' } as unknown as Task,
    ];
    const m = migrateStoredState(s);
    expect(m.tasks.map((x) => x.owner)).toEqual(['marcos', 'ambos']);
    expect(m.tasks).toHaveLength(2);
    expect(m.currentPerson).toBe('rhayanne');
    // Perfil inválido salvo cai para marcos, nunca quebra a tela.
    expect(migrateStoredState({ ...s, currentPerson: 'x' as 'marcos' }).currentPerson).toBe('marcos');
  });
});

describe('notificações do Bastão P0-3 — tolerância e gatilho no passado', () => {
  const now = new Date('2026-12-07T10:00:00Z');
  it('normal: chamado 5 min depois do toque; urgente: junto com o toque', () => {
    const ring = new Date('2026-12-07T10:20:00Z');
    const normal = effectiveNotificationTimes({ ringAt: ring, handoffAt: new Date('2026-12-07T10:25:00Z'), urgent: false, now });
    expect((normal.handoffAt?.getTime() ?? 0) - (normal.ringAt?.getTime() ?? 0)).toBe(GRACE_MINUTES * 60_000);
    const urgent = effectiveNotificationTimes({ ringAt: ring, handoffAt: new Date('2026-12-07T10:25:00Z'), urgent: true, now });
    expect(urgent.handoffAt?.getTime()).toBe(urgent.ringAt?.getTime());
  });
  it('toque no passado NÃO dispara junto com o chamado: toque vai para agora e o chamado mantém a tolerância', () => {
    // Cenário do bug: reagendamento tardio com ringAt vencido fazia o
    // sistema disparar os dois na hora (gatilho passado dispara imediato).
    const past = effectiveNotificationTimes({
      ringAt: new Date('2026-12-07T09:50:00Z'), handoffAt: new Date('2026-12-07T09:55:00Z'),
      urgent: false, now,
    });
    expect(past.ringAt?.getTime()).toBe(now.getTime() + 1000);
    expect((past.handoffAt?.getTime() ?? 0) - (past.ringAt?.getTime() ?? 0)).toBe(GRACE_MINUTES * 60_000);
  });
  it('urgente com toque no passado: chamado junto com o toque (agora)', () => {
    const u = effectiveNotificationTimes({ ringAt: new Date('2026-12-07T09:50:00Z'), handoffAt: new Date('2026-12-07T09:50:00Z'), urgent: true, now });
    expect(u.ringAt?.getTime()).toBe(now.getTime() + 1000);
    expect(u.handoffAt?.getTime()).toBe(u.ringAt?.getTime());
  });
  it('"Passar" com a etapa tocando: só o chamado pendente continua, no horário original', () => {
    const t = effectiveNotificationTimes({ ringAt: null, handoffAt: new Date('2026-12-07T10:04:00Z'), urgent: false, now });
    expect(t.ringAt).toBeNull();
    expect(t.handoffAt?.toISOString()).toBe('2026-12-07T10:04:00.000Z');
  });
  it('"Passar" depois da tolerância: nada a reagendar (o chamado já foi)', () => {
    const t = effectiveNotificationTimes({ ringAt: null, handoffAt: new Date('2026-12-07T09:55:00Z'), urgent: false, now });
    expect(t).toEqual({ ringAt: null, handoffAt: null });
  });
  it('sem chamado: nada é inventado', () => {
    const t = effectiveNotificationTimes({ ringAt: new Date('2026-12-07T10:20:00Z'), handoffAt: null, urgent: false, now });
    expect(t.handoffAt).toBeNull();
    expect(t.ringAt?.toISOString()).toBe('2026-12-07T10:20:00.000Z');
  });
});

describe('notificações do Bastão P0-3 — "Passar" mantém a contagem', () => {
  const now = new Date('2026-12-07T10:00:00Z');
  it('correndo: mesmos horários, novo responsável', () => {
    const t = passRescheduleTimes({ status: 'running', endsAt: '2026-12-07T10:20:00Z', urgent: false, now });
    expect(t.ringAt?.toISOString()).toBe('2026-12-07T10:20:00.000Z');
    expect((t.handoffAt?.getTime() ?? 0) - (t.ringAt?.getTime() ?? 0)).toBe(GRACE_MINUTES * 60_000);
  });
  it('correndo urgente: chamado junto com o fim', () => {
    const t = passRescheduleTimes({ status: 'running', endsAt: '2026-12-07T10:20:00Z', urgent: true, now });
    expect(t.handoffAt?.getTime()).toBe(t.ringAt?.getTime());
  });
  it('pausada: usa o tempo restante', () => {
    const t = passRescheduleTimes({ status: 'paused', remainingMs: 5 * 60_000, urgent: false, now });
    expect(t.ringAt?.getTime()).toBe(now.getTime() + 5 * 60_000);
    expect((t.handoffAt?.getTime() ?? 0) - (t.ringAt?.getTime() ?? 0)).toBe(GRACE_MINUTES * 60_000);
  });
  it('tocando com tolerância correndo: só o chamado, no horário original', () => {
    const t = passRescheduleTimes({ status: 'ringing', endsAt: '2026-12-07T09:58:00Z', urgent: false, now });
    expect(t.ringAt).toBeNull();
    expect(t.handoffAt?.toISOString()).toBe('2026-12-07T10:03:00.000Z');
  });
  it('tocando com tolerância vencida, pausada sem tempo, esperando: nada', () => {
    expect(passRescheduleTimes({ status: 'ringing', endsAt: '2026-12-07T09:50:00Z', urgent: false, now })).toEqual({ ringAt: null, handoffAt: null });
    expect(passRescheduleTimes({ status: 'paused', remainingMs: 0, urgent: false, now })).toEqual({ ringAt: null, handoffAt: null });
    expect(passRescheduleTimes({ status: 'waiting', urgent: false, now })).toEqual({ ringAt: null, handoffAt: null });
    expect(passRescheduleTimes({ status: 'done', urgent: false, now })).toEqual({ ringAt: null, handoffAt: null });
  });
});

describe('notificações do Bastão P0-3 — texto discreto na tela de bloqueio', () => {
  it('tarefa compartilhada: título e nomes aparecem', () => {
    const ring = buildRingContent({ stepTitle: 'Lavar a louça', holderName: 'Marcos', isPrivate: false });
    expect(ring.title).toBe('Tempo acabou: Lavar a louça');
    expect(ring.body).toContain('Marcos');
    const hand = buildHandoffContent({ stepTitle: 'Lavar a louça', holderName: 'Marcos', otherName: 'Rhayanne', isPrivate: false });
    expect(hand.title).toBe('Rhayanne, sua vez?');
    expect(hand.body).toContain('Lavar a louça');
    expect(hand.body).toContain('Marcos');
  });
  it('título e corpo nunca usam emoji (texto puro na tela de bloqueio)', () => {
    // Guarda de regressão do fix-up P0-3: cobre os pictogramas usados
    // no projeto (⏰ U+23F0, ⚡ U+26A1, 🤝 U+1F91D) e as faixas gerais.
    const emoji = /[\u{2300}-\u{23FF}\u{25A0}-\u{25FF}\u{2190}-\u{21FF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{1F000}-\u{1FAFF}\u{FE0F}\u{200D}]/u;
    const combos: Array<[StepNotificationContent, string]> = [
      [buildRingContent({ stepTitle: 'Lavar a louça', holderName: 'Marcos', isPrivate: false }), 'toque compartilhado'],
      [buildRingContent({ stepTitle: 'Ligar para a psicóloga', holderName: 'Marcos', isPrivate: true }), 'toque privado'],
      [buildHandoffContent({ stepTitle: 'Lavar a louça', holderName: 'Marcos', otherName: 'Rhayanne', isPrivate: false }), 'chamado compartilhado'],
      [buildHandoffContent({ stepTitle: 'Ligar para a psicóloga', holderName: 'Marcos', otherName: 'Rhayanne', isPrivate: true }), 'chamado privado'],
    ];
    for (const [c, label] of combos) {
      expect(c.title, `${label}: título`).not.toMatch(emoji);
      expect(c.body, `${label}: corpo`).not.toMatch(emoji);
    }
  });
  it('tarefa "Só meu": título e conteúdo nunca vazam', () => {
    const secret = 'Ligar para a psicóloga';
    const ring = buildRingContent({ stepTitle: secret, holderName: 'Marcos', isPrivate: true });
    expect(ring.title).not.toContain(secret);
    expect(ring.body).not.toContain(secret);
    const hand = buildHandoffContent({ stepTitle: secret, holderName: 'Marcos', otherName: 'Rhayanne', isPrivate: true });
    expect(hand.title).not.toContain(secret);
    expect(hand.body).not.toContain(secret);
    expect(hand.body).not.toContain('Marcos');
    expect(hand.body).not.toContain('não concluiu');
  });
  it('deep link: só payload do Bastão navega', () => {
    expect(isBastaoNotificationData({ screen: 'bastao', kind: 'ring', runId: 'r1', stepIndex: 0 })).toBe(true);
    expect(isBastaoNotificationData({ screen: 'bastao', kind: 'handoff', runId: 'r1', stepIndex: 1 })).toBe(true);
    expect(isBastaoNotificationData({ screen: 'home', kind: 'ring', runId: 'r1', stepIndex: 0 })).toBe(false);
    expect(isBastaoNotificationData({ screen: 'bastao', kind: 'outro', runId: 'r1', stepIndex: 0 })).toBe(false);
    expect(isBastaoNotificationData({ screen: 'bastao', kind: 'ring', stepIndex: 0 })).toBe(false);
    expect(isBastaoNotificationData(null)).toBe(false);
    expect(isBastaoNotificationData('bastao')).toBe(false);
    expect(isBastaoNotificationData(undefined)).toBe(false);
  });
});

describe('validação de números em Configurações (P1-6)', () => {
  const validDraft: ConsciousDraftInput = {
    sevenDays: '7', tierSmallMax: '50', tierMediumMax: '200',
    coisinhasCap: '150', smallItemThreshold: '50', desiresBudget: '300',
    monthlyIncome: '5000', dualApprovalThreshold: '200',
    goalName: 'Viagem', goalAmount: '1000', monthlyContribution: '200',
    savingMonthly: '20', savingPayday: '5',
  };

  it('parseMoneyInput: aceita R$, vírgula e milhar brasileiro', () => {
    expect(parseMoneyInput('150,50').value).toBe(150.5);
    expect(parseMoneyInput('R$ 150,50').value).toBe(150.5);
    expect(parseMoneyInput('1.000,50').value).toBe(1000.5);
    expect(parseMoneyInput('1.000').value).toBe(1000); // ponto com 3 dígitos é milhar
    expect(parseMoneyInput('12.5').value).toBe(12.5); // ponto sem milhar é decimal
    expect(parseMoneyInput('200').value).toBe(200);
    expect(parseMoneyInput(' 50 ').value).toBe(50);
  });

  it('parseMoneyInput: recusa vazio, texto, negativo, lixo e valor absurdo — nunca devolve NaN', () => {
    for (const bad of ['', 'abc', '30 dias', '-5', '12,34,56', '10,555', '9999999']) {
      const r = parseMoneyInput(bad);
      expect(r.ok, bad).toBe(false);
      expect(r.error, bad).toBeTruthy();
      expect(Number.isNaN(r.value), bad).toBe(false);
    }
  });

  it('parseOptionalMoney (P1-10): campo opcional — vazio vira undefined, válido vira número, inválido vira undefined, nunca NaN', () => {
    expect(parseOptionalMoney('')).toBeUndefined();
    expect(parseOptionalMoney('   ')).toBeUndefined();
    expect(parseOptionalMoney('150,50')).toBe(150.5);
    expect(parseOptionalMoney('1.000,50')).toBe(1000.5);
    expect(parseOptionalMoney('0')).toBe(0);
    for (const bad of ['abc', '-5', '12,34,56', '9999999']) {
      expect(parseOptionalMoney(bad), bad).toBeUndefined();
    }
  });

  it('parseIntegerInput: "30 dias" vira 30; fora do intervalo e decimal recusam', () => {
    expect(parseIntegerInput('30 dias', 1, 90)).toEqual({ ok: true, value: 30, error: '' });
    expect(parseIntegerInput('7', 1, 90).value).toBe(7);
    expect(parseIntegerInput('', 1, 90).ok).toBe(false);
    expect(parseIntegerInput('0', 1, 90).ok).toBe(false);
    expect(parseIntegerInput('91', 1, 90).ok).toBe(false);
    expect(parseIntegerInput('7,5', 1, 90).ok).toBe(false);
    expect(parseIntegerInput('abc', 1, 90).ok).toBe(false);
  });

  it('parseIntegerInput: dia do pagamento só de 1 a 28', () => {
    expect(parseIntegerInput('5', 1, 28).value).toBe(5);
    expect(parseIntegerInput('29', 1, 28).ok).toBe(false);
    expect(parseIntegerInput('31', 1, 28).ok).toBe(false);
    expect(parseIntegerInput('0', 1, 28).ok).toBe(false);
  });

  it('validateConsciousDraft: rascunho válido passa e devolve números', () => {
    const r = validateConsciousDraft(validDraft);
    expect(r.ok).toBe(true);
    expect(r.errors).toEqual({});
    expect(r.values?.sevenDays).toBe(7);
    expect(r.values?.monthlyIncome).toBe(5000);
    expect(r.values?.savingPayday).toBe(5);
    expect(r.values?.goalName).toBe('Viagem');
  });

  it('validateConsciousDraft: "30 dias" no campo de dias não quebra o save', () => {
    const r = validateConsciousDraft({ ...validDraft, sevenDays: '30 dias' });
    expect(r.ok).toBe(true);
    expect(r.values?.sevenDays).toBe(30);
  });

  it('validateConsciousDraft: vazio ou inválido trava o save e aponta os campos', () => {
    const r = validateConsciousDraft({ ...validDraft, savingPayday: '', tierMediumMax: 'abc' });
    expect(r.ok).toBe(false);
    expect(r.values).toBeNull();
    expect(r.errors.savingPayday).toBeTruthy();
    expect(r.errors.tierMediumMax).toBeTruthy();
    expect(r.errors.sevenDays).toBeUndefined(); // campo válido não é acusado
  });

  it('validateConsciousDraft: limite de 7 dias precisa ser maior que o de 24h', () => {
    const r = validateConsciousDraft({ ...validDraft, tierSmallMax: '200', tierMediumMax: '100' });
    expect(r.ok).toBe(false);
    expect(r.errors.tierMediumMax).toMatch(/maior/);
    const equal = validateConsciousDraft({ ...validDraft, tierSmallMax: '200', tierMediumMax: '200' });
    expect(equal.ok).toBe(false);
  });

  it('validateConsciousDraft: nome do objetivo com mais de 60 letras trava', () => {
    const r = validateConsciousDraft({ ...validDraft, goalName: 'x'.repeat(61) });
    expect(r.ok).toBe(false);
    expect(r.errors.goalName).toBeTruthy();
    expect(validateConsciousDraft({ ...validDraft, goalName: '' }).ok).toBe(true); // sem objetivo é válido
  });
});

describe('P1-7 — deduplicação na fonte', () => {
  it('normalizeProductName: caixa, acento e espaços não criam outro produto', () => {
    expect(normalizeProductName('  Leite   1L ')).toBe('leite 1l');
    expect(normalizeProductName('Açúcar')).toBe('acucar');
    expect(normalizeProductName('LEITE 1l')).toBe('leite 1l');
  });

  it('latestPurchasePerProduct: "Leite 1l" comprado 3x vira 1 linha, a mais recente', () => {
    const purchases: PurchaseRecord[] = [
      { id: '3', itemName: 'Leite 1l', listId: 'mercado', date: '2026-12-05', price: 6.5 },
      { id: '2', itemName: 'leite 1L', listId: 'mercado', date: '2026-12-01', price: 6.0 },
      { id: '1', itemName: 'Arroz', listId: 'mercado', date: '2026-12-04', price: 20 },
      { id: '0', itemName: '  Leite  1l ', listId: 'mercado', date: '2026-11-20', price: 5.5 },
    ];
    const out = latestPurchasePerProduct(purchases);
    expect(out.map((p) => p.id)).toEqual(['3', '1']);
    expect(out[0].price).toBe(6.5); // fica o preço mais recente, não o antigo
  });

  it('gerador não duplica o mesmo produto escrito de dois jeitos', () => {
    const purchases: PurchaseRecord[] = [
      { id: '1', itemName: 'Leite 1l', listId: 'mercado', date: '2026-11-15' },
      { id: '2', itemName: 'leite 1L', listId: 'mercado', date: '2026-11-20' },
    ];
    const p = generateMonthList({ metric: 'nossas-listas', selectedLists: ['mercado'], purchases });
    expect(p.items).toHaveLength(1);
    expect(p.items[0].name).toBe('Leite 1l');
  });

  it('seed: nenhuma tarefa tem o nome de um hábito', () => {
    const s = seedState();
    const habitNames = new Set(s.habits.map((h) => normalizeTitle(h.name)));
    for (const task of s.tasks) {
      expect(habitNames.has(normalizeTitle(task.title))).toBe(false);
    }
  });

  it('migrateHabitTasks: tarefa-hábito some; a concluída vira marcação do hábito hoje', () => {
    const s = seedState();
    s.habits = [
      { id: 'h-agua', name: 'Beber 2L de água', owner: 'marcos', targetPerWeek: 7, color: '#0F766E' },
      { id: 'h-ler', name: 'Ler 10 páginas', owner: 'rhayanne', targetPerWeek: 5, color: '#B3546B' },
    ];
    const t = (over: Partial<Task> = {}): Task => ({
      id: 't', title: 'T', owner: 'ambos', done: false, priority: 'media',
      createdAt: '2026-12-07T10:00:00', ...over,
    });
    s.tasks = [
      t({ id: 'a', title: 'Beber 2L de água', owner: 'marcos', done: false }),
      t({ id: 'b', title: 'Ler 10 páginas', owner: 'rhayanne', done: true }),
      t({ id: 'c', title: 'Ler 10 páginas', owner: 'marcos', done: false }), // dono diferente: não é o hábito dela
      t({ id: 'd', title: 'Meditar 5 min', owner: 'marcos', done: true }), // sem hábito: tarefa real, fica
      t({ id: 'e', title: 'Comprar pão', owner: 'ambos', done: false }),
    ];
    s.habitLogs = [];
    const m = migrateHabitTasks(s, todayISO());
    expect(m.tasks.map((x) => x.id)).toEqual(['c', 'd', 'e']);
    const ler = s.habits.find((h) => h.name === 'Ler 10 páginas');
    expect(ler).toBeDefined();
    expect(m.habitLogs).toEqual([{ habitId: ler!.id, date: todayISO() }]);
  });

  it('migrateHabitTasks: marcação de hoje já existente não duplica', () => {
    const s = seedState();
    s.habits = [
      { id: 'h-agua', name: 'Beber 2L de água', owner: 'marcos', targetPerWeek: 7, color: '#0F766E' },
      { id: 'h-ler', name: 'Ler 10 páginas', owner: 'rhayanne', targetPerWeek: 5, color: '#B3546B' },
    ];
    const ler = s.habits.find((h) => h.name === 'Ler 10 páginas');
    expect(ler).toBeDefined();
    s.habitLogs = [{ habitId: ler!.id, date: todayISO() }];
    s.tasks = [{
      id: 'b', title: 'Ler 10 páginas', owner: 'rhayanne', done: true,
      priority: 'media', createdAt: '2026-12-07T10:00:00',
    }];
    const m = migrateHabitTasks(s, todayISO());
    expect(m.tasks).toHaveLength(0);
    expect(m.habitLogs).toHaveLength(1);
  });

  it('migrateHabitTasks: tarefa "ambos" não toca em hábito "Só meu" do outro', () => {
    const s = seedState();
    s.habits = [
      { id: 'h-agua', name: 'Beber 2L de água', owner: 'marcos', targetPerWeek: 7, color: '#0F766E' },
      { id: 'h-ler', name: 'Ler 10 páginas', owner: 'rhayanne', targetPerWeek: 5, color: '#B3546B' },
    ];
    const ler = s.habits.find((h) => h.name === 'Ler 10 páginas');
    expect(ler).toBeDefined();
    s.habits = s.habits.map((h) => (h.id === ler!.id ? { ...h, isPrivate: true, privateOwner: 'rhayanne' as const } : h));
    s.tasks = [{
      id: 'b', title: 'Ler 10 páginas', owner: 'ambos', done: false,
      priority: 'media', createdAt: '2026-12-07T10:00:00',
    }];
    const m = migrateHabitTasks(s, todayISO());
    expect(m.tasks).toHaveLength(1); // fica: não dá para afirmar que é o hábito privado dela
    expect(m.habitLogs).toHaveLength(0);
  });

  it('migrateStoredState aplica a migração de tarefas-hábito ao carregar', () => {
    const s = seedState();
    s.habits = [
      { id: 'h-agua', name: 'Beber 2L de água', owner: 'marcos', targetPerWeek: 7, color: '#0F766E' },
      { id: 'h-ler', name: 'Ler 10 páginas', owner: 'rhayanne', targetPerWeek: 5, color: '#B3546B' },
    ];
    s.tasks = [{
      id: 'a', title: 'Beber 2L de água', owner: 'marcos', done: false,
      priority: 'media', createdAt: '2026-12-07T10:00:00',
    }];
    const m = migrateStoredState(s);
    expect(m.tasks).toHaveLength(0);
  });
});

describe('P1-8 (a) — ritmo de consumo honesto: 1 compra não inventa ciclo', () => {
  const rec = (over: Partial<PurchaseRecord> = {}): PurchaseRecord => ({
    id: 'r', itemName: 'Leite 1l', listId: 'mercado', date: '2026-12-07', ...over,
  });

  it('estimateCycleDays: 1 compra → null; 2 compras na mesma data → null', () => {
    expect(estimateCycleDays([rec()])).toBeNull();
    expect(estimateCycleDays([
      rec({ id: '1', date: '2026-12-07' }),
      rec({ id: '2', date: '2026-12-07' }),
    ])).toBeNull(); // recomprar no mesmo dia não é ritmo
    expect(estimateCycleDays([
      rec({ id: '1', date: '2026-11-07' }),
      rec({ id: '2', date: '2026-12-07' }),
    ])).toBe(30);
  });

  it('updatePantryOnPurchase: 1ª compra → cycleDays null; 2ª compra → estimativa', () => {
    const first = rec({ id: '1' });
    const afterFirst = updatePantryOnPurchase([], first, [first]);
    expect(afterFirst).toHaveLength(1);
    expect(afterFirst[0].cycleDays).toBeNull(); // nunca "dura ~30 dias" com 1 compra
    const second = rec({ id: '2', date: '2026-12-27' });
    const afterSecond = updatePantryOnPurchase(afterFirst, second, [second, first]);
    expect(afterSecond).toHaveLength(1);
    expect(afterSecond[0].cycleDays).toBe(20);
  });

  it('"Leite 1l" e "leite 1L" contam como o mesmo produto para o ritmo (P1-7)', () => {
    const first = rec({ id: '1', itemName: 'Leite 1l', date: '2026-11-07' });
    const second = rec({ id: '2', itemName: 'leite 1L', date: '2026-12-07' });
    const pantry = updatePantryOnPurchase([], first, [first]);
    const after = updatePantryOnPurchase(pantry, second, [second, first]);
    expect(after).toHaveLength(1);
    expect(after[0].cycleDays).toBe(30);
  });

  it('isNearEnd: sem ciclo conhecido, nunca pergunta', () => {
    const item: PantryItem = { id: 'p', name: 'Leite 1l', listId: 'mercado', cycleDays: null, lastBoughtAt: '2026-11-01' };
    expect(isNearEnd(item, '2026-12-07')).toBe(false); // 36 dias depois e nada — não há ritmo
    expect(isNearEnd({ ...item, cycleDays: 30 }, '2026-12-07')).toBe(true);
  });

  it('migratePantry: o "30 dias" inventado da versão antiga some sem 2 compras', () => {
    const legacy: PantryItem = { id: 'p', name: 'Sabão em pó', listId: 'limpeza', cycleDays: 30, lastBoughtAt: '2026-12-07' };
    expect(migratePantry([legacy], [rec({ itemName: 'Sabão em pó', date: '2026-12-07' })])[0].cycleDays).toBeNull();
    expect(migratePantry([legacy], [
      rec({ id: '1', itemName: 'Sabão em pó', date: '2026-11-07' }),
      rec({ id: '2', itemName: 'Sabão em pó', date: '2026-12-07' }),
    ])[0].cycleDays).toBe(30); // com 2 compras, o ciclo real volta
  });
});

describe('P1-8 (b) — conta com valor zero não é conta', () => {
  const bill = (over: Partial<Bill> = {}): Bill => ({
    id: 'b', name: 'Internet', amount: 129.9, dueDay: 15, payer: 'rhayanne', paidMonths: [], ...over,
  });

  it('isBillAmountValid: só número finito maior que zero', () => {
    expect(isBillAmountValid(129.9)).toBe(true);
    expect(isBillAmountValid(0)).toBe(false);
    expect(isBillAmountValid(-5)).toBe(false);
    expect(isBillAmountValid(Number.NaN)).toBe(false);
    expect(isBillAmountValid(undefined)).toBe(false);
    expect(isBillAmountValid('100')).toBe(false);
  });

  it('migrateBills: tira o "Aluguel R$ 0,00" e mantém as contas de verdade', () => {
    const out = migrateBills([
      bill({ id: 'a', name: 'Aluguel', amount: 0, payer: 'marcos' }),
      bill({ id: 'b', name: 'Internet', amount: 129.9 }),
    ]);
    expect(out.map((b) => b.id)).toEqual(['b']);
  });

  it('seed: nenhuma conta nasce com valor zero (seed sem dados inventados)', () => {
    const s = seedState();
    expect(s.bills).toHaveLength(0);
    expect(s.tasks).toHaveLength(0);
    expect(s.events).toHaveLength(0);
    expect(s.goals).toHaveLength(0);
    expect(s.habits).toHaveLength(0);
  });

  it('migrateStoredState: estado salvo com conta zerada perde só ela', () => {
    const s = seedState();
    s.bills = [
      bill({ id: 'a', name: 'Aluguel', amount: 0, payer: 'marcos' }),
      bill({ id: 'b', name: 'Internet', amount: 129.9, payer: 'marcos' }),
    ];
    const m = migrateStoredState(s);
    expect(m.bills.map((b) => b.name)).toEqual(['Internet']);
  });
});

describe('P1-8 (c) — resumo do mês passado: parcial e sem renda, sem inventar', () => {
  const internet: Bill = { id: 'b', name: 'Internet', amount: 129.9, dueDay: 15, payer: 'rhayanne', paidMonths: [] };
  const noIncome: ConsciousSettings = { ...DEFAULT_CONSCIOUS_SETTINGS, monthlyIncome: 0, desiresBudget: 0 };

  it('cenário do teste real: só a Internet, sem renda — saídas informadas R$ 129,90, sem saldo, sem veredito', () => {
    const summary = buildMonthSummary({
      month: '2026-11', bills: [internet], purchases: [], wishlist: [], settings: noIncome,
    });
    expect(summary.spent).toBe(129.9);
    expect(summary.fixedTotal).toBe(129.9);
    expect(summary.purchasesTotal).toBe(0);
    expect(summary.hasIncome).toBe(false);
    expect(summary.income).toBe(0);
    expect(summary.leftover).toBeNull();
    expect(summary.hasBills).toBe(true);
    expect(summary.hasPurchases).toBe(false);
    expect(summary.billsCount).toBe(1);
    expect(summary.purchasesCount).toBe(0);
    expect(verdictFor(100, summary)).toBe('sem-dados'); // sem renda, o app não diz se cabe
  });

  it('conta zerada nem entra no total do resumo', () => {
    const zero: Bill = { id: 'z', name: 'Aluguel', amount: 0, dueDay: 10, payer: 'marcos', paidMonths: [] };
    const summary = buildMonthSummary({
      month: '2026-11', bills: [zero, internet], purchases: [], wishlist: [], settings: noIncome,
    });
    expect(summary.fixedTotal).toBe(129.9);
    expect(summary.billsCount).toBe(1);
  });

  it('com renda e compras, o resumo distingue o que foi informado', () => {
    const s: ConsciousSettings = { ...DEFAULT_CONSCIOUS_SETTINGS, monthlyIncome: 5000, desiresBudget: 300 };
    const summary = buildMonthSummary({
      month: '2026-11',
      bills: [internet],
      purchases: [{ id: '1', itemName: 'Arroz 5kg', listId: 'mercado', price: 120, date: '2026-11-15' }],
      wishlist: [],
      settings: s,
    });
    expect(summary.spent).toBe(249.9); // 129,90 fixos + 120 compras informadas
    expect(summary.leftover).toBe(4750.1);
    expect(summary.hasBills).toBe(true);
    expect(summary.hasPurchases).toBe(true);
    expect(summary.purchasesCount).toBe(1);
  });

  it('sem nenhuma conta e nenhuma compra, o resumo é vazio — não zero disfarçado de gasto', () => {
    const summary = buildMonthSummary({
      month: '2026-11', bills: [], purchases: [], wishlist: [], settings: noIncome,
    });
    expect(summary.spent).toBe(0);
    expect(summary.hasBills).toBe(false);
    expect(summary.hasPurchases).toBe(false);
    expect(summary.leftover).toBeNull();
  });
});

describe('P1-9 (a) — data DD/MM/AAAA na borda, ISO só por dentro', () => {
  it('parseDateInput: "07/12/2026" vira ISO; "7/12/2026" também vale', () => {
    expect(parseDateInput('07/12/2026')).toEqual({ ok: true, iso: '2026-12-07', error: '' });
    expect(parseDateInput('7/12/2026').iso).toBe('2026-12-07');
    expect(parseDateInput(' 07/12/2026 ').iso).toBe('2026-12-07');
  });

  it('parseDateInput: datas impossíveis são recusadas — nunca viram evento', () => {
    for (const bad of ['32/13/2026', '32/12/2026', '31/04/2026', '29/02/2025', '00/01/2026', '07/00/2026', '07/12/26', '07-12-2026', 'dezembro', '']) {
      const r = parseDateInput(bad);
      expect(r.ok, bad).toBe(false);
      expect(r.iso, bad).toBe('');
      expect(r.error, bad).toBeTruthy();
    }
  });

  it('parseDateInput: 29/02 só em ano bissexto', () => {
    expect(parseDateInput('29/02/2024').ok).toBe(true); // 2024 bissexto
    expect(parseDateInput('29/02/2025').ok).toBe(false);
    expect(parseDateInput('29/02/2000').ok).toBe(true); // divisível por 400
    expect(parseDateInput('29/02/1900').ok).toBe(false); // divisível por 100, não por 400
  });

  it('parseDateInput: ISO colado ainda vale (tolerância), ISO impossível não', () => {
    expect(parseDateInput('2026-12-07').iso).toBe('2026-12-07');
    expect(parseDateInput('2026-13-07').ok).toBe(false);
    expect(parseDateInput('2026-02-29').ok).toBe(false);
  });

  it('isValidISODate: só ISO real passa — é o portão do addEvent', () => {
    expect(isValidISODate('2026-12-07')).toBe(true);
    expect(isValidISODate('2026-02-29')).toBe(false);
    expect(isValidISODate('07/12/2026')).toBe(false);
    expect(isValidISODate('')).toBe(false);
  });

  it('formatDateBR: ISO vira DD/MM/AAAA; dado estranho volta como está, sem sumir', () => {
    expect(formatDateBR('2026-12-07')).toBe('07/12/2026');
    expect(formatDateBR('2026-01-05')).toBe('05/01/2026');
    expect(formatDateBR('lixo')).toBe('lixo');
  });
});

describe('P1-9 (b) — o título digitado é o que aparece na lista', () => {
  it('seed: nenhum evento inventado; título digitado é o que fica', () => {
    const s = seedState();
    expect(s.events).toHaveLength(0);
  });
});

describe('P1-9 (c) — passo vencido nunca fica pendente em silêncio', () => {
  const today = '2026-12-07';
  const step = (over: Partial<import('./types').GoalStep> = {}): import('./types').GoalStep => ({
    id: 's', title: 'Passo', done: false, ...over,
  });
  const goal = (steps: import('./types').GoalStep[]): Goal => ({
    id: 'g', title: 'Meta', owner: 'ambos', year: 2027, steps,
  });

  it('isOverdueStep: prazo passado e não concluído é vencido; resto não', () => {
    expect(isOverdueStep(step({ date: '2026-11-30' }), today)).toBe(true);
    expect(isOverdueStep(step({ date: '2026-11-30', done: true }), today)).toBe(false); // concluído não vence
    expect(isOverdueStep(step({ date: '2026-12-07' }), today)).toBe(false); // vence hoje, não venceu
    expect(isOverdueStep(step({ date: '2026-12-08' }), today)).toBe(false);
    expect(isOverdueStep(step({}), today)).toBe(false); // sem prazo, sem vencimento
    expect(isOverdueStep(step({ date: 'lixo' }), today)).toBe(false); // dado inválido não inventa vencimento
  });

  it('overdueSteps: só os vencidos, na ordem', () => {
    const g = goal([
      step({ id: '1', date: '2026-11-30' }),
      step({ id: '2', date: '2026-12-20' }),
      step({ id: '3', date: '2026-11-01', done: true }),
      step({ id: '4' }),
    ]);
    expect(overdueSteps(g, today).map((s) => s.id)).toEqual(['1']);
  });

  it('cenário do teste real: "Confirmar o lugar até novembro" está vencido em dezembro', () => {
    const reveillon = goal([
      step({ id: '1', title: 'Definir o valor total do casal', done: true }),
      step({ id: '2', title: 'Confirmar o lugar até novembro', date: '2026-11-30' }),
    ]);
    const confirm = reveillon.steps[1];
    expect(isOverdueStep(confirm, today)).toBe(true);
    expect(overdueSteps(reveillon, today)).toHaveLength(1);
  });

  it('migrateGoalStepDates: estado salvo sem prazo ganha 30/11/2026; o resto não é tocado', () => {
    const legacy = goal([
      step({ id: '1', title: 'Confirmar o lugar até novembro' }),
      step({ id: '2', title: 'Confirmar o lugar até novembro', date: '2026-11-15' }),
      step({ id: '3', title: 'Confirmar o lugar até novembro', done: true }),
      step({ id: '4', title: 'Outro passo' }),
    ]);
    const out = migrateGoalStepDates([legacy])[0].steps;
    expect(out[0].date).toBe('2026-11-30');
    expect(out[1].date).toBe('2026-11-15'); // prazo próprio fica
    expect(out[2].date).toBeUndefined(); // concluído não ganha prazo
    expect(out[3].date).toBeUndefined();
  });

  it('migrateStoredState aplica a migração ao carregar o estado antigo', () => {
    const s = seedState();
    s.goals = [goal([step({ id: '2', title: 'Confirmar o lugar até novembro' })])];
    const m = migrateStoredState(s);
    expect(m.goals[0].steps[0].date).toBe('2026-11-30');
  });
});

describe('P1-9 (nota P1-8) — dia do vencimento da conta é 1–31, sem dia inventado', () => {
  it('parseIntegerInput: dia 15 vale; 0, 32, vazio e texto travam', () => {
    expect(parseIntegerInput('15', 1, 31).value).toBe(15);
    expect(parseIntegerInput('1', 1, 31).value).toBe(1);
    expect(parseIntegerInput('31', 1, 31).value).toBe(31);
    for (const bad of ['0', '32', '45', '', 'abc']) {
      expect(parseIntegerInput(bad, 1, 31).ok, bad).toBe(false);
    }
  });
});

describe('refino 22/12 — purge dos exemplos do seed antigo', () => {
  it('migrateStoredState remove exemplos intocados e mantém dado do casal', () => {
    const s = seedState();
    s.tasks = [
      { id: 'seed', title: 'Agendar revisão do carro', owner: 'ambos', done: false, priority: 'media', createdAt: '2026-12-07T00:00:00.000Z', isSeed: true },
      { id: 'real', title: 'Comprar pilhas', owner: 'ambos', done: false, priority: 'media', createdAt: '2026-12-07T00:00:00.000Z' },
    ];
    s.bills = [{ id: 'b', name: 'Internet', amount: 129.9, dueDay: 15, payer: 'rhayanne', paidMonths: [] }];
    s.goals = [{ id: 'g', title: 'Guardar para o Réveillon', owner: 'ambos', year: 2027, steps: [
      { id: '1', title: 'Definir o valor total do casal', done: true },
      { id: '2', title: 'Separar R$ 100 por semana', done: false },
      { id: '3', title: 'Confirmar o lugar até novembro', date: '2026-11-30', done: false },
    ] }];
    const m = migrateStoredState(s);
    expect(m.tasks.map((t) => t.id)).toEqual(['real']);
    expect(m.bills).toHaveLength(0);
    expect(m.goals).toHaveLength(0);
  });
});

describe('P2-11 — guia de primeira vez (primeira vitória em 2 minutos)', () => {
  const shoppingItem = (): import('./types').ShoppingItem => ({
    id: 'i1', listId: 'mercado', name: 'Arroz', bought: false,
    month: '2026-12', createdAt: '2026-12-07T00:00:00.000Z',
  });
  const wishlistItem = (): import('./types').WishlistItem => ({
    id: 'w1', name: 'Airfryer', createdAt: '2026-12-07T00:00:00.000Z', status: 'resfriando',
  });

  it('seed: guia pendente, 0 de 3 — as tarefas de exemplo não contam como progresso', () => {
    const s = seedState();
    expect(s.guide.status).toBe('pending');
    expect(s.tasks.every((t) => t.isSeed)).toBe(true);
    const p = guideProgress(s);
    expect(p.doneCount).toBe(0);
    expect(p.total).toBe(3);
    expect(nextGuideStep(s)).toBe('bastao');
    expect(isGuideComplete(s)).toBe(false);
    expect(hasUserData(s)).toBe(false);
  });

  it('passo 1 (Bastão): marca com run ativo, com histórico ou com tarefa do casal — nunca com o exemplo', () => {
    const run = seedState();
    run.activeRun = {
      id: 'r', templateId: 'louca', templateName: 'Louça',
      startedAt: '2026-12-07T00:00:00.000Z', steps: [], urgent: false, cancelled: false,
    };
    expect(guideProgress(run).steps[0].done).toBe(true);

    const hist = seedState();
    hist.history = [{ id: 'h', date: '2026-12-07', title: 'Lavar a louça', doneBy: 'marcos', handoffs: 0 }];
    expect(guideProgress(hist).steps[0].done).toBe(true);

    const task = seedState();
    task.tasks = [...task.tasks, {
      id: 't9', title: 'Comprar pilhas', owner: 'ambos', done: false,
      priority: 'media', createdAt: '2026-12-07T00:00:00.000Z',
    }];
    expect(guideProgress(task).steps[0].done).toBe(true);
    // Só o exemplo: não marca.
    expect(guideProgress(seedState()).steps[0].done).toBe(false);
  });

  it('passos 2 e 3: item na lista e Desejo marcam; o próximo passo é sempre o primeiro incompleto, na ordem', () => {
    const s = seedState();
    s.shoppingItems = [shoppingItem()];
    expect(guideProgress(s).steps[1].done).toBe(true);
    expect(guideProgress(s).steps[2].done).toBe(false);
    // Passo 1 ainda falta — ele vem antes na ordem, mesmo com o 2 feito.
    expect(nextGuideStep(s)).toBe('bastao');
    s.wishlist = [wishlistItem()];
    expect(guideProgress(s).steps[2].done).toBe(true);
    expect(nextGuideStep(s)).toBe('bastao');
    s.history = [{ id: 'h', date: '2026-12-07', title: 'Lavar a louça', doneBy: 'marcos', handoffs: 0 }];
    expect(isGuideComplete(s)).toBe(true);
    expect(nextGuideStep(s)).toBeNull();

    // Ordem: com o passo 1 feito, o próximo é o 2; com o 2 feito, o 3.
    const ordered = seedState();
    ordered.history = [{ id: 'h', date: '2026-12-07', title: 'Lavar a louça', doneBy: 'marcos', handoffs: 0 }];
    expect(nextGuideStep(ordered)).toBe('compras');
    ordered.shoppingItems = [shoppingItem()];
    expect(nextGuideStep(ordered)).toBe('desejo');
  });

  it('3 de 3: completo e sem próximo passo', () => {
    const s = seedState();
    s.history = [{ id: 'h', date: '2026-12-07', title: 'Lavar a louça', doneBy: 'rhayanne', handoffs: 0 }];
    s.shoppingItems = [shoppingItem()];
    s.wishlist = [wishlistItem()];
    expect(guideProgress(s).doneCount).toBe(3);
    expect(isGuideComplete(s)).toBe(true);
    expect(nextGuideStep(s)).toBeNull();
  });

  it('hasUserData: falso no seed; verdadeiro com compra, marcação de hábito, conta paga ou lista própria', () => {
    expect(hasUserData(seedState())).toBe(false);

    const purchase = seedState();
    purchase.purchases = [{ id: 'p', itemName: 'Arroz', listId: 'mercado', date: '2026-12-07' }];
    expect(hasUserData(purchase)).toBe(true);

    const habit = seedState();
    habit.habits = [{ id: 'h1', name: 'Treino', owner: 'marcos', targetPerWeek: 3, color: '#0F766E' }];
    habit.habitLogs = [{ habitId: 'h1', date: '2026-12-07' }];
    expect(hasUserData(habit)).toBe(true);

    const bill = seedState();
    bill.bills = [{ id: 'b1', name: 'Internet', amount: 129.9, dueDay: 15, payer: 'rhayanne', paidMonths: ['2026-12'] }];
    expect(hasUserData(bill)).toBe(true);

    const list = seedState();
    list.shoppingLists = [...list.shoppingLists, {
      id: 'pet', name: 'Pet', icon: 'list', isCustom: true, createdAt: '2026-12-07T00:00:00.000Z',
    }];
    expect(hasUserData(list)).toBe(true);
  });

  it('migrateStoredState: estado antigo sem guia vira concluído com dados, pendente sem dados, e nunca sobrescreve escolha feita', () => {
    const legacy = (withData: boolean): import('./types').AppState => {
      const s = seedState();
      (s as unknown as { guide?: unknown }).guide = undefined;
      if (withData) s.purchases = [{ id: 'p', itemName: 'Arroz', listId: 'mercado', date: '2026-12-07' }];
      return s;
    };
    expect(migrateStoredState(legacy(true)).guide.status).toBe('done');
    expect(migrateStoredState(legacy(false)).guide.status).toBe('pending');

    const skipped = seedState();
    skipped.guide = { status: 'skipped' };
    skipped.purchases = [{ id: 'p', itemName: 'Arroz', listId: 'mercado', date: '2026-12-07' }];
    expect(migrateStoredState(skipped).guide.status).toBe('skipped');

    const done = seedState();
    done.guide = { status: 'done' };
    expect(migrateStoredState(done).guide.status).toBe('done');
  });
});
