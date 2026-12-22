import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useStore } from '../src/lib/store';
import { styles, Screen, Btn, Field, GREEN, ROSE } from '../src/components/ui';
import { Icon } from '../src/components/icons';
import type { HealthLog } from '../src/lib/types';

const FEELINGS: Array<{ id: HealthLog['feeling']; label: string }> = [
  { id: 'bem', label: 'Bem' },
  { id: 'ok', label: 'Ok' },
  { id: 'tonta', label: 'Tonta' },
  { id: 'cansada', label: 'Cansada' },
  { id: 'mal', label: 'Mal' },
];

export default function SaudeScreen() {
  const { visible, state, addHealthLog } = useStore();
  const [sys, setSys] = useState('');
  const [dia, setDia] = useState('');
  const [feeling, setFeeling] = useState<HealthLog['feeling']>('bem');
  const [note, setNote] = useState('');
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={styles.title}>Saúde</Text>
        <Icon name="health" size={20} color={ROSE} />
      </View>
      <Text style={styles.subtitle}>
        Pressão e como você está se sentindo. <Icon name="lock" size={13} color="#6B7280" /> Só seu — nunca aparece para o outro parceiro.
        O app não dá conselho médico; se passar mal, procure atendimento.
      </Text>
      <View style={[styles.card, { marginTop: 12 }]}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Field placeholder="Sistólica (ex.: 110)" keyboardType="number-pad" value={sys} onChangeText={setSys} /></View>
          <View style={{ flex: 1 }}><Field placeholder="Diastólica (ex.: 70)" keyboardType="number-pad" value={dia} onChangeText={setDia} /></View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
          {FEELINGS.map((f) => (
            <Pressable key={f.id} onPress={() => setFeeling(f.id)} style={{ backgroundColor: feeling === f.id ? '#FCE7F3' : '#F3F4F6', borderRadius: 999, paddingVertical: 8, paddingHorizontal: 12 }}>
              <Text style={{ fontWeight: feeling === f.id ? '800' : '400' }}>{f.label}</Text>
            </Pressable>
          ))}
        </View>
        <View style={{ marginTop: 8 }}><Field placeholder="Observação (opcional)" value={note} onChangeText={setNote} /></View>
        <View style={{ marginTop: 12 }}>
          <Btn title="Registrar" onPress={() => {
            addHealthLog({
              person: state.currentPerson,
              systolic: sys ? Number(sys) : undefined,
              diastolic: dia ? Number(dia) : undefined,
              feeling, note: note || undefined,
            });
            setSys(''); setDia(''); setNote('');
          }} />
        </View>
      </View>
      {visible.healthLogs.map((h) => (
        <View key={h.id} style={styles.card}>
          <Text style={{ fontWeight: '700' }}>{h.date.split('-').reverse().join('/')} às {h.time}</Text>
          <Text>{h.systolic && h.diastolic ? `Pressão: ${h.systolic}/${h.diastolic}` : 'Pressão não informada'} · {FEELINGS.find((f) => f.id === h.feeling)?.label}</Text>
          {h.note ? <Text style={styles.small}>{h.note}</Text> : null}
        </View>
      ))}
      {visible.healthLogs.length === 0 && <Text style={styles.empty}>Nenhum registro ainda.</Text>}
      <View style={{ height: 24 }} />
    </Screen>
  );
}
