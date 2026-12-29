/**
 * BotonGame - Motor de Reglamento Oficial de Fútbol de Botones
 * Incluye:
 * - 15 min corridos + última jugada (termina solo con Gol o Saque de Arco)
 * - Sorteo inicial (lado o saque)
 * - 10+1 botones (golero circular con hasta 50% dentro de su arco)
 * - Botón que sale de la cancha vuelve al punto inicial donde salió
 * - Faltas por dedos (2=amarilla, >4=roja); falta dentro del área = PENAL desde punto central
 * - Mano (encima/debajo) -> Tiro Libre (o Penal si es en área propia; sin mano en saque de banda)
 * - Tiros Libres (campo rival vs campo propio)
 * - Córners (2 modalidades) con acomodamiento libre del lanzador
 * - Saque de Banda con acomodamiento libre del lanzador + bloqueo 1 turno
 * - Saque de Arco con reacomodo libre de ambos equipos (rivales fuera del área y a >=4 dedos)
 * - Cronómetro de 15 segundos para acomodamientos en modo 1 vs 1
 * - Flecha de puntería opcional (bloqueada en 1 vs 1 tras iniciar, conmutable en 1 vs IA)
 */
window.BotonGame = window.BotonGame || {};

(function (BG) {
  "use strict";

  const C = BG.Physics.CONST;
  const hypot = BG.Physics.hypot;
  const clamp = BG.Physics.clamp;

  const ALLOWED_DURATIONS_MIN = [5, 10, 15];
  const MATCH_DURATION_SEC = 15 * 60; // 15 minutos corridos por defecto
  const SETUP_TIMER_SEC = 15.0;       // 15 segundos para acomodar en modo 1 vs 1
  const GOAL_KICK_SETUP_TIMER_SEC = 20.0; // 20 segundos para acomodar en Saque de Arco
  const GOAL_KICK_SHOT_TIMER_SEC = 20.0;  // 20 segundos para ejecutar el Saque de Arco
  const SHOT_TIMER_SEC = 10.0;        // 10 segundos límite por tiro en modo multijugador (1 vs 1 local u online)
  const AI_USER_SHOT_TIMER_SEC = 20.0; // 20 segundos límite por tiro del usuario en partidos 1 vs IA
  const MAX_SUBS_PER_MATCH = 3;       // Máximo de cambios permitidos por equipo

  function normalizeDurationMin(val) {
    const n = Number(val);
    return ALLOWED_DURATIONS_MIN.includes(n) ? n : 15;
  }

  function getExtraTimeSec(matchDurationMin) {
    const m = normalizeDurationMin(matchDurationMin);
    if (m === 5) return 90;   // 1 minuto y medio
    if (m === 10) return 150; // 2 minutos y medio
    return 300;               // 5 minutos
  }

  function formatDurationLabel(totalSec) {
    const sec = Math.max(0, Math.round(totalSec || 0));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  const SETUP_PHASES = new Set([
    "KICKOFF_SETUP_0",
    "KICKOFF_SETUP_1",
    "KICKOFF_PICK_TAKER",
    "FK_RIVAL_SHOOTER",
    "FK_RIVAL_DEF_PLACE",
    "FK_RIVAL_ATT_PLACE",
    "FK_OWN_SELECT",
    "FK_OWN_DEF_ONE",
    "PENALTY_SHOOTER_PLACE",
    "PENALTY_GK_PLACE",
    "PENALTY_ATT_PLACE",
    "SHOOTOUT_SHOOTER_PLACE",
    "SHOOTOUT_GK_PLACE",
    "CORNER_DEF_PLACE",
    "CORNER_ATT_PLACE",
    "CORNER_PICK_TAKER",
    "GOAL_KICK_DEF_PLACE",
    "GOAL_KICK_OPP_PLACE",
    "THROW_IN_PICK",
  ]);

  function buildButtonFromPlayer(teamIdx, slotIdx, id, p, x, y) {
    return {
      id,
      team: teamIdx,
      slot: slotIdx,
      playerKey: p.playerKey || p.name,
      isFictional: !!p.isFictional,
      name: p.name,
      shortName: p.shortName,
      number: p.number,
      pos: p.pos,
      isGK: !!p.isGK,
      foto: p.foto || "",
      buttonTexture: p.buttonTexture || "",
      rimColor: p.rimColor || "#1e293b",
      material: p.material || null,
      puntaje: p.puntaje,
      attrs: p.attrs,
      inclinacion: p.inclinacion,
      statsSource: p.statsSource,
      phys: p.phys,
      r: p.phys.radius,
      x: x !== undefined ? x : C.CENTER_X,
      y: y !== undefined ? y : C.CENTER_Y,
      vx: 0,
      vy: 0,
      yellowCards: 0,
      expelled: false,
      raw: p.raw || null,
    };
  }

  function createMatchState(config) {
    const [gkPal0, gkPal1] = BG.Attributes && BG.Attributes.getContrastingGkPalettes && config.teams.length >= 2
      ? BG.Attributes.getContrastingGkPalettes(config.teams[0].palette, config.teams[1].palette)
      : [null, null];

    const teams = config.teams.map((t, idx) => ({
      idx,
      name: t.name,
      badge: t.badge || "",
      palette: t.palette,
      gkPalette: (idx === 0 ? gkPal0 : gkPal1) || (t.palette && t.palette.gkPalette) || null,
      formation: t.formation || "4.3.3 Saque inicial",
      score: 0,
      yellows: 0,
      reds: 0,
      shots: 0,
      fouls: 0,
      squad11: t.squad11,
      bench: Array.isArray(t.bench) ? t.bench.slice() : [],
      suspended: Array.isArray(t.suspended) ? t.suspended.slice() : [],
      subbedOut: [],
      subsUsed: 0,
      maxSubs: MAX_SUBS_PER_MATCH,
      substitutions: [],
    }));

    const buttons = [];
    teams.forEach((team, teamIdx) => {
      team.squad11.forEach((p, slotIdx) => {
        buttons.push(buildButtonFromPlayer(teamIdx, slotIdx, `t${teamIdx}_p${slotIdx}`, p, C.CENTER_X, C.CENTER_Y));
      });
    });

    const tossWinner = config.tossWinner !== undefined ? config.tossWinner : (Math.random() < 0.5 ? 0 : 1);
    const mode = config.mode || "2p";
    const aiTeam = config.aiTeam !== undefined ? config.aiTeam : 1;
    const matchDurationMin = normalizeDurationMin(config.matchDurationMin);
    const tossCaller = mode === "ai" ? (1 - aiTeam) : 0;

    return {
      mode,
      aiTeam,
      aiDifficulty: clamp(Number(config.aiDifficulty) || 3, 1, 5),
      matchDurationMin,
      matchDurationSec: matchDurationMin * 60,
      onlineRoom: config.onlineRoom || null,
      championshipCtx: config.championshipCtx || null,
      showAimArrow: config.showAimArrow !== false,
      aimArrowLocked: mode === "2p" || mode === "online",
      buttonSkin: config.buttonSkin || "uniform", // 'uniform' (tapa uniforme del equipo) | 'portrait' (retrato jugador)
      cameraMode: config.cameraMode === "2d" ? "2d" : "3d_table", // '3d_table' | '2d'
      teams,
      buttons,
      ball: BG.Physics.createBall(C.CENTER_X, C.CENTER_Y),

      teamSides: [-1, 1],
      firstKickoffTeam: 0,
      currentTurn: 0,

      toss: mode === "online"
        ? {
            winner: tossWinner,
            loser: 1 - tossWinner,
            winnerPicked: null,
            step: "winner_choose",
            caller: 0,
            calledSide: null,
            coinResult: null,
          }
        : {
            winner: null,
            loser: null,
            winnerPicked: null,
            step: "call",
            caller: tossCaller,
            calledSide: null,
            coinResult: null,
          },

      phase: "TOSS",
      phaseTeam: mode === "online" ? tossWinner : tossCaller,
      setupContext: null,
      setupTimerSec: 0,
      shotTimerSec: 0,
      onlineOpponentDisconnected: false,
      onlineForfeitCountdown: null,

      throwInLockedBtnId: [null, null],
      currentShotIsThrowIn: false,
      currentShotType: "open", // 'open' | 'kickoff' | 'freekick' | 'penalty' | 'corner' | 'goalkick' | 'throwin'
      forcedShooterId: null,

      clockSec: 0,
      clockRunning: false,
      isPaused: false,
      overtimeFinalPlay: false,
      extraTimeActive: false,
      extraTimeCompleted: false,
      extraTimeSec: 0,
      shootout: null,

      tracker: null,
      shotCount: 0,

      selectedButtonId: null,
      elevation01: 0,
      eventsLog: [],
      matchEvents: [],
      replays: [],
      lastShotOutcome: null,
      teamCrossbars: [0, 0],
      teamMaxDeficit: [0, 0],
      bannerText: "Sorteo inicial",
      bannerSubtext: "",
      goalBanner: null,
    };
  }

  function isSetupPhase(phase) {
    return SETUP_PHASES.has(phase);
  }

  function isGoalKickSetupPhase(phase) {
    return phase === "GOAL_KICK_DEF_PLACE" || phase === "GOAL_KICK_OPP_PLACE";
  }

  function isHumanSetupPhaseTimed(st) {
    if (!st || st.challenge || !isSetupPhase(st.phase)) return false;
    if (st.mode === "2p" || st.mode === "online") return true;
    return st.mode === "ai" && st.phaseTeam !== st.aiTeam;
  }

  function resetSetupTimer(st) {
    if (isHumanSetupPhaseTimed(st)) {
      st.setupTimerSec = (isGoalKickSetupPhase(st.phase) || st.mode === "ai") ? GOAL_KICK_SETUP_TIMER_SEC : SETUP_TIMER_SEC;
      st.shotTimerSec = 0;
    } else {
      st.setupTimerSec = 0;
    }
  }

  function getActiveShotLimitSec(st) {
    if (!st) return 0;
    if (st.mode === "2p" || st.mode === "online") return SHOT_TIMER_SEC;
    if (st.mode === "ai" && !st.challenge && st.currentTurn !== st.aiTeam) return AI_USER_SHOT_TIMER_SEC;
    return 0;
  }

  function resetShotTimer(st) {
    const limit = getActiveShotLimitSec(st);
    if (limit > 0 && st.phase === "PLAYING") {
      st.shotTimerSec = limit;
    } else {
      st.shotTimerSec = 0;
    }
  }

  function addLog(st, icon, text) {
    const mins = Math.floor(st.clockSec / 60);
    const secs = Math.floor(st.clockSec % 60);
    const stamp = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    st.eventsLog.unshift({ stamp, icon, text });
    if (st.eventsLog.length > 60) st.eventsLog.pop();
  }

  function isInOpponentHalf(x, team, teamSides) {
    return teamSides[team] === -1 ? x > C.CENTER_X : x < C.CENTER_X;
  }

  function isInsidePenaltyArea(x, y, defendingSide, pad) {
    const p = pad || 0;
    if (y < C.PEN_Y1 - p || y > C.PEN_Y2 + p) return false;
    if (defendingSide === -1) return x <= C.PEN_W + p;
    return x >= C.PITCH_W - C.PEN_W - p;
  }

  function normalizeFormationKey(name) {
    return String(name || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[-_.]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function findCustomFormationSlots(preferredName) {
    const map = loadCustomFormationsMap();
    const target = normalizeFormationKey(preferredName);
    if (!target) return null;
    for (const [k, slots] of Object.entries(map)) {
      if (normalizeFormationKey(k) === target && Array.isArray(slots) && slots.length > 0) {
        return { name: k, fullPitch: true, slots };
      }
    }
    return null;
  }

  function resolveFormationDef(formationName) {
    const custom = findCustomFormationSlots(formationName);
    if (custom) return custom;
    const raw = BG.Attributes.FORMATIONS[formationName] || BG.Attributes.FORMATIONS["4.3.3 Saque inicial"];
    if (Array.isArray(raw)) return { name: formationName, fullPitch: false, slots: raw };
    if (raw && Array.isArray(raw.slots)) return { name: BG.Attributes.FORMATIONS[formationName] ? formationName : "4.3.3 Saque inicial", fullPitch: !!raw.fullPitch, slots: raw.slots };
    const fallback = BG.Attributes.FORMATIONS["4.3.3 Saque inicial"];
    return { name: "4.3.3 Saque inicial", fullPitch: true, slots: fallback && fallback.slots ? fallback.slots : [] };
  }

  function applyFormation(st, teamIdx, formationName) {
    const fname = formationName || st.teams[teamIdx].formation || "4.3.3 Saque inicial";
    st.teams[teamIdx].formation = fname;
    const def = resolveFormationDef(fname);
    const side = st.teamSides[teamIdx];
    const teamBtns = st.buttons.filter((b) => b.team === teamIdx && !b.expelled);

    const gk = teamBtns.find((b) => b.isGK);
    const field = teamBtns.filter((b) => !b.isGK);

    if (gk) {
      const s0 = def.slots[0];
      if (def.fullPitch && s0) {
        gk.x = side === -1 ? s0.fx * C.PITCH_W : C.PITCH_W - s0.fx * C.PITCH_W;
        gk.y = clamp(s0.fy * C.PITCH_H, gk.r, C.PITCH_H - gk.r);
      } else {
        gk.x = side === -1 ? 0.5 : C.PITCH_W - 0.5;
        gk.y = C.CENTER_Y;
      }
      gk.vx = 0;
      gk.vy = 0;
    }

    const fieldSlots = def.slots.slice(1);
    field.forEach((b, idx) => {
      const s = fieldSlots[idx] || { fx: 0.4, fy: 0.5 };
      if (def.fullPitch) {
        b.x = side === -1 ? s.fx * C.PITCH_W : C.PITCH_W - s.fx * C.PITCH_W;
      } else {
        const xFromOwnLine = s.fx * (C.CENTER_X - 4);
        b.x = side === -1 ? Math.max(b.r + 1, xFromOwnLine) : Math.min(C.PITCH_W - b.r - 1, C.PITCH_W - xFromOwnLine);
      }
      b.y = clamp(s.fy * C.PITCH_H, b.r, C.PITCH_H - b.r);
      b.vx = 0;
      b.vy = 0;
      enforceOwnHalfOutsideCenter(b, side);
    });

    BG.Physics.clampButtonsInsidePitch(st.buttons, st.teamSides);
  }

  /**
   * Aplica una formación por nombre (priorizando las formaciones guardadas por el usuario en localStorage,
   * ej: "4.3.3 Saque inicial", "4.3.3 Saque arco ofensivo", "4.3.3 Saque arco defensivo") respetando
   * las restricciones legales de la fase activa.
   */
  function applyNamedFormationOrCustom(st, teamIdx, preferredName, fallbackName) {
    const def = findCustomFormationSlots(preferredName) || resolveFormationDef(preferredName) || resolveFormationDef(fallbackName);
    const side = st.teamSides[teamIdx];
    const ctx = st.setupContext;
    const teamBtns = st.buttons.filter((b) => b.team === teamIdx && !b.expelled);
    const gk = teamBtns.find((b) => b.isGK);
    const field = teamBtns.filter((b) => !b.isGK);

    if (gk && def.slots[0]) {
      const s0 = def.slots[0];
      gk.x = def.fullPitch ? (side === -1 ? s0.fx * C.PITCH_W : C.PITCH_W - s0.fx * C.PITCH_W) : (side === -1 ? 0.5 : C.PITCH_W - 0.5);
      gk.y = clamp(s0.fy * C.PITCH_H, gk.r, C.PITCH_H - gk.r);
    }

    const lockedShooterId = ctx && (ctx.shooterId || ctx.takerId);
    const fieldSlots = def.slots.slice(1);
    field.forEach((b, idx) => {
      if (lockedShooterId && b.id === lockedShooterId) return;
      const s = fieldSlots[idx] || { fx: 0.35, fy: 0.5 };
      if (def.fullPitch) {
        b.x = side === -1 ? s.fx * C.PITCH_W : C.PITCH_W - s.fx * C.PITCH_W;
      } else {
        const xFromOwnLine = s.fx * (C.CENTER_X - 4);
        b.x = side === -1 ? xFromOwnLine : C.PITCH_W - xFromOwnLine;
      }
      const targetY = s.alignBallY && st.ball ? st.ball.y : s.fy * C.PITCH_H;
      b.y = clamp(targetY, b.r, C.PITCH_H - b.r);
      keepButtonNotOverlappingBall(b, st.ball);
    });

    if (st.phase === "KICKOFF_SETUP_0" || st.phase === "KICKOFF_SETUP_1") {
      field.forEach((b) => enforceOwnHalfOutsideCenter(b, side));
    } else if (st.phase === "GOAL_KICK_DEF_PLACE" && ctx) {
      evictTeamFromPenaltyArea(st.buttons, teamIdx, -ctx.defSide);
      if (ctx.isGkSave && gk) {
        clampGkInsideOwnPenaltyArea(gk, ctx.defSide);
        placeGkBehindBallInBox(gk, st.ball, ctx.defSide);
      }
    } else if (st.phase === "GOAL_KICK_OPP_PLACE" && ctx) {
      if (ctx.isGkSave) {
        evictTeamFromHalf(st.buttons, teamIdx, ctx.defSide);
      } else {
        evictTeamFromPenaltyArea(st.buttons, teamIdx, ctx.defSide);
        pushTeamAwayFromBall(st.buttons, teamIdx, st.ball.x, st.ball.y, 4 * C.DEDO_CM, st.teamSides, lockedShooterId);
      }
    } else if ((st.phase === "CORNER_DEF_PLACE" || st.phase === "FK_RIVAL_DEF_PLACE") && ctx) {
      pushTeamAwayFromBall(st.buttons, teamIdx, st.ball.x, st.ball.y, 4 * C.DEDO_CM, st.teamSides, lockedShooterId);
    }
    clampNonShooterButtonsInsidePitch(st, lockedShooterId);
    return true;
  }

  function enforceOwnHalfOutsideCenter(btn, side) {
    if (side === -1) {
      btn.x = Math.min(btn.x, C.CENTER_X - btn.r - 0.4);
    } else {
      btn.x = Math.max(btn.x, C.CENTER_X + btn.r + 0.4);
    }
    const dx = btn.x - C.CENTER_X;
    const dy = btn.y - C.CENTER_Y;
    const minD = C.CENTER_R + btn.r + 0.4;
    const d = hypot(dx, dy);
    if (d < minD) {
      const ang = d > 1e-4 ? Math.atan2(dy, dx) : (side === -1 ? Math.PI : 0);
      btn.x = C.CENTER_X + Math.cos(ang) * minD;
      btn.y = C.CENTER_Y + Math.sin(ang) * minD;
      if (side === -1 && btn.x > C.CENTER_X - btn.r - 0.4) btn.x = C.CENTER_X - btn.r - 0.4;
      if (side === 1 && btn.x < C.CENTER_X + btn.r + 0.4) btn.x = C.CENTER_X + btn.r + 0.4;
    }
  }

  // ==================== SORTEO ====================

  function startCoinFlip(st, calledSide) {
    if (!st || st.phase !== "TOSS" || !st.toss || st.toss.step !== "call") return null;
    const picked = calledSide === "tails" ? "tails" : "heads";
    const coinResult = Math.random() < 0.5 ? "heads" : "tails";
    const caller = st.toss.caller != null ? st.toss.caller : 0;
    const callerWon = coinResult === picked;
    const winner = callerWon ? caller : (1 - caller);
    st.toss.calledSide = picked;
    st.toss.coinResult = coinResult;
    st.toss.winner = winner;
    st.toss.loser = 1 - winner;
    st.toss.step = "flipping";
    return { calledSide: picked, coinResult, winner, loser: 1 - winner, callerWon };
  }

  function finishCoinFlip(st) {
    if (!st || st.phase !== "TOSS" || !st.toss || (st.toss.step !== "flipping" && st.toss.step !== "result_pause")) return;
    st.toss.step = "winner_choose";
    st.phaseTeam = st.toss.winner;
    const sideTxt = st.toss.coinResult === "heads" ? "Cara" : "Cruz";
    addLog(st, "🪙", `Sorteo: salió ${sideTxt} — ganó ${st.teams[st.toss.winner].name}.`);
  }

  function handleTossChoice(st, choiceType, value) {
    if (st.phase !== "TOSS") return;
    const w = st.toss.winner;
    const l = st.toss.loser;

    if (st.toss.step === "winner_choose") {
      if (choiceType === "side") {
        st.teamSides[w] = value;
        st.teamSides[l] = -value;
        st.toss.winnerPicked = "side";
        st.toss.step = "loser_choose";
        st.phaseTeam = l;
        addLog(st, "🪙", `${st.teams[w].name} ganó el sorteo y eligió cancha ${value === -1 ? "izquierda" : "derecha"}.`);
      } else if (choiceType === "kickoff") {
        st.firstKickoffTeam = value ? w : l;
        st.toss.winnerPicked = "kickoff";
        st.toss.step = "loser_choose";
        st.phaseTeam = l;
        addLog(st, "🪙", `${st.teams[w].name} ganó el sorteo y eligió ${value ? "sacar primero" : "que saque el rival"}.`);
      }
    } else if (st.toss.step === "loser_choose") {
      if (st.toss.winnerPicked === "side") {
        st.firstKickoffTeam = value ? l : w;
        addLog(st, "🪙", `${st.teams[l].name} eligió ${value ? "sacar primero" : "que saque el rival"}.`);
      } else {
        st.teamSides[l] = value;
        st.teamSides[w] = -value;
        addLog(st, "🪙", `${st.teams[l].name} eligió cancha ${value === -1 ? "izquierda" : "derecha"}.`);
      }
      st.toss.step = "done";
      enterKickoffSetup(st, st.firstKickoffTeam, true);
    }
  }

  // ==================== SAQUE INICIAL ====================

  function enterKickoffSetup(st, kickoffTeam, isMatchStart) {
    st.ball = BG.Physics.createBall(C.CENTER_X, C.CENTER_Y);
    st.currentTurn = kickoffTeam;
    st.forcedShooterId = null;
    st.currentShotType = "kickoff";
    st.currentShotIsThrowIn = false;
    st.throwInLockedBtnId = [null, null];

    applyFormation(st, 0, st.teams[0].formation || "4.3.3 Saque inicial");
    applyFormation(st, 1, st.mode === "ai" && st.aiTeam === 1 ? "4.3.3 Saque inicial" : (st.teams[1].formation || "4.3.3 Saque inicial"));
    if (st.mode === "ai" && st.aiTeam === 0) {
      applyFormation(st, 0, "4.3.3 Saque inicial");
    }

    // En 1v1 (local u online) cada equipo tiene su turno de 15s para acomodar; en 1vIA solo acomoda el humano
    const firstPlacer = st.mode === "ai" ? (1 - st.aiTeam) : kickoffTeam;
    st.phase = "KICKOFF_SETUP_0";
    st.phaseTeam = firstPlacer;
    st.setupContext = {
      type: "kickoff",
      isMatchStart: !!isMatchStart,
      kickoffTeam,
      firstPlacer,
      secondPlacer: 1 - firstPlacer,
    };
    st.selectedButtonId = null;
    resetSetupTimer(st);
    st.bannerText = isMatchStart
      ? `Saque inicial — Acomoda ${st.teams[firstPlacer].name}`
      : `Reanudación — Acomoda ${st.teams[firstPlacer].name}`;
    st.bannerSubtext = "Acomodá tus botones dentro de tu campo y fuera del círculo central.";
  }

  function advanceKickoffSetup(st) {
    if (!st.setupContext) return;
    const ctx = st.setupContext;

    if (st.phase === "KICKOFF_SETUP_0" && (st.mode === "2p" || st.mode === "online")) {
      st.phase = "KICKOFF_SETUP_1";
      st.phaseTeam = ctx.secondPlacer;
      st.selectedButtonId = null;
      resetSetupTimer(st);
      st.bannerText = `Saque inicial — Acomoda ${st.teams[ctx.secondPlacer].name}`;
      st.bannerSubtext = "Acomodá tus botones dentro de tu campo y fuera del círculo central.";
      return;
    }

    if (st.phase === "KICKOFF_SETUP_0" || st.phase === "KICKOFF_SETUP_1") {
      // Cerrar acomodamiento global y pasar a ubicar libremente al sacador alrededor de la pelota central
      for (const b of st.buttons) {
        if (b.expelled) continue;
        if (!b.isGK) enforceOwnHalfOutsideCenter(b, st.teamSides[b.team]);
      }
      BG.Physics.clampButtonsInsidePitch(st.buttons, st.teamSides);

      const koTeam = ctx.kickoffTeam;
      const side = st.teamSides[koTeam];
      const candidates = st.buttons.filter((b) => b.team === koTeam && !b.expelled && !b.isGK);
      let taker = null;
      if (candidates.length > 0) {
        candidates.sort((a, b) => hypot(a.x - C.CENTER_X, a.y - C.CENTER_Y) - hypot(b.x - C.CENTER_X, b.y - C.CENTER_Y));
        taker = candidates[0];
      } else {
        taker = st.buttons.find((b) => b.team === koTeam && !b.expelled) || null;
      }

      if (taker) {
        ctx.takerOrigPos = { id: taker.id, x: taker.x, y: taker.y };
        ctx.takerId = taker.id;
        // Ubicación inicial cómoda (no pegada a la pelota) para poder apuntar y arrastrar libremente
        taker.x = C.CENTER_X + side * (taker.r + C.BALL_R + 3.4);
        taker.y = C.CENTER_Y;
      }

      st.phase = "KICKOFF_PICK_TAKER";
      st.phaseTeam = koTeam;
      st.selectedButtonId = taker ? taker.id : null;
      resetSetupTimer(st);
      st.bannerText = `Saque Inicial — Acomoda sacador (${st.teams[koTeam].name})`;
      st.bannerSubtext = "Clic en otro botón tuyo para cambiar de sacador y ARRASTRALO alrededor de la pelota central para elegir ángulo y distancia.";
      return;
    }

    if (st.phase === "KICKOFF_PICK_TAKER") {
      // Preservar EXACTAMENTE donde el jugador acomodó al sacador!
      const koTeam = ctx.kickoffTeam;
      const taker = st.buttons.find((b) => b.id === ctx.takerId && !b.expelled) ||
        pickNearestAvailableButton(st, koTeam, C.CENTER_X, C.CENTER_Y);
      if (taker) {
        keepButtonNotOverlappingBall(taker, st.ball);
        st.selectedButtonId = taker.id;
        st.forcedShooterId = taker.id;
      }
      st.phase = "PLAYING";
      st.phaseTeam = koTeam;
      st.currentTurn = koTeam;
      st.clockRunning = true;
      st.setupContext = null;
      st.setupTimerSec = 0;
      resetShotTimer(st);
      if (
        st.mode === "2p" ||
        st.mode === "online" ||
        (st.mode === "ai" && !st.challenge && ctx.defTeam !== st.aiTeam)
      ) {
        st.shotTimerSec = GOAL_KICK_SHOT_TIMER_SEC;
      }
      addLog(st, "⚽", `¡Pitazo! Saca ${st.teams[koTeam].name}.`);
      updateTurnBanner(st);
    }
  }

  function selectKickoffTaker(st, btn) {
    if (st.phase !== "KICKOFF_PICK_TAKER" || !st.setupContext) return;
    const ctx = st.setupContext;
    if (btn.team !== ctx.kickoffTeam || btn.expelled) return;
    if (ctx.takerId !== btn.id) {
      if (ctx.takerOrigPos && ctx.takerOrigPos.id) {
        const prevBtn = st.buttons.find((b) => b.id === ctx.takerOrigPos.id);
        if (prevBtn) {
          prevBtn.x = ctx.takerOrigPos.x;
          prevBtn.y = ctx.takerOrigPos.y;
        }
      }
      const side = st.teamSides[ctx.kickoffTeam];
      ctx.takerOrigPos = { id: btn.id, x: btn.x, y: btn.y };
      ctx.takerId = btn.id;
      btn.x = C.CENTER_X + side * (btn.r + C.BALL_R + 3.4);
      btn.y = C.CENTER_Y;
    }
    st.selectedButtonId = btn.id;
  }

  function updateTurnBanner(st) {
    const tName = st.teams[st.currentTurn].name;
    const canScore = st.currentShotType === "penalty" || isInOpponentHalf(st.ball.x, st.currentTurn, st.teamSides);
    const lockedId = st.throwInLockedBtnId[st.currentTurn];
    const lockedBtn = lockedId ? st.buttons.find((b) => b.id === lockedId) : null;

    st.bannerText = `Turno de ${tName}`;
    let extra = canScore ? "🎯 Pelota en campo rival — ¡Gol habilitado!" : "📍 Pelota en campo propio (gol solo desde campo rival)";
    if (lockedBtn) {
      extra += ` • ⛔ #${lockedBtn.number} ${lockedBtn.shortName} bloqueado (sacó lateral)`;
    }
    if (st.overtimeFinalPlay) {
      const durLbl = formatDurationLabel(st.matchDurationSec || MATCH_DURATION_SEC);
      extra = st.extraTimeActive
        ? `⏰ Alargue ${durLbl} cumplido — ÚLTIMA JUGADA (termina con Gol o Saque de Arco)`
        : `⏰ ${durLbl} cumplidos — ÚLTIMA JUGADA (termina con Gol o Saque de Arco)`;
    }
    st.bannerSubtext = extra;
  }

  function canSelectButtonToShoot(st, btn) {
    if (!btn || btn.expelled) return false;
    if (st.phase !== "PLAYING") return false;
    if (btn.team !== st.currentTurn) return false;
    // En pelotas paradas o saque inicial con lanzador designado, ese botón siempre puede ejecutar (excepción a bloqueo de lateral)
    if (st.forcedShooterId) return btn.id === st.forcedShooterId;
    if (st.throwInLockedBtnId[btn.team] === btn.id) return false;
    return true;
  }

  function executeShot(st, btnId, dirX, dirY, power01, elevation01) {
    if (st.phase !== "PLAYING") return false;
    st.goalBanner = null;
    const btn = st.buttons.find((b) => b.id === btnId);
    if (!canSelectButtonToShoot(st, btn)) return false;

    st.shotCount++;
    st.teams[btn.team].shots++;
    st.ball.restingOnButtonId = null;
    st.ball.restingOffsetX = 0;
    st.ball.restingOffsetY = 0;
    st.ball.handballType = null;

    const isOnlineRoom = st.mode === "online" && !!st.onlineRoom;
    const activeBallId = isOnlineRoom
      ? ((st.onlineRoom.host && st.onlineRoom.host.equippedBall) || "ball_classic")
      : (st.localBallOverride
        || (BG.Progression && typeof BG.Progression.getEquippedBall === "function" ? BG.Progression.getEquippedBall() : "ball_classic"));
    const canonicalThemeId = isOnlineRoom ? (st.onlineRoom.themeId || "clasica") : undefined;
    st.tracker = BG.Physics.createShotTracker(btn, st.buttons, st.ball, btn.team, activeBallId, canonicalThemeId);
    st.tracker.enableAudio = true;
    // Para lanzadores ubicados momentáneamente en el borde externo en córner/lateral/tiro libre,
    // su punto seguro de retorno si vuelven a salir es dentro de cancha cerca de donde estaban
    if (st.currentShotType === "corner" || st.currentShotType === "throwin" || st.currentShotType === "freekick") {
      st.tracker.startPos[btn.id] = {
        x: clamp(btn.x, btn.r + 0.5, C.PITCH_W - btn.r - 0.5),
        y: clamp(btn.y, btn.r + 0.5, C.PITCH_H - btn.r - 0.5),
      };
    }
    st.tracker.wasThrowIn = st.currentShotIsThrowIn;
    st.tracker.shotType = st.currentShotType;

    BG.Physics.applyButtonImpulse(btn, dirX, dirY, power01, elevation01, st.shotCount * 37 + btn.slot);
    st.phase = "RESOLVING";
    st.selectedButtonId = btn.id;
    st.forcedShooterId = null;
    st.setupTimerSec = 0;
    st.shotTimerSec = 0;
    return true;
  }

  function resolveCompletedShot(st) {
    const tr = st.tracker;
    if (!tr) {
      st.phase = "PLAYING";
      return;
    }

    const shooterTeam = tr.shooterTeam;
    const rivalTeam = 1 - shooterTeam;
    const shooterBtn = st.buttons.find((b) => b.id === tr.shooterId);

    // 1. Si un botón SALIÓ de la cancha, vuelve contra la banda por donde salió inicialmente; si solo sobresale un poco, se ajusta adentro
    //    Pasar st.ball (si no salió ni está encima de un botón) garantiza que ningún botón que vuelve de la banda tape la pelota sobre la línea!
    const keepBallClear = (!tr.outSide && !tr.goalSide && !st.ball.restingOnButtonId) ? st.ball : null;
    const returnedOut = BG.Physics.clampButtonsInsidePitch(st.buttons, st.teamSides, tr.buttonFirstExit, keepBallClear);
    if (returnedOut.length > 0) {
      const names = returnedOut.map((b) => `#${b.number} ${b.shortName}`).join(", ");
      addLog(st, "↩️", `Salió de la cancha y volvió contra la banda de salida: ${names}.`);
    }

    // Bloqueo de saque de banda
    if (tr.wasThrowIn) {
      st.throwInLockedBtnId[shooterTeam] = shooterBtn ? shooterBtn.id : null;
    } else {
      st.throwInLockedBtnId[shooterTeam] = null;
    }
    const shotType = tr.shotType || "open";
    st.currentShotIsThrowIn = false;
    st.currentShotType = "open";

    // Resolución exclusiva para TANDA DE PENALES (un único remate: gol o errado/atajado, sin rebote)
    if (shotType === "shootout_penalty" && st.shootout && st.shootout.active) {
      resolveShootoutShot(st, tr, shooterBtn);
      return;
    }

    // 2. Verificar FALTA (golpeó rival sin tocar pelota antes: >=2 dedos amarilla, >4 dedos roja)
    st.lastShotOutcome = null;
    const minNow = Math.max(1, Math.ceil((st.clockSec || 1) / 60));
    const foulRes = BG.Physics.evaluateFoul(st.buttons, tr);
    if (foulRes.foul && shooterBtn) {
      st.teams[shooterTeam].fouls++;
      const foulCm = foulRes.cm !== undefined ? foulRes.cm : Math.round((foulRes.dedos || 0) * C.DEDO_CM * 10) / 10;
      if (foulRes.card === "red") {
        shooterBtn.expelled = true;
        st.teams[shooterTeam].reds++;
        const exitNote = foulRes.exitedPitch ? " hasta la banda" : "";
        const suspCount = foulRes.suspensionMatches || 1;
        const suspNote = ` (${suspCount} ${suspCount === 1 ? "fecha" : "fechas"} de sanción)`;
        st.matchEvents.push({
          type: "red",
          teamIdx: shooterTeam,
          teamName: st.teams[shooterTeam].name,
          playerName: shooterBtn.name,
          number: shooterBtn.number,
          minute: minNow,
          suspensionMatches: suspCount,
        });
        st.lastShotOutcome = { kind: "red", important: true, title: `🟥 Roja a ${shooterBtn.shortName} (${foulCm} cm)` };
        addLog(st, "🟥", `¡ROJA DIRECTA! ${shooterBtn.shortName} (${st.teams[shooterTeam].name}) — falta grave: desplazó ${foulCm} cm${exitNote} sin pelota (> 7.2 cm).${suspNote} Expulsado.`);
        showToastBanner(st, "🟥 EXPULSIÓN Y FALTA GRAVE", `${shooterBtn.shortName} desplazó ${foulCm} cm${exitNote} (> 7.2 cm).${suspNote}`);
      } else if (foulRes.card === "yellow") {
        shooterBtn.yellowCards++;
        st.teams[shooterTeam].yellows++;
        const exitNote = foulRes.exitedPitch ? " hasta la banda" : "";
        if (shooterBtn.yellowCards >= 2) {
          shooterBtn.expelled = true;
          st.teams[shooterTeam].reds++;
          st.matchEvents.push({
            type: "red",
            teamIdx: shooterTeam,
            teamName: st.teams[shooterTeam].name,
            playerName: shooterBtn.name,
            number: shooterBtn.number,
            minute: minNow,
            suspensionMatches: 1,
          });
          st.lastShotOutcome = { kind: "red", important: true, title: `🟨🟥 Doble Amarilla: ${shooterBtn.shortName}` };
          addLog(st, "🟨🟥", `¡DOBLE AMARILLA! ${shooterBtn.shortName} expulsado (desplazó ${foulCm} cm${exitNote} sin pelota).`);
          showToastBanner(st, "🟨🟥 SEGUNDA AMARILLA", `${shooterBtn.shortName} expulsado.`);
        } else {
          st.matchEvents.push({
            type: "yellow",
            teamIdx: shooterTeam,
            teamName: st.teams[shooterTeam].name,
            playerName: shooterBtn.name,
            number: shooterBtn.number,
            minute: minNow,
            suspensionMatches: 0,
          });
          st.lastShotOutcome = { kind: "foul", important: false, title: `🟨 Amarilla a ${shooterBtn.shortName}` };
          addLog(st, "🟨", `Falta y Amarilla a ${shooterBtn.shortName} (${st.teams[shooterTeam].name}) — desplazó ${foulCm} cm${exitNote} sin pelota (≥ 3.6 cm).`);
          showToastBanner(st, "🟨 FALTA Y AMARILLA", `${shooterBtn.shortName} desplazó ${foulCm} cm${exitNote} (≥ 3.6 cm).`);
        }
      } else {
        // Falta reglamentaria sin tarjeta: golpeó a un rival provocando que el rival tocara la pelota (sin que el ejecutante la toque)
        st.lastShotOutcome = { kind: "foul", important: false, title: `🚩 Falta de ${shooterBtn.shortName}` };
        addLog(st, "🚩", `Falta de ${shooterBtn.shortName} (${st.teams[shooterTeam].name}) — golpeó a un rival contra la pelota sin tocarla.`);
        showToastBanner(st, "🚩 FALTA", `${shooterBtn.shortName} empujó al rival contra la pelota (debe tocarla el ejecutante).`);
      }

      // Regla FIFA: 5 expulsados en un equipo => partido finalizado y perdido automáticamente
      if (st.teams[shooterTeam].reds >= 5) {
        st.tracker = null;
        finishMatchByExpulsions(st, shooterTeam);
        return;
      }

      // REGLA OFICIAL: La falta se cobra exactamente en el lugar donde se produjo el contacto entre los jugadores
      // (y si ese punto cae dentro del área propia del infractor -> ¡PENAL desde el punto central!).
      const offenderSide = st.teamSides[shooterTeam];
      const cPos = foulRes.contactPos || foulRes.victimStart || { x: tr.ballStartX, y: tr.ballStartY };
      const foulInBox = isInsidePenaltyArea(cPos.x, cPos.y, offenderSide, 0.5);

      st.tracker = null;
      if (foulInBox) {
        startPenalty(st, rivalTeam, shooterTeam, "Falta dentro del área");
      } else {
        const fkX = clamp(cPos.x, 1.2, C.PITCH_W - 1.2);
        const fkY = clamp(cPos.y, 1.2, C.PITCH_H - 1.2);
        startFreeKick(st, rivalTeam, fkX, fkY, "Falta");
      }
      return;
    }

    // 3. Verificar GOL (> 50% cruzó línea de arco bajo travesaño)
    if (tr.goalSide) {
      const goalDefTeam = st.teamSides[0] === (tr.goalSide === "left" ? -1 : 1) ? 0 : 1;
      const goalAttTeam = 1 - goalDefTeam;
      const isOwnGoal = shooterTeam === goalDefTeam;
      const isThrowIn = tr.wasThrowIn || shotType === "throwin";
      const validHalf = shotType === "penalty" || isInOpponentHalf(tr.ballStartX, goalAttTeam, st.teamSides);

      if (isThrowIn) {
        // REGLA OFICIAL: Si la pelota entra al arco en un saque lateral, NO se convalida el gol → Saque de arco
        const reason = "Saque lateral al arco (no vale gol)";
        addLog(st, "🚫", `${reason} — Saque de arco para ${st.teams[goalDefTeam].name}.`);
        showToastBanner(st, "🚫 SIN VALIDEZ DE GOL", `${reason} → Saque de arco para ${st.teams[goalDefTeam].name}.`, undefined, "invalid");
        st.tracker = null;
        startGoalKick(st, goalDefTeam);
        return;
      } else if (isOwnGoal) {
        // REGLA OFICIAL: Gol en contra suma al marcador del equipo contrario y se reanuda sacando del medio
        st.teams[goalAttTeam].score++;
        if (st.teamMaxDeficit) {
          st.teamMaxDeficit[0] = Math.max(st.teamMaxDeficit[0] || 0, st.teams[1].score - st.teams[0].score);
          st.teamMaxDeficit[1] = Math.max(st.teamMaxDeficit[1] || 0, st.teams[0].score - st.teams[1].score);
        }
        triggerGoalFxEvent(st, tr.goalSide, goalAttTeam);
        const ownName = shooterBtn ? `#${shooterBtn.number} ${shooterBtn.shortName}` : st.teams[goalDefTeam].name;
        st.matchEvents.push({
          type: "own_goal",
          teamIdx: goalAttTeam,
          teamName: st.teams[goalAttTeam].name,
          playerName: shooterBtn ? shooterBtn.name : "En contra",
          number: shooterBtn ? shooterBtn.number : "",
          minute: minNow,
          suspensionMatches: 0,
        });
        st.lastShotOutcome = { kind: "own_goal", important: true, title: `⚽ Gol en contra (${ownName}) • ${st.teams[0].score}-${st.teams[1].score}` };
        addLog(st, "⚽", `¡GOL EN CONTRA! ${ownName} (${st.teams[goalDefTeam].name}) anotó en propia puerta — gol para ${st.teams[goalAttTeam].name}. (${st.teams[0].score} - ${st.teams[1].score})`);
        showToastBanner(st, `⚽ ¡GOL EN CONTRA!`, `Gol para ${st.teams[goalAttTeam].name} (${ownName} e/c) • ${st.teams[0].name} ${st.teams[0].score} - ${st.teams[1].score} ${st.teams[1].name}`, undefined, "goal");
        st.tracker = null;

        if (st.overtimeFinalPlay) {
          finishMatch(st, st.extraTimeActive ? "Gol en contra en última jugada del alargue" : `Gol en contra en última jugada tras los ${st.matchDurationMin || 15} minutos`);
        } else {
          enterKickoffSetup(st, goalDefTeam, false);
        }
        return;
      } else if (!tr.shooterCleanlyTouchedBall) {
        // REGLA OFICIAL: Si el ejecutante no tocó la pelota (golpeó a un compañero o rival y ese otro
        // metió la pelota en el arco rival), NO se convalida el gol → Saque de arco para el defensor.
        // (En cambio, si entra en el arco propio del ejecutante, arriba ya se convalidó como gol en contra).
        const reason = "El ejecutante no tocó la pelota (no vale gol)";
        st.lastShotOutcome = { kind: "miss", important: false, title: `🚫 Gol anulado (${reason})` };
        addLog(st, "🚫", `${reason} — Saque de arco para ${st.teams[goalDefTeam].name}.`);
        showToastBanner(st, "🚫 SIN VALIDEZ DE GOL", `${reason} → Saque de arco para ${st.teams[goalDefTeam].name}.`, undefined, "invalid");
        st.tracker = null;
        startGoalKick(st, goalDefTeam);
        return;
      } else if (validHalf) {
        st.teams[goalAttTeam].score++;
        if (st.teamMaxDeficit) {
          st.teamMaxDeficit[0] = Math.max(st.teamMaxDeficit[0] || 0, st.teams[1].score - st.teams[0].score);
          st.teamMaxDeficit[1] = Math.max(st.teamMaxDeficit[1] || 0, st.teams[0].score - st.teams[1].score);
        }
        triggerGoalFxEvent(st, tr.goalSide, goalAttTeam);
        const scorerName = shooterBtn ? `#${shooterBtn.number} ${shooterBtn.shortName}` : st.teams[goalAttTeam].name;
        const suffix = shotType === "penalty" ? " (de Penal)" : "";
        st.matchEvents.push({
          type: "goal",
          teamIdx: goalAttTeam,
          teamName: st.teams[goalAttTeam].name,
          playerName: shooterBtn ? shooterBtn.name : st.teams[goalAttTeam].name,
          number: shooterBtn ? shooterBtn.number : "",
          minute: minNow,
          suspensionMatches: 0,
        });
        st.lastShotOutcome = {
          kind: "goal",
          important: true,
          isOvertimeFinalPlay: !!st.overtimeFinalPlay,
          title: `⚽ ¡GOL de ${scorerName}${suffix}! (${st.teams[0].score}-${st.teams[1].score})`,
        };
        addLog(st, "⚽", `¡GOOOOL${suffix} de ${st.teams[goalAttTeam].name}! Anotó ${scorerName}. (${st.teams[0].score} - ${st.teams[1].score})`);
        showToastBanner(st, `⚽ ¡GOOOL DE ${st.teams[goalAttTeam].name.toUpperCase()}!`, `${scorerName}${suffix} • ${st.teams[0].name} ${st.teams[0].score} - ${st.teams[1].score} ${st.teams[1].name}`, undefined, "goal");
        st.tracker = null;

        if (st.overtimeFinalPlay) {
          finishMatch(st, st.extraTimeActive ? "Gol en última jugada del alargue" : `Gol en última jugada tras los ${st.matchDurationMin || 15} minutos`);
        } else {
          enterKickoffSetup(st, goalDefTeam, false);
        }
        return;
      } else {
        const reason = "Tiro desde campo propio (no vale gol)";
        addLog(st, "🚫", `${reason} — Saque de arco para ${st.teams[goalDefTeam].name}.`);
        showToastBanner(st, "🚫 SIN VALIDEZ DE GOL", `${reason} → Saque de arco para ${st.teams[goalDefTeam].name}.`, undefined, "invalid");
        st.tracker = null;
        startGoalKick(st, goalDefTeam);
        return;
      }
    }

    // 4. Verificar PELOTA FUERA (> 50% cruzó línea lateral o de fondo)
    if (tr.outSide) {
      if (tr.outSide === "top" || tr.outSide === "bottom") {
        const lastT = tr.lastTouchTeam !== null ? tr.lastTouchTeam : shooterTeam;
        const throwTeam = 1 - lastT;
        const tx = clamp(tr.outPos.x, 3, C.PITCH_W - 3);
        const ty = tr.outSide === "top" ? 0.85 : C.PITCH_H - 0.85;
        st.tracker = null;
        startThrowIn(st, throwTeam, tx, ty, tr.outSide);
        return;
      } else {
        const endSide = tr.outSide === "left" ? -1 : 1;
        const defTeam = st.teamSides[0] === endSide ? 0 : 1;
        const attTeam = 1 - defTeam;
        const cornerY = tr.outPos.y < C.CENTER_Y ? 1.0 : C.PITCH_H - 1.0;
        const cornerX = endSide === -1 ? 1.0 : C.PITCH_W - 1.0;

        // REGLA OFICIAL de línea de fondo (aplica igual si salió junto al palo o por arriba del travesaño):
        // - Si el ÚLTIMO toque fue del equipo atacante → SAQUE DE ARCO para defTeam.
        // - Si el ÚLTIMO toque fue del equipo defensor:
        //   * Si el tiro era atacante: es córner (attacker_provoked) SOLO si partió desde campo rival; sino saque de arco.
        //   * Si el tiro era defensor y salió por su propio fondo (incluso por encima de su travesaño) sin toque rival: córner (defender_provoked).
        const lastTouch = tr.lastTouchTeam !== null ? tr.lastTouchTeam : shooterTeam;
        const barPrefix = tr.overCrossbar ? "Por encima del travesaño — " : "";

        if (lastTouch === attTeam) {
          const genuineGoalChance = isGenuineOvertimeGoalAttempt(st, tr, attTeam);
          if (tr.overCrossbar) {
            addLog(st, "⬆️", `La pelota pasó por encima del travesaño. Saque de arco para ${st.teams[defTeam].name}.`);
            showToastBanner(st, "⬆️ POR ARRIBA DEL TRAVESAÑO", `Saque de arco para ${st.teams[defTeam].name}.`);
          }
          st.tracker = null;
          startGoalKick(st, defTeam, { genuineGoalChance });
          return;
        }
        if (shooterTeam === attTeam) {
          const startedInOppHalf = isInOpponentHalf(tr.ballStartX, attTeam, st.teamSides);
          if (startedInOppHalf) {
            if (tr.overCrossbar) {
              addLog(st, "⬆️", `${barPrefix}Desvío defensor al fondo → Córner para ${st.teams[attTeam].name}.`);
              showToastBanner(st, "⬆️ POR ARRIBA DEL TRAVESAÑO", `Desvío defensor → Córner para ${st.teams[attTeam].name}.`);
            }
            st.tracker = null;
            startCorner(st, attTeam, defTeam, cornerX, cornerY, "attacker_provoked");
            return;
          } else {
            addLog(st, "🥅", `${barPrefix}Despeje desde campo propio rebotado al fondo rival → Saque de arco (no es córner).`);
            st.tracker = null;
            startGoalKick(st, defTeam);
            return;
          }
        } else {
          if (tr.overCrossbar) {
            addLog(st, "⬆️", `${barPrefix}${st.teams[defTeam].name} la sacó por encima de su propio travesaño → Córner para ${st.teams[attTeam].name}.`);
            showToastBanner(st, "🚩 CÓRNER (TRAVESAÑO PROPIO)", `${st.teams[defTeam].name} la envió sobre su propio arco → Córner para ${st.teams[attTeam].name}.`);
          }
          st.tracker = null;
          startCorner(st, attTeam, defTeam, cornerX, cornerY, "defender_provoked");
          return;
        }
      }
    }

    // 5. Verificar MANO (pelota detenida encima de un botón)
    if (st.ball.restingOnButtonId || st.ball.handballType) {
      const hostBtn = st.buttons.find((b) => b.id === st.ball.restingOnButtonId);
      if (tr.wasThrowIn) {
        if (hostBtn) {
          BG.Physics.separateButtonFromBallTangentially(hostBtn, st.ball, st.teamSides);
          addLog(st, "👐", `Saque de banda: pelota sobre ${hostBtn.shortName}, sin mano — botón ajustado pegado a la pelota.`);
        }
      } else if (hostBtn) {
        const freeKickTeam = 1 - hostBtn.team;
        const bx = clamp(st.ball.x, 2, C.PITCH_W - 2);
        const by = clamp(st.ball.y, 2, C.PITCH_H - 2);
        const hostSide = st.teamSides[hostBtn.team];
        const inOwnBox =
          isInsidePenaltyArea(bx, by, hostSide, 0.5) ||
          (hostBtn.isGK && isInsidePenaltyArea(hostBtn.x, hostBtn.y, hostSide, 0.5));
        st.ball.restingOnButtonId = null;
        st.ball.restingOffsetX = 0;
        st.ball.restingOffsetY = 0;
        st.ball.handballType = null;
        st.ball.z = 0;
        st.tracker = null;

        // REGLA OFICIAL: Si el GOLERO hace mano dentro de su propia área, NO es falta ni penal:
        // se considera que la agarró con la mano -> ambos equipos reacomodan como saque de arco,
        // saca obligatoriamente el golero desde dentro del área (pelota libre en el área) y
        // el rival no puede colocar ningún botón en la mitad de cancha del equipo que saca.
        if (hostBtn.isGK && inOwnBox) {
          st.lastShotOutcome = { kind: "gk_catch", team: hostBtn.team };
          addLog(st, "🧤", `¡ATAJADA DE ${hostBtn.shortName} (${st.teams[hostBtn.team].name})! La tomó con la mano dentro del área. Reacomodan equipos y saca el golero.`);
          showToastBanner(st, "🧤 ¡LA AGARRÓ EL GOLERO!", `${hostBtn.shortName} la tomó dentro del área • Reacomodan equipos y saca el golero.`);
          startGoalKick(st, hostBtn.team, { isGkSave: true, gkId: hostBtn.id });
          return;
        }

        addLog(st, "✋", `¡MANO de ${hostBtn.shortName} (${st.teams[hostBtn.team].name})!${inOwnBox ? " ¡PENAL!" : ""}`);
        showToastBanner(st, inOwnBox ? "✋ MANO EN EL ÁREA — ¡PENAL!" : "✋ MANO — TIRO LIBRE", `Pelota encima de ${hostBtn.shortName}.`);
        if (inOwnBox) {
          startPenalty(st, freeKickTeam, hostBtn.team, "Mano dentro del área");
        } else {
          startFreeKick(st, freeKickTeam, bx, by, "Mano");
        }
        return;
      }
    }

    // 6. Turno normal alternado (garantizar que ningún botón quede superpuesto sobre la pelota ni encimado con otro)
    for (const b of st.buttons) {
      if (!b.expelled) keepButtonNotOverlappingBall(b, st.ball);
    }
    BG.Physics.resolveStaticOverlaps(st.buttons, st.ball);
    st.tracker = null;
    st.currentTurn = rivalTeam;
    st.phase = "PLAYING";
    st.phaseTeam = rivalTeam;
    st.selectedButtonId = null;
    st.setupTimerSec = 0;
    resetShotTimer(st);
    updateTurnBanner(st);
  }

  // ==================== PENAL (DESDE EL PUNTO CENTRAL) ====================

  function startPenalty(st, attTeam, defTeam, reason) {
    const defSide = st.teamSides[defTeam];
    st.ball = BG.Physics.createBall(C.CENTER_X, C.CENTER_Y);
    st.currentTurn = attTeam;
    st.forcedShooterId = null;
    st.currentShotType = "penalty";
    st.currentShotIsThrowIn = false;
    // Excepción reglamentaria: en pelota parada a favor, el bloqueado de lateral queda habilitado
    st.throwInLockedBtnId[attTeam] = null;

    const shooter = pickNearestAvailableButton(st, attTeam, C.CENTER_X, C.CENTER_Y);
    const gk = st.buttons.find((b) => b.team === defTeam && b.isGK && !b.expelled) ||
      pickNearestAvailableButton(st, defTeam, defSide === -1 ? 2 : C.PITCH_W - 2, C.CENTER_Y);

    // Apartar a TODA la defensa y demás atacantes fuera del pasillo de tiro (manteniendo ambos goleros en sus arcos)
    clearPenaltyCorridor(st, attTeam, defTeam, shooter ? shooter.id : null, gk ? gk.id : null, false);

    if (shooter) {
      placeShooterBehindBallTowardGoal(shooter, C.CENTER_X, C.CENTER_Y, defSide);
    }
    if (gk) {
      gk.x = defSide === -1 ? 0.3 : C.PITCH_W - 0.3;
      gk.y = C.CENTER_Y;
    }

    st.setupContext = {
      type: "penalty",
      reason,
      attTeam,
      defTeam,
      defSide,
      shooterId: shooter ? shooter.id : null,
      gkId: gk ? gk.id : null,
    };
    st.phase = "PENALTY_SHOOTER_PLACE";
    st.phaseTeam = attTeam;
    st.selectedButtonId = shooter ? shooter.id : null;
    resetSetupTimer(st);

    addLog(st, "🎯", `¡PENAL para ${st.teams[attTeam].name} (${reason})! Se patea desde el punto central.`);
    showToastBanner(st, "🎯 ¡PENAL!", `${st.teams[attTeam].name} patea desde el punto central.`);
    st.bannerText = `¡PENAL! — Acomoda pateador (${st.teams[attTeam].name})`;
    st.bannerSubtext = "Paso 1/3: Elegí y arrastrá tu pateador alrededor del punto central. Luego ambos equipos acomodarán sus jugadores por si hay rebote.";
  }

  /**
   * Mantiene a cualquier botón (excepto golero y pateador del penal) fuera del pasillo
   * amarillo de tiro del penal y despejado del punto central para no interferir el remate.
   */
  function enforceOutsidePenaltyCorridor(btn, defSide, ball) {
    if (!btn) return;
    const padY = btn.r + 0.6;
    const yTop = C.GOAL_Y1 - 6 - padY;
    const yBot = C.GOAL_Y2 + 6 + padY;
    const backX = defSide === -1 ? C.CENTER_X + btn.r + 1.2 : C.CENTER_X - btn.r - 1.2;
    const inCorridorX = defSide === -1 ? btn.x < backX : btn.x > backX;
    const inCorridorY = btn.y > yTop && btn.y < yBot;

    if (inCorridorX && inCorridorY) {
      const distTop = Math.abs(btn.y - yTop);
      const distBot = Math.abs(yBot - btn.y);
      const distBack = Math.abs(backX - btn.x);
      if (distTop <= distBot && distTop <= distBack && yTop >= btn.r + 0.5) {
        btn.y = yTop;
      } else if (distBot <= distBack && yBot <= C.PITCH_H - btn.r - 0.5) {
        btn.y = yBot;
      } else {
        btn.x = clamp(backX, btn.r + 0.5, C.PITCH_W - btn.r - 0.5);
      }
    }

    // Despejar el punto central para no estorbar la carrera del pateador
    const bx = ball ? ball.x : C.CENTER_X;
    const by = ball ? ball.y : C.CENTER_Y;
    const minBallD = btn.r + C.BALL_R + 5.5;
    const dx = btn.x - bx;
    const dy = btn.y - by;
    const d = hypot(dx, dy);
    if (d < minBallD) {
      const ang = d > 1e-4 ? Math.atan2(dy, dx) : (defSide === -1 ? 0 : Math.PI);
      btn.x = clamp(bx + Math.cos(ang) * minBallD, btn.r + 0.5, C.PITCH_W - btn.r - 0.5);
      btn.y = clamp(by + Math.sin(ang) * minBallD, btn.r + 0.5, C.PITCH_H - btn.r - 0.5);
    }
  }

  function enforceOutsidePenaltyArea(btn, defSide) {
    if (!btn) return;
    const pad = btn.r + 0.5;
    const yTop = C.PEN_Y1 - pad;
    const yBot = C.PEN_Y2 + pad;
    const edgeX = defSide === -1 ? C.PEN_W + pad : C.PITCH_W - C.PEN_W - pad;
    const inBoxX = defSide === -1 ? btn.x < edgeX : btn.x > edgeX;
    const inBoxY = btn.y > yTop && btn.y < yBot;
    if (inBoxX && inBoxY) {
      const dTop = Math.abs(btn.y - yTop);
      const dBot = Math.abs(yBot - btn.y);
      const dEdge = Math.abs(edgeX - btn.x);
      if (dTop <= dBot && dTop <= dEdge && yTop >= btn.r + 0.5) {
        btn.y = yTop;
      } else if (dBot <= dEdge && yBot <= C.PITCH_H - btn.r - 0.5) {
        btn.y = yBot;
      } else {
        btn.x = clamp(edgeX, btn.r + 0.5, C.PITCH_W - btn.r - 0.5);
      }
    }
  }

  function isInGoalMouthClear(y, r) {
    const clear = r + C.POST_R + 0.08;
    return y >= C.GOAL_Y1 + clear && y <= C.GOAL_Y2 - clear;
  }

  /**
   * Regla oficial de penales: el golero puede adelantarse siempre y cuando mantenga
   * al menos una ínfima parte de su cuerpo sobre la línea de gol (sin tocar los palos).
   */
  function clampPenaltyGkOnGoalLine(btn, defSide, targetX, targetY) {
    const maxAdvance = Math.max(0.1, btn.r - 0.15);
    const minX = defSide === -1 ? 0 : C.PITCH_W - maxAdvance;
    const maxX = defSide === -1 ? maxAdvance : C.PITCH_W;
    const postClearY = btn.r + C.POST_R + 0.08;
    btn.x = clamp(targetX, minX, maxX);
    btn.y = clamp(targetY, C.GOAL_Y1 + postClearY, C.GOAL_Y2 - postClearY);
  }

  function penaltyRoleAttackScore(btn) {
    const p = String((btn && btn.pos) || "").toUpperCase();
    if (p === "DL") return 60;
    if (p === "EXT") return 54;
    if (p === "ARM") return 46;
    if (p === "MC") return 34;
    if (p === "LT") return 20;
    if (p === "DFC") return 10;
    return 30;
  }

  function autoBuildPenaltyDefense(st, defTeam, defSide, gkId) {
    const gk = st.buttons.find((b) => b.id === gkId && !b.expelled);
    if (gk) {
      gk.x = defSide === -1 ? 0.25 : C.PITCH_W - 0.25;
      gk.y = C.CENTER_Y;
    }
    const inSign = defSide === -1 ? 1 : -1;
    const goalX = defSide === -1 ? 0 : C.PITCH_W;
    // Ordenar de más defensivo (DFC/LT) a más ofensivo (EXT/DL) para asignar puestos reales
    const field = st.buttons
      .filter((b) => b.team === defTeam && !b.expelled && b.id !== gkId)
      .sort((a, b) => penaltyRoleAttackScore(a) - penaltyRoleAttackScore(b));

    // 4 defensores protegiendo rebotes fuera del área propia + 3 volantes + 3 atacantes de contra (en mitad rival, libre de pasillo)
    const boxClear = C.PEN_W + 4.5;
    const slots = [
      { x: goalX + inSign * boxClear, y: 17.5 },          // DFC 1: fuera del área superior (primer rebote)
      { x: goalX + inSign * boxClear, y: 82.5 },          // DFC 2: fuera del área inferior (primer rebote)
      { x: goalX + inSign * (boxClear + 10), y: 20.5 },   // LT 1: cierre banda superior fuera del área
      { x: goalX + inSign * (boxClear + 10), y: 79.5 },   // LT 2: cierre banda inferior fuera del área
      { x: goalX + inSign * 50, y: 25.0 },                // MC 1: cobertura rebote medio superior
      { x: goalX + inSign * 50, y: 75.0 },                // MC 2: cobertura rebote medio inferior
      { x: C.CENTER_X + inSign * 18, y: 50.0 },           // MC/ARM pivote central para salida rápida (campo rival)
      { x: C.CENTER_X + inSign * 34, y: 22.0 },           // EXT 1: contraataque banda superior
      { x: C.CENTER_X + inSign * 34, y: 78.0 },           // EXT 2: contraataque banda inferior
      { x: C.CENTER_X + inSign * 45, y: 50.0 },           // DL (#9): punta de lanza en campo rival
    ];

    field.forEach((b, idx) => {
      const s = slots[idx] || {
        x: C.CENTER_X + inSign * (24 + (idx % 3) * 10),
        y: idx % 2 === 0 ? 18 : 82,
      };
      b.x = clamp(s.x, b.r + 1.0, C.PITCH_W - b.r - 1.0);
      b.y = clamp(s.y, b.r + 1.0, C.PITCH_H - b.r - 1.0);
      enforceOutsidePenaltyArea(b, defSide);
      enforceOutsidePenaltyCorridor(b, defSide, st.ball);
      enforceOutsidePenaltyArea(b, defSide);
    });
    BG.Physics.clampButtonsInsidePitch(st.buttons, st.teamSides);
  }

  function autoBuildPenaltyAttack(st, attTeam, defSide, shooterId) {
    const field = st.buttons.filter((b) => b.team === attTeam && !b.expelled && b.id !== shooterId);
    const gk = field.find((b) => b.isGK);
    // Ordenar de más defensivo (DFC/LT) a más ofensivo (EXT/DL) para repartir defensa propia y caza-rebotes
    const others = field
      .filter((b) => !b.isGK)
      .sort((a, b) => penaltyRoleAttackScore(a) - penaltyRoleAttackScore(b));
    const attSide = st.teamSides[attTeam];
    const ownGoalX = attSide === -1 ? 0 : C.PITCH_W;
    const ownSign = attSide === -1 ? 1 : -1;
    const rivalGoalX = defSide === -1 ? 0 : C.PITCH_W;
    const atkSign = defSide === -1 ? 1 : -1;

    if (gk) {
      gk.x = ownGoalX + ownSign * 0.5;
      gk.y = C.CENTER_Y;
    }

    // 4 defensores resguardando campo propio (incluido eje central!) + 5 atacantes al acecho del rebote
    const defCount = Math.min(4, Math.max(2, Math.floor(others.length * 0.45)));
    const defenders = others.slice(0, defCount);
    const attackers = others.slice(defCount);

    const defSlots = [
      { x: ownGoalX + ownSign * 25, y: 39.0 },        // DFC 1: eje central defensivo superior
      { x: ownGoalX + ownSign * 25, y: 61.0 },        // DFC 2: eje central defensivo inferior
      { x: ownGoalX + ownSign * 44, y: 21.0 },        // LT 1: cobertura banda superior
      { x: ownGoalX + ownSign * 44, y: 79.0 },        // LT 2: cobertura banda inferior
    ];
    defenders.forEach((b, idx) => {
      const s = defSlots[idx] || { x: ownGoalX + ownSign * 34, y: idx % 2 === 0 ? 30 : 70 };
      b.x = clamp(s.x, b.r + 1.0, C.PITCH_W - b.r - 1.0);
      b.y = clamp(s.y, b.r + 1.0, C.PITCH_H - b.r - 1.0);
      enforceOutsidePenaltyCorridor(b, defSide, st.ball);
    });

    // Colocar a los más ofensivos (DL/EXT/ARM) más cerca del área rival para rematar rebotes
    const attOrdered = attackers.slice().reverse();
    const attSlots = [
      { x: rivalGoalX + atkSign * 17, y: 25.5 },      // Punta 1: primer rebote superior
      { x: rivalGoalX + atkSign * 17, y: 74.5 },      // Punta 2: primer rebote inferior
      { x: rivalGoalX + atkSign * 35, y: 23.5 },      // Extremo/ARM 1: segundo rebote superior
      { x: rivalGoalX + atkSign * 35, y: 76.5 },      // Extremo/ARM 2: segundo rebote inferior
      { x: rivalGoalX + atkSign * 56, y: 26.5 },      // Volante llegada: apoyo desde segunda línea
      { x: rivalGoalX + atkSign * 56, y: 73.5 },      // Volante apoyo 2 (si hubiera 6)
    ];
    attOrdered.forEach((b, idx) => {
      const s = attSlots[idx] || { x: rivalGoalX + atkSign * (24 + idx * 8), y: idx % 2 === 0 ? 22 : 78 };
      b.x = clamp(s.x, b.r + 1.0, C.PITCH_W - b.r - 1.0);
      b.y = clamp(s.y, b.r + 1.0, C.PITCH_H - b.r - 1.0);
      enforceOutsidePenaltyCorridor(b, defSide, st.ball);
    });
    BG.Physics.clampButtonsInsidePitch(st.buttons, st.teamSides);
  }

  function clearPenaltyCorridor(st, attTeam, defTeam, shooterId, gkId, isShootout) {
    const attSide = st.teamSides[attTeam];
    const defSide = st.teamSides[defTeam];
    if (isShootout) {
      let dIdx = 0;
      let aIdx = 0;
      for (const b of st.buttons) {
        if (b.expelled || b.id === shooterId || b.id === gkId) continue;
        if (b.team === defTeam) {
          const top = dIdx % 2 === 0;
          const col = Math.floor(dIdx / 2);
          b.x = attSide === -1 ? 24 + col * 10 : C.PITCH_W - 24 - col * 10;
          b.y = top ? 8 : C.PITCH_H - 8;
          dIdx++;
        } else {
          const top = aIdx % 2 === 0;
          const col = Math.floor(aIdx / 2);
          b.x = attSide === -1 ? 14 + col * 10 : C.PITCH_W - 14 - col * 10;
          b.y = top ? 18 : C.PITCH_H - 18;
          aIdx++;
        }
      }
      BG.Physics.clampButtonsInsidePitch(st.buttons, st.teamSides);
      return;
    }

    // En penal durante el partido: acomodar inicialmente ambos equipos en posición táctica válida
    // fuera del pasillo amarillo (y con el golero atacante en su propio arco), listos para que luego
    // cada equipo ajuste fino en Paso 2/3 y Paso 3/3.
    autoBuildPenaltyDefense(st, defTeam, defSide, gkId);
    autoBuildPenaltyAttack(st, attTeam, defSide, shooterId);
  }

  function advancePenaltyPhase(st) {
    const ctx = st.setupContext;
    if (!ctx) return;

    if (st.phase === "SHOOTOUT_SHOOTER_PLACE") {
      if (!canBeShootoutShooter(st, btn)) return false;
      if (ctx.shooterId !== btn.id) {
        selectShootoutShooter(st, btn);
      }
      let nx = clamp(targetX, btn.r, C.PITCH_W - btn.r);
      let ny = clamp(targetY, btn.r, C.PITCH_H - btn.r);
      const dx = nx - C.CENTER_X;
      const dy = ny - C.CENTER_Y;
      const d = hypot(dx, dy);
      if (d > 14) {
        nx = C.CENTER_X + (dx / d) * 14;
        ny = C.CENTER_Y + (dy / d) * 14;
      }
      btn.x = nx;
      btn.y = ny;
      keepButtonNotOverlappingBall(btn, st.ball);
      return true;
    }

    if (st.phase === "SHOOTOUT_GK_PLACE") {
      if (btn.id !== ctx.gkId) return false;
      clampPenaltyGkOnGoalLine(btn, ctx.defSide, targetX, targetY);
      BG.Physics.collideCircleWithGoalStructure(btn, false);
      return true;
    }

    if (st.phase === "PENALTY_SHOOTER_PLACE") {
      if (!ctx.shooterId) {
        const s = pickNearestAvailableButton(st, ctx.attTeam, C.CENTER_X, C.CENTER_Y);
        if (s) ctx.shooterId = s.id;
      }
      st.phase = "PENALTY_GK_PLACE";
      st.phaseTeam = ctx.defTeam;
      st.selectedButtonId = ctx.gkId;
      for (const b of st.buttons) {
        if (b.team === ctx.defTeam && !b.expelled && b.id !== ctx.gkId) {
          enforceOutsidePenaltyArea(b, ctx.defSide);
          enforceOutsidePenaltyCorridor(b, ctx.defSide, st.ball);
          enforceOutsidePenaltyArea(b, ctx.defSide);
        }
      }
      resetSetupTimer(st);
      st.bannerText = `¡PENAL! — Acomoda Golero y Equipo (${st.teams[ctx.defTeam].name})`;
      st.bannerSubtext = "Paso 2/3: Arrastrá al golero en el arco y acomodá al resto de tu equipo fuera del área propia y del pasillo amarillo.";
    } else if (st.phase === "PENALTY_GK_PLACE") {
      const gk = st.buttons.find((b) => b.id === ctx.gkId && !b.expelled);
      if (gk) clampPenaltyGkOnGoalLine(gk, ctx.defSide, gk.x, gk.y);
      for (const b of st.buttons) {
        if (b.team === ctx.defTeam && !b.expelled && b.id !== ctx.gkId) {
          enforceOutsidePenaltyArea(b, ctx.defSide);
          enforceOutsidePenaltyCorridor(b, ctx.defSide, st.ball);
          enforceOutsidePenaltyArea(b, ctx.defSide);
        }
      }
      st.phase = "PENALTY_ATT_PLACE";
      st.phaseTeam = ctx.attTeam;
      st.selectedButtonId = null;
      resetSetupTimer(st);
      st.bannerText = `¡PENAL! — Acomoda Atacantes (${st.teams[ctx.attTeam].name})`;
      st.bannerSubtext = "Paso 3/3: Acomodá al resto de tu equipo fuera del pasillo amarillo por si el penal es errado y la jugada continúa.";
    } else if (st.phase === "PENALTY_ATT_PLACE") {
      // Separar cualquier botón encimado al cerrar el acomodamiento sin mover al pateador ni al golero defensor
      const sh = st.buttons.find((b) => b.id === ctx.shooterId && !b.expelled);
      const gk = st.buttons.find((b) => b.id === ctx.gkId && !b.expelled);
      const savedSh = sh ? { x: sh.x, y: sh.y } : null;
      const savedGk = gk ? { x: gk.x, y: gk.y } : null;
      BG.Physics.resolveStaticOverlaps(st.buttons, st.ball);
      for (const b of st.buttons) {
        if (b.expelled || b.id === ctx.shooterId || b.id === ctx.gkId) continue;
        if (b.team === ctx.defTeam) enforceOutsidePenaltyArea(b, ctx.defSide);
        enforceOutsidePenaltyCorridor(b, ctx.defSide, st.ball);
        if (b.team === ctx.defTeam) enforceOutsidePenaltyArea(b, ctx.defSide);
      }
      BG.Physics.clampButtonsInsidePitch(st.buttons, st.teamSides);
      if (sh && savedSh) { sh.x = savedSh.x; sh.y = savedSh.y; }
      if (gk && savedGk) { gk.x = savedGk.x; gk.y = savedGk.y; }
      st.phase = "PLAYING";
      st.phaseTeam = ctx.attTeam;
      st.currentTurn = ctx.attTeam;
      st.currentShotType = "penalty";
      st.forcedShooterId = ctx.shooterId;
      st.selectedButtonId = ctx.shooterId;
      st.setupContext = null;
      st.setupTimerSec = 0;
      resetShotTimer(st);
      if (
        st.mode === "2p" ||
        st.mode === "online" ||
        (st.mode === "ai" && !st.challenge && ctx.defTeam !== st.aiTeam)
      ) {
        st.shotTimerSec = GOAL_KICK_SHOT_TIMER_SEC;
      }
      st.bannerText = `🎯 ¡EJECUTA EL PENAL — ${st.teams[ctx.attTeam].name}!`;
      st.bannerSubtext = "Disparo directo desde el punto central con gol habilitado.";
    }
  }

  // ==================== TIRO LIBRE (2 PROCEDIMIENTOS) ====================

  function startFreeKick(st, attTeam, x, y, reason) {
    const defTeam = 1 - attTeam;
    st.ball = BG.Physics.createBall(x, y);
    st.currentTurn = attTeam;
    st.forcedShooterId = null;
    st.currentShotType = "freekick";
    st.currentShotIsThrowIn = false;
    // Excepción reglamentaria: pelota parada a favor (falta/mano) levanta bloqueo de saque de banda
    st.throwInLockedBtnId[attTeam] = null;

    const canShootAtGoal = isInOpponentHalf(x, attTeam, st.teamSides);

    if (canShootAtGoal) {
      pushButtonsAwayFromBall(st.buttons, x, y, 0.8, null, st.teamSides);
      // REGLA OFICIAL: En toda falta, los jugadores rivales deben mantenerse a mínimo 4 dedos de la pelota
      pushTeamAwayFromBall(st.buttons, defTeam, x, y, 4 * C.DEDO_CM, st.teamSides);
      const shooter = pickNearestAvailableButton(st, attTeam, x, y);
      let shooterOrigPos = null;
      if (shooter) {
        shooterOrigPos = { id: shooter.id, x: shooter.x, y: shooter.y };
        placeShooterBehindBallTowardGoal(shooter, x, y, st.teamSides[defTeam]);
      }
      st.setupContext = {
        type: "freekick_rival",
        reason,
        attTeam,
        defTeam,
        shooterId: shooter ? shooter.id : null,
        shooterOrigPos,
      };
      st.phase = "FK_RIVAL_SHOOTER";
      st.phaseTeam = attTeam;
      st.selectedButtonId = shooter ? shooter.id : null;
      resetSetupTimer(st);
      st.bannerText = `Tiro Libre en campo rival (${reason}) — ${st.teams[attTeam].name}`;
      st.bannerSubtext = "Paso 1/3: Elegí y arrastrá tu pateador (podés sacarlo fuera de la línea si es cerca de la banda). Luego acomoda la defensa.";
    } else {
      pushButtonsAwayFromBall(st.buttons, x, y, 4 * C.DEDO_CM, null, st.teamSides);
      const shooter = pickNearestAvailableButton(st, attTeam, x, y);
      let shooterOrigPos = null;
      if (shooter) {
        shooterOrigPos = { id: shooter.id, x: shooter.x, y: shooter.y };
        placeShooterBehindBallTowardGoal(shooter, x, y, st.teamSides[defTeam]);
      }
      st.setupContext = {
        type: "freekick_own",
        reason,
        attTeam,
        defTeam,
        shooterId: shooter ? shooter.id : null,
        shooterOrigPos,
        defenderMovedBtnId: null,
      };
      st.phase = "FK_OWN_SELECT";
      st.phaseTeam = attTeam;
      st.selectedButtonId = shooter ? shooter.id : null;
      resetSetupTimer(st);
      st.bannerText = `Tiro Libre en campo propio (${reason}) — ${st.teams[attTeam].name}`;
      st.bannerSubtext = "Paso 1/2: Jugadores a distancia reglamentaria (7.2 cm). Elegí y arrastrá tu pateador (podés acomodarlo fuera de la línea si es cerca de la banda).";
    }
  }

  function selectFreeKickShooter(st, btn) {
    if ((st.phase !== "FK_RIVAL_SHOOTER" && st.phase !== "FK_OWN_SELECT") || !st.setupContext) return;
    const ctx = st.setupContext;
    if (btn.team !== ctx.attTeam || btn.expelled) return;
    if (ctx.shooterId !== btn.id) {
      if (ctx.shooterOrigPos && ctx.shooterOrigPos.id) {
        const prevBtn = st.buttons.find((b) => b.id === ctx.shooterOrigPos.id);
        if (prevBtn) {
          prevBtn.x = ctx.shooterOrigPos.x;
          prevBtn.y = ctx.shooterOrigPos.y;
        }
      }
      ctx.shooterOrigPos = { id: btn.id, x: btn.x, y: btn.y };
      ctx.shooterId = btn.id;
      placeShooterBehindBallTowardGoal(btn, st.ball.x, st.ball.y, st.teamSides[ctx.defTeam]);
    }
    st.selectedButtonId = btn.id;
  }

  function clampNonShooterButtonsInsidePitch(st, excludeId) {
    const excluded = excludeId ? st.buttons.find((b) => b.id === excludeId) : null;
    const saved = excluded ? { x: excluded.x, y: excluded.y } : null;
    BG.Physics.clampButtonsInsidePitch(st.buttons, st.teamSides);
    if (excluded && saved) {
      excluded.x = saved.x;
      excluded.y = saved.y;
    }
  }

  function advanceFreeKickPhase(st) {
    const ctx = st.setupContext;
    if (!ctx) return;

    if (st.phase === "FK_RIVAL_SHOOTER") {
      if (!ctx.shooterId) {
        const s = pickNearestAvailableButton(st, ctx.attTeam, st.ball.x, st.ball.y);
        if (s) ctx.shooterId = s.id;
      }
      st.phase = "FK_RIVAL_DEF_PLACE";
      st.phaseTeam = ctx.defTeam;
      st.selectedButtonId = null;
      resetSetupTimer(st);
      st.bannerText = `Tiro Libre — Acomoda ${st.teams[ctx.defTeam].name}`;
      st.bannerSubtext = "Paso 2/3: Arrastrá tus botones (barrera, golero y marcas a distancia reglamentaria ≥ 7.2 cm) y pulsá Confirmar.";
    } else if (st.phase === "FK_RIVAL_DEF_PLACE") {
      pushTeamAwayFromBall(st.buttons, ctx.defTeam, st.ball.x, st.ball.y, 4 * C.DEDO_CM, st.teamSides, ctx.shooterId);
      clampNonShooterButtonsInsidePitch(st, ctx.shooterId);
      st.phase = "FK_RIVAL_ATT_PLACE";
      st.phaseTeam = ctx.attTeam;
      st.selectedButtonId = null;
      resetSetupTimer(st);
      st.bannerText = `Tiro Libre — Acomoda ${st.teams[ctx.attTeam].name}`;
      st.bannerSubtext = "Paso 3/3: Acomodá el resto de tus jugadores y pulsá Confirmar para patear.";
    } else if (st.phase === "FK_RIVAL_ATT_PLACE") {
      pushTeamAwayFromBall(st.buttons, ctx.defTeam, st.ball.x, st.ball.y, 4 * C.DEDO_CM, st.teamSides, ctx.shooterId);
      clampNonShooterButtonsInsidePitch(st, ctx.shooterId);
      const fkShooter = st.buttons.find((b) => b.id === ctx.shooterId);
      if (fkShooter) keepButtonNotOverlappingBallFree(fkShooter, st.ball);
      for (const b of st.buttons) {
        if (!b.expelled && b.id !== ctx.shooterId) keepButtonNotOverlappingBall(b, st.ball);
      }
      st.phase = "PLAYING";
      st.phaseTeam = ctx.attTeam;
      st.currentTurn = ctx.attTeam;
      st.forcedShooterId = ctx.shooterId;
      st.selectedButtonId = ctx.shooterId;
      st.setupContext = null;
      st.setupTimerSec = 0;
      resetShotTimer(st);
      if (
        st.mode === "2p" ||
        st.mode === "online" ||
        (st.mode === "ai" && !st.challenge && ctx.defTeam !== st.aiTeam)
      ) {
        st.shotTimerSec = GOAL_KICK_SHOT_TIMER_SEC;
      }
      st.bannerText = `Tiro Libre — ¡Dispara ${st.teams[ctx.attTeam].name}!`;
      st.bannerSubtext = "🎯 Campo rival: ¡Gol habilitado! Ajustá dirección y potencia (la elevación surge de la inclinación del botón).";
    } else if (st.phase === "FK_OWN_SELECT") {
      st.phase = "FK_OWN_DEF_ONE";
      st.phaseTeam = ctx.defTeam;
      st.selectedButtonId = null;
      resetSetupTimer(st);
      st.bannerText = `Tiro Libre — Defensa (${st.teams[ctx.defTeam].name})`;
      st.bannerSubtext = "Paso 2/2: Podés mover 1 botón a elección a cualquier punto de la cancha (a ≥ 7.2 cm) y Confirmar.";
    } else if (st.phase === "FK_OWN_DEF_ONE") {
      pushButtonsAwayFromBall(st.buttons, st.ball.x, st.ball.y, 4 * C.DEDO_CM, ctx.shooterId, st.teamSides);
      const fkOwnShooter = st.buttons.find((b) => b.id === ctx.shooterId);
      if (fkOwnShooter) keepButtonNotOverlappingBallFree(fkOwnShooter, st.ball);
      st.phase = "PLAYING";
      st.phaseTeam = ctx.attTeam;
      st.currentTurn = ctx.attTeam;
      st.forcedShooterId = ctx.shooterId;
      st.selectedButtonId = ctx.shooterId;
      st.setupContext = null;
      st.setupTimerSec = 0;
      resetShotTimer(st);
      if (
        st.mode === "2p" ||
        st.mode === "online" ||
        (st.mode === "ai" && !st.challenge && ctx.defTeam !== st.aiTeam)
      ) {
        st.shotTimerSec = GOAL_KICK_SHOT_TIMER_SEC;
      }
      st.bannerText = `Tiro Libre — Ejecuta ${st.teams[ctx.attTeam].name}`;
      st.bannerSubtext = "📍 Campo propio (no vale gol directo). Ejecutá el pase o despeje.";
    }
  }

  // ==================== CÓRNER (2 MODALIDADES + TIRADOR ARRASTRABLE) ====================

  function startCorner(st, attTeam, defTeam, cx, cy, cornerType) {
    st.ball = BG.Physics.createBall(cx, cy);
    st.currentTurn = attTeam;
    st.forcedShooterId = null;
    st.currentShotType = "corner";
    st.currentShotIsThrowIn = false;
    // Excepción reglamentaria: en córner a favor, el mismo jugador puede ejecutar
    st.throwInLockedBtnId[attTeam] = null;

    const allowAttackersInBox = cornerType === "defender_provoked";
    const defSide = st.teamSides[defTeam];

    if (!allowAttackersInBox) {
      evictTeamFromPenaltyArea(st.buttons, attTeam, defSide);
    }
    // REGLA OFICIAL: En saque de esquina, el equipo defensor debe mantener al menos 4 dedos de distancia de la pelota
    pushTeamAwayFromBall(st.buttons, defTeam, cx, cy, 4 * C.DEDO_CM, st.teamSides);

    st.setupContext = {
      type: "corner",
      cornerType,
      allowAttackersInBox,
      attTeam,
      defTeam,
      defSide,
      cx,
      cy,
      takerId: null,
    };
    st.phase = "CORNER_DEF_PLACE";
    st.phaseTeam = defTeam;
    st.selectedButtonId = null;
    resetSetupTimer(st);

    const label = allowAttackersInBox
      ? "Córner provocado por defensa (atacantes PUEDEN entrar al área)"
      : "Córner provocado por ataque (atacantes NO pueden entrar al área)";
    addLog(st, "🚩", `${label} — ejecuta ${st.teams[attTeam].name}.`);
    showToastBanner(st, "🚩 CÓRNER", label);
    st.bannerText = `Córner — Acomoda ${st.teams[defTeam].name}`;
    st.bannerSubtext = `Paso 1/3: ${label}. Acomodá tu defensa (a distancia reglamentaria ≥ 7.2 cm) y pulsá Confirmar.`;
  }

  function advanceCornerPhase(st) {
    const ctx = st.setupContext;
    if (!ctx) return;

    if (st.phase === "CORNER_DEF_PLACE") {
      pushTeamAwayFromBall(st.buttons, ctx.defTeam, st.ball.x, st.ball.y, 4 * C.DEDO_CM, st.teamSides);
      BG.Physics.clampButtonsInsidePitch(st.buttons, st.teamSides);
      st.phase = "CORNER_ATT_PLACE";
      st.phaseTeam = ctx.attTeam;
      st.selectedButtonId = null;
      resetSetupTimer(st);
      st.bannerText = `Córner — Acomoda ${st.teams[ctx.attTeam].name}`;
      st.bannerSubtext = ctx.allowAttackersInBox
        ? "Paso 2/3: Acomodá tus atacantes libremente (¡podés meterlos dentro del área rival!) y Confirmá."
        : "Paso 2/3: Acomodá tus atacantes (TODOS deben quedar FUERA del área rival) y Confirmá.";
    } else if (st.phase === "CORNER_ATT_PLACE") {
      if (!ctx.allowAttackersInBox) {
        evictTeamFromPenaltyArea(st.buttons, ctx.attTeam, ctx.defSide);
      }
      BG.Physics.clampButtonsInsidePitch(st.buttons, st.teamSides);
      const taker = pickNearestAvailableButton(st, ctx.attTeam, ctx.cx, ctx.cy);
      if (taker) {
        ctx.takerOrigPos = { id: taker.id, x: taker.x, y: taker.y };
        placeCornerTaker(taker, ctx.cx, ctx.cy, ctx.defSide);
        ctx.takerId = taker.id;
      }
      st.phase = "CORNER_PICK_TAKER";
      st.phaseTeam = ctx.attTeam;
      st.selectedButtonId = taker ? taker.id : null;
      resetSetupTimer(st);
      st.bannerText = `Córner — Acomodar lanzador (${st.teams[ctx.attTeam].name})`;
      st.bannerSubtext = "Paso 3/3: Clic en un botón tuyo para elegirlo (el anterior vuelve a su lugar) y ARRASTRALO alrededor de la pelota.";
    } else if (st.phase === "CORNER_PICK_TAKER") {
      // Preservar EXACTAMENTE donde el usuario acomodó al lanzador!
      const taker = st.buttons.find((b) => b.id === ctx.takerId) || pickNearestAvailableButton(st, ctx.attTeam, ctx.cx, ctx.cy);
      if (taker) {
        st.forcedShooterId = taker.id;
        st.selectedButtonId = taker.id;
      }
      st.phase = "PLAYING";
      st.phaseTeam = ctx.attTeam;
      st.currentTurn = ctx.attTeam;
      st.setupContext = null;
      st.setupTimerSec = 0;
      resetShotTimer(st);
      if (
        st.mode === "2p" ||
        st.mode === "online" ||
        (st.mode === "ai" && !st.challenge && ctx.defTeam !== st.aiTeam)
      ) {
        st.shotTimerSec = GOAL_KICK_SHOT_TIMER_SEC;
      }
      st.bannerText = `Córner — ¡Ejecuta ${st.teams[ctx.attTeam].name}!`;
      st.bannerSubtext = "Apuntá dirección y fuerza para enviar el centro o buscar el gol olímpico.";
    }
  }

  function selectCornerTaker(st, btn) {
    if (st.phase !== "CORNER_PICK_TAKER" || !st.setupContext) return;
    if (btn.team !== st.setupContext.attTeam || btn.expelled) return;
    const ctx = st.setupContext;
    if (ctx.takerId !== btn.id) {
      // Restaurar el lanzador anterior a su posición original
      if (ctx.takerOrigPos && ctx.takerOrigPos.id) {
        const prevBtn = st.buttons.find((b) => b.id === ctx.takerOrigPos.id);
        if (prevBtn) {
          prevBtn.x = ctx.takerOrigPos.x;
          prevBtn.y = ctx.takerOrigPos.y;
        }
      }
      ctx.takerOrigPos = { id: btn.id, x: btn.x, y: btn.y };
      ctx.takerId = btn.id;
      placeCornerTaker(btn, ctx.cx, ctx.cy, ctx.defSide);
    }
    st.selectedButtonId = btn.id;
  }

  function placeCornerTaker(btn, cx, cy, defSide) {
    // Coloca por detrás de la esquina para apuntar cómodo hacia el área
    const outX = defSide === -1 ? cx - (btn.r + C.BALL_R + 0.9) : cx + (btn.r + C.BALL_R + 0.9);
    const outY = cy < C.CENTER_Y ? cy - (btn.r + C.BALL_R + 0.6) : cy + (btn.r + C.BALL_R + 0.6);
    btn.x = clamp(outX, -C.MARGIN_X + btn.r + 0.5, C.PITCH_W + C.MARGIN_X - btn.r - 0.5);
    btn.y = clamp(outY, -C.MARGIN_Y + btn.r + 0.5, C.PITCH_H + C.MARGIN_Y - btn.r - 0.5);
  }

  // ==================== SAQUE DE ARCO (REACOMODO LIBRE DE AMBOS EQUIPOS) ====================

  function isGenuineOvertimeGoalAttempt(st, tr, attTeam) {
    if (!tr) return false;
    if (tr.shooterTeam !== attTeam) return false;
    if (!tr.shooterCleanlyTouchedBall || tr.wasThrowIn) return false;
    // En campo propio el gol no vale, por lo que nunca puede ser ocasión real de gol
    if (!isInOpponentHalf(tr.ballStartX, attTeam, st.teamSides)) return false;
    if (tr.overCrossbar || tr.hitPost) return true;
    const exitY = tr.outPos && typeof tr.outPos.y === "number" ? tr.outPos.y : st.ball.y;
    const attSide = st.teamSides[attTeam];
    const oppGoalX = attSide === -1 ? C.PITCH_W : 0;
    const distToOppGoalX = Math.abs(oppGoalX - tr.ballStartX);
    // Desde zona de ataque (<= 62 cm del arco rival): cualquier remate que salga dentro del ancho del área grande (24..76, ±16 cm de los palos) es ocasión real de gol
    if (distToOppGoalX <= 62 && exitY >= C.PEN_Y1 && exitY <= C.PEN_Y2) return true;
    // Desde más lejos en campo rival: debe salir razonablemente cerca del arco (±12 cm de los palos: 28..72)
    return exitY >= C.GOAL_Y1 - 12 && exitY <= C.GOAL_Y2 + 12;
  }

  function startGoalKick(st, defTeam, opts) {
    const isGkSave = !!(opts && opts.isGkSave);
    if (st.overtimeFinalPlay && !isGkSave) {
      const attTeamCheck = 1 - defTeam;
      const defScore = st.teams[defTeam] ? (st.teams[defTeam].score || 0) : 0;
      const attScore = st.teams[attTeamCheck] ? (st.teams[attTeamCheck].score || 0) : 0;
      const genuineGoalChance = !!(opts && opts.genuineGoalChance);
      const loserGettingGoalKick = defScore < attScore;

      if (loserGettingGoalKick && !genuineGoalChance) {
        addLog(
          st,
          "🛡️",
          `Fair Play (Última Jugada): el saque de arco para ${st.teams[defTeam].name} NO termina el partido porque no hubo ocasión real de gol.`
        );
        showToastBanner(
          st,
          "🛡️ SIGUE LA ÚLTIMA JUGADA",
          `Sin ocasión real de gol → Saque de arco para ${st.teams[defTeam].name} y continúa el partido.`
        );
      } else {
        const endReason = loserGettingGoalKick && genuineGoalChance
          ? (st.extraTimeActive
              ? "Ocasión de gol fallada en última jugada del alargue"
              : "Ocasión de gol fallada en última jugada (saque de arco)")
          : (st.extraTimeActive
              ? "Saque de arco tras el alargue"
              : `Saque de arco tras los ${st.matchDurationMin || 15} minutos`);
        finishMatch(st, endReason);
        return;
      }
    }

    const attTeam = 1 - defTeam;
    const defSide = st.teamSides[defTeam];
    // Posición por defecto de la pelota en saque de arco: entre el punto penal (19 cm) y la línea superior/frontal del área grande (28 cm)
    const defaultGoalKickX = (19 + C.PEN_W) * 0.5; // 23.5 cm
    const bx = defSide === -1 ? defaultGoalKickX : C.PITCH_W - defaultGoalKickX;
    const by = C.CENTER_Y;

    st.ball = BG.Physics.createBall(bx, by);
    st.currentTurn = defTeam;
    st.forcedShooterId = null;
    st.currentShotType = "goalkick";
    st.currentShotIsThrowIn = false;
    // Al haber saque de arco / atajada con reacomodamiento, ambos equipos quedan habilitados sin bloqueo de lateral
    st.throwInLockedBtnId = [null, null];

    // Ningún jugador del equipo que saca puede estar dentro del área rival
    evictTeamFromPenaltyArea(st.buttons, defTeam, -defSide);
    if (isGkSave) {
      // Atajada del golero: el rival NO puede colocar ningún botón en la mitad de cancha del equipo que saca
      evictTeamFromHalf(st.buttons, attTeam, defSide);
    } else {
      // Saque de arco común: ningún rival puede estar dentro del área grande del que saca ni a < 4 dedos
      evictTeamFromPenaltyArea(st.buttons, attTeam, defSide);
      pushTeamAwayFromBall(st.buttons, attTeam, bx, by, 4 * C.DEDO_CM, st.teamSides);
    }

    const gk = (opts && opts.gkId ? st.buttons.find((b) => b.id === opts.gkId && !b.expelled) : null) ||
      st.buttons.find((b) => b.team === defTeam && b.isGK && !b.expelled);
    if (gk) {
      gk.x = defSide === -1 ? 0.5 : C.PITCH_W - 0.5;
      gk.y = by;
    }
    const taker = isGkSave && gk ? gk : (pickNearestAvailableButton(st, defTeam, bx, by) || gk);
    if (isGkSave && gk) {
      placeGkBehindBallInBox(gk, st.ball, defSide);
    } else if (taker && taker !== gk) {
      taker.x = defSide === -1
        ? Math.max(taker.r + 0.5, bx - taker.r - C.BALL_R - 1.4)
        : Math.min(C.PITCH_W - taker.r - 0.5, bx + taker.r + C.BALL_R + 1.4);
      taker.y = by;
    } else if (gk && taker === gk) {
      gk.x = defSide === -1 ? Math.max(gk.r + 0.5, bx - gk.r - C.BALL_R - 1.2) : Math.min(C.PITCH_W - gk.r - 0.5, bx + gk.r + C.BALL_R + 1.2);
      gk.y = by;
    }
    for (const b of st.buttons) {
      if (!b.expelled) keepButtonNotOverlappingBall(b, st.ball);
    }

    st.setupContext = {
      type: "goalkick",
      isGkSave,
      defTeam,
      attTeam,
      defSide,
      gkId: gk ? gk.id : null,
      takerId: taker ? taker.id : null,
    };
    st.phase = "GOAL_KICK_DEF_PLACE";
    st.phaseTeam = defTeam;
    st.selectedButtonId = taker ? taker.id : null;
    resetSetupTimer(st);
    if (isGkSave) {
      st.bannerText = `🧤 Saque de Golero — Acomoda ${st.teams[defTeam].name}`;
      st.bannerSubtext = "Paso 1/2: El golero la tomó con la mano. Arrastrá la pelota y al golero dentro del área y acomodá a tu equipo.";
    } else {
      addLog(st, "🥅", `Saque de arco para ${st.teams[defTeam].name}. Ambos equipos pueden reacomodarse.`);
      st.bannerText = `Saque de Arco — Acomoda ${st.teams[defTeam].name}`;
      st.bannerSubtext = "Paso 1/2: Arrastrá la pelota dentro de tu área y acomodá tus botones (sin entrar al área rival).";
    }
  }

  function advanceGoalKickPhase(st) {
    if (!st.setupContext) return;
    const ctx = st.setupContext;
    const isGkSave = !!ctx.isGkSave;

    if (st.phase === "GOAL_KICK_DEF_PLACE") {
      evictTeamFromPenaltyArea(st.buttons, ctx.defTeam, -ctx.defSide);
      if (isGkSave && ctx.gkId) {
        const gk = st.buttons.find((b) => b.id === ctx.gkId && !b.expelled);
        if (gk) {
          clampGkInsideOwnPenaltyArea(gk, ctx.defSide);
          keepButtonNotOverlappingBall(gk, st.ball);
        }
      }
      BG.Physics.clampButtonsInsidePitch(st.buttons, st.teamSides);
      if (isGkSave) {
        evictTeamFromHalf(st.buttons, ctx.attTeam, ctx.defSide);
      } else {
        evictTeamFromPenaltyArea(st.buttons, ctx.attTeam, ctx.defSide);
        pushTeamAwayFromBall(st.buttons, ctx.attTeam, st.ball.x, st.ball.y, 4 * C.DEDO_CM, st.teamSides);
      }
      st.phase = "GOAL_KICK_OPP_PLACE";
      st.phaseTeam = ctx.attTeam;
      st.selectedButtonId = null;
      resetSetupTimer(st);
      if (isGkSave) {
        st.bannerText = `🧤 Saque de Golero — Acomoda ${st.teams[ctx.attTeam].name}`;
        st.bannerSubtext = "Paso 2/2: Acomodá tu equipo en tu propia mitad de cancha (sin ingresar a la mitad rival para bloquear al golero).";
      } else {
        st.bannerText = `Saque de Arco — Acomoda ${st.teams[ctx.attTeam].name}`;
        st.bannerSubtext = "Paso 2/2: Acomodá libremente tus botones (fuera del área rival y a ≥ 7.2 cm; tu golero puede quedar 50% en su arco).";
      }
    } else if (st.phase === "GOAL_KICK_OPP_PLACE") {
      if (isGkSave) {
        evictTeamFromHalf(st.buttons, ctx.attTeam, ctx.defSide);
      } else {
        evictTeamFromPenaltyArea(st.buttons, ctx.attTeam, ctx.defSide);
        pushTeamAwayFromBall(st.buttons, ctx.attTeam, st.ball.x, st.ball.y, 4 * C.DEDO_CM, st.teamSides);
      }
      BG.Physics.clampButtonsInsidePitch(st.buttons, st.teamSides);
      st.phase = "PLAYING";
      st.phaseTeam = ctx.defTeam;
      st.currentTurn = ctx.defTeam;
      st.forcedShooterId = isGkSave && ctx.gkId ? ctx.gkId : null;
      st.selectedButtonId = isGkSave && ctx.gkId ? ctx.gkId : null;
      st.setupContext = null;
      st.setupTimerSec = 0;
      resetShotTimer(st);
      if (
        st.mode === "2p" ||
        st.mode === "online" ||
        (st.mode === "ai" && !st.challenge && ctx.defTeam !== st.aiTeam)
      ) {
        st.shotTimerSec = GOAL_KICK_SHOT_TIMER_SEC;
      }
      if (isGkSave) {
        const gk = st.buttons.find((b) => b.id === st.forcedShooterId && !b.expelled);
        st.bannerText = `🧤 Saque de Golero — Ejecuta ${gk ? gk.shortName : st.teams[ctx.defTeam].name}`;
        st.bannerSubtext = "El golero realiza el saque desde adentro del área.";
      } else {
        st.bannerText = `Saque de Arco — Ejecuta ${st.teams[ctx.defTeam].name}`;
        st.bannerSubtext = "Elegí cualquiera de tus botones para ejecutar el saque de arco.";
      }
    }
  }

  // ==================== SAQUE DE BANDA (TIRADOR ARRASTRABLE + RESTAURACIÓN AL CAMBIAR) ====================

  function startThrowIn(st, team, tx, ty, sideEdge) {
    st.ball = BG.Physics.createBall(tx, ty);
    st.currentTurn = team;
    st.currentShotType = "throwin";
    st.currentShotIsThrowIn = true;
    // Excepción reglamentaria: si vuelve a haber saque de banda a favor, el mismo jugador puede ejecutarlo
    st.throwInLockedBtnId[team] = null;

    const taker = pickNearestAvailableButton(st, team, tx, ty);
    let takerOrigPos = null;
    if (taker) {
      takerOrigPos = { id: taker.id, x: taker.x, y: taker.y };
      placeThrowInTaker(taker, tx, ty, sideEdge);
    }

    st.setupContext = {
      type: "throwin",
      team,
      tx,
      ty,
      sideEdge,
      takerId: taker ? taker.id : null,
      takerOrigPos,
    };
    st.phase = "THROW_IN_PICK";
    st.phaseTeam = team;
    st.selectedButtonId = taker ? taker.id : null;
    resetSetupTimer(st);
    addLog(st, "↔️", `Saque de banda para ${st.teams[team].name}.`);
    st.bannerText = `Saque de Banda — Acomoda lanzador (${st.teams[team].name})`;
    st.bannerSubtext = "Clic en otro botón para cambiar de sacador (el anterior vuelve a su lugar) y ARRASTRALO alrededor de la pelota.";
  }

  function selectThrowInTaker(st, btn) {
    if (st.phase !== "THROW_IN_PICK" || !st.setupContext) return;
    if (btn.team !== st.setupContext.team || btn.expelled) return;
    const ctx = st.setupContext;
    if (ctx.takerId !== btn.id) {
      // Restaurar el lanzador anterior a su posición original en la cancha
      if (ctx.takerOrigPos && ctx.takerOrigPos.id) {
        const prevBtn = st.buttons.find((b) => b.id === ctx.takerOrigPos.id);
        if (prevBtn) {
          prevBtn.x = ctx.takerOrigPos.x;
          prevBtn.y = ctx.takerOrigPos.y;
        }
      }
      ctx.takerOrigPos = { id: btn.id, x: btn.x, y: btn.y };
      ctx.takerId = btn.id;
      placeThrowInTaker(btn, ctx.tx, ctx.ty, ctx.sideEdge);
    }
    st.selectedButtonId = btn.id;
  }

  function confirmThrowInSetup(st) {
    if (st.phase !== "THROW_IN_PICK" || !st.setupContext) return;
    const ctx = st.setupContext;
    // Preservar la posición exacta donde el jugador acomodó al lanzador
    const taker = st.buttons.find((b) => b.id === ctx.takerId) || pickNearestAvailableButton(st, ctx.team, ctx.tx, ctx.ty);
    if (taker) {
      st.forcedShooterId = taker.id;
      st.selectedButtonId = taker.id;
    }
    st.phase = "PLAYING";
    st.phaseTeam = ctx.team;
    st.currentTurn = ctx.team;
    st.currentShotIsThrowIn = true;
    st.setupContext = null;
    st.setupTimerSec = 0;
    resetShotTimer(st);
    st.bannerText = `Saque de Banda — Ejecuta ${st.teams[ctx.team].name}`;
    st.bannerSubtext = "Sin mano si cae sobre un botón • Este lanzador no podrá tirar en el próximo turno.";
  }

  function placeThrowInTaker(btn, tx, ty, sideEdge) {
    // Colocar justo por detrás de la línea lateral sobre el margen verde para entrar cómodo
    const dist = btn.r + C.BALL_R + 0.9;
    btn.x = clamp(tx, btn.r + 0.5, C.PITCH_W - btn.r - 0.5);
    btn.y = sideEdge === "top"
      ? Math.max(-C.MARGIN_Y + btn.r + 0.4, ty - dist)
      : Math.min(C.PITCH_H + C.MARGIN_Y - btn.r - 0.4, ty + dist);
  }

  // ==================== ARRASTRE INTERACTIVO EN TODAS LAS FASES ====================

  function dragButtonInSetup(st, btn, targetX, targetY) {
    const moved = _dragButtonInSetupCore(st, btn, targetX, targetY);
    if (moved && btn && !btn.expelled) {
      // Garantizar que ningún botón (ni el golero) pueda quedar superpuesto con un palo o red del arco al acomodarlo
      BG.Physics.collideCircleWithGoalStructure(btn, false);
    }
    return moved;
  }

  function _dragButtonInSetupCore(st, btn, targetX, targetY) {
    if (!btn || btn.expelled) return false;
    const ctx = st.setupContext;

    if (st.phase === "KICKOFF_SETUP_0" || st.phase === "KICKOFF_SETUP_1") {
      if (btn.team !== st.phaseTeam) return false;
      const side = st.teamSides[btn.team];
      const inMouth = isInGoalMouthClear(targetY, btn.r);
      btn.x = clamp(targetX, btn.isGK && side === -1 && inMouth ? 0 : btn.r, btn.isGK && side === 1 && inMouth ? C.PITCH_W : C.PITCH_W - btn.r);
      btn.y = clamp(targetY, btn.r, C.PITCH_H - btn.r);
      if (!btn.isGK) enforceOwnHalfOutsideCenter(btn, side);
      return true;
    }

    if (!ctx) return false;

    // Acomodar libremente al sacador del Saque Inicial alrededor de la pelota central
    if (st.phase === "KICKOFF_PICK_TAKER") {
      if (btn.team !== ctx.kickoffTeam) return false;
      ctx.takerId = btn.id;
      const maxR = 14;
      let nx = clamp(targetX, btn.r, C.PITCH_W - btn.r);
      let ny = clamp(targetY, btn.r, C.PITCH_H - btn.r);
      const dx = nx - C.CENTER_X;
      const dy = ny - C.CENTER_Y;
      const d = hypot(dx, dy);
      if (d > maxR) {
        nx = C.CENTER_X + (dx / d) * maxR;
        ny = C.CENTER_Y + (dy / d) * maxR;
      }
      btn.x = nx;
      btn.y = ny;
      keepButtonNotOverlappingBall(btn, st.ball);
      return true;
    }

    if (st.phase === "SHOOTOUT_SHOOTER_PLACE") {
      if (!canBeShootoutShooter(st, btn)) return false;
      if (ctx.shooterId !== btn.id) {
        selectShootoutShooter(st, btn);
      }
      let nx = clamp(targetX, btn.r, C.PITCH_W - btn.r);
      let ny = clamp(targetY, btn.r, C.PITCH_H - btn.r);
      const dx = nx - C.CENTER_X;
      const dy = ny - C.CENTER_Y;
      const d = hypot(dx, dy);
      if (d > 14) {
        nx = C.CENTER_X + (dx / d) * 14;
        ny = C.CENTER_Y + (dy / d) * 14;
      }
      btn.x = nx;
      btn.y = ny;
      keepButtonNotOverlappingBall(btn, st.ball);
      return true;
    }

    if (st.phase === "SHOOTOUT_GK_PLACE") {
      if (btn.id !== ctx.gkId) return false;
      clampPenaltyGkOnGoalLine(btn, ctx.defSide, targetX, targetY);
      BG.Physics.collideCircleWithGoalStructure(btn, false);
      return true;
    }

    if (st.phase === "PENALTY_SHOOTER_PLACE") {
      if (btn.team !== ctx.attTeam) return false;
      ctx.shooterId = btn.id;
      // Arrastrar alrededor del punto central (radio máximo 14 cm alrededor del centro)
      let nx = clamp(targetX, btn.r, C.PITCH_W - btn.r);
      let ny = clamp(targetY, btn.r, C.PITCH_H - btn.r);
      const dx = nx - C.CENTER_X;
      const dy = ny - C.CENTER_Y;
      const d = hypot(dx, dy);
      if (d > 14) {
        nx = C.CENTER_X + (dx / d) * 14;
        ny = C.CENTER_Y + (dy / d) * 14;
      }
      btn.x = nx;
      btn.y = ny;
      keepButtonNotOverlappingBall(btn, st.ball);
      return true;
    }

    if (st.phase === "PENALTY_GK_PLACE") {
      if (btn.team !== ctx.defTeam) return false;
      const side = ctx.defSide;
      if (btn.id === ctx.gkId) {
        clampPenaltyGkOnGoalLine(btn, side, targetX, targetY);
        return true;
      }
      // Resto del equipo defensor: libre fuera del área propia y del pasillo de tiro del penal
      btn.x = clamp(targetX, btn.r, C.PITCH_W - btn.r);
      btn.y = clamp(targetY, btn.r, C.PITCH_H - btn.r);
      enforceOutsidePenaltyArea(btn, side);
      enforceOutsidePenaltyCorridor(btn, side, st.ball);
      enforceOutsidePenaltyArea(btn, side);
      return true;
    }

    if (st.phase === "PENALTY_ATT_PLACE") {
      if (btn.team !== ctx.attTeam || btn.id === ctx.shooterId) return false;
      const side = st.teamSides[btn.team];
      const inMouth = isInGoalMouthClear(targetY, btn.r);
      btn.x = clamp(targetX, btn.isGK && side === -1 && inMouth ? 0 : btn.r, btn.isGK && side === 1 && inMouth ? C.PITCH_W : C.PITCH_W - btn.r);
      btn.y = clamp(targetY, btn.r, C.PITCH_H - btn.r);
      enforceOutsidePenaltyCorridor(btn, ctx.defSide, st.ball);
      return true;
    }

    if (st.phase === "FK_RIVAL_SHOOTER" || st.phase === "FK_OWN_SELECT") {
      if (btn.team !== ctx.attTeam) return false;
      ctx.shooterId = btn.id;
      // Permitir colocar al pateador incluso por fuera de la línea lateral/fondo (como en saque de banda)
      // para dar margen real de maniobra cuando la falta es pegada a la banda
      const maxR = 14;
      let nx = clamp(targetX, -C.MARGIN_X + btn.r + 0.3, C.PITCH_W + C.MARGIN_X - btn.r - 0.3);
      let ny = clamp(targetY, -C.MARGIN_Y + btn.r + 0.3, C.PITCH_H + C.MARGIN_Y - btn.r - 0.3);
      const dx = nx - st.ball.x;
      const dy = ny - st.ball.y;
      const d = hypot(dx, dy);
      if (d > maxR) {
        nx = st.ball.x + (dx / d) * maxR;
        ny = st.ball.y + (dy / d) * maxR;
      }
      btn.x = nx;
      btn.y = ny;
      keepButtonNotOverlappingBallFree(btn, st.ball);
      return true;
    }

    if (st.phase === "FK_RIVAL_DEF_PLACE" || st.phase === "CORNER_DEF_PLACE") {
      if (btn.team !== ctx.defTeam) return false;
      const side = st.teamSides[btn.team];
      const inMouth = isInGoalMouthClear(targetY, btn.r);
      btn.x = clamp(targetX, btn.isGK && side === -1 && inMouth ? 0 : btn.r, btn.isGK && side === 1 && inMouth ? C.PITCH_W : C.PITCH_W - btn.r);
      btn.y = clamp(targetY, btn.r, C.PITCH_H - btn.r);
      // REGLA OFICIAL: Tanto en córner como en falta, ningún jugador rival puede ubicarse a menos de 4 dedos de la pelota
      pushTeamAwayFromBall([btn], ctx.defTeam, st.ball.x, st.ball.y, 4 * C.DEDO_CM, st.teamSides);
      return true;
    }

    if (st.phase === "FK_RIVAL_ATT_PLACE") {
      if (btn.team !== ctx.attTeam || btn.id === ctx.shooterId) return false;
      const side = st.teamSides[btn.team];
      const inMouth = isInGoalMouthClear(targetY, btn.r);
      btn.x = clamp(targetX, btn.isGK && side === -1 && inMouth ? 0 : btn.r, btn.isGK && side === 1 && inMouth ? C.PITCH_W : C.PITCH_W - btn.r);
      btn.y = clamp(targetY, btn.r, C.PITCH_H - btn.r);
      keepButtonNotOverlappingBall(btn, st.ball);
      return true;
    }

    if (st.phase === "FK_OWN_DEF_ONE") {
      if (btn.team !== ctx.defTeam) return false;
      if (ctx.defenderMovedBtnId && ctx.defenderMovedBtnId !== btn.id) return false;
      ctx.defenderMovedBtnId = btn.id;
      const side = st.teamSides[btn.team];
      const inMouth = isInGoalMouthClear(targetY, btn.r);
      btn.x = clamp(targetX, btn.isGK && side === -1 && inMouth ? 0 : btn.r, btn.isGK && side === 1 && inMouth ? C.PITCH_W : C.PITCH_W - btn.r);
      btn.y = clamp(targetY, btn.r, C.PITCH_H - btn.r);
      const minD = 4 * C.DEDO_CM + btn.r + C.BALL_R;
      const dx = btn.x - st.ball.x;
      const dy = btn.y - st.ball.y;
      const d = hypot(dx, dy);
      if (d < minD) {
        const ang = d > 1e-4 ? Math.atan2(dy, dx) : 0;
        btn.x = clamp(st.ball.x + Math.cos(ang) * minD, btn.r, C.PITCH_W - btn.r);
        btn.y = clamp(st.ball.y + Math.sin(ang) * minD, btn.r, C.PITCH_H - btn.r);
      }
      return true;
    }

    if (st.phase === "CORNER_ATT_PLACE") {
      if (btn.team !== ctx.attTeam) return false;
      const side = st.teamSides[btn.team];
      const inMouth = isInGoalMouthClear(targetY, btn.r);
      btn.x = clamp(targetX, btn.isGK && side === -1 && inMouth ? 0 : btn.r, btn.isGK && side === 1 && inMouth ? C.PITCH_W : C.PITCH_W - btn.r);
      btn.y = clamp(targetY, btn.r, C.PITCH_H - btn.r);
      if (!ctx.allowAttackersInBox) {
        evictTeamFromPenaltyArea([btn], ctx.attTeam, ctx.defSide);
      }
      keepButtonNotOverlappingBall(btn, st.ball);
      return true;
    }

    // ¡NUEVO! Arrastrar libremente al lanzador de Córner alrededor de la pelota (incluso en el margen externo para apuntar)
    if (st.phase === "CORNER_PICK_TAKER") {
      if (btn.team !== ctx.attTeam) return false;
      ctx.takerId = btn.id;
      const maxR = 13;
      let nx = clamp(targetX, -C.MARGIN_X + btn.r + 0.3, C.PITCH_W + C.MARGIN_X - btn.r - 0.3);
      let ny = clamp(targetY, -C.MARGIN_Y + btn.r + 0.3, C.PITCH_H + C.MARGIN_Y - btn.r - 0.3);
      const dx = nx - st.ball.x;
      const dy = ny - st.ball.y;
      const d = hypot(dx, dy);
      if (d > maxR) {
        nx = st.ball.x + (dx / d) * maxR;
        ny = st.ball.y + (dy / d) * maxR;
      }
      btn.x = nx;
      btn.y = ny;
      keepButtonNotOverlappingBallFree(btn, st.ball);
      return true;
    }

    // ¡NUEVO! Arrastrar libremente al lanzador de Saque de Banda alrededor de la pelota
    if (st.phase === "THROW_IN_PICK") {
      if (btn.team !== ctx.team) return false;
      ctx.takerId = btn.id;
      const maxR = 13;
      let nx = clamp(targetX, -C.MARGIN_X + btn.r + 0.3, C.PITCH_W + C.MARGIN_X - btn.r - 0.3);
      let ny = clamp(targetY, -C.MARGIN_Y + btn.r + 0.3, C.PITCH_H + C.MARGIN_Y - btn.r - 0.3);
      const dx = nx - st.ball.x;
      const dy = ny - st.ball.y;
      const d = hypot(dx, dy);
      if (d > maxR) {
        nx = st.ball.x + (dx / d) * maxR;
        ny = st.ball.y + (dy / d) * maxR;
      }
      btn.x = nx;
      btn.y = ny;
      keepButtonNotOverlappingBallFree(btn, st.ball);
      return true;
    }

    // Reacomodo libre de ambos equipos en Saque de Arco / Saque de Golero
    if (st.phase === "GOAL_KICK_DEF_PLACE") {
      if (btn.team !== ctx.defTeam) return false;
      const side = st.teamSides[btn.team];
      const inMouth = isInGoalMouthClear(targetY, btn.r);
      btn.x = clamp(targetX, btn.isGK && side === -1 && inMouth ? 0 : btn.r, btn.isGK && side === 1 && inMouth ? C.PITCH_W : C.PITCH_W - btn.r);
      btn.y = clamp(targetY, btn.r, C.PITCH_H - btn.r);
      if (ctx.isGkSave && btn.id === ctx.gkId) {
        // En saque tras atajada con la mano, el golero saca desde adentro de su propia área
        clampGkInsideOwnPenaltyArea(btn, ctx.defSide);
      } else {
        // Mis jugadores no pueden estar dentro del área rival al sacar de arco
        evictTeamFromPenaltyArea([btn], ctx.defTeam, -ctx.defSide);
      }
      keepButtonNotOverlappingBall(btn, st.ball);
      return true;
    }

    if (st.phase === "GOAL_KICK_OPP_PLACE") {
      if (btn.team !== ctx.attTeam) return false;
      const side = st.teamSides[btn.team];
      const inMouth = isInGoalMouthClear(targetY, btn.r);
      // Permitir al golero hasta el 50% dentro de su propio arco
      btn.x = clamp(targetX, btn.isGK && side === -1 && inMouth ? 0 : btn.r, btn.isGK && side === 1 && inMouth ? C.PITCH_W : C.PITCH_W - btn.r);
      btn.y = clamp(targetY, btn.r, C.PITCH_H - btn.r);
      if (ctx.isGkSave) {
        // En saque del golero tras atajada, el rival NO puede invadir la mitad de cancha del que saca
        evictTeamFromHalf([btn], ctx.attTeam, ctx.defSide);
      } else {
        evictTeamFromPenaltyArea([btn], ctx.attTeam, ctx.defSide);
        pushTeamAwayFromBall([btn], ctx.attTeam, st.ball.x, st.ball.y, 4 * C.DEDO_CM, st.teamSides);
      }
      return true;
    }

    return false;
  }

  function dragBallInGoalKick(st, targetX, targetY) {
    if (st.phase !== "GOAL_KICK_DEF_PLACE" || !st.setupContext) return false;
    const defSide = st.setupContext.defSide;
    const minX = defSide === -1 ? 2 : C.PITCH_W - C.PEN_W + 1;
    const maxX = defSide === -1 ? C.PEN_W - 1 : C.PITCH_W - 2;
    st.ball.x = clamp(targetX, minX, maxX);
    st.ball.y = clamp(targetY, C.PEN_Y1 + 1, C.PEN_Y2 - 1);
    if (st.setupContext.isGkSave) {
      evictTeamFromHalf(st.buttons, st.setupContext.attTeam, defSide);
      const gk = st.setupContext.gkId ? st.buttons.find((b) => b.id === st.setupContext.gkId && !b.expelled) : null;
      if (gk) {
        keepButtonNotOverlappingBall(gk, st.ball);
        clampGkInsideOwnPenaltyArea(gk, defSide);
      }
    } else {
      pushTeamAwayFromBall(st.buttons, st.setupContext.attTeam, st.ball.x, st.ball.y, 4 * C.DEDO_CM, st.teamSides);
    }
    return true;
  }

  function keepButtonNotOverlappingBall(btn, ball) {
    if (!btn || !ball) return;
    if (BG.Physics && BG.Physics.pushButtonClearOfBallInsidePitch) {
      BG.Physics.pushButtonClearOfBallInsidePitch(btn, ball, 0.45);
      return;
    }
    pushButtonAwaySafelyInsidePitch(btn, ball.x, ball.y, btn.r + ball.r + 0.45);
  }

  function keepButtonNotOverlappingBallFree(btn, ball) {
    const dx = btn.x - ball.x;
    const dy = btn.y - ball.y;
    const minD = btn.r + ball.r + 0.5;
    const d = hypot(dx, dy);
    if (d < minD) {
      const toCenterAng = Math.atan2(C.CENTER_Y - ball.y, C.CENTER_X - ball.x);
      const baseAng = d > 1e-4 ? Math.atan2(dy, dx) : toCenterAng;
      const minX = -C.MARGIN_X + btn.r + 0.3;
      const maxX = C.PITCH_W + C.MARGIN_X - btn.r - 0.3;
      const minY = -C.MARGIN_Y + btn.r + 0.3;
      const maxY = C.PITCH_H + C.MARGIN_Y - btn.r - 0.3;
      const angles = [baseAng, toCenterAng, toCenterAng + 0.6, toCenterAng - 0.6, toCenterAng + 1.2, toCenterAng - 1.2];
      for (const ang of angles) {
        const cx = clamp(ball.x + Math.cos(ang) * (minD + 0.1), minX, maxX);
        const cy = clamp(ball.y + Math.sin(ang) * (minD + 0.1), minY, maxY);
        if (hypot(cx - ball.x, cy - ball.y) >= minD) {
          btn.x = cx;
          btn.y = cy;
          return;
        }
      }
      btn.x = clamp(ball.x + Math.cos(toCenterAng) * (minD + 0.1), minX, maxX);
      btn.y = clamp(ball.y + Math.sin(toCenterAng) * (minD + 0.1), minY, maxY);
    }
  }

  // ==================== UTILIDADES ====================

  function pickNearestAvailableButton(st, teamIdx, x, y) {
    const list = st.buttons.filter((b) => b.team === teamIdx && !b.expelled && !b.isGK);
    if (list.length === 0) return st.buttons.find((b) => b.team === teamIdx && !b.expelled) || null;
    list.sort((a, b) => hypot(a.x - x, a.y - y) - hypot(b.x - x, b.y - y));
    return list[0];
  }

  function placeShooterBehindBallTowardGoal(btn, bx, by, defSide) {
    const goalX = defSide === -1 ? 0 : C.PITCH_W;
    const dx = goalX - bx;
    const dy = C.CENTER_Y - by;
    const d = hypot(dx, dy) || 1;
    const dist = btn.r + C.BALL_R + 2.4;
    // Permitir margen exterior si la falta es pegada a la banda/fondo, y garantizar separación real de la pelota
    btn.x = clamp(bx - (dx / d) * dist, -C.MARGIN_X + btn.r + 0.4, C.PITCH_W + C.MARGIN_X - btn.r - 0.4);
    btn.y = clamp(by - (dy / d) * dist, -C.MARGIN_Y + btn.r + 0.4, C.PITCH_H + C.MARGIN_Y - btn.r - 0.4);
    keepButtonNotOverlappingBallFree(btn, { x: bx, y: by, r: C.BALL_R });
  }

  function pushButtonAwaySafelyInsidePitch(b, bx, by, need) {
    const dx = b.x - bx;
    const dy = b.y - by;
    const d = hypot(dx, dy);
    if (d >= need) return;
    // Si alejar en su dirección original choca contra la banda/córner y el clamp lo devuelve sobre la pelota,
    // empujarlo hacia el interior del campo para garantizar >= need y permanecer adentro
    const toCenterAng = Math.atan2(C.CENTER_Y - by, C.CENTER_X - bx);
    const candAngles = [
      d > 1e-4 ? Math.atan2(dy, dx) : toCenterAng,
      toCenterAng,
      toCenterAng + 0.55,
      toCenterAng - 0.55,
      toCenterAng + 1.05,
      toCenterAng - 1.05,
    ];
    let bestX = b.x;
    let bestY = b.y;
    let bestDist = -1;
    for (const ang of candAngles) {
      const cx = clamp(bx + Math.cos(ang) * (need + 0.35), b.r + 0.4, C.PITCH_W - b.r - 0.4);
      const cy = clamp(by + Math.sin(ang) * (need + 0.35), b.r + 0.4, C.PITCH_H - b.r - 0.4);
      const cd = hypot(cx - bx, cy - by);
      if (cd > bestDist) {
        bestDist = cd;
        bestX = cx;
        bestY = cy;
      }
      if (cd >= need) break;
    }
    b.x = bestX;
    b.y = bestY;
  }

  function pushButtonsAwayFromBall(buttons, bx, by, minClearance, excludeId, teamSides) {
    const excluded = excludeId ? buttons.find((b) => b.id === excludeId) : null;
    const saved = excluded ? { x: excluded.x, y: excluded.y } : null;
    for (const b of buttons) {
      if (b.expelled || b.id === excludeId) continue;
      const need = minClearance + b.r + C.BALL_R;
      pushButtonAwaySafelyInsidePitch(b, bx, by, need);
    }
    BG.Physics.clampButtonsInsidePitch(buttons, teamSides);
    if (excluded && saved) {
      excluded.x = saved.x;
      excluded.y = saved.y;
    }
  }

  function pushTeamAwayFromBall(buttons, teamIdx, bx, by, minClearance, teamSides, excludeId) {
    // Preservar posiciones del otro equipo y del lanzador excluido para NUNCA meter al pateador de tiro libre/córner sobre la pelota
    const preserved = [];
    for (const b of buttons) {
      if (b.expelled) continue;
      if (b.team !== teamIdx || (excludeId && b.id === excludeId)) {
        preserved.push({ b, x: b.x, y: b.y });
      }
    }
    for (const b of buttons) {
      if (b.expelled || b.team !== teamIdx || (excludeId && b.id === excludeId)) continue;
      const need = minClearance + b.r + C.BALL_R;
      pushButtonAwaySafelyInsidePitch(b, bx, by, need);
    }
    BG.Physics.clampButtonsInsidePitch(buttons, teamSides);
    for (const p of preserved) {
      p.b.x = p.x;
      p.b.y = p.y;
    }
  }

  function evictTeamFromHalf(buttons, teamIdx, forbiddenSide) {
    for (const b of buttons) {
      if (b.expelled || b.team !== teamIdx) continue;
      if (forbiddenSide === -1) {
        if (b.x < C.CENTER_X + b.r + 0.5) b.x = C.CENTER_X + b.r + 0.5;
      } else {
        if (b.x > C.CENTER_X - b.r - 0.5) b.x = C.CENTER_X - b.r - 0.5;
      }
    }
  }

  function clampGkInsideOwnPenaltyArea(gk, defSide) {
    if (!gk) return;
    const inMouth = isInGoalMouthClear(gk.y, gk.r);
    const minX = defSide === -1 ? (inMouth ? 0 : gk.r + 0.3) : C.PITCH_W - C.PEN_W + gk.r + 0.3;
    const maxX = defSide === -1 ? C.PEN_W - gk.r - 0.3 : (inMouth ? C.PITCH_W : C.PITCH_W - gk.r - 0.3);
    gk.x = clamp(gk.x, minX, maxX);
    gk.y = clamp(gk.y, C.PEN_Y1 + gk.r + 0.3, C.PEN_Y2 - gk.r - 0.3);
  }

  function placeGkBehindBallInBox(gk, ball, defSide) {
    if (!gk || !ball) return;
    const dist = gk.r + C.BALL_R + 1.4;
    gk.x = defSide === -1 ? ball.x - dist : ball.x + dist;
    gk.y = ball.y;
    clampGkInsideOwnPenaltyArea(gk, defSide);
    keepButtonNotOverlappingBall(gk, ball);
  }

  function evictTeamFromPenaltyArea(buttons, teamIdx, defSide) {
    for (const b of buttons) {
      if (b.expelled || b.team !== teamIdx) continue;
      if (isInsidePenaltyArea(b.x, b.y, defSide, b.r + 0.5)) {
        const outX = defSide === -1 ? C.PEN_W + b.r + 1.0 : C.PITCH_W - C.PEN_W - b.r - 1.0;
        const distX = Math.abs(outX - b.x);
        const distTop = Math.abs((C.PEN_Y1 - b.r - 1.0) - b.y);
        const distBot = Math.abs((C.PEN_Y2 + b.r + 1.0) - b.y);
        if (distX <= distTop && distX <= distBot) {
          b.x = outX;
        } else if (distTop < distBot) {
          b.y = Math.max(b.r + 0.5, C.PEN_Y1 - b.r - 1.0);
        } else {
          b.y = Math.min(C.PITCH_H - b.r - 0.5, C.PEN_Y2 + b.r + 1.0);
        }
      }
    }
  }

  function autoArrangeForCurrentPhase(st) {
    const ctx = st.setupContext;
    if (!ctx) return;
    if (st.phase === "FK_RIVAL_DEF_PLACE") {
      autoBuildFreeKickDefense(st, ctx.defTeam);
    } else if (st.phase === "FK_RIVAL_ATT_PLACE") {
      autoBuildFreeKickAttack(st, ctx.attTeam, ctx.shooterId);
    } else if (st.phase === "PENALTY_GK_PLACE") {
      autoBuildPenaltyDefense(st, ctx.defTeam, ctx.defSide, ctx.gkId);
    } else if (st.phase === "PENALTY_ATT_PLACE") {
      autoBuildPenaltyAttack(st, ctx.attTeam, ctx.defSide, ctx.shooterId);
    } else if (st.phase === "CORNER_DEF_PLACE") {
      autoBuildCornerDefense(st, ctx.defTeam);
    } else if (st.phase === "CORNER_ATT_PLACE") {
      autoBuildCornerAttack(st, ctx.attTeam, ctx.allowAttackersInBox, ctx.defSide);
    } else if (st.phase === "GOAL_KICK_DEF_PLACE") {
      applyNamedFormationOrCustom(st, ctx.defTeam, "4.3.3 Saque arco ofensivo", "4.3.3 Saque arco ofensivo");
    } else if (st.phase === "GOAL_KICK_OPP_PLACE") {
      applyNamedFormationOrCustom(st, ctx.attTeam, "4.3.3 Saque arco defensivo", "4.3.3 Saque arco defensivo");
    }
  }

  function autoBuildFreeKickDefense(st, defTeam) {
    const side = st.teamSides[defTeam];
    const goalX = side === -1 ? 0 : C.PITCH_W;
    const gk = st.buttons.find((b) => b.team === defTeam && b.isGK && !b.expelled);
    const field = st.buttons.filter((b) => b.team === defTeam && !b.isGK && !b.expelled);
    if (gk) {
      gk.x = side === -1 ? 0.2 : C.PITCH_W - 0.2;
      gk.y = clamp(C.CENTER_Y + (st.ball.y - C.CENTER_Y) * 0.28, C.GOAL_Y1 + gk.r + 0.5, C.GOAL_Y2 - gk.r - 0.5);
    }
    const dx = goalX - st.ball.x;
    const dy = C.CENTER_Y - st.ball.y;
    const d = hypot(dx, dy) || 1;
    const ux = dx / d;
    const uy = dy / d;
    const px = -uy;
    const py = ux;
    const wallDist = Math.min(14, d * 0.45);
    const sortedTall = field.slice().sort((a, b) => b.phys.heightZ - a.phys.heightZ);
    const wallCount = Math.min(3, sortedTall.length);
    for (let i = 0; i < wallCount; i++) {
      const offset = (i - (wallCount - 1) / 2) * (sortedTall[i].r * 2.15);
      sortedTall[i].x = clamp(st.ball.x + ux * wallDist + px * offset, sortedTall[i].r + 1, C.PITCH_W - sortedTall[i].r - 1);
      sortedTall[i].y = clamp(st.ball.y + uy * wallDist + py * offset, sortedTall[i].r + 1, C.PITCH_H - sortedTall[i].r - 1);
    }
    for (let i = wallCount; i < sortedTall.length; i++) {
      const frac = (i - wallCount + 1) / (sortedTall.length - wallCount + 1);
      sortedTall[i].x = side === -1 ? 18 + (i % 2) * 14 : C.PITCH_W - 18 - (i % 2) * 14;
      sortedTall[i].y = clamp(15 + frac * 70, sortedTall[i].r + 1, C.PITCH_H - sortedTall[i].r - 1);
    }
    const fkShId = st.setupContext && st.setupContext.shooterId;
    pushTeamAwayFromBall(st.buttons, defTeam, st.ball.x, st.ball.y, 4 * C.DEDO_CM, st.teamSides, fkShId);
    clampNonShooterButtonsInsidePitch(st, fkShId);
  }

  function autoBuildFreeKickAttack(st, attTeam, shooterId) {
    const defSide = -st.teamSides[attTeam];
    const field = st.buttons.filter((b) => b.team === attTeam && !b.isGK && !b.expelled && b.id !== shooterId);
    field.forEach((b, idx) => {
      if (idx < 4) {
        b.x = defSide === -1 ? 22 + (idx % 2) * 9 : C.PITCH_W - 22 - (idx % 2) * 9;
        b.y = clamp(24 + idx * 17, b.r + 2, C.PITCH_H - b.r - 2);
      } else {
        b.x = C.CENTER_X + (defSide === -1 ? 15 : -15) * (1 + (idx % 2) * 0.7);
        b.y = clamp(18 + (idx - 4) * 16, b.r + 2, C.PITCH_H - b.r - 2);
      }
    });
    clampNonShooterButtonsInsidePitch(st, shooterId);
  }

  function autoBuildCornerDefense(st, defTeam) {
    const side = st.teamSides[defTeam];
    const inSign = side === -1 ? 1 : -1;
    const goalX = side === -1 ? 0 : C.PITCH_W;
    const fromTop = st.ball.y < C.CENTER_Y;
    const nearSign = fromTop ? -1 : 1;
    const nearPostY = fromTop ? C.GOAL_Y1 : C.GOAL_Y2;
    const farPostY = fromTop ? C.GOAL_Y2 : C.GOAL_Y1;

    const gk = st.buttons.find((b) => b.team === defTeam && b.isGK && !b.expelled);
    const field = st.buttons
      .filter((b) => b.team === defTeam && !b.isGK && !b.expelled)
      .sort((a, b) => (b.phys.heightZ * 2.2 + b.r) - (a.phys.heightZ * 2.2 + a.r));

    if (gk) {
      gk.x = side === -1 ? 0.3 : C.PITCH_W - 0.3;
      gk.y = clamp(C.CENTER_Y - nearSign * 2.0, C.GOAL_Y1 + gk.r + 0.4, C.GOAL_Y2 - gk.r - 0.4);
    }

    const spots = [
      { x: goalX + inSign * 3.8, y: nearPostY - nearSign * 2.6 }, // Primer palo
      { x: goalX + inSign * 4.2, y: farPostY + nearSign * 2.8 },  // Segundo palo
      { x: goalX + inSign * 8.6, y: C.CENTER_Y + nearSign * 1.4 }, // Centro área chica
      { x: goalX + inSign * 11.5, y: fromTop ? 22 : C.PITCH_H - 22 }, // Barrera diagonal 1
      { x: goalX + inSign * 15.5, y: fromTop ? 28 : C.PITCH_H - 28 }, // Barrera diagonal 2
      { x: goalX + inSign * 19.0, y: C.CENTER_Y + nearSign * 7.0 },  // Punto penal
      { x: goalX + inSign * 22.0, y: C.CENTER_Y - nearSign * 8.5 },  // Borde área 2do palo
      { x: goalX + inSign * 15.5, y: fromTop ? 15 : C.PITCH_H - 15 }, // Córner corto
      { x: C.CENTER_X - inSign * 24, y: C.CENTER_Y },                // Salida rebote
      { x: C.CENTER_X - inSign * 12, y: fromTop ? 68 : 32 },         // Contragolpe
    ];

    field.forEach((b, idx) => {
      const sp = spots[idx] || { x: C.CENTER_X - inSign * 10, y: clamp(22 + idx * 10, b.r + 2, C.PITCH_H - b.r - 2) };
      b.x = clamp(sp.x, b.r + 0.8, C.PITCH_W - b.r - 0.8);
      b.y = clamp(sp.y, b.r + 0.8, C.PITCH_H - b.r - 0.8);
    });
    const cornerExcludeId = st.setupContext && (st.setupContext.takerId || st.setupContext.shooterId);
    pushTeamAwayFromBall(st.buttons, defTeam, st.ball.x, st.ball.y, 4 * C.DEDO_CM, st.teamSides, cornerExcludeId);
    clampNonShooterButtonsInsidePitch(st, cornerExcludeId);
  }

  function autoBuildCornerAttack(st, attTeam, allowInBox, defSide) {
    const attSide = st.teamSides[attTeam];
    const ownGoalX = attSide === -1 ? 0 : C.PITCH_W;
    const oppGoalX = defSide === -1 ? 0 : C.PITCH_W;
    const fwdSign = attSide === -1 ? 1 : -1;
    const fromTop = st.ball.y < C.CENTER_Y;
    const nearSign = fromTop ? -1 : 1; // -1 arriba (y=0), +1 abajo (y=100)

    // 1. El golero SIEMPRE regresa seguro a proteger su propio arco (jamás queda colgado fuera del arco)
    const gk = st.buttons.find((b) => b.team === attTeam && b.isGK && !b.expelled);
    if (gk) {
      gk.x = clamp(ownGoalX + fwdSign * 1.4, gk.r + 0.2, C.PITCH_W - gk.r - 0.2);
      gk.y = C.CENTER_Y;
    }

    // 2. Estructura equilibrada: 2 zagueros en bloque propio + 2 volantes de cobertura + 1 ejecutante + 5 atacantes
    const field = st.buttons.filter((b) => b.team === attTeam && !b.isGK && !b.expelled);
    const ordered = field.slice().sort((a, b) => {
      const scoreDef = (btn) => {
        const p = String(btn.pos || "").toUpperCase();
        if (p.includes("DF")) return 0;
        if (p.includes("MC") || p.includes("MD") || p.includes("MI")) return 1;
        return 2;
      };
      return scoreDef(a) - scoreDef(b);
    });

    const boxEdgeX = oppGoalX - fwdSign * (C.PEN_W + 4.8);
    const attSpots = allowInBox
      ? [
          // 1. Opción de córner corto / diagonal abierta para pase limpio
          { x: oppGoalX - fwdSign * 17.5, y: fromTop ? 19 : C.PITCH_H - 19 },
          // 2. Primer palo
          { x: oppGoalX - fwdSign * 12.5, y: fromTop ? C.GOAL_Y1 + 2.5 : C.GOAL_Y2 - 2.5 },
          // 3. Punto penal (centro del área)
          { x: oppGoalX - fwdSign * 19.5, y: C.CENTER_Y },
          // 4. Segundo palo
          { x: oppGoalX - fwdSign * 13.5, y: fromTop ? C.GOAL_Y2 - 1.5 : C.GOAL_Y1 + 1.5 },
          // 5. Media luna / rebote frontal listo para remate directo
          { x: boxEdgeX, y: C.CENTER_Y - nearSign * 6.5 },
          // 6. Volante cercano al córner (candidato natural a ejecutar sin vaciar el área)
          { x: oppGoalX - fwdSign * 10.5, y: fromTop ? 9.5 : C.PITCH_H - 9.5 },
        ]
      : [
          // Todos fuera del área rival, bien escalonados y perfilados al arco
          { x: oppGoalX - fwdSign * (C.PEN_W + 4.2), y: fromTop ? 21 : C.PITCH_H - 21 },
          { x: oppGoalX - fwdSign * (C.PEN_W + 4.5), y: fromTop ? 36 : C.PITCH_H - 36 },
          { x: oppGoalX - fwdSign * (C.PEN_W + 4.8), y: C.CENTER_Y },
          { x: oppGoalX - fwdSign * (C.PEN_W + 4.5), y: fromTop ? 64 : C.PITCH_H - 64 },
          { x: oppGoalX - fwdSign * (C.PEN_W + 13.5), y: C.CENTER_Y - nearSign * 10 },
          // 6. Volante cercano al córner (fuera del área grande y candidato natural a ejecutar)
          { x: oppGoalX - fwdSign * 10.5, y: fromTop ? 9.5 : C.PITCH_H - 9.5 },
        ];

    const defSpots = [
      // 2 centrales profundos en campo propio cerrando cualquier contragolpe directo
      { x: ownGoalX + fwdSign * 34, y: 36 },
      { x: ownGoalX + fwdSign * 34, y: 64 },
      // 2 coberturas de equilibrio detrás de mitad de cancha
      { x: ownGoalX + fwdSign * 60, y: 26 },
      { x: ownGoalX + fwdSign * 60, y: 74 },
    ];

    const nDef = Math.min(4, Math.max(2, ordered.length - 5));
    const defBtns = ordered.slice(0, nDef);
    const attBtns = ordered.slice(nDef);

    defBtns.forEach((b, i) => {
      const sp = defSpots[i] || { x: ownGoalX + fwdSign * 48, y: C.CENTER_Y };
      b.x = clamp(sp.x, b.r + 1, C.PITCH_W - b.r - 1);
      b.y = clamp(sp.y, b.r + 1, C.PITCH_H - b.r - 1);
    });
    attBtns.forEach((b, i) => {
      const sp = attSpots[i] || { x: oppGoalX - fwdSign * (C.PEN_W + 10), y: fromTop ? 12 : C.PITCH_H - 12 };
      b.x = clamp(sp.x, b.r + 1, C.PITCH_W - b.r - 1);
      b.y = clamp(sp.y, b.r + 1, C.PITCH_H - b.r - 1);
    });

    if (!allowInBox) evictTeamFromPenaltyArea(st.buttons, attTeam, defSide);
    const cornerAttExcl = st.setupContext && (st.setupContext.takerId || st.setupContext.shooterId);
    clampNonShooterButtonsInsidePitch(st, cornerAttExcl);
  }

  /**
   * Avanza la fase actual (llamado al pulsar Confirmar O al vencerse el cronómetro de 15s en 1 vs 1).
   */
  function confirmCurrentSetupPhase(st) {
    if (st) st.goalBanner = null;
    if (st.phase === "KICKOFF_SETUP_0" || st.phase === "KICKOFF_SETUP_1" || st.phase === "KICKOFF_PICK_TAKER") {
      advanceKickoffSetup(st);
    } else if (st.phase === "PENALTY_SHOOTER_PLACE" || st.phase === "PENALTY_GK_PLACE" || st.phase === "PENALTY_ATT_PLACE") {
      advancePenaltyPhase(st);
    } else if (st.phase === "SHOOTOUT_SHOOTER_PLACE" || st.phase === "SHOOTOUT_GK_PLACE") {
      advanceShootoutPhase(st);
    } else if (
      ["FK_RIVAL_SHOOTER", "FK_RIVAL_DEF_PLACE", "FK_RIVAL_ATT_PLACE", "FK_OWN_SELECT", "FK_OWN_DEF_ONE"].includes(st.phase)
    ) {
      advanceFreeKickPhase(st);
    } else if (["CORNER_DEF_PLACE", "CORNER_ATT_PLACE", "CORNER_PICK_TAKER"].includes(st.phase)) {
      advanceCornerPhase(st);
    } else if (st.phase === "GOAL_KICK_DEF_PLACE" || st.phase === "GOAL_KICK_OPP_PLACE") {
      advanceGoalKickPhase(st);
    } else if (st.phase === "THROW_IN_PICK") {
      confirmThrowInSetup(st);
    }
  }

  /**
   * Avanza reloj del partido (15:00) y cronómetro de acomodamiento (15s en modo 1 vs 1).
   * Retorna true si venció el cronómetro de 15s y cambió la fase automáticamente.
   */
  function tickClock(st, dt) {
    let phaseAutoChanged = false;

    if (st.goalBanner) {
      st.goalBanner.timer -= dt;
      if (st.goalBanner.timer <= 0) st.goalBanner = null;
    }

    if (st.phase === "TOSS" || st.phase === "FULL_TIME" || st.isPaused) return false;
    // Si el rival está desconectado en modo online, pausar los relojes durante los 15s de espera de reconexión
    if (st.mode === "online" && st.onlineOpponentDisconnected) return false;

    if (st.clockRunning && !(st.shootout && st.shootout.active)) {
      const limitSec = st.matchDurationSec || MATCH_DURATION_SEC;
      const durLbl = formatDurationLabel(limitSec);
      st.clockSec += dt;
      if (st.clockSec >= limitSec && !st.overtimeFinalPlay) {
        st.overtimeFinalPlay = true;
        if (st.extraTimeActive) {
          addLog(st, "⏰", `Se cumplió el alargue (${durLbl}). La jugada continúa hasta que haya Gol o Saque de Arco.`);
          showToastBanner(st, `⏰ ALARGUE ${durLbl} CUMPLIDO`, "Última jugada: el alargue termina con Gol o Saque de Arco.");
        } else {
          addLog(st, "⏰", `Se cumplieron los ${durLbl} minutos. La jugada continúa hasta que haya Gol o Saque de Arco.`);
          showToastBanner(st, `⏰ ${durLbl} CUMPLIDOS`, "Última jugada: el partido termina con Gol o Saque de Arco.");
        }
        if (st.phase === "PLAYING") updateTurnBanner(st);
      }
    }

    // Cronómetro para acomodar equipos (20s en Saque de Arco y en toda instancia del usuario vs IA; 15s en otras pelotas paradas multijugador)
    const isHumanAiSetup =
      st.mode === "ai" && !st.challenge && st.phaseTeam !== st.aiTeam;
    const timerApplies =
      st.mode === "2p" ||
      (st.mode === "online" && st.onlineRoom && st.onlineRoom.seat === st.phaseTeam) ||
      isHumanAiSetup;
    if (timerApplies && isSetupPhase(st.phase) && st.setupTimerSec > 0) {
      st.setupTimerSec -= dt;
      if (st.setupTimerSec <= 0) {
        st.setupTimerSec = 0;
        if (st.phase === "GOAL_KICK_OPP_PLACE" && st.setupContext) {
          const oppName = st.teams[st.phaseTeam].name;
          const defName = st.teams[st.setupContext.defTeam].name;
          addLog(st, "⏱️", `Tiempo cumplido (20s): ${oppName} queda con sus jugadores en esa posición. ¡20s para el saque de arco de ${defName}!`);
        } else {
          const secLbl = (isGoalKickSetupPhase(st.phase) || st.mode === "ai") ? 20 : 15;
          addLog(st, "⏱️", `Tiempo de acomodamiento (${secLbl}s) cumplido para ${st.teams[st.phaseTeam].name}.`);
        }
        confirmCurrentSetupPhase(st);
        if (st.mode === "online" && BG.Online && BG.Online.sendConfirmPhase) {
          BG.Online.sendConfirmPhase(st);
        }
        phaseAutoChanged = true;
      }
    }

    // Cronómetro límite de tiro (10s en multijugador 2p/online, 20s turno del usuario en 1 vs IA fuera de desafíos)
    const shotLimit = getActiveShotLimitSec(st);
    if (shotLimit > 0 && st.phase === "PLAYING" && st.shotTimerSec > 0) {
      st.shotTimerSec = Math.max(0, st.shotTimerSec - dt);
      const isActiveShooterClient =
        st.mode === "2p" ||
        (st.mode === "ai" && !st.challenge && st.currentTurn !== st.aiTeam) ||
        (st.mode === "online" && st.onlineRoom && st.onlineRoom.seat === st.currentTurn);
      if (st.shotTimerSec <= 0 && isActiveShooterClient) {
        handleShotTimeout(st);
        if (st.mode === "online" && BG.Online && BG.Online.sendTurnTimeout) {
          BG.Online.sendTurnTimeout(st);
        }
        phaseAutoChanged = true;
      }
    }

    return phaseAutoChanged;
  }

  function handleShotTimeout(st) {
    if (!st || st.phase !== "PLAYING") return;
    const limitSec = Math.round(getActiveShotLimitSec(st) || SHOT_TIMER_SEC);
    const timedOutTeam = st.currentTurn;
    const nextTeam = 1 - timedOutTeam;
    const loserName = st.teams[timedOutTeam].name;
    const nextName = st.teams[nextTeam].name;
    const shotType = st.currentShotType || "open";
    const wasThrowIn = !!st.currentShotIsThrowIn;

    // En tanda de penales, agotar el tiempo límite cuenta como penal errado
    if (shotType === "shootout_penalty" && st.shootout && st.shootout.active) {
      const so = st.shootout;
      const shBtn = st.buttons.find((b) => b.id === st.forcedShooterId) || null;
      if (shBtn && !so.usedShooters[timedOutTeam].includes(shBtn.id)) {
        so.usedShooters[timedOutTeam].push(shBtn.id);
      }
      so.history[timedOutTeam].push("X");
      st.shotTimerSec = 0;
      st.forcedShooterId = null;
      st.selectedButtonId = null;
      addLog(st, "⏱️", `¡TIEMPO AGOTADO (${limitSec}s)! Penal perdido por ${loserName} — Penales: ${so.scores[0]} - ${so.scores[1]}.`);
      showToastBanner(st, "⏱️ TIEMPO DE TIRO AGOTADO", `${loserName} superó los ${limitSec}s (penal errado).`);
      const winner = checkShootoutWinner(so);
      if (winner !== null) {
        finishMatchByShootout(st, winner);
        return;
      }
      so.currentAttTeam = nextTeam;
      if (so.history[0].length === so.history[1].length) so.round++;
      prepareShootoutKick(st);
      return;
    }

    // Saque de banda: pierde el lateral y saca de banda el rival desde el mismo punto
    if (wasThrowIn || shotType === "throwin") {
      const side = st.ball.y <= C.CENTER_Y ? "top" : "bottom";
      const tx = clamp(st.ball.x, 3, C.PITCH_W - 3);
      const ty = side === "top" ? 0.85 : C.PITCH_H - 0.85;
      addLog(st, "⏱️", `Tiempo límite (${limitSec}s) cumplido: ${loserName} perdió el lateral — Saque de banda para ${nextName}.`);
      showToastBanner(st, `⏱️ TIEMPO DE TIRO AGOTADO (${limitSec}s)`, `${loserName} perdió el lateral → Saque de banda para ${nextName}.`);
      startThrowIn(st, nextTeam, tx, ty, side);
      return;
    }

    // Córner: pierde el córner y saca de arco el rival
    if (shotType === "corner") {
      addLog(st, "⏱️", `Tiempo límite (${limitSec}s) cumplido: ${loserName} perdió el córner — Saque de arco para ${nextName}.`);
      showToastBanner(st, `⏱️ TIEMPO DE TIRO AGOTADO (${limitSec}s)`, `${loserName} perdió el córner → Saque de arco para ${nextName}.`);
      startGoalKick(st, nextTeam);
      return;
    }

    // Penal en partido: pierde el penal y saca de arco el rival
    if (shotType === "penalty") {
      addLog(st, "⏱️", `Tiempo límite (${limitSec}s) cumplido: ${loserName} perdió el penal — Saque de arco para ${nextName}.`);
      showToastBanner(st, `⏱️ TIEMPO DE TIRO AGOTADO (${limitSec}s)`, `${loserName} perdió el penal → Saque de arco para ${nextName}.`);
      startGoalKick(st, nextTeam);
      return;
    }

    // Tiro libre, saque de arco o jugada abierta: pierde el turno / saque y juega el rival
    const lostLbl = shotType === "freekick"
      ? "perdió el tiro libre"
      : shotType === "goalkick"
        ? "perdió el saque de arco"
        : "perdió el turno";
    st.forcedShooterId = null;
    st.currentShotIsThrowIn = false;
    st.currentShotType = "open";
    st.selectedButtonId = null;
    st.currentTurn = nextTeam;
    st.phaseTeam = nextTeam;
    st.setupTimerSec = 0;
    resetShotTimer(st);
    addLog(st, "⏱️", `Tiempo límite de tiro (${limitSec}s) cumplido para ${loserName} — ${lostLbl}. Juega ${nextName}.`);
    showToastBanner(st, `⏱️ TIEMPO DE TIRO AGOTADO (${limitSec}s)`, `${loserName} ${lostLbl} • Juega ${nextName}`);
    updateTurnBanner(st);
  }

  function triggerGoalFxEvent(st, goalSideStr, scoringTeamIdx) {
    if (!st) return;
    st.goalFxSeq = (st.goalFxSeq || 0) + 1;
    st.goalFxEvent = {
      id: st.goalFxSeq,
      side: goalSideStr === "left" ? -1 : 1,
      teamIdx: scoringTeamIdx,
      startedAt: Date.now(),
    };
  }

  function showToastBanner(st, title, sub, durationOpt, kindOpt) {
    const t = String(title || "").toUpperCase();
    let sec = typeof durationOpt === "number" ? durationOpt : 3.2;
    if (durationOpt === undefined) {
      if (t.includes("FINAL") || t.includes("GANÓ") || t.includes("VICTORIA") || t.includes("FIN POR")) {
        sec = 3.8;
      }
    }
    st.goalBanner = { title, sub, timer: sec, kind: kindOpt || null };
  }

  // ==================== ALARGUE Y TANDA DE PENALES (ELIMINACIÓN DIRECTA) ====================

  function startExtraTime(st) {
    const etSec = getExtraTimeSec(st.matchDurationMin);
    const etLbl = formatDurationLabel(etSec);
    st.extraTimeActive = true;
    st.extraTimeSec = etSec;
    st.matchDurationSec = etSec;
    st.clockSec = 0;
    st.clockRunning = false;
    st.overtimeFinalPlay = false;
    st.throwInLockedBtnId = [null, null];
    st.tracker = null;

    const kickoffTeam = 1 - (st.firstKickoffTeam || 0);
    const s0 = st.teams[0].score;
    const s1 = st.teams[1].score;
    addLog(st, "⏱️", `¡EMPATE (${s0}-${s1}) EN ELIMINACIÓN DIRECTA! Comienza el ALARGUE de ${etLbl}.`);
    showToastBanner(st, `⏱️ ¡ALARGUE (${etLbl})!`, `Empate ${s0}-${s1} • Si persiste la igualdad, se define por penales.`);
    enterKickoffSetup(st, kickoffTeam, false);
  }

  function getEligibleShootoutShooters(st, teamIdx) {
    const so = st.shootout;
    const active = st.buttons.filter((b) => b.team === teamIdx && !b.expelled);
    if (!so || active.length === 0) return active;
    const used = new Set(so.usedShooters[teamIdx] || []);
    let avail = active.filter((b) => !used.has(b.id));
    if (avail.length === 0) {
      // Ya patearon todos los jugadores disponibles: reiniciar ciclo (criterio FIFA)
      so.usedShooters[teamIdx] = [];
      avail = active;
    }
    const fieldAvail = avail.filter((b) => !b.isGK);
    return fieldAvail.length > 0 ? fieldAvail : avail;
  }

  function canBeShootoutShooter(st, btn) {
    if (!st || !btn || btn.expelled || st.phase !== "SHOOTOUT_SHOOTER_PLACE" || !st.setupContext) return false;
    if (btn.team !== st.setupContext.attTeam) return false;
    const elig = getEligibleShootoutShooters(st, btn.team);
    return elig.some((b) => b.id === btn.id);
  }

  function selectShootoutShooter(st, btn) {
    if (!canBeShootoutShooter(st, btn) || !st.setupContext) return false;
    const ctx = st.setupContext;
    if (ctx.shooterId === btn.id) return true;
    const prev = st.buttons.find((b) => b.id === ctx.shooterId);
    if (prev && ctx.shooterOrigPos && ctx.shooterOrigPos.id === prev.id) {
      prev.x = ctx.shooterOrigPos.x;
      prev.y = ctx.shooterOrigPos.y;
    }
    ctx.shooterOrigPos = { id: btn.id, x: btn.x, y: btn.y };
    ctx.shooterId = btn.id;
    placeShooterBehindBallTowardGoal(btn, C.CENTER_X, C.CENTER_Y, ctx.defSide);
    st.selectedButtonId = btn.id;
    return true;
  }

  function startPenaltyShootout(st) {
    const firstTeam = st.firstKickoffTeam !== undefined ? st.firstKickoffTeam : 0;
    st.clockRunning = false;
    st.overtimeFinalPlay = false;
    st.extraTimeActive = false;
    st.extraTimeCompleted = true;
    st.tracker = null;
    st.throwInLockedBtnId = [null, null];

    st.shootout = {
      active: true,
      firstTeam,
      currentAttTeam: firstTeam,
      scores: [0, 0],
      history: [[], []], // 'G' | 'X'
      usedShooters: [[], []],
      winner: null,
    };

    const s0 = st.teams[0].score;
    const s1 = st.teams[1].score;
    addLog(st, "🎯", `¡PERSISTE EL EMPATE (${s0}-${s1}) TRAS EL ALARGUE! Definición por TANDA DE PENALES (serie de 5 + muerte súbita).`);
    showToastBanner(st, "🎯 ¡TANDA DE PENALES!", `Empate ${s0}-${s1} tras el alargue • Serie de 5 penales por equipo.`);
    prepareNextShootoutKick(st);
  }

  function prepareNextShootoutKick(st) {
    const so = st.shootout;
    if (!so || !so.active) return;

    const attTeam = so.currentAttTeam;
    const defTeam = 1 - attTeam;
    const defSide = st.teamSides[defTeam];

    st.ball = BG.Physics.createBall(C.CENTER_X, C.CENTER_Y);
    st.currentTurn = attTeam;
    st.currentShotIsThrowIn = false;
    st.currentShotType = "shootout_penalty";
    st.forcedShooterId = null;

    const elig = getEligibleShootoutShooters(st, attTeam);
    // Sugerir al especialista disponible (mejor dureza + peso + limado)
    const sortedElig = elig.slice().sort(
      (a, b) =>
        (b.attrs.dureza + b.attrs.peso * 0.5 + b.attrs.limado) -
        (a.attrs.dureza + a.attrs.peso * 0.5 + a.attrs.limado)
    );
    const shooter = sortedElig[0] || pickNearestAvailableButton(st, attTeam, C.CENTER_X, C.CENTER_Y);
    const gk =
      st.buttons.find((b) => b.team === defTeam && b.isGK && !b.expelled) ||
      pickNearestAvailableButton(st, defTeam, defSide === -1 ? 2 : C.PITCH_W - 2, C.CENTER_Y);

    clearPenaltyCorridor(st, attTeam, defTeam, shooter ? shooter.id : null, gk ? gk.id : null, true);

    let shooterOrigPos = null;
    if (shooter) {
      shooterOrigPos = { id: shooter.id, x: shooter.x, y: shooter.y };
      placeShooterBehindBallTowardGoal(shooter, C.CENTER_X, C.CENTER_Y, defSide);
    }
    if (gk) {
      gk.x = defSide === -1 ? 0.3 : C.PITCH_W - 0.3;
      gk.y = C.CENTER_Y;
    }

    st.setupContext = {
      type: "shootout",
      attTeam,
      defTeam,
      defSide,
      shooterId: shooter ? shooter.id : null,
      shooterOrigPos,
      gkId: gk ? gk.id : null,
    };
    st.phase = "SHOOTOUT_SHOOTER_PLACE";
    st.phaseTeam = attTeam;
    st.selectedButtonId = shooter ? shooter.id : null;
    resetSetupTimer(st);

    const kickNum = so.history[attTeam].length + 1;
    const isSuddenDeath = kickNum > 5;
    const roundTag = isSuddenDeath ? `MUERTE SÚBITA (Penal #${kickNum})` : `Penal ${kickNum}/5`;
    st.bannerText = `🎯 PENALES (${so.scores[0]}-${so.scores[1]}) • ${roundTag} — ${st.teams[attTeam].name}`;
    st.bannerSubtext = "Paso 1/2: Elegí un pateador disponible (sin repetir) y acomodalo junto al punto central.";
  }

  function advanceShootoutPhase(st) {
    const ctx = st.setupContext;
    const so = st.shootout;
    if (!ctx || !so) return;

    if (st.phase === "SHOOTOUT_SHOOTER_PLACE") {
      if (!ctx.shooterId) {
        const elig = getEligibleShootoutShooters(st, ctx.attTeam);
        if (elig[0]) ctx.shooterId = elig[0].id;
      }
      st.phase = "SHOOTOUT_GK_PLACE";
      st.phaseTeam = ctx.defTeam;
      st.selectedButtonId = ctx.gkId;
      resetSetupTimer(st);
      const kickNum = so.history[ctx.attTeam].length + 1;
      st.bannerText = `🎯 PENALES (${so.scores[0]}-${so.scores[1]}) — Acomoda Golero (${st.teams[ctx.defTeam].name})`;
      st.bannerSubtext = `Paso 2/2 (Penal #${kickNum}): Ubicá a tu golero sobre el arco y Confirmá para el disparo.`;
    } else if (st.phase === "SHOOTOUT_GK_PLACE") {
      const gk = st.buttons.find((b) => b.id === ctx.gkId && !b.expelled);
      if (gk) clampPenaltyGkOnGoalLine(gk, ctx.defSide, gk.x, gk.y);
      BG.Physics.clampButtonsInsidePitch(st.buttons, st.teamSides);
      st.phase = "PLAYING";
      st.phaseTeam = ctx.attTeam;
      st.currentTurn = ctx.attTeam;
      st.currentShotType = "shootout_penalty";
      st.forcedShooterId = ctx.shooterId;
      st.selectedButtonId = ctx.shooterId;
      st.setupContext = null;
      st.setupTimerSec = 0;
      resetShotTimer(st);
      if (
        st.mode === "2p" ||
        st.mode === "online" ||
        (st.mode === "ai" && !st.challenge && ctx.defTeam !== st.aiTeam)
      ) {
        st.shotTimerSec = GOAL_KICK_SHOT_TIMER_SEC;
      }
      const sh = st.buttons.find((b) => b.id === ctx.shooterId);
      const shLabel = sh ? `#${sh.number} ${sh.shortName}` : st.teams[ctx.attTeam].name;
      st.bannerText = `🎯 ¡PATEA ${shLabel} (${st.teams[ctx.attTeam].name})! • Penales ${so.scores[0]}-${so.scores[1]}`;
      st.bannerSubtext = "Remate directo desde el punto central (sin rebote).";
    }
  }

  function checkShootoutWinner(so) {
    const t0 = so.history[0].length;
    const t1 = so.history[1].length;
    const s0 = so.scores[0];
    const s1 = so.scores[1];
    if (t0 <= 5 && t1 <= 5) {
      const rem0 = 5 - t0;
      const rem1 = 5 - t1;
      if (s0 > s1 + rem1) return 0;
      if (s1 > s0 + rem0) return 1;
      if (t0 === 5 && t1 === 5 && s0 !== s1) return s0 > s1 ? 0 : 1;
      return null;
    }
    // Muerte súbita (1 a 1): decide solo cuando ambos equipos patearon la misma ronda
    if (t0 === t1 && s0 !== s1) {
      return s0 > s1 ? 0 : 1;
    }
    return null;
  }

  function resolveShootoutShot(st, tr, shooterBtn) {
    const so = st.shootout;
    const attTeam = tr.shooterTeam;
    const defTeam = 1 - attTeam;
    const oppGoalSide = st.teamSides[defTeam] === -1 ? "left" : "right";
    const foulRes = BG.Physics.evaluateFoul(st.buttons, tr);

    if (shooterBtn && !so.usedShooters[attTeam].includes(shooterBtn.id)) {
      so.usedShooters[attTeam].push(shooterBtn.id);
    }

    const scored = tr.goalSide === oppGoalSide && !(foulRes && foulRes.foul) && !!tr.shooterCleanlyTouchedBall;
    const shName = shooterBtn ? `#${shooterBtn.number} ${shooterBtn.shortName}` : st.teams[attTeam].name;

    if (scored) {
      so.scores[attTeam]++;
      triggerGoalFxEvent(st, oppGoalSide, attTeam);
      so.history[attTeam].push("G");
      st.lastShotOutcome = { kind: "goal", important: true, title: `⚽ Penal convertido por ${shName} (${so.scores[0]}-${so.scores[1]})` };
      addLog(st, "⚽", `PENAL CONVERTIDO por ${shName} (${st.teams[attTeam].name}) — Penales: ${so.scores[0]} - ${so.scores[1]}.`);
      showToastBanner(st, `⚽ ¡GOL DE PENAL! (${so.scores[0]}-${so.scores[1]})`, `${shName} (${st.teams[attTeam].name}) convirtió.`, undefined, "goal");
    } else {
      so.history[attTeam].push("X");
      const why = tr.overCrossbar ? "por arriba del travesaño" : tr.touchedDefender ? "atajado por el golero" : "errado";
      st.lastShotOutcome = { kind: "miss", important: true, title: `❌ Penal ${why} (${shName}) • ${so.scores[0]}-${so.scores[1]}` };
      addLog(st, "❌", `PENAL ERRADO (${why}) por ${shName} (${st.teams[attTeam].name}) — Penales: ${so.scores[0]} - ${so.scores[1]}.`);
      showToastBanner(st, `❌ ¡PENAL ${tr.touchedDefender ? "ATAJADO" : "ERRADO"}! (${so.scores[0]}-${so.scores[1]})`, `${shName} falló (${why}).`);
    }

    st.tracker = null;
    const winner = checkShootoutWinner(so);
    if (winner !== null) {
      finishMatchByShootout(st, winner);
      return;
    }

    so.currentAttTeam = defTeam;
    prepareNextShootoutKick(st);
  }

  function finishMatchByShootout(st, winnerIdx) {
    const so = st.shootout;
    so.active = false;
    so.winner = winnerIdx;
    st.clockRunning = false;
    st.phase = "FULL_TIME";
    st.setupContext = null;
    st.setupTimerSec = 0;

    const s0 = st.teams[0].score;
    const s1 = st.teams[1].score;
    const p0 = so.scores[0];
    const p1 = so.scores[1];
    const winName = st.teams[winnerIdx].name;

    addLog(st, "🏆", `¡FINAL POR PENALES! ${st.teams[0].name} ${s0}-${s1} ${st.teams[1].name} (${p0}-${p1} en penales) — Avanza ${winName}.`);
    st.bannerText = `🏆 FINAL POR PENALES: ${st.teams[0].name} ${s0}-${s1} (${p0}-${p1} pen.) ${st.teams[1].name}`;
    st.bannerSubtext = `¡Ganó ${winName} en la tanda de penales!`;
    showToastBanner(st, `🏆 ¡GANÓ ${winName.toUpperCase()}!`, `Empate ${s0}-${s1} • Penales ${p0}-${p1}`);
  }

  function finishMatch(st, reason) {
    const s0 = st.teams[0].score;
    const s1 = st.teams[1].score;
    const isKnockout = !!(st.championshipCtx && st.championshipCtx.knockout);

    // En eliminación directa de Campeonatos: empate -> Alargue reglamentario -> si persiste empate -> Tanda de Penales real
    if (isKnockout && s0 === s1) {
      if (!st.extraTimeActive && !st.extraTimeCompleted) {
        startExtraTime(st);
        return;
      }
      if (st.extraTimeActive && !st.extraTimeCompleted) {
        startPenaltyShootout(st);
        return;
      }
    }

    const endedInExtraTime = !!st.extraTimeActive;
    st.extraTimeActive = false;
    st.clockRunning = false;
    st.phase = "FULL_TIME";
    st.setupTimerSec = 0;
    const winnerText = s0 > s1 ? `Ganó ${st.teams[0].name}` : s1 > s0 ? `Ganó ${st.teams[1].name}` : "Empate";
    const etTag = endedInExtraTime ? " (Tras Alargue)" : "";
    addLog(st, "🏁", `FIN DEL PARTIDO${etTag} (${reason}) — ${st.teams[0].name} ${s0} - ${s1} ${st.teams[1].name} (${winnerText}).`);
    st.bannerText = `🏁 FINAL${etTag.toUpperCase()}: ${st.teams[0].name} ${s0} - ${s1} ${st.teams[1].name}`;
    st.bannerSubtext = `${winnerText} • ${reason}`;
    showToastBanner(st, `🏁 FINAL DEL PARTIDO${etTag}`, `${st.teams[0].name} ${s0} - ${s1} ${st.teams[1].name}`);
  }

  function finishMatchByExpulsions(st, losingTeamIdx) {
    const winIdx = 1 - losingTeamIdx;
    // Si el equipo ganador no iba ganando por 3+ goles de diferencia, se otorga 3-0 reglamentario
    const diff = st.teams[winIdx].score - st.teams[losingTeamIdx].score;
    if (diff < 3) {
      st.teams[winIdx].score = Math.max(3, st.teams[winIdx].score);
      if (st.teams[winIdx].score - st.teams[losingTeamIdx].score < 3) {
        st.teams[losingTeamIdx].score = 0;
        st.teams[winIdx].score = 3;
      }
    }
    st.clockRunning = false;
    st.phase = "FULL_TIME";
    st.setupTimerSec = 0;
    st.shotTimerSec = 0;
    const loserName = st.teams[losingTeamIdx].name;
    const winnerName = st.teams[winIdx].name;
    addLog(st, "🟥", `¡5 EXPULSADOS en ${loserName}! Partido terminado por inferioridad numérica. Gana ${winnerName} (${st.teams[0].score} - ${st.teams[1].score}).`);
    st.bannerText = `🏁 FINAL POR EXPULSIONES: ${st.teams[0].name} ${st.teams[0].score} - ${st.teams[1].score} ${st.teams[1].name}`;
    st.bannerSubtext = `${loserName} alcanzó 5 expulsados y pierde el partido automáticamente.`;
    showToastBanner(st, "🟥 FIN POR 5 EXPULSADOS", `${loserName} pierde el partido • Ganador: ${winnerName}`);
  }

  function finishMatchByDisconnect(st, losingTeamIdx) {
    if (!st || st.phase === "FULL_TIME") return;
    const winIdx = 1 - losingTeamIdx;
    // Si el ganador no iba ganando por 3+ goles de diferencia, se otorga 3-0 reglamentario por abandono
    const diff = st.teams[winIdx].score - st.teams[losingTeamIdx].score;
    if (diff < 3) {
      st.teams[winIdx].score = Math.max(3, st.teams[winIdx].score);
      if (st.teams[winIdx].score - st.teams[losingTeamIdx].score < 3) {
        st.teams[losingTeamIdx].score = 0;
        st.teams[winIdx].score = 3;
      }
    }
    st.clockRunning = false;
    st.phase = "FULL_TIME";
    st.setupTimerSec = 0;
    st.shotTimerSec = 0;
    st.onlineOpponentDisconnected = false;
    st.onlineForfeitCountdown = null;
    const loserName = st.teams[losingTeamIdx].name;
    const winnerName = st.teams[winIdx].name;
    addLog(st, "📡", `¡DESCONEXIÓN! ${loserName} no se reconectó en 15s. Victoria para ${winnerName} (${st.teams[0].score} - ${st.teams[1].score}).`);
    st.bannerText = `🏁 FINAL POR DESCONEXIÓN: ${st.teams[0].name} ${st.teams[0].score} - ${st.teams[1].score} ${st.teams[1].name}`;
    st.bannerSubtext = `${loserName} se desconectó por más de 15 segundos • Ganó ${winnerName}.`;
    showToastBanner(st, "🏆 VICTORIA POR DESCONEXIÓN", `${loserName} no volvió en 15s • Ganó ${winnerName}`);
  }

  // ==================== FORMACIONES GUARDADAS (LOCALSTORAGE) ====================

  const SAVED_FORMATIONS_KEY = "botonapp_saved_formations_v1";

  function loadCustomFormationsMap() {
    try {
      const raw = localStorage.getItem(SAVED_FORMATIONS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function listSavedFormations() {
    const customMap = loadCustomFormationsMap();
    const builtInNames = new Set(Object.keys(BG.Attributes.FORMATIONS));
    const builtIn = Object.keys(BG.Attributes.FORMATIONS).map((k) => {
      const override = Array.isArray(customMap[k]) && customMap[k].length >= 11 ? customMap[k] : null;
      const entry = BG.Attributes.FORMATIONS[k];
      const isObj = entry && !Array.isArray(entry) && Array.isArray(entry.slots);
      return {
        id: "builtin:" + k,
        name: k,
        custom: false,
        modifiedBuiltIn: !!override,
        fullPitch: override ? true : (isObj ? !!entry.fullPitch : false),
        slots: override ? override : (isObj ? entry.slots : entry),
      };
    });
    const customs = Object.keys(customMap)
      .filter((k) => !builtInNames.has(k))
      .map((k) => ({
        id: "custom:" + k,
        name: k,
        custom: true,
        modifiedBuiltIn: false,
        fullPitch: true,
        slots: customMap[k],
      }));
    return [...builtIn, ...customs];
  }

  function canCreateNewCustomFormation(name) {
    const clean = String(name || "").trim().slice(0, 32);
    if (!clean) return { ok: true, count: 0, max: 15 };
    if (BG.Attributes && BG.Attributes.FORMATIONS && BG.Attributes.FORMATIONS[clean]) {
      return { ok: true, count: 0, max: 15 };
    }
    const map = loadCustomFormationsMap();
    if (map[clean]) return { ok: true, count: 0, max: 15 };
    const customKeys = Object.keys(map).filter((k) => !(BG.Attributes && BG.Attributes.FORMATIONS && BG.Attributes.FORMATIONS[k]));
    const max = (BG.Edition && typeof BG.Edition.getMaxCustomFormations === "function")
      ? BG.Edition.getMaxCustomFormations()
      : 4;
    if (customKeys.length >= max) {
      return { ok: false, count: customKeys.length, max };
    }
    return { ok: true, count: customKeys.length, max };
  }

  function saveFormationBySlots(name, slots11, fullPitch) {
    const clean = String(name || "").trim().slice(0, 32);
    if (!clean || !Array.isArray(slots11) || slots11.length < 11) return false;
    const capCheck = canCreateNewCustomFormation(clean);
    if (!capCheck.ok) return false;
    const normSlots = slots11.slice(0, 11).map((s, idx) => ({
      role: s.role || (idx === 0 ? "GK" : "MC"),
      fx: Math.round(clamp(Number(s.fx) || 0, 0, 1) * 10000) / 10000,
      fy: Math.round(clamp(Number(s.fy) || 0.5, 0, 1) * 10000) / 10000,
      alignBallY: !!s.alignBallY,
    }));
    const map = loadCustomFormationsMap();
    map[clean] = normSlots;
    try {
      localStorage.setItem(SAVED_FORMATIONS_KEY, JSON.stringify(map));
      return true;
    } catch (_) {
      return false;
    }
  }

  function resetBuiltInFormation(name) {
    const clean = String(name || "").trim();
    if (!clean || !BG.Attributes.FORMATIONS[clean]) return false;
    return deleteSavedFormation(clean);
  }

  function saveTeamFormation(st, teamIdx, name) {
    const clean = String(name || "").trim().slice(0, 32);
    if (!clean) return false;
    const side = st.teamSides[teamIdx];
    const teamBtns = st.buttons.filter((b) => b.team === teamIdx);
    const gk = teamBtns.find((b) => b.isGK);
    const field = teamBtns.filter((b) => !b.isGK);

    const inferSlotRole = (b, isGkFlag) => {
      if (isGkFlag) return "GK";
      const p = String(b.pos || "").toUpperCase();
      if (p.includes("DFC") || p.includes("DEF")) return "DFC";
      if (p.includes("LT") || p.includes("LAT")) return "LT";
      if (p.includes("ARM") || p.includes("ENG")) return "ARM";
      if (p.includes("EXT") || p.includes("PUN")) return "EXT";
      if (p.includes("DL") || p.includes("DEL")) return "DL";
      return "MC";
    };

    const toRel = (b, isGkFlag) => {
      const fx = side === -1 ? b.x / C.PITCH_W : (C.PITCH_W - b.x) / C.PITCH_W;
      const fy = b.y / C.PITCH_H;
      return {
        role: inferSlotRole(b, isGkFlag),
        fx: Math.round(clamp(fx, 0, 1) * 10000) / 10000,
        fy: Math.round(clamp(fy, 0, 1) * 10000) / 10000,
      };
    };

    const slots = [gk ? toRel(gk, true) : { role: "GK", fx: 0, fy: 0.5 }, ...field.map((b) => toRel(b, false))];
    const map = loadCustomFormationsMap();
    map[clean] = slots;
    try {
      localStorage.setItem(SAVED_FORMATIONS_KEY, JSON.stringify(map));
      addLog(st, "💾", `Formación "${clean}" guardada para futuros acomodamientos.`);
      return true;
    } catch (_) {
      return false;
    }
  }

  function deleteSavedFormation(name) {
    const map = loadCustomFormationsMap();
    if (!map[name]) return false;
    delete map[name];
    try {
      localStorage.setItem(SAVED_FORMATIONS_KEY, JSON.stringify(map));
      return true;
    } catch (_) {
      return false;
    }
  }

  /**
   * Aplica rápidamente una formación (integrada o guardada) al equipo que está acomodando,
   * respetando automáticamente las reglas de zona de la fase actual.
   */
  function applySavedFormationInPhase(st, teamIdx, formId) {
    const all = listSavedFormations();
    const found = all.find((f) => f.id === formId || f.name === formId);
    if (!found) return false;

    const side = st.teamSides[teamIdx];
    const ctx = st.setupContext;
    const teamBtns = st.buttons.filter((b) => b.team === teamIdx && !b.expelled);
    const gk = teamBtns.find((b) => b.isGK);
    const field = teamBtns.filter((b) => !b.isGK);
    const shooterId = ctx && ctx.shooterId ? ctx.shooterId : null;

    if (gk && found.slots[0] && !(st.phase === "PENALTY_GK_PLACE" && ctx && gk.id === ctx.gkId)) {
      const s0 = found.slots[0];
      const wx = found.fullPitch ? (side === -1 ? s0.fx * C.PITCH_W : C.PITCH_W - s0.fx * C.PITCH_W) : (side === -1 ? 0.5 : C.PITCH_W - 0.5);
      gk.x = wx;
      gk.y = clamp(s0.fy * C.PITCH_H, gk.r, C.PITCH_H - gk.r);
    }

    const fieldSlots = found.slots.slice(1);
    field.forEach((b, idx) => {
      if ((st.phase === "FK_RIVAL_ATT_PLACE" || st.phase === "PENALTY_ATT_PLACE") && b.id === shooterId) return;
      if (st.phase === "PENALTY_GK_PLACE" && ctx && b.id === ctx.gkId) return;
      const s = fieldSlots[idx] || { fx: 0.35, fy: 0.5 };
      if (found.fullPitch) {
        b.x = side === -1 ? s.fx * C.PITCH_W : C.PITCH_W - s.fx * C.PITCH_W;
      } else {
        const xFromOwnLine = s.fx * (C.CENTER_X - 4);
        b.x = side === -1 ? xFromOwnLine : C.PITCH_W - xFromOwnLine;
      }
      const targetY = s.alignBallY && st.ball ? st.ball.y : s.fy * C.PITCH_H;
      b.y = clamp(targetY, b.r, C.PITCH_H - b.r);
      keepButtonNotOverlappingBall(b, st.ball);
    });

    // Aplicar restricciones legales de la fase activa
    if (st.phase === "KICKOFF_SETUP_0" || st.phase === "KICKOFF_SETUP_1") {
      field.forEach((b) => enforceOwnHalfOutsideCenter(b, side));
    } else if ((st.phase === "PENALTY_GK_PLACE" || st.phase === "PENALTY_ATT_PLACE") && ctx) {
      teamBtns.forEach((b) => {
        if (b.id === ctx.gkId || b.id === ctx.shooterId) return;
        if (teamIdx === ctx.defTeam) enforceOutsidePenaltyArea(b, ctx.defSide);
        enforceOutsidePenaltyCorridor(b, ctx.defSide, st.ball);
        if (teamIdx === ctx.defTeam) enforceOutsidePenaltyArea(b, ctx.defSide);
      });
    } else if ((st.phase === "CORNER_DEF_PLACE" || st.phase === "FK_RIVAL_DEF_PLACE") && ctx) {
      pushTeamAwayFromBall(st.buttons, teamIdx, st.ball.x, st.ball.y, 4 * C.DEDO_CM, st.teamSides);
    } else if (st.phase === "CORNER_ATT_PLACE" && ctx && !ctx.allowAttackersInBox) {
      evictTeamFromPenaltyArea(st.buttons, teamIdx, ctx.defSide);
    } else if (st.phase === "GOAL_KICK_DEF_PLACE" && ctx) {
      evictTeamFromPenaltyArea(st.buttons, teamIdx, -ctx.defSide);
      if (ctx.isGkSave && gk) {
        clampGkInsideOwnPenaltyArea(gk, ctx.defSide);
        placeGkBehindBallInBox(gk, st.ball, ctx.defSide);
      }
    } else if (st.phase === "GOAL_KICK_OPP_PLACE" && ctx) {
      if (ctx.isGkSave) {
        evictTeamFromHalf(st.buttons, teamIdx, ctx.defSide);
      } else {
        evictTeamFromPenaltyArea(st.buttons, teamIdx, ctx.defSide);
        pushTeamAwayFromBall(st.buttons, teamIdx, st.ball.x, st.ball.y, 4 * C.DEDO_CM, st.teamSides);
      }
    }

    clampNonShooterButtonsInsidePitch(st, shooterId);
    addLog(st, "⚡", `${st.teams[teamIdx].name} aplicó formación "${found.name}".`);
    return true;
  }

  // ==================== CAMBIOS / SUSTITUCIONES (MÁXIMO 5 POR PARTIDO POR EQUIPO) ====================

  function canMakeSubstitution(st, teamIdx) {
    if (!st || st.phase === "FULL_TIME" || st.phase === "RESOLVING") return false;
    if (st.shootout && st.shootout.active) return false;
    const team = st.teams[teamIdx];
    if (!team) return false;
    if ((team.subsUsed || 0) >= (team.maxSubs || MAX_SUBS_PER_MATCH)) return false;
    if (!Array.isArray(team.bench) || team.bench.length === 0) return false;
    return st.buttons.some((b) => b.team === teamIdx && !b.expelled);
  }

  function makeSubstitution(st, teamIdx, outBtnId, benchIdx, overrideIncomingPlayer) {
    if (!st || st.phase === "FULL_TIME" || st.phase === "RESOLVING") {
      return { ok: false, error: "Esperá a que termine la jugada actual para realizar cambios." };
    }
    const team = st.teams[teamIdx];
    if (!team) return { ok: false, error: "Equipo inválido." };
    const maxSubs = team.maxSubs || MAX_SUBS_PER_MATCH;
    if ((team.subsUsed || 0) >= maxSubs) {
      return { ok: false, error: `${team.name} ya utilizó los ${maxSubs} cambios permitidos en el partido.` };
    }

    const btnIndex = st.buttons.findIndex((b) => b.id === outBtnId && b.team === teamIdx);
    if (btnIndex < 0) return { ok: false, error: "No se encontró el jugador saliente en la cancha." };
    const outBtn = st.buttons[btnIndex];
    if (outBtn.expelled) {
      return { ok: false, error: "Un jugador expulsado no puede ser sustituido." };
    }

    let inPlayer = overrideIncomingPlayer || null;
    if (!inPlayer) {
      if (!Array.isArray(team.bench) || benchIdx < 0 || benchIdx >= team.bench.length) {
        return { ok: false, error: "Suplente inválido." };
      }
      inPlayer = team.bench[benchIdx];
    }

    // Quitar el jugador entrante del banco
    if (Array.isArray(team.bench)) {
      const rmIdx = overrideIncomingPlayer
        ? team.bench.findIndex((p) => (p.playerKey && p.playerKey === inPlayer.playerKey) || p.name === inPlayer.name)
        : benchIdx;
      if (rmIdx >= 0 && rmIdx < team.bench.length) {
        team.bench.splice(rmIdx, 1);
      }
    }

    // Ajustar rol GK si entra como golero o si un golero suplente entra como jugador de campo
    let resolvedIn = inPlayer;
    if (outBtn.isGK && !inPlayer.isGK && inPlayer.raw && BG.Attributes && BG.Attributes.resolvePlayerAttributes) {
      resolvedIn = Object.assign(BG.Attributes.resolvePlayerAttributes(inPlayer.raw, "GK"), {
        isFictional: !!inPlayer.isFictional,
        playerKey: inPlayer.playerKey || inPlayer.name,
        number: inPlayer.number,
      });
    } else if (!outBtn.isGK && inPlayer.isGK && inPlayer.raw && BG.Attributes && BG.Attributes.resolvePlayerAttributes) {
      resolvedIn = Object.assign(BG.Attributes.resolvePlayerAttributes(inPlayer.raw, "DFC"), {
        isFictional: !!inPlayer.isFictional,
        playerKey: inPlayer.playerKey || inPlayer.name,
        number: inPlayer.number,
      });
    } else {
      resolvedIn = Object.assign({}, inPlayer, { isGK: !!outBtn.isGK });
    }

    team.subsUsed = (team.subsUsed || 0) + 1;
    const newId = `t${teamIdx}_sub${team.subsUsed}_${outBtn.slot}`;
    const newBtn = buildButtonFromPlayer(teamIdx, outBtn.slot, newId, resolvedIn, outBtn.x, outBtn.y);
    newBtn.isGK = !!outBtn.isGK;

    st.buttons[btnIndex] = newBtn;
    if (Array.isArray(team.squad11) && outBtn.slot >= 0 && outBtn.slot < team.squad11.length) {
      team.squad11[outBtn.slot] = resolvedIn;
    }

    // Actualizar referencias activas al botón reemplazado
    if (st.selectedButtonId === outBtn.id) st.selectedButtonId = newBtn.id;
    if (st.forcedShooterId === outBtn.id) st.forcedShooterId = newBtn.id;
    if (st.throwInLockedBtnId && st.throwInLockedBtnId[teamIdx] === outBtn.id) {
      st.throwInLockedBtnId[teamIdx] = null; // El recién ingresado queda habilitado
    }
    if (st.setupContext) {
      const ctx = st.setupContext;
      if (ctx.shooterId === outBtn.id) ctx.shooterId = newBtn.id;
      if (ctx.takerId === outBtn.id) ctx.takerId = newBtn.id;
      if (ctx.gkId === outBtn.id) ctx.gkId = newBtn.id;
      if (ctx.defenderMovedBtnId === outBtn.id) ctx.defenderMovedBtnId = newBtn.id;
      if (ctx.shooterOrigPos && ctx.shooterOrigPos.id === outBtn.id) ctx.shooterOrigPos.id = newBtn.id;
    }

    const mins = Math.floor(st.clockSec / 60);
    const secs = Math.floor(st.clockSec % 60);
    const stamp = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

    if (!Array.isArray(team.subbedOut)) team.subbedOut = [];
    team.subbedOut.push({
      name: outBtn.name,
      shortName: outBtn.shortName,
      number: outBtn.number,
      pos: outBtn.pos,
      yellowCards: outBtn.yellowCards,
      minute: stamp,
    });
    if (!Array.isArray(team.substitutions)) team.substitutions = [];
    team.substitutions.push({
      stamp,
      outName: outBtn.name,
      outNumber: outBtn.number,
      inName: newBtn.name,
      inNumber: newBtn.number,
      subNum: team.subsUsed,
    });

    st.matchEvents.push({
      type: "sub",
      team: teamIdx,
      teamName: team.name,
      outPlayer: outBtn.name,
      inPlayer: newBtn.name,
      minute: Math.ceil(st.clockSec / 60),
    });

    addLog(
      st,
      "🔄",
      `Cambio (${team.subsUsed}/${maxSubs}) en ${team.name}: entra #${newBtn.number} ${newBtn.name} por #${outBtn.number} ${outBtn.name}.`
    );
    showToastBanner(
      st,
      `🔄 CAMBIO (${team.subsUsed}/${maxSubs}) — ${team.name}`,
      `⬆️ #${newBtn.number} ${newBtn.shortName}   ⬇️ #${outBtn.number} ${outBtn.shortName}`
    );

    return { ok: true, outBtn, newBtn, incomingPlayer: resolvedIn, subsUsed: team.subsUsed, maxSubs };
  }

  BG.Rules = {
    ALLOWED_DURATIONS_MIN,
    normalizeDurationMin,
    getExtraTimeSec,
    formatDurationLabel,
    MATCH_DURATION_SEC,
    SETUP_TIMER_SEC,
    GOAL_KICK_SETUP_TIMER_SEC,
    GOAL_KICK_SHOT_TIMER_SEC,
    SHOT_TIMER_SEC,
    AI_USER_SHOT_TIMER_SEC,
    MAX_SUBS_PER_MATCH,
    createMatchState,
    handleShotTimeout,
    finishMatchByDisconnect,
    isSetupPhase,
    startCoinFlip,
    finishCoinFlip,
    handleTossChoice,
    applyFormation,
    applyNamedFormationOrCustom,
    confirmCurrentSetupPhase,
    canSelectButtonToShoot,
    executeShot,
    resolveCompletedShot,
    selectKickoffTaker,
    selectFreeKickShooter,
    selectCornerTaker,
    selectThrowInTaker,
    selectShootoutShooter,
    canBeShootoutShooter,
    getEligibleShootoutShooters,
    startPenaltyShootout,
    dragButtonInSetup,
    dragBallInGoalKick,
    autoArrangeForCurrentPhase,
    listSavedFormations,
    canCreateNewCustomFormation,
    saveFormationBySlots,
    resetBuiltInFormation,
    saveTeamFormation,
    deleteSavedFormation,
    applySavedFormationInPhase,
    canMakeSubstitution,
    makeSubstitution,
    tickClock,
    isInOpponentHalf,
    isInsidePenaltyArea,
    enforceOutsidePenaltyArea,
    updateTurnBanner,
    finishMatch,
  };
})(window.BotonGame);
