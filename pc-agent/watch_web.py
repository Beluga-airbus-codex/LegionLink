"""Zero-install compact OLED Apple Watch Web UI served at GET /watch."""

WATCH_HTML = r"""<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-status-bar-style" content="black" />
<title>LegionLink Watch</title>
<style>
  :root {
    --bg: #000000;
    --card: #141416;
    --elev: #1C1C1F;
    --border: #26262A;
    --cyan: #4C9AFF;
    --blue: #E4E4E7;
    --red: #E5484D;
    --green: #30A46C;
    --amber: #E5A00D;
    --text: #F4F4F5;
    --muted: #A1A1AA;
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body {
    margin: 0; padding: 0; background: var(--bg); color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "SF Compact", "Segoe UI", sans-serif;
    font-size: 13px; overflow-x: hidden; font-variant-numeric: tabular-nums;
  }
  .wrap { max-width: 260px; margin: 0 auto; padding: 6px 6px 20px; }
  .top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; gap: 4px; }
  .brand { font-weight: 600; font-size: 12px; letter-spacing: -0.2px; }
  .pill { font-size: 9px; font-weight: 600; padding: 2px 6px; border-radius: 5px; background: var(--card); border: 1px solid var(--border); color: var(--muted); }
  .pill.ok { color: var(--green); }
  .pill.err { color: var(--red); }

  .tabs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; margin-bottom: 7px; }
  .tab { background: var(--card); border: 1px solid var(--border); color: var(--muted); border-radius: 7px; padding: 6px 2px; font-size: 10px; font-weight: 500; text-align: center; cursor: pointer; }
  .tab.active { background: var(--text); border-color: var(--text); color: #000; font-weight: 600; }

  .view { display: none; }
  .view.active { display: block; }

  .row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; margin-bottom: 6px; }
  .row3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; margin-bottom: 6px; }
  .card { background: var(--card); border: 1px solid var(--border); border-radius: 8px; padding: 8px; margin-bottom: 6px; }
  .gcard { background: var(--card); border: 1px solid var(--border); border-radius: 8px; padding: 7px 4px; text-align: center; }
  .gtitle { font-size: 9px; font-weight: 600; letter-spacing: 0.5px; color: var(--muted); }
  .gval { font-size: 19px; font-weight: 700; margin: 2px 0; }
  .gsub { font-size: 9px; color: var(--muted); font-weight: 500; }

  .bar-bg { height: 4px; background: #26262A; border-radius: 2px; overflow: hidden; margin-top: 5px; }
  .bar-fill { height: 100%; background: var(--text); border-radius: 2px; transition: width 0.25s; }
  .kv { display: flex; justify-content: space-between; font-size: 10px; font-weight: 500; }
  .muted { color: var(--muted); }

  .btn {
    width: 100%; background: var(--card); border: 1px solid var(--border); color: var(--text);
    border-radius: 8px; padding: 8px 4px; font-size: 11px; font-weight: 500; text-align: center;
    cursor: pointer; user-select: none;
  }
  .btn:active { opacity: 0.72; transform: scale(0.98); }
  .btn.q.on { background: rgba(76,154,255,0.14); border-color: var(--cyan); color: var(--cyan); }
  .btn.b.on { background: rgba(228,228,231,0.14); border-color: var(--blue); color: var(--blue); }
  .btn.p.on { background: rgba(229,72,77,0.16); border-color: var(--red); color: var(--red); }
  .btn.g.on { background: rgba(48,164,108,0.14); border-color: var(--green); color: var(--green); }
  .btn.cyan { background: var(--text); color: #000; border-color: var(--text); font-weight: 600; }
  .btn.red { background: rgba(229,72,77,0.12); color: var(--red); border-color: rgba(229,72,77,0.35); }

  .mgrid { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; }
  .mtile {
    background: var(--card); border: 1px solid var(--border); border-radius: 8px;
    padding: 8px 4px; text-align: center; cursor: pointer; overflow: hidden;
  }
  .mtile:active { opacity: 0.75; transform: scale(0.97); }
  .mtile img { width: 26px; height: 26px; border-radius: 6px; object-fit: cover; display: block; margin: 0 auto 4px; }
  .mname { font-size: 10px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  .pin-box { display: flex; gap: 5px; margin-top: 6px; }
  input {
    width: 100%; background: #0C0C0E; border: 1px solid var(--border); border-radius: 7px;
    color: var(--text); font-weight: 600; font-size: 14px; padding: 7px 8px; text-align: center; letter-spacing: 2px;
  }
  #toast {
    position: fixed; left: 8px; right: 8px; bottom: 8px; background: var(--elev);
    border: 1px solid #323238; color: var(--text); font-size: 10px; font-weight: 500;
    padding: 6px 8px; border-radius: 7px; text-align: center; display: none; z-index: 99;
  }
</style>
</head>
<body>
<div class="wrap">
  <div class="top">
    <div class="brand">LegionLink</div>
    <div id="status" class="pill">...</div>
  </div>

  <div id="authCard" class="card" style="display:none;">
    <div style="font-size:10px;color:var(--muted);font-weight:700;">Введите 6-значный PIN ПК</div>
    <div class="pin-box">
      <input id="pinInput" type="tel" maxlength="6" placeholder="704086" />
    </div>
    <button class="btn cyan" style="margin-top:6px;" onclick="savePin()">Подключить</button>
  </div>

  <div class="tabs">
    <div class="tab active" onclick="showTab(0,this)">Датчики</div>
    <div class="tab" onclick="showTab(1,this)">Пульт</div>
    <div class="tab" onclick="showTab(2,this)">Макро</div>
  </div>

  <!-- TAB 0: DASHBOARD -->
  <div id="v0" class="view active">
    <div class="row2">
      <div class="gcard">
        <div class="gtitle">CPU</div>
        <div id="cpuMain" class="gval">--</div>
        <div id="cpuSub" class="gsub">--%</div>
      </div>
      <div class="gcard">
        <div class="gtitle">GPU</div>
        <div id="gpuMain" class="gval">--</div>
        <div id="gpuSub" class="gsub">--%</div>
      </div>
    </div>

    <div class="card">
      <div class="kv"><span class="muted">ОЗУ</span><span id="ramTxt">--</span></div>
      <div class="bar-bg"><div id="ramBar" class="bar-fill" style="width:0%"></div></div>
    </div>

    <div class="row2">
      <div class="card" style="margin:0;text-align:center;">
        <div class="muted" style="font-size:9px;font-weight:500;">АКБ</div>
        <div id="batTxt" style="font-size:14px;font-weight:700;color:var(--text);">--%</div>
      </div>
      <div class="card" style="margin:0;text-align:center;">
        <div class="muted" style="font-size:9px;font-weight:500;">ЭКРАН</div>
        <div id="hzTxt" style="font-size:14px;font-weight:700;color:var(--text);">-- Гц</div>
      </div>
    </div>
  </div>

  <!-- TAB 1: CONTROLS -->
  <div id="v1" class="view">
    <div class="row3">
      <button id="mQuiet" class="btn q" onclick="cmd('set_power_mode',{mode:'quiet'})">Тихий</button>
      <button id="mBal" class="btn b" onclick="cmd('set_power_mode',{mode:'balanced'})">Баланс</button>
      <button id="mPerf" class="btn p" onclick="cmd('set_power_mode',{mode:'performance'})">Турбо</button>
    </div>

    <button id="btnCons" class="btn g" style="margin-bottom:6px;" onclick="toggleCons()">АКБ 80%: --</button>

    <div class="card">
      <div class="kv" style="margin-bottom:5px;"><span class="muted">Звук</span><span id="volTxt" style="color:var(--text);">--%</span></div>
      <div class="row3" style="margin:0;">
        <button class="btn" onclick="cmd('volume_down',{step:5})">-5%</button>
        <button class="btn" onclick="cmd('volume_mute')">Мут</button>
        <button class="btn" onclick="cmd('volume_up',{step:5})">+5%</button>
      </div>
    </div>

    <div class="row3">
      <button class="btn" onclick="cmd('media_prev')">⏮</button>
      <button class="btn cyan" onclick="cmd('media_play_pause')">⏯</button>
      <button class="btn" onclick="cmd('media_next')">⏭</button>
    </div>

    <div class="row2" style="margin:0;">
      <button class="btn" onclick="cmd('system_lock')">Блок</button>
      <button class="btn red" onclick="if(confirm('Перевести ПК в сон?')) cmd('system_sleep')">Сон</button>
    </div>
  </div>

  <!-- TAB 2: MACROS -->
  <div id="v2" class="view">
    <div id="macroGrid" class="mgrid"></div>
  </div>
</div>

<div id="toast"></div>

<script>
let ws = null;
let token = new URLSearchParams(location.search).get('token') || localStorage.getItem('ll_watch_pin') || '';
let consState = false;
let toastTimer = null;

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.style.display = 'none', 2000);
}

function showTab(idx, btn) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('v' + idx).classList.add('active');
}

function setStatus(txt, cls) {
  const el = document.getElementById('status');
  el.textContent = txt;
  el.className = 'pill ' + (cls || '');
}

function savePin() {
  const v = document.getElementById('pinInput').value.trim();
  if (v.length < 6) { showToast('Нужно 6 цифр'); return; }
  token = v;
  localStorage.setItem('ll_watch_pin', v);
  document.getElementById('authCard').style.display = 'none';
  connect();
}

function connect() {
  if (!token) {
    document.getElementById('authCard').style.display = 'block';
    setStatus('PIN', 'err');
    return;
  }
  localStorage.setItem('ll_watch_pin', token);
  const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
  const url = proto + location.host + '/ws';
  setStatus('...', '');
  try { ws && ws.close(); } catch(e) {}
  ws = new WebSocket(url);
  ws.onopen = () => {
    ws.send(JSON.stringify({ type: 'auth', token }));
    setStatus('ONLINE', 'ok');
  };
  ws.onmessage = (ev) => {
    try {
      const m = JSON.parse(ev.data);
      if (m.type === 'hello' && Array.isArray(m.macros)) renderMacros(m.macros);
      if (m.type === 'macros_updated' && Array.isArray(m.macros)) renderMacros(m.macros);
      if (m.type === 'telemetry' && m.data) renderTelemetry(m.data);
      if (m.type === 'ack' && m.message) showToast(m.message);
      if (m.type === 'error' && m.code === 'AUTH_FAILED') {
        setStatus('PIN ERR', 'err');
        document.getElementById('authCard').style.display = 'block';
      }
    } catch(e) {}
  };
  ws.onclose = (ev) => {
    if (ev.code === 4001) {
      setStatus('PIN ERR', 'err');
      document.getElementById('authCard').style.display = 'block';
      return;
    }
    setStatus('OFF', 'err');
    setTimeout(connect, 2500);
  };
}

function cmd(action, params) {
  if (!ws || ws.readyState !== 1) { showToast('Нет связи'); return; }
  ws.send(JSON.stringify({ type: 'command', id: String(Date.now()), token, action, params: params || {} }));
}

function toggleCons() {
  cmd('set_conservation_mode', { enabled: !consState });
}

function renderTelemetry(d) {
  const cpu = d.cpu || {}, gpu = d.gpu || {}, ram = d.ram || {}, bat = d.battery || {}, disp = d.display || {}, pwr = d.power || {}, aud = d.audio || {};
  document.getElementById('cpuMain').textContent = cpu.temperature_c != null ? Math.round(cpu.temperature_c) + '°' : Math.round(cpu.usage_percent || 0) + '%';
  document.getElementById('cpuSub').textContent = 'LOAD ' + Math.round(cpu.usage_percent || 0) + '%';
  document.getElementById('gpuMain').textContent = gpu.temperature_c != null ? Math.round(gpu.temperature_c) + '°' : (gpu.available ? Math.round(gpu.usage_percent || 0) + '%' : 'SLEEP');
  document.getElementById('gpuSub').textContent = gpu.available ? ('LOAD ' + Math.round(gpu.usage_percent || 0) + '%') : 'HYBRID';
  document.getElementById('ramTxt').textContent = (ram.used_gb || 0).toFixed(1) + '/' + (ram.total_gb || 0).toFixed(0) + ' ГБ';
  document.getElementById('ramBar').style.width = Math.min(100, Math.round(ram.percent || 0)) + '%';
  document.getElementById('batTxt').textContent = (bat.percent ?? '--') + '%';
  document.getElementById('hzTxt').textContent = disp.refresh_rate_hz ? (disp.refresh_rate_hz + ' Гц') : '--';
  document.getElementById('volTxt').textContent = aud.muted ? 'MUTE' : ((aud.volume ?? '--') + '%');

  const mode = (pwr.power_mode || 'balanced').toLowerCase();
  document.getElementById('mQuiet').classList.toggle('on', mode === 'quiet');
  document.getElementById('mBal').classList.toggle('on', mode === 'balanced');
  document.getElementById('mPerf').classList.toggle('on', mode === 'performance');

  consState = !!pwr.conservation_mode;
  const bc = document.getElementById('btnCons');
  bc.textContent = 'АКБ 80%: ' + (consState ? 'ВКЛ' : 'ВЫКЛ');
  bc.classList.toggle('on', consState);
}

function safeHex(c) {
  return /^#[0-9a-fA-F]{6}$/.test(c || '') ? c : '#00D4FF';
}

function renderMacros(list) {
  const grid = document.getElementById('macroGrid');
  grid.innerHTML = '';
  list.forEach(m => {
    const col = safeHex(m.color);
    const el = document.createElement('div');
    el.className = 'mtile';
    el.style.borderColor = col + '66';
    el.onclick = () => cmd('run_macro', { id: m.id });
    if (typeof m.image === 'string' && m.image.startsWith('data:image/')) {
      const img = document.createElement('img');
      img.src = m.image;
      el.appendChild(img);
    } else {
      const dot = document.createElement('div');
      dot.style.cssText = 'width:22px;height:22px;border-radius:7px;margin:0 auto 4px;background:' + col + '33;border:1px solid ' + col + ';line-height:20px;font-size:11px;color:' + col;
      dot.textContent = '⚡';
      el.appendChild(dot);
    }
    const nm = document.createElement('div');
    nm.className = 'mname';
    nm.textContent = m.label || m.id;
    el.appendChild(nm);
    grid.appendChild(el);
  });
}

connect();
</script>
</body>
</html>
"""
