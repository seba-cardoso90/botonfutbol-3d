/**
 * BotónFútbol 3D — Motor de Audio Procedural Realista y Atmósfera de Estadio (v1.3.0)
 * 0 KB de archivos de audio externos — 100% Web Audio API:
 * - Choque acrílico/resina realista entre botones (formantes duales + golpe seco de mesa)
 * - Disparo con púa/paleta e impacto sobre pelota lenticular (raso vs elevado)
 * - Rebote metálico en palo o travesaño + roce suave de red
 * - Silbato arbitral con trino real de bolilla (FM flutter ~32 Hz)
 * - Murmullo dinámico de tribuna que sube cuando la pelota se acerca al área
 * - Reacción "¡Uuuuh!" de la tribuna en tiros al palo o por arriba del travesaño
 * - Grito de gol con rugido de estadio + fanfarria triunfal
 */
(function () {
  "use strict";

  const STORAGE_KEY = "botonfutbol_sound_enabled";
  let enabled = localStorage.getItem(STORAGE_KEY) !== "0";
  let ctx = null;
  let noiseBuf = null;

  // Control de ritmo para no saturar Web Audio durante subpasos físicos (240 Hz)
  const lastPlayed = {
    btn: 0,
    ball: 0,
    post: 0,
    net: 0,
    ooh: 0,
  };

  // Atmósfera de tribuna continua (1 único BufferSource en loop, ultra liviano)
  let crowdSrc = null;
  let crowdFilter = null;
  let crowdGain = null;
  let crowdActive = false;
  let crowdExcitement = 0;

  function ensureCtx() {
    if (!enabled) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function ensureNoiseBuffer(c) {
    if (noiseBuf && noiseBuf.sampleRate === c.sampleRate) return noiseBuf;
    const len = Math.floor(c.sampleRate * 2.5);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    // Ruido rosa suave (suena mucho más orgánico para tribuna y red que ruido blanco puro)
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
    noiseBuf = buf;
    return buf;
  }

  function throttle(key, minMs) {
    const now = performance.now();
    if (now - (lastPlayed[key] || 0) < minMs) return false;
    lastPlayed[key] = now;
    return true;
  }

  /**
   * 1. Lanzamiento con púa/paleta sobre el botón acrílico
   */
  function playFlick(power01) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const p = Math.max(0.15, Math.min(1, Number(power01) || 0.6));

    // Transitorio seco de púa contra el borde del botón
    const osc1 = c.createOscillator();
    const g1 = c.createGain();
    osc1.type = "triangle";
    osc1.frequency.setValueAtTime(620 + p * 340, now);
    osc1.frequency.exponentialRampToValueAtTime(165, now + 0.055);
    g1.gain.setValueAtTime(0.001, now);
    g1.gain.linearRampToValueAtTime(0.14 + p * 0.14, now + 0.004);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.068);
    osc1.connect(g1).connect(c.destination);
    osc1.start(now);
    osc1.stop(now + 0.072);

    // Clic acrílico agudo (resonancia de plástico/resina)
    const osc2 = c.createOscillator();
    const g2 = c.createGain();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(2150 + p * 650, now);
    osc2.frequency.exponentialRampToValueAtTime(1180, now + 0.028);
    g2.gain.setValueAtTime(0.001, now);
    g2.gain.linearRampToValueAtTime(0.06 + p * 0.07, now + 0.002);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    osc2.connect(g2).connect(c.destination);
    osc2.start(now);
    osc2.stop(now + 0.035);
  }

  /**
   * 2. Choque acrílico/resina entre dos botones (¡clack realista de botones!)
   */
  function playButtonHit(intensity) {
    if (!throttle("btn", 42)) return;
    const c = ensureCtx();
    if (!c) return;
    const k = Math.max(0.12, Math.min(1, Number(intensity) || 0.5));
    const now = c.currentTime;
    const pitchJitter = 0.94 + Math.random() * 0.12;

    // Formante 1: cuerpo acrílico (~1750 Hz)
    const o1 = c.createOscillator();
    const g1 = c.createGain();
    o1.type = "triangle";
    o1.frequency.setValueAtTime(1780 * pitchJitter, now);
    o1.frequency.exponentialRampToValueAtTime(920 * pitchJitter, now + 0.032);
    g1.gain.setValueAtTime(0.001, now);
    g1.gain.linearRampToValueAtTime(0.11 * k, now + 0.002);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
    o1.connect(g1).connect(c.destination);
    o1.start(now);
    o1.stop(now + 0.042);

    // Formante 2: brillo duro de borde (~3450 Hz)
    const o2 = c.createOscillator();
    const g2 = c.createGain();
    o2.type = "sine";
    o2.frequency.setValueAtTime(3450 * pitchJitter, now);
    o2.frequency.exponentialRampToValueAtTime(2200 * pitchJitter, now + 0.022);
    g2.gain.setValueAtTime(0.001, now);
    g2.gain.linearRampToValueAtTime(0.075 * k, now + 0.0015);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
    o2.connect(g2).connect(c.destination);
    o2.start(now);
    o2.stop(now + 0.028);

    // Golpe grave de transmisión a la mesa de madera
    const o3 = c.createOscillator();
    const g3 = c.createGain();
    o3.type = "sine";
    o3.frequency.setValueAtTime(210, now);
    o3.frequency.exponentialRampToValueAtTime(88, now + 0.045);
    g3.gain.setValueAtTime(0.001, now);
    g3.gain.linearRampToValueAtTime(0.08 * k, now + 0.003);
    g3.gain.exponentialRampToValueAtTime(0.001, now + 0.048);
    o3.connect(g3).connect(c.destination);
    o3.start(now);
    o3.stop(now + 0.052);
  }

  /**
   * 3. Impacto botón -> pelota lenticular (raso o elevado por rampa)
   */
  function playBallHit(intensity, lofted) {
    if (!throttle("ball", 38)) return;
    const c = ensureCtx();
    if (!c) return;
    const k = Math.max(0.15, Math.min(1, Number(intensity) || 0.55));
    const now = c.currentTime;

    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "sine";
    const startFreq = lofted ? 2750 : 1950;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(lofted ? 1400 : 880, now + 0.036);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.12 * k, now + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(gain).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.044);

    if (lofted) {
      // Pequeño "ping" agudo de pelota-disco despegando de la mesa
      const oLift = c.createOscillator();
      const gLift = c.createGain();
      oLift.type = "triangle";
      oLift.frequency.setValueAtTime(3600, now);
      oLift.frequency.exponentialRampToValueAtTime(4400, now + 0.025);
      gLift.gain.setValueAtTime(0.001, now);
      gLift.gain.linearRampToValueAtTime(0.045 * k, now + 0.002);
      gLift.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
      oLift.connect(gLift).connect(c.destination);
      oLift.start(now);
      oLift.stop(now + 0.035);
    }
  }

  /**
   * 4. Choque metálico contra palo o travesaño
   */
  function playPostHit(intensity) {
    if (!throttle("post", 90)) return;
    const c = ensureCtx();
    if (!c) return;
    const k = Math.max(0.25, Math.min(1, Number(intensity) || 0.7));
    const now = c.currentTime;
    const partials = [
      { freq: 860, dur: 0.24, amp: 0.14 },
      { freq: 1520, dur: 0.19, amp: 0.10 },
      { freq: 2740, dur: 0.14, amp: 0.06 },
    ];
    partials.forEach((p) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(p.freq, now);
      o.frequency.exponentialRampToValueAtTime(p.freq * 0.97, now + p.dur);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(p.amp * k, now + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0008, now + p.dur);
      o.connect(g).connect(c.destination);
      o.start(now);
      o.stop(now + p.dur + 0.02);
    });
  }

  /**
   * 5. Roce de pelota en la red del arco
   */
  function playNetHit(intensity) {
    if (!throttle("net", 110)) return;
    const c = ensureCtx();
    if (!c) return;
    const k = Math.max(0.2, Math.min(1, Number(intensity) || 0.5));
    const now = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = ensureNoiseBuffer(c);
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(2200, now);
    bp.Q.value = 1.6;
    const g = c.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14 * k, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    src.connect(bp).connect(g).connect(c.destination);
    src.start(now, Math.random() * 1.2, 0.22);
  }

  /**
   * 6. Silbato arbitral realista con trino de bolilla (FM ~32 Hz)
   */
  function playWhistlePulse(c, startOffset, dur, baseFreq, amp) {
    const t0 = c.currentTime + startOffset;
    const osc = c.createOscillator();
    const lfo = c.createOscillator();
    const lfoGain = c.createGain();
    const gain = c.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(baseFreq, t0);
    osc.frequency.linearRampToValueAtTime(baseFreq + 90, t0 + dur * 0.25);
    osc.frequency.linearRampToValueAtTime(baseFreq - 60, t0 + dur);

    // Modulación de la bolilla del silbato
    lfo.type = "sine";
    lfo.frequency.value = 34;
    lfoGain.gain.value = 115;
    lfo.connect(lfoGain).connect(osc.frequency);

    // Soplo de aire sutil
    const air = c.createBufferSource();
    air.buffer = ensureNoiseBuffer(c);
    const airFilter = c.createBiquadFilter();
    airFilter.type = "bandpass";
    airFilter.frequency.value = baseFreq;
    airFilter.Q.value = 4.0;
    const airGain = c.createGain();
    airGain.gain.setValueAtTime(0.001, t0);
    airGain.gain.linearRampToValueAtTime(amp * 0.45, t0 + 0.015);
    airGain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    air.connect(airFilter).connect(airGain).connect(c.destination);

    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.linearRampToValueAtTime(amp, t0 + 0.018);
    gain.gain.setValueAtTime(amp * 0.9, t0 + Math.max(0.03, dur - 0.05));
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

    osc.connect(gain).connect(c.destination);
    osc.start(t0);
    lfo.start(t0);
    air.start(t0, Math.random() * 1.0, dur + 0.04);
    osc.stop(t0 + dur + 0.02);
    lfo.stop(t0 + dur + 0.02);
  }

  function playWhistle(kind) {
    const c = ensureCtx();
    if (!c) return;
    if (kind === "final") {
      playWhistlePulse(c, 0.0, 0.16, 2860, 0.10);
      playWhistlePulse(c, 0.22, 0.16, 2860, 0.10);
      playWhistlePulse(c, 0.46, 0.56, 2940, 0.12);
    } else if (kind === "double" || kind === "penalty") {
      playWhistlePulse(c, 0.0, 0.14, 2900, 0.10);
      playWhistlePulse(c, 0.20, 0.34, 2980, 0.11);
    } else if (kind === "foul") {
      playWhistlePulse(c, 0.0, 0.34, 2920, 0.105);
    } else {
      playWhistlePulse(c, 0.0, 0.20, 2840, 0.09);
    }
  }

  /**
   * 7. Reacción "¡Uuuuh!" de la tribuna (palo, travesaño o tiro rozando)
   */
  function playNearMissOoh() {
    if (!throttle("ooh", 950)) return;
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = ensureNoiseBuffer(c);
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(720, now);
    bp.frequency.exponentialRampToValueAtTime(340, now + 0.72);
    bp.Q.value = 2.6;
    const g = c.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.78);
    src.connect(bp).connect(g).connect(c.destination);
    src.start(now, Math.random() * 0.8, 0.85);
  }

  /**
   * 8. ¡GOOOL! Rugido de estadio + fanfarria brillante
   */
  function playGoalFanfare() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;

    // Capa 1: Rugido de estadio (oleada de tribuna que explota y baja suavemente)
    const roar = c.createBufferSource();
    roar.buffer = ensureNoiseBuffer(c);
    roar.loop = true;
    const roarFilter = c.createBiquadFilter();
    roarFilter.type = "bandpass";
    roarFilter.frequency.setValueAtTime(520, now);
    roarFilter.frequency.exponentialRampToValueAtTime(1450, now + 0.24);
    roarFilter.frequency.exponentialRampToValueAtTime(680, now + 1.55);
    roarFilter.Q.value = 0.85;
    const roarGain = c.createGain();
    roarGain.gain.setValueAtTime(0.001, now);
    roarGain.gain.linearRampToValueAtTime(0.28, now + 0.14);
    roarGain.gain.setValueAtTime(0.24, now + 0.65);
    roarGain.gain.exponentialRampToValueAtTime(0.001, now + 1.65);
    roar.connect(roarFilter).connect(roarGain).connect(c.destination);
    roar.start(now);
    roar.stop(now + 1.70);

    // Capa 2: Fanfarria de estadio (acorde mayor C5-E5-G5-C6)
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const t0 = now + idx * 0.085;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = idx === 3 ? "triangle" : "sawtooth";
      const lp = c.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 2400;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(idx === 3 ? 0.11 : 0.075, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + (idx === 3 ? 0.52 : 0.26));
      osc.connect(lp).connect(gain).connect(c.destination);
      osc.start(t0);
      osc.stop(t0 + 0.56);
    });
  }

  /**
   * 9. Feedback de Modo Desafíos (victoria / reintento)
   */
  function playChallengeWin() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    [587.33, 739.99, 880, 1174.66].forEach((f, idx) => {
      const t0 = now + idx * 0.075;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.11, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.36);
      o.connect(g).connect(c.destination);
      o.start(t0);
      o.stop(t0 + 0.38);
    });
  }

  function playChallengeFail() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    [330, 261.63].forEach((f, idx) => {
      const t0 = now + idx * 0.11;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.08, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
      o.connect(g).connect(c.destination);
      o.start(t0);
      o.stop(t0 + 0.24);
    });
  }

  /**
   * 10. Murmullo dinámico de tribuna (se activa solo en partido y sube cuando la pelota entra al área)
   */
  function ensureCrowdRunning() {
    if (!enabled || !crowdActive) return;
    const c = ensureCtx();
    if (!c || c.state !== "running") return;
    if (crowdSrc) return;

    const src = c.createBufferSource();
    src.buffer = ensureNoiseBuffer(c);
    src.loop = true;

    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 460;
    bp.Q.value = 0.7;

    const gain = c.createGain();
    gain.gain.value = 0.001;

    src.connect(bp).connect(gain).connect(c.destination);
    src.start();

    crowdSrc = src;
    crowdFilter = bp;
    crowdGain = gain;
    applyCrowdParams();
  }

  function stopCrowdNodes() {
    if (crowdSrc) {
      try {
        crowdSrc.stop();
        crowdSrc.disconnect();
      } catch (_) {}
    }
    crowdSrc = null;
    crowdFilter = null;
    crowdGain = null;
  }

  function applyCrowdParams() {
    if (!ctx || !crowdGain || !crowdFilter) return;
    const now = ctx.currentTime;
    const ex = Math.max(0, Math.min(1, crowdExcitement));
    const targetGain = enabled && crowdActive ? (0.018 + ex * 0.068) : 0.0001;
    const targetFreq = 440 + ex * 540;
    crowdGain.gain.setTargetAtTime(targetGain, now, 0.18);
    crowdFilter.frequency.setTargetAtTime(targetFreq, now, 0.18);
  }

  function setCrowdActive(active) {
    crowdActive = !!active;
    if (!crowdActive || !enabled) {
      if (crowdGain && ctx) {
        crowdGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.12);
      }
      setTimeout(() => {
        if (!crowdActive || !enabled) stopCrowdNodes();
      }, 450);
      return;
    }
    ensureCrowdRunning();
    applyCrowdParams();
  }

  function setCrowdExcitement(level01) {
    const next = Math.max(0, Math.min(1, Number(level01) || 0));
    if (Math.abs(next - crowdExcitement) < 0.02) return;
    crowdExcitement = next;
    if (crowdActive && enabled) {
      ensureCrowdRunning();
      applyCrowdParams();
    }
  }

  function syncLabels() {
    const i18n = window.BotonI18n;
    const label = i18n
      ? (enabled ? i18n.t("sound_on") : i18n.t("sound_off"))
      : (enabled ? "🔊 Sonido: ON" : "🔇 Sonido: OFF");
    ["btnHeaderSound", "btnSoundToggle", "btnArenaSound"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = label;
    });
  }

  function toggle() {
    enabled = !enabled;
    localStorage.setItem(STORAGE_KEY, enabled ? "1" : "0");
    syncLabels();
    if (enabled) {
      playFlick(0.65);
      if (crowdActive) {
        ensureCrowdRunning();
        applyCrowdParams();
      }
    } else {
      stopCrowdNodes();
    }
  }

  window.BotonSound = {
    isEnabled: () => enabled,
    toggle,
    syncLabels,
    playFlick,
    playButtonHit,
    playBallHit,
    playPostHit,
    playNetHit,
    playWhistle,
    playNearMissOoh,
    playGoalFanfare,
    playChallengeWin,
    playChallengeFail,
    setCrowdActive,
    setCrowdExcitement,
  };

  function hookGameAudio() {
    const BG = window.BotonGame;
    if (!BG || !BG.Rules) return;

    if (typeof BG.Rules.executeShot === "function" && !BG.Rules.executeShot._soundWrapped) {
      const origExec = BG.Rules.executeShot;
      const wrappedExec = function (st, btnId, dirX, dirY, power01, elevation01) {
        const res = origExec.apply(this, arguments);
        if (res) {
          if (crowdActive && enabled) ensureCrowdRunning();
          playFlick(power01);
        }
        return res;
      };
      wrappedExec._soundWrapped = true;
      BG.Rules.executeShot = wrappedExec;
    }

    if (typeof BG.Rules.resolveCompletedShot === "function" && !BG.Rules.resolveCompletedShot._soundWrapped) {
      const origRes = BG.Rules.resolveCompletedShot;
      const wrappedRes = function (st) {
        const preGoals = st && st.teams ? (st.teams[0].score + st.teams[1].score) : 0;
        const preSo = st && st.shootout ? (st.shootout.scores[0] + st.shootout.scores[1]) : 0;
        const preTracker = st ? st.tracker : null;
        const wasOverBar = !!(preTracker && preTracker.overCrossbar);
        const hitPost = !!(preTracker && preTracker.hitPost);
        const outSide = preTracker ? preTracker.outSide : null;
        const res = origRes.apply(this, arguments);
        if (!st) return res;

        const postGoals = st.teams ? (st.teams[0].score + st.teams[1].score) : 0;
        const postSo = st.shootout ? (st.shootout.scores[0] + st.shootout.scores[1]) : 0;
        const outcome = st.lastShotOutcome;

        if (postGoals > preGoals || postSo > preSo) {
          playGoalFanfare();
        } else if (outcome && (outcome.kind === "red" || outcome.kind === "foul" || outcome.kind === "handball")) {
          const isPen = st.phase === "PENALTY_SHOOTER_PLACE";
          playWhistle(isPen ? "penalty" : "foul");
        } else if (wasOverBar || hitPost) {
          playNearMissOoh();
        } else if (outSide) {
          playWhistle("short");
        }
        return res;
      };
      wrappedRes._soundWrapped = true;
      BG.Rules.resolveCompletedShot = wrappedRes;
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    syncLabels();
    ["btnSoundToggle", "btnArenaSound"].forEach((id) => {
      const el = document.getElementById(id);
      // Evitar doble disparo si el botón ya usa onclick="BotonSound.toggle()" en el HTML
      if (el && !el.getAttribute("onclick")) el.addEventListener("click", toggle);
    });
    hookGameAudio();
  });
})();
