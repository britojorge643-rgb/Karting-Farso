(() => {
  'use strict';
  const RENDER_ORIGIN = 'https://apex-karting-v2-1.onrender.com';
  const _apexSameOrigin = (() => {
    const h = (typeof location !== 'undefined' && location.hostname) || '';
    return h === 'apex-karting-v2-1.onrender.com' || h === 'localhost';
  })();
  const APEX_API_BASE = window.__APEX_SERVER_CONFIG__?.apiBase ?? (_apexSameOrigin ? '' : RENDER_ORIGIN);
  const APEX_WS_URL = window.__APEX_SERVER_CONFIG__?.wsUrl ?? (
    _apexSameOrigin
      ? `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`
      : 'wss://apex-karting-v2-1.onrender.com/ws'
  );
  function apiUrl(path) {
    if (typeof path !== 'string' || /^https?:\/\//i.test(path)) return path;
    return `${APEX_API_BASE}${path.startsWith('/') ? path : '/' + path}`;
  }
  function apiFetch(path, opts) {
    const fullUrl = apiUrl(path);
    console.log('[Apex API] fetch:', fullUrl);
    return fetch(fullUrl, opts).catch((err) => {
      console.log('[Apex API] Error fetch:', fullUrl, err?.message || err);
      throw err;
    });
  }
  function setLoadingText(msg) {
    if (typeof window.__APEX_SET_LOADING_TEXT__ === 'function') {
      window.__APEX_SET_LOADING_TEXT__(msg);
      return;
    }
    const el = document.getElementById('texto-carga');
    if (el && typeof msg === 'string') el.textContent = msg;
  }


  const STORAGE_PILOT = 'nombrePiloto';
  const STORAGE_KART_NUM = 'apexKartNumber';
  const STORAGE_KART_COLOR = 'apexKartColor';
  const STORAGE_SUIT_COLOR = 'apexSuitColor';
  const STORAGE_HELMET_COLOR = 'apexHelmetColor';
  const STORAGE_PROFILE_REACT = 'apex_karting_3d_progress_v1';
  const STORAGE_CTRL = 'apexControlMode';
  const STORAGE_RECORDS = 'apexPilotRecords';
  const STORAGE_CREATOR_TOKEN = 'apexCreatorToken';
  const STORAGE_CAREER = 'apexWorldTourCareerV1';
  const STORAGE_PENDING_RECORDS = 'apexPendingRecordsV1';
  const STORAGE_CUSTOM_TRACKS = 'apexCustomTracksCacheV1';

  const CUSTOM_COLOR_SWATCHES = [
    { name: 'Rojo', hex: '#dc2626' },
    { name: 'Azul', hex: '#2563eb' },
    { name: 'Blanco', hex: '#f8fafc' },
    { name: 'Negro', hex: '#18181b' },
    { name: 'Verde', hex: '#16a34a' },
    { name: 'Amarillo', hex: '#eab308' },
    { name: 'Naranja', hex: '#ea580c' },
    { name: 'Violeta', hex: '#7c3aed' },
    { name: 'Cian', hex: '#0891b2' },
    { name: 'Rosa', hex: '#db2777' },
  ];

  const QUICK_KART_NUMBERS = [1, 7, 14, 23, 44, 55, 88, 99];

  function normalizeKartNumber(val, fallback = 1) {
    const n = Math.floor(Number(val));
    if (!Number.isFinite(n) || n < 1 || n > 99) return fallback;
    return n;
  }

  function normalizeHexColor(val, fallback = '#dc2626') {
    const s = String(val || '').trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(s)) return s;
    if (/^#[0-9a-f]{3}$/.test(s)) {
      return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
    }
    return fallback;
  }

  function safeGetStorage(key, fallback = '') {
    try {
      const v = localStorage.getItem(key);
      return v === null || v === undefined ? fallback : v;
    } catch {
      return fallback;
    }
  }

  function safeSetStorage(key, val) {
    try {
      localStorage.setItem(key, String(val));
      return true;
    } catch {
      return false;
    }
  }

  function readSavedInitialStyle() {
    const reactProf = safeReadJson(STORAGE_PROFILE_REACT, null);
    const rs = reactProf?.customStyle || {};
    const kartColor = normalizeHexColor(safeGetStorage(STORAGE_KART_COLOR) || rs.primary, '#dc2626');
    const suitColor = normalizeHexColor(safeGetStorage(STORAGE_SUIT_COLOR) || rs.secondary, '#2563eb');
    const helmetColor = normalizeHexColor(safeGetStorage(STORAGE_HELMET_COLOR) || rs.accent, '#f8fafc');
    const kartNumber = normalizeKartNumber(safeGetStorage(STORAGE_KART_NUM) || rs.number, 7);
    return { kartColor, suitColor, helmetColor, kartNumber };
  }

  const _initStyle = readSavedInitialStyle();
  let isSyncingCustomFromEngine = false;

  const state = {
    pilotName: safeGetStorage(STORAGE_PILOT).trim() || 'Piloto',
    kartNumber: _initStyle.kartNumber,
    kartColor: _initStyle.kartColor,
    suitColor: _initStyle.suitColor,
    helmetColor: _initStyle.helmetColor,
    controlMode: safeGetStorage(STORAGE_CTRL) || 'arrows', // 'arrows' | 'wheel' | 'tilt'
    records: safeReadJson(STORAGE_RECORDS, { name: 'Piloto', races: 0, wins: 0, bestLapMs: null, bestByCircuit: {} }),
    career: null,
    activeCareerSession: null,
    lastCareerReport: null,
    careerResetConfirm: false,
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
    wsRetryTimer: null,
    onlineMode: 'race',
    onlineCircuit: 'valencia',
    onlineLaps: 3,
    onlineRoomCode: '',
    onlineError: '',
    onlineBusy: false,
    onlinePendingTimer: null,
    openModal: null, // null | 'creator' | 'online' | 'customTracks' | 'history' | 'ranking' | 'career' | 'careerResult'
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
      { id: 'km42', shortName: 'KM42', name: 'KM42', country: 'Chile', flagCode: 'cl' },
      { id: 'lampa', shortName: 'Lampa ROK Cup', name: 'Lampa Kart Center · ROK Cup', country: 'Chile', flagCode: 'cl' },
      { id: 'lampa_kc2', shortName: 'Lampa Diciembre', name: 'Lampa Kart Center · Diciembre', country: 'Chile', flagCode: 'cl' },
      { id: 'zuera', shortName: 'Zuera', name: 'Circuito Internacional de Zuera', country: 'España', flagCode: 'es', storyOnly: true },
      { id: 'lonato', shortName: 'Lonato', name: 'South Garda Karting', country: 'Italia', flagCode: 'it', storyOnly: true },
      { id: 'sarno', shortName: 'Sarno', name: 'Circuito Internazionale Napoli', country: 'Italia', flagCode: 'it', storyOnly: true },
      { id: 'adria', shortName: 'Adria', name: 'Adria Karting Raceway', country: 'Italia', flagCode: 'it', storyOnly: true },
      { id: 'genk', shortName: 'Genk', name: 'Karting Genk · Home of Champions', country: 'Bélgica', flagCode: 'be', storyOnly: true },
      { id: 'kristianstad', shortName: 'Kristianstad', name: 'Åsum Ring · Kristianstad', country: 'Suecia', flagCode: 'se', storyOnly: true },
      { id: 'valencia', shortName: 'Valencia FIA', name: 'Circuito Internacional Valencia', country: 'España', flagCode: 'es' },
      { id: 'monza', shortName: 'Monza Kart', name: 'Autódromo Karting Monza', country: 'Italia', flagCode: 'it' },
      { id: 'monaco', shortName: 'Mónaco F1', name: 'Circuito de Mónaco', country: 'Mónaco', flagCode: 'mc' },
      { id: 'silverstone', shortName: 'Silverstone F1', name: 'Silverstone Grand Prix', country: 'Reino Unido', flagCode: 'gb' },
      { id: 'spa', shortName: 'Spa F1', name: 'Spa-Francorchamps', country: 'Bélgica', flagCode: 'be' },
    ];
  }

  const STORAGE_STORY_UNLOCKED = 'apex_story_unlocked_v1';
  function getStoryUnlocked() {
    try {
      const raw = localStorage.getItem(STORAGE_STORY_UNLOCKED);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }
  function markStoryUnlocked(circuitId) {
    if (!circuitId) return;
    const list = getStoryUnlocked();
    if (!list.includes(circuitId)) {
      list.push(circuitId);
      try {
        localStorage.setItem(STORAGE_STORY_UNLOCKED, JSON.stringify(list));
      } catch {}
    }
    window.__APEX_STORY_UNLOCKED__ = list.slice();
    const eng = getEngine();
    if (eng) {
      eng.completedCircuits = Array.isArray(eng.completedCircuits) ? eng.completedCircuits : [];
      if (!eng.completedCircuits.includes(circuitId)) {
        eng.completedCircuits.push(circuitId);
      }
    }
    window.dispatchEvent(new CustomEvent('apex:story-unlocks-updated', { detail: list.slice() }));
  }
  // Hydrate immediately on boot so Carrera Rápida sees unlocked story tracks on frame 1
  window.__APEX_STORY_UNLOCKED__ = getStoryUnlocked();

  function renderFlagSvg(flagCode, countryName, width = 20, height = 14) {
    const fc = String(flagCode || '').toLowerCase();
    const label = escapeHtml(countryName || fc.toUpperCase());
    let inner = '';
    if (fc === 'cl') {
      inner = `<rect width="28" height="10" fill="#fff"/><rect y="10" width="28" height="10" fill="#d52b1e"/><rect width="10" height="10" fill="#0039a6"/><polygon points="5,1.8 5.9,4.5 8.7,4.5 6.4,6.1 7.3,8.8 5,7.2 2.7,8.8 3.6,6.1 1.3,4.5 4.1,4.5" fill="#fff"/>`;
    } else if (fc === 'es') {
      inner = `<rect width="28" height="20" fill="#c60b1e"/><rect y="5" width="28" height="10" fill="#ffc400"/>`;
    } else if (fc === 'it') {
      inner = `<rect width="9.4" height="20" fill="#009246"/><rect x="9.3" width="9.4" height="20" fill="#fff"/><rect x="18.6" width="9.4" height="20" fill="#ce2b37"/>`;
    } else if (fc === 'mc') {
      inner = `<rect width="28" height="10" fill="#ce1126"/><rect y="10" width="28" height="10" fill="#fff"/>`;
    } else if (fc === 'gb') {
      inner = `<rect width="28" height="20" fill="#012169"/><path d="M0,0 L28,20 M28,0 L0,20" stroke="#fff" stroke-width="4"/><path d="M0,0 L28,20 M28,0 L0,20" stroke="#c8102e" stroke-width="2"/><path d="M14,0 V20 M0,10 H28" stroke="#fff" stroke-width="6"/><path d="M14,0 V20 M0,10 H28" stroke="#c8102e" stroke-width="3.4"/>`;
    } else if (fc === 'be') {
      inner = `<rect width="9.4" height="20" fill="#111"/><rect x="9.3" width="9.4" height="20" fill="#fdda24"/><rect x="18.6" width="9.4" height="20" fill="#ef3340"/>`;
    } else if (fc === 'se') {
      inner = `<rect width="28" height="20" fill="#006aa7"/><rect x="8" width="4" height="20" fill="#fecc00"/><rect y="8" width="28" height="4" fill="#fecc00"/>`;
    } else {
      return '';
    }
    return `<svg viewBox="0 0 28 20" width="${width}" height="${height}" aria-label="Bandera de ${label}" style="display:inline-block;vertical-align:middle;border-radius:3px;border:1px solid rgba(255,255,255,0.35);flex-shrink:0">${inner}</svg>`;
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

  function persistCustomizationStorage() {
    try {
      localStorage.setItem(STORAGE_KART_NUM, String(state.kartNumber));
      localStorage.setItem(STORAGE_KART_COLOR, state.kartColor);
      localStorage.setItem(STORAGE_SUIT_COLOR, state.suitColor);
      localStorage.setItem(STORAGE_HELMET_COLOR, state.helmetColor);
      const raw = localStorage.getItem(STORAGE_PROFILE_REACT);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          parsed.customStyle = {
            ...(parsed.customStyle || {}),
            primary: state.kartColor,
            secondary: state.suitColor,
            accent: state.helmetColor,
            number: String(state.kartNumber),
          };
          localStorage.setItem(STORAGE_PROFILE_REACT, JSON.stringify(parsed));
        }
      }
    } catch {}
  }

  function updateHomeCustomUI() {
    const numInp = document.getElementById('apex-kart-number-input');
    if (numInp && String(numInp.value) !== String(state.kartNumber)) {
      numInp.value = String(state.kartNumber);
    }
    const kindMap = {
      kart: state.kartColor,
      suit: state.suitColor,
      helmet: state.helmetColor,
    };
    document.querySelectorAll('.apex-swatch[data-custom-kind]').forEach((btn) => {
      const kind = btn.getAttribute('data-custom-kind');
      const hex = normalizeHexColor(btn.getAttribute('data-color'), '');
      const active = kind && kindMap[kind] && hex === kindMap[kind].toLowerCase();
      btn.classList.toggle('active', Boolean(active));
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    document.querySelectorAll('.apex-quick-num-btn[data-quick-num]').forEach((btn) => {
      const n = normalizeKartNumber(btn.getAttribute('data-quick-num'), -1);
      const active = n === state.kartNumber;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function syncCustomToEngine() {
    persistCustomizationStorage();
    const eng = getEngine();
    if (!eng || isSyncingCustomFromEngine) return;
    const styleObj = {
      primary: state.kartColor,
      secondary: state.suitColor,
      accent: state.helmetColor,
      number: String(state.kartNumber),
    };
    eng.customStyle = styleObj;
    if (typeof eng.updateCustomization === 'function') {
      isSyncingCustomFromEngine = true;
      try {
        eng.updateCustomization(styleObj, state.pilotName, eng.upgrades || {}, eng.completedCircuits || []);
      } catch {} finally {
        isSyncingCustomFromEngine = false;
      }
    }
  }

  function syncKartColor(hex) {
    const clean = normalizeHexColor(hex, state.kartColor);
    const changed = clean !== state.kartColor;
    state.kartColor = clean;
    persistCustomizationStorage();
    updateHomeCustomUI();
    syncCustomToEngine();
    if (changed) refreshPlayerCustomization();
    return clean;
  }

  function syncSuitColor(hex) {
    const clean = normalizeHexColor(hex, state.suitColor);
    const changed = clean !== state.suitColor;
    state.suitColor = clean;
    persistCustomizationStorage();
    updateHomeCustomUI();
    syncCustomToEngine();
    if (changed) refreshPlayerCustomization();
    return clean;
  }

  function syncHelmetColor(hex) {
    const clean = normalizeHexColor(hex, state.helmetColor);
    const changed = clean !== state.helmetColor;
    state.helmetColor = clean;
    persistCustomizationStorage();
    updateHomeCustomUI();
    syncCustomToEngine();
    if (changed) refreshPlayerCustomization();
    return clean;
  }

  function syncKartNumber(val) {
    const clean = normalizeKartNumber(val, state.kartNumber || 1);
    const changed = clean !== state.kartNumber;
    state.kartNumber = clean;
    persistCustomizationStorage();
    updateHomeCustomUI();
    syncCustomToEngine();
    if (changed) {
      refreshPlayerCustomization();
    }
    return clean;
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
    const _dzCfg = window.__APEX_CONTROLS__?.get?.().steerDeadzone;
    const dead = 2.0 + (Number.isFinite(_dzCfg) ? _dzCfg : 0.05) * 28.0;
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
        grid-template-columns: 1.25fr 1fr 1fr 1fr 1fr;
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
      .apex-custom-panel {
        grid-column: 1 / -1;
        background: rgba(15, 23, 42, 0.62);
        border: 1px solid rgba(255, 255, 255, 0.12);
        border-radius: 12px;
        padding: 8px 10px;
      }
      .apex-custom-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px 12px;
      }
      .apex-custom-block {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .apex-custom-title {
        font-family: "Chakra Petch", sans-serif;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: #f1f5f9;
        line-height: 1.1;
      }
      .apex-swatch-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 5px;
      }
      .apex-swatch {
        position: relative;
        width: 24px;
        height: 24px;
        border-radius: 7px;
        border: 1.5px solid rgba(255, 255, 255, 0.28);
        cursor: pointer;
        padding: 0;
        transition: transform 0.12s ease, box-shadow 0.12s ease, border-color 0.12s ease;
        flex-shrink: 0;
      }
      .apex-swatch:hover {
        transform: scale(1.1);
      }
      .apex-swatch.active {
        border: 2px solid #facc15;
        transform: scale(1.12);
        box-shadow: 0 0 0 2px rgba(250, 204, 21, 0.35), 0 4px 10px rgba(0, 0, 0, 0.45);
      }
      .apex-swatch.active::after {
        content: "";
        position: absolute;
        left: 50%;
        top: 50%;
        width: 6px;
        height: 10px;
        border-right: 2.2px solid #ffffff;
        border-bottom: 2.2px solid #ffffff;
        transform: translate(-50%, -60%) rotate(40deg);
        filter: drop-shadow(0 1px 1px rgba(0,0,0,0.65));
      }
      .apex-swatch.is-light.active::after {
        border-right-color: #0f172a;
        border-bottom-color: #0f172a;
        filter: none;
      }
      .apex-num-row {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }
      #apex-kart-number-input {
        width: 58px !important;
        flex: 0 0 58px;
        padding: 4px 6px !important;
        font-family: "JetBrains Mono", monospace;
        font-size: 13px !important;
        font-weight: 800;
        text-align: center;
        border-radius: 8px !important;
      }
      .apex-quick-nums {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        flex: 1;
        min-width: 0;
      }
      .apex-quick-num-btn {
        background: #141a26;
        border: 1px solid rgba(255, 255, 255, 0.16);
        border-radius: 6px;
        color: #cbd5e1;
        font-family: "JetBrains Mono", monospace;
        font-size: 10.5px;
        font-weight: 700;
        padding: 3px 6px;
        min-width: 28px;
        cursor: pointer;
        transition: all 0.12s ease;
        line-height: 1.2;
      }
      .apex-quick-num-btn:hover {
        border-color: rgba(255, 255, 255, 0.4);
        color: #ffffff;
      }
      .apex-quick-num-btn.active {
        background: #facc15;
        border-color: #fef08a;
        color: #0f172a;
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
        .apex-custom-grid {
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
      .apex-btn-ranking {
        background: linear-gradient(135deg, #7c3aed 0%, #4f46e5 100%);
        border-color: #c4b5fd;
        color: #fff;
      }
      .apex-rank-tabs {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-bottom: 10px;
      }
      .apex-rank-tab {
        background: #141a26;
        border: 1px solid rgba(255,255,255,0.14);
        color: #cbd5e1;
        border-radius: 999px;
        padding: 5px 11px;
        font-size: 11px;
        font-weight: 700;
        cursor: pointer;
        font-family: "Chakra Petch", sans-serif;
        letter-spacing: 0.04em;
        transition: all 0.14s ease;
      }
      .apex-rank-tab:hover { border-color: rgba(250,204,21,0.5); color: #fff; }
      .apex-rank-tab.active {
        background: linear-gradient(135deg, #facc15 0%, #eab308 100%);
        border-color: #fef08a;
        color: #0f172a;
      }
      .apex-rank-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 9px 12px;
        border-radius: 10px;
        background: rgba(255,255,255,0.04);
        border: 1px solid rgba(255,255,255,0.08);
        margin-bottom: 6px;
      }
      .apex-rank-row.p1 { background: linear-gradient(90deg, rgba(250,204,21,0.22), rgba(202,138,4,0.08)); border-color: rgba(250,204,21,0.55); }
      .apex-rank-row.p2 { background: linear-gradient(90deg, rgba(226,232,240,0.18), rgba(148,163,184,0.06)); border-color: rgba(226,232,240,0.42); }
      .apex-rank-row.p3 { background: linear-gradient(90deg, rgba(234,88,12,0.2), rgba(154,52,18,0.06)); border-color: rgba(251,146,60,0.45); }
      .apex-rank-row.is-me { box-shadow: 0 0 0 1.5px rgba(250,204,21,0.8); }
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
      .apex-chip-btn.ranking { background: rgba(109,40,217,0.86); border-color: #c4b5fd; }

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

      /* Online Race Floating Voice Chat Mic Toggle (compact square with speaking person icon) */
      #apex-online-mic-btn {
        position: fixed;
        top: 50%;
        left: max(12px, env(safe-area-inset-left));
        transform: translateY(-50%);
        z-index: 9550;
        display: none;
        align-items: center;
        justify-content: center;
        width: 42px;
        height: 42px;
        padding: 0;
        border-radius: 10px;
        border: 1px solid rgba(255,255,255,0.24);
        background: rgba(11, 14, 20, 0.86);
        color: #f1f5f9;
        cursor: pointer;
        box-shadow: 0 6px 18px rgba(0,0,0,0.48);
        backdrop-filter: blur(8px);
        touch-action: manipulation;
        transition: transform 0.18s ease, opacity 0.26s ease, visibility 0.26s ease, background 0.16s ease, border-color 0.16s ease;
      }
      #apex-online-mic-btn svg {
        width: 22px;
        height: 22px;
        display: block;
        pointer-events: none;
      }
      #apex-online-mic-btn:active {
        transform: translateY(-50%) scale(0.93);
      }
      #apex-online-mic-btn.visible { display: inline-flex; }
      #apex-online-mic-btn.active { background: rgba(22, 163, 74, 0.90); border-color: #86efac; color: #fff; }
      #apex-online-mic-btn.muted { background: rgba(185, 28, 28, 0.90); border-color: #fca5a5; color: #fff; }
      @media (max-height: 460px) and (orientation: landscape) {
        #apex-online-mic-btn {
          width: 38px;
          height: 38px;
          border-radius: 9px;
          left: max(8px, env(safe-area-inset-left));
        }
        #apex-online-mic-btn svg {
          width: 20px;
          height: 20px;
        }
      }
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
        .apex-custom-panel {
          padding: 5px 7px;
        }
        .apex-custom-grid {
          gap: 4px 10px;
        }
        .apex-custom-block {
          gap: 2px;
        }
        .apex-custom-title {
          font-size: 9px;
        }
        .apex-swatch {
          width: 18px;
          height: 18px;
          border-radius: 5px;
        }
        .apex-swatch.active::after {
          width: 4px;
          height: 7px;
          border-right-width: 2px;
          border-bottom-width: 2px;
        }
        #apex-kart-number-input {
          width: 46px !important;
          flex: 0 0 46px;
          padding: 2px 4px !important;
          font-size: 11px !important;
        }
        .apex-quick-num-btn {
          font-size: 9px;
          padding: 2px 4px;
          min-width: 22px;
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
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        padding: 14px 18px 18px;
        pointer-events: none;
        user-select: none;
        -webkit-user-select: none;
        opacity: 0;
        visibility: hidden;
        transform: translateY(14px);
        transition: opacity 0.2s ease, transform 0.2s ease, visibility 0.2s ease;
      }
      #apex-drive-hud.visible {
        opacity: 1;
        visibility: visible;
        transform: translateY(0);
      }
      .apex-ctrl-left, .apex-ctrl-right {
        display: flex;
        align-items: flex-end;
        gap: 12px;
        pointer-events: none;
        touch-action: none;
      }
      #apex-drive-hud.visible .apex-ctrl-left,
      #apex-drive-hud.visible .apex-ctrl-right {
        pointer-events: auto;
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

      /* World Tour Career Mode (Modo Historia) */
      .apex-btn-story {
        background: linear-gradient(135deg, #0284c7, #0369a1);
        border: 1px solid rgba(56,189,248,0.55);
        color: #f8fafc;
        box-shadow: 0 4px 14px rgba(2,132,199,0.28);
      }
      .apex-btn-story:hover { background: linear-gradient(135deg, #0ea5e9, #0284c7); }
      .apex-chip-btn.story {
        background: rgba(12,74,110,0.92);
        border-color: rgba(56,189,248,0.55);
        color: #e0f2fe;
      }
      .apex-career-shell {
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .apex-career-meta {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px 10px;
        font-size: 12px;
        color: #94a3b8;
      }
      .apex-career-meta strong { color: #f8fafc; font-weight: 700; }
      .apex-career-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 14px;
        padding-bottom: 12px;
        border-bottom: 1px solid rgba(255,255,255,0.08);
      }
      .apex-career-team {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
      }
      .apex-career-swatch {
        width: 10px;
        height: 36px;
        border-radius: 3px;
        flex-shrink: 0;
      }
      .apex-career-xp {
        min-width: 170px;
        text-align: right;
      }
      .apex-career-bar {
        width: 100%;
        height: 7px;
        background: #1a2232;
        border-radius: 99px;
        overflow: hidden;
        margin-top: 5px;
      }
      .apex-career-bar > div {
        height: 100%;
        background: linear-gradient(90deg, #38bdf8, #facc15);
        transition: width 0.35s ease;
      }
      .apex-career-assign {
        display: grid;
        grid-template-columns: 1fr 148px;
        gap: 14px;
        align-items: center;
        background: #111722;
        border: 1px solid rgba(255,255,255,0.10);
        border-radius: 12px;
        padding: 15px 16px;
      }
      .apex-career-svg {
        width: 100%;
        height: 92px;
        background: #0b0f17;
        border: 1px solid rgba(255,255,255,0.07);
        border-radius: 9px;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 8px;
      }
      .apex-career-steps {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 6px;
        margin-top: 10px;
      }
      .apex-career-step {
        padding: 6px 8px;
        border-radius: 7px;
        font-size: 11px;
        background: #0d121c;
        border: 1px solid rgba(255,255,255,0.07);
        color: #64748b;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
      }
      .apex-career-step.done {
        color: #86efac;
        border-color: rgba(74,222,128,0.28);
        background: rgba(20,83,45,0.22);
      }
      .apex-career-step.active {
        color: #f8fafc;
        border-color: rgba(56,189,248,0.52);
        background: rgba(12,74,110,0.34);
        font-weight: 700;
      }
      .apex-career-offer {
        background: #131c2b;
        border: 1px solid rgba(250,204,21,0.36);
        border-radius: 11px;
        padding: 12px 14px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
      }
      .apex-career-route {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 6px;
      }
      @media (max-width: 600px) {
        .apex-career-route {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        .apex-career-assign {
          grid-template-columns: 1fr !important;
        }
        .apex-career-svg {
          display: none !important;
        }
      }
      /* Rotating Planet Earth + Compact World Tour Layout */
      .apex-wt-hero {
        display: grid;
        grid-template-columns: 168px minmax(0, 1fr);
        gap: 12px;
        align-items: center;
        background: radial-gradient(circle at 18% 50%, rgba(14,165,233,0.18), rgba(11,17,30,0.92) 55%);
        border: 1px solid rgba(56,189,248,0.28);
        border-radius: 12px;
        padding: 10px 12px;
      }
      .apex-wt-globe-wrap {
        position: relative;
        width: 158px;
        height: 158px;
        margin: 0 auto;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .apex-wt-globe-canvas {
        width: 158px;
        height: 158px;
        border-radius: 50%;
        display: block;
      }
      @media (max-width: 620px) {
        .apex-wt-hero {
          grid-template-columns: 118px minmax(0, 1fr);
          gap: 10px;
          padding: 8px 10px;
        }
        .apex-wt-globe-wrap, .apex-wt-globe-canvas {
          width: 114px;
          height: 114px;
        }
      }
      /* Animated TV & Newspaper Breaking News Overlay */
      #apex-news-backdrop {
        position: fixed;
        inset: 0;
        z-index: 12000;
        background: rgba(4,7,14,0.82);
        backdrop-filter: blur(7px);
        display: none;
        align-items: center;
        justify-content: center;
        padding: 14px;
      }
      #apex-news-backdrop.open { display: flex; }
      @keyframes apexNewsFlash {
        0% { opacity: 0.95; }
        100% { opacity: 0; }
      }
      @keyframes apexPaperSpinIn {
        0% { opacity: 0; transform: scale(0.18) rotate(-520deg); }
        72% { opacity: 1; transform: scale(1.04) rotate(6deg); }
        100% { opacity: 1; transform: scale(1) rotate(-1deg); }
      }
      @keyframes apexTvSlideIn {
        0% { opacity: 0; transform: translateY(42px) scale(0.95); }
        100% { opacity: 1; transform: translateY(0) scale(1); }
      }
      @keyframes apexNewsTicker {
        0% { transform: translateX(0%); }
        100% { transform: translateX(-50%); }
      }
      @keyframes apexLivePulse {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.3; }
      }
      .apex-news-flash-screen {
        position: fixed;
        inset: 0;
        background: #fff;
        pointer-events: none;
        animation: apexNewsFlash 0.36s ease-out forwards;
        z-index: 12001;
      }
      @keyframes apexTvSheen {
        0% { transform: translateX(-140%) skewX(-18deg); }
        100% { transform: translateX(240%) skewX(-18deg); }
      }
      @keyframes apexNewsStampIn {
        0% { opacity: 0; transform: scale(1.7) rotate(-14deg); }
        100% { opacity: 1; transform: scale(1) rotate(-7deg); }
      }
      .apex-news-paper {
        position: relative;
        width: min(516px, 94vw);
        max-height: 90dvh;
        overflow-y: auto;
        background:
          radial-gradient(circle at 18% 12%, rgba(255,255,255,0.55), transparent 55%),
          linear-gradient(180deg, #f7f1e1 0%, #ece1c6 55%, #e5d7b7 100%);
        color: #111827;
        border: 3px solid #1c1917;
        box-shadow: 0 28px 80px rgba(0,0,0,0.85), inset 0 0 0 2px rgba(255,255,255,0.55);
        padding: 15px 18px 14px;
        animation: apexPaperSpinIn 0.72s cubic-bezier(0.2, 0.9, 0.25, 1) forwards;
        font-family: Georgia, "Times New Roman", serif;
      }
      .apex-news-paper-stamp {
        position: absolute;
        top: 12px;
        right: 14px;
        border: 2px solid #b91c1c;
        color: #b91c1c;
        font-family: "Chakra Petch", "Plus Jakarta Sans", sans-serif;
        font-size: 9px;
        font-weight: 800;
        letter-spacing: 0.14em;
        padding: 2px 6px;
        text-transform: uppercase;
        background: rgba(254, 242, 242, 0.72);
        animation: apexNewsStampIn 0.35s 0.48s cubic-bezier(0.2, 0.9, 0.25, 1) both;
        pointer-events: none;
      }
      .apex-news-tv {
        position: relative;
        width: min(580px, 95vw);
        max-height: 90dvh;
        overflow: hidden;
        background: linear-gradient(145deg, #091121 0%, #101d35 52%, #060d1b 100%);
        border: 2px solid #ef4444;
        border-radius: 14px;
        box-shadow: 0 28px 82px rgba(0,0,0,0.88), 0 0 42px rgba(239,68,68,0.32);
        animation: apexTvSlideIn 0.44s cubic-bezier(0.2, 0.85, 0.25, 1) forwards;
        color: #f8fafc;
        font-family: "Plus Jakarta Sans", system-ui, sans-serif;
      }
      .apex-news-tv-scanlines {
        position: absolute;
        inset: 0;
        pointer-events: none;
        background: repeating-linear-gradient(
          0deg,
          rgba(255,255,255,0.025) 0px,
          rgba(255,255,255,0.025) 1px,
          transparent 1px,
          transparent 3px
        );
        z-index: 1;
      }
      .apex-news-tv-sheen {
        position: absolute;
        top: 0;
        bottom: 0;
        left: 0;
        width: 34%;
        pointer-events: none;
        background: linear-gradient(90deg, transparent, rgba(255,255,255,0.09), transparent);
        animation: apexTvSheen 1.25s 0.2s ease-out forwards;
        z-index: 1;
      }
      .apex-news-ticker-track {
        display: flex;
        width: max-content;
        animation: apexNewsTicker 16s linear infinite;
      }
      .apex-news-live-dot {
        display: inline-block;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #fff;
        animation: apexLivePulse 1s ease-in-out infinite;
      }
      .apex-career-stop {
        padding: 7px 8px;
        border-radius: 8px;
        background: #0d121b;
        border: 1px solid rgba(255,255,255,0.06);
        font-size: 11px;
        color: #64748b;
        line-height: 1.25;
      }
      .apex-career-stop.done {
        color: #94a3b8;
        border-color: rgba(74,222,128,0.24);
      }
      .apex-career-stop.current {
        color: #f8fafc;
        background: #142033;
        border-color: rgba(56,189,248,0.55);
      }
      .apex-career-stop .stop-num {
        font-family: "JetBrains Mono", monospace;
        font-size: 10px;
        color: #475569;
      }
      .apex-career-stop.done .stop-num { color: #4ade80; }
      .apex-career-stop.current .stop-num { color: #38bdf8; }
      #apex-career-practice-bar {
        position: fixed;
        top: 52px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 9450;
        display: none;
        align-items: center;
        gap: 12px;
        background: rgba(11,14,20,0.88);
        border: 1px solid rgba(56,189,248,0.45);
        border-radius: 10px;
        padding: 6px 12px;
        color: #f8fafc;
        font-family: "Plus Jakarta Sans", system-ui, sans-serif;
        font-size: 12px;
        backdrop-filter: blur(8px);
        max-width: calc(100vw - 24px);
      }
      #apex-career-practice-bar.visible { display: flex; }
      @media (max-width: 680px) {
        .apex-career-top { flex-direction: column; align-items: flex-start; gap: 8px; }
        .apex-career-xp { min-width: 0; width: 100%; text-align: left; }
        .apex-career-assign { grid-template-columns: 1fr; }
        .apex-career-svg { height: 74px; }
        .apex-career-route { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .apex-home-actions { grid-template-columns: 1fr 1fr; }
        #apex-enter-btn { grid-column: 1 / -1; }
      }
    `;
    document.head.appendChild(style);
  }

  // Records persistence (offline-first with automatic sync queue)
  function isBrowserOnline() {
    return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  }

  function mergeLocalRecord(prev, body) {
    const base = prev && typeof prev === 'object' ? { ...prev } : {};
    const bestByCircuit =
      base.bestByCircuit && typeof base.bestByCircuit === 'object'
        ? { ...base.bestByCircuit }
        : {};
    const name = String(body.pilotName || base.name || state.pilotName || 'Piloto').trim().slice(0, 24) || 'Piloto';
    let races = Math.max(0, Number(base.races) || 0);
    let wins = Math.max(0, Number(base.wins) || 0);
    let bestLapMs = Number(base.bestLapMs) > 0 ? Math.round(Number(base.bestLapMs)) : null;

    if (body.isRace) {
      races += 1;
      if (Number(body.position) === 1) wins += 1;
    }
    const lapMs = Number(body.lapMs);
    if (Number.isFinite(lapMs) && lapMs >= 5000 && lapMs <= 600000) {
      const rounded = Math.round(lapMs);
      if (bestLapMs === null || rounded < bestLapMs) bestLapMs = rounded;
      const cid = String(body.circuitId || 'valencia');
      const prevC = Number(bestByCircuit[cid]);
      if (!Number.isFinite(prevC) || prevC <= 0 || rounded < prevC) {
        bestByCircuit[cid] = rounded;
      }
    }
    return { name, races, wins, bestLapMs, bestByCircuit };
  }

  function readPendingRecords() {
    const list = safeReadJson(STORAGE_PENDING_RECORDS, []);
    return Array.isArray(list) ? list : [];
  }

  function writePendingRecords(list) {
    try {
      const trimmed = Array.isArray(list) ? list.slice(-50) : [];
      localStorage.setItem(STORAGE_PENDING_RECORDS, JSON.stringify(trimmed));
    } catch {}
  }

  function queuePendingRecord(body) {
    const list = readPendingRecords();
    list.push({ ...body, queuedAt: Date.now() });
    writePendingRecords(list);
  }

  let syncingPendingRecords = false;
  async function syncPendingRecords() {
    if (syncingPendingRecords || !isBrowserOnline()) return 0;
    const queue = readPendingRecords();
    if (!queue.length) return 0;
    syncingPendingRecords = true;
    const remaining = [];
    let synced = 0;
    const isVerifiedCloudUser = !!(state.googleUser && state.googleUser.emailVerified !== false);
    try {
      for (const item of queue) {
        try {
          const res = await apiFetch('/api/records', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(item),
          });
          if (res.ok) {
            synced += 1;
            const data = await res.json();
            if (data.pilot && !isVerifiedCloudUser) {
              state.records = data.pilot;
              try { localStorage.setItem(STORAGE_RECORDS, JSON.stringify(data.pilot)); } catch {}
            }
          } else if (res.status >= 500 || res.status === 429) {
            remaining.push(item);
          }
        } catch {
          remaining.push(item);
        }
      }
      writePendingRecords(remaining);
      if (synced > 0) {
        updateHomeStats();
        refreshTopBar();
      }
    } finally {
      syncingPendingRecords = false;
    }
    return synced;
  }

  async function loadPilotRecords(name) {
    // Always hydrate from localStorage first for instant offline display
    const cached = safeReadJson(STORAGE_RECORDS, null);
    if (cached && typeof cached === 'object') {
      state.records = cached;
      updateHomeStats();
      refreshTopBar();
    }
    if (!isBrowserOnline()) return;
    try {
      const res = await apiFetch(`/api/records?pilotName=${encodeURIComponent(name)}`);
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.offline) return;
      if (data.pilot) {
        const hasPending = readPendingRecords().length > 0;
        if (!hasPending) {
          state.records = data.pilot;
          try { localStorage.setItem(STORAGE_RECORDS, JSON.stringify(data.pilot)); } catch {}
          updateHomeStats();
          refreshTopBar();
        }
      }
    } catch {}
  }

  window.__APEX_SAVE_RECORD__ = async (payload) => {
    const eng = getEngine();
    const rawLivery = String(payload.liveryId || eng?.settings?.liveryId || 'custom');
    const allowedLiveries = new Set(['scuderia', 'birel', 'tony', 'papaya', 'custom']);
    const liveryId = allowedLiveries.has(rawLivery) ? rawLivery : 'custom';
    const kartNumber = String(payload.kartNumber || state.kartNumber || '07').replace(/\D/g, '').slice(0, 2) || '07';
    const rawLbMode = String(payload.leaderboardMode || (state.onlineRoom ? 'online' : eng?.settings?.mode) || (payload.isRace ? 'race' : 'timeTrial'));
    const allowedLbModes = new Set(['race', 'timeTrial', 'story', 'online']);
    const leaderboardMode = allowedLbModes.has(rawLbMode) ? rawLbMode : (payload.isRace ? 'race' : 'timeTrial');

    const body = {
      pilotName: payload.pilotName || state.pilotName,
      circuitId: payload.circuitId || 'valencia',
      lapMs: payload.lapMs,
      position: payload.position || 0,
      isRace: !!payload.isRace,
      liveryId,
      kartNumber,
      mode: leaderboardMode,
    };

    const isVerifiedCloudUser = !!(state.googleUser && state.googleUser.emailVerified !== false);

    // Always update local records immediately so progress works offline
    if (!isVerifiedCloudUser) {
      const mergedLocal = mergeLocalRecord(state.records || safeReadJson(STORAGE_RECORDS, null), body);
      state.records = mergedLocal;
      try { localStorage.setItem(STORAGE_RECORDS, JSON.stringify(mergedLocal)); } catch {}
      updateHomeStats();
      refreshTopBar();
    }

    // Persist to server JSON when online, or queue for sync when offline
    if (!isBrowserOnline()) {
      queuePendingRecord(body);
    } else {
      try {
        const res = await apiFetch('/api/records', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.pilot && !isVerifiedCloudUser) {
            state.records = data.pilot;
            try { localStorage.setItem(STORAGE_RECORDS, JSON.stringify(data.pilot)); } catch {}
            updateHomeStats();
            refreshTopBar();
          }
        } else if (res.status >= 500 || res.status === 429) {
          queuePendingRecord(body);
        }
      } catch {
        queuePendingRecord(body);
      }
    }

    // If signed in with a verified cloud account and online, permanently persist to Firestore
    const fb = window.__APEX_FIREBASE__;
    if (isBrowserOnline() && fb && fb.getUser && fb.getUser()) {
      try {
        const mode = eng?.settings?.mode === 'timeTrial' || !body.isRace ? 'practice' : 'race';
        const cloudPilot = await fb.saveRaceRecord({
          circuitId: body.circuitId,
          mode,
          lapMs: body.lapMs,
          position: body.position,
          isRace: body.isRace,
          liveryId,
          kartNumber,
          leaderboardMode,
        });
        if (cloudPilot) {
          state.records = cloudPilot;
          safeSetStorage(STORAGE_RECORDS, JSON.stringify(cloudPilot));
          updateHomeStats();
          refreshTopBar();
        } else {
          // Transient offline/unavailable Firestore save: keep local state updated
          const fallbackLocal = mergeLocalRecord(state.records || safeReadJson(STORAGE_RECORDS, null), body);
          state.records = fallbackLocal;
          safeSetStorage(STORAGE_RECORDS, JSON.stringify(fallbackLocal));
          updateHomeStats();
          refreshTopBar();
        }
      } catch (err) {
        console.warn('No se pudo guardar en Firestore:', err?.message || err);
        const fallbackLocal = mergeLocalRecord(state.records || safeReadJson(STORAGE_RECORDS, null), body);
        state.records = fallbackLocal;
        safeSetStorage(STORAGE_RECORDS, JSON.stringify(fallbackLocal));
        updateHomeStats();
        refreshTopBar();
        showToast('Récord guardado localmente. Se sincronizará cuando haya conexión.');
      }
    }
  };

  // Custom tracks loader (including seeded tracks from exported HTML snapshot)
  function applyCustomTracks(list) {
    if (!Array.isArray(list)) return;
    const incomingIds = new Set(list.filter((t) => t && t.id).map((t) => t.id));
    const api = window.__APEX_TRACK_API__;
    if (api && typeof api.removeTrack === 'function') {
      for (const oldTr of (Array.isArray(state.customTracks) ? state.customTracks : [])) {
        if (oldTr && oldTr.id && !incomingIds.has(oldTr.id)) {
          api.removeTrack(oldTr.id);
        }
      }
    }
    state.customTracks = list;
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
    } else {
      const cachedTracks = safeReadJson(STORAGE_CUSTOM_TRACKS, null);
      if (Array.isArray(cachedTracks) && cachedTracks.length > 0) {
        applyCustomTracks(cachedTracks);
      }
    }
    if (!isBrowserOnline()) return;
    try {
      const res = await apiFetch('/api/tracks', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.offline) return;
      const tracks = Array.isArray(data.tracks) ? data.tracks : [];
      try { localStorage.setItem(STORAGE_CUSTOM_TRACKS, JSON.stringify(tracks)); } catch {}
      applyCustomTracks(tracks);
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
              <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
                <button id="apex-home-settings-btn" type="button" class="apex-tool-btn" style="padding:6px 9px;font-size:11px;border-color:rgba(250,204,21,0.35);color:#fde68a" title="Ajustes de sonido e interfaz">Ajustes</button>
                <div class="apex-home-badge">AK</div>
              </div>
            </div>

            <div>
              <label for="apex-pilot-input" class="apex-home-lbl">Nombre del piloto</label>
              <input id="apex-pilot-input" class="apex-input" maxlength="18" placeholder="Ej. Jorge Brito" value="${escapeHtml(state.pilotName)}" />
            </div>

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
            <button id="apex-enter-btn" type="button" class="apex-btn apex-btn-primary" style="padding:10px 12px;font-size:14px">ENTRAR A LA PISTA</button>
            <button id="apex-home-story-btn" type="button" class="apex-btn apex-btn-story" style="font-size:12px;padding:9px 8px">MODO HISTORIA</button>
            <button id="apex-home-online-btn" type="button" class="apex-btn apex-btn-green" style="font-size:12px;padding:9px 8px">MODO ONLINE</button>
            <button id="apex-home-ranking-btn" type="button" class="apex-btn apex-btn-ranking" style="font-size:12px;padding:9px 8px">RANKING</button>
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
      if (!(state.googleUser && state.googleUser.emailVerified !== false)) loadPilotRecords(state.pilotName);
    });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') enterGame();
    });

    el.querySelectorAll('.apex-mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => setControlMode(btn.getAttribute('data-mode')));
    });

    document.getElementById('apex-enter-btn').addEventListener('click', enterGame);
    document.getElementById('apex-home-story-btn').addEventListener('click', () => {
      syncPilotToEngine(inp.value);
      openCareerModal();
    });
    document.getElementById('apex-home-online-btn').addEventListener('click', () => {
      syncPilotToEngine(inp.value);
      openOnlineModal();
    });
    document.getElementById('apex-home-ranking-btn').addEventListener('click', () => {
      syncPilotToEngine(inp.value);
      openRankingModal();
    });
    document.getElementById('apex-home-creator-btn').addEventListener('click', () => {
      syncPilotToEngine(inp.value);
      openCreatorModal();
    });
    document.getElementById('apex-home-custom-btn').addEventListener('click', () => {
      syncPilotToEngine(inp.value);
      openCustomTracksModal();
    });
    const hsBtn = document.getElementById('apex-home-settings-btn');
    if (hsBtn) {
      hsBtn.addEventListener('click', () => {
        window.__APEX_UI_SFX__?.openSettingsModal?.();
      });
    }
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
      const safeEmail = typeof state.googleUser.email === 'string' ? state.googleUser.email.trim() : '';
      const emailPrefix = safeEmail ? safeEmail.split('@')[0] : '';
      const rawDisplay = typeof state.googleUser.displayName === 'string' ? state.googleUser.displayName.trim() : '';
      const safeDisplayName = rawDisplay || emailPrefix || (typeof state.pilotName === 'string' ? state.pilotName.trim() : '') || 'Piloto';
      const safePhoto = typeof state.googleUser.photoURL === 'string' ? state.googleUser.photoURL.trim() : '';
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
    syncCustomToEngine();
    hideHomeScreen();
    if (state.controlMode === 'tilt') enableTilt();
    loadPilotRecords(state.pilotName);
    const eng = getEngine();
    if (eng) {
      try {
        applyGlbToAllKarts(eng);
        refreshPlayerCustomization();
      } catch {}
    }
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
    const cLvl = getCareerLevel(ensureCareer().xp);
    bar.innerHTML = `
      <button type="button" class="apex-chip-btn" id="apex-tb-home" title="Cambiar piloto / stats">${escapeHtml(state.pilotName)} · ${fmtTime(state.records.bestLapMs)}</button>
      <button type="button" class="apex-chip-btn story" id="apex-tb-story" title="Modo Historia · Gira Mundial a F1">GIRA F1 · N${cLvl}</button>
      ${googleChip}
      <button type="button" class="apex-chip-btn" id="apex-tb-mode" title="Cambiar modo de conducción">${modeLabel}</button>
      ${customBtn}
      <button type="button" class="apex-chip-btn ranking" id="apex-tb-ranking">RANKING</button>
      <button type="button" class="apex-chip-btn" id="apex-tb-settings" title="Ajustes de interfaz">AJUSTES</button>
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
    bar.querySelector('#apex-tb-story').onclick = openCareerModal;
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
    bar.querySelector('#apex-tb-ranking').onclick = () => openRankingModal();
    bar.querySelector('#apex-tb-settings').onclick = () => window.__APEX_UI_SFX__?.openSettingsModal?.();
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

  let _earthRafId = 0;
  let _earthCurrentLon = -4;
  let _earthCurrentLat = 39;
  function stopEarthGlobe() {
    if (_earthRafId) {
      cancelAnimationFrame(_earthRafId);
      _earthRafId = 0;
    }
  }

  function closeModal() {
    stopEarthGlobe();
    if (state.onlinePendingTimer) {
      clearTimeout(state.onlinePendingTimer);
      state.onlinePendingTimer = null;
    }
    state.onlineBusy = false;
    state.openModal = null;
    const bd = getModalBackdrop();
    bd.classList.remove('open');
    bd.innerHTML = '';
  }

  // World Tour Career Mode (Modo Historia · Gira Mundial a la Fórmula 1)
  const CAREER_TRACK_SVGS = {
    valencia: 'M 20,42 L 20,27 L 20,12 L 29,5 L 46,7 L 52,18 L 40,26 L 46,35 L 62,37 L 67,48 L 57,56 L 39,57 L 25,52 Z',
    monza: 'M 20,44 L 20,29 L 20,10 L 28,5 L 46,6 L 62,14 L 67,29 L 55,38 L 62,48 L 52,57 L 33,58 L 22,52 Z',
    monaco: 'M 21,44 L 21,28 L 21,13 L 32,6 L 48,8 L 60,18 L 52,24 L 64,33 L 70,44 L 57,51 L 48,46 L 43,55 L 29,57 L 22,51 Z',
    silverstone: 'M 21,44 L 21,28 L 19,12 L 31,5 L 49,7 L 44,16 L 59,18 L 69,26 L 62,34 L 73,43 L 66,54 L 47,58 L 32,52 L 23,52 Z',
    spa: 'M 23,46 L 23,32 L 18,22 L 25,13 L 19,4 L 35,2 L 54,6 L 68,14 L 61,25 L 74,34 L 66,45 L 55,51 L 44,48 L 37,55 L 27,53 Z',
    lampa: 'M31.3 29.9 L31.3 31.8 L31.4 33.8 L31.8 35.8 L32.6 37.6 L33.9 39.1 L35.3 40.5 L36.5 42.1 L37.4 43.9 L37.6 45.8 L37.0 47.7 L35.5 49.0 L33.7 49.8 L31.8 50.5 L30.2 51.7 L29.3 53.5 L29.4 55.4 L30.6 57.0 L32.5 57.5 L34.5 57.4 L36.4 57.2 L38.4 56.9 L40.4 56.6 L42.4 56.3 L44.4 56.1 L46.3 55.8 L48.3 55.6 L50.3 55.3 L52.3 55.0 L54.2 54.8 L56.2 54.5 L58.2 54.1 L60.0 53.3 L61.2 51.8 L61.7 49.9 L61.7 47.9 L61.6 45.9 L61.4 43.9 L61.1 41.9 L60.7 40.0 L59.8 38.2 L58.1 37.2 L56.1 37.3 L54.6 38.5 L53.8 40.3 L53.7 42.2 L53.7 44.2 L53.3 46.2 L52.0 47.7 L50.2 48.5 L48.2 48.6 L46.5 47.8 L45.7 46.0 L45.7 44.0 L46.0 42.1 L46.2 40.1 L45.9 38.1 L44.8 36.5 L43.0 35.6 L41.1 35.1 L39.2 34.5 L37.8 33.1 L37.0 31.3 L36.8 29.3 L36.9 27.3 L37.3 25.4 L38.3 23.7 L39.9 22.6 L41.9 22.1 L43.9 21.9 L45.8 21.8 L47.8 21.3 L49.4 20.2 L50.2 18.4 L50.6 16.4 L50.9 14.5 L51.8 12.7 L53.4 11.7 L55.4 11.8 L56.8 13.2 L57.4 15.1 L57.7 17.1 L57.9 19.1 L58.3 21.0 L59.3 22.7 L61.1 23.0 L62.3 21.5 L62.7 19.5 L62.6 17.5 L62.4 15.5 L62.2 13.6 L61.9 11.6 L61.7 9.6 L61.1 7.7 L60.0 6.0 L58.3 5.1 L56.3 4.7 L54.3 4.5 L52.4 4.5 L50.4 4.5 L48.4 4.5 L46.4 4.5 L44.4 4.5 L42.4 4.5 L40.4 4.5 L38.4 4.5 L36.4 4.7 L34.5 5.2 L32.8 6.3 L31.8 8.0 L31.4 9.9 L31.2 11.9 L31.2 13.9 L31.2 15.9 L31.2 17.9 L31.2 19.9 L31.2 21.9 L31.3 23.9 L31.3 25.9 L31.3 27.9 Z',
    lampa_kc2: 'M45.6,55.3 L43.8,55.6 L42.1,55.9 L40.3,56.2 L38.6,56.5 L36.8,56.9 L35.1,57 L33.5,56.4 L32.8,54.8 L32.7,53 L32.9,51.2 L33.6,49.7 L35.2,48.9 L36.9,48.7 L38.7,48.4 L40.1,47.4 L40.5,45.7 L40.3,43.9 L39.6,42.3 L38.6,40.8 L37.2,39.7 L35.7,38.9 L34.4,37.6 L33.9,35.9 L33.8,34.2 L33.8,32.4 L33.8,30.6 L33.8,28.8 L33.8,27.1 L33.8,25.3 L33.8,23.5 L33.8,21.8 L33.8,20 L33.8,18.2 L33.8,16.4 L33.8,14.7 L33.8,12.9 L33.8,11.1 L33.8,9.4 L34,7.6 L34.6,6 L36.2,5.2 L38,5.1 L39.7,5.1 L41.5,5.1 L43.3,5.1 L45.1,5.1 L46.8,5.1 L48.6,5.1 L50.4,5.1 L52.1,5 L53.9,5.1 L55.7,5.2 L57.2,6.1 L57.8,7.7 L58,9.5 L58.2,11.3 L58.4,13 L58.6,14.8 L58.7,16.5 L58.9,18.3 L59,20.1 L59.2,21.8 L59.3,23.6 L58.6,25.2 L57,25.7 L55.4,25 L54.8,23.4 L54.6,21.6 L54.5,19.9 L54.4,18.1 L54.3,16.3 L54.1,14.6 L53.6,12.9 L52,12.2 L50.2,12.2 L48.5,12.5 L47.7,14.1 L47.6,15.8 L47.6,17.6 L47.5,19.4 L47.4,21.1 L46.4,22.5 L44.6,22.8 L42.9,22.8 L41.1,22.8 L39.4,23.1 L38.1,24.4 L37.9,26.1 L37.8,27.9 L37.8,29.6 L37.8,31.4 L38,33.2 L38.8,34.7 L40.4,35.3 L42.2,35.4 L44,35.3 L45.7,35.3 L47.5,35.3 L49.3,35.2 L51.1,35.2 L52.8,35.3 L54.6,35.4 L56.3,35.9 L57.6,37 L58.2,38.7 L58.4,40.4 L58.4,42.2 L58.5,44 L58.4,45.8 L58.4,47.5 L58.5,49.3 L58.3,51.1 L57.5,52.6 L56.1,53.6 L54.3,53.9 L52.6,54.3 L50.8,54.5 L49.1,54.8 L47.3,55.1 Z',
    km42: 'M41.8 57.1 L37.7 56.9 L33.7 56.3 L30.0 55.1 L26.6 53.0 L23.5 50.6 L20.9 47.6 L19.4 44.1 L19.0 40.1 L19.3 36.1 L19.7 32.0 L20.0 27.9 L20.1 23.8 L20.0 19.6 L20.3 15.6 L21.2 11.7 L23.0 8.3 L26.0 6.1 L29.8 5.0 L33.9 4.7 L38.0 4.8 L42.1 5.2 L45.7 6.3 L48.2 8.8 L48.8 12.4 L47.5 15.9 L44.7 18.1 L41.3 17.9 L39.1 15.2 L37.4 12.0 L34.5 10.8 L31.4 12.4 L29.7 15.6 L30.1 19.3 L31.9 22.8 L34.3 26.0 L37.1 29.0 L39.7 32.1 L42.1 35.3 L44.4 38.6 L46.7 41.8 L49.4 44.0 L52.3 43.2 L54.5 40.1 L55.3 36.3 L55.1 32.4 L55.0 28.3 L55.8 24.5 L58.1 21.6 L61.5 20.4 L64.3 21.9 L65.1 25.3 L64.2 29.1 L62.5 32.6 L61.0 36.2 L60.1 40.0 L59.4 44.0 L58.0 47.6 L55.6 50.4 L52.1 51.6 L48.5 50.6 L45.4 48.3 L42.5 45.4 L39.2 43.6 L35.8 44.2 L32.5 45.8 L29.3 45.2 L27.5 42.3 L28.1 38.7 L30.4 35.6 L33.6 33.3 L37.1 31.1 L40.6 28.8 L43.9 26.3 L46.9 23.5 L49.4 20.4 L51.7 17.2 L54.1 14.0 L57.0 11.2 L60.4 9.7 L64.3 9.5 L68.0 10.6 L70.9 13.0 L72.4 16.6 L72.9 20.6 L73.0 24.8 L72.7 28.9 L71.9 32.7 L69.9 35.9 L67.1 38.7 L65.9 41.9 L67.0 45.4 L68.2 49.0 L67.8 52.8 L65.8 55.8 L62.4 57.2 L58.4 57.3 L54.3 57.2 L50.2 57.2 L46.0 57.2 Z',
  };

  const F1_POINTS_TABLE = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

  const CAREER_TEAMS = [
    {
      id: 'barrio_viejo',
      contractLength: 2,
      tier: 1,
      name: 'Escudería Barrio Viejo',
      category: 'Karting Club · Último equipo',
      pitch: 'Presupuesto mínimo y chasis gastado. Tu punto de partida desde cero.',
      goalText: 'Sumar experiencia y demostrar ritmo',
      reqLevel: 0,
      reqPoints: 0,
      chassisBodyId: 'classic',
      upgrades: { engine: 1, tires: 1, brakes: 1, chassis: 1 },
      colors: { primary: '#64748b', secondary: '#1e293b', accent: '#cbd5e1', number: '99' },
      rating: 42,
    },
    {
      id: 'rapido_sur',
      contractLength: 3,
      tier: 2,
      name: 'Rápido Sur Racing',
      category: 'Karting Regional',
      pitch: 'Vieron tu progreso en pista y te ofrecen un chasis revisado con mejor motor.',
      goalText: 'Pelear Top 5 en la gira regional',
      reqLevel: 1,
      reqPoints: 15,
      chassisBodyId: 'classic',
      upgrades: { engine: 2, tires: 2, brakes: 2, chassis: 1 },
      colors: { primary: '#16a34a', secondary: '#0f172a', accent: '#facc15', number: '72' },
      rating: 58,
    },
    {
      id: 'toro_norte',
      contractLength: 4,
      tier: 3,
      name: 'Toro Norte FIA',
      category: 'Serie Internacional FIA',
      pitch: 'Equipo oficial europeo con ingenieros de pista y telemetría profesional.',
      goalText: 'Luchar por podios en Europa',
      reqLevel: 2,
      reqPoints: 45,
      chassisBodyId: 'enduro',
      upgrades: { engine: 3, tires: 3, brakes: 2, chassis: 2 },
      colors: { primary: '#0284c7', secondary: '#082f49', accent: '#38bdf8', number: '41' },
      rating: 71,
    },
    {
      id: 'papaya_academy',
      contractLength: 4,
      tier: 4,
      name: 'Papaya Junior Academy',
      category: 'Academia Fórmula',
      pitch: 'Programa oficial de talentos rumbo a la Fórmula 1 con aerodinámica mejorada.',
      goalText: 'Terminar Top 3 en el calendario internacional',
      reqLevel: 4,
      reqPoints: 90,
      chassisBodyId: 'enduro',
      upgrades: { engine: 3, tires: 4, brakes: 3, chassis: 3 },
      colors: { primary: '#ea580c', secondary: '#18181b', accent: '#38bdf8', number: '24' },
      rating: 82,
    },
    {
      id: 'andes_motorsport',
      contractLength: 3,
      tier: 2,
      name: 'Andes Motorsport',
      category: 'Karting Regional · Sudamérica',
      pitch: 'Escudería emergente con gran tracción y frenada potente. Ideal para pelear victorias.',
      goalText: 'Consolidarse en el Top 4 regional',
      reqLevel: 1,
      reqPoints: 12,
      chassisBodyId: 'classic',
      upgrades: { engine: 2, tires: 2, brakes: 3, chassis: 2 },
      colors: { primary: '#dc2626', secondary: '#0b1933', accent: '#f8fafc', number: '18' },
      rating: 61,
    },
    {
      id: 'scuderia_alba',
      contractLength: 4,
      tier: 3,
      name: 'Scuderia Alba Corse',
      category: 'Serie Internacional FIA · Italia',
      pitch: 'Estructura italiana legendaria de formación con chasis afilado y neumáticos blandos.',
      goalText: 'Pelear victorias y poles en Europa',
      reqLevel: 2,
      reqPoints: 40,
      chassisBodyId: 'enduro',
      upgrades: { engine: 3, tires: 4, brakes: 2, chassis: 3 },
      colors: { primary: '#b91c1c', secondary: '#1c1917', accent: '#facc15', number: '27' },
      rating: 74,
    },
    {
      id: 'silver_arrow_jr',
      contractLength: 4,
      tier: 4,
      name: 'Silver Arrow Junior Team',
      category: 'Academia Fórmula 1',
      pitch: 'Programa oficial rumbo a la Fórmula 1 con motor de punta y telemetría de fábrica.',
      goalText: 'Ganar el campeonato internacional antes de F1',
      reqLevel: 4,
      reqPoints: 85,
      chassisBodyId: 'enduro',
      upgrades: { engine: 4, tires: 3, brakes: 4, chassis: 3 },
      colors: { primary: '#94a3b8', secondary: '#0f172a', accent: '#2dd4bf', number: '63' },
      rating: 85,
    },
    {
      id: 'veloce_f1',
      contractLength: 5,
      tier: 5,
      comingSoon: true,
      name: 'Veloce Scuderia F1',
      category: 'Fórmula 1 · Próximamente',
      pitch: 'Disponible en una futura actualización de Fórmula 1.',
      goalText: 'Próximamente',
      reqLevel: 6,
      reqPoints: 145,
      chassisBodyId: 'aero',
      upgrades: { engine: 4, tires: 4, brakes: 4, chassis: 4 },
      colors: { primary: '#c81d25', secondary: '#14171f', accent: '#f5b700', number: '16' },
      rating: 91,
    },
    {
      id: 'apex_works_f1',
      contractLength: 5,
      tier: 6,
      comingSoon: true,
      name: 'Apex Carbon Works F1',
      category: 'Fórmula 1 · Próximamente',
      pitch: 'Disponible en una futura actualización de Fórmula 1.',
      goalText: 'Próximamente',
      reqLevel: 8,
      reqPoints: 200,
      chassisBodyId: 'aero',
      upgrades: { engine: 5, tires: 5, brakes: 5, chassis: 5 },
      colors: { primary: '#0ea5e9', secondary: '#090d16', accent: '#22d3ee', number: '01' },
      rating: 99,
    },
  ];

  // Modo Historia: empieza en Chile y avanza a pistas internacionales famosas de karting.
  // Para agregar más pistas chilenas más adelante, insértalas justo después de la parada 1 (Chile).
  const WORLD_TOUR_CALENDAR = [
    // Temporada 1 · Iniciación (Fácil → Medio)
    { round: 1, season: 1, diffLevel: 1, diffLabel: 'Fácil', seasonName: 'Temporada 1 · Iniciación', country: 'Chile', flagCode: 'cl', city: 'Lampa', eventName: 'Lampa Diciembre', circuitId: 'lampa_kc2', lighting: 'day', laps: 2, aiCount: 6, difficulty: 'rookie', targetPos: 3, targetLapMs: 31500 },
    { round: 2, season: 1, diffLevel: 2, diffLabel: 'Medio', seasonName: 'Temporada 1 · Iniciación', country: 'Chile', flagCode: 'cl', city: 'Lampa', eventName: 'Lampa ROK Cup', circuitId: 'lampa', lighting: 'day', laps: 3, aiCount: 7, difficulty: 'amateur', targetPos: 3, targetLapMs: 36500 },
    { round: 3, season: 1, diffLevel: 2, diffLabel: 'Medio', seasonName: 'Temporada 1 · Iniciación', country: 'Italia', flagCode: 'it', city: 'Lonato', eventName: 'South Garda · Lonato', circuitId: 'lonato', lighting: 'day', laps: 3, aiCount: 7, difficulty: 'amateur', targetPos: 3, targetLapMs: 39000 },
    { round: 4, season: 1, diffLevel: 2, diffLabel: 'Medio', seasonName: 'Temporada 1 · Iniciación', country: 'Suecia', flagCode: 'se', city: 'Escania', eventName: 'Åsum Ring · Kristianstad', circuitId: 'kristianstad', lighting: 'day', laps: 3, aiCount: 8, difficulty: 'amateur', targetPos: 3, targetLapMs: 39500 },
    { round: 5, season: 1, diffLevel: 3, diffLabel: 'Medio-Alto', seasonName: 'Temporada 1 · Iniciación', country: 'Italia', flagCode: 'it', city: 'Véneto', eventName: 'Adria Karting Raceway', circuitId: 'adria', lighting: 'day', laps: 3, aiCount: 8, difficulty: 'amateur', targetPos: 3, targetLapMs: 39500 },
    // Temporada 2 · Tour Internacional (Medio-Alto → Difícil)
    { round: 6, season: 2, diffLevel: 3, diffLabel: 'Medio-Alto', seasonName: 'Temporada 2 · Tour Internacional', country: 'Bélgica', flagCode: 'be', city: 'Limburgo', eventName: 'Karting Genk', circuitId: 'genk', lighting: 'day', laps: 3, aiCount: 9, difficulty: 'pro', targetPos: 3, targetLapMs: 40500 },
    { round: 7, season: 2, diffLevel: 3, diffLabel: 'Medio-Alto', seasonName: 'Temporada 2 · Tour Internacional', country: 'España', flagCode: 'es', city: 'Cheste', eventName: 'Open de Valencia', circuitId: 'valencia', lighting: 'day', laps: 3, aiCount: 9, difficulty: 'pro', targetPos: 3, targetLapMs: 42000 },
    { round: 8, season: 2, diffLevel: 4, diffLabel: 'Difícil', seasonName: 'Temporada 2 · Tour Internacional', country: 'Italia', flagCode: 'it', city: 'Lombardía', eventName: 'Masters de Monza', circuitId: 'monza', lighting: 'day', laps: 4, aiCount: 10, difficulty: 'pro', targetPos: 3, targetLapMs: 37500 },
    { round: 9, season: 2, diffLevel: 4, diffLabel: 'Difícil', seasonName: 'Temporada 2 · Tour Internacional', country: 'Italia', flagCode: 'it', city: 'Sarno', eventName: 'Internacional de Nápoles', circuitId: 'sarno', lighting: 'sunset', laps: 4, aiCount: 10, difficulty: 'pro', targetPos: 3, targetLapMs: 41500 },
    { round: 10, season: 2, diffLevel: 4, diffLabel: 'Difícil', seasonName: 'Temporada 2 · Tour Internacional', country: 'Mónaco', flagCode: 'mc', city: 'Montecarlo', eventName: 'Clásico de Montecarlo', circuitId: 'monaco', lighting: 'day', laps: 4, aiCount: 11, difficulty: 'pro', targetPos: 3, targetLapMs: 42000 },
    // Temporada 3 · Élite Mundial (Muy Difícil → Leyenda)
    { round: 11, season: 3, diffLevel: 5, diffLabel: 'Muy Difícil', seasonName: 'Temporada 3 · Élite Mundial', country: 'España', flagCode: 'es', city: 'Zaragoza', eventName: 'Internacional de Zuera', circuitId: 'zuera', lighting: 'day', laps: 4, aiCount: 11, difficulty: 'pro', targetPos: 3, targetLapMs: 43000 },
    { round: 12, season: 3, diffLevel: 6, diffLabel: 'Experto', seasonName: 'Temporada 3 · Élite Mundial', country: 'Chile', flagCode: 'cl', city: 'KM42', eventName: 'Desafío Chile · KM42', circuitId: 'km42', lighting: 'sunset', laps: 4, aiCount: 12, difficulty: 'fia', targetPos: 3, targetLapMs: 43500 },
    { round: 13, season: 3, diffLevel: 6, diffLabel: 'Experto', seasonName: 'Temporada 3 · Élite Mundial', country: 'Reino Unido', flagCode: 'gb', city: 'Northampton', eventName: 'Copa Silverstone', circuitId: 'silverstone', lighting: 'sunset', laps: 5, aiCount: 13, difficulty: 'fia', targetPos: 3, targetLapMs: 45500 },
    { round: 14, season: 3, diffLevel: 6, diffLabel: 'Final · Leyenda', seasonName: 'Temporada 3 · Élite Mundial', country: 'Bélgica', flagCode: 'be', city: 'Ardenas', eventName: 'Gran Final en Spa', circuitId: 'spa', lighting: 'sunset', laps: 5, aiCount: 14, difficulty: 'fia', targetPos: 3, targetLapMs: 48500 },
  ];

  function createFreshCareer() {
    return {
      version: 1,
      calendarVersion: 3,
      xp: 0,
      points: 0,
      teamId: 'barrio_viejo',
      roundIndex: 0, // 0..11 (empieza en Chile)
      stage: 'practice', // 'practice' | 'race'
      practiceDone: false,
      practiceBestMs: null,
      champion: false,
      racesCompleted: 0,
      wins: 0,
      podiums: 0,
      declinedOffers: [],
      results: [],
      contractTotalRaces: 2,
      contractRacesLeft: 2,
      signedTeams: ['barrio_viejo'],
      contractHistory: [{ teamId: 'barrio_viejo', round: 1, races: 2 }],
    };
  }

  function ensureCareer() {
    if (!state.career) {
      const saved = safeReadJson(STORAGE_CAREER, null);
      if (saved && saved.version === 1 && typeof saved.roundIndex === 'number') {
        state.career = { ...createFreshCareer(), ...saved };
        if (saved.calendarVersion !== 3) {
          state.career.calendarVersion = 3;
          state.career.roundIndex = 0;
          state.career.stage = 'practice';
          state.career.practiceDone = false;
          state.career.champion = false;
        }
      } else {
        state.career = createFreshCareer();
      }
    }
    const signedSet = new Set(['barrio_viejo']);
    if (Array.isArray(state.career.signedTeams)) state.career.signedTeams.forEach((id) => signedSet.add(id));
    if (Array.isArray(state.career.contractHistory)) state.career.contractHistory.forEach((c) => { if (c?.teamId) signedSet.add(c.teamId); });
    if (state.career.teamId) signedSet.add(state.career.teamId);
    state.career.signedTeams = Array.from(signedSet).filter((id) => CAREER_TEAMS.some((t) => t.id === id && !t.comingSoon));
    const curTeam = getCareerTeam(state.career.teamId);
    if (curTeam.comingSoon) {
      state.career.teamId = 'papaya_academy';
      if (!state.career.signedTeams.includes('papaya_academy')) state.career.signedTeams.push('papaya_academy');
    }
    if (typeof state.career.contractTotalRaces !== 'number' || state.career.contractTotalRaces < 1) {
      state.career.contractTotalRaces = curTeam.contractLength || 3;
    }
    if (typeof state.career.contractRacesLeft !== 'number' || !Number.isFinite(state.career.contractRacesLeft)) {
      state.career.contractRacesLeft = state.career.contractTotalRaces;
    }
    state.career.contractRacesLeft = Math.max(0, Math.min(state.career.contractTotalRaces, Math.round(state.career.contractRacesLeft)));
    if (state.career.roundIndex >= WORLD_TOUR_CALENDAR.length) {
      state.career.roundIndex = WORLD_TOUR_CALENDAR.length - 1;
      state.career.stage = 'race';
      state.career.practiceDone = true;
    }
    return state.career;
  }

  function saveCareer() {
    try {
      localStorage.setItem(STORAGE_CAREER, JSON.stringify(ensureCareer()));
    } catch {}
    refreshTopBar();
  }

  function getCareerLevel(xp) {
    return Math.max(0, Math.floor((Number(xp) || 0) / 150));
  }

  function getCareerTeam(teamId) {
    return CAREER_TEAMS.find((t) => t.id === teamId) || CAREER_TEAMS[0];
  }

  function getActiveSignedTeam() {
    const career = ensureCareer();
    return getCareerTeam(career?.teamId);
  }

  function getActiveSignedTeamName() {
    return getActiveSignedTeam()?.name || '';
  }

  function getLightingLabel(l) {
    if (l === 'night') return 'Nocturno';
    if (l === 'sunset') return 'Atardecer';
    return 'Día';
  }

  function isContractWindowOpen(career) {
    return (career.contractRacesLeft || 0) <= 0;
  }

  function getAvailableContractOffers(career) {
    if (!isContractWindowOpen(career)) return [];
    const curTeam = getCareerTeam(career.teamId);
    const lvl = getCareerLevel(career.xp);
    const eligible = CAREER_TEAMS.filter(
      (t) =>
        !t.comingSoon &&
        t.id !== curTeam.id &&
        t.tier <= Math.min(4, curTeam.tier + 1) &&
        lvl >= t.reqLevel &&
        career.points >= t.reqPoints
    );
    // Always offer strong rival choices (and fallback to same-tier rivals so signing window always has real options)
    const sorted = eligible.sort((a, b) => (b.tier - a.tier) || (b.rating - a.rating));
    if (sorted.length >= 2) return sorted.slice(0, 3);
    const extras = CAREER_TEAMS.filter((t) => !t.comingSoon && t.id !== curTeam.id && t.tier <= 2 && !sorted.some((s) => s.id === t.id));
    return [...sorted, ...extras].slice(0, 3);
  }

  function applyTeamToEngine(target) {
    if (!target) return;
    const eng = getEngine();
    if (eng) {
      eng.customStyle = { ...target.colors };
      eng.upgrades = { ...target.upgrades };
    }
    try {
      playerDriverKey = '';
      refreshPlayerCustomization();
    } catch {}
    try {
      window.dispatchEvent(new CustomEvent('apex:team-changed', { detail: { team: target } }));
    } catch {}
  }

  function switchCareerTeam(teamId, reopenMode = 'career') {
    const career = ensureCareer();
    if (!isContractWindowOpen(career)) {
      try { window.__APEX_UI_SFX__?.playError?.(); } catch {}
      showToast(`Contrato vigente: quedan ${career.contractRacesLeft} carrera(s) con ${getCareerTeam(career.teamId).name}.`);
      return false;
    }
    return signCareerContract(teamId, reopenMode);
  }

  function signCareerContract(teamId, reopenMode = 'career') {
    const career = ensureCareer();
    const target = CAREER_TEAMS.find((t) => t.id === teamId && !t.comingSoon);
    if (!target) return;
    const isRenewal = target.id === career.teamId;
    const term = Math.max(2, Number(target.contractLength) || 3);
    career.teamId = target.id;
    career.contractTotalRaces = term;
    career.contractRacesLeft = term;
    career.signedTeams = Array.isArray(career.signedTeams) ? career.signedTeams : ['barrio_viejo'];
    if (!career.signedTeams.includes(target.id)) career.signedTeams.push(target.id);
    career.contractHistory = Array.isArray(career.contractHistory) ? career.contractHistory : [];
    career.contractHistory.push({ teamId: target.id, round: Math.min(WORLD_TOUR_CALENDAR.length, career.roundIndex + 1), races: term, renewal: isRenewal });
    career.declinedOffers = [];
    if (target.colors?.primary) {
      state.suitColor = normalizeHexColor(target.colors.primary, state.suitColor);
      try { persistCustomizationStorage(); } catch {}
      try { updateHomeCustomUI(); } catch {}
    }
    saveCareer();
    applyTeamToEngine(target);
    const pilotLabel = getSafePilotName();
    showToast(isRenewal ? `Renovaste con ${target.name} por ${term} carreras.` : `¡Contrato firmado con ${target.name} por ${term} carreras!`);
    if (reopenMode === 'picker') openTeamPickerModal();
    else if (reopenMode === 'career') openCareerModal();
    showCareerNewsFlash({
      mode: (career.contractHistory.length % 2 === 1) ? 'paper' : 'tv',
      tag: isRenewal ? 'RENOVACIÓN OFICIAL' : 'FICHAJE BOMBA',
      icon: '✍️',
      accent: target.colors?.primary || '#dc2626',
      country: target.category || 'Gira Mundial',
      headline: isRenewal ? `${pilotLabel} renueva con ${target.name}` : `${pilotLabel} firma con ${target.name}`,
      sub: `Contrato por ${term} carreras · Dorsal #${target.colors?.number || '07'} · Auto ${target.rating}/100`,
      body: `El piloto ${pilotLabel} ${isRenewal ? 'extiende su vínculo' : 'sella su traspaso oficial'} con ${target.name} por las próximas ${term} carreras. ${target.pitch || 'Afrontará las próximas fechas con un kart renovado.'}`,
      ticker: `${isRenewal ? 'RENOVACIÓN' : 'FICHAJE OFICIAL'} • ${pilotLabel} con ${target.name} (${term} carreras) • Dorsal #${target.colors?.number || '07'} • Rumbo a la F1 • `,
    });
  }

  function declineCareerOffer(teamId) {
    const career = ensureCareer();
    career.declinedOffers = Array.isArray(career.declinedOffers) ? career.declinedOffers : [];
    if (!career.declinedOffers.includes(teamId)) career.declinedOffers.push(teamId);
    saveCareer();
    showToast('Oferta rechazada. Seguirás con tu escudería actual.');
    openCareerModal();
  }

  function resetCareerSilent() {
    state.career = createFreshCareer();
    state.activeCareerSession = null;
    window.__APEX_ENH_CAREER_ACTIVE__ = false;
    state.lastCareerReport = null;
    state.careerResetConfirm = false;
    saveCareer();
    try {
      window.dispatchEvent(new CustomEvent('apex:team-changed', { detail: { team: getCareerTeam(state.career.teamId), racesLeft: state.career.contractRacesLeft } }));
    } catch {}
  }

  function resetCareer() {
    resetCareerSilent();
    try {
      if (typeof window.__APEX_RESET_STORY__ === 'function') {
        window.__APEX_RESET_STORY__(true);
      } else if (window.__APEX_STORY_CAMPAIGN_KEY__) {
        localStorage.setItem(window.__APEX_STORY_CAMPAIGN_KEY__, JSON.stringify({ unlockedCount: 1, results: {} }));
        window.dispatchEvent(new CustomEvent('apex:story-progress-changed', { detail: { unlockedCount: 1, results: {} } }));
      }
    } catch {}
    showToast('Modo Historia reiniciado desde el Capítulo 1.');
    openCareerModal();
  }

  function buildCareerPracticeBar() {
    if (document.getElementById('apex-career-practice-bar')) return;
    const bar = document.createElement('div');
    bar.id = 'apex-career-practice-bar';
    bar.innerHTML = `
      <div id="apex-cp-text" style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></div>
      <button type="button" class="apex-tool-btn" id="apex-cp-finish" style="font-size:11px;padding:4px 9px;white-space:nowrap;color:#38bdf8;border-color:rgba(56,189,248,0.45)">Finalizar práctica</button>
    `;
    document.body.appendChild(bar);
    bar.querySelector('#apex-cp-finish').onclick = () => {
      if (state.activeCareerSession && state.activeCareerSession.stage === 'practice') {
        completeCareerPracticeSession(true);
      }
    };
  }

  function updateCareerPracticeHud(eng, activeRace) {
    const bar = document.getElementById('apex-career-practice-bar');
    if (!bar) return;
    const sess = state.activeCareerSession;
    const show = Boolean(activeRace && sess && sess.stage === 'practice' && !sess.completed && eng && !eng.isOnlineRace);
    bar.classList.toggle('visible', show);
    if (!show) return;

    const pk = Array.isArray(eng.karts) ? eng.karts.find((k) => k?.state?.isPlayer) : null;
    const st = pk?.state;
    const targetLaps = sess.practiceLaps || 2;
    const curLap = Math.max(1, Math.min(targetLaps, Number(st?.lap) || 1));
    const bestMs = Number(st?.bestLapMs) || 0;
    const txt = bar.querySelector('#apex-cp-text');
    if (txt) {
      txt.textContent = `Entrenamiento · Vuelta ${curLap}/${targetLaps} · Meta ${fmtTime(sess.targetLapMs)}${bestMs > 0 ? ` · Mejor ${fmtTime(bestMs)}` : ''}`;
    }

    // Track completed training laps automatically (timeTrial runs indefinitely in engine)
    if (st && Number(st.lap) > targetLaps && !sess.completed) {
      completeCareerPracticeSession(false);
    }
  }

  function startAssignedCareerSession() {
    const career = ensureCareer();
    if (career.champion && career.roundIndex >= WORLD_TOUR_CALENDAR.length) {
      openCareerModal();
      return;
    }
    const rIdx = Math.max(0, Math.min(WORLD_TOUR_CALENDAR.length - 1, career.roundIndex));
    const round = WORLD_TOUR_CALENDAR[rIdx];
    const team = getCareerTeam(career.teamId);
    const stage = career.stage === 'race' ? 'race' : 'practice';
    const eng = getEngine();
    if (!eng || typeof eng.startRace !== 'function') {
      showToast('El simulador aún se está cargando. Intenta en un segundo.');
      return;
    }

    // Ensure assigned circuit exists
    const avail = getAllTracks();
    const circuitId = avail.some((t) => t.id === round.circuitId) ? round.circuitId : 'valencia';

    // Apply team livery, number & real mechanical performance for this team tier
    eng.pilotName = state.pilotName;
    eng.customStyle = { ...team.colors };
    eng.upgrades = { ...team.upgrades };

    window.__APEX_ENH_CAREER_ACTIVE__ = true;
    state.activeCareerSession = {
      roundIndex: rIdx,
      round: round.round,
      stage,
      teamId: team.id,
      circuitId,
      targetLapMs: round.targetLapMs,
      targetPos: round.targetPos,
      practiceLaps: 2,
      completed: false,
      startedAt: Date.now(),
    };

    closeModal();
    hideHomeScreen();
    if (state.controlMode === 'tilt') enableTilt();

    const baseSettings = {
      circuitId,
      mode: stage === 'practice' ? 'timeTrial' : 'story',
      difficulty: round.difficulty,
      liveryId: 'custom',
      lighting: round.lighting,
      transmission: eng.settings?.transmission || 'auto',
      laps: stage === 'practice' ? 2 : round.laps,
      chassisBodyId: team.chassisBodyId || 'classic',
      aiCount: stage === 'practice' ? 0 : round.aiCount,
      useQualifying: stage === 'race',
    };

    try {
      if (typeof eng.onRaceFinished === 'function' && !eng.__apexCareerHooked) {
        eng.__apexCareerHooked = true;
        const origFinished = eng.onRaceFinished.bind(eng);
        eng.onRaceFinished = (payload) => {
          try {
            if (state.activeCareerSession && state.activeCareerSession.stage === 'race') {
              handleCareerRaceFinished(payload);
            }
          } catch (err) {
            console.warn('Career finish handler skipped:', err?.message || err);
          }
          return origFinished(payload);
        };
      }
      eng.startRace(baseSettings);
      showToast(
        stage === 'practice'
          ? `Entrenamiento asignado · ${round.country} (${team.name})`
          : `Clasificación y Carrera · ${round.eventName}`
      );
    } catch (err) {
      state.activeCareerSession = null;
      window.__APEX_ENH_CAREER_ACTIVE__ = false;
      showToast(`No se pudo iniciar la etapa: ${err?.message || 'error'}`);
      openCareerModal();
    }
  }

  function completeCareerPracticeSession(endedEarly) {
    const sess = state.activeCareerSession;
    if (!sess || sess.completed || sess.stage !== 'practice') return;
    sess.completed = true;

    const eng = getEngine();
    const pk = Array.isArray(eng?.karts) ? eng.karts.find((k) => k?.state?.isPlayer) : null;
    const bestMs = Number(pk?.state?.bestLapMs) > 0 ? Math.round(Number(pk.state.bestLapMs)) : null;
    const prevCareer = ensureCareer();
    const round = WORLD_TOUR_CALENDAR[sess.roundIndex] || WORLD_TOUR_CALENDAR[0];
    const team = getCareerTeam(prevCareer.teamId);
    const hitTarget = Boolean(bestMs && bestMs <= round.targetLapMs);
    const oldLevel = getCareerLevel(prevCareer.xp);
    const xpGain = endedEarly ? (bestMs ? 20 : 12) : (hitTarget ? 45 : 30);

    prevCareer.xp += xpGain;
    prevCareer.practiceDone = true;
    prevCareer.practiceBestMs = bestMs;
    prevCareer.stage = 'race';
    saveCareer();

    const newLevel = getCareerLevel(prevCareer.xp);
    const newOffers = getAvailableContractOffers(prevCareer);
    state.activeCareerSession = null;
    window.__APEX_ENH_CAREER_ACTIVE__ = false;

    try { eng?.returnToMenu?.(); } catch {}

    state.lastCareerReport = {
      type: 'practice',
      round,
      team,
      bestMs,
      hitTarget,
      xpGain,
      oldLevel,
      newLevel,
      endedEarly,
      newOffers,
    };
    openCareerResultModal();
  }

  function handleCareerRaceFinished(payload) {
    const sess = state.activeCareerSession;
    if (!sess || sess.completed || sess.stage !== 'race') return;
    sess.completed = true;
    state.activeCareerSession = null;
    window.__APEX_ENH_CAREER_ACTIVE__ = false;

    const career = ensureCareer();
    const round = WORLD_TOUR_CALENDAR[sess.roundIndex] || WORLD_TOUR_CALENDAR[0];
    const team = getCareerTeam(career.teamId);
    const position = Math.max(1, Number(payload?.position) || 1);
    const totalRacers = Math.max(position, Number(payload?.totalRacers) || (round.aiCount + 1));
    const bestMs = Number(payload?.bestLapMs) > 0 ? Math.round(Number(payload.bestLapMs)) : null;
    const hitObjective = position <= round.targetPos;
    const pts = position <= F1_POINTS_TABLE.length ? F1_POINTS_TABLE[position - 1] : 0;
    const oldLevel = getCareerLevel(career.xp);
    const xpGain = 25 + Math.max(0, (totalRacers - position + 1) * 6) + (hitObjective ? 35 : 0) + (position === 1 ? 35 : position <= 3 ? 20 : 0);

    career.xp += xpGain;
    career.points += pts;
    career.racesCompleted += 1;
    career.contractRacesLeft = Math.max(0, (Number(career.contractRacesLeft) || 0) - 1);
    if (position === 1) career.wins += 1;
    if (position <= 3) career.podiums += 1;
    // Registra progreso del capítulo en la campaña independiente (desbloquea siguiente SOLO en Top 3)
    const _chRes = (typeof window.__APEX_RECORD_STORY_RESULT__ === 'function') ? window.__APEX_RECORD_STORY_RESULT__(round.circuitId, position, bestMs) : { unlockedNew: position <= 3 };
    if (_chRes?.unlockedNew) { try { showToast('¡Nueva pista desbloqueada! ' + (_chRes.unlockedName || '')); } catch {} }
    career.results = Array.isArray(career.results) ? career.results : [];
    career.results.push({
      round: round.round,
      country: round.country,
      eventName: round.eventName,
      position,
      totalRacers,
      points: pts,
      xp: xpGain,
      bestLapMs: bestMs,
      teamName: team.name,
      hitObjective,
    });

    const isFinalRound = sess.roundIndex >= WORLD_TOUR_CALENDAR.length - 1;
    if (isFinalRound && position === 1) {
      career.champion = true;
    }

    // Advance to next chapter ONLY when finishing in Top 3
    if (!isFinalRound && position <= 3) {
      career.roundIndex = sess.roundIndex + 1;
      career.stage = 'practice';
      career.practiceDone = false;
      career.practiceBestMs = null;
    } else if (position !== 1) {
      // Allow retrying final Grand Prix for the World Championship title
      career.roundIndex = sess.roundIndex;
      career.stage = 'race';
      career.practiceDone = true;
    }

    saveCareer();
    const newLevel = getCareerLevel(career.xp);
    const newOffers = getAvailableContractOffers(career);

    state.lastCareerReport = {
      type: 'race',
      round,
      team,
      position,
      totalRacers,
      pts,
      xpGain,
      bestMs,
      hitObjective,
      oldLevel,
      newLevel,
      isFinalRound,
      becameChampion: isFinalRound && position === 1,
      newOffers,
    };

    const pilotLabel = getSafePilotName();
    const wonRace = position === 1;
    const isChamp = isFinalRound && wonRace;
    const newsPayload = {
      mode: isChamp ? 'paper' : wonRace ? ((round.round % 2 === 1) ? 'tv' : 'paper') : 'tv',
      tag: isChamp ? 'CAMPEÓN MUNDIAL' : wonRace ? '¡VICTORIA!' : position <= 3 ? 'PODIO OFICIAL' : 'RESUMEN GP',
      icon: isChamp ? '👑' : wonRace ? '🏆' : position <= 3 ? '🥇' : '🏁',
      accent: isChamp ? '#ca8a04' : wonRace ? '#16a34a' : '#dc2626',
      flagCode: round.flagCode,
      country: round.country,
      headline: isChamp
        ? `¡${pilotLabel} ES CAMPEÓN MUNDIAL!`
        : wonRace
          ? `¡${pilotLabel} gana en ${round.country}!`
          : position <= 3
            ? `${pilotLabel} sube al podio en ${round.shortName || round.country}`
            : `${pilotLabel} finaliza P${position} en ${round.country}`,
      sub: `${round.eventName} · ${team.name} · +${pts} pts`,
      body: isChamp
        ? `Con una actuación histórica en la final de Spa, ${pilotLabel} levanta la copa de la Gira Mundial de Karting.`
        : wonRace
          ? `Dominio total con ${team.name}: mejor vuelta ${bestMs ? fmtTime(bestMs) : '--:--'} y + ${xpGain} XP para el campeonato.`
          : `Sólida actuación en ${round.eventName} frente a ${totalRacers} pilotos. ${hitObjective ? 'Objetivo del equipo cumplido.' : 'El equipo prepara la siguiente parada.'}`,
      ticker: `ÚLTIMA HORA • ${pilotLabel} P${position}/${totalRacers} en ${round.eventName} (${round.country}) • +${pts} pts • ${team.name} • `,
    };

    // Delay briefly so player sees checkered flag / finish celebration first
    setTimeout(() => {
      if (state.openModal === 'online') return;
      showCareerNewsFlash(newsPayload, () => {
        if (state.openModal !== 'online') openCareerResultModal();
      });
    }, 900);
  }

  function openCareerResultModal() {
    const rep = state.lastCareerReport;
    if (!rep) {
      openCareerModal();
      return;
    }
    state.openModal = 'careerResult';
    const bd = getModalBackdrop();
    bd.classList.add('open');

    const career = ensureCareer();
    const nextRound = WORLD_TOUR_CALENDAR[Math.min(WORLD_TOUR_CALENDAR.length - 1, career.roundIndex)];
    const levelUp = rep.newLevel > rep.oldLevel;

    const offersHtml = rep.newOffers && rep.newOffers.length
      ? `
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:4px">
          <div style="font-size:12px;font-weight:700;color:#facc15">✍️ Contrato finalizado — elige tu próxima escudería (${rep.newOffers.length} ofertas)</div>
          ${rep.newOffers.slice(0, 3).map((t) => `
            <div class="apex-career-offer">
              <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1">
                <div class="apex-career-swatch" style="background:${escapeHtml(t.colors.primary)}"></div>
                <div>
                  <div style="font-size:13.5px;font-weight:700;color:#f8fafc">${escapeHtml(t.name)}</div>
                  <div style="font-size:11.5px;color:#94a3b8">${escapeHtml(t.category)} · Auto #${escapeHtml(t.colors.number)} · Rendimiento ${t.rating}</div>
                </div>
              </div>
              <button type="button" class="apex-btn apex-btn-amber" data-sign-team="${escapeHtml(t.id)}" style="padding:8px 12px;font-size:12px">Firmar contrato</button>
            </div>
          `).join('')}
        </div>
      `
      : '';

    const headline = rep.type === 'practice'
      ? (rep.endedEarly ? 'Entrenamiento registrado' : 'Entrenamiento completado')
      : rep.becameChampion
        ? '¡Campeón de la Gira Mundial!'
        : `Posición P${rep.position} de ${rep.totalRacers}`;

    const sub = `${rep.round.country} · ${rep.round.eventName} · ${rep.team.name}`;

    const statsHtml = rep.type === 'practice'
      ? `
        <div class="apex-stats-row" style="margin-top:0">
          <div class="apex-stat-box"><div class="apex-stat-lbl">Mejor vuelta</div><div class="apex-stat-val" style="color:${rep.hitTarget ? '#4ade80' : '#f8fafc'}">${fmtTime(rep.bestMs)}</div></div>
          <div class="apex-stat-box"><div class="apex-stat-lbl">Meta equipo</div><div class="apex-stat-val">${fmtTime(rep.round.targetLapMs)}</div></div>
          <div class="apex-stat-box"><div class="apex-stat-lbl">Experiencia</div><div class="apex-stat-val" style="color:#38bdf8">+${rep.xpGain} XP</div></div>
        </div>
      `
      : `
        <div class="apex-stats-row" style="margin-top:0">
          <div class="apex-stat-box"><div class="apex-stat-lbl">Puntos GP</div><div class="apex-stat-val" style="color:#facc15">+${rep.pts}</div></div>
          <div class="apex-stat-box"><div class="apex-stat-lbl">Experiencia</div><div class="apex-stat-val" style="color:#38bdf8">+${rep.xpGain} XP</div></div>
          <div class="apex-stat-box"><div class="apex-stat-lbl">Objetivo</div><div class="apex-stat-val" style="color:${rep.hitObjective ? '#4ade80' : '#f87171'}">${rep.hitObjective ? 'Cumplido' : `Meta P${rep.round.targetPos}`}</div></div>
        </div>
      `;

    const primaryLabel = rep.becameChampion
      ? 'Ver mi trayectoria'
      : rep.type === 'practice'
        ? 'Ir a clasificación y carrera'
        : `Siguiente parada · ${nextRound.country}`;

    bd.innerHTML = `
      <div class="apex-modal apex-font-sans" style="max-width:560px">
        <div class="apex-modal-hdr">
          <div>
            <div class="apex-font-display" style="font-size:21px;font-weight:700;color:${rep.becameChampion ? '#facc15' : '#38bdf8'}">${escapeHtml(headline)}</div>
            <div style="font-size:12px;color:#94a3b8">${escapeHtml(sub)}</div>
          </div>
          <button type="button" class="apex-tool-btn" id="apex-m-close">Cerrar</button>
        </div>
        <div class="apex-career-shell">
          ${statsHtml}
          ${levelUp ? `<div style="font-size:12.5px;color:#4ade80;font-weight:700;padding:8px 10px;background:rgba(20,83,45,0.28);border:1px solid rgba(74,222,128,0.35);border-radius:9px">Subiste de nivel: Nivel ${rep.oldLevel} → Nivel ${rep.newLevel}</div>` : ''}
          ${rep.becameChampion ? `<div style="font-size:12px;color:#e2e8f0;padding:10px 12px;background:#131c2b;border:1px solid rgba(250,204,21,0.35);border-radius:9px">Completaste la Gira Mundial de Karting. La temporada de <strong>Fórmula 1</strong> llegará en una futura actualización; tu licencia y progreso quedarán guardados.</div>` : ''}
          ${offersHtml}
          <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;padding-top:4px">
            <button type="button" class="apex-tool-btn" id="apex-cr-hub">Ver gira mundial</button>
            <button type="button" class="apex-btn apex-btn-story" id="apex-cr-next" style="padding:9px 14px;font-size:12.5px">${escapeHtml(primaryLabel)}</button>
          </div>
        </div>
      </div>
    `;

    bd.querySelector('#apex-m-close').onclick = () => closeModal();
    bd.querySelector('#apex-cr-hub').onclick = () => openCareerModal();
    bd.querySelector('#apex-cr-next').onclick = () => {
      if (rep.becameChampion) openCareerModal();
      else startAssignedCareerSession();
    };
    bd.querySelectorAll('[data-sign-team]').forEach((btn) => {
      btn.onclick = () => signCareerContract(btn.getAttribute('data-sign-team'));
    });
  }


  const TRACK_GEO = {
    valencia: { lat: 39.48, lon: -0.75 },
    lonato: { lat: 45.46, lon: 10.48 },
    kristianstad: { lat: 56.03, lon: 14.15 },
    monza: { lat: 45.62, lon: 9.28 },
    adria: { lat: 45.05, lon: 12.06 },
    genk: { lat: 50.97, lon: 5.5 },
    sarno: { lat: 40.81, lon: 14.62 },
    zuera: { lat: 41.87, lon: -0.79 },
    monaco: { lat: 43.73, lon: 7.42 },
    silverstone: { lat: 52.07, lon: -1.02 },
    lampa: { lat: -33.29, lon: -70.88 },
    lampa_kc2: { lat: -33.29, lon: -70.88 },
    km42: { lat: -33.45, lon: -70.65 },
    spa: { lat: 50.44, lon: 5.97 },
  };

  // Simplified world continents [lon, lat] polygons for crisp orthographic globe rendering
  const EARTH_CONTINENTS = [
    [[-168,66],[-152,70],[-130,70],[-110,69],[-90,68],[-78,62],[-65,58],[-55,51],[-64,45],[-70,41],[-76,35],[-81,25],[-83,29],[-90,29],[-97,26],[-96,19],[-88,21],[-83,10],[-79,8],[-88,14],[-96,16],[-105,20],[-112,28],[-117,32],[-124,42],[-125,49],[-138,59],[-152,60],[-166,60]],
    [[-79,9],[-70,12],[-60,8],[-50,0],[-35,-6],[-38,-15],[-41,-23],[-48,-28],[-53,-34],[-58,-38],[-65,-42],[-67,-55],[-73,-53],[-74,-43],[-72,-33],[-71,-18],[-81,-5],[-78,2]],
    [[-10,36],[-9,43],[-2,43],[-4,48],[2,51],[8,54],[10,58],[5,61],[12,66],[22,70],[31,70],[32,62],[28,55],[30,46],[26,41],[20,39],[16,40],[13,44],[8,44],[2,41],[-5,36]],
    [[-10,36],[-2,36],[10,37],[16,32],[25,31],[33,31],[38,21],[43,12],[51,12],[49,2],[41,-1],[39,-11],[35,-24],[28,-33],[18,-34],[14,-22],[12,-10],[9,4],[0,5],[-8,5],[-14,10],[-17,15],[-16,21],[-12,29]],
    [[28,46],[38,48],[42,56],[54,66],[74,72],[104,74],[136,71],[162,67],[168,61],[152,58],[140,54],[132,43],[124,40],[121,31],[114,22],[108,16],[104,10],[100,14],[97,16],[90,22],[80,10],[72,18],[64,25],[56,26],[46,29],[36,33],[32,37],[26,41]],
    [[114,-22],[122,-17],[132,-12],[142,-11],[146,-18],[153,-26],[150,-36],[140,-38],[129,-33],[116,-34],[114,-28]],
    [[-50,60],[-34,66],[-18,74],[-24,81],[-46,82],[-62,76],[-54,67]],
  ];

  function startEarthGlobe(canvas, roundIndex) {
    stopEarthGlobe();
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = canvas.clientWidth || 158;
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = size * 0.5;
    const cy = size * 0.5;
    const R = size * 0.43;
    const activeRound = WORLD_TOUR_CALENDAR[Math.max(0, Math.min(WORLD_TOUR_CALENDAR.length - 1, roundIndex))];
    const targetGeo = TRACK_GEO[activeRound?.circuitId] || { lat: 39.48, lon: -0.75 };

    const deg2rad = Math.PI / 180;
    const project = (lon, lat, centerLon, centerLat) => {
      const lam = lon * deg2rad;
      const phi = lat * deg2rad;
      const lam0 = centerLon * deg2rad;
      const phi0 = centerLat * deg2rad;
      const cosc = Math.sin(phi0) * Math.sin(phi) + Math.cos(phi0) * Math.cos(phi) * Math.cos(lam - lam0);
      const x = R * Math.cos(phi) * Math.sin(lam - lam0);
      const y = -R * (Math.cos(phi0) * Math.sin(phi) - Math.sin(phi0) * Math.cos(phi) * Math.cos(lam - lam0));
      return { x: cx + x, y: cy + y, z: cosc };
    };

    const shortDeltaLon = (from, to) => ((to - from + 540) % 360) - 180;
    let driftPhase = 0;

    const frame = () => {
      if (!canvas.isConnected) { stopEarthGlobe(); return; }
      driftPhase += 0.012;
      const tgtLon = targetGeo.lon + Math.sin(driftPhase * 0.55) * 14;
      const tgtLat = targetGeo.lat * 0.65 + 10 + Math.cos(driftPhase * 0.4) * 5;
      _earthCurrentLon += shortDeltaLon(_earthCurrentLon, tgtLon) * 0.065;
      _earthCurrentLat += (tgtLat - _earthCurrentLat) * 0.065;

      ctx.clearRect(0, 0, size, size);

      // Subtle atmospheric halo
      const halo = ctx.createRadialGradient(cx, cy, R * 0.85, cx, cy, R * 1.17);
      halo.addColorStop(0, 'rgba(56,189,248,0.42)');
      halo.addColorStop(1, 'rgba(56,189,248,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.17, 0, Math.PI * 2);
      ctx.fill();

      // Clip to globe sphere
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.clip();

      // Ocean gradient
      const ocean = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.08, cx, cy, R * 1.1);
      ocean.addColorStop(0, '#0ea5e9');
      ocean.addColorStop(0.55, '#0369a1');
      ocean.addColorStop(1, '#082f49');
      ctx.fillStyle = ocean;
      ctx.fillRect(cx - R, cy - R, R * 2, R * 2);

      // Graticule grid
      ctx.strokeStyle = 'rgba(186,230,253,0.16)';
      ctx.lineWidth = 0.7;
      for (let lat = -60; lat <= 60; lat += 30) {
        ctx.beginPath();
        let started = false;
        for (let lon = -180; lon <= 180; lon += 10) {
          const p = project(lon, lat, _earthCurrentLon, _earthCurrentLat);
          if (p.z > 0) { if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y); }
          else started = false;
        }
        ctx.stroke();
      }
      for (let lon = -180; lon < 180; lon += 30) {
        ctx.beginPath();
        let started = false;
        for (let lat = -80; lat <= 80; lat += 10) {
          const p = project(lon, lat, _earthCurrentLon, _earthCurrentLat);
          if (p.z > 0) { if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y); }
          else started = false;
        }
        ctx.stroke();
      }

      // Continents
      ctx.fillStyle = '#15803d';
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 0.65;
      for (const poly of EARTH_CONTINENTS) {
        ctx.beginPath();
        let vis = 0;
        let first = true;
        for (const [lon, lat] of poly) {
          const p = project(lon, lat, _earthCurrentLon, _earthCurrentLat);
          if (p.z > -0.1) vis++;
          if (first) { ctx.moveTo(p.x, p.y); first = false; }
          else ctx.lineTo(p.x, p.y);
        }
        ctx.closePath();
        if (vis >= 3) {
          ctx.fill();
          ctx.stroke();
        }
      }

      // Route arcs between consecutive stops
      for (let i = 0; i < WORLD_TOUR_CALENDAR.length - 1; i++) {
        const a = TRACK_GEO[WORLD_TOUR_CALENDAR[i].circuitId];
        const b = TRACK_GEO[WORLD_TOUR_CALENDAR[i + 1].circuitId];
        if (!a || !b) continue;
        const done = i < roundIndex;
        ctx.strokeStyle = done ? 'rgba(74,222,128,0.85)' : 'rgba(250,204,21,0.45)';
        ctx.lineWidth = done ? 1.6 : 1;
        ctx.setLineDash(done ? [] : [2, 2]);
        ctx.beginPath();
        let started = false;
        for (let st = 0; st <= 12; st++) {
          const u = st / 12;
          const lon = a.lon + shortDeltaLon(a.lon, b.lon) * u;
          const lat = a.lat + (b.lat - a.lat) * u;
          const p = project(lon, lat, _earthCurrentLon, _earthCurrentLat);
          if (p.z > 0) { if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y); }
          else started = false;
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Stop pin markers
      WORLD_TOUR_CALENDAR.forEach((r, i) => {
        const g = TRACK_GEO[r.circuitId];
        if (!g) return;
        const p = project(g.lon, g.lat, _earthCurrentLon, _earthCurrentLat);
        if (p.z <= 0.05) return;
        const done = i < roundIndex;
        const current = i === roundIndex;
        if (current) {
          const pulse = 5 + Math.sin(driftPhase * 4.5) * 2.8;
          ctx.strokeStyle = 'rgba(250,204,21,0.85)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(p.x, p.y, pulse, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#facc15';
          ctx.beginPath();
          ctx.arc(p.x, p.y, 3.6, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = done ? '#4ade80' : '#f8fafc';
          ctx.beginPath();
          ctx.arc(p.x, p.y, done ? 2.6 : 1.9, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      // Crisp specular highlight
      const gloss = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.35, 1, cx, cy, R);
      gloss.addColorStop(0, 'rgba(255,255,255,0.22)');
      gloss.addColorStop(0.55, 'rgba(255,255,255,0)');
      gloss.addColorStop(1, 'rgba(0,0,0,0.42)');
      ctx.fillStyle = gloss;
      ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
      ctx.restore();

      // Subtle rim ring
      ctx.strokeStyle = 'rgba(125,211,252,0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();

      _earthRafId = requestAnimationFrame(frame);
    };
    _earthRafId = requestAnimationFrame(frame);
  }

  const STORAGE_LATEST_NEWS = 'apex_latest_news_v1';
  function saveLatestNews(item) {
    state.lastNewsItem = item;
    try { localStorage.setItem(STORAGE_LATEST_NEWS, JSON.stringify(item)); } catch {}
  }
  function getLatestNews() {
    if (state.lastNewsItem) return state.lastNewsItem;
    try {
      const raw = localStorage.getItem(STORAGE_LATEST_NEWS);
      if (raw) return JSON.parse(raw);
    } catch {}
    return null;
  }

  let __apexNewsAudioCtx = null;
  function playNewsStinger(mode) {
    try {
      const prefs = window.__APEX_UI_SFX__?.getPrefs?.() || { volume: 0.45, muted: false };
      if (prefs.muted || prefs.volume <= 0.001 || window.__APEX_ENGINE__?.audio?.muted) return;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!__apexNewsAudioCtx) __apexNewsAudioCtx = new Ctx();
      const ctx = __apexNewsAudioCtx;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const now = ctx.currentTime;
      const vol = Math.max(0.001, Math.min(1, prefs.volume) * 0.14);

      const tone = (freq, start, dur, type = 'triangle', peak = 1) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now + start);
        gain.gain.setValueAtTime(0.0001, now + start);
        gain.gain.exponentialRampToValueAtTime(vol * peak, now + start + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + start);
        osc.stop(now + start + dur + 0.02);
      };

      if (mode === 'paper') {
        // Camera shutter burst for newspaper flash
        const len = Math.floor(ctx.sampleRate * 0.075);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const hp = ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.setValueAtTime(2100, now);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(vol * 0.7, now);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
        src.connect(hp);
        hp.connect(ng);
        ng.connect(ctx.destination);
        src.start(now);
        // Warm headline press chord
        tone(392, 0.08, 0.24, 'triangle', 0.7);
        tone(493.88, 0.16, 0.28, 'triangle', 0.75);
        tone(587.33, 0.24, 0.45, 'triangle', 0.9);
      } else {
        // Apex TV breaking-news broadcast stinger
        tone(110, 0.0, 0.35, 'sawtooth', 0.42);
        tone(523.25, 0.04, 0.14, 'triangle', 0.8);
        tone(659.25, 0.14, 0.14, 'triangle', 0.85);
        tone(783.99, 0.24, 0.16, 'triangle', 0.9);
        tone(1046.5, 0.36, 0.46, 'triangle', 0.88);
      }
    } catch {}
  }

  function showCareerNewsFlash(item, onDone) {
    if (!item) { if (onDone) onDone(); return; }
    saveLatestNews(item); if (window.__APEX_ENGINE__?.ceremonyActive || window.__APEX_ENGINE__?.phase === 'finished') { if (onDone) onDone(); return; }
    let bd = document.getElementById('apex-news-backdrop');
    if (!bd) {
      bd = document.createElement('div');
      bd.id = 'apex-news-backdrop';
      document.body.appendChild(bd);
    }
    if (bd.__apexNewsKeyHandler) {
      window.removeEventListener('keydown', bd.__apexNewsKeyHandler);
      bd.__apexNewsKeyHandler = null;
    }
    const mode = item.mode === 'paper' ? 'paper' : 'tv';
    const dateStr = new Date().toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
    const flag = item.flagCode ? renderFlagSvg(item.flagCode, item.country || '', 24, 16) : '';
    const accent = item.accent || '#dc2626';
    const ticker = escapeHtml(item.ticker || `ÚLTIMA HORA • ${item.headline} • ${item.sub || ''} • `);

    let closed = false;
    const closeNews = () => {
      if (closed) return;
      closed = true;
      if (bd.__apexNewsKeyHandler) {
        window.removeEventListener('keydown', bd.__apexNewsKeyHandler);
        bd.__apexNewsKeyHandler = null;
      }
      bd.classList.remove('open');
      bd.innerHTML = '';
      if (typeof onDone === 'function') onDone();
    };

    playNewsStinger(mode);

    if (mode === 'paper') {
      bd.innerHTML = `
        <div class="apex-news-flash-screen"></div>
        <div class="apex-news-paper" role="dialog" aria-label="Diario Apex informa">
          <div class="apex-news-paper-stamp">EXTRA</div>
          <div style="border-bottom:4px double #1c1917;padding-bottom:7px;margin-bottom:9px;text-align:center">
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:9px;font-weight:800;letter-spacing:0.1em;color:#44403c;font-family:'Plus Jakarta Sans',sans-serif">
              <span>EDICIÓN ESPECIAL · GIRA MUNDIAL</span>
              <span>${escapeHtml(dateStr)}</span>
            </div>
            <div style="font-size:clamp(24px,4.8vw,34px);font-weight:900;letter-spacing:-0.015em;line-height:1.02;margin-top:4px;color:#0f172a;text-transform:uppercase">APEX INFORMA</div>
            <div style="height:2px;width:64%;margin:4px auto 0;background:linear-gradient(90deg,transparent,#b91c1c,transparent)"></div>
          </div>
          <div style="display:inline-flex;align-items:center;gap:6px;background:${escapeHtml(accent)};color:#fff;font-family:'Plus Jakarta Sans',sans-serif;font-size:10px;font-weight:800;letter-spacing:0.09em;padding:2px 9px;border-radius:3px;text-transform:uppercase;margin-bottom:7px">${escapeHtml(item.tag || 'PORTADA')}</div>
          <div style="font-size:clamp(20px,3.9vw,27px);font-weight:900;line-height:1.08;color:#0f172a;margin-bottom:9px">${escapeHtml(item.headline)}</div>
          <div style="display:flex;gap:12px;align-items:center;background:#0f172a;color:#f8fafc;border-radius:6px;padding:10px 12px;margin-bottom:10px;font-family:'Plus Jakarta Sans',sans-serif;border-left:4px solid #facc15">
            <div style="font-size:32px;line-height:1">${escapeHtml(item.icon || '🏆')}</div>
            <div style="min-width:0;flex:1">
              <div style="display:flex;align-items:center;gap:6px;font-weight:800;font-size:13px;color:#fde047">${flag}<span>${escapeHtml(item.country || 'Gira Mundial')}</span></div>
              <div style="font-size:12px;color:#e2e8f0;margin-top:2px">${escapeHtml(item.sub || '')}</div>
            </div>
          </div>
          <div style="font-size:13.5px;line-height:1.45;color:#1f2937;margin-bottom:12px">${escapeHtml(item.body || '')}</div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;border-top:1px solid rgba(28,25,23,0.22);padding-top:9px;font-family:'Plus Jakarta Sans',sans-serif">
            <span style="font-size:10px;font-weight:700;color:#57534e;letter-spacing:0.05em">ENTER / ESC para continuar</span>
            <button type="button" id="apex-news-close" style="background:#0f172a;color:#facc15;border:0;border-radius:7px;padding:8px 18px;font-size:12px;font-weight:800;cursor:pointer;letter-spacing:0.05em">CONTINUAR</button>
          </div>
        </div>
      `;
    } else {
      bd.innerHTML = `
        <div class="apex-news-flash-screen"></div>
        <div class="apex-news-tv" role="dialog" aria-label="Transmisión Apex TV">
          <div class="apex-news-tv-scanlines"></div>
          <div class="apex-news-tv-sheen"></div>
          <div style="position:relative;z-index:2;background:linear-gradient(90deg,${escapeHtml(accent)},#991b1b 65%,#7f1d1d);padding:9px 15px;display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:2px solid #facc15">
            <div style="display:flex;align-items:center;gap:9px">
              <span style="display:inline-flex;align-items:center;gap:5px;background:rgba(0,0,0,0.42);padding:3px 8px;border-radius:4px;font-size:10px;font-weight:900;letter-spacing:0.08em"><span class="apex-news-live-dot"></span>EN VIVO</span>
              <span style="font-family:'Chakra Petch','Plus Jakarta Sans',sans-serif;font-size:15px;font-weight:700;letter-spacing:0.08em">APEX <span style="color:#fde047">TV</span> · ÚLTIMA HORA</span>
            </div>
            <span style="font-size:10px;font-weight:700;opacity:0.9">${escapeHtml(dateStr)}</span>
          </div>
          <div style="position:relative;z-index:2;padding:17px 19px 15px">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:7px">
              ${flag}
              <span style="font-size:11px;font-weight:800;color:#38bdf8;text-transform:uppercase;letter-spacing:0.08em">${escapeHtml(item.tag || 'FLASH INFORMATIVO')}</span>
            </div>
            <div style="font-family:'Chakra Petch','Plus Jakarta Sans',sans-serif;font-size:clamp(21px,4.2vw,29px);font-weight:700;line-height:1.08;color:#fff;margin-bottom:8px">${escapeHtml(item.headline)}</div>
            <div style="font-size:13px;color:#fde047;font-weight:700;margin-bottom:6px">${escapeHtml(item.sub || '')}</div>
            <div style="font-size:12.5px;color:#cbd5e1;line-height:1.45;margin-bottom:14px">${escapeHtml(item.body || '')}</div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
              <span style="font-size:10px;font-weight:600;color:#94a3b8;letter-spacing:0.04em">ENTER / ESC para continuar</span>
              <button type="button" id="apex-news-close" style="background:linear-gradient(180deg,#fde047,#eab308);color:#0f172a;border:0;border-radius:8px;padding:8px 20px;font-size:12.5px;font-weight:900;cursor:pointer;letter-spacing:0.04em">CONTINUAR</button>
            </div>
          </div>
          <div style="position:relative;z-index:2;background:#0b1120;border-top:2px solid #facc15;padding:6px 0;overflow:hidden;white-space:nowrap;font-size:11px;font-weight:700;color:#fde047">
            <div class="apex-news-ticker-track">
              <span style="padding-right:36px">${ticker}</span>
              <span style="padding-right:36px">${ticker}</span>
            </div>
          </div>
        </div>
      `;
    }

    bd.classList.add('open');
    const closeBtn = bd.querySelector('#apex-news-close');
    closeBtn?.addEventListener('click', closeNews);
    try { closeBtn?.focus({ preventScroll: true }); } catch {}
    bd.onclick = (e) => { if (e.target === bd) closeNews(); };
    const keyHandler = (e) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        closeNews();
      }
    };
    bd.__apexNewsKeyHandler = keyHandler;
    window.addEventListener('keydown', keyHandler);
  }
  window.__APEX_SHOW_NEWS__ = showCareerNewsFlash;
  window.__APEX_GET_LATEST_NEWS__ = getLatestNews;
  window.__APEX_ENH_CAREER_ACTIVE__ = Boolean(state.activeCareerSession);

  function openTeamPickerModal() {
    state.openModal = 'careerTeams';
    const career = ensureCareer();
    const lvl = getCareerLevel(career.xp);
    const activeTeam = getCareerTeam(career.teamId);
    const windowOpen = isContractWindowOpen(career);
    const left = Math.max(0, Number(career.contractRacesLeft) || 0);
    const total = Math.max(1, Number(career.contractTotalRaces) || activeTeam.contractLength || 3);
    const done = Math.max(0, total - left);
    const pct = Math.round((done / total) * 100);
    const offers = windowOpen ? getAvailableContractOffers(career) : [];
    const offerIds = new Set(offers.map((o) => o.id));
    const bd = getModalBackdrop();
    bd.classList.add('open');

    const renderTeamCard = (t, status) => {
      const isActive = status === 'active';
      const isOffer = status === 'offer';
      const isRenew = status === 'renew';
      const isSoon = Boolean(t.comingSoon);
      const borderCol = isActive ? '#fde047' : isOffer ? '#38bdf8' : isRenew ? '#4ade80' : 'rgba(148,163,184,0.22)';
      const bg = isActive ? 'rgba(234,179,8,0.12)' : isOffer ? 'rgba(14,165,233,0.13)' : isRenew ? 'rgba(22,163,74,0.12)' : 'rgba(15,23,42,0.72)';
      const term = t.contractLength || 3;
      const badge = isActive
        ? `<span style="font-size:9px;font-weight:900;color:#0f172a;background:#fde047;padding:2px 6px;border-radius:999px">CONTRATO · ${left}c</span>`
        : isOffer
          ? `<span style="font-size:9px;font-weight:900;color:#0f172a;background:#38bdf8;padding:2px 6px;border-radius:999px">OFERTA · ${term} CARRERAS</span>`
          : isRenew
            ? `<span style="font-size:9px;font-weight:900;color:#0f172a;background:#4ade80;padding:2px 6px;border-radius:999px">RENOVAR · ${term}c</span>`
            : isSoon
              ? '<span style="font-size:9px;font-weight:800;color:#f59e0b">PRÓX. F1</span>'
              : `<span style="font-size:9px;font-weight:700;color:#94a3b8">${!windowOpen ? 'BLOQ. POR CONTRATO' : `Nv ${t.reqLevel} · ${t.reqPoints} pts`}</span>`;
      const action = isOffer
        ? `<button type="button" class="apex-btn apex-btn-amber" data-tp-sign="${escapeHtml(t.id)}" style="padding:6px 12px;font-size:11px">Firmar (${term}c)</button>`
        : isRenew
          ? `<button type="button" class="apex-tool-btn" data-tp-sign="${escapeHtml(t.id)}" style="padding:6px 11px;font-size:11px;color:#4ade80;border-color:rgba(74,222,128,0.5)">Renovar (${term}c)</button>`
          : '';
      return `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 11px;border-radius:10px;background:${bg};border:1px solid ${borderCol};opacity:${isSoon ? 0.72 : (!windowOpen && !isActive ? 0.72 : 1)}">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1">
            <div style="width:14px;height:42px;border-radius:5px;flex-shrink:0;background:linear-gradient(180deg,${escapeHtml(t.colors.primary)} 0%,${escapeHtml(t.colors.secondary)} 75%,${escapeHtml(t.colors.accent)} 100%);border:1px solid rgba(255,255,255,0.28)"></div>
            <div style="min-width:0;flex:1">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <span style="font-size:13px;font-weight:800;color:#f8fafc">${escapeHtml(t.name)}</span>
                ${badge}
              </div>
              <div style="font-size:10.5px;color:#cbd5e1;margin-top:1px">${escapeHtml(t.category)} · #${escapeHtml(t.colors.number)} · Auto ${t.rating}/100</div>
              <div style="font-size:10px;color:#94a3b8;margin-top:1px;line-height:1.25">${escapeHtml(t.pitch)}</div>
            </div>
          </div>
          <div style="flex-shrink:0">${action}</div>
        </div>
      `;
    };

    const otherTeams = CAREER_TEAMS.filter((t) => t.id !== activeTeam.id && !offerIds.has(t.id));

    bd.innerHTML = `
      <div class="apex-modal apex-font-sans" style="max-width:650px;padding:14px 16px;max-height:92dvh;overflow-y:auto">
        <div class="apex-modal-hdr" style="padding-bottom:8px;margin-bottom:10px">
          <div style="min-width:0">
            <div class="apex-font-display" style="font-size:20px;font-weight:700;color:#f8fafc">${windowOpen ? '✍️ Ventana de Fichajes Abierta' : 'Contrato Vigente'}</div>
            <div style="font-size:11px;color:#94a3b8;margin-top:2px">${windowOpen ? 'Tu contrato terminó. Elige tu próximo equipo por varias carreras.' : `Tienes contrato con ${escapeHtml(activeTeam.name)} por ${left} carrera(s) más hasta la próxima firma.`}</div>
          </div>
          <div style="display:flex;gap:6px;flex-shrink:0">
            <button type="button" class="apex-tool-btn" id="apex-tp-back" style="font-size:11px;padding:5px 10px">← Gira</button>
            <button type="button" class="apex-tool-btn" id="apex-m-close" style="font-size:11px;padding:5px 10px">Cerrar</button>
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:12px">
          <div style="padding:10px 12px;border-radius:10px;background:rgba(15,23,42,0.85);border:1px solid ${windowOpen ? 'rgba(56,189,248,0.45)' : 'rgba(250,204,21,0.4)'}">
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;font-weight:800;margin-bottom:6px">
              <span style="color:${windowOpen ? '#38bdf8' : '#fde047'}">${windowOpen ? 'CONTRATO COMPLETADO' : `CONTRATO ACTUAL · ${done} de ${total} carreras completadas`}</span>
              <span style="color:#e2e8f0">Nv ${lvl} · ${career.points} pts</span>
            </div>
            <div style="height:7px;border-radius:999px;background:rgba(30,41,59,0.95);overflow:hidden">
              <div style="width:${windowOpen ? 100 : Math.max(8, pct)}%;height:100%;background:${windowOpen ? 'linear-gradient(90deg,#38bdf8,#4ade80)' : 'linear-gradient(90deg,#eab308,#fde047)'};border-radius:999px"></div>
            </div>
          </div>
          ${windowOpen ? `
            <div style="display:flex;flex-direction:column;gap:6px">
              <div style="font-size:10.5px;font-weight:800;color:#38bdf8;text-transform:uppercase;letter-spacing:0.06em">✍️ Elige tu próxima firma (${offers.length} ofertas)</div>
              ${offers.map((t) => renderTeamCard(t, 'offer')).join('')}
              ${renderTeamCard(activeTeam, 'renew')}
            </div>
          ` : `
            <div style="display:flex;flex-direction:column;gap:6px">
              <div style="font-size:10.5px;font-weight:800;color:#fde047;text-transform:uppercase;letter-spacing:0.06em">Tu escudería actual</div>
              ${renderTeamCard(activeTeam, 'active')}
            </div>
          `}
          ${otherTeams.length ? `
            <div style="display:flex;flex-direction:column;gap:6px">
              <div style="font-size:10.5px;font-weight:800;color:#94a3b8;text-transform:uppercase;letter-spacing:0.06em">Escuderías del campeonato y Fórmula 1</div>
              ${otherTeams.map((t) => renderTeamCard(t, 'locked')).join('')}
            </div>
          ` : ''}
        </div>
      </div>
    `;

    bd.querySelector('#apex-m-close').onclick = closeModal;
    bd.querySelector('#apex-tp-back').onclick = openCareerModal;
    bd.querySelectorAll('[data-tp-sign]').forEach((btn) => {
      btn.onclick = () => signCareerContract(btn.getAttribute('data-tp-sign'), 'picker');
    });
  }

  window.__APEX_CAREER_TEAM_API__ = {
    getTeams: () => CAREER_TEAMS.map((t) => ({ ...t })),
    getSignedTeamIds: () => { const c = ensureCareer(); return Array.from(new Set(c.signedTeams || [c.teamId])); },
    getActiveTeam: () => { const c = ensureCareer(); return { ...getCareerTeam(c.teamId) }; },
    getContractStatus: () => {
      const c = ensureCareer();
      return {
        racesLeft: Math.max(0, Number(c.contractRacesLeft) || 0),
        totalRaces: Math.max(1, Number(c.contractTotalRaces) || 3),
        windowOpen: isContractWindowOpen(c),
        team: { ...getCareerTeam(c.teamId) },
      };
    },
    getAvailableOffers: () => getAvailableContractOffers(ensureCareer()),
    advanceContractRace: () => {
      const c = ensureCareer();
      c.racesCompleted = (Number(c.racesCompleted) || 0) + 1;
      const before = Math.max(0, Number(c.contractRacesLeft) || 0);
      c.contractRacesLeft = Math.max(0, before - 1);
      saveCareer();
      try {
        window.dispatchEvent(new CustomEvent('apex:team-changed', { detail: { team: getCareerTeam(c.teamId), racesLeft: c.contractRacesLeft } }));
      } catch {}
      return { before, racesLeft: c.contractRacesLeft, windowJustOpened: before > 0 && c.contractRacesLeft === 0, windowOpen: isContractWindowOpen(c) };
    },
    switchTeam: (teamId) => switchCareerTeam(teamId, 'none'),
    signTeam: (teamId) => signCareerContract(teamId, 'none'),
    openTeamPicker: openTeamPickerModal,
    resetCareerSilent,
  };

  function openCareerModal() {
    state.openModal = 'career';
    const career = ensureCareer();
    const lvl = getCareerLevel(career.xp);
    const xpInLevel = career.xp % 150;
    const xpPct = Math.round((xpInLevel / 150) * 100);
    const team = getCareerTeam(career.teamId);
    const roundIdx = Math.max(0, Math.min(WORLD_TOUR_CALENDAR.length - 1, career.roundIndex));
    const round = WORLD_TOUR_CALENDAR[roundIdx];
    const offers = getAvailableContractOffers(career);
    const nextTeam = CAREER_TEAMS.find((t) => !t.comingSoon && t.tier > team.tier) || null;
    const svgPath = CAREER_TRACK_SVGS[round.circuitId] || CAREER_TRACK_SVGS.valencia;
    const isPractice = career.stage !== 'race';
    const _stTop = (typeof window.__APEX_GET_STORY_STATE__ === 'function') ? window.__APEX_GET_STORY_STATE__() : { unlockedCount: roundIdx + 1 };
    const stageLabel = `MODO HISTORIA · Capítulo ${Math.min(WORLD_TOUR_CALENDAR.length, _stTop.unlockedCount || 1)} de ${WORLD_TOUR_CALENDAR.length} · ` + (isPractice ? 'Entrenamiento libre' : 'Carrera oficial');
    const ctaText = career.champion
      ? 'Volver a correr la final en Spa'
      : isPractice
        ? 'Iniciar entrenamiento'
        : 'Ir a clasificación y carrera';

    const bd = getModalBackdrop();
    bd.classList.add('open');

    const offersHtml = offers.length
      ? offers.map((t) => `
          <div class="apex-career-offer">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1">
              <div class="apex-career-swatch" style="background:${escapeHtml(t.colors.primary)}"></div>
              <div style="min-width:0">
                <div style="font-size:13.5px;font-weight:700;color:#f8fafc">${escapeHtml(t.name)}</div>
                <div style="font-size:11.5px;color:#cbd5e1">${escapeHtml(t.category)} · Dorsal #${escapeHtml(t.colors.number)} · Auto ${t.rating}/100</div>
                <div style="font-size:11px;color:#94a3b8;margin-top:2px">${escapeHtml(t.pitch)}</div>
              </div>
            </div>
            <div style="display:flex;gap:6px;flex-shrink:0">
              <button type="button" class="apex-tool-btn" data-decline-team="${escapeHtml(t.id)}">Rechazar</button>
              <button type="button" class="apex-btn apex-btn-amber" data-sign-team="${escapeHtml(t.id)}" style="padding:8px 12px;font-size:12px">Firmar (${t.contractLength || 3}c)</button>
            </div>
          </div>
        `).join('')
      : (!isContractWindowOpen(career)
          ? `<div style="font-size:11.5px;color:#cbd5e1">Contrato vigente con <strong style="color:#fde047">${escapeHtml(team.name)}</strong>: quedan <strong style="color:#fff">${career.contractRacesLeft} carrera(s)</strong> para la próxima ventana de fichajes.</div>`
          : (nextTeam
              ? `<div style="font-size:11.5px;color:#94a3b8">Próxima categoría: <strong style="color:#e2e8f0">${escapeHtml(nextTeam.name)}</strong> (${escapeHtml(nextTeam.category)}) · Requiere Nivel ${nextTeam.reqLevel} y ${nextTeam.reqPoints} pts.</div>`
              : `<div style="font-size:11.5px;color:#facc15">Ya corres en la categoría más alta disponible. La temporada de Fórmula 1 llegará en una futura actualización.</div>`));

    const diffBadgeColor = (lv) => lv <= 1 ? '#22c55e' : lv === 2 ? '#84cc16' : lv === 3 ? '#facc15' : lv === 4 ? '#fb923c' : lv === 5 ? '#f87171' : '#e879f9';
    const seasonGroups = [
      { id: 1, title: 'Temporada 1 · Iniciación (Fácil → Media)', color: '#4ade80' },
      { id: 2, title: 'Temporada 2 · Tour Internacional (Media-Alta → Difícil)', color: '#facc15' },
      { id: 3, title: 'Temporada 3 · Élite Mundial (Muy Difícil → Leyenda)', color: '#fb7185' },
    ];
    const calendarHtml = seasonGroups.map((sg) => {
      const stops = WORLD_TOUR_CALENDAR.filter((r) => r.season === sg.id).map((r) => {
        const i = r.round - 1;
        const _st = (typeof window.__APEX_GET_STORY_STATE__ === 'function') ? window.__APEX_GET_STORY_STATE__() : { unlockedCount: career.roundIndex + 1, results: {} };
        const _rr = _st.results?.[r.circuitId] || null;
        const done = (_rr && _rr.bestPos <= 3) || i < (_st.unlockedCount - 1) || (career.champion && i === WORLD_TOUR_CALENDAR.length - 1);
        const locked = i >= Math.max(_st.unlockedCount || 1, career.roundIndex + 1);
        const current = !locked && !career.champion && i === Math.min(WORLD_TOUR_CALENDAR.length - 1, Math.max(0, (_st.unlockedCount || 1) - 1));
        const cls = done ? 'apex-career-stop done' : current ? 'apex-career-stop current' : 'apex-career-stop';
        const flag = renderFlagSvg(r.flagCode, r.country, 15, 10);
        const dc = diffBadgeColor(r.diffLevel);
        return `
          <div class="${cls}" style="${locked ? 'opacity:0.6;filter:grayscale(0.55)' : ''}">
            <div class="stop-num" style="display:flex;align-items:center;justify-content:space-between;gap:4px">
              <span style="display:inline-flex;align-items:center;gap:4px;min-width:0">${flag}<span>${locked ? '🔒 ' : done ? '✓ ' : ''}Cap. ${r.round}${_rr ? ' · ' + _rr.bestPos + '°' : ''}</span></span>
              <span style="font-size:9px;font-weight:800;padding:1px 5px;border-radius:4px;background:${dc}22;color:${dc};border:1px solid ${dc}55">N${r.diffLevel}</span>
            </div>
            <div style="font-weight:${current ? 700 : 600};margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:${current ? '#fff' : done ? '#cbd5e1' : '#94a3b8'}">${escapeHtml(r.eventName)}</div>
            <div style="font-size:9.5px;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(r.country)} · ${escapeHtml(r.diffLabel)}</div>
          </div>
        `;
      }).join('');
      return `
        <div style="display:flex;flex-direction:column;gap:4px">
          <div style="font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.05em;color:${sg.color}">${escapeHtml(sg.title)}</div>
          <div class="apex-career-route">${stops}</div>
        </div>
      `;
    }).join('');

    const recentHtml = (career.results || []).length
      ? `<div style="display:flex;flex-direction:column;gap:5px">${career.results.slice(-3).reverse().map((res) => `
          <div style="display:flex;justify-content:space-between;gap:10px;font-size:11.5px;color:#cbd5e1;padding:6px 10px;background:#0d121b;border-radius:8px;border:1px solid rgba(255,255,255,0.06)">
            <span>${escapeHtml(res.country)} · ${escapeHtml(res.eventName)}</span>
            <span class="apex-font-mono" style="color:${res.position === 1 ? '#facc15' : '#94a3b8'}">P${res.position}/${res.totalRacers} · +${res.points} pts</span>
          </div>
        `).join('')}</div>`
      : '';

    const resetHtml = state.careerResetConfirm
      ? `
        <div style="display:flex;align-items:center;gap:6px">
          <span style="font-size:11px;color:#fca5a5">¿Reiniciar desde Nivel 0?</span>
          <button type="button" class="apex-tool-btn" id="apex-c-reset-yes" style="color:#fca5a5;border-color:rgba(248,113,113,0.45)">Sí, reiniciar</button>
          <button type="button" class="apex-tool-btn" id="apex-c-reset-no">Cancelar</button>
        </div>
      `
      : `<button type="button" class="apex-tool-btn" id="apex-c-reset" style="font-size:11px">Reiniciar gira</button>`;

    const latestNews = getLatestNews() || {
      mode: 'tv',
      tag: 'ARRANCA LA TEMPORADA',
      icon: '🌍',
      accent: '#dc2626',
      flagCode: round.flagCode,
      country: round.country,
      headline: `${getSafePilotName()} debuta en la Gira Mundial`,
      sub: `${team.name} · Parada ${round.round}: ${round.eventName}`,
      body: `Comienza el camino hacia la Fórmula 1. La escudería ${team.name} confirma a ${getSafePilotName()} para competir en los 12 circuitos internacionales.`,
      ticker: `ÚLTIMA HORA • Comienza la Gira Mundial en ${round.country} • Piloto: ${getSafePilotName()} • Escudería: ${team.name} • `,
    };
    const diffCol = round.diffLevel <= 1 ? '#22c55e' : round.diffLevel === 2 ? '#84cc16' : round.diffLevel === 3 ? '#facc15' : round.diffLevel === 4 ? '#fb923c' : round.diffLevel === 5 ? '#f87171' : '#e879f9';

    bd.innerHTML = `
      <div class="apex-modal apex-font-sans" style="max-width:730px;padding:11px 14px;max-height:94dvh">
        <div class="apex-modal-hdr" style="padding-bottom:7px;margin-bottom:9px">
          <div style="min-width:0">
            <div class="apex-font-display" style="font-size:19px;font-weight:700;color:#f8fafc;line-height:1.05">Gira Mundial · Modo Historia</div>
            <div class="apex-career-meta" style="margin-top:2px;font-size:10.5px">
              <span>${escapeHtml(team.name)}</span>
              <span>·</span>
              <span style="color:#38bdf8;font-weight:700">Nv ${lvl} (${xpInLevel}/150 XP)</span>
              <span>·</span>
              <span>${career.points} pts · ${career.wins}V · ${career.podiums}P</span>
            </div>
          </div>
          <div style="display:flex;gap:6px;flex-shrink:0">
            <button type="button" class="apex-tool-btn" id="apex-c-teams" style="font-size:10.5px;padding:5px 9px;color:${isContractWindowOpen(career) ? '#4ade80' : '#fde047'};border-color:${isContractWindowOpen(career) ? 'rgba(74,222,128,0.55)' : 'rgba(250,204,21,0.45)'}">${isContractWindowOpen(career) ? '✍️ Firmar equipo' : `Contrato: ${career.contractRacesLeft}c`}</button>
            ${latestNews ? '<button type="button" class="apex-tool-btn" id="apex-c-news" style="font-size:10.5px;padding:5px 9px;color:#fde047;border-color:rgba(250,204,21,0.4)">📰 Noticia</button>' : ''}
            <button type="button" class="apex-tool-btn" id="apex-m-close" style="font-size:10.5px;padding:5px 9px">Cerrar</button>
          </div>
        </div>

        <div class="apex-career-shell" style="gap:8px">
          ${offersHtml}

          <div class="apex-wt-hero">
            <div style="display:flex;flex-direction:column;align-items:center;gap:4px">
              <div class="apex-wt-globe-wrap">
                <canvas id="apex-earth-canvas" class="apex-wt-globe-canvas" width="158" height="158"></canvas>
              </div>
              <div style="font-size:10px;font-weight:700;color:#7dd3fc;text-align:center">🌍 Parada ${round.round}/${WORLD_TOUR_CALENDAR.length} · ${escapeHtml(round.country)}</div>
            </div>

            <div style="min-width:0;display:flex;flex-direction:column;gap:5px">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <span style="font-size:10px;color:#38bdf8;font-weight:800;text-transform:uppercase">${escapeHtml(round.seasonName)}</span>
                <span style="font-size:9.5px;font-weight:800;padding:1px 6px;border-radius:4px;background:${diffCol}22;color:${diffCol};border:1px solid ${diffCol}55">N${round.diffLevel} · ${escapeHtml(round.diffLabel)}</span>
              </div>
              <div class="apex-font-display" style="font-size:clamp(17px,2.2vw,21px);font-weight:800;color:#f8fafc;display:flex;align-items:center;gap:7px;line-height:1.05">
                ${renderFlagSvg(round.flagCode, round.country, 22, 15)}
                <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(round.eventName)}</span>
              </div>
              <div class="apex-career-meta" style="font-size:10.5px">
                <strong>${escapeHtml(stageLabel)}</strong>
                <span>·</span>
                <span>${getLightingLabel(round.lighting)}</span>
                <span>·</span>
                <span>${isPractice ? `2 vueltas · Meta ${fmtTime(round.targetLapMs)}` : `${round.laps} vueltas · ${round.aiCount} rivales · Top ${round.targetPos}`}</span>
              </div>
              <div class="apex-career-steps" style="margin-top:2px">
                <div class="apex-career-step ${career.practiceDone ? 'done' : 'active'}" style="padding:4px 7px;font-size:10px"><span>1. Práctica</span><span>${career.practiceDone ? '✓' : 'Ahora'}</span></div>
                <div class="apex-career-step ${!isPractice ? 'active' : ''}" style="padding:4px 7px;font-size:10px"><span>2. Clasif.</span><span>${!isPractice ? 'Ahora' : 'Luego'}</span></div>
                <div class="apex-career-step ${!isPractice ? 'active' : ''}" style="padding:4px 7px;font-size:10px"><span>3. Carrera</span><span>${!isPractice ? 'Ahora' : 'Luego'}</span></div>
              </div>
              <div style="margin-top:4px;display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <button type="button" class="apex-btn apex-btn-story" id="apex-c-play" style="padding:8px 16px;font-size:12.5px">${escapeHtml(ctaText)}</button>
                <div class="apex-career-bar" style="flex:1;min-width:60px;height:6px"><div style="width:${Math.max(4, xpPct)}%"></div></div>
              </div>
            </div>
          </div>

          <div style="display:flex;flex-direction:column;gap:5px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
              <div style="font-size:10px;color:#94a3b8;font-weight:700;text-transform:uppercase">Calendario por dificultad (fácil → difícil)</div>
              <span style="font-size:9.5px;color:#64748b">${WORLD_TOUR_CALENDAR.length} pistas · N1 a N6</span>
            </div>
            <div style="display:flex;flex-direction:column;gap:6px">${calendarHtml}</div>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:4px;border-top:1px solid rgba(255,255,255,0.07)">
            ${resetHtml}
            <span style="font-size:10px;color:#64748b">Próximamente: Temporada Fórmula 1</span>
          </div>
        </div>
      </div>
    `;

    startEarthGlobe(bd.querySelector('#apex-earth-canvas'), roundIdx);
    const newsBtn = bd.querySelector('#apex-c-news');
    if (newsBtn && latestNews) {
      newsBtn.onclick = () => showCareerNewsFlash(latestNews);
    }

    const teamsBtn = bd.querySelector('#apex-c-teams');
    if (teamsBtn) teamsBtn.onclick = openTeamPickerModal;
    bd.querySelector('#apex-m-close').onclick = closeModal;
    bd.querySelector('#apex-c-play').onclick = startAssignedCareerSession;
    bd.querySelectorAll('[data-sign-team]').forEach((btn) => {
      btn.onclick = () => signCareerContract(btn.getAttribute('data-sign-team'));
    });
    bd.querySelectorAll('[data-decline-team]').forEach((btn) => {
      btn.onclick = () => declineCareerOffer(btn.getAttribute('data-decline-team'));
    });
    const resetBtn = bd.querySelector('#apex-c-reset');
    if (resetBtn) resetBtn.onclick = () => { state.careerResetConfirm = true; openCareerModal(); };
    const resetYes = bd.querySelector('#apex-c-reset-yes');
    if (resetYes) resetYes.onclick = resetCareer;
    const resetNo = bd.querySelector('#apex-c-reset-no');
    if (resetNo) resetNo.onclick = () => { state.careerResetConfirm = false; openCareerModal(); };
  }

  // Intercept built-in React "Historia" tab so free track selection cannot bypass World Tour Career
  function installStoryTabInterceptor() {
    document.addEventListener('click', (ev) => {
      const btn = ev.target?.closest?.('button');
      if (!btn) return;
      if (btn.closest('#apex-modal-backdrop') || btn.closest('#pantalla-usuario') || btn.closest('#apex-topbar')) return;
      const label = (btn.textContent || '').trim();
      if (/^Historia$/i.test(label)) {
        ev.preventDefault();
        ev.stopPropagation();
        openCareerModal();
      }
    }, true);

    const replaceLegacyStoryPanel = () => {
      const nodes = document.querySelectorAll('div');
      for (const el of nodes) {
        if (el.closest('#apex-modal-backdrop') || el.closest('#pantalla-usuario')) continue;
        if (el.children.length === 0 && el.textContent?.trim() === 'Modo Historia · Camino a la Fórmula 1') {
          const panel = el.closest('.space-y-3') || el.parentElement?.parentElement?.parentElement;
          if (panel && !panel.dataset.apexWorldTourReplaced) {
            panel.dataset.apexWorldTourReplaced = '1';
            panel.style.display = 'none';
            if (panel.parentElement && !panel.parentElement.querySelector('#apex-legacy-story-proxy')) {
              const proxy = document.createElement('div');
              proxy.id = 'apex-legacy-story-proxy';
              proxy.style.cssText = 'padding:18px;border-radius:12px;background:#111722;border:1px solid rgba(56,189,248,0.35);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap';
              proxy.innerHTML = `
                <div>
                  <div style="font-weight:700;color:#f8fafc;font-size:15px">Gira Mundial · Camino a la Fórmula 1</div>
                  <div style="font-size:12px;color:#94a3b8;margin-top:3px">En el Modo Historia tu escudería asigna cada entrenamiento, clasificación y carrera.</div>
                </div>
                <button type="button" id="apex-legacy-story-launch" class="apex-btn apex-btn-story" style="padding:9px 16px;font-size:12.5px">Abrir Gira Mundial</button>
              `;
              proxy.querySelector('#apex-legacy-story-launch')?.addEventListener('click', openCareerModal);
              panel.parentElement.insertBefore(proxy, panel);
            }
          }
        }
      }
    };

    let _storyTimer = null;
    const scheduleStoryReplace = () => {
      if (_storyTimer) return;
      _storyTimer = setTimeout(() => {
        _storyTimer = null;
        const eng = getEngine();
        if (eng && (eng.phase === 'racing' || eng.phase === 'countdown')) return;
        replaceLegacyStoryPanel();
      }, 220);
    };
    try {
      const obs = new MutationObserver(scheduleStoryReplace);
      obs.observe(document.body, { childList: true, subtree: true });
      scheduleStoryReplace();
    } catch {}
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

  // Global Leaderboard / Ranking Modal (merges server JSON + verified Firestore /leaderboard)
  let _rankingReqSeq = 0;
  async function openRankingModal(initialCircuitId) {
    state.openModal = 'ranking';
    const bd = getModalBackdrop();
    bd.classList.add('open');
    const tracks = getAllTracks();
    let activeCircuit = initialCircuitId || getEngine()?.settings?.circuitId || 'global';
    if (activeCircuit !== 'global' && !tracks.some((t) => t.id === activeCircuit)) {
      activeCircuit = 'global';
    }

    const trackLabel = (id) => {
      if (id === 'global') return 'Global';
      const found = tracks.find((t) => t.id === id);
      return found ? (found.shortName || found.name) : id;
    };

    const modeLabel = (m) => {
      if (m === 'timeTrial') return 'Contrarreloj';
      if (m === 'story') return 'Historia';
      if (m === 'online') return 'Online';
      return 'Carrera';
    };

    const renderShell = (rows, loading, errMsg) => {
      if (state.openModal !== 'ranking') return;
      const myName = String(state.pilotName || '').trim().toLowerCase();
      const myUid = String(state.googleUser?.uid || '');

      const tabsHtml = [
        { id: 'global', label: 'Global' },
        ...tracks.map((t) => ({ id: t.id, label: t.shortName || t.name || t.id })),
      ].map((tab) => `
        <button type="button" class="apex-rank-tab${activeCircuit === tab.id ? ' active' : ''}" data-rank-circuit="${escapeHtml(tab.id)}">${escapeHtml(tab.label)}</button>
      `).join('');

      let bodyHtml = '';
      if (loading) {
        bodyHtml = `<div style="text-align:center;padding:24px 12px;color:#cbd5e1;font-size:13px">Cargando clasificación…</div>`;
      } else if (errMsg) {
        bodyHtml = `<div style="text-align:center;padding:24px 12px;color:#fca5a5;font-size:13px">${escapeHtml(errMsg)}</div>`;
      } else if (!rows.length) {
        bodyHtml = `<div style="text-align:center;padding:24px 12px;color:#94a3b8;font-size:13px">Aún no hay vueltas registradas${activeCircuit === 'global' ? '' : ` en ${escapeHtml(trackLabel(activeCircuit))}`}. ¡Marca el primer récord!</div>`;
      } else {
        bodyHtml = rows.map((row, idx) => {
          const pos = idx + 1;
          const posClass = pos === 1 ? 'p1' : pos === 2 ? 'p2' : pos === 3 ? 'p3' : '';
          const isMe = (myUid && row.uid && row.uid === myUid) || (myName && String(row.displayName || '').trim().toLowerCase() === myName);
          const posColor = pos === 1 ? '#facc15' : pos === 2 ? '#e2e8f0' : pos === 3 ? '#fb923c' : '#94a3b8';
          const medal = pos === 1 ? '🥇' : pos === 2 ? '🥈' : pos === 3 ? '🥉' : `#${pos}`;
          const metaText = activeCircuit === 'global'
            ? `${row.wins ? `${row.wins} vic. · ` : ''}${row.races ? `${row.races} carr.` : modeLabel(row.mode)}`
            : `${trackLabel(row.circuitId)} · #${row.kartNumber || '07'} · ${modeLabel(row.mode)}`;
          const primaryVal = activeCircuit === 'global'
            ? (row.bestLapMs >= 10000 ? fmtTime(row.bestLapMs) : `${row.wins || 0} vic.`)
            : fmtTime(row.bestLapMs);
          return `
            <div class="apex-rank-row ${posClass}${isMe ? ' is-me' : ''}">
              <div style="display:flex;align-items:center;gap:10px;min-width:0">
                <div class="apex-font-mono" style="width:32px;text-align:center;font-size:14px;font-weight:800;color:${posColor};flex-shrink:0">${medal}</div>
                <div style="min-width:0">
                  <div style="display:flex;align-items:center;gap:6px;min-width:0">
                    <span style="font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(row.displayName || 'Piloto')}</span>
                    ${isMe ? `<span style="font-size:9px;font-weight:900;background:#facc15;color:#0f172a;padding:1px 6px;border-radius:999px;flex-shrink:0">TÚ</span>` : ''}
                  </div>
                  <div style="font-size:10.5px;color:#94a3b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(metaText)}</div>
                </div>
              </div>
              <span class="apex-font-mono" style="color:${pos === 1 ? '#fde047' : '#f8fafc'};font-weight:800;font-size:13.5px;flex-shrink:0">${escapeHtml(primaryVal)}</span>
            </div>
          `;
        }).join('');
      }

      bd.innerHTML = `
        <div class="apex-modal apex-font-sans" style="max-width:560px">
          <div class="apex-modal-hdr">
            <div>
              <div class="apex-font-display" style="font-size:21px;font-weight:700;color:#c4b5fd">RANKING GLOBAL</div>
              <div style="font-size:11px;color:#94a3b8">Mejores tiempos registrados · ${escapeHtml(trackLabel(activeCircuit))}</div>
            </div>
            <div style="display:flex;gap:6px">
              <button type="button" class="apex-tool-btn" id="apex-rk-refresh">Actualizar</button>
              <button type="button" class="apex-tool-btn" id="apex-m-close">Cerrar</button>
            </div>
          </div>
          <div class="apex-rank-tabs">${tabsHtml}</div>
          <div style="max-height:54vh;overflow-y:auto;padding-right:2px">${bodyHtml}</div>
        </div>
      `;
      bd.querySelector('#apex-m-close').onclick = closeModal;
      bd.querySelector('#apex-rk-refresh').onclick = () => loadRanking(activeCircuit);
      bd.querySelectorAll('[data-rank-circuit]').forEach((btn) => {
        btn.onclick = () => {
          const cid = btn.getAttribute('data-rank-circuit') || 'global';
          if (cid !== activeCircuit) {
            activeCircuit = cid;
            loadRanking(cid);
          }
        };
      });
    };

    const loadRanking = async (cid) => {
      const seq = ++_rankingReqSeq;
      renderShell([], true, '');
      const merged = [];
      let hadAnySource = false;

      // 1. Server records / leaderboard
      try {
        const qs = cid === 'global'
          ? `/api/records?pilotName=${encodeURIComponent(state.pilotName || '')}`
          : `/api/records?circuitId=${encodeURIComponent(cid)}&pilotName=${encodeURIComponent(state.pilotName || '')}`;
        const res = await apiFetch(qs, { cache: 'no-store' });
        if (res.ok) {
          hadAnySource = true;
          const data = await res.json();
          const list = cid === 'global' ? (data.global || []) : (data.leaderboard || []);
          for (const item of list) {
            const name = String(item?.displayName || item?.name || 'Piloto').trim().slice(0, 28);
            const bestLapMs = Math.round(Number(item?.bestLapMs || 0));
            if (cid === 'global') {
              merged.push({
                id: String(item?.id || name),
                uid: String(item?.uid || ''),
                displayName: name,
                circuitId: 'global',
                bestLapMs,
                wins: Number(item?.wins || 0),
                races: Number(item?.races || 0),
                kartNumber: String(item?.kartNumber || '07').slice(0, 2),
                mode: String(item?.mode || 'race'),
              });
            } else if (Number.isFinite(bestLapMs) && bestLapMs >= 10000 && bestLapMs <= 600000) {
              merged.push({
                id: String(item?.id || `srv_${cid}_${name}`),
                uid: String(item?.uid || ''),
                displayName: name,
                circuitId: String(item?.circuitId || cid),
                bestLapMs,
                kartNumber: String(item?.kartNumber || '07').slice(0, 2),
                mode: String(item?.mode || 'race'),
              });
            }
          }
        }
      } catch {}

      // 2. Verified cloud Firestore leaderboard (per circuit)
      const fb = window.__APEX_FIREBASE__;
      if (cid !== 'global' && fb && fb.fetchLeaderboard && fb.getUser && fb.getUser()?.emailVerified) {
        try {
          const cloudRows = await fb.fetchLeaderboard(cid, 25);
          hadAnySource = true;
          for (const item of cloudRows || []) {
            const bestLapMs = Math.round(Number(item?.bestLapMs || 0));
            if (!Number.isFinite(bestLapMs) || bestLapMs < 10000 || bestLapMs > 600000) continue;
            merged.push({
              id: String(item?.id || `fb_${cid}_${merged.length}`),
              uid: String(item?.uid || ''),
              displayName: String(item?.displayName || 'Piloto').trim().slice(0, 28),
              circuitId: String(item?.circuitId || cid),
              bestLapMs,
              kartNumber: String(item?.kartNumber || '07').slice(0, 2),
              mode: String(item?.mode || 'race'),
            });
          }
        } catch (err) {
          console.warn('No se pudo leer ranking de Firestore:', err?.message || err);
        }
      }

      if (seq !== _rankingReqSeq || state.openModal !== 'ranking') return;
      if (!hadAnySource) {
        renderShell([], false, 'No se pudo cargar la tabla clasificatoria.');
        return;
      }

      const byPilot = new Map();
      for (const row of merged) {
        const key = String(row.displayName || 'Piloto').trim().toLowerCase();
        const prev = byPilot.get(key);
        if (!prev) {
          byPilot.set(key, row);
        } else if (cid === 'global') {
          const prevBest = prev.bestLapMs >= 10000 ? prev.bestLapMs : Infinity;
          const rowBest = row.bestLapMs >= 10000 ? row.bestLapMs : Infinity;
          if (row.wins > prev.wins || (row.wins === prev.wins && rowBest < prevBest)) {
            byPilot.set(key, row);
          }
        } else if (row.bestLapMs < prev.bestLapMs) {
          byPilot.set(key, row);
        }
      }

      const sorted = Array.from(byPilot.values()).sort((a, b) => {
        if (cid === 'global') {
          if ((b.wins || 0) !== (a.wins || 0)) return (b.wins || 0) - (a.wins || 0);
          const ab = a.bestLapMs >= 10000 ? a.bestLapMs : Infinity;
          const bb = b.bestLapMs >= 10000 ? b.bestLapMs : Infinity;
          if (ab !== bb) return ab - bb;
          return (b.races || 0) - (a.races || 0);
        }
        return a.bestLapMs - b.bestLapMs;
      }).slice(0, 25);

      renderShell(sorted, false, '');
    };

    loadRanking(activeCircuit);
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
      const res = await apiFetch('/api/creator/me', { headers, credentials: 'include' });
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
        const res = await apiFetch('/api/creator/login', {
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
      const res = await apiFetch('/api/download-game', { headers, credentials: 'include', cache: 'no-store' });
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
        const directHref = apiUrl(state.creatorToken
          ? `/api/download-game?token=${encodeURIComponent(state.creatorToken)}`
          : '/api/download-game');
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
        const directHref = apiUrl(state.creatorToken
          ? `/api/download-game?token=${encodeURIComponent(state.creatorToken)}`
          : '/api/download-game');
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
    const FLOOR_META = {
      '-1': { label: 'Subt.', full: 'Subterráneo (-5 m)', color: '#38bdf8', road: '#075985', dash: [6, 5], badge: 'T' },
      '0': { label: 'Piso 1', full: 'Piso 1 (0 m)', color: '#22c55e', road: '#334155', dash: null, badge: '1' },
      '1': { label: 'Piso 2', full: 'Piso 2 (+5 m)', color: '#facc15', road: '#854d0e', dash: null, badge: '2' },
      '2': { label: 'Piso 3', full: 'Piso 3 (+10 m)', color: '#f97316', road: '#9a3412', dash: null, badge: '3' },
    };
    const ed = {
      tool: 'road', // road | level | bridge | tunnel | tire | tree | grandstand | light | tireStack
      activeLevel: 0, // -1 | 0 | 1 | 2
      points: [],
      levels: [],
      bridges: new Set(),
      tunnels: new Set(),
      tires: new Set(),
      props: [],
    };

    const trackBadges = (t) => {
      const chips = [];
      const minL = typeof t.minLevel === 'number' ? t.minLevel : 0;
      const maxL = typeof t.maxLevel === 'number' ? t.maxLevel : 0;
      if (maxL >= 2) chips.push('<span style="font-size:10px;padding:1px 6px;border-radius:999px;background:rgba(249,115,22,0.18);color:#fdba74;border:1px solid rgba(249,115,22,0.4)">3 pisos</span>');
      else if (maxL === 1) chips.push('<span style="font-size:10px;padding:1px 6px;border-radius:999px;background:rgba(250,204,21,0.16);color:#fde047;border:1px solid rgba(250,204,21,0.35)">2 pisos</span>');
      if (minL < 0 || t.hasTunnel) chips.push('<span style="font-size:10px;padding:1px 6px;border-radius:999px;background:rgba(56,189,248,0.16);color:#7dd3fc;border:1px solid rgba(56,189,248,0.35)">Subterráneo</span>');
      return chips.length ? ' ' + chips.join(' ') : '';
    };

    const existingHtml = () => state.customTracks.length
      ? state.customTracks.map((t) => `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;border-radius:9px;background:#141b28;border:1px solid rgba(255,255,255,0.08);margin-bottom:6px;font-size:12px">
            <span style="display:flex;align-items:center;gap:6px;flex-wrap:wrap"><strong>${escapeHtml(t.name)}</strong> <span style="color:#94a3b8">(${t.lengthMeters} m)</span>${trackBadges(t)}</span>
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
            <div style="font-size:11px;color:#94a3b8">Sesión: ${escapeHtml(state.creatorEmail)} · Soporta túnel subterráneo y hasta 3 pisos</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="apex-btn apex-btn-green" id="apex-c-dl" style="padding:7px 12px;font-size:12px">DESCARGAR HTML</button>
            <button type="button" class="apex-tool-btn" id="apex-c-logout">Salir</button>
            <button type="button" class="apex-tool-btn" id="apex-m-close">Cerrar</button>
          </div>
        </div>
        <div id="apex-dl-fallback" style="display:none;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;background:rgba(22,163,74,0.12);border:1px solid rgba(74,222,128,0.38);border-radius:10px;padding:8px 10px;margin-bottom:10px"></div>

        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:7px">
          <button type="button" class="apex-tool-btn active" data-tool="road">Pavimento</button>
          <button type="button" class="apex-tool-btn" data-tool="level">Cambiar piso</button>
          <button type="button" class="apex-tool-btn" data-tool="bridge">Puente</button>
          <button type="button" class="apex-tool-btn" data-tool="tunnel">Túnel</button>
          <button type="button" class="apex-tool-btn" data-tool="tire">Neumáticos</button>
          <button type="button" class="apex-tool-btn" data-tool="tree">Árbol</button>
          <button type="button" class="apex-tool-btn" data-tool="grandstand">Grada</button>
          <button type="button" class="apex-tool-btn" data-tool="light">Luz</button>
          <button type="button" class="apex-tool-btn" data-tool="tireStack">Pila</button>
        </div>

        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:6px 8px;border-radius:10px;background:#0f172a;border:1px solid rgba(255,255,255,0.09);margin-bottom:8px">
          <span style="font-size:10px;font-weight:700;text-transform:uppercase;color:#94a3b8;margin-right:2px">Altura / Piso:</span>
          <button type="button" class="apex-tool-btn" data-level="-1" style="border-color:rgba(56,189,248,0.5);color:#7dd3fc">Subterráneo (-5m)</button>
          <button type="button" class="apex-tool-btn active" data-level="0" style="border-color:rgba(34,197,94,0.5);color:#86efac">Piso 1 (0m)</button>
          <button type="button" class="apex-tool-btn" data-level="1" style="border-color:rgba(250,204,21,0.5);color:#fde047">Piso 2 (+5m)</button>
          <button type="button" class="apex-tool-btn" data-level="2" style="border-color:rgba(249,115,22,0.5);color:#fdba74">Piso 3 (+10m)</button>
        </div>

        <canvas id="apex-ed-canvas" width="760" height="390" style="width:100%;height:auto;border-radius:12px;border:1px solid rgba(255,255,255,0.16);background:#1b281c;cursor:crosshair;touch-action:none"></canvas>
        <div style="margin-top:6px">
          <div style="display:flex;justify-content:space-between;font-size:10px;color:#94a3b8;margin-bottom:2px">
            <span>Perfil de elevación (vista lateral)</span>
            <span id="apex-ed-stats">0 puntos · 1 nivel</span>
          </div>
          <canvas id="apex-ed-elev" width="760" height="72" style="width:100%;height:auto;border-radius:8px;border:1px solid rgba(255,255,255,0.1);background:#0b1220"></canvas>
        </div>
        <div id="apex-ed-hint" style="font-size:11px;color:#94a3b8;margin:6px 0 10px">Haz clic en el mapa para trazar puntos en el piso elegido. Las transiciones entre pisos generan rampas suaves y el nivel Subterráneo crea un túnel iluminado.</div>

        <div style="display:grid;grid-template-columns:2fr 1fr 1fr 1fr;gap:8px;margin-bottom:10px">
          <input id="apex-ed-name" class="apex-input" placeholder="Nombre de la pista (ej. Torre Subterránea)" maxlength="26" />
          <input id="apex-ed-width" type="number" class="apex-input" min="7.6" max="12" step="0.2" value="9.2" title="Ancho (m)" />
          <input id="apex-ed-kerb" type="color" class="apex-input" style="padding:4px" value="#e11d48" title="Color pianitos" />
          <input id="apex-ed-bar" type="color" class="apex-input" style="padding:4px" value="#16a34a" title="Color barreras" />
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
          <button type="button" class="apex-tool-btn" id="apex-ed-undo">Deshacer</button>
          <button type="button" class="apex-tool-btn" id="apex-ed-clear">Limpiar</button>
          <button type="button" class="apex-tool-btn" id="apex-ed-sample">Plantilla rápida</button>
          <button type="button" class="apex-tool-btn" id="apex-ed-sample-3f" style="border-color:rgba(249,115,22,0.55);color:#fdba74">Plantilla 3 pisos</button>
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
    const elevCanvas = bd.querySelector('#apex-ed-elev');
    const ectx = elevCanvas.getContext('2d');
    const statsEl = bd.querySelector('#apex-ed-stats');
    const WORLD = 140; // [-140..140] m

    const getLv = (i) => {
      const v = ed.levels[i];
      return typeof v === 'number' && Number.isFinite(v) ? Math.max(-1, Math.min(2, Math.round(v))) : 0;
    };

    const toWorld = (cx, cy) => [
      Number(((cx / canvas.width - 0.5) * WORLD * 2).toFixed(1)),
      Number(((cy / canvas.height - 0.5) * WORLD * 1.45).toFixed(1)),
    ];
    const toCanvas = (x, z) => [
      (x / (WORLD * 2) + 0.5) * canvas.width,
      (z / (WORLD * 1.45) + 0.5) * canvas.height,
    ];

    const drawElevation = () => {
      const W = elevCanvas.width, H = elevCanvas.height;
      ectx.clearRect(0, 0, W, H);
      const yFor = (lv) => {
        // lv: -1 (bottom) .. 2 (top)
        const norm = (lv + 1) / 3;
        return H - 14 - norm * (H - 28);
      };
      // Level guide lines
      [-1, 0, 1, 2].forEach((lv) => {
        const y = yFor(lv);
        ectx.strokeStyle = lv === 0 ? 'rgba(34,197,94,0.35)' : lv === -1 ? 'rgba(56,189,248,0.28)' : 'rgba(255,255,255,0.1)';
        ectx.lineWidth = lv === 0 ? 1.5 : 1;
        ectx.setLineDash(lv === 0 ? [] : [4, 4]);
        ectx.beginPath(); ectx.moveTo(36, y); ectx.lineTo(W - 10, y); ectx.stroke();
        ectx.setLineDash([]);
        ectx.fillStyle = FLOOR_META[String(lv)].color;
        ectx.font = 'bold 9px sans-serif';
        ectx.textAlign = 'left';
        ectx.textBaseline = 'middle';
        ectx.fillText(lv === -1 ? 'SUBT' : `P${lv + 1}`, 6, y);
      });

      if (ed.points.length < 2) {
        ectx.fillStyle = 'rgba(148,163,184,0.5)';
        ectx.font = '11px sans-serif';
        ectx.textAlign = 'center';
        ectx.fillText('Agrega puntos para ver las subidas, bajadas y túnel subterráneo', W / 2, H / 2);
        return;
      }

      const n = ed.points.length;
      const xFor = (i) => 42 + (i / n) * (W - 56);
      // Draw closed profile curve
      ectx.lineWidth = 3.2;
      ectx.lineJoin = 'round';
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const lvA = getLv(i), lvB = getLv(j);
        const x0 = xFor(i), y0 = yFor(lvA);
        const x1 = i === n - 1 ? W - 14 : xFor(j), y1 = yFor(lvB);
        const meta = FLOOR_META[String(Math.min(lvA, lvB) < 0 ? -1 : Math.max(lvA, lvB))];
        ectx.strokeStyle = meta.color;
        ectx.beginPath();
        ectx.moveTo(x0, y0);
        const mx = (x0 + x1) * 0.5;
        ectx.bezierCurveTo(mx, y0, mx, y1, x1, y1);
        ectx.stroke();
      }
      // Points
      for (let i = 0; i < n; i++) {
        const lv = getLv(i);
        ectx.fillStyle = i === 0 ? '#ffffff' : FLOOR_META[String(lv)].color;
        ectx.beginPath(); ectx.arc(xFor(i), yFor(lv), i === 0 ? 4 : 3, 0, Math.PI * 2); ectx.fill();
      }
    };

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // Grid
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      for (let x = 0; x < canvas.width; x += 38) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke(); }
      for (let y = 0; y < canvas.height; y += 38) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke(); }

      // Track segments colored by floor level (drawn lower floors first so upper floors overlap cleanly)
      if (ed.points.length >= 2) {
        const segCount = ed.points.length >= 3 ? ed.points.length : ed.points.length - 1;
        const segs = [];
        for (let i = 0; i < segCount; i++) {
          const j = (i + 1) % ed.points.length;
          const lvA = getLv(i), lvB = getLv(j);
          segs.push({ i, j, lvA, lvB, order: (lvA + lvB) * 0.5 });
        }
        segs.sort((a, b) => a.order - b.order);

        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        for (const seg of segs) {
          const [x0, y0] = toCanvas(ed.points[seg.i][0], ed.points[seg.i][1]);
          const [x1, y1] = toCanvas(ed.points[seg.j][0], ed.points[seg.j][1]);
          const isSub = seg.lvA < 0 || seg.lvB < 0;
          const topLv = Math.max(seg.lvA, seg.lvB);
          const meta = FLOOR_META[String(isSub && Math.min(seg.lvA, seg.lvB) < 0 && topLv <= 0 ? -1 : topLv)];

          // Outer border/deck shadow for elevated segments
          if (topLv >= 1) {
            ctx.strokeStyle = 'rgba(0,0,0,0.45)';
            ctx.lineWidth = 26;
            ctx.beginPath(); ctx.moveTo(x0, y0 + 2); ctx.lineTo(x1, y1 + 2); ctx.stroke();
          }

          ctx.strokeStyle = isSub ? '#075985' : meta.road;
          ctx.lineWidth = 22;
          ctx.setLineDash(isSub ? [8, 5] : []);
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
          ctx.setLineDash([]);

          // Centerline color showing ramp / floor level
          const grad = ctx.createLinearGradient(x0, y0, x1, y1);
          grad.addColorStop(0, FLOOR_META[String(seg.lvA)].color);
          grad.addColorStop(1, FLOOR_META[String(seg.lvB)].color);
          ctx.strokeStyle = grad;
          ctx.lineWidth = seg.lvA !== seg.lvB ? 3.5 : 2.2;
          ctx.setLineDash(isSub ? [5, 4] : seg.lvA !== seg.lvB ? [4, 3] : [6, 6]);
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // Highlight bridge / tunnel / tire points + floor ring
      ed.points.forEach(([x, z], i) => {
        const [cx, cy] = toCanvas(x, z);
        const lv = getLv(i);
        const meta = FLOOR_META[String(lv)];
        if (ed.bridges.has(i)) {
          ctx.fillStyle = '#facc15';
          ctx.beginPath(); ctx.arc(cx, cy, 14, 0, Math.PI * 2); ctx.fill();
        } else if (ed.tunnels.has(i) || lv < 0) {
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath(); ctx.arc(cx, cy, 13, 0, Math.PI * 2); ctx.fill();
        } else if (ed.tires.has(i)) {
          ctx.fillStyle = '#ef4444';
          ctx.beginPath(); ctx.arc(cx, cy, 12, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = i === 0 ? '#ffffff' : meta.color;
        ctx.beginPath(); ctx.arc(cx, cy, i === 0 ? 8.5 : 7.5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(i === 0 ? 'S' : lv === -1 ? 'T' : String(lv + 1), cx, cy + 0.5);
      });

      // Props
      for (const p of ed.props) {
        const [cx, cy] = toCanvas(p.x, p.z);
        ctx.fillStyle = p.type === 'tree' ? '#16a34a' : p.type === 'grandstand' ? '#f59e0b' : p.type === 'light' ? '#fef08a' : '#f43f5e';
        ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.fill();
      }

      if (statsEl) {
        const minL = ed.levels.length ? Math.min(0, ...ed.levels) : 0;
        const maxL = ed.levels.length ? Math.max(0, ...ed.levels) : 0;
        const floors = 1 + maxL - minL;
        const hasSub = minL < 0 || ed.tunnels.size > 0;
        statsEl.textContent = `${ed.points.length} puntos · ${floors} ${floors === 1 ? 'nivel' : 'niveles'}${hasSub ? ' · con túnel subterráneo' : ''}`;
      }
      drawElevation();
    };

    const nearestIdx = (wx, wz) => {
      let best = -1, bestD = 18;
      ed.points.forEach(([x, z], i) => {
        const d = Math.hypot(x - wx, z - wz);
        if (d < bestD) { bestD = d; best = i; }
      });
      return best;
    };

    const setActiveLevel = (lv) => {
      ed.activeLevel = Math.max(-1, Math.min(2, Number(lv) || 0));
      bd.querySelectorAll('[data-level]').forEach((b) => {
        b.classList.toggle('active', Number(b.getAttribute('data-level')) === ed.activeLevel);
      });
      const hint = bd.querySelector('#apex-ed-hint');
      if (hint) {
        hint.textContent = ed.tool === 'level'
          ? `Toca un punto del mapa para asignarle ${FLOOR_META[String(ed.activeLevel)].full}.`
          : `Nuevo punto en ${FLOOR_META[String(ed.activeLevel)].full}. Las diferencias entre pisos crean rampas suaves.`;
      }
    };

    canvas.addEventListener('pointerdown', (e) => {
      const rect = canvas.getBoundingClientRect();
      const cx = (e.clientX - rect.left) * (canvas.width / rect.width);
      const cy = (e.clientY - rect.top) * (canvas.height / rect.height);
      const [wx, wz] = toWorld(cx, cy);
      if (ed.tool === 'road') {
        ed.points.push([wx, wz]);
        ed.levels.push(ed.activeLevel);
      } else if (ed.tool === 'level') {
        const idx = nearestIdx(wx, wz);
        if (idx >= 0) {
          ed.levels[idx] = ed.activeLevel;
          if (ed.activeLevel < 0) {
            ed.bridges.delete(idx);
            ed.tunnels.add(idx);
          } else {
            ed.tunnels.delete(idx);
          }
        }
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

    bd.querySelectorAll('[data-level]').forEach((btn) => {
      btn.onclick = () => {
        setActiveLevel(Number(btn.getAttribute('data-level')));
        if (ed.points.length >= 3 && ed.tool !== 'road') {
          ed.tool = 'level';
          bd.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('active', b.getAttribute('data-tool') === 'level'));
        }
      };
    });

    bd.querySelectorAll('[data-tool]').forEach((btn) => {
      btn.onclick = () => {
        ed.tool = btn.getAttribute('data-tool');
        bd.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('active', b === btn));
        const hints = {
          road: `Haz clic en el mapa para añadir puntos en ${FLOOR_META[String(ed.activeLevel)].full}. El punto S es Salida/Meta.`,
          level: `Haz clic sobre cualquier punto del trazado para cambiarlo a ${FLOOR_META[String(ed.activeLevel)].full}.`,
          bridge: 'Haz clic sobre un punto del trazado para marcar/quitar un PUENTE elevado.',
          tunnel: 'Haz clic sobre un punto del trazado para marcar/quitar un TÚNEL extra.',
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
        ed.levels.pop();
        ed.bridges.delete(last); ed.tunnels.delete(last); ed.tires.delete(last);
      }
      draw();
    };
    bd.querySelector('#apex-ed-clear').onclick = () => {
      ed.points = []; ed.levels = []; ed.bridges.clear(); ed.tunnels.clear(); ed.tires.clear(); ed.props = [];
      draw();
    };
    bd.querySelector('#apex-ed-sample').onclick = () => {
      ed.points = [
        [0, 68], [-55, 68], [-92, 42], [-96, -24], [-58, -66],
        [4, -52], [44, -72], [96, -42], [94, 24], [58, 68],
      ];
      ed.levels = ed.points.map(() => 0);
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
    bd.querySelector('#apex-ed-sample-3f').onclick = () => {
      ed.points = [
        [0, 74],      // 0: S/F Piso 1 (0m)
        [-58, 74],    // 1: Piso 1 (0m)
        [-102, 44],   // 2: Bajada al subterráneo (-1)
        [-104, -18],  // 3: Túnel subterráneo (-1)
        [-64, -68],   // 4: Túnel subterráneo (-1)
        [-4, -74],    // 5: Salida a Piso 1 (0m)
        [58, -72],    // 6: Subida a Piso 2 (+1)
        [106, -38],   // 7: Piso 2 (+1)
        [108, 22],    // 8: Subida a Piso 3 (+2)
        [68, 68],     // 9: Piso 3 (+2)
        [34, 42],     // 10: Piso 2 (+1) bajada suave
        [24, 74],     // 11: Entrada a Piso 1 (0m)
      ];
      ed.levels = [0, 0, -1, -1, -1, 0, 1, 1, 2, 2, 1, 0];
      ed.bridges = new Set();
      ed.tunnels = new Set();
      ed.tires = new Set([1, 7, 9]);
      ed.props = [
        { type: 'grandstand', x: -12, z: 96, rotY: 0 },
        { type: 'light', x: -55, z: 90, rotY: 0 },
        { type: 'light', x: 55, z: 90, rotY: 0 },
        { type: 'tree', x: -124, z: 0, rotY: 0 },
        { type: 'tree', x: 126, z: -12, rotY: 0 },
        { type: 'tireStack', x: 84, z: 82, rotY: 0 },
      ];
      const nameIn = bd.querySelector('#apex-ed-name');
      if (nameIn && !nameIn.value.trim()) nameIn.value = 'Torre 3 Pisos';
      draw();
      showToast('Plantilla 3 pisos con túnel subterráneo cargada.');
    };

    bd.querySelector('#apex-c-dl').onclick = () => downloadGameHtml(bd);
    bd.querySelector('#apex-c-logout').onclick = async () => {
      await apiFetch('/api/creator/logout', { method: 'POST', credentials: 'include' });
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
          const res = await apiFetch(`/api/tracks/${encodeURIComponent(id)}`, { method: 'DELETE', headers, credentials: 'include' });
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
      const res = await apiFetch('/api/tracks', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          name,
          trackWidth: Number(bd.querySelector('#apex-ed-width').value) || 9.2,
          kerbColorA: bd.querySelector('#apex-ed-kerb').value,
          barrierColorA: bd.querySelector('#apex-ed-bar').value,
          points: ed.points,
          pointLevels: ed.points.map((_p, i) => getLv(i)),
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

  // Real-Time Online Multiplayer (Reuses built-in /ws room system with 6-character codes)
  function getSafePilotName() {
    const rawPilot = typeof state.pilotName === 'string' ? state.pilotName.trim() : '';
    const rawDisplay = state.googleUser && typeof state.googleUser.displayName === 'string'
      ? state.googleUser.displayName.trim()
      : '';
    const rawEmail = state.googleUser && typeof state.googleUser.email === 'string'
      ? state.googleUser.email.trim()
      : '';
    const emailPrefix = rawEmail ? rawEmail.split('@')[0] : '';
    const cleaned = (rawPilot && rawPilot !== 'Piloto' ? rawPilot : (rawDisplay || emailPrefix || rawPilot || 'Piloto'))
      .replace(/[\r\n\t]/g, ' ')
      .trim()
      .slice(0, 18);
    return cleaned || 'Piloto';
  }

  function getSafeLivery() {
    try {
      const eng = getEngine();
      const style = eng?.customStyle;
      if (style && typeof style === 'object') {
        return {
          id: typeof style.id === 'string' ? style.id : 'custom',
          primary: typeof style.primary === 'string' && /^#[0-9a-fA-F]{6}$/.test(style.primary) ? style.primary : '#c81d25',
          secondary: typeof style.secondary === 'string' && /^#[0-9a-fA-F]{6}$/.test(style.secondary) ? style.secondary : '#14171f',
          accent: typeof style.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(style.accent) ? style.accent : '#f5b700',
          number: String(style.number ?? '07').replace(/\D/g, '').slice(0, 2).padStart(2, '0') || '07',
        };
      }
    } catch {}
    return { id: 'scuderia', primary: '#c81d25', secondary: '#14171f', accent: '#f5b700', number: '07' };
  }

  function getTrackLabel(id) {
    const tracks = getAllTracks();
    const found = tracks.find((t) => t.id === id);
    return found ? (found.shortName || found.name) : String(id || 'valencia');
  }

  function getModeLabel(mode) {
    if (mode === 'practice') return 'Entrenamiento libre';
    if (mode === 'openWorld') return 'Mundo abierto (Chile)';
    return 'Carrera Online';
  }

  function isLocalRoomHost(room) {
    if (!room || !state.wsId || !Array.isArray(room.players)) return false;
    return room.players.some((p) => p && p.id === state.wsId && p.isHost);
  }

  function clearOnlinePending() {
    if (state.onlinePendingTimer) {
      clearTimeout(state.onlinePendingTimer);
      state.onlinePendingTimer = null;
    }
    state.onlineBusy = false;
  }

  function setOnlineError(msg, toast = true) {
    const clean = String(msg || 'Ocurrió un error inesperado en el Modo Online.').trim();
    clearOnlinePending();
    state.onlineError = clean;
    if (toast) showToast(clean);
    if (state.openModal === 'online') {
      renderOnlineModal(getModalBackdrop());
    }
  }

  function ensureWs() {
    if (state.ws && (state.ws.readyState === 0 || state.ws.readyState === 1)) return state.ws;
    console.log('[Apex WS] Conectando a:', APEX_WS_URL);
    const ws = new WebSocket(APEX_WS_URL);
    state.onlineStatus = 'connecting';
    state.ws = ws;
    let openedOnce = false;
    setLoadingText('Conectando al servidor...');

    ws.onopen = () => {
      console.log('[Apex WS] Conectado:', APEX_WS_URL);
      openedOnce = true;
      if (state.wsRetryTimer) { clearTimeout(state.wsRetryTimer); state.wsRetryTimer = null; }
      state.onlineStatus = 'connected';
      setLoadingText('');
      if (state.openModal === 'online') renderOnlineModal(getModalBackdrop());
    };
    ws.onmessage = (evt) => {
      let msg;
      try {
        msg = JSON.parse(String(evt.data));
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;
      try {
        if (msg.type === 'connected') {
          state.wsId = String(msg.playerId || '');
          state.onlineStatus = 'connected';
          if (state.openModal === 'online') renderOnlineModal(getModalBackdrop());
        } else if (msg.type === 'tracks_updated') {
          applyCustomTracks(msg.tracks || []);
          if (state.openModal === 'online') renderOnlineModal(getModalBackdrop());
        } else if (msg.type === 'room:state' && msg.room) {
          clearOnlinePending();
          state.onlineError = '';
          state.onlineRoom = msg.room;
          if (msg.room.code) state.onlineRoomCode = String(msg.room.code).toUpperCase();
          if (msg.room.circuitId) state.onlineCircuit = msg.room.circuitId;
          if (msg.room.worldMode) state.onlineMode = msg.room.worldMode;
          if (msg.room.laps) state.onlineLaps = Number(msg.room.laps) || 3;
          const eng = getEngine();
          if (eng && eng.isOnlineRace) {
            eng.syncOnlinePlayers(msg.room.players || []);
          }
          syncVoicePeers(msg.room.players || []);
          refreshTopBar();
          if (state.openModal === 'online') renderOnlineModal(getModalBackdrop());
        } else if (msg.type === 'room:start' && msg.room) {
          clearOnlinePending();
          state.onlineError = '';
          state.onlineRoom = msg.room;
          if (state.openModal === 'online') closeModal();
          startOnlineSessionFromRoom(msg.room);
        } else if (msg.type === 'room:left') {
          clearOnlinePending();
          state.onlineRoom = null;
          state.onlineRoomCode = '';
          disableVoiceChat(true);
          refreshTopBar();
          if (state.openModal === 'online') renderOnlineModal(getModalBackdrop());
          fetchOnlineRoomsList();
        } else if (msg.type === 'room:error') {
          setOnlineError(msg.message || 'No se pudo completar la operación en la sala.', true);
        } else if (msg.type === 'race:frame') {
          const eng = getEngine();
          if (eng && eng.isOnlineRace && msg.frame) {
            eng.applyRemoteKartFrame(msg.frame);
          }
        } else if (msg.type === 'voice:signal') {
          handleVoiceSignal(msg.fromId, msg.signal);
        }
      } catch (err) {
        console.error('Error procesando mensaje /ws:', err);
        setOnlineError(err?.message || 'Error procesando la respuesta del servidor online.', true);
      }
    };
    const scheduleWsRetry = () => {
      if (openedOnce || state.wsRetryTimer) return;
      state.onlineStatus = 'connecting';
      setLoadingText('Conectando al servidor...');
      state.wsRetryTimer = setTimeout(() => {
        state.wsRetryTimer = null;
        if (!state.ws || (state.ws.readyState !== 0 && state.ws.readyState !== 1)) {
          ensureWs();
        }
      }, 3000);
      if (state.openModal === 'online') renderOnlineModal(getModalBackdrop());
    };
    ws.onerror = (ev) => {
      console.log('[Apex WS] Error en:', APEX_WS_URL, ev);
      scheduleWsRetry();
      if (state.onlineBusy) {
        setOnlineError('Conectando al servidor...', false);
      }
    };
    ws.onclose = (ev) => {
      console.log('[Apex WS] Cerrado:', APEX_WS_URL, { code: ev?.code, reason: ev?.reason, wasClean: ev?.wasClean });
      const wasBusy = state.onlineBusy;
      state.ws = null;
      disableVoiceChat(true);
      if (!openedOnce) {
        scheduleWsRetry();
        return;
      }
      state.onlineStatus = 'offline';
      if (wasBusy) {
        setOnlineError('Se perdió la conexión con el servidor online. Intenta de nuevo.', true);
      } else if (state.openModal === 'online') {
        renderOnlineModal(getModalBackdrop());
      }
    };
    return ws;
  }

  function sendLegacyWs(payload, opts = {}) {
    if (!isBrowserOnline()) {
      setOnlineError('Sin conexión a internet. El modo online y el chat de voz requieren conexión; puedes jugar carreras IA, contrarreloj y modo historia offline.', true);
      return;
    }
    const { expectReply = false, timeoutMsg = 'El servidor no respondió a tiempo. Inténtalo de nuevo.' } = opts;
    try {
      const ws = ensureWs();
      const doSend = () => {
        try {
          if (ws.readyState !== 1) {
            setOnlineError('La conexión online no está lista. Reintenta.');
            return;
          }
          ws.send(JSON.stringify(payload));
        } catch (err) {
          setOnlineError(err?.message || 'No se pudo enviar la solicitud al servidor online.');
        }
      };

      if (expectReply) {
        clearOnlinePending();
        state.onlineError = '';
        state.onlineBusy = true;
        if (state.openModal === 'online') renderOnlineModal(getModalBackdrop());
        state.onlinePendingTimer = setTimeout(() => {
          if (state.onlineBusy) {
            setOnlineError(timeoutMsg, true);
          }
        }, 7000);
      }

      if (ws.readyState === 1) {
        doSend();
      } else {
        const onOpen = () => {
          ws.removeEventListener('error', onErr);
          doSend();
        };
        const onErr = () => {
          ws.removeEventListener('open', onOpen);
          setOnlineError('No se pudo abrir la conexión con el servidor online.');
        };
        ws.addEventListener('open', onOpen, { once: true });
        ws.addEventListener('error', onErr, { once: true });
      }
    } catch (err) {
      setOnlineError(err?.message || 'Error al conectar con el servidor online.');
    }
  }

  async function fetchOnlineRoomsList() {
    if (!isBrowserOnline()) {
      state.onlineRoomsList = [];
      state.onlineStatus = 'offline';
      if (state.openModal === 'online' && !state.onlineRoom) {
        renderOnlineModal(getModalBackdrop());
      }
      return;
    }
    try {
      const res = await apiFetch('/api/online/rooms', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        state.onlineRoomsList = Array.isArray(data.rooms) ? data.rooms : [];
        if (state.openModal === 'online' && !state.onlineRoom) {
          renderOnlineModal(getModalBackdrop());
        }
      }
    } catch {}
  }

  // WebRTC Peer-to-Peer Voice Chat for Online Mode (/ws)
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
            type: 'voice:signal',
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
                type: 'voice:signal',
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
              type: 'voice:signal',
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
        state.ws.send(JSON.stringify({ type: 'room:updatePlayer', voiceEnabled: true }));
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
    if (state.ws?.readyState === 1 && state.onlineRoom) {
      try { state.ws.send(JSON.stringify({ type: 'room:updatePlayer', voiceEnabled: false })); } catch {}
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

  function getSpeakingIconSvg(mode) {
    // Compact speaking-person illustration (head + shoulders + sound waves / mute slash)
    const basePerson =
      '<circle cx="8.5" cy="7.5" r="3" fill="currentColor"/>' +
      '<path d="M3.2 19c.2-3.4 2.3-5.6 5.3-5.6s5.1 2.2 5.3 5.6" fill="currentColor"/>';
    if (mode === 'active') {
      return (
        '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
        basePerson +
        '<path d="M14.8 7.6c1 .9 1 2.5 0 3.4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' +
        '<path d="M17.5 5.4c2.1 2 2.1 5.7 0 7.7" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' +
        '<path d="M20.2 3.3c3 2.9 3 8.9 0 11.8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" opacity="0.85"/>' +
        '</svg>'
      );
    }
    if (mode === 'muted') {
      return (
        '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
        basePerson +
        '<path d="M15.4 7.2l5 5M20.4 7.2l-5 5" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>' +
        '</svg>'
      );
    }
    return (
      '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
      '<g opacity="0.78">' +
      basePerson +
      '<path d="M15.2 7.8c.9.8.9 2.2 0 3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" opacity="0.55"/>' +
      '</g>' +
      '<path d="M4.2 19.6L19.8 4.4" stroke="#f87171" stroke-width="2" stroke-linecap="round"/>' +
      '</svg>'
    );
  }

  function updateOnlineMicButton() {
    const btn = document.getElementById('apex-online-mic-btn');
    if (!btn) return;
    if (!state.voiceActive) {
      btn.classList.remove('active', 'muted');
      btn.innerHTML = getSpeakingIconSvg('off');
      btn.title = 'Activar voz';
      btn.setAttribute('aria-label', 'Activar micrófono');
      btn.setAttribute('aria-pressed', 'false');
    } else if (state.voiceMuted) {
      btn.classList.remove('active');
      btn.classList.add('muted');
      btn.innerHTML = getSpeakingIconSvg('muted');
      btn.title = 'Micrófono silenciado (tocar para hablar)';
      btn.setAttribute('aria-label', 'Quitar silencio al micrófono');
      btn.setAttribute('aria-pressed', 'false');
    } else {
      btn.classList.remove('muted');
      btn.classList.add('active');
      btn.innerHTML = getSpeakingIconSvg('active');
      btn.title = 'Micrófono activo (tocar para silenciar)';
      btn.setAttribute('aria-label', 'Silenciar micrófono');
      btn.setAttribute('aria-pressed', 'true');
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
      setOnlineError('El motor 3D aún está cargando. Espera un segundo y reintenta.', true);
      return;
    }
    hideHomeScreen();
    try {
      if (eng.introActive && typeof eng.exitIntro === 'function') eng.exitIntro();
      try { if (eng.audio?.unlock) eng.audio.unlock(); } catch {}
      try { unlockRadioAudio(); } catch {}
      const base = { ...(eng.settings || {}) };
      base.circuitId = room.circuitId || 'valencia';
      base.laps = Number.isFinite(Number(room.laps)) ? Math.max(1, Math.min(10, Math.round(Number(room.laps)))) : 3;
      base.aiCount = 0;
      base.useQualifying = false;
      base.lighting = room.lighting || base.lighting || 'day';
      base.transmission = base.transmission || 'auto';
      const normalizedPlayers = (Array.isArray(room.players) ? room.players : []).map((p, idx) => ({
        ...p,
        id: String(p?.id || `p-${idx}`),
        name: String(p?.name || 'Piloto'),
        livery: p?.livery || getSafeLivery(),
        slotIndex: Number.isFinite(Number(p?.slotIndex)) ? Math.max(0, Math.floor(Number(p.slotIndex))) : idx,
      }));
      const rawMode = room.worldMode || room.mode || 'race';
      const modeArg = rawMode === 'openWorld' ? 'openWorld' : rawMode === 'practice' ? 'practice' : 'race';
      const cityId = typeof room.cityId === 'string' && room.cityId ? room.cityId : 'san_felipe';
      const localId = normalizedPlayers.some((p) => p.id === state.wsId)
        ? state.wsId
        : (normalizedPlayers[0]?.id || 'player');
      eng.pilotName = getSafePilotName();
      eng.startOnlineRace(base, localId, normalizedPlayers, cityId, modeArg);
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
      state.openModal = 'online';
      const bd = getModalBackdrop();
      bd.classList.add('open');
      setOnlineError(`No se pudo iniciar la carrera: ${err?.message || 'error del motor 3D'}.`, true);
    }
  }

  window.__APEX_ON_FRAME__ = (frame) => {
    if (!state.ws || state.ws.readyState !== 1 || !state.onlineRoom || !frame) return;
    try {
      state.ws.send(JSON.stringify({ type: 'race:frame', frame }));
    } catch {}
  };

  async function openOnlineModal() {
    state.openModal = 'online';
    state.onlineError = '';
    if (!state.onlineRoom) {
      state.onlineBusy = false;
    }
    const bd = getModalBackdrop();
    bd.classList.add('open');
    renderOnlineModal(bd);
    try {
      ensureWs();
    } catch (err) {
      setOnlineError(err?.message || 'No se pudo iniciar la conexión online.', false);
    }
    await fetchOnlineRoomsList();
  }

  function renderOnlineModal(bd) {
    if (!bd) return;
    const tracks = getAllTracks();
    const safePilot = getSafePilotName();
    const room = state.onlineRoom;
    const players = Array.isArray(room?.players) ? room.players : [];
    const playerCount = players.length;
    const amHost = isLocalRoomHost(room);
    const roomMode = room ? (room.worldMode || room.mode || 'race') : state.onlineMode;
    const roomCircuit = room ? (room.circuitId || state.onlineCircuit) : state.onlineCircuit;
    const roomLaps = room ? (Number(room.laps) || 3) : (Number(state.onlineLaps) || 3);
    const canStart = amHost && playerCount >= 2 && !state.onlineBusy;

    const trackOptions = tracks
      .map((t) => `<option value="${escapeHtml(t.id)}" ${t.id === roomCircuit ? 'selected' : ''}>${escapeHtml(t.shortName || t.name)}</option>`)
      .join('');

    const errorBannerHtml = state.onlineError
      ? `<div role="alert" style="background:rgba(220,38,38,0.18);border:1px solid rgba(248,113,113,0.65);color:#fecaca;border-radius:10px;padding:10px 12px;margin-bottom:12px;font-size:12.5px;line-height:1.35;display:flex;align-items:flex-start;justify-content:space-between;gap:8px">
           <span><strong>Error:</strong> ${escapeHtml(state.onlineError)}</span>
           <button type="button" id="apex-o-err-close" style="background:transparent;border:none;color:#fecaca;font-weight:700;cursor:pointer;font-size:14px;line-height:1;padding:0 2px" aria-label="Cerrar error">×</button>
         </div>`
      : '';

    const roomsHtml = state.onlineRoomsList.length
      ? state.onlineRoomsList.map((r) => `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;background:#141b28;border:1px solid rgba(255,255,255,0.1);border-radius:10px;padding:8px 10px;margin-bottom:6px;font-size:12px">
            <div style="min-width:0">
              <strong style="letter-spacing:0.08em;color:#4ade80">${escapeHtml(r.code)}</strong> · ${escapeHtml(getTrackLabel(r.circuitId))} · ${escapeHtml(getModeLabel(r.worldMode || r.mode))} · ${Number(r.laps) || 3}V (${Number(r.playerCount) || 1}/12)
            </div>
            <button type="button" class="apex-btn apex-btn-green" style="padding:5px 10px;font-size:11px;flex-shrink:0" data-join-code="${escapeHtml(r.code)}" ${state.onlineBusy ? 'disabled' : ''}>UNIRSE</button>
          </div>
        `).join('')
      : `<div style="font-size:12px;color:#64748b">No hay salas activas. ¡Deja el campo vacío y pulsa CREAR / ENTRAR!</div>`;

    const settingsGridHtml = `
      <div style="display:grid;grid-template-columns:1.1fr 1.1fr 0.7fr;gap:8px;margin-bottom:10px">
        <div>
          <label style="font-size:11px;color:#94a3b8;font-weight:700">PISTA</label>
          <select id="apex-o-track" class="apex-input" style="margin-top:4px" ${room && !amHost ? 'disabled' : ''}>${trackOptions}</select>
        </div>
        <div>
          <label style="font-size:11px;color:#94a3b8;font-weight:700">MODALIDAD</label>
          <select id="apex-o-mode" class="apex-input" style="margin-top:4px" ${room && !amHost ? 'disabled' : ''}>
            <option value="race" ${roomMode === 'race' ? 'selected' : ''}>Correr en pista (Carrera)</option>
            <option value="practice" ${roomMode === 'practice' ? 'selected' : ''}>Entrenamiento libre</option>
            <option value="openWorld" ${roomMode === 'openWorld' ? 'selected' : ''}>Mundo abierto (Chile)</option>
          </select>
        </div>
        <div>
          <label style="font-size:11px;color:#94a3b8;font-weight:700">VUELTAS</label>
          <select id="apex-o-laps" class="apex-input" style="margin-top:4px" ${room && !amHost ? 'disabled' : ''}>
            ${[2, 3, 5, 7].map((n) => `<option value="${n}" ${roomLaps === n ? 'selected' : ''}>${n}V</option>`).join('')}
          </select>
        </div>
      </div>
    `;

    const activeRoomHtml = room
      ? `
        <div style="background:rgba(22,163,74,0.10);border:1px solid rgba(74,222,128,0.45);border-radius:14px;padding:14px;margin-bottom:12px">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:12px">
            <div>
              <div style="font-size:10.5px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#86efac">Sala de espera · Código</div>
              <div style="display:flex;align-items:center;gap:10px;margin-top:2px">
                <div class="apex-font-mono" style="font-size:32px;font-weight:800;letter-spacing:0.18em;color:#ffffff;line-height:1;background:#0b101b;border:1px solid rgba(74,222,128,0.55);border-radius:10px;padding:8px 14px;user-select:all">${escapeHtml(room.code)}</div>
                <button type="button" class="apex-tool-btn" id="apex-o-copy" style="color:#86efac;border-color:rgba(74,222,128,0.45)">Copiar</button>
              </div>
              <div style="font-size:12px;color:#cbd5e1;margin-top:8px">
                Pista: <strong>${escapeHtml(getTrackLabel(roomCircuit))}</strong> · Modalidad: <strong>${escapeHtml(getModeLabel(roomMode))}</strong> · <strong>${roomLaps} ${roomLaps === 1 ? 'vuelta' : 'vueltas'}</strong>
              </div>
            </div>
            <button type="button" class="apex-tool-btn" id="apex-o-leave">Salir</button>
          </div>

          <div style="margin-bottom:10px">
            <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#94a3b8;margin-bottom:6px">
              Corredores conectados (${playerCount}/12)
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:6px">
              ${players.map((p) => {
                const isSelf = p.id === state.wsId;
                return `<span style="background:#0d121d;border:1px solid ${p.isHost ? 'rgba(250,204,21,0.55)' : p.voiceEnabled ? 'rgba(74,222,128,0.5)' : 'rgba(255,255,255,0.16)'};border-radius:8px;padding:5px 10px;font-size:12px;font-weight:600;color:#f8fafc">${p.voiceEnabled ? '🎙️ ' : ''}${escapeHtml(p.name || 'Piloto')}${p.isHost ? ' <span style="color:#facc15">(Creador)</span>' : ''}${isSelf ? ' <span style="color:#94a3b8">(Tú)</span>' : ''}</span>`;
              }).join('')}
            </div>
          </div>

          ${settingsGridHtml}

          <div class="apex-voice-bar" style="margin-bottom:10px">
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

          ${amHost
            ? `
              <button type="button" class="apex-btn apex-btn-primary" id="apex-o-start" style="width:100%;padding:11px;font-size:14px;${canStart ? '' : 'opacity:0.5;cursor:not-allowed'}" ${canStart ? '' : 'disabled'}>
                Iniciar carrera (${roomLaps}V)
              </button>
              ${playerCount < 2
                ? `<div style="text-align:center;font-size:11.5px;color:#fbbf24;margin-top:6px">Se necesitan al menos 2 corredores para iniciar. Comparte el código <strong>${escapeHtml(room.code)}</strong>.</div>`
                : `<div style="text-align:center;font-size:11.5px;color:#86efac;margin-top:6px">${playerCount} corredores listos. Pulsa "Iniciar carrera" cuando quieran partir.</div>`}
            `
            : `<div style="text-align:center;font-size:12px;color:#cbd5e1;padding:10px;background:#0d121d;border-radius:8px;border:1px solid rgba(255,255,255,0.12)">
                ${playerCount < 2
                  ? 'Esperando a que entre al menos otro corredor y el creador inicie la carrera...'
                  : 'Esperando a que el creador inicie la carrera...'}
               </div>`}
        </div>
      `
      : '';

    const joinControlsHtml = !room
      ? `
        ${settingsGridHtml}
        <div style="display:flex;gap:8px;margin-bottom:14px">
          <input id="apex-o-code" class="apex-input" value="${escapeHtml(state.onlineRoomCode)}" maxlength="6" placeholder="Código de sala, vacío para crear" autocomplete="off" autocapitalize="characters" spellcheck="false" style="text-transform:uppercase;letter-spacing:0.1em;font-weight:700" />
          <button type="button" class="apex-btn apex-btn-green" id="apex-o-join" style="white-space:nowrap;padding:10px 18px" ${state.onlineBusy ? 'disabled' : ''}>${state.onlineBusy ? 'CONECTANDO...' : 'CREAR / ENTRAR'}</button>
        </div>

        <div style="border-top:1px solid rgba(255,255,255,0.08);padding-top:10px">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
            <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#94a3b8">Salas activas</div>
            <button type="button" class="apex-tool-btn" id="apex-o-refresh" style="padding:3px 8px;font-size:10.5px">Actualizar</button>
          </div>
          ${roomsHtml}
        </div>
      `
      : '';

    const statusText = state.onlineStatus === 'connected'
      ? 'Conectado'
      : state.onlineStatus === 'connecting'
        ? 'Conectando al servidor...'
        : state.onlineStatus === 'error'
          ? 'Sin conexión'
          : 'Desconectado';
    const statusColor = state.onlineStatus === 'connected'
      ? '#4ade80'
      : state.onlineStatus === 'connecting'
        ? '#facc15'
        : '#f87171';

    bd.innerHTML = `
      <div class="apex-modal apex-font-sans" style="max-width:580px">
        <div class="apex-modal-hdr">
          <div>
            <div class="apex-font-display" style="font-size:21px;font-weight:700;color:#4ade80">MODO ONLINE</div>
            <div style="font-size:11px;color:#94a3b8">Piloto: ${escapeHtml(safePilot)} · <span style="color:${statusColor}">● ${statusText}</span></div>
          </div>
          <button type="button" class="apex-tool-btn" id="apex-m-close">Cerrar</button>
        </div>

        ${errorBannerHtml}
        ${activeRoomHtml}
        ${joinControlsHtml}
      </div>
    `;

    bd.querySelector('#apex-m-close').onclick = closeModal;
    const errClose = bd.querySelector('#apex-o-err-close');
    if (errClose) {
      errClose.onclick = () => {
        state.onlineError = '';
        renderOnlineModal(bd);
      };
    }

    const trackSel = bd.querySelector('#apex-o-track');
    const modeSel = bd.querySelector('#apex-o-mode');
    const lapsSel = bd.querySelector('#apex-o-laps');
    const syncHostRoom = () => {
      if (!trackSel || !modeSel || !lapsSel) return;
      state.onlineCircuit = trackSel.value;
      state.onlineMode = modeSel.value;
      state.onlineLaps = Number(lapsSel.value) || 3;
      if (state.onlineRoom && isLocalRoomHost(state.onlineRoom)) {
        const eng = getEngine();
        sendLegacyWs({
          type: 'room:updateSettings',
          circuitId: state.onlineCircuit,
          cityId: state.onlineRoom.cityId || 'san_felipe',
          worldMode: state.onlineMode,
          laps: state.onlineLaps,
          lighting: eng?.settings?.lighting || state.onlineRoom.lighting || 'day',
        });
      }
    };
    if (trackSel) trackSel.onchange = syncHostRoom;
    if (modeSel) modeSel.onchange = syncHostRoom;
    if (lapsSel) lapsSel.onchange = syncHostRoom;

    const copyBtn = bd.querySelector('#apex-o-copy');
    if (copyBtn && room?.code) {
      copyBtn.onclick = async () => {
        try {
          if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(String(room.code));
          } else {
            const ta = document.createElement('textarea');
            ta.value = String(room.code);
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
          }
          showToast(`Código ${room.code} copiado.`);
        } catch {
          showToast(`Código de sala: ${room.code}`);
        }
      };
    }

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
        if (state.ws?.readyState === 1) {
          sendLegacyWs({ type: 'room:leave' });
        }
        clearOnlinePending();
        state.onlineRoom = null;
        state.onlineRoomCode = '';
        state.onlineError = '';
        refreshTopBar();
        renderOnlineModal(bd);
        fetchOnlineRoomsList();
      };
    }

    const startBtn = bd.querySelector('#apex-o-start');
    if (startBtn) {
      startBtn.onclick = () => {
        try {
          try { unlockRadioAudio(); } catch {}
          if (!state.onlineRoom) return;
          if (!isLocalRoomHost(state.onlineRoom)) {
            setOnlineError('Solo el creador de la sala puede iniciar la carrera.');
            return;
          }
          if ((state.onlineRoom.players?.length || 0) < 2) {
            setOnlineError('Se necesitan al menos 2 corredores para iniciar la carrera.');
            return;
          }
          sendLegacyWs(
            { type: 'room:start' },
            { expectReply: true, timeoutMsg: 'No se pudo iniciar la carrera. El servidor no respondió.' }
          );
        } catch (err) {
          setOnlineError(err?.message || 'Error al iniciar la carrera.');
        }
      };
    }

    const codeInput = bd.querySelector('#apex-o-code');
    if (codeInput) {
      codeInput.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          bd.querySelector('#apex-o-join')?.click();
        }
      });
      codeInput.addEventListener('input', () => {
        const cleaned = String(codeInput.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
        if (codeInput.value !== cleaned) codeInput.value = cleaned;
        state.onlineRoomCode = cleaned;
      });
    }

    const joinBtn = bd.querySelector('#apex-o-join');
    if (joinBtn) {
      joinBtn.onclick = () => {
        try {
          try { unlockRadioAudio(); } catch {}
          if (trackSel) state.onlineCircuit = trackSel.value;
          if (modeSel) state.onlineMode = modeSel.value;
          if (lapsSel) state.onlineLaps = Number(lapsSel.value) || 3;
          const rawCode = codeInput ? codeInput.value : state.onlineRoomCode;
          const code = String(rawCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
          state.onlineRoomCode = code;

          const safeName = getSafePilotName();
          const livery = getSafeLivery();
          const eng = getEngine();

          if (!code) {
            sendLegacyWs(
              {
                type: 'room:create',
                name: safeName,
                livery,
                teamName: '',
                teamColor: livery.primary,
                circuitId: state.onlineCircuit || 'valencia',
                cityId: 'san_felipe',
                worldMode: state.onlineMode || 'race',
                laps: Number(state.onlineLaps) || 3,
                lighting: eng?.settings?.lighting || 'day',
              },
              { expectReply: true, timeoutMsg: 'No se pudo crear la sala. El servidor no respondió a tiempo.' }
            );
          } else {
            sendLegacyWs(
              {
                type: 'room:join',
                code,
                name: safeName,
                livery,
                teamName: '',
                teamColor: livery.primary,
              },
              { expectReply: true, timeoutMsg: 'No se pudo entrar a la sala. El servidor no respondió a tiempo.' }
            );
          }
        } catch (err) {
          setOnlineError(err?.message || 'Error al crear o entrar a la sala.');
        }
      };
    }

    const refreshBtn = bd.querySelector('#apex-o-refresh');
    if (refreshBtn) {
      refreshBtn.onclick = () => {
        fetchOnlineRoomsList();
      };
    }

    bd.querySelectorAll('[data-join-code]').forEach((b) => {
      b.onclick = () => {
        try {
          try { unlockRadioAudio(); } catch {}
          const code = String(b.getAttribute('data-join-code') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
          if (!code) {
            setOnlineError('Código de sala inválido.');
            return;
          }
          state.onlineRoomCode = code;
          const safeName = getSafePilotName();
          const livery = getSafeLivery();
          sendLegacyWs(
            {
              type: 'room:join',
              code,
              name: safeName,
              livery,
              teamName: '',
              teamColor: livery.primary,
            },
            { expectReply: true, timeoutMsg: 'No se pudo entrar a la sala seleccionada.' }
          );
        } catch (err) {
          setOnlineError(err?.message || 'Error al unirse a la sala.');
        }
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

  function unlockRadioAudio() {
    try {
      const ctx = getRadioAudioCtx();
      if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx.resume().catch(() => {});
      }
      return ctx;
    } catch {
      return null;
    }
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

    const url = apiUrl(`/api/tts?lang=es-MX&text=${encodeURIComponent(line.slice(0, 180))}`);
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
      const gpApi = window.__APEX_GAMEPAD__;
      const touchHidden = gpApi?.shouldHideTouchControls ? gpApi.shouldHideTouchControls() : false;
      const showTouchHud = inRaceHud && !touchHidden;
      if (hud) hud.classList.toggle('visible', showTouchHud);
      const vig = document.getElementById('apex-cine-vignette');
      if (vig) vig.classList.toggle('visible', inRaceHud);
      if (micBtn) {
        const showMic = showTouchHud && Boolean(eng?.isOnlineRace && state.onlineRoom);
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
      updateCareerPracticeHud(eng, activeRace);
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

  // Seamless multi-octave tileable value noise (smooth FBM — zero white-noise pixelation!)
  function createTileableNoise(seed, gridSize) {
    let s = (seed >>> 0) || 1;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    const grid = new Float32Array(gridSize * gridSize);
    for (let i = 0; i < grid.length; i++) grid[i] = rand();

    const sample = (u, v, freq) => {
      const f = Math.min(Math.max(1, Math.round(freq)), gridSize);
      const x = (((u * f) % f) + f) % f;
      const y = (((v * f) % f) + f) % f;
      const x0 = Math.floor(x) % f;
      const y0 = Math.floor(y) % f;
      const x1 = (x0 + 1) % f;
      const y1 = (y0 + 1) % f;
      const fx = x - Math.floor(x);
      const fy = y - Math.floor(y);
      const sx = fx * fx * (3 - 2 * fx);
      const sy = fy * fy * (3 - 2 * fy);
      const n00 = grid[y0 * gridSize + x0];
      const n10 = grid[y0 * gridSize + x1];
      const n01 = grid[y1 * gridSize + x0];
      const n11 = grid[y1 * gridSize + x1];
      const nx0 = n00 + (n10 - n00) * sx;
      const nx1 = n01 + (n11 - n01) * sx;
      return nx0 + (nx1 - nx0) * sy;
    };

    return (u, v, octaves = 4, baseFreq = 8) => {
      let sum = 0;
      let amp = 0.5;
      let norm = 0;
      let freq = baseFreq;
      for (let i = 0; i < octaves; i++) {
        sum += sample(u, v, Math.min(freq, gridSize)) * amp;
        norm += amp;
        amp *= 0.5;
        freq *= 2;
      }
      return sum / (norm || 1);
    };
  }

  function buildNormalCanvasFromHeight(heights, w, h, strength) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(w, h);
    const d = img.data;
    for (let y = 0; y < h; y++) {
      const ym = (y - 1 + h) % h;
      const yp = (y + 1) % h;
      for (let x = 0; x < w; x++) {
        const xm = (x - 1 + w) % w;
        const xp = (x + 1) % w;
        const tl = heights[ym * w + xm];
        const t = heights[ym * w + x];
        const tr = heights[ym * w + xp];
        const l = heights[y * w + xm];
        const r = heights[y * w + xp];
        const bl = heights[yp * w + xm];
        const b = heights[yp * w + x];
        const br = heights[yp * w + xp];
        const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
        const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
        const inv = 1 / Math.hypot(dx, dy, 1);
        const idx = (y * w + x) * 4;
        d[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
        d[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
        d[idx + 2] = Math.round((inv * 0.5 + 0.5) * 255);
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  function applySmoothTexSettings(tex, maxAniso, isColor, repeatX, repeatY) {
    if (!tex) return;
    tex.colorSpace = isColor ? 'srgb' : '';
    tex.wrapS = 1000; // THREE.RepeatWrapping
    tex.wrapT = 1000; // THREE.RepeatWrapping
    tex.minFilter = 1008; // THREE.LinearMipmapLinearFilter
    tex.magFilter = 1006; // THREE.LinearFilter
    tex.generateMipmaps = true;
    tex.anisotropy = maxAniso;
    if (repeatX !== undefined && repeatY !== undefined && tex.repeat?.set) {
      tex.repeat.set(repeatX, repeatY);
    }
    if (tex.source) tex.source.needsUpdate = true;
    tex.needsUpdate = true;
  }

  // Realistic Motorsport Asphalt Generator (1024x1024 smooth aggregate + rubber racing groove + soft seams)
  function upgradeAsphaltTextures(eng) {
    const tex = eng?.textures;
    if (!tex || !tex.asphaltMap || tex.__apexAsphaltUpgraded) return;
    // Preserve procedural asphalt generated directly by the main engine (avoid heavy double regeneration!)
    if (tex.asphaltMap.__apexEngineAsphaltV2 || (tex.asphaltMap.image?.width || 0) >= 512) {
      tex.__apexAsphaltUpgraded = true;
      return;
    }
    tex.__apexAsphaltUpgraded = true;

    const maxAniso = Math.min(eng.renderer?.capabilities?.getMaxAnisotropy?.() || 8, 16);
    const SIZE = 1024;

    const colC = document.createElement('canvas');
    colC.width = SIZE;
    colC.height = SIZE;
    const colCtx = colC.getContext('2d');

    const roughC = document.createElement('canvas');
    roughC.width = SIZE;
    roughC.height = SIZE;
    const roughCtx = roughC.getContext('2d');

    const colImg = colCtx.createImageData(SIZE, SIZE);
    const roughImg = roughCtx.createImageData(SIZE, SIZE);
    const cd = colImg.data;
    const rd = roughImg.data;
    const heights = new Float32Array(SIZE * SIZE);

    const fbmMacro = createTileableNoise(19403, 16);
    const fbmMid = createTileableNoise(31121, 64);
    const fbmFine = createTileableNoise(57217, 128);
    const fbmMicro = createTileableNoise(88173, 256);

    for (let y = 0; y < SIZE; y++) {
      const v = y / SIZE;
      for (let x = 0; x < SIZE; x++) {
        const u = x / SIZE;

        // Smooth multi-scale aggregate height (no white-noise spikes!)
        const macro = fbmMacro(u, v, 3, 4);        // large weathering patches
        const mid = fbmMid(u, v, 3, 18);           // subtle paving streaks
        const fine = fbmFine(u, v, 2, 64);         // bitumen grain
        const micro = fbmMicro(u, v, 2, 160);      // fine crushed stone

        // Organic tire-rubber racing groove (soft feathered bands, no hard vertical bars)
        const trackWarp = (macro - 0.5) * 0.032;
        const leftGroove = Math.exp(-Math.pow((u - (0.31 + trackWarp)) / 0.13, 2));
        const rightGroove = Math.exp(-Math.pow((u - (0.69 + trackWarp)) / 0.13, 2));
        const centerBand = Math.exp(-Math.pow((u - 0.5) / 0.24, 2)) * 0.32;
        const rubber = Math.min(1, (leftGroove + rightGroove) * 0.62 + centerBand);

        // Mild shoulder dust fading smoothly toward edges
        const edgeDist = Math.abs(u - 0.5) * 2;
        const shoulder = Math.pow(Math.max(0, (edgeDist - 0.78) / 0.22), 1.6);

        // Base realistic cool-charcoal asphalt color (around RGB 64..86, darker 46..58 in rubber line)
        const aggregate = (fine - 0.5) * 14 + (micro - 0.5) * 10;
        const patch = (macro - 0.5) * 13 + (mid - 0.5) * 7;
        const luma = 73 + patch + aggregate - rubber * 16 + shoulder * 15;

        const rCol = Math.max(28, Math.min(138, Math.round(luma - 0.5 + shoulder * 5)));
        const gCol = Math.max(30, Math.min(140, Math.round(luma + 0.5 + shoulder * 3.5)));
        const bCol = Math.max(33, Math.min(144, Math.round(luma + 3.0)));

        const i = (y * SIZE + x) * 4;
        cd[i] = rCol;
        cd[i + 1] = gCol;
        cd[i + 2] = bCol;
        cd[i + 3] = 255;

        // Smooth PBR roughness: rubbered racing line is subtly satin (0.58-0.66), shoulders matte (0.85-0.93)
        const roughVal = 228 - rubber * 62 + (fine - 0.5) * 18 + (micro - 0.5) * 10 + shoulder * 16;
        const rv = Math.max(138, Math.min(246, Math.round(roughVal)));
        rd[i] = rv;
        rd[i + 1] = rv;
        rd[i + 2] = rv;
        rd[i + 3] = 255;

        // Smooth height field for gentle realistic relief (zero harsh pixel jumps)
        heights[y * SIZE + x] = Math.max(0, Math.min(1, 0.5 + (fine - 0.5) * 0.42 + (micro - 0.5) * 0.36 + (mid - 0.5) * 0.14));
      }
    }
    colCtx.putImageData(colImg, 0, 0);
    roughCtx.putImageData(roughImg, 0, 0);

    // Subtle PRNG for anti-aliased mineral flecks, soft seams, and crisp painted track lines
    let seed = 42071;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    // Rounded crushed-stone quartz & basalt flecks (soft circles, NOT square blocks!)
    for (let i = 0; i < 6200; i++) {
      const fx = rnd() * SIZE;
      const fy = rnd() * SIZE;
      const fr = 0.55 + rnd() * 1.15;
      const light = rnd() > 0.45;
      colCtx.fillStyle = light
        ? `rgba(175, 180, 188, ${(0.08 + rnd() * 0.10).toFixed(3)})`
        : `rgba(28, 30, 34, ${(0.10 + rnd() * 0.12).toFixed(3)})`;
      colCtx.beginPath();
      colCtx.arc(fx, fy, fr, 0, Math.PI * 2);
      colCtx.fill();
    }

    // Soft feathered longitudinal tire wear wisps (subtle gradients, never hard rectangles)
    for (let i = 0; i < 18; i++) {
      const laneCenter = (rnd() < 0.5 ? 0.31 : 0.69) + (rnd() - 0.5) * 0.14;
      const x0 = laneCenter * SIZE;
      const w = 16 + rnd() * 34;
      const g = colCtx.createLinearGradient(x0 - w, 0, x0 + w, 0);
      const a = (0.03 + rnd() * 0.04).toFixed(3);
      g.addColorStop(0, 'rgba(18,20,24,0)');
      g.addColorStop(0.5, `rgba(18,20,24,${a})`);
      g.addColorStop(1, 'rgba(18,20,24,0)');
      colCtx.fillStyle = g;
      colCtx.fillRect(x0 - w, 0, w * 2, SIZE);
    }

    // Subtle transverse paving joint seams (hairline soft dark lines)
    for (const sy of [256, 768]) {
      const g = colCtx.createLinearGradient(0, sy - 5, 0, sy + 5);
      g.addColorStop(0, 'rgba(20,22,26,0)');
      g.addColorStop(0.5, 'rgba(20,22,26,0.16)');
      g.addColorStop(1, 'rgba(20,22,26,0)');
      colCtx.fillStyle = g;
      colCtx.fillRect(0, sy - 5, SIZE, 10);
    }

    // Subtle sealed asphalt micro-cracks (organic tapered strokes)
    colCtx.lineCap = 'round';
    colCtx.lineJoin = 'round';
    for (let c = 0; c < 4; c++) {
      let cx = 140 + rnd() * (SIZE - 280);
      let cy = rnd() * SIZE;
      colCtx.strokeStyle = 'rgba(22, 24, 28, 0.24)';
      colCtx.lineWidth = 1.4;
      colCtx.beginPath();
      colCtx.moveTo(cx, cy);
      for (let s = 0; s < 14; s++) {
        cx += (rnd() - 0.5) * 34;
        cy += 14 + rnd() * 20;
        colCtx.lineTo(cx, cy);
      }
      colCtx.stroke();
    }

    // Crisp anti-aliased painted white track edge lines with slight natural rubber wear
    for (const lx of [22, SIZE - 42]) {
      const lineGrad = colCtx.createLinearGradient(lx, 0, lx + 20, 0);
      lineGrad.addColorStop(0, 'rgba(232,236,242,0.0)');
      lineGrad.addColorStop(0.12, 'rgba(232,236,242,0.92)');
      lineGrad.addColorStop(0.88, 'rgba(232,236,242,0.92)');
      lineGrad.addColorStop(1, 'rgba(232,236,242,0.0)');
      colCtx.fillStyle = lineGrad;
      colCtx.fillRect(lx, 0, 20, SIZE);
    }
    // Delicate brushed edge wear along the white line
    for (let i = 0; i < 420; i++) {
      const sideX = rnd() < 0.5 ? 20 + rnd() * 22 : SIZE - 42 + rnd() * 22;
      colCtx.fillStyle = `rgba(60,64,72,${(0.10 + rnd() * 0.14).toFixed(3)})`;
      colCtx.beginPath();
      colCtx.arc(sideX, rnd() * SIZE, 0.8 + rnd() * 1.8, 0, Math.PI * 2);
      colCtx.fill();
    }

    // Mild physical Sobel normal map (0.92 instead of old harsh 3.4!)
    const normC = buildNormalCanvasFromHeight(heights, SIZE, SIZE, 0.92);

    tex.asphaltMap.image = colC;
    applySmoothTexSettings(tex.asphaltMap, maxAniso, true);
    if (tex.asphaltNormal) {
      tex.asphaltNormal.image = normC;
      applySmoothTexSettings(tex.asphaltNormal, maxAniso, false);
    }
    if (tex.asphaltRoughness) {
      tex.asphaltRoughness.image = roughC;
      applySmoothTexSettings(tex.asphaltRoughness, maxAniso, false);
    }

    // Smooth existing kerb / grass / gravel texture filtering too
    for (const [key, isCol] of [
      ['kerbMap', true], ['kerbNormal', false],
      ['grassMap', true], ['grassNormal', false],
      ['gravelMap', true], ['gravelNormal', false],
      ['concreteMap', true], ['concreteNormal', false],
    ]) {
      if (tex[key]) applySmoothTexSettings(tex[key], maxAniso, isCol);
    }
  }

  // Color helpers for generating layered contour racing stripes inspired by the user's reference kart
  function hexToRgbObj(c) {
    if (c && typeof c === 'object' && typeof c.r === 'number') {
      return { r: Math.round(c.r * 255), g: Math.round(c.g * 255), b: Math.round(c.b * 255) };
    }
    const hex = String(c || '#199ca3').replace('#', '');
    const full = hex.length === 3 ? hex.split('').map((ch) => ch + ch).join('') : hex.padEnd(6, '0').slice(0, 6);
    const n = parseInt(full, 16) || 0x199ca3;
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function shadeRgb(rgb, factor, lift = 0) {
    const r = Math.max(0, Math.min(255, Math.round(rgb.r * factor + lift)));
    const g = Math.max(0, Math.min(255, Math.round(rgb.g * factor + lift)));
    const b = Math.max(0, Math.min(255, Math.round(rgb.b * factor + lift)));
    return `rgb(${r},${g},${b})`;
  }

  function createKartBodyStripeCanvas(primaryRgb, accentRgb) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    // Layered contour racing stripes matching the sleek stepped teal look in the reference render
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0.0, shadeRgb(primaryRgb, 0.72, 10));
    grad.addColorStop(0.14, shadeRgb(primaryRgb, 1.0, 26));
    grad.addColorStop(0.24, shadeRgb(primaryRgb, 1.08, 62)); // crisp highlight crest band
    grad.addColorStop(0.32, shadeRgb(primaryRgb, 0.96, 8));
    grad.addColorStop(0.55, shadeRgb(primaryRgb, 0.85, 0));
    grad.addColorStop(0.68, shadeRgb(primaryRgb, 1.02, 34));
    grad.addColorStop(0.76, shadeRgb(primaryRgb, 0.62, 0));
    grad.addColorStop(1.0, shadeRgb(primaryRgb, 0.42, 0));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle crisp pinstripe accent along upper crease
    ctx.fillStyle = shadeRgb(primaryRgb, 1.15, 78);
    ctx.fillRect(0, 118, 512, 14);
    ctx.fillStyle = shadeRgb(accentRgb, 1.0, 12);
    ctx.globalAlpha = 0.22;
    ctx.fillRect(0, 134, 512, 6);
    ctx.globalAlpha = 1.0;

    // Fine carbon-shadow lower skirt line
    ctx.fillStyle = 'rgba(10,16,22,0.45)';
    ctx.fillRect(0, 442, 512, 70);
    return c;
  }

  function formatSuitTeamLines(teamName) {
    const raw = String(teamName || '').trim().toUpperCase();
    if (!raw) return ['APEX'];
    // Clean redundant generic prefixes for punchier motorsport readability
    const clean = raw
      .replace(/^ESCUDER[IÍ]A\s+/i, '')
      .replace(/\s+JUNIOR\s+TEAM$/i, ' JR TEAM')
      .replace(/\s+JUNIOR\s+ACADEMY$/i, ' JR ACADEMY')
      .replace(/\s+CARBON\s+WORKS\s+F1$/i, ' WORKS F1')
      .trim();
    const words = clean.split(/\s+/).filter(Boolean);
    if (words.length <= 1) return [clean];
    if (clean.length <= 12) return [clean];
    let bestSplit = 1;
    let bestDiff = Infinity;
    for (let i = 1; i < words.length; i++) {
      const l1 = words.slice(0, i).join(' ').length;
      const l2 = words.slice(i).join(' ').length;
      const diff = Math.abs(l1 - l2);
      if (diff <= bestDiff) {
        bestDiff = diff;
        bestSplit = i;
      }
    }
    return [words.slice(0, bestSplit).join(' '), words.slice(bestSplit).join(' ')];
  }

  function drawRoundedRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function createTeamSuitPatchCanvas(teamName, suitRgb, accentRgb, isBack, kartNumber) {
    const W = 512;
    const H = isBack ? 256 : 160;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, W, H);

    const lum = 0.299 * suitRgb.r + 0.587 * suitRgb.g + 0.114 * suitRgb.b;
    const isLightSuit = lum > 175;
    const panelBg = isLightSuit ? 'rgba(11, 17, 32, 0.94)' : 'rgba(248, 250, 252, 0.95)';
    const textCol = isLightSuit ? '#f8fafc' : '#0f172a';
    const subCol = isLightSuit ? '#cbd5e1' : '#334155';
    const barCol = accentRgb
      ? shadeRgb(accentRgb, 1.0, 0)
      : (isLightSuit ? '#facc15' : '#dc2626');

    const padX = isBack ? 18 : 16;
    const padY = isBack ? 16 : 14;
    const pw = W - padX * 2;
    const ph = H - padY * 2;

    // Stitched motorsport patch panel with sharp high-contrast backing
    drawRoundedRectPath(ctx, padX, padY, pw, ph, isBack ? 22 : 16);
    ctx.fillStyle = panelBg;
    ctx.fill();
    ctx.lineWidth = isBack ? 6 : 5;
    ctx.strokeStyle = isLightSuit ? 'rgba(248,250,252,0.85)' : 'rgba(15,23,42,0.9)';
    ctx.stroke();

    // Accent racing stripe bars top & bottom
    ctx.fillStyle = barCol;
    ctx.fillRect(padX + 20, padY + (isBack ? 14 : 10), pw - 40, isBack ? 10 : 7);
    ctx.fillRect(padX + 20, padY + ph - (isBack ? 24 : 17), pw - 40, isBack ? 10 : 7);

    const lines = formatSuitTeamLines(teamName);
    const maxTextW = pw - 52;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (isBack) {
      // Subtle top eyebrow with dorsal number
      const numLabel = kartNumber ? ` · #${String(kartNumber).padStart(2, '0')}` : '';
      ctx.fillStyle = subCol;
      ctx.font = '700 22px "Chakra Petch", sans-serif';
      ctx.fillText(`ESCUDERÍA${numLabel}`, W / 2, padY + 46, maxTextW);

      ctx.fillStyle = textCol;
      if (lines.length === 1) {
        let fSize = 68;
        ctx.font = `italic 800 ${fSize}px "Chakra Petch", sans-serif`;
        while (fSize > 34 && ctx.measureText(lines[0]).width > maxTextW) {
          fSize -= 2;
          ctx.font = `italic 800 ${fSize}px "Chakra Petch", sans-serif`;
        }
        ctx.fillText(lines[0], W / 2, padY + ph * 0.57, maxTextW);
      } else {
        let fSize = 54;
        ctx.font = `italic 800 ${fSize}px "Chakra Petch", sans-serif`;
        while (
          fSize > 28 &&
          (ctx.measureText(lines[0]).width > maxTextW || ctx.measureText(lines[1]).width > maxTextW)
        ) {
          fSize -= 2;
          ctx.font = `italic 800 ${fSize}px "Chakra Petch", sans-serif`;
        }
        ctx.fillText(lines[0], W / 2, padY + ph * 0.48, maxTextW);
        ctx.fillText(lines[1], W / 2, padY + ph * 0.72, maxTextW);
      }
    } else {
      ctx.fillStyle = textCol;
      if (lines.length === 1) {
        let fSize = 52;
        ctx.font = `italic 800 ${fSize}px "Chakra Petch", sans-serif`;
        while (fSize > 26 && ctx.measureText(lines[0]).width > maxTextW) {
          fSize -= 2;
          ctx.font = `italic 800 ${fSize}px "Chakra Petch", sans-serif`;
        }
        ctx.fillText(lines[0], W / 2, H / 2, maxTextW);
      } else {
        let fSize = 40;
        ctx.font = `italic 800 ${fSize}px "Chakra Petch", sans-serif`;
        while (
          fSize > 22 &&
          (ctx.measureText(lines[0]).width > maxTextW || ctx.measureText(lines[1]).width > maxTextW)
        ) {
          fSize -= 2;
          ctx.font = `italic 800 ${fSize}px "Chakra Petch", sans-serif`;
        }
        ctx.fillText(lines[0], W / 2, H * 0.39, maxTextW);
        ctx.fillText(lines[1], W / 2, H * 0.65, maxTextW);
      }
    }
    return c;
  }

  function buildTorsoPatchGeo(THREE, isBack) {
    // Exact torso profile matched to getSharedRealisticDriverGeos().torsoPts, scaled (1.14, 1.0, 0.80)
    const profile = [
      [0.255, 0.146],
      [0.315, 0.160],
      [0.362, 0.152],
      [0.395, 0.112],
    ];
    const sampleR = (y) => {
      if (y <= profile[0][0]) return profile[0][1];
      for (let i = 0; i < profile.length - 1; i++) {
        const [y0, r0] = profile[i];
        const [y1, r1] = profile[i + 1];
        if (y <= y1) {
          const t = (y - y0) / (y1 - y0);
          return r0 + (r1 - r0) * t;
        }
      }
      return profile[profile.length - 1][1];
    };

    const yMin = isBack ? 0.286 : 0.264;
    const yMax = isBack ? 0.382 : 0.342;
    const centerTheta = isBack ? Math.PI : 0;
    const halfArc = isBack ? 0.66 : 0.56;
    const radOffset = isBack ? 0.0075 : 0.011;
    const sx = 1.14;
    const sz = 0.80;
    const rows = 8;
    const cols = 16;

    const positions = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= rows; i++) {
      const v = i / rows;
      const y = yMin + (yMax - yMin) * v;
      const r = sampleR(y) + radOffset;
      for (let j = 0; j <= cols; j++) {
        const u = j / cols;
        const theta = centerTheta - halfArc + halfArc * 2 * u;
        positions.push(r * Math.sin(theta) * sx, y, r * Math.cos(theta) * sz);
        uvs.push(u, v);
      }
    }

    const stride = cols + 1;
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const a = i * stride + j;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        // Outward-facing winding: (dP/dtheta) x (dP/dy) = outward radial normal
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function createRacingSuitCanvas(primaryRgb, accentRgb, teamName) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    const lum = 0.299 * primaryRgb.r + 0.587 * primaryRgb.g + 0.114 * primaryRgb.b;
    const isLight = lum > 195;

    ctx.fillStyle = shadeRgb(primaryRgb, isLight ? 0.99 : 1.0, 0);
    ctx.fillRect(0, 0, 512, 512);

    // Subtle FIA-style quilted horizontal stitching
    ctx.fillStyle = isLight ? 'rgba(15,23,42,0.065)' : 'rgba(255,255,255,0.055)';
    for (let y = 0; y < 512; y += 22) ctx.fillRect(0, y, 512, 2);

    // Tonal side panels + crisp vertical racing stripes (wrap around flanks of LatheGeometry)
    const stripeCol = isLight ? 'rgba(15,23,42,0.82)' : 'rgba(248,250,252,0.88)';
    const panelShade = isLight ? 'rgba(15,23,42,0.10)' : 'rgba(0,0,0,0.18)';
    // Side panels centered around u = 0.25 (128) and u = 0.75 (384)
    ctx.fillStyle = panelShade;
    ctx.fillRect(92, 0, 72, 512);
    ctx.fillRect(348, 0, 72, 512);
    ctx.fillStyle = stripeCol;
    ctx.fillRect(102, 0, 10, 512);
    ctx.fillRect(144, 0, 6, 512);
    ctx.fillRect(362, 0, 6, 512);
    ctx.fillRect(400, 0, 10, 512);

    // Center accent line if provided (muted so suit color stays dominant)
    if (accentRgb) {
      ctx.globalAlpha = 0.42;
      ctx.fillStyle = shadeRgb(accentRgb, 1.0, 0);
      ctx.fillRect(114, 0, 10, 512);
      ctx.fillRect(388, 0, 10, 512);
      ctx.globalAlpha = 1.0;
    }

    // Center front zipper seam (u = 0.5 / 256 -> aligned to +Z front on LatheGeometry)
    ctx.fillStyle = 'rgba(15,23,42,0.78)';
    ctx.fillRect(252, 0, 8, 512);
    ctx.fillStyle = 'rgba(226,232,240,0.82)';
    for (let y = 10; y < 500; y += 8) {
      ctx.fillRect(254, y, 4, 3);
    }

    // Waist seam & subtle chest yoke
    ctx.fillStyle = isLight ? 'rgba(15,23,42,0.22)' : 'rgba(255,255,255,0.22)';
    ctx.fillRect(0, 72, 512, 4);
    ctx.fillRect(0, 382, 512, 4);

    // Compact chest badge (shows signed team short name when player, APEX otherwise)
    const shortLines = formatSuitTeamLines(teamName);
    const shortLabel = shortLines[0].slice(0, 12);
    ctx.fillStyle = isLight ? '#0f172a' : 'rgba(248,250,252,0.94)';
    ctx.fillRect(272, 146, 86, 24);
    ctx.fillStyle = isLight ? '#f8fafc' : '#0f172a';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(shortLabel, 315, 158, 78);
    return c;
  }

  function createAeroHelmetCanvas(primaryRgb, accentRgb) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d');
    const lum = 0.299 * primaryRgb.r + 0.587 * primaryRgb.g + 0.114 * primaryRgb.b;
    const isLight = lum > 195;

    // Pure dominant helmet shell color (vivid white when #f8fafc is selected)
    ctx.fillStyle = shadeRgb(primaryRgb, 1.0, 0);
    ctx.fillRect(0, 0, 512, 256);

    // Subtle glossy crown shading (gentle enough so white stays crisp white!)
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, 'rgba(255,255,255,0.22)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.0)');
    g.addColorStop(1, isLight ? 'rgba(15,23,42,0.10)' : 'rgba(0,0,0,0.20)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);

    // Clean sweeping motorsport pinstripe along helmet sides
    const pinCol = isLight ? 'rgba(30,41,59,0.55)' : 'rgba(248,250,252,0.42)';
    ctx.strokeStyle = pinCol;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 108);
    ctx.quadraticCurveTo(256, 86, 512, 108);
    ctx.stroke();
    if (accentRgb && !isLight) {
      ctx.globalAlpha = 0.34;
      ctx.strokeStyle = shadeRgb(accentRgb, 1.0, 0);
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, 114);
      ctx.quadraticCurveTo(256, 92, 512, 114);
      ctx.stroke();
      ctx.globalAlpha = 1.0;
    }

    // Thin lower neck rubber seal
    ctx.fillStyle = isLight ? 'rgba(15,23,42,0.78)' : '#0f172a';
    ctx.fillRect(0, 234, 512, 22);
    return c;
  }

  function createDetailedTireSidewallCanvas() {
    const SIZE = 512;
    const c = document.createElement('canvas');
    c.width = SIZE;
    c.height = SIZE;
    const ctx = c.getContext('2d');
    const cx = SIZE / 2;
    const cy = SIZE / 2;

    // Deep natural rubber base with subtle molded radial sheen
    const bg = ctx.createRadialGradient(cx, cy, SIZE * 0.24, cx, cy, SIZE * 0.5);
    bg.addColorStop(0, '#131519');
    bg.addColorStop(0.55, '#1d2026');
    bg.addColorStop(0.84, '#181a1f');
    bg.addColorStop(1, '#101216');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, SIZE, SIZE);

    // Molded sidewall concentric ribs
    for (const r of [SIZE * 0.30, SIZE * 0.32, SIZE * 0.445, SIZE * 0.465]) {
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Crisp curved white racing tire lettering (APEX RACING) opposite sides
    const drawArcText = (text, startAngle, radius) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.font = 'bold 26px "Chakra Petch", sans-serif';
      ctx.fillStyle = '#e5e9f0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const step = 0.145;
      let a = startAngle - ((text.length - 1) * step) / 2;
      for (const ch of text) {
        ctx.save();
        ctx.rotate(a);
        ctx.translate(0, -radius);
        ctx.fillText(ch, 0, 0);
        ctx.restore();
        a += step;
      }
      ctx.restore();
    };
    drawArcText('APEX RACING', 0, SIZE * 0.388);
    drawArcText('APEX RACING', Math.PI, SIZE * 0.388);
    // Subtle small side spec markers
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#cbd5e1';
    for (const ang of [Math.PI * 0.5, Math.PI * 1.5]) {
      ctx.save();
      ctx.rotate(ang);
      ctx.fillRect(-10, -SIZE * 0.394, 20, 6);
      ctx.restore();
    }
    ctx.restore();
    return c;
  }

  function createGroovedTireTreadCanvas() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#1d2025';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle matte road-dust sheen across center contact patch
    const g = ctx.createLinearGradient(0, 0, 512, 0);
    g.addColorStop(0, '#14161a');
    g.addColorStop(0.22, '#24272d');
    g.addColorStop(0.5, '#282c33');
    g.addColorStop(0.78, '#24272d');
    g.addColorStop(1, '#14161a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    // 4 crisp circumferential rain/tread grooves like the reference slick/sport kart tire
    for (const gx of [96, 198, 314, 416]) {
      ctx.fillStyle = '#090a0c';
      ctx.fillRect(gx - 9, 0, 18, 512);
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.fillRect(gx + 9, 0, 2, 512);
    }
    // Fine diagonal shoulder sipes
    ctx.strokeStyle = 'rgba(8,9,11,0.72)';
    ctx.lineWidth = 4;
    for (let y = -64; y < 576; y += 34) {
      ctx.beginPath();
      ctx.moveTo(10, y);
      ctx.lineTo(86, y + 18);
      ctx.moveTo(502, y);
      ctx.lineTo(426, y + 18);
      ctx.stroke();
    }
    return c;
  }

  // Shared geometry helpers borrowing live Three.js BufferGeometry & Float32BufferAttribute constructors
  function getThreeCtors(eng) {
    if (eng.__apexThreeCtors) return eng.__apexThreeCtors;
    let MeshCtor = null;
    let GroupCtor = null;
    let RawBufGeo = null;
    let FloatAttr = null;
    let StdMat = null;
    let PhysMat = null;
    let TexCtor = eng.textures?.asphaltMap?.constructor || null;
    let Vec2Ctor = null;
    let ColorCtor = null;

    eng.scene?.traverse((obj) => {
      if (!GroupCtor && obj.type === 'Group') GroupCtor = obj.constructor;
      if (!MeshCtor && obj.isMesh) MeshCtor = obj.constructor;
      if (obj.isMesh && obj.geometry) {
        if (!RawBufGeo && obj.geometry.type === 'BufferGeometry') RawBufGeo = obj.geometry.constructor;
        if (!FloatAttr && obj.geometry.attributes?.position) FloatAttr = obj.geometry.attributes.position.constructor;
      }
      const mats = obj.material ? (Array.isArray(obj.material) ? obj.material : [obj.material]) : [];
      for (const m of mats) {
        if (!m) continue;
        if (!PhysMat && m.isMeshPhysicalMaterial) PhysMat = m.constructor;
        if (!StdMat && m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial) StdMat = m.constructor;
        if (!Vec2Ctor && m.normalScale?.set) Vec2Ctor = m.normalScale.constructor;
        if (!ColorCtor && m.color?.isColor) ColorCtor = m.color.constructor;
      }
    });

    if (!MeshCtor || !GroupCtor || !RawBufGeo || !FloatAttr || !StdMat || !TexCtor) return null;
    const ctors = {
      Mesh: MeshCtor,
      Group: GroupCtor,
      BufferGeometry: RawBufGeo,
      FloatAttr,
      StdMat,
      PhysMat: PhysMat || StdMat,
      CanvasTexture: TexCtor,
      Vec2: Vec2Ctor,
      Color: ColorCtor,
    };
    eng.__apexThreeCtors = ctors;
    return ctors;
  }

  function makeGeoFromBuffers(ctors, pos, uvs, idx) {
    const g = new ctors.BufferGeometry();
    g.setAttribute('position', new ctors.FloatAttr(pos, 3));
    g.setAttribute('uv', new ctors.FloatAttr(uvs, 2));
    if (idx && idx.length) g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  function pushQuad(pos, uvs, idx, a, b, c, d, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    const base = pos.length / 3;
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
    uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  // Build closed sculpted lofted bodywork from cross-section rings (each ring has matching vertex count)
  function makeLoftGeo(ctors, rings, capEnds = true, uvByHeight = false) {
    const pos = [];
    const uvs = [];
    const idx = [];
    const nR = rings.length;
    const nP = rings[0].pts.length;
    let minY = Infinity, maxY = -Infinity;
    if (uvByHeight) {
      for (const ring of rings) {
        for (const pt of ring.pts) {
          if (pt[1] < minY) minY = pt[1];
          if (pt[1] > maxY) maxY = pt[1];
        }
      }
    }
    const spanY = Math.max(0.001, maxY - minY);
    const vOf = (pt, fallback) => uvByHeight ? ((pt[1] - minY) / spanY) : fallback;
    for (let r = 0; r < nR - 1; r++) {
      const r0 = rings[r];
      const r1 = rings[r + 1];
      const fb0 = r / (nR - 1);
      const fb1 = (r + 1) / (nR - 1);
      for (let p = 0; p < nP; p++) {
        const pn = (p + 1) % nP;
        const a = r0.pts[p], b = r0.pts[pn], c = r1.pts[pn], d = r1.pts[p];
        const base = pos.length / 3;
        pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
        if (uvByHeight) {
          uvs.push(fb0, vOf(a, fb0), fb0, vOf(b, fb0), fb1, vOf(c, fb1), fb1, vOf(d, fb1));
        } else {
          const u0 = p / nP, u1 = (p + 1) / nP;
          uvs.push(u0, fb0, u1, fb0, u1, fb1, u0, fb1);
        }
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    if (capEnds && nP >= 3) {
      const cap = (ring, flip) => {
        const c = [0, 0, 0];
        for (const pt of ring.pts) { c[0] += pt[0]; c[1] += pt[1]; c[2] += pt[2]; }
        c[0] /= nP; c[1] /= nP; c[2] /= nP;
        const ci = pos.length / 3;
        pos.push(c[0], c[1], c[2]);
        uvs.push(0.5, 0.5);
        for (let p = 0; p < nP; p++) {
          const pn = (p + 1) % nP;
          const a = ring.pts[p];
          const b = ring.pts[pn];
          const ai = pos.length / 3;
          pos.push(a[0], a[1], a[2], b[0], b[1], b[2]);
          uvs.push(0, 0, 1, 0);
          if (flip) idx.push(ci, ai + 1, ai);
          else idx.push(ci, ai, ai + 1);
        }
      };
      cap(rings[0], true);
      cap(rings[nR - 1], false);
    }
    return makeGeoFromBuffers(ctors, pos, uvs, idx);
  }

  function makeBoxGeoCustom(ctors, w, h, d, cx = 0, cy = 0, cz = 0) {
    const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
    const x0 = cx - hw, x1 = cx + hw;
    const y0 = cy - hh, y1 = cy + hh;
    const z0 = cz - hd, z1 = cz + hd;
    const pos = [], uvs = [], idx = [];
    pushQuad(pos, uvs, idx, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); // +Z
    pushQuad(pos, uvs, idx, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]); // -Z
    pushQuad(pos, uvs, idx, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); // +X
    pushQuad(pos, uvs, idx, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]); // -X
    pushQuad(pos, uvs, idx, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]); // +Y
    pushQuad(pos, uvs, idx, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]); // -Y
    return makeGeoFromBuffers(ctors, pos, uvs, idx);
  }

  // Cylinder along X axis (for wheels, axles, rims) or arbitrary segment
  function makeCylinderAlongX(ctors, rOut, rIn, width, segs = 28, caps = true) {
    const hw = width * 0.5;
    const pos = [], uvs = [], idx = [];
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const v0 = i / segs, v1 = (i + 1) / segs;
      pushQuad(pos, uvs, idx,
        [-hw, s0 * rOut, c0 * rOut],
        [hw, s0 * rOut, c0 * rOut],
        [hw, s1 * rOut, c1 * rOut],
        [-hw, s1 * rOut, c1 * rOut],
        0, v0, 1, v1
      );
      if (caps) {
        if (rIn > 0) {
          // Outer & inner flat sidewall rings
          pushQuad(pos, uvs, idx,
            [hw, s0 * rIn, c0 * rIn], [hw, s0 * rOut, c0 * rOut],
            [hw, s1 * rOut, c1 * rOut], [hw, s1 * rIn, c1 * rIn],
            0.5 + c0 * (rIn / (rOut * 2)), 0.5 + s0 * (rIn / (rOut * 2)),
            0.5 + c1 * 0.5, 0.5 + s1 * 0.5
          );
          pushQuad(pos, uvs, idx,
            [-hw, s0 * rOut, c0 * rOut], [-hw, s0 * rIn, c0 * rIn],
            [-hw, s1 * rIn, c1 * rIn], [-hw, s1 * rOut, c1 * rOut],
            0.5 + c0 * 0.5, 0.5 + s0 * 0.5,
            0.5 + c1 * (rIn / (rOut * 2)), 0.5 + s1 * (rIn / (rOut * 2))
          );
          // Inner barrel
          pushQuad(pos, uvs, idx,
            [hw, s0 * rIn, c0 * rIn], [-hw, s0 * rIn, c0 * rIn],
            [-hw, s1 * rIn, c1 * rIn], [hw, s1 * rIn, c1 * rIn],
            0, v0, 1, v1
          );
        } else {
          const ciR = pos.length / 3;
          pos.push(hw, 0, 0); uvs.push(0.5, 0.5);
          const arR = pos.length / 3;
          pos.push(hw, s0 * rOut, c0 * rOut, hw, s1 * rOut, c1 * rOut);
          uvs.push(0.5 + c0 * 0.5, 0.5 + s0 * 0.5, 0.5 + c1 * 0.5, 0.5 + s1 * 0.5);
          idx.push(ciR, arR + 1, arR);

          const ciL = pos.length / 3;
          pos.push(-hw, 0, 0); uvs.push(0.5, 0.5);
          const arL = pos.length / 3;
          pos.push(-hw, s0 * rOut, c0 * rOut, -hw, s1 * rOut, c1 * rOut);
          uvs.push(0.5 + c0 * 0.5, 0.5 + s0 * 0.5, 0.5 + c1 * 0.5, 0.5 + s1 * 0.5);
          idx.push(ciL, arL, arL + 1);
        }
      }
    }
    return makeGeoFromBuffers(ctors, pos, uvs, idx);
  }

  function makeSidewallDiscGeo(ctors, rIn, rOut, segs = 32) {
    const pos = [], uvs = [], idx = [];
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const riN = (rIn / rOut) * 0.49;
      const roN = 0.49;
      const b = pos.length / 3;
      pos.push(0, s0 * rIn, c0 * rIn, 0, s0 * rOut, c0 * rOut, 0, s1 * rOut, c1 * rOut, 0, s1 * rIn, c1 * rIn);
      uvs.push(
        0.5 + c0 * riN, 0.5 + s0 * riN,
        0.5 + c0 * roN, 0.5 + s0 * roN,
        0.5 + c1 * roN, 0.5 + s1 * roN,
        0.5 + c1 * riN, 0.5 + s1 * riN
      );
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    return makeGeoFromBuffers(ctors, pos, uvs, idx);
  }

  function makeTubeSegmentsGeo(ctors, points, radius = 0.015, radialSegs = 8) {
    const pos = [], uvs = [], idx = [];
    for (let s = 0; s < points.length - 1; s++) {
      const p0 = points[s];
      const p1 = points[s + 1];
      const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
      const len = Math.hypot(dx, dy, dz) || 1;
      const tx = dx / len, ty = dy / len, tz = dz / len;
      // Arbitrary perpendicular basis
      const upX = Math.abs(ty) < 0.9 ? 0 : 1;
      const upY = Math.abs(ty) < 0.9 ? 1 : 0;
      const upZ = 0;
      let bx = ty * upZ - tz * upY, by = tz * upX - tx * upZ, bz = tx * upY - ty * upX;
      const bl = Math.hypot(bx, by, bz) || 1;
      bx /= bl; by /= bl; bz /= bl;
      const nx = by * tz - bz * ty, ny = bz * tx - bx * tz, nz = bx * ty - by * tx;

      const base = pos.length / 3;
      for (let i = 0; i <= radialSegs; i++) {
        const a = (i / radialSegs) * Math.PI * 2;
        const ca = Math.cos(a) * radius, sa = Math.sin(a) * radius;
        const ox = bx * ca + nx * sa, oy = by * ca + ny * sa, oz = bz * ca + nz * sa;
        pos.push(p0[0] + ox, p0[1] + oy, p0[2] + oz);
        uvs.push(i / radialSegs, 0);
        pos.push(p1[0] + ox, p1[1] + oy, p1[2] + oz);
        uvs.push(i / radialSegs, 1);
      }
      for (let i = 0; i < radialSegs; i++) {
        const k = base + i * 2;
        idx.push(k, k + 1, k + 3, k, k + 3, k + 2);
      }
    }
    return makeGeoFromBuffers(ctors, pos, uvs, idx);
  }

  // Upgrade every kart on screen to realistic sculpted bodywork, finned engine, 5-spoke wheels, white tire text & aero helmet
  function upgradeSingleKart(eng, kartEntity, ctors) {
    const visual = kartEntity?.visual;
    if (!visual || visual.__apexKartV2 || !visual.chassisTiltGroup) return;
    visual.__apexKartV2 = true;

    const maxAniso = Math.min(eng.renderer?.capabilities?.getMaxAnisotropy?.() || 8, 16);
    const tilt = visual.chassisTiltGroup;

    // Sample kart's livery colors from existing meshes (preserve each racer's distinct color!)
    let primaryRgb = { r: 28, g: 158, b: 162 }; // sleek teal default matching reference image
    let accentRgb = { r: 229, g: 214, b: 55 };  // racing yellow default
    for (const child of tilt.children) {
      const m = child?.material;
      if (m?.isMeshPhysicalMaterial && m.color && !m.map) {
        if (m.roughness <= 0.25 && child.position.y >= 0.20 && child.position.z > 0.3) {
          primaryRgb = hexToRgbObj(m.color);
          break;
        }
      }
    }
    for (const child of tilt.children) {
      const m = child?.material;
      if (m?.isMeshPhysicalMaterial && m.color && !m.map) {
        const rgb = hexToRgbObj(m.color);
        const diff = Math.abs(rgb.r - primaryRgb.r) + Math.abs(rgb.g - primaryRgb.g) + Math.abs(rgb.b - primaryRgb.b);
        if (m.roughness <= 0.26 && diff > 90 && (rgb.r + rgb.g + rgb.b) > 220) {
          accentRgb = rgb;
          break;
        }
      }
    }

    // Shared high-detail wheel & livery texture cache on eng (zero GPU leaks across races/rebuilds!)
    if (!eng.__apexWheelTex) {
      const swTex = new ctors.CanvasTexture(createDetailedTireSidewallCanvas());
      applySmoothTexSettings(swTex, maxAniso, true, 1, 1);
      swTex.wrapS = 1001; swTex.wrapT = 1001;
      const trTex = new ctors.CanvasTexture(createGroovedTireTreadCanvas());
      applySmoothTexSettings(trTex, maxAniso, true, 1, 2);
      eng.__apexWheelTex = { swTex, trTex };
    }
    if (!eng.__apexKartTexCache) eng.__apexKartTexCache = new Map();
    const isPlayerKart = Boolean(kartEntity?.state?.isPlayer);
    const playerTeamName = isPlayerKart ? getActiveSignedTeamName() : '';
    const liveryKey = `${primaryRgb.r},${primaryRgb.g},${primaryRgb.b}|${accentRgb.r},${accentRgb.g},${accentRgb.b}|${playerTeamName}`;
    let cachedLivery = eng.__apexKartTexCache.get(liveryKey);
    if (!cachedLivery) {
      const bodyTexNew = new ctors.CanvasTexture(createKartBodyStripeCanvas(primaryRgb, accentRgb));
      applySmoothTexSettings(bodyTexNew, maxAniso, true, 1, 1);
      const suitTexNew = new ctors.CanvasTexture(createRacingSuitCanvas(primaryRgb, accentRgb, playerTeamName));
      applySmoothTexSettings(suitTexNew, maxAniso, true, 1, 1);
      const helmetTexNew = new ctors.CanvasTexture(createAeroHelmetCanvas(primaryRgb, accentRgb));
      applySmoothTexSettings(helmetTexNew, maxAniso, true, 1, 1);
      cachedLivery = { bodyTex: bodyTexNew, suitTex: suitTexNew, helmetTex: helmetTexNew };
      eng.__apexKartTexCache.set(liveryKey, cachedLivery);
    }

    const bodyTex = cachedLivery.bodyTex;
    const bodyMat = new ctors.PhysMat({
      color: 0xffffff,
      map: bodyTex,
      metalness: 0.26,
      roughness: 0.24,
      clearcoat: 0.88,
      clearcoatRoughness: 0.09,
      envMapIntensity: 1.32,
      side: 2,
    });
    const bodyDarkMat = new ctors.StdMat({
      color: 0x161a21,
      metalness: 0.42,
      roughness: 0.56,
      side: 2,
    });
    const cageBlackMat = new ctors.StdMat({
      color: 0x101318,
      metalness: 0.55,
      roughness: 0.36,
      side: 2,
    });
    const engineFinMat = new ctors.StdMat({
      color: 0x7c8490,
      metalness: 0.78,
      roughness: 0.32,
      envMapIntensity: 1.55,
      side: 2,
    });
    const engineBlockMat = new ctors.StdMat({
      color: 0x262a31,
      metalness: 0.62,
      roughness: 0.46,
      side: 2,
    });
    const seatBackMat = new ctors.StdMat({
      color: 0xe6ebf0,
      metalness: 0.08,
      roughness: 0.42,
      side: 2,
    });
    const rimMat = new ctors.StdMat({
      color: 0x9aa2ad,
      metalness: 0.88,
      roughness: 0.26,
      envMapIntensity: 1.8,
      side: 2,
    });
    const rimInnerMat = new ctors.StdMat({
      color: 0x3b4048,
      metalness: 0.72,
      roughness: 0.42,
      side: 2,
    });
    const tireMat = new ctors.StdMat({
      map: eng.__apexWheelTex.trTex,
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.04,
      envMapIntensity: 0.32,
      side: 2,
    });
    const sidewallMat = new ctors.StdMat({
      map: eng.__apexWheelTex.swTex,
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.02,
      envMapIntensity: 0.28,
      side: 2,
    });

    // 1. UPGRADE ALL 4 WHEELS (slick grooved tread + white APEX lettering + concave 5-spoke grey alloy rim!)
    const wheelConfigs = [
      { r: 0.145, w: 0.145 }, // FL
      { r: 0.145, w: 0.145 }, // FR
      { r: 0.165, w: 0.23 },  // RL
      { r: 0.165, w: 0.23 },  // RR
    ];
    if (Array.isArray(visual.wheelMeshes)) {
      visual.wheelMeshes.forEach((wg, idx) => {
        if (!wg) return;
        const cfg = wheelConfigs[idx] || { r: 0.155, w: 0.18 };
        // Hide original low-detail gold wheel children cleanly
        for (const ch of wg.children) ch.visible = false;

        const rRim = cfg.r * 0.56;
        const hw = cfg.w * 0.5;

        const tread = new ctors.Mesh(makeCylinderAlongX(ctors, cfg.r, rRim * 0.96, cfg.w, 30, false), tireMat);
        tread.castShadow = true;
        wg.add(tread);

        const swGeo = makeSidewallDiscGeo(ctors, rRim * 0.96, cfg.r, 32);
        const swR = new ctors.Mesh(swGeo, sidewallMat);
        swR.position.set(hw * 0.98, 0, 0);
        const swL = new ctors.Mesh(swGeo, sidewallMat);
        swL.position.set(-hw * 0.98, 0, 0);
        wg.add(swR, swL);

        // Concave alloy rim barrel
        const barrel = new ctors.Mesh(makeCylinderAlongX(ctors, rRim, rRim * 0.80, cfg.w * 0.84, 24, true), rimMat);
        wg.add(barrel);

        // Dark recessed brake disc backing inside rim
        const hubBack = new ctors.Mesh(makeCylinderAlongX(ctors, rRim * 0.82, 0, cfg.w * 0.34, 18, true), rimInnerMat);
        wg.add(hubBack);

        // 5 crisp concave metallic alloy spokes (matching the grey 5-spoke wheels in the reference!)
        const spokeGeo = makeBoxGeoCustom(ctors, cfg.w * 0.18, rRim * 0.78, rRim * 0.24, 0, rRim * 0.42, 0);
        for (let side of [-1, 1]) {
          for (let s = 0; s < 5; s++) {
            const ang = (s / 5) * Math.PI * 2;
            const spoke = new ctors.Mesh(spokeGeo, rimMat);
            spoke.position.set(side * hw * 0.68, 0, 0);
            spoke.rotation.x = ang;
            wg.add(spoke);
          }
          // Center nut cap
          const nut = new ctors.Mesh(makeCylinderAlongX(ctors, rRim * 0.24, 0, cfg.w * 0.16, 12, true), rimInnerMat);
          nut.position.set(side * hw * 0.74, 0, 0);
          wg.add(nut);
        }
      });
    }

    // 2. HIDE OLD SIMPLE BODYWORK PRIMITIVES (preserving steering wheel, LED dash, limbs, lights, axles, exhaust flame!)
    for (const ch of tilt.children) {
      if (!ch || !ch.isMesh) continue;
      const p = ch.position;
      const m = ch.material;
      // Old wide front bumper / nose cone (z >= 0.56 and colored bodywork)
      if (m?.isMeshPhysicalMaterial && p.z > 0.50 && p.y > 0.14 && p.y < 0.45 && Math.abs(p.x) < 0.35) {
        ch.visible = false;
      }
      // Old flat side pods
      if (m?.isMeshPhysicalMaterial && Math.abs(p.x) >= 0.36 && Math.abs(p.x) <= 0.62 && p.z > -0.45 && p.z < 0.52 && p.y < 0.26) {
        ch.visible = false;
      }
      // Old Nassau number plate slab (we mount a sleek sloped fairing right there!)
      if (m?.isMeshPhysicalMaterial && m.map && Math.abs(p.x) < 0.05 && p.z > 0.50 && p.z < 0.62 && p.y > 0.35) {
        ch.visible = false;
      }
      // Old red-capped round cylinder engine block on the right
      if (p.x > 0.22 && p.x < 0.42 && p.z > -0.46 && p.z < -0.22 && p.y > 0.15 && p.y < 0.49) {
        if (!m?.emissive || m.emissive.getHex?.() === 0) ch.visible = false;
      }
      // Old boxy carbon seat backrest
      if (Math.abs(p.x) < 0.05 && p.z > -0.40 && p.z < -0.28 && p.y > 0.28 && p.y < 0.42) {
        ch.visible = false;
      }
      // Old chunky rear diffuser, fins & rear accent bar (keep red brake light!)
      if (p.z < -0.85 && p.y < 0.30 && (!m?.emissive || m.emissive.getHex?.() === 0)) {
        ch.visible = false;
      }
      // Old thick curved rear bumper TubeGeometry so only our crisp black tubular cage shows
      if (ch.geometry?.type === 'TubeGeometry') {
        const pts = ch.geometry.parameters?.path?.points;
        if (Array.isArray(pts) && pts.length >= 4 && pts.every((pt) => pt && pt.z < -0.74)) {
          ch.visible = false;
        }
      }
    }

    // 3. ATTACH SCULPTED BODYWORK GROUP (matching reference kart proportions & silhouette!)
    const aeroGroup = new ctors.Group();

    // 3a. Full-width contoured wrap-around front spoiler / bumper
    const bumperRings = [
      { pts: [[-0.64, 0.06, 0.80], [-0.64, 0.21, 0.84], [-0.62, 0.26, 0.88], [-0.62, 0.08, 0.90]] },
      { pts: [[-0.44, 0.06, 0.98], [-0.44, 0.22, 0.98], [-0.42, 0.27, 1.05], [-0.42, 0.07, 1.11]] },
      { pts: [[0.0, 0.06, 1.03], [0.0, 0.22, 1.03], [0.0, 0.27, 1.10], [0.0, 0.07, 1.16]] },
      { pts: [[0.44, 0.06, 0.98], [0.44, 0.22, 0.98], [0.42, 0.27, 1.05], [0.42, 0.07, 1.11]] },
      { pts: [[0.64, 0.06, 0.80], [0.64, 0.21, 0.84], [0.62, 0.26, 0.88], [0.62, 0.08, 0.90]] },
    ];
    const frontBumper = new ctors.Mesh(makeLoftGeo(ctors, bumperRings, true, true), bodyMat);
    frontBumper.castShadow = true;
    aeroGroup.add(frontBumper);

    // Lower black front splitter tray linking bumper to nose
    const splitter = new ctors.Mesh(makeBoxGeoCustom(ctors, 0.86, 0.032, 0.34, 0, 0.075, 0.92), bodyDarkMat);
    aeroGroup.add(splitter);

    // 3b. Tall sloped Nassau front fairing (wedge angled cleanly from bumper to steering column!)
    const fairingRings = [
      { pts: [[-0.14, 0.22, 0.99], [0.14, 0.22, 0.99], [0.19, 0.14, 0.92], [-0.19, 0.14, 0.92]] },
      { pts: [[-0.15, 0.39, 0.72], [0.15, 0.39, 0.72], [0.22, 0.25, 0.62], [-0.22, 0.25, 0.62]] },
      { pts: [[-0.125, 0.565, 0.44], [0.125, 0.565, 0.44], [0.19, 0.41, 0.36], [-0.19, 0.41, 0.36]] },
    ];
    const fairing = new ctors.Mesh(makeLoftGeo(ctors, fairingRings, true, true), bodyMat);
    fairing.castShadow = true;
    aeroGroup.add(fairing);

    // Subtle dark cockpit pedal cowl behind fairing
    const cowl = new ctors.Mesh(makeBoxGeoCustom(ctors, 0.34, 0.18, 0.24, 0, 0.17, 0.62), bodyDarkMat);
    aeroGroup.add(cowl);

    // 3c. Chunky sculpted side pods (left & right with beveled upper shoulder & layered racing stripes!)
    for (const side of [-1, 1]) {
      const ix = side * 0.33;
      const ox = side * 0.61;
      const bx = side * 0.55;
      const podRings = [
        { pts: [[ix, 0.08, -0.44], [ox * 0.94, 0.08, -0.44], [bx, 0.26, -0.40], [ix, 0.25, -0.40]] },
        { pts: [[ix, 0.08, 0.02], [ox, 0.08, 0.02], [bx, 0.285, 0.04], [ix, 0.26, 0.04]] },
        { pts: [[ix, 0.09, 0.42], [ox * 0.95, 0.09, 0.40], [bx * 0.92, 0.27, 0.36], [ix, 0.24, 0.34]] },
        { pts: [[ix, 0.11, 0.50], [ox * 0.88, 0.11, 0.47], [bx * 0.86, 0.21, 0.45], [ix, 0.20, 0.44]] },
      ];
      const pod = new ctors.Mesh(makeLoftGeo(ctors, podRings, true, true), bodyMat);
      pod.castShadow = true;
      aeroGroup.add(pod);

      // Dark front intake recess inside each side pod
      const intake = new ctors.Mesh(makeBoxGeoCustom(ctors, 0.17, 0.10, 0.03, side * 0.45, 0.165, 0.475), bodyDarkMat);
      aeroGroup.add(intake);
    }

    // 3d. Black tubular rear nerf bar / bumper cage wrapping tightly behind both rear tires!
    const rearCagePts = [
      [-0.68, 0.18, -0.78],
      [-0.68, 0.18, -0.98],
      [-0.56, 0.20, -1.03],
      [0.56, 0.20, -1.03],
      [0.68, 0.18, -0.98],
      [0.68, 0.18, -0.78],
    ];
    const rearCage = new ctors.Mesh(makeTubeSegmentsGeo(ctors, rearCagePts, 0.015, 8), cageBlackMat);
    rearCage.castShadow = true;
    aeroGroup.add(rearCage);

    const rearCageTopPts = [
      [-0.60, 0.29, -0.82],
      [-0.60, 0.29, -0.98],
      [-0.48, 0.30, -1.02],
      [0.48, 0.30, -1.02],
      [0.60, 0.29, -0.98],
      [0.60, 0.29, -0.82],
    ];
    aeroGroup.add(new ctors.Mesh(makeTubeSegmentsGeo(ctors, rearCageTopPts, 0.012, 8), cageBlackMat));

    // Vertical rear cage struts
    for (const sx of [-0.56, -0.22, 0.22, 0.56]) {
      aeroGroup.add(new ctors.Mesh(makeTubeSegmentsGeo(ctors, [[sx, 0.18, -1.01], [sx, 0.295, -1.01]], 0.011, 6), cageBlackMat));
    }

    // 3e. Detailed finned rear engine block (right side behind seat, matching reference image!)
    const engBase = new ctors.Mesh(makeBoxGeoCustom(ctors, 0.22, 0.20, 0.30, 0.33, 0.23, -0.34), engineBlockMat);
    engBase.castShadow = true;
    aeroGroup.add(engBase);

    // 9 crisp metallic silver-grey cooling fins across top cylinder head
    for (let f = 0; f < 9; f++) {
      const zOff = -0.45 + f * 0.028;
      const fin = new ctors.Mesh(makeBoxGeoCustom(ctors, 0.24, 0.085, 0.014, 0.33, 0.37, zOff), engineFinMat);
      fin.castShadow = true;
      aeroGroup.add(fin);
    }
    // Engine top bevel cap + blue coolant hose detail
    const engCap = new ctors.Mesh(makeBoxGeoCustom(ctors, 0.19, 0.03, 0.25, 0.33, 0.418, -0.34), engineBlockMat);
    aeroGroup.add(engCap);
    const hoseMat = new ctors.StdMat({ color: 0x1d4ed8, roughness: 0.45, metalness: 0.2, side: 2 });
    aeroGroup.add(new ctors.Mesh(makeTubeSegmentsGeo(ctors, [[0.24, 0.22, -0.20], [0.28, 0.30, -0.14], [0.28, 0.36, -0.24]], 0.012, 6), hoseMat));

    // 3f. Contoured white bucket racing seat backrest cradling the driver
    const seatBack = new ctors.Mesh(makeBoxGeoCustom(ctors, 0.36, 0.38, 0.035, 0, 0, 0), seatBackMat);
    seatBack.position.set(0, 0.36, -0.36);
    seatBack.rotation.x = -0.28;
    seatBack.castShadow = true;
    aeroGroup.add(seatBack);

    tilt.add(aeroGroup);

    // 4. UPGRADE DRIVER SUIT (cached per livery — zero GPU leaks!) & AERO HELMET
    const suitTex = cachedLivery.suitTex;

    tilt.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const m = obj.material;
      // Driver racing suit material (sheen fabric in E2 has roughness ~0.92 and sheen > 0)
      if (m.isMeshPhysicalMaterial && typeof m.sheen === 'number' && m.sheen > 0.2) {
        m.color.setHex(0xffffff);
        m.map = suitTex;
        m.roughness = 0.76;
        m.metalness = 0.03;
        m.sheen = 0.24;
        m.envMapIntensity = 0.65;
        m.needsUpdate = true;
      }
      // Driver gloves (hands spheres near steering wheel) -> crisp white/light-grey racing gloves
      if (m.isMeshStandardMaterial && obj.geometry?.type === 'SphereGeometry' && obj.position.y < 0.30 && obj.position.z > 0.0) {
        m.color.setHex(0xd8dde4);
        m.roughness = 0.68;
        m.needsUpdate = true;
      }
    });

    // Upgrade aerodynamic helmet inside driverHeadGroup
    if (visual.driverHeadGroup) {
      const helmetTex = cachedLivery.helmetTex;
      const helmetMat = new ctors.PhysMat({
        color: 0xffffff,
        map: helmetTex,
        metalness: 0.22,
        roughness: 0.16,
        clearcoat: 0.92,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.38,
      });
      const visorMat = new ctors.PhysMat({
        color: 0x0b0e14,
        metalness: 0.85,
        roughness: 0.06,
        clearcoat: 0.95,
        clearcoatRoughness: 0.04,
        envMapIntensity: 1.75,
        side: 2,
      });
      for (const ch of visual.driverHeadGroup.children) {
        if (!ch.isMesh) continue;
        if (ch.material?.map) {
          ch.material = helmetMat;
        } else if (ch.material?.iridescence) {
          ch.material = visorMat;
        } else if (ch.position.y < -0.02) {
          ch.material = helmetMat;
        }
      }
    }
  }

  // --- External GLB kart loader (single fetch, cloned for player & all rivals, driver kept, custom #1-99 plates) ---
  const PLAYER_GLB_URL = 'https://raw.githubusercontent.com/britojorge643-rgb/Karting-assetes/main/karting.glb';
  const PLAYER_GLB_TARGET_LENGTH_M = 1.8;
  const RIVAL_BODY_PALETTE = [
    { r: 220, g: 38, b: 38 },   // Rojo racing
    { r: 37, g: 99, b: 235 },   // Azul eléctrico
    { r: 22, g: 163, b: 74 },   // Verde racing
    { r: 234, g: 179, b: 8 },   // Amarillo vivo
    { r: 147, g: 51, b: 234 },  // Púrpura real
    { r: 8, g: 145, b: 178 },   // Cian
    { r: 219, g: 39, b: 119 },  // Magenta
    { r: 101, g: 163, b: 13 },  // Verde lima
    { r: 226, g: 232, b: 240 }, // Blanco perla
    { r: 79, g: 70, b: 229 },   // Índigo
    { r: 13, g: 148, b: 136 },  // Turquesa
    { r: 190, g: 18, b: 60 },   // Carmesí
  ];

  // Fallback UV bounding boxes for the two yellow "71" decals in body_color (GLTF UV v=0 is top of image)
  const FALLBACK_PLATE_BOXES = [
    { name: 'rear', u0: 0.041, v0: 0.424, u1: 0.146, v1: 0.528, rot: -Math.PI / 2, flipX: true, flipY: false },
    { name: 'front', u0: 0.575, v0: 0.724, u1: 0.675, v1: 0.826, rot: 0, flipX: false, flipY: true },
  ];

  let playerGlbCache = null;      // { THREE, templateScene, baseBodyImg, plateBoxes, origBodyMapProps, bodyMatName }
  let playerGlbPromise = null;    // in-flight load promise
  let playerGlbFailed = false;    // prevent retry spam after network/parse error
  let playerBodyTexLive = null;   // track player's active CanvasTexture to dispose on color/number change
  let playerBodyTexKey = null;    // `${kartNumber}|${kartColor}`
  let playerDriverKey = null;     // `${suitColor}|${helmetColor}`

  function detectYellowPlateBoxes(baseImg) {
    try {
      const W = 512;
      const H = 512;
      const cv = document.createElement('canvas');
      cv.width = W;
      cv.height = H;
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      if (!ctx) return FALLBACK_PLATE_BOXES;
      ctx.drawImage(baseImg, 0, 0, W, H);
      const data = ctx.getImageData(0, 0, W, H).data;

      const scanRegion = (cfg) => {
        const xStart = Math.max(0, Math.floor(cfg.su0 * W));
        const xEnd = Math.min(W - 1, Math.ceil(cfg.su1 * W));
        const yStart = Math.max(0, Math.floor(cfg.sv0 * H));
        const yEnd = Math.min(H - 1, Math.ceil(cfg.sv1 * H));
        let minX = W, minY = H, maxX = -1, maxY = -1, hits = 0;
        for (let y = yStart; y <= yEnd; y++) {
          const rowOff = y * W * 4;
          for (let x = xStart; x <= xEnd; x++) {
            const idx = rowOff + x * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            if (r > 180 && g > 155 && b < 115 && (r - b) > 90 && (g - b) > 65) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
              hits++;
            }
          }
        }
        if (hits < 80 || maxX <= minX || maxY <= minY) return cfg.fallback;
        return {
          name: cfg.name,
          u0: Math.max(0, (minX - 2) / W),
          v0: Math.max(0, (minY - 2) / H),
          u1: Math.min(1, (maxX + 3) / W),
          v1: Math.min(1, (maxY + 3) / H),
          rot: cfg.rot,
          flipX: Boolean(cfg.flipX),
          flipY: Boolean(cfg.flipY),
        };
      };

      return [
        scanRegion({ name: 'rear', su0: 0.02, sv0: 0.39, su1: 0.18, sv1: 0.56, rot: -Math.PI / 2, flipX: true, flipY: false, fallback: FALLBACK_PLATE_BOXES[0] }),
        scanRegion({ name: 'front', su0: 0.54, sv0: 0.69, su1: 0.72, sv1: 0.86, rot: 0, flipX: false, flipY: true, fallback: FALLBACK_PLATE_BOXES[1] }),
      ];
    } catch {
      return FALLBACK_PLATE_BOXES;
    }
  }

  function createKartBodyCanvasTexture(cache, number, tintRgb, isPlayer) {
    const { THREE, baseBodyImg, plateBoxes, origBodyMapProps } = cache;
    const size = isPlayer ? 1024 : 512;
    const cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(baseBodyImg, 0, 0, size, size);

    // Recolor ONLY orange bodywork pixels with luminance-calibrated shading so chosen color stays true & vibrant
    if (tintRgb) {
      try {
        const imgData = ctx.getImageData(0, 0, size, size);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i];
          const g = d[i + 1];
          const b = d[i + 2];
          const isYellowSticker = r > 180 && g > 155 && b < 115 && (r - b) > 90;
          if (!isYellowSticker && r >= 48 && r > g * 1.08 && r > b * 1.32 && (r - b) > 22) {
            const baseLum = 0.299 * r + 0.587 * g + 0.114 * b;
            const shade = Math.min(1.24, Math.max(0.42, baseLum / 136));
            d[i] = Math.min(255, Math.round(tintRgb.r * shade));
            d[i + 1] = Math.min(255, Math.round(tintRgb.g * shade));
            d[i + 2] = Math.min(255, Math.round(tintRgb.b * shade));
          }
        }
        ctx.putImageData(imgData, 0, 0);
      } catch {}
    }

    // Paint crisp white number plates with black border & upright bold black number over every "71" box
    const numStr = String(normalizeKartNumber(number, 1));
    const boxes = Array.isArray(plateBoxes) && plateBoxes.length ? plateBoxes : FALLBACK_PLATE_BOXES;
    for (const box of boxes) {
      const px = box.u0 * size;
      const py = box.v0 * size;
      const pw = (box.u1 - box.u0) * size;
      const ph = (box.v1 - box.v0) * size;
      const cx = px + pw * 0.5;
      const cy = py + ph * 0.5;
      const pad = Math.max(3, Math.round(Math.min(pw, ph) * 0.08));
      const plateW = pw + pad * 2;
      const plateH = ph + pad * 2;
      const rad = Math.max(2, Math.round(Math.min(plateW, plateH) * 0.08));
      const borderW = Math.max(2, Math.round(Math.min(plateW, plateH) * 0.075));

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(box.rot || 0);
      if (box.flipX || box.flipY) {
        ctx.scale(box.flipX ? -1 : 1, box.flipY ? -1 : 1);
      }

      // White plate + solid black border (fully covers the yellow 71 sticker underneath)
      const hw = plateW * 0.5;
      const hh = plateH * 0.5;
      ctx.beginPath();
      ctx.roundRect(-hw, -hh, plateW, plateH, rad);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = borderW;
      ctx.strokeStyle = '#111111';
      ctx.stroke();

      // Big bold black kart number (centered, upright, non-mirrored)
      const fontSize = Math.round(Math.min(plateW, plateH) * (numStr.length > 1 ? 0.62 : 0.72));
      ctx.fillStyle = '#0d0d0d';
      ctx.font = `900 ${fontSize}px "Chakra Petch", Impact, "Arial Black", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(numStr, 0, Math.round(fontSize * 0.04));

      ctx.restore();
    }

    const tex = new THREE.CanvasTexture(cv);
    tex.flipY = origBodyMapProps?.flipY ?? false;
    tex.wrapS = origBodyMapProps?.wrapS ?? 1000;
    tex.wrapT = origBodyMapProps?.wrapT ?? 1000;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = isPlayer ? 4 : 2;
    tex.needsUpdate = true;
    return tex;
  }

  let playerGlbAttempts = 0;

  function loadPlayerGlbTemplate() {
    if (playerGlbCache) return Promise.resolve(playerGlbCache);
    if (playerGlbFailed) return Promise.resolve(null);
    if (playerGlbPromise) return playerGlbPromise;

    playerGlbAttempts += 1;
    playerGlbPromise = (async () => {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl
        ? setTimeout(() => {
            try {
              ctrl.abort(new Error('Tiempo de espera agotado al descargar karting.glb'));
            } catch {}
          }, 30000)
        : null;
      try {
        let buffer;
        try {
          const res = await fetch(PLAYER_GLB_URL, { mode: 'cors', cache: 'default', signal: ctrl?.signal });
          if (!res.ok) {
            throw new Error(`HTTP ${res.status} ${res.statusText || ''} al descargar ${PLAYER_GLB_URL}`.trim());
          }
          buffer = await res.arrayBuffer();
        } finally {
          if (timer) clearTimeout(timer);
        }
        if (!buffer || buffer.byteLength < 12) {
          throw new Error('Archivo GLB vacío o incompleto');
        }
        const [THREE_MOD, loaderMod] = await Promise.all([
          import('three'),
          import('three/addons/loaders/GLTFLoader.js'),
        ]);
        const GLTFLoader = loaderMod?.GLTFLoader;
        if (typeof GLTFLoader !== 'function') {
          throw new Error('GLTFLoader no disponible');
        }
        const loader = new GLTFLoader();
        const gltf = await new Promise((resolve, reject) => {
          loader.parse(buffer, '', resolve, reject);
        });
        if (!gltf?.scene) {
          throw new Error('El archivo GLB no contiene ninguna escena 3D');
        }

        // Locate body_color material & base image once (shared across all clones)
        let baseBodyImg = null;
        let bodyMatName = 'body_color';
        let origBodyMapProps = { flipY: false, wrapS: 1000, wrapT: 1000 };
        gltf.scene.traverse((child) => {
          if (typeof child.intersectsFrustum !== 'function') {
            child.intersectsFrustum = () => true;
          }
          if (!child.isMesh || !child.material) return;
          const m = child.material;
          if ((m.name || '').toLowerCase().includes('body') && m.map?.image && !baseBodyImg) {
            bodyMatName = m.name;
            baseBodyImg = m.map.image;
            origBodyMapProps = {
              flipY: m.map.flipY,
              wrapS: m.map.wrapS,
              wrapT: m.map.wrapT,
            };
          }
        });

        const plateBoxes = baseBodyImg ? detectYellowPlateBoxes(baseBodyImg) : FALLBACK_PLATE_BOXES;

        playerGlbCache = {
          THREE: THREE_MOD,
          templateScene: gltf.scene,
          baseBodyImg,
          bodyMatName,
          origBodyMapProps,
          plateBoxes,
        };
        return playerGlbCache;
      } catch (err) {
        if (timer) clearTimeout(timer);
        const msg = err instanceof Error ? err.message : String(err || '');
        const isTransient =
          err?.name === 'AbortError' ||
          err?.name === 'TimeoutError' ||
          /tiempo de espera|aborted|network|failed to fetch/i.test(msg);
        if (isTransient && playerGlbAttempts < 2) {
          playerGlbPromise = null;
          console.warn('[Apex GLB Kart] Descarga lenta de karting.glb, usando kart 3D integrado:', msg);
        } else {
          playerGlbFailed = true;
          console.warn('[Apex GLB Kart] Modelo externo karting.glb no disponible, usando kart 3D integrado:', msg);
        }
        return null;
      }
    })();

    return playerGlbPromise;
  }

  function buildGlbKartInstance(loaded, opts = {}) {
    const { THREE, templateScene, baseBodyImg, bodyMatName } = loaded;
    const isPlayer = Boolean(opts.isPlayer);
    const kartNumber = normalizeKartNumber(opts.kartNumber, 1);
    const tintRgb = opts.tintRgb || (isPlayer ? hexToRgbObj(state.kartColor) : null);

    // Clone hierarchy sharing the exact BufferGeometries & chassis/engine materials (mobile-friendly!)
    const model = templateScene.clone(true);

    let bodyMatClone = null;
    let bodyTex = null;
    if (baseBodyImg) {
      bodyTex = createKartBodyCanvasTexture(loaded, kartNumber, tintRgb, isPlayer);
    }

    // Apply cloned bodywork material ONLY to bodywork meshes (never touch wheels, tires, chassis, seat, or engine!)
    model.traverse((child) => {
      if (typeof child.intersectsFrustum !== 'function') {
        child.intersectsFrustum = () => true;
      }
      if (!child.isMesh) return;
      // Preserve performance on mobile: do not activate new shadows
      child.castShadow = false;
      child.receiveShadow = false;

      const mat = child.material;
      const matName = (mat?.name || '').toLowerCase();
      if (mat && (matName === (bodyMatName || 'body_color').toLowerCase() || matName.includes('body'))) {
        if (!bodyMatClone) {
          bodyMatClone = mat.clone();
          if (bodyTex) {
            bodyMatClone.map = bodyTex;
            bodyMatClone.color?.setHex?.(0xffffff);
            bodyMatClone.emissive?.setHex?.(0x000000);
            bodyMatClone.needsUpdate = true;
          }
        }
        child.material = bodyMatClone;
      }
    });

    // Normalize orientation (+Z forward), scale (~1.8 m long), centered X/Z, grounded min.y = 0
    const container = new THREE.Group();
    container.name = 'apexGlbKartContainer';
    container.add(model);
    container.updateMatrixWorld(true);

    let box = new THREE.Box3().setFromObject(model);
    if (box.isEmpty()) {
      throw new Error('Bounding box vacío en el modelo GLB');
    }
    let size = box.getSize(new THREE.Vector3());

    if (size.x > size.z * 1.15) {
      model.rotation.y = Math.PI / 2;
      container.updateMatrixWorld(true);
      box = new THREE.Box3().setFromObject(model);
      size = box.getSize(new THREE.Vector3());
    }

    const currentLength = Math.max(size.x, size.z, 0.001);
    const scaleFactor = PLAYER_GLB_TARGET_LENGTH_M / currentLength;
    model.scale.multiplyScalar(scaleFactor);
    container.updateMatrixWorld(true);

    box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= box.min.y;
    container.updateMatrixWorld(true);

    const glbRoot = new THREE.Group();
    glbRoot.name = 'apexGlbKartRoot';
    const bodyPivot = new THREE.Group();
    bodyPivot.name = 'apexGlbKartBodyPivot';
    glbRoot.add(bodyPivot);
    bodyPivot.add(container);

    if (isPlayer) {
      if (playerBodyTexLive && playerBodyTexLive !== bodyTex) {
        try { playerBodyTexLive.dispose(); } catch {}
      }
      playerBodyTexLive = bodyTex;
      playerBodyTexKey = `${kartNumber}|${state.kartColor}`;
    }

    return { glbRoot, bodyPivot, bodyMatClone, bodyTex, kartNumber };
  }

  // Shared smooth high-segment geometries for realistic rounded racing drivers (cached ONCE for all karts)
  let realisticDriverGeoCache = null;
  let realisticDriverTemp = null;

  function getSharedRealisticDriverGeos(THREE) {
    if (realisticDriverGeoCache) return realisticDriverGeoCache;

    // 1. Sculpted rounded athletic torso (wide shoulders/chest, tapered waist, snug hip base)
    const torsoPts = [
      new THREE.Vector2(0.002, 0.00),
      new THREE.Vector2(0.118, 0.01),
      new THREE.Vector2(0.132, 0.055),
      new THREE.Vector2(0.122, 0.12),
      new THREE.Vector2(0.126, 0.18),
      new THREE.Vector2(0.146, 0.255),
      new THREE.Vector2(0.160, 0.315),
      new THREE.Vector2(0.152, 0.362),
      new THREE.Vector2(0.112, 0.395),
      new THREE.Vector2(0.068, 0.415),
      new THREE.Vector2(0.002, 0.418),
    ];
    const torsoGeo = new THREE.LatheGeometry(torsoPts, 32);
    torsoGeo.rotateY(Math.PI);
    torsoGeo.scale(1.14, 1.0, 0.80);
    torsoGeo.computeVertexNormals();

    // 2. Rib protector band wrapping lower torso & flanks smoothly
    const ribPts = [
      new THREE.Vector2(0.127, 0.062),
      new THREE.Vector2(0.134, 0.088),
      new THREE.Vector2(0.135, 0.152),
      new THREE.Vector2(0.130, 0.182),
    ];
    const ribGeo = new THREE.LatheGeometry(ribPts, 28, Math.PI * 0.24, Math.PI * 1.52);
    ribGeo.scale(1.17, 1.0, 0.84);
    ribGeo.computeVertexNormals();

    // 3. Full-face aerodynamic helmet shell (smooth elongated sphere, zero facets)
    const helmetShellGeo = new THREE.SphereGeometry(0.130, 40, 28);
    helmetShellGeo.scale(0.93, 1.02, 1.16);
    helmetShellGeo.computeVertexNormals();

    // 4. Sculpted chin bar (mentonera) blended smoothly into lower front of helmet
    const chinBarGeo = new THREE.SphereGeometry(0.096, 30, 20);
    chinBarGeo.scale(1.04, 0.62, 1.12);
    chinBarGeo.computeVertexNormals();

    // 5. Curved dark reflective visor hugging helmet curvature exactly (+Z front: phi = PI/2)
    const visorGeo = new THREE.SphereGeometry(
      0.1328,
      40,
      22,
      Math.PI * 0.14,
      Math.PI * 0.72,
      Math.PI * 0.305,
      Math.PI * 0.255
    );
    visorGeo.scale(0.94, 1.025, 1.174);
    visorGeo.computeVertexNormals();

    // 6. Subtle top visor rubber brow trim
    const visorBrowGeo = new THREE.SphereGeometry(
      0.1340,
      36,
      8,
      Math.PI * 0.135,
      Math.PI * 0.73,
      Math.PI * 0.288,
      Math.PI * 0.022
    );
    visorBrowGeo.scale(0.942, 1.026, 1.176);
    visorBrowGeo.computeVertexNormals();

    // 7. Sleek flush aero color stripe centered symmetrically over top crown (+Y)
    const crownStripeGeo = new THREE.TorusGeometry(0.1288, 0.0115, 14, 34, Math.PI * 0.44);
    crownStripeGeo.rotateY(Math.PI / 2);
    crownStripeGeo.rotateX(Math.PI * 0.28);
    crownStripeGeo.scale(1.65, 1.032, 1.162);
    crownStripeGeo.computeVertexNormals();

    // 8. Low-profile curved dark aero rear spoiler lip centered on back (-Z) in XZ plane
    const helmSpoilerGeo = new THREE.TorusGeometry(0.118, 0.0085, 10, 24, Math.PI * 0.42);
    helmSpoilerGeo.rotateX(Math.PI / 2);
    helmSpoilerGeo.rotateY(Math.PI * 0.71);
    helmSpoilerGeo.scale(1.0, 0.85, 1.16);
    helmSpoilerGeo.computeVertexNormals();

    // 9. Rounded joints & tapered 2-segment limb geometries (unit length along +Y, oriented by Quaternion)
    const pelvisGeo = new THREE.SphereGeometry(0.142, 26, 18);
    pelvisGeo.scale(1.12, 0.68, 0.92);
    pelvisGeo.computeVertexNormals();

    const collarGeo = new THREE.TorusGeometry(0.072, 0.024, 16, 32);
    collarGeo.rotateX(Math.PI / 2);
    collarGeo.scale(1.06, 0.95, 1.10);

    const beltGeo = new THREE.TorusGeometry(0.132, 0.0155, 14, 32);
    beltGeo.rotateX(Math.PI / 2);
    beltGeo.scale(1.15, 1.0, 0.82);

    const beltBuckleGeo = new THREE.CapsuleGeometry(0.014, 0.032, 8, 14);
    beltBuckleGeo.rotateZ(Math.PI / 2);

    const zipperGeo = new THREE.CylinderGeometry(0.0052, 0.0052, 0.34, 12);
    const zipPullGeo = new THREE.SphereGeometry(0.0095, 12, 10);

    const neckSleeveGeo = new THREE.CylinderGeometry(0.056, 0.068, 0.10, 22);
    const neckSealGeo = new THREE.TorusGeometry(0.098, 0.014, 12, 32);
    neckSealGeo.rotateX(Math.PI / 2);
    neckSealGeo.scale(0.95, 1.0, 1.12);

    const visorPivotGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.012, 20);
    visorPivotGeo.rotateZ(Math.PI / 2);

    const browVentGeo = new THREE.CapsuleGeometry(0.0068, 0.018, 6, 12);
    const chinVentGeo = new THREE.CapsuleGeometry(0.0085, 0.038, 6, 12);
    chinVentGeo.rotateZ(Math.PI / 2);
    const rearVentGeo = new THREE.CapsuleGeometry(0.0062, 0.020, 6, 12);

    const shoulderGeo = new THREE.SphereGeometry(0.062, 22, 16);
    const elbowGeo = new THREE.SphereGeometry(0.043, 18, 14);
    const kneeGeo = new THREE.SphereGeometry(0.058, 20, 16);
    const kneePadGeo = new THREE.SphereGeometry(0.044, 16, 12);
    kneePadGeo.scale(0.96, 1.15, 0.56);

    const upperArmGeo = new THREE.CylinderGeometry(0.042, 0.051, 1.0, 20);
    const forearmGeo = new THREE.CylinderGeometry(0.033, 0.042, 1.0, 20);
    const thighGeo = new THREE.CylinderGeometry(0.056, 0.072, 1.0, 20);
    const shinGeo = new THREE.CylinderGeometry(0.044, 0.055, 1.0, 20);

    const gloveCuffGeo = new THREE.CylinderGeometry(0.035, 0.038, 0.048, 18);
    gloveCuffGeo.rotateX(Math.PI / 2);
    const glovePalmGeo = new THREE.SphereGeometry(0.036, 18, 14);
    glovePalmGeo.scale(0.84, 1.04, 1.24);
    const gloveGripGeo = new THREE.TorusGeometry(0.024, 0.0135, 10, 16, Math.PI * 1.15);
    gloveGripGeo.rotateY(Math.PI / 2);
    const gloveThumbGeo = new THREE.SphereGeometry(0.0145, 12, 10);

    const bootAnkleGeo = new THREE.CylinderGeometry(0.045, 0.049, 0.082, 18);
    const bootFootGeo = new THREE.CapsuleGeometry(0.040, 0.115, 10, 18);
    bootFootGeo.rotateX(Math.PI * 0.48);
    const bootSoleGeo = new THREE.CapsuleGeometry(0.037, 0.118, 8, 14);
    bootSoleGeo.rotateX(Math.PI * 0.48);
    bootSoleGeo.scale(1.06, 0.36, 1.02);

    // Precompute wheel-grip offsets in local space (matched to GLB kart seat & steering column)
    const wheelCenter = new THREE.Vector3(0, 0.495, 0.215);
    const colDir = new THREE.Vector3(0, 0.495 - 0.128, 0.215 - 0.588).normalize();
    const wheelTiltX = Math.atan2(colDir.y, -colDir.z); // ~0.777 rad

    const teamBackGeo = buildTorsoPatchGeo(THREE, true);
    const teamFrontGeo = buildTorsoPatchGeo(THREE, false);

    realisticDriverGeoCache = {
      torsoGeo,
      teamBackGeo,
      teamFrontGeo,
      ribGeo,
      helmetShellGeo,
      chinBarGeo,
      visorGeo,
      visorBrowGeo,
      crownStripeGeo,
      helmSpoilerGeo,
      pelvisGeo,
      collarGeo,
      beltGeo,
      beltBuckleGeo,
      zipperGeo,
      zipPullGeo,
      neckSleeveGeo,
      neckSealGeo,
      visorPivotGeo,
      browVentGeo,
      chinVentGeo,
      rearVentGeo,
      shoulderGeo,
      elbowGeo,
      kneeGeo,
      kneePadGeo,
      upperArmGeo,
      forearmGeo,
      thighGeo,
      shinGeo,
      gloveCuffGeo,
      glovePalmGeo,
      gloveGripGeo,
      gloveThumbGeo,
      bootAnkleGeo,
      bootFootGeo,
      bootSoleGeo,
      wheelCenter,
      wheelTiltX,
      hipBase: new THREE.Vector3(0, 0.22, -0.18),
      shoulderL: new THREE.Vector3(-0.168, 0.312, -0.015),
      shoulderR: new THREE.Vector3(0.168, 0.312, -0.015),
      gripL: new THREE.Vector3(-0.138, 0.014, -0.022), // 9 o'clock
      gripR: new THREE.Vector3(0.138, 0.014, -0.022),  // 3 o'clock
      hipL: new THREE.Vector3(-0.105, 0.215, -0.105),
      hipR: new THREE.Vector3(0.105, 0.215, -0.105),
      kneeL: new THREE.Vector3(-0.155, 0.325, 0.285),
      kneeR: new THREE.Vector3(0.155, 0.325, 0.285),
      upAxis: new THREE.Vector3(0, 1, 0),
    };

    realisticDriverTemp = {
      vA: new THREE.Vector3(),
      vB: new THREE.Vector3(),
      vC: new THREE.Vector3(),
      vD: new THREE.Vector3(),
      vE: new THREE.Vector3(),
      vF: new THREE.Vector3(),
      vDir: new THREE.Vector3(),
      eWheel: new THREE.Euler(wheelTiltX, 0, 0, 'XYZ'),
      qWheel: new THREE.Quaternion(),
      eTorso: new THREE.Euler(0, 0, 0, 'XYZ'),
      qTorso: new THREE.Quaternion(),
    };

    return realisticDriverGeoCache;
  }

  function orientLimbSegment(mesh, startVec, endVec, dirVec, upAxis) {
    dirVec.subVectors(endVec, startVec);
    const len = dirVec.length();
    if (len < 0.001) return;
    mesh.position.addVectors(startVec, endVec).multiplyScalar(0.5);
    mesh.scale.set(1, len, 1);
    dirVec.multiplyScalar(1 / len);
    mesh.quaternion.setFromUnitVectors(upAxis, dirVec);
  }

  function getOrBuildDriverTextures(eng, suitRgb, helmetRgb, accentRgb, teamName = '', kartNumber = '') {
    const ctors = getThreeCtors(eng);
    if (!ctors) return null;
    const maxAniso = Math.min(eng.renderer?.capabilities?.getMaxAnisotropy?.() || 4, 8);
    if (!eng.__apexKartTexCache) eng.__apexKartTexCache = new Map();

    const sRgb = suitRgb || { r: 37, g: 99, b: 235 };
    const hRgb = helmetRgb || { r: 248, g: 250, b: 252 };
    const aRgb = accentRgb || null;
    const aKey = aRgb ? `${aRgb.r},${aRgb.g},${aRgb.b}` : 'none';
    const cleanTeam = String(teamName || '').trim();
    const numKey = cleanTeam ? String(kartNumber || '') : '';

    const suitCacheKey = `suit2|${sRgb.r},${sRgb.g},${sRgb.b}|${aKey}|${cleanTeam}`;
    let suitTex = eng.__apexKartTexCache.get(suitCacheKey);
    if (!suitTex) {
      suitTex = new ctors.CanvasTexture(createRacingSuitCanvas(sRgb, aRgb, cleanTeam));
      applySmoothTexSettings(suitTex, maxAniso, true, 1, 1);
      eng.__apexKartTexCache.set(suitCacheKey, suitTex);
    }

    const helmCacheKey = `helm2|${hRgb.r},${hRgb.g},${hRgb.b}|${aKey}`;
    let helmetTex = eng.__apexKartTexCache.get(helmCacheKey);
    if (!helmetTex) {
      helmetTex = new ctors.CanvasTexture(createAeroHelmetCanvas(hRgb, aRgb));
      applySmoothTexSettings(helmetTex, maxAniso, true, 1, 1);
      eng.__apexKartTexCache.set(helmCacheKey, helmetTex);
    }

    let teamBackTex = null;
    let teamFrontTex = null;
    if (cleanTeam) {
      const bKey = `tpatchB|${cleanTeam}|${sRgb.r},${sRgb.g},${sRgb.b}|${aKey}|${numKey}`;
      teamBackTex = eng.__apexKartTexCache.get(bKey);
      if (!teamBackTex) {
        teamBackTex = new ctors.CanvasTexture(createTeamSuitPatchCanvas(cleanTeam, sRgb, aRgb, true, numKey));
        applySmoothTexSettings(teamBackTex, maxAniso, true, 1, 1);
        teamBackTex.wrapS = 1001;
        teamBackTex.wrapT = 1001;
        eng.__apexKartTexCache.set(bKey, teamBackTex);
      }
      const fKey = `tpatchF|${cleanTeam}|${sRgb.r},${sRgb.g},${sRgb.b}|${aKey}`;
      teamFrontTex = eng.__apexKartTexCache.get(fKey);
      if (!teamFrontTex) {
        teamFrontTex = new ctors.CanvasTexture(createTeamSuitPatchCanvas(cleanTeam, sRgb, aRgb, false, ''));
        applySmoothTexSettings(teamFrontTex, maxAniso, true, 1, 1);
        teamFrontTex.wrapS = 1001;
        teamFrontTex.wrapT = 1001;
        eng.__apexKartTexCache.set(fKey, teamFrontTex);
      }
    }

    const hLum = 0.299 * hRgb.r + 0.587 * hRgb.g + 0.114 * hRgb.b;
    const stripeHex = hLum > 195 ? 0x1e293b : 0xf8fafc;
    const sLum = 0.299 * sRgb.r + 0.587 * sRgb.g + 0.114 * sRgb.b;
    const trimHex = sLum > 195 ? 0x1e293b : 0x111827;

    return { suitTex, helmetTex, teamBackTex, teamFrontTex, stripeHex, trimHex };
  }

  function buildRealisticDriver(eng, visual, suitRgb, helmetRgb, accentRgb, teamName = '', kartNumber = '') {
    const THREE = playerGlbCache?.THREE;
    if (!THREE || !visual?.chassisTiltGroup) return null;
    const geos = getSharedRealisticDriverGeos(THREE);
    const texPack = getOrBuildDriverTextures(eng, suitRgb, helmetRgb, accentRgb, teamName, kartNumber);
    if (!texPack) return null;

    // Materials: cloned per driver (suit + helmet + crown stripe), zero shadow casting for mobile FPS
    const suitMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: texPack.suitTex,
      roughness: 0.78,
      metalness: 0.04,
      sheen: 0.52,
      sheenRoughness: 0.62,
      envMapIntensity: 0.9,
    });
    const helmetMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: texPack.helmetTex,
      metalness: 0.14,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.45,
    });
    const stripeMat = new THREE.MeshPhysicalMaterial({
      color: texPack.stripeHex,
      metalness: 0.18,
      roughness: 0.14,
      clearcoat: 0.95,
      clearcoatRoughness: 0.05,
    });
    const visorMat = new THREE.MeshPhysicalMaterial({
      color: 0x090d14,
      metalness: 0.92,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      iridescence: 0.82,
      iridescenceIOR: 1.42,
      envMapIntensity: 1.85,
      side: THREE.DoubleSide,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x161920,
      roughness: 0.62,
      metalness: 0.16,
    });
    const rubberMat = new THREE.MeshStandardMaterial({
      color: 0x0f1116,
      roughness: 0.84,
      metalness: 0.06,
    });
    const metalTrimMat = new THREE.MeshStandardMaterial({
      color: 0xd1d5db,
      roughness: 0.28,
      metalness: 0.88,
    });
    const gloveMat = new THREE.MeshStandardMaterial({
      color: 0x181b22,
      roughness: 0.72,
      metalness: 0.08,
    });
    const bootMat = new THREE.MeshStandardMaterial({
      color: 0x1a1e26,
      roughness: 0.56,
      metalness: 0.12,
    });

    const mk = (geo, mat) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = false;
      m.receiveShadow = false;
      return m;
    };

    const driverRoot = new THREE.Group();
    driverRoot.name = 'apexRealisticDriver';
    // Seated snugly inside the GLB bucket seat, aligned to steering wheel & pedals
    driverRoot.position.set(0, -0.048, -0.028);
    driverRoot.scale.set(0.96, 0.96, 0.96);

    // Pelvis seated in bucket seat
    const pelvisMesh = mk(geos.pelvisGeo, suitMat);
    pelvisMesh.position.set(0, geos.hipBase.y + 0.015, geos.hipBase.z + 0.02);
    driverRoot.add(pelvisMesh);

    // Torso pivot anchored at hip base (leans naturally in corners & vibrates slightly with speed)
    const torsoPivot = new THREE.Group();
    torsoPivot.name = 'apexDriverTorso';
    torsoPivot.position.copy(geos.hipBase);
    driverRoot.add(torsoPivot);

    const torsoMesh = mk(geos.torsoGeo, suitMat);
    torsoPivot.add(torsoMesh);

    const teamBackMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: texPack.teamBackTex || null,
      roughness: 0.74,
      metalness: 0.05,
      transparent: true,
      alphaTest: 0.25,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const teamBackMesh = mk(geos.teamBackGeo, teamBackMat);
    teamBackMesh.name = 'apexDriverTeamBack';
    teamBackMesh.visible = Boolean(texPack.teamBackTex);
    torsoPivot.add(teamBackMesh);

    const teamFrontMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: texPack.teamFrontTex || null,
      roughness: 0.74,
      metalness: 0.05,
      transparent: true,
      alphaTest: 0.25,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const teamFrontMesh = mk(geos.teamFrontGeo, teamFrontMat);
    teamFrontMesh.name = 'apexDriverTeamFront';
    teamFrontMesh.visible = Boolean(texPack.teamFrontTex);
    torsoPivot.add(teamFrontMesh);

    const ribMesh = mk(geos.ribGeo, darkMat);
    torsoPivot.add(ribMesh);

    const beltMesh = mk(geos.beltGeo, rubberMat);
    beltMesh.position.set(0, 0.095, 0.0);
    torsoPivot.add(beltMesh);

    const buckleMesh = mk(geos.beltBuckleGeo, metalTrimMat);
    buckleMesh.position.set(0, 0.095, 0.114);
    torsoPivot.add(buckleMesh);

    const zipperMesh = mk(geos.zipperGeo, metalTrimMat);
    zipperMesh.position.set(0, 0.255, 0.116);
    zipperMesh.rotation.x = -0.115;
    torsoPivot.add(zipperMesh);

    const zipPullMesh = mk(geos.zipPullGeo, metalTrimMat);
    zipPullMesh.position.set(0, 0.402, 0.098);
    torsoPivot.add(zipPullMesh);

    const collarMesh = mk(geos.collarGeo, darkMat);
    collarMesh.position.set(0, 0.415, -0.008);
    torsoPivot.add(collarMesh);

    const shoulderLMesh = mk(geos.shoulderGeo, suitMat);
    shoulderLMesh.position.copy(geos.shoulderL);
    torsoPivot.add(shoulderLMesh);

    const shoulderRMesh = mk(geos.shoulderGeo, suitMat);
    shoulderRMesh.position.copy(geos.shoulderR);
    torsoPivot.add(shoulderRMesh);

    // Full-face helmet assembly (pivots at neck so head turns smoothly into corners)
    const headGroup = new THREE.Group();
    headGroup.name = 'apexDriverHead';
    headGroup.position.set(0, 0.505, -0.014);
    torsoPivot.add(headGroup);

    const neckSleeve = mk(geos.neckSleeveGeo, rubberMat);
    neckSleeve.position.set(0, -0.068, 0.004);
    headGroup.add(neckSleeve);

    const helmetShell = mk(geos.helmetShellGeo, helmetMat);
    headGroup.add(helmetShell);

    const chinBar = mk(geos.chinBarGeo, helmetMat);
    chinBar.position.set(0, -0.044, 0.072);
    chinBar.rotation.x = 0.08;
    headGroup.add(chinBar);

    const neckSeal = mk(geos.neckSealGeo, rubberMat);
    neckSeal.position.set(0, -0.092, -0.004);
    headGroup.add(neckSeal);

    const visor = mk(geos.visorGeo, visorMat);
    headGroup.add(visor);

    const visorBrow = mk(geos.visorBrowGeo, rubberMat);
    headGroup.add(visorBrow);

    const crownStripe = mk(geos.crownStripeGeo, stripeMat);
    headGroup.add(crownStripe);

    // Subtle dark low-profile curved rear aero spoiler lip (never clashes with crown stripe)
    const helmSpoiler = mk(geos.helmSpoilerGeo, darkMat);
    helmSpoiler.position.set(0, 0.032, -0.024);
    helmSpoiler.rotation.x = 0.06;
    headGroup.add(helmSpoiler);

    const pivotL = mk(geos.visorPivotGeo, metalTrimMat);
    pivotL.position.set(-0.120, 0.012, 0.018);
    const pivotR = mk(geos.visorPivotGeo, metalTrimMat);
    pivotR.position.set(0.120, 0.012, 0.018);
    headGroup.add(pivotL, pivotR);

    // Sleek recessed brow air intakes, chin vent, and subtle rear exhaust vents
    const browVentL = mk(geos.browVentGeo, darkMat);
    browVentL.position.set(-0.038, 0.088, 0.095);
    browVentL.rotation.set(0.58, -0.22, 0);
    const browVentR = mk(geos.browVentGeo, darkMat);
    browVentR.position.set(0.038, 0.088, 0.095);
    browVentR.rotation.set(0.58, 0.22, 0);
    const chinVent = mk(geos.chinVentGeo, darkMat);
    chinVent.position.set(0, -0.056, 0.166);
    const rearVentL = mk(geos.rearVentGeo, darkMat);
    rearVentL.position.set(-0.042, 0.096, -0.086);
    rearVentL.rotation.x = -0.58;
    const rearVentR = mk(geos.rearVentGeo, darkMat);
    rearVentR.position.set(0.042, 0.096, -0.086);
    rearVentR.rotation.x = -0.58;
    headGroup.add(browVentL, browVentR, chinVent, rearVentL, rearVentR);

    // Articulated 2-segment rounded arms & racing gloves locked at 9 and 3 o'clock
    const upperArmL = mk(geos.upperArmGeo, suitMat);
    const forearmL = mk(geos.forearmGeo, suitMat);
    const elbowL = mk(geos.elbowGeo, suitMat);
    const upperArmR = mk(geos.upperArmGeo, suitMat);
    const forearmR = mk(geos.forearmGeo, suitMat);
    const elbowR = mk(geos.elbowGeo, suitMat);
    driverRoot.add(upperArmL, forearmL, elbowL, upperArmR, forearmR, elbowR);

    const makeGlove = (sideSign) => {
      const g = new THREE.Group();
      const cuff = mk(geos.gloveCuffGeo, gloveMat);
      cuff.position.set(0, 0, -0.042);
      const palm = mk(geos.glovePalmGeo, gloveMat);
      const grip = mk(geos.gloveGripGeo, gloveMat);
      grip.position.set(0, -0.004, 0.022);
      const thumb = mk(geos.gloveThumbGeo, gloveMat);
      thumb.position.set(-sideSign * 0.022, 0.016, 0.014);
      g.add(cuff, palm, grip, thumb);
      return g;
    };
    const gloveL = makeGlove(-1);
    const gloveR = makeGlove(1);
    driverRoot.add(gloveL, gloveR);

    // Articulated 2-segment rounded legs, knees & racing boots resting on pedals
    const thighL = mk(geos.thighGeo, suitMat);
    const shinL = mk(geos.shinGeo, suitMat);
    const kneeLMesh = mk(geos.kneeGeo, suitMat);
    const kneePadL = mk(geos.kneePadGeo, darkMat);
    kneePadL.position.set(0, 0.008, 0.036);
    kneeLMesh.add(kneePadL);

    const thighR = mk(geos.thighGeo, suitMat);
    const shinR = mk(geos.shinGeo, suitMat);
    const kneeRMesh = mk(geos.kneeGeo, suitMat);
    const kneePadR = mk(geos.kneePadGeo, darkMat);
    kneePadR.position.set(0, 0.008, 0.036);
    kneeRMesh.add(kneePadR);

    driverRoot.add(thighL, shinL, kneeLMesh, thighR, shinR, kneeRMesh);

    const makeBoot = () => {
      const bg = new THREE.Group();
      const ankle = mk(geos.bootAnkleGeo, bootMat);
      ankle.position.set(0, 0.034, -0.028);
      const foot = mk(geos.bootFootGeo, bootMat);
      foot.position.set(0, 0.004, 0.038);
      const sole = mk(geos.bootSoleGeo, rubberMat);
      sole.position.set(0, -0.028, 0.038);
      bg.add(ankle, foot, sole);
      return bg;
    };
    const bootL = makeBoot();
    const bootR = makeBoot();
    bootL.position.set(-0.102, 0.175, 0.655);
    bootR.position.set(0.102, 0.175, 0.655);
    driverRoot.add(bootL, bootR);

    // Static initial knee/thigh positions (updated dynamically if pedal angle moves)
    const dir = new THREE.Vector3();
    kneeLMesh.position.copy(geos.kneeL);
    kneeRMesh.position.copy(geos.kneeR);
    orientLimbSegment(thighL, geos.hipL, geos.kneeL, dir, geos.upAxis);
    orientLimbSegment(thighR, geos.hipR, geos.kneeR, dir, geos.upAxis);
    orientLimbSegment(shinL, geos.kneeL, bootL.position, dir, geos.upAxis);
    orientLimbSegment(shinR, geos.kneeR, bootR.position, dir, geos.upAxis);

    visual.chassisTiltGroup.add(driverRoot);

    const drvObj = {
      root: driverRoot,
      torsoPivot,
      headGroup,
      upperArmL,
      forearmL,
      elbowL,
      upperArmR,
      forearmR,
      elbowR,
      gloveL,
      gloveR,
      thighL,
      shinL,
      kneeLMesh,
      thighR,
      shinR,
      kneeRMesh,
      bootL,
      bootR,
      suitMat,
      helmetMat,
      stripeMat,
      teamBackMesh,
      teamFrontMesh,
      teamBackMat,
      teamFrontMat,
      leanZ: 0,
      leanX: 0,
      headYaw: 0,
      thrSmooth: 0,
      brkSmooth: 0,
    };
    visual.__apexRealisticDriver = drvObj;
    visual.__apexClonedSuitMat = suitMat;
    visual.__apexClonedHelmetMat = helmetMat;

    updateRealisticDriverPose(drvObj, 0, 0, 0, 0, 0, 0, 0, 0);
    return drvObj;
  }

  function updateRealisticDriverPose(drv, steerAngle, lateralG, longitudinalG, throttle, brake, speedMs, kerbVib, timeSec, phaseOffset = 0, tuck = 0, handUp = 0) {
    if (!drv || !realisticDriverGeoCache || !realisticDriverTemp) return;
    const geos = realisticDriverGeoCache;
    const tmp = realisticDriverTemp;

    const clampVal = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
    const sAng = Number.isFinite(steerAngle) ? steerAngle : 0;
    const latG = Number.isFinite(lateralG) ? lateralG : 0;
    const lonG = Number.isFinite(longitudinalG) ? longitudinalG : 0;
    const thr = clampVal(Number.isFinite(throttle) ? throttle : 0, 0, 1);
    const brk = clampVal(Number.isFinite(brake) ? brake : 0, 0, 1);
    const spd = Math.abs(Number.isFinite(speedMs) ? speedMs : 0);
    const vib = Number.isFinite(kerbVib) ? kerbVib : 0;
    const tuckTarget = clampVal(Number.isFinite(tuck) ? tuck : 0, 0, 1);
    const handTarget = clampVal(Number.isFinite(handUp) ? handUp : 0, 0, 1);
    drv._tuckSmooth = (drv._tuckSmooth || 0) + (tuckTarget - (drv._tuckSmooth || 0)) * 0.22;
    drv._handSmooth = (drv._handSmooth || 0) + (handTarget - (drv._handSmooth || 0)) * 0.24;

    // Smooth subtle lean in corners, slight pitch on throttle/brake, aerodynamic tuck & micro-vibration
    const targetLeanZ = clampVal(latG * 0.055 + sAng * 0.14, -0.14, 0.14);
    const targetLeanX = clampVal(-lonG * 0.045 + brk * 0.055 - thr * 0.032 + drv._tuckSmooth * 0.30, -0.075, 0.42);
    const targetHeadYaw = clampVal(-sAng * 0.65, -0.42, 0.42);
    drv.leanZ += (targetLeanZ - drv.leanZ) * 0.22;
    drv.leanX += (targetLeanX - drv.leanX) * 0.22;
    drv.headYaw += (targetHeadYaw - drv.headYaw) * 0.28;
    drv.thrSmooth += (thr - drv.thrSmooth) * 0.25;
    drv.brkSmooth += (brk - drv.brkSmooth) * 0.25;

    const spdFactor = clampVal(spd / 28, 0, 1);
    const microY = (Math.sin(timeSec * 44 + phaseOffset) * 0.0020 + Math.sin(timeSec * 71 + phaseOffset * 1.4) * 0.0010) * spdFactor + vib * 0.004;
    const microX = Math.sin(timeSec * 36 + phaseOffset * 2.1) * 0.0012 * spdFactor;

    // Apply torso lean, aerodynamic tuck drop, & subtle vibration
    drv.torsoPivot.position.set(
      geos.hipBase.x + microX,
      geos.hipBase.y + microY - drv._tuckSmooth * 0.075,
      geos.hipBase.z + drv._tuckSmooth * 0.055
    );
    drv.torsoPivot.rotation.set(drv.leanX, 0, drv.leanZ, 'XYZ');

    // Head turns into the corner, subtle counter-tilt & pitch micro-vibration
    drv.headGroup.rotation.set(
      vib * 0.9 + Math.sin(timeSec * 52 + phaseOffset) * 0.006 * spdFactor - drv._tuckSmooth * 0.14,
      drv.headYaw,
      -drv.leanZ * 0.55,
      'XYZ'
    );

    // Steering wheel rotation (9 & 3 o'clock hand anchors follow wheel turn without letting go!)
    const wheelRotZ = sAng * 2.2;
    tmp.eTorso.set(drv.leanX, 0, drv.leanZ, 'XYZ');
    tmp.qTorso.setFromEuler(tmp.eTorso);
    tmp.eWheel.set(geos.wheelTiltX, 0, wheelRotZ, 'XYZ');
    tmp.qWheel.setFromEuler(tmp.eWheel);

    // World-in-driver-root shoulder positions
    tmp.vA.copy(geos.shoulderL).applyQuaternion(tmp.qTorso).add(drv.torsoPivot.position);
    tmp.vB.copy(geos.shoulderR).applyQuaternion(tmp.qTorso).add(drv.torsoPivot.position);

    // World-in-driver-root steering wheel 9 & 3 grip targets
    tmp.vC.copy(geos.gripL).applyQuaternion(tmp.qWheel).add(geos.wheelCenter);
    tmp.vD.copy(geos.gripR).applyQuaternion(tmp.qWheel).add(geos.wheelCenter);

    // Optional raised left hand wave/signal (gamepadHandUp)
    const hu = drv._handSmooth || 0;
    if (hu > 0.01) {
      const wave = Math.sin(timeSec * 9.5) * 0.045 * hu;
      tmp.vC.x += (-0.28 + wave - tmp.vC.x) * hu;
      tmp.vC.y += (0.98 - tmp.vC.y) * hu;
      tmp.vC.z += (0.12 - tmp.vC.z) * hu;
    }

    // Natural outward & downward elbow bend
    tmp.vE.lerpVectors(tmp.vA, tmp.vC, 0.48);
    tmp.vE.x -= 0.068 * (1 - hu * 0.5);
    tmp.vE.y -= 0.062 * (1 - hu * 1.4);
    tmp.vF.lerpVectors(tmp.vB, tmp.vD, 0.48);
    tmp.vF.x += 0.068;
    tmp.vF.y -= 0.062;

    drv.elbowL.position.copy(tmp.vE);
    drv.elbowR.position.copy(tmp.vF);
    orientLimbSegment(drv.upperArmL, tmp.vA, tmp.vE, tmp.vDir, geos.upAxis);
    orientLimbSegment(drv.forearmL, tmp.vE, tmp.vC, tmp.vDir, geos.upAxis);
    orientLimbSegment(drv.upperArmR, tmp.vB, tmp.vF, tmp.vDir, geos.upAxis);
    orientLimbSegment(drv.forearmR, tmp.vF, tmp.vD, tmp.vDir, geos.upAxis);

    // Keep gloves firmly gripping the steering wheel rim at 9 and 3 o'clock (left lifts when waving)
    drv.gloveL.position.copy(tmp.vC);
    drv.gloveR.position.copy(tmp.vD);
    drv.gloveL.quaternion.copy(tmp.qWheel);
    drv.gloveR.quaternion.copy(tmp.qWheel);

    // Subtle pedal boot press animation (right = throttle, left = brake)
    drv.bootR.position.set(0.102, 0.175, 0.655 + drv.thrSmooth * 0.024);
    drv.bootR.rotation.x = -0.22 + drv.thrSmooth * 0.28;
    drv.bootL.position.set(-0.102, 0.175, 0.655 + drv.brkSmooth * 0.022);
    drv.bootL.rotation.x = -0.20 + drv.brkSmooth * 0.26;
    orientLimbSegment(drv.shinR, geos.kneeR, drv.bootR.position, tmp.vDir, geos.upAxis);
    orientLimbSegment(drv.shinL, geos.kneeL, drv.bootL.position, tmp.vDir, geos.upAxis);
  }

  function applyDistinctDriverColors(eng, visual, suitRgb, helmetRgb, accentRgb, teamName = '', kartNumber = '') {
    if (!visual?.chassisTiltGroup || (!suitRgb && !helmetRgb)) return;
    const texPack = getOrBuildDriverTextures(eng, suitRgb, helmetRgb, accentRgb, teamName, kartNumber);
    if (!texPack) return;

    if (visual.__apexRealisticDriver) {
      const drv = visual.__apexRealisticDriver;
      drv.suitMat.color?.setHex?.(0xffffff);
      drv.suitMat.map = texPack.suitTex;
      drv.suitMat.needsUpdate = true;

      drv.helmetMat.color?.setHex?.(0xffffff);
      drv.helmetMat.map = texPack.helmetTex;
      drv.helmetMat.needsUpdate = true;

      drv.stripeMat.color?.setHex?.(texPack.stripeHex);
      drv.stripeMat.needsUpdate = true;

      if (drv.teamBackMesh && drv.teamBackMat) {
        drv.teamBackMat.map = texPack.teamBackTex || null;
        drv.teamBackMat.needsUpdate = true;
        drv.teamBackMesh.visible = Boolean(texPack.teamBackTex);
      }
      if (drv.teamFrontMesh && drv.teamFrontMat) {
        drv.teamFrontMat.map = texPack.teamFrontTex || null;
        drv.teamFrontMat.needsUpdate = true;
        drv.teamFrontMesh.visible = Boolean(texPack.teamFrontTex);
      }
      return;
    }

    // Fallback: if GLB hasn't loaded yet, tint the old procedural driver gently
    const ctors = getThreeCtors(eng);
    if (!ctors) return;
    const suitMat = visual.__apexClonedSuitMat || new ctors.PhysMat({
      color: 0xffffff,
      map: texPack.suitTex,
      roughness: 0.82,
      metalness: 0.04,
      sheen: 0.5,
      sheenRoughness: 0.65,
    });
    suitMat.color?.setHex?.(0xffffff);
    suitMat.map = texPack.suitTex;
    suitMat.needsUpdate = true;
    visual.__apexClonedSuitMat = suitMat;

    visual.chassisTiltGroup.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const m = obj.material;
      if (m === suitMat || (m.isMeshPhysicalMaterial && typeof m.sheen === 'number' && m.sheen > 0.2)) {
        obj.material = suitMat;
      }
    });

    if (visual.driverHeadGroup) {
      const helmetMat = visual.__apexClonedHelmetMat || new ctors.PhysMat({
        color: 0xffffff,
        map: texPack.helmetTex,
        metalness: 0.14,
        roughness: 0.16,
        clearcoat: 0.92,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.25,
      });
      helmetMat.color?.setHex?.(0xffffff);
      helmetMat.map = texPack.helmetTex;
      helmetMat.needsUpdate = true;
      visual.__apexClonedHelmetMat = helmetMat;
      for (const ch of visual.driverHeadGroup.children) {
        if (!ch.isMesh) continue;
        if (ch.material?.iridescence > 0) continue;
        if (ch.material?.map || ch.position.y < -0.02 || ch.material === helmetMat) {
          ch.material = helmetMat;
        }
      }
    }
  }

  function hideOldProceduralKartKeepDriver(eng, visual, glbRoot, suitRgb, helmetRgb, accentRgb = null, teamName = '', kartNumber = '') {
    if (!visual) return;
    const tilt = visual.chassisTiltGroup;

    // Keep headlightSpot & its target alive so night illumination keeps working
    const keepObjs = new Set();
    if (visual.headlightSpot) {
      keepObjs.add(visual.headlightSpot);
      if (visual.headlightSpot.target) keepObjs.add(visual.headlightSpot.target);
    }

    // Mount our new smooth realistic rounded racing driver (replacing the old boxy procedural driver completely!)
    if (tilt) {
      if (!visual.__apexRealisticDriver) {
        buildRealisticDriver(eng, visual, suitRgb, helmetRgb, accentRgb, teamName, kartNumber);
      }
      if (visual.__apexRealisticDriver?.root) {
        visual.__apexRealisticDriver.root.visible = true;
        keepObjs.add(visual.__apexRealisticDriver.root);
      }
    }

    // Hide 100% of the old procedural kart chassis, seat, aero, engine, steering column, wheels, and old boxy driver
    if (tilt) {
      for (const ch of tilt.children) {
        if (!keepObjs.has(ch)) {
          ch.visible = false;
        }
      }
    }
    if (visual.frontLeftKnuckle) visual.frontLeftKnuckle.visible = false;
    if (visual.frontRightKnuckle) visual.frontRightKnuckle.visible = false;
    if (Array.isArray(visual.wheelMeshes)) {
      for (const wm of visual.wheelMeshes) {
        if (wm) wm.visible = false;
      }
    }
    if (visual.root) {
      for (const ch of visual.root.children) {
        // Keep GLB kart root, chassisTiltGroup (holds realistic driver & headlight), and rival floating name sprites
        if (ch !== glbRoot && ch !== tilt && !ch.isSprite) {
          ch.visible = false;
        }
      }
    }
  }

  function shufflePaletteIndices(len, excludeHex) {
    const idxs = [];
    const ex = String(excludeHex || '').toLowerCase();
    for (let i = 0; i < len; i++) {
      const sw = CUSTOM_COLOR_SWATCHES[i];
      if (!sw || sw.hex.toLowerCase() !== ex) idxs.push(i);
    }
    for (let i = idxs.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = idxs[i];
      idxs[i] = idxs[j];
      idxs[j] = tmp;
    }
    return idxs;
  }

  function ensureRaceKartStyles(eng) {
    if (!eng || !Array.isArray(eng.karts)) return;
    if (!(eng.__apexRivalStyles instanceof Map)) {
      eng.__apexRivalStyles = new Map();
    }
    const stylesMap = eng.__apexRivalStyles;
    const usedNums = new Set([state.kartNumber]);
    const usedBodyHex = new Set([state.kartColor.toLowerCase()]);
    const usedSuitHex = new Set([state.suitColor.toLowerCase()]);
    const usedHelmetHex = new Set([state.helmetColor.toLowerCase()]);

    // Preserve already-assigned rival styles that don't clash with the player
    for (const [kId, st] of stylesMap.entries()) {
      if (st && st.number >= 1 && st.number <= 99 && !usedNums.has(st.number)) {
        usedNums.add(st.number);
        if (st.bodyHex) usedBodyHex.add(st.bodyHex);
        if (st.suitHex) usedSuitHex.add(st.suitHex);
        if (st.helmetHex) usedHelmetHex.add(st.helmetHex);
      } else {
        stylesMap.delete(kId);
      }
    }

    const pickColor = (usedSet, excludeHex) => {
      const order = shufflePaletteIndices(CUSTOM_COLOR_SWATCHES.length, excludeHex);
      for (const idx of order) {
        const hex = CUSTOM_COLOR_SWATCHES[idx].hex.toLowerCase();
        if (!usedSet.has(hex)) {
          usedSet.add(hex);
          return hex;
        }
      }
      const fallbackHex = CUSTOM_COLOR_SWATCHES[order[0] ?? 0].hex.toLowerCase();
      return fallbackHex;
    };

    for (let i = 0; i < eng.karts.length; i++) {
      const k = eng.karts[i];
      if (!k?.state || k.state.isPlayer) continue;
      const key = k.state.id || k.state.name || `rival_${i}`;
      if (!stylesMap.has(key)) {
        const numPool = [];
        for (let n = 1; n <= 99; n++) {
          if (!usedNums.has(n)) numPool.push(n);
        }
        const number = numPool.length
          ? numPool[Math.floor(Math.random() * numPool.length)]
          : ((i % 99) + 1);
        usedNums.add(number);

        const bodyHex = pickColor(usedBodyHex, state.kartColor);
        const suitHex = pickColor(usedSuitHex, state.suitColor);
        const helmetHex = pickColor(usedHelmetHex, state.helmetColor);
        stylesMap.set(key, {
          number,
          bodyHex,
          suitHex,
          helmetHex,
          bodyRgb: hexToRgbObj(bodyHex),
          suitRgb: hexToRgbObj(suitHex),
          helmetRgb: hexToRgbObj(helmetHex),
          accentRgb: hexToRgbObj(helmetHex),
        });
      }
    }
    eng.__apexRivalNumbers = new Map(Array.from(stylesMap.entries()).map(([k, v]) => [k, v.number]));
  }

  function applyGlbToAllKarts(eng) {
    if (!eng || !Array.isArray(eng.karts) || playerGlbFailed) return;

    const mountAll = (loaded) => {
      if (!loaded || !Array.isArray(eng.karts)) return;
      ensureRaceKartStyles(eng);

      for (let i = 0; i < eng.karts.length; i++) {
        const entity = eng.karts[i];
        const visual = entity?.visual;
        const kState = entity?.state;
        if (!visual?.root || !kState) continue;

        const isPlayer = Boolean(kState.isPlayer);
        const key = isPlayer ? '__player__' : (kState.id || kState.name || `rival_${i}`);
        const rivalStyle = isPlayer ? null : eng.__apexRivalStyles?.get(key);
        const kartNum = isPlayer ? state.kartNumber : (rivalStyle?.number || ((i % 99) + 1));

        // Update player customization live if already mounted and anything changed
        const activeTeam = isPlayer ? getActiveSignedTeam() : null;
        const activeTeamName = isPlayer ? (activeTeam?.name || '') : '';
        const activeTeamAccent = isPlayer && activeTeam?.colors?.accent ? hexToRgbObj(activeTeam.colors.accent) : null;
        if (visual.__apexGlbApplied && visual.__apexGlbInstance) {
          if (isPlayer) {
            const wantBodyKey = `${state.kartNumber}|${state.kartColor}`;
            const wantDrvKey = `${state.suitColor}|${state.helmetColor}|${activeTeamName}|${state.kartNumber}`;
            if (playerBodyTexKey !== wantBodyKey || playerDriverKey !== wantDrvKey || visual.__apexGlbInstance.kartNumber !== state.kartNumber || visual.__apexGlbInstance.kartColor !== state.kartColor) {
              refreshPlayerCustomization();
            }
          }
          continue;
        }

        const bodyRgb = isPlayer ? hexToRgbObj(state.kartColor) : (rivalStyle?.bodyRgb || RIVAL_BODY_PALETTE[i % RIVAL_BODY_PALETTE.length]);
        const suitRgb = isPlayer ? hexToRgbObj(state.suitColor) : (rivalStyle?.suitRgb || RIVAL_BODY_PALETTE[(i + 2) % RIVAL_BODY_PALETTE.length]);
        const helmetRgb = isPlayer ? hexToRgbObj(state.helmetColor) : (rivalStyle?.helmetRgb || RIVAL_BODY_PALETTE[(i + 5) % RIVAL_BODY_PALETTE.length]);

        try {
          const instance = buildGlbKartInstance(loaded, { isPlayer, kartNumber: kartNum, tintRgb: bodyRgb });
          visual.root.add(instance.glbRoot);
          hideOldProceduralKartKeepDriver(eng, visual, instance.glbRoot, suitRgb, helmetRgb, activeTeamAccent, activeTeamName, kartNum);
          applyDistinctDriverColors(eng, visual, suitRgb, helmetRgb, activeTeamAccent, activeTeamName, kartNum);
          if (isPlayer) {
            playerDriverKey = `${state.suitColor}|${state.helmetColor}|${activeTeamName}|${state.kartNumber}`;
          }
          visual.__apexGlbApplied = true;
          visual.__apexGlbInstance = instance;
          visual.__apexKartNumber = kartNum;
        } catch (err) {
          console.error('[Apex GLB Kart] Error al montar kart GLB:', err);
        }
      }
    };

    if (playerGlbCache) {
      mountAll(playerGlbCache);
      return;
    }

    if (eng.__apexGlbBatchLoading) return;
    eng.__apexGlbBatchLoading = true;
    loadPlayerGlbTemplate()
      .then((loaded) => {
        eng.__apexGlbBatchLoading = false;
        mountAll(loaded);
      })
      .catch((err) => {
        eng.__apexGlbBatchLoading = false;
        playerGlbFailed = true;
        console.error('[Apex GLB Kart] Error cargando karting.glb:', err);
      });
  }

  function refreshPlayerCustomization() {
    const eng = getEngine();
    if (!eng || !Array.isArray(eng.karts)) return;
    const playerEntity = eng.karts.find((k) => k?.state?.isPlayer);
    const visual = playerEntity?.visual;
    if (!visual) return;

    const activeTeam = getActiveSignedTeam();
    const activeTeamName = activeTeam?.name || '';
    const activeTeamAccent = activeTeam?.colors?.accent ? hexToRgbObj(activeTeam.colors.accent) : null;
    const wantBodyKey = `${state.kartNumber}|${state.kartColor}`;
    const wantDrvKey = `${state.suitColor}|${state.helmetColor}|${activeTeamName}|${state.kartNumber}`;

    // Update bodywork color & number plate on loaded GLB
    const inst = visual.__apexGlbInstance;
    if (playerGlbCache && inst?.bodyMatClone && (playerBodyTexKey !== wantBodyKey || inst.kartNumber !== state.kartNumber || inst.kartColor !== state.kartColor)) {
      try {
        const nextTex = createKartBodyCanvasTexture(playerGlbCache, state.kartNumber, hexToRgbObj(state.kartColor), true);
        if (nextTex) {
          inst.bodyMatClone.map = nextTex;
          inst.bodyMatClone.color?.setHex?.(0xffffff);
          inst.bodyMatClone.emissive?.setHex?.(0x000000);
          inst.bodyMatClone.needsUpdate = true;
          if (playerBodyTexLive && playerBodyTexLive !== nextTex) {
            try { playerBodyTexLive.dispose(); } catch {}
          }
          playerBodyTexLive = nextTex;
          playerBodyTexKey = wantBodyKey;
          inst.bodyTex = nextTex;
          inst.kartNumber = state.kartNumber;
          inst.kartColor = state.kartColor;
          visual.__apexKartNumber = state.kartNumber;
        }
      } catch (err) {
        console.error('[Apex GLB Kart] Error actualizando carrocería/placa:', err);
      }
    }

    // Update driver suit, team nameplates & helmet colors live
    try {
      applyDistinctDriverColors(
        eng,
        visual,
        hexToRgbObj(state.suitColor),
        hexToRgbObj(state.helmetColor),
        activeTeamAccent,
        activeTeamName,
        state.kartNumber
      );
      playerDriverKey = wantDrvKey;
    } catch (err) {
      console.error('[Apex GLB Kart] Error actualizando traje/casco:', err);
    }
  }

  function refreshPlayerKartNumber() {
    refreshPlayerCustomization();
  }

  function syncAllGlbVisuals(eng) {
    if (!eng?.karts) return;
    const tSec = Number.isFinite(eng.simClockSec) ? eng.simClockSec : (performance.now() * 0.001);
    for (let i = 0; i < eng.karts.length; i++) {
      const entity = eng.karts[i];
      const visual = entity?.visual;
      const kState = entity?.state;
      const inst = visual?.__apexGlbInstance;
      if (inst?.bodyPivot && visual?.chassisTiltGroup) {
        inst.bodyPivot.rotation.set(
          visual.chassisTiltGroup.rotation.x,
          0,
          visual.chassisTiltGroup.rotation.z
        );
        inst.bodyPivot.position.y = visual.chassisTiltGroup.position.y;
      }

      const drv = visual?.__apexRealisticDriver;
      if (drv) {
        // Keep Helmet-cam view unobstructed by syncing head visibility with engine flag
        drv.headGroup.visible = visual.driverHeadGroup ? visual.driverHeadGroup.visible : true;
        if (kState) {
          updateRealisticDriverPose(
            drv,
            kState.steerAngle || 0,
            kState.lateralG || 0,
            kState.longitudinalG || 0,
            kState.throttle || 0,
            kState.brake || 0,
            kState.speedMs || 0,
            kState.kerbVibration || 0,
            tSec,
            i * 1.37,
            kState.isPlayer ? (eng.gamepadTuck || 0) : 0,
            kState.isPlayer ? (eng.gamepadHandUp || 0) : 0
          );
        }
      }
    }
  }

  function upgradeAllKartsVisuals(eng) {
    if (!eng?.scene || !Array.isArray(eng?.karts)) return;
    const ctors = getThreeCtors(eng);
    if (!ctors) return;
    for (let i = 0; i < eng.karts.length; i++) {
      try {
        // Keep suit/helmet upgrades & fallback procedural kart until GLB is ready
        if (!playerGlbCache) {
          upgradeSingleKart(eng, eng.karts[i], ctors);
        }
      } catch (err) {
        console.warn('Kart upgrade skipped:', err?.message || err);
      }
    }
    try {
      applyGlbToAllKarts(eng);
    } catch (err) {
      console.error('[Apex GLB Kart] Error iniciando carga GLB:', err);
    }
  }

  function calibrateTexturesAndMaterials(eng) {
    if (!eng?.scene || !eng?.renderer) return;
    upgradeAsphaltTextures(eng);

    const qTier = window.__APEX_QUALITY__?.getTier?.() || 'medium';
    const anisoCap = qTier === 'low' ? 2 : (qTier === 'medium' ? 4 : 8);
    const maxAniso = Math.min(eng.renderer.capabilities?.getMaxAnisotropy?.() || 4, anisoCap);
    const texSlots = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'bumpMap', 'emissiveMap'];
    const visitedMats = new Set();

    eng.scene.traverse((obj) => {
      const mats = obj.material ? (Array.isArray(obj.material) ? obj.material : [obj.material]) : null;
      if (!mats) return;
      for (const m of mats) {
        if (!m || visitedMats.has(m)) continue;
        visitedMats.add(m);
        if (m.userData?.__apexCalibrated) continue;

        for (const slot of texSlots) {
          const tex = m[slot];
          if (!tex || !tex.image) continue;
          const imgW = tex.image.width || tex.image.naturalWidth || 0;
          if (!imgW) continue;
          if (typeof tex.anisotropy === 'number' && tex.anisotropy < maxAniso) {
            tex.anisotropy = maxAniso;
            tex.needsUpdate = true;
          }
          if (tex.minFilter !== 1008 && tex.generateMipmaps !== false && qTier !== 'low') {
            tex.minFilter = 1008; // LinearMipmapLinearFilter
            tex.magFilter = 1006; // LinearFilter
            tex.needsUpdate = true;
          }
        }

        if (!m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial) {
          m.userData = m.userData || {};
          m.userData.__apexCalibrated = true;
          continue;
        }
        const isAsphalt = m.map && eng.textures?.asphaltMap && m.map === eng.textures.asphaltMap;
        const isTerrain = m.map && eng.textures?.grassMap && m.map === eng.textures.grassMap;
        const isConcrete = m.map && eng.textures?.concreteMap && m.map === eng.textures.concreteMap;
        const isFabric = m.isMeshPhysicalMaterial && typeof m.sheen === 'number' && m.sheen > 0.15;
        const isWater = typeof m.customProgramCacheKey === 'function' && String(m.customProgramCacheKey()).includes('water');
        const metal = typeof m.metalness === 'number' ? m.metalness : 0;
        const rough = typeof m.roughness === 'number' ? m.roughness : 0.5;
        let dirty = false;

        if (isAsphalt) {
          // Preserve engine's upgraded asphalt material balance
          m.userData = m.userData || {};
          m.userData.__apexCalibrated = true;
          continue;
        } else if (isTerrain || isConcrete) {
          m.envMapIntensity = Math.min(m.envMapIntensity || 1, 0.45);
          dirty = true;
        } else if (isFabric || isWater) {
          m.userData = m.userData || {};
          m.userData.__apexCalibrated = true;
          continue;
        } else if (metal >= 0.65) {
          m.envMapIntensity = Math.min(Math.max(m.envMapIntensity || 1, 1.4), 1.7);
          if (rough > 0.32) { m.roughness = 0.26; dirty = true; }
        } else if (m.isMeshPhysicalMaterial && rough <= 0.38) {
          m.envMapIntensity = Math.min(Math.max(m.envMapIntensity || 1, 1.25), 1.45);
          m.clearcoat = Math.min(m.clearcoat ?? 0.88, 0.92);
          m.clearcoatRoughness = Math.min(m.clearcoatRoughness ?? 0.08, 0.08);
          dirty = true;
        } else if (rough >= 0.80) {
          m.envMapIntensity = Math.min(m.envMapIntensity || 1, 0.32);
        } else if (m.normalMap || m.bumpMap) {
          m.envMapIntensity = Math.min(Math.max(m.envMapIntensity || 1, 0.82), 1.05);
          if (m.normalScale && typeof m.normalScale.set === 'function' && !m.userData?.__apexNormBoosted) {
            m.normalScale.set(Math.min(m.normalScale.x * 0.92, 1.1), Math.min(m.normalScale.y * 0.92, 1.1));
            m.userData = m.userData || {};
            m.userData.__apexNormBoosted = true;
          }
        }

        m.userData = m.userData || {};
        m.userData.__apexCalibrated = true;
        if (dirty) m.needsUpdate = true;
      }
    });
  }

  function applyProLightingGrade(eng) {
    if (!eng?.renderer || !eng?.scene) return;
    const preset = eng.settings?.lighting || 'day';
    const r = eng.renderer;

    // Respect adaptive hardware quality manager (NEVER force high pixelRatio or shadows on low-end GPUs!)
    if (window.__APEX_QUALITY__) {
      const sc = window.__APEX_QUALITY__.getShadowConfig(eng.isSoftwareGl);
      if (r.shadowMap.enabled !== sc.enabled) r.shadowMap.enabled = sc.enabled;
      if (r.shadowMap.type !== sc.type) r.shadowMap.type = sc.type;
    } else if (!eng.isSoftwareGl) {
      r.shadowMap.enabled = true;
      r.shadowMap.type = 1;
    }

    if (eng.sunLight?.shadow) {
      eng.sunLight.shadow.bias = -0.0002;
      eng.sunLight.shadow.normalBias = 0.015;
      eng.sunLight.shadow.radius = 1.5;
    }

    // Remove CSS filter from WebGL canvas (avoids costly extra GPU composite pass / black frames on mobile!)
    if (r.domElement && r.domElement.style.filter) {
      r.domElement.style.filter = '';
    }

    // Crisp balanced motorsport lighting (zero white-out glare on concrete/bridges/asphalt!)
    if (preset === 'day') {
      eng.sunLight?.color?.set?.('#fff2d8');
      if (eng.sunLight) eng.sunLight.intensity = 2.85;
      eng.hemiLight?.color?.set?.('#92cbff');
      eng.hemiLight?.groundColor?.set?.('#425038');
      if (eng.hemiLight) eng.hemiLight.intensity = 0.74;
      eng.rimLight?.color?.set?.('#9bcaff');
      if (eng.rimLight) eng.rimLight.intensity = 0.6;
      if (eng.scene.fog && typeof eng.scene.fog.density === 'number') {
        eng.scene.fog.density = 0.00118;
        eng.scene.fog.color?.set?.('#b4cfe6');
      }
      r.toneMappingExposure = 1.05;
    } else if (preset === 'sunset') {
      eng.sunLight?.color?.set?.('#ffa658');
      if (eng.sunLight) eng.sunLight.intensity = 2.95;
      eng.hemiLight?.color?.set?.('#8892c9');
      eng.hemiLight?.groundColor?.set?.('#342521');
      if (eng.hemiLight) eng.hemiLight.intensity = 0.64;
      eng.rimLight?.color?.set?.('#fda4af');
      if (eng.rimLight) eng.rimLight.intensity = 0.68;
      if (eng.scene.fog && typeof eng.scene.fog.density === 'number') {
        eng.scene.fog.density = 0.00142;
      }
      r.toneMappingExposure = 1.06;
    } else {
      eng.sunLight?.color?.set?.('#dbeafe');
      if (eng.sunLight) eng.sunLight.intensity = 1.95;
      if (eng.hemiLight) eng.hemiLight.intensity = 0.52;
      eng.rimLight?.color?.set?.('#60a5fa');
      if (eng.rimLight) eng.rimLight.intensity = 0.76;
      if (eng.scene.fog && typeof eng.scene.fog.density === 'number') {
        eng.scene.fog.density = 0.00165;
      }
      r.toneMappingExposure = 1.18;
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 3D Garage Turntable Showcase (auto-rotate + drag-to-rotate + studio framing)
  // ─────────────────────────────────────────────────────────────────────────────
  const GARAGE_DEFAULT_YAW = 0.58;
  const GARAGE_PLATFORM_TOP_Y = 0.056;
  const garageState = (window.__apexGarageState = window.__apexGarageState || {
    yaw: GARAGE_DEFAULT_YAW,
    dragging: false,
    lastX: 0,
    lastDragAt: 0,
    velocity: 0,
    wasActive: false,
  });

  window.__apexGarageControls = {
    startDrag(clientX) {
      garageState.dragging = true;
      garageState.lastX = Number(clientX) || 0;
      garageState.lastDragAt = performance.now();
      garageState.velocity = 0;
    },
    moveDrag(clientX) {
      if (!garageState.dragging) return;
      const x = Number(clientX) || 0;
      const dx = x - garageState.lastX;
      garageState.lastX = x;
      const dYaw = dx * 0.011;
      garageState.yaw += dYaw;
      garageState.velocity = dYaw;
      garageState.lastDragAt = performance.now();
    },
    endDrag() {
      garageState.dragging = false;
      garageState.lastDragAt = performance.now();
    },
    resetYaw() {
      garageState.yaw = GARAGE_DEFAULT_YAW;
      garageState.velocity = 0;
      garageState.dragging = false;
      garageState.lastDragAt = 0;
    },
  };

  function makeCylinderDiscGeo(ctors, rTop, rBot, yTop, yBot, segs, capTop = true) {
    const pos = [];
    const uvs = [];
    const idx = [];
    // Side skirt
    const sideBase = pos.length / 3;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const u = i / segs;
      pos.push(c * rTop, yTop, s * rTop);
      uvs.push(u, 1);
      pos.push(c * rBot, yBot, s * rBot);
      uvs.push(u, 0);
    }
    for (let i = 0; i < segs; i++) {
      const k = sideBase + i * 2;
      idx.push(k, k + 2, k + 1);
      idx.push(k + 1, k + 2, k + 3);
    }
    // Optional top cap (outward +Y normal)
    if (capTop) {
      const centerIdx = pos.length / 3;
      pos.push(0, yTop, 0);
      uvs.push(0.5, 0.5);
      const ringBase = pos.length / 3;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        pos.push(c * rTop, yTop, s * rTop);
        uvs.push(0.5 + c * 0.5, 0.5 + s * 0.5);
      }
      for (let i = 0; i < segs; i++) {
        idx.push(centerIdx, ringBase + i + 1, ringBase + i);
      }
    }
    return makeGeoFromBuffers(ctors, pos, uvs, idx);
  }

  function makeFlatRingGeo(ctors, rIn, rOut, y, segs) {
    const pos = [];
    const uvs = [];
    const idx = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      pos.push(c * rIn, y, s * rIn);
      uvs.push(0.5 + c * (rIn / rOut) * 0.5, 0.5 + s * (rIn / rOut) * 0.5);
      pos.push(c * rOut, y, s * rOut);
      uvs.push(0.5 + c * 0.5, 0.5 + s * 0.5);
    }
    for (let i = 0; i < segs; i++) {
      const k = i * 2;
      idx.push(k, k + 3, k + 1);
      idx.push(k, k + 2, k + 3);
    }
    return makeGeoFromBuffers(ctors, pos, uvs, idx);
  }

  function createGarageTopTexture(ctors) {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const cx = size / 2;
    const cy = size / 2;

    // Dark brushed workshop metallic disc
    const bg = ctx.createRadialGradient(cx, cy, 12, cx, cy, size * 0.5);
    bg.addColorStop(0.0, '#1e2531');
    bg.addColorStop(0.45, '#151b24');
    bg.addColorStop(0.84, '#0f141c');
    bg.addColorStop(1.0, '#273242');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    // Subtle concentric brushed grooves
    for (let r = 24; r < size * 0.49; r += 6) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = r % 24 === 0 ? 'rgba(226,232,240,0.065)' : 'rgba(148,163,184,0.025)';
      ctx.lineWidth = r % 48 === 0 ? 1.5 : 1;
      ctx.stroke();
    }

    // Subtle radial sheen wedges (makes slow rotation clearly visible!)
    for (let i = 0; i < 4; i++) {
      const a0 = i * (Math.PI / 2) - 0.18;
      const a1 = a0 + 0.36;
      const g = ctx.createLinearGradient(
        cx + Math.cos(a0) * 60,
        cy + Math.sin(a0) * 60,
        cx + Math.cos(a1) * 240,
        cy + Math.sin(a1) * 240
      );
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, 'rgba(226,232,240,0.05)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, size * 0.49, a0, a1);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
    }

    // Subtle perimeter index ticks
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const major = i % 9 === 0;
      const r0 = major ? size * 0.415 : size * 0.44;
      const r1 = size * 0.468;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.strokeStyle = major ? 'rgba(250,204,21,0.55)' : 'rgba(226,232,240,0.16)';
      ctx.lineWidth = major ? 2.5 : 1.2;
      ctx.stroke();
    }

    // Inner subtle ring
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.39, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(226,232,240,0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();

    const tex = new ctors.CanvasTexture(canvas);
    tex.colorSpace = 'srgb';
    tex.needsUpdate = true;
    return tex;
  }

  function createGarageHaloTexture(ctors) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const c = size / 2;
    const g = ctx.createRadialGradient(c, c, c * 0.62, c, c, c);
    g.addColorStop(0.0, 'rgba(0,0,0,0.52)');
    g.addColorStop(0.32, 'rgba(186,230,253,0.22)');
    g.addColorStop(0.58, 'rgba(56,189,248,0.08)');
    g.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new ctors.CanvasTexture(canvas);
    tex.colorSpace = 'srgb';
    tex.needsUpdate = true;
    return tex;
  }

  let cachedGaragePlatform = null;

  function ensureGaragePlatform(eng) {
    if (cachedGaragePlatform) {
      if (cachedGaragePlatform.parent !== eng.scene) {
        eng.scene.add(cachedGaragePlatform);
      }
      return cachedGaragePlatform;
    }
    const ctors = getThreeCtors(eng);
    if (!ctors) return null;

    const root = new ctors.Group();
    root.name = 'apexGaragePlatform';

    const spinGroup = new ctors.Group();
    spinGroup.name = 'apexGaragePlatformSpin';
    root.add(spinGroup);

    const topTex = createGarageTopTexture(ctors);
    const topMat = new ctors.StdMat({
      color: 0xffffff,
      map: topTex,
      roughness: 0.34,
      metalness: 0.58,
      envMapIntensity: 1.0,
    });
    const topGeo = makeCylinderDiscGeo(ctors, 1.46, 1.48, GARAGE_PLATFORM_TOP_Y, GARAGE_PLATFORM_TOP_Y - 0.008, 72, true);
    const topMesh = new ctors.Mesh(topGeo, topMat);
    topMesh.receiveShadow = true;
    spinGroup.add(topMesh);

    const skirtMat = new ctors.StdMat({
      color: 0x1e293b,
      roughness: 0.28,
      metalness: 0.82,
      envMapIntensity: 1.2,
    });
    const skirtGeo = makeCylinderDiscGeo(ctors, 1.48, 1.59, GARAGE_PLATFORM_TOP_Y - 0.004, 0.0, 72, false);
    const skirtMesh = new ctors.Mesh(skirtGeo, skirtMat);
    root.add(skirtMesh);

    // Bright subtle ice-white/cyan glowing rim ring
    const glowMat = new ctors.StdMat({
      color: 0xf8fafc,
      emissive: 0xbae6fd,
      emissiveIntensity: 2.1,
      roughness: 0.2,
      metalness: 0.1,
      side: 2,
    });
    const glowRingGeo = makeFlatRingGeo(ctors, 1.455, 1.505, GARAGE_PLATFORM_TOP_Y + 0.002, 72);
    const glowRing = new ctors.Mesh(glowRingGeo, glowMat);
    root.add(glowRing);

    // Outer polished bevel collar
    const outerMat = new ctors.StdMat({
      color: 0x334155,
      roughness: 0.26,
      metalness: 0.85,
      side: 2,
    });
    const outerRingGeo = makeFlatRingGeo(ctors, 1.52, 1.61, 0.012, 72);
    const outerRing = new ctors.Mesh(outerRingGeo, outerMat);
    root.add(outerRing);

    // Soft grounded floor halo
    const haloTex = createGarageHaloTexture(ctors);
    const haloMat = new ctors.StdMat({
      color: 0xffffff,
      map: haloTex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      roughness: 1.0,
      metalness: 0.0,
      side: 2,
    });
    const haloGeo = makeFlatRingGeo(ctors, 1.28, 2.02, 0.005, 64);
    const haloMesh = new ctors.Mesh(haloGeo, haloMat);
    root.add(haloMesh);

    root.visible = false;
    root.userData.spinGroup = spinGroup;
    root.userData.glowMat = glowMat;
    cachedGaragePlatform = root;
    eng.scene.add(root);
    return root;
  }

  function restoreRivalKartsVisibility(eng) {
    if (!eng?.karts) return;
    for (let i = 0; i < eng.karts.length; i++) {
      const vr = eng.karts[i]?.visual?.root;
      if (vr && vr.__apexHiddenForGarage) {
        vr.visible = true;
        vr.__apexHiddenForGarage = false;
      }
    }
  }

  function syncGarageTurntable(eng, dtRaw) {
    if (!eng?.scene || !Array.isArray(eng.karts)) return;
    const isGarage = eng.phase === 'menu' && eng.menuCameraView === 'garage';
    const dt = Math.min(Math.max(Number(dtRaw) || 0.016, 0.001), 0.1);

    if (!isGarage) {
      if (garageState.wasActive) {
        garageState.wasActive = false;
        garageState.dragging = false;
        if (cachedGaragePlatform) cachedGaragePlatform.visible = false;
        restoreRivalKartsVisibility(eng);
      }
      return;
    }

    const playerEntity = eng.karts.find((k) => k?.state?.isPlayer);
    if (!playerEntity?.visual?.root || !playerEntity?.state) return;

    const now = performance.now();
    if (!garageState.wasActive) {
      garageState.wasActive = true;
      garageState.dragging = false;
      garageState.velocity = 0;
      garageState.lastDragAt = 0;
    }

    // Hide rivals so turntable is a clean solo showcase
    for (let i = 0; i < eng.karts.length; i++) {
      const e = eng.karts[i];
      if (!e?.state?.isPlayer && e?.visual?.root && e.visual.root.visible) {
        e.visual.root.visible = false;
        e.visual.root.__apexHiddenForGarage = true;
      }
    }

    // Auto-rotate slowly when idle, or glide with subtle drag inertia
    if (!garageState.dragging) {
      if (Math.abs(garageState.velocity) > 0.0004) {
        garageState.yaw += garageState.velocity;
        garageState.velocity *= Math.exp(-6.5 * dt);
      } else if (now - garageState.lastDragAt > 950) {
        garageState.yaw += dt * 0.34;
      }
    }

    const pState = playerEntity.state;
    const pVisual = playerEntity.visual;
    const baseHeading = Number.isFinite(pState.heading) ? pState.heading : 0;

    // Position platform directly under player kart & gently pulse rim glow
    const platform = ensureGaragePlatform(eng);
    if (platform) {
      platform.visible = true;
      platform.position.set(pState.pos.x, pState.pos.y, pState.pos.z);
      if (platform.userData.spinGroup) {
        platform.userData.spinGroup.rotation.y = garageState.yaw;
      }
      if (platform.userData.glowMat) {
        platform.userData.glowMat.emissiveIntensity = 1.9 + Math.sin(now * 0.0022) * 0.28;
      }
    }

    // Lift kart cleanly onto top of turntable and rotate kart + driver together
    pVisual.root.visible = true;
    pVisual.root.position.set(pState.pos.x, pState.pos.y + GARAGE_PLATFORM_TOP_Y, pState.pos.z);
    pVisual.root.rotation.y = baseHeading + garageState.yaw;

    // Keep steering slightly turned and subtle studio chassis grounding
    if (pVisual.chassisTiltGroup) {
      pVisual.chassisTiltGroup.rotation.x = 0;
      pVisual.chassisTiltGroup.rotation.z = 0;
    }

    // Hero 3/4 camera framing: shifts lookAt to camera-right so kart sits cleanly left of center
    const isNarrow = (window.innerWidth || 1280) < 760;
    const camDist = isNarrow ? 3.85 : 3.32;
    const camHeight = isNarrow ? 1.15 : 1.02;
    const rightOffset = isNarrow ? 0.0 : 0.62;
    const lookY = isNarrow ? 0.30 : 0.44;

    const fwdX = Math.sin(baseHeading);
    const fwdZ = Math.cos(baseHeading);
    // Right on screen when camera is at +fwd looking toward origin (-fwd): (cos(h), 0, -sin(h))
    const rightX = Math.cos(baseHeading);
    const rightZ = -Math.sin(baseHeading);

    const desiredCamX = pState.pos.x + fwdX * camDist + rightX * (rightOffset * 0.55);
    const desiredCamY = pState.pos.y + GARAGE_PLATFORM_TOP_Y + camHeight;
    const desiredCamZ = pState.pos.z + fwdZ * camDist + rightZ * (rightOffset * 0.55);

    const desiredTgtX = pState.pos.x + rightX * rightOffset;
    const desiredTgtY = pState.pos.y + GARAGE_PLATFORM_TOP_Y + lookY;
    const desiredTgtZ = pState.pos.z + rightZ * rightOffset;

    if (eng.camera) {
      const targetFov = isNarrow ? 50 : 44;
      if (Math.abs(eng.camera.fov - targetFov) > 0.1) {
        eng.camera.fov += (targetFov - eng.camera.fov) * Math.min(1, dt * 8);
        eng.camera.updateProjectionMatrix();
      }
      if (eng.camPos?.set) {
        eng.camPos.set(desiredCamX, desiredCamY, desiredCamZ);
      }
      if (eng.camTarget?.set) {
        eng.camTarget.set(desiredTgtX, desiredTgtY, desiredTgtZ);
      }
      eng.camera.position.set(desiredCamX, desiredCamY, desiredCamZ);
      eng.camera.lookAt(desiredTgtX, desiredTgtY, desiredTgtZ);
      if (eng.skyMesh?.position) {
        eng.skyMesh.position.copy(eng.camera.position);
      }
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
        upgradeAllKartsVisuals(eng);

        if (typeof eng.applyLightingPreset === 'function') {
          const origApply = eng.applyLightingPreset.bind(eng);
          eng.applyLightingPreset = (preset) => {
            const out = origApply(preset);
            try {
              applyProLightingGrade(eng);
            } catch {}
            return out;
          };
        }

        if (typeof eng.rebuildWorld === 'function') {
          const origRebuild = eng.rebuildWorld.bind(eng);
          eng.rebuildWorld = (settings) => {
            const out = origRebuild(settings);
            try {
              eng.__apexRivalStyles = null;
              eng.__apexRivalNumbers = null;
              calibrateTexturesAndMaterials(eng);
              applyProLightingGrade(eng);
              upgradeAllKartsVisuals(eng);
            } catch {}
            return out;
          };
        }

        if (typeof eng.setMenuCameraView === 'function' && !eng.__apexMenuCamHooked) {
          eng.__apexMenuCamHooked = true;
          const origSetMenuCam = eng.setMenuCameraView.bind(eng);
          eng.setMenuCameraView = (view) => {
            const out = origSetMenuCam(view);
            try {
              if (view === 'garage') {
                garageState.dragging = false;
                garageState.velocity = 0;
                garageState.lastDragAt = 0;
              } else {
                garageState.wasActive = false;
                garageState.dragging = false;
                if (cachedGaragePlatform) cachedGaragePlatform.visible = false;
                restoreRivalKartsVisibility(eng);
              }
            } catch {}
            return out;
          };
        }

        if (typeof eng.updateCustomization === 'function' && !eng.__apexCustomHooked) {
          eng.__apexCustomHooked = true;
          const origUpdateCustom = eng.updateCustomization.bind(eng);
          eng.updateCustomization = (customStyle, pilotName, upgrades, completedCircuits) => {
            const inGarageLive = eng.phase === 'menu' && eng.menuCameraView === 'garage';
            let out;
            if (inGarageLive && customStyle && typeof customStyle === 'object') {
              // Fast zero-flicker live update without tearing down the turntable/world
              eng.customStyle = { ...customStyle };
              if (typeof pilotName === 'string') eng.pilotName = pilotName;
              if (upgrades && typeof upgrades === 'object') eng.upgrades = { ...upgrades };
              if (Array.isArray(completedCircuits)) eng.completedCircuits = [...completedCircuits];
            } else {
              out = origUpdateCustom(customStyle, pilotName, upgrades, completedCircuits);
            }
            if (!isSyncingCustomFromEngine && customStyle && typeof customStyle === 'object') {
              isSyncingCustomFromEngine = true;
              try {
                if (customStyle.primary) state.kartColor = normalizeHexColor(customStyle.primary, state.kartColor);
                if (customStyle.secondary) state.suitColor = normalizeHexColor(customStyle.secondary, state.suitColor);
                if (customStyle.accent) state.helmetColor = normalizeHexColor(customStyle.accent, state.helmetColor);
                if (customStyle.number !== undefined && customStyle.number !== '') {
                  state.kartNumber = normalizeKartNumber(customStyle.number, state.kartNumber);
                }
                if (typeof pilotName === 'string' && pilotName.trim()) {
                  state.pilotName = pilotName.trim().slice(0, 18);
                  try { localStorage.setItem(STORAGE_PILOT, state.pilotName); } catch {}
                }
                persistCustomizationStorage();
                updateHomeCustomUI();
                refreshPlayerCustomization();
              } catch {} finally {
                isSyncingCustomFromEngine = false;
              }
            }
            return out;
          };
        }

        if (typeof eng.syncOnlinePlayers === 'function') {
          const origSync = eng.syncOnlinePlayers.bind(eng);
          eng.syncOnlinePlayers = (players) => {
            const out = origSync(players);
            try {
              upgradeAllKartsVisuals(eng);
            } catch {}
            return out;
          };
        }

        if (typeof eng.syncVisualsAndCamera === 'function' && !eng.__apexGlbSyncHooked) {
          eng.__apexGlbSyncHooked = true;
          const origSyncVisuals = eng.syncVisualsAndCamera.bind(eng);
          eng.syncVisualsAndCamera = (dt) => {
            const out = origSyncVisuals(dt);
            try {
              syncAllGlbVisuals(eng);
              syncGarageTurntable(eng, dt);
            } catch {}
            return out;
          };
        }

        if (typeof eng.onRaceFinished === 'function' && !eng.__apexCareerHooked) {
          eng.__apexCareerHooked = true;
          const origFinished = eng.onRaceFinished.bind(eng);
          eng.onRaceFinished = (payload) => {
            try {
              if (state.activeCareerSession && state.activeCareerSession.stage === 'race') {
                handleCareerRaceFinished(payload);
              }
            } catch (err) {
              console.warn('Career finish handler skipped:', err?.message || err);
            }
            return origFinished(payload);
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
    state.googleUser = d.user
      ? {
          ...d.user,
          displayName: typeof d.user.displayName === 'string' ? d.user.displayName.trim() : '',
          email: typeof d.user.email === 'string' ? d.user.email.trim() : '',
          photoURL: typeof d.user.photoURL === 'string' ? d.user.photoURL.trim() : '',
        }
      : null;
    state.googleProfile = d.profile || null;
    state.googleCircuitRecords = d.circuitRecords || {};
    state.googleHistory = d.history || [];

    if (state.googleUser && state.googleProfile) {
      const emailPrefix = state.googleUser.email ? state.googleUser.email.split('@')[0] : '';
      const profName = typeof state.googleProfile.displayName === 'string' ? state.googleProfile.displayName.trim() : '';
      const mergedName = String(
        profName ||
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
    ensureCareer();
    buildTopBar();
    buildDriveHud();
    buildCareerPracticeBar();
    buildCineVignette();
    buildPitRadioBanner();
    buildOnlineMicButton();
    installStoryTabInterceptor();
    startPhaseLoop();
    setupConnectivityIndicator();
    loadPilotRecords(state.pilotName);
    loadCustomTracks();
    syncPendingRecords();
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

  function setupConnectivityIndicator() {
    let badge = document.getElementById('apex-net-status');
    if (!badge) {
      badge = document.createElement('div');
      badge.id = 'apex-net-status';
      badge.style.cssText = [
        'position:fixed',
        'left:12px',
        'bottom:12px',
        'z-index:9999',
        'display:none',
        'align-items:center',
        'gap:7px',
        'padding:6px 11px',
        'border-radius:999px',
        'font-family:"Plus Jakarta Sans",system-ui,sans-serif',
        'font-size:11px',
        'font-weight:700',
        'letter-spacing:0.01em',
        'pointer-events:none',
        'box-shadow:0 8px 20px rgba(0,0,0,0.45)',
        'border:1px solid rgba(251,191,36,0.45)',
        'background:rgba(15,23,42,0.92)',
        'color:#fde68a',
        'transition:opacity 0.25s ease',
      ].join(';');
      document.body.appendChild(badge);
    }

    let hideTimer = null;
    const render = (online, message) => {
      if (hideTimer) {
        clearTimeout(hideTimer);
        hideTimer = null;
      }
      if (!online) {
        badge.style.display = 'inline-flex';
        badge.style.borderColor = 'rgba(251,191,36,0.5)';
        badge.style.color = '#fde68a';
        badge.innerHTML = '<span style="width:7px;height:7px;border-radius:999px;background:#fbbf24;display:inline-block"></span>Sin conexión · Modo local activo';
      } else if (message) {
        badge.style.display = 'inline-flex';
        badge.style.borderColor = 'rgba(52,211,153,0.5)';
        badge.style.color = '#a7f3d0';
        badge.textContent = '';
        const dot = document.createElement('span');
        dot.style.cssText = 'width:7px;height:7px;border-radius:999px;background:#34d399;display:inline-block';
        const txt = document.createElement('span');
        txt.textContent = message;
        badge.appendChild(dot);
        badge.appendChild(txt);
        hideTimer = setTimeout(() => {
          badge.style.display = 'none';
        }, 2800);
      } else {
        badge.style.display = 'none';
      }
    };

    if (!isBrowserOnline()) {
      render(false);
    }

    window.addEventListener('offline', () => {
      render(false);
    });

    window.addEventListener('online', async () => {
      const pending = readPendingRecords().length;
      render(true, pending > 0 ? 'Conexión restaurada · Sincronizando récords...' : 'Conexión restaurada');
      const synced = await syncPendingRecords();
      await loadCustomTracks();
      await loadPilotRecords(state.pilotName);
      if (synced > 0) {
        render(true, `${synced} récord(s) sincronizado(s)`);
      }
    });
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
