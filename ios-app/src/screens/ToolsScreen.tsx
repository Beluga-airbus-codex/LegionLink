import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import { StatusBadge } from '../components/StatusBadge';
import { useLegion } from '../context/LegionContext';
import { COLORS } from '../theme';
import { ProcessItem } from '../types';

interface ToolsScreenProps {
  onOpenConnect: () => void;
}

type ToolSubTab = 'shell' | 'processes' | 'clipboard';
type ShellType = 'powershell' | 'cmd';

interface ShellLogEntry {
  id: string;
  shell: ShellType;
  command: string;
  stdout: string;
  stderr: string;
  exitCode: number;
  durationMs: number;
}

const QUICK_COMMANDS: Array<{ label: string; cmd: string }> = [
  { label: 'ipconfig', cmd: 'ipconfig' },
  { label: 'nvidia-smi', cmd: 'nvidia-smi' },
  { label: 'whoami', cmd: 'whoami' },
  { label: 'dir', cmd: 'dir' },
  { label: 'ping 1.1.1.1', cmd: 'ping -n 3 1.1.1.1' },
  { label: 'порты', cmd: 'netstat -ano | findstr LISTENING' },
  { label: 'диски', cmd: 'Get-PSDrive -PSProvider FileSystem' },
  { label: 'отмена выкл.', cmd: 'shutdown /a' },
];

export const ToolsScreen: React.FC<ToolsScreenProps> = ({ onOpenConnect }) => {
  const { status, latencyMs, sendCommandAsync, showToast } = useLegion();

  const [subTab, setSubTab] = useState<ToolSubTab>('shell');

  // --- Shell state ---
  const [shellType, setShellType] = useState<ShellType>('powershell');
  const [cwd, setCwd] = useState<string>('~');
  const [cmdInput, setCmdInput] = useState<string>('');
  const [runningCmd, setRunningCmd] = useState<boolean>(false);
  const [entries, setEntries] = useState<ShellLogEntry[]>([]);
  const [history, setHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState<number>(-1);
  const terminalScrollRef = useRef<ScrollView | null>(null);

  // --- Processes state ---
  const [processes, setProcesses] = useState<ProcessItem[]>([]);
  const [loadingProcs, setLoadingProcs] = useState<boolean>(false);
  const [procSort, setProcSort] = useState<'cpu' | 'ram'>('cpu');
  const [procQuery, setProcQuery] = useState<string>('');

  // --- Clipboard & URL state ---
  const [pcClipText, setPcClipText] = useState<string>('');
  const [sendText, setSendText] = useState<string>('');
  const [urlInput, setUrlInput] = useState<string>('');
  const [clipLoading, setClipLoading] = useState<boolean>(false);

  // Sync initial CWD on connect
  useEffect(() => {
    if (status === 'connected') {
      sendCommandAsync('shell_cwd', {}, 5000).then((res) => {
        if (res.ok && res.data?.cwd) {
          setCwd(String(res.data.cwd));
        }
      });
    }
  }, [status, sendCommandAsync]);

  const loadProcesses = useCallback(
    async (sort: 'cpu' | 'ram' = procSort, query: string = procQuery) => {
      if (status !== 'connected') return;
      setLoadingProcs(true);
      const res = await sendCommandAsync(
        'list_processes',
        { sort_by: sort, query, limit: 35 },
        10000
      );
      setLoadingProcs(false);
      if (res.ok && Array.isArray(res.data?.processes)) {
        setProcesses(res.data.processes as ProcessItem[]);
      }
    },
    [status, procSort, procQuery, sendCommandAsync]
  );

  useEffect(() => {
    if (status === 'connected' && subTab === 'processes') {
      loadProcesses();
    }
  }, [status, subTab, loadProcesses]);

  const runShellCommand = async (rawCmd?: string) => {
    const command = (rawCmd ?? cmdInput).trim();
    if (!command || runningCmd) return;
    if (status !== 'connected') {
      showToast('Нет подключения к ПК', false);
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (rawCmd == null) setCmdInput('');
    setHistIdx(-1);
    setHistory((prev) => [command, ...prev.filter((c) => c !== command)].slice(0, 30));
    setRunningCmd(true);

    const res = await sendCommandAsync(
      'shell_exec',
      { command, shell: shellType, timeout: 25 },
      28000
    );
    setRunningCmd(false);

    const d = res.data || {};
    if (d.cwd) setCwd(String(d.cwd));

    setEntries((prev) => [
      ...prev.slice(-29),
      {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        shell: shellType,
        command,
        stdout: String(d.stdout || ''),
        stderr: String(d.stderr || (!res.ok && !d.stdout ? res.message : '')),
        exitCode: typeof d.exit_code === 'number' ? d.exit_code : res.ok ? 0 : 1,
        durationMs: typeof d.duration_ms === 'number' ? d.duration_ms : 0,
      },
    ]);

    setTimeout(() => {
      terminalScrollRef.current?.scrollToEnd({ animated: true });
    }, 60);
  };

  const stepHistory = (dir: 'up' | 'down') => {
    if (history.length === 0) return;
    Haptics.selectionAsync().catch(() => {});
    if (dir === 'up') {
      const next = Math.min(history.length - 1, histIdx + 1);
      setHistIdx(next);
      setCmdInput(history[next]);
    } else {
      const next = histIdx - 1;
      if (next < 0) {
        setHistIdx(-1);
        setCmdInput('');
      } else {
        setHistIdx(next);
        setCmdInput(history[next]);
      }
    }
  };

  const handleKillProcess = (proc: ProcessItem) => {
    Alert.alert(
      `Завершить ${proc.name}?`,
      `PID ${proc.pid} · CPU ${proc.cpu}% · RAM ${proc.ram_mb} МБ`,
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Завершить',
          style: 'destructive',
          onPress: async () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
            const res = await sendCommandAsync('kill_process', { pid: proc.pid }, 8000);
            showToast(res.message || (res.ok ? 'Процесс завершён' : 'Ошибка'), res.ok);
            if (res.ok) loadProcesses();
          },
        },
      ]
    );
  };

  const handlePullClipboard = async () => {
    setClipLoading(true);
    const res = await sendCommandAsync('clipboard_get', {}, 8000);
    setClipLoading(false);
    if (res.ok) {
      const txt = String(res.data?.text || '');
      setPcClipText(txt);
      showToast(txt ? `Получено (${txt.length} симв.)` : 'Буфер ПК пуст', true);
    } else {
      showToast(res.message || 'Ошибка чтения буфера', false);
    }
  };

  const handlePushClipboard = async () => {
    if (!sendText.trim()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const res = await sendCommandAsync('clipboard_set', { text: sendText }, 8000);
    showToast(res.message || (res.ok ? 'Отправлено в буфер ПК' : 'Ошибка'), res.ok);
  };

  const handleOpenUrl = async () => {
    if (!urlInput.trim()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const res = await sendCommandAsync('open_url', { url: urlInput.trim() }, 8000);
    showToast(res.message || (res.ok ? 'Открыто на ПК' : 'Ошибка'), res.ok);
    if (res.ok) setUrlInput('');
  };

  const shortCwd = cwd.length > 36 ? '…' + cwd.slice(-34) : cwd;

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 4 : 0}
    >
      <View style={styles.container}>
        {/* Compact Header */}
        <View style={styles.header}>
          <Text style={styles.title}>Инструменты</Text>
          <StatusBadge status={status} latencyMs={latencyMs} onPress={onOpenConnect} />
        </View>

        {/* Sub-tab Switcher */}
        <View style={styles.segmentWrap}>
          {(
            [
              { key: 'shell', label: 'Консоль' },
              { key: 'processes', label: 'Процессы' },
              { key: 'clipboard', label: 'Буфер / URL' },
            ] as const
          ).map((t) => {
            const active = subTab === t.key;
            return (
              <Pressable
                key={t.key}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setSubTab(t.key);
                }}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
              >
                <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {status !== 'connected' ? (
          <View style={styles.emptyCard}>
            <Ionicons name="terminal-outline" size={28} color={COLORS.textMuted} />
            <Text style={styles.emptyTitle}>ПК не подключён</Text>
            <Text style={styles.emptySub}>
              Подключитесь к LegionLink PC Agent для доступа к командной строке, процессам и буферу обмена.
            </Text>
            <Pressable onPress={onOpenConnect} style={styles.primaryBtn}>
              <Text style={styles.primaryBtnText}>Подключить ПК</Text>
            </Pressable>
          </View>
        ) : subTab === 'shell' ? (
          /* ================= CONSOLE TAB ================= */
          <View style={styles.shellWrap}>
            {/* Top Shell Bar: PS/CMD + CWD + Clear */}
            <View style={styles.shellTopBar}>
              <View style={styles.shellModeSwitch}>
                {(['powershell', 'cmd'] as ShellType[]).map((s) => (
                  <Pressable
                    key={s}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setShellType(s);
                    }}
                    style={[styles.shellModeBtn, shellType === s && styles.shellModeBtnActive]}
                  >
                    <Text
                      style={[
                        styles.shellModeText,
                        shellType === s && styles.shellModeTextActive,
                      ]}
                    >
                      {s === 'powershell' ? 'PS' : 'CMD'}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.cwdText} numberOfLines={1}>
                {shortCwd}
              </Text>

              <Pressable
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setEntries([]);
                }}
                style={styles.iconBtn}
              >
                <Ionicons name="trash-outline" size={14} color={COLORS.textSecondary} />
              </Pressable>
            </View>

            {/* Quick Command Chips */}
            <View style={styles.quickBarWrap}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.quickRow}
              >
                {QUICK_COMMANDS.map((item) => (
                  <Pressable
                    key={item.label}
                    onPress={() => runShellCommand(item.cmd)}
                    style={({ pressed }) => [styles.quickChip, pressed && styles.pressed]}
                  >
                    <Text style={styles.quickChipText}>{item.label}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>

            {/* Terminal Output Viewport */}
            <ScrollView
              ref={terminalScrollRef}
              style={styles.terminalBox}
              contentContainerStyle={styles.terminalContent}
              keyboardShouldPersistTaps="handled"
            >
              {entries.length === 0 ? (
                <Text style={styles.termPlaceholder}>
                  Готово к выполнению команд ({shellType.toUpperCase()}).{'\n'}
                  Поддерживается `cd`, кириллица и вывод до 16 КБ.
                </Text>
              ) : (
                entries.map((entry) => (
                  <View key={entry.id} style={styles.termEntry}>
                    <View style={styles.termCmdRow}>
                      <Text style={styles.termPrompt}>
                        {entry.shell === 'powershell' ? 'PS>' : '>'} {entry.command}
                      </Text>
                      <Text
                        style={[
                          styles.termMeta,
                          { color: entry.exitCode === 0 ? COLORS.green : COLORS.red },
                        ]}
                      >
                        {entry.exitCode === 0 ? `${entry.durationMs}ms` : `err ${entry.exitCode}`}
                      </Text>
                    </View>
                    {entry.stdout ? (
                      <Text selectable style={styles.termStdout}>
                        {entry.stdout}
                      </Text>
                    ) : null}
                    {entry.stderr ? (
                      <Text selectable style={styles.termStderr}>
                        {entry.stderr}
                      </Text>
                    ) : null}
                    {!entry.stdout && !entry.stderr ? (
                      <Text style={styles.termEmptyOut}>(без вывода)</Text>
                    ) : null}
                  </View>
                ))
              )}
              {runningCmd && (
                <View style={styles.termRunningRow}>
                  <ActivityIndicator size="small" color={COLORS.textSecondary} />
                  <Text style={styles.termEmptyOut}>Выполнение...</Text>
                </View>
              )}
            </ScrollView>

            {/* Command Input Bar */}
            <View style={styles.cmdInputRow}>
              <Pressable onPress={() => stepHistory('up')} style={styles.histBtn}>
                <Ionicons name="chevron-up" size={16} color={COLORS.textSecondary} />
              </Pressable>
              <Pressable onPress={() => stepHistory('down')} style={styles.histBtn}>
                <Ionicons name="chevron-down" size={16} color={COLORS.textSecondary} />
              </Pressable>
              <TextInput
                value={cmdInput}
                onChangeText={setCmdInput}
                placeholder="Команда (например: dir, ipconfig)..."
                placeholderTextColor={COLORS.textMuted}
                style={styles.cmdInput}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="send"
                onSubmitEditing={() => runShellCommand()}
              />
              <Pressable
                onPress={() => runShellCommand()}
                disabled={runningCmd}
                style={[styles.runBtn, runningCmd && { opacity: 0.5 }]}
              >
                <Ionicons name="return-down-back" size={16} color={COLORS.bg} />
              </Pressable>
            </View>
          </View>
        ) : subTab === 'processes' ? (
          /* ================= PROCESSES TAB ================= */
          <View style={styles.procWrap}>
            <View style={styles.procToolbar}>
              <TextInput
                value={procQuery}
                onChangeText={setProcQuery}
                onSubmitEditing={() => loadProcesses(procSort, procQuery)}
                placeholder="Фильтр по имени или PID..."
                placeholderTextColor={COLORS.textMuted}
                style={styles.procSearch}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Pressable
                onPress={() => {
                  const next = procSort === 'cpu' ? 'ram' : 'cpu';
                  setProcSort(next);
                  loadProcesses(next, procQuery);
                }}
                style={styles.sortBtn}
              >
                <Text style={styles.sortBtnText}>{procSort.toUpperCase()}</Text>
              </Pressable>
              <Pressable
                onPress={() => loadProcesses(procSort, procQuery)}
                style={styles.iconBtn}
              >
                {loadingProcs ? (
                  <ActivityIndicator size="small" color={COLORS.textPrimary} />
                ) : (
                  <Ionicons name="refresh" size={15} color={COLORS.textPrimary} />
                )}
              </Pressable>
            </View>

            <View style={styles.procHeaderRow}>
              <Text style={[styles.procColHdr, { flex: 1 }]}>ПРОЦЕСС</Text>
              <Text style={[styles.procColHdr, { width: 48, textAlign: 'right' }]}>CPU</Text>
              <Text style={[styles.procColHdr, { width: 64, textAlign: 'right' }]}>ОЗУ</Text>
              <View style={{ width: 32 }} />
            </View>

            <ScrollView style={styles.procList} contentContainerStyle={styles.procListContent}>
              {processes.length === 0 && !loadingProcs ? (
                <Text style={styles.termPlaceholder}>Нажмите обновить для загрузки процессов</Text>
              ) : (
                processes.map((p) => (
                  <View key={p.pid} style={styles.procRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.procName} numberOfLines={1}>
                        {p.name}
                      </Text>
                      <Text style={styles.procPid}>PID {p.pid}</Text>
                    </View>
                    <Text
                      style={[
                        styles.procMetric,
                        { width: 48 },
                        p.cpu >= 30 && { color: COLORS.amber },
                        p.cpu >= 60 && { color: COLORS.red },
                      ]}
                    >
                      {p.cpu.toFixed(1)}%
                    </Text>
                    <Text style={[styles.procMetric, { width: 64 }]}>
                      {p.ram_mb >= 1024
                        ? `${(p.ram_mb / 1024).toFixed(1)} ГБ`
                        : `${Math.round(p.ram_mb)} МБ`}
                    </Text>
                    <Pressable
                      onPress={() => handleKillProcess(p)}
                      hitSlop={6}
                      style={styles.killBtn}
                    >
                      <Ionicons name="close" size={14} color={COLORS.red} />
                    </Pressable>
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        ) : (
          /* ================= CLIPBOARD & URL TAB ================= */
          <ScrollView style={styles.flex} contentContainerStyle={styles.clipBody} keyboardShouldPersistTaps="handled">
            {/* Pull from PC */}
            <View style={styles.card}>
              <View style={styles.cardRow}>
                <Text style={styles.cardTitle}>Буфер обмена ПК</Text>
                <Pressable onPress={handlePullClipboard} style={styles.smallBtn}>
                  {clipLoading ? (
                    <ActivityIndicator size="small" color={COLORS.textPrimary} />
                  ) : (
                    <>
                      <Ionicons name="download-outline" size={14} color={COLORS.textPrimary} />
                      <Text style={styles.smallBtnText}>Прочитать</Text>
                    </>
                  )}
                </Pressable>
              </View>
              <View style={styles.clipReadBox}>
                <Text selectable style={styles.clipReadText}>
                  {pcClipText || 'Нажмите «Прочитать», чтобы получить текст из буфера ПК'}
                </Text>
              </View>
            </View>

            {/* Push to PC */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Отправить в буфер ПК</Text>
              <TextInput
                value={sendText}
                onChangeText={setSendText}
                placeholder="Вставьте текст, ссылку или код..."
                placeholderTextColor={COLORS.textMuted}
                multiline
                style={styles.clipInput}
              />
              <View style={styles.cardRow}>
                <Pressable
                  onPress={() => setSendText('')}
                  style={styles.smallBtn}
                >
                  <Text style={styles.smallBtnText}>Очистить</Text>
                </Pressable>
                <Pressable onPress={handlePushClipboard} style={styles.primarySmallBtn}>
                  <Ionicons name="copy-outline" size={14} color={COLORS.bg} />
                  <Text style={styles.primarySmallBtnText}>Скопировать на ПК</Text>
                </Pressable>
              </View>
            </View>

            {/* Quick Open URL on PC */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Открыть ссылку в браузере ПК</Text>
              <View style={styles.urlRow}>
                <TextInput
                  value={urlInput}
                  onChangeText={setUrlInput}
                  placeholder="https://youtube.com/..."
                  placeholderTextColor={COLORS.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  onSubmitEditing={handleOpenUrl}
                  style={styles.urlInput}
                />
                <Pressable onPress={handleOpenUrl} style={styles.runBtn}>
                  <Ionicons name="open-outline" size={16} color={COLORS.bg} />
                </Pressable>
              </View>
            </View>
          </ScrollView>
        )}
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: COLORS.bg },
  container: {
    flex: 1,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 10,
    gap: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: 8,
    padding: 3,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  segmentBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    borderRadius: 6,
  },
  segmentBtnActive: {
    backgroundColor: COLORS.surfaceElevated,
  },
  segmentText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  segmentTextActive: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 20,
    alignItems: 'center',
    gap: 8,
    marginTop: 16,
  },
  emptyTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  emptySub: {
    color: COLORS.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },
  primaryBtn: {
    backgroundColor: COLORS.textPrimary,
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 16,
    marginTop: 4,
  },
  primaryBtnText: {
    color: COLORS.bg,
    fontSize: 13,
    fontWeight: '600',
  },
  /* --- Shell --- */
  shellWrap: {
    flex: 1,
    gap: 7,
  },
  shellTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  shellModeSwitch: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 2,
  },
  shellModeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  shellModeBtnActive: {
    backgroundColor: COLORS.textPrimary,
  },
  shellModeText: {
    color: COLORS.textSecondary,
    fontSize: 10,
    fontWeight: '600',
  },
  shellModeTextActive: {
    color: COLORS.bg,
  },
  cwdText: {
    flex: 1,
    color: COLORS.textMuted,
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  iconBtn: {
    width: 30,
    height: 30,
    borderRadius: 6,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickBarWrap: {
    height: 28,
  },
  quickRow: {
    gap: 6,
    alignItems: 'center',
  },
  quickChip: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  quickChipText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '500',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  terminalBox: {
    flex: 1,
    backgroundColor: '#08080A',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  terminalContent: {
    padding: 10,
    gap: 10,
  },
  termPlaceholder: {
    color: COLORS.textMuted,
    fontSize: 12,
    lineHeight: 18,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  termEntry: {
    gap: 4,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  termCmdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  termPrompt: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  termMeta: {
    fontSize: 10,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  termStdout: {
    color: '#D4D4D8',
    fontSize: 11,
    lineHeight: 16,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  termStderr: {
    color: '#FCA5A5',
    fontSize: 11,
    lineHeight: 16,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  termEmptyOut: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontStyle: 'italic',
  },
  termRunningRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cmdInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  histBtn: {
    width: 30,
    height: 36,
    borderRadius: 6,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cmdInput: {
    flex: 1,
    height: 36,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 7,
    paddingHorizontal: 10,
    color: COLORS.textPrimary,
    fontSize: 13,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  runBtn: {
    width: 36,
    height: 36,
    borderRadius: 7,
    backgroundColor: COLORS.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /* --- Processes --- */
  procWrap: {
    flex: 1,
    gap: 6,
  },
  procToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  procSearch: {
    flex: 1,
    height: 32,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 7,
    paddingHorizontal: 10,
    color: COLORS.textPrimary,
    fontSize: 12,
  },
  sortBtn: {
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 7,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sortBtnText: {
    color: COLORS.textPrimary,
    fontSize: 11,
    fontWeight: '600',
  },
  procHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  procColHdr: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  procList: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  procListContent: {
    paddingVertical: 2,
  },
  procRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
    gap: 6,
  },
  procName: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '500',
  },
  procPid: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontVariant: ['tabular-nums'],
  },
  procMetric: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '500',
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  killBtn: {
    width: 26,
    height: 26,
    borderRadius: 6,
    backgroundColor: COLORS.redSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /* --- Clipboard --- */
  clipBody: {
    gap: 10,
    paddingBottom: 24,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 8,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitle: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  smallBtnText: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '500',
  },
  primarySmallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.textPrimary,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  primarySmallBtnText: {
    color: COLORS.bg,
    fontSize: 12,
    fontWeight: '600',
  },
  clipReadBox: {
    backgroundColor: COLORS.bg,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
    minHeight: 56,
    maxHeight: 150,
  },
  clipReadText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  clipInput: {
    backgroundColor: COLORS.bg,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    padding: 10,
    minHeight: 68,
    maxHeight: 140,
    color: COLORS.textPrimary,
    fontSize: 13,
    textAlignVertical: 'top',
  },
  urlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  urlInput: {
    flex: 1,
    height: 36,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 7,
    paddingHorizontal: 10,
    color: COLORS.textPrimary,
    fontSize: 13,
  },
  pressed: {
    backgroundColor: COLORS.surfacePressed,
  },
});
