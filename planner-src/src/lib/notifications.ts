/**
 * Notificações — Expo (expo-notifications).
 *
 * Duas camadas, como no app Next.js (docs/push-setup.md):
 * 1. LOCAL (no aparelho): ao iniciar/retomar/assumir uma etapa do Bastão,
 *    o app agenda o alarme do fim da etapa e o chamado do fim da
 *    tolerância (5 min, ou 0 se urgente). O sistema operacional dispara
 *    mesmo com o app fechado. Funciona sem servidor.
 * 2. PUSH DO SERVIDOR (Expo Push): quando a tolerância vence e ninguém
 *    concluiu, a Edge Function push-handoff envia um push para o OUTRO
 *    parceiro. Precisa de token Expo registrado (registerPushToken) e,
 *    no iOS, de APNs configurado no projeto EAS/Firebase (ver README).
 *
 * Sem a camada 2, a camada 1 continua funcionando: quem está com a
 * tarefa recebe o alarme no próprio celular.
 */
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase, easProjectId } from './supabase';
import { effectiveNotificationTimes } from './alarm';
import {
  buildHandoffContent, buildRingContent,
  type BastaoNotificationData,
} from './notificationContent';
import type { PersonId } from './types';

export {
  buildHandoffContent, buildRingContent, isBastaoNotificationData,
  type BastaoNotificationData,
} from './notificationContent';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function requestNotificationPermission(): Promise<boolean> {
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

/**
 * Agenda as notificações de uma etapa do Bastão — idempotente por
 * (runId, stepIndex): cancela o par anterior antes de agendar, então
 * recomeçar/retomar/assumir a mesma etapa nunca deixa notificações
 * duplicadas ou órfãs no sistema. `ringAt`/`handoffAt` nulos significam
 * "não agendar esse" (ex.: o toque já disparou e só o chamado pendente
 * continua). Os horários passam por `effectiveNotificationTimes`: nenhum
 * gatilho fica no passado (gatilho passado dispara na hora e era assim
 * que toque + chamado chegavam juntos) e a tolerância de 5 min é
 * garantida para tarefa normal; urgente tem chamado junto com o toque.
 */
export async function scheduleStepNotifications(opts: {
  runId: string;
  stepIndex: number;
  stepTitle: string;
  holder: PersonId;
  holderName: string;
  otherName: string;
  ringAt: Date | null;
  handoffAt: Date | null;
  urgent: boolean;
  isPrivate?: boolean;
}): Promise<void> {
  const ringId = `bastao:${opts.runId}:${opts.stepIndex}:ring`;
  const handoffId = `bastao:${opts.runId}:${opts.stepIndex}:handoff`;
  const isPrivate = opts.isPrivate ?? false;
  // Cancela antes de agendar: o mesmo identificador reagendado sem
  // cancelar deixava o par antigo vivo (duplicata / órfão).
  await cancelStepNotifications(opts.runId, opts.stepIndex);
  const times = effectiveNotificationTimes({
    ringAt: opts.ringAt,
    handoffAt: opts.handoffAt,
    urgent: opts.urgent,
    now: new Date(),
  });
  if (times.ringAt != null) {
    const content = buildRingContent({ stepTitle: opts.stepTitle, holderName: opts.holderName, isPrivate });
    await Notifications.scheduleNotificationAsync({
      identifier: ringId,
      content: {
        title: content.title,
        body: content.body,
        sound: 'default',
        data: { screen: 'bastao', kind: 'ring', runId: opts.runId, stepIndex: opts.stepIndex } satisfies BastaoNotificationData,
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: times.ringAt },
    });
  }
  if (times.handoffAt != null) {
    const content = buildHandoffContent({ stepTitle: opts.stepTitle, holderName: opts.holderName, otherName: opts.otherName, isPrivate });
    await Notifications.scheduleNotificationAsync({
      identifier: handoffId,
      content: {
        title: content.title,
        body: content.body,
        sound: 'default',
        data: { screen: 'bastao', kind: 'handoff', runId: opts.runId, stepIndex: opts.stepIndex } satisfies BastaoNotificationData,
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: times.handoffAt },
    });
  }
}

export async function cancelStepNotifications(runId: string, stepIndex: number): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(`bastao:${runId}:${stepIndex}:ring`).catch((err: unknown) => {
    console.warn('[bastao] falha ao cancelar notificação de toque', runId, stepIndex, err);
  });
  await Notifications.cancelScheduledNotificationAsync(`bastao:${runId}:${stepIndex}:handoff`).catch((err: unknown) => {
    console.warn('[bastao] falha ao cancelar notificação de chamado', runId, stepIndex, err);
  });
}

/**
 * Cancela notificações órfãs do Bastão — ex.: run duplicado por toque
 * duplo, ou run encerrado com o app morto. Com `keepRunId`, preserva o
 * par do run ativo. Sem run ativo, tudo que é `bastao:*` é órfão.
 */
export async function cancelStaleBastaoNotifications(keepRunId: string | null): Promise<void> {
  let scheduled: Notifications.NotificationRequest[];
  try {
    scheduled = await Notifications.getAllScheduledNotificationsAsync();
  } catch (err) {
    console.warn('[bastao] não foi possível listar notificações agendadas', err);
    return;
  }
  for (const req of scheduled) {
    if (!req.identifier.startsWith('bastao:')) continue;
    if (keepRunId != null && req.identifier.startsWith(`bastao:${keepRunId}:`)) continue;
    await Notifications.cancelScheduledNotificationAsync(req.identifier).catch((err: unknown) => {
      console.warn('[bastao] falha ao cancelar notificação órfã', req.identifier, err);
    });
  }
}

/** Registra o token Expo Push do aparelho em device_tokens (Supabase).
 *  P2-12: sem EAS projectId real (placeholder 00000000-… até `eas init`)
 *  nem tenta — getExpoPushTokenAsync com projectId falso falha. É chamado
 *  pelo store uma vez por sessão, depois do login, com o `person` do
 *  vínculo do domicílio (o RLS 0006 exige person = my_person); sem
 *  login, nunca é chamado. Na web ou sem permissão, retorna null. */
export async function registerPushToken(person: PersonId, householdId: string): Promise<string | null> {
  if (!supabase) return null;
  if (!easProjectId || easProjectId === '00000000-0000-0000-0000-000000000000') return null;
  const ok = await requestNotificationPermission();
  if (!ok) return null;
  let token: string;
  try {
    token = (await Notifications.getExpoPushTokenAsync({ projectId: easProjectId })).data;
  } catch {
    return null;
  }
  if (!token) return null;
  await supabase.from('device_tokens').upsert(
    { household_id: householdId, person, platform: Platform.OS === 'ios' ? 'ios' : 'android', token },
    { onConflict: 'token' },
  );
  return token;
}
