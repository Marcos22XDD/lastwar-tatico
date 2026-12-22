import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useStore } from '../../src/lib/store';
import { styles, Screen, ScreenHeader, Btn, Field, Chip, GREEN, MUTED, FAINT } from '../../src/components/ui';
import { Icon, CheckBox } from '../../src/components/icons';
import type { Assignee } from '../../src/lib/types';

export default function TarefasScreen() {
  const { visible, state, addTask, toggleTask, deleteTask } = useStore();
  const [title, setTitle] = useState('');
  const [owner, setOwner] = useState<Assignee>('ambos');
  const [onlyPrivate, setOnlyPrivate] = useState(false);
  const me = state.currentPerson;

  function submit() {
    if (!title.trim()) return;
    // "Só meu" força a tarefa para quem cria (a store também garante);
    // sem ele, vale o chip "Para quem é?".
    addTask(title.trim(), onlyPrivate ? me : owner, onlyPrivate);
    setTitle('');
  }

  return (
    <Screen tab>
      <ScreenHeader title="Tarefas" icon="tasks" subtitle="Do casal ou só suas — você escolhe quem vê." />
      <View style={[styles.card, { marginTop: 12 }]}>
        <Field placeholder="Nova tarefa…" value={title} onChangeText={setTitle} onSubmitEditing={submit} />
        <Text style={[styles.small, { marginTop: 12, fontWeight: '700' }]}>Para quem é?</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, opacity: onlyPrivate ? 0.4 : 1 }}>
          <Chip label="Ambos" active={owner === 'ambos'} onPress={() => { if (!onlyPrivate) setOwner('ambos'); }} />
          <Chip label="Marcos" active={owner === 'marcos'} onPress={() => { if (!onlyPrivate) setOwner('marcos'); }} />
          <Chip label="Rhayanne" active={owner === 'rhayanne'} onPress={() => { if (!onlyPrivate) setOwner('rhayanne'); }} />
        </View>
        <Pressable onPress={() => setOnlyPrivate(!onlyPrivate)} style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <CheckBox checked={onlyPrivate} size={18} />
          <Text>{onlyPrivate ? 'Só meu — só eu vejo (não aparece para o outro)' : 'Só meu — só eu vejo'}</Text>
        </Pressable>
        {onlyPrivate && (
          <Text style={[styles.small, { marginTop: 4 }]}>A tarefa será só sua, independente do “Para quem é?”.</Text>
        )}
        <View style={{ marginTop: 12 }}>
          <Btn title="Adicionar tarefa" onPress={submit} />
        </View>
      </View>
      {visible.tasks.map((t) => (
        <Pressable key={t.id} onPress={() => toggleTask(t.id)} style={styles.card}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ marginRight: 8 }}><CheckBox checked={t.done} /></View>
            <Text style={{ flex: 1, fontSize: 16, textDecorationLine: t.done ? 'line-through' : 'none' }}>
              {t.title}{t.isPrivate ? <> <Icon name="lock" size={13} color="#6B7280" /></> : ''}
            </Text>
            <Pressable onPress={() => deleteTask(t.id)} accessibilityLabel={`Excluir ${t.title}`} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="trash" size={19} color={FAINT} />
            </Pressable>
          </View>
          <Text style={styles.small}>{t.owner === 'ambos' ? 'Para os dois' : `Para ${t.owner === 'marcos' ? 'Marcos' : 'Rhayanne'}`} · prioridade {t.priority === 'media' ? 'média' : t.priority}</Text>
        </Pressable>
      ))}
      {visible.tasks.length === 0 && <Text style={styles.empty}>Nenhuma tarefa por aqui. Adicione a primeira acima.</Text>}
      <View style={{ height: 24 }} />
    </Screen>
  );
}
