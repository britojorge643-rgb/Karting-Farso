(() => {
  'use strict';

  const STORAGE_PILOT = 'nombrePiloto';
  const STORAGE_CTRL = 'apexControlMode';
  const STORAGE_RECORDS = 'apexPilotRecords';
  const STORAGE_CREATOR_TOKEN = 'apexCreatorToken';

  const state = {
    pilotName: (localStorage.getItem(STORAGE_PILOT) || '').trim() || 'Piloto',
    controlMode: localStorage.getItem(STORAGE_CTRL) || 'arrows', // 'arrows' | 'wheel' | 'tilt'
    records: safeReadJson(STORAGE_RECORDS, { name: 'Piloto', races: 0, wins: 0, bestLapMs: null, bestByCircuit: {} }),
    customTracks: [],
    creatorToken: sessionStorage.getItem(STORAGE_CREATOR_TOKEN) || '',
    creatorEmail: '',
    tiltZero: null,
    tiltSteer: 0,
    tiltActive: false,
    wheelAngle: 0,
    wheelPointerId: null,
    ws: null,
    wsId: null,
    onlineRoom: null,
    onlineRoomsList: [],
    onlineStatus: 'offline', // 'offline' | 'connecting' | 'connected'
    onlineMode: 'race',
    onlineCircuit: 'valencia',
    onlineLaps: 3,
    onlineRoomCode: 'PUBLICA',
    openModal: null, // null | 'creator' | 'online' | 'customTracks' | 'history'
    hudMsg: '',
    hudMsgTimer: null,
    googleUser: null,
    googleProfile: null,
    googleCircuitRecords: {},
    googleHistory: [],
    googleReady: false,
    googleAvailable: true,
    googleBusy: false,
    authAction: '', // '' | 'google' | 'signin' | 'signup'
    authEmailDraft: '',
    authError: '',
    authNotice: '',
    voiceActive: false,
    voiceMuted: false,
    voiceStream: null,
    voicePeers: new Map(),
    voiceAudioEls: new Map(),
    radioLastAt: 0,
    radioNextIntervalMs: 26000,
    radioLastLine: '',
    radioPrevPhase: '',
    radioPrevPos: 0,
    radioPrevLap: 1,
    radioPrevBest: 0,
    radioFinalLapSpoken: false,
    radioOffTrackSince: 0,
    radioHideTimer: null,
    radioAudioCtx: null,
  };

  function safeReadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtTime(ms) {
    if (!Number.isFinite(ms) || ms <= 0) return '--:--.---';
    const min = Math.floor(ms / 60000);
    const sec = Math.floor((ms % 60000) / 1000);
    const milli = Math.floor(ms % 1000);
    return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(milli).padStart(3, '0')}`;
  }

  function showToast(msg) {
    state.hudMsg = msg;
    let el = document.getElementById('apex-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'apex-toast';
      el.className = 'apex-toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(state.hudMsgTimer);
    state.hudMsgTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  function getEngine() {
    return window.__APEX_ENGINE__ || null;
  }

  function getAllTracks() {
    if (window.__APEX_TRACK_API__?.getTracks) {
      return window.__APEX_TRACK_API__.getTracks();
    }
    return [
      { id: 'valencia', shortName: 'Valencia FIA', name: 'Circuito Internacional Valencia' },
      { id: 'monza', shortName: 'Monza Kart', name: 'Autódromo Karting Monza' },
      { id: 'monaco', shortName: 'Mónaco F1', name: 'Circuito de Mónaco' },
      { id: 'silverstone', shortName: 'Silverstone F1', name: 'Silverstone Grand Prix' },
      { id: 'spa', shortName: 'Spa F1', name: 'Spa-Francorchamps' },
      { id: 'km42', shortName: 'KM42', name: 'KM42' },
    ];
  }

  function syncPilotToEngine(name) {
    const clean = (name || '').trim().slice(0, 18) || 'Piloto';
    state.pilotName = clean;
    window.nombrePiloto = clean;
    localStorage.setItem(STORAGE_PILOT, clean);
    const eng = getEngine();
    if (eng) {
      eng.pilotName = clean;
    }
    try {
      const chip = document.getElementById('chip-usuario');
      if (chip) chip.textContent = clean;
    } catch {}
    refreshTopBar();
  }

  function setControlMode(mode) {
    if (!['arrows', 'wheel', 'tilt'].includes(mode)) return;
    state.controlMode = mode;
    localStorage.setItem(STORAGE_CTRL, mode);
    const eng = getEngine();
    if (eng && eng.touchControls) {
      eng.touchControls.left = false;
      eng.touchControls.right = false;
      eng.touchControls.steerAnalog = 0;
    }
    if (mode === 'tilt') {
      enableTilt();
    } else {
      state.tiltActive = false;
      state.tiltSteer = 0;
    }
    renderDriveHud();
    refreshTopBar();
    updateHomeModeButtons();
  }

  // Gyroscope tilt support (handles iOS 13+ permission request + landscape/portrait)
  function onDeviceOrientation(e) {
    if (state.controlMode !== 'tilt') return;
    const isLandscape = window.innerWidth >= window.innerHeight;
    let raw = isLandscape ? (e.beta ?? 0) : (e.gamma ?? 0);
    if (!Number.isFinite(raw)) return;
    // Flip sign if rotated 270 deg in landscape
    const orientAngle = (screen.orientation?.angle ?? window.orientation ?? 0);
    if (isLandscape && (orientAngle === 270 || orientAngle === -90)) {
      raw = -raw;
    }
    if (state.tiltZero === null) state.tiltZero = raw;
    const diff = raw - state.tiltZero;
    const dead = 3.0;
    let val = 0;
    if (Math.abs(diff) > dead) {
      val = (diff - Math.sign(diff) * dead) / 22.0;
    }
    val = Math.max(-1, Math.min(1, val));
    // Smooth low-pass filter
    state.tiltSteer = state.tiltSteer * 0.72 + val * 0.28;
    const eng = getEngine();
    if (eng && eng.touchControls) {
      eng.touchControls.steerAnalog = state.tiltSteer;
      eng.touchControls.left = state.tiltSteer < -0.25;
      eng.touchControls.right = state.tiltSteer > 0.25;
    }
    const dot = document.getElementById('apex-tilt-dot');
    if (dot) {
      dot.style.transform = `translateX(${(state.tiltSteer * 44).toFixed(1)}px)`;
    }
  }

  let orientationBound = false;
  async function enableTilt() {
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') {
          showToast('Permiso de giroscopio denegado. Usa Flechas o Volante.');
          return;
        }
      }
      if (!orientationBound) {
        window.addEventListener('deviceorientation', onDeviceOrientation, true);
        orientationBound = true;
      }
      state.tiltZero = null;
      state.tiltActive = true;
      showToast('Giroscopio activo. Gira el celular para doblar.');
    } catch {
      showToast('Giroscopio no disponible en este dispositivo.');
    }
  }

  // Styles matching Apex Karting 3D palette
  function injectStyles() {
    if (document.getElementById('apex-enh-styles')) return;
    const style = document.createElement('style');
    style.id = 'apex-enh-styles';
    style.textContent = `
      .apex-font-display { font-family: "Chakra Petch", sans-serif; }
      .apex-font-mono { font-family: "JetBrains Mono", monospace; }
      .apex-font-sans { font-family: "Plus Jakarta Sans", system-ui, sans-serif; }

      #pantalla-usuario {
        background: radial-gradient(circle at 50% 18%, rgba(220,38,38,0.22), transparent 52%),
                    radial-gradient(circle at 80% 85%, rgba(250,204,21,0.10), transparent 45%),
                    linear-gradient(180deg, #070a10 0%, #0b0e14 55%, #05070c 100%) !important;
        position: fixed !important;
        inset: 0 !important;
        width: 100% !important;
        height: 100vh !important;
        height: 100dvh !important;
        justify-content: flex-start !important;
        align-items: center !important;
        padding: max(6px, env(safe-area-inset-top)) max(10px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) max(10px, env(safe-area-inset-left)) !important;
        overflow-y: auto !important;
        overflow-x: hidden !important;
        -webkit-overflow-scrolling: touch;
        box-sizing: border-box !important;
      }
      #pantalla-usuario::before, #pantalla-usuario::after { display: none !important; }

      .apex-home-card {
        width: min(860px, 100%);
        margin: auto 0;
        flex-shrink: 0;
        position: relative;
        overflow: hidden;
        background:
          linear-gradient(135deg, rgba(255,255,255,0.03) 0%, transparent 45%),
          repeating-linear-gradient(-45deg, rgba(255,255,255,0.014) 0px, rgba(255,255,255,0.014) 1px, transparent 1px, transparent 9px),
          rgba(11, 15, 23, 0.96);
        border: 1px solid rgba(255, 255, 255, 0.14);
        border-radius: 14px;
        padding: 11px 14px 10px;
        box-shadow: 0 24px 64px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255,255,255,0.08);
        color: #f1f5f9;
        backdrop-filter: blur(14px);
        box-sizing: border-box;
      }
      .apex-home-card::before {
        content: "";
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        height: 3px;
        background: linear-gradient(90deg, #dc2626 0%, #ef4444 42%, #facc15 72%, transparent 100%);
      }
      .apex-home-grid {
        display: grid;
        grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
        gap: 10px 14px;
        align-items: stretch;
      }
      .apex-home-col {
        min-width: 0;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
      }
      .apex-home-col .apex-google-box {
        margin-top: 0;
        flex: 1;
        display: flex;
        flex-direction: column;
        justify-content: center;
      }
      .apex-home-actions {
        grid-column: 1 / -1;
        display: grid;
        grid-template-columns: 1.5fr 1fr 1fr;
        gap: 8px;
      }
      .apex-home-extras {
        display: none;
        flex-wrap: wrap;
        gap: 6px;
        justify-content: center;
        margin-top: 6px;
      }
      .apex-home-extras:has(button[style*="inline-flex"]) {
        display: flex;
      }
      .apex-home-extras .apex-btn {
        flex: 1 1 140px;
        padding: 6px 10px;
        font-size: 11px;
      }
      .apex-home-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 4px;
      }
      .apex-home-kicker {
        font-size: 9.5px;
        font-weight: 700;
        letter-spacing: 0.14em;
        text-transform: uppercase;
        color: #f87171;
        line-height: 1.1;
      }
      .apex-home-badge {
        width: 34px;
        height: 34px;
        flex-shrink: 0;
        border-radius: 10px;
        background: linear-gradient(135deg, #dc2626, #7f1d1d);
        border: 1px solid #facc15;
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: "Chakra Petch", sans-serif;
        font-weight: 800;
        font-size: 14px;
        color: #fff;
      }
      .apex-home-lbl {
        display: block;
        font-size: 9.5px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        color: #cbd5e1;
        margin: 6px 0 3px;
      }
      .apex-home-hint {
        font-size: 9.5px;
        color: #94a3b8;
        margin-top: 3px;
        text-align: center;
        line-height: 1.2;
      }
      .apex-auth-fields {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 5px;
      }
      .apex-home-card .apex-input {
        padding: 7px 9px;
        font-size: 12.5px;
        border-radius: 9px;
      }
      .apex-home-title {
        font-family: "Chakra Petch", sans-serif;
        font-size: clamp(20px, 3.6vw, 30px);
        font-weight: 700;
        font-style: italic;
        letter-spacing: 0.03em;
        line-height: 1.02;
        text-transform: uppercase;
        background: linear-gradient(90deg, #ffffff 0%, #f8fafc 55%, #facc15 100%);
        -webkit-background-clip: text;
        -webkit-text-fill-color: transparent;
      }
      .apex-stats-row {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 6px;
        margin: 6px 0;
      }
      .apex-stat-box {
        background: rgba(255,255,255,0.04);
        border: 1px solid rgba(255,255,255,0.08);
        border-radius: 8px;
        padding: 4px 6px;
        text-align: center;
      }
      .apex-stat-lbl { font-size: 9px; text-transform: uppercase; letter-spacing: 0.06em; color: #94a3b8; line-height: 1.1; }
      .apex-stat-val { font-family: "JetBrains Mono", monospace; font-size: 12.5px; font-weight: 700; color: #f8fafc; margin-top: 1px; line-height: 1.15; }
      .apex-mode-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 6px;
        margin-top: 3px;
      }
      .apex-mode-btn {
        background: #141a26;
        border: 1px solid rgba(255,255,255,0.12);
        border-radius: 9px;
        padding: 5px 4px;
        color: #cbd5e1;
        font-size: 10.5px;
        font-weight: 700;
        cursor: pointer;
        transition: all 0.15s ease;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
        line-height: 1.1;
      }
      @media (max-width: 520px) and (orientation: portrait) {
        .apex-home-card {
          width: min(420px, 100%);
          padding: 12px;
        }
        .apex-home-grid {
          grid-template-columns: 1fr;
          gap: 8px;
        }
        .apex-home-actions {
          grid-template-columns: 1fr 1fr;
        }
        #apex-enter-btn {
          grid-column: 1 / -1;
        }
      }
      #apex-cine-vignette {
        position: fixed;
        inset: 0;
        z-index: 5;
        pointer-events: none;
        opacity: 0;
        transition: opacity 0.35s ease;
        background:
          radial-gradient(ellipse at 50% 48%, transparent 56%, rgba(4, 7, 14, 0.42) 100%),
          linear-gradient(180deg, rgba(4, 7, 14, 0.18) 0%, transparent 14%, transparent 86%, rgba(4, 7, 14, 0.24) 100%);
      }
      #apex-cine-vignette.visible { opacity: 1; }
      #apex-pit-radio { display: none !important; visibility: hidden !important; pointer-events: none !important; }
      .apex-mode-btn:hover { border-color: rgba(255,255,255,0.3); color: #fff; }
      .apex-mode-btn.active {
        background: linear-gradient(180deg, rgba(220,38,38,0.28), rgba(185,28,28,0.45));
        border-color: #facc15;
        color: #ffffff;
        box-shadow: 0 0 18px rgba(220,38,38,0.3);
      }
      .apex-btn {
        border: 1px solid rgba(255,255,255,0.14);
        border-radius: 12px;
        padding: 10px 14px;
        font-weight: 700;
        cursor: pointer;
        transition: all 0.15s ease;
        color: #f8fafc;
        background: #1a2232;
        font-family: "Chakra Petch", sans-serif;
        letter-spacing: 0.04em;
      }
      .apex-btn:hover { filter: brightness(1.12); }
      .apex-btn-primary {
        background: linear-gradient(135deg, #dc2626 0%, #b91c1c 100%);
        border-color: #f87171;
        color: #fff;
        box-shadow: 0 8px 24px rgba(220,38,38,0.38);
      }
      .apex-btn-green {
        background: linear-gradient(135deg, #16a34a 0%, #15803d 100%);
        border-color: #4ade80;
        color: #fff;
      }
      .apex-btn-amber {
        background: linear-gradient(135deg, #ca8a04 0%, #a16207 100%);
        border-color: #facc15;
        color: #fff;
      }
      .apex-input {
        width: 100%;
        padding: 11px 14px;
        border-radius: 11px;
        border: 1px solid rgba(255,255,255,0.16);
        background: #0d121d;
        color: #f8fafc;
        font-size: 15px;
        box-sizing: border-box;
        outline: none;
      }
      .apex-input:focus { border-color: #facc15; }

      /* Compact top-right utility strip — kept hidden so extra options only appear on the home screen */
      #apex-topbar {
        display: none !important;
      }
      .apex-chip-btn {
        background: rgba(11,14,20,0.88);
        border: 1px solid rgba(255,255,255,0.18);
        color: #f1f5f9;
        border-radius: 9px;
        padding: 6px 10px;
        font-size: 11px;
        font-weight: 700;
        cursor: pointer;
        backdrop-filter: blur(8px);
        font-family: "Chakra Petch", sans-serif;
        letter-spacing: 0.04em;
      }
      .apex-chip-btn:hover { border-color: #facc15; color: #fff; }
      .apex-chip-btn.accent { background: rgba(220,38,38,0.86); border-color: rgba(250,204,21,0.6); }
      .apex-chip-btn.online { background: rgba(22,163,74,0.86); border-color: #4ade80; }

      /* Mandatory horizontal / landscape orientation gate */
      #apex-landscape-gate {
        position: fixed;
        inset: 0;
        z-index: 1000000;
        display: none;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 18px;
        padding: 28px;
        text-align: center;
        color: #f8fafc;
        background: radial-gradient(circle at 50% 25%, rgba(220,38,38,0.28), transparent 55%),
                    linear-gradient(180deg, #070a10 0%, #0b0e14 60%, #05070c 100%);
        font-family: "Plus Jakarta Sans", system-ui, sans-serif;
      }
      #apex-landscape-gate.open { display: flex; }
      .apex-rotate-icon {
        width: 92px;
        height: 92px;
        border-radius: 22px;
        background: rgba(220,38,38,0.14);
        border: 2px solid rgba(250,204,21,0.65);
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 18px 48px rgba(0,0,0,0.55);
      }
      .apex-rotate-svg {
        width: 54px;
        height: 54px;
        animation: apexRotatePhone 2.2s ease-in-out infinite;
      }
      @keyframes apexRotatePhone {
        0%, 20% { transform: rotate(0deg); }
        55%, 80% { transform: rotate(-90deg); }
        100% { transform: rotate(0deg); }
      }

      /* Online Race Floating Voice Chat Mic Toggle */
      #apex-online-mic-btn {
        position: fixed;
        bottom: 18px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 9550;
        display: none;
        align-items: center;
        gap: 6px;
        padding: 8px 14px;
        border-radius: 999px;
        border: 1px solid rgba(255,255,255,0.22);
        background: rgba(11, 14, 20, 0.88);
        color: #f1f5f9;
        font-family: "Chakra Petch", sans-serif;
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.05em;
        cursor: pointer;
        box-shadow: 0 8px 22px rgba(0,0,0,0.5);
        backdrop-filter: blur(8px);
        touch-action: manipulation;
      }
      #apex-online-mic-btn.visible { display: inline-flex; }
      #apex-online-mic-btn.active { background: rgba(22, 163, 74, 0.90); border-color: #86efac; color: #fff; }
      #apex-online-mic-btn.muted { background: rgba(185, 28, 28, 0.88); border-color: #fca5a5; color: #fff; }
      .apex-voice-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        background: rgba(15, 23, 42, 0.72);
        border: 1px solid rgba(255,255,255,0.12);
        border-radius: 10px;
        padding: 8px 10px;
        margin-bottom: 10px;
      }
      @media (max-height: 460px) and (orientation: landscape) {
        #pantalla-usuario {
          padding: max(4px, env(safe-area-inset-top)) max(8px, env(safe-area-inset-right)) max(4px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left)) !important;
        }
        .apex-home-card {
          padding: 7px 10px 6px;
          border-radius: 12px;
        }
        .apex-home-grid {
          gap: 6px 10px;
        }
        .apex-home-header {
          margin-bottom: 2px;
        }
        .apex-home-title {
          font-size: clamp(16px, 2.8vw, 22px);
        }
        .apex-home-badge {
          width: 24px;
          height: 24px;
          font-size: 11px;
          border-radius: 7px;
        }
        .apex-home-kicker,
        .apex-home-hint {
          display: none;
        }
        .apex-home-lbl {
          margin: 3px 0 1px;
          font-size: 8px;
        }
        .apex-stats-row {
          margin: 3px 0;
          gap: 4px;
        }
        .apex-stat-box {
          padding: 2px 4px;
        }
        .apex-stat-lbl { font-size: 7.5px; }
        .apex-stat-val { font-size: 10.5px; }
        .apex-mode-btn {
          padding: 3px 3px;
          font-size: 9px;
          flex-direction: row;
          justify-content: center;
          gap: 4px;
        }
        .apex-mode-icon {
          width: 12px !important;
          height: 12px !important;
        }
        .apex-home-card .apex-input {
          padding: 4px 7px;
          font-size: 11px;
        }
        .apex-google-box {
          padding: 5px 7px;
        }
        .apex-auth-form {
          gap: 3px;
        }
        .apex-auth-btn,
        .apex-google-btn {
          padding: 4px 7px;
          font-size: 10.5px;
        }
        .apex-auth-divider {
          margin: 3px 0;
          font-size: 8.5px;
        }
        .apex-auth-caption {
          display: none;
        }
        .apex-home-actions .apex-btn {
          padding: 6px 8px !important;
          font-size: 11.5px !important;
        }
      }

      /* Dynamic racing controls overlay */
      #apex-drive-hud {
        position: fixed;
        inset: auto 0 0 0;
        z-index: 9400;
        display: none;
        align-items: flex-end;
        justify-content: space-between;
        padding: 14px 18px 18px;
        pointer-events: none;
        user-select: none;
        -webkit-user-select: none;
      }
      #apex-drive-hud.visible { display: flex; }
      .apex-ctrl-left, .apex-ctrl-right {
        display: flex;
        align-items: flex-end;
        gap: 12px;
        pointer-events: auto;
        touch-action: none;
      }
      .apex-arrow-btn {
        width: 74px;
        height: 74px;
        border-radius: 18px;
        background: rgba(11,14,20,0.84);
        border: 2px solid rgba(255,255,255,0.28);
        color: #fff;
        font-size: 32px;
        font-weight: 800;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 8px 22px rgba(0,0,0,0.45);
        touch-action: none;
      }
      .apex-arrow-btn.pressed { background: rgba(220,38,38,0.9); border-color: #facc15; }
      .apex-pedal-btn {
        width: 78px;
        border-radius: 16px;
        border: 2px solid rgba(255,255,255,0.26);
        color: #fff;
        font-family: "Chakra Petch", sans-serif;
        font-weight: 700;
        font-size: 13px;
        letter-spacing: 0.08em;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        box-shadow: 0 8px 22px rgba(0,0,0,0.5);
        touch-action: none;
      }
      .apex-pedal-brake { height: 82px; background: rgba(185,28,28,0.86); border-color: #fca5a5; }
      .apex-pedal-brake.pressed { background: #ef4444; transform: scale(0.96); }
      .apex-pedal-gas { height: 108px; background: rgba(21,128,61,0.88); border-color: #86efac; }
      .apex-pedal-gas.pressed { background: #22c55e; transform: scale(0.96); }

      #apex-wheel {
        width: 132px;
        height: 132px;
        border-radius: 50%;
        touch-action: none;
        cursor: grab;
        filter: drop-shadow(0 8px 18px rgba(0,0,0,0.65));
      }
      .apex-tilt-box {
        background: rgba(11,14,20,0.86);
        border: 1px solid rgba(255,255,255,0.22);
        border-radius: 14px;
        padding: 10px 14px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        min-width: 132px;
      }
      .apex-tilt-track {
        width: 106px;
        height: 10px;
        border-radius: 99px;
        background: rgba(255,255,255,0.14);
        position: relative;
        overflow: hidden;
      }
      #apex-tilt-dot {
        position: absolute;
        left: calc(50% - 9px);
        top: -2px;
        width: 18px;
        height: 14px;
        border-radius: 99px;
        background: #facc15;
        transition: transform 0.04s linear;
      }

      /* Modals */
      #apex-modal-backdrop {
        position: fixed;
        inset: 0;
        z-index: 100000;
        background: rgba(5,7,12,0.84);
        backdrop-filter: blur(8px);
        display: none;
        align-items: center;
        justify-content: center;
        padding: 14px;
        overflow-y: auto;
      }
      #apex-modal-backdrop.open { display: flex; }
      .apex-modal {
        width: min(860px, 96vw);
        max-height: 92vh;
        max-height: 92dvh;
        overflow-y: auto;
        -webkit-overflow-scrolling: touch;
        background: #0f141e;
        border: 1px solid rgba(255,255,255,0.15);
        border-radius: 18px;
        padding: 18px 20px;
        color: #f1f5f9;
        box-shadow: 0 28px 80px rgba(0,0,0,0.75);
      }
      .apex-modal-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        border-bottom: 1px solid rgba(255,255,255,0.09);
        padding-bottom: 10px;
        margin-bottom: 14px;
      }
      .apex-tool-btn {
        background: #172030;
        border: 1px solid rgba(255,255,255,0.12);
        color: #cbd5e1;
        border-radius: 9px;
        padding: 6px 10px;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
      }
      .apex-tool-btn.active { background: #dc2626; border-color: #facc15; color: #fff; }
      .apex-toast {
        position: fixed;
        bottom: 20px;
        left: 50%;
        transform: translateX(-50%) translateY(16px);
        background: rgba(15,20,30,0.96);
        border: 1px solid rgba(250,204,21,0.55);
        color: #f8fafc;
        padding: 9px 16px;
        border-radius: 10px;
        font-size: 13px;
        font-weight: 600;
        z-index: 999999;
        opacity: 0;
        pointer-events: none;
        transition: all 0.2s ease;
      }
      .apex-toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }

      /* Google Account / Cloud Records UI */
      .apex-google-box {
        margin-top: 12px;
        border-radius: 12px;
        padding: 10px 12px;
        background: rgba(255,255,255,0.04);
        border: 1px solid rgba(255,255,255,0.12);
      }
      .apex-google-btn {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 9px;
        padding: 10px 14px;
        border-radius: 11px;
        background: #ffffff;
        color: #0f172a;
        border: 1px solid #cbd5e1;
        font-family: "Plus Jakarta Sans", system-ui, sans-serif;
        font-weight: 700;
        font-size: 13px;
        cursor: pointer;
        transition: all 0.15s ease;
        box-shadow: 0 4px 14px rgba(0,0,0,0.28);
      }
      .apex-google-btn:hover { background: #f8fafc; transform: translateY(-1px); }
      .apex-google-btn:disabled { opacity: 0.6; cursor: not-allowed; transform: none; }
      .apex-auth-form {
        display: flex;
        flex-direction: column;
        gap: 7px;
      }
      .apex-auth-actions {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 7px;
      }
      .apex-auth-btn {
        padding: 9px 10px;
        border-radius: 10px;
        font-family: "Plus Jakarta Sans", system-ui, sans-serif;
        font-weight: 700;
        font-size: 12.5px;
        cursor: pointer;
        border: 1px solid rgba(255,255,255,0.16);
        transition: all 0.15s ease;
      }
      .apex-auth-btn:disabled { opacity: 0.6; cursor: not-allowed; }
      .apex-auth-btn-login {
        background: #2563eb;
        border-color: #3b82f6;
        color: #ffffff;
      }
      .apex-auth-btn-login:hover:not(:disabled) { background: #1d4ed8; }
      .apex-auth-btn-signup {
        background: #172030;
        border-color: rgba(255,255,255,0.2);
        color: #f8fafc;
      }
      .apex-auth-btn-signup:hover:not(:disabled) { background: #1e293b; }
      .apex-auth-error {
        font-size: 11.5px;
        line-height: 1.35;
        color: #fca5a5;
        background: rgba(220,38,38,0.14);
        border: 1px solid rgba(220,38,38,0.38);
        border-radius: 8px;
        padding: 6px 9px;
      }
      .apex-auth-notice {
        font-size: 11.5px;
        line-height: 1.35;
        color: #fde68a;
        background: rgba(245,158,11,0.14);
        border: 1px solid rgba(245,158,11,0.38);
        border-radius: 8px;
        padding: 6px 9px;
      }
      .apex-auth-divider {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 8px 0;
        font-size: 10.5px;
        color: #64748b;
        text-transform: uppercase;
        letter-spacing: 0.08em;
      }
      .apex-auth-divider::before,
      .apex-auth-divider::after {
        content: "";
        flex: 1;
        height: 1px;
        background: rgba(255,255,255,0.12);
      }
      .apex-google-user {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }
      .apex-avatar {
        width: 34px;
        height: 34px;
        border-radius: 50%;
        object-fit: cover;
        border: 2px solid #4ade80;
        background: #1e293b;
        display: flex;
        align-items: center;
        justify-content: center;
        font-weight: 800;
        font-size: 14px;
        color: #fff;
        flex-shrink: 0;
      }
      .apex-cloud-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-size: 10px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: #4ade80;
      }
      .apex-chip-btn.google {
        background: rgba(15,23,42,0.92);
        border-color: rgba(74,222,128,0.65);
        color: #bbf7d0;
      }
      .apex-hist-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        background: #141b28;
        border: 1px solid rgba(255,255,255,0.08);
        border-radius: 10px;
        padding: 9px 12px;
        margin-bottom: 6px;
        font-size: 12px;
      }
    `;
    document.head.appendChild(style);
  }

  // Records persistence
  async function loadPilotRecords(name) {
    try {
      const res = await fetch(`/api/records?pilotName=${encodeURIComponent(name)}`);
      if (!res.ok) return;
      const data = await res.json();
      if (data.pilot) {
        state.records = data.pilot;
        localStorage.setItem(STORAGE_RECORDS, JSON.stringify(data.pilot));
        updateHomeStats();
        refreshTopBar();
      }
    } catch {}
  }

  window.__APEX_SAVE_RECORD__ = async (payload) => {
    const body = {
      pilotName: payload.pilotName || state.pilotName,
      circuitId: payload.circuitId || 'valencia',
      lapMs: payload.lapMs,
      position: payload.position || 0,
      isRace: !!payload.isRace,
    };

    // Always persist to server JSON + localStorage for instant guest & leaderboard support
    try {
      const res = await fetch('/api/records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.pilot && !state.googleUser) {
          state.records = data.pilot;
          localStorage.setItem(STORAGE_RECORDS, JSON.stringify(data.pilot));
          updateHomeStats();
          refreshTopBar();
        }
      }
    } catch {}

    // If signed in with Google, permanently persist to Firestore
    const fb = window.__APEX_FIREBASE__;
    if (fb && fb.getUser && fb.getUser()) {
      try {
        const eng = getEngine();
        const mode = eng?.settings?.mode === 'timeTrial' || !body.isRace ? 'practice' : 'race';
        const cloudPilot = await fb.saveRaceRecord({
          circuitId: body.circuitId,
          mode,
          lapMs: body.lapMs,
          position: body.position,
          isRace: body.isRace,
        });
        if (cloudPilot) {
          state.records = cloudPilot;
          localStorage.setItem(STORAGE_RECORDS, JSON.stringify(cloudPilot));
          updateHomeStats();
          refreshTopBar();
        }
      } catch (err) {
        console.warn('No se pudo guardar en Firestore:', err?.message || err);
        showToast('Error al sincronizar el récord en la nube.');
      }
    }
  };

  // Custom tracks loader (including seeded tracks from exported HTML snapshot)
  function applyCustomTracks(list) {
    if (!Array.isArray(list)) return;
    state.customTracks = list;
    const api = window.__APEX_TRACK_API__;
    if (api) {
      for (const tr of list) {
        api.upsertTrack(tr);
      }
    }
    updateHomeCustomTracksButton();
    refreshTopBar();
  }

  async function loadCustomTracks() {
    if (window.__APEX_CUSTOM_TRACKS_SEED__ && Array.isArray(window.__APEX_CUSTOM_TRACKS_SEED__)) {
      applyCustomTracks(window.__APEX_CUSTOM_TRACKS_SEED__);
    }
    try {
      const res = await fetch('/api/tracks', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      applyCustomTracks(data.tracks || []);
    } catch {}
  }

  // Upgrade #pantalla-usuario main welcome screen
  function buildHomeScreen() {
    const el = document.getElementById('pantalla-usuario');
    if (!el) return;
    el.style.display = 'flex';
    el.innerHTML = `
      <div class="apex-home-card apex-font-sans">
        <div class="apex-home-grid">
          <div class="apex-home-col">
            <div class="apex-home-header">
              <div style="min-width:0">
                <div class="apex-home-kicker">Simulador Oficial de Karting</div>
                <div class="apex-home-title">APEX KARTING 3D</div>
              </div>
              <div class="apex-home-badge">AK</div>
            </div>

            <label for="apex-pilot-input" class="apex-home-lbl">Nombre del piloto</label>
            <input id="apex-pilot-input" class="apex-input" maxlength="18" placeholder="Ej. Jorge Brito" value="${escapeHtml(state.pilotName)}" />

            <div class="apex-stats-row">
              <div class="apex-stat-box">
                <div class="apex-stat-lbl">Carreras</div>
                <div id="apex-stat-races" class="apex-stat-val">${state.records.races || 0}</div>
              </div>
              <div class="apex-stat-box">
                <div class="apex-stat-lbl">Victorias</div>
                <div id="apex-stat-wins" class="apex-stat-val">${state.records.wins || 0}</div>
              </div>
              <div class="apex-stat-box">
                <div class="apex-stat-lbl">Mejor Vuelta</div>
                <div id="apex-stat-best" class="apex-stat-val" style="color:#facc15">${fmtTime(state.records.bestLapMs)}</div>
              </div>
            </div>

            <div class="apex-home-lbl" style="margin-top:2px">Modo de conducción</div>
            <div class="apex-mode-grid">
              <button type="button" class="apex-mode-btn" data-mode="arrows">
                <svg class="apex-mode-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l-6-6 6-6"/><path d="M15 6l6 6-6 6"/></svg>
                <span>Flechas</span>
              </button>
              <button type="button" class="apex-mode-btn" data-mode="wheel">
                <svg class="apex-mode-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.2"/><path d="M3.5 10h17"/><path d="M12 14.2V21"/></svg>
                <span>Volante</span>
              </button>
              <button type="button" class="apex-mode-btn" data-mode="tilt">
                <svg class="apex-mode-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="7" width="16" height="10" rx="2" transform="rotate(-18 12 12)"/><path d="M2 12h1.5M20.5 12H22"/></svg>
                <span>Girar</span>
              </button>
            </div>
            <div class="apex-home-hint">En los 3 modos, los pedales <strong>FRENO / GAS</strong> se mantienen a la derecha.</div>
          </div>

          <div class="apex-home-col">
            <div id="apex-google-slot" class="apex-google-box"></div>
          </div>

          <div class="apex-home-actions">
            <button id="apex-enter-btn" type="button" class="apex-btn apex-btn-primary" style="padding:10px 12px;font-size:14.5px">ENTRAR A LA PISTA</button>
            <button id="apex-home-online-btn" type="button" class="apex-btn apex-btn-green" style="font-size:12px;padding:9px 8px">MODO ONLINE</button>
            <button id="apex-home-creator-btn" type="button" class="apex-btn apex-btn-amber" style="font-size:12px;padding:9px 8px">MODO CREADOR</button>
          </div>
        </div>

        <div class="apex-home-extras">
          <button id="apex-home-custom-btn" type="button" class="apex-btn" style="display:none;background:#172030;border-color:rgba(255,255,255,0.16);color:#f8fafc">PISTAS CREADAS</button>
          <button id="apex-home-install-btn" type="button" class="apex-btn" style="display:none;background:rgba(220,38,38,0.14);border-color:rgba(220,38,38,0.45);color:#fecaca">INSTALAR APP</button>
        </div>
        <div id="apex-home-install-hint" style="display:none;margin-top:4px;font-size:10px;color:#94a3b8;text-align:center;line-height:1.3">En iOS: pulsa Compartir y elige &ldquo;A&ntilde;adir a pantalla de inicio&rdquo;.</div>
      </div>
    `;

    updateHomeModeButtons();
    updateHomeCustomTracksButton();
    renderGoogleSlot();

    const inp = document.getElementById('apex-pilot-input');
    inp.addEventListener('change', () => {
      syncPilotToEngine(inp.value);
      if (!state.googleUser) loadPilotRecords(state.pilotName);
    });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') enterGame();
    });

    el.querySelectorAll('.apex-mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => setControlMode(btn.getAttribute('data-mode')));
    });

    document.getElementById('apex-enter-btn').addEventListener('click', enterGame);
    document.getElementById('apex-home-online-btn').addEventListener('click', () => {
      syncPilotToEngine(inp.value);
      openOnlineModal();
    });
    document.getElementById('apex-home-creator-btn').addEventListener('click', () => {
      syncPilotToEngine(inp.value);
      openCreatorModal();
    });
    document.getElementById('apex-home-custom-btn').addEventListener('click', () => {
      syncPilotToEngine(inp.value);
      openCustomTracksModal();
    });
  }

  function updateHomeCustomTracksButton() {
    const btn = document.getElementById('apex-home-custom-btn');
    if (!btn) return;
    if (state.customTracks.length > 0) {
      btn.style.display = 'inline-flex';
      btn.textContent = `PISTAS CREADAS (${state.customTracks.length})`;
    } else {
      btn.style.display = 'none';
    }
  }

  const GOOGLE_G_SVG = `<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;

  function translateFirebaseAuthError(err) {
    const code = String(err?.code || '');
    const msg = String(err?.message || '');
    const ref = `${code} ${msg}`;
    if (ref.includes('auth/invalid-email')) return 'El correo electrónico no es válido.';
    if (ref.includes('auth/missing-email')) return 'Ingresa tu correo electrónico.';
    if (ref.includes('auth/missing-password')) return 'Ingresa tu contraseña.';
    if (ref.includes('auth/weak-password')) return 'La contraseña debe tener al menos 6 caracteres.';
    if (ref.includes('auth/email-already-in-use')) return 'Ya existe una cuenta registrada con ese correo.';
    if (ref.includes('auth/user-not-found') || ref.includes('auth/wrong-password') || ref.includes('auth/invalid-credential')) {
      return 'Correo o contraseña incorrectos.';
    }
    if (ref.includes('auth/user-disabled')) return 'Esta cuenta ha sido deshabilitada.';
    if (ref.includes('auth/too-many-requests')) return 'Demasiados intentos fallidos. Espera unos minutos e inténtalo de nuevo.';
    if (ref.includes('auth/network-request-failed')) return 'Error de conexión. Revisa tu internet e inténtalo de nuevo.';
    if (ref.includes('auth/operation-not-allowed')) return 'El acceso con correo y contraseña aún no está habilitado en Firebase.';
    if (ref.includes('popup-closed-by-user') || ref.includes('cancelled-popup-request')) return 'Inicio de sesión cancelado.';
    if (ref.includes('popup-blocked')) return 'Tu navegador bloqueó la ventana de Google. Permite ventanas emergentes.';
    return 'No se pudo completar la autenticación. Inténtalo de nuevo.';
  }

  function renderGoogleSlot() {
    const slot = document.getElementById('apex-google-slot');
    if (!slot) return;

    if (state.googleUser) {
      const safeEmail = String(state.googleUser.email || '');
      const emailPrefix = safeEmail.split('@')[0] || '';
      const safeDisplayName = String(state.googleUser.displayName || emailPrefix || state.pilotName || 'Piloto');
      const safePhoto = String(state.googleUser.photoURL || '');
      const initial = (safeDisplayName || 'P').charAt(0).toUpperCase();
      const avatarHtml = safePhoto && /^https?:\/\//i.test(safePhoto)
        ? `<img class="apex-avatar" src="${escapeHtml(safePhoto)}" alt="" referrerpolicy="no-referrer" />`
        : `<div class="apex-avatar">${escapeHtml(initial)}</div>`;
      const isVerified = state.googleUser.emailVerified !== false;
      const badgeHtml = isVerified
        ? `<div class="apex-cloud-badge">● Guardado en la nube</div>`
        : `<div class="apex-cloud-badge" style="color:#fbbf24">● Verifica tu correo para guardar en la nube</div>`;
      const actionBtnHtml = isVerified
        ? `<button type="button" class="apex-tool-btn" id="apex-g-history" style="color:#4ade80;border-color:rgba(74,222,128,0.45)">Historial</button>`
        : `<button type="button" class="apex-tool-btn" id="apex-g-resend" style="color:#fbbf24;border-color:rgba(251,191,36,0.45)">Reenviar</button>`;
      slot.innerHTML = `
        <div class="apex-google-user">
          <div style="display:flex;align-items:center;gap:10px;min-width:0">
            ${avatarHtml}
            <div style="min-width:0">
              ${badgeHtml}
              <div style="font-size:13px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(safeDisplayName)}</div>
              <div style="font-size:11px;color:#94a3b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(safeEmail)}</div>
            </div>
          </div>
          <div style="display:flex;gap:6px;flex-shrink:0">
            ${actionBtnHtml}
            <button type="button" class="apex-tool-btn" id="apex-g-signout">Salir</button>
          </div>
        </div>
        ${state.authNotice ? `<div class="apex-auth-notice" style="margin-top:8px">${escapeHtml(state.authNotice)}</div>` : ''}
      `;
      const histBtn = slot.querySelector('#apex-g-history');
      if (histBtn) histBtn.onclick = openHistoryModal;
      const resendBtn = slot.querySelector('#apex-g-resend');
      if (resendBtn) resendBtn.onclick = handleResendVerification;
      slot.querySelector('#apex-g-signout').onclick = handleGoogleSignOut;
      return;
    }

    const busy = state.googleBusy;
    slot.innerHTML = `
      <form class="apex-auth-form" id="apex-email-auth-form" novalidate>
        <div class="apex-auth-fields">
          <input
            id="apex-auth-email"
            type="email"
            class="apex-input"
            placeholder="Correo electrónico"
            autocomplete="email"
            value="${escapeHtml(state.authEmailDraft || '')}"
            ${busy ? 'disabled' : ''}
          />
          <input
            id="apex-auth-password"
            type="password"
            class="apex-input"
            placeholder="Contraseña"
            autocomplete="current-password"
            ${busy ? 'disabled' : ''}
          />
        </div>
        <div class="apex-auth-actions">
          <button type="submit" class="apex-auth-btn apex-auth-btn-login" id="apex-email-signin" ${busy ? 'disabled' : ''}>
            ${busy && state.authAction === 'signin' ? 'Entrando...' : 'Iniciar sesión'}
          </button>
          <button type="button" class="apex-auth-btn apex-auth-btn-signup" id="apex-email-signup" ${busy ? 'disabled' : ''}>
            ${busy && state.authAction === 'signup' ? 'Creando...' : 'Crear cuenta'}
          </button>
        </div>
        <button
          type="button"
          id="apex-forgot-password"
          ${busy ? 'disabled' : ''}
          style="background:none;border:0;padding:1px 0 0;color:#93c5fd;font-size:11px;font-weight:600;cursor:pointer;text-align:center;text-decoration:underline;align-self:center"
        >
          ${busy && state.authAction === 'reset' ? 'Enviando correo...' : 'Olvidé mi contraseña'}
        </button>
        ${state.authError ? `<div class="apex-auth-error" id="apex-auth-error" role="alert">${escapeHtml(state.authError)}</div>` : ''}
        ${state.authNotice ? `<div class="apex-auth-notice" id="apex-auth-notice" role="status">${escapeHtml(state.authNotice)}</div>` : ''}
      </form>
      <div class="apex-auth-divider">o</div>
      <button type="button" class="apex-google-btn" id="apex-g-signin" ${busy ? 'disabled' : ''}>
        ${GOOGLE_G_SVG}
        <span>${busy && state.authAction === 'google' ? 'Conectando con Google...' : 'Entrar con Google'}</span>
      </button>
      <div class="apex-auth-caption" style="font-size:9.5px;color:#94a3b8;text-align:center;margin-top:4px;line-height:1.2">
        ${state.googleAvailable ? 'Guarda tus récords en la nube.' : 'Modo local activo.'}
      </div>
    `;

    const emailInput = slot.querySelector('#apex-auth-email');
    const passInput = slot.querySelector('#apex-auth-password');
    if (emailInput) {
      emailInput.addEventListener('input', () => {
        state.authEmailDraft = emailInput.value;
      });
      emailInput.addEventListener('keydown', (e) => e.stopPropagation());
    }
    if (passInput) {
      passInput.addEventListener('keydown', (e) => e.stopPropagation());
    }

    const form = slot.querySelector('#apex-email-auth-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        handleEmailAuth('signin');
      });
    }
    const signupBtn = slot.querySelector('#apex-email-signup');
    if (signupBtn) {
      signupBtn.addEventListener('click', () => handleEmailAuth('signup'));
    }
    const forgotBtn = slot.querySelector('#apex-forgot-password');
    if (forgotBtn) {
      forgotBtn.addEventListener('click', handlePasswordReset);
    }
    const btn = slot.querySelector('#apex-g-signin');
    if (btn) btn.onclick = handleGoogleSignIn;
  }

  async function handleEmailAuth(action) {
    const emailEl = document.getElementById('apex-auth-email');
    const passEl = document.getElementById('apex-auth-password');
    const email = String(emailEl ? emailEl.value : state.authEmailDraft || '').trim();
    const password = String(passEl ? passEl.value : '');
    state.authEmailDraft = email;

    if (!email) {
      state.authError = 'Ingresa tu correo electrónico.';
      renderGoogleSlot();
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      state.authError = 'El correo electrónico no es válido.';
      renderGoogleSlot();
      return;
    }
    if (!password) {
      state.authError = 'Ingresa tu contraseña.';
      renderGoogleSlot();
      return;
    }
    if (action === 'signup' && password.length < 6) {
      state.authError = 'La contraseña debe tener al menos 6 caracteres.';
      renderGoogleSlot();
      return;
    }

    const fb = window.__APEX_FIREBASE__;
    if (!fb || !fb.isAvailable()) {
      state.authError = 'Firebase no está disponible en este momento.';
      renderGoogleSlot();
      return;
    }

    state.googleBusy = true;
    state.authAction = action;
    state.authError = '';
    state.authNotice = '';
    renderGoogleSlot();
    try {
      if (action === 'signup') {
        const res = await fb.createAccountWithEmail(email, password, state.records);
        state.authNotice = res?.verificationSent
          ? 'Te enviamos un correo de verificación para activar el guardado en la nube.'
          : '';
        showToast('Cuenta creada correctamente.');
      } else {
        await fb.signInWithEmail(email, password, state.records);
        showToast('Sesión iniciada. Bienvenido de nuevo.');
      }
      state.authError = '';
    } catch (err) {
      state.authError = translateFirebaseAuthError(err);
    } finally {
      state.googleBusy = false;
      state.authAction = '';
      renderGoogleSlot();
    }
  }

  async function handlePasswordReset() {
    const emailEl = document.getElementById('apex-auth-email');
    const email = String(emailEl ? emailEl.value : state.authEmailDraft || '').trim();
    state.authEmailDraft = email;

    if (!email) {
      state.authError = 'Escribe tu correo electrónico para recuperar tu contraseña.';
      state.authNotice = '';
      renderGoogleSlot();
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      state.authError = 'El correo electrónico no es válido.';
      state.authNotice = '';
      renderGoogleSlot();
      return;
    }

    const fb = window.__APEX_FIREBASE__;
    if (!fb || !fb.isAvailable() || typeof fb.sendPasswordReset !== 'function') {
      state.authError = 'Firebase no está disponible en este momento.';
      state.authNotice = '';
      renderGoogleSlot();
      return;
    }

    state.googleBusy = true;
    state.authAction = 'reset';
    state.authError = '';
    state.authNotice = '';
    renderGoogleSlot();
    try {
      await fb.sendPasswordReset(email);
      state.authNotice = `Se envió el correo de recuperación a ${email}. Revisa tu bandeja de entrada o spam.`;
      showToast('Correo de recuperación enviado.');
    } catch (err) {
      state.authError = translateFirebaseAuthError(err);
    } finally {
      state.googleBusy = false;
      state.authAction = '';
      renderGoogleSlot();
    }
  }

  async function handleResendVerification() {
    const fb = window.__APEX_FIREBASE__;
    if (!fb || typeof fb.resendVerificationEmail !== 'function') return;
    try {
      await fb.resendVerificationEmail();
      state.authNotice = 'Correo de verificación reenviado. Revisa tu bandeja de entrada.';
      renderGoogleSlot();
    } catch (err) {
      showToast(translateFirebaseAuthError(err));
    }
  }

  async function handleGoogleSignIn() {
    const fb = window.__APEX_FIREBASE__;
    if (!fb || !fb.isAvailable()) {
      state.authError = 'El acceso con Google no está disponible en este momento.';
      renderGoogleSlot();
      return;
    }
    state.googleBusy = true;
    state.authAction = 'google';
    state.authError = '';
    state.authNotice = '';
    renderGoogleSlot();
    try {
      await fb.signInWithGoogle(state.records);
      showToast('Cuenta de Google vinculada. Tus récords se guardarán siempre.');
    } catch (err) {
      state.authError = translateFirebaseAuthError(err);
    } finally {
      state.googleBusy = false;
      state.authAction = '';
      renderGoogleSlot();
    }
  }

  async function handleGoogleSignOut() {
    const fb = window.__APEX_FIREBASE__;
    if (!fb) return;
    try {
      await fb.signOutGoogle();
      state.authError = '';
      state.authNotice = '';
      showToast('Sesión cerrada.');
    } catch {
      showToast('No se pudo cerrar sesión.');
    }
  }

  function updateHomeModeButtons() {
    document.querySelectorAll('.apex-mode-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-mode') === state.controlMode);
    });
  }

  function updateHomeStats() {
    const r = document.getElementById('apex-stat-races');
    const w = document.getElementById('apex-stat-wins');
    const b = document.getElementById('apex-stat-best');
    if (r) r.textContent = String(state.records.races || 0);
    if (w) w.textContent = String(state.records.wins || 0);
    if (b) b.textContent = fmtTime(state.records.bestLapMs);
  }

  let landscapeBypass = false;
  let pendingOnlineRoom = null;

  function isPortrait() {
    if (landscapeBypass) return false;
    const orientType = screen.orientation?.type || '';
    if (orientType.startsWith('landscape') && window.innerWidth >= window.innerHeight * 0.85) {
      return false;
    }
    const active = document.activeElement;
    const typing = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT');
    if (typing && orientType.startsWith('landscape')) return false;
    return window.innerHeight > window.innerWidth;
  }

  async function forceLandscapeMode() {
    const docEl = document.documentElement;
    const reqFs =
      docEl.requestFullscreen ||
      docEl.webkitRequestFullscreen ||
      docEl.msRequestFullscreen;

    if (!document.fullscreenElement && !document.webkitFullscreenElement && reqFs) {
      try {
        const res = reqFs.call(docEl, { navigationUI: 'hide' });
        if (res && typeof res.then === 'function') await res;
      } catch {
        try {
          const res2 = reqFs.call(docEl);
          if (res2 && typeof res2.then === 'function') await res2;
        } catch {}
      }
    }

    let locked = false;
    const orient = screen.orientation;
    if (orient && typeof orient.lock === 'function') {
      for (const mode of ['landscape', 'landscape-primary', 'landscape-secondary']) {
        try {
          await orient.lock(mode);
          locked = true;
          break;
        } catch {}
      }
    }

    // Also notify the browser resize & Three.js engine after the rotation settles
    const settle = () => {
      updateLandscapeGate();
      const eng = getEngine();
      try { eng?.handleResize?.(); } catch {}
    };
    settle();
    setTimeout(settle, 150);
    setTimeout(settle, 420);
    setTimeout(settle, 850);

    return locked;
  }

  function buildLandscapeGate() {
    if (document.getElementById('apex-landscape-gate')) return;
    const gate = document.createElement('div');
    gate.id = 'apex-landscape-gate';
    gate.setAttribute('role', 'dialog');
    gate.setAttribute('aria-modal', 'true');
    gate.innerHTML = `
      <div class="apex-rotate-icon">
        <svg class="apex-rotate-svg" viewBox="0 0 64 64" fill="none" stroke="#facc15" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="20" y="8" width="24" height="48" rx="5" fill="rgba(255,255,255,0.06)"/>
          <line x1="29" y1="49" x2="35" y2="49"/>
          <path d="M12 28c-3-8 1-16 8-19" stroke="#f87171"/>
          <polyline points="8,24 12,29 17,25" stroke="#f87171"/>
        </svg>
      </div>
      <div class="apex-font-display" style="font-size:clamp(22px,5.6vw,32px);font-weight:700;font-style:italic;letter-spacing:0.04em;color:#fff;text-transform:uppercase">
        Pon tu pantalla en horizontal
      </div>
      <div style="max-width:340px;font-size:13px;line-height:1.45;color:#cbd5e1">
        Pulsa el botón para girar la pantalla automáticamente a <strong>modo horizontal</strong> sin activar la rotación del celular.
      </div>
      <button type="button" id="apex-force-landscape-btn" class="apex-btn apex-btn-primary" style="padding:12px 22px;font-size:14px;margin-top:2px">
        ACTIVAR MODO HORIZONTAL
      </button>
      <div id="apex-landscape-status" style="max-width:320px;font-size:12px;line-height:1.35;color:#94a3b8;min-height:16px"></div>
      <button type="button" id="apex-bypass-landscape-btn" class="apex-btn" style="display:none;padding:8px 16px;font-size:12px;background:#172030;border-color:rgba(255,255,255,0.2);color:#e2e8f0">
        Continuar de todos modos
      </button>
    `;
    document.body.appendChild(gate);
    const btn = gate.querySelector('#apex-force-landscape-btn');
    const status = gate.querySelector('#apex-landscape-status');
    const bypassBtn = gate.querySelector('#apex-bypass-landscape-btn');

    btn.addEventListener('click', async () => {
      btn.disabled = true;
      status.textContent = 'Activando pantalla horizontal...';
      const locked = await forceLandscapeMode();
      btn.disabled = false;
      setTimeout(() => {
        if (isPortrait()) {
          status.textContent = locked
            ? 'Pantalla bloqueada en horizontal. Si aún no gira, pulsa Continuar.'
            : 'Este navegador no permite girar la pantalla automáticamente (iOS/vista previa). Puedes girar el celular o continuar.';
          bypassBtn.style.display = 'inline-flex';
        } else {
          status.textContent = '';
          bypassBtn.style.display = 'none';
        }
      }, 480);
    });

    bypassBtn.addEventListener('click', () => {
      landscapeBypass = true;
      updateLandscapeGate();
      const eng = getEngine();
      try { eng?.handleResize?.(); } catch {}
    });

    updateLandscapeGate();
  }

  function updateLandscapeGate() {
    const gate = document.getElementById('apex-landscape-gate');
    if (!gate) return;
    if (window.innerWidth > window.innerHeight) {
      landscapeBypass = false;
    }
    const portrait = isPortrait();
    gate.classList.toggle('open', portrait);
    if (portrait) {
      const eng = getEngine();
      if (eng?.touchControls) {
        eng.touchControls.left = false;
        eng.touchControls.right = false;
        eng.touchControls.throttle = false;
        eng.touchControls.brake = false;
        eng.touchControls.steerAnalog = 0;
      }
    } else if (pendingOnlineRoom) {
      const nextRoom = pendingOnlineRoom;
      pendingOnlineRoom = null;
      startOnlineSessionFromRoom(nextRoom);
    }
  }

  function hideHomeScreen() {
    const el = document.getElementById('pantalla-usuario');
    if (el) el.style.display = 'none';
    const bar = document.getElementById('apex-topbar');
    if (bar) bar.style.display = 'none';
  }

  function enterGame() {
    if (isPortrait()) {
      updateLandscapeGate();
      return;
    }
    const inp = document.getElementById('apex-pilot-input');
    if (inp) syncPilotToEngine(inp.value);
    hideHomeScreen();
    if (state.controlMode === 'tilt') enableTilt();
    loadPilotRecords(state.pilotName);
    const eng = getEngine();
    if (eng?.audio?.unlock) eng.audio.unlock();
  }

  // Top utility bar (always available in menu/race)
  function buildTopBar() {
    if (document.getElementById('apex-topbar')) return;
    const bar = document.createElement('div');
    bar.id = 'apex-topbar';
    document.body.appendChild(bar);
    refreshTopBar();
  }

  function refreshTopBar() {
    const bar = document.getElementById('apex-topbar');
    if (!bar) return;
    const modeLabel = state.controlMode === 'arrows' ? '← →' : state.controlMode === 'wheel' ? 'VOLANTE' : 'GIRO';
    const customBtn = state.customTracks.length
      ? `<button type="button" class="apex-chip-btn" id="apex-tb-custom">PISTAS (${state.customTracks.length})</button>`
      : '';
    const roomBadge = state.onlineRoom
      ? `<button type="button" class="apex-chip-btn online" id="apex-tb-online">SALA ${escapeHtml(state.onlineRoom.code)} (${state.onlineRoom.players?.length || 1})</button>`
      : `<button type="button" class="apex-chip-btn online" id="apex-tb-online">ONLINE</button>`;
    const googleChip = state.googleUser
      ? `<button type="button" class="apex-chip-btn google" id="apex-tb-google" title="Ver historial en la nube">● NUBE</button>`
      : `<button type="button" class="apex-chip-btn" id="apex-tb-google" title="Entrar con Google para guardar siempre">GOOGLE</button>`;
    bar.innerHTML = `
      <button type="button" class="apex-chip-btn" id="apex-tb-home" title="Cambiar piloto / stats">${escapeHtml(state.pilotName)} · ${fmtTime(state.records.bestLapMs)}</button>
      ${googleChip}
      <button type="button" class="apex-chip-btn" id="apex-tb-mode" title="Cambiar modo de conducción">${modeLabel}</button>
      ${customBtn}
      ${roomBadge}
      <button type="button" class="apex-chip-btn accent" id="apex-tb-creator">CREADOR</button>
    `;
    bar.querySelector('#apex-tb-home').onclick = () => {
      const scr = document.getElementById('pantalla-usuario');
      if (scr) {
        updateHomeStats();
        updateHomeModeButtons();
        renderGoogleSlot();
        scr.style.display = 'flex';
      }
    };
    bar.querySelector('#apex-tb-google').onclick = () => {
      if (state.googleUser) openHistoryModal();
      else handleGoogleSignIn();
    };
    bar.querySelector('#apex-tb-mode').onclick = () => {
      const order = ['arrows', 'wheel', 'tilt'];
      const next = order[(order.indexOf(state.controlMode) + 1) % order.length];
      setControlMode(next);
      showToast(`Conducción: ${next === 'arrows' ? 'Flechas' : next === 'wheel' ? 'Volante' : 'Girar celular'}`);
    };
    const cb = bar.querySelector('#apex-tb-custom');
    if (cb) cb.onclick = openCustomTracksModal;
    bar.querySelector('#apex-tb-online').onclick = openOnlineModal;
    bar.querySelector('#apex-tb-creator').onclick = openCreatorModal;
  }

  // Dynamic driving controls HUD (left switches mode, right ALWAYS has FRENO / GAS)
  function buildDriveHud() {
    if (document.getElementById('apex-drive-hud')) return;
    const hud = document.createElement('div');
    hud.id = 'apex-drive-hud';
    document.body.appendChild(hud);
    renderDriveHud();
  }

  function renderDriveHud() {
    const hud = document.getElementById('apex-drive-hud');
    if (!hud) return;

    let leftHtml = '';
    if (state.controlMode === 'arrows') {
      leftHtml = `
        <button type="button" class="apex-arrow-btn" id="apex-btn-left" aria-label="Izquierda">←</button>
        <button type="button" class="apex-arrow-btn" id="apex-btn-right" aria-label="Derecha">→</button>
      `;
    } else if (state.controlMode === 'wheel') {
      leftHtml = `
        <svg id="apex-wheel" viewBox="0 0 120 120" aria-label="Volante">
          <circle cx="60" cy="60" r="50" fill="rgba(11,14,20,0.68)" stroke="#1e293b" stroke-width="14"/>
          <circle cx="60" cy="60" r="50" fill="none" stroke="#94a3b8" stroke-width="2" stroke-dasharray="14 6"/>
          <rect x="55" y="6" width="10" height="12" rx="3" fill="#dc2626"/>
          <line x1="60" y1="60" x2="60" y2="108" stroke="#334155" stroke-width="11" stroke-linecap="round"/>
          <line x1="14" y1="54" x2="106" y2="54" stroke="#334155" stroke-width="11" stroke-linecap="round"/>
          <circle cx="60" cy="60" r="14" fill="#dc2626" stroke="#facc15" stroke-width="2.5"/>
          <text x="60" y="64" text-anchor="middle" fill="#fff" font-size="9" font-family="Chakra Petch" font-weight="700">AK</text>
        </svg>
      `;
    } else {
      leftHtml = `
        <div class="apex-tilt-box">
          <div style="font-size:10px;font-weight:700;color:#cbd5e1;letter-spacing:0.08em">GIROSCOPIO</div>
          <div class="apex-tilt-track"><div id="apex-tilt-dot"></div></div>
          <button type="button" id="apex-tilt-cal" class="apex-chip-btn" style="padding:3px 9px;font-size:10px">CALIBRAR</button>
        </div>
      `;
    }

    hud.innerHTML = `
      <div class="apex-ctrl-left">${leftHtml}</div>
      <div class="apex-ctrl-right">
        <button type="button" class="apex-pedal-btn apex-pedal-brake" id="apex-btn-brake">FRENO</button>
        <button type="button" class="apex-pedal-btn apex-pedal-gas" id="apex-btn-gas">GAS</button>
      </div>
    `;

    // Right-side pedals (ALWAYS present in all 3 modes)
    bindHoldButton(hud.querySelector('#apex-btn-brake'), (v) => {
      const eng = getEngine();
      if (eng?.touchControls) eng.touchControls.brake = v;
    });
    bindHoldButton(hud.querySelector('#apex-btn-gas'), (v) => {
      const eng = getEngine();
      if (eng?.touchControls) eng.touchControls.throttle = v;
    });

    if (state.controlMode === 'arrows') {
      bindHoldButton(hud.querySelector('#apex-btn-left'), (v) => {
        const eng = getEngine();
        if (eng?.touchControls) {
          eng.touchControls.left = v;
          eng.touchControls.steerAnalog = 0;
        }
      });
      bindHoldButton(hud.querySelector('#apex-btn-right'), (v) => {
        const eng = getEngine();
        if (eng?.touchControls) {
          eng.touchControls.right = v;
          eng.touchControls.steerAnalog = 0;
        }
      });
    } else if (state.controlMode === 'wheel') {
      bindSteeringWheel(hud.querySelector('#apex-wheel'));
    } else {
      const cal = hud.querySelector('#apex-tilt-cal');
      if (cal) cal.onclick = () => { state.tiltZero = null; enableTilt(); };
    }
  }

  function bindHoldButton(btn, cb) {
    if (!btn) return;
    const on = (e) => { e.preventDefault(); btn.classList.add('pressed'); cb(true); };
    const off = (e) => { e.preventDefault(); btn.classList.remove('pressed'); cb(false); };
    btn.addEventListener('pointerdown', on);
    btn.addEventListener('pointerup', off);
    btn.addEventListener('pointercancel', off);
    btn.addEventListener('pointerleave', off);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  function bindSteeringWheel(wheel) {
    if (!wheel) return;
    let centerX = 0, startX = 0;
    const updateAngle = (clientX) => {
      const dx = clientX - startX;
      const steer = Math.max(-1, Math.min(1, dx / 58));
      state.wheelAngle = steer * 105;
      wheel.style.transform = `rotate(${state.wheelAngle.toFixed(1)}deg)`;
      const eng = getEngine();
      if (eng?.touchControls) {
        eng.touchControls.steerAnalog = steer;
        eng.touchControls.left = steer < -0.25;
        eng.touchControls.right = steer > 0.25;
      }
    };
    const release = (e) => {
      if (state.wheelPointerId !== null && e?.pointerId !== undefined && e.pointerId !== state.wheelPointerId) return;
      if (e?.pointerId !== undefined) {
        try { wheel.releasePointerCapture?.(e.pointerId); } catch {}
      }
      state.wheelPointerId = null;
      state.wheelAngle = 0;
      wheel.style.transition = 'transform 0.14s ease-out';
      wheel.style.transform = 'rotate(0deg)';
      const eng = getEngine();
      if (eng?.touchControls) {
        eng.touchControls.steerAnalog = 0;
        eng.touchControls.left = false;
        eng.touchControls.right = false;
      }
    };
    wheel.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      state.wheelPointerId = e.pointerId;
      wheel.setPointerCapture?.(e.pointerId);
      wheel.style.transition = 'none';
      const rect = wheel.getBoundingClientRect();
      centerX = rect.left + rect.width * 0.5;
      startX = centerX;
      updateAngle(e.clientX);
    });
    wheel.addEventListener('pointermove', (e) => {
      if (state.wheelPointerId !== e.pointerId) return;
      e.preventDefault();
      updateAngle(e.clientX);
    });
    wheel.addEventListener('pointerup', release);
    wheel.addEventListener('pointercancel', release);
  }

  // Modal helpers
  function getModalBackdrop() {
    let bd = document.getElementById('apex-modal-backdrop');
    if (!bd) {
      bd = document.createElement('div');
      bd.id = 'apex-modal-backdrop';
      document.body.appendChild(bd);
    }
    return bd;
  }

  function closeModal() {
    state.openModal = null;
    const bd = getModalBackdrop();
    bd.classList.remove('open');
    bd.innerHTML = '';
  }

  // Cloud Race History Modal (permanent Firestore records for Google account)
  async function openHistoryModal() {
    state.openModal = 'history';
    const bd = getModalBackdrop();
    bd.classList.add('open');
    const fb = window.__APEX_FIREBASE__;
    if (fb && fb.getUser && fb.getUser()) {
      try {
        state.googleHistory = await fb.refreshHistory();
      } catch {}
    }
    const tracks = getAllTracks();
    const trackName = (id) => {
      const found = tracks.find((t) => t.id === id);
      return found ? (found.shortName || found.name) : id;
    };
    const circuitEntries = Object.entries(state.googleCircuitRecords || {});
    const bestCircuitsHtml = circuitEntries.length
      ? circuitEntries
          .sort((a, b) => a[1] - b[1])
          .map(([cid, ms]) => `
            <div class="apex-hist-row">
              <strong>${escapeHtml(trackName(cid))}</strong>
              <span class="apex-font-mono" style="color:#facc15;font-weight:700">${fmtTime(ms)}</span>
            </div>
          `)
          .join('')
      : `<div style="font-size:12px;color:#64748b">Aún no tienes vueltas rápidas guardadas en circuitos.</div>`;

    const historyHtml = (state.googleHistory || []).length
      ? state.googleHistory
          .map((h) => {
            const dt = new Date(h.createdAtMs || Date.now());
            const dateStr = isNaN(dt.getTime()) ? '' : dt.toLocaleDateString('es', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
            const badge = h.isRace
              ? `<span style="color:${h.position === 1 ? '#facc15' : '#cbd5e1'};font-weight:700">${h.position > 0 ? 'P' + h.position : 'Carrera'}</span>`
              : `<span style="color:#4ade80;font-weight:700">Vuelta</span>`;
            return `
              <div class="apex-hist-row">
                <div>
                  <div style="font-weight:700;color:#fff">${escapeHtml(trackName(h.circuitId))} · ${badge}</div>
                  <div style="font-size:10.5px;color:#94a3b8">${escapeHtml(dateStr)}</div>
                </div>
                <span class="apex-font-mono" style="color:#f8fafc;font-weight:700">${h.lapMs >= 5000 ? fmtTime(h.lapMs) : '--:--.---'}</span>
              </div>
            `;
          })
          .join('')
      : `<div style="font-size:12px;color:#64748b">Corre una vuelta o carrera para registrarla aquí para siempre.</div>`;

    bd.innerHTML = `
      <div class="apex-modal apex-font-sans" style="max-width:540px">
        <div class="apex-modal-hdr">
          <div>
            <div class="apex-font-display" style="font-size:21px;font-weight:700;color:#4ade80">HISTORIAL EN LA NUBE</div>
            <div style="font-size:11px;color:#94a3b8">${escapeHtml(state.googleUser?.email || '')}</div>
          </div>
          <div style="display:flex;gap:6px">
            <button type="button" class="apex-tool-btn" id="apex-h-out">Cerrar sesión</button>
            <button type="button" class="apex-tool-btn" id="apex-m-close">Cerrar</button>
          </div>
        </div>
        <div class="apex-stats-row" style="margin-top:0">
          <div class="apex-stat-box"><div class="apex-stat-lbl">Carreras</div><div class="apex-stat-val">${state.records.races || 0}</div></div>
          <div class="apex-stat-box"><div class="apex-stat-lbl">Victorias</div><div class="apex-stat-val">${state.records.wins || 0}</div></div>
          <div class="apex-stat-box"><div class="apex-stat-lbl">Mejor Global</div><div class="apex-stat-val" style="color:#facc15">${fmtTime(state.records.bestLapMs)}</div></div>
        </div>
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#94a3b8;margin:10px 0 6px">Mejores vueltas por circuito</div>
        ${bestCircuitsHtml}
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#94a3b8;margin:14px 0 6px">Últimos registros guardados</div>
        ${historyHtml}
      </div>
    `;
    bd.querySelector('#apex-m-close').onclick = closeModal;
    bd.querySelector('#apex-h-out').onclick = async () => {
      await handleGoogleSignOut();
      closeModal();
    };
  }

  // Custom Tracks Quick Picker Modal
  function openCustomTracksModal() {
    state.openModal = 'customTracks';
    const bd = getModalBackdrop();
    bd.classList.add('open');
    const listHtml = state.customTracks.length
      ? state.customTracks.map((t) => `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;background:#141b28;border:1px solid rgba(255,255,255,0.1);border-radius:12px;padding:10px 12px;margin-bottom:8px">
          <div>
            <div style="font-weight:700;color:#fff">${escapeHtml(t.name)}</div>
            <div style="font-size:11px;color:#94a3b8">${t.lengthMeters} m · Ancho ${t.trackWidth} m ${t.hasBridge ? '· Puente/Túnel' : ''}</div>
          </div>
          <div style="display:flex;gap:6px">
            <button type="button" class="apex-btn apex-btn-primary" style="padding:7px 12px;font-size:12px" data-play="${escapeHtml(t.id)}">CORRER</button>
          </div>
        </div>
      `).join('')
      : `<div style="color:#94a3b8;font-size:13px">Aún no hay pistas creadas.</div>`;
    bd.innerHTML = `
      <div class="apex-modal apex-font-sans" style="max-width:520px">
        <div class="apex-modal-hdr">
          <div class="apex-font-display" style="font-size:20px;font-weight:700">PISTAS CREADAS</div>
          <button type="button" class="apex-tool-btn" id="apex-m-close">Cerrar</button>
        </div>
        ${listHtml}
      </div>
    `;
    bd.querySelector('#apex-m-close').onclick = closeModal;
    bd.querySelectorAll('[data-play]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-play');
        closeModal();
        launchTrackLocal(id, 'race');
      };
    });
  }

  function launchTrackLocal(circuitId, mode = 'race') {
    if (isPortrait()) {
      updateLandscapeGate();
      return;
    }
    const eng = getEngine();
    if (!eng) {
      showToast('El motor 3D aún se está cargando...');
      return;
    }
    hideHomeScreen();
    const base = { ...(eng.settings || {}) };
    base.circuitId = circuitId;
    base.mode = mode === 'practice' ? 'timeTrial' : 'race';
    base.laps = base.laps || 3;
    base.aiCount = mode === 'practice' ? 0 : (base.aiCount || 5);
    base.useQualifying = false;
    eng.pilotName = state.pilotName;
    eng.startRace(base);
    showToast(`Cargando ${circuitId}...`);
  }

  // Creator Mode (Server-side Email + Password Login + Interactive Track Builder + Download HTML)
  async function checkCreatorSession() {
    try {
      const headers = state.creatorToken ? { Authorization: `Bearer ${state.creatorToken}` } : {};
      const res = await fetch('/api/creator/me', { headers, credentials: 'include' });
      const data = await res.json();
      if (data.authenticated) {
        state.creatorEmail = data.email || '';
        return true;
      }
      state.creatorEmail = '';
      return false;
    } catch {
      return false;
    }
  }

  async function openCreatorModal() {
    state.openModal = 'creator';
    const bd = getModalBackdrop();
    bd.classList.add('open');
    const isAuth = await checkCreatorSession();
    if (!isAuth) {
      renderCreatorLogin(bd);
    } else {
      renderCreatorEditor(bd);
    }
  }

  function renderCreatorLogin(bd) {
    bd.innerHTML = `
      <div class="apex-modal apex-font-sans" style="max-width:430px">
        <div class="apex-modal-hdr">
          <div class="apex-font-display" style="font-size:21px;font-weight:700;color:#facc15">MODO CREADOR</div>
          <button type="button" class="apex-tool-btn" id="apex-m-close">Cerrar</button>
        </div>
        <div style="font-size:13px;color:#cbd5e1;margin-bottom:12px">Acceso exclusivo del creador para diseñar pistas nuevas y descargar el HTML del juego.</div>
        <label style="font-size:11px;color:#94a3b8;font-weight:700;text-transform:uppercase">Correo de creador</label>
        <input id="apex-c-email" type="email" class="apex-input" style="margin:4px 0 10px" placeholder="correo@ejemplo.com" autocomplete="username" />
        <label style="font-size:11px;color:#94a3b8;font-weight:700;text-transform:uppercase">Contraseña</label>
        <input id="apex-c-pass" type="password" class="apex-input" style="margin:4px 0 12px" placeholder="••••••••••••" autocomplete="current-password" />
        <div id="apex-c-err" style="color:#f87171;font-size:12px;margin-bottom:8px;min-height:16px"></div>
        <button id="apex-c-login" type="button" class="apex-btn apex-btn-amber" style="width:100%;padding:12px;font-size:15px">INICIAR SESIÓN</button>
      </div>
    `;
    bd.querySelector('#apex-m-close').onclick = closeModal;
    const submit = async () => {
      const email = bd.querySelector('#apex-c-email').value.trim();
      const password = bd.querySelector('#apex-c-pass').value;
      const err = bd.querySelector('#apex-c-err');
      err.textContent = '';
      try {
        const res = await fetch('/api/creator/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ email, password }),
        });
        const data = await res.json();
        if (!res.ok) {
          err.textContent = data.error || 'Credenciales incorrectas.';
          return;
        }
        state.creatorToken = data.token || '';
        state.creatorEmail = data.email || email;
        sessionStorage.setItem(STORAGE_CREATOR_TOKEN, state.creatorToken);
        renderCreatorEditor(bd);
      } catch {
        err.textContent = 'No se pudo conectar con el servidor.';
      }
    };
    bd.querySelector('#apex-c-login').onclick = submit;
    bd.querySelector('#apex-c-pass').addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  }

  async function downloadGameHtml(bd) {
    const dlBtn = bd?.querySelector('#apex-c-dl');
    const fbBar = bd?.querySelector('#apex-dl-fallback');
    if (dlBtn) {
      dlBtn.disabled = true;
      dlBtn.textContent = 'GENERANDO...';
    }
    try {
      const headers = state.creatorToken ? { Authorization: `Bearer ${state.creatorToken}` } : {};
      const res = await fetch('/api/download-game', { headers, credentials: 'include', cache: 'no-store' });
      if (res.status === 401) {
        state.creatorToken = '';
        sessionStorage.removeItem(STORAGE_CREATOR_TOKEN);
        if (bd) renderCreatorLogin(bd);
        showToast('Tu sesión de creador expiró. Vuelve a iniciar sesión para descargar.');
        return;
      }
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        showToast(d.error || 'No se pudo descargar el HTML.');
        return;
      }
      const htmlText = await res.text();
      const blob = new Blob([htmlText], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'apex-karting-3d.html';
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);

      if (fbBar) {
        const directHref = state.creatorToken
          ? `/api/download-game?token=${encodeURIComponent(state.creatorToken)}`
          : '/api/download-game';
        fbBar.style.display = 'flex';
        fbBar.innerHTML = `
          <span style="font-size:12px;color:#cbd5e1">Archivo listo (${(blob.size / 1048576).toFixed(2)} MB).</span>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <a href="${url}" download="apex-karting-3d.html" class="apex-tool-btn" style="text-decoration:none;color:#4ade80;border-color:rgba(74,222,128,0.5)">Guardar copia</a>
            <a href="${directHref}" target="_blank" rel="noopener" download="apex-karting-3d.html" class="apex-tool-btn" style="text-decoration:none;color:#facc15;border-color:rgba(250,204,21,0.5)">Descarga directa</a>
          </div>
        `;
      }
      showToast('Descarga lista: apex-karting-3d.html');
    } catch {
      if (fbBar) {
        const directHref = state.creatorToken
          ? `/api/download-game?token=${encodeURIComponent(state.creatorToken)}`
          : '/api/download-game';
        fbBar.style.display = 'flex';
        fbBar.innerHTML = `
          <span style="font-size:12px;color:#fca5a5">Descarga automática bloqueada.</span>
          <a href="${directHref}" target="_blank" rel="noopener" download="apex-karting-3d.html" class="apex-tool-btn" style="text-decoration:none;color:#facc15;border-color:rgba(250,204,21,0.5)">Abrir descarga directa</a>
        `;
      }
      showToast('Error al descargar el HTML.');
    } finally {
      if (dlBtn) {
        dlBtn.disabled = false;
        dlBtn.textContent = 'DESCARGAR HTML';
      }
    }
  }

  function renderCreatorEditor(bd) {
    const ed = {
      tool: 'road', // road | bridge | tunnel | tire | tree | grandstand | light | tireStack
      points: [],
      bridges: new Set(),
      tunnels: new Set(),
      tires: new Set(),
      props: [],
    };

    const existingHtml = () => state.customTracks.length
      ? state.customTracks.map((t) => `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:9px;background:#141b28;border:1px solid rgba(255,255,255,0.08);margin-bottom:6px;font-size:12px">
            <span><strong>${escapeHtml(t.name)}</strong> <span style="color:#94a3b8">(${t.lengthMeters} m)</span></span>
            <div style="display:flex;gap:6px">
              <button type="button" class="apex-tool-btn" data-ed-play="${escapeHtml(t.id)}">Jugar</button>
              <button type="button" class="apex-tool-btn" style="color:#fca5a5" data-ed-del="${escapeHtml(t.id)}">Borrar</button>
            </div>
          </div>
        `).join('')
      : `<div style="font-size:12px;color:#64748b">Todavía no has publicado pistas propias.</div>`;

    bd.innerHTML = `
      <div class="apex-modal apex-font-sans">
        <div class="apex-modal-hdr">
          <div>
            <div class="apex-font-display" style="font-size:21px;font-weight:700;color:#facc15">CREADOR DE PISTAS</div>
            <div style="font-size:11px;color:#94a3b8">Sesión: ${escapeHtml(state.creatorEmail)}</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="apex-btn apex-btn-green" id="apex-c-dl" style="padding:7px 12px;font-size:12px">DESCARGAR HTML</button>
            <button type="button" class="apex-tool-btn" id="apex-c-logout">Salir</button>
            <button type="button" class="apex-tool-btn" id="apex-m-close">Cerrar</button>
          </div>
        </div>
        <div id="apex-dl-fallback" style="display:none;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;background:rgba(22,163,74,0.12);border:1px solid rgba(74,222,128,0.38);border-radius:10px;padding:8px 10px;margin-bottom:10px"></div>

        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
          <button type="button" class="apex-tool-btn active" data-tool="road">Pavimento</button>
          <button type="button" class="apex-tool-btn" data-tool="bridge">Puente</button>
          <button type="button" class="apex-tool-btn" data-tool="tunnel">Túnel</button>
          <button type="button" class="apex-tool-btn" data-tool="tire">Neumáticos</button>
          <button type="button" class="apex-tool-btn" data-tool="tree">Árbol</button>
          <button type="button" class="apex-tool-btn" data-tool="grandstand">Grada</button>
          <button type="button" class="apex-tool-btn" data-tool="light">Luz</button>
          <button type="button" class="apex-tool-btn" data-tool="tireStack">Pila</button>
        </div>

        <canvas id="apex-ed-canvas" width="760" height="390" style="width:100%;height:auto;border-radius:12px;border:1px solid rgba(255,255,255,0.16);background:#1b281c;cursor:crosshair;touch-action:none"></canvas>
        <div id="apex-ed-hint" style="font-size:11px;color:#94a3b8;margin:6px 0 10px">Haz clic en el mapa para trazar puntos de pavimento. El primer punto será la línea de Salida/Meta.</div>

        <div style="display:grid;grid-template-columns:2fr 1fr 1fr 1fr;gap:8px;margin-bottom:10px">
          <input id="apex-ed-name" class="apex-input" placeholder="Nombre de la pista (ej. Costa Verde)" maxlength="26" />
          <input id="apex-ed-width" type="number" class="apex-input" min="7.6" max="12" step="0.2" value="9.2" title="Ancho (m)" />
          <input id="apex-ed-kerb" type="color" class="apex-input" style="padding:4px" value="#e11d48" title="Color pianitos" />
          <input id="apex-ed-bar" type="color" class="apex-input" style="padding:4px" value="#16a34a" title="Color barreras" />
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
          <button type="button" class="apex-tool-btn" id="apex-ed-undo">Deshacer</button>
          <button type="button" class="apex-tool-btn" id="apex-ed-clear">Limpiar</button>
          <button type="button" class="apex-tool-btn" id="apex-ed-sample">Plantilla rápida</button>
          <button type="button" class="apex-btn apex-btn-primary" id="apex-ed-save" style="margin-left:auto;padding:9px 18px;font-size:14px">GUARDAR Y AGREGAR AL JUEGO</button>
        </div>

        <div style="border-top:1px solid rgba(255,255,255,0.08);padding-top:10px">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#94a3b8;margin-bottom:6px">Pistas creadas publicadas</div>
          <div id="apex-ed-list">${existingHtml()}</div>
        </div>
      </div>
    `;

    const canvas = bd.querySelector('#apex-ed-canvas');
    const ctx = canvas.getContext('2d');
    const WORLD = 140; // [-140..140] m

    const toWorld = (cx, cy) => [
      Number(((cx / canvas.width - 0.5) * WORLD * 2).toFixed(1)),
      Number(((cy / canvas.height - 0.5) * WORLD * 1.45).toFixed(1)),
    ];
    const toCanvas = (x, z) => [
      (x / (WORLD * 2) + 0.5) * canvas.width,
      (z / (WORLD * 1.45) + 0.5) * canvas.height,
    ];

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // Grid
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      for (let x = 0; x < canvas.width; x += 38) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke(); }
      for (let y = 0; y < canvas.height; y += 38) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke(); }

      // Track ribbon
      if (ed.points.length >= 2) {
        ctx.beginPath();
        ed.points.forEach(([x, z], i) => {
          const [cx, cy] = toCanvas(x, z);
          if (i === 0) ctx.moveTo(cx, cy);
          else ctx.lineTo(cx, cy);
        });
        if (ed.points.length >= 3) ctx.closePath();
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 22;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke();

        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Highlight bridge / tunnel / tire points
      ed.points.forEach(([x, z], i) => {
        const [cx, cy] = toCanvas(x, z);
        if (ed.bridges.has(i)) {
          ctx.fillStyle = '#facc15';
          ctx.beginPath(); ctx.arc(cx, cy, 13, 0, Math.PI * 2); ctx.fill();
        } else if (ed.tunnels.has(i)) {
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath(); ctx.arc(cx, cy, 13, 0, Math.PI * 2); ctx.fill();
        } else if (ed.tires.has(i)) {
          ctx.fillStyle = '#ef4444';
          ctx.beginPath(); ctx.arc(cx, cy, 11, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = i === 0 ? '#ffffff' : '#22c55e';
        ctx.beginPath(); ctx.arc(cx, cy, i === 0 ? 7 : 5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(i === 0 ? 'S' : String(i), cx, cy);
      });

      // Props
      for (const p of ed.props) {
        const [cx, cy] = toCanvas(p.x, p.z);
        ctx.fillStyle = p.type === 'tree' ? '#16a34a' : p.type === 'grandstand' ? '#f59e0b' : p.type === 'light' ? '#fef08a' : '#f43f5e';
        ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.fill();
      }
    };

    const nearestIdx = (wx, wz) => {
      let best = -1, bestD = 18;
      ed.points.forEach(([x, z], i) => {
        const d = Math.hypot(x - wx, z - wz);
        if (d < bestD) { bestD = d; best = i; }
      });
      return best;
    };

    canvas.addEventListener('pointerdown', (e) => {
      const rect = canvas.getBoundingClientRect();
      const cx = (e.clientX - rect.left) * (canvas.width / rect.width);
      const cy = (e.clientY - rect.top) * (canvas.height / rect.height);
      const [wx, wz] = toWorld(cx, cy);
      if (ed.tool === 'road') {
        ed.points.push([wx, wz]);
      } else if (ed.tool === 'bridge' || ed.tool === 'tunnel' || ed.tool === 'tire') {
        const idx = nearestIdx(wx, wz);
        if (idx >= 0) {
          const set = ed.tool === 'bridge' ? ed.bridges : ed.tool === 'tunnel' ? ed.tunnels : ed.tires;
          if (set.has(idx)) set.delete(idx);
          else {
            ed.bridges.delete(idx); ed.tunnels.delete(idx); ed.tires.delete(idx);
            set.add(idx);
          }
        }
      } else {
        ed.props.push({ type: ed.tool, x: wx, z: wz, rotY: 0 });
      }
      draw();
    });

    bd.querySelectorAll('[data-tool]').forEach((btn) => {
      btn.onclick = () => {
        ed.tool = btn.getAttribute('data-tool');
        bd.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('active', b === btn));
        const hints = {
          road: 'Haz clic en el mapa para añadir puntos del trazado. El punto S es Salida/Meta.',
          bridge: 'Haz clic sobre un punto del trazado para marcar/quitar un PUENTE elevado.',
          tunnel: 'Haz clic sobre un punto del trazado para marcar/quitar un TÚNEL.',
          tire: 'Haz clic sobre un punto para marcar/quitar zona de NEUMÁTICOS.',
          tree: 'Haz clic alrededor de la pista para colocar un ÁRBOL.',
          grandstand: 'Haz clic afuera de la pista para colocar una GRADA.',
          light: 'Haz clic alrededor de la pista para colocar una TORRE DE LUZ.',
          tireStack: 'Haz clic alrededor de la pista para colocar una PILA DE NEUMÁTICOS.',
        };
        bd.querySelector('#apex-ed-hint').textContent = hints[ed.tool] || '';
      };
    });

    bd.querySelector('#apex-ed-undo').onclick = () => {
      if (['tree', 'grandstand', 'light', 'tireStack'].includes(ed.tool) && ed.props.length) ed.props.pop();
      else if (ed.points.length) {
        const last = ed.points.length - 1;
        ed.points.pop();
        ed.bridges.delete(last); ed.tunnels.delete(last); ed.tires.delete(last);
      }
      draw();
    };
    bd.querySelector('#apex-ed-clear').onclick = () => {
      ed.points = []; ed.bridges.clear(); ed.tunnels.clear(); ed.tires.clear(); ed.props = [];
      draw();
    };
    bd.querySelector('#apex-ed-sample').onclick = () => {
      ed.points = [
        [0, 68], [-55, 68], [-92, 42], [-96, -24], [-58, -66],
        [4, -52], [44, -72], [96, -42], [94, 24], [58, 68],
      ];
      ed.bridges = new Set([5]);
      ed.tunnels = new Set([9]);
      ed.tires = new Set([2, 7]);
      ed.props = [
        { type: 'grandstand', x: 0, z: 86, rotY: 0 },
        { type: 'tree', x: -115, z: -55, rotY: 0 },
        { type: 'tree', x: 112, z: -60, rotY: 0 },
        { type: 'light', x: -35, z: 82, rotY: 0 },
      ];
      draw();
    };

    bd.querySelector('#apex-c-dl').onclick = () => downloadGameHtml(bd);
    bd.querySelector('#apex-c-logout').onclick = async () => {
      await fetch('/api/creator/logout', { method: 'POST', credentials: 'include' });
      state.creatorToken = '';
      state.creatorEmail = '';
      sessionStorage.removeItem(STORAGE_CREATOR_TOKEN);
      closeModal();
      showToast('Sesión de creador cerrada.');
    };
    bd.querySelector('#apex-m-close').onclick = closeModal;

    const bindListButtons = () => {
      bd.querySelectorAll('[data-ed-play]').forEach((b) => {
        b.onclick = () => { closeModal(); launchTrackLocal(b.getAttribute('data-ed-play'), 'race'); };
      });
      bd.querySelectorAll('[data-ed-del]').forEach((b) => {
        b.onclick = async () => {
          const id = b.getAttribute('data-ed-del');
          const headers = state.creatorToken ? { Authorization: `Bearer ${state.creatorToken}` } : {};
          const res = await fetch(`/api/tracks/${encodeURIComponent(id)}`, { method: 'DELETE', headers, credentials: 'include' });
          if (res.status === 401) {
            state.creatorToken = '';
            sessionStorage.removeItem(STORAGE_CREATOR_TOKEN);
            renderCreatorLogin(bd);
            showToast('Tu sesión de creador expiró. Inicia sesión de nuevo.');
            return;
          }
          if (res.ok) {
            const data = await res.json().catch(() => ({}));
            window.__APEX_TRACK_API__?.removeTrack(id);
            state.customTracks = data.tracks || [];
            bd.querySelector('#apex-ed-list').innerHTML = existingHtml();
            bindListButtons();
            updateHomeCustomTracksButton();
            refreshTopBar();
            showToast('Pista eliminada.');
          } else {
            const err = await res.json().catch(() => ({}));
            showToast(err.error || 'No se pudo eliminar la pista.');
          }
        };
      });
    };
    bindListButtons();

    bd.querySelector('#apex-ed-save').onclick = async () => {
      const name = bd.querySelector('#apex-ed-name').value.trim();
      if (!name) return showToast('Escribe un nombre para la pista.');
      if (ed.points.length < 6) return showToast('Dibuja al menos 6 puntos en el mapa.');
      const headers = {
        'Content-Type': 'application/json',
        ...(state.creatorToken ? { Authorization: `Bearer ${state.creatorToken}` } : {}),
      };
      const res = await fetch('/api/tracks', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          name,
          trackWidth: Number(bd.querySelector('#apex-ed-width').value) || 9.2,
          kerbColorA: bd.querySelector('#apex-ed-kerb').value,
          barrierColorA: bd.querySelector('#apex-ed-bar').value,
          points: ed.points,
          bridgeIndices: [...ed.bridges],
          tunnelIndices: [...ed.tunnels],
          tireIndices: [...ed.tires],
          props: ed.props,
        }),
      });
      if (res.status === 401) {
        state.creatorToken = '';
        sessionStorage.removeItem(STORAGE_CREATOR_TOKEN);
        renderCreatorLogin(bd);
        showToast('Tu sesión de creador expiró. Inicia sesión de nuevo.');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showToast(data.error || 'No se pudo guardar la pista.');
      applyCustomTracks(data.tracks || []);
      bd.querySelector('#apex-ed-list').innerHTML = existingHtml();
      bindListButtons();
      showToast(`Pista "${data.track.name}" agregada al juego.`);
    };

    draw();
  }

  // Real-Time Online Multiplayer (WebSocket /ws/online — works on ALL circuits, practice + race!)
  function ensureWs() {
    if (state.ws && (state.ws.readyState === 0 || state.ws.readyState === 1)) return state.ws;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}/ws/online`);
    state.onlineStatus = 'connecting';
    state.ws = ws;

    ws.onopen = () => {
      state.onlineStatus = 'connected';
      if (state.openModal === 'online') renderOnlineModal(getModalBackdrop());
    };
    ws.onmessage = (evt) => {
      let msg;
      try { msg = JSON.parse(evt.data); } catch { return; }
      if (msg.type === 'welcome') {
        state.wsId = msg.id;
        if (Array.isArray(msg.tracks)) applyCustomTracks(msg.tracks);
      } else if (msg.type === 'tracks_updated') {
        applyCustomTracks(msg.tracks || []);
      } else if (msg.type === 'joined') {
        state.wsId = msg.selfId;
        state.onlineRoom = msg.room;
        refreshTopBar();
        if (state.openModal === 'online') renderOnlineModal(getModalBackdrop());
        if (msg.room.mode === 'practice' || msg.room.mode === 'openWorld') {
          closeModal();
          startOnlineSessionFromRoom(msg.room);
        }
      } else if (msg.type === 'room_state') {
        state.onlineRoom = msg.room;
        const eng = getEngine();
        if (eng && eng.isOnlineRace) {
          eng.syncOnlinePlayers(msg.room.players || []);
        }
        syncVoicePeers(msg.room?.players || []);
        refreshTopBar();
        if (state.openModal === 'online') renderOnlineModal(getModalBackdrop());
      } else if (msg.type === 'voice_signal') {
        handleVoiceSignal(msg.fromId, msg.signal);
      } else if (msg.type === 'session_start') {
        state.onlineRoom = msg.room;
        closeModal();
        startOnlineSessionFromRoom(msg.room);
      } else if (msg.type === 'remote_state') {
        const eng = getEngine();
        if (eng && eng.isOnlineRace && msg.state) {
          eng.applyRemoteKartFrame(msg.state);
        }
      }
    };
    ws.onerror = () => {
      state.onlineStatus = 'error';
      if (state.openModal === 'online') {
        showToast('No se pudo conectar al servidor online. Reintenta.');
      }
    };
    ws.onclose = () => {
      state.onlineStatus = 'offline';
      state.ws = null;
      disableVoiceChat(true);
      if (state.openModal === 'online') renderOnlineModal(getModalBackdrop());
    };
    return ws;
  }

  // WebRTC Peer-to-Peer Voice Chat for Online Mode (/ws/online)
  const RTC_CONFIG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

  function removeVoicePeer(peerId) {
    const pc = state.voicePeers.get(peerId);
    if (pc) {
      try { pc.close(); } catch {}
      state.voicePeers.delete(peerId);
    }
    const audio = state.voiceAudioEls.get(peerId);
    if (audio) {
      try { audio.pause(); audio.srcObject = null; audio.remove(); } catch {}
      state.voiceAudioEls.delete(peerId);
    }
  }

  function clearAllVoicePeers() {
    for (const peerId of Array.from(state.voicePeers.keys())) {
      removeVoicePeer(peerId);
    }
  }

  function getOrCreatePeer(peerId) {
    let pc = state.voicePeers.get(peerId);
    if (pc) return pc;
    pc = new RTCPeerConnection(RTC_CONFIG);
    state.voicePeers.set(peerId, pc);
    if (state.voiceStream) {
      for (const track of state.voiceStream.getTracks()) {
        pc.addTrack(track, state.voiceStream);
      }
    }
    pc.onicecandidate = (ev) => {
      if (ev.candidate && state.ws?.readyState === 1) {
        try {
          state.ws.send(JSON.stringify({
            type: 'voice_signal',
            targetId: peerId,
            signal: { type: 'ice', candidate: ev.candidate },
          }));
        } catch {}
      }
    };
    pc.ontrack = (ev) => {
      const stream = ev.streams?.[0];
      if (!stream) return;
      let audio = state.voiceAudioEls.get(peerId);
      if (!audio) {
        audio = document.createElement('audio');
        audio.autoplay = true;
        audio.setAttribute('playsinline', 'true');
        audio.style.display = 'none';
        document.body.appendChild(audio);
        state.voiceAudioEls.set(peerId, audio);
      }
      audio.srcObject = stream;
      audio.play().catch(() => {});
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        removeVoicePeer(peerId);
      }
    };
    return pc;
  }

  function syncVoicePeers(players) {
    if (!state.voiceActive || !state.wsId || !Array.isArray(players)) return;
    const validIds = new Set(players.filter((p) => p.id !== state.wsId && p.voiceEnabled).map((p) => p.id));
    for (const existing of Array.from(state.voicePeers.keys())) {
      if (!validIds.has(existing)) removeVoicePeer(existing);
    }
    for (const peerId of validIds) {
      if (!state.voicePeers.has(peerId) && state.wsId > peerId) {
        const pc = getOrCreatePeer(peerId);
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer))
          .then(() => {
            if (pc.localDescription && state.ws?.readyState === 1) {
              state.ws.send(JSON.stringify({
                type: 'voice_signal',
                targetId: peerId,
                signal: { type: 'sdp', description: pc.localDescription },
              }));
            }
          })
          .catch(() => {});
      }
    }
  }

  async function handleVoiceSignal(fromId, signal) {
    if (!fromId || !signal || typeof signal !== 'object') return;
    if (!state.voiceActive) return;
    try {
      const pc = getOrCreatePeer(fromId);
      if (signal.type === 'sdp' && signal.description) {
        await pc.setRemoteDescription(new RTCSessionDescription(signal.description));
        if (signal.description.type === 'offer') {
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (pc.localDescription && state.ws?.readyState === 1) {
            state.ws.send(JSON.stringify({
              type: 'voice_signal',
              targetId: fromId,
              signal: { type: 'sdp', description: pc.localDescription },
            }));
          }
        }
      } else if (signal.type === 'ice' && signal.candidate) {
        await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
      }
    } catch {}
  }

  async function enableVoiceChat() {
    if (state.voiceActive) {
      toggleVoiceMute();
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast('Tu navegador no permite micrófono en vivo.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      state.voiceStream = stream;
      state.voiceActive = true;
      state.voiceMuted = false;
      if (state.ws?.readyState === 1) {
        state.ws.send(JSON.stringify({ type: 'voice_status', enabled: true }));
      }
      if (state.onlineRoom?.players) syncVoicePeers(state.onlineRoom.players);
      updateOnlineMicButton();
      if (state.openModal === 'online') renderOnlineModal(getModalBackdrop());
      showToast('Chat de voz activado.');
    } catch {
      showToast('No se pudo acceder al micrófono. Revisa los permisos.');
    }
  }

  function toggleVoiceMute() {
    if (!state.voiceStream) return;
    state.voiceMuted = !state.voiceMuted;
    for (const track of state.voiceStream.getAudioTracks()) {
      track.enabled = !state.voiceMuted;
    }
    updateOnlineMicButton();
    if (state.openModal === 'online') renderOnlineModal(getModalBackdrop());
    showToast(state.voiceMuted ? 'Micrófono silenciado.' : 'Micrófono abierto.');
  }

  function disableVoiceChat(silent = false) {
    if (state.voiceStream) {
      for (const track of state.voiceStream.getTracks()) {
        try { track.stop(); } catch {}
      }
      state.voiceStream = null;
    }
    state.voiceActive = false;
    state.voiceMuted = false;
    clearAllVoicePeers();
    if (state.ws?.readyState === 1) {
      try { state.ws.send(JSON.stringify({ type: 'voice_status', enabled: false })); } catch {}
    }
    updateOnlineMicButton();
    if (!silent && state.openModal === 'online') renderOnlineModal(getModalBackdrop());
    if (!silent) showToast('Chat de voz desactivado.');
  }

  function buildOnlineMicButton() {
    if (document.getElementById('apex-online-mic-btn')) return;
    const btn = document.createElement('button');
    btn.id = 'apex-online-mic-btn';
    btn.type = 'button';
    btn.addEventListener('click', () => {
      if (!state.voiceActive) enableVoiceChat();
      else toggleVoiceMute();
    });
    document.body.appendChild(btn);
    updateOnlineMicButton();
  }

  function updateOnlineMicButton() {
    const btn = document.getElementById('apex-online-mic-btn');
    if (!btn) return;
    if (!state.voiceActive) {
      btn.classList.remove('active', 'muted');
      btn.textContent = '🎤 VOZ OFF';
    } else if (state.voiceMuted) {
      btn.classList.remove('active');
      btn.classList.add('muted');
      btn.textContent = '🔇 MIC MUDO';
    } else {
      btn.classList.remove('muted');
      btn.classList.add('active');
      btn.textContent = '🎙️ MIC ON';
    }
  }

  function startOnlineSessionFromRoom(room) {
    if (!room) return;
    if (isPortrait()) {
      pendingOnlineRoom = room;
      updateLandscapeGate();
      return;
    }
    pendingOnlineRoom = null;
    const eng = getEngine();
    if (!eng) {
      showToast('El motor 3D aún está iniciando. Espera un segundo.');
      return;
    }
    hideHomeScreen();
    try {
      if (eng.introActive && typeof eng.exitIntro === 'function') eng.exitIntro();
      if (eng.audio?.unlock) eng.audio.unlock();
      unlockRadioAudio();
      const base = { ...(eng.settings || {}) };
      base.circuitId = room.circuitId || 'valencia';
      base.laps = Number.isFinite(Number(room.laps)) ? Math.max(1, Math.min(10, Math.round(Number(room.laps)))) : 3;
      base.aiCount = 0;
      base.useQualifying = false;
      base.lighting = base.lighting || 'day';
      base.transmission = base.transmission || 'auto';
      const normalizedPlayers = (Array.isArray(room.players) ? room.players : []).map((p, idx) => ({
        ...p,
        id: String(p?.id || `p-${idx}`),
        name: String(p?.name || 'Piloto'),
        slotIndex: Number.isFinite(Number(p?.slotIndex)) ? Math.max(0, Math.floor(Number(p.slotIndex))) : idx,
      }));
      const modeArg = room.mode === 'openWorld' ? 'openWorld' : room.mode === 'practice' ? 'practice' : 'race';
      eng.pilotName = state.pilotName || 'Piloto';
      eng.startOnlineRace(base, state.wsId || normalizedPlayers[0]?.id || 'player', normalizedPlayers, 'san_felipe', modeArg);
      try { eng.handleResize?.(); } catch {}
      refreshTopBar();
      const label = modeArg === 'openWorld'
        ? '¡Mundo abierto online iniciado!'
        : modeArg === 'practice'
          ? 'Entrenamiento libre online iniciado.'
          : `¡Carrera en pista online iniciada! (${base.laps} vueltas)`;
      showToast(label);
    } catch (err) {
      console.error('Error iniciando modo online:', err);
      showToast('No se pudo iniciar la sala online. Reintenta.');
    }
  }

  window.__APEX_ON_FRAME__ = (frame) => {
    if (!state.ws || state.ws.readyState !== 1 || !state.onlineRoom) return;
    try {
      state.ws.send(JSON.stringify({ type: 'state', ...frame }));
    } catch {}
  };

  async function openOnlineModal() {
    state.openModal = 'online';
    const bd = getModalBackdrop();
    bd.classList.add('open');
    ensureWs();
    try {
      const res = await fetch('/api/online/rooms');
      if (res.ok) {
        const data = await res.json();
        state.onlineRoomsList = data.rooms || [];
      }
    } catch {}
    renderOnlineModal(bd);
  }

  function renderOnlineModal(bd) {
    const tracks = getAllTracks();
    const trackOptions = tracks
      .map((t) => `<option value="${escapeHtml(t.id)}" ${t.id === state.onlineCircuit ? 'selected' : ''}>${escapeHtml(t.shortName || t.name)}</option>`)
      .join('');
    const roomsHtml = state.onlineRoomsList.length
      ? state.onlineRoomsList.map((r) => `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;background:#141b28;border:1px solid rgba(255,255,255,0.1);border-radius:10px;padding:8px 10px;margin-bottom:6px;font-size:12px">
            <div>
              <strong>${escapeHtml(r.code)}</strong> · ${escapeHtml(r.circuitId)} · ${r.mode === 'practice' ? 'Libre' : 'Carrera'} (${r.playerCount})
            </div>
            <button type="button" class="apex-btn apex-btn-green" style="padding:5px 10px;font-size:11px" data-join-code="${escapeHtml(r.code)}">UNIRSE</button>
          </div>
        `).join('')
      : `<div style="font-size:12px;color:#64748b">No hay salas activas. ¡Crea la primera ahora mismo!</div>`;

    const activeRoomHtml = state.onlineRoom
      ? `
        <div style="background:rgba(22,163,74,0.12);border:1px solid rgba(74,222,128,0.45);border-radius:12px;padding:12px;margin-bottom:14px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
            <div>
              <div style="font-weight:800;font-size:15px">SALA ${escapeHtml(state.onlineRoom.code)}</div>
              <div style="font-size:12px;color:#cbd5e1">Pista: <strong>${escapeHtml(state.onlineRoom.circuitId)}</strong> · Modo: <strong>${state.onlineRoom.mode === 'practice' ? 'Entrenamiento Libre' : 'Carrera Online'}</strong></div>
            </div>
            <button type="button" class="apex-tool-btn" id="apex-o-leave">Salir</button>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">
            ${(state.onlineRoom.players || []).map((p) => `<span style="background:#0d121d;border:1px solid ${p.voiceEnabled ? 'rgba(74,222,128,0.5)' : 'rgba(255,255,255,0.14)'};border-radius:8px;padding:4px 8px;font-size:11px">${p.voiceEnabled ? '🎙️ ' : ''}${escapeHtml(p.name)}${p.isHost ? ' (Host)' : ''}</span>`).join('')}
          </div>
          <div class="apex-voice-bar">
            <div style="font-size:12px;color:#e2e8f0">
              <strong>Chat de voz</strong>
              <span style="display:block;font-size:10.5px;color:#94a3b8">${!state.voiceActive ? 'Desactivado' : state.voiceMuted ? 'Conectado (micrófono silenciado)' : 'Conectado (hablando en vivo)'}</span>
            </div>
            <div style="display:flex;gap:6px;flex-shrink:0">
              ${!state.voiceActive
                ? `<button type="button" class="apex-btn apex-btn-green" id="apex-o-voice-on" style="padding:6px 12px;font-size:11px">🎤 ACTIVAR VOZ</button>`
                : `<button type="button" class="apex-tool-btn" id="apex-o-voice-mute">${state.voiceMuted ? 'Activar mic' : 'Silenciar'}</button>
                   <button type="button" class="apex-tool-btn" id="apex-o-voice-off" style="color:#fca5a5;border-color:rgba(248,113,113,0.4)">Salir voz</button>`}
            </div>
          </div>
          ${state.onlineRoom.mode === 'practice' || state.onlineRoom.hostId === state.wsId
            ? `<button type="button" class="apex-btn apex-btn-primary" id="apex-o-start" style="width:100%;padding:10px;font-size:14px">
                ${state.onlineRoom.mode === 'practice' ? 'ENTRAR A ENTRENAMIENTO LIBRE' : state.onlineRoom.mode === 'openWorld' ? 'ENTRAR A MUNDO ABIERTO' : `INICIAR CARRERA EN PISTA (${state.onlineRoom.laps || 3}V)`}
              </button>`
            : `<div style="text-align:center;font-size:12px;color:#cbd5e1;padding:8px;background:#0d121d;border-radius:8px;border:1px solid rgba(255,255,255,0.1)">Esperando a que el anfitrión inicie la carrera...</div>`}
        </div>
      `
      : '';

    bd.innerHTML = `
      <div class="apex-modal apex-font-sans" style="max-width:560px">
        <div class="apex-modal-hdr">
          <div>
            <div class="apex-font-display" style="font-size:21px;font-weight:700;color:#4ade80">MODO ONLINE</div>
            <div style="font-size:11px;color:#94a3b8">Piloto: ${escapeHtml(state.pilotName)} · Carrera en pista, libre o mundo abierto</div>
          </div>
          <button type="button" class="apex-tool-btn" id="apex-m-close">Cerrar</button>
        </div>

        ${activeRoomHtml}

        <div style="display:grid;grid-template-columns:1.1fr 1.1fr 0.7fr;gap:8px;margin-bottom:10px">
          <div>
            <label style="font-size:11px;color:#94a3b8;font-weight:700">PISTA</label>
            <select id="apex-o-track" class="apex-input" style="margin-top:4px">${trackOptions}</select>
          </div>
          <div>
            <label style="font-size:11px;color:#94a3b8;font-weight:700">MODALIDAD</label>
            <select id="apex-o-mode" class="apex-input" style="margin-top:4px">
              <option value="race" ${state.onlineMode === 'race' ? 'selected' : ''}>Correr en pista (Carrera)</option>
              <option value="practice" ${state.onlineMode === 'practice' ? 'selected' : ''}>Entrenamiento libre</option>
              <option value="openWorld" ${state.onlineMode === 'openWorld' ? 'selected' : ''}>Mundo abierto (Chile)</option>
            </select>
          </div>
          <div>
            <label style="font-size:11px;color:#94a3b8;font-weight:700">VUELTAS</label>
            <select id="apex-o-laps" class="apex-input" style="margin-top:4px">
              ${[2, 3, 5, 7].map((n) => `<option value="${n}" ${Number(state.onlineLaps || 3) === n ? 'selected' : ''}>${n}V</option>`).join('')}
            </select>
          </div>
        </div>

        <div style="display:flex;gap:8px;margin-bottom:14px">
          <input id="apex-o-code" class="apex-input" value="${escapeHtml(state.onlineRoomCode)}" maxlength="12" placeholder="Código de sala (ej. PUBLICA)" />
          <button type="button" class="apex-btn apex-btn-green" id="apex-o-join" style="white-space:nowrap;padding:10px 18px">CREAR / ENTRAR</button>
        </div>

        <div style="border-top:1px solid rgba(255,255,255,0.08);padding-top:10px">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#94a3b8;margin-bottom:6px">Salas activas</div>
          ${roomsHtml}
        </div>
      </div>
    `;

    bd.querySelector('#apex-m-close').onclick = closeModal;
    const trackSel = bd.querySelector('#apex-o-track');
    const modeSel = bd.querySelector('#apex-o-mode');
    const lapsSel = bd.querySelector('#apex-o-laps');
    const syncHostRoom = () => {
      state.onlineCircuit = trackSel.value;
      state.onlineMode = modeSel.value;
      state.onlineLaps = Number(lapsSel.value) || 3;
      if (state.onlineRoom && state.onlineRoom.hostId === state.wsId && state.ws?.readyState === 1) {
        state.ws.send(JSON.stringify({
          type: 'update_room',
          circuitId: state.onlineCircuit,
          mode: state.onlineMode,
          laps: state.onlineLaps,
        }));
      }
    };
    trackSel.onchange = syncHostRoom;
    modeSel.onchange = syncHostRoom;
    lapsSel.onchange = syncHostRoom;
    const voiceOnBtn = bd.querySelector('#apex-o-voice-on');
    if (voiceOnBtn) voiceOnBtn.onclick = enableVoiceChat;
    const voiceMuteBtn = bd.querySelector('#apex-o-voice-mute');
    if (voiceMuteBtn) voiceMuteBtn.onclick = toggleVoiceMute;
    const voiceOffBtn = bd.querySelector('#apex-o-voice-off');
    if (voiceOffBtn) voiceOffBtn.onclick = () => disableVoiceChat(false);
    const leaveBtn = bd.querySelector('#apex-o-leave');
    if (leaveBtn) {
      leaveBtn.onclick = () => {
        pendingOnlineRoom = null;
        disableVoiceChat(true);
        if (state.ws?.readyState === 1) state.ws.send(JSON.stringify({ type: 'leave' }));
        state.onlineRoom = null;
        refreshTopBar();
        renderOnlineModal(bd);
      };
    }
    const startBtn = bd.querySelector('#apex-o-start');
    if (startBtn) {
      startBtn.onclick = () => {
        unlockRadioAudio();
        if (state.ws?.readyState === 1) {
          state.ws.send(JSON.stringify({ type: 'start_session' }));
        } else {
          showToast('Sin conexión al servidor online. Reintenta.');
        }
      };
    }
    bd.querySelector('#apex-o-join').onclick = () => {
      unlockRadioAudio();
      state.onlineCircuit = trackSel.value;
      state.onlineMode = modeSel.value;
      state.onlineLaps = Number(lapsSel.value) || 3;
      state.onlineRoomCode = String(bd.querySelector('#apex-o-code').value || '').trim().toUpperCase() || 'PUBLICA';
      const eng = getEngine();
      const safeName = String(
        state.pilotName ||
          state.googleUser?.displayName ||
          String(state.googleUser?.email || '').split('@')[0] ||
          'Piloto'
      );
      const ws = ensureWs();
      const sendJoin = () => ws.send(JSON.stringify({
        type: 'join',
        roomCode: state.onlineRoomCode,
        circuitId: state.onlineCircuit,
        mode: state.onlineMode,
        laps: state.onlineLaps,
        pilotName: safeName,
        livery: eng?.customStyle || null,
      }));
      if (ws.readyState === 1) sendJoin();
      else ws.addEventListener('open', sendJoin, { once: true });
    };
    bd.querySelectorAll('[data-join-code]').forEach((b) => {
      b.onclick = () => {
        unlockRadioAudio();
        const code = String(b.getAttribute('data-join-code') || 'PUBLICA');
        state.onlineRoomCode = code;
        const eng = getEngine();
        const safeName = String(
          state.pilotName ||
            state.googleUser?.displayName ||
            String(state.googleUser?.email || '').split('@')[0] ||
            'Piloto'
        );
        const ws = ensureWs();
        const sendJoin = () => ws.send(JSON.stringify({
          type: 'join',
          roomCode: code,
          pilotName: safeName,
          livery: eng?.customStyle || null,
        }));
        if (ws.readyState === 1) sendJoin();
        else ws.addEventListener('open', sendJoin, { once: true });
      };
    });
  }

  // Realistic Pit-Wall Team Radio Narration (natural Spanish voices + subtle radio chirp)
  function getRadioAudioCtx() {
    if (state.radioAudioCtx) return state.radioAudioCtx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      state.radioAudioCtx = new AC();
    } catch {
      return null;
    }
    return state.radioAudioCtx;
  }

  function playRadioChirp(kind = 'open') {
    try {
      const eng = getEngine();
      if (eng?.audio?.muted) return;
      const ctx = getRadioAudioCtx();
      if (!ctx) return;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const now = ctx.currentTime;

      // Subtle bandpass radio static squelch
      const len = Math.floor(ctx.sampleRate * (kind === 'open' ? 0.08 : 0.065));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = kind === 'open' ? 1900 : 1400;
      filter.Q.value = 3.2;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.055, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + (kind === 'open' ? 0.08 : 0.065));
      noise.connect(filter);
      filter.connect(ng);
      ng.connect(ctx.destination);
      noise.start(now);

      // Soft motorsport pit-radio tone beep
      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'triangle';
      if (kind === 'open') {
        osc.frequency.setValueAtTime(1180, now);
        osc.frequency.setValueAtTime(1480, now + 0.045);
      } else {
        osc.frequency.setValueAtTime(980, now);
      }
      og.gain.setValueAtTime(0.04, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      osc.connect(og);
      og.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.09);
    } catch {}
  }

  const failedRadioVoices = new Set();

  function pickNaturalSpanishVoice(preferFallback = false) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    const es = voices.filter((v) => /^es/i.test(v.lang || '') && !failedRadioVoices.has(v.name || ''));
    if (!es.length) return null;
    const score = (v) => {
      let s = 0;
      const n = String(v.name || '').toLowerCase();
      const l = String(v.lang || '').toLowerCase();
      // Prefer reliable local voices first so mobile/iframe WebViews never hang silently on network TTS
      if (v.localService === true) s += 45;
      else if (preferFallback) s -= 25;
      if (/natural|neural|premium|enhanced|multilingual/i.test(n)) s += 26;
      if (/microsoft|google|paulina|m[oó]nica|jorge|diego|sabina|helena|dalia|alonso|camila|luc[ií]a|mateo|valentina|carlos|sof[ií]a|juan|isabela|rosa/i.test(n)) s += 20;
      if (/es[-_](mx|es|us|co|ar|cl)/i.test(l)) s += 10;
      if (/online/i.test(n) && v.localService === false) s -= 15;
      if (/espeak|festival|pico|flite/i.test(n)) s -= 40;
      return s;
    };
    es.sort((a, b) => score(b) - score(a));
    return es[0];
  }

  function buildPitRadioBanner() {
    const old = document.getElementById('apex-pit-radio');
    if (old) old.remove();
  }

  function showPitRadio() {
    // Subtitles disabled per user request; audio narration stays active.
  }

  window.__APEX_SHOW_RADIO__ = () => {};
  window.__APEX_ON_PIT_VOICE__ = () => {
    state.radioLastAt = Date.now();
  };

  let ttsUnlocked = false;
  let radioSpeaking = false;
  let radioSpeakingStartedAt = 0;
  let radioSpeakingUntil = 0;
  let radioLastEndAt = 0;
  let radioWatchdogTimer = null;
  let radioStartWatchdog = null;
  let radioCountdownSpoken = false;
  let radioTireWarnSpoken = false;
  let radioDmgWarnSpoken = false;
  let radioLastCornerAt = 0;
  let radioLastBattleAt = 0;
  const radioBags = {};

  // Persistent unlocked HTML5 Audio element for reliable Spanish pit voice across ALL browsers, WebViews, iframes & APKs
  let radioAudioEl = null;
  let radioAudioUnlocked = false;
  let radioPlayToken = 0;
  // Tiny valid 40ms silent WAV to unlock HTML5 <audio> inside first user gesture (safe on iOS/Android/Chrome)
  const SILENT_WAV_URI = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

  function getRadioAudioEl() {
    if (radioAudioEl) return radioAudioEl;
    if (typeof Audio === 'undefined') return null;
    try {
      const el = new Audio();
      el.preload = 'auto';
      el.setAttribute('playsinline', '');
      el.volume = 1;
      radioAudioEl = el;
      return el;
    } catch {
      return null;
    }
  }

  function unlockSpeechSynthesis() {
    if (typeof window === 'undefined') return;
    try {
      // Unlock Web Audio radio chirp
      const ctx = getRadioAudioCtx();
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});

      // Unlock persistent HTML5 <audio> element once on user gesture (never interrupt active radio audio)
      if (!radioAudioUnlocked && !radioSpeaking) {
        const el = getRadioAudioEl();
        if (el && !el.src) {
          radioAudioUnlocked = true;
          el.src = SILENT_WAV_URI;
          const p = el.play();
          if (p && typeof p.then === 'function') {
            p.then(() => {
              if (!radioSpeaking) {
                el.pause();
                el.currentTime = 0;
              }
            }).catch(() => {
              radioAudioUnlocked = false;
            });
          }
        }
      }

      // Warm up speechSynthesis fallback list (without speaking an empty '' utterance!)
      if ('speechSynthesis' in window) {
        window.speechSynthesis.getVoices();
        if (window.speechSynthesis.paused) window.speechSynthesis.resume();
        if (!ttsUnlocked) {
          ttsUnlocked = true;
          window.speechSynthesis.addEventListener?.('voiceschanged', () => {
            try { window.speechSynthesis.getVoices(); } catch {}
          });
        }
      }
    } catch {}
  }
  if (typeof window !== 'undefined') {
    ['pointerdown', 'touchstart', 'click'].forEach((evt) => {
      window.addEventListener(evt, unlockSpeechSynthesis, { passive: true });
    });
  }

  function firstPilotWord() {
    const clean = String(state.pilotName || 'piloto').trim().split(/\s+/)[0];
    return clean && clean.length >= 2 ? clean : 'piloto';
  }

  function pickLine(category, list) {
    if (!Array.isArray(list) || !list.length) return '';
    let bag = radioBags[category];
    if (!bag || !bag.length) {
      bag = list.map((_, idx) => idx);
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      if (bag.length > 1 && list[bag[bag.length - 1]] === state.radioLastLine) {
        [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
      }
      radioBags[category] = bag;
    }
    const chosen = list[bag.pop()];
    state.radioLastLine = chosen;
    return String(chosen ?? '').replace(/\{n\}/g, firstPilotWord());
  }

  function isSpeechBusy(now = Date.now()) {
    if (radioSpeaking && now < radioSpeakingUntil) return true;
    return false;
  }

  function clearRadioTimers() {
    if (radioWatchdogTimer) {
      clearTimeout(radioWatchdogTimer);
      radioWatchdogTimer = null;
    }
    if (radioStartWatchdog) {
      clearTimeout(radioStartWatchdog);
      radioStartWatchdog = null;
    }
  }

  function markSpeechDone() {
    clearRadioTimers();
    radioSpeaking = false;
    radioSpeakingUntil = 0;
    radioLastEndAt = Date.now();
  }

  function stopCurrentRadioAudio() {
    radioPlayToken++;
    try {
      if (radioAudioEl) {
        radioAudioEl.onended = null;
        radioAudioEl.onerror = null;
        radioAudioEl.pause();
        radioAudioEl.currentTime = 0;
      }
    } catch {}
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
          window.speechSynthesis.cancel();
        }
      } catch {}
    }
  }

  function dispatchUtteranceFallback(line, token, attemptFallback = false) {
    if (token !== radioPlayToken) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      markSpeechDone();
      return;
    }
    const now = Date.now();
    try {
      if (window.speechSynthesis.paused) window.speechSynthesis.resume();
      const u = new SpeechSynthesisUtterance(line);
      const voice = attemptFallback ? null : pickNaturalSpanishVoice(false);
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang || 'es-ES';
      } else {
        u.lang = 'es-MX';
      }
      u.rate = 1.0;
      u.pitch = 0.98;
      u.volume = 1;

      let started = false;
      const chosenVoiceName = voice?.name || '';

      u.onstart = () => {
        if (token !== radioPlayToken) return;
        started = true;
        if (radioStartWatchdog) {
          clearTimeout(radioStartWatchdog);
          radioStartWatchdog = null;
        }
      };
      u.onend = () => {
        if (token !== radioPlayToken) return;
        playRadioChirp('close');
        markSpeechDone();
      };
      u.onerror = (ev) => {
        if (token !== radioPlayToken) return;
        if (!attemptFallback && chosenVoiceName && ev?.error !== 'canceled' && ev?.error !== 'interrupted') {
          failedRadioVoices.add(chosenVoiceName);
          clearRadioTimers();
          try { window.speechSynthesis.cancel(); } catch {}
          dispatchUtteranceFallback(line, token, true);
          return;
        }
        markSpeechDone();
      };

      const estMs = Math.max(2200, Math.min(7200, line.length * 76 + 1100));
      radioSpeaking = true;
      radioSpeakingStartedAt = now;
      radioSpeakingUntil = now + estMs;
      if (radioWatchdogTimer) clearTimeout(radioWatchdogTimer);
      radioWatchdogTimer = setTimeout(() => {
        if (token === radioPlayToken) markSpeechDone();
      }, estMs + 1400);

      if (radioStartWatchdog) clearTimeout(radioStartWatchdog);
      if (!attemptFallback && chosenVoiceName) {
        radioStartWatchdog = setTimeout(() => {
          if (token === radioPlayToken && !started && radioSpeaking) {
            failedRadioVoices.add(chosenVoiceName);
            try { window.speechSynthesis.cancel(); } catch {}
            dispatchUtteranceFallback(line, token, true);
          }
        }, 1100);
      }

      window.speechSynthesis.speak(u);
    } catch {
      if (token === radioPlayToken) markSpeechDone();
    }
  }

  function dispatchMp3Radio(line, token) {
    const el = getRadioAudioEl();
    if (!el) {
      dispatchUtteranceFallback(line, token, false);
      return;
    }
    const now = Date.now();
    const estMs = Math.max(2400, Math.min(9500, line.length * 85 + 1600));
    radioSpeaking = true;
    radioSpeakingStartedAt = now;
    radioSpeakingUntil = now + estMs;
    if (radioWatchdogTimer) clearTimeout(radioWatchdogTimer);
    radioWatchdogTimer = setTimeout(() => {
      if (token === radioPlayToken) markSpeechDone();
    }, estMs + 1500);

    let fellBack = false;
    const fallbackOnce = () => {
      if (fellBack || token !== radioPlayToken) return;
      fellBack = true;
      clearRadioTimers();
      dispatchUtteranceFallback(line, token, false);
    };

    const url = `/api/tts?lang=es-MX&text=${encodeURIComponent(line.slice(0, 180))}`;
    el.onended = () => {
      if (token !== radioPlayToken) return;
      playRadioChirp('close');
      markSpeechDone();
    };
    el.onerror = fallbackOnce;
    el.onloadedmetadata = () => {
      if (token !== radioPlayToken) return;
      if (Number.isFinite(el.duration) && el.duration > 0.2) {
        radioSpeakingUntil = Date.now() + Math.ceil(el.duration * 1000) + 250;
        if (radioWatchdogTimer) clearTimeout(radioWatchdogTimer);
        radioWatchdogTimer = setTimeout(() => {
          if (token === radioPlayToken) markSpeechDone();
        }, Math.ceil(el.duration * 1000) + 1200);
      }
    };

    try {
      el.volume = 1;
      el.src = url;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(fallbackOnce);
      }
    } catch {
      fallbackOnce();
    }
  }

  function speakPitCrew(rawLine, priority = false, immediate = false) {
    const line = String(rawLine || '').trim();
    if (!line) return;
    const eng = getEngine();
    if (eng?.audio?.muted) return;
    const now = Date.now();

    if (!priority && (isSpeechBusy(now) || now - radioLastEndAt < 1400)) return;
    if (priority && !immediate && radioSpeaking && now - radioSpeakingStartedAt < 1600) return;

    state.radioLastAt = now;
    if (priority) stopCurrentRadioAudio();
    const token = ++radioPlayToken;

    playRadioChirp('open');
    dispatchMp3Radio(line, token);
  }

  window.__APEX_SPEAK_PIT__ = (line, priority = false, immediate = false) => speakPitCrew(line, priority, immediate);

  const RADIO_LINES = {
    countdown: [
      'Listos en parrilla, {n}. Respira hondo, ojo al semáforo y sal como un rayo.',
      'Motor listo, {n}. El equipo en pits está contigo. ¡Concentración máxima!',
      'Todo preparado, {n}. Confía en tu frenada y ataca desde el metro uno.',
    ],
    start: [
      '¡Vamos {n}! Confía en tu frenada y sal con todo, creemos en ti.',
      '¡Pista libre, {n}! El equipo está contigo, a marcar el mejor ritmo.',
      '¡Cabeza fría en la primera curva, {n}! Tienes ritmo de campeón.',
      '¡A fondo, {n}! Hoy es tu carrera, sal a disfrutarla y a ganar.',
    ],
    overtake: [
      '¡Eso es, {n}! ¡Adelantamiento limpio y con clase, sigue apretando!',
      '¡Brutal maniobra! Una posición más, mantén esa concentración.',
      '¡Qué pasada, {n}! Todo el muro de pits se acaba de levantar.',
      '¡Impresionante, {n}! Así se adelanta cuando se tiene hambre de podio.',
      '¡Uno menos, {n}! No sueltes el acelerador, ve por el siguiente.',
    ],
    lostPos: [
      'Tranquilo {n}, cabeza fría. Busca el rebufo y la recuperas en la siguiente.',
      'Sin presión, todavía tienes pista de sobra para volver al frente.',
      'Respira y limpia tu trazada, {n}. Tu ritmo es fuerte, tú puedes.',
      'Que no te saque de foco. Frena preciso y ataca en la próxima curva.',
    ],
    battleAhead: [
      '¡Lo tienes a tiro, {n}! Busca el rebufo y ataca en la frenada.',
      'Rival justo delante, {n}. Prepara una buena salida y pásalo limpio.',
      'Estás recortando muy rápido. Aguanta el interior y te lo comes en el ápice.',
      '¡Ese kart ya es tuyo, {n}! Mantén la presión y fuerza el error.',
    ],
    battleBehind: [
      'Rival pegado atrás, {n}. Protege el interior y acelera pronto en la salida.',
      'Ojo atrás que te buscan el rebufo. Mantén tu línea limpia y tranquila.',
      'No te pongas nervioso con la presión, {n}. Tienes mejor ritmo, sigue igual.',
      'Cierra el vértice en la curva lenta y no le dejes hueco.',
    ],
    draft: [
      '¡Buen rebufo, {n}! Gana velocidad y sal por el lado libre.',
      'Pegado al alerón, aprovecha la succión y tira a fondo.',
    ],
    fastStraight: [
      '¡A tope en la recta, {n}! Prepara la referencia de frenada con calma.',
      '¡Motor cantando fino! Qué velocidad llevas en este sector.',
      'Recta limpia, aprovecha cada milímetro del asfalto.',
    ],
    cornerAhead: [
      'Curva cerrada adelante. Frena recto, busca el vértice y abre en la salida.',
      'Ojo a la frenada que viene curva fuerte. Suave con el volante, {n}.',
      'Curva técnica ahora. Sacrifica la entrada para salir como un cohete.',
    ],
    lapStart: [
      '¡Vuelta nueva, {n}! A mejorar cada parcial, vas encendido.',
      'Buena vuelta cerrada, {n}. Ahora a empujar un poquito más en cada curva.',
      'Paso firme por meta. Mantén el ritmo constante, estás volando.',
    ],
    offTrack: [
      'Con calma al volver al asfalto, {n}. Cuidamos las gomas y volvemos a empujar.',
      'No pasa nada, {n}, todos cometemos una salida. Mantén la confianza.',
      'Ojos arriba y suave con el acelerador al regresar. Sigue en la pelea.',
    ],
    bestLap: [
      '¡Vuelta rápida personal, {n}! El kart va volando, eres imparable.',
      '¡Mejor marca! Qué precisión en cada vértice, sigue así.',
      '¡Excelente vuelta, {n}! Le estás sacando el alma al motor.',
      '¡Tiempo brutal, {n}! Ese es el ritmo ganador que entrenamos.',
    ],
    finalLap: [
      '¡Última vuelta, {n}! Déjalo todo en cada curva, la gloria te espera.',
      '¡Vuelta final! Concentración total, {n}, vamos a cerrar como grandes.',
      '¡Última vuelta! Todo el equipo en pits cree en ti. ¡A fondo hasta la meta!',
    ],
    leader: [
      '¡Vas primero, {n}! Controla tu ritmo y defiende el interior con calma.',
      'Liderando la carrera, {n}. Preciso en cada ápice, la victoria es tuya.',
      '¡Punta de carrera! Mantén las manos suaves, estás volando.',
    ],
    finishWin: [
      '¡Bandera a cuadros! ¡Sí, {n}! ¡Qué victoria tan enorme para el equipo!',
      '¡Ganaste, {n}! Una carrera impecable de principio a fin. ¡Campeón!',
      '¡Primera posición! Todo el esfuerzo valió la pena, ¡enhorabuena {n}!',
    ],
    finishPodium: [
      '¡Bandera a cuadros, {n}! ¡Gran podio, te lo ganaste a pulso!',
      '¡Final de crack, {n}! Excelente ritmo, todo el equipo te aplaude.',
    ],
    finishOther: [
      'Gran carrera, {n}. Luchaste hasta la bandera a cuadros y eso se respeta.',
      'Buen trabajo, {n}. Cada vuelta sumas experiencia, en la próxima vamos más fuerte.',
    ],
    motivate: [
      'Te vemos volar, {n}. Ojos en el vértice, confía en tu talento.',
      '¡Qué buen ritmo, {n}! Suelta el freno un instante antes y ganas tiempo limpio.',
      'El kart se ve pegado al asfalto. Confía en el agarre y ataca la salida.',
      'Desde pits te vemos muy sólido, {n}. Cada vuelta manejas más fino.',
      'Respira hondo en la recta, {n}, y ataca cada curva con decisión.',
      'No mires los espejos, {n}, mira el próximo ápice. ¡Tú puedes!',
      'Parciales muy competitivos. Mantén esa calma y vas a volar.',
      '¡Ánimo, {n}! La constancia gana campeonatos, mantén las manos suaves.',
      'Están rodando rápido, pero tú tienes el corazón y la trazada para superarlos.',
      '¡Sigue empujando, {n}! Confiamos cien por ciento en tu manejo.',
      'Vas con un flow increíble, {n}. Mantén esa trazada limpia.',
      'Tu ritmo de carrera es brutal. No te guardes nada en el siguiente sector.',
      'Excelente trabajo con el acelerador, la salida de curva se ve potentísima.',
      'Aquí en el muro estamos vibrando contigo, {n}. ¡A por todas!',
      'Cada metro que trazas fino te acerca al podio. Sigue enfocado.',
      'Buen control de neumáticos, {n}. Tienes kart de sobra para rematar fuerte.',
    ],
  };

  function getPlayerRacePosition(eng) {
    const karts = eng?.karts;
    if (!Array.isArray(karts) || !karts.length) return 1;
    const sorted = [...karts].sort((a, b) => (b.state?.totalProgress || 0) - (a.state?.totalProgress || 0));
    const idx = sorted.findIndex((k) => k.state?.isPlayer);
    return idx >= 0 ? idx + 1 : 1;
  }

  function scanNearbyRivals(eng, st) {
    const karts = eng?.karts;
    if (!Array.isArray(karts) || karts.length < 2) return { aheadDist: 999, behindDist: 999 };
    const fwdX = Math.sin(st.heading || 0);
    const fwdZ = Math.cos(st.heading || 0);
    const rgtX = -Math.cos(st.heading || 0);
    const rgtZ = Math.sin(st.heading || 0);
    let aheadDist = 999;
    let behindDist = 999;
    for (let i = 0; i < karts.length; i++) {
      const ks = karts[i]?.state;
      if (!ks || ks === st || ks.isPlayer) continue;
      if (Math.abs((ks.pos?.y || 0) - (st.pos?.y || 0)) > 2) continue;
      const dx = (ks.pos?.x || 0) - (st.pos?.x || 0);
      const dz = (ks.pos?.z || 0) - (st.pos?.z || 0);
      const fwd = dx * fwdX + dz * fwdZ;
      const lat = Math.abs(dx * rgtX + dz * rgtZ);
      if (lat > 5.5) continue;
      if (fwd > 1.2 && fwd < aheadDist) aheadDist = fwd;
      if (fwd < -1.2 && -fwd < behindDist) behindDist = -fwd;
    }
    return { aheadDist, behindDist };
  }

  function upcomingCurveAhead(eng, st) {
    const samples = eng?.trackBuild?.trackData?.samples;
    if (!Array.isArray(samples) || !samples.length) return 0;
    const n = samples.length;
    const idx = ((st.sampleIndex || 0) % n + n) % n;
    let maxC = 0;
    for (let k = 6; k <= 16; k++) {
      const ab = Math.abs(samples[(idx + k) % n]?.curvature || 0);
      if (ab > maxC) maxC = ab;
    }
    return maxC;
  }

  function updatePitRadio(eng, activeRace) {
    if (!eng) return;
    const phase = eng.phase || '';
    const prevPhase = state.radioPrevPhase;
    state.radioPrevPhase = phase;
    const now = Date.now();

    // Keep Chrome speechSynthesis alive if paused mid-utterance
    if (radioSpeaking && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        if (window.speechSynthesis.paused) window.speechSynthesis.resume();
      } catch {}
    }

    if (phase === 'finished' && prevPhase === 'racing') {
      const pos = getPlayerRacePosition(eng);
      const isPractice = eng.settings?.mode === 'timeTrial';
      if (isPractice) {
        speakPitCrew(pickLine('finishPodium', RADIO_LINES.finishPodium), true);
      } else if (pos === 1) {
        speakPitCrew(pickLine('finishWin', RADIO_LINES.finishWin), true);
      } else if (pos <= 3) {
        speakPitCrew(pickLine('finishPodium', RADIO_LINES.finishPodium), true);
      } else {
        speakPitCrew(pickLine('finishOther', RADIO_LINES.finishOther), true);
      }
      return;
    }

    if (!activeRace) {
      state.radioOffTrackSince = 0;
      if (phase === 'menu' || phase === 'idle') {
        radioCountdownSpoken = false;
      }
      return;
    }

    const player = eng.getPlayerEntity?.();
    const st = player?.state;
    if (!st) return;

    const pos = getPlayerRacePosition(eng);
    const lap = st.lap || 1;
    const totalLaps = eng.settings?.laps || 3;
    const best = Number(st.bestLapMs) || 0;
    const isPractice = eng.settings?.mode === 'timeTrial';

    if (phase === 'countdown') {
      if (!radioCountdownSpoken) {
        radioCountdownSpoken = true;
        radioTireWarnSpoken = false;
        radioDmgWarnSpoken = false;
        speakPitCrew(pickLine('countdown', RADIO_LINES.countdown), true);
      }
      return;
    }

    if (phase === 'racing' && prevPhase !== 'racing') {
      state.radioPrevPos = pos;
      state.radioPrevLap = lap;
      state.radioPrevBest = best;
      state.radioFinalLapSpoken = false;
      radioCountdownSpoken = false;
      radioTireWarnSpoken = false;
      radioDmgWarnSpoken = false;
      radioLastCornerAt = now;
      radioLastBattleAt = now;
      state.radioNextIntervalMs = 4200 + Math.floor(Math.random() * 2200);
      speakPitCrew(pickLine('start', RADIO_LINES.start), true);
      return;
    }

    if (phase !== 'racing') return;

    // Personal best lap (high priority event)
    if (best > 0 && best !== state.radioPrevBest && state.radioPrevBest >= 0) {
      const improved = state.radioPrevBest === 0 || best < state.radioPrevBest;
      state.radioPrevBest = best;
      if (improved && lap > 1) {
        speakPitCrew(pickLine('bestLap', RADIO_LINES.bestLap), false);
        return;
      }
    }

    // Lap transitions: Final lap or encouraging new lap callout
    if (lap !== state.radioPrevLap && lap > state.radioPrevLap) {
      state.radioPrevLap = lap;
      if (!isPractice && lap === totalLaps && totalLaps > 1 && !state.radioFinalLapSpoken) {
        state.radioFinalLapSpoken = true;
        speakPitCrew(pickLine('finalLap', RADIO_LINES.finalLap), true);
        return;
      }
      speakPitCrew(pickLine('lapStart', RADIO_LINES.lapStart), false);
      return;
    }
    state.radioPrevLap = lap;

    // Overtake / lost position (race mode with >= 2 karts)
    if (!isPractice && (eng.karts?.length || 0) >= 2 && state.radioPrevPos > 0 && pos !== state.radioPrevPos) {
      const gained = pos < state.radioPrevPos;
      state.radioPrevPos = pos;
      if (gained && pos === 1) {
        speakPitCrew(pickLine('leader', RADIO_LINES.leader), false);
      } else {
        speakPitCrew(pickLine(gained ? 'overtake' : 'lostPos', gained ? RADIO_LINES.overtake : RADIO_LINES.lostPos), false);
      }
      return;
    }
    state.radioPrevPos = pos;

    // Off-track gentle coaching
    if (st.surface && st.surface !== 'asphalt' && st.surface !== 'kerb') {
      if (!state.radioOffTrackSince) state.radioOffTrackSince = now;
      else if (now - state.radioOffTrackSince > 1900) {
        state.radioOffTrackSince = now + 7000;
        speakPitCrew(pickLine('offTrack', RADIO_LINES.offTrack), false);
        return;
      }
    } else {
      state.radioOffTrackSince = 0;
    }

    // Tire wear / damage motivating reminders
    if (!radioTireWarnSpoken && typeof st.tireWear === 'number' && st.tireWear <= 45) {
      radioTireWarnSpoken = true;
      speakPitCrew(`Cuida un poco las gomas al trazar, ${firstPilotWord()}. Todavía tienes ritmo de sobra para rematar.`, false);
      return;
    }
    if (!radioDmgWarnSpoken && typeof st.damage === 'number' && st.damage <= 60) {
      radioDmgWarnSpoken = true;
      speakPitCrew(`Cabeza fría tras los toques, ${firstPilotWord()}. El kart sigue fuerte, no te rindas.`, false);
      return;
    }

    // Continuous lively pit-wall commentary: speak cleanly 4-6.5s after previous utterance ends!
    if (isSpeechBusy(now)) return;
    if (now - radioLastEndAt < state.radioNextIntervalMs) return;

    state.radioNextIntervalMs = 4200 + Math.floor(Math.random() * 2400);

    // Choose the most exciting live racing context
    const rivals = scanNearbyRivals(eng, st);
    const curve = upcomingCurveAhead(eng, st);

    if (st.drafting && now - radioLastBattleAt > 9000) {
      radioLastBattleAt = now;
      speakPitCrew(pickLine('draft', RADIO_LINES.draft), false);
    } else if (!isPractice && rivals.aheadDist < 12.5 && now - radioLastBattleAt > 8500) {
      radioLastBattleAt = now;
      speakPitCrew(pickLine('battleAhead', RADIO_LINES.battleAhead), false);
    } else if (!isPractice && rivals.behindDist < 10.5 && now - radioLastBattleAt > 9000) {
      radioLastBattleAt = now;
      speakPitCrew(pickLine('battleBehind', RADIO_LINES.battleBehind), false);
    } else if (curve > 0.036 && (st.speedMs || 0) > 13 && now - radioLastCornerAt > 14000) {
      radioLastCornerAt = now;
      speakPitCrew(pickLine('cornerAhead', RADIO_LINES.cornerAhead), false);
    } else if ((st.speedMs || 0) >= 17.8 && Math.random() < 0.35) {
      speakPitCrew(pickLine('fastStraight', RADIO_LINES.fastStraight), false);
    } else if (!isPractice && pos === 1 && Math.random() < 0.4) {
      speakPitCrew(pickLine('leader', RADIO_LINES.leader), false);
    } else {
      speakPitCrew(pickLine('motivate', RADIO_LINES.motivate), false);
    }
  }

  // Loop watching engine phase to show/hide dynamic racing controls, online mic toggle, and pit radio
  function startPhaseLoop() {
    setInterval(() => {
      updateLandscapeGate();
      const eng = getEngine();
      const hud = document.getElementById('apex-drive-hud');
      const micBtn = document.getElementById('apex-online-mic-btn');
      const welcome = document.getElementById('pantalla-usuario');
      const welcomeOpen = welcome && welcome.style.display !== 'none';
      const activeRace = !!(eng && (eng.phase === 'racing' || eng.phase === 'countdown') && !welcomeOpen && !state.openModal);
      const inRaceHud = !isPortrait() && activeRace;
      if (hud) hud.classList.toggle('visible', inRaceHud);
      const vig = document.getElementById('apex-cine-vignette');
      if (vig) vig.classList.toggle('visible', inRaceHud);
      if (micBtn) {
        const showMic = inRaceHud && Boolean(eng?.isOnlineRace && state.onlineRoom);
        micBtn.classList.toggle('visible', showMic);
      }
      if (!inRaceHud && eng?.touchControls) {
        eng.touchControls.left = false;
        eng.touchControls.right = false;
        eng.touchControls.throttle = false;
        eng.touchControls.brake = false;
        eng.touchControls.steerAnalog = 0;
      }
      updatePitRadio(eng, activeRace);
    }, 180);
  }

  // Pro 3D Visual Quality Engine: sharp PCFSoft shadows, max anisotropy, PBR calibration & ACES grading
  function buildCineVignette() {
    if (document.getElementById('apex-cine-vignette')) return;
    const vig = document.createElement('div');
    vig.id = 'apex-cine-vignette';
    vig.setAttribute('aria-hidden', 'true');
    document.body.appendChild(vig);
  }

  function calibrateTexturesAndMaterials(eng) {
    if (!eng?.scene || !eng?.renderer) return;
    const maxAniso = Math.min(eng.renderer.capabilities?.getMaxAnisotropy?.() || 4, 16);
    const texSlots = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'bumpMap', 'emissiveMap'];
    const visitedMats = new Set();

    eng.scene.traverse((obj) => {
      const mats = obj.material ? (Array.isArray(obj.material) ? obj.material : [obj.material]) : null;
      if (!mats) return;
      for (const m of mats) {
        if (!m || visitedMats.has(m)) continue;
        visitedMats.add(m);

        // Max anisotropic filtering on every texture for crystal-sharp distant asphalt & kerbs
        for (const slot of texSlots) {
          const tex = m[slot];
          if (tex && typeof tex.anisotropy === 'number' && tex.anisotropy < maxAniso) {
            tex.anisotropy = maxAniso;
            tex.needsUpdate = true;
          }
        }

        // PBR material contrast tuning (only on standard/physical materials)
        if (!m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial) continue;
        const metal = typeof m.metalness === 'number' ? m.metalness : 0;
        const rough = typeof m.roughness === 'number' ? m.roughness : 0.5;
        let dirty = false;

        if (metal >= 0.65) {
          // Polished metals: exhausts, rims, chassis tubing, axles
          m.envMapIntensity = Math.max(m.envMapIntensity || 1, 1.95);
          if (rough > 0.28) { m.roughness = 0.24; dirty = true; }
        } else if (m.isMeshPhysicalMaterial || (metal >= 0.08 && rough <= 0.42)) {
          // Glossy painted fiberglass bodywork & racing helmets
          m.envMapIntensity = Math.max(m.envMapIntensity || 1, 1.72);
          if (m.isMeshPhysicalMaterial) {
            m.clearcoat = 1.0;
            m.clearcoatRoughness = Math.min(m.clearcoatRoughness ?? 0.08, 0.09);
          }
          dirty = true;
        } else if (rough >= 0.80) {
          // Matte rubber tires, gravel, grass — kill plastic shine so glossy kart pops
          m.envMapIntensity = Math.min(m.envMapIntensity || 1, 0.36);
        } else if (m.normalMap || m.bumpMap) {
          // Track asphalt & painted kerbs: subtle sky reflection + deeper surface relief
          m.envMapIntensity = Math.max(m.envMapIntensity || 1, 1.18);
          if (m.normalScale && typeof m.normalScale.set === 'function' && !m.userData?.__apexNormBoosted) {
            m.normalScale.set(Math.min(m.normalScale.x * 1.18, 1.65), Math.min(m.normalScale.y * 1.18, 1.65));
            m.userData = m.userData || {};
            m.userData.__apexNormBoosted = true;
          }
        }

        if (dirty) m.needsUpdate = true;
      }
    });
  }

  function applyProLightingGrade(eng) {
    if (!eng?.renderer || !eng?.scene) return;
    const preset = eng.settings?.lighting || 'day';
    const r = eng.renderer;

    if (!eng.isSoftwareGl) {
      const targetPr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 900 ? 2 : 2.5);
      if (Math.abs((r.getPixelRatio?.() || 1) - targetPr) > 0.05) {
        r.setPixelRatio(targetPr);
      }
      r.shadowMap.enabled = true;
      r.shadowMap.type = 2; // THREE.PCFSoftShadowMap
    }

    if (eng.sunLight?.shadow) {
      const cam = eng.sunLight.shadow.camera;
      if (cam) {
        cam.left = -26;
        cam.right = 26;
        cam.top = 26;
        cam.bottom = -26;
        cam.near = 6;
        cam.far = 165;
        cam.updateProjectionMatrix?.();
      }
      eng.sunLight.shadow.bias = -0.00018;
      eng.sunLight.shadow.normalBias = 0.014;
      eng.sunLight.shadow.radius = 1.8;
    }

    // High-contrast cinematic lighting & cleaner atmospheric depth per preset
    if (preset === 'day') {
      eng.sunLight?.color?.set?.('#fff2d4');
      if (eng.sunLight) eng.sunLight.intensity = 3.35;
      eng.hemiLight?.color?.set?.('#7ec0ff');
      eng.hemiLight?.groundColor?.set?.('#3a4630');
      if (eng.hemiLight) eng.hemiLight.intensity = 0.54;
      eng.rimLight?.color?.set?.('#93c5fd');
      if (eng.rimLight) eng.rimLight.intensity = 0.72;
      if (eng.scene.fog && typeof eng.scene.fog.density === 'number') {
        eng.scene.fog.density = 0.00095;
        eng.scene.fog.color?.set?.('#aacae8');
      }
      r.toneMappingExposure = 1.12;
      if (r.domElement) r.domElement.style.filter = 'contrast(1.10) saturate(1.14) brightness(1.01)';
    } else if (preset === 'sunset') {
      eng.sunLight?.color?.set?.('#ffaf61');
      if (eng.sunLight) eng.sunLight.intensity = 3.25;
      eng.hemiLight?.color?.set?.('#7483bf');
      eng.hemiLight?.groundColor?.set?.('#2f221d');
      if (eng.hemiLight) eng.hemiLight.intensity = 0.45;
      eng.rimLight?.color?.set?.('#fda4af');
      if (eng.rimLight) eng.rimLight.intensity = 0.78;
      if (eng.scene.fog && typeof eng.scene.fog.density === 'number') {
        eng.scene.fog.density = 0.0012;
      }
      r.toneMappingExposure = 1.14;
      if (r.domElement) r.domElement.style.filter = 'contrast(1.12) saturate(1.18) brightness(1.02)';
    } else {
      eng.sunLight?.color?.set?.('#dbeafe');
      if (eng.sunLight) eng.sunLight.intensity = 2.25;
      if (eng.hemiLight) eng.hemiLight.intensity = 0.40;
      eng.rimLight?.color?.set?.('#60a5fa');
      if (eng.rimLight) eng.rimLight.intensity = 0.88;
      if (eng.scene.fog && typeof eng.scene.fog.density === 'number') {
        eng.scene.fog.density = 0.0016;
      }
      r.toneMappingExposure = 1.22;
      if (r.domElement) r.domElement.style.filter = 'contrast(1.16) saturate(1.10) brightness(1.06)';
    }
  }

  function setupProGraphics() {
    let tries = 0;
    const attach = () => {
      const eng = getEngine();
      if (!eng || !eng.renderer || !eng.scene) {
        if (++tries < 40) setTimeout(attach, 250);
        return;
      }
      if (eng.__apexProGraphicsInstalled) return;
      eng.__apexProGraphicsInstalled = true;

      try {
        applyProLightingGrade(eng);
        calibrateTexturesAndMaterials(eng);

        if (typeof eng.applyLightingPreset === 'function') {
          const origApply = eng.applyLightingPreset.bind(eng);
          eng.applyLightingPreset = (preset) => {
            const out = origApply(preset);
            try {
              applyProLightingGrade(eng);
              calibrateTexturesAndMaterials(eng);
            } catch {}
            return out;
          };
        }

        if (typeof eng.rebuildWorld === 'function') {
          const origRebuild = eng.rebuildWorld.bind(eng);
          eng.rebuildWorld = (settings) => {
            const out = origRebuild(settings);
            try {
              calibrateTexturesAndMaterials(eng);
              applyProLightingGrade(eng);
            } catch {}
            return out;
          };
        }
      } catch (err) {
        console.warn('Pro graphics upgrade skipped:', err?.message || err);
      }
    };
    attach();
  }

  function onAuthChanged(evt) {
    const d = evt?.detail || {};
    state.googleReady = Boolean(d.ready);
    state.googleAvailable = d.available !== false;
    state.googleUser = d.user || null;
    state.googleProfile = d.profile || null;
    state.googleCircuitRecords = d.circuitRecords || {};
    state.googleHistory = d.history || [];

    if (state.googleUser && state.googleProfile) {
      const emailPrefix = String(state.googleUser.email || '').split('@')[0] || '';
      const mergedName = String(
        state.googleProfile.displayName ||
          state.googleUser.displayName ||
          emailPrefix ||
          state.pilotName ||
          'Piloto'
      ).slice(0, 18);
      syncPilotToEngine(mergedName);
      const inp = document.getElementById('apex-pilot-input');
      if (inp) inp.value = mergedName;
      state.records = {
        name: mergedName,
        races: state.googleProfile.races || 0,
        wins: state.googleProfile.wins || 0,
        bestLapMs: state.googleProfile.bestLapMs > 0 ? state.googleProfile.bestLapMs : null,
        bestByCircuit: { ...state.googleCircuitRecords },
      };
      localStorage.setItem(STORAGE_RECORDS, JSON.stringify(state.records));
    }
    updateHomeStats();
    renderGoogleSlot();
    refreshTopBar();
  }

  // Boot
  function init() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.getVoices();
        window.speechSynthesis.addEventListener?.('voiceschanged', () => {
          pickNaturalSpanishVoice();
        });
      } catch {}
    }
    window.addEventListener('apex:auth-changed', onAuthChanged);
    window.addEventListener('resize', updateLandscapeGate);
    window.addEventListener('orientationchange', updateLandscapeGate);
    if (screen.orientation && screen.orientation.addEventListener) {
      screen.orientation.addEventListener('change', updateLandscapeGate);
    }
    injectStyles();
    buildLandscapeGate();
    buildHomeScreen();
    buildTopBar();
    buildDriveHud();
    buildCineVignette();
    buildPitRadioBanner();
    buildOnlineMicButton();
    startPhaseLoop();
    loadPilotRecords(state.pilotName);
    loadCustomTracks();
    setupPwaInstall();
    setupProGraphics();
    // Wait briefly for React engine mount so custom tracks register inside s2/e2
    let trackTries = 0;
    const retryTracks = setInterval(() => {
      if (window.__APEX_TRACK_API__) {
        loadCustomTracks();
        clearInterval(retryTracks);
      } else if (++trackTries >= 40) {
        clearInterval(retryTracks);
      }
    }, 250);
  }

  function setupPwaInstall() {
    let deferredPrompt = null;
    const isStandalone = () =>
      window.matchMedia?.('(display-mode: standalone), (display-mode: fullscreen)').matches ||
      window.navigator.standalone === true;
    const isIosSafari = () => {
      const ua = window.navigator.userAgent || '';
      const isIos = /iPad|iPhone|iPod/.test(ua) && !window.MSStream;
      const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|OPiOS|EdgiOS/.test(ua);
      return isIos && isSafari;
    };

    const getBtn = () => document.getElementById('apex-home-install-btn');
    const getHint = () => document.getElementById('apex-home-install-hint');

    const hideInstallUi = () => {
      const btn = getBtn();
      const hint = getHint();
      if (btn) btn.style.display = 'none';
      if (hint) hint.style.display = 'none';
    };

    const syncInstallButton = () => {
      const btn = getBtn();
      if (!btn) return;
      if (isStandalone()) {
        hideInstallUi();
        return;
      }
      if (deferredPrompt || isIosSafari()) {
        btn.style.display = 'inline-flex';
      }
    };

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      syncInstallButton();
    });

    window.addEventListener('appinstalled', () => {
      deferredPrompt = null;
      hideInstallUi();
    });

    const btn = getBtn();
    if (btn) {
      btn.addEventListener('click', async () => {
        if (isStandalone()) {
          hideInstallUi();
          return;
        }
        if (deferredPrompt) {
          deferredPrompt.prompt();
          try {
            const choice = await deferredPrompt.userChoice;
            if (choice && choice.outcome === 'accepted') hideInstallUi();
          } catch {}
          deferredPrompt = null;
          return;
        }
        const hint = getHint();
        if (hint && isIosSafari()) {
          hint.style.display = hint.style.display === 'block' ? 'none' : 'block';
        }
      });
    }

    syncInstallButton();
  }

  // === Victory / Defeat Ceremony Audio (Spanish MP3, zero subtitles) ===
  const RESULT_WIN_LINES = [
    '¡Impresionante, {n}! ¡Eres el campeón! Sube al podio y levanta esa copa, te lo ganaste con pura velocidad.',
    '¡Victoria total, {n}! Nadie te pudo alcanzar hoy. ¡Disfruta el podio y levanta la copa de oro!',
    '¡Histórico, {n}! Primer lugar merecido de principio a fin. Todo el equipo celebra contigo, ¡campeón!',
  ];
  const RESULT_PODIUM_LINES = [
    '¡Excelente trabajo, {n}! Lograste podio hoy. ¡Felicidades, a celebrarlo con el equipo!',
    '¡Grande, {n}! Terminaste entre los mejores. ¡Sube al podio y disfruta tu trofeo!',
    '¡Brillante carrera, {n}! Este podio sabe a victoria. En la próxima vamos por el primer lugar.',
  ];
  const RESULT_ENCOURAGE_LINES = [
    '¡Buena pelea, {n}! Hoy no se dio el podio, pero tu ritmo fue muy fuerte. ¡En la próxima la copa es tuya!',
    '¡Cabeza en alto, {n}! Los campeones se forman carrera a carrera. Respira hondo y volvemos más rápidos.',
    '¡No te rindas, {n}! Diste un gran espectáculo en pista. Ajusta la trazada y en la siguiente ganamos.',
    '¡Ánimo, {n}! Todo el equipo cree en ti. Aprende de cada curva y sal con todo en la revancha.',
  ];

  let lastResultAudioAt = 0;

  function playCeremonyFanfare(kind) {
    const ctx = getRadioAudioCtx();
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const now = ctx.currentTime;
      const notes = kind === 'win'
        ? [523.25, 659.25, 783.99, 1046.5]
        : kind === 'podium'
          ? [440, 554.37, 659.25, 880]
          : [392, 440, 493.88, 523.25];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = kind === 'encourage' ? 'triangle' : 'sawtooth';
        osc.frequency.setValueAtTime(freq, now + idx * 0.13);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.13);
        gain.gain.exponentialRampToValueAtTime(kind === 'encourage' ? 0.045 : 0.055, now + idx * 0.13 + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.13 + 0.42);
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = kind === 'encourage' ? 1200 : 2200;
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.13);
        osc.stop(now + idx * 0.13 + 0.45);
      });
    } catch {}
  }

  window.__APEX_RACE_RESULT_AUDIO__ = ({ position = 1, replay = false } = {}) => {
    const now = Date.now();
    if (!replay && now - lastResultAudioAt < 3500) return;
    lastResultAudioAt = now;
    const pos = Math.max(1, Number(position) || 1);
    const name = firstPilotWord();
    const pool = pos === 1 ? RESULT_WIN_LINES : pos <= 3 ? RESULT_PODIUM_LINES : RESULT_ENCOURAGE_LINES;
    const kind = pos === 1 ? 'win' : pos <= 3 ? 'podium' : 'encourage';
    const raw = pool[Math.floor(Math.random() * pool.length)];
    const line = String(raw || '').replace(/\{n\}/g, name);
    playCeremonyFanfare(kind);
    setTimeout(() => {
      speakPitCrew(line, true, true);
    }, 320);
  };

  // === Realistic Animated Champion Podium Ceremony (DPR-scaled Canvas2D, zero extra WebGL context) ===
  function mountPodiumCeremony(container, { standings = [], playerPosition = 1 } = {}) {
    if (!container) return () => {};
    container.innerHTML = '';
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'display:block;width:100%;height:100%;';
    container.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    if (!ctx) return () => {};

    const p1 = standings[0] || { name: 'Campeón', color: '#dc2626', number: '01' };
    const p2 = standings[1] || { name: 'Segundo', color: '#2563eb', number: '02' };
    const p3 = standings[2] || { name: 'Tercero', color: '#16a34a', number: '03' };

    const confettiColors = ['#facc15', '#ef4444', '#f8fafc', '#38bdf8', '#22c55e', '#f59e0b'];
    const confetti = Array.from({ length: 72 }, (_, i) => ({
      x: Math.random(),
      y: -0.15 - Math.random() * 0.9,
      vx: (Math.random() - 0.5) * 0.14,
      vy: 0.24 + Math.random() * 0.28,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 7,
      w: 5 + Math.random() * 5,
      h: 3 + Math.random() * 3,
      color: confettiColors[i % confettiColors.length],
    }));

    const flashes = Array.from({ length: 14 }, () => ({
      x: 0.04 + Math.random() * 0.92,
      y: 0.36 + Math.random() * 0.2,
      phase: Math.random() * 6.28,
      speed: 2.2 + Math.random() * 3.5,
    }));

    const crowd = Array.from({ length: 42 }, (_, i) => ({
      x: (i + 0.5) / 42,
      h: 10 + (i * 17 % 7),
      phase: i * 0.9,
    }));

    function drawTrophy(x, y, scale, shine) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);

      if (shine > 0) {
        const rg = ctx.createRadialGradient(0, -14, 1, 0, -14, 24 + shine * 10);
        rg.addColorStop(0, `rgba(255, 240, 150, ${0.75 * shine})`);
        rg.addColorStop(0.5, `rgba(250, 204, 21, ${0.28 * shine})`);
        rg.addColorStop(1, 'rgba(250, 204, 21, 0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(0, -14, 34, 0, Math.PI * 2);
        ctx.fill();
      }

      // Base
      ctx.fillStyle = '#1e1b18';
      ctx.fillRect(-9, 2, 18, 6);
      ctx.fillStyle = '#d4af37';
      ctx.fillRect(-7, 0, 14, 2.5);
      // Stem
      ctx.fillStyle = '#b45309';
      ctx.fillRect(-2.6, -7, 5.2, 7.5);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(-5, -8, 10, 2.2);
      // Cup handles
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(-10, -16, 5, Math.PI * 0.45, Math.PI * 1.55);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(10, -16, 5, -Math.PI * 0.55, Math.PI * 0.55);
      ctx.stroke();
      // Cup bowl
      const cg = ctx.createLinearGradient(-10, -24, 10, -8);
      cg.addColorStop(0, '#92400e');
      cg.addColorStop(0.32, '#fde047');
      cg.addColorStop(0.6, '#fef9c3');
      cg.addColorStop(0.85, '#eab308');
      cg.addColorStop(1, '#78350f');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.moveTo(-10.5, -24);
      ctx.lineTo(10.5, -24);
      ctx.bezierCurveTo(10.5, -10, 6.5, -8, 0, -7.5);
      ctx.bezierCurveTo(-6.5, -8, -10.5, -10, -10.5, -24);
      ctx.closePath();
      ctx.fill();
      // Specular rim
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillRect(-9, -24, 18, 2);
      ctx.restore();
    }

    function drawDriver({ x, footY, scale, suitColor, number, walkPhase, walkAmt, armL, armR, clapPhase, isOfficial, holdOffset }) {
      ctx.save();
      ctx.translate(x, footY);
      ctx.scale(scale, scale);

      const bob = Math.abs(Math.sin(walkPhase)) * 3.5 * walkAmt;
      const stride = Math.sin(walkPhase) * 9.5 * walkAmt;
      const bendL = Math.max(0, Math.cos(walkPhase)) * 4 * walkAmt;
      const bendR = Math.max(0, -Math.cos(walkPhase)) * 4 * walkAmt;

      // Ground contact shadow
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.beginPath();
      ctx.ellipse(0, 1, 14, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Legs
      ctx.lineCap = 'round';
      ctx.lineWidth = 7.2;
      ctx.strokeStyle = isOfficial ? '#1e293b' : suitColor;
      // Left leg
      ctx.beginPath();
      ctx.moveTo(-4.5, -24 - bob);
      ctx.lineTo(-5.5 + stride * 0.45, -12 - bob * 0.5 - bendL);
      ctx.lineTo(-6 + stride, -1.5);
      ctx.stroke();
      // Right leg
      ctx.beginPath();
      ctx.moveTo(4.5, -24 - bob);
      ctx.lineTo(5.5 - stride * 0.45, -12 - bob * 0.5 - bendR);
      ctx.lineTo(6 - stride, -1.5);
      ctx.stroke();
      // Racing boots
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(-6 + stride + 1.5, -1, 5.2, 2.8, 0, 0, Math.PI * 2);
      ctx.ellipse(6 - stride + 1.5, -1, 5.2, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Torso
      const torsoY = -50 - bob;
      ctx.fillStyle = isOfficial ? '#0f172a' : suitColor;
      ctx.beginPath();
      ctx.roundRect(-11, torsoY, 22, 28, 7);
      ctx.fill();
      if (!isOfficial) {
        // White racing chest stripe + belt
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillRect(-3, torsoY + 1, 6, 25);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-11, torsoY + 21, 22, 4);
        if (number) {
          ctx.fillStyle = '#0f172a';
          ctx.font = 'bold 8.5px system-ui,sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(String(number).slice(0, 2), 0, torsoY + 15);
        }
      } else {
        // Official tie & jacket lapel
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(-4, torsoY);
        ctx.lineTo(4, torsoY);
        ctx.lineTo(0, torsoY + 12);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(-1.5, torsoY + 3, 3, 12);
      }

      // Arms (angle: 0 = down, -PI/2 = straight out, -PI = straight up)
      const drawArm = (side, angle, clapAmt) => {
        ctx.save();
        ctx.translate(side * 10.5, torsoY + 5);
        const swing = walkAmt * Math.sin(walkPhase) * side * 0.48;
        const a = angle + swing + (clapAmt ? Math.sin(clapAmt) * 0.25 * side : 0);
        ctx.rotate(a);
        ctx.strokeStyle = isOfficial ? '#1e293b' : suitColor;
        ctx.lineWidth = 6.2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, 21);
        ctx.stroke();
        // Glove / hand
        ctx.fillStyle = isOfficial ? '#f1c27d' : '#f8fafc';
        ctx.beginPath();
        ctx.arc(0, 22, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      drawArm(-1, armL, clapPhase);
      drawArm(1, armR, clapPhase);

      // Head / Helmet
      const headY = torsoY - 10;
      if (isOfficial) {
        ctx.fillStyle = '#f1c27d';
        ctx.beginPath();
        ctx.arc(0, headY, 8.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(0, headY - 2, 8.4, Math.PI, Math.PI * 2);
        ctx.fill();
      } else {
        const hg = ctx.createRadialGradient(-3, headY - 4, 2, 0, headY, 12);
        hg.addColorStop(0, '#ffffff');
        hg.addColorStop(0.45, suitColor);
        hg.addColorStop(1, '#090d16');
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.ellipse(0, headY, 10.2, 10.8, 0, 0, Math.PI * 2);
        ctx.fill();
        // Iridescent visor
        const vg = ctx.createLinearGradient(-8, headY - 3, 8, headY + 4);
        vg.addColorStop(0, '#0ea5e9');
        vg.addColorStop(0.45, '#0f172a');
        vg.addColorStop(1, '#facc15');
        ctx.fillStyle = vg;
        ctx.beginPath();
        ctx.roundRect(-8.2, headY - 3.6, 16.4, 6.2, 3);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.fillRect(-6, headY - 2.6, 5, 1.5);
      }

      if (holdOffset) {
        drawTrophy(holdOffset.x, holdOffset.y, holdOffset.scale, holdOffset.shine || 0);
      }
      ctx.restore();
    }

    const easeOutCubic = (x) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
    const easeInOut = (x) => {
      const v = Math.max(0, Math.min(1, x));
      return v < 0.5 ? 2 * v * v : 1 - Math.pow(-2 * v + 2, 2) / 2;
    };

    let rafId = 0;
    const t0 = performance.now();

    function frame(now) {
      const rect = container.getBoundingClientRect();
      const w = Math.max(260, Math.round(rect.width));
      const h = Math.max(180, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const elapsed = (now - t0) / 1000;
      const cx = w * 0.5;
      const floorY = h * 0.88;
      const unit = Math.min(w / 460, h / 230);

      // Night stadium sky gradient
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#070b14');
      sky.addColorStop(0.45, '#111b30');
      sky.addColorStop(0.75, '#1d1624');
      sky.addColorStop(1, '#090c14');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Sweeping volumetric stadium spotlights
      const sweep = Math.sin(elapsed * 0.85) * 0.2;
      const drawBeam = (ox, angle, color, alpha) => {
        ctx.save();
        ctx.translate(ox, 0);
        ctx.rotate(angle);
        const bg = ctx.createLinearGradient(0, 0, 0, h * 1.1);
        bg.addColorStop(0, color.replace('A', String(alpha)));
        bg.addColorStop(1, color.replace('A', '0'));
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.moveTo(-16, 0);
        ctx.lineTo(16, 0);
        ctx.lineTo(84, h * 1.1);
        ctx.lineTo(-84, h * 1.1);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };
      drawBeam(w * 0.22, -0.26 + sweep, 'rgba(250, 204, 21, A)', 0.22);
      drawBeam(w * 0.78, 0.26 - sweep, 'rgba(56, 189, 248, A)', 0.2);
      drawBeam(cx, Math.sin(elapsed * 0.6) * 0.12, 'rgba(255, 244, 194, A)', 0.18);

      // Grandstand silhouettes + cheering bounce
      ctx.fillStyle = 'rgba(8, 12, 22, 0.9)';
      ctx.fillRect(0, h * 0.36, w, h * 0.36);
      const cheer = elapsed > 3.6 ? 1 : 0.25;
      crowd.forEach((c) => {
        const px = c.x * w;
        const bounce = Math.abs(Math.sin(elapsed * 5 + c.phase)) * 4 * cheer;
        ctx.fillStyle = 'rgba(20, 28, 46, 0.95)';
        ctx.beginPath();
        ctx.arc(px, h * 0.56 - c.h * 0.45 - bounce, 3.8 * unit, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(px - 4.2 * unit, h * 0.56 - bounce, 8.4 * unit, 16 * unit);
      });

      // Camera flashes in the crowd
      flashes.forEach((f) => {
        const pulse = Math.pow(Math.max(0, Math.sin(elapsed * f.speed + f.phase)), 18);
        if (pulse > 0.08) {
          const fx = f.x * w;
          const fy = f.y * h;
          const fg = ctx.createRadialGradient(fx, fy, 0.5, fx, fy, 16 * unit);
          fg.addColorStop(0, `rgba(255,255,255,${pulse * 0.95})`);
          fg.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = fg;
          ctx.beginPath();
          ctx.arc(fx, fy, 16 * unit, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      // Stage floor & red carpet
      const floorGrad = ctx.createLinearGradient(0, h * 0.68, 0, h);
      floorGrad.addColorStop(0, '#171d2c');
      floorGrad.addColorStop(1, '#090c13');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, h * 0.68, w, h * 0.32);

      // Red carpet
      ctx.fillStyle = '#991b1b';
      ctx.beginPath();
      ctx.moveTo(0, floorY - 6 * unit);
      ctx.lineTo(w, floorY - 6 * unit);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.fillRect(0, floorY - 6 * unit, w, 2);

      // 3-step marble/metallic podium
      const stepW = 86 * unit;
      const h1 = 66 * unit;
      const h2 = 46 * unit;
      const h3 = 32 * unit;
      const drawBlock = (bx, bh, topCol, bodyA, bodyB, borderCol, rankText) => {
        const by = floorY - bh;
        const bg = ctx.createLinearGradient(bx, by, bx, floorY);
        bg.addColorStop(0, bodyA);
        bg.addColorStop(1, bodyB);
        ctx.fillStyle = bg;
        ctx.fillRect(bx - stepW * 0.5, by, stepW, bh);
        ctx.fillStyle = topCol;
        ctx.fillRect(bx - stepW * 0.5 - 3, by - 5, stepW + 6, 6);
        ctx.strokeStyle = borderCol;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(bx - stepW * 0.5, by, stepW, bh);
        ctx.fillStyle = topCol;
        ctx.font = `900 ${Math.round(24 * unit)}px "Chakra Petch", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(rankText, bx, by + bh * 0.52);
      };

      const p2X = cx - stepW - 4 * unit;
      const p1X = cx;
      const p3X = cx + stepW + 4 * unit;

      drawBlock(p2X, h2, '#e2e8f0', '#475569', '#1e293b', 'rgba(226,232,240,0.65)', '2');
      drawBlock(p3X, h3, '#fdba74', '#9a3412', '#431407', 'rgba(253,186,116,0.55)', '3');
      drawBlock(p1X, h1, '#fef08a', '#b45309', '#451a03', 'rgba(250,204,21,0.9)', '1');

      // Champion walk → step up → receive trophy → lift overhead
      const walkT = Math.min(1, elapsed / 2.2);
      const walkE = easeInOut(walkT);
      const climbT = Math.max(0, Math.min(1, (elapsed - 1.5) / 0.7));
      const climbE = easeOutCubic(climbT);
      const champX = (w * 0.06) + (p1X - w * 0.06) * walkE;
      const champFootY = floorY - h1 * climbE;
      const champWalking = elapsed < 2.18 ? 1 : 0;

      // Presenter walks in from right with gold trophy (2.0s → 3.4s)
      const presInT = Math.max(0, Math.min(1, (elapsed - 1.8) / 1.3));
      const presOutT = Math.max(0, Math.min(1, (elapsed - 4.0) / 1.4));
      const presStartX = w * 0.96;
      const presStopX = p1X + 44 * unit;
      const presX = presOutT > 0
        ? presStopX + (presStartX - presStopX) * easeInOut(presOutT)
        : presStartX + (presStopX - presStartX) * easeOutCubic(presInT);
      const presWalking = (elapsed > 1.8 && elapsed < 3.08) || (elapsed > 4.0 && elapsed < 5.38) ? 1 : 0;
      const hasHanded = elapsed >= 3.55;

      // Trophy lift progression (3.55s → 4.65s)
      const liftT = Math.max(0, Math.min(1, (elapsed - 3.55) / 1.05));
      const liftE = easeOutCubic(liftT);
      const trophyBounce = elapsed > 4.6 ? Math.sin((elapsed - 4.6) * 4.5) * 2.5 : 0;

      // Draw P2 & P3 applauding
      const clapOn = elapsed > 2.2 ? elapsed * 10 : 0;
      drawDriver({
        x: p2X,
        footY: floorY - h2 - 3,
        scale: 0.96 * unit,
        suitColor: p2.color || '#2563eb',
        number: p2.number || '02',
        walkPhase: 0,
        walkAmt: 0,
        armL: elapsed > 2.2 ? 2.55 : 0.16,
        armR: elapsed > 2.2 ? -2.55 : -0.16,
        clapPhase: clapOn,
      });
      drawDriver({
        x: p3X,
        footY: floorY - h3 - 3,
        scale: 0.94 * unit,
        suitColor: p3.color || '#16a34a',
        number: p3.number || '03',
        walkPhase: 0,
        walkAmt: 0,
        armL: elapsed > 2.2 ? 2.55 : 0.16,
        armR: elapsed > 2.2 ? -2.55 : -0.16,
        clapPhase: clapOn ? clapOn + 1.2 : 0,
      });

      // Draw Champion (P1): arms sweep outward (down -> out -> overhead holding cup handles!)
      let champArmL = 0.14;
      let champArmR = -0.14;
      let champHold = null;
      if (hasHanded) {
        champArmL = 1.35 + liftE * 1.9;
        champArmR = -1.35 - liftE * 1.9;
        champHold = {
          x: 0,
          y: -36 - liftE * 46 + trophyBounce,
          scale: 0.95 + liftE * 0.25,
          shine: Math.min(1, liftE * 1.2),
        };
      } else if (elapsed > 2.8) {
        const reach = easeOutCubic((elapsed - 2.8) / 0.7);
        champArmR = -0.14 - reach * 1.1;
      }

      drawDriver({
        x: champX,
        footY: champFootY - 3,
        scale: 1.08 * unit,
        suitColor: p1.color || '#dc2626',
        number: p1.number || '01',
        walkPhase: elapsed * 9.5,
        walkAmt: champWalking,
        armL: champArmL,
        armR: champArmR,
        holdOffset: champHold,
      });

      // Draw Presenter (carrying cup leftward toward champion until handoff at 3.55s)
      if (presOutT < 1) {
        drawDriver({
          x: presX,
          footY: floorY - 3,
          scale: 0.98 * unit,
          suitColor: '#0f172a',
          walkPhase: elapsed * 8.8,
          walkAmt: presWalking,
          armL: hasHanded ? 0.16 : 1.05,
          armR: hasHanded ? -0.16 : 1.2,
          isOfficial: true,
          holdOffset: hasHanded ? null : { x: -18, y: -38, scale: 0.92, shine: 0.6 },
        });
      }

      // Celebratory confetti shower once champion lifts cup!
      if (elapsed > 3.6) {
        const dt = 0.016;
        confetti.forEach((cf) => {
          cf.x += cf.vx * dt;
          cf.y += cf.vy * dt;
          cf.rot += cf.vrot * dt;
          if (cf.y > 1.06) {
            cf.y = -0.06;
            cf.x = Math.random();
          }
          ctx.save();
          ctx.translate(cf.x * w, cf.y * h);
          ctx.rotate(cf.rot);
          ctx.scale(1, Math.cos(cf.rot * 1.7));
          ctx.fillStyle = cf.color;
          ctx.fillRect(-cf.w * 0.5, -cf.h * 0.5, cf.w, cf.h);
          ctx.restore();
        });
      }

      // Bottom status ribbon
      const statusText = elapsed < 2.2
        ? `${p1.name || 'El campeón'} camina hacia el podio`
        : elapsed < 3.6
          ? '¡Entrega oficial de la copa de oro!'
          : playerPosition === 1
            ? `¡CAMPEÓN ${String(p1.name || '').toUpperCase()}! LEVANTAS LA COPA`
            : playerPosition <= 3
              ? `¡Felicidades! Podio oficial en P${playerPosition}`
              : `${p1.name || 'El campeón'} levanta la copa · ¡En la próxima es tuya!`;
      ctx.fillStyle = 'rgba(7, 11, 20, 0.78)';
      ctx.fillRect(0, h - 24, w, 24);
      ctx.fillStyle = '#fde047';
      ctx.font = `700 ${Math.max(10, Math.round(11.5 * unit))}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(statusText, cx, h - 12);

      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      if (canvas.parentNode === container) container.removeChild(canvas);
    };
  }

  window.__APEX_MOUNT_PODIUM__ = mountPodiumCeremony;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
