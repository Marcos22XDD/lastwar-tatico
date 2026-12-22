/**
 * Lógica pura do alarme do Passa o Bastão — sem dependência de React,
 * Supabase ou notificações, para poder ser testada com durações curtas.
 * Portada de planner-do-casal-app/src/lib/alarm.ts (mesmas regras).
 *
 * - Cada etapa tem uma duração. Ao iniciar, endsAt = agora + duração.
 * - Quando o tempo acaba, a etapa fica "ringing" e começa a tolerância:
 *   5 minutos, ou 0 se a tarefa for urgente.
 * - Se ninguém concluir dentro da tolerância, o outro parceiro é chamado
 *   (é o momento em que o servidor deve enviar o push — ver
 *   supabase/functions/push-handoff).
 * - "Assumir" troca o responsável e REINICIA a contagem do zero.
 * - "Passar" troca o responsável e MANTÉM a contagem (e a tolerância).
 * - Pausar congela o tempo restante; retomar continua de onde parou.
 * - Concluir uma etapa agenda a próxima respeitando a espera.
 */

import type { ChoreStepStatus } from './types';

export const GRACE_MINUTES = 5;

export interface AlarmSchedule {
  ringAt: Date;
  handoffAt: Date;
  /** IDs estáveis (string, no padrão do expo-notifications) por etapa. */
  notificationIds: { ring: string; handoff: string };
}

export function otherPerson(p: 'marcos' | 'rhayanne'): 'marcos' | 'rhayanne' {
  return p === 'marcos' ? 'rhayanne' : 'marcos';
}

export function notificationIdsFor(runId: string, stepIndex: number): { ring: string; handoff: string } {
  return { ring: `bastao:${runId}:${stepIndex}:ring`, handoff: `bastao:${runId}:${stepIndex}:handoff` };
}

export function scheduleForStep(opts: {
  runId: string;
  stepIndex: number;
  startsAt: Date;
  durationMin: number;
  urgent: boolean;
}): AlarmSchedule {
  const ringAt = new Date(opts.startsAt.getTime() + opts.durationMin * 60_000);
  const graceMs = opts.urgent ? 0 : GRACE_MINUTES * 60_000;
  return {
    ringAt,
    handoffAt: new Date(ringAt.getTime() + graceMs),
    notificationIds: notificationIdsFor(opts.runId, opts.stepIndex),
  };
}

export function remainingMs(endsAt: Date, now: Date): number {
  return Math.max(0, endsAt.getTime() - now.getTime());
}

export function isOverdue(schedule: AlarmSchedule, now: Date): boolean {
  return now.getTime() >= schedule.handoffAt.getTime();
}

export function isRinging(schedule: AlarmSchedule, now: Date): boolean {
  return now.getTime() >= schedule.ringAt.getTime() && now.getTime() < schedule.handoffAt.getTime();
}

export function nextStepStartsAt(doneAt: Date, waitAfterPreviousMin: number): Date {
  return new Date(doneAt.getTime() + waitAfterPreviousMin * 60_000);
}

/**
 * Horários efetivos das notificações de uma etapa, já com as travas que
 * impedem o bug do "as duas juntas": um gatilho no passado dispara na
 * hora no iOS/Android, então um `ringAt` vencido (reagendamento tardio,
 * app reaberto depois do fim) faria o toque E o chamado dispararem
 * juntos. Aqui nenhum gatilho fica no passado e a tolerância é
 * garantida: tarefa normal → chamado no mínimo 5 min depois do toque;
 * urgente → chamado junto com o toque (0 min, por decisão).
 */
export function effectiveNotificationTimes(opts: {
  ringAt: Date | null;
  handoffAt: Date | null;
  urgent: boolean;
  now: Date;
}): { ringAt: Date | null; handoffAt: Date | null } {
  const nowMs = opts.now.getTime();
  const ringAt =
    opts.ringAt == null
      ? null
      : opts.ringAt.getTime() > nowMs
        ? opts.ringAt
        : new Date(nowMs + 1000);
  if (opts.handoffAt == null) return { ringAt, handoffAt: null };
  if (opts.urgent) return { ringAt, handoffAt: ringAt ?? new Date(nowMs + 1000) };
  if (ringAt != null) {
    return {
      ringAt,
      handoffAt: new Date(Math.max(opts.handoffAt.getTime(), ringAt.getTime() + GRACE_MINUTES * 60_000)),
    };
  }
  // O toque já disparou (ex.: "Passar" com a etapa tocando): o chamado
  // mantém o horário original se ainda for futuro; se já passou, não há
  // nada a reagendar (ele já foi entregue).
  return { ringAt, handoffAt: opts.handoffAt.getTime() > nowMs ? opts.handoffAt : null };
}

export interface PassRescheduleTimes {
  ringAt: Date | null;
  handoffAt: Date | null;
}

/**
 * Horários ao "Passar" o bastão (troca o responsável, mantém a contagem).
 * O toque já disparado não é reagendado; só o chamado ainda pendente é
 * mantido, com o novo responsável. Etapa pausada usa o tempo restante.
 */
export function passRescheduleTimes(opts: {
  status: ChoreStepStatus;
  endsAt?: string;
  remainingMs?: number;
  urgent: boolean;
  now: Date;
}): PassRescheduleTimes {
  const graceMs = opts.urgent ? 0 : GRACE_MINUTES * 60_000;
  if (opts.status === 'paused') {
    if (opts.remainingMs == null || opts.remainingMs <= 0) return { ringAt: null, handoffAt: null };
    const ringAt = new Date(opts.now.getTime() + opts.remainingMs);
    return { ringAt, handoffAt: new Date(ringAt.getTime() + graceMs) };
  }
  if (opts.status === 'running' || opts.status === 'ringing') {
    if (!opts.endsAt) return { ringAt: null, handoffAt: null };
    const endsAt = new Date(opts.endsAt);
    if (opts.status === 'ringing') {
      const handoffAt = new Date(endsAt.getTime() + graceMs);
      return { ringAt: null, handoffAt: handoffAt.getTime() > opts.now.getTime() ? handoffAt : null };
    }
    if (endsAt.getTime() <= opts.now.getTime()) return { ringAt: null, handoffAt: null };
    return { ringAt: endsAt, handoffAt: new Date(endsAt.getTime() + graceMs) };
  }
  return { ringAt: null, handoffAt: null };
}

export function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
