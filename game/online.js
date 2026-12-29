/**
 * BotonGame - Cliente Multijugador Online (Fase 1 Completa)
 * - Salas 1 vs 1 en tiempo real (públicas en Lobby o privadas por código)
 * - Matchmaking Rápido ("Buscar Rival") por modo (Amistoso / Ranked ELO)
 * - Lobby Público de Salas Abiertas + contador online
 * - Ranking Global ELO (5 divisiones) + reporte automático de resultado
 * - Revancha instantánea y Series al Mejor de 3 (Bo3)
 * - Detección de desconexión con cuenta regresiva de 15s
 */
window.BotonGame = window.BotonGame || {};

(function (BG) {
  "use strict";

  const PLAYER_ID_KEY = "botonfutbol_online_player_id_v1";
  const NICKNAME_KEY = "botonfutbol_online_nick_v1";

  let session = null;
  let unloadBound = false;
  let lastMyTurnFlag = false;
  let outboundChain = Promise.resolve();
  let forcePollFn = null;

  function getApiBase() {
    const base = typeof window.BOTON_ONLINE_API_BASE === "string" ? window.BOTON_ONLINE_API_BASE.trim() : "";
    return base.replace(/\/+$/, "");
  }

  function apiUrl(path) {
    return `${getApiBase()}${path}`;
  }

  function getPlayerId() {
    try {
      let id = localStorage.getItem(PLAYER_ID_KEY);
      if (id && id.length >= 8) return id;
      const rnd = (typeof crypto !== "undefined" && crypto.randomUUID)
        ? crypto.randomUUID().replace(/-/g, "").slice(0, 20)
        : (Date.now().toString(36) + Math.random().toString(36).slice(2, 12));
      id = `bf_${rnd}`;
      localStorage.setItem(PLAYER_ID_KEY, id);
      return id;
    } catch (_) {
      return `bf_${Date.now().toString(36)}`;
    }
  }

  function getNickname() {
    try {
      const saved = (localStorage.getItem(NICKNAME_KEY) || "").trim();
      if (saved) return saved.slice(0, 24);
    } catch (_) {}
    return "Jugador";
  }

  function setNickname(nick) {
    const clean = String(nick || "").trim().slice(0, 24) || "Jugador";
    try {
      localStorage.setItem(NICKNAME_KEY, clean);
    } catch (_) {}
    return clean;
  }

  function bindUnloadBeaconOnce() {
    if (unloadBound || typeof window === "undefined") return;
    unloadBound = true;
    const notifyLeave = () => {
      if (!session || !session.code || !session.playerToken) return;
      try {
        const body = JSON.stringify({ code: session.code, playerToken: session.playerToken });
        if (navigator.sendBeacon) {
          const blob = new Blob([body], { type: "application/json" });
          navigator.sendBeacon(apiUrl("/api/game/rooms/leave"), blob);
        }
      } catch (_) {}
    };
    window.addEventListener("pagehide", notifyLeave);
    window.addEventListener("beforeunload", notifyLeave);
  }

  async function fetchWithTimeout(url, options, timeoutMs) {
    if (typeof AbortController === "undefined") {
      return fetch(url, options);
    }
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), timeoutMs || 12000);
    try {
      const merged = Object.assign({}, options || {}, { signal: ctrl.signal });
      return await fetch(url, merged);
    } finally {
      clearTimeout(tid);
    }
  }

  async function apiPost(path, body) {
    try {
      const res = await fetchWithTimeout(apiUrl(path), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body || {}),
      }, 12000);
      const data = await res.json().catch(() => ({ success: false, error: "Error de red con el servidor online" }));
      if (!res.ok && data.success !== false) data.success = false;
      return data;
    } catch (_) {
      return { success: false, error: "No se pudo conectar al servidor online. Reintentá en unos segundos." };
    }
  }

  async function apiGet(path) {
    try {
      const res = await fetchWithTimeout(apiUrl(path), null, 12000);
      const data = await res.json().catch(() => ({ success: false, error: "Error de red con el servidor online" }));
      if (!res.ok && data.success !== false) data.success = false;
      return data;
    } catch (_) {
      return { success: false, error: "Sin conexión con el servidor online" };
    }
  }

  async function pingServer() {
    const res = await apiGet("/api/game/rooms/ping");
    return !!(res && (res.success || res.ok));
  }

  async function getLobby() {
    return apiGet("/api/game/rooms/lobby");
  }

  const COSMETICS_KEY = "botonfutbol_online_cosmetics_v1";

  function loadLocalCosmetics() {
    try {
      const raw = localStorage.getItem(COSMETICS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          return {
            unlocked: Array.isArray(parsed.unlocked) ? parsed.unlocked : ["ball_classic", "trail_classic", "goal_classic", "finish_classic", "net_classic", "pfx_classic", "title_none"],
            equippedBall: parsed.equippedBall || "ball_classic",
            equippedTrail: parsed.equippedTrail || "trail_classic",
            equippedGoalFx: parsed.equippedGoalFx || "goal_classic",
            equippedButtonFinish: parsed.equippedButtonFinish || "finish_classic",
            equippedGoalStyle: parsed.equippedGoalStyle || "net_classic",
            equippedPitchFx: parsed.equippedPitchFx || "pfx_classic",
            equippedTitle: parsed.equippedTitle || "title_none",
          };
        }
      }
    } catch (_) {}
    return {
      unlocked: ["ball_classic", "trail_classic", "goal_classic", "finish_classic", "net_classic", "pfx_classic", "title_none"],
      equippedBall: "ball_classic",
      equippedTrail: "trail_classic",
      equippedGoalFx: "goal_classic",
      equippedButtonFinish: "finish_classic",
      equippedGoalStyle: "net_classic",
      equippedPitchFx: "pfx_classic",
      equippedTitle: "title_none",
    };
  }

  function syncLocalCosmeticsFromProfile(prof, skipProgressionMerge) {
    if (!prof) return;
    const obj = {
      unlocked: Array.isArray(prof.unlockedCosmetics) ? prof.unlockedCosmetics : ["ball_classic", "trail_classic", "goal_classic", "finish_classic", "net_classic", "pfx_classic", "title_none"],
      equippedBall: prof.equippedBall || "ball_classic",
      equippedTrail: prof.equippedTrail || "trail_classic",
      equippedGoalFx: prof.equippedGoalFx || "goal_classic",
      equippedButtonFinish: prof.equippedButtonFinish || "finish_classic",
      equippedGoalStyle: prof.equippedGoalStyle || "net_classic",
      equippedPitchFx: prof.equippedPitchFx || "pfx_classic",
      equippedTitle: prof.equippedTitle || "title_none",
    };
    try {
      localStorage.setItem(COSMETICS_KEY, JSON.stringify(obj));
    } catch (_) {}
    if (!skipProgressionMerge && BG.Progression && typeof BG.Progression.mergeServerProfile === "function") {
      BG.Progression.mergeServerProfile(prof);
    }
  }

  async function syncProgression(payload) {
    const body = Object.assign({
      playerId: getPlayerId(),
      nickname: getNickname(),
    }, payload || {});
    const res = await apiPost("/api/game/rooms/progression/sync", body);
    if (res && res.success && res.profile) {
      syncLocalCosmeticsFromProfile(res.profile, true);
    }
    return res;
  }

  function hasCosmetic(id) {
    if (!id) return false;
    const c = loadLocalCosmetics();
    return c.unlocked.includes(id);
  }

  function getEquippedBall() {
    return loadLocalCosmetics().equippedBall || "ball_classic";
  }

  async function getLeaderboard(limit) {
    const pid = encodeURIComponent(getPlayerId());
    const nick = encodeURIComponent(getNickname());
    const lim = Number(limit) || 50;
    const res = await apiGet(`/api/game/rooms/leaderboard?playerId=${pid}&nickname=${nick}&limit=${lim}`);
    if (res && res.success && res.me) {
      syncLocalCosmeticsFromProfile(res.me);
    }
    return res;
  }

  async function unlockCosmetic(cosmeticId) {
    const res = await apiPost("/api/game/rooms/cosmetics/unlock", {
      playerId: getPlayerId(),
      nickname: getNickname(),
      cosmeticId,
    });
    if (res && res.success && res.profile) {
      syncLocalCosmeticsFromProfile(res.profile, true);
    }
    return res;
  }

  async function equipCosmetic(cosmeticId) {
    const res = await apiPost("/api/game/rooms/cosmetics/equip", {
      playerId: getPlayerId(),
      nickname: getNickname(),
      cosmeticId,
    });
    if (res && res.success && res.profile) {
      syncLocalCosmeticsFromProfile(res.profile, true);
    }
    return res;
  }

  function makeSessionObj(res, defaultStatus) {
    return {
      code: res.code,
      seat: res.seat,
      playerToken: res.playerToken,
      lastSeq: 0,
      status: (res.room && res.room.status) || defaultStatus || "waiting",
      room: res.room || null,
      oppDisconnected: false,
      rematchHandledCode: null,
      pollTimer: null,
      pollActive: false,
      pollingBusy: false,
      onMatchStart: null,
      onRemoteAction: null,
      onStatus: null,
    };
  }

  async function createRoom({
    team,
    formation,
    showAimArrow,
    label,
    lineup,
    matchDurationMin,
    isPublic,
    mode,
    seriesBestOf,
    proMode,
    themeId,
    teamRating,
  }) {
    stopPolling();
    bindUnloadBeaconOnce();
    const res = await apiPost("/api/game/rooms/create", {
      team,
      formation,
      showAimArrow,
      label: label || getNickname(),
      lineup,
      matchDurationMin: 15,
      isPublic: !!isPublic,
      mode: "ranked",
      seriesBestOf: Number(seriesBestOf) === 3 ? 3 : 1,
      proMode: !!proMode,
      themeId: themeId || "clasica",
      playerId: getPlayerId(),
      teamRating: Number(teamRating) || 75,
    });
    if (!res.success) return res;
    session = makeSessionObj(res, "waiting");
    lastMyTurnFlag = false;
    return res;
  }

  async function joinRoom({ code, team, formation, label, lineup, teamRating }) {
    stopPolling();
    bindUnloadBeaconOnce();
    const res = await apiPost("/api/game/rooms/join", {
      code,
      team,
      formation,
      label: label || getNickname(),
      lineup,
      playerId: getPlayerId(),
      teamRating: Number(teamRating) || 75,
    });
    if (!res.success) return res;
    session = makeSessionObj(res, "playing");
    lastMyTurnFlag = false;
    return res;
  }

  async function quickMatch({
    team,
    formation,
    label,
    lineup,
    matchDurationMin,
    mode,
    seriesBestOf,
    proMode,
    showAimArrow,
    themeId,
    teamRating,
  }) {
    stopPolling();
    bindUnloadBeaconOnce();
    const res = await apiPost("/api/game/rooms/quickmatch", {
      team,
      formation,
      label: label || getNickname(),
      lineup,
      matchDurationMin: 15,
      mode: "ranked",
      seriesBestOf: Number(seriesBestOf) === 3 ? 3 : 1,
      proMode: !!proMode,
      showAimArrow: showAimArrow !== false,
      themeId: themeId || "clasica",
      playerId: getPlayerId(),
      teamRating: Number(teamRating) || 75,
    });
    if (!res.success) return res;
    session = makeSessionObj(res, res.matched ? "playing" : "waiting");
    lastMyTurnFlag = false;
    return res;
  }

  async function reportMatchResult({ score0, score1, winnerSeat, forfeit }) {
    if (!session || !session.code || !session.playerToken) {
      return { success: false, error: "Sin sesión online activa" };
    }
    return apiPost("/api/game/rooms/report", {
      code: session.code,
      playerToken: session.playerToken,
      score0,
      score1,
      winnerSeat,
      forfeit: !!forfeit,
    });
  }

  async function requestRematch() {
    if (!session || !session.code || !session.playerToken) {
      return { success: false, error: "Sin sesión online activa" };
    }
    return apiPost("/api/game/rooms/rematch", {
      code: session.code,
      playerToken: session.playerToken,
    });
  }

  function adoptRematchSession(rematchInfo) {
    if (!rematchInfo || !rematchInfo.nextCode || !rematchInfo.playerToken || !rematchInfo.room) return null;
    stopPolling();
    session = makeSessionObj(
      {
        code: rematchInfo.nextCode,
        seat: rematchInfo.seat,
        playerToken: rematchInfo.playerToken,
        room: rematchInfo.room,
      },
      "playing"
    );
    lastMyTurnFlag = false;
    return session;
  }

  function getAdaptivePollDelayMs() {
    if (!session) return 1800;
    if (typeof document !== "undefined" && document.hidden) return 3500;
    if (session.status === "waiting") return 1600;
    if (session.status === "finished") return 2200;
    if (session.oppDisconnected) return 1200;
    if (lastMyTurnFlag) return 1800;
    return 700;
  }

  function startPolling(callbacks) {
    if (!session) return;
    stopPolling();
    session.pollActive = true;
    session.onMatchStart = callbacks && callbacks.onMatchStart;
    session.onRemoteAction = callbacks && callbacks.onRemoteAction;
    session.onStatus = callbacks && callbacks.onStatus;

    const scheduleNext = (delayMs) => {
      if (!session || !session.pollActive) return;
      if (session.pollTimer) {
        clearTimeout(session.pollTimer);
        session.pollTimer = null;
      }
      session.pollTimer = setTimeout(tick, Math.max(250, delayMs));
    };

    const tick = async () => {
      if (!session || !session.pollActive) return;
      if (session.pollingBusy) {
        scheduleNext(getAdaptivePollDelayMs());
        return;
      }
      session.pollingBusy = true;
      try {
        // Una vez iniciado el partido, usar modo compacto (&compact=1) para recibir solo deltas (~130 bytes vs ~2.5 KB)
        const compactQ = session.status !== "waiting" ? "&compact=1" : "";
        const res = await apiGet(
          `/api/game/rooms/state?code=${encodeURIComponent(session.code)}&since=${session.lastSeq}&token=${encodeURIComponent(session.playerToken || "")}${compactQ}`
        );
        if (!session || !session.pollActive) return;
        if (!res.success || !res.room) {
          if (session && session.onStatus && res.error && res.error.includes("encontrada")) {
            session.onStatus("disconnected", res.error || "Sala desconectada");
          }
          return;
        }
        const room = res.room;
        const prevStatus = session.status;
        const prevOppDisc = !!session.oppDisconnected;
        session.room = Object.assign({}, session.room || {}, room);
        session.status = room.status;
        session.oppDisconnected = !!room.opponentDisconnected;

        if (prevStatus === "waiting" && room.status === "playing" && session.onMatchStart) {
          session.onMatchStart(room, session);
        }

        if (session.onStatus) {
          if (room.opponentDisconnected) {
            session.onStatus("opponent_disconnected", room.opponentForfeitInSec);
          } else if (prevOppDisc && !room.opponentDisconnected && room.forfeitLoser === null) {
            session.onStatus("opponent_reconnected", 0);
          }
          // Notificar si el rival pidió revancha o si ambos aceptaron y la nueva sala está lista
          if (room.rematchNext && room.rematchNext.nextCode && session.rematchHandledCode !== room.rematchNext.nextCode) {
            session.rematchHandledCode = room.rematchNext.nextCode;
            session.onStatus("rematch_ready", room.rematchNext);
            return;
          }
          const oppSeatKey = String(1 - session.seat);
          if (room.rematchReady && room.rematchReady[oppSeatKey]) {
            session.onStatus("rematch_opponent_ready", room.rematchReady);
          }
        }

        if (Array.isArray(room.actions) && room.actions.length > 0) {
          for (const act of room.actions) {
            if (act.seq > session.lastSeq) session.lastSeq = act.seq;
            if (act.type === "forfeit_disconnect" && session.onRemoteAction) {
              session.onRemoteAction(act);
            } else if (act.seat !== session.seat && session.onRemoteAction) {
              session.onRemoteAction(act);
            }
          }
        }

        if (room.forfeitLoser !== null && room.forfeitLoser !== undefined) {
          stopPolling();
        }
      } catch (_) {
        // Silencioso en microcortes de red
      } finally {
        if (session) {
          session.pollingBusy = false;
          if (session.pollActive) {
            scheduleNext(getAdaptivePollDelayMs());
          }
        }
      }
    };

    tick();
    forcePollFn = () => {
      if (!session || !session.pollActive || session.pollingBusy) return;
      if (session.pollTimer) {
        clearTimeout(session.pollTimer);
        session.pollTimer = null;
      }
      tick();
    };
  }

  function forcePollNow() {
    if (typeof forcePollFn === "function") forcePollFn();
  }

  function stopPolling() {
    forcePollFn = null;
    if (session) {
      session.pollActive = false;
      if (session.pollTimer) {
        clearTimeout(session.pollTimer);
        session.pollTimer = null;
      }
    }
  }

  async function leaveRoom(voluntaryForfeit) {
    const cur = session;
    stopPolling();
    session = null;
    if (cur && cur.code && cur.playerToken) {
      try {
        await apiPost("/api/game/rooms/leave", {
          code: cur.code,
          playerToken: cur.playerToken,
          voluntaryForfeit: !!voluntaryForfeit,
        });
      } catch (_) {}
    }
  }

  function snapshotPositions(st) {
    return {
      ball: { x: st.ball.x, y: st.ball.y, z: st.ball.z },
      buttons: st.buttons.map((b) => ({ id: b.id, x: b.x, y: b.y, expelled: !!b.expelled })),
      takerId: st.setupContext ? (st.setupContext.takerId || null) : null,
      shooterId: st.setupContext ? (st.setupContext.shooterId || null) : null,
      gkId: st.setupContext ? (st.setupContext.gkId || null) : null,
      clockSec: st.clockSec,
    };
  }

  function applyPositionsSnapshot(st, snap) {
    if (!snap) return;
    if (snap.ball) {
      st.ball.x = snap.ball.x;
      st.ball.y = snap.ball.y;
      st.ball.z = snap.ball.z || 0;
    }
    if (Array.isArray(snap.buttons)) {
      const m = new Map();
      for (const item of snap.buttons) m.set(item.id, item);
      for (const b of st.buttons) {
        const s = m.get(b.id);
        if (s) {
          b.x = s.x;
          b.y = s.y;
          b.expelled = !!s.expelled;
        }
      }
    }
    if (st.setupContext) {
      if (snap.takerId) st.setupContext.takerId = snap.takerId;
      if (snap.shooterId) st.setupContext.shooterId = snap.shooterId;
      if (snap.gkId) st.setupContext.gkId = snap.gkId;
    }
    if (typeof snap.clockSec === "number" && snap.clockSec > st.clockSec) {
      st.clockSec = snap.clockSec;
    }
  }

  function snapshotFullState(st) {
    if (!st) return null;
    const safeClone = (obj) => {
      try { return obj ? JSON.parse(JSON.stringify(obj)) : null; } catch (_) { return null; }
    };
    return {
      shotCount: st.shotCount || 0,
      phase: st.phase,
      phaseTeam: st.phaseTeam,
      currentTurn: st.currentTurn,
      teamSides: Array.isArray(st.teamSides) ? st.teamSides.slice() : [-1, 1],
      scores: [
        st.teams && st.teams[0] ? (st.teams[0].score || 0) : 0,
        st.teams && st.teams[1] ? (st.teams[1].score || 0) : 0,
      ],
      clockSec: Number(st.clockSec) || 0,
      clockRunning: !!st.clockRunning,
      overtimeFinalPlay: !!st.overtimeFinalPlay,
      extraTimeActive: !!st.extraTimeActive,
      currentShotType: st.currentShotType || "open",
      currentShotIsThrowIn: !!st.currentShotIsThrowIn,
      forcedShooterId: st.forcedShooterId || null,
      throwInLockedBtnId: Array.isArray(st.throwInLockedBtnId) ? st.throwInLockedBtnId.slice() : [null, null],
      setupContext: safeClone(st.setupContext),
      shootout: safeClone(st.shootout),
      ball: st.ball ? { x: st.ball.x, y: st.ball.y, z: st.ball.z || 0 } : null,
      buttons: Array.isArray(st.buttons)
        ? st.buttons.map((b) => ({
            id: b.id,
            x: b.x,
            y: b.y,
            expelled: !!b.expelled,
            yellowCards: b.yellowCards || 0,
          }))
        : [],
      bannerText: st.bannerText || "",
      bannerSubtext: st.bannerSubtext || "",
      goalBanner: st.goalBanner ? { title: st.goalBanner.title || "", sub: st.goalBanner.sub || "", kind: st.goalBanner.kind || null } : null,
    };
  }

  function applyFullStateSnapshot(st, snap) {
    if (!st || !snap) return false;
    st.tracker = null;
    if (typeof snap.shotCount === "number") st.shotCount = snap.shotCount;
    if (snap.phase) st.phase = snap.phase;
    if (typeof snap.phaseTeam === "number") st.phaseTeam = snap.phaseTeam;
    if (typeof snap.currentTurn === "number") st.currentTurn = snap.currentTurn;
    if (Array.isArray(snap.teamSides) && snap.teamSides.length === 2) st.teamSides = snap.teamSides.slice();
    if (Array.isArray(snap.scores) && st.teams && st.teams[0] && st.teams[1]) {
      st.teams[0].score = Number(snap.scores[0]) || 0;
      st.teams[1].score = Number(snap.scores[1]) || 0;
    }
    if (typeof snap.clockSec === "number") st.clockSec = snap.clockSec;
    if (typeof snap.clockRunning === "boolean") st.clockRunning = snap.clockRunning;
    if (typeof snap.overtimeFinalPlay === "boolean") st.overtimeFinalPlay = snap.overtimeFinalPlay;
    if (typeof snap.extraTimeActive === "boolean") st.extraTimeActive = snap.extraTimeActive;
    st.currentShotType = snap.currentShotType || "open";
    st.currentShotIsThrowIn = !!snap.currentShotIsThrowIn;
    st.forcedShooterId = snap.forcedShooterId || null;
    if (Array.isArray(snap.throwInLockedBtnId)) st.throwInLockedBtnId = snap.throwInLockedBtnId.slice();
    try {
      st.setupContext = snap.setupContext ? JSON.parse(JSON.stringify(snap.setupContext)) : null;
      if (snap.shootout) st.shootout = JSON.parse(JSON.stringify(snap.shootout));
    } catch (_) {}

    if (snap.ball && st.ball) {
      st.ball.x = snap.ball.x;
      st.ball.y = snap.ball.y;
      st.ball.z = snap.ball.z || 0;
      st.ball.vx = 0;
      st.ball.vy = 0;
      st.ball.vz = 0;
      st.ball.restingOnButtonId = null;
      st.ball.handballType = null;
    }
    if (Array.isArray(snap.buttons) && Array.isArray(st.buttons)) {
      const m = new Map();
      for (const item of snap.buttons) m.set(item.id, item);
      for (const b of st.buttons) {
        const s = m.get(b.id);
        if (s) {
          b.x = s.x;
          b.y = s.y;
          b.vx = 0;
          b.vy = 0;
          b.expelled = !!s.expelled;
          if (typeof s.yellowCards === "number") b.yellowCards = s.yellowCards;
        }
      }
    }
    if (snap.bannerText) st.bannerText = snap.bannerText;
    if (snap.bannerSubtext !== undefined) st.bannerSubtext = snap.bannerSubtext;
    if (snap.goalBanner && snap.goalBanner.title) {
      st.goalBanner = { title: snap.goalBanner.title, sub: snap.goalBanner.sub || "", timer: 3.0, kind: snap.goalBanner.kind || null };
    }
    if (BG.Rules) {
      if (st.phase === "PLAYING" && typeof BG.Rules.resetShotTimer === "function") {
        BG.Rules.resetShotTimer(st);
      } else if (typeof BG.Rules.isSetupPhase === "function" && BG.Rules.isSetupPhase(st.phase)) {
        st.setupTimerSec = (typeof BG.Rules.isGoalKickSetupPhase === "function" && BG.Rules.isGoalKickSetupPhase(st.phase)) ? 20 : 15;
        st.shotTimerSec = 0;
      } else if (st.phase === "FULL_TIME") {
        st.setupTimerSec = 0;
        st.shotTimerSec = 0;
      }
    }
    return true;
  }

  function sendAction(type, payload) {
    if (!session || !session.code || !session.playerToken) return Promise.resolve(false);
    const snapCode = session.code;
    const snapToken = session.playerToken;
    if (type === "shot" || type === "confirm_phase" || type === "turn_timeout" || type === "toss_choice" || type === "shot_result") {
      lastMyTurnFlag = false;
    }
    const task = async () => {
      const delays = [0, 350, 800, 1500];
      for (let attempt = 0; attempt < delays.length; attempt++) {
        if (!session || session.code !== snapCode || session.playerToken !== snapToken) return false;
        if (delays[attempt] > 0) {
          await new Promise((r) => setTimeout(r, delays[attempt]));
        }
        const res = await apiPost("/api/game/rooms/action", {
          code: snapCode,
          playerToken: snapToken,
          type,
          payload,
        });
        if (res && res.success) {
          if (session && session.code === snapCode && res.seq > session.lastSeq) {
            session.lastSeq = res.seq;
          }
          return true;
        }
        if (res && res.error && /expirada|inexistente|inválido/i.test(res.error)) return false;
      }
      return false;
    };
    const next = outboundChain.then(task, task);
    outboundChain = next.catch(() => {});
    return next;
  }

  function sendTossChoice(type, value) {
    return sendAction("toss_choice", { choiceType: type, value });
  }

  function sendConfirmPhase(st) {
    return sendAction("confirm_phase", {
      phase: st.phase,
      snapshot: snapshotPositions(st),
      fullState: snapshotFullState(st),
    });
  }

  function sendShot(st, btnId, dirX, dirY, power01) {
    return sendAction("shot", {
      btnId,
      dirX,
      dirY,
      power01,
      shotCount: st.shotCount,
      snapshotBefore: snapshotPositions(st),
    });
  }

  function sendShotResult(st) {
    return sendAction("shot_result", {
      fullState: snapshotFullState(st),
    });
  }

  function sendTurnTimeout(st) {
    return sendAction("turn_timeout", {
      team: st.currentTurn,
      snapshot: snapshotPositions(st),
      fullState: snapshotFullState(st),
    });
  }

  function sendSubstitution(teamIdx, outBtnId, incomingPlayer) {
    return sendAction("substitution", {
      teamIdx,
      outBtnId,
      incomingPlayer,
    });
  }

  function sendPause(st, bySeat, maxSec, pausesUsed) {
    return sendAction("pause_match", {
      bySeat,
      maxSec: Number(maxSec) || 30,
      pausesUsed: Number(pausesUsed) || 1,
      clockSec: st ? st.clockSec : 0,
    });
  }

  function sendResume(st, bySeat, autoExpired) {
    return sendAction("resume_match", {
      bySeat,
      autoExpired: !!autoExpired,
      clockSec: st ? st.clockSec : 0,
    });
  }

  function isMyTurn(st) {
    if (!st || st.mode !== "online" || !st.onlineRoom) return true;
    if (st.phase === "FULL_TIME" || st.phase === "RESOLVING") {
      lastMyTurnFlag = false;
      return false;
    }
    const mine = st.phaseTeam === st.onlineRoom.seat;
    lastMyTurnFlag = mine;
    return mine;
  }

  function getSession() {
    return session;
  }

  BG.Online = {
    getPlayerId,
    getNickname,
    setNickname,
    pingServer,
    getLobby,
    getLeaderboard,
    hasCosmetic,
    getEquippedBall,
    unlockCosmetic,
    equipCosmetic,
    syncProgression,
    createRoom,
    joinRoom,
    quickMatch,
    reportMatchResult,
    requestRematch,
    adoptRematchSession,
    startPolling,
    stopPolling,
    leaveRoom,
    sendTossChoice,
    sendConfirmPhase,
    sendShot,
    sendShotResult,
    sendTurnTimeout,
    sendSubstitution,
    sendPause,
    sendResume,
    forcePollNow,
    snapshotFullState,
    applyFullStateSnapshot,
    applyPositionsSnapshot,
    isMyTurn,
    getSession,
    getApiBase,
  };
})(window.BotonGame);
