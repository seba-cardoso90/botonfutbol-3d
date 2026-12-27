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
  const DEFAULT_UNLOCKED = ["ball_classic", "trail_classic", "goal_classic", "finish_classic", "net_classic", "pfx_classic", "title_none"];

  const COSMETICS_CATALOG = [
    // Pelotas 3D (7) — estética + personalidad física sutil en mesa
    { id: "ball_classic",  kind: "ball",  name: "Pelota Clásica",      shortName: "Clásica",   icon: "⚽", cost: 0,   desc: "Diseño clásico oficial de mesa.", phys: { ballFrictionMult: 1.00, bounceMult: 1.00, loftMult: 1.00, restitutionMult: 1.00 }, physTags: [{ label: "⚖️ Física estándar", tone: "neutral" }] },
    { id: "ball_neon",     kind: "ball",  name: "Flúor Invernal",      shortName: "Flúor",     icon: "🟢", cost: 60,  desc: "Alta visibilidad amarillo-verde flúor.", phys: { ballFrictionMult: 0.95, bounceMult: 1.08, loftMult: 1.05, restitutionMult: 1.02 }, physTags: [{ label: "⚡ Rodado +5%", tone: "fast" }, { label: "⬆️ Rebote +8%", tone: "fast" }] },
    { id: "ball_ice",      kind: "ball",  name: "Cristal Ártico",      shortName: "Ártico",    icon: "❄️", cost: 85,  desc: "Acabado azul glaciar con brillo helado.", phys: { ballFrictionMult: 0.90, bounceMult: 0.92, loftMult: 0.95, restitutionMult: 1.01 }, physTags: [{ label: "❄️ Rodado +10%", tone: "fast" }, { label: "🎯 Rebote -8%", tone: "ctrl" }] },
    { id: "ball_retro",    kind: "ball",  name: "Cuero Retro '70",     shortName: "Retro '70", icon: "🟤", cost: 100, desc: "Estilo tiento clásico de cuero marrón.", phys: { ballFrictionMult: 1.08, bounceMult: 0.86, loftMult: 0.92, restitutionMult: 0.97 }, physTags: [{ label: "🎯 Frenado +8%", tone: "ctrl" }, { label: "⬇️ Rebote -14%", tone: "ctrl" }] },
    { id: "ball_gold",     kind: "ball",  name: "Dorada de Campeón",   shortName: "Dorada",    icon: "🟡", cost: 180, desc: "Acabado oro metálico (o gratis al alcanzar Oro).", freeAtDiv: "gold", phys: { ballFrictionMult: 0.96, bounceMult: 1.02, loftMult: 1.03, restitutionMult: 1.03 }, physTags: [{ label: "⚡ Salida +3%", tone: "fast" }, { label: "⚽ Rodado +4%", tone: "fast" }] },
    { id: "ball_obsidian", kind: "ball",  name: "Obsidiana & Oro",     shortName: "Obsidiana", icon: "🖤", cost: 240, desc: "Edición lujo negro brillante con aro dorado.", phys: { ballFrictionMult: 1.05, bounceMult: 0.90, loftMult: 0.94, restitutionMult: 1.04 }, physTags: [{ label: "💥 Salida +4%", tone: "fast" }, { label: "🎯 Control +5%", tone: "ctrl" }] },
    { id: "ball_galaxy",   kind: "ball",  name: "Galaxia Cósmica",     shortName: "Galaxia",   icon: "🌌", cost: 280, desc: "Esfera astral violeta-índigo con destellos estelares.", phys: { ballFrictionMult: 0.94, bounceMult: 1.12, loftMult: 1.10, restitutionMult: 1.00 }, physTags: [{ label: "🚀 Elevación +10%", tone: "fast" }, { label: "⬆️ Rebote +12%", tone: "fast" }] },
    // Celebraciones de Gol 3D (6)
    { id: "goal_classic",   kind: "goal_fx", name: "Clásica",             icon: "⚽", cost: 0,   desc: "Celebración oficial estándar de mesa." },
    { id: "goal_confetti",  kind: "goal_fx", name: "Lluvia de Papelitos", icon: "🎊", cost: 75,  desc: "Confeti 3D con los colores de tu club cayendo sobre el arco." },
    { id: "goal_fireworks", kind: "goal_fx", name: "Fuegos Artificiales", icon: "🎆", cost: 120, desc: "Estallido de chispas doradas y celestes detrás del arco." },
    { id: "goal_shockwave", kind: "goal_fx", name: "Onda de Choque Neón", icon: "⚡", cost: 150, desc: "Anillo expansivo luminoso y destello eléctrico desde la red." },
    { id: "goal_flames",    kind: "goal_fx", name: "Llamarada de Final",  icon: "🔥", cost: 195, desc: "Llamaradas festivas doradas y naranjas en ambos postes." },
    { id: "goal_aurora",    kind: "goal_fx", name: "Aurora Estelar 3D",   icon: "🌈", cost: 230, desc: "Cortina luminosa esmeralda y cian elevándose detrás del arco." },
    // Acabados de Botones 3D (6)
    { id: "finish_classic",  kind: "btn_finish", name: "Acrílico Clásico",      icon: "⚪", cost: 0,   desc: "Acabado acrílico oficial estándar para tus botones." },
    { id: "finish_gold_rim", kind: "btn_finish", name: "Aro Dorado de Campeón", icon: "🥇", cost: 80,  desc: "Filete metálico dorado brillante en el borde de tu equipo." },
    { id: "finish_pearl",    kind: "btn_finish", name: "Cristal Perlado",       icon: "💎", cost: 110, desc: "Brillo vidriado artesanal estilo botón de colección." },
    { id: "finish_carbon",   kind: "btn_finish", name: "Carbono Pro",           icon: "⚫", cost: 140, desc: "Cuerpo deportivo mate profundo con arista brillante." },
    { id: "finish_chrome",   kind: "btn_finish", name: "Aro Cromado Espejo",    icon: "🪞", cost: 185, desc: "Aro metálico espejo que refleja los reflectores del estadio." },
    { id: "finish_emerald",  kind: "btn_finish", name: "Esmeralda de Torneo",   icon: "✳️", cost: 210, desc: "Bisel verde esmeralda metálico de edición campeonato." },
    // Arcos y Redes 3D (6)
    { id: "net_classic", kind: "goal_style", name: "Red Blanca Clásica",     icon: "🥅", cost: 0,   desc: "Postes blancos y malla oficial clásica." },
    { id: "net_club",    kind: "goal_style", name: "Red Bicolor de tu Club", icon: "🎨", cost: 65,  desc: "La malla de los arcos adopta los colores de tu club." },
    { id: "net_retro",   kind: "goal_style", name: "Red Retro '80",          icon: "🧶", cost: 95,  desc: "Hilo grueso color crema de torneo tradicional." },
    { id: "net_neon",    kind: "goal_style", name: "Red Neón Nocturna",      icon: "⚡", cost: 135, desc: "Malla brillante celeste neón de alta visibilidad." },
    { id: "net_gold",    kind: "goal_style", name: "Arco Dorado de Final",   icon: "🏆", cost: 175, desc: "Postes dorado metálico y red blanca tensa de gala." },
    { id: "net_emerald", kind: "goal_style", name: "Arco Esmeralda Pro",     icon: "💚", cost: 200, desc: "Postes esmeralda brillantes con red verde luminosa." },
    // Estelas 3D de Pelota en Vuelo (5)
    { id: "trail_classic", kind: "trail", name: "Estela Clásica",        icon: "✨", cost: 0,   desc: "Trazo luminoso blanco estándar en tiros elevados." },
    { id: "trail_cyan",    kind: "trail", name: "Estela Celeste Neón",   icon: "⚡", cost: 70,  desc: "Estela eléctrica cian de alta visibilidad." },
    { id: "trail_gold",    kind: "trail", name: "Estela Dorada",         icon: "🌟", cost: 130, desc: "Destello dorado de campeonato al volar." },
    { id: "trail_fire",    kind: "trail", name: "Estela Fuego Volcánico",icon: "🔥", cost: 190, desc: "Estela naranja incandescente para bombazos." },
    { id: "trail_rainbow", kind: "trail", name: "Estela Prisma Campeón", icon: "🌈", cost: 240, desc: "Trazo prisma multicolor para disparos legendarios." },
    // Accesorios de Cancha 3D (4)
    { id: "pfx_classic",      kind: "pitch_fx", name: "Banderines Clásicos",       icon: "🚩", cost: 0,   desc: "Banderines de córner tradicionales en las 4 esquinas." },
    { id: "pfx_gold_flags",   kind: "pitch_fx", name: "Banderines Dorados de Gala",icon: "✨", cost: 90,  desc: "Banderines metálicos dorados con mástil satinado." },
    { id: "pfx_neon_lines",   kind: "pitch_fx", name: "Córners Neón LED",          icon: "⚡", cost: 130, desc: "Postes LED cian luminosos en las 4 esquinas de la mesa." },
    { id: "pfx_champion_cup", kind: "pitch_fx", name: "Trofeo al Borde de Cancha", icon: "🏆", cost: 180, desc: "Copa dorada 3D exhibida junto a la mesa + banderines de gala." },
    // Mesas especiales desbloqueables (3)
    { id: "theme_callejera",  kind: "theme", name: "Cancha Callejera",     icon: "🌆", cost: 110, themeId: "callejera",  desc: "Concreto urbano con líneas neón vibrantes y juego ágil." },
    { id: "theme_campeones",  kind: "theme", name: "Salón de Campeones",   icon: "🏟️", cost: 150, themeId: "campeones",  desc: "Mesa exclusiva negro y oro de gala para torneos." },
    { id: "theme_final_copa", kind: "theme", name: "Estadio Final de Copa",icon: "🏆", cost: 220, themeId: "final_copa", desc: "Estadio monumental de gala con marco carmesí y oro." },
    // Escudos sofisticados para clubes personalizados (6)
    { id: "crest_crown",   kind: "crest", name: "Corona Real Dorada",   icon: "👑", cost: 65,  desc: "Escudo real con corona dorada, doble filete metálico y reflejo de gala." },
    { id: "crest_laurel",  kind: "crest", name: "Laureles de Campeón",  icon: "🌿", cost: 80,  desc: "Escudo rodeado de laureles dorados y estrella de campeón." },
    { id: "crest_wings",   kind: "crest", name: "Alas de Victoria",     icon: "🦅", cost: 95,  desc: "Emblema heráldico alado con filetes plateados y halo central." },
    { id: "crest_diamond", kind: "crest", name: "Diamante Imperial",    icon: "💎", cost: 110, desc: "Escudo facetado en diamante con bisel dorado y destellos." },
    { id: "crest_flame",   kind: "crest", name: "Fénix Incandescente",  icon: "🔥", cost: 125, desc: "Emblema competitivo con flama superior y ribete incandescente." },
    { id: "crest_stars",   kind: "crest", name: "Galaxia Tricampeón",   icon: "🌟", cost: 140, desc: "Escudo de gala con triple estrella dorada, cinta inferior y brillo espejo." },
    // Exclusivos de DLC Estéticos 3D (Etapa B — v1.22.0)
    { id: "goal_ticker_tape",  kind: "goal_fx",    name: "Papelitos Retro '78",         icon: "🗞️", cost: 0, dlcId: "pack_retro",      desc: "Lluvia clásica de papelitos y serpentinas cayendo sobre el arco." },
    { id: "finish_galalite",   kind: "btn_finish", name: "Galalita / Vidrio Vintage",   icon: "🏺", cost: 0, dlcId: "pack_retro",      desc: "Acabado vidriado ámbar-crema artesanal estilo años '70/'80." },
    { id: "net_retro_cream",   kind: "goal_style", name: "Red Tejida Crema '70",        icon: "🧶", cost: 0, dlcId: "pack_retro",      desc: "Hilo grueso crema de época y postes marfil clásicos." },
    { id: "crest_vintage",     kind: "crest",      name: "Marco Clásico '70",           icon: "📼", cost: 0, dlcId: "pack_retro",      desc: "Escudo retro de colección con aro trenzado, estrella y cinta clásica." },
    { id: "goal_smoke_flares", kind: "goal_fx",    name: "Humo y Bengalas de tu Club",  icon: "💨", cost: 0, dlcId: "pack_final_copa", desc: "Bengalas luminosas y humo con los colores de tu club en ambos postes." },
    { id: "finish_gold_mirror",kind: "btn_finish", name: "Oro Espejo / Platino",        icon: "✨", cost: 0, dlcId: "pack_final_copa", desc: "Acabado metálico espejo dorado y platino de gran final." },
    { id: "net_gala_gold",     kind: "goal_style", name: "Red de Gala Dorada",          icon: "✨", cost: 0, dlcId: "pack_final_copa", desc: "Postes oro metálico y malla dorada brillante de campeonato." },
    { id: "pfx_final_trophy",  kind: "pitch_fx",   name: "Copa 3D Luminosa de Final",   icon: "🏆", cost: 0, dlcId: "pack_final_copa", desc: "Trofeo monumental con asas, reflector vertical y banderines de gala." },
  ];
  const COSMETICS_BY_ID = new Map(COSMETICS_CATALOG.map((c) => [c.id, c]));

  const DAILY_MISSION_POOL = [
    { id: "d_play_1",      icon: "⚽", title: "Partido del Día",       desc: "Completá 1 partido hoy (en cualquier modo)",           metric: "matches",       target: 1, prestige: 15, xp: 35 },
    { id: "d_goals_2",     icon: "🎯", title: "Afinar Puntería",       desc: "Convertí 2 goles hoy (en cualquier modo)",             metric: "goals",         target: 2, prestige: 15, xp: 40 },
    { id: "d_goals_3",     icon: "🔥", title: "Festival de Goles",     desc: "Convertí 3 goles hoy en tus partidos",                 metric: "goals",         target: 3, prestige: 20, xp: 45 },
    { id: "d_win_1",       icon: "🏆", title: "Victoria del Día",      desc: "Ganá 1 partido hoy (IA, Torneo u Online)",             metric: "wins",          target: 1, prestige: 20, xp: 45 },
    { id: "d_clean_1",     icon: "🧤", title: "Muralla en el Arco",    desc: "Terminá 1 partido hoy con el arco en cero",            metric: "cleanSheets",   target: 1, prestige: 25, xp: 55 },
    { id: "d_play_2",      icon: "🏟️", title: "Doble Jornada",         desc: "Disputá 2 partidos hoy en cualquier modo",             metric: "matches",       target: 2, prestige: 20, xp: 45 },
    { id: "d_challenge_1", icon: "🎯", title: "Práctica Rápida",       desc: "Superá 1 Desafío hoy",                                 metric: "challenges",    target: 1, prestige: 15, xp: 40 },
    { id: "d_new_club",    icon: "🔄", title: "Estreno de Club",       desc: "Jugá 1 partido con un club distinto al anterior",      metric: "newClub",       target: 1, prestige: 15, xp: 40 },
    { id: "d_career_1",    icon: "📋", title: "Jornada de Campeonato", desc: "Jugá 1 partido de Liga o Copa Nacional",               metric: "careerMatches", target: 1, prestige: 20, xp: 45 },
    { id: "d_alt_table",   icon: "🎨", title: "Cambio de Escenario",   desc: "Jugá 1 partido en una mesa distinta a Madera Clásica", metric: "altTable",      target: 1, prestige: 15, xp: 40 },
    { id: "d_activity_1",  icon: "⚡", title: "Ritmo de Mesa",         desc: "Completá 1 partido hoy o superá 1 desafío",            metric: "activity",      target: 1, prestige: 15, xp: 35 },
    { id: "d_online_1",    icon: "🌐", title: "Mano a Mano Online",    desc: "Jugá 1 partido Online (Ranked o Amistoso)",            metric: "onlineMatches", target: 1, prestige: 25, xp: 55 },
  ];
  const DAILY_BY_ID = new Map(DAILY_MISSION_POOL.map((d) => [d.id, d]));

  const UNIFIED_WEEKLY_POOL = [
    { id: "wu_play_5",   icon: "⚽", title: "Semana Futbolera",     desc: "Jugá 5 partidos esta semana (Offline u Online)", metric: "matches",       target: 5,  prestige: 35, xp: 90 },
    { id: "wu_goals_10", icon: "🎯", title: "Artillero Semanal",    desc: "Convertí 10 goles acumulados esta semana",        metric: "goals",         target: 10, prestige: 40, xp: 100 },
    { id: "wu_wins_3",   icon: "🏆", title: "Trío de Triunfos",     desc: "Ganá 3 partidos esta semana en cualquier modo",   metric: "wins",          target: 3,  prestige: 40, xp: 100 },
    { id: "wu_clean_2",  icon: "🧤", title: "Defensa Sólida",       desc: "Lográ 2 vallas invictas esta semana",             metric: "cleanSheets",   target: 2,  prestige: 45, xp: 110 },
    { id: "wu_clubs_3",  icon: "🔄", title: "Rotación de Plantel",  desc: "Jugá con 3 clubes distintos esta semana",         metric: "distinctClubs", target: 3,  prestige: 40, xp: 100 },
    { id: "wu_career_3", icon: "📋", title: "Estrella de Torneo",   desc: "Ganá 3 partidos en Campeonato o Carrera",         metric: "careerWins",    target: 3,  prestige: 50, xp: 120 },
    { id: "wu_chal_3",   icon: "🎯", title: "Entrenamiento Activo", desc: "Superá 3 Desafíos esta semana",                   metric: "challenges",    target: 3,  prestige: 35, xp: 90 },
  ];

  // Etapa 2: Eventos Relámpago rotativos cada 72 horas (Offline + Online)
  const FLASH_EVENTS_POOL = [
    { id: "fe_goals_6",   icon: "⚡", title: "Festival de Goles",    desc: "Convertí 6 goles en 72 horas (cualquier modo)",   metric: "goals",         target: 6, prestige: 65, xp: 150 },
    { id: "fe_wins_3",    icon: "🏆", title: "Racha Relámpago",      desc: "Ganá 3 partidos en 72 horas (IA, Torneo u Online)", metric: "wins",        target: 3, prestige: 60, xp: 140 },
    { id: "fe_clean_2",   icon: "🧤", title: "Muralla Invicta",      desc: "Lográ 2 vallas invictas durante el evento",       metric: "cleanSheets",   target: 2, prestige: 70, xp: 160 },
    { id: "fe_chal_3",    icon: "🎯", title: "Maestro de Desafíos",  desc: "Superá 3 desafíos cortos en 72 horas",            metric: "challenges",    target: 3, prestige: 55, xp: 130 },
    { id: "fe_clubs_3",   icon: "🌍", title: "Gira Mundial",         desc: "Disputá partidos con 3 clubes distintos",         metric: "distinctClubs", target: 3, prestige: 60, xp: 140 },
    { id: "fe_matches_4", icon: "🔥", title: "Maratón de Mesa",      desc: "Completá 4 partidos en 72 horas",                 metric: "matches",       target: 4, prestige: 75, xp: 180 },
  ];
  const FLASH_BY_ID = new Map(FLASH_EVENTS_POOL.map((f) => [f.id, f]));

  function currentFlashBucket() {
    const now = Date.now();
    const epochDay = Math.floor(now / 86400000);
    const bucketId = Math.floor(epochDay / 3);
    const endMs = (bucketId + 1) * 3 * 86400000;
    const hoursLeft = Math.max(1, Math.ceil((endMs - now) / 3600000));
    const idx = ((bucketId * 5 + 1) % FLASH_EVENTS_POOL.length + FLASH_EVENTS_POOL.length) % FLASH_EVENTS_POOL.length;
    return { bucketId, def: FLASH_EVENTS_POOL[idx], hoursLeft };
  }

  function defaultFlashFor(bucketInfo) {
    return { bucketId: bucketInfo.bucketId, eventId: bucketInfo.def.id, progress: 0, clubsUsed: [], completed: false };
  }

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
    const parts = String(dayKey || "").split("-");
    let epochDay = 0;
    if (parts.length === 3) {
      epochDay = Math.floor(Date.UTC(Number(parts[0]) || 2026, (Number(parts[1]) || 1) - 1, Number(parts[2]) || 1) / 86400000);
    } else {
      for (let i = 0; i < dayKey.length; i++) epochDay = (epochDay * 31 + dayKey.charCodeAt(i)) >>> 0;
    }
    const len = DAILY_MISSION_POOL.length;
    const idx = ((epochDay * 5 + 3) % len + len) % len;
    return DAILY_MISSION_POOL[idx];
  }

  function pickUnifiedWeeklyDefs(weekId) {
    const base = UNIFIED_WEEKLY_POOL[0]; // wu_play_5 siempre activa
    const pool = UNIFIED_WEEKLY_POOL.slice(1);
    let h = 0;
    const str = String(weekId || "2026-W01");
    for (let i = 0; i < str.length; i++) h = (h * 33 + str.charCodeAt(i)) >>> 0;
    const idx1 = h % pool.length;
    const idx2 = (idx1 + 1 + ((h >>> 4) % (pool.length - 1))) % pool.length;
    return [base, pool[idx1], pool[idx2]];
  }

  function emptyWeeklyStats() {
    return { matches: 0, goals: 0, wins: 0, cleanSheets: 0, clubsUsed: [], careerMatches: 0, careerWins: 0, challenges: 0 };
  }

  function defaultDailyFor(day) {
    return { day, missionId: pickDailyMissionDef(day).id, progress: 0, completed: false, rerolled: false };
  }

  function defaultWeeklyFor(wk) {
    return { weekId: wk, activeDays: [], claimed3: false, claimed5: false, stats: emptyWeeklyStats(), missionsClaimed: [] };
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
      daily: defaultDailyFor(day),
      weekly: defaultWeeklyFor(currentIsoWeekId()),
      flashEvent: defaultFlashFor(currentFlashBucket()),
      flashEventsCompleted: 0,
      lastClubUsed: "",
      awardedChallenges: [],
      unlockedCosmetics: DEFAULT_UNLOCKED.slice(),
      equippedBall: "ball_classic",
      equippedTrail: "trail_classic",
      equippedGoalFx: "goal_classic",
      equippedButtonFinish: "finish_classic",
      equippedGoalStyle: "net_classic",
      equippedPitchFx: "pfx_classic",
      equippedTitle: "title_none",
      localSpentPrestige: 0,
      lastServerPrestige: null,
      localCosmeticTouched: false,
    };
  }

  function normalizeWeeklyBucket(wkObj, wkId) {
    const base = defaultWeeklyFor(wkId);
    if (!wkObj || wkObj.weekId !== wkId) return base;
    base.activeDays = Array.isArray(wkObj.activeDays) ? wkObj.activeDays : [];
    base.claimed3 = !!wkObj.claimed3;
    base.claimed5 = !!wkObj.claimed5;
    base.missionsClaimed = Array.isArray(wkObj.missionsClaimed) ? wkObj.missionsClaimed : [];
    const s = wkObj.stats && typeof wkObj.stats === "object" ? wkObj.stats : {};
    base.stats = Object.assign(emptyWeeklyStats(), {
      matches: Number(s.matches) || 0,
      goals: Number(s.goals) || 0,
      wins: Number(s.wins) || 0,
      cleanSheets: Number(s.cleanSheets) || 0,
      clubsUsed: Array.isArray(s.clubsUsed) ? s.clubsUsed.slice(0, 30) : [],
      careerMatches: Number(s.careerMatches) || 0,
      careerWins: Number(s.careerWins) || 0,
      challenges: Number(s.challenges) || 0,
    });
    return base;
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
    if (!st.unlockedCosmetics.includes(st.equippedGoalFx)) st.equippedGoalFx = "goal_classic";
    if (!st.unlockedCosmetics.includes(st.equippedButtonFinish)) st.equippedButtonFinish = "finish_classic";
    if (!st.unlockedCosmetics.includes(st.equippedGoalStyle)) st.equippedGoalStyle = "net_classic";
    if (!st.unlockedCosmetics.includes(st.equippedPitchFx)) st.equippedPitchFx = "pfx_classic";
    if (!st.unlockedCosmetics.includes(st.equippedTitle)) st.equippedTitle = "title_none";

    const fbInfo = currentFlashBucket();
    if (!st.flashEvent || st.flashEvent.bucketId !== fbInfo.bucketId || !FLASH_BY_ID.has(st.flashEvent.eventId)) {
      st.flashEvent = defaultFlashFor(fbInfo);
    }
    st.flashEventsCompleted = Number(st.flashEventsCompleted) || 0;

    const day = todayStr();
    if (!st.daily || st.daily.day !== day) {
      st.daily = defaultDailyFor(day);
    } else {
      if (!st.daily.missionId || !DAILY_BY_ID.has(st.daily.missionId)) {
        st.daily.missionId = pickDailyMissionDef(day).id;
      }
      st.daily.rerolled = !!st.daily.rerolled;
    }
    if (st.offlineCapDay !== day) {
      st.offlineCapDay = day;
      st.offlineCapUsed = 0;
    }
    const wk = currentIsoWeekId();
    st.weekly = normalizeWeeklyBucket(st.weekly, wk);
    if (typeof st.lastClubUsed !== "string") st.lastClubUsed = "";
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
          equippedGoalFx: state.equippedGoalFx,
          equippedButtonFinish: state.equippedButtonFinish,
          equippedGoalStyle: state.equippedGoalStyle,
          equippedPitchFx: state.equippedPitchFx,
          equippedTitle: state.equippedTitle,
        })
      );
    } catch (_) {}
  }

  function ensureFreshPeriods() {
    const day = todayStr();
    let changed = false;
    if (!state.daily || state.daily.day !== day) {
      state.daily = defaultDailyFor(day);
      changed = true;
    } else if (!state.daily.missionId || !DAILY_BY_ID.has(state.daily.missionId)) {
      state.daily.missionId = pickDailyMissionDef(day).id;
      changed = true;
    }
    if (state.offlineCapDay !== day) {
      state.offlineCapDay = day;
      state.offlineCapUsed = 0;
      changed = true;
    }
    const wk = currentIsoWeekId();
    if (!state.weekly || state.weekly.weekId !== wk || !state.weekly.stats) {
      state.weekly = normalizeWeeklyBucket(state.weekly, wk);
      changed = true;
    }
    const fb = currentFlashBucket();
    if (!state.flashEvent || state.flashEvent.bucketId !== fb.bucketId || !FLASH_BY_ID.has(state.flashEvent.eventId)) {
      state.flashEvent = defaultFlashFor(fb);
      changed = true;
    }
    if (changed) saveState();
  }

  function addUnifiedRewards(prestigeAdd, xpAdd, opts) {
    ensureFreshPeriods();
    const respectCap = !!(opts && opts.respectDailyCap);
    const pMult = (BG.Edition && typeof BG.Edition.getPrestigeMultiplier === "function")
      ? Math.max(1, Number(BG.Edition.getPrestigeMultiplier()) || 1)
      : 1;
    let pAdd = Math.max(0, Math.round((prestigeAdd || 0) * pMult));
    if (respectCap && pAdd > 0) {
      const effCap = OFFLINE_DAILY_PRESTIGE_CAP * pMult;
      const rem = Math.max(0, effCap - (state.offlineCapUsed || 0));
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

  function getActiveDailyDef() {
    ensureFreshPeriods();
    return DAILY_BY_ID.get(state.daily.missionId) || pickDailyMissionDef(state.daily.day);
  }

  function advanceDailyMission(metrics) {
    ensureFreshPeriods();
    if (state.daily.completed) return null;
    const def = getActiveDailyDef();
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

  function rerollDailyMission() {
    ensureFreshPeriods();
    if (state.daily.completed) {
      return { success: false, error: "La misión diaria ya está completada." };
    }
    if (state.daily.rerolled) {
      return { success: false, error: "Ya cambiaste la misión diaria de hoy." };
    }
    const curDef = getActiveDailyDef();
    const curIdx = DAILY_MISSION_POOL.findIndex((d) => d.id === curDef.id);
    const len = DAILY_MISSION_POOL.length;
    let nextDef = curDef;
    for (let step = 3; step <= len + 3; step += 1) {
      const cand = DAILY_MISSION_POOL[((curIdx >= 0 ? curIdx : 0) + step) % len];
      if (cand.id !== curDef.id && !(curDef.id === "d_online_1" && cand.id === "d_online_1")) {
        nextDef = cand;
        break;
      }
    }
    state.daily.missionId = nextDef.id;
    state.daily.progress = 0;
    state.daily.rerolled = true;
    saveState();
    return { success: true, mission: getDailyMission() };
  }

  function metricValueFromWeeklyStats(stats, metric) {
    if (!stats) return 0;
    if (metric === "distinctClubs") return Array.isArray(stats.clubsUsed) ? stats.clubsUsed.length : 0;
    return Number(stats[metric] || 0);
  }

  function advanceUnifiedWeekly(metrics) {
    ensureFreshPeriods();
    const stW = state.weekly.stats || (state.weekly.stats = emptyWeeklyStats());
    if (!Array.isArray(stW.clubsUsed)) stW.clubsUsed = [];
    if (!Array.isArray(state.weekly.missionsClaimed)) state.weekly.missionsClaimed = [];

    if (metrics.matches) stW.matches += Number(metrics.matches) || 0;
    if (metrics.goals) stW.goals += Number(metrics.goals) || 0;
    if (metrics.wins) stW.wins += Number(metrics.wins) || 0;
    if (metrics.cleanSheets) stW.cleanSheets += Number(metrics.cleanSheets) || 0;
    if (metrics.careerMatches) stW.careerMatches += Number(metrics.careerMatches) || 0;
    if (metrics.careerWins) stW.careerWins += Number(metrics.careerWins) || 0;
    if (metrics.challenges) stW.challenges += Number(metrics.challenges) || 0;
    if (metrics.clubName && !stW.clubsUsed.includes(metrics.clubName) && stW.clubsUsed.length < 30) {
      stW.clubsUsed.push(metrics.clubName);
    }

    const activeDefs = pickUnifiedWeeklyDefs(state.weekly.weekId);
    const completedList = [];
    let totalP = 0;
    let totalXp = 0;
    let leveled = false;
    let maxLvl = computeLevelInfo(state.xp).level;

    activeDefs.forEach((m) => {
      if (state.weekly.missionsClaimed.includes(m.id)) return;
      const val = metricValueFromWeeklyStats(stW, m.metric);
      if (val >= m.target) {
        state.weekly.missionsClaimed.push(m.id);
        const r = addUnifiedRewards(m.prestige, m.xp, { respectDailyCap: false });
        totalP += r.prestigeGain;
        totalXp += r.xpGain;
        if (r.leveledUp) leveled = true;
        maxLvl = Math.max(maxLvl, r.newLevel);
        completedList.push({ def: m, prestige: m.prestige, xp: m.xp });
      }
    });

    saveState();
    return { completedList, prestigeGain: totalP, xpGain: totalXp, leveledUp: leveled, newLevel: maxLvl };
  }

  function advanceFlashEvent(metrics) {
    ensureFreshPeriods();
    const fe = state.flashEvent;
    if (!fe || fe.completed) return null;
    const def = FLASH_BY_ID.get(fe.eventId) || currentFlashBucket().def;
    if (def.metric === "distinctClubs") {
      if (!Array.isArray(fe.clubsUsed)) fe.clubsUsed = [];
      if (metrics.clubName && !fe.clubsUsed.includes(metrics.clubName)) {
        fe.clubsUsed.push(metrics.clubName);
      }
      fe.progress = Math.min(def.target, fe.clubsUsed.length);
    } else {
      const inc = Number(metrics[def.metric] || 0);
      if (inc <= 0) return null;
      fe.progress = Math.min(def.target, (fe.progress || 0) + inc);
    }
    if (fe.progress >= def.target) {
      fe.completed = true;
      state.flashEventsCompleted = (Number(state.flashEventsCompleted) || 0) + 1;
      const r = addUnifiedRewards(def.prestige, def.xp, { respectDailyCap: false });
      saveState();
      return { def, prestige: def.prestige, xp: def.xp, leveledUp: r.leveledUp, newLevel: r.newLevel };
    }
    saveState();
    return null;
  }

  function recordMatchCompleted({ mode, won, goalsScored, goalsConceded, clubName, isChampionship, tableThemeId }) {
    ensureFreshPeriods();
    const isOnline = mode === "online";
    let baseRes = { prestigeGain: 0, xpGain: 0, leveledUp: false, newLevel: computeLevelInfo(state.xp).level, levelBonus: 0 };
    // En modos offline (IA, 2P local, Campeonato/Carrera) acreditar Prestigio + XP con tope diario
    if (!isOnline) {
      const pBase = won ? 12 : 8;
      const xBase = won ? 55 : 35;
      baseRes = addUnifiedRewards(pBase, xBase, { respectDailyCap: true });
    }
    const goalsFor = Math.max(0, Number(goalsScored) || 0);
    const cleanClub = typeof clubName === "string" ? clubName.trim() : "";
    const isCleanSheet = goalsConceded !== undefined && goalsConceded !== null && Number(goalsConceded) === 0;
    const isNewClub = !!(cleanClub && state.lastClubUsed && cleanClub !== state.lastClubUsed);
    const isAltTable = !!(tableThemeId && tableThemeId !== "clasica");
    const isCareer = !!isChampionship;

    const dailyCompleted = advanceDailyMission({
      matches: 1,
      goals: goalsFor,
      wins: won ? 1 : 0,
      cleanSheets: isCleanSheet ? 1 : 0,
      newClub: isNewClub ? 1 : 0,
      careerMatches: isCareer ? 1 : 0,
      altTable: isAltTable ? 1 : 0,
      onlineMatches: isOnline ? 1 : 0,
      activity: 1,
    });
    const weeklyMissionsRes = advanceUnifiedWeekly({
      matches: 1,
      goals: goalsFor,
      wins: won ? 1 : 0,
      cleanSheets: isCleanSheet ? 1 : 0,
      clubName: cleanClub,
      careerMatches: isCareer ? 1 : 0,
      careerWins: isCareer && won ? 1 : 0,
    });
    const flashCompleted = advanceFlashEvent({
      matches: 1,
      goals: goalsFor,
      wins: won ? 1 : 0,
      cleanSheets: isCleanSheet ? 1 : 0,
      clubName: cleanClub,
    });
    if (cleanClub) {
      state.lastClubUsed = cleanClub;
    }
    const consistencyAward = markTodayActive();
    syncWithServer();
    return {
      prestigeGain:
        baseRes.prestigeGain +
        (dailyCompleted ? dailyCompleted.prestige : 0) +
        weeklyMissionsRes.prestigeGain +
        (flashCompleted ? flashCompleted.prestige : 0) +
        (consistencyAward ? consistencyAward.prestige : 0),
      xpGain:
        baseRes.xpGain +
        (dailyCompleted ? dailyCompleted.xp : 0) +
        weeklyMissionsRes.xpGain +
        (flashCompleted ? flashCompleted.xp : 0) +
        (consistencyAward ? consistencyAward.xp : 0),
      leveledUp:
        baseRes.leveledUp ||
        !!(dailyCompleted && dailyCompleted.leveledUp) ||
        weeklyMissionsRes.leveledUp ||
        !!(flashCompleted && flashCompleted.leveledUp) ||
        !!(consistencyAward && consistencyAward.leveledUp),
      newLevel: computeLevelInfo(state.xp).level,
      dailyCompleted,
      weeklyMissionsCompleted: weeklyMissionsRes.completedList,
      flashCompleted,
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
    const dailyCompleted = advanceDailyMission({ challenges: 1, activity: 1 });
    const weeklyMissionsRes = advanceUnifiedWeekly({ challenges: 1 });
    const flashCompleted = advanceFlashEvent({ challenges: 1 });
    const consistencyAward = markTodayActive();
    syncWithServer();
    return {
      prestigeGain:
        baseRes.prestigeGain +
        (dailyCompleted ? dailyCompleted.prestige : 0) +
        weeklyMissionsRes.prestigeGain +
        (flashCompleted ? flashCompleted.prestige : 0) +
        (consistencyAward ? consistencyAward.prestige : 0),
      xpGain:
        baseRes.xpGain +
        (dailyCompleted ? dailyCompleted.xp : 0) +
        weeklyMissionsRes.xpGain +
        (flashCompleted ? flashCompleted.xp : 0) +
        (consistencyAward ? consistencyAward.xp : 0),
      leveledUp:
        baseRes.leveledUp ||
        !!(dailyCompleted && dailyCompleted.leveledUp) ||
        weeklyMissionsRes.leveledUp ||
        !!(flashCompleted && flashCompleted.leveledUp) ||
        !!(consistencyAward && consistencyAward.leveledUp),
      newLevel: computeLevelInfo(state.xp).level,
      dailyCompleted,
      weeklyMissionsCompleted: weeklyMissionsRes.completedList,
      flashCompleted,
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

  function mergeServerProfile(prof, opts) {
    if (!prof || typeof prof !== "object") return;
    const flushedPrestige = opts && typeof opts.flushedPrestige === "number" ? opts.flushedPrestige : 0;
    if (typeof prof.prestige === "number") {
      if (typeof state.lastServerPrestige === "number") {
        const srvGain = prof.prestige - state.lastServerPrestige;
        const netServerOnly = Math.max(0, srvGain - flushedPrestige);
        if (netServerOnly > 0) {
          state.prestige = (state.prestige || 0) + netServerOnly;
        }
        state.lastServerPrestige = prof.prestige;
      } else {
        state.lastServerPrestige = prof.prestige;
        const adj = Math.max(0, prof.prestige - (state.localSpentPrestige || 0));
        state.prestige = Math.max(state.prestige || 0, adj);
      }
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
    if (!state.localCosmeticTouched) {
      if (state.equippedBall === "ball_classic" && prof.equippedBall && state.unlockedCosmetics.includes(prof.equippedBall)) {
        state.equippedBall = prof.equippedBall;
      }
      if (state.equippedTrail === "trail_classic" && prof.equippedTrail && state.unlockedCosmetics.includes(prof.equippedTrail)) {
        state.equippedTrail = prof.equippedTrail;
      }
      if (state.equippedGoalFx === "goal_classic" && prof.equippedGoalFx && state.unlockedCosmetics.includes(prof.equippedGoalFx)) {
        state.equippedGoalFx = prof.equippedGoalFx;
      }
      if (state.equippedButtonFinish === "finish_classic" && prof.equippedButtonFinish && state.unlockedCosmetics.includes(prof.equippedButtonFinish)) {
        state.equippedButtonFinish = prof.equippedButtonFinish;
      }
      if (state.equippedGoalStyle === "net_classic" && prof.equippedGoalStyle && state.unlockedCosmetics.includes(prof.equippedGoalStyle)) {
        state.equippedGoalStyle = prof.equippedGoalStyle;
      }
      if (state.equippedPitchFx === "pfx_classic" && prof.equippedPitchFx && state.unlockedCosmetics.includes(prof.equippedPitchFx)) {
        state.equippedPitchFx = prof.equippedPitchFx;
      }
    }
    saveState();
  }

  async function syncWithServer(opts) {
    if (syncInFlight || !BG.Online || typeof BG.Online.syncProgression !== "function") return null;
    const forceCos = !!(opts && opts.forceCosmetics);
    if (!forceCos && state.pendingPrestigeDelta <= 0 && state.pendingXpDelta <= 0) return null;
    syncInFlight = true;
    const sendP = Math.max(0, state.pendingPrestigeDelta || 0);
    const sendX = Math.max(0, state.pendingXpDelta || 0);
    try {
      const res = await BG.Online.syncProgression({
        prestigeDelta: sendP,
        xpDelta: sendX,
        unlockedCosmetics: state.unlockedCosmetics,
        equippedBall: state.equippedBall,
        equippedTrail: state.equippedTrail,
        equippedGoalFx: state.equippedGoalFx,
        equippedButtonFinish: state.equippedButtonFinish,
        equippedGoalStyle: state.equippedGoalStyle,
        equippedPitchFx: state.equippedPitchFx,
        equippedTitle: state.equippedTitle,
      });
      if (res && res.success && res.profile) {
        const creditedP = typeof res.creditedPrestige === "number" ? res.creditedPrestige : sendP;
        const creditedX = typeof res.creditedXp === "number" ? res.creditedXp : sendX;
        state.pendingPrestigeDelta = Math.max(0, state.pendingPrestigeDelta - creditedP);
        state.pendingXpDelta = Math.max(0, state.pendingXpDelta - creditedX);
        mergeServerProfile(res.profile, { flushedPrestige: creditedP });
      }
      return res;
    } catch (_) {
      return null;
    } finally {
      syncInFlight = false;
    }
  }

  function unlockCosmetic(cosmeticId, onlineEloPeak) {
    const item = COSMETICS_BY_ID.get(cosmeticId);
    if (!item) return { success: false, error: "Cosmético inexistente." };
    if (state.unlockedCosmetics.includes(cosmeticId)) {
      return { success: true, alreadyUnlocked: true };
    }

    let cost = item.cost || 0;
    if (item.freeAtDiv === "gold" && Number(onlineEloPeak || 0) >= 1200) cost = 0;
    if ((state.prestige || 0) < cost) {
      return { success: false, error: `Necesitás ${cost} pts de Prestigio (tenés ${state.prestige || 0}).` };
    }

    // Ejecución optimista instantánea (0 ms): descuenta, desbloquea y guarda localmente sin esperar al servidor
    state.prestige = (state.prestige || 0) - cost;
    state.unlockedCosmetics.push(cosmeticId);
    state.localSpentPrestige = (state.localSpentPrestige || 0) + cost;
    state.localCosmeticTouched = true;
    saveState();
    if (BG.Achievements && typeof BG.Achievements.onCosmeticUnlocked === "function") {
      const nonDefault = state.unlockedCosmetics.filter((id) => !DEFAULT_UNLOCKED.includes(id)).length;
      BG.Achievements.onCosmeticUnlocked(nonDefault);
    }

    // Sincronización en segundo plano para todas las categorías sin bloquear la UI
    if (BG.Online && typeof BG.Online.unlockCosmetic === "function") {
      (async () => {
        try {
          await syncWithServer({ forceCosmetics: true });
          const res = await BG.Online.unlockCosmetic(cosmeticId);
          if (res && res.success && res.profile) {
            state.localSpentPrestige = Math.max(0, (state.localSpentPrestige || 0) - cost);
            if (typeof res.profile.prestige === "number") {
              state.lastServerPrestige = res.profile.prestige;
            }
            saveState();
          }
        } catch (_) {}
      })();
    }

    return { success: true };
  }

  function hasCosmetic(id) {
    const item = COSMETICS_BY_ID.get(id);
    if (item && item.dlcId) {
      return !!(BG.Edition && typeof BG.Edition.hasDlc === "function" && BG.Edition.hasDlc(item.dlcId));
    }
    return state.unlockedCosmetics.includes(id);
  }

  function safeEquipped(curId, fallbackId) {
    return curId && hasCosmetic(curId) ? curId : fallbackId;
  }

  function equipCosmetic(cosmeticId) {
    const item = COSMETICS_BY_ID.get(cosmeticId);
    if (!item) return { success: false, error: "Cosmético inexistente." };
    if (!hasCosmetic(cosmeticId)) {
      return { success: false, error: item.dlcId ? "Activá el pack DLC correspondiente para equipar este artículo." : "Primero debés desbloquear este cosmético." };
    }
    if (item.kind === "ball") state.equippedBall = cosmeticId;
    else if (item.kind === "trail") state.equippedTrail = cosmeticId;
    else if (item.kind === "goal_fx") state.equippedGoalFx = cosmeticId;
    else if (item.kind === "btn_finish") state.equippedButtonFinish = cosmeticId;
    else if (item.kind === "goal_style") state.equippedGoalStyle = cosmeticId;
    else if (item.kind === "pitch_fx") state.equippedPitchFx = cosmeticId;
    else if (item.kind === "title") state.equippedTitle = cosmeticId;
    state.localCosmeticTouched = true;
    saveState();

    // Replicar en segundo plano para todas las categorías 3D sin frenar el clic
    if (
      BG.Online &&
      typeof BG.Online.equipCosmetic === "function" &&
      (item.kind === "ball" || item.kind === "trail" || item.kind === "goal_fx" || item.kind === "btn_finish" || item.kind === "goal_style")
    ) {
      BG.Online.equipCosmetic(cosmeticId).catch(() => {});
    }
    return { success: true };
  }

  function getDailyMission() {
    ensureFreshPeriods();
    const def = getActiveDailyDef();
    return {
      ...def,
      progress: Math.min(state.daily.progress || 0, def.target),
      completed: !!state.daily.completed,
      rerolled: !!state.daily.rerolled,
      canReroll: !state.daily.completed && !state.daily.rerolled,
    };
  }

  function getUnifiedWeeklyMissions() {
    ensureFreshPeriods();
    const stW = state.weekly.stats || emptyWeeklyStats();
    const claimed = Array.isArray(state.weekly.missionsClaimed) ? state.weekly.missionsClaimed : [];
    return pickUnifiedWeeklyDefs(state.weekly.weekId).map((m) => {
      const done = claimed.includes(m.id);
      const rawVal = metricValueFromWeeklyStats(stW, m.metric);
      const progress = done ? m.target : Math.min(rawVal, m.target);
      return {
        ...m,
        progress,
        completed: done,
      };
    });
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

  function getFlashEvent() {
    ensureFreshPeriods();
    const info = currentFlashBucket();
    const fe = state.flashEvent || defaultFlashFor(info);
    const def = FLASH_BY_ID.get(fe.eventId) || info.def;
    return {
      ...def,
      bucketId: info.bucketId,
      hoursLeft: info.hoursLeft,
      progress: Math.min(fe.progress || 0, def.target),
      completed: !!fe.completed,
      totalCompleted: Number(state.flashEventsCompleted) || 0,
    };
  }

  function getBallPhysics(ballId) {
    const item = COSMETICS_BY_ID.get(ballId || "ball_classic");
    if (item && item.kind === "ball" && item.phys) {
      return {
        ballFrictionMult: Number(item.phys.ballFrictionMult) || 1.0,
        bounceMult: Number(item.phys.bounceMult) || 1.0,
        loftMult: Number(item.phys.loftMult) || 1.0,
        restitutionMult: Number(item.phys.restitutionMult) || 1.0,
      };
    }
    return { ballFrictionMult: 1.0, bounceMult: 1.0, loftMult: 1.0, restitutionMult: 1.0 };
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
    rerollDailyMission,
    getUnifiedWeeklyMissions,
    getWeeklyConsistency,
    getFlashEvent,
    getCatalog: () => COSMETICS_CATALOG.slice(),
    getBallPhysics,
    hasCosmetic,
    getEquippedBall: () => safeEquipped(state.equippedBall, "ball_classic"),
    getEquippedTrail: () => safeEquipped(state.equippedTrail, "trail_classic"),
    getEquippedGoalFx: () => safeEquipped(state.equippedGoalFx, "goal_classic"),
    getEquippedButtonFinish: () => safeEquipped(state.equippedButtonFinish, "finish_classic"),
    getEquippedGoalStyle: () => safeEquipped(state.equippedGoalStyle, "net_classic"),
    getEquippedPitchFx: () => safeEquipped(state.equippedPitchFx, "pfx_classic"),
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
