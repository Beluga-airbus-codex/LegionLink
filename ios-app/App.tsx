import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import { ToastBanner } from './src/components/ToastBanner';
import { LegionProvider, useLegion } from './src/context/LegionContext';
import { ConnectScreen } from './src/screens/ConnectScreen';
import { ControlScreen } from './src/screens/ControlScreen';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { MacroDeckScreen } from './src/screens/MacroDeckScreen';
import { RemoteDesktopScreen } from './src/screens/RemoteDesktopScreen';
import { ToolsScreen } from './src/screens/ToolsScreen';
import { COLORS } from './src/theme';

type TabKey = 'dashboard' | 'control' | 'tools' | 'remote' | 'macros' | 'connect';

const TABS: Array<{
  key: TabKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}> = [
  { key: 'dashboard', label: 'Обзор', icon: 'pulse-outline', activeIcon: 'pulse' },
  { key: 'control', label: 'Пульт', icon: 'options-outline', activeIcon: 'options' },
  { key: 'tools', label: 'Шелл', icon: 'terminal-outline', activeIcon: 'terminal' },
  { key: 'remote', label: 'Экран', icon: 'desktop-outline', activeIcon: 'desktop' },
  { key: 'macros', label: 'Макро', icon: 'grid-outline', activeIcon: 'grid' },
  { key: 'connect', label: 'ПК', icon: 'laptop-outline', activeIcon: 'laptop' },
];

const MainShell: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { toast } = useLegion();
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');

  const handleSelectTab = (key: TabKey) => {
    if (key !== activeTab) {
      Haptics.selectionAsync().catch(() => {});
      setActiveTab(key);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <StatusBar style="light" backgroundColor={COLORS.bg} />

      <View style={styles.screenArea}>
        {activeTab === 'dashboard' && (
          <DashboardScreen
            onOpenConnect={() => handleSelectTab('connect')}
            onOpenTools={() => handleSelectTab('tools')}
          />
        )}
        {activeTab === 'control' && (
          <ControlScreen onOpenConnect={() => handleSelectTab('connect')} />
        )}
        {activeTab === 'tools' && (
          <ToolsScreen onOpenConnect={() => handleSelectTab('connect')} />
        )}
        {activeTab === 'remote' && (
          <RemoteDesktopScreen onOpenConnect={() => handleSelectTab('connect')} />
        )}
        {activeTab === 'macros' && (
          <MacroDeckScreen onOpenConnect={() => handleSelectTab('connect')} />
        )}
        {activeTab === 'connect' && (
          <ConnectScreen onConnected={() => setActiveTab('dashboard')} />
        )}
      </View>

      <ToastBanner toast={toast} />

      <View
        style={[
          styles.tabBar,
          { paddingBottom: Math.max(insets.bottom, 8) },
        ]}
      >
        {TABS.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => handleSelectTab(tab.key)}
              style={styles.tabItem}
            >
              <Ionicons
                name={isActive ? tab.activeIcon : tab.icon}
                size={19}
                color={isActive ? COLORS.textPrimary : COLORS.textMuted}
              />
              <Text
                style={[styles.tabLabel, isActive && styles.tabLabelActive]}
                numberOfLines={1}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
};

export default function App() {
  return (
    <SafeAreaProvider>
      <LegionProvider>
        <MainShell />
      </LegionProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  screenArea: {
    flex: 1,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
    paddingTop: 7,
    paddingHorizontal: 2,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: 2,
  },
  tabLabel: {
    color: COLORS.textMuted,
    fontSize: 9.5,
    fontWeight: '500',
  },
  tabLabelActive: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
});
