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
  const CUSTOM_CLUB_START_RATING = 60;
  const CUSTOM_CLUB_MAX_RATING = 93;
  // Servidor público de salas online 1v1 en tiempo real (Render, sin tocar datos privados)
  window.BOTON_ONLINE_API_BASE = window.BOTON_ONLINE_API_BASE || "https://botonapp.onrender.com";
  let baseClubs = [];
  let customClubs = [];
  let clubByLowerName = new Map();
  let editingCustomIdx = -1;
  let pendingCrestDataUrl = "";
  let pendingCrestConfig = null;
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
    const prog = window.BotonGame && window.BotonGame.Progression;
    if (!prog || typeof prog.getState !== "function") return false;
    const st = prog.getState();
    return Array.isArray(st && st.unlockedCosmetics) && st.unlockedCosmetics.includes(frameId);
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
    if (shapeSel) shapeSel.value = cfg.shape;
    if (patSel) patSel.value = cfg.pattern;
    if (c1In) c1In.value = sanitizeHex(cfg.color1, "#0284c7");
    if (c2In) c2In.value = sanitizeHex(cfg.color2, "#f8fafc");
    if (monoIn && document.activeElement !== monoIn) monoIn.value = cfg.monogram || "";
    if (iconSel) iconSel.value = cfg.icon;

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

  // v1.11.0: 4 Habilidades Entrenables (FIFA + referencia real entre paréntesis). SIEMPRE subir = mejorar.
  const PCF_ATTR_DEFS = [
    { key: "limado",    abbr: "PRE", name: "Precisión (Limado)",     tip: "Precisión (Limado): menor desvío angular al apuntar y tiro más estable." },
    { key: "pulido",    abbr: "DES", name: "Deslizamiento (Pulido)", tip: "Deslizamiento (Pulido): menos rozamiento, desliza más lejos y suave." },
    { key: "velocidad", abbr: "POT", name: "Potencia (Impulso)",     tip: "Potencia (Impulso): mayor velocidad de disparo y alcance." },
    { key: "dureza",    abbr: "IMP", name: "Impacto (Dureza)",       tip: "Impacto (Dureza): calidad del material, rebote limpio y pegada." },
  ];

  let lastUpgradedInfo = null;
  let trainingOpenIdx = -1;

  function ensurePlayerPhysicalAttrs(p) {
    if (!p || typeof p !== "object") return false;
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    const skillVals = PCF_ATTR_DEFS.map((d) => Number(p[d.key]));
    const skillsOk = PCF_ATTR_DEFS.every((d, idx) =>
      p[d.key] !== undefined && p[d.key] !== null && p[d.key] !== "" &&
      Number.isFinite(skillVals[idx]) && skillVals[idx] >= 1 && skillVals[idx] <= 20 &&
      Math.abs(skillVals[idx] - Math.round(skillVals[idx])) <= 0.001
    );
    const hasSchemaV2 = p.attrSchemaVer === 2;
    const isGk = isGkPos(p.posicion_actual);
    const molds = (attrMod && attrMod.BUTTON_MOLDS) || {};
    const cuts = (attrMod && attrMod.EDGE_CUTS) || {};
    const shapeOk = !!(p.molde && molds[p.molde] && p.corte && cuts[p.corte] && (!isGk || p.corte === "pared"));
    if (hasSchemaV2 && skillsOk && shapeOk) return false;

    const preservedOvr = Math.max(50, Math.min(CUSTOM_CLUB_MAX_RATING, Math.round(Number(p.puntaje) || CUSTOM_CLUB_START_RATING)));
    const posKey = attrMod && attrMod.normalizePos ? attrMod.normalizePos(p.posicion_actual) : "MC";

    if (attrMod && typeof attrMod.applyMoldAndCutToPlayer === "function") {
      const mId = (p.molde && molds[p.molde]) ? p.molde : attrMod.inferMoldFromAttrs(p, posKey);
      const cId = isGk ? "pared" : ((p.corte && cuts[p.corte]) ? p.corte : attrMod.inferCutFromAngle(p.angulo_borde, false));
      attrMod.applyMoldAndCutToPlayer(p, mId, cId);
    }

    if (!hasSchemaV2 || !skillsOk) {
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
    p.attrSchemaVer = 2;

    if (attrMod && typeof attrMod.calculateOfficialPlayerValue === "function") {
      const calcVal = attrMod.calculateOfficialPlayerValue(p, p.posicion_actual);
      if (Number.isFinite(calcVal)) {
        p.puntaje = Math.max(50, Math.min(CUSTOM_CLUB_MAX_RATING, Math.round(calcVal)));
      }
    }
    return true;
  }

  function upgradePlayerTowardOptimal(p, targetGain) {
    ensurePlayerPhysicalAttrs(p);
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    if (!attrMod || !attrMod.SKILL_WEIGHTS_BY_POS || typeof attrMod.calculateOfficialPlayerValue !== "function") {
      p.puntaje = Math.min(CUSTOM_CLUB_MAX_RATING, (Number(p.puntaje) || CUSTOM_CLUB_START_RATING) + (targetGain || 1));
      return [];
    }
    const posKey = attrMod.normalizePos(p.posicion_actual);
    const weights = attrMod.SKILL_WEIGHTS_BY_POS[posKey] || attrMod.SKILL_WEIGHTS_BY_POS.MC;
    const curRaw = attrMod.calculateOfficialPlayerValue(p, p.posicion_actual);
    const startVal = Number.isFinite(curRaw) ? curRaw : (Number(p.puntaje) || CUSTOM_CLUB_START_RATING);
    const targetVal = Math.min(CUSTOM_CLUB_MAX_RATING, Math.round(Number(p.puntaje) || startVal) + (targetGain || 1));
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
      CUSTOM_CLUB_MAX_RATING,
      Math.max(targetVal, Number.isFinite(finalVal) ? Math.round(finalVal) : targetVal)
    );
    return Object.keys(changed);
  }

  function getTrainingCost(rating) {
    const r = Math.round(Number(rating) || CUSTOM_CLUB_START_RATING);
    if (r >= CUSTOM_CLUB_MAX_RATING) return null;
    if (r < 65) return 3;
    if (r < 70) return 4;
    if (r < 75) return 6;
    if (r < 80) return 9;
    if (r < 84) return 13;
    if (r < 87) return 18;
    if (r < 90) return 25;
    return 35;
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
      if (club) club.nivel = CUSTOM_CLUB_START_RATING;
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
    const avg = Math.max(50, Math.min(CUSTOM_CLUB_MAX_RATING, Math.round(sum / Math.max(1, xi.length))));
    club.nivel = avg;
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
        const clamped = Math.max(50, Math.min(CUSTOM_CLUB_MAX_RATING, Math.round(curR)));
        if (clamped !== p.puntaje) { p.puntaje = clamped; mutated = true; }
      }
      if (!Number.isFinite(Number(p.careerGoals))) p.careerGoals = 0;
      if (!Number.isFinite(Number(p.goalsBank))) p.goalsBank = 0;
      if (!Number.isFinite(Number(p.careerCleanSheets))) p.careerCleanSheets = 0;
      if (!Number.isFinite(Number(p.csBank))) p.csBank = 0;
      if (ensurePlayerPhysicalAttrs(p)) mutated = true;
    });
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

  function saveCustomClubsToStorage() {
    try {
      localStorage.setItem(CUSTOM_CLUBS_KEY, JSON.stringify(customClubs));
    } catch (_) {
      window.showToast("No se pudo guardar en el almacenamiento local (espacio lleno).", "error");
    }
  }

  function rebuildClubIndex() {
    clubByLowerName.clear();
    const all = [...customClubs, ...baseClubs];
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
        entrenador: c.isCustom ? "Mi Club" : "",
        isCustom: !!c.isCustom,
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
    const ids = ["gameTeam1", "gameTeam2", "gameChampTeam", "gameOnlineHostTeam", "gameOnlineGuestTeam"];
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

      ids.forEach((id, idx) => {
        const sel = document.getElementById(id);
        if (!sel) return;
        sel.innerHTML = optsHtml;
        if (prevVals[id] && equipos.some((e) => e.nombre === prevVals[id])) {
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
    const bar = document.getElementById("clubEditorEvoBar");
    if (!bar) return;
    const club = editingCustomIdx >= 0 ? customClubs[editingCustomIdx] : null;
    if (!club) {
      bar.innerHTML = `
        <div class="club-evo-head">
          <strong>🌱 Nuevo Club en Desarrollo</strong>
          <span class="home-mode-pill is-gold">Arranca en Nv. ${CUSTOM_CLUB_START_RATING} (ideal Liga C)</span>
        </div>
        <div class="club-evo-sub">Guardalo para empezar a ganar 🏋️ Puntos de Entrenamiento (PE) y evolucionarlo hasta Nv. ${CUSTOM_CLUB_MAX_RATING}.</div>`;
      return;
    }
    const pct = Math.max(0, Math.min(100, Math.round(((club.nivel - 55) / (CUSTOM_CLUB_MAX_RATING - 55)) * 100)));
    bar.innerHTML = `
      <div class="club-evo-head">
        <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
          <strong style="color:#fde68a;">⭐ Nivel Global: ${club.nivel} / ${CUSTOM_CLUB_MAX_RATING}</strong>
          <span class="home-mode-pill is-green">🏋️ ${club.trainingPoints || 0} PE disponibles</span>
          <span style="font-size:0.71rem;color:#94a3b8;">${club.matchesPlayed || 0} PJ • ${club.wins || 0} PG</span>
        </div>
      </div>
      <div class="online-progress-track" style="height:5px;margin:0.28rem 0;"><div class="online-progress-fill" style="width:${pct}%;"></div></div>
      <div class="club-evo-sub">+1 PE por partido • +2 por victoria • +1 valla invicta • Costo y metas suben progresivamente con el nivel</div>`;
  }

  function renderCustomClubList() {
    const listEl = document.getElementById("customClubsList");
    if (!listEl) return;
    if (customClubs.length === 0) {
      listEl.innerHTML = `<div class="text-muted" style="font-size:0.78rem;padding:0.4rem;">Todavía no creaste clubes propios. Completá el formulario para agregar el primero.</div>`;
      return;
    }
    listEl.innerHTML = customClubs
      .map((c, idx) => {
        const badge = c.escudo
          ? `<img src="${escapeHtml(c.escudo)}" style="width:20px;height:20px;object-fit:contain;border-radius:4px;">`
          : "🛡️";
        const peTag = (c.trainingPoints || 0) > 0 ? `<span class="club-pe-mini">${c.trainingPoints} PE</span>` : "";
        return `
          <div class="club-list-item${idx === editingCustomIdx ? " active" : ""}" onclick="StandaloneApp.selectCustomClub(${idx})">
            <span style="display:flex;align-items:center;gap:0.4rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
              ${badge} <span>${escapeHtml(c.nombre)}</span>
            </span>
            <span style="display:flex;align-items:center;gap:0.3rem;flex-shrink:0;">
              ${peTag}
              <span style="font-size:0.7rem;color:#fde68a;font-weight:800;">Nv.${c.nivel || CUSTOM_CLUB_START_RATING}</span>
            </span>
          </div>
        `;
      })
      .join("");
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
    const val = Math.max(1, Math.min(5, 1 + ((Math.max(50, Math.min(CUSTOM_CLUB_MAX_RATING, rating)) - 50) / (CUSTOM_CLUB_MAX_RATING - 50)) * 4));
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
      const sum = arr.reduce((acc, p) => acc + Math.max(50, Math.min(CUSTOM_CLUB_MAX_RATING, Math.round(Number(p.puntaje) || CUSTOM_CLUB_START_RATING))), 0);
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
      const pct = Math.max(8, Math.min(100, Math.round(((ln.val - 45) / (CUSTOM_CLUB_MAX_RATING - 45)) * 100)));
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
      ? slotDescs.slice(0, 11).map((d) => ({ px: d.px, py: d.py, origPx: d.px, origPy: d.py }))
      : [
          { px: 8, py: 50, origPx: 8, origPy: 50 },
          { px: 25, py: 36, origPx: 25, origPy: 36 },
          { px: 25, py: 64, origPx: 25, origPy: 64 },
          { px: 28, py: 15, origPx: 28, origPy: 15 },
          { px: 28, py: 85, origPx: 28, origPy: 85 },
          { px: 50, py: 50, origPx: 50, origPy: 50 },
          { px: 52, py: 25, origPx: 52, origPy: 25 },
          { px: 52, py: 75, origPx: 52, origPy: 75 },
          { px: 76, py: 18, origPx: 76, origPy: 18 },
          { px: 80, py: 50, origPx: 80, origPy: 50 },
          { px: 76, py: 82, origPx: 76, origPy: 82 },
        ];
    const minDx = 9.5;
    const minDy = 17.0;
    for (let it = 0; it < 18; it++) {
      for (let i = 0; i < visPos.length; i++) {
        for (let j = i + 1; j < visPos.length; j++) {
          const a = visPos[i], b = visPos[j];
          const dx = b.px - a.px, dy = b.py - a.py;
          if (Math.abs(dx) < minDx && Math.abs(dy) < minDy) {
            if (Math.abs(b.origPx - a.origPx) < 7 || (Math.abs(dy) / minDy) >= (Math.abs(dx) / minDx)) {
              const push = (minDy - Math.abs(dy)) * 0.52;
              const sgn = dy >= 0 ? 1 : -1;
              if (i !== 0) a.py -= sgn * push;
              b.py += sgn * push;
            } else {
              const push = (minDx - Math.abs(dx)) * 0.5;
              const sgn = dx >= 0 ? 1 : -1;
              if (i !== 0) a.px -= sgn * push;
              b.px += sgn * push;
            }
          }
        }
      }
      for (let i = 0; i < visPos.length; i++) {
        if (i === 0) {
          visPos[i].px = Math.max(5, Math.min(10, visPos[i].origPx));
          visPos[i].py = Math.max(12, Math.min(88, visPos[i].origPy));
        } else {
          visPos[i].px += (visPos[i].origPx - visPos[i].px) * 0.14;
          visPos[i].px = Math.max(9, Math.min(95, visPos[i].px));
          visPos[i].py = Math.max(9, Math.min(90, visPos[i].py));
        }
      }
    }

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

  function renderRosterRows(roster) {
    const box = document.getElementById("clubEditorRosterRows");
    if (!box) return;
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const club = editingCustomIdx >= 0 ? customClubs[editingCustomIdx] : null;
    const pe = club ? (club.trainingPoints || 0) : 0;
    const positions = ["Arquero", "Defensa", "Lateral", "Volante", "Mediocampista", "Extremo", "Delantero"];
    const rows = roster && roster.length ? roster : DEFAULT_ROSTER_TEMPLATE.map((r, i) => {
      const dp = {
        numero_actual: r.num,
        nombre_completo: r.name,
        posicion_actual: r.pos,
        puntaje: starterInitialRating(i, r.pos),
        careerGoals: 0,
        careerCleanSheets: 0,
      };
      return ensurePlayerPhysicalAttrs(dp);
    });
    rows.forEach((p) => { ensurePlayerPhysicalAttrs(p); });

    const split = resolveClubStartersSplit(club, rows);

    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    const moldsMap = (attrMod && attrMod.BUTTON_MOLDS) || {};
    const cutsMap = (attrMod && attrMod.EDGE_CUTS) || {};
    const headCols = PCF_ATTR_DEFS.map(
      (d) => `<span class="pcf-th-attr" title="${escapeHtml(tr(d.tip || d.name))}">${escapeHtml(tr(d.abbr))}</span>`
    ).join("");
    const headerHtml = `<div class="pcf-table-head">
      <span class="pcf-th-num">#</span>
      <span class="pcf-th-name">${escapeHtml(tr("Jugador"))}</span>
      <span class="pcf-th-pos">${escapeHtml(tr("Pos."))}</span>
      ${headCols}
      <span class="pcf-th-attr" title="${escapeHtml(tr("Molde físico: afecta física 3D y OVR según posición (★ = ideal)"))}">${escapeHtml(tr("Molde"))}</span>
      <span class="pcf-th-attr" title="${escapeHtml(tr("Corte de borde: afecta elevación 3D y OVR según posición (★ = ideal)"))}">${escapeHtml(tr("Borde"))}</span>
      <span class="pcf-th-ovr">OVR</span>
      <span class="pcf-th-act">${escapeHtml(tr("Entrenar"))}</span>
    </div>`;

    const buildRowHtml = (entry) => {
      const p = entry.player;
      const i = entry.origIdx;
      const curPos = p.posicion_actual || "Volante";
      const lineCls = lineClassForPos(curPos);
      const analysis = analyzePlayerUpgrades(p);
      const opts = positions
        .map((pos) => `<option value="${pos}"${curPos === pos ? " selected" : ""}>${escapeHtml(tr(pos))}</option>`)
        .join("");
      const rat = Math.max(50, Math.min(CUSTOM_CLUB_MAX_RATING, Math.round(Number(p.puntaje) || starterInitialRating(i, curPos))));
      const cost = getTrainingCost(rat);
      const tierCls = rat >= 85 ? "is-gold" : rat >= 74 ? "is-blue" : "is-base";
      const statTip = isGkPos(curPos)
        ? `🧤 ${p.careerCleanSheets || 0} / ${p.csBank || 0}/${getCleanSheetsForAutoUpgrade(rat)}`
        : `⚽ ${p.careerGoals || 0} / ${p.goalsBank || 0}/${getGoalsForAutoUpgrade(rat)}`;
      const canOpenTraining = !!(club && cost !== null && pe >= cost && analysis.upgradeable.length > 0);
      const isTrainingOpen = canOpenTraining && trainingOpenIdx === i;

      let trainHtml = "";
      if (!club) {
        trainHtml = `<button type="button" class="btn-train-player pcf-train-btn" disabled>${escapeHtml(tr(`Nv.${rat}`))}</button>`;
      } else if (cost === null || analysis.upgradeable.length === 0) {
        trainHtml = `<button type="button" class="btn-train-player pcf-train-btn is-max" disabled>✓ MAX</button>`;
      } else if (isTrainingOpen) {
        trainHtml = `<button type="button" class="btn-train-player pcf-train-btn can-train" onclick="StandaloneApp.togglePlayerTraining(${i})" title="${escapeHtml(statTip)}">${escapeHtml(tr("✕ Cerrar"))}</button>`;
      } else {
        trainHtml = `<button type="button" class="btn-train-player pcf-train-btn ${canOpenTraining ? "can-train" : ""}" ${canOpenTraining ? "" : "disabled"} onclick="StandaloneApp.togglePlayerTraining(${i})" title="${escapeHtml(statTip)}">🏋️ ${cost} PE</button>`;
      }

      const cellsHtml = analysis.items.map((info) => {
        const valFmt = formatStatNum(info.cur);
        const nextFmt = formatStatNum(info.nextVal);
        const cls = info.cur >= 15 ? "is-opt" : info.cur >= 10 ? "is-mid" : "is-low";
        const boosted = lastUpgradedInfo && lastUpgradedInfo.idx === i && lastUpgradedInfo.keys.has(info.key) ? " is-boosted" : "";
        const pct = Math.max(5, Math.min(100, Math.round((info.cur / 20) * 100)));

        if (isTrainingOpen) {
          if (!info.canUpgrade) {
            const maxTip = `${tr(info.name)}: 20 (${tr("Máximo")})`;
            return `<div class="pcf-cell is-opt is-maxed" title="${escapeHtml(maxTip)}">
              <strong>20✓</strong>
              <span class="pcf-mini-bar"><i style="width:100%;"></i></span>
            </div>`;
          }
          const recCls = info.recommended ? " is-recommended" : "";
          const starHtml = info.recommended ? `<em class="pcf-stat-star">★</em>` : "";
          const recNote = info.recommended ? ` • ★ ${tr("Más conveniente para esta posición")}` : "";
          const tip = `${tr(info.name)}: ${valFmt} → ${nextFmt}/20${recNote}`;
          return `<button type="button" class="pcf-cell is-pickable ${cls}${recCls}${boosted}" onclick="StandaloneApp.trainCustomPlayerAttr(${i}, '${info.key}')" title="${escapeHtml(tip)}">
            <strong>${valFmt}→${nextFmt}${starHtml}</strong>
            <span class="pcf-mini-bar"><i style="width:${pct}%;"></i></span>
          </button>`;
        }

        const showRecStar = canOpenTraining && info.isTopRec;
        const starHtml = showRecStar ? `<em class="pcf-stat-star">★</em>` : "";
        const tip = showRecStar
          ? `${tr(info.tip || info.name)} • ${valFmt}/20 • ★ ${tr("Más conveniente para esta posición")}`
          : `${tr(info.tip || info.name)} • ${valFmt}/20`;
        return `<div class="pcf-cell ${cls}${showRecStar ? " is-recommended" : ""}${boosted}" title="${escapeHtml(tip)}">
          <strong>${valFmt}${starHtml}</strong>
          <span class="pcf-mini-bar"><i style="width:${pct}%;"></i></span>
        </div>`;
      }).join("");

      const isGkRow = isGkPos(curPos);
      const posKeyRow = attrMod && attrMod.normalizePos ? attrMod.normalizePos(curPos) : "MC";
      const moldDeltaMap = (attrMod && attrMod.MOLD_FIT_DELTA_BY_POS && attrMod.MOLD_FIT_DELTA_BY_POS[posKeyRow]) || {};
      const cutDeltaMap = (attrMod && attrMod.CUT_FIT_DELTA_BY_POS && attrMod.CUT_FIT_DELTA_BY_POS[posKeyRow]) || {};
      const fmtPhysOpt = (icon, labelTxt, delta) => {
        const d = Number.isFinite(delta) ? delta : 0;
        return d === 0 ? `${icon} ${labelTxt} ★` : `${icon} ${labelTxt} (${d})`;
      };
      const moldOptsHtml = Object.values(moldsMap).map((m) => {
        const d = Object.prototype.hasOwnProperty.call(moldDeltaMap, m.id) ? moldDeltaMap[m.id] : 0;
        return `<option value="${m.id}"${p.molde === m.id ? " selected" : ""} title="${escapeHtml(tr(m.desc))}">${escapeHtml(fmtPhysOpt(m.icon, tr(m.label), d))}</option>`;
      }).join("");
      const cutList = isGkRow ? [cutsMap.pared].filter(Boolean) : Object.values(cutsMap).filter((c) => c.id !== "pared");
      const cutOptsHtml = cutList.map((c) => {
        const d = Object.prototype.hasOwnProperty.call(cutDeltaMap, c.id) ? cutDeltaMap[c.id] : 0;
        return `<option value="${c.id}"${p.corte === c.id ? " selected" : ""} title="${escapeHtml(tr(c.desc))}">${escapeHtml(fmtPhysOpt(c.icon, tr(c.label), d))}</option>`;
      }).join("");
      const physHtml = `<select class="pcf-in-phys" data-field="molde" data-idx="${i}" onchange="StandaloneApp.onRosterMoldChange(${i}, this.value)" title="${escapeHtml(tr("Molde físico (tamaño/altura/peso) — afecta física 3D y OVR según posición"))}">${moldOptsHtml}</select>`
        + `<select class="pcf-in-phys" data-field="corte" data-idx="${i}" onchange="StandaloneApp.onRosterCutChange(${i}, this.value)"${isGkRow ? " disabled" : ""} title="${escapeHtml(tr(isGkRow ? "El arquero usa pared vertical 0°" : "Corte de borde (elevación de tiro) — afecta física 3D y OVR según posición"))}">${cutOptsHtml}</select>`;

      const hintHtml = isTrainingOpen
        ? `<div class="pcf-train-hint pcf-row-hint">${escapeHtml(tr(`🎯 Elegí qué atributo mejorar (${cost} PE) • ★ = Más conveniente para ${curPos}`))}</div>`
        : "";

      return `<div class="pcf-row ${lineCls}${isTrainingOpen ? " is-training-open" : ""}" data-pcard-idx="${i}">
        <input type="text" class="pcf-in-num" data-field="num" data-idx="${i}" value="${escapeHtml(p.numero_actual || String(i + 1))}" maxlength="3" aria-label="#">
        <input type="text" class="pcf-in-name" data-field="name" data-idx="${i}" value="${escapeHtml(p.nombre_completo || "")}" maxlength="30" placeholder="${escapeHtml(tr("Nombre del jugador"))}">
        <select class="pcf-in-pos" data-field="pos" data-idx="${i}" onchange="StandaloneApp.onRosterPosChange(${i}, this.value)">${opts}</select>
        ${cellsHtml}
        ${physHtml}
        <span class="club-rating-badge pcf-ovr-pill ${tierCls}" title="${escapeHtml(statTip)}">${rat}</span>
        ${trainHtml}
      </div>${hintHtml}`;
    };

    const startersHtml = `<div class="pcf-section-divider is-starters"><span>⚽ ${escapeHtml(tr("TITULARES"))} (${split.starterEntries.length})</span></div>`
      + split.starterEntries.map(buildRowHtml).join("");
    const benchHtml = split.benchEntries.length
      ? `<div class="pcf-section-divider is-bench"><span>🪑 ${escapeHtml(tr("SUPLENTES"))} (${split.benchEntries.length})</span></div>`
        + split.benchEntries.map(buildRowHtml).join("")
      : "";
    const reservesHtml = split.reserveEntries && split.reserveEntries.length
      ? `<div class="pcf-section-divider is-reserves"><span>📋 ${escapeHtml(tr("NO CONVOCADOS"))} (${split.reserveEntries.length})</span></div>`
        + split.reserveEntries.map(buildRowHtml).join("")
      : "";

    box.innerHTML = `<div class="pcf-table-inner">${headerHtml}${startersHtml}${benchHtml}${reservesHtml}</div>`;
    renderClubSummarySidebar(club, rows, split);
  }

  function syncPlayerOvrAfterPhysChange(club, p) {
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    if (attrMod && typeof attrMod.calculateOfficialPlayerValue === "function") {
      const calcV = attrMod.calculateOfficialPlayerValue(p, p.posicion_actual);
      if (Number.isFinite(calcV)) {
        p.puntaje = Math.max(50, Math.min(CUSTOM_CLUB_MAX_RATING, Math.round(calcV)));
      }
    }
    if (club) {
      recomputeClubRating(club);
      renderClubEditorEvoBar();
      renderRosterRows(club.jugadores || []);
    }
  }

  function onRosterMoldChange(playerIdx, moldId) {
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    const club = editingCustomIdx >= 0 ? customClubs[editingCustomIdx] : null;
    const p = (club && club.jugadores && club.jugadores[playerIdx]) ? club.jugadores[playerIdx] : null;
    if (!p || !attrMod || typeof attrMod.applyMoldAndCutToPlayer !== "function") return;
    attrMod.applyMoldAndCutToPlayer(p, moldId, p.corte);
    syncPlayerOvrAfterPhysChange(club, p);
  }

  function onRosterCutChange(playerIdx, cutId) {
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    const club = editingCustomIdx >= 0 ? customClubs[editingCustomIdx] : null;
    const p = (club && club.jugadores && club.jugadores[playerIdx]) ? club.jugadores[playerIdx] : null;
    if (!p || !attrMod || typeof attrMod.applyMoldAndCutToPlayer !== "function") return;
    attrMod.applyMoldAndCutToPlayer(p, p.molde, cutId);
    syncPlayerOvrAfterPhysChange(club, p);
  }

  function onRosterPosChange(playerIdx, newPos) {
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    const row = document.querySelector(`.pcf-row[data-pcard-idx="${playerIdx}"]`);
    if (!row || !attrMod) return;
    const club = editingCustomIdx >= 0 ? customClubs[editingCustomIdx] : null;
    const p = (club && club.jugadores && club.jugadores[playerIdx]) ? club.jugadores[playerIdx] : null;
    if (!p) return;
    p.posicion_actual = newPos;
    const newPosKey = attrMod.normalizePos(newPos);
    const isGkNew = newPosKey === "GK";
    if (typeof attrMod.applyMoldAndCutToPlayer === "function") {
      const nextCut = isGkNew
        ? "pared"
        : (p.corte && p.corte !== "pared" ? p.corte : (attrMod.DEFAULT_CUT_BY_POS[newPosKey] || "medio"));
      attrMod.applyMoldAndCutToPlayer(p, p.molde, nextCut);
    }
    ensurePlayerPhysicalAttrs(p);
    row.classList.remove("is-line-gk", "is-line-def", "is-line-mid", "is-line-fwd");
    row.classList.add(lineClassForPos(newPos));

    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const fmtPhysOptPos = (icon, labelTxt, delta) => {
      const d = Number.isFinite(delta) ? delta : 0;
      return d === 0 ? `${icon} ${labelTxt} ★` : `${icon} ${labelTxt} (${d})`;
    };
    const moldSel = row.querySelector('[data-field="molde"]');
    if (moldSel && attrMod.BUTTON_MOLDS) {
      const mMap = (attrMod.MOLD_FIT_DELTA_BY_POS && attrMod.MOLD_FIT_DELTA_BY_POS[newPosKey]) || {};
      moldSel.innerHTML = Object.values(attrMod.BUTTON_MOLDS).map((m) => {
        const d = Object.prototype.hasOwnProperty.call(mMap, m.id) ? mMap[m.id] : 0;
        return `<option value="${m.id}"${p.molde === m.id ? " selected" : ""} title="${escapeHtml(tr(m.desc))}">${escapeHtml(fmtPhysOptPos(m.icon, tr(m.label), d))}</option>`;
      }).join("");
    }
    const cutSel = row.querySelector('[data-field="corte"]');
    if (cutSel && attrMod.EDGE_CUTS) {
      const cMap = (attrMod.CUT_FIT_DELTA_BY_POS && attrMod.CUT_FIT_DELTA_BY_POS[newPosKey]) || {};
      const cutList = isGkNew ? [attrMod.EDGE_CUTS.pared] : Object.values(attrMod.EDGE_CUTS).filter((c) => c.id !== "pared");
      cutSel.innerHTML = cutList.map((c) => {
        const d = Object.prototype.hasOwnProperty.call(cMap, c.id) ? cMap[c.id] : 0;
        return `<option value="${c.id}"${p.corte === c.id ? " selected" : ""} title="${escapeHtml(tr(c.desc))}">${escapeHtml(fmtPhysOptPos(c.icon, tr(c.label), d))}</option>`;
      }).join("");
      cutSel.disabled = isGkNew;
    }

    const cells = row.querySelectorAll(".pcf-cell");
    PCF_ATTR_DEFS.forEach((d, idx) => {
      const cell = cells[idx];
      if (!cell) return;
      const numV = Math.max(1, Math.min(20, Math.round(Number(p[d.key]) || 10)));
      const valFmt = formatStatNum(numV);
      cell.classList.remove("is-opt", "is-mid", "is-low");
      cell.classList.add(numV >= 15 ? "is-opt" : numV >= 10 ? "is-mid" : "is-low");
      const strong = cell.querySelector("strong");
      if (strong) strong.textContent = valFmt;
      const barI = cell.querySelector(".pcf-mini-bar > i");
      if (barI) barI.style.width = `${Math.max(5, Math.min(100, Math.round((numV / 20) * 100)))}%`;
      cell.title = `${tr(d.tip || d.name)} • ${valFmt}/20`;
    });
    const badge = row.querySelector(".club-rating-badge");
    if (badge && typeof attrMod.calculateOfficialPlayerValue === "function") {
      const calcV = attrMod.calculateOfficialPlayerValue(p, newPos);
      if (Number.isFinite(calcV)) {
        const rat = Math.max(50, Math.min(CUSTOM_CLUB_MAX_RATING, Math.round(calcV)));
        p.puntaje = rat;
        badge.textContent = String(rat);
        badge.className = `club-rating-badge pcf-ovr-pill ${rat >= 85 ? "is-gold" : rat >= 74 ? "is-blue" : "is-base"}`;
      }
    }
    renderClubSummarySidebar(club, club.jugadores || []);
  }

  function refreshClubEditorView() {
    const dlg = document.getElementById("modalClubEditor");
    if (!dlg || !dlg.open) return;
    const club = editingCustomIdx >= 0 ? customClubs[editingCustomIdx] : null;
    if (club) {
      renderClubEditorEvoBar();
      renderRosterRows(club.jugadores || []);
      renderCustomClubList();
    }
  }

  function updateCrestPreview() {
    const prev = document.getElementById("clubEditorCrestPreview");
    if (!prev) return;
    if (pendingCrestDataUrl) {
      prev.innerHTML = `<img src="${escapeHtml(pendingCrestDataUrl)}" style="width:42px;height:42px;object-fit:contain;border-radius:6px;">`;
    } else {
      prev.textContent = "🛡️";
    }
  }

  function startNewCustomClub() {
    editingCustomIdx = -1;
    lastUpgradedInfo = null;
    trainingOpenIdx = -1;
    pendingCrestDataUrl = "";
    pendingCrestConfig = defaultCrestConfig("FC");
    crestUploadedCustom = false;
    const nameIn = document.getElementById("clubEditorName");
    if (nameIn) nameIn.value = "";
    const delBtn = document.getElementById("btnDeleteCustomClub");
    if (delBtn) delBtn.classList.add("hidden");
    updateCrestPreview();
    renderCrestBuilder();
    renderClubEditorEvoBar();
    renderRosterRows(null);
    renderCustomClubList();
  }

  function selectCustomClub(idx) {
    const c = customClubs[idx];
    if (!c) return;
    editingCustomIdx = idx;
    lastUpgradedInfo = null;
    trainingOpenIdx = -1;
    pendingCrestDataUrl = c.escudo || "";
    pendingCrestConfig = c.crestConfig ? Object.assign({}, c.crestConfig) : defaultCrestConfig(c.nombre);
    crestUploadedCustom = !!(c.escudo && !String(c.escudo).startsWith("data:image/svg+xml"));
    const nameIn = document.getElementById("clubEditorName");
    if (nameIn) nameIn.value = c.nombre || "";
    const delBtn = document.getElementById("btnDeleteCustomClub");
    if (delBtn) delBtn.classList.remove("hidden");
    updateCrestPreview();
    renderCrestBuilder();
    renderClubEditorEvoBar();
    renderRosterRows(c.jugadores || []);
    renderCustomClubList();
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
    const nameIn = document.getElementById("clubEditorName");
    const clubName = String((nameIn && nameIn.value) || "").trim();
    if (clubName.length < 2) {
      window.showToast("Ingresá un nombre de club (mínimo 2 letras).", "warning");
      return;
    }

    const existingClub = (editingCustomIdx >= 0 && customClubs[editingCustomIdx])
      ? customClubs[editingCustomIdx]
      : customClubs.find((c) => normKey(c.nombre) === normKey(clubName)) || null;
    const prevClubName = existingClub ? String(existingClub.nombre || "") : "";
    const prevRoster = existingClub && Array.isArray(existingClub.jugadores) ? existingClub.jugadores : [];

    const box = document.getElementById("clubEditorRosterRows");
    const rowNodes = box ? Array.from(box.querySelectorAll(".pcf-row[data-pcard-idx]")) : [];
    rowNodes.sort((a, b) => Number(a.getAttribute("data-pcard-idx")) - Number(b.getAttribute("data-pcard-idx")));
    const roster = [];
    for (let k = 0; k < rowNodes.length; k++) {
      const rowNode = rowNodes[k];
      const origIdx = Number(rowNode.getAttribute("data-pcard-idx"));
      const numEl = rowNode.querySelector('[data-field="num"]');
      const nameEl = rowNode.querySelector('[data-field="name"]');
      const posEl = rowNode.querySelector('[data-field="pos"]');
      const pName = String((nameEl && nameEl.value) || "").trim();
      if (!pName) continue;
      const pPos = (posEl && posEl.value) || "Volante";
      const prevP = prevRoster[origIdx] || prevRoster.find((rp) => normKey(rp.nombre_completo) === normKey(pName)) || null;
      const pRec = {
        nombre_completo: pName,
        club_actual: clubName,
        numero_actual: String((numEl && numEl.value) || origIdx + 1).trim(),
        posicion_actual: pPos,
        foto: (prevP && prevP.foto) || "",
        puntaje: prevP && Number.isFinite(Number(prevP.puntaje)) ? Number(prevP.puntaje) : starterInitialRating(origIdx, pPos),
        careerGoals: prevP ? (Number(prevP.careerGoals) || 0) : 0,
        goalsBank: prevP ? (Number(prevP.goalsBank) || 0) : 0,
        careerCleanSheets: prevP ? (Number(prevP.careerCleanSheets) || 0) : 0,
        csBank: prevP ? (Number(prevP.csBank) || 0) : 0,
      };
      const moldEl = rowNode.querySelector('[data-field="molde"]');
      const cutEl = rowNode.querySelector('[data-field="corte"]');
      if (prevP) {
        PCF_ATTR_DEFS.forEach((d) => {
          const v = Number(prevP[d.key]);
          if (Number.isFinite(v)) pRec[d.key] = v;
        });
        if (prevP.attrSchemaVer === 2) pRec.attrSchemaVer = 2;
        if (prevP.molde) pRec.molde = prevP.molde;
        if (prevP.corte) pRec.corte = prevP.corte;
      }
      const chosenMold = (moldEl && moldEl.value) || pRec.molde;
      const chosenCut = (cutEl && cutEl.value) || pRec.corte;
      const attrModSave = window.BotonGame && window.BotonGame.Attributes;
      if (attrModSave && typeof attrModSave.applyMoldAndCutToPlayer === "function" && (chosenMold || chosenCut)) {
        attrModSave.applyMoldAndCutToPlayer(pRec, chosenMold, chosenCut);
      }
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
      apodo: "Club Personalizado",
      isCustom: true,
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
      } else if (typeof window.BotonGame.UI.renderHomeHub === "function") {
        window.BotonGame.UI.renderHomeHub();
      }
    }
    renderClubEditorEvoBar();
    renderRosterRows(record.jugadores);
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
    const club = editingCustomIdx >= 0 ? customClubs[editingCustomIdx] : null;
    if (!club) {
      window.showToast("Primero guardá el club para empezar a entrenarlo.", "info");
      return;
    }
    normalizeCustomClub(club);
    const p = club.jugadores && club.jugadores[playerIdx];
    if (!p) return;
    const cost = getTrainingCost(p.puntaje);
    const analysis = analyzePlayerUpgrades(p);
    if (cost === null || analysis.upgradeable.length === 0) {
      window.showToast(`🏆 ${p.nombre_completo} ya alcanzó el nivel máximo (${CUSTOM_CLUB_MAX_RATING}).`, "info");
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
    const club = editingCustomIdx >= 0 ? customClubs[editingCustomIdx] : null;
    if (!club) {
      window.showToast("Primero guardá el club para empezar a entrenarlo.", "info");
      return;
    }
    normalizeCustomClub(club);
    const p = club.jugadores && club.jugadores[playerIdx];
    if (!p) return;
    const cost = getTrainingCost(p.puntaje);
    if (cost === null) {
      window.showToast(`🏆 ${p.nombre_completo} ya alcanzó el nivel máximo (${CUSTOM_CLUB_MAX_RATING}).`, "info");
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

    club.trainingPoints -= cost;
    p[attrKey] = info.nextVal;
    const attrMod = window.BotonGame && window.BotonGame.Attributes;
    if (attrMod && typeof attrMod.calculateOfficialPlayerValue === "function") {
      const calcV = attrMod.calculateOfficialPlayerValue(p, p.posicion_actual);
      if (Number.isFinite(calcV)) {
        p.puntaje = Math.max(50, Math.min(CUSTOM_CLUB_MAX_RATING, Math.round(calcV)));
      }
    }
    lastUpgradedInfo = { idx: playerIdx, keys: new Set([attrKey]) };
    recomputeClubRating(club);
    saveCustomClubsToStorage();
    rebuildClubIndex();
    refreshGameSelectors();
    if (window.BotonGame && window.BotonGame.UI && typeof window.BotonGame.UI.renderHomeHub === "function") {
      window.BotonGame.UI.renderHomeHub();
    }

    const nextCost = getTrainingCost(p.puntaje);
    const nextAnalysis = analyzePlayerUpgrades(p);
    if (nextCost !== null && (club.trainingPoints || 0) >= nextCost && nextAnalysis.upgradeable.length > 0) {
      trainingOpenIdx = playerIdx;
    } else {
      trainingOpenIdx = -1;
    }

    renderClubEditorEvoBar();
    renderRosterRows(club.jugadores);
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

  function recordCustomClubMatch({ teamName, won, cleanSheet, scorerEntries, gkName }) {
    const key = normKey(teamName);
    const club = customClubs.find((c) => normKey(c.nombre) === key);
    if (!club) return null;
    normalizeCustomClub(club);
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
        while (player.goalsBank >= needGoals && player.puntaje < CUSTOM_CLUB_MAX_RATING) {
          player.goalsBank -= needGoals;
          upgradePlayerTowardOptimal(player, 1);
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
        while (gk.csBank >= needCs && gk.puntaje < CUSTOM_CLUB_MAX_RATING) {
          gk.csBank -= needCs;
          upgradePlayerTowardOptimal(gk, 1);
          levelUps.push({ name: gk.nombre_completo, newRating: gk.puntaje, reason: `${needCs} vallas invictas` });
          needCs = getCleanSheetsForAutoUpgrade(gk.puntaje);
        }
      }
    }

    recomputeClubRating(club);
    saveCustomClubsToStorage();
    rebuildClubIndex();
    refreshGameSelectors();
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
    const club = customClubs.find((c) => normKey(c.nombre) === key);
    if (!club) return null;
    normalizeCustomClub(club);
    const peGained = kind === "title" ? 12 : 8;
    club.trainingPoints = (club.trainingPoints || 0) + peGained;
    if (kind === "title") club.titles = (club.titles || 0) + 1;
    else club.promotions = (club.promotions || 0) + 1;
    saveCustomClubsToStorage();
    rebuildClubIndex();
    return { clubName: club.nombre, peGained, totalPe: club.trainingPoints };
  }

  function getCustomClubMeta(teamName) {
    const key = normKey(teamName);
    const idx = customClubs.findIndex((c) => normKey(c.nombre) === key);
    if (idx < 0) return null;
    const c = customClubs[idx];
    normalizeCustomClub(c);
    return {
      idx,
      nombre: c.nombre,
      nivel: c.nivel,
      trainingPoints: c.trainingPoints || 0,
      matchesPlayed: c.matchesPlayed || 0,
      wins: c.wins || 0,
    };
  }

  function openClubEditorFor(teamName) {
    const meta = getCustomClubMeta(teamName);
    if (meta) editingCustomIdx = meta.idx;
    openClubEditor();
  }

  function deleteCustomClub() {
    if (editingCustomIdx < 0 || !customClubs[editingCustomIdx]) return;
    trainingOpenIdx = -1;
    const removed = customClubs.splice(editingCustomIdx, 1)[0];
    saveCustomClubsToStorage();
    rebuildClubIndex();
    refreshGameSelectors();
    startNewCustomClub();
    window.showToast(`🗑️ Club "${removed.nombre}" eliminado.`, "info");
  }

  function openClubLineup() {
    saveCustomClub();
    const club = editingCustomIdx >= 0 ? customClubs[editingCustomIdx] : null;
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
    const dlg = document.getElementById("modalClubEditor");
    if (!dlg) return;
    if (customClubs.length > 0 && editingCustomIdx < 0) {
      selectCustomClub(0);
    } else if (customClubs.length === 0) {
      startNewCustomClub();
    } else {
      selectCustomClub(editingCustomIdx);
    }
    dlg.showModal();
  }

  function closeClubEditor() {
    lastUpgradedInfo = null;
    trainingOpenIdx = -1;
    document.getElementById("modalClubEditor")?.close();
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
      `Versión: 1.11.1`,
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
          version: "1.11.1",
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

  function toggleArenaControls() {
    const wrap = document.getElementById("gameArenaWrap");
    if (!wrap) return;
    wrap.classList.toggle("controls-open");
    if (window.BotonGame && window.BotonGame.Renderer3D && window.BotonGame.Renderer3D.markLayoutDirty) {
      window.BotonGame.Renderer3D.markLayoutDirty();
    }
  }

  function showUpdateBanner(worker) {
    waitingServiceWorker = worker || waitingServiceWorker;
    const banner = document.getElementById("pwaUpdateBanner");
    if (banner) banner.classList.remove("hidden");
  }

  function applyPendingUpdate() {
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
      if (swReloading) return;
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
    try {
      const res = await nativeFetch("data/clubs.json?v=1.9.18");
      if (res.ok) {
        const json = await res.json();
        baseClubs = Array.isArray(json.clubs) ? json.clubs : [];
      }
    } catch (err) {
      console.error("[Standalone] Error cargando data/clubs.json:", err);
      window.showToast("Abrí el juego desde un servidor local (probar_local.bat) o GitHub Pages.", "error");
    }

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
    selectCustomClub,
    onCustomCrestFile,
    toggleCrestBuilder,
    onCrestFieldChange,
    applyCrestColors,
    selectCrestFrame,
    buildCrestSvgDataUrl,
    saveCustomClub,
    deleteCustomClub,
    trainCustomPlayer,
    togglePlayerTraining,
    trainCustomPlayerAttr,
    onRosterPosChange,
    onRosterMoldChange,
    onRosterCutChange,
    refreshClubEditorView,
    recordCustomClubMatch,
    recordCustomClubMilestone,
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
    applyPendingUpdate,
  };

  document.addEventListener("DOMContentLoaded", init);
})();
