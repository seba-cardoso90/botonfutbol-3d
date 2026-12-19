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
    getEdition,
    isDemo,
    isFull,
    isDesktopApp,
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
