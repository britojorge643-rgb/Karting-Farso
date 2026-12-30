(() => {
  'use strict';

  const STORAGE_BINDINGS = 'apex_gamepad_bindings_v1';
  const CAMERA_MODES = ['chase', 'helmet', 'nose', 'tv'];

  const DEFAULT_BINDINGS = {
    throttle: { kind: 'button', index: 7 },
    brake: { kind: 'button', index: 6 },
    tuck: { kind: 'button', index: 0 },
    hand: { kind: 'button', index: 3 },
    lookBack: { kind: 'button', index: 1 },
    camera: { kind: 'button', index: 2 },
    pause: { kind: 'button', index: 9 },
  };

  const ACTION_META = [
    { key: 'throttle', label: 'Acelerar', hint: 'Gatillo o botón' },
    { key: 'brake', label: 'Frenar / Reversa', hint: 'Gatillo o botón' },
    { key: 'tuck', label: 'Agacharse', hint: 'Mantener' },
    { key: 'hand', label: 'Levantar mano', hint: 'Mantener' },
    { key: 'lookBack', label: 'Mirar atrás', hint: 'Mantener' },
    { key: 'camera', label: 'Cambiar cámara', hint: 'Toque' },
    { key: 'pause', label: 'Pausa', hint: 'Toque' },
  ];

  function cloneDefaults() {
    const out = {};
    for (const [k, v] of Object.entries(DEFAULT_BINDINGS)) {
      out[k] = { ...v };
    }
    return out;
  }

  function loadBindings() {
    const def = cloneDefaults();
    try {
      const raw = localStorage.getItem(STORAGE_BINDINGS);
      if (!raw) return def;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return def;
      for (const k of Object.keys(DEFAULT_BINDINGS)) {
        const item = parsed[k];
        if (item && (item.kind === 'button' || item.kind === 'axis') && Number.isInteger(item.index) && item.index >= 0 && item.index <= 32) {
          def[k] = {
            kind: item.kind,
            index: item.index,
            sign: item.sign === -1 ? -1 : 1,
          };
        }
      }
      return def;
    } catch {
      return def;
    }
  }

  function saveBindings() {
    try {
      localStorage.setItem(STORAGE_BINDINGS, JSON.stringify(bindings));
    } catch {}
  }

  let bindings = loadBindings();
  let activePadIndex = null;
  let activeBrand = 'generic'; // 'ps' | 'xbox' | 'generic'
  let activePadName = '';
  let capturingAction = null;
  let captureArmTime = 0;
  let captureBaselineButtons = [];
  let captureBaselineAxes = [];
  let openWorldMapOpen = false;
  let mapCanvasRaf = 0;
  let lastLapSeen = -1;
  let lastPhaseSeen = '';
  let prevEdge = { camera: false, pause: false, map: false };
  let toastTimer = null;

  function detectBrand(id) {
    const s = String(id || '').toLowerCase();
    if (/playstation|dualshock|dualsense|sony|ps4|ps5|054c/.test(s)) return 'ps';
    if (/xbox|microsoft|xinput|045e/.test(s)) return 'xbox';
    return 'generic';
  }

  function cleanPadName(id, brand) {
    const raw = String(id || '').replace(/\([^)]*\)/g, '').trim();
    if (raw) return raw.slice(0, 42);
    if (brand === 'ps') return 'Mando PlayStation';
    if (brand === 'xbox') return 'Mando Xbox';
    return 'Mando genérico';
  }

  function getButtonLabel(index, brand) {
    if (brand === 'ps') {
      const psMap = {
        0: '✕', 1: '○', 2: '□', 3: '△',
        4: 'L1', 5: 'R1', 6: 'L2', 7: 'R2',
        8: 'Share', 9: 'Options', 10: 'L3', 11: 'R3',
        12: '↑', 13: '↓', 14: '←', 15: '→', 16: 'PS',
      };
      return psMap[index] || `B${index}`;
    }
    if (brand === 'xbox') {
      const xbMap = {
        0: 'A', 1: 'B', 2: 'X', 3: 'Y',
        4: 'LB', 5: 'RB', 6: 'LT', 7: 'RT',
        8: 'View', 9: 'Menu', 10: 'LS', 11: 'RS',
        12: '↑', 13: '↓', 14: '←', 15: '→', 16: 'Xbox',
      };
      return xbMap[index] || `B${index}`;
    }
    const genMap = {
      0: 'B0', 1: 'B1', 2: 'B2', 3: 'B3',
      4: 'L1', 5: 'R1', 6: 'L2', 7: 'R2',
      8: 'Select', 9: 'Start', 10: 'L3', 11: 'R3',
      12: '↑', 13: '↓', 14: '←', 15: '→',
    };
    return genMap[index] || `B${index}`;
  }

  function formatBinding(binding, brand) {
    if (!binding) return '—';
    if (binding.kind === 'axis') {
      return `Eje ${binding.index}${binding.sign === -1 ? '−' : '+'}`;
    }
    return getButtonLabel(binding.index, brand);
  }

  function injectStyles() {
    if (document.getElementById('apex-gamepad-style')) return;
    const style = document.createElement('style');
    style.id = 'apex-gamepad-style';
    style.textContent = `
      #apex-gp-toast {
        position: fixed;
        top: 14px;
        left: 50%;
        transform: translateX(-50%) translateY(-16px);
        z-index: 10050;
        display: flex;
        align-items: center;
        gap: 9px;
        padding: 9px 16px;
        border-radius: 999px;
        background: rgba(11, 14, 20, 0.94);
        border: 1px solid rgba(250, 204, 21, 0.55);
        color: #f8fafc;
        font-family: "Chakra Petch", sans-serif;
        font-size: 13px;
        font-weight: 700;
        letter-spacing: 0.04em;
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55);
        pointer-events: none;
        opacity: 0;
        transition: opacity 0.2s ease, transform 0.22s ease;
        max-width: calc(100vw - 24px);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      #apex-gp-toast.show {
        opacity: 1;
        transform: translateX(-50%) translateY(0);
      }
      #apex-gp-toast.disconnected {
        border-color: rgba(148, 163, 184, 0.5);
        color: #e2e8f0;
      }
      #apex-gp-hints {
        position: fixed;
        bottom: 10px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 18;
        display: none;
        align-items: center;
        flex-wrap: wrap;
        justify-content: center;
        gap: 8px;
        padding: 5px 12px;
        border-radius: 999px;
        background: rgba(9, 13, 21, 0.78);
        border: 1px solid rgba(255, 255, 255, 0.16);
        backdrop-filter: blur(6px);
        color: #e2e8f0;
        font-family: "Plus Jakarta Sans", system-ui, sans-serif;
        font-size: 11px;
        font-weight: 600;
        pointer-events: none;
        max-width: calc(100vw - 20px);
      }
      #apex-gp-hints.visible { display: flex; }
      .apex-gp-pill {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        white-space: nowrap;
      }
      .apex-gp-key {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 20px;
        height: 19px;
        padding: 0 5px;
        border-radius: 6px;
        background: rgba(255, 255, 255, 0.12);
        border: 1px solid rgba(255, 255, 255, 0.25);
        color: #facc15;
        font-family: "JetBrains Mono", monospace;
        font-size: 10px;
        font-weight: 800;
      }
      .apex-gp-key.ps-x { color: #93c5fd; border-color: rgba(147, 197, 253, 0.5); }
      .apex-gp-key.ps-o { color: #fca5a5; border-color: rgba(252, 165, 165, 0.5); }
      .apex-gp-key.ps-s { color: #f9a8d4; border-color: rgba(249, 168, 212, 0.5); }
      .apex-gp-key.ps-t { color: #86efac; border-color: rgba(134, 239, 172, 0.5); }
      .apex-gp-key.xb-a { color: #86efac; border-color: rgba(134, 239, 172, 0.5); }
      .apex-gp-key.xb-b { color: #fca5a5; border-color: rgba(252, 165, 165, 0.5); }
      .apex-gp-key.xb-x { color: #93c5fd; border-color: rgba(147, 197, 253, 0.5); }
      .apex-gp-key.xb-y { color: #fde047; border-color: rgba(253, 224, 71, 0.5); }

      /* Remapping section inside Ajustes */
      .apex-gp-section {
        margin-top: 12px;
        padding-top: 12px;
        border-top: 1px solid rgba(255, 255, 255, 0.1);
      }
      .apex-gp-status {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 11.5px;
        color: #cbd5e1;
        margin-bottom: 8px;
      }
      .apex-gp-dot {
        width: 8px;
        height: 8px;
        border-radius: 999px;
        background: #64748b;
        display: inline-block;
        margin-right: 6px;
      }
      .apex-gp-dot.on {
        background: #4ade80;
        box-shadow: 0 0 8px rgba(74, 222, 128, 0.7);
      }
      .apex-gp-bind-list {
        display: flex;
        flex-direction: column;
        gap: 5px;
      }
      .apex-gp-bind-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 7px 10px;
        border-radius: 10px;
        background: rgba(255, 255, 255, 0.04);
        border: 1px solid rgba(255, 255, 255, 0.09);
      }
      .apex-gp-bind-btn {
        background: #141a26;
        border: 1px solid rgba(250, 204, 21, 0.35);
        color: #facc15;
        border-radius: 8px;
        padding: 5px 10px;
        min-width: 78px;
        font-family: "JetBrains Mono", monospace;
        font-size: 11.5px;
        font-weight: 800;
        cursor: pointer;
        text-align: center;
        transition: all 0.14s ease;
      }
      .apex-gp-bind-btn:hover { border-color: #fef08a; background: #1d2536; }
      .apex-gp-bind-btn.listening {
        background: rgba(250, 204, 21, 0.18);
        border-color: #facc15;
        color: #fef08a;
        animation: apexGpPulse 0.9s infinite alternate;
      }
      @keyframes apexGpPulse {
        from { opacity: 0.75; }
        to { opacity: 1; }
      }

      /* Open-world live map overlay */
      #apex-ow-map-overlay {
        position: fixed;
        inset: 0;
        z-index: 9990;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 18px;
        background: rgba(4, 7, 14, 0.72);
        backdrop-filter: blur(6px);
      }
      #apex-ow-map-overlay.open { display: flex; }
      .apex-ow-map-card {
        width: min(440px, 100%);
        background: #0d121d;
        border: 1px solid rgba(250, 204, 21, 0.4);
        border-radius: 16px;
        padding: 14px;
        color: #f8fafc;
        font-family: "Plus Jakarta Sans", system-ui, sans-serif;
        box-shadow: 0 22px 54px rgba(0, 0, 0, 0.65);
      }
    `;
    document.head.appendChild(style);
  }

  function showToast(msg, isDisconnect = false) {
    injectStyles();
    let el = document.getElementById('apex-gp-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'apex-gp-toast';
      document.body.appendChild(el);
    }
    el.classList.toggle('disconnected', !!isDisconnect);
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
  }

  function keyClassFor(label, brand) {
    if (brand === 'ps') {
      if (label === '✕') return 'ps-x';
      if (label === '○') return 'ps-o';
      if (label === '□') return 'ps-s';
      if (label === '△') return 'ps-t';
    } else if (brand === 'xbox') {
      if (label === 'A') return 'xb-a';
      if (label === 'B') return 'xb-b';
      if (label === 'X') return 'xb-x';
      if (label === 'Y') return 'xb-y';
    }
    return '';
  }

  function updateHintsBar(visible) {
    injectStyles();
    let bar = document.getElementById('apex-gp-hints');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'apex-gp-hints';
      document.body.appendChild(bar);
    }
    if (!visible || activePadIndex === null) {
      bar.classList.remove('visible');
      return;
    }
    const brand = activeBrand;
    const items = [
      { key: formatBinding(bindings.throttle, brand), txt: 'Acelerar' },
      { key: formatBinding(bindings.brake, brand), txt: 'Freno' },
      { key: formatBinding(bindings.tuck, brand), txt: 'Agacharse' },
      { key: formatBinding(bindings.hand, brand), txt: 'Mano' },
      { key: formatBinding(bindings.lookBack, brand), txt: 'Atrás' },
      { key: formatBinding(bindings.camera, brand), txt: 'Cámara' },
      { key: getButtonLabel(4, brand) + '/' + getButtonLabel(5, brand), txt: 'Lados' },
      { key: formatBinding(bindings.pause, brand), txt: 'Pausa' },
    ];
    if (window.__APEX_ENGINE__?.isOpenWorld) {
      items.push({ key: getButtonLabel(8, brand), txt: 'Mapa' });
    }
    bar.innerHTML = items.map((it) => {
      const cls = keyClassFor(it.key, brand);
      return `<span class="apex-gp-pill"><span class="apex-gp-key ${cls}">${escapeHtml(it.key)}</span><span>${escapeHtml(it.txt)}</span></span>`;
    }).join('');
    bar.classList.add('visible');
  }

  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getActiveGamepad() {
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      if (activePadIndex !== null && pads[activePadIndex]) return pads[activePadIndex];
      for (let i = 0; i < pads.length; i++) {
        if (pads[i]) {
          activePadIndex = pads[i].index;
          activeBrand = detectBrand(pads[i].id);
          activePadName = cleanPadName(pads[i].id, activeBrand);
          return pads[i];
        }
      }
    } catch {}
    return null;
  }

  function clearEngineGamepadInputs() {
    const eng = window.__APEX_ENGINE__;
    if (!eng) return;
    if (eng.touchControls) {
      if (eng.touchControls._gpOwned) {
        eng.touchControls.throttleAnalog = 0;
        eng.touchControls.brakeAnalog = 0;
        eng.touchControls.steerAnalog = 0;
        eng.touchControls._gpOwned = false;
      }
    }
    eng.cameraLookBack = false;
    eng.cameraLookSide = 0;
    eng.gamepadTuck = 0;
    eng.gamepadHandUp = 0;
  }

  function rumble(intensity = 0.6, durationMs = 150) {
    try {
      const gp = getActiveGamepad();
      if (!gp) return;
      const act = gp.vibrationActuator || gp.hapticActuators?.[0];
      if (!act) return;
      const mag = Math.max(0.08, Math.min(1, Number(intensity) || 0.5));
      const dur = Math.max(40, Math.min(600, Math.round(Number(durationMs) || 150)));
      if (typeof act.playEffect === 'function') {
        act.playEffect('dual-rumble', {
          startDelay: 0,
          duration: dur,
          weakMagnitude: Math.min(1, mag * 0.75),
          strongMagnitude: mag,
        }).catch?.(() => {});
      } else if (typeof act.pulse === 'function') {
        act.pulse(mag, dur).catch?.(() => {});
      }
    } catch {}
  }

  function readAnalogBinding(gp, binding) {
    if (!gp || !binding) return 0;
    if (binding.kind === 'axis') {
      const raw = Number(gp.axes?.[binding.index] || 0);
      const signed = binding.sign === -1 ? -raw : raw;
      if (signed <= 0.12) return 0;
      return Math.min(1, (signed - 0.12) / 0.88);
    }
    const btn = gp.buttons?.[binding.index];
    if (!btn) return 0;
    const val = Number(btn.value);
    if (Number.isFinite(val) && val > 0.04) {
      return Math.min(1, val);
    }
    // Generic digital fallback: full throttle/brake when pressed
    return btn.pressed ? 1 : 0;
  }

  function readDigitalBinding(gp, binding, threshold = 0.45) {
    return readAnalogBinding(gp, binding) >= threshold;
  }

  function applyDeadzone(raw, dz = 0.10) {
    const n = Number(raw) || 0;
    const abs = Math.abs(n);
    if (abs < dz) return 0;
    const scaled = (abs - dz) / (1 - dz);
    return Math.max(-1, Math.min(1, Math.sign(n) * scaled));
  }

  // Open-World Map Overlay (Select / Share / View)
  function ensureOpenWorldMapOverlay() {
    injectStyles();
    let ov = document.getElementById('apex-ow-map-overlay');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'apex-ow-map-overlay';
    ov.innerHTML = `
      <div class="apex-ow-map-card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
          <div>
            <div style="font-family:'Chakra Petch',sans-serif;font-size:18px;font-weight:700;color:#facc15;letter-spacing:0.04em">MAPA MUNDO ABIERTO</div>
            <div id="apex-ow-zone-label" style="font-size:11.5px;color:#cbd5e1"></div>
          </div>
          <button type="button" id="apex-ow-map-close" class="apex-sfx-btn" data-sfx-role="back">Cerrar</button>
        </div>
        <canvas id="apex-ow-map-canvas" width="380" height="280" style="width:100%;height:auto;border-radius:10px;background:#070a12;border:1px solid rgba(255,255,255,0.12)"></canvas>
      </div>
    `;
    document.body.appendChild(ov);
    ov.addEventListener('click', (e) => {
      if (e.target === ov) toggleOpenWorldMap(false);
    });
    ov.querySelector('#apex-ow-map-close').addEventListener('click', () => toggleOpenWorldMap(false));
    return ov;
  }

  function drawOpenWorldMap() {
    if (!openWorldMapOpen) return;
    const eng = window.__APEX_ENGINE__;
    const canvas = document.getElementById('apex-ow-map-canvas');
    const lbl = document.getElementById('apex-ow-zone-label');
    if (lbl) lbl.textContent = eng?.openWorldZone || 'Exploración libre';
    if (canvas) {
      const ctx = canvas.getContext('2d');
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Background grid
      ctx.strokeStyle = 'rgba(148,163,184,0.12)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= w; x += 38) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      }
      for (let y = 0; y <= h; y += 35) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }

      const half = 260;
      const toX = (wx) => w * 0.5 + (wx / half) * (w * 0.44);
      const toY = (wz) => h * 0.5 + (wz / half) * (h * 0.44);

      // Draw spawns / districts if present
      const sp = eng?.openWorldBuild?.spawnPoints || [];
      sp.forEach((p, idx) => {
        const px = toX(p.x || 0);
        const py = toY(p.z || 0);
        ctx.fillStyle = idx === 0 ? 'rgba(250,204,21,0.35)' : 'rgba(56,189,248,0.28)';
        ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fill();
      });

      // Draw player karts
      const karts = eng?.karts || [];
      for (const k of karts) {
        const st = k?.state;
        if (!st?.pos) continue;
        const px = toX(st.pos.x);
        const py = toY(st.pos.z);
        if (st.isPlayer) {
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(st.heading || 0);
          ctx.fillStyle = '#facc15';
          ctx.beginPath();
          ctx.moveTo(0, -10);
          ctx.lineTo(7, 8);
          ctx.lineTo(-7, 8);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        } else {
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath(); ctx.arc(px, py, 4, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    mapCanvasRaf = requestAnimationFrame(drawOpenWorldMap);
  }

  function toggleOpenWorldMap(forceState) {
    const ov = ensureOpenWorldMapOverlay();
    const next = typeof forceState === 'boolean' ? forceState : !openWorldMapOpen;
    openWorldMapOpen = next;
    ov.classList.toggle('open', next);
    cancelAnimationFrame(mapCanvasRaf);
    if (next) drawOpenWorldMap();
  }

  // Remapping UI inside Ajustes modal
  function startCapture(actionKey) {
    const gp = getActiveGamepad();
    capturingAction = actionKey;
    captureArmTime = performance.now() + 180;
    captureBaselineButtons = gp ? gp.buttons.map((b) => readAnalogBinding({ buttons: [b] }, { kind: 'button', index: 0 })) : [];
    captureBaselineAxes = gp ? gp.axes.map((v) => Number(v || 0)) : [];
    window.__APEX_UI_SFX__?.playTick?.();
    renderRemapSection();
  }

  function cancelCapture(playSound = false) {
    if (!capturingAction) return;
    capturingAction = null;
    if (playSound) window.__APEX_UI_SFX__?.playBack?.();
    renderRemapSection();
  }

  function resetBindings() {
    bindings = cloneDefaults();
    saveBindings();
    capturingAction = null;
    window.__APEX_UI_SFX__?.playTick?.();
    renderRemapSection();
    updateHintsBar(isDrivingNow());
  }

  function renderRemapSection() {
    const host = document.getElementById('apex-gp-settings-host');
    if (!host) return;
    const gp = getActiveGamepad();
    const brand = gp ? activeBrand : 'generic';
    const statusHtml = gp
      ? `<span><span class="apex-gp-dot on"></span><strong>${escapeHtml(activePadName)}</strong> (${brand === 'ps' ? 'PlayStation' : brand === 'xbox' ? 'Xbox' : 'Genérico'})</span>`
      : `<span><span class="apex-gp-dot"></span>Sin mando conectado (USB o Bluetooth)</span>`;

    const rowsHtml = ACTION_META.map((a) => {
      const listening = capturingAction === a.key;
      const btnText = listening ? 'Aprieta un botón...' : formatBinding(bindings[a.key], brand);
      return `
        <div class="apex-gp-bind-row">
          <div>
            <div style="font-size:12.5px;font-weight:700;color:#fff">${escapeHtml(a.label)}</div>
            <div style="font-size:10px;color:#94a3b8">${escapeHtml(a.hint)}</div>
          </div>
          <button type="button" class="apex-gp-bind-btn${listening ? ' listening' : ''}" data-gp-bind="${escapeHtml(a.key)}" data-sfx-role="silent">${escapeHtml(btnText)}</button>
        </div>
      `;
    }).join('');

    host.innerHTML = `
      <div class="apex-gp-section">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">
          <div style="font-family:'Chakra Petch',sans-serif;font-size:15px;font-weight:700;color:#facc15;letter-spacing:0.04em">MANDO</div>
          <button type="button" class="apex-sfx-btn" id="apex-gp-reset-btn" style="padding:5px 9px;font-size:10.5px">Controles por defecto</button>
        </div>
        <div class="apex-gp-status">${statusHtml}</div>
        ${capturingAction ? `<div style="font-size:11px;color:#fde047;margin-bottom:7px;font-weight:600">Aprieta un botón del mando para asignar (Esc para cancelar).</div>` : ''}
        <div class="apex-gp-bind-list">${rowsHtml}</div>
      </div>
    `;

    host.querySelector('#apex-gp-reset-btn')?.addEventListener('click', resetBindings);
    host.querySelectorAll('[data-gp-bind]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-gp-bind');
        if (!key) return;
        if (capturingAction === key) cancelCapture(true);
        else startCapture(key);
      });
    });
  }

  function observeSettingsModal() {
    let wasOpen = false;
    let rafPending = false;
    const check = () => {
      rafPending = false;
      const bd = document.getElementById('apex-ui-settings-backdrop');
      if (!bd) {
        wasOpen = false;
        return;
      }
      const isOpen = bd.classList.contains('open');
      const modal = bd.querySelector('.apex-sfx-modal');
      if (!modal) {
        wasOpen = isOpen;
        return;
      }
      let host = modal.querySelector('#apex-gp-settings-host');
      if (!host) {
        host = document.createElement('div');
        host.id = 'apex-gp-settings-host';
        modal.appendChild(host);
        renderRemapSection();
      } else if (isOpen && !wasOpen && !capturingAction) {
        renderRemapSection();
      }
      if (!isOpen && capturingAction) {
        capturingAction = null;
      }
      wasOpen = isOpen;
    };
    const scheduleCheck = (mutations) => {
      if (mutations && mutations.length) {
        let relevant = false;
        for (let i = 0; i < mutations.length; i++) {
          const t = mutations[i].target;
          if (t && t.closest && t.closest('#apex-gp-settings-host')) continue;
          if (t && (t.id === 'apex-ui-settings-backdrop' || (t.closest && t.closest('#apex-ui-settings-backdrop')) || !document.getElementById('apex-ui-settings-backdrop'))) {
            relevant = true;
            break;
          }
        }
        if (!relevant) return;
      }
      if (!rafPending) {
        rafPending = true;
        requestAnimationFrame(check);
      }
    };
    const obs = new MutationObserver(scheduleCheck);
    obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    check();
  }

  function isDrivingNow() {
    const eng = window.__APEX_ENGINE__;
    if (!eng) return false;
    const settingsOpen = !!document.getElementById('apex-ui-settings-backdrop')?.classList.contains('open');
    const modalOpen = !!document.getElementById('apex-modal-backdrop')?.classList.contains('open');
    const welcome = document.getElementById('pantalla-usuario');
    const welcomeOpen = !!(welcome && welcome.style.display !== 'none' && welcome.offsetParent !== null);
    return !settingsOpen && !modalOpen && !welcomeOpen && (eng.phase === 'racing' || eng.phase === 'countdown');
  }

  function pollCapture(gp) {
    if (!capturingAction || !gp) return;
    if (performance.now() < captureArmTime) return;

    // Check newly pressed buttons first
    for (let i = 0; i < gp.buttons.length; i++) {
      const b = gp.buttons[i];
      if (!b) continue;
      const prev = Number(captureBaselineButtons[i] || 0);
      const cur = Math.max(Number(b.value) || 0, b.pressed ? 1 : 0);
      if (cur > 0.65 && prev < 0.45) {
        bindings[capturingAction] = { kind: 'button', index: i };
        saveBindings();
        capturingAction = null;
        window.__APEX_UI_SFX__?.playConfirm?.();
        renderRemapSection();
        updateHintsBar(isDrivingNow());
        return;
      }
    }

    // Fallback for generic controllers that expose triggers or buttons as axes
    for (let i = 0; i < gp.axes.length; i++) {
      const prev = Number(captureBaselineAxes[i] || 0);
      const cur = Number(gp.axes[i] || 0);
      if (Math.abs(cur - prev) > 0.72 && Math.abs(cur) > 0.75) {
        bindings[capturingAction] = { kind: 'axis', index: i, sign: cur < 0 ? -1 : 1 };
        saveBindings();
        capturingAction = null;
        window.__APEX_UI_SFX__?.playConfirm?.();
        renderRemapSection();
        updateHintsBar(isDrivingNow());
        return;
      }
    }
  }

  function loop() {
    const gp = getActiveGamepad();
    const eng = window.__APEX_ENGINE__;

    // Handle active remapping capture first
    if (capturingAction) {
      clearEngineGamepadInputs();
      if (gp) pollCapture(gp);
      requestAnimationFrame(loop);
      return;
    }

    if (!gp || !eng) {
      clearEngineGamepadInputs();
      updateHintsBar(false);
      requestAnimationFrame(loop);
      return;
    }

    // Track lap / finish line vibration
    const player = eng.karts?.find((k) => k?.state?.isPlayer)?.state;
    const curPhase = eng.phase || '';
    if (player) {
      const curLap = Number(player.lap || 1);
      if (curPhase === 'racing' && lastPhaseSeen === 'racing' && curLap > lastLapSeen && lastLapSeen > 0) {
        // Crossing start/finish line!
        rumble(0.55, 160);
      }
      if (curPhase === 'finished' && lastPhaseSeen === 'racing') {
        // Finish line checkered flag double rumble!
        rumble(0.9, 240);
        setTimeout(() => rumble(0.65, 180), 280);
      }
      lastLapSeen = curLap;
    }
    lastPhaseSeen = curPhase;

    const settingsOpen = !!document.getElementById('apex-ui-settings-backdrop')?.classList.contains('open');
    const modalOpen = !!document.getElementById('apex-modal-backdrop')?.classList.contains('open');
    const welcome = document.getElementById('pantalla-usuario');
    const welcomeOpen = !!(welcome && welcome.style.display !== 'none' && welcome.offsetParent !== null);

    // Pause toggle allowed during racing, countdown, or paused (not inside modal/welcome)
    const pausePressed = readDigitalBinding(gp, bindings.pause, 0.5);
    if (!settingsOpen && !modalOpen && !welcomeOpen && (curPhase === 'racing' || curPhase === 'countdown' || curPhase === 'paused')) {
      if (pausePressed && !prevEdge.pause) {
        eng.togglePause?.();
        if (eng.phase === 'paused') window.__APEX_UI_SFX__?.playBack?.();
        else window.__APEX_UI_SFX__?.playConfirm?.();
      }
    }
    prevEdge.pause = pausePressed;

    const driving = isDrivingNow();
    updateHintsBar(driving);

    if (!driving) {
      clearEngineGamepadInputs();
      prevEdge.camera = false;
      prevEdge.map = false;
      requestAnimationFrame(loop);
      return;
    }

    // Analog throttle & brake (digital fallback built in)
    const thr = readAnalogBinding(gp, bindings.throttle);
    const brk = readAnalogBinding(gp, bindings.brake);
    const steer = applyDeadzone(gp.axes?.[0] || 0, 0.10);

    if (eng.touchControls) {
      eng.touchControls.throttleAnalog = thr;
      eng.touchControls.brakeAnalog = brk;
      eng.touchControls.steerAnalog = steer;
      eng.touchControls._gpOwned = true;
    }

    // Hold actions
    eng.gamepadTuck = readDigitalBinding(gp, bindings.tuck, 0.45) ? 1 : 0;
    eng.gamepadHandUp = readDigitalBinding(gp, bindings.hand, 0.45) ? 1 : 0;
    eng.cameraLookBack = readDigitalBinding(gp, bindings.lookBack, 0.45);

    // L1/R1 or LB/RB side look
    const lookL = readDigitalBinding(gp, { kind: 'button', index: 4 }, 0.45);
    const lookR = readDigitalBinding(gp, { kind: 'button', index: 5 }, 0.45);
    eng.cameraLookSide = (lookR ? 1 : 0) - (lookL ? 1 : 0);

    // Camera cycle (edge-triggered)
    const camPressed = readDigitalBinding(gp, bindings.camera, 0.5);
    if (camPressed && !prevEdge.camera) {
      const curIdx = CAMERA_MODES.indexOf(eng.cameraMode || 'chase');
      const nextMode = CAMERA_MODES[(curIdx + 1) % CAMERA_MODES.length];
      eng.setCameraMode?.(nextMode);
      window.__APEX_UI_SFX__?.playTick?.();
    }
    prevEdge.camera = camPressed;

    // Select / Share / View → Open World map
    const mapPressed = readDigitalBinding(gp, { kind: 'button', index: 8 }, 0.5);
    if (mapPressed && !prevEdge.map) {
      if (eng.isOpenWorld) {
        toggleOpenWorldMap();
        window.__APEX_UI_SFX__?.playTick?.();
      } else {
        window.__APEX_UI_SFX__?.playError?.();
      }
    }
    prevEdge.map = mapPressed;

    requestAnimationFrame(loop);
  }

  function init() {
    injectStyles();
    observeSettingsModal();

    window.addEventListener('gamepadconnected', (e) => {
      const gp = e.gamepad;
      if (!gp) return;
      activePadIndex = gp.index;
      activeBrand = detectBrand(gp.id);
      activePadName = cleanPadName(gp.id, activeBrand);
      showToast(`Mando conectado · ${activePadName}`);
      window.__APEX_UI_SFX__?.playConnect?.();
      renderRemapSection();
      updateHintsBar(isDrivingNow());
    });

    window.addEventListener('gamepaddisconnected', (e) => {
      const idx = e?.gamepad?.index;
      if (idx === activePadIndex || activePadIndex === null) {
        activePadIndex = null;
        activePadName = '';
        activeBrand = 'generic';
        capturingAction = null;
        clearEngineGamepadInputs();
        updateHintsBar(false);
        showToast('Mando desconectado · Control táctil activo', true);
        renderRemapSection();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && capturingAction) {
        e.preventDefault();
        e.stopPropagation();
        cancelCapture(true);
      } else if (e.key === 'Escape' && openWorldMapOpen) {
        e.preventDefault();
        toggleOpenWorldMap(false);
      }
    }, true);

    requestAnimationFrame(loop);
  }

  window.__APEX_GAMEPAD__ = {
    getStatus: () => ({
      connected: activePadIndex !== null,
      brand: activeBrand,
      name: activePadName,
      bindings: { ...bindings },
    }),
    isCapturing: () => !!capturingAction,
    rumble,
    resetBindings,
    toggleOpenWorldMap,
    renderRemapSection,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
