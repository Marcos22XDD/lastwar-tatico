import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { useStore } from '../../src/lib/store';
import { styles, Screen, ProfileSwitcher, GREEN_DARK } from '../../src/components/ui';
import { Icon, StatusDot, type IconName } from '../../src/components/icons';
import { isPairingConfigured } from '../../src/lib/pairing-client';
import { PEOPLE } from '../../src/lib/types';

const LINKS: Array<{ href: string; label: string; desc: string; icon: IconName }> = [
  { href: '/agenda', label: 'Agenda', desc: 'Consultas, prazos e aniversários', icon: 'calendar' },
  { href: '/habitos', label: 'Hábitos', desc: 'Treino, leitura, água — com sequência', icon: 'habits' },
  { href: '/metas', label: 'Metas', desc: 'Metas do ano em passos semanais', icon: 'target' },
  { href: '/contas', label: 'Contas do mês', desc: 'Contas fixas e o que já foi pago', icon: 'money' },
  { href: '/saude', label: 'Saúde', desc: 'Pressão e como você está se sentindo — só seu', icon: 'health' },
  { href: '/so-meu', label: 'Só meu', desc: 'Suas anotações e itens privados', icon: 'lock' },
  { href: '/configuracoes', label: 'Configurações', desc: 'Backup, exportar e apagar dados', icon: 'settings' },
  { href: '/login', label: 'Sincronizar os dois celulares', desc: 'Parear com código — Bastão, tarefas e compras iguais', icon: 'people' },
  { href: '/privacidade', label: 'Privacidade', desc: 'O que o app guarda e como apagar', icon: 'shield' },
];

export default function MaisScreen() {
  const { pairing } = useStore();
  const syncColor = !pairing.session ? '#9CA3AF' : pairing.status === 'synced' ? '#22C55E' : pairing.status === 'error' ? '#EF4444' : '#EAB308';
  const syncText = !isPairingConfigured
    ? 'Modo local — sincronização não configurada nesta versão.'
    : pairing.session
      ? pairing.status === 'synced'
        ? `Pareado como ${PEOPLE[pairing.session.person].name} — sincronizado com o outro celular.`
        : pairing.status === 'error'
          ? `Pareado como ${PEOPLE[pairing.session.person].name} — problema na sincronização, abra Sincronizar os dois celulares.`
          : `Pareado como ${PEOPLE[pairing.session.person].name} — sincronizando…`
      : 'Celulares ainda não pareados — toque em Sincronizar os dois celulares.';
  return (
    <Screen tab>
      <Text style={styles.title}>Mais</Text>
      <View style={{ marginTop: 12 }}><ProfileSwitcher /></View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
        <StatusDot color={syncColor} />
        <Text style={styles.small}>{syncText}</Text>
      </View>
      <View style={{ marginTop: 12 }}>
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} asChild>
            <Pressable style={styles.card}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Icon name={l.icon} size={18} color={GREEN_DARK} />
                <Text style={{ fontSize: 17, fontWeight: '700' }}>{l.label}</Text>
              </View>
              <Text style={styles.small}>{l.desc}</Text>
            </Pressable>
          </Link>
        ))}
      </View>
      <View style={{ height: 24 }} />
    </Screen>
  );
}
