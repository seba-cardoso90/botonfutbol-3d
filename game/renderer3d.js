/**
 * BotonGame - Renderizador 3D Real con Three.js (WebGL)
 * Permite apreciar en 3D real:
 * - Las diferentes alturas y diámetros físicos de cada botón (cilindros con brillo de resina)
 * - Las fotos reales recortadas de los botones físicos (Mostar Velez) o materiales variados por botón
 * - El vuelo parabólico 3D de la pelota-botón sobre barreras, golero y travesaño
 * - El rodado sobre el borde (pelota inclinada 90° girando de canto)
 * - Cámara 3D Mesa (inclinada general) suave y estable
 */
window.BotonGame = window.BotonGame || {};

(function (BG) {
  "use strict";

  const C = BG.Physics.CONST;
  const hypot = BG.Physics.hypot;

  let renderer = null;
  let scene = null;
  let camera = null;
  let hostCanvas = null;
  let hemiLightRef = null;
  let dirLightRef = null;
  let fillLightRef = null;
  let stadiumLightL = null;
  let stadiumLightR = null;
  let goalFlashLight = null;
  let tableSideMatRef = null;
  let tableTopMatRef = null;
  let tableFrameGroup = null;
  let woodRailTex = null;
  let contactShadowTex = null;
  let contactShadowMat = null;
  let currentThemeId = "";

  const buttonMeshes = new Map(); // id -> { group, capMesh, sideMesh, ringMesh, cardMesh, finishRimMesh, finishCrownMesh, ... }
  let ballGroup = null;
  let ballDisc = null;
  let ballTopCap = null;
  let ballTopTex = null;
  let ballRimMesh = null;
  let ballCoreMesh = null;
  let ballAuraMesh = null;
  let lastAppliedBallSkinId = null;
  let ballShadow = null;
  let ballHalo = null;
  let ballHeightStem = null;
  let ballTrailRibbon = null;
  let ballGroundTrailLine = null;
  const ballTrailPts = [];
  const MAX_BALL_TRAIL = 26;
  let lastTrailShotCount = -1;
  const trailSparkPool = [];
  let activeTrailSparksCount = 0;
  let lastSparkSpawnMs = 0;
  const MAX_TRAIL_SPARKS = 28;
  let aimGroup = null;
  let aimLine = null;
  let aimCone = null;
  let aimRing = null;
  let pitchFxGroup = null;
  const pitchFlagMeshes = [];
  let trophyHaloMesh = null;
  let lastPitchFxId = "";
  let zoneOverlayMesh = null;
  let zoneOverlayCanvas = null;
  let zoneOverlayTex = null;
  let benchGroup = null;
  let lastBenchKey = "";
  let lastZoneKey = "";
  let lastCanvasW = 0;
  let lastCanvasH = 0;
  let cachedFitAspectKey = -1;
  let cachedFitCamera = null;
  let camTransitionActive = false;

  const camPosCurrent = new THREE.Vector3(0, 195, 130);
  const camTargetCurrent = new THREE.Vector3(0, 0, 5.5);
  const _tmpDesiredPos = new THREE.Vector3();
  const _tmpDesiredTarget = new THREE.Vector3();
  const _tmpAimColor = new THREE.Color();
  const _tmpTrailColor = new THREE.Color();
  const _tmpHitVec = new THREE.Vector3();
  const _tmpNdc = { x: 0, y: 0 };
  const _aliveIdsSet = new Set();
  const raycaster = typeof THREE !== "undefined" ? new THREE.Raycaster() : null;
  const pitchPlane = typeof THREE !== "undefined" ? new THREE.Plane(new THREE.Vector3(0, 1, 0), 0) : null;

  let sharedCardGeo = null;
  let sharedCardMat = null;
  let layoutDirty = true;
  let lastShellFs = false;
  let lastLayoutCheckTs = 0;
  let shellResizeObs = null;
  let lastBallShX = -9999;
  let lastBallShY = -9999;
  let lastBallShZ = -9999;
  let lastShadowUpdateTs = 0;
  let shadowDirtyPending = false;
  let cachedViewport = null;
  const goalMatsRefs = [];
  const goalNetRefs = {}; // side (-1 / 1) -> { mesh, basePos }
  const netRipple = { active: false, side: 1, startMs: 0, durationMs: 1150 };
  let lastAppliedGoalStyleKey = "";
  let activeNetTex = null;
  const goalFx = { lastId: 0, active: false, kind: "", side: 1, flashHex: 0xfacc15, startMs: 0, durationMs: 2600, group: null, items: [], glowMesh: null };

  const ZONE_OVERLAY_PHASES = new Set([
    "PENALTY_SHOOTER_PLACE",
    "PENALTY_GK_PLACE",
    "PENALTY_ATT_PLACE",
    "SHOOTOUT_SHOOTER_PLACE",
    "SHOOTOUT_GK_PLACE",
    "CORNER_ATT_PLACE",
    "CORNER_DEF_PLACE",
    "GOAL_KICK_DEF_PLACE",
    "GOAL_KICK_OPP_PLACE",
    "FK_OWN_SELECT",
    "FK_OWN_DEF_ONE",
    "FK_RIVAL_DEF_PLACE",
    "CORNER_PICK_TAKER",
    "THROW_IN_PICK",
    "FK_RIVAL_SHOOTER",
    "KICKOFF_PICK_TAKER",
  ]);

  const imgCache = new Map();
  const texRevision = { v: 0 };
  let contextLost = false;
  let runtimeFailed = false;

  function loadImageCached(url) {
    if (!url) return null;
    if (imgCache.has(url)) {
      const e = imgCache.get(url);
      return e.loaded ? e.img : null;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    const entry = { img, loaded: false };
    imgCache.set(url, entry);
    img.onload = () => {
      entry.loaded = true;
      texRevision.v++;
    };
    img.src = url;
    return null;
  }

  function worldTo3D(wx, wy) {
    return { x: wx - C.CENTER_X, z: wy - C.CENTER_Y };
  }

  function isAvailable() {
    return typeof window.THREE !== "undefined" && !contextLost && !runtimeFailed;
  }

  function buildPitchTexture(themeOpt) {
    const theme = themeOpt || (BG.TableThemes ? BG.TableThemes.getActive() : null);
    const cv = document.createElement("canvas");
    cv.width = 2048;
    cv.height = 1280;
    const ctx = cv.getContext("2d");

    const totalW = C.PITCH_W + C.MARGIN_X * 2;
    const totalH = C.PITCH_H + C.MARGIN_Y * 2;
    const sx = cv.width / totalW;
    const sy = cv.height / totalH;
    const ox = C.MARGIN_X * sx;
    const oy = C.MARGIN_Y * sy;
    const pw = C.PITCH_W * sx;
    const ph = C.PITCH_H * sy;
    const padX = 7.2 * sx;
    const padY = 6.0 * sy;

    if (BG.TableThemes && typeof BG.TableThemes.paintTableSurface === "function") {
      BG.TableThemes.paintTableSurface(ctx, cv.width, cv.height, ox, oy, pw, ph, padX, padY, theme);
    } else {
      ctx.fillStyle = "#12264d";
      ctx.fillRect(0, 0, cv.width, cv.height);
      const grad = ctx.createRadialGradient(cv.width * 0.5, cv.height * 0.5, pw * 0.06, cv.width * 0.5, cv.height * 0.5, pw * 0.72);
      grad.addColorStop(0, "#258749");
      grad.addColorStop(0.55, "#1c6d39");
      grad.addColorStop(1, "#134e28");
      ctx.fillStyle = grad;
      ctx.fillRect(ox - padX, oy - padY, pw + padX * 2, ph + padY * 2);
      ctx.fillStyle = "rgba(255,255,255,0.028)";
      const sw = pw / 10;
      for (let i = 0; i < 10; i += 2) {
        ctx.fillRect(ox + i * sw, oy, sw, ph);
      }
    }

    // Líneas blancas del campo (color adaptado al tema)
    const lineColor = (theme && theme.canvas && theme.canvas.lineColor) || "rgba(248, 250, 252, 0.92)";
    const dotColor = (theme && theme.canvas && theme.canvas.dotColor) || "#f8fafc";
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 4.2;
    ctx.strokeRect(ox, oy, pw, ph);

    ctx.beginPath();
    ctx.moveTo(ox + C.CENTER_X * sx, oy);
    ctx.lineTo(ox + C.CENTER_X * sx, oy + ph);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(ox + C.CENTER_X * sx, oy + C.CENTER_Y * sy, C.CENTER_R * sx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = dotColor;
    ctx.beginPath();
    ctx.arc(ox + C.CENTER_X * sx, oy + C.CENTER_Y * sy, 7, 0, Math.PI * 2);
    ctx.fill();

    // Áreas grandes y chicas
    ctx.strokeRect(ox, oy + C.PEN_Y1 * sy, C.PEN_W * sx, (C.PEN_Y2 - C.PEN_Y1) * sy);
    ctx.strokeRect(ox + (C.PITCH_W - C.PEN_W) * sx, oy + C.PEN_Y1 * sy, C.PEN_W * sx, (C.PEN_Y2 - C.PEN_Y1) * sy);
    ctx.strokeRect(ox, oy + C.GOAL_AREA_Y1 * sy, C.GOAL_AREA_W * sx, (C.GOAL_AREA_Y2 - C.GOAL_AREA_Y1) * sy);
    ctx.strokeRect(ox + (C.PITCH_W - C.GOAL_AREA_W) * sx, oy + C.GOAL_AREA_Y1 * sy, C.GOAL_AREA_W * sx, (C.GOAL_AREA_Y2 - C.GOAL_AREA_Y1) * sy);

    // Puntos de penal y medialunas
    const pL = ox + 19 * sx;
    const pR = ox + (C.PITCH_W - 19) * sx;
    const midY = oy + C.CENTER_Y * sy;
    ctx.beginPath(); ctx.arc(pL, midY, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(pR, midY, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(pL, midY, 12.2 * sx, -0.74, 0.74); ctx.stroke();
    ctx.beginPath(); ctx.arc(pR, midY, 12.2 * sx, Math.PI - 0.74, Math.PI + 0.74); ctx.stroke();

    // Arcos de córner
    const cr = 2.6 * sx;
    ctx.beginPath(); ctx.arc(ox, oy, cr, 0, Math.PI * 0.5); ctx.stroke();
    ctx.beginPath(); ctx.arc(ox + pw, oy, cr, Math.PI * 0.5, Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(ox, oy + ph, cr, -Math.PI * 0.5, 0); ctx.stroke();
    ctx.beginPath(); ctx.arc(ox + pw, oy + ph, cr, Math.PI, Math.PI * 1.5); ctx.stroke();

    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 8;
    return tex;
  }

  function buildWoodRailTexture(themeOpt) {
    const theme = themeOpt || (BG.TableThemes ? BG.TableThemes.getActive() : null);
    const fr = (theme && theme.frame) || { railHex: 0x6b3c1b, railDarkHex: 0x3b1f0c, inlayHex: 0xd9a96c, isWood: true };
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 128;
    const ctx = cv.getContext("2d");

    const baseCol = "#" + fr.railHex.toString(16).padStart(6, "0");
    const darkCol = "#" + fr.railDarkHex.toString(16).padStart(6, "0");
    const inlayCol = "#" + fr.inlayHex.toString(16).padStart(6, "0");

    const grad = ctx.createLinearGradient(0, 0, 0, cv.height);
    grad.addColorStop(0, darkCol);
    grad.addColorStop(0.28, baseCol);
    grad.addColorStop(0.68, baseCol);
    grad.addColorStop(1, darkCol);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, cv.width, cv.height);

    if (fr.isWood) {
      for (let i = 0; i < 36; i++) {
        const y = (i / 36) * cv.height;
        const amp = 2 + (i % 4) * 1.4;
        ctx.strokeStyle = i % 3 === 0 ? "rgba(0,0,0,0.22)" : "rgba(255,214,158,0.085)";
        ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.1;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(170, y + amp, 340, y - amp, 512, y + Math.sin(i) * 2);
        ctx.stroke();
      }
      // Subtle satin lacquer sheen along the rail length
      const shine = ctx.createLinearGradient(0, 0, 0, cv.height);
      shine.addColorStop(0.18, "rgba(255,245,220,0.0)");
      shine.addColorStop(0.38, "rgba(255,245,220,0.14)");
      shine.addColorStop(0.58, "rgba(255,245,220,0.0)");
      ctx.fillStyle = shine;
      ctx.fillRect(0, 0, cv.width, cv.height);
    } else {
      // Brushed anodized competition rail finish
      for (let i = 0; i < 48; i++) {
        const y = (i / 48) * cv.height;
        ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.08)";
        ctx.fillRect(0, y, cv.width, 1.5);
      }
      ctx.fillStyle = inlayCol;
      ctx.globalAlpha = 0.25;
      ctx.fillRect(0, cv.height * 0.44, cv.width, 4);
      ctx.globalAlpha = 1;
    }

    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 1);
    tex.anisotropy = 4;
    return tex;
  }

  function buildTableFrame3D(themeOpt) {
    const theme = themeOpt || (BG.TableThemes ? BG.TableThemes.getActive() : null);
    const fr = (theme && theme.frame) || {
      railHex: 0x6b3c1b, railDarkHex: 0x3b1f0c, inlayHex: 0xd9a96c, cornerHex: 0xd4a459, isWood: true, cushionHex: 0x241307,
    };
    const totalW = C.PITCH_W + C.MARGIN_X * 2;
    const totalH = C.PITCH_H + C.MARGIN_Y * 2;
    const railW = 4.4;
    const railH = 2.75;
    const railY = 0.375; // spans y = -1.0 to y = +1.75
    const grp = new THREE.Group();

    if (woodRailTex) woodRailTex.dispose();
    woodRailTex = buildWoodRailTexture(theme);
    const railMat = new THREE.MeshStandardMaterial({
      map: woodRailTex,
      roughness: fr.isWood ? 0.26 : 0.30,
      metalness: fr.isWood ? 0.08 : 0.42,
    });
    const cushionMat = new THREE.MeshStandardMaterial({
      color: fr.cushionHex,
      roughness: 0.65,
      metalness: 0.08,
    });
    const inlayMat = new THREE.MeshStandardMaterial({
      color: fr.inlayHex,
      roughness: 0.22,
      metalness: 0.85,
      emissive: fr.isWood ? 0x000000 : fr.inlayHex,
      emissiveIntensity: fr.isWood ? 0 : 0.22,
    });
    const cornerMat = new THREE.MeshStandardMaterial({
      color: fr.cornerHex,
      roughness: 0.18,
      metalness: 0.88,
    });

    const halfW = totalW * 0.5;
    const halfH = totalH * 0.5;

    // 4 raised perimeter rails
    const topGeo = new THREE.BoxGeometry(totalW + railW * 2, railH, railW);
    const topRail = new THREE.Mesh(topGeo, railMat);
    topRail.position.set(0, railY, -halfH - railW * 0.5);
    topRail.castShadow = true;
    topRail.receiveShadow = true;
    const botRail = new THREE.Mesh(topGeo, railMat);
    botRail.position.set(0, railY, halfH + railW * 0.5);
    botRail.castShadow = true;
    botRail.receiveShadow = true;

    const sideGeo = new THREE.BoxGeometry(railW, railH, totalH);
    const leftRail = new THREE.Mesh(sideGeo, railMat);
    leftRail.position.set(-halfW - railW * 0.5, railY, 0);
    leftRail.castShadow = true;
    leftRail.receiveShadow = true;
    const rightRail = new THREE.Mesh(sideGeo, railMat);
    rightRail.position.set(halfW + railW * 0.5, railY, 0);
    rightRail.castShadow = true;
    rightRail.receiveShadow = true;
    grp.add(topRail, botRail, leftRail, rightRail);

    // Inner dark cushion lips for tactile tabletop bevel
    const cH = 0.92;
    const cW = 0.65;
    const cTop = new THREE.Mesh(new THREE.BoxGeometry(totalW, cH, cW), cushionMat);
    cTop.position.set(0, cH * 0.5 - 0.02, -halfH + cW * 0.5);
    const cBot = new THREE.Mesh(new THREE.BoxGeometry(totalW, cH, cW), cushionMat);
    cBot.position.set(0, cH * 0.5 - 0.02, halfH - cW * 0.5);
    const cLeft = new THREE.Mesh(new THREE.BoxGeometry(cW, cH, totalH), cushionMat);
    cLeft.position.set(-halfW + cW * 0.5, cH * 0.5 - 0.02, 0);
    const cRight = new THREE.Mesh(new THREE.BoxGeometry(cW, cH, totalH), cushionMat);
    cRight.position.set(halfW - cW * 0.5, cH * 0.5 - 0.02, 0);
    grp.add(cTop, cBot, cLeft, cRight);

    // Metallic top inlay strips along all 4 rails
    const inW = 0.42;
    const inY = railY + railH * 0.5 + 0.03;
    const inTop = new THREE.Mesh(new THREE.BoxGeometry(totalW, 0.08, inW), inlayMat);
    inTop.position.set(0, inY, -halfH - railW * 0.5);
    const inBot = new THREE.Mesh(new THREE.BoxGeometry(totalW, 0.08, inW), inlayMat);
    inBot.position.set(0, inY, halfH + railW * 0.5);
    const inLeft = new THREE.Mesh(new THREE.BoxGeometry(inW, 0.08, totalH), inlayMat);
    inLeft.position.set(-halfW - railW * 0.5, inY, 0);
    const inRight = new THREE.Mesh(new THREE.BoxGeometry(inW, 0.08, totalH), inlayMat);
    inRight.position.set(halfW + railW * 0.5, inY, 0);
    grp.add(inTop, inBot, inLeft, inRight);

    // 4 metallic corner caps
    const capGeo = new THREE.BoxGeometry(railW + 0.85, railH + 0.28, railW + 0.85);
    const capPlateGeo = new THREE.BoxGeometry(railW * 0.52, 0.16, railW * 0.52);
    [
      [-halfW - railW * 0.5, -halfH - railW * 0.5],
      [halfW + railW * 0.5, -halfH - railW * 0.5],
      [-halfW - railW * 0.5, halfH + railW * 0.5],
      [halfW + railW * 0.5, halfH + railW * 0.5],
    ].forEach(([cx, cz]) => {
      const cMesh = new THREE.Mesh(capGeo, cornerMat);
      cMesh.position.set(cx, railY + 0.04, cz);
      cMesh.castShadow = true;
      cMesh.receiveShadow = true;
      const plate = new THREE.Mesh(capPlateGeo, inlayMat);
      plate.position.set(cx, railY + railH * 0.5 + 0.20, cz);
      grp.add(cMesh, plate);
    });

    return grp;
  }

  function buildContactShadowTexture() {
    const cv = document.createElement("canvas");
    cv.width = 128;
    cv.height = 128;
    const ctx = cv.getContext("2d");
    const g = ctx.createRadialGradient(64, 64, 18, 64, 64, 62);
    g.addColorStop(0.0, "rgba(0,0,0,0.58)");
    g.addColorStop(0.55, "rgba(0,0,0,0.34)");
    g.addColorStop(0.82, "rgba(0,0,0,0.12)");
    g.addColorStop(1.0, "rgba(0,0,0,0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(cv);
    return tex;
  }

  function buildBallTopTexture(bSkin) {
    const cv = document.createElement("canvas");
    cv.width = 256;
    cv.height = 256;
    const ctx = cv.getContext("2d");
    const pat = (bSkin && bSkin.pattern) || "classic";
    const cx = 128;
    const cy = 128;
    const r = 122;

    const grad = ctx.createRadialGradient(cx - 32, cy - 34, 10, cx, cy, r);
    grad.addColorStop(0, (bSkin && bSkin.c2dLight) || "#ffffff");
    grad.addColorStop(0.65, (bSkin && bSkin.c2dMid) || "#e2e8f0");
    grad.addColorStop(1, (bSkin && bSkin.c2dEdge) || "#475569");
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();

    if (pat === "classic") {
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 8;
      ctx.beginPath(); ctx.arc(cx, cy, 86, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 38, cy + Math.sin(a) * 38);
        ctx.lineTo(cx + Math.cos(a) * 86, cy + Math.sin(a) * 86);
        ctx.stroke();
      }
      ctx.fillStyle = "#0f172a";
      ctx.beginPath(); ctx.arc(cx, cy, 42, 0, Math.PI * 2); ctx.fill();
    } else if (pat === "neon") {
      ctx.strokeStyle = "#365314";
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.arc(cx, cy, 92, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = "#ecfccb";
      ctx.lineWidth = 7;
      ctx.setLineDash([28, 16]);
      ctx.beginPath(); ctx.arc(cx, cy, 66, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#1a2e05";
      ctx.beginPath(); ctx.arc(cx, cy, 34, 0, Math.PI * 2); ctx.fill();
    } else if (pat === "ice") {
      ctx.strokeStyle = "rgba(255,255,255,0.88)";
      ctx.lineWidth = 6;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * 106, cy + Math.sin(a) * 106);
        ctx.stroke();
      }
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const px = cx + Math.cos(a) * 62;
        const py = cy + Math.sin(a) * 62;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = "rgba(224,242,254,0.7)";
      ctx.fill();
      ctx.stroke();
    } else if (pat === "retro") {
      ctx.strokeStyle = "#451a03";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(cx - 88, cy - 30); ctx.lineTo(cx + 88, cy - 30);
      ctx.moveTo(cx - 88, cy + 30); ctx.lineTo(cx + 88, cy + 30);
      ctx.stroke();
      ctx.setLineDash([8, 8]);
      ctx.strokeStyle = "#fde68a";
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(cx - 42, cy - 75); ctx.lineTo(cx + 42, cy + 75); ctx.stroke();
      ctx.setLineDash([]);
    } else if (pat === "gold") {
      ctx.fillStyle = "rgba(255,251,235,0.45)";
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, r - 6, a, a + 0.22);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = "#713f12";
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.arc(cx, cy, 86, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = "#fef9c3";
      ctx.strokeStyle = "#854d0e";
      ctx.lineWidth = 8;
      ctx.beginPath(); ctx.arc(cx, cy, 38, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (pat === "obsidian") {
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.arc(cx, cy, 98, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(cx, cy, 70, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = "#facc15";
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
        const rr = i % 2 === 0 ? 44 : 18;
        const px = cx + Math.cos(a) * rr;
        const py = cy + Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    } else if (pat === "galaxy") {
      const ng = ctx.createRadialGradient(cx + 26, cy - 22, 8, cx, cy, 118);
      ng.addColorStop(0, "rgba(232,121,249,0.95)");
      ng.addColorStop(0.42, "rgba(56,189,248,0.68)");
      ng.addColorStop(1, "rgba(30,27,75,0.0)");
      ctx.fillStyle = ng;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ffffff";
      for (let i = 0; i < 18; i++) {
        const a = i * 2.39996;
        const rr = 22 + (i % 7) * 14;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, i % 4 === 0 ? 5.5 : 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = "#e879f9";
      ctx.lineWidth = 7;
      ctx.beginPath(); ctx.arc(cx, cy, 94, 0, Math.PI * 2); ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 4;
    return tex;
  }

  function buildGoal3D(side) {
    const g = new THREE.Group();
    const postMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.14 });
    const netMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      roughness: 0.68,
    });
    goalMatsRefs.push({ side, postMat, netMat });

    const H = C.GOAL_CROSSBAR_Z;
    const W = C.GOAL_W;
    const D = C.GOAL_DEPTH;
    const R = C.POST_R;
    const lineX = side === -1 ? -C.CENTER_X : C.CENTER_X;
    const backX = side === -1 ? lineX - D : lineX + D;
    const z1 = C.GOAL_Y1 - C.CENTER_Y;
    const z2 = C.GOAL_Y2 - C.CENTER_Y;

    // 2 postes verticales con sombra
    const postGeo = new THREE.CylinderGeometry(R, R, H, 16);
    const p1 = new THREE.Mesh(postGeo, postMat);
    p1.position.set(lineX, H / 2, z1);
    p1.castShadow = true; p1.receiveShadow = true;
    const p2 = new THREE.Mesh(postGeo, postMat);
    p2.position.set(lineX, H / 2, z2);
    p2.castShadow = true; p2.receiveShadow = true;

    // Codos redondeados en las esquinas superiores
    const elbowGeo = new THREE.SphereGeometry(R * 1.05, 12, 12);
    const e1 = new THREE.Mesh(elbowGeo, postMat);
    e1.position.set(lineX, H, z1);
    const e2 = new THREE.Mesh(elbowGeo, postMat);
    e2.position.set(lineX, H, z2);

    // Travesaño horizontal
    const barGeo = new THREE.CylinderGeometry(R, R, W, 16);
    const bar = new THREE.Mesh(barGeo, postMat);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(lineX, H, 0);
    bar.castShadow = true; bar.receiveShadow = true;

    // Estructura rectangular trasera limpia (profundidad real de caja 3D, sin barras diagonales)
    const topBackBar = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.66, R * 0.66, W, 12), postMat);
    topBackBar.rotation.x = Math.PI / 2;
    topBackBar.position.set(backX, H, 0);
    topBackBar.castShadow = true;

    const topSideGeo = new THREE.CylinderGeometry(R * 0.66, R * 0.66, D, 10);
    const ts1 = new THREE.Mesh(topSideGeo, postMat);
    ts1.rotation.z = Math.PI / 2;
    ts1.position.set((lineX + backX) / 2, H, z1);
    const ts2 = new THREE.Mesh(topSideGeo, postMat);
    ts2.rotation.z = Math.PI / 2;
    ts2.position.set((lineX + backX) / 2, H, z2);

    const rearCornerGeo = new THREE.SphereGeometry(R * 0.72, 10, 10);
    const re1 = new THREE.Mesh(rearCornerGeo, postMat);
    re1.position.set(backX, H, z1);
    const re2 = new THREE.Mesh(rearCornerGeo, postMat);
    re2.position.set(backX, H, z2);

    const rearPostGeo = new THREE.CylinderGeometry(R * 0.66, R * 0.66, H, 12);
    const rp1 = new THREE.Mesh(rearPostGeo, postMat);
    rp1.position.set(backX, H / 2, z1);
    rp1.castShadow = true;
    const rp2 = new THREE.Mesh(rearPostGeo, postMat);
    rp2.position.set(backX, H / 2, z2);
    rp2.castShadow = true;

    // Barras de base (suelo) y barra inferior trasera
    const sideBarGeo = new THREE.CylinderGeometry(R * 0.72, R * 0.72, D, 12);
    const sb1 = new THREE.Mesh(sideBarGeo, postMat);
    sb1.rotation.z = Math.PI / 2;
    sb1.position.set((lineX + backX) / 2, R, z1);
    const sb2 = new THREE.Mesh(sideBarGeo, postMat);
    sb2.rotation.z = Math.PI / 2;
    sb2.position.set((lineX + backX) / 2, R, z2);

    const backBar = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.72, R * 0.72, W, 12), postMat);
    backBar.rotation.x = Math.PI / 2;
    backBar.position.set(backX, R, 0);

    // 1. Red de techo superior
    const roofNet = new THREE.Mesh(new THREE.PlaneGeometry(D, W, 2, 8), netMat);
    roofNet.rotation.x = -Math.PI / 2;
    roofNet.position.set((lineX + backX) / 2, H - 0.04, 0);

    // 2. Red trasera vertical subdividida (permite ondulación física al entrar el gol!)
    const rearNetGeo = new THREE.PlaneGeometry(W, H, 12, 6);
    const posAttr = rearNetGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      const belly = Math.cos((vx / (W * 0.5)) * Math.PI * 0.45) * Math.cos((vy / (H * 0.5)) * Math.PI * 0.45);
      posAttr.setZ(i, belly * 0.35);
    }
    rearNetGeo.computeVertexNormals();
    const basePos = new Float32Array(posAttr.array);
    const backNet = new THREE.Mesh(rearNetGeo, netMat);
    backNet.position.set(backX, H / 2, 0);
    backNet.rotation.y = side === -1 ? -Math.PI / 2 : Math.PI / 2;
    goalNetRefs[side] = { mesh: backNet, basePos };

    // 3. Redes laterales rectangulares 3D
    const sideNetGeo = new THREE.PlaneGeometry(D, H, 4, 4);
    const sn1 = new THREE.Mesh(sideNetGeo, netMat);
    sn1.position.set((lineX + backX) / 2, H / 2, z1);
    const sn2 = new THREE.Mesh(sideNetGeo, netMat);
    sn2.position.set((lineX + backX) / 2, H / 2, z2);

    // 4. Sombra interior suave en el piso del arco para profundidad inmediata
    const shCv = document.createElement("canvas");
    shCv.width = 64; shCv.height = 64;
    const shCtx = shCv.getContext("2d");
    const shGrad = shCtx.createLinearGradient(side === -1 ? 64 : 0, 0, side === -1 ? 0 : 64, 0);
    shGrad.addColorStop(0, "rgba(0,0,0,0.06)");
    shGrad.addColorStop(1, "rgba(0,0,0,0.42)");
    shCtx.fillStyle = shGrad;
    shCtx.fillRect(0, 0, 64, 64);
    const goalFloorShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(D, W),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shCv), transparent: true, depthWrite: false })
    );
    goalFloorShadow.rotation.x = -Math.PI / 2;
    goalFloorShadow.position.set((lineX + backX) / 2, 0.032, 0);

    g.add(p1, p2, e1, e2, bar, topBackBar, ts1, ts2, re1, re2, rp1, rp2, sb1, sb2, backBar, roofNet, backNet, sn1, sn2, goalFloorShadow);
    return g;
  }

  function getGkColors3D(team) {
    if (team && team.gkPalette) return team.gkPalette;
    if (team && team.palette && team.palette.gkPalette) return team.palette.gkPalette;
    const pal = team && team.palette;
    const grp = pal && pal.group;
    const useCyan = grp === "yellow" || grp === "orange";
    return useCyan
      ? { main: "#06b6d4", bright: "#22d3ee", dark: "#0e7490", hex: 0x06b6d4, brightHex: 0x22d3ee }
      : { main: "#eab308", bright: "#fde047", dark: "#a16207", hex: 0xeab308, brightHex: 0xfde047 };
  }

  /**
   * Genera una textura 256x256 para la tapa superior de cada botón:
   * - Modo "uniform" (por defecto): tapa 100% uniforme por equipo (misma resina brillante, escudo, nombre y dorsal)
   *   y color exclusivo sin conflicto para cada golero (regla de 4 colores).
   * - Modo "portrait": retrato del jugador enmarcado en el color uniforme del club / golero.
   */
  function buildButtonTopCanvasTexture(btn, team, skinMode, texSize) {
    const sz = texSize || 256;
    const cv = document.createElement("canvas");
    cv.width = sz;
    cv.height = sz;
    const ctx = cv.getContext("2d");
    if (sz !== 256) ctx.scale(sz / 256, sz / 256);
    const cx = 128;
    const cy = 128;
    const r = 124;

    const portraitImg = btn.foto ? loadImageCached(btn.foto) : null;
    const badgeImg = team.badge ? loadImageCached(team.badge) : null;
    const pal = team.palette;
    const gkCol = btn.isGK ? getGkColors3D(team) : null;

    if (skinMode === "portrait" && portraitImg) {
      // Vista retrato del jugador con marco uniforme del equipo (o marco exclusivo del golero)
      const grad = ctx.createRadialGradient(cx - 35, cy - 35, 10, cx, cy, r);
      grad.addColorStop(0, btn.isGK ? gkCol.bright : pal.accent);
      grad.addColorStop(1, btn.isGK ? gkCol.main : pal.primary);
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();

      const pR = r * (btn.isGK ? 0.72 : 0.78);
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, pR, 0, Math.PI * 2); ctx.clip();
      ctx.drawImage(portraitImg, cx - pR, cy - pR, pR * 2, pR * 2);
      ctx.restore();

      ctx.strokeStyle = btn.isGK ? "#0f172a" : pal.secondary;
      ctx.lineWidth = btn.isGK ? 6 : 4;
      ctx.beginPath(); ctx.arc(cx, cy, pR, 0, Math.PI * 2); ctx.stroke();

      // Pastilla dorsal
      ctx.fillStyle = "rgba(15, 23, 42, 0.90)";
      ctx.beginPath(); ctx.roundRect(cx - 34, cy + 52, 68, 36, 10); ctx.fill();
      ctx.fillStyle = btn.isGK ? gkCol.bright : "#f8fafc";
      ctx.font = "800 28px Outfit, Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(btn.number || "?", cx, cy + 71);
    } else {
      // Tapa superior 100% UNIFORME para todo el equipo (y color propio sin colisión para el golero)
      const grad = ctx.createRadialGradient(cx - 36, cy - 38, 12, cx, cy, r);
      grad.addColorStop(0, btn.isGK ? gkCol.bright : pal.accent);
      grad.addColorStop(0.58, btn.isGK ? gkCol.main : pal.primary);
      grad.addColorStop(1, btn.isGK ? gkCol.dark : (pal.dark || "#0f172a"));
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();

      // Estudio de Camisetas 3D (DLC Club Manager): diseño sobre la cara del botón
      if (!btn.isGK && pal && pal.kitPattern && pal.kitPattern !== "solid") {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, r - 9, 0, Math.PI * 2);
        ctx.clip();
        ctx.fillStyle = pal.secondary || "#f8fafc";
        ctx.globalAlpha = 0.72;
        if (pal.kitPattern === "stripes") {
          for (let sx = cx - r; sx < cx + r; sx += 44) {
            ctx.fillRect(sx, 0, 22, 256);
          }
        } else if (pal.kitPattern === "hoops") {
          for (let sy = 14; sy < 256; sy += 46) {
            ctx.fillRect(0, sy, 256, 22);
          }
        } else if (pal.kitPattern === "half") {
          ctx.fillRect(cx, 0, r, 256);
        } else if (pal.kitPattern === "sash") {
          ctx.translate(cx, cy);
          ctx.rotate(-Math.PI / 4);
          ctx.fillRect(-160, -24, 320, 48);
        }
        ctx.restore();
        const gloss = ctx.createRadialGradient(cx - 42, cy - 42, 8, cx, cy, r);
        gloss.addColorStop(0, "rgba(255,255,255,0.28)");
        gloss.addColorStop(0.55, "rgba(255,255,255,0.03)");
        gloss.addColorStop(1, "rgba(0,0,0,0.24)");
        ctx.fillStyle = gloss;
        ctx.beginPath(); ctx.arc(cx, cy, r - 9, 0, Math.PI * 2); ctx.fill();
      }

      // Anillo exterior limpio de resina
      ctx.strokeStyle = btn.isGK ? "#0f172a" : pal.secondary;
      ctx.lineWidth = btn.isGK ? 12 : 9;
      ctx.beginPath(); ctx.arc(cx, cy, r - 6, 0, Math.PI * 2); ctx.stroke();

      // Escudo del club limpio en la mitad superior (sin superponerse con el dorsal)
      if (badgeImg) {
        const bY = btn.isGK ? cy - 6 : cy - 34;
        const bR = btn.isGK ? 34 : 40;
        ctx.save();
        ctx.beginPath(); ctx.arc(cx, bY, bR, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255, 255, 255, 0.95)"; ctx.fill(); ctx.clip();
        const pad = bR * 0.14;
        ctx.drawImage(badgeImg, cx - bR + pad, bY - bR + pad, (bR - pad) * 2, (bR - pad) * 2);
        ctx.restore();
      }

      // Etiqueta clásica con apellido corto
      if (!btn.isGK) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
        ctx.beginPath(); ctx.roundRect(cx - 72, cy + 14, 144, 28, 6); ctx.fill();
        ctx.fillStyle = "#0f172a";
        ctx.font = "800 18px Inter, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText((btn.shortName || "").slice(0, 11), cx, cy + 28);
      }

      // Pastilla dorsal bien contrastada abajo
      const numY = btn.isGK ? cy + 62 : cy + 68;
      ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
      ctx.beginPath(); ctx.roundRect(cx - 32, numY - 20, 64, 40, 10); ctx.fill();
      ctx.fillStyle = btn.isGK ? gkCol.bright : "#f8fafc";
      ctx.font = "900 30px Outfit, Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(btn.number || "?", cx, numY + 1);
    }

    // Sello visual de GOLERO (aro segmentado de alto contraste + pastilla "GK" legible a cualquier escala)
    if (btn.isGK) {
      ctx.save();
      ctx.strokeStyle = gkCol.bright;
      ctx.lineWidth = 14;
      ctx.beginPath(); ctx.arc(cx, cy, r - 7, 0, Math.PI * 2); ctx.stroke();

      ctx.setLineDash([24, 18]);
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.arc(cx, cy, r - 7, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);

      // Pastilla "GK" en la parte superior del botón
      ctx.fillStyle = "#0f172a";
      ctx.strokeStyle = gkCol.bright;
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.roundRect(cx - 46, cy - 108, 92, 42, 12); ctx.fill(); ctx.stroke();
      ctx.fillStyle = gkCol.bright;
      ctx.font = "900 30px Outfit, Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("GK", cx, cy - 86);
      ctx.restore();
    }

    // Brillo suave superior de resina
    const gloss = ctx.createLinearGradient(0, 0, 0, 160);
    gloss.addColorStop(0, "rgba(255,255,255,0.22)");
    gloss.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = gloss;
    ctx.beginPath(); ctx.arc(cx, cy, r - 2, 0, Math.PI * 2); ctx.fill();

    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 4;
    return tex;
  }

  function ensureScene(canvas) {
    if (!isAvailable()) return false;
    if (renderer && hostCanvas === canvas) return true;

    hostCanvas = canvas;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));

    // Resiliencia WebGL en iPadOS Safari y Windows WebView2 al suspender/volver a la app
    canvas.addEventListener("webglcontextlost", (ev) => {
      ev.preventDefault();
      contextLost = true;
      window.dispatchEvent(new CustomEvent("boton3d:context", { detail: { lost: true } }));
    }, false);
    canvas.addEventListener("webglcontextrestored", () => {
      contextLost = false;
      runtimeFailed = false;
      layoutDirty = true;
      lastCanvasW = 0;
      lastCanvasH = 0;
      lastZoneKey = "";
      lastBenchKey = "";
      lastBallShX = -9999; lastBallShY = -9999; lastBallShZ = -9999;
      lastShadowUpdateTs = 0;
      shadowDirtyPending = true;
      lastAppliedBallSkinId = null;
      lastAppliedGoalStyleKey = "";
      lastPitchFxId = "";
      if (scene && typeof scene.traverse === "function") {
        const texSlots = ["map", "alphaMap", "emissiveMap", "roughnessMap", "metalnessMap"];
        scene.traverse((obj) => {
          if (!obj || !obj.material) return;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (let i = 0; i < mats.length; i++) {
            const mat = mats[i];
            if (!mat) continue;
            for (let k = 0; k < texSlots.length; k++) {
              const t = mat[texSlots[k]];
              if (t) t.needsUpdate = true;
            }
            mat.needsUpdate = true;
          }
        });
      }
      if (tableTopMatRef && tableTopMatRef.map) tableTopMatRef.map.needsUpdate = true;
      if (woodRailTex) woodRailTex.needsUpdate = true;
      if (contactShadowTex) contactShadowTex.needsUpdate = true;
      if (ballTopTex) ballTopTex.needsUpdate = true;
      if (zoneOverlayTex) zoneOverlayTex.needsUpdate = true;
      if (activeNetTex) activeNetTex.needsUpdate = true;
      if (renderer) {
        if (typeof renderer.resetState === "function") renderer.resetState();
        renderer.shadowMap.needsUpdate = true;
      }
      window.dispatchEvent(new CustomEvent("boton3d:context", { detail: { lost: false } }));
    }, false);

    sharedCardGeo = new THREE.BoxGeometry(1.1, 1.5, 0.15);
    sharedCardMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });

    if (typeof ResizeObserver !== "undefined" && canvas.parentElement) {
      if (shellResizeObs) shellResizeObs.disconnect();
      shellResizeObs = new ResizeObserver(() => { layoutDirty = true; });
      shellResizeObs.observe(canvas.parentElement);
    }
    layoutDirty = true;
    cachedViewport = {
      toWorldX: (clientX, clientY) => raycastToWorld(canvas, clientX, clientY).wx,
      toWorldY: (clientY, clientX) => raycastToWorld(canvas, clientX, clientY).wy,
      raycast: (clientX, clientY) => raycastToWorld(canvas, clientX, clientY),
    };

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1325);

    camera = new THREE.PerspectiveCamera(36, 16 / 10, 1, 700);
    camera.position.copy(camPosCurrent);
    camera.lookAt(camTargetCurrent);

    // Iluminación realista adaptada al tema de mesa activo
    const activeTheme = BG.TableThemes ? BG.TableThemes.getActive() : null;
    if (activeTheme) scene.background = new THREE.Color(activeTheme.sceneBg);
    renderer.setClearColor(scene.background, 1);

    hemiLightRef = new THREE.HemisphereLight(
      activeTheme ? activeTheme.hemiSky : 0xf8fafc,
      activeTheme ? activeTheme.hemiGround : 0x1e293b,
      activeTheme ? activeTheme.hemiIntensity : 0.72
    );
    scene.add(hemiLightRef);

    dirLightRef = new THREE.DirectionalLight(
      activeTheme ? activeTheme.dirColor : 0xffffff,
      activeTheme ? activeTheme.dirIntensity : 0.92
    );
    dirLightRef.position.set(35, 130, 55);
    dirLightRef.castShadow = true;
    dirLightRef.shadow.mapSize.width = 1024;
    dirLightRef.shadow.mapSize.height = 1024;
    dirLightRef.shadow.camera.left = -120;
    dirLightRef.shadow.camera.right = 120;
    dirLightRef.shadow.camera.top = 82;
    dirLightRef.shadow.camera.bottom = -82;
    dirLightRef.shadow.camera.near = 20;
    dirLightRef.shadow.camera.far = 260;
    dirLightRef.shadow.bias = -0.0005;
    scene.add(dirLightRef);

    fillLightRef = new THREE.DirectionalLight(
      activeTheme ? activeTheme.fillColor : 0x93c5fd,
      activeTheme ? activeTheme.fillIntensity : 0.25
    );
    fillLightRef.position.set(-60, 70, -60);
    scene.add(fillLightRef);

    // Reflectores ambientales suaves y amplios (iluminan bordes sin encandilar el paño)
    const stFr = (activeTheme && activeTheme.frame) || { ambientLightHex: 0xffe8c2, ambientLightInt: 0.18 };
    stadiumLightL = new THREE.PointLight(stFr.ambientLightHex, stFr.ambientLightInt, 290, 1.4);
    stadiumLightL.position.set(-78, 76, -42);
    stadiumLightR = new THREE.PointLight(stFr.ambientLightHex, stFr.ambientLightInt, 290, 1.4);
    stadiumLightR.position.set(78, 76, 42);
    goalFlashLight = new THREE.PointLight(0xfacc15, 0, 95, 1.5);
    goalFlashLight.position.set(0, 12, 0);
    scene.add(stadiumLightL, stadiumLightR, goalFlashLight);

    // Textura compartida de sombra suave de contacto bajo cada botón
    contactShadowTex = buildContactShadowTexture();
    contactShadowMat = new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, depthWrite: false });

    // Mesa + superficie de juego
    const totalW = C.PITCH_W + C.MARGIN_X * 2;
    const totalH = C.PITCH_H + C.MARGIN_Y * 2;
    const tableGeo = new THREE.BoxGeometry(totalW, 4, totalH);
    const pitchTex = buildPitchTexture(activeTheme);
    tableSideMatRef = new THREE.MeshStandardMaterial({
      color: activeTheme ? activeTheme.tableSideHex : 0x0f1f40,
      roughness: 0.52,
    });
    tableTopMatRef = new THREE.MeshStandardMaterial({
      map: pitchTex,
      roughness: activeTheme ? activeTheme.topRoughness : 0.34,
      metalness: activeTheme ? activeTheme.topMetalness : 0.05,
    });
    currentThemeId = activeTheme ? activeTheme.id : "clasica";
    const tableMesh = new THREE.Mesh(tableGeo, [tableSideMatRef, tableSideMatRef, tableTopMatRef, tableSideMatRef, tableSideMatRef, tableSideMatRef]);
    tableMesh.position.y = -2;
    tableMesh.receiveShadow = true;
    scene.add(tableMesh);

    // Marco perimetral elevado 3D (madera barnizada / competición con esquineras metálicas)
    tableFrameGroup = buildTableFrame3D(activeTheme);
    scene.add(tableFrameGroup);

    // Overlay dinámico para zonas (4 dedos, área córner, pasillo penal)
    zoneOverlayCanvas = document.createElement("canvas");
    zoneOverlayCanvas.width = 1024;
    zoneOverlayCanvas.height = 640;
    zoneOverlayTex = new THREE.CanvasTexture(zoneOverlayCanvas);
    zoneOverlayMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(totalW, totalH),
      new THREE.MeshBasicMaterial({ map: zoneOverlayTex, transparent: true, depthWrite: false })
    );
    zoneOverlayMesh.rotation.x = -Math.PI / 2;
    zoneOverlayMesh.position.y = 0.06;
    scene.add(zoneOverlayMesh);

    // Arcos 3D
    goalMatsRefs.length = 0;
    lastAppliedGoalStyleKey = "";
    scene.add(buildGoal3D(-1));
    scene.add(buildGoal3D(1));

    // Pelota-botón 3D coleccionable con textura procedural y aura luminosa
    ballGroup = new THREE.Group();
    const visBallR = C.BALL_R * 1.12;
    const discGeo = new THREE.CylinderGeometry(visBallR * 0.94, visBallR, 0.52, 28);
    const discMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x334155, emissiveIntensity: 0.22, roughness: 0.24, metalness: 0.04 });
    ballDisc = new THREE.Mesh(discGeo, discMat);
    ballDisc.castShadow = true;
    ballDisc.renderOrder = 5;
    ballTopCap = new THREE.Mesh(
      new THREE.CircleGeometry(visBallR * 0.93, 28),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.24, metalness: 0.10 })
    );
    ballTopCap.rotation.x = -Math.PI / 2;
    ballTopCap.position.y = 0.27;
    ballTopCap.renderOrder = 6;
    ballDisc.add(ballTopCap);
    ballRimMesh = new THREE.Mesh(
      new THREE.TorusGeometry(visBallR * 0.98, 0.16, 10, 28),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.30, metalness: 0.42 })
    );
    ballRimMesh.rotation.x = Math.PI / 2;
    ballRimMesh.renderOrder = 6;
    ballDisc.add(ballRimMesh);
    ballCoreMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(visBallR * 0.30, visBallR * 0.30, 0.56, 16),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35 })
    );
    ballCoreMesh.visible = false;
    ballDisc.add(ballCoreMesh);
    ballAuraMesh = new THREE.Mesh(
      new THREE.RingGeometry(visBallR * 1.06, visBallR * 1.42, 28),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0, blending: THREE.NormalBlending, depthWrite: false })
    );
    ballAuraMesh.rotation.x = -Math.PI / 2;
    ballAuraMesh.position.y = 0.04;
    ballAuraMesh.renderOrder = 2;
    ballAuraMesh.visible = false;
    ballGroup.add(ballDisc, ballAuraMesh);
    scene.add(ballGroup);

    ballShadow = new THREE.Mesh(
      new THREE.CircleGeometry(visBallR * 1.25, 22),
      new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.55, depthWrite: false })
    );
    ballShadow.rotation.x = -Math.PI / 2;
    ballShadow.position.y = 0.05;
    scene.add(ballShadow);

    // Aro indicador en el césped debajo de la pelota (permite leer al instante posición y altura en vuelo)
    ballHalo = new THREE.Mesh(
      new THREE.RingGeometry(visBallR * 1.25, visBallR * 1.85, 28),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, side: THREE.DoubleSide, transparent: true, opacity: 0.45, depthWrite: false })
    );
    ballHalo.rotation.x = -Math.PI / 2;
    ballHalo.position.y = 0.07;
    ballHalo.visible = true;
    scene.add(ballHalo);

    // Línea vertical sutil desde la pelota hasta su sombra en el césped cuando está en el aire
    const stemGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0)]);
    ballHeightStem = new THREE.Line(
      stemGeo,
      new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.65, depthWrite: false })
    );
    ballHeightStem.visible = false;
    scene.add(ballHeightStem);

    // Estela 3D volumétrica tipo cinta luminosa con colores por vértice (reemplaza la línea de 1px!)
    const maxRibbonVerts = MAX_BALL_TRAIL * 2;
    const ribPos = new Float32Array(maxRibbonVerts * 3);
    const ribCol = new Float32Array(maxRibbonVerts * 3);
    const ribIdx = [];
    for (let i = 0; i < MAX_BALL_TRAIL - 1; i++) {
      const a = i * 2;
      ribIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const ribGeo = new THREE.BufferGeometry();
    ribGeo.setAttribute("position", new THREE.BufferAttribute(ribPos, 3));
    ribGeo.setAttribute("color", new THREE.BufferAttribute(ribCol, 3));
    ribGeo.setIndex(ribIdx);
    ribGeo.setDrawRange(0, 0);
    ballTrailRibbon = new THREE.Mesh(
      ribGeo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.64,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        depthWrite: false,
      })
    );
    ballTrailRibbon.renderOrder = 1;
    ballTrailRibbon.frustumCulled = false;
    scene.add(ballTrailRibbon);

    // Pool reutilizable de chispas sutiles de estela (sin tapar la pelota)
    trailSparkPool.length = 0;
    const spGeo = new THREE.SphereGeometry(0.20, 6, 6);
    for (let i = 0; i < MAX_TRAIL_SPARKS; i++) {
      const spMat = new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      const spMesh = new THREE.Mesh(spGeo, spMat);
      spMesh.renderOrder = 1;
      spMesh.visible = false;
      scene.add(spMesh);
      trailSparkPool.push({ mesh: spMesh, active: false, bornMs: 0, lifeMs: 380, vx: 0, vy: 0, vz: 0, sx: 0, sy: 0, sz: 0 });
    }

    // Proyección de la estela sobre el césped para dar profundidad 3D real en tiros elevados
    const gTrailPosArr = new Float32Array(MAX_BALL_TRAIL * 3);
    const gTrailGeo = new THREE.BufferGeometry();
    gTrailGeo.setAttribute("position", new THREE.BufferAttribute(gTrailPosArr, 3));
    gTrailGeo.setDrawRange(0, 0);
    ballGroundTrailLine = new THREE.Line(
      gTrailGeo,
      new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.32, depthWrite: false })
    );
    ballGroundTrailLine.frustumCulled = false;
    scene.add(ballGroundTrailLine);

    // Grupo de puntería 3D a RAS DE PISO (sale desde la base del botón sin paralaje vertical)
    aimGroup = new THREE.Group();
    const shaftGeo = new THREE.BoxGeometry(1, 0.14, 0.52);
    aimLine = new THREE.Mesh(shaftGeo, new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.92 }));
    aimCone = new THREE.Mesh(new THREE.ConeGeometry(1.18, 3.0, 16), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
    aimCone.rotation.z = -Math.PI / 2;
    aimRing = new THREE.Mesh(
      new THREE.RingGeometry(1, 1.45, 36),
      new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    aimRing.rotation.x = -Math.PI / 2;
    aimRing.position.y = 0.15;
    aimGroup.add(aimLine, aimCone, aimRing);
    aimGroup.visible = false;
    scene.add(aimGroup);

    return true;
  }

  function syncButtonMeshes(st) {
    _aliveIdsSet.clear();
    let shadowDirty = false;
    const skinKey = `${st.buttonSkin}:${texRevision.v}`;
    for (let i = 0; i < st.buttons.length; i++) {
      const btn = st.buttons[i];
      _aliveIdsSet.add(btn.id);
      const team = st.teams[btn.team];
      let rec = buttonMeshes.get(btn.id);

      if (!rec) {
        shadowDirty = true;
        // Altura 3D unificada 1:1 con la altura física de bloqueo (physics.getButtonBlockHeight)
        // + bisel/rampa inclinada proporcional a 'angulo_borde' (1..20)
        // para que la pelota nunca parezca atravesar un botón en vuelos rasos/medios!
        const hVis = BG.Physics.getButtonBlockHeight ? BG.Physics.getButtonBlockHeight(btn) : Math.max(1.10, btn.phys.heightZ * 1.68);
        const r = btn.r;
        const edgeScore = Number(btn.attrs && (btn.attrs.angulo_borde !== undefined ? btn.attrs.angulo_borde : btn.attrs.elevacion_tiro)) || 1;
        const slope01 = Math.max(0, Math.min(1, (edgeScore - 1) / 19));
        // angulo_borde=1 (pared vertical, ej. golero) -> topR=0.90*r; 10 -> 0.73*r; 20 -> 0.56*r
        const topR = r * (0.90 - slope01 * 0.34);
        const group = new THREE.Group();

        const gkCol3D = btn.isGK ? getGkColors3D(team) : null;
        const rawBaseHex = new THREE.Color(btn.isGK ? gkCol3D.hex : team.palette.primary).getHex();
        const bevelProfile = [
          new THREE.Vector2(r * 0.97, 0),
          new THREE.Vector2(r, hVis * 0.11), // filo inferior de ataque que entra debajo de la pelota
          new THREE.Vector2(r - (r - topR) * 0.36, hVis * 0.42),
          new THREE.Vector2(r - (r - topR) * 0.74, hVis * 0.76),
          new THREE.Vector2(topR * 1.03, hVis * 0.93), // arista superior del bisel
          new THREE.Vector2(topR, hVis),
        ];
        const sideGeo = new THREE.LatheGeometry(bevelProfile, 36);
        sideGeo.computeVertexNormals();
        const sideMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(rawBaseHex),
          roughness: btn.isGK ? 0.15 : 0.16,
          metalness: btn.isGK ? 0.34 : 0.16,
        });
        const sideMesh = new THREE.Mesh(sideGeo, sideMat);
        sideMesh.castShadow = true;
        sideMesh.receiveShadow = true;

        // Aro sutil oscuro en el filo exterior (separa visualmente el borde inferior r del aro de equipo)
        const baseEdgeMesh = new THREE.Mesh(
          new THREE.RingGeometry(r * 0.96, r * 1.02, 36),
          new THREE.MeshBasicMaterial({ color: 0x020617, side: THREE.DoubleSide, transparent: true, opacity: 0.48 })
        );
        baseEdgeMesh.rotation.x = -Math.PI / 2;
        baseEdgeMesh.position.y = 0.095;
        group.add(baseEdgeMesh);

        // Arista brillante en el hombro superior del bisel (hace resaltar el ángulo 3D incluso desde cámara superior)
        const bevelHighlightMesh = new THREE.Mesh(
          new THREE.RingGeometry(topR * 0.95, topR * 1.06, 36),
          new THREE.MeshBasicMaterial({
            color: btn.isGK ? gkCol3D.brightHex : new THREE.Color(team.palette.accent || "#ffffff"),
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.58,
          })
        );
        bevelHighlightMesh.rotation.x = -Math.PI / 2;
        bevelHighlightMesh.position.y = hVis + 0.015;
        group.add(bevelHighlightMesh);

        // Aro permanente en la base del botón (para el golero: halo GK exclusivo + aro del club por fuera)
        const teamRingMesh = new THREE.Mesh(
          new THREE.RingGeometry(btn.isGK ? r + 0.34 : r * 0.96, btn.isGK ? r + 0.80 : r + 0.56, 36),
          new THREE.MeshBasicMaterial({
            color: new THREE.Color(team.palette.accent || team.palette.primary),
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.90,
          })
        );
        teamRingMesh.rotation.x = -Math.PI / 2;
        teamRingMesh.position.y = 0.06;

        if (btn.isGK) {
          const gkHaloMesh = new THREE.Mesh(
            new THREE.RingGeometry(r * 0.96, r + 0.38, 36),
            new THREE.MeshBasicMaterial({
              color: gkCol3D.brightHex,
              side: THREE.DoubleSide,
              transparent: true,
              opacity: 0.98,
            })
          );
          gkHaloMesh.rotation.x = -Math.PI / 2;
          gkHaloMesh.position.y = 0.075;
          group.add(gkHaloMesh);
        }

        const capTex = buildButtonTopCanvasTexture(btn, team, st.buttonSkin, 256);
        const capMesh = new THREE.Mesh(
          new THREE.CircleGeometry(topR, 36),
          new THREE.MeshStandardMaterial({ map: capTex, roughness: 0.24, metalness: 0.05 })
        );
        capMesh.rotation.x = -Math.PI / 2;
        capMesh.position.y = hVis + 0.026;

        const ringMesh = new THREE.Mesh(
          new THREE.RingGeometry(r + (btn.isGK ? 0.84 : 0.62), r + (btn.isGK ? 1.44 : 1.25), 36),
          new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.92 })
        );
        ringMesh.rotation.x = -Math.PI / 2;
        ringMesh.position.y = 0.09;
        ringMesh.visible = false;

        // Pequeña tarjeta amarilla flotante si tiene amonestación (geometría y material compartidos)
        const cardMesh = new THREE.Mesh(sharedCardGeo, sharedCardMat);
        cardMesh.position.set(r * 0.72, hVis + 1.1, -r * 0.55);
        cardMesh.visible = false;

        // Sombra suave de contacto (AO) bajo cada botón para despegarlo visualmente del paño
        if (contactShadowMat) {
          const contactShadowMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(r * 2.68, r * 2.68),
            contactShadowMat
          );
          contactShadowMesh.rotation.x = -Math.PI / 2;
          contactShadowMesh.position.y = 0.024;
          group.add(contactShadowMesh);
        }

        const finishRimMesh = new THREE.Mesh(
          new THREE.TorusGeometry(r * 1.0, 0.24, 12, 36),
          new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.92, roughness: 0.14 })
        );
        finishRimMesh.rotation.x = Math.PI / 2;
        finishRimMesh.position.y = hVis * 0.15;
        finishRimMesh.visible = false;

        // Aro superior de gala ("crown collar") para acabados coleccionables bien visibles desde arriba
        const finishCrownMesh = new THREE.Mesh(
          new THREE.TorusGeometry(topR * 1.01, 0.22, 12, 36),
          new THREE.MeshStandardMaterial({ color: 0xfde047, metalness: 0.94, roughness: 0.12 })
        );
        finishCrownMesh.rotation.x = Math.PI / 2;
        finishCrownMesh.position.y = hVis + 0.015;
        finishCrownMesh.visible = false;

        group.add(sideMesh, teamRingMesh, capMesh, ringMesh, cardMesh, finishRimMesh, finishCrownMesh);
        scene.add(group);
        rec = { group, capMesh, sideMesh, teamRingMesh, ringMesh, cardMesh, finishRimMesh, finishCrownMesh, baseColorHex: rawBaseHex, skinKey, appliedFinishId: null, heightVisual: hVis };
        buttonMeshes.set(btn.id, rec);
      } else if (rec.skinKey !== skinKey) {
        const newTex = buildButtonTopCanvasTexture(btn, team, st.buttonSkin, 256);
        if (rec.capMesh.material.map) rec.capMesh.material.map.dispose();
        rec.capMesh.material.map = newTex;
        rec.capMesh.material.needsUpdate = true;
        rec.skinKey = skinKey;
      }

      if (rec && BG.TableThemes && typeof BG.TableThemes.getActiveButtonFinish === "function") {
        const userTeamIdx = st.mode === "2p"
          ? -1
          : (st.mode === "online" && st.onlineRoom ? st.onlineRoom.seat : (st.mode === "ai" ? (1 - st.aiTeam) : 0));
        const activeFin = BG.TableThemes.getActiveButtonFinish(st);
        const wantFin = (userTeamIdx === -1 || btn.team === userTeamIdx)
          ? activeFin
          : BG.TableThemes.BUTTON_FINISHES.finish_classic;
        if (wantFin && rec.appliedFinishId !== wantFin.id) {
          rec.appliedFinishId = wantFin.id;
          rec.sideMesh.material.roughness = wantFin.sideRoughness;
          rec.sideMesh.material.metalness = wantFin.sideMetalness;
          rec.sideMesh.material.emissive.setHex(wantFin.emissiveHex || 0x000000);
          rec.sideMesh.material.emissiveIntensity = wantFin.emissiveIntensity || 0;
          rec.sideMesh.material.color.setHex(rec.baseColorHex);
          if (wantFin.darkBevelMix) {
            rec.sideMesh.material.color.lerp(_tmpAimColor.setHex(0x0b1120), wantFin.darkBevelMix);
          }
          rec.capMesh.material.roughness = wantFin.capRoughness;
          rec.capMesh.material.metalness = wantFin.capMetalness;
          if (rec.finishRimMesh) {
            rec.finishRimMesh.visible = !!wantFin.rimVisible;
            if (wantFin.rimVisible) {
              rec.finishRimMesh.material.color.setHex(wantFin.rimHex || 0xfacc15);
              rec.finishRimMesh.material.metalness = wantFin.rimMetalness;
              rec.finishRimMesh.material.roughness = wantFin.rimRoughness;
            }
          }
          if (rec.finishCrownMesh) {
            rec.finishCrownMesh.visible = !!wantFin.crownVisible;
            if (wantFin.crownVisible) {
              rec.finishCrownMesh.material.color.setHex(wantFin.crownHex || wantFin.rimHex || 0xfde047);
              rec.finishCrownMesh.material.metalness = wantFin.crownMetalness || 0.92;
              rec.finishCrownMesh.material.roughness = wantFin.crownRoughness || 0.12;
            }
          }
        }
      }

      const wantVisible = !btn.expelled;
      if (rec.group.visible !== wantVisible) {
        rec.group.visible = wantVisible;
        shadowDirty = true;
      }
      if (wantVisible) {
        const px = btn.x - C.CENTER_X;
        const pz = btn.y - C.CENTER_Y;
        if (Math.abs(rec.group.position.x - px) > 0.005 || Math.abs(rec.group.position.z - pz) > 0.005) {
          rec.group.position.set(px, 0, pz);
          shadowDirty = true;
        }

        const isSel = st.selectedButtonId === btn.id;
        const isLocked = !st.forcedShooterId && st.throwInLockedBtnId[btn.team] === btn.id && st.currentTurn === btn.team && st.phase === "PLAYING";
        const isDrag = BG.Renderer.canDragInCurrentPhase(st, btn);
        rec.ringMesh.visible = isSel || isLocked || isDrag;
        if (isSel) rec.ringMesh.material.color.setHex(0xfacc15);
        else if (isLocked) rec.ringMesh.material.color.setHex(0xef4444);
        else if (isDrag) rec.ringMesh.material.color.setHex(0x38bdf8);

        rec.cardMesh.visible = btn.yellowCards > 0;
      }
    }

    // Limpiar y liberar memoria GPU de botones sobrantes si se inició un partido nuevo o hubo cambio
    for (const [id, rec] of buttonMeshes.entries()) {
      if (!_aliveIdsSet.has(id)) {
        scene.remove(rec.group);
        disposeGroup3D(rec.group);
        buttonMeshes.delete(id);
        shadowDirty = true;
      }
    }
    return shadowDirty;
  }

  function buildBenchSignTexture(team, benchCount) {
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 64;
    const ctx = cv.getContext("2d");
    const pal = team.palette || { primary: "#38bdf8", accent: "#7dd3fc", secondary: "#f8fafc" };

    // Fondo oscuro metálico del cartel del banco
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, cv.width, cv.height);

    // Franja superior e inferior con el color del equipo
    ctx.fillStyle = pal.primary;
    ctx.fillRect(0, 0, cv.width, 7);
    ctx.fillRect(0, cv.height - 5, cv.width, 5);

    // Pastilla lateral de color
    ctx.fillStyle = pal.primary;
    ctx.fillRect(10, 14, 10, 36);

    // Nombre del club + cantidad de suplentes
    ctx.fillStyle = "#f8fafc";
    ctx.font = "800 24px Outfit, Inter, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const teamLabel = String(team.name || "Equipo").slice(0, 18).toUpperCase();
    ctx.fillText(teamLabel, 30, 33);

    // Insignia derecha: SUPLENTES y cambios usados
    const used = team.subsUsed || 0;
    const maxS = team.maxSubs || 3;
    const rightTxt = `BANCO (${benchCount}) • ${used}/${maxS} CAMBIOS`;
    ctx.fillStyle = pal.accent || "#7dd3fc";
    ctx.font = "700 17px Inter, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(rightTxt, cv.width - 14, 34);

    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 2;
    return tex;
  }

  function disposeGroup3D(grp) {
    if (!grp) return;
    const geos = new Set();
    const mats = new Set();
    const texs = new Set();
    grp.traverse((obj) => {
      if (obj.geometry && obj.geometry !== sharedCardGeo) geos.add(obj.geometry);
      if (obj.material) {
        if (Array.isArray(obj.material)) {
          for (let i = 0; i < obj.material.length; i++) {
            const m = obj.material[i];
            if (m && m !== sharedCardMat) {
              mats.add(m);
              if (m.map) texs.add(m.map);
            }
          }
        } else if (obj.material !== sharedCardMat) {
          mats.add(obj.material);
          if (obj.material.map) texs.add(obj.material.map);
        }
      }
    });
    geos.forEach((g) => g.dispose());
    texs.forEach((t) => t.dispose());
    mats.forEach((m) => m.dispose());
  }

  /**
   * Dibuja los 2 bancos de suplentes 3D detrás de la banda superior de la mesa,
   * con los botones reales/ficticios esperando entrar (se actualiza solo cuando hay un cambio o cambia el lado/aspecto).
   */
  function syncBench3D(st) {
    if (!scene || !st || !Array.isArray(st.teams) || st.teams.length < 2) return;
    const keyParts = [
      st.buttonSkin,
      texRevision.v,
      st.teamSides[0],
      st.teamSides[1],
      ...st.teams.map((t) => `${t.name}:${t.subsUsed || 0}:${(t.bench || []).map((p) => p.playerKey || p.name).join(",")}`),
    ];
    const benchKey = keyParts.join("|");
    if (benchKey === lastBenchKey && benchGroup) return;
    lastBenchKey = benchKey;

    if (benchGroup) {
      scene.remove(benchGroup);
      disposeGroup3D(benchGroup);
      benchGroup = null;
    }

    benchGroup = new THREE.Group();
    const halfH = C.PITCH_H * 0.5 + C.MARGIN_Y;
    const benchW = 74;
    const benchD = 10.0;
    const benchZ = -halfH - 5.6 - benchD * 0.5; // Detrás del nuevo marco perimetral elevado de madera

    st.teams.forEach((team, tIdx) => {
      const side = st.teamSides[tIdx]; // -1 izquierda, +1 derecha
      const centerX = side === -1 ? -44 : 44;
      const pal = team.palette || { primary: "#38bdf8", accent: "#7dd3fc" };
      const subs = Array.isArray(team.bench) ? team.bench : [];

      const dugout = new THREE.Group();
      dugout.position.set(centerX, 0, benchZ);

      // 1. Plataforma del banco
      const baseMesh = new THREE.Mesh(
        new THREE.BoxGeometry(benchW, 1.8, benchD),
        new THREE.MeshStandardMaterial({ color: 0x162238, roughness: 0.6, metalness: 0.12 })
      );
      baseMesh.position.y = -1.1;
      baseMesh.receiveShadow = true;
      dugout.add(baseMesh);

      // 2. Borde frontal iluminado con el color del equipo
      const trimMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(pal.primary), roughness: 0.35, metalness: 0.15 });
      const trimMesh = new THREE.Mesh(new THREE.BoxGeometry(benchW, 0.5, 0.75), trimMat);
      trimMesh.position.set(0, -0.05, benchD * 0.5 - 0.35);
      dugout.add(trimMesh);

      // 3. Respaldo y cartel superior del club
      const backMesh = new THREE.Mesh(
        new THREE.BoxGeometry(benchW, 4.4, 0.65),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.15 })
      );
      backMesh.position.set(0, 2.0, -benchD * 0.5 + 0.35);
      dugout.add(backMesh);

      const signTex = buildBenchSignTexture(team, subs.length);
      const signMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(benchW - 1.2, 2.9),
        new THREE.MeshBasicMaterial({ map: signTex })
      );
      signMesh.position.set(0, 2.55, -benchD * 0.5 + 0.72);
      dugout.add(signMesh);

      // 4. Techito liviano translúcido estilo estadio + postes laterales
      const roofMesh = new THREE.Mesh(
        new THREE.BoxGeometry(benchW, 0.2, 3.6),
        new THREE.MeshStandardMaterial({ color: 0x93c5fd, roughness: 0.18, metalness: 0.1, transparent: true, opacity: 0.18 })
      );
      roofMesh.position.set(0, 4.25, -benchD * 0.5 + 1.9);
      roofMesh.rotation.x = 0.14;
      dugout.add(roofMesh);

      [-benchW * 0.48, 0, benchW * 0.48].forEach((px) => {
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.18, 0.18, 4.2, 8),
          new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.55 })
        );
        post.position.set(px, 2.0, -benchD * 0.5 + 0.75);
        dugout.add(post);
      });

      // 5. Botones suplentes sentados en fila ordenados (se actualizan en vivo al hacer cambios)
      const visibleSubs = subs.slice(0, 12);
      const count = visibleSubs.length;
      if (count > 0) {
        const usableW = benchW - 6.5;
        const step = count > 1 ? Math.min(6.4, usableW / (count - 1)) : 0;
        const startX = -((count - 1) * step) * 0.5;
        const scaleFit = count > 10 ? 0.76 : count > 8 ? 0.84 : 0.90;

        visibleSubs.forEach((sub, idx) => {
          const r = (sub.phys ? sub.phys.radius : 2.1) * scaleFit;
          const hVis = Math.max(0.75, (sub.phys ? sub.phys.heightZ : 0.95) * 1.95 * scaleFit);
          const bx = startX + idx * step;
          const bz = 1.25;

          const subGrp = new THREE.Group();
          subGrp.position.set(bx, -0.2, bz);

          const sideMesh = new THREE.Mesh(
            new THREE.CylinderGeometry(r * 0.90, r, hVis, 18, 1, false),
            new THREE.MeshStandardMaterial({ color: new THREE.Color(pal.primary), roughness: 0.3, metalness: 0.08 })
          );
          sideMesh.position.y = hVis * 0.5;
          subGrp.add(sideMesh);

          const capTex = buildButtonTopCanvasTexture(sub, team, st.buttonSkin, 128);
          const capMesh = new THREE.Mesh(
            new THREE.CircleGeometry(r * 0.90, 18),
            new THREE.MeshStandardMaterial({ map: capTex, roughness: 0.28, metalness: 0.05 })
          );
          capMesh.rotation.x = -Math.PI / 2;
          capMesh.position.y = hVis + 0.02;
          subGrp.add(capMesh);

          dugout.add(subGrp);
        });
      }

      benchGroup.add(dugout);
    });

    scene.add(benchGroup);
  }

  function updateZoneOverlay3D(st) {
    if (!zoneOverlayCanvas || !zoneOverlayTex || !zoneOverlayMesh) return;
    if (!ZONE_OVERLAY_PHASES.has(st.phase)) {
      zoneOverlayMesh.visible = false;
      lastZoneKey = "NONE";
      return;
    }
    zoneOverlayMesh.visible = true;
    const sc = st.setupContext;
    const zoneKey = `${st.phase}|${sc ? sc.defSide : ""}|${sc ? sc.allowAttackersInBox : ""}|${sc ? !!sc.allowBallDrag : ""}|${Math.round(st.ball.x * 2)}|${Math.round(st.ball.y * 2)}`;
    if (zoneKey === lastZoneKey) return; // Evitar subir textura 1024x640 a la GPU cuando no cambió nada
    lastZoneKey = zoneKey;

    const ctx = zoneOverlayCanvas.getContext("2d");
    const w = zoneOverlayCanvas.width;
    const h = zoneOverlayCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const totalW = C.PITCH_W + C.MARGIN_X * 2;
    const totalH = C.PITCH_H + C.MARGIN_Y * 2;
    const sx = w / totalW;
    const sy = h / totalH;
    const tx = (wx) => (wx + C.MARGIN_X) * sx;
    const ty = (wy) => (wy + C.MARGIN_Y) * sy;

    if (
      (st.phase === "PENALTY_SHOOTER_PLACE" ||
        st.phase === "PENALTY_GK_PLACE" ||
        st.phase === "PENALTY_ATT_PLACE" ||
        st.phase === "SHOOTOUT_SHOOTER_PLACE" ||
        st.phase === "SHOOTOUT_GK_PLACE") &&
      st.setupContext
    ) {
      const defSide = st.setupContext.defSide;
      const x1 = defSide === -1 ? tx(0) : tx(C.CENTER_X);
      ctx.fillStyle = "rgba(250, 204, 21, 0.16)";
      ctx.fillRect(x1, ty(C.GOAL_Y1 - 6), C.CENTER_X * sx, (C.GOAL_W + 12) * sy);
    }

    if ((st.phase === "CORNER_ATT_PLACE" || st.phase === "CORNER_DEF_PLACE") && st.setupContext) {
      const defSide = st.setupContext.defSide;
      const rx = defSide === -1 ? tx(0) : tx(C.PITCH_W - C.PEN_W);
      ctx.fillStyle = st.setupContext.allowAttackersInBox ? "rgba(16, 185, 129, 0.22)" : "rgba(239, 68, 68, 0.22)";
      ctx.fillRect(rx, ty(C.PEN_Y1), C.PEN_W * sx, (C.PEN_Y2 - C.PEN_Y1) * sy);
      if (st.phase === "CORNER_DEF_PLACE") {
        ctx.setLineDash([8, 8]);
        ctx.strokeStyle = "rgba(251, 191, 36, 0.9)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(tx(st.ball.x), ty(st.ball.y), (4 * C.DEDO_CM + C.BALL_R) * sx, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    if ((st.phase === "GOAL_KICK_DEF_PLACE" || st.phase === "GOAL_KICK_OPP_PLACE") && st.setupContext) {
      const defSide = st.setupContext.defSide;
      const isGkSave = !!st.setupContext.isGkSave;
      const rx = defSide === -1 ? tx(0) : tx(C.PITCH_W - C.PEN_W);
      if (st.phase === "GOAL_KICK_DEF_PLACE") {
        ctx.fillStyle = "rgba(56, 189, 248, 0.22)";
        ctx.fillRect(rx, ty(C.PEN_Y1), C.PEN_W * sx, (C.PEN_Y2 - C.PEN_Y1) * sy);
        // Área rival en rojo (prohibida para el equipo que saca de arco)
        const oppSide = -defSide;
        const orx = oppSide === -1 ? tx(0) : tx(C.PITCH_W - C.PEN_W);
        ctx.fillStyle = "rgba(239, 68, 68, 0.20)";
        ctx.fillRect(orx, ty(C.PEN_Y1), C.PEN_W * sx, (C.PEN_Y2 - C.PEN_Y1) * sy);
      } else if (isGkSave) {
        // En saque de golero tras atajada, TODA la mitad de cancha del sacador está prohibida para el rival
        const hx = defSide === -1 ? tx(0) : tx(C.CENTER_X);
        ctx.fillStyle = "rgba(239, 68, 68, 0.18)";
        ctx.fillRect(hx, ty(0), C.CENTER_X * sx, C.PITCH_H * sy);
      } else {
        ctx.fillStyle = "rgba(239, 68, 68, 0.18)";
        ctx.fillRect(rx, ty(C.PEN_Y1), C.PEN_W * sx, (C.PEN_Y2 - C.PEN_Y1) * sy);
      }
      if (!isGkSave) {
        ctx.setLineDash([8, 8]);
        ctx.strokeStyle = "rgba(251, 191, 36, 0.9)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(tx(st.ball.x), ty(st.ball.y), (4 * C.DEDO_CM + C.BALL_R) * sx, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    if (st.phase === "FK_OWN_SELECT" || st.phase === "FK_OWN_DEF_ONE" || st.phase === "FK_RIVAL_DEF_PLACE") {
      ctx.setLineDash([8, 8]);
      ctx.strokeStyle = "rgba(251, 191, 36, 0.9)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(tx(st.ball.x), ty(st.ball.y), (4 * C.DEDO_CM + C.BALL_R) * sx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (
      st.phase === "CORNER_PICK_TAKER" ||
      st.phase === "THROW_IN_PICK" ||
      st.phase === "FK_RIVAL_SHOOTER" ||
      st.phase === "FK_OWN_SELECT" ||
      st.phase === "KICKOFF_PICK_TAKER" ||
      st.phase === "PENALTY_SHOOTER_PLACE"
    ) {
      const ringRad = (st.phase === "CORNER_PICK_TAKER" || st.phase === "THROW_IN_PICK") ? 13 : 14;
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.92)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(tx(st.ball.x), ty(st.ball.y), ringRad * sx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (st.phase === "GOAL_KICK_DEF_PLACE" || (st.setupContext && st.setupContext.allowBallDrag)) {
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = "rgba(250, 204, 21, 0.95)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(tx(st.ball.x), ty(st.ball.y), 3.1 * sx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    zoneOverlayTex.needsUpdate = true;
  }

  /**
   * Calcula la distancia exacta de cámara 3D para que las 4 esquinas de la mesa
   * (incluidos los córners inferiores y sus márgenes verdes externos) queden 100% visibles
   * sin recorte en cualquier relación de aspecto (normal o pantalla completa).
   */
  function computeFittedTableCamera(aspect) {
    const aspKey = Math.round(aspect * 100);
    if (cachedFitCamera && cachedFitAspectKey === aspKey) {
      return cachedFitCamera;
    }
    const halfW = C.PITCH_W * 0.5 + C.MARGIN_X + 4.8;
    const halfH = C.PITCH_H * 0.5 + C.MARGIN_Y + 4.8;
    const benchTopZ = -halfH - 12.2; // Incluye visualmente los bancos de suplentes detrás de la banda superior
    const targetZ = 5.5; // Equilibra la perspectiva superior e inferior para maximizar el tamaño de la cancha en el canvas
    const tiltRad = (58 * Math.PI) / 180;
    const sinT = Math.sin(tiltRad);
    const cosT = Math.cos(tiltRad);
    const tanHalfFov = Math.tan(((camera ? camera.fov : 36) * Math.PI) / 360);
    const corners = [
      [-halfW, benchTopZ],
      [halfW, benchTopZ],
      [-halfW, halfH],
      [halfW, halfH],
    ];

    let bestD = 260;
    for (let D = 135; D <= 360; D += 2) {
      const cy = D * sinT;
      const cz = targetZ + D * cosT;
      let ok = true;
      for (let i = 0; i < 4; i++) {
        const dx = corners[i][0];
        const dy = -cy;
        const dz = corners[i][1] - cz;
        const vz = dy * (-sinT) + dz * (-cosT);
        if (vz <= 1) { ok = false; break; }
        const vy = dy * cosT + dz * (-sinT);
        const ndcY = Math.abs(vy / (vz * tanHalfFov));
        const ndcX = Math.abs(dx / (vz * tanHalfFov * Math.max(0.6, aspect)));
        if (ndcX > 0.96 || ndcY > 0.95) {
          ok = false;
          break;
        }
      }
      if (ok) {
        bestD = D;
        break;
      }
    }
    cachedFitAspectKey = aspKey;
    cachedFitCamera = {
      pos: new THREE.Vector3(0, bestD * sinT, targetZ + bestD * cosT),
      target: new THREE.Vector3(0, 0, targetZ),
    };
    return cachedFitCamera;
  }

  function updateCamera(st, interaction) {
    const fitted = computeFittedTableCamera(camera ? camera.aspect : 1.6);
    const desiredPos = fitted.pos;
    const desiredTarget = fitted.target;
    const targetFov = 36;

    // Transición suave de FOV hacia 36° estándar de 3D Mesa
    let fovMoving = false;
    if (camera && Math.abs(camera.fov - targetFov) > 0.08) {
      camera.fov += (targetFov - camera.fov) * 0.18;
      camera.updateProjectionMatrix();
      fovMoving = true;
    } else if (camera && camera.fov !== targetFov) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }

    if (!Number.isFinite(camPosCurrent.x) || !Number.isFinite(camPosCurrent.y) || !Number.isFinite(camPosCurrent.z)) {
      camPosCurrent.copy(desiredPos);
    }
    if (!Number.isFinite(camTargetCurrent.x) || !Number.isFinite(camTargetCurrent.y) || !Number.isFinite(camTargetCurrent.z)) {
      camTargetCurrent.copy(desiredTarget);
    }
    const distPos = camPosCurrent.distanceTo(desiredPos);
    const distTgt = camTargetCurrent.distanceTo(desiredTarget);
    camTransitionActive = distPos > 0.25 || distTgt > 0.15 || fovMoving;
    if (distPos > 0.25 || distTgt > 0.15) {
      camPosCurrent.lerp(desiredPos, 0.16);
      camTargetCurrent.lerp(desiredTarget, 0.18);
    } else {
      camPosCurrent.copy(desiredPos);
      camTargetCurrent.copy(desiredTarget);
    }
    camera.position.copy(camPosCurrent);
    camera.lookAt(camTargetCurrent);
  }

  function updateAim3D(st, interaction) {
    if (!aimGroup) return;
    if (!interaction || !interaction.aiming || st.phase !== "PLAYING" || interaction.aimPower01 < 0.04) {
      aimGroup.visible = false;
      return;
    }
    const btn = st.buttons.find((b) => b.id === interaction.aimButtonId);
    if (!btn) { aimGroup.visible = false; return; }

    aimGroup.visible = true;
    const p3 = worldTo3D(btn.x, btn.y);
    const power = interaction.aimPower01;
    _tmpAimColor.setHSL((1 - power) / 3, 0.90, 0.55);
    const col = _tmpAimColor;

    if (st.showAimArrow) {
      aimLine.visible = true;
      aimCone.visible = true;
      aimRing.visible = false;

      // La flecha parte directamente desde la BASE del botón a ras de mesa (y=0.18) para eliminar paralaje 3D
      const ang = Math.atan2(interaction.aimDirY, interaction.aimDirX);
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const len = 14 + power * 36;
      const shaftLen = Math.max(2, len - 1.4);
      const ex = p3.x + cosA * len;
      const ez = p3.z + sinA * len;
      const baseY = 0.16;

      aimLine.scale.set(shaftLen, 1, 1);
      aimLine.position.set(p3.x + cosA * (shaftLen * 0.5), baseY, p3.z + sinA * (shaftLen * 0.5));
      aimLine.rotation.set(0, -ang, 0);
      aimLine.material.color.copy(col);

      aimCone.position.set(ex, baseY + 0.08, ez);
      aimCone.rotation.set(0, -ang, -Math.PI / 2);
      aimCone.material.color.copy(col);
    } else {
      aimLine.visible = false;
      aimCone.visible = false;
      aimRing.visible = true;
      aimRing.position.set(p3.x, 0.16, p3.z);
      const scaleR = btn.r + 1.0 + power * 4.2;
      aimRing.scale.set(scaleR, scaleR, 1);
      aimRing.material.color.copy(col);
    }
  }

  function renderFrame3D(canvas, st, interaction) {
    if (contextLost || runtimeFailed || !ensureScene(canvas) || !st) return null;
    const gl = renderer && typeof renderer.getContext === "function" ? renderer.getContext() : null;
    if (gl && typeof gl.isContextLost === "function" && gl.isContextLost()) {
      if (!contextLost) {
        contextLost = true;
        window.dispatchEvent(new CustomEvent("boton3d:context", { detail: { lost: true } }));
      }
      return null;
    }

    const totalW = C.PITCH_W + C.MARGIN_X * 2;
    const totalH = C.PITCH_H + C.MARGIN_Y * 2;
    const shell = canvas.parentElement;
    const isFs = !!(shell && shell.closest && shell.closest(".game-fullscreen"));
    const fitToShell = !!(shell && (isFs || document.body.classList.contains("match-active")) && shell.clientHeight > 140);
    const nowTs = performance.now();
    if (layoutDirty || fitToShell !== lastShellFs || lastCanvasW === 0) {
      layoutDirty = false;
      lastShellFs = fitToShell;
      lastLayoutCheckTs = nowTs;
      let cssW, cssH;
      if (fitToShell && shell) {
        cssW = Math.max(320, Math.floor(shell.clientWidth));
        cssH = Math.max(200, Math.floor(shell.clientHeight));
        if (canvas.style.width !== cssW + "px") canvas.style.width = cssW + "px";
        if (canvas.style.height !== cssH + "px") canvas.style.height = cssH + "px";
      } else {
        const rect = shell ? shell.getBoundingClientRect() : canvas.getBoundingClientRect();
        cssW = Math.max(320, Math.floor(rect.width || 960));
        cssH = Math.round(cssW * (totalH / totalW));
        if (canvas.style.width !== "100%") canvas.style.width = "100%";
        if (canvas.style.height !== cssH + "px") canvas.style.height = cssH + "px";
      }
      if (!Number.isFinite(cssW) || cssW < 16) cssW = 960;
      if (!Number.isFinite(cssH) || cssH < 16) cssH = 600;

      if (cssW !== lastCanvasW || cssH !== lastCanvasH) {
        lastCanvasW = cssW;
        lastCanvasH = cssH;
        renderer.setSize(cssW, cssH, false);
        camera.aspect = cssW / cssH;
        camera.updateProjectionMatrix();
      }
    }

    let shadowDirty = syncButtonMeshes(st);
    syncGoalStyle3D(st);
    syncPitchFx3D();
    updateGoalFx3D(st);
    syncBench3D(st);
    updateZoneOverlay3D(st);

    // Actualizar pelota-botón 3D coleccionable (textura procedural + aura luminosa)
    const activeBallSkin = (BG.TableThemes && typeof BG.TableThemes.getActiveBallSkin === "function")
      ? BG.TableThemes.getActiveBallSkin(st)
      : null;
    if (activeBallSkin && ballDisc) {
      if (activeBallSkin.id !== lastAppliedBallSkinId) {
        lastAppliedBallSkinId = activeBallSkin.id;
        ballDisc.material.color.setHex(activeBallSkin.topHex);
        ballDisc.material.emissive.setHex(activeBallSkin.emissiveHex);
        ballDisc.material.emissiveIntensity = activeBallSkin.emissiveIntensity;
        ballDisc.material.roughness = activeBallSkin.roughness;
        ballDisc.material.metalness = activeBallSkin.metalness;
        if (ballRimMesh) ballRimMesh.material.color.setHex(activeBallSkin.rimHex);
        if (ballCoreMesh) ballCoreMesh.material.color.setHex(activeBallSkin.coreHex);
        if (ballTopCap) {
          if (ballTopTex) ballTopTex.dispose();
          ballTopTex = buildBallTopTexture(activeBallSkin);
          ballTopCap.material.map = ballTopTex;
          ballTopCap.material.color.setHex(0xffffff);
          ballTopCap.material.roughness = activeBallSkin.roughness;
          ballTopCap.material.metalness = Math.min(0.6, activeBallSkin.metalness * 0.7);
          ballTopCap.material.needsUpdate = true;
        }
        if (ballAuraMesh) {
          const showAura = (activeBallSkin.auraOpacity || 0) > 0.05;
          ballAuraMesh.visible = showAura;
          if (showAura) {
            ballAuraMesh.material.color.setHex(activeBallSkin.auraHex || 0xfacc15);
            ballAuraMesh.material.opacity = activeBallSkin.auraOpacity;
          }
        }
      }
      if (ballAuraMesh && ballAuraMesh.visible) {
        const pulse = 1.0 + Math.sin(nowTs * 0.005) * 0.08;
        ballAuraMesh.scale.set(pulse, pulse, 1);
        ballAuraMesh.material.opacity = Math.min(0.32, (activeBallSkin.auraOpacity || 0.24) * (0.82 + 0.18 * Math.sin(nowTs * 0.006)));
      }
    }
    const safeBx = Number.isFinite(st.ball.x) ? st.ball.x : C.CENTER_X;
    const safeBy = Number.isFinite(st.ball.y) ? st.ball.y : C.CENTER_Y;
    const safeBz = Number.isFinite(st.ball.z) ? st.ball.z : 0;
    const bp = worldTo3D(safeBx, safeBy);
    const ballY = Math.max(0.24, safeBz + 0.24);
    ballGroup.position.set(bp.x, ballY, bp.z);
    if (st.ball.edgeRollTimer > 0) {
      // Rodando sobre su borde (inclinada 90°)
      ballDisc.rotation.set(Math.PI / 2, -(st.ball.edgeRollAngle || 0), st.ball.spinPhase * 2);
      ballGroup.position.y = Math.max(C.BALL_R, ballY);
    } else {
      ballDisc.rotation.set(0, st.ball.spinPhase * 0.5, 0);
    }
    ballShadow.position.set(bp.x, 0.05, bp.z);
    const shScale = Math.max(0.65, 1.0 - st.ball.z * 0.022);
    ballShadow.scale.set(shScale, shScale, 1);
    ballShadow.material.opacity = Math.max(0.26, 0.46 - st.ball.z * 0.015);

    if (Math.abs(bp.x - lastBallShX) > 0.04 || Math.abs(ballY - lastBallShY) > 0.04 || Math.abs(bp.z - lastBallShZ) > 0.04) {
      lastBallShX = bp.x;
      lastBallShY = ballY;
      lastBallShZ = bp.z;
      shadowDirty = true;
    }

    const ballSpeed = Math.hypot(st.ball.vx || 0, st.ball.vy || 0);
    const isAirborne = st.ball.z > 0.55;
    const isOverBarNow = st.ball.z > C.GOAL_CROSSBAR_Z || !!(st.tracker && st.tracker.overCrossbar);

    if (ballHalo) {
      ballHalo.visible = true;
      ballHalo.position.set(bp.x, 0.07, bp.z);
      const haloScale = isAirborne ? 1.0 + Math.min(0.65, st.ball.z * 0.06) : 0.92;
      ballHalo.scale.set(haloScale, haloScale, 1);
      if (isOverBarNow) {
        ballHalo.material.color.setHex(0xfb923c); // Naranja: por encima del travesaño
        ballHalo.material.opacity = 0.54;
      } else if (isAirborne) {
        ballHalo.material.color.setHex(0xfde047); // Dorado: pelota en el aire
        ballHalo.material.opacity = 0.42;
      } else {
        ballHalo.material.color.setHex(0xe0f2fe);
        ballHalo.material.opacity = 0.22;
      }
    }

    if (ballHeightStem) {
      if (isAirborne) {
        ballHeightStem.visible = true;
        ballHeightStem.position.set(bp.x, 0.06, bp.z);
        ballHeightStem.scale.set(1, Math.max(0.1, ballY - 0.06), 1);
        ballHeightStem.material.color.setHex(isOverBarNow ? 0xfb923c : 0xfde047);
      } else {
        ballHeightStem.visible = false;
      }
    }

    // Animar banderines de córner y halo del trofeo suavemente
    if (pitchFlagMeshes.length > 0) {
      const wTime = nowTs * 0.0042;
      for (let i = 0; i < pitchFlagMeshes.length; i++) {
        pitchFlagMeshes[i].rotation.y = Math.sin(wTime + i * 1.1) * 0.22;
      }
    }
    if (trophyHaloMesh) {
      trophyHaloMesh.rotation.z = nowTs * 0.0012;
      const thScale = 1 + Math.sin(nowTs * 0.004) * 0.08;
      trophyHaloMesh.scale.set(thScale, thScale, 1);
    }

    // Actualizar estela 3D volumétrica (ribbon) + chispas + sombra en el césped
    if (ballTrailRibbon && ballGroundTrailLine) {
      const shotNum = st.shotCount || 0;
      if (shotNum !== lastTrailShotCount || (st.phase !== "RESOLVING" && ballSpeed < 2 && st.ball.z < 0.1)) {
        if (shotNum !== lastTrailShotCount) {
          lastTrailShotCount = shotNum;
          ballTrailPts.length = 0;
        } else if (ballTrailPts.length > 0) {
          ballTrailPts.length = 0;
        }
      }
      const tSkin = (BG.TableThemes && typeof BG.TableThemes.getActiveTrailSkin === "function")
        ? BG.TableThemes.getActiveTrailSkin(st)
        : { lowHex: 0xe0f2fe, airHex: 0xfde047, overHex: 0xfb923c, opacity: 0.72, width: 0.85, sparkHex: 0xe0f2fe, sparkCount: 0 };

      if (st.phase === "RESOLVING" && (ballSpeed > 4 || st.ball.z > 0.25)) {
        const prevPt = ballTrailPts[ballTrailPts.length - 1];
        if (!prevPt || Math.hypot(bp.x - prevPt.x, ballY - prevPt.y, bp.z - prevPt.z) > 0.9) {
          ballTrailPts.push({ x: bp.x, y: ballY, z: bp.z });
          if (ballTrailPts.length > MAX_BALL_TRAIL) ballTrailPts.shift();
        }
        const wantSparks = tSkin.sparkCount || 0;
        if (wantSparks > 0 && ballSpeed > 6 && nowTs - lastSparkSpawnMs > 56) {
          lastSparkSpawnMs = nowTs;
          const spCol = tSkin.rainbow ? null : (tSkin.sparkHex || activeBallSkin?.auraHex || 0xfde047);
          const dirX = (st.ball.vx || 0) / (ballSpeed || 1);
          const dirZ = (st.ball.vy || 0) / (ballSpeed || 1);
          let spawned = 0;
          for (let i = 0; i < trailSparkPool.length && spawned < wantSparks; i++) {
            const sp = trailSparkPool[i];
            if (!sp.active) {
              sp.active = true;
              sp.bornMs = nowTs;
              sp.lifeMs = 280 + Math.random() * 140;
              sp.sx = bp.x - dirX * 1.4 + (Math.random() - 0.5) * 0.8;
              sp.sy = ballY + (Math.random() - 0.5) * 0.4;
              sp.sz = bp.z - dirZ * 1.4 + (Math.random() - 0.5) * 0.8;
              sp.vx = (Math.random() - 0.5) * 4;
              sp.vy = 1.8 + Math.random() * 3.5;
              sp.vz = (Math.random() - 0.5) * 4;
              sp.mesh.position.set(sp.sx, sp.sy, sp.sz);
              sp.mesh.scale.set(0.85, 0.85, 0.85);
              sp.mesh.material.color.setHex(spCol !== null ? spCol : [0x38bdf8, 0xe879f9, 0x34d399, 0xfacc15][(i + (nowTs | 0)) % 4]);
              sp.mesh.material.opacity = 0.62;
              sp.mesh.visible = true;
              spawned++;
            }
          }
        }
      }

      // Actualizar pool de chispas activas
      activeTrailSparksCount = 0;
      for (let i = 0; i < trailSparkPool.length; i++) {
        const sp = trailSparkPool[i];
        if (!sp.active) continue;
        const age = nowTs - sp.bornMs;
        if (age >= sp.lifeMs) {
          sp.active = false;
          sp.mesh.visible = false;
          continue;
        }
        activeTrailSparksCount++;
        const t = age / sp.lifeMs;
        const ts = age / 1000;
        sp.mesh.position.set(sp.sx + sp.vx * ts, Math.max(0.15, sp.sy + sp.vy * ts - 4.0 * ts * ts), sp.sz + sp.vz * ts);
        const sc = Math.max(0.12, 0.85 * (1 - t));
        sp.mesh.scale.set(sc, sc, sc);
        sp.mesh.material.opacity = (1 - t) * 0.58;
      }

      const nPts = ballTrailPts.length;
      if (nPts >= 2) {
        const pAttr = ballTrailRibbon.geometry.attributes.position;
        const cAttr = ballTrailRibbon.geometry.attributes.color;
        const gAttr = ballGroundTrailLine.geometry.attributes.position;
        let maxTrailY = 0;
        for (let i = 0; i < nPts; i++) if (ballTrailPts[i].y > maxTrailY) maxTrailY = ballTrailPts[i].y;

        const baseHex = (isOverBarNow || maxTrailY > C.GOAL_CROSSBAR_Z)
          ? tSkin.overHex
          : maxTrailY > 2.2
            ? tSkin.airHex
            : tSkin.lowHex;
        const halfBaseW = (tSkin.width || 0.55) * (maxTrailY > 1.8 ? 1.1 : 1.0);

        for (let i = 0; i < nPts; i++) {
          const pt = ballTrailPts[i];
          const prev = ballTrailPts[Math.max(0, i - 1)];
          const next = ballTrailPts[Math.min(nPts - 1, i + 1)];
          let tx = next.x - prev.x;
          let tz = next.z - prev.z;
          const tl = Math.hypot(tx, tz) || 1;
          tx /= tl; tz /= tl;
          const nx = -tz;
          const nz = tx;
          const frac = i / (nPts - 1); // 0 = cola, 1 = pelota
          // Afinar la punta junto a la pelota para que la cinta salga detrás sin taparla
          let w = halfBaseW * Math.pow(frac, 0.72);
          if (i === nPts - 1) w *= 0.35;
          const vIdx = i * 2;
          pAttr.setXYZ(vIdx, pt.x + nx * w, pt.y - 0.10 + w * 0.08, pt.z + nz * w);
          pAttr.setXYZ(vIdx + 1, pt.x - nx * w, pt.y - 0.10 - w * 0.08, pt.z - nz * w);

          if (tSkin.rainbow) {
            _tmpTrailColor.setHSL((frac * 0.85 + nowTs * 0.001) % 1, 0.92, 0.54);
          } else {
            _tmpTrailColor.setHex(baseHex);
          }
          const fade = Math.pow(frac, 0.95) * (i === nPts - 1 ? 0.55 : 0.82);
          cAttr.setXYZ(vIdx, _tmpTrailColor.r * fade, _tmpTrailColor.g * fade, _tmpTrailColor.b * fade);
          cAttr.setXYZ(vIdx + 1, _tmpTrailColor.r * fade, _tmpTrailColor.g * fade, _tmpTrailColor.b * fade);

          gAttr.setXYZ(i, pt.x, 0.08, pt.z);
        }
        pAttr.needsUpdate = true;
        cAttr.needsUpdate = true;
        gAttr.needsUpdate = true;
        ballTrailRibbon.material.opacity = tSkin.opacity || 0.64;
        ballTrailRibbon.geometry.setDrawRange(0, (nPts - 1) * 6);
        ballGroundTrailLine.geometry.setDrawRange(0, maxTrailY > 0.8 ? nPts : 0);
      } else {
        ballTrailRibbon.geometry.setDrawRange(0, 0);
        ballGroundTrailLine.geometry.setDrawRange(0, 0);
      }
    }

    updateAim3D(st, interaction);
    updateCamera(st, interaction);

    if (shadowDirty) shadowDirtyPending = true;
    if (shadowDirtyPending && (st.phase !== "RESOLVING" || nowTs - lastShadowUpdateTs >= 33)) {
      renderer.shadowMap.needsUpdate = true;
      lastShadowUpdateTs = nowTs;
      shadowDirtyPending = false;
    }
    renderer.render(scene, camera);

    // Devolver viewport con raycasting 3D -> coordenadas exactas (wx, wy) sobre el tablero
    return cachedViewport;
  }

  function raycastToWorld(canvas, clientX, clientY) {
    if (!camera || !raycaster || !pitchPlane) return { wx: C.CENTER_X, wy: C.CENTER_Y };
    const r = canvas.getBoundingClientRect();
    _tmpNdc.x = ((clientX - r.left) / r.width) * 2 - 1;
    _tmpNdc.y = -((clientY - r.top) / r.height) * 2 + 1;
    raycaster.setFromCamera(_tmpNdc, camera);
    const ok = raycaster.ray.intersectPlane(pitchPlane, _tmpHitVec);
    if (!ok) return { wx: C.CENTER_X, wy: C.CENTER_Y };
    return { wx: _tmpHitVec.x + C.CENTER_X, wy: _tmpHitVec.z + C.CENTER_Y };
  }

  function resetSceneButtons() {
    for (const [, rec] of buttonMeshes.entries()) {
      if (scene) scene.remove(rec.group);
      disposeGroup3D(rec.group);
    }
    buttonMeshes.clear();
    if (benchGroup && scene) {
      scene.remove(benchGroup);
      disposeGroup3D(benchGroup);
    }
    benchGroup = null;
    lastBenchKey = "";
    lastBallShX = -9999; lastBallShY = -9999; lastBallShZ = -9999;
    lastShadowUpdateTs = 0;
    shadowDirtyPending = true;
    ballTrailPts.length = 0;
    lastTrailShotCount = -1;
    clearGoalFx3D();
    goalFx.lastId = 0;
    netRipple.active = false;
    activeTrailSparksCount = 0;
    for (let i = 0; i < trailSparkPool.length; i++) {
      trailSparkPool[i].active = false;
      trailSparkPool[i].mesh.visible = false;
    }
    if (ballTrailRibbon) ballTrailRibbon.geometry.setDrawRange(0, 0);
    if (ballGroundTrailLine) ballGroundTrailLine.geometry.setDrawRange(0, 0);
    if (ballHeightStem) ballHeightStem.visible = false;
    if (renderer) renderer.shadowMap.needsUpdate = true;
  }

  function isCameraMoving() {
    return camTransitionActive;
  }

  function getTexRevision() {
    return texRevision.v;
  }

  function applyTableTheme(themeId) {
    if (!scene || !tableTopMatRef || !tableSideMatRef) return;
    const theme = BG.TableThemes ? BG.TableThemes.get(themeId || BG.TableThemes.getActiveId()) : null;
    if (!theme) return;
    if (currentThemeId === theme.id) return;
    currentThemeId = theme.id;

    scene.background = new THREE.Color(theme.sceneBg);
    if (renderer) renderer.setClearColor(scene.background, 1);
    if (hemiLightRef) {
      hemiLightRef.color.setHex(theme.hemiSky);
      hemiLightRef.groundColor.setHex(theme.hemiGround);
      hemiLightRef.intensity = theme.hemiIntensity;
    }
    if (dirLightRef) {
      dirLightRef.color.setHex(theme.dirColor);
      dirLightRef.intensity = theme.dirIntensity;
    }
    if (fillLightRef) {
      fillLightRef.color.setHex(theme.fillColor);
      fillLightRef.intensity = theme.fillIntensity;
    }
    const stFr = theme.frame || { ambientLightHex: 0xfff3d6, ambientLightInt: 0.42 };
    if (stadiumLightL) {
      stadiumLightL.color.setHex(stFr.ambientLightHex);
      stadiumLightL.intensity = stFr.ambientLightInt;
    }
    if (stadiumLightR) {
      stadiumLightR.color.setHex(stFr.ambientLightHex);
      stadiumLightR.intensity = stFr.ambientLightInt;
    }
    tableSideMatRef.color.setHex(theme.tableSideHex);
    tableTopMatRef.roughness = theme.topRoughness;
    tableTopMatRef.metalness = theme.topMetalness;
    const oldMap = tableTopMatRef.map;
    tableTopMatRef.map = buildPitchTexture(theme);
    tableTopMatRef.needsUpdate = true;
    if (oldMap) oldMap.dispose();
    if (tableFrameGroup) {
      scene.remove(tableFrameGroup);
      disposeGroup3D(tableFrameGroup);
    }
    tableFrameGroup = buildTableFrame3D(theme);
    scene.add(tableFrameGroup);
    if (renderer) renderer.shadowMap.needsUpdate = true;
  }

  function buildNetCanvasTexture(color1, color2, lineW) {
    const cv = document.createElement("canvas");
    cv.width = 256;
    cv.height = 256;
    const ctx = cv.getContext("2d");
    ctx.clearRect(0, 0, 256, 256);
    const step = 32;
    const lw = Math.max(2.2, (lineW || 2.2) * 1.45);
    // Soft shadow pass for 3D cord depth
    ctx.strokeStyle = "rgba(0,0,0,0.42)";
    ctx.lineWidth = lw + 1.4;
    for (let i = -256; i <= 512; i += step) {
      ctx.beginPath(); ctx.moveTo(i + 2, 2); ctx.lineTo(i + 258, 258); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i + 258, 2); ctx.lineTo(i + 2, 258); ctx.stroke();
    }
    // Primary bright cords
    ctx.strokeStyle = color1 || "#e2e8f0";
    ctx.lineWidth = lw;
    for (let i = -256; i <= 512; i += step) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 256, 256); ctx.stroke();
    }
    ctx.strokeStyle = color2 || color1 || "#cbd5e1";
    for (let i = -256; i <= 512; i += step) {
      ctx.beginPath(); ctx.moveTo(i + 256, 0); ctx.lineTo(i, 256); ctx.stroke();
    }
    // Knots at intersections
    ctx.fillStyle = color1 || "#f8fafc";
    for (let x = 0; x <= 256; x += step / 2) {
      for (let y = (x % step === 0 ? 0 : step / 2); y <= 256; y += step) {
        ctx.beginPath(); ctx.arc(x, y, lw * 0.62, 0, Math.PI * 2); ctx.fill();
      }
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(5, 3);
    tex.anisotropy = 4;
    return tex;
  }

  function triggerNetRipple(side) {
    netRipple.active = true;
    netRipple.side = side === -1 ? -1 : 1;
    netRipple.startMs = Date.now();
  }

  function updateNetRipple() {
    if (!netRipple.active) return;
    const ref = goalNetRefs[netRipple.side];
    if (!ref || !ref.mesh) { netRipple.active = false; return; }
    const elapsed = (Date.now() - netRipple.startMs) / 1000;
    const dur = netRipple.durationMs / 1000;
    const pos = ref.mesh.geometry.attributes.position;
    if (elapsed >= dur) {
      pos.array.set(ref.basePos);
      pos.needsUpdate = true;
      netRipple.active = false;
      return;
    }
    const damp = Math.exp(-elapsed * 3.1);
    for (let i = 0; i < pos.count; i++) {
      const bx = ref.basePos[i * 3];
      const by = ref.basePos[i * 3 + 1];
      const bz = ref.basePos[i * 3 + 2];
      const wave = Math.sin(elapsed * 20 - Math.hypot(bx, by) * 0.45) * damp * 1.45;
      pos.setZ(i, bz + wave);
    }
    pos.needsUpdate = true;
  }

  function syncPitchFx3D() {
    if (!scene || !BG.TableThemes || typeof BG.TableThemes.getActivePitchFx !== "function") return;
    const fx = BG.TableThemes.getActivePitchFx();
    if (!fx || fx.id === lastPitchFxId) return;
    lastPitchFxId = fx.id;
    pitchFlagMeshes.length = 0;
    trophyHaloMesh = null;

    if (pitchFxGroup) {
      scene.remove(pitchFxGroup);
      disposeGroup3D(pitchFxGroup);
      pitchFxGroup = null;
    }

    const grp = new THREE.Group();
    const poleMat = new THREE.MeshStandardMaterial({
      color: fx.poleHex,
      roughness: 0.22,
      metalness: fx.id === "pfx_classic" ? 0.20 : 0.80,
      emissive: fx.emissiveHex || 0x000000,
      emissiveIntensity: fx.emissiveInt || 0,
    });
    const flagMat = new THREE.MeshStandardMaterial({
      color: fx.flagHex,
      roughness: 0.30,
      metalness: fx.id === "pfx_classic" ? 0.08 : 0.58,
      side: THREE.DoubleSide,
      emissive: fx.emissiveHex || 0x000000,
      emissiveIntensity: (fx.emissiveInt || 0) * 0.9,
    });

    const corners = [
      [-C.CENTER_X, -C.CENTER_Y, 1, 1],
      [C.CENTER_X, -C.CENTER_Y, -1, 1],
      [-C.CENTER_X, C.CENTER_Y, 1, -1],
      [C.CENTER_X, C.CENTER_Y, -1, -1],
    ];
    const poleGeo = new THREE.CylinderGeometry(0.24, 0.30, 5.2, 8);
    const flagGeo = new THREE.PlaneGeometry(2.8, 1.75);
    flagGeo.translate(1.4, 0, 0); // pivote en el mástil para ondear con naturalidad!
    corners.forEach(([cx, cz, sx, sz]) => {
      const p = new THREE.Mesh(poleGeo, poleMat);
      p.position.set(cx - sx * 0.7, 2.6, cz - sz * 0.7);
      p.castShadow = true;
      const f = new THREE.Mesh(flagGeo, flagMat);
      f.position.set(cx - sx * 0.7, 4.3, cz - sz * 0.7);
      grp.add(p, f);
      pitchFlagMeshes.push(f);
    });

    // Tira LED perimetral luminosa cuando se equipa Córners Neón LED
    if (fx.id === "pfx_neon_lines") {
      const ledMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending });
      const hw = C.PITCH_W * 0.5 + C.MARGIN_X - 0.6;
      const hh = C.PITCH_H * 0.5 + C.MARGIN_Y - 0.6;
      const topLed = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, 0.32, 0.38), ledMat);
      topLed.position.set(0, 0.95, -hh);
      const botLed = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, 0.32, 0.38), ledMat);
      botLed.position.set(0, 0.95, hh);
      const leftLed = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.32, hh * 2), ledMat);
      leftLed.position.set(-hw, 0.95, 0);
      const rightLed = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.32, hh * 2), ledMat);
      rightLed.position.set(hw, 0.95, 0);
      grp.add(topLed, botLed, leftLed, rightLed);
    }

    if (fx.cup) {
      const goldMat = new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        roughness: 0.12,
        metalness: 0.95,
        emissive: 0xb45309,
        emissiveIntensity: 0.35,
      });
      const baseMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.65 });
      const cupGrp = new THREE.Group();
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.9, 2.2, 20), baseMat);
      ped.position.y = 1.1;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.3, 1.4, 16), goldMat);
      base.position.y = 2.9;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.35, 4.2, 12), goldMat);
      stem.position.y = 5.4;
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 1.25, 4.8, 20), goldMat);
      bowl.position.y = 9.4;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.4, 10, 22), goldMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 11.8;
      // Halo dorado giratorio sobre el pedestal
      trophyHaloMesh = new THREE.Mesh(
        new THREE.RingGeometry(4.8, 5.9, 32),
        new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      trophyHaloMesh.rotation.x = -Math.PI / 2;
      trophyHaloMesh.position.y = 0.12;
      cupGrp.add(ped, base, stem, bowl, rim, trophyHaloMesh);
      if (fx.cupDeluxe) {
        cupGrp.scale.set(1.22, 1.22, 1.22);
        const hGeo = new THREE.TorusGeometry(2.1, 0.34, 8, 16, Math.PI * 1.15);
        const hLeft = new THREE.Mesh(hGeo, goldMat);
        hLeft.position.set(-2.9, 9.6, 0);
        hLeft.rotation.z = Math.PI * 0.42;
        const hRight = new THREE.Mesh(hGeo, goldMat);
        hRight.position.set(2.9, 9.6, 0);
        hRight.rotation.z = -Math.PI * 0.42;
        hRight.rotation.y = Math.PI;
        const outerHalo = new THREE.Mesh(
          new THREE.RingGeometry(6.3, 7.1, 36),
          new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.52, blending: THREE.AdditiveBlending, depthWrite: false })
        );
        outerHalo.rotation.x = -Math.PI / 2;
        outerHalo.position.y = 0.18;
        const beam = new THREE.Mesh(
          new THREE.CylinderGeometry(4.2, 6.2, 26, 20, 1, true),
          new THREE.MeshBasicMaterial({ color: 0xfef08a, side: THREE.DoubleSide, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false })
        );
        beam.position.y = 13.5;
        cupGrp.add(hLeft, hRight, outerHalo, beam);
      }
      cupGrp.position.set(0, 0, -(C.CENTER_Y + 12.2));
      grp.add(cupGrp);
    }

    scene.add(grp);
    pitchFxGroup = grp;
  }

  function syncGoalStyle3D(st) {
    if (!BG.TableThemes || typeof BG.TableThemes.getActiveGoalStyle !== "function" || goalMatsRefs.length === 0) return;
    const gStyle = BG.TableThemes.getActiveGoalStyle(st);
    const userTeamIdx = st.mode === "2p"
      ? 0
      : (st.mode === "online" && st.onlineRoom ? st.onlineRoom.seat : (st.mode === "ai" ? (1 - st.aiTeam) : 0));
    const userPal = st.teams && st.teams[userTeamIdx] && st.teams[userTeamIdx].palette ? st.teams[userTeamIdx].palette : { primary: "#38bdf8", secondary: "#f8fafc" };
    const c1 = gStyle.useClubColors ? (userPal.primary || "#38bdf8") : gStyle.netColor1;
    const c2 = gStyle.useClubColors ? (userPal.secondary || userPal.accent || "#f8fafc") : gStyle.netColor2;
    const key = `${gStyle.id}:${c1}:${c2}`;
    if (key === lastAppliedGoalStyleKey) return;
    lastAppliedGoalStyleKey = key;

    if (activeNetTex) activeNetTex.dispose();
    activeNetTex = buildNetCanvasTexture(c1, c2, gStyle.lineWidth);

    for (let i = 0; i < goalMatsRefs.length; i++) {
      const ref = goalMatsRefs[i];
      ref.postMat.color.setHex(gStyle.postHex);
      ref.postMat.roughness = gStyle.postRoughness;
      ref.postMat.metalness = gStyle.postMetalness;
      ref.postMat.emissive.setHex(gStyle.postEmissive || 0x000000);
      ref.postMat.emissiveIntensity = gStyle.postEmissiveInt || 0;

      ref.netMat.map = activeNetTex;
      ref.netMat.color.setHex(0xffffff);
      ref.netMat.opacity = gStyle.netOpacity;
      ref.netMat.emissive.setHex(gStyle.netEmissive || 0x000000);
      ref.netMat.emissiveIntensity = gStyle.netEmissiveInt || 0;
      ref.netMat.needsUpdate = true;
    }
  }

  function clearGoalFx3D() {
    if (goalFx.group && scene) {
      scene.remove(goalFx.group);
      disposeGroup3D(goalFx.group);
    }
    goalFx.group = null;
    goalFx.items = [];
    goalFx.glowMesh = null;
    goalFx.active = false;
    if (goalFlashLight) goalFlashLight.intensity = 0;
  }

  function spawnGoalFx3D(st, ev, kind) {
    clearGoalFx3D();
    if (!scene || !ev || !kind || kind === "goal_classic") return;

    const grp = new THREE.Group();
    const goalX = ev.side === -1 ? -C.CENTER_X : C.CENTER_X;
    const z1 = C.GOAL_Y1 - C.CENTER_Y;
    const z2 = C.GOAL_Y2 - C.CENTER_Y;
    const team = st.teams && st.teams[ev.teamIdx] ? st.teams[ev.teamIdx] : null;
    const pal = team && team.palette ? team.palette : {};
    const items = [];
    let flashHex = 0xfacc15;

    if (goalFlashLight) {
      goalFlashLight.position.set(goalX - ev.side * 6, 13, 0);
    }

    if (kind === "goal_confetti") {
      flashHex = new THREE.Color(pal.accent || pal.primary || "#facc15").getHex();
      const cols = [pal.primary || "#38bdf8", pal.secondary || "#ffffff", pal.accent || "#facc15", "#facc15", "#34d399", "#fb7185"];
      const geo = new THREE.PlaneGeometry(1.45, 0.8);
      for (let i = 0; i < 96; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(cols[i % cols.length]), side: THREE.DoubleSide, transparent: true, opacity: 0.98 });
        const m = new THREE.Mesh(geo, mat);
        const fromLeftPost = i % 2 === 0;
        const sx = goalX + (Math.random() - 0.5) * 6;
        const sy = 3 + Math.random() * 6;
        const sz = (fromLeftPost ? z1 : z2) + (Math.random() - 0.5) * 5;
        m.position.set(sx, sy, sz);
        grp.add(m);
        items.push({
          type: "confetti",
          mesh: m,
          sx, sy, sz,
          vx: -ev.side * (5 + Math.random() * 24) + (Math.random() - 0.5) * 8,
          vy: 14 + Math.random() * 19,
          vz: (fromLeftPost ? 1 : -1) * (4 + Math.random() * 22),
          spinX: 5 + Math.random() * 9,
          spinY: 5 + Math.random() * 9,
        });
      }
      goalFx.durationMs = 2800;
    } else if (kind === "goal_fireworks") {
      flashHex = 0xfef08a;
      const cols = [0xfacc15, 0x38bdf8, 0xf97316, 0xffffff, 0x34d399, 0xe879f9];
      const geo = new THREE.SphereGeometry(0.48, 6, 6);
      for (let b = 0; b < 3; b++) {
        const cx = goalX + ev.side * (3 + b * 2.4);
        const cy = 14 + (b === 1 ? 6 : 2);
        const cz = b === 0 ? z1 * 0.65 : b === 1 ? 0 : z2 * 0.65;
        const delay = b * 0.28;
        for (let i = 0; i < 32; i++) {
          const mat = new THREE.MeshBasicMaterial({ color: cols[(i + b * 2) % cols.length], transparent: true, opacity: 1, blending: THREE.AdditiveBlending });
          const m = new THREE.Mesh(geo, mat);
          m.position.set(cx, cy, cz);
          m.visible = false;
          grp.add(m);
          const phi = Math.acos(1 - 2 * ((i + 0.5) / 32));
          const theta = Math.PI * (1 + Math.sqrt(5)) * i;
          const spd = 14 + (i % 5) * 3.4;
          items.push({
            type: "spark",
            mesh: m,
            sx: cx, sy: cy, sz: cz,
            vx: Math.sin(phi) * Math.cos(theta) * spd,
            vy: Math.cos(phi) * spd,
            vz: Math.sin(phi) * Math.sin(theta) * spd,
            delay,
          });
        }
      }
      goalFx.durationMs = 2800;
    } else if (kind === "goal_shockwave") {
      flashHex = 0x22d3ee;
      for (let r = 0; r < 4; r++) {
        const mat = new THREE.MeshBasicMaterial({ color: r % 2 === 0 ? 0x38bdf8 : 0xa3e635, side: THREE.DoubleSide, transparent: true, opacity: 0.96, blending: THREE.AdditiveBlending, depthWrite: false });
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.85, 40), mat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(goalX, 0.35 + r * 0.85, 0);
        grp.add(ring);
        items.push({ type: "ring", mesh: ring, delay: r * 0.17, maxScale: 18 + r * 3.2 });
      }
      const boltGeo = new THREE.BoxGeometry(0.55, 16, 0.55);
      for (let b = 0; b < 8; b++) {
        const mat = new THREE.MeshBasicMaterial({ color: b % 2 === 0 ? 0x67e8f9 : 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending });
        const m = new THREE.Mesh(boltGeo, mat);
        m.position.set(goalX + (b % 2 === 0 ? -0.8 : 0.8), 8, z1 + (b / 7) * (z2 - z1));
        grp.add(m);
        items.push({ type: "bolt", mesh: m, delay: b * 0.04, phase: b * 1.4 });
      }
      goalFx.durationMs = 2300;
    } else if (kind === "goal_flames") {
      flashHex = 0xf97316;
      const cols = [0xfef08a, 0xfb923c, 0xf97316, 0xef4444];
      const geo = new THREE.SphereGeometry(0.72, 6, 6);
      [z1, z2].forEach((pz) => {
        for (let i = 0; i < 42; i++) {
          const mat = new THREE.MeshBasicMaterial({ color: cols[i % cols.length], transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending });
          const m = new THREE.Mesh(geo, mat);
          m.position.set(goalX, 0.4, pz);
          m.visible = false;
          grp.add(m);
          items.push({
            type: "flame",
            mesh: m,
            sx: goalX,
            sz: pz,
            delay: (i % 14) * 0.06,
            speedY: 14 + (i % 5) * 3.2,
            radius: 1.2 + (i % 4) * 0.75,
            phase: i * 0.75,
          });
        }
      });
      goalFx.durationMs = 2600;
    } else if (kind === "goal_aurora") {
      flashHex = 0x34d399;
      const cols = [0x34d399, 0x22d3ee, 0x818cf8, 0xe879f9];
      const geo = new THREE.PlaneGeometry(2.1, 8.8);
      for (let i = 0; i < 42; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: cols[i % cols.length], side: THREE.DoubleSide, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
        const m = new THREE.Mesh(geo, mat);
        const sz = z1 * 1.35 + (i / 41) * (z2 - z1) * 1.35;
        const sx = goalX + ev.side * (1.5 + (i % 4) * 1.5);
        m.position.set(sx, 3.0, sz);
        grp.add(m);
        items.push({
          type: "flame",
          mesh: m,
          sx, sz,
          delay: (i % 9) * 0.05,
          speedY: 8 + (i % 5) * 2.1,
          radius: 0.9,
          phase: i * 0.55,
        });
      }
      const dustGeo = new THREE.SphereGeometry(0.4, 6, 6);
      for (let i = 0; i < 28; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: cols[i % cols.length], transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending });
        const m = new THREE.Mesh(dustGeo, mat);
        const sx = goalX - ev.side * (2 + Math.random() * 14);
        const sz = (Math.random() - 0.5) * (z2 - z1) * 1.5;
        m.position.set(sx, 1, sz);
        grp.add(m);
        items.push({ type: "flame", mesh: m, sx, sz, delay: Math.random() * 0.5, speedY: 11 + Math.random() * 8, radius: 1.4, phase: i });
      }
      goalFx.durationMs = 2800;
    } else if (kind === "goal_ticker_tape") {
      flashHex = 0xfef3c7;
      const cols = ["#fef3c7", "#ffffff", "#e7e5e4", "#fde68a", pal.primary || "#0284c7", pal.secondary || "#f8fafc"];
      const geo = new THREE.PlaneGeometry(1.75, 0.52);
      for (let i = 0; i < 130; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(cols[i % cols.length]), side: THREE.DoubleSide, transparent: true, opacity: 0.96 });
        const m = new THREE.Mesh(geo, mat);
        const sx = goalX - ev.side * (Math.random() * 24 - 4);
        const sy = 14 + Math.random() * 16;
        const sz = (Math.random() - 0.5) * 44;
        m.position.set(sx, sy, sz);
        grp.add(m);
        items.push({
          type: "ticker",
          mesh: m,
          sx, sy, sz,
          delay: Math.random() * 0.55,
          fallSpd: 6.2 + Math.random() * 5.2,
          swayAmp: 1.8 + Math.random() * 2.8,
          swayFreq: 2.2 + Math.random() * 2.6,
          spinX: 4 + Math.random() * 6,
          spinY: 3 + Math.random() * 5,
          phase: Math.random() * Math.PI * 2,
        });
      }
      goalFx.durationMs = 3100;
    } else if (kind === "goal_smoke_flares") {
      flashHex = new THREE.Color(pal.primary || "#facc15").getHex();
      const smokeCols = [pal.primary || "#0284c7", pal.secondary || "#f8fafc", pal.accent || "#38bdf8"];
      const smokeGeo = new THREE.SphereGeometry(1.15, 8, 8);
      [z1, z2].forEach((pz, pIdx) => {
        for (let i = 0; i < 24; i++) {
          const mat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(smokeCols[(i + pIdx) % smokeCols.length]),
            transparent: true,
            opacity: 0.62,
            depthWrite: false,
          });
          const m = new THREE.Mesh(smokeGeo, mat);
          m.position.set(goalX, 0.8, pz);
          m.visible = false;
          grp.add(m);
          items.push({
            type: "smoke",
            mesh: m,
            sx: goalX + (Math.random() - 0.5) * 2.2,
            sz: pz + (Math.random() - 0.5) * 1.8,
            delay: i * 0.085,
            riseSpd: 6.2 + Math.random() * 3.8,
            driftX: -ev.side * (2.5 + Math.random() * 5.5),
            driftZ: (pIdx === 0 ? -1 : 1) * (Math.random() * 4.2),
            phase: i * 0.7,
          });
        }
      });
      const sparkGeo = new THREE.SphereGeometry(0.38, 6, 6);
      const sparkCols = [0xffffff, 0xfef08a, flashHex];
      [z1, z2].forEach((pz) => {
        for (let i = 0; i < 26; i++) {
          const mat = new THREE.MeshBasicMaterial({ color: sparkCols[i % sparkCols.length], transparent: true, opacity: 1, blending: THREE.AdditiveBlending });
          const m = new THREE.Mesh(sparkGeo, mat);
          m.position.set(goalX, 1.2, pz);
          m.visible = false;
          grp.add(m);
          const ang = Math.random() * Math.PI * 2;
          const spd = 8 + Math.random() * 14;
          items.push({
            type: "spark",
            mesh: m,
            sx: goalX,
            sy: 1.4,
            sz: pz,
            vx: Math.cos(ang) * spd * 0.7 - ev.side * 4,
            vy: 14 + Math.random() * 14,
            vz: Math.sin(ang) * spd * 0.7,
            delay: (i % 10) * 0.06,
          });
        }
      });
      goalFx.durationMs = 3000;
    }

    // Resplandor luminoso sobre el césped frente al arco
    const glowMesh = new THREE.Mesh(
      new THREE.CircleGeometry(18, 32),
      new THREE.MeshBasicMaterial({ color: flashHex, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    glowMesh.rotation.x = -Math.PI / 2;
    glowMesh.position.set(goalX - ev.side * 4, 0.14, 0);
    grp.add(glowMesh);

    scene.add(grp);
    goalFx.group = grp;
    goalFx.items = items;
    goalFx.glowMesh = glowMesh;
    goalFx.kind = kind;
    goalFx.side = ev.side;
    goalFx.flashHex = flashHex;
    goalFx.startMs = Date.now();
    goalFx.active = true;
    if (goalFlashLight) {
      goalFlashLight.color.setHex(flashHex);
      goalFlashLight.intensity = 3.2;
    }
  }

  function updateGoalFx3D(st) {
    const fxSkin = BG.TableThemes && typeof BG.TableThemes.getActiveGoalFx === "function"
      ? BG.TableThemes.getActiveGoalFx(st)
      : { id: "goal_classic" };

    if (st && st.goalFxEvent && st.goalFxEvent.id !== goalFx.lastId) {
      goalFx.lastId = st.goalFxEvent.id;
      if (Date.now() - st.goalFxEvent.startedAt < 2200) {
        triggerNetRipple(st.goalFxEvent.side);
        if (fxSkin.id !== "goal_classic") {
          spawnGoalFx3D(st, st.goalFxEvent, fxSkin.id);
        }
      }
    }

    updateNetRipple();

    if (!goalFx.active) return;
    const elapsedSec = (Date.now() - goalFx.startMs) / 1000;
    const durSec = goalFx.durationMs / 1000;
    if (elapsedSec >= durSec) {
      clearGoalFx3D();
      return;
    }

    if (goalFlashLight) {
      const flicker = goalFx.kind === "goal_flames" ? (0.8 + 0.2 * Math.sin(elapsedSec * 36)) : 1.0;
      goalFlashLight.intensity = Math.max(0, 3.2 * Math.exp(-elapsedSec * 1.65) * flicker);
    }
    if (goalFx.glowMesh) {
      const gLife = Math.min(1, elapsedSec / (durSec * 0.8));
      goalFx.glowMesh.material.opacity = Math.max(0, (1 - gLife) * 0.45);
      const gs = 0.85 + gLife * 0.8;
      goalFx.glowMesh.scale.set(gs, gs, 1);
    }

    for (let i = 0; i < goalFx.items.length; i++) {
      const it = goalFx.items[i];
      if (it.type === "confetti") {
        const py = Math.max(0.25, it.sy + it.vy * elapsedSec - 12.2 * elapsedSec * elapsedSec);
        it.mesh.position.set(it.sx + it.vx * elapsedSec, py, it.sz + it.vz * elapsedSec);
        it.mesh.rotation.set(elapsedSec * it.spinX, elapsedSec * it.spinY, elapsedSec * 2.5);
        it.mesh.material.opacity = Math.max(0, 1 - Math.max(0, (elapsedSec - durSec * 0.55) / (durSec * 0.45)));
      } else if (it.type === "spark") {
        const lt = elapsedSec - it.delay;
        if (lt < 0) { it.mesh.visible = false; continue; }
        it.mesh.visible = true;
        const life = Math.min(1, lt / (durSec - it.delay));
        const drag = 1 - life * 0.35;
        it.mesh.position.set(
          it.sx + it.vx * lt * drag,
          Math.max(0.3, it.sy + it.vy * lt * drag - 4.4 * lt * lt),
          it.sz + it.vz * lt * drag
        );
        const sc = Math.max(0.2, 1.35 - life * 1.0);
        it.mesh.scale.set(sc, sc, sc);
        it.mesh.material.opacity = Math.max(0, 1 - life);
      } else if (it.type === "ring") {
        const lt = elapsedSec - it.delay;
        if (lt < 0) { it.mesh.visible = false; continue; }
        it.mesh.visible = true;
        const life = Math.min(1, lt / 1.25);
        const sc = 1 + life * it.maxScale;
        it.mesh.scale.set(sc, sc, 1);
        it.mesh.material.opacity = Math.max(0, (1 - life) * 0.92);
      } else if (it.type === "bolt") {
        const lt = elapsedSec - it.delay;
        if (lt < 0 || lt > 0.72) { it.mesh.visible = false; continue; }
        it.mesh.visible = Math.sin(lt * 55 + it.phase) > -0.1;
        it.mesh.material.opacity = Math.max(0, 1 - lt / 0.72);
      } else if (it.type === "flame") {
        const lt = elapsedSec - it.delay;
        if (lt < 0) { it.mesh.visible = false; continue; }
        it.mesh.visible = true;
        const life = Math.min(1, lt / (durSec - it.delay));
        const ang = it.phase + lt * 7;
        it.mesh.position.set(
          it.sx + Math.cos(ang) * it.radius * (0.4 + life),
          0.4 + lt * it.speedY,
          it.sz + Math.sin(ang) * it.radius * (0.4 + life)
        );
        const sc = Math.max(0.15, (1.28 - life * 1.05));
        it.mesh.scale.set(sc, sc * 1.5, sc);
        it.mesh.material.opacity = Math.max(0, 1 - life);
      } else if (it.type === "ticker") {
        const lt = elapsedSec - it.delay;
        if (lt < 0) { it.mesh.visible = false; continue; }
        it.mesh.visible = true;
        const life = Math.min(1, lt / (durSec - it.delay));
        const py = Math.max(0.22, it.sy - lt * it.fallSpd);
        it.mesh.position.set(
          it.sx + Math.sin(lt * it.swayFreq + it.phase) * it.swayAmp,
          py,
          it.sz + Math.cos(lt * it.swayFreq * 0.8 + it.phase) * it.swayAmp * 0.85
        );
        it.mesh.rotation.set(lt * it.spinX, lt * it.spinY, Math.sin(lt * 3.1 + it.phase) * 0.9);
        it.mesh.material.opacity = Math.max(0, 1 - Math.max(0, (life - 0.65) / 0.35));
      } else if (it.type === "smoke") {
        const lt = elapsedSec - it.delay;
        if (lt < 0) { it.mesh.visible = false; continue; }
        it.mesh.visible = true;
        const life = Math.min(1, lt / Math.max(0.6, durSec - it.delay));
        it.mesh.position.set(
          it.sx + it.driftX * life + Math.sin(lt * 2.5 + it.phase) * 1.1,
          0.9 + lt * it.riseSpd,
          it.sz + it.driftZ * life + Math.cos(lt * 2.0 + it.phase) * 0.9
        );
        const sc = 0.55 + life * 2.05;
        it.mesh.scale.set(sc, sc * 0.9, sc);
        it.mesh.material.opacity = Math.max(0, 0.58 * (1 - life));
      }
    }
  }

  function markLayoutDirty() {
    layoutDirty = true;
  }

  BG.Renderer3D = {
    isAvailable,
    isContextLost: () => contextLost,
    markRuntimeFailed: () => { runtimeFailed = true; },
    renderFrame3D,
    raycastToWorld,
    resetSceneButtons,
    isCameraMoving,
    isGoalFxActive: () => !!(goalFx.active || netRipple.active || activeTrailSparksCount > 0),
    getTexRevision,
    markLayoutDirty,
    applyTableTheme,
  };
})(window.BotonGame);
