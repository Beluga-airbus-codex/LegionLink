import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import { useLegion } from '../context/LegionContext';
import { COLORS } from '../theme';
import { InstalledApp, MacroItem } from '../types';

interface MacroEditorModalProps {
  visible: boolean;
  editingMacro: MacroItem | null;
  onClose: () => void;
}

const ACCENT_COLORS = [
  '#E4E4E7',
  '#4C9AFF',
  '#6366F1',
  '#9E8CFC',
  '#E5484D',
  '#F97316',
  '#E5A00D',
  '#30A46C',
  '#14B8A6',
  '#A1A1AA',
];

const ICON_LIBRARY: Array<keyof typeof Ionicons.glyphMap> = [
  // Gaming & Fun
  'game-controller-outline',
  'rocket-outline',
  'flame-outline',
  'trophy-outline',
  'skull-outline',
  'shield-outline',
  'planet-outline',
  'flash-outline',
  'star-outline',
  'heart-outline',
  // Creative & Dev
  'cube-outline',
  'layers-outline',
  'brush-outline',
  'color-palette-outline',
  'aperture-outline',
  'code-slash-outline',
  'terminal-outline',
  'construct-outline',
  'hammer-outline',
  'hardware-chip-outline',
  // Apps & Brands
  'logo-discord',
  'logo-steam',
  'logo-youtube',
  'logo-twitch',
  'logo-chrome',
  'logo-github',
  'logo-windows',
  'logo-python',
  // Audio / Media / Streaming
  'headset-outline',
  'mic-outline',
  'mic-off-outline',
  'videocam-outline',
  'camera-outline',
  'musical-notes-outline',
  'play-outline',
  'pause-outline',
  'volume-high-outline',
  'volume-mute-outline',
  // Productivity & System
  'desktop-outline',
  'laptop-outline',
  'browsers-outline',
  'folder-open-outline',
  'document-text-outline',
  'crop-outline',
  'copy-outline',
  'clipboard-outline',
  'cut-outline',
  'arrow-undo-outline',
  'pulse-outline',
  'globe-outline',
  'chatbubbles-outline',
  'mail-outline',
  'send-outline',
  'download-outline',
  'cloud-outline',
  'settings-outline',
  'lock-closed-outline',
  'power-outline',
];

const QUICK_MODIFIERS = ['ctrl', 'shift', 'alt', 'win'];
const QUICK_COMMON_KEYS = ['esc', 'tab', 'enter', 'space', 'd', 'e', 'c', 'v', 'z', 's', 'f4', 'f5', 'f11', 'f12'];

export const MacroEditorModal: React.FC<MacroEditorModalProps> = ({
  visible,
  editingMacro,
  onClose,
}) => {
  const { installedApps, loadingApps, fetchInstalledApps, saveMacro, deleteMacro, showToast } =
    useLegion();

  const [label, setLabel] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [type, setType] = useState<'app' | 'hotkey' | 'url' | 'screenshot'>('app');
  const [icon, setIcon] = useState<string>('flash-outline');
  const [color, setColor] = useState<string>('#E4E4E7');
  const [imageUri, setImageUri] = useState<string | undefined>(undefined);

  // Action-specific fields
  const [appPath, setAppPath] = useState('');
  const [appKey, setAppKey] = useState('');
  const [appArgs, setAppArgs] = useState<string[]>([]);
  const [hotkeyText, setHotkeyText] = useState('ctrl+shift+esc');
  const [urlText, setUrlText] = useState('https://');
  const [screenshotMode, setScreenshotMode] = useState<'save' | 'snip'>('save');

  // Visual picker & App picker toggles
  const [showPcApps, setShowPcApps] = useState(false);
  const [appSearch, setAppSearch] = useState('');

  useEffect(() => {
    if (!visible) return;
    setShowPcApps(false);
    setAppSearch('');
    if (editingMacro) {
      setLabel(editingMacro.label || '');
      setSubtitle(editingMacro.subtitle || '');
      const t = editingMacro.type;
      setType(t === 'app' || t === 'hotkey' || t === 'url' || t === 'screenshot' ? t : 'hotkey');
      setIcon(editingMacro.icon || 'flash-outline');
      setColor(editingMacro.color || '#E4E4E7');
      setImageUri(editingMacro.image || undefined);
      setAppPath(editingMacro.path || '');
      setAppKey(editingMacro.app_key || '');
      setAppArgs([]);
      setHotkeyText(editingMacro.keys?.join('+') || 'ctrl+c');
      setUrlText(editingMacro.url || 'https://');
      setScreenshotMode(editingMacro.mode === 'snip' ? 'snip' : 'save');
    } else {
      setLabel('');
      setSubtitle('');
      setType('app');
      setIcon('rocket-outline');
      setColor('#E4E4E7');
      setImageUri(undefined);
      setAppPath('');
      setAppKey('');
      setAppArgs([]);
      setHotkeyText('ctrl+shift+esc');
      setUrlText('https://youtube.com');
      setScreenshotMode('save');
    }
  }, [visible, editingMacro]);

  const filteredApps = useMemo(() => {
    const q = appSearch.trim().toLowerCase();
    if (!q) return installedApps;
    return installedApps.filter(
      (a) => a.name.toLowerCase().includes(q) || a.path.toLowerCase().includes(q)
    );
  }, [installedApps, appSearch]);

  const handleOpenPcApps = () => {
    Haptics.selectionAsync().catch(() => {});
    setShowPcApps((prev) => {
      const next = !prev;
      if (next && installedApps.length === 0) {
        fetchInstalledApps(false);
      }
      return next;
    });
  };

  const handleSelectPcApp = (app: InstalledApp) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setLabel(app.name.slice(0, 28));
    setSubtitle('Приложение');
    setAppPath(app.path);
    setAppKey('');
    setAppArgs(app.args || []);
    if (app.image) {
      setImageUri(app.image);
    }
    setShowPcApps(false);
  };

  const handlePickPhoto = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showToast('Разрешите доступ к фото в настройках iPhone', false);
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.45,
        base64: true,
      });
      if (res.canceled || !res.assets?.length) return;
      const asset = res.assets[0];
      if (asset.base64) {
        const mime = asset.mimeType || 'image/jpeg';
        setImageUri(`data:${mime};base64,${asset.base64}`);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
    } catch {
      showToast('Не удалось выбрать фото из галереи', false);
    }
  };

  const appendKeyChip = (key: string) => {
    Haptics.selectionAsync().catch(() => {});
    const parts = hotkeyText
      .split('+')
      .map((p) => p.trim().toLowerCase())
      .filter(Boolean);
    if (parts.includes(key)) {
      setHotkeyText(parts.filter((p) => p !== key).join('+'));
    } else {
      setHotkeyText([...parts, key].join('+'));
    }
  };

  const handleSave = () => {
    if (!label.trim()) {
      showToast('Введите название кнопки', false);
      return;
    }

    const payload: Record<string, unknown> = {
      id: editingMacro?.id || '',
      label: label.trim(),
      subtitle: subtitle.trim(),
      icon,
      color,
      type,
      image: imageUri || '',
    };

    if (type === 'app') {
      if (!appPath.trim() && !appKey.trim()) {
        showToast('Выберите приложение с ПК или укажите путь к .exe', false);
        return;
      }
      payload.path = appPath.trim();
      payload.app_key = appKey.trim();
      payload.args = appArgs;
      payload.use_app_icon = !imageUri;
    } else if (type === 'hotkey') {
      const keys = hotkeyText
        .split('+')
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean);
      if (keys.length === 0) {
        showToast('Укажите комбинацию клавиш', false);
        return;
      }
      payload.keys = keys;
    } else if (type === 'url') {
      if (!urlText.trim()) {
        showToast('Введите ссылку URL', false);
        return;
      }
      payload.url = urlText.trim();
    } else if (type === 'screenshot') {
      payload.mode = screenshotMode;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    const ok = saveMacro(payload as Partial<MacroItem> & { use_app_icon?: boolean });
    if (ok) onClose();
  };

  const handleDelete = () => {
    if (!editingMacro) return;
    Alert.alert(
      `Удалить «${editingMacro.label}»?`,
      'Кнопка будет удалена из макро-пульта и macros.json на ПК.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить',
          style: 'destructive',
          onPress: () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
            deleteMacro(editingMacro.id);
            onClose();
          },
        },
      ]
    );
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.modalRoot, Platform.OS === 'android' && { paddingTop: StatusBar.currentHeight || 0 }]}>
        {/* Top Header */}
        <View style={styles.modalHeader}>
          <Pressable onPress={onClose} hitSlop={10}>
            <Text style={styles.cancelText}>Отмена</Text>
          </Pressable>
          <Text style={styles.modalTitle}>
            {editingMacro ? 'Редактировать макрос' : 'Новый макрос'}
          </Text>
          <Pressable onPress={handleSave} hitSlop={10}>
            <Text style={styles.saveText}>Сохранить</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.scrollBody} keyboardShouldPersistTaps="handled">
          {/* Live Tile Preview */}
          <View style={styles.previewWrap}>
            <View style={styles.previewTile}>
              <View style={[styles.previewLed, { backgroundColor: color }]} />
              {imageUri ? (
                <Image source={{ uri: imageUri }} style={styles.previewImage} resizeMode="cover" />
              ) : (
                <View style={styles.previewIconBadge}>
                  <Ionicons
                    name={(icon as keyof typeof Ionicons.glyphMap) || 'flash-outline'}
                    size={24}
                    color={color}
                  />
                </View>
              )}
              <Text style={styles.previewLabel} numberOfLines={1}>
                {label.trim() || 'Название'}
              </Text>
              <Text style={styles.previewSub} numberOfLines={1}>
                {subtitle.trim() || type.toUpperCase()}
              </Text>
            </View>
          </View>

          {/* Action Type Selector */}
          <Text style={styles.sectionLabel}>ТИП ДЕЙСТВИЯ</Text>
          <View style={styles.typeRow}>
            {(
              [
                { key: 'app', label: 'Приложение', icon: 'apps-outline' },
                { key: 'hotkey', label: 'Клавиши', icon: 'keypad-outline' },
                { key: 'url', label: 'Сайт', icon: 'globe-outline' },
                { key: 'screenshot', label: 'Скрин', icon: 'camera-outline' },
              ] as const
            ).map((t) => {
              const active = type === t.key;
              return (
                <Pressable
                  key={t.key}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setType(t.key);
                  }}
                  style={[styles.typeChip, active && styles.typeChipActive]}
                >
                  <Ionicons
                    name={t.icon}
                    size={15}
                    color={active ? COLORS.bg : COLORS.textSecondary}
                  />
                  <Text style={[styles.typeChipText, active && styles.typeChipTextActive]}>
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Action Specific Inputs */}
          {type === 'app' && (
            <View style={styles.sectionCard}>
              <View style={styles.appPickerHeader}>
                <Pressable onPress={handleOpenPcApps} style={styles.pcAppsBtn}>
                  <Ionicons name="laptop-outline" size={17} color={COLORS.bg} />
                  <Text style={styles.pcAppsBtnText}>
                    {showPcApps ? 'Скрыть список приложений ПК' : 'Выбрать приложение с ПК'}
                  </Text>
                </Pressable>
                {showPcApps && (
                  <Pressable
                    onPress={() => fetchInstalledApps(true)}
                    style={styles.refreshAppsBtn}
                  >
                    <Ionicons name="refresh" size={16} color={COLORS.textPrimary} />
                  </Pressable>
                )}
              </View>

              {showPcApps && (
                <View style={styles.appsBrowser}>
                  <TextInput
                    value={appSearch}
                    onChangeText={setAppSearch}
                    placeholder="Поиск программ на ноутбуке..."
                    placeholderTextColor={COLORS.textMuted}
                    style={styles.searchInput}
                    autoCorrect={false}
                  />
                  {loadingApps ? (
                    <View style={styles.appsLoading}>
                      <ActivityIndicator color={COLORS.textSecondary} />
                      <Text style={styles.appsLoadingText}>Сканирование программ на ПК...</Text>
                    </View>
                  ) : filteredApps.length === 0 ? (
                    <Text style={styles.appsEmpty}>
                      Приложения не найдены. Нажмите ↻ или введите путь вручную.
                    </Text>
                  ) : (
                    <ScrollView style={styles.appsList} nestedScrollEnabled>
                      {filteredApps.map((app) => (
                        <Pressable
                          key={app.name + app.path}
                          onPress={() => handleSelectPcApp(app)}
                          style={({ pressed }) => [
                            styles.appRow,
                            pressed && { backgroundColor: COLORS.surfacePressed },
                          ]}
                        >
                          {app.image ? (
                            <Image source={{ uri: app.image }} style={styles.appRowIcon} />
                          ) : (
                            <View style={styles.appRowFallback}>
                              <Ionicons name="apps-outline" size={18} color={COLORS.textSecondary} />
                            </View>
                          )}
                          <View style={{ flex: 1 }}>
                            <Text style={styles.appRowName} numberOfLines={1}>
                              {app.name}
                            </Text>
                            <Text style={styles.appRowPath} numberOfLines={1}>
                              {app.path}
                            </Text>
                          </View>
                          <Ionicons name="add" size={20} color={COLORS.textSecondary} />
                        </Pressable>
                      ))}
                    </ScrollView>
                  )}
                </View>
              )}

              <Text style={styles.fieldLabel}>ПУТЬ К .EXE (ЗАПОЛНЯЕТСЯ АВТОМАТИЧЕСКИ)</Text>
              <TextInput
                value={appPath}
                onChangeText={setAppPath}
                placeholder="C:\Program Files\...\app.exe"
                placeholderTextColor={COLORS.textMuted}
                style={styles.input}
                autoCorrect={false}
                autoCapitalize="none"
              />
            </View>
          )}

          {type === 'hotkey' && (
            <View style={styles.sectionCard}>
              <Text style={styles.fieldLabel}>КОМБИНАЦИЯ КЛАВИШ</Text>
              <TextInput
                value={hotkeyText}
                onChangeText={setHotkeyText}
                placeholder="ctrl+shift+esc"
                placeholderTextColor={COLORS.textMuted}
                style={styles.input}
                autoCorrect={false}
                autoCapitalize="none"
              />
              <View style={styles.keyChipsWrap}>
                {QUICK_MODIFIERS.map((k) => {
                  const active = hotkeyText.toLowerCase().split('+').includes(k);
                  return (
                    <Pressable
                      key={k}
                      onPress={() => appendKeyChip(k)}
                      style={[styles.keyChip, active && styles.keyChipActive]}
                    >
                      <Text style={[styles.keyChipText, active && styles.keyChipTextActive]}>
                        {k.toUpperCase()}
                      </Text>
                    </Pressable>
                  );
                })}
                {QUICK_COMMON_KEYS.map((k) => {
                  const active = hotkeyText.toLowerCase().split('+').includes(k);
                  return (
                    <Pressable
                      key={k}
                      onPress={() => appendKeyChip(k)}
                      style={[styles.keyChip, active && styles.keyChipActive]}
                    >
                      <Text style={[styles.keyChipText, active && styles.keyChipTextActive]}>
                        {k.toUpperCase()}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {type === 'url' && (
            <View style={styles.sectionCard}>
              <Text style={styles.fieldLabel}>ССЫЛКА (ОТКРОЕТСЯ В БРАУЗЕРЕ НА ПК)</Text>
              <TextInput
                value={urlText}
                onChangeText={setUrlText}
                placeholder="https://youtube.com"
                placeholderTextColor={COLORS.textMuted}
                style={styles.input}
                autoCorrect={false}
                autoCapitalize="none"
                keyboardType="url"
              />
            </View>
          )}

          {type === 'screenshot' && (
            <View style={styles.sectionCard}>
              <Text style={styles.fieldLabel}>РЕЖИМ СКРИНШОТА</Text>
              <View style={styles.typeRow}>
                <Pressable
                  onPress={() => setScreenshotMode('save')}
                  style={[styles.typeChip, screenshotMode === 'save' && styles.typeChipActive]}
                >
                  <Text
                    style={[
                      styles.typeChipText,
                      screenshotMode === 'save' && styles.typeChipTextActive,
                    ]}
                  >
                    Сохранить PNG
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setScreenshotMode('snip')}
                  style={[styles.typeChip, screenshotMode === 'snip' && styles.typeChipActive]}
                >
                  <Text
                    style={[
                      styles.typeChipText,
                      screenshotMode === 'snip' && styles.typeChipTextActive,
                    ]}
                  >
                    Ножницы (Win+Shift+S)
                  </Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* Label & Subtitle */}
          <View style={styles.sectionCard}>
            <Text style={styles.fieldLabel}>НАЗВАНИЕ КНОПКИ</Text>
            <TextInput
              value={label}
              onChangeText={setLabel}
              placeholder="Например: Telegram, Steam, CS2..."
              placeholderTextColor={COLORS.textMuted}
              style={styles.input}
              maxLength={32}
            />
            <Text style={[styles.fieldLabel, { marginTop: 6 }]}>ПОДПИСЬ (НЕОБЯЗАТЕЛЬНО)</Text>
            <TextInput
              value={subtitle}
              onChangeText={setSubtitle}
              placeholder="Например: Запуск или Ctrl+Alt+M"
              placeholderTextColor={COLORS.textMuted}
              style={styles.input}
              maxLength={32}
            />
          </View>

          {/* Custom Photo OR Icon Picker */}
          <View style={styles.sectionCard}>
            <Text style={styles.fieldLabel}>ИКОНКА ИЛИ СВОЁ ФОТО</Text>

            <View style={styles.photoRow}>
              <Pressable onPress={handlePickPhoto} style={styles.photoBtn}>
                <Ionicons name="image-outline" size={17} color={COLORS.textPrimary} />
                <Text style={styles.photoBtnText}>Выбрать своё фото из галереи</Text>
              </Pressable>

              {imageUri && (
                <Pressable
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setImageUri(undefined);
                  }}
                  style={styles.clearPhotoBtn}
                >
                  <Ionicons name="close" size={18} color={COLORS.red} />
                </Pressable>
              )}
            </View>

            {/* Accent Color Swatches */}
            <Text style={[styles.fieldLabel, { marginTop: 8 }]}>ЦВЕТ ПОДСВЕТКИ</Text>
            <View style={styles.colorRow}>
              {ACCENT_COLORS.map((c) => {
                const selected = color === c;
                return (
                  <Pressable
                    key={c}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setColor(c);
                    }}
                    style={[
                      styles.colorDot,
                      { backgroundColor: c },
                      selected && styles.colorDotSelected,
                    ]}
                  />
                );
              })}
            </View>

            {/* 58-Icon Grid */}
            <Text style={[styles.fieldLabel, { marginTop: 8 }]}>
              БИБЛИОТЕКА ИКОНОК ({ICON_LIBRARY.length})
            </Text>
            <View style={styles.iconGrid}>
              {ICON_LIBRARY.map((ic) => {
                const selected = !imageUri && icon === ic;
                return (
                  <Pressable
                    key={ic}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setImageUri(undefined);
                      setIcon(ic);
                    }}
                    style={[
                      styles.iconCell,
                      selected && {
                        borderColor: color,
                        backgroundColor: `${color}22`,
                      },
                    ]}
                  >
                    <Ionicons name={ic} size={21} color={selected ? color : COLORS.textSecondary} />
                  </Pressable>
                );
              })}
            </View>
          </View>

          {editingMacro && (
            <Pressable onPress={handleDelete} style={styles.deleteBtn}>
              <Ionicons name="trash-outline" size={18} color={COLORS.red} />
              <Text style={styles.deleteBtnText}>Удалить макрос</Text>
            </Pressable>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.borderLight,
    backgroundColor: COLORS.surface,
  },
  modalTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  cancelText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    fontWeight: '500',
  },
  saveText: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  scrollBody: {
    padding: 16,
    paddingBottom: 56,
    gap: 14,
  },
  previewWrap: {
    alignItems: 'center',
    paddingVertical: 6,
  },
  previewTile: {
    width: 112,
    height: 116,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderBottomWidth: 2,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingTop: 10,
    gap: 6,
    overflow: 'hidden',
  },
  previewLed: {
    position: 'absolute',
    top: 9,
    right: 9,
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  previewIconBadge: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewImage: {
    width: 46,
    height: 46,
    borderRadius: 8,
  },
  previewLabel: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  previewSub: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '500',
  },
  sectionLabel: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.4,
    marginBottom: -6,
  },
  typeRow: {
    flexDirection: 'row',
    gap: 6,
  },
  typeChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 6,
  },
  typeChipActive: {
    backgroundColor: COLORS.textPrimary,
    borderColor: COLORS.textPrimary,
  },
  typeChipText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '500',
  },
  typeChipTextActive: {
    color: COLORS.bg,
    fontWeight: '600',
  },
  sectionCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 8,
  },
  fieldLabel: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 0.3,
  },
  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '400',
  },
  appPickerHeader: {
    flexDirection: 'row',
    gap: 8,
  },
  pcAppsBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.textPrimary,
    borderRadius: 8,
    paddingVertical: 10,
  },
  pcAppsBtnText: {
    color: COLORS.bg,
    fontSize: 13,
    fontWeight: '600',
  },
  refreshAppsBtn: {
    width: 40,
    borderRadius: 8,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appsBrowser: {
    backgroundColor: COLORS.bg,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    padding: 8,
    gap: 8,
  },
  searchInput: {
    backgroundColor: COLORS.surface,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: COLORS.textPrimary,
    fontSize: 13,
  },
  appsLoading: {
    paddingVertical: 20,
    alignItems: 'center',
    gap: 8,
  },
  appsLoadingText: {
    color: COLORS.textSecondary,
    fontSize: 12,
  },
  appsEmpty: {
    color: COLORS.textMuted,
    fontSize: 12,
    textAlign: 'center',
    paddingVertical: 14,
  },
  appsList: {
    maxHeight: 220,
  },
  appRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 6,
  },
  appRowIcon: {
    width: 28,
    height: 28,
    borderRadius: 6,
  },
  appRowFallback: {
    width: 28,
    height: 28,
    borderRadius: 6,
    backgroundColor: COLORS.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appRowName: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '500',
  },
  appRowPath: {
    color: COLORS.textMuted,
    fontSize: 10,
  },
  keyChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  keyChip: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  keyChipActive: {
    backgroundColor: COLORS.textPrimary,
    borderColor: COLORS.textPrimary,
  },
  keyChipText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  keyChipTextActive: {
    color: COLORS.bg,
  },
  photoRow: {
    flexDirection: 'row',
    gap: 8,
  },
  photoBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 8,
    paddingVertical: 10,
  },
  photoBtnText: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '500',
  },
  clearPhotoBtn: {
    width: 40,
    borderRadius: 8,
    backgroundColor: COLORS.redSoft,
    borderWidth: 1,
    borderColor: 'rgba(229, 72, 77, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingVertical: 2,
  },
  colorDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  colorDotSelected: {
    borderColor: COLORS.white,
    transform: [{ scale: 1.12 }],
  },
  iconGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  iconCell: {
    width: '14.5%',
    aspectRatio: 1,
    borderRadius: 8,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.redSoft,
    borderWidth: 1,
    borderColor: 'rgba(229, 72, 77, 0.35)',
    borderRadius: 8,
    paddingVertical: 12,
    marginTop: 4,
  },
  deleteBtnText: {
    color: COLORS.red,
    fontSize: 13,
    fontWeight: '600',
  },
});
