/**
 * BotonGame - Temas de Mesa / Estadios Jugables (v1.3.0)
 * 5 mesas con estética propia (3D + 2.5D) y personalidad física sutil de fricción:
 *  - clasica:   Mesa Clásica de Madera Barnizada (Equilibrada 1.00x)
 *  - nocturno:  Estadio Nocturno con Reflectores (Rápida 0.94x)
 *  - sintetico: Césped Sintético Pro (Control/Agarres 1.06x)
 *  - retro80:   Mesa Retro Años 80 (Fieltro clásico 1.08x)
 *  - torneo:    Salón de Torneo Oficial (Torneo ultra-suave 0.92x)
 */
window.BotonGame = window.BotonGame || {};

(function (BG) {
  "use strict";

  const STORAGE_KEY = "botonfutbol_table_theme_v1";

  const THEMES = [
    {
      id: "clasica",
      icon: "🪵",
      name: "Mesa Clásica de Madera",
      shortName: "Madera Clásica",
      tag: "Equilibrada",
      desc: "Tablero de madera barnizada tradicional con rebote y deslizamiento estándar.",
      frictionMult: 1.0,
      ballFrictionMult: 1.0,
      bounceMult: 1.0,
      physTags: [{ label: "⚖️ Física estándar", tone: "neutral" }],
      swatch: ["#6b3e1e", "#1e7a41", "#f8fafc"],
      sceneBg: 0x0b1325,
      tableSideHex: 0x3b2110,
      topRoughness: 0.60,
      topMetalness: 0.02,
      hemiSky: 0xf7ecd6,
      hemiGround: 0x261a12,
      hemiIntensity: 0.52,
      dirColor: 0xfff3dc,
      dirIntensity: 0.72,
      fillColor: 0x93c5fd,
      fillIntensity: 0.16,
      frame: { railHex: 0x6b3c1b, railDarkHex: 0x3b1f0c, inlayHex: 0xd9a96c, cornerHex: 0xd4a459, isWood: true, cushionHex: 0x241307, ambientLightHex: 0xffe8c2, ambientLightInt: 0.18 },
      canvas: {
        outerTop: "#4a2811",
        outerMid: "#6b3c1b",
        outerBot: "#361b0a",
        woodGrain: true,
        trimColor: "rgba(217, 169, 108, 0.45)",
        turfCenter: "#226c3d",
        turfMid: "#1a5731",
        turfEdge: "#113e22",
        stripeColor: "rgba(255, 255, 255, 0.030)",
        lineColor: "rgba(248, 250, 252, 0.92)",
        dotColor: "#f8fafc",
        floodlights: false,
        feltNoise: false,
        goldCorners: false,
      },
    },
    {
      id: "nocturno",
      icon: "🏟️",
      name: "Estadio Nocturno con Reflectores",
      shortName: "Estadio Nocturno",
      tag: "Rápida (+6%)",
      desc: "Césped húmedo bajo reflectores LED nocturnos: botones más veloces y pases largos.",
      frictionMult: 0.94,
      ballFrictionMult: 0.93,
      bounceMult: 0.96,
      physTags: [{ label: "⚡ Botones +6%", tone: "fast" }, { label: "⚽ Pelota +7%", tone: "fast" }],
      swatch: ["#071329", "#15803d", "#38bdf8"],
      sceneBg: 0x030712,
      tableSideHex: 0x0b172d,
      topRoughness: 0.56,
      topMetalness: 0.03,
      hemiSky: 0xcfe2f5,
      hemiGround: 0x0f172a,
      hemiIntensity: 0.48,
      dirColor: 0xdbeafe,
      dirIntensity: 0.74,
      fillColor: 0x38bdf8,
      fillIntensity: 0.18,
      frame: { railHex: 0x0f2547, railDarkHex: 0x061124, inlayHex: 0x38bdf8, cornerHex: 0x7dd3fc, isWood: false, cushionHex: 0x071225, ambientLightHex: 0x93c5fd, ambientLightInt: 0.20 },
      canvas: {
        outerTop: "#061124",
        outerMid: "#0c1f3d",
        outerBot: "#040a17",
        woodGrain: false,
        trimColor: "rgba(56, 189, 248, 0.40)",
        turfCenter: "#1c6e42",
        turfMid: "#145332",
        turfEdge: "#0b3620",
        stripeColor: "rgba(186, 230, 253, 0.042)",
        lineColor: "rgba(240, 249, 255, 0.95)",
        dotColor: "#f0f9ff",
        floodlights: true,
        feltNoise: false,
        goldCorners: false,
      },
    },
    {
      id: "sintetico",
      icon: "🌿",
      name: "Césped Sintético Pro",
      shortName: "Sintético Pro",
      tag: "Agarre (+6%)",
      desc: "Superficie sintética de alta precisión con mayor frenado para pases cortos exactos.",
      frictionMult: 1.06,
      ballFrictionMult: 1.04,
      bounceMult: 0.92,
      physTags: [{ label: "🎯 Agarre +6%", tone: "ctrl" }, { label: "⚽ Control +4%", tone: "ctrl" }],
      swatch: ["#1e293b", "#16a34a", "#86efac"],
      sceneBg: 0x0d1524,
      tableSideHex: 0x1e293b,
      topRoughness: 0.64,
      topMetalness: 0.02,
      hemiSky: 0xeff6ee,
      hemiGround: 0x144024,
      hemiIntensity: 0.54,
      dirColor: 0xf8fafc,
      dirIntensity: 0.70,
      fillColor: 0x86efac,
      fillIntensity: 0.15,
      frame: { railHex: 0x293548, railDarkHex: 0x111827, inlayHex: 0x4ade80, cornerHex: 0x94a3b8, isWood: false, cushionHex: 0x0f172a, ambientLightHex: 0xdcfce7, ambientLightInt: 0.16 },
      canvas: {
        outerTop: "#1e293b",
        outerMid: "#293548",
        outerBot: "#0f172a",
        woodGrain: false,
        trimColor: "rgba(74, 222, 128, 0.36)",
        turfCenter: "#21743f",
        turfMid: "#185d31",
        turfEdge: "#104322",
        stripeColor: "rgba(255, 255, 255, 0.055)",
        lineColor: "rgba(255, 255, 255, 0.95)",
        dotColor: "#ffffff",
        floodlights: false,
        feltNoise: true,
        goldCorners: false,
      },
    },
    {
      id: "retro80",
      icon: "📼",
      name: "Mesa Retro Años 80",
      shortName: "Retro '80",
      tag: "Fieltro (+8%)",
      desc: "Paño verde oliva de club de barrio con marco nogal y líneas tiza clásica.",
      frictionMult: 1.08,
      ballFrictionMult: 1.07,
      bounceMult: 0.88,
      physTags: [{ label: "🧱 Fieltro +8%", tone: "ctrl" }, { label: "⬇️ Rebote -12%", tone: "ctrl" }],
      swatch: ["#5c3a21", "#3f6a3b", "#fef3c7"],
      sceneBg: 0x16120e,
      tableSideHex: 0x452b18,
      topRoughness: 0.58,
      topMetalness: 0.02,
      hemiSky: 0xfef3c7,
      hemiGround: 0x292018,
      hemiIntensity: 0.56,
      dirColor: 0xfde68a,
      dirIntensity: 0.72,
      fillColor: 0xf59e0b,
      fillIntensity: 0.14,
      frame: { railHex: 0x5c381c, railDarkHex: 0x331d0d, inlayHex: 0xfde68a, cornerHex: 0xc29353, isWood: true, cushionHex: 0x26160a, ambientLightHex: 0xfef3c7, ambientLightInt: 0.18 },
      canvas: {
        outerTop: "#4d2f18",
        outerMid: "#5e3b1f",
        outerBot: "#362010",
        woodGrain: true,
        trimColor: "rgba(254, 240, 138, 0.45)",
        turfCenter: "#43753f",
        turfMid: "#366133",
        turfEdge: "#274725",
        stripeColor: "rgba(254, 249, 195, 0.028)",
        lineColor: "rgba(254, 249, 195, 0.86)",
        dotColor: "#fef9c3",
        floodlights: false,
        feltNoise: true,
        goldCorners: false,
      },
    },
    {
      id: "torneo",
      icon: "🏆",
      name: "Salón de Torneo Oficial",
      shortName: "Salón Oficial",
      tag: "Pro Veloz (+8%)",
      desc: "Mesa de campeonato pulida a espejo con marco azul real, ribetes dorados y deslizamiento pro.",
      frictionMult: 0.92,
      ballFrictionMult: 0.90,
      bounceMult: 1.02,
      physTags: [{ label: "⚡ Botones +8%", tone: "fast" }, { label: "⚽ Pelota +10%", tone: "fast" }],
      swatch: ["#0f2557", "#0d7c66", "#facc15"],
      sceneBg: 0x070d1f,
      tableSideHex: 0x10234d,
      topRoughness: 0.54,
      topMetalness: 0.04,
      hemiSky: 0xf1f5f9,
      hemiGround: 0x172554,
      hemiIntensity: 0.52,
      dirColor: 0xf8fafc,
      dirIntensity: 0.72,
      fillColor: 0xfde047,
      fillIntensity: 0.14,
      frame: { railHex: 0x15326e, railDarkHex: 0x081433, inlayHex: 0xfacc15, cornerHex: 0xfacc15, isWood: false, cushionHex: 0x0a1a42, ambientLightHex: 0xfef08a, ambientLightInt: 0.18 },
      canvas: {
        outerTop: "#0c1d45",
        outerMid: "#15326e",
        outerBot: "#081433",
        woodGrain: false,
        trimColor: "rgba(250, 204, 21, 0.65)",
        turfCenter: "#166b54",
        turfMid: "#105341",
        turfEdge: "#0b3a2e",
        stripeColor: "rgba(255, 255, 255, 0.036)",
        lineColor: "rgba(255, 255, 255, 0.96)",
        dotColor: "#fef08a",
        floodlights: true,
        feltNoise: false,
        goldCorners: true,
      },
    },
    {
      id: "campeones",
      icon: "👑",
      name: "Salón de Campeones",
      shortName: "Campeones",
      tag: "Prestigio • Pro",
      desc: "Mesa exclusiva negro ónix y oro de gala desbloqueable con Puntos de Prestigio Online.",
      unlockCosmeticId: "theme_campeones",
      frictionMult: 0.93,
      ballFrictionMult: 0.91,
      bounceMult: 1.0,
      physTags: [{ label: "⚡ Botones +7%", tone: "fast" }, { label: "⚽ Pelota +9%", tone: "fast" }],
      swatch: ["#111827", "#065f46", "#facc15"],
      sceneBg: 0x05060a,
      tableSideHex: 0x111319,
      topRoughness: 0.56,
      topMetalness: 0.04,
      hemiSky: 0xfef3c7,
      hemiGround: 0x111827,
      hemiIntensity: 0.50,
      dirColor: 0xfff3dc,
      dirIntensity: 0.74,
      fillColor: 0xfacc15,
      fillIntensity: 0.16,
      frame: { railHex: 0x171a24, railDarkHex: 0x07080d, inlayHex: 0xfacc15, cornerHex: 0xfde047, isWood: false, cushionHex: 0x050609, ambientLightHex: 0xfde68a, ambientLightInt: 0.19 },
      canvas: {
        outerTop: "#0a0c12",
        outerMid: "#171a24",
        outerBot: "#050609",
        woodGrain: false,
        trimColor: "rgba(250, 204, 21, 0.92)",
        turfCenter: "#0f7655",
        turfMid: "#0a5c42",
        turfEdge: "#063f2d",
        stripeColor: "rgba(250, 204, 21, 0.040)",
        lineColor: "rgba(254, 249, 195, 0.95)",
        dotColor: "#fde047",
        floodlights: true,
        feltNoise: false,
        goldCorners: true,
      },
    },
    {
      id: "callejera",
      icon: "🌆",
      name: "Cancha Callejera",
      shortName: "Callejera",
      tag: "Prestigio • Ágil",
      desc: "Concreto urbano con líneas neón vibrantes y rebote veloz de potrero callejero.",
      unlockCosmeticId: "theme_callejera",
      frictionMult: 0.95,
      ballFrictionMult: 0.93,
      bounceMult: 1.12,
      physTags: [{ label: "⚡ Botones +5%", tone: "fast" }, { label: "⬆️ Rebote +12%", tone: "fast" }],
      swatch: ["#1f2937", "#334155", "#38bdf8"],
      sceneBg: 0x090d16,
      tableSideHex: 0x1e2430,
      topRoughness: 0.62,
      topMetalness: 0.02,
      hemiSky: 0xdbeafe,
      hemiGround: 0x1e293b,
      hemiIntensity: 0.52,
      dirColor: 0xf1f5f9,
      dirIntensity: 0.70,
      fillColor: 0x38bdf8,
      fillIntensity: 0.18,
      frame: { railHex: 0x1f2937, railDarkHex: 0x0f172a, inlayHex: 0x38bdf8, cornerHex: 0x38bdf8, isWood: false, cushionHex: 0x0b1120, ambientLightHex: 0x7dd3fc, ambientLightInt: 0.18 },
      canvas: {
        outerTop: "#111827",
        outerMid: "#1f2937",
        outerBot: "#0b1120",
        woodGrain: false,
        trimColor: "rgba(56, 189, 248, 0.85)",
        turfCenter: "#3b475c",
        turfMid: "#2f3a4d",
        turfEdge: "#1e2636",
        stripeColor: "rgba(56, 189, 248, 0.045)",
        lineColor: "rgba(125, 211, 252, 0.94)",
        dotColor: "#38bdf8",
        floodlights: true,
        feltNoise: true,
        goldCorners: false,
      },
    },
    {
      id: "final_copa",
      icon: "🏆",
      name: "Estadio Final de Copa",
      shortName: "Final Copa",
      tag: "Prestigio • Gala",
      desc: "Estadio monumental de final internacional con marco carmesí, oro y césped de gala.",
      unlockCosmeticId: "theme_final_copa",
      frictionMult: 0.92,
      ballFrictionMult: 0.90,
      bounceMult: 0.98,
      physTags: [{ label: "⚡ Botones +8%", tone: "fast" }, { label: "⚽ Pelota +10%", tone: "fast" }],
      swatch: ["#7f1d1d", "#15803d", "#fde047"],
      sceneBg: 0x12060a,
      tableSideHex: 0x450a0a,
      topRoughness: 0.56,
      topMetalness: 0.04,
      hemiSky: 0xfef3c7,
      hemiGround: 0x3b0a0a,
      hemiIntensity: 0.52,
      dirColor: 0xfff0db,
      dirIntensity: 0.74,
      fillColor: 0xfbbf24,
      fillIntensity: 0.16,
      frame: { railHex: 0x6b1414, railDarkHex: 0x330707, inlayHex: 0xfde047, cornerHex: 0xfacc15, isWood: true, cushionHex: 0x260505, ambientLightHex: 0xfde68a, ambientLightInt: 0.20 },
      canvas: {
        outerTop: "#450a0a",
        outerMid: "#7f1d1d",
        outerBot: "#2a0606",
        woodGrain: false,
        trimColor: "rgba(253, 224, 71, 0.78)",
        turfCenter: "#167642",
        turfMid: "#115e34",
        turfEdge: "#0b4123",
        stripeColor: "rgba(254, 249, 195, 0.048)",
        lineColor: "rgba(255, 255, 255, 0.97)",
        dotColor: "#fde047",
        floodlights: true,
        feltNoise: false,
        goldCorners: true,
      },
    },
  ];

  const BALL_SKINS = {
    ball_classic: {
      id: "ball_classic", pattern: "classic",
      topHex: 0xffffff, emissiveHex: 0x334155, emissiveIntensity: 0.10, roughness: 0.28, metalness: 0.04,
      rimHex: 0x0f172a, coreHex: 0x0f172a, auraHex: 0xe0f2fe, auraOpacity: 0.0,
      c2dLight: "#ffffff", c2dMid: "#e2e8f0", c2dEdge: "#475569", c2dRim: "#0f172a", c2dCore: "#1e293b",
    },
    ball_neon: {
      id: "ball_neon", pattern: "neon",
      topHex: 0xd9f99d, emissiveHex: 0x65a30d, emissiveIntensity: 0.18, roughness: 0.24, metalness: 0.08,
      rimHex: 0x365314, coreHex: 0x1a2e05, auraHex: 0xa3e635, auraOpacity: 0.22,
      c2dLight: "#ecfccb", c2dMid: "#bef264", c2dEdge: "#4d7c0f", c2dRim: "#14532d", c2dCore: "#365314",
    },
    ball_ice: {
      id: "ball_ice", pattern: "ice",
      topHex: 0x7dd3fc, emissiveHex: 0x0284c7, emissiveIntensity: 0.18, roughness: 0.18, metalness: 0.26,
      rimHex: 0x0c4a6e, coreHex: 0xe0f2fe, auraHex: 0x38bdf8, auraOpacity: 0.24,
      c2dLight: "#e0f2fe", c2dMid: "#38bdf8", c2dEdge: "#0369a1", c2dRim: "#0c4a6e", c2dCore: "#f0f9ff",
    },
    ball_retro: {
      id: "ball_retro", pattern: "retro",
      topHex: 0xd98a3c, emissiveHex: 0x451a03, emissiveIntensity: 0.10, roughness: 0.52, metalness: 0.05,
      rimHex: 0x3b1806, coreHex: 0x78350f, auraHex: 0xf59e0b, auraOpacity: 0.10,
      c2dLight: "#f5be7e", c2dMid: "#c27834", c2dEdge: "#6b3710", c2dRim: "#3b1806", c2dCore: "#78350f",
    },
    ball_gold: {
      id: "ball_gold", pattern: "gold",
      topHex: 0xfde047, emissiveHex: 0xa16207, emissiveIntensity: 0.18, roughness: 0.20, metalness: 0.58,
      rimHex: 0x713f12, coreHex: 0xfef08a, auraHex: 0xfacc15, auraOpacity: 0.26,
      c2dLight: "#fef9c3", c2dMid: "#facc15", c2dEdge: "#a16207", c2dRim: "#422006", c2dCore: "#ca8a04",
    },
    ball_obsidian: {
      id: "ball_obsidian", pattern: "obsidian",
      topHex: 0x1e293b, emissiveHex: 0x0f172a, emissiveIntensity: 0.12, roughness: 0.18, metalness: 0.48,
      rimHex: 0xfacc15, coreHex: 0xfde047, auraHex: 0xfacc15, auraOpacity: 0.22,
      c2dLight: "#475569", c2dMid: "#1e293b", c2dEdge: "#020617", c2dRim: "#facc15", c2dCore: "#fde047",
    },
    ball_galaxy: {
      id: "ball_galaxy", pattern: "galaxy",
      topHex: 0x312e81, emissiveHex: 0x6d28d9, emissiveIntensity: 0.24, roughness: 0.18, metalness: 0.45,
      rimHex: 0xc084fc, coreHex: 0x38bdf8, auraHex: 0xa855f7, auraOpacity: 0.28,
      c2dLight: "#a78bfa", c2dMid: "#4338ca", c2dEdge: "#1e1b4b", c2dRim: "#38bdf8", c2dCore: "#e879f9",
    },
  };

  const TRAIL_SKINS = {
    trail_classic: { id: "trail_classic", lowHex: 0xe0f2fe, airHex: 0xfde047, overHex: 0xfb923c, opacity: 0.55, width: 0.55, sparkHex: 0xe0f2fe, sparkCount: 0, c2dColor: "rgba(224,242,254,0.52)" },
    trail_cyan:    { id: "trail_cyan",    lowHex: 0x38bdf8, airHex: 0x22d3ee, overHex: 0x06b6d4, opacity: 0.68, width: 0.85, sparkHex: 0x67e8f9, sparkCount: 1, c2dColor: "rgba(56,189,248,0.68)" },
    trail_gold:    { id: "trail_gold",    lowHex: 0xfde047, airHex: 0xfacc15, overHex: 0xf59e0b, opacity: 0.70, width: 0.90, sparkHex: 0xfef08a, sparkCount: 1, c2dColor: "rgba(250,204,21,0.72)" },
    trail_fire:    { id: "trail_fire",    lowHex: 0xfb923c, airHex: 0xf97316, overHex: 0xef4444, opacity: 0.72, width: 1.00, sparkHex: 0xfde047, sparkCount: 1, c2dColor: "rgba(249,115,22,0.74)" },
    trail_rainbow: { id: "trail_rainbow", lowHex: 0x38bdf8, airHex: 0xe879f9, overHex: 0x34d399, opacity: 0.72, width: 0.98, sparkHex: 0xf0abfc, sparkCount: 1, rainbow: true, c2dColor: "rainbow" },
  };

  const GOAL_FX_SKINS = {
    goal_classic:   { id: "goal_classic" },
    goal_confetti:  { id: "goal_confetti" },
    goal_fireworks: { id: "goal_fireworks" },
    goal_shockwave: { id: "goal_shockwave" },
    goal_flames:       { id: "goal_flames" },
    goal_aurora:       { id: "goal_aurora" },
    goal_ticker_tape:  { id: "goal_ticker_tape" },
    goal_smoke_flares: { id: "goal_smoke_flares" },
  };

  const BUTTON_FINISHES = {
    finish_classic: {
      id: "finish_classic",
      sideRoughness: 0.16, sideMetalness: 0.16,
      capRoughness: 0.24, capMetalness: 0.05,
      emissiveHex: 0x000000, emissiveIntensity: 0,
      rimVisible: false, rimHex: 0xffffff, rimMetalness: 0.5, rimRoughness: 0.2,
      crownVisible: false, crownHex: 0xffffff, crownMetalness: 0.5, crownRoughness: 0.2,
      c2dRim: null, c2dCrown: null,
    },
    finish_gold_rim: {
      id: "finish_gold_rim",
      sideRoughness: 0.12, sideMetalness: 0.34,
      capRoughness: 0.18, capMetalness: 0.16,
      emissiveHex: 0x854d0e, emissiveIntensity: 0.16,
      rimVisible: true, rimHex: 0xfacc15, rimMetalness: 0.94, rimRoughness: 0.12,
      crownVisible: true, crownHex: 0xfde047, crownMetalness: 0.95, crownRoughness: 0.10,
      c2dRim: "#facc15", c2dCrown: "#fef08a",
    },
    finish_pearl: {
      id: "finish_pearl",
      sideRoughness: 0.05, sideMetalness: 0.42,
      capRoughness: 0.08, capMetalness: 0.28,
      emissiveHex: 0x38bdf8, emissiveIntensity: 0.24,
      rimVisible: true, rimHex: 0xe0f2fe, rimMetalness: 0.78, rimRoughness: 0.06,
      crownVisible: true, crownHex: 0xbae6fd, crownMetalness: 0.82, crownRoughness: 0.06,
      c2dRim: "#bae6fd", c2dCrown: "#f0f9ff",
    },
    finish_carbon: {
      id: "finish_carbon",
      sideRoughness: 0.44, sideMetalness: 0.48,
      capRoughness: 0.26, capMetalness: 0.26,
      emissiveHex: 0x1e293b, emissiveIntensity: 0.16,
      rimVisible: true, rimHex: 0xe2e8f0, rimMetalness: 0.88, rimRoughness: 0.18,
      crownVisible: true, crownHex: 0x94a3b8, crownMetalness: 0.90, crownRoughness: 0.16,
      c2dRim: "#cbd5e1", c2dCrown: "#f8fafc",
      darkBevelMix: 0.46,
    },
    finish_chrome: {
      id: "finish_chrome",
      sideRoughness: 0.06, sideMetalness: 0.74,
      capRoughness: 0.12, capMetalness: 0.36,
      emissiveHex: 0x475569, emissiveIntensity: 0.18,
      rimVisible: true, rimHex: 0xffffff, rimMetalness: 0.98, rimRoughness: 0.05,
      crownVisible: true, crownHex: 0xf8fafc, crownMetalness: 0.98, crownRoughness: 0.05,
      c2dRim: "#f8fafc", c2dCrown: "#ffffff",
    },
    finish_emerald: {
      id: "finish_emerald",
      sideRoughness: 0.10, sideMetalness: 0.50,
      capRoughness: 0.14, capMetalness: 0.22,
      emissiveHex: 0x059669, emissiveIntensity: 0.28,
      rimVisible: true, rimHex: 0x34d399, rimMetalness: 0.90, rimRoughness: 0.12,
      crownVisible: true, crownHex: 0x6ee7b7, crownMetalness: 0.92, crownRoughness: 0.10,
      c2dRim: "#34d399", c2dCrown: "#a7f3d0",
    },
    finish_galalite: {
      id: "finish_galalite",
      sideRoughness: 0.06, sideMetalness: 0.24,
      capRoughness: 0.04, capMetalness: 0.22,
      emissiveHex: 0x92400e, emissiveIntensity: 0.16,
      rimVisible: true, rimHex: 0xfef3c7, rimMetalness: 0.45, rimRoughness: 0.08,
      crownVisible: true, crownHex: 0xfde68a, crownMetalness: 0.55, crownRoughness: 0.06,
      c2dRim: "#fef3c7", c2dCrown: "#fde68a",
    },
    finish_gold_mirror: {
      id: "finish_gold_mirror",
      sideRoughness: 0.03, sideMetalness: 0.96,
      capRoughness: 0.06, capMetalness: 0.55,
      emissiveHex: 0xca8a04, emissiveIntensity: 0.22,
      rimVisible: true, rimHex: 0xfef08a, rimMetalness: 1.0, rimRoughness: 0.03,
      crownVisible: true, crownHex: 0xffffff, crownMetalness: 1.0, crownRoughness: 0.03,
      c2dRim: "#fde047", c2dCrown: "#ffffff",
    },
  };

  const GOAL_STYLES = {
    net_classic: {
      id: "net_classic",
      postHex: 0xf8fafc, postRoughness: 0.25, postMetalness: 0.10, postEmissive: 0x000000, postEmissiveInt: 0,
      netColor1: "#e2e8f0", netColor2: "#cbd5e1", netOpacity: 0.46, netEmissive: 0x000000, netEmissiveInt: 0, lineWidth: 2,
      c2dPost: "#ffffff", c2dFrame: "#f8fafc", c2dNet: "rgba(226, 232, 240, 0.34)", c2dFill: "rgba(241, 245, 249, 0.15)",
    },
    net_club: {
      id: "net_club", useClubColors: true,
      postHex: 0xf8fafc, postRoughness: 0.22, postMetalness: 0.14, postEmissive: 0x000000, postEmissiveInt: 0,
      netColor1: "#38bdf8", netColor2: "#f8fafc", netOpacity: 0.62, netEmissive: 0x000000, netEmissiveInt: 0, lineWidth: 2.5,
      c2dPost: "#ffffff", c2dFrame: "#f8fafc", c2dNet: null, c2dFill: "rgba(241, 245, 249, 0.14)",
    },
    net_retro: {
      id: "net_retro",
      postHex: 0xfef3c7, postRoughness: 0.38, postMetalness: 0.06, postEmissive: 0x000000, postEmissiveInt: 0,
      netColor1: "#fef08a", netColor2: "#fde68a", netOpacity: 0.60, netEmissive: 0x422006, netEmissiveInt: 0.06, lineWidth: 3.6,
      c2dPost: "#fef3c7", c2dFrame: "#fde68a", c2dNet: "rgba(254, 240, 138, 0.48)", c2dFill: "rgba(254, 243, 199, 0.14)",
    },
    net_neon: {
      id: "net_neon",
      postHex: 0x1e293b, postRoughness: 0.24, postMetalness: 0.55, postEmissive: 0x0284c7, postEmissiveInt: 0.35,
      netColor1: "#38bdf8", netColor2: "#a3e635", netOpacity: 0.72, netEmissive: 0x22d3ee, netEmissiveInt: 0.55, lineWidth: 2.6,
      c2dPost: "#38bdf8", c2dFrame: "#22d3ee", c2dNet: "rgba(56, 189, 248, 0.62)", c2dFill: "rgba(14, 165, 233, 0.16)",
    },
    net_gold: {
      id: "net_gold",
      postHex: 0xfacc15, postRoughness: 0.16, postMetalness: 0.78, postEmissive: 0x713f12, postEmissiveInt: 0.18,
      netColor1: "#fef9c3", netColor2: "#facc15", netOpacity: 0.58, netEmissive: 0x854d0e, netEmissiveInt: 0.12, lineWidth: 2.4,
      c2dPost: "#fde047", c2dFrame: "#facc15", c2dNet: "rgba(254, 240, 138, 0.48)", c2dFill: "rgba(250, 204, 21, 0.14)",
    },
    net_emerald: {
      id: "net_emerald",
      postHex: 0x34d399, postRoughness: 0.18, postMetalness: 0.56, postEmissive: 0x065f46, postEmissiveInt: 0.25,
      netColor1: "#a7f3d0", netColor2: "#10b981", netOpacity: 0.62, netEmissive: 0x059669, netEmissiveInt: 0.28, lineWidth: 2.5,
      c2dPost: "#34d399", c2dFrame: "#10b981", c2dNet: "rgba(52, 211, 153, 0.55)", c2dFill: "rgba(16, 185, 129, 0.15)",
    },
    net_retro_cream: {
      id: "net_retro_cream",
      postHex: 0xf5ebd6, postRoughness: 0.42, postMetalness: 0.04, postEmissive: 0x000000, postEmissiveInt: 0,
      netColor1: "#fef3c7", netColor2: "#d6b87c", netOpacity: 0.72, netEmissive: 0x451a03, netEmissiveInt: 0.05, lineWidth: 4.4,
      c2dPost: "#f5ebd6", c2dFrame: "#e7d5b0", c2dNet: "rgba(254, 243, 199, 0.58)", c2dFill: "rgba(254, 243, 199, 0.16)",
    },
    net_gala_gold: {
      id: "net_gala_gold",
      postHex: 0xfacc15, postRoughness: 0.08, postMetalness: 0.94, postEmissive: 0xb45309, postEmissiveInt: 0.28,
      netColor1: "#fde047", netColor2: "#f59e0b", netOpacity: 0.68, netEmissive: 0xca8a04, netEmissiveInt: 0.26, lineWidth: 2.8,
      c2dPost: "#fde047", c2dFrame: "#facc15", c2dNet: "rgba(253, 224, 71, 0.62)", c2dFill: "rgba(250, 204, 21, 0.18)",
    },
  };

  const PITCH_FX_SKINS = {
    pfx_classic:      { id: "pfx_classic",      poleHex: 0xf8fafc, flagHex: 0xef4444, emissiveHex: 0x000000, emissiveInt: 0,    cup: false },
    pfx_gold_flags:   { id: "pfx_gold_flags",   poleHex: 0xfacc15, flagHex: 0xfde047, emissiveHex: 0x854d0e, emissiveInt: 0.25, cup: false },
    pfx_neon_lines:   { id: "pfx_neon_lines",   poleHex: 0x22d3ee, flagHex: 0x38bdf8, emissiveHex: 0x06b6d4, emissiveInt: 0.85, cup: false },
    pfx_champion_cup: { id: "pfx_champion_cup", poleHex: 0xfacc15, flagHex: 0xfde047, emissiveHex: 0xb45309, emissiveInt: 0.35, cup: true },
    pfx_final_trophy: { id: "pfx_final_trophy", poleHex: 0xfacc15, flagHex: 0xdc2626, emissiveHex: 0xb45309, emissiveInt: 0.42, cup: true, cupDeluxe: true },
  };

  function getActivePitchFx() {
    const id = (BG.Progression && typeof BG.Progression.getEquippedPitchFx === "function")
      ? BG.Progression.getEquippedPitchFx()
      : "pfx_classic";
    return PITCH_FX_SKINS[id] || PITCH_FX_SKINS.pfx_classic;
  }

  const BY_ID = new Map(THEMES.map((t) => [t.id, t]));
  let activeId = "clasica";

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && BY_ID.has(saved)) activeId = saved;
  } catch (_) {}

  function getAll() {
    return THEMES.slice();
  }

  function get(id) {
    return BY_ID.get(id) || THEMES[0];
  }

  function isThemeUnlocked(id) {
    const t = BY_ID.get(id);
    if (!t) return false;
    if (BG.Edition && typeof BG.Edition.canUseTheme === "function" && !BG.Edition.canUseTheme(id)) {
      return false;
    }
    if (t.unlockCosmeticId) {
      const hasProg = !!(BG.Progression && typeof BG.Progression.hasCosmetic === "function" && BG.Progression.hasCosmetic(t.unlockCosmeticId));
      const hasOnl = !!(BG.Online && typeof BG.Online.hasCosmetic === "function" && BG.Online.hasCosmetic(t.unlockCosmeticId));
      return hasProg || hasOnl;
    }
    return true;
  }

  function getActiveId() {
    if (!isThemeUnlocked(activeId)) {
      return "clasica";
    }
    return activeId;
  }

  function getActiveBallSkin(st) {
    let skinId = "ball_classic";
    if (st && st.localBallOverride) {
      skinId = st.localBallOverride;
    } else {
      const localBall = (BG.Progression && typeof BG.Progression.getEquippedBall === "function")
        ? BG.Progression.getEquippedBall()
        : (BG.Online && typeof BG.Online.getEquippedBall === "function" ? BG.Online.getEquippedBall() : "ball_classic");
      if (localBall && localBall !== "ball_classic") {
        skinId = localBall;
      } else if (st && st.mode === "online" && st.onlineRoom && st.onlineRoom.host && st.onlineRoom.host.equippedBall) {
        skinId = st.onlineRoom.host.equippedBall;
      } else if (localBall) {
        skinId = localBall;
      }
    }
    return BALL_SKINS[skinId] || BALL_SKINS.ball_classic;
  }

  function getActiveTrailSkin(st) {
    let skinId = "trail_classic";
    if (st && st.localTrailOverride) {
      skinId = st.localTrailOverride;
    } else {
      const localTrail = (BG.Progression && typeof BG.Progression.getEquippedTrail === "function")
        ? BG.Progression.getEquippedTrail()
        : "trail_classic";
      if (localTrail && localTrail !== "trail_classic") {
        skinId = localTrail;
      } else if (st && st.mode === "online" && st.onlineRoom && st.onlineRoom.host && st.onlineRoom.host.equippedTrail) {
        skinId = st.onlineRoom.host.equippedTrail;
      } else if (localTrail) {
        skinId = localTrail;
      }
    }
    return TRAIL_SKINS[skinId] || TRAIL_SKINS.trail_classic;
  }

  function getActiveGoalFx(st) {
    const id = (st && st.localGoalFxOverride)
      || (BG.Progression && typeof BG.Progression.getEquippedGoalFx === "function" ? BG.Progression.getEquippedGoalFx() : "goal_classic");
    return GOAL_FX_SKINS[id] || GOAL_FX_SKINS.goal_classic;
  }

  function getActiveButtonFinish(st) {
    const id = (st && st.localFinishOverride)
      || (BG.Progression && typeof BG.Progression.getEquippedButtonFinish === "function" ? BG.Progression.getEquippedButtonFinish() : "finish_classic");
    return BUTTON_FINISHES[id] || BUTTON_FINISHES.finish_classic;
  }

  function getActiveGoalStyle(st) {
    const id = (st && st.localGoalStyleOverride)
      || (BG.Progression && typeof BG.Progression.getEquippedGoalStyle === "function" ? BG.Progression.getEquippedGoalStyle() : "net_classic");
    return GOAL_STYLES[id] || GOAL_STYLES.net_classic;
  }

  function getActive() {
    return get(getActiveId());
  }

  function setActive(id) {
    if (!BY_ID.has(id)) return getActive();
    activeId = id;
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch (_) {}
    if (BG.Renderer3D && typeof BG.Renderer3D.applyTableTheme === "function") {
      BG.Renderer3D.applyTableTheme(id);
    }
    if (BG.Renderer && typeof BG.Renderer.invalidateThemeCache === "function") {
      BG.Renderer.invalidateThemeCache();
    }
    return getActive();
  }

  /**
   * Dibuja los detalles visuales del marco/superficie del tema activo en un canvas 2D
   * (usado por renderer3d.js y renderer.js para mantener consistencia visual 100%).
   */
  function paintTableSurface(ctx, W, H, ox, oy, pw, ph, padX, padY, themeOpt) {
    const theme = themeOpt || getActive();
    const cv = theme.canvas;

    // 1. Marco exterior
    const borderGrad = ctx.createLinearGradient(0, 0, 0, H);
    borderGrad.addColorStop(0, cv.outerTop);
    borderGrad.addColorStop(0.5, cv.outerMid);
    borderGrad.addColorStop(1, cv.outerBot);
    ctx.fillStyle = borderGrad;
    ctx.fillRect(0, 0, W, H);

    // Vetas de madera orgánicas multicapa en temas Madera Clásica, Retro '80 y Final Copa
    if (cv.woodGrain) {
      ctx.save();
      const step = Math.max(7, H / 58);
      for (let y = step * 0.5; y < H; y += step) {
        const wave = Math.sin(y * 0.09) * 3.8 + Math.cos(y * 0.21) * 1.6;
        ctx.strokeStyle = "rgba(0, 0, 0, 0.17)";
        ctx.lineWidth = Math.max(1.1, H * 0.0020);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(W * 0.31, y + wave, W * 0.69, y - wave * 0.8, W, y + Math.sin(y * 0.05) * 2);
        ctx.stroke();
        if (((y / step) | 0) % 3 === 0) {
          ctx.strokeStyle = "rgba(255, 224, 178, 0.075)";
          ctx.lineWidth = Math.max(0.8, H * 0.0014);
          ctx.beginPath();
          ctx.moveTo(0, y + 1.8);
          ctx.bezierCurveTo(W * 0.35, y + 1.8 + wave * 0.7, W * 0.65, y + 1.8 - wave * 0.7, W, y + 1.8);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    const bx = ox - padX;
    const by = oy - padY;
    const bw = pw + padX * 2;
    const bh = ph + padY * 2;

    // 2. Superficie principal del tablero
    const pitchGrad = ctx.createRadialGradient(
      ox + pw * 0.5,
      oy + ph * 0.48,
      pw * 0.06,
      ox + pw * 0.5,
      oy + ph * 0.5,
      pw * 0.74
    );
    pitchGrad.addColorStop(0, cv.turfCenter);
    pitchGrad.addColorStop(0.55, cv.turfMid);
    pitchGrad.addColorStop(1, cv.turfEdge);
    ctx.fillStyle = pitchGrad;
    ctx.fillRect(bx, by, bw, bh);

    // Franjas de corte de césped (mayor contraste táctil y elegancia de estadio)
    ctx.fillStyle = cv.stripeColor;
    const stripes = 10;
    const sw = pw / stripes;
    for (let i = 0; i < stripes; i += 2) {
      ctx.fillRect(ox + i * sw, oy, sw, ph);
    }
    ctx.fillStyle = "rgba(0, 0, 0, 0.048)";
    for (let i = 1; i < stripes; i += 2) {
      ctx.fillRect(ox + i * sw, oy, sw, ph);
    }

    // Textura fina de paño / césped sintético (determinista, rápida)
    if (cv.feltNoise) {
      ctx.save();
      ctx.fillStyle = "rgba(255,255,255,0.022)";
      const cols = 44;
      const rows = 26;
      const cw = pw / cols;
      const ch = ph / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = (r % 2); c < cols; c += 2) {
          ctx.fillRect(ox + c * cw, oy + r * ch, cw * 0.5, ch * 0.5);
        }
      }
      ctx.restore();
    }

    // Haz de reflectores nocturnos / salón oficial desde las 4 esquinas
    if (cv.floodlights) {
      ctx.save();
      const corners = [
        [bx, by],
        [bx + bw, by],
        [bx, by + bh],
        [bx + bw, by + bh],
      ];
      for (let i = 0; i < corners.length; i++) {
        const [cx, cy] = corners[i];
        const fg = ctx.createRadialGradient(cx, cy, 0, cx, cy, pw * 0.46);
        fg.addColorStop(0, theme.id === "torneo" ? "rgba(254, 240, 138, 0.055)" : "rgba(186, 230, 253, 0.065)");
        fg.addColorStop(0.55, theme.id === "torneo" ? "rgba(255, 255, 255, 0.015)" : "rgba(125, 211, 252, 0.018)");
        fg.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = fg;
        ctx.fillRect(bx, by, bw, bh);
      }
      ctx.restore();
    }

    // Brillo barnizado / biselado sutil
    const sheen = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
    sheen.addColorStop(0, "rgba(255,255,255,0.025)");
    sheen.addColorStop(0.45, "rgba(255,255,255,0.00)");
    sheen.addColorStop(1, "rgba(0,0,0,0.16)");
    ctx.fillStyle = sheen;
    ctx.fillRect(bx, by, bw, bh);

    // Viñeta ambiental de estadio para profundidad visual
    const vig = ctx.createRadialGradient(
      ox + pw * 0.5, oy + ph * 0.5, pw * 0.34,
      ox + pw * 0.5, oy + ph * 0.5, pw * 0.68
    );
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(0,0,0,0.22)");
    ctx.fillStyle = vig;
    ctx.fillRect(bx, by, bw, bh);

    // Sombra interior de oclusión (AO) proyectada por el marco elevado de madera
    const aoD = Math.max(10, Math.min(pw, ph) * 0.042);
    let aoG = ctx.createLinearGradient(0, by, 0, by + aoD);
    aoG.addColorStop(0, "rgba(0,0,0,0.44)");
    aoG.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = aoG;
    ctx.fillRect(bx, by, bw, aoD);

    aoG = ctx.createLinearGradient(0, by + bh, 0, by + bh - aoD);
    aoG.addColorStop(0, "rgba(0,0,0,0.36)");
    aoG.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = aoG;
    ctx.fillRect(bx, by + bh - aoD, bw, aoD);

    aoG = ctx.createLinearGradient(bx, 0, bx + aoD, 0);
    aoG.addColorStop(0, "rgba(0,0,0,0.40)");
    aoG.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = aoG;
    ctx.fillRect(bx, by, aoD, bh);

    aoG = ctx.createLinearGradient(bx + bw, 0, bx + bw - aoD, 0);
    aoG.addColorStop(0, "rgba(0,0,0,0.40)");
    aoG.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = aoG;
    ctx.fillRect(bx + bw - aoD, by, aoD, bh);

    // Ribete interior del marco del tablero
    if (cv.trimColor) {
      ctx.save();
      ctx.strokeStyle = cv.trimColor;
      ctx.lineWidth = Math.max(2, W * 0.0024);
      ctx.strokeRect(bx, by, bw, bh);
      if (cv.goldCorners) {
        const cs = Math.max(12, W * 0.022);
        ctx.fillStyle = "rgba(250, 204, 21, 0.85)";
        ctx.fillRect(bx - 1, by - 1, cs, 4);
        ctx.fillRect(bx - 1, by - 1, 4, cs);
        ctx.fillRect(bx + bw - cs + 1, by - 1, cs, 4);
        ctx.fillRect(bx + bw - 3, by - 1, 4, cs);
        ctx.fillRect(bx - 1, by + bh - 3, cs, 4);
        ctx.fillRect(bx - 1, by + bh - cs + 1, 4, cs);
        ctx.fillRect(bx + bw - cs + 1, by + bh - 3, cs, 4);
        ctx.fillRect(bx + bw - 3, by + bh - cs + 1, 4, cs);
      }
      ctx.restore();
    }
  }

  BG.TableThemes = {
    THEMES,
    BALL_SKINS,
    TRAIL_SKINS,
    GOAL_FX_SKINS,
    BUTTON_FINISHES,
    GOAL_STYLES,
    PITCH_FX_SKINS,
    getAll,
    get,
    isThemeUnlocked,
    getActiveId,
    getActive,
    getActiveBallSkin,
    getActiveTrailSkin,
    getActiveGoalFx,
    getActiveButtonFinish,
    getActiveGoalStyle,
    getActivePitchFx,
    setActive,
    paintTableSurface,
  };
})(window.BotonGame);
