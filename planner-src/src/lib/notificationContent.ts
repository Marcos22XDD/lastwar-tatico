/**
 * Conteúdo das notificações do Bastão — puro, sem React Native nem
 * expo-notifications, para poder ser testado com vitest.
 *
 * Zero Trust na tela de bloqueio: o texto nunca inclui o título de uma
 * etapa privada ("Só meu") nem detalhe sensível — saúde, compromisso,
 * conteúdo de item privado. O payload de deep link também só carrega
 * roteamento (tela/tipo/run/etapa), nunca o conteúdo da tarefa.
 * Título e corpo são texto puro, sem emoji (protocolo: zero emoji como
 * ícone de UI — e a notificação é texto de UI na tela de bloqueio).
 */

/** Payload carregado no toque da notificação. Só roteamento. */
export interface BastaoNotificationData {
  screen: 'bastao';
  kind: 'ring' | 'handoff';
  runId: string;
  stepIndex: number;
}

/** Guarda do deep link: só navega quando o payload é do Bastão. Qualquer
 *  outro formato (push antigo, payload estranho) é ignorado — fail closed. */
export function isBastaoNotificationData(data: unknown): data is BastaoNotificationData {
  if (typeof data !== 'object' || data === null) return false;
  const d = data as Record<string, unknown>;
  return (
    d.screen === 'bastao' &&
    (d.kind === 'ring' || d.kind === 'handoff') &&
    typeof d.runId === 'string' &&
    typeof d.stepIndex === 'number'
  );
}

export interface StepNotificationContent {
  title: string;
  body: string;
}

/**
 * Texto do toque de fim da etapa. Etapa privada ("Só meu") nunca expõe o
 * título na tela de bloqueio — nem o nome da tarefa, nem detalhe algum.
 */
export function buildRingContent(opts: { stepTitle: string; holderName: string; isPrivate: boolean }): StepNotificationContent {
  if (opts.isPrivate) {
    return {
      title: 'Tempo da sua tarefa acabou',
      body: `${opts.holderName}, toque para concluir ou passar o bastão.`,
    };
  }
  return {
    title: `Tempo acabou: ${opts.stepTitle}`,
    body: `${opts.holderName}, o tempo acabou. Toque para concluir ou passar o bastão.`,
  };
}

/**
 * Texto do chamado do fim da tolerância. Etapa privada nunca nomeia a
 * tarefa nem diz quem "não concluiu" o quê — só chama o outro parceiro.
 */
export function buildHandoffContent(opts: { stepTitle: string; holderName: string; otherName: string; isPrivate: boolean }): StepNotificationContent {
  if (opts.isPrivate) {
    return {
      title: `${opts.otherName}, sua vez?`,
      body: 'Uma tarefa precisa de você. Toque para ver e assumir.',
    };
  }
  return {
    title: `${opts.otherName}, sua vez?`,
    body: `${opts.holderName} não concluiu "${opts.stepTitle}". Você pode assumir.`,
  };
}
