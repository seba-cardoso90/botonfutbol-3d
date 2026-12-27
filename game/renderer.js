/**
 * BotonGame - Renderizador Canvas 2D HiDPI de Mesa Real de Fútbol de Botones
 * Incluye:
 * - Extrusión 2.5D (canto lateral visible proporcional a la 'altura' real de cada botón)
 * - Flecha de dirección opcional (anillo de potencia limpio cuando está desactivada)
 * - Zonas contextuales para Penal (pasillo libre), Córner, Saque de Arco (4 dedos), Tiro Libre y Lateral
 * - Pelota lenticular con sombra 3D (eje Z) y rodado sobre su borde
 */
window.BotonGame = window.BotonGame || {};

(function (BG) {
  "use strict";

  const C = BG.Physics.CONST;

  const imageCache = new Map();
  let imgRevision2D = 0;
  let pitchBgCache = null;
  let pitchLinesCache = null;
  let pitchCacheKey = "";
  const trail2D = [];
  let lastTrail2DShot = -1;

  function getCachedImage(url) {
    if (!url) return null;
    if (imageCache.has(url)) {
      const entry = imageCache.get(url);
      return entry.loaded ? entry.img : null;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    const entry = { img, loaded: false };
    imageCache.set(url, entry);
    img.onload = () => { entry.loaded = true; imgRevision2D++; };
    img.onerror = () => { entry.loaded = false; };
    img.src = url;
    return null;
  }

  function createViewport(canvas) {
    const totalW = C.PITCH_W + C.MARGIN_X * 2;
    const totalH = C.PITCH_H + C.MARGIN_Y * 2;
    const shell = canvas.parentElement;
    const isFs = !!(shell && shell.closest && shell.closest(".game-fullscreen"));
    const fitToShell = !!(shell && (isFs || document.body.classList.contains("match-active")) && shell.clientHeight > 140);
    let cssW, cssH;

    if (fitToShell && shell) {
      const availW = Math.max(320, shell.clientWidth);
      const availH = Math.max(200, shell.clientHeight);
      const fit = Math.min(availW / totalW, availH / totalH);
      cssW = Math.floor(totalW * fit);
      cssH = Math.floor(totalH * fit);
      if (canvas.style.width !== cssW + "px") canvas.style.width = cssW + "px";
      if (canvas.style.height !== cssH + "px") canvas.style.height = cssH + "px";
    } else {
      const rect = shell ? shell.getBoundingClientRect() : canvas.getBoundingClientRect();
      cssW = Math.max(320, Math.floor(rect.width || 960));
      cssH = Math.round(cssW * (totalH / totalW));
      if (canvas.style.width !== "100%") canvas.style.width = "100%";
      if (canvas.style.height !== cssH + "px") canvas.style.height = cssH + "px";
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }

    const scale = (cssW * dpr) / totalW;
    return {
      dpr,
      cssW,
      cssH,
      scale,
      offsetX: C.MARGIN_X * scale,
      offsetY: C.MARGIN_Y * scale,
      toScreenX: (wx) => (wx + C.MARGIN_X) * scale,
      toScreenY: (wy) => (wy + C.MARGIN_Y) * scale,
      toWorldX: (clientX) => {
        const r = canvas.getBoundingClientRect();
        const px = (clientX - r.left) * dpr;
        return px / scale - C.MARGIN_X;
      },
      toWorldY: (clientY) => {
        const r = canvas.getBoundingClientRect();
        const py = (clientY - r.top) * dpr;
        return py / scale - C.MARGIN_Y;
      },
    };
  }

  function ensureStaticPitchCaches(vp, canvasW, canvasH, st) {
    const theme = BG.TableThemes ? BG.TableThemes.getActive() : null;
    const themeId = theme ? theme.id : "clasica";
    const gStyle = BG.TableThemes && typeof BG.TableThemes.getActiveGoalStyle === "function" ? BG.TableThemes.getActiveGoalStyle(st) : null;
    const userTeamIdx = st && st.mode === "2p" ? 0 : (st && st.mode === "online" && st.onlineRoom ? st.onlineRoom.seat : (st && st.mode === "ai" ? (1 - st.aiTeam) : 0));
    const clubPal = st && st.teams && st.teams[userTeamIdx] && st.teams[userTeamIdx].palette ? st.teams[userTeamIdx].palette : null;
    const gStyleId = gStyle ? `${gStyle.id}:${gStyle.useClubColors && clubPal ? clubPal.primary + clubPal.secondary : ""}` : "net_classic";
    const key = `${canvasW}x${canvasH}:${themeId}:${gStyleId}`;
    if (pitchCacheKey === key && pitchBgCache && pitchLinesCache) return;
    pitchCacheKey = key;

    const s = vp.scale;
    const ox = vp.offsetX;
    const oy = vp.offsetY;
    const pw = C.PITCH_W * s;
    const ph = C.PITCH_H * s;
    const fullW = (C.PITCH_W + C.MARGIN_X * 2) * s;
    const fullH = (C.PITCH_H + C.MARGIN_Y * 2) * s;

    // Capa 1 (estática): marco exterior + tablero barnizado + franjas + brillo del tema activo
    pitchBgCache = document.createElement("canvas");
    pitchBgCache.width = canvasW;
    pitchBgCache.height = canvasH;
    const bCtx = pitchBgCache.getContext("2d");

    const boardPadX = 6.5 * s;
    const boardPadY = 5.5 * s;

    if (BG.TableThemes && typeof BG.TableThemes.paintTableSurface === "function") {
      BG.TableThemes.paintTableSurface(bCtx, fullW, fullH, ox, oy, pw, ph, boardPadX, boardPadY, theme);
    } else {
      const borderGrad = bCtx.createLinearGradient(0, 0, 0, fullH);
      borderGrad.addColorStop(0, "#102145");
      borderGrad.addColorStop(0.5, "#172e5e");
      borderGrad.addColorStop(1, "#0d1b38");
      bCtx.fillStyle = borderGrad;
      bCtx.fillRect(0, 0, fullW, fullH);
      const bx = ox - boardPadX;
      const by = oy - boardPadY;
      const bw = pw + boardPadX * 2;
      const bh = ph + boardPadY * 2;
      const pitchGrad = bCtx.createRadialGradient(
        ox + pw * 0.5, oy + ph * 0.48, pw * 0.08,
        ox + pw * 0.5, oy + ph * 0.5, pw * 0.72
      );
      pitchGrad.addColorStop(0, "#248146");
      pitchGrad.addColorStop(0.55, "#1c6d39");
      pitchGrad.addColorStop(1, "#14532b");
      bCtx.fillStyle = pitchGrad;
      bCtx.fillRect(bx, by, bw, bh);
    }

    // Capa 2 (estática transparente): líneas del campo + arcos con red
    pitchLinesCache = document.createElement("canvas");
    pitchLinesCache.width = canvasW;
    pitchLinesCache.height = canvasH;
    const lCtx = pitchLinesCache.getContext("2d");

    const lineColor = (theme && theme.canvas && theme.canvas.lineColor) || "rgba(248, 250, 252, 0.90)";
    const dotColor = (theme && theme.canvas && theme.canvas.dotColor) || "#f8fafc";
    lCtx.strokeStyle = lineColor;
    lCtx.lineWidth = Math.max(1.5, 0.34 * s);
    lCtx.lineCap = "round";
    lCtx.lineJoin = "round";

    lCtx.strokeRect(ox, oy, pw, ph);

    lCtx.beginPath();
    lCtx.moveTo(ox + C.CENTER_X * s, oy);
    lCtx.lineTo(ox + C.CENTER_X * s, oy + ph);
    lCtx.stroke();

    lCtx.beginPath();
    lCtx.arc(ox + C.CENTER_X * s, oy + C.CENTER_Y * s, C.CENTER_R * s, 0, Math.PI * 2);
    lCtx.stroke();
    lCtx.fillStyle = dotColor;
    lCtx.beginPath();
    lCtx.arc(ox + C.CENTER_X * s, oy + C.CENTER_Y * s, 0.65 * s, 0, Math.PI * 2);
    lCtx.fill();

    lCtx.strokeRect(ox, oy + C.PEN_Y1 * s, C.PEN_W * s, (C.PEN_Y2 - C.PEN_Y1) * s);
    lCtx.strokeRect(ox + (C.PITCH_W - C.PEN_W) * s, oy + C.PEN_Y1 * s, C.PEN_W * s, (C.PEN_Y2 - C.PEN_Y1) * s);

    lCtx.strokeRect(ox, oy + C.GOAL_AREA_Y1 * s, C.GOAL_AREA_W * s, (C.GOAL_AREA_Y2 - C.GOAL_AREA_Y1) * s);
    lCtx.strokeRect(ox + (C.PITCH_W - C.GOAL_AREA_W) * s, oy + C.GOAL_AREA_Y1 * s, C.GOAL_AREA_W * s, (C.GOAL_AREA_Y2 - C.GOAL_AREA_Y1) * s);

    const penSpotL = 19 * s;
    const penSpotR = (C.PITCH_W - 19) * s;
    lCtx.beginPath();
    lCtx.arc(ox + penSpotL, oy + C.CENTER_Y * s, 0.55 * s, 0, Math.PI * 2);
    lCtx.arc(ox + penSpotR, oy + C.CENTER_Y * s, 0.55 * s, 0, Math.PI * 2);
    lCtx.fill();

    lCtx.beginPath();
    lCtx.arc(ox + penSpotL, oy + C.CENTER_Y * s, 12.2 * s, -0.74, 0.74);
    lCtx.stroke();
    lCtx.beginPath();
    lCtx.arc(ox + penSpotR, oy + C.CENTER_Y * s, 12.2 * s, Math.PI - 0.74, Math.PI + 0.74);
    lCtx.stroke();

    const cr = 2.6 * s;
    lCtx.beginPath(); lCtx.arc(ox, oy, cr, 0, Math.PI * 0.5); lCtx.stroke();
    lCtx.beginPath(); lCtx.arc(ox + pw, oy, cr, Math.PI * 0.5, Math.PI); lCtx.stroke();
    lCtx.beginPath(); lCtx.arc(ox, oy + ph, cr, -Math.PI * 0.5, 0); lCtx.stroke();
    lCtx.beginPath(); lCtx.arc(ox + pw, oy + ph, cr, Math.PI, Math.PI * 1.5); lCtx.stroke();

    drawGoal(lCtx, vp, -1, gStyle, clubPal);
    drawGoal(lCtx, vp, 1, gStyle, clubPal);
  }

  function drawTableAndPitch(ctx, vp, st) {
    const s = vp.scale;
    const ox = vp.offsetX;
    const oy = vp.offsetY;
    const pw = C.PITCH_W * s;

    ensureStaticPitchCaches(vp, ctx.canvas.width, ctx.canvas.height, st);
    // 1 y 2. Marco + superficie verde barnizada (desde caché offscreen ultrarrápido)
    ctx.drawImage(pitchBgCache, 0, 0);

    // 3. Zonas contextuales de la fase actual (debajo de las líneas blancas)
    drawPhaseZoneOverlays(ctx, vp, st);

    // 4 y 5. Líneas blancas del campo + arcos con red (desde caché offscreen)
    ctx.drawImage(pitchLinesCache, 0, 0);

    if (st && st.teams && st.teams.length === 2) {
      ctx.save();
      const leftTeam = st.teamSides[0] === -1 ? st.teams[0] : st.teams[1];
      const rightTeam = st.teamSides[0] === 1 ? st.teams[0] : st.teams[1];

      // Bancos de suplentes visuales en el marco superior azul de la mesa 2.5D
      const drawBench2D = (team, isLeft) => {
        const subs = Array.isArray(team.bench) ? team.bench.slice(0, 9) : [];
        const bw = 66 * s;
        const bh = 5.4 * s;
        const bx = isLeft ? ox + 2 * s : ox + pw - bw - 2 * s;
        const by = oy - 10.4 * s;
        ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
        ctx.strokeStyle = team.palette.primary;
        ctx.lineWidth = Math.max(1.2, 0.25 * s);
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 1.4 * s);
        ctx.fill();
        ctx.stroke();

        ctx.font = `800 ${Math.max(9, Math.round(2.05 * s))}px Inter, sans-serif`;
        ctx.fillStyle = "#e2e8f0";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(`🪑 ${String(team.name || "").slice(0, 12)} (${subs.length})`, bx + 1.6 * s, by + bh * 0.5);

        const dotR = 1.55 * s;
        const startX = bx + bw - 2.6 * s;
        for (let i = 0; i < subs.length; i++) {
          const cx = startX - i * (dotR * 2.25);
          if (cx < bx + 26 * s) break;
          const cy = by + bh * 0.5;
          ctx.fillStyle = team.palette.primary;
          ctx.beginPath();
          ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = subs[i].isGK ? "#facc15" : (team.palette.secondary || "#fff");
          ctx.lineWidth = Math.max(1, 0.18 * s);
          ctx.stroke();
          ctx.fillStyle = "#ffffff";
          ctx.font = `800 ${Math.max(7, Math.round(1.35 * s))}px Inter, sans-serif`;
          ctx.textAlign = "center";
          ctx.fillText(subs[i].number || "", cx, cy + 0.1 * s);
        }
      };

      drawBench2D(leftTeam, true);
      drawBench2D(rightTeam, false);
      ctx.restore();
    }
  }

  function drawPhaseZoneOverlays(ctx, vp, st) {
    if (!st) return;
    const s = vp.scale;
    const ox = vp.offsetX;
    const oy = vp.offsetY;

    // Pasillo de tiro libre en PENAL o TANDA DE PENALES (desde el punto central al arco rival)
    if (
      (st.phase === "PENALTY_SHOOTER_PLACE" ||
        st.phase === "PENALTY_GK_PLACE" ||
        st.phase === "PENALTY_ATT_PLACE" ||
        st.phase === "SHOOTOUT_SHOOTER_PLACE" ||
        st.phase === "SHOOTOUT_GK_PLACE") &&
      st.setupContext
    ) {
      const defSide = st.setupContext.defSide;
      const x1 = defSide === -1 ? ox : ox + C.CENTER_X * s;
      const w = C.CENTER_X * s;
      ctx.save();
      ctx.fillStyle = "rgba(250, 204, 21, 0.11)";
      ctx.fillRect(x1, oy + (C.GOAL_Y1 - 6) * s, w, (C.GOAL_W + 12) * s);
      ctx.restore();
    }

    // Córner: área restringida o habilitada + círculo de 4 dedos para la defensa
    if ((st.phase === "CORNER_ATT_PLACE" || st.phase === "CORNER_DEF_PLACE") && st.setupContext) {
      const defSide = st.setupContext.defSide;
      const allow = st.setupContext.allowAttackersInBox;
      const rx = defSide === -1 ? ox : ox + (C.PITCH_W - C.PEN_W) * s;
      const ry = oy + C.PEN_Y1 * s;
      ctx.save();
      ctx.fillStyle = allow ? "rgba(16, 185, 129, 0.16)" : "rgba(239, 68, 68, 0.18)";
      ctx.fillRect(rx, ry, C.PEN_W * s, (C.PEN_Y2 - C.PEN_Y1) * s);
      if (st.phase === "CORNER_DEF_PLACE") {
        drawFourDedosRing(ctx, vp, st.ball.x, st.ball.y);
      }
      ctx.restore();
    }

    // Anillo de posicionamiento libre del lanzador en Córner / Lateral / Tiro Libre / Penal / Saque Inicial
    if (
      st.phase === "CORNER_PICK_TAKER" ||
      st.phase === "THROW_IN_PICK" ||
      st.phase === "FK_RIVAL_SHOOTER" ||
      st.phase === "FK_OWN_SELECT" ||
      st.phase === "KICKOFF_PICK_TAKER" ||
      st.phase === "PENALTY_SHOOTER_PLACE"
    ) {
      const ringRad = (st.phase === "CORNER_PICK_TAKER" || st.phase === "THROW_IN_PICK") ? 13 : 14;
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.85)";
      ctx.lineWidth = Math.max(1.5, 0.3 * s);
      ctx.beginPath();
      ctx.arc(vp.toScreenX(st.ball.x), vp.toScreenY(st.ball.y), ringRad * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Indicador visual de que la pelota se puede arrastrar/acomodar en esta fase
    if (st.phase === "GOAL_KICK_DEF_PLACE" || (st.setupContext && st.setupContext.allowBallDrag)) {
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = "rgba(250, 204, 21, 0.92)";
      ctx.lineWidth = Math.max(1.5, 0.28 * s);
      ctx.beginPath();
      ctx.arc(vp.toScreenX(st.ball.x), vp.toScreenY(st.ball.y), 3.1 * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Saque de arco / Saque de golero: áreas resaltadas + restricción rival
    if ((st.phase === "GOAL_KICK_DEF_PLACE" || st.phase === "GOAL_KICK_OPP_PLACE") && st.setupContext) {
      const defSide = st.setupContext.defSide;
      const isGkSave = !!st.setupContext.isGkSave;
      const rx = defSide === -1 ? ox : ox + (C.PITCH_W - C.PEN_W) * s;
      const ry = oy + C.PEN_Y1 * s;
      ctx.save();
      if (st.phase === "GOAL_KICK_DEF_PLACE") {
        ctx.fillStyle = "rgba(56, 189, 248, 0.18)";
        ctx.fillRect(rx, ry, C.PEN_W * s, (C.PEN_Y2 - C.PEN_Y1) * s);
        // Resaltar en rojo el área rival: el equipo que saca de arco tampoco puede meter botones ahí
        const oppSide = -defSide;
        const orx = oppSide === -1 ? ox : ox + (C.PITCH_W - C.PEN_W) * s;
        ctx.fillStyle = "rgba(239, 68, 68, 0.18)";
        ctx.fillRect(orx, ry, C.PEN_W * s, (C.PEN_Y2 - C.PEN_Y1) * s);
        if (!isGkSave) drawFourDedosRing(ctx, vp, st.ball.x, st.ball.y);
      } else if (isGkSave) {
        // En saque de golero tras atajada, TODA la mitad de cancha del sacador está prohibida para el rival
        const hx = defSide === -1 ? ox : ox + C.CENTER_X * s;
        ctx.fillStyle = "rgba(239, 68, 68, 0.16)";
        ctx.fillRect(hx, oy, C.CENTER_X * s, C.PITCH_H * s);
      } else {
        ctx.fillStyle = "rgba(239, 68, 68, 0.16)";
        ctx.fillRect(rx, ry, C.PEN_W * s, (C.PEN_Y2 - C.PEN_Y1) * s);
        drawFourDedosRing(ctx, vp, st.ball.x, st.ball.y);
      }
      ctx.restore();
    }

    if (st.phase === "FK_OWN_SELECT" || st.phase === "FK_OWN_DEF_ONE" || st.phase === "FK_RIVAL_DEF_PLACE") {
      drawFourDedosRing(ctx, vp, st.ball.x, st.ball.y);
    }

    if (st.phase === "KICKOFF_SETUP_0" || st.phase === "KICKOFF_SETUP_1") {
      ctx.save();
      ctx.fillStyle = "rgba(250, 204, 21, 0.12)";
      ctx.beginPath();
      ctx.arc(ox + C.CENTER_X * s, oy + C.CENTER_Y * s, C.CENTER_R * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawFourDedosRing(ctx, vp, wx, wy) {
    const s = vp.scale;
    const cx = vp.toScreenX(wx);
    const cy = vp.toScreenY(wy);
    const rad = (4 * C.DEDO_CM + C.BALL_R) * s;
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = "rgba(251, 191, 36, 0.78)";
    ctx.lineWidth = Math.max(1.5, 0.28 * s);
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = `600 ${Math.max(9, Math.round(2.1 * s))}px Inter, sans-serif`;
    ctx.fillStyle = "rgba(253, 224, 71, 0.9)";
    ctx.textAlign = "center";
    ctx.fillText("7.2 cm", cx, cy - rad - 3);
    ctx.restore();
  }

  function drawGoal(ctx, vp, side, gStyle, clubPal) {
    const s = vp.scale;
    const y1 = vp.toScreenY(C.GOAL_Y1);
    const y2 = vp.toScreenY(C.GOAL_Y2);
    const gh = y2 - y1;
    const gd = C.GOAL_DEPTH * s;
    const gx = side === -1 ? vp.toScreenX(0) - gd : vp.toScreenX(C.PITCH_W);

    const fillStyle = (gStyle && gStyle.c2dFill) || "rgba(241, 245, 249, 0.16)";
    const netColor = gStyle && gStyle.useClubColors && clubPal
      ? (clubPal.primary || "rgba(56, 189, 248, 0.5)")
      : ((gStyle && gStyle.c2dNet) || "rgba(226, 232, 240, 0.28)");
    const frameColor = (gStyle && gStyle.c2dFrame) || "#f8fafc";
    const postColor = (gStyle && gStyle.c2dPost) || "#ffffff";

    ctx.save();
    ctx.fillStyle = fillStyle;
    ctx.fillRect(gx, y1, gd, gh);

    ctx.strokeStyle = netColor;
    ctx.lineWidth = gStyle && gStyle.id === "net_retro" ? 1.6 : 1.1;
    const step = Math.max(4, 1.8 * s);
    for (let x = gx; x <= gx + gd; x += step) {
      ctx.beginPath(); ctx.moveTo(x, y1); ctx.lineTo(x, y2); ctx.stroke();
    }
    for (let y = y1; y <= y2; y += step) {
      ctx.beginPath(); ctx.moveTo(gx, y); ctx.lineTo(gx + gd, y); ctx.stroke();
    }

    ctx.strokeStyle = frameColor;
    ctx.lineWidth = Math.max(2.4, 0.65 * s);
    ctx.beginPath();
    if (side === -1) {
      ctx.moveTo(vp.toScreenX(0), y1);
      ctx.lineTo(gx, y1);
      ctx.lineTo(gx, y2);
      ctx.lineTo(vp.toScreenX(0), y2);
    } else {
      ctx.moveTo(vp.toScreenX(C.PITCH_W), y1);
      ctx.lineTo(gx + gd, y1);
      ctx.lineTo(gx + gd, y2);
      ctx.lineTo(vp.toScreenX(C.PITCH_W), y2);
    }
    ctx.stroke();

    const postX = side === -1 ? vp.toScreenX(0) : vp.toScreenX(C.PITCH_W);
    ctx.fillStyle = postColor;
    ctx.beginPath(); ctx.arc(postX, y1, Math.max(2.5, C.POST_R * s), 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(postX, y2, Math.max(2.5, C.POST_R * s), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function getGkColors(team) {
    if (team && team.gkPalette) return team.gkPalette;
    if (team && team.palette && team.palette.gkPalette) return team.palette.gkPalette;
    const pal = team && team.palette;
    const grp = pal && pal.group;
    const useCyan = grp === "yellow" || grp === "orange";
    return useCyan
      ? { main: "#06b6d4", bright: "#22d3ee", dark: "#0e7490" }
      : { main: "#eab308", bright: "#fde047", dark: "#a16207" };
  }

  function drawButton(ctx, vp, st, btn, interaction) {
    if (btn.expelled) return;
    const s = vp.scale;
    const baseX = vp.toScreenX(btn.x);
    const baseY = vp.toScreenY(btn.y);
    const r = btn.r * s;
    const team = st.teams[btn.team];
    const pal = team.palette;
    const gkCol = btn.isGK ? getGkColors(team) : null;
    const isSelected = st.selectedButtonId === btn.id;
    const isHovered = interaction && interaction.hoverButtonId === btn.id;
    const isLocked = !st.forcedShooterId && st.throwInLockedBtnId[btn.team] === btn.id && st.currentTurn === btn.team && st.phase === "PLAYING";
    const isMovableSetup = canDragInCurrentPhase(st, btn);

    // Extrusión 2.5D proporcional a la ALTURA física del botón y ángulo del bisel (angulo_borde 1..20)
    const heightPx = Math.max(1.8, (btn.phys.heightZ * 1.05) * s);
    const edgeScore = Number(btn.attrs && (btn.attrs.angulo_borde !== undefined ? btn.attrs.angulo_borde : btn.attrs.elevacion_tiro)) || 1;
    const slope01 = Math.max(0, Math.min(1, (edgeScore - 1) / 19));
    const capR = r * (0.93 - slope01 * 0.20);
    const cx = baseX;
    const cy = baseY - heightPx;

    ctx.save();

    // 1. Sombra proyectada sobre la mesa (más desplazada cuanto más alto es el botón)
    ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
    ctx.beginPath();
    ctx.ellipse(baseX + heightPx * 0.55, baseY + heightPx * 0.45, r * 1.03, r * 0.98, 0, 0, Math.PI * 2);
    ctx.fill();

    // 1b. Aro permanente en la base del botón (doble aro distintivo para el golero: halo GK + color del club)
    if (btn.isGK) {
      ctx.strokeStyle = pal.accent || pal.primary;
      ctx.lineWidth = Math.max(2.0, 0.42 * s);
      ctx.beginPath();
      ctx.arc(baseX, baseY, r + 0.58 * s, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = gkCol.bright;
      ctx.lineWidth = Math.max(2.6, 0.56 * s);
      ctx.beginPath();
      ctx.arc(baseX, baseY, r + 0.24 * s, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.strokeStyle = pal.accent || pal.primary;
      ctx.lineWidth = Math.max(2.0, 0.46 * s);
      ctx.beginPath();
      ctx.arc(baseX, baseY, r + 0.32 * s, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (BG.TableThemes && typeof BG.TableThemes.getActiveButtonFinish === "function") {
      const userTeamIdx = st.mode === "2p" ? -1 : (st.mode === "online" && st.onlineRoom ? st.onlineRoom.seat : (st.mode === "ai" ? (1 - st.aiTeam) : 0));
      const fin = (userTeamIdx === -1 || btn.team === userTeamIdx) ? BG.TableThemes.getActiveButtonFinish(st) : null;
      if (fin && fin.c2dRim) {
        ctx.save();
        ctx.strokeStyle = fin.c2dRim;
        ctx.lineWidth = Math.max(2.2, 0.44 * s);
        ctx.beginPath();
        ctx.arc(baseX, baseY, r + 0.08 * s, 0, Math.PI * 2);
        ctx.stroke();
        if (fin.c2dCrown) {
          ctx.strokeStyle = fin.c2dCrown;
          ctx.lineWidth = Math.max(1.5, 0.28 * s);
          ctx.beginPath();
          ctx.arc(cx, cy, capR + 0.16 * s, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 2. Canto lateral y falda biselada 2.5D (muestra el ángulo del borde que eleva la pelota)
    ctx.fillStyle = btn.isGK ? gkCol.dark : (pal.dark || pal.primary);
    ctx.beginPath();
    ctx.arc(baseX, baseY, r, 0, Math.PI * 2);
    ctx.fill();

    // Falda cónica inclinada entre la base (r) y la tapa superior (capR)
    const bevelGrad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    bevelGrad.addColorStop(0, btn.isGK ? gkCol.bright : pal.accent);
    bevelGrad.addColorStop(0.55, btn.isGK ? gkCol.main : pal.primary);
    bevelGrad.addColorStop(1, btn.isGK ? gkCol.dark : (pal.dark || "#0f172a"));
    ctx.fillStyle = bevelGrad;
    ctx.beginPath();
    ctx.arc(cx, cy + heightPx * 0.35, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(2, 6, 23, 0.55)";
    ctx.lineWidth = Math.max(1.0, 0.16 * s);
    ctx.beginPath();
    ctx.arc(cx, cy + heightPx * 0.35, r, 0, Math.PI * 2);
    ctx.stroke();

    // 3. Anillo de selección / hover / movible
    if (isSelected) {
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = Math.max(2.5, 0.52 * s);
      ctx.beginPath();
      ctx.arc(baseX, baseY, r + (btn.isGK ? 0.96 : 0.78) * s, 0, Math.PI * 2);
      ctx.stroke();
    } else if (isHovered || isMovableSetup) {
      ctx.strokeStyle = isHovered ? "rgba(255,255,255,0.88)" : "rgba(56, 189, 248, 0.52)";
      ctx.lineWidth = Math.max(1.5, 0.32 * s);
      ctx.beginPath();
      ctx.arc(baseX, baseY, r + (btn.isGK ? 0.82 : 0.62) * s, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 4. Tapa superior uniforme del equipo (o retrato si el usuario activa Vista: Retratos)
    const photoImg = btn.foto ? getCachedImage(btn.foto) : null;
    const badgeImg = team.badge ? getCachedImage(team.badge) : null;
    const isPortraitMode = st.buttonSkin === "portrait";

    if (isPortraitMode && photoImg) {
      const bodyGrad = ctx.createRadialGradient(cx - capR * 0.32, cy - capR * 0.32, capR * 0.1, cx, cy, capR);
      bodyGrad.addColorStop(0, btn.isGK ? gkCol.bright : pal.accent);
      bodyGrad.addColorStop(0.65, btn.isGK ? gkCol.main : pal.primary);
      bodyGrad.addColorStop(1, btn.isGK ? gkCol.dark : (pal.dark || "#0f172a"));
      ctx.fillStyle = bodyGrad;
      ctx.beginPath(); ctx.arc(cx, cy, capR, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = btn.isGK ? "#0f172a" : pal.secondary;
      ctx.lineWidth = Math.max(1.3, (btn.isGK ? 0.30 : 0.22) * s);
      ctx.stroke();

      const innerR = capR * (btn.isGK ? 0.76 : 0.82);
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, innerR, 0, Math.PI * 2); ctx.clip();
      ctx.drawImage(photoImg, cx - innerR, cy - innerR, innerR * 2, innerR * 2);
      ctx.restore();

      const numY = cy + capR * 0.62;
      const numFont = Math.max(8, Math.round(capR * 0.58));
      ctx.font = `800 ${numFont}px Outfit, Inter, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const pillW = Math.max(12, numFont * 1.45);
      const pillH = Math.max(10, numFont * 1.15);
      ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
      ctx.beginPath(); ctx.roundRect(cx - pillW / 2, numY - pillH / 2, pillW, pillH, 4); ctx.fill();
      ctx.fillStyle = btn.isGK ? gkCol.bright : "#f8fafc";
      ctx.fillText(btn.number || "?", cx, numY + 0.5);
    } else {
      // Tapa superior 100% UNIFORME para los 10 jugadores de campo del mismo equipo (y uniforme distintiva para el golero)
      const bodyGrad = ctx.createRadialGradient(cx - capR * 0.34, cy - capR * 0.34, capR * 0.08, cx, cy, capR);
      bodyGrad.addColorStop(0, btn.isGK ? gkCol.bright : pal.accent);
      bodyGrad.addColorStop(0.62, btn.isGK ? gkCol.main : pal.primary);
      bodyGrad.addColorStop(1, btn.isGK ? gkCol.dark : (pal.dark || "#0f172a"));
      ctx.fillStyle = bodyGrad;
      ctx.beginPath(); ctx.arc(cx, cy, capR, 0, Math.PI * 2); ctx.fill();

      // Arista luminosa del bisel donde termina la rampa inclinada y empieza la tapa plana
      ctx.strokeStyle = btn.isGK ? "#0f172a" : (pal.secondary || "rgba(255,255,255,0.85)");
      ctx.lineWidth = Math.max(1.4, (btn.isGK ? 0.34 : 0.24) * s);
      ctx.stroke();

      if (badgeImg) {
        const bR = capR * 0.44;
        const bY = cy - capR * 0.20;
        ctx.save();
        ctx.beginPath(); ctx.arc(cx, bY, bR, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,255,255,0.92)"; ctx.fill(); ctx.clip();
        const pad = bR * 0.14;
        ctx.drawImage(badgeImg, cx - bR + pad, bY - bR + pad, (bR - pad) * 2, (bR - pad) * 2);
        ctx.restore();
      }

      const numFont = Math.max(8, Math.round(capR * 0.64));
      ctx.font = `900 ${numFont}px Outfit, Inter, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const pillW = Math.max(13, numFont * 1.5);
      const pillH = Math.max(10, numFont * 1.15);
      const pillY = cy + capR * 0.44;
      ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
      ctx.beginPath(); ctx.roundRect(cx - pillW / 2, pillY - pillH / 2, pillW, pillH, 4); ctx.fill();
      ctx.fillStyle = btn.isGK ? gkCol.bright : "#f8fafc";
      ctx.fillText(btn.number || "?", cx, pillY + 0.5);
    }

    // Distintivo inequívoco de GOLERO (borde segmentado de alto contraste + pastilla "GK" siempre legible en pantalla chica)
    if (btn.isGK) {
      ctx.save();
      ctx.strokeStyle = gkCol.bright;
      ctx.lineWidth = Math.max(1.8, 0.34 * s);
      ctx.beginPath();
      ctx.arc(cx, cy, capR * 0.96, 0, Math.PI * 2);
      ctx.stroke();

      ctx.setLineDash([Math.max(3, capR * 0.34), Math.max(2.5, capR * 0.26)]);
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = Math.max(1.5, 0.26 * s);
      ctx.beginPath();
      ctx.arc(cx, cy, capR * 0.96, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Pastilla "GK" en el borde superior del botón
      const gkFont = Math.max(7, Math.round(capR * 0.50));
      ctx.font = `900 ${gkFont}px Outfit, Inter, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const gkW = Math.max(16, gkFont * 2.15);
      const gkH = Math.max(9.5, gkFont * 1.18);
      const gkY = cy - capR * 0.74;
      ctx.fillStyle = "#0f172a";
      ctx.strokeStyle = gkCol.bright;
      ctx.lineWidth = Math.max(1.2, 0.18 * s);
      ctx.beginPath();
      ctx.roundRect(cx - gkW / 2, gkY - gkH / 2, gkW, gkH, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = gkCol.bright;
      ctx.fillText("GK", cx, gkY + 0.5);
      ctx.restore();
    }

    // Reflejo de resina sobre la tapa plana
    const gloss = ctx.createLinearGradient(cx, cy - capR, cx, cy + capR * 0.35);
    gloss.addColorStop(0, "rgba(255,255,255,0.28)");
    gloss.addColorStop(0.55, "rgba(255,255,255,0.0)");
    ctx.fillStyle = gloss;
    ctx.beginPath(); ctx.arc(cx, cy, capR * 0.96, 0, Math.PI * 2); ctx.fill();

    // Tarjeta amarilla
    if (btn.yellowCards > 0) {
      ctx.fillStyle = "#facc15";
      ctx.strokeStyle = "#713f12";
      ctx.lineWidth = 1;
      ctx.fillRect(cx + r * 0.55, cy - r * 0.92, r * 0.42, r * 0.56);
      ctx.strokeRect(cx + r * 0.55, cy - r * 0.92, r * 0.42, r * 0.56);
    }

    // Bloqueo por saque de banda
    if (isLocked) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.55)";
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.5, cy - r * 0.5);
      ctx.lineTo(cx + r * 0.5, cy + r * 0.5);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawBall(ctx, vp, ball, st) {
    const s = vp.scale;
    const cx = vp.toScreenX(ball.x);
    const cy = vp.toScreenY(ball.y);
    const zLiftPx = ball.z * s * 1.15;
    const scaleZ = 1 + ball.z * 0.08;
    const r = ball.r * s * scaleZ;
    const bSkin = (BG.TableThemes && typeof BG.TableThemes.getActiveBallSkin === "function")
      ? BG.TableThemes.getActiveBallSkin(st)
      : { id: "ball_classic", c2dLight: "#ffffff", c2dMid: "#e2e8f0", c2dEdge: "#475569", c2dRim: "#0f172a", c2dCore: "#1e293b", auraOpacity: 0 };

    ctx.save();

    // Estela luminosa 2.5D para tiros en movimiento
    if (st) {
      const shotNum = st.shotCount || 0;
      const spd = Math.hypot(ball.vx || 0, ball.vy || 0);
      if (shotNum !== lastTrail2DShot || (st.phase !== "RESOLVING" && spd < 2 && ball.z < 0.1)) {
        lastTrail2DShot = shotNum;
        trail2D.length = 0;
      }
      if (st.phase === "RESOLVING" && (spd > 4 || ball.z > 0.25)) {
        const lastP = trail2D[trail2D.length - 1];
        if (!lastP || Math.hypot(ball.x - lastP.x, ball.y - lastP.y) > 0.9) {
          trail2D.push({ x: ball.x, y: ball.y, z: ball.z });
          if (trail2D.length > 18) trail2D.shift();
        }
      }
      if (trail2D.length >= 2) {
        const tSkin = (BG.TableThemes && typeof BG.TableThemes.getActiveTrailSkin === "function")
          ? BG.TableThemes.getActiveTrailSkin(st)
          : { c2dColor: "rgba(224,242,254,0.68)", width: 0.85 };
        const baseW = Math.max(2, (tSkin.width || 0.6) * 1.25 * s);
        for (let i = 1; i < trail2D.length; i++) {
          const p0 = trail2D[i - 1];
          const p1 = trail2D[i];
          const frac = i / (trail2D.length - 1);
          ctx.strokeStyle = tSkin.rainbow
            ? `hsla(${Math.round((frac * 290 + Date.now() * 0.09) % 360)}, 92%, 56%, ${(frac * 0.58).toFixed(2)})`
            : (tSkin.c2dColor || "rgba(224,242,254,0.52)");
          ctx.globalAlpha = tSkin.rainbow ? 1 : frac * 0.58;
          ctx.lineWidth = Math.max(1, baseW * frac);
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(vp.toScreenX(p0.x), vp.toScreenY(p0.y) - p0.z * s * 0.86);
          ctx.lineTo(vp.toScreenX(p1.x), vp.toScreenY(p1.y) - p1.z * s * 0.86);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
    }

    const shadowAlpha = Math.max(0.14, 0.44 - ball.z * 0.04);
    const shadowR = ball.r * s * Math.max(0.65, 1.02 - ball.z * 0.025);
    ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha})`;
    ctx.beginPath();
    ctx.ellipse(cx + zLiftPx * 0.45, cy + zLiftPx * 0.72 + 1.5, shadowR, shadowR * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();

    const drawY = cy - zLiftPx * 0.75;
    ctx.translate(cx, drawY);

    if ((bSkin.auraOpacity || 0) > 0.15) {
      const aHex = "#" + ((bSkin.auraHex || 0xfacc15).toString(16).padStart(6, "0"));
      ctx.save();
      ctx.globalAlpha = Math.min(0.25, bSkin.auraOpacity * 0.85);
      ctx.fillStyle = aHex;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (ball.edgeRollTimer > 0) {
      ctx.rotate(ball.edgeRollAngle || 0);
      const wobble = 0.34 + 0.14 * Math.abs(Math.sin(ball.spinPhase * 3));
      ctx.fillStyle = bSkin.c2dMid;
      ctx.strokeStyle = bSkin.c2dRim;
      ctx.lineWidth = Math.max(1.2, 0.22 * s);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.05, r * wobble, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      const grad = ctx.createRadialGradient(-r * 0.25, -r * 0.25, r * 0.1, 0, 0, r);
      grad.addColorStop(0, bSkin.c2dLight);
      grad.addColorStop(0.62, bSkin.c2dMid);
      grad.addColorStop(1, bSkin.c2dEdge);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = bSkin.c2dRim;
      ctx.lineWidth = Math.max(1, 0.18 * s);
      ctx.stroke();
      ctx.fillStyle = bSkin.c2dCore;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }

    if (ball.z > 1.2) {
      ctx.fillStyle = "rgba(250, 204, 21, 0.92)";
      ctx.font = `700 ${Math.max(8, Math.round(1.9 * s))}px Inter, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(`↑ ${ball.z.toFixed(1)}cm`, 0, -r - 4);
    }

    ctx.restore();
  }

  function drawAimOverlay(ctx, vp, st, interaction) {
    if (!interaction || !interaction.aiming || st.phase !== "PLAYING") return;
    const btn = st.buttons.find((b) => b.id === interaction.aimButtonId);
    if (!btn) return;

    const s = vp.scale;
    const bx = vp.toScreenX(btn.x);
    const by = vp.toScreenY(btn.y);
    const dx = interaction.aimDirX;
    const dy = interaction.aimDirY;
    const power = interaction.aimPower01;
    if (power < 0.04) return;

    const hue = Math.round((1 - power) * 120);
    const color = `hsl(${hue}, 90%, 55%)`;

    ctx.save();
    if (st.showAimArrow) {
      // Modo CON flecha de dirección
      const ang = Math.atan2(dy, dx);
      const maxLen = (14 + power * 36) * s;
      const tx = bx + Math.cos(ang) * maxLen;
      const ty = by + Math.sin(ang) * maxLen;

      ctx.setLineDash([7, 5]);
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2.5, 0.45 * s);
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.setLineDash([]);

      const headLen = Math.max(8, 2.2 * s);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx - headLen * Math.cos(ang - 0.45), ty - headLen * Math.sin(ang - 0.45));
      ctx.lineTo(tx - headLen * Math.cos(ang + 0.45), ty - headLen * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fill();
    } else {
      // Modo SIN flecha: solo anillo concéntrico de potencia (sin revelar línea de dirección)
      const ringR = btn.r * s + (1.2 + power * 4.5) * s;
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2.2, 0.42 * s);
      ctx.beginPath();
      ctx.arc(bx, by, ringR, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Etiqueta de potencia y elevación automática (según ángulo del borde del botón + potencia)
    const pctPow = Math.round(power * 100);
    const autoElevPct = Math.round(BG.Physics.computeAutoElevation(btn.attrs.angulo_borde, power) * 100);
    const label = autoElevPct <= 0 ? `${pctPow}% • Raso (0%)` : `${pctPow}% • Elev. ${autoElevPct}%`;
    ctx.font = `700 ${Math.max(10, Math.round(2.4 * s))}px Inter, sans-serif`;
    const tw = ctx.measureText(label).width + 12;
    const ly = by - btn.r * s - 20;
    ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
    ctx.beginPath();
    ctx.roundRect(bx - tw / 2, ly - 10, tw, 20, 6);
    ctx.fill();
    ctx.fillStyle = "#f8fafc";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, bx, ly);
    ctx.restore();
  }

  function drawGoalOrEventBanner(ctx, vp, st) {
    if (!st || !st.goalBanner) return;
    const fullW = (C.PITCH_W + C.MARGIN_X * 2) * vp.scale;
    const fullH = (C.PITCH_H + C.MARGIN_Y * 2) * vp.scale;
    const alpha = Math.min(1, st.goalBanner.timer * 1.5);

    ctx.save();
    ctx.globalAlpha = alpha;
    const boxW = Math.min(fullW * 0.72, 520 * vp.dpr);
    const boxH = 86 * vp.dpr;
    const bx = (fullW - boxW) / 2;
    const by = (fullH - boxH) / 2;

    ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2 * vp.dpr;
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 14 * vp.dpr);
    ctx.fill();
    ctx.stroke();

    const trCanvas = (s) => (window.BotonI18n ? window.BotonI18n.tr(s) : s);
    ctx.fillStyle = "#f8fafc";
    ctx.font = `800 ${Math.round(20 * vp.dpr)}px Outfit, Inter, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(trCanvas(st.goalBanner.title || ""), fullW / 2, by + boxH * 0.30);

    ctx.fillStyle = "#cbd5e1";
    ctx.font = `500 ${Math.round(12.5 * vp.dpr)}px Inter, sans-serif`;
    ctx.fillText(trCanvas(st.goalBanner.sub || ""), fullW / 2, by + boxH * 0.62);

    ctx.fillStyle = "#94a3b8";
    ctx.font = `600 ${Math.round(10 * vp.dpr)}px Inter, sans-serif`;
    ctx.fillText(trCanvas("Tocá para cerrar"), fullW / 2, by + boxH * 0.86);
    ctx.restore();
  }

  function canDragInCurrentPhase(st, btn) {
    if (!st || !btn || btn.expelled) return false;
    if (st.training && st.training.arrangeMode) return true;
    if (st.phase === "KICKOFF_SETUP_0" || st.phase === "KICKOFF_SETUP_1") return btn.team === st.phaseTeam;
    const ctx = st.setupContext;
    if (!ctx) return false;
    if (st.phase === "KICKOFF_PICK_TAKER") return btn.team === ctx.kickoffTeam;
    if (st.phase === "PENALTY_SHOOTER_PLACE") return btn.team === ctx.attTeam;
    if (st.phase === "PENALTY_GK_PLACE") return btn.team === ctx.defTeam;
    if (st.phase === "PENALTY_ATT_PLACE") return btn.team === ctx.attTeam && btn.id !== ctx.shooterId;
    if (st.phase === "SHOOTOUT_SHOOTER_PLACE") return BG.Rules.canBeShootoutShooter ? BG.Rules.canBeShootoutShooter(st, btn) : btn.team === ctx.attTeam;
    if (st.phase === "SHOOTOUT_GK_PLACE") return btn.id === ctx.gkId;
    if (st.phase === "FK_RIVAL_SHOOTER" || st.phase === "FK_OWN_SELECT") return btn.team === ctx.attTeam;
    if (st.phase === "FK_RIVAL_DEF_PLACE" || st.phase === "CORNER_DEF_PLACE") return btn.team === ctx.defTeam;
    if (st.phase === "FK_RIVAL_ATT_PLACE") return btn.team === ctx.attTeam && btn.id !== ctx.shooterId;
    if (st.phase === "FK_OWN_DEF_ONE") return btn.team === ctx.defTeam && (!ctx.defenderMovedBtnId || ctx.defenderMovedBtnId === btn.id);
    if (st.phase === "CORNER_ATT_PLACE" || st.phase === "CORNER_PICK_TAKER") return btn.team === ctx.attTeam;
    if (st.phase === "THROW_IN_PICK") return btn.team === ctx.team;
    if (st.phase === "GOAL_KICK_DEF_PLACE") return btn.team === ctx.defTeam;
    if (st.phase === "GOAL_KICK_OPP_PLACE") return btn.team === ctx.attTeam;
    return false;
  }

  function renderFrame(canvas, st, interaction) {
    if (!canvas || !st) return null;
    const vp = createViewport(canvas);
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    drawTableAndPitch(ctx, vp, st);

    // Ordenar botones de arriba hacia abajo (eje Y) para profundidad 2.5D natural
    const sorted = st.buttons.slice().sort((a, b) => a.y - b.y);
    for (const b of sorted) {
      drawButton(ctx, vp, st, b, interaction);
    }

    drawBall(ctx, vp, st.ball, st);
    drawAimOverlay(ctx, vp, st, interaction);
    drawGoalCelebration2D(ctx, vp, st);
    drawGoalOrEventBanner(ctx, vp, st);

    return vp;
  }

  function drawGoalCelebration2D(ctx, vp, st) {
    if (!st || !st.goalFxEvent || !BG.TableThemes || typeof BG.TableThemes.getActiveGoalFx !== "function") return;
    const fx = BG.TableThemes.getActiveGoalFx(st);
    if (!fx || fx.id === "goal_classic") return;
    const elapsedSec = (Date.now() - st.goalFxEvent.startedAt) / 1000;
    if (elapsedSec < 0 || elapsedSec > 2.3) return;

    const s = vp.scale;
    const gx = vp.toScreenX(st.goalFxEvent.side === -1 ? 0 : C.PITCH_W);
    const gy = vp.toScreenY(C.CENTER_Y);
    const team = st.teams && st.teams[st.goalFxEvent.teamIdx] ? st.teams[st.goalFxEvent.teamIdx] : null;
    const pal = team && team.palette ? team.palette : {};

    ctx.save();
    const alpha = Math.max(0, 1 - elapsedSec / 2.3);
    ctx.globalAlpha = alpha;
    // Flash suave frente al arco en cualquier celebración especial
    const flashCol = fx.id === "goal_flames" ? "rgba(249,115,22,0.34)"
      : fx.id === "goal_shockwave" ? "rgba(34,211,238,0.34)"
        : fx.id === "goal_aurora" ? "rgba(52,211,153,0.32)"
          : "rgba(250,204,21,0.32)";
    ctx.fillStyle = flashCol;
    ctx.beginPath();
    ctx.arc(gx, gy, (14 + elapsedSec * 16) * s, 0, Math.PI * 2);
    ctx.fill();

    if (fx.id === "goal_shockwave") {
      for (let r = 0; r < 4; r++) {
        const lt = elapsedSec - r * 0.14;
        if (lt <= 0) continue;
        ctx.strokeStyle = r % 2 === 1 ? "#a3e635" : "#38bdf8";
        ctx.lineWidth = Math.max(2.5, 0.65 * s);
        ctx.beginPath();
        ctx.arc(gx, gy, (4 + lt * 32) * s, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      const cols = fx.id === "goal_flames"
        ? ["#fef08a", "#fb923c", "#ef4444", "#f97316"]
        : fx.id === "goal_fireworks"
          ? ["#facc15", "#38bdf8", "#ffffff", "#34d399", "#e879f9"]
          : fx.id === "goal_aurora"
            ? ["#34d399", "#22d3ee", "#818cf8", "#e879f9"]
            : [pal.primary || "#38bdf8", pal.secondary || "#ffffff", pal.accent || "#facc15", "#34d399"];
      for (let i = 0; i < 45; i++) {
        const ang = (i / 45) * Math.PI * 2 + i * 0.43;
        const dist = (3 + elapsedSec * (14 + (i % 6) * 4.5)) * s;
        const px = gx + Math.cos(ang) * dist;
        const py = gy + Math.sin(ang) * dist;
        ctx.fillStyle = cols[i % cols.length];
        ctx.beginPath();
        ctx.arc(px, py, Math.max(2.4, 0.68 * s * (1 - elapsedSec / 2.6)), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function getTexRevision() {
    return imgRevision2D;
  }

  function invalidateThemeCache() {
    pitchCacheKey = "";
  }

  BG.Renderer = {
    renderFrame,
    createViewport,
    canDragInCurrentPhase,
    getTexRevision,
    invalidateThemeCache,
  };
})(window.BotonGame);
