/**
 * BotonGame - Modo Desafíos / Entrenamiento (28 retos cortos, educativos y rejugables)
 * Categorías:
 *  - basics    (6): Fundamentos y Reglas Oficiales
 *  - freekicks (6): Tiros Libres y Elevación
 *  - setpieces (6): Córners y Pelota Parada
 *  - clutch    (5): Última Jugada y Táctica
 *  - penalties (5): Penales y Arquero
 *
 * Incluye posicionamiento previo de pelota y pateador en TODOS los tiros de pelota parada.
 * Persiste progreso (completados e intentos) en localStorage.
 */
window.BotonGame = window.BotonGame || {};

(function (BG) {
  "use strict";

  const C = BG.Physics.CONST;
  const STORAGE_KEY = "botonfutbol_challenges_v1";

  const SET_PIECE_SHOT_TYPES = new Set(["freekick", "corner", "throwin", "penalty", "goalkick"]);

  const CATEGORIES = [
    { id: "all",       icon: "🎯", label: "Todos (28)" },
    { id: "basics",    icon: "🎓", label: "Fundamentos" },
    { id: "freekicks", icon: "🧱", label: "Tiros Libres" },
    { id: "setpieces", icon: "🚩", label: "Córners y Pelota Parada" },
    { id: "clutch",    icon: "⏱️", label: "Última Jugada" },
    { id: "penalties", icon: "🧤", label: "Penales y Arquero" },
  ];

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function hypot(dx, dy) {
    return Math.hypot(dx, dy);
  }

  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function saveProgress(prog) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prog || {}));
    } catch (_) {}
  }

  function isCompleted(id) {
    const p = loadProgress();
    return !!(p[id] && p[id].completed);
  }

  function markAttempt(id, won) {
    const p = loadProgress();
    if (!p[id]) p[id] = { completed: false, attempts: 0, wins: 0 };
    p[id].attempts = (p[id].attempts || 0) + 1;
    if (won) {
      p[id].completed = true;
      p[id].wins = (p[id].wins || 0) + 1;
      p[id].completedAt = Date.now();
    }
    saveProgress(p);
    return p;
  }

  function getStats() {
    const p = loadProgress();
    let done = 0;
    for (const c of CHALLENGES) {
      if (p[c.id] && p[c.id].completed) done++;
    }
    return { completed: done, total: CHALLENGES.length, map: p };
  }

  /**
   * Utilidades para posicionar rápidamente escenarios deterministas sobre la mesa real (165 x 100 cm).
   * Equipo 0 = Usuario (ataca hacia x = 165). Equipo 1 = IA/Rival (defiende x = 165, ataca x = 0).
   */
  function parkUnusedButtons(st, keepIds) {
    const keep = new Set(keepIds);
    let idx0 = 0;
    let idx1 = 0;
    for (const b of st.buttons) {
      b.vx = 0;
      b.vy = 0;
      b.yellowCards = 0;
      if (keep.has(b.id)) {
        b.expelled = false;
        continue;
      }
      // Esconder botones no usados del escenario sin romper el renderizador
      b.expelled = true;
      if (b.team === 0) {
        b.x = 6 + (idx0 % 4) * 5;
        b.y = 6 + Math.floor(idx0 / 4) * 5;
        idx0++;
      } else {
        b.x = C.PITCH_W - 6 - (idx1 % 4) * 5;
        b.y = C.PITCH_H - 6 - Math.floor(idx1 / 4) * 5;
        idx1++;
      }
    }
  }

  function setBtn(btn, x, y, attrsOverride) {
    if (!btn) return;
    btn.expelled = false;
    btn.x = x;
    btn.y = y;
    btn.vx = 0;
    btn.vy = 0;
    if (attrsOverride && BG.Attributes && typeof BG.Attributes.attrsToPhysics === "function") {
      btn.attrs = { ...btn.attrs, ...attrsOverride };
      btn.phys = BG.Attributes.attrsToPhysics(btn.attrs);
      btn.r = btn.phys.radius;
    }
  }

  function getTeamButtons(st, teamIdx) {
    const all = st.buttons.filter((b) => b.team === teamIdx);
    const gk = all.find((b) => b.isGK) || all[0];
    const field = all.filter((b) => b !== gk);
    return { gk, field };
  }

  function placeBall(st, x, y) {
    st.ball = BG.Physics.createBall(x, y);
  }

  function basePrep(st, chDef) {
    st.teamSides = [-1, 1];
    st.teams[0].score = chDef.initScore ? chDef.initScore[0] : 0;
    st.teams[1].score = chDef.initScore ? chDef.initScore[1] : 0;
    st.clockRunning = false;
    st.clockSec = chDef.initClockSec || 0;
    st.matchDurationSec = 300;
    st.matchDurationMin = 5;
    st.phase = "PLAYING";
    st.phaseTeam = 0;
    st.currentTurn = 0;
    st.forcedShooterId = null;
    st.currentShotType = chDef.shotType || "open";
    st.currentShotIsThrowIn = !!chDef.isThrowIn;
    st.throwInLockedBtnId = [null, null];
    st.setupContext = null;
    st.setupTimerSec = 0;
    st.shotTimerSec = 0;
    st.goalBanner = null;
    st.tracker = null;
    st.shootout = null;
    st.showAimArrow = true;
    st.aimArrowLocked = false;
    st.aiDifficulty = chDef.aiDifficulty || 4;
  }

  /**
   * Activa la fase de acomodo previo para cualquier pelota parada en Modo Desafíos.
   * Permite arrastrar tanto la pelota (dentro de su zona reglamentaria) como el botón pateador.
   */
  function enterSetPieceSetup(st, def, shooterBtn, customBannerTitle, customBannerSub) {
    const shotType = def.shotType || "freekick";
    const phaseMap = {
      freekick: "FK_RIVAL_SHOOTER",
      corner: "CORNER_PICK_TAKER",
      throwin: "THROW_IN_PICK",
      penalty: "PENALTY_SHOOTER_PLACE",
      goalkick: "GOAL_KICK_DEF_PLACE",
    };
    const phase = phaseMap[shotType] || "FK_RIVAL_SHOOTER";
    const activeButtons0 = st.buttons.filter((b) => b.team === 0 && !b.expelled);
    const taker = shooterBtn || activeButtons0[0];

    st.phase = phase;
    st.phaseTeam = 0;
    st.currentTurn = 0;
    st.currentShotType = shotType;
    st.currentShotIsThrowIn = shotType === "throwin";
    st.forcedShooterId = null;
    st.selectedButtonId = taker ? taker.id : null;

    st.setupContext = {
      type: "challenge_setpiece",
      shotType,
      attTeam: 0,
      defTeam: 1,
      team: 0,
      defSide: shotType === "goalkick" ? -1 : 1,
      shooterId: taker ? taker.id : null,
      takerId: taker ? taker.id : null,
      shooterOrigPos: taker ? { id: taker.id, x: taker.x, y: taker.y } : null,
      takerOrigPos: taker ? { id: taker.id, x: taker.x, y: taker.y } : null,
      tx: st.ball.x,
      ty: st.ball.y,
      sideEdge: st.ball.y < C.CENTER_Y ? "top" : "bottom",
      // REGLA OFICIAL: Solo en Saque de Arco se mueve la pelota; en penal, tiro libre, córner y lateral se acomoda el botón pateador
      allowBallDrag: shotType === "goalkick",
      ballOriginX: st.ball.x,
      ballOriginY: st.ball.y,
    };

    if (customBannerTitle) {
      st.bannerText = customBannerTitle;
      st.bannerSubtext = customBannerSub || "Arrastrá tu pateador alrededor de la pelota para elegir el ángulo y tocá ✅ Confirmar.";
    } else if (shotType === "goalkick") {
      st.bannerText = `${def.icon} ${def.title} — Acomodá la pelota en el área`;
      st.bannerSubtext = "Arrastrá la pelota dentro de tu área grande y ubicá tu sacador; luego tocá ✅ Confirmar y Sacar.";
    } else {
      st.bannerText = `${def.icon} ${def.title} — Acomodá tu pateador`;
      st.bannerSubtext = shotType === "throwin"
        ? "Arrastrá tu sacador detrás de la línea lateral para elegir el ángulo y tocá ✅ Confirmar y Sacar."
        : "Arrastrá tu botón alrededor de la pelota para elegir el ángulo y tocá ✅ Confirmar y Patear.";
    }
  }

  /**
   * Permite acomodar/arrastrar la pelota dentro de su zona reglamentaria antes de ejecutar
   * cualquier pelota parada en Modo Desafíos.
   */
  function dragBallInSetup(st, targetX, targetY) {
    if (!st || !st.challenge || !st.setupContext || !st.setupContext.allowBallDrag) return false;
    const ctx = st.setupContext;
    const shotType = ctx.shotType;
    let nx = st.ball.x;
    let ny = st.ball.y;

    if (shotType === "goalkick") {
      nx = clamp(targetX, 2, C.PEN_W - 1);
      ny = clamp(targetY, C.PEN_Y1 + 1, C.PEN_Y2 - 1);
    } else if (shotType === "corner") {
      const cx = ctx.ballOriginX > C.CENTER_X ? C.PITCH_W : 0;
      const cy = ctx.ballOriginY < C.CENTER_Y ? 0 : C.PITCH_H;
      let tx = clamp(targetX, 0.7, C.PITCH_W - 0.7);
      let ty = clamp(targetY, 0.7, C.PITCH_H - 0.7);
      const dx = tx - cx;
      const dy = ty - cy;
      const d = hypot(dx, dy);
      const maxCornerR = 4.4;
      if (d > maxCornerR) {
        tx = cx + (dx / d) * maxCornerR;
        ty = cy + (dy / d) * maxCornerR;
      }
      nx = clamp(tx, 0.7, C.PITCH_W - 0.7);
      ny = clamp(ty, 0.7, C.PITCH_H - 0.7);
    } else if (shotType === "throwin") {
      const topEdge = ctx.sideEdge === "top";
      ny = topEdge ? clamp(targetY, 0.35, 1.5) : clamp(targetY, C.PITCH_H - 1.5, C.PITCH_H - 0.35);
      nx = clamp(targetX, Math.max(4, ctx.ballOriginX - 4.5), Math.min(C.PITCH_W - 4, ctx.ballOriginX + 4.5));
    } else if (shotType === "penalty") {
      let tx = clamp(targetX, C.CENTER_X - 2.2, C.CENTER_X + 2.2);
      let ty = clamp(targetY, C.CENTER_Y - 2.2, C.CENTER_Y + 2.2);
      const dx = tx - C.CENTER_X;
      const dy = ty - C.CENTER_Y;
      const d = hypot(dx, dy);
      if (d > 2.2) {
        tx = C.CENTER_X + (dx / d) * 2.2;
        ty = C.CENTER_Y + (dy / d) * 2.2;
      }
      nx = tx;
      ny = ty;
    } else {
      // Tiro libre: ajuste fino alrededor del punto de la falta respetando la distancia a la barrera rival
      let tx = clamp(targetX, 1.5, C.PITCH_W - 1.5);
      let ty = clamp(targetY, 1.5, C.PITCH_H - 1.5);
      const dx = tx - ctx.ballOriginX;
      const dy = ty - ctx.ballOriginY;
      const d = hypot(dx, dy);
      const maxSpotR = 3.2;
      if (d > maxSpotR) {
        tx = ctx.ballOriginX + (dx / d) * maxSpotR;
        ty = ctx.ballOriginY + (dy / d) * maxSpotR;
      }
      // Impedir acercar la pelota por debajo de la barrera rival
      const minWallClear = 4 * C.DEDO_CM * 0.85;
      for (const b of st.buttons) {
        if (b.expelled || b.team !== 1) continue;
        const distDef = hypot(tx - b.x, ty - b.y);
        const minD = minWallClear + b.r + st.ball.r;
        if (distDef < minD) {
          const ang = distDef > 1e-4 ? Math.atan2(ty - b.y, tx - b.x) : Math.PI;
          tx = clamp(b.x + Math.cos(ang) * minD, 1.5, C.PITCH_W - 1.5);
          ty = clamp(b.y + Math.sin(ang) * minD, 1.5, C.PITCH_H - 1.5);
        }
      }
      nx = tx;
      ny = ty;
    }

    st.ball.x = nx;
    st.ball.y = ny;
    ctx.tx = nx;
    ctx.ty = ny;

    // Mantener al pateador separado de la pelota sin superponerse
    const activeId = ctx.shooterId || ctx.takerId;
    const taker = activeId ? st.buttons.find((b) => b.id === activeId && !b.expelled) : null;
    if (taker) {
      const dx = taker.x - nx;
      const dy = taker.y - ny;
      const d = hypot(dx, dy);
      const minD = taker.r + st.ball.r + 0.5;
      if (d < minD) {
        const ang = d > 1e-4 ? Math.atan2(dy, dx) : Math.PI;
        const allowOutside = shotType === "corner" || shotType === "throwin" || shotType === "freekick";
        const minX = allowOutside ? -C.MARGIN_X + taker.r + 0.3 : taker.r;
        const maxX = allowOutside ? C.PITCH_W + C.MARGIN_X - taker.r - 0.3 : C.PITCH_W - taker.r;
        const minY = allowOutside ? -C.MARGIN_Y + taker.r + 0.3 : taker.r;
        const maxY = allowOutside ? C.PITCH_H + C.MARGIN_Y - taker.r - 0.3 : C.PITCH_H - taker.r;
        taker.x = clamp(nx + Math.cos(ang) * (minD + 0.1), minX, maxX);
        taker.y = clamp(ny + Math.sin(ang) * (minD + 0.1), minY, maxY);
      }
    }
    return true;
  }

  function setupGkSavePenalty(st, ch) {
    const t0 = getTeamButtons(st, 0);
    const t1 = getTeamButtons(st, 1);
    const attemptIdx = ch.gkAttempts || 0;
    const shooter = t1.field[attemptIdx % t1.field.length] || t1.field[0];
    const gk = t0.gk;

    parkUnusedButtons(st, [gk.id, shooter.id]);
    setBtn(gk, 0.55, C.CENTER_Y, { diametro: 16, altura: 15, peso: 15, angulo_borde: 1 });

    // La IA elige su zona ANTES de que vos ubiques a tu arquero y perfila el botón pateador
    // alineado geométricamente con ese remate. El tiro SIEMPRE va dentro de los 3 palos,
    // con un margen natural dentro del arco para que leer el perfil y achicar el ángulo permita atajarlo.
    const zones = [
      C.GOAL_Y1 + 3.4, // Palo superior
      C.GOAL_Y1 + 6.2, // Media-alta superior
      C.CENTER_Y,      // Centro
      C.GOAL_Y2 - 6.2, // Media-baja inferior
      C.GOAL_Y2 - 3.4, // Palo inferior
    ];
    const chosenY = zones[Math.floor(Math.random() * zones.length)];
    placeBall(st, C.CENTER_X, C.CENTER_Y);

    const dxGoal = 0 - C.CENTER_X;
    const dyGoal = chosenY - C.CENTER_Y;
    const dGoal = Math.hypot(dxGoal, dyGoal) || 1;
    const shootDist = (shooter.r || 2.45) + C.BALL_R + 2.5;
    // Alineación real + leve perfil visual legible del pateador hacia el lado elegido
    const subtleLeanY = -(chosenY - C.CENTER_Y) * 0.06;

    setBtn(
      shooter,
      C.CENTER_X - (dxGoal / dGoal) * shootDist,
      C.CENTER_Y - (dyGoal / dGoal) * shootDist + subtleLeanY,
      {
        dureza: 15 + (attemptIdx % 2),
        limado: 15,
        pulido: 16,
        angulo_borde: attemptIdx === 1 ? 5 : 3,
      }
    );

    st._aiPenaltyPlan = {
      targetY: chosenY,
      power: 0.78,
      spread: 2.2,
      alwaysOnTarget: true,
    };

    st.phase = "SHOOTOUT_GK_PLACE";
    st.phaseTeam = 0;
    st.currentTurn = 1;
    st.currentShotType = "penalty";
    st.forcedShooterId = null;
    st.selectedButtonId = gk.id;
    st.setupContext = {
      type: "challenge_gk",
      attTeam: 1,
      defTeam: 0,
      defSide: -1,
      shooterId: shooter.id,
      gkId: gk.id,
    };
    const num = attemptIdx + 1;
    const tot = ch.def.kind === "gk_save_quota" ? (ch.maxShots || 2) : (ch.targetStreak || 1);
    st.bannerText = ch.def.kind === "gk_save_quota"
      ? `🧤 TAPADA DECISIVA (Penal ${num}/${tot}) — Ubicá a tu Golero`
      : `🧤 DESAFÍO ARQUERO (${num}/${tot}) — Ubicá a tu Golero`;
    st.bannerSubtext = "Mirá el perfil del pateador, ubicá tu golero sobre la línea (podés adelantarlo pisando la línea) y tocá ✅ Confirmar Golero.";
  }

  function setupUserPenaltyKick(st, ch, customTitle, customSub) {
    const t0 = getTeamButtons(st, 0);
    const t1 = getTeamButtons(st, 1);
    const shooter = t0.field[0];
    const gk = t1.gk;
    parkUnusedButtons(st, [shooter.id, gk.id]);
    const shAttrs = ch.def && ch.def.shooterAttrs
      ? ch.def.shooterAttrs
      : { dureza: 16, limado: 17, pulido: 16, angulo_borde: 8 };
    setBtn(shooter, C.CENTER_X - 4.4, C.CENTER_Y, shAttrs);
    applyChallengeDifficultyTier(st, ch.def);

    const gkOff = ch.gkOffsetY !== undefined ? ch.gkOffsetY : -2.2;
    const gkAttrs = ch.def && ch.def.gkAdvance
      ? { diametro: 16, altura: 14, angulo_borde: 1 }
      : { diametro: 15, altura: 15, angulo_borde: 1 };
    setBtn(gk, C.PITCH_W - 0.55, C.CENTER_Y + gkOff, gkAttrs);
    if (ch.def && ch.def.gkAdvance) {
      // Arquero adelantado al máximo permitido manteniendo el borde tocando la línea de gol
      gk.x = C.PITCH_W - Math.max(0.55, gk.r - 0.25);
    }
    placeBall(st, C.CENTER_X, C.CENTER_Y);

    enterSetPieceSetup(
      st,
      { ...ch.def, shotType: "penalty" },
      shooter,
      customTitle || `🎯 ${ch.def.title} — Acomodá tu pateador`,
      customSub || "Arrastrá tu pateador alrededor del punto central para elegir el ángulo y tocá ✅ Confirmar y Patear."
    );
  }

  // ==================== 28 DESAFÍOS CURADOS ====================

  const CHALLENGES = [
    // --- CATEGORÍA 1: FUNDAMENTOS Y REGLAS OFICIALES (6) ---
    {
      id: "bas_first_touch_power",
      category: "basics",
      icon: "🎓",
      difficulty: 1,
      title: "Control de potencia: el pase justo",
      desc: "Aprender a dosificar la fuerza es clave: un rival tapa el arco, así que tocá suave hacia tu #9 libre y definí.",
      objective: "1er toque: pase medido al #9 • 2do toque: ¡GOL!",
      hint: "Usá poca potencia (30–45%) para dejar la pelota servida frente a tu delantero.",
      maxShots: 2,
      kind: "score",
      consecutiveUserTurns: true,
      shotType: "open",
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const passer = t0.field[0];
        const striker = t0.field[1];
        const defs = t1.field.slice(0, 2);
        const gk = t1.gk;
        parkUnusedButtons(st, [passer.id, striker.id, gk.id, ...defs.map((b) => b.id)]);
        placeBall(st, 116, 36);
        setBtn(passer, 111.0, 34.5, { angulo_borde: 15, dureza: 18, limado: 19, pulido: 19 });
        setBtn(striker, 138, 56.5, { angulo_borde: 14, dureza: 19, limado: 19, pulido: 19 });
        setBtn(defs[0], 136, 42.5);
        setBtn(defs[1], 145, 45.0);
        setBtn(gk, 164.2, 46.5);
        st.selectedButtonId = passer.id;
      },
    },
    {
      id: "bas_edge_angle_loft",
      category: "basics",
      icon: "📐",
      difficulty: 1,
      title: "Borde biselado: levantar la pelota",
      desc: "Cuanto mayor es el Ángulo del borde (1–20), más se levanta la pelota al golpearla fuerte.",
      objective: "Acomodá el tiro libre y pasala por arriba del defensor en 1 tiro.",
      hint: "Este botón tiene Ángulo del borde 18: con ~70% de potencia salta al defensor sin pasarse del travesaño.",
      maxShots: 1,
      kind: "score",
      consecutiveUserTurns: true,
      shotType: "freekick",
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const sh = t0.field[0];
        const def = t1.field[0];
        const gk = t1.gk;
        parkUnusedButtons(st, [sh.id, def.id, gk.id]);
        placeBall(st, 132, 50);
        setBtn(sh, 127.2, 50, { angulo_borde: 18, dureza: 17, limado: 19, pulido: 17 });
        setBtn(def, 146.5, 50, { altura: 11 });
        setBtn(gk, 164.2, 54.0, { altura: 12 });
        st.selectedButtonId = sh.id;
      },
    },
    {
      id: "bas_own_half_rule",
      category: "basics",
      icon: "📏",
      difficulty: 1,
      title: "Regla oficial: cruzar mitad de cancha",
      desc: "En el fútbol de botones oficial, un tiro directo desde campo propio NO vale gol. ¡Primero tenés que cruzar el medio!",
      objective: "1er toque: cruzá la mitad de cancha • 2do toque: ¡GOL válido!",
      hint: "Pasá la pelota adelante de la línea central hacia tu compañero y recién ahí definí al arco.",
      maxShots: 2,
      kind: "score",
      consecutiveUserTurns: true,
      shotType: "open",
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const mid = t0.field[0];
        const fwd = t0.field[1];
        const def = t1.field[0];
        const gk = t1.gk;
        parkUnusedButtons(st, [mid.id, fwd.id, def.id, gk.id]);
        placeBall(st, 68, 50);
        setBtn(mid, 63.2, 50, { angulo_borde: 5, dureza: 17, limado: 19, pulido: 18 });
        setBtn(fwd, 116, 52, { angulo_borde: 8, dureza: 18, limado: 19, pulido: 18 });
        setBtn(def, 118, 38);
        setBtn(gk, 164.2, 46.5);
        st.selectedButtonId = mid.id;
      },
    },
    {
      id: "bas_goalkick_build",
      category: "basics",
      icon: "🥅",
      difficulty: 1,
      title: "Saque de arco táctico",
      desc: "Antes de sacar de arco podés ubicar la pelota en cualquier punto de tu área grande para abrir un mejor pase.",
      objective: "Acomodá la pelota en tu área, salí limpio y convertí en hasta 3 toques.",
      hint: "Mové la pelota al costado más libre de tu área, jugá largo hacia tu ataque y definí.",
      maxShots: 3,
      kind: "score",
      consecutiveUserTurns: true,
      shotType: "goalkick",
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const myGk = t0.gk;
        const mid = t0.field[0];
        const fwd = t0.field[1];
        const def = t1.field[0];
        const aiGk = t1.gk;
        parkUnusedButtons(st, [myGk.id, mid.id, fwd.id, def.id, aiGk.id]);
        placeBall(st, 20, 50);
        setBtn(myGk, 14.5, 50, { dureza: 18, limado: 19, pulido: 18, angulo_borde: 4 });
        setBtn(mid, 76, 38.0, { dureza: 18, limado: 19, pulido: 18, angulo_borde: 5 });
        setBtn(fwd, 124, 52.0, { dureza: 18, limado: 19, pulido: 18, angulo_borde: 8 });
        setBtn(def, 94, 54.0);
        setBtn(aiGk, 164.2, 46.5);
        st.selectedButtonId = myGk.id;
      },
    },
    {
      id: "bas_bank_shot_rebound",
      category: "basics",
      icon: "🧭",
      difficulty: 2,
      title: "Pasillo estrecho sin falta",
      desc: "Dos líneas rivales bloquean el centro: encontrá el hueco para cambiar de banda sin desplazar a ningún defensor.",
      objective: "Llegá al gol en hasta 2 toques SIN cometer ninguna falta.",
      hint: "Pasá la pelota limpia hacia tu compañero abierto arriba y definí cruzado.",
      maxShots: 2,
      kind: "score",
      noFouls: true,
      consecutiveUserTurns: true,
      shotType: "open",
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const mid = t0.field[0];
        const partner = t0.field[1];
        const defs = t1.field.slice(0, 3);
        const gk = t1.gk;
        parkUnusedButtons(st, [mid.id, partner.id, gk.id, ...defs.map((b) => b.id)]);
        placeBall(st, 120, 62);
        setBtn(mid, 115.0, 63.5, { angulo_borde: 3, dureza: 17, limado: 20, pulido: 18 });
        setBtn(partner, 134, 34.0, { angulo_borde: 7, dureza: 18, limado: 19, pulido: 18 });
        setBtn(defs[0], 132, 56.0);
        setBtn(defs[1], 136, 47.0);
        setBtn(defs[2], 148, 53.0);
        setBtn(gk, 164.2, 53.5);
        st.selectedButtonId = mid.id;
      },
    },
    {
      id: "bas_no_indirect_goal",
      category: "basics",
      icon: "⚖️",
      difficulty: 2,
      title: "Regla oficial: gol directo sin carambola",
      desc: "Quien realiza el tiro DEBE tocar la pelota directamente: empujar a otro botón para que ese meta la pelota anula el gol.",
      objective: "Golpeá vos mismo la pelota limpio al rincón en 1 solo tiro.",
      hint: "Evitá chocar a tu compañero cercano: impactá directo la pelota buscando el palo lejano.",
      maxShots: 1,
      kind: "score",
      noFouls: true,
      consecutiveUserTurns: true,
      shotType: "open",
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const sh = t0.field[0];
        const mate = t0.field[1];
        const def = t1.field[0];
        const gk = t1.gk;
        parkUnusedButtons(st, [sh.id, mate.id, def.id, gk.id]);
        placeBall(st, 142, 50);
        setBtn(sh, 135.2, 45.2, { angulo_borde: 6, dureza: 17, limado: 20, pulido: 18 });
        setBtn(mate, 137.8, 53.6, { angulo_borde: 5, dureza: 16 });
        setBtn(def, 150.5, 44.0);
        setBtn(gk, 164.2, 46.5);
        st.forcedShooterId = sh.id;
        st.selectedButtonId = sh.id;
      },
    },

    // --- CATEGORÍA 2: TIROS LIBRES Y ELEVACIÓN (6) ---
    {
      id: "fk_wall_classic",
      category: "freekicks",
      icon: "🧱",
      difficulty: 1,
      title: "Por arriba de la barrera",
      desc: "Clavá este tiro libre elevando la pelota por encima de la barrera de 3 jugadores.",
      objective: "Meté gol en 1 tiro superando la barrera.",
      hint: "Apuntá con ~50–65% de potencia: este botón tiene Ángulo del borde 16 para pasar por arriba.",
      maxShots: 1,
      kind: "score",
      consecutiveUserTurns: true,
      shotType: "freekick",
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const sh = t0.field[0];
        const wall = t1.field.slice(0, 3);
        const gk = t1.gk;
        parkUnusedButtons(st, [sh.id, gk.id, ...wall.map((b) => b.id)]);
        placeBall(st, 126, 50);
        setBtn(sh, 121.2, 50, { angulo_borde: 16, dureza: 17, limado: 18, pulido: 16 });
        setBtn(wall[0], 139, 45.2, { altura: 13 });
        setBtn(wall[1], 139, 50.0, { altura: 14 });
        setBtn(wall[2], 139, 54.8, { altura: 13 });
        setBtn(gk, 164.2, 53.2, { altura: 13 });
        st.selectedButtonId = sh.id;
      },
    },
    {
      id: "fk_top_corner",
      category: "freekicks",
      icon: "🎯",
      difficulty: 2,
      title: "Tiro libre al ángulo",
      desc: "Falta esquinada sobre la banda izquierda del ataque: el arquero cubre el primer palo.",
      objective: "Convertí en 1 tiro al segundo palo.",
      hint: "Acomodá bien el pateador y apuntá cruzado al palo más lejano con potencia media-alta.",
      maxShots: 1,
      kind: "score",
      consecutiveUserTurns: true,
      shotType: "freekick",
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const sh = t0.field[0];
        const wall = t1.field.slice(0, 3);
        const gk = t1.gk;
        parkUnusedButtons(st, [sh.id, gk.id, ...wall.map((b) => b.id)]);
        placeBall(st, 130, 31);
        setBtn(sh, 125.5, 28.4, { angulo_borde: 14, dureza: 17, limado: 18, pulido: 16 });
        setBtn(wall[0], 140.5, 34.0, { altura: 13 });
        setBtn(wall[1], 138.8, 38.2, { altura: 14 });
        setBtn(wall[2], 137.2, 42.4, { altura: 13 });
        setBtn(gk, 164.2, 45.2, { altura: 13 });
        st.selectedButtonId = sh.id;
      },
    },
    {
      id: "fk_low_under",
      category: "freekicks",
      icon: "⚡",
      difficulty: 1,
      title: "Raso al palo del arquero",
      desc: "Tu pateador tiene borde recto (Ángulo del borde 1): imposible levantarla, buscá el hueco raso.",
      objective: "Meté gol raso en 1 tiro sin tocar la barrera.",
      hint: "Este botón (Áng. 1) siempre tira raso: acomodalo y encontrá la línea limpia junto al poste.",
      maxShots: 1,
      kind: "score",
      consecutiveUserTurns: true,
      shotType: "freekick",
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const sh = t0.field[0];
        const wall = t1.field.slice(0, 3);
        const gk = t1.gk;
        parkUnusedButtons(st, [sh.id, gk.id, ...wall.map((b) => b.id)]);
        placeBall(st, 133, 54);
        setBtn(sh, 128.2, 55.2, { angulo_borde: 1, dureza: 18, limado: 19, pulido: 18 });
        setBtn(wall[0], 145, 56.2, { diametro: 12 });
        setBtn(wall[1], 145, 61.0, { diametro: 12 });
        setBtn(wall[2], 145, 65.8, { diametro: 12 });
        setBtn(gk, 164.2, 50.4, { diametro: 15 });
        st.selectedButtonId = sh.id;
      },
    },
    {
      id: "fk_sideline_angle",
      category: "freekicks",
      icon: "📐",
      difficulty: 2,
      title: "Tiro libre pegado a la banda",
      desc: "Falta contra la línea lateral: podés ubicar tu pateador por fuera de la cancha para ganar ángulo real hacia el área.",
      objective: "Acomodá por fuera de la línea y convertí en hasta 2 toques.",
      hint: "Arrastrá tu pateador detrás de la línea superior para centrar cómodo hacia tu #9 o buscar el arco.",
      maxShots: 2,
      kind: "score",
      consecutiveUserTurns: true,
      shotType: "freekick",
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const sh = t0.field[0];
        const striker = t0.field[1];
        const wall = t1.field.slice(0, 2);
        const gk = t1.gk;
        parkUnusedButtons(st, [sh.id, striker.id, gk.id, ...wall.map((b) => b.id)]);
        placeBall(st, 136, 5.5);
        setBtn(sh, 133.2, 1.2, { angulo_borde: 11, dureza: 17, limado: 19, pulido: 17 });
        setBtn(striker, 145, 55.0, { angulo_borde: 7, dureza: 18, limado: 19, pulido: 18 });
        setBtn(wall[0], 146.5, 16.5);
        setBtn(wall[1], 150.0, 12.5);
        setBtn(gk, 164.2, 46.5);
        st.selectedButtonId = sh.id;
      },
    },
    {
      id: "fk_long_bomb",
      category: "freekicks",
      icon: "🚀",
      difficulty: 2,
      title: "Zapatazo desde mitad de cancha",
      desc: "El arquero rival quedó adelantado tras un despeje: probá desde el círculo central.",
      objective: "Anotá desde más de 75 cm en 1 solo disparo.",
      hint: "Tu cañonero tiene Dureza 20 y Ángulo del borde 11: tirá fuerte y preciso al arco.",
      maxShots: 1,
      kind: "score",
      consecutiveUserTurns: true,
      shotType: "open",
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const sh = t0.field[0];
        const mids = t1.field.slice(0, 2);
        const gk = t1.gk;
        parkUnusedButtons(st, [sh.id, gk.id, ...mids.map((b) => b.id)]);
        placeBall(st, 88, 50);
        setBtn(sh, 83.2, 50, { angulo_borde: 11, dureza: 20, limado: 19, pulido: 19, velocidad: 18 });
        setBtn(mids[0], 118, 43.5);
        setBtn(mids[1], 122, 56.5);
        setBtn(gk, 155.5, 47.0, { altura: 11 });
        st.forcedShooterId = sh.id;
        st.selectedButtonId = sh.id;
      },
    },
    {
      id: "fk_double_wall",
      category: "freekicks",
      icon: "🛡️",
      difficulty: 3,
      title: "Muro defensivo imposible",
      desc: "4 defensores en barrera más un líbero atrás: necesitás parábola alta o descarga rápida.",
      objective: "Superá la doble barrera y hacé gol en hasta 2 tiros.",
      hint: "Podés buscar un globo por encima de la barrera o jugar una descarga rápida y definir.",
      maxShots: 2,
      kind: "score",
      consecutiveUserTurns: true,
      shotType: "freekick",
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const sh = t0.field[0];
        const mate = t0.field[1];
        const defs = t1.field.slice(0, 5);
        const gk = t1.gk;
        parkUnusedButtons(st, [sh.id, mate.id, gk.id, ...defs.map((b) => b.id)]);
        placeBall(st, 121, 50);
        setBtn(sh, 116.2, 50, { angulo_borde: 17, dureza: 18, limado: 18, pulido: 17 });
        setBtn(mate, 137, 31, { angulo_borde: 8, dureza: 17, limado: 18 });
        setBtn(defs[0], 134, 43.5, { altura: 14 });
        setBtn(defs[1], 134, 48.0, { altura: 15 });
        setBtn(defs[2], 134, 52.5, { altura: 15 });
        setBtn(defs[3], 134, 57.0, { altura: 14 });
        setBtn(defs[4], 147, 50.0, { altura: 12 });
        setBtn(gk, 164.2, 53.5);
        st.selectedButtonId = sh.id;
      },
    },

    // --- CATEGORÍA 3: CÓRNERS Y PELOTA PARADA (6) ---
    {
      id: "sp_corner_short_2",
      category: "setpieces",
      icon: "🚩",
      difficulty: 1,
      title: "Córner corto al primer palo",
      desc: "Acomodá la pelota en el rincón y jugá en corto hacia tu extremo libre para entrar al área con mejor ángulo.",
      objective: "Jugá el córner corto y hacé gol en 2 toques.",
      hint: "Un toque suave hacia tu compañero en el vértice del área te deja frente al arco.",
      maxShots: 2,
      kind: "score",
      consecutiveUserTurns: true,
      shotType: "corner",
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const taker = t0.field[0];
        const partner = t0.field[1];
        const defs = t1.field.slice(0, 2);
        const gk = t1.gk;
        parkUnusedButtons(st, [taker.id, partner.id, gk.id, ...defs.map((b) => b.id)]);
        placeBall(st, 164.0, 99.0);
        setBtn(taker, 167.0, 102.2, { angulo_borde: 3, dureza: 15, limado: 19, pulido: 18 });
        setBtn(partner, 146, 82.0, { angulo_borde: 8, dureza: 18, limado: 19, pulido: 18 });
        setBtn(defs[0], 154, 66.0);
        setBtn(defs[1], 151, 52.0);
        setBtn(gk, 164.2, 54.0);
        st.selectedButtonId = taker.id;
      },
    },
    {
      id: "sp_corner_direct",
      category: "setpieces",
      icon: "🚩",
      difficulty: 3,
      title: "Gol de córner",
      desc: "Tiro de esquina cerrado desde la banda derecha: buscá el toque en el área o el gol olímpico.",
      objective: "Convertí gol desde el córner en hasta 2 toques.",
      hint: "Acomodá bien el lanzador fuera de la línea y mandá la pelota hacia tu #9 libre o directo al arco.",
      maxShots: 2,
      kind: "score",
      consecutiveUserTurns: true,
      shotType: "corner",
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const taker = t0.field[0];
        const att1 = t0.field[1];
        const att2 = t0.field[2];
        const defs = t1.field.slice(0, 3);
        const gk = t1.gk;
        parkUnusedButtons(st, [taker.id, att1.id, att2.id, gk.id, ...defs.map((b) => b.id)]);
        placeBall(st, 164.1, 1.0);
        setBtn(taker, 167.0, -2.2, { angulo_borde: 12, dureza: 17, limado: 18, pulido: 17 });
        setBtn(att1, 145, 53.5, { angulo_borde: 6, dureza: 18, limado: 19 });
        setBtn(att2, 136, 42.0, { angulo_borde: 8, dureza: 17, limado: 18 });
        setBtn(defs[0], 159.5, 38.0);
        setBtn(defs[1], 153.5, 45.0);
        setBtn(defs[2], 149.0, 26.0);
        setBtn(gk, 164.2, 46.5);
        st.selectedButtonId = taker.id;
      },
    },
    {
      id: "sp_corner_assist",
      category: "setpieces",
      icon: "📐",
      difficulty: 2,
      title: "Córner al punto penal (2 toques)",
      desc: "Jugada de pizarrón: tocá atrás al punto penal y fusilá al arquero con tu volante.",
      objective: "1er toque: centro atrás • 2do toque: ¡GOL!",
      hint: "Pasala suave hacia tu compañero en el centro para que quede perfilado frente al arco.",
      maxShots: 2,
      kind: "score",
      consecutiveUserTurns: true,
      shotType: "corner",
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const taker = t0.field[0];
        const finisher = t0.field[1];
        const defs = t1.field.slice(0, 3);
        const gk = t1.gk;
        parkUnusedButtons(st, [taker.id, finisher.id, gk.id, ...defs.map((b) => b.id)]);
        placeBall(st, 164.1, 99.0);
        setBtn(taker, 167.2, 102.2, { angulo_borde: 4, dureza: 16, limado: 19, pulido: 17 });
        setBtn(finisher, 135, 50.0, { angulo_borde: 8, dureza: 19, limado: 19, pulido: 18 });
        setBtn(defs[0], 158.0, 62.0);
        setBtn(defs[1], 152.5, 56.0);
        setBtn(defs[2], 154.0, 41.0);
        setBtn(gk, 164.2, 54.0);
        st.selectedButtonId = taker.id;
      },
    },
    {
      id: "sp_throwin_combo",
      category: "setpieces",
      icon: "🙌",
      difficulty: 1,
      title: "Saque de banda al área",
      desc: "Recordá el reglamento: quien realiza el saque de banda no puede volver a patear enseguida.",
      objective: "Meté el lateral para tu delantero y convertí en 2 toques.",
      hint: "Jugá el lateral con fuerza moderada para dejarle la pelota servida al #9.",
      maxShots: 2,
      kind: "score",
      consecutiveUserTurns: true,
      shotType: "throwin",
      isThrowIn: true,
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const taker = t0.field[0];
        const striker = t0.field[1];
        const defs = t1.field.slice(0, 2);
        const gk = t1.gk;
        parkUnusedButtons(st, [taker.id, striker.id, gk.id, ...defs.map((b) => b.id)]);
        placeBall(st, 134, 0.5);
        setBtn(taker, 134, -3.5, { angulo_borde: 2, dureza: 15, limado: 18, pulido: 16 });
        setBtn(striker, 138, 36.5, { angulo_borde: 7, dureza: 18, limado: 19, pulido: 18 });
        setBtn(defs[0], 150, 32.0);
        setBtn(defs[1], 149, 54.0);
        setBtn(gk, 164.2, 47.0);
        st.selectedButtonId = taker.id;
      },
    },
    {
      id: "sp_throwin_switch",
      category: "setpieces",
      icon: "↔️",
      difficulty: 2,
      title: "Lateral con cambio de frente",
      desc: "La defensa rival se cerró sobre tu banda: cruzá el lateral hacia el extremo libre en el sector opuesto.",
      objective: "Cambiá de frente en el lateral y convertí en 2 toques.",
      hint: "Acomodá bien el ángulo desde la raya inferior y mandá un pase cruzado firme al extremo.",
      maxShots: 2,
      kind: "score",
      consecutiveUserTurns: true,
      shotType: "throwin",
      isThrowIn: true,
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const taker = t0.field[0];
        const winger = t0.field[1];
        const defs = t1.field.slice(0, 2);
        const gk = t1.gk;
        parkUnusedButtons(st, [taker.id, winger.id, gk.id, ...defs.map((b) => b.id)]);
        placeBall(st, 126, 99.5);
        setBtn(taker, 126, 103.5, { angulo_borde: 3, dureza: 17, limado: 19, pulido: 17 });
        setBtn(winger, 135, 34.0, { angulo_borde: 8, dureza: 18, limado: 19, pulido: 18 });
        setBtn(defs[0], 140, 74.0);
        setBtn(defs[1], 148, 52.0);
        setBtn(gk, 164.2, 53.5);
        st.selectedButtonId = taker.id;
      },
    },
    {
      id: "sp_slalom_clean",
      category: "setpieces",
      icon: "✨",
      difficulty: 2,
      title: "Filtrada limpia sin falta",
      desc: "4 rivales cierran el área: si desplazás a uno sin tocar la pelota antes, se cobra falta y perdés.",
      objective: "Hacé gol en hasta 2 toques SIN cometer ninguna falta.",
      hint: "Pasá la pelota por el pasillo central con precisión quirúrgica y definí con tu punta.",
      maxShots: 2,
      kind: "score",
      noFouls: true,
      consecutiveUserTurns: true,
      shotType: "open",
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const mid = t0.field[0];
        const striker = t0.field[1];
        const defs = t1.field.slice(0, 4);
        const gk = t1.gk;
        parkUnusedButtons(st, [mid.id, striker.id, gk.id, ...defs.map((b) => b.id)]);
        placeBall(st, 110, 50);
        setBtn(mid, 105.0, 50, { angulo_borde: 3, dureza: 17, limado: 20, pulido: 18 });
        setBtn(striker, 138, 43.0, { angulo_borde: 7, dureza: 18, limado: 19, pulido: 18 });
        setBtn(defs[0], 122, 44.5);
        setBtn(defs[1], 122, 55.5);
        setBtn(defs[2], 147, 47.0);
        setBtn(defs[3], 147, 56.5);
        setBtn(gk, 164.2, 52.5);
        st.selectedButtonId = mid.id;
      },
    },

    // --- CATEGORÍA 4: ÚLTIMA JUGADA Y TÁCTICA (5) ---
    {
      id: "cl_last_shot_tie",
      category: "clutch",
      icon: "⏱️",
      difficulty: 2,
      title: "Empatá en la última jugada",
      desc: "Perdés 0-1 en el último segundo del partido. Solo queda un disparo antes del pitazo final.",
      objective: "Meté el gol del empate 1-1 en tu ÚNICO tiro.",
      hint: "Elegí el ángulo limpio al palo izquierdo del arquero y no te pases de elevación.",
      maxShots: 1,
      kind: "score",
      initScore: [0, 1],
      initClockSec: 296,
      consecutiveUserTurns: true,
      shotType: "open",
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const att1 = t0.field[0];
        const att2 = t0.field[1];
        const defs = t1.field.slice(0, 3);
        const gk = t1.gk;
        parkUnusedButtons(st, [att1.id, att2.id, gk.id, ...defs.map((b) => b.id)]);
        placeBall(st, 125, 45.5);
        setBtn(att1, 119.8, 44.5, { angulo_borde: 9, dureza: 18, limado: 18, pulido: 17 });
        setBtn(att2, 132, 62.0, { angulo_borde: 6, dureza: 17, limado: 18 });
        setBtn(defs[0], 142, 41.0);
        setBtn(defs[1], 144, 52.5);
        setBtn(defs[2], 151, 58.0);
        setBtn(gk, 164.2, 47.8);
        st.selectedButtonId = att1.id;
      },
    },
    {
      id: "cl_last_shot_winner",
      category: "clutch",
      icon: "🔥",
      difficulty: 3,
      title: "Gol agónico sin ángulo",
      desc: "Empate 1-1 en tiempo cumplido: la pelota quedó muy abierta por derecha.",
      objective: "Clavá el 2-1 agónico en 1 solo tiro desde posición cerrada.",
      hint: "Buscá el tiro cruzado al segundo palo aprovechando que el arquero cubre el primero.",
      maxShots: 1,
      kind: "score",
      initScore: [1, 1],
      initClockSec: 298,
      consecutiveUserTurns: true,
      shotType: "open",
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const winger = t0.field[0];
        const defs = t1.field.slice(0, 2);
        const gk = t1.gk;
        parkUnusedButtons(st, [winger.id, gk.id, ...defs.map((b) => b.id)]);
        placeBall(st, 146, 73.5);
        setBtn(winger, 142.5, 77.8, { angulo_borde: 8, dureza: 18, limado: 19, pulido: 18 });
        setBtn(defs[0], 151, 61.5);
        setBtn(defs[1], 153, 47.0);
        setBtn(gk, 164.2, 55.2);
        st.forcedShooterId = winger.id;
        st.selectedButtonId = winger.id;
      },
    },
    {
      id: "cl_counter_2v1",
      category: "clutch",
      icon: "⚡",
      difficulty: 1,
      title: "Contragolpe 2 vs 1",
      desc: "Robaste en mitad de cancha con dos atacantes contra un solo defensor central.",
      objective: "Combiná o encaralo y hacé gol en hasta 2 toques.",
      hint: "Podés tocar al compañero libre por abajo y definir de primera frente al arco.",
      maxShots: 2,
      kind: "score",
      consecutiveUserTurns: true,
      shotType: "open",
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const a1 = t0.field[0];
        const a2 = t0.field[1];
        const def = t1.field[0];
        const gk = t1.gk;
        parkUnusedButtons(st, [a1.id, a2.id, def.id, gk.id]);
        placeBall(st, 96, 36);
        setBtn(a1, 90.8, 34.8, { angulo_borde: 5, dureza: 17, limado: 19, pulido: 18 });
        setBtn(a2, 120, 62.0, { angulo_borde: 7, dureza: 18, limado: 19, pulido: 18 });
        setBtn(def, 129, 44.5);
        setBtn(gk, 164.2, 47.0);
        st.selectedButtonId = a1.id;
      },
    },
    {
      id: "cl_hold_lead",
      category: "clutch",
      icon: "🧱",
      difficulty: 2,
      title: "Aguantá el 1-0 (Defensa)",
      desc: "Ganás 1-0 pero el rival se viene con todo sobre tu área. ¡Defendé el resultado!",
      objective: "Sobreviví 3 ataques seguidos de la IA sin recibir gol.",
      hint: "Alejá la pelota de tu área o cerrá el ángulo del arco sin cometer penal.",
      maxShots: 6,
      kind: "survive_ai",
      targetAiShots: 3,
      initScore: [1, 0],
      initClockSec: 270,
      aiDifficulty: 4,
      consecutiveUserTurns: false,
      shotType: "open",
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const myDefs = t0.field.slice(0, 3);
        const myGk = t0.gk;
        const aiAtt = t1.field.slice(0, 3);
        const aiGk = t1.gk;
        parkUnusedButtons(st, [myGk.id, aiGk.id, ...myDefs.map((b) => b.id), ...aiAtt.map((b) => b.id)]);
        placeBall(st, 42, 48);
        setBtn(myGk, 0.8, 50.0, { diametro: 15, altura: 15 });
        setBtn(myDefs[0], 28, 44.0, { peso: 16, diametro: 14 });
        setBtn(myDefs[1], 30, 58.0, { peso: 16, diametro: 14 });
        setBtn(myDefs[2], 52, 34.0);
        setBtn(aiAtt[0], 48.5, 49.0, { dureza: 17, limado: 17 });
        setBtn(aiAtt[1], 36, 67.0, { dureza: 16 });
        setBtn(aiAtt[2], 58, 56.0, { dureza: 16 });
        setBtn(aiGk, 164.2, 50.0);
        st.selectedButtonId = myDefs[0].id;
      },
    },
    {
      id: "cl_gk_clearance",
      category: "clutch",
      icon: "🧤",
      difficulty: 2,
      title: "De arco a arco (Contragolpe)",
      desc: "El rival quedó mal parado tras un córner: acomodá el saque de arco y liquidalo de contra.",
      objective: "Salí desde tu área y hacé gol en hasta 3 toques.",
      hint: "1) Acomodá la pelota y pasá largo a mitad de cancha • 2) Perfilala • 3) ¡Definí!",
      maxShots: 3,
      kind: "score",
      consecutiveUserTurns: true,
      shotType: "goalkick",
      setup(st) {
        const t0 = getTeamButtons(st, 0);
        const t1 = getTeamButtons(st, 1);
        const myGk = t0.gk;
        const mid = t0.field[0];
        const fwd = t0.field[1];
        const defs = t1.field.slice(0, 2);
        const aiGk = t1.gk;
        parkUnusedButtons(st, [myGk.id, mid.id, fwd.id, aiGk.id, ...defs.map((b) => b.id)]);
        placeBall(st, 22, 50);
        setBtn(myGk, 16.5, 50, { dureza: 19, limado: 18, pulido: 18, angulo_borde: 6 });
        setBtn(mid, 84, 42.0, { dureza: 18, limado: 18, pulido: 18 });
        setBtn(fwd, 126, 56.0, { dureza: 19, limado: 19, angulo_borde: 8 });
        setBtn(defs[0], 68, 56.0);
        setBtn(defs[1], 116, 42.0);
        setBtn(aiGk, 164.2, 50.0);
        st.selectedButtonId = myGk.id;
      },
    },

    // --- CATEGORÍA 5: PENALES Y ARQUERO (5) ---
    {
      id: "pen_corner_shot",
      category: "penalties",
      icon: "🎯",
      difficulty: 1,
      title: "Penal oficial al rincón",
      desc: "Penal oficial desde el punto central: el arquero rival cubre el centro del arco.",
      objective: "Acomodá tu pateador y convertí el penal en 1 disparo limpio.",
      hint: "Apuntá bien pegado al palo derecho o izquierdo con potencia controlada (65–80%).",
      maxShots: 1,
      kind: "score",
      consecutiveUserTurns: true,
      shotType: "penalty",
      gkOffsetY: -1.5,
      setup(st) {
        setupUserPenaltyKick(st, st.challenge);
      },
    },
    {
      id: "pen_chip_gk_advance",
      category: "penalties",
      icon: "🏹",
      difficulty: 2,
      title: "Penal con arquero adelantado",
      desc: "El golero rival se adelantó al límite reglamentario pisando la línea para achicar el ángulo.",
      objective: "Superá al arquero adelantado y convertí en 1 tiro.",
      hint: "Tu pateador tiene Ángulo del borde 13: acomodalo bien para picarla arriba o clavarla esquinada.",
      maxShots: 1,
      kind: "score",
      consecutiveUserTurns: true,
      shotType: "penalty",
      gkAdvance: true,
      gkOffsetY: 0.4,
      shooterAttrs: { dureza: 17, limado: 18, pulido: 17, angulo_borde: 13 },
      setup(st) {
        setupUserPenaltyKick(st, st.challenge);
      },
    },
    {
      id: "pen_save_one_of_two",
      category: "penalties",
      icon: "🧤",
      difficulty: 2,
      title: "Tapada Decisiva (1 de 2)",
      desc: "Ponete los guantes: tenés 2 penales rivales para lucirte. Adelantate pisando la línea y frená al menos 1 remate.",
      objective: "Atajá o impedí al menos 1 de 2 penales de la IA.",
      hint: "Podés adelantar tu golero siempre que un borde toque la línea de gol para achicar el ángulo.",
      maxShots: 2,
      kind: "gk_save_quota",
      targetSaves: 1,
      aiDifficulty: 4,
      setup(st) {
        setupGkSavePenalty(st, st.challenge);
      },
    },
    {
      id: "pen_save_and_score",
      category: "penalties",
      icon: "⚡",
      difficulty: 2,
      title: "Héroe de tanda: atajá y meté",
      desc: "Primero cerrá tu arco en un penal rival; después caminá al punto central y meté el decisivo.",
      objective: "Paso 1: Atajá 1 penal • Paso 2: Convertí el tuyo.",
      hint: "Leé bien el perfil del pateador rival para tapar el ángulo y luego asegurá tu remate.",
      maxShots: 2,
      kind: "save_then_score",
      targetStreak: 1,
      aiDifficulty: 3,
      setup(st) {
        setupGkSavePenalty(st, st.challenge);
      },
    },
    {
      id: "pen_sudden_death",
      category: "penalties",
      icon: "🏆",
      difficulty: 3,
      title: "Tanda de Muerte Súbita",
      desc: "Empate 4-4 tras cuatro penales por lado: cada ejecución define el título.",
      objective: "Ganá la tanda de penales oficial ante la IA Profesional.",
      hint: "Mantené la calma tanto al patear como al ubicar a tu arquero sobre la línea.",
      maxShots: 20,
      kind: "shootout",
      aiDifficulty: 4,
      setup(st) {
        st.knockout = true;
        st.firstKickoffTeam = 0;
        st.teams[0].score = 1;
        st.teams[1].score = 1;
        for (const b of st.buttons) {
          b.expelled = false;
          b.vx = 0;
          b.vy = 0;
        }
        BG.Rules.applyFormation(st, 0, "4-4-2");
        BG.Rules.applyFormation(st, 1, "4-4-2");
        BG.Rules.startPenaltyShootout(st);
        if (st.shootout) {
          st.shootout.scores = [4, 4];
          st.shootout.history = [
            ["G", "G", "G", "G"],
            ["G", "G", "G", "G"],
          ];
        }
        st.bannerText = "🏆 DESAFÍO: MUERTE SÚBITA (4-4) — Penal 5/5";
        st.bannerSubtext = "Acomodá tu pateador, confirmá y definí la tanda ante la IA.";
      },
    },
  ];

  const BY_ID = new Map(CHALLENGES.map((c) => [c.id, c]));

  function getAll() {
    return CHALLENGES.slice();
  }

  function get(id) {
    return BY_ID.get(id) || CHALLENGES[0];
  }

  function getNextId(currentId) {
    const idx = CHALLENGES.findIndex((c) => c.id === currentId);
    if (idx < 0 || idx + 1 >= CHALLENGES.length) return CHALLENGES[0].id;
    return CHALLENGES[idx + 1].id;
  }

  /**
   * Ajusta la calidad física de los botones del usuario según la dificultad del desafío:
   * - 1★ (Fácil): jugadores de élite (~90+) con excelente pulido, limado, dureza y buen ángulo de borde para aprender con comodidad.
   * - 2★ (Intermedio): jugadores sólidos (~76–82).
   * - 3★ (Difícil): jugadores más exigentes (~64–72) que premian precisión y lectura.
   */
  function applyChallengeDifficultyTier(st, def) {
    if (!st || !def) return;
    const stars = clamp(Number(def.difficulty || def.stars) || 1, 1, 3);
    const isFlatDrill = def.id === "fk_low_under";
    const isLongBomb = def.id === "fk_long_bomb";
    const isWallLoft =
      def.id === "bas_edge_angle_loft" ||
      def.id === "fk_wall_classic" ||
      def.id === "fk_top_corner" ||
      def.id === "fk_double_wall" ||
      def.id === "pen_chip_gk_advance";

    for (const b of st.buttons) {
      if (b.team !== 0 || b.expelled) continue;
      const a = { ...(b.attrs || {}) };
      if (b.isGK) {
        if (stars === 1) {
          a.diametro = Math.max(a.diametro || 15, 17);
          a.altura = Math.max(a.altura || 14, 15);
          a.peso = Math.max(a.peso || 14, 15);
        } else if (stars === 2) {
          a.diametro = clamp(a.diametro || 15, 14, 16);
          a.altura = clamp(a.altura || 14, 13, 15);
          a.peso = clamp(a.peso || 14, 13, 15);
        } else {
          a.diametro = clamp(a.diametro || 14, 13, 15);
          a.altura = clamp(a.altura || 13, 12, 14);
          a.peso = clamp(a.peso || 12, 11, 13);
        }
        a.angulo_borde = 1;
      } else if (stars === 1) {
        a.pulido = Math.max(18, Math.min(19, a.pulido || 19));
        a.limado = Math.max(18, Math.min(19, a.limado || 19));
        a.dureza = Math.max(18, Math.min(19, a.dureza || 19));
        a.peso = clamp(a.peso || 14, 12, 16);
        if (!isFlatDrill) {
          a.angulo_borde = Math.max(14, Math.min(18, a.angulo_borde || 15));
        }
      } else if (stars === 2) {
        a.pulido = clamp(a.pulido || 15, 14, 16);
        a.limado = clamp(a.limado || 15, 14, 16);
        a.dureza = isLongBomb ? Math.max(17, a.dureza || 18) : clamp(a.dureza || 15, 14, 16);
        if (!isFlatDrill) {
          a.angulo_borde = isWallLoft
            ? Math.max(13, Math.min(17, a.angulo_borde || 14))
            : clamp(a.angulo_borde || 13, 12, 15);
        }
      } else {
        a.pulido = clamp(a.pulido || 12, 10, 13);
        a.limado = clamp(a.limado || 12, 10, 13);
        a.dureza = clamp(a.dureza || 13, 11, 14);
        if (!isFlatDrill) {
          a.angulo_borde = isWallLoft
            ? Math.max(15, Math.min(17, a.angulo_borde || 16))
            : clamp(a.angulo_borde || 11, 10, 12);
        }
      }
      b.attrs = a;
      if (BG.Attributes && typeof BG.Attributes.attrsToPhysics === "function") {
        b.phys = BG.Attributes.attrsToPhysics(b.attrs);
        b.r = b.phys.radius;
      }
    }
  }

  /**
   * Inicializa el estado de un desafío sobre un matchState ya creado.
   */
  function applyChallengeToMatchState(st, challengeId) {
    const def = get(challengeId);
    basePrep(st, def);
    st.challenge = {
      id: def.id,
      def,
      status: "active", // active | won | lost
      shotsTaken: 0,
      maxShots: def.maxShots || 1,
      streak: 0,
      targetStreak: def.targetStreak || 0,
      gkAttempts: 0,
      gkSaves: 0,
      targetSaves: def.targetSaves || 1,
      aiShotsSurvived: 0,
      targetAiShots: def.targetAiShots || 0,
      stage: def.kind === "save_then_score" ? "save" : "main",
      gkOffsetY: def.gkOffsetY,
      resultTitle: "",
      resultSub: "",
    };
    def.setup(st);
    applyChallengeDifficultyTier(st, def);

    const isSpecialKind =
      def.kind === "gk_save_quota" ||
      def.kind === "gk_streak" ||
      def.kind === "save_then_score" ||
      def.kind === "shootout";

    if (!isSpecialKind) {
      if (SET_PIECE_SHOT_TYPES.has(def.shotType) && st.phase === "PLAYING") {
        const chosen = st.buttons.find((b) => b.id === (st.selectedButtonId || st.forcedShooterId) && !b.expelled)
          || st.buttons.find((b) => b.team === 0 && !b.expelled);
        enterSetPieceSetup(st, def, chosen);
      } else if (st.phase === "PLAYING") {
        st.bannerText = `${def.icon} ${def.title} • ${def.objective}`;
        st.bannerSubtext = def.hint;
      }
    }
    return st;
  }

  /**
   * Intercepta Confirmar durante la colocación previa en desafíos
   * (tanto de pelota parada ofensiva como de golero en penales).
   */
  function handleConfirmSetup(st) {
    if (!st || !st.challenge || st.challenge.status !== "active") return false;
    const ch = st.challenge;
    const def = ch.def;

    // A) Confirmación de acomodo de pelota y pateador en pelota parada de desafío
    if (st.setupContext && st.setupContext.type === "challenge_setpiece") {
      const ctx = st.setupContext;
      const activeId = ctx.shooterId || ctx.takerId || st.selectedButtonId;
      const shooter = st.buttons.find((b) => b.id === activeId && !b.expelled)
        || st.buttons.find((b) => b.team === 0 && !b.expelled);

      st.phase = "PLAYING";
      st.phaseTeam = 0;
      st.currentTurn = 0;
      st.currentShotType = ctx.shotType || "open";
      st.currentShotIsThrowIn = ctx.shotType === "throwin";
      st.setupContext = null;
      st.setupTimerSec = 0;

      if (ctx.shotType === "goalkick") {
        st.forcedShooterId = null;
        st.selectedButtonId = shooter ? shooter.id : null;
      } else {
        st.forcedShooterId = shooter ? shooter.id : null;
        st.selectedButtonId = shooter ? shooter.id : null;
      }

      if (def.kind === "save_then_score" && ch.stage === "score") {
        st.bannerText = "🎯 Paso 2/2: ¡Meté el penal ganador!";
        st.bannerSubtext = "Un disparo limpio al rincón y te llevás el desafío.";
      } else {
        st.bannerText = `${def.icon} ${def.title} • ${def.objective}`;
        st.bannerSubtext = def.hint;
      }
      return true;
    }

    // B) Confirmación del golero en desafíos de atajar penales
    if (st.phase === "SHOOTOUT_GK_PLACE" && st.setupContext && st.setupContext.type === "challenge_gk") {
      const ctx = st.setupContext;
      const gk = st.buttons.find((b) => b.id === ctx.gkId && !b.expelled);
      if (gk) {
        // Mantener la misma regla oficial del arco (borde pisando la línea)
        const minX = 0.05;
        const maxX = Math.max(0.05, gk.r - 0.12);
        gk.x = Math.max(minX, Math.min(maxX, gk.x));
        gk.y = Math.max(C.GOAL_Y1 + gk.r + 0.15, Math.min(C.GOAL_Y2 - gk.r - 0.15, gk.y));
        BG.Physics.collideCircleWithGoalStructure(gk, false);
      }
      st.phase = "PLAYING";
      st.phaseTeam = 1;
      st.currentTurn = 1;
      st.currentShotType = "penalty";
      st.forcedShooterId = ctx.shooterId;
      st.selectedButtonId = ctx.shooterId;
      st.setupContext = null;
      st.setupTimerSec = 0;
      const num = (ch.gkAttempts || 0) + 1;
      const tot = def.kind === "gk_save_quota" ? (ch.maxShots || 2) : (ch.targetStreak || 1);
      st.bannerText = `🧤 ¡PATEA LA IA! (${num}/${tot})`;
      st.bannerSubtext = "¡Aguantá la respiración!";
      return true;
    }

    return false;
  }

  function finishChallenge(st, won, title, sub) {
    const ch = st.challenge;
    if (!ch || ch.status !== "active") return;
    ch.status = won ? "won" : "lost";
    ch.resultTitle = title;
    ch.resultSub = sub;
    st.phase = "FULL_TIME";
    st.clockRunning = false;
    st.bannerText = title;
    st.bannerSubtext = sub;
    markAttempt(ch.id, won);
    if (won && BG.Progression && typeof BG.Progression.recordChallengeWon === "function") {
      const pr = BG.Progression.recordChallengeWon(ch.id);
      if (pr && (pr.prestigeGain > 0 || pr.xpGain > 0) && typeof window.showToast === "function") {
        const parts = [];
        if (pr.prestigeGain > 0) parts.push(`+${pr.prestigeGain} ⭐ Prestigio`);
        if (pr.xpGain > 0) parts.push(`+${pr.xpGain} XP`);
        if (pr.leveledUp) parts.push(`🎖️ ¡Nivel ${pr.newLevel}!`);
        window.showToast(`🎯 Desafío superado: ${parts.join(" • ")}`, "success");
      }
    }
    if (won && BG.Achievements && typeof BG.Achievements.onChallengeCompleted === "function") {
      BG.Achievements.onChallengeCompleted(ch.id);
    }
    if (window.BotonSound) {
      if (won && typeof window.BotonSound.playChallengeWin === "function") {
        window.BotonSound.playChallengeWin();
      } else if (!won && typeof window.BotonSound.playChallengeFail === "function") {
        window.BotonSound.playChallengeFail();
      }
    }
  }

  /**
   * Evalúa el resultado de cada tiro completado en Modo Desafíos.
   */
  function onShotResolved(st, tr, outcome) {
    const ch = st && st.challenge;
    if (!ch || ch.status !== "active") return;
    const def = ch.def;

    // 1. Modo Tanda de Muerte Súbita (usa el motor oficial de tanda de penales)
    if (def.kind === "shootout") {
      if (st.phase === "FULL_TIME" && st.shootout && st.shootout.winner !== null) {
        if (st.shootout.winner === 0) {
          finishChallenge(st, true, "🏆 ¡DESAFÍO SUPERADO!", `Ganaste la tanda de muerte súbita ${st.shootout.scores[0]}-${st.shootout.scores[1]}.`);
        } else {
          finishChallenge(st, false, "❌ Tanda perdida", `La IA ganó ${st.shootout.scores[1]}-${st.shootout.scores[0]}. ¡Reintentá al instante!`);
        }
      }
      return;
    }

    // 2A. Modo Arquero justo: Atajá al menos 1 de 2 penales
    if (def.kind === "gk_save_quota") {
      ch.gkAttempts = (ch.gkAttempts || 0) + 1;
      const aiScored = !!(tr && tr.goalSide === "left");
      if (!aiScored) {
        ch.gkSaves = (ch.gkSaves || 0) + 1;
        if (ch.gkSaves >= (ch.targetSaves || 1)) {
          finishChallenge(st, true, "🧤 ¡TAPADA DECISIVA!", `¡Frenaste el penal en el intento ${ch.gkAttempts}/${ch.maxShots}!`);
          return;
        }
      }
      if (ch.gkAttempts >= ch.maxShots) {
        finishChallenge(st, false, "❌ Sin atajadas", "La IA convirtió ambos penales. Probá achicar el ángulo pisando la línea.");
        return;
      }
      setupGkSavePenalty(st, ch);
      st.bannerText = `🧤 ¡Última chance! Penal ${ch.gkAttempts + 1}/${ch.maxShots} — Ubicá a tu Golero`;
      st.bannerSubtext = "El primero entró: corregí el ángulo sobre la línea y frená este remate.";
      return;
    }

    // 2B. Modo Arquero + Definición (save_then_score) o racha
    if (def.kind === "gk_streak" || (def.kind === "save_then_score" && ch.stage === "save")) {
      ch.gkAttempts = (ch.gkAttempts || 0) + 1;
      const aiScored = !!(tr && tr.goalSide === "left");
      if (aiScored) {
        finishChallenge(st, false, "❌ ¡Gol rival!", "El remate entró. Acomodá mejor el ángulo sobre la línea y volvé a intentarlo.");
        return;
      }
      ch.streak++;
      if (def.kind === "save_then_score") {
        ch.stage = "score";
        ch.shotsTaken = 0;
        ch.maxShots = 1;
        setupUserPenaltyKick(
          st,
          ch,
          "🧤 ¡ATAJADA! Paso 2/2 — Acomodá tu pateador",
          "Ubicá tu pateador en el punto central, confirmá y clavá el penal ganador."
        );
        return;
      }
      if (ch.streak >= ch.targetStreak) {
        finishChallenge(st, true, "🧤 ¡MURALLA INVENCIBLE!", `¡Atajaste los ${ch.targetStreak} penales seguidos!`);
        return;
      }
      setupGkSavePenalty(st, ch);
      return;
    }

    // 3. Modo Defensa: Aguantar N disparos de la IA
    if (def.kind === "survive_ai") {
      const rivalScored = !!(tr && tr.goalSide === "left");
      if (rivalScored) {
        finishChallenge(st, false, "❌ Te empataron", "El rival logró convertirte un gol. ¡Volvé a probar cerrando el arco!");
        return;
      }
      const userScored = !!(tr && tr.goalSide === "right" && outcome && outcome.kind === "goal");
      if (userScored) {
        finishChallenge(st, true, "🏆 ¡DESAFÍO SUPERADO!", "¡No solo aguantaste: liquidaste el partido de contra!");
        return;
      }
      if (tr && tr.shooterTeam === 1) {
        ch.aiShotsSurvived++;
        if (ch.aiShotsSurvived >= ch.targetAiShots) {
          finishChallenge(st, true, "🧱 ¡ARCO EN CERO!", `Aguantaste los ${ch.targetAiShots} ataques rivales y defendiste el 1-0.`);
          return;
        }
      }
      return;
    }

    // 4. Modos de Gol / Definición (y Paso 2 de save_then_score)
    if (tr && tr.shooterTeam === 0) {
      ch.shotsTaken++;
    }
    const isFoul = !!(outcome && (outcome.kind === "foul" || outcome.kind === "red" || outcome.kind === "handball"));
    const userScored = !!(tr && tr.goalSide === "right" && outcome && outcome.kind === "goal");

    if (userScored) {
      const shotsTxt = ch.shotsTaken === 1 ? "en 1 solo toque" : `en ${ch.shotsTaken} toques`;
      finishChallenge(st, true, "🏆 ¡DESAFÍO SUPERADO!", `¡Golazo ${shotsTxt}! (${def.title})`);
      return;
    }

    // Detectar gol ANULADO por regla oficial (saque lateral directo, carambola sin tocar pelota, o tiro desde campo propio)
    if (tr && tr.goalSide === "right" && !userScored) {
      const ruleReason = tr.wasThrowIn
        ? "Un saque de banda directo al arco NO vale gol. Primero pasala a un compañero."
        : !tr.shooterCleanlyTouchedBall
          ? "Quien patea debe golpear la pelota directamente (no vale empujar a otro botón para que la meta)."
          : "Un tiro directo desde tu propio campo NO vale gol. Primero cruzá la línea de mitad de cancha.";
      finishChallenge(st, false, "🚫 Gol anulado por reglamento", ruleReason);
      return;
    }

    if (def.noFouls && isFoul) {
      finishChallenge(st, false, "🚩 Falta cometida", "Este desafío exige llegar al gol sin cometer ninguna falta.");
      return;
    }

    if (tr && tr.goalSide === "left") {
      finishChallenge(st, false, "❌ Gol en contra", "¡Cuidado! La pelota entró en tu propio arco.");
      return;
    }

    const leftShots = Math.max(0, ch.maxShots - ch.shotsTaken);
    if (leftShots <= 0) {
      const reason = tr && tr.overCrossbar
        ? "Se fue por arriba del travesaño — probá con un poco menos de potencia."
        : tr && tr.hitPost
          ? "¡Pegó en el palo! Estuviste a milímetros."
          : tr && tr.outSide
            ? "La pelota se fue afuera. Ajustá la puntería y volvé a tirar."
            : "Te quedaste sin intentos disponibles.";
      finishChallenge(st, false, "❌ Intento fallido", reason);
      return;
    }

    // Si todavía quedan toques en una jugada combinada (2-3 toques),
    // si la pelota salió de la cancha o hubo falta ya no se puede completar la jugada
    if (tr && tr.outSide) {
      finishChallenge(st, false, "❌ Pelota afuera", "La pelota salió de la cancha antes de completar la jugada.");
      return;
    }
    if (isFoul) {
      finishChallenge(st, false, "🚩 Falta en ataque", "Cometiste falta y perdiste la posesión de la jugada.");
      return;
    }

    // Permitir inmediatamente el siguiente toque del usuario
    if (def.consecutiveUserTurns) {
      st.phase = "PLAYING";
      st.phaseTeam = 0;
      st.currentTurn = 0;
      st.setupContext = null;
      st.forcedShooterId = null;
      st.currentShotType = "open";
      st.currentShotIsThrowIn = false;
      st.selectedButtonId = null;
      st.bannerText = `${def.icon} ${def.title} • Queda${leftShots === 1 ? "" : "n"} ${leftShots} toque${leftShots === 1 ? "" : "s"}`;
      st.bannerSubtext = "¡Ahora definí al arco!";
    }
  }

  function getHudPillText(st) {
    const ch = st && st.challenge;
    if (!ch) return "";
    const def = ch.def;
    if (def.kind === "gk_save_quota") {
      return `🧤 Atajadas: ${ch.gkSaves || 0}/${ch.targetSaves || 1} (Intento ${Math.min(ch.maxShots, (ch.gkAttempts || 0) + 1)}/${ch.maxShots})`;
    }
    if (def.kind === "gk_streak") {
      return `🧤 Atajadas: ${ch.streak}/${ch.targetStreak}`;
    }
    if (def.kind === "save_then_score") {
      return ch.stage === "save" ? "🧤 Paso 1/2: Atajá el penal" : "🎯 Paso 2/2: Meté el penal";
    }
    if (def.kind === "survive_ai") {
      return `🧱 Ataques frenados: ${ch.aiShotsSurvived}/${ch.targetAiShots}`;
    }
    if (def.kind === "shootout") {
      return "🏆 Muerte Súbita";
    }
    const rem = Math.max(0, ch.maxShots - ch.shotsTaken);
    return `🎯 Tiros restantes: ${rem}/${ch.maxShots}`;
  }

  BG.Challenges = {
    CATEGORIES,
    CHALLENGES,
    getAll,
    get,
    getNextId,
    isCompleted,
    getStats,
    applyChallengeToMatchState,
    dragBallInSetup,
    handleConfirmSetup,
    onShotResolved,
    getHudPillText,
  };
})(window.BotonGame);
