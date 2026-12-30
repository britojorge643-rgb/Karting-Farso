(() => {
  'use strict';

  const STORAGE_KEY = 'apex_ui_sfx_prefs_v1';
  const DEFAULT_PREFS = { volume: 0.45, muted: false };

  function clamp01(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return DEFAULT_PREFS.volume;
    return Math.max(0, Math.min(1, v));
  }

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_PREFS };
      const parsed = JSON.parse(raw);
      return {
        volume: clamp01(parsed?.volume ?? DEFAULT_PREFS.volume),
        muted: !!parsed?.muted,
      };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }

  function savePrefs() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {}
  }

  const prefs = loadPrefs();
  let ctx = null;
  let unlocked = false;
  let pendingConnectChime = false;
  let lastTickAt = 0;
  let lastMoveAt = 0;
  let suppressClickSoundUntil = 0;
  let lastKeyboardFocusEl = null;
  let settingsModalOpen = false;
  let settingsPrevFocus = null;

  function getAudioCtx() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      return ctx;
    } catch {
      return null;
    }
  }

  function canPlay(ignoreUiMute) {
    if (!ignoreUiMute && (prefs.muted || prefs.volume <= 0.001)) return false;
    if (!unlocked) return false;
    const c = getAudioCtx();
    return !!(c && c.state === 'running');
  }

  function unlock() {
    const c = getAudioCtx();
    if (!c) return false;
    try {
      if (c.state === 'suspended') {
        const res = c.resume();
        if (res && typeof res.then === 'function') {
          res.then(() => {
            if (c.state === 'running') {
              unlocked = true;
              if (pendingConnectChime) {
                pendingConnectChime = false;
                playConnect();
              }
            }
          }).catch(() => {});
        }
      }
      if (c.state === 'running') {
        unlocked = true;
        if (pendingConnectChime) {
          pendingConnectChime = false;
          playConnect();
        }
        return true;
      }
    } catch {}
    return unlocked;
  }

  function uiGain(scale = 1) {
    // Low, gentle master scaling so volume=1.0 stays comfortable (~0.16 peak)
    return Math.max(0.0005, prefs.volume * 0.16 * scale);
  }

  function tone({
    freq = 440,
    freqEnd = null,
    type = 'sine',
    duration = 0.06,
    delay = 0,
    gain = 1,
    attack = 0.006,
    filterHz = 0,
    countdownBoost = false,
  }) {
    if (!canPlay(false)) return;
    const c = ctx;
    if (!c) return;
    try {
      const start = c.currentTime + Math.max(0, delay);
      const end = start + Math.max(0.02, duration);
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(40, freq), start);
      if (freqEnd !== null && Number.isFinite(freqEnd)) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), end);
      }

      const peak = countdownBoost
        ? Math.max(0.0005, prefs.volume * 0.24 * gain)
        : uiGain(gain);

      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(peak, start + Math.min(attack, duration * 0.4));
      g.gain.exponentialRampToValueAtTime(0.0001, end);

      if (filterHz > 0) {
        const flt = c.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.setValueAtTime(filterHz, start);
        osc.connect(flt);
        flt.connect(g);
      } else {
        osc.connect(g);
      }
      g.connect(c.destination);
      osc.start(start);
      osc.stop(end + 0.015);
    } catch {}
  }

  function playMove(dir = 'down') {
    const now = performance.now();
    if (now - lastMoveAt < 38) return;
    lastMoveAt = now;
    if (!canPlay(false)) return;
    let f0 = 430;
    let f1 = 395;
    if (dir === 'up') {
      f0 = 560;
      f1 = 605;
    } else if (dir === 'down') {
      f0 = 415;
      f1 = 372;
    } else if (dir === 'left') {
      f0 = 495;
      f1 = 465;
    } else if (dir === 'right') {
      f0 = 465;
      f1 = 500;
    }
    tone({ freq: f0, freqEnd: f1, type: 'sine', duration: 0.052, gain: 0.72, attack: 0.005, filterHz: 1800 });
    tone({ freq: f0 * 0.5, freqEnd: f1 * 0.5, type: 'triangle', duration: 0.045, gain: 0.16, attack: 0.005, filterHz: 1100 });
  }

  function playConfirm() {
    if (!canPlay(false)) return;
    tone({ freq: 560, freqEnd: 590, type: 'sine', duration: 0.055, delay: 0, gain: 0.78, attack: 0.004 });
    tone({ freq: 790, freqEnd: 830, type: 'triangle', duration: 0.085, delay: 0.048, gain: 0.68, attack: 0.005, filterHz: 2600 });
  }

  function playBack() {
    if (!canPlay(false)) return;
    tone({ freq: 440, freqEnd: 295, type: 'sine', duration: 0.095, delay: 0, gain: 0.75, attack: 0.005, filterHz: 1600 });
    tone({ freq: 220, freqEnd: 155, type: 'triangle', duration: 0.085, delay: 0.01, gain: 0.22, attack: 0.005, filterHz: 900 });
  }

  function playTick() {
    const now = performance.now();
    if (now - lastTickAt < 34) return;
    lastTickAt = now;
    if (!canPlay(false)) return;
    tone({ freq: 780, freqEnd: 620, type: 'triangle', duration: 0.028, gain: 0.58, attack: 0.003, filterHz: 2400 });
  }

  function playError() {
    if (!canPlay(false)) return;
    tone({ freq: 175, freqEnd: 145, type: 'sawtooth', duration: 0.085, delay: 0, gain: 0.55, attack: 0.005, filterHz: 520 });
    tone({ freq: 142, freqEnd: 112, type: 'sawtooth', duration: 0.115, delay: 0.085, gain: 0.5, attack: 0.005, filterHz: 460 });
  }

  function playCountdown(isGo = false) {
    // Honor both UI mute and global game mute if the engine audio is muted
    const engMuted = !!window.__APEX_ENGINE__?.audio?.muted;
    if (engMuted) return;
    if (!canPlay(false)) return;
    if (isGo) {
      tone({ freq: 920, freqEnd: 940, type: 'sine', duration: 0.48, delay: 0, gain: 0.95, attack: 0.008, countdownBoost: true });
      tone({ freq: 1380, freqEnd: 1400, type: 'triangle', duration: 0.34, delay: 0, gain: 0.26, attack: 0.01, filterHz: 3200, countdownBoost: true });
    } else {
      tone({ freq: 460, freqEnd: 452, type: 'sine', duration: 0.15, delay: 0, gain: 0.88, attack: 0.008, countdownBoost: true });
      tone({ freq: 230, freqEnd: 226, type: 'triangle', duration: 0.12, delay: 0, gain: 0.18, attack: 0.008, filterHz: 900, countdownBoost: true });
    }
  }

  function playConnect() {
    if (!unlocked || !ctx || ctx.state !== 'running') {
      pendingConnectChime = true;
      return;
    }
    if (prefs.muted || prefs.volume <= 0.001) return;
    tone({ freq: 523.25, type: 'sine', duration: 0.075, delay: 0, gain: 0.65, attack: 0.006 });
    tone({ freq: 659.25, type: 'sine', duration: 0.08, delay: 0.068, gain: 0.68, attack: 0.006 });
    tone({ freq: 783.99, type: 'triangle', duration: 0.13, delay: 0.136, gain: 0.58, attack: 0.008, filterHz: 2600 });
  }

  function setVolume(v) {
    prefs.volume = clamp01(v);
    savePrefs();
    syncSettingsDom();
  }

  function setMuted(m) {
    prefs.muted = !!m;
    savePrefs();
    syncSettingsDom();
  }

  function toggleMute() {
    setMuted(!prefs.muted);
    return prefs.muted;
  }

  function injectStyles() {
    if (document.getElementById('apex-ui-sfx-style')) return;
    const style = document.createElement('style');
    style.id = 'apex-ui-sfx-style';
    style.textContent = `
      .apex-gp-focus {
        outline: 2px solid #facc15 !important;
        outline-offset: 2px !important;
        box-shadow: 0 0 0 4px rgba(250, 204, 21, 0.28) !important;
      }
      #apex-ui-settings-backdrop {
        position: fixed;
        inset: 0;
        z-index: 9998;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 16px;
        background: rgba(4, 7, 14, 0.78);
        backdrop-filter: blur(8px);
      }
      #apex-ui-settings-backdrop.open {
        display: flex;
      }
      .apex-sfx-modal {
        width: min(460px, 100%);
        max-height: 90vh;
        overflow-y: auto;
        background: linear-gradient(180deg, #111827 0%, #0b0e14 100%);
        border: 1px solid rgba(250, 204, 21, 0.34);
        border-radius: 16px;
        padding: 18px;
        color: #f8fafc;
        box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
        font-family: "Plus Jakarta Sans", system-ui, sans-serif;
      }
      .apex-sfx-hdr {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 14px;
      }
      .apex-sfx-title {
        font-family: "Chakra Petch", sans-serif;
        font-size: 21px;
        font-weight: 700;
        letter-spacing: 0.04em;
        color: #facc15;
        line-height: 1.1;
      }
      .apex-sfx-sub {
        font-size: 11.5px;
        color: #94a3b8;
        margin-top: 3px;
      }
      .apex-sfx-card {
        background: rgba(255, 255, 255, 0.04);
        border: 1px solid rgba(255, 255, 255, 0.1);
        border-radius: 12px;
        padding: 12px;
        margin-bottom: 10px;
      }
      .apex-sfx-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      .apex-sfx-slider {
        width: 100%;
        margin-top: 10px;
        accent-color: #facc15;
        height: 6px;
        cursor: pointer;
      }
      .apex-sfx-btn {
        background: #1a2232;
        border: 1px solid rgba(255, 255, 255, 0.16);
        color: #f1f5f9;
        border-radius: 10px;
        padding: 7px 12px;
        font-family: "Chakra Petch", sans-serif;
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.04em;
        cursor: pointer;
        transition: all 0.14s ease;
      }
      .apex-sfx-btn:hover { border-color: #facc15; color: #fff; }
      .apex-sfx-btn.active {
        background: linear-gradient(135deg, #16a34a 0%, #15803d 100%);
        border-color: #4ade80;
        color: #fff;
      }
      .apex-sfx-btn.muted {
        background: linear-gradient(135deg, #b91c1c 0%, #991b1b 100%);
        border-color: #f87171;
        color: #fff;
      }
      .apex-sfx-test-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 6px;
        margin-top: 8px;
      }
      .apex-sfx-test-grid .apex-sfx-btn {
        padding: 6px 8px;
        font-size: 11px;
      }
    `;
    document.head.appendChild(style);
  }

  function syncSettingsDom() {
    const slider = document.getElementById('apex-sfx-volume');
    const pct = document.getElementById('apex-sfx-pct');
    const muteBtn = document.getElementById('apex-sfx-mute-btn');
    const pctVal = Math.round(prefs.volume * 100);
    if (slider && Math.abs(Number(slider.value) - pctVal) >= 1) {
      slider.value = String(pctVal);
    }
    if (pct) pct.textContent = prefs.muted ? 'Silenciado' : `${pctVal}%`;
    if (muteBtn) {
      muteBtn.textContent = prefs.muted ? 'SILENCIADO' : 'ACTIVADO';
      muteBtn.classList.toggle('muted', prefs.muted);
      muteBtn.classList.toggle('active', !prefs.muted);
      muteBtn.setAttribute('aria-pressed', prefs.muted ? 'true' : 'false');
    }
    const qApi = window.__APEX_QUALITY__;
    const qInfo = document.getElementById('apex-quality-info');
    if (qApi) {
      const st = qApi.getState();
      const labels = { low: 'Baja', medium: 'Media', high: 'Alta' };
      if (qInfo) {
        qInfo.textContent = st.pref === 'auto'
          ? `Automático · Activa: ${labels[st.tier] || st.tier}`
          : `Manual · Activa: ${labels[st.tier] || st.tier}`;
      }
      document.querySelectorAll('[data-apex-quality-opt]').forEach((btn) => {
        const opt = btn.getAttribute('data-apex-quality-opt');
        const active = opt === st.pref;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }
  }

  function ensureSettingsModal() {
    injectStyles();
    let bd = document.getElementById('apex-ui-settings-backdrop');
    if (bd) return bd;
    bd = document.createElement('div');
    bd.id = 'apex-ui-settings-backdrop';
    bd.setAttribute('role', 'dialog');
    bd.setAttribute('aria-modal', 'true');
    bd.setAttribute('aria-label', 'Ajustes de interfaz');
    bd.innerHTML = `
      <div class="apex-sfx-modal">
        <div class="apex-sfx-hdr">
          <div>
            <div class="apex-sfx-title">AJUSTES</div>
            <div class="apex-sfx-sub">Sonidos de interfaz y control con mando</div>
          </div>
          <button type="button" class="apex-sfx-btn" id="apex-sfx-close" data-sfx-role="back">Cerrar</button>
        </div>

        <div class="apex-sfx-card">
          <div class="apex-sfx-row">
            <div>
              <div style="font-size:13px;font-weight:700;color:#fff">Volumen de interfaz</div>
              <div style="font-size:11px;color:#94a3b8">Se guarda automáticamente en este dispositivo</div>
            </div>
            <span id="apex-sfx-pct" style="font-family:'JetBrains Mono',monospace;font-size:13px;font-weight:700;color:#facc15;min-width:68px;text-align:right">45%</span>
          </div>
          <input id="apex-sfx-volume" class="apex-sfx-slider" type="range" min="0" max="100" step="5" value="45" aria-label="Volumen de interfaz" />
        </div>

        <div class="apex-sfx-card">
          <div class="apex-sfx-row">
            <div>
              <div style="font-size:13px;font-weight:700;color:#fff">Silenciar interfaz</div>
              <div style="font-size:11px;color:#94a3b8">Desactiva blips, clicks y avisos de menú</div>
            </div>
            <button type="button" class="apex-sfx-btn active" id="apex-sfx-mute-btn" data-sfx-role="tick">ACTIVADO</button>
          </div>
        </div>

        <div class="apex-sfx-card">
          <div class="apex-sfx-row" style="margin-bottom:8px">
            <div>
              <div style="font-size:13px;font-weight:700;color:#fff">Calidad gráfica</div>
              <div id="apex-quality-info" style="font-size:11px;color:#94a3b8">Automático según tu equipo</div>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px">
            <button type="button" class="apex-sfx-btn active" data-apex-quality-opt="auto" data-sfx-role="tick">Auto</button>
            <button type="button" class="apex-sfx-btn" data-apex-quality-opt="low" data-sfx-role="tick">Baja</button>
            <button type="button" class="apex-sfx-btn" data-apex-quality-opt="medium" data-sfx-role="tick">Media</button>
            <button type="button" class="apex-sfx-btn" data-apex-quality-opt="high" data-sfx-role="tick">Alta</button>
          </div>
        </div>

        <div class="apex-sfx-card" style="margin-bottom:0">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#94a3b8">Probar sonidos</div>
          <div class="apex-sfx-test-grid">
            <button type="button" class="apex-sfx-btn" data-sfx-test="up">Subir</button>
            <button type="button" class="apex-sfx-btn" data-sfx-test="down">Bajar</button>
            <button type="button" class="apex-sfx-btn" data-sfx-test="confirm">Confirmar</button>
            <button type="button" class="apex-sfx-btn" data-sfx-test="back">Volver</button>
            <button type="button" class="apex-sfx-btn" data-sfx-test="tick">Tick</button>
            <button type="button" class="apex-sfx-btn" data-sfx-test="error">Bloqueado</button>
            <button type="button" class="apex-sfx-btn" data-sfx-test="countdown">3 · 2 · 1</button>
            <button type="button" class="apex-sfx-btn" data-sfx-test="go">Largada</button>
            <button type="button" class="apex-sfx-btn" data-sfx-test="connect">Mando</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(bd);

    bd.addEventListener('click', (e) => {
      if (e.target === bd) closeSettingsModal(true);
    });

    const closeBtn = bd.querySelector('#apex-sfx-close');
    closeBtn.addEventListener('click', () => closeSettingsModal(false));

    const slider = bd.querySelector('#apex-sfx-volume');
    slider.addEventListener('input', () => {
      unlock();
      const val = Number(slider.value) / 100;
      if (prefs.muted && val > 0) prefs.muted = false;
      setVolume(val);
      playTick();
    });

    const muteBtn = bd.querySelector('#apex-sfx-mute-btn');
    muteBtn.addEventListener('click', () => {
      unlock();
      const nowMuted = toggleMute();
      if (!nowMuted) playTick();
    });

    bd.querySelectorAll('[data-apex-quality-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        unlock();
        const opt = btn.getAttribute('data-apex-quality-opt');
        if (window.__APEX_QUALITY__?.setPreference) {
          window.__APEX_QUALITY__.setPreference(opt);
          syncSettingsDom();
          playTick();
        }
      });
    });
    window.addEventListener('apex:quality-changed', syncSettingsDom);

    bd.querySelectorAll('[data-sfx-test]').forEach((btn) => {
      btn.setAttribute('data-sfx-role', 'silent');
      btn.addEventListener('click', () => {
        unlock();
        const kind = btn.getAttribute('data-sfx-test');
        if (kind === 'up') playMove('up');
        else if (kind === 'down') playMove('down');
        else if (kind === 'confirm') playConfirm();
        else if (kind === 'back') playBack();
        else if (kind === 'tick') playTick();
        else if (kind === 'error') playError();
        else if (kind === 'countdown') playCountdown(false);
        else if (kind === 'go') playCountdown(true);
        else if (kind === 'connect') playConnect();
      });
    });

    syncSettingsDom();
    return bd;
  }

  function openSettingsModal() {
    unlock();
    const bd = ensureSettingsModal();
    settingsPrevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    settingsModalOpen = true;
    syncSettingsDom();
    bd.classList.add('open');
    const slider = bd.querySelector('#apex-sfx-volume');
    if (slider) {
      setTimeout(() => {
        try {
          slider.focus({ preventScroll: true });
          markGamepadFocus(slider);
        } catch {}
      }, 0);
    }
  }

  function closeSettingsModal(playSound = false) {
    const bd = document.getElementById('apex-ui-settings-backdrop');
    if (!bd || !settingsModalOpen) return;
    settingsModalOpen = false;
    bd.classList.remove('open');
    clearGamepadFocus();
    if (playSound) playBack();
    if (settingsPrevFocus && document.contains(settingsPrevFocus)) {
      try { settingsPrevFocus.focus({ preventScroll: true }); } catch {}
    }
  }

  // Classify clicked controls cleanly across all screens (main menu, garage, online, ranking, pause, settings)
  function isInGameplayHud(el) {
    return !!(el && el.closest && (el.closest('#apex-drive-hud') || el.closest('#apex-online-mic-btn')));
  }

  function isButtonLike(el) {
    if (!el || !el.closest) return null;
    return el.closest('button, [role="button"], [role="tab"], input[type="color"], input[type="checkbox"]');
  }

  function isDisabledEl(el) {
    if (!el) return false;
    if (el.disabled) return true;
    if (el.getAttribute && el.getAttribute('aria-disabled') === 'true') return true;
    if (el.classList && el.classList.contains('disabled')) return true;
    return false;
  }

  function classifyControl(el) {
    if (!el) return 'confirm';
    const explicit = el.getAttribute?.('data-sfx-role');
    if (explicit) return explicit;
    if (isDisabledEl(el)) return 'error';
    if (el.id === 'apex-m-close' || el.id === 'apex-sfx-close') return 'back';
    if (el.classList?.contains('apex-swatch') || el.classList?.contains('apex-quick-num-btn') || el.classList?.contains('apex-mode-btn') || el.classList?.contains('apex-rank-tab')) {
      return 'tick';
    }
    const type = (el.getAttribute?.('type') || '').toLowerCase();
    if (type === 'color' || type === 'checkbox' || type === 'range') return 'tick';

    const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    const title = (el.getAttribute?.('title') || '').trim();
    const aria = (el.getAttribute?.('aria-label') || '').trim();
    const combined = `${txt} ${title} ${aria}`.toLowerCase();

    // Tick: track arrows, laps − / +, color swatches without text
    if (
      txt === '−' || txt === '-' || txt === '+' ||
      txt === '←' || txt === '→' || txt === '‹' || txt === '›' || txt === '<' || txt === '>' ||
      /color|pintura|casco|traje|anterior|siguiente|vuelta/i.test(aria || title)
    ) {
      return 'tick';
    }
    if (txt === '' && (el.style?.backgroundColor || el.style?.background)) {
      return 'tick';
    }

    // Back / Cancel / Close
    if (
      /^(←\s*)?(volver|cerrar|cancelar|salir|atrás|atras|descartar|no)$/i.test(txt) ||
      /volver al menú|cerrar sesión|salir de la sala|abandonar/i.test(combined) ||
      /^cerrar$|^volver$|^cancelar$/i.test(aria)
    ) {
      return 'back';
    }

    return 'confirm';
  }

  function installDomListeners() {
    const onFirstGesture = () => {
      unlock();
    };
    window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });

    // Catch disabled button presses too (pointerdown fires even when click doesn't!)
    document.addEventListener('pointerdown', (e) => {
      const target = e.target;
      if (!(target instanceof Element)) return;
      if (isInGameplayHud(target)) return;
      const btn = isButtonLike(target);
      if (btn && isDisabledEl(btn)) {
        unlock();
        playError();
        suppressClickSoundUntil = performance.now() + 180;
      }
    }, true);

    document.addEventListener('click', (e) => {
      const target = e.target;
      if (!(target instanceof Element)) return;
      if (isInGameplayHud(target)) return;
      if (performance.now() < suppressClickSoundUntil) return;
      const btn = isButtonLike(target);
      if (!btn) return;
      unlock();
      const role = classifyControl(btn);
      if (role === 'silent') return;
      if (role === 'error') playError();
      else if (role === 'back') playBack();
      else if (role === 'tick') playTick();
      else playConfirm();
    }, true);

    document.addEventListener('change', (e) => {
      const target = e.target;
      if (!(target instanceof Element)) return;
      if (isInGameplayHud(target)) return;
      if (target.id === 'apex-sfx-volume') return;
      if (target.matches('select, input[type="color"], input[type="checkbox"], input[type="radio"]')) {
        unlock();
        playTick();
      }
    }, true);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && settingsModalOpen) {
        e.preventDefault();
        e.stopPropagation();
        closeSettingsModal(true);
        return;
      }
      if (e.repeat) return;
      const eng = window.__APEX_ENGINE__;
      const isActiveRace = eng && (eng.phase === 'racing' || eng.phase === 'countdown') && !settingsModalOpen && !document.getElementById('apex-modal-backdrop')?.classList.contains('open');
      if (isActiveRace) return;
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const ae = document.activeElement;
        if (ae && ae.tagName === 'INPUT' && ae.type === 'text') return;
        const dir = e.key === 'ArrowUp' ? 'up' : e.key === 'ArrowDown' ? 'down' : e.key === 'ArrowLeft' ? 'left' : 'right';
        setTimeout(() => {
          const next = document.activeElement;
          if (next && next !== lastKeyboardFocusEl && next !== document.body) {
            lastKeyboardFocusEl = next;
            unlock();
            playMove(dir);
          }
        }, 0);
      }
    }, true);
  }

  // Gamepad UI navigation (edge-triggered, zero repeat when stick/d-pad is held!)
  const gpState = new Map();
  let gpFocusedEl = null;
  let gpRafId = 0;

  function clearGamepadFocus() {
    if (gpFocusedEl && gpFocusedEl.classList) {
      gpFocusedEl.classList.remove('apex-gp-focus');
    }
    gpFocusedEl = null;
  }

  function markGamepadFocus(el) {
    if (gpFocusedEl && gpFocusedEl !== el) {
      gpFocusedEl.classList.remove('apex-gp-focus');
    }
    gpFocusedEl = el;
    if (el && el.classList) {
      el.classList.add('apex-gp-focus');
    }
  }

  function isElementVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 4 && rect.height > 4 && rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth;
  }

  function getActiveScope() {
    if (settingsModalOpen) return document.getElementById('apex-ui-settings-backdrop');
    const modalBd = document.getElementById('apex-modal-backdrop');
    if (modalBd && modalBd.classList.contains('open')) return modalBd;
    const welcome = document.getElementById('pantalla-usuario');
    if (welcome && welcome.style.display !== 'none' && welcome.offsetParent !== null) return welcome;
    return document.getElementById('root') || document.body;
  }

  function isMenuNavigationAllowed() {
    if (settingsModalOpen) return true;
    const modalBd = document.getElementById('apex-modal-backdrop');
    if (modalBd && modalBd.classList.contains('open')) return true;
    const welcome = document.getElementById('pantalla-usuario');
    if (welcome && welcome.style.display !== 'none' && welcome.offsetParent !== null) return true;
    const eng = window.__APEX_ENGINE__;
    if (!eng) return true;
    return eng.phase !== 'racing' && eng.phase !== 'countdown';
  }

  function getFocusableElements(scope) {
    if (!scope) return [];
    const selector = 'button, [role="button"], [role="tab"], input:not([type="hidden"]), select, a[href]';
    return Array.from(scope.querySelectorAll(selector)).filter((el) => {
      if (isInGameplayHud(el)) return false;
      return isElementVisible(el);
    });
  }

  function moveFocusInDirection(dir) {
    const scope = getActiveScope();
    const list = getFocusableElements(scope);
    if (!list.length) return;

    const current = (gpFocusedEl && list.includes(gpFocusedEl))
      ? gpFocusedEl
      : (list.includes(document.activeElement) ? document.activeElement : null);

    // If on a range slider, Left/Right adjusts the value with a tick sound!
    if (current && current.tagName === 'INPUT' && current.type === 'range' && (dir === 'left' || dir === 'right')) {
      const step = Number(current.step) || 5;
      const min = Number(current.min) || 0;
      const max = Number(current.max) || 100;
      const prevVal = Number(current.value) || 0;
      const nextVal = Math.max(min, Math.min(max, prevVal + (dir === 'right' ? step : -step)));
      if (nextVal !== prevVal) {
        current.value = String(nextVal);
        current.dispatchEvent(new Event('input', { bubbles: true }));
      } else {
        playError();
      }
      return;
    }

    if (!current) {
      const first = list[0];
      try { first.focus({ preventScroll: true }); } catch {}
      markGamepadFocus(first);
      lastKeyboardFocusEl = first;
      playMove(dir);
      return;
    }

    const cr = current.getBoundingClientRect();
    const cx = cr.left + cr.width * 0.5;
    const cy = cr.top + cr.height * 0.5;

    let best = null;
    let bestScore = Infinity;

    for (const el of list) {
      if (el === current) continue;
      const r = el.getBoundingClientRect();
      const ex = r.left + r.width * 0.5;
      const ey = r.top + r.height * 0.5;
      const dx = ex - cx;
      const dy = ey - cy;

      if (dir === 'up' && dy >= -6) continue;
      if (dir === 'down' && dy <= 6) continue;
      if (dir === 'left' && dx >= -6) continue;
      if (dir === 'right' && dx <= 6) continue;

      const primary = (dir === 'up' || dir === 'down') ? Math.abs(dy) : Math.abs(dx);
      const secondary = (dir === 'up' || dir === 'down') ? Math.abs(dx) : Math.abs(dy);
      const score = primary + secondary * 1.9;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }

    if (!best) {
      // Gentle wrap along the list for sequential D-pad feel
      const idx = list.indexOf(current);
      if (dir === 'down' || dir === 'right') best = list[(idx + 1) % list.length];
      else best = list[(idx - 1 + list.length) % list.length];
    }

    if (best && best !== current) {
      try {
        best.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
        best.focus({ preventScroll: true });
      } catch {}
      markGamepadFocus(best);
      lastKeyboardFocusEl = best;
      playMove(dir);
    }
  }

  function triggerGamepadConfirm() {
    const scope = getActiveScope();
    const list = getFocusableElements(scope);
    const target = (gpFocusedEl && list.includes(gpFocusedEl))
      ? gpFocusedEl
      : (list.includes(document.activeElement) ? document.activeElement : list[0]);
    if (!target) return;
    if (isDisabledEl(target)) {
      playError();
      return;
    }
    suppressClickSoundUntil = performance.now() + 180;
    const role = classifyControl(target);
    if (role === 'back') playBack();
    else if (role === 'tick') playTick();
    else if (role !== 'silent') playConfirm();
    try { target.click(); } catch {}
  }

  function triggerGamepadBack() {
    if (settingsModalOpen) {
      closeSettingsModal(true);
      return;
    }
    const scope = getActiveScope();
    const backBtn = Array.from(scope?.querySelectorAll?.('button') || []).find((el) => {
      if (!isElementVisible(el)) return false;
      if (el.id === 'apex-m-close' || el.id === 'apex-sfx-close') return true;
      const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
      return /^(←\s*)?(volver|cerrar|cancelar|reanudar)$/i.test(t);
    });
    if (backBtn) {
      suppressClickSoundUntil = performance.now() + 180;
      playBack();
      try { backBtn.click(); } catch {}
    } else {
      playError();
    }
  }

  function pollGamepads() {
    try {
      if (window.__APEX_GAMEPAD__?.isCapturing?.()) {
        gpRafId = requestAnimationFrame(pollGamepads);
        return;
      }
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const menuAllowed = isMenuNavigationAllowed();
      const ACTIVATE = 0.62;
      const RELEASE = 0.36;

      for (let i = 0; i < pads.length; i++) {
        const gp = pads[i];
        if (!gp) continue;
        let st = gpState.get(gp.index);
        if (!st) {
          st = { dirX: 0, dirY: 0, a: false, b: false };
          gpState.set(gp.index, st);
        }

        const anyPressed = gp.buttons.some((b) => b && b.pressed);
        if (anyPressed && !unlocked) unlock();

        // Compute latched directional state with hysteresis (prevents repeat while held!)
        const up = !!gp.buttons[12]?.pressed;
        const down = !!gp.buttons[13]?.pressed;
        const left = !!gp.buttons[14]?.pressed;
        const right = !!gp.buttons[15]?.pressed;
        const ax = Number(gp.axes?.[0] || 0);
        const ay = Number(gp.axes?.[1] || 0);

        let nextX = st.dirX;
        if (left || ax < -ACTIVATE) nextX = -1;
        else if (right || ax > ACTIVATE) nextX = 1;
        else if (!left && !right && Math.abs(ax) < RELEASE) nextX = 0;

        let nextY = st.dirY;
        if (up || ay < -ACTIVATE) nextY = -1;
        else if (down || ay > ACTIVATE) nextY = 1;
        else if (!up && !down && Math.abs(ay) < RELEASE) nextY = 0;

        const aPressed = !!gp.buttons[0]?.pressed;
        const bPressed = !!gp.buttons[1]?.pressed;

        if (menuAllowed) {
          if (nextY !== st.dirY && nextY !== 0) {
            moveFocusInDirection(nextY < 0 ? 'up' : 'down');
          } else if (nextX !== st.dirX && nextX !== 0) {
            moveFocusInDirection(nextX < 0 ? 'left' : 'right');
          }
          if (aPressed && !st.a) triggerGamepadConfirm();
          if (bPressed && !st.b) triggerGamepadBack();
        } else {
          clearGamepadFocus();
        }

        st.dirX = nextX;
        st.dirY = nextY;
        st.a = aPressed;
        st.b = bPressed;
      }
    } catch {}
    gpRafId = requestAnimationFrame(pollGamepads);
  }

  function init() {
    injectStyles();
    installDomListeners();

    window.addEventListener('gamepadconnected', () => {
      if (!window.__APEX_GAMEPAD__) playConnect();
    });
    window.addEventListener('gamepaddisconnected', (e) => {
      if (e?.gamepad) gpState.delete(e.gamepad.index);
      clearGamepadFocus();
    });

    if (!gpRafId) gpRafId = requestAnimationFrame(pollGamepads);
  }

  window.__APEX_UI_SFX__ = {
    getPrefs: () => ({ ...prefs }),
    setVolume,
    setMuted,
    toggleMute,
    unlock,
    playMove,
    playConfirm,
    playBack,
    playTick,
    playError,
    playCountdown,
    playConnect,
    openSettingsModal,
    closeSettingsModal,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
