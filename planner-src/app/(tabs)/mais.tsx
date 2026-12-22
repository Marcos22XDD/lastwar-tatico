import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { useStore } from '../../src/lib/store';
import { styles, Screen, ScreenHeader, ProfileSwitcher, GREEN, FAINT, BORDER } from '../../src/components/ui';
import { Icon, StatusDot, type IconName } from '../../src/components/icons';
import { isPairingConfigured } from '../../src/lib/pairing-client';
import { PEOPLE } from '../../src/lib/types';

const LINKS: Array<{ href: string; label: string; desc: string; icon: IconName }> = [
  { href: '/agenda', label: 'Agenda', desc: 'Consultas, prazos e aniversários', icon: 'calendar' },
  { href: '/habitos', label: 'Hábitos', desc: 'Treino, leitura, água', icon: 'habits' },
  { href: '/metas', label: 'Metas', desc: 'Metas do ano em passos semanais', icon: 'target' },
  { href: '/contas', label: 'Contas do mês', desc: 'Contas fixas e o que já foi pago', icon: 'money' },
  { href: '/saude', label: 'Saúde', desc: 'Pressão e bem-estar — só seu', icon: 'health' },
  { href: '/so-meu', label: 'Só meu', desc: 'Suas anotações e itens privados', icon: 'lock' },
  { href: '/configuracoes', label: 'Configurações', desc: 'Backup, exportar e apagar dados', icon: 'settings' },
  { href: '/login', label: 'Dois celulares', desc: 'Parear com código e sincronizar', icon: 'people' },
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
          ? `Pareado como ${PEOPLE[pairing.session.person].name} — problema na sincronização, abra Dois celulares.`
          : `Pareado como ${PEOPLE[pairing.session.person].name} — sincronizando…`
      : 'Celulares ainda não pareados — toque em Dois celulares.';
  return (
    <Screen tab>
      <ScreenHeader title="Mais" />
      <ProfileSwitcher />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 12 }}>
        <StatusDot color={syncColor} />
        <Text style={[styles.small, { flex: 1 }]}>{syncText}</Text>
      </View>
      <View style={[styles.card, { marginTop: 16, padding: 0, overflow: 'hidden' }]}>
        {LINKS.map((l, i) => (
          <Link key={l.href} href={l.href} asChild>
            <Pressable
              style={StyleSheet.flatten([
                {
                  flexDirection: 'row', alignItems: 'center', gap: 14,
                  paddingHorizontal: 18, paddingVertical: 14, minHeight: 64,
                },
                i > 0 ? { borderTopWidth: 1, borderTopColor: '#EEF0EE' } : null,
              ])}
            >
              <View style={{ width: 38, height: 38, borderRadius: 11, backgroundColor: '#E6F2EF', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={l.icon} size={19} color={GREEN} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15.5, fontWeight: '600' }}>{l.label}</Text>
                <Text style={styles.small}>{l.desc}</Text>
              </View>
              <Icon name="chevronRight" size={17} color={FAINT} />
            </Pressable>
          </Link>
        ))}
      </View>
      <View style={{ height: 24 }} />
    </Screen>
  );
}
