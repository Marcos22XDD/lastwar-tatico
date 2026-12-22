import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useStore } from '../src/lib/store';
import { styles, Screen, Btn, Field, GREEN } from '../src/components/ui';
import { Icon } from '../src/components/icons';
import { PEOPLE } from '../src/lib/types';

export default function SoMeuScreen() {
  const { visible, state, addNote, deleteNote } = useStore();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={styles.title}>Só meu</Text>
        <Icon name="lock" size={20} color={GREEN} />
      </View>
      <Text style={styles.subtitle}>
        Área privada de {PEOPLE[state.currentPerson].name}. Anotações e itens marcados como privados
        ficam só aqui — nunca sincronizam nem aparecem para o outro parceiro.
      </Text>
      <View style={[styles.card, { marginTop: 12 }]}>
        <Field placeholder="Título da anotação" value={title} onChangeText={setTitle} />
        <View style={{ marginTop: 8 }}>
          <Field placeholder="Escreva aqui…" value={body} onChangeText={setBody} multiline numberOfLines={4} style={{ minHeight: 90, textAlignVertical: 'top' }} />
        </View>
        <View style={{ marginTop: 12 }}>
          <Btn title="Salvar anotação privada" onPress={() => { if (title.trim() || body.trim()) { addNote(title.trim() || 'Anotação', body); setTitle(''); setBody(''); } }} />
        </View>
      </View>
      {visible.notes.map((n) => (
        <View key={n.id} style={styles.card}>
          <Text style={{ fontWeight: '700', fontSize: 16 }}>{n.title} <Icon name="lock" size={14} color="#6B7280" /></Text>
          <Text style={{ marginTop: 4 }}>{n.body}</Text>
          <Text style={styles.small}>{n.createdAt.slice(0, 10).split('-').reverse().join('/')}</Text>
          <Pressable onPress={() => deleteNote(n.id)} style={{ marginTop: 6 }}><Text style={{ color: '#B91C1C', fontWeight: '700' }}>Excluir</Text></Pressable>
        </View>
      ))}
      {visible.notes.length === 0 && <Text style={styles.empty}>Nenhuma anotação privada ainda.</Text>}
      <View style={styles.card}>
        <Text style={styles.section}>Seus itens privados</Text>
        <Text style={styles.small}>
          Tarefas: {visible.tasks.filter((t) => t.isPrivate).length} · Hábitos: {visible.habits.filter((h) => h.isPrivate).length} · Saúde: {visible.healthLogs.length} registros
        </Text>
      </View>
      <View style={{ height: 24 }} />
    </Screen>
  );
}
