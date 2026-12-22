import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';

/**
 * Ícones do app — UMA única biblioteca (Ionicons, via @expo/vector-icons).
 * Nenhum emoji é usado como ícone de UI: todo glifo de botão, menu, aba,
 * métrica ou seção passa por este componente. Glifos outline (traço fino),
 * tamanho padrão 16, cor herdada do contexto via prop `color`.
 */

export type IconName =
  | 'home'
  | 'baton'
  | 'cart'
  | 'tasks'
  | 'more'
  | 'calendar'
  | 'habits'
  | 'target'
  | 'money'
  | 'wallet'
  | 'health'
  | 'lock'
  | 'lockOpen'
  | 'settings'
  | 'shield'
  | 'star'
  | 'camera'
  | 'sparkles'
  | 'snow'
  | 'bag'
  | 'flame'
  | 'trophy'
  | 'idea'
  | 'trend'
  | 'radar'
  | 'receipt'
  | 'checklist'
  | 'chat'
  | 'people'
  | 'warning'
  | 'alarm'
  | 'bolt'
  | 'pause'
  | 'play'
  | 'assume'
  | 'swap'
  | 'check'
  | 'checkCircle'
  | 'clock'
  | 'chart'
  | 'bell'
  | 'plus'
  | 'search'
  | 'pharmacy'
  | 'produce'
  | 'cleaning'
  | 'list'
  | 'chevronRight'
  | 'chevronLeft'
  | 'trash'
  | 'close';

type IoniconsName = ComponentProps<typeof Ionicons>['name'];

const GLYPHS: Record<IconName, IoniconsName> = {
  home: 'home-outline',
  baton: 'swap-horizontal-outline',
  cart: 'cart-outline',
  tasks: 'checkmark-circle-outline',
  more: 'ellipsis-horizontal',
  calendar: 'calendar-outline',
  habits: 'repeat-outline',
  target: 'locate-outline',
  money: 'cash-outline',
  wallet: 'wallet-outline',
  health: 'heart-outline',
  lock: 'lock-closed-outline',
  lockOpen: 'lock-open-outline',
  settings: 'settings-outline',
  shield: 'shield-checkmark-outline',
  star: 'star-outline',
  camera: 'camera-outline',
  sparkles: 'sparkles-outline',
  snow: 'snow-outline',
  bag: 'bag-outline',
  flame: 'flame-outline',
  trophy: 'trophy-outline',
  idea: 'bulb-outline',
  trend: 'trending-up-outline',
  radar: 'radio-outline',
  receipt: 'receipt-outline',
  checklist: 'clipboard-outline',
  chat: 'chatbubbles-outline',
  people: 'people-outline',
  warning: 'alert-circle-outline',
  alarm: 'alarm-outline',
  bolt: 'flash-outline',
  pause: 'pause-outline',
  play: 'play-outline',
  assume: 'person-add-outline',
  swap: 'swap-horizontal-outline',
  check: 'checkmark-outline',
  checkCircle: 'checkmark-circle-outline',
  clock: 'time-outline',
  chart: 'bar-chart-outline',
  bell: 'notifications-outline',
  plus: 'add-outline',
  search: 'search-outline',
  pharmacy: 'medkit-outline',
  produce: 'nutrition-outline',
  cleaning: 'water-outline',
  list: 'list-outline',
  chevronRight: 'chevron-forward-outline',
  chevronLeft: 'chevron-back-outline',
  trash: 'trash-outline',
  close: 'close-outline',
};

export function Icon({ name, size = 16, color = '#111827' }: { name: IconName; size?: number; color?: string | null }) {
  return <Ionicons name={GLYPHS[name]} size={size} color={color ?? '#111827'} />;
}

/** Caixa de marcação vetorial (substitui ✅ / ☐ / ☑️ / ⬜). */
export function CheckBox({ checked, size = 20, color = '#0F766E' }: { checked: boolean; size?: number; color?: string }) {
  if (!checked) {
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: 6,
          borderWidth: 2,
          borderColor: '#9CA3AF',
          backgroundColor: '#fff',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      />
    );
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: 6,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Ionicons name="checkmark" size={size * 0.75} color="#fff" />
    </View>
  );
}

/** Bolinha de status colorida (substitui 🟢 🟡 🔴 ⚪). */
export function StatusDot({ color, size = 10 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
}

/**
 * Ícone de uma lista de compras. Aceita os ids novos ('cart', 'pharmacy',
 * 'produce', 'cleaning', 'list') e os emojis antigos salvos no aparelho
 * (dados persistidos de antes desta mudança) — desconhecido vira 'list'.
 */
export function resolveListIcon(icon: string): IconName {
  switch (icon) {
    case 'cart':
    case '🛒':
      return 'cart';
    case 'pharmacy':
    case '💊':
      return 'pharmacy';
    case 'produce':
    case '🍎':
      return 'produce';
    case 'cleaning':
    case '🧴':
      return 'cleaning';
    case 'list':
    case '📋':
      return 'list';
    default:
      return 'list';
  }
}
