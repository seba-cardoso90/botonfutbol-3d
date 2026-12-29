/**
 * BotonGame - Atributos físicos de botones (Solo en memoria para el simulador)
 * NUNCA modifica ni escribe valores simulados en la base de datos real.
 * Cuando un jugador ya posee valores reales en Botonapp, se usan automáticamente.
 */
window.BotonGame = window.BotonGame || {};

(function (BG) {
  "use strict";

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // Hash determinista simple para que un mismo jugador sin stats tenga
  // siempre exactamente los mismos atributos estimados entre partidos.
  function hashStr(str) {
    let h = 2166136261;
    const s = String(str || "btn");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function seededRange(seed, salt, min, max) {
    const h = hashStr(seed + ":" + salt);
    const t = (h % 10000) / 10000;
    return min + t * (max - min);
  }

  function normalizePos(pos) {
    const p = String(pos || "").trim().toUpperCase();
    if (p === "GK" || p.includes("ARQ") || p.includes("GOL")) return "GK";
    if (p === "DFC" || p.includes("DEF") || p === "DC" || p === "CEN") return "DFC";
    if (p === "LT" || p.includes("LAT")) return "LT";
    if (p === "MC" || p.includes("MED") || p.includes("VOL")) return "MC";
    if (p === "ARM" || p.includes("ENG") || p.includes("MP")) return "ARM";
    if (p === "EXT" || p.includes("EXTR") || p.includes("PUNTERO") || p.includes("WING")) return "EXT";
    if (p === "DL" || p.includes("DEL") || p.includes("ATA") || p.includes("PUNTA") || p === "CF" || p === "ST") return "DL";
    return "MC";
  }

  function validNum(v) {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  // Texturas recortadas de botones físicos reales (Mostar Velez) + color de canto lateral
  const REAL_BUTTON_TEXTURES = {
    mehmedovic_teo:  { tex: "game/button_textures/mehmedovic_teo.png",  rim: "#8a5a44", heightBoost: 1.05 },
    kovac_rejan:     { tex: "game/button_textures/kovac_rejan.png",     rim: "#b45309", heightBoost: 1.00 },
    maurente_ashley: { tex: "game/button_textures/maurente_ashley.png", rim: "#a8a29e", heightBoost: 0.90 },
    hergueta_tomas:  { tex: "game/button_textures/hergueta_tomas.png",  rim: "#292524", heightBoost: 1.15 },
    han_liu:         { tex: "game/button_textures/han_liu.png",         rim: "#d6d3d1", heightBoost: 0.88 },
    van_belt_dieter: { tex: "game/button_textures/van_belt_dieter.png", rim: "#64748b", heightBoost: 1.00 },
    ramos_lorenzo:   { tex: "game/button_textures/ramos_lorenzo.png",   rim: "#1c1917", heightBoost: 1.12 },
    mariategui_luis: { tex: "game/button_textures/mariategui_luis.png", rim: "#cbd5e1", heightBoost: 1.10 },
    johansen_jeremy: { tex: "game/button_textures/johansen_jeremy.png", rim: "#785a32", heightBoost: 1.02 },
    del_teso_elio:   { tex: "game/button_textures/del_teso_elio.png",   rim: "#7c4a2d", heightBoost: 0.90 },
    rionda_mario:    { tex: "game/button_textures/rionda_mario.png",    rim: "#291811", heightBoost: 0.92 },
    vukic_lautaro:   { tex: "game/button_textures/vukic_lautaro.png",   rim: "#713f12", heightBoost: 1.38 },
    castro_jorge:    { tex: "game/button_textures/castro_jorge.png",    rim: "#1e3a5f", heightBoost: 1.00 },
    zampelli_paulo:  { tex: "game/button_textures/zampelli_paulo.png",  rim: "#0284c7", heightBoost: 0.95 },
    kollman_hans:    { tex: "game/button_textures/kollman_hans.png",    rim: "#2a120d", heightBoost: 1.05 },
    nukic_andrej:    { tex: "game/button_textures/nukic_andrej.png",    rim: "#0f172a", heightBoost: 1.05 },
    markovic_omar:   { tex: "game/button_textures/markovic_omar.png",   rim: "#6b0f1a", heightBoost: 1.05 },
    zegovic_zoltan:  { tex: "game/button_textures/zegovic_zoltan.png",  rim: "#064e3b", heightBoost: 1.18 },
  };

  // Materiales físicos variados para clubes sin foto física cargada (cada botón se ve único)
  const BUTTON_MATERIALS = [
    { name: "carey",     top: "#7c3f1d", mid: "#451a03", rim: "#271005", vein: "rgba(251,191,36,0.28)" },
    { name: "nacar",     top: "#f1efe7", mid: "#d6d0be", rim: "#8c8575", vein: "rgba(255,255,255,0.45)" },
    { name: "ambar",     top: "#f59e0b", mid: "#b45309", rim: "#78350f", vein: "rgba(254,240,138,0.35)" },
    { name: "azabache",  top: "#334155", mid: "#0f172a", rim: "#020617", vein: "rgba(148,163,184,0.20)" },
    { name: "rubi",      top: "#9f1239", mid: "#6b0f1a", rim: "#3b0712", vein: "rgba(251,113,133,0.25)" },
    { name: "esmeralda", top: "#047857", mid: "#064e3b", rim: "#022c22", vein: "rgba(110,231,183,0.22)" },
    { name: "marmol_az", top: "#38bdf8", mid: "#0369a1", rim: "#0c4a6e", vein: "rgba(240,249,255,0.40)" },
    { name: "gris_mate", top: "#94a3b8", mid: "#64748b", rim: "#334155", vein: "rgba(226,232,240,0.20)" },
    { name: "marino",    top: "#1d4ed8", mid: "#1e3a8a", rim: "#0f1d45", vein: "rgba(147,197,253,0.22)" },
    { name: "cobre",     top: "#b87352", mid: "#7c452b", rim: "#472315", vein: "rgba(254,215,170,0.26)" },
    { name: "hueso",     top: "#fafaf9", mid: "#e7e5e4", rim: "#a8a29e", vein: "rgba(120,113,108,0.16)" },
  ];

  function slugifyName(s) {
    return String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");
  }

  function lookupPhysicalButtonStyle(name, isGK) {
    const slug = slugifyName(name);
    if (REAL_BUTTON_TEXTURES[slug]) {
      return {
        buttonTexture: REAL_BUTTON_TEXTURES[slug].tex,
        rimColor: REAL_BUTTON_TEXTURES[slug].rim,
        heightBoost: REAL_BUTTON_TEXTURES[slug].heightBoost || 1.0,
        material: BUTTON_MATERIALS[0],
      };
    }
    const matIdx = isGK ? 9 : hashStr(name + ":mat") % BUTTON_MATERIALS.length;
    const mat = BUTTON_MATERIALS[matIdx];
    return {
      buttonTexture: "",
      rimColor: mat.rim,
      heightBoost: 1.0,
      material: mat,
    };
  }

  // Matriz oficial heredada (solo referencia / compatibilidad)
  const POSITION_WEIGHTS = {
    LT: {
      angulo_borde: [10, 1.8], altura: [12, 0.7], diametro: [16, 0.8], peso: [12, 1.0],
      pulido: [20, 1.0], velocidad: [15, 1.2], dureza: [15, 0.9], limado: [20, 1.0],
    },
    DFC: {
      angulo_borde: [11, 1.0], altura: [15, 1.6], diametro: [15, 1.6], peso: [14, 1.4],
      pulido: [20, 1.0], velocidad: [12, 0.8], dureza: [14, 1.0], limado: [20, 1.0],
    },
    MC: {
      angulo_borde: [15, 1.5], altura: [12, 0.9], diametro: [14, 1.0], peso: [14, 1.0],
      pulido: [20, 1.0], velocidad: [14, 1.1], dureza: [16, 1.1], limado: [20, 1.0],
    },
    EXT: {
      angulo_borde: [13, 1.8], altura: [10, 0.75], diametro: [12, 0.8], peso: [8, 1.0],
      pulido: [20, 1.0], velocidad: [15, 1.1], dureza: [14, 0.8], limado: [20, 1.0],
    },
    DL: {
      angulo_borde: [6, 1.1], altura: [15, 1.4], diametro: [12, 1.2], peso: [20, 1.3],
      pulido: [20, 1.2], velocidad: [6, 0.8], dureza: [18, 1.2], limado: [20, 1.0],
    },
    GK: {
      angulo_borde: [1, 0.8], altura: [20, 2.0], diametro: [20, 2.6], peso: [15, 1.0],
      pulido: [20, 1.0], velocidad: [5, 0.6], dureza: [8, 0.7], limado: [20, 1.0],
    },
    ARM: {
      angulo_borde: [11, 1.6], altura: [15, 1.0], diametro: [12, 0.6], peso: [12, 1.0],
      pulido: [20, 3.0], velocidad: [10, 1.5], dureza: [10, 1.2], limado: [20, 1.0],
    },
  };

  // ===== v1.11.0: Fusión Opción 1 (FIFA) + Opción 2 (Taller de Botones) =====
  // 4 Habilidades Entrenables (SIEMPRE más alto = mejor, SIEMPRE suben el OVR)
  const SKILL_DEFS = [
    { key: "limado",    abbr: "PRE", name: "Precisión (Limado)",      shortName: "Precisión",  realName: "Limado" },
    { key: "pulido",    abbr: "DES", name: "Deslizamiento (Pulido)",  shortName: "Desliz.",    realName: "Pulido" },
    { key: "velocidad", abbr: "POT", name: "Potencia (Impulso)",      shortName: "Potencia",   realName: "Impulso" },
    { key: "dureza",    abbr: "IMP", name: "Impacto (Dureza)",        shortName: "Impacto",    realName: "Dureza" },
  ];

  // Pesos monotónicos por posición (suman 1.0)
  const SKILL_WEIGHTS_BY_POS = {
    GK:  { pulido: 0.30, limado: 0.30, dureza: 0.25, velocidad: 0.15 },
    DFC: { dureza: 0.32, limado: 0.26, pulido: 0.24, velocidad: 0.18 },
    LT:  { pulido: 0.32, velocidad: 0.26, limado: 0.24, dureza: 0.18 },
    MC:  { limado: 0.30, pulido: 0.28, velocidad: 0.22, dureza: 0.20 },
    ARM: { limado: 0.36, pulido: 0.32, dureza: 0.16, velocidad: 0.16 },
    EXT: { velocidad: 0.30, pulido: 0.30, limado: 0.26, dureza: 0.14 },
    DL:  { velocidad: 0.34, dureza: 0.28, limado: 0.26, pulido: 0.12 },
  };

  // Fisonomía libre (Taller): NO penaliza el OVR, define estilo físico real del botón
  const BUTTON_MOLDS = {
    agil:     { id: "agil",     icon: "⚡", label: "Ágil",     desc: "Chico • Liviano",  diametro: 11, altura: 10, peso: 9  },
    estandar: { id: "estandar", icon: "⚖️", label: "Estándar", desc: "Equilibrado",      diametro: 14, altura: 13, peso: 13 },
    pesado:   { id: "pesado",   icon: "🔨", label: "Potente",  desc: "Alto • Pesado",    diametro: 13, altura: 15, peso: 18 },
    muralla:  { id: "muralla",  icon: "🛡️", label: "Muralla",  desc: "Grande • Alto",    diametro: 19, altura: 19, peso: 16 },
  };

  const EDGE_CUTS = {
    pared: { id: "pared", icon: "🧱", label: "Pared 0°", desc: "Raso puro",    angulo_borde: 1  },
    raso:  { id: "raso",  icon: "🎯", label: "Raso",     desc: "Tiro seco",    angulo_borde: 6  },
    medio: { id: "medio", icon: "📐", label: "Medio",    desc: "Equilibrado",  angulo_borde: 11 },
    globo: { id: "globo", icon: "🎈", label: "Globo",    desc: "Elevador",     angulo_borde: 15 },
  };

  const DEFAULT_MOLD_BY_POS = {
    GK: "muralla", DFC: "pesado", LT: "estandar", MC: "estandar", ARM: "agil", EXT: "agil", DL: "pesado",
  };
  const DEFAULT_CUT_BY_POS = {
    GK: "pared", DFC: "medio", LT: "medio", MC: "globo", ARM: "medio", EXT: "globo", DL: "raso",
  };

  function inferMoldFromAttrs(attrs, pos) {
    const p = normalizePos(pos);
    if (!attrs) return DEFAULT_MOLD_BY_POS[p] || "estandar";
    const d = Number(attrs.diametro);
    const a = Number(attrs.altura);
    const w = Number(attrs.peso);
    if (!Number.isFinite(d) && !Number.isFinite(a) && !Number.isFinite(w)) {
      return DEFAULT_MOLD_BY_POS[p] || "estandar";
    }
    const cd = Number.isFinite(d) ? d : 14;
    const ca = Number.isFinite(a) ? a : 13;
    const cw = Number.isFinite(w) ? w : 13;
    let bestId = "estandar";
    let bestDist = 1e9;
    for (const [id, m] of Object.entries(BUTTON_MOLDS)) {
      const dist = Math.abs(cd - m.diametro) + Math.abs(ca - m.altura) + Math.abs(cw - m.peso);
      if (dist < bestDist) { bestDist = dist; bestId = id; }
    }
    return bestId;
  }

  function inferCutFromAngle(ang, isGK) {
    if (isGK) return "pared";
    const v = Number(ang);
    if (!Number.isFinite(v)) return "medio";
    if (v <= 2) return "pared";
    if (v <= 8) return "raso";
    if (v <= 13) return "medio";
    return "globo";
  }

  function applyMoldAndCutToPlayer(p, moldId, cutId) {
    if (!p || typeof p !== "object") return p;
    const pos = normalizePos(p.posicion_actual || p.posicion_ideal);
    const isGK = pos === "GK";
    const mKey = BUTTON_MOLDS[moldId] ? moldId : (DEFAULT_MOLD_BY_POS[pos] || "estandar");
    const cKey = isGK
      ? "pared"
      : (EDGE_CUTS[cutId] && cutId !== "pared" ? cutId : (EDGE_CUTS[cutId] ? cutId : (DEFAULT_CUT_BY_POS[pos] || "medio")));
    const mDef = BUTTON_MOLDS[mKey];
    const cDef = EDGE_CUTS[cKey];
    p.molde = mKey;
    p.corte = cKey;
    p.diametro = mDef.diametro;
    p.altura = mDef.altura;
    p.peso = mDef.peso;
    p.angulo_borde = cDef.angulo_borde;
    return p;
  }

  // v1.12.0: 4 Atributos Físicos Innatos (1–20, vienen dados con cada botón, NO editables)
  const PHYSICAL_ATTR_DEFS = [
    { key: "diametro",     abbr: "DIÁ", name: "Diámetro",     tip: "Diámetro físico (3,4 a 5,6 cm) — innato (1–20), no editable." },
    { key: "altura",       abbr: "ALT", name: "Altura",       tip: "Altura vertical (0,55 a 1,55 cm) — innato (1–20), no editable." },
    { key: "peso",         abbr: "PES", name: "Peso",         tip: "Peso e inercia de golpe — innato (1–20), no editable." },
    { key: "angulo_borde", abbr: "ÁNG", name: "Ángulo borde", tip: "Inclinación del borde (1 = pared 0° GK; mayor = más elevación) — innato (1–20), no editable." },
  ];

  // Ventana física natural por posición: [min, max, pesoPenalización]
  const INNATE_PHYS_WINDOWS = {
    GK:  { diametro: [17, 20, 0.70], altura: [17, 20, 0.65], peso: [13, 17, 0.30], angulo_borde: [1, 1, 1.00] },
    DFC: { diametro: [14, 18, 0.50], altura: [14, 18, 0.50], peso: [14, 18, 0.45], angulo_borde: [10, 14, 0.35] },
    LT:  { diametro: [12, 16, 0.35], altura: [10, 14, 0.30], peso: [10, 14, 0.30], angulo_borde: [9, 11, 0.35] },
    MC:  { diametro: [12, 16, 0.35], altura: [11, 15, 0.30], peso: [12, 16, 0.30], angulo_borde: [12, 16, 0.35] },
    ARM: { diametro: [10, 14, 0.35], altura: [10, 14, 0.30], peso: [9, 13, 0.35],  angulo_borde: [10, 15, 0.35] },
    EXT: { diametro: [10, 14, 0.35], altura: [9, 13, 0.30],  peso: [8, 12, 0.35],  angulo_borde: [12, 16, 0.35] },
    DL:  { diametro: [11, 15, 0.30], altura: [13, 17, 0.40], peso: [16, 20, 0.55], angulo_borde: [4, 8, 0.50] },
  };

  function synthesizeInnatePhysicalForPos(pos, seedName, isNumberNine) {
    const posKey = normalizePos(pos);
    const useKey = (isNumberNine && posKey !== "GK" && posKey !== "DFC" && posKey !== "LT") ? "DL" : posKey;
    const win = INNATE_PHYS_WINDOWS[useKey] || INNATE_PHYS_WINDOWS.MC;
    const out = {};
    for (const k of ["diametro", "altura", "peso", "angulo_borde"]) {
      const [lo, hi] = win[k];
      if (lo === hi) {
        out[k] = lo;
      } else {
        out[k] = Math.round(clamp(seededRange(seedName || posKey, "phys:" + k, lo - 0.3, hi + 0.3), lo, hi));
      }
    }
    return out;
  }

  function getPhysicalFitDelta(attrs, pos) {
    const posKey = normalizePos(pos);
    const win = INNATE_PHYS_WINDOWS[posKey] || INNATE_PHYS_WINDOWS.MC;
    const hasAnyPhys = attrs && ["diametro", "altura", "peso", "angulo_borde"].some((k) => Number.isFinite(Number(attrs[k])));
    if (!hasAnyPhys) {
      return { moldId: DEFAULT_MOLD_BY_POS[posKey] || "estandar", cutId: DEFAULT_CUT_BY_POS[posKey] || "medio", moldDelta: 0, cutDelta: 0, totalDelta: 0 };
    }
    let pen = 0;
    let bodyPen = 0;
    let cutPen = 0;
    for (const [k, [lo, hi, w]] of Object.entries(win)) {
      const v = Number(attrs[k]);
      if (!Number.isFinite(v)) continue;
      const clampedV = clamp(v, 1, 20);
      const dist = clampedV < lo ? (lo - clampedV) : (clampedV > hi ? (clampedV - hi) : 0);
      const p = dist * w;
      pen += p;
      if (k === "angulo_borde") cutPen += p;
      else bodyPen += p;
    }
    const totalDelta = -Math.min(8, Math.round(pen));
    const moldDelta = -Math.min(8, Math.round(bodyPen));
    const cutDelta = -Math.min(8, Math.round(cutPen));
    return {
      moldId: inferMoldFromAttrs(attrs, posKey),
      cutId: inferCutFromAngle(attrs.angulo_borde, posKey === "GK"),
      moldDelta,
      cutDelta,
      totalDelta,
    };
  }

  function calculateOfficialPlayerValue(attrs, pos) {
    const weights = SKILL_WEIGHTS_BY_POS[normalizePos(pos)] || SKILL_WEIGHTS_BY_POS.MC;
    let sum = 0;
    let wSum = 0;
    for (const [k, w] of Object.entries(weights)) {
      const val = Number(attrs && attrs[k]);
      if (!Number.isFinite(val)) continue;
      sum += clamp(val, 1, 20) * w;
      wSum += w;
    }
    if (wSum <= 0) return null;
    const weightedAvg = sum / wSum;
    const skillOvr = 45 + ((weightedAvg - 1) / 19) * 54;
    const fit = getPhysicalFitDelta(attrs, pos);
    return Math.round(clamp(skillOvr + fit.totalDelta, 45, 99) * 10) / 10;
  }

  function synthesizeSkillsForRating(targetRating, pos, seedName) {
    const posKey = normalizePos(pos);
    const weights = SKILL_WEIGHTS_BY_POS[posKey] || SKILL_WEIGHTS_BY_POS.MC;
    const clampedTarget = clamp(Number(targetRating) || 74, 45, 99);
    const targetAvg = 1 + ((clampedTarget - 45) / 54) * 19;
    const keys = ["limado", "pulido", "velocidad", "dureza"];
    const skills = {};
    for (const k of keys) {
      const jitter = seededRange(seedName || posKey, "sk:" + k, -1.65, 1.65);
      skills[k] = Math.round(clamp(targetAvg + jitter, 1, 20));
    }
    // Ajuste fino para que calculateOfficialPlayerValue quede dentro de ±0.6 del puntaje objetivo
    for (let iter = 0; iter < 16; iter++) {
      const cur = calculateOfficialPlayerValue(skills, posKey);
      const diff = clampedTarget - cur;
      if (Math.abs(diff) <= 0.65) break;
      const dir = diff > 0 ? 1 : -1;
      const candidates = keys
        .filter((k) => (dir > 0 ? skills[k] < 20 : skills[k] > 1))
        .sort((ka, kb) => {
          if (dir > 0) return (skills[ka] - skills[kb]) || (weights[kb] - weights[ka]);
          return (skills[kb] - skills[ka]) || (weights[kb] - weights[ka]);
        });
      if (candidates.length === 0) break;
      skills[candidates[0]] = clamp(skills[candidates[0]] + dir, 1, 20);
    }
    return skills;
  }

  function getAttrBounds(pos, attr, ideal, isNumberNine) {
    if (attr === "angulo_borde") {
      if (pos === "GK") return [1, 1];
      if (pos === "DL" || isNumberNine) return [2, 8];
      if (pos === "LT") return [9, 11];
      return [10, 18];
    }
    const lo = 3;
    let hi = 20;
    if (attr === "velocidad" && (pos === "GK" || pos === "DL")) {
      hi = Math.min(9, Math.round(ideal + 3));
    } else if (attr !== "pulido" && attr !== "limado" && ideal < 20) {
      hi = Math.min(20, Math.round(ideal + 2));
    }
    return [lo, hi];
  }

  const SYNTH_PRIORITY = {
    limado: 1.50,
    pulido: 1.40,
    dureza: 1.05,
    velocidad: 1.00,
    peso: 0.95,
    altura: 0.90,
    diametro: 0.90,
    angulo_borde: 0.65,
  };

  function attrsToPhysics(attrs, heightBoost) {
    const a = attrs || {};
    const diam = clamp(Number(a.diametro) || 13, 1, 20);
    const alt = clamp(Number(a.altura) || 13, 1, 20);
    const peso = clamp(Number(a.peso) || 13, 1, 20);
    const pul = clamp(Number(a.pulido) || 15, 1, 20);
    const lim = clamp(Number(a.limado) || 15, 1, 20);
    const vel = clamp(Number(a.velocidad) || 13, 1, 20);
    const ang = clamp(Number(a.angulo_borde !== undefined ? a.angulo_borde : a.elevacion_tiro) || 1, 1, 20);
    const dur = clamp(Number(a.dureza) || 13, 1, 20);

    // Ángulo del borde efectivo (0..1): si angulo_borde == 1 (pared vertical 90°), NO eleva la pelota (0).
    const angNorm = ang <= 1.0 ? 0 : clamp((ang - 1) / 19, 0, 1);
    const limadoBonus = 0.85 + 0.15 * ((lim - 1) / 19);
    const maxLoftFactor = angNorm === 0 ? 0 : clamp(angNorm * limadoBonus, 0, 1);

    // Diámetro real de botón: 3.4 cm (chico) a 5.6 cm (grande) -> radio 1.70..2.80 cm
    const radius = 1.70 + ((diam - 1) / 19) * 1.10;
    // Altura Z del botón: 0.55 cm (bajo) a 1.55 cm (alto/abombado)
    const heightZ = (0.55 + ((alt - 1) / 19) * 0.95) * (heightBoost || 1.0);
    // Masa del botón: 0.65 (liviano) a 1.75 (pesado)
    const mass = 0.65 + ((peso - 1) / 19) * 1.10;
    // Rozamiento: mayor pulido = menor fricción (desliza más lejos y suave)
    const friction = 98 - ((pul - 1) / 19) * 46; // cm/s² aprox (52..98)
    // Precisión angular (Limado) y consistencia de potencia (Limado + Pulido):
    // diferencia clara y realista entre botones elite (~0.25° / ±1%) y clubes modestos (~2.2° / ±5.5%)
    const limMiss = clamp(1 - (lim - 1) / 19, 0, 1);
    const scatterRad = 0.0025 + Math.pow(limMiss, 1.15) * 0.072; // 0.0025..0.0745 rad (~0.14°..4.3°)
    const qualMiss = clamp(1 - ((lim * 0.6 + pul * 0.4) - 1) / 19, 0, 1);
    const powerScatter = 0.006 + Math.pow(qualMiss, 1.15) * 0.095; // ±0.6%..±10.1%
    // Velocidad máxima de lanzamiento de botón (cm/s)
    const maxLaunchSpeed = 128 + ((vel - 1) / 19) * 58; // 128..186 cm/s
    // Dureza / elasticidad del material: influencia sutil centrada en la física clásica (0.72 pelota / 0.78 botón)
    const dur01 = (dur - 1) / 19;
    const ballRestitution = 0.67 + dur01 * 0.10; // 0.67..0.77 (variación fina alrededor del 0.72 clásico)
    const btnRestitution = 0.73 + dur01 * 0.10;  // 0.73..0.83 (variación fina alrededor del 0.78 clásico)
    // Transferencia de potencia fiel al rango clásico (Peso + Velocidad + Pulido + aporte leve de Dureza)
    const powerIndex = clamp((peso * 0.36 + vel * 0.34 + pul * 0.18 + dur * 0.12 - 1) / 19, 0, 1);
    const shotPowerFactor = 1.08 + powerIndex * 0.40; // 1.08..1.48

    return {
      radius,
      heightZ,
      mass,
      friction,
      scatterRad,
      powerScatter,
      maxLaunchSpeed,
      ballRestitution,
      btnRestitution,
      shotPowerFactor,
      maxLoftFactor,
    };
  }

  /**
   * Resuelve los 8 atributos físicos reales de un jugador para el simulador.
   * Prioriza 100% los datos reales de la DB; sintetiza los faltantes siguiendo
   * la matriz oficial POSITION_WEIGHTS para reflejar exactamente el puntaje del jugador/club.
   */
  function resolvePlayerAttributes(rawPlayer, forceRole) {
    const name = rawPlayer.nombre_completo || rawPlayer.nombre || "Jugador";
    const pos = forceRole || normalizePos(rawPlayer.posicion_actual || rawPlayer.posicion_ideal);
    const isGK = pos === "GK";

    const clubBaseRating =
      typeof window.getTeamRating === "function" && rawPlayer.club_actual
        ? window.getTeamRating(rawPlayer.club_actual)
        : 74;
    const targetRating = clamp(
      validNum(rawPlayer.puntaje) || validNum(rawPlayer.valor) || clubBaseRating || 74,
      45,
      99
    );

    const isNumberNine =
      !isGK &&
      (pos === "DL" || (String(rawPlayer.numero_actual || "").trim() === "9" && pos !== "DFC" && pos !== "LT"));

    const explicitMold = rawPlayer.molde && BUTTON_MOLDS[rawPlayer.molde] ? rawPlayer.molde : null;
    const explicitCut = rawPlayer.corte && EDGE_CUTS[rawPlayer.corte] ? rawPlayer.corte : null;
    const hasRealShape = validNum(rawPlayer.diametro) !== null || validNum(rawPlayer.altura) !== null || validNum(rawPlayer.peso) !== null;
    const moldId = explicitMold || (hasRealShape ? inferMoldFromAttrs(rawPlayer, pos) : (DEFAULT_MOLD_BY_POS[pos] || "estandar"));
    const moldDef = BUTTON_MOLDS[moldId] || BUTTON_MOLDS.estandar;

    const rawAng = rawPlayer.angulo_borde !== undefined && rawPlayer.angulo_borde !== null
      ? validNum(rawPlayer.angulo_borde)
      : validNum(rawPlayer.elevacion_tiro);
    const cutId = isGK
      ? "pared"
      : (explicitCut || (rawAng !== null ? inferCutFromAngle(rawAng, false) : (isNumberNine ? "raso" : (DEFAULT_CUT_BY_POS[pos] || "medio"))));
    const cutDef = EDGE_CUTS[cutId] || EDGE_CUTS.medio;

    const skillKeys = ["limado", "pulido", "velocidad", "dureza"];
    const synthSkills = synthesizeSkillsForRating(targetRating, pos, name);
    const attrs = {};
    let realCount = 0;

    // 4 Habilidades entrenables (SIEMPRE más alto = mejor)
    for (const k of skillKeys) {
      const realVal = validNum(rawPlayer[k]);
      if (realVal !== null) {
        attrs[k] = Math.round(clamp(realVal, 1, 20));
        realCount++;
      } else {
        attrs[k] = synthSkills[k];
      }
    }

    // Fisonomía física innata (1–20, NO editable; impacta física 3D y OVR según posición)
    const innatePhys = synthesizeInnatePhysicalForPos(pos, name, isNumberNine);
    ["diametro", "altura", "peso"].forEach((k) => {
      const realVal = validNum(rawPlayer[k]);
      if (realVal !== null) {
        attrs[k] = Math.round(clamp(realVal, 1, 20));
        realCount++;
      } else {
        attrs[k] = innatePhys[k];
      }
    });

    if (rawAng !== null) {
      attrs.angulo_borde = Math.round(clamp(rawAng, 1, 20));
      realCount++;
    } else {
      attrs.angulo_borde = isGK ? 1 : innatePhys.angulo_borde;
    }

    const computedRating = calculateOfficialPlayerValue(attrs, pos) || Math.round(targetRating * 10) / 10;
    const visualStyle = lookupPhysicalButtonStyle(name, isGK);
    const phys = attrsToPhysics(attrs, visualStyle.heightBoost);

    return {
      raw: rawPlayer,
      name,
      shortName: getShortLabel(rawPlayer),
      number: String(rawPlayer.numero_actual || "").trim() || "",
      pos,
      naturalPos: normalizePos(rawPlayer.posicion_natural || rawPlayer.posicion_actual || forcedPos || "MC"),
      naturalPosLabel: rawPlayer.posicion_natural || rawPlayer.posicion_actual || forcedPos || "Volante",
      isGK,
      foto: rawPlayer.foto || "",
      buttonTexture: visualStyle.buttonTexture,
      rimColor: visualStyle.rimColor,
      material: visualStyle.material,
      puntaje: computedRating,
      attrs,
      moldId,
      moldDef,
      cutId,
      cutDef,
      inclinacion: Math.round(phys.maxLoftFactor * 100),
      statsSource: realCount === 8 ? "real" : realCount > 0 ? "partial" : "sim",
      realCount,
      phys,
    };
  }

  function getShortLabel(p) {
    const ap = String(p.apellido || "").trim();
    if (ap) return ap.slice(0, 12);
    const full = String(p.nombre_completo || p.nombre || "Jug").trim();
    return full.split(/\s+/)[0].slice(0, 12);
  }

  // ==================== 11 INICIAL PREDETERMINADO Y BANCO DE SUPLENTES ====================

  const DEFAULT_LINEUPS_KEY = "botonapp_default_lineups_v1";

  const FICTIONAL_FIRST_NAMES = [
    "Mateo", "Lucas", "Thiago", "Bruno", "Nicolás", "Facundo", "Santiago", "Joaquín",
    "Emiliano", "Valentín", "Tomás", "Lautaro", "Agustín", "Franco", "Ignacio", "Rodrigo",
    "Martín", "Federico", "Diego", "Gonzalo", "Sebastián", "Mauro", "Ramiro", "Ezequiel",
  ];

  const FICTIONAL_LAST_NAMES = [
    "Silva", "Pereyra", "Rodríguez", "Gómez", "Fernández", "Martínez", "López", "Sosa",
    "Acosta", "Cabrera", "Benítez", "Medina", "Vega", "Molina", "Castro", "Romero",
    "Herrera", "Vargas", "Navarro", "Peralta", "Morales", "Ríos", "Suárez", "Bianchi",
  ];

  function loadDefaultLineupsMap() {
    try {
      const raw = localStorage.getItem(DEFAULT_LINEUPS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function loadDefaultLineup(teamName) {
    if (!teamName) return null;
    const map = loadDefaultLineupsMap();
    const entry = map[teamName];
    if (!entry || typeof entry !== "object") return null;
    if (!entry.gk || !Array.isArray(entry.outfield)) return null;
    return {
      gk: String(entry.gk),
      outfield: entry.outfield.map(String),
      bench: Array.isArray(entry.bench) ? entry.bench.map(String) : null,
      formation: entry.formation ? String(entry.formation) : "",
    };
  }

  function saveDefaultLineup(teamName, lineup) {
    if (!teamName || !lineup || !lineup.gk || !Array.isArray(lineup.outfield)) return false;
    const map = loadDefaultLineupsMap();
    const prev = map[teamName] && typeof map[teamName] === "object" ? map[teamName] : {};
    map[teamName] = {
      gk: String(lineup.gk),
      outfield: lineup.outfield.slice(0, 10).map(String),
      bench: Array.isArray(lineup.bench) ? lineup.bench.slice(0, 7).map(String) : (Array.isArray(prev.bench) ? prev.bench : undefined),
      formation: lineup.formation ? String(lineup.formation) : (prev.formation || "4.3.3 Saque inicial"),
    };
    if (map[teamName].bench === undefined) delete map[teamName].bench;
    try {
      localStorage.setItem(DEFAULT_LINEUPS_KEY, JSON.stringify(map));
      return true;
    } catch (_) {
      return false;
    }
  }

  function clearDefaultLineup(teamName) {
    if (!teamName) return false;
    const map = loadDefaultLineupsMap();
    if (!map[teamName]) return false;
    delete map[teamName];
    try {
      localStorage.setItem(DEFAULT_LINEUPS_KEY, JSON.stringify(map));
      return true;
    } catch (_) {
      return false;
    }
  }

  function hasDefaultLineup(teamName) {
    return !!loadDefaultLineup(teamName);
  }

  function makeFictionalPlayer(teamName, idx, pos, number) {
    const h1 = hashStr(`${teamName}:fict:${idx}:fn`);
    const h2 = hashStr(`${teamName}:fict:${idx}:ln`);
    const first = FICTIONAL_FIRST_NAMES[h1 % FICTIONAL_FIRST_NAMES.length];
    const last = FICTIONAL_LAST_NAMES[h2 % FICTIONAL_LAST_NAMES.length];
    const fullName = `${first} ${last}`;
    const rating = Math.round(67 + (hashStr(`${teamName}:fict:${idx}:rt`) % 9)); // 67..75
    const resolved = resolvePlayerAttributes(
      {
        nombre_completo: fullName,
        apellido: last,
        posicion_actual: pos,
        numero_actual: String(number),
        puntaje: rating,
      },
      pos
    );
    resolved.isFictional = true;
    resolved.playerKey = `fict_${teamName}_${idx}_${number}`;
    return resolved;
  }

  /**
   * Devuelve 11 descriptores visuales y tácticos (slot 0 = GK, slots 1..10 = campo)
   * para la formación elegida (integrada o guardada en localStorage).
   */
  function getFormationSlotDescriptors(formationName) {
    let rawSlots = null;
    let isFullPitch = false;

    if (BG.Rules && typeof BG.Rules.listSavedFormations === "function") {
      const list = BG.Rules.listSavedFormations();
      const norm = (s) => String(s || "").toLowerCase().replace(/[-_.\s]+/g, " ").trim();
      const target = norm(formationName);
      const found = list.find((f) => norm(f.name) === target || f.id === formationName);
      if (found && Array.isArray(found.slots) && found.slots.length >= 11) {
        rawSlots = found.slots;
        isFullPitch = !!found.fullPitch;
      }
    }
    if (!rawSlots) {
      const entry = FORMATIONS[formationName] || FORMATIONS["4.3.3 Saque inicial"];
      if (Array.isArray(entry)) {
        rawSlots = entry;
        isFullPitch = false;
      } else if (entry && Array.isArray(entry.slots)) {
        rawSlots = entry.slots;
        isFullPitch = !!entry.fullPitch;
      }
    }
    if (!rawSlots || rawSlots.length < 11) {
      const fb = FORMATIONS["4.3.3 Saque inicial"];
      rawSlots = fb && Array.isArray(fb.slots) ? fb.slots : [];
      isFullPitch = true;
    }

    const slots11 = rawSlots.slice(0, 11);
    const maxFx = Math.max(0.45, ...slots11.slice(1).map((s) => Number(s.fx) || 0.4));

    const ROLE_NAMES = {
      GK: "Golero",
      DFC: "Def. Central",
      LT: "Lateral",
      MC: "Volante",
      ARM: "Enganche",
      EXT: "Extremo",
      DL: "Delantero (9)",
    };
    const ROLE_SHORT = {
      GK: "GK",
      DFC: "DFC",
      LT: "LT",
      MC: "MC",
      ARM: "ARM",
      EXT: "EXT",
      DL: "DL",
    };

    const inferRole = (s, idx) => {
      if (idx === 0) return "GK";
      if (s.role && ROLE_NAMES[s.role]) return s.role;
      const relX = (Number(s.fx) || 0.3) / maxFx;
      const fy = Number(s.fy) || 0.5;
      if (relX < 0.36) return (fy < 0.24 || fy > 0.76) ? "LT" : "DFC";
      if (relX < 0.72) return (fy >= 0.4 && fy <= 0.6 && relX > 0.52) ? "ARM" : "MC";
      return (fy >= 0.38 && fy <= 0.62) ? "DL" : "EXT";
    };

    return slots11.map((s, idx) => {
      const role = inferRole(s, idx);
      const fy = clamp(Number(s.fy) || 0.5, 0.01, 0.99);
      const fx = clamp(Number(s.fx) || 0, 0, 1);

      let zoneTag = "";
      if (idx > 0) {
        if (fy < 0.34) zoneTag = "Arr";
        else if (fy > 0.66) zoneTag = "Abj";
        else zoneTag = "Cen";
      }

      // Coordenadas reales 1:1 sin clamp artificial en fx para que el golero (0.00)
      // quede sobre la línea del arco y los centrales (0.028) bien pegados detrás/al costado.
      let px;
      if (isFullPitch) {
        px = Math.round(fx * 1000) / 10;
      } else {
        px = Math.round(clamp(fx * 48, 0, 48) * 10) / 10;
      }
      const py = Math.round(fy * 1000) / 10;

      return {
        slotIndex: idx,
        role,
        shortRole: ROLE_SHORT[role] || role,
        label: idx === 0 ? "Golero" : `${ROLE_NAMES[role] || role}${zoneTag ? ` (${zoneTag})` : ""}`,
        px,
        py,
        fx,
        fy,
        isFullPitch,
      };
    });
  }

  function posAffinityScore(playerPos, slotRole) {
    const p = normalizePos(playerPos);
    if (p === slotRole) return 100;
    const compat = {
      DFC: { LT: 72, MC: 45, ARM: 20, EXT: 10, DL: 10, GK: 5 },
      LT:  { DFC: 70, MC: 62, EXT: 48, ARM: 35, DL: 25, GK: 5 },
      MC:  { ARM: 82, LT: 60, DFC: 52, EXT: 55, DL: 45, GK: 5 },
      ARM: { MC: 84, EXT: 74, DL: 68, LT: 45, DFC: 25, GK: 5 },
      EXT: { DL: 88, ARM: 74, MC: 52, LT: 45, DFC: 15, GK: 5 },
      DL:  { EXT: 88, ARM: 72, MC: 48, LT: 30, DFC: 15, GK: 5 },
      GK:  { DFC: 20, MC: 10, LT: 10, ARM: 5, EXT: 5, DL: 5 },
    };
    return (compat[p] && compat[p][slotRole]) || 10;
  }

  /**
   * Ordena un grupo de 10 jugadores de campo para ubicar a cada uno en el puesto
   * de la formación más afín a su posición natural.
   */
  function autoOrderPlayersToFormation(players10, formationName) {
    const descs = getFormationSlotDescriptors(formationName).slice(1);
    const pool = players10.slice();
    const result = new Array(10).fill(null);

    // Emparejamiento greedy por mayor afinidad (exactos primero, luego más compatibles)
    const pairs = [];
    for (let sIdx = 0; sIdx < descs.length; sIdx++) {
      for (let pIdx = 0; pIdx < pool.length; pIdx++) {
        const p = pool[pIdx];
        if (!p) continue;
        const score = posAffinityScore(p.pos, descs[sIdx].role) + (p.puntaje || 70) * 0.05;
        pairs.push({ sIdx, pIdx, score });
      }
    }
    pairs.sort((a, b) => b.score - a.score);
    const usedSlots = new Set();
    const usedPlayers = new Set();
    for (const pair of pairs) {
      if (usedSlots.has(pair.sIdx) || usedPlayers.has(pair.pIdx)) continue;
      result[pair.sIdx] = pool[pair.pIdx];
      usedSlots.add(pair.sIdx);
      usedPlayers.add(pair.pIdx);
      if (usedSlots.size === 10) break;
    }
    // Completar cualquier hueco residual
    let remIdx = 0;
    for (let i = 0; i < 10; i++) {
      if (!result[i]) {
        while (remIdx < pool.length && usedPlayers.has(remIdx)) remIdx++;
        if (remIdx < pool.length) {
          result[i] = pool[remIdx];
          usedPlayers.add(remIdx);
        }
      }
    }
    return result;
  }

  /**
   * Construye el plantel completo de partido para un club:
   * - 11 titulares (1 golero + 10 de campo en orden de posición exacto), respetando selección personalizada o 11 predeterminado guardado.
   * - Banco de suplentes: TODOS los jugadores reales restantes del plantel.
   *   Si hay menos de 7 suplentes reales, completa automáticamente hasta 7 con jugadores ficticios nuevos.
   */
  function buildMatchRoster(teamName, dbPlayers, customLineup, suspendedNames, formationName) {
    const suspSet = new Set(Array.isArray(suspendedNames) ? suspendedNames : []);
    const list = Array.isArray(dbPlayers) ? dbPlayers.slice() : [];

    const allResolved = list.map((p, idx) => {
      const r = resolvePlayerAttributes(p);
      r.isFictional = false;
      r.playerKey = r.name || `real_${idx}`;
      return r;
    });

    const suspended = allResolved.filter((p) => suspSet.has(p.name));
    const available = allResolved.filter((p) => !suspSet.has(p.name));

    // Ordenar para selección automática (prioriza stats reales, foto y mejor puntaje)
    available.sort((a, b) => {
      if (b.realCount !== a.realCount) return b.realCount - a.realCount;
      if ((b.foto ? 1 : 0) !== (a.foto ? 1 : 0)) return (b.foto ? 1 : 0) - (a.foto ? 1 : 0);
      return b.puntaje - a.puntaje;
    });

    const defaultLineup = loadDefaultLineup(teamName);
    const activeLineup = customLineup || defaultLineup || null;
    const usedCustom = !!customLineup;
    const usedDefault = !customLineup && !!defaultLineup;

    const remaining = available.slice();
    const takeByName = (targetName) => {
      if (!targetName) return null;
      const idx = remaining.findIndex((p) => p.name === targetName || p.playerKey === targetName);
      if (idx < 0) return null;
      return remaining.splice(idx, 1)[0];
    };

    const usedNums = new Set(allResolved.map((p) => p.number).filter(Boolean));
    let fillerNum = 2;
    const allocNum = (preferred) => {
      if (preferred && !usedNums.has(String(preferred))) {
        usedNums.add(String(preferred));
        return String(preferred);
      }
      while (usedNums.has(String(fillerNum))) fillerNum++;
      usedNums.add(String(fillerNum));
      return String(fillerNum);
    };

    let fictCounter = 1;

    // 1. Elegir Golero titular (slot 0)
    let gk = null;
    if (activeLineup && activeLineup.gk) {
      const chosenGk = takeByName(activeLineup.gk);
      if (chosenGk) {
        gk = chosenGk.isGK ? chosenGk : Object.assign(resolvePlayerAttributes(chosenGk.raw, "GK"), { isFictional: false, playerKey: chosenGk.playerKey });
      }
    }
    if (!gk) {
      let gkIdx = remaining.findIndex((p) => p.isGK || p.number === "1");
      if (gkIdx >= 0) {
        const picked = remaining.splice(gkIdx, 1)[0];
        gk = picked.isGK ? picked : Object.assign(resolvePlayerAttributes(picked.raw, "GK"), { isFictional: false, playerKey: picked.playerKey });
      } else if (remaining.length > 0) {
        let bestIdx = 0;
        let bestScore = -1;
        remaining.forEach((p, idx) => {
          const s = p.attrs.diametro + p.attrs.altura;
          if (s > bestScore) { bestScore = s; bestIdx = idx; }
        });
        const picked = remaining.splice(bestIdx, 1)[0];
        gk = Object.assign(resolvePlayerAttributes(picked.raw, "GK"), { isFictional: false, playerKey: picked.playerKey });
      } else {
        gk = makeFictionalPlayer(teamName, fictCounter++, "GK", allocNum("1"));
      }
    }
    if (!gk.number) gk.number = allocNum("1");

    // 2. Elegir 10 jugadores de campo titulares preservando exactamente el puesto (slot 1..10)
    const slotDescs = getFormationSlotDescriptors(formationName || "4.3.3 Saque inicial").slice(1);
    const outfieldSlots = new Array(10).fill(null);
    const hasExplicitOrder = !!(activeLineup && Array.isArray(activeLineup.outfield) && activeLineup.outfield.length > 0);

    if (hasExplicitOrder) {
      for (let i = 0; i < Math.min(10, activeLineup.outfield.length); i++) {
        const p = takeByName(activeLineup.outfield[i]);
        if (p) {
          if (p.isGK) {
            const asField = resolvePlayerAttributes(p.raw, slotDescs[i]?.role || "DFC");
            asField.isFictional = false;
            asField.playerKey = p.playerKey;
            outfieldSlots[i] = asField;
          } else {
            outfieldSlots[i] = p;
          }
        }
      }
    }

    // Completar puestos vacíos (o todo el 11 si es automático) priorizando afinidad con cada puesto
    for (let i = 0; i < 10; i++) {
      if (outfieldSlots[i]) continue;
      if (remaining.length > 0) {
        const wantRole = slotDescs[i] ? slotDescs[i].role : "MC";
        let bestIdx = 0;
        if (hasExplicitOrder) {
          // Si faltó solo 1 jugador (ej. sancionado), buscar el mejor reemplazo afín a ese puesto
          let bestScore = -1e9;
          remaining.forEach((cand, idx) => {
            const s = (cand.isGK ? -200 : 0) + posAffinityScore(cand.pos, wantRole) * 1.4 + (cand.puntaje || 70);
            if (s > bestScore) { bestScore = s; bestIdx = idx; }
          });
        } else {
          const nonGkIdx = remaining.findIndex((p) => !p.isGK);
          bestIdx = nonGkIdx >= 0 ? nonGkIdx : 0;
        }
        const p = remaining.splice(bestIdx, 1)[0];
        if (p.isGK) {
          const asField = resolvePlayerAttributes(p.raw, wantRole);
          asField.isFictional = false;
          asField.playerKey = p.playerKey;
          outfieldSlots[i] = asField;
        } else {
          outfieldSlots[i] = p;
        }
      } else {
        const pos = (slotDescs[i] && slotDescs[i].role) || "MC";
        outfieldSlots[i] = makeFictionalPlayer(teamName, fictCounter++, pos, allocNum());
      }
    }

    // Si fue selección automática (sin 11 guardado), ordenar los 10 titulares según su posición natural en la formación
    const outfield = hasExplicitOrder ? outfieldSlots : autoOrderPlayersToFormation(outfieldSlots, formationName || "4.3.3 Saque inicial");

    outfield.forEach((p) => {
      if (!p.number) p.number = allocNum();
    });

    // 3. Armar banco oficial de 7 suplentes (prioriza bench guardado; si faltan por suspensión/titularidad,
    //    incorpora automáticamente desde los 3 No Convocados SIN inventar jugadores si el club ya tiene >=18).
    const MAX_MATCH_BENCH = 7;
    const bench = [];
    const savedBenchList = activeLineup && Array.isArray(activeLineup.bench) ? activeLineup.bench : null;
    if (savedBenchList && savedBenchList.length > 0) {
      for (let i = 0; i < savedBenchList.length && bench.length < MAX_MATCH_BENCH; i++) {
        const picked = takeByName(savedBenchList[i]);
        if (picked) bench.push(picked);
      }
    }

    // Completar hasta 7 suplentes con los disponibles restantes (No Convocados), priorizando 1 GK suplente
    if (bench.length < MAX_MATCH_BENCH && remaining.length > 0) {
      if (!bench.some((p) => p.isGK)) {
        const gkRemIdx = remaining.findIndex((p) => p.isGK);
        if (gkRemIdx >= 0) bench.push(remaining.splice(gkRemIdx, 1)[0]);
      }
      while (bench.length < MAX_MATCH_BENCH && remaining.length > 0) {
        bench.push(remaining.shift());
      }
    }

    // Los jugadores reales que sobran después de completar 11+7 quedan como No Convocados
    const reserves = remaining.map((p) => {
      if (!p.number) p.number = allocNum();
      return p;
    });
    bench.forEach((p) => {
      if (!p.number) p.number = allocNum();
    });
    const realBenchCount = bench.length;

    // 4. Solo inventar suplentes ficticios si el club base ni siquiera tiene 18 jugadores en total.
    const fullSquadSize = Math.max(allResolved.length, 18);
    const totalSuspendedCount = suspSet.size;
    const targetBenchMin = Math.min(MAX_MATCH_BENCH, Math.max(0, fullSquadSize - 11 - totalSuspendedCount));

    const benchFillRoles = ["GK", "DFC", "LT", "MC", "ARM", "EXT", "EXT"];
    let fictionalBenchCount = 0;
    let safetyGuard = 0;
    while (bench.length < targetBenchMin && safetyGuard < 30) {
      safetyGuard++;
      const hasBenchGk = bench.some((p) => p.isGK);
      const roleIdx = bench.length;
      const pos = !hasBenchGk ? "GK" : (benchFillRoles[roleIdx] === "GK" ? "MC" : benchFillRoles[roleIdx] || "MC");
      const preferredNum = pos === "GK" ? "12" : null;
      const cand = makeFictionalPlayer(teamName, fictCounter++, pos, allocNum(preferredNum));
      if (suspSet.has(cand.name)) continue;
      bench.push(cand);
      fictionalBenchCount++;
    }

    // Garantizar al menos 1 golero suplente en el banco (si había uno en No Convocados ya se subió arriba)
    if (!bench.some((p) => p.isGK)) {
      const backupGk = makeFictionalPlayer(teamName, fictCounter++, "GK", allocNum("12"));
      if (bench.length >= MAX_MATCH_BENCH) {
        const displaced = bench.pop();
        if (displaced && !displaced.isFictional) reserves.unshift(displaced);
      }
      bench.unshift(backupGk);
      fictionalBenchCount++;
    } else {
      bench.sort((a, b) => (b.isGK ? 1 : 0) - (a.isGK ? 1 : 0));
    }

    return {
      starters: [gk, ...outfield],
      bench,
      reserves,
      suspended,
      usedDefault,
      usedCustom,
      realBenchCount,
      fictionalBenchCount,
      formationName: (activeLineup && activeLineup.formation) || formationName || "4.3.3 Saque inicial",
    };
  }

  /**
   * Selecciona un 11 titular (1 golero + 10 de campo) para un equipo.
   * Mantiene compatibilidad directa delegando en buildMatchRoster.
   */
  function buildSquadEleven(teamName, dbPlayers, customLineup, suspendedNames) {
    return buildMatchRoster(teamName, dbPlayers, customLineup, suspendedNames).starters;
  }

  /**
   * Formaciones tácticas iniciales (en campo propio, fuera del círculo central).
   * side = -1 (ataca hacia derecha, campo propio x ∈ [0, 82.5])
   * side = +1 (ataca hacia izquierda, campo propio x ∈ [82.5, 165])
   */
  const FORMATIONS = {
    "4.3.3 Saque inicial": {
      fullPitch: true,
      slots: [
        { role: "GK",  fx: 0.00,  fy: 0.50 },
        { role: "DFC", fx: 0.028, fy: 0.425 },
        { role: "DFC", fx: 0.028, fy: 0.575 },
        { role: "LT",  fx: 0.065, fy: 0.09 },
        { role: "LT",  fx: 0.065, fy: 0.91 },
        { role: "MC",  fx: 0.19,  fy: 0.27 },
        { role: "MC",  fx: 0.20,  fy: 0.50 },
        { role: "MC",  fx: 0.19,  fy: 0.73 },
        { role: "EXT", fx: 0.46,  fy: 0.10 },
        { role: "DL",  fx: 0.41,  fy: 0.50 },
        { role: "EXT", fx: 0.46,  fy: 0.90 },
      ],
    },
    "4.3.3 Saque arco ofensivo": {
      fullPitch: true,
      slots: [
        { role: "GK",  fx: 0.00,  fy: 0.50 },
        { role: "DFC", fx: 0.028, fy: 0.43 },
        { role: "DFC", fx: 0.028, fy: 0.57 },
        { role: "LT",  fx: 0.055, fy: 0.11 },
        { role: "LT",  fx: 0.045, fy: 0.88 },
        { role: "MC",  fx: 0.165, fy: 0.28 },
        { role: "MC",  fx: 0.125, fy: 0.50 },
        { role: "MC",  fx: 0.160, fy: 0.70 },
        { role: "EXT", fx: 0.54,  fy: 0.09 },
        { role: "DL",  fx: 0.78,  fy: 0.50 },
        { role: "EXT", fx: 0.56,  fy: 0.89 },
      ],
    },
    "4.3.3 Saque arco defensivo": {
      fullPitch: true,
      slots: [
        { role: "GK",  fx: 0.00,  fy: 0.50 },
        { role: "DFC", fx: 0.028, fy: 0.43 },
        { role: "DFC", fx: 0.028, fy: 0.57 },
        { role: "LT",  fx: 0.055, fy: 0.11 },
        { role: "LT",  fx: 0.045, fy: 0.91 },
        { role: "MC",  fx: 0.165, fy: 0.28 },
        { role: "MC",  fx: 0.155, fy: 0.50 },
        { role: "MC",  fx: 0.145, fy: 0.70 },
        { role: "EXT", fx: 0.54,  fy: 0.09 },
        { role: "DL",  fx: 0.63,  fy: 0.50, alignBallY: true },
        { role: "EXT", fx: 0.56,  fy: 0.91 },
      ],
    },
  };

  // Paleta de alto contraste sobre mesa verde (sin verde para no camuflarse con el campo)
  const TEAM_PALETTES = [
    { name: "Azul",     group: "blue",   primary: "#0284c7", secondary: "#f8fafc", accent: "#38bdf8", dark: "#0c4a6e" },
    { name: "Rojo",     group: "red",    primary: "#dc2626", secondary: "#fef2f2", accent: "#f87171", dark: "#7f1d1d" },
    { name: "Amarillo", group: "yellow", primary: "#eab308", secondary: "#0f172a", accent: "#fde047", dark: "#854d0e" },
    { name: "Blanco",   group: "white",  primary: "#e2e8f0", secondary: "#0f172a", accent: "#ffffff", dark: "#64748b" },
    { name: "Violeta",  group: "purple", primary: "#9333ea", secondary: "#faf5ff", accent: "#c084fc", dark: "#581c87" },
    { name: "Naranja",  group: "orange", primary: "#ea580c", secondary: "#fff7ed", accent: "#fb923c", dark: "#7c2d12" },
    { name: "Negro",    group: "dark",   primary: "#334155", secondary: "#f8fafc", accent: "#94a3b8", dark: "#0f172a" },
    { name: "Fucsia",   group: "pink",   primary: "#db2777", secondary: "#fdf2f8", accent: "#f472b6", dark: "#831843" },
  ];

  // Paletas de alto contraste para goleros (regla de 4 colores distintos: 10 propios, GK propio, 10 rivales, GK rival)
  const GK_PALETTES = [
    { name: "Dorado",  group: "yellow", main: "#eab308", bright: "#fde047", dark: "#a16207", hex: 0xeab308, brightHex: 0xfde047 },
    { name: "Cian",    group: "cyan",   main: "#06b6d4", bright: "#22d3ee", dark: "#0e7490", hex: 0x06b6d4, brightHex: 0x22d3ee },
    { name: "Magenta", group: "pink",   main: "#ec4899", bright: "#f472b6", dark: "#9d174d", hex: 0xec4899, brightHex: 0xf472b6 },
    { name: "Violeta", group: "purple", main: "#a855f7", bright: "#c084fc", dark: "#6b21a8", hex: 0xa855f7, brightHex: 0xc084fc },
    { name: "Blanco",  group: "white",  main: "#e2e8f0", bright: "#ffffff", dark: "#64748b", hex: 0xe2e8f0, brightHex: 0xffffff },
    { name: "Naranja", group: "orange", main: "#f97316", bright: "#fb923c", dark: "#9a3412", hex: 0xf97316, brightHex: 0xfb923c },
    { name: "Negro",   group: "dark",   main: "#334155", bright: "#cbd5e1", dark: "#0f172a", hex: 0x334155, brightHex: 0xcbd5e1 },
    { name: "Rojo",    group: "red",    main: "#ef4444", bright: "#f87171", dark: "#991b1b", hex: 0xef4444, brightHex: 0xf87171 },
    { name: "Azul",    group: "blue",   main: "#2563eb", bright: "#60a5fa", dark: "#1e3a8a", hex: 0x2563eb, brightHex: 0x60a5fa },
  ];

  // Grupos visualmente parecidos que no deben enfrentarse entre sí (ni entre los 4 conjuntos del partido)
  const CLASH_GROUPS = {
    red: ["red", "orange", "pink"],
    orange: ["orange", "red", "yellow"],
    pink: ["pink", "red", "purple"],
    purple: ["purple", "pink", "blue"],
    blue: ["blue", "cyan", "purple"],
    cyan: ["cyan", "blue"],
    dark: ["dark"],
    yellow: ["yellow", "orange"],
    white: ["white"],
  };

  function groupsClash(g1, g2) {
    if (!g1 || !g2) return false;
    if (g1 === g2) return true;
    const c1 = CLASH_GROUPS[g1] || [g1];
    const c2 = CLASH_GROUPS[g2] || [g2];
    return c1.includes(g2) || c2.includes(g1);
  }

  function getTeamPalette(teamName, fallbackIndex) {
    const h = hashStr(teamName || "club");
    const pal = TEAM_PALETTES[(h + (fallbackIndex || 0)) % TEAM_PALETTES.length];
    return { ...pal };
  }

  function getContrastingGkPalettes(pal1, pal2) {
    const g1 = pal1 && pal1.group;
    const g2 = pal2 && pal2.group;
    const gk1 =
      GK_PALETTES.find((p) => !groupsClash(p.group, g1) && !groupsClash(p.group, g2)) ||
      GK_PALETTES.find((p) => p.group !== g1 && p.group !== g2) ||
      GK_PALETTES[0];
    const gk2 =
      GK_PALETTES.find((p) => !groupsClash(p.group, g1) && !groupsClash(p.group, g2) && !groupsClash(p.group, gk1.group)) ||
      GK_PALETTES.find((p) => p.group !== g1 && p.group !== g2 && p.group !== gk1.group) ||
      GK_PALETTES[1];
    return [{ ...gk1 }, { ...gk2 }];
  }

  function getContrastingTeamPalettes(team1Name, team2Name) {
    const pal1 = getTeamPalette(team1Name, 0);
    let pal2 = getTeamPalette(team2Name, 3);
    if (groupsClash(pal1.group, pal2.group)) {
      const h2 = hashStr(team2Name || "rival");
      const candidates = TEAM_PALETTES.filter((p) => !groupsClash(pal1.group, p.group));
      pal2 = { ...(candidates[h2 % candidates.length] || TEAM_PALETTES[1]) };
    }
    const [gk1, gk2] = getContrastingGkPalettes(pal1, pal2);
    pal1.gkPalette = gk1;
    pal2.gkPalette = gk2;
    return [pal1, pal2];
  }

  function computeBestXIByCurrentOvr(allPlayers, formationName, suspendedNames) {
    const suspSet = new Set(Array.isArray(suspendedNames) ? suspendedNames : []);
    const list = (Array.isArray(allPlayers) ? allPlayers : []).filter((p) => p && !suspSet.has(p.name));
    const slotDescs = getFormationSlotDescriptors(formationName || "4.3.3 Saque inicial");
    const getNatPos = (p) => normalizePos(p.naturalPos || p.pos || (p.raw && (p.raw.posicion_natural || p.raw.posicion_actual)) || "MC");
    const curOvrForRole = (p, role) => {
      const baseOvr = Number(p.puntaje) || 60;
      if (p.attrs && typeof calculateOfficialPlayerValue === "function") {
        const v = calculateOfficialPlayerValue(p.attrs, role);
        if (Number.isFinite(v)) return v;
      }
      return baseOvr;
    };
    const scoreForSlot = (p, slotRole) => {
      const nat = getNatPos(p);
      const isGkP = !!p.isGK || nat === "GK";
      if (slotRole === "GK") return curOvrForRole(p, "GK") + (isGkP ? 35 : -50);
      const aff = posAffinityScore(nat, slotRole);
      return curOvrForRole(p, slotRole) + aff * 0.14 + (isGkP ? -50 : 0);
    };

    const used = new Set();
    const starters = new Array(11).fill(null);

    // 1. Slot 0: Mejor arquero disponible por OVR actual
    let bestGk = null;
    let bestGkScore = -1e9;
    for (const p of list) {
      const sc = scoreForSlot(p, "GK");
      if (sc > bestGkScore) { bestGkScore = sc; bestGk = p; }
    }
    if (bestGk) {
      starters[0] = bestGk;
      used.add(bestGk.playerKey || bestGk.name);
    }

    // 2. Slots 1..10: Asignación greedy inicial (mejor afinidad + OVR actual, sin potencial)
    const pairs = [];
    for (let sIdx = 1; sIdx < Math.min(11, slotDescs.length); sIdx++) {
      const role = slotDescs[sIdx].role || slotDescs[sIdx].shortRole || "MC";
      for (const p of list) {
        const pk = p.playerKey || p.name;
        if (used.has(pk)) continue;
        pairs.push({ sIdx, p, pk, score: scoreForSlot(p, role) });
      }
    }
    pairs.sort((a, b) => b.score - a.score);
    for (const pair of pairs) {
      if (starters[pair.sIdx] || used.has(pair.pk)) continue;
      starters[pair.sIdx] = pair.p;
      used.add(pair.pk);
    }
    for (let sIdx = 1; sIdx < 11; sIdx++) {
      if (!starters[sIdx]) {
        const rem = list.find((p) => !used.has(p.playerKey || p.name));
        if (rem) { starters[sIdx] = rem; used.add(rem.playerKey || rem.name); }
      }
    }

    // 3. Refinamiento 2-opt (swaps entre titulares y con el banco)
    let improved = true;
    for (let pass = 0; pass < 12 && improved; pass++) {
      improved = false;
      for (let i = 1; i < 11; i++) {
        if (!starters[i]) continue;
        const ri = (slotDescs[i] && (slotDescs[i].role || slotDescs[i].shortRole)) || "MC";
        // Intercambio entre dos titulares
        for (let j = i + 1; j < 11; j++) {
          if (!starters[j]) continue;
          const rj = (slotDescs[j] && (slotDescs[j].role || slotDescs[j].shortRole)) || "MC";
          const cur = scoreForSlot(starters[i], ri) + scoreForSlot(starters[j], rj);
          const swp = scoreForSlot(starters[j], ri) + scoreForSlot(starters[i], rj);
          if (swp > cur + 0.01) {
            const tmp = starters[i]; starters[i] = starters[j]; starters[j] = tmp;
            improved = true;
          }
        }
        // Intercambio con suplente/reserva
        for (const cand of list) {
          const ck = cand.playerKey || cand.name;
          if (used.has(ck)) continue;
          const cur = scoreForSlot(starters[i], ri);
          const nxt = scoreForSlot(cand, ri);
          if (nxt > cur + 0.01) {
            const old = starters[i];
            used.delete(old.playerKey || old.name);
            starters[i] = cand;
            used.add(ck);
            improved = true;
          }
        }
      }
    }

    // 4. Suplentes (7: 1 arquero suplente + 6 mejores de campo por OVR actual) y reservas
    const remAll = list.filter((p) => !used.has(p.playerKey || p.name));
    const remGks = remAll.filter((p) => p.isGK || getNatPos(p) === "GK").sort((a, b) => (Number(b.puntaje) || 0) - (Number(a.puntaje) || 0));
    const remField = remAll.filter((p) => !(p.isGK || getNatPos(p) === "GK")).sort((a, b) => (Number(b.puntaje) || 0) - (Number(a.puntaje) || 0));
    const bench = [];
    if (remGks.length > 0) bench.push(remGks.shift());
    while (bench.length < 7 && remField.length > 0) bench.push(remField.shift());
    while (bench.length < 7 && remGks.length > 0) bench.push(remGks.shift());
    const reserves = remField.concat(remGks);

    const active11 = starters.filter(Boolean);
    const avgOvr = active11.length
      ? Math.round(active11.reduce((acc, p) => acc + (Number(p.puntaje) || 60), 0) / active11.length)
      : 60;
    return { starters, bench, reserves, avgOvr };
  }

  const POS_SHORT_I18N = {
    es: { GK: "ARQ", DFC: "DFC", LT: "LAT", MC: "MC", ARM: "ENG", EXT: "EXT", DL: "DEL" },
    en: { GK: "GK",  DFC: "CB",  LT: "FB",  MC: "CM", ARM: "AM",  EXT: "WG",  DL: "ST"  },
    pt: { GK: "GOL", DFC: "ZAG", LT: "LAT", MC: "MC", ARM: "MEI", EXT: "PON", DL: "ATA" },
  };
  const POS_NAME_I18N = {
    es: { GK: "Arquero", DFC: "Def. Central", LT: "Lateral", MC: "Volante", ARM: "Enganche", EXT: "Extremo", DL: "Delantero" },
    en: { GK: "Goalkeeper", DFC: "Center-Back", LT: "Full-Back", MC: "Midfielder", ARM: "Playmaker", EXT: "Winger", DL: "Striker" },
    pt: { GK: "Goleiro", DFC: "Zagueiro", LT: "Lateral", MC: "Meio-Campista", ARM: "Meia", EXT: "Ponta", DL: "Atacante" },
  };
  const ZONE_SHORT_I18N = {
    es: { Arr: "Arr", Abj: "Abj", Cen: "Cen" },
    en: { Arr: "Top", Abj: "Bot", Cen: "Cen" },
    pt: { Arr: "Sup", Abj: "Inf", Cen: "Cen" },
  };
  const POS_GROUP_I18N = {
    es: { ALL: "Todos", GK: "ARQ", DEF: "DEF", MED: "MED", FWD: "DEL" },
    en: { ALL: "All",   GK: "GK",  DEF: "DEF", MED: "MID", FWD: "FWD" },
    pt: { ALL: "Todos", GK: "GOL", DEF: "DEF", MED: "MEI", FWD: "ATA" },
  };

  function getActiveLang() {
    const raw = (window.BotonI18n && typeof window.BotonI18n.getLang === "function")
      ? window.BotonI18n.getLang()
      : "es";
    return POS_SHORT_I18N[raw] ? raw : "es";
  }

  function formatPosShort(posOrCode) {
    const code = normalizePos(posOrCode);
    const tbl = POS_SHORT_I18N[getActiveLang()] || POS_SHORT_I18N.es;
    return tbl[code] || code;
  }

  function formatPosName(posOrCode) {
    const code = normalizePos(posOrCode);
    const tbl = POS_NAME_I18N[getActiveLang()] || POS_NAME_I18N.es;
    return tbl[code] || code;
  }

  function formatPosGroupShort(groupKey) {
    const tbl = POS_GROUP_I18N[getActiveLang()] || POS_GROUP_I18N.es;
    return tbl[groupKey] || groupKey;
  }

  function formatSlotLabel(slotDesc) {
    if (!slotDesc) return "";
    const role = normalizePos(slotDesc.role || slotDesc.shortRole || "MC");
    const shortTxt = formatPosShort(role);
    if (slotDesc.slotIndex === 0 || role === "GK") return shortTxt;
    const fy = Number.isFinite(Number(slotDesc.fy)) ? Number(slotDesc.fy) : ((Number(slotDesc.py) || 50) / 100);
    const zoneKey = fy < 0.34 ? "Arr" : fy > 0.66 ? "Abj" : "Cen";
    const zTbl = ZONE_SHORT_I18N[getActiveLang()] || ZONE_SHORT_I18N.es;
    return `${shortTxt} (${zTbl[zoneKey] || zoneKey})`;
  }

  function computeSlotEffectiveOvr(playerObj, slotRole) {
    const p = playerObj || {};
    const nat = normalizePos(p.posicion_natural || p.naturalPos || p.posicion_actual || p.pos || slotRole);
    const role = normalizePos(slotRole);
    const attrs = p.attrs || p;
    const baseNatRaw = calculateOfficialPlayerValue(attrs, nat);
    const natInt = clamp(Math.round(Number.isFinite(baseNatRaw) ? baseNatRaw : (Number(p.puntaje) || 60)), 45, 99);
    const roleRaw = calculateOfficialPlayerValue(attrs, role);
    const roleOvr = Number.isFinite(roleRaw) ? roleRaw : natInt;
    const aff = posAffinityScore(nat, role);
    let oopPenalty = 0;
    if (nat === "GK" && role !== "GK") oopPenalty = 16;
    else if (nat !== "GK" && role === "GK") oopPenalty = 18;
    else if (aff < 100) oopPenalty = Math.round(((100 - aff) / 90) * 10);
    const effInt = aff >= 100 ? natInt : Math.min(natInt, clamp(Math.round(roleOvr - oopPenalty), 40, 99));
    return { natCode: nat, slotCode: role, affinity: aff, natOvr: natInt, effOvr: effInt, delta: effInt - natInt };
  }

  BG.Attributes = {
    POSITION_WEIGHTS,
    SKILL_DEFS,
    SKILL_WEIGHTS_BY_POS,
    BUTTON_MOLDS,
    EDGE_CUTS,
    DEFAULT_MOLD_BY_POS,
    DEFAULT_CUT_BY_POS,
    PHYSICAL_ATTR_DEFS,
    INNATE_PHYS_WINDOWS,
    synthesizeInnatePhysicalForPos,
    getPhysicalFitDelta,
    inferMoldFromAttrs,
    inferCutFromAngle,
    applyMoldAndCutToPlayer,
    synthesizeSkillsForRating,
    calculateOfficialPlayerValue,
    attrsToPhysics,
    resolvePlayerAttributes,
    buildMatchRoster,
    buildSquadEleven,
    getFormationSlotDescriptors,
    autoOrderPlayersToFormation,
    posAffinityScore,
    computeBestXIByCurrentOvr,
    formatPosShort,
    formatPosName,
    formatPosGroupShort,
    formatSlotLabel,
    computeSlotEffectiveOvr,
    loadDefaultLineup,
    saveDefaultLineup,
    clearDefaultLineup,
    hasDefaultLineup,
    FORMATIONS,
    getTeamPalette,
    getContrastingTeamPalettes,
    getContrastingGkPalettes,
    normalizePos,
  };
})(window.BotonGame);
