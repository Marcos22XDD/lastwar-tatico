import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useStore } from '../src/lib/store';
import { styles, Screen, Btn, Field, GREEN } from '../src/components/ui';
import { Icon, CheckBox } from '../src/components/icons';
import { todayISO } from '../src/lib/seed';
import { formatDateBR, isOverdueStep, overdueSteps, parseDateInput } from '../src/lib/dates';

export default function MetasScreen() {
  const { visible, addGoal, toggleGoalStep, rescheduleGoalStep, removeGoalStep } = useStore();
  const [title, setTitle] = useState('');
  // Passo em remarcação: "metaId:passoId" → texto da nova data (DD/MM/AAAA).
  const [rescheduling, setRescheduling] = useState('');
  const [newDate, setNewDate] = useState('');
  const [rescheduleError, setRescheduleError] = useState('');
  const today = todayISO();
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={styles.title}>Metas</Text>
        <Icon name="target" size={20} color={GREEN} />
      </View>
      <Text style={styles.subtitle}>Metas do ano, quebradas em passos pequenos.</Text>
      <View style={[styles.card, { marginTop: 12, flexDirection: 'row', gap: 8 }]}>
        <View style={{ flex: 1 }}><Field placeholder="Nova meta para 2027…" value={title} onChangeText={setTitle} /></View>
        <Btn title="Adicionar" onPress={() => { if (title.trim()) { addGoal(title.trim(), 'ambos'); setTitle(''); } }} />
      </View>
      {visible.goals.map((g) => {
        const done = g.steps.filter((s) => s.done).length;
        const overdue = overdueSteps(g, today);
        return (
          <View key={g.id} style={styles.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ fontWeight: '700', fontSize: 16, flex: 1 }}>{g.title}</Text>
              {overdue.length > 0 && (
                <Text style={{ color: '#B91C1C', fontWeight: '800', fontSize: 13 }}>
                  Vencida · {overdue.length} {overdue.length === 1 ? 'passo' : 'passos'}
                </Text>
              )}
            </View>
            <Text style={[styles.small, { fontVariant: ['tabular-nums'] }]}>{done}/{g.steps.length} passos concluídos</Text>
            {g.steps.map((s) => {
              const isOverdue = isOverdueStep(s, today);
              const key = `${g.id}:${s.id}`;
              const editing = rescheduling === key;
              return (
                <View key={s.id} style={{ marginTop: 6 }}>
                  <Pressable onPress={() => toggleGoalStep(g.id, s.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <CheckBox checked={s.done} size={18} />
                    <Text style={{ flex: 1, textDecorationLine: s.done ? 'line-through' : 'none' }}>{s.title}</Text>
                  </Pressable>
                  {s.date && !s.done && (
                    <Text style={[{ marginLeft: 26, fontVariant: ['tabular-nums'] }, styles.small, isOverdue && { color: '#B91C1C', fontWeight: '700' }]}>
                      {isOverdue ? `Vencida — prazo era ${formatDateBR(s.date)}` : `Prazo: ${formatDateBR(s.date)}`}
                    </Text>
                  )}
                  {isOverdue && (
                    <View style={{ marginLeft: 26, marginTop: 4 }}>
                      {editing ? (
                        <View>
                          <Field placeholder="Nova data (DD/MM/AAAA)" value={newDate} onChangeText={(t) => { setNewDate(t); if (rescheduleError) setRescheduleError(''); }} />
                          {rescheduleError ? <Text style={{ color: '#B91C1C', marginTop: 4 }}>{rescheduleError}</Text> : null}
                          <View style={{ flexDirection: 'row', gap: 12, marginTop: 6 }}>
                            <Pressable onPress={() => {
                              const parsed = parseDateInput(newDate);
                              if (!parsed.ok) { setRescheduleError(parsed.error); return; }
                              rescheduleGoalStep(g.id, s.id, parsed.iso);
                              setRescheduling(''); setNewDate(''); setRescheduleError('');
                            }}><Text style={{ color: GREEN, fontWeight: '700' }}>Salvar nova data</Text></Pressable>
                            <Pressable onPress={() => { setRescheduling(''); setNewDate(''); setRescheduleError(''); }}><Text style={{ color: '#6B7280', fontWeight: '700' }}>Cancelar</Text></Pressable>
                          </View>
                        </View>
                      ) : (
                        <View style={{ flexDirection: 'row', gap: 12 }}>
                          <Pressable onPress={() => { setRescheduling(key); setNewDate(''); setRescheduleError(''); }}><Text style={{ color: GREEN, fontWeight: '700' }}>Remarcar</Text></Pressable>
                          <Pressable onPress={() => toggleGoalStep(g.id, s.id)}><Text style={{ color: GREEN, fontWeight: '700' }}>Concluir</Text></Pressable>
                          <Pressable onPress={() => removeGoalStep(g.id, s.id)}><Text style={{ color: '#B91C1C', fontWeight: '700' }}>Remover</Text></Pressable>
                        </View>
                      )}
                    </View>
                  )}
                </View>
              );
            })}
            {g.steps.length === 0 && <Text style={[styles.small, { marginTop: 6 }]}>Sem passos ainda — quebre a meta em ações pequenas.</Text>}
          </View>
        );
      })}
      {visible.goals.length === 0 && <Text style={styles.empty}>Nenhuma meta ainda.</Text>}
      <View style={{ height: 24 }} />
    </Screen>
  );
}
