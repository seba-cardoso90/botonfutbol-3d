/**
 * BotonGame - Motor de Repeticiones (Replays) con Cámara Lenta e Interpolación 60 FPS
 * Graba cada disparo en fotogramas livianos (~30 Hz), guarda todos los goles/rojas/penales
 * y las últimas jugadas, y los reproduce sobre la mesa 3D o 2.5D sin alterar el partido vivo.
 */
window.BotonGame = window.BotonGame || {};

(function (BG) {
  "use strict";

  const SAMPLE_DT = 1 / 30;
  let recBuffer = null;
  let recAccum = 0;

  let playback = {
    active: false,
    clip: null,
    clipIndex: -1,
    timeSec: 0,
    speed: 0.5, // 0.35x | 0.6x | 1.0x
    paused: false,
    savedSnapshot: null,
  };

  function captureFrame(st) {
    return {
      ball: {
        x: st.ball.x,
        y: st.ball.y,
        z: st.ball.z,
        edgeRollTimer: st.ball.edgeRollTimer || 0,
        edgeRollAngle: st.ball.edgeRollAngle || 0,
        spinPhase: st.ball.spinPhase || 0,
      },
      buttons: st.buttons.map((b) => ({
        id: b.id,
        x: b.x,
        y: b.y,
        expelled: !!b.expelled,
      })),
    };
  }

  function applyFrame(st, f) {
    if (!f) return;
    st.ball.x = f.ball.x;
    st.ball.y = f.ball.y;
    st.ball.z = f.ball.z;
    st.ball.edgeRollTimer = f.ball.edgeRollTimer;
    st.ball.edgeRollAngle = f.ball.edgeRollAngle;
    st.ball.spinPhase = f.ball.spinPhase;
    const fb = f.buttons;
    const sb = st.buttons;
    let fastAligned = fb.length === sb.length;
    if (fastAligned) {
      for (let i = 0; i < sb.length; i++) {
        if (fb[i].id !== sb[i].id) { fastAligned = false; break; }
      }
    }
    if (fastAligned) {
      for (let i = 0; i < sb.length; i++) {
        sb[i].x = fb[i].x;
        sb[i].y = fb[i].y;
        sb[i].expelled = fb[i].expelled;
      }
      return;
    }
    const map = new Map();
    for (let i = 0; i < fb.length; i++) map.set(fb[i].id, fb[i]);
    for (let i = 0; i < sb.length; i++) {
      const b = sb[i];
      const s = map.get(b.id);
      if (s) {
        b.x = s.x;
        b.y = s.y;
        b.expelled = s.expelled;
      }
    }
  }

  function applyInterpolatedFrames(st, f0, f1, alpha) {
    if (!f1 || alpha <= 0.001) { applyFrame(st, f0); return; }
    if (alpha >= 0.999) { applyFrame(st, f1); return; }
    st.ball.x = f0.ball.x + (f1.ball.x - f0.ball.x) * alpha;
    st.ball.y = f0.ball.y + (f1.ball.y - f0.ball.y) * alpha;
    st.ball.z = f0.ball.z + (f1.ball.z - f0.ball.z) * alpha;
    st.ball.edgeRollTimer = f1.ball.edgeRollTimer;
    st.ball.edgeRollAngle = f1.ball.edgeRollAngle;
    st.ball.spinPhase = f0.ball.spinPhase + (f1.ball.spinPhase - f0.ball.spinPhase) * alpha;

    const fb0 = f0.buttons;
    const fb1 = f1.buttons;
    const sb = st.buttons;
    let fastAligned = fb0.length === sb.length && fb1.length === sb.length;
    if (fastAligned) {
      for (let i = 0; i < sb.length; i++) {
        if (fb0[i].id !== sb[i].id || fb1[i].id !== sb[i].id) { fastAligned = false; break; }
      }
    }
    if (fastAligned) {
      for (let i = 0; i < sb.length; i++) {
        const a = fb0[i];
        const c = fb1[i];
        sb[i].x = a.x + (c.x - a.x) * alpha;
        sb[i].y = a.y + (c.y - a.y) * alpha;
        sb[i].expelled = a.expelled;
      }
      return;
    }

    const m0 = new Map();
    const m1 = new Map();
    for (let i = 0; i < fb0.length; i++) m0.set(fb0[i].id, fb0[i]);
    for (let i = 0; i < fb1.length; i++) m1.set(fb1[i].id, fb1[i]);
    for (let i = 0; i < sb.length; i++) {
      const b = sb[i];
      const a = m0.get(b.id);
      const c = m1.get(b.id);
      if (a && c) {
        b.x = a.x + (c.x - a.x) * alpha;
        b.y = a.y + (c.y - a.y) * alpha;
        b.expelled = a.expelled;
      }
    }
  }

  function beginRecording(st, meta) {
    recAccum = 0;
    const mins = Math.floor((st.clockSec || 0) / 60);
    const secs = Math.floor((st.clockSec || 0) % 60);
    recBuffer = {
      id: `rep_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
      stamp: `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`,
      shooterName: (meta && meta.shooterName) || "Tiro",
      teamName: (meta && meta.teamName) || "",
      kind: "shot",
      title: "",
      important: false,
      sampleDt: SAMPLE_DT,
      frames: [captureFrame(st)],
    };
  }

  function captureStep(st, dt) {
    if (!recBuffer) return;
    recAccum += dt;
    if (recAccum >= SAMPLE_DT) {
      recAccum -= SAMPLE_DT;
      if (recBuffer.frames.length < 240) {
        recBuffer.frames.push(captureFrame(st));
      }
    }
  }

  function finishRecording(st, outcome) {
    if (!recBuffer) return null;
    recBuffer.frames.push(captureFrame(st));
    if (recBuffer.frames.length < 3) {
      recBuffer = null;
      return null;
    }

    const out = outcome || {};
    recBuffer.kind = out.kind || "shot";
    recBuffer.important = !!out.important;
    recBuffer.title = out.title || `${recBuffer.stamp} • Disparo de ${recBuffer.shooterName}`;
    recBuffer.duration = (recBuffer.frames.length - 1) * SAMPLE_DT;

    if (!Array.isArray(st.replays)) st.replays = [];
    st.replays.unshift(recBuffer);

    // Conservar TODOS los goles/rojas/penales (importantes) + últimos 8 tiros normales (máx 32 clips)
    let normalCount = 0;
    st.replays = st.replays.filter((c) => {
      if (c.important) return true;
      normalCount++;
      return normalCount <= 8;
    }).slice(0, 32);

    const saved = recBuffer;
    recBuffer = null;
    return saved;
  }

  function startPlayback(st, index, speed) {
    if (!st || !Array.isArray(st.replays) || st.replays.length === 0) return false;
    const idx = Math.max(0, Math.min(st.replays.length - 1, index || 0));
    const clip = st.replays[idx];
    if (!clip || !clip.frames || clip.frames.length < 2) return false;

    if (!playback.active) {
      playback.savedSnapshot = captureFrame(st);
    }
    playback.active = true;
    playback.clip = clip;
    playback.clipIndex = idx;
    playback.timeSec = 0;
    playback.speed = speed || playback.speed || 0.5;
    playback.paused = false;
    applyFrame(st, clip.frames[0]);
    return true;
  }

  function stepPlayback(st, dt) {
    if (!playback.active || !playback.clip || playback.paused) return false;
    const clip = playback.clip;
    const maxT = Math.max(0.1, (clip.frames.length - 1) * clip.sampleDt);
    playback.timeSec += dt * playback.speed;
    if (playback.timeSec > maxT + 0.65) {
      // Loop suave tras breve pausa en el último fotograma
      playback.timeSec = 0;
    }
    const clampedT = Math.min(playback.timeSec, maxT);
    const fFloat = clampedT / clip.sampleDt;
    const i0 = Math.min(clip.frames.length - 1, Math.floor(fFloat));
    const i1 = Math.min(clip.frames.length - 1, i0 + 1);
    const alpha = fFloat - i0;
    applyInterpolatedFrames(st, clip.frames[i0], clip.frames[i1], alpha);
    return true;
  }

  function stopPlayback(st) {
    if (!playback.active) return;
    if (st && playback.savedSnapshot) {
      applyFrame(st, playback.savedSnapshot);
    }
    playback.active = false;
    playback.clip = null;
    playback.clipIndex = -1;
    playback.savedSnapshot = null;
    playback.paused = false;
  }

  function setSpeed(sp) {
    playback.speed = Math.max(0.2, Math.min(1.5, Number(sp) || 0.5));
  }

  function togglePause() {
    if (!playback.active) return;
    playback.paused = !playback.paused;
  }

  function seek(st, norm01) {
    if (!playback.active || !playback.clip) return;
    const clip = playback.clip;
    const maxT = Math.max(0.1, (clip.frames.length - 1) * clip.sampleDt);
    playback.timeSec = Math.max(0, Math.min(1, Number(norm01) || 0)) * maxT;
    const fFloat = playback.timeSec / clip.sampleDt;
    const i0 = Math.min(clip.frames.length - 1, Math.floor(fFloat));
    const i1 = Math.min(clip.frames.length - 1, i0 + 1);
    applyInterpolatedFrames(st, clip.frames[i0], clip.frames[i1], fFloat - i0);
  }

  function getState() {
    const clip = playback.clip;
    const maxT = clip ? Math.max(0.1, (clip.frames.length - 1) * clip.sampleDt) : 1;
    return {
      active: playback.active,
      clipIndex: playback.clipIndex,
      title: clip ? clip.title : "",
      speed: playback.speed,
      paused: playback.paused,
      progress01: Math.max(0, Math.min(1, playback.timeSec / maxT)),
    };
  }

  function reset() {
    recBuffer = null;
    recAccum = 0;
    playback.active = false;
    playback.clip = null;
    playback.clipIndex = -1;
    playback.savedSnapshot = null;
    playback.paused = false;
  }

  BG.Replays = {
    beginRecording,
    captureStep,
    finishRecording,
    startPlayback,
    stepPlayback,
    stopPlayback,
    setSpeed,
    togglePause,
    seek,
    getState,
    isPlaying: () => playback.active,
    reset,
  };
})(window.BotonGame);
