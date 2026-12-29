/**
 * BotónFútbol 3D — Adaptador Standalone 100% Offline (PWA)
 * - Carga los 36 clubes originales desde data/clubs.json (cero servidor, cero base privada)
 * - Permite crear, editar y guardar clubes propios en localStorage (con escudo y plantel)
 * - Intercepta /api/players?team=... en memoria para que todo el motor funcione 100% offline
 * - Gestiona notificaciones Toast, Tutorial rápido e instalación PWA
 */
(function () {
  "use strict";

  const CUSTOM_CLUBS_KEY = "botonfutbol_custom_clubs_v1";
  const CLUB_OVERRIDES_KEY = "botonfutbol_club_overrides_v1";
  const CUSTOM_CLUB_START_RATING = 60;
  const PLAYER_OVR_MAX = 99;
  const CLUB_OVR_MAX = 99;
  const STAR_SCALE_MAX = 92; // ≥ 92 OVR = 5★ (estilo FIFA: élite mundial = 5 estrellas)
  const CUSTOM_STARTER_POT_POOL = [97, 95, 93, 92, 91, 90, 89, 89, 88, 87, 86];
  const CUSTOM_BENCH_POT_POOL   = [93, 90, 87, 86, 85, 84, 82];
  const CUSTOM_RESERVE_POT_POOL = [88, 84, 81];
  // Servidor público de salas online 1v1 en tiempo real (Render, sin tocar datos privados)
  window.BOTON_ONLINE_API_BASE = window.BOTON_ONLINE_API_BASE || "https://botonapp.onrender.com";
  let baseClubs = [];
  let customClubs = [];
  let clubOverrides = {};
  let clubByLowerName = new Map();
  let editingCustomIdx = -1;
  let editingPresetKey = null;
  let pendingCrestDataUrl = "";
  let pendingCrestConfig = null;
  let pendingKitPattern = "solid";
  let crestBuilderOpen = false;
  let crestUploadedCustom = false;

  const PREMIUM_CREST_FRAMES = [
    { id: "none",          label: "Básico",    icon: "🛡️", cost: 0 },
    { id: "crest_crown",   label: "Corona",    icon: "👑", cost: 65 },
    { id: "crest_laurel",  label: "Laureles",  icon: "🌿", cost: 80 },
    { id: "crest_wings",   label: "Alas",      icon: "🦅", cost: 95 },
    { id: "crest_diamond", label: "Diamante",  icon: "💎", cost: 110 },
    { id: "crest_flame",   label: "Fénix",     icon: "🔥", cost: 125 },
    { id: "crest_stars",   label: "Tricampeón",icon: "🌟", cost: 140 },
    { id: "crest_vintage", label: "Clásico '70",icon: "📼", cost: 0, dlcId: "pack_retro" },
  ];

  const CREST_COLOR_PRESETS = [
    ["#0284c7", "#f8fafc"],
    ["#dc2626", "#111827"],
    ["#16a34a", "#facc15"],
    ["#1e3a8a", "#fbbf24"],
    ["#7c3aed", "#e0f2fe"],
    ["#111827", "#facc15"],
  ];

  function defaultCrestConfig(clubName) {
    const words = String(clubName || "FC").trim().split(/\s+/).filter(Boolean);
    const mono = words.length >= 2
      ? (words[0][0] + words[1][0]).toUpperCase()
      : String(words[0] || "FC").slice(0, 2).toUpperCase();
    return {
      shape: "classic",
      pattern: "stripes",
      color1: "#0284c7",
      color2: "#f8fafc",
      monogram: mono || "FC",
      icon: "ball",
      premiumFrame: "none",
    };
  }

  function sanitizeHex(val, fallback) {
    const s = String(val || "").trim();
    return /^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback;
  }

  function escXml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function buildCrestSvgDataUrl(rawCfg) {
    const cfg = Object.assign(defaultCrestConfig(""), rawCfg || {});
    const shape = ["classic", "round", "heater"].includes(cfg.shape) ? cfg.shape : "classic";
    const pattern = ["solid", "stripes", "half", "sash"].includes(cfg.pattern) ? cfg.pattern : "stripes";
    const c1 = sanitizeHex(cfg.color1, "#0284c7");
    const c2 = sanitizeHex(cfg.color2, "#f8fafc");
    const mono = escXml(String(cfg.monogram || "").toUpperCase().replace(/[^A-Z0-9ÑÁÉÍÓÚ]/g, "").slice(0, 3));
    const icon = ["none", "ball", "star"].includes(cfg.icon) ? cfg.icon : "ball";
    const frame = String(cfg.premiumFrame || "none");
    const isPrem = frame !== "none";

    // Geometría principal del escudo
    const shapeEl = shape === "round"
      ? `<circle cx="60" cy="64" r="37"/>`
      : shape === "heater"
      ? `<path d="M24 30 L96 30 L96 66 Q96 92 60 106 Q24 92 24 66 Z"/>`
      : `<path d="M25 28 Q60 20 95 28 L93 64 Q89 92 60 106 Q31 92 27 64 Z"/>`;

    const borderColor = frame === "crest_wings"
      ? "#e2e8f0"
      : frame === "crest_flame"
      ? "#fb923c"
      : frame === "crest_vintage"
      ? "#eab308"
      : isPrem
      ? "#facc15"
      : "#e2e8f0";

    const patternSvg = pattern === "stripes"
      ? `<rect x="18" y="18" width="84" height="92" fill="${c1}"/>
         <rect x="34" y="18" width="12" height="92" fill="${c2}"/>
         <rect x="54" y="18" width="12" height="92" fill="${c2}"/>
         <rect x="74" y="18" width="12" height="92" fill="${c2}"/>`
      : pattern === "half"
      ? `<rect x="18" y="18" width="42" height="92" fill="${c1}"/>
         <rect x="60" y="18" width="42" height="92" fill="${c2}"/>`
      : pattern === "sash"
      ? `<rect x="18" y="18" width="84" height="92" fill="${c1}"/>
         <polygon points="18,92 84,18 102,18 36,110" fill="${c2}"/>`
      : `<rect x="18" y="18" width="84" height="92" fill="${c1}"/>`;

    let iconSvg = "";
    const iconY = mono ? 78 : 65;
    if (icon === "ball") {
      iconSvg = `<g transform="translate(60,${iconY})">
        <circle r="10.5" fill="#ffffff" stroke="#0f172a" stroke-width="1.8"/>
        <polygon points="0,-5 4.8,-1.5 3,4.2 -3,4.2 -4.8,-1.5" fill="#0f172a"/>
        <line x1="0" y1="-5" x2="0" y2="-10" stroke="#0f172a" stroke-width="1.2"/>
        <line x1="4.8" y1="-1.5" x2="9.4" y2="-3.4" stroke="#0f172a" stroke-width="1.2"/>
        <line x1="-4.8" y1="-1.5" x2="-9.4" y2="-3.4" stroke="#0f172a" stroke-width="1.2"/>
        <line x1="3" y1="4.2" x2="5.6" y2="8.8" stroke="#0f172a" stroke-width="1.2"/>
        <line x1="-3" y1="4.2" x2="-5.6" y2="8.8" stroke="#0f172a" stroke-width="1.2"/>
      </g>`;
    } else if (icon === "star") {
      iconSvg = `<polygon transform="translate(60,${iconY})" points="0,-11 3.1,-3.5 11,-3.5 4.7,1.4 7,9 0,4.5 -7,9 -4.7,1.4 -11,-3.5 -3.1,-3.5" fill="#facc15" stroke="#78350f" stroke-width="1.4"/>`;
    }

    const monoSvg = mono
      ? `<text x="60" y="${icon === "none" ? 72 : 58}" text-anchor="middle" font-family="Outfit,Arial,sans-serif" font-weight="900" font-size="${mono.length >= 3 ? 21 : 25}" fill="#ffffff" stroke="#0f172a" stroke-width="4.2" paint-order="stroke">${mono}</text>`
      : "";

    let backDeco = "";
    let frontDeco = "";
    if (frame === "crest_crown") {
      frontDeco = `<g transform="translate(60,18)">
        <polygon points="-20,12 -24,-6 -10,4 0,-11 10,4 24,-6 20,12" fill="url(#gGold)" stroke="#78350f" stroke-width="1.6" stroke-linejoin="round"/>
        <rect x="-20" y="9" width="40" height="5" rx="2" fill="#f59e0b" stroke="#78350f" stroke-width="1.2"/>
        <circle cx="0" cy="-10" r="2.6" fill="#fef08a"/>
        <circle cx="-23" cy="-5" r="2" fill="#fef08a"/>
        <circle cx="23" cy="-5" r="2" fill="#fef08a"/>
      </g>`;
    } else if (frame === "crest_laurel") {
      backDeco = `<g fill="none" stroke="url(#gGold)" stroke-width="4" stroke-linecap="round">
        <path d="M22 92 Q6 68 18 36"/>
        <path d="M98 92 Q114 68 102 36"/>
      </g>
      <g fill="#facc15" stroke="#78350f" stroke-width="0.9">
        <ellipse cx="13" cy="78" rx="4.5" ry="2.6" transform="rotate(35 13 78)"/>
        <ellipse cx="11" cy="64" rx="4.5" ry="2.6" transform="rotate(18 11 64)"/>
        <ellipse cx="13" cy="50" rx="4.5" ry="2.6" transform="rotate(-8 13 50)"/>
        <ellipse cx="107" cy="78" rx="4.5" ry="2.6" transform="rotate(-35 107 78)"/>
        <ellipse cx="109" cy="64" rx="4.5" ry="2.6" transform="rotate(-18 109 64)"/>
        <ellipse cx="107" cy="50" rx="4.5" ry="2.6" transform="rotate(8 107 50)"/>
      </g>`;
      frontDeco = `<polygon transform="translate(60,14)" points="0,-9 2.5,-2.6 9,-2.6 3.7,1.4 5.7,7.5 0,3.8 -5.7,7.5 -3.7,1.4 -9,-2.6 -2.5,-2.6" fill="url(#gGold)" stroke="#78350f" stroke-width="1.2"/>`;
    } else if (frame === "crest_wings") {
      backDeco = `<g fill="url(#gSilver)" stroke="#334155" stroke-width="1.2">
        <path d="M28 52 L6 38 L13 51 L4 54 L17 65 L9 69 L28 74 Z"/>
        <path d="M92 52 L114 38 L107 51 L116 54 L103 65 L111 69 L92 74 Z"/>
      </g>`;
      frontDeco = `<circle cx="60" cy="64" r="41" fill="none" stroke="rgba(226,232,240,0.5)" stroke-width="1.6" stroke-dasharray="6 4"/>`;
    } else if (frame === "crest_diamond") {
      backDeco = `<polygon points="60,4 114,62 60,116 6,62" fill="rgba(56,189,248,0.18)" stroke="url(#gGold)" stroke-width="2.6"/>`;
      frontDeco = `<g fill="#e0f2fe">
        <polygon points="104,22 106,27 111,29 106,31 104,36 102,31 97,29 102,27"/>
        <polygon points="16,24 17.6,28 21.6,29.6 17.6,31.2 16,35.2 14.4,31.2 10.4,29.6 14.4,28"/>
      </g>`;
    } else if (frame === "crest_flame") {
      backDeco = `<path d="M60 4 C72 18 82 14 78 30 C92 24 99 38 96 58 C104 72 96 100 60 112 C24 100 16 72 24 58 C21 38 28 24 42 30 C38 14 48 18 60 4 Z" fill="url(#gFlame)" opacity="0.92"/>`;
    } else if (frame === "crest_stars") {
      frontDeco = `<g fill="url(#gGold)" stroke="#78350f" stroke-width="1.1">
        <polygon transform="translate(36,19) scale(0.75)" points="0,-9 2.5,-2.6 9,-2.6 3.7,1.4 5.7,7.5 0,3.8 -5.7,7.5 -3.7,1.4 -9,-2.6 -2.5,-2.6"/>
        <polygon transform="translate(60,13) scale(0.95)" points="0,-9 2.5,-2.6 9,-2.6 3.7,1.4 5.7,7.5 0,3.8 -5.7,7.5 -3.7,1.4 -9,-2.6 -2.5,-2.6"/>
        <polygon transform="translate(84,19) scale(0.75)" points="0,-9 2.5,-2.6 9,-2.6 3.7,1.4 5.7,7.5 0,3.8 -5.7,7.5 -3.7,1.4 -9,-2.6 -2.5,-2.6"/>
      </g>
      <path d="M22 96 Q60 112 98 96 L94 105 Q60 120 26 105 Z" fill="url(#gGold)" stroke="#78350f" stroke-width="1.2"/>`;
    } else if (frame === "crest_vintage") {
      backDeco = `<circle cx="60" cy="64" r="46" fill="rgba(120,53,15,0.22)" stroke="#eab308" stroke-width="3.2" stroke-dasharray="5 3"/>`;
      frontDeco = `<polygon transform="translate(60,15)" points="0,-9 2.6,-2.7 9.4,-2.7 3.9,1.5 5.9,7.8 0,4 -5.9,7.8 -3.9,1.5 -9.4,-2.7 -2.6,-2.7" fill="url(#gGold)" stroke="#78350f" stroke-width="1.3"/>
      <path d="M22 95 Q60 110 98 95 L95 107 Q60 121 25 107 Z" fill="#fef3c7" stroke="#92400e" stroke-width="1.5"/>
      <text x="60" y="109" text-anchor="middle" font-family="Georgia,serif" font-weight="900" font-size="9.5" fill="#78350f" letter-spacing="1.2">1970</text>`;
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">`
      + `<defs>`
      + `<clipPath id="cl">${shapeEl}</clipPath>`
      + `<linearGradient id="gGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fef08a"/><stop offset="50%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#b45309"/></linearGradient>`
      + `<linearGradient id="gSilver" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f8fafc"/><stop offset="55%" stop-color="#cbd5e1"/><stop offset="100%" stop-color="#64748b"/></linearGradient>`
      + `<linearGradient id="gFlame" x1="0" y1="1" x2="0" y2="0"><stop offset="0%" stop-color="#dc2626"/><stop offset="55%" stop-color="#f97316"/><stop offset="100%" stop-color="#fef08a"/></linearGradient>`
      + `<linearGradient id="gGloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="rgba(255,255,255,0.34)"/><stop offset="48%" stop-color="rgba(255,255,255,0.05)"/><stop offset="100%" stop-color="rgba(0,0,0,0.22)"/></linearGradient>`
      + `</defs>`
      + backDeco
      + `<g clip-path="url(#cl)">${patternSvg}<rect x="18" y="18" width="84" height="92" fill="url(#gGloss)"/></g>`
      + `<g fill="none" stroke="${borderColor}" stroke-width="${isPrem ? 4.4 : 3.2}" stroke-linejoin="round">${shapeEl}</g>`
      + (isPrem ? `<g fill="none" stroke="#78350f" stroke-width="1.1" opacity="0.65">${shapeEl}</g>` : "")
      + monoSvg + iconSvg + frontDeco
      + `</svg>`;

    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  function isCrestUnlocked(frameId) {
    if (!frameId || frameId === "none") return true;
    const fr = PREMIUM_CREST_FRAMES.find((f) => f.id === frameId);
    if (fr && fr.dlcId) {
      return !!(window.BotonGame && window.BotonGame.Edition && typeof window.BotonGame.Edition.hasDlc === "function" && window.BotonGame.Edition.hasDlc(fr.dlcId));
    }
    if (window.BotonGame && window.BotonGame.Edition && typeof window.BotonGame.Edition.hasKitStudio === "function" && window.BotonGame.Edition.hasKitStudio()) {
      return true;
    }
    const prog = window.BotonGame && window.BotonGame.Progression;
    if (!prog || typeof prog.getState !== "function") return false;
    const st = prog.getState();
    return Array.isArray(st && st.unlockedCosmetics) && st.unlockedCosmetics.includes(frameId);
  }

  function isPlayerNameEffectivelyLocked(p) {
    if (window.BotonGame && window.BotonGame.Edition && typeof window.BotonGame.Edition.hasUnlimitedRename === "function" && window.BotonGame.Edition.hasUnlimitedRename()) {
      return false;
    }
    return !!(p && p.nameLocked);
  }

  function onKitPatternChange(val) {
    const ed = window.BotonGame && window.BotonGame.Edition;
    const hasStudio = !!(ed && typeof ed.hasKitStudio === "function" && ed.hasKitStudio());
    const allowed = ["solid", "stripes", "hoops", "sash", "half"];
    const next = allowed.includes(val) ? val : "solid";
    if (next !== "solid" && !hasStudio) {
      const sel = document.getElementById("clubKitPatternSel");
      if (sel) sel.value = pendingKitPattern || "solid";
      if (ed && typeof ed.openDlcPrompt === "function") ed.openDlcPrompt("Estudio de Camisetas 3D", "club_manager");
      return;
    }
    pendingKitPattern = next;
    const club = getActiveEditingClub();
    if (club) {
      club.kitPattern = next;
      saveActiveClubStorage(club);
    }
  }

  function getClubKitConfig(teamName) {
    if (!teamName) return null;
    const key = normKey(teamName);
    const c = customClubs.find((x) => normKey(x.nombre) === key);
    if (!c) return null;
    const ed = window.BotonGame && window.BotonGame.Edition;
    const hasStudio = !!(ed && typeof ed.hasKitStudio === "function" && ed.hasKitStudio());
    const pat = (hasStudio && c.kitPattern && c.kitPattern !== "solid") ? c.kitPattern : "solid";
    return {
      kitPattern: pat,
      color1: (c.crestConfig && c.crestConfig.color1) || null,
      color2: (c.crestConfig && c.crestConfig.color2) || null,
    };
  }

  function renderCrestBuilder() {
    const panel = document.getElementById("clubCrestBuilderPanel");
    if (!panel) return;
    panel.classList.toggle("hidden", !crestBuilderOpen);
    if (!crestBuilderOpen) return;
    const cfg = pendingCrestConfig || defaultCrestConfig(document.getElementById("clubEditorName")?.value);
    pendingCrestConfig = cfg;

    const prog = window.BotonGame && window.BotonGame.Progression;
    const prest = prog && typeof prog.getPrestige === "function" ? prog.getPrestige() : 0;

    const shapeSel = document.getElementById("crestShapeSel");
    const patSel = document.getElementById("crestPatternSel");
    const c1In = document.getElementById("crestColor1");
    const c2In = document.getElementById("crestColor2");
    const monoIn = document.getElementById("crestMonogram");
    const iconSel = document.getElementById("crestIconSel");
    const kitSel = document.getElementById("clubKitPatternSel");
    const kitBadge = document.getElementById("clubKitDlcBadge");
    if (shapeSel) shapeSel.value = cfg.shape;
    if (patSel) patSel.value = cfg.pattern;
    if (c1In) c1In.value = sanitizeHex(cfg.color1, "#0284c7");
    if (c2In) c2In.value = sanitizeHex(cfg.color2, "#f8fafc");
    if (monoIn && document.activeElement !== monoIn) monoIn.value = cfg.monogram || "";
    if (iconSel) iconSel.value = cfg.icon;
    const hasKit = !!(window.BotonGame && window.BotonGame.Edition && window.BotonGame.Edition.hasKitStudio && window.BotonGame.Edition.hasKitStudio());
    if (kitSel) kitSel.value = hasKit ? (pendingKitPattern || "solid") : "solid";
    if (kitBadge) {
      kitBadge.textContent = hasKit ? "✓ Club Manager" : "👑 Club Manager";
      kitBadge.className = `home-mode-pill ${hasKit ? "is-green" : "is-gold"}`;
    }

    const swBox = document.getElementById("crestColorPresets");
    if (swBox) {
      swBox.innerHTML = CREST_COLOR_PRESETS.map(([a, b]) =>
        `<button type="button" class="crest-color-dot" title="${a} / ${b}" style="background:linear-gradient(135deg,${a} 50%,${b} 50%);" onclick="StandaloneApp.applyCrestColors('${a}','${b}')"></button>`
      ).join("");
    }

    const prestEl = document.getElementById("crestPrestigeLabel");
    if (prestEl) prestEl.textContent = `⭐ ${prest} Prestigio`;

    const grid = document.getElementById("crestFramesGrid");
    if (grid) {
      grid.innerHTML = PREMIUM_CREST_FRAMES.map((fr) => {
        const unlocked = isCrestUnlocked(fr.id);
        const active = (cfg.premiumFrame || "none") === fr.id;
        const previewUrl = buildCrestSvgDataUrl(Object.assign({}, cfg, { premiumFrame: fr.id }));
        const canAfford = unlocked || prest >= fr.cost;
        const foot = active
          ? `<span class="crest-frame-tag is-active">✓ Activo</span>`
          : unlocked
          ? `<span class="crest-frame-tag">Usar</span>`
          : fr.dlcId
          ? `<span class="crest-frame-tag is-locked">💎 Retro '70</span>`
          : `<span class="crest-frame-tag ${canAfford ? "is-buy" : "is-locked"}">🔓 ${fr.cost}⭐</span>`;
        return `<button type="button" class="crest-frame-card ${active ? "is-active" : ""} ${!unlocked ? "is-locked" : ""}" onclick="StandaloneApp.selectCrestFrame('${fr.id}')">
          <img src="${previewUrl}" alt="${escapeHtml(fr.label)}" class="crest-frame-img">
          <span class="crest-frame-name">${fr.icon} ${escapeHtml(fr.label)}</span>
          ${foot}
        </button>`;
      }).join("");
    }
  }

  function toggleCrestBuilder() {
    crestBuilderOpen = !crestBuilderOpen;
    if (crestBuilderOpen && !pendingCrestConfig) {
      pendingCrestConfig = defaultCrestConfig(document.getElementById("clubEditorName")?.value);
    }
    renderCrestBuilder();
  }

  function onCrestFieldChange() {
    const cfg = pendingCrestConfig || defaultCrestConfig(document.getElementById("clubEditorName")?.value);
    cfg.shape = document.getElementById("crestShapeSel")?.value || "classic";
    cfg.pattern = document.getElementById("crestPatternSel")?.value || "stripes";
    cfg.color1 = sanitizeHex(document.getElementById("crestColor1")?.value, "#0284c7");
    cfg.color2 = sanitizeHex(document.getElementById("crestColor2")?.value, "#f8fafc");
    cfg.monogram = String(document.getElementById("crestMonogram")?.value || "").toUpperCase().slice(0, 3);
    cfg.icon = document.getElementById("crestIconSel")?.value || "ball";
    pendingCrestConfig = cfg;
    crestUploadedCustom = false;
    pendingCrestDataUrl = buildCrestSvgDataUrl(cfg);
    updateCrestPreview();
    renderCrestBuilder();
  }

  function applyCrestColors(c1, c2) {
    const cfg = pendingCrestConfig || defaultCrestConfig(document.getElementById("clubEditorName")?.value);
    cfg.color1 = sanitizeHex(c1, "#0284c7");
    cfg.color2 = sanitizeHex(c2, "#f8fafc");
    pendingCrestConfig = cfg;
    crestUploadedCustom = false;
    pendingCrestDataUrl = buildCrestSvgDataUrl(cfg);
    updateCrestPreview();
    renderCrestBuilder();
  }

  function selectCrestFrame(frameId) {
    const fr = PREMIUM_CREST_FRAMES.find((f) => f.id === frameId);
    if (!fr) return;
    if (!isCrestUnlocked(frameId)) {
      if (fr.dlcId && window.BotonGame && window.BotonGame.Edition && typeof window.BotonGame.Edition.openDlcPrompt === "function") {
        window.BotonGame.Edition.openDlcPrompt("Marco de escudo clásico de colección", fr.dlcId);
        return;
      }
      const prog = window.BotonGame && window.BotonGame.Progression;
      if (!prog || typeof prog.unlockCosmetic !== "function") return;
      const res = prog.unlockCosmetic(frameId, 1000);
      if (!res || !res.success) {
        window.showToast((res && res.error) || "Prestigio insuficiente para este escudo.", "error");
        return;
      }
      window.showToast(`🎉 ¡Escudo «${fr.icon} ${fr.label}» desbloqueado y aplicado!`, "success");
      if (window.BotonGame && window.BotonGame.UI && typeof window.BotonGame.UI.renderHomeHub === "function") {
        window.BotonGame.UI.renderHomeHub();
      }
    }
    const cfg = pendingCrestConfig || defaultCrestConfig(document.getElementById("clubEditorName")?.value);
    cfg.premiumFrame = frameId;
    pendingCrestConfig = cfg;
    crestUploadedCustom = false;
    pendingCrestDataUrl = buildCrestSvgDataUrl(cfg);
    updateCrestPreview();
    renderCrestBuilder();
  }
  let deferredInstallPrompt = null;
  let waitingServiceWorker = null;
  let swReloading = false;

  // Estado global mínimo esperado por BotonGame.UI
  window.state = {
    bootstrap: {
      equipos: [],
    },
  };

  function normKey(s) {
    return String(s || "").trim().toLowerCase();
  }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function syncToastHost() {
    const container = document.getElementById("toastContainer");
    if (!container) return null;
    const openDlgs = document.querySelectorAll("dialog[open]");
    const targetHost = openDlgs.length > 0 ? openDlgs[openDlgs.length - 1] : document.body;
    if (container.parentElement !== targetHost) {
      targetHost.appendChild(container);
    }
    if (targetHost && targetHost.tagName === "DIALOG" && !targetHost._toastCloseBound) {
      targetHost._toastCloseBound = true;
      targetHost.addEventListener("close", () => {
        setTimeout(syncToastHost, 0);
      });
    }
    return container;
  }

  // ==================== TOAST NOTIFICATIONS ====================
  window.showToast = function (message, type) {
    const container = syncToastHost();
    if (!container) return;
    const item = document.createElement("div");
    const kind = type || "info";
    item.className = `toast-item toast-${kind}`;
    item.textContent = String(message || "");
    container.appendChild(item);
    setTimeout(() => {
      item.style.opacity = "0";
      item.style.transition = "opacity 0.25s ease";
      setTimeout(() => item.remove(), 260);
    }, 3400);
  };

  function isGkPos(pos) {
    return /arquero|golero|portero|gk/i.test(String(pos || ""));
  }

  // v1.12.0: 4 Habilidades Entrenables (1–20, subir = mejorar) + 4 Físicos Innatos (1–20, fijos)
  const PCF_ATTR_DEFS = [
    { key: "limado",    abbr: "PRE", name: "Precisión (Limado)",     tip: "Precisión (Limado): menor desvío angular al apuntar y tiro más estable." },
    { key: "pulido",    abbr: "DES", name: "Deslizamiento (Pulido)", tip: "Deslizamiento (Pulido): menos rozamiento, desliza más lejos y suave." },
    { key: "velocidad", abbr: "POT", name: "Potencia (Impulso)",     tip: "Potencia (Impulso): mayor velocidad de disparo y alcance." },
    { key: "dureza",    abbr: "IMP", name: "Impacto (Dureza)",       tip: "Impacto (Dureza): calidad del material, rebote limpio y pegada." },
  ];
  const PCF_PHYS_DEFS = [
    { key: "diametro",     abbr: "DIÁ", name: "Diámetro",     tip: "Diámetro físico (3,4 a 5,6 cm) — innato (1–20), no modificable." },
    { key: "altura",       abbr: "ALT", name: "Altura",       tip: "Altura vertical (0,55 a 1,55 cm) — innato (1–20), no modificable." },
    { key: "peso",         abbr: "PES", name: "Peso",         tip: "Peso e inercia de golpe — innato (1–20), no modificable." },
    { key: "angulo_borde", abbr: "ÁNG", name: "Ángulo borde", tip: "Inclinación del borde (1 = pared 0°; mayor = más elevación) — innato (1–20), no modificable." },
  ];

  const RENAME_PASSES_KEY = "boton_rename_passes_v1";
  function getRenamePasses() {
    try { return Math.max(0, Math.floor(Number(localStorage.getItem(RENAME_PASSES_KEY) || "0"))); }
    catch (_) { return 0; }
  }
  function setRenamePasses(n) {
    try { localStorage.setItem(RENAME_PASSES_KEY, String(Math.max(0, Math.floor(Number(n) || 0)))); }
    catch (_) {}
  }
  let _defaultTemplateNamesSet = null;
  function isDefaultTemplateName(name) {
    if (!_defaultTemplateNamesSet) {
      _defaultTemplateNamesSet = new Set(DEFAULT_ROSTER_TEMPLATE.map((r) => normKey(r.name)));
    }
    const nk = normKey(name);
    return !nk || _defaultTemplateNamesSet.has(nk);
  }

  let lastUpgradedInfo = null;
  let trainingOpenIdx = -1;

  // v1.13.0: Estado del Centro de Operaciones del Club
  let clubEditorTab = "squad"; // 'squad' | 'tactics' | 'analysis'
  let squadSubTab = "starters"; // 'starters' | 'bench' | 'reserves' | 'all'
  let squadPosFilter = "ALL"; // 'ALL' | 'GK' | 'DEF' | 'MED' | 'FWD'
  let squadSortBy = "pos"; // 'pos' | 'ovr' | 'pot' | 'limado' | 'pulido' | 'velocidad' | 'dureza'
  let selectedPlayerIdx = 0;
  let comparePlayerIdx = -1;
  let tacticsEditMode = false;
  let tacticsSelectedSlot = -1;
  let tacticsSelectedBenchIdx = -1;
  let tacticsDraftCoords = null;
  let tacticsFormationName = "";
  let tacticsZoomMode = "full";
  let tacticsShowLabels = true;
  let tacticsKickoffGuide = true;
  let clubTacticsBoardInst = null;
  let draftNewRoster = null;

  const GEN_FIRST_NAMES = [
    "Mateo", "Lucas", "Thiago", "Nicolás", "Martín", "Bruno", "Tomás", "Diego", "Gael", "Joaquín",
    "Santiago", "Valentín", "Franco", "Ramiro", "Emiliano", "Facundo", "Lautaro", "Iván", "Agustín", "Marcos",
    "Rafael", "Gabriel", "Daniel", "Pedro", "Hugo", "Leo", "Oliver", "Liam", "Noah", "Julian",
    "Luka", "Enzo", "Dante", "Marco", "Adrian", "Sam", "Alex", "Carlos", "Miguel", "Javier",
    "Henrique", "Caio", "André", "Pablo", "Benjamín",
  ];
  const GEN_LAST_NAMES = [
    "Silva", "Pereira", "Gómez", "Fernández", "Rodríguez", "Suárez", "López", "Sosa", "Díaz", "Torres",
    "Rojas", "Castro", "Vega", "Molina", "Paz", "Acosta", "Cabrera", "Medina", "Herrera", "Vargas",
    "Núñez", "Romero", "Giménez", "Álvarez", "Méndez", "Navarro", "Ortega", "Cruz", "Morales", "Reyes",
    "Santos", "Costa", "Ribeiro", "Oliveira", "Moretti", "Rossi", "Bianchi", "Keller", "Weber", "Novak",
    "Kovacs", "Bauer", "Varela", "Cardoso", "Duarte",
  ];
  const POS_CODE_TO_LABEL = {
    GK: "Arquero",
    DFC: "Defensa",
    LT: "Lateral",
    MC: "Volante",
    ARM: "Enganche",
    EXT: "Extremo",
    DL: "Delantero",
  };

  function makeSeededRng(seedStr) {
    let h = 2166136261 >>> 0;
    const s = String(seedStr || "club");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return () => {
      h = (h + 0x6D2B79F5) >>> 0;
      let t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffleWithRng(arr, rng) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function buildBalancedPositionPlan(rng) {
    const midVariants = [
      ["Volante", "Volante", "Enganche"],
      ["Volante", "Enganche", "Volante"],
      ["Volante", "Volante", "Volante"],
      ["Volante", "Enganche", "Enganche"],
    ];
    const fwdVariants = [
      ["Extremo", "Extremo", "Delantero"],
      ["Extremo", "Delantero", "Delantero"],
    ];
    const midXI = midVariants[Math.floor(rng() * midVariants.length)];
    const fwdXI = fwdVariants[Math.floor(rng() * fwdVariants.length)];
    const defXI = ["Defensa", "Defensa", "Lateral", "Lateral"];
    const bench = [
      "Arquero",
      "Defensa",
      "Lateral",
      "Volante",
      rng() < 0.6 ? "Enganche" : "Volante",
      "Extremo",
      "Delantero",
    ];
    const reserves = [
      rng() < 0.55 ? "Defensa" : "Lateral",
      rng() < 0.55 ? "Volante" : "Enganche",
      rng() < 0.5 ? "Extremo" : "Delantero",
    ];
    return ["Arquero"].concat(defXI, midXI, fwdXI, bench, reserves);
  }

  function inferNaturalPosition(p) {
    if (!p || typeof p !== "object") return "Volante";
    if (p.posicion_natural && String(p.posicion_natural).trim()) return String(p.posicion_natural).trim();
    if (p.posicion_actual && String(p.posicion_actual).trim()) return String(p.posicion_actual).trim();
    return "Volante";
  }

  function createDraftRoster(seedOpt) {
    const clubSeed = seedOpt || (`club_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`);
    const rng = makeSeededRng(clubSeed);
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    const posPlan = buildBalancedPositionPlan(rng);
    const nums = ["1", "2", "6", "3", "4", "5", "8", "10", "7", "11", "9", "12", "13", "14", "15", "16", "17", "18", "19", "20", "21"];
    const starterOvrs = shuffleWithRng([64, 63, 62, 62, 61, 60, 60, 59, 59, 58, 58], rng);
    const benchOvrs = shuffleWithRng([59, 58, 58, 57, 57, 56, 55], rng);
    const reserveOvrs = shuffleWithRng([57, 55, 54], rng);
    const usedNames = new Set();
    const pickUniqueName = () => {
      for (let tries = 0; tries < 60; tries++) {
        const fn = GEN_FIRST_NAMES[Math.floor(rng() * GEN_FIRST_NAMES.length)];
        const ln = GEN_LAST_NAMES[Math.floor(rng() * GEN_LAST_NAMES.length)];
        const full = `${fn} ${ln}`;
        if (!usedNames.has(full)) {
          usedNames.add(full);
          return full;
        }
      }
      return `Jugador ${usedNames.size + 1}`;
    };

    const roster = posPlan.map((posLabel, i) => {
      const name = pickUniqueName();
      const num = nums[i] || String(i + 1);
      const initOvr = i < 11 ? starterOvrs[i] : (i < 18 ? benchOvrs[i - 11] : reserveOvrs[i - 18]);
      const posCode = (attrMod && typeof attrMod.normalizePos === "function") ? attrMod.normalizePos(posLabel) : "MC";
      const synSeed = `${clubSeed}:${name}:${i}`;
      const dp = {
        numero_actual: num,
        nombre_completo: name,
        initialGeneratedName: name,
        posicion_actual: posLabel,
        posicion_natural: posLabel,
        puntaje: initOvr,
        careerGoals: 0,
        goalsBank: 0,
        careerCleanSheets: 0,
        csBank: 0,
        nameLocked: false,
        evoLog: [],
        attrSchemaVer: 3,
      };
      if (attrMod && typeof attrMod.synthesizeInnatePhysicalForPos === "function") {
        const synPhys = attrMod.synthesizeInnatePhysicalForPos(posCode, synSeed, posCode === "DL");
        PCF_PHYS_DEFS.forEach((d) => {
          dp[d.key] = Math.max(1, Math.min(20, Math.round(synPhys[d.key])));
        });
      }
      if (attrMod && typeof attrMod.synthesizeSkillsForRating === "function") {
        const synSk = attrMod.synthesizeSkillsForRating(initOvr, posCode, synSeed);
        PCF_ATTR_DEFS.forEach((d) => {
          dp[d.key] = Math.max(1, Math.min(20, Math.round(synSk[d.key])));
        });
      }
      ensurePlayerPhysicalAttrs(dp);
      if (attrMod && typeof attrMod.calculateOfficialPlayerValue === "function") {
        const cv = attrMod.calculateOfficialPlayerValue(dp, posLabel);
        if (Number.isFinite(cv)) dp.puntaje = Math.max(50, Math.min(PLAYER_OVR_MAX, Math.round(cv)));
      }
      dp.baseSkills = { limado: dp.limado, pulido: dp.pulido, velocidad: dp.velocidad, dureza: dp.dureza };
      dp.spentPe = 0;
      dp.legacySynced = true;
      return dp;
    });
    assignSquadPotentials(roster, clubSeed, false);
    return roster;
  }

  function rerollDraftRoster() {
    if (getActiveEditingClub()) return;
    draftNewRoster = createDraftRoster();
    selectedPlayerIdx = 0;
    comparePlayerIdx = -1;
    tacticsSelectedSlot = -1;
    tacticsSelectedBenchIdx = -1;
    renderClubEditorEvoBar();
    renderActiveClubEditorTab();
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    window.showToast(`🎲 ${tr("Nuevo plantel")}`, "info");
  }

  function rebalanceSkewedCustomClub(club) {
    if (!club || !club.isCustom || club.posBalanceVer === 2) return false;
    const players = Array.isArray(club.jugadores) ? club.jugadores : [];
    if (players.length < 11) { club.posBalanceVer = 2; return true; }
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    if (!attrMod || typeof attrMod.normalizePos !== "function") return false;

    const counts = { GK: 0, DFC: 0, LT: 0, MC: 0, ARM: 0, EXT: 0, DL: 0 };
    players.forEach((p) => {
      const c = attrMod.normalizePos(p.posicion_natural || p.posicion_actual || "MC");
      counts[c] = (counts[c] || 0) + 1;
    });
    const maxOutfield = Math.max(counts.DFC, counts.LT, counts.MC, counts.ARM, counts.EXT, counts.DL);
    const isSkewed = maxOutfield >= 6 || (counts.MC + counts.ARM === 0) || counts.DFC < 2 || counts.LT < 2 || counts.DL < 1;
    if (!isSkewed) {
      club.posBalanceVer = 2;
      return true;
    }

    const totalN = players.length;
    const quotas = totalN >= 21
      ? { GK: 2, DFC: 4, LT: 3, MC: 4, ARM: 2, EXT: 3, DL: totalN - 18 }
      : { GK: 2, DFC: 3, LT: 2, MC: 2, ARM: 1, EXT: 2, DL: Math.max(1, totalN - 12) };
    const used = { GK: 0, DFC: 0, LT: 0, MC: 0, ARM: 0, EXT: 0, DL: 0 };
    const assigned = new Array(totalN).fill(null);
    const prevCodes = players.map((p) => attrMod.normalizePos(p.posicion_natural || p.posicion_actual || "MC"));

    const nameHintCode = (name) => {
      const s = String(name || "");
      if (/arquero|golero/i.test(s)) return "GK";
      if (/defens|central/i.test(s)) return "DFC";
      if (/lateral/i.test(s)) return "LT";
      if (/enganche/i.test(s)) return "ARM";
      if (/volante|medio/i.test(s)) return "MC";
      if (/extremo/i.test(s)) return "EXT";
      if (/delantero/i.test(s)) return "DL";
      return null;
    };
    const numHintCode = (num) => {
      const n = String(num || "").trim();
      if (n === "1" || n === "12") return "GK";
      if (n === "2" || n === "6" || n === "13" || n === "19") return "DFC";
      if (n === "3" || n === "4" || n === "14") return "LT";
      if (n === "5" || n === "8" || n === "15" || n === "16" || n === "20") return "MC";
      if (n === "10") return "ARM";
      if (n === "7" || n === "11" || n === "17") return "EXT";
      if (n === "9" || n === "18" || n === "21") return "DL";
      return null;
    };

    // Pass 1: Keep GKs, obvious template-named roles, and non-overrepresented current roles
    for (let i = 0; i < totalN; i++) {
      const p = players[i];
      const hint = nameHintCode(p.nombre_completo);
      const cur = prevCodes[i];
      if (cur === "GK" && used.GK < quotas.GK) {
        assigned[i] = "GK"; used.GK++;
      } else if (hint && used[hint] < quotas[hint]) {
        assigned[i] = hint; used[hint]++;
      } else if (!(cur === "EXT" && counts.EXT >= 6) && used[cur] < quotas[cur]) {
        assigned[i] = cur; used[cur]++;
      }
    }

    // Pass 2: Assign remaining players by shirt-number role hint, then fill remaining open quotas
    const rng = makeSeededRng(`${club.nombre || "club"}:rebal_v2`);
    const remIndices = [];
    for (let i = 0; i < totalN; i++) if (!assigned[i]) remIndices.push(i);
    const shuffledRem = shuffleWithRng(remIndices, rng);
    for (const i of shuffledRem) {
      const nHint = numHintCode(players[i].numero_actual);
      if (nHint && used[nHint] < quotas[nHint]) {
        assigned[i] = nHint; used[nHint]++;
      }
    }
    const orderCodes = ["DFC", "LT", "MC", "ARM", "DL", "EXT", "GK"];
    for (const i of shuffledRem) {
      if (assigned[i]) continue;
      let pick = "MC";
      for (const code of orderCodes) {
        if (used[code] < quotas[code]) { pick = code; break; }
      }
      assigned[i] = pick;
      used[pick] = (used[pick] || 0) + 1;
    }

    // Apply reassigned roles with matching innate physicals & ZERO OVR loss
    for (let i = 0; i < totalN; i++) {
      const p = players[i];
      const newCode = assigned[i];
      if (!newCode || newCode === prevCodes[i]) continue;
      const newPosLabel = POS_CODE_TO_LABEL[newCode] || "Volante";
      const prevOvr = Math.max(50, Math.min(PLAYER_OVR_MAX, Math.round(Number(p.puntaje) || 60)));
      p.posicion_natural = newPosLabel;
      p.posicion_actual = newPosLabel;
      if (typeof attrMod.synthesizeInnatePhysicalForPos === "function") {
        const synPhys = attrMod.synthesizeInnatePhysicalForPos(newCode, `${club.nombre || "club"}:${p.nombre_completo || i}`, newCode === "DL");
        PCF_PHYS_DEFS.forEach((d) => {
          p[d.key] = Math.max(1, Math.min(20, Math.round(synPhys[d.key])));
        });
      }
      if (typeof attrMod.calculateOfficialPlayerValue === "function") {
        const weights = (attrMod.SKILL_WEIGHTS_BY_POS && attrMod.SKILL_WEIGHTS_BY_POS[newCode]) || {};
        let newOvr = attrMod.calculateOfficialPlayerValue(p, newPosLabel);
        for (let iter = 0; iter < 12 && Number.isFinite(newOvr) && Math.round(newOvr) < prevOvr; iter++) {
          let bestK = null;
          let bestW = -1;
          for (const d of PCF_ATTR_DEFS) {
            const curV = Math.round(Number(p[d.key]) || 1);
            if (curV >= 20) continue;
            const w = (weights[d.key] || 0.25) * (20 - curV);
            if (w > bestW) { bestW = w; bestK = d.key; }
          }
          if (!bestK) break;
          p[bestK] = Math.min(20, Math.round(Number(p[bestK]) || 1) + 1);
          newOvr = attrMod.calculateOfficialPlayerValue(p, newPosLabel);
        }
        p.puntaje = Math.max(prevOvr, Math.min(PLAYER_OVR_MAX, Math.round(Number.isFinite(newOvr) ? newOvr : prevOvr)));
      } else {
        p.puntaje = prevOvr;
      }
      const physMax = computePhysicalMaxOvr(p);
      if (Number.isFinite(Number(p.potencial))) {
        p.potencial = Math.max(p.puntaje, Math.min(PLAYER_OVR_MAX, Math.min(physMax, Math.round(Number(p.potencial)))));
      } else {
        p.potencial = Math.max(p.puntaje, physMax);
      }
    }

    club.posBalanceVer = 2;
    return true;
  }

  function getActiveEditingClub() {
    if (editingPresetKey && clubOverrides[editingPresetKey]) return clubOverrides[editingPresetKey];
    return editingCustomIdx >= 0 ? (customClubs[editingCustomIdx] || null) : null;
  }

  function saveActiveClubStorage(club) {
    if (club && club.isPresetOverride) saveClubOverridesToStorage();
    else saveCustomClubsToStorage();
  }

  function getWorkingRoster() {
    const club = getActiveEditingClub();
    if (club && Array.isArray(club.jugadores)) return club.jugadores;
    if (!draftNewRoster) draftNewRoster = createDraftRoster();
    return draftNewRoster;
  }

  function seededShuffleList(arr, seedStr) {
    const out = arr.slice();
    let h = 2166136261 >>> 0;
    const s = String(seedStr || "club");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    const nextRand = () => {
      h = (Math.imul(h ^ (h >>> 15), 2246822507) + 1013904223) >>> 0;
      return h / 4294967296;
    };
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(nextRand() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function computePhysicalMaxOvr(p) {
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    if (!p || !attrMod || typeof attrMod.calculateOfficialPlayerValue !== "function") {
      return PLAYER_OVR_MAX;
    }
    const maxProbe = {
      limado: 20, pulido: 20, velocidad: 20, dureza: 20,
      diametro: p.diametro, altura: p.altura, peso: p.peso, angulo_borde: p.angulo_borde,
    };
    const v = attrMod.calculateOfficialPlayerValue(maxProbe, p.posicion_actual);
    return Number.isFinite(v) ? Math.max(50, Math.min(PLAYER_OVR_MAX, Math.round(v))) : PLAYER_OVR_MAX;
  }

  function assignSquadPotentials(players, seedName, isPreset) {
    if (!Array.isArray(players) || players.length === 0) return false;
    let mutated = false;
    if (isPreset) {
      for (let i = 0; i < players.length; i++) {
        const p = players[i];
        if (!p || typeof p !== "object") continue;
        const cur = Math.max(50, Math.min(PLAYER_OVR_MAX, Math.round(Number(p.puntaje) || 65)));
        const existing = Number(p.potencial);
        if (Number.isFinite(existing) && existing >= 50) {
          const physMax = computePhysicalMaxOvr(p);
          const clamped = Math.max(cur, Math.min(PLAYER_OVR_MAX, Math.min(physMax, Math.round(existing))));
          if (clamped !== p.potencial) { p.potencial = clamped; mutated = true; }
          continue;
        }
        const bump = cur >= 93 ? 2 : cur >= 86 ? 4 : 6;
        const physMax = computePhysicalMaxOvr(p);
        p.potencial = Math.max(cur, Math.min(PLAYER_OVR_MAX, Math.min(physMax, cur + bump)));
        mutated = true;
      }
      return mutated;
    }

    const starterPool = seededShuffleList(CUSTOM_STARTER_POT_POOL, `${seedName || "custom_club"}:xi`);
    const benchPool   = seededShuffleList(CUSTOM_BENCH_POT_POOL,   `${seedName || "custom_club"}:bench`);
    const reservePool = seededShuffleList(CUSTOM_RESERVE_POT_POOL, `${seedName || "custom_club"}:res`);
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (!p || typeof p !== "object") continue;
      const cur = Math.max(50, Math.min(PLAYER_OVR_MAX, Math.round(Number(p.puntaje) || CUSTOM_CLUB_START_RATING)));
      const physMax = computePhysicalMaxOvr(p);
      const existing = Number(p.potencial);
      if (Number.isFinite(existing) && existing >= 50) {
        const clamped = Math.max(cur, Math.min(PLAYER_OVR_MAX, Math.min(physMax, Math.round(existing))));
        if (clamped !== p.potencial) { p.potencial = clamped; mutated = true; }
        continue;
      }
      let targetPot = 84;
      if (i < 11) targetPot = starterPool[i] || 88;
      else if (i < 18) targetPot = benchPool[i - 11] || 85;
      else targetPot = reservePool[(i - 18) % reservePool.length] || 84;
      p.potencial = Math.max(cur, Math.min(PLAYER_OVR_MAX, Math.min(physMax, targetPot)));
      mutated = true;
    }
    return mutated;
  }

  function computePlayerPotential(p) {
    if (!p) return 90;
    const cur = Math.max(50, Math.min(PLAYER_OVR_MAX, Math.round(Number(p.puntaje) || CUSTOM_CLUB_START_RATING)));
    const physMax = computePhysicalMaxOvr(p);
    const rawPot = Number(p.potencial);
    if (Number.isFinite(rawPot) && rawPot >= 50) {
      return Math.max(cur, Math.min(PLAYER_OVR_MAX, Math.min(physMax, Math.round(rawPot))));
    }
    return Math.max(cur, physMax);
  }

  function getPotentialTierInfo(pot) {
    const v = Math.round(Number(pot) || 0);
    if (v >= 94) return { icon: "🌟", label: "Joya del Club", cls: "is-gem" };
    if (v >= 90) return { icon: "⭐", label: "Titular Élite", cls: "is-elite" };
    if (v >= 85) return { icon: "🔹", label: "Titular Sólido", cls: "is-solid" };
    return { icon: "📋", label: "Rotación", cls: "is-rot" };
  }

  function pushPlayerEvoLog(p, attrKey, fromVal, toVal, newOvr, via) {
    if (!p || typeof p !== "object") return;
    if (!Array.isArray(p.evoLog)) p.evoLog = [];
    const def = PCF_ATTR_DEFS.find((d) => d.key === attrKey);
    p.evoLog.unshift({
      attrKey,
      attrAbbr: def ? def.abbr : String(attrKey || "").toUpperCase().slice(0, 3),
      from: Math.round(Number(fromVal) || 0),
      to: Math.round(Number(toVal) || 0),
      ovr: Math.round(Number(newOvr) || 0),
      via: via || "PE",
      ts: Date.now(),
    });
    if (p.evoLog.length > 12) p.evoLog.length = 12;
  }

  function posGroupFor(pos) {
    if (isGkPos(pos)) return "GK";
    if (/defens|central|lateral|dfc|lt/i.test(String(pos || ""))) return "DEF";
    if (/delanter|extremo|dl|ext/i.test(String(pos || ""))) return "FWD";
    return "MED";
  }

  function cloneClubDraftCoords(formName) {
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    const descs = (attrMod && typeof attrMod.getFormationSlotDescriptors === "function")
      ? attrMod.getFormationSlotDescriptors(formName || "4.3.3 Saque inicial")
      : [];
    return descs.slice(0, 11).map((d, idx) => ({
      role: d.role || (idx === 0 ? "GK" : "MC"),
      shortRole: d.shortRole || (idx === 0 ? "GK" : "MC"),
      fx: Math.max(0, Math.min(1, Number.isFinite(Number(d.fx)) ? Number(d.fx) : ((Number(d.px) || 50) / 100))),
      fy: Math.max(0.02, Math.min(0.98, Number.isFinite(Number(d.fy)) ? Number(d.fy) : ((Number(d.py) || 50) / 100))),
    }));
  }

  function saveClubLineupFromSplit(club, rows, starterEntries, benchEntries, formName) {
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    if (!club || !club.nombre || !attrMod || typeof attrMod.saveDefaultLineup !== "function") return;
    if (!Array.isArray(starterEntries) || starterEntries.length < 11) return;
    const gkName = starterEntries[0] && starterEntries[0].player ? starterEntries[0].player.nombre_completo : "";
    const outfieldNames = starterEntries.slice(1, 11).map((e) => (e && e.player ? e.player.nombre_completo : "")).filter(Boolean);
    const benchNames = (benchEntries || []).slice(0, 7).map((e) => (e && e.player ? e.player.nombre_completo : "")).filter(Boolean);
    if (!gkName || outfieldNames.length < 10) return;
    attrMod.saveDefaultLineup(club.nombre, {
      gk: gkName,
      outfield: outfieldNames,
      bench: benchNames,
      formation: formName || "4.3.3 Saque inicial",
    });
    if (window.BotonGame && window.BotonGame.UI && typeof window.BotonGame.UI.updateLineupBadges === "function") {
      window.BotonGame.UI.updateLineupBadges();
    }
  }

  function ensurePlayerPhysicalAttrs(p) {
    if (!p || typeof p !== "object") return false;
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    const skillVals = PCF_ATTR_DEFS.map((d) => Number(p[d.key]));
    const skillsOk = PCF_ATTR_DEFS.every((d, idx) =>
      p[d.key] !== undefined && p[d.key] !== null && p[d.key] !== "" &&
      Number.isFinite(skillVals[idx]) && skillVals[idx] >= 1 && skillVals[idx] <= 20 &&
      Math.abs(skillVals[idx] - Math.round(skillVals[idx])) <= 0.001
    );
    const physVals = PCF_PHYS_DEFS.map((d) => Number(p[d.key]));
    const physOk = PCF_PHYS_DEFS.every((d, idx) =>
      p[d.key] !== undefined && p[d.key] !== null && p[d.key] !== "" &&
      Number.isFinite(physVals[idx]) && physVals[idx] >= 1 && physVals[idx] <= 20 &&
      Math.abs(physVals[idx] - Math.round(physVals[idx])) <= 0.001
    );
    const hasSchemaV3 = p.attrSchemaVer === 3;
    if (hasSchemaV3 && skillsOk && physOk) return false;

    const preservedOvr = Math.max(50, Math.min(PLAYER_OVR_MAX, Math.round(Number(p.puntaje) || CUSTOM_CLUB_START_RATING)));
    const posKey = attrMod && attrMod.normalizePos ? attrMod.normalizePos(p.posicion_actual) : "MC";
    const isNumberNine = posKey !== "GK" && (posKey === "DL" || (String(p.numero_actual || "").trim() === "9" && posKey !== "DFC" && posKey !== "LT"));

    // Preservar siempre los físicos innatos existentes válidos; solo sintetizar si faltan o son inválidos
    if (!physOk) {
      const synPhys = (attrMod && typeof attrMod.synthesizeInnatePhysicalForPos === "function")
        ? attrMod.synthesizeInnatePhysicalForPos(posKey, p.nombre_completo || p.numero_actual || posKey, isNumberNine)
        : { diametro: 14, altura: 13, peso: 13, angulo_borde: posKey === "GK" ? 1 : 11 };
      PCF_PHYS_DEFS.forEach((d, idx) => {
        if (Number.isFinite(physVals[idx]) && physVals[idx] >= 1 && physVals[idx] <= 20) {
          p[d.key] = Math.round(physVals[idx]);
        } else {
          p[d.key] = Math.max(1, Math.min(20, Math.round(synPhys[d.key])));
        }
      });
    }
    if (isGkPos(p.posicion_actual) && !hasSchemaV3 && !physOk) {
      p.angulo_borde = 1;
    }

    if (!skillsOk || (p.attrSchemaVer !== 2 && p.attrSchemaVer !== 3)) {
      if (attrMod && typeof attrMod.synthesizeSkillsForRating === "function") {
        const syn = attrMod.synthesizeSkillsForRating(preservedOvr, posKey, p.nombre_completo || p.numero_actual || posKey);
        PCF_ATTR_DEFS.forEach((d) => {
          p[d.key] = Math.max(1, Math.min(20, Math.round(syn[d.key] || 10)));
        });
      } else {
        PCF_ATTR_DEFS.forEach((d) => {
          p[d.key] = Math.max(1, Math.min(20, Math.round(Number(p[d.key]) || 10)));
        });
      }
    }
    p.attrSchemaVer = 3;

    if (attrMod && typeof attrMod.calculateOfficialPlayerValue === "function") {
      const calcVal = attrMod.calculateOfficialPlayerValue(p, p.posicion_actual);
      if (Number.isFinite(calcVal)) {
        p.puntaje = Math.max(50, Math.min(PLAYER_OVR_MAX, Math.round(calcVal)));
      }
    }
    return true;
  }

  function upgradePlayerTowardOptimal(p, targetGain) {
    ensurePlayerPhysicalAttrs(p);
    const cap = computePlayerPotential(p);
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    if (!attrMod || !attrMod.SKILL_WEIGHTS_BY_POS || typeof attrMod.calculateOfficialPlayerValue !== "function") {
      p.puntaje = Math.min(cap, (Number(p.puntaje) || CUSTOM_CLUB_START_RATING) + (targetGain || 1));
      return [];
    }
    const posKey = attrMod.normalizePos(p.posicion_actual);
    const weights = attrMod.SKILL_WEIGHTS_BY_POS[posKey] || attrMod.SKILL_WEIGHTS_BY_POS.MC;
    const curRaw = attrMod.calculateOfficialPlayerValue(p, p.posicion_actual);
    const startVal = Number.isFinite(curRaw) ? curRaw : (Number(p.puntaje) || CUSTOM_CLUB_START_RATING);
    const targetVal = Math.min(cap, Math.round(Number(p.puntaje) || startVal) + (targetGain || 1));
    const changed = {};

    for (let stepIdx = 0; stepIdx < 16; stepIdx++) {
      const nowVal = attrMod.calculateOfficialPlayerValue(p, p.posicion_actual);
      if (Number.isFinite(nowVal) && Math.round(nowVal) >= targetVal) break;

      let bestKey = null;
      let bestScore = -1;
      for (const d of PCF_ATTR_DEFS) {
        const cur = Math.round(Number(p[d.key]));
        if (!Number.isFinite(cur) || cur >= 20) continue;
        const w = weights[d.key] || 0.25;
        const score = w * (20 - cur);
        if (score > bestScore) {
          bestScore = score;
          bestKey = d.key;
        }
      }
      if (!bestKey) break;
      p[bestKey] = Math.min(20, Math.round(Number(p[bestKey])) + 1);
      changed[bestKey] = true;
    }

    const finalVal = attrMod.calculateOfficialPlayerValue(p, p.posicion_actual);
    p.puntaje = Math.min(
      cap,
      Math.max(targetVal, Number.isFinite(finalVal) ? Math.round(finalVal) : targetVal)
    );
    return Object.keys(changed);
  }

  function getTrainingCost(rating, maxCapOpt) {
    const r = Math.round(Number(rating) || CUSTOM_CLUB_START_RATING);
    const cap = Number.isFinite(Number(maxCapOpt)) ? Math.min(PLAYER_OVR_MAX, Math.round(Number(maxCapOpt))) : PLAYER_OVR_MAX;
    if (r >= cap) return null;
    if (r < 65) return 3;
    if (r < 70) return 4;
    if (r < 75) return 6;
    if (r < 80) return 9;
    if (r < 84) return 13;
    if (r < 87) return 18;
    if (r < 90) return 25;
    if (r < 93) return 35;
    if (r < 96) return 48;
    return 65;
  }

  function getGoalsForAutoUpgrade(rating) {
    const r = Math.round(Number(rating) || CUSTOM_CLUB_START_RATING);
    if (r < 70) return 6;
    if (r < 80) return 10;
    if (r < 87) return 16;
    return 24;
  }

  function getCleanSheetsForAutoUpgrade(rating) {
    const r = Math.round(Number(rating) || CUSTOM_CLUB_START_RATING);
    if (r < 70) return 4;
    if (r < 80) return 7;
    if (r < 87) return 12;
    return 18;
  }

  function recomputeClubRating(club) {
    const players = Array.isArray(club && club.jugadores) ? club.jugadores : [];
    if (players.length === 0) {
      if (club) {
        club.nivel = CUSTOM_CLUB_START_RATING;
        club.exactNivel = CUSTOM_CLUB_START_RATING;
        club.potencial = 90;
      }
      return CUSTOM_CLUB_START_RATING;
    }
    const gks = players.filter((p) => isGkPos(p && p.posicion_actual)).sort((a, b) => (Number(b.puntaje) || 60) - (Number(a.puntaje) || 60));
    const field = players.filter((p) => !isGkPos(p && p.posicion_actual)).sort((a, b) => (Number(b.puntaje) || 60) - (Number(a.puntaje) || 60));
    const xi = [];
    if (gks.length > 0) xi.push(gks[0]);
    for (let i = 0; i < field.length && xi.length < 11; i++) xi.push(field[i]);
    if (xi.length < 11) {
      for (let i = 1; i < gks.length && xi.length < 11; i++) xi.push(gks[i]);
    }
    const sum = xi.reduce((acc, p) => acc + (Number(p && p.puntaje) || CUSTOM_CLUB_START_RATING), 0);
    const exact = Math.max(50, Math.min(CLUB_OVR_MAX, sum / Math.max(1, xi.length)));
    const avg = Math.round(exact);
    const potSum = xi.reduce((acc, p) => acc + computePlayerPotential(p), 0);
    club.nivel = avg;
    club.exactNivel = Math.round(exact * 100) / 100;
    club.potencial = Math.max(avg, Math.min(CLUB_OVR_MAX, Math.round(potSum / Math.max(1, xi.length))));
    return avg;
  }

  function starterInitialRating(idx, pos) {
    if (idx >= 11) return isGkPos(pos) ? 58 : 57;
    if (isGkPos(pos) || idx === 0) return 61;
    if (idx === 8 || idx === 9) return 61;
    if (idx === 2 || idx === 5 || idx === 6) return 59;
    return CUSTOM_CLUB_START_RATING;
  }

  function normalizeCustomClub(club) {
    if (!club || typeof club !== "object") return false;
    let mutated = false;
    if (!club.isCustom) { club.isCustom = true; mutated = true; }
    if (!Number.isFinite(Number(club.trainingPoints))) { club.trainingPoints = 0; mutated = true; }
    club.trainingPoints = Math.max(0, Math.floor(Number(club.trainingPoints) || 0));
    club.matchesPlayed = Math.max(0, Math.floor(Number(club.matchesPlayed) || 0));
    club.wins = Math.max(0, Math.floor(Number(club.wins) || 0));
    club.promotions = Math.max(0, Math.floor(Number(club.promotions) || 0));
    club.titles = Math.max(0, Math.floor(Number(club.titles) || 0));
    if (!Array.isArray(club.jugadores)) club.jugadores = [];
    // Completar clubes personalizados antiguos hasta 21 jugadores (11 titulares + 7 suplentes + 3 no convocados)
    // sin alterar ninguno de los jugadores ni atributos ya entrenados.
    if (club.jugadores.length < 21) {
      const usedNums = new Set(club.jugadores.map((p) => String((p && p.numero_actual) || "").trim()).filter(Boolean));
      const usedNames = new Set(club.jugadores.map((p) => normKey((p && p.nombre_completo) || "")).filter(Boolean));
      for (let ti = 0; ti < DEFAULT_ROSTER_TEMPLATE.length && club.jugadores.length < 21; ti++) {
        const tpl = DEFAULT_ROSTER_TEMPLATE[ti];
        if (usedNames.has(normKey(tpl.name))) continue;
        let num = tpl.num;
        let nextFree = 1;
        while (usedNums.has(String(num))) {
          num = String(nextFree++);
        }
        usedNums.add(String(num));
        usedNames.add(normKey(tpl.name));
        const addIdx = club.jugadores.length;
        const added = {
          nombre_completo: tpl.name,
          club_actual: club.nombre || "",
          numero_actual: String(num),
          posicion_actual: tpl.pos,
          posicion_natural: tpl.pos,
          foto: "",
          puntaje: starterInitialRating(addIdx, tpl.pos),
          careerGoals: 0,
          goalsBank: 0,
          careerCleanSheets: 0,
          csBank: 0,
        };
        ensurePlayerPhysicalAttrs(added);
        club.jugadores.push(added);
        mutated = true;
      }
    }
    club.jugadores.forEach((p, idx) => {
      if (!p || typeof p !== "object") return;
      const curR = Number(p.puntaje);
      if (!Number.isFinite(curR) || curR < 40) {
        p.puntaje = starterInitialRating(idx, p.posicion_actual);
        mutated = true;
      } else {
        const clamped = Math.max(50, Math.min(PLAYER_OVR_MAX, Math.round(curR)));
        if (clamped !== p.puntaje) { p.puntaje = clamped; mutated = true; }
      }
      if (!Number.isFinite(Number(p.careerGoals))) p.careerGoals = 0;
      if (!Number.isFinite(Number(p.goalsBank))) p.goalsBank = 0;
      if (!Number.isFinite(Number(p.careerCleanSheets))) p.careerCleanSheets = 0;
      if (!Number.isFinite(Number(p.csBank))) p.csBank = 0;
      if (p.nameLocked === undefined) {
        p.nameLocked = !isDefaultTemplateName(p.nombre_completo);
        mutated = true;
      }
      if (ensurePlayerPhysicalAttrs(p)) mutated = true;
      if (!p.posicion_natural) {
        p.posicion_natural = inferNaturalPosition(p);
        mutated = true;
      }
    });
    if (assignSquadPotentials(club.jugadores, club.nombre || "club", false)) mutated = true;
    if (rebalanceSkewedCustomClub(club)) mutated = true;
    const prevN = Number(club.nivel);
    const nextN = recomputeClubRating(club);
    if (prevN !== nextN) mutated = true;
    return mutated;
  }

  // ==================== GESTIÓN DE CLUBES OFFLINE ====================
  function loadCustomClubs() {
    try {
      const raw = localStorage.getItem(CUSTOM_CLUBS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      customClubs = Array.isArray(parsed) ? parsed : [];
      let migrated = false;
      customClubs.forEach((c) => {
        if (normalizeCustomClub(c)) migrated = true;
      });
      if (migrated) saveCustomClubsToStorage();
    } catch (_) {
      customClubs = [];
    }
  }

  function loadClubOverrides() {
    try {
      const raw = localStorage.getItem(CLUB_OVERRIDES_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      clubOverrides = (parsed && typeof parsed === "object" && !Array.isArray(parsed)) ? parsed : {};
      let migrated = false;
      Object.keys(clubOverrides).forEach((k) => {
        const c = clubOverrides[k];
        if (!c || !c.nombre) { delete clubOverrides[k]; migrated = true; return; }
        if (normalizePresetClubOverride(c)) migrated = true;
      });
      if (migrated) saveClubOverridesToStorage();
    } catch (_) {
      clubOverrides = {};
    }
  }

  function getActiveTournamentUserTeam() {
    const isDemo = !!(window.BotonGame && window.BotonGame.Edition && typeof window.BotonGame.Edition.isDemo === "function" && window.BotonGame.Edition.isDemo());
    const key = isDemo ? "botonapp_virtual_championship_demo_v1" : "botonapp_virtual_championship_v1";
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return "";
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.userTeam || parsed.phase === "finished") return "";
      return String(parsed.userTeam);
    } catch (_) {
      return "";
    }
  }

  function isPresetClubInActiveTournament(teamName) {
    const activeTeam = getActiveTournamentUserTeam();
    if (!activeTeam || !teamName) return false;
    return normKey(activeTeam) === normKey(teamName);
  }

  function pruneInactivePresetOverrides() {
    let changed = false;
    Object.keys(clubOverrides).forEach((k) => {
      const c = clubOverrides[k];
      if (!c || !isPresetClubInActiveTournament(c.nombre)) {
        delete clubOverrides[k];
        if (editingPresetKey === k) editingPresetKey = null;
        changed = true;
      }
    });
    if (changed) saveClubOverridesToStorage();
    return changed;
  }

  function clearPresetClubOverride(teamName) {
    const k = normKey(teamName);
    let changed = false;
    if (k && clubOverrides[k]) {
      delete clubOverrides[k];
      if (editingPresetKey === k) editingPresetKey = null;
      changed = true;
    }
    if (pruneInactivePresetOverrides()) changed = true;
    if (changed) {
      saveClubOverridesToStorage();
      rebuildClubIndex();
      refreshGameSelectors();
      syncExternalClubViews();
    }
  }

  function saveClubOverridesToStorage() {
    try {
      localStorage.setItem(CLUB_OVERRIDES_KEY, JSON.stringify(clubOverrides));
    } catch (_) {
      window.showToast("No se pudo guardar en el almacenamiento local (espacio lleno).", "error");
    }
  }

  function normalizePresetClubOverride(club) {
    if (!club || typeof club !== "object") return false;
    let mutated = false;
    if (!club.isPresetOverride) { club.isPresetOverride = true; mutated = true; }
    if (!Number.isFinite(Number(club.trainingPoints))) { club.trainingPoints = 0; mutated = true; }
    if (!Number.isFinite(Number(club.matchesPlayed))) { club.matchesPlayed = 0; mutated = true; }
    if (!Number.isFinite(Number(club.wins))) { club.wins = 0; mutated = true; }
    if (!Number.isFinite(Number(club.promotions))) { club.promotions = 0; mutated = true; }
    if (!Number.isFinite(Number(club.titles))) { club.titles = 0; mutated = true; }
    if (!Array.isArray(club.jugadores)) { club.jugadores = []; mutated = true; }
    const baseClubRef = baseClubs.find((b) => normKey(b.nombre) === normKey(club.nombre));
    const baseOvr = (baseClubRef && Number.isFinite(Number(baseClubRef.nivel))) ? Number(baseClubRef.nivel) : (Number(club.nivel) || 74);
    club.jugadores.forEach((p, idx) => {
      if (!p || typeof p !== "object") return;
      if (!Number.isFinite(Number(p.puntaje)) || Number(p.puntaje) <= 0) {
        p.puntaje = Math.max(50, Math.min(PLAYER_OVR_MAX, Math.round(baseOvr - (idx >= 11 ? 3 : 0))));
        mutated = true;
      }
      if (!Number.isFinite(Number(p.careerGoals))) p.careerGoals = 0;
      if (!Number.isFinite(Number(p.goalsBank))) p.goalsBank = 0;
      if (!Number.isFinite(Number(p.careerCleanSheets))) p.careerCleanSheets = 0;
      if (!Number.isFinite(Number(p.csBank))) p.csBank = 0;
      if (p.nameLocked === undefined) p.nameLocked = true;
      if (!Array.isArray(p.evoLog)) p.evoLog = [];
      if (ensurePlayerPhysicalAttrs(p)) mutated = true;
      if (!p.posicion_natural) {
        p.posicion_natural = p.posicion_actual || "Volante";
        mutated = true;
      }
    });
    if (assignSquadPotentials(club.jugadores, club.nombre || "preset", true)) mutated = true;
    const prevN = Number(club.nivel);
    const nextN = recomputeClubRating(club);
    if (prevN !== nextN) mutated = true;
    return mutated;
  }

  function ensurePresetClubOverride(teamName) {
    const key = normKey(teamName);
    if (!key) return null;
    if (clubOverrides[key]) {
      normalizePresetClubOverride(clubOverrides[key]);
      return clubOverrides[key];
    }
    const base = baseClubs.find((b) => normKey(b.nombre) === key);
    if (!base) return null;
    const clone = JSON.parse(JSON.stringify(base));
    clone.isPresetOverride = true;
    clone.isCustom = false;
    clone.trainingPoints = 0;
    clone.matchesPlayed = 0;
    clone.wins = 0;
    clone.promotions = 0;
    clone.titles = 0;
    normalizePresetClubOverride(clone);
    clubOverrides[key] = clone;
    saveClubOverridesToStorage();
    rebuildClubIndex();
    return clone;
  }

  function saveCustomClubsToStorage() {
    try {
      localStorage.setItem(CUSTOM_CLUBS_KEY, JSON.stringify(customClubs));
    } catch (_) {
      window.showToast("No se pudo guardar en el almacenamiento local (espacio lleno).", "error");
    }
  }

  function rebuildClubIndex() {
    clubByLowerName.clear();
    const mergedPresets = baseClubs.map((c) => {
      const k = normKey(c && c.nombre);
      return (k && clubOverrides[k]) ? clubOverrides[k] : c;
    });
    const all = [...customClubs, ...mergedPresets];
    const equipos = [];
    for (const c of all) {
      if (!c || !c.nombre) continue;
      const key = normKey(c.nombre);
      if (clubByLowerName.has(key)) continue;
      clubByLowerName.set(key, c);
      const rt = Math.max(1, Math.min(100, Number(c.nivel) || CUSTOM_CLUB_START_RATING));
      equipos.push({
        nombre: c.nombre,
        escudo: c.escudo || "",
        apodo: c.apodo || "",
        nivel: rt,
        entrenador: c.isCustom ? "Mi Club" : (c.isPresetOverride ? "Gestionado" : ""),
        isCustom: !!c.isCustom,
        isPresetOverride: !!c.isPresetOverride,
      });
    }
    window.state.bootstrap.equipos = equipos;
  }

  const LEGACY_CLUB_RENAMES = {
    "casablanca fc": "Puerto Marfil FC",
    "cervera fc": "Atlético Caleta",
    "estudiantil": "Academia del Prado",
    "new cf": "Horizonte CF",
    "strong": "Titanes del Oeste",
    "royalty": "Corona Dorada FC",
    "cyndal": "Brisa Austral",
  };

  function resolveClubRecord(teamName) {
    const key = normKey(teamName);
    const direct = clubByLowerName.get(key);
    if (direct) return direct;
    const mapped = LEGACY_CLUB_RENAMES[key];
    return mapped ? clubByLowerName.get(normKey(mapped)) : null;
  }

  window.getTeamBadgeUrl = function (teamName) {
    const rec = resolveClubRecord(teamName);
    return rec && rec.escudo ? rec.escudo : "";
  };

  window.getTeamRating = function (teamName) {
    const rec = resolveClubRecord(teamName);
    if (!rec) return 74;
    const n = Number(rec.nivel);
    if (Number.isFinite(n) && n >= 1 && n <= 100) return Math.round(n);
    if (Array.isArray(rec.jugadores) && rec.jugadores.length > 0) {
      const vals = rec.jugadores.map((p) => Number(p && p.puntaje)).filter((v) => Number.isFinite(v) && v > 0);
      if (vals.length > 0) return Math.max(1, Math.min(100, Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)));
    }
    return 74;
  };

  // Interceptar únicamente /api/players para responder 100% offline desde memoria
  const nativeFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    const urlStr = typeof input === "string" ? input : (input && input.url) || "";
    if (urlStr.includes("/api/players")) {
      try {
        const parsed = new URL(urlStr, window.location.origin);
        const team = parsed.searchParams.get("team") || "";
        const rec = resolveClubRecord(team);
        const roster = rec && Array.isArray(rec.jugadores) ? rec.jugadores : [];
        return Promise.resolve(
          new Response(JSON.stringify(roster), {
            status: 200,
            headers: { "Content-Type": "application/json; charset=utf-8" },
          })
        );
      } catch (_) {
        return Promise.resolve(
          new Response("[]", {
            status: 200,
            headers: { "Content-Type": "application/json; charset=utf-8" },
          })
        );
      }
    }
    return nativeFetch(input, init);
  };

  function refreshGameSelectors() {
    const prevVals = {};
    const ids = ["gameTeam1", "gameTeam2", "trainTeamSelect", "gameChampTeam", "gameOnlineHostTeam", "gameOnlineGuestTeam"];
    ids.forEach((id) => {
      const sel = document.getElementById(id);
      if (sel) prevVals[id] = sel.value;
    });

    if (window.BotonGame && window.BotonGame.UI) {
      if (typeof window.BotonGame.UI.init === "function") {
        window.BotonGame.UI.init();
      }
      // Re-poblar selects si ya estaba inicializado
      const equipos = (window.state.bootstrap.equipos || [])
        .slice()
        .sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
      const optsHtml = equipos
        .map((e) => `<option value="${escapeHtml(e.nombre)}">${escapeHtml(e.nombre)} (${e.nivel || 74})${e.isCustom ? " ★" : ""}</option>`)
        .join("");

      const trSel = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
      ids.forEach((id, idx) => {
        const sel = document.getElementById(id);
        if (!sel) return;
        const randomOpt = id === "gameTeam2"
          ? `<option value="__RANDOM__">🎲 ${escapeHtml(trSel("Rival aleatorio"))}</option>`
          : "";
        sel.innerHTML = randomOpt + optsHtml;
        if (prevVals[id] && (prevVals[id] === "__RANDOM__" || equipos.some((e) => e.nombre === prevVals[id]))) {
          sel.value = prevVals[id];
        } else if ((idx === 0 || idx === 3) && equipos.some((e) => e.nombre === "Mostar Velez")) {
          sel.value = "Mostar Velez";
        } else if ((idx === 1 || idx === 4) && equipos.some((e) => e.nombre === "World BC")) {
          sel.value = "World BC";
        } else if (equipos[idx]) {
          sel.value = equipos[idx].nombre;
        }
      });

      if (typeof window.BotonGame.UI.renderChampTeamsPicker === "function") {
        window.BotonGame.UI.renderChampTeamsPicker();
      }
    }
  }

  function syncExternalClubViews() {
    if (window.BotonGame && window.BotonGame.UI) {
      if (typeof window.BotonGame.UI.refreshClubViews === "function") {
        window.BotonGame.UI.refreshClubViews();
      } else {
        if (typeof window.BotonGame.UI.renderHomeHub === "function") window.BotonGame.UI.renderHomeHub();
        if (typeof window.BotonGame.UI.renderChampionshipHub === "function") window.BotonGame.UI.renderChampionshipHub();
      }
    }
  }

  // ==================== EDITOR DE CLUBES PROPIOS ====================
  const DEFAULT_ROSTER_TEMPLATE = [
    { num: "1", pos: "Arquero", name: "Arquero Titular" },
    { num: "2", pos: "Defensa", name: "Central Derecho" },
    { num: "3", pos: "Lateral", name: "Lateral Izquierdo" },
    { num: "4", pos: "Lateral", name: "Lateral Derecho" },
    { num: "5", pos: "Volante", name: "Volante Central" },
    { num: "6", pos: "Defensa", name: "Central Izquierdo" },
    { num: "7", pos: "Extremo", name: "Extremo Derecho" },
    { num: "8", pos: "Mediocampista", name: "Interior Derecho" },
    { num: "9", pos: "Delantero", name: "Centrodelantero" },
    { num: "10", pos: "Volante", name: "Enganche" },
    { num: "11", pos: "Extremo", name: "Extremo Izquierdo" },
    { num: "12", pos: "Arquero", name: "Arquero Suplente" },
    { num: "13", pos: "Defensa", name: "Defensor Suplente" },
    { num: "14", pos: "Lateral", name: "Lateral Suplente" },
    { num: "15", pos: "Volante", name: "Volante Suplente" },
    { num: "16", pos: "Mediocampista", name: "Medio Suplente" },
    { num: "17", pos: "Extremo", name: "Extremo Suplente" },
    { num: "18", pos: "Delantero", name: "Delantero Suplente" },
    { num: "19", pos: "Defensa", name: "Defensor Reserva" },
    { num: "20", pos: "Volante", name: "Volante Reserva" },
    { num: "21", pos: "Delantero", name: "Delantero Reserva" },
  ];

  function renderClubEditorEvoBar() {
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const bar = document.getElementById("clubEditorEvoBar");
    const metaEl = document.getElementById("clubHeroMeta");
    const ovrEl = document.getElementById("clubHeroOvrBox");
    const club = getActiveEditingClub();
    const rows = getWorkingRoster();
    const level = club ? Math.round(Number(club.nivel) || CUSTOM_CLUB_START_RATING) : CUSTOM_CLUB_START_RATING;
    const pe = club ? (Number(club.trainingPoints) || 0) : 0;
    const mp = club ? (Number(club.matchesPlayed) || 0) : 0;
    const wins = club ? (Number(club.wins) || 0) : 0;
    const tierCls = level >= 85 ? "is-gold" : level >= 74 ? "is-blue" : "";
    const splitForPot = resolveClubStartersSplit(club, rows);
    const stForPot = splitForPot.starterEntries.map((e) => e.player).filter(Boolean);
    const xiPot = stForPot.length
      ? Math.max(level, Math.round(stForPot.reduce((a, p) => a + computePlayerPotential(p), 0) / stForPot.length))
      : 91;

    if (metaEl) {
      metaEl.innerHTML = club
        ? `<span class="club-hpill is-level">${escapeHtml(tr("Nivel"))} ${level}</span>
           <span class="club-hpill is-pot">${escapeHtml(tr("Pot."))} ${xiPot}</span>
           <span class="club-hpill-stats">${mp} ${escapeHtml(tr("partidos"))} · ${wins} ${escapeHtml(tr("victorias"))}</span>`
        : `<span class="club-hpill is-level">${escapeHtml(tr("Nivel"))} ${CUSTOM_CLUB_START_RATING}</span>
           <span class="club-hpill is-pot">${escapeHtml(tr("Pot."))} ${xiPot}</span>
           <span class="club-hpill-stats">🌱 ${escapeHtml(tr("Nuevo club"))}</span>`;
    }
    if (ovrEl) {
      ovrEl.innerHTML = `
        ${club ? `<div class="club-hero-tp-box${pe >= 3 ? " is-hot" : ""}">
          <div class="club-hero-tp-num">🏋️ ${pe}</div>
          <div class="club-hero-tp-lbl">${escapeHtml(tr("PE disponibles"))}</div>
        </div>` : ""}
        <div class="club-hero-ovr-inner">
          <div class="club-hero-ovr-num ${tierCls}">${level}</div>
          <div class="club-hero-ovr-lbl">${renderStarsHtml(level)}</div>
        </div>`;
    }
    if (!bar) return;
    const pct = level >= xiPot ? 100 : Math.max(6, Math.min(100, Math.round(((level - 50) / Math.max(1, xiPot - 50)) * 100)));
    const tipTxt = !club
      ? tr("Guardá el club para empezar a ganar Puntos de Entrenamiento (PE) y evolucionarlo.")
      : (level >= xiPot ? `🏆 OVR ${level} (${tr("Potencial Máximo")})` : `OVR ${level} / ${tr("Pot.")} ${xiPot}`);
    bar.innerHTML = `<div class="club-hp-track is-slim" title="${escapeHtml(tipTxt)}"><div class="club-hp-fill" style="width:${pct}%;"></div></div>`;
    if (rows && rows.length && selectedPlayerIdx >= rows.length) selectedPlayerIdx = 0;
  }

  function renderPresetClubSelector() {
    const sel = document.getElementById("presetClubManageSelect");
    if (!sel) return;
    sel.classList.add("hidden");
  }

  function renderCustomClubList() {
    renderPresetClubSelector();
    const listEl = document.getElementById("customClubsList");
    if (!listEl) return;
    const activeTourneyTeam = getActiveTournamentUserTeam();
    if (activeTourneyTeam && !customClubs.some((c) => normKey(c.nombre) === normKey(activeTourneyTeam))) {
      ensurePresetClubOverride(activeTourneyTeam);
    }
    const presetItems = Object.keys(clubOverrides)
      .map((k) => ({ key: k, club: clubOverrides[k] }))
      .filter((x) => x.club && x.club.nombre && isPresetClubInActiveTournament(x.club.nombre));
    if (customClubs.length === 0 && presetItems.length === 0) {
      listEl.innerHTML = `<div class="text-muted" style="font-size:0.76rem;padding:0.25rem 0.4rem;">Creá un club nuevo para entrenarlo siempre, o iniciá un torneo con un club existente.</div>`;
      return;
    }
    const customHtml = customClubs
      .map((c, idx) => {
        const badge = c.escudo
          ? `<img src="${escapeHtml(c.escudo)}" style="width:20px;height:20px;object-fit:contain;border-radius:4px;">`
          : "🛡️";
        const isActive = !editingPresetKey && idx === editingCustomIdx;
        return `
          <div class="club-list-item${isActive ? " active" : ""}" onclick="StandaloneApp.selectCustomClub(${idx})">
            <span style="display:flex;align-items:center;gap:0.4rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
              ${badge} <span>${escapeHtml(c.nombre)}</span>
            </span>
            <span style="display:flex;align-items:center;gap:0.3rem;flex-shrink:0;">
              <span style="font-size:0.7rem;color:#fde68a;font-weight:800;">Nv.${c.nivel || CUSTOM_CLUB_START_RATING}</span>
            </span>
          </div>
        `;
      })
      .join("");
    const presetHtml = presetItems
      .map(({ key, club: c }) => {
        const badge = c.escudo
          ? `<img src="${escapeHtml(c.escudo)}" style="width:20px;height:20px;object-fit:contain;border-radius:4px;">`
          : "🏟️";
        const isActive = editingPresetKey === key;
        return `
          <div class="club-list-item is-preset${isActive ? " active" : ""}" onclick="StandaloneApp.selectPresetClub('${escapeHtml(c.nombre).replace(/'/g, "\\'")}')">
            <span style="display:flex;align-items:center;gap:0.4rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
              ${badge} <span>${escapeHtml(c.nombre)}</span>
            </span>
            <span style="display:flex;align-items:center;gap:0.3rem;flex-shrink:0;">
              <span style="font-size:0.7rem;color:#7dd3fc;font-weight:800;">Nv.${c.nivel || 74}</span>
            </span>
          </div>
        `;
      })
      .join("");
    listEl.innerHTML = customHtml + presetHtml;
  }

  function analyzePlayerUpgrades(p) {
    ensurePlayerPhysicalAttrs(p);
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    const posKey = attrMod && attrMod.normalizePos ? attrMod.normalizePos(p.posicion_actual) : "MC";
    const weights = (attrMod && attrMod.SKILL_WEIGHTS_BY_POS && (attrMod.SKILL_WEIGHTS_BY_POS[posKey] || attrMod.SKILL_WEIGHTS_BY_POS.MC)) || {};
    const curOvrRaw = attrMod && typeof attrMod.calculateOfficialPlayerValue === "function"
      ? attrMod.calculateOfficialPlayerValue(p, p.posicion_actual)
      : Number(p.puntaje) || CUSTOM_CLUB_START_RATING;
    const baseOvr = Number.isFinite(curOvrRaw) ? curOvrRaw : (Number(p.puntaje) || CUSTOM_CLUB_START_RATING);

    const items = [];
    const byKey = {};
    for (const d of PCF_ATTR_DEFS) {
      const weight = weights[d.key] || 0.25;
      const rawV = Number(p[d.key]);
      const cur = Number.isFinite(rawV) ? Math.max(1, Math.min(20, Math.round(rawV))) : 10;
      const canUpgrade = cur < 20;
      const nextVal = canUpgrade ? cur + 1 : 20;
      let ovrGain = 0;
      if (canUpgrade && attrMod && typeof attrMod.calculateOfficialPlayerValue === "function") {
        const probe = Object.assign({}, p, { [d.key]: nextVal });
        const nextOvr = attrMod.calculateOfficialPlayerValue(probe, p.posicion_actual);
        if (Number.isFinite(nextOvr)) ovrGain = Math.max(0, Math.round((nextOvr - baseOvr) * 10) / 10);
      }
      const priority = weight * (20 - cur);
      const info = {
        key: d.key,
        abbr: d.abbr,
        name: d.name,
        tip: d.tip,
        cur,
        ideal: 20,
        weight,
        priority,
        canUpgrade,
        nextVal,
        ovrGain,
        recommended: false,
        isTopRec: false,
      };
      items.push(info);
      byKey[d.key] = info;
    }

    const upgradeable = items.filter((it) => it.canUpgrade).sort((a, b) => b.priority - a.priority);
    if (upgradeable.length > 0) {
      upgradeable[0].recommended = true;
      upgradeable[0].isTopRec = true;
      if (upgradeable.length > 1 && upgradeable[1].priority >= upgradeable[0].priority * 0.82) {
        upgradeable[1].recommended = true;
      }
    }
    return { posKey, baseOvr, items, byKey, upgradeable };
  }

  function formatStatNum(v) {
    return String(Math.round(Number(v) || 0));
  }

  function lineClassForPos(pos) {
    const p = String(pos || "");
    if (isGkPos(p)) return "is-line-gk";
    if (/defens|central|lateral|dfc|lt/i.test(p)) return "is-line-def";
    if (/delanter|extremo|dl|ext/i.test(p)) return "is-line-fwd";
    return "is-line-mid";
  }

  function shortPlayerLabel(name, fallback) {
    const s = String(name || "").trim();
    if (!s) return fallback || "";
    const parts = s.split(/\s+/);
    const chosen = parts.length >= 2 && parts[0].length <= 10 ? parts[parts.length - 1] : parts[0];
    return chosen.length > 10 ? chosen.slice(0, 9) + "…" : chosen;
  }

  function resolveClubStartersSplit(club, rows) {
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    const clubName = club && club.nombre ? club.nombre : "";
    const saved = clubName && attrMod && typeof attrMod.loadDefaultLineup === "function"
      ? attrMod.loadDefaultLineup(clubName)
      : null;
    const formationName = (saved && saved.formation) || "4.3.3 Saque inicial";

    // Borrador nuevo aún sin guardar: mantener orden exacto de slots para swaps reales antes de guardar
    if (!club || !clubName) {
      const starterEntries = rows.slice(0, 11).map((r, i) => ({ player: r, origIdx: i, slotIdx: i }));
      const benchEntries = rows.slice(11, 18).map((r, i) => ({ player: r, origIdx: i + 11, slotIdx: -1 }));
      const reserveEntries = rows.slice(18).map((r, i) => ({ player: r, origIdx: i + 18, slotIdx: -1 }));
      return { starterEntries, benchEntries, reserveEntries, formationName };
    }

    // Única fuente de verdad: delegar directamente en BG.Attributes.buildMatchRoster
    // para garantizar exactamente los mismos 11 titulares, puestos, 7 suplentes y 3 no convocados
    // que se ven en el modal "11 Inicial" y en el partido.
    if (attrMod && typeof attrMod.buildMatchRoster === "function") {
      const roster = attrMod.buildMatchRoster(clubName, rows, null, [], formationName);
      const used = new Set();
      const mapEntry = (p, slotIdx) => {
        if (!p) return null;
        const pk = normKey(p.name || p.nombre_completo || "");
        const idx = rows.findIndex((r, i) => !used.has(i) && normKey(r.nombre_completo) === pk);
        if (idx >= 0) {
          used.add(idx);
          return { player: rows[idx], origIdx: idx, slotIdx };
        }
        return null;
      };
      const starterEntries = (roster.starters || [])
        .map((p, sIdx) => mapEntry(p, sIdx))
        .filter(Boolean);
      const benchEntries = (roster.bench || [])
        .map((p) => mapEntry(p, -1))
        .filter(Boolean);
      const reserveEntries = (roster.reserves || [])
        .map((p) => mapEntry(p, -1))
        .filter(Boolean);
      for (let i = 0; i < rows.length; i++) {
        if (!used.has(i)) reserveEntries.push({ player: rows[i], origIdx: i, slotIdx: -1 });
      }
      return {
        starterEntries,
        benchEntries,
        reserveEntries,
        formationName: roster.formationName || formationName,
      };
    }

    // Fallback mínimo si Attributes aún no cargó
    const starterEntries = rows.slice(0, 11).map((r, i) => ({ player: r, origIdx: i, slotIdx: i }));
    const benchEntries = rows.slice(11, 18).map((r, i) => ({ player: r, origIdx: i + 11, slotIdx: -1 }));
    const reserveEntries = rows.slice(18).map((r, i) => ({ player: r, origIdx: i + 18, slotIdx: -1 }));
    return { starterEntries, benchEntries, reserveEntries, formationName };
  }

  function renderStarsHtml(rating) {
    const val = Math.max(1, Math.min(5, 1 + ((Math.max(50, Math.min(STAR_SCALE_MAX, rating)) - 50) / (STAR_SCALE_MAX - 50)) * 4));
    const full = Math.round(val * 2) / 2;
    let out = "";
    for (let i = 1; i <= 5; i++) {
      if (full >= i) out += `<span class="pcf-star is-full">★</span>`;
      else if (full >= i - 0.5) out += `<span class="pcf-star is-half">★</span>`;
      else out += `<span class="pcf-star is-empty">☆</span>`;
    }
    return out;
  }

  function renderClubSummarySidebar(club, rows, split) {
    const side = document.getElementById("clubEditorSidePanel");
    if (!side) return;
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const useRows = Array.isArray(rows) ? rows : [];
    const activeSplit = split || resolveClubStartersSplit(club, useRows);
    const starters = activeSplit.starterEntries;
    const formName = activeSplit.formationName || "4.3.3 Saque inicial";
    const stPlayers = starters.map((e) => e.player).filter(Boolean);

    const avgOf = (arr, fallback) => {
      if (!arr.length) return fallback;
      const sum = arr.reduce((acc, p) => acc + Math.max(50, Math.min(PLAYER_OVR_MAX, Math.round(Number(p.puntaje) || CUSTOM_CLUB_START_RATING))), 0);
      return Math.round(sum / arr.length);
    };

    const teamAvg = avgOf(stPlayers.length ? stPlayers : useRows, CUSTOM_CLUB_START_RATING);
    const gkList = stPlayers.filter((p) => isGkPos(p.posicion_actual));
    const defList = stPlayers.filter((p) => lineClassForPos(p.posicion_actual) === "is-line-def");
    const midList = stPlayers.filter((p) => lineClassForPos(p.posicion_actual) === "is-line-mid");
    const fwdList = stPlayers.filter((p) => lineClassForPos(p.posicion_actual) === "is-line-fwd");

    const allDef = useRows.filter((p) => lineClassForPos(p.posicion_actual) === "is-line-def");
    const allMid = useRows.filter((p) => lineClassForPos(p.posicion_actual) === "is-line-mid");
    const allFwd = useRows.filter((p) => lineClassForPos(p.posicion_actual) === "is-line-fwd");
    const allGk = useRows.filter((p) => isGkPos(p.posicion_actual));

    const lines = [
      { key: "gk", label: "ARCO", icon: "🧤", val: avgOf(gkList.length ? gkList : allGk, teamAvg), cls: "is-gk" },
      { key: "def", label: "DEFENSA", icon: "🛡️", val: avgOf(defList.length ? defList : allDef, teamAvg), cls: "is-def" },
      { key: "mid", label: "MEDIO", icon: "⚙️", val: avgOf(midList.length ? midList : allMid, teamAvg), cls: "is-mid" },
      { key: "fwd", label: "ATAQUE", icon: "⚡", val: avgOf(fwdList.length ? fwdList : allFwd, teamAvg), cls: "is-fwd" },
    ];

    const crestSrc = pendingCrestDataUrl || (club && club.escudo) || "";
    const crestHtml = crestSrc
      ? `<img src="${escapeHtml(crestSrc)}" alt="" class="pcf-ovr-crest">`
      : `<div class="pcf-ovr-crest is-fallback">🛡️</div>`;

    const c1 = (pendingCrestConfig && pendingCrestConfig.c1) || (club && club.crestConfig && club.crestConfig.c1) || "#0284c7";
    const c2 = (pendingCrestConfig && pendingCrestConfig.c2) || (club && club.crestConfig && club.crestConfig.c2) || "#f8fafc";

    const linesHtml = lines.map((ln) => {
      const pct = Math.max(8, Math.min(100, Math.round(((ln.val - 45) / (PLAYER_OVR_MAX - 45)) * 100)));
      return `<div class="pcf-line-row ${ln.cls}">
        <span class="pcf-line-name">${ln.icon} ${escapeHtml(tr(ln.label))}</span>
        <div class="pcf-line-track"><i style="width:${pct}%;"></i></div>
        <strong class="pcf-line-val">${ln.val}</strong>
      </div>`;
    }).join("");

    // Usar exactamente las coordenadas reales de la formación guardada (100% consistente con el modal 11 Inicial)
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    const slotDescs = attrMod && typeof attrMod.getFormationSlotDescriptors === "function"
      ? attrMod.getFormationSlotDescriptors(formName)
      : [];
    const visPos = slotDescs.length >= 11
      ? slotDescs.slice(0, 11).map((d) => ({
          px: 4.5 + Math.max(0, Math.min(1, Number(d.fx) || (Number(d.px) || 0) / 100)) * 91,
          py: 3 + Math.max(0.02, Math.min(0.98, Number(d.fy) || (Number(d.py) || 50) / 100)) * 94,
        }))
      : [
          { px: 4.5, py: 50 }, { px: 7.0, py: 42 }, { px: 7.0, py: 58 }, { px: 10.5, py: 11 }, { px: 10.5, py: 89 },
          { px: 22, py: 28 }, { px: 23, py: 50 }, { px: 22, py: 72 }, { px: 46, py: 12 }, { px: 42, py: 50 }, { px: 46, py: 88 },
        ];

    const tokensHtml = starters.slice(0, 11).map((e, i) => {
      const sIdx = e.slotIdx >= 0 && e.slotIdx < 11 ? e.slotIdx : i;
      const vp = visPos[sIdx] || { px: 50, py: 50 };
      const p = e.player || {};
      const isGk = sIdx === 0 || isGkPos(p.posicion_actual);
      const num = escapeHtml(String(p.numero_actual || (i + 1)));
      const lbl = escapeHtml(shortPlayerLabel(p.nombre_completo, num));
      const bg = isGk ? "linear-gradient(135deg,#f59e0b,#eab308)" : c1;
      const border = isGk ? "#fef08a" : c2;
      return `<div class="pcf-pitch-token${isGk ? " is-gk" : ""}" style="left:${vp.px.toFixed(1)}%;top:${vp.py.toFixed(1)}%;">
        <span class="pcf-token-dot" style="background:${bg};border-color:${border};">${num}</span>
        <span class="pcf-token-name">${lbl}</span>
      </div>`;
    }).join("");

    side.innerHTML = `
      <div class="pcf-ovr-card">
        <div class="pcf-ovr-head">
          ${crestHtml}
          <div class="pcf-ovr-meta">
            <div class="pcf-ovr-label">${escapeHtml(tr("MEDIA DEL EQUIPO"))}</div>
            <div class="pcf-ovr-stars">${renderStarsHtml(teamAvg)}</div>
          </div>
          <div class="pcf-ovr-big">${teamAvg}</div>
        </div>
        <div class="pcf-line-bars">${linesHtml}</div>
      </div>

      <div class="pcf-pitch-card">
        <div class="pcf-pitch-card-head">
          <span>📋 ${escapeHtml(tr(formName))}</span>
          <button type="button" class="btn btn-outline btn-xs pcf-pitch-edit-btn" onclick="StandaloneApp.openClubLineup()">✏️ ${escapeHtml(tr("Editar"))}</button>
        </div>
        <div class="pcf-mini-pitch" role="button" tabindex="0" onclick="StandaloneApp.openClubLineup()" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();StandaloneApp.openClubLineup();}">
          <div class="pitch-field-border"></div>
          <div class="pitch-goal-cage is-left"></div>
          <div class="pitch-goal-cage is-right"></div>
          <div class="pcf-pitch-halfline"></div>
          <div class="pcf-pitch-circle"></div>
          <div class="pcf-pitch-box is-left"></div>
          <div class="pcf-pitch-box is-right"></div>
          ${tokensHtml}
        </div>
        <div class="pcf-pitch-hint">${escapeHtml(tr("Tocá la cancha para editar el 11 titular"))}</div>
      </div>
    `;
  }

  function setClubEditorTab(tab) {
    clubEditorTab = (tab === "tactics" || tab === "analysis") ? tab : "squad";
    ["squad", "tactics", "analysis"].forEach((t) => {
      const btn = document.getElementById(`clubTabBtn_${t}`);
      const pane = document.getElementById(`clubPane_${t}`);
      if (btn) btn.classList.toggle("is-active", t === clubEditorTab);
      if (pane) pane.classList.toggle("hidden", t !== clubEditorTab);
    });
    renderActiveClubEditorTab();
  }

  function setSquadSubTab(sub) {
    squadSubTab = ["starters", "bench", "reserves", "all"].includes(sub) ? sub : "starters";
    renderRosterRows(getWorkingRoster());
  }

  function setSquadPosFilter(pos) {
    squadPosFilter = ["ALL", "GK", "DEF", "MED", "FWD"].includes(pos) ? pos : "ALL";
    renderRosterRows(getWorkingRoster());
  }

  function setSquadSort(sortKey) {
    squadSortBy = sortKey || "pos";
    renderRosterRows(getWorkingRoster());
  }

  function selectRosterPlayer(playerIdx) {
    const rows = getWorkingRoster();
    if (playerIdx < 0 || playerIdx >= rows.length) return;
    selectedPlayerIdx = playerIdx;
    if (comparePlayerIdx === selectedPlayerIdx) comparePlayerIdx = -1;
    renderRosterRows(rows);
  }

  function setComparePlayer(idxVal) {
    const n = Number(idxVal);
    comparePlayerIdx = Number.isFinite(n) && n >= 0 && n !== selectedPlayerIdx ? n : -1;
    const club = getActiveEditingClub();
    const rows = getWorkingRoster();
    renderPlayerDetailPane(club, rows, resolveClubStartersSplit(club, rows));
  }

  function jumpToPlayerInSquad(playerIdx) {
    const rows = getWorkingRoster();
    if (playerIdx < 0 || playerIdx >= rows.length) return;
    selectedPlayerIdx = playerIdx;
    squadSubTab = "all";
    squadPosFilter = "ALL";
    setClubEditorTab("squad");
  }

  function onRosterFieldInput(playerIdx, field, val) {
    const rows = getWorkingRoster();
    const p = rows[playerIdx];
    if (!p) return;
    if (field === "num") {
      p.numero_actual = String(val || "").slice(0, 3);
    } else if (field === "name" && !isPlayerNameEffectivelyLocked(p)) {
      p.nombre_completo = String(val || "").slice(0, 30);
    }
  }

  function renderActiveClubEditorTab() {
    const rows = getWorkingRoster();
    const club = getActiveEditingClub();
    const split = resolveClubStartersSplit(club, rows);
    if (clubEditorTab === "tactics") {
      renderClubTacticsPane(club, rows, split);
    } else if (clubEditorTab === "analysis") {
      renderClubAnalysisPane(club, rows, split);
    } else {
      renderRosterRows(rows);
    }
  }

  function estimateFreeMatchUpgrades(p) {
    if (!p) return 0;
    let ups = 0;
    if (isGkPos(p.posicion_actual)) {
      let used = Math.max(0, (Number(p.careerCleanSheets) || 0) - (Number(p.csBank) || 0));
      let simR = 60;
      while (ups < 12) {
        const need = getCleanSheetsForAutoUpgrade(simR);
        if (used < need) break;
        used -= need;
        ups++;
        simR++;
      }
    } else {
      let used = Math.max(0, (Number(p.careerGoals) || 0) - (Number(p.goalsBank) || 0));
      let simR = 60;
      while (ups < 12) {
        const need = getGoalsForAutoUpgrade(simR);
        if (used < need) break;
        used -= need;
        ups++;
        simR++;
      }
    }
    return ups;
  }

  function computeOriginBaselineSkills(club, p, playerIdx) {
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    const clampToCur = (rawObj) => {
      const out = {};
      ["limado", "pulido", "velocidad", "dureza"].forEach((k) => {
        const curV = Math.max(1, Math.min(20, Math.round(Number(p[k]) || 1)));
        const baseV = Math.max(1, Math.min(20, Math.round(Number(rawObj && rawObj[k]) || curV)));
        out[k] = Math.min(curV, baseV);
      });
      return out;
    };

    if (club && club.isPresetOverride) {
      const clubKey = normKey(club.nombre);
      const origClub = baseClubs.find((c) => c && normKey(c.nombre) === clubKey);
      if (origClub && Array.isArray(origClub.jugadores)) {
        const pKey = normKey(p.nombre_completo);
        const pNum = String(p.numero_actual || "").trim();
        const origP = origClub.jugadores.find((op) => pKey && normKey(op && op.nombre_completo) === pKey)
          || origClub.jugadores.find((op) => pNum && String((op && op.numero_actual) || "").trim() === pNum)
          || origClub.jugadores[playerIdx];
        if (origP) {
          const origCopy = Object.assign({}, origP);
          ensurePlayerPhysicalAttrs(origCopy);
          return clampToCur(origCopy);
        }
      }
      return clampToCur(p);
    }

    const posKey = attrMod && attrMod.normalizePos ? attrMod.normalizePos(p.posicion_actual) : "MC";
    const initOvr = starterInitialRating(playerIdx, p.posicion_actual);
    const syn = (attrMod && typeof attrMod.synthesizeSkillsForRating === "function")
      ? attrMod.synthesizeSkillsForRating(initOvr, posKey, p.nombre_completo || p.numero_actual || posKey)
      : { limado: 6, pulido: 6, velocidad: 6, dureza: 6 };
    const probe = Object.assign({}, p, {
      limado: Math.round(syn.limado),
      pulido: Math.round(syn.pulido),
      velocidad: Math.round(syn.velocidad),
      dureza: Math.round(syn.dureza),
      puntaje: initOvr,
    });
    if (club && (Number(club.matchesPlayed) || 0) > 0) {
      const freeUps = estimateFreeMatchUpgrades(p);
      for (let i = 0; i < freeUps; i++) {
        upgradePlayerTowardOptimal(probe, 1);
      }
    }
    return clampToCur(probe);
  }

  function simulatePeCostBetweenSkills(p, fromSkills, toSkills) {
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    const keys = ["limado", "pulido", "velocidad", "dureza"];
    const probe = Object.assign({}, p);
    const rem = {};
    keys.forEach((k) => {
      const fv = Math.max(1, Math.min(20, Math.round(Number(fromSkills[k]) || 1)));
      const tv = Math.max(1, Math.min(20, Math.round(Number(toSkills[k]) || 1)));
      probe[k] = fv;
      rem[k] = Math.max(0, tv - fv);
    });
    const getOvr = () => {
      if (attrMod && typeof attrMod.calculateOfficialPlayerValue === "function") {
        const cv = attrMod.calculateOfficialPlayerValue(probe, p.posicion_actual);
        if (Number.isFinite(cv)) return Math.max(50, Math.min(PLAYER_OVR_MAX, Math.round(cv)));
      }
      return Math.max(50, Math.min(PLAYER_OVR_MAX, Math.round(Number(p.puntaje) || 60)));
    };
    let probeOvr = getOvr();
    let totalPe = 0;
    for (let iter = 0; iter < 80; iter++) {
      let bestK = null;
      let bestRem = 0;
      for (const k of keys) {
        if (rem[k] > bestRem) {
          bestRem = rem[k];
          bestK = k;
        }
      }
      if (!bestK) break;
      const stepCost = getTrainingCost(probeOvr);
      totalPe += (stepCost || 0);
      probe[bestK] = Math.min(20, probe[bestK] + 1);
      rem[bestK] -= 1;
      probeOvr = getOvr();
    }
    return Math.max(0, Math.round(totalPe));
  }

  function computePlayerRespecInfo(club, p, playerIdx) {
    if (!p) return { refundPe: 0, targetSkills: null, currentOvr: 60, targetOvr: 60 };
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    const currentOvr = Math.max(50, Math.min(PLAYER_OVR_MAX, Math.round(Number(p.puntaje) || 60)));
    const calcOvrFor = (sk) => {
      if (attrMod && typeof attrMod.calculateOfficialPlayerValue === "function") {
        const cv = attrMod.calculateOfficialPlayerValue(Object.assign({}, p, sk), p.posicion_actual);
        if (Number.isFinite(cv)) return Math.max(50, Math.min(PLAYER_OVR_MAX, Math.round(cv)));
      }
      return currentOvr;
    };
    const keys = ["limado", "pulido", "velocidad", "dureza"];

    if (p.legacySynced === true && p.baseSkills) {
      const targetSkills = {};
      let deltaSteps = 0;
      keys.forEach((k) => {
        const curV = Math.max(1, Math.min(20, Math.round(Number(p[k]) || 1)));
        const baseV = Math.max(1, Math.min(curV, Math.round(Number(p.baseSkills[k]) || curV)));
        targetSkills[k] = baseV;
        deltaSteps += Math.max(0, curV - baseV);
      });
      const refundPe = deltaSteps > 0 ? Math.max(0, Math.round(Number(p.spentPe) || 0)) : 0;
      return {
        refundPe,
        targetSkills: refundPe > 0 ? targetSkills : null,
        currentOvr,
        targetOvr: refundPe > 0 ? calcOvrFor(targetSkills) : currentOvr,
      };
    }

    const originSkills = computeOriginBaselineSkills(club, p, playerIdx);
    if (p.baseSkills) {
      keys.forEach((k) => {
        const curV = Math.max(1, Math.min(20, Math.round(Number(p[k]) || 1)));
        const savedBase = Math.max(1, Math.round(Number(p.baseSkills[k]) || originSkills[k]));
        originSkills[k] = Math.min(curV, Math.min(originSkills[k], savedBase));
      });
    }
    const deltaSteps = keys.reduce((acc, k) => acc + Math.max(0, Math.round(Number(p[k]) || 1) - originSkills[k]), 0);
    if (deltaSteps <= 0) {
      return { refundPe: 0, targetSkills: null, currentOvr, targetOvr: currentOvr };
    }
    const simPe = simulatePeCostBetweenSkills(p, originSkills, {
      limado: p.limado,
      pulido: p.pulido,
      velocidad: p.velocidad,
      dureza: p.dureza,
    });
    const refundPe = Math.max(Math.round(Number(p.spentPe) || 0), simPe);
    return {
      refundPe,
      targetSkills: originSkills,
      currentOvr,
      targetOvr: calcOvrFor(originSkills),
    };
  }

  async function respecCustomPlayer(playerIdx) {
    const club = getActiveEditingClub();
    if (!club) return;
    const ed = window.BotonGame && window.BotonGame.Edition;
    if (ed && typeof ed.canRespecPlayer === "function" && !ed.canRespecPlayer()) {
      ed.openDlcPrompt("Respec de entrenamiento (recuperá y reasigná PE)", "club_manager");
      return;
    }
    const p = club.jugadores && club.jugadores[playerIdx];
    if (!p) return;
    const info = computePlayerRespecInfo(club, p, playerIdx);
    if (info.refundPe <= 0 || !info.targetSkills) {
      window.showToast("Este jugador no tiene mejoras de PE para reorganizar.", "info");
      return;
    }
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const ok = await showAppConfirm({
      title: tr("↺ Reorganizar PE"),
      message: `${tr("¿Reiniciar todas las mejoras entrenadas de")} "${p.nombre_completo}" (OVR ${info.currentOvr} → ${info.targetOvr}) ${tr("y recuperar")} +${info.refundPe} PE?`,
      confirmText: `+${info.refundPe} PE`,
      cancelText: tr("Cancelar"),
    });
    if (!ok) return;
    ["limado", "pulido", "velocidad", "dureza"].forEach((k) => {
      if (Number.isFinite(Number(info.targetSkills[k]))) {
        p[k] = Math.max(1, Math.min(20, Math.round(Number(info.targetSkills[k]))));
      }
    });
    p.spentPe = 0;
    p.baseSkills = Object.assign({}, info.targetSkills);
    p.legacySynced = true;
    if (Array.isArray(p.evoLog)) p.evoLog = p.evoLog.filter((ev) => ev && ev.via !== "PE");
    club.trainingPoints = (Number(club.trainingPoints) || 0) + info.refundPe;
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    if (attrMod && typeof attrMod.calculateOfficialPlayerValue === "function") {
      const calcV = attrMod.calculateOfficialPlayerValue(p, p.posicion_actual);
      if (Number.isFinite(calcV)) {
        p.puntaje = Math.max(50, Math.min(PLAYER_OVR_MAX, Math.round(calcV)));
      }
    }
    recomputeClubRating(club);
    saveActiveClubStorage(club);
    rebuildClubIndex();
    refreshGameSelectors();
    syncExternalClubViews();
    renderClubEditorEvoBar();
    renderActiveClubEditorTab();
    renderCustomClubList();
    window.showToast(`↺ ${p.nombre_completo}: +${info.refundPe} PE ${tr("recuperados para reasignar.")}`, "success");
  }

  function renderPlayerDetailPane(club, rows, split) {
    const pane = document.getElementById("clubPlayerDetailPane");
    if (!pane) return;
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    if (!rows.length) { pane.innerHTML = ""; return; }
    if (selectedPlayerIdx < 0 || selectedPlayerIdx >= rows.length) selectedPlayerIdx = 0;
    const p = rows[selectedPlayerIdx];
    ensurePlayerPhysicalAttrs(p);
    const curPos = p.posicion_actual || "Volante";
    const natPos = p.posicion_natural || inferNaturalPosition(p) || curPos;
    p.posicion_natural = natPos;
    const isGk = isGkPos(natPos);
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    const slotDescs = (attrMod && typeof attrMod.getFormationSlotDescriptors === "function")
      ? attrMod.getFormationSlotDescriptors(split.formationName || "4.3.3 Saque inicial")
      : [];
    const starterEntry = split.starterEntries.find((e) => e.origIdx === selectedPlayerIdx) || null;
    const slotIdx = starterEntry ? starterEntry.slotIdx : -1;
    const slotDesc = (slotIdx >= 0 && slotDescs[slotIdx]) ? slotDescs[slotIdx] : null;
    const natCode = (attrMod && attrMod.normalizePos) ? attrMod.normalizePos(natPos) : natPos;
    const natShort = (attrMod && typeof attrMod.formatPosShort === "function") ? attrMod.formatPosShort(natCode) : natCode;
    const natName = (attrMod && typeof attrMod.formatPosName === "function") ? attrMod.formatPosName(natCode) : tr(natPos);
    const eff = (slotDesc && attrMod && typeof attrMod.computeSlotEffectiveOvr === "function")
      ? attrMod.computeSlotEffectiveOvr(p, slotDesc.role)
      : { natCode, slotCode: natCode, affinity: 100, natOvr: Math.max(50, Math.min(PLAYER_OVR_MAX, Math.round(Number(p.puntaje) || 60))), effOvr: Math.max(50, Math.min(PLAYER_OVR_MAX, Math.round(Number(p.puntaje) || 60))), delta: 0 };
    const slotLabel = slotDesc
      ? ((attrMod && typeof attrMod.formatSlotLabel === "function") ? attrMod.formatSlotLabel(slotDesc) : slotDesc.shortRole)
      : "";
    const rat = eff.natOvr;
    const displayOvr = slotDesc ? eff.effOvr : eff.natOvr;
    const pot = computePlayerPotential(p);
    const potTier = getPotentialTierInfo(pot);
    const reachedPot = rat >= pot;
    const tierCls = displayOvr >= 85 ? "is-gold" : displayOvr >= 74 ? "is-blue" : "";
    const cost = getTrainingCost(rat, pot);
    const pe = club ? (Number(club.trainingPoints) || 0) : 0;
    const analysis = analyzePlayerUpgrades(p);
    const bestSkillVal = Math.max(...PCF_ATTR_DEFS.map((d) => Math.round(Number(p[d.key]) || 0)));

    const isBenchRole = !starterEntry && split.benchEntries.some((e) => e.origIdx === selectedPlayerIdx);
    const pitchStatusCls = slotDesc
      ? (eff.affinity >= 100 ? "is-match" : eff.affinity >= 68 ? "is-compat" : "is-oop")
      : "is-bench";
    const pitchStatusTxt = slotDesc
      ? `📍 ${tr("En cancha")}: ${slotLabel}`
      : (isBenchRole ? `🪑 ${tr("Suplente")}` : `📋 ${tr("No Convocado")}`);

    const fitInfo = (attrMod && typeof attrMod.getPhysicalFitDelta === "function")
      ? attrMod.getPhysicalFitDelta(p, slotDesc ? slotDesc.role : curPos)
      : { totalDelta: 0 };

    const xpBank = isGk ? (Number(p.csBank) || 0) : (Number(p.goalsBank) || 0);
    const xpNeed = isGk ? getCleanSheetsForAutoUpgrade(rat) : getGoalsForAutoUpgrade(rat);
    const xpPct = Math.max(4, Math.min(100, Math.round((xpBank / Math.max(1, xpNeed)) * 100)));
    const xpLbl = isGk ? `🧤 ${p.careerCleanSheets || 0} • ${xpBank}/${xpNeed}` : `⚽ ${p.careerGoals || 0} • ${xpBank}/${xpNeed}`;

    const cmp = (comparePlayerIdx >= 0 && comparePlayerIdx < rows.length && comparePlayerIdx !== selectedPlayerIdx)
      ? rows[comparePlayerIdx]
      : null;
    const deltaHtml = (a, b) => {
      if (!cmp) return "";
      const diff = Math.round(Number(a) || 0) - Math.round(Number(b) || 0);
      if (diff === 0) return "";
      return `<span class="cd-delta ${diff > 0 ? "is-pos" : "is-neg"}">${diff > 0 ? "+" : ""}${diff}</span>`;
    };

    const techRowsHtml = analysis.items.map((info) => {
      const val = Math.round(info.cur);
      const pct = Math.max(5, Math.min(100, Math.round((val / 20) * 100)));
      const isBest = val === bestSkillVal;
      const canTrainThis = !!(club && !reachedPot && cost !== null && pe >= cost && info.canUpgrade);
      let btnHtml = "";
      if (!info.canUpgrade) {
        btnHtml = `<button type="button" class="cd-train-btn" disabled>20✓</button>`;
      } else if (reachedPot) {
        btnHtml = `<button type="button" class="cd-train-btn" disabled title="${escapeHtml(tr("Potencial máximo"))}: ${pot}">POT ✓</button>`;
      } else if (!club) {
        btnHtml = `<button type="button" class="cd-train-btn" disabled>${tr("Guardar")}</button>`;
      } else {
        btnHtml = `<button type="button" class="cd-train-btn${info.isTopRec ? " is-rec" : ""}" ${canTrainThis ? "" : "disabled"} onclick="StandaloneApp.trainCustomPlayerAttr(${selectedPlayerIdx}, '${info.key}')" title="${escapeHtml(tr(info.tip || info.name))}">+1 (${cost} PE)</button>`;
      }
      return `<div class="cd-tech-row">
        <span class="cd-tech-name" title="${escapeHtml(tr(info.tip || info.name))}">${isBest ? "🏆 " : (info.isTopRec ? "★ " : "")}${escapeHtml(tr(info.name))}</span>
        <div class="cd-tech-bar${isBest ? " is-best" : ""}"><i style="width:${pct}%;"></i></div>
        <span class="cd-tech-val">${val}${cmp ? deltaHtml(val, cmp[info.key]) : ""}</span>
        ${btnHtml}
      </div>`;
    }).join("");

    const physItemsHtml = PCF_PHYS_DEFS.map((d) => {
      const val = Math.max(1, Math.min(20, Math.round(Number(p[d.key]) || 10)));
      const pct = Math.max(5, Math.min(100, Math.round((val / 20) * 100)));
      const subTxt = d.key === "diametro"
        ? `${(3.4 + ((val - 1) / 19) * 2.2).toFixed(1)} cm`
        : d.key === "altura"
          ? `${(0.55 + ((val - 1) / 19) * 0.95).toFixed(2)} cm`
          : d.key === "angulo_borde"
            ? (val <= 1 ? tr("Pared 0°") : `~${Math.round(((val - 1) / 19) * 85)}% ${tr("elev.")}`)
            : tr("Inercia");
      return `<div class="cd-phys-item" title="${escapeHtml(tr(d.tip))}">
        <div class="cd-phys-head"><span>${escapeHtml(tr(d.name))}</span><strong>${val}/20${cmp ? deltaHtml(val, cmp[d.key]) : ""}</strong></div>
        <div class="pcf-mini-bar" style="margin-top:3px;"><i style="width:${pct}%;background:linear-gradient(90deg,#64748b,#94a3b8);"></i></div>
        <div class="cd-phys-sub">${escapeHtml(subTxt)}</div>
      </div>`;
    }).join("");

    const cmpOpts = [`<option value="-1">${escapeHtml(tr("Sin comparación"))}</option>`]
      .concat(rows.map((rp, idx) => idx === selectedPlayerIdx ? "" : `<option value="${idx}"${idx === comparePlayerIdx ? " selected" : ""}>#${escapeHtml(rp.numero_actual || idx + 1)} ${escapeHtml(rp.nombre_completo)} (${Math.round(Number(rp.puntaje) || 60)})</option>`))
      .join("");

    const evoArr = Array.isArray(p.evoLog) ? p.evoLog : [];
    const evoHtml = evoArr.length
      ? `<div class="cd-evo-list">${evoArr.slice(0, 5).map((ev) => `<div class="cd-evo-item"><span><strong>${escapeHtml(tr(ev.attrAbbr || ev.attrKey))}</strong> ${ev.from}→${ev.to} (${ev.via})</span><span style="color:#4ade80;font-weight:800;">OVR ${ev.ovr}</span></div>`).join("")}</div>`
      : `<div style="font-size:0.68rem;color:#64748b;">${escapeHtml(tr("Sin mejoras registradas aún."))}</div>`;

    const nameLockControl = (club && isPlayerNameEffectivelyLocked(p))
      ? `<button type="button" class="pcf-name-lock-btn" onclick="StandaloneApp.requestPlayerRename(${selectedPlayerIdx})" title="${escapeHtml(tr("Nombre fijado • Usá un Pase de Cambio de Nombre en la Tienda para volver a editarlo"))}">🔒</button>`
      : "";
    const respecInfo = club ? computePlayerRespecInfo(club, p, selectedPlayerIdx) : { refundPe: 0 };
    const canRespecDlc = !!(window.BotonGame && window.BotonGame.Edition && window.BotonGame.Edition.canRespecPlayer && window.BotonGame.Edition.canRespecPlayer());
    const respecBtnHtml = (club && respecInfo.refundPe > 0)
      ? `<button type="button" class="btn btn-outline btn-xs cd-respec-btn" onclick="StandaloneApp.respecCustomPlayer(${selectedPlayerIdx})">${canRespecDlc ? `↺ ${escapeHtml(tr("Reorganizar PE"))} (+${respecInfo.refundPe} PE)` : `🔒 ↺ ${escapeHtml(tr("Reorganizar PE"))} (Club Manager)`}</button>`
      : "";

    pane.innerHTML = `
      <div class="cd-head">
        <div style="min-width:0;">
          <div style="display:flex;align-items:center;gap:0.35rem;">
            <span class="sq-num-pill" style="display:inline-flex;align-items:center;justify-content:center;">${escapeHtml(p.numero_actual || selectedPlayerIdx + 1)}</span>
            <span class="cd-name" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(p.nombre_completo)}</span>
            ${nameLockControl}
          </div>
          <div class="cd-pos-strip">
            <span class="cd-pos-pill ${pitchStatusCls}" data-no-i18n="1">${escapeHtml(pitchStatusTxt)}</span>
            <span class="cd-pos-pill is-nat" data-no-i18n="1">⭐ ${escapeHtml(tr("Natural"))}: ${escapeHtml(natName)} (${escapeHtml(natShort)})</span>
          </div>
        </div>
        <div class="cd-ovr-box">
          <div class="cd-ovr-val ${slotDesc && eff.delta < 0 ? "is-oop" : tierCls}">${displayOvr}${cmp ? deltaHtml(displayOvr, cmp.puntaje) : ""}</div>
          ${slotDesc && eff.delta < 0 ? `<div class="cd-pot-lbl" style="color:#fcd34d;" data-no-i18n="1">${escapeHtml(tr("Nat."))}: ${eff.natOvr} (${eff.delta})</div>` : `<div class="cd-pot-lbl">${escapeHtml(tr("Pot."))} ${pot}</div>`}
          <span class="cd-pot-tier ${potTier.cls}">${potTier.icon} ${escapeHtml(tr(potTier.label))}</span>
        </div>
      </div>

      ${slotDesc && eff.delta < 0 ? `<div class="cd-fit-pill is-warn" style="margin-top:0;" data-no-i18n="1">⚠ ${escapeHtml(tr("Jugando fuera de su puesto natural"))}: ${eff.delta} OVR (${escapeHtml(natShort)} → ${escapeHtml(slotLabel)})</div>` : (slotDesc ? `<div class="cd-fit-pill is-ok" style="margin-top:0;" data-no-i18n="1">✓ ${escapeHtml(tr("Rinde al 100% en su posición natural"))}</div>` : "")}

      <div class="cd-xp-row">
        <div class="cd-xp-head"><span>${escapeHtml(tr("Progreso por partidos"))}</span><strong>${xpLbl}</strong></div>
        <div class="club-hp-track" style="height:5px;"><div class="club-hp-fill" style="width:${xpPct}%;"></div></div>
      </div>

      <div class="cd-section">
        <div class="cd-sec-title"><span>⚡ ${escapeHtml(tr("Habilidades Técnicas (Entrenables • 1–20)"))}</span><span>${reachedPot ? `POT MAX (${pot})` : (cost !== null ? `${cost} PE` : "MAX")}</span></div>
        ${techRowsHtml}
        ${respecBtnHtml}
      </div>

      <div class="cd-section">
        <div class="cd-sec-title is-phys"><span>📏 ${escapeHtml(tr("Atributos Físicos Innatos (Fijos • 1–20)"))}</span></div>
        <div class="cd-phys-grid">${physItemsHtml}</div>
      </div>

      <div class="cd-section">
        <div class="cd-sec-title"><span>${escapeHtml(tr("⚖️ Comparar jugador"))}</span></div>
        <select class="club-sq-sort" style="width:100%;height:28px;" onchange="StandaloneApp.setComparePlayer(this.value)">${cmpOpts}</select>
      </div>

      <div class="cd-section">
        <div class="cd-sec-title"><span>${escapeHtml(tr("📈 Historial de evolución"))}</span></div>
        ${evoHtml}
      </div>`;
  }

  function renderRosterRows(roster) {
    const box = document.getElementById("clubEditorRosterRows");
    const toolbar = document.getElementById("clubSquadToolbar");
    if (!box) return;
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    const fmtPosShort = (pCode) => (attrMod && typeof attrMod.formatPosShort === "function") ? attrMod.formatPosShort(pCode) : String(pCode || "");
    const fmtPosName = (pCode) => (attrMod && typeof attrMod.formatPosName === "function") ? attrMod.formatPosName(pCode) : tr(String(pCode || ""));
    const fmtGroup = (g) => (attrMod && typeof attrMod.formatPosGroupShort === "function") ? attrMod.formatPosGroupShort(g) : g;
    const fmtSlot = (desc) => (attrMod && typeof attrMod.formatSlotLabel === "function") ? attrMod.formatSlotLabel(desc) : (desc ? desc.shortRole : "");
    const normCode = (pCode) => (attrMod && typeof attrMod.normalizePos === "function") ? attrMod.normalizePos(pCode) : String(pCode || "MC");

    const club = getActiveEditingClub();
    const rows = Array.isArray(roster) && roster.length ? roster : getWorkingRoster();
    rows.forEach((p) => {
      ensurePlayerPhysicalAttrs(p);
      if (!p.posicion_natural) p.posicion_natural = inferNaturalPosition(p) || p.posicion_actual || "Volante";
    });

    const split = resolveClubStartersSplit(club, rows);
    const slotDescs = (attrMod && typeof attrMod.getFormationSlotDescriptors === "function")
      ? attrMod.getFormationSlotDescriptors(split.formationName || "4.3.3 Saque inicial")
      : [];
    const slotByOrigIdx = new Map();
    const starterBySlot = new Array(11).fill(null);
    split.starterEntries.forEach((e, idx) => {
      const sIdx = Number.isFinite(e.slotIdx) && e.slotIdx >= 0 ? e.slotIdx : idx;
      if (sIdx >= 0 && sIdx < 11) {
        slotByOrigIdx.set(e.origIdx, sIdx);
        starterBySlot[sIdx] = e;
      }
    });
    const benchSet = new Set(split.benchEntries.map((e) => e.origIdx));
    const benchAndRes = split.benchEntries.concat(split.reserveEntries || []);

    // Top 3 jugadores destacados por valoración para mostrar ⭐
    const topIds = new Set(
      rows.map((p, idx) => ({ idx, r: Number(p.puntaje) || 0 }))
        .sort((a, b) => b.r - a.r)
        .slice(0, 3)
        .map((x) => x.idx)
    );

    if (toolbar) {
      const subTabs = [
        { id: "starters", lbl: `${tr("Titulares")} (${split.starterEntries.length})` },
        { id: "bench", lbl: `${tr("Suplentes")} (${split.benchEntries.length})` },
        { id: "reserves", lbl: `${tr("No Convocados")} (${split.reserveEntries ? split.reserveEntries.length : 0})` },
        { id: "all", lbl: `${tr("Todos")} (${rows.length})` },
      ];
      const posChips = ["ALL", "GK", "DEF", "MED", "FWD"];
      toolbar.innerHTML = `
        <div class="club-sq-subtabs">
          ${subTabs.map((t) => `<button type="button" class="club-sq-subtab${squadSubTab === t.id ? " is-active" : ""}" onclick="StandaloneApp.setSquadSubTab('${t.id}')">${escapeHtml(t.lbl)}</button>`).join("")}
        </div>
        <div class="club-sq-poschips">
          ${posChips.map((id) => `<button type="button" class="club-pos-chip${squadPosFilter === id ? " is-active" : ""}" data-no-i18n="1" onclick="StandaloneApp.setSquadPosFilter('${id}')">${escapeHtml(fmtGroup(id))}</button>`).join("")}
        </div>
        <div class="club-sq-right-tools">
          ${!club ? `<button type="button" class="btn btn-outline btn-xs sq-bestxi-btn" onclick="StandaloneApp.rerollDraftRoster()" title="${escapeHtml(tr("Generar otro plantel variado"))}">🎲 ${escapeHtml(tr("Nuevo plantel"))}</button>` : ""}
          <button type="button" class="btn btn-primary btn-xs sq-bestxi-btn" onclick="StandaloneApp.clubTacticsAutoBestXI()" title="${escapeHtml(tr("Mejor 11 (OVR actual)"))}">⚡ ${escapeHtml(tr("Mejor 11"))}</button>
          <select class="club-sq-sort" data-no-i18n="1" aria-label="${escapeHtml(tr("Ordenar:"))}" onchange="StandaloneApp.setSquadSort(this.value)">
            <option value="pos"${squadSortBy === "pos" ? " selected" : ""}>${escapeHtml(tr("En cancha"))}</option>
            <option value="nat"${squadSortBy === "nat" ? " selected" : ""}>${escapeHtml(tr("Pos. natural"))}</option>
            <option value="ovr"${squadSortBy === "ovr" ? " selected" : ""}>OVR ↓</option>
            <option value="pot"${squadSortBy === "pot" ? " selected" : ""}>${escapeHtml(tr("Potencial ↓"))}</option>
            <option value="limado"${squadSortBy === "limado" ? " selected" : ""}>${escapeHtml(tr("PRE"))} ↓</option>
            <option value="pulido"${squadSortBy === "pulido" ? " selected" : ""}>${escapeHtml(tr("DES"))} ↓</option>
            <option value="velocidad"${squadSortBy === "velocidad" ? " selected" : ""}>${escapeHtml(tr("POT"))} ↓</option>
            <option value="dureza"${squadSortBy === "dureza" ? " selected" : ""}>${escapeHtml(tr("IMP"))} ↓</option>
          </select>
        </div>`;
    }

    const POS_SORT_RANK = { GK: 0, DFC: 1, LT: 2, MC: 3, ARM: 4, EXT: 5, DL: 6 };
    const getEntryEffOvr = (e) => {
      const p = e.player;
      const sIdx = slotByOrigIdx.has(e.origIdx) ? slotByOrigIdx.get(e.origIdx) : -1;
      const sd = (sIdx >= 0 && slotDescs[sIdx]) ? slotDescs[sIdx] : null;
      if (sd && attrMod && typeof attrMod.computeSlotEffectiveOvr === "function") {
        return attrMod.computeSlotEffectiveOvr(p, sd.role).effOvr;
      }
      return Math.round(Number(p.puntaje) || 60);
    };
    const getEntryNatRank = (e) => {
      const code = normCode(e.player.posicion_natural || e.player.posicion_actual);
      return POS_SORT_RANK[code] !== undefined ? POS_SORT_RANK[code] : 9;
    };

    let entries = [];
    if (squadSubTab === "starters") entries = split.starterEntries.slice();
    else if (squadSubTab === "bench") entries = split.benchEntries.slice();
    else if (squadSubTab === "reserves") entries = (split.reserveEntries || []).slice();
    else entries = rows.map((player, origIdx) => ({ player, origIdx, slotIdx: slotByOrigIdx.has(origIdx) ? slotByOrigIdx.get(origIdx) : -1 }));

    if (squadPosFilter !== "ALL") {
      entries = entries.filter((e) => posGroupFor(e.player.posicion_natural || e.player.posicion_actual) === squadPosFilter);
    }
    if (squadSortBy === "pos") {
      entries.sort((a, b) => {
        const sA = slotByOrigIdx.has(a.origIdx) ? slotByOrigIdx.get(a.origIdx) : -1;
        const sB = slotByOrigIdx.has(b.origIdx) ? slotByOrigIdx.get(b.origIdx) : -1;
        const tierA = sA >= 0 ? 0 : (benchSet.has(a.origIdx) ? 1 : 2);
        const tierB = sB >= 0 ? 0 : (benchSet.has(b.origIdx) ? 1 : 2);
        if (tierA !== tierB) return tierA - tierB;
        if (tierA === 0) {
          const dA = slotDescs[sA] || {};
          const dB = slotDescs[sB] || {};
          const rA = POS_SORT_RANK[normCode(dA.role || dA.shortRole)] ?? 9;
          const rB = POS_SORT_RANK[normCode(dB.role || dB.shortRole)] ?? 9;
          if (rA !== rB) return rA - rB;
          const fxDiff = (Number(dA.fx) || 0) - (Number(dB.fx) || 0);
          if (Math.abs(fxDiff) > 0.02) return fxDiff;
          const fyDiff = (Number(dA.fy) || 0.5) - (Number(dB.fy) || 0.5);
          if (Math.abs(fyDiff) > 0.01) return fyDiff;
          return getEntryEffOvr(b) - getEntryEffOvr(a);
        }
        const nrDiff = getEntryNatRank(a) - getEntryNatRank(b);
        if (nrDiff !== 0) return nrDiff;
        return (Number(b.player.puntaje) || 0) - (Number(a.player.puntaje) || 0);
      });
    } else if (squadSortBy === "nat") {
      entries.sort((a, b) => {
        const nrDiff = getEntryNatRank(a) - getEntryNatRank(b);
        if (nrDiff !== 0) return nrDiff;
        return (Number(b.player.puntaje) || 0) - (Number(a.player.puntaje) || 0);
      });
    } else if (squadSortBy === "ovr") {
      entries.sort((a, b) => {
        const diff = getEntryEffOvr(b) - getEntryEffOvr(a);
        if (diff !== 0) return diff;
        return getEntryNatRank(a) - getEntryNatRank(b);
      });
    } else if (squadSortBy === "pot") {
      entries.sort((a, b) => computePlayerPotential(b.player) - computePlayerPotential(a.player));
    } else if (["limado", "pulido", "velocidad", "dureza"].includes(squadSortBy)) {
      entries.sort((a, b) => (Number(b.player[squadSortBy]) || 0) - (Number(a.player[squadSortBy]) || 0));
    }

    const thCls = (k) => `sq-sort-th${squadSortBy === k ? " is-sort-active" : ""}`;
    const thArr = (k) => (squadSortBy === k ? " ▾" : "");
    const headHtml = `<div class="club-sq-head">
      <span>#</span>
      <span class="sq-left">${escapeHtml(tr("Jugador"))}</span>
      <span class="${thCls("pos")}" onclick="StandaloneApp.setSquadSort('pos')" title="${escapeHtml(tr("En cancha"))}">${escapeHtml(tr("En cancha"))}${thArr("pos")}</span>
      <span class="${thCls("nat")}" data-no-i18n="1" onclick="StandaloneApp.setSquadSort('nat')" title="${escapeHtml(tr("Pos. natural"))}">NAT${thArr("nat")}</span>
      ${PCF_ATTR_DEFS.map((d) => `<span class="${thCls(d.key)}" onclick="StandaloneApp.setSquadSort('${d.key}')" title="${escapeHtml(tr(d.tip || d.name))}">${escapeHtml(tr(d.abbr))}${thArr(d.key)}</span>`).join("")}
      <span class="${thCls("ovr")}" onclick="StandaloneApp.setSquadSort('ovr')">OVR${thArr("ovr")}</span>
      <span class="${thCls("pot")}" data-no-i18n="1" onclick="StandaloneApp.setSquadSort('pot')" title="${escapeHtml(tr("Potencial máximo"))}">POT${thArr("pot")}</span>
    </div>`;

    const rowsHtml = entries.map((entry) => {
      const p = entry.player;
      const i = entry.origIdx;
      const natPos = p.posicion_natural || p.posicion_actual || "Volante";
      const natCode = normCode(natPos);
      const natShort = fmtPosShort(natCode);
      const natFullName = fmtPosName(natCode);
      const natLineCls = lineClassForPos(natPos);
      const mySlotIdx = slotByOrigIdx.has(i) ? slotByOrigIdx.get(i) : -1;
      const isStarter = mySlotIdx >= 0;
      const mySlotDesc = (isStarter && slotDescs[mySlotIdx]) ? slotDescs[mySlotIdx] : null;
      const eff = (mySlotDesc && attrMod && typeof attrMod.computeSlotEffectiveOvr === "function")
        ? attrMod.computeSlotEffectiveOvr(p, mySlotDesc.role)
        : { natCode, slotCode: natCode, affinity: 100, natOvr: Math.max(50, Math.min(PLAYER_OVR_MAX, Math.round(Number(p.puntaje) || 60))), effOvr: Math.max(50, Math.min(PLAYER_OVR_MAX, Math.round(Number(p.puntaje) || 60))), delta: 0 };
      const lineCls = mySlotDesc ? lineClassForPos(mySlotDesc.role) : natLineCls;
      const displayOvr = isStarter ? eff.effOvr : eff.natOvr;
      const pot = computePlayerPotential(p);
      const tierCls = displayOvr >= 85 ? "is-gold" : displayOvr >= 74 ? "is-blue" : "";
      const isSel = i === selectedPlayerIdx;
      const bestVal = Math.max(...PCF_ATTR_DEFS.map((d) => Math.round(Number(p[d.key]) || 0)));

      let slotSelectHtml = "";
      if (isStarter) {
        const cls = eff.affinity >= 100 ? "is-match" : eff.affinity >= 68 ? "is-compat" : "is-oop";
        const slotOpts = slotDescs.map((sd, sIdx) => {
          const sLbl = fmtSlot(sd);
          const sAff = attrMod && typeof attrMod.posAffinityScore === "function" ? attrMod.posAffinityScore(natCode, sd.role) : 100;
          if (sIdx === mySlotIdx) {
            const sym = eff.affinity >= 100 ? "✓" : eff.affinity >= 68 ? "~" : "⚠";
            return `<option value="slot:${sIdx}" selected>${sym} ${escapeHtml(sLbl)}</option>`;
          }
          const holder = starterBySlot[sIdx] ? starterBySlot[sIdx].player : null;
          const hLbl = holder ? ` — ${shortPlayerLabel(holder.nombre_completo)}` : "";
          return `<option value="slot:${sIdx}">${sAff >= 100 ? "★ " : ""}${escapeHtml(sLbl)}${escapeHtml(hLbl)}</option>`;
        }).join("");
        const benchOpts = benchAndRes.map((b) => {
          const bNat = normCode(b.player.posicion_natural || b.player.posicion_actual);
          return `<option value="bench:${b.origIdx}">⇄ ${escapeHtml(fmtPosShort(bNat))} #${escapeHtml(b.player.numero_actual || "")} ${escapeHtml(shortPlayerLabel(b.player.nombre_completo))} (${Math.round(Number(b.player.puntaje) || 60)})</option>`;
        }).join("");
        slotSelectHtml = `<select class="sq-slot-select ${cls}" data-no-i18n="1" onclick="event.stopPropagation()" onchange="StandaloneApp.onSquadSlotChange(${i}, this.value)" title="${escapeHtml(tr("Puestos del 11 titular"))} (${escapeHtml(tr(split.formationName))})">
          <optgroup label="${escapeHtml(tr("Puestos del 11 titular"))} (${escapeHtml(tr(split.formationName))})">${slotOpts}</optgroup>
          ${benchOpts ? `<optgroup label="${escapeHtml(tr("Intercambiar con suplente"))}">${benchOpts}</optgroup>` : ""}
        </select>`;
      } else {
        const isBench = benchSet.has(i);
        const curLbl = isBench ? `🪑 ${tr("SUB")}` : `📋 ${tr("RES")}`;
        const slotOpts = slotDescs.map((sd, sIdx) => {
          const sLbl = fmtSlot(sd);
          const sAff = attrMod && typeof attrMod.posAffinityScore === "function" ? attrMod.posAffinityScore(natCode, sd.role) : 100;
          const holder = starterBySlot[sIdx] ? starterBySlot[sIdx].player : null;
          const hLbl = holder ? ` — ${shortPlayerLabel(holder.nombre_completo)}` : "";
          return `<option value="slot:${sIdx}">${sAff >= 100 ? "★ " : ""}${escapeHtml(sLbl)}${escapeHtml(hLbl)}</option>`;
        }).join("");
        slotSelectHtml = `<select class="sq-slot-select is-bench-sel" data-no-i18n="1" onclick="event.stopPropagation()" onchange="StandaloneApp.onSquadSlotChange(${i}, this.value)" title="${escapeHtml(tr("Ingresar al 11 titular"))}">
          <option value="" selected>${escapeHtml(curLbl)}</option>
          <optgroup label="${escapeHtml(tr("Ingresar al 11 titular"))}">${slotOpts}</optgroup>
        </select>`;
      }

      const isNameLocked = !!(club && isPlayerNameEffectivelyLocked(p));
      const nameHtml = isNameLocked
        ? `<div class="pcf-name-locked-wrap" onclick="event.stopPropagation()">
             <input type="text" class="pcf-in-name is-locked" value="${escapeHtml(p.nombre_completo || "")}" maxlength="30" readonly tabindex="-1">
             <button type="button" class="pcf-name-lock-btn" onclick="StandaloneApp.requestPlayerRename(${i})" title="${escapeHtml(tr("Nombre fijado • Usá un Pase de Cambio de Nombre en la Tienda para volver a editarlo"))}">🔒</button>
           </div>`
        : `<input type="text" class="pcf-in-name" value="${escapeHtml(p.nombre_completo || "")}" maxlength="30" placeholder="${escapeHtml(tr("Nombre del jugador"))}" title="${escapeHtml(tr(club && window.BotonGame && window.BotonGame.Edition && window.BotonGame.Edition.hasUnlimitedRename && window.BotonGame.Edition.hasUnlimitedRename() ? "Editable en modo Club Manager (renombre ilimitado)" : "Editable gratis 1 vez (al guardar queda fijado)"))}" onclick="event.stopPropagation()" oninput="StandaloneApp.onRosterFieldInput(${i}, 'name', this.value)">`;

      const skillChips = PCF_ATTR_DEFS.map((d) => {
        const val = Math.max(1, Math.min(20, Math.round(Number(p[d.key]) || 10)));
        const pct = Math.max(6, Math.min(100, Math.round((val / 20) * 100)));
        const isBest = val === bestVal;
        return `<div class="sq-skill-chip${isBest ? " is-best" : (val < 9 ? " is-low" : "")}" title="${escapeHtml(tr(d.tip || d.name))} • ${val}/20">
          <strong>${val}</strong>
          <span class="sq-skill-bar"><i style="width:${pct}%;"></i></span>
        </div>`;
      }).join("");

      const ovrTip = isStarter && eff.delta < 0
        ? `${tr("OVR en cancha")}: ${eff.effOvr} (${tr("Pos. natural")} ${natShort}: ${eff.natOvr}, ${eff.delta})`
        : `${tr("Pos. natural")} ${natShort}: ${eff.natOvr}`;

      return `<div class="club-sq-row ${lineCls}${isSel ? " is-selected" : ""}" data-pcard-idx="${i}" onclick="StandaloneApp.selectRosterPlayer(${i})">
        <input type="text" class="sq-num-pill" value="${escapeHtml(p.numero_actual || String(i + 1))}" maxlength="3" onclick="event.stopPropagation()" oninput="StandaloneApp.onRosterFieldInput(${i}, 'num', this.value)">
        <div class="sq-name-cell">${topIds.has(i) ? `<span class="sq-star-badge" title="Destacado">⭐</span>` : ""}${nameHtml}</div>
        ${slotSelectHtml}
        <span class="sq-nat-pill ${natLineCls}" data-no-i18n="1" title="${escapeHtml(tr("Pos. natural"))}: ${escapeHtml(natFullName)}">${escapeHtml(natShort)}</span>
        ${skillChips}
        <span class="sq-ovr-pill ${isStarter && eff.delta < 0 ? "is-oop" : tierCls}" data-no-i18n="1" title="${escapeHtml(ovrTip)}">${displayOvr}</span>
        <span class="sq-pot-pill${pot >= 94 ? " is-gem" : pot >= 90 ? " is-elite" : ""}" title="${escapeHtml(tr("Potencial máximo"))}: ${pot}">${pot >= 94 ? "🌟" : ""}${pot}</span>
      </div>`;
    }).join("");

    box.innerHTML = `${headHtml}${rowsHtml || `<div style="padding:1rem;text-align:center;color:#94a3b8;font-size:0.78rem;">No hay jugadores con ese filtro.</div>`}`;
    renderPlayerDetailPane(club, rows, split);
  }

  // ==================== TAB 2: CANCHA GRANDE INTERACTIVA ====================
  function renderClubTacticsPane(club, rows, split) {
    const host = document.getElementById("clubTacticsWorkspace");
    if (!host) return;
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const rulesMod = window.BotonGame && window.BotonGame.Rules;
    const formList = (rulesMod && typeof rulesMod.listSavedFormations === "function") ? rulesMod.listSavedFormations() : [];
    const curForm = tacticsFormationName || split.formationName || "4.3.3 Saque inicial";
    tacticsFormationName = curForm;
    if (!tacticsDraftCoords || tacticsDraftCoords.length < 11) {
      tacticsDraftCoords = cloneClubDraftCoords(curForm);
    }
    const curFormMeta = formList.find((f) => f.name === curForm) || null;
    const c1 = (pendingCrestConfig && pendingCrestConfig.c1) || (club && club.crestConfig && club.crestConfig.c1) || "#0284c7";
    const c2 = (pendingCrestConfig && pendingCrestConfig.c2) || (club && club.crestConfig && club.crestConfig.c2) || "#f8fafc";

    const starters = split.starterEntries.slice(0, 11);
    const bench = split.benchEntries.slice();
    const reserves = (split.reserveEntries || []).slice();
    const coords = tacticsEditMode ? tacticsDraftCoords : cloneClubDraftCoords(curForm);

    const formOpts = Array.from(new Set([...formList.map((f) => f.name), curForm]))
      .map((fn) => `<option value="${escapeHtml(fn)}"${fn === curForm ? " selected" : ""}>${escapeHtml(tr(fn))}</option>`).join("");

    const attrModT = window.BotonGame && window.BotonGame.Attributes;
    const slotDescsT = (attrModT && typeof attrModT.getFormationSlotDescriptors === "function")
      ? attrModT.getFormationSlotDescriptors(curForm)
      : [];
    const boardSlots = starters.map((e, sIdx) => {
      const p = e.player;
      const sd = slotDescsT[sIdx] || { role: sIdx === 0 ? "GK" : "MC", shortRole: sIdx === 0 ? "GK" : "MC", fx: 0.5, fy: 0.5 };
      const co = coords[sIdx] || sd;
      const eff = (attrModT && typeof attrModT.computeSlotEffectiveOvr === "function")
        ? attrModT.computeSlotEffectiveOvr(p, sd.role)
        : { natCode: p.posicion_natural || p.posicion_actual, affinity: 100, natOvr: Math.round(Number(p.puntaje) || 60), effOvr: Math.round(Number(p.puntaje) || 60), delta: 0 };
      return {
        number: p.numero_actual || sIdx + 1,
        shortName: shortPlayerLabel(p.nombre_completo, p.numero_actual),
        name: p.nombre_completo,
        pos: p.posicion_actual || "",
        shortRole: (attrModT && typeof attrModT.formatPosShort === "function") ? attrModT.formatPosShort(sd.role) : (co.shortRole || sd.shortRole),
        slotLabel: (attrModT && typeof attrModT.formatSlotLabel === "function") ? attrModT.formatSlotLabel(sd) : (co.shortRole || sd.shortRole),
        natShort: (attrModT && typeof attrModT.formatPosShort === "function") ? attrModT.formatPosShort(eff.natCode) : eff.natCode,
        ovr: eff.effOvr,
        natOvr: eff.natOvr,
        isOop: eff.affinity < 68,
        isCompat: eff.affinity >= 68 && eff.affinity < 100,
        diametro: Number(p.diametro) || 14,
        fx: Math.max(0, Math.min(1, Number(co.fx) || 0)),
        fy: Math.max(0, Math.min(1, Number(co.fy) || 0.5)),
        origIdx: e.origIdx,
        isEmpty: false,
      };
    });
    const avgSt = Math.round(boardSlots.reduce((a, sl) => a + (Number(sl.ovr) || 60), 0) / Math.max(1, boardSlots.length));
    const benchListHtml = bench.concat(reserves).map((e) => {
      const p = e.player;
      const isBench = bench.some((b) => b.origIdx === e.origIdx);
      const isSel = !tacticsEditMode && tacticsSelectedBenchIdx === e.origIdx;
      const bNatShort = (attrModT && typeof attrModT.formatPosShort === "function") ? attrModT.formatPosShort(p.posicion_natural || p.posicion_actual) : tr(p.posicion_actual || "");
      return `<div class="club-tbench-item${isSel ? " is-selected" : ""}" draggable="${tacticsEditMode ? "false" : "true"}" ondragstart="StandaloneApp.clubTacticsDragStart(event, 'bench', ${e.origIdx})" ondragover="event.preventDefault()" ondrop="StandaloneApp.clubTacticsDropOnBench(event, ${e.origIdx})" onclick="StandaloneApp.clubTacticsClickBench(${e.origIdx})">
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${isBench ? "🪑" : "📋"} #${escapeHtml(p.numero_actual || "")} <strong>${escapeHtml(shortPlayerLabel(p.nombre_completo))}</strong> <small style="color:#94a3b8;" data-no-i18n="1">${escapeHtml(bNatShort)}</small></span>
        <span class="sq-ovr-pill" style="font-size:0.66rem;padding:0.08rem 0.3rem;">${Math.round(Number(p.puntaje) || 60)}</span>
      </div>`;
    }).join("");

    const resetOrDelBtn = (curFormMeta && (curFormMeta.custom || curFormMeta.modifiedBuiltIn))
      ? `<button type="button" class="btn btn-outline btn-xs" onclick="StandaloneApp.clubTacticsResetOrDeleteFormation()">${curFormMeta.modifiedBuiltIn ? `↺ ${escapeHtml(tr("Restaurar"))}` : `🗑️ ${escapeHtml(tr("Eliminar"))}`}</button>`
      : "";

    host.innerHTML = `<div class="club-tactics-layout">
      <div class="club-tactics-main">
        <div class="club-tactics-bar">
          <div style="display:flex;gap:0.3rem;align-items:center;">
            <button type="button" class="btn btn-xs ${!tacticsEditMode ? "btn-primary" : "btn-outline"}" onclick="StandaloneApp.clubTacticsSetMode(false)">🔄 ${escapeHtml(tr("Jugadores"))}</button>
            <button type="button" class="btn btn-xs ${tacticsEditMode ? "btn-primary" : "btn-outline"}" onclick="StandaloneApp.clubTacticsSetMode(true)">📐 ${escapeHtml(tr("Mover Botones"))}</button>
          </div>
          <select class="club-sq-sort" style="height:28px;max-width:220px;" onchange="StandaloneApp.clubTacticsChangeFormation(this.value)">${formOpts}</select>
          <div style="display:flex;gap:0.28rem;flex-wrap:wrap;">
            ${!tacticsEditMode ? `<button type="button" class="btn btn-primary btn-xs" onclick="StandaloneApp.clubTacticsAutoBestXI()">⚡ ${escapeHtml(tr("Mejor 11 (OVR actual)"))}</button>` : `<button type="button" class="btn btn-success btn-xs" onclick="StandaloneApp.clubTacticsSaveFormation(false)">💾 ${escapeHtml(tr("Guardar"))}</button><button type="button" class="btn btn-primary btn-xs" onclick="StandaloneApp.clubTacticsSaveFormation(true)">➕ ${escapeHtml(tr("Guardar como Nueva"))}</button>${resetOrDelBtn}`}
          </div>
        </div>
        <div class="tactics-view-tools">
          <button type="button" class="tactics-tool-pill${tacticsZoomMode === "box" ? " is-active" : ""}" onclick="StandaloneApp.clubTacticsToggleZoom()">${tacticsZoomMode === "box" ? `🌐 ${escapeHtml(tr("Cancha completa"))}` : `🔍 ${escapeHtml(tr("Zoom Área"))}`}</button>
          <button type="button" class="tactics-tool-pill${tacticsShowLabels ? " is-active" : ""}" onclick="StandaloneApp.clubTacticsToggleLabels()">🏷️ ${escapeHtml(tr("Nombres"))}</button>
          ${tacticsEditMode ? `<button type="button" class="tactics-tool-pill${tacticsKickoffGuide ? " is-active" : ""}" onclick="StandaloneApp.clubTacticsToggleKickoffGuide()">⚽ ${escapeHtml(tr("Límite saque"))}</button>` : ""}
          <span class="tactics-tool-hint">${escapeHtml(tr(tacticsEditMode ? "Arrastrá cualquier botón (1:1 con la mesa real) o usá las flechas del teclado para ajuste fino." : "Tocá o arrastrá un botón sobre otro para cambiar puestos (o elegí un suplente)."))}</span>
        </div>
        <div id="clubTacticsBoardHost" class="tactics-board-host"></div>
        <div id="clubTacticsInspector" class="tactics-board-inspector"></div>
      </div>
      <aside class="club-tactics-side">
        <div class="cd-section">
          <div class="cd-sec-title"><span>📋 ${escapeHtml(tr("MEDIA DEL EQUIPO"))}</span><strong style="color:#4ade80;font-size:0.9rem;">${avgSt}</strong></div>
          <div style="font-size:0.68rem;color:#94a3b8;">${escapeHtml(tr(curForm))} • ${starters.length} ${escapeHtml(tr("Titulares"))}</div>
        </div>
        <div class="cd-section">
          <div class="cd-sec-title"><span>🪑 ${escapeHtml(tr("Suplentes"))} (${bench.length}) &amp; 📋 ${escapeHtml(tr("No Convocados"))} (${reserves.length})</span></div>
          <div style="display:flex;flex-direction:column;gap:0.26rem;">${benchListHtml}</div>
        </div>
      </aside>
    </div>`;

    const boardHost = document.getElementById("clubTacticsBoardHost");
    const inspEl = document.getElementById("clubTacticsInspector");
    const tbMod = window.BotonGame && window.BotonGame.TacticsBoard;

    const updateInspector = (slotIdx, cmPos) => {
      if (!inspEl) return;
      if (slotIdx < 0 || !boardSlots[slotIdx] || !cmPos) {
        inspEl.innerHTML = `<span class="tb-insp-muted">📏 ${escapeHtml(tr("Escala real 1:1 (165 × 100 cm) — Elegí un botón para ver diámetro y posición exacta."))}</span>`;
        return;
      }
      const sl = boardSlots[slotIdx];
      const oopTxt = sl.ovr < sl.natOvr ? ` <span style="color:#fcd34d;font-weight:800;">(${escapeHtml(tr("Nat."))} ${sl.natOvr})</span>` : "";
      inspEl.innerHTML = `<span class="tb-insp-main" data-no-i18n="1"><strong>#${escapeHtml(sl.number)} ${escapeHtml(sl.shortName)}</strong> <span class="tb-insp-chip">${escapeHtml(sl.slotLabel || sl.shortRole)}</span> <span class="tb-insp-chip" style="opacity:0.85;">${escapeHtml(tr("Nat."))}: ${escapeHtml(sl.natShort || "")}</span> <span class="tb-insp-ovr">OVR ${sl.ovr}${oopTxt}</span></span>
        <span class="tb-insp-coords">Ø ${cmPos.diamCm.toFixed(1)} cm • X ${cmPos.x.toFixed(1)} cm • Y ${cmPos.y.toFixed(1)} cm</span>
        <button type="button" class="btn btn-outline btn-xs" style="padding:0.1rem 0.42rem;font-size:0.66rem;" onclick="StandaloneApp.jumpToPlayerInSquad(${sl.origIdx})">${escapeHtml(tr("Ver ficha →"))}</button>`;
    };

    if (boardHost && tbMod && typeof tbMod.mount === "function") {
      clubTacticsBoardInst = tbMod.mount(boardHost, {
        slots: boardSlots,
        teamColor: c1,
        borderColor: c2,
        editMode: tacticsEditMode,
        selectedSlot: tacticsSelectedSlot,
        hoveredSlot: -1,
        hasBenchSelection: tacticsSelectedBenchIdx >= 0,
        zoom: tacticsZoomMode,
        showLabels: tacticsShowLabels,
        enforceKickoff: tacticsEditMode && tacticsKickoffGuide,
        onCoordChange(slotIdx, fx, fy) {
          if (tacticsDraftCoords && tacticsDraftCoords[slotIdx]) {
            tacticsDraftCoords[slotIdx].fx = fx;
            tacticsDraftCoords[slotIdx].fy = fy;
          }
          if (boardSlots[slotIdx]) {
            boardSlots[slotIdx].fx = fx;
            boardSlots[slotIdx].fy = fy;
          }
        },
        onClickSlot(slotIdx) {
          if (tacticsEditMode) {
            tacticsSelectedSlot = slotIdx;
            return;
          }
          clubTacticsClickSlot(slotIdx);
        },
        onSwapSlots(a, b) {
          swapClubLineupPositions("slot", a, "slot", b);
        },
        onDropExternal(ev, slotIdx) {
          clubTacticsDropOnSlot(ev, slotIdx);
        },
        onInspect: updateInspector,
      });
    } else {
      updateInspector(tacticsSelectedSlot, null);
    }
  }

  function clubTacticsSetMode(freeEdit) {
    tacticsEditMode = !!freeEdit;
    tacticsSelectedSlot = -1;
    tacticsSelectedBenchIdx = -1;
    if (tacticsEditMode) {
      tacticsDraftCoords = cloneClubDraftCoords(tacticsFormationName);
      tacticsKickoffGuide = /saque inicial|kickoff/i.test(String(tacticsFormationName || ""));
    }
    renderActiveClubEditorTab();
  }

  function clubTacticsToggleZoom() {
    tacticsZoomMode = tacticsZoomMode === "box" ? "full" : "box";
    renderActiveClubEditorTab();
  }

  function clubTacticsToggleLabels() {
    tacticsShowLabels = !tacticsShowLabels;
    renderActiveClubEditorTab();
  }

  function clubTacticsToggleKickoffGuide() {
    tacticsKickoffGuide = !tacticsKickoffGuide;
    renderActiveClubEditorTab();
  }

  function clubTacticsChangeFormation(formName) {
    if (!formName) return;
    tacticsFormationName = formName;
    tacticsDraftCoords = cloneClubDraftCoords(formName);
    tacticsKickoffGuide = /saque inicial|kickoff/i.test(String(formName || ""));
    const club = getActiveEditingClub();
    const rows = getWorkingRoster();
    if (club && club.nombre) {
      const split = resolveClubStartersSplit(club, rows);
      saveClubLineupFromSplit(club, rows, split.starterEntries, split.benchEntries, formName);
    }
    renderActiveClubEditorTab();
  }

  function swapClubLineupPositions(typeA, valA, typeB, valB) {
    const club = getActiveEditingClub();
    const rows = getWorkingRoster();
    if (!club || !club.nombre) {
      if (!Array.isArray(draftNewRoster)) return;
      let idxA = -1;
      let idxB = -1;
      if (typeA === "slot" && typeB === "slot") {
        idxA = valA;
        idxB = valB;
      } else {
        idxA = typeA === "slot" ? valA : valB;
        idxB = typeA === "bench" ? valA : valB;
      }
      if (idxA === idxB || !draftNewRoster[idxA] || !draftNewRoster[idxB]) return;
      const tmp = draftNewRoster[idxA];
      draftNewRoster[idxA] = draftNewRoster[idxB];
      draftNewRoster[idxB] = tmp;
      if (selectedPlayerIdx === idxA) selectedPlayerIdx = idxB;
      else if (selectedPlayerIdx === idxB) selectedPlayerIdx = idxA;
      tacticsSelectedSlot = -1;
      tacticsSelectedBenchIdx = -1;
      renderClubEditorEvoBar();
      renderActiveClubEditorTab();
      return;
    }
    const split = resolveClubStartersSplit(club, rows);
    const starters = split.starterEntries.slice(0, 11);
    const bench = split.benchEntries.slice();
    if (typeA === "slot" && typeB === "slot") {
      if (valA === valB || !starters[valA] || !starters[valB]) return;
      const tmp = starters[valA]; starters[valA] = starters[valB]; starters[valB] = tmp;
    } else {
      const slotIdx = typeA === "slot" ? valA : valB;
      const benchOrigIdx = typeA === "bench" ? valA : valB;
      if (!starters[slotIdx] || !rows[benchOrigIdx]) return;
      const oldStarter = starters[slotIdx];
      starters[slotIdx] = { player: rows[benchOrigIdx], origIdx: benchOrigIdx, slotIdx };
      const bPos = bench.findIndex((b) => b.origIdx === benchOrigIdx);
      if (bPos >= 0) bench[bPos] = { player: oldStarter.player, origIdx: oldStarter.origIdx, slotIdx: -1 };
    }
    saveClubLineupFromSplit(club, rows, starters, bench, tacticsFormationName || split.formationName);
    tacticsSelectedSlot = -1;
    tacticsSelectedBenchIdx = -1;
    renderClubEditorEvoBar();
    renderActiveClubEditorTab();
  }

  function onSquadSlotChange(playerIdx, targetSpec) {
    if (!targetSpec) return;
    const parts = String(targetSpec).split(":");
    const kind = parts[0];
    const targetIdx = Number(parts[1]);
    if (!Number.isFinite(targetIdx) || targetIdx < 0) return;
    const club = getActiveEditingClub();
    const rows = getWorkingRoster();
    const split = resolveClubStartersSplit(club, rows);
    const curStarter = split.starterEntries.find((e) => e.origIdx === playerIdx) || null;
    const curSlotIdx = curStarter ? curStarter.slotIdx : -1;

    if (kind === "slot" && targetIdx < 11) {
      if (curSlotIdx >= 0) {
        if (curSlotIdx === targetIdx) return;
        swapClubLineupPositions("slot", curSlotIdx, "slot", targetIdx);
      } else {
        swapClubLineupPositions("bench", playerIdx, "slot", targetIdx);
      }
    } else if (kind === "bench" && curSlotIdx >= 0 && rows[targetIdx]) {
      swapClubLineupPositions("slot", curSlotIdx, "bench", targetIdx);
    }
  }

  function clubTacticsClickSlot(slotIdx) {
    if (tacticsSelectedBenchIdx >= 0) {
      swapClubLineupPositions("slot", slotIdx, "bench", tacticsSelectedBenchIdx);
    } else if (tacticsSelectedSlot >= 0 && tacticsSelectedSlot !== slotIdx) {
      swapClubLineupPositions("slot", tacticsSelectedSlot, "slot", slotIdx);
    } else {
      tacticsSelectedSlot = tacticsSelectedSlot === slotIdx ? -1 : slotIdx;
      renderActiveClubEditorTab();
    }
  }

  function clubTacticsClickBench(origIdx) {
    if (tacticsSelectedSlot >= 0) {
      swapClubLineupPositions("slot", tacticsSelectedSlot, "bench", origIdx);
    } else {
      tacticsSelectedBenchIdx = tacticsSelectedBenchIdx === origIdx ? -1 : origIdx;
      renderActiveClubEditorTab();
    }
  }

  function clubTacticsDragStart(ev, kind, val) {
    try { ev.dataTransfer.setData("text/plain", JSON.stringify({ kind, val })); } catch (_) {}
  }

  function clubTacticsDropOnSlot(ev, slotIdx) {
    ev.preventDefault();
    try {
      const data = JSON.parse(ev.dataTransfer.getData("text/plain") || "{}");
      if (data.kind === "slot" || data.kind === "bench") swapClubLineupPositions(data.kind, Number(data.val), "slot", slotIdx);
    } catch (_) {}
  }

  function clubTacticsDropOnBench(ev, origIdx) {
    ev.preventDefault();
    try {
      const data = JSON.parse(ev.dataTransfer.getData("text/plain") || "{}");
      if (data.kind === "slot") swapClubLineupPositions("slot", Number(data.val), "bench", origIdx);
    } catch (_) {}
  }

  function clubTacticsStartFreeDrag(ev, slotIdx) {
    if (!tacticsEditMode || (ev.button !== undefined && ev.button !== 0)) return;
    const node = ev.currentTarget;
    const pitch = node && node.closest ? node.closest(".club-big-pitch") : null;
    if (!node || !pitch) return;
    ev.preventDefault(); ev.stopPropagation();
    const rect = pitch.getBoundingClientRect();
    const moveTo = (cx, cy) => {
      const rx = (cx - rect.left) / rect.width;
      const ry = (cy - rect.top) / rect.height;
      const fx = Math.max(0, Math.min(1, (rx - 0.045) / 0.91));
      const fy = Math.max(0.02, Math.min(0.98, (ry - 0.03) / 0.94));
      if (tacticsDraftCoords && tacticsDraftCoords[slotIdx]) {
        tacticsDraftCoords[slotIdx].fx = Math.round(fx * 1000) / 1000;
        tacticsDraftCoords[slotIdx].fy = Math.round(fy * 1000) / 1000;
      }
      node.style.left = `${(4.5 + fx * 91).toFixed(2)}%`;
      node.style.top = `${(3 + fy * 94).toFixed(2)}%`;
    };
    try { node.setPointerCapture(ev.pointerId); } catch (_) {}
    node.classList.add("is-dragging-free");
    const onMove = (me) => moveTo(me.clientX, me.clientY);
    const onUp = () => {
      node.classList.remove("is-dragging-free");
      node.removeEventListener("pointermove", onMove);
      node.removeEventListener("pointerup", onUp);
      node.removeEventListener("pointercancel", onUp);
    };
    node.addEventListener("pointermove", onMove);
    node.addEventListener("pointerup", onUp);
    node.addEventListener("pointercancel", onUp);
  }

  let _appActionActiveCleanup = null;

  function openAppActionDialog(opts) {
    const dlg = document.getElementById("modalAppActionDialog");
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const isPrompt = !!(opts && opts.mode === "prompt");
    if (!dlg) {
      if (isPrompt) return Promise.resolve(window.prompt(opts.message || "", opts.defaultValue || ""));
      return Promise.resolve(window.confirm((opts && opts.message) || ""));
    }
    if (_appActionActiveCleanup) {
      try { _appActionActiveCleanup(isPrompt ? null : false); } catch (_) {}
    }

    const titleEl = document.getElementById("appActionDialogTitle");
    const msgEl = document.getElementById("appActionDialogMsg");
    const inputEl = document.getElementById("appActionDialogInput");
    const cancelBtn = document.getElementById("btnAppActionCancel");
    const confirmBtn = document.getElementById("btnAppActionConfirm");

    const host = document.fullscreenElement || document.body;
    if (dlg.parentNode !== host) host.appendChild(dlg);

    dlg.classList.toggle("is-danger", !!(opts && opts.danger));
    if (titleEl) titleEl.textContent = (opts && opts.title) || tr(isPrompt ? "Ingresar dato" : "Confirmación");
    if (msgEl) msgEl.textContent = (opts && opts.message) || "";
    if (cancelBtn) cancelBtn.textContent = (opts && opts.cancelText) || tr("Cancelar");
    if (confirmBtn) {
      confirmBtn.textContent = (opts && opts.confirmText) || tr(isPrompt ? "Guardar" : "Confirmar");
      confirmBtn.classList.toggle("btn-danger", !!(opts && opts.danger));
      confirmBtn.classList.toggle("btn-success", !(opts && opts.danger));
    }
    if (inputEl) {
      inputEl.classList.toggle("hidden", !isPrompt);
      if (isPrompt) {
        inputEl.value = (opts && opts.defaultValue) || "";
        inputEl.placeholder = (opts && opts.placeholder) || "";
        inputEl.maxLength = (opts && Number(opts.maxLength)) || 32;
      }
    }

    return new Promise((resolve) => {
      let settled = false;
      const finish = (val) => {
        if (settled) return;
        settled = true;
        _appActionActiveCleanup = null;
        if (cancelBtn) cancelBtn.removeEventListener("click", onCancel);
        if (confirmBtn) confirmBtn.removeEventListener("click", onConfirm);
        if (inputEl) inputEl.removeEventListener("keydown", onKey);
        dlg.removeEventListener("cancel", onDialogCancel);
        dlg.removeEventListener("click", onBackdrop);
        if (dlg.open) dlg.close();
        if (dlg.parentNode !== document.body && !document.fullscreenElement) {
          document.body.appendChild(dlg);
        }
        resolve(val);
      };
      const onCancel = () => finish(isPrompt ? null : false);
      const onConfirm = () => finish(isPrompt ? (inputEl ? inputEl.value : "") : true);
      const onKey = (ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          onConfirm();
        }
      };
      const onDialogCancel = (ev) => {
        ev.preventDefault();
        onCancel();
      };
      const onBackdrop = (ev) => {
        if (ev.target === dlg) onCancel();
      };

      _appActionActiveCleanup = finish;
      if (cancelBtn) cancelBtn.addEventListener("click", onCancel);
      if (confirmBtn) confirmBtn.addEventListener("click", onConfirm);
      if (inputEl) inputEl.addEventListener("keydown", onKey);
      dlg.addEventListener("cancel", onDialogCancel);
      dlg.addEventListener("click", onBackdrop);
      dlg.showModal();
      setTimeout(() => {
        if (isPrompt && inputEl) {
          inputEl.focus();
          inputEl.select();
        } else if (confirmBtn) {
          confirmBtn.focus();
        }
      }, 20);
    });
  }

  function showAppConfirm(opts) {
    return openAppActionDialog(Object.assign({}, opts, { mode: "confirm" }));
  }

  function showAppPrompt(opts) {
    return openAppActionDialog(Object.assign({}, opts, { mode: "prompt" }));
  }

  async function clubTacticsSaveFormation(asNew) {
    const rulesMod = window.BotonGame && window.BotonGame.Rules;
    if (!rulesMod || typeof rulesMod.saveFormationBySlots !== "function") return;
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    let targetName = tacticsFormationName || "4.3.3 Saque inicial";
    if (asNew) {
      const input = await showAppPrompt({
        title: tr("💾 Guardar Formación"),
        message: tr("Nombre para la nueva formación:"),
        placeholder: tr("Ej: 4.3.3 Ataque"),
        confirmText: tr("Guardar"),
        cancelText: tr("Cancelar"),
        maxLength: 32,
      });
      if (!input || !input.trim()) return;
      targetName = input.trim().slice(0, 32);
    }
    if (typeof rulesMod.canCreateNewCustomFormation === "function") {
      const cap = rulesMod.canCreateNewCustomFormation(targetName);
      if (!cap.ok) {
        if (window.BotonGame && window.BotonGame.Edition && typeof window.BotonGame.Edition.openDlcPrompt === "function") {
          window.BotonGame.Edition.openDlcPrompt(`Límite de formaciones (${cap.count}/${cap.max}) — Más formaciones guardadas`, "club_manager");
        }
        return;
      }
    }
    const coords = tacticsDraftCoords && tacticsDraftCoords.length >= 11 ? tacticsDraftCoords : cloneClubDraftCoords(targetName);
    if (!rulesMod.saveFormationBySlots(targetName, coords, true)) {
      window.showToast("No se pudo guardar la formación.", "error");
      return;
    }
    tacticsFormationName = targetName;
    const club = getActiveEditingClub();
    const rows = getWorkingRoster();
    if (club && club.nombre) {
      const split = resolveClubStartersSplit(club, rows);
      saveClubLineupFromSplit(club, rows, split.starterEntries, split.benchEntries, targetName);
    }
    const trF = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    if (window.BotonGame && window.BotonGame.UI && typeof window.BotonGame.UI.refreshAllFormationSelects === "function") {
      window.BotonGame.UI.refreshAllFormationSelects();
    }
    window.showToast(`💾 ${trF("Formación")} "${trF(targetName)}" ${trF("guardada y lista para usar.")}`, "success");
    renderActiveClubEditorTab();
  }

  function clubTacticsResetOrDeleteFormation() {
    const rulesMod = window.BotonGame && window.BotonGame.Rules;
    if (!rulesMod || typeof rulesMod.listSavedFormations !== "function") return;
    const cur = rulesMod.listSavedFormations().find((f) => f.name === tacticsFormationName);
    if (!cur) return;
    if (cur.modifiedBuiltIn) {
      rulesMod.resetBuiltInFormation(cur.name);
      tacticsDraftCoords = cloneClubDraftCoords(cur.name);
      window.showToast(`↺ Formación "${cur.name}" restaurada a sus posiciones originales.`, "info");
    } else if (cur.custom) {
      rulesMod.deleteSavedFormation(cur.name);
      tacticsFormationName = "4.3.3 Saque inicial";
      tacticsDraftCoords = cloneClubDraftCoords(tacticsFormationName);
      window.showToast(`🗑️ Formación "${cur.name}" eliminada.`, "info");
    }
    if (window.BotonGame && window.BotonGame.UI && typeof window.BotonGame.UI.refreshAllFormationSelects === "function") {
      window.BotonGame.UI.refreshAllFormationSelects();
    }
    renderActiveClubEditorTab();
  }

  function clubTacticsAutoBestXI() {
    const club = getActiveEditingClub();
    const rows = getWorkingRoster();
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    if (!club || !attrMod || typeof attrMod.computeBestXIByCurrentOvr !== "function") return;
    const curForm = tacticsFormationName || "4.3.3 Saque inicial";
    const resolved = rows.map((r, i) => {
      const rp = attrMod.resolvePlayerAttributes(r);
      rp.playerKey = rp.name || r.nombre_completo || `p_${i}`;
      rp._origIdx = i;
      return rp;
    });
    const best = attrMod.computeBestXIByCurrentOvr(resolved, curForm, []);
    if (!best || best.starters.filter(Boolean).length < 11) return;
    const toEntry = (rp, sIdx) => ({ player: rows[rp._origIdx], origIdx: rp._origIdx, slotIdx: sIdx });
    const starterEntries = best.starters.map((rp, sIdx) => toEntry(rp, sIdx));
    const benchEntries = best.bench.map((rp) => toEntry(rp, -1));
    saveClubLineupFromSplit(club, rows, starterEntries, benchEntries, curForm);
    tacticsSelectedSlot = -1;
    tacticsSelectedBenchIdx = -1;
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    window.showToast(`⚡ ${tr("Mejor 11 armado")} (${tr(curForm)} • OVR ${best.avgOvr})`, "success");
    renderClubEditorEvoBar();
    renderActiveClubEditorTab();
  }

  // ==================== TAB 3: VALORACIÓN Y ANÁLISIS ====================
  function renderClubAnalysisPane(club, rows, split) {
    const host = document.getElementById("clubAnalysisWorkspace");
    if (!host) return;
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const starters = split.starterEntries.map((e) => e.player).filter(Boolean);
    const avgOf = (arr, fb) => arr.length ? Math.round(arr.reduce((a, p) => a + (Number(p.puntaje) || fb), 0) / arr.length) : fb;
    const teamAvg = avgOf(starters.length ? starters : rows, CUSTOM_CLUB_START_RATING);
    const xiPot = starters.length ? Math.round(starters.reduce((a, p) => a + computePlayerPotential(p), 0) / starters.length) : 91;

    const lineBars = [
      { label: "ARCO", icon: "🧤", val: avgOf(starters.filter((p) => isGkPos(p.posicion_actual)), teamAvg), cls: "is-gk" },
      { label: "DEFENSA", icon: "🛡️", val: avgOf(starters.filter((p) => posGroupFor(p.posicion_actual) === "DEF"), teamAvg), cls: "is-def" },
      { label: "MEDIO", icon: "⚙️", val: avgOf(starters.filter((p) => posGroupFor(p.posicion_actual) === "MED"), teamAvg), cls: "is-mid" },
      { label: "ATAQUE", icon: "⚡", val: avgOf(starters.filter((p) => posGroupFor(p.posicion_actual) === "FWD"), teamAvg), cls: "is-fwd" },
    ].map((ln) => {
      const pct = Math.max(8, Math.min(100, Math.round(((ln.val - 45) / (PLAYER_OVR_MAX - 45)) * 100)));
      return `<div class="pcf-line-row ${ln.cls}"><span class="pcf-line-name">${ln.icon} ${escapeHtml(tr(ln.label))}</span><div class="pcf-line-track"><i style="width:${pct}%;"></i></div><strong class="pcf-line-val">${ln.val}</strong></div>`;
    }).join("");

    const indexed = rows.map((p, idx) => ({ p, idx, ovr: Math.round(Number(p.puntaje) || 60), pot: computePlayerPotential(p), gap: computePlayerPotential(p) - Math.round(Number(p.puntaje) || 60) }));
    const bestOvr = indexed.slice().sort((a, b) => b.ovr - a.ovr)[0];
    const bestScorer = indexed.slice().sort((a, b) => (b.p.careerGoals || 0) - (a.p.careerGoals || 0))[0];
    const bestGk = indexed.filter((x) => isGkPos(x.p.posicion_actual)).sort((a, b) => (b.p.careerCleanSheets || 0) - (a.p.careerCleanSheets || 0) || b.ovr - a.ovr)[0] || bestOvr;
    const bestPot = indexed.slice().sort((a, b) => b.gap - a.gap)[0];

    const standouts = [
      { title: tr("Mejor Valoración"), icon: "⭐", item: bestOvr, stat: `OVR ${bestOvr ? bestOvr.ovr : "-"}` },
      { title: tr("Máximo Goleador"), icon: "⚽", item: bestScorer, stat: `${bestScorer ? (bestScorer.p.careerGoals || 0) : 0} ${tr("Goles")}` },
      { title: tr("Mejor Arquero"), icon: "🧤", item: bestGk, stat: `${bestGk ? (bestGk.p.careerCleanSheets || 0) : 0} CS` },
      { title: tr("Mayor Potencial"), icon: "🚀", item: bestPot, stat: `${tr("Pot.")} ${bestPot ? bestPot.pot : "-"}` },
    ].filter((s) => s.item).map((s) => `<div class="club-standout-item" onclick="StandaloneApp.jumpToPlayerInSquad(${s.item.idx})">
      <div style="font-size:0.66rem;color:#94a3b8;font-weight:800;">${s.icon} ${escapeHtml(s.title)}</div>
      <div style="font-size:0.84rem;font-weight:900;color:#f8fafc;margin-top:0.16rem;">${escapeHtml(s.item.p.nombre_completo)}</div>
      <div style="font-size:0.72rem;font-weight:800;color:#4ade80;margin-top:0.1rem;">${escapeHtml(s.stat)}</div>
    </div>`).join("");

    const suggestions = split.starterEntries.map((e) => {
      const an = analyzePlayerUpgrades(e.player);
      const top = an.upgradeable[0];
      if (!top) return null;
      return { idx: e.origIdx, name: e.player.nombre_completo, attr: top.name, cur: top.cur, next: top.nextVal, prio: top.priority, cost: getTrainingCost(e.player.puntaje) };
    }).filter(Boolean).sort((a, b) => b.prio - a.prio).slice(0, 3);

    const sugHtml = suggestions.length
      ? suggestions.map((s) => `<div class="club-sug-row">
          <div><div style="font-size:0.78rem;font-weight:800;color:#f8fafc;">★ ${escapeHtml(s.name)}</div><div style="font-size:0.69rem;color:#94a3b8;">${escapeHtml(tr(s.attr))}: ${s.cur} → ${s.next} • ${s.cost !== null ? `${s.cost} PE` : "MAX"}</div></div>
          <button type="button" class="btn btn-outline btn-xs" onclick="StandaloneApp.jumpToPlayerInSquad(${s.idx})">${escapeHtml(tr("Ir a entrenar →"))}</button>
        </div>`).join("")
      : `<div style="font-size:0.74rem;color:#64748b;">${escapeHtml(tr("Sin mejoras registradas aún."))}</div>`;

    const allEvos = [];
    rows.forEach((p) => {
      (Array.isArray(p.evoLog) ? p.evoLog : []).forEach((ev) => allEvos.push({ ...ev, playerName: p.nombre_completo }));
    });
    allEvos.sort((a, b) => (b.ts || 0) - (a.ts || 0));
    const clubEvoHtml = allEvos.length
      ? `<div class="cd-evo-list">${allEvos.slice(0, 8).map((ev) => `<div class="cd-evo-item"><span><strong>${escapeHtml(ev.playerName)}</strong> · ${escapeHtml(tr(ev.attrAbbr || ev.attrKey))} ${ev.from}→${ev.to} (${ev.via})</span><span style="color:#4ade80;font-weight:800;">OVR ${ev.ovr}</span></div>`).join("")}</div>`
      : `<div style="font-size:0.74rem;color:#64748b;">${escapeHtml(tr("Sin mejoras registradas aún."))}</div>`;

    host.innerHTML = `<div class="club-analysis-grid">
      <div class="club-an-card">
        <div class="club-an-title">📊 ${escapeHtml(tr("Valoración Media"))} &amp; ${escapeHtml(tr("Potencial del XI"))}</div>
        <div style="display:flex;align-items:baseline;gap:0.9rem;margin-bottom:0.55rem;">
          <span class="club-hero-ovr-num ${teamAvg >= 85 ? "is-gold" : teamAvg >= 74 ? "is-blue" : ""}">${teamAvg}</span>
          <span style="font-size:0.86rem;font-weight:800;color:#94a3b8;">${escapeHtml(tr("Potencial del XI"))}: <strong style="color:#fde68a;">${xiPot}</strong></span>
          <span>${renderStarsHtml(teamAvg)}</span>
        </div>
        <div class="pcf-line-bars">${lineBars}</div>
      </div>
      <div class="club-an-card">
        <div class="club-an-title">${escapeHtml(tr("🏆 Jugadores Destacados"))}</div>
        <div class="club-standout-grid">${standouts}</div>
      </div>
      <div class="club-an-card">
        <div class="club-an-title">${escapeHtml(tr("💡 Sugerencia de Entrenamiento"))}</div>
        ${sugHtml}
      </div>
      <div class="club-an-card">
        <div class="club-an-title">${escapeHtml(tr("📈 Historial de Evolución del Club"))}</div>
        ${clubEvoHtml}
      </div>
    </div>`;
  }

  async function requestPlayerRename(playerIdx) {
    const club = getActiveEditingClub();
    const p = (club && club.jugadores && club.jugadores[playerIdx]) ? club.jugadores[playerIdx] : null;
    if (!p) return;
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const passes = getRenamePasses();
    if (passes > 0) {
      const okUse = await showAppConfirm({
        title: tr("✏️ Cambiar Nombre"),
        message: tr(`¿Usar 1 Pase de Cambio de Nombre para desbloquear a "${p.nombre_completo}"? (Te quedarán ${passes - 1})`),
        confirmText: tr("Confirmar"),
        cancelText: tr("Cancelar"),
      });
      if (!okUse) return;
      setRenamePasses(passes - 1);
      p.nameLocked = false;
      saveActiveClubStorage(club);
      renderRosterRows(club.jugadores || []);
      const inp = document.querySelector(`.club-sq-row[data-pcard-idx="${playerIdx}"] input.pcf-in-name`);
      if (inp) { inp.focus(); inp.select(); }
      return;
    }
    const okShop = await showAppConfirm({
      title: tr("🔒 Nombre Bloqueado"),
      message: tr("El nombre de cada jugador es editable gratis 1 vez. Para volver a editarlo necesitás un Pase de Cambio de Nombre en la Tienda. ¿Querés abrir la Tienda?"),
      confirmText: tr("Confirmar"),
      cancelText: tr("Cancelar"),
    });
    if (okShop) {
      closeClubEditor();
      if (window.BotonGame && window.BotonGame.UI && typeof window.BotonGame.UI.openPrestigeShop === "function") {
        window.BotonGame.UI.openPrestigeShop("shop");
      }
    }
  }

  function onRosterPosChange(playerIdx, newPos) {
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    const club = getActiveEditingClub();
    const p = (club && club.jugadores && club.jugadores[playerIdx]) ? club.jugadores[playerIdx] : null;
    if (!p || !attrMod) return;
    // Fijar primero la alineación actual para que probar posiciones NO mande al jugador al banco ni a la reserva
    const prevSplit = club ? resolveClubStartersSplit(club, club.jugadores) : null;
    if (!p.posicion_natural) p.posicion_natural = p.posicion_actual || newPos;
    p.posicion_actual = newPos;
    // Los atributos físicos (DIÁ, ALT, PES, ÁNG) son innatos y NUNCA cambian al mover de posición.
    ensurePlayerPhysicalAttrs(p);
    if (typeof attrMod.calculateOfficialPlayerValue === "function") {
      const calcV = attrMod.calculateOfficialPlayerValue(p, newPos);
      if (Number.isFinite(calcV)) {
        p.puntaje = Math.max(50, Math.min(PLAYER_OVR_MAX, Math.round(calcV)));
      }
    }
    if (club) {
      if (prevSplit && prevSplit.starterEntries.length >= 11) {
        saveClubLineupFromSplit(club, club.jugadores, prevSplit.starterEntries, prevSplit.benchEntries, prevSplit.formationName);
      }
      recomputeClubRating(club);
      renderClubEditorEvoBar();
      renderActiveClubEditorTab();
    }
  }

  function refreshClubEditorView() {
    const dlg = document.getElementById("modalClubEditor");
    if (!dlg || !dlg.open) return;
    renderClubEditorEvoBar();
    renderActiveClubEditorTab();
    renderCustomClubList();
  }

  function updateCrestPreview() {
    const prev = document.getElementById("clubEditorCrestPreview");
    if (!prev) return;
    if (pendingCrestDataUrl) {
      prev.innerHTML = `<img src="${escapeHtml(pendingCrestDataUrl)}" alt="">`;
    } else {
      prev.textContent = "🛡️";
    }
  }

  function syncEditorFooterDeleteBtn() {
    const delBtn = document.getElementById("btnDeleteCustomClub");
    const expBtn = document.getElementById("btnExportCustomClub");
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    if (expBtn) {
      expBtn.classList.toggle("hidden", !(editingCustomIdx >= 0 && customClubs[editingCustomIdx]));
    }
    if (!delBtn) return;
    if (editingPresetKey && clubOverrides[editingPresetKey]) {
      delBtn.classList.remove("hidden");
      delBtn.textContent = `↺ ${tr("Restaurar Original")}`;
      delBtn.title = tr("Restaura este club existente a sus puntajes originales de fábrica.");
    } else if (editingCustomIdx >= 0 && customClubs[editingCustomIdx]) {
      delBtn.classList.remove("hidden");
      delBtn.textContent = `🗑️ ${tr("Eliminar Club")}`;
      delBtn.title = tr("Elimina permanentemente este club completo (no borra formaciones).");
    } else {
      delBtn.classList.add("hidden");
    }
  }

  function startNewCustomClub() {
    const ed = window.BotonGame && window.BotonGame.Edition;
    if (ed && typeof ed.getMaxCustomClubs === "function") {
      const maxC = ed.getMaxCustomClubs();
      if (customClubs.length >= maxC) {
        ed.openDlcPrompt(`Límite de clubes (${customClubs.length}/${maxC}) — Más clubes personalizados`, "club_manager");
        return;
      }
    }
    editingCustomIdx = -1;
    editingPresetKey = null;
    lastUpgradedInfo = null;
    trainingOpenIdx = -1;
    selectedPlayerIdx = 0;
    comparePlayerIdx = -1;
    tacticsEditMode = false;
    tacticsSelectedSlot = -1;
    tacticsSelectedBenchIdx = -1;
    tacticsDraftCoords = null;
    tacticsFormationName = "4.3.3 Saque inicial";
    draftNewRoster = createDraftRoster();
    pendingCrestDataUrl = "";
    pendingCrestConfig = defaultCrestConfig("FC");
    pendingKitPattern = "solid";
    crestUploadedCustom = false;
    const nameIn = document.getElementById("clubEditorName");
    if (nameIn) { nameIn.value = ""; nameIn.readOnly = false; }
    syncEditorFooterDeleteBtn();
    updateCrestPreview();
    renderCrestBuilder();
    renderClubEditorEvoBar();
    setClubEditorTab(clubEditorTab || "squad");
    renderCustomClubList();
  }

  function selectCustomClub(idx) {
    const c = customClubs[idx];
    if (!c) return;
    editingCustomIdx = idx;
    editingPresetKey = null;
    draftNewRoster = null;
    lastUpgradedInfo = null;
    trainingOpenIdx = -1;
    selectedPlayerIdx = 0;
    comparePlayerIdx = -1;
    tacticsEditMode = false;
    tacticsSelectedSlot = -1;
    tacticsSelectedBenchIdx = -1;
    tacticsDraftCoords = null;
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    const savedL = attrMod && typeof attrMod.loadDefaultLineup === "function" ? attrMod.loadDefaultLineup(c.nombre) : null;
    tacticsFormationName = (savedL && savedL.formation) || "4.3.3 Saque inicial";
    pendingCrestDataUrl = c.escudo || "";
    pendingCrestConfig = c.crestConfig ? Object.assign({}, c.crestConfig) : defaultCrestConfig(c.nombre);
    pendingKitPattern = c.kitPattern || "solid";
    crestUploadedCustom = !!(c.escudo && !String(c.escudo).startsWith("data:image/svg+xml"));
    const nameIn = document.getElementById("clubEditorName");
    if (nameIn) { nameIn.value = c.nombre || ""; nameIn.readOnly = false; }
    syncEditorFooterDeleteBtn();
    updateCrestPreview();
    renderCrestBuilder();
    renderClubEditorEvoBar();
    setClubEditorTab(clubEditorTab || "squad");
    renderCustomClubList();
  }

  function selectPresetClub(teamName) {
    if (!isPresetClubInActiveTournament(teamName)) {
      const trE = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
      window.showToast(trE("Los clubes existentes solo se pueden entrenar mientras disputás un campeonato con ellos."), "info");
      return;
    }
    const c = ensurePresetClubOverride(teamName);
    if (!c) return;
    editingPresetKey = normKey(c.nombre);
    editingCustomIdx = -1;
    draftNewRoster = null;
    lastUpgradedInfo = null;
    trainingOpenIdx = -1;
    selectedPlayerIdx = 0;
    comparePlayerIdx = -1;
    tacticsEditMode = false;
    tacticsSelectedSlot = -1;
    tacticsSelectedBenchIdx = -1;
    tacticsDraftCoords = null;
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    const savedL = attrMod && typeof attrMod.loadDefaultLineup === "function" ? attrMod.loadDefaultLineup(c.nombre) : null;
    tacticsFormationName = (savedL && savedL.formation) || "4.3.3 Saque inicial";
    pendingCrestDataUrl = c.escudo || "";
    pendingCrestConfig = defaultCrestConfig(c.nombre);
    crestUploadedCustom = !!c.escudo;
    const nameIn = document.getElementById("clubEditorName");
    if (nameIn) { nameIn.value = c.nombre || ""; nameIn.readOnly = true; }
    syncEditorFooterDeleteBtn();
    updateCrestPreview();
    renderCrestBuilder();
    renderClubEditorEvoBar();
    setClubEditorTab(clubEditorTab || "squad");
    renderCustomClubList();
  }

  async function resetPresetClub() {
    if (!editingPresetKey || !clubOverrides[editingPresetKey]) return;
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const clubName = clubOverrides[editingPresetKey].nombre;
    const okReset = await showAppConfirm({
      title: tr("↺ Restaurar Club"),
      message: tr(`¿Restaurar "${clubName}" a su plantel y nivel original de fábrica? Se reiniciarán sus PE y mejoras guardadas.`),
      confirmText: tr("Restaurar Original"),
      cancelText: tr("Cancelar"),
      danger: true,
    });
    if (!okReset) return;
    delete clubOverrides[editingPresetKey];
    saveClubOverridesToStorage();
    rebuildClubIndex();
    refreshGameSelectors();
    syncExternalClubViews();
    editingPresetKey = null;
    if (customClubs.length > 0) selectCustomClub(0);
    else startNewCustomClub();
    window.showToast(`↺ ${tr("Plantel original restaurado")}: ${clubName}.`, "info");
  }

  function onCustomCrestFile(ev) {
    const file = ev && ev.target && ev.target.files && ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const cv = document.createElement("canvas");
        const maxS = 160;
        const scale = Math.min(1, maxS / Math.max(img.width, img.height));
        cv.width = Math.max(32, Math.round(img.width * scale));
        cv.height = Math.max(32, Math.round(img.height * scale));
        const ctx = cv.getContext("2d");
        ctx.drawImage(img, 0, 0, cv.width, cv.height);
        pendingCrestDataUrl = cv.toDataURL("image/png");
        crestUploadedCustom = true;
        updateCrestPreview();
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function saveCustomClub() {
    if (editingPresetKey && clubOverrides[editingPresetKey]) {
      const pClub = clubOverrides[editingPresetKey];
      normalizePresetClubOverride(pClub);
      if (pendingCrestDataUrl) pClub.escudo = pendingCrestDataUrl;
      saveClubOverridesToStorage();
      rebuildClubIndex();
      refreshGameSelectors();
      syncExternalClubViews();
      renderClubEditorEvoBar();
      renderActiveClubEditorTab();
      renderCustomClubList();
      window.showToast(`✅ Cambios guardados en "${pClub.nombre}" (Nv. ${pClub.nivel}).`, "success");
      return;
    }

    const nameIn = document.getElementById("clubEditorName");
    const clubName = String((nameIn && nameIn.value) || "").trim();
    if (clubName.length < 2) {
      window.showToast("Ingresá un nombre de club (mínimo 2 letras).", "warning");
      return;
    }

    const existingClub = (editingCustomIdx >= 0 && customClubs[editingCustomIdx])
      ? customClubs[editingCustomIdx]
      : customClubs.find((c) => normKey(c.nombre) === normKey(clubName)) || null;
    if (!existingClub) {
      const ed = window.BotonGame && window.BotonGame.Edition;
      if (ed && typeof ed.getMaxCustomClubs === "function") {
        const maxC = ed.getMaxCustomClubs();
        if (customClubs.length >= maxC) {
          ed.openDlcPrompt(`Límite de clubes (${customClubs.length}/${maxC}) — Más clubes personalizados`, "club_manager");
          return;
        }
      }
    }
    const prevClubName = existingClub ? String(existingClub.nombre || "") : "";
    const prevRoster = existingClub && Array.isArray(existingClub.jugadores) ? existingClub.jugadores : [];

    const srcRoster = getWorkingRoster();
    const roster = [];
    for (let k = 0; k < srcRoster.length; k++) {
      const sp = srcRoster[k];
      if (!sp) continue;
      const pName = String(sp.nombre_completo || "").trim();
      if (!pName) continue;
      const pPos = sp.posicion_actual || "Volante";
      const prevP = prevRoster[k] || prevRoster.find((rp) => normKey(rp.nombre_completo) === normKey(pName)) || null;
      const unlimRename = !!(window.BotonGame && window.BotonGame.Edition && window.BotonGame.Edition.hasUnlimitedRename && window.BotonGame.Edition.hasUnlimitedRename());
      const finalName = (!unlimRename && prevP && prevP.nameLocked) ? prevP.nombre_completo : pName;
      const pInitGen = sp.initialGeneratedName || (prevP && prevP.initialGeneratedName) || "";
      const isUnchangedGenerated = !!(pInitGen && normKey(finalName) === normKey(pInitGen));
      const nameLockedNow = (!unlimRename && prevP && prevP.nameLocked) ? true : !(isDefaultTemplateName(finalName) || isUnchangedGenerated);
      const pRec = {
        nombre_completo: finalName,
        initialGeneratedName: pInitGen,
        nameLocked: nameLockedNow,
        spentPe: Number(sp.spentPe) || (prevP ? (Number(prevP.spentPe) || 0) : 0),
        baseSkills: sp.baseSkills || (prevP ? prevP.baseSkills || null : null),
        legacySynced: Boolean(sp.legacySynced || (prevP && prevP.legacySynced)),
        club_actual: clubName,
        numero_actual: String(sp.numero_actual || k + 1).trim(),
        posicion_actual: pPos,
        posicion_natural: sp.posicion_natural || (prevP && prevP.posicion_natural) || inferNaturalPosition(sp) || pPos,
        foto: (prevP && prevP.foto) || sp.foto || "",
        puntaje: Number.isFinite(Number(sp.puntaje)) ? Number(sp.puntaje) : starterInitialRating(k, pPos),
        potencial: Number.isFinite(Number(sp.potencial)) ? Number(sp.potencial) : (prevP && Number.isFinite(Number(prevP.potencial)) ? Number(prevP.potencial) : undefined),
        careerGoals: Number(sp.careerGoals) || (prevP ? (Number(prevP.careerGoals) || 0) : 0),
        goalsBank: Number(sp.goalsBank) || (prevP ? (Number(prevP.goalsBank) || 0) : 0),
        careerCleanSheets: Number(sp.careerCleanSheets) || (prevP ? (Number(prevP.careerCleanSheets) || 0) : 0),
        csBank: Number(sp.csBank) || (prevP ? (Number(prevP.csBank) || 0) : 0),
        evoLog: Array.isArray(sp.evoLog) ? sp.evoLog.slice(0, 12) : (prevP && Array.isArray(prevP.evoLog) ? prevP.evoLog.slice(0, 12) : []),
      };
      PCF_ATTR_DEFS.forEach((d) => {
        const v = Number(sp[d.key] !== undefined ? sp[d.key] : (prevP && prevP[d.key]));
        if (Number.isFinite(v)) pRec[d.key] = v;
      });
      PCF_PHYS_DEFS.forEach((d) => {
        const v = Number(sp[d.key] !== undefined ? sp[d.key] : (prevP && prevP[d.key]));
        if (Number.isFinite(v)) pRec[d.key] = v;
      });
      if (sp.attrSchemaVer === 3 || (prevP && prevP.attrSchemaVer === 3)) pRec.attrSchemaVer = 3;
      ensurePlayerPhysicalAttrs(pRec);
      roster.push(pRec);
    }
    if (roster.length < 11) {
      window.showToast("El plantel necesita al menos 11 jugadores con nombre.", "warning");
      return;
    }

    const finalCrestUrl = (!crestUploadedCustom && !pendingCrestDataUrl)
      ? buildCrestSvgDataUrl(pendingCrestConfig || defaultCrestConfig(clubName))
      : pendingCrestDataUrl || "";
    const record = {
      nombre: clubName,
      escudo: finalCrestUrl,
      crestConfig: crestUploadedCustom ? null : (pendingCrestConfig || defaultCrestConfig(clubName)),
      kitPattern: pendingKitPattern || (existingClub && existingClub.kitPattern) || "solid",
      apodo: "Club Personalizado",
      isCustom: true,
      posBalanceVer: 2,
      trainingPoints: existingClub ? (Number(existingClub.trainingPoints) || 0) : 0,
      matchesPlayed: existingClub ? (Number(existingClub.matchesPlayed) || 0) : 0,
      wins: existingClub ? (Number(existingClub.wins) || 0) : 0,
      promotions: existingClub ? (Number(existingClub.promotions) || 0) : 0,
      titles: existingClub ? (Number(existingClub.titles) || 0) : 0,
      jugadores: roster,
    };
    normalizeCustomClub(record);

    if (editingCustomIdx >= 0 && customClubs[editingCustomIdx]) {
      customClubs[editingCustomIdx] = record;
    } else {
      const dupIdx = customClubs.findIndex((c) => normKey(c.nombre) === normKey(clubName));
      if (dupIdx >= 0) {
        customClubs[dupIdx] = record;
        editingCustomIdx = dupIdx;
      } else {
        customClubs.unshift(record);
        editingCustomIdx = 0;
      }
    }

    saveCustomClubsToStorage();
    rebuildClubIndex();
    refreshGameSelectors();
    if (window.BotonGame && window.BotonGame.UI) {
      if (prevClubName && prevClubName !== clubName && typeof window.BotonGame.UI.syncAfterClubRename === "function") {
        window.BotonGame.UI.syncAfterClubRename(prevClubName, clubName);
      } else {
        syncExternalClubViews();
      }
    }
    draftNewRoster = null;
    renderClubEditorEvoBar();
    renderActiveClubEditorTab();
    renderCustomClubList();
    const delBtn = document.getElementById("btnDeleteCustomClub");
    if (delBtn) delBtn.classList.remove("hidden");
    if (window.BotonGame && window.BotonGame.Achievements && typeof window.BotonGame.Achievements.onCustomClubSaved === "function") {
      window.BotonGame.Achievements.onCustomClubSaved();
    }
    window.showToast(`✅ Club "${clubName}" (Nv. ${record.nivel}) guardado y listo para jugar.`, "success");
    const saveBtn = document.getElementById("btnSaveCustomClub");
    if (saveBtn) {
      const trS = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
      if (!saveBtn._origHtml) saveBtn._origHtml = saveBtn.innerHTML;
      saveBtn.textContent = trS("✅ ¡Guardado!");
      clearTimeout(saveBtn._savedTimer);
      saveBtn._savedTimer = setTimeout(() => {
        if (saveBtn._origHtml) saveBtn.innerHTML = saveBtn._origHtml;
      }, 1800);
    }
  }

  function togglePlayerTraining(playerIdx) {
    const club = getActiveEditingClub();
    if (!club) {
      window.showToast("Primero guardá el club para empezar a entrenarlo.", "info");
      return;
    }
    normalizeCustomClub(club);
    const p = club.jugadores && club.jugadores[playerIdx];
    if (!p) return;
    const pot = computePlayerPotential(p);
    const cost = getTrainingCost(p.puntaje, pot);
    const analysis = analyzePlayerUpgrades(p);
    if (cost === null || analysis.upgradeable.length === 0) {
      window.showToast(`🏆 ${p.nombre_completo} ya alcanzó su potencial máximo (Pot. ${pot}).`, "info");
      trainingOpenIdx = -1;
      renderRosterRows(club.jugadores);
      return;
    }
    if ((club.trainingPoints || 0) < cost) {
      window.showToast(`Necesitás ${cost} PE para mejorar a este jugador (tenés ${club.trainingPoints || 0} PE).`, "warning");
      return;
    }
    trainingOpenIdx = trainingOpenIdx === playerIdx ? -1 : playerIdx;
    renderRosterRows(club.jugadores);
  }

  function trainCustomPlayerAttr(playerIdx, attrKey) {
    const club = getActiveEditingClub();
    if (!club) {
      window.showToast("Primero guardá el club para empezar a entrenarlo.", "info");
      return;
    }
    if (club.isPresetOverride && !isPresetClubInActiveTournament(club.nombre)) {
      const trE = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
      window.showToast(trE("Los clubes existentes solo se pueden entrenar mientras disputás un campeonato con ellos."), "info");
      return;
    }
    normalizeCustomClub(club);
    const p = club.jugadores && club.jugadores[playerIdx];
    if (!p) return;
    const pot = computePlayerPotential(p);
    const cost = getTrainingCost(p.puntaje, pot);
    if (cost === null) {
      window.showToast(`🏆 ${p.nombre_completo} ya alcanzó su potencial máximo (Pot. ${pot}).`, "info");
      trainingOpenIdx = -1;
      renderRosterRows(club.jugadores);
      return;
    }
    if ((club.trainingPoints || 0) < cost) {
      window.showToast(`Necesitás ${cost} PE para mejorar a este jugador (tenés ${club.trainingPoints || 0} PE).`, "warning");
      return;
    }
    const analysis = analyzePlayerUpgrades(p);
    const info = analysis.byKey[attrKey];
    if (!info || !info.canUpgrade) {
      window.showToast("Este atributo ya está en su valor óptimo para esta posición.", "info");
      return;
    }

    if (!p.baseSkills) {
      p.baseSkills = { limado: p.limado, pulido: p.pulido, velocidad: p.velocidad, dureza: p.dureza };
    }
    p.spentPe = (Number(p.spentPe) || 0) + cost;
    club.trainingPoints -= cost;
    p[attrKey] = info.nextVal;
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    if (attrMod && typeof attrMod.calculateOfficialPlayerValue === "function") {
      const calcV = attrMod.calculateOfficialPlayerValue(p, p.posicion_actual);
      if (Number.isFinite(calcV)) {
        p.puntaje = Math.max(50, Math.min(pot, Math.round(calcV)));
      }
    }
    pushPlayerEvoLog(p, attrKey, info.cur, info.nextVal, p.puntaje, "PE");
    lastUpgradedInfo = { idx: playerIdx, keys: new Set([attrKey]) };
    recomputeClubRating(club);
    saveActiveClubStorage(club);
    rebuildClubIndex();
    refreshGameSelectors();
    syncExternalClubViews();

    const nextCost = getTrainingCost(p.puntaje, pot);
    const nextAnalysis = analyzePlayerUpgrades(p);
    if (nextCost !== null && (club.trainingPoints || 0) >= nextCost && nextAnalysis.upgradeable.length > 0) {
      trainingOpenIdx = playerIdx;
    } else {
      trainingOpenIdx = -1;
    }

    renderClubEditorEvoBar();
    renderActiveClubEditorTab();
    renderCustomClubList();
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    window.showToast(
      `📈 ${p.nombre_completo}: ${tr(info.name)} ${formatStatNum(info.cur)} → ${formatStatNum(info.nextVal)} (OVR ${p.puntaje})`,
      "success"
    );
  }

  function trainCustomPlayer(playerIdx) {
    togglePlayerTraining(playerIdx);
  }

  function recordCustomClubMatch({ teamName, won, cleanSheet, scorerEntries, gkName, isChampionship }) {
    const key = normKey(teamName);
    let club = customClubs.find((c) => normKey(c.nombre) === key);
    if (club) normalizeCustomClub(club);
    else if (isChampionship && isPresetClubInActiveTournament(teamName)) club = ensurePresetClubOverride(teamName);
    else return null;
    if (!club) return null;
    const peGained = 1 + (won ? 2 : 0) + (cleanSheet ? 1 : 0);
    club.trainingPoints = (club.trainingPoints || 0) + peGained;
    club.matchesPlayed = (club.matchesPlayed || 0) + 1;
    if (won) club.wins = (club.wins || 0) + 1;

    const levelUps = [];
    const roster = club.jugadores || [];
    if (Array.isArray(scorerEntries)) {
      scorerEntries.forEach((ev) => {
        if (!ev) return;
        const pKey = normKey(ev.playerName);
        const numStr = String(ev.number || "").trim();
        const player = roster.find((rp) => pKey && normKey(rp.nombre_completo) === pKey)
          || roster.find((rp) => numStr && String(rp.numero_actual || "").trim() === numStr);
        if (!player) return;
        player.careerGoals = (player.careerGoals || 0) + 1;
        player.goalsBank = (player.goalsBank || 0) + 1;
        let needGoals = getGoalsForAutoUpgrade(player.puntaje);
        const pPot = computePlayerPotential(player);
        while (player.goalsBank >= needGoals && player.puntaje < pPot) {
          player.goalsBank -= needGoals;
          const beforeSk = { limado: player.limado, pulido: player.pulido, velocidad: player.velocidad, dureza: player.dureza };
          const upKeys = upgradePlayerTowardOptimal(player, 1);
          if (player.baseSkills) {
            ["limado", "pulido", "velocidad", "dureza"].forEach((k) => {
              const delta = Math.max(0, (Number(player[k]) || 0) - (Number(beforeSk[k]) || 0));
              if (delta > 0) player.baseSkills[k] = Math.min(20, (Number(player.baseSkills[k]) || beforeSk[k]) + delta);
            });
          }
          if (upKeys && upKeys[0]) pushPlayerEvoLog(player, upKeys[0], Math.max(1, (player[upKeys[0]] || 1) - 1), player[upKeys[0]] || 1, player.puntaje, "partido");
          levelUps.push({ name: player.nombre_completo, newRating: player.puntaje, reason: `${needGoals} goles` });
          needGoals = getGoalsForAutoUpgrade(player.puntaje);
        }
      });
    }
    if (cleanSheet) {
      const gKey = normKey(gkName);
      const gk = roster.find((rp) => gKey && normKey(rp.nombre_completo) === gKey)
        || roster.find((rp) => isGkPos(rp.posicion_actual));
      if (gk) {
        gk.careerCleanSheets = (gk.careerCleanSheets || 0) + 1;
        gk.csBank = (gk.csBank || 0) + 1;
        let needCs = getCleanSheetsForAutoUpgrade(gk.puntaje);
        const gPot = computePlayerPotential(gk);
        while (gk.csBank >= needCs && gk.puntaje < gPot) {
          gk.csBank -= needCs;
          const beforeSk = { limado: gk.limado, pulido: gk.pulido, velocidad: gk.velocidad, dureza: gk.dureza };
          const upKeys = upgradePlayerTowardOptimal(gk, 1);
          if (gk.baseSkills) {
            ["limado", "pulido", "velocidad", "dureza"].forEach((k) => {
              const delta = Math.max(0, (Number(gk[k]) || 0) - (Number(beforeSk[k]) || 0));
              if (delta > 0) gk.baseSkills[k] = Math.min(20, (Number(gk.baseSkills[k]) || beforeSk[k]) + delta);
            });
          }
          if (upKeys && upKeys[0]) pushPlayerEvoLog(gk, upKeys[0], Math.max(1, (gk[upKeys[0]] || 1) - 1), gk[upKeys[0]] || 1, gk.puntaje, "partido");
          levelUps.push({ name: gk.nombre_completo, newRating: gk.puntaje, reason: `${needCs} vallas invictas` });
          needCs = getCleanSheetsForAutoUpgrade(gk.puntaje);
        }
      }
    }

    recomputeClubRating(club);
    saveActiveClubStorage(club);
    rebuildClubIndex();
    refreshGameSelectors();
    syncExternalClubViews();
    return {
      clubName: club.nombre,
      peGained,
      totalPe: club.trainingPoints,
      newClubRating: club.nivel,
      levelUps,
    };
  }

  function recordCustomClubMilestone(teamName, kind) {
    const key = normKey(teamName);
    let club = customClubs.find((c) => normKey(c.nombre) === key);
    if (club) normalizeCustomClub(club);
    else if (isPresetClubInActiveTournament(teamName)) club = ensurePresetClubOverride(teamName);
    else return null;
    if (!club) return null;
    const peGained = kind === "title" ? 12 : 8;
    club.trainingPoints = (club.trainingPoints || 0) + peGained;
    if (kind === "title") club.titles = (club.titles || 0) + 1;
    else club.promotions = (club.promotions || 0) + 1;
    saveActiveClubStorage(club);
    rebuildClubIndex();
    syncExternalClubViews();
    return { clubName: club.nombre, peGained, totalPe: club.trainingPoints };
  }

  function getCustomClubMeta(teamName) {
    const key = normKey(teamName);
    const idx = customClubs.findIndex((c) => normKey(c.nombre) === key);
    if (idx >= 0) {
      const c = customClubs[idx];
      normalizeCustomClub(c);
      return {
        idx,
        isPreset: false,
        nombre: c.nombre,
        nivel: c.nivel,
        exactNivel: Number.isFinite(Number(c.exactNivel)) ? Number(c.exactNivel) : Number(c.nivel),
        potencial: Number.isFinite(Number(c.potencial)) ? Math.round(Number(c.potencial)) : Math.max(Math.round(Number(c.nivel) || 60), 91),
        trainingPoints: c.trainingPoints || 0,
        matchesPlayed: c.matchesPlayed || 0,
        wins: c.wins || 0,
      };
    }
    const ov = clubOverrides[key];
    if (ov && isPresetClubInActiveTournament(ov.nombre)) {
      normalizePresetClubOverride(ov);
      return {
        idx: -1,
        isPreset: true,
        nombre: ov.nombre,
        nivel: ov.nivel,
        exactNivel: Number.isFinite(Number(ov.exactNivel)) ? Number(ov.exactNivel) : Number(ov.nivel),
        potencial: Number.isFinite(Number(ov.potencial)) ? Math.round(Number(ov.potencial)) : Math.min(CLUB_OVR_MAX, Math.round(Number(ov.nivel) || 74) + 4),
        trainingPoints: ov.trainingPoints || 0,
        matchesPlayed: ov.matchesPlayed || 0,
        wins: ov.wins || 0,
      };
    }
    const base = baseClubs.find((b) => normKey(b.nombre) === key);
    if (base && isPresetClubInActiveTournament(base.nombre)) {
      const baseN = Math.round(Number(base.nivel) || 74);
      return {
        idx: -1,
        isPreset: true,
        nombre: base.nombre,
        nivel: baseN,
        exactNivel: baseN,
        potencial: Math.min(CLUB_OVR_MAX, baseN + (baseN >= 90 ? 2 : 4)),
        trainingPoints: 0,
        matchesPlayed: 0,
        wins: 0,
      };
    }
    return null;
  }

  function openClubEditorFor(teamName) {
    pruneInactivePresetOverrides();
    const key = normKey(teamName);
    const cIdx = customClubs.findIndex((c) => normKey(c.nombre) === key);
    if (cIdx >= 0) {
      editingCustomIdx = cIdx;
      editingPresetKey = null;
    } else if (isPresetClubInActiveTournament(teamName) && (baseClubs.some((b) => normKey(b.nombre) === key) || clubOverrides[key])) {
      ensurePresetClubOverride(teamName);
      editingPresetKey = key;
      editingCustomIdx = -1;
    } else {
      const trE = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
      window.showToast(trE("Los clubes existentes solo se pueden entrenar mientras disputás un campeonato con ellos."), "info");
      return;
    }
    openClubEditor();
  }

  async function deleteCustomClub() {
    if (editingPresetKey && clubOverrides[editingPresetKey]) {
      resetPresetClub();
      return;
    }
    if (editingCustomIdx < 0 || !customClubs[editingCustomIdx]) return;
    const target = customClubs[editingCustomIdx];
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const confirmMsg = `${tr("⚠️ ¿Eliminar permanentemente el club")} "${target.nombre}" ${tr("y todo su progreso de entrenamiento? Esta acción borra el club entero (no solo la formación).")}`;
    const okDel = await showAppConfirm({
      title: tr("🗑️ Eliminar Club"),
      message: confirmMsg,
      confirmText: tr("Eliminar Club"),
      cancelText: tr("Cancelar"),
      danger: true,
    });
    if (!okDel) return;
    try {
      localStorage.setItem("botonfutbol_last_deleted_club_v1", JSON.stringify(target));
    } catch (_) {}
    trainingOpenIdx = -1;
    const removed = customClubs.splice(editingCustomIdx, 1)[0];
    saveCustomClubsToStorage();
    rebuildClubIndex();
    refreshGameSelectors();
    syncExternalClubViews();
    startNewCustomClub();
    window.showToast(`🗑️ ${tr("Club eliminado:")} "${removed.nombre}".`, "info");
  }

  function exportCustomClub() {
    if (editingCustomIdx < 0 || !customClubs[editingCustomIdx]) return;
    const club = customClubs[editingCustomIdx];
    const blob = new Blob([JSON.stringify([club], null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = String(club.nombre || "club").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "club";
    a.href = url;
    a.download = `${slug}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function importCustomClubFile(ev) {
    const file = ev && ev.target && ev.target.files && ev.target.files[0];
    if (!file) return;
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ""));
        const arr = Array.isArray(parsed) ? parsed : [parsed];
        const valid = arr.filter((c) => c && typeof c === "object" && String(c.nombre || "").trim().length >= 2 && Array.isArray(c.jugadores) && c.jugadores.length >= 11);
        if (valid.length === 0) {
          window.showToast(tr("El archivo no contiene un club válido (.json)."), "error");
          return;
        }
        let targetIdx = 0;
        let lastClub = null;
        valid.forEach((rawC) => {
          const rec = Object.assign({}, rawC, { isCustom: true });
          normalizeCustomClub(rec);
          const dupIdx = customClubs.findIndex((x) => normKey(x.nombre) === normKey(rec.nombre));
          if (dupIdx >= 0) {
            customClubs[dupIdx] = rec;
            targetIdx = dupIdx;
          } else {
            customClubs.unshift(rec);
            targetIdx = 0;
          }
          lastClub = rec;
        });
        saveCustomClubsToStorage();
        rebuildClubIndex();
        refreshGameSelectors();
        syncExternalClubViews();
        selectCustomClub(targetIdx);
        window.showToast(`✅ "${lastClub.nombre}" (Nv. ${lastClub.nivel}) ${tr("importado y restaurado.")}`, "success");
      } catch (_) {
        window.showToast(tr("El archivo no contiene un club válido (.json)."), "error");
      } finally {
        if (ev && ev.target) ev.target.value = "";
      }
    };
    reader.readAsText(file, "utf-8");
  }

  function openClubLineup() {
    saveCustomClub();
    const club = getActiveEditingClub();
    if (!club) return;
    if (window.BotonGame && window.BotonGame.UI && typeof window.BotonGame.UI.openLineupModalForTeam === "function") {
      window.BotonGame.UI.openLineupModalForTeam(club.nombre);
    }
  }

  function openClubEditor() {
    if (window.BotonGame && window.BotonGame.Edition && !window.BotonGame.Edition.canUseClubEditor()) {
      window.BotonGame.Edition.openUpgradePrompt("Editor de Clubes Personalizados");
      return;
    }
    pruneInactivePresetOverrides();
    const dlg = document.getElementById("modalClubEditor");
    if (!dlg) return;
    if (!dlg._syncOnCloseBound) {
      dlg._syncOnCloseBound = true;
      dlg.addEventListener("close", () => {
        lastUpgradedInfo = null;
        trainingOpenIdx = -1;
        syncExternalClubViews();
      });
    }
    if (editingPresetKey && clubOverrides[editingPresetKey]) {
      selectPresetClub(clubOverrides[editingPresetKey].nombre);
    } else if (editingCustomIdx >= 0 && customClubs[editingCustomIdx]) {
      selectCustomClub(editingCustomIdx);
    } else if (customClubs.length > 0) {
      selectCustomClub(0);
    } else {
      const firstPresetKey = Object.keys(clubOverrides)[0];
      if (firstPresetKey) selectPresetClub(clubOverrides[firstPresetKey].nombre);
      else startNewCustomClub();
    }
    dlg.showModal();
  }

  function closeClubEditor() {
    lastUpgradedInfo = null;
    trainingOpenIdx = -1;
    const dlg = document.getElementById("modalClubEditor");
    if (dlg && dlg.open) {
      dlg.close();
    } else {
      syncExternalClubViews();
    }
  }

  function switchHelpTab(tab) {
    const active = tab === "rules" ? "rules" : tab === "attrs" ? "attrs" : "quick";
    const paneQ = document.getElementById("helpPaneQuick");
    const paneR = document.getElementById("helpPaneRules");
    const paneA = document.getElementById("helpPaneAttrs");
    const btnQ = document.getElementById("helpTabBtnQuick");
    const btnR = document.getElementById("helpTabBtnRules");
    const btnA = document.getElementById("helpTabBtnAttrs");
    const footerBtn = document.getElementById("btnHelpToggleRules");
    if (paneQ) paneQ.classList.toggle("hidden", active !== "quick");
    if (paneR) {
      paneR.classList.toggle("hidden", active !== "rules");
      if (active === "rules") paneR.scrollTop = 0;
    }
    if (paneA) {
      paneA.classList.toggle("hidden", active !== "attrs");
      if (active === "attrs") paneA.scrollTop = 0;
    }
    if (btnQ) btnQ.classList.toggle("active", active === "quick");
    if (btnR) btnR.classList.toggle("active", active === "rules");
    if (btnA) btnA.classList.toggle("active", active === "attrs");
    if (footerBtn) footerBtn.classList.toggle("hidden", active !== "quick");
  }

  function openHelpModal(initialTab) {
    const tab = initialTab === "rules" ? "rules" : initialTab === "attrs" ? "attrs" : "quick";
    switchHelpTab(tab);
    document.getElementById("modalGameHelp")?.showModal();
  }

  function closeHelpModal() {
    document.getElementById("modalGameHelp")?.close();
  }

  function openFeedbackModal() {
    document.getElementById("modalFeedback")?.showModal();
  }

  function closeFeedbackModal() {
    document.getElementById("modalFeedback")?.close();
  }

  async function copyFeedbackReport() {
    const typeEl = document.getElementById("feedbackType");
    const msgEl = document.getElementById("feedbackMessage");
    const contactEl = document.getElementById("feedbackContact");
    const msg = String((msgEl && msgEl.value) || "").trim();
    const tr = (k, fb) => (window.BotonI18n ? window.BotonI18n.t(k) : fb);
    if (!msg) {
      window.showToast(tr("fb_empty", "Escribí un breve comentario antes de copiar."), "warning");
      return;
    }
    const report = [
      "=== ButtonPitch 3D: Button Football — Feedback ===",
      `Tipo: ${(typeEl && typeEl.value) || "General"}`,
      `Contacto: ${(contactEl && contactEl.value) || "-"}`,
      `Versión: 1.16.0`,
      `Idioma: ${window.BotonI18n ? window.BotonI18n.getLang() : "es"}`,
      `Pantalla: ${window.innerWidth}x${window.innerHeight} (DPR ${window.devicePixelRatio || 1})`,
      `Dispositivo: ${navigator.userAgent}`,
      "--- Comentario ---",
      msg,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(report);
      window.showToast(tr("fb_copied", "✅ Reporte copiado al portapapeles."), "success");
      if (msgEl) msgEl.value = "";
      if (contactEl) contactEl.value = "";
      closeFeedbackModal();
    } catch (_) {
      const copyPrompt = window.BotonI18n ? window.BotonI18n.tr("Copiá este reporte:") : "Copiá este reporte:";
      window.prompt(copyPrompt, report);
    }
  }

  async function submitFeedbackReport() {
    const typeEl = document.getElementById("feedbackType");
    const msgEl = document.getElementById("feedbackMessage");
    const contactEl = document.getElementById("feedbackContact");
    const btn = document.getElementById("btnSubmitFeedback");
    const msg = String((msgEl && msgEl.value) || "").trim();
    const trS = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    if (msg.length < 3) {
      window.showToast(trS("Escribí un breve comentario antes de enviar."), "warning");
      return;
    }
    const base = (typeof window.BOTON_ONLINE_API_BASE === "string" && window.BOTON_ONLINE_API_BASE.trim())
      ? window.BOTON_ONLINE_API_BASE.trim().replace(/\/+$/, "")
      : "https://botonapp.onrender.com";
    const origLabel = btn ? btn.textContent : "";
    if (btn) {
      btn.disabled = true;
      btn.textContent = trS("⏳ Enviando...");
    }
    try {
      const res = await nativeFetch(`${base}/api/game/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: (typeEl && typeEl.value) || "General",
          message: msg,
          contact: String((contactEl && contactEl.value) || "").trim(),
          version: "1.26.2",
          lang: window.BotonI18n ? window.BotonI18n.getLang() : "es",
          screen: `${window.innerWidth}x${window.innerHeight} (DPR ${window.devicePixelRatio || 1})`,
          userAgent: navigator.userAgent,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json && json.success) {
        window.showToast(trS("✅ ¡Gracias! Tu comentario fue enviado correctamente."), "success");
        if (msgEl) msgEl.value = "";
        if (contactEl) contactEl.value = "";
        closeFeedbackModal();
      } else {
        window.showToast(trS((json && json.error) || "⚠️ No se pudo enviar ahora. Probá '📋 Copiar'."), "warning");
      }
    } catch (_) {
      window.showToast(trS("⚠️ Sin conexión para enviar ahora. Podés usar '📋 Copiar' como respaldo."), "warning");
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = origLabel || trS("📨 Enviar Feedback");
      }
    }
  }

  // ==================== PWA INSTALL + SERVICE WORKER ====================
  function isRunningStandalone() {
    return (
      !!(window.BOTON_DESKTOP || window.BotonSteam || window.pywebview) ||
      window.navigator.standalone === true ||
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches)
    );
  }

  function isIosDevice() {
    const ua = navigator.userAgent || "";
    return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }

  function syncInstallButtonVisibility() {
    const btn = document.getElementById("btnPwaInstall");
    if (!btn) return;
    // Mostrar siempre que no esté ya abierta como app instalada (en iOS Safari no existe beforeinstallprompt)
    btn.classList.toggle("hidden", isRunningStandalone());
  }

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    syncInstallButtonVisibility();
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    const btn = document.getElementById("btnPwaInstall");
    if (btn) btn.classList.add("hidden");
    window.showToast("📲 ¡ButtonPitch 3D instalado en tu dispositivo!", "success");
  });

  async function promptInstallPwa() {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      try {
        await deferredInstallPrompt.userChoice;
      } catch (_) {}
      deferredInstallPrompt = null;
      return;
    }
    // En iOS Safari u otros navegadores sin prompt nativo, abrir guía visual de 3 pasos
    const iosBox = document.getElementById("installStepsIos");
    const otherBox = document.getElementById("installStepsOther");
    const ios = isIosDevice();
    if (iosBox) iosBox.classList.toggle("hidden", !ios);
    if (otherBox) otherBox.classList.toggle("hidden", ios);
    document.getElementById("modalInstallPwa")?.showModal();
  }

  function closeInstallModal() {
    document.getElementById("modalInstallPwa")?.close();
  }

  const ARENA_PANELS_KEY = "botonfutbol_arena_panels_v1";
  let sysMenuListenersBound = false;

  function loadArenaPanelPrefs() {
    try {
      const raw = localStorage.getItem(ARENA_PANELS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          return { specsCollapsed: !!parsed.specsCollapsed, logCollapsed: !!parsed.logCollapsed };
        }
      }
    } catch (_) {}
    return { specsCollapsed: false, logCollapsed: false };
  }

  function saveArenaPanelPrefs(prefs) {
    try {
      localStorage.setItem(ARENA_PANELS_KEY, JSON.stringify(prefs));
    } catch (_) {}
  }

  function syncArenaPanelDom(prefs) {
    const wrap = document.getElementById("gameArenaWrap");
    if (!wrap) return;
    wrap.classList.toggle("specs-collapsed", !!prefs.specsCollapsed);
    wrap.classList.toggle("log-collapsed", !!prefs.logCollapsed);
    document.getElementById("btnToggleSpecsPanel")?.classList.toggle("is-active", !prefs.specsCollapsed);
    document.getElementById("btnToggleLogPanel")?.classList.toggle("is-active", !prefs.logCollapsed);
    document.getElementById("btnExpandSpecsEdge")?.classList.toggle("hidden", !prefs.specsCollapsed);
    document.getElementById("btnExpandLogEdge")?.classList.toggle("hidden", !prefs.logCollapsed);
    if (!prefs.logCollapsed) {
      document.getElementById("arenaLogUnreadDot")?.classList.add("hidden");
    }
    if (window.BotonGame && window.BotonGame.Renderer3D && window.BotonGame.Renderer3D.markLayoutDirty) {
      window.BotonGame.Renderer3D.markLayoutDirty();
      requestAnimationFrame(() => window.BotonGame?.Renderer3D?.markLayoutDirty?.());
    }
  }

  function applySavedArenaPanelState() {
    syncArenaPanelDom(loadArenaPanelPrefs());
  }

  function toggleArenaPanel(which) {
    const prefs = loadArenaPanelPrefs();
    if (which === "specs") prefs.specsCollapsed = !prefs.specsCollapsed;
    else if (which === "log") prefs.logCollapsed = !prefs.logCollapsed;
    saveArenaPanelPrefs(prefs);
    syncArenaPanelDom(prefs);
  }

  function closeArenaSystemMenu() {
    const pop = document.getElementById("gameSystemMenuPopover");
    const trig = document.getElementById("btnArenaSystemMenu");
    if (pop) pop.classList.add("hidden");
    if (trig) trig.setAttribute("aria-expanded", "false");
  }

  function bindSysMenuListenersOnce() {
    if (sysMenuListenersBound) return;
    sysMenuListenersBound = true;
    document.addEventListener("click", (ev) => {
      const pop = document.getElementById("gameSystemMenuPopover");
      if (!pop || pop.classList.contains("hidden")) return;
      if (ev.target && ev.target.closest && ev.target.closest(".arena-sys-menu-wrap")) return;
      closeArenaSystemMenu();
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") closeArenaSystemMenu();
    });
  }

  function toggleArenaSystemMenu(ev) {
    if (ev && typeof ev.stopPropagation === "function") ev.stopPropagation();
    bindSysMenuListenersOnce();
    const pop = document.getElementById("gameSystemMenuPopover");
    const trig = document.getElementById("btnArenaSystemMenu");
    if (!pop) return;
    const willOpen = pop.classList.contains("hidden");
    pop.classList.toggle("hidden", !willOpen);
    if (trig) trig.setAttribute("aria-expanded", willOpen ? "true" : "false");
  }

  function toggleArenaControls(ev) {
    toggleArenaSystemMenu(ev);
  }

  function showUpdateBanner(worker) {
    waitingServiceWorker = worker || waitingServiceWorker;
    const banner = document.getElementById("pwaUpdateBanner");
    if (banner) banner.classList.remove("hidden");
  }

  function applyPendingUpdate() {
    if (document.body.classList.contains("match-active")) {
      const trS = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
      if (typeof window.showToast === "function") {
        window.showToast(trS("⚠️ Terminá el partido en curso antes de aplicar la actualización."), "warning");
      }
      return;
    }
    if (waitingServiceWorker) {
      waitingServiceWorker.postMessage({ type: "SKIP_WAITING" });
    } else {
      window.location.reload();
    }
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    if (window.location.protocol !== "https:" && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") {
      return;
    }

    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (swReloading || document.body.classList.contains("match-active")) return;
      swReloading = true;
      window.location.reload();
    });

    navigator.serviceWorker
      .register("./sw.js")
      .then((reg) => {
        if (reg.waiting && navigator.serviceWorker.controller) {
          showUpdateBanner(reg.waiting);
        }
        reg.addEventListener("updatefound", () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener("statechange", () => {
            if (nw.state === "installed" && navigator.serviceWorker.controller) {
              showUpdateBanner(nw);
            }
          });
        });
        // Comprobar si hay nueva versión cada vez que el usuario vuelve a abrir la app instalada
        document.addEventListener("visibilitychange", () => {
          if (!document.hidden) reg.update().catch(() => {});
        });
      })
      .catch(() => {});
  }

  async function init() {
    loadCustomClubs();
    loadClubOverrides();
    try {
      const res = await nativeFetch("data/clubs.json?v=1.9.18");
      if (res.ok) {
        const json = await res.json();
        baseClubs = Array.isArray(json.clubs) ? json.clubs : [];
        let ovMigrated = false;
        Object.keys(clubOverrides).forEach((k) => {
          if (normalizePresetClubOverride(clubOverrides[k])) ovMigrated = true;
        });
        if (ovMigrated) saveClubOverridesToStorage();
      }
    } catch (err) {
      console.error("[Standalone] Error cargando data/clubs.json:", err);
      window.showToast("Abrí el juego desde un servidor local (probar_local.bat) o GitHub Pages.", "error");
    }

    pruneInactivePresetOverrides();
    rebuildClubIndex();
    refreshGameSelectors();
    registerServiceWorker();
    syncInstallButtonVisibility();

    // Si alguien abre un enlace de invitación (?room=B4K9M2), abrir directo la pestaña Online con el código cargado
    try {
      const params = new URLSearchParams(window.location.search);
      const roomCode = (params.get("room") || "").trim().toUpperCase();
      if (roomCode && window.BotonGame && window.BotonGame.UI) {
        const inp = document.getElementById("gameOnlineJoinCode");
        if (inp) inp.value = roomCode;
        if (typeof window.BotonGame.UI.switchSetupView === "function") {
          window.BotonGame.UI.switchSetupView("online");
        }
      }
    } catch (_) {}

    // Lanzar tutorial interactivo con burbujas en el menú principal la primera vez
    setTimeout(() => {
      if (window.BotonGame && window.BotonGame.Tutorial && typeof window.BotonGame.Tutorial.maybeStart === "function") {
        window.BotonGame.Tutorial.maybeStart("home");
      }
    }, 650);
  }

  window.StandaloneApp = {
    init,
    openClubEditor,
    openClubEditorFor,
    openClubLineup,
    closeClubEditor,
    startNewCustomClub,
    rerollDraftRoster,
    selectCustomClub,
    selectPresetClub,
    resetPresetClub,
    onCustomCrestFile,
    toggleCrestBuilder,
    onCrestFieldChange,
    onKitPatternChange,
    getClubKitConfig,
    applyCrestColors,
    selectCrestFrame,
    buildCrestSvgDataUrl,
    saveCustomClub,
    deleteCustomClub,
    exportCustomClub,
    importCustomClubFile,
    trainCustomPlayer,
    togglePlayerTraining,
    trainCustomPlayerAttr,
    respecCustomPlayer,
    onRosterPosChange,
    onSquadSlotChange,
    onRosterFieldInput,
    setClubEditorTab,
    setSquadSubTab,
    setSquadPosFilter,
    setSquadSort,
    selectRosterPlayer,
    setComparePlayer,
    jumpToPlayerInSquad,
    clubTacticsSetMode,
    clubTacticsToggleZoom,
    clubTacticsToggleLabels,
    clubTacticsToggleKickoffGuide,
    clubTacticsChangeFormation,
    clubTacticsClickSlot,
    clubTacticsClickBench,
    clubTacticsDragStart,
    clubTacticsDropOnSlot,
    clubTacticsDropOnBench,
    clubTacticsStartFreeDrag,
    clubTacticsSaveFormation,
    clubTacticsResetOrDeleteFormation,
    clubTacticsAutoBestXI,
    requestPlayerRename,
    getRenamePasses,
    refreshClubEditorView,
    refreshForLanguageChange,
    recordCustomClubMatch,
    recordCustomClubMilestone,
    clearPresetClubOverride,
    getCustomClubMeta,
    openHelpModal,
    closeHelpModal,
    switchHelpTab,
    openFeedbackModal,
    closeFeedbackModal,
    copyFeedbackReport,
    submitFeedbackReport,
    promptInstallPwa,
    closeInstallModal,
    toggleArenaControls,
    toggleArenaSystemMenu,
    closeArenaSystemMenu,
    toggleArenaPanel,
    applySavedArenaPanelState,
    applyPendingUpdate,
    showAppConfirm,
    showAppPrompt,
  };

  function refreshForLanguageChange() {
    try { refreshGameSelectors(); } catch (_) {}
    const edDlg = document.getElementById("modalClubEditor");
    if (edDlg && edDlg.open) {
      try { renderCustomClubList(); } catch (_) {}
      try { renderClubEditorEvoBar(); } catch (_) {}
      try { renderActiveClubEditorTab(); } catch (_) {}
      if (crestBuilderOpen) {
        try { renderCrestBuilder(); } catch (_) {}
      }
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
