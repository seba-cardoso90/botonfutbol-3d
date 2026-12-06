/**
 * BotónFútbol 3D — Motor de Sonido Procedural (Web Audio API, 0 KB de archivos externos)
 * Sintetiza en vivo golpe de púa sobre resina, silbato arbitral, palo y festejo de gol.
 */
(function () {
  "use strict";

  const SOUND_KEY = "botonfutbol_sound_v1";
  let audioCtx = null;
  let enabled = true;

  try {
    const saved = localStorage.getItem(SOUND_KEY);
    if (saved === "0") enabled = false;
  } catch (_) {}

  function ensureCtx() {
    if (!enabled) return null;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playFlick(power01) {
    const ctx = ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const p = Math.max(0.15, Math.min(1, Number(power01) || 0.5));

    // Clic seco de púa sobre botón de acrílico/resina
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(520 + p * 380, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.055);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16 * p + 0.04, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  function playWhistle(longBlast) {
    const ctx = ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = longBlast ? 0.36 : 0.16;

    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(2780, now);
    lfo.frequency.setValueAtTime(34, now);
    lfoGain.gain.setValueAtTime(75, now);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.02);
    gain.gain.setValueAtTime(0.085, now + dur - 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.02);
    lfo.stop(now + dur + 0.02);
  }

  function playGoalFanfare() {
    const ctx = ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const t = now + i * 0.07;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.34);
    });
  }

  function playMissThud() {
    const ctx = ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.14);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  function syncToggleButtons() {
    const onTxt = window.BotonI18n ? window.BotonI18n.t("sound_on") : "🔊 Sonido: ON";
    const offTxt = window.BotonI18n ? window.BotonI18n.t("sound_off") : "🔇 Sonido: OFF";
    ["btnHeaderSound", "btnArenaSound"].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) btn.textContent = enabled ? onTxt : offTxt;
    });
  }

  function toggleSound() {
    enabled = !enabled;
    try {
      localStorage.setItem(SOUND_KEY, enabled ? "1" : "0");
    } catch (_) {}
    syncToggleButtons();
    if (enabled) playFlick(0.6);
  }

  function hookGameEngine() {
    const BG = window.BotonGame;
    if (!BG || !BG.Rules || BG.Rules._soundHooked) return;
    BG.Rules._soundHooked = true;

    const origExec = BG.Rules.executeShot;
    if (typeof origExec === "function") {
      BG.Rules.executeShot = function (st, btnId, dx, dy, power01, elev) {
        const res = origExec.apply(this, arguments);
        if (res) playFlick(power01);
        return res;
      };
    }

    const origResolve = BG.Rules.resolveCompletedShot;
    if (typeof origResolve === "function") {
      BG.Rules.resolveCompletedShot = function (st) {
        const prevPhase = st ? st.phase : "";
        const res = origResolve.apply(this, arguments);
        if (st && st.lastShotOutcome) {
          const k = st.lastShotOutcome.kind;
          if (k === "goal") playGoalFanfare();
          else if (k === "red" || k === "foul") playWhistle(k === "red");
          else if (k === "miss") playMissThud();
        }
        if (st && st.phase === "FULL_TIME" && prevPhase !== "FULL_TIME") {
          playWhistle(true);
        }
        return res;
      };
    }
  }

  window.BotonSound = {
    toggle: toggleSound,
    syncLabels: syncToggleButtons,
    playFlick,
    playWhistle,
    playGoalFanfare,
  };

  document.addEventListener("DOMContentLoaded", () => {
    syncToggleButtons();
    hookGameEngine();
  });
})();
