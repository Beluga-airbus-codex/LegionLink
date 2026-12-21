import React, { useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import { MacroEditorModal } from '../components/MacroEditorModal';
import { StatusBadge } from '../components/StatusBadge';
import { useLegion } from '../context/LegionContext';
import { COLORS } from '../theme';
import { MacroItem } from '../types';

interface MacroDeckScreenProps {
  onOpenConnect: () => void;
}

export const MacroDeckScreen: React.FC<MacroDeckScreenProps> = ({ onOpenConnect }) => {
  const { status, latencyMs, macros, sendCommand } = useLegion();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [editorVisible, setEditorVisible] = useState(false);
  const [editingMacro, setEditingMacro] = useState<MacroItem | null>(null);

  const handleRunMacro = (macro: MacroItem) => {
    setActiveId(macro.id);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    sendCommand('run_macro', { id: macro.id });
    setTimeout(() => {
      setActiveId((prev) => (prev === macro.id ? null : prev));
    }, 260);
  };

  const handleOpenCreate = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setEditingMacro(null);
    setEditorVisible(true);
  };

  const handleOpenEdit = (macro: MacroItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    setEditingMacro(macro);
    setEditorVisible(true);
  };

  const handleReload = () => {
    Haptics.selectionAsync().catch(() => {});
    sendCommand('get_macros');
  };

  return (
    <View style={styles.flex}>
      <ScrollView style={styles.flex} contentContainerStyle={styles.content}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={styles.title}>Макросы</Text>
            <Text style={styles.subtitle}>Удержите клавишу для редактирования</Text>
          </View>

          <View style={styles.headerActions}>
            <Pressable
              onPress={handleOpenCreate}
              style={({ pressed }) => [styles.addHeaderBtn, pressed && { opacity: 0.8 }]}
              hitSlop={6}
            >
              <Ionicons name="add" size={18} color={COLORS.bg} />
            </Pressable>
            <Pressable
              onPress={handleReload}
              style={({ pressed }) => [styles.reloadBtn, pressed && { opacity: 0.7 }]}
              hitSlop={6}
            >
              <Ionicons name="refresh-outline" size={16} color={COLORS.textSecondary} />
            </Pressable>
            <StatusBadge status={status} latencyMs={latencyMs} onPress={onOpenConnect} />
          </View>
        </View>

        {/* Hardware Keypad Grid */}
        <View style={styles.grid}>
          {macros.map((macro) => {
            const accent = macro.color || COLORS.textPrimary;
            const isFiring = activeId === macro.id;
            return (
              <Pressable
                key={macro.id}
                onPress={() => handleRunMacro(macro)}
                onLongPress={() => handleOpenEdit(macro)}
                delayLongPress={420}
                style={({ pressed }) => [
                  styles.tile,
                  (pressed || isFiring) && styles.tilePressed,
                ]}
              >
                {/* Subtle corner status LED */}
                <View style={[styles.ledDot, { backgroundColor: accent }]} />

                {macro.image ? (
                  <View style={styles.customImgWrap}>
                    <Image
                      source={{ uri: macro.image }}
                      style={styles.customImg}
                      resizeMode="cover"
                    />
                  </View>
                ) : (
                  <View style={styles.iconBadge}>
                    <Ionicons
                      name={(macro.icon as keyof typeof Ionicons.glyphMap) || 'flash-outline'}
                      size={22}
                      color={accent}
                    />
                  </View>
                )}

                <Text style={styles.tileLabel} numberOfLines={1}>
                  {macro.label}
                </Text>
                <Text style={styles.tileSub} numberOfLines={1}>
                  {macro.subtitle || macro.type.toUpperCase()}
                </Text>
              </Pressable>
            );
          })}

          {/* Add New Macro Key */}
          <Pressable
            onPress={handleOpenCreate}
            style={({ pressed }) => [
              styles.tile,
              styles.addTile,
              pressed && styles.tilePressed,
            ]}
          >
            <Ionicons name="add" size={24} color={COLORS.textSecondary} />
            <Text style={styles.addTileText}>Добавить</Text>
          </Pressable>
        </View>
      </ScrollView>

      <MacroEditorModal
        visible={editorVisible}
        editingMacro={editingMacro}
        onClose={() => setEditorVisible(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: COLORS.bg },
  content: {
    padding: 16,
    paddingBottom: 96,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerLeft: { flex: 1 },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  addHeaderBtn: {
    width: 30,
    height: 30,
    borderRadius: 6,
    backgroundColor: COLORS.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reloadBtn: {
    width: 30,
    height: 30,
    borderRadius: 6,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  subtitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tile: {
    width: '31.4%',
    aspectRatio: 0.96,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderBottomWidth: 2,
    borderBottomColor: COLORS.borderLight,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 8,
    paddingTop: 12,
    paddingBottom: 9,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  tilePressed: {
    backgroundColor: COLORS.surfaceElevated,
    borderBottomWidth: 1,
    transform: [{ translateY: 1 }],
  },
  addTile: {
    backgroundColor: 'transparent',
    borderColor: COLORS.borderLight,
    borderBottomWidth: 1,
    borderStyle: 'dashed',
  },
  addTileText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '500',
  },
  ledDot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  customImgWrap: {
    width: 42,
    height: 42,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: COLORS.bg,
  },
  customImg: {
    width: '100%',
    height: '100%',
  },
  tileLabel: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  tileSub: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '400',
    textAlign: 'center',
  },
});
