/**
 * BotonGame - Sistema de 20 Logros (Local + Puente Automático a Steam Achievements)
 * - Guarda progreso y fecha de desbloqueo en localStorage.
 * - Muestra notificación flotante estilo Steam con sonido al desbloquear cada logro.
 * - Si existe window.BotonSteam.unlockAchievement(steamApiName), sincroniza automáticamente con Steamworks.
 */
window.BotonGame = window.BotonGame || {};

(function (BG) {
  "use strict";

  const STORAGE_KEY = "botonfutbol_achievements_v1";

  const ACHIEVEMENTS = [
    { id: "ACH_FIRST_GOAL",        icon: "⚽", name: "Primer Grito",            desc: "Convertí tu primer gol en un partido oficial o amistoso." },
    { id: "ACH_FIRST_WIN",         icon: "🎉", name: "Primera Victoria",        desc: "Ganá tu primer partido contra la IA." },
    { id: "ACH_CLEAN_SHEET",       icon: "🧤", name: "Valla Invicta",           desc: "Ganá un partido sin recibir goles." },
    { id: "ACH_GOLEADA",           icon: "🔥", name: "Aplanadora",              desc: "Convertí 5 o más goles en un mismo partido." },
    { id: "ACH_FAIR_PLAY",         icon: "🤝", name: "Juego Limpio",            desc: "Ganá un partido completo sin recibir tarjetas amarillas ni rojas." },
    { id: "ACH_BEAT_PRO",          icon: "🤖", name: "Doma de IA Profesional",  desc: "Vencé a la IA en Nivel 4 (Profesional) o superior." },
    { id: "ACH_BEAT_MASTER",       icon: "👑", name: "Leyenda del Tablero",     desc: "Derrotá a la IA en Nivel 5 (Maestro)." },
    { id: "ACH_SHOOTOUT_WIN",      icon: "🎯", name: "Nervios de Acero",        desc: "Ganá una tanda de penales oficial." },
    { id: "ACH_OVER_THE_WALL",     icon: "🧱", name: "Especialista en Tiro Libre", desc: "Superá el desafío 'Por arriba de la barrera'." },
    { id: "ACH_KEEPER_WALL",       icon: "🛡️", name: "Muralla en los Penales",  desc: "Superá el desafío 'Tapada Decisiva' atajando un penal." },
    { id: "ACH_CHALLENGES_5",      icon: "🥉", name: "Entrenamiento en Marcha", desc: "Completá 5 desafíos distintos." },
    { id: "ACH_CHALLENGES_ALL",    icon: "🏆", name: "Maestro de Desafíos",     desc: "Completá los 28 desafíos del modo entrenamiento." },
    { id: "ACH_ALL_STADIUMS",      icon: "🏟️", name: "Trotamundos de Mesa",     desc: "Jugá al menos un partido en las 5 mesas/estadios." },
    { id: "ACH_CUSTOM_CLUB",       icon: "🛠️", name: "Presidente Fundador",     desc: "Creá y guardá tu propio club personalizado." },
    { id: "ACH_PROMOTION",         icon: "🔺", name: "Ascenso Merecido",        desc: "Lográ un ascenso de división en Carrera 3 Ligas." },
    { id: "ACH_CHAMP_C",           icon: "🥉", name: "Campeón de Liga C",       desc: "Salí campeón de la Liga C." },
    { id: "ACH_CHAMP_B",           icon: "🥈", name: "Campeón de Liga B",       desc: "Salí campeón de la Liga B." },
    { id: "ACH_CHAMP_A",           icon: "🏆", name: "Rey de la Liga A",        desc: "Conquistá el título máximo de la Liga A." },
    { id: "ACH_NATIONAL_CUP",      icon: "🏅", name: "Dueño de la Copa",        desc: "Ganá la Copa Nacional de 36 clubes." },
    { id: "ACH_VETERAN_10",        icon: "⭐", name: "Veterano de la Mesa",     desc: "Completá 10 partidos en cualquier modo." },
  ];

  const BY_ID = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === "object") {
        if (!parsed.unlocked) parsed.unlocked = {};
        if (!parsed.meta) parsed.meta = { matchesPlayed: 0, themesPlayed: [] };
        return parsed;
      }
    } catch (_) {}
    return { unlocked: {}, meta: { matchesPlayed: 0, themesPlayed: [] } };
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

  function onMatchFinished(st) {
    if (!st || st.challenge) return;
    const state = loadState();
    state.meta.matchesPlayed = (state.meta.matchesPlayed || 0) + 1;
    saveState(state);
    if (state.meta.matchesPlayed >= 10) unlock("ACH_VETERAN_10");

    if (st.mode !== "ai") return;
    const userTeam = 1 - st.aiTeam;
    const aiTeam = st.aiTeam;
    const uScore = st.teams[userTeam].score;
    const aScore = st.teams[aiTeam].score;
    const uWonShootout = !!(st.shootout && st.shootout.winner === userTeam);
    const uWon = uScore > aScore || uWonShootout;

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
    }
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

  function onCareerSeasonEnded(summary, userTeam) {
    if (!summary) return;
    if (summary.userOutcome === "promoted" || summary.userOutcome === "champion_b_promoted" || summary.userOutcome === "champion_c_promoted") {
      unlock("ACH_PROMOTION");
    }
    if (summary.championC === userTeam) unlock("ACH_CHAMP_C");
    if (summary.championB === userTeam) unlock("ACH_CHAMP_B");
    if (summary.championA === userTeam) unlock("ACH_CHAMP_A");
    if (summary.cupChampion === userTeam) unlock("ACH_NATIONAL_CUP");
  }

  function onCustomClubSaved() {
    unlock("ACH_CUSTOM_CLUB");
  }

  function openModal() {
    const dlg = document.getElementById("modalAchievements");
    const body = document.getElementById("achievementsModalBody");
    const sub = document.getElementById("achievementsModalSub");
    if (!dlg || !body) return;
    const st = getStats();
    const pct = Math.round((st.count / st.total) * 100);
    if (sub) sub.textContent = `${st.count} / ${st.total} logros desbloqueados (${pct}%) — Sincronizados localmente y listos para Steam.`;
    body.innerHTML = `<div class="ach-grid">${st.list.map((a) => `
      <div class="ach-card ${a.unlocked ? "is-unlocked" : ""}">
        <div class="ach-card-icon">${a.icon}</div>
        <div class="ach-card-info">
          <div class="ach-card-name">${a.name} ${a.unlocked ? '<span style="color:#34d399;font-size:0.72rem;">✓</span>' : '<span style="color:#64748b;font-size:0.72rem;">🔒</span>'}</div>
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
    onMatchFinished,
    onChallengeCompleted,
    onCareerSeasonEnded,
    onCustomClubSaved,
    openModal,
    closeModal,
  };
})(window.BotonGame);
