/**
 * BotonGame - Arquitectura de Edición (Demo Gratuita vs Versión Completa / Steam)
 *
 * Cómo funciona:
 * - Por defecto en la web y en la build completa: edition = "full" (100% desbloqueado).
 * - En la Demo de Steam (o probando localmente con ?edition=demo): edition = "demo".
 * - Si el juego corre dentro de Steamworks (window.BotonSteam), respeta la licencia real.
 *
 * Distribución sugerida para Steam:
 * - DEMO GRATIS:
 *   • Partido Rápido (8 clubes destacados, IA Nv. 1–3, 1v1 local)
 *   • 2 mesas/estadios (Madera Clásica + Estadio Nocturno)
 *   • 6 Desafíos de muestra
 *   • Copa Eliminación Directa (8 equipos)
 *   • 3 partidos Online Ranked (15 min) por día
 * - VERSIÓN COMPLETA:
 *   • Los 48 clubes originales + Editor de Clubes con evolución y escudos
 *   • Los 8 estadios y mesas 3D con fricción propia
 *   • IA Nv. 4 y 5 con Memoria Táctica Adaptativa
 *   • Carrera 3 Ligas A/B/C + Copa Nacional (36 clubes) + Mundial 32 + Ligas
 *   • Los 28 Desafíos + 40 Logros + Multijugador Online ilimitado (Ranked ELO, Bo3 y Pro)
 */
window.BotonGame = window.BotonGame || {};

(function (BG) {
  "use strict";

  const DEMO_CLUBS = [
    "Mostar Velez",
    "World BC",
    "Marshall United",
    "Thunder",
    "Kawkab",
    "Los Baristas",
    "C.A. Cooper",
    "Bohemia Moravia",
  ];

  const DEMO_THEMES = new Set(["clasica", "nocturno"]);
  const DEMO_CHALLENGES = new Set([
    "bas_first_touch_power",
    "bas_goalkick_build",
    "fk_wall_classic",
    "sp_throwin_combo",
    "cl_counter_2v1",
    "pen_corner_shot",
  ]);
  const DEMO_FORMATS = new Set(["copa8"]);
  const DEMO_MAX_AI_LEVEL = 3;
  const DEMO_ONLINE_DAILY_LIMIT = 3;
  const DEMO_ONLINE_STORAGE_KEY = "botonfutbol_demo_online_daily_v1";
  const DLC_PREVIEW_STORAGE_KEY = "botonfutbol_dlc_preview_v1";

  const DLC_CATALOG = [
    {
      id: "club_manager",
      icon: "👑",
      name: "Club Manager / Supporter Pack",
      price: "USD 3.99",
      ready: true,
      badge: "Gestión & Progreso",
      desc: "Llevá la gestión de tus clubes al máximo sin alterar el balance competitivo.",
      features: [
        "Hasta 10 clubes personalizados (vs 2 base)",
        "Hasta 15 formaciones guardadas (vs 4 base)",
        "Renombre ilimitado de jugadores",
        "Respec de entrenamiento (recuperá y reasigná PE)",
        "Estudio de Camisetas en botones 3D + Escudos Pro",
        "⭐ Prestigio ×2 permanente en todos los modos",
      ],
    },
    {
      id: "pack_retro",
      icon: "📼",
      name: "Pack Retro '70/'80",
      price: "USD 1.99",
      ready: true,
      badge: "Estético 3D",
      bundleItems: ["finish_galalite", "net_retro_cream", "goal_ticker_tape"],
      desc: "Colección 100% estética vintage de fútbol de botones clásico.",
      features: [
        "Acabado de botones Galalita / Vidrio Vintage",
        "Red tejida crema de época",
        "Celebración de gol con papelitos retro",
        "Marco de escudo clásico de colección",
      ],
    },
    {
      id: "pack_final_copa",
      icon: "🏆",
      name: "Pack Noche de Final",
      price: "USD 1.99",
      ready: true,
      badge: "Estético 3D",
      bundleItems: ["finish_gold_mirror", "net_gala_gold", "goal_smoke_flares", "pfx_final_trophy"],
      desc: "Atmósfera de gran final internacional 100% estética.",
      features: [
        "Acabado Oro Espejo / Platino en tus botones",
        "Festejo de gol con humo/bengalas de tu club",
        "Copa 3D luminosa al borde de la cancha",
        "Red de gala dorada",
      ],
    },
  ];

  function loadPreviewDlcs() {
    try {
      const raw = localStorage.getItem(DLC_PREVIEW_STORAGE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr.filter((x) => typeof x === "string") : []);
    } catch (_) {
      return new Set();
    }
  }

  function savePreviewDlcs(set) {
    try {
      localStorage.setItem(DLC_PREVIEW_STORAGE_KEY, JSON.stringify(Array.from(set)));
    } catch (_) {}
  }

  function isSteamBuild() {
    return !!(window.BotonSteam && typeof window.BotonSteam.hasDlc === "function");
  }

  function getUrlDlcOverride() {
    try {
      const qs = new URLSearchParams(window.location.search);
      const val = (qs.get("dlc") || "").trim().toLowerCase();
      if (!val) return null;
      if (val === "all" || val === "1" || val === "true") return new Set(DLC_CATALOG.map((d) => d.id));
      if (val === "none" || val === "0" || val === "false") return new Set();
      return new Set(val.split(",").map((s) => s.trim()).filter(Boolean));
    } catch (_) {
      return null;
    }
  }

  function hasDlc(dlcId) {
    if (!dlcId) return false;
    const urlOv = getUrlDlcOverride();
    if (urlOv !== null) return urlOv.has(dlcId);
    if (isDemo()) return false;
    if (isSteamBuild()) {
      try { return !!window.BotonSteam.hasDlc(dlcId); } catch (_) { return false; }
    }
    return loadPreviewDlcs().has(dlcId);
  }

  function togglePreviewDlc(dlcId) {
    if (isSteamBuild()) return false;
    const set = loadPreviewDlcs();
    const next = !set.has(dlcId);
    if (next) set.add(dlcId);
    else set.delete(dlcId);
    savePreviewDlcs(set);
    return next;
  }

  function getMaxCustomClubs() {
    if (isDemo()) return 0;
    return hasDlc("club_manager") ? 10 : 2;
  }

  function getMaxCustomFormations() {
    if (isDemo()) return 2;
    return hasDlc("club_manager") ? 15 : 4;
  }

  function hasUnlimitedRename() {
    return hasDlc("club_manager");
  }

  function canRespecPlayer() {
    return hasDlc("club_manager");
  }

  function hasKitStudio() {
    return hasDlc("club_manager");
  }

  function getPrestigeMultiplier() {
    return hasDlc("club_manager") ? 2 : 1;
  }

  function openDlcPrompt(featureLabel, dlcId) {
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const dlc = DLC_CATALOG.find((d) => d.id === (dlcId || "club_manager")) || DLC_CATALOG[0];
    const label = featureLabel || dlc.name;
    if (typeof window.showToast === "function") {
      window.showToast(`👑 ${tr(label)} — ${tr("incluido en")} «${tr(dlc.name)}».`, "info");
    }
    const edDlg = document.getElementById("modalClubEditor");
    if (edDlg && edDlg.open && window.StandaloneApp && typeof window.StandaloneApp.closeClubEditor === "function") {
      window.StandaloneApp.closeClubEditor();
    }
    const lnDlg = document.getElementById("modalGameLineup");
    if (lnDlg && lnDlg.open && BG.UI && typeof BG.UI.closeLineupModal === "function") {
      BG.UI.closeLineupModal();
    }
    if (BG.UI && typeof BG.UI.openPrestigeShop === "function" && !document.body.classList.contains("match-active")) {
      BG.UI.openPrestigeShop("dlc");
    }
  }

  function todayDateKey() {
    const d = new Date();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${mm}-${dd}`;
  }

  function getDemoOnlineQuota() {
    const today = todayDateKey();
    let used = 0;
    try {
      const raw = localStorage.getItem(DEMO_ONLINE_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && parsed.date === today) {
        used = Math.max(0, Number(parsed.used) || 0);
      }
    } catch (_) {}
    return {
      date: today,
      used,
      limit: DEMO_ONLINE_DAILY_LIMIT,
      remaining: Math.max(0, DEMO_ONLINE_DAILY_LIMIT - used),
    };
  }

  function consumeDemoOnlineMatch() {
    if (!isDemo()) return;
    const q = getDemoOnlineQuota();
    try {
      localStorage.setItem(
        DEMO_ONLINE_STORAGE_KEY,
        JSON.stringify({ date: q.date, used: q.used + 1 })
      );
    } catch (_) {}
  }

  function canStartOnlineMatch(opts) {
    if (isFull()) return { ok: true };
    const o = opts || {};
    if (Number(o.seriesBestOf) === 3) {
      return { ok: false, reason: "Series Online al Mejor de 3 (Bo3)" };
    }
    if (o.proMode) {
      return { ok: false, reason: "Modo Pro Online (sin flecha)" };
    }
    const q = getDemoOnlineQuota();
    if (q.remaining <= 0) {
      return {
        ok: false,
        reason: `Cupo diario de Demo agotado (${q.used}/${q.limit} partidos online hoy)`,
      };
    }
    return { ok: true, quota: q };
  }

  function detectEdition() {
    // 1. Parámetro URL ?edition=demo o ?edition=full (ideal para probar ambos modos en 1 segundo)
    try {
      const qs = new URLSearchParams(window.location.search);
      const qEd = (qs.get("edition") || "").toLowerCase();
      if (qEd === "demo" || qEd === "full") return qEd;
    } catch (_) {}

    // 2. Bandera inyectada por el wrapper de escritorio / Electron / Steamworks
    if (window.BOTON_EDITION === "demo" || window.BOTON_EDITION === "full") {
      return window.BOTON_EDITION;
    }
    if (window.BotonSteam && typeof window.BotonSteam.getEdition === "function") {
      const sEd = window.BotonSteam.getEdition();
      if (sEd === "demo" || sEd === "full") return sEd;
    }

    // 3. Web pública (GitHub Pages) por defecto completa
    return "full";
  }

  let currentEdition = detectEdition();

  function getEdition() {
    return currentEdition;
  }

  function isDemo() {
    return currentEdition === "demo";
  }

  function isFull() {
    return !isDemo();
  }

  function isDesktopApp() {
    return !!(window.BOTON_DESKTOP || window.BotonSteam || window.pywebview);
  }

  function canUseTheme(themeId) {
    return isFull() || DEMO_THEMES.has(themeId);
  }

  function canUseChallenge(challengeId) {
    return isFull() || DEMO_CHALLENGES.has(challengeId);
  }

  function canUseFormat(formatId) {
    return isFull() || DEMO_FORMATS.has(formatId);
  }

  function canUseAiLevel(level) {
    return isFull() || Number(level) <= DEMO_MAX_AI_LEVEL;
  }

  function canUseClub(clubName) {
    return isFull() || DEMO_CLUBS.includes(clubName);
  }

  function canUseOnline() {
    // En la Demo Gratuita se habilitan hasta 3 partidos online amistosos por día
    return true;
  }

  function canUseClubEditor() {
    return isFull();
  }

  function getSteamStoreUrl() {
    return window.BOTON_STEAM_URL || "https://store.steampowered.com/";
  }

  function openUpgradePrompt(featureLabel) {
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const label = featureLabel || "esta función";
    const msg = tr(`⭐ "${label}" está disponible en la Versión Completa de BotónFútbol 3D (48 clubes, Carrera 3 Ligas + Copa Nacional, 8 estadios, 28 desafíos, 40 logros, IA Maestro, Editor de Clubes y Online ilimitado).`);
    if (typeof window.showToast === "function") {
      window.showToast(msg, "info");
    } else {
      alert(msg);
    }
    const dlg = document.getElementById("modalSteamUpgrade");
    if (dlg && typeof dlg.showModal === "function") {
      const reasonEl = document.getElementById("steamUpgradeReason");
      if (reasonEl) reasonEl.textContent = tr(`🔒 ${label} pertenece a la Versión Completa.`);
      if (!dlg.open) dlg.showModal();
    }
  }

  function closeUpgradePrompt() {
    const dlg = document.getElementById("modalSteamUpgrade");
    if (dlg && dlg.open) dlg.close();
  }

  function openSteamWishlist() {
    const url = getSteamStoreUrl();
    if (window.BotonSteam && typeof window.BotonSteam.openStorePage === "function") {
      window.BotonSteam.openStorePage();
      return;
    }
    if (window.pywebview && window.pywebview.api && typeof window.pywebview.api.open_external === "function") {
      window.pywebview.api.open_external(url);
      return;
    }
    window.open(url, "_blank", "noopener");
  }

  BG.Edition = {
    DEMO_CLUBS,
    DEMO_THEMES,
    DEMO_CHALLENGES,
    DEMO_FORMATS,
    DEMO_MAX_AI_LEVEL,
    DEMO_ONLINE_DAILY_LIMIT,
    DLC_CATALOG,
    getEdition,
    isDemo,
    isFull,
    isDesktopApp,
    isSteamBuild,
    hasDlc,
    togglePreviewDlc,
    getMaxCustomClubs,
    getMaxCustomFormations,
    hasUnlimitedRename,
    canRespecPlayer,
    hasKitStudio,
    getPrestigeMultiplier,
    openDlcPrompt,
    getDemoOnlineQuota,
    consumeDemoOnlineMatch,
    canStartOnlineMatch,
    canUseTheme,
    canUseChallenge,
    canUseFormat,
    canUseAiLevel,
    canUseClub,
    canUseOnline,
    canUseClubEditor,
    openUpgradePrompt,
    closeUpgradePrompt,
    openSteamWishlist,
  };
})(window.BotonGame);
