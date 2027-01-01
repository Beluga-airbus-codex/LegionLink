import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import { DynamicIslandHUD, ISLAND_HUD_HEIGHT } from './src/components/DynamicIslandHUD';
import { LegionProvider } from './src/context/LegionContext';
import { ConnectScreen } from './src/screens/ConnectScreen';
import { ControlScreen } from './src/screens/ControlScreen';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { MacroDeckScreen } from './src/screens/MacroDeckScreen';
import { RemoteDesktopScreen } from './src/screens/RemoteDesktopScreen';
import { ToolsScreen } from './src/screens/ToolsScreen';
import { COLORS } from './src/theme';
import { getIslandLayoutMetrics } from './src/utils/device';

type TabKey = 'dashboard' | 'control' | 'tools' | 'remote' | 'macros' | 'connect';

const TABS: Array<{
  key: TabKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}> = [
  { key: 'dashboard', label: 'Обзор', icon: 'pulse-outline', activeIcon: 'pulse' },
  { key: 'control', label: 'Пульт', icon: 'options-outline', activeIcon: 'options' },
  { key: 'tools', label: 'Консоль', icon: 'terminal-outline', activeIcon: 'terminal' },
  { key: 'remote', label: 'Экран', icon: 'desktop-outline', activeIcon: 'desktop' },
  { key: 'macros', label: 'Макро', icon: 'grid-outline', activeIcon: 'grid' },
  { key: 'connect', label: 'ПК', icon: 'laptop-outline', activeIcon: 'laptop' },
];

const MainShell: React.FC = () => {
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const metrics = getIslandLayoutMetrics(insets.top);

  const handleSelectTab = (key: TabKey) => {
    if (key !== activeTab) {
      Haptics.selectionAsync().catch(() => {});
      setActiveTab(key);
    }
  };

  const topPad = (metrics.hasDynamicIsland ? insets.top + 2 : Math.max(8, insets.top + 4)) + ISLAND_HUD_HEIGHT;
  const isFloatingDock = Platform.OS === 'ios' && (metrics.hasDynamicIsland || metrics.isIPhoneAir);

  return (
    <View style={styles.root}>
      <StatusBar style="light" backgroundColor={COLORS.bg} />

      {/* Interactive Dynamic Island HUD (collapsed capsule + expandable control center + toasts) */}
      <DynamicIslandHUD onOpenConnect={() => handleSelectTab('connect')} />

      {/* Active Screen Area */}
      <View style={[styles.screenArea, { paddingTop: topPad }]}>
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

      {/* Floating Capsule Dock on iPhone Air / Dynamic Island iPhones, crisp bar elsewhere */}
      {isFloatingDock ? (
        <View style={[styles.floatingDockWrap, { paddingBottom: Math.max(insets.bottom - 10, 12) }]}>
          <View style={styles.floatingDock}>
            {TABS.map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <Pressable
                  key={tab.key}
                accessibilityRole="tab" accessibilityState={{ selected: isActive }}
                  onPress={() => handleSelectTab(tab.key)}
                  style={[styles.dockItem, isActive && styles.dockItemActive]}
                >
                  <Ionicons
                    name={isActive ? tab.activeIcon : tab.icon}
                    size={22}
                    color={isActive ? COLORS.bg : COLORS.textMuted}
                  />
                  <Text
                    style={[styles.dockLabel, isActive && styles.dockLabelActive]}
                    numberOfLines={1}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : (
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
                accessibilityRole="tab" accessibilityState={{ selected: isActive }}
                onPress={() => handleSelectTab(tab.key)}
                style={[styles.tabItem, isActive && styles.tabSelected]}
              >
                <Ionicons
                  name={isActive ? tab.activeIcon : tab.icon}
                  size={21}
                  color={isActive ? '#E9B29A' : COLORS.textMuted}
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
      )}
    </View>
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
  floatingDockWrap: {
    paddingHorizontal: 10,
    paddingTop: 6,
    backgroundColor: COLORS.bg,
  },
  floatingDock: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 22,
    padding: 4,
    gap: 2,
  },
  dockItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: 9,
    borderRadius: 17,
  },
  dockItemActive: {
    backgroundColor: '#E9B29A',
  },
  dockLabel: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '500',
  },
  dockLabelActive: {
    color: COLORS.bg,
    fontWeight: '600',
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
    paddingVertical: 9,
  },
  tabSelected: { backgroundColor: COLORS.surfacePressed, borderRadius: 12 },
  tabLabel: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '500',
  },
  tabLabelActive: {
    color: '#E9B29A',
    fontWeight: '600',
  },
});
