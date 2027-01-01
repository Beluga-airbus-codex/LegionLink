const fs = require('fs');
const path = require('path');
const {
  withDangerousMod,
  withInfoPlist,
  withXcodeProject,
} = require('@expo/config-plugins');

const WIDGET_TARGET_NAME = 'LegionLinkWidget';

const ACTIVITY_ATTRIBUTES_SWIFT = `import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif
#if canImport(AppIntents)
import AppIntents
#endif

#if canImport(ActivityKit)
@available(iOS 16.1, *)
public struct LegionActivityAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    public var hostName: String
    public var mode: String
    public var cpuTemp: Int
    public var cpuLoad: Int
    public var gpuTemp: Int
    public var gpuLoad: Int
    public var ramPercent: Int
    public var batteryPercent: Int
    public var pingMs: Int
    public var transport: String
    public var connected: Bool
    public var muted: Bool

    public init(
      hostName: String,
      mode: String,
      cpuTemp: Int,
      cpuLoad: Int,
      gpuTemp: Int,
      gpuLoad: Int,
      ramPercent: Int,
      batteryPercent: Int,
      pingMs: Int,
      transport: String,
      connected: Bool,
      muted: Bool = false
    ) {
      self.hostName = hostName
      self.mode = mode
      self.cpuTemp = cpuTemp
      self.cpuLoad = cpuLoad
      self.gpuTemp = gpuTemp
      self.gpuLoad = gpuLoad
      self.ramPercent = ramPercent
      self.batteryPercent = batteryPercent
      self.pingMs = pingMs
      self.transport = transport
      self.connected = connected
      self.muted = muted
    }
  }

  public var deviceId: String
  public var lanUrl: String
  public var remoteUrl: String
  public var token: String

  public init(
    deviceId: String,
    lanUrl: String = "",
    remoteUrl: String = "",
    token: String = ""
  ) {
    self.deviceId = deviceId
    self.lanUrl = lanUrl
    self.remoteUrl = remoteUrl
    self.token = token
  }
}
#endif

#if canImport(ActivityKit) && canImport(AppIntents)
@available(iOS 17.0, *)
public struct LegionCommandIntent: LiveActivityIntent {
  public static var title: LocalizedStringResource = "LegionLink Quick Control"
  public static var description = IntentDescription("Send control command directly from Dynamic Island.")

  @Parameter(title: "Action")
  public var action: String

  @Parameter(title: "Value")
  public var value: String

  public init() {
    self.action = ""
    self.value = ""
  }

  public init(action: String, value: String = "") {
    self.action = action
    self.value = value
  }

  private static func postCommand(
    baseUrl: String,
    bodyData: Data,
    timeout: TimeInterval
  ) async -> [String: Any]? {
    let trimmed = baseUrl.trimmingCharacters(in: CharacterSet(charactersIn: " /"))
    guard !trimmed.isEmpty, let url = URL(string: "\\(trimmed)/api/command") else {
      return nil
    }
    var req = URLRequest(url: url)
    req.httpMethod = "POST"
    req.timeoutInterval = timeout
    req.setValue("application/json", forHTTPHeaderField: "Content-Type")
    req.httpBody = bodyData

    let cfg = URLSessionConfiguration.ephemeral
    cfg.timeoutIntervalForRequest = timeout
    cfg.timeoutIntervalForResource = timeout + 1.0
    let session = URLSession(configuration: cfg)
    defer { session.invalidateAndCancel() }

    do {
      let (data, resp) = try await session.data(for: req)
      guard let http = resp as? HTTPURLResponse, http.statusCode == 200 else {
        return nil
      }
      return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    } catch {
      return nil
    }
  }

  public func perform() async throws -> some IntentResult {
    guard let activity = Activity<LegionActivityAttributes>.activities.first else {
      return .result()
    }

    let attrs = activity.attributes
    guard !attrs.token.isEmpty else {
      return .result()
    }

    var params: [String: Any] = [:]
    if action == "set_power_mode" && !value.isEmpty {
      params["mode"] = value
    } else if action == "set_battery_mode" && !value.isEmpty {
      params["mode"] = value
    } else if action == "volume_up" || action == "volume_down" {
      params["step"] = 5
    }

    let payload: [String: Any] = [
      "token": attrs.token,
      "action": action,
      "params": params,
    ]
    guard let bodyData = try? JSONSerialization.data(withJSONObject: payload) else {
      return .result()
    }

    // Optimistic instant UI feedback in Dynamic Island
    var nextState = activity.content.state
    if action == "set_power_mode" && !value.isEmpty {
      nextState.mode = value
      await activity.update(ActivityContent(state: nextState, staleDate: nil))
    } else if action == "volume_mute" {
      nextState.muted.toggle()
      await activity.update(ActivityContent(state: nextState, staleDate: nil))
    }

    // Try LAN first (fast), then fall back to Internet tunnel URL
    var response: [String: Any]? = nil
    if !attrs.lanUrl.isEmpty {
      response = await Self.postCommand(baseUrl: attrs.lanUrl, bodyData: bodyData, timeout: 1.8)
    }
    if response == nil && !attrs.remoteUrl.isEmpty {
      response = await Self.postCommand(baseUrl: attrs.remoteUrl, bodyData: bodyData, timeout: 4.5)
    }

    // Sync exact server telemetry back into Dynamic Island immediately
    if let tel = response?["telemetry"] as? [String: Any] {
      var synced = activity.content.state
      if let pwr = tel["power"] as? [String: Any], let m = pwr["power_mode"] as? String {
        synced.mode = m
      }
      if let cpu = tel["cpu"] as? [String: Any] {
        if let t = cpu["temperature_c"] as? NSNumber { synced.cpuTemp = Int(round(t.doubleValue)) }
        if let u = cpu["usage_percent"] as? NSNumber { synced.cpuLoad = Int(round(u.doubleValue)) }
      }
      if let gpu = tel["gpu"] as? [String: Any] {
        if let t = gpu["temperature_c"] as? NSNumber { synced.gpuTemp = Int(round(t.doubleValue)) }
        if let u = gpu["usage_percent"] as? NSNumber { synced.gpuLoad = Int(round(u.doubleValue)) }
      }
      if let ram = tel["ram"] as? [String: Any], let p = ram["percent"] as? NSNumber {
        synced.ramPercent = Int(round(p.doubleValue))
      }
      if let bat = tel["battery"] as? [String: Any], let p = bat["percent"] as? NSNumber {
        synced.batteryPercent = p.intValue
      }
      if let aud = tel["audio"] as? [String: Any], let m = aud["muted"] as? NSNumber {
        synced.muted = m.boolValue
      }
      synced.connected = true
      await activity.update(ActivityContent(state: synced, staleDate: nil))
    }

    return .result()
  }
}
#endif
`;

const ISLAND_MODULE_SWIFT = `import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif

@objc(LegionIsland)
class LegionIsland: NSObject {

  @objc static func requiresMainQueueSetup() -> Bool {
    return false
  }

  private func parseState(from payload: NSDictionary) -> (
    hostName: String,
    mode: String,
    cpuTemp: Int,
    cpuLoad: Int,
    gpuTemp: Int,
    gpuLoad: Int,
    ramPercent: Int,
    batteryPercent: Int,
    pingMs: Int,
    transport: String,
    connected: Bool,
    muted: Bool,
    lanUrl: String,
    remoteUrl: String,
    token: String
  ) {
    let hostName = (payload["hostName"] as? String) ?? "Legion PC"
    let mode = (payload["mode"] as? String) ?? "balanced"
    let cpuTemp = (payload["cpuTemp"] as? NSNumber)?.intValue ?? 0
    let cpuLoad = (payload["cpuLoad"] as? NSNumber)?.intValue ?? 0
    let gpuTemp = (payload["gpuTemp"] as? NSNumber)?.intValue ?? 0
    let gpuLoad = (payload["gpuLoad"] as? NSNumber)?.intValue ?? 0
    let ramPercent = (payload["ramPercent"] as? NSNumber)?.intValue ?? 0
    let batteryPercent = (payload["batteryPercent"] as? NSNumber)?.intValue ?? 100
    let pingMs = (payload["pingMs"] as? NSNumber)?.intValue ?? 0
    let transport = (payload["transport"] as? String) ?? "LAN"
    let connected = (payload["connected"] as? NSNumber)?.boolValue ?? true
    let muted = (payload["muted"] as? NSNumber)?.boolValue ?? false
    let lanUrl = (payload["lanUrl"] as? String) ?? ""
    let remoteUrl = (payload["remoteUrl"] as? String) ?? ""
    let token = (payload["token"] as? String) ?? ""
    return (hostName, mode, cpuTemp, cpuLoad, gpuTemp, gpuLoad, ramPercent, batteryPercent, pingMs, transport, connected, muted, lanUrl, remoteUrl, token)
  }

  @objc func isSupported(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    #if canImport(ActivityKit)
    if #available(iOS 16.2, *) {
      resolve(ActivityAuthorizationInfo().areActivitiesEnabled)
      return
    }
    #endif
    resolve(false)
  }

  @objc func start(
    _ payload: NSDictionary,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    #if canImport(ActivityKit)
    if #available(iOS 16.2, *) {
      guard ActivityAuthorizationInfo().areActivitiesEnabled else {
        resolve(false)
        return
      }
      let p = parseState(from: payload)
      let state = LegionActivityAttributes.ContentState(
        hostName: p.hostName,
        mode: p.mode,
        cpuTemp: p.cpuTemp,
        cpuLoad: p.cpuLoad,
        gpuTemp: p.gpuTemp,
        gpuLoad: p.gpuLoad,
        ramPercent: p.ramPercent,
        batteryPercent: p.batteryPercent,
        pingMs: p.pingMs,
        transport: p.transport,
        connected: p.connected,
        muted: p.muted
      )
      let content = ActivityContent(state: state, staleDate: nil)

      Task {
        // Recreate activity if endpoint/token changed so interactive buttons always have fresh credentials
        if let existing = Activity<LegionActivityAttributes>.activities.first {
          if existing.attributes.lanUrl == p.lanUrl &&
             existing.attributes.remoteUrl == p.remoteUrl &&
             existing.attributes.token == p.token {
            await existing.update(content)
            resolve(true)
            return
          }
          for old in Activity<LegionActivityAttributes>.activities {
            await old.end(nil, dismissalPolicy: .immediate)
          }
        }
        do {
          let attrs = LegionActivityAttributes(
            deviceId: p.hostName,
            lanUrl: p.lanUrl,
            remoteUrl: p.remoteUrl,
            token: p.token
          )
          _ = try Activity<LegionActivityAttributes>.request(
            attributes: attrs,
            content: content,
            pushType: nil
          )
          resolve(true)
        } catch {
          resolve(false)
        }
      }
      return
    }
    #endif
    resolve(false)
  }

  @objc func update(
    _ payload: NSDictionary,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    #if canImport(ActivityKit)
    if #available(iOS 16.2, *) {
      let p = parseState(from: payload)
      let state = LegionActivityAttributes.ContentState(
        hostName: p.hostName,
        mode: p.mode,
        cpuTemp: p.cpuTemp,
        cpuLoad: p.cpuLoad,
        gpuTemp: p.gpuTemp,
        gpuLoad: p.gpuLoad,
        ramPercent: p.ramPercent,
        batteryPercent: p.batteryPercent,
        pingMs: p.pingMs,
        transport: p.transport,
        connected: p.connected,
        muted: p.muted
      )
      let content = ActivityContent(state: state, staleDate: nil)

      Task {
        for activity in Activity<LegionActivityAttributes>.activities {
          await activity.update(content)
        }
        resolve(true)
      }
      return
    }
    #endif
    resolve(false)
  }

  @objc func stop(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    #if canImport(ActivityKit)
    if #available(iOS 16.2, *) {
      Task {
        for activity in Activity<LegionActivityAttributes>.activities {
          await activity.end(nil, dismissalPolicy: .immediate)
        }
        resolve(true)
      }
      return
    }
    #endif
    resolve(true)
  }
}
`;

const ISLAND_MODULE_OBJC = `#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(LegionIsland, NSObject)

RCT_EXTERN_METHOD(isSupported:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(start:(NSDictionary *)payload
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(update:(NSDictionary *)payload
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(stop:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

@end
`;

const WIDGET_SWIFT = `import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

@available(iOS 16.2, *)
private func modeColor(_ mode: String) -> Color {
  switch mode.lowercased() {
  case "quiet":
    return Color(red: 0.30, green: 0.60, blue: 1.0)
  case "performance":
    return Color(red: 0.90, green: 0.28, blue: 0.30)
  case "extreme":
    return Color(red: 1.0, green: 0.42, blue: 0.0)
  case "custom":
    return Color(red: 0.62, green: 0.55, blue: 0.99)
  default:
    return Color(red: 0.90, green: 0.90, blue: 0.92)
  }
}

@available(iOS 16.2, *)
private func modeLabel(_ mode: String) -> String {
  switch mode.lowercased() {
  case "quiet": return "Тихий"
  case "performance": return "Турбо"
  case "extreme": return "Экстрим"
  case "custom": return "Свой"
  default: return "Баланс"
  }
}

@available(iOS 16.2, *)
private func tempColor(_ temp: Int) -> Color {
  if temp >= 85 { return Color(red: 0.90, green: 0.28, blue: 0.30) }
  if temp >= 72 { return Color(red: 0.90, green: 0.63, blue: 0.05) }
  return .white
}

@available(iOS 16.2, *)
struct LegionLinkLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: LegionActivityAttributes.self) { context in
      let s = context.state
      VStack(spacing: 7) {
        HStack {
          HStack(spacing: 6) {
            Circle()
              .fill(s.connected ? modeColor(s.mode) : Color.gray)
              .frame(width: 7, height: 7)
            Text(s.hostName)
              .font(.system(size: 13, weight: .semibold))
              .foregroundColor(.white)
              .lineLimit(1)
          }
          Spacer()
          Text(s.connected ? "\\(modeLabel(s.mode)) · \\(s.transport) \\(s.pingMs > 0 ? "\\(s.pingMs)ms" : "")" : "Offline")
            .font(.system(size: 11, weight: .medium, design: .monospaced))
            .foregroundColor(Color(white: 0.65))
        }

        HStack(spacing: 6) {
          metricPill(title: "CPU", value: s.cpuTemp > 0 ? "\\(s.cpuTemp)°" : "\\(s.cpuLoad)%", sub: "\\(s.cpuLoad)%", tint: tempColor(s.cpuTemp))
          metricPill(title: "GPU", value: s.gpuTemp > 0 ? "\\(s.gpuTemp)°" : "\\(s.gpuLoad)%", sub: "\\(s.gpuLoad)%", tint: tempColor(s.gpuTemp))
          metricPill(title: "RAM", value: "\\(s.ramPercent)%", sub: "ОЗУ", tint: .white)
          metricPill(title: "BAT", value: "\\(s.batteryPercent)%", sub: "АКБ", tint: Color(red: 0.19, green: 0.64, blue: 0.42))
        }

        if #available(iOS 17.0, *) {
          interactiveControls(state: s)
        }
      }
      .padding(.horizontal, 13)
      .padding(.vertical, 11)
      .activityBackgroundTint(Color(red: 0.06, green: 0.06, blue: 0.07))
      .activitySystemActionForegroundColor(.white)
    } dynamicIsland: { context in
      let s = context.state
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          HStack(spacing: 6) {
            Circle()
              .fill(s.connected ? modeColor(s.mode) : Color.gray)
              .frame(width: 7, height: 7)
            VStack(alignment: .leading, spacing: 1) {
              Text(s.hostName)
                .font(.system(size: 12, weight: .semibold))
                .foregroundColor(.white)
                .lineLimit(1)
              Text(modeLabel(s.mode))
                .font(.system(size: 10, weight: .medium))
                .foregroundColor(modeColor(s.mode))
            }
          }
          .padding(.leading, 4)
        }
        DynamicIslandExpandedRegion(.trailing) {
          VStack(alignment: .trailing, spacing: 1) {
            Text(s.connected ? s.transport : "OFF")
              .font(.system(size: 11, weight: .semibold, design: .monospaced))
              .foregroundColor(s.connected ? Color(red: 0.19, green: 0.64, blue: 0.42) : Color(red: 0.90, green: 0.28, blue: 0.30))
            if s.pingMs > 0 {
              Text("\\(s.pingMs) ms")
                .font(.system(size: 10, weight: .medium, design: .monospaced))
                .foregroundColor(Color(white: 0.6))
            }
          }
          .padding(.trailing, 4)
        }
        DynamicIslandExpandedRegion(.bottom) {
          VStack(spacing: 6) {
            HStack(spacing: 5) {
              metricPill(title: "CPU", value: s.cpuTemp > 0 ? "\\(s.cpuTemp)°" : "\\(s.cpuLoad)%", sub: "\\(s.cpuLoad)%", tint: tempColor(s.cpuTemp))
              metricPill(title: "GPU", value: s.gpuTemp > 0 ? "\\(s.gpuTemp)°" : "\\(s.gpuLoad)%", sub: "\\(s.gpuLoad)%", tint: tempColor(s.gpuTemp))
              metricPill(title: "RAM", value: "\\(s.ramPercent)%", sub: "ОЗУ", tint: .white)
              metricPill(title: "BAT", value: "\\(s.batteryPercent)%", sub: "АКБ", tint: Color(red: 0.19, green: 0.64, blue: 0.42))
            }
            if #available(iOS 17.0, *) {
              interactiveControls(state: s)
            }
          }
          .padding(.top, 2)
        }
      } compactLeading: {
        HStack(spacing: 4) {
          Circle()
            .fill(s.connected ? modeColor(s.mode) : Color.gray)
            .frame(width: 6, height: 6)
          Text(s.cpuTemp > 0 ? "C \\(s.cpuTemp)°" : "C \\(s.cpuLoad)%")
            .font(.system(size: 11, weight: .semibold, design: .monospaced))
            .foregroundColor(tempColor(s.cpuTemp))
        }
      } compactTrailing: {
        Text(s.gpuTemp > 0 ? "G \\(s.gpuTemp)°" : "R \\(s.ramPercent)%")
          .font(.system(size: 11, weight: .semibold, design: .monospaced))
          .foregroundColor(s.gpuTemp > 0 ? tempColor(s.gpuTemp) : Color(white: 0.8))
      } minimal: {
        ZStack {
          Circle()
            .stroke(modeColor(s.mode), lineWidth: 2)
          Text(s.cpuTemp > 0 ? "\\(s.cpuTemp)" : "\\(s.cpuLoad)")
            .font(.system(size: 9, weight: .bold, design: .monospaced))
            .foregroundColor(.white)
        }
      }
      .keylineTint(modeColor(s.mode))
    }
  }

  @available(iOS 17.0, *)
  @ViewBuilder
  private func interactiveControls(state s: LegionActivityAttributes.ContentState) -> some View {
    let cur = s.mode.lowercased()
    VStack(spacing: 5) {
      // Row 1: Thermal / Power modes
      HStack(spacing: 5) {
        modeBtn(key: "quiet", title: "Тихий", active: cur == "quiet")
        modeBtn(key: "balanced", title: "Баланс", active: cur == "balanced")
        modeBtn(key: "performance", title: "Турбо", active: cur == "performance")
        modeBtn(key: "extreme", title: "Экстрим", active: cur == "extreme")
      }
      // Row 2: Quick PC Actions
      HStack(spacing: 5) {
        actionBtn(
          action: "volume_mute",
          icon: s.muted ? "speaker.slash.fill" : "speaker.wave.2.fill",
          label: s.muted ? "Вкл" : "Мут",
          tint: s.muted ? Color(red: 0.90, green: 0.28, blue: 0.30) : .white
        )
        actionBtn(
          action: "media_play_pause",
          icon: "playpause.fill",
          label: "Пауза",
          tint: .white
        )
        actionBtn(
          action: "monitor_off",
          icon: "eye.slash.fill",
          label: "Экран",
          tint: .white
        )
        actionBtn(
          action: "system_lock",
          icon: "lock.fill",
          label: "Блок",
          tint: Color(red: 0.90, green: 0.63, blue: 0.05)
        )
      }
    }
  }

  @available(iOS 17.0, *)
  @ViewBuilder
  private func modeBtn(key: String, title: String, active: Bool) -> some View {
    let c = modeColor(key)
    Button(intent: LegionCommandIntent(action: "set_power_mode", value: key)) {
      HStack(spacing: 3) {
        Circle()
          .fill(active ? c : Color(white: 0.35))
          .frame(width: 5, height: 5)
        Text(title)
          .font(.system(size: 10, weight: active ? .bold : .medium))
          .foregroundColor(active ? .white : Color(white: 0.72))
          .lineLimit(1)
          .minimumScaleFactor(0.75)
      }
      .frame(maxWidth: .infinity)
      .padding(.vertical, 6)
      .padding(.horizontal, 2)
      .background(active ? c.opacity(0.24) : Color(white: 0.13))
      .overlay(
        RoundedRectangle(cornerRadius: 7)
          .stroke(active ? c.opacity(0.75) : Color.clear, lineWidth: 1)
      )
      .cornerRadius(7)
    }
    .buttonStyle(.plain)
  }

  @available(iOS 17.0, *)
  @ViewBuilder
  private func actionBtn(action: String, icon: String, label: String, tint: Color) -> some View {
    Button(intent: LegionCommandIntent(action: action)) {
      HStack(spacing: 3) {
        Image(systemName: icon)
          .font(.system(size: 9.5, weight: .semibold))
          .foregroundColor(tint)
        Text(label)
          .font(.system(size: 10, weight: .medium))
          .foregroundColor(.white)
          .lineLimit(1)
          .minimumScaleFactor(0.8)
      }
      .frame(maxWidth: .infinity)
      .padding(.vertical, 6)
      .padding(.horizontal, 2)
      .background(Color(white: 0.14))
      .cornerRadius(7)
    }
    .buttonStyle(.plain)
  }

  @ViewBuilder
  private func metricPill(title: String, value: String, sub: String, tint: Color) -> some View {
    VStack(spacing: 0) {
      Text(title)
        .font(.system(size: 8.5, weight: .semibold))
        .foregroundColor(Color(white: 0.52))
      Text(value)
        .font(.system(size: 13, weight: .bold, design: .monospaced))
        .foregroundColor(tint)
        .lineLimit(1)
        .minimumScaleFactor(0.8)
      Text(sub)
        .font(.system(size: 8.5, weight: .medium, design: .monospaced))
        .foregroundColor(Color(white: 0.58))
    }
    .frame(maxWidth: .infinity)
    .padding(.vertical, 4)
    .background(Color(white: 0.11))
    .cornerRadius(7)
  }
}

@main
@available(iOS 16.2, *)
struct LegionLinkWidgetBundle: WidgetBundle {
  var body: some Widget {
    LegionLinkLiveActivity()
  }
}
`;

const WIDGET_INFO_PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>$(DEVELOPMENT_LANGUAGE)</string>
  <key>CFBundleDisplayName</key>
  <string>LegionLink Island</string>
  <key>CFBundleExecutable</key>
  <string>$(EXECUTABLE_NAME)</string>
  <key>CFBundleIdentifier</key>
  <string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>$(PRODUCT_NAME)</string>
  <key>CFBundlePackageType</key>
  <string>XPC!</string>
  <key>CFBundleShortVersionString</key>
  <string>2.0.0</string>
  <key>CFBundleVersion</key>
  <string>2</string>
  <key>MinimumOSVersion</key>
  <string>16.2</string>
  <key>NSLocalNetworkUsageDescription</key>
  <string>LegionLink Dynamic Island использует локальную сеть для мгновенного управления ПК.</string>
  <key>NSAppTransportSecurity</key>
  <dict>
    <key>NSAllowsLocalNetworking</key>
    <true/>
    <key>NSAllowsArbitraryLoads</key>
    <true/>
  </dict>
  <key>NSExtension</key>
  <dict>
    <key>NSExtensionPointIdentifier</key>
    <string>com.apple.widgetkit-extension</string>
  </dict>
</dict>
</plist>
`;

module.exports = function withDynamicIsland(config) {
  // 1. Enable Live Activities + 120Hz ProMotion + iPhone Air full-screen layout in Info.plist
  config = withInfoPlist(config, (cfg) => {
    cfg.modResults.NSSupportsLiveActivities = true;
    cfg.modResults.NSSupportsLiveActivitiesFrequentUpdates = true;
    cfg.modResults.CADisableMinimumFrameDurationOnPhone = true;
    cfg.modResults.UIRequiresFullScreen = true;
    return cfg;
  });

  // 2. Write Swift & Obj-C native bridge + Widget Extension source files
  config = withDangerousMod(config, [
    'ios',
    async (cfg) => {
      const iosRoot = cfg.modRequest.platformProjectRoot;
      const projectName = cfg.modRequest.projectName || 'LegionLink';
      const appDir = path.join(iosRoot, projectName);
      const widgetDir = path.join(iosRoot, WIDGET_TARGET_NAME);

      fs.mkdirSync(appDir, { recursive: true });
      fs.mkdirSync(widgetDir, { recursive: true });

      fs.writeFileSync(
        path.join(appDir, 'LegionActivityAttributes.swift'),
        ACTIVITY_ATTRIBUTES_SWIFT,
        'utf8'
      );
      fs.writeFileSync(
        path.join(appDir, 'LegionIslandModule.swift'),
        ISLAND_MODULE_SWIFT,
        'utf8'
      );
      fs.writeFileSync(
        path.join(appDir, 'LegionIslandModule.m'),
        ISLAND_MODULE_OBJC,
        'utf8'
      );

      // Ensure bridging header exposes RCTBridgeModule.h for Swift NativeModule
      const bridgingHeaderPath = path.join(appDir, `${projectName}-Bridging-Header.h`);
      const importLine = '#import <React/RCTBridgeModule.h>';
      if (fs.existsSync(bridgingHeaderPath)) {
        const current = fs.readFileSync(bridgingHeaderPath, 'utf8');
        if (!current.includes('RCTBridgeModule.h')) {
          fs.writeFileSync(bridgingHeaderPath, `${current.trimEnd()}\n${importLine}\n`, 'utf8');
        }
      } else {
        fs.writeFileSync(bridgingHeaderPath, `${importLine}\n`, 'utf8');
      }

      // Widget Extension files (self-contained in LegionLinkWidget/ for rock-solid Xcode 16 builds)
      fs.writeFileSync(
        path.join(widgetDir, 'LegionActivityAttributes.swift'),
        ACTIVITY_ATTRIBUTES_SWIFT,
        'utf8'
      );
      fs.writeFileSync(
        path.join(widgetDir, 'LegionLinkLiveActivity.swift'),
        WIDGET_SWIFT,
        'utf8'
      );
      fs.writeFileSync(
        path.join(widgetDir, `${WIDGET_TARGET_NAME}-Info.plist`),
        WIDGET_INFO_PLIST,
        'utf8'
      );

      return cfg;
    },
  ]);

  // 3. Register native files & WidgetKit Extension target in Xcode project
  config = withXcodeProject(config, (cfg) => {
    const proj = cfg.modResults;
    const projectName = cfg.modRequest.projectName || 'LegionLink';
    const mainBundleId = cfg.ios?.bundleIdentifier || 'com.legionlink.mobile';
    const widgetBundleId = `${mainBundleId}.widgets`;

    const mainTarget = proj.getFirstTarget();
    const mainTargetUuid = mainTarget.uuid;
    const mainGroupKey = proj.findPBXGroupKey({ name: projectName }) || proj.getFirstProject().firstProject.mainGroup;

    // Add Swift/Obj-C bridge files to main app target
    const mainSources = [
      `${projectName}/LegionActivityAttributes.swift`,
      `${projectName}/LegionIslandModule.swift`,
      `${projectName}/LegionIslandModule.m`,
    ];
    for (const src of mainSources) {
      if (!proj.hasFile(src)) {
        proj.addSourceFile(src, { target: mainTargetUuid }, mainGroupKey);
      }
    }

    // Ensure SWIFT_OBJC_BRIDGING_HEADER is configured on main target
    const mainBuildConfigs = proj.pbxXCBuildConfigurationSection();
    const mainConfigListUuid = mainTarget.firstTarget.buildConfigurationList;
    const mainConfigList = proj.pbxXCConfigurationList()[mainConfigListUuid];
    if (mainConfigList && Array.isArray(mainConfigList.buildConfigurations)) {
      for (const ref of mainConfigList.buildConfigurations) {
        const bc = mainBuildConfigs[ref.value];
        if (bc && bc.buildSettings) {
          if (!bc.buildSettings.SWIFT_OBJC_BRIDGING_HEADER) {
            bc.buildSettings.SWIFT_OBJC_BRIDGING_HEADER = `"${projectName}/${projectName}-Bridging-Header.h"`;
          }
          bc.buildSettings.SWIFT_VERSION = '5.0';
        }
      }
    }

    // Avoid duplicating widget target if prebuild ran without --clean
    const existingWidget = proj.pbxTargetByName(WIDGET_TARGET_NAME);
    if (!existingWidget) {
      const widgetTarget = proj.addTarget(
        WIDGET_TARGET_NAME,
        'app_extension',
        WIDGET_TARGET_NAME,
        widgetBundleId
      );

      // Create PBXGroup for Widget Extension files
      const widgetGroup = proj.addPbxGroup(
        [
          `${WIDGET_TARGET_NAME}/LegionActivityAttributes.swift`,
          `${WIDGET_TARGET_NAME}/LegionLinkLiveActivity.swift`,
          `${WIDGET_TARGET_NAME}/${WIDGET_TARGET_NAME}-Info.plist`,
        ],
        WIDGET_TARGET_NAME,
        '""'
      );
      const rootGroupKey = proj.getFirstProject().firstProject.mainGroup;
      proj.addToPbxGroup(widgetGroup.uuid, rootGroupKey);

      // Add Sources and Frameworks build phases to widget target (Swift auto-links SwiftUI/WidgetKit/ActivityKit/AppIntents)
      proj.addBuildPhase(
        [
          `${WIDGET_TARGET_NAME}/LegionActivityAttributes.swift`,
          `${WIDGET_TARGET_NAME}/LegionLinkLiveActivity.swift`,
        ],
        'PBXSourcesBuildPhase',
        'Sources',
        widgetTarget.uuid
      );

      proj.addBuildPhase(
        [],
        'PBXFrameworksBuildPhase',
        'Frameworks',
        widgetTarget.uuid
      );

      // Configure build settings on Widget Extension target (iOS 16.2+, Swift 5, unsigned CI compatible)
      const widgetConfigList = proj.pbxXCConfigurationList()[widgetTarget.pbxNativeTarget.buildConfigurationList];
      if (widgetConfigList && Array.isArray(widgetConfigList.buildConfigurations)) {
        for (const ref of widgetConfigList.buildConfigurations) {
          const bc = mainBuildConfigs[ref.value];
          if (bc && bc.buildSettings) {
            bc.buildSettings.IPHONEOS_DEPLOYMENT_TARGET = '16.2';
            bc.buildSettings.SWIFT_VERSION = '5.0';
            bc.buildSettings.TARGETED_DEVICE_FAMILY = '"1"';
            bc.buildSettings.MARKETING_VERSION = '2.0.0';
            bc.buildSettings.CURRENT_PROJECT_VERSION = '2';
            bc.buildSettings.GENERATE_INFOPLIST_FILE = 'NO';
            bc.buildSettings.INFOPLIST_FILE = `"${WIDGET_TARGET_NAME}/${WIDGET_TARGET_NAME}-Info.plist"`;
            bc.buildSettings.PRODUCT_BUNDLE_IDENTIFIER = `"${widgetBundleId}"`;
            bc.buildSettings.CODE_SIGNING_ALLOWED = 'NO';
            bc.buildSettings.CODE_SIGNING_REQUIRED = 'NO';
            bc.buildSettings.CODE_SIGN_IDENTITY = '""';
            bc.buildSettings.ENABLE_USER_SCRIPT_SANDBOXING = 'NO';
            bc.buildSettings.CLANG_ENABLE_MODULES = 'YES';
          }
        }
      }
    }

    return cfg;
  });

  return config;
};
