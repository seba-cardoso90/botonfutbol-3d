/**
 * BotonGame - Pizarra Táctica 1:1 Interactiva en Canvas (compartida por Editor de Club y Modal de 11 Inicial)
 * Dibuja la cancha, arcos, áreas y botones a escala real exacta en cm (165 x 100 cm),
 * usando la misma física de colisión con postes, línea de gol, zona de saque inicial
 * y separación anti-solapamiento que la mesa 3D real.
 */
window.BotonGame = window.BotonGame || {};

(function (BG) {
  "use strict";

  function getConst() {
    const c = (BG.Physics && BG.Physics.CONST) || {};
    return {
      PITCH_W: Number(c.PITCH_W) || 165,
      PITCH_H: Number(c.PITCH_H) || 100,
      CENTER_X: Number(c.CENTER_X) || 82.5,
      CENTER_Y: Number(c.CENTER_Y) || 50,
      CENTER_R: Number(c.CENTER_R) || 13,
      PEN_W: Number(c.PEN_W) || 28,
      PEN_Y1: Number(c.PEN_Y1) || 24,
      PEN_Y2: Number(c.PEN_Y2) || 76,
      GOAL_AREA_W: Number(c.GOAL_AREA_W) || 10,
      GOAL_AREA_Y1: Number(c.GOAL_AREA_Y1) || 37,
      GOAL_AREA_Y2: Number(c.GOAL_AREA_Y2) || 63,
      GOAL_Y1: Number(c.GOAL_Y1) || 40,
      GOAL_Y2: Number(c.GOAL_Y2) || 60,
      GOAL_DEPTH: Number(c.GOAL_DEPTH) || 8.2,
      POST_R: Number(c.POST_R) || 0.55,
    };
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function tr(s) {
    return window.BotonI18n && typeof window.BotonI18n.tr === "function"
      ? window.BotonI18n.tr(s)
      : s;
  }

  function diametroToRadiusCm(diam) {
    const d = clamp(Number(diam) || 13, 1, 20);
    return 1.70 + ((d - 1) / 19) * 1.10;
  }

  function pushClearOfPost(x, y, r, px, py, postR) {
    const dx = x - px;
    const dy = y - py;
    const dist = Math.hypot(dx, dy);
    const minD = r + postR;
    if (dist < minD) {
      if (dist > 1e-4) {
        const s = minD / dist;
        return { x: px + dx * s, y: py + dy * s };
      }
      return { x: px + minD, y: py };
    }
    return { x, y };
  }

  /**
   * Restringe la posición (x, y) en cm exactamente igual que game/physics.js y game/rules.js.
   * Permite que el golero (slotIdx === 0) se meta hasta la mitad dentro del arco propio.
   */
  function clampSlotCm(slotIdx, x, y, r, enforceKickoff) {
    const C = getConst();
    let nx = Number(x);
    let ny = Number(y);
    const rad = Math.max(1.2, Number(r) || 2.1);
    if (!Number.isFinite(nx)) nx = 0;
    if (!Number.isFinite(ny)) ny = C.CENTER_Y;

    ny = clamp(ny, rad, C.PITCH_H - rad);
    const postClearY = rad + C.POST_R;
    const inMouth = ny >= C.GOAL_Y1 + postClearY && ny <= C.GOAL_Y2 - postClearY;
    const minX = slotIdx === 0 && inMouth ? 0 : rad;
    const maxX = C.PITCH_W - rad;
    nx = clamp(nx, minX, maxX);

    // Separación física de ambos postes del arco izquierdo (y derecho por simetría)
    const p1 = pushClearOfPost(nx, ny, rad, 0, C.GOAL_Y1, C.POST_R);
    nx = p1.x; ny = p1.y;
    const p2 = pushClearOfPost(nx, ny, rad, 0, C.GOAL_Y2, C.POST_R);
    nx = p2.x; ny = p2.y;
    const p3 = pushClearOfPost(nx, ny, rad, C.PITCH_W, C.GOAL_Y1, C.POST_R);
    nx = p3.x; ny = p3.y;
    const p4 = pushClearOfPost(nx, ny, rad, C.PITCH_W, C.GOAL_Y2, C.POST_R);
    nx = p4.x; ny = p4.y;

    // Re-clamping vertical y horizontal después de separar de los postes
    ny = clamp(ny, rad, C.PITCH_H - rad);
    const inMouthAfter = ny >= C.GOAL_Y1 + postClearY && ny <= C.GOAL_Y2 - postClearY;
    nx = clamp(nx, slotIdx === 0 && inMouthAfter ? 0 : rad, maxX);

    if (enforceKickoff && slotIdx > 0) {
      const limitX = C.CENTER_X - rad - 0.4;
      nx = Math.min(nx, limitX);
      const dx = nx - C.CENTER_X;
      const dy = ny - C.CENTER_Y;
      const minD = C.CENTER_R + rad + 0.4;
      const d = Math.hypot(dx, dy);
      if (d < minD) {
        const ang = d > 1e-4 ? Math.atan2(dy, dx) : Math.PI;
        nx = C.CENTER_X + Math.cos(ang) * minD;
        ny = C.CENTER_Y + Math.sin(ang) * minD;
        if (nx > limitX) nx = limitX;
        ny = clamp(ny, rad, C.PITCH_H - rad);
        // Si al re-clampear volvió a caer dentro del círculo central, empujar en Y fuera del círculo
        const d2 = Math.hypot(nx - C.CENTER_X, ny - C.CENTER_Y);
        if (d2 < minD) {
          const dx2 = Math.min(0, nx - C.CENTER_X);
          const needY = Math.sqrt(Math.max(0, minD * minD - dx2 * dx2));
          ny = ny <= C.CENTER_Y
            ? clamp(C.CENTER_Y - needY, rad, C.PITCH_H - rad)
            : clamp(C.CENTER_Y + needY, rad, C.PITCH_H - rad);
        }
      }
    }

    return { x: nx, y: ny };
  }

  function resolveDragOverlap(dragIdx, x, y, slotsCm, enforceKickoff) {
    const me = slotsCm[dragIdx];
    const rMe = (me && me.r) || 2.1;
    let nx = x;
    let ny = y;
    for (let pass = 0; pass < 4; pass++) {
      for (let j = 0; j < slotsCm.length; j++) {
        if (j === dragIdx) continue;
        const other = slotsCm[j];
        if (!other) continue;
        const minD = rMe + (other.r || 2.1) + 0.12;
        const dx = nx - other.x;
        const dy = ny - other.y;
        const d = Math.hypot(dx, dy);
        if (d < minD) {
          if (d > 1e-4) {
            const push = minD - d;
            nx += (dx / d) * push;
            ny += (dy / d) * push;
          } else {
            nx += minD;
          }
        }
      }
      const c = clampSlotCm(dragIdx, nx, ny, rMe, enforceKickoff);
      nx = c.x;
      ny = c.y;
    }
    return { x: nx, y: ny };
  }

  function getViewport(zoom) {
    // Relación de aspecto cuadrada fija 187 / 114 ≈ 1.64035 (sin deformación en ningún modo)
    if (zoom === "box") {
      return { vx0: -10.0, vy0: 19.21, vw: 101.0, vh: 61.57 };
    }
    return { vx0: -11.0, vy0: -7.0, vw: 187.0, vh: 114.0 };
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function mount(hostEl, initialOpts) {
    if (!hostEl) return null;

    // Reutilizar instancia existente si está montada en el mismo host
    if (hostEl._tbInstance && !hostEl._tbInstance.destroyed && hostEl.contains(hostEl._tbInstance.canvas)) {
      hostEl._tbInstance.update(initialOpts);
      return hostEl._tbInstance;
    }

    hostEl.innerHTML = "";
    const canvas = document.createElement("canvas");
    canvas.className = "tactics-board-canvas";
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "application");
    canvas.setAttribute("aria-label", tr("Pizarra táctica 1:1"));
    hostEl.appendChild(canvas);

    const ctx = canvas.getContext("2d");
    const C = getConst();

    let opts = Object.assign({
      slots: [],
      teamColor: "#0284c7",
      borderColor: "#f8fafc",
      editMode: false,
      selectedSlot: -1,
      hoveredSlot: -1,
      hasBenchSelection: false,
      zoom: "full",
      showLabels: true,
      enforceKickoff: false,
      onCoordChange: null,
      onCoordCommit: null,
      onClickSlot: null,
      onSwapSlots: null,
      onDropExternal: null,
      onInspect: null,
      onHoverChange: null,
    }, initialOpts || {});

    let destroyed = false;
    let cssW = 640;
    let cssH = 390;
    let dpr = Math.min(2, window.devicePixelRatio || 1);

    let dragState = null; // { mode: 'edit'|'swap', slotIdx, pointerId, grabDx, grabDy, startClientX, startClientY, moved, targetIdx }
    let hoverIdx = -1;
    let extDropHoverIdx = -1;
    let snapGuides = []; // [{ axis: 'x'|'y', val }]
    let lastSlotsCm = [];

    function vp() {
      return getViewport(opts.zoom);
    }

    function cmToPx(x, y) {
      const v = vp();
      return {
        x: ((x - v.vx0) / v.vw) * cssW,
        y: ((y - v.vy0) / v.vh) * cssH,
      };
    }

    function pxPerCm() {
      return cssW / vp().vw;
    }

    function clientToCm(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const v = vp();
      const rx = (clientX - rect.left) / Math.max(1, rect.width);
      const ry = (clientY - rect.top) / Math.max(1, rect.height);
      return {
        x: v.vx0 + rx * v.vw,
        y: v.vy0 + ry * v.vh,
      };
    }

    function buildSlotsCm() {
      const arr = Array.isArray(opts.slots) ? opts.slots : [];
      return arr.slice(0, 11).map((s, idx) => {
        const r = Number.isFinite(Number(s && s.radiusCm))
          ? clamp(Number(s.radiusCm), 1.4, 3.0)
          : diametroToRadiusCm(s && s.diametro);
        const fx = clamp(Number(s && s.fx) || 0, 0, 1);
        const fy = clamp(Number(s && s.fy) || 0.5, 0, 1);
        return Object.assign({}, s, {
          idx,
          r,
          x: fx * C.PITCH_W,
          y: fy * C.PITCH_H,
        });
      });
    }

    function hitTestSlot(cmX, cmY, generousExtra) {
      const slots = lastSlotsCm;
      const basePad = opts.zoom === "box" ? 1.55 : 2.35;
      const minRad = opts.zoom === "box" ? 3.2 : 4.8;
      let best = -1;
      let bestDist = Infinity;
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        const d = Math.hypot(cmX - s.x, cmY - s.y);
        const hitR = Math.max(minRad, s.r + basePad + (generousExtra || 0));
        if (d <= hitR && d < bestDist) {
          bestDist = d;
          best = i;
        }
      }
      return best;
    }

    function computeSnap(slotIdx, x, y, slots, disableSnap) {
      snapGuides = [];
      if (disableSnap) return { x, y };
      const thr = opts.zoom === "box" ? 0.55 : 0.85;
      let bestDx = thr + 1;
      let bestDy = thr + 1;
      let snapX = x;
      let snapY = y;
      let guideX = null;
      let guideY = null;

      // Eje central horizontal (y = 50)
      if (Math.abs(y - C.CENTER_Y) < bestDy) {
        bestDy = Math.abs(y - C.CENTER_Y);
        snapY = C.CENTER_Y;
        guideY = C.CENTER_Y;
      }

      for (let j = 0; j < slots.length; j++) {
        if (j === slotIdx) continue;
        const o = slots[j];
        if (!o) continue;
        const dx = Math.abs(x - o.x);
        if (dx < bestDx) {
          bestDx = dx;
          snapX = o.x;
          guideX = o.x;
        }
        const dy = Math.abs(y - o.y);
        if (dy < bestDy) {
          bestDy = dy;
          snapY = o.y;
          guideY = o.y;
        }
        // Simetría especular en Y (ej: lateral izquierdo vs lateral derecho)
        const mirrorY = C.PITCH_H - o.y;
        const dmy = Math.abs(y - mirrorY);
        if (dmy < bestDy) {
          bestDy = dmy;
          snapY = mirrorY;
          guideY = mirrorY;
        }
      }

      if (guideX !== null) snapGuides.push({ axis: "x", val: guideX });
      if (guideY !== null) snapGuides.push({ axis: "y", val: guideY });
      return { x: snapX, y: snapY };
    }

    function drawGoalCage(isLeft) {
      const s = pxPerCm();
      const x0 = isLeft ? -C.GOAL_DEPTH : C.PITCH_W;
      const pTop = cmToPx(x0, C.GOAL_Y1);
      const gw = C.GOAL_DEPTH * s;
      const gh = (C.GOAL_Y2 - C.GOAL_Y1) * s;

      // Fondo interior oscuro
      ctx.fillStyle = "rgba(8, 15, 29, 0.62)";
      ctx.fillRect(pTop.x, pTop.y, gw, gh);

      // Malla sutil
      ctx.save();
      ctx.beginPath();
      ctx.rect(pTop.x, pTop.y, gw, gh);
      ctx.clip();
      ctx.strokeStyle = "rgba(226, 232, 240, 0.18)";
      ctx.lineWidth = Math.max(0.75, s * 0.12);
      const step = 2.0 * s;
      for (let gx = pTop.x; gx <= pTop.x + gw + step; gx += step) {
        ctx.beginPath();
        ctx.moveTo(gx, pTop.y);
        ctx.lineTo(gx, pTop.y + gh);
        ctx.stroke();
      }
      for (let gy = pTop.y; gy <= pTop.y + gh + step; gy += step) {
        ctx.beginPath();
        ctx.moveTo(pTop.x, gy);
        ctx.lineTo(pTop.x + gw, gy);
        ctx.stroke();
      }
      ctx.restore();

      // Marco de red (sin cerrar la línea de gol)
      ctx.strokeStyle = "rgba(248, 250, 252, 0.92)";
      ctx.lineWidth = Math.max(1.8, s * 0.34);
      ctx.beginPath();
      if (isLeft) {
        ctx.moveTo(pTop.x + gw, pTop.y);
        ctx.lineTo(pTop.x, pTop.y);
        ctx.lineTo(pTop.x, pTop.y + gh);
        ctx.lineTo(pTop.x + gw, pTop.y + gh);
      } else {
        ctx.moveTo(pTop.x, pTop.y);
        ctx.lineTo(pTop.x + gw, pTop.y);
        ctx.lineTo(pTop.x + gw, pTop.y + gh);
        ctx.lineTo(pTop.x, pTop.y + gh);
      }
      ctx.stroke();

      // Postes circulares exactos (POST_R = 0.55 cm)
      const postX = isLeft ? 0 : C.PITCH_W;
      [C.GOAL_Y1, C.GOAL_Y2].forEach((py) => {
        const pp = cmToPx(postX, py);
        ctx.beginPath();
        ctx.arc(pp.x, pp.y, Math.max(2.2, C.POST_R * s), 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.strokeStyle = "rgba(15, 23, 42, 0.55)";
        ctx.lineWidth = 1;
        ctx.stroke();
      });
    }

    function draw() {
      if (destroyed || !ctx) return;
      lastSlotsCm = buildSlotsCm();
      const s = pxPerCm();
      const v = vp();

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Fondo de madera / borde de mesa
      const bgGrad = ctx.createLinearGradient(0, 0, cssW, cssH);
      bgGrad.addColorStop(0, "#1c120b");
      bgGrad.addColorStop(0.5, "#2b1b10");
      bgGrad.addColorStop(1, "#180f08");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, cssW, cssH);

      // Zona exterior (alfombra/marco verde oscuro)
      const outerPad = cmToPx(-9.2, -5.2);
      const outerEnd = cmToPx(C.PITCH_W + 9.2, C.PITCH_H + 5.2);
      drawRoundedRect(ctx, outerPad.x, outerPad.y, outerEnd.x - outerPad.x, outerEnd.y - outerPad.y, 8);
      ctx.fillStyle = "#0e3b20";
      ctx.fill();
      ctx.strokeStyle = opts.editMode ? "rgba(250, 204, 21, 0.72)" : "rgba(248, 250, 252, 0.22)";
      ctx.lineWidth = opts.editMode ? 2 : 1.5;
      ctx.stroke();

      // Campo de juego exacto 165 x 100 cm con franjas
      const p0 = cmToPx(0, 0);
      const pw = C.PITCH_W * s;
      const ph = C.PITCH_H * s;
      const stripes = 10;
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? "#186b36" : "#1d7a3f";
        ctx.fillRect(p0.x + (i * pw) / stripes, p0.y, pw / stripes + 0.5, ph);
      }

      // Viñeta ambiental sutil tipo estadio
      const vig = ctx.createRadialGradient(
        p0.x + pw * 0.5, p0.y + ph * 0.5, pw * 0.15,
        p0.x + pw * 0.5, p0.y + ph * 0.5, pw * 0.72
      );
      vig.addColorStop(0, "rgba(255,255,255,0.03)");
      vig.addColorStop(1, "rgba(0,0,0,0.22)");
      ctx.fillStyle = vig;
      ctx.fillRect(p0.x, p0.y, pw, ph);

      // Sombra de zona restringida en modo Límite de Saque Inicial
      if (opts.editMode && opts.enforceKickoff) {
        const halfPx = cmToPx(C.CENTER_X, 0);
        ctx.save();
        ctx.beginPath();
        ctx.rect(p0.x, p0.y, pw, ph);
        ctx.clip();
        ctx.fillStyle = "rgba(2, 6, 23, 0.34)";
        ctx.fillRect(halfPx.x, p0.y, (C.PITCH_W - C.CENTER_X) * s, ph);

        const cp = cmToPx(C.CENTER_X, C.CENTER_Y);
        ctx.beginPath();
        ctx.arc(cp.x, cp.y, C.CENTER_R * s, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(239, 68, 68, 0.16)";
        ctx.fill();

        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.75)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(halfPx.x, p0.y);
        ctx.lineTo(halfPx.x, p0.y + ph);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cp.x, cp.y, (C.CENTER_R + 0.4) * s, Math.PI * 0.5, Math.PI * 1.5);
        ctx.stroke();
        ctx.restore();
      }

      // Líneas reglamentarias exactas (en cm)
      ctx.strokeStyle = "rgba(248, 250, 252, 0.78)";
      ctx.lineWidth = Math.max(1.2, s * 0.28);

      // Perímetro cancha
      ctx.strokeRect(p0.x, p0.y, pw, ph);

      // Línea de mitad
      const midTop = cmToPx(C.CENTER_X, 0);
      ctx.beginPath();
      ctx.moveTo(midTop.x, p0.y);
      ctx.lineTo(midTop.x, p0.y + ph);
      ctx.stroke();

      // Círculo central exacto (R = 13 cm)
      const cen = cmToPx(C.CENTER_X, C.CENTER_Y);
      ctx.beginPath();
      ctx.arc(cen.x, cen.y, C.CENTER_R * s, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cen.x, cen.y, Math.max(2, s * 0.55), 0, Math.PI * 2);
      ctx.fillStyle = "rgba(248, 250, 252, 0.9)";
      ctx.fill();

      // Áreas grandes (28 x 52 cm)
      const lp = cmToPx(0, C.PEN_Y1);
      ctx.strokeRect(lp.x, lp.y, C.PEN_W * s, (C.PEN_Y2 - C.PEN_Y1) * s);
      const rp = cmToPx(C.PITCH_W - C.PEN_W, C.PEN_Y1);
      ctx.strokeRect(rp.x, rp.y, C.PEN_W * s, (C.PEN_Y2 - C.PEN_Y1) * s);

      // Áreas chicas / de gol (10 x 26 cm)
      const lg = cmToPx(0, C.GOAL_AREA_Y1);
      ctx.strokeRect(lg.x, lg.y, C.GOAL_AREA_W * s, (C.GOAL_AREA_Y2 - C.GOAL_AREA_Y1) * s);
      const rg = cmToPx(C.PITCH_W - C.GOAL_AREA_W, C.GOAL_AREA_Y1);
      ctx.strokeRect(rg.x, rg.y, C.GOAL_AREA_W * s, (C.GOAL_AREA_Y2 - C.GOAL_AREA_Y1) * s);

      // Puntos penales (19 cm y 146 cm)
      [19, C.PITCH_W - 19].forEach((px) => {
        const pt = cmToPx(px, C.CENTER_Y);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, Math.max(1.8, s * 0.45), 0, Math.PI * 2);
        ctx.fillStyle = "rgba(248, 250, 252, 0.85)";
        ctx.fill();
      });

      // Arcos 1:1 (8.2 x 20 cm)
      drawGoalCage(true);
      drawGoalCage(false);

      // Guías magnéticas durante arrastre
      if (dragState && dragState.mode === "edit" && snapGuides.length > 0) {
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.25;
        snapGuides.forEach((g) => {
          ctx.strokeStyle = g.axis === "y" && g.val === C.CENTER_Y
            ? "rgba(250, 204, 21, 0.82)"
            : "rgba(56, 189, 248, 0.78)";
          ctx.beginPath();
          if (g.axis === "x") {
            const gp = cmToPx(g.val, 0);
            ctx.moveTo(gp.x, p0.y);
            ctx.lineTo(gp.x, p0.y + ph);
          } else {
            const gp = cmToPx(0, g.val);
            ctx.moveTo(p0.x, gp.y);
            ctx.lineTo(p0.x + pw, gp.y);
          }
          ctx.stroke();
        });
        ctx.restore();
      }

      // Etiqueta direccional en margen inferior
      ctx.save();
      ctx.font = `700 ${clamp(Math.round(cssH * 0.027), 9, 11.5)}px Outfit, Inter, sans-serif`;
      ctx.fillStyle = "rgba(226, 232, 240, 0.72)";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      const hintTxt = `⬅️ ${tr("Arco propio")}   •   ${tr("Ataque")} ➡️`;
      ctx.fillText(hintTxt, cssW * 0.5, cssH - 4);
      ctx.restore();

      // Línea conectora en modo Jugadores al arrastrar para intercambiar
      if (dragState && dragState.mode === "swap" && dragState.moved) {
        const src = lastSlotsCm[dragState.slotIdx];
        if (src) {
          const sp = cmToPx(src.x, src.y);
          const ep = dragState.targetIdx >= 0 && lastSlotsCm[dragState.targetIdx]
            ? cmToPx(lastSlotsCm[dragState.targetIdx].x, lastSlotsCm[dragState.targetIdx].y)
            : { x: dragState.curClientX - canvas.getBoundingClientRect().left, y: dragState.curClientY - canvas.getBoundingClientRect().top };
          ctx.save();
          ctx.setLineDash([5, 4]);
          ctx.strokeStyle = dragState.targetIdx >= 0 ? "#4ade80" : "#38bdf8";
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(sp.x, sp.y);
          ctx.lineTo(ep.x, ep.y);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Indicadores de botones fuera de vista en modo Zoom Área
      if (opts.zoom === "box") {
        lastSlotsCm.forEach((slot) => {
          const inY = slot.y >= v.vy0 + 1 && slot.y <= v.vy0 + v.vh - 1;
          const inX = slot.x >= v.vx0 + 1 && slot.x <= v.vx0 + v.vw - 1;
          if (inY && inX) return;
          const cx = clamp(((slot.x - v.vx0) / v.vw) * cssW, 18, cssW - 18);
          const cy = slot.y < v.vy0 + 1 ? 10 : slot.y > v.vy0 + v.vh - 1 ? cssH - 12 : clamp(((slot.y - v.vy0) / v.vh) * cssH, 16, cssH - 16);
          const label = `#${slot.number || slot.idx + 1}`;
          ctx.save();
          ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
          ctx.strokeStyle = "rgba(250, 204, 21, 0.72)";
          ctx.lineWidth = 1;
          drawRoundedRect(ctx, cx - 16, cy - 8, 32, 16, 8);
          ctx.fill();
          ctx.stroke();
          ctx.font = "800 9px Outfit, Inter, sans-serif";
          ctx.fillStyle = "#fde047";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const arrow = slot.y < v.vy0 + 1 ? "▲ " : slot.y > v.vy0 + v.vh - 1 ? "▼ " : "▶ ";
          ctx.fillText(arrow + label, cx, cy + 0.5);
          ctx.restore();
        });
      }

      // Calcular etiquetas inteligentes sin superposición antes de dibujar discos
      const labelBoxes = [];
      const activeIdx = dragState ? dragState.slotIdx : hoverIdx;
      const extSel = opts.selectedSlot >= 0 ? opts.selectedSlot : -1;
      const extHover = opts.hoveredSlot >= 0 ? opts.hoveredSlot : -1;

      // Dibujar los 11 botones a escala 1:1 exacta (el activo arriba de todo)
      const order = lastSlotsCm.map((_, i) => i);
      order.sort((a, b) => {
        const score = (idx) => (idx === activeIdx ? 3 : idx === extSel ? 2 : idx === extHover ? 1 : 0);
        return score(a) - score(b);
      });

      order.forEach((idx) => {
        const slot = lastSlotsCm[idx];
        const pt = cmToPx(slot.x, slot.y);
        const rPx = Math.max(5.5, slot.r * s);
        const isGk = idx === 0;
        const isEmpty = !!slot.isEmpty;
        const isSel = idx === extSel;
        const isHov = idx === hoverIdx || idx === extHover;
        const isDragging = dragState && dragState.slotIdx === idx;
        const isSwapTarget = (!opts.editMode && (
          (dragState && dragState.mode === "swap" && dragState.targetIdx === idx) ||
          (extDropHoverIdx === idx) ||
          (opts.hasBenchSelection && isHov) ||
          (!isSel && extSel >= 0 && isHov)
        ));

        // Halo de selección / hover / intercambio
        if (isSel || isHov || isSwapTarget || isDragging) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, rPx + 4.2, 0, Math.PI * 2);
          ctx.strokeStyle = isSwapTarget
            ? "#4ade80"
            : isDragging
              ? "#facc15"
              : isSel
                ? "#38bdf8"
                : opts.editMode
                  ? "rgba(250, 204, 21, 0.85)"
                  : "rgba(56, 189, 248, 0.78)";
          ctx.lineWidth = isDragging || isSel || isSwapTarget ? 2.6 : 1.9;
          ctx.stroke();
        }

        // Sombra suave de disco sobre fieltro
        ctx.beginPath();
        ctx.arc(pt.x + 1.2, pt.y + 2.0, rPx, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
        ctx.fill();

        // Cuerpo principal del botón (exactamente radio r * pxPerCm)
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, rPx, 0, Math.PI * 2);
        if (isEmpty) {
          ctx.fillStyle = "rgba(15, 23, 42, 0.75)";
          ctx.fill();
          ctx.save();
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = isSel ? "#38bdf8" : "#fde047";
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();
        } else {
          if (isGk) {
            const gGrad = ctx.createRadialGradient(pt.x - rPx * 0.28, pt.y - rPx * 0.28, rPx * 0.1, pt.x, pt.y, rPx);
            gGrad.addColorStop(0, "#fde047");
            gGrad.addColorStop(1, "#ca8a04");
            ctx.fillStyle = gGrad;
          } else {
            ctx.fillStyle = opts.teamColor || "#0284c7";
          }
          ctx.fill();

          // Aro exterior / borde
          ctx.strokeStyle = isGk ? "#fef9c3" : (opts.borderColor || "#f8fafc");
          ctx.lineWidth = Math.max(1.4, rPx * 0.16);
          ctx.stroke();

          // Brillo sutil superior de botón pulido
          ctx.beginPath();
          ctx.arc(pt.x - rPx * 0.14, pt.y - rPx * 0.18, rPx * 0.68, Math.PI * 1.1, Math.PI * 1.85);
          ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
          ctx.lineWidth = Math.max(1, rPx * 0.1);
          ctx.stroke();

          // Aro ámbar de advertencia cuando el jugador está fuera de su puesto natural
          if (slot.isOop && !isSel && !isHov && !isDragging && !isSwapTarget) {
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, rPx + 1.8, 0, Math.PI * 2);
            ctx.strokeStyle = "#f59e0b";
            ctx.lineWidth = Math.max(1.8, rPx * 0.16);
            ctx.stroke();
          }
        }

        // Dorsal centrado exactamente en el centro del disco
        const numTxt = isEmpty ? "?" : String(slot.number || idx + 1);
        ctx.font = `900 ${clamp(Math.round(rPx * 0.92), 8, 17)}px Outfit, Inter, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        if (isGk && !isEmpty) {
          ctx.fillStyle = "#0f172a";
        } else {
          ctx.fillStyle = "#ffffff";
          ctx.shadowColor = "rgba(0,0,0,0.72)";
          ctx.shadowBlur = 3;
        }
        ctx.fillText(numTxt, pt.x, pt.y + 0.5);
        ctx.shadowBlur = 0;

        // Registrar etiqueta si corresponde
        if (opts.showLabels || isHov || isSel || isDragging) {
          const baseLbl = isEmpty ? tr("(Vacío)") : String(slot.shortName || "").slice(0, 10);
          const shortLbl = !isEmpty && baseLbl && slot.isOop ? `${baseLbl} ⚠` : baseLbl;
          if (shortLbl) {
            const fontSize = opts.zoom === "box" ? 10 : 9.2;
            ctx.font = `800 ${fontSize}px Outfit, Inter, sans-serif`;
            const tw = ctx.measureText(shortLbl).width;
            const bw = tw + 8;
            const bh = fontSize + 4;
            let lx = pt.x - bw / 2;
            let ly = pt.y + rPx + 2.5;
            // Golero cerca de la línea de gol: ubicar etiqueta a su izquierda (dentro del arco) para no tapar centrales
            if (isGk && slot.x < 7.5) {
              lx = Math.max(2, pt.x - rPx - bw - 3);
              ly = pt.y - bh / 2;
            } else if (slot.y > C.PITCH_H - 9) {
              ly = pt.y - rPx - bh - 2.5;
            }
            lx = clamp(lx, 2, cssW - bw - 2);
            ly = clamp(ly, 2, cssH - bh - 16);
            labelBoxes.push({ idx, txt: shortLbl, fontSize, x: lx, y: ly, w: bw, h: bh, hi: isHov || isSel || isDragging });
          }
        }
      });

      // Empujar suavemente etiquetas solapadas en 2 pasadas
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < labelBoxes.length; i++) {
          for (let j = i + 1; j < labelBoxes.length; j++) {
            const a = labelBoxes[i];
            const b = labelBoxes[j];
            const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
            const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
            if (ox > 0 && oy > 0) {
              const push = oy * 0.55 + 1;
              if (a.y <= b.y) {
                a.y = Math.max(2, a.y - push);
                b.y = Math.min(cssH - b.h - 16, b.y + push);
              } else {
                b.y = Math.max(2, b.y - push);
                a.y = Math.min(cssH - a.h - 16, a.y + push);
              }
            }
          }
        }
      }

      // Dibujar pills de nombres
      labelBoxes.forEach((lb) => {
        ctx.save();
        drawRoundedRect(ctx, lb.x, lb.y, lb.w, lb.h, 4);
        ctx.fillStyle = lb.hi ? "rgba(15, 23, 42, 0.96)" : "rgba(2, 6, 23, 0.8)";
        ctx.fill();
        if (lb.hi) {
          ctx.strokeStyle = opts.editMode ? "rgba(250, 204, 21, 0.8)" : "rgba(56, 189, 248, 0.8)";
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        ctx.font = `800 ${lb.fontSize}px Outfit, Inter, sans-serif`;
        ctx.fillStyle = lb.hi ? "#fef08a" : "#f8fafc";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(lb.txt, lb.x + lb.w / 2, lb.y + lb.h / 2 + 0.3);
        ctx.restore();
      });

      ctx.restore();
    }

    function resize() {
      if (destroyed) return;
      const rect = hostEl.getBoundingClientRect();
      const w = Math.max(240, Math.round(rect.width || 600));
      const h = Math.round((w * 114) / 187);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cssW = w;
      cssH = h;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
      draw();
    }

    function notifyInspect(idx) {
      if (typeof opts.onInspect !== "function") return;
      if (idx < 0 || !lastSlotsCm[idx]) {
        opts.onInspect(-1, null);
        return;
      }
      const sl = lastSlotsCm[idx];
      opts.onInspect(idx, {
        x: Math.round(sl.x * 10) / 10,
        y: Math.round(sl.y * 10) / 10,
        diamCm: Math.round(sl.r * 2 * 10) / 10,
        fx: Math.round((sl.x / C.PITCH_W) * 10000) / 10000,
        fy: Math.round((sl.y / C.PITCH_H) * 10000) / 10000,
      });
    }

    function applyEditMove(slotIdx, rawCmX, rawCmY, altKey, commit) {
      const slot = lastSlotsCm[slotIdx];
      if (!slot) return;
      const snapped = computeSnap(slotIdx, rawCmX, rawCmY, lastSlotsCm, !!altKey);
      const clamped = clampSlotCm(slotIdx, snapped.x, snapped.y, slot.r, opts.enforceKickoff);
      const sep = resolveDragOverlap(slotIdx, clamped.x, clamped.y, lastSlotsCm, opts.enforceKickoff);
      const fx = Math.round((sep.x / C.PITCH_W) * 10000) / 10000;
      const fy = Math.round((sep.y / C.PITCH_H) * 10000) / 10000;
      if (opts.slots[slotIdx]) {
        opts.slots[slotIdx].fx = fx;
        opts.slots[slotIdx].fy = fy;
      }
      if (typeof opts.onCoordChange === "function") opts.onCoordChange(slotIdx, fx, fy);
      if (commit && typeof opts.onCoordCommit === "function") opts.onCoordCommit(slotIdx, fx, fy);
      draw();
      notifyInspect(slotIdx);
    }

    function onPointerDown(ev) {
      if (ev.button !== undefined && ev.button !== 0) return;
      const cm = clientToCm(ev.clientX, ev.clientY);
      const idx = hitTestSlot(cm.x, cm.y, 0);
      if (idx < 0) {
        if (opts.editMode && opts.selectedSlot >= 0) {
          opts.selectedSlot = -1;
          draw();
          notifyInspect(-1);
        }
        return;
      }
      ev.preventDefault();
      canvas.focus({ preventScroll: true });
      const sl = lastSlotsCm[idx];
      dragState = {
        mode: opts.editMode ? "edit" : "swap",
        slotIdx: idx,
        pointerId: ev.pointerId,
        grabDx: sl.x - cm.x,
        grabDy: sl.y - cm.y,
        startClientX: ev.clientX,
        startClientY: ev.clientY,
        curClientX: ev.clientX,
        curClientY: ev.clientY,
        moved: false,
        targetIdx: -1,
      };
      if (opts.editMode) {
        opts.selectedSlot = idx;
      }
      try { canvas.setPointerCapture(ev.pointerId); } catch (_) {}
      canvas.style.cursor = "grabbing";
      draw();
      notifyInspect(idx);
    }

    function onPointerMove(ev) {
      const cm = clientToCm(ev.clientX, ev.clientY);
      if (!dragState) {
        const hit = hitTestSlot(cm.x, cm.y, 0);
        if (hit !== hoverIdx) {
          hoverIdx = hit;
          canvas.style.cursor = hit >= 0 ? (opts.editMode ? "grab" : "pointer") : "default";
          draw();
          notifyInspect(hit >= 0 ? hit : opts.selectedSlot);
          if (typeof opts.onHoverChange === "function") opts.onHoverChange(hit);
        }
        return;
      }

      dragState.curClientX = ev.clientX;
      dragState.curClientY = ev.clientY;
      if (Math.hypot(ev.clientX - dragState.startClientX, ev.clientY - dragState.startClientY) > 4) {
        dragState.moved = true;
      }

      if (dragState.mode === "edit") {
        applyEditMove(dragState.slotIdx, cm.x + dragState.grabDx, cm.y + dragState.grabDy, ev.altKey, false);
      } else {
        const tIdx = hitTestSlot(cm.x, cm.y, 1.2);
        dragState.targetIdx = tIdx >= 0 && tIdx !== dragState.slotIdx ? tIdx : -1;
        draw();
      }
    }

    function onPointerUp(ev) {
      if (!dragState) return;
      const ds = dragState;
      dragState = null;
      snapGuides = [];
      try { canvas.releasePointerCapture(ds.pointerId); } catch (_) {}
      canvas.style.cursor = hoverIdx >= 0 ? (opts.editMode ? "grab" : "pointer") : "default";

      if (ds.mode === "edit") {
        if (ds.moved) {
          const sl = lastSlotsCm[ds.slotIdx];
          if (sl && typeof opts.onCoordCommit === "function") {
            opts.onCoordCommit(ds.slotIdx, Math.round((sl.x / C.PITCH_W) * 10000) / 10000, Math.round((sl.y / C.PITCH_H) * 10000) / 10000);
          }
        } else if (typeof opts.onClickSlot === "function") {
          opts.onClickSlot(ds.slotIdx);
        }
      } else {
        if (ds.moved && ds.targetIdx >= 0 && typeof opts.onSwapSlots === "function") {
          opts.onSwapSlots(ds.slotIdx, ds.targetIdx);
        } else if (!ds.moved && typeof opts.onClickSlot === "function") {
          opts.onClickSlot(ds.slotIdx);
        }
      }
      draw();
    }

    function onPointerLeave() {
      if (dragState) return;
      if (hoverIdx !== -1) {
        hoverIdx = -1;
        canvas.style.cursor = "default";
        draw();
        notifyInspect(opts.selectedSlot);
        if (typeof opts.onHoverChange === "function") opts.onHoverChange(-1);
      }
    }

    function onKeyDown(ev) {
      if (!opts.editMode || opts.selectedSlot < 0 || !lastSlotsCm[opts.selectedSlot]) return;
      const step = ev.shiftKey ? 2.0 : 0.5;
      let dx = 0;
      let dy = 0;
      if (ev.key === "ArrowLeft") dx = -step;
      else if (ev.key === "ArrowRight") dx = step;
      else if (ev.key === "ArrowUp") dy = -step;
      else if (ev.key === "ArrowDown") dy = step;
      else return;
      ev.preventDefault();
      const sl = lastSlotsCm[opts.selectedSlot];
      applyEditMove(opts.selectedSlot, sl.x + dx, sl.y + dy, true, true);
    }

    function onDragOver(ev) {
      if (opts.editMode || typeof opts.onDropExternal !== "function") return;
      ev.preventDefault();
      const cm = clientToCm(ev.clientX, ev.clientY);
      const hit = hitTestSlot(cm.x, cm.y, 4.5);
      if (hit !== extDropHoverIdx) {
        extDropHoverIdx = hit;
        draw();
      }
    }

    function onDragLeave() {
      if (extDropHoverIdx !== -1) {
        extDropHoverIdx = -1;
        draw();
      }
    }

    function onDrop(ev) {
      if (opts.editMode || typeof opts.onDropExternal !== "function") return;
      ev.preventDefault();
      const cm = clientToCm(ev.clientX, ev.clientY);
      const hit = hitTestSlot(cm.x, cm.y, 5.5);
      extDropHoverIdx = -1;
      draw();
      if (hit >= 0) opts.onDropExternal(ev, hit);
    }

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("pointerleave", onPointerLeave);
    canvas.addEventListener("keydown", onKeyDown);
    canvas.addEventListener("dragover", onDragOver);
    canvas.addEventListener("dragleave", onDragLeave);
    canvas.addEventListener("drop", onDrop);

    let ro = null;
    if (typeof ResizeObserver === "function") {
      ro = new ResizeObserver(() => resize());
      ro.observe(hostEl);
    } else {
      window.addEventListener("resize", resize);
    }

    const instance = {
      canvas,
      destroyed: false,
      update(nextOpts) {
        if (destroyed) return;
        opts = Object.assign({}, opts, nextOpts || {});
        if (Array.isArray(nextOpts && nextOpts.slots)) {
          opts.slots = nextOpts.slots;
        }
        resize();
        notifyInspect(hoverIdx >= 0 ? hoverIdx : opts.selectedSlot);
      },
      setHoveredSlot(idx) {
        if (destroyed) return;
        opts.hoveredSlot = Number.isFinite(Number(idx)) ? Number(idx) : -1;
        draw();
      },
      redraw: draw,
      destroy() {
        if (destroyed) return;
        destroyed = true;
        instance.destroyed = true;
        if (ro) ro.disconnect();
        else window.removeEventListener("resize", resize);
        canvas.removeEventListener("pointerdown", onPointerDown);
        canvas.removeEventListener("pointermove", onPointerMove);
        canvas.removeEventListener("pointerup", onPointerUp);
        canvas.removeEventListener("pointercancel", onPointerUp);
        canvas.removeEventListener("pointerleave", onPointerLeave);
        canvas.removeEventListener("keydown", onKeyDown);
        canvas.removeEventListener("dragover", onDragOver);
        canvas.removeEventListener("dragleave", onDragLeave);
        canvas.removeEventListener("drop", onDrop);
        if (hostEl._tbInstance === instance) hostEl._tbInstance = null;
      },
    };

    hostEl._tbInstance = instance;
    resize();
    notifyInspect(opts.selectedSlot);
    return instance;
  }

  BG.TacticsBoard = {
    mount,
    clampSlotCm,
    diametroToRadiusCm,
    getConst,
  };
})(window.BotonGame);
