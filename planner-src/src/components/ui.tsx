import React from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PEOPLE, type PersonId } from '../lib/types';
import { useStore } from '../lib/store';
import { screenContentPadding } from '../lib/layout';
import { Icon, type IconName } from './icons';

/**
 * Design system do Planner do Casal (refino visual 22/12/2026).
 * Uma cor primária contida (verde-esmeralda profundo), neutros quentes,
 * verde/vermelho/amarelo só semânticos. Hierarquia tipográfica curta:
 * título de tela 24/700, seção 16/600, corpo 15, meta 13.
 * Números de dinheiro/data usam tabular-nums onde aparecem.
 */
export const GREEN = '#0F766E';
export const GREEN_DARK = '#115E59';
export const GREEN_TINT = '#E6F2EF';
export const ROSE = '#B3546B';
export const INK = '#17211D';
export const BODY = '#3F4A45';
export const MUTED = '#6B7670';
export const FAINT = '#9AA39E';
export const BG = '#F5F6F5';
export const CARD = '#FFFFFF';
export const BORDER = '#E3E7E4';
export const DANGER = '#B3261E';
export const DANGER_TINT = '#FBEAE9';

const cardShadow = Platform.select({
  web: { boxShadow: '0 1px 2px rgba(23,33,29,0.04), 0 4px 16px rgba(23,33,29,0.04)' } as object,
  default: {
    shadowColor: '#17211D',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
});

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: BG },
  screenContent: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    paddingHorizontal: 20,
  },
  card: {
    backgroundColor: CARD,
    borderRadius: 18,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: BORDER,
    ...cardShadow,
  },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '700', color: INK, letterSpacing: -0.3 },
  subtitle: { fontSize: 14, lineHeight: 20, color: MUTED, marginTop: 4 },
  section: { fontSize: 16, lineHeight: 21, fontWeight: '600', color: INK },
  sectionMeta: { fontSize: 13, lineHeight: 18, color: MUTED, marginTop: 2 },
  row: { flexDirection: 'row', alignItems: 'center' },
  btn: {
    backgroundColor: GREEN,
    borderRadius: 14,
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { color: '#fff', fontWeight: '600', fontSize: 15 },
  btnGhost: {
    backgroundColor: GREEN_TINT,
    borderRadius: 14,
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnGhostText: { color: GREEN_DARK, fontWeight: '600', fontSize: 15 },
  btnDanger: {
    backgroundColor: DANGER_TINT,
    borderRadius: 14,
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDangerText: { color: DANGER, fontWeight: '600', fontSize: 15 },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: INK,
  },
  chip: {
    borderRadius: 999,
    minHeight: 38,
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: BORDER,
    marginRight: 8,
    marginBottom: 8,
  },
  chipActive: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { fontSize: 13.5, fontWeight: '600', color: BODY },
  chipTextActive: { color: '#fff' },
  empty: { textAlign: 'center', color: MUTED, marginTop: 16, lineHeight: 20, fontSize: 14 },
  small: { fontSize: 13, lineHeight: 18, color: MUTED },
  badge: { backgroundColor: GREEN_TINT, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  badgeText: { color: GREEN_DARK, fontSize: 12, fontWeight: '600' },
  divider: { height: 1, backgroundColor: '#EEF0EE' },
});

/**
 * Raiz de todas as telas: ScrollView com respiro padrão + insets reais
 * da área segura. Conteúdo com largura máxima centrada (desktop não
 * estica o app de celular de ponta a ponta).
 */
export function Screen({ children, tab = false }: { children: React.ReactNode; tab?: boolean }) {
  const insets = useSafeAreaInsets();
  const padding = screenContentPadding(insets, tab);
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.screenContent,
        { paddingTop: padding.paddingTop + 4, paddingBottom: padding.paddingBottom + 12 },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  );
}

/** Cabeçalho padrão de tela: título + subtítulo curto opcional. */
export function ScreenHeader({ title, subtitle, icon }: { title: string; subtitle?: string; icon?: IconName }) {
  return (
    <View style={{ marginBottom: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {icon ? <Icon name={icon} size={21} color={GREEN} /> : null}
        <Text style={styles.title}>{title}</Text>
      </View>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

export function Btn({ title, onPress, ghost, danger, disabled, icon }: { title: string; onPress: () => void; ghost?: boolean; danger?: boolean; disabled?: boolean; icon?: IconName }) {
  const textStyle = danger ? styles.btnDangerText : ghost ? styles.btnGhostText : styles.btnText;
  const iconColor = danger ? DANGER : ghost ? GREEN_DARK : '#fff';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        danger ? styles.btnDanger : ghost ? styles.btnGhost : styles.btn,
        pressed && { opacity: 0.85 },
        disabled && { opacity: 0.45 },
      ]}
    >
      {icon ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
          <Icon name={icon} size={17} color={iconColor} />
          <Text style={textStyle} numberOfLines={1}>{title}</Text>
        </View>
      ) : (
        <Text style={textStyle} numberOfLines={1}>{title}</Text>
      )}
    </Pressable>
  );
}

export function Field(props: TextInputProps & { inputRef?: React.Ref<React.ComponentRef<typeof TextInput>> }) {
  const { inputRef, ...rest } = props;
  return <TextInput placeholderTextColor={FAINT} style={styles.input} ref={inputRef} {...rest} />;
}

/**
 * Linha de chips que QUEBRA em vez de cortar: a 375 px os chips passam
 * para a linha de baixo — nenhum rótulo fica cortado na borda da tela.
 */
export function ChipRow({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{children}</View>;
}

export function Chip({ label, active, onPress, icon }: { label: string; active: boolean; onPress: () => void; icon?: IconName }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && { opacity: 0.8 }]}
    >
      {icon ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name={icon} size={15} color={active ? '#fff' : MUTED} />
          <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
        </View>
      ) : (
        <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
      )}
    </Pressable>
  );
}

/**
 * Seletor de perfil em segmented control: trilho neutro, opção ativa
 * em branco com sombra sutil e avatar na cor contida da pessoa.
 */
export function ProfileSwitcher() {
  const { state, setPerson } = useStore();
  return (
    <View
      style={{
        flexDirection: 'row',
        backgroundColor: '#E9ECEA',
        borderRadius: 999,
        padding: 4,
        gap: 4,
      }}
    >
      {(['marcos', 'rhayanne'] as PersonId[]).map((p) => {
        const active = state.currentPerson === p;
        return (
          <Pressable
            key={p}
            onPress={() => setPerson(p)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              minHeight: 44,
              borderRadius: 999,
              backgroundColor: active ? '#fff' : 'transparent',
              ...(active ? cardShadow : null),
            }}
          >
            <View
              style={{
                width: 26,
                height: 26,
                borderRadius: 13,
                backgroundColor: active ? PEOPLE[p].color : '#D8DDD9',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>{PEOPLE[p].short}</Text>
            </View>
            <Text style={{ fontSize: 15, fontWeight: '600', color: active ? INK : MUTED }}>{PEOPLE[p].name}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
