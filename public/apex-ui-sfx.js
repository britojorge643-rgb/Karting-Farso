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
      tone({ freq: 920, freqEnd: 940, type: 'sine', duration: 0.74, delay: 0, gain: 0.96, attack: 0.008, countdownBoost: true });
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
    const cApi = window.__APEX_CONTROLS__;
    if (cApi) {
      const cs = cApi.get();
      const sEl = document.getElementById('apex-ctrl-sens');
      const sVal = document.getElementById('apex-ctrl-sens-val');
      const dEl = document.getElementById('apex-ctrl-deadzone');
      const dVal = document.getElementById('apex-ctrl-deadzone-val');
      if (sEl && Math.abs(Number(sEl.value) - cs.steerSensitivity) > 0.01) sEl.value = cs.steerSensitivity.toFixed(1);
      if (sVal) sVal.textContent = cApi.formatSens(cs.steerSensitivity);
      const dzPct = Math.round(cs.steerDeadzone * 100);
      if (dEl && Math.abs(Number(dEl.value) - dzPct) >= 1) dEl.value = String(dzPct);
      if (dVal) dVal.textContent = dzPct + '%';
      document.querySelectorAll('[data-apex-sens-preset]').forEach((btn) => {
        const pv = Number(btn.getAttribute('data-apex-sens-preset'));
        const active = Math.abs(pv - cs.steerSensitivity) < 0.05;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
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

        <div class="apex-sfx-card" id="apex-ctrl-card">
          <div class="apex-sfx-row">
            <div>
              <div style="font-size:13px;font-weight:700;color:#fff">Sensibilidad de dirección</div>
              <div style="font-size:11px;color:#94a3b8">Afecta teclado, táctil, inclinación y mando</div>
            </div>
            <span id="apex-ctrl-sens-val" style="font-family:'JetBrains Mono',monospace;font-size:14px;font-weight:800;color:#facc15;min-width:54px;text-align:right">1,0x</span>
          </div>
          <input id="apex-ctrl-sens" class="apex-sfx-slider" type="range" min="0.5" max="2.0" step="0.1" value="1.0" aria-label="Sensibilidad de dirección" />
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:8px">
            <button type="button" class="apex-sfx-btn" data-apex-sens-preset="0.7" data-sfx-role="tick">Suave (0,7)</button>
            <button type="button" class="apex-sfx-btn active" data-apex-sens-preset="1.0" data-sfx-role="tick">Normal (1,0)</button>
            <button type="button" class="apex-sfx-btn" data-apex-sens-preset="1.5" data-sfx-role="tick">Ágil (1,5)</button>
          </div>
          <div class="apex-sfx-row" style="margin-top:12px">
            <div>
              <div style="font-size:12px;font-weight:700;color:#e2e8f0">Zona muerta</div>
              <div style="font-size:10px;color:#94a3b8">Evita desvíos leves cuando no tocas nada</div>
            </div>
            <span id="apex-ctrl-deadzone-val" style="font-family:'JetBrains Mono',monospace;font-size:12px;font-weight:700;color:#cbd5e1;min-width:44px;text-align:right">5%</span>
          </div>
          <input id="apex-ctrl-deadzone" class="apex-sfx-slider" type="range" min="0" max="25" step="1" value="5" aria-label="Zona muerta de dirección" />
          <button type="button" class="apex-sfx-btn" id="apex-ctrl-test-btn" data-sfx-role="confirm" style="width:100%;margin-top:10px;background:rgba(250,204,21,0.14);border-color:rgba(250,204,21,0.55);color:#fde047;font-weight:800">Probar en vuelta libre</button>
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
    window.addEventListener('apex:controls-changed', syncSettingsDom);
    const sensSlider = bd.querySelector('#apex-ctrl-sens');
    if (sensSlider) {
      sensSlider.addEventListener('input', () => {
        unlock();
        window.__APEX_CONTROLS__?.set({ steerSensitivity: Number(sensSlider.value) });
        syncSettingsDom();
      });
    }
    const dzSlider = bd.querySelector('#apex-ctrl-deadzone');
    if (dzSlider) {
      dzSlider.addEventListener('input', () => {
        unlock();
        window.__APEX_CONTROLS__?.set({ steerDeadzone: Number(dzSlider.value) / 100 });
        syncSettingsDom();
      });
    }
    bd.querySelectorAll('[data-apex-sens-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        unlock();
        const pv = Number(btn.getAttribute('data-apex-sens-preset'));
        window.__APEX_CONTROLS__?.set({ steerSensitivity: pv });
        syncSettingsDom();
        playTick();
      });
    });
    const testBtn = bd.querySelector('#apex-ctrl-test-btn');
    if (testBtn) {
      testBtn.addEventListener('click', () => {
        unlock();
        playConfirm();
        window.__APEX_CONTROLS__?.startTestLap?.();
      });
    }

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

  // Shared steering sensitivity & deadzone preferences (instant apply + localStorage)
  (function initApexControls() {
    const CTRL_KEY = 'apex_karting_controls_v1';
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    function load() {
      try {
        const raw = JSON.parse(localStorage.getItem(CTRL_KEY) || '{}');
        const sens = Number(raw.steerSensitivity);
        const dz = Number(raw.steerDeadzone);
        return {
          steerSensitivity: Number.isFinite(sens) ? Math.round(clamp(sens, 0.5, 2.0) * 10) / 10 : 1.0,
          steerDeadzone: Number.isFinite(dz) ? Math.round(clamp(dz, 0, 0.25) * 100) / 100 : 0.05,
        };
      } catch {
        return { steerSensitivity: 1.0, steerDeadzone: 0.05 };
      }
    }
    let state = load();
    function persist() {
      try { localStorage.setItem(CTRL_KEY, JSON.stringify(state)); } catch {}
    }
    function formatSens(v) {
      const n = Number.isFinite(v) ? clamp(v, 0.5, 2.0) : 1.0;
      return n.toFixed(1).replace('.', ',') + 'x';
    }
    function applyDeadzone(raw, customDz) {
      const dz = Number.isFinite(customDz) ? clamp(customDz, 0, 0.4) : state.steerDeadzone;
      const abs = Math.abs(raw);
      if (abs <= dz) return 0;
      return Math.sign(raw) * ((abs - dz) / Math.max(0.05, 1 - dz));
    }
    function set(partial) {
      if (!partial || typeof partial !== 'object') return { ...state };
      if (partial.steerSensitivity !== undefined && Number.isFinite(Number(partial.steerSensitivity))) {
        state.steerSensitivity = Math.round(clamp(Number(partial.steerSensitivity), 0.5, 2.0) * 10) / 10;
      }
      if (partial.steerDeadzone !== undefined && Number.isFinite(Number(partial.steerDeadzone))) {
        state.steerDeadzone = Math.round(clamp(Number(partial.steerDeadzone), 0, 0.25) * 100) / 100;
      }
      persist();
      window.dispatchEvent(new CustomEvent('apex:controls-changed', { detail: { ...state } }));
      return { ...state };
    }
    let returnPill = null;
    let testReturnCtx = null;
    function removeReturnPill() {
      if (returnPill && returnPill.parentNode) returnPill.parentNode.removeChild(returnPill);
      returnPill = null;
    }
    function endTestLap(reopenSettings = true) {
      removeReturnPill();
      const ctx = testReturnCtx;
      testReturnCtx = null;
      const eng = window.__APEX_ENGINE__;
      if (eng) {
        eng._isControlsTest = false;
        if (ctx && ctx.fromPhase && ctx.fromPhase !== 'menu' && ctx.savedSettings) {
          eng.settings = { ...ctx.savedSettings };
          eng.returnToMenu?.();
        } else {
          eng.returnToMenu?.();
        }
      }
      if (reopenSettings) {
        setTimeout(() => { try { openSettingsModal(); } catch {} }, 120);
      }
    }
    function showReturnPill() {
      removeReturnPill();
      const el = document.createElement('button');
      el.type = 'button';
      el.id = 'apex-ctrl-return-btn';
      el.setAttribute('data-sfx-role', 'back');
      el.style.cssText = 'position:fixed;top:14px;right:14px;z-index:9998;display:flex;align-items:center;gap:8px;padding:8px 14px;border-radius:12px;border:1px solid rgba(250,204,21,0.65);background:rgba(11,14,20,0.92);color:#fde047;font-family:"Plus Jakarta Sans",sans-serif;font-size:12px;font-weight:800;box-shadow:0 8px 24px rgba(0,0,0,0.45);cursor:pointer;backdrop-filter:blur(8px);';
      const updateText = () => {
        const s = formatSens(state.steerSensitivity);
        el.innerHTML = '<span>Prueba · ' + s + '</span><span style="padding:2px 7px;border-radius:6px;background:#facc15;color:#0b0e14;font-weight:900">Volver</span>';
      };
      updateText();
      el.addEventListener('click', () => endTestLap(true));
      document.body.appendChild(el);
      returnPill = el;
    }
    function startTestLap() {
      const eng = window.__APEX_ENGINE__;
      if (!eng || !eng.startRace) return;
      const fromPhase = eng.phase || 'menu';
      testReturnCtx = { fromPhase, savedSettings: eng.settings ? { ...eng.settings } : null };
      const prev = eng.settings || {};
      const testSettings = {
        ...prev,
        circuitId: prev.circuitId || 'lampa_kc2',
        lighting: prev.lighting || 'day',
        difficulty: prev.difficulty || 'amateur',
        chassisBodyId: prev.chassisBodyId || 'classic',
        transmission: prev.transmission || 'auto',
        mode: 'timeTrial',
        laps: 1,
        useQualifying: false,
        aiCount: 0,
      };
      closeSettingsModal(false);
      eng._isControlsTest = true;
      eng.startRace(testSettings);
      // Skip aerial flyover for instant feel-test launch
      if (eng.flyoverActive) eng.skipFlyover?.();
      showReturnPill();
    }
    window.__APEX_CONTROLS__ = {
      get: () => ({ ...state }),
      set,
      formatSens,
      applyDeadzone,
      startTestLap,
      endTestLap,
      isTestActive: () => !!testReturnCtx,
    };
    window.addEventListener('apex:controls-changed', () => {
      if (returnPill) {
        returnPill.innerHTML = '<span>Prueba · ' + formatSens(state.steerSensitivity) + '</span><span style="padding:2px 7px;border-radius:6px;background:#facc15;color:#0b0e14;font-weight:900">Volver</span>';
      }
    });
  })();

  // === Podium Ceremony Procedural Audio (Crowd, Airhorn, Trophy, Fireworks, Coins, Unlock) ===
  function _getNoiseBuf(c, dur = 1.6) {
    const sr = c.sampleRate;
    const buf = c.createBuffer(1, Math.floor(sr * dur), sr);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.04 * w) / 1.04;
      d[i] = last * 3.0;
    }
    return buf;
  }
  function _sfxAllowed() {
    if (window.__APEX_ENGINE__?.audio?.muted) return false;
    return true;
  }
  function playCrowdCheer(intensity = 0.75, duration = 2.6) {
    if (!_sfxAllowed()) return;
    unlock();
    const c = getAudioCtx();
    if (!c || c.state !== 'running') return;
    try {
      const t = c.currentTime;
      const src = c.createBufferSource();
      src.buffer = _getNoiseBuf(c, duration + 0.2);
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(720, t);
      bp.frequency.exponentialRampToValueAtTime(1180, t + duration * 0.35);
      bp.frequency.exponentialRampToValueAtTime(640, t + duration);
      bp.Q.value = 0.65;
      const g = c.createGain();
      const peak = Math.min(0.32, Math.max(0.06, intensity * 0.24));
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.35);
      g.gain.setValueAtTime(peak * 0.85, t + duration * 0.65);
      g.gain.exponentialRampToValueAtTime(0.001, t + duration);
      src.connect(bp); bp.connect(g); g.connect(c.destination);
      src.start(t); src.stop(t + duration + 0.05);
    } catch {}
  }
  function playAirhorn() {
    if (!_sfxAllowed()) return;
    unlock();
    const c = getAudioCtx();
    if (!c || c.state !== 'running') return;
    try {
      const t = c.currentTime;
      [0, 0.26].forEach((off, idx) => {
        const dur = idx === 1 ? 0.52 : 0.19;
        [349.23, 440, 523.25].forEach((f) => {
          const o = c.createOscillator();
          const fl = c.createBiquadFilter();
          const g = c.createGain();
          o.type = 'sawtooth';
          o.frequency.setValueAtTime(f * 0.99, t + off);
          o.frequency.linearRampToValueAtTime(f, t + off + 0.04);
          fl.type = 'lowpass'; fl.frequency.value = 1850;
          g.gain.setValueAtTime(0.001, t + off);
          g.gain.linearRampToValueAtTime(0.045, t + off + 0.02);
          g.gain.exponentialRampToValueAtTime(0.001, t + off + dur);
          o.connect(fl); fl.connect(g); g.connect(c.destination);
          o.start(t + off); o.stop(t + off + dur + 0.02);
        });
      });
    } catch {}
  }
  function playTrophyLift() {
    if (!_sfxAllowed()) return;
    unlock();
    const c = getAudioCtx();
    if (!c || c.state !== 'running') return;
    try {
      const t = c.currentTime;
      // Triumphant brassy fanfare chord swell (C4-E4-G4-C5-E5)
      const notes = [261.63, 329.63, 392.0, 523.25, 659.25];
      notes.forEach((f, i) => {
        const o = c.createOscillator();
        const fl = c.createBiquadFilter();
        const g = c.createGain();
        o.type = i < 2 ? 'triangle' : 'sawtooth';
        o.frequency.setValueAtTime(f, t + i * 0.055);
        fl.type = 'lowpass';
        fl.frequency.setValueAtTime(900, t + i * 0.055);
        fl.frequency.exponentialRampToValueAtTime(2800, t + i * 0.055 + 0.45);
        g.gain.setValueAtTime(0.001, t + i * 0.055);
        g.gain.linearRampToValueAtTime(i < 2 ? 0.085 : 0.048, t + i * 0.055 + 0.08);
        g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.055 + 1.55);
        o.connect(fl); fl.connect(g); g.connect(c.destination);
        o.start(t + i * 0.055); o.stop(t + i * 0.055 + 1.6);
      });
      playCrowdCheer(0.95, 2.8);
    } catch {}
  }
  function playFireworkPop() {
    if (!_sfxAllowed()) return;
    const c = getAudioCtx();
    if (!c || c.state !== 'running') return;
    try {
      const t = c.currentTime;
      const o = c.createOscillator();
      const og = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(140, t);
      o.frequency.exponentialRampToValueAtTime(36, t + 0.18);
      og.gain.setValueAtTime(0.14, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      o.connect(og); og.connect(c.destination);
      o.start(t); o.stop(t + 0.24);
      const ns = c.createBufferSource();
      ns.buffer = _getNoiseBuf(c, 0.45);
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1600;
      const ng = c.createGain();
      ng.gain.setValueAtTime(0.08, t + 0.02);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      ns.connect(hp); hp.connect(ng); ng.connect(c.destination);
      ns.start(t + 0.02); ns.stop(t + 0.45);
    } catch {}
  }
  function playCoinTick(step = 0) {
    if (!_sfxAllowed()) return;
    const c = getAudioCtx();
    if (!c || c.state !== 'running') return;
    try {
      const t = c.currentTime;
      const base = 980 + Math.min(12, step) * 42;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(base, t);
      o.frequency.setValueAtTime(base * 1.25, t + 0.032);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.055, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      o.connect(g); g.connect(c.destination);
      o.start(t); o.stop(t + 0.12);
    } catch {}
  }
  function playUnlockChime() {
    if (!_sfxAllowed()) return;
    unlock();
    const c = getAudioCtx();
    if (!c || c.state !== 'running') return;
    try {
      const t = c.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(f, t + i * 0.09);
        g.gain.setValueAtTime(0.001, t + i * 0.09);
        g.gain.linearRampToValueAtTime(0.11, t + i * 0.09 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.09 + 0.65);
        o.connect(g); g.connect(c.destination);
        o.start(t + i * 0.09); o.stop(t + i * 0.09 + 0.68);
      });
    } catch {}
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
    playCrowdCheer,
    playAirhorn,
    playTrophyLift,
    playFireworkPop,
    playCoinTick,
    playUnlockChime,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
