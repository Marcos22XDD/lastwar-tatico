import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { useStore } from '../../src/lib/store';
import { formatCountdown } from '../../src/lib/alarm';
import { PEOPLE } from '../../src/lib/types';
import { styles, Screen, ProfileSwitcher, GREEN, GREEN_TINT, INK, MUTED, FAINT } from '../../src/components/ui';
import { Icon } from '../../src/components/icons';
import { FirstRunGuide } from '../../src/components/FirstRunGuide';
import { todayISO } from '../../src/lib/seed';
import { formatBRL } from '../../src/lib/pricing';
import { buildWeeklySummary } from '../../src/lib/positive';
import { monthTotal } from '../../src/lib/shopping';
import { currentMonth } from '../../src/lib/seed';

export default function HojeScreen() {
  const { visible, state } = useStore();
  const today = todayISO();
  const month = currentMonth();
  const todaysEvents = visible.events.filter((e) => e.date === today);
  const openTasks = visible.tasks.filter((t) => !t.done);
  const run = state.activeRun;
  const currentStep = run?.steps.find((s) => s.status === 'running' || s.status === 'paused' || s.status === 'ringing');
  const shoppingTotal = monthTotal(state.shoppingItems, month);
  // P2-13: UM resumo curto da semana, só com dados reais (listas já
  // filtradas por privacidade: "Só meu" nunca vaza por agregação).
  // Sem dados, mostra "sem dados" — nunca inventa número.
  const weekly = React.useMemo(
    () => buildWeeklySummary({ wishlist: visible.wishlist, habitLogs: visible.habitLogs, settings: state.conscious, month }),
    [visible.wishlist, visible.habitLogs, state.conscious, month],
  );
  const [now, setNow] = React.useState(Date.now());
  React.useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const remaining = currentStep?.endsAt ? Math.max(0, new Date(currentStep.endsAt).getTime() - now) : null;

  return (
    <Screen tab>
      <View style={{ marginBottom: 16 }}>
        <Text style={{ fontSize: 12, fontWeight: '700', letterSpacing: 1.1, textTransform: 'uppercase', color: GREEN }}>
          {new Date(`${today}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
        </Text>
        <Text style={[styles.title, { marginTop: 4 }]}>Olá, {PEOPLE[state.currentPerson].name}</Text>
        <Text style={styles.subtitle}>O que vocês resolvem juntos hoje?</Text>
      </View>
      <ProfileSwitcher />
      {/* P2-11: guia de primeira vez — some sozinho depois de feito ou pulado. */}
      <FirstRunGuide />

      {run && currentStep && (
        <Link href="/(tabs)/bastao" asChild>
          {/* Style achatado: o filho de <Link asChild> é um <Slot> do expo-router,
              que lança erro se receber style como array. */}
          <Pressable style={StyleSheet.flatten([styles.card, { backgroundColor: GREEN_TINT, marginTop: 14 }])}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="baton" size={16} color={GREEN} />
              <Text style={{ fontWeight: '600', fontSize: 15, color: GREEN }}>Bastão: {run.templateName}</Text>
            </View>
            <Text style={{ fontSize: 15, marginTop: 4 }}>{currentStep.title} — {PEOPLE[currentStep.holder].name}</Text>
            <Text style={{ fontSize: 30, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.5, marginTop: 4 }}>
              {currentStep.status === 'paused' ? 'Pausado' : remaining != null ? formatCountdown(remaining) : '—'}
            </Text>
            <Text style={styles.small}>Toque para abrir o Bastão</Text>
          </Pressable>
        </Link>
      )}

      {/* P2-13: resumo curto da semana — no máximo 5 linhas, só dados reais. */}
      <View style={styles.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="trend" size={16} color={INK} />
          <Text style={styles.section}>Resumo da semana</Text>
        </View>
        {!weekly.hasData && (
          <Text style={[styles.small, { marginTop: 4 }]}>
            Nada registrado ainda. Hábitos, desejos e economia da semana aparecem aqui.
          </Text>
        )}
        {weekly.hasData && (
          <>
            {weekly.habitsDone > 0 && (
              <Text style={{ marginTop: 4, fontVariant: ['tabular-nums'] }}>
                • {weekly.habitsDone} {weekly.habitsDone === 1 ? 'hábito feito' : 'hábitos feitos'} esta semana
              </Text>
            )}
            {weekly.decisions > 0 && (
              <Text style={{ marginTop: 4, fontVariant: ['tabular-nums'] }}>
                • {weekly.decisions} {weekly.decisions === 1 ? 'decisão consciente' : 'decisões conscientes'} esta semana
              </Text>
            )}
            {weekly.savedThisWeek > 0 && (
              <Text style={{ marginTop: 4, fontVariant: ['tabular-nums'] }}>
                • Economizamos {formatBRL(weekly.savedThisWeek)} desistindo esta semana
              </Text>
            )}
            {(weekly.saving.paidThisMonth || weekly.saving.savedThisMonth > 0) && (
              <Text style={{ marginTop: 4, fontVariant: ['tabular-nums'] }}>
                • Já se pagou: {formatBRL(weekly.saving.savedThisMonth)} de {formatBRL(weekly.saving.goal)} ({weekly.saving.pct}%)
              </Text>
            )}
            {weekly.topTrigger && (
              <Text style={{ marginTop: 4, fontVariant: ['tabular-nums'] }}>
                • Gatilho mais comum: {weekly.topTrigger.label} ({weekly.topTrigger.count}x)
              </Text>
            )}
          </>
        )}
        <Link href="/(tabs)/compras" asChild>
          <Pressable style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 32 }}>
            <Text style={{ color: GREEN, fontWeight: '600', fontSize: 14 }}>Ver Vitórias e Radar</Text>
            <Icon name="chevronRight" size={15} color={GREEN} />
          </Pressable>
        </Link>
      </View>

      <View style={[styles.card, { marginTop: 12 }]}>
        <Text style={styles.section}>Hoje</Text>
        {todaysEvents.length === 0 && <Text style={styles.small}>Nenhum compromisso hoje.</Text>}
        {todaysEvents.map((e) => (
          <Text key={e.id} style={{ marginTop: 6, fontSize: 15 }}>{e.time ? `${e.time} · ` : ''}{e.title}</Text>
        ))}
        <Text style={[styles.section, { marginTop: 12 }]}>Tarefas em aberto ({openTasks.length})</Text>
        {openTasks.slice(0, 5).map((t) => (
          <Text key={t.id} style={{ marginTop: 6, fontSize: 15 }}>{t.title}{t.isPrivate ? <> <Icon name="lock" size={13} color="#6B7280" /> só meu</> : ''}</Text>
        ))}
        {openTasks.length === 0 && <Text style={styles.small}>Tudo feito por aqui.</Text>}
      </View>

      <View style={styles.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="cart" size={16} color={INK} />
          <Text style={styles.section}>Compras do mês</Text>
        </View>
        <Text style={{ fontSize: 24, fontWeight: '700', marginTop: 6, fontVariant: ['tabular-nums'], letterSpacing: -0.4 }}>{formatBRL(shoppingTotal)}</Text>
        <Text style={styles.small}>
          {state.shoppingItems.filter((i) => i.month === month && !i.bought).length} itens faltando ·{' '}
          {state.pantry.length} produtos na despensa
        </Text>
        <Link href="/(tabs)/compras" asChild>
          <Pressable style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 32 }}>
            <Text style={{ color: GREEN, fontWeight: '600', fontSize: 14 }}>Abrir Compras</Text>
            <Icon name="chevronRight" size={15} color={GREEN} />
          </Pressable>
        </Link>
      </View>

      <View style={styles.card}>
        <Text style={styles.section}>Metas 2027</Text>
        {visible.goals.map((g) => {
          const done = g.steps.filter((s) => s.done).length;
          return <Text key={g.id} style={{ marginTop: 4 }}>{g.title} — {done}/{g.steps.length} passos</Text>;
        })}
        {visible.goals.length === 0 && <Text style={styles.small}>Nenhuma meta ainda — crie a primeira em Mais → Metas.</Text>}
      </View>
      <View style={{ height: 24 }} />
    </Screen>
  );
}
