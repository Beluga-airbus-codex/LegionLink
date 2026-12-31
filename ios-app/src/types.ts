import { PowerMode } from './theme';

export type ConnectionMode = 'auto' | 'lan' | 'internet';
export type TransportType = 'lan' | 'internet';
export type BatteryChargeMode = 'conservation' | 'normal' | 'rapidcharge';

export interface PCProfile {
  id?: string;
  ip: string;
  port: number;
  token: string;
  name?: string;
  remoteUrl?: string;
  mode?: ConnectionMode;
  lastConnectedAt?: number;
}

export interface CpuTelemetry {
  name: string;
  usage_percent: number;
  temperature_c: number | null;
  temp_source: string;
  freq_mhz: number | null;
  cores_physical: number | null;
  cores_logical: number | null;
}

export interface GpuTelemetry {
  available: boolean;
  name: string;
  usage_percent: number;
  temperature_c: number | null;
  vram_used_gb: number;
  vram_total_gb: number;
  vram_percent: number;
  power_w: number | null;
  power_limit_w: number | null;
  clock_mhz: number | null;
  pstate?: string | null;
  source: string;
}

export interface FansTelemetry {
  cpu_rpm: number | null;
  gpu_rpm: number | null;
}

export interface RamTelemetry {
  used_gb: number;
  total_gb: number;
  available_gb: number;
  percent: number;
}

export interface DiskTelemetry {
  used_gb: number;
  total_gb: number;
  free_gb: number;
  percent: number;
}

export interface NetworkTelemetry {
  rx_kbps: number;
  tx_kbps: number;
}

export interface BatteryTelemetry {
  present: boolean;
  percent: number;
  plugged_in: boolean;
  charging: boolean;
  power_source: 'ac_300w' | 'usb_c' | 'battery' | string;
  power_source_label: string;
  time_left_min: number | null;
  charge_rate_w: number | null;
  temperature_c?: number | null;
  current_wh?: number | null;
  full_charge_wh?: number | null;
  design_wh?: number | null;
  health_percent?: number | null;
  cycle_count?: number | null;
  voltage_v?: number | null;
}

export interface DisplayTelemetry {
  refresh_rate_hz: number | null;
  width: number | null;
  height: number | null;
  brightness?: number | null;
  available_hz?: number[];
}

export interface PowerTelemetry {
  windows_plan: string;
  power_mode: PowerMode | string;
  available_modes?: PowerMode[];
  power_mode_source: 'llt' | 'windows' | string;
  llt_available: boolean;
  battery_mode?: BatteryChargeMode | string | null;
  conservation_mode: boolean | null;
  conservation_supported: boolean;
}

export interface LegionFeaturesTelemetry {
  battery_night_charge?: boolean | null;
  always_on_usb?: string | null;
  hybrid_mode?: string | null;
  instant_boot?: string | null;
  flip_to_start?: boolean | null;
  hdr?: boolean | null;
  over_drive?: boolean | null;
  microphone?: boolean | null;
  touchpad_lock?: boolean | null;
  fn_lock?: boolean | null;
  win_key_lock?: boolean | null;
  spectrum_profile?: number | null;
  spectrum_brightness?: number | null;
  supported_features?: string[];
}

export interface HelpersTelemetry {
  llt_installed?: boolean;
  llt_running?: boolean;
  sensor_app_installed?: boolean;
  sensor_app_name?: string | null;
  sensor_app_running?: boolean;
}

export interface AudioTelemetry {
  volume: number | null;
  muted: boolean | null;
}

export interface SystemTelemetry {
  shutdown_remaining_sec: number | null;
  remote_url?: string | null;
  uptime_sec?: number | null;
}

export interface TelemetrySnapshot {
  cpu: CpuTelemetry;
  gpu: GpuTelemetry;
  fans?: FansTelemetry;
  ram: RamTelemetry;
  disk?: DiskTelemetry;
  network?: NetworkTelemetry;
  battery: BatteryTelemetry;
  display: DisplayTelemetry;
  power: PowerTelemetry;
  legion?: LegionFeaturesTelemetry;
  helpers?: HelpersTelemetry;
  audio: AudioTelemetry;
  system: SystemTelemetry;
}

export interface MacroItem {
  id: string;
  label: string;
  subtitle: string;
  icon: string;
  image?: string;
  color: string;
  type: 'hotkey' | 'app' | 'screenshot' | 'url' | string;
  keys?: string[];
  path?: string;
  app_key?: string;
  url?: string;
  mode?: string;
}

export interface InstalledApp {
  name: string;
  path: string;
  args?: string[];
  image?: string | null;
}

export interface ProcessItem {
  pid: number;
  name: string;
  cpu: number;
  ram_mb: number;
}

export interface CommandAck {
  ok: boolean;
  message: string;
  data?: Record<string, any>;
}

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface ToastMessage {
  id: number;
  text: string;
  ok: boolean;
}
