import { NativeModules, Platform } from 'react-native';

export interface IslandPayload {
  hostName: string;
  mode: string;
  cpuTemp: number;
  cpuLoad: number;
  gpuTemp: number;
  gpuLoad: number;
  ramPercent: number;
  batteryPercent: number;
  pingMs: number;
  transport: string;
  connected: boolean;
  muted?: boolean;
  lanUrl?: string;
  remoteUrl?: string;
  token?: string;
}

interface NativeLegionIsland {
  isSupported(): Promise<boolean>;
  start(payload: IslandPayload): Promise<boolean>;
  update(payload: IslandPayload): Promise<boolean>;
  stop(): Promise<boolean>;
}

const nativeIsland: NativeLegionIsland | undefined =
  Platform.OS === 'ios' ? (NativeModules.LegionIsland as NativeLegionIsland | undefined) : undefined;

let lastPushAt = 0;

export async function isSystemIslandSupported(): Promise<boolean> {
  if (!nativeIsland?.isSupported) return false;
  try {
    return Boolean(await nativeIsland.isSupported());
  } catch {
    return false;
  }
}

export async function startSystemIsland(payload: IslandPayload): Promise<boolean> {
  if (!nativeIsland?.start) return false;
  try {
    lastPushAt = Date.now();
    return Boolean(await nativeIsland.start(payload));
  } catch {
    return false;
  }
}

export async function updateSystemIsland(payload: IslandPayload, force = false): Promise<boolean> {
  if (!nativeIsland?.update) return false;
  const now = Date.now();
  if (!force && now - lastPushAt < 2500) {
    return true;
  }
  lastPushAt = now;
  try {
    return Boolean(await nativeIsland.update(payload));
  } catch {
    return false;
  }
}

export async function stopSystemIsland(): Promise<void> {
  if (!nativeIsland?.stop) return;
  try {
    await nativeIsland.stop();
  } catch {
    // ignore
  }
}
