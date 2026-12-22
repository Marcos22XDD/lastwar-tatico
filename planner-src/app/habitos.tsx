import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useStore } from '../src/lib/store';
import { styles, Screen, Btn, Field, GREEN } from '../src/components/ui';
import { Icon, CheckBox } from '../src/components/icons';
import { GuideHint } from '../src/components/FirstRunGuide';
import { todayISO } from '../src/lib/seed';

export default function HabitosScreen() {
  const { visible, state, toggleHabit, addHabit } = useStore();
  const [name, setName] = useState('');
  const today = todayISO();
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={styles.title}>Hábitos</Text>
        <Icon name="habits" size={20} color={GREEN} />
      </View>
      <Text style={styles.subtitle}>Toque para marcar o dia. A sequência conta os dias seguidos.</Text>
      <View style={[styles.card, { marginTop: 12, flexDirection: 'row', gap: 8 }]}>
        <View style={{ flex: 1 }}><Field placeholder="Novo hábito (ex.: Treino)" value={name} onChangeText={setName} /></View>
        <Btn title="Adicionar" onPress={() => { if (name.trim()) { addHabit(name.trim(), state.currentPerson, 5); setName(''); } }} />
      </View>
      {visible.habits.map((h) => {
        const doneToday = state.habitLogs.some((l) => l.habitId === h.id && l.date === today);
        const weekCount = state.habitLogs.filter((l) => l.habitId === h.id).length;
        return (
          <Pressable key={h.id} onPress={() => toggleHabit(h.id, today)} style={styles.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ marginRight: 8 }}><CheckBox checked={doneToday} /></View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '700' }}>{h.name}{h.isPrivate ? <> <Icon name="lock" size={13} color="#6B7280" /></> : ''}</Text>
                <Text style={styles.small}>Meta: {h.targetPerWeek}x por semana · {weekCount} marcações no total</Text>
              </View>
            </View>
          </Pressable>
        );
      })}
      {visible.habits.length === 0 && <Text style={styles.empty}>Nenhum hábito ainda.</Text>}
      {/* P2-11: estado vazio aponta o próximo passo do guia, em vez de só mostrar zero. */}
      {visible.habits.length === 0 && <GuideHint />}
      <View style={{ height: 24 }} />
    </Screen>
  );
}
