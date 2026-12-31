import Foundation
import SwiftUI

enum WatchConnectionMode: String, CaseIterable, Identifiable, Codable {
    case auto = "auto"
    case lan = "lan"
    case internet = "internet"

    var id: String { rawValue }

    var title: String {
        switch self {
        case .auto: return "Авто"
        case .lan: return "Wi-Fi"
        case .internet: return "Web"
        }
    }
}

enum WatchTransport: String {
    case lan = "LAN"
    case internet = "WEB"
}

enum WatchConnectionStatus: Equatable {
    case disconnected
    case connecting
    case connected
    case error(String)
}

struct WatchPCConfig: Codable, Equatable {
    var ip: String = "192.168.0.13"
    var port: Int = 8765
    var remoteUrl: String = ""
    var token: String = ""
    var name: String = "Lenovo Legion"
    var mode: WatchConnectionMode = .auto
}

struct TelemetryEnvelope: Decodable {
    let type: String
    let host: String?
    let remote_url: String?
    let macros: [WatchMacro]?
    let data: TelemetryData?
    let message: String?
    let ok: Bool?
    let action: String?
    let code: String?
    let ts: Double?
}

struct TelemetryData: Decodable {
    let cpu: CpuStats?
    let gpu: GpuStats?
    let fans: FansStats?
    let ram: RamStats?
    let battery: BatteryStats?
    let display: DisplayStats?
    let power: PowerStats?
    let legion: LegionFeatureStats?
    let audio: AudioStats?
    let system: SystemStats?
}

struct CpuStats: Decodable {
    let name: String?
    let usage_percent: Double?
    let temperature_c: Double?
    let freq_mhz: Int?
}

struct GpuStats: Decodable {
    let available: Bool?
    let name: String?
    let usage_percent: Double?
    let temperature_c: Double?
    let vram_used_gb: Double?
    let vram_total_gb: Double?
    let power_w: Double?
    let pstate: String?
}

struct FansStats: Decodable {
    let cpu_rpm: Int?
    let gpu_rpm: Int?
}

struct RamStats: Decodable {
    let used_gb: Double?
    let total_gb: Double?
    let percent: Double?
}

struct BatteryStats: Decodable {
    let present: Bool?
    let percent: Int?
    let plugged_in: Bool?
    let power_source: String?
    let power_source_label: String?
    let temperature_c: Double?
    let current_wh: Double?
    let full_charge_wh: Double?
    let health_percent: Double?
    let charge_rate_w: Double?
}

struct DisplayStats: Decodable {
    let refresh_rate_hz: Int?
    let width: Int?
    let height: Int?
    let brightness: Int?
}

struct PowerStats: Decodable {
    let windows_plan: String?
    let power_mode: String?
    let available_modes: [String]?
    let llt_available: Bool?
    let battery_mode: String?
    let conservation_mode: Bool?
}

struct LegionFeatureStats: Decodable {
    let battery_night_charge: Bool?
    let always_on_usb: String?
    let hybrid_mode: String?
    let hdr: Bool?
    let over_drive: Bool?
    let microphone: Bool?
    let touchpad_lock: Bool?
    let fn_lock: Bool?
    let win_key_lock: Bool?
    let spectrum_profile: Int?
    let spectrum_brightness: Int?
}

struct AudioStats: Decodable {
    let volume: Int?
    let muted: Bool?
}

struct SystemStats: Decodable {
    let shutdown_remaining_sec: Int?
    let remote_url: String?
}

struct WatchMacro: Decodable, Identifiable, Equatable {
    let id: String
    let label: String
    let subtitle: String?
    let icon: String?
    let image: String?
    let color: String?
    let type: String?
}

enum LegionTheme {
    static let bg = Color(red: 11/255, green: 13/255, blue: 18/255)
    static let card = Color(red: 19/255, green: 23/255, blue: 34/255)
    static let cardElevated = Color(red: 26/255, green: 32/255, blue: 48/255)
    static let cyan = Color(red: 0/255, green: 212/255, blue: 255/255)
    static let blue = Color(red: 59/255, green: 130/255, blue: 246/255)
    static let red = Color(red: 255/255, green: 42/255, blue: 75/255)
    static let orange = Color(red: 255/255, green: 107/255, blue: 0/255)
    static let purple = Color(red: 158/255, green: 140/255, blue: 252/255)
    static let green = Color(red: 16/255, green: 185/255, blue: 129/255)
    static let amber = Color(red: 245/255, green: 158/255, blue: 11/255)
    static let muted = Color(red: 148/255, green: 163/255, blue: 184/255)

    static func modeColor(_ mode: String) -> Color {
        switch mode.lowercased() {
        case "quiet": return cyan
        case "performance": return red
        case "extreme": return orange
        case "custom", "godmode": return purple
        default: return blue
        }
    }

    static func modeIcon(_ mode: String) -> String {
        switch mode.lowercased() {
        case "quiet": return "leaf.fill"
        case "performance": return "flame.fill"
        case "extreme": return "bolt.fill"
        case "custom", "godmode": return "slider.horizontal.3"
        default: return "gauge.medium"
        }
    }

    static func modeShortTitle(_ mode: String) -> String {
        switch mode.lowercased() {
        case "quiet": return "Тихий"
        case "performance": return "Турбо"
        case "extreme": return "Экстрим"
        case "custom", "godmode": return "Свой"
        default: return "Баланс"
        }
    }

    static func color(fromHex hex: String?) -> Color {
        guard let raw = hex?.trimmingCharacters(in: CharacterSet(charactersIn: "# ")),
              raw.count == 6,
              let val = UInt64(raw, radix: 16) else {
            return cyan
        }
        let r = Double((val >> 16) & 0xFF) / 255.0
        let g = Double((val >> 8) & 0xFF) / 255.0
        let b = Double(val & 0xFF) / 255.0
        return Color(red: r, green: g, blue: b)
    }

    static func tempColor(_ temp: Double?) -> Color {
        guard let t = temp else { return muted }
        if t >= 85 { return red }
        if t >= 70 { return amber }
        return cyan
    }

    static func sfSymbol(forIonicon name: String?) -> String {
        switch (name ?? "").lowercased() {
        case "cube-outline": return "cube.fill"
        case "layers-outline": return "square.3.layers.3d"
        case "headset-outline", "logo-discord": return "headphones"
        case "camera-outline": return "camera.fill"
        case "crop-outline": return "crop"
        case "pulse-outline": return "waveform.path.ecg"
        case "desktop-outline": return "desktopcomputer"
        case "laptop-outline": return "laptopcomputer"
        case "browsers-outline": return "macwindow.on.rectangle"
        case "copy-outline": return "doc.on.doc"
        case "clipboard-outline": return "doc.on.clipboard"
        case "arrow-undo-outline": return "arrow.uturn.backward"
        case "folder-open-outline": return "folder.fill"
        case "game-controller-outline", "logo-steam": return "gamecontroller.fill"
        case "rocket-outline": return "paperplane.fill"
        case "flame-outline": return "flame.fill"
        case "musical-notes-outline": return "music.note"
        case "mic-outline": return "mic.fill"
        case "mic-off-outline": return "mic.slash.fill"
        case "globe-outline", "logo-chrome": return "globe"
        case "lock-closed-outline": return "lock.fill"
        case "power-outline": return "power"
        default: return "bolt.fill"
        }
    }
}
