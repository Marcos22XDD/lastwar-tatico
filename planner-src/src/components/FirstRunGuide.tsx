/**
 * Guia de primeira vez (P2-11) — card da tela Hoje + dica dos estados vazios.
 *
 * O card só existe enquanto o guia está pendente E os dados locais já
 * carregaram (`hydrated`): antes da hidratação o estado é só o seed e
 * um usuário antigo veria o guia piscar por um instante até a migração
 * marcar como concluído (ver store.tsx). Concluído ou pulado, o
 * componente some — e o estado persistido garante que nunca volta.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { useStore } from '../lib/store';
import { GUIDE_STEPS, guideProgress, nextGuideStep, type GuideStepId } from '../lib/first-run-guide';
import { styles, Btn, GREEN, GREEN_DARK, GREEN_TINT, INK, MUTED, FAINT } from './ui';
import { Icon, CheckBox } from './icons';

export function FirstRunGuide() {
  const { state, hydrated, dismissGuide, markGuideDone } = useStore();
  if (!hydrated || state.guide.status !== 'pending') return null;
  const progress = guideProgress(state);

  // Estado "feito": os 3 passos estão marcados de verdade. Mostra a
  // vitória e some de vez no "Fechar" — sem fechar sozinho antes de
  // o casal ver que conseguiu.
  if (progress.doneCount === progress.total) {
    return (
      <View style={StyleSheet.flatten([styles.card, { backgroundColor: GREEN_TINT, marginTop: 12 }])}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="trophy" size={18} color={GREEN} />
          <Text style={{ fontWeight: '600', fontSize: 16 }}>Primeira vitória!</Text>
        </View>
        <Text style={{ marginTop: 6, lineHeight: 20 }}>
          Vocês fizeram os 3 primeiros passos: começaram um Bastão, colocaram um item na lista e
          adicionaram um Desejo. A partir daqui o app já mostra o que vocês fazem de verdade.
        </Text>
        <View style={{ marginTop: 12 }}>
          <Btn title="Fechar" onPress={markGuideDone} />
        </View>
      </View>
    );
  }

  const pct = Math.round((progress.doneCount / progress.total) * 100);
  return (
    <View style={StyleSheet.flatten([styles.card, { backgroundColor: '#FFFFFF', marginTop: 12 }])}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Icon name="sparkles" size={17} color={GREEN} />
        <Text style={{ fontWeight: '600', fontSize: 16 }}>Primeiros passos do casal</Text>
      </View>
      <Text style={[styles.small, { marginTop: 4 }]}>
        Três passos rápidos para o app começar a mostrar a rotina de vocês.
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 }}>
        <View style={{ flex: 1, height: 5, backgroundColor: '#E9ECEA', borderRadius: 3, overflow: 'hidden' }}>
          <View style={{ height: 5, width: `${pct}%`, backgroundColor: GREEN }} />
        </View>
        <Text style={{ fontWeight: '600', color: MUTED, fontSize: 13, fontVariant: ['tabular-nums'] }}>{progress.doneCount} de {progress.total}</Text>
      </View>
      {GUIDE_STEPS.map((step) => {
        const done = progress.steps.find((s) => s.id === step.id)?.done ?? false;
        return (
          <Link key={step.id} href={step.href} asChild>
            {/* Filho de <Link asChild> é um <Slot>: style precisa ser
                objeto único, nunca array (ver index.tsx). */}
            <Pressable
              style={{
                flexDirection: 'row', alignItems: 'center', gap: 10,
                marginTop: 4, paddingVertical: 10, minHeight: 48,
              }}
            >
              <CheckBox checked={done} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '600', fontSize: 15, color: done ? MUTED : INK }}>
                  {step.title}{done ? ' — feito' : ''}
                </Text>
                <Text style={styles.small}>{step.subtitle}</Text>
              </View>
              {!done && <Icon name="chevronRight" size={17} color={FAINT} />}
            </Pressable>
          </Link>
        );
      })}
      <Pressable onPress={dismissGuide} style={{ marginTop: 12, alignItems: 'center', paddingVertical: 4 }}>
        <Text style={{ color: MUTED, fontWeight: '600', fontSize: 14 }}>Pular guia</Text>
      </Pressable>
    </View>
  );
}

/**
 * Dica curta para os estados vazios (Bastão, Compras, Vitórias, Hábitos):
 * em vez de só mostrar zeros, aponta o próximo passo do guia.
 * Quando o passo já acontece nesta tela (`here`), vira texto sem link —
 * o botão/ campo está logo acima, não há para onde navegar.
 * Some sozinha quando o guia não está pendente ou já está completo.
 */
export function GuideHint({ here }: { here?: GuideStepId }) {
  const { state, hydrated } = useStore();
  if (!hydrated || state.guide.status !== 'pending') return null;
  const next = nextGuideStep(state);
  if (!next) return null;
  const def = GUIDE_STEPS.find((s) => s.id === next);
  if (!def) return null;
  const progress = guideProgress(state);
  const text = `Guia rápido (${progress.doneCount}/3) — próximo passo: ${def.hint}`;
  if (here === next) {
    return <Text style={{ color: GREEN_DARK, fontWeight: '600', marginTop: 8, fontSize: 14 }}>{text}</Text>;
  }
  return (
    <Link href={def.href} asChild>
      <Pressable>
        <Text style={{ color: GREEN_DARK, fontWeight: '600', marginTop: 8, fontSize: 14 }}>{text}</Text>
      </Pressable>
    </Link>
  );
}
