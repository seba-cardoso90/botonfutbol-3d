/**
 * BotonGame - Sistema de 40 Logros (Local + Puente Automático a Steam Achievements)
 * - Guarda progreso y fecha de desbloqueo en localStorage.
 * - Muestra notificación flotante estilo Steam con sonido al desbloquear cada logro.
 * - Si existe window.BotonSteam.unlockAchievement(steamApiName), sincroniza automáticamente con Steamworks.
 */
window.BotonGame = window.BotonGame || {};

(function (BG) {
  "use strict";

  const STORAGE_KEY = "botonfutbol_achievements_v1";
  let activeFilter = "all";

  const ACHIEVEMENTS = [
    // Partidos y Destreza (Cortos / Medios / Épicos)
    { id: "ACH_FIRST_GOAL",        cat: "match",  tier: "short", icon: "⚽", name: "Primer Grito",              desc: "Convertí tu primer gol en un partido oficial o amistoso." },
    { id: "ACH_FIRST_WIN",         cat: "match",  tier: "short", icon: "🎉", name: "Primera Victoria",          desc: "Ganá tu primer partido contra la IA." },
    { id: "ACH_CLEAN_SHEET",       cat: "match",  tier: "mid",   icon: "🧤", name: "Valla Invicta",             desc: "Ganá un partido sin recibir goles." },
    { id: "ACH_GOLEADA",           cat: "match",  tier: "mid",   icon: "🔥", name: "Aplanadora",                desc: "Convertí 5 o más goles en un mismo partido." },
    { id: "ACH_FAIR_PLAY",         cat: "match",  tier: "mid",   icon: "🤝", name: "Juego Limpio",              desc: "Ganá un partido completo sin recibir tarjetas amarillas ni rojas." },
    { id: "ACH_BEAT_PRO",          cat: "match",  tier: "mid",   icon: "🤖", name: "Doma de IA Profesional",    desc: "Vencé a la IA en Nivel 4 (Profesional) o superior." },
    { id: "ACH_BEAT_MASTER",       cat: "match",  tier: "epic",  icon: "👑", name: "Leyenda del Tablero",       desc: "Derrotá a la IA en Nivel 5 (Maestro)." },
    { id: "ACH_SHOOTOUT_WIN",      cat: "match",  tier: "mid",   icon: "🎯", name: "Nervios de Acero",          desc: "Ganá una tanda de penales oficial." },
    { id: "ACH_CROSSBAR_1",        cat: "match",  tier: "short", icon: "🪵", name: "¡Al Travesaño!",            desc: "Estrellá un remate directo en el travesaño del arco rival." },
    { id: "ACH_CROSSBAR_3_MATCH",  cat: "match",  tier: "epic",  icon: "🎯", name: "Maldición del Travesaño",   desc: "Pegá 3 tiros en el travesaño en un mismo partido." },
    { id: "ACH_WOODWORK_GOAL",     cat: "match",  tier: "short", icon: "💥", name: "Palo y Adentro",            desc: "Convertí un gol después de que la pelota pegue en el palo o travesaño." },
    { id: "ACH_HAT_TRICK",         cat: "match",  tier: "mid",   icon: "🎩", name: "Hat-Trick de Botón",        desc: "Convertí 3 goles con el mismo jugador en un solo partido." },
    { id: "ACH_CORNER_GOAL",       cat: "match",  tier: "mid",   icon: "🚩", name: "Gol de Córner",             desc: "Convertí un gol directo ejecutando un tiro de esquina." },
    { id: "ACH_FREEKICK_GOAL",     cat: "match",  tier: "mid",   icon: "🧱", name: "Gol de Tiro Libre",         desc: "Convertí un gol directo de tiro libre durante un partido." },
    { id: "ACH_GK_SAVE_CATCH",     cat: "match",  tier: "short", icon: "🧤", name: "Manos de Hierro",           desc: "Lográ que tu golero atrape la pelota encima dentro de su área." },
    { id: "ACH_COMEBACK_WIN",      cat: "match",  tier: "mid",   icon: "🔄", name: "Remontada Épica",           desc: "Ganá un partido contra la IA tras ir perdiendo por 2 o más goles." },
    { id: "ACH_LAST_PLAY_GOAL",    cat: "match",  tier: "mid",   icon: "⏱️", name: "Agónico en Última Jugada",  desc: "Convertí un gol en tiempo cumplido (Última Jugada)." },
    { id: "ACH_DIRECT_RED_WIN",    cat: "match",  tier: "epic",  icon: "🟥", name: "Con Uno Menos",             desc: "Ganá un partido contra la IA habiendo sufrido al menos una expulsión." },

    // Carrera 3 Ligas y Copa Nacional
    { id: "ACH_PROMOTION",         cat: "career", tier: "mid",   icon: "🔺", name: "Ascenso Merecido",          desc: "Lográ un ascenso de división en Carrera 3 Ligas." },
    { id: "ACH_CHAMP_C",           cat: "career", tier: "mid",   icon: "🥉", name: "Campeón de Liga C",         desc: "Salí campeón de la Liga C." },
    { id: "ACH_CHAMP_B",           cat: "career", tier: "mid",   icon: "🥈", name: "Campeón de Liga B",         desc: "Salí campeón de la Liga B." },
    { id: "ACH_CHAMP_A",           cat: "career", tier: "epic",  icon: "🏆", name: "Rey de la Liga A",          desc: "Conquistá el título máximo de la Liga A." },
    { id: "ACH_NATIONAL_CUP",      cat: "career", tier: "epic",  icon: "🏅", name: "Dueño de la Copa",          desc: "Ganá la Copa Nacional de 36 clubes." },
    { id: "ACH_C_TO_A_CHAMP",      cat: "career", tier: "epic",  icon: "🚀", name: "Desde el Barro a la Gloria",desc: "Salí campeón de la Liga A en una Carrera iniciada desde la Liga C." },
    { id: "ACH_TRIPLE_CROWN_DIVS", cat: "career", tier: "epic",  icon: "👑", name: "Conquistador de las 3 Ligas",desc: "Ganaste los títulos de Liga C, Liga B y Liga A." },
    { id: "ACH_DOUBLE_SEASON",     cat: "career", tier: "epic",  icon: "🏆", name: "El Doblete Histórico",      desc: "Ganaste la Liga A y la Copa Nacional en la misma temporada." },
    { id: "ACH_DYNASTY_3",         cat: "career", tier: "mid",   icon: "🔥", name: "Tricampeón de Primera",     desc: "Ganaste la Liga A 3 temporadas consecutivas." },
    { id: "ACH_DYNASTY_5",         cat: "career", tier: "epic",  icon: "🌟", name: "Pentacampeón Inmortal",     desc: "Ganaste la Liga A 5 temporadas consecutivas." },
    { id: "ACH_INVINCIBLE_SEASON", cat: "career", tier: "epic",  icon: "🛡️", name: "Temporada Invicta",         desc: "Completá una temporada de liga sin perder ningún partido (0 derrotas)." },

    // Desafíos, Trayectoria y Colección
    { id: "ACH_OVER_THE_WALL",     cat: "meta",   tier: "short", icon: "🧱", name: "Especialista en Tiro Libre",desc: "Superá el desafío 'Por arriba de la barrera'." },
    { id: "ACH_KEEPER_WALL",       cat: "meta",   tier: "short", icon: "🛡️", name: "Muralla en los Penales",    desc: "Superá el desafío 'Tapada Decisiva' atajando un penal." },
    { id: "ACH_CHALLENGES_5",      cat: "meta",   tier: "short", icon: "🥉", name: "Entrenamiento en Marcha",   desc: "Completá 5 desafíos distintos." },
    { id: "ACH_CHALLENGES_ALL",    cat: "meta",   tier: "epic",  icon: "🏆", name: "Maestro de Desafíos",       desc: "Completá los 28 desafíos del modo entrenamiento." },
    { id: "ACH_ALL_STADIUMS",      cat: "meta",   tier: "short", icon: "🏟️", name: "Trotamundos de Mesa",       desc: "Jugá al menos un partido en las 5 mesas/estadios." },
    { id: "ACH_CUSTOM_CLUB",       cat: "meta",   tier: "short", icon: "🛠️", name: "Presidente Fundador",       desc: "Creá y guardá tu propio club personalizado." },
    { id: "ACH_VETERAN_10",        cat: "meta",   tier: "short", icon: "⭐", name: "Veterano de la Mesa",       desc: "Completá 10 partidos en cualquier modo." },
    { id: "ACH_VETERAN_50",        cat: "meta",   tier: "epic",  icon: "🏟️", name: "Leyenda de 50 Partidos",    desc: "Completá 50 partidos oficiales o amistosos." },
    { id: "ACH_WIN_STREAK_5",      cat: "meta",   tier: "mid",   icon: "⚡", name: "Racha Imparable (5)",       desc: "Ganá 5 partidos consecutivos contra la IA." },
    { id: "ACH_GOALS_50",          cat: "meta",   tier: "mid",   icon: "⚽", name: "Artillero Histórico (50)",  desc: "Alcanzá los 50 goles acumulados a favor en tus partidos." },
    { id: "ACH_COLLECTOR_10",      cat: "meta",   tier: "mid",   icon: "🎁", name: "Coleccionista 3D",          desc: "Canjeá al menos 10 premios en la Tienda de Prestigio." },
  ];

  const BY_ID = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === "object") {
        if (!parsed.unlocked) parsed.unlocked = {};
        if (!parsed.meta) parsed.meta = {};
        parsed.meta = Object.assign({ matchesPlayed: 0, themesPlayed: [], goalsScored: 0, winStreak: 0, consecutiveTitlesA: 0 }, parsed.meta);
        return parsed;
      }
    } catch (_) {}
    return { unlocked: {}, meta: { matchesPlayed: 0, themesPlayed: [], goalsScored: 0, winStreak: 0, consecutiveTitlesA: 0 } };
  }

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  const toastQueue = [];
  let toastShowing = false;

  function showAchievementToast(def) {
    toastQueue.push(def);
    if (!toastShowing) drainToastQueue();
  }

  function drainToastQueue() {
    if (toastQueue.length === 0) {
      toastShowing = false;
      return;
    }
    toastShowing = true;
    const def = toastQueue.shift();

    let box = document.getElementById("achievementToastPopup");
    if (!box) {
      box = document.createElement("div");
      box.id = "achievementToastPopup";
      box.className = "ach-toast-popup";
      document.body.appendChild(box);
    }
    box.innerHTML = `
      <div class="ach-toast-icon">${def.icon}</div>
      <div class="ach-toast-body">
        <div class="ach-toast-kicker">🏆 LOGRO DESBLOQUEADO</div>
        <div class="ach-toast-name">${def.name}</div>
        <div class="ach-toast-desc">${def.desc}</div>
      </div>`;
    box.classList.add("is-visible");
    if (window.BotonSound && typeof window.BotonSound.playChallengeWin === "function") {
      window.BotonSound.playChallengeWin();
    }
    setTimeout(() => {
      box.classList.remove("is-visible");
      setTimeout(drainToastQueue, 380);
    }, 3400);
  }

  function unlock(id) {
    const def = BY_ID.get(id);
    if (!def) return false;
    const state = loadState();
    if (state.unlocked[id]) return false;
    state.unlocked[id] = { at: Date.now() };
    saveState(state);

    // Puente automático hacia Steamworks cuando corre en Steam
    if (window.BotonSteam && typeof window.BotonSteam.unlockAchievement === "function") {
      try {
        window.BotonSteam.unlockAchievement(id);
      } catch (_) {}
    }

    showAchievementToast(def);
    syncBadgeCount();
    return true;
  }

  function getStats() {
    const state = loadState();
    const list = ACHIEVEMENTS.map((a) => ({
      ...a,
      unlocked: !!state.unlocked[a.id],
      unlockedAt: state.unlocked[a.id] ? state.unlocked[a.id].at : null,
    }));
    const count = list.filter((a) => a.unlocked).length;
    return { count, total: ACHIEVEMENTS.length, list, meta: state.meta };
  }

  function syncBadgeCount() {
    const el = document.getElementById("btnHeaderAchievements");
    if (!el) return;
    const st = getStats();
    const raw = `🏅 Logros (${st.count}/${st.total})`;
    el.textContent = window.BotonI18n ? window.BotonI18n.tr(raw) : raw;
  }

  function recordMatchStarted(themeId) {
    if (!themeId) return;
    const state = loadState();
    if (!Array.isArray(state.meta.themesPlayed)) state.meta.themesPlayed = [];
    if (!state.meta.themesPlayed.includes(themeId)) {
      state.meta.themesPlayed.push(themeId);
      saveState(state);
    }
    if (state.meta.themesPlayed.length >= 5) {
      unlock("ACH_ALL_STADIUMS");
    }
  }

  function onGoalScoredByUser() {
    unlock("ACH_FIRST_GOAL");
  }

  function onShotResolvedByUser(st, tr, outcome, userTeamOpt) {
    if (!st || !tr || st.challenge) return;
    const userTeam = typeof userTeamOpt === "number" ? userTeamOpt : (st.mode === "ai" ? (1 - st.aiTeam) : null);
    const shTeam = tr.shooterTeam;

    if (tr.hitCrossbar && (userTeam === null || shTeam === userTeam)) {
      if (!st.teamCrossbars) st.teamCrossbars = [0, 0];
      st.teamCrossbars[shTeam] = (st.teamCrossbars[shTeam] || 0) + 1;
      unlock("ACH_CROSSBAR_1");
      if (st.teamCrossbars[shTeam] >= 3) unlock("ACH_CROSSBAR_3_MATCH");
    }

    if (outcome && outcome.kind === "goal" && (userTeam === null || shTeam === userTeam)) {
      unlock("ACH_FIRST_GOAL");
      if (tr.hitPost || tr.hitCrossbar) unlock("ACH_WOODWORK_GOAL");
      if (outcome.isOvertimeFinalPlay) unlock("ACH_LAST_PLAY_GOAL");
      if (tr.shotType === "corner") unlock("ACH_CORNER_GOAL");
      if (tr.shotType === "freekick") unlock("ACH_FREEKICK_GOAL");

      const shBtn = st.buttons && tr.shooterId ? st.buttons.find((b) => b.id === tr.shooterId) : null;
      if (shBtn && Array.isArray(st.matchEvents)) {
        const playerGoals = st.matchEvents.filter((e) => e.type === "goal" && e.teamIdx === shTeam && e.playerName === shBtn.name).length;
        if (playerGoals >= 3) unlock("ACH_HAT_TRICK");
      }
    }

    if (outcome && outcome.kind === "gk_catch" && (userTeam === null || outcome.team === userTeam)) {
      unlock("ACH_GK_SAVE_CATCH");
    }
  }

  function onMatchFinished(st) {
    if (!st || st.challenge) return;
    const state = loadState();
    state.meta.matchesPlayed = (state.meta.matchesPlayed || 0) + 1;

    if (st.mode === "ai") {
      const userTeam = 1 - st.aiTeam;
      const aiTeam = st.aiTeam;
      const uScore = st.teams[userTeam].score;
      const aScore = st.teams[aiTeam].score;
      const uWonShootout = !!(st.shootout && st.shootout.winner === userTeam);
      const uWon = uScore > aScore || uWonShootout;

      state.meta.goalsScored = (state.meta.goalsScored || 0) + (Number(uScore) || 0);
      state.meta.winStreak = uWon ? ((state.meta.winStreak || 0) + 1) : 0;
      saveState(state);

      if (state.meta.matchesPlayed >= 10) unlock("ACH_VETERAN_10");
      if (state.meta.matchesPlayed >= 50) unlock("ACH_VETERAN_50");
      if (state.meta.goalsScored >= 50) unlock("ACH_GOALS_50");
      if (state.meta.winStreak >= 5) unlock("ACH_WIN_STREAK_5");

      if (uScore > 0) unlock("ACH_FIRST_GOAL");
      if (uScore >= 5) unlock("ACH_GOLEADA");

      if (uWon) {
        unlock("ACH_FIRST_WIN");
        if (aScore === 0) unlock("ACH_CLEAN_SHEET");
        if ((st.teams[userTeam].yellows || 0) === 0 && (st.teams[userTeam].reds || 0) === 0) {
          unlock("ACH_FAIR_PLAY");
        }
        if ((st.aiDifficulty || 1) >= 4) unlock("ACH_BEAT_PRO");
        if ((st.aiDifficulty || 1) >= 5) unlock("ACH_BEAT_MASTER");
        if (uWonShootout) unlock("ACH_SHOOTOUT_WIN");
        if (st.teamMaxDeficit && (st.teamMaxDeficit[userTeam] || 0) >= 2) unlock("ACH_COMEBACK_WIN");
        if ((st.teams[userTeam].reds || 0) >= 1) unlock("ACH_DIRECT_RED_WIN");
      }
      return;
    }

    saveState(state);
    if (state.meta.matchesPlayed >= 10) unlock("ACH_VETERAN_10");
    if (state.meta.matchesPlayed >= 50) unlock("ACH_VETERAN_50");
  }

  function onChallengeCompleted(challengeId) {
    if (challengeId === "fk_wall_classic") unlock("ACH_OVER_THE_WALL");
    if (challengeId === "pen_save_one_of_two" || challengeId === "pen_save_3") unlock("ACH_KEEPER_WALL");
    if (BG.Challenges && typeof BG.Challenges.getStats === "function") {
      const s = BG.Challenges.getStats();
      if (s.completed >= 5) unlock("ACH_CHALLENGES_5");
      if (s.completed >= s.total && s.total >= 20) unlock("ACH_CHALLENGES_ALL");
    }
  }

  function onCareerSeasonEnded(summary, userTeam, champ) {
    if (!summary) return;
    if (summary.userOutcome === "promoted" || summary.userOutcome === "champion_b_promoted" || summary.userOutcome === "champion_c_promoted") {
      unlock("ACH_PROMOTION");
    }
    if (summary.championC === userTeam) unlock("ACH_CHAMP_C");
    if (summary.championB === userTeam) unlock("ACH_CHAMP_B");
    if (summary.championA === userTeam) unlock("ACH_CHAMP_A");
    if (summary.cupChampion === userTeam) unlock("ACH_NATIONAL_CUP");

    const startDiv = (champ && champ.startDivision)
      || (champ && Array.isArray(champ.seasonHistory) && champ.seasonHistory.length > 0
        ? champ.seasonHistory[champ.seasonHistory.length - 1].userDivision
        : null);
    if (summary.championA === userTeam && startDiv === "C") {
      unlock("ACH_C_TO_A_CHAMP");
    }
    if (summary.championA === userTeam && summary.cupChampion === userTeam) {
      unlock("ACH_DOUBLE_SEASON");
    }

    const stState = loadState();
    stState.meta.consecutiveTitlesA = summary.championA === userTeam ? ((stState.meta.consecutiveTitlesA || 0) + 1) : 0;
    let histStreak = 0;
    if (champ && Array.isArray(champ.seasonHistory)) {
      for (let i = 0; i < champ.seasonHistory.length; i++) {
        if (champ.seasonHistory[i].championA === userTeam) histStreak++;
        else break;
      }
    }
    const maxStreakA = Math.max(stState.meta.consecutiveTitlesA, histStreak);
    saveState(stState);
    if (maxStreakA >= 3) unlock("ACH_DYNASTY_3");
    if (maxStreakA >= 5) unlock("ACH_DYNASTY_5");

    const afterState = loadState();
    const cs = champ && champ.careerStats;
    const wonAll3 = (afterState.unlocked.ACH_CHAMP_C && afterState.unlocked.ACH_CHAMP_B && afterState.unlocked.ACH_CHAMP_A)
      || (cs && cs.titlesC > 0 && cs.titlesB > 0 && cs.titlesA > 0);
    if (wonAll3) unlock("ACH_TRIPLE_CROWN_DIVS");

    if (summary.userRecord && summary.userRecord.pj >= 10 && summary.userRecord.p === 0) {
      unlock("ACH_INVINCIBLE_SEASON");
    }
  }

  function onCosmeticUnlocked(nonDefaultCount) {
    if (Number(nonDefaultCount || 0) >= 10) {
      unlock("ACH_COLLECTOR_10");
    }
  }

  function onCustomClubSaved() {
    unlock("ACH_CUSTOM_CLUB");
  }

  function setFilter(cat) {
    activeFilter = cat || "all";
    openModal();
  }

  function openModal() {
    const dlg = document.getElementById("modalAchievements");
    const body = document.getElementById("achievementsModalBody");
    const sub = document.getElementById("achievementsModalSub");
    if (!dlg || !body) return;
    const st = getStats();
    const pct = Math.round((st.count / st.total) * 100);
    if (sub) sub.textContent = `${st.count} / ${st.total} logros desbloqueados (${pct}%) — Sincronizados localmente y listos para Steam.`;

    const tabs = [
      { id: "all", label: `Todos (${st.total})` },
      { id: "match", label: "⚽ Partidos" },
      { id: "career", label: "🏆 Carrera" },
      { id: "meta", label: "🎯 Retos y Trayectoria" },
    ];
    const filtered = st.list.filter((a) => activeFilter === "all" || a.cat === activeFilter);
    const tierLabel = { short: "Corto", mid: "Desafío", epic: "Épico" };

    body.innerHTML = `
      <div class="ach-filter-tabs">
        ${tabs.map((t) => `<button type="button" class="btn btn-xs ${activeFilter === t.id ? "btn-primary" : "btn-outline"}" onclick="BotonGame.Achievements.setFilter('${t.id}')">${t.label}</button>`).join("")}
      </div>
      <div class="ach-grid">${filtered.map((a) => `
        <div class="ach-card ${a.unlocked ? "is-unlocked" : ""}">
          <div class="ach-card-icon">${a.icon}</div>
          <div class="ach-card-info">
            <div class="ach-card-name">
              <span>${a.name}</span>
              <span class="ach-tier-pill is-${a.tier}">${tierLabel[a.tier] || "Logro"}</span>
              ${a.unlocked ? '<span style="color:#34d399;font-size:0.72rem;">✓</span>' : '<span style="color:#64748b;font-size:0.72rem;">🔒</span>'}
            </div>
            <div class="ach-card-desc">${a.desc}</div>
          </div>
        </div>`).join("")}</div>`;
    if (!dlg.open) dlg.showModal();
  }

  function closeModal() {
    const dlg = document.getElementById("modalAchievements");
    if (dlg && dlg.open) dlg.close();
  }

  document.addEventListener("DOMContentLoaded", syncBadgeCount);

  BG.Achievements = {
    ACHIEVEMENTS,
    unlock,
    getStats,
    syncBadgeCount,
    recordMatchStarted,
    onGoalScoredByUser,
    onShotResolvedByUser,
    onMatchFinished,
    onChallengeCompleted,
    onCareerSeasonEnded,
    onCosmeticUnlocked,
    onCustomClubSaved,
    setFilter,
    openModal,
    closeModal,
  };
})(window.BotonGame);
