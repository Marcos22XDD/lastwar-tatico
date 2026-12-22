import { Tabs } from 'expo-router';
import { Platform, Text } from 'react-native';
import { Icon } from '../../src/components/icons';
import { GREEN, FAINT } from '../../src/components/ui';

type TabIconName = 'home' | 'baton' | 'cart' | 'tasks' | 'more';

function TabIcon({ name, color, size }: { name: TabIconName; color: unknown; size: number }) {
  return <Icon name={name} size={size} color={typeof color === 'string' ? color : FAINT} />;
}

function TabLabel({ label, color }: { label: string; color: unknown }) {
  // A label segue o mesmo tint do ícone (antes ficava sempre preta).
  return (
    <Text style={{ fontSize: 11, fontWeight: '600', color: typeof color === 'string' ? color : FAINT }}>
      {label}
    </Text>
  );
}

const tab = (name: TabIconName, label: string) => ({
  title: label,
  tabBarIcon: ({ color, size }: { color: unknown; size: number }) => (
    <TabIcon name={name} color={color} size={size} />
  ),
  tabBarLabel: ({ color }: { color: unknown }) => <TabLabel label={label} color={color} />,
});

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: GREEN,
        tabBarInactiveTintColor: FAINT,
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopWidth: 1,
          borderTopColor: '#E3E7E4',
          height: Platform.OS === 'web' ? 68 : undefined,
          paddingTop: 8,
          paddingBottom: Platform.OS === 'web' ? 10 : undefined,
          ...(Platform.OS === 'web'
            ? ({ boxShadow: '0 -4px 20px rgba(23,33,29,0.05)' } as object)
            : null),
        },
        tabBarItemStyle: { minHeight: 48 },
      }}
    >
      <Tabs.Screen name="index" options={tab('home', 'Hoje')} />
      <Tabs.Screen name="bastao" options={tab('baton', 'Bastão')} />
      <Tabs.Screen name="compras" options={tab('cart', 'Compras')} />
      <Tabs.Screen name="tarefas" options={tab('tasks', 'Tarefas')} />
      <Tabs.Screen name="mais" options={tab('more', 'Mais')} />
    </Tabs>
  );
}
