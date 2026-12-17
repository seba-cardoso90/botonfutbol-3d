/**
 * BotonGame - Progresión Unificada Offline + Online (v1.9.0)
 * - Prestigio unificado (⭐) válido en Carrera, Desafíos, Partido Rápido y Online
 * - Nivel acumulativo de Entrenador (Nv. 1 -> 50, XP que nunca desciende)
 * - Actividad diaria suave: 1 Misión Diaria rotativa + Constancia Semanal (3 y 5 días distintos, sin castigar días ausentes)
 * - Catálogo cosmético ampliado (6 Pelotas 3D, 4 Estelas de Vuelo 3D, 8 Títulos, 3 Mesas Especiales)
 * - Funciona 100% offline y se sincroniza automáticamente con el servidor Online cuando hay conexión
 */
window.BotonGame = window.BotonGame || {};

(function (BG) {
  "use strict";

  const STORAGE_KEY = "botonfutbol_progression_v1";
  const OFFLINE_DAILY_PRESTIGE_CAP = 120;
  const DEFAULT_UNLOCKED = ["ball_classic", "trail_classic", "title_none"];

  const COSMETICS_CATALOG = [
    // Pelotas 3D (6)
    { id: "ball_classic",  kind: "ball",  name: "Pelota Clásica",      shortName: "Clásica",   icon: "⚽", cost: 0,   desc: "Diseño clásico oficial de mesa." },
    { id: "ball_neon",     kind: "ball",  name: "Flúor Invernal",      shortName: "Flúor",     icon: "🟢", cost: 60,  desc: "Alta visibilidad amarillo-verde flúor." },
    { id: "ball_ice",      kind: "ball",  name: "Cristal Ártico",      shortName: "Ártico",    icon: "❄️", cost: 85,  desc: "Acabado azul glaciar con brillo helado." },
    { id: "ball_retro",    kind: "ball",  name: "Cuero Retro '70",     shortName: "Retro '70", icon: "🟤", cost: 100, desc: "Estilo tiento clásico de cuero marrón." },
    { id: "ball_gold",     kind: "ball",  name: "Dorada de Campeón",   shortName: "Dorada",    icon: "🟡", cost: 180, desc: "Acabado oro metálico (o gratis al alcanzar Oro).", freeAtDiv: "gold" },
    { id: "ball_obsidian", kind: "ball",  name: "Obsidiana & Oro",     shortName: "Obsidiana", icon: "🖤", cost: 240, desc: "Edición lujo negro brillante con aro dorado." },
    // Estelas 3D de Pelota en Vuelo (4)
    { id: "trail_classic", kind: "trail", name: "Estela Clásica",        icon: "✨", cost: 0,   desc: "Trazo luminoso blanco estándar en tiros elevados." },
    { id: "trail_cyan",    kind: "trail", name: "Estela Celeste Neón",   icon: "⚡", cost: 70,  desc: "Estela eléctrica cian de alta visibilidad." },
    { id: "trail_gold",    kind: "trail", name: "Estela Dorada",         icon: "🌟", cost: 130, desc: "Destello dorado de campeonato al volar." },
    { id: "trail_fire",    kind: "trail", name: "Estela Fuego Volcánico",icon: "🔥", cost: 190, desc: "Estela naranja incandescente para bombazos." },
    // Títulos junto al apodo (8)
    { id: "title_none",         kind: "title", name: "Sin título",       icon: "—",  cost: 0,   label: "",                   desc: "Mostrar solo tu apodo." },
    { id: "title_sniper",       kind: "title", name: "El Francotirador", icon: "🎯", cost: 50,  label: "🎯 Francotirador",   desc: "Especialista en remates de precisión." },
    { id: "title_constant",     kind: "title", name: "El Constante",     icon: "📅", cost: 60,  label: "📅 El Constante",    desc: "Siempre firme en la mesa semana tras semana." },
    { id: "title_wall",         kind: "title", name: "Muro de Hierro",   icon: "🧱", cost: 80,  label: "🧱 Muro de Hierro",  desc: "Impasable defendiendo el arco." },
    { id: "title_scorer",       kind: "title", name: "Pichichi de Mesa", icon: "⚽", cost: 90,  label: "⚽ Pichichi",        desc: "Olfato goleador infalible en cada partido." },
    { id: "title_giant_slayer", kind: "title", name: "Cazagigantes",     icon: "⚔️", cost: 120, label: "⚔️ Cazagigantes",    desc: "Temido por los líderes del ranking." },
    { id: "title_tactician",    kind: "title", name: "El Estratega",     icon: "🧠", cost: 140, label: "🧠 Estratega",       desc: "Juego limpio, precisión y lectura táctica." },
    { id: "title_champion",     kind: "title", name: "Maestro del Botón",icon: "👑", cost: 200, label: "👑 Maestro del Botón",desc: "Emblema supremo de la mesa 3D." },
    // Mesas especiales desbloqueables (3)
    { id: "theme_callejera",  kind: "theme", name: "Cancha Callejera",     icon: "🌆", cost: 110, themeId: "callejera",  desc: "Concreto urbano con líneas neón vibrantes y juego ágil." },
    { id: "theme_campeones",  kind: "theme", name: "Salón de Campeones",   icon: "🏟️", cost: 150, themeId: "campeones",  desc: "Mesa exclusiva negro y oro de gala para torneos." },
    { id: "theme_final_copa", kind: "theme", name: "Estadio Final de Copa",icon: "🏆", cost: 220, themeId: "final_copa", desc: "Estadio monumental de gala con marco carmesí y oro." },
  ];
  const COSMETICS_BY_ID = new Map(COSMETICS_CATALOG.map((c) => [c.id, c]));

  const DAILY_MISSION_POOL = [
    { id: "d_play_1",  icon: "⚽", title: "Partido del Día",    desc: "Completá 1 partido hoy (en cualquier modo)", metric: "matches", target: 1, prestige: 15, xp: 35 },
    { id: "d_goals_2", icon: "🎯", title: "Afinar Puntería",    desc: "Convertí 2 goles hoy (en cualquier modo)",   metric: "goals",   target: 2, prestige: 15, xp: 40 },
    { id: "d_win_1",   icon: "🏆", title: "Victoria del Día",   desc: "Ganá 1 partido hoy (IA, Torneo u Online)",   metric: "wins",    target: 1, prestige: 20, xp: 45 },
    { id: "d_clean_1", icon: "🧤", title: "Arco en Cero Hoy",   desc: "Completá 1 partido hoy o superá 1 desafío",  metric: "activity",target: 1, prestige: 15, xp: 35 },
  ];

  function todayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function currentIsoWeekId() {
    const d = new Date();
    const tmp = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dayNum = tmp.getUTCDay() || 7;
    tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((tmp - yearStart) / 86400000) + 1) / 7);
    return `${tmp.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
  }

  function pickDailyMissionDef(dayKey) {
    let hash = 0;
    for (let i = 0; i < dayKey.length; i++) hash = (hash * 31 + dayKey.charCodeAt(i)) >>> 0;
    return DAILY_MISSION_POOL[hash % DAILY_MISSION_POOL.length];
  }

  function computeLevelInfo(totalXp) {
    let xp = Math.max(0, Math.floor(Number(totalXp) || 0));
    let level = 1;
    let rem = xp;
    while (level < 50) {
      const need = 80 + (level - 1) * 45;
      if (rem < need) {
        return { level, xp, inLevelXp: rem, nextLevelXp: need, pct: Math.min(100, Math.round((rem / need) * 100)) };
      }
      rem -= need;
      level++;
    }
    return { level: 50, xp, inLevelXp: 0, nextLevelXp: 0, pct: 100 };
  }

  function defaultState() {
    const day = todayStr();
    return {
      prestige: 0,
      xp: 0,
      pendingPrestigeDelta: 0,
      pendingXpDelta: 0,
      offlineCapDay: day,
      offlineCapUsed: 0,
      daily: { day, progress: 0, completed: false },
      weekly: { weekId: currentIsoWeekId(), activeDays: [], claimed3: false, claimed5: false },
      awardedChallenges: [],
      unlockedCosmetics: DEFAULT_UNLOCKED.slice(),
      equippedBall: "ball_classic",
      equippedTrail: "trail_classic",
      equippedTitle: "title_none",
    };
  }

  function loadState() {
    const st = defaultState();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          Object.assign(st, parsed);
        }
      }
      // Migrar cosméticos previos de online.js si existían
      const oldCos = localStorage.getItem("botonfutbol_online_cosmetics_v1");
      if (oldCos) {
        const oc = JSON.parse(oldCos);
        if (oc && Array.isArray(oc.unlocked)) {
          oc.unlocked.forEach((id) => {
            if (COSMETICS_BY_ID.has(id) && !st.unlockedCosmetics.includes(id)) st.unlockedCosmetics.push(id);
          });
        }
      }
    } catch (_) {}

    if (!Array.isArray(st.unlockedCosmetics)) st.unlockedCosmetics = DEFAULT_UNLOCKED.slice();
    DEFAULT_UNLOCKED.forEach((id) => {
      if (!st.unlockedCosmetics.includes(id)) st.unlockedCosmetics.push(id);
    });
    if (!st.unlockedCosmetics.includes(st.equippedBall)) st.equippedBall = "ball_classic";
    if (!st.unlockedCosmetics.includes(st.equippedTrail)) st.equippedTrail = "trail_classic";
    if (!st.unlockedCosmetics.includes(st.equippedTitle)) st.equippedTitle = "title_none";

    const day = todayStr();
    if (!st.daily || st.daily.day !== day) {
      st.daily = { day, progress: 0, completed: false };
    }
    if (st.offlineCapDay !== day) {
      st.offlineCapDay = day;
      st.offlineCapUsed = 0;
    }
    const wk = currentIsoWeekId();
    if (!st.weekly || st.weekly.weekId !== wk) {
      st.weekly = { weekId: wk, activeDays: [], claimed3: false, claimed5: false };
    }
    if (!Array.isArray(st.weekly.activeDays)) st.weekly.activeDays = [];
    if (!Array.isArray(st.awardedChallenges)) st.awardedChallenges = [];
    return st;
  }

  let state = loadState();
  let syncInFlight = false;

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      localStorage.setItem(
        "botonfutbol_online_cosmetics_v1",
        JSON.stringify({
          unlocked: state.unlockedCosmetics,
          equippedBall: state.equippedBall,
          equippedTrail: state.equippedTrail,
          equippedTitle: state.equippedTitle,
        })
      );
    } catch (_) {}
  }

  function ensureFreshPeriods() {
    const day = todayStr();
    let changed = false;
    if (!state.daily || state.daily.day !== day) {
      state.daily = { day, progress: 0, completed: false };
      changed = true;
    }
    if (state.offlineCapDay !== day) {
      state.offlineCapDay = day;
      state.offlineCapUsed = 0;
      changed = true;
    }
    const wk = currentIsoWeekId();
    if (!state.weekly || state.weekly.weekId !== wk) {
      state.weekly = { weekId: wk, activeDays: [], claimed3: false, claimed5: false };
      changed = true;
    }
    if (changed) saveState();
  }

  function addUnifiedRewards(prestigeAdd, xpAdd, opts) {
    ensureFreshPeriods();
    const respectCap = !!(opts && opts.respectDailyCap);
    let pAdd = Math.max(0, Math.round(prestigeAdd || 0));
    if (respectCap && pAdd > 0) {
      const rem = Math.max(0, OFFLINE_DAILY_PRESTIGE_CAP - (state.offlineCapUsed || 0));
      pAdd = Math.min(pAdd, rem);
      state.offlineCapUsed = (state.offlineCapUsed || 0) + pAdd;
    }
    const prevLvl = computeLevelInfo(state.xp).level;
    const xAdd = Math.max(0, Math.round(xpAdd || 0));
    state.xp += xAdd;
    state.pendingXpDelta += xAdd;

    const newLvl = computeLevelInfo(state.xp).level;
    let levelBonus = 0;
    if (newLvl > prevLvl) {
      for (let lv = prevLvl + 1; lv <= newLvl; lv++) {
        if (lv % 5 === 0) {
          levelBonus += lv <= 5 ? 30 : lv <= 10 ? 50 : lv <= 15 ? 75 : 100;
        }
      }
    }
    const totalP = pAdd + levelBonus;
    state.prestige += totalP;
    state.pendingPrestigeDelta += totalP;
    saveState();
    return {
      prestigeGain: totalP,
      xpGain: xAdd,
      leveledUp: newLvl > prevLvl,
      newLevel: newLvl,
      levelBonus,
    };
  }

  function markTodayActive() {
    ensureFreshPeriods();
    const day = todayStr();
    let consistencyAward = null;
    if (!state.weekly.activeDays.includes(day)) {
      state.weekly.activeDays.push(day);
    }
    const cnt = state.weekly.activeDays.length;
    if (cnt >= 3 && !state.weekly.claimed3) {
      state.weekly.claimed3 = true;
      const r = addUnifiedRewards(25, 60, { respectDailyCap: false });
      consistencyAward = { days: 3, prestige: 25, xp: 60, leveledUp: r.leveledUp, newLevel: r.newLevel };
    }
    if (cnt >= 5 && !state.weekly.claimed5) {
      state.weekly.claimed5 = true;
      const r = addUnifiedRewards(50, 120, { respectDailyCap: false });
      consistencyAward = { days: 5, prestige: 50, xp: 120, leveledUp: r.leveledUp, newLevel: r.newLevel };
    }
    saveState();
    return consistencyAward;
  }

  function advanceDailyMission(metrics) {
    ensureFreshPeriods();
    if (state.daily.completed) return null;
    const def = pickDailyMissionDef(state.daily.day);
    const inc = Number(metrics[def.metric] || 0);
    if (inc <= 0) return null;
    state.daily.progress = Math.min(def.target, (state.daily.progress || 0) + inc);
    if (state.daily.progress >= def.target) {
      state.daily.completed = true;
      const r = addUnifiedRewards(def.prestige, def.xp, { respectDailyCap: false });
      saveState();
      return { def, prestige: def.prestige, xp: def.xp, leveledUp: r.leveledUp, newLevel: r.newLevel };
    }
    saveState();
    return null;
  }

  function recordMatchCompleted({ mode, won, goalsScored }) {
    ensureFreshPeriods();
    const isOnline = mode === "online";
    let baseRes = { prestigeGain: 0, xpGain: 0, leveledUp: false, newLevel: computeLevelInfo(state.xp).level, levelBonus: 0 };
    // En modos offline (IA, 2P local, Campeonato/Carrera) acreditar Prestigio + XP con tope diario
    if (!isOnline) {
      const pBase = won ? 12 : 8;
      const xBase = won ? 55 : 35;
      baseRes = addUnifiedRewards(pBase, xBase, { respectDailyCap: true });
    }
    const dailyCompleted = advanceDailyMission({
      matches: 1,
      goals: Math.max(0, Number(goalsScored) || 0),
      wins: won ? 1 : 0,
      activity: 1,
    });
    const consistencyAward = markTodayActive();
    syncWithServer();
    return {
      prestigeGain: baseRes.prestigeGain + (dailyCompleted ? dailyCompleted.prestige : 0) + (consistencyAward ? consistencyAward.prestige : 0),
      xpGain: baseRes.xpGain + (dailyCompleted ? dailyCompleted.xp : 0) + (consistencyAward ? consistencyAward.xp : 0),
      leveledUp: baseRes.leveledUp || !!(dailyCompleted && dailyCompleted.leveledUp) || !!(consistencyAward && consistencyAward.leveledUp),
      newLevel: computeLevelInfo(state.xp).level,
      dailyCompleted,
      consistencyAward,
    };
  }

  function recordChallengeWon(challengeId) {
    ensureFreshPeriods();
    let baseRes = { prestigeGain: 0, xpGain: 0, leveledUp: false, newLevel: computeLevelInfo(state.xp).level };
    if (challengeId && !state.awardedChallenges.includes(challengeId)) {
      state.awardedChallenges.push(challengeId);
      baseRes = addUnifiedRewards(15, 50, { respectDailyCap: false });
    } else {
      baseRes = addUnifiedRewards(0, 15, { respectDailyCap: false });
    }
    const dailyCompleted = advanceDailyMission({ activity: 1 });
    const consistencyAward = markTodayActive();
    syncWithServer();
    return {
      prestigeGain: baseRes.prestigeGain + (dailyCompleted ? dailyCompleted.prestige : 0) + (consistencyAward ? consistencyAward.prestige : 0),
      xpGain: baseRes.xpGain + (dailyCompleted ? dailyCompleted.xp : 0) + (consistencyAward ? consistencyAward.xp : 0),
      leveledUp: baseRes.leveledUp || !!(dailyCompleted && dailyCompleted.leveledUp) || !!(consistencyAward && consistencyAward.leveledUp),
      newLevel: computeLevelInfo(state.xp).level,
      dailyCompleted,
      consistencyAward,
    };
  }

  function recordChampionshipMilestone(kind) {
    const p = kind === "title" ? 60 : 40;
    const x = kind === "title" ? 180 : 120;
    const res = addUnifiedRewards(p, x, { respectDailyCap: false });
    syncWithServer();
    return res;
  }

  function mergeServerProfile(prof) {
    if (!prof || typeof prof !== "object") return;
    if (typeof prof.prestige === "number") {
      // Si no hay delta offline pendiente, el servidor es la fuente autoritativa; si hay pendiente, conservar el mayor
      state.prestige = state.pendingPrestigeDelta > 0
        ? Math.max(state.prestige, prof.prestige)
        : Math.max(prof.prestige, 0);
    }
    if (typeof prof.xp === "number") {
      state.xp = Math.max(state.xp, prof.xp);
    }
    if (Array.isArray(prof.unlockedCosmetics)) {
      prof.unlockedCosmetics.forEach((cid) => {
        if (COSMETICS_BY_ID.has(cid) && !state.unlockedCosmetics.includes(cid)) {
          state.unlockedCosmetics.push(cid);
        }
      });
    }
    if (prof.equippedBall && state.unlockedCosmetics.includes(prof.equippedBall)) {
      state.equippedBall = prof.equippedBall;
    }
    if (prof.equippedTrail && state.unlockedCosmetics.includes(prof.equippedTrail)) {
      state.equippedTrail = prof.equippedTrail;
    }
    if (prof.equippedTitle && state.unlockedCosmetics.includes(prof.equippedTitle)) {
      state.equippedTitle = prof.equippedTitle;
    }
    saveState();
  }

  async function syncWithServer() {
    if (syncInFlight || !BG.Online || typeof BG.Online.syncProgression !== "function") return null;
    if (state.pendingPrestigeDelta <= 0 && state.pendingXpDelta <= 0) return null;
    syncInFlight = true;
    const sendP = state.pendingPrestigeDelta;
    const sendX = state.pendingXpDelta;
    try {
      const res = await BG.Online.syncProgression({
        prestigeDelta: sendP,
        xpDelta: sendX,
        unlockedCosmetics: state.unlockedCosmetics,
        equippedBall: state.equippedBall,
        equippedTrail: state.equippedTrail,
        equippedTitle: state.equippedTitle,
      });
      if (res && res.success && res.profile) {
        state.pendingPrestigeDelta = Math.max(0, state.pendingPrestigeDelta - sendP);
        state.pendingXpDelta = Math.max(0, state.pendingXpDelta - sendX);
        mergeServerProfile(res.profile);
      }
      return res;
    } catch (_) {
      return null;
    } finally {
      syncInFlight = false;
    }
  }

  async function unlockCosmetic(cosmeticId, onlineEloPeak) {
    const item = COSMETICS_BY_ID.get(cosmeticId);
    if (!item) return { success: false, error: "Cosmético inexistente." };
    if (state.unlockedCosmetics.includes(cosmeticId)) {
      return { success: true, alreadyUnlocked: true };
    }
    // Primero sincronizar cualquier Prestigio offline pendiente con el servidor
    await syncWithServer();
    if (BG.Online && typeof BG.Online.unlockCosmetic === "function") {
      const res = await BG.Online.unlockCosmetic(cosmeticId);
      if (res && res.success && res.profile) {
        mergeServerProfile(res.profile);
        return res;
      }
      if (res && res.error && !String(res.error).toLowerCase().includes("conectar")) {
        return res;
      }
    }
    // Respaldo 100% offline si no hay conexión
    let cost = item.cost || 0;
    if (item.freeAtDiv === "gold" && Number(onlineEloPeak || 0) >= 1200) cost = 0;
    if (state.prestige < cost) {
      return { success: false, error: `Necesitás ${cost} pts de Prestigio (tenés ${state.prestige}).` };
    }
    state.prestige -= cost;
    state.unlockedCosmetics.push(cosmeticId);
    saveState();
    return { success: true, offline: true };
  }

  async function equipCosmetic(cosmeticId) {
    const item = COSMETICS_BY_ID.get(cosmeticId);
    if (!item) return { success: false, error: "Cosmético inexistente." };
    if (!state.unlockedCosmetics.includes(cosmeticId)) {
      return { success: false, error: "Primero debés desbloquear este cosmético." };
    }
    if (item.kind === "ball") state.equippedBall = cosmeticId;
    else if (item.kind === "trail") state.equippedTrail = cosmeticId;
    else if (item.kind === "title") state.equippedTitle = cosmeticId;
    saveState();

    if (BG.Online && typeof BG.Online.equipCosmetic === "function") {
      try {
        const res = await BG.Online.equipCosmetic(cosmeticId);
        if (res && res.success && res.profile) mergeServerProfile(res.profile);
      } catch (_) {}
    }
    return { success: true };
  }

  function getDailyMission() {
    ensureFreshPeriods();
    const def = pickDailyMissionDef(state.daily.day);
    return {
      ...def,
      progress: Math.min(state.daily.progress || 0, def.target),
      completed: !!state.daily.completed,
    };
  }

  function getWeeklyConsistency() {
    ensureFreshPeriods();
    return {
      weekId: state.weekly.weekId,
      daysActive: state.weekly.activeDays.length,
      claimed3: !!state.weekly.claimed3,
      claimed5: !!state.weekly.claimed5,
    };
  }

  BG.Progression = {
    COSMETICS_CATALOG,
    getState: () => {
      ensureFreshPeriods();
      return state;
    },
    getPrestige: () => {
      ensureFreshPeriods();
      return state.prestige || 0;
    },
    getLevelInfo: () => computeLevelInfo(state.xp),
    getDailyMission,
    getWeeklyConsistency,
    getCatalog: () => COSMETICS_CATALOG.slice(),
    hasCosmetic: (id) => state.unlockedCosmetics.includes(id),
    getEquippedBall: () => state.equippedBall || "ball_classic",
    getEquippedTrail: () => state.equippedTrail || "trail_classic",
    getEquippedTitle: () => state.equippedTitle || "title_none",
    recordMatchCompleted,
    recordChallengeWon,
    recordChampionshipMilestone,
    mergeServerProfile,
    syncWithServer,
    unlockCosmetic,
    equipCosmetic,
  };
})(window.BotonGame);
