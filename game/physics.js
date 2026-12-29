/**
 * BotonGame - Motor Físico 2.5D Determinista para Fútbol de Botones
 * Coordenadas en centímetros reales de mesa estándar: 165 cm x 100 cm.
 * Eje Z (altura) para elevación de pelota-botón, bloqueo según altura de botones,
 * travesaño del arco, pique amortiguado de disco lenticular y rodado sobre el borde.
 */
window.BotonGame = window.BotonGame || {};

(function (BG) {
  "use strict";

  const CONST = {
    PITCH_W: 165,
    PITCH_H: 100,
    MARGIN_X: 15,
    MARGIN_Y: 11,
    CENTER_X: 82.5,
    CENTER_Y: 50,
    CENTER_R: 13,
    PEN_W: 28,
    PEN_Y1: 24,
    PEN_Y2: 76,
    GOAL_AREA_W: 10,
    GOAL_AREA_Y1: 37,
    GOAL_AREA_Y2: 63,
    GOAL_Y1: 40,
    GOAL_Y2: 60,
    GOAL_W: 20,
    GOAL_DEPTH: 8.2,
    GOAL_CROSSBAR_Z: 7.8, // Altura de travesaño calibrada respecto a botones (0.55..1.45 cm) y parábola
    POST_R: 0.55,
    DEDO_CM: 1.8, // 1 dedo promedio = 1.8 cm (2 dedos = 3.6 cm, 4 dedos = 7.2 cm)
    BALL_R: 0.82,
    BALL_MASS: 0.14,
    GRAVITY: 360, // cm/s² calibrado para arco realista que entra debajo del travesaño
    BALL_GROUND_FRICTION: 128, // Disco plano frena rápido en la mesa
    BALL_EDGE_FRICTION: 38,    // Rodando sobre su borde desliza más antes de caer plano
    MAX_BALL_SPEED: 295,       // Tope físico horizontal (cm/s) para evitar aceleraciones irreales en rebotes múltiples/pinch
    STOP_SPEED: 1.4,
    FIXED_DT: 1 / 240,
  };

  const STOP_SPEED_SQ = CONST.STOP_SPEED * CONST.STOP_SPEED;

  const GOAL_POSTS = [
    { x: 0, y: CONST.GOAL_Y1 },
    { x: 0, y: CONST.GOAL_Y2 },
    { x: CONST.PITCH_W, y: CONST.GOAL_Y1 },
    { x: CONST.PITCH_W, y: CONST.GOAL_Y2 },
  ];

  // Estructura sólida completa de ambos arcos (laterales + fondo; sus extremos coinciden con los 4 postes verticales)
  const GOAL_WALL_SEGMENTS = [
    // Arco izquierdo
    { ax: 0, ay: CONST.GOAL_Y1, bx: -CONST.GOAL_DEPTH, by: CONST.GOAL_Y1, isNet: true },
    { ax: 0, ay: CONST.GOAL_Y2, bx: -CONST.GOAL_DEPTH, by: CONST.GOAL_Y2, isNet: true },
    { ax: -CONST.GOAL_DEPTH, ay: CONST.GOAL_Y1, bx: -CONST.GOAL_DEPTH, by: CONST.GOAL_Y2, isNet: true },
    // Arco derecho
    { ax: CONST.PITCH_W, ay: CONST.GOAL_Y1, bx: CONST.PITCH_W + CONST.GOAL_DEPTH, by: CONST.GOAL_Y1, isNet: true },
    { ax: CONST.PITCH_W, ay: CONST.GOAL_Y2, bx: CONST.PITCH_W + CONST.GOAL_DEPTH, by: CONST.GOAL_Y2, isNet: true },
    { ax: CONST.PITCH_W + CONST.GOAL_DEPTH, ay: CONST.GOAL_Y1, bx: CONST.PITCH_W + CONST.GOAL_DEPTH, by: CONST.GOAL_Y2, isNet: true },
  ];

  /**
   * Altura física/visual unificada de bloqueo del botón (usada igual por física y render 3D
   * para que la pelota NUNCA parezca atravesar un botón en vuelos rasos/medios).
   */
  function getButtonBlockHeight(btn) {
    const hz = btn && btn.phys && btn.phys.heightZ ? btn.phys.heightZ : 0.95;
    return Math.max(1.10, hz * 1.68);
  }

  // Buffer reutilizable para evitar crear un nuevo array en cada sub-paso físico (240 Hz + simulaciones de IA)
  const _activeButtonsBuf = [];

  function hypot(dx, dy) {
    return Math.sqrt(dx * dx + dy * dy);
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function createBall(x, y) {
    return {
      x: x !== undefined ? x : CONST.CENTER_X,
      y: y !== undefined ? y : CONST.CENTER_Y,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      r: CONST.BALL_R,
      mass: CONST.BALL_MASS,
      edgeRollTimer: 0,
      edgeRollAngle: 0,
      edgeRollCurve: 0,
      spinPhase: 0,
      restingOnButtonId: null,
      restingOffsetX: 0,
      restingOffsetY: 0,
      handballType: null, // 'encima' | null
    };
  }

  function createShotTracker(shooterBtn, buttons, ball, teamTurn, ballSkinId, themeIdOpt) {
    const startPos = {};
    for (const b of buttons) {
      startPos[b.id] = { x: b.x, y: b.y };
    }
    const activeTheme = (themeIdOpt && BG.TableThemes && typeof BG.TableThemes.get === "function")
      ? BG.TableThemes.get(themeIdOpt)
      : (BG.TableThemes && typeof BG.TableThemes.getActive === "function"
        ? BG.TableThemes.getActive()
        : null);
    const effBallId = ballSkinId || (BG.Progression && typeof BG.Progression.getEquippedBall === "function" ? BG.Progression.getEquippedBall() : "ball_classic");
    const ballPhys = (BG.Progression && typeof BG.Progression.getBallPhysics === "function")
      ? BG.Progression.getBallPhysics(effBallId)
      : { ballFrictionMult: 1.0, bounceMult: 1.0, loftMult: 1.0, restitutionMult: 1.0 };
    return {
      shooterId: shooterBtn.id,
      shooterTeam: teamTurn,
      startPos,
      frictionMult: activeTheme ? (activeTheme.frictionMult || 1.0) : 1.0,
      ballFrictionMult: (activeTheme ? (activeTheme.ballFrictionMult || 1.0) : 1.0) * (ballPhys.ballFrictionMult || 1.0),
      ballBounceMult: (activeTheme ? (activeTheme.bounceMult || 1.0) : 1.0) * (ballPhys.bounceMult || 1.0),
      ballLoftMult: ballPhys.loftMult || 1.0,
      ballRestitutionMult: ballPhys.restitutionMult || 1.0,
      enableAudio: false,
      hitPost: false,
      hitCrossbar: false,
      buttonFirstExit: {}, // { [btnId]: { x, y, edge } } punto exacto contra la banda donde salió por primera vez
      exitedButtons: new Set(), // Botones que ya salieron de la cancha en este tiro (efectos posteriores no valen)
      ballStartX: ball.x,
      ballStartY: ball.y,
      shooterTouchedBall: false,
      shooterCleanlyTouchedBall: false,
      shooterBoostUsed: false,
      otherTouchedBallBeforeShooter: false,
      shooterTouchedRivalBeforeBall: false,
      rivalTouchedBallBeforeShooter: false,
      rivalBallButtonId: null,
      rivalBallContactPos: null,
      directRivalIds: new Set(),
      hitRivalIds: new Set(),
      rivalContactPos: {}, // { [rivalBtnId]: { x, y } } punto exacto del primer contacto entre botones
      firstRivalContactPos: null, // fallback si la víctima con mayor desplazamiento fue movida en cadena
      lastTouchTeam: null,
      lastTouchButtonId: null,
      touchedDefender: false,
      touchedAttacker: false,
      goalSide: null, // 'left' | 'right'
      overCrossbar: false,
      outSide: null,  // 'top' | 'bottom' | 'left' | 'right'
      outPos: null,
      ballMoved: false,
      maxHeightZ: 0,
      bounced: 0,
      edgeRolled: false,
      elapsed: 0,
    };
  }

  /**
   * Calcula la elevación física real (0..0.96, donde 0 = 0° raso pared vertical y 1 = 90° vertical)
   * exclusivamente a partir del atributo 'elevacion_tiro' (1..20) del botón y la fuerza aplicada (0..1).
   * - Puntaje 1  => 0% (0°, pared vertical: nunca levanta la pelota)
   * - Puntaje 10 con ~75% de potencia => ~45% (~40°)
   * - Puntaje 20 con alta potencia    => ~96% (~86°, prácticamente 90°)
   */
  function computeAutoElevation(elevScore, power01) {
    const e = Number(elevScore) || 1;
    if (e <= 1.0) return 0;
    const slope01 = clamp((e - 1) / 19, 0, 1);
    const p = clamp(Number(power01) || 0, 0, 1);
    // Elevación clásica de fútbol de botones en tiros suaves/medios,
    // con techo en 0.70 (~63°) para evitar que botones de borde alto salten casi en vertical sin avanzar
    return clamp(slope01 * (0.28 + 0.88 * p), 0, 0.70);
  }

  /**
   * Lanza un botón con la púa/paleta según dirección y potencia (0..1).
   * La elevación se calcula automáticamente al impactar la pelota según la inclinación física del botón y la fuerza.
   */
  function applyButtonImpulse(btn, dirX, dirY, power01, elevationOrSeed, seedOpt) {
    const len = hypot(dirX, dirY);
    if (len < 1e-6) return;
    const nx = dirX / len;
    const ny = dirY / len;

    // Leve dispersión angular según 'limado' y consistencia de potencia según 'limado + pulido'
    const p = clamp(power01, 0.05, 1.0);
    const seed = seedOpt !== undefined ? seedOpt : (elevationOrSeed || 1);
    const scatter = btn.phys.scatterRad * (0.35 + 0.65 * p);
    const pseudo = Math.sin(seed * 12.9898 + btn.x * 78.233) * 43758.5453;
    const rand = (pseudo - Math.floor(pseudo)) * 2 - 1; // -1..1
    const angle = Math.atan2(ny, nx) + rand * scatter;

    const pseudoPow = Math.sin(seed * 39.346 + btn.y * 53.117 + btn.x * 11.73) * 43758.5453;
    const randPow = (pseudoPow - Math.floor(pseudoPow)) * 2 - 1; // -1..1
    const pScat = (btn.phys.powerScatter || 0) * (0.4 + 0.6 * p);
    const pEff = clamp(p * (1 + randPow * pScat), 0.05, 1.0);

    const speed = btn.phys.maxLaunchSpeed * (0.14 + 0.86 * Math.pow(pEff, 1.08));
    btn.vx = Math.cos(angle) * speed;
    btn.vy = Math.sin(angle) * speed;
    btn._shotPower01 = pEff;
    btn._shotSeed = seed;
  }

  /**
   * Avanza un sub-paso fijo dt de la simulación física 2.5D.
   */
  function stepSub(buttons, ball, tracker, dt) {
    _activeButtonsBuf.length = 0;
    for (let i = 0; i < buttons.length; i++) {
      if (!buttons[i].expelled) _activeButtonsBuf.push(buttons[i]);
    }
    const activeCount = _activeButtonsBuf.length;

    // 1. Integrar posiciones de botones y aplicar fricción según 'pulido'
    for (let i = 0; i < activeCount; i++) {
      const b = _activeButtonsBuf[i];
      b._prevX = b.x;
      b._prevY = b.y;
      if (b.vx === 0 && b.vy === 0) continue;
      const prevX = b.x;
      const prevY = b.y;
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      // Registrar el primer punto exacto donde un botón que estaba dentro cruza una banda/línea hacia afuera.
      // REGLA OFICIAL: Una vez que un botón sale de la cancha, ningún efecto posterior suyo vale
      // (no puede rebotar y volver a ingresar para golpear rivales ni la pelota).
      if (tracker && !tracker.buttonFirstExit[b.id]) {
        const wasInside = prevX >= 0 && prevX <= CONST.PITCH_W && prevY >= 0 && prevY <= CONST.PITCH_H;
        if (wasInside) {
          const postClearY = b.r + CONST.POST_R + 0.08;
          const inGoalMouth = b.y >= CONST.GOAL_Y1 + postClearY && b.y <= CONST.GOAL_Y2 - postClearY;
          const gkAllowedLeft = b.isGK && inGoalMouth && b.x >= -0.15;
          const gkAllowedRight = b.isGK && inGoalMouth && b.x <= CONST.PITCH_W + 0.15;

          if (b.y < 0) {
            const cx = clamp(b.x, 0, CONST.PITCH_W);
            tracker.buttonFirstExit[b.id] = { x: clamp(b.x, b.r, CONST.PITCH_W - b.r), y: b.r, lineX: cx, lineY: 0, edge: "top" };
            tracker.exitedButtons.add(b.id);
          } else if (b.y > CONST.PITCH_H) {
            const cx = clamp(b.x, 0, CONST.PITCH_W);
            tracker.buttonFirstExit[b.id] = { x: clamp(b.x, b.r, CONST.PITCH_W - b.r), y: CONST.PITCH_H - b.r, lineX: cx, lineY: CONST.PITCH_H, edge: "bottom" };
            tracker.exitedButtons.add(b.id);
          } else if (b.x < 0 && !gkAllowedLeft) {
            const cy = clamp(b.y, 0, CONST.PITCH_H);
            tracker.buttonFirstExit[b.id] = { x: b.r, y: clamp(b.y, b.r, CONST.PITCH_H - b.r), lineX: 0, lineY: cy, edge: "left" };
            tracker.exitedButtons.add(b.id);
          } else if (b.x > CONST.PITCH_W && !gkAllowedRight) {
            const cy = clamp(b.y, 0, CONST.PITCH_H);
            tracker.buttonFirstExit[b.id] = { x: CONST.PITCH_W - b.r, y: clamp(b.y, b.r, CONST.PITCH_H - b.r), lineX: CONST.PITCH_W, lineY: cy, edge: "right" };
            tracker.exitedButtons.add(b.id);
          }
        }
      }

      const alreadyExited = !!(tracker && tracker.exitedButtons && tracker.exitedButtons.has(b.id));
      const sp = hypot(b.vx, b.vy);
      if (sp > 0) {
        // Si ya salió de la cancha, frena rápido por fuera sin volver a ingresar
        const themeFric = tracker && tracker.frictionMult ? tracker.frictionMult : 1.0;
        const decel = b.phys.friction * themeFric * (alreadyExited ? 2.6 : 1.0) * dt;
        if (sp <= decel || sp < CONST.STOP_SPEED) {
          b.vx = 0;
          b.vy = 0;
        } else {
          const factor = (sp - decel) / sp;
          b.vx *= factor;
          b.vy *= factor;
        }
      }

      // Contener botones dentro del marco exterior de la mesa SIN rebotar de vuelta hacia la cancha
      const minX = -CONST.MARGIN_X + b.r;
      const maxX = CONST.PITCH_W + CONST.MARGIN_X - b.r;
      const minY = -CONST.MARGIN_Y + b.r;
      const maxY = CONST.PITCH_H + CONST.MARGIN_Y - b.r;
      if (b.x < minX) { b.x = minX; b.vx = 0; b.vy *= 0.4; }
      if (b.x > maxX) { b.x = maxX; b.vx = 0; b.vy *= 0.4; }
      if (b.y < minY) { b.y = minY; b.vy = 0; b.vx *= 0.4; }
      if (b.y > maxY) { b.y = maxY; b.vy = 0; b.vx *= 0.4; }

      // Si el botón ya salió de la cancha, impedirle volver a entrar al campo
      if (alreadyExited) {
        const ex = tracker.buttonFirstExit[b.id];
        if (ex) {
          if (ex.edge === "top" && b.y > -0.05) { b.y = -0.05; b.vy = 0; }
          if (ex.edge === "bottom" && b.y < CONST.PITCH_H + 0.05) { b.y = CONST.PITCH_H + 0.05; b.vy = 0; }
          if (ex.edge === "left" && b.x > -0.05) { b.x = -0.05; b.vx = 0; }
          if (ex.edge === "right" && b.x < CONST.PITCH_W + 0.05) { b.x = CONST.PITCH_W + 0.05; b.vx = 0; }
        }
      }
      // SIEMPRE colisionar sólidamente contra postes, laterales y fondo de ambos arcos
      // (incluso si ya cruzó la línea de gol: queda contenido dentro de la red, nunca atraviesa el arco)
      collideCircleWithGoalStructure(b, false, null, prevX, prevY);
    }

    // 2. Integrar pelota (si no quedó reposando encima de un botón)
    const prevBallX = ball.x;
    const prevBallY = ball.y;
    const prevBallZ = ball.z;
    if (ball.restingOnButtonId) {
      let host = null;
      for (let i = 0; i < activeCount; i++) {
        if (_activeButtonsBuf[i].id === ball.restingOnButtonId) {
          host = _activeButtonsBuf[i];
          break;
        }
      }
      if (host) {
        ball.x = host.x + (ball.restingOffsetX || 0);
        ball.y = host.y + (ball.restingOffsetY || 0);
        ball.z = getButtonBlockHeight(host);
        ball.vx = host.vx;
        ball.vy = host.vy;
        ball.vz = 0;
      }
    } else {
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.z += ball.vz * dt;

      if (ball.z > tracker.maxHeightZ) tracker.maxHeightZ = ball.z;

      if (ball.z > 0) {
        ball.vz -= CONST.GRAVITY * dt;
        const airDrag = 1 - 0.14 * dt;
        ball.vx *= airDrag;
        ball.vy *= airDrag;
        ball.spinPhase += hypot(ball.vx, ball.vy) * dt * 0.9;
      }

      // Impacto de la pelota con la mesa (Z <= 0)
      if (ball.z <= 0) {
        const impactVz = Math.abs(ball.vz);
        ball.z = 0;
        if (impactVz > 12) {
          tracker.bounced++;
          ball.vz = impactVz * clamp(0.34 * (tracker && tracker.ballBounceMult ? tracker.ballBounceMult : 1.0), 0.22, 0.52);
          const spBefore = hypot(ball.vx, ball.vy);
          ball.vx *= 0.72;
          ball.vy *= 0.72;

          // Rodado breve sobre el borde (de canto)
          if (
            ball.edgeRollTimer <= 0 &&
            impactVz > 18 &&
            spBefore > 26 &&
            tracker.bounced <= 2
          ) {
            const pCheck = Math.abs(Math.sin((ball.x + ball.y) * 1.37 + impactVz));
            if (pCheck > 0.58) {
              ball.edgeRollTimer = 0.35 + (pCheck - 0.58) * 1.1;
              ball.edgeRollAngle = Math.atan2(ball.vy, ball.vx);
              ball.edgeRollCurve = (pCheck > 0.78 ? 1 : -1) * 0.55;
              tracker.edgeRolled = true;
            }
          }
        } else {
          ball.vz = 0;
        }

        const sp = hypot(ball.vx, ball.vy);
        if (sp > 0) {
          const ballThemeFric = tracker && tracker.ballFrictionMult ? tracker.ballFrictionMult : 1.0;
          let fric = CONST.BALL_GROUND_FRICTION * ballThemeFric;
          if (ball.edgeRollTimer > 0 && sp > 12) {
            ball.edgeRollTimer -= dt;
            fric = CONST.BALL_EDGE_FRICTION * ballThemeFric;
            const ang = Math.atan2(ball.vy, ball.vx) + ball.edgeRollCurve * dt;
            ball.vx = Math.cos(ang) * sp;
            ball.vy = Math.sin(ang) * sp;
            ball.edgeRollAngle = ang;
            ball.spinPhase += sp * dt * 1.6;
          } else {
            ball.edgeRollTimer = 0;
          }
          const decel = fric * dt;
          if (sp <= decel || sp < CONST.STOP_SPEED) {
            ball.vx = 0;
            ball.vy = 0;
            ball.edgeRollTimer = 0;
          } else {
            const f = (sp - decel) / sp;
            ball.vx *= f;
            ball.vy *= f;
          }
        }
      }

      // Bordes exteriores de la mesa para la pelota
      const bMinX = -CONST.MARGIN_X + ball.r;
      const bMaxX = CONST.PITCH_W + CONST.MARGIN_X - ball.r;
      const bMinY = -CONST.MARGIN_Y + ball.r;
      const bMaxY = CONST.PITCH_H + CONST.MARGIN_Y - ball.r;
      if (ball.x < bMinX) { ball.x = bMinX; ball.vx = 0; ball.vy *= 0.4; }
      if (ball.x > bMaxX) { ball.x = bMaxX; ball.vx = 0; ball.vy *= 0.4; }
      if (ball.y < bMinY) { ball.y = bMinY; ball.vy = 0; ball.vx *= 0.4; }
      if (ball.y > bMaxY) { ball.y = bMaxY; ball.vy = 0; ball.vx *= 0.4; }

      collideCircleWithGoalStructure(ball, true, tracker, prevBallX, prevBallY);

      // Si la pelota ya salió oficialmente de la cancha, frenar rápido AL TOCAR EL PISO (no en el aire!)
      // e impedir que vuelva a ingresar al campo. Así un tiro por encima del travesaño sigue su arco natural
      // por sobre el techo del arco y cae claramente por detrás/afuera de la red.
      if (tracker && tracker.outSide) {
        if (ball.z <= 0.25) {
          const brake = Math.max(0, 1 - 6.5 * dt);
          ball.vx *= brake;
          ball.vy *= brake;
        }
        if (tracker.outSide === "top" && ball.y > -0.05) { ball.y = -0.05; ball.vy = 0; }
        else if (tracker.outSide === "bottom" && ball.y < CONST.PITCH_H + 0.05) { ball.y = CONST.PITCH_H + 0.05; ball.vy = 0; }
        else if (tracker.outSide === "left" && ball.x > -0.05) { ball.x = -0.05; ball.vx = 0; }
        else if (tracker.outSide === "right" && ball.x < CONST.PITCH_W + 0.05) { ball.x = CONST.PITCH_W + 0.05; ball.vx = 0; }
      }

      // Contención dentro del arco una vez convalidado el cruce de la línea de gol
      if (tracker && tracker.goalSide) {
        if (ball.z <= 0.25) {
          const brake = Math.max(0, 1 - 5.5 * dt);
          ball.vx *= brake;
          ball.vy *= brake;
        }
        if (tracker.goalSide === "left" && ball.x > -0.1) { ball.x = -0.1; ball.vx = Math.min(0, ball.vx); }
        else if (tracker.goalSide === "right" && ball.x < CONST.PITCH_W + 0.1) { ball.x = CONST.PITCH_W + 0.1; ball.vx = Math.max(0, ball.vx); }
      }
    }

    // 3. Colisiones botón vs botón
    for (let i = 0; i < activeCount; i++) {
      const a = _activeButtonsBuf[i];
      for (let j = i + 1; j < activeCount; j++) {
        resolveButtonButtonCollision(a, _activeButtonsBuf[j], tracker);
      }
    }

    // 3b. Reafirmar colisión sólida contra postes y redes tras empujes entre botones (incluso si estaban quietos)
    for (let i = 0; i < activeCount; i++) {
      const b = _activeButtonsBuf[i];
      if (b.x < 12 || b.x > CONST.PITCH_W - 12) {
        collideCircleWithGoalStructure(b, false, null, b._prevX, b._prevY);
      }
    }

    // 4. Colisiones botón vs pelota con detección continua (CCD anti-túnel) + altura Z sincronizada con el 3D
    //    Si la pelota ya salió de la cancha (tracker.outSide), no puede ser tocada ni rebotada de vuelta al campo
    if (!ball.restingOnButtonId && !(tracker && tracker.outSide)) {
      resolveBallAgainstAllButtons(_activeButtonsBuf, activeCount, ball, tracker, prevBallX, prevBallY, prevBallZ, dt);
      if (!ball.restingOnButtonId && (ball.x < 10 || ball.x > CONST.PITCH_W - 10)) {
        collideCircleWithGoalStructure(ball, true, tracker, prevBallX, prevBallY);
      }
    }

    // 5. Verificar cruce de línea de gol o salida (> 50% de la pelota = centro cruzó línea)
    if (!tracker.goalSide && !tracker.outSide) {
      const inMouthY = ball.y >= CONST.GOAL_Y1 + ball.r * 0.08 && ball.y <= CONST.GOAL_Y2 - ball.r * 0.08;
      const underBar = ball.z <= CONST.GOAL_CROSSBAR_Z;

      // En saque de banda, si durante el impacto inicial (< 0.18s) la pelota queda momentáneamente
      // aprisionada entre el sacador y un rival pegado sobre la banda (o junto al córner), exigir salida real hacia afuera
      // para evitar falsos positivos antes de que la pelota salga realmente del campo.
      const isInitialThrowPinchTop =
        tracker.wasThrowIn && tracker.ballStartY < 4 && tracker.elapsed < 0.18 && (ball.vy > -1.0 || ball.y > -ball.r * 0.6);
      const isInitialThrowPinchBot =
        tracker.wasThrowIn && tracker.ballStartY > CONST.PITCH_H - 4 && tracker.elapsed < 0.18 && (ball.vy < 1.0 || ball.y < CONST.PITCH_H + ball.r * 0.6);
      const isInitialThrowPinchLeft =
        tracker.wasThrowIn && tracker.ballStartX < 5 && tracker.elapsed < 0.18 && (ball.vx > -1.0 || ball.x > -ball.r * 0.6);
      const isInitialThrowPinchRight =
        tracker.wasThrowIn && tracker.ballStartX > CONST.PITCH_W - 5 && tracker.elapsed < 0.18 && (ball.vx < 1.0 || ball.x < CONST.PITCH_W + ball.r * 0.6);

      if (ball.x < 0 && !isInitialThrowPinchLeft) {
        if (inMouthY && underBar) {
          if (ball.x < -0.15) tracker.goalSide = "left";
        } else {
          tracker.outSide = "left";
          tracker.overCrossbar = inMouthY && !underBar;
          tracker.outPos = { x: 0, y: clamp(ball.y, 0, CONST.PITCH_H) };
        }
      } else if (ball.x > CONST.PITCH_W && !isInitialThrowPinchRight) {
        if (inMouthY && underBar) {
          if (ball.x > CONST.PITCH_W + 0.15) tracker.goalSide = "right";
        } else {
          tracker.outSide = "right";
          tracker.overCrossbar = inMouthY && !underBar;
          tracker.outPos = { x: CONST.PITCH_W, y: clamp(ball.y, 0, CONST.PITCH_H) };
        }
      } else if (ball.y < 0 && !isInitialThrowPinchTop) {
        tracker.outSide = "top";
        tracker.outPos = { x: clamp(ball.x, 0, CONST.PITCH_W), y: 0 };
      } else if (ball.y > CONST.PITCH_H && !isInitialThrowPinchBot) {
        tracker.outSide = "bottom";
        tracker.outPos = { x: clamp(ball.x, 0, CONST.PITCH_W), y: CONST.PITCH_H };
      }
    }

    tracker.elapsed += dt;
  }

  function resolveButtonButtonCollision(a, b, tracker) {
    const dx = b.x - a.x;
    const minDist = a.r + b.r;
    if (dx > minDist || dx < -minDist) return;
    const dy = b.y - a.y;
    if (dy > minDist || dy < -minDist) return;
    const distSq = dx * dx + dy * dy;
    if (distSq >= minDist * minDist || distSq < 1e-9) return;
    // REGLA OFICIAL: Ningún botón que ya haya salido de la cancha puede producir golpes/efectos válidos
    if (tracker && tracker.exitedButtons && (tracker.exitedButtons.has(a.id) || tracker.exitedButtons.has(b.id))) {
      return;
    }

    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;

    if (tracker) {
      if (a.id === tracker.shooterId && b.team !== a.team && !tracker.shooterCleanlyTouchedBall) {
        tracker.shooterTouchedRivalBeforeBall = true;
        tracker.directRivalIds.add(b.id);
        tracker.hitRivalIds.add(b.id);
        const ratio = a.r / (a.r + b.r);
        const cPos = { x: a.x + dx * ratio, y: a.y + dy * ratio };
        if (!tracker.rivalContactPos[b.id]) tracker.rivalContactPos[b.id] = cPos;
        if (!tracker.firstRivalContactPos) tracker.firstRivalContactPos = cPos;
      } else if (b.id === tracker.shooterId && a.team !== b.team && !tracker.shooterCleanlyTouchedBall) {
        tracker.shooterTouchedRivalBeforeBall = true;
        tracker.directRivalIds.add(a.id);
        tracker.hitRivalIds.add(a.id);
        const ratio = a.r / (a.r + b.r);
        const cPos = { x: a.x + dx * ratio, y: a.y + dy * ratio };
        if (!tracker.rivalContactPos[a.id]) tracker.rivalContactPos[a.id] = cPos;
        if (!tracker.firstRivalContactPos) tracker.firstRivalContactPos = cPos;
      } else if (!tracker.shooterCleanlyTouchedBall) {
        // Contacto en cadena (tirador -> compañero -> rival, o rival empujado -> otro rival)
        const aIsAttOrHit = a.team === tracker.shooterTeam || tracker.hitRivalIds.has(a.id);
        const bIsAttOrHit = b.team === tracker.shooterTeam || tracker.hitRivalIds.has(b.id);
        if (b.team !== tracker.shooterTeam && aIsAttOrHit) {
          tracker.shooterTouchedRivalBeforeBall = true;
          tracker.hitRivalIds.add(b.id);
          const ratio = a.r / (a.r + b.r);
          const cPos = { x: a.x + dx * ratio, y: a.y + dy * ratio };
          if (!tracker.rivalContactPos[b.id]) tracker.rivalContactPos[b.id] = cPos;
          if (!tracker.firstRivalContactPos) tracker.firstRivalContactPos = cPos;
        }
        if (a.team !== tracker.shooterTeam && bIsAttOrHit) {
          tracker.shooterTouchedRivalBeforeBall = true;
          tracker.hitRivalIds.add(a.id);
          const ratio = a.r / (a.r + b.r);
          const cPos = { x: a.x + dx * ratio, y: a.y + dy * ratio };
          if (!tracker.rivalContactPos[a.id]) tracker.rivalContactPos[a.id] = cPos;
          if (!tracker.firstRivalContactPos) tracker.firstRivalContactPos = cPos;
        }
      }
    }

    const invA = 1 / a.phys.mass;
    const invB = 1 / b.phys.mass;
    const invSum = invA + invB;
    const overlap = minDist - dist;
    a.x -= nx * overlap * (invA / invSum);
    a.y -= ny * overlap * (invA / invSum);
    b.x += nx * overlap * (invB / invSum);
    b.y += ny * overlap * (invB / invSum);

    const rvx = b.vx - a.vx;
    const rvy = b.vy - a.vy;
    const velAlongNormal = rvx * nx + rvy * ny;
    if (velAlongNormal > 0) return;

    const eA = a.phys && a.phys.btnRestitution !== undefined ? a.phys.btnRestitution : 0.78;
    const eB = b.phys && b.phys.btnRestitution !== undefined ? b.phys.btnRestitution : 0.78;
    const e = (eA + eB) * 0.5;
    const j = (-(1 + e) * velAlongNormal) / invSum;
    const ix = j * nx;
    const iy = j * ny;
    a.vx -= ix * invA;
    a.vy -= iy * invA;
    b.vx += ix * invB;
    b.vy += iy * invB;

    if (tracker && tracker.enableAudio && window.BotonSound && typeof window.BotonSound.playButtonHit === "function") {
      const impact = Math.min(1, Math.abs(velAlongNormal) / 95);
      if (impact > 0.08) window.BotonSound.playButtonHit(impact);
    }
  }

  /**
   * Encuentra el primer instante t ∈ [0, 1] del sub-paso donde la pelota y un botón entran en contacto
   * (detección continua de colisiones / CCD) para impedir que tiros rápidos atraviesen o salgan por el lado opuesto de un botón.
   */
  const _hitBufA = { tHit: 0, bxHit: 0, byHit: 0, hitX: 0, hitY: 0, hitZ: 0, prevBallZ: 0, blockH: 0, prevBallX: 0, prevBallY: 0, bPrevX: 0, bPrevY: 0 };
  const _hitBufB = { tHit: 0, bxHit: 0, byHit: 0, hitX: 0, hitY: 0, hitZ: 0, prevBallZ: 0, blockH: 0, prevBallX: 0, prevBallY: 0, bPrevX: 0, bPrevY: 0 };

  function findSweptBallButtonHit(btn, ball, prevBallX, prevBallY, prevBallZ, outBuf) {
    const minDist = btn.r + ball.r;
    const minDistSq = minDist * minDist;
    const bPrevX = btn._prevX !== undefined ? btn._prevX : btn.x;
    const bPrevY = btn._prevY !== undefined ? btn._prevY : btn.y;

    // Pre-filtro rápido AABB del movimiento relativo
    const minBX = (prevBallX < ball.x ? prevBallX : ball.x) - minDist;
    const maxBX = (prevBallX > ball.x ? prevBallX : ball.x) + minDist;
    const minBtnX = bPrevX < btn.x ? bPrevX : btn.x;
    const maxBtnX = bPrevX > btn.x ? bPrevX : btn.x;
    if (maxBtnX < minBX || minBtnX > maxBX) return null;

    const minBY = (prevBallY < ball.y ? prevBallY : ball.y) - minDist;
    const maxBY = (prevBallY > ball.y ? prevBallY : ball.y) + minDist;
    const minBtnY = bPrevY < btn.y ? bPrevY : btn.y;
    const maxBtnY = bPrevY > btn.y ? bPrevY : btn.y;
    if (maxBtnY < minBY || minBtnY > maxBY) return null;

    const ox = prevBallX - bPrevX;
    const oy = prevBallY - bPrevY;
    const rx = (ball.x - prevBallX) - (btn.x - bPrevX);
    const ry = (ball.y - prevBallY) - (btn.y - bPrevY);

    const blockH = getButtonBlockHeight(btn);
    let t0 = -1;
    let t1 = -1;
    const c = ox * ox + oy * oy - minDistSq;
    const a = rx * rx + ry * ry;
    const bCoef = ox * rx + oy * ry;
    if (c <= 0) {
      t0 = 0;
      t1 = 1;
      if (a > 1e-10) {
        const disc = bCoef * bCoef - a * c;
        if (disc >= 0) {
          t1 = clamp((-bCoef + Math.sqrt(disc)) / a, 0, 1);
        }
      }
    } else if (a > 1e-10 && bCoef < 0) {
      const disc = bCoef * bCoef - a * c;
      if (disc >= 0) {
        const sqrtD = Math.sqrt(disc);
        const r0 = (-bCoef - sqrtD) / a;
        const r1 = (-bCoef + sqrtD) / a;
        if (r0 <= 1 && r1 >= 0) {
          t0 = clamp(r0, 0, 1);
          t1 = clamp(r1, t0, 1);
        }
      }
    }
    if (t0 < 0) {
      // Fallback discreto al final del sub-paso
      const dxEnd = ball.x - btn.x;
      const dyEnd = ball.y - btn.y;
      if (dxEnd * dxEnd + dyEnd * dyEnd < minDistSq) {
        t0 = 1;
        t1 = 1;
      } else {
        return null;
      }
    }

    // Evaluar la altura Z en TODO el intervalo horizontal de solapamiento [t0, t1]:
    // si la pelota entra ligeramente arriba de blockH pero desciende por debajo mientras
    // sigue sobre el botón, detecta el impacto exacto en vez de atravesarlo en el siguiente sub-paso.
    const zLimit = blockH + 0.08;
    const z0 = prevBallZ + (ball.z - prevBallZ) * t0;
    const z1 = prevBallZ + (ball.z - prevBallZ) * t1;
    let tHit;
    if (z0 <= zLimit) {
      tHit = t0;
    } else if (z1 <= zLimit) {
      const zSpan = Math.max(1e-6, z0 - z1);
      tHit = clamp(t0 + (t1 - t0) * ((z0 - blockH) / zSpan), t0, t1);
    } else {
      return null;
    }

    const hitZ = prevBallZ + (ball.z - prevBallZ) * tHit;
    const bxHit = bPrevX + (btn.x - bPrevX) * tHit;
    const byHit = bPrevY + (btn.y - bPrevY) * tHit;
    const hitX = prevBallX + (ball.x - prevBallX) * tHit;
    const hitY = prevBallY + (ball.y - prevBallY) * tHit;
    if (outBuf) {
      outBuf.tHit = tHit;
      outBuf.bxHit = bxHit;
      outBuf.byHit = byHit;
      outBuf.hitX = hitX;
      outBuf.hitY = hitY;
      outBuf.hitZ = hitZ;
      outBuf.prevBallZ = prevBallZ;
      outBuf.blockH = blockH;
      outBuf.prevBallX = prevBallX;
      outBuf.prevBallY = prevBallY;
      outBuf.bPrevX = bPrevX;
      outBuf.bPrevY = bPrevY;
      return outBuf;
    }
    return { tHit, bxHit, byHit, hitX, hitY, hitZ, prevBallZ, blockH, prevBallX, prevBallY, bPrevX, bPrevY };
  }

  function resolveBallAgainstAllButtons(activeButtons, activeCount, ball, tracker, prevBallX, prevBallY, prevBallZ, dt) {
    let pX = prevBallX;
    let pY = prevBallY;
    let pZ = prevBallZ;
    let lastHitBtnId = null;
    let remFrac = 1.0;
    const stepDt = dt || CONST.FIXED_DT;

    // Hasta 4 pasadas ordenadas por primer contacto, preservando el barrido del tiempo restante
    // del sub-paso tras cada rebote (evita atravesar botones pegados o rebotes en cadena).
    for (let pass = 0; pass < 4; pass++) {
      let bestBtn = null;
      let bestHit = null;
      let candBuf = _hitBufA;
      for (let i = 0; i < activeCount; i++) {
        const btn = activeButtons[i];
        if (btn.id === lastHitBtnId) continue;
        if (tracker && tracker.exitedButtons && tracker.exitedButtons.has(btn.id)) continue;
        const hit = findSweptBallButtonHit(btn, ball, pX, pY, pZ, candBuf);
        if (hit && (!bestHit || hit.tHit < bestHit.tHit)) {
          bestHit = hit;
          bestBtn = btn;
          candBuf = candBuf === _hitBufA ? _hitBufB : _hitBufA;
        }
      }
      if (!bestBtn || !bestHit) break;
      resolveButtonBallCollision(bestBtn, ball, tracker, bestHit);
      if (ball.restingOnButtonId) break;
      lastHitBtnId = bestBtn.id;
      const usedFrac = remFrac * bestHit.tHit;
      remFrac = Math.max(0, remFrac - usedFrac);
      pX = ball.x;
      pY = ball.y;
      pZ = ball.z;
      if (remFrac > 1e-4) {
        const remDt = remFrac * stepDt;
        ball.x += ball.vx * remDt;
        ball.y += ball.vy * remDt;
        ball.z = Math.max(0, ball.z + ball.vz * remDt);
      } else {
        break;
      }
    }
  }

  function resolveButtonBallCollision(btn, ball, tracker, hitOpt) {
    // REGLA OFICIAL: Un botón que ya salió de la cancha no puede tocar ni desviar la pelota
    if (tracker && tracker.exitedButtons && tracker.exitedButtons.has(btn.id)) {
      return;
    }

    const minDist = btn.r + ball.r;
    const blockH = hitOpt ? hitOpt.blockH : getButtonBlockHeight(btn);
    const hitX = hitOpt ? hitOpt.hitX : ball.x;
    const hitY = hitOpt ? hitOpt.hitY : ball.y;
    const hitZ = hitOpt ? hitOpt.hitZ : ball.z;
    const bxHit = hitOpt ? hitOpt.bxHit : btn.x;
    const byHit = hitOpt ? hitOpt.byHit : btn.y;

    const dx = hitX - bxHit;
    const dy = hitY - byHit;
    const distSq = dx * dx + dy * dy;
    if (!hitOpt && distSq >= minDist * minDist) return;

    const dist = Math.sqrt(distSq) || 0.0001;

    // Si la pelota vuela claramente POR ENCIMA de la altura física/visual de este botón, pasa libre!
    if (hitZ > blockH + 0.08) {
      return;
    }

    const prevZ = hitOpt && hitOpt.prevBallZ !== undefined ? hitOpt.prevBallZ : hitZ;
    const isShooter = !!(tracker && btn.id === tracker.shooterId);

    // Caso 1: Pelota descendiendo sobre la copa superior del botón (posible Mano "encima")
    if (
      ball.vz <= 0 &&
      prevZ >= blockH - 0.14 &&
      hitZ >= blockH - 0.52 &&
      dist < btn.r * 0.88 &&
      (!isShooter || prevZ >= blockH)
    ) {
      const sp = hypot(ball.vx - btn.vx, ball.vy - btn.vy);
      const nearCenter = dist < btn.r * 0.58;
      const catchesCup =
        (Math.abs(ball.vz) < 72 && sp < 66) ||
        (nearCenter && Math.abs(ball.vz) < 92 && sp < 78);
      if (catchesCup) {
        const maxOff = btn.r * 0.52;
        const offScale = dist > maxOff ? maxOff / dist : 1;
        ball.restingOnButtonId = btn.id;
        ball.restingOffsetX = dx * offScale;
        ball.restingOffsetY = dy * offScale;
        ball.handballType = "encima";
        ball.x = btn.x + ball.restingOffsetX;
        ball.y = btn.y + ball.restingOffsetY;
        ball.z = blockH;
        ball.vz = 0;
        recordBallTouch(btn, tracker);
        tracker.ballMoved = true;
        return;
      } else {
        // Rebote amortiguado sobre la copa superior del botón (si pierde velocidad puede frenarse encima en el 2do pique)
        ball.z = blockH + 0.04;
        ball.vz = Math.abs(ball.vz) * 0.28;
        ball.vx = btn.vx + (ball.vx - btn.vx) * 0.56;
        ball.vy = btn.vy + (ball.vy - btn.vy) * 0.56;
        recordBallTouch(btn, tracker);
        tracker.ballMoved = true;
        return;
      }
    }

    // Caso 2: Impacto normal borde de botón <-> pelota (siempre expulsada hacia el lado de ENTRADA)
    let nx = dx / dist;
    let ny = dy / dist;
    const rvx0 = ball.vx - btn.vx;
    const rvy0 = ball.vy - btn.vy;
    if (hitOpt && hitOpt.tHit === 0 && dist < minDist * 0.85 && (rvx0 * nx + rvy0 * ny) > 0) {
      // Si la pelota ya había cruzado ligeramente el centro del botón, empujarla y rebotarla hacia el lado de ENTRADA
      const relPrevX = hitOpt.prevBallX - hitOpt.bPrevX;
      const relPrevY = hitOpt.prevBallY - hitOpt.bPrevY;
      const prevD = hypot(relPrevX, relPrevY);
      if (prevD > 0.05 && (relPrevX * rvx0 + relPrevY * rvy0) < 0) {
        nx = relPrevX / prevD;
        ny = relPrevY / prevD;
      } else {
        const rSp = hypot(rvx0, rvy0);
        if (rSp > 0.5) {
          nx = -rvx0 / rSp;
          ny = -rvy0 / rSp;
        }
      }
    }

    ball.x = btn.x + nx * (minDist + 0.02);
    ball.y = btn.y + ny * (minDist + 0.02);
    if (hitOpt && hitOpt.tHit < 1) {
      ball.z = Math.max(0, hitZ);
    }

    // Registrar contacto botón <-> pelota ANTES del filtro velAlongNormal,
    // para que cualquier roce/contacto real del tirador con la pelota cuente (no cobrar falta si golpeó rival y luego pelota)
    recordBallTouch(btn, tracker);
    tracker.ballMoved = true;

    const rvx = ball.vx - btn.vx;
    const rvy = ball.vy - btn.vy;
    const velAlongNormal = rvx * nx + rvy * ny;
    if (velAlongNormal > 0) return;

    const btnSpeed = hypot(btn.vx, btn.vy);
    const invBtn = 1 / btn.phys.mass;
    const invBall = 1 / ball.mass;

    const isFirstShooterStrike = isShooter && !(tracker && tracker.shooterBoostUsed);
    const powerBoost = isFirstShooterStrike ? btn.phys.shotPowerFactor : (isShooter ? 0.86 : 0.96);
    const e = clamp((btn.phys && btn.phys.ballRestitution !== undefined ? btn.phys.ballRestitution : 0.72) * (tracker && tracker.ballRestitutionMult ? tracker.ballRestitutionMult : 1.0), 0.55, 0.92);
    const j = (-(1 + e) * velAlongNormal) / (invBtn + invBall);

    ball.vx += (j * invBall * nx) * powerBoost;
    ball.vy += (j * invBall * ny) * powerBoost;

    btn.vx -= j * invBtn * nx * 0.55;
    btn.vy -= j * invBtn * ny * 0.55;

    // Elevación 3D (eje Z) automática derivada del 'angulo_borde' (1..20) del botón + fuerza de impacto:
    // - angulo_borde == 1: borde tipo "pared" -> 0° (siempre raso, nunca eleva la pelota)
    // - angulo_borde == 10 con ~75% de fuerza -> ~45% (~40° de salida)
    // - angulo_borde == 20 con alta fuerza -> ~96% (~86°, prácticamente vertical)
    let didLoft = false;
    const edgeAngleVal = btn.attrs.angulo_borde !== undefined ? btn.attrs.angulo_borde : (btn.attrs.elevacion_tiro || 1);
    if (isFirstShooterStrike && btnSpeed > 14) {
      if (edgeAngleVal > 1.0) {
        const arrivalPower01 = clamp(btnSpeed / Math.max(40, btn.phys.maxLaunchSpeed), 0.06, 1.0);
        const effPower01 = btn._shotPower01 !== undefined
          ? clamp(btn._shotPower01 * 0.62 + arrivalPower01 * 0.38, 0.06, 1.0)
          : arrivalPower01;
        const elev01 = computeAutoElevation(edgeAngleVal, effPower01);
        if (elev01 > 0.005) {
          const angRad = elev01 * (Math.PI * 0.5);
          const launchSpeed = hypot(ball.vx, ball.vy);
          const horizScale = Math.max(0.42, Math.cos(angRad));
          const vz = clamp(launchSpeed * Math.sin(angRad) * 0.62 * (tracker && tracker.ballLoftMult ? tracker.ballLoftMult : 1.0), 0, 128);
          ball.vx *= horizScale;
          ball.vy *= horizScale;
          if (vz > 2.0) {
            ball.vz = Math.max(ball.vz, vz);
            didLoft = vz > 14;
          }
        }
      }
    } else if (!isShooter && hypot(ball.vx, ball.vy) > 45 && ball.z < 0.3) {
      const pCheck = Math.abs(Math.sin(ball.x * 3.1 + ball.y * 2.7));
      if (pCheck > 0.72) {
        ball.edgeRollTimer = 0.35;
        ball.edgeRollCurve = pCheck > 0.86 ? 0.5 : -0.5;
        tracker.edgeRolled = true;
      }
    }

    if (isFirstShooterStrike && tracker) {
      tracker.shooterBoostUsed = true;
    }

    const postBallSp = hypot(ball.vx, ball.vy);
    if (postBallSp > CONST.MAX_BALL_SPEED) {
      const capScale = CONST.MAX_BALL_SPEED / postBallSp;
      ball.vx *= capScale;
      ball.vy *= capScale;
    }

    if (tracker && tracker.enableAudio && window.BotonSound && typeof window.BotonSound.playBallHit === "function") {
      const impact = Math.min(1, Math.abs(velAlongNormal) / 110);
      if (impact > 0.06) window.BotonSound.playBallHit(impact, didLoft);
    }
  }

  function recordBallTouch(btn, tracker) {
    if (!tracker) return;
    if (btn.id === tracker.shooterId) {
      tracker.shooterTouchedBall = true;
      // Solo anula posible falta si fue el PROPIO ejecutante quien golpeó la pelota
      // (y no un compañero ni un rival empujado previamente hacia ella)
      if (!tracker.otherTouchedBallBeforeShooter) {
        tracker.shooterCleanlyTouchedBall = true;
      }
    } else if (!tracker.shooterCleanlyTouchedBall) {
      const isTeammate = btn.team === tracker.shooterTeam;
      const isHitRival = btn.team !== tracker.shooterTeam && tracker.hitRivalIds && tracker.hitRivalIds.has(btn.id);
      if (isTeammate || isHitRival) {
        tracker.otherTouchedBallBeforeShooter = true;
        if (isHitRival) {
          tracker.rivalTouchedBallBeforeShooter = true;
          if (!tracker.rivalBallButtonId) {
            tracker.rivalBallButtonId = btn.id;
            tracker.rivalBallContactPos = { x: btn.x, y: btn.y };
          }
        }
      }
    }
    tracker.lastTouchTeam = btn.team;
    tracker.lastTouchButtonId = btn.id;
    if (btn.team === tracker.shooterTeam) {
      tracker.touchedAttacker = true;
    } else {
      tracker.touchedDefender = true;
    }
  }

  function segmentsCross2D(x1, y1, x2, y2, x3, y3, x4, y4) {
    const d1x = x2 - x1, d1y = y2 - y1;
    const d2x = x4 - x3, d2y = y4 - y3;
    const denom = d1x * d2y - d1y * d2x;
    if (Math.abs(denom) < 1e-9) return false;
    const sx = x3 - x1, sy = y3 - y1;
    const t = (sx * d2y - sy * d2x) / denom;
    const u = (sx * d1y - sy * d1x) / denom;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1;
  }

  /**
   * Colisión sólida círculo vs segmento (cápsula) con anti-túnel contra el cruce del segmento en un sub-paso.
   * Funciona desde adentro y desde afuera de la estructura del arco.
   */
  function collideCircleWithSegment(obj, ax, ay, bx, by, segR, restitution, prevX, prevY) {
    const minD = obj.r + segR;
    const abx = bx - ax;
    const aby = by - ay;
    const abLenSq = abx * abx + aby * aby;

    // Si en un sub-paso rápido el centro cruzó la pared del arco, devolverlo al lado de origen
    if (
      prevX !== undefined &&
      prevY !== undefined &&
      (prevX !== obj.x || prevY !== obj.y) &&
      segmentsCross2D(prevX, prevY, obj.x, obj.y, ax, ay, bx, by)
    ) {
      let tPrev = abLenSq > 1e-9 ? clamp(((prevX - ax) * abx + (prevY - ay) * aby) / abLenSq, 0, 1) : 0;
      const qx = ax + abx * tPrev;
      const qy = ay + aby * tPrev;
      let nx = prevX - qx;
      let ny = prevY - qy;
      const d = hypot(nx, ny);
      if (d > 1e-6) {
        nx /= d;
        ny /= d;
      } else {
        const len = Math.sqrt(abLenSq) || 1;
        nx = -aby / len;
        ny = abx / len;
      }
      obj.x = qx + nx * (minD + 0.02);
      obj.y = qy + ny * (minD + 0.02);
      const vn = obj.vx * nx + obj.vy * ny;
      if (vn < 0) {
        obj.vx -= (1 + restitution) * vn * nx;
        obj.vy -= (1 + restitution) * vn * ny;
      }
      return true;
    }

    const t = abLenSq > 1e-9 ? clamp(((obj.x - ax) * abx + (obj.y - ay) * aby) / abLenSq, 0, 1) : 0;
    const qx = ax + abx * t;
    const qy = ay + aby * t;
    const dx = obj.x - qx;
    const dy = obj.y - qy;
    const dSq = dx * dx + dy * dy;
    if (dSq >= minD * minD) return false;

    let nx, ny;
    if (dSq > 1e-9) {
      const d = Math.sqrt(dSq);
      nx = dx / d;
      ny = dy / d;
    } else if (prevX !== undefined && prevY !== undefined) {
      const pdx = prevX - qx;
      const pdy = prevY - qy;
      const pd = hypot(pdx, pdy);
      if (pd > 1e-6) {
        nx = pdx / pd;
        ny = pdy / pd;
      } else {
        const len = Math.sqrt(abLenSq) || 1;
        nx = -aby / len;
        ny = abx / len;
      }
    } else {
      const len = Math.sqrt(abLenSq) || 1;
      nx = -aby / len;
      ny = abx / len;
    }

    obj.x = qx + nx * (minD + 0.01);
    obj.y = qy + ny * (minD + 0.01);
    const vn = obj.vx * nx + obj.vy * ny;
    if (vn < 0) {
      obj.vx -= (1 + restitution) * vn * nx;
      obj.vy -= (1 + restitution) * vn * ny;
    }
    return true;
  }

  function collideCircleWithGoalStructure(obj, isBall, tracker, prevX, prevY) {
    // Salida rápida: la gran mayoría del tiempo el objeto está lejos de ambos arcos
    if (obj.x > 10 && obj.x < CONST.PITCH_W - 10) return;

    // 1. Postes verticales delanteros (sólidos para pelota y botones)
    const minD = obj.r + CONST.POST_R;
    const minDSq = minD * minD;
    for (let i = 0; i < 4; i++) {
      const p = GOAL_POSTS[i];
      const dx = obj.x - p.x;
      if (dx > minD || dx < -minD) continue;
      const dy = obj.y - p.y;
      if (dy > minD || dy < -minD) continue;
      const dSq = dx * dx + dy * dy;
      if (dSq < minDSq) {
        if (isBall && obj.z > CONST.GOAL_CROSSBAR_Z + 0.6) continue;
        let nx, ny;
        if (dSq > 1e-9) {
          const d = Math.sqrt(dSq);
          nx = dx / d;
          ny = dy / d;
        } else {
          // Si el centro coincidiera exactamente con el poste, empujar hacia el interior del campo
          nx = p.x < CONST.CENTER_X ? 1 : -1;
          ny = p.y < CONST.CENTER_Y ? -1 : 1;
          const nl = hypot(nx, ny);
          nx /= nl;
          ny /= nl;
        }
        obj.x = p.x + nx * (minD + 0.01);
        obj.y = p.y + ny * (minD + 0.01);
        const vn = obj.vx * nx + obj.vy * ny;
        if (vn < 0) {
          const e = isBall ? 0.65 : 0.42;
          obj.vx -= (1 + e) * vn * nx;
          obj.vy -= (1 + e) * vn * ny;
          if (isBall && tracker) {
            tracker.hitPost = true;
            if (tracker.enableAudio && window.BotonSound && typeof window.BotonSound.playPostHit === "function") {
              window.BotonSound.playPostHit(Math.min(1, Math.abs(vn) / 85));
            }
          }
        }
      }
    }

    if (isBall) {
      const inY = obj.y >= CONST.GOAL_Y1 && obj.y <= CONST.GOAL_Y2;
      // Travesaño horizontal
      if (inY && Math.abs(obj.z - CONST.GOAL_CROSSBAR_Z) < 0.7) {
        if (Math.abs(obj.x - 0) < obj.r + CONST.POST_R) {
          const spBar = hypot(obj.vx, obj.vz);
          obj.vx = -obj.vx * 0.58;
          obj.vz = Math.abs(obj.vz) * 0.45;
          obj.x = obj.x >= 0 ? obj.r + CONST.POST_R : -(obj.r + CONST.POST_R);
          if (tracker) {
            tracker.hitPost = true;
            tracker.hitCrossbar = true;
            if (tracker.enableAudio && window.BotonSound && typeof window.BotonSound.playPostHit === "function") {
              window.BotonSound.playPostHit(Math.min(1, spBar / 90));
            }
          }
        } else if (Math.abs(obj.x - CONST.PITCH_W) < obj.r + CONST.POST_R) {
          const spBar = hypot(obj.vx, obj.vz);
          obj.vx = -obj.vx * 0.58;
          obj.vz = Math.abs(obj.vz) * 0.45;
          obj.x = obj.x <= CONST.PITCH_W ? CONST.PITCH_W - (obj.r + CONST.POST_R) : CONST.PITCH_W + (obj.r + CONST.POST_R);
          if (tracker) {
            tracker.hitPost = true;
            tracker.hitCrossbar = true;
            if (tracker.enableAudio && window.BotonSound && typeof window.BotonSound.playPostHit === "function") {
              window.BotonSound.playPostHit(Math.min(1, spBar / 90));
            }
          }
        }
      }

      // Techo sólido de la red del arco: si la pelota pasó POR ENCIMA del travesaño, JAMÁS puede caer
      // adentro de la red (rebota sobre el techo y rueda claramente por detrás/afuera del arco)
      const inGoalRoofY = obj.y >= CONST.GOAL_Y1 - obj.r && obj.y <= CONST.GOAL_Y2 + obj.r;
      const overLeftRoof = obj.x <= 0.1 && obj.x >= -CONST.GOAL_DEPTH - obj.r && inGoalRoofY;
      const overRightRoof = obj.x >= CONST.PITCH_W - 0.1 && obj.x <= CONST.PITCH_W + CONST.GOAL_DEPTH + obj.r && inGoalRoofY;
      if ((tracker && tracker.overCrossbar) && (overLeftRoof || overRightRoof)) {
        const roofZ = CONST.GOAL_CROSSBAR_Z + 0.35;
        if (obj.z <= roofZ) {
          obj.z = roofZ;
          if (obj.vz < 0) obj.vz = Math.abs(obj.vz) * 0.25;
          // Deslizar suavemente hacia atrás del arco para caer por fuera de la red
          if (overLeftRoof) obj.vx = Math.min(obj.vx, -20);
          if (overRightRoof) obj.vx = Math.max(obj.vx, 20);
        }
      }

      // Red del arco (paredes laterales y fondo):
      // - Si entró por DEBAJO del travesaño: atrapa la pelota dentro de la red (gol).
      // - Si pasó por encima y ya cayó por detrás del arco: impide que rebote hacia adentro de la red.
      const enteredUnderBar = !(tracker && tracker.overCrossbar) && obj.z <= CONST.GOAL_CROSSBAR_Z;
      const outsideBehindNet = !!(tracker && tracker.overCrossbar && obj.z <= CONST.GOAL_CROSSBAR_Z);
      if (enteredUnderBar || outsideBehindNet) {
        for (let s = 0; s < GOAL_WALL_SEGMENTS.length; s++) {
          const seg = GOAL_WALL_SEGMENTS[s];
          const hitNet = collideCircleWithSegment(obj, seg.ax, seg.ay, seg.bx, seg.by, CONST.POST_R * 0.75, 0.18, prevX, prevY);
          if (hitNet && tracker && tracker.enableAudio && window.BotonSound && typeof window.BotonSound.playNetHit === "function") {
            const spNet = hypot(obj.vx, obj.vy);
            if (spNet > 8) window.BotonSound.playNetHit(Math.min(1, spNet / 75));
          }
        }
      }
    } else {
      // BOTONES (jugadores de campo y goleros): toda la estructura del arco (postes, redes laterales y red de fondo)
      // es 100% SÓLIDA tanto desde adentro del arco como desde afuera.
      for (let pass = 0; pass < 2; pass++) {
        let hitAny = false;
        for (let s = 0; s < GOAL_WALL_SEGMENTS.length; s++) {
          const seg = GOAL_WALL_SEGMENTS[s];
          if (collideCircleWithSegment(obj, seg.ax, seg.ay, seg.bx, seg.by, CONST.POST_R, 0.22, pass === 0 ? prevX : undefined, pass === 0 ? prevY : undefined)) {
            hitAny = true;
          }
        }
        if (!hitAny) break;
      }
    }
  }

  function isEverythingStopped(buttons, ball) {
    for (let i = 0; i < buttons.length; i++) {
      const b = buttons[i];
      if (b.expelled) continue;
      if (b.vx * b.vx + b.vy * b.vy > STOP_SPEED_SQ) return false;
    }
    if (!ball.restingOnButtonId) {
      if (ball.z > 0.05 || Math.abs(ball.vz) > 1.5) return false;
      if (ball.vx * ball.vx + ball.vy * ball.vy > STOP_SPEED_SQ) return false;
    }
    return true;
  }

  /**
   * Regla oficial de botones en límites de la cancha:
   * 1. Si un botón SALIÓ de la cancha (su centro cruzó una banda/línea, salvo el golero en su arco),
   *    VUELVE CONTRA LA BANDA EXACTA POR DONDE SALIÓ INICIALMENTE (firstExitMap[b.id]).
   * 2. Si solo tiene una pequeña parte sobresaliendo de las líneas, se ajusta hacia adentro
   *    para que la totalidad quede dentro de la cancha (el golero puede quedar hasta 50% en su arco).
   */
  function clampButtonsInsidePitch(buttons, teamSides, firstExitMap, keepClearBall) {
    const returnedOut = [];

    for (const b of buttons) {
      if (b.expelled) continue;
      const ownSide = teamSides ? teamSides[b.team] : (b.team === 0 ? -1 : 1);
      const postClearY = b.r + CONST.POST_R + 0.08;
      const inOwnGoalMouthY = b.y >= CONST.GOAL_Y1 + postClearY && b.y <= CONST.GOAL_Y2 - postClearY;

      const gkAllowedLeft = b.isGK && ownSide === -1 && inOwnGoalMouthY;
      const gkAllowedRight = b.isGK && ownSide === 1 && inOwnGoalMouthY;

      const exitedX =
        (b.x < (gkAllowedLeft ? -0.15 : 0)) ||
        (b.x > (gkAllowedRight ? CONST.PITCH_W + 0.15 : CONST.PITCH_W));
      const exitedY = b.y < 0 || b.y > CONST.PITCH_H;

      const exitPt = firstExitMap && firstExitMap[b.id];
      if ((exitedX || exitedY) && exitPt && !(b.isGK && ((ownSide === -1 && exitPt.edge === "left" && inOwnGoalMouthY) || (ownSide === 1 && exitPt.edge === "right" && inOwnGoalMouthY)))) {
        b.x = exitPt.x;
        b.y = exitPt.y;
        b.vx = 0;
        b.vy = 0;
        returnedOut.push(b);
      }

      // Ajuste fino para que ninguna pequeña parte sobresalga de las líneas NI se encime con un poste del arco
      b.y = clamp(b.y, b.r, CONST.PITCH_H - b.r);
      const inMouthNow = b.y >= CONST.GOAL_Y1 + postClearY && b.y <= CONST.GOAL_Y2 - postClearY;
      let minX = b.r;
      let maxX = CONST.PITCH_W - b.r;
      if (b.isGK && inMouthNow) {
        if (ownSide === -1) minX = 0;
        if (ownSide === 1) maxX = CONST.PITCH_W;
      }
      b.x = clamp(b.x, minX, maxX);
      collideCircleWithGoalStructure(b, false);
    }

    resolveStaticOverlaps(buttons, keepClearBall);
    return returnedOut;
  }

  /**
   * Mueve un botón a la posición válida más cercana DENTRO de la cancha que garantice
   * separación real (>= b.r + ball.r + pad) respecto de la pelota, incluso si la pelota está sobre la línea o un córner.
   */
  function pushButtonClearOfBallInsidePitch(b, ball, pad) {
    if (!b || !ball || ball.restingOnButtonId === b.id) return false;
    const need = b.r + (ball.r || CONST.BALL_R) + (pad !== undefined ? pad : 0.3);
    const dx = b.x - ball.x;
    const dy = b.y - ball.y;
    const d = hypot(dx, dy);
    if (d >= need) return false;

    const origX = b.x;
    const origY = b.y;
    const toCenterAng = Math.atan2(CONST.CENTER_Y - ball.y, CONST.CENTER_X - ball.x);
    const baseAng = d > 1e-4 ? Math.atan2(dy, dx) : toCenterAng;

    let bestX = origX;
    let bestY = origY;
    let bestValidMove = 1e9;
    let fallbackDist = d;
    let fallbackX = origX;
    let fallbackY = origY;

    const offsets = [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4, 1.85, -1.85, 2.35, -2.35, Math.PI];
    const tryAngles = [baseAng, toCenterAng];
    for (let k = 0; k < offsets.length; k++) {
      tryAngles.push(toCenterAng + offsets[k]);
    }

    const rTarget = need + 0.12;
    for (let k = 0; k < tryAngles.length; k++) {
      const ang = tryAngles[k];
      const cx = clamp(ball.x + Math.cos(ang) * rTarget, b.r + 0.05, CONST.PITCH_W - b.r - 0.05);
      const cy = clamp(ball.y + Math.sin(ang) * rTarget, b.r + 0.05, CONST.PITCH_H - b.r - 0.05);
      const cd = hypot(cx - ball.x, cy - ball.y);
      if (cd >= need) {
        const mv = hypot(cx - origX, cy - origY);
        if (mv < bestValidMove) {
          bestValidMove = mv;
          bestX = cx;
          bestY = cy;
        }
      } else if (cd > fallbackDist) {
        fallbackDist = cd;
        fallbackX = cx;
        fallbackY = cy;
      }
    }

    if (bestValidMove < 1e8) {
      b.x = bestX;
      b.y = bestY;
    } else {
      b.x = fallbackX;
      b.y = fallbackY;
    }
    return b.x !== origX || b.y !== origY;
  }

  function resolveStaticOverlaps(buttons, keepClearBall) {
    const active = buttons.filter((b) => !b.expelled);
    for (let iter = 0; iter < 8; iter++) {
      let moved = false;
      for (let i = 0; i < active.length; i++) {
        const a = active[i];
        for (let j = i + 1; j < active.length; j++) {
          const b = active[j];
          const dx = b.x - a.x;
          const minD = a.r + b.r + 0.08;
          if (dx > minD || dx < -minD) continue;
          const dy = b.y - a.y;
          if (dy > minD || dy < -minD) continue;
          const dSq = dx * dx + dy * dy;
          if (dSq < minD * minD) {
            const d = Math.sqrt(dSq);
            const nx = d > 1e-5 ? dx / d : 1;
            const ny = d > 1e-5 ? dy / d : 0;
            const push = (minD - d) * 0.5;
            a.x = clamp(a.x - nx * push, a.isGK ? 0 : a.r, a.isGK ? CONST.PITCH_W : CONST.PITCH_W - a.r);
            a.y = clamp(a.y - ny * push, a.r, CONST.PITCH_H - a.r);
            b.x = clamp(b.x + nx * push, b.isGK ? 0 : b.r, b.isGK ? CONST.PITCH_W : CONST.PITCH_W - b.r);
            b.y = clamp(b.y + ny * push, b.r, CONST.PITCH_H - b.r);
            moved = true;
          }
        }
      }
      // Nunca dejar que el reacomodo estático empuje a ningún botón dentro de un palo del arco ni encima de la pelota
      for (let i = 0; i < active.length; i++) {
        const b = active[i];
        if (keepClearBall && !keepClearBall.restingOnButtonId) {
          if (pushButtonClearOfBallInsidePitch(b, keepClearBall, 0.3)) moved = true;
        }
        if (b.x < 10 || b.x > CONST.PITCH_W - 10) {
          const ox = b.x, oy = b.y;
          collideCircleWithGoalStructure(b, false);
          if (b.x !== ox || b.y !== oy) moved = true;
        }
      }
      if (!moved) break;
    }
  }

  /**
   * Calcula las faltas según el desplazamiento de botones rivales en "dedos" (1.8 cm/dedo).
   * REGLAS OFICIALES:
   * - Si el botón que realiza el tiro toca la pelota en cualquier momento del disparo
   *   (incluso después de haber golpeado a un rival), NO es falta.
   * - Si el jugador que recibe la falta sale de la cancha por el impulso, la distancia se cuenta
   *   estrictamente hasta el punto exacto donde cruzó la línea de salida.
   * - Calcula 'suspensionMatches' (cada 4 dedos = 1 fecha de suspensión acumulativa).
   */
  function evaluateFoul(buttons, tracker) {
    const anyRivalHit = !!(tracker && ((tracker.hitRivalIds && tracker.hitRivalIds.size > 0) || tracker.shooterTouchedRivalBeforeBall));
    // REGLA OFICIAL: solo el ejecutante del tiro tocando limpiamente la pelota exime de falta.
    // Si golpeó a un compañero (y ese compañero tocó la pelota) o a un rival (y ese rival tocó la pelota),
    // y algún rival fue desplazado >= 2 dedos (borde a borde), ES FALTA (o penal en área propia).
    if (!tracker || !anyRivalHit || tracker.shooterCleanlyTouchedBall) {
      return { foul: false };
    }
    let worstDisp = 0;
    let worstRival = null;
    let worstStart = null;
    let worstExitedPitch = false;

    for (const b of buttons) {
      if (b.expelled || b.team === tracker.shooterTeam) continue;
      if (tracker.hitRivalIds && tracker.hitRivalIds.size > 0 && !tracker.hitRivalIds.has(b.id)) continue;
      const start = tracker.startPos[b.id];
      if (!start) continue;

      const exitPt = tracker.buttonFirstExit && tracker.buttonFirstExit[b.id];
      const endX = exitPt && exitPt.lineX !== undefined ? exitPt.lineX : b.x;
      const endY = exitPt && exitPt.lineY !== undefined ? exitPt.lineY : b.y;
      const centerDisp = hypot(endX - start.x, endY - start.y);
      // Criterio oficial de mesa: distancia libre entre el final del botón original y el comienzo del botón final
      const disp = Math.max(0, centerDisp - 2 * b.r);

      if (disp > worstDisp) {
        worstDisp = disp;
        worstRival = b;
        worstStart = start;
        worstExitedPitch = !!exitPt;
      }
    }

    if (!worstRival && tracker.rivalTouchedBallBeforeShooter && tracker.rivalBallButtonId) {
      worstRival = buttons.find((b) => b.id === tracker.rivalBallButtonId) || null;
      worstStart = (worstRival && tracker.startPos[worstRival.id]) || tracker.rivalBallContactPos || null;
    }

    const dedos = worstDisp / CONST.DEDO_CM;
    const roundedDedos = Math.round(dedos * 10) / 10;
    const roundedCm = Math.round(worstDisp * 10) / 10;
    const suspensionMatches = dedos > 4.0 ? Math.max(1, Math.floor(dedos / 4.0)) : 0;
    const contactPos =
      (worstRival && tracker.rivalContactPos && tracker.rivalContactPos[worstRival.id]) ||
      tracker.firstRivalContactPos ||
      tracker.rivalBallContactPos ||
      worstStart;
    const reason = tracker.rivalTouchedBallBeforeShooter ? "rival_hit_ball" : "displacement";

    if (dedos > 4.0) {
      return {
        foul: true,
        card: "red",
        reason,
        cm: roundedCm,
        dedos: roundedDedos,
        suspensionMatches,
        exitedPitch: worstExitedPitch,
        victim: worstRival,
        victimStart: worstStart,
        contactPos,
      };
    }
    if (dedos >= 2.0) {
      return {
        foul: true,
        card: "yellow",
        reason,
        cm: roundedCm,
        dedos: roundedDedos,
        suspensionMatches: 0,
        exitedPitch: worstExitedPitch,
        victim: worstRival,
        victimStart: worstStart,
        contactPos,
      };
    }
    // Si el desplazamiento borde-a-borde fue menor a 3.6 cm (2 dedos), NO es falta ni penal
    // (incluso si el botón rival tocó o empujó la pelota tras el contacto leve)
    return { foul: false, cm: roundedCm, dedos: roundedDedos };
  }

  function separateButtonFromBallTangentially(btn, ball, teamSides) {
    let dx = btn.x - ball.x;
    let dy = btn.y - ball.y;
    let d = hypot(dx, dy);
    if (d < 0.05) {
      dx = CONST.CENTER_X - ball.x;
      dy = CONST.CENTER_Y - ball.y;
      d = hypot(dx, dy) || 1;
    }
    const nx = dx / d;
    const ny = dy / d;
    const targetDist = btn.r + ball.r + 0.15;
    btn.x = ball.x + nx * targetDist;
    btn.y = ball.y + ny * targetDist;
    ball.restingOnButtonId = null;
    ball.restingOffsetX = 0;
    ball.restingOffsetY = 0;
    ball.handballType = null;
    ball.z = 0;
    clampButtonsInsidePitch([btn], teamSides, null, ball);
  }

  BG.Physics = {
    CONST,
    getButtonBlockHeight,
    collideCircleWithGoalStructure,
    pushButtonClearOfBallInsidePitch,
    computeAutoElevation,
    createBall,
    createShotTracker,
    applyButtonImpulse,
    stepSub,
    isEverythingStopped,
    clampButtonsInsidePitch,
    resolveStaticOverlaps,
    evaluateFoul,
    separateButtonFromBallTangentially,
    hypot,
    clamp,
  };
})(window.BotonGame);
