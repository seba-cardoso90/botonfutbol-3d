/**
 * BotonGame - Campo de Entrenamiento Interactivo 3D (v1.24.2)
 * Permite practicar Tiros Libres (con/sin barrera y golero), Práctica Libre,
 * Penales, Córners/Centros y Saque de Arco — moviendo la pelota y cualquier botón
 * libremente sobre la mesa real (165 x 100 cm).
 */
window.BotonGame = window.BotonGame || {};

(function (BG) {
  "use strict";

  const C = BG.Physics.CONST;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const hypot = Math.hypot;
  let goalFxSeq = 50000;

  const DRILLS = [
    {
      id: "freekick",
      icon: "🧱",
      title: "Tiros Libres con Barrera",
      shortTitle: "Tiros Libres",
      desc: "Poné la pelota donde quieras y practicá remates al arco superando la barrera.",
      defaultWall: 3,
      defaultGk: "smart",
      defaultSquad: 1,
      defaultAutoRepeat: true,
      shotType: "freekick",
    },
    {
      id: "open",
      icon: "⚽",
      title: "Tiro y Pase Libre",
      shortTitle: "Libre",
      desc: "Pateá y hacé pases desde cualquier sector de la cancha, sin reloj ni límite de turnos.",
      defaultWall: 0,
      defaultGk: "smart",
      defaultSquad: 3,
      defaultAutoRepeat: false,
      shotType: "open",
    },
    {
      id: "penalty",
      icon: "🎯",
      title: "Tanda de Penales",
      shortTitle: "Penales",
      desc: "Practicá definiciones mano a mano frente al golero desde el punto penal (o donde elijas).",
      defaultWall: 0,
      defaultGk: "smart",
      defaultSquad: 1,
      defaultAutoRepeat: true,
      shotType: "penalty",
    },
    {
      id: "corner",
      icon: "🚩",
      title: "Córners y Centros al Área",
      shortTitle: "Córners",
      desc: "Ejecutá tiros de esquina y buscá a tus compañeros en el área para rematar de primera.",
      defaultWall: 2,
      defaultGk: "smart",
      defaultSquad: 3,
      defaultAutoRepeat: true,
      shotType: "corner",
    },
    {
      id: "goalkick",
      icon: "🧤",
      title: "Saque de Arco y Salidas",
      shortTitle: "Saque Arco",
      desc: "Practicá despejes largos y pases precisos saliendo desde tu propia área con el golero.",
      defaultWall: 2,
      defaultGk: "smart",
      defaultSquad: 3,
      defaultAutoRepeat: false,
      shotType: "goalkick",
    },
  ];

  const DRILL_BY_ID = new Map(DRILLS.map((d) => [d.id, d]));

  function tr(s) {
    return window.BotonI18n && typeof window.BotonI18n.tr === "function"
      ? window.BotonI18n.tr(s)
      : s;
  }

  function getDrill(id) {
    return DRILL_BY_ID.get(id) || DRILLS[0];
  }

  function getTeamBtns(st, teamIdx) {
    const all = (st.buttons || []).filter((b) => b.team === teamIdx);
    const gk = all.find((b) => b.isGK) || all[0] || null;
    const field = all.filter((b) => b !== gk);
    return { all, gk, field };
  }

  function cancelAutoReset(st) {
    const trn = st && st.training;
    if (trn) {
      if (trn.autoResetTimer) {
        clearTimeout(trn.autoResetTimer);
        trn.autoResetTimer = null;
      }
      trn.pendingMandatoryReset = false;
    }
  }

  function pickShooterBtn(st) {
    const trn = st.training;
    const t0 = getTeamBtns(st, 0);
    if (!t0.all.length) return null;
    if (Number.isFinite(Number(trn.shooterSlot)) && trn.shooterSlot >= 0) {
      const bySlot = t0.all.find((b) => b.slot === Number(trn.shooterSlot));
      if (bySlot) return bySlot;
    }
    if (trn.drillId === "goalkick" && t0.gk) return t0.gk;
    return t0.field[0] || t0.gk;
  }

  function parkUnused(st, keepIds) {
    const keep = new Set(keepIds);
    let i0 = 0;
    let i1 = 0;
    st.buttons.forEach((b) => {
      b.vx = 0;
      b.vy = 0;
      b.yellowCards = 0;
      if (keep.has(b.id)) {
        b.expelled = false;
        return;
      }
      b.expelled = true;
      if (b.team === 0) {
        b.x = 4 + (i0 % 4) * 5;
        b.y = 4 + Math.floor(i0 / 4) * 5;
        i0++;
      } else {
        b.x = C.PITCH_W - 4 - (i1 % 4) * 5;
        b.y = C.PITCH_H - 4 - Math.floor(i1 / 4) * 5;
        i1++;
      }
    });
  }

  function placeShooterBehindBall(st, shooter, targetX, targetY) {
    if (!shooter || !st.ball) return;
    const dx = targetX - st.ball.x;
    const dy = targetY - st.ball.y;
    const d = hypot(dx, dy);
    const ux = d > 1e-3 ? dx / d : 1;
    const uy = d > 1e-3 ? dy / d : 0;
    const dist = shooter.r + st.ball.r + 2.4;
    shooter.x = clamp(st.ball.x - ux * dist, shooter.r, C.PITCH_W - shooter.r);
    shooter.y = clamp(st.ball.y - uy * dist, shooter.r, C.PITCH_H - shooter.r);
    shooter.vx = 0;
    shooter.vy = 0;
  }

  function placeRivalGkForBall(st) {
    const trn = st.training;
    const t1 = getTeamBtns(st, 1);
    const gk = t1.gk;
    if (!gk) return;
    if (trn.gkMode === "off") {
      gk.expelled = true;
      gk.x = C.PITCH_W - 4;
      gk.y = 6;
      return;
    }
    gk.expelled = false;
    gk.vx = 0;
    gk.vy = 0;
    const gx = C.PITCH_W - 0.35;
    if (trn.gkMode === "static") {
      gk.x = gx;
      gk.y = C.CENTER_Y;
      return;
    }
    // "smart": bisecta el ángulo entre la pelota y el arco rival dentro de los palos
    const goalX = C.PITCH_W;
    const bx = clamp(st.ball.x, 1, goalX - 1);
    const by = st.ball.y;
    const dx = Math.max(4, goalX - bx);
    const frac = clamp((by - C.CENTER_Y) / (dx + 32), -0.68, 0.68);
    const postClear = gk.r + C.POST_R + 0.15;
    gk.x = gx;
    gk.y = clamp(C.CENTER_Y + frac * (C.GOAL_W * 0.52), C.GOAL_Y1 + postClear, C.GOAL_Y2 - postClear);
  }

  function placeWallForBall(st) {
    const trn = st.training;
    const t1 = getTeamBtns(st, 1);
    const count = clamp(Number(trn.wallCount) || 0, 0, Math.min(4, t1.field.length));
    const activeWall = [];
    for (let i = 0; i < t1.field.length; i++) {
      const def = t1.field[i];
      if (i < count) {
        def.expelled = false;
        def.vx = 0;
        def.vy = 0;
        activeWall.push(def);
      } else {
        def.expelled = true;
        def.x = C.PITCH_W - 6 - (i % 4) * 5;
        def.y = C.PITCH_H - 6 - Math.floor(i / 4) * 5;
      }
    }
    if (!activeWall.length) return activeWall;

    const goalX = C.PITCH_W;
    const goalY = C.CENTER_Y;
    const bx = st.ball.x;
    const by = st.ball.y;

    if (trn.drillId === "freekick") {
      // Barrera reglamentaria a 4 dedos (7.2 cm) perpendicular a la línea pelota -> centro del arco
      const dx = goalX - bx;
      const dy = goalY - by;
      const dist = hypot(dx, dy);
      const ux = dist > 1e-3 ? dx / dist : 1;
      const uy = dist > 1e-3 ? dy / dist : 0;
      const px = -uy;
      const py = ux;
      const wallDist = Math.min(Math.max(4 * C.DEDO_CM + activeWall[0].r + st.ball.r, 9.5), Math.max(9.5, dist - 5.5));
      const cx = clamp(bx + ux * wallDist, activeWall[0].r + 1, C.PITCH_W - activeWall[0].r - 2);
      const cy = clamp(by + uy * wallDist, activeWall[0].r + 1, C.PITCH_H - activeWall[0].r - 1);
      const spacing = activeWall[0].r * 2 + 0.55;
      const half = (activeWall.length - 1) / 2;
      activeWall.forEach((def, idx) => {
        const off = (idx - half) * spacing;
        def.x = clamp(cx + px * off, def.r, C.PITCH_W - def.r - 0.5);
        def.y = clamp(cy + py * off, def.r, C.PITCH_H - def.r);
      });
    } else if (trn.drillId === "corner") {
      const fromTop = trn.cornerSide !== "bottom";
      const spots = [
        { x: 152.5, y: fromTop ? 26 : 74 },
        { x: 146.5, y: fromTop ? 34 : 66 },
        { x: 152.0, y: 50 },
        { x: 141.0, y: fromTop ? 58 : 42 },
      ];
      activeWall.forEach((def, idx) => {
        const sp = spots[idx] || spots[0];
        def.x = clamp(sp.x, def.r, C.PITCH_W - def.r);
        def.y = clamp(sp.y, def.r, C.PITCH_H - def.r);
      });
    } else if (trn.drillId === "goalkick") {
      const spots = [
        { x: 56, y: 40 },
        { x: 64, y: 62 },
        { x: 86, y: 34 },
        { x: 96, y: 66 },
      ];
      activeWall.forEach((def, idx) => {
        const sp = spots[idx] || spots[0];
        def.x = clamp(sp.x, def.r, C.PITCH_W - def.r);
        def.y = clamp(sp.y, def.r, C.PITCH_H - def.r);
      });
    } else {
      // open / penalty (si el usuario activa defensores en práctica libre)
      const spots = [
        { x: 132, y: 40 },
        { x: 132, y: 60 },
        { x: 146, y: 32 },
        { x: 146, y: 68 },
      ];
      activeWall.forEach((def, idx) => {
        const sp = spots[idx] || spots[0];
        def.x = clamp(sp.x, def.r, C.PITCH_W - def.r);
        def.y = clamp(sp.y, def.r, C.PITCH_H - def.r);
      });
    }
    return activeWall;
  }

  function saveSnapshot(st) {
    if (!st || !st.training) return;
    st.training.snapshot = {
      ballX: st.ball.x,
      ballY: st.ball.y,
      buttons: st.buttons.map((b) => ({
        id: b.id,
        x: b.x,
        y: b.y,
        expelled: !!b.expelled,
      })),
    };
  }

  function restoreSnapshot(st) {
    if (!st || !st.training) return false;
    cancelAutoReset(st);
    const snap = st.training.snapshot;
    if (!snap) {
      setupDrillPositions(st);
      return true;
    }
    st.ball = BG.Physics.createBall(snap.ballX, snap.ballY);
    const map = new Map(snap.buttons.map((s) => [s.id, s]));
    st.buttons.forEach((b) => {
      const s = map.get(b.id);
      if (s) {
        b.x = s.x;
        b.y = s.y;
        b.expelled = !!s.expelled;
      }
      b.vx = 0;
      b.vy = 0;
    });
    const shooter = pickShooterBtn(st);
    st.phase = "PLAYING";
    st.phaseTeam = 0;
    st.currentTurn = 0;
    st.setupContext = null;
    st.forcedShooterId = null;
    st.tracker = null;
    st.currentShotType = getDrill(st.training.drillId).shotType;
    st.currentShotIsThrowIn = false;
    st.selectedButtonId = shooter && !shooter.expelled ? shooter.id : null;
    refreshBanner(st);
    return true;
  }

  function refreshBanner(st) {
    const trn = st.training;
    const drill = getDrill(trn.drillId);
    const modeTag = trn.arrangeMode ? tr("✋ Mover jugadores") : tr("🎯 Modo Tirar");
    st.bannerText = `${drill.icon} ${tr(drill.title)} • ${modeTag}`;
    if (trn.arrangeMode) {
      st.bannerSubtext = tr("Arrastrá la pelota o CUALQUIER botón a donde quieras. Tocá ✅ Listo para tirar al terminar.");
    } else if (trn.drillId === "freekick") {
      st.bannerSubtext = tr("Clic derecho o «✋ Mover jugadores» (M) para ubicar tu pateador • «🔄 Reiniciar jugada» (R) para volver al inicio.");
    } else if (trn.drillId === "corner") {
      st.bannerSubtext = tr("Ejecutá el centro o buscá el gol olímpico. Clic derecho / M mueve jugadores • R reinicia la jugada.");
    } else {
      st.bannerSubtext = tr("Clic derecho o «✋ Mover jugadores» (M) para ubicar pelota o botones • «🔄 Reiniciar jugada» (R) vuelve al inicio.");
    }
  }

  function setupDrillPositions(st) {
    const trn = st.training;
    const drill = getDrill(trn.drillId);
    cancelAutoReset(st);
    const t0 = getTeamBtns(st, 0);
    const shooter = pickShooterBtn(st);
    const keepIds = [];

    // 1. Pelota inicial según el ejercicio
    let bx = 126;
    let by = 48;
    if (trn.drillId === "open") { bx = 108; by = 50; }
    else if (trn.drillId === "penalty") { bx = C.CENTER_X; by = C.CENTER_Y; }
    else if (trn.drillId === "corner") {
      bx = C.PITCH_W - 1.2;
      by = trn.cornerSide === "bottom" ? C.PITCH_H - 1.2 : 1.2;
    } else if (trn.drillId === "goalkick") { bx = 16; by = 50; }
    st.ball = BG.Physics.createBall(bx, by);

    // 2. Equipo propio (1, 3 u 11 botones)
    if (trn.squadCount >= 11) {
      t0.all.forEach((b) => keepIds.push(b.id));
    } else if (trn.squadCount >= 3) {
      if (shooter) keepIds.push(shooter.id);
      const mates = t0.all.filter((b) => b !== shooter).slice(0, 2);
      mates.forEach((b) => keepIds.push(b.id));
    } else {
      if (shooter) keepIds.push(shooter.id);
    }

    // 3. Rivales (barrera/defensores + golero)
    const wallBtns = placeWallForBall(st);
    wallBtns.forEach((b) => keepIds.push(b.id));
    placeRivalGkForBall(st);
    const t1 = getTeamBtns(st, 1);
    if (t1.gk && !t1.gk.expelled) keepIds.push(t1.gk.id);

    parkUnused(st, keepIds);

    // 4. Ubicar equipo propio según ejercicio
    const activeMates = t0.all.filter((b) => !b.expelled && b !== shooter);
    if (trn.squadCount >= 11) {
      BG.Rules.applyFormation(st, 0, st.teams[0].formation || "4.3.3 Saque inicial");
      // Re-aplicar shooter si es pelota parada
      if (shooter && trn.drillId !== "open") {
        if (trn.drillId === "corner") {
          shooter.x = C.PITCH_W - 0.5;
          shooter.y = trn.cornerSide === "bottom" ? C.PITCH_H - 0.5 : 0.5;
          const dx = 148 - st.ball.x;
          const dy = 50 - st.ball.y;
          const d = hypot(dx, dy) || 1;
          shooter.x = clamp(st.ball.x - (dx / d) * (shooter.r + st.ball.r + 1.8), shooter.r, C.PITCH_W - shooter.r);
          shooter.y = clamp(st.ball.y - (dy / d) * (shooter.r + st.ball.r + 1.8), shooter.r, C.PITCH_H - shooter.r);
        } else {
          placeShooterBehindBall(st, shooter, C.PITCH_W, C.CENTER_Y);
        }
      }
    } else {
      if (shooter) {
        if (trn.drillId === "corner") {
          const fromTop = trn.cornerSide !== "bottom";
          shooter.x = C.PITCH_W - 1.8;
          shooter.y = fromTop ? 2.4 : C.PITCH_H - 2.4;
          const aimX = 148;
          const aimY = fromTop ? 40 : 60;
          const dx = aimX - st.ball.x;
          const dy = aimY - st.ball.y;
          const d = hypot(dx, dy) || 1;
          shooter.x = clamp(st.ball.x - (dx / d) * (shooter.r + st.ball.r + 1.2), shooter.r, C.PITCH_W - shooter.r);
          shooter.y = clamp(st.ball.y - (dy / d) * (shooter.r + st.ball.r + 1.2), shooter.r, C.PITCH_H - shooter.r);
        } else {
          placeShooterBehindBall(st, shooter, C.PITCH_W, C.CENTER_Y);
        }
      }
      if (trn.drillId === "corner") {
        const fromTop = trn.cornerSide !== "bottom";
        const mateSpots = [
          { x: 145, y: fromTop ? 42 : 58 },
          { x: 138, y: fromTop ? 58 : 42 },
        ];
        activeMates.forEach((m, i) => {
          const sp = mateSpots[i] || mateSpots[0];
          m.x = sp.x; m.y = sp.y;
        });
      } else if (trn.drillId === "goalkick") {
        const mateSpots = [
          { x: 78, y: 34 },
          { x: 120, y: 56 },
        ];
        activeMates.forEach((m, i) => {
          const sp = mateSpots[i] || mateSpots[0];
          m.x = sp.x; m.y = sp.y;
        });
      } else {
        const mateSpots = [
          { x: Math.min(C.PITCH_W - 16, bx + 20), y: clamp(by - 18, 12, C.PITCH_H - 12) },
          { x: Math.min(C.PITCH_W - 16, bx + 24), y: clamp(by + 18, 12, C.PITCH_H - 12) },
        ];
        activeMates.forEach((m, i) => {
          const sp = mateSpots[i] || mateSpots[0];
          m.x = sp.x; m.y = sp.y;
        });
      }
    }

    // Reasegurar rivales visibles y sin solapamientos
    placeWallForBall(st);
    placeRivalGkForBall(st);
    BG.Physics.resolveStaticOverlaps(st.buttons.filter((b) => !b.expelled), st.ball);

    st.teamSides = [-1, 1];
    st.phase = "PLAYING";
    st.phaseTeam = 0;
    st.currentTurn = 0;
    st.setupContext = null;
    st.forcedShooterId = null;
    st.tracker = null;
    st.isPaused = false;
    st.currentShotType = drill.shotType;
    st.currentShotIsThrowIn = false;
    st.selectedButtonId = shooter && !shooter.expelled ? shooter.id : null;
    saveSnapshot(st);
    refreshBanner(st);
  }

  function applyTrainingToMatchState(st, cfg) {
    const o = cfg || {};
    const drill = getDrill(o.drillId || "freekick");
    const t0 = getTeamBtns(st, 0);
    const defaultShooter = drill.id === "goalkick"
      ? (t0.gk ? t0.gk.slot : 0)
      : (t0.field[0] ? t0.field[0].slot : 0);

    st.training = {
      drillId: drill.id,
      wallCount: o.wallCount !== undefined ? clamp(Number(o.wallCount) || 0, 0, 4) : drill.defaultWall,
      gkMode: ["smart", "static", "off"].includes(o.gkMode) ? o.gkMode : drill.defaultGk,
      squadCount: [1, 3, 11].includes(Number(o.squadCount)) ? Number(o.squadCount) : drill.defaultSquad,
      autoRepeat: o.autoRepeat !== undefined ? !!o.autoRepeat : drill.defaultAutoRepeat,
      arrangeMode: false,
      shooterCustomPlaced: false,
      pendingMandatoryReset: false,
      cornerSide: o.cornerSide === "bottom" ? "bottom" : "top",
      shooterSlot: Number.isFinite(Number(o.shooterSlot)) ? Number(o.shooterSlot) : defaultShooter,
      shots: 0,
      goals: 0,
      streak: 0,
      bestStreak: 0,
      lastNote: "",
      snapshot: null,
      autoResetTimer: null,
    };
    setupDrillPositions(st);
  }

  function dragBall(st, wx, wy) {
    if (!st || !st.training) return;
    cancelAutoReset(st);
    const nx = clamp(wx, 1.2, C.PITCH_W - 1.2);
    const ny = clamp(wy, 1.2, C.PITCH_H - 1.2);
    st.ball.x = nx;
    st.ball.y = ny;
    st.ball.vx = 0;
    st.ball.vy = 0;
    st.ball.z = 0;
    st.ball.vz = 0;

    if (!st.training.arrangeMode && !st.training.shooterCustomPlaced) {
      if (st.training.drillId === "freekick") {
        placeWallForBall(st);
        placeRivalGkForBall(st);
        const sh = pickShooterBtn(st);
        if (sh && !sh.expelled) placeShooterBehindBall(st, sh, C.PITCH_W, C.CENTER_Y);
      } else if (st.training.drillId === "penalty") {
        placeRivalGkForBall(st);
        const sh = pickShooterBtn(st);
        if (sh && !sh.expelled) placeShooterBehindBall(st, sh, C.PITCH_W, C.CENTER_Y);
      }
    } else if (!st.training.arrangeMode && (st.training.drillId === "freekick" || st.training.drillId === "penalty")) {
      if (st.training.drillId === "freekick") placeWallForBall(st);
      placeRivalGkForBall(st);
    }
    BG.Physics.resolveStaticOverlaps(st.buttons.filter((b) => !b.expelled), st.ball);
    saveSnapshot(st);
  }

  function dragButton(st, btn, wx, wy) {
    if (!st || !st.training || !btn) return;
    cancelAutoReset(st);
    if (btn.team === 0) {
      st.training.shooterCustomPlaced = true;
      if (!st.training.arrangeMode) st.selectedButtonId = btn.id;
    }
    const postClearY = btn.r + C.POST_R;
    const ny = clamp(wy, btn.r, C.PITCH_H - btn.r);
    const inMouth = ny >= C.GOAL_Y1 + postClearY && ny <= C.GOAL_Y2 - postClearY;
    const minX = btn.isGK && btn.team === 0 && inMouth ? 0 : btn.r;
    const maxX = btn.isGK && btn.team === 1 && inMouth ? C.PITCH_W : C.PITCH_W - btn.r;
    btn.x = clamp(wx, minX, maxX);
    btn.y = ny;
    btn.vx = 0;
    btn.vy = 0;
    // Evitar solapar con la pelota
    const dx = btn.x - st.ball.x;
    const dy = btn.y - st.ball.y;
    const minD = btn.r + st.ball.r + 0.35;
    const d = hypot(dx, dy);
    if (d < minD) {
      const ang = d > 1e-4 ? Math.atan2(dy, dx) : Math.PI;
      btn.x = clamp(st.ball.x + Math.cos(ang) * minD, minX, maxX);
      btn.y = clamp(st.ball.y + Math.sin(ang) * minD, btn.r, C.PITCH_H - btn.r);
    }
    saveSnapshot(st);
  }

  function onShotResolved(st, tracker, onAutoResetCb) {
    if (!st || !st.training) return;
    const trn = st.training;
    const drill = getDrill(trn.drillId);
    trn.shots++;
    const maxZ = Number(tracker && tracker.maxHeightZ) || 0;
    const scored = !!(tracker && tracker.goalSide === "right");
    const scoredOwn = !!(tracker && tracker.goalSide === "left");
    const foulRes = (tracker && BG.Physics && typeof BG.Physics.evaluateFoul === "function")
      ? BG.Physics.evaluateFoul(st.buttons, tracker)
      : null;
    const isFoul = !!(foulRes && foulRes.foul);
    const hitBar = !!(tracker && (tracker.overCrossbar || tracker.hitCrossbar));
    const hitPost = !!(tracker && tracker.hitPost);
    const wentOut = !!(tracker && tracker.outSide);
    const isMandatoryReset = scored || scoredOwn || isFoul || wentOut;

    if (isFoul) {
      trn.streak = 0;
      trn.lastNote = `🚩 ${tr("Falta")}`;
      if (typeof window.showToast === "function") {
        window.showToast(`🚩 ${tr("Falta — Reiniciando jugada")}`, "warning");
      }
    } else if (scored) {
      trn.goals++;
      trn.streak++;
      if (trn.streak > trn.bestStreak) trn.bestStreak = trn.streak;
      trn.lastNote = `⚽ ${tr("¡GOL!")} (${maxZ.toFixed(1)} cm)`;
      st.goalFxEvent = { id: ++goalFxSeq, side: 1, teamIdx: 0, startedAt: Date.now() };
      if (window.BotonSound && typeof window.BotonSound.playGoal === "function") {
        window.BotonSound.playGoal();
      }
      if (typeof window.showToast === "function") {
        window.showToast(`⚽ ${tr("¡GOLAZO!")} • ${tr("Racha")}: ${trn.streak} • ${tr("Alt. máx")}: ${maxZ.toFixed(1)} cm`, "success");
      }
    } else if (scoredOwn) {
      trn.streak = 0;
      trn.lastNote = `🚫 ${tr("Arco propio")}`;
      if (typeof window.showToast === "function") {
        window.showToast(`🚫 ${tr("Pelota en arco propio — Reiniciando jugada")}`, "info");
      }
    } else if (hitPost) {
      if (trn.autoRepeat || drill.id !== "open") trn.streak = 0;
      trn.lastNote = `🥅 ${tr("¡Palo!")} (${maxZ.toFixed(1)} cm)`;
      if (typeof window.showToast === "function") {
        window.showToast(`🥅 ${tr("¡Pegó en el palo!")} • ${tr("Alt. máx")}: ${maxZ.toFixed(1)} cm`, "info");
      }
    } else if (hitBar) {
      if (trn.autoRepeat || drill.id !== "open") trn.streak = 0;
      trn.lastNote = `⬆️ ${tr("Arriba del travesaño")} (${maxZ.toFixed(1)} cm)`;
      if (typeof window.showToast === "function") {
        window.showToast(`⬆️ ${tr("Por arriba del travesaño")} • ${tr("Alt. máx")}: ${maxZ.toFixed(1)} cm`, "info");
      }
    } else if (wentOut) {
      if (trn.autoRepeat || drill.id !== "open") trn.streak = 0;
      trn.lastNote = `↗️ ${tr("Afuera")} (${maxZ.toFixed(1)} cm)`;
    } else {
      if (trn.autoRepeat && drill.id !== "open") trn.streak = 0;
      trn.lastNote = `📏 ${tr("Alt. máx")}: ${maxZ.toFixed(1)} cm`;
    }

    st.tracker = null;
    st.phase = "PLAYING";
    st.phaseTeam = 0;
    st.currentTurn = 0;
    st.forcedShooterId = null;
    st.setupContext = null;
    st.currentShotType = drill.shotType;
    st.currentShotIsThrowIn = false;

    if (trn.autoRepeat || isMandatoryReset) {
      cancelAutoReset(st);
      trn.pendingMandatoryReset = isMandatoryReset;
      const delayMs = scored ? 1250 : isFoul ? 1100 : 950;
      trn.autoResetTimer = setTimeout(() => {
        trn.autoResetTimer = null;
        trn.pendingMandatoryReset = false;
        restoreSnapshot(st);
        if (typeof onAutoResetCb === "function") onAutoResetCb();
      }, delayMs);
    } else {
      BG.Physics.clampButtonsInsidePitch(st.buttons.filter((b) => !b.expelled), st.teamSides);
      refreshBanner(st);
    }
  }

  function setDrill(st, drillId) {
    if (!st || !st.training) return;
    const drill = getDrill(drillId);
    const t0 = getTeamBtns(st, 0);
    st.training.drillId = drill.id;
    st.training.wallCount = drill.defaultWall;
    st.training.gkMode = drill.defaultGk;
    st.training.squadCount = drill.defaultSquad;
    st.training.autoRepeat = drill.defaultAutoRepeat;
    st.training.arrangeMode = false;
    st.training.shooterCustomPlaced = false;
    st.training.pendingMandatoryReset = false;
    if (drill.id === "goalkick" && t0.gk) st.training.shooterSlot = t0.gk.slot;
    else if (st.training.shooterSlot === 0 && t0.field[0]) st.training.shooterSlot = t0.field[0].slot;
    setupDrillPositions(st);
  }

  function setShooterSlot(st, slotIdx) {
    if (!st || !st.training) return;
    const slot = Number(slotIdx);
    const t0 = getTeamBtns(st, 0);
    const nextBtn = t0.all.find((b) => b.slot === slot);
    if (!nextBtn) return;
    const prevBtn = pickShooterBtn(st);
    if (prevBtn && prevBtn !== nextBtn) {
      const px = prevBtn.x;
      const py = prevBtn.y;
      const pExp = prevBtn.expelled;
      prevBtn.x = nextBtn.x;
      prevBtn.y = nextBtn.y;
      prevBtn.expelled = nextBtn.expelled;
      nextBtn.x = px;
      nextBtn.y = py;
      nextBtn.expelled = pExp;
    }
    st.training.shooterSlot = slot;
    st.selectedButtonId = nextBtn.id;
    saveSnapshot(st);
    refreshBanner(st);
  }

  function setWallCount(st, count) {
    if (!st || !st.training) return;
    st.training.wallCount = clamp(Number(count) || 0, 0, 4);
    placeWallForBall(st);
    BG.Physics.resolveStaticOverlaps(st.buttons.filter((b) => !b.expelled), st.ball);
    saveSnapshot(st);
  }

  function cycleGkMode(st) {
    if (!st || !st.training) return;
    const order = ["smart", "static", "off"];
    const next = order[(order.indexOf(st.training.gkMode) + 1) % order.length];
    st.training.gkMode = next;
    placeRivalGkForBall(st);
    saveSnapshot(st);
  }

  function setSquadCount(st, count) {
    if (!st || !st.training) return;
    st.training.squadCount = [1, 3, 11].includes(Number(count)) ? Number(count) : 1;
    setupDrillPositions(st);
  }

  function toggleAutoRepeat(st) {
    if (!st || !st.training) return;
    st.training.autoRepeat = !st.training.autoRepeat;
    if (!st.training.autoRepeat) cancelAutoReset(st);
  }

  function toggleArrangeMode(st) {
    if (!st || !st.training) return;
    cancelAutoReset(st);
    st.training.arrangeMode = !st.training.arrangeMode;
    refreshBanner(st);
  }

  function toggleCornerSide(st) {
    if (!st || !st.training) return;
    st.training.cornerSide = st.training.cornerSide === "bottom" ? "top" : "bottom";
    setupDrillPositions(st);
  }

  function resetStats(st) {
    if (!st || !st.training) return;
    st.training.shots = 0;
    st.training.goals = 0;
    st.training.streak = 0;
    st.training.bestStreak = 0;
    st.training.lastNote = "";
  }

  BG.Training = {
    DRILLS,
    getDrill,
    applyTrainingToMatchState,
    setupDrillPositions,
    saveSnapshot,
    restoreSnapshot,
    cancelAutoReset,
    dragBall,
    dragButton,
    onShotResolved,
    setDrill,
    setShooterSlot,
    setWallCount,
    cycleGkMode,
    setSquadCount,
    toggleAutoRepeat,
    toggleArrangeMode,
    toggleCornerSide,
    resetStats,
    refreshBanner,
  };
})(window.BotonGame);
