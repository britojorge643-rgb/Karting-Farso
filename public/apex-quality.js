/**
 * Apex Karting 3D — Adaptive Hardware Quality & Device Safety Manager
 * Automatically detects low-end / mid-range / high-end hardware (GPU, CPU cores,
 * RAM, screen size, touch, reduced motion), manages live FPS scaling in "auto"
 * mode, applies safe global error guards, and lets players override quality
 * (Auto / Baja / Media / Alta) from the in-game Settings modal.
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'apex_quality_pref_v1';
  const VALID_PREFS = new Set(['auto', 'low', 'medium', 'high']);

  function loadPref() {
    try {
      const v = String(localStorage.getItem(STORAGE_KEY) || 'auto').toLowerCase();
      return VALID_PREFS.has(v) ? v : 'auto';
    } catch {
      return 'auto';
    }
  }

  function savePref(pref) {
    try {
      localStorage.setItem(STORAGE_KEY, pref);
    } catch {}
  }

  function detectHardware() {
    const nav = typeof navigator !== 'undefined' ? navigator : {};
    const win = typeof window !== 'undefined' ? window : {};
    const cores = Number(nav.hardwareConcurrency) || 4;
    const mem = Number(nav.deviceMemory) || 0;
    const dpr = Math.max(1, Number(win.devicePixelRatio) || 1);
    const isTouch = Boolean(
      win.matchMedia?.('(pointer: coarse)')?.matches ||
      (nav.maxTouchPoints || 0) > 1
    );
    const reducedMotion = Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

    let gpu = '';
    let maxTex = 4096;
    let isSoftwareGl = false;
    let webglOk = true;

    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      if (!gl) {
        webglOk = false;
        isSoftwareGl = true;
      } else {
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        const param = dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        gpu = String(gl.getParameter(param) || '');
        maxTex = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096;
        isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render|Microsoft Basic/i.test(gpu);
        try {
          gl.getExtension('WEBGL_lose_context')?.loseContext();
        } catch {}
      }
    } catch {
      isSoftwareGl = true;
    }

    const lowGpu = isSoftwareGl || /Intel.*(HD\s*(2\d\d\d|3\d\d\d|4\d\d\d|5\d\d\d|5\d\d|6\d\d)|UHD\s*60[05]|GMA)|Mali-4|Mali-T|Mali-G31|Mali-G51|Mali-G52|Adreno\s*(3\d\d|4\d\d|50\d|51\d)|PowerVR\s*(SGX|GE8|Rogue)/i.test(gpu);
    const highGpu = /RTX\s*\d|GTX\s*(10[678]\d|16\d\d|980)|RX\s*(5[789]\d|5\d\d\d|6\d\d\d|7\d\d\d|9\d\d\d)|Radeon\s*Pro|Apple\s*M[1-9]|Apple\s*GPU|A1[5-9]|Adreno\s*(7\d\d|8\d\d)|Immortalis|Intel.*Arc/i.test(gpu);

    let tier = 'medium';
    if (!webglOk || isSoftwareGl || maxTex < 4096 || lowGpu || (mem > 0 && mem <= 3) || cores <= 2) {
      tier = 'low';
    } else if (
      (highGpu && (!isTouch || (mem === 0 || mem >= 6))) ||
      (!isTouch && cores >= 8 && (mem === 0 || mem >= 8) && maxTex >= 8192)
    ) {
      tier = 'high';
    }

    return {
      tier,
      gpu,
      maxTex,
      cores,
      mem,
      dpr,
      isTouch,
      reducedMotion,
      isSoftwareGl,
      webglOk,
    };
  }

  const hw = detectHardware();
  let pref = loadPref();
  let activeTier = pref === 'auto' ? hw.tier : pref;
  let dynScale = 1.0;

  // Rolling FPS governor state (active only in 'auto' mode during gameplay)
  let frameAccumSec = 0;
  let frameCount = 0;
  let highFpsStreak = 0;
  let lowFpsStreak = 0;
  let lastAutoAdjustMs = 0;

  function buildProfile(tier) {
    const isTouch = hw.isTouch;
    if (tier === 'low') {
      return {
        tier: 'low',
        label: 'Baja',
        pixelRatioCap: hw.isSoftwareGl ? 0.9 : (isTouch ? 0.9 : 1.0),
        minDynamicPr: 0.72,
        antialias: false,
        shadows: !hw.isSoftwareGl,
        shadowMapSize: 512,
        shadowMapType: 1, // THREE.PCFShadowMap (keeps kart shadows on mobile)
        cameraFar: 560,
        exposure: 1.08,
        globeTexWidth: 1024,
        globeClouds: false,
        globeStars: 420,
        globeSegsW: 36,
        globeSegsH: 24,
        globeDpr: 1,
        heavyCssFx: false,
      };
    }
    if (tier === 'high') {
      return {
        tier: 'high',
        label: 'Alta',
        pixelRatioCap: isTouch ? 1.75 : 2.0,
        minDynamicPr: 1.15,
        antialias: !hw.isSoftwareGl,
        shadows: !hw.isSoftwareGl,
        shadowMapSize: hw.maxTex >= 4096 && !isTouch ? 2048 : 1536, shadowMapType: 2, // THREE.PCFShadowMap
        cameraFar: 820,
        exposure: 1.06,
        globeTexWidth: 2048,
        globeClouds: true,
        globeStars: 1350,
        globeSegsW: 64,
        globeSegsH: 48,
        globeDpr: isTouch ? 1.75 : 2,
        heavyCssFx: true,
      };
    }
    return {
      tier: 'medium',
      label: 'Media',
      pixelRatioCap: isTouch ? 1.25 : 1.5,
      minDynamicPr: 0.9,
      antialias: !hw.isSoftwareGl,
      shadows: !hw.isSoftwareGl,
      shadowMapSize: 1024, shadowMapType: 2, // THREE.PCFShadowMap
      cameraFar: 620,
      exposure: 1.06,
      globeTexWidth: 1536,
      globeClouds: true,
      globeStars: 760,
      globeSegsW: 48,
      globeSegsH: 36,
      globeDpr: isTouch ? 1.25 : 1.4,
      heavyCssFx: !hw.reducedMotion,
    };
  }

  function injectQualityStyles() {
    if (document.getElementById('apex-quality-styles')) return;
    const style = document.createElement('style');
    style.id = 'apex-quality-styles';
    style.textContent = `
      /* Low-end device performance optimizations (disables costly full-screen GPU blurs) */
      html[data-apex-quality="low"] .apex-story-event-card,
      html[data-apex-quality="low"] .apex-chip-btn,
      html[data-apex-quality="low"] #apex-news-backdrop,
      html[data-apex-quality="low"] #apex-ui-settings-backdrop,
      html[data-apex-quality="low"] #apex-modal-backdrop {
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
      }
      html[data-apex-quality="low"] .apex-news-tv-scanlines,
      html[data-apex-quality="low"] .apex-news-tv-sheen,
      html[data-apex-quality="low"] .apex-story-nebula {
        display: none !important;
      }
      html[data-apex-quality="low"] .apex-story-cta,
      html[data-apex-quality="low"] .apex-story-card.is-selected {
        animation: none !important;
      }
      @media (prefers-reduced-motion: reduce) {
        .apex-story-cta,
        .apex-story-card.is-selected,
        .apex-news-tv-sheen,
        .apex-news-live-dot {
          animation: none !important;
        }
      }
      /* Universal responsive scrollbar & safe-area polish */
      html, body {
        overscroll-behavior: none;
        -webkit-tap-highlight-color: transparent;
      }
      /* Safe-area padding on notched phones for Story Mode shell */
      @supports (padding: max(0px)) {
        .apex-story-shell {
          padding-left: max(clamp(12px, 2.2vw, 30px), env(safe-area-inset-left));
          padding-right: max(clamp(12px, 2.2vw, 30px), env(safe-area-inset-right));
          padding-top: max(10px, env(safe-area-inset-top));
          padding-bottom: max(8px, env(safe-area-inset-bottom));
        }
      }
    `;
    document.head.appendChild(style);
  }

  function applyDomAttribute() {
    if (document.documentElement) {
      document.documentElement.setAttribute('data-apex-quality', activeTier);
      document.documentElement.setAttribute('data-apex-quality-pref', pref);
    }
  }

  function getPixelRatio(width, isSoftwareGl) {
    if (isSoftwareGl || hw.isSoftwareGl) return 1;
    const prof = buildProfile(activeTier);
    const w = Number(width) || window.innerWidth || 1280;
    const smallBonus = w < 700 ? 0.92 : 1.0;
    const cap = prof.pixelRatioCap * smallBonus;
    const scaled = Math.min(hw.dpr, cap) * dynScale;
    return Math.max(prof.minDynamicPr, Math.min(cap, Number(scaled.toFixed(2))));
  }

  function getShadowConfig(isSoftwareGl) {
    const prof = buildProfile(activeTier);
    if (isSoftwareGl || hw.isSoftwareGl || !prof.shadows) {
      return { enabled: false, mapSize: 512, type: 0 };
    }
    return {
      enabled: true,
      mapSize: prof.shadowMapSize,
      type: prof.shadowMapType,
    };
  }

  function applyToEngine(eng, opts) {
    const target = eng || window.__APEX_ENGINE__;
    if (!target || target.disposed || !target.renderer) return;
    const allowShadowResize = Boolean(opts && opts.allowShadowResize);
    const prof = buildProfile(activeTier);
    try {
      const w = target.container?.clientWidth || window.innerWidth || 1280;
      const h = Math.max(1, target.container?.clientHeight || window.innerHeight || 720);
      const pr = getPixelRatio(w, target.isSoftwareGl);
      const curPr = typeof target.renderer.getPixelRatio === 'function' ? target.renderer.getPixelRatio() : pr;
      if (Math.abs(curPr - pr) > 0.04) {
        target.renderer.setPixelRatio(pr);
        target.renderer.setSize(w, h);
      }

      const sc = getShadowConfig(target.isSoftwareGl);
      if (target.renderer.shadowMap.enabled !== sc.enabled) {
        target.renderer.shadowMap.enabled = sc.enabled;
        target.renderer.shadowMap.needsUpdate = true;
      }
      if (target.renderer.shadowMap.type !== sc.type) {
        target.renderer.shadowMap.type = sc.type;
        target.renderer.shadowMap.needsUpdate = true;
      }
      if (target.sunLight) {
        target.sunLight.castShadow = sc.enabled;
        if (allowShadowResize && sc.enabled && target.sunLight.shadow) {
          if (target.sunLight.shadow.mapSize.width !== sc.mapSize) {
            target.sunLight.shadow.map?.dispose?.();
            target.sunLight.shadow.map = null;
            target.sunLight.shadow.mapSize.set(sc.mapSize, sc.mapSize);
            target.renderer.shadowMap.needsUpdate = true;
          }
        }
      }
      if (target.camera && Math.abs(target.camera.far - prof.cameraFar) > 5) {
        target.camera.far = prof.cameraFar;
        target.camera.updateProjectionMatrix();
      }
      if (typeof target.renderer.toneMappingExposure === 'number') {
        target.renderer.toneMappingExposure = prof.exposure;
      }
    } catch {}
  }

  function emitChange(opts) {
    applyDomAttribute();
    applyToEngine(null, opts);
    try {
      window.dispatchEvent(new CustomEvent('apex:quality-changed', {
        detail: {
          pref,
          tier: activeTier,
          detectedTier: hw.tier,
          dynScale,
          profile: buildProfile(activeTier),
        },
      }));
    } catch {}
  }

  function setPreference(nextPref) {
    const clean = VALID_PREFS.has(nextPref) ? nextPref : 'auto';
    pref = clean;
    savePref(clean);
    dynScale = 1.0;
    frameAccumSec = 0;
    frameCount = 0;
    highFpsStreak = 0;
    lowFpsStreak = 0;
    activeTier = clean === 'auto' ? hw.tier : clean;
    lastAutoAdjustMs = Date.now();
    emitChange({ allowShadowResize: true });
    return getState();
  }

  function sampleFrame(dt, isActiveRace) {
    if (pref !== 'auto' || !isActiveRace) return;
    if (document.hidden || !Number.isFinite(dt) || dt <= 0 || dt > 0.25) return;

    frameAccumSec += dt;
    frameCount += 1;

    if (frameAccumSec < 4.0 || frameCount < 45) return;
    const avgFps = frameCount / frameAccumSec;
    frameAccumSec = 0;
    frameCount = 0;

    const now = Date.now();
    if (now - lastAutoAdjustMs < 10000) return;

    if (avgFps < 22) {
      lowFpsStreak += 1;
      highFpsStreak = 0;
      const prof = buildProfile(activeTier);
      const nextScale = Math.max(0.75, Number((dynScale - 0.12).toFixed(2)));
      const currentPr = Math.min(hw.dpr, prof.pixelRatioCap) * dynScale;
      if (currentPr > prof.minDynamicPr + 0.05 && nextScale < dynScale) {
        dynScale = nextScale;
        lastAutoAdjustMs = now;
        applyToEngine(null, { allowShadowResize: false });
      } else if (lowFpsStreak >= 2 && activeTier !== 'low') {
        activeTier = activeTier === 'high' ? 'medium' : 'low';
        dynScale = 1.0;
        lowFpsStreak = 0;
        lastAutoAdjustMs = now;
        emitChange({ allowShadowResize: false });
      }
    } else if (avgFps >= 56) {
      highFpsStreak += 1;
      lowFpsStreak = 0;
      if (highFpsStreak >= 3 && dynScale < 1.0) {
        dynScale = Math.min(1.0, Number((dynScale + 0.1).toFixed(2)));
        highFpsStreak = 0;
        lastAutoAdjustMs = now;
        applyToEngine(null, { allowShadowResize: false });
      }
    } else {
      lowFpsStreak = 0;
      highFpsStreak = 0;
    }
  }

  function getState() {
    return {
      pref,
      tier: activeTier,
      detectedTier: hw.tier,
      dynScale,
      hardware: { ...hw },
      profile: buildProfile(activeTier),
    };
  }

  function installGlobalGuards() {
    if (window.__APEX_GLOBAL_GUARDS__) return;
    window.__APEX_GLOBAL_GUARDS__ = true;
    window.addEventListener('unhandledrejection', (ev) => {
      const reason = ev?.reason;
      const msg = String(reason?.message || reason || '');
      // Swallow benign browser autoplay / abort / offline fetch noise so gameplay never freezes
      if (/NotAllowedError|AbortError|ResizeObserver loop|Failed to fetch|WebSocket|play\(\) request was interrupted/i.test(msg)) {
        try { ev.preventDefault(); } catch {}
      }
    });
  }

  applyDomAttribute();
  if (document.head) {
    injectQualityStyles();
  } else {
    document.addEventListener('DOMContentLoaded', () => {
      applyDomAttribute();
      injectQualityStyles();
    }, { once: true });
  }
  installGlobalGuards();

  function getEnvBudget() {
    if (activeTier === 'low') {
      return { trees: 90, secondaryTreeShadows: false, hillSegs: 40, hillLayers: 1, flagShadows: false, skyW: 1024, skyH: 512, shadowsOnProps: false };
    }
    if (activeTier === 'high') {
      return { trees: hw.isTouch ? 210 : 320, secondaryTreeShadows: !hw.isTouch, hillSegs: 72, hillLayers: 2, flagShadows: !hw.isTouch, skyW: hw.isTouch ? 1536 : 2048, skyH: hw.isTouch ? 768 : 1024, shadowsOnProps: true };
    }
    return { trees: hw.isTouch ? 140 : 210, secondaryTreeShadows: false, hillSegs: 56, hillLayers: 2, flagShadows: false, skyW: 1024, skyH: 512, shadowsOnProps: true };
  }
  window.__APEX_QUALITY__ = {
    getHardware: () => ({ ...hw }),
    getPreference: () => pref,
    getTier: () => activeTier,
    getProfile: () => buildProfile(activeTier),
    getState,
    getPixelRatio,
    getShadowConfig,
    getEnvBudget,
    setPreference,
    applyToEngine,
    sampleFrame,
  };
})();
