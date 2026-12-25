/**
 * BotonGame - Inteligencia Artificial Táctica de 5 Niveles + Aprendizaje Adaptativo Persistente
 *
 * Escala recalibrada de dificultad:
 * - Nivel 1 (Principiante): Heurística simple, dispersión alta, fácil de vencer.
 * - Nivel 2 (Amateur):      Equivalente al antiguo Nivel 5 (heurística geométrica sin simulación física).
 * - Nivel 3 (Competitivo):  Simulación física predictiva en memoria (~36 jugadas/turno), evita faltas y errores.
 * - Nivel 4 (Profesional):  Simulación avanzada (~75 jugadas/turno), bloqueo defensivo 2-ply, micro-refinamiento y memoria táctica.
 * - Nivel 5 (Maestro):      Precisión quirúrgica (~120 jugadas + doble refinamiento), lectura de rebotes/elevación exacta y aprendizaje completo.
 *
 * Memoria Táctica Adaptativa (localStorage):
 * - Aprende automáticamente de cada partido y tiro del humano: zonas de ataque, palos preferidos en tiros/penales,
 *   efectividad de tiros rasos vs elevados y bandas más productivas, ajustando sus decisiones y posicionamiento defensivo.
 */
window.BotonGame = window.BotonGame || {};

(function (BG) {
  "use strict";

  const C = BG.Physics.CONST;
  const hypot = BG.Physics.hypot;
  const clamp = BG.Physics.clamp;

  const MEMORY_KEY = "botonapp_ai_memory_v1";

  const LEVEL_CONFIG = {
    1: {
      name: "Nivel 1 • Principiante",
      short: "Principiante",
      useSim: false,
      aimJitter: 0.115,
      powerJitter: 0.14,
      slipChance: 0.32,
      slipMult: 1.9,
      foulMargin: 0.6,
      foulPenalty: 140,
      goalSamples: 2,
      gkClearPower: 0.56,
      smartPass: false,
      smartWall: false,
      budgetMs: 0,
      maxCandidates: 0,
      refineSteps: 0,
      defensiveLookahead: 0,
      useMemory: false,
      memoryWeight: 0,
    },
    2: {
      name: "Nivel 2 • Amateur",
      short: "Amateur",
      useSim: false,
      aimJitter: 0.042,
      powerJitter: 0.09,
      slipChance: 0.22,
      slipMult: 1.65,
      foulMargin: 2.5,
      foulPenalty: 1150,
      goalSamples: 7,
      gkClearPower: 0.93,
      smartPass: true,
      smartWall: true,
      budgetMs: 0,
      maxCandidates: 0,
      refineSteps: 0,
      defensiveLookahead: 0.15,
      useMemory: false,
      memoryWeight: 0,
    },
    3: {
      name: "Nivel 3 • Competitivo",
      short: "Competitivo",
      useSim: true,
      aimJitter: 0.022,
      powerJitter: 0.06,
      slipChance: 0.15,
      slipMult: 1.55,
      foulMargin: 2.0,
      foulPenalty: 1300,
      goalSamples: 5,
      gkClearPower: 0.92,
      smartPass: true,
      smartWall: true,
      budgetMs: 24,
      maxCandidates: 38,
      refineSteps: 0,
      simDt: 1 / 80,
      defensiveLookahead: 0.45,
      useMemory: false,
      memoryWeight: 0,
    },
    4: {
      name: "Nivel 4 • Profesional",
      short: "Profesional",
      useSim: true,
      aimJitter: 0.011,
      powerJitter: 0.038,
      slipChance: 0.10,
      slipMult: 1.45,
      foulMargin: 2.2,
      foulPenalty: 1600,
      goalSamples: 7,
      gkClearPower: 0.95,
      smartPass: true,
      smartWall: true,
      budgetMs: 42,
      maxCandidates: 76,
      refineSteps: 10,
      simDt: 1 / 95,
      defensiveLookahead: 0.85,
      useMemory: true,
      memoryWeight: 0.65,
    },
    5: {
      name: "Nivel 5 • Maestro",
      short: "Maestro",
      useSim: true,
      aimJitter: 0.0055,
      powerJitter: 0.024,
      slipChance: 0.06,
      slipMult: 1.4,
      foulMargin: 2.4,
      foulPenalty: 2000,
      goalSamples: 9,
      gkClearPower: 0.96,
      smartPass: true,
      smartWall: true,
      budgetMs: 65,
      maxCandidates: 125,
      refineSteps: 18,
      simDt: 1 / 115,
      defensiveLookahead: 1.0,
      useMemory: true,
      memoryWeight: 1.0,
    },
  };

  function getLevelCfg(st) {
    const lvl = clamp(Number(st && st.aiDifficulty) || 3, 1, 5);
    const base = LEVEL_CONFIG[lvl];
    const aiTeamObj = st && st.teams && st.teams[st.aiTeam];
    const clubRating =
      aiTeamObj && typeof window.getTeamRating === "function"
        ? clamp(Number(window.getTeamRating(aiTeamObj.name)) || 75, 1, 100)
        : 75;

    // Diferencial real por nivel del club (1..100, estilo FIFA: un club 93 juega mucho más fino que un 55 en cualquier dificultad)
    // Nunca llega a error cero: incluso un club top en Nivel 5 conserva una pequeña cuota humana de imprecisión.
    const clubDelta = clamp((clubRating - 75) / 20, -1.5, 1.25);
    const jitterMult = clubDelta >= 0
      ? Math.max(0.58, 1 - clubDelta * 0.34)
      : 1 + Math.abs(clubDelta) * 1.35;
    const weakClubJitterFloor = clubRating < 72 ? ((72 - clubRating) / 100) * 0.042 : 0;
    const effJitter = Math.max(0.0032, base.aimJitter * jitterMult + weakClubJitterFloor);
    const effPowerJitter = clamp((base.powerJitter || 0.03) * jitterMult + weakClubJitterFloor * 0.65, 0.014, 0.20);
    const effSlipChance = clamp((base.slipChance || 0.08) * (clubDelta >= 0 ? Math.max(0.70, 1 - clubDelta * 0.22) : 1 + Math.abs(clubDelta) * 0.30), 0.04, 0.45);

    const candMult = clubDelta >= 0 ? 1 + clubDelta * 0.25 : Math.max(0.45, 1 + clubDelta * 0.45);
    const effMaxCand = base.maxCandidates > 0 ? Math.max(16, Math.round(base.maxCandidates * candMult)) : 0;
    const effRefine = base.refineSteps > 0 ? Math.max(2, Math.round(base.refineSteps * candMult)) : 0;
    const effLookahead = clamp(
      (base.defensiveLookahead || 0) * (clubDelta >= 0 ? 1 + clubDelta * 0.2 : Math.max(0.3, 1 + clubDelta * 0.55)),
      0,
      1.25
    );

    return {
      lvl,
      clubRating,
      ...base,
      aimJitter: effJitter,
      powerJitter: effPowerJitter,
      slipChance: effSlipChance,
      maxCandidates: effMaxCand,
      refineSteps: effRefine,
      defensiveLookahead: effLookahead,
    };
  }

  /**
   * Aplica imprecisión humana realista (distribución triangular + pequeña chance de leve fallo de toque)
   * escalada por nivel de IA y rating del club: cuanto mayor el nivel, menor la probabilidad y magnitud del error,
   * pero nunca un juego 100% robótico/infalible.
   */
  function applyHumanShotError(angleRad, power01, cfg, extraScale) {
    const scale = extraScale !== undefined ? extraScale : 1.0;
    const isSlip = Math.random() < (cfg.slipChance || 0.06);
    const mult = scale * (isSlip ? (cfg.slipMult || 1.4) : 1.0);
    // Distribución triangular (-1..+1 centrada en 0): la mayoría de los tiros salen finos y los errores graves son menos frecuentes
    const angNoise = (Math.random() + Math.random() - 1) * (cfg.aimJitter || 0.006) * mult;
    const powNoise = (Math.random() + Math.random() - 1) * (cfg.powerJitter || 0.025) * mult;
    return {
      angle: angleRad + angNoise,
      power: clamp(power01 + powNoise, 0.16, 1.0),
    };
  }

  // ==================== MEMORIA TÁCTICA ADAPTATIVA (APRENDIZAJE ENTRE PARTIDOS) ====================

  function createDefaultMemory() {
    return {
      version: 1,
      matchesPlayed: 0,
      aiWins: 0,
      draws: 0,
      aiLosses: 0,
      aiGoals: 0,
      humanGoals: 0,
      shotsObserved: 0,
      // Tendencias aprendidas del jugador humano
      humanGoalZones: { top: 1, center: 1, bottom: 1 },
      humanTargetPosts: { top: 1, center: 1, bottom: 1 },
      humanPenaltyPosts: { top: 1, center: 1, bottom: 1 },
      // Efectividad real de las tácticas de la IA
      aiTactics: {
        lowGoal: { tries: 2, goals: 1 },
        loftGoal: { tries: 2, goals: 1 },
        topFlank: { tries: 2, goals: 1 },
        midFlank: { tries: 2, goals: 1 },
        botFlank: { tries: 2, goals: 1 },
        penTop: { tries: 2, goals: 1 },
        penBot: { tries: 2, goals: 1 },
      },
      // Pesos dinámicos auto-calibrados
      weights: {
        aggression: 1.0, // 0.78 .. 1.32
        defense: 1.0,    // 0.82 .. 1.48
        loftPref: 1.0,   // 0.78 .. 1.32
        wingBias: 0.0,   // -0.35 (arriba) .. +0.35 (abajo)
      },
    };
  }

  let cachedMemory = null;

  function loadMemory() {
    if (cachedMemory) return cachedMemory;
    try {
      const raw = localStorage.getItem(MEMORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && parsed.version === 1) {
          const def = createDefaultMemory();
          cachedMemory = {
            ...def,
            ...parsed,
            humanGoalZones: { ...def.humanGoalZones, ...(parsed.humanGoalZones || {}) },
            humanTargetPosts: { ...def.humanTargetPosts, ...(parsed.humanTargetPosts || {}) },
            humanPenaltyPosts: { ...def.humanPenaltyPosts, ...(parsed.humanPenaltyPosts || {}) },
            aiTactics: { ...def.aiTactics, ...(parsed.aiTactics || {}) },
            weights: { ...def.weights, ...(parsed.weights || {}) },
          };
          return cachedMemory;
        }
      }
    } catch (_) {}
    cachedMemory = createDefaultMemory();
    return cachedMemory;
  }

  let memorySaveTimer = null;
  let activeAiJob = null;

  function saveMemory(mem, immediate) {
    cachedMemory = mem;
    if (immediate) {
      if (memorySaveTimer) {
        clearTimeout(memorySaveTimer);
        memorySaveTimer = null;
      }
      try {
        localStorage.setItem(MEMORY_KEY, JSON.stringify(mem));
      } catch (_) {}
      return;
    }
    if (memorySaveTimer) return;
    memorySaveTimer = setTimeout(() => {
      memorySaveTimer = null;
      try {
        if (cachedMemory) localStorage.setItem(MEMORY_KEY, JSON.stringify(cachedMemory));
      } catch (_) {}
    }, 1800);
  }

  function resetMemory() {
    const fresh = createDefaultMemory();
    saveMemory(fresh, true);
    return fresh;
  }

  function getMemorySummary() {
    const m = loadMemory();
    const adaptPct = Math.round(Math.min(1, (m.matchesPlayed * 3 + m.shotsObserved * 0.04) / 30) * 100);
    return {
      matchesPlayed: m.matchesPlayed,
      aiWins: m.aiWins,
      draws: m.draws,
      aiLosses: m.aiLosses,
      aiGoals: m.aiGoals,
      humanGoals: m.humanGoals,
      shotsObserved: m.shotsObserved,
      adaptPct,
      weights: { ...m.weights },
    };
  }

  function zone3FromY(y) {
    if (y < C.PITCH_H * 0.36) return "top";
    if (y > C.PITCH_H * 0.64) return "bottom";
    return "center";
  }

  function post3FromGoalY(y) {
    const rel = (y - C.GOAL_Y1) / C.GOAL_W;
    if (rel < 0.36) return "top";
    if (rel > 0.64) return "bottom";
    return "center";
  }

  function recalibrateMemoryWeights(mem) {
    const lowRate = mem.aiTactics.lowGoal.goals / Math.max(1, mem.aiTactics.lowGoal.tries);
    const loftRate = mem.aiTactics.loftGoal.goals / Math.max(1, mem.aiTactics.loftGoal.tries);
    mem.weights.loftPref = clamp(1.0 + (loftRate - lowRate) * 0.65, 0.78, 1.32);

    const topRate = mem.aiTactics.topFlank.goals / Math.max(1, mem.aiTactics.topFlank.tries);
    const botRate = mem.aiTactics.botFlank.goals / Math.max(1, mem.aiTactics.botFlank.tries);
    mem.weights.wingBias = clamp((botRate - topRate) * 0.6, -0.35, 0.35);

    const mp = Math.max(1, mem.matchesPlayed);
    const avgConceded = mem.humanGoals / mp;
    const avgScored = mem.aiGoals / mp;
    // Si el humano convierte muchos goles por partido, subir prioridad defensiva; si la IA anota poco, subir agresividad
    mem.weights.defense = clamp(0.95 + (avgConceded - 1.4) * 0.16, 0.82, 1.48);
    mem.weights.aggression = clamp(1.0 + (1.8 - avgScored) * 0.10, 0.80, 1.32);
  }

  /**
   * Registra cada disparo completado en partidas 1 vs IA para que la IA aprenda
   * tendencias reales del usuario y qué tácticas propias convierten más goles.
   */
  function recordShotOutcome(st, tr, outcome) {
    if (!st || st.mode !== "ai" || !tr) return;
    const mem = loadMemory();
    const aiTeam = st.aiTeam;
    const humanTeam = 1 - aiTeam;
    mem.shotsObserved = (mem.shotsObserved || 0) + 1;

    const isGoal = !!(outcome && outcome.kind === "goal");
    const aiGoalSide = st.teamSides[aiTeam] === -1 ? "left" : "right";
    const humanGoalSide = st.teamSides[humanTeam] === -1 ? "left" : "right";

    if (tr.shooterTeam === humanTeam) {
      // Aprender zonas y palos desde donde ataca / anota el humano
      const zZone = zone3FromY(tr.ballStartY);
      const pZone = post3FromGoalY(st.ball ? st.ball.y : C.CENTER_Y);
      if (isGoal && tr.goalSide === aiGoalSide) {
        mem.humanGoalZones[zZone] = Math.min(50, (mem.humanGoalZones[zZone] || 1) + 1.5);
        mem.humanTargetPosts[pZone] = Math.min(50, (mem.humanTargetPosts[pZone] || 1) + 1.6);
        if (tr.shotType === "penalty" || tr.shotType === "shootout_penalty") {
          mem.humanPenaltyPosts[pZone] = Math.min(40, (mem.humanPenaltyPosts[pZone] || 1) + 2.0);
        }
      } else if (tr.shotType === "penalty" || tr.shotType === "shootout_penalty") {
        mem.humanPenaltyPosts[pZone] = Math.min(40, (mem.humanPenaltyPosts[pZone] || 1) + 0.9);
      } else if (tr.ballMoved && Math.abs(st.ball.x - (st.teamSides[aiTeam] === -1 ? 0 : C.PITCH_W)) < 20) {
        mem.humanTargetPosts[pZone] = Math.min(50, (mem.humanTargetPosts[pZone] || 1) + 0.35);
      }
    } else if (tr.shooterTeam === aiTeam) {
      // Aprender qué tipo de tiros de la IA resultan más efectivos contra este humano
      const scoredByAi = isGoal && tr.goalSide === humanGoalSide;
      const inOppHalf = BG.Rules.isInOpponentHalf(tr.ballStartX, aiTeam, st.teamSides);
      if (tr.shotType === "penalty" || tr.shotType === "shootout_penalty") {
        const key = (st.ball && st.ball.y < C.CENTER_Y) ? "penTop" : "penBot";
        mem.aiTactics[key].tries = Math.min(60, mem.aiTactics[key].tries + 1);
        if (scoredByAi) mem.aiTactics[key].goals = Math.min(60, mem.aiTactics[key].goals + 1);
      } else if (inOppHalf && tr.ballMoved) {
        const loftKey = tr.maxHeightZ > 1.35 ? "loftGoal" : "lowGoal";
        mem.aiTactics[loftKey].tries = Math.min(80, mem.aiTactics[loftKey].tries + 1);
        if (scoredByAi) mem.aiTactics[loftKey].goals = Math.min(80, mem.aiTactics[loftKey].goals + 1);

        const flankKey = zone3FromY(tr.ballStartY) === "top" ? "topFlank" : zone3FromY(tr.ballStartY) === "bottom" ? "botFlank" : "midFlank";
        mem.aiTactics[flankKey].tries = Math.min(80, mem.aiTactics[flankKey].tries + 1);
        if (scoredByAi) mem.aiTactics[flankKey].goals = Math.min(80, mem.aiTactics[flankKey].goals + 1);
      }
    }

    recalibrateMemoryWeights(mem);
    saveMemory(mem);
  }

  function recordMatchFinished(st) {
    if (!st || st.mode !== "ai" || st._aiMatchRecorded) return;
    st._aiMatchRecorded = true;
    const mem = loadMemory();
    const aiTeam = st.aiTeam;
    const humanTeam = 1 - aiTeam;
    const sAi = st.teams[aiTeam].score || 0;
    const sHu = st.teams[humanTeam].score || 0;

    mem.matchesPlayed = (mem.matchesPlayed || 0) + 1;
    mem.aiGoals = (mem.aiGoals || 0) + sAi;
    mem.humanGoals = (mem.humanGoals || 0) + sHu;
    if (sAi > sHu) mem.aiWins++;
    else if (sAi < sHu) mem.aiLosses++;
    else mem.draws++;

    recalibrateMemoryWeights(mem);
    saveMemory(mem, true);
  }

  function getActiveWeights(cfg) {
    if (!cfg.useMemory) {
      return { aggression: 1.0, defense: 1.0, loftPref: 1.0, wingBias: 0.0, mem: null, adapt: 0 };
    }
    const mem = loadMemory();
    const adapt = Math.min(1, (mem.matchesPlayed * 3 + mem.shotsObserved * 0.04) / 24) * cfg.memoryWeight;
    const blend = (v, neutral) => neutral + (v - neutral) * adapt;
    return {
      aggression: blend(mem.weights.aggression, 1.0),
      defense: blend(mem.weights.defense, 1.0),
      loftPref: blend(mem.weights.loftPref, 1.0),
      wingBias: blend(mem.weights.wingBias, 0.0),
      mem,
      adapt,
    };
  }

  // ==================== UTILIDADES GEOMÉTRICAS Y FÍSICA HEADLESS ====================

  function isAiTurn(st) {
    if (st.mode !== "ai") return false;
    if (st.phase === "FULL_TIME" || st.phase === "RESOLVING") return false;
    if (st.phase === "TOSS" && st.toss && (st.toss.step === "call" || st.toss.step === "flipping" || st.toss.step === "result_pause")) return false;
    return st.phaseTeam === st.aiTeam;
  }

  function pathHitsRival(buttons, aiTeam, x1, y1, x2, y2, shooterR, margin, extend) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = hypot(dx, dy);
    if (dist < 1e-4) return false;
    const ex = x2 + (dx / dist) * (extend || 0);
    const ey = y2 + (dy / dist) * (extend || 0);
    const sdx = ex - x1;
    const sdy = ey - y1;
    const lenSq = sdx * sdx + sdy * sdy;
    const m = margin !== undefined ? margin : 1.0;

    for (let i = 0; i < buttons.length; i++) {
      const b = buttons[i];
      if (b.expelled || b.team === aiTeam) continue;
      const t = clamp(((b.x - x1) * sdx + (b.y - y1) * sdy) / lenSq, 0, 1);
      const rx = b.x - (x1 + t * sdx);
      const ry = b.y - (y1 + t * sdy);
      const lim = b.r + shooterR + m;
      if (rx * rx + ry * ry < lim * lim) return true;
    }
    return false;
  }

  function pathHitsOwnTeammate(buttons, aiTeam, selfId, x1, y1, x2, y2, shooterR) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-5) return false;
    for (let i = 0; i < buttons.length; i++) {
      const b = buttons[i];
      if (b.expelled || b.team !== aiTeam || b.id === selfId) continue;
      const t = clamp(((b.x - x1) * dx + (b.y - y1) * dy) / lenSq, 0.05, 0.96);
      const rx = b.x - (x1 + t * dx);
      const ry = b.y - (y1 + t * dy);
      const lim = b.r + shooterR + 0.35;
      if (rx * rx + ry * ry < lim * lim) return true;
    }
    return false;
  }

  function analyzeBallLineObstacles(buttons, teamFor, bx, by, gx, gy) {
    const dx = gx - bx;
    const dy = gy - by;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-5) return { count: 0, maxH: 0 };
    let count = 0;
    let maxH = 0;
    for (let i = 0; i < buttons.length; i++) {
      const b = buttons[i];
      if (b.expelled || b.team === teamFor) continue;
      const t = clamp(((b.x - bx) * dx + (b.y - by) * dy) / lenSq, 0.04, 0.99);
      const rx = b.x - (bx + t * dx);
      const ry = b.y - (by + t * dy);
      const lim = b.r + C.BALL_R + 0.9;
      if (rx * rx + ry * ry < lim * lim) {
        count++;
        if (b.phys.heightZ > maxH) maxH = b.phys.heightZ;
      }
    }
    return { count, maxH };
  }

  /**
   * Estima el peligro inmediato que tendrá un equipo (attackerTeam) sobre el arco rival
   * dada una configuración de botones y pelota en el tablero (evaluación 2-ply rápida).
   */
  function evaluateBoardThreat(buttons, ballX, ballY, attackerTeam, teamSides) {
    const attSide = teamSides[attackerTeam];
    const targetGoalX = attSide === -1 ? C.PITCH_W : 0;
    const inOppHalf = attSide === -1 ? ballX > C.CENTER_X : ballX < C.CENTER_X;
    if (!inOppHalf) {
      // En campo propio no puede hacer gol directo, pero igual conviene valorar qué tan cerca está de cruzar
      const distHalf = Math.abs(ballX - C.CENTER_X);
      return Math.max(0, 28 - distHalf * 0.45);
    }

    const goalDist = hypot(targetGoalX - ballX, C.CENTER_Y - ballY);
    const baseDanger = clamp(150 - goalDist * 1.15, 25, 135);
    let bestThreat = 0;

    for (const b of buttons) {
      if (b.expelled || b.team !== attackerTeam || b.isGK) continue;
      const dBall = hypot(ballX - b.x, ballY - b.y);
      if (dBall > 52) continue;

      // Dirección hacia el punto del arco más despejado (3 muestras rápidas)
      const gdx = targetGoalX - ballX;
      const gdy = C.CENTER_Y - ballY;
      const gd = hypot(gdx, gdy) || 1;
      const align = ((ballX - b.x) * (gdx / gd) + (ballY - b.y) * (gdy / gd)) / (dBall || 1);
      if (align < 0.25) continue;

      const blockedPath = pathHitsRival(buttons, attackerTeam, b.x, b.y, ballX, ballY, b.r, 0.4, 0);
      if (blockedPath) continue;

      // Chequear si hay defensores tapando la línea al arco (3 alturas: palo arriba, centro, palo abajo)
      let minObs = 99;
      for (const gy of [C.GOAL_Y1 + 3.2, C.CENTER_Y, C.GOAL_Y2 - 3.2]) {
        const obs = analyzeBallLineObstacles(buttons, attackerTeam, ballX, ballY, targetGoalX, gy).count;
        if (obs < minObs) minObs = obs;
      }

      const laneFactor = minObs === 0 ? 1.35 : minObs === 1 ? 0.72 : 0.36;
      const distFactor = clamp(1.18 - dBall * 0.016, 0.35, 1.15);
      const threat = baseDanger * align * laneFactor * distFactor;
      if (threat > bestThreat) bestThreat = threat;
    }
    return bestThreat;
  }

  /**
   * Simulación física en arco vacío (SIN ver dónde se paró el golero rival)
   * para encontrar el ángulo exacto de remate que envía la pelota hacia targetY
   * dentro de los 3 palos y debajo del travesaño.
   */
  function solvePenaltyShotWithoutGK(st, btn, oppGoalX, targetY, preferredPower) {
    const targetGoalSide = oppGoalX === 0 ? "left" : "right";
    const baseDirectAng = Math.atan2(st.ball.y - btn.y, st.ball.x - btn.x);
    const evalOne = (angleRad, pow, dt) => {
      const shooter = {
        id: btn.id,
        team: btn.team,
        slot: btn.slot,
        isGK: btn.isGK,
        r: btn.r,
        x: btn.x,
        y: btn.y,
        vx: 0,
        vy: 0,
        yellowCards: btn.yellowCards || 0,
        expelled: false,
        phys: btn.phys,
        attrs: btn.attrs,
      };
      const simButtons = [shooter];
      const simBall = BG.Physics.createBall(st.ball.x, st.ball.y);
      const tracker = BG.Physics.createShotTracker(shooter, simButtons, simBall, st.aiTeam);
      tracker.shotType = "penalty";
      const p = clamp(pow, 0.50, 0.96);
      const speed = shooter.phys.maxLaunchSpeed * (0.14 + 0.86 * Math.pow(p, 1.08));
      shooter.vx = Math.cos(angleRad) * speed;
      shooter.vy = Math.sin(angleRad) * speed;
      shooter._shotPower01 = p;
      const maxSteps = Math.round(2.4 / dt);
      for (let step = 0; step < maxSteps; step++) {
        BG.Physics.stepSub(simButtons, simBall, tracker, dt);
        if (tracker.goalSide || tracker.outSide) break;
        if (step > 8 && (step & 3) === 0 && BG.Physics.isEverythingStopped(simButtons, simBall)) break;
      }
      const scored = tracker.goalSide === targetGoalSide;
      const errY = Math.abs(simBall.y - targetY);
      return { scored, errY, angleRad, power: p, ballY: simBall.y };
    };

    const powersToTry = [clamp(preferredPower || 0.78, 0.58, 0.92), 0.70, 0.85, 0.62];
    let best = null;
    for (const pow of powersToTry) {
      // Barrido grueso (±0.28 rad) buscando impacto limpio dentro de los 3 palos
      let coarseBest = null;
      for (let i = -18; i <= 18; i++) {
        const ang = baseDirectAng + i * 0.0155;
        const r = evalOne(ang, pow, 1 / 120);
        if (r.scored && (!coarseBest || r.errY < coarseBest.errY)) {
          coarseBest = r;
        }
      }
      if (coarseBest) {
        // Refinamiento fino a paso exacto de física real (1/240s)
        let fineBest = evalOne(coarseBest.angleRad, pow, C.FIXED_DT);
        for (let j = -10; j <= 10; j++) {
          const ang = coarseBest.angleRad + j * 0.0022;
          const r = evalOne(ang, pow, C.FIXED_DT);
          if (r.scored && (!fineBest || !fineBest.scored || r.errY < fineBest.errY)) {
            fineBest = r;
          }
        }
        if (fineBest && fineBest.scored) {
          if (!best || fineBest.errY < best.errY) best = fineBest;
          if (best.errY < 0.75) break;
        }
      }
    }
    return best;
  }

  /**
   * Simulación física determinista en memoria de un disparo candidato usando el MISMO motor BG.Physics.stepSub.
   * No toca el estado real del partido ni el DOM.
   */
  function simulateCandidateShot(st, btnId, angleRad, power01, dtSim) {
    const aiTeam = st.aiTeam;
    const srcBtns = st.buttons;
    const nBtns = srcBtns.length;
    const simButtons = new Array(nBtns);
    let shooter = null;
    for (let i = 0; i < nBtns; i++) {
      const b = srcBtns[i];
      const clone = {
        id: b.id,
        team: b.team,
        slot: b.slot,
        isGK: b.isGK,
        r: b.r,
        x: b.x,
        y: b.y,
        vx: 0,
        vy: 0,
        yellowCards: b.yellowCards || 0,
        expelled: b.expelled,
        phys: b.phys,
        attrs: b.attrs,
      };
      simButtons[i] = clone;
      if (clone.id === btnId) shooter = clone;
    }
    if (!shooter || shooter.expelled) return null;

    const simBall = BG.Physics.createBall(st.ball.x, st.ball.y);
    const tracker = BG.Physics.createShotTracker(shooter, simButtons, simBall, aiTeam);
    if (st.currentShotType === "corner" || st.currentShotType === "throwin" || st.currentShotType === "freekick") {
      tracker.startPos[shooter.id] = {
        x: clamp(shooter.x, shooter.r + 0.5, C.PITCH_W - shooter.r - 0.5),
        y: clamp(shooter.y, shooter.r + 0.5, C.PITCH_H - shooter.r - 0.5),
      };
    }
    tracker.wasThrowIn = st.currentShotIsThrowIn;
    tracker.shotType = st.currentShotType;

    // Impulso exacto en el ángulo central (sin sesgo artificial de semilla; el margen de dispersión se verifica aparte)
    const p = clamp(power01, 0.05, 1.0);
    const speed = shooter.phys.maxLaunchSpeed * (0.14 + 0.86 * Math.pow(p, 1.08));
    shooter.vx = Math.cos(angleRad) * speed;
    shooter.vy = Math.sin(angleRad) * speed;
    shooter._shotPower01 = p;

    const dt = dtSim || 1 / 90;
    const maxSteps = Math.round(2.5 / dt);
    for (let step = 0; step < maxSteps; step++) {
      BG.Physics.stepSub(simButtons, simBall, tracker, dt);
      if (tracker.goalSide || tracker.outSide) break;
      if (step > 8 && (step & 3) === 0 && BG.Physics.isEverythingStopped(simButtons, simBall)) break;
    }

    const foul = BG.Physics.evaluateFoul(simButtons, tracker);
    return { simButtons, simBall, tracker, foul, shooter, power01: p };
  }

  /**
   * Verifica la disciplina del tiro elegido probando los dos bordes extremos de dispersión
   * ('limado' + jitter + margen). Evita que un leve desvío físico convierta un tiro limpio en roja.
   */
  function isCandidateDisciplineSafe(st, cand, cfg) {
    const aiTeam = st.aiTeam;
    const side = st.teamSides[aiTeam];
    const btn = st.buttons.find((b) => b.id === cand.btnId && !b.expelled);
    if (!btn) return false;

    const alreadyYellow = (btn.yellowCards || 0) >= 1;
    const teamReds = (st.teams[aiTeam] && st.teams[aiTeam].reds) || 0;
    const p = clamp(cand.power, 0.05, 1.0);
    const worstScatter = btn.phys.scatterRad * (0.35 + 0.65 * p) + (cfg.aimJitter || 0) + 0.014;
    const checkAngles = [cand.angle - worstScatter, cand.angle + worstScatter, cand.angle];

    for (let i = 0; i < checkAngles.length; i++) {
      const sim = simulateCandidateShot(st, cand.btnId, checkAngles[i], p, 1 / 100);
      if (!sim) return false;
      const f = sim.foul;
      if (f && f.foul) {
        // Rechazar cualquier posibilidad de roja directa, 2da amarilla o penal
        if (f.card === "red" || alreadyYellow) return false;
        const cPos = f.contactPos || f.victimStart || { x: sim.tracker.ballStartX, y: sim.tracker.ballStartY };
        if (BG.Rules.isInsidePenaltyArea(cPos.x, cPos.y, side, 0.5)) return false;
        // También evitar amarillas evitables en tiros fuertes o si ya hay expulsados
        if (p > 0.48 || teamReds >= 1 || cfg.lvl >= 3) return false;
      }
      // Si ya está amonestado, ni siquiera arriesgar golpear a un rival antes de la pelota
      if (alreadyYellow && sim.tracker.shooterTouchedRivalBeforeBall) return false;
    }
    return true;
  }

  /**
   * Genera una jugada táctica 100% limpia y sin riesgo de falta cuando la pelota está rodeada de rivales
   * (acomodarse detrás de la pelota o cerrar el carril de tiro hacia el arco propio a potencia controlada).
   */
  function findGuaranteedSafeMove(st, eligible, cfg) {
    const aiTeam = st.aiTeam;
    const side = st.teamSides[aiTeam];
    const oppGoalX = side === -1 ? C.PITCH_W : 0;
    const ownGoalX = side === -1 ? 0 : C.PITCH_W;
    const ballInOwnHalf = !BG.Rules.isInOpponentHalf(st.ball.x, aiTeam, st.teamSides);

    // Objetivo táctico ideal: si defienden, cerrar el arco; si atacan, perfilarse detrás de la pelota
    const anchorX = ballInOwnHalf
      ? st.ball.x * 0.55 + ownGoalX * 0.45
      : clamp(st.ball.x - (side === -1 ? 10 : -10), 8, C.PITCH_W - 8);
    const anchorY = ballInOwnHalf ? st.ball.y * 0.6 + C.CENTER_Y * 0.4 : st.ball.y;

    const fieldBtns = eligible
      .filter((b) => !b.isGK)
      .sort((a, b) => hypot(a.x - anchorX, a.y - anchorY) - hypot(b.x - anchorX, b.y - anchorY));
    const pool = fieldBtns.length > 0 ? fieldBtns.slice(0, 5) : eligible.slice(0, 2);

    let bestSafe = null;
    let bestSafeScore = -1e9;
    const dirs = [0, 0.6, -0.6, 1.25, -1.25, 2.0, -2.0, Math.PI];

    for (const b of pool) {
      const baseAng = Math.atan2(anchorY - b.y, anchorX - b.x);
      for (const dOff of dirs) {
        const ang = baseAng + dOff;
        const pow = 0.24;
        const cand = { btnId: b.id, angle: ang, power: pow, isPos: true };
        const sim = simulateCandidateShot(st, b.id, ang, pow, 1 / 100);
        if (!sim) continue;
        if ((sim.foul && sim.foul.foul) || sim.tracker.shooterTouchedRivalBeforeBall) continue;
        if (sim.tracker.goalSide === (side === -1 ? "left" : "right")) continue;
        if (!isCandidateDisciplineSafe(st, cand, cfg)) continue;

        const movedDist = hypot(sim.shooter.x - anchorX, sim.shooter.y - anchorY);
        const sc = -movedDist - (sim.tracker.exitedButtons && sim.tracker.exitedButtons.has(b.id) ? 80 : 0);
        if (sc > bestSafeScore) {
          bestSafeScore = sc;
          bestSafe = cand;
        }
      }
      if (bestSafe && bestSafeScore > -28) break;
    }
    return bestSafe;
  }

  /**
   * Evalúa el resultado físico exacto de una jugada simulada para la IA.
   */
  function scoreSimulatedOutcome(st, sim, cfg, aw, isPositioningMove) {
    const aiTeam = st.aiTeam;
    const humanTeam = 1 - aiTeam;
    const side = st.teamSides[aiTeam];
    const oppGoalSide = side === -1 ? "right" : "left";
    const ownGoalSide = side === -1 ? "left" : "right";
    const oppGoalX = side === -1 ? C.PITCH_W : 0;
    const ownGoalX = side === -1 ? 0 : C.PITCH_W;
    const isThrowIn = st.currentShotIsThrowIn || st.currentShotType === "throwin";
    const isPenalty = st.currentShotType === "penalty" || st.currentShotType === "shootout_penalty";
    const canScoreNow = isPenalty || BG.Rules.isInOpponentHalf(st.ball.x, aiTeam, st.teamSides);

    const tr = sim.tracker;
    const ball = sim.simBall;
    const foul = sim.foul;
    const alreadyYellow = (sim.shooter.yellowCards || 0) >= 1;
    const teamReds = (st.teams[aiTeam] && st.teams[aiTeam].reds) || 0;
    const discMult = 1.0 + teamReds * 0.45;

    // 1. Falta cometida por la IA -> castigo severo (especialmente roja, 2da amarilla o penal)
    if (foul && foul.foul) {
      const cPos = foul.contactPos || foul.victimStart || { x: tr.ballStartX, y: tr.ballStartY };
      const inOwnBox = BG.Rules.isInsidePenaltyArea(cPos.x, cPos.y, side, 0.5);
      const isRedOutcome = foul.card === "red" || (foul.card === "yellow" && alreadyYellow);
      let pen = isRedOutcome ? -7800 : foul.card === "yellow" ? -3900 : -2600;
      if (inOwnBox) pen -= 4500; // ¡Jamás regalar un penal!
      return pen * discMult;
    }

    // 1b. Juego limpio: evitar tiros temerarios que chocan primero a un rival (un leve desvío del limado lo vuelve roja!)
    let recklessPenalty = 0;
    if (tr.shooterTouchedRivalBeforeBall) {
      const highPow = (sim.power01 || 0.5) > 0.62;
      recklessPenalty = (alreadyYellow ? -3600 : highPow ? -2400 : -1500) * discMult;
    }

    // 2. Gol convertido
    if (tr.goalSide) {
      if (tr.goalSide === ownGoalSide) {
        return -9500; // ¡Nunca gol en contra!
      }
      if (tr.goalSide === oppGoalSide) {
        if (isThrowIn) return -420; // Gol directo de lateral no vale -> saque de arco rival
        if (!tr.shooterCleanlyTouchedBall) return -420; // Si el ejecutante no tocó la pelota (empujó a otro jugador), NO vale gol
        if (!canScoreNow) return -320; // Gol desde campo propio no vale -> saque de arco rival
        // ¡GOL VÁLIDO VERIFICADO POR FÍSICA REAL!
        let goalScore = 5200;
        // Preferir entrar bien dentro de los palos (margen de seguridad contra el limado real)
        const marginTop = ball.y - C.GOAL_Y1;
        const marginBot = C.GOAL_Y2 - ball.y;
        const postMargin = Math.min(marginTop, marginBot);
        goalScore += clamp(postMargin * 38, -220, 260);
        // Preferir tiros bajo el travesaño con margen cómodo
        const barMargin = C.GOAL_CROSSBAR_Z - ball.z;
        goalScore += clamp(barMargin * 25, -180, 120);
        // Preferencia aprendida por Memoria Táctica (tiros rasos vs elevados)
        const isLofted = tr.maxHeightZ > 1.35;
        goalScore += isLofted ? (aw.loftPref - 1.0) * 160 : (1.0 - aw.loftPref) * 120;
        // En penales, preferir el palo que históricamente rindió mejor contra el humano
        if (isPenalty && aw.mem && aw.adapt > 0.05) {
          const topR = aw.mem.aiTactics.penTop.goals / Math.max(1, aw.mem.aiTactics.penTop.tries);
          const botR = aw.mem.aiTactics.penBot.goals / Math.max(1, aw.mem.aiTactics.penBot.tries);
          goalScore += (ball.y < C.CENTER_Y ? (topR - botR) : (botR - topR)) * 180 * aw.adapt;
        }
        return goalScore + recklessPenalty;
      }
    }

    // 3. Mano (pelota encima/debajo de botón)
    if (ball.handballType && !isThrowIn && ball.restingOnButtonId) {
      const ownerBtn = sim.simButtons.find((b) => b.id === ball.restingOnButtonId);
      if (ownerBtn) {
        const inAiBox = BG.Rules.isInsidePenaltyArea(ball.x, ball.y, side, 0.5);
        const inHuBox = BG.Rules.isInsidePenaltyArea(ball.x, ball.y, -side, 0.5);
        if (ownerBtn.team === aiTeam) {
          return inAiBox ? -4200 : -1500;
        } else {
          // ¡Provocó mano rival!
          return inHuBox ? 2200 : 620;
        }
      }
    }

    // 4. Pelota salió de la cancha
    if (tr.outSide) {
      const isLeftEnd = tr.outSide === "left";
      const isRightEnd = tr.outSide === "right";
      if (isLeftEnd || isRightEnd) {
        const endSide = isLeftEnd ? -1 : 1;
        const lastAi = tr.lastTouchTeam === aiTeam;
        if (endSide === side) {
          // Fondo propio: JAMÁS regalar un córner pateando hacia el propio fondo (especialmente en saque de arco!)
          const isGkShot = st.currentShotType === "goalkick";
          return lastAi ? (isGkShot ? -3800 : -2400) : 120;
        } else {
          // Fondo rival: si rebotó en rival -> córner a favor de la IA; si la tiró afuera la IA -> saque de arco rival
          const outPen = st.currentShotType === "corner"
            ? -1150
            : st.currentShotType === "throwin"
            ? -950
            : -240;
          let s = lastAi ? outPen : 280;
          if (tr.overCrossbar) s -= 140;
          return s;
        }
      } else {
        // Banda lateral
        const lastAi = tr.lastTouchTeam === aiTeam;
        const prog = (ball.x - tr.ballStartX) * (side === -1 ? 1 : -1);
        if (st.currentShotType === "throwin" && lastAi) {
          // Jamás regalar un lateral rival tirando la pelota directo afuera en un saque de banda propio
          return -1650;
        }
        if (st.currentShotType === "corner" && lastAi) {
          // Jamás desperdiciar un córner tirando la pelota directo por la banda lateral
          return -1350;
        }
        return lastAi ? (-220 + prog * 0.6) : (160 + prog * 0.9);
      }
    }

    // 5. La pelota sigue en juego: evaluar avance, preparación de ataque y peligro defensivo 2-ply
    let score = recklessPenalty;

    if (!tr.ballMoved && !isPositioningMove) {
      // Falló al golpear la pelota cuando intentaba patear
      score -= 320;
    }

    // Progreso territorial de la pelota hacia el arco rival
    const progressX = (ball.x - st.ball.x) * (side === -1 ? 1 : -1);
    const ballInOppHalf = BG.Rules.isInOpponentHalf(ball.x, aiTeam, st.teamSides);
    const distToOppGoal = hypot(oppGoalX - ball.x, C.CENTER_Y - ball.y);
    const distToOwnGoal = hypot(ownGoalX - ball.x, C.CENTER_Y - ball.y);

    score += progressX * 2.1 * aw.aggression;
    score += (165 - distToOppGoal) * 1.45 * aw.aggression;
    if (ballInOppHalf) score += 135 * aw.aggression;
    if (distToOwnGoal < 30) score -= (30 - distToOwnGoal) * 6.5 * aw.defense;

    // Evitar dejar la pelota pegada a la banda donde cuesta rematar
    const edgeMarginY = Math.min(ball.y, C.PITCH_H - ball.y);
    if (edgeMarginY < 9) score -= (9 - edgeMarginY) * 9;

    // Sesgo aprendido por banda más productiva (arriba vs abajo)
    if (Math.abs(aw.wingBias) > 0.02) {
      const yNorm = (ball.y - C.CENTER_Y) / (C.PITCH_H * 0.5); // -1..+1
      score += yNorm * aw.wingBias * 85;
    }

    // Penalizar que el golero de la IA salga muy lejos de su arco
    const simGk = sim.simButtons.find((b) => b.team === aiTeam && b.isGK && !b.expelled);
    if (simGk) {
      const gkDist = hypot(simGk.x - ownGoalX, simGk.y - C.CENTER_Y);
      if (gkDist > 18) score -= (gkDist - 18) * 6.0;
    }

    // Penalizar si el botón tirador se fue fuera de la cancha
    if (tr.exitedButtons && tr.exitedButtons.has(sim.shooter.id)) {
      score -= 85;
    }

    // Evaluación 2-ply: ¿Qué tan peligrosa queda la mesa para el HUMANO en el próximo turno?
    if (cfg.defensiveLookahead > 0) {
      const humanThreat = evaluateBoardThreat(sim.simButtons, ball.x, ball.y, humanTeam, st.teamSides);
      score -= humanThreat * 3.8 * cfg.defensiveLookahead * aw.defense;

      // ¿Qué tan bien parada queda la IA para rematar/atacar en su siguiente turno?
      const aiNextThreat = evaluateBoardThreat(sim.simButtons, ball.x, ball.y, aiTeam, st.teamSides);
      score += aiNextThreat * 2.1 * aw.aggression;
    }

    // Premio extra si un tiro al arco pasó rozando el poste (ayuda a que el refinamiento encuentre el ángulo ganador!)
    if (canScoreNow && tr.ballMoved) {
      const nearGoalX = side === -1 ? (ball.x > C.PITCH_W - 22) : (ball.x < 22);
      const nearMouthY = Math.abs(ball.y - C.CENTER_Y) < C.GOAL_W * 0.85;
      if (nearGoalX && nearMouthY) {
        score += 95;
      }
    }

    // Evaluación específica de calidad de ejecución de córner: premiar dejarla jugable para un atacante propio y castigar regalar despeje fácil
    if (st.currentShotType === "corner" && tr.ballMoved) {
      const travelDist = hypot(ball.x - st.ball.x, ball.y - st.ball.y);
      if (travelDist < 10) {
        score -= 180;
      }
      let minAiDist = 1e9;
      let minHumDist = 1e9;
      for (const sb of sim.simButtons) {
        if (sb.expelled || sb.id === sim.shooter.id) continue;
        const db = hypot(sb.x - ball.x, sb.y - ball.y);
        if (sb.team === aiTeam && !sb.isGK) {
          if (db < minAiDist) minAiDist = db;
        } else if (sb.team === humanTeam) {
          if (db < minHumDist) minHumDist = db;
        }
      }
      if (distToOppGoal < 46 && edgeMarginY >= 9) {
        if (minAiDist < 14 && minAiDist <= minHumDist + 2.0) {
          score += 170;
        } else if (minHumDist < 8.5 && minHumDist + 3.0 < minAiDist) {
          score -= 165;
        }
      }
    }

    return score;
  }

  // ==================== ACOMODAMIENTO TÁCTICO EN PELOTAS PARADAS ====================

  function arrangeAiGoalKick(st, cfg) {
    const aiTeam = st.aiTeam;
    if (BG.Rules.applyNamedFormationOrCustom) {
      BG.Rules.applyNamedFormationOrCustom(st, aiTeam, "4.3.3 Saque arco ofensivo", "4.3.3 Saque arco ofensivo");
    } else {
      BG.Rules.autoArrangeForCurrentPhase(st);
    }
    if (!st.setupContext) return;

    const side = st.teamSides[aiTeam];
    const fwdSign = side === -1 ? 1 : -1;
    const topRivals = st.buttons.filter((b) => !b.expelled && b.team !== aiTeam && b.y < C.CENTER_Y).length;
    const botRivals = st.buttons.filter((b) => !b.expelled && b.team !== aiTeam && b.y >= C.CENTER_Y).length;
    const laneY = topRivals <= botRivals ? 34 : 66;
    const defaultGoalKickX = (19 + C.PEN_W) * 0.5; // 23.5 cm (entre punto penal y borde superior del área grande)
    const ballX = side === -1 ? defaultGoalKickX : C.PITCH_W - defaultGoalKickX;
    st.ball.x = ballX;
    st.ball.y = cfg.lvl >= 2 ? laneY : C.CENTER_Y;

    const isGkSave = !!st.setupContext.isGkSave;
    const field = st.buttons.filter((b) => b.team === aiTeam && !b.expelled && !b.isGK);
    let kicker =
      (st.setupContext.gkId ? st.buttons.find((b) => b.id === st.setupContext.gkId && !b.expelled) : null) ||
      st.buttons.find((b) => b.team === aiTeam && b.isGK && !b.expelled);
    if (!isGkSave && cfg.lvl >= 2 && field.length > 0) {
      field.sort(
        (a, b) =>
          (b.attrs.velocidad + b.attrs.dureza * 0.7 + b.attrs.peso * 0.5 + b.attrs.pulido) -
          (a.attrs.velocidad + a.attrs.dureza * 0.7 + a.attrs.peso * 0.5 + a.attrs.pulido)
      );
      kicker = field[0];
    }
    if (kicker) {
      const dist = kicker.r + C.BALL_R + 2.8;
      kicker.x = side === -1
        ? Math.max(kicker.r + 0.8, st.ball.x - dist)
        : Math.min(C.PITCH_W - kicker.r - 0.8, st.ball.x + dist);
      kicker.y = st.ball.y;
      if (isGkSave) {
        const minBoxX = side === -1 ? kicker.r + 0.3 : C.PITCH_W - C.PEN_W + kicker.r + 0.3;
        const maxBoxX = side === -1 ? C.PEN_W - kicker.r - 0.3 : C.PITCH_W - kicker.r - 0.3;
        kicker.x = clamp(kicker.x, minBoxX, maxBoxX);
        kicker.y = clamp(kicker.y, C.PEN_Y1 + kicker.r + 0.3, C.PEN_Y2 - kicker.r - 0.3);
        st.setupContext.gkId = kicker.id;
      }
      st.setupContext.takerId = kicker.id;
      st._aiGoalKickTakerId = kicker.id;
    }

    // Despejar el pasillo de salida del saque de arco para que NINGÚN compañero bloquee la pelota
    // ni provoque rebotes hacia atrás contra el propio arco / línea de fondo
    const ownBtns = st.buttons.filter((b) => b.team === aiTeam && !b.expelled && (!kicker || b.id !== kicker.id));
    for (const mate of ownBtns) {
      if (mate.isGK) {
        // Dejar al arquero seguro en el arco, nunca en la trayectoria del saque
        mate.x = side === -1 ? 0.8 : C.PITCH_W - 0.8;
        mate.y = C.CENTER_Y;
        continue;
      }
      const dxFromBall = (mate.x - st.ball.x) * fwdSign;
      const dyFromBall = mate.y - st.ball.y;
      const tooCloseToKick = hypot(mate.x - st.ball.x, mate.y - st.ball.y) < mate.r + 8.5;
      const inFrontCorridor = dxFromBall > -5 && dxFromBall < 28 && Math.abs(dyFromBall) < mate.r + 7.5;
      if (tooCloseToKick || inFrontCorridor) {
        // Apartar al compañero hacia adelante y fuera de la línea directa de salida
        const shiftDir = dyFromBall >= 0 ? 1 : -1;
        mate.x = clamp(st.ball.x + fwdSign * Math.max(30, dxFromBall + 12), mate.r + 2, C.PITCH_W - mate.r - 2);
        mate.y = clamp(st.ball.y + shiftDir * Math.max(12, Math.abs(dyFromBall) + 6), mate.r + 3, C.PITCH_H - mate.r - 3);
      }
    }
    BG.Physics.clampButtonsInsidePitch(st.buttons, st.teamSides);
  }

  function arrangeAiKickoffTaker(st, cfg) {
    if (!st.setupContext) return;
    const aiTeam = st.aiTeam;
    const side = st.teamSides[aiTeam];
    const fwdSign = side === -1 ? 1 : -1;
    const taker =
      st.buttons.find((b) => b.id === st.setupContext.takerId && !b.expelled) ||
      st.buttons.find((b) => b.team === aiTeam && !b.expelled && !b.isGK);
    if (!taker) return;

    const targetX = C.CENTER_X + fwdSign * 46;
    const lanesY = [20, 32, 50, 68, 80];
    let bestTarget = { x: targetX, y: 32, px: C.CENTER_X - fwdSign * (taker.r + 4.5), py: C.CENTER_Y };
    let bestScore = -1e9;

    for (const ty of lanesY) {
      const dx = targetX - C.CENTER_X;
      const dy = ty - C.CENTER_Y;
      const d = hypot(dx, dy) || 1;
      const ux = dx / d;
      const uy = dy / d;
      const dist = taker.r + C.BALL_R + 3.8;
      const px = clamp(C.CENTER_X - ux * dist, taker.r + 1, C.PITCH_W - taker.r - 1);
      const py = clamp(C.CENTER_Y - uy * dist, taker.r + 1, C.PITCH_H - taker.r - 1);

      const hitsMatePath = pathHitsOwnTeammate(st.buttons, aiTeam, taker.id, px, py, targetX, ty, taker.r * 0.85);
      const hitsRivalPath = pathHitsRival(st.buttons, aiTeam, px, py, C.CENTER_X, C.CENTER_Y, taker.r, 1.2, 1.5);
      const ballObs = analyzeBallLineObstacles(st.buttons, aiTeam, C.CENTER_X, C.CENTER_Y, targetX, ty).count;
      const mateBallObs = pathHitsOwnTeammate(st.buttons, aiTeam, taker.id, C.CENTER_X, C.CENTER_Y, targetX, ty, C.BALL_R + 1.0);
      const wingBonus = Math.abs(ty - C.CENTER_Y) >= 12 ? 20 : 0;
      const score = wingBonus - (hitsMatePath ? 260 : 0) - (mateBallObs ? 220 : 0) - (hitsRivalPath ? 300 : 0) - ballObs * 45 + Math.random() * 3;
      if (score > bestScore) {
        bestScore = score;
        bestTarget = { x: targetX, y: ty, px, py };
      }
    }

    taker.x = bestTarget.px;
    taker.y = bestTarget.py;
    st.setupContext.takerId = taker.id;
    st._aiPlannedTarget = { type: "kickoff", x: bestTarget.x, y: bestTarget.y };
  }

  function arrangeAiThrowInTaker(st, cfg) {
    if (!st.setupContext) return;
    const aiTeam = st.aiTeam;
    const side = st.teamSides[aiTeam];
    const fwdSign = side === -1 ? 1 : -1;
    const fromTop = st.setupContext.sideEdge === "top";
    const inSign = fromTop ? 1 : -1;

    const taker =
      st.buttons.find((b) => b.id === st.setupContext.takerId && !b.expelled) ||
      st.buttons.find((b) => b.team === aiTeam && !b.expelled && !b.isGK);
    if (!taker) return;

    const oppGoalX = side === -1 ? C.PITCH_W : 0;
    const distToOppEnd = Math.abs(oppGoalX - st.ball.x);
    const nearOppGoal = distToOppEnd < 52;

    const candidates = [];
    const mates = st.buttons.filter((m) => !m.expelled && m.team === aiTeam && !m.isGK && m.id !== taker.id);
    for (const m of mates) {
      const ahead = (m.x - st.ball.x) * fwdSign;
      const inward = (m.y - st.ball.y) * inSign;
      if (nearOppGoal) {
        // Cerca del arco rival: buscar compañeros dentro o al borde del área (incluso levemente atrás) y bien adentro de la cancha
        if (ahead > -24 && ahead < distToOppEnd - 4 && inward > 12) {
          candidates.push({
            x: clamp(m.x + fwdSign * 2.5, 14, C.PITCH_W - 14),
            y: clamp(m.y, 18, C.PITCH_H - 18),
            bonus: 56,
          });
        }
      } else if (ahead > 10 && inward > 10) {
        candidates.push({
          x: clamp(m.x + fwdSign * 5, 14, C.PITCH_W - 14),
          y: clamp(m.y, 18, C.PITCH_H - 18),
          bonus: 42,
        });
      }
    }

    if (nearOppGoal) {
      // Objetivos controlados hacia adentro del área / media luna para NO regalar lateral ni saque de arco rival
      const boxSpecs = [
        { x: oppGoalX - fwdSign * Math.min(24, Math.max(14, distToOppEnd * 0.72)), y: st.ball.y + inSign * 28, bonus: 44 },
        { x: oppGoalX - fwdSign * Math.min(30, Math.max(18, distToOppEnd * 0.88)), y: st.ball.y + inSign * 40, bonus: 42 },
        { x: oppGoalX - fwdSign * 34, y: C.CENTER_Y, bonus: 38 },
        { x: st.ball.x - fwdSign * 8, y: st.ball.y + inSign * 26, bonus: 32 },
        { x: oppGoalX - fwdSign * 16, y: st.ball.y + inSign * 34, bonus: 34 },
      ];
      for (const sp of boxSpecs) {
        candidates.push({
          x: clamp(sp.x, 14, C.PITCH_W - 14),
          y: clamp(sp.y, 20, C.PITCH_H - 20),
          bonus: sp.bonus,
        });
      }
    } else {
      const diagSpecs = [
        { fwd: 42, inw: 28, bonus: 30 },
        { fwd: 32, inw: 38, bonus: 28 },
        { fwd: 50, inw: 24, bonus: 24 },
        { fwd: 22, inw: 44, bonus: 18 },
      ];
      for (const sp of diagSpecs) {
        const tx = clamp(st.ball.x + fwdSign * sp.fwd, 16, C.PITCH_W - 16);
        const ty = clamp(st.ball.y + inSign * sp.inw, 18, C.PITCH_H - 18);
        candidates.push({ x: tx, y: ty, bonus: sp.bonus });
      }
    }

    let best = null;
    let bestScore = -1e9;
    const dist = taker.r + C.BALL_R + 4.4;

    for (const c of candidates) {
      const dx = c.x - st.ball.x;
      const dy = c.y - st.ball.y;
      const d = hypot(dx, dy) || 1;
      const ux = dx / d;
      const uy = dy / d;

      const rawPx = st.ball.x - ux * dist;
      const rawPy = st.ball.y - uy * dist;
      const px = clamp(rawPx, -C.MARGIN_X + taker.r + 0.5, C.PITCH_W + C.MARGIN_X - taker.r - 0.5);
      const py = clamp(rawPy, -C.MARGIN_Y + taker.r + 0.5, C.PITCH_H + C.MARGIN_Y - taker.r - 0.5);

      const clampErr = hypot(px - rawPx, py - rawPy);
      const obs = analyzeBallLineObstacles(st.buttons, aiTeam, st.ball.x, st.ball.y, c.x, c.y).count;
      const hitsRival = pathHitsRival(st.buttons, aiTeam, px, py, st.ball.x, st.ball.y, taker.r, 0.8, 0);
      const fwdProgress = (c.x - st.ball.x) * fwdSign;
      const edgeSafe = Math.min(c.y, C.PITCH_H - c.y, c.x, C.PITCH_W - c.x);

      const score =
        c.bonus +
        (nearOppGoal ? Math.min(fwdProgress, 18) * 0.25 + Math.min(edgeSafe, 26) * 0.9 : fwdProgress * 0.65) -
        obs * 34 -
        (hitsRival ? 280 : 0) -
        clampErr * 18;
      if (score > bestScore) {
        bestScore = score;
        best = { x: c.x, y: c.y, px, py };
      }
    }

    if (best) {
      taker.x = best.px;
      taker.y = best.py;
      st.setupContext.takerId = taker.id;
      st._aiPlannedTarget = { type: "throwin", x: best.x, y: best.y };
    }
  }

  /**
   * Elige el mejor especialista y ángulo exacto para Penal o Tiro Libre en campo rival.
   */
  function arrangeAiPenaltyOrFreeKickShooter(st, cfg) {
    if (!st.setupContext) return;
    const isShootout = st.phase === "SHOOTOUT_SHOOTER_PLACE";
    if (!isShootout && cfg.lvl <= 1) return;
    const aiTeam = st.aiTeam;
    const defSide = -st.teamSides[aiTeam];
    const candidates = isShootout && BG.Rules.getEligibleShootoutShooters
      ? BG.Rules.getEligibleShootoutShooters(st, aiTeam).slice()
      : st.buttons.filter((b) => b.team === aiTeam && !b.expelled && !b.isGK);
    if (candidates.length === 0) return;

    const isPen = st.phase === "PENALTY_SHOOTER_PLACE" || isShootout;
    candidates.sort((a, b) => {
      // Para penal y tiros libres directos, priorizar precisión (limado), dureza/peso y ángulo de borde controlable (6..13)
      const scoreBtn = (btn) => {
        const elevIdeal = isPen
          ? (btn.attrs.angulo_borde >= 2 && btn.attrs.angulo_borde <= 11 ? 14 : 4)
          : (btn.attrs.angulo_borde >= 7 && btn.attrs.angulo_borde <= 14 ? 16 : 6);
        return (btn.attrs.dureza * 0.8 + btn.attrs.peso * 0.6) + btn.attrs.limado * 1.6 + btn.attrs.velocidad * 1.0 + elevIdeal;
      };
      return scoreBtn(b) - scoreBtn(a);
    });
    const best = candidates[0];

    const goalX = defSide === -1 ? 0 : C.PITCH_W;
    // En penales, la IA decide su palo ANTES de que el golero rival se acomode (sin hacer trampa cambiando después)
    let aimGoalY = C.CENTER_Y;
    if (isPen) {
      const zones = [
        C.GOAL_Y1 + 3.2 + Math.random() * 3.0,
        C.CENTER_Y + (Math.random() - 0.5) * 4.0,
        C.GOAL_Y2 - 6.2 + Math.random() * 3.0,
      ];
      aimGoalY = zones[Math.floor(Math.random() * zones.length)];
      st._aiPenaltyPlan = {
        targetY: aimGoalY,
        power: best.attrs.angulo_borde >= 12 ? 0.70 : 0.80,
        spread: cfg.lvl >= 4 ? 1.2 : 2.0,
      };
    } else if (cfg.lvl >= 3) {
      const oppGK = st.buttons.find((b) => b.team !== aiTeam && b.isGK && !b.expelled);
      if (oppGK) {
        aimGoalY = oppGK.y >= C.CENTER_Y ? (C.GOAL_Y1 + 3.4) : (C.GOAL_Y2 - 3.4);
      }
    }

    const dx = goalX - st.ball.x;
    const dy = aimGoalY - st.ball.y;
    const d = hypot(dx, dy) || 1;
    const dist = best.r + C.BALL_R + 2.4;
    if (isShootout && BG.Rules.selectShootoutShooter) {
      BG.Rules.selectShootoutShooter(st, best);
    }
    // Si en penal de partido la IA cambia de pateador, devolver al anterior a la posición táctica de 'best'
    if (st.phase === "PENALTY_SHOOTER_PLACE" && st.setupContext.shooterId && st.setupContext.shooterId !== best.id) {
      const prevSh = st.buttons.find((b) => b.id === st.setupContext.shooterId && !b.expelled);
      if (prevSh) {
        prevSh.x = best.x;
        prevSh.y = best.y;
      }
    }
    // En penales, dar un perfil visual sutil y legible del pateador sin forzar ángulos extremos
    const visualProfileY = isPen ? -(aimGoalY - C.CENTER_Y) * 0.08 : 0;
    best.x = clamp(st.ball.x - (dx / d) * dist, -C.MARGIN_X + best.r + 0.5, C.PITCH_W + C.MARGIN_X - best.r - 0.5);
    best.y = clamp(st.ball.y - (dy / d) * dist + visualProfileY, -C.MARGIN_Y + best.r + 0.5, C.PITCH_H + C.MARGIN_Y - best.r - 0.5);
    st.setupContext.shooterId = best.id;
  }

  /**
   * Defensa inteligente en Tiros Libres (Niveles 3-5):
   * Barrera con los 4 botones MÁS ALTOS tapando exactamente el palo cercano + golero cubriendo el palo lejano
   * (ajustado con la Memoria Táctica de a qué palo suele rematar el humano).
   */
  function arrangeAiSmartFreeKickDefense(st, cfg) {
    BG.Rules.autoArrangeForCurrentPhase(st);
    if (cfg.lvl < 3) return;
    const aiTeam = st.aiTeam;
    const side = st.teamSides[aiTeam];
    const goalX = side === -1 ? 0 : C.PITCH_W;
    const gk = st.buttons.find((b) => b.team === aiTeam && b.isGK && !b.expelled);
    const field = st.buttons.filter((b) => b.team === aiTeam && !b.isGK && !b.expelled);

    const aw = getActiveWeights(cfg);
    // Leer preferencia de palo del humano desde memoria
    let postBias = 0;
    if (aw.mem && aw.adapt > 0.05) {
      const t = aw.mem.humanTargetPosts.top || 1;
      const b = aw.mem.humanTargetPosts.bottom || 1;
      postBias = clamp(((b - t) / (b + t)) * 3.8 * aw.adapt, -3.2, 3.2);
    }

    const nearPostY = st.ball.y < C.CENTER_Y ? C.GOAL_Y1 + 2.8 : C.GOAL_Y2 - 2.8;
    const farPostY = st.ball.y < C.CENTER_Y ? C.GOAL_Y2 - 4.2 : C.GOAL_Y1 + 4.2;

    if (gk) {
      gk.x = side === -1 ? 0.2 : C.PITCH_W - 0.2;
      gk.y = clamp(farPostY + postBias * 0.65, C.GOAL_Y1 + gk.r + 0.4, C.GOAL_Y2 - gk.r - 0.4);
    }

    // Barrera compacta de 4 botones altos tapando el palo cercano + centro
    const dx = goalX - st.ball.x;
    const dy = (nearPostY * 0.65 + C.CENTER_Y * 0.35) - st.ball.y;
    const d = hypot(dx, dy) || 1;
    const ux = dx / d;
    const uy = dy / d;
    const px = -uy;
    const py = ux;
    const wallDist = Math.max(4 * C.DEDO_CM + 3.4 + C.BALL_R + 0.6, clamp(d * 0.34, 12.2, 18.0));

    const sortedTall = field.slice().sort((a, b) => (b.phys.heightZ * 2 + b.r) - (a.phys.heightZ * 2 + a.r));
    const wallCount = Math.min(cfg.lvl >= 4 ? 4 : 3, sortedTall.length);
    for (let i = 0; i < wallCount; i++) {
      const offset = (i - (wallCount - 1) / 2) * (sortedTall[i].r * 2.02);
      sortedTall[i].x = clamp(st.ball.x + ux * wallDist + px * offset, sortedTall[i].r + 0.8, C.PITCH_W - sortedTall[i].r - 0.8);
      sortedTall[i].y = clamp(st.ball.y + uy * wallDist + py * offset, sortedTall[i].r + 0.8, C.PITCH_H - sortedTall[i].r - 0.8);
    }
    // Garantizar estrictamente >= 4 dedos de distancia a la pelota para todos los defensores en tiro libre
    for (const b of st.buttons) {
      if (b.expelled || b.team !== aiTeam) continue;
      const minD = 4 * C.DEDO_CM + b.r + C.BALL_R + 0.4;
      const bx = b.x - st.ball.x;
      const by = b.y - st.ball.y;
      const bd = hypot(bx, by);
      if (bd < minD) {
        const pushX = bd > 0.05 ? bx / bd : ux;
        const pushY = bd > 0.05 ? by / bd : uy;
        let nx = clamp(st.ball.x + pushX * (minD + 0.3), b.r + 0.8, C.PITCH_W - b.r - 0.8);
        let ny = clamp(st.ball.y + pushY * (minD + 0.3), b.r + 0.8, C.PITCH_H - b.r - 0.8);
        if (hypot(nx - st.ball.x, ny - st.ball.y) < minD) {
          const toCenter = Math.atan2(C.CENTER_Y - st.ball.y, C.CENTER_X - st.ball.x);
          nx = clamp(st.ball.x + Math.cos(toCenter) * (minD + 0.5), b.r + 0.8, C.PITCH_W - b.r - 0.8);
          ny = clamp(st.ball.y + Math.sin(toCenter) * (minD + 0.5), b.r + 0.8, C.PITCH_H - b.r - 0.8);
        }
        b.x = nx;
        b.y = ny;
      }
    }
    // Preservar lanzador rival (puede estar fuera de la línea en tiros libres pegados a la banda)
    const fkShooterId = st.setupContext && st.setupContext.shooterId;
    const fkShooter = fkShooterId ? st.buttons.find((b) => b.id === fkShooterId) : null;
    const savedFkShooter = fkShooter ? { x: fkShooter.x, y: fkShooter.y } : null;
    BG.Physics.clampButtonsInsidePitch(st.buttons, st.teamSides);
    if (fkShooter && savedFkShooter) {
      fkShooter.x = savedFkShooter.x;
      fkShooter.y = savedFkShooter.y;
    }
  }

  /**
   * Defensa táctica de Córner (4 capas según el vértice desde donde patea el rival):
   * 1. Golero cubriendo centro / segundo palo.
   * 2. Escudo de boca de arco con los botones MÁS ALTOS y ANCHOS (1er palo, 2do palo y eje del área chica).
   * 3. Barrera diagonal compacta cortando la línea directa córner -> arco/punto penal (a distancia reglamentaria >= 4 dedos).
   * 4. Cierre de borde de área, marca de córner corto y 1-2 salidas de contragolpe.
   */
  function arrangeAiSmartCornerDefense(st, cfg) {
    const aiTeam = st.aiTeam;
    const side = st.teamSides[aiTeam];
    const inSign = side === -1 ? 1 : -1;
    const goalX = side === -1 ? 0 : C.PITCH_W;
    const fromTop = st.ball.y < C.CENTER_Y;
    const nearSign = fromTop ? -1 : 1; // -1 arriba (y=0), +1 abajo (y=100)
    const nearPostY = fromTop ? C.GOAL_Y1 : C.GOAL_Y2;
    const farPostY = fromTop ? C.GOAL_Y2 : C.GOAL_Y1;
    const allowInBox = !!(st.setupContext && st.setupContext.allowAttackersInBox);

    const gk = st.buttons.find((b) => b.team === aiTeam && b.isGK && !b.expelled);
    const field = st.buttons.filter((b) => b.team === aiTeam && !b.isGK && !b.expelled);

    // Ordenar defensores por envergadura física (altura + radio) para blindar primero el arco y la barrera
    const sorted = field.slice().sort((a, b) => (b.phys.heightZ * 2.2 + b.r) - (a.phys.heightZ * 2.2 + a.r));

    const placeBtn = (btn, x, y) => {
      if (!btn) return;
      btn.x = clamp(x, btn.r + 0.8, C.PITCH_W - btn.r - 0.8);
      btn.y = clamp(y, btn.r + 0.8, C.PITCH_H - btn.r - 0.8);
    };

    // Capa 1: Golero sobre la línea cubriendo centro / 2do palo (el 1er palo queda sellado por el defensor #1)
    if (gk) {
      gk.x = side === -1 ? 0.25 : C.PITCH_W - 0.25;
      gk.y = clamp(C.CENTER_Y - nearSign * (cfg.lvl >= 3 ? 2.2 : 1.0), C.GOAL_Y1 + gk.r + 0.4, C.GOAL_Y2 - gk.r - 0.4);
    }

    // Capa 2: Escudo de boca de arco (3 botones más altos)
    let idx = 0;
    if (sorted[idx]) {
      // Defensor en el PRIMER PALO (corta gol olímpico y centro raso cerrado)
      const b = sorted[idx++];
      placeBtn(b, goalX + inSign * (b.r + 1.3), nearPostY - nearSign * (b.r + 0.35));
    }
    if (sorted[idx]) {
      // Defensor en el SEGUNDO PALO (cierra remate cruzado y rebote largo)
      const b = sorted[idx++];
      placeBtn(b, goalX + inSign * (b.r + 1.8), farPostY + nearSign * (b.r + 0.55));
    }
    if (sorted[idx]) {
      // Central del área chica bloqueando el eje frontal hacia el arco
      const b = sorted[idx++];
      placeBtn(b, goalX + inSign * 8.4, C.CENTER_Y + nearSign * 1.4);
    }

    // Capa 3: Barrera diagonal compacta (2-3 botones altos) interceptando la trayectoria córner -> primer palo / punto penal
    const wallCount = Math.min(cfg.lvl >= 4 ? 3 : 2, sorted.length - idx);
    const targetX = goalX + inSign * 18;
    const targetY = nearPostY - nearSign * 4.5;
    const dx = targetX - st.ball.x;
    const dy = targetY - st.ball.y;
    const d = hypot(dx, dy) || 1;
    const ux = dx / d;
    const uy = dy / d;
    const px = -uy;
    const py = ux;
    const wallDist = cfg.lvl >= 3 ? 16.5 : 19.5; // > 4 dedos (7.2cm) con margen seguro y los 3 botones sin recorte en línea de fondo

    for (let w = 0; w < wallCount; w++) {
      const b = sorted[idx++];
      const offset = (w - (wallCount - 1) / 2) * (b.r * 2.18);
      placeBtn(b, st.ball.x + ux * wallDist + px * offset, st.ball.y + uy * wallDist + py * offset);
    }

    // Capa 4: Cobertura de punto penal / borde del área, córner corto y contragolpe
    const zoneSpots = allowInBox
      ? [
          { x: goalX + inSign * 15.5, y: C.CENTER_Y - nearSign * 7.5 }, // Segundo palo interior
          { x: goalX + inSign * 22.0, y: C.CENTER_Y + nearSign * 6.5 }, // Eje área grande
          { x: goalX + inSign * 25.5, y: C.CENTER_Y - nearSign * 11.0 }, // Rebote borde área lejano
          { x: goalX + inSign * 15.0, y: fromTop ? 15.5 : C.PITCH_H - 15.5 }, // Marca córner corto
          { x: C.CENTER_X - inSign * 18, y: fromTop ? 68 : 32 }, // Contragolpe
        ]
      : [
          { x: goalX + inSign * 18.5, y: C.CENTER_Y + nearSign * 9.0 }, // Línea primer palo -> borde área
          { x: goalX + inSign * 21.5, y: C.CENTER_Y - nearSign * 6.0 }, // Frontal al borde del área
          { x: goalX + inSign * 25.0, y: C.CENTER_Y - nearSign * 16.0 }, // Rebote lejano
          { x: goalX + inSign * 15.5, y: fromTop ? 15.0 : C.PITCH_H - 15.0 }, // Marca córner corto
          { x: C.CENTER_X - inSign * 16, y: fromTop ? 68 : 32 }, // Contragolpe
        ];

    for (let z = 0; idx < sorted.length; z++, idx++) {
      const sp = zoneSpots[z] || {
        x: C.CENTER_X - inSign * (10 + z * 4),
        y: clamp(25 + z * 14, 15, C.PITCH_H - 15),
      };
      placeBtn(sorted[idx], sp.x, sp.y);
    }

    // Garantizar distancia reglamentaria >= 4 dedos de la pelota de córner y sin superposiciones
    const minCornerClear = 4 * C.DEDO_CM + C.BALL_R + 0.6;
    for (const b of sorted) {
      const cdx = b.x - st.ball.x;
      const cdy = b.y - st.ball.y;
      const cd = hypot(cdx, cdy);
      const need = minCornerClear + b.r;
      if (cd < need) {
        const ang = cd > 1e-4 ? Math.atan2(cdy, cdx) : Math.atan2(C.CENTER_Y - st.ball.y, C.CENTER_X - st.ball.x);
        b.x = st.ball.x + Math.cos(ang) * need;
        b.y = st.ball.y + Math.sin(ang) * need;
      }
    }
    const cornerTakerId = st.setupContext && st.setupContext.takerId;
    const cornerTaker = cornerTakerId ? st.buttons.find((b) => b.id === cornerTakerId) : null;
    const savedCornerTaker = cornerTaker ? { x: cornerTaker.x, y: cornerTaker.y } : null;
    BG.Physics.clampButtonsInsidePitch(st.buttons, st.teamSides);
    if (cornerTaker && savedCornerTaker) {
      cornerTaker.x = savedCornerTaker.x;
      cornerTaker.y = savedCornerTaker.y;
    }
  }

  /**
   * Acomodamiento ofensivo equilibrado de Córner (CORNER_ATT_PLACE):
   * - Golero SIEMPRE vuelve seguro a su propio arco.
   * - 4 jugadores de equilibrio permanecen en campo propio (2 centrales profundos + 2 coberturas de contragolpe
   *   que además marcan delanteros rivales adelantados si el humano deja gente arriba).
   * - Los atacantes buscan bolsillos libres lejos de los defensores humanos respetando si pueden entrar al área.
   */
  function arrangeAiSmartCornerAttack(st, cfg) {
    BG.Rules.autoArrangeForCurrentPhase(st);
    const ctx = st.setupContext;
    if (!ctx) return;

    const aiTeam = st.aiTeam;
    const side = st.teamSides[aiTeam];
    const ownGoalX = side === -1 ? 0 : C.PITCH_W;
    const oppGoalX = side === -1 ? C.PITCH_W : 0;
    const fwdSign = side === -1 ? 1 : -1;
    const allowInBox = !!ctx.allowAttackersInBox;
    const defSide = ctx.defSide !== undefined ? ctx.defSide : -side;

    // 1. Garantizar que el golero propio SIEMPRE esté bien parado en su arco
    const gk = st.buttons.find((b) => b.team === aiTeam && b.isGK && !b.expelled);
    if (gk) {
      gk.x = clamp(ownGoalX + fwdSign * 1.4, gk.r + 0.2, C.PITCH_W - gk.r - 0.2);
      gk.y = C.CENTER_Y;
    }

    const aiField = st.buttons.filter((b) => b.team === aiTeam && !b.isGK && !b.expelled);
    const rivals = st.buttons.filter((b) => b.team !== aiTeam && !b.expelled);

    // 2. Cobertura anti-contragolpe progresiva según nivel:
    //    Nv.1-2: estructura base equilibrada sin marca dinámica;
    //    Nv.3: cubre 1 delantero rival adelantado;
    //    Nv.4-5: cubre hasta 2 delanteros rivales adelantados en campo propio.
    if (cfg.lvl >= 3) {
      const ownHalfBtns = aiField
        .filter((b) => (side === -1 ? b.x < C.CENTER_X : b.x > C.CENTER_X))
        .sort((a, b) => (b.x - a.x) * fwdSign); // primero los 2 volantes más adelantados dentro del propio campo
      const counterThreats = rivals
        .filter((r) => !r.isGK && (r.x - ownGoalX) * fwdSign < C.CENTER_X + 12)
        .sort((a, b) => (a.x - b.x) * fwdSign); // más peligrosos cerca del arco de la IA primero

      const maxCovers = cfg.lvl >= 4 ? 2 : 1;
      const coverCount = Math.min(maxCovers, ownHalfBtns.length, counterThreats.length);
      for (let i = 0; i < coverCount; i++) {
        const cov = ownHalfBtns[i];
        const thr = counterThreats[i];
        // Pararse entre el delantero rival y el propio arco de la IA, siempre dentro del campo propio
        const minX = side === -1 ? 26 : C.CENTER_X + 6;
        const maxX = side === -1 ? C.CENTER_X - 6 : C.PITCH_W - 26;
        const desiredX = clamp(thr.x - fwdSign * 10, minX, maxX);
        const desiredY = clamp(thr.y * 0.72 + C.CENTER_Y * 0.28, cov.r + 8, C.PITCH_H - cov.r - 8);
        cov.x = desiredX;
        cov.y = desiredY;
      }
    }

    // 3. Optimizar los bolsillos de los atacantes en campo rival (búsqueda progresiva: Nv.4 parcial, Nv.5 completa)
    if (cfg.lvl >= 4) {
      const oppHalfBtns = aiField
        .filter((b) => (side === -1 ? b.x >= C.CENTER_X : b.x <= C.CENTER_X))
        // Excluir el botón más cercano a la bandera del córner (será el ejecutante)
        .sort((a, b) => hypot(a.x - st.ball.x, a.y - st.ball.y) - hypot(b.x - st.ball.x, b.y - st.ball.y));
      const receivers = oppHalfBtns.slice(1);

      const offsets = cfg.lvl >= 5
        ? [
            [0, 0],
            [-4.5, 0], [4.5, 0],
            [0, -5.0], [0, 5.0],
            [-4.0, -4.5], [-4.0, 4.5],
            [4.0, -4.5], [4.0, 4.5],
          ]
        : [
            [0, 0],
            [-4.5, 0], [4.5, 0],
            [0, -4.5], [0, 4.5],
          ];

      for (const att of receivers) {
        let bestX = att.x;
        let bestY = att.y;
        let bestScore = -1e9;

        for (const [ox, oy] of offsets) {
          const cx = clamp(att.x + ox * fwdSign, att.r + 2.5, C.PITCH_W - att.r - 2.5);
          const cy = clamp(att.y + oy, att.r + 6.0, C.PITCH_H - att.r - 6.0);
          // Mantener atacantes en campo rival y respetar la regla de área si no pueden entrar
          if (side === -1 ? cx < C.CENTER_X + 18 : cx > C.CENTER_X - 18) continue;
          if (!allowInBox && BG.Rules.isInsidePenaltyArea && BG.Rules.isInsidePenaltyArea(cx, cy, defSide, att.r + 0.5)) {
            continue;
          }

          let minRivalD = 1e9;
          for (const r of rivals) {
            const d = hypot(r.x - cx, r.y - cy) - (r.r + att.r);
            if (d < minRivalD) minRivalD = d;
          }
          if (minRivalD < 0.6) continue;

          let minMateD = 1e9;
          for (const m of aiField) {
            if (m.id === att.id) continue;
            const d = hypot(m.x - cx, m.y - cy) - (m.r + att.r);
            if (d < minMateD) minMateD = d;
          }
          if (minMateD < 2.2) continue;

          const obsFromCorner = analyzeBallLineObstacles(st.buttons, aiTeam, st.ball.x, st.ball.y, cx, cy).count;
          const distGoal = hypot(oppGoalX - cx, C.CENTER_Y - cy);
          const sc = Math.min(minRivalD, 14) * 5.2 - obsFromCorner * 16 - distGoal * 0.45;
          if (sc > bestScore) {
            bestScore = sc;
            bestX = cx;
            bestY = cy;
          }
        }
        att.x = bestX;
        att.y = bestY;
      }
    }

    BG.Physics.clampButtonsInsidePitch(st.buttons, st.teamSides);
    if (gk) {
      gk.x = clamp(ownGoalX + fwdSign * 1.4, gk.r + 0.2, C.PITCH_W - gk.r - 0.2);
      gk.y = C.CENTER_Y;
    }
  }

  /**
   * Elige el lanzador ideal de Córner (CORNER_PICK_TAKER) y lo perfila detrás de la pelota
   * apuntando al objetivo más limpio y peligroso (compañero libre, córner corto o punto penal).
   */
  function arrangeAiCornerTaker(st, cfg) {
    const ctx = st.setupContext;
    if (!ctx) return;
    const aiTeam = st.aiTeam;
    const side = st.teamSides[aiTeam];
    const oppGoalX = side === -1 ? C.PITCH_W : 0;
    const fwdSign = side === -1 ? 1 : -1;
    const fromTop = st.ball.y < C.CENTER_Y;

    // Elegir el lanzador entre los botones que están en campo rival (sin sacar a un zaguero ni al arquero)
    const oppHalfCandidates = st.buttons.filter(
      (b) => b.team === aiTeam && !b.isGK && !b.expelled && (side === -1 ? b.x >= C.CENTER_X - 4 : b.x <= C.CENTER_X + 4)
    );
    const pool = oppHalfCandidates.length > 0
      ? oppHalfCandidates
      : st.buttons.filter((b) => b.team === aiTeam && !b.isGK && !b.expelled);

    if (pool.length === 0) return;

    // En niveles bajos (Nv.1-2) elige el botón más cercano al córner; en Nv.3-5 busca el especialista en centros
    pool.sort((a, b) => {
      const scoreTaker = (btn) => {
        const dCorner = hypot(btn.x - st.ball.x, btn.y - st.ball.y);
        if (cfg.lvl <= 2) {
          return (btn.id === ctx.takerId ? 24 : 0) - dCorner;
        }
        const isCurrent = btn.id === ctx.takerId ? 16 : 0;
        const elevBonus = btn.attrs.angulo_borde >= 7 && btn.attrs.angulo_borde <= 15 ? 10 : 3;
        const attrWeight = cfg.lvl >= 5 ? 1.15 : cfg.lvl === 4 ? 0.95 : 0.65;
        return isCurrent + (btn.attrs.pulido * 0.9 + btn.attrs.limado * 1.1 + elevBonus) * attrWeight - dCorner * 0.55;
      };
      return scoreTaker(b) - scoreTaker(a);
    });

    const taker = pool[0];
    if (BG.Rules.selectCornerTaker && ctx.takerId !== taker.id) {
      BG.Rules.selectCornerTaker(st, taker);
    }
    ctx.takerId = taker.id;
    st.selectedButtonId = taker.id;

    // Construir lista de objetivos limpios dentro de la cancha (compañeros libres + bolsillos tácticos)
    const targets = [];
    const mates = st.buttons.filter(
      (m) => m.team === aiTeam && !m.isGK && !m.expelled && m.id !== taker.id && (side === -1 ? m.x > C.CENTER_X : m.x < C.CENTER_X)
    );
    const rivals = st.buttons.filter((r) => r.team !== aiTeam && !r.expelled);

    for (const m of mates) {
      // Apuntar levemente detrás/hacia el centro respecto del compañero para dejársela servida para rematar
      const tx = clamp(m.x - fwdSign * 2.2, 10, C.PITCH_W - 10);
      const ty = clamp(m.y + (C.CENTER_Y - m.y) * 0.08, 12, C.PITCH_H - 12);
      let nearRival = 1e9;
      for (const r of rivals) {
        const dr = hypot(r.x - tx, r.y - ty);
        if (dr < nearRival) nearRival = dr;
      }
      const distGoal = hypot(oppGoalX - tx, C.CENTER_Y - ty);
      targets.push({
        x: tx,
        y: ty,
        bonus: 58 + Math.min(nearRival, 18) * 1.8 - distGoal * 0.45,
      });
    }

    // Bolsillos tácticos clásicos: córner corto, borde del área, punto penal, segundo palo
    const pockets = [
      { x: oppGoalX - fwdSign * 18.0, y: fromTop ? 20 : C.PITCH_H - 20, bonus: 42 },
      { x: oppGoalX - fwdSign * 31.5, y: fromTop ? 34 : C.PITCH_H - 34, bonus: 40 },
      { x: oppGoalX - fwdSign * 32.0, y: C.CENTER_Y, bonus: 42 },
      { x: oppGoalX - fwdSign * 19.5, y: C.CENTER_Y, bonus: 38 },
      { x: oppGoalX - fwdSign * 14.5, y: fromTop ? 61 : C.PITCH_H - 61, bonus: 34 },
    ];
    for (const p of pockets) {
      const tx = clamp(p.x, 10, C.PITCH_W - 10);
      const ty = clamp(p.y, 12, C.PITCH_H - 12);
      let nearMate = 1e9;
      let nearRival = 1e9;
      for (const m of mates) {
        const dm = hypot(m.x - tx, m.y - ty);
        if (dm < nearMate) nearMate = dm;
      }
      for (const r of rivals) {
        const dr = hypot(r.x - tx, r.y - ty);
        if (dr < nearRival) nearRival = dr;
      }
      targets.push({
        x: tx,
        y: ty,
        bonus: p.bonus + (nearMate < 13 ? 18 : 0) + Math.min(nearRival, 16) * 1.1,
      });
    }

    const distBehind = taker.r + C.BALL_R + 2.5;
    let best = null;
    let bestScore = -1e9;

    for (const t of targets) {
      const dx = t.x - st.ball.x;
      const dy = t.y - st.ball.y;
      const d = hypot(dx, dy) || 1;
      const ux = dx / d;
      const uy = dy / d;

      const rawPx = st.ball.x - ux * distBehind;
      const rawPy = st.ball.y - uy * distBehind;
      const px = clamp(rawPx, -C.MARGIN_X + taker.r + 0.5, C.PITCH_W + C.MARGIN_X - taker.r - 0.5);
      const py = clamp(rawPy, -C.MARGIN_Y + taker.r + 0.5, C.PITCH_H + C.MARGIN_Y - taker.r - 0.5);

      const clampErr = hypot(px - rawPx, py - rawPy);
      const obs = analyzeBallLineObstacles(st.buttons, aiTeam, st.ball.x, st.ball.y, t.x, t.y).count;
      const hitsRival = pathHitsRival(st.buttons, aiTeam, px, py, st.ball.x, st.ball.y, taker.r, 0.8, 0);
      const sc = t.bonus - obs * 28 - (hitsRival ? 260 : 0) - clampErr * 20;
      if (sc > bestScore) {
        bestScore = sc;
        best = { x: t.x, y: t.y, px, py };
      }
    }

    if (best) {
      // Pequeña imperfección progresiva en el perfilado del lanzador (mayor en Nv.1-2, mínima pero humana en Nv.5)
      const setupSpread = cfg.lvl >= 5 ? 0.12 : cfg.lvl === 4 ? 0.25 : cfg.lvl === 3 ? 0.45 : cfg.lvl === 2 ? 0.75 : 1.15;
      const offX = (Math.random() - 0.5) * 2 * setupSpread;
      const offY = (Math.random() - 0.5) * 2 * setupSpread;
      taker.x = clamp(best.px + offX, -C.MARGIN_X + taker.r + 0.5, C.PITCH_W + C.MARGIN_X - taker.r - 0.5);
      taker.y = clamp(best.py + offY, -C.MARGIN_Y + taker.r + 0.5, C.PITCH_H + C.MARGIN_Y - taker.r - 0.5);
      st._aiPlannedTarget = { type: "corner", x: best.x, y: best.y };
    }
  }

  function keepAiOutsidePenaltyCorridor(btn, defSide, ball) {
    if (!btn) return;
    const padY = btn.r + 0.7;
    const yTop = C.GOAL_Y1 - 6 - padY;
    const yBot = C.GOAL_Y2 + 6 + padY;
    const backX = defSide === -1 ? C.CENTER_X + btn.r + 1.4 : C.CENTER_X - btn.r - 1.4;
    const inCorridorX = defSide === -1 ? btn.x < backX : btn.x > backX;
    const inCorridorY = btn.y > yTop && btn.y < yBot;
    if (inCorridorX && inCorridorY) {
      if (Math.abs(btn.y - yTop) <= Math.abs(yBot - btn.y) && yTop >= btn.r + 0.8) {
        btn.y = yTop;
      } else if (yBot <= C.PITCH_H - btn.r - 0.8) {
        btn.y = yBot;
      } else {
        btn.x = clamp(backX, btn.r + 0.8, C.PITCH_W - btn.r - 0.8);
      }
    }
    const bx = ball ? ball.x : C.CENTER_X;
    const by = ball ? ball.y : C.CENTER_Y;
    const minBallD = btn.r + C.BALL_R + 6.0;
    const dx = btn.x - bx;
    const dy = btn.y - by;
    const d = hypot(dx, dy);
    if (d < minBallD) {
      const ang = d > 1e-4 ? Math.atan2(dy, dx) : (defSide === -1 ? 0 : Math.PI);
      btn.x = clamp(bx + Math.cos(ang) * minBallD, btn.r + 0.8, C.PITCH_W - btn.r - 0.8);
      btn.y = clamp(by + Math.sin(ang) * minBallD, btn.r + 0.8, C.PITCH_H - btn.r - 0.8);
    }
  }

  function findPenaltyOpenSpot(st, btn, baseX, baseY, defSide, placedList, spreadX, spreadY) {
    const rivalTeam = 1 - btn.team;
    const rivals = st.buttons.filter((b) => !b.expelled && b.team === rivalTeam);
    const offsets = [
      [0, 0],
      [spreadX * 0.6, 0],
      [-spreadX * 0.6, 0],
      [0, spreadY * 0.7],
      [0, -spreadY * 0.7],
      [spreadX, spreadY * 0.6],
      [-spreadX, spreadY * 0.6],
      [spreadX, -spreadY * 0.6],
      [-spreadX, -spreadY * 0.6],
    ];
    const tmp = { r: btn.r, x: baseX, y: baseY };
    let bestX = baseX;
    let bestY = baseY;
    let bestScore = -1e9;
    for (const [ox, oy] of offsets) {
      tmp.x = clamp(baseX + ox, btn.r + 1.2, C.PITCH_W - btn.r - 1.2);
      tmp.y = clamp(baseY + oy, btn.r + 1.2, C.PITCH_H - btn.r - 1.2);
      keepAiOutsidePenaltyCorridor(tmp, defSide, st.ball);
      let minRival = 999;
      for (const rv of rivals) {
        const d = hypot(tmp.x - rv.x, tmp.y - rv.y) - (btn.r + rv.r);
        if (d < minRival) minRival = d;
      }
      let minMate = 999;
      for (const mt of placedList) {
        const d = hypot(tmp.x - mt.x, tmp.y - mt.y) - (btn.r + mt.r);
        if (d < minMate) minMate = d;
      }
      const distOrig = hypot(tmp.x - baseX, tmp.y - baseY);
      const overlapPen = (minRival < 1.2 ? -400 : 0) + (minMate < 1.2 ? -350 : 0);
      const sc = Math.min(minRival, 14) * 3.2 + Math.min(minMate, 10) * 1.8 - distOrig * 0.9 + overlapPen;
      if (sc > bestScore) {
        bestScore = sc;
        bestX = tmp.x;
        bestY = tmp.y;
      }
    }
    return { x: bestX, y: bestY };
  }

  /**
   * Posiciona al Golero y al equipo defensor de la IA en un Penal (con lectura táctica + memoria + equilibrio).
   */
  function arrangeAiPenaltyGk(st, cfg) {
    BG.Rules.autoArrangeForCurrentPhase(st);
    const ctx = st.setupContext;
    if (!ctx) return;
    const gk = st.buttons.find((b) => b.id === ctx.gkId);
    if (gk) {
      // Regla oficial: el golero puede adelantarse manteniendo al menos una ínfima parte sobre la línea de gol
      const maxAdv = Math.max(0.1, gk.r - 0.18);
      const adv = cfg.lvl >= 3 ? maxAdv * (0.55 + Math.random() * 0.42) : 0.25;
      gk.x = ctx.defSide === -1 ? adv : C.PITCH_W - adv;

      const aw = getActiveWeights(cfg);
      let targetY = C.CENTER_Y;
      if (cfg.lvl >= 4 && aw.mem && aw.adapt > 0.05) {
        const topH = aw.mem.humanPenaltyPosts.top || 1;
        const botH = aw.mem.humanPenaltyPosts.bottom || 1;
        const cenH = aw.mem.humanPenaltyPosts.center || 1;
        const total = topH + botH + cenH;
        // Desplazarse hacia el sector que el humano elige con mayor frecuencia en penales
        const bias = ((botH - topH) / total) * 7.5 * aw.adapt;
        targetY = C.CENTER_Y + bias + (Math.random() - 0.5) * 3.2;
      } else {
        const spread = cfg.lvl >= 4 ? 4.8 : 8.5;
        targetY = C.CENTER_Y + (Math.random() - 0.5) * spread;
      }
      const postClearY = gk.r + C.POST_R + 0.12;
      gk.y = clamp(targetY, C.GOAL_Y1 + postClearY, C.GOAL_Y2 - postClearY);
    }

    // Solo en penales durante el partido (NO en tanda de penales): ajustar fino a los 10 jugadores de campo
    if (st.phase !== "PENALTY_GK_PLACE") return;
    const aiTeam = st.aiTeam;
    const defSide = ctx.defSide;
    const inSign = defSide === -1 ? 1 : -1;
    const goalX = defSide === -1 ? 0 : C.PITCH_W;
    const jitter = cfg.lvl >= 5 ? 1.2 : cfg.lvl === 4 ? 2.0 : cfg.lvl === 3 ? 2.8 : 4.2;

    const field = st.buttons.filter((b) => b.team === aiTeam && !b.expelled && b.id !== ctx.gkId);
    const placed = gk ? [gk] : [];
    for (const b of field) {
      // En niveles altos (3-5), ajustar reboteadores y puntas de contra a huecos despejados
      const jx = (Math.random() - 0.5) * 2 * jitter;
      const jy = (Math.random() - 0.5) * 2 * jitter;
      const rawX = clamp(b.x + jx, b.r + 1.2, C.PITCH_W - b.r - 1.2);
      const rawY = clamp(b.y + jy, b.r + 1.2, C.PITCH_H - b.r - 1.2);
      if (cfg.lvl >= 3) {
        const spot = findPenaltyOpenSpot(st, b, rawX, rawY, defSide, placed, 5.5, 5.5);
        b.x = spot.x;
        b.y = spot.y;
      } else {
        b.x = rawX;
        b.y = rawY;
        keepAiOutsidePenaltyCorridor(b, defSide, st.ball);
      }
      // Asegurar que los 2 centrales más cercanos al arco queden firmes FUERA del área propia para el rebote
      const distGoal = Math.abs(b.x - goalX);
      if (cfg.lvl >= 4 && distGoal < C.PEN_W + b.r + 1.5) {
        b.x = clamp(goalX + inSign * (C.PEN_W + b.r + 2.0 + Math.random() * 4.5), b.r + 1.2, C.PITCH_W - b.r - 1.2);
      }
      if (BG.Rules && typeof BG.Rules.enforceOutsidePenaltyArea === "function") {
        BG.Rules.enforceOutsidePenaltyArea(b, defSide);
      }
      keepAiOutsidePenaltyCorridor(b, defSide, st.ball);
      if (BG.Rules && typeof BG.Rules.enforceOutsidePenaltyArea === "function") {
        BG.Rules.enforceOutsidePenaltyArea(b, defSide);
      }
      placed.push(b);
    }
  }

  /**
   * Acomoda al equipo atacante de la IA en Paso 3/3 de un Penal durante el partido:
   * - Golero propio siempre en su arco.
   * - 4 defensores protegiendo el campo propio (marcando contraatacantes rivales si el humano los adelantó).
   * - 5 atacantes buscando huecos libres alrededor del área rival para capturar cualquier rebote.
   */
  function arrangeAiSmartPenaltyAttack(st, cfg) {
    BG.Rules.autoArrangeForCurrentPhase(st);
    const ctx = st.setupContext;
    if (!ctx) return;

    const aiTeam = st.aiTeam;
    const attSide = st.teamSides[aiTeam];
    const defSide = ctx.defSide;
    const ownGoalX = attSide === -1 ? 0 : C.PITCH_W;
    const ownSign = attSide === -1 ? 1 : -1;

    const shooter = st.buttons.find((b) => b.id === ctx.shooterId && !b.expelled);
    const ownGk = st.buttons.find((b) => b.team === aiTeam && b.isGK && !b.expelled && b.id !== ctx.shooterId);
    if (ownGk) {
      ownGk.x = ownGoalX + ownSign * 0.5;
      ownGk.y = C.CENTER_Y;
    }

    const others = st.buttons.filter((b) => b.team === aiTeam && !b.expelled && !b.isGK && b.id !== ctx.shooterId);
    const placed = [];
    if (ownGk) placed.push(ownGk);
    if (shooter) placed.push(shooter);

    // Detectar delanteros rivales que el humano haya dejado adelantados en el campo propio de la IA
    const rivalCounters = st.buttons
      .filter((b) => !b.expelled && b.team !== aiTeam && !b.isGK && (attSide === -1 ? b.x < C.CENTER_X - 4 : b.x > C.CENTER_X + 4))
      .sort((a, b) => Math.abs(a.x - ownGoalX) - Math.abs(b.x - ownGoalX));

    const ownHalfDefs = others.filter((b) => (attSide === -1 ? b.x < C.CENTER_X : b.x > C.CENTER_X));
    const rivalHalfAtts = others.filter((b) => !(attSide === -1 ? b.x < C.CENTER_X : b.x > C.CENTER_X));
    const jitter = cfg.lvl >= 5 ? 1.1 : cfg.lvl === 4 ? 1.9 : cfg.lvl === 3 ? 2.6 : 4.0;

    // 1. Defensores en campo propio: cubrir líneas de tiro de los contraatacantes rivales + eje central
    ownHalfDefs.forEach((b, idx) => {
      let tx = b.x + (Math.random() - 0.5) * 2 * jitter;
      let ty = b.y + (Math.random() - 0.5) * 2 * jitter;
      if (cfg.lvl >= 3 && rivalCounters[idx]) {
        const threat = rivalCounters[idx];
        // Ubicarse entre el delantero rival y el arco propio (cubriendo línea directa de gol)
        const guardFrac = cfg.lvl >= 5 ? 0.58 : 0.50;
        tx = ownGoalX + (threat.x - ownGoalX) * guardFrac;
        ty = C.CENTER_Y + (threat.y - C.CENTER_Y) * guardFrac;
        tx = attSide === -1 ? clamp(tx, 14, C.CENTER_X - 10) : clamp(tx, C.CENTER_X + 10, C.PITCH_W - 14);
        ty = clamp(ty, b.r + 4, C.PITCH_H - b.r - 4);
      }
      const spot = findPenaltyOpenSpot(st, b, tx, ty, defSide, placed, 5.0, 5.0);
      b.x = spot.x;
      b.y = spot.y;
      placed.push(b);
    });

    // 2. Atacantes caza-rebotes alrededor del área rival: buscar huecos abiertos lejos de los defensores rivales
    rivalHalfAtts.forEach((b) => {
      const tx = b.x + (Math.random() - 0.5) * 2 * jitter;
      const ty = b.y + (Math.random() - 0.5) * 2 * jitter;
      const spot = findPenaltyOpenSpot(st, b, tx, ty, defSide, placed, cfg.lvl >= 4 ? 7.5 : 5.5, cfg.lvl >= 4 ? 6.5 : 5.0);
      b.x = spot.x;
      b.y = spot.y;
      placed.push(b);
    });
  }

  function performAiStep(st) {
    if (!isAiTurn(st)) return false;
    const aiTeam = st.aiTeam;
    const cfg = getLevelCfg(st);

    // 1. Sorteo
    if (st.phase === "TOSS") {
      if (!st.toss || (st.toss.step !== "winner_choose" && st.toss.step !== "loser_choose")) return false;
      if (st.toss.step === "winner_choose") {
        BG.Rules.handleTossChoice(st, "kickoff", true);
      } else if (st.toss.winnerPicked === "side") {
        BG.Rules.handleTossChoice(st, "kickoff", true);
      } else {
        BG.Rules.handleTossChoice(st, "side", 1);
      }
      return true;
    }

    // 2. Fases de acomodamiento
    if (BG.Rules.isSetupPhase(st.phase)) {
      if ((st.phase === "PENALTY_GK_PLACE" || st.phase === "SHOOTOUT_GK_PLACE") && st.setupContext) {
        arrangeAiPenaltyGk(st, cfg);
      } else if (st.phase === "PENALTY_ATT_PLACE" && st.setupContext) {
        arrangeAiSmartPenaltyAttack(st, cfg);
      } else if (st.phase === "PENALTY_SHOOTER_PLACE" || st.phase === "SHOOTOUT_SHOOTER_PLACE" || st.phase === "FK_RIVAL_SHOOTER") {
        arrangeAiPenaltyOrFreeKickShooter(st, cfg);
      } else if (st.phase === "FK_RIVAL_DEF_PLACE") {
        arrangeAiSmartFreeKickDefense(st, cfg);
      } else if (st.phase === "CORNER_DEF_PLACE") {
        arrangeAiSmartCornerDefense(st, cfg);
      } else if (st.phase === "CORNER_ATT_PLACE") {
        arrangeAiSmartCornerAttack(st, cfg);
      } else if (st.phase === "CORNER_PICK_TAKER") {
        arrangeAiCornerTaker(st, cfg);
      } else if (st.phase === "GOAL_KICK_DEF_PLACE") {
        arrangeAiGoalKick(st, cfg);
      } else if (st.phase === "GOAL_KICK_OPP_PLACE") {
        if (BG.Rules.applyNamedFormationOrCustom) {
          BG.Rules.applyNamedFormationOrCustom(st, aiTeam, "4.3.3 Saque arco defensivo", "4.3.3 Saque arco defensivo");
        } else {
          BG.Rules.autoArrangeForCurrentPhase(st);
        }
      } else if (st.phase === "KICKOFF_PICK_TAKER") {
        arrangeAiKickoffTaker(st, cfg);
      } else if (st.phase === "THROW_IN_PICK") {
        arrangeAiThrowInTaker(st, cfg);
      } else {
        BG.Rules.autoArrangeForCurrentPhase(st);
      }
      BG.Rules.confirmCurrentSetupPhase(st);
      return true;
    }

    // 3. Turno de disparo (PLAYING)
    if (st.phase === "PLAYING" && st.currentTurn === aiTeam) {
      if (cfg.useSim) {
        return executeSimulatedAiShot(st, cfg);
      }
      return executeHeuristicAiShot(st, cfg);
    }

    return false;
  }

  // ==================== MOTOR PREDICTIVO CON SIMULACIÓN FÍSICA (NIVELES 3, 4 Y 5) ====================

  function prepareSimulatedAiJob(st, cfg) {
    const aiTeam = st.aiTeam;
    const humanTeam = 1 - aiTeam;
    const side = st.teamSides[aiTeam];
    const oppGoalX = side === -1 ? C.PITCH_W : 0;
    const ownGoalX = side === -1 ? 0 : C.PITCH_W;
    const isGoalKick = st.currentShotType === "goalkick";
    const isPenalty = st.currentShotType === "penalty" || st.currentShotType === "shootout_penalty";
    const isKickoff = st.currentShotType === "kickoff";
    const isThrowIn = st.currentShotType === "throwin";
    const isCorner = st.currentShotType === "corner";
    const canScore = isPenalty || BG.Rules.isInOpponentHalf(st.ball.x, aiTeam, st.teamSides);
    const aw = getActiveWeights(cfg);

    const eligible = st.buttons.filter((b) => BG.Rules.canSelectButtonToShoot(st, b));
    if (eligible.length === 0) return null;

    const candidates = [];

    // 1. Seleccionar los botones más relevantes para evaluar:
    //    Cuando hay opción de gol (canScore), priorizar alineación real hacia el arco rival + trayectoria limpia
    //    para que un botón bien perfilado (aunque esté lejos, cerca del área propia) gane sobre un puntero paralelo sin ángulo.
    const gdxAll = oppGoalX - st.ball.x;
    const gdyAll = C.CENTER_Y - st.ball.y;
    const gdAll = hypot(gdxAll, gdyAll) || 1;
    const gnxAll = gdxAll / gdAll;
    const gnyAll = gdyAll / gdAll;

    const btnGoalAlign = new Map();
    const btnShootRank = new Map();
    for (const b of eligible) {
      const dBall = hypot(st.ball.x - b.x, st.ball.y - b.y);
      const align = ((st.ball.x - b.x) * gnxAll + (st.ball.y - b.y) * gnyAll) / (dBall || 1);
      btnGoalAlign.set(b.id, align);
      const gkPen = b.isGK && hypot(st.ball.x - ownGoalX, st.ball.y - C.CENTER_Y) > 32 ? 185 : 0;
      const hitsRival = pathHitsRival(st.buttons, aiTeam, b.x, b.y, st.ball.x, st.ball.y, b.r, cfg.foulMargin + 0.6, 2.5);
      const hitsMate = pathHitsOwnTeammate(st.buttons, aiTeam, b.id, b.x, b.y, st.ball.x, st.ball.y, b.r);
      const alignTier = align >= 0.72 ? 58 : align >= 0.45 ? 16 : align < 0.25 ? -75 : -20;
      const rank =
        align * 165 +
        alignTier -
        dBall * 0.46 +
        (b.attrs.dureza * 0.9 + b.attrs.peso * 0.7) -
        (hitsRival ? 130 : 0) -
        (hitsMate ? 90 : 0) -
        gkPen;
      btnShootRank.set(b.id, rank);
    }

    let rankedBtns;
    if (eligible.length <= 4) {
      rankedBtns = canScore
        ? eligible.slice().sort((a, b) => (btnShootRank.get(b.id) || 0) - (btnShootRank.get(a.id) || 0))
        : eligible.slice();
    } else if (canScore && !isPenalty && !isKickoff && !isThrowIn && !isGoalKick && !isCorner) {
      const maxBtns = cfg.lvl >= 5 ? 6 : cfg.lvl === 4 ? 5 : 4;
      const byShoot = eligible.slice().sort((a, b) => (btnShootRank.get(b.id) || 0) - (btnShootRank.get(a.id) || 0));
      const byDist = eligible.slice().sort((a, b) => {
        const da = hypot(a.x - st.ball.x, a.y - st.ball.y) + (a.isGK && hypot(st.ball.x - ownGoalX, st.ball.y - C.CENTER_Y) > 32 ? 45 : 0);
        const db = hypot(b.x - st.ball.x, b.y - st.ball.y) + (b.isGK && hypot(st.ball.x - ownGoalX, st.ball.y - C.CENTER_Y) > 32 ? 45 : 0);
        return da - db;
      });
      rankedBtns = [];
      const seen = new Set();
      for (const b of byShoot.slice(0, 3)) {
        if (!seen.has(b.id)) { rankedBtns.push(b); seen.add(b.id); }
      }
      for (const b of byDist) {
        if (rankedBtns.length >= maxBtns) break;
        if (!seen.has(b.id)) { rankedBtns.push(b); seen.add(b.id); }
      }
    } else {
      rankedBtns = eligible
        .slice()
        .sort((a, b) => {
          const da = hypot(a.x - st.ball.x, a.y - st.ball.y) + (a.isGK && hypot(st.ball.x - ownGoalX, st.ball.y - C.CENTER_Y) > 32 ? 45 : 0);
          const db = hypot(b.x - st.ball.x, b.y - st.ball.y) + (b.isGK && hypot(st.ball.x - ownGoalX, st.ball.y - C.CENTER_Y) > 32 ? 45 : 0);
          return da - db;
        })
        .slice(0, cfg.lvl >= 5 ? 5 : cfg.lvl === 4 ? 4 : 3);
    }

    // Helper para generar ángulo de impacto botón -> punto de golpe sobre la pelota hacia objetivo (tx, ty)
    const pushAimCandidate = (btn, tx, ty, powers, isPos) => {
      let dirX, dirY;
      if (isPos) {
        dirX = tx - btn.x;
        dirY = ty - btn.y;
      } else {
        const bdx = tx - st.ball.x;
        const bdy = ty - st.ball.y;
        const bd = hypot(bdx, bdy) || 1;
        const aimX = st.ball.x - (bdx / bd) * (btn.r + C.BALL_R * 0.80);
        const aimY = st.ball.y - (bdy / bd) * (btn.r + C.BALL_R * 0.80);
        dirX = aimX - btn.x;
        dirY = aimY - btn.y;
        if (hypot(dirX, dirY) < 0.6) {
          dirX = st.ball.x - btn.x;
          dirY = st.ball.y - btn.y;
        }
      }
      if (hypot(dirX, dirY) < 0.2) return;
      const baseAng = Math.atan2(dirY, dirX);
      for (const p of powers) {
        candidates.push({ btnId: btn.id, angle: baseAng, power: clamp(p, 0.16, 1.0), isPos: !!isPos });
      }
    };

    // 2. Generar abanico inteligente de objetivos según la situación real
    if (isPenalty) {
      const b = rankedBtns[0];
      // Si la IA ya eligió su palo antes de que el golero rival se acomodara, respeta ese remate
      // (evita "hacer trampa" cambiando de palo después de ver dónde paraste tu arquero)
      if (st._aiPenaltyPlan) {
        const plan = st._aiPenaltyPlan;
        st._aiPenaltyPlan = null;
        const spread = plan.spread !== undefined ? plan.spread : 1.6;
        const ty = clamp(
          plan.targetY + (Math.random() - 0.5) * 2 * spread,
          C.GOAL_Y1 + 2.6,
          C.GOAL_Y2 - 2.6
        );
        const solved = solvePenaltyShotWithoutGK(st, b, oppGoalX, ty, plan.power || 0.78);
        if (solved && solved.scored) {
          // En desafíos de arquero (alwaysOnTarget) no agregar desvío extra fuera del arco;
          // el margen de error ya se aplicó dentro de los 3 palos (ty con spread) para que siempre vaya al arco y sea atajable.
          const extraJitter = plan.alwaysOnTarget ? 0 : (Math.random() - 0.5) * 2 * Math.max(0.002, cfg.aimJitter * 0.35);
          const ang = solved.angleRad + extraJitter;
          const ok = BG.Rules.executeShot(st, b.id, Math.cos(ang), Math.sin(ang), solved.power, 0);
          return ok ? { immediateExecuted: true } : null;
        }
        // Fallback geométrico directo al centro de la pelota si fallara el solver
        const directAng = Math.atan2(st.ball.y - b.y, st.ball.x - b.x);
        const ok = BG.Rules.executeShot(st, b.id, Math.cos(directAng), Math.sin(directAng), clamp(plan.power || 0.76, 0.62, 0.88), 0);
        return ok ? { immediateExecuted: true } : null;
      }
      const goalYs = [
        C.GOAL_Y1 + 2.4,
        C.GOAL_Y1 + 4.8,
        C.GOAL_Y1 + 7.2,
        C.CENTER_Y,
        C.GOAL_Y2 - 7.2,
        C.GOAL_Y2 - 4.8,
        C.GOAL_Y2 - 2.4,
      ];
      const pows = b.attrs.angulo_borde >= 13 ? [0.48, 0.60, 0.72, 0.86] : [0.64, 0.78, 0.90, 0.98];
      for (const gy of goalYs) {
        pushAimCandidate(b, oppGoalX, gy, pows, false);
      }
    } else if (isKickoff) {
      const b = rankedBtns[0];
      if (st._aiPlannedTarget) {
        pushAimCandidate(b, st._aiPlannedTarget.x, st._aiPlannedTarget.y, [0.55, 0.68, 0.80], false);
        st._aiPlannedTarget = null;
      }
      const fwdSign = side === -1 ? 1 : -1;
      for (const ty of [18, 32, 50, 68, 82]) {
        const tx = clamp(st.ball.x + fwdSign * 46, 12, C.PITCH_W - 12);
        pushAimCandidate(b, tx, ty, [0.58, 0.74, 0.88], false);
      }
      const mates = st.buttons.filter((m) => !m.expelled && m.team === aiTeam && !m.isGK && m.id !== b.id);
      for (const m of mates.slice(0, 4)) {
        if ((m.x - st.ball.x) * fwdSign > 8) {
          pushAimCandidate(b, clamp(m.x + fwdSign * 5, 10, C.PITCH_W - 10), m.y, [0.60, 0.76], false);
        }
      }
    } else if (isThrowIn) {
      const b = rankedBtns[0];
      const fwdSign = side === -1 ? 1 : -1;
      const fromTop = st.ball.y < C.CENTER_Y;
      const inSign = fromTop ? 1 : -1;
      const distToOppEnd = Math.abs(oppGoalX - st.ball.x);
      const nearOppGoal = distToOppEnd < 55;

      // Potencia controlada y proporcional a la distancia del objetivo para NO cruzar la cancha y regalar lateral
      const throwPowers = (tx, ty) => {
        const dTgt = hypot(tx - st.ball.x, ty - st.ball.y);
        const base = clamp(0.22 + dTgt * 0.0048, 0.24, nearOppGoal ? 0.54 : 0.62);
        return [clamp(base - 0.07, 0.18, 0.50), base, clamp(base + 0.09, 0.28, nearOppGoal ? 0.62 : 0.70)];
      };

      if (st._aiPlannedTarget) {
        const pt = st._aiPlannedTarget;
        st._aiPlannedTarget = null;
        pushAimCandidate(b, pt.x, pt.y, throwPowers(pt.x, pt.y), false);
      }

      if (nearOppGoal) {
        // Cerca del arco rival: centros controlados al área / media luna o pase atrás a un compañero bien ubicado
        const boxTargets = [
          { x: clamp(oppGoalX - fwdSign * 20, 14, C.PITCH_W - 14), y: clamp(st.ball.y + inSign * 26, 20, C.PITCH_H - 20) },
          { x: clamp(oppGoalX - fwdSign * 28, 14, C.PITCH_W - 14), y: clamp(st.ball.y + inSign * 38, 22, C.PITCH_H - 22) },
          { x: clamp(oppGoalX - fwdSign * 34, 14, C.PITCH_W - 14), y: C.CENTER_Y },
          { x: clamp(st.ball.x - fwdSign * 10, 14, C.PITCH_W - 14), y: clamp(st.ball.y + inSign * 24, 20, C.PITCH_H - 20) },
          { x: clamp(oppGoalX - fwdSign * 16, 14, C.PITCH_W - 14), y: clamp(st.ball.y + inSign * 34, 20, C.PITCH_H - 20) },
        ];
        for (const bt of boxTargets) {
          pushAimCandidate(b, bt.x, bt.y, throwPowers(bt.x, bt.y), false);
        }
      } else {
        for (const inw of [22, 36, 50]) {
          for (const fwd of [22, 38]) {
            const tx = clamp(st.ball.x + fwdSign * fwd, 14, C.PITCH_W - 14);
            const ty = clamp(st.ball.y + inSign * inw, 18, C.PITCH_H - 18);
            pushAimCandidate(b, tx, ty, throwPowers(tx, ty), false);
          }
        }
      }

      // Pases seguros a compañeros dentro del campo
      const mates = st.buttons
        .filter((m) => !m.expelled && m.team === aiTeam && !m.isGK && m.id !== b.id)
        .filter((m) => {
          const ahead = (m.x - st.ball.x) * fwdSign;
          const inward = (m.y - st.ball.y) * inSign;
          return inward > 10 && (nearOppGoal ? ahead > -26 : ahead > 6);
        })
        .sort((a, m2) => hypot(a.x - st.ball.x, a.y - st.ball.y) - hypot(m2.x - st.ball.x, m2.y - st.ball.y));
      for (const m of mates.slice(0, 4)) {
        const tx = clamp(m.x + fwdSign * (nearOppGoal ? 2 : 4), 14, C.PITCH_W - 14);
        const ty = clamp(m.y, 18, C.PITCH_H - 18);
        pushAimCandidate(b, tx, ty, throwPowers(tx, ty), false);
      }
    } else if (isCorner) {
      const b = rankedBtns[0];
      const fwdSign = side === -1 ? 1 : -1;
      const fromTop = st.ball.y < C.CENTER_Y;

      // Potencia calibrada según la distancia real para poner centros/pases jugables sin cruzar toda la cancha afuera
      const cornerPowers = (tx, ty) => {
        const dTgt = hypot(tx - st.ball.x, ty - st.ball.y);
        const base = clamp(0.24 + dTgt * 0.0046, 0.26, 0.64);
        return [
          clamp(base - 0.08, 0.20, 0.54),
          base,
          clamp(base + 0.09, 0.30, 0.72),
        ];
      };

      // 1. Objetivo planeado durante CORNER_PICK_TAKER
      if (st._aiPlannedTarget && st._aiPlannedTarget.type === "corner") {
        const pt = st._aiPlannedTarget;
        st._aiPlannedTarget = null;
        const pws = cornerPowers(pt.x, pt.y);
        pushAimCandidate(b, pt.x, pt.y, [pws[0], pws[1], pws[2], clamp(pws[2] + 0.08, 0.36, 0.78)], false);
      }

      // 2. Pases/centros directos y perfilados hacia cada compañero atacante en campo rival
      const mates = st.buttons
        .filter((m) => !m.expelled && m.team === aiTeam && !m.isGK && m.id !== b.id && (side === -1 ? m.x > C.CENTER_X : m.x < C.CENTER_X))
        .sort((a, m2) => hypot(a.x - oppGoalX, a.y - C.CENTER_Y) - hypot(m2.x - oppGoalX, m2.y - C.CENTER_Y));

      for (const m of mates.slice(0, 5)) {
        // Directo al compañero
        pushAimCandidate(b, m.x, m.y, cornerPowers(m.x, m.y), false);
        // Ligeramente adelantado hacia su pierna de remate al arco
        const setX = clamp(m.x - fwdSign * 2.6, 10, C.PITCH_W - 10);
        const setY = clamp(m.y + (C.CENTER_Y - m.y) * 0.12, 12, C.PITCH_H - 12);
        pushAimCandidate(b, setX, setY, cornerPowers(setX, setY).slice(0, 2), false);
      }

      // 3. Zonas clave de peligro: córner corto, media luna, punto penal y segundo palo
      const cornerPockets = [
        { x: oppGoalX - fwdSign * 17.5, y: fromTop ? 20 : C.PITCH_H - 20 }, // Córner corto
        { x: oppGoalX - fwdSign * 31.0, y: fromTop ? 34 : C.PITCH_H - 34 }, // Borde área cercano
        { x: oppGoalX - fwdSign * 32.0, y: C.CENTER_Y },                    // Media luna central
        { x: oppGoalX - fwdSign * 31.0, y: fromTop ? 64 : C.PITCH_H - 64 }, // Borde área lejano
        { x: oppGoalX - fwdSign * 19.5, y: C.CENTER_Y },                    // Punto penal
        { x: oppGoalX - fwdSign * 14.0, y: fromTop ? 61 : C.PITCH_H - 61 }, // Segundo palo
      ];
      for (const p of cornerPockets) {
        const tx = clamp(p.x, 10, C.PITCH_W - 10);
        const ty = clamp(p.y, 12, C.PITCH_H - 12);
        pushAimCandidate(b, tx, ty, cornerPowers(tx, ty), false);
      }

      // 4. En niveles altos, si el lanzador tiene buena elevación, evaluar 2 centros cerrados al área chica / segundo palo
      if (cfg.lvl >= 4 && b.attrs.angulo_borde >= 10) {
        const farPostY = fromTop ? C.GOAL_Y2 - 2.2 : C.GOAL_Y1 + 2.2;
        pushAimCandidate(b, oppGoalX - fwdSign * 4.5, farPostY, [0.46, 0.58], false);
        pushAimCandidate(b, oppGoalX - fwdSign * 7.5, C.CENTER_Y, [0.42, 0.54], false);
      }
    } else if (isGoalKick) {
      const fwdSign = side === -1 ? 1 : -1;
      // Elegir EXCLUSIVAMENTE botones ubicados DETRÁS de la pelota (hacia el arco propio) para patear hacia ADELANTE
      const behindBtns = eligible
        .filter((b) => (st.ball.x - b.x) * fwdSign > 0.4)
        .sort((a, b) => {
          const aPref = st._aiGoalKickTakerId && a.id === st._aiGoalKickTakerId ? -30 : 0;
          const bPref = st._aiGoalKickTakerId && b.id === st._aiGoalKickTakerId ? -30 : 0;
          return (hypot(a.x - st.ball.x, a.y - st.ball.y) + aPref) - (hypot(b.x - st.ball.x, b.y - st.ball.y) + bPref);
        });
      const gkPool = behindBtns.length > 0 ? behindBtns.slice(0, 3) : rankedBtns.slice(0, 2);
      st._aiGoalKickTakerId = null;

      const txLong = side === -1 ? C.CENTER_X + 38 : C.CENTER_X - 38;
      const txMid = side === -1 ? C.CENTER_X + 6 : C.CENTER_X - 6;
      const forwardMates = st.buttons
        .filter((m) => !m.expelled && m.team === aiTeam && !m.isGK && (m.x - st.ball.x) * fwdSign > 16)
        .sort((a, b) => hypot(a.x - st.ball.x, a.y - st.ball.y) - hypot(b.x - st.ball.x, b.y - st.ball.y))
        .slice(0, 4);

      for (let ki = 0; ki < gkPool.length; ki++) {
        const b = gkPool[ki];
        const pushForwardGoalKick = (tx, ty, pows) => {
          const bdx = tx - st.ball.x;
          const bdy = ty - st.ball.y;
          const bd = hypot(bdx, bdy) || 1;
          const aimX = st.ball.x - (bdx / bd) * (b.r + C.BALL_R * 0.80);
          const aimY = st.ball.y - (bdy / bd) * (b.r + C.BALL_R * 0.80);
          let dirX = aimX - b.x;
          let dirY = aimY - b.y;
          if (hypot(dirX, dirY) < 0.6) {
            dirX = st.ball.x - b.x;
            dirY = st.ball.y - b.y;
          }
          const dLen = hypot(dirX, dirY);
          // Jamás permitir un disparo hacia el propio arco/línea de fondo en un saque de arco
          if (dLen < 0.2 || (dirX / dLen) * fwdSign <= 0.15) return;
          const ang = Math.atan2(dirY, dirX);
          for (const p of pows) {
            candidates.push({ btnId: b.id, angle: ang, power: clamp(p, 0.35, 1.0), isPos: false });
          }
        };

        // 1. Saques largos a los 5 carriles
        for (const ty of [16, 32, 50, 68, 84]) {
          pushForwardGoalKick(txLong, ty, ki === 0 ? [0.68, 0.82, 0.94] : [0.78, 0.92]);
        }
        // 2. Salida a media cancha abierta
        for (const ty of [20, 50, 80]) {
          pushForwardGoalKick(txMid, ty, [0.52, 0.68]);
        }
        // 3. Pases seguros a compañeros libres adelantados
        for (const m of forwardMates) {
          if (m.id === b.id) continue;
          pushForwardGoalKick(clamp(m.x + fwdSign * 4, 14, C.PITCH_W - 14), m.y, [0.54, 0.72]);
        }
        // 4. Disparo recto sobre el centro de la pelota si el pateador está claramente detrás
        if ((st.ball.x - b.x) * fwdSign > 1.0) {
          const directAng = Math.atan2(st.ball.y - b.y, st.ball.x - b.x);
          if (Math.cos(directAng) * fwdSign > 0.25) {
            candidates.push({ btnId: b.id, angle: directAng, power: 0.78, isPos: false });
            candidates.push({ btnId: b.id, angle: directAng, power: 0.92, isPos: false });
          }
        }
      }
    } else {
      // JUEGO ABIERTO / TIRO LIBRE / CÓRNER
      const oppGK = st.buttons.find((b) => b.team !== aiTeam && b.isGK && !b.expelled);
      const goalTargets = [];
      if (canScore) {
        const n = cfg.goalSamples;
        for (let i = 0; i < n; i++) {
          const t = n === 1 ? 0.5 : i / (n - 1);
          const gy = C.GOAL_Y1 + 2.2 + t * (C.GOAL_W - 4.4);
          const awayFromGk = oppGK ? Math.abs(gy - oppGK.y) : 5;
          goalTargets.push({ x: oppGoalX, y: gy, sort: awayFromGk });
        }
        goalTargets.sort((a, b) => b.sort - a.sort);
      }

      // Compañeros bien ubicados en ataque para pases filtrados
      const forwardMates = st.buttons
        .filter((m) => !m.expelled && m.team === aiTeam && !m.isGK && (side === -1 ? m.x > C.CENTER_X - 8 : m.x < C.CENTER_X + 8))
        .sort((a, b) => (side === -1 ? b.x - a.x : a.x - b.x))
        .slice(0, 3);

      const fwdSign = side === -1 ? 1 : -1;
      const advTargets = [
        { x: clamp(st.ball.x + fwdSign * 58, 12, C.PITCH_W - 12), y: 22 },
        { x: clamp(st.ball.x + fwdSign * 58, 12, C.PITCH_W - 12), y: 50 },
        { x: clamp(st.ball.x + fwdSign * 58, 12, C.PITCH_W - 12), y: 78 },
      ];

      // PASADA 1 (PRIORIDAD): Tiros al arco de botones realmente perfilados hacia el arco rival
      // (evaluados PRIMERO dentro del presupuesto para que un rematador lejano alineado jamás quede afuera)
      if (canScore) {
        const hasAlignedShooter = rankedBtns.some((btn) => (btnGoalAlign.get(btn.id) || 0) >= 0.25);
        for (let bi = 0; bi < rankedBtns.length; bi++) {
          const b = rankedBtns[bi];
          const align = btnGoalAlign.get(b.id) || 0;
          // Saltear punteros paralelos / de espaldas cuando existen otros jugadores con ángulo real de gol
          if (hasAlignedShooter && align < 0.22) continue;

          const dBall = hypot(st.ball.x - b.x, st.ball.y - b.y);
          const directBallAng = Math.atan2(st.ball.y - b.y, st.ball.x - b.x);
          const isLongShot = dBall > 34 || gdAll > 62;

          let gPow;
          if (bi === 0 || align >= 0.62) {
            if (isLongShot) {
              gPow = b.attrs.angulo_borde >= 13 ? [0.62, 0.74, 0.86, 0.96] : [0.72, 0.84, 0.94, 1.0];
            } else {
              gPow = b.attrs.angulo_borde >= 12 ? [0.48, 0.60, 0.74, 0.88] : [0.58, 0.72, 0.86, 0.98];
            }
          } else {
            gPow = isLongShot ? [0.80, 0.94] : [0.72, 0.88];
          }
          const maxG = (bi === 0 || align >= 0.62) ? goalTargets.length : Math.min(3, goalTargets.length);
          for (let gi = 0; gi < maxG; gi++) {
            pushAimCandidate(b, goalTargets[gi].x, goalTargets[gi].y, gPow, false);
          }
          // También probar tiro directo sobre el centro de la pelota (ideal cuando está bien alineado, incluso de lejos)
          candidates.push({ btnId: b.id, angle: directBallAng, power: isLongShot ? 0.88 : 0.78, isPos: false });
          candidates.push({ btnId: b.id, angle: directBallAng, power: isLongShot ? 0.98 : 0.94, isPos: false });
        }
      }

      // PASADA 2: Pases filtrados, avances y jugadas de posicionamiento
      for (let bi = 0; bi < rankedBtns.length; bi++) {
        const b = rankedBtns[bi];
        const dBall = hypot(st.ball.x - b.x, st.ball.y - b.y);

        // B) Pases filtrados a compañeros adelantados (dejándoles la pelota perfilada al arco!)
        for (const m of forwardMates) {
          if (m.id === b.id) continue;
          const passX = clamp(m.x + fwdSign * 6.5, 10, C.PITCH_W - 10);
          const passDist = hypot(passX - st.ball.x, m.y - st.ball.y);
          const estPow = clamp(0.38 + dBall * 0.004 + passDist * 0.0055, 0.42, 0.88);
          pushAimCandidate(b, passX, m.y, [estPow, clamp(estPow + 0.14, 0.45, 0.94)], false);
        }

        // C) Avances / despejes a carriles abiertos
        if (bi < 2) {
          for (const at of advTargets) {
            pushAimCandidate(b, at.x, at.y, [0.68, 0.88], false);
          }
        }

        // D) Jugadas tácticas de posicionamiento (acomodar botón detrás de pelota o BLOQUEAR carril de gol del humano)
        if (bi < 2) {
          // 1. Perfilarse detrás de la pelota hacia el arco rival
          const gdx = oppGoalX - st.ball.x;
          const gdy = C.CENTER_Y - st.ball.y;
          const gd = hypot(gdx, gdy) || 1;
          const setupX = clamp(st.ball.x - (gdx / gd) * (b.r + 7.5), b.r + 2, C.PITCH_W - b.r - 2);
          const setupY = clamp(st.ball.y - (gdy / gd) * (b.r + 7.5), b.r + 2, C.PITCH_H - b.r - 2);
          const sDist = hypot(setupX - b.x, setupY - b.y);
          if (sDist > 3 && sDist < 48) {
            pushAimCandidate(b, setupX, setupY, [clamp(sDist / 66, 0.22, 0.56)], true);
          }
        }
      }

      // E) Bloqueo defensivo inteligente: si la pelota está en campo propio de la IA (peligro real!),
      //    probar deslizar un defensor libre directamente sobre la línea entre la pelota y el arco propio!
      const ballInOwnHalf = !BG.Rules.isInOpponentHalf(st.ball.x, aiTeam, st.teamSides);
      if (ballInOwnHalf && cfg.lvl >= 4) {
        const blockX = st.ball.x * 0.55 + ownGoalX * 0.45;
        const blockY = st.ball.y * 0.6 + C.CENTER_Y * 0.4;
        const defenders = eligible
          .filter((b) => !b.isGK)
          .sort((a, b) => hypot(a.x - blockX, a.y - blockY) - hypot(b.x - blockX, b.y - blockY))
          .slice(0, 2);
        for (const def of defenders) {
          const dBlk = hypot(blockX - def.x, blockY - def.y);
          if (dBlk > 3 && dBlk < 55) {
            pushAimCandidate(def, blockX, blockY, [clamp(dBlk / 64, 0.24, 0.60)], true);
          }
        }
      }
    }

    return {
      key: `${st.shotCount}|${st.phase}|${st.currentTurn}|${st.currentShotType}`,
      cfg,
      aw,
      eligible,
      isCorner,
      candidates,
      limit: Math.min(candidates.length, cfg.maxCandidates),
      candIdx: 0,
      scoredList: [],
      bestCand: null,
      bestScore: -1e9,
      foundVerifiedGoal: false,
      stage: "cands", // 'cands' -> 'refine_init' -> 'refine' -> 'discipline_init' -> 'discipline' -> 'done'
      refineQueue: [],
      refineIdx: 0,
      discIdx: 0,
      chosenCand: null,
      totalWorkMs: 0,
    };
  }

  function advanceSimulatedAiJob(st, job, sliceBudgetMs) {
    if (!job || job.stage === "done") return true;
    const cfg = job.cfg;
    const sliceStart = performance.now();
    const maxSlice = Number.isFinite(sliceBudgetMs) && sliceBudgetMs > 0 ? sliceBudgetMs : 6.5;

    while (job.stage !== "done") {
      if (job.stage === "cands") {
        while (job.candIdx < job.limit) {
          const i = job.candIdx;
          if (i > 12 && job.totalWorkMs + (performance.now() - sliceStart) > cfg.budgetMs * 0.72) {
            job.stage = "refine_init";
            break;
          }
          const cand = job.candidates[i];
          job.candIdx++;
          const sim = simulateCandidateShot(st, cand.btnId, cand.angle, cand.power, cfg.simDt);
          if (sim) {
            const sc = scoreSimulatedOutcome(st, sim, cfg, job.aw, cand.isPos);
            job.scoredList.push({ cand, sc });
            if (sc > job.bestScore) {
              job.bestScore = sc;
              job.bestCand = cand;
              if (sc >= 4800) job.foundVerifiedGoal = true;
            }
            // En Nivel 3-4, si ya encontró un gol limpio sin contacto rival, acelerar respuesta
            if (cfg.lvl <= 4 && sc >= 5380) {
              job.stage = "refine_init";
              break;
            }
          }
          if (performance.now() - sliceStart >= maxSlice) {
            job.totalWorkMs += performance.now() - sliceStart;
            return false;
          }
        }
        if (job.stage === "cands" && job.candIdx >= job.limit) {
          job.stage = "refine_init";
        }
      } else if (job.stage === "refine_init") {
        if (cfg.refineSteps > 0 && job.scoredList.length > 0 && job.totalWorkMs + (performance.now() - sliceStart) < cfg.budgetMs * 0.90) {
          job.scoredList.sort((a, b) => b.sc - a.sc);
          const seeds = job.scoredList.filter((x) => x.sc > -100).slice(0, job.foundVerifiedGoal ? 1 : 2);
          const refineOffsets = cfg.lvl >= 5
            ? [
                { da: -0.048, dp: 0 }, { da: 0.048, dp: 0 },
                { da: -0.024, dp: 0 }, { da: 0.024, dp: 0 },
                { da: -0.012, dp: 0 }, { da: 0.012, dp: 0 },
                { da: 0, dp: -0.08 }, { da: 0, dp: 0.08 },
                { da: -0.022, dp: -0.06 }, { da: 0.022, dp: -0.06 },
                { da: -0.022, dp: 0.06 }, { da: 0.022, dp: 0.06 },
                { da: -0.008, dp: -0.04 }, { da: 0.008, dp: 0.04 },
              ]
            : [
                { da: -0.04, dp: 0 }, { da: 0.04, dp: 0 },
                { da: -0.018, dp: 0 }, { da: 0.018, dp: 0 },
                { da: 0, dp: -0.08 }, { da: 0, dp: 0.08 },
                { da: -0.02, dp: 0.05 }, { da: 0.02, dp: 0.05 },
              ];
          const queue = [];
          for (const s of seeds) {
            for (const off of refineOffsets) {
              if (queue.length >= cfg.refineSteps) break;
              queue.push({
                btnId: s.cand.btnId,
                angle: s.cand.angle + off.da,
                power: clamp(s.cand.power + off.dp, 0.16, 1.0),
                isPos: s.cand.isPos,
              });
            }
          }
          job.refineQueue = queue;
          job.refineIdx = 0;
          job.stage = queue.length > 0 ? "refine" : "discipline_init";
        } else {
          job.stage = "discipline_init";
        }
      } else if (job.stage === "refine") {
        const refineDt = cfg.lvl >= 5 ? 1 / 120 : cfg.simDt;
        while (job.refineIdx < job.refineQueue.length) {
          if (job.totalWorkMs + (performance.now() - sliceStart) > cfg.budgetMs * 0.94) {
            job.stage = "discipline_init";
            break;
          }
          const rCand = job.refineQueue[job.refineIdx++];
          const sim = simulateCandidateShot(st, rCand.btnId, rCand.angle, rCand.power, refineDt);
          if (sim) {
            const sc = scoreSimulatedOutcome(st, sim, cfg, job.aw, rCand.isPos);
            job.scoredList.push({ cand: rCand, sc });
            if (sc > job.bestScore) {
              job.bestScore = sc;
              job.bestCand = rCand;
            }
          }
          if (performance.now() - sliceStart >= maxSlice) {
            job.totalWorkMs += performance.now() - sliceStart;
            return false;
          }
        }
        if (job.stage === "refine" && job.refineIdx >= job.refineQueue.length) {
          job.stage = "discipline_init";
        }
      } else if (job.stage === "discipline_init") {
        job.scoredList.sort((a, b) => b.sc - a.sc);
        job.discIdx = 0;
        job.stage = "discipline";
      } else if (job.stage === "discipline") {
        const checkLimit = Math.min(job.scoredList.length, 10);
        let checksThisSlice = 0;
        while (job.discIdx < checkLimit) {
          const item = job.scoredList[job.discIdx++];
          if (item.sc <= -1200) break;
          checksThisSlice++;
          if (isCandidateDisciplineSafe(st, item.cand, cfg)) {
            job.chosenCand = item.cand;
            job.stage = "done";
            break;
          }
          if (checksThisSlice >= 2 && performance.now() - sliceStart >= maxSlice) {
            job.totalWorkMs += performance.now() - sliceStart;
            return false;
          }
        }
        if (job.stage !== "done") {
          job.chosenCand = findGuaranteedSafeMove(st, job.eligible, cfg) || job.bestCand;
          job.stage = "done";
        }
      }
    }

    job.totalWorkMs += performance.now() - sliceStart;
    return true;
  }

  function finalizeSimulatedAiJob(st, job) {
    if (!job || !job.chosenCand) {
      return executeHeuristicAiShot(st, job ? job.cfg : getLevelCfg(st));
    }
    const executed = applyHumanShotError(job.chosenCand.angle, job.chosenCand.power, job.cfg, job.isCorner ? 1.12 : 1.0);
    return BG.Rules.executeShot(st, job.chosenCand.btnId, Math.cos(executed.angle), Math.sin(executed.angle), executed.power, 0);
  }

  function executeSimulatedAiShot(st, cfg) {
    const job = prepareSimulatedAiJob(st, cfg);
    if (!job) return false;
    if (job.immediateExecuted) return true;
    advanceSimulatedAiJob(st, job, Infinity);
    return finalizeSimulatedAiJob(st, job);
  }

  function cancelAiThinking() {
    activeAiJob = null;
  }

  function stepAiThinking(st, readyToFire, sliceBudgetMs) {
    if (!isAiTurn(st)) {
      activeAiJob = null;
      return { acted: false, busy: false };
    }
    const cfg = getLevelCfg(st);
    if (st.phase !== "PLAYING" || !cfg.useSim) {
      activeAiJob = null;
      if (!readyToFire) return { acted: false, busy: false };
      return { acted: !!performAiStep(st), busy: false };
    }
    const jobKey = `${st.shotCount}|${st.phase}|${st.currentTurn}|${st.currentShotType}`;
    if (!activeAiJob || activeAiJob.key !== jobKey) {
      activeAiJob = prepareSimulatedAiJob(st, cfg);
      if (!activeAiJob) return { acted: false, busy: false };
      if (activeAiJob.immediateExecuted) {
        activeAiJob = null;
        return { acted: true, busy: false };
      }
    }
    if (activeAiJob.stage !== "done") {
      advanceSimulatedAiJob(st, activeAiJob, sliceBudgetMs || 6.5);
    }
    if (activeAiJob.stage === "done" && readyToFire) {
      const doneJob = activeAiJob;
      activeAiJob = null;
      return { acted: !!finalizeSimulatedAiJob(st, doneJob), busy: false };
    }
    return { acted: false, busy: activeAiJob.stage !== "done" };
  }

  // ==================== MOTOR HEURÍSTICO CLÁSICO (NIVELES 1 Y 2) ====================

  function executeHeuristicAiShot(st, cfg) {
    const aiTeam = st.aiTeam;
    const side = st.teamSides[aiTeam];
    const oppGoalX = side === -1 ? C.PITCH_W : 0;
    const ownGoalX = side === -1 ? 0 : C.PITCH_W;
    const isGoalKick = st.currentShotType === "goalkick";
    const isPenalty = st.currentShotType === "penalty" || st.currentShotType === "shootout_penalty";
    const isKickoff = st.currentShotType === "kickoff";
    const isThrowIn = st.currentShotType === "throwin";
    const isCorner = st.currentShotType === "corner";
    const canScore = isPenalty || BG.Rules.isInOpponentHalf(st.ball.x, aiTeam, st.teamSides);

    const eligible = st.buttons.filter((b) => BG.Rules.canSelectButtonToShoot(st, b));
    if (eligible.length === 0) return false;

    if (isPenalty && st._aiPenaltyPlan) {
      const plan = st._aiPenaltyPlan;
      st._aiPenaltyPlan = null;
      const taker = eligible[0];
      const spread = plan.spread !== undefined ? plan.spread : 1.6;
      const ty = clamp(plan.targetY + (Math.random() - 0.5) * 2 * spread, C.GOAL_Y1 + 2.2, C.GOAL_Y2 - 2.2);
      const bdx = oppGoalX - st.ball.x;
      const bdy = ty - st.ball.y;
      const bd = hypot(bdx, bdy) || 1;
      const aimX = st.ball.x - (bdx / bd) * (taker.r + C.BALL_R * 0.78);
      const aimY = st.ball.y - (bdy / bd) * (taker.r + C.BALL_R * 0.78);
      let dirX = aimX - taker.x;
      let dirY = aimY - taker.y;
      if (hypot(dirX, dirY) < 0.6) {
        dirX = st.ball.x - taker.x;
        dirY = st.ball.y - taker.y;
      }
      const jitter = (Math.random() - 0.5) * 2 * Math.max(0.005, cfg.aimJitter);
      const ang = Math.atan2(dirY, dirX) + jitter;
      const pow = clamp(plan.power || 0.76, 0.58, 0.88);
      return BG.Rules.executeShot(st, taker.id, Math.cos(ang), Math.sin(ang), pow, 0);
    }

    if ((isKickoff || isThrowIn || isCorner) && st._aiPlannedTarget) {
      const plan = st._aiPlannedTarget;
      st._aiPlannedTarget = null;
      const taker = eligible[0];
      const bdx = plan.x - st.ball.x;
      const bdy = plan.y - st.ball.y;
      const bd = hypot(bdx, bdy) || 1;
      const aimX = st.ball.x - (bdx / bd) * (taker.r + C.BALL_R * 0.72);
      const aimY = st.ball.y - (bdy / bd) * (taker.r + C.BALL_R * 0.72);
      let dirX = aimX - taker.x;
      let dirY = aimY - taker.y;
      if (hypot(dirX, dirY) < 0.6) {
        dirX = st.ball.x - taker.x;
        dirY = st.ball.y - taker.y;
      }
      const baseAng = Math.atan2(dirY, dirX);
      const basePow = isKickoff
        ? clamp(0.54 + bd * 0.0045, 0.56, 0.78)
        : isCorner
        ? clamp(0.24 + bd * 0.0046, 0.26, 0.60)
        : clamp(0.24 + bd * 0.0048, 0.26, 0.58);
      const executed = applyHumanShotError(baseAng, basePow, cfg, isCorner ? 1.15 : 1.0);
      return BG.Rules.executeShot(st, taker.id, Math.cos(executed.angle), Math.sin(executed.angle), executed.power, 0);
    }

    if (isGoalKick) {
      const fwdSign = side === -1 ? 1 : -1;
      const behindEligible = eligible.filter((b) => (st.ball.x - b.x) * fwdSign > 0.4);
      const gkPool = behindEligible.length > 0 ? behindEligible : eligible;
      let bestGK = gkPool[0];
      let bestDist = 1e9;
      for (const b of gkPool) {
        const pref = st._aiGoalKickTakerId && b.id === st._aiGoalKickTakerId ? -25 : 0;
        const d = hypot(b.x - st.ball.x, b.y - st.ball.y) + pref;
        if (d < bestDist) { bestDist = d; bestGK = b; }
      }
      st._aiGoalKickTakerId = null;
      const targetX = side === -1 ? C.CENTER_X + 32 : C.CENTER_X - 32;
      const topObs = analyzeBallLineObstacles(st.buttons, aiTeam, st.ball.x, st.ball.y, targetX, 24).count;
      const midObs = analyzeBallLineObstacles(st.buttons, aiTeam, st.ball.x, st.ball.y, targetX, 50).count;
      const botObs = analyzeBallLineObstacles(st.buttons, aiTeam, st.ball.x, st.ball.y, targetX, 76).count;
      let targetY = 50;
      if (cfg.lvl >= 2) {
        const minO = Math.min(topObs, midObs, botObs);
        targetY = minO === topObs ? 24 : minO === botObs ? 76 : 50;
      }
      const bdx = targetX - st.ball.x;
      const bdy = targetY - st.ball.y;
      const bd = hypot(bdx, bdy) || 1;
      const aimX = st.ball.x - (bdx / bd) * (bestGK.r + C.BALL_R * 0.75);
      const aimY = st.ball.y - (bdy / bd) * (bestGK.r + C.BALL_R * 0.75);
      let dirX = aimX - bestGK.x;
      let dirY = aimY - bestGK.y;
      if (hypot(dirX, dirY) < 0.7 || dirX * fwdSign <= 0) {
        dirX = st.ball.x - bestGK.x;
        dirY = st.ball.y - bestGK.y;
      }
      if (dirX * fwdSign <= 0) {
        dirX = fwdSign;
        dirY = 0;
      }
      const jitter = (Math.random() - 0.5) * 2 * cfg.aimJitter;
      const ang = Math.atan2(dirY, dirX) + jitter;
      return BG.Rules.executeShot(st, bestGK.id, Math.cos(ang), Math.sin(ang), cfg.gkClearPower, 0);
    }

    const targets = [];
    const oppGK = st.buttons.find((b) => b.team !== aiTeam && b.isGK && !b.expelled);

    if (canScore) {
      const n = cfg.goalSamples;
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0.5 : i / (n - 1);
        const gy = C.GOAL_Y1 + 2.6 + t * (C.GOAL_W - 5.2);
        const distFromGK = oppGK ? Math.abs(gy - oppGK.y) : 5;
        targets.push({ x: oppGoalX, y: gy, kind: "goal", priority: 100 + distFromGK * 4.5 });
      }
    } else {
      const advX = side === -1 ? Math.min(C.PITCH_W - 22, st.ball.x + 56) : Math.max(22, st.ball.x - 56);
      targets.push({ x: advX, y: clamp(st.ball.y, 18, 82), kind: "advance", priority: 40 });
      if (cfg.lvl >= 2) {
        targets.push({ x: advX, y: 24, kind: "advance", priority: 38 });
        targets.push({ x: advX, y: 76, kind: "advance", priority: 38 });
      }
      if (cfg.smartPass) {
        const forwardMates = st.buttons.filter(
          (m) => !m.expelled && m.team === aiTeam && !m.isGK && (side === -1 ? m.x > C.CENTER_X + 4 : m.x < C.CENTER_X - 4)
        );
        for (const m of forwardMates) {
          targets.push({ x: clamp(m.x + (side === -1 ? 4 : -4), 12, C.PITCH_W - 12), y: m.y, kind: "pass", priority: 52 });
        }
      }
    }

    let bestPlan = null;
    let bestScore = -1e9;
    for (const b of eligible) {
      const distToBall = hypot(st.ball.x - b.x, st.ball.y - b.y);
      const gkFarPenalty = b.isGK && hypot(st.ball.x - ownGoalX, st.ball.y - C.CENTER_Y) > 25 ? 110 : 0;
      for (const tgt of targets) {
        const bdx = tgt.x - st.ball.x;
        const bdy = tgt.y - st.ball.y;
        const bd = hypot(bdx, bdy) || 1;
        const bnx = bdx / bd;
        const bny = bdy / bd;
        const aimX = st.ball.x - bnx * (b.r + C.BALL_R * 0.78);
        const aimY = st.ball.y - bny * (b.r + C.BALL_R * 0.78);
        const align = ((st.ball.x - b.x) * bnx + (st.ball.y - b.y) * bny) / (distToBall || 1);
        const hitsRival = pathHitsRival(st.buttons, aiTeam, b.x, b.y, st.ball.x, st.ball.y, b.r, cfg.foulMargin + 0.8, 3.0);
        const hitsMate = pathHitsOwnTeammate(st.buttons, aiTeam, b.id, b.x, b.y, st.ball.x, st.ball.y, b.r);
        const obs = analyzeBallLineObstacles(st.buttons, aiTeam, st.ball.x, st.ball.y, tgt.x, tgt.y);
        const canLoftOver = b.attrs.angulo_borde > 1 && b.phys.maxLoftFactor >= 0.35;
        const obsPenalty = obs.count === 0 ? 0 : canLoftOver ? obs.count * 12 : obs.count * 45;
        const cardMult = (b.yellowCards || 0) >= 1 ? 1.8 : 1.0;

        const alignScore = tgt.kind === "goal"
          ? align * 125 + (align < 0.30 ? -95 : align >= 0.72 ? 40 : 0)
          : align * 70;
        const distPenalty = distToBall * (tgt.kind === "goal" ? 0.50 : 0.90);
        let score = tgt.priority + alignScore - distPenalty - (hitsRival ? cfg.foulPenalty * cardMult : 0) - (hitsMate ? 45 : 0) - obsPenalty - gkFarPenalty;
        if (tgt.kind === "goal") {
          const elevBonus = obs.count > 0
            ? (b.attrs.angulo_borde >= 6 && b.attrs.angulo_borde <= 15 ? b.attrs.angulo_borde * 1.1 : -8)
            : (b.attrs.angulo_borde <= 13 ? 8 : -10);
          score += (b.attrs.dureza * 0.6 + b.attrs.peso * 0.5) + b.attrs.limado * 0.7 + elevBonus;
        }
        if (score > bestScore) {
          bestScore = score;
          bestPlan = { btn: b, tgt, aimX, aimY, align, distToBall, hitsRival };
        }
      }
    }

    if (!bestPlan) return false;
    const b = bestPlan.btn;
    let dirX, dirY, power;
    const isDirectClean = bestPlan.align > (cfg.lvl >= 2 ? 0.32 : 0.20) && !bestPlan.hitsRival;
    if (isDirectClean) {
      dirX = bestPlan.aimX - b.x;
      dirY = bestPlan.aimY - b.y;
      if (hypot(dirX, dirY) < 0.7) { dirX = st.ball.x - b.x; dirY = st.ball.y - b.y; }
      if (bestPlan.tgt.kind === "goal") {
        const distGoal = hypot(bestPlan.tgt.x - st.ball.x, bestPlan.tgt.y - st.ball.y);
        const maxPow = b.attrs.angulo_borde >= 14 ? (distGoal > 55 ? 0.86 : 0.72) : 0.96;
        power = clamp(0.50 + bestPlan.distToBall * 0.0062 + distGoal * 0.0040, 0.48, maxPow);
      } else {
        power = clamp(0.48 + bestPlan.distToBall * 0.0068, 0.44, b.attrs.angulo_borde >= 15 ? 0.76 : 0.88);
      }
    } else {
      const bdx = oppGoalX - st.ball.x;
      const bdy = C.CENTER_Y - st.ball.y;
      const bd = hypot(bdx, bdy) || 1;
      const safeX = clamp(st.ball.x - (bdx / bd) * (b.r + 7.5), b.r + 2, C.PITCH_W - b.r - 2);
      const safeY = clamp(st.ball.y - (bdy / bd) * (b.r + 7.5), b.r + 2, C.PITCH_H - b.r - 2);
      let mover = b;
      let tx = safeX;
      let ty = safeY;
      if (cfg.lvl >= 2 && pathHitsRival(st.buttons, aiTeam, b.x, b.y, safeX, safeY, b.r, cfg.foulMargin, 2)) {
        const cleanMover = eligible.find(
          (cand) => !cand.isGK && !pathHitsRival(st.buttons, aiTeam, cand.x, cand.y, safeX, safeY, cand.r, cfg.foulMargin, 2)
        );
        if (cleanMover) {
          mover = cleanMover;
        } else {
          tx = clamp(b.x + (side === -1 ? 8 : -8), b.r + 2, C.PITCH_W - b.r - 2);
          ty = clamp(b.y + (b.y > C.CENTER_Y ? -10 : 10), b.r + 2, C.PITCH_H - b.r - 2);
        }
      }
      dirX = tx - mover.x;
      dirY = ty - mover.y;
      power = clamp(hypot(dirX, dirY) / 72, 0.20, 0.52);
      const jitter = (Math.random() - 0.5) * 2 * cfg.aimJitter;
      const ang = Math.atan2(dirY, dirX) + jitter;
      return BG.Rules.executeShot(st, mover.id, Math.cos(ang), Math.sin(ang), power, 0);
    }

    const executed = applyHumanShotError(Math.atan2(dirY, dirX), power, cfg, 1.0);
    return BG.Rules.executeShot(st, b.id, Math.cos(executed.angle), Math.sin(executed.angle), executed.power, 0);
  }

  BG.AI = {
    LEVEL_CONFIG,
    isAiTurn,
    performAiStep,
    stepAiThinking,
    cancelAiThinking,
    recordShotOutcome,
    recordMatchFinished,
    getMemorySummary,
    resetMemory,
  };
})(window.BotonGame);
