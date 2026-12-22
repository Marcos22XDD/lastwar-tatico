import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useStore } from '../src/lib/store';
import { styles, Screen, Btn, Field, Chip, GREEN } from '../src/components/ui';
import { Icon } from '../src/components/icons';
import { todayISO } from '../src/lib/seed';
import { formatDateBR, parseDateInput } from '../src/lib/dates';
import type { CalendarEvent, PersonId } from '../src/lib/types';

const KINDS: Array<{ id: CalendarEvent['kind']; label: string }> = [
  { id: 'consulta', label: 'Consulta' },
  { id: 'prazo', label: 'Prazo' },
  { id: 'aniversario', label: 'Aniversário' },
  { id: 'outro', label: 'Outro' },
];

export default function AgendaScreen() {
  const { visible, addEvent, deleteEvent } = useStore();
  const [title, setTitle] = useState('');
  // P1-9: o usuário só vê e digita DD/MM/AAAA. Por dentro o evento
  // guarda ISO (AAAA-MM-DD) — é o que ordena e casa com a tela Hoje.
  const [date, setDate] = useState(formatDateBR(todayISO()));
  const [dateError, setDateError] = useState('');
  const [time, setTime] = useState('');
  const [kind, setKind] = useState<CalendarEvent['kind']>('consulta');
  const [owner, setOwner] = useState<PersonId | 'ambos'>('ambos');
  const sorted = [...visible.events].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={styles.title}>Agenda</Text>
        <Icon name="calendar" size={20} color={GREEN} />
      </View>
      <Text style={styles.subtitle}>Consultas, prazos e aniversários do casal.</Text>
      <View style={[styles.card, { marginTop: 12 }]}>
        <Field placeholder="Ex.: Consulta com a ginecologista" value={title} onChangeText={setTitle} />
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          <View style={{ flex: 1 }}><Field placeholder="Data (DD/MM/AAAA)" value={date} onChangeText={(t) => { setDate(t); if (dateError) setDateError(''); }} /></View>
          <View style={{ flex: 1 }}><Field placeholder="Hora (ex.: 15:00)" value={time} onChangeText={setTime} /></View>
        </View>
        {dateError ? <Text style={{ color: '#B91C1C', marginTop: 6 }}>{dateError}</Text> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 8 }}>
          {KINDS.map((k) => <Chip key={k.id} label={k.label} active={kind === k.id} onPress={() => setKind(k.id)} />)}
        </View>
        <View style={{ flexDirection: 'row', gap: 4, marginTop: 8 }}>
          <Chip label="Ambos" active={owner === 'ambos'} onPress={() => setOwner('ambos')} />
          <Chip label="Marcos" active={owner === 'marcos'} onPress={() => setOwner('marcos')} />
          <Chip label="Rhayanne" active={owner === 'rhayanne'} onPress={() => setOwner('rhayanne')} />
        </View>
        <View style={{ marginTop: 12 }}>
          <Btn title="Adicionar compromisso" onPress={() => {
            if (!title.trim()) return;
            // Data impossível (32/13/2026, 29/02/2025) trava aqui:
            // nada inválido vira evento guardado.
            const parsed = parseDateInput(date);
            if (!parsed.ok) { setDateError(parsed.error); return; }
            setDateError('');
            addEvent({ title: title.trim(), date: parsed.iso, time: time || undefined, kind, owner, remindMinutesBefore: 60 });
            setTitle(''); setTime('');
          }} />
        </View>
      </View>
      {sorted.map((e) => (
        <View key={e.id} style={styles.card}>
          <Text style={{ fontWeight: '700', fontSize: 16 }}>{e.title}</Text>
          <Text style={[styles.small, { fontVariant: ['tabular-nums'] }]}>{formatDateBR(e.date)}{e.time ? ` às ${e.time}` : ''} · {KINDS.find((k) => k.id === e.kind)?.label}</Text>
          <Pressable onPress={() => deleteEvent(e.id)} style={{ marginTop: 6 }}><Text style={{ color: '#B91C1C', fontWeight: '700' }}>Excluir</Text></Pressable>
        </View>
      ))}
      {sorted.length === 0 && <Text style={styles.empty}>Nenhum compromisso.</Text>}
      <View style={{ height: 24 }} />
    </Screen>
  );
}
