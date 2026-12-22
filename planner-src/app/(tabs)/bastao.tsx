import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useStore } from '../../src/lib/store';
import { formatCountdown, otherPerson } from '../../src/lib/alarm';
import { PEOPLE } from '../../src/lib/types';
import { styles, Screen, ScreenHeader, Btn, GREEN, GREEN_TINT, ROSE, MUTED } from '../../src/components/ui';
import { Icon } from '../../src/components/icons';
import { GuideHint } from '../../src/components/FirstRunGuide';

export default function BastaoScreen() {
  const { state, hydrated, weeklyCounts, startChoreRun, completeCurrentStep, pauseCurrentStep, resumeCurrentStep, assumeCurrentStep, passCurrentStep, cancelChoreRun, startWaitingStepNow } = useStore();
  const run = state.activeRun;
  const step = run?.steps.find((s) => s.status === 'running' || s.status === 'paused' || s.status === 'ringing');
  const stepIndex = run && step ? run.steps.indexOf(step) : -1;
  const [now, setNow] = useState(Date.now());
  // Trava de toque duplo em Iniciar/Urgente (o store também trava, mas
  // o botão desabilitado dá o feedback imediato e evita o segundo toque).
  const [starting, setStarting] = useState(false);
  const handleStart = (templateId: string, urgent: boolean) => {
    if (starting) return;
    setStarting(true);
    void startChoreRun(templateId, urgent).finally(() => setStarting(false));
  };
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const remaining = step?.endsAt ? Math.max(0, new Date(step.endsAt).getTime() - now) : step?.remainingMs ?? null;

  // Cold start (ex.: abrir pelo toque na notificação com o app morto):
  // antes da hidratação o estado é só o seed, então mostrar o estado
  // vazio aqui piscaria por um instante. Mostra "Carregando…" até o
  // AsyncStorage devolver o run salvo — sem mudar nenhuma outra lógica.
  if (!hydrated) {
    return (
      <Screen tab>
        <Text style={styles.title}>Passa o Bastão</Text>
        <Text style={styles.empty}>Carregando…</Text>
      </Screen>
    );
  }

  return (
    <Screen tab>
      <ScreenHeader
        title="Passa o Bastão"
        icon="baton"
        subtitle="Tarefa com timer. Acabou o tempo, o outro é chamado para assumir."
      />

      {!run && (
        <>
          <Text style={[styles.section, { marginBottom: 10 }]}>Começar uma tarefa</Text>
          {state.templates.map((t) => (
            <View key={t.id} style={styles.card}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <Text style={{ fontWeight: '600', fontSize: 16 }}>{t.name}</Text>
                <Text style={[styles.small, { fontVariant: ['tabular-nums'] }]}>
                  {t.steps.reduce((acc, s) => acc + s.durationMin, 0)} min no total
                </Text>
              </View>
              <View style={{ marginTop: 8, gap: 4 }}>
                {t.steps.map((s, i) => (
                  <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: GREEN, width: 16, fontVariant: ['tabular-nums'] }}>{i + 1}</Text>
                    <Text style={{ flex: 1, fontSize: 14, color: '#3F4A45' }}>{s.title}</Text>
                    <Text style={[styles.small, { fontVariant: ['tabular-nums'] }]}>
                      {s.durationMin} min{s.waitAfterPreviousMin > 0 ? ` · espera ${s.waitAfterPreviousMin} min` : ''}
                    </Text>
                  </View>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
                <View style={{ flex: 1 }}><Btn title="Iniciar" disabled={starting} onPress={() => handleStart(t.id, false)} /></View>
                <View style={{ flex: 1 }}><Btn title="Urgente" icon="bolt" ghost disabled={starting} onPress={() => handleStart(t.id, true)} /></View>
              </View>
            </View>
          ))}
          <Text style={[styles.small, { marginBottom: 14 }]}>
            Normal: 5 minutos de tolerância antes de chamar o outro. Urgente: chama na hora.
          </Text>
        </>
      )}

      {run && step && (
        <View style={[styles.card, { backgroundColor: step.status === 'ringing' ? '#FBEAE9' : GREEN_TINT }]}>
          <Text style={{ fontWeight: '600', fontSize: 17 }}>{run.templateName}</Text>
          <Text style={{ fontSize: 16, marginTop: 6 }}>{step.title}</Text>
          <Text style={{ fontSize: 15, marginTop: 2 }}>Com: {PEOPLE[step.holder].name}</Text>
          <Text style={{ fontSize: 44, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'], marginTop: 8, color: step.status === 'ringing' ? ROSE : GREEN }}>
            {step.status === 'paused' ? 'Pausado' : remaining != null ? formatCountdown(remaining) : '—'}
          </Text>
          {step.status === 'ringing' && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="alarm" size={16} color={ROSE} />
              <Text style={{ color: ROSE, fontWeight: '600' }}>Tempo acabou! {run.urgent ? 'Urgente: o outro já foi chamado.' : 'Tolerância de 5 min correndo.'}</Text>
            </View>
          )}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            <Btn title="Concluir etapa" icon="check" onPress={() => void completeCurrentStep()} />
            {step.status === 'running' && <Btn title="Pausar" icon="pause" ghost onPress={() => void pauseCurrentStep()} />}
            {step.status === 'paused' && <Btn title="Retomar" icon="play" ghost onPress={() => void resumeCurrentStep()} />}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            <Btn title="Assumir (reinicia o tempo)" icon="assume" ghost onPress={() => void assumeCurrentStep()} />
            <Btn title="Passar (mantém o tempo)" icon="swap" ghost onPress={() => void passCurrentStep()} />
            <Btn title="Cancelar" danger onPress={() => void cancelChoreRun()} />
          </View>
          <Text style={[styles.small, { marginTop: 8 }]}>
            Assumir troca o responsável e reinicia a contagem. Passar troca o responsável e mantém a contagem.
          </Text>
          {run.steps.some((s) => s.status === 'waiting') && (
            <View style={{ marginTop: 12 }}>
              <Btn title="Começar próxima etapa agora" icon="play" ghost onPress={() => void startWaitingStepNow()} />
            </View>
          )}
          <Text style={[styles.small, { marginTop: 12 }]}>
            Próximas etapas: {run.steps.map((s, i) => `${i + 1}. ${s.title} (${s.status})`).join(' · ')}
          </Text>
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.section}>Histórico da semana</Text>
        <Text style={styles.small}>Marcos: {weeklyCounts.marcos} · Rhayanne: {weeklyCounts.rhayanne} tarefas concluídas nesta semana</Text>
        {state.history.slice(0, 10).map((h) => (
          <View key={h.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
            <Icon name="checkCircle" size={15} color={GREEN} />
            <Text>{h.title} — {PEOPLE[h.doneBy].name}{h.handoffs > 0 ? ` (${h.handoffs} repasse${h.handoffs > 1 ? 's' : ''})` : ''}</Text>
          </View>
        ))}
        {state.history.length === 0 && <Text style={styles.empty}>Nenhuma tarefa concluída ainda.</Text>}
        {/* P2-11: estado vazio aponta o próximo passo do guia, em vez de só mostrar zero. */}
        {state.history.length === 0 && <GuideHint here="bastao" />}
      </View>
      <View style={{ height: 24 }} />
    </Screen>
  );
}
