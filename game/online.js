/**
 * BotonGame - Cliente Multijugador Online (Salas con Código 1 vs 1 en Tiempo Real)
 * Sincroniza sorteo, acomodamiento de botones, cambios, tiempo límite de tiro y disparos deterministas
 * con el servidor Python (funciona en BotonApp y en BotónFútbol 3D vía Render con CORS).
 * Incluye latido de presencia y detección de desconexión con aviso + margen de 15s antes de victoria por abandono.
 */
window.BotonGame = window.BotonGame || {};

(function (BG) {
  "use strict";

  let session = null; // { code, seat, playerToken, lastSeq, status, pollTimer, onMatchStart, onRemoteAction, onStatus }
  let unloadBound = false;

  function getApiBase() {
    const base = typeof window.BOTON_ONLINE_API_BASE === "string" ? window.BOTON_ONLINE_API_BASE.trim() : "";
    return base.replace(/\/+$/, "");
  }

  function apiUrl(path) {
    return `${getApiBase()}${path}`;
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

  async function apiPost(path, body) {
    try {
      const res = await fetch(apiUrl(path), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body || {}),
      });
      const data = await res.json().catch(() => ({ success: false, error: "Error de red con el servidor online" }));
      if (!res.ok && data.success !== false) data.success = false;
      return data;
    } catch (_) {
      return { success: false, error: "No se pudo conectar al servidor online. Reintentá en unos segundos." };
    }
  }

  async function apiGet(path) {
    try {
      const res = await fetch(apiUrl(path));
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

  async function createRoom({ team, formation, showAimArrow, label, lineup, matchDurationMin }) {
    stopPolling();
    bindUnloadBeaconOnce();
    const res = await apiPost("/api/game/rooms/create", { team, formation, showAimArrow, label, lineup, matchDurationMin });
    if (!res.success) return res;
    session = {
      code: res.code,
      seat: res.seat,
      playerToken: res.playerToken,
      lastSeq: 0,
      status: "waiting",
      room: res.room,
      oppDisconnected: false,
      pollTimer: null,
      pollingBusy: false,
      onMatchStart: null,
      onRemoteAction: null,
      onStatus: null,
    };
    return res;
  }

  async function joinRoom({ code, team, formation, label, lineup }) {
    stopPolling();
    bindUnloadBeaconOnce();
    const res = await apiPost("/api/game/rooms/join", { code, team, formation, label, lineup });
    if (!res.success) return res;
    session = {
      code: res.code,
      seat: res.seat,
      playerToken: res.playerToken,
      lastSeq: 0,
      status: res.room.status || "playing",
      room: res.room,
      oppDisconnected: false,
      pollTimer: null,
      pollingBusy: false,
      onMatchStart: null,
      onRemoteAction: null,
      onStatus: null,
    };
    return res;
  }

  function startPolling(callbacks) {
    if (!session) return;
    stopPolling();
    session.onMatchStart = callbacks && callbacks.onMatchStart;
    session.onRemoteAction = callbacks && callbacks.onRemoteAction;
    session.onStatus = callbacks && callbacks.onStatus;

    const tick = async () => {
      if (!session || session.pollingBusy) return;
      session.pollingBusy = true;
      try {
        const res = await apiGet(
          `/api/game/rooms/state?code=${encodeURIComponent(session.code)}&since=${session.lastSeq}&token=${encodeURIComponent(session.playerToken || "")}`
        );
        if (!res.success || !res.room) {
          if (session && session.onStatus && res.error && res.error.includes("encontrada")) {
            session.onStatus("disconnected", res.error || "Sala desconectada");
          }
          return;
        }
        const room = res.room;
        const prevStatus = session.status;
        const prevOppDisc = !!session.oppDisconnected;
        session.room = room;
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
        if (session) session.pollingBusy = false;
      }
    };

    session.pollTimer = setInterval(tick, 450);
    tick();
  }

  function stopPolling() {
    if (session && session.pollTimer) {
      clearInterval(session.pollTimer);
      session.pollTimer = null;
    }
  }

  async function leaveRoom() {
    const cur = session;
    stopPolling();
    session = null;
    if (cur && cur.code && cur.playerToken) {
      try {
        await apiPost("/api/game/rooms/leave", { code: cur.code, playerToken: cur.playerToken });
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

  async function sendAction(type, payload) {
    if (!session || !session.code || !session.playerToken) return false;
    const res = await apiPost("/api/game/rooms/action", {
      code: session.code,
      playerToken: session.playerToken,
      type,
      payload,
    });
    if (res.success && res.seq > session.lastSeq) {
      session.lastSeq = res.seq;
    }
    return !!res.success;
  }

  function sendTossChoice(type, value) {
    return sendAction("toss_choice", { choiceType: type, value });
  }

  function sendConfirmPhase(st) {
    return sendAction("confirm_phase", {
      phase: st.phase,
      snapshot: snapshotPositions(st),
    });
  }

  function sendShot(st, btnId, dirX, dirY, power01) {
    return sendAction("shot", {
      btnId,
      dirX,
      dirY,
      power01,
      snapshotBefore: snapshotPositions(st),
    });
  }

  function sendTurnTimeout(st) {
    return sendAction("turn_timeout", {
      team: st.currentTurn,
      snapshot: snapshotPositions(st),
    });
  }

  function sendSubstitution(teamIdx, outBtnId, incomingPlayer) {
    return sendAction("substitution", {
      teamIdx,
      outBtnId,
      incomingPlayer,
    });
  }

  function isMyTurn(st) {
    if (!st || st.mode !== "online" || !st.onlineRoom) return true;
    if (st.phase === "FULL_TIME" || st.phase === "RESOLVING") return false;
    return st.phaseTeam === st.onlineRoom.seat;
  }

  function getSession() {
    return session;
  }

  BG.Online = {
    pingServer,
    createRoom,
    joinRoom,
    startPolling,
    stopPolling,
    leaveRoom,
    sendTossChoice,
    sendConfirmPhase,
    sendShot,
    sendTurnTimeout,
    sendSubstitution,
    applyPositionsSnapshot,
    isMyTurn,
    getSession,
    getApiBase,
  };
})(window.BotonGame);
