(() => {
  'use strict';

  const STORAGE_BINDINGS = 'apex_gamepad_bindings_v1';
  const STORAGE_TOUCH_VIS = 'apex_touch_controls_mode_v3';
  const CAMERA_MODES = ['chase', 'helmet', 'nose', 'tv'];
  const TOUCH_VIS_OPTIONS = [
    { value: 'auto', label: 'Automático' },
    { value: 'show', label: 'Siempre visibles' },
    { value: 'hide', label: 'Siempre ocultos' },
  ];

  const DEFAULT_BINDINGS = {
    throttle: { kind: 'button', index: 7 },
    brake: { kind: 'button', index: 6 },
    tuck: { kind: 'button', index: 0 },
    hand: { kind: 'button', index: 3 },
    horn: { kind: 'button', index: 10 },
    lookBack: { kind: 'button', index: 1 },
    camera: { kind: 'button', index: 2 },
    pause: { kind: 'button', index: 9 },
  };

  const ACTION_META = [
    { key: 'throttle', label: 'Acelerar', hint: 'Gatillo o botón' },
    { key: 'brake', label: 'Frenar / Reversa', hint: 'Gatillo o botón' },
    { key: 'tuck', label: 'Agacharse', hint: 'Mantener' },
    { key: 'hand', label: 'Levantar mano', hint: 'Mantener' },
    { key: 'horn', label: 'Bocina', hint: 'Mantener (L3)' },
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

  function loadTouchControlsMode() {
    try {
      const v = localStorage.getItem(STORAGE_TOUCH_VIS);
      if (v === 'auto' || v === 'show' || v === 'hide') return v;
    } catch {}
    return 'auto';
  }

  function saveTouchControlsMode(mode) {
    try {
      localStorage.setItem(STORAGE_TOUCH_VIS, mode);
    } catch {}
  }

  let bindings = loadBindings();
  let touchControlsMode = loadTouchControlsMode(); // 'auto' | 'show' | 'hide'
  let inputMode = 'touch'; // 'touch' | 'gamepad' (last input used wins)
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
  let prevEdge = { camera: false, pause: false, map: false, horn: false };
  let toastTimer = null;
  let lastHintsKey = '';
  let lastClassState = { hidden: null, gpActive: null, gpMenu: null };

  // Web Audio dual-tone kart horn synthesizer (L3)
  let hornCtx = null;
  let hornNodes = null;
  let hornActive = false;
  let hornStopTimer = null;
  let hornOneShotTimer = null;

  function ensureHornContext() {
    try {
      if (!hornCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        hornCtx = new AC();
      }
      if (hornCtx.state === 'suspended') {
        hornCtx.resume?.().catch?.(() => {});
      }
      return hornCtx;
    } catch {
      return null;
    }
  }

  function startHorn() {
    if (hornActive) return;
    const ctx = ensureHornContext();
    if (!ctx) return;
    try {
      clearTimeout(hornStopTimer);
      if (hornNodes) {
        try {
          hornNodes.osc1.stop();
          hornNodes.osc2.stop();
        } catch {}
        hornNodes = null;
      }
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1950, now);
      filter.Q.setValueAtTime(1.4, now);

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      // Classic bright dual-tone racing kart / scooter horn interval (~major third)
      osc1.frequency.setValueAtTime(415, now);
      osc2.frequency.setValueAtTime(523.25, now);
      osc1.detune.setValueAtTime(-4, now);
      osc2.detune.setValueAtTime(5, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.16, now + 0.018);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc1.start(now);
      osc2.start(now);

      hornNodes = { osc1, osc2, filter, gain };
      hornActive = true;
    } catch {
      hornActive = false;
      hornNodes = null;
    }
  }

  function stopHorn() {
    clearTimeout(hornOneShotTimer);
    if (!hornActive && !hornNodes) return;
    hornActive = false;
    const nodes = hornNodes;
    const ctx = hornCtx;
    if (!nodes || !ctx) {
      hornNodes = null;
      return;
    }
    try {
      const now = ctx.currentTime;
      nodes.gain.gain.cancelScheduledValues(now);
      nodes.gain.gain.setValueAtTime(Math.max(0.0001, nodes.gain.gain.value || 0.08), now);
      nodes.gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
      clearTimeout(hornStopTimer);
      hornStopTimer = setTimeout(() => {
        try {
          nodes.osc1.stop();
          nodes.osc2.stop();
          nodes.osc1.disconnect();
          nodes.osc2.disconnect();
          nodes.filter.disconnect();
          nodes.gain.disconnect();
        } catch {}
        if (hornNodes === nodes) hornNodes = null;
      }, 75);
    } catch {
      hornNodes = null;
    }
  }

  function playHorn(durationMs = 260) {
    startHorn();
    clearTimeout(hornOneShotTimer);
    hornOneShotTimer = setTimeout(() => stopHorn(), Math.max(80, Math.min(2000, Number(durationMs) || 260)));
  }

  function shouldHideTouchControls() {
    if (touchControlsMode === 'hide') return true;
    if (touchControlsMode === 'show') return false;
    // In Automático mode: remove all on-screen controls & driving hints strictly while a Bluetooth/wired gamepad is connected
    return activePadIndex !== null;
  }

  function releaseTouchPressedStates() {
    const eng = window.__APEX_ENGINE__;
    if (eng?.touchControls && !eng.touchControls._gpOwned) {
      eng.touchControls.left = false;
      eng.touchControls.right = false;
      eng.touchControls.throttle = false;
      eng.touchControls.brake = false;
      eng.touchControls.steerAnalog = 0;
    }
    document.querySelectorAll('#apex-drive-hud .pressed').forEach((el) => el.classList.remove('pressed'));
  }

  function syncInputModeClasses() {
    if (!document.body) return;
    const gpActive = activePadIndex !== null;
    const hidden = shouldHideTouchControls();
    const gpMenu = gpActive && !isDrivingNow();

    if (lastClassState.hidden !== hidden) {
      document.body.classList.toggle('apex-touch-hidden', hidden);
      document.body.classList.toggle('apex-touch-visible', !hidden);
      if (hidden) releaseTouchPressedStates();
      lastClassState.hidden = hidden;
    }
    if (lastClassState.gpActive !== gpActive) {
      document.body.classList.toggle('apex-gp-active', gpActive);
      lastClassState.gpActive = gpActive;
    }
    if (lastClassState.gpMenu !== gpMenu) {
      document.body.classList.toggle('apex-gp-menu', gpMenu);
      lastClassState.gpMenu = gpMenu;
    }
  }

  function setInputMode(mode) {
    const next = mode === 'gamepad' ? 'gamepad' : 'touch';
    if (inputMode !== next) {
      inputMode = next;
    }
    syncInputModeClasses();
    updateHintsBar(isDrivingNow());
  }

  function setTouchControlsMode(mode) {
    if (mode !== 'auto' && mode !== 'show' && mode !== 'hide') return;
    touchControlsMode = mode;
    saveTouchControlsMode(mode);
    syncInputModeClasses();
    updateHintsBar(isDrivingNow());
    window.__APEX_UI_SFX__?.playTick?.();
    renderRemapSection();
  }

  function hasGamepadActivity(gp) {
    if (!gp) return false;
    if (gp.buttons) {
      for (let i = 0; i < gp.buttons.length; i++) {
        const b = gp.buttons[i];
        if (b && (b.pressed || Number(b.value) > 0.35)) return true;
      }
    }
    if (gp.axes) {
      const len = Math.min(4, gp.axes.length);
      for (let i = 0; i < len; i++) {
        if (Math.abs(Number(gp.axes[i]) || 0) > 0.28) return true;
      }
    }
    return false;
  }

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
      /* Smooth fade-out/fade-in of all on-screen touch controls */
      body.apex-touch-hidden #apex-drive-hud,
      body.apex-touch-hidden #apex-drive-hud.visible,
      body.apex-touch-hidden .touch-controls-bar,
      body.apex-touch-hidden .mobile-dock-pos {
        opacity: 0 !important;
        visibility: hidden !important;
        pointer-events: none !important;
        transform: translateY(14px) !important;
        transition: opacity 0.28s ease, transform 0.28s ease, visibility 0.28s ease !important;
      }
      body.apex-touch-hidden #apex-drive-hud .apex-ctrl-left,
      body.apex-touch-hidden #apex-drive-hud .apex-ctrl-right,
      body.apex-touch-hidden #apex-drive-hud button,
      body.apex-touch-hidden #apex-drive-hud svg,
      body.apex-touch-hidden .touch-controls-bar button {
        pointer-events: none !important;
      }
      body.apex-touch-hidden #apex-online-mic-btn,
      body.apex-touch-hidden #apex-online-mic-btn.visible {
        opacity: 0 !important;
        visibility: hidden !important;
        pointer-events: none !important;
        transform: translateY(-50%) scale(0.9) !important;
        transition: opacity 0.26s ease, transform 0.26s ease, visibility 0.26s ease !important;
      }
      /* Ensure touch controls also stay hidden in menu when gamepad is active */
      body.apex-gp-menu #apex-drive-hud,
      body.apex-gp-menu .touch-controls-bar,
      body.apex-gp-menu .mobile-dock-pos,
      body.apex-gp-menu #apex-online-mic-btn {
        opacity: 0 !important;
        visibility: hidden !important;
        pointer-events: none !important;
      }

      #apex-gp-hints {
        position: fixed;
        bottom: max(10px, env(safe-area-inset-bottom));
        left: 50%;
        transform: translateX(-50%) translateY(8px);
        z-index: 9450;
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        justify-content: center;
        gap: 10px;
        padding: 6px 14px;
        border-radius: 999px;
        background: rgba(9, 13, 21, 0.86);
        border: 1px solid rgba(255, 255, 255, 0.18);
        backdrop-filter: blur(8px);
        color: #e2e8f0;
        font-family: "Plus Jakarta Sans", system-ui, sans-serif;
        font-size: 11.5px;
        font-weight: 600;
        pointer-events: none;
        max-width: calc(100vw - 20px);
        box-shadow: 0 10px 26px rgba(0, 0, 0, 0.45);
        opacity: 0;
        visibility: hidden;
        transition: opacity 0.22s ease, transform 0.22s ease, visibility 0.22s ease;
      }
      #apex-gp-hints.visible {
        opacity: 1;
        visibility: visible;
        transform: translateX(-50%) translateY(0);
      }
      body.apex-gp-menu #apex-gp-hints {
        z-index: 100020;
        font-size: 12px;
        padding: 7px 16px;
        gap: 14px;
        border-color: rgba(250, 204, 21, 0.32);
      }
      .apex-gp-seg {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 5px;
        margin-top: 7px;
      }
      .apex-gp-seg-btn {
        background: #141a26;
        border: 1px solid rgba(255, 255, 255, 0.14);
        color: #cbd5e1;
        border-radius: 9px;
        padding: 7px 6px;
        font-family: "Plus Jakarta Sans", system-ui, sans-serif;
        font-size: 11px;
        font-weight: 700;
        cursor: pointer;
        text-align: center;
        transition: all 0.15s ease;
      }
      .apex-gp-seg-btn:hover {
        border-color: rgba(250, 204, 21, 0.4);
        color: #fff;
      }
      .apex-gp-seg-btn.active {
        background: rgba(250, 204, 21, 0.18);
        border-color: #facc15;
        color: #fef08a;
        box-shadow: 0 0 0 1px rgba(250, 204, 21, 0.25) inset;
      }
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

  function updateHintsBar(driving) {
    injectStyles();
    let bar = document.getElementById('apex-gp-hints');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'apex-gp-hints';
      document.body.appendChild(bar);
    }
    // Keep the entire race view unobstructed: show gamepad hints only in menus when a gamepad is connected
    const show = !driving && activePadIndex !== null && !capturingAction;
    if (!show) {
      bar.classList.remove('visible');
      return;
    }
    const brand = activeBrand;
    const isOW = !!window.__APEX_ENGINE__?.isOpenWorld;
    const modeKey = driving
      ? `drv:${brand}:${isOW ? 1 : 0}:${JSON.stringify(bindings)}`
      : `menu:${brand}`;
    if (lastHintsKey !== modeKey) {
      lastHintsKey = modeKey;
      const items = driving
        ? [
            { key: formatBinding(bindings.throttle, brand), txt: 'Acelerar' },
            { key: formatBinding(bindings.brake, brand), txt: 'Freno' },
            { key: formatBinding(bindings.tuck, brand), txt: 'Agacharse' },
            { key: formatBinding(bindings.hand, brand), txt: 'Mano' },
            { key: formatBinding(bindings.horn, brand), txt: 'Bocina' },
            { key: formatBinding(bindings.lookBack, brand), txt: 'Atrás' },
            { key: formatBinding(bindings.camera, brand), txt: 'Cámara' },
            { key: getButtonLabel(4, brand) + '/' + getButtonLabel(5, brand), txt: 'Lados' },
            { key: formatBinding(bindings.pause, brand), txt: 'Pausa' },
          ]
        : [
            { key: getButtonLabel(0, brand), txt: 'Confirmar' },
            { key: getButtonLabel(1, brand), txt: 'Volver' },
          ];
      if (driving && isOW) {
        items.push({ key: getButtonLabel(8, brand), txt: 'Mapa' });
      }
      bar.innerHTML = items.map((it) => {
        const cls = keyClassFor(it.key, brand);
        return `<span class="apex-gp-pill"><span class="apex-gp-key ${cls}">${escapeHtml(it.key)}</span><span>${escapeHtml(it.txt)}</span></span>`;
      }).join('');
    }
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
          const wasNone = activePadIndex === null;
          activePadIndex = pads[i].index;
          activeBrand = detectBrand(pads[i].id);
          activePadName = cleanPadName(pads[i].id, activeBrand);
          if (wasNone) {
            inputMode = 'gamepad';
          }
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
    prevEdge.horn = false;
    stopHorn();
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

    const touchVisHtml = TOUCH_VIS_OPTIONS.map((opt) => {
      const active = touchControlsMode === opt.value;
      return `<button type="button" class="apex-gp-seg-btn${active ? ' active' : ''}" data-touch-vis="${opt.value}" aria-pressed="${active ? 'true' : 'false'}" data-sfx-role="silent">${escapeHtml(opt.label)}</button>`;
    }).join('');

    host.innerHTML = `
      <div class="apex-gp-section">
        <div style="margin-bottom:12px;padding:10px 11px;border-radius:12px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.1)">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <div style="font-size:12.5px;font-weight:700;color:#f8fafc">Controles en pantalla</div>
            <div style="font-size:10px;color:#94a3b8">${touchControlsMode === 'auto' ? 'Se ocultan con mando' : touchControlsMode === 'show' ? 'Fijos' : 'Ocultos'}</div>
          </div>
          <div class="apex-gp-seg" role="radiogroup" aria-label="Controles en pantalla">${touchVisHtml}</div>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">
          <div style="font-family:'Chakra Petch',sans-serif;font-size:15px;font-weight:700;color:#facc15;letter-spacing:0.04em">MANDO</div>
          <button type="button" class="apex-sfx-btn" id="apex-gp-reset-btn" style="padding:5px 9px;font-size:10.5px">Controles por defecto</button>
        </div>
        <div class="apex-gp-status">${statusHtml}</div>
        ${capturingAction ? `<div style="font-size:11px;color:#fde047;margin-bottom:7px;font-weight:600">Aprieta un botón del mando para asignar (Esc para cancelar).</div>` : ''}
        <div class="apex-gp-bind-list">${rowsHtml}</div>
      </div>
    `;

    host.querySelectorAll('[data-touch-vis]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute('data-touch-vis');
        if (val) setTouchControlsMode(val);
      });
    });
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

    // Handle case where gamepad disappeared without firing gamepaddisconnected
    if (!gp && activePadIndex !== null) {
      activePadIndex = null;
      activePadName = '';
      activeBrand = 'generic';
      capturingAction = null;
      inputMode = 'touch';
      clearEngineGamepadInputs();
      syncInputModeClasses();
      updateHintsBar(false);
      showToast('Mando desconectado · Control táctil activo', true);
      renderRemapSection();
    }

    // Handle active remapping capture first
    if (capturingAction) {
      clearEngineGamepadInputs();
      if (gp) pollCapture(gp);
      syncInputModeClasses();
      updateHintsBar(false);
      requestAnimationFrame(loop);
      return;
    }

    if (!gp) {
      clearEngineGamepadInputs();
      syncInputModeClasses();
      updateHintsBar(false);
      requestAnimationFrame(loop);
      return;
    }

    // Last input used wins: any button press or stick movement switches back to gamepad mode
    if (hasGamepadActivity(gp)) {
      inputMode = 'gamepad';
    }

    if (!eng) {
      clearEngineGamepadInputs();
      syncInputModeClasses();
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
    syncInputModeClasses();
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
    const _ctrlDz = window.__APEX_CONTROLS__?.get?.().steerDeadzone; const steer = applyDeadzone(gp.axes?.[0] || 0, Number.isFinite(_ctrlDz) ? Math.max(0.04, _ctrlDz) : 0.10);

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

    // Horn (L3 by default, active while held)
    const hornPressed = readDigitalBinding(gp, bindings.horn, 0.45);
    if (hornPressed) {
      if (!prevEdge.horn) {
        startHorn();
        rumble(0.18, 80);
      }
    } else if (prevEdge.horn || hornActive) {
      stopHorn();
    }
    prevEdge.horn = hornPressed;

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

    // Instant return to touch controls when player touches the screen
    const onTouchActivity = (e) => {
      if (e && e.isTrusted === false) return;
      if (e && e.type === 'pointerdown' && e.pointerType !== 'touch') return;
      if (inputMode !== 'touch' || lastClassState.hidden !== shouldHideTouchControls()) {
        setInputMode('touch');
      }
    };
    window.addEventListener('touchstart', onTouchActivity, { capture: true, passive: true });
    window.addEventListener('pointerdown', onTouchActivity, { capture: true, passive: true });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopHorn();
    });

    window.addEventListener('gamepadconnected', (e) => {
      const gp = e.gamepad;
      if (!gp) return;
      activePadIndex = gp.index;
      activeBrand = detectBrand(gp.id);
      activePadName = cleanPadName(gp.id, activeBrand);
      inputMode = 'gamepad';
      syncInputModeClasses();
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
        inputMode = 'touch';
        clearEngineGamepadInputs();
        syncInputModeClasses();
        updateHintsBar(false);
        showToast('Mando desconectado · Control táctil activo', true);
        renderRemapSection();
      }
    });

    syncInputModeClasses();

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
      inputMode,
      touchControlsMode,
      touchHidden: shouldHideTouchControls(),
      bindings: { ...bindings },
    }),
    getInputMode: () => inputMode,
    getTouchControlsMode: () => touchControlsMode,
    setTouchControlsMode,
    shouldHideTouchControls,
    isCapturing: () => !!capturingAction,
    playHorn,
    stopHorn,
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
