import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PEOPLE, type PersonId } from '../lib/types';
import { useStore } from '../lib/store';
import { screenContentPadding } from '../lib/layout';
import { Icon, type IconName } from './icons';

export const GREEN = '#059669';
export const GREEN_DARK = '#047857';
export const ROSE = '#E85D75';
export const INK = '#111827';
export const MUTED = '#6B7280';
export const BG = '#F9FAFB';
export const CARD = '#FFFFFF';
export const BORDER = '#E5E7EB';

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: BG, padding: 16 },
  card: { backgroundColor: CARD, borderRadius: 16, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: BORDER },
  title: { fontSize: 22, fontWeight: '800', color: INK },
  subtitle: { fontSize: 14, color: MUTED, marginTop: 4, lineHeight: 20 },
  section: { fontSize: 16, fontWeight: '700', color: INK, marginBottom: 8, marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center' },
  btn: { backgroundColor: GREEN, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  btnGhost: { backgroundColor: '#ECFDF5', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center' },
  btnGhostText: { color: GREEN_DARK, fontWeight: '700', fontSize: 15 },
  btnDanger: { backgroundColor: '#FEE2E2', borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14, alignItems: 'center' },
  btnDangerText: { color: '#B91C1C', fontWeight: '700' },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: BORDER, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: INK },
  chip: { borderRadius: 999, paddingVertical: 7, paddingHorizontal: 12, backgroundColor: '#E5E7EB', marginRight: 8, marginBottom: 8 },
  chipActive: { backgroundColor: GREEN },
  chipText: { fontSize: 14, fontWeight: '600', color: INK },
  chipTextActive: { color: '#fff' },
  empty: { textAlign: 'center', color: MUTED, marginTop: 24, lineHeight: 20 },
  small: { fontSize: 13, color: MUTED },
  badge: { backgroundColor: '#FEF3C7', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: '#92400E', fontSize: 12, fontWeight: '700' },
});

/**
 * Raiz de todas as telas: ScrollView com o respiro padrão + os insets
 * reais da área segura (barra de status / notch em cima, home indicator
 * embaixo nas telas fora das abas). Nas abas (`tab`), a tab bar já
 * respeita a área segura sozinha, então embaixo vai só o respiro.
 * O padding fica no `style` (não no contentContainerStyle) para o
 * conteúdo nunca rolar para baixo da barra de status. Os insets vêm
 * do SafeAreaProvider que o expo-router já monta na raiz.
 */
export function Screen({ children, tab = false }: { children: React.ReactNode; tab?: boolean }) {
  const insets = useSafeAreaInsets();
  const padding = screenContentPadding(insets, tab);
  return (
    <ScrollView style={[styles.screen, { paddingTop: padding.paddingTop, paddingBottom: padding.paddingBottom }]}>
      {children}
    </ScrollView>
  );
}

export function Btn({ title, onPress, ghost, danger, disabled, icon }: { title: string; onPress: () => void; ghost?: boolean; danger?: boolean; disabled?: boolean; icon?: IconName }) {
  const textStyle = danger ? styles.btnDangerText : ghost ? styles.btnGhostText : styles.btnText;
  const iconColor = danger ? '#B91C1C' : ghost ? GREEN_DARK : '#fff';
  return (
    <Pressable onPress={onPress} disabled={disabled} style={[danger ? styles.btnDanger : ghost ? styles.btnGhost : styles.btn, disabled && { opacity: 0.5 }]}>
      {icon ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name={icon} size={16} color={iconColor} />
          <Text style={textStyle}>{title}</Text>
        </View>
      ) : (
        <Text style={textStyle}>{title}</Text>
      )}
    </Pressable>
  );
}

export function Field(props: TextInputProps & { inputRef?: React.Ref<React.ComponentRef<typeof TextInput>> }) {
  const { inputRef, ...rest } = props;
  return <TextInput placeholderTextColor={MUTED} style={styles.input} ref={inputRef} {...rest} />;
}

/**
 * Linha de chips que QUEBRA em vez de cortar: a 375 px os chips passam
 * para a linha de baixo (o espaçamento vem do próprio Chip). Usar no
 * lugar de ScrollView horizontal sempre que a lista de chips couber
 * quebrada — nenhum rótulo fica cortado na borda da tela.
 */
export function ChipRow({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{children}</View>;
}

export function Chip({ label, active, onPress, icon }: { label: string; active: boolean; onPress: () => void; icon?: IconName }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      {icon ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Icon name={icon} size={14} color={active ? '#fff' : INK} />
          <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
        </View>
      ) : (
        <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
      )}
    </Pressable>
  );
}

export function ProfileSwitcher() {
  const { state, setPerson } = useStore();
  const switchTo = (p: PersonId) => setPerson(p);
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {(['marcos', 'rhayanne'] as PersonId[]).map((p) => (
        <Pressable
          key={p}
          onPress={() => switchTo(p)}
          style={{
            flexDirection: 'row', alignItems: 'center', gap: 6,
            backgroundColor: state.currentPerson === p ? GREEN : '#fff',
            borderWidth: 1, borderColor: BORDER, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12,
          }}
        >
          <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: PEOPLE[p].color, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>{PEOPLE[p].short}</Text>
          </View>
          <Text style={{ fontWeight: '700', color: state.currentPerson === p ? '#fff' : INK }}>{PEOPLE[p].name}</Text>
        </Pressable>
      ))}
    </View>
  );
}
