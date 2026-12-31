import SwiftUI

struct ControlWatchView: View {
    @EnvironmentObject private var client: WatchLegionClient
    @State private var crownVolume: Double = 50
    @State private var lastSentVolume: Int = -1
    @State private var confirmSleep = false

    private var activeMode: String {
        (client.telemetry?.power?.power_mode ?? "balanced").lowercased()
    }

    private var batteryMode: String {
        if let bm = client.telemetry?.power?.battery_mode, !bm.isEmpty {
            return bm.lowercased()
        }
        return (client.telemetry?.power?.conservation_mode ?? false) ? "conservation" : "normal"
    }

    private var isMuted: Bool {
        client.telemetry?.audio?.muted ?? false
    }

    private var micOn: Bool {
        client.telemetry?.legion?.microphone ?? true
    }

    private var touchpadLocked: Bool {
        client.telemetry?.legion?.touchpad_lock ?? false
    }

    private var hdrOn: Bool {
        client.telemetry?.legion?.hdr ?? false
    }

    private var spectrumProfile: Int {
        client.telemetry?.legion?.spectrum_profile ?? 1
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                Text("РЕЖИМ LEGION")
                    .font(.system(size: 10, weight: .black))
                    .foregroundColor(LegionTheme.cyan)
                    .frame(maxWidth: .infinity, alignment: .leading)

                // Row 1: Quiet / Balanced / Performance
                HStack(spacing: 5) {
                    modeButton(key: "quiet", title: "Тихий", icon: "leaf.fill", color: LegionTheme.cyan)
                    modeButton(key: "balanced", title: "Баланс", icon: "gauge.medium", color: LegionTheme.blue)
                    modeButton(key: "performance", title: "Турбо", icon: "flame.fill", color: LegionTheme.red)
                }

                // Row 2: Extreme / Custom
                HStack(spacing: 5) {
                    modeButton(key: "extreme", title: "Экстрим", icon: "bolt.fill", color: LegionTheme.orange)
                    modeButton(key: "custom", title: "Свой", icon: "slider.horizontal.3", color: LegionTheme.purple)
                }

                // Battery Charging Modes: Conservation / Normal / Rapid Charge
                Text("ЗАРЯДКА АКБ")
                    .font(.system(size: 10, weight: .black))
                    .foregroundColor(LegionTheme.green)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.top, 2)

                HStack(spacing: 5) {
                    batButton(key: "conservation", title: "80%", color: LegionTheme.green)
                    batButton(key: "normal", title: "100%", color: LegionTheme.blue)
                    batButton(key: "rapidcharge", title: "Rapid", color: LegionTheme.amber)
                }

                // Hardware Quick Toggles (Mic, Touchpad, HDR, Keyboard RGB Profile)
                HStack(spacing: 5) {
                    quickToggle(
                        icon: micOn ? "mic.fill" : "mic.slash.fill",
                        label: "Микр.",
                        active: micOn,
                        color: LegionTheme.green
                    ) {
                        client.sendCommand("set_legion_feature", params: ["feature": "microphone", "value": !micOn])
                    }
                    quickToggle(
                        icon: "hand.tap.fill",
                        label: "Тачпад",
                        active: touchpadLocked,
                        color: LegionTheme.cyan
                    ) {
                        client.sendCommand("set_legion_feature", params: ["feature": "touchpad-lock", "value": !touchpadLocked])
                    }
                }

                HStack(spacing: 5) {
                    quickToggle(
                        icon: "sparkles.tv",
                        label: "HDR",
                        active: hdrOn,
                        color: LegionTheme.amber
                    ) {
                        client.sendCommand("set_legion_feature", params: ["feature": "hdr", "value": !hdrOn])
                    }
                    quickToggle(
                        icon: "keyboard.fill",
                        label: "RGB П\(spectrumProfile)",
                        active: true,
                        color: LegionTheme.purple
                    ) {
                        let nextP = (spectrumProfile % 6) + 1
                        client.sendCommand("set_spectrum_profile", params: ["profile": nextP])
                    }
                }

                // Launch LLT & Sensor Apps Helper Button
                Button {
                    client.sendCommand("launch_sensor_apps", params: ["install_lhm": false])
                } label: {
                    HStack(spacing: 5) {
                        Image(systemName: "thermometer.medium")
                            .foregroundColor(LegionTheme.amber)
                        Text("Запустить LLT / Датчики")
                            .font(.system(size: 10, weight: .bold))
                            .foregroundColor(.white)
                            .lineLimit(1)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 8)
                    .background(RoundedRectangle(cornerRadius: 11).fill(LegionTheme.card))
                }
                .buttonStyle(.plain)

                // Digital Crown Volume Card
                VStack(spacing: 6) {
                    HStack {
                        Image(systemName: isMuted ? "speaker.slash.fill" : "speaker.wave.2.fill")
                            .foregroundColor(isMuted ? LegionTheme.red : LegionTheme.cyan)
                        Text("Громкость (Crown)")
                            .font(.system(size: 10, weight: .bold))
                            .foregroundColor(LegionTheme.muted)
                        Spacer()
                        Text(isMuted ? "MUTE" : "\(Int(round(crownVolume)))%")
                            .font(.system(size: 12, weight: .black))
                            .foregroundColor(isMuted ? LegionTheme.red : LegionTheme.cyan)
                    }

                    ProgressView(value: crownVolume, total: 100)
                        .tint(isMuted ? LegionTheme.red : LegionTheme.cyan)

                    HStack(spacing: 6) {
                        volStepBtn(icon: "minus") {
                            client.sendCommand("volume_down", params: ["step": 5])
                        }
                        volStepBtn(icon: isMuted ? "speaker.wave.2.fill" : "speaker.slash.fill") {
                            client.sendCommand("volume_mute")
                        }
                        volStepBtn(icon: "plus") {
                            client.sendCommand("volume_up", params: ["step": 5])
                        }
                    }
                }
                .padding(9)
                .background(RoundedRectangle(cornerRadius: 13).fill(LegionTheme.card))
                .focusable(true)
                .digitalCrownRotation(
                    $crownVolume,
                    from: 0.0,
                    through: 100.0,
                    by: 2.0,
                    sensitivity: .medium,
                    isContinuous: false,
                    isHapticFeedbackEnabled: true
                )
                .onChange(of: crownVolume) { newValue in
                    let rounded = Int(round(newValue))
                    if abs(rounded - lastSentVolume) >= 2 {
                        lastSentVolume = rounded
                        client.sendCommand("volume_set", params: ["level": rounded], haptic: nil)
                    }
                }
                .onChange(of: client.telemetry?.audio?.volume) { serverVol in
                    if let v = serverVol, abs(v - Int(round(crownVolume))) >= 3 {
                        crownVolume = Double(v)
                        lastSentVolume = v
                    }
                }

                // Media Transport
                HStack(spacing: 6) {
                    mediaBtn(icon: "backward.fill") { client.sendCommand("media_prev") }
                    mediaBtn(icon: "playpause.fill", accent: LegionTheme.cyan) {
                        client.sendCommand("media_play_pause")
                    }
                    mediaBtn(icon: "forward.fill") { client.sendCommand("media_next") }
                }

                // Power Actions: Lock, Screen Off & Sleep
                HStack(spacing: 5) {
                    Button {
                        client.sendCommand("system_lock")
                    } label: {
                        VStack(spacing: 2) {
                            Image(systemName: "lock.fill")
                            Text("Блок")
                        }
                        .font(.system(size: 10, weight: .bold))
                        .foregroundColor(LegionTheme.cyan)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
                        .background(RoundedRectangle(cornerRadius: 11).fill(LegionTheme.card))
                    }
                    .buttonStyle(.plain)

                    Button {
                        client.sendCommand("monitor_off")
                    } label: {
                        VStack(spacing: 2) {
                            Image(systemName: "eye.slash.fill")
                            Text("Экран")
                        }
                        .font(.system(size: 10, weight: .bold))
                        .foregroundColor(.white)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
                        .background(RoundedRectangle(cornerRadius: 11).fill(LegionTheme.card))
                    }
                    .buttonStyle(.plain)

                    Button {
                        confirmSleep = true
                    } label: {
                        VStack(spacing: 2) {
                            Image(systemName: "moon.fill")
                            Text("Сон")
                        }
                        .font(.system(size: 10, weight: .bold))
                        .foregroundColor(LegionTheme.red)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
                        .background(RoundedRectangle(cornerRadius: 11).fill(LegionTheme.red.opacity(0.16)))
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 4)
        }
        .alert("Перевести ПК в сон?", isPresented: $confirmSleep) {
            Button("В сон", role: .destructive) {
                client.sendCommand("system_sleep")
            }
            Button("Отмена", role: .cancel) {}
        }
        .onAppear {
            if let v = client.telemetry?.audio?.volume {
                crownVolume = Double(v)
                lastSentVolume = v
            }
        }
    }

    private func modeButton(key: String, title: String, icon: String, color: Color) -> some View {
        let isActive = activeMode == key
        return Button {
            client.sendCommand("set_power_mode", params: ["mode": key])
        } label: {
            VStack(spacing: 3) {
                Image(systemName: icon)
                    .font(.system(size: 13, weight: .bold))
                    .foregroundColor(isActive ? color : LegionTheme.muted)
                Text(title)
                    .font(.system(size: 9, weight: .bold))
                    .foregroundColor(isActive ? color : .white)
                    .lineLimit(1)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 8)
            .background(
                RoundedRectangle(cornerRadius: 11)
                    .fill(isActive ? color.opacity(0.22) : LegionTheme.card)
                    .overlay(
                        RoundedRectangle(cornerRadius: 11)
                            .stroke(isActive ? color : Color.clear, lineWidth: 1.2)
                    )
            )
        }
        .buttonStyle(.plain)
    }

    private func batButton(key: String, title: String, color: Color) -> some View {
        let isActive = batteryMode == key
        return Button {
            client.sendCommand("set_battery_mode", params: ["mode": key])
        } label: {
            Text(title)
                .font(.system(size: 10, weight: .bold))
                .foregroundColor(isActive ? color : .white)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 8)
                .background(
                    RoundedRectangle(cornerRadius: 10)
                        .fill(isActive ? color.opacity(0.22) : LegionTheme.card)
                        .overlay(
                            RoundedRectangle(cornerRadius: 10)
                                .stroke(isActive ? color : Color.clear, lineWidth: 1.1)
                        )
                )
        }
        .buttonStyle(.plain)
    }

    private func quickToggle(
        icon: String,
        label: String,
        active: Bool,
        color: Color,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            HStack(spacing: 4) {
                Image(systemName: icon)
                    .font(.system(size: 11, weight: .bold))
                    .foregroundColor(active ? color : LegionTheme.muted)
                Text(label)
                    .font(.system(size: 10, weight: .bold))
                    .foregroundColor(active ? .white : LegionTheme.muted)
                    .lineLimit(1)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 8)
            .padding(.horizontal, 4)
            .background(
                RoundedRectangle(cornerRadius: 10)
                    .fill(active ? color.opacity(0.18) : LegionTheme.card)
            )
        }
        .buttonStyle(.plain)
    }

    private func volStepBtn(icon: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.system(size: 12, weight: .bold))
                .foregroundColor(.white)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 7)
                .background(RoundedRectangle(cornerRadius: 9).fill(LegionTheme.cardElevated))
        }
        .buttonStyle(.plain)
    }

    private func mediaBtn(icon: String, accent: Color? = nil, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.system(size: 13, weight: .bold))
                .foregroundColor(accent != nil ? .black : .white)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 10)
                .background(
                    RoundedRectangle(cornerRadius: 11)
                        .fill(accent ?? LegionTheme.card)
                )
        }
        .buttonStyle(.plain)
    }
}
