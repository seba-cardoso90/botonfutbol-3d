/**
 * BotonGame - Interfaz de Usuario, Ciclo 60 FPS y Controlador Interactivo (2.5D + 3D WebGL)
 * Incluye:
 * - Selector de cámara en vivo: 3D Mesa (inclinada) y 2.5D Cenital
 * - Selector de aspecto de botones: Botón físico real vs Retrato del jugador
 * - Formaciones guardadas personalizables (aplicar globalmente + ajustar a mano)
 * - Flecha opcional (fija en 1v1 tras iniciar, conmutable en 1vIA)
 * - Cronómetro de 15 segundos en modo 1 vs 1
 */
window.BotonGame = window.BotonGame || {};

(function (BG) {
  "use strict";

  const C = BG.Physics.CONST;
  const hypot = BG.Physics.hypot;
  const clamp = BG.Physics.clamp;

  let initialized = false;
  let matchState = null;
  let rafId = null;
  let lastFrameTs = 0;
  let lastRenderTs = 0;
  let forceRenderNextFrame = true;
  let recordedShotNum = -1;
  let aiDelayTimer = 0;
  let physicsAccum = 0;
  let lastViewport = null;
  let activeChamp = null;
  let activeChampTab = "standings"; // 'standings' | 'cup' | 'matches' | 'stats'
  let activeChampMatchesSub = "round"; // 'round' | 'results'
  let activeChampStatsSub = "scorers"; // 'scorers' | 'cards' | 'history'
  let activeChampScorerFilter = "all"; // 'all' | 'league' | 'cup'
  let activeChampStatsTeamFilter = "all"; // 'all' | 'mine'
  let lastSeasonStartTs = 0;
  let isSimulatingChampRound = false;
  let activeCareerDivView = "MINE"; // 'MINE' | 'A' | 'B' | 'C' | 'CUP' | 'ALL'
  let activeCareerHistSub = "evolution"; // 'evolution' | 'winners' | 'scorers'
  let champResultsFilter = "all"; // 'all' | 'mine'
  let champSelectedRivals = new Set(); // Equipos rivales elegidos antes de iniciar un campeonato
  let champPickerInitialized = false;
  const ONLINE_MAX_PAUSES = 3;
  const ONLINE_PAUSE_MAX_SEC = 30;
  let activeChallengeCategory = "all";
  let lastChallengeId = null;
  let activeOnlineTab = "play";
  let activeRewardsTab = "shop";
  let activeShopCategory = "all";
  let onlineMyProfile = null;
  let lastOnlineBoardRes = null;
  let onlineLobbyRefreshTimer = null;
  let lastCrowdExcitement = -1;
  let ballModalCloseBound = false;
  let activeCustomizerTab = "ball";

  // Selecciones temporales de 11 inicial por slot de UI (sin sobrescribir predeterminado salvo que se guarde)
  const slotCustomLineups = {}; // { [slotKey]: { team, gk, outfield: [] } }
  let lineupEditor = null;      // { slotKey, teamName, allPlayers: [], gkKey, outfieldKeys: [] }
  let lineupTacticsBoardInst = null;
  let subsEditor = {
    open: false,
    teamIdx: 0,
    outBtnId: null,
    benchIdx: null,
    wasPausedBefore: false,
  };

  const SLOT_SELECT_MAP = {
    quick1: "gameTeam1",
    quick2: "gameTeam2",
    onlineHost: "gameOnlineHostTeam",
    onlineGuest: "gameOnlineGuestTeam",
    champ: "gameChampTeam",
  };

  const SLOT_FORM_MAP = {
    quick1: "gameForm1",
    quick2: "gameForm2",
    onlineHost: "gameOnlineHostForm",
    onlineGuest: "gameOnlineGuestForm",
    champ: "gameChampForm",
  };

  const interaction = {
    hoverButtonId: null,
    draggingButtonId: null,
    draggingBall: false,
    aiming: false,
    aimIsTouch: false,
    aimButtonId: null,
    aimAnchorX: null,
    aimAnchorY: null,
    aimStartClientX: null,
    aimStartClientY: null,
    aimDirX: 0,
    aimDirY: 0,
    aimPower01: 0,
  };

  const _elCache = new Map();
  let lastClockKey = "";
  let lastSetupTimerKey = "";
  let lastToastKey = "";
  let lastAimHudKey = "";
  let lastHudTeamsKey = "";
  let eventsLogOnlyRelevant = true;
  let lastAnimatedLogKey = "";
  let scoreGoalFlashTimer = null;
  let matchTutorialScheduled = false;
  let lastTexRev3D = -1;
  let lastTexRev2D = -1;
  let tossFlipTimerId = null;
  let lastTossRenderKey = "";
  let onlineRemoteQueue = [];
  let pendingRemoteShotResult = null;
  let lastRemoteActionTs = 0;
  let lastRemotePollNudgeTs = 0;

  function drainOnlineRemoteQueue() {
    if (!matchState || matchState.mode !== "online" || matchState.phase === "RESOLVING") return;
    if (pendingRemoteShotResult && BG.Online && typeof BG.Online.applyFullStateSnapshot === "function") {
      const snap = pendingRemoteShotResult;
      pendingRemoteShotResult = null;
      BG.Online.applyFullStateSnapshot(matchState, snap);
      forceRenderNextFrame = true;
      syncHud();
    }
    let guard = 0;
    while (onlineRemoteQueue.length > 0 && matchState && matchState.phase !== "RESOLVING" && guard < 12) {
      guard++;
      const nextAct = onlineRemoteQueue.shift();
      handleRemoteOnlineAction(nextAct, true);
    }
  }

  function clearTossFlipTimers() {
    if (tossFlipTimerId !== null) {
      clearTimeout(tossFlipTimerId);
      tossFlipTimerId = null;
    }
    lastTossRenderKey = "";
  }

  function el(id) {
    const cached = _elCache.get(id);
    if (cached && cached.isConnected) return cached;
    const node = document.getElementById(id);
    if (node) _elCache.set(id, node);
    return node;
  }

  function getBootstrapTeams() {
    if (window.state && window.state.bootstrap && Array.isArray(window.state.bootstrap.equipos)) {
      return window.state.bootstrap.equipos;
    }
    return [];
  }

  function getBadgeUrl(teamName) {
    if (typeof window.getTeamBadgeUrl === "function") {
      return window.getTeamBadgeUrl(teamName) || "";
    }
    return "";
  }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function escapeJs(s) {
    return String(s == null ? "" : s)
      .replace(/\\/g, "\\\\")
      .replace(/'/g, "\\'")
      .replace(/"/g, "&quot;")
      .replace(/\r/g, "\\r")
      .replace(/\n/g, "\\n");
  }

  function populateTeamSelectors() {
    const ids = ["gameTeam1", "gameTeam2", "gameOnlineHostTeam", "gameOnlineGuestTeam", "gameChampTeam"];
    const selects = ids.map((id) => el(id)).filter(Boolean);
    if (selects.length === 0) return;

    const equipos = getBootstrapTeams()
      .slice()
      .sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
    if (equipos.length === 0) return;

    const html = equipos
      .map((e) => `<option value="${escapeHtml(e.nombre)}">${escapeHtml(e.nombre)}${e.entrenador ? ` (${escapeHtml(e.entrenador)})` : ""}</option>`)
      .join("");

    const findOrFirst = (preferred, fallbackIdx) => {
      for (const name of preferred) {
        const hit = equipos.find((e) => (e.nombre || "").toLowerCase() === name.toLowerCase());
        if (hit) return hit.nombre;
      }
      return (equipos[fallbackIdx] || equipos[0]).nombre;
    };

    selects.forEach((sel, idx) => {
      const prev = sel.value;
      const trLoc = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
      const randomOpt = sel.id === "gameTeam2"
        ? `<option value="__RANDOM__">🎲 ${escapeHtml(trLoc("Rival aleatorio"))}</option>`
        : "";
      sel.innerHTML = randomOpt + html;
      if (prev && (prev === "__RANDOM__" || equipos.some((e) => e.nombre === prev))) {
        sel.value = prev;
      } else {
        sel.value = idx % 2 === 0
          ? findOrFirst(["Mostar Velez", "World BC", "Córcega"], 0)
          : findOrFirst(["Córcega", "World BC", "Mostar Velez"], 1);
      }
    });
    updateLineupBadges();
    syncAllFormSelectsToTeams();
  }

  function syncFormSelectToTeam(slotKey) {
    const selId = SLOT_SELECT_MAP[slotKey];
    const formSelId = SLOT_FORM_MAP[slotKey];
    const teamSel = selId ? el(selId) : null;
    const formSel = formSelId ? el(formSelId) : null;
    if (!teamSel || !formSel) return;
    const teamName = teamSel.value;
    const savedDef = teamName && BG.Attributes && BG.Attributes.loadDefaultLineup
      ? BG.Attributes.loadDefaultLineup(teamName)
      : null;
    const desired = (savedDef && savedDef.formation) || "4.3.3 Saque inicial";
    if (Array.from(formSel.options).some((o) => o.value === desired)) {
      formSel.value = desired;
    } else if (Array.from(formSel.options).some((o) => o.value === "4.3.3 Saque inicial")) {
      formSel.value = "4.3.3 Saque inicial";
    }
  }

  function syncAllFormSelectsToTeams() {
    Object.keys(SLOT_SELECT_MAP).forEach((slotKey) => syncFormSelectToTeam(slotKey));
  }

  function getCustomLineupForSlot(slotKey, teamName) {
    const entry = slotCustomLineups[slotKey];
    if (entry && entry.team === teamName) {
      return {
        gk: entry.gk,
        outfield: entry.outfield.slice(),
        bench: Array.isArray(entry.bench) ? entry.bench.slice() : null,
        formation: entry.formation || "",
      };
    }
    return null;
  }

  function getEffectiveLineupForSlot(slotKey, teamName) {
    return getCustomLineupForSlot(slotKey, teamName) ||
      (BG.Attributes && BG.Attributes.loadDefaultLineup ? BG.Attributes.loadDefaultLineup(teamName) : null);
  }

  function updateLineupBadges() {
    Object.entries(SLOT_SELECT_MAP).forEach(([slotKey, selId]) => {
      const badge = el(`gameLineupBadge_${slotKey}`);
      const sel = el(selId);
      if (!badge || !sel) return;
      const teamName = sel.value;
      const custom = getCustomLineupForSlot(slotKey, teamName);
      const hasDef = !!(BG.Attributes && BG.Attributes.hasDefaultLineup && BG.Attributes.hasDefaultLineup(teamName));
      badge.classList.remove("is-default", "is-custom");
      if (custom) {
        badge.textContent = "✏️ 11 elegido";
        badge.classList.add("is-custom");
      } else if (hasDef) {
        badge.textContent = "⭐ Predeterminado";
        badge.classList.add("is-default");
      } else {
        badge.textContent = "Automático";
      }
    });
  }

  function populateSavedFormationsDropdown() {
    const sel = el("gameQuickFormationSelect");
    if (!sel || !BG.Rules || !BG.Rules.listSavedFormations) return;
    const prev = sel.value;
    const list = BG.Rules.listSavedFormations();
    sel.innerHTML = list
      .map((f) => `<option value="${escapeHtml(f.id)}">${f.custom || f.modifiedBuiltIn ? "⭐ " : ""}${escapeHtml(f.name)}</option>`)
      .join("");
    if (prev && list.some((f) => f.id === prev)) sel.value = prev;
  }

  function refreshAllFormationSelects() {
    if (!BG.Rules || !BG.Rules.listSavedFormations) return;
    const list = BG.Rules.listSavedFormations();
    const ids = ["gameForm1", "gameForm2", "gameOnlineHostForm", "gameOnlineGuestForm", "gameChampForm"];
    ids.forEach((id) => {
      const sel = el(id);
      if (!sel) return;
      const prev = sel.value || "4.3.3 Saque inicial";
      sel.innerHTML = list
        .map((f) => `<option value="${escapeHtml(f.name)}">${f.custom || f.modifiedBuiltIn ? "⭐ " : ""}${escapeHtml(f.name)}</option>`)
        .join("");
      if (list.some((f) => f.name === prev)) sel.value = prev;
      else if (list.some((f) => f.name === "4.3.3 Saque inicial")) sel.value = "4.3.3 Saque inicial";
    });
    populateSavedFormationsDropdown();
  }

  async function fetchTeamPlayers(teamName) {
    try {
      const res = await fetch(`/api/players?team=${encodeURIComponent(teamName)}`);
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch (err) {
      console.error("BotonGame error cargando jugadores:", err);
      return [];
    }
  }

  async function launchConfiguredMatch(opts) {
    if (onlineLobbyRefreshTimer) {
      clearInterval(onlineLobbyRefreshTimer);
      onlineLobbyRefreshTimer = null;
    }
    lastCrowdExcitement = -1;
    const team1Name = opts.team1Name;
    const team2Name = opts.team2Name;
    const form1 = opts.form1 || "4.3.3 Saque inicial";
    const form2 = opts.form2 || "4.3.3 Saque inicial";
    const mode = opts.mode || "ai";
    const aiTeam = opts.aiTeam !== undefined ? opts.aiTeam : 1;
    const aiDifficulty = clamp(Number(opts.aiDifficulty) || 3, 1, 5);
    const matchDurationMin = BG.Rules && BG.Rules.normalizeDurationMin ? BG.Rules.normalizeDurationMin(opts.matchDurationMin) : 15;
    const showAimArrow = opts.showAimArrow !== undefined ? !!opts.showAimArrow : true;
    const defaultCam = BG.Renderer3D && BG.Renderer3D.isAvailable() ? "3d_table" : "2d";

    const [raw1, raw2] = await Promise.all([fetchTeamPlayers(team1Name), fetchTeamPlayers(team2Name)]);
    const suspNames1 = (opts.suspendedTeam1 || []).map((s) => s.player);
    const suspNames2 = (opts.suspendedTeam2 || []).map((s) => s.player);

    const roster1 = BG.Attributes.buildMatchRoster(team1Name, raw1, opts.lineup1 || null, suspNames1, form1);
    const roster2 = BG.Attributes.buildMatchRoster(team2Name, raw2, opts.lineup2 || null, suspNames2, form2);

    const [pal1, pal2] = BG.Attributes.getContrastingTeamPalettes
      ? BG.Attributes.getContrastingTeamPalettes(team1Name, team2Name)
      : [BG.Attributes.getTeamPalette(team1Name, 0), BG.Attributes.getTeamPalette(team2Name, 3)];
    if (window.StandaloneApp && typeof window.StandaloneApp.getClubKitConfig === "function") {
      [[pal1, team1Name], [pal2, team2Name]].forEach(([pal, tName]) => {
        const kit = window.StandaloneApp.getClubKitConfig(tName);
        if (kit && kit.kitPattern && kit.kitPattern !== "solid") {
          pal.kitPattern = kit.kitPattern;
          if (kit.color1) pal.primary = kit.color1;
          if (kit.color2) pal.secondary = kit.color2;
        }
      });
    }

    if (BG.Renderer3D && BG.Renderer3D.resetSceneButtons) {
      BG.Renderer3D.resetSceneButtons();
    }
    if (BG.Replays && BG.Replays.reset) {
      BG.Replays.reset();
    }
    if (BG.AI && typeof BG.AI.cancelAiThinking === "function") BG.AI.cancelAiThinking();
    recordedShotNum = -1;
    physicsAccum = 0;
    lastAnimatedLogKey = "";
    onlineRemoteQueue = [];
    pendingRemoteShotResult = null;
    lastRemoteActionTs = Date.now();
    lastRemotePollNudgeTs = 0;
    clearTossFlipTimers();
    subsEditor.open = false;
    el("gameSubsOverlay")?.classList.add("hidden");
    if (window.StandaloneApp && typeof window.StandaloneApp.applySavedArenaPanelState === "function") {
      window.StandaloneApp.applySavedArenaPanelState();
    }
    if (window.StandaloneApp && typeof window.StandaloneApp.closeArenaSystemMenu === "function") {
      window.StandaloneApp.closeArenaSystemMenu();
    }

    matchState = BG.Rules.createMatchState({
      mode,
      aiTeam,
      aiDifficulty,
      matchDurationMin,
      tossWinner: opts.tossWinner,
      onlineRoom: opts.onlineRoom || null,
      championshipCtx: opts.championshipCtx || null,
      showAimArrow,
      buttonSkin: "uniform",
      cameraMode: defaultCam,
      teams: [
        { name: team1Name, badge: getBadgeUrl(team1Name), palette: pal1, squad11: roster1.starters, bench: roster1.bench, suspended: opts.suspendedTeam1 || [], formation: form1 },
        { name: team2Name, badge: getBadgeUrl(team2Name), palette: pal2, squad11: roster2.starters, bench: roster2.bench, suspended: opts.suspendedTeam2 || [], formation: form2 },
      ],
    });

    if (suspNames1.length > 0 || suspNames2.length > 0) {
      const msg = [
        suspNames1.length > 0 ? `${team1Name}: ${suspNames1.join(", ")}` : "",
        suspNames2.length > 0 ? `${team2Name}: ${suspNames2.join(", ")}` : "",
      ].filter(Boolean).join(" | ");
      if (typeof window.showToast === "function") window.showToast(`⛔ Sancionados esta fecha: ${msg}`, "info");
    }

    el("gameSetupCard")?.classList.add("hidden");
    el("gameArenaWrap")?.classList.remove("hidden");
    el("gameReplayBar")?.classList.add("hidden");
    document.body.classList.add("match-active");

    BG.Rules.applyFormation(matchState, 0, form1);
    BG.Rules.applyFormation(matchState, 1, form2);

    populateSavedFormationsDropdown();
    bindCanvasEventsOnce();
    syncCanvasVisibility();
    if (opts.trainingConfig && BG.Training) {
      BG.Training.applyTrainingToMatchState(matchState, opts.trainingConfig);
    } else if (opts.challengeId && BG.Challenges) {
      BG.Challenges.applyChallengeToMatchState(matchState, opts.challengeId);
    }
    if (!opts.trainingConfig && BG.Achievements && typeof BG.Achievements.recordMatchStarted === "function") {
      BG.Achievements.recordMatchStarted(BG.TableThemes ? BG.TableThemes.getActiveId() : "clasica");
    }
    if (window.BotonSound && typeof window.BotonSound.setCrowdActive === "function") {
      window.BotonSound.setCrowdActive(true);
      window.BotonSound.setCrowdExcitement(opts.challengeId ? 0.35 : 0.15);
    }
    syncHud();
    if (BG.Renderer3D && BG.Renderer3D.markLayoutDirty) BG.Renderer3D.markLayoutDirty();
    requestAnimationFrame(() => {
      if (BG.Renderer3D && BG.Renderer3D.markLayoutDirty) BG.Renderer3D.markLayoutDirty();
      forceRenderNextFrame = true;
    });
    startLoop();
  }

  async function startNewMatch() {
    const team1Name = el("gameTeam1")?.value;
    let team2Name = el("gameTeam2")?.value;
    const mode = el("gameMode")?.value || "ai";
    const aiDifficulty = clamp(Number(el("gameAiDifficulty")?.value) || 3, 1, 5);
    const matchDurationMin = Number(el("gameMatchDuration")?.value) || 15;
    const form1 = el("gameForm1")?.value || "4.3.3 Saque inicial";
    const form2 = mode === "2p" ? (el("gameForm2")?.value || "4.3.3 Saque inicial") : "4.3.3 Saque inicial";
    const showAimArrow = el("gameShowArrowSetup") ? !!el("gameShowArrowSetup").checked : true;
    const trS = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);

    if (!team1Name || !team2Name) {
      if (typeof window.showToast === "function") window.showToast(trS("Elegí dos equipos para comenzar"), "error");
      return;
    }

    const wasRandomRival = team2Name === "__RANDOM__";
    if (wasRandomRival) {
      const poolAll = getBootstrapTeams()
        .map((e) => (e && e.nombre) || "")
        .filter((n) => n && (!BG.Edition || !BG.Edition.canUseClub || BG.Edition.canUseClub(n)));
      const poolNoSelf = poolAll.filter((n) => n !== team1Name);
      const pool = poolNoSelf.length > 0 ? poolNoSelf : poolAll;
      if (pool.length === 0) {
        if (typeof window.showToast === "function") window.showToast(trS("Elegí dos equipos para comenzar"), "error");
        return;
      }
      team2Name = pool[Math.floor(Math.random() * pool.length)];
      if (typeof window.showToast === "function") {
        window.showToast(`🎲 ${trS("Rival sorteado:")} ${team2Name}`, "info");
      }
    }

    const btnStart = el("btnStartGameMatch");
    if (btnStart) {
      btnStart.disabled = true;
      btnStart.textContent = trS("⏳ Preparando mesa y botones...");
    }

    try {
      await launchConfiguredMatch({
        team1Name,
        team2Name,
        form1,
        form2,
        lineup1: getCustomLineupForSlot("quick1", team1Name),
        lineup2: (!wasRandomRival && mode === "2p") ? getCustomLineupForSlot("quick2", team2Name) : null,
        mode,
        aiTeam: 1,
        aiDifficulty,
        matchDurationMin,
        showAimArrow,
      });
    } finally {
      if (btnStart) {
        btnStart.disabled = false;
        btnStart.textContent = trS("⚽ Saltar a la Mesa");
      }
    }
  }

  function isTouchTabletOrIos() {
    if (typeof navigator === "undefined") return false;
    const ua = navigator.userAgent || "";
    const isIos = /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === "MacIntel" && (navigator.maxTouchPoints || 0) > 1);
    const isAndroidTouch = /Android/i.test(ua) && (navigator.maxTouchPoints || 0) > 0;
    return isIos || isAndroidTouch;
  }

  function setFullscreen(active) {
    const wrap = el("gameArenaWrap");
    if (!wrap) return;
    wrap.classList.toggle("game-fullscreen", !!active);
    document.documentElement.classList.toggle("arena-fs-lock", !!active);
    document.body.classList.toggle("arena-fs-lock", !!active);
    document.body.style.overflow = active ? "hidden" : "";
    if (BG.Renderer3D && BG.Renderer3D.markLayoutDirty) BG.Renderer3D.markLayoutDirty();
    forceRenderNextFrame = true;
    const btn = el("btnGameFullscreen");
    if (btn) {
      const trFs = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
      btn.textContent = active ? "🗗" : "⛶";
      const lbl = trFs(active ? "Salir de Pantalla Completa" : "Pantalla Completa");
      btn.title = lbl;
      btn.setAttribute("aria-label", lbl);
      btn.classList.toggle("is-active", !!active);
    }
    // En iPad/iOS y tablets táctiles, usar pantalla completa CSS (100dvh) en lugar de requestFullscreen() nativo,
    // porque Safari/iPadOS interpreta el gesto de arrastrar el dedo hacia atrás/abajo como "salir de pantalla completa"
    // y cancela el tiro (touchcancel). En PC de escritorio sí se activa la API Fullscreen del navegador.
    if (active) {
      if (!isTouchTabletOrIos() && !document.fullscreenElement && wrap.requestFullscreen) {
        wrap.requestFullscreen().catch(() => {});
      }
    } else if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }

  function toggleFullscreen() {
    const wrap = el("gameArenaWrap");
    if (!wrap) return;
    setFullscreen(!wrap.classList.contains("game-fullscreen"));
  }

  function isMatchStartedInProgress(st) {
    if (!st || st.challenge || st.training || st.phase === "FULL_TIME") return false;
    return !!(st.shotCount > 0 || st.clockSec > 0 || (st.phase !== "TOSS" && st.phase !== "KICKOFF_SETUP_0"));
  }

  function uiConfirm(opts) {
    if (window.StandaloneApp && typeof window.StandaloneApp.showAppConfirm === "function") {
      return window.StandaloneApp.showAppConfirm(opts);
    }
    return Promise.resolve(window.confirm((opts && opts.message) || ""));
  }

  function uiPrompt(opts) {
    if (window.StandaloneApp && typeof window.StandaloneApp.showAppPrompt === "function") {
      return window.StandaloneApp.showAppPrompt(opts);
    }
    return Promise.resolve(window.prompt((opts && opts.message) || "", (opts && opts.defaultValue) || ""));
  }

  async function backToSetup(forceNoConfirm) {
    const st = matchState;
    const wasChamp = !!(st && st.championshipCtx);
    const wasOnline = !!(st && st.mode === "online");
    const wasChallenge = !!(st && st.challenge);
    const wasTraining = !!(st && st.training);
    if (wasTraining && BG.Training && typeof BG.Training.cancelAutoReset === "function") {
      BG.Training.cancelAutoReset(st);
    }

    // Regla anti-abandono: si el partido ya comenzó y no terminó, salir cuenta como DERROTA por abandono (0-3)
    if (!forceNoConfirm && isMatchStartedInProgress(st)) {
      const tr = (s) => (window.BotonI18n ? window.BotonI18n.tr(s) : s);
      if (wasChamp && activeChamp && BG.Championship) {
        const ok = await uiConfirm({
          title: tr("🏳️ Abandonar Partido"),
          message: tr("⚠️ Si abandonás un partido en curso, se te dará por PERDIDO por abandono (0-3) y avanzará la fecha. ¿Seguro que querés abandonar?"),
          confirmText: tr("Abandonar"),
          cancelText: tr("Cancelar"),
          danger: true,
        });
        if (!ok) return;

        const ctx = st.championshipCtx;
        const userTeamIdx = st.mode === "ai" ? (1 - st.aiTeam) : 0;
        const rivalTeamIdx = 1 - userTeamIdx;
        const curUserG = st.teams[userTeamIdx].score;
        const curRivalG = st.teams[rivalTeamIdx].score;
        // Si el rival ya ganaba por >=3 goles, respetar esa diferencia peor; si no, 0-3 reglamentario
        const finalUserG = (curRivalG - curUserG >= 3) ? curUserG : 0;
        const finalRivalG = (curRivalG - curUserG >= 3) ? curRivalG : Math.max(3, curRivalG);
        const homeScore = userTeamIdx === 0 ? finalUserG : finalRivalG;
        const awayScore = userTeamIdx === 1 ? finalUserG : finalRivalG;
        const penScores = ctx.knockout && homeScore === awayScore
          ? (userTeamIdx === 0 ? [0, 3] : [3, 0])
          : null;

        if (st.mode === "ai" && BG.AI && BG.AI.recordMatchFinished) {
          st.teams[0].score = homeScore;
          st.teams[1].score = awayScore;
          BG.AI.recordMatchFinished(st);
        }

        await BG.Championship.recordUserMatchAndSimulateRest(
          activeChamp,
          ctx.matchId,
          homeScore,
          awayScore,
          st.matchEvents || [],
          penScores
        );
        if (typeof window.showToast === "function") {
          window.showToast(tr(`🏳️ Partido perdido por abandono (${finalUserG}-${finalRivalG}). Fecha registrada.`), "warning");
        }
      } else if (wasOnline) {
        const ok = await uiConfirm({
          title: tr("🏳️ Abandonar Partido"),
          message: tr("⚠️ Si salís ahora de la partida online, se te dará por perdida por abandono (y afectará tu Ranking Mundial). ¿Confirmar salida?"),
          confirmText: tr("Abandonar"),
          cancelText: tr("Cancelar"),
          danger: true,
        });
        if (!ok) return;
        // Reportar abandono voluntario inmediatamente al servidor antes de abandonar la sala
        if (st.onlineRoom && BG.Online && typeof BG.Online.reportMatchResult === "function" && !st.onlineReported) {
          const mySeat = st.onlineRoom.seat === 1 ? 1 : 0;
          const oppSeat = 1 - mySeat;
          let s0 = st.teams[0].score || 0;
          let s1 = st.teams[1].score || 0;
          if ((oppSeat === 0 ? s0 - s1 : s1 - s0) < 3) {
            if (oppSeat === 0) { s0 = Math.max(3, s0); s1 = 0; }
            else { s1 = Math.max(3, s1); s0 = 0; }
          }
          try {
            await BG.Online.reportMatchResult({ score0: s0, score1: s1, winnerSeat: oppSeat, forfeit: true });
            st.onlineReported = true;
          } catch (_) {}
        }
        st._voluntaryOnlineForfeit = true;
      } else if (st.mode === "ai") {
        const ok = await uiConfirm({
          title: tr("🏳️ Abandonar Partido"),
          message: tr("⚠️ Si abandonás este partido en curso, se registrará como derrota (0-3). ¿Seguro que querés salir?"),
          confirmText: tr("Abandonar"),
          cancelText: tr("Cancelar"),
          danger: true,
        });
        if (!ok) return;
        const userTeamIdx = 1 - st.aiTeam;
        st.teams[userTeamIdx].score = 0;
        st.teams[st.aiTeam].score = Math.max(3, st.teams[st.aiTeam].score);
        if (BG.AI && BG.AI.recordMatchFinished) BG.AI.recordMatchFinished(st);
      }
    }

    if (BG.Replays && BG.Replays.isPlaying()) BG.Replays.stopPlayback(matchState);
    if (wasOnline && BG.Online) await BG.Online.leaveRoom(!!(st && st._voluntaryOnlineForfeit));
    onlineRemoteQueue = [];
    pendingRemoteShotResult = null;
    if (window.BotonSound && typeof window.BotonSound.setCrowdActive === "function") {
      window.BotonSound.setCrowdActive(false);
    }
    setFullscreen(false);
    document.body.classList.remove("match-active");
    stopLoop();
    if (BG.Renderer3D && typeof BG.Renderer3D.resetSceneButtons === "function") {
      BG.Renderer3D.resetSceneButtons();
    }
    lastCrowdExcitement = -1;
    clearTossFlipTimers();
    matchState = null;
    el("gameChallengeOverlay")?.classList.add("hidden");
    el("gameTrainingHudBar")?.classList.add("hidden");
    el("gameArenaWrap")?.classList.add("hidden");
    el("gameSetupCard")?.classList.remove("hidden");
    el("gameOnlineLobbyBox")?.classList.add("hidden");
    renderAiMemoryBanner();
    renderTableThemeBar();
    renderHomeHub();
    if (wasChamp) {
      switchSetupView("champ");
    } else if (wasChallenge) {
      switchSetupView("challenges");
    } else if (wasTraining) {
      switchSetupView("quick");
      switchQuickSubTab("training");
    } else {
      switchSetupView("home");
    }
  }

  function isUsing3D() {
    return !!(matchState && matchState.cameraMode !== "2d" && BG.Renderer3D && BG.Renderer3D.isAvailable());
  }

  function syncCanvasVisibility() {
    const use3D = isUsing3D();
    el("gameCanvas3D")?.classList.toggle("hidden", !use3D);
    el("gameCanvas")?.classList.toggle("hidden", use3D);
    forceRenderNextFrame = true;
  }

  function startLoop() {
    stopLoop();
    lastFrameTs = performance.now();
    lastRenderTs = 0;
    forceRenderNextFrame = true;
    lastClockKey = "";
    lastSetupTimerKey = "";
    lastToastKey = "";
    lastAimHudKey = "";
    lastHudTeamsKey = "";
    matchTutorialScheduled = false;
    lastTexRev3D = -1;
    lastTexRev2D = -1;

    const loop = (now) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastFrameTs) / 1000));
      lastFrameTs = now;

      // Pausar render completamente si la pestaña está oculta o en otra sección (ahorra 100% GPU y silencia ventilador)
      const tabGame = el("tab-game");
      const tabVisible = !document.hidden && (!tabGame || tabGame.classList.contains("active"));

      if (matchState) {
        try {
          update(dt);
        } catch (err) {
          console.error("[GameLoop] update error:", err);
        }

        if (tabVisible) {
          const use3DNow = isUsing3D();
          const curTexRev3D = use3DNow && BG.Renderer3D && BG.Renderer3D.getTexRevision ? BG.Renderer3D.getTexRevision() : -1;
          const curTexRev2D = !use3DNow && BG.Renderer && BG.Renderer.getTexRevision ? BG.Renderer.getTexRevision() : -1;
          const texUpdated = (use3DNow && curTexRev3D !== lastTexRev3D) || (!use3DNow && curTexRev2D !== lastTexRev2D);
          if (texUpdated) {
            lastTexRev3D = curTexRev3D;
            lastTexRev2D = curTexRev2D;
          }

          const replayActive = !!(BG.Replays && BG.Replays.isPlaying());
          const camMoving = use3DNow && BG.Renderer3D && BG.Renderer3D.isCameraMoving && BG.Renderer3D.isCameraMoving();
          const goalFxActive = use3DNow
            ? !!(BG.Renderer3D && BG.Renderer3D.isGoalFxActive && BG.Renderer3D.isGoalFxActive())
            : !!(matchState.goalFxEvent && Date.now() - matchState.goalFxEvent.startedAt < 2350);
          const highActivity =
            (!matchState.isPaused && (
              matchState.phase === "RESOLVING" ||
              interaction.aiming ||
              !!interaction.draggingButtonId ||
              interaction.draggingBall ||
              replayActive ||
              camMoving ||
              goalFxActive ||
              !!matchState.goalBanner
            )) ||
            texUpdated ||
            forceRenderNextFrame;

          // 60 FPS durante acción/movimiento; en pausa 0 FPS; quieto en partido activo 30 FPS fluidos sin tirones
          const idleDue = !matchState.isPaused && (now - lastRenderTs >= 33);
          if (highActivity || idleDue) {
            forceRenderNextFrame = false;
            lastRenderTs = now;
            if (use3DNow) {
              const c3d = el("gameCanvas3D");
              if (c3d && c3d.classList.contains("hidden")) syncCanvasVisibility();
              let vp = null;
              let failed3d = false;
              if (c3d) {
                try {
                  vp = BG.Renderer3D.renderFrame3D(c3d, matchState, interaction);
                } catch (err) {
                  failed3d = true;
                  console.error("[Renderer3D] Falling back to 2.5D:", err);
                  if (BG.Renderer3D && BG.Renderer3D.markRuntimeFailed) BG.Renderer3D.markRuntimeFailed();
                }
              }
              if (vp && !failed3d) {
                lastViewport = vp;
              } else {
                syncCanvasVisibility();
                const c2d = el("gameCanvas");
                if (c2d) lastViewport = BG.Renderer.renderFrame(c2d, matchState, interaction);
              }
            } else {
              const c2d = el("gameCanvas");
              if (c2d && c2d.classList.contains("hidden")) syncCanvasVisibility();
              if (c2d) lastViewport = BG.Renderer.renderFrame(c2d, matchState, interaction);
            }
            updateFloatingEventBanner(matchState);
          }
        }
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    physicsAccum = 0;
    if (BG.AI && typeof BG.AI.cancelAiThinking === "function") BG.AI.cancelAiThinking();
  }

  function update(dt) {
    if (!matchState) return;
    const st = matchState;

    // Si el partido está en pausa, congelar completamente reloj, física e IA (no se puede jugar en pausa)
    if (st.isPaused) {
      if (st.mode === "online" && typeof st.onlinePauseRemainingSec === "number") {
        const prevCeil = Math.ceil(st.onlinePauseRemainingSec);
        st.onlinePauseRemainingSec = Math.max(0, st.onlinePauseRemainingSec - dt);
        const curCeil = Math.ceil(st.onlinePauseRemainingSec);
        if (curCeil !== prevCeil) {
          const cdEl = el("gamePauseCountdown");
          const trPause = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
          if (cdEl) cdEl.textContent = trPause(`⏳ Se reanuda en ${curCeil}s`);
        }
        if (st.onlinePauseRemainingSec <= 0) {
          const mySeat = st.onlineRoom ? st.onlineRoom.seat : 0;
          const wasMine = st.onlinePauseBySeat === mySeat;
          st.isPaused = false;
          st.onlinePauseBySeat = null;
          st.onlinePauseRemainingSec = null;
          if (window.BotonSound && typeof window.BotonSound.setCrowdActive === "function") {
            window.BotonSound.setCrowdActive(true);
          }
          if (wasMine && BG.Online && typeof BG.Online.sendResume === "function") {
            BG.Online.sendResume(st, mySeat, true);
          }
          if (typeof window.showToast === "function") {
            window.showToast("▶ Tiempo de pausa cumplido (30s) — ¡Sigue el partido!", "info");
          }
          syncHud();
        }
      }
      return;
    }

    // Si estamos viendo un Replay, avanzamos solo la reproducción sin tocar el reloj ni las reglas del partido
    if (BG.Replays && BG.Replays.isPlaying()) {
      BG.Replays.stepPlayback(st, dt);
      const rState = BG.Replays.getState();
      const scrub = el("gameReplayScrub");
      if (scrub) scrub.value = String(Math.round(rState.progress01 * 100));
      return;
    }

    const prevPhase = st.phase;
    const autoAdvanced = st.training ? false : BG.Rules.tickClock(st, dt);
    updateClockDisplay(st);
    updateSetupTimerDisplay(st);
    if (prevPhase !== "FULL_TIME" && st.phase === "FULL_TIME") {
      if (window.BotonSound && typeof window.BotonSound.playWhistle === "function") {
        window.BotonSound.playWhistle("final");
      }
      if (BG.Achievements && typeof BG.Achievements.onMatchFinished === "function") {
        BG.Achievements.onMatchFinished(st);
      }
      awardProgressionForMatch(st);
    }
    if (autoAdvanced) {
      interaction.draggingButtonId = null;
      interaction.draggingBall = false;
      interaction.aiming = false;
      interaction.aimButtonId = null;
      interaction.aimAnchorX = null;
      interaction.aimAnchorY = null;
      interaction.aimPower01 = 0;
      syncHud();
    }

    // Murmullo dinámico de tribuna (throttled para evitar reprogramar WebAudio 60 veces/seg)
    if (window.BotonSound && typeof window.BotonSound.setCrowdExcitement === "function" && st.ball) {
      let exc = 0.14;
      if (st.training) {
        exc = st.phase === "RESOLVING" ? 0.28 : 0.14;
      } else if (st.shootout && st.shootout.active) {
        exc = 0.72;
      } else {
        const dL = hypot(st.ball.x, st.ball.y - C.CENTER_Y);
        const dR = hypot(C.PITCH_W - st.ball.x, st.ball.y - C.CENTER_Y);
        const dMin = Math.min(dL, dR);
        exc = clamp(1 - dMin / 62, 0.12, 0.85);
        if (st.phase === "RESOLVING") exc = Math.min(1, exc + 0.22);
      }
      if (st.phase === "FULL_TIME") exc = 0.18;
      if (Math.abs(exc - lastCrowdExcitement) >= 0.025) {
        lastCrowdExcitement = exc;
        window.BotonSound.setCrowdExcitement(exc);
      }
    }

    if (st.phase === "RESOLVING") {
      // Iniciar grabación de replay automáticamente al comenzar cada tiro
      if (BG.Replays && recordedShotNum !== st.shotCount) {
        recordedShotNum = st.shotCount;
        const shBtn = st.buttons.find((b) => b.id === (st.tracker && st.tracker.shooterId));
        BG.Replays.beginRecording(st, {
          shooterName: shBtn ? `#${shBtn.number} ${shBtn.shortName}` : "Botón",
          teamName: shBtn ? st.teams[shBtn.team].name : "",
        });
      }

      physicsAccum = Math.min(physicsAccum + dt, C.FIXED_DT * 14);
      let subSteps = 0;
      while (physicsAccum >= C.FIXED_DT && subSteps < 14) {
        BG.Physics.stepSub(st.buttons, st.ball, st.tracker, C.FIXED_DT);
        physicsAccum -= C.FIXED_DT;
        subSteps++;
      }
      if (BG.Replays) BG.Replays.captureStep(st, dt);

      const isRemoteBehind = st.mode === "online" && (onlineRemoteQueue.length > 0 || !!pendingRemoteShotResult);
      if (isRemoteBehind || BG.Physics.isEverythingStopped(st.buttons, st.ball) || (st.tracker && st.tracker.elapsed > 7.5)) {
        physicsAccum = 0;
        const trackerBeforeResolve = st.tracker;
        const preEnd = st.phase === "FULL_TIME";
        if (st.training && BG.Training) {
          BG.Training.onShotResolved(st, trackerBeforeResolve, () => {
            if (matchState === st) {
              forceRenderNextFrame = true;
              syncHud();
            }
          });
        } else {
          BG.Rules.resolveCompletedShot(st);
          if (st.mode === "online" && st.onlineRoom && BG.Online) {
            if (trackerBeforeResolve && trackerBeforeResolve.shooterTeam === st.onlineRoom.seat) {
              if (typeof BG.Online.sendShotResult === "function") BG.Online.sendShotResult(st);
              lastRemoteActionTs = Date.now();
            } else if (pendingRemoteShotResult && typeof BG.Online.applyFullStateSnapshot === "function") {
              const snapRes = pendingRemoteShotResult;
              pendingRemoteShotResult = null;
              BG.Online.applyFullStateSnapshot(st, snapRes);
              forceRenderNextFrame = true;
            }
          }
          if (st.challenge && BG.Challenges) {
            BG.Challenges.onShotResolved(st, trackerBeforeResolve, st.lastShotOutcome);
          } else if (!preEnd && st.phase === "FULL_TIME") {
            if (window.BotonSound && typeof window.BotonSound.playWhistle === "function") {
              window.BotonSound.playWhistle("final");
            }
            if (BG.Achievements && typeof BG.Achievements.onMatchFinished === "function") {
              BG.Achievements.onMatchFinished(st);
            }
            awardProgressionForMatch(st);
          }
          if (!st.challenge && BG.Achievements && typeof BG.Achievements.onShotResolvedByUser === "function") {
            const userTeamAch = st.mode === "ai"
              ? (1 - st.aiTeam)
              : (st.mode === "online" && st.onlineRoom ? st.onlineRoom.seat : null);
            BG.Achievements.onShotResolvedByUser(st, trackerBeforeResolve, st.lastShotOutcome, userTeamAch);
          } else if (st.lastShotOutcome && st.lastShotOutcome.kind === "goal" && !st.challenge && st.mode === "ai" && trackerBeforeResolve && trackerBeforeResolve.shooterTeam === (1 - st.aiTeam)) {
            if (BG.Achievements && typeof BG.Achievements.onGoalScoredByUser === "function") {
              BG.Achievements.onGoalScoredByUser();
            }
          }
          if (st.mode === "ai" && !st.challenge && BG.AI) {
            if (BG.AI.recordShotOutcome) BG.AI.recordShotOutcome(st, trackerBeforeResolve, st.lastShotOutcome);
            if (st.phase === "FULL_TIME" && BG.AI.recordMatchFinished) BG.AI.recordMatchFinished(st);
          }
        }
        if (BG.Replays) BG.Replays.finishRecording(st, st.lastShotOutcome);
        drainOnlineRemoteQueue();
        syncHud();
      }
      return;
    }

    // Watchdog anti-traba Online: si esperamos al rival y ya pasaron >18s o el timer local llegó a 0, forzar sync
    if (st.mode === "online" && st.onlineRoom && BG.Online && !BG.Online.isMyTurn(st) && st.phase !== "FULL_TIME" && !st.onlineOpponentDisconnected) {
      const nowMs = Date.now();
      const timerAtZero = (BG.Rules.isSetupPhase(st.phase) && st.setupTimerSec <= 0) || (st.phase === "PLAYING" && st.shotTimerSec <= 0);
      if ((timerAtZero || (nowMs - lastRemoteActionTs > 18000)) && (nowMs - lastRemotePollNudgeTs > 2500)) {
        lastRemotePollNudgeTs = nowMs;
        if (typeof BG.Online.forcePollNow === "function") BG.Online.forcePollNow();
      }
    }

    physicsAccum = 0;
    if (BG.AI.isAiTurn(st)) {
      aiDelayTimer += dt;
      const readyToFire = aiDelayTimer >= 0.62;
      if (typeof BG.AI.stepAiThinking === "function") {
        const res = BG.AI.stepAiThinking(st, readyToFire, 6.5);
        if (res && res.acted) {
          aiDelayTimer = 0;
          syncHud();
        }
      } else if (aiDelayTimer >= 0.72) {
        aiDelayTimer = 0;
        const acted = BG.AI.performAiStep(st);
        if (acted) syncHud();
      }
    } else {
      aiDelayTimer = 0;
      if (BG.AI && typeof BG.AI.cancelAiThinking === "function") BG.AI.cancelAiThinking();
    }
  }

  function dismissEventBanner() {
    if (!matchState || !matchState.goalBanner) return;
    matchState.goalBanner = null;
    forceRenderNextFrame = true;
    updateFloatingEventBanner(matchState);
  }

  function classifyToastKind(title, explicitKind) {
    if (explicitKind === "invalid") return "toast-invalid";
    if (explicitKind === "goal") return "toast-goal";
    const u = String(title || "").toUpperCase();
    if (/🚫|SIN VALIDEZ|SEM VALIDADE|INV[ÁA]LIDO|ANULADO|INVALID|DISALLOWED|NO VALE|NO GOAL/.test(u)) return "toast-invalid";
    if (/GOOO+L|\bGOL\b|PENAL CONVERTIDO|\bGOAL\b/.test(u)) return "toast-goal";
    if (/ROJA|EXPULSAD|RED CARD/.test(u)) return "toast-red";
    if (/AMARILLA|YELLOW/.test(u)) return "toast-yellow";
    if (/PENAL/.test(u)) return "toast-penalty";
    if (/ATAJAD|SAVED/.test(u)) return "toast-save";
    if (/FALTA|MANO|FOUL|HANDBALL/.test(u)) return "toast-invalid";
    return "toast-info";
  }

  function classifyMatchEvent(ev) {
    const icon = String((ev && ev.icon) || "");
    const txt = String((ev && ev.text) || "").toUpperCase();
    if ((icon === "⚽" && /GOOO+L|\bGOL\b|PENAL CONVERTIDO|EN CONTRA/.test(txt)) || /GOOO+L/.test(txt)) {
      return { kind: "goal", relevant: true };
    }
    if (icon.includes("🟥") || /ROJA|EXPULSAD|DOBLE AMARILLA|INFERIORIDAD/.test(txt)) {
      return { kind: "card_red", relevant: true };
    }
    if (icon.includes("🟨") || /AMARILLA/.test(txt)) {
      return { kind: "card_yellow", relevant: true };
    }
    if (icon === "🎯" || /¡PENAL|PENAL ERRADO|PENAL PERDIDO|TANDA DE PENALES/.test(txt)) {
      return { kind: "penalty", relevant: true };
    }
    if (icon === "🧤" || /ATAJADA/.test(txt)) {
      return { kind: "save", relevant: true };
    }
    if (icon === "🚩" || icon === "✋" || icon === "🚫" || icon === "❌") {
      return { kind: "foul", relevant: true };
    }
    if (icon === "🏆" || icon === "🏁" || icon === "⏰" || icon === "📡" || /PITAZO|ALARGUE|FIN DEL PARTIDO|DESCONEXIÓN/.test(txt)) {
      return { kind: "milestone", relevant: true };
    }
    return { kind: "routine", relevant: false };
  }

  function toggleEventsLogMode() {
    eventsLogOnlyRelevant = !eventsLogOnlyRelevant;
    const btn = el("btnToggleLogMode");
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    if (btn) {
      btn.textContent = tr(eventsLogOnlyRelevant ? "⭐ Relevantes" : "📋 Todos");
      btn.classList.toggle("is-active", eventsLogOnlyRelevant);
    }
    syncHud();
  }

  function updateFloatingEventBanner(st) {
    const use3D = isUsing3D();
    const box = el("gameHudToast3D");
    if (box) {
      // En 2D el propio canvas ya dibuja el banner; en 3D lo muestra este overlay HTML nítido
      const showToast = !!(use3D && st.goalBanner);
      const trBanner = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
      const tTitle = showToast ? trBanner(st.goalBanner.title || "") : "";
      const tSub = showToast ? trBanner(st.goalBanner.sub || "") : "";
      const toastKey = showToast ? `1|${tTitle}|${tSub}` : "0";
      if (toastKey !== lastToastKey) {
        lastToastKey = toastKey;
        if (showToast) {
          const kindCls = classifyToastKind(st.goalBanner.title || "", st.goalBanner.kind);
          box.classList.remove("hidden", "toast-goal", "toast-red", "toast-yellow", "toast-penalty", "toast-save", "toast-invalid", "toast-info", "is-pop");
          box.classList.add(kindCls);
          void box.offsetWidth;
          box.classList.add("is-pop");
          const titleEl = el("gameHudToastTitle");
          const subEl = el("gameHudToastSub");
          if (titleEl) titleEl.textContent = tTitle;
          if (subEl) subEl.textContent = tSub;
          const centerBar = document.querySelector(".arena-bar-center");
          if (kindCls === "toast-goal") {
            if (centerBar) {
              centerBar.classList.remove("score-goal-flash");
              void centerBar.offsetWidth;
              centerBar.classList.add("score-goal-flash");
              if (scoreGoalFlashTimer) clearTimeout(scoreGoalFlashTimer);
              scoreGoalFlashTimer = setTimeout(() => centerBar.classList.remove("score-goal-flash"), 1400);
            }
          } else if (kindCls === "toast-invalid" && centerBar) {
            if (scoreGoalFlashTimer) {
              clearTimeout(scoreGoalFlashTimer);
              scoreGoalFlashTimer = null;
            }
            centerBar.classList.remove("score-goal-flash");
          }
        } else {
          box.classList.add("hidden");
        }
      }
    }

    // Pastilla en vivo de Potencia + Elevación automática (solo por inclinación física del botón + fuerza) en vista 3D
    const aimHud = el("gameAimHud3D");
    if (aimHud) {
      let nextAimTxt = "";
      if (use3D && interaction.aiming && st.phase === "PLAYING" && interaction.aimPower01 >= 0.04) {
        const btn = st.buttons.find((b) => b.id === interaction.aimButtonId);
        if (btn) {
          const trAim = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
          const pctPow = Math.round(interaction.aimPower01 * 100);
          const autoElev = Math.round(BG.Physics.computeAutoElevation(btn.attrs.angulo_borde, interaction.aimPower01) * 100);
          nextAimTxt = autoElev <= 0
            ? `⚡ ${trAim("Fuerza")} ${pctPow}% • ${trAim("Raso")} 0% (${trAim("Áng. borde")} ${btn.attrs.angulo_borde}/20)`
            : `⚡ ${trAim("Fuerza")} ${pctPow}% • 📐 ${trAim("Elev. auto")} ${autoElev}% (${trAim("Áng. borde")} ${btn.attrs.angulo_borde}/20)`;
        }
      }
      if (nextAimTxt !== lastAimHudKey) {
        lastAimHudKey = nextAimTxt;
        if (nextAimTxt) {
          aimHud.textContent = nextAimTxt;
          aimHud.classList.remove("hidden");
        } else {
          aimHud.classList.add("hidden");
        }
      }
    }
  }

  function updateClockDisplay(st) {
    const clockEl = el("gameMatchClock");
    if (!clockEl) return;
    const trClk = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    let nextText;
    let nextColor;
    if (st.training) {
      nextText = `🎯 ${trClk("PRÁCTICA")}`;
      nextColor = "#38bdf8";
    } else if (st.shootout && st.shootout.active) {
      nextText = `🎯 ${trClk("PENALES")} ${st.shootout.scores[0]}-${st.shootout.scores[1]}`;
      nextColor = "#facc15";
    } else if (st.shootout && st.shootout.winner !== null) {
      nextText = `PEN ${st.shootout.scores[0]}-${st.shootout.scores[1]}`;
      nextColor = "#facc15";
    } else {
      const mins = Math.floor(st.clockSec / 60);
      const secs = Math.floor(st.clockSec % 60);
      const txt = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
      const targetSec = st.extraTimeActive
        ? (st.extraTimeSec || BG.Rules.getExtraTimeSec(st.matchDurationMin))
        : (st.matchDurationSec || (st.matchDurationMin || 15) * 60);
      const targetTxt = `${String(Math.floor(targetSec / 60)).padStart(2, "0")}:${String(Math.floor(targetSec % 60)).padStart(2, "0")}`;
      const prefix = st.extraTimeActive ? `${trClk("ALARGUE")} ` : "";
      nextText = st.overtimeFinalPlay ? `${prefix}${txt} + ${trClk("ÚLT.")}` : `${prefix}${txt} / ${targetTxt}`;
      nextColor = st.overtimeFinalPlay ? "#f87171" : st.extraTimeActive ? "#fbbf24" : "#34d399";
    }
    const clockKey = `${nextText}|${nextColor}`;
    if (clockKey === lastClockKey) return;
    lastClockKey = clockKey;
    clockEl.textContent = nextText;
    clockEl.style.color = nextColor;
  }

  function renderShootoutBar(st) {
    const bar = el("gameShootoutBar");
    if (!bar) return;
    const so = st && st.shootout;
    if (!so) {
      bar.classList.add("hidden");
      return;
    }
    bar.classList.remove("hidden");
    const len0 = so.history[0].length;
    const len1 = so.history[1].length;
    const maxLen = Math.max(len0, len1);
    const isSudden = maxLen >= 5 && (len0 > 5 || len1 > 5 || (len0 === 5 && len1 === 5 && so.winner === null));
    const slots = Math.max(5, isSudden ? Math.max(len0, len1) + (so.active && len0 === len1 ? 1 : 0) : 5);

    const buildDots = (teamIdx) => {
      const hist = so.history[teamIdx] || [];
      let html = '<span class="shootout-dots">';
      for (let i = 0; i < slots; i++) {
        const res = hist[i];
        if (res === "G") {
          html += '<span class="shootout-dot is-goal" title="Convertido">✓</span>';
        } else if (res === "X") {
          html += '<span class="shootout-dot is-miss" title="Errado / Atajado">✕</span>';
        } else {
          const isNext = so.active && so.currentAttTeam === teamIdx && i === hist.length;
          html += `<span class="shootout-dot${isNext ? " is-next" : ""}" title="Pendiente">${isNext ? "•" : ""}</span>`;
        }
      }
      html += "</span>";
      return html;
    };

    const badgeTxt = so.winner !== null
      ? `🏆 Ganó ${escapeHtml(st.teams[so.winner].name)}`
      : isSudden
        ? "⚡ Muerte Súbita"
        : "🎯 Serie de 5";
    const badgeCls = isSudden && so.winner === null ? "shootout-badge is-sudden" : "shootout-badge";
    const kick0 = so.active && so.currentAttTeam === 0 ? " is-kicking" : "";
    const kick1 = so.active && so.currentAttTeam === 1 ? " is-kicking" : "";

    bar.innerHTML = `
      <div class="shootout-side${kick0}">
        <span class="shootout-team-label">${escapeHtml(st.teams[0].name)}</span>
        ${buildDots(0)}
      </div>
      <div class="shootout-center">
        <span>${so.scores[0]} - ${so.scores[1]}</span>
        <span class="${badgeCls}">${badgeTxt}</span>
      </div>
      <div class="shootout-side is-right${kick1}">
        ${buildDots(1)}
        <span class="shootout-team-label">${escapeHtml(st.teams[1].name)}</span>
      </div>
    `;
  }

  function updateSetupTimerDisplay(st) {
    const badge = el("gameSetupTimerBadge");
    if (!badge) return;
    const isMulti = !st.training && (st.mode === "2p" || st.mode === "online");
    const isAiHumanTurn = !st.training && st.mode === "ai" && !st.challenge && st.currentTurn !== st.aiTeam;
    const isAiHumanGkSetup = !st.training && st.mode === "ai" && !st.challenge && st.phaseTeam !== st.aiTeam && BG.Rules.isSetupPhase(st.phase);
    const showSetup = (isMulti || isAiHumanGkSetup) && BG.Rules.isSetupPhase(st.phase) && st.setupTimerSec > 0;
    const showShot = (isMulti || isAiHumanTurn) && st.phase === "PLAYING" && st.shotTimerSec > 0 && !st.onlineOpponentDisconnected;

    if (showSetup || showShot) {
      const rawSec = showSetup ? st.setupTimerSec : st.shotTimerSec;
      const sec = Math.ceil(rawSec);
      const icon = showSetup ? "⏳" : "⏱️";
      const key = `${showSetup ? "S" : "T"}|${sec}`;
      if (key === lastSetupTimerKey) return;
      lastSetupTimerKey = key;
      badge.classList.remove("hidden");
      badge.textContent = `${icon} ${sec}s`;
      badge.style.background = "";
      badge.style.color = "";
      badge.classList.toggle("timer-urgent", sec <= 4);
      badge.classList.toggle("timer-warn", sec > 4 && sec <= 7);
      badge.classList.toggle("timer-normal", sec > 7);
    } else if (lastSetupTimerKey !== "0") {
      lastSetupTimerKey = "0";
      badge.classList.add("hidden");
      badge.classList.remove("timer-urgent", "timer-warn", "timer-normal");
    }
  }

  function updateOnlineDisconnectBanner(st) {
    const box = el("gameOnlineDisconnectBanner");
    if (!box) return;
    if (st && st.mode === "online" && st.onlineOpponentDisconnected && st.phase !== "FULL_TIME") {
      const rem = Math.max(0, Math.ceil(st.onlineForfeitCountdown !== null ? st.onlineForfeitCountdown : 15));
      const trD = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
      box.classList.remove("hidden");
      box.textContent = trD(`📡 Tu rival se desconectó — esperando reconexión (${rem}s)... Si no vuelve, ganás el partido.`);
    } else {
      box.classList.add("hidden");
    }
  }

  function isInputBlocked(st) {
    if (!st) return true;
    if (st.isPaused) return true;
    if (BG.Replays && BG.Replays.isPlaying()) return true;
    if (BG.AI.isAiTurn(st) && !st.training) return true;
    if (st.mode === "online" && st.onlineOpponentDisconnected) return true;
    if (st.mode === "online" && BG.Online && !BG.Online.isMyTurn(st)) return true;
    return false;
  }

  function syncHud() {
    if (!matchState) return;
    const st = matchState;
    forceRenderNextFrame = true;

    const hudTeamsKey = `${st.teams[0].name}|${st.teams[0].badge || ""}|${st.teams[0].palette.primary}|${st.teams[0].palette.accent || ""}|${st.teams[1].name}|${st.teams[1].badge || ""}|${st.teams[1].palette.primary}|${st.teams[1].palette.accent || ""}`;
    if (hudTeamsKey !== lastHudTeamsKey) {
      lastHudTeamsKey = hudTeamsKey;
      if (el("gameScoreName0")) {
        el("gameScoreName0").innerHTML = `<span style="display:inline-block;width:11px;height:11px;border-radius:50%;background:${st.teams[0].palette.primary};border:2px solid ${st.teams[0].palette.accent || "#fff"};margin-right:0.35rem;vertical-align:middle;"></span>${escapeHtml(st.teams[0].name)}`;
      }
      if (el("gameScoreName1")) {
        el("gameScoreName1").innerHTML = `${escapeHtml(st.teams[1].name)}<span style="display:inline-block;width:11px;height:11px;border-radius:50%;background:${st.teams[1].palette.primary};border:2px solid ${st.teams[1].palette.accent || "#fff"};margin-left:0.35rem;vertical-align:middle;"></span>`;
      }
      if (el("gameBadge0")) el("gameBadge0").innerHTML = st.teams[0].badge ? `<img src="${st.teams[0].badge}" alt="" style="width:28px;height:28px;object-fit:contain;">` : "🛡️";
      if (el("gameBadge1")) el("gameBadge1").innerHTML = st.teams[1].badge ? `<img src="${st.teams[1].badge}" alt="" style="width:28px;height:28px;object-fit:contain;">` : "🛡️";
    }
    if (el("gameScoreVal0")) el("gameScoreVal0").textContent = st.teams[0].score;
    if (el("gameScoreVal1")) el("gameScoreVal1").textContent = st.teams[1].score;

    // Mostrar contador de expulsados si hay rojas
    if (el("gameReds0")) el("gameReds0").textContent = st.teams[0].reds > 0 ? `🟥×${st.teams[0].reds}` : "";
    if (el("gameReds1")) el("gameReds1").textContent = st.teams[1].reds > 0 ? `🟥×${st.teams[1].reds}` : "";

    // Insignia de nivel de IA activa (+ experiencia de memoria táctica en Nv.4-5)
    const aiBadge = el("gameAiLevelBadge");
    if (aiBadge) {
      if (st.mode === "ai") {
        const diff = st.aiDifficulty || 3;
        const names = { 1: "Principiante", 2: "Amateur", 3: "Competitivo", 4: "Profesional", 5: "Maestro" };
        const memInfo = diff >= 4 && BG.AI && BG.AI.getMemorySummary ? BG.AI.getMemorySummary() : null;
        const memTag = memInfo && memInfo.matchesPlayed > 0 ? ` • 🧠 ${memInfo.matchesPlayed}p` : "";
        aiBadge.classList.remove("hidden");
        aiBadge.textContent = `🤖 IA Nv.${diff} (${names[diff] || "Competitivo"})${memTag}`;
      } else {
        aiBadge.classList.add("hidden");
      }
    }

    // Insignia de sala Online
    const onlineBadge = el("gameOnlineBadge");
    if (onlineBadge) {
      if (st.mode === "online" && st.onlineRoom) {
        const myTurn = BG.Online && BG.Online.isMyTurn(st);
        onlineBadge.classList.remove("hidden");
        onlineBadge.textContent = `🌐 Sala ${st.onlineRoom.code} • ${st.phase === "FULL_TIME" ? "Finalizado" : myTurn ? "🟢 Tu turno" : "⏳ Turno rival"}`;
        onlineBadge.style.color = myTurn ? "#34d399" : "#fbbf24";
      } else {
        onlineBadge.classList.add("hidden");
      }
    }

    // Estado de pausa del partido (en Online: sincronizada entre ambos jugadores, máx. 3 pausas y 30s cada una)
    const pauseBtn = el("btnGamePauseClock");
    const isOnlineMatch = st.mode === "online" && !!st.onlineRoom;
    const mySeatOnline = isOnlineMatch ? st.onlineRoom.seat : 0;
    const pausesArr = st.onlinePausesUsed || [0, 0];
    const myPausesLeft = Math.max(0, ONLINE_MAX_PAUSES - (pausesArr[mySeatOnline] || 0));
    const iPausedOnline = isOnlineMatch && st.isPaused && st.onlinePauseBySeat === mySeatOnline;
    const oppPausedOnline = isOnlineMatch && st.isPaused && st.onlinePauseBySeat !== null && st.onlinePauseBySeat !== mySeatOnline;

    const trHud = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const tHud = (k, fb) => (window.BotonI18n && typeof window.BotonI18n.t === "function" ? window.BotonI18n.t(k) : fb);
    if (pauseBtn) {
      if (isOnlineMatch) {
        if (iPausedOnline) {
          pauseBtn.textContent = "▶";
          pauseBtn.title = trHud("▶ Reanudar");
          pauseBtn.disabled = false;
        } else if (oppPausedOnline) {
          pauseBtn.textContent = "⏸";
          pauseBtn.title = trHud("⏸ Pausa rival");
          pauseBtn.disabled = true;
        } else {
          pauseBtn.textContent = `⏸ ${myPausesLeft}`;
          pauseBtn.title = trHud(`⏸ Pausar (${myPausesLeft}/${ONLINE_MAX_PAUSES})`);
          pauseBtn.disabled = myPausesLeft <= 0 || st.phase === "FULL_TIME";
        }
      } else {
        pauseBtn.textContent = st.isPaused ? "▶" : "⏸";
        pauseBtn.title = trHud(st.isPaused ? "▶ Reanudar" : "⏸ Pausar");
        pauseBtn.disabled = st.phase === "FULL_TIME";
      }
      pauseBtn.classList.toggle("btn-success", !!st.isPaused && !oppPausedOnline);
      pauseBtn.classList.toggle("btn-outline", !st.isPaused || oppPausedOnline);
    }
    const pauseOv = el("gamePauseOverlay");
    if (pauseOv) {
      pauseOv.classList.toggle("hidden", !st.isPaused);
      const pTitle = el("gamePauseTitle");
      const pDesc = el("gamePauseDesc");
      const pCd = el("gamePauseCountdown");
      const pResBtn = el("btnGameResumePause");
      if (isOnlineMatch && st.isPaused) {
        const bySeat = st.onlinePauseBySeat !== null && st.onlinePauseBySeat !== undefined ? st.onlinePauseBySeat : mySeatOnline;
        const pauserName = (bySeat === 0 ? st.onlineRoom.hostLabel : st.onlineRoom.guestLabel) || (st.teams[bySeat] && st.teams[bySeat].name) || "Jugador";
        const usedBy = pausesArr[bySeat] || 1;
        const secLeft = Math.max(0, Math.ceil(typeof st.onlinePauseRemainingSec === "number" ? st.onlinePauseRemainingSec : ONLINE_PAUSE_MAX_SEC));
        if (pTitle) pTitle.textContent = trHud(`⏸ PAUSA DE ${pauserName.toUpperCase()} (${usedBy}/${ONLINE_MAX_PAUSES})`);
        if (pDesc) {
          pDesc.textContent = trHud(
            iPausedOnline
              ? "Ambos jugadores están en pausa (máx. 30s). Tocá Reanudar cuando estés listo."
              : "Tu rival pausó el partido. Ambos relojes están detenidos hasta que reanude o se cumplan los 30s."
          );
        }
        if (pCd) {
          pCd.classList.remove("hidden");
          pCd.textContent = trHud(`⏳ Se reanuda en ${secLeft}s`);
        }
        if (pResBtn) pResBtn.classList.toggle("hidden", !iPausedOnline);
      } else {
        if (pTitle) pTitle.textContent = tHud("pause_title", "⏸ PARTIDO EN PAUSA");
        if (pDesc) pDesc.textContent = tHud("pause_desc", "El tiempo está detenido. No se pueden mover botones ni realizar disparos hasta reanudar.");
        if (pCd) pCd.classList.add("hidden");
        if (pResBtn) pResBtn.classList.remove("hidden");
      }
    }

    // Contador del botón Replays (compacto)
    const repBtn = el("btnGameReplay");
    if (repBtn) {
      const cnt = Array.isArray(st.replays) ? st.replays.length : 0;
      const playingRep = !!(BG.Replays && BG.Replays.isPlaying());
      repBtn.textContent = playingRep ? "🎬 ▶" : `🎬 ${cnt}`;
      repBtn.title = trHud(playingRep ? "🎬 Viendo Replay" : `🎬 Replays (${cnt})`);
      repBtn.classList.toggle("btn-primary", playingRep);
      repBtn.classList.toggle("btn-outline", !playingRep);
    }

    // Contador del botón Cambios (compacto, máx. 3 por partido por equipo)
    const subsBtn = el("btnGameSubs");
    if (subsBtn) {
      const maxS = BG.Rules.MAX_SUBS_PER_MATCH || 3;
      const u0 = st.teams[0].subsUsed || 0;
      const u1 = st.teams[1].subsUsed || 0;
      if (st.mode === "2p") {
        subsBtn.textContent = `🔄 ${u0}/${maxS}·${u1}/${maxS}`;
        subsBtn.title = trHud(`🔄 Cambios (${u0}/${maxS} • ${u1}/${maxS})`);
      } else {
        const myTeam = st.mode === "online" && st.onlineRoom ? st.onlineRoom.seat : (1 - st.aiTeam);
        const myUsed = st.teams[myTeam] ? (st.teams[myTeam].subsUsed || 0) : 0;
        subsBtn.textContent = `🔄 ${myUsed}/${maxS}`;
        subsBtn.title = trHud(`🔄 Cambios (${myUsed}/${maxS})`);
      }
      subsBtn.disabled = st.phase === "FULL_TIME" || st.phase === "RESOLVING" || !!(st.shootout && st.shootout.active);
    }

    renderShootoutBar(st);

    el("gameTeamBox0")?.classList.toggle("active-turn", st.phaseTeam === 0 && st.phase !== "FULL_TIME");
    el("gameTeamBox1")?.classList.toggle("active-turn", st.phaseTeam === 1 && st.phase !== "FULL_TIME");

    const phaseTitleEl = el("gamePhaseTitle");
    if (phaseTitleEl) {
      phaseTitleEl.textContent = st.bannerText || "";
      phaseTitleEl.title = trHud(st.bannerText || "");
    }
    const phaseSubEl = el("gamePhaseSub");
    if (phaseSubEl) {
      phaseSubEl.textContent = st.bannerSubtext || "";
      phaseSubEl.title = trHud(st.bannerSubtext || "");
    }

    // Etiqueta discreta del torneo / modalidad arriba del reloj
    const ctxBadge = el("gameMatchContextBadge");
    if (ctxBadge) {
      let ctxLabel = "";
      if (st.championshipCtx) {
        const sTag = st.championshipCtx.seasonNum > 1 ? `T${st.championshipCtx.seasonNum} • ` : "";
        ctxLabel = `🏆 ${sTag}${st.championshipCtx.stageName || "Campeonato"}`;
      } else if (st.training && BG.Training) {
        const dr = BG.Training.getDrill(st.training.drillId);
        ctxLabel = `${dr.icon} ${trHud("Entrenamiento")} • ${trHud(dr.title)}`;
      } else if (st.challenge && st.challenge.def) {
        ctxLabel = `${st.challenge.def.icon || "🎯"} Desafío • ${st.challenge.def.title || ""}`;
      } else if (st.mode === "online" && st.onlineRoom) {
        ctxLabel = `🌐 Online Ranked${st.onlineRoom.bestOf === 3 ? " (Bo3)" : ""}`;
      } else {
        ctxLabel = st.mode === "2p" ? "⚽ Partido Rápido • 2 Jugadores" : "⚽ Partido Rápido • 1 vs IA";
      }
      ctxBadge.textContent = trHud(ctxLabel);
      ctxBadge.title = trHud(ctxLabel);
      ctxBadge.classList.remove("hidden");
    }

    // Botones de cámara (3D Mesa / 2.5D)
    ["3d_table", "2d"].forEach((cm) => {
      const b = el(`btnCam_${cm}`);
      if (b) {
        b.classList.toggle("btn-primary", st.cameraMode === cm);
        b.classList.toggle("btn-outline", st.cameraMode !== cm);
      }
    });

    // Botón rápido de tema de mesa/estadio y pelota 3D en el marcador
    const themeBtn = el("btnGameThemeCycle");
    if (themeBtn && BG.TableThemes) {
      const th = BG.TableThemes.getActive();
      themeBtn.textContent = `${th.icon} ${th.shortName}`;
      themeBtn.title = `${th.name} (${th.tag}) — Tocá para cambiar de mesa`;
    }
    syncBallUiLabels();

    // HUD y Overlay del Modo Desafíos
    const chHudBar = el("gameChallengeHudBar");
    const chOverlay = el("gameChallengeOverlay");
    if (st.challenge && BG.Challenges) {
      const ch = st.challenge;
      if (chHudBar) {
        chHudBar.classList.remove("hidden");
        const pill = el("gameChallengeHudPill");
        if (pill) pill.textContent = BG.Challenges.getHudPillText(st);
      }
      if (subsBtn) subsBtn.disabled = true;
      if (chOverlay) {
        const done = ch.status === "won" || ch.status === "lost";
        chOverlay.classList.toggle("hidden", !done);
        if (done) {
          const card = el("gameChallengeResultCard");
          if (card) {
            card.classList.toggle("is-won", ch.status === "won");
            card.classList.toggle("is-lost", ch.status === "lost");
          }
          if (el("gameChallengeResultTitle")) el("gameChallengeResultTitle").textContent = ch.resultTitle || "";
          if (el("gameChallengeResultSub")) el("gameChallengeResultSub").textContent = ch.resultSub || "";
        }
      }
    } else {
      chHudBar?.classList.add("hidden");
      chOverlay?.classList.add("hidden");
    }

    // HUD compacto en vivo del Campo de Entrenamiento
    const trnBar = el("gameTrainingHudBar");
    if (st.training && BG.Training) {
      if (subsBtn) subsBtn.disabled = true;
      renderTrainingHudBar(st);
      trnBar?.classList.remove("hidden");
    } else {
      trnBar?.classList.add("hidden");
    }

    // Botón de flecha de puntería
    const arrowBtn = el("btnGameToggleArrow");
    if (arrowBtn) {
      if (st.aimArrowLocked) {
        arrowBtn.disabled = true;
        arrowBtn.textContent = st.showAimArrow ? "🏹 Flecha: ON (Fija 1v1)" : "🏹 Flecha: OFF (Fija 1v1)";
        arrowBtn.title = "En modo 1 vs 1 la flecha se define antes de iniciar el partido y no puede cambiarse.";
      } else {
        arrowBtn.disabled = false;
        arrowBtn.textContent = st.showAimArrow ? "🏹 Flecha: ON" : "🏹 Flecha: OFF";
        arrowBtn.title = "Activar o desactivar la flecha de dirección";
      }
    }

    // Panel de Sorteo (interactivo Cara/Cruz con animación 3D y traducción íntegra)
    const tossPanel = el("gameTossPanel");
    if (tossPanel) {
      if (st.phase === "TOSS" && !isInputBlocked(st)) {
        tossPanel.classList.remove("hidden");
        const activeTeamName = st.teams[st.phaseTeam].name;
        const promptEl = el("gameTossPrompt");
        const actionsEl = el("gameTossActions");
        const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
        const lang = (window.BotonI18n && typeof window.BotonI18n.getLang === "function" ? window.BotonI18n.getLang() : "es");
        const tossStep = (st.toss && st.toss.step) || "winner_choose";
        const tossKey = `${tossStep}|${st.phaseTeam}|${(st.toss && st.toss.winnerPicked) || ""}|${(st.toss && st.toss.calledSide) || ""}|${(st.toss && st.toss.coinResult) || ""}|${lang}`;
        if (tossKey !== lastTossRenderKey) {
          lastTossRenderKey = tossKey;
          const headsLbl = tr("CARA");
          const tailsLbl = tr("CRUZ");
          const coinHtml = (cls) => `<div class="toss-coin-stage"><div class="toss-coin ${cls}"><div class="toss-coin-face is-heads"><span>⚽</span><small>${escapeHtml(headsLbl)}</small></div><div class="toss-coin-face is-tails"><span>🛡️</span><small>${escapeHtml(tailsLbl)}</small></div></div></div>`;

          if (tossStep === "call") {
            const callerIdx = st.toss && st.toss.caller != null ? st.toss.caller : 0;
            const callerName = (st.teams[callerIdx] && st.teams[callerIdx].name) || activeTeamName;
            if (promptEl) promptEl.innerHTML = `${coinHtml("is-idle")}<div class="toss-prompt-line">${escapeHtml(tr(`${callerName}: elegí un lado de la moneda para el sorteo inicial.`))}</div>`;
            if (actionsEl) {
              actionsEl.innerHTML = `
                <button type="button" class="btn btn-primary btn-sm" onclick="BotonGame.UI.callCoinToss('heads')">🟡 ${escapeHtml(tr("Cara"))}</button>
                <button type="button" class="btn btn-outline btn-sm" onclick="BotonGame.UI.callCoinToss('tails')">⚪ ${escapeHtml(tr("Cruz"))}</button>
              `;
            }
          } else if (tossStep === "flipping") {
            const calledEs = st.toss.calledSide === "tails" ? "Cruz" : "Cara";
            const landCls = st.toss.coinResult === "tails" ? "is-flipping-tails" : "is-flipping-heads";
            if (promptEl) promptEl.innerHTML = `${coinHtml(landCls)}<div class="toss-prompt-line">${escapeHtml(tr(`Lanzando la moneda... Elegiste ${calledEs}.`))}</div>`;
            if (actionsEl) actionsEl.innerHTML = "";
          } else if (tossStep === "result_pause") {
            const resEs = st.toss.coinResult === "tails" ? "Cruz" : "Cara";
            const winName = (st.teams[st.toss.winner] && st.teams[st.toss.winner].name) || activeTeamName;
            const isTailsRes = st.toss.coinResult === "tails";
            const faceHtml = `<div class="toss-coin-stage"><div class="toss-coin-face ${isTailsRes ? "is-tails" : "is-heads"} is-result-face"><span>${isTailsRes ? "🛡️" : "⚽"}</span><small>${escapeHtml(isTailsRes ? tailsLbl : headsLbl)}</small></div></div>`;
            if (promptEl) promptEl.innerHTML = `${faceHtml}<div class="toss-prompt-line is-winner">${escapeHtml(tr(`Salió ${resEs} — ¡${winName} ganó el sorteo!`))}</div>`;
            if (actionsEl) actionsEl.innerHTML = "";
          } else if (tossStep === "winner_choose") {
            if (promptEl) promptEl.innerHTML = `<div class="toss-prompt-line">🪙 ${escapeHtml(tr(`${activeTeamName} ganó el sorteo. Elegí lado de cancha o quién saca:`))}</div>`;
            if (actionsEl) {
              actionsEl.innerHTML = `
                <button type="button" class="btn btn-primary btn-sm" onclick="BotonGame.UI.tossChoice('side', -1)">⬅️ ${escapeHtml(tr("Elegir Cancha Izquierda"))}</button>
                <button type="button" class="btn btn-primary btn-sm" onclick="BotonGame.UI.tossChoice('side', 1)">➡️ ${escapeHtml(tr("Elegir Cancha Derecha"))}</button>
                <button type="button" class="btn btn-success btn-sm" onclick="BotonGame.UI.tossChoice('kickoff', true)">⚽ ${escapeHtml(tr("Elegir Sacar Primero"))}</button>
                <button type="button" class="btn btn-outline btn-sm" onclick="BotonGame.UI.tossChoice('kickoff', false)">🛡️ ${escapeHtml(tr("Que saque el Rival"))}</button>
              `;
            }
          } else if (st.toss.winnerPicked === "side") {
            if (promptEl) promptEl.innerHTML = `<div class="toss-prompt-line">🪙 ${escapeHtml(tr(`Turno de ${activeTeamName} para elegir quién saca primero:`))}</div>`;
            if (actionsEl) {
              actionsEl.innerHTML = `
                <button type="button" class="btn btn-success btn-sm" onclick="BotonGame.UI.tossChoice('kickoff', true)">⚽ ${escapeHtml(tr("Sacar Primero"))}</button>
                <button type="button" class="btn btn-outline btn-sm" onclick="BotonGame.UI.tossChoice('kickoff', false)">🛡️ ${escapeHtml(tr("Que saque el Rival"))}</button>
              `;
            }
          } else {
            if (promptEl) promptEl.innerHTML = `<div class="toss-prompt-line">🪙 ${escapeHtml(tr(`Turno de ${activeTeamName} para elegir el lado de la cancha:`))}</div>`;
            if (actionsEl) {
              actionsEl.innerHTML = `
                <button type="button" class="btn btn-primary btn-sm" onclick="BotonGame.UI.tossChoice('side', -1)">⬅️ ${escapeHtml(tr("Cancha Izquierda"))}</button>
                <button type="button" class="btn btn-primary btn-sm" onclick="BotonGame.UI.tossChoice('side', 1)">➡️ ${escapeHtml(tr("Cancha Derecha"))}</button>
              `;
            }
          }
        }
      } else {
        tossPanel.classList.add("hidden");
        lastTossRenderKey = "";
        if (!matchTutorialScheduled && !st.challenge && !st.training && BG.Tutorial && typeof BG.Tutorial.maybeStart === "function" && st.phase !== "FULL_TIME") {
          matchTutorialScheduled = true;
          setTimeout(() => {
            if (matchState && !matchState.challenge && !matchState.training && matchState.phase !== "TOSS" && matchState.phase !== "FULL_TIME") {
              BG.Tutorial.maybeStart("match");
            }
          }, 420);
        }
      }
    }

    // Botones de confirmación / formaciones guardadas en pelotas paradas
    const setupBar = el("gameSetPieceBar");
    const formQuickBar = el("gameFormationQuickBar");
    const btnAuto = el("btnGameAutoArrange");
    const btnConfirm = el("btnGameConfirmPhase");
    const isSetup = BG.Rules.isSetupPhase(st.phase);
    const isChallengeSetPiece = !!(st.challenge && st.setupContext && st.setupContext.type === "challenge_setpiece");
    const isTeamArrangePhase = !isChallengeSetPiece && [
      "KICKOFF_SETUP_0",
      "KICKOFF_SETUP_1",
      "PENALTY_GK_PLACE",
      "PENALTY_ATT_PLACE",
      "FK_RIVAL_DEF_PLACE",
      "FK_RIVAL_ATT_PLACE",
      "CORNER_DEF_PLACE",
      "CORNER_ATT_PLACE",
      "GOAL_KICK_DEF_PLACE",
      "GOAL_KICK_OPP_PLACE",
    ].includes(st.phase);

    const blocked = isInputBlocked(st);
    if (setupBar) setupBar.classList.toggle("hidden", !isSetup || blocked);
    if (formQuickBar) {
      formQuickBar.classList.toggle("hidden", !isTeamArrangePhase || blocked);
      if (isTeamArrangePhase) populateSavedFormationsDropdown();
    }

    // Barra post-partido Online (ELO delta, Serie Bo3 y Revancha instantánea)
    const onlinePostBar = el("gameOnlinePostBar");
    if (onlinePostBar) {
      const showOnlineEnd = !!(st.mode === "online" && st.phase === "FULL_TIME" && st.onlineRoom);
      onlinePostBar.classList.toggle("hidden", !showOnlineEnd);
      if (showOnlineEnd) {
        if (!st.onlineReported && !st.onlineReporting) {
          reportOnlineMatchFinished(st);
        }
        const sumEl = el("gameOnlinePostSummary");
        const rmBtn = el("btnOnlineRematch");
        const rep = st.onlineReport;
        const seat = st.onlineRoom.seat;
        if (sumEl) {
          const parts = [];
          if (rep && rep.mode === "ranked") {
            const myDelta = seat === 0 ? rep.delta0 : rep.delta1;
            const myElo = seat === 0 ? rep.elo0 : rep.elo1;
            const myDiv = seat === 0 ? rep.div0 : rep.div1;
            const myPrest = seat === 0 ? (rep.prestige0 || 0) : (rep.prestige1 || 0);
            const myGiant = seat === 0 ? rep.giantSlayer0 : rep.giantSlayer1;
            const myMissions = seat === 0 ? (rep.missions0 || []) : (rep.missions1 || []);
            const myWk = seat === 0 ? (rep.weekend0 || []) : (rep.weekend1 || []);
            const sign = myDelta >= 0 ? "+" : "";
            parts.push(`${myDiv ? myDiv.icon : "🏆"} ${myElo} Pts (${sign}${myDelta})`);
            if (myPrest > 0) parts.push(`+${myPrest} ⭐ Prestigio`);
            if (myGiant) parts.push("⚔️ Cazagigantes");
            if (myMissions.length > 0) parts.push(`🎯 +${myMissions.length} Misión`);
            if (myWk.length > 0) parts.push(`🏅 Premio Fin de Semana`);
          } else if (rep && rep.mode === "casual") {
            const myPrest = seat === 0 ? (rep.prestige0 || 0) : (rep.prestige1 || 0);
            if (myPrest > 0) parts.push(`⚡ Amistoso Online • +${myPrest} ⭐ Prestigio`);
            else parts.push("⚡ Amistoso Online finalizado");
          }
          const bo = (rep && rep.seriesBestOf) || st.onlineRoom.seriesBestOf || 1;
          if (bo === 3) {
            const sc = (rep && rep.seriesScore) || st.onlineRoom.seriesScore || [0, 0];
            const myW = sc[seat] || 0;
            const oppW = sc[1 - seat] || 0;
            const seriesDone = rep && rep.seriesWinner !== null && rep.seriesWinner !== undefined;
            parts.push(seriesDone
              ? `🏆 Serie Bo3 Final: ${myW}-${oppW}`
              : `⚔️ Serie Bo3: ${myW}-${oppW}`);
          }
          sumEl.textContent = parts.length > 0 ? parts.join(" • ") : "🌐 Partido Online finalizado";
        }
        if (rmBtn) {
          const bo = (rep && rep.seriesBestOf) || st.onlineRoom.seriesBestOf || 1;
          const seriesDone = rep && rep.seriesWinner !== null && rep.seriesWinner !== undefined;
          const isNextBo3 = bo === 3 && !seriesDone;
          if (st.onlineRematchRequested) {
            rmBtn.disabled = true;
            rmBtn.textContent = "⏳ Esperando al rival...";
          } else if (st.onlineOpponentWantsRematch) {
            rmBtn.disabled = false;
            rmBtn.textContent = isNextBo3 ? "🔥 Aceptar Siguiente Partido (Bo3)" : "🔥 ¡Aceptar Revancha!";
          } else {
            rmBtn.disabled = false;
            rmBtn.textContent = isNextBo3
              ? `⚔️ Jugar Partido ${(st.onlineRoom.seriesGameNum || 1) + 1}/3`
              : "⚔️ Pedir Revancha";
          }
        }
      }
    }

    // Barra post-partido de Campeonato cuando termina el encuentro
    const champPostBar = el("gameChampPostBar");
    if (champPostBar) {
      const showChampEnd = !!(st.championshipCtx && st.phase === "FULL_TIME");
      champPostBar.classList.toggle("hidden", !showChampEnd);
      if (showChampEnd) {
        const btnSave = el("btnChampSaveResult");
        if (btnSave) {
          const hasShootout = !!(st.shootout && st.shootout.winner !== null);
          const isKoDraw = st.championshipCtx.knockout && st.teams[0].score === st.teams[1].score;
          btnSave.textContent = hasShootout
            ? `🏆 Guardar Resultado (${st.shootout.scores[0]}-${st.shootout.scores[1]} pen.) y Avanzar en el Campeonato`
            : isKoDraw
              ? "🎯 Definir por Penales y Avanzar en el Campeonato"
              : "🏆 Guardar Resultado, Simular Fecha y Volver al Campeonato";
        }
      }
    }

    // Overlay de Resumen Final del Partido (Resultado, Goles y Tarjetas)
    const showSummaryAvail = !!(st.phase === "FULL_TIME" && !st.challenge && !st.training);
    const btnSummary = el("btnShowMatchSummary");
    if (btnSummary) btnSummary.classList.toggle("hidden", !showSummaryAvail);
    const sumOverlay = el("gameMatchSummaryOverlay");
    if (sumOverlay) {
      if (showSummaryAvail && !st._matchSummaryDismissed) {
        renderMatchSummaryOverlay(st, false);
        sumOverlay.classList.remove("hidden");
      } else {
        sumOverlay.classList.add("hidden");
      }
    }
    if (btnAuto) {
      const canAuto = !isChallengeSetPiece && [
        "PENALTY_GK_PLACE",
        "PENALTY_ATT_PLACE",
        "FK_RIVAL_DEF_PLACE",
        "FK_RIVAL_ATT_PLACE",
        "CORNER_DEF_PLACE",
        "CORNER_ATT_PLACE",
        "GOAL_KICK_DEF_PLACE",
        "GOAL_KICK_OPP_PLACE",
      ].includes(st.phase);
      btnAuto.classList.toggle("hidden", !canAuto);
    }
    if (btnConfirm) {
      if (isChallengeSetPiece) {
        const sType = st.setupContext.shotType;
        btnConfirm.textContent = (sType === "goalkick" || sType === "throwin")
          ? "✅ Confirmar y Sacar"
          : "✅ Confirmar y Patear";
      } else if (st.challenge && st.setupContext && st.setupContext.type === "challenge_gk") {
        btnConfirm.textContent = "✅ Confirmar Golero";
      } else {
        const labels = {
          KICKOFF_SETUP_0: "✅ Confirmar Formación",
          KICKOFF_SETUP_1: "✅ Confirmar Formación",
          KICKOFF_PICK_TAKER: "✅ Confirmar Sacador e Iniciar",
          PENALTY_SHOOTER_PLACE: "✅ Confirmar Pateador (1/3)",
          PENALTY_GK_PLACE: "✅ Confirmar Golero y Defensa (2/3)",
          PENALTY_ATT_PLACE: "✅ Confirmar Atacantes y Patear (3/3)",
          SHOOTOUT_SHOOTER_PLACE: "✅ Confirmar Pateador (1/2)",
          SHOOTOUT_GK_PLACE: "✅ Confirmar Golero y Patear (2/2)",
          FK_RIVAL_SHOOTER: "✅ Confirmar Pateador",
          FK_RIVAL_DEF_PLACE: "✅ Confirmar Defensa",
          FK_RIVAL_ATT_PLACE: "✅ Confirmar Ataque y Patear",
          FK_OWN_SELECT: "✅ Confirmar Pateador",
          FK_OWN_DEF_ONE: "✅ Confirmar y Ejecutar Tiro Libre",
          CORNER_DEF_PLACE: "✅ Confirmar Defensa",
          CORNER_ATT_PLACE: "✅ Confirmar Atacantes",
          CORNER_PICK_TAKER: "✅ Confirmar Lanzador y Ejecutar",
          GOAL_KICK_DEF_PLACE: "✅ Confirmar Mis Botones",
          GOAL_KICK_OPP_PLACE: "✅ Confirmar Rival y Sacar",
          THROW_IN_PICK: "✅ Confirmar Sacador de Banda",
        };
        btnConfirm.textContent = labels[st.phase] || "✅ Confirmar";
      }
    }

    updateSetupTimerDisplay(st);
    updateOnlineDisconnectBanner(st);
    renderSelectedButtonCard(st);

    const logEl = el("gameEventsLog");
    if (logEl) {
      const modeBtn = el("btnToggleLogMode");
      if (modeBtn) {
        modeBtn.textContent = trHud(eventsLogOnlyRelevant ? "⭐ Relevantes" : "📋 Todos");
        modeBtn.classList.toggle("is-active", eventsLogOnlyRelevant);
      }
      if (st.eventsLog.length === 0) {
        logEl.innerHTML = `<div class="match-ev-empty">${escapeHtml(trHud("El partido está por comenzar..."))}</div>`;
      } else {
        const annotated = st.eventsLog.map((ev) => ({ ev, cls: classifyMatchEvent(ev) }));
        let list;
        if (eventsLogOnlyRelevant) {
          const rel = annotated.filter((x) => x.cls.relevant);
          list = (rel.length > 0 ? rel : annotated).slice(0, 6);
        } else {
          list = annotated.slice(0, 18);
        }
        const topItem = list[0];
        const topKey = topItem ? `${topItem.ev.stamp}|${topItem.ev.icon}|${topItem.ev.text}` : "";
        const isBrandNewTop = !!(topKey && topKey !== lastAnimatedLogKey);
        if (isBrandNewTop && lastAnimatedLogKey !== "" && topItem && topItem.cls.relevant) {
          const wrapEl = el("gameArenaWrap");
          if (wrapEl && wrapEl.classList.contains("log-collapsed")) {
            el("arenaLogUnreadDot")?.classList.remove("hidden");
          }
        }
        lastAnimatedLogKey = topKey;

        logEl.innerHTML = list
          .map(({ ev, cls }, idx) => {
            const animCls = isBrandNewTop && idx === 0 ? " is-new" : "";
            return `<div class="match-ev-item ev-${cls.kind}${animCls}">
              <span class="match-ev-stamp">${ev.stamp}</span>
              <span class="match-ev-icon">${ev.icon}</span>
              <span class="match-ev-text">${escapeHtml(ev.text)}</span>
            </div>`;
          })
          .join("");
      }
    }
  }

  function renderSelectedButtonCard(st) {
    const card = el("gameSelectedBtnInfo");
    if (!card) return;
    const btn = st.buttons.find((b) => b.id === (st.selectedButtonId || interaction.hoverButtonId));
    if (!btn) {
      card.innerHTML = `<div style="font-size:0.8rem;color:#94a3b8;">Tocá o arrastrá cualquiera de tus botones para ver sus habilidades (Precisión, Deslizamiento, Potencia, Impacto) y su Molde/Borde.</div>`;
      return;
    }
    const thumbUrl = st.buttonSkin === "physical" && btn.buttonTexture ? btn.buttonTexture : btn.foto;
    const a = btn.attrs;
    const isFlatOnly = a.angulo_borde <= 1;
    const elevAt75 = Math.round(BG.Physics.computeAutoElevation(a.angulo_borde, 0.75) * 100);
    const elevHint = isFlatOnly
      ? "pared vertical (0% raso)"
      : `a 75% fuerza → ~${elevAt75}% elev.`;
    const trCard = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const dimsStr = trCard(`Alt ${btn.phys.heightZ.toFixed(2)}cm • Ø${(btn.r * 2).toFixed(1)}cm`);
    const moldId = (BG.Attributes && typeof BG.Attributes.inferMoldFromAttrs === "function")
      ? (btn.moldId || BG.Attributes.inferMoldFromAttrs(a, btn.pos))
      : "estandar";
    const cutId = (BG.Attributes && typeof BG.Attributes.inferCutFromAngle === "function")
      ? (btn.cutId || BG.Attributes.inferCutFromAngle(a.angulo_borde, btn.isGK))
      : (isFlatOnly ? "pared" : "medio");
    const moldDef = (BG.Attributes && BG.Attributes.BUTTON_MOLDS && BG.Attributes.BUTTON_MOLDS[moldId]) || { icon: "⚖️", label: "Estándar", desc: "Equilibrado" };
    const cutDef = (BG.Attributes && BG.Attributes.EDGE_CUTS && BG.Attributes.EDGE_CUTS[cutId]) || { icon: "📐", label: "Medio", desc: "Equilibrado" };
    card.innerHTML = `
      <div class="game-specs-head">
        <div class="game-specs-player">
          ${thumbUrl ? `<img src="${thumbUrl}" alt="" class="game-specs-avatar">` : `<div class="game-specs-avatar game-specs-avatar-num" style="background:${st.teams[btn.team].palette.primary};">#${btn.number}</div>`}
          <div class="game-specs-identity">
            <div class="game-specs-name">#${escapeHtml(btn.number)} ${escapeHtml(btn.name)} ${btn.isGK ? "🧤" : ""}</div>
            <div class="game-specs-meta">${escapeHtml(st.teams[btn.team].name)} • ${btn.pos}${btn.puntaje ? ` • ⭐ ${btn.puntaje}` : ""}</div>
          </div>
        </div>
        <div class="game-specs-subrow">
          <span class="game-specs-dims">${escapeHtml(dimsStr)}</span>
        </div>
        <div class="game-specs-elev-note">${escapeHtml(trCard(elevHint))}</div>
      </div>
      <div class="game-specs-grid is-four-skills">
        <div class="game-stat-chip" title="${escapeHtml(trCard("Precisión (Limado): menor desvío angular al apuntar y tiro más estable."))}"><span>${escapeHtml(trCard("Precisión (Lim)"))}</span> <strong>${Math.round(a.limado)}</strong></div>
        <div class="game-stat-chip" title="${escapeHtml(trCard("Deslizamiento (Pulido): menos rozamiento, desliza más lejos y suave."))}"><span>${escapeHtml(trCard("Desliz. (Pul)"))}</span> <strong>${Math.round(a.pulido)}</strong></div>
        <div class="game-stat-chip" title="${escapeHtml(trCard("Potencia (Impulso): mayor velocidad de disparo y alcance."))}"><span>${escapeHtml(trCard("Potencia (Imp)"))}</span> <strong>${Math.round(a.velocidad)}</strong></div>
        <div class="game-stat-chip" title="${escapeHtml(trCard("Impacto (Dureza): calidad del material, rebote limpio y pegada."))}"><span>${escapeHtml(trCard("Impacto (Dur)"))}</span> <strong>${Math.round(a.dureza)}</strong></div>
      </div>
      <div class="game-specs-phys-grid" title="${escapeHtml(trCard("Físico innato (escala 1–20, no editable)"))}">
        <div class="game-stat-chip is-innate"><span>${escapeHtml(trCard("DIÁ"))}</span> <strong>${Math.round(a.diametro)}</strong></div>
        <div class="game-stat-chip is-innate"><span>${escapeHtml(trCard("ALT"))}</span> <strong>${Math.round(a.altura)}</strong></div>
        <div class="game-stat-chip is-innate"><span>${escapeHtml(trCard("PES"))}</span> <strong>${Math.round(a.peso)}</strong></div>
        <div class="game-stat-chip is-innate${isFlatOnly ? " is-flat" : ""}"><span>${escapeHtml(trCard("ÁNG"))}</span> <strong>${Math.round(a.angulo_borde)}</strong></div>
      </div>
    `;
  }

  function findButtonAt(wx, wy, extraPad, preferTeam) {
    if (!matchState) return null;
    const pad = extraPad || 1.2;
    let best = null;
    let bestScore = 1e9;
    for (const b of matchState.buttons) {
      if (b.expelled) continue;
      const d = hypot(b.x - wx, b.y - wy);
      if (d <= b.r + pad) {
        // Priorizar botones del equipo activo cuando el dedo toca cerca de dos fichas pegadas
        const teamBonus = preferTeam !== undefined && b.team === preferTeam ? -1.8 : 0;
        const score = d + teamBonus;
        if (score < bestScore) {
          best = b;
          bestScore = score;
        }
      }
    }
    return best;
  }

  let canvasBound = false;
  function bindCanvasEventsOnce() {
    if (canvasBound) return;
    const canvases = [el("gameCanvas"), el("gameCanvas3D")].filter(Boolean);
    if (canvases.length === 0) return;
    canvasBound = true;

    const getWorldPoint = (e) => {
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches ? e.touches[0].clientY : e.clientY;
      if (isUsing3D() && BG.Renderer3D) {
        const c3d = el("gameCanvas3D");
        return BG.Renderer3D.raycastToWorld(c3d, clientX, clientY);
      }
      const c2d = el("gameCanvas");
      const vp = lastViewport || BG.Renderer.createViewport(c2d);
      return { wx: vp.toWorldX(clientX), wy: vp.toWorldY(clientY) };
    };

    const onDown = (e) => {
      if (!matchState) return;
      const st = matchState;
      if (st.goalBanner) {
        st.goalBanner = null;
        forceRenderNextFrame = true;
        updateFloatingEventBanner(st);
      }
      if (isInputBlocked(st)) return;
      const isTouch = !!(e.touches || e.pointerType === "touch");
      const { wx, wy } = getWorldPoint(e);

      // En Entrenamiento: si quedó un reinicio obligatorio (gol/falta/afuera) en cuenta regresiva,
      // cualquier clic lo completa de inmediato para que la pelota nunca quede trabada fuera de juego.
      if (st.training && st.training.pendingMandatoryReset && BG.Training) {
        BG.Training.restoreSnapshot(st);
        forceRenderNextFrame = true;
        syncHud();
        e.preventDefault();
        return;
      }

      // En Entrenamiento: clic derecho permite mover libremente CUALQUIER botón o la pelota sin cambiar de modo.
      if (!isTouch && e.button === 2 && st.training && st.phase === "PLAYING") {
        const rBtn = findButtonAt(wx, wy, 2.0, undefined);
        if (rBtn) {
          if (BG.Training) BG.Training.cancelAutoReset(st);
          interaction.draggingButtonId = rBtn.id;
          st.selectedButtonId = rBtn.id;
          syncHud();
          e.preventDefault();
          return;
        }
        if (hypot(st.ball.x - wx, st.ball.y - wy) <= 3.8) {
          if (BG.Training) BG.Training.cancelAutoReset(st);
          interaction.draggingBall = true;
          e.preventDefault();
          return;
        }
        e.preventDefault();
        return;
      }
      if (!isTouch && e.button === 2) return;

      const canDragBallNow =
        st.phase === "GOAL_KICK_DEF_PLACE" ||
        !!(st.training && st.phase === "PLAYING") ||
        !!(st.challenge && st.setupContext && st.setupContext.allowBallDrag);
      if (canDragBallNow) {
        const ballTol = st.phase === "GOAL_KICK_DEF_PLACE" ? (isTouch ? 6.5 : 3.8) : (isTouch ? 5.2 : 3.0);
        const dBall = hypot(st.ball.x - wx, st.ball.y - wy);
        if (dBall <= ballTol) {
          const activeTeamTmp = (st.training && st.training.arrangeMode) ? undefined : (st.phase === "PLAYING" ? st.currentTurn : st.phaseTeam);
          const nearBtn = findButtonAt(wx, wy, isTouch ? 3.2 : 1.2, activeTeamTmp);
          const dBtn = nearBtn ? hypot(nearBtn.x - wx, nearBtn.y - wy) : Infinity;
          if (!nearBtn || dBall < dBtn) {
            if (st.training && BG.Training) BG.Training.cancelAutoReset(st);
            interaction.draggingBall = true;
            e.preventDefault();
            return;
          }
        }
      }

      const activeTeam = (st.training && st.training.arrangeMode) ? undefined : (st.phase === "PLAYING" ? st.currentTurn : st.phaseTeam);
      const btn = findButtonAt(wx, wy, isTouch ? 4.2 : 1.5, activeTeam);

      if (st.phase === "KICKOFF_PICK_TAKER" && btn && btn.team === st.setupContext.kickoffTeam) {
        BG.Rules.selectKickoffTaker(st, btn);
        interaction.draggingButtonId = btn.id;
        syncHud();
        e.preventDefault();
        return;
      }
      if (st.phase === "SHOOTOUT_SHOOTER_PLACE" && btn && st.setupContext && btn.team === st.setupContext.attTeam && !btn.expelled) {
        if (BG.Rules.canBeShootoutShooter(st, btn)) {
          BG.Rules.selectShootoutShooter(st, btn);
          interaction.draggingButtonId = btn.id;
          syncHud();
        } else if (typeof window.showToast === "function") {
          window.showToast("Ese jugador ya pateó en esta ronda de penales. Elegí otro disponible.", "warning");
        }
        e.preventDefault();
        return;
      }
      if ((st.phase === "FK_RIVAL_SHOOTER" || st.phase === "FK_OWN_SELECT") && btn && btn.team === st.setupContext.attTeam) {
        BG.Rules.selectFreeKickShooter(st, btn);
        interaction.draggingButtonId = btn.id;
        syncHud();
        e.preventDefault();
        return;
      }
      if (st.phase === "CORNER_PICK_TAKER" && btn && btn.team === st.setupContext.attTeam) {
        BG.Rules.selectCornerTaker(st, btn);
        interaction.draggingButtonId = btn.id;
        syncHud();
        e.preventDefault();
        return;
      }
      if (st.phase === "THROW_IN_PICK" && btn && btn.team === st.setupContext.team) {
        BG.Rules.selectThrowInTaker(st, btn);
        interaction.draggingButtonId = btn.id;
        syncHud();
        e.preventDefault();
        return;
      }

      if (btn && BG.Renderer.canDragInCurrentPhase(st, btn)) {
        interaction.draggingButtonId = btn.id;
        st.selectedButtonId = btn.id;
        syncHud();
        e.preventDefault();
        return;
      }

      if (st.phase === "PLAYING" && btn && BG.Rules.canSelectButtonToShoot(st, btn)) {
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;
        interaction.aiming = true;
        interaction.aimIsTouch = isTouch;
        interaction.aimButtonId = btn.id;
        interaction.aimAnchorX = btn.x;
        interaction.aimAnchorY = btn.y;
        interaction.aimStartClientX = clientX;
        interaction.aimStartClientY = clientY;
        interaction.aimDirX = 0;
        interaction.aimDirY = 0;
        interaction.aimPower01 = 0;
        st.selectedButtonId = btn.id;
        syncHud();
        e.preventDefault();
        return;
      }

      // En PC y pantallas táctiles: si ya hay un botón seleccionado (o pateador obligado en córner/lateral/tiro libre),
      // permitir arrastrar desde CUALQUIER zona libre de la mesa para apuntar con recorrido completo aunque el botón esté contra un borde
      if (st.phase === "PLAYING" && !btn) {
        const preSelId = st.forcedShooterId || st.selectedButtonId;
        const preSel = preSelId ? st.buttons.find((b) => b.id === preSelId) : null;
        if (preSel && BG.Rules.canSelectButtonToShoot(st, preSel)) {
          const clientX = e.touches ? e.touches[0].clientX : e.clientX;
          const clientY = e.touches ? e.touches[0].clientY : e.clientY;
          interaction.aiming = true;
          interaction.aimIsTouch = isTouch;
          interaction.aimButtonId = preSel.id;
          interaction.aimAnchorX = wx;
          interaction.aimAnchorY = wy;
          interaction.aimStartClientX = clientX;
          interaction.aimStartClientY = clientY;
          interaction.aimDirX = 0;
          interaction.aimDirY = 0;
          interaction.aimPower01 = 0;
          st.selectedButtonId = preSel.id;
          syncHud();
          e.preventDefault();
          return;
        }
      }

      if (btn) {
        st.selectedButtonId = btn.id;
        renderSelectedButtonCard(st);
      }
    };

    const onMove = (e) => {
      if (!matchState) return;
      const st = matchState;
      const { wx, wy } = getWorldPoint(e);

      if (interaction.draggingBall) {
        if (st.training && BG.Training && typeof BG.Training.dragBall === "function") {
          BG.Training.dragBall(st, wx, wy);
        } else if (st.challenge && st.setupContext && st.setupContext.allowBallDrag && BG.Challenges && typeof BG.Challenges.dragBallInSetup === "function") {
          BG.Challenges.dragBallInSetup(st, wx, wy);
        } else {
          BG.Rules.dragBallInGoalKick(st, wx, wy);
        }
        e.preventDefault();
        return;
      }

      if (interaction.draggingButtonId) {
        const btn = st.buttons.find((b) => b.id === interaction.draggingButtonId);
        if (btn) {
          if (st.training && BG.Training && typeof BG.Training.dragButton === "function") {
            BG.Training.dragButton(st, btn, wx, wy);
          } else {
            BG.Rules.dragButtonInSetup(st, btn, wx, wy);
          }
        }
        e.preventDefault();
        return;
      }

      if (interaction.aiming) {
        const btn = st.buttons.find((b) => b.id === interaction.aimButtonId);
        if (btn) {
          const ax = interaction.aimAnchorX !== null ? interaction.aimAnchorX : btn.x;
          const ay = interaction.aimAnchorY !== null ? interaction.aimAnchorY : btn.y;
          const dx = ax - wx;
          const dy = ay - wy;
          const dist = hypot(dx, dy);
          interaction.aimDirX = dx;
          interaction.aimDirY = dy;
          const baseMaxPull = interaction.aimIsTouch ? 22 : 34;
          let maxPullDist = baseMaxPull;

          // Si el jugador está apretado contra el borde de la ventana (ej: lateral abajo o córner),
          // ajustar proporcionalmente el recorrido máximo hacia ese borde para poder alcanzar 100% de potencia sin quedarse sin pantalla.
          const isSetPieceEdge = st.currentShotType === "throwin" || st.currentShotType === "corner";
          const sx = interaction.aimStartClientX;
          const sy = interaction.aimStartClientY;
          const cx = e.touches && e.touches[0] ? e.touches[0].clientX : e.clientX;
          const cy = e.touches && e.touches[0] ? e.touches[0].clientY : e.clientY;
          if (typeof sx === "number" && typeof sy === "number" && typeof cx === "number" && typeof cy === "number" && typeof window !== "undefined") {
            const pdx = cx - sx;
            const pdy = cy - sy;
            const pLen = hypot(pdx, pdy);
            if (pLen > 4 && dist > 0.2) {
              const ux = pdx / pLen;
              const uy = pdy / pLen;
              const M = 12;
              const tX = ux > 0.001 ? (window.innerWidth - M - sx) / ux : ux < -0.001 ? (M - sx) / ux : Infinity;
              const tY = uy > 0.001 ? (window.innerHeight - M - sy) / uy : uy < -0.001 ? (M - sy) / uy : Infinity;
              const availPx = Math.max(24, Math.min(tX, tY));
              if (availPx < 135 || isSetPieceEdge) {
                const availWorldCm = availPx * (dist / pLen);
                maxPullDist = Math.min(baseMaxPull, Math.max(14.5, availWorldCm * 0.92));
              }
            }
          }
          interaction.aimPower01 = clamp(dist / maxPullDist, 0, 1);
        }
        e.preventDefault();
        return;
      }

      const hov = findButtonAt(wx, wy, 1.0);
      const newHov = hov ? hov.id : null;
      if (newHov !== interaction.hoverButtonId) {
        interaction.hoverButtonId = newHov;
        if (!st.selectedButtonId) renderSelectedButtonCard(st);
      }
    };

    const onUp = () => {
      if (!matchState) return;
      const st = matchState;

      if (interaction.draggingBall) {
        interaction.draggingBall = false;
        return;
      }
      if (interaction.draggingButtonId) {
        interaction.draggingButtonId = null;
        return;
      }
      if (interaction.aiming) {
        const btnId = interaction.aimButtonId;
        const dx = interaction.aimDirX;
        const dy = interaction.aimDirY;
        const pow = interaction.aimPower01;
        interaction.aiming = false;
        interaction.aimButtonId = null;
        interaction.aimAnchorX = null;
        interaction.aimAnchorY = null;
        interaction.aimStartClientX = null;
        interaction.aimStartClientY = null;
        interaction.aimPower01 = 0;

        if (pow >= 0.06) {
          if (st.training && BG.Training) {
            BG.Training.cancelAutoReset(st);
          }
          if (st.mode === "online" && BG.Online) {
            BG.Online.sendShot(st, btnId, dx, dy, pow);
          }
          BG.Rules.executeShot(st, btnId, dx, dy, pow, 0);
          syncHud();
        }
      }
    };

    const onCancel = () => {
      interaction.draggingBall = false;
      interaction.draggingButtonId = null;
      interaction.aiming = false;
      interaction.aimButtonId = null;
      interaction.aimAnchorX = null;
      interaction.aimAnchorY = null;
      interaction.aimStartClientX = null;
      interaction.aimStartClientY = null;
      interaction.aimPower01 = 0;
    };

    canvases.forEach((cv) => {
      cv.addEventListener("mousedown", onDown);
      cv.addEventListener("touchstart", onDown, { passive: false });
      cv.addEventListener("contextmenu", (ev) => {
        if (matchState && matchState.training) ev.preventDefault();
      });
    });
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onUp);
    window.addEventListener("touchcancel", onCancel);
  }

  function setCameraMode(mode) {
    if (!matchState) return;
    const safeMode = mode === "2d" ? "2d" : "3d_table";
    if (safeMode !== "2d" && !(BG.Renderer3D && BG.Renderer3D.isAvailable())) {
      if (typeof window.showToast === "function") window.showToast("Vista 3D no disponible en este navegador", "error");
      return;
    }
    matchState.cameraMode = safeMode;
    syncCanvasVisibility();
    syncHud();
  }

  function toggleButtonSkin() {
    // Opción retirada: se mantiene siempre el acabado uniforme del equipo para mejor legibilidad
    if (!matchState) return;
    matchState.buttonSkin = "uniform";
    syncHud();
  }

  function applySelectedQuickFormation() {
    if (!matchState || isInputBlocked(matchState)) return;
    const sel = el("gameQuickFormationSelect");
    if (!sel || !sel.value) return;
    BG.Rules.applySavedFormationInPhase(matchState, matchState.phaseTeam, sel.value);
    syncHud();
  }

  async function saveCurrentQuickFormation() {
    if (!matchState || isInputBlocked(matchState)) return;
    const trF = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const promptTxt = trF("Nombre para guardar esta formación (ej: Mi defensa córner, Saque ofensivo):");
    const name = await uiPrompt({
      title: trF("💾 Guardar Formación"),
      message: promptTxt,
      placeholder: trF("Ej: Mi defensa córner"),
      confirmText: trF("Guardar"),
      cancelText: trF("Cancelar"),
      maxLength: 32,
    });
    if (!name || !name.trim()) return;
    const ok = BG.Rules.saveTeamFormation(matchState, matchState.phaseTeam, name.trim());
    if (ok) {
      populateSavedFormationsDropdown();
      const sel = el("gameQuickFormationSelect");
      if (sel) sel.value = "custom:" + name.trim().slice(0, 32);
      if (typeof window.showToast === "function") {
        window.showToast(`💾 ${trF("Formación")} "${trF(name.trim())}" ${trF("guardada y lista para usar.")}`, "success");
      }
      syncHud();
    } else if (BG.Rules.canCreateNewCustomFormation && !BG.Rules.canCreateNewCustomFormation(name.trim()).ok && BG.Edition && BG.Edition.openDlcPrompt) {
      BG.Edition.openDlcPrompt("Más formaciones guardadas", "club_manager");
    }
  }

  function deleteSelectedQuickFormation() {
    const sel = el("gameQuickFormationSelect");
    if (!sel || !sel.value || !sel.value.startsWith("custom:")) {
      if (typeof window.showToast === "function") window.showToast("Solo se pueden eliminar formaciones guardadas por vos (⭐)", "info");
      return;
    }
    const name = sel.value.slice("custom:".length);
    if (BG.Rules.deleteSavedFormation(name)) {
      populateSavedFormationsDropdown();
      if (typeof window.showToast === "function") window.showToast(`Formación "${name}" eliminada`, "info");
    }
  }

  function confirmCurrentPhase() {
    if (!matchState || isInputBlocked(matchState)) return;
    if (matchState.challenge && BG.Challenges && BG.Challenges.handleConfirmSetup(matchState)) {
      syncHud();
      return;
    }
    BG.Rules.confirmCurrentSetupPhase(matchState);
    if (matchState.mode === "online" && BG.Online) {
      BG.Online.sendConfirmPhase(matchState);
      lastRemoteActionTs = Date.now();
    }
    syncHud();
  }

  function autoArrangeCurrentPhase() {
    if (!matchState || isInputBlocked(matchState)) return;
    BG.Rules.autoArrangeForCurrentPhase(matchState);
    syncHud();
  }

  function callCoinToss(side) {
    if (!matchState || matchState.phase !== "TOSS" || !matchState.toss || matchState.toss.step !== "call") return;
    if (!BG.Rules || typeof BG.Rules.startCoinFlip !== "function") return;
    const res = BG.Rules.startCoinFlip(matchState, side);
    if (!res) return;
    if (window.BotonSound && typeof window.BotonSound.playButtonHit === "function") {
      window.BotonSound.playButtonHit(0.55);
    }
    lastTossRenderKey = "";
    syncHud();
    if (tossFlipTimerId !== null) clearTimeout(tossFlipTimerId);
    tossFlipTimerId = setTimeout(() => {
      tossFlipTimerId = null;
      if (!matchState || matchState.phase !== "TOSS" || !matchState.toss || matchState.toss.step !== "flipping") return;
      matchState.toss.step = "result_pause";
      if (window.BotonSound && typeof window.BotonSound.playButtonHit === "function") {
        window.BotonSound.playButtonHit(0.32);
      }
      lastTossRenderKey = "";
      syncHud();
      tossFlipTimerId = setTimeout(() => {
        tossFlipTimerId = null;
        if (!matchState || matchState.phase !== "TOSS" || !matchState.toss || matchState.toss.step !== "result_pause") return;
        BG.Rules.finishCoinFlip(matchState);
        lastTossRenderKey = "";
        syncHud();
      }, 1150);
    }, 1200);
  }

  function tossChoice(type, value) {
    if (!matchState || isInputBlocked(matchState)) return;
    if (matchState.mode === "online" && BG.Online) {
      BG.Online.sendTossChoice(type, value);
    }
    BG.Rules.handleTossChoice(matchState, type, value);
    syncHud();
  }

  function toggleAimArrow() {
    if (!matchState || matchState.aimArrowLocked) return;
    matchState.showAimArrow = !matchState.showAimArrow;
    syncHud();
  }

  function togglePauseClock() {
    if (!matchState || matchState.phase === "FULL_TIME") return;
    const st = matchState;

    // En modo Online: pausa sincronizada para ambos jugadores, máx. 3 pausas por jugador y máx. 30s cada una
    if (st.mode === "online" && st.onlineRoom && BG.Online) {
      const mySeat = st.onlineRoom.seat;
      if (!st.onlinePausesUsed) st.onlinePausesUsed = [0, 0];

      if (st.isPaused) {
        if (st.onlinePauseBySeat !== mySeat) {
          if (typeof window.showToast === "function") {
            window.showToast("⏳ Solo quien pidió la pausa puede reanudar antes de los 30s.", "info");
          }
          return;
        }
        st.isPaused = false;
        st.onlinePauseBySeat = null;
        st.onlinePauseRemainingSec = null;
        if (window.BotonSound && typeof window.BotonSound.setCrowdActive === "function") {
          window.BotonSound.setCrowdActive(true);
        }
        BG.Online.sendResume(st, mySeat, false);
        syncHud();
        return;
      }

      const used = st.onlinePausesUsed[mySeat] || 0;
      if (used >= ONLINE_MAX_PAUSES) {
        if (typeof window.showToast === "function") {
          window.showToast(`⛔ Ya agotaste tus ${ONLINE_MAX_PAUSES} pausas en este partido.`, "error");
        }
        return;
      }

      st.onlinePausesUsed[mySeat] = used + 1;
      st.isPaused = true;
      st.onlinePauseBySeat = mySeat;
      st.onlinePauseRemainingSec = ONLINE_PAUSE_MAX_SEC;
      interaction.aiming = false;
      interaction.aimButtonId = null;
      interaction.aimPower01 = 0;
      interaction.draggingButtonId = null;
      interaction.draggingBall = false;
      if (window.BotonSound && typeof window.BotonSound.setCrowdActive === "function") {
        window.BotonSound.setCrowdActive(false);
      }
      BG.Online.sendPause(st, mySeat, ONLINE_PAUSE_MAX_SEC, st.onlinePausesUsed[mySeat]);
      syncHud();
      return;
    }

    st.isPaused = !st.isPaused;
    if (window.BotonSound && typeof window.BotonSound.setCrowdActive === "function") {
      window.BotonSound.setCrowdActive(!st.isPaused);
    }
    if (st.isPaused) {
      interaction.aiming = false;
      interaction.aimButtonId = null;
      interaction.aimPower01 = 0;
      interaction.draggingButtonId = null;
      interaction.draggingBall = false;
    }
    syncHud();
  }

  function renderAiMemoryBanner() {
    const box = el("gameAiMemoryInfo");
    if (!box || !BG.AI || !BG.AI.getMemorySummary) return;
    const m = BG.AI.getMemorySummary();
    const trM = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const curLang = (window.BotonI18n && typeof window.BotonI18n.getLang === "function") ? window.BotonI18n.getLang() : "es";
    const wL = curLang === "en" ? "W" : curLang === "pt" ? "V" : "G";
    const dL = curLang === "en" ? "D" : "E";
    const lL = curLang === "en" ? "L" : curLang === "pt" ? "D" : "P";
    if (m.matchesPlayed === 0 && m.shotsObserved === 0) {
      box.innerHTML = `🧠 <strong>${escapeHtml(trM("Memoria Táctica IA:"))}</strong> ${escapeHtml(trM("Lista para aprender tu estilo de juego (se activa en Niveles 4 y 5)."))}`;
    } else {
      box.innerHTML = `🧠 <strong>${escapeHtml(trM("Memoria Táctica IA:"))}</strong> ${m.matchesPlayed} ${escapeHtml(trM("partido(s)"))} ${escapeHtml(trM("y"))} ${m.shotsObserved} ${escapeHtml(trM("tiros analizados"))} (${escapeHtml(trM("Adaptación"))} <strong>${m.adaptPct}%</strong> • ${escapeHtml(trM("Balance IA"))}: <span data-no-i18n="1">${m.aiWins}${wL}-${m.draws}${dL}-${m.aiLosses}${lL}</span>)
        <button type="button" class="btn btn-outline btn-xs" style="margin-left:0.4rem;" onclick="BotonGame.UI.resetAiMemory()" title="${escapeHtml(trM("Borrar aprendizaje acumulado de la IA"))}">${escapeHtml(trM("↺ Reiniciar memoria"))}</button>`;
    }
  }

  async function resetAiMemory() {
    if (!BG.AI || !BG.AI.resetMemory) return;
    const trM = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const okMem = await uiConfirm({
      title: trM("🧠 Memoria Táctica IA"),
      message: trM("¿Reiniciar la memoria táctica aprendida por la IA?"),
      confirmText: trM("Reiniciar"),
      cancelText: trM("Cancelar"),
      danger: true,
    });
    if (!okMem) return;
    BG.AI.resetMemory();
    renderAiMemoryBanner();
    if (typeof window.showToast === "function") window.showToast(trM("Memoria táctica de la IA reiniciada"), "info");
  }

  function syncAiDiffVisibility() {
    const mode = el("gameMode")?.value || "ai";
    const isAi = mode === "ai";
    el("gameAiDiffWrap")?.classList.toggle("hidden", !isAi);
    el("gameAiMemoryInfo")?.classList.toggle("hidden", !isAi);
    el("quickAdvTeam2Wrap")?.classList.toggle("hidden", isAi);
    el("quickAdvAiAutoNote")?.classList.toggle("hidden", !isAi);
    const lblForm1 = el("lblQuickForm1");
    if (lblForm1) {
      const trF = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
      lblForm1.textContent = trF(isAi ? "Formación inicial (Tu equipo)" : "Formación inicial (Local)");
    }
    if (isAi) renderAiMemoryBanner();
  }

  function applyEditionUiRules() {
    if (!BG.Edition) return;
    if (BG.Edition.isDesktopApp()) {
      el("btnPwaInstall")?.classList.add("hidden");
    }
    if (BG.Edition.isDemo()) {
      el("demoEditionBanner")?.classList.remove("hidden");
      // En Demo se habilitan 3 partidos online Ranked (15 min)/día; bloquear opciones exclusivas (Bo3, Pro)
      const seriesSelOnline = el("gameOnlineSeries");
      if (seriesSelOnline) {
        Array.from(seriesSelOnline.options).forEach((o) => {
          if (o.value === "3") {
            o.disabled = true;
            if (!o.textContent.includes("🔒")) o.textContent = "🔒 " + o.textContent;
          }
        });
        seriesSelOnline.value = "1";
      }
      const proChk = el("gameOnlineProMode");
      if (proChk) {
        proChk.checked = false;
        proChk.disabled = true;
      }
      syncOnlineDemoQuotaUi();
    } else {
      return;
    }

    // En Demo: restringir selector de IA a niveles 1–3 y formato de campeonato a Copa 8
    ["gameAiDifficulty", "gameChampAiDiff"].forEach((id) => {
      const sel = el(id);
      if (!sel) return;
      Array.from(sel.options).forEach((opt) => {
        if (!BG.Edition.canUseAiLevel(opt.value)) {
          opt.disabled = true;
          if (!opt.textContent.includes("🔒")) opt.textContent = "🔒 " + opt.textContent;
        }
      });
      if (!BG.Edition.canUseAiLevel(sel.value)) sel.value = "3";
    });

    const fmtSel = el("gameChampFormat");
    if (fmtSel) {
      Array.from(fmtSel.options).forEach((opt) => {
        if (!BG.Edition.canUseFormat(opt.value)) {
          opt.disabled = true;
          if (!opt.textContent.includes("🔒")) opt.textContent = "🔒 " + opt.textContent;
        }
      });
      if (!BG.Edition.canUseFormat(fmtSel.value)) fmtSel.value = "copa8";
    }

    // Limitar equipos seleccionables en Partido Rápido / Campeonato / Online a los 8 clubes de Demo
    ["gameTeam1", "gameTeam2", "gameChampTeam", "gameOnlineHostTeam", "gameOnlineGuestTeam"].forEach((id) => {
      const sel = el(id);
      if (!sel) return;
      Array.from(sel.options).forEach((opt) => {
        if (opt.value !== "__RANDOM__" && !BG.Edition.canUseClub(opt.value)) {
          opt.disabled = true;
          if (!opt.textContent.includes("🔒")) opt.textContent = "🔒 " + opt.textContent;
        }
      });
      if (sel.value !== "__RANDOM__" && !BG.Edition.canUseClub(sel.value)) {
        const firstAllowed = Array.from(sel.options).find((o) => !o.disabled);
        if (firstAllowed) sel.value = firstAllowed.value;
      }
    });
  }

  function syncQuickMatchCrests() {
    [["gameTeam1", "quickCrest1"], ["gameTeam2", "quickCrest2"], ["trainTeamSelect", "trainCrest"]].forEach(([selId, boxId]) => {
      const box = el(boxId);
      const name = el(selId)?.value || "";
      if (!box) return;
      if (name === "__RANDOM__") {
        box.innerHTML = "🎲";
        return;
      }
      const badge = getBadgeUrl(name);
      box.innerHTML = badge ? `<img src="${badge}" alt="">` : "🛡️";
    });
  }

  function awardProgressionForMatch(st) {
    if (!st || st.challenge || st.training || st._progressionAwarded || !BG.Progression) return;
    st._progressionAwarded = true;
    const mySeat = st.mode === "online" && st.onlineRoom
      ? (st.onlineRoom.seat === 1 ? 1 : 0)
      : (st.mode === "ai" ? (1 - st.aiTeam) : 0);
    const sMine = (st.teams[mySeat] && st.teams[mySeat].score) || 0;
    const sOpp = (st.teams[1 - mySeat] && st.teams[1 - mySeat].score) || 0;
    const penWin = st.shootout && st.shootout.winner === mySeat;
    const won = sMine > sOpp || !!penWin;
    const myClubName = (st.teams[mySeat] && st.teams[mySeat].name) || "";
    const themeId = (BG.TableThemes && typeof BG.TableThemes.getActiveId === "function")
      ? BG.TableThemes.getActiveId()
      : "clasica";
    const res = BG.Progression.recordMatchCompleted({
      mode: st.mode,
      won,
      goalsScored: sMine,
      goalsConceded: sOpp,
      clubName: myClubName,
      isChampionship: !!st.championshipCtx,
      tableThemeId: themeId,
    });
    let evoRes = null;
    if (window.StandaloneApp && typeof window.StandaloneApp.recordCustomClubMatch === "function" && myClubName) {
      const scorerEntries = (st.matchEvents || [])
        .filter((ev) => ev && ev.type === "goal" && ev.teamIdx === mySeat)
        .map((ev) => ({ playerName: ev.playerName || "", number: ev.number || "" }));
      const gkBtn = (st.buttons || []).find((b) => b && b.team === mySeat && b.isGK);
      evoRes = window.StandaloneApp.recordCustomClubMatch({
        teamName: myClubName,
        won,
        cleanSheet: sOpp === 0,
        scorerEntries,
        gkName: (gkBtn && gkBtn.name) || "",
        isChampionship: !!st.championshipCtx,
      });
    }
    if (typeof window.showToast === "function") {
      const parts = [];
      if (res && res.prestigeGain > 0) parts.push(`+${res.prestigeGain} ⭐ Prestigio`);
      if (res && res.xpGain > 0) parts.push(`+${res.xpGain} XP`);
      if (res && res.leveledUp) parts.push(`🎖️ ¡Subiste a Nivel ${res.newLevel}!`);
      if (res && res.dailyCompleted) parts.push(`📅 Misión Diaria completada`);
      if (res && res.weeklyMissionsCompleted && res.weeklyMissionsCompleted.length > 0) {
        parts.push(`🎯 +${res.weeklyMissionsCompleted.length} Misión Semanal`);
      }
      if (res && res.flashCompleted) {
        parts.push(`⚡ Evento Relámpago completado (+${res.flashCompleted.prestige} ⭐)`);
      }
      if (res && res.consistencyAward) parts.push(`🗓️ Constancia ${res.consistencyAward.days}d`);
      if (evoRes && evoRes.peGained > 0) parts.push(`🏋️ +${evoRes.peGained} PE (${evoRes.clubName})`);
      if (parts.length > 0) {
        window.showToast(parts.join(" • "), "success");
      }
      if (evoRes && evoRes.levelUps && evoRes.levelUps.length > 0) {
        const upTxt = evoRes.levelUps.map((u) => `${u.name} → ${u.newRating} (${u.reason})`).join(", ");
        setTimeout(() => {
          window.showToast(`📈 ¡Evolución en ${evoRes.clubName}! ${upTxt}`, "success");
        }, 450);
      }
    }
  }

  function openPrestigeShop(tab) {
    switchSetupView("rewards");
    setRewardsTab(tab || "shop");
  }

  function setRewardsTab(tab) {
    activeRewardsTab = ["shop", "missions", "dlc", "trophies"].includes(tab) ? tab : "shop";
    ["shop", "missions", "dlc", "trophies"].forEach((t) => {
      el(`rewardsTab_${t}`)?.classList.toggle("hidden", t !== activeRewardsTab);
      const b = el(`btnRewardsTab_${t}`);
      if (b) {
        b.classList.toggle("btn-primary", t === activeRewardsTab);
        b.classList.toggle("btn-outline", t !== activeRewardsTab);
      }
    });
    if (activeRewardsTab === "shop" || activeRewardsTab === "trophies") {
      renderOnlineRewardsPanel(lastOnlineBoardRes || {});
    }
    if (activeRewardsTab === "missions") {
      renderOnlineMissionsPanel(lastOnlineBoardRes || {});
    }
    if (activeRewardsTab === "dlc") {
      renderDlcStorePanel();
    }
  }

  function renderDlcStorePanel() {
    const box = el("gameDlcStoreBox");
    if (!box || !BG.Edition || !Array.isArray(BG.Edition.DLC_CATALOG)) return;
    const trD = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const isSteam = BG.Edition.isSteamBuild && BG.Edition.isSteamBuild();
    const pMult = BG.Edition.getPrestigeMultiplier ? BG.Edition.getPrestigeMultiplier() : 1;

    box.innerHTML = `
      <div class="dlc-hero-box">
        <div>
          <div style="font-family:var(--font-heading,Outfit,sans-serif);font-size:1.05rem;font-weight:900;color:#fef08a;">💎 ${escapeHtml(trD("Expansiones y DLC"))}</div>
          <div style="font-size:0.78rem;color:#cbd5e1;margin-top:0.12rem;">${escapeHtml(trD("100% libre de Pay-to-Win: comodidad de gestión, personalización 3D y colecciones temáticas."))}</div>
        </div>
        ${pMult > 1 ? `<span class="home-mode-pill is-green">⚡ ⭐ ${escapeHtml(trD("Prestigio"))} ×${pMult}</span>` : `<span class="home-mode-pill is-gold">Steam DLC</span>`}
      </div>
      <div class="dlc-grid">
        ${BG.Edition.DLC_CATALOG.map((dlc) => {
          const owned = BG.Edition.hasDlc(dlc.id);
          const statusPill = owned
            ? `<span class="home-mode-pill is-green">${escapeHtml(trD("✓ Activo"))}</span>`
            : dlc.ready
              ? `<span class="dlc-price-pill">${escapeHtml(dlc.price)}</span>`
              : `<span class="home-mode-pill">${escapeHtml(trD("Próxima etapa"))}</span>`;
          const previewBtn = (!isSteam && dlc.ready)
            ? `<button type="button" class="btn ${owned ? "btn-outline" : "btn-glossy-green"} btn-xs" style="width:100%;font-weight:800;" onclick="BotonGame.UI.toggleDlcPreview('${dlc.id}')">${owned ? `✓ ${escapeHtml(trD("Modo Prueba Activo"))}` : `🧪 ${escapeHtml(trD("Probar gratis ahora"))}`}</button>`
            : "";
          const equipBundleBtn = (owned && Array.isArray(dlc.bundleItems) && dlc.bundleItems.length > 0)
            ? `<button type="button" class="btn btn-glossy-gold btn-xs" style="width:100%;font-weight:900;" onclick="BotonGame.UI.equipDlcBundle('${dlc.id}')">${escapeHtml(trD("✨ Equipar todo el pack ahora"))}</button>`
            : "";
          const steamBtn = `<button type="button" class="btn ${owned ? "btn-outline" : "btn-primary"} btn-xs" style="width:100%;font-weight:800;" onclick="BotonGame.Edition.openSteamWishlist()">🛒 ${escapeHtml(trD(owned ? "Disponible" : "Ver en Steam"))} • ${escapeHtml(dlc.price)}</button>`;
          return `<div class="dlc-card ${owned ? "is-owned" : !dlc.ready ? "is-soon" : ""}">
            <div class="dlc-card-head">
              <div>
                <div class="dlc-title">${dlc.icon} ${escapeHtml(trD(dlc.name))}</div>
                <div style="font-size:0.7rem;color:#94a3b8;margin-top:0.1rem;">${escapeHtml(trD(dlc.badge))}</div>
              </div>
              ${statusPill}
            </div>
            <div style="font-size:0.78rem;color:#cbd5e1;line-height:1.4;">${escapeHtml(trD(dlc.desc))}</div>
            <ul class="dlc-feature-list">
              ${dlc.features.map((f) => `<li>${escapeHtml(trD(f))}</li>`).join("")}
            </ul>
            <div class="dlc-card-foot">
              ${equipBundleBtn}
              ${previewBtn}
              ${steamBtn}
            </div>
          </div>`;
        }).join("")}
      </div>`;
  }

  function equipDlcBundle(dlcId) {
    if (!BG.Edition || !Array.isArray(BG.Edition.DLC_CATALOG) || !BG.Progression) return;
    const dlc = BG.Edition.DLC_CATALOG.find((d) => d.id === dlcId);
    if (!dlc || !Array.isArray(dlc.bundleItems) || dlc.bundleItems.length === 0) return;
    const trD = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    if (!BG.Edition.hasDlc(dlcId)) {
      BG.Edition.openDlcPrompt(dlc.name, dlcId);
      return;
    }
    dlc.bundleItems.forEach((cid) => {
      BG.Progression.equipCosmetic(cid);
    });
    if (typeof window.showToast === "function") {
      window.showToast(`✨ ${trD(dlc.name)}: ${trD("¡Todo el pack 3D equipado! Entrá a un partido para verlo.")}`, "success");
    }
    renderDlcStorePanel();
    renderOnlineRewardsPanel(lastOnlineBoardRes || {});
    renderHomeHub();
  }

  function toggleDlcPreview(dlcId) {
    if (!BG.Edition || typeof BG.Edition.togglePreviewDlc !== "function") return;
    const nowOn = BG.Edition.togglePreviewDlc(dlcId);
    const dlc = (BG.Edition.DLC_CATALOG || []).find((d) => d.id === dlcId);
    const trD = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const packTitle = dlc ? trD(dlc.name) : dlcId;
    if (typeof window.showToast === "function") {
      window.showToast(nowOn ? `💎 ${trD("Modo Prueba Activo")}: ${packTitle}` : `${trD("Modo Prueba desactivado.")} (${packTitle})`, nowOn ? "success" : "info");
    }
    renderDlcStorePanel();
    renderHomeHub();
    renderOnlineRewardsPanel(lastOnlineBoardRes || {});
  }

  function setShopCategory(cat) {
    const allowed = ["all", "ball", "goal_fx", "btn_finish", "goal_style", "trail", "pitch_fx", "theme", "crest"];
    activeShopCategory = allowed.includes(cat) ? cat : "all";
    renderOnlineRewardsPanel(lastOnlineBoardRes || {});
  }

  function renderCosmeticSwatch(item) {
    if (!item) return "";
    const id = item.id || "";
    if (item.kind === "crest") {
      if (window.StandaloneApp && typeof window.StandaloneApp.buildCrestSvgDataUrl === "function") {
        const url = window.StandaloneApp.buildCrestSvgDataUrl({
          shape: "classic", pattern: "stripes", color1: "#0284c7", color2: "#f8fafc", monogram: "BF", icon: "ball", premiumFrame: id,
        });
        return `<div class="cosmetic-swatch swatch-crest"><img src="${url}" alt="" style="width:40px;height:40px;object-fit:contain;"></div>`;
      }
      return `<div class="cosmetic-swatch swatch-title">${item.icon || "🛡️"}</div>`;
    }
    if (item.kind === "ball") {
      return `<div class="cosmetic-swatch swatch-ball skin-${escapeHtml(id)}"></div>`;
    }
    if (item.kind === "trail") {
      return `<div class="cosmetic-swatch swatch-trail skin-${escapeHtml(id)}"></div>`;
    }
    if (item.kind === "theme") {
      if (Array.isArray(item.swatch) && item.swatch.length >= 2) {
        return `<div class="cosmetic-swatch swatch-theme" style="background:${item.swatch[1]};border-color:${item.swatch[0]};"></div>`;
      }
      return `<div class="cosmetic-swatch swatch-theme skin-${escapeHtml(id)}"></div>`;
    }
    if (item.kind === "goal_fx") {
      return `<div class="cosmetic-swatch swatch-goal-fx skin-${escapeHtml(id)}">${item.icon || "🎉"}</div>`;
    }
    if (item.kind === "btn_finish") {
      return `<div class="cosmetic-swatch swatch-finish skin-${escapeHtml(id)}"></div>`;
    }
    if (item.kind === "goal_style") {
      return `<div class="cosmetic-swatch swatch-net skin-${escapeHtml(id)}"></div>`;
    }
    if (item.kind === "pitch_fx") {
      return `<div class="cosmetic-swatch swatch-pitch-fx">${item.icon || "🚩"}</div>`;
    }
    return `<div class="cosmetic-swatch swatch-title">${item.icon || "🎨"}</div>`;
  }

  function rerollDailyMission() {
    if (!BG.Progression || typeof BG.Progression.rerollDailyMission !== "function") return;
    const r = BG.Progression.rerollDailyMission();
    if (!r || !r.success) {
      if (typeof window.showToast === "function") {
        window.showToast((r && r.error) || "No se pudo cambiar la misión diaria.", "info");
      }
      return;
    }
    renderHomeProgressionStrip();
    if (typeof window.showToast === "function" && r.mission) {
      window.showToast(`🔄 Nueva misión diaria: ${r.mission.title} (+${r.mission.prestige} ⭐)`, "info");
    }
  }

  function renderHomeProgressionStrip() {
    const strip = el("gameHomeProgressionStrip");
    if (!strip || !BG.Progression) return;
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const lvl = BG.Progression.getLevelInfo();
    const prest = BG.Progression.getPrestige();
    const daily = BG.Progression.getDailyMission();
    const wk = BG.Progression.getWeeklyConsistency();
    const dailyPct = Math.min(100, Math.round((daily.progress / Math.max(1, daily.target)) * 100));

    const nextMilestoneLv = lvl.level >= 50 ? 50 : Math.ceil((lvl.level + 1) / 5) * 5;
    const nextMilestoneBonus = nextMilestoneLv <= 5 ? 30 : nextMilestoneLv <= 10 ? 50 : nextMilestoneLv <= 15 ? 75 : 100;
    const milestoneNote = lvl.level >= 50
      ? "🏆 Nv. Máximo"
      : `Bono Nv.${nextMilestoneLv}: +${nextMilestoneBonus}⭐`;

    const pipsHtml = [1, 2, 3, 4, 5].map((d) => {
      const lit = wk.daysActive >= d;
      const isBonus = d === 3 || d === 5;
      const lbl = d === 3 ? "D3★" : d === 5 ? "D5★" : `D${d}`;
      return `<div class="week-pip ${lit ? "is-lit" : ""} ${isBonus ? "is-bonus" : ""}" title="${d === 3 ? "+25 ⭐" : d === 5 ? "+50 ⭐" : `Día ${d}`}">${lbl}</div>`;
    }).join("");

    // Tarjeta 2: Mi Club (Protagonista en el centro)
    let clubCardHtml = "";
    const isDemoEd = !!(BG.Edition && BG.Edition.isDemo());
    if (isDemoEd) {
      clubCardHtml = `
        <div id="btnHomeMyClubs" class="home-prog-card is-myclub is-locked" role="button" tabindex="0" onclick="BotonGame.Edition.openUpgradePrompt('Editor de Clubes')">
          <div class="home-club-top">
            <strong class="home-club-kicker">🔒 ${escapeHtml(tr("Mi Club"))}</strong>
            <span class="home-mode-pill">Demo</span>
          </div>
          <div class="home-club-empty-desc">${escapeHtml(tr("Personalizá escudo, plantel y entrená atributos en la Versión Completa"))}</div>
          <button type="button" class="btn btn-outline btn-xs home-club-open-btn" onclick="event.stopPropagation(); BotonGame.Edition.openUpgradePrompt('Editor de Clubes')">⭐ ${escapeHtml(tr("Desbloquear"))} ▸</button>
        </div>`;
    } else {
      const customEqs = (window.state && window.state.bootstrap && Array.isArray(window.state.bootstrap.equipos))
        ? window.state.bootstrap.equipos.filter((e) => e && e.isCustom)
        : [];
      const activeTeamName = (activeChamp && activeChamp.phase !== "finished" && activeChamp.userTeam)
        ? activeChamp.userTeam
        : null;
      const fallbackCustom = customEqs[0] ? customEqs[0].nombre : null;
      const pickName = activeTeamName || fallbackCustom;
      const meta = pickName && window.StandaloneApp && typeof window.StandaloneApp.getCustomClubMeta === "function"
        ? window.StandaloneApp.getCustomClubMeta(pickName)
        : null;

      if (pickName && meta) {
        const curLvl = Math.round(Number(meta.nivel) || 60);
        const pe = Math.round(Number(meta.trainingPoints) || 0);
        const clubPot = Math.max(curLvl, Math.round(Number(meta.potencial) || 91));
        const clubPct = curLvl >= clubPot ? 100 : Math.max(8, Math.min(100, Math.round(((curLvl - 50) / Math.max(1, clubPot - 50)) * 100)));
        const crest = getBadgeUrl(pickName);
        const isCareerAct = !!(activeChamp && activeChamp.kind === "career_leagues" && activeChamp.divisions && activeChamp.userTeam === pickName);
        const uDiv = isCareerAct ? (BG.Championship.getUserDivision(activeChamp) || "") : "";
        const hasPe = pe >= 3;
        const clubCtaLbl = hasPe ? `${tr("Entrenar")} ▸` : `${tr("Gestionar")} ▸`;
        clubCardHtml = `
          <div id="btnHomeMyClubs" class="home-prog-card is-myclub${hasPe ? " has-pe" : ""}" role="button" tabindex="0" onclick="StandaloneApp.openClubEditorFor('${escapeJs(pickName)}')">
            <div class="home-club-top">
              <strong class="home-club-kicker">🛡️ ${escapeHtml(tr("Mi Club"))}</strong>
              <div style="display:flex;align-items:center;gap:0.28rem;">
                ${uDiv ? `<span class="career-div-pill div-${uDiv}" style="font-size:0.62rem;padding:0.06rem 0.4rem;">Liga ${uDiv}</span>` : ""}
                <span class="home-mode-pill is-gold">OVR ${curLvl}</span>
              </div>
            </div>
            <div class="home-club-hero-row">
              <div class="home-club-crest">${crest ? `<img src="${escapeHtml(crest)}" alt="">` : "🛡️"}</div>
              <div class="home-club-meta">
                <div class="home-club-name" title="${escapeHtml(pickName)}">${escapeHtml(pickName)}</div>
                <div class="online-progress-track" style="height:5px;"><div class="online-progress-fill is-lime" style="width:${clubPct}%;"></div></div>
                <div class="home-club-sub">
                  <span>${curLvl >= clubPot ? "🏆 POT MAX" : `${escapeHtml(tr("Pot."))} ${clubPot}`}</span>
                  <span class="home-club-pe${hasPe ? " is-hot" : ""}">🏋️ ${pe} PE</span>
                </div>
              </div>
              <button type="button" class="btn btn-xs home-club-open-btn${hasPe ? " is-hot" : ""}" onclick="event.stopPropagation(); StandaloneApp.openClubEditorFor('${escapeJs(pickName)}')">${escapeHtml(clubCtaLbl)}</button>
            </div>
          </div>`;
      } else {
        clubCardHtml = `
          <div id="btnHomeMyClubs" class="home-prog-card is-myclub is-create" role="button" tabindex="0" onclick="StandaloneApp.openClubEditor()">
            <div class="home-club-top">
              <strong class="home-club-kicker">🛡️ ${escapeHtml(tr("Mi Club"))}</strong>
              <span class="home-mode-pill is-gold">OVR 60+ • 1–99</span>
            </div>
            <div class="home-club-empty-desc">${escapeHtml(tr("Creá tu club propio, diseñá el escudo y desarrollá el potencial de tus 21 jugadores"))}</div>
            <button type="button" class="btn btn-glossy-gold btn-xs home-club-open-btn" onclick="event.stopPropagation(); StandaloneApp.openClubEditor()">🛠️ ${escapeHtml(tr("Crear Mi Club"))} ▸</button>
          </div>`;
      }
    }

    // Tarjeta 3: Tienda & Premios (acceso único; Logros vive solo en el header superior)
    const progSt = BG.Progression.getState();
    const catalog = BG.Progression.getCatalog ? BG.Progression.getCatalog() : [];
    const unlockedSet = new Set(Array.isArray(progSt.unlockedCosmetics) ? progSt.unlockedCosmetics : []);
    const unlockedCount = catalog.filter((c) => !c.dlcId && unlockedSet.has(c.id)).length;
    const locked = catalog.filter((c) => !c.dlcId && !unlockedSet.has(c.id) && (c.cost || 0) > 0);
    const affordable = locked.filter((c) => prest >= c.cost).sort((a, b) => b.cost - a.cost);
    const upcoming = locked.filter((c) => prest < c.cost).sort((a, b) => a.cost - b.cost);
    const spotItem = affordable[0] || upcoming[0] || null;

    let spotHtml = "";
    if (spotItem) {
      const cost = spotItem.cost || 0;
      const canBuy = prest >= cost;
      const pct = cost <= 0 ? 100 : Math.min(100, Math.round((prest / cost) * 100));
      const miss = Math.max(0, cost - prest);
      spotHtml = `
        <div class="home-reward-spotlight ${canBuy ? "is-ready" : ""}">
          ${renderCosmeticSwatch(spotItem)}
          <div class="home-reward-spot-info">
            <div class="home-reward-spot-name" title="${escapeHtml(spotItem.desc || spotItem.name)}">${escapeHtml(spotItem.name)}</div>
            ${canBuy
              ? `<div style="font-size:0.67rem;color:#6ee7b7;font-weight:700;">✨ ${escapeHtml(tr("¡Listo para canjear!"))}</div>`
              : `<div class="online-progress-track" style="height:4px;margin:0.15rem 0 0.1rem;"><div class="online-progress-fill is-lime" style="width:${pct}%;"></div></div>
                 <div style="font-size:0.66rem;color:#cbd5e1;">${escapeHtml(tr("Meta"))} ${cost}⭐ • ${escapeHtml(tr("Faltan"))} ${miss}⭐</div>`
            }
          </div>
          ${canBuy
            ? `<button type="button" class="btn btn-glossy-green btn-xs" style="font-weight:800;flex-shrink:0;" onclick="event.stopPropagation(); BotonGame.UI.unlockOnlineCosmetic('${spotItem.id}')">🔓 ${cost}⭐</button>`
            : `<button type="button" class="btn btn-outline btn-xs" style="flex-shrink:0;border-radius:999px;" onclick="event.stopPropagation(); BotonGame.UI.openPrestigeShop('shop')">${escapeHtml(tr("Tienda"))} ▸</button>`
          }
        </div>`;
    } else {
      spotHtml = `
        <div class="home-reward-spotlight is-ready" style="justify-content:space-between;">
          <span style="font-size:0.74rem;color:#fde68a;font-weight:800;">👑 ${escapeHtml(tr("¡Colección 3D completa!"))}</span>
          <button type="button" class="btn btn-outline btn-xs" style="border-radius:999px;" onclick="event.stopPropagation(); BotonGame.UI.openPrestigeShop('shop')">${escapeHtml(tr("Tienda"))} ▸</button>
        </div>`;
    }

    strip.innerHTML = `
      <div class="home-prog-card is-gold is-profile">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:0.35rem;">
          <strong style="color:#fde68a;font-size:0.86rem;">🏆 Nv. ${lvl.level}</strong>
          <span class="home-prog-milestone" style="font-size:0.66rem;">⭐ ${milestoneNote}</span>
        </div>
        <div class="online-progress-track" style="height:6px;"><div class="online-progress-fill is-lime" style="width:${lvl.pct}%;"></div></div>
        <div class="home-cons-inline">
          <span style="font-size:0.66rem;color:#cbd5e1;white-space:nowrap;">${lvl.level >= 50 ? "Máximo" : `XP ${lvl.inLevelXp}/${lvl.nextLevelXp}`}</span>
          <div style="display:flex;align-items:center;gap:0.28rem;" title="Jugá 3 días (+25 ⭐) o 5 días (+50 ⭐) esta semana">
            <span style="font-size:0.64rem;color:#e2e8f0;font-weight:700;white-space:nowrap;">🗓️ ${Math.min(5, wk.daysActive)}/5d</span>
            <div class="week-pips-row week-pips-segmented">${pipsHtml}</div>
          </div>
        </div>
      </div>

      ${clubCardHtml}

      <div id="btnHomeShop" class="home-prog-card is-rewards" role="button" tabindex="0" onclick="BotonGame.UI.openPrestigeShop('shop')">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:0.3rem;flex-wrap:wrap;">
          <strong style="color:#fef08a;font-size:0.82rem;">⭐ ${escapeHtml(tr("Tienda & Premios"))}</strong>
          <div style="display:flex;align-items:center;gap:0.25rem;">
            <button type="button" class="home-mode-pill is-gold" style="cursor:pointer;" onclick="event.stopPropagation(); BotonGame.UI.openPrestigeShop('shop')" title="Abrir Tienda de Prestigio">⭐ ${prest}</button>
            <button type="button" class="rewards-kpi-pill" onclick="event.stopPropagation(); BotonGame.UI.openPrestigeShop('shop')" title="Ver colección completa">🎁 ${unlockedCount}/${catalog.length}</button>
          </div>
        </div>
        ${spotHtml}
      </div>`;

    // Panel Unificado de Misiones: Diaria + 3 Semanales + Evento Relámpago
    const wkBox = el("gameHomeWeeklyMissions");
    if (wkBox && typeof BG.Progression.getUnifiedWeeklyMissions === "function") {
      const wMissions = BG.Progression.getUnifiedWeeklyMissions();
      const totalDone = (daily.completed ? 1 : 0) + wMissions.filter((m) => m.completed).length;
      const totalCnt = 1 + wMissions.length;
      const fe = typeof BG.Progression.getFlashEvent === "function" ? BG.Progression.getFlashEvent() : null;
      const flashPillHtml = fe
        ? `<button type="button" class="home-flash-pill ${fe.completed ? "is-done" : ""}" onclick="BotonGame.UI.openPrestigeShop('missions')" title="${escapeHtml(fe.desc)}">
             ${fe.icon} <span>${escapeHtml(fe.title)}</span> ${fe.completed ? "✓" : `${fe.progress}/${fe.target} • ${fe.hoursLeft}h`}
           </button>`
        : "";
      const rerollBtnHtml = daily.canReroll
        ? `<button type="button" class="btn-reroll-daily" onclick="BotonGame.UI.rerollDailyMission()" title="Cambiar misión diaria (1 vez por día)">🔄</button>`
        : "";

      const dailyCardHtml = `
        <div class="home-wm-capsule is-daily ${daily.completed ? "is-done" : ""}" title="${escapeHtml(daily.desc)}">
          <div class="home-wm-head">
            <span class="home-m-tag is-daily">📅 ${escapeHtml(tr("Diaria"))}</span>
            <div style="display:flex;align-items:center;gap:0.22rem;flex-shrink:0;">
              ${rerollBtnHtml}
              <span class="home-wm-prog">${daily.progress}/${daily.target}</span>
              <span class="home-mode-pill ${daily.completed ? "is-green" : "is-gold"}">${daily.completed ? "✓" : `+${daily.prestige}⭐`}</span>
            </div>
          </div>
          <strong class="home-wm-title">${daily.icon} ${escapeHtml(daily.title)}</strong>
          <div class="home-wm-desc">${escapeHtml(daily.desc)}</div>
          <div class="online-progress-track" style="height:4px;"><div class="online-progress-fill is-cyan" style="width:${dailyPct}%;"></div></div>
        </div>`;

      const weeklyCardsHtml = wMissions.map((m) => {
        const pct = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
        return `
          <div class="home-wm-capsule ${m.completed ? "is-done" : ""}" title="${escapeHtml(m.desc)} (+${m.xp} XP)">
            <div class="home-wm-head">
              <span class="home-m-tag is-weekly">📊 ${escapeHtml(tr("Semanal"))}</span>
              <div style="display:flex;align-items:center;gap:0.22rem;flex-shrink:0;">
                <span class="home-wm-prog">${m.progress}/${m.target}</span>
                <span class="home-mode-pill ${m.completed ? "is-green" : "is-gold"}">${m.completed ? "✓" : `+${m.prestige}⭐`}</span>
              </div>
            </div>
            <strong class="home-wm-title">${m.icon} ${escapeHtml(m.title)}</strong>
            <div class="home-wm-desc">${escapeHtml(m.desc)}</div>
            <div class="online-progress-track" style="height:4px;"><div class="online-progress-fill is-lime" style="width:${pct}%;"></div></div>
          </div>`;
      }).join("");

      wkBox.innerHTML = `
        <div class="home-section-head">
          <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
            <span class="home-section-title">🎯 ${escapeHtml(tr("Misiones"))}</span>
            <span class="home-mode-pill ${totalDone === totalCnt ? "is-green" : ""}">${totalDone}/${totalCnt} ${escapeHtml(tr("listas"))}</span>
          </div>
          <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap;">
            ${flashPillHtml}
            <button type="button" class="btn btn-xs home-section-link-btn is-missions-cta" onclick="BotonGame.UI.openPrestigeShop('missions')">🎯 ${escapeHtml(tr("Ver Misiones"))} ▸</button>
          </div>
        </div>
        <div class="home-missions-unified-grid">
          ${dailyCardHtml}
          ${weeklyCardsHtml}
        </div>`;
    }
  }

  function renderHomeRewardsShowcase() {
    // Mantenido por compatibilidad: la tarjeta de Tienda & Premios se renderiza en renderHomeProgressionStrip()
  }

  function reconcileActiveChampTeamName() {
    if (!activeChamp && BG.Championship) {
      activeChamp = BG.Championship.loadSaved();
    }
    if (!activeChamp || !activeChamp.userTeam || !BG.Championship || typeof BG.Championship.renameTeamInChamp !== "function") return;
    const eqs = (window.state && window.state.bootstrap && Array.isArray(window.state.bootstrap.equipos))
      ? window.state.bootstrap.equipos
      : [];
    const targetNorm = String(activeChamp.userTeam).trim().toLowerCase();
    const match = eqs.find((e) => e && e.isCustom && String(e.nombre || "").trim().toLowerCase() === targetNorm);
    if (match && match.nombre && match.nombre !== activeChamp.userTeam) {
      BG.Championship.renameTeamInChamp(activeChamp, activeChamp.userTeam, match.nombre);
    }
  }

  function formatTopPosAttrs(p, slotPosOverride) {
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const a = (p && p.attrs) || {};
    const posKey = (BG.Attributes && BG.Attributes.normalizePos)
      ? BG.Attributes.normalizePos(slotPosOverride || (p && p.pos) || "MC")
      : "MC";
    const weights = (BG.Attributes && BG.Attributes.SKILL_WEIGHTS_BY_POS && (BG.Attributes.SKILL_WEIGHTS_BY_POS[posKey] || BG.Attributes.SKILL_WEIGHTS_BY_POS.MC)) || {};
    const labels = {
      limado: "PRE",
      pulido: "DES",
      velocidad: "POT",
      dureza: "IMP",
    };
    const topTwo = Object.keys(labels)
      .sort((ka, kb) => (weights[kb] || 0) - (weights[ka] || 0))
      .slice(0, 2)
      .map((k) => {
        const raw = Number(a[k]);
        const val = Number.isFinite(raw) ? String(Math.round(raw)) : "-";
        return `${tr(labels[k])} ${val}`;
      });
    const isGk = posKey === "GK" || !!(p && p.isGK);
    const cutId = (BG.Attributes && typeof BG.Attributes.inferCutFromAngle === "function")
      ? ((p && p.cutId) || BG.Attributes.inferCutFromAngle(a.angulo_borde, isGk))
      : (isGk ? "pared" : "medio");
    const cutDef = (BG.Attributes && BG.Attributes.EDGE_CUTS && BG.Attributes.EDGE_CUTS[cutId]) || null;
    if (cutDef) topTwo.push(`${cutDef.icon} ${tr(cutDef.label)}`);
    return topTwo.join(" • ");
  }

  function renderHomeHub() {
    const hero = el("gameHomeHero");
    if (!hero) return;

    if (!activeChamp && BG.Championship) {
      activeChamp = BG.Championship.loadSaved();
    }
    reconcileActiveChampTeamName();
    if (activeChamp && BG.Edition && BG.Edition.isDemo() && !BG.Edition.canUseFormat(activeChamp.formatId)) {
      activeChamp = null;
    }

    renderHomeProgressionStrip();
    syncBallUiLabels();

    const chStats = BG.Challenges ? BG.Challenges.getStats() : { completed: 0, total: 28 };
    const chPill = el("homeChallengesPill");
    if (chPill) chPill.textContent = `${chStats.completed} / ${chStats.total}`;

    const onlinePill = el("homeOnlinePill");
    if (onlinePill) {
      if (BG.Edition && BG.Edition.isDemo()) {
        const q = BG.Edition.getDemoOnlineQuota();
        onlinePill.textContent = `🆓 ${q.remaining}/${q.limit} hoy`;
      } else {
        onlinePill.textContent = "Lobby • Ranked";
      }
    }

    const champPill = el("homeChampPill");
    hero.classList.remove("is-hero-3col", "is-match-card");
    if (activeChamp && activeChamp.phase !== "finished") {
      const isCareer = activeChamp.kind === "career_leagues" && !!activeChamp.divisions;
      const uDiv = isCareer ? (BG.Championship.getUserDivision(activeChamp) || "C") : null;
      const nextM = BG.Championship.getNextUserMatch(activeChamp);
      const isCupNow = isCareer && BG.Championship.isNationalCupActive && BG.Championship.isNationalCupActive(activeChamp);
      if (champPill) {
        champPill.textContent = isCareer ? `Temp. ${activeChamp.seasonNumber || 1} • Liga ${uDiv}` : "En curso";
      }
      const miniCrest = getBadgeUrl(activeChamp.userTeam);
      let metaSub = "";
      let ctaLabel = "▶ Continuar";
      const trH = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
      if (isCareer && activeChamp.phase === "season_end") {
        metaSub = `${escapeHtml(trH("Fin de Temporada"))} ${activeChamp.seasonNumber || 1}`;
        ctaLabel = `🚀 ${escapeHtml(trH("Comenzar Temporada"))} ${(activeChamp.seasonNumber || 1) + 1}`;
        hero.innerHTML = `
          <div class="home-hero-centered">
            <div class="home-hero-status-group">
              <span class="hero-live-pill">● ${escapeHtml(trH("EN CURSO"))}</span>
              ${miniCrest ? `<img class="home-hero-mini-crest" src="${escapeHtml(miniCrest)}" alt="">` : ""}
              <strong class="home-hero-team">${escapeHtml(activeChamp.userTeam)}</strong>
              <span class="hero-sep">•</span>
              <span class="home-hero-sub-inline">${metaSub}</span>
            </div>
            <button type="button" class="btn btn-glossy-green btn-sm home-hero-cta-main" onclick="BotonGame.UI.switchSetupView('champ')">${ctaLabel} »</button>
          </div>`;
      } else if (nextM) {
        hero.classList.add("is-match-card");
        const homeTeam = nextM.home;
        const awayTeam = nextM.away;
        const homeCrest = getBadgeUrl(homeTeam);
        const awayCrest = getBadgeUrl(awayTeam);
        const isUserHome = homeTeam === activeChamp.userTeam;
        const isUserAway = awayTeam === activeChamp.userTeam;
        const stageStr = String(nextM.stage || "");
        let compRaw = isCupNow ? "Copa Nacional" : (isCareer ? `Liga ${uDiv || ""}` : (activeChamp.name || "Campeonato"));
        let roundRaw = stageStr;
        if (stageStr.includes(" • ")) {
          const parts = stageStr.split(" • ");
          compRaw = parts[0].trim();
          roundRaw = parts.slice(1).join(" • ").trim();
        }
        const compLbl = escapeHtml(trH(compRaw));
        const roundLbl = escapeHtml(trH(roundRaw));
        const homeLbl = escapeHtml(trH("Local"));
        const awayLbl = escapeHtml(trH("Visitante"));
        const ctaTxt = isCupNow ? `🏆 ${escapeHtml(trH("Jugar Copa"))}` : `▶ ${escapeHtml(trH("Continuar Partido"))}`;
        hero.innerHTML = `
          <div class="home-hero-broadcast">
            <div class="home-hero-bc-head">
              <div class="home-hero-bc-head-left">
                <span class="hero-live-pill">● ${escapeHtml(trH("EN CURSO"))}</span>
                <span class="home-hero-bc-comp">${compLbl}</span>
              </div>
              <button type="button" class="btn btn-glossy-green home-hero-bc-cta" onclick="BotonGame.UI.switchSetupView('champ')">${ctaTxt}</button>
              <span class="home-hero-bc-round">${roundLbl}</span>
            </div>
            <div class="home-hero-bc-match">
              <div class="home-hero-bc-side is-home ${isUserHome ? "is-user" : ""}">
                <span class="home-hero-bc-crest">${homeCrest ? `<img src="${escapeHtml(homeCrest)}" alt="">` : "🛡️"}</span>
                <div class="home-hero-bc-team-txt">
                  <strong class="home-hero-bc-name">${escapeHtml(homeTeam)}</strong>
                  <span class="home-hero-bc-role">${homeLbl}</span>
                </div>
              </div>
              <span class="home-hero-bc-vs">VS</span>
              <div class="home-hero-bc-side is-away ${isUserAway ? "is-user" : ""}">
                <span class="home-hero-bc-crest">${awayCrest ? `<img src="${escapeHtml(awayCrest)}" alt="">` : "🛡️"}</span>
                <div class="home-hero-bc-team-txt">
                  <strong class="home-hero-bc-name">${escapeHtml(awayTeam)}</strong>
                  <span class="home-hero-bc-role">${awayLbl}</span>
                </div>
              </div>
            </div>
          </div>`;
      } else {
        metaSub = `Temp. ${activeChamp.seasonNumber || 1}`;
        hero.innerHTML = `
          <div class="home-hero-centered">
            <div class="home-hero-status-group">
              <span class="hero-live-pill">● ${escapeHtml(trH("EN CURSO"))}</span>
              ${miniCrest ? `<img class="home-hero-mini-crest" src="${escapeHtml(miniCrest)}" alt="">` : ""}
              <strong class="home-hero-team">${escapeHtml(activeChamp.userTeam)}</strong>
              <span class="hero-sep">•</span>
              <span class="home-hero-sub-inline">${metaSub}</span>
            </div>
            <button type="button" class="btn btn-glossy-green btn-sm home-hero-cta-main" onclick="BotonGame.UI.switchSetupView('champ')">${ctaLabel} »</button>
          </div>`;
      }
    } else {
      const isDemoEd = !!(BG.Edition && BG.Edition.isDemo());
      if (champPill) champPill.textContent = isDemoEd ? "Copa 8" : "3 Ligas + Copa";
      if (isDemoEd) {
        hero.innerHTML = `
          <div class="home-hero-centered">
            <div class="home-hero-status-group">
              <span class="hero-live-pill">🆓 DEMO</span>
              <strong class="home-hero-team">8 clubes • 2 estadios • 6 desafíos • 3 online/día</strong>
              <span class="hero-sep">|</span>
              <span class="home-hero-sub-inline">Edición Demo Gratuita — Probá la física 3D real</span>
            </div>
            <button type="button" class="btn btn-glossy-green btn-sm home-hero-cta-main" onclick="BotonGame.UI.switchSetupView('quick')">⚽ Jugar Ya »</button>
          </div>`;
      } else {
        hero.innerHTML = `
          <div class="home-hero-centered">
            <div class="home-hero-status-group">
              <span class="hero-live-pill">⚽ MESA 3D</span>
              <strong class="home-hero-team">48 clubes • 8 estadios • 28 desafíos</strong>
              <span class="hero-sep">|</span>
              <span class="home-hero-sub-inline">Elegí modo o gestioná tu club arriba</span>
            </div>
            <button type="button" class="btn btn-glossy-green btn-sm home-hero-cta-main" onclick="BotonGame.UI.switchSetupView('quick')">⚽ Jugar Ya »</button>
          </div>`;
      }
    }
  }

  function init() {
    populateTeamSelectors();
    refreshAllFormationSelects();
    syncAllFormSelectsToTeams();
    syncAiDiffVisibility();
    applyEditionUiRules();
    renderTableThemeBar();
    syncQuickMatchCrests();
    renderHomeHub();
    if (BG.Achievements && typeof BG.Achievements.syncBadgeCount === "function") {
      BG.Achievements.syncBadgeCount();
    }
    if (!initialized) {
      initialized = true;
      ["gameTeam1", "gameTeam2"].forEach((id) => {
        el(id)?.addEventListener("change", syncQuickMatchCrests);
      });
      const modeSel = el("gameMode");
      if (modeSel) {
        modeSel.addEventListener("change", syncAiDiffVisibility);
      }
      Object.entries(SLOT_SELECT_MAP).forEach(([slotKey, selId]) => {
        const s = el(selId);
        if (s) s.addEventListener("change", () => {
          syncFormSelectToTeam(slotKey);
          updateLineupBadges();
        });
      });
      const champFmtSel = el("gameChampFormat");
      if (champFmtSel) {
        champFmtSel.addEventListener("change", () => onChampConfigChanged());
      }
      const champTeamSel = el("gameChampTeam");
      if (champTeamSel) {
        champTeamSel.addEventListener("change", () => onChampConfigChanged());
      }
      document.addEventListener("fullscreenchange", () => {
        const wrap = el("gameArenaWrap");
        if (!document.fullscreenElement && wrap && wrap.classList.contains("game-fullscreen")) {
          setFullscreen(false);
        }
      });
      window.addEventListener("resize", () => {
        if (BG.Renderer3D && BG.Renderer3D.markLayoutDirty) BG.Renderer3D.markLayoutDirty();
        forceRenderNextFrame = true;
      });
      window.addEventListener("boton3d:context", () => {
        syncCanvasVisibility();
        forceRenderNextFrame = true;
        if (BG.Renderer3D && BG.Renderer3D.markLayoutDirty) BG.Renderer3D.markLayoutDirty();
      });
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden && matchState) {
          syncCanvasVisibility();
          forceRenderNextFrame = true;
          if (BG.Renderer3D && BG.Renderer3D.markLayoutDirty) BG.Renderer3D.markLayoutDirty();
        }
      });
      window.addEventListener("focus", () => {
        if (matchState) {
          forceRenderNextFrame = true;
          if (BG.Renderer3D && BG.Renderer3D.markLayoutDirty) BG.Renderer3D.markLayoutDirty();
        }
      });
      if (typeof ResizeObserver !== "undefined") {
        const shellEl = document.querySelector("#gameArenaWrap .game-table-shell");
        if (shellEl) {
          const ro = new ResizeObserver(() => {
            if (BG.Renderer3D && BG.Renderer3D.markLayoutDirty) BG.Renderer3D.markLayoutDirty();
            forceRenderNextFrame = true;
          });
          ro.observe(shellEl);
        }
      }
      window.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          if (subsEditor.open) {
            closeSubsModal();
            return;
          }
          const wrap = el("gameArenaWrap");
          if (wrap && wrap.classList.contains("game-fullscreen")) {
            setFullscreen(false);
          }
          return;
        }
        const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
        if (tag === "input" || tag === "select" || tag === "textarea") return;
        if (matchState && matchState.training && BG.Training) {
          const k = (e.key || "").toLowerCase();
          if (k === "r") {
            e.preventDefault();
            trainingRepeatShot();
          } else if (k === "m") {
            e.preventDefault();
            trainingToggleArrange();
          }
        }
      });
    }
  }

  // ==================== TEMAS DE MESA / ESTADIOS (5 MESAS EN MODAL LIMPIO) ====================

  function openThemeModal() {
    renderTableThemeBar();
    const dlg = el("modalTableThemes");
    if (dlg && typeof dlg.showModal === "function" && !dlg.open) dlg.showModal();
  }

  function closeThemeModal() {
    const dlg = el("modalTableThemes");
    if (dlg && dlg.open) dlg.close();
  }

  function renderItemPhysicsPills(item) {
    if (!item) return "";
    const trP = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    let tags = Array.isArray(item.physTags) ? item.physTags : null;
    if (!tags && item.kind === "theme" && BG.TableThemes) {
      const tId = item.themeId || (item.id === "theme_callejera" ? "callejera" : item.id === "theme_final_copa" ? "final_copa" : "campeones");
      const th = BG.TableThemes.get(tId);
      if (th && Array.isArray(th.physTags)) tags = th.physTags;
    }
    if (!tags || tags.length === 0) return "";
    return `<div class="store-phys-row">${tags.map((tg) => {
      const cls = tg.tone === "fast" ? "is-fast" : tg.tone === "ctrl" ? "is-ctrl" : "is-neutral";
      return `<span class="store-phys-chip ${cls}">${escapeHtml(trP(tg.label))}</span>`;
    }).join("")}</div>`;
  }

  function renderTableThemeBar() {
    if (!BG.TableThemes) return;
    const all = BG.TableThemes.getAll();
    const active = BG.TableThemes.getActive();
    const descEl = el("gameActiveThemeDesc");
    if (descEl) descEl.textContent = `${active.icon} ${active.name} • ${active.tag} — ${active.desc}`;

    const hdrBtn = el("btnHeaderTheme");
    if (hdrBtn) hdrBtn.textContent = `${active.icon} ${active.shortName}`;
    const homeBtn = el("btnHomeTheme");
    if (homeBtn) homeBtn.textContent = `🎨 ${active.shortName}`;
    const quickBtn = el("btnQuickThemePick");
    if (quickBtn) quickBtn.textContent = `${active.icon} ${active.shortName}`;
    syncBallUiLabels();

    const bar = el("gameTableThemeBar");
    if (!bar) return;
    bar.innerHTML = all.map((t) => {
      const isAct = t.id === active.id;
      const lockedDemo = BG.Edition && !BG.Edition.canUseTheme(t.id);
      const lockedCosmetic = !lockedDemo && t.unlockCosmeticId && BG.TableThemes && !BG.TableThemes.isThemeUnlocked(t.id);
      const locked = lockedDemo || lockedCosmetic;
      const cosDef = lockedCosmetic && BG.Progression ? BG.Progression.getCatalog().find((c) => c.id === t.unlockCosmeticId) : null;
      const cosCost = cosDef ? cosDef.cost : 150;
      const tagTxt = lockedDemo
        ? "Versión Completa"
        : lockedCosmetic
          ? `Desbloquear con ${cosCost} ⭐ Prestigio`
          : escapeHtml(t.tag);
      return `<button type="button" class="theme-modal-card ${isAct ? "is-active" : ""} ${locked ? "is-locked-demo" : ""}" onclick="BotonGame.UI.selectTableTheme('${t.id}')">
        <span class="theme-modal-swatch" style="background:${t.swatch[1]};border-color:${t.swatch[0]};"></span>
        <span class="theme-card-meta" style="flex:1;">
          <span class="theme-card-name" style="font-size:0.88rem;">${locked ? "🔒 " : ""}${t.icon} ${escapeHtml(t.name)}</span>
          <span class="theme-card-tag" style="font-size:0.72rem;margin-top:0.08rem;">${tagTxt}${isAct ? " • ✓ Activa" : ""}</span>
          <span class="theme-modal-desc">${escapeHtml(t.desc)}</span>
          ${renderItemPhysicsPills({ kind: "theme", themeId: t.id, physTags: t.physTags })}
        </span>
      </button>`;
    }).join("");
  }

  function selectTableTheme(id) {
    if (!BG.TableThemes) return;
    if (BG.Edition && !BG.Edition.canUseTheme(id)) {
      const target = BG.TableThemes.get(id);
      BG.Edition.openUpgradePrompt(target ? target.name : "Mesa / Estadio");
      return;
    }
    const target = BG.TableThemes.get(id);
    if (target && target.unlockCosmeticId && !BG.TableThemes.isThemeUnlocked(id)) {
      const cosDef = BG.Progression ? BG.Progression.getCatalog().find((c) => c.id === target.unlockCosmeticId) : null;
      const cosCost = cosDef ? cosDef.cost : 150;
      if (typeof window.showToast === "function") {
        window.showToast(`🔒 Desbloqueá «${target.name}» en ⭐ Tienda de Prestigio (${cosCost} ⭐).`, "info");
      }
      return;
    }
    const th = BG.TableThemes.setActive(id);
    renderTableThemeBar();
    renderOnlineRewardsPanel(lastOnlineBoardRes || {});
    forceRenderNextFrame = true;
    if (matchState) syncHud();
    if (typeof window.showToast === "function") {
      window.showToast(`${th.icon} Mesa: ${th.name} (${th.tag})`, "info");
    }
  }

  function cycleTableTheme() {
    if (!BG.TableThemes) return;
    const all = BG.TableThemes.getAll().filter((t) => BG.TableThemes.isThemeUnlocked(t.id));
    if (all.length === 0) return;
    const curIdx = all.findIndex((t) => t.id === BG.TableThemes.getActiveId());
    const next = all[(curIdx + 1) % all.length];
    selectTableTheme(next.id);
  }

  function syncBallUiLabels() {
    const catalog = BG.Progression && BG.Progression.getCatalog ? BG.Progression.getCatalog() : [];
    const eqBallId = (matchState && matchState.localBallOverride)
      || (BG.Progression && BG.Progression.getEquippedBall ? BG.Progression.getEquippedBall() : "ball_classic");
    const ball = catalog.find((c) => c.id === eqBallId) || { icon: "⚽", name: "Pelota Clásica", shortName: "Clásica" };

    const gameBtn = el("btnGameBallCycle");
    if (gameBtn) {
      const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
      gameBtn.textContent = `${ball.icon} ${tr("Estilo")}`;
      gameBtn.title = `${ball.name} — Personalizar pelota, gol 3D, botones, arcos y estelas`;
    }
    const quickBtn = el("btnQuickBallPick");
    if (quickBtn) {
      quickBtn.textContent = `${ball.icon} ${ball.name}`;
    }
  }

  function setBallPickerTab(tabKind) {
    activeCustomizerTab = tabKind || "ball";
    renderBallPickerModal();
  }

  function renderBallPickerModal() {
    if (!BG.Progression) return;
    const body = el("gameBallPickerBody");
    const tabsEl = el("gameBallPickerTabs");
    const descEl = el("gameActiveBallDesc");
    if (!body) return;

    const progSt = BG.Progression.getState();
    const prestige = BG.Progression.getPrestige();
    const catalog = BG.Progression.getCatalog ? BG.Progression.getCatalog() : [];
    const unlockedSet = new Set(Array.isArray(progSt.unlockedCosmetics) ? progSt.unlockedCosmetics : ["ball_classic", "trail_classic", "goal_classic", "finish_classic", "net_classic"]);
    const eqBall = (matchState && matchState.localBallOverride) || progSt.equippedBall || "ball_classic";
    const eqTrail = (matchState && matchState.localTrailOverride) || progSt.equippedTrail || "trail_classic";
    const eqGoalFx = (matchState && matchState.localGoalFxOverride) || progSt.equippedGoalFx || "goal_classic";
    const eqFinish = (matchState && matchState.localFinishOverride) || progSt.equippedButtonFinish || "finish_classic";
    const eqNet = (matchState && matchState.localGoalStyleOverride) || progSt.equippedGoalStyle || "net_classic";
    const peakElo = onlineMyProfile ? Math.max(onlineMyProfile.elo || 1000, onlineMyProfile.peakElo || 1000) : 1000;

    const eqBallItem = catalog.find((c) => c.id === eqBall) || { icon: "⚽", name: "Pelota Clásica" };
    const eqFinishItem = catalog.find((c) => c.id === eqFinish) || { icon: "⚪", name: "Acrílico Clásico" };
    if (descEl) {
      descEl.textContent = `${eqBallItem.icon} ${eqBallItem.name} • ${eqFinishItem.icon} ${eqFinishItem.name} • ⭐ ${prestige} Prestigio`;
    }

    const tabs = [
      { id: "ball", label: "⚽ Pelotas" },
      { id: "goal_fx", label: "🎉 Goles 3D" },
      { id: "btn_finish", label: "💎 Botones" },
      { id: "goal_style", label: "🥅 Arcos" },
      { id: "trail", label: "✨ Estelas" },
    ];
    if (!tabs.some((t) => t.id === activeCustomizerTab)) activeCustomizerTab = "ball";
    if (tabsEl) {
      tabsEl.innerHTML = tabs.map((t) =>
        `<button type="button" class="btn btn-xs ${activeCustomizerTab === t.id ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setBallPickerTab('${t.id}')">${t.label}</button>`
      ).join("");
    }

    const items = catalog.filter((c) => c.kind === activeCustomizerTab);
    const titles = {
      ball: "⚽ Pelotas 3D Oficiales",
      goal_fx: "🎉 Celebraciones de Gol 3D",
      btn_finish: "💎 Acabados de Botones 3D",
      goal_style: "🥅 Arcos y Redes 3D",
      trail: "✨ Estelas 3D de Pelota en Vuelo",
    };

    body.innerHTML = `
      <div>
        <div class="ball-picker-section-title">${titles[activeCustomizerTab] || "🎨 Personalizar 3D"}</div>
        <div class="ball-picker-grid">
          ${items.map((item) => {
            const isUnl = unlockedSet.has(item.id);
            const isEq = (item.kind === "ball" && eqBall === item.id)
              || (item.kind === "trail" && eqTrail === item.id)
              || (item.kind === "goal_fx" && eqGoalFx === item.id)
              || (item.kind === "btn_finish" && eqFinish === item.id)
              || (item.kind === "goal_style" && eqNet === item.id);
            const freeGold = item.freeAtDiv === "gold" && peakElo >= 1200;
            const effCost = freeGold ? 0 : (item.cost || 0);
            const canAfford = !isUnl && prestige >= effCost;
            const miss = Math.max(0, effCost - prestige);
            const pct = effCost <= 0 ? 100 : Math.min(100, Math.round((prestige / effCost) * 100));

            let btnHtml = "";
            if (isUnl) {
              btnHtml = isEq
                ? `<button type="button" class="btn btn-success btn-xs" disabled style="width:100%;">✓ Equipado</button>`
                : `<button type="button" class="btn btn-primary btn-xs" style="width:100%;" onclick="BotonGame.UI.equipOnlineCosmetic('${item.id}')">✨ Equipar</button>`;
            } else if (canAfford) {
              btnHtml = `<button type="button" class="btn btn-success btn-xs" style="width:100%;font-weight:800;" onclick="BotonGame.UI.unlockOnlineCosmetic('${item.id}')">${effCost === 0 ? "🎁 Reclamar y Equipar" : `🔓 Canjear (${effCost} ⭐)`}</button>`;
            } else {
              btnHtml = `
                <div>
                  <div style="display:flex;justify-content:space-between;font-size:0.68rem;color:#cbd5e1;margin-bottom:0.2rem;">
                    <span>${effCost} ⭐</span>
                    <span style="color:#7dd3fc;">Faltan ${miss} ⭐</span>
                  </div>
                  <div class="reward-mini-progress" style="margin-bottom:0.35rem;"><div class="reward-mini-progress-fill" style="width:${pct}%;"></div></div>
                  <button type="button" class="btn btn-outline btn-xs" disabled style="width:100%;">🔒 Faltan ${miss} ⭐</button>
                </div>`;
            }

            const cls = isEq ? "is-equipped" : canAfford ? "is-affordable" : !isUnl ? "is-locked" : "";
            return `<div class="ball-picker-card ${cls}">
              <div style="display:flex;align-items:flex-start;gap:0.55rem;">
                ${renderCosmeticSwatch(item)}
                <div style="min-width:0;flex:1;">
                  <div style="font-weight:800;font-size:0.83rem;color:#f8fafc;">${escapeHtml(item.name)}</div>
                  <div style="font-size:0.72rem;color:#94a3b8;margin-top:0.15rem;">${escapeHtml(item.desc || "")}</div>
                </div>
              </div>
              ${renderItemPhysicsPills(item)}
              <div class="store-card-foot">${btnHtml}</div>
            </div>`;
          }).join("")}
        </div>
      </div>`;
  }

  function openBallPickerModal(tabKind) {
    if (tabKind) activeCustomizerTab = tabKind;
    renderBallPickerModal();
    const dlg = el("modalBallPicker");
    if (!dlg) return;

    const shopBtn = el("btnBallPickerShop");
    if (shopBtn) shopBtn.classList.toggle("hidden", !!matchState);

    if (!ballModalCloseBound) {
      ballModalCloseBound = true;
      dlg.addEventListener("close", () => {
        if (dlg.parentElement !== document.body) {
          document.body.appendChild(dlg);
        }
      });
    }

    const fsEl = document.fullscreenElement;
    if (fsEl && !fsEl.contains(dlg)) {
      fsEl.appendChild(dlg);
    }

    if (typeof dlg.showModal === "function" && !dlg.open) {
      dlg.showModal();
    }
  }

  function closeBallPickerModal() {
    const dlg = el("modalBallPicker");
    if (dlg && dlg.open) dlg.close();
  }

  function cycleBallSkin() {
    if (!BG.Progression) return;
    const progSt = BG.Progression.getState();
    const unlocked = new Set(Array.isArray(progSt.unlockedCosmetics) ? progSt.unlockedCosmetics : ["ball_classic"]);
    const balls = BG.Progression.getCatalog().filter((c) => c.kind === "ball" && unlocked.has(c.id));
    if (balls.length <= 1) {
      openBallPickerModal();
      return;
    }
    const curId = (matchState && matchState.localBallOverride) || progSt.equippedBall || "ball_classic";
    const idx = balls.findIndex((b) => b.id === curId);
    const next = balls[(idx + 1) % balls.length];
    equipOnlineCosmetic(next.id);
  }

  // ==================== MODO DESAFÍOS / ENTRENAMIENTO (28 RETOS) ====================

  function setChallengeCategory(cat) {
    activeChallengeCategory = cat || "all";
    renderChallengesHub();
  }

  function renderChallengesHub() {
    if (!BG.Challenges) return;
    const head = el("gameChallengesHeader");
    const catBar = el("gameChallengesCats");
    const grid = el("gameChallengesGrid");
    if (!head || !catBar || !grid) return;

    const stats = BG.Challenges.getStats();
    const pct = stats.total > 0 ? Math.round((stats.completed / stats.total) * 100) : 0;
    head.innerHTML = `
      <div>
        <div style="font-weight:900;font-size:1rem;color:#f8fafc;">🎯 Modo Desafíos y Entrenamiento</div>
        <div style="font-size:0.78rem;color:#94a3b8;margin-top:0.15rem;">28 retos cortos para aprender las reglas oficiales y dominar tiros libres, córners, última jugada y penales.</div>
      </div>
      <div style="display:flex;align-items:center;gap:0.65rem;">
        <div style="text-align:right;">
          <div style="font-size:0.82rem;font-weight:800;color:#34d399;">${stats.completed} / ${stats.total} superados (${pct}%)</div>
          <div class="challenges-progress-track"><div class="challenges-progress-fill" style="width:${pct}%;"></div></div>
        </div>
      </div>`;

    catBar.innerHTML = BG.Challenges.CATEGORIES.map((c) => `
      <button type="button" class="btn btn-xs ${activeChallengeCategory === c.id ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setChallengeCategory('${c.id}')">
        ${c.icon} ${escapeHtml(c.label)}
      </button>`).join("");

    const all = BG.Challenges.getAll().filter((c) => activeChallengeCategory === "all" || c.category === activeChallengeCategory);
    grid.innerHTML = all.map((c) => {
      const rec = stats.map[c.id];
      const done = !!(rec && rec.completed);
      const locked = BG.Edition && !BG.Edition.canUseChallenge(c.id);
      const stars = "★".repeat(c.difficulty) + "☆".repeat(3 - c.difficulty);
      const statusBadge = locked
        ? `<span style="font-size:0.7rem;color:#facc15;font-weight:700;">🔒 Versión Completa</span>`
        : done
          ? `<span style="font-size:0.7rem;font-weight:800;color:#34d399;">✅ Superado</span>`
          : `<span style="font-size:0.7rem;color:#94a3b8;">Pendiente</span>`;
      return `<div class="challenge-card ${done ? "is-done" : ""} ${locked ? "is-locked-demo" : ""}">
        <div>
          <div class="challenge-card-top">
            <div class="challenge-card-title">${locked ? "🔒 " : ""}${c.icon} ${escapeHtml(c.title)}</div>
            <span class="challenge-stars" title="Dificultad ${c.difficulty}/3">${stars}</span>
          </div>
          <div class="challenge-card-desc" style="margin-top:0.32rem;">${escapeHtml(c.desc)}</div>
          <div class="challenge-card-obj" style="margin-top:0.32rem;">🎯 ${escapeHtml(c.objective)}</div>
        </div>
        <div class="challenge-card-foot">
          ${statusBadge}
          <button type="button" class="btn ${locked ? "btn-outline" : done ? "btn-outline" : "btn-success"} btn-xs" style="font-weight:800;" onclick="BotonGame.UI.startChallenge('${c.id}')">
            ${locked ? "⭐ Desbloquear" : done ? "🔁 Repetir" : "▶ Jugar"}
          </button>
        </div>
      </div>`;
    }).join("");
  }

  async function startChallenge(challengeId) {
    if (!BG.Challenges) return;
    if (BG.Edition && !BG.Edition.canUseChallenge(challengeId)) {
      const def = BG.Challenges.get(challengeId);
      BG.Edition.openUpgradePrompt(def ? `Desafío: ${def.title}` : "Desafío");
      return;
    }
    lastChallengeId = challengeId;
    const def = BG.Challenges.get(challengeId);
    const equipos = getBootstrapTeams();
    const t1 = el("gameTeam1")?.value || (equipos[0] && (equipos[0].nombre || equipos[0])) || "Mostar Velez";
    const rawT2 = el("gameTeam2")?.value || "";
    const t2Candidate = (rawT2 && rawT2 !== "__RANDOM__") ? rawT2 : ((equipos[1] && (equipos[1].nombre || equipos[1])) || "World BC");
    const t2 = t2Candidate !== t1 ? t2Candidate : ((equipos.find((e) => (e.nombre || e) !== t1) || {}).nombre || "World BC");
    await launchConfiguredMatch({
      team1Name: t1,
      team2Name: t2,
      form1: "4.3.3 Saque inicial",
      form2: "4.3.3 Saque inicial",
      mode: "ai",
      aiTeam: 1,
      aiDifficulty: def.aiDifficulty || 4,
      matchDurationMin: 5,
      showAimArrow: true,
      challengeId: def.id,
    });
  }

  async function retryActiveChallenge() {
    const id = (matchState && matchState.challenge && matchState.challenge.id) || lastChallengeId;
    if (!id) return;
    await startChallenge(id);
  }

  async function nextChallenge() {
    if (!BG.Challenges) return;
    const curId = (matchState && matchState.challenge && matchState.challenge.id) || lastChallengeId;
    const nextId = BG.Challenges.getNextId(curId);
    await startChallenge(nextId);
  }

  function exitChallengeToHub() {
    backToSetup();
    switchSetupView("challenges");
  }

  // ==================== SUB-VISTAS DEL SETUP (MENÚ PRINCIPAL / RÁPIDO / ONLINE / CAMPEONATOS / DESAFÍOS) ====================

  const SUBVIEW_TITLES = {
    quick: "⚽ Partido Rápido",
    champ: "🏆 Campeonatos (1 Jugador)",
    challenges: "🎯 Desafíos (28)",
    online: "🌐 Multijugador Online",
    rewards: "⭐ Tienda 3D, Misiones y Vitrina",
  };

  function switchSetupView(view) {
    if (view === "online" && BG.Edition && !BG.Edition.canUseOnline()) {
      BG.Edition.openUpgradePrompt("Multijugador Online 1 vs 1");
      return;
    }
    const target = ["home", "quick", "online", "champ", "challenges", "rewards"].includes(view) ? view : "home";
    const setupCard = el("gameSetupCard");
    if (setupCard) {
      setupCard.classList.toggle("is-home-view", target === "home");
      setupCard.setAttribute("data-subview", target);
    }
    ["home", "quick", "online", "champ", "challenges", "rewards"].forEach((v) => {
      el(`gameSubView_${v}`)?.classList.toggle("hidden", v !== target);
      const b = el(`btnGameSub_${v}`);
      if (b) {
        b.classList.toggle("btn-primary", v === target);
        b.classList.toggle("btn-outline", v !== target);
      }
    });
    const navBar = el("gameSubNavBar");
    if (navBar) {
      navBar.classList.toggle("hidden", target === "home");
      const titleEl = el("gameSubNavTitle");
      if (titleEl && SUBVIEW_TITLES[target]) titleEl.textContent = SUBVIEW_TITLES[target];
    }
    if (onlineLobbyRefreshTimer) {
      clearInterval(onlineLobbyRefreshTimer);
      onlineLobbyRefreshTimer = null;
    }
    if (target === "home") {
      renderHomeHub();
      renderTableThemeBar();
    } else if (target === "quick") {
      syncQuickMatchCrests();
      renderAiMemoryBanner();
    } else if (target === "champ") {
      if (!activeChamp && BG.Championship) {
        activeChamp = BG.Championship.loadSaved();
      }
      renderChampionshipHub();
    } else if (target === "challenges") {
      renderChallengesHub();
    } else if (target === "online") {
      initOnlineHubView();
    } else if (target === "rewards") {
      setRewardsTab(activeRewardsTab || "shop");
      renderOnlineRewardsPanel(lastOnlineBoardRes || {});
      renderOnlineMissionsPanel(lastOnlineBoardRes || {});
      refreshOnlineLeaderboard();
    }
  }

  async function checkOnlineServerStatus() {
    const badge = el("gameOnlineServerStatus");
    if (!BG.Online || typeof BG.Online.pingServer !== "function") return;
    if (badge) {
      badge.textContent = "⏳ Conectando con servidor online...";
      badge.style.color = "#fbbf24";
    }
    const ok = await BG.Online.pingServer();
    if (badge) {
      if (ok) {
        badge.textContent = "🟢 Servidor online listo para jugar 1 vs 1";
        badge.style.color = "#34d399";
      } else {
        badge.textContent = "🟡 Servidor despertando (reintentá en unos segundos al crear/unirte)";
        badge.style.color = "#fbbf24";
      }
    }
  }

  // ==================== REPLAYS (CÁMARA LENTA) ====================

  function toggleReplayPanel() {
    if (!matchState || !BG.Replays) return;
    if (BG.Replays.isPlaying()) {
      closeReplay();
      return;
    }
    const list = matchState.replays || [];
    if (list.length === 0) {
      if (typeof window.showToast === "function") window.showToast("Todavía no hay disparos grabados para repetir", "info");
      return;
    }
    const sel = el("gameReplaySelect");
    if (sel) {
      sel.innerHTML = list
        .map((c, idx) => `<option value="${idx}">${c.important ? "⭐ " : ""}${escapeHtml(c.title)}</option>`)
        .join("");
      sel.value = "0";
    }
    el("gameReplayBar")?.classList.remove("hidden");
    BG.Replays.startPlayback(matchState, 0, 0.5);
    syncHud();
  }

  function playSelectedReplay(idx) {
    if (!matchState || !BG.Replays) return;
    BG.Replays.startPlayback(matchState, Number(idx) || 0);
    syncHud();
  }

  function setReplaySpeed(sp) {
    if (!BG.Replays) return;
    BG.Replays.setSpeed(sp);
  }

  function toggleReplayPause() {
    if (!BG.Replays) return;
    BG.Replays.togglePause();
    const b = el("btnReplayPause");
    if (b) b.textContent = BG.Replays.getState().paused ? "▶" : "⏸";
  }

  function seekReplay(val) {
    if (!matchState || !BG.Replays) return;
    BG.Replays.seek(matchState, (Number(val) || 0) / 100);
    forceRenderNextFrame = true;
  }

  function closeReplay() {
    if (matchState && BG.Replays) BG.Replays.stopPlayback(matchState);
    el("gameReplayBar")?.classList.add("hidden");
    syncHud();
  }

  // ==================== MULTIJUGADOR ONLINE (FASE 1: MATCHMAKING, LOBBY, RANKED ELO Y REVANCHA Bo3) ====================

  function syncOnlineDemoQuotaUi() {
    const pill = el("gameOnlineDemoQuotaPill");
    if (!pill) return;
    if (BG.Edition && BG.Edition.isDemo()) {
      const q = BG.Edition.getDemoOnlineQuota();
      pill.textContent = `🆓 Demo: ${q.remaining}/${q.limit} hoy`;
      pill.classList.remove("hidden");
    } else {
      pill.classList.add("hidden");
    }
  }

  function initOnlineHubView() {
    if (BG.Online) {
      const nickIn = el("gameOnlineNickname");
      if (nickIn && !nickIn.value) nickIn.value = BG.Online.getNickname();
    }
    syncOnlineDemoQuotaUi();
    setOnlineTab(activeOnlineTab || "play");
    checkOnlineServerStatus();
    refreshOnlineLobby();
    refreshOnlineLeaderboard();
    if (!onlineLobbyRefreshTimer) {
      onlineLobbyRefreshTimer = setInterval(() => {
        if (document.hidden || matchState) return;
        const onlineView = el("gameSubView_online");
        if (onlineView && !onlineView.classList.contains("hidden") && activeOnlineTab === "lobby") {
          refreshOnlineLobby();
        }
      }, 14000);
    }
  }

  function setOnlineTab(tab) {
    activeOnlineTab = ["play", "lobby", "ladder"].includes(tab) ? tab : "play";
    ["play", "lobby", "ladder"].forEach((t) => {
      el(`onlineTab_${t}`)?.classList.toggle("hidden", t !== activeOnlineTab);
      const b = el(`btnOnlineTab_${t}`);
      if (b) {
        b.classList.toggle("btn-primary", t === activeOnlineTab);
        b.classList.toggle("btn-outline", t !== activeOnlineTab);
      }
    });
    if (activeOnlineTab === "lobby") refreshOnlineLobby();
    if (activeOnlineTab === "ladder") refreshOnlineLeaderboard();
  }

  function saveOnlineNickname(val) {
    if (!BG.Online) return;
    const clean = BG.Online.setNickname(val);
    const nickIn = el("gameOnlineNickname");
    if (nickIn) nickIn.value = clean;
    if (typeof window.showToast === "function") {
      window.showToast(`👤 Apodo online: ${clean}`, "info");
    }
    refreshOnlineLeaderboard();
  }

  function getOnlinePlayerSetup() {
    const team = el("gameOnlineHostTeam")?.value || "Mostar Velez";
    const formation = el("gameOnlineHostForm")?.value || "4.3.3 Saque inicial";
    // Regla oficial: todos los partidos online suman al ranking ELO y duran 15 minutos
    const mode = "ranked";
    const matchDurationMin = 15;
    const seriesBestOf = Number(el("gameOnlineSeries")?.value) === 3 ? 3 : 1;
    const isPublic = el("gameOnlinePublic") ? !!el("gameOnlinePublic").checked : true;
    const proMode = el("gameOnlineProMode") ? !!el("gameOnlineProMode").checked : false;
    const showAimArrow = !proMode;
    const label = BG.Online ? BG.Online.getNickname() : team;
    const lineup = getEffectiveLineupForSlot("onlineHost", team);
    const themeId = BG.TableThemes ? BG.TableThemes.getActiveId() : "clasica";
    const teamRating = typeof window.getTeamRating === "function" ? window.getTeamRating(team) : 75;
    return { team, formation, mode, matchDurationMin, seriesBestOf, isPublic, proMode, showAimArrow, label, lineup, themeId, teamRating };
  }

  function ensureOnlineAllowed(opts) {
    if (!BG.Edition || typeof BG.Edition.canStartOnlineMatch !== "function") return true;
    const chk = BG.Edition.canStartOnlineMatch(opts);
    if (!chk.ok) {
      BG.Edition.openUpgradePrompt(chk.reason || "Multijugador Online Completo");
      return false;
    }
    return true;
  }

  async function refreshOnlineLobby() {
    if (!BG.Online || typeof BG.Online.getLobby !== "function") return;
    const listEl = el("gameOnlineLobbyList");
    const countEl = el("gameOnlineCountPill");
    const res = await BG.Online.getLobby();
    const trL = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    if (!res || !res.success) {
      if (listEl) listEl.innerHTML = `<div class="text-muted" style="font-size:0.82rem;">${escapeHtml(trL("🟡 El servidor online está despertando. Reintentá en unos segundos."))}</div>`;
      return;
    }
    if (countEl) countEl.textContent = `🟢 ${res.onlineCount || 0} online`;
    const tabBtn = el("btnOnlineTab_lobby");
    const rooms = Array.isArray(res.rooms) ? res.rooms : [];
    if (tabBtn) tabBtn.textContent = rooms.length > 0 ? `📋 ${trL("Salas Abiertas")} (${rooms.length})` : `📋 ${trL("Salas Abiertas")}`;
    if (!listEl) return;

    if (rooms.length === 0) {
      listEl.innerHTML = `
        <div style="grid-column:1/-1;text-align:center;padding:1.1rem 0.5rem;color:#94a3b8;font-size:0.84rem;">
          ${escapeHtml(trL("🏟️ No hay salas públicas esperando en este instante."))}<br>
          <span style="font-size:0.78rem;">${escapeHtml(trL("Tocá «🔎 Buscar Rival Automático» o «➕ Crear Sala Pública» para abrir una sala pública al instante."))}</span>
        </div>`;
      return;
    }

    listEl.innerHTML = rooms.map((r) => {
      const badge = getBadgeUrl(r.hostTeam);
      const isRanked = r.mode === "ranked";
      const div = r.hostDivision || { icon: "🥉", name: "Bronce" };
      const modePill = isRanked
        ? `<span class="home-mode-pill is-gold">🏆 Ranked</span>`
        : `<span class="home-mode-pill is-green">⚡ Amistoso</span>`;
      const boPill = r.seriesBestOf === 3 ? `<span class="home-mode-pill">⚔️ Bo3</span>` : "";
      const proPill = r.proMode ? `<span class="home-mode-pill">🎯 Pro</span>` : "";
      const waitTxt = r.waitingSec < 60 ? `${r.waitingSec}s` : `${Math.floor(r.waitingSec / 60)}m`;
      const hostTitleHtml = r.hostTitle ? ` <span style="color:#fbbf24;font-size:0.71rem;font-weight:700;">${escapeHtml(r.hostTitle)}</span>` : "";
      const hostStreakHtml = (r.hostStreak || 0) >= 3 ? ` <span style="color:#fb923c;font-size:0.71rem;font-weight:800;">🔥x${r.hostStreak}</span>` : "";
      return `<div class="online-lobby-card ${isRanked ? "is-ranked" : ""}">
        <div class="online-lobby-head">
          <div style="display:flex;align-items:center;gap:0.45rem;min-width:0;">
            ${badge ? `<img src="${badge}" alt="" style="width:28px;height:28px;object-fit:contain;flex-shrink:0;">` : "🛡️"}
            <div style="min-width:0;">
              <div style="font-weight:800;font-size:0.86rem;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(r.hostLabel)}${hostTitleHtml}${hostStreakHtml}</div>
              <div style="font-size:0.73rem;color:#7dd3fc;">${escapeHtml(r.hostTeam)} (${r.hostRating || 75}) • ${div.icon} ${r.hostElo || 1000}</div>
            </div>
          </div>
          ${modePill}
        </div>
        <div class="online-lobby-meta">
          <span>⏱️ ${r.matchDurationMin || 15} min</span>
          <span>• 🔑 ${escapeHtml(r.code)}</span>
          <span>• ⏳ ${waitTxt}</span>
          ${boPill} ${proPill}
        </div>
        <button type="button" class="btn btn-success btn-xs" style="font-weight:800;width:100%;" onclick="BotonGame.UI.joinPublicLobbyRoom('${escapeHtml(r.code)}', '${escapeHtml(r.mode)}', ${r.seriesBestOf || 1}, ${r.proMode ? "true" : "false"})">
          ${escapeHtml(trL("▶ Unirme ahora"))}
        </button>
      </div>`;
    }).join("");
  }

  function renderOnlineMissionsPanel(res) {
    const safeRes = res || {};
    const uniBox = el("gameUnifiedWeeklyMissionsBox");
    if (uniBox && BG.Progression && typeof BG.Progression.getUnifiedWeeklyMissions === "function") {
      const wMissions = BG.Progression.getUnifiedWeeklyMissions();
      const doneCnt = wMissions.filter((m) => m.completed).length;
      const trMs = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
      const daily = typeof BG.Progression.getDailyMission === "function" ? BG.Progression.getDailyMission() : null;
      const dailyPct = daily ? Math.min(100, Math.round(((daily.progress || 0) / Math.max(1, daily.target || 1)) * 100)) : 0;
      const dailyCardHtml = daily
        ? `<div class="missions-daily-card ${daily.completed ? "is-done" : ""}">
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.45rem;">
              <div>
                <div style="font-weight:900;font-size:0.9rem;color:#7dd3fc;">📅 ${escapeHtml(trMs("Misión Diaria"))}: ${daily.icon || "🎯"} ${escapeHtml(daily.title)}</div>
                <div style="font-size:0.76rem;color:#cbd5e1;">${escapeHtml(daily.desc)}</div>
              </div>
              <div style="display:flex;align-items:center;gap:0.38rem;">
                ${daily.canReroll ? `<button type="button" class="btn btn-outline btn-xs" onclick="BotonGame.UI.rerollDailyMission(); BotonGame.UI.setRewardsTab('missions');">${escapeHtml(trMs("🔄 Cambiar"))}</button>` : ""}
                <span class="home-mode-pill ${daily.completed ? "is-green" : "is-gold"}">${daily.completed ? escapeHtml(trMs("✓ Completado")) : `+${daily.prestige} ⭐`}</span>
              </div>
            </div>
            <div class="online-progress-track" style="margin-top:0.5rem;"><div class="online-progress-fill is-cyan" style="width:${dailyPct}%;"></div></div>
            <div style="font-size:0.72rem;color:#94a3b8;display:flex;justify-content:center;align-items:center;gap:0.55rem;text-align:center;margin-top:0.25rem;">
              <span>Progreso: <strong>${daily.progress}/${daily.target}</strong></span>
              ${daily.completed ? `<span>✓ +${daily.prestige} ⭐</span>` : `<span>+${daily.xp} XP</span>`}
            </div>
          </div>`
        : "";
      const fe = typeof BG.Progression.getFlashEvent === "function" ? BG.Progression.getFlashEvent() : null;
      const fePct = fe ? Math.min(100, Math.round(((fe.progress || 0) / Math.max(1, fe.target || 1)) * 100)) : 0;
      const flashCardHtml = fe
        ? `<div class="online-weekend-box" style="margin-bottom:0.85rem;border-color:rgba(250,204,21,0.55);background:linear-gradient(135deg,rgba(88,28,135,0.28),rgba(15,23,42,0.88));">
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.45rem;">
              <div>
                <div style="font-weight:900;font-size:0.9rem;color:#fde68a;">${fe.icon} Evento Relámpago: ${escapeHtml(fe.title)}</div>
                <div style="font-size:0.76rem;color:#cbd5e1;">${escapeHtml(fe.desc)}</div>
              </div>
              <span class="home-mode-pill ${fe.completed ? "is-green" : "is-gold"}">${fe.completed ? escapeHtml(trMs("✓ Completado")) : `⏳ ${fe.hoursLeft}h • +${fe.prestige} ⭐`}</span>
            </div>
            <div class="online-progress-track" style="margin-top:0.5rem;"><div class="online-progress-fill" style="width:${fePct}%;"></div></div>
            <div style="font-size:0.72rem;color:#94a3b8;display:flex;justify-content:space-between;margin-top:0.25rem;">
              <span>Progreso: <strong>${fe.progress}/${fe.target}</strong></span>
              <span>+${fe.xp} XP • Eventos completados: ${fe.totalCompleted}</span>
            </div>
          </div>`
        : "";
      uniBox.innerHTML = `
        ${dailyCardHtml}
        ${flashCardHtml}
        <div style="margin-bottom:0.85rem;">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.4rem;margin-bottom:0.45rem;">
            <strong style="font-size:0.86rem;color:#bae6fd;">🗓️ ${escapeHtml((window.BotonI18n ? window.BotonI18n.tr("Misiones Semanales") : "Misiones Semanales"))}</strong>
            <span class="home-mode-pill ${doneCnt === wMissions.length ? "is-green" : ""}">${doneCnt}/${wMissions.length} listas</span>
          </div>
          <div class="online-missions-grid">
            ${wMissions.map((m) => {
              const pct = Math.min(100, Math.round(((m.progress || 0) / Math.max(1, m.target || 1)) * 100));
              return `<div class="online-mission-card ${m.completed ? "is-done" : ""}">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:0.4rem;">
                  <strong style="font-size:0.84rem;color:#f8fafc;">${m.icon || "🎯"} ${escapeHtml(m.title)}</strong>
                  <span class="home-mode-pill ${m.completed ? "is-green" : "is-gold"}">${m.completed ? "✓ Completada" : `+${m.prestige} ⭐`}</span>
                </div>
                <div style="font-size:0.75rem;color:#cbd5e1;">${escapeHtml(m.desc)}</div>
                <div class="online-progress-track"><div class="online-progress-fill" style="width:${pct}%;"></div></div>
                <div style="font-size:0.72rem;color:#94a3b8;display:flex;justify-content:center;align-items:center;gap:0.55rem;text-align:center;margin-top:0.2rem;">
                  <span>Progreso: <strong>${m.progress}/${m.target}</strong></span>
                  ${m.completed ? `<span>✓ +${m.prestige} ⭐</span>` : `<span>+${m.xp} XP</span>`}
                </div>
              </div>`;
            }).join("")}
          </div>
        </div>`;
    }

    const wkBox = el("gameOnlineWeekendBox");
    const mList = el("gameOnlineMissionsList");
    const wk = safeRes.weekend;
    const me = safeRes.me || {};
    if (wkBox) {
      if (wk) {
        const badgeState = wk.active
          ? `<span class="home-mode-pill is-green">🟢 ACTIVO (Vie–Dom)</span>`
          : `<span class="home-mode-pill">🗓️ Abre Viernes a Domingo</span>`;
        wkBox.innerHTML = `
          <div class="online-weekend-box">
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.45rem;">
              <div>
                <div style="font-weight:900;font-size:0.9rem;color:#fde68a;">🏆 Desafío de Fin de Semana (5 partidos Ranked)</div>
                <div style="font-size:0.76rem;color:#cbd5e1;">Tus primeros 5 partidos Ranked entre viernes y domingo otorgan Prestigio extra y Trofeo semanal.</div>
              </div>
              ${badgeState}
            </div>
            <div style="display:flex;align-items:center;gap:0.85rem;flex-wrap:wrap;margin-top:0.55rem;font-size:0.8rem;color:#f8fafc;">
              <span>🎮 Jugados: <strong>${wk.played}/${wk.maxMatches}</strong></span>
              <span>✅ Victorias: <strong style="color:#34d399;">${wk.wins}</strong></span>
              <span>🏆 Trofeos de Fin de Semana ganados: <strong style="color:#facc15;">${me.weekendTrophies || 0}</strong></span>
            </div>
            <div class="online-weekend-tiers">
              ${(wk.tiers || []).map((t) => `<span class="online-tier-pill ${t.earned ? "is-earned" : ""}">${t.earned ? "✓ " : ""}${t.icon} ${escapeHtml(t.label)} (+${t.prestige} ⭐)</span>`).join("")}
            </div>
          </div>`;
      } else {
        wkBox.innerHTML = "";
      }
    }
    if (mList) {
      const missions = Array.isArray(safeRes.missions) ? safeRes.missions : [];
      if (missions.length === 0) {
        mList.innerHTML = '<div class="text-muted" style="font-size:0.82rem;">Las misiones semanales Ranked aparecerán en cuanto se conecte el servidor.</div>';
      } else {
        mList.innerHTML = missions.map((m) => {
          const pct = Math.min(100, Math.round(((m.progress || 0) / Math.max(1, m.target || 1)) * 100));
          return `<div class="online-mission-card ${m.completed ? "is-done" : ""}">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:0.4rem;">
              <strong style="font-size:0.84rem;color:#f8fafc;">${m.icon || "🎯"} ${escapeHtml(m.title)}</strong>
              <span class="home-mode-pill ${m.completed ? "is-green" : "is-gold"}">${m.completed ? "✓ Completada" : `+${m.prestige} ⭐`}</span>
            </div>
            <div style="font-size:0.75rem;color:#cbd5e1;">${escapeHtml(m.desc)}</div>
            <div class="online-progress-track"><div class="online-progress-fill" style="width:${pct}%;"></div></div>
            <div style="font-size:0.72rem;color:#94a3b8;display:flex;justify-content:center;align-items:center;gap:0.55rem;text-align:center;margin-top:0.2rem;">
              <span>Progreso: <strong>${m.progress}/${m.target}</strong></span>
              ${m.completed ? `<span>✓ +${m.prestige} ⭐</span>` : ""}
            </div>
          </div>`;
        }).join("");
      }
    }
  }

  function renderOnlineRewardsPanel(res) {
    const cosBox = el("gameOnlineCosmeticsBox");
    const histBox = el("gameOnlineTrophyHistoryBox");
    const safeRes = res || {};
    const progSt = BG.Progression ? BG.Progression.getState() : null;
    const progLvl = BG.Progression ? BG.Progression.getLevelInfo() : { level: 1, xp: 0, inLevelXp: 0, nextLevelXp: 80, pct: 0 };
    const srvMe = safeRes.me || null;
    const unifiedPrestige = progSt ? (progSt.prestige || 0) : ((srvMe && srvMe.prestige) || 0);
    const unlockedSet = new Set(["ball_classic", "trail_classic", "goal_classic", "finish_classic", "net_classic"]);
    if (progSt && Array.isArray(progSt.unlockedCosmetics)) progSt.unlockedCosmetics.forEach((x) => unlockedSet.add(x));
    if (srvMe && Array.isArray(srvMe.unlockedCosmetics)) srvMe.unlockedCosmetics.forEach((x) => unlockedSet.add(x));

    const eqBall = (progSt && progSt.equippedBall) || (srvMe && srvMe.equippedBall) || "ball_classic";
    const eqTrail = (progSt && progSt.equippedTrail) || (srvMe && srvMe.equippedTrail) || "trail_classic";
    const eqGoalFx = (progSt && progSt.equippedGoalFx) || "goal_classic";
    const eqFinish = (progSt && progSt.equippedButtonFinish) || "finish_classic";
    const eqNet = (progSt && progSt.equippedGoalStyle) || "net_classic";
    const eqPitchFx = (progSt && progSt.equippedPitchFx) || "pfx_classic";
    const peakElo = srvMe ? Math.max(srvMe.elo || 1000, srvMe.peakElo || 1000) : 1000;
    const catalog = BG.Progression ? BG.Progression.getCatalog() : [];

    const themeIdForCosmetic = (item) => {
      if (item.themeId) return item.themeId;
      if (item.id === "theme_callejera") return "callejera";
      if (item.id === "theme_final_copa") return "final_copa";
      return "campeones";
    };

    if (cosBox) {
      const catMeta = [
        { id: "all", icon: "✨", label: "Todo", title: "🛒 Catálogo Completo 3D" },
        { id: "ball", icon: "⚽", label: "Pelotas", title: "⚽ Pelotas 3D Oficiales" },
        { id: "goal_fx", icon: "🎉", label: "Goles 3D", title: "🎉 Celebraciones de Gol 3D" },
        { id: "btn_finish", icon: "💎", label: "Botones", title: "💎 Acabados de Botones 3D" },
        { id: "goal_style", icon: "🥅", label: "Arcos", title: "🥅 Arcos y Redes 3D" },
        { id: "trail", icon: "✨", label: "Estelas", title: "✨ Estelas 3D de Pelota en Vuelo" },
        { id: "pitch_fx", icon: "🚩", label: "Cancha", title: "🚩 Accesorios de Cancha 3D" },
        { id: "theme", icon: "🏟️", label: "Estadios", title: "🏟️ Estadios y Mesas 3D" },
        { id: "crest", icon: "🛡️", label: "Escudos", title: "🛡️ Escudos Sofisticados para tus Clubes" },
      ];
      // Construir lista completa de 8 estadios (5 base incluidos + 3 de Prestigio)
      const allThemeItems = (() => {
        const premThemes = catalog.filter((c) => c.kind === "theme");
        if (!BG.TableThemes || typeof BG.TableThemes.getAll !== "function") return premThemes;
        return BG.TableThemes.getAll().map((t) => {
          if (t.unlockCosmeticId) {
            const match = premThemes.find((c) => c.id === t.unlockCosmeticId);
            if (match) return Object.assign({}, match, { themeId: t.id, swatch: t.swatch, physTags: t.physTags });
          }
          return {
            id: `base_theme_${t.id}`,
            kind: "theme",
            isBaseTheme: true,
            themeId: t.id,
            name: t.name,
            icon: t.icon,
            cost: 0,
            desc: t.desc,
            swatch: t.swatch,
            physTags: t.physTags,
          };
        });
      })();
      const itemsForCat = (catId) => (catId === "theme" ? allThemeItems : catalog.filter((item) => item.kind === catId));
      const eqBallItem = catalog.find((c) => c.id === eqBall);
      const eqGoalFxItem = catalog.find((c) => c.id === eqGoalFx);
      const eqFinishItem = catalog.find((c) => c.id === eqFinish);
      const eqNetItem = catalog.find((c) => c.id === eqNet);
      const eqTrailItem = catalog.find((c) => c.id === eqTrail);
      const activeThemeObj = BG.TableThemes && BG.TableThemes.getActive ? BG.TableThemes.getActive() : null;

      const isItemOwnedForCount = (it) => {
        if (!it) return false;
        if (it.dlcId) return !!(BG.Edition && typeof BG.Edition.hasDlc === "function" && BG.Edition.hasDlc(it.dlcId));
        if (it.kind === "theme" && it.isBaseTheme) {
          const tid = themeIdForCosmetic(it);
          return !(BG.Edition && !BG.Edition.canUseTheme(tid));
        }
        return unlockedSet.has(it.id);
      };

      const renderGroup = (catId, title, items) => {
        if (!items || items.length === 0) return "";
        return `
        <div class="store-section-block">
          <div class="store-section-head">
            <span>${title}</span>
            <span class="home-mode-pill">${items.filter(isItemOwnedForCount).length}/${items.length}</span>
          </div>
          <div class="online-cosmetics-grid">
            ${items.map((item) => {
              const tId = item.kind === "theme" ? themeIdForCosmetic(item) : "";
              const isDlcItem = !!item.dlcId;
              const lockedDemo = item.kind === "theme" && BG.Edition && !BG.Edition.canUseTheme(tId);
              const isUnl = isDlcItem
                ? !!(BG.Edition && typeof BG.Edition.hasDlc === "function" && BG.Edition.hasDlc(item.dlcId))
                : (item.isBaseTheme ? !lockedDemo : unlockedSet.has(item.id));
              const trStore = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
              const isEq = (item.kind === "ball" && eqBall === item.id)
                || (item.kind === "trail" && eqTrail === item.id)
                || (item.kind === "goal_fx" && eqGoalFx === item.id)
                || (item.kind === "btn_finish" && eqFinish === item.id)
                || (item.kind === "goal_style" && eqNet === item.id)
                || (item.kind === "pitch_fx" && eqPitchFx === item.id)
                || (item.kind === "theme" && BG.TableThemes && BG.TableThemes.getActiveId() === tId);
              const freeGold = item.freeAtDiv === "gold" && peakElo >= 1200;
              const effCost = freeGold ? 0 : (item.cost || 0);
              let btnHtml = "";
              if (lockedDemo) {
                btnHtml = `<button type="button" class="btn btn-outline btn-xs" style="width:100%;" onclick="BotonGame.UI.selectTableTheme('${tId}');">🔒 Versión Completa</button>`;
              } else if (isDlcItem && !isUnl) {
                const dlcPackName = item.dlcId === "pack_retro" ? "Pack Retro '70/'80" : "Pack Noche de Final";
                btnHtml = `<button type="button" class="btn btn-primary btn-xs" style="width:100%;" onclick="BotonGame.UI.setRewardsTab('dlc')">💎 ${escapeHtml(trStore(dlcPackName))}</button>`;
              } else if (isUnl) {
                if (item.kind === "theme") {
                  btnHtml = isEq
                    ? `<button type="button" class="btn btn-success btn-xs" disabled style="width:100%;">✓ Mesa Activa</button>`
                    : `<button type="button" class="btn btn-primary btn-xs" style="width:100%;" onclick="BotonGame.UI.selectTableTheme('${tId}');">🏟️ Activar Mesa</button>`;
                } else if (item.kind === "crest") {
                  btnHtml = `<button type="button" class="btn btn-primary btn-xs" style="width:100%;" onclick="StandaloneApp.openClubEditor()">🛠️ Usar en Mis Clubes</button>`;
                } else {
                  btnHtml = isEq
                    ? `<button type="button" class="btn btn-success btn-xs" disabled style="width:100%;">✓ Equipado</button>`
                    : `<button type="button" class="btn btn-primary btn-xs" style="width:100%;" onclick="BotonGame.UI.equipOnlineCosmetic('${item.id}')">✨ Equipar</button>`;
                }
              } else {
                const canAfford = unifiedPrestige >= effCost;
                const miss = Math.max(0, effCost - unifiedPrestige);
                const pct = effCost <= 0 ? 100 : Math.min(100, Math.round((unifiedPrestige / effCost) * 100));
                btnHtml = `
                  <div>
                    <div style="display:flex;justify-content:space-between;font-size:0.68rem;color:#cbd5e1;margin-bottom:0.2rem;">
                      <span>${effCost === 0 ? "🎁 Gratis" : `${effCost} ⭐`}</span>
                      <span style="color:${canAfford ? "#6ee7b7" : "#7dd3fc"};">${canAfford ? "✨ ¡Ya te alcanza!" : `Faltan ${miss} ⭐`}</span>
                    </div>
                    <div class="reward-mini-progress" style="margin-bottom:0.38rem;"><div class="reward-mini-progress-fill" style="width:${pct}%;"></div></div>
                    <button type="button" class="btn ${canAfford ? "btn-glossy-green" : "btn-outline"} btn-xs" style="width:100%;" ${canAfford ? "" : "disabled"} onclick="BotonGame.UI.unlockOnlineCosmetic('${item.id}')">${effCost === 0 ? "🎁 Reclamar Gratis" : `🔓 Canjear (${effCost} ⭐)`}</button>
                  </div>`;
              }
              const isUnlOrBase = (item.kind === "theme" && item.isBaseTheme) ? !lockedDemo : isUnl;
              const affordClass = !lockedDemo && !isDlcItem && !isUnlOrBase && unifiedPrestige >= effCost ? "is-affordable" : "";
              const badgeHtml = isEq
                ? `<span class="store-card-badge is-eq">✓ Activo</span>`
                : lockedDemo
                  ? `<span class="store-card-badge is-cost">🔒 Full</span>`
                  : (isDlcItem && !isUnl)
                    ? `<span class="store-card-badge is-cost">💎 DLC</span>`
                    : isUnlOrBase
                      ? `<span class="store-card-badge is-owned">Tuyo</span>`
                      : `<span class="store-card-badge is-cost">${effCost === 0 ? "Gratis" : `${effCost} ⭐`}</span>`;
              const originBadgeHtml = item.dlcId === "pack_retro"
                ? `<span class="store-origin-badge is-retro" title="${escapeHtml(trStore("Pack Retro '70/'80"))}">📼 ${escapeHtml(trStore("Retro '70/'80"))}</span>`
                : item.dlcId === "pack_final_copa"
                  ? `<span class="store-origin-badge is-final" title="${escapeHtml(trStore("Pack Noche de Final"))}">🏆 ${escapeHtml(trStore("Noche de Final"))}</span>`
                  : `<span class="store-origin-badge is-base">📦 ${escapeHtml(trStore("Juego Base"))}</span>`;
              return `<div class="online-cosmetic-card is-store-card ${isEq ? "is-equipped" : ""} ${affordClass}">
                <div class="store-card-top">
                  ${originBadgeHtml}
                  ${badgeHtml}
                </div>
                <div class="store-card-body">
                  ${renderCosmeticSwatch(item)}
                  <div class="store-card-text">
                    <div class="store-card-title" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</div>
                    <div class="store-card-desc" title="${escapeHtml(item.desc || "")}">${escapeHtml(item.desc || "")}</div>
                  </div>
                </div>
                <div class="store-card-bonus">${renderItemPhysicsPills(item)}</div>
                <div class="store-card-foot">${btnHtml}</div>
              </div>`;
            }).join("")}
          </div>
        </div>`;
      };

      const totalCatalog = catalog.length;
      const totalUnlocked = catalog.filter(isItemOwnedForCount).length;
      const colPct = totalCatalog > 0 ? Math.round((totalUnlocked / totalCatalog) * 100) : 0;
      const visibleCats = activeShopCategory === "all"
        ? catMeta.filter((c) => c.id !== "all")
        : catMeta.filter((c) => c.id === activeShopCategory);

      cosBox.innerHTML = `
        <div class="store-hero-banner">
          <div class="store-hero-top">
            <div>
              <div class="store-hero-kicker">✨ TIENDA OFICIAL 3D • 100% COSMÉTICA</div>
              <div class="store-hero-balance">⭐ ${unifiedPrestige} Puntos de Prestigio${BG.Edition && BG.Edition.getPrestigeMultiplier && BG.Edition.getPrestigeMultiplier() > 1 ? ` <span class="home-mode-pill is-green" style="font-size:0.68rem;vertical-align:middle;">⚡ ×${BG.Edition.getPrestigeMultiplier()}</span>` : ""}</div>
              <div class="store-hero-sub">Unificado entre Offline y Online • 🎖️ Entrenador Nv. ${progLvl.level}</div>
            </div>
            <div class="store-hero-right">
              <span class="home-mode-pill is-gold">🎁 Colección: ${totalUnlocked}/${totalCatalog} (${colPct}%)</span>
              <div class="online-progress-track" style="height:7px;width:185px;max-width:100%;"><div class="online-progress-fill is-lime" style="width:${colPct}%;"></div></div>
            </div>
          </div>
          <div class="store-equipped-strip">
            <span class="rewards-loadout-label">Equipado:</span>
            <button type="button" class="rewards-loadout-chip is-clickable" onclick="BotonGame.UI.setShopCategory('ball')">${eqBallItem ? `${eqBallItem.icon} ${escapeHtml(eqBallItem.shortName || eqBallItem.name)}` : "⚽ Clásica"}</button>
            <button type="button" class="rewards-loadout-chip is-clickable" onclick="BotonGame.UI.setShopCategory('goal_fx')">${eqGoalFxItem ? `${eqGoalFxItem.icon} ${escapeHtml(eqGoalFxItem.name)}` : "⚽ Clásica"}</button>
            <button type="button" class="rewards-loadout-chip is-clickable" onclick="BotonGame.UI.setShopCategory('btn_finish')">${eqFinishItem ? `${eqFinishItem.icon} ${escapeHtml(eqFinishItem.name)}` : "⚪ Acrílico"}</button>
            <button type="button" class="rewards-loadout-chip is-clickable" onclick="BotonGame.UI.setShopCategory('goal_style')">${eqNetItem ? `${eqNetItem.icon} ${escapeHtml(eqNetItem.name)}` : "🥅 Red Clásica"}</button>
            <button type="button" class="rewards-loadout-chip is-clickable" onclick="BotonGame.UI.setShopCategory('trail')">${eqTrailItem ? `${eqTrailItem.icon} ${escapeHtml(eqTrailItem.name)}` : "✨ Clásica"}</button>
            ${activeThemeObj ? `<button type="button" class="rewards-loadout-chip is-clickable" onclick="BotonGame.UI.setShopCategory('theme')">${activeThemeObj.icon} ${escapeHtml(activeThemeObj.shortName)}</button>` : ""}
          </div>
          <div class="how-to-earn-strip">
            <span class="how-earn-pill">⚽ Partido +10 ⭐</span>
            <span class="how-earn-pill">🏆 Victoria +5 ⭐</span>
            <span class="how-earn-pill">📅 Diaria +15–20 ⭐</span>
            <span class="how-earn-pill">🗓️ Constancia +25/+50 ⭐</span>
            <span class="how-earn-pill">🎯 Desafío +10 ⭐</span>
            <span class="how-earn-pill">🎖️ Cada 5 Nv. +30–100 ⭐</span>
            <span class="how-earn-pill">🏟️ Torneos +40–100 ⭐</span>
          </div>
        </div>
        <div class="store-cat-bar">
          ${catMeta.map((c) => `<button type="button" class="store-cat-pill ${activeShopCategory === c.id ? "is-active" : ""}" onclick="BotonGame.UI.setShopCategory('${c.id}')">${c.icon} ${escapeHtml(c.label)}</button>`).join("")}
        </div>
        ${visibleCats.map((c) => renderGroup(c.id, c.title, itemsForCat(c.id))).join("")}
        <div class="store-steam-services">
          <div style="font-weight:800;font-size:0.84rem;color:#bae6fd;margin-bottom:0.35rem;">🏷️ Servicios de Club (Tienda Steam)</div>
          <div class="store-service-row">
            <div>
              <div style="font-weight:800;font-size:0.82rem;color:#f8fafc;">🏷️ Pase de Cambio de Nombre${(window.StandaloneApp && window.StandaloneApp.getRenamePasses && window.StandaloneApp.getRenamePasses() > 0) ? ` • (${window.StandaloneApp.getRenamePasses()})` : ""}</div>
              <div style="font-size:0.74rem;color:#94a3b8;">Permite volver a editar el nombre de un jugador personalizado que ya usó su edición gratuita.</div>
            </div>
            <button type="button" class="btn btn-outline btn-xs" onclick="if(window.showToast) window.showToast('💳 La compra con dinero real se habilitará al publicar en Steam.', 'info');">💳 Tienda Steam (Próximamente)</button>
          </div>
        </div>`;
    }

    if (histBox) {
      const history = Array.isArray(safeRes.history) ? safeRes.history : [];
      histBox.innerHTML = `
        <div style="font-weight:800;font-size:0.86rem;color:#facc15;margin-bottom:0.4rem;">🏆 Vitrina Histórica de Temporadas Trimestrales</div>
        ${history.length === 0
          ? `<div class="text-muted" style="font-size:0.78rem;">Todavía no cerró tu primera temporada trimestral (3 meses). Al finalizar el trimestre recibirás tu medalla y premio de Prestigio aquí, y todos arrancarán la nueva temporada en 1000 Pts.</div>`
          : `<div class="online-trophy-grid">${history.map((h) => `
              <div class="online-trophy-card">
                <div style="font-weight:800;color:#fde68a;">${h.divisionIcon} Temporada ${h.seasonNum} (${escapeHtml(h.seasonId)})</div>
                <div style="color:#f8fafc;margin-top:0.2rem;"><strong>${escapeHtml(h.divisionName)}</strong> • ${h.finalElo} ELO (Pico ${h.peakElo})</div>
                <div style="color:#94a3b8;font-size:0.72rem;margin-top:0.15rem;">Puesto #${h.finalRank} • ${h.wins}G-${h.draws}E-${h.losses}P • +${h.prestigeAwarded} ⭐</div>
              </div>`).join("")}</div>`}`;
    }
  }

  function applyCosmeticToLiveMatch(item, cosmeticId) {
    if (!matchState || !item) return;
    if (item.kind === "ball") {
      matchState.localBallOverride = cosmeticId;
      if (matchState.onlineRoom && matchState.onlineRoom.host && matchState.onlineRoom.seat === 0) {
        matchState.onlineRoom.host.equippedBall = cosmeticId;
      }
    } else if (item.kind === "trail") {
      matchState.localTrailOverride = cosmeticId;
      if (matchState.onlineRoom && matchState.onlineRoom.host && matchState.onlineRoom.seat === 0) {
        matchState.onlineRoom.host.equippedTrail = cosmeticId;
      }
    } else if (item.kind === "goal_fx") {
      matchState.localGoalFxOverride = cosmeticId;
      if (item.id !== "goal_classic") {
        matchState.goalFxSeq = (matchState.goalFxSeq || 0) + 1;
        matchState.goalFxEvent = {
          id: matchState.goalFxSeq,
          side: matchState.teamSides ? -matchState.teamSides[0] : 1,
          teamIdx: 0,
          startedAt: Date.now(),
        };
      }
    } else if (item.kind === "btn_finish") {
      matchState.localFinishOverride = cosmeticId;
    } else if (item.kind === "goal_style") {
      matchState.localGoalStyleOverride = cosmeticId;
      if (BG.Renderer && typeof BG.Renderer.invalidateThemeCache === "function") {
        BG.Renderer.invalidateThemeCache();
      }
    }
  }

  function unlockOnlineCosmetic(cosmeticId) {
    const peak = onlineMyProfile ? Math.max(onlineMyProfile.elo || 1000, onlineMyProfile.peakElo || 1000) : 1000;
    const res = BG.Progression
      ? BG.Progression.unlockCosmetic(cosmeticId, peak)
      : null;
    if (!res || !res.success) {
      if (typeof window.showToast === "function") window.showToast((res && res.error) || "No se pudo desbloquear", "error");
      return;
    }

    const catalog = BG.Progression && BG.Progression.getCatalog ? BG.Progression.getCatalog() : [];
    const item = catalog.find((c) => c.id === cosmeticId);
    if (item) {
      if (item.kind === "theme" && BG.TableThemes) {
        const tId = item.themeId || (item.id === "theme_callejera" ? "callejera" : item.id === "theme_final_copa" ? "final_copa" : "campeones");
        BG.TableThemes.setActive(tId);
      } else {
        if (BG.Progression && typeof BG.Progression.equipCosmetic === "function") {
          BG.Progression.equipCosmetic(cosmeticId);
        }
        applyCosmeticToLiveMatch(item, cosmeticId);
      }
    }

    if (typeof window.showToast === "function") {
      window.showToast(item ? `🎉 ¡${item.icon} ${item.name} desbloqueado y equipado!` : "🎉 ¡Cosmético desbloqueado y equipado!", "success");
    }
    forceRenderNextFrame = true;
    renderTableThemeBar();
    syncBallUiLabels();
    renderHomeHub();
    renderOnlineRewardsPanel({ me: onlineMyProfile });
    const pBadge = el("gameOnlinePrestigeBadge");
    if (pBadge && BG.Progression) pBadge.textContent = `⭐ ${BG.Progression.getPrestige()} Prestigio`;
    if (el("modalBallPicker")?.open) renderBallPickerModal();
    if (matchState) syncHud();
  }

  function equipOnlineCosmetic(cosmeticId) {
    const res = BG.Progression
      ? BG.Progression.equipCosmetic(cosmeticId)
      : null;
    if (!res || !res.success) {
      if (typeof window.showToast === "function") window.showToast((res && res.error) || "No se pudo equipar", "error");
      return;
    }

    const catalog = BG.Progression && BG.Progression.getCatalog ? BG.Progression.getCatalog() : [];
    const item = catalog.find((c) => c.id === cosmeticId);
    if (item) {
      applyCosmeticToLiveMatch(item, cosmeticId);
    }

    if (typeof window.showToast === "function") {
      window.showToast(item ? `${item.icon} ${item.name} equipado` : "✨ Cosmético equipado", "success");
    }
    forceRenderNextFrame = true;
    syncBallUiLabels();
    renderHomeHub();
    renderOnlineRewardsPanel({ me: onlineMyProfile });
    if (el("modalBallPicker")?.open) renderBallPickerModal();
    if (matchState) syncHud();
  }

  function renderOnlineWeeklyHighlights(hl) {
    const box = el("gameOnlineWeeklyHighlights");
    if (!box) return;
    if (!hl || (!hl.topClimber && !hl.topScorer && !hl.mostActive)) {
      box.innerHTML = "";
      return;
    }
    const card = (kicker, item, valText) => {
      if (!item) return "";
      const div = item.division || { icon: "🥉", name: "Bronce" };
      return `<div class="online-highlight-card">
        <div style="font-size:0.7rem;color:#7dd3fc;font-weight:800;text-transform:uppercase;">${kicker}</div>
        <div style="font-weight:900;color:#f8fafc;margin-top:0.15rem;">${div.icon} ${escapeHtml(item.nickname)}</div>
        <div style="color:#fde68a;font-weight:800;font-size:0.8rem;margin-top:0.12rem;">${valText}</div>
      </div>`;
    };
    box.innerHTML = `
      <div style="font-weight:800;font-size:0.8rem;color:#94a3b8;margin-bottom:0.4rem;">🌟 Destacados de la Semana por Perfil</div>
      <div class="online-highlights-grid">
        ${card("📈 Mayor Subida ELO", hl.topClimber, hl.topClimber ? `+${hl.topClimber.value} ELO` : "")}
        ${card("⚽ Goleador de la Semana", hl.topScorer, hl.topScorer ? `${hl.topScorer.value} goles` : "")}
        ${card("🎮 Más Activo de la Semana", hl.mostActive, hl.mostActive ? `${hl.mostActive.value} partidos` : "")}
      </div>`;
  }

  async function refreshOnlineLeaderboard() {
    // Renderizar tienda/progresión offline de inmediato aunque el servidor tarde o no haya internet
    renderOnlineRewardsPanel({ me: onlineMyProfile });
    const localPrest = BG.Progression ? BG.Progression.getPrestige() : 0;
    const pBadgeInit = el("gameOnlinePrestigeBadge");
    if (pBadgeInit && !onlineMyProfile) pBadgeInit.textContent = `⭐ ${localPrest} Prestigio`;

    if (BG.Progression && typeof BG.Progression.syncWithServer === "function") {
      await BG.Progression.syncWithServer();
    }
    if (!BG.Online || typeof BG.Online.getLeaderboard !== "function") return;
    const res = await BG.Online.getLeaderboard(50);
    if (!res || !res.success) return;
    lastOnlineBoardRes = res;

    const season = res.season;
    if (season) {
      const sPill = el("gameOnlineSeasonPill");
      if (sPill) sPill.textContent = `📅 Temp. ${season.seasonNum} • ${season.daysLeft}d`;
      const sBan = el("gameOnlineSeasonBanner");
      if (sBan) {
        sBan.innerHTML = `
          <div><strong style="color:#fde68a;">📅 ${escapeHtml(season.label)}</strong> <span style="color:#94a3b8;">(Temporada de 3 meses • Faltan ${season.daysLeft} días)</span></div>
          <div style="color:#cbd5e1;font-size:0.73rem;">Al cierre trimestral: recibís tu medalla en la Vitrina + bono de Prestigio y todos inician la nueva temporada en 1000 Pts.</div>`;
      }
    }

    const me = res.me;
    if (me) {
      onlineMyProfile = me;
      renderTableThemeBar();
      renderHomeProgressionStrip();
      const eloBadge = el("gameOnlineEloBadge");
      if (eloBadge && me.division) {
        eloBadge.textContent = `${me.division.icon} ${me.division.name} • ${me.elo} Pts`;
      }
      const pBadge = el("gameOnlinePrestigeBadge");
      const effPrest = BG.Progression ? Math.max(BG.Progression.getPrestige(), me.prestige || 0) : (me.prestige || 0);
      if (pBadge) pBadge.textContent = `⭐ ${effPrest} Prestigio`;
      const lvlInfo = BG.Progression ? BG.Progression.getLevelInfo() : (me.levelInfo || { level: 1 });
      const myCard = el("gameOnlineMyStatsCard");
      if (myCard) {
        const div = me.division || { icon: "🥉", name: "Bronce" };
        const rkTxt = me.rank ? `#${me.rank} Global` : "Sin clasificar (jugá tu 1er Ranked)";
        const titleTag = me.titleLabel ? ` <span style="color:#fbbf24;font-size:0.74rem;font-weight:700;">${escapeHtml(me.titleLabel)}</span>` : "";
        myCard.innerHTML = `
          <div class="online-my-stats">
            <div>
              <strong style="color:#f8fafc;">${div.icon} ${escapeHtml(me.nickname)}</strong>${titleTag}
              <span style="color:#7dd3fc;margin-left:0.4rem;">${div.name} • ${me.elo} Pts</span>
              <span style="color:#fde68a;margin-left:0.4rem;font-size:0.74rem;font-weight:800;">🎖️ Nv. ${lvlInfo.level}</span>
              <span style="color:#94a3b8;margin-left:0.4rem;font-size:0.74rem;">(${rkTxt})</span>
            </div>
            <div style="display:flex;gap:0.75rem;flex-wrap:wrap;color:#cbd5e1;font-size:0.76rem;">
              <span>⭐ Prestigio: <strong style="color:#facc15;">${effPrest}</strong></span>
              <span>📊 Ranked: <strong>${me.wins}G-${me.draws}E-${me.losses}P</strong></span>
              <span>⚽ Goles: <strong>${me.goalsFor}:${me.goalsAgainst}</strong></span>
              <span>🔥 Racha: <strong>${me.streak}</strong> (Mejor: ${me.bestStreak})</span>
            </div>
          </div>`;
      }
    }

    renderOnlineWeeklyHighlights(res.weeklyHighlights);
    renderOnlineMissionsPanel(res);
    renderOnlineRewardsPanel(res);

    const bodyEl = el("gameOnlineLeaderboardBody");
    if (!bodyEl) return;
    const board = Array.isArray(res.leaderboard) ? res.leaderboard : [];
    if (board.length === 0) {
      bodyEl.innerHTML = '<div class="text-muted" style="font-size:0.82rem;padding:0.65rem 0;">🏆 Todavía no hay partidos Ranked registrados. ¡Jugá el primero y encabezá la tabla global!</div>';
      return;
    }

    const myPid = BG.Online.getPlayerId();
    bodyEl.innerHTML = `
      <div class="table-responsive">
        <table class="data-table" style="font-size:0.8rem;">
          <thead>
            <tr>
              <th>#</th>
              <th>Jugador</th>
              <th>División</th>
              <th style="text-align:center;">Pts</th>
              <th style="text-align:center;">G-E-P</th>
              <th style="text-align:center;">% Vic.</th>
              <th style="text-align:center;">GF:GC</th>
            </tr>
          </thead>
          <tbody>
            ${board.map((p) => {
              const isMe = p.playerId === myPid;
              const div = p.division || { icon: "🥉", name: "Bronce" };
              const titleHtml = p.titleLabel ? ` <span style="color:#fbbf24;font-size:0.7rem;">${escapeHtml(p.titleLabel)}</span>` : "";
              const streakHtml = (p.streak || 0) >= 3 ? ` <span style="color:#fb923c;font-size:0.7rem;font-weight:800;">🔥x${p.streak}</span>` : "";
              return `<tr style="${isMe ? "background:rgba(56,189,248,0.16);font-weight:700;" : ""}">
                <td><strong>${p.rank <= 3 ? ["🥇", "🥈", "🥉"][p.rank - 1] : p.rank}</strong></td>
                <td>${escapeHtml(p.nickname)}${titleHtml}${streakHtml}${isMe ? ' <span style="color:#38bdf8;font-size:0.7rem;">(Vos)</span>' : ""}</td>
                <td>${div.icon} ${escapeHtml(div.name)}</td>
                <td style="text-align:center;font-weight:900;color:#facc15;">${p.elo}</td>
                <td style="text-align:center;">${p.wins}-${p.draws}-${p.losses}</td>
                <td style="text-align:center;">${p.winRate}%</td>
                <td style="text-align:center;">${p.goalsFor}:${p.goalsAgainst}</td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>`;
  }

  async function quickMatchOnline() {
    if (!BG.Online) return;
    const setup = getOnlinePlayerSetup();
    if (!ensureOnlineAllowed(setup)) return;

    const btn = el("btnOnlineQuickMatch");
    if (btn) { btn.disabled = true; btn.textContent = "⏳ Buscando rival..."; }
    try {
      const res = await BG.Online.quickMatch(setup);
      if (!res.success) {
        if (typeof window.showToast === "function") window.showToast(res.error || "No se pudo iniciar la búsqueda", "error");
        return;
      }
      const sess = BG.Online.getSession();
      if (res.matched && res.room) {
        await startOnlineMatchFromRoom(res.room, sess);
        BG.Online.startPolling({
          onRemoteAction: (act) => handleRemoteOnlineAction(act),
          onStatus: (statusKind, payloadVal) => handleOnlineStatusEvent(statusKind, payloadVal),
        });
      } else {
        if (el("gameOnlineWaitTitle")) {
          const trW = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
          el("gameOnlineWaitTitle").textContent = trW(
            setup.mode === "ranked"
              ? "🔎 Buscando rival Ranked — tu sala ya es visible en el Lobby (o compartí este código):"
              : "🔎 Buscando rival — tu sala ya es visible en el Lobby (o compartí este código):"
          );
        }
        if (el("gameOnlineCodeDisplay")) el("gameOnlineCodeDisplay").textContent = res.code;
        el("gameOnlineLobbyBox")?.classList.remove("hidden");
        BG.Online.startPolling({
          onMatchStart: (room, s) => startOnlineMatchFromRoom(room, s),
          onRemoteAction: (act) => handleRemoteOnlineAction(act),
          onStatus: (statusKind, payloadVal) => handleOnlineStatusEvent(statusKind, payloadVal),
        });
      }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = "🔎 Buscar Rival Automático"; }
    }
  }

  async function createOnlineRoom() {
    if (!BG.Online) return;
    const setup = getOnlinePlayerSetup();
    if (!ensureOnlineAllowed(setup)) return;

    const btn = el("btnOnlineCreateRoom");
    if (btn) { btn.disabled = true; btn.textContent = "⏳ Creando sala..."; }
    try {
      const res = await BG.Online.createRoom(setup);
      if (!res.success) {
        if (typeof window.showToast === "function") window.showToast(res.error || "Error al crear sala", "error");
        return;
      }
      if (el("gameOnlineWaitTitle")) {
        const trW = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
        el("gameOnlineWaitTitle").textContent = trW(
          setup.isPublic
            ? "Sala pública creada (visible en Lobby) — También podés compartir este código:"
            : "Sala privada creada — Compartí este código con tu rival:"
        );
      }
      el("gameOnlineCodeDisplay").textContent = res.code;
      el("gameOnlineLobbyBox")?.classList.remove("hidden");
      BG.Online.startPolling({
        onMatchStart: (room, sess) => startOnlineMatchFromRoom(room, sess),
        onRemoteAction: (act) => handleRemoteOnlineAction(act),
        onStatus: (statusKind, payloadVal) => handleOnlineStatusEvent(statusKind, payloadVal),
      });
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = "➕ Crear Sala con Código"; }
    }
  }

  async function createPublicOnlineRoom() {
    const pubCb = el("gameOnlinePublic");
    if (pubCb) pubCb.checked = true;
    return createOnlineRoom();
  }

  async function joinPublicLobbyRoom(code, roomMode, seriesBestOf, proMode) {
    if (!ensureOnlineAllowed({ mode: roomMode, seriesBestOf, proMode })) return;
    const codeIn = el("gameOnlineJoinCode");
    if (codeIn) codeIn.value = code;
    await joinOnlineRoom(code);
  }

  async function joinOnlineRoom(overrideCode) {
    if (!BG.Online) return;
    const code = String(overrideCode || el("gameOnlineJoinCode")?.value || "").trim().toUpperCase();
    if (!code) {
      if (typeof window.showToast === "function") window.showToast("Ingresá el código de sala.", "error");
      return;
    }
    const setup = getOnlinePlayerSetup();
    if (!ensureOnlineAllowed({ mode: "casual", seriesBestOf: 1, proMode: false })) return;

    const btn = el("btnOnlineJoinRoom");
    if (btn) { btn.disabled = true; btn.textContent = "⏳ Conectando..."; }
    try {
      const res = await BG.Online.joinRoom({
        code,
        team: setup.team,
        formation: setup.formation,
        label: setup.label,
        lineup: setup.lineup,
        teamRating: setup.teamRating,
      });
      if (!res.success) {
        if (typeof window.showToast === "function") window.showToast(res.error || "No se pudo unir a la sala", "error");
        return;
      }
      // Si el usuario está en Demo y la sala era Ranked/Bo3/Pro, respetar igualmente el bloqueo
      if (BG.Edition && BG.Edition.isDemo() && res.room) {
        const chk = BG.Edition.canStartOnlineMatch({
          mode: res.room.mode,
          seriesBestOf: res.room.seriesBestOf,
          proMode: res.room.proMode,
        });
        if (!chk.ok) {
          await BG.Online.leaveRoom();
          BG.Edition.openUpgradePrompt(chk.reason);
          return;
        }
      }
      const sess = BG.Online.getSession();
      await startOnlineMatchFromRoom(res.room, sess);
      BG.Online.startPolling({
        onRemoteAction: (act) => handleRemoteOnlineAction(act),
        onStatus: (statusKind, payloadVal) => handleOnlineStatusEvent(statusKind, payloadVal),
      });
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = "⚽ Unirme a Sala"; }
    }
  }

  function copyOnlineCode() {
    const code = el("gameOnlineCodeDisplay")?.textContent || "";
    if (code && navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
      if (typeof window.showToast === "function") window.showToast(`Código ${code} copiado al portapapeles`, "success");
    }
  }

  function copyOnlineInviteLink() {
    const code = (el("gameOnlineCodeDisplay")?.textContent || "").trim();
    if (!code || code === "------") return;
    const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(code)}`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => {});
      if (typeof window.showToast === "function") window.showToast(`Enlace de invitación copiado (${code})`, "success");
    }
  }

  async function cancelOnlineRoom() {
    if (BG.Online) await BG.Online.leaveRoom();
    el("gameOnlineLobbyBox")?.classList.add("hidden");
    refreshOnlineLobby();
  }

  async function startOnlineMatchFromRoom(room, sess) {
    el("gameOnlineLobbyBox")?.classList.add("hidden");
    if (BG.Edition && BG.Edition.isDemo() && typeof BG.Edition.consumeDemoOnlineMatch === "function") {
      BG.Edition.consumeDemoOnlineMatch();
      syncOnlineDemoQuotaUi();
    }
    if (room.themeId && BG.TableThemes && (!BG.Edition || BG.Edition.canUseTheme(room.themeId))) {
      BG.TableThemes.setActive(room.themeId);
    }
    await launchConfiguredMatch({
      team1Name: room.host.team,
      team2Name: room.guest.team,
      form1: room.host.formation || "4.3.3 Saque inicial",
      form2: room.guest.formation || "4.3.3 Saque inicial",
      lineup1: room.host.lineup || null,
      lineup2: room.guest.lineup || null,
      mode: "online",
      matchDurationMin: room.matchDurationMin || 10,
      tossWinner: room.tossWinner,
      showAimArrow: room.showAimArrow,
      onlineRoom: {
        code: room.code,
        seat: sess.seat,
        playerToken: sess.playerToken,
        mode: room.mode || "casual",
        themeId: room.themeId || "clasica",
        seriesBestOf: room.seriesBestOf || 1,
        seriesScore: room.seriesScore || [0, 0],
        seriesGameNum: room.seriesGameNum || 1,
        proMode: !!room.proMode,
        hostLabel: room.host.label || room.host.team,
        guestLabel: room.guest.label || room.guest.team,
        host: room.host,
        guest: room.guest,
      },
    });
    if (typeof window.showToast === "function") {
      const modeTag = room.mode === "ranked" ? " • 🏆 Ranked" : "";
      const boTag = room.seriesBestOf === 3 ? ` • ⚔️ Bo3 (${room.seriesGameNum || 1}/3)` : "";
      window.showToast(`🌐 Conectado a sala ${room.code} (${sess.seat === 0 ? "Local" : "Visitante"})${modeTag}${boTag}`, "success");
    }
  }

  async function reportOnlineMatchFinished(st) {
    if (!st || st.mode !== "online" || !st.onlineRoom || st.onlineReported || st.onlineReporting) return;
    if (!BG.Online || typeof BG.Online.reportMatchResult !== "function") return;
    st.onlineReporting = true;
    try {
      const s0 = st.teams[0].score || 0;
      const s1 = st.teams[1].score || 0;
      let winnerSeat = null;
      if (typeof st.onlineForfeitWinnerSeat === "number") {
        winnerSeat = st.onlineForfeitWinnerSeat;
      } else if (st.shootout && st.shootout.winner !== null && st.shootout.winner !== undefined) {
        winnerSeat = st.shootout.winner;
      } else if (s0 > s1) {
        winnerSeat = 0;
      } else if (s1 > s0) {
        winnerSeat = 1;
      }
      const res = await BG.Online.reportMatchResult({
        score0: s0,
        score1: s1,
        winnerSeat,
        forfeit: !!st.onlineEndedByDisconnect,
      });
      if (res && res.success && res.report) {
        st.onlineReport = res.report;
        st.onlineReported = true;
        refreshOnlineLeaderboard();
        syncHud();
      }
    } finally {
      st.onlineReporting = false;
    }
  }

  async function requestOnlineRematch() {
    if (!matchState || matchState.mode !== "online" || !BG.Online) return;
    const roomMeta = matchState.onlineRoom || {};
    if (!ensureOnlineAllowed({ mode: roomMeta.mode || "casual", seriesBestOf: roomMeta.seriesBestOf || 1, proMode: !!roomMeta.proMode })) {
      return;
    }
    matchState.onlineRematchRequested = true;
    syncHud();
    const res = await BG.Online.requestRematch();
    if (!res || !res.success) {
      matchState.onlineRematchRequested = false;
      syncHud();
      if (typeof window.showToast === "function") window.showToast((res && res.error) || "No se pudo solicitar revancha", "error");
      return;
    }
    if (res.ready && res.room && res.nextCode && res.playerToken) {
      const newSess = BG.Online.adoptRematchSession({
        nextCode: res.nextCode,
        seat: res.seat,
        playerToken: res.playerToken,
        room: res.room,
      });
      if (newSess) {
        await startOnlineMatchFromRoom(res.room, newSess);
        BG.Online.startPolling({
          onRemoteAction: (act) => handleRemoteOnlineAction(act),
          onStatus: (statusKind, payloadVal) => handleOnlineStatusEvent(statusKind, payloadVal),
        });
      }
    } else if (typeof window.showToast === "function") {
      window.showToast("⚔️ Revancha solicitada — esperando que tu rival acepte...", "info");
    }
  }

  async function handleOnlineStatusEvent(statusKind, payloadVal) {
    if (statusKind === "disconnected") {
      if (typeof window.showToast === "function") window.showToast(payloadVal || "Sala desconectada", "error");
      return;
    }
    if (!matchState || matchState.mode !== "online") return;
    if (statusKind === "opponent_disconnected") {
      const wasDisc = !!matchState.onlineOpponentDisconnected;
      matchState.onlineOpponentDisconnected = true;
      matchState.onlineForfeitCountdown = typeof payloadVal === "number" ? payloadVal : 15;
      updateOnlineDisconnectBanner(matchState);
      if (!wasDisc && typeof window.showToast === "function") {
        window.showToast("📡 Tu rival se desconectó. Si no vuelve en 15s, ganás el partido.", "info");
      }
    } else if (statusKind === "opponent_reconnected") {
      matchState.onlineOpponentDisconnected = false;
      matchState.onlineForfeitCountdown = null;
      updateOnlineDisconnectBanner(matchState);
      if (typeof window.showToast === "function") {
        window.showToast("✅ Tu rival se reconectó. ¡Sigue el partido!", "success");
      }
    } else if (statusKind === "rematch_opponent_ready") {
      if (!matchState.onlineOpponentWantsRematch) {
        matchState.onlineOpponentWantsRematch = true;
        syncHud();
        if (typeof window.showToast === "function") {
          window.showToast("🔥 ¡Tu rival pidió revancha! Tocá «Aceptar Revancha» para jugar.", "success");
        }
      }
    } else if (statusKind === "rematch_ready" && payloadVal && BG.Online) {
      const newSess = BG.Online.adoptRematchSession(payloadVal);
      if (newSess) {
        await startOnlineMatchFromRoom(payloadVal.room, newSess);
        BG.Online.startPolling({
          onRemoteAction: (act) => handleRemoteOnlineAction(act),
          onStatus: (statusKind2, pv2) => handleOnlineStatusEvent(statusKind2, pv2),
        });
      }
    }
  }

  function handleRemoteOnlineAction(act, fromQueue) {
    if (!matchState || !act) return;
    const st = matchState;
    const p = act.payload || {};
    lastRemoteActionTs = Date.now();

    if (act.type === "shot_result") {
      if (!p.fullState) return;
      if (st.phase === "RESOLVING" && !fromQueue) {
        pendingRemoteShotResult = p.fullState;
        return;
      }
      if (BG.Online && typeof BG.Online.applyFullStateSnapshot === "function") {
        BG.Online.applyFullStateSnapshot(st, p.fullState);
        forceRenderNextFrame = true;
        syncHud();
      }
      return;
    }

    if (!fromQueue && st.phase === "RESOLVING" && ["shot", "confirm_phase", "turn_timeout", "toss_choice", "substitution"].includes(act.type)) {
      onlineRemoteQueue.push(act);
      return;
    }

    if (act.type === "toss_choice") {
      BG.Rules.handleTossChoice(st, p.choiceType, p.value);
      syncHud();
    } else if (act.type === "confirm_phase") {
      if (BG.Online && p.fullState && typeof BG.Online.applyFullStateSnapshot === "function") {
        BG.Online.applyFullStateSnapshot(st, p.fullState);
      } else {
        if (BG.Online && p.snapshot) BG.Online.applyPositionsSnapshot(st, p.snapshot);
        BG.Rules.confirmCurrentSetupPhase(st);
      }
      forceRenderNextFrame = true;
      syncHud();
    } else if (act.type === "shot") {
      if (BG.Online && p.snapshotBefore) BG.Online.applyPositionsSnapshot(st, p.snapshotBefore);
      if (typeof p.shotCount === "number" && p.shotCount > 0) st.shotCount = p.shotCount - 1;
      BG.Rules.executeShot(st, p.btnId, p.dirX, p.dirY, p.power01, 0);
      syncHud();
    } else if (act.type === "turn_timeout") {
      if (BG.Online && p.fullState && typeof BG.Online.applyFullStateSnapshot === "function") {
        BG.Online.applyFullStateSnapshot(st, p.fullState);
      } else {
        if (BG.Online && p.snapshot) BG.Online.applyPositionsSnapshot(st, p.snapshot);
        if (BG.Rules.handleShotTimeout) BG.Rules.handleShotTimeout(st);
      }
      forceRenderNextFrame = true;
      syncHud();
    } else if (act.type === "substitution") {
      BG.Rules.makeSubstitution(st, p.teamIdx, p.outBtnId, -1, p.incomingPlayer);
      syncHud();
    } else if (act.type === "pause_match") {
      const bySeat = typeof p.bySeat === "number" ? p.bySeat : act.seat;
      const maxSec = Math.min(ONLINE_PAUSE_MAX_SEC, Math.max(5, Number(p.maxSec) || ONLINE_PAUSE_MAX_SEC));
      if (!st.onlinePausesUsed) st.onlinePausesUsed = [0, 0];
      st.onlinePausesUsed[bySeat] = Math.max(st.onlinePausesUsed[bySeat] || 0, Number(p.pausesUsed) || ((st.onlinePausesUsed[bySeat] || 0) + 1));
      st.isPaused = true;
      st.onlinePauseBySeat = bySeat;
      st.onlinePauseRemainingSec = maxSec;
      interaction.aiming = false;
      interaction.aimButtonId = null;
      interaction.aimPower01 = 0;
      interaction.draggingButtonId = null;
      interaction.draggingBall = false;
      if (window.BotonSound && typeof window.BotonSound.setCrowdActive === "function") {
        window.BotonSound.setCrowdActive(false);
      }
      const pauserName = (st.onlineRoom && (bySeat === 0 ? st.onlineRoom.hostLabel : st.onlineRoom.guestLabel)) || (st.teams[bySeat] && st.teams[bySeat].name) || "Rival";
      if (typeof window.showToast === "function") {
        window.showToast(`⏸ ${pauserName} pausó el partido (${st.onlinePausesUsed[bySeat]}/${ONLINE_MAX_PAUSES} • máx. ${maxSec}s).`, "info");
      }
      syncHud();
    } else if (act.type === "resume_match") {
      st.isPaused = false;
      st.onlinePauseBySeat = null;
      st.onlinePauseRemainingSec = null;
      if (window.BotonSound && typeof window.BotonSound.setCrowdActive === "function") {
        window.BotonSound.setCrowdActive(true);
      }
      if (typeof window.showToast === "function") {
        window.showToast("▶ Partido reanudado — ¡Sigue el juego!", "success");
      }
      syncHud();
    } else if (act.type === "player_left" || act.type === "player_disconnected") {
      handleOnlineStatusEvent("opponent_disconnected", p.graceSec || 15);
    } else if (act.type === "player_reconnected") {
      handleOnlineStatusEvent("opponent_reconnected", 0);
    } else if (act.type === "forfeit_disconnect") {
      const loserSeat = typeof p.loserSeat === "number" ? p.loserSeat : (1 - (st.onlineRoom ? st.onlineRoom.seat : 0));
      st.onlineEndedByDisconnect = true;
      st.onlineForfeitWinnerSeat = 1 - loserSeat;
      if (BG.Rules.finishMatchByDisconnect) BG.Rules.finishMatchByDisconnect(st, loserSeat);
      syncHud();
    }
  }

  // ==================== CAMPEONATOS PARA 1 JUGADOR ====================

  function getChampTargetTeamCount() {
    const formatId = el("gameChampFormat")?.value || "mundial32";
    const fmt = BG.Championship && BG.Championship.FORMATS ? BG.Championship.FORMATS[formatId] : null;
    return fmt ? fmt.teamCount : 32;
  }

  function getChampAvailableTeamNames() {
    return Array.from(
      new Set(
        getBootstrapTeams()
          .map((e) => e && e.nombre)
          .filter(Boolean)
      )
    ).sort((a, b) => a.localeCompare(b));
  }

  function onChampConfigChanged() {
    const formatId = el("gameChampFormat")?.value || "carrera36";
    const startDivWrap = el("gameChampStartDivWrap");
    if (startDivWrap) startDivWrap.classList.toggle("hidden", formatId !== "carrera36");
    const legsWrap = el("gameChampLegsWrap");
    if (legsWrap) legsWrap.classList.toggle("hidden", !["carrera36", "liga10", "liga16"].includes(formatId));
    const userTeam = el("gameChampTeam")?.value || "";
    const targetCount = getChampTargetTeamCount();
    const maxRivals = Math.max(0, targetCount - 1);
    champSelectedRivals.delete(userTeam);
    // Si se redujo el formato (ej. 36 -> 8), recortar el excedente limpiamente
    if (champSelectedRivals.size > maxRivals) {
      champSelectedRivals = new Set(Array.from(champSelectedRivals).slice(0, maxRivals));
    }
    renderChampTeamsPicker();
  }

  function champRandomizeTeams(onlyMissing) {
    const userTeam = el("gameChampTeam")?.value || "";
    const targetCount = getChampTargetTeamCount();
    const maxRivals = Math.max(0, targetCount - 1);
    const allNames = getChampAvailableTeamNames().filter((n) => n !== userTeam);

    if (!onlyMissing) {
      champSelectedRivals.clear();
    } else {
      champSelectedRivals.delete(userTeam);
      if (champSelectedRivals.size > maxRivals) {
        champSelectedRivals = new Set(Array.from(champSelectedRivals).slice(0, maxRivals));
      }
    }

    const pool = allNames.filter((n) => !champSelectedRivals.has(n));
    // Fisher-Yates shuffle
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const need = Math.max(0, maxRivals - champSelectedRivals.size);
    for (let i = 0; i < Math.min(need, pool.length); i++) {
      champSelectedRivals.add(pool[i]);
    }
    champPickerInitialized = true;
    renderChampTeamsPicker();
  }

  function champClearSelectedTeams() {
    champSelectedRivals.clear();
    champPickerInitialized = true;
    renderChampTeamsPicker();
  }

  function champToggleTeam(idx) {
    const allNames = getChampAvailableTeamNames();
    const name = allNames[idx];
    const userTeam = el("gameChampTeam")?.value || "";
    if (!name || name === userTeam) return;

    const maxRivals = Math.max(0, getChampTargetTeamCount() - 1);
    if (champSelectedRivals.has(name)) {
      champSelectedRivals.delete(name);
    } else {
      if (champSelectedRivals.size >= maxRivals) {
        if (typeof window.showToast === "function") {
          window.showToast(`Ya completaste los ${maxRivals + 1} equipos del formato. Desmarcá uno primero.`, "info");
        }
        return;
      }
      champSelectedRivals.add(name);
    }
    champPickerInitialized = true;
    renderChampTeamsPicker();
  }

  function getClubOvrPillHtml(teamName) {
    if (typeof window.getTeamRating !== "function") return "";
    const ovr = window.getTeamRating(teamName);
    const cls = ovr >= 85 ? "ovr-elite" : ovr >= 76 ? "ovr-high" : ovr >= 66 ? "ovr-mid" : "ovr-low";
    return `<span class="club-ovr-pill ${cls}" title="Nivel del club: ${ovr}/100">${ovr}</span>`;
  }

  function renderChampTeamsPicker() {
    const grid = el("gameChampTeamsGrid");
    if (!grid) return;
    const allNames = getChampAvailableTeamNames();
    if (allNames.length === 0) {
      grid.innerHTML = `<div class="text-muted" style="font-size:0.8rem;">Cargando clubes...</div>`;
      return;
    }

    const userTeam = el("gameChampTeam")?.value || allNames[0];
    const targetCount = getChampTargetTeamCount();
    const maxRivals = Math.max(0, targetCount - 1);
    champSelectedRivals.delete(userTeam);

    // Primera carga: dejar pre-sorteados al azar todos los rivales para que sea 1 clic iniciar o editar
    if (!champPickerInitialized) {
      champPickerInitialized = true;
      champRandomizeTeams(false);
      return;
    }

    const totalPicked = 1 + champSelectedRivals.size;
    const missing = Math.max(0, targetCount - totalPicked);
    const countEl = el("gameChampTeamsCount");
    if (countEl) {
      countEl.textContent = `${totalPicked} / ${targetCount}`;
      countEl.style.color = missing === 0 ? "#34d399" : "#facc15";
    }
    const hintEl = el("gameChampTeamsHint");
    if (hintEl) {
      const trH = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
      hintEl.textContent = trH(
        missing === 0
          ? `✅ Cupo completo (${targetCount} equipos listos para sortear). Podés cambiar cualquiera haciendo clic.`
          : `Elegí ${missing} rival${missing === 1 ? "" : "es"} más o pulsá "Completar faltantes" / "Todos al azar" (al iniciar también se completan automáticamente).`
      );
    }

    const q = (el("gameChampTeamSearch")?.value || "").trim().toLowerCase();
    const idxMap = new Map(allNames.map((n, i) => [n, i]));

    // Ordenar: Tu equipo primero, luego los seleccionados, luego el resto alfabéticamente
    const ordered = allNames
      .filter((n) => !q || n.toLowerCase().includes(q))
      .sort((a, b) => {
        if (a === userTeam) return -1;
        if (b === userTeam) return 1;
        const sa = champSelectedRivals.has(a) ? 0 : 1;
        const sb = champSelectedRivals.has(b) ? 0 : 1;
        if (sa !== sb) return sa - sb;
        return a.localeCompare(b);
      });

    grid.innerHTML = ordered
      .map((name) => {
        const isUser = name === userTeam;
        const isSel = isUser || champSelectedRivals.has(name);
        const badge = getBadgeUrl(name);
        const iconHtml = badge
          ? `<img src="${badge}" alt="" style="width:18px;height:18px;object-fit:contain;flex-shrink:0;">`
          : `<span style="font-size:0.85rem;flex-shrink:0;">🛡️</span>`;
        const rightTag = isUser
          ? `<span style="font-size:0.65rem;font-weight:800;color:#7dd3fc;white-space:nowrap;">⭐ Tu Club</span>`
          : isSel
          ? `<span style="color:#34d399;font-weight:900;">✓</span>`
          : `<span style="color:#64748b;">+</span>`;
        return `<div class="champ-pick-chip ${isUser ? "is-user" : isSel ? "is-selected" : ""}" ${isUser ? "" : `onclick="BotonGame.UI.champToggleTeam(${idxMap.get(name)})"`}>
          <div style="display:flex;align-items:center;gap:0.35rem;min-width:0;">
            ${iconHtml}
            <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(name)}</span>
            ${getClubOvrPillHtml(name)}
          </div>
          ${rightTag}
        </div>`;
      })
      .join("");
  }

  function createChampionship() {
    if (!BG.Championship) return;
    const formatId = el("gameChampFormat")?.value || "carrera36";
    const startDivision = el("gameChampStartDiv")?.value || "C";
    const legs = Number(el("gameChampLegs")?.value) === 1 ? 1 : 2;
    const userTeam = el("gameChampTeam")?.value;
    const userFormation = el("gameChampForm")?.value || "4-4-2";
    const aiDifficulty = clamp(Number(el("gameChampAiDiff")?.value) || 3, 1, 5);
    const matchDurationMin = Number(el("gameChampDuration")?.value) || 15;
    const equipos = getBootstrapTeams();
    if (!userTeam || equipos.length < 4) {
      if (typeof window.showToast === "function") window.showToast("Elegí tu equipo para iniciar el campeonato", "error");
      return;
    }
    const selectedTeams = [userTeam, ...Array.from(champSelectedRivals).filter((n) => n !== userTeam)];
    activeChamp = BG.Championship.createChampionship({
      formatId,
      startDivision,
      legs,
      userTeam,
      userFormation,
      aiDifficulty,
      matchDurationMin,
      allEquipos: equipos,
      selectedTeams,
    });
    activeChampTab = "standings";
    activeCareerDivView = (activeChamp.kind === "career_leagues" && BG.Championship.getUserDivision(activeChamp)) || "A";
    renderChampionshipHub();
    if (typeof window.showToast === "function") window.showToast(`🏆 ¡${activeChamp.formatName} sorteado!`, "success");
  }

  function setCareerDivView(view) {
    activeCareerDivView = view || "A";
    renderChampionshipHub();
  }

  function setCareerHistSub(sub) {
    activeCareerHistSub = sub || "evolution";
    renderChampionshipHub();
  }

  function setChampMatchesSub(sub) {
    activeChampMatchesSub = ["round", "upcoming", "results"].includes(sub) ? sub : "round";
    renderChampionshipHub();
  }

  function setChampStatsSub(sub) {
    activeChampStatsSub = ["scorers", "cards", "history"].includes(sub) ? sub : "scorers";
    renderChampionshipHub();
  }

  function setChampScorerFilter(filter) {
    activeChampScorerFilter = ["all", "league", "cup"].includes(filter) ? filter : "all";
    renderChampionshipHub();
  }

  function setChampStatsTeamFilter(mode) {
    activeChampStatsTeamFilter = mode === "mine" ? "mine" : "all";
    renderChampionshipHub();
  }

  function startNextCareerSeason() {
    if (!activeChamp || !BG.Championship || activeChamp.kind !== "career_leagues" || activeChamp.phase !== "season_end") return;
    BG.Championship.startNextCareerSeason(activeChamp);
    const uDiv = BG.Championship.getUserDivision(activeChamp) || "A";
    activeCareerDivView = uDiv;
    activeChampTab = "standings";
    lastSeasonStartTs = Date.now();
    renderChampionshipHub();
    if (typeof window.showToast === "function") {
      window.showToast(`🚀 ¡Temporada ${activeChamp.seasonNumber} iniciada! Tu club juega en Liga ${uDiv}.`, "success");
    }
  }

  async function resetChampionship() {
    const trC = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    if (activeChamp) {
      const okReset = await uiConfirm({
        title: trC("🗑️ Nuevo Torneo"),
        message: trC("¿Seguro que querés cerrar el campeonato actual y crear uno nuevo?"),
        confirmText: trC("Nuevo Torneo"),
        cancelText: trC("Cancelar"),
        danger: true,
      });
      if (!okReset) return;
    }
    const endedTeam = activeChamp && activeChamp.userTeam;
    activeChamp = null;
    if (BG.Championship) BG.Championship.save(null);
    window.StandaloneApp?.clearPresetClubOverride?.(endedTeam);
    renderChampionshipHub();
  }

  function setChampTab(tab) {
    // Retrocompatibilidad por si algún enlace llama 'round'/'results'/'scorers'/'cards'
    if (tab === "round" || tab === "results") {
      activeChampMatchesSub = tab;
      tab = "matches";
    } else if (tab === "scorers" || tab === "cards") {
      activeChampStatsSub = tab;
      tab = "stats";
    }
    activeChampTab = ["standings", "cup", "matches", "stats"].includes(tab) ? tab : "standings";
    syncChampTabButtons();
    renderChampionshipHub();
  }

  function syncChampTabButtons(isCareer, isCupActiveNow) {
    const cupBtn = el("btnChampTab_cup");
    if (cupBtn && isCareer !== undefined) {
      cupBtn.classList.toggle("hidden", !isCareer);
      if (isCareer) {
        cupBtn.textContent = isCupActiveNow ? "🏅 Copa Nacional 🔥" : "🏅 Copa Nacional";
      }
    }
    ["standings", "cup", "matches", "stats"].forEach((t) => {
      const b = el(`btnChampTab_${t}`);
      if (b) {
        b.classList.toggle("btn-primary", t === activeChampTab);
        b.classList.toggle("btn-outline", t !== activeChampTab);
      }
    });
  }

  function selectCareerComp(key) {
    const valid = ["A", "B", "C", "CUP", "ALL"].includes(key) ? key : "A";
    activeCareerDivView = valid;
    if (valid === "CUP") {
      if (activeChampTab === "standings") activeChampTab = "cup";
    } else {
      if (activeChampTab === "cup") activeChampTab = "standings";
    }
    syncChampTabButtons();
    renderChampionshipHub();
  }

  function setChampResultsFilter(mode) {
    champResultsFilter = mode === "mine" ? "mine" : "all";
    renderChampionshipHub();
  }

  function renderChampionshipHub() {
    const createBox = el("gameChampCreateBox");
    const hub = el("gameChampHub");
    if (!createBox || !hub) return;

    if (activeChamp && BG.Edition && BG.Edition.isDemo() && !BG.Edition.canUseFormat(activeChamp.formatId)) {
      activeChamp = null;
    }

    if (!activeChamp) {
      createBox.classList.remove("hidden");
      hub.classList.add("hidden");
      if (BG.Edition && BG.Edition.isDemo()) {
        const fmtSel = el("gameChampFormat");
        if (fmtSel && !BG.Edition.canUseFormat(fmtSel.value)) fmtSel.value = "copa8";
      }
      const fmtId = el("gameChampFormat")?.value || "carrera36";
      el("gameChampStartDivWrap")?.classList.toggle("hidden", fmtId !== "carrera36");
      el("gameChampLegsWrap")?.classList.toggle("hidden", !["carrera36", "liga10", "liga16"].includes(fmtId));
      renderChampTeamsPicker();
      return;
    }

    createBox.classList.add("hidden");
    hub.classList.remove("hidden");

    const champ = activeChamp;
    const isCareer = champ.kind === "career_leagues" && !!champ.divisions;
    if (isCareer && BG.Championship.ensureNationalCup) {
      BG.Championship.ensureNationalCup(champ);
    }
    const isCupActiveNow = isCareer && BG.Championship.isNationalCupActive && BG.Championship.isNationalCupActive(champ);
    if (!isCareer && activeChampTab === "cup") activeChampTab = "standings";
    if (!isCareer && activeChampStatsSub === "history") activeChampStatsSub = "scorers";
    syncChampTabButtons(isCareer, isCupActiveNow);

    reconcileActiveChampTeamName();
    const userDiv = isCareer ? (BG.Championship.getUserDivision(champ) || "C") : null;
    if (isCareer && activeChampTab === "cup" && activeCareerDivView !== "CUP") {
      activeCareerDivView = "CUP";
    }
    if (isCareer && (!activeCareerDivView || !["A", "B", "C", "CUP", "ALL"].includes(activeCareerDivView))) {
      activeCareerDivView = userDiv || "A";
    }
    const nextMatch = BG.Championship.getNextUserMatch(champ);
    const userSusp = BG.Championship.getSuspendedPlayersForTeam(champ, champ.userTeam);

    const divIcon = (k) => (k === "A" ? "🏆" : k === "B" ? "🥈" : "🥉");
    const divPillHtml = (k) => (k ? `<span class="career-div-pill div-${k}">${divIcon(k)} Liga ${k}</span>` : "");

    const headerEl = el("gameChampHeader");
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const userStanding = BG.Championship.getTeamStandingSummary ? BG.Championship.getTeamStandingSummary(champ, champ.userTeam) : null;
    const userForm = BG.Championship.getTeamRecentForm ? BG.Championship.getTeamRecentForm(champ, champ.userTeam, 5) : [];
    const customMeta = (window.StandaloneApp && typeof window.StandaloneApp.getCustomClubMeta === "function")
      ? window.StandaloneApp.getCustomClubMeta(champ.userTeam)
      : null;

    if (headerEl) {
      let simBtn = "";
      let phaseLabel = tr("Torneo Finalizado");
      if (isCareer) {
        const totalR = (champ.divisions.A && champ.divisions.A.rounds ? champ.divisions.A.rounds.length : 22);
        const legTag = Number(champ.legs) === 1 ? "" : (champ.currentRoundIndex < totalR / 2 ? ` (${tr("Ida")})` : ` (${tr("Vuelta")})`);
        if (isCupActiveNow) {
          const cupRd = champ.nationalCup.rounds[champ.nationalCup.activeRoundIdx];
          phaseLabel = `🏅 ${tr("Copa Nacional")} • ${cupRd ? tr(cupRd.label) : tr("Eliminatoria")}`;
        } else {
          phaseLabel = champ.phase === "season_end"
            ? `${tr("Fin de Temporada")} ${champ.seasonNumber || 1}`
            : `${tr("Temp.")} ${champ.seasonNumber || 1} • ${tr("Fecha")} ${champ.currentRoundIndex + 1}/${totalR}${legTag}`;
        }
      } else if (champ.phase === "groups") {
        phaseLabel = `${tr("Grupos")} (${tr("Fecha")} ${champ.currentRoundIndex + 1})`;
      } else if (champ.phase === "league") {
        phaseLabel = `${tr("Liga")} (${tr("Fecha")} ${champ.currentRoundIndex + 1}/${champ.leagueRounds.length})`;
      } else if (champ.phase === "knockout") {
        phaseLabel = tr("Playoffs Eliminatorios");
      }

      // Bloque 1: Identidad + Progreso hacia el siguiente nivel
      const cs = champ.careerStats || {};
      const userCrest = getBadgeUrl(champ.userTeam);
      const crestHtml = userCrest ? `<img src="${escapeHtml(userCrest)}" alt="">` : "🛡️";
      const curLvl = customMeta ? Math.round(Number(customMeta.nivel) || 60) : (typeof window.getTeamRating === "function" ? window.getTeamRating(champ.userTeam) : 74);
      const clubPot = customMeta ? Math.max(curLvl, Math.round(Number(customMeta.potencial) || 91)) : Math.min(99, curLvl + 5);
      const nextLvl = Math.min(clubPot, curLvl + 1);
      const curPe = customMeta ? (Number(customMeta.trainingPoints) || 0) : 0;
      const lvlPct = curLvl >= clubPot
        ? 100
        : (customMeta && Number.isFinite(Number(customMeta.exactNivel)))
          ? Math.max(8, Math.min(96, Math.round((Number(customMeta.exactNivel) - (curLvl - 0.5)) * 100)))
          : Math.max(8, Math.min(100, Math.round(((curLvl - 50) / Math.max(1, clubPot - 50)) * 100)));
      const suspBadge = userSusp.length > 0
        ? `<div class="chv2-susp">⛔ ${escapeHtml(tr("Sancionados"))}: ${userSusp.map((s) => `${escapeHtml(s.player)} (${s.remaining}f)`).join(", ")}</div>`
        : "";
      const careerBadges = isCareer
        ? `<div class="chv2-trophies">
            <span class="champ-stat-pill is-gold">🏆 A: <strong>${cs.titlesA || 0}</strong></span>
            <span class="champ-stat-pill is-amber">🏅 ${escapeHtml(tr("Copa"))}: <strong>${cs.titlesCup || 0}</strong></span>
            <span class="champ-stat-pill is-up">▲ <strong>${cs.promotions || 0}</strong></span>
            <span class="champ-stat-pill is-down">▼ <strong>${cs.relegations || 0}</strong></span>
          </div>`
        : "";

      const identityBlockHtml = `
        <div class="chv2-block chv2-identity">
          <div class="chv2-id-top">
            <div class="chv2-crest">${crestHtml}</div>
            <div class="chv2-id-text">
              <div class="chv2-id-pills">
                ${isCareer ? divPillHtml(userDiv) : `<span class="career-div-pill div-A">🏆 ${escapeHtml(champ.formatName)}</span>`}
                <span class="home-mode-pill is-gold">OVR ${curLvl}</span>
              </div>
              <div class="chv2-club-name">${escapeHtml(champ.userTeam)}</div>
              <div class="chv2-id-sub">
                <span>🤖 IA Nv.${champ.aiDifficulty}</span>
                <span>•</span>
                <span>⏱️ ${champ.matchDurationMin || 15} min</span>
              </div>
            </div>
          </div>
          <div class="chv2-lvl-prog">
            <div class="chv2-lvl-head">
              <span>${curLvl >= clubPot ? `🏆 ${escapeHtml(tr("Potencial Máximo"))}` : `${escapeHtml(tr("Siguiente nivel"))}: <strong>OVR ${nextLvl}</strong> • ${escapeHtml(tr("Pot."))} ${clubPot}`}</span>
              <span class="chv2-pe-lbl">🏋️ ${curPe} PE</span>
            </div>
            <div class="chv2-lvl-track"><i style="width:${lvlPct}%;"></i></div>
          </div>
          ${careerBadges}
          ${suspBadge}
        </div>`;

      // Bloque 2: Rendimiento + Forma reciente (últimos 5 partidos)
      const curLang = (window.BotonI18n && typeof window.BotonI18n.getLang === "function") ? window.BotonI18n.getLang() : "es";
      const formDots = [];
      for (let i = 0; i < 5; i++) {
        const f = userForm[i];
        if (!f) {
          formDots.push(`<span class="chv2-form-dot is-empty" data-no-i18n="1" title="${escapeHtml(tr("Sin disputar"))}">·</span>`);
        } else {
          const sym = curLang === "en"
            ? (f.res === "W" ? "W" : f.res === "D" ? "D" : "L")
            : (f.res === "W" ? "V" : f.res === "D" ? "E" : "D");
          const penTxt = f.pen ? ` (${f.pen} pen)` : "";
          const tip = `${f.isHome ? tr("Local") : tr("Visitante")} vs ${f.opponent}: ${f.score}${penTxt}`;
          formDots.push(`<span class="chv2-form-dot is-${f.res}" data-no-i18n="1" title="${escapeHtml(tip)}">${sym}</span>`);
        }
      }
      const posZoneCls = (() => {
        if (!userStanding) return "";
        if (isCareer && userStanding.divKey === "A" && userStanding.pos === 1) return "is-champ";
        if (isCareer && (userStanding.divKey === "B" || userStanding.divKey === "C") && userStanding.pos <= 3) return "is-promo";
        if (isCareer && (userStanding.divKey === "A" || userStanding.divKey === "B") && userStanding.pos >= 10) return "is-releg";
        return "";
      })();
      const dgStr = userStanding ? (userStanding.dg >= 0 ? `+${userStanding.dg}` : `${userStanding.dg}`) : "—";
      const perfBlockHtml = userStanding
        ? `<div class="chv2-block chv2-perf">
            <div class="chv2-kicker">📊 ${escapeHtml(tr("RENDIMIENTO"))}</div>
            <div class="chv2-kpi-grid">
              <div class="chv2-kpi ${posZoneCls}">
                <span class="chv2-kpi-val">${userStanding.pos}°</span>
                <span class="chv2-kpi-lbl">${escapeHtml(tr("Posición"))}</span>
              </div>
              <div class="chv2-kpi is-pts">
                <span class="chv2-kpi-val">${userStanding.pts}</span>
                <span class="chv2-kpi-lbl">${escapeHtml(tr("Pts"))}</span>
              </div>
              <div class="chv2-kpi">
                <span class="chv2-kpi-val is-sm">${userStanding.g}-${userStanding.e}-${userStanding.p}</span>
                <span class="chv2-kpi-lbl">${escapeHtml(tr("G-E-P"))}</span>
              </div>
              <div class="chv2-kpi">
                <span class="chv2-kpi-val is-sm ${userStanding.dg > 0 ? "is-pos" : userStanding.dg < 0 ? "is-neg" : ""}">${dgStr}</span>
                <span class="chv2-kpi-lbl">${escapeHtml(tr("DG"))}</span>
              </div>
            </div>
            <div class="chv2-form-row">
              <span class="chv2-form-lbl">${escapeHtml(tr("Forma reciente"))}</span>
              <div class="chv2-form-dots">${formDots.join("")}</div>
            </div>
          </div>`
        : `<div class="chv2-block chv2-perf">
            <div class="chv2-kicker">📊 ${escapeHtml(tr("RENDIMIENTO"))}</div>
            <div class="chv2-ko-summary">
              <strong>${escapeHtml(phaseLabel)}</strong>
              <span>${escapeHtml(champ.formatName)}</span>
            </div>
            <div class="chv2-form-row">
              <span class="chv2-form-lbl">${escapeHtml(tr("Forma reciente"))}</span>
              <div class="chv2-form-dots">${formDots.join("")}</div>
            </div>
          </div>`;

      // Bloque 3: Próximo Desafío (Protagonista)
      let nextBlockHtml = "";
      if (isCareer && champ.phase === "season_end") {
        const nextSeasonNum = (champ.seasonNumber || 1) + 1;
        nextBlockHtml = `
          <div class="chv2-block chv2-next is-season-end">
            <div class="chv2-next-head"><span>🏁 ${escapeHtml(tr("Fin de Temporada"))} ${champ.seasonNumber || 1}</span></div>
            <div class="chv2-next-state-msg">🚀 ${escapeHtml(tr("Preparado para la siguiente campaña"))}</div>
            <button type="button" id="btnChampStartSeason" class="btn btn-glossy-green chv2-play-btn chv2-season-btn" onclick="BotonGame.UI.startNextCareerSeason()">
              ▶ ${escapeHtml(tr("Comenzar Temporada"))} ${nextSeasonNum}
            </button>
          </div>`;
      } else if (champ.phase === "finished") {
        const won = champ.champion === champ.userTeam;
        nextBlockHtml = `
          <div class="chv2-block chv2-next is-finished">
            <div class="chv2-next-head"><span>🏆 ${escapeHtml(tr("TORNEO FINALIZADO"))}</span></div>
            <div class="chv2-next-state-msg">${won ? "🎉 ¡" + escapeHtml(tr("CAMPEÓN")) + "!" : escapeHtml(champ.champion || "-")}</div>
          </div>`;
      } else if (nextMatch) {
        const isUserHome = nextMatch.home === champ.userTeam;
        const hCrest = getBadgeUrl(nextMatch.home);
        const aCrest = getBadgeUrl(nextMatch.away);
        const hLvl = typeof window.getTeamRating === "function" ? window.getTeamRating(nextMatch.home) : null;
        const aLvl = typeof window.getTeamRating === "function" ? window.getTeamRating(nextMatch.away) : null;
        const hSt = BG.Championship.getTeamStandingSummary ? BG.Championship.getTeamStandingSummary(champ, nextMatch.home) : null;
        const aSt = BG.Championship.getTeamStandingSummary ? BG.Championship.getTeamStandingSummary(champ, nextMatch.away) : null;
        const compLabel = nextMatch.isCup ? `🏅 ${nextMatch.cupStage || tr("Copa Nacional")}` : `📅 ${nextMatch.stage || phaseLabel}`;
        const playVerb = nextMatch.isCup ? tr("JUGAR COPA") : tr("JUGAR PARTIDO");

        nextBlockHtml = `
          <div class="chv2-block chv2-next${nextMatch.isCup ? " is-cup" : ""}">
            <div class="chv2-next-head">
              <span class="chv2-next-comp">${escapeHtml(tr(compLabel))}</span>
              <span class="chv2-venue-pill ${isUserHome ? "is-home" : "is-away"}">${isUserHome ? `🏠 ${escapeHtml(tr("Local"))}` : `✈️ ${escapeHtml(tr("Visitante"))}`}</span>
            </div>
            <div class="chv2-matchup">
              <div class="chv2-team${isUserHome ? " is-user" : ""}">
                <div class="chv2-tcrest">${hCrest ? `<img src="${escapeHtml(hCrest)}" alt="">` : "🛡️"}</div>
                <div class="chv2-tname" title="${escapeHtml(nextMatch.home)}">${escapeHtml(nextMatch.home)}</div>
                <div class="chv2-tmeta">${hSt ? `<span>${hSt.pos}°</span>` : ""}${hLvl ? `<span>Nv.${hLvl}</span>` : ""}</div>
              </div>
              <div class="chv2-vs">VS</div>
              <div class="chv2-team${!isUserHome ? " is-user" : ""}">
                <div class="chv2-tcrest">${aCrest ? `<img src="${escapeHtml(aCrest)}" alt="">` : "🛡️"}</div>
                <div class="chv2-tname" title="${escapeHtml(nextMatch.away)}">${escapeHtml(nextMatch.away)}</div>
                <div class="chv2-tmeta">${aSt ? `<span>${aSt.pos}°</span>` : ""}${aLvl ? `<span>Nv.${aLvl}</span>` : ""}</div>
              </div>
            </div>
            <button type="button" id="btnChampPlayNext" class="btn btn-glossy-green chv2-play-btn" onclick="BotonGame.UI.playNextChampionshipMatch()">
              ▶ ${escapeHtml(playVerb)}
            </button>
          </div>`;
        if (isCareer) {
          simBtn = `<button type="button" class="btn btn-outline btn-xs chv2-util-btn" title="Simular esta fecha completa sin jugar en vivo" onclick="BotonGame.UI.simulateChampionshipRound()">⏭️ ${escapeHtml(tr("Simular Fecha"))}</button>`;
        }
      } else {
        nextBlockHtml = `
          <div class="chv2-block chv2-next">
            <div class="chv2-next-head"><span>📅 ${escapeHtml(phaseLabel)}</span></div>
            <div class="chv2-next-state-msg">${escapeHtml(tr("Sin partido pendiente en esta ronda"))}</div>
            <button type="button" id="btnChampPlayNext" class="btn btn-primary chv2-play-btn" onclick="BotonGame.UI.simulateChampionshipRound()">
              ⏭️ ${escapeHtml(tr("Simular Fecha Restante"))}
            </button>
          </div>`;
      }

      headerEl.innerHTML = `
        <div class="chv2-grid">
          ${identityBlockHtml}
          ${nextBlockHtml}
          ${perfBlockHtml}
        </div>
        <div class="chv2-util-bar">
          <div class="chv2-util-left">
            <button type="button" class="btn btn-outline btn-xs chv2-util-btn" onclick="BotonGame.UI.openLineupModal('champActive')">👥 ${escapeHtml(tr("Elegir 11 inicial"))}</button>
            ${customMeta ? `<button type="button" class="btn btn-xs chv2-util-btn chv2-train-btn${customMeta.trainingPoints >= 3 ? " has-pe" : ""}" onclick="StandaloneApp.openClubEditorFor('${escapeJs(champ.userTeam)}')">🏋️ ${escapeHtml(tr("Entrenar"))} (${customMeta.trainingPoints} PE)</button>` : ""}
            ${simBtn}
          </div>
          <button type="button" class="btn btn-outline btn-xs chv2-util-btn is-danger" onclick="BotonGame.UI.resetChampionship()">🗑️ ${escapeHtml(tr("Nuevo Torneo"))}</button>
        </div>
      `;
    }

    // Navegación de Competiciones (estilo visual de tarjetas + sub-tabs limpios)
    const navEl = el("gameChampNav");
    if (navEl) {
      if (isCareer) {
        const curKey = activeCareerDivView || userDiv || "A";
        const compCards = [
          { key: "A", icon: "🏆", label: "Liga A" },
          { key: "B", icon: "🥈", label: "Liga B" },
          { key: "C", icon: "🥉", label: "Liga C" },
          { key: "CUP", icon: "🏅", label: "Copa Nacional", badge: isCupActiveNow ? tr("En juego") : "", badgeCls: "is-live" },
          { key: "ALL", icon: "📊", label: "Todas" },
        ].map((c) => {
          const isAct = curKey === c.key;
          const isCurrentDiv = c.key === userDiv;
          const badgeHtml = isCurrentDiv
            ? `<span class="comp-card-pill is-current">${escapeHtml(tr("Actual"))}</span>`
            : (c.badge ? `<span class="comp-card-pill ${c.badgeCls}">${escapeHtml(c.badge)}</span>` : "");
          return `<button type="button" class="champ-comp-card${isAct ? " is-active" : ""}" onclick="BotonGame.UI.selectCareerComp('${c.key}')">
            <span class="comp-card-icon">${c.icon}</span>
            <span class="comp-card-name">${escapeHtml(tr(c.label))}</span>
            ${badgeHtml}
          </button>`;
        }).join("");

        let ctxTitle = "";
        let ctxRule = "";
        let showYourDiv = false;
        if (curKey === "CUP") {
          ctxTitle = `${tr("Copa Nacional")} · ${tr("Eliminación Directa")}`;
          ctxRule = tr("36 clubes (A + B + C) • Alargue y penales");
        } else if (curKey === "ALL") {
          ctxTitle = `${tr("Todas")} · ${tr("Las 3 Ligas")}`;
          ctxRule = tr("Liga A · Liga B · Liga C");
        } else {
          const dLabel = curKey === "A" ? "Primera División" : curKey === "B" ? "Segunda División" : "Tercera División";
          ctxTitle = `Liga ${curKey} · ${tr(dLabel)}`;
          showYourDiv = curKey === userDiv;
          ctxRule = curKey === "A"
            ? tr("1° Campeón • 10°–12° descienden a Liga B")
            : curKey === "B"
              ? tr("1°–3° ascienden a Liga A • 10°–12° descienden a Liga C")
              : tr("1°–3° ascienden a Liga B");
        }

        const primaryTabId = curKey === "CUP" ? "cup" : "standings";
        const primaryTabLbl = curKey === "CUP" ? tr("Llave / Cuadro") : tr("Tablas");
        const subTabs = [
          { id: primaryTabId, lbl: primaryTabLbl },
          { id: "matches", lbl: tr("Partidos") },
          { id: "stats", lbl: tr("Estadísticas") },
        ].map((t) => `<button type="button" class="champ-sub-tab${activeChampTab === t.id ? " is-active" : ""}" onclick="BotonGame.UI.setChampTab('${t.id}')">${escapeHtml(t.lbl)}</button>`).join("");

        navEl.innerHTML = `
          <div class="champ-comp-kicker">${escapeHtml(tr("COMPETICIONES"))}</div>
          <div class="champ-comp-cards">${compCards}</div>
          <div class="champ-comp-divider"></div>
          <div class="champ-comp-header">
            <div class="champ-comp-title-row">
              <strong class="champ-comp-title">${escapeHtml(ctxTitle)}</strong>
              ${showYourDiv ? `<span class="comp-your-div-pill">${escapeHtml(tr("Tu división"))}</span>` : ""}
            </div>
            <span class="champ-comp-rule">${escapeHtml(ctxRule)}</span>
          </div>
          <div class="champ-sub-tabs">${subTabs}</div>
        `;
      } else {
        const subTabs = [
          { id: "standings", lbl: champ.kind === "cup" ? tr("Llave / Cuadro") : tr("Tablas / Llaves") },
          { id: "matches", lbl: tr("Partidos") },
          { id: "stats", lbl: tr("Estadísticas") },
        ].map((t) => `<button type="button" class="champ-sub-tab${activeChampTab === t.id ? " is-active" : ""}" onclick="BotonGame.UI.setChampTab('${t.id}')">${escapeHtml(t.lbl)}</button>`).join("");
        navEl.innerHTML = `
          <div class="champ-comp-header">
            <strong class="champ-comp-title">🏆 ${escapeHtml(champ.formatName)}</strong>
            <span class="champ-comp-rule">${escapeHtml(phaseLabel)}</span>
          </div>
          <div class="champ-sub-tabs">${subTabs}</div>
        `;
      }
    }

    const bodyEl = el("gameChampBody");
    if (!bodyEl) return;

    const renderTeamCellHtml = (teamName) => {
      const bUrl = getBadgeUrl(teamName);
      const isU = teamName === champ.userTeam;
      return `<div class="ct-team-cell">
        ${bUrl ? `<img class="ct-crest" src="${escapeHtml(bUrl)}" alt="">` : `<span class="ct-crest-ph">🛡️</span>`}
        <span class="ct-team-name">${escapeHtml(teamName)}</span>
        ${getClubOvrPillHtml(teamName)}
        ${isU ? `<span class="ct-user-star" title="${escapeHtml(tr("Tu Club"))}">★</span>` : ""}
      </div>`;
    };

    const renderCareerDivisionTable = (divKey) => {
      const div = champ.divisions[divKey];
      if (!div) return "";
      const rows = BG.Championship.getDivisionTable(champ, divKey);
      const posZoneCls = (pos) => {
        if (divKey === "A") {
          if (pos === 1) return "is-champ";
          if (pos >= 10) return "is-releg";
          return "";
        }
        if (divKey === "B") {
          if (pos === 1) return "is-champ";
          if (pos <= 3) return "is-promo";
          if (pos >= 10) return "is-releg";
          return "";
        }
        if (pos === 1) return "is-champ";
        if (pos <= 3) return "is-promo";
        return "";
      };
      const zoneLabel = (pos) => {
        if (divKey === "A") {
          if (pos === 1) return `<span class="ct-zone-pill is-champ">🏆 ${escapeHtml(tr("Campeón"))}</span>`;
          if (pos >= 10) return `<span class="ct-zone-pill is-releg">▼ ${escapeHtml(tr("Desciende a B"))}</span>`;
          return `<span class="ct-zone-pill is-stay">${escapeHtml(tr("Permanencia"))}</span>`;
        }
        if (divKey === "B") {
          if (pos === 1) return `<span class="ct-zone-pill is-promo">🏆▲ ${escapeHtml(tr("Asciende a A"))}</span>`;
          if (pos <= 3) return `<span class="ct-zone-pill is-promo">▲ ${escapeHtml(tr("Asciende a A"))}</span>`;
          if (pos >= 10) return `<span class="ct-zone-pill is-releg">▼ ${escapeHtml(tr("Desciende a C"))}</span>`;
          return `<span class="ct-zone-pill is-stay">${escapeHtml(tr("Permanencia"))}</span>`;
        }
        if (pos === 1) return `<span class="ct-zone-pill is-promo">🏆▲ ${escapeHtml(tr("Asciende a B"))}</span>`;
        if (pos <= 3) return `<span class="ct-zone-pill is-promo">▲ ${escapeHtml(tr("Asciende a B"))}</span>`;
        return `<span class="ct-zone-pill is-stay">${escapeHtml(tr("Permanencia"))}</span>`;
      };
      const rowCls = (r, idx) => {
        const pos = idx + 1;
        const cls = [];
        if (r.team === champ.userTeam) cls.push("champ-row-user");
        if (divKey === "A" && pos === 1) cls.push("champ-row-champ");
        else if ((divKey === "B" || divKey === "C") && pos <= 3) cls.push("champ-row-promo");
        else if ((divKey === "A" || divKey === "B") && pos >= 10) cls.push("champ-row-releg");
        return cls.join(" ");
      };

      const showInnerHeader = activeCareerDivView === "ALL";
      const headerHtml = showInnerHeader
        ? `<div class="champ-div-inline-head">
            <div style="display:flex;align-items:center;gap:0.45rem;">
              ${divPillHtml(divKey)}
              <strong style="font-size:0.88rem;color:#f8fafc;">${escapeHtml(tr(divKey === "A" ? "Primera División" : divKey === "B" ? "Segunda División" : "Tercera División"))}</strong>
              ${divKey === userDiv ? `<span class="comp-your-div-pill">${escapeHtml(tr("Tu división"))}</span>` : ""}
            </div>
          </div>`
        : "";

      return `<div class="card champ-pro-table-card">
        ${headerHtml}
        <table class="champ-table is-pro">
          <thead><tr><th class="ct-col-pos">#</th><th class="ct-col-team">${escapeHtml(tr("Equipo"))}</th><th>PJ</th><th>PG</th><th>PE</th><th>PP</th><th>GF</th><th>GC</th><th>DG</th><th class="ct-col-pts">PTS</th><th>${escapeHtml(tr("Zona"))}</th></tr></thead>
          <tbody>
            ${rows.map((r, i) => `<tr class="${rowCls(r, i)}">
              <td class="ct-col-pos"><span class="ct-pos-badge ${posZoneCls(i + 1)}">${i + 1}</span></td>
              <td class="ct-col-team">${renderTeamCellHtml(r.team)}</td>
              <td>${r.pj}</td><td>${r.g}</td><td>${r.e}</td><td>${r.p}</td>
              <td>${r.gf}</td><td>${r.gc}</td>
              <td><span class="ct-dg ${r.dg > 0 ? "is-pos" : r.dg < 0 ? "is-neg" : ""}">${r.dg >= 0 ? "+" + r.dg : r.dg}</span></td>
              <td class="ct-col-pts"><span class="ct-pts-pill">${r.pts}</span></td>
              <td style="white-space:nowrap;">${zoneLabel(i + 1)}</td>
            </tr>`).join("")}
          </tbody>
        </table>
      </div>`;
    };

    const renderSeasonEndBanner = () => {
      if (!isCareer || champ.phase !== "season_end" || !champ.lastSeasonSummary) return "";
      const s = champ.lastSeasonSummary;
      const userWonA = s.userOutcome === "champion_a";
      let outcomeHeadline = `Finalizaste ${s.userPos}° en Liga ${s.userDivision} (${s.userPts} pts) — Mantuviste la categoría.`;
      if (userWonA) outcomeHeadline = `🎉🏆 ¡SOS CAMPEÓN DE LA LIGA A! Conquistaste el premio mayor en la Temporada ${s.season} (${s.userPts} pts).`;
      else if (s.userOutcome === "champion_b_promoted" || s.userOutcome === "champion_c_promoted") {
        outcomeHeadline = `🏆🔺 ¡CAMPEÓN DE LIGA ${s.userDivision} Y ASCENSO A LIGA ${s.userNextDivision}! (${s.userPts} pts)`;
      } else if (s.userOutcome === "promoted") {
        outcomeHeadline = `🔺 ¡ASCENDISTE A LIGA ${s.userNextDivision}! Terminaste ${s.userPos}° en Liga ${s.userDivision} (${s.userPts} pts).`;
      } else if (s.userOutcome === "relegated") {
        outcomeHeadline = `🔻 Descendiste a Liga ${s.userNextDivision} tras finalizar ${s.userPos}° en Liga ${s.userDivision} (${s.userPts} pts). ¡A volver más fuerte!`;
      }

      return `<div class="career-season-banner">
        <div>
          <div style="font-size:1.02rem;font-weight:900;color:#facc15;">🏁 Fin de Temporada ${s.season} — Campeón Liga A: ${escapeHtml(s.championA || "-")}${s.cupChampion ? ` • 🏅 Copa Nacional: ${escapeHtml(s.cupChampion)}` : ""}</div>
          <div style="font-size:0.86rem;color:#f8fafc;margin-top:0.25rem;font-weight:700;">${outcomeHeadline}</div>
        </div>
        <div class="career-moves-grid">
          <div class="career-move-box">
            <div style="font-weight:800;color:#34d399;margin-bottom:0.2rem;">🔺 Ascienden a Liga A (desde B)</div>
            <div>${s.promotedToA.map((t) => escapeHtml(t)).join(" • ")}</div>
          </div>
          <div class="career-move-box">
            <div style="font-weight:800;color:#f87171;margin-bottom:0.2rem;">🔻 Descienden a Liga B (desde A)</div>
            <div>${s.relegatedToB.map((t) => escapeHtml(t)).join(" • ")}</div>
          </div>
          <div class="career-move-box">
            <div style="font-weight:800;color:#34d399;margin-bottom:0.2rem;">🔺 Ascienden a Liga B (desde C)</div>
            <div>${s.promotedToB.map((t) => escapeHtml(t)).join(" • ")}</div>
          </div>
          <div class="career-move-box">
            <div style="font-weight:800;color:#f87171;margin-bottom:0.2rem;">🔻 Descienden a Liga C (desde B)</div>
            <div>${s.relegatedToC.map((t) => escapeHtml(t)).join(" • ")}</div>
          </div>
        </div>
      </div>`;
    };

    const renderCareerHistoryView = (scope) => {
      const divScope = ["A", "B", "C"].includes(scope) ? scope : null;
      const cs = champ.careerStats || {};
      const hist = Array.isArray(champ.seasonHistory) ? champ.seasonHistory : [];

      const outcomeBadge = (row) => {
        if (row.inProgress) return `<span style="color:#38bdf8;font-weight:700;">⏳ En curso</span>`;
        if (row.outcome === "champion_a") return `<span style="color:#facc15;font-weight:800;">🏆 Campeón Liga A</span>`;
        if (row.outcome === "champion_b_promoted" || row.outcome === "champion_c_promoted") return `<span style="color:#34d399;font-weight:800;">🏆🔺 Campeón y Ascenso</span>`;
        if (row.outcome === "promoted") return `<span style="color:#34d399;font-weight:700;">🔺 Ascenso a ${row.nextDivision}</span>`;
        if (row.outcome === "relegated") return `<span style="color:#f87171;font-weight:700;">🔻 Descenso a ${row.nextDivision}</span>`;
        return `<span style="color:#94a3b8;">✅ Permanencia</span>`;
      };

      if (divScope) {
        const divTitleKey = divScope === "A" ? "titlesA" : divScope === "B" ? "titlesB" : "titlesC";
        const evo = BG.Championship.getUserCareerEvolution ? BG.Championship.getUserCareerEvolution(champ, divScope) : null;
        const winners = BG.Championship.getCareerLeagueWinners ? BG.Championship.getCareerLeagueWinners(champ, divScope) : [];
        const myScorers = BG.Championship.getCareerAllTimeScorers
          ? BG.Championship.getCareerAllTimeScorers(champ, 30, champ.userTeam, divScope)
          : [];
        const allTimeSc = BG.Championship.getCareerAllTimeScorers
          ? BG.Championship.getCareerAllTimeScorers(champ, 25, null, divScope)
          : [];
        const tot = evo ? evo.totals : { pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, pts: 0 };
        const evoRows = evo ? evo.seasons : [];

        const cards = `<div class="career-trophy-strip">
          <div class="career-trophy-card"><div class="career-trophy-val">${champ.seasonNumber || 1}</div><div class="career-trophy-lbl">${escapeHtml(tr("Temporada Actual"))}</div></div>
          <div class="career-trophy-card" style="border-color:rgba(250,204,21,0.5);"><div class="career-trophy-val" style="color:#facc15;">${divIcon(divScope)} ${cs[divTitleKey] || 0}</div><div class="career-trophy-lbl">${escapeHtml(tr(`Títulos Liga ${divScope}`))}</div></div>
          <div class="career-trophy-card"><div class="career-trophy-val" style="color:#cbd5e1;">${evoRows.length}</div><div class="career-trophy-lbl">${escapeHtml(tr(`Temporadas en Liga ${divScope}`))}</div></div>
          <div class="career-trophy-card"><div class="career-trophy-val" style="color:#38bdf8;">${tot.g}-${tot.e}-${tot.p}</div><div class="career-trophy-lbl">${escapeHtml(tr(`Récord Liga ${divScope}`))} (${tot.pj} PJ • ${evo ? evo.effPct : 0}%)</div></div>
          <div class="career-trophy-card"><div class="career-trophy-val" style="color:#e2e8f0;">${tot.gf}:${tot.gc}</div><div class="career-trophy-lbl">Goles Favor / Contra</div></div>
          <div class="career-trophy-card"><div class="career-trophy-val" style="color:#fde047;font-size:1.1rem;">${escapeHtml(evo ? evo.bestLabel : "—")}</div><div class="career-trophy-lbl">Mejor Puesto</div></div>
        </div>`;

        const subNav = `<div style="display:flex;gap:0.4rem;flex-wrap:wrap;margin-bottom:0.75rem;">
          <button type="button" class="btn btn-xs ${activeCareerHistSub === "evolution" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setCareerHistSub('evolution')">📈 ${escapeHtml(tr("Mi Evolución y Mis Goleadores"))}</button>
          <button type="button" class="btn btn-xs ${activeCareerHistSub === "winners" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setCareerHistSub('winners')">🏆 ${escapeHtml(tr(`Campeones Liga ${divScope}`))} (${hist.length})</button>
          <button type="button" class="btn btn-xs ${activeCareerHistSub === "scorers" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setCareerHistSub('scorers')">⚽ ${escapeHtml(tr(`Goleadores Históricos Liga ${divScope}`))} (${allTimeSc.length})</button>
        </div>`;

        let subHtml = "";
        if (activeCareerHistSub === "winners") {
          const palmaresCard = winners.length === 0
            ? `<div class="text-muted" style="padding:0.75rem;">${escapeHtml(tr("Todavía no hay campeones registrados en esta liga."))}</div>`
            : `<div class="card" style="padding:0.75rem;overflow-x:auto;margin-bottom:0.75rem;">
                <div style="font-weight:800;font-size:0.86rem;color:#facc15;margin-bottom:0.45rem;">${divIcon(divScope)} ${escapeHtml(tr(`Palmarés de Liga ${divScope}`))}</div>
                <table class="champ-table">
                  <thead><tr><th>#</th><th>Club</th><th>${divIcon(divScope)} ${escapeHtml(tr(`Títulos Liga ${divScope}`))}</th></tr></thead>
                  <tbody>
                    ${winners.map((w, i) => `<tr class="${w.team === champ.userTeam ? "champ-row-user" : ""}">
                      <td>${i + 1}</td>
                      <td style="text-align:left;">${escapeHtml(w.team)}${getClubOvrPillHtml(w.team)}${w.team === champ.userTeam ? " ⭐" : ""}</td>
                      <td style="color:#facc15;font-weight:800;">${w.titles}</td>
                    </tr>`).join("")}
                  </tbody>
                </table>
              </div>`;

          const champField = divScope === "A" ? "championA" : divScope === "B" ? "championB" : "championC";
          const scField = divScope === "A" ? "topScorerA" : divScope === "B" ? "topScorerB" : "topScorerC";
          const histTable = hist.length === 0
            ? ""
            : `<div class="card" style="padding:0.75rem;overflow-x:auto;">
                <div style="font-weight:800;font-size:0.86rem;color:#38bdf8;margin-bottom:0.45rem;">📜 ${escapeHtml(tr(`Campeones de Liga ${divScope} por Temporada`))}</div>
                <table class="champ-table">
                  <thead><tr><th>Temp.</th><th>${divIcon(divScope)} ${escapeHtml(tr("Campeón"))}</th>${divScope === "A" ? `<th>${escapeHtml(tr("Subcampeón"))}</th>` : ""}<th>⚽ ${escapeHtml(tr("Goleador"))}</th></tr></thead>
                  <tbody>
                    ${hist.map((h) => {
                      const chName = h[champField] || "—";
                      const sc = h[scField] || null;
                      return `<tr>
                        <td><strong>T${h.season}</strong></td>
                        <td style="font-weight:700;color:${chName === champ.userTeam ? "#facc15" : "#f8fafc"};">${escapeHtml(chName)}</td>
                        ${divScope === "A" ? `<td style="color:#cbd5e1;">${escapeHtml(h.runnerUpA || "—")}</td>` : ""}
                        <td>${sc ? `${escapeHtml(sc.player)} (${sc.goals})` : "—"}</td>
                      </tr>`;
                    }).join("")}
                  </tbody>
                </table>
              </div>`;
          subHtml = palmaresCard + histTable;
        } else if (activeCareerHistSub === "scorers") {
          const archiveNote = hist.length > 0 && !(cs.allTimeScorersByScope)
            ? `<div class="text-muted" style="font-size:0.72rem;margin-top:0.45rem;">${escapeHtml(tr("El desglose histórico por división se archiva desde esta temporada."))}</div>`
            : "";
          subHtml = allTimeSc.length === 0
            ? `<div class="text-muted" style="padding:0.75rem;">${escapeHtml(tr("Todavía no hay goleadores históricos registrados en esta competición."))}</div>${archiveNote}`
            : `<div class="card" style="padding:0.75rem;overflow-x:auto;">
                <div style="font-weight:800;font-size:0.86rem;color:#38bdf8;margin-bottom:0.45rem;">⚽ ${escapeHtml(tr(`Goleadores Históricos Liga ${divScope}`))}</div>
                <table class="champ-table">
                  <thead><tr><th>#</th><th>Jugador</th><th>Club</th><th>Esta Temp.</th><th>Total</th></tr></thead>
                  <tbody>${allTimeSc.map((s, i) => `<tr class="${s.team === champ.userTeam ? "champ-row-user" : ""}">
                    <td>${i + 1}</td>
                    <td style="text-align:left;">${escapeHtml(s.player)}</td>
                    <td style="text-align:left;">${escapeHtml(s.team)}${s.team === champ.userTeam ? " ⭐" : ""}</td>
                    <td style="color:#94a3b8;">${s.seasonGoals || 0}</td>
                    <td><strong style="color:#34d399;">⚽ ${s.goals}</strong></td>
                  </tr>`).join("")}</tbody>
                </table>
                ${archiveNote}
              </div>`;
        } else {
          if (evoRows.length === 0) {
            subHtml = `<div class="card" style="padding:0.85rem;font-size:0.82rem;color:#cbd5e1;">${escapeHtml(tr(`Tu club todavía no disputó temporadas en Liga ${divScope}.`))}</div>`;
          } else {
            const evoTable = `<div class="card" style="padding:0.75rem;overflow-x:auto;margin-bottom:0.75rem;">
              <div style="font-weight:800;font-size:0.86rem;color:#38bdf8;margin-bottom:0.45rem;">📈 Evolución de ${escapeHtml(champ.userTeam)} (Liga ${divScope})</div>
              <table class="champ-table">
                <thead><tr><th>Temp.</th><th>Pos.</th><th>PJ</th><th>G-E-P</th><th>GF-GC</th><th>Pts</th><th>Resultado</th></tr></thead>
                <tbody>
                  ${evoRows.map((row) => `<tr class="${row.inProgress ? "champ-row-user" : ""}">
                    <td><strong>T${row.season}</strong></td>
                    <td><strong>${row.pos ? row.pos + "°" : "—"}</strong></td>
                    <td>${row.record.pj}</td>
                    <td>${row.record.g}-${row.record.e}-${row.record.p}</td>
                    <td>${row.record.gf}-${row.record.gc}</td>
                    <td><strong>${row.record.pts}</strong></td>
                    <td style="font-size:0.72rem;white-space:nowrap;">${outcomeBadge(row)}</td>
                  </tr>`).join("")}
                </tbody>
              </table>
            </div>`;
            const myScTable = myScorers.length === 0
              ? `<div class="card" style="padding:0.75rem;"><div style="font-weight:800;font-size:0.86rem;color:#facc15;margin-bottom:0.25rem;">⚽ Goleadores Acumulados de ${escapeHtml(champ.userTeam)} (Liga ${divScope})</div><div class="text-muted" style="font-size:0.8rem;">Tus jugadores aparecerán aquí apenas anoten su primer gol en esta liga.</div></div>`
              : `<div class="card" style="padding:0.75rem;overflow-x:auto;">
                  <div style="font-weight:800;font-size:0.86rem;color:#facc15;margin-bottom:0.45rem;">⚽ Goleadores Acumulados de ${escapeHtml(champ.userTeam)} (Liga ${divScope})</div>
                  <table class="champ-table">
                    <thead><tr><th>#</th><th>Jugador</th><th>Temp. Actual</th><th>Total</th></tr></thead>
                    <tbody>${myScorers.map((s, i) => `<tr class="${i === 0 ? "champ-row-champ" : ""}">
                      <td>${i + 1}</td>
                      <td style="text-align:left;font-weight:${i === 0 ? "800" : "600"};">${escapeHtml(s.player)}${i === 0 ? " 👑" : ""}</td>
                      <td style="color:#94a3b8;">${s.seasonGoals || 0}</td>
                      <td><strong style="color:#facc15;">⚽ ${s.goals}</strong></td>
                    </tr>`).join("")}</tbody>
                  </table>
                </div>`;
            subHtml = evoTable + myScTable;
          }
        }
        return cards + subNav + subHtml;
      }

      const evo = BG.Championship.getUserCareerEvolution ? BG.Championship.getUserCareerEvolution(champ, null) : null;
      const winners = BG.Championship.getCareerLeagueWinners ? BG.Championship.getCareerLeagueWinners(champ, null) : [];
      const myScorers = BG.Championship.getCareerAllTimeScorers
        ? BG.Championship.getCareerAllTimeScorers(champ, 30, champ.userTeam, "ALL")
        : [];
      const allTimeSc = BG.Championship.getCareerAllTimeScorers
        ? BG.Championship.getCareerAllTimeScorers(champ, 25, null, "ALL")
        : [];

      const tot = evo ? evo.totals : { pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, pts: 0 };
      const cards = `<div class="career-trophy-strip">
        <div class="career-trophy-card"><div class="career-trophy-val">${champ.seasonNumber || 1}</div><div class="career-trophy-lbl">Temporada Actual</div></div>
        <div class="career-trophy-card" style="border-color:rgba(250,204,21,0.5);"><div class="career-trophy-val" style="color:#facc15;">🏆 ${cs.titlesA || 0}</div><div class="career-trophy-lbl">Títulos Liga A</div></div>
        <div class="career-trophy-card" style="border-color:rgba(253,224,71,0.45);"><div class="career-trophy-val" style="color:#fde047;">🏅 ${cs.titlesCup || 0}</div><div class="career-trophy-lbl">Copas Nacionales</div></div>
        <div class="career-trophy-card"><div class="career-trophy-val" style="color:#34d399;">🔺 ${cs.promotions || 0} / <span style="color:#f87171;">🔻 ${cs.relegations || 0}</span></div><div class="career-trophy-lbl">Ascensos / Descensos</div></div>
        <div class="career-trophy-card"><div class="career-trophy-val" style="color:#38bdf8;">${tot.g}-${tot.e}-${tot.p}</div><div class="career-trophy-lbl">Historial (${tot.pj} PJ • ${evo ? evo.effPct : 0}%)</div></div>
        <div class="career-trophy-card"><div class="career-trophy-val" style="color:#e2e8f0;">${tot.gf}:${tot.gc}</div><div class="career-trophy-lbl">Goles Favor / Contra</div></div>
        <div class="career-trophy-card"><div class="career-trophy-val" style="color:#fde047;font-size:1.1rem;">${escapeHtml(evo ? evo.bestLabel : "—")}</div><div class="career-trophy-lbl">Mejor Puesto</div></div>
      </div>`;

      const subNav = `<div style="display:flex;gap:0.4rem;flex-wrap:wrap;margin-bottom:0.75rem;">
        <button type="button" class="btn btn-xs ${activeCareerHistSub === "evolution" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setCareerHistSub('evolution')">📈 Mi Evolución y Mis Goleadores</button>
        <button type="button" class="btn btn-xs ${activeCareerHistSub === "winners" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setCareerHistSub('winners')">🏆 Ganadores por Liga (${hist.length})</button>
        <button type="button" class="btn btn-xs ${activeCareerHistSub === "scorers" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setCareerHistSub('scorers')">⚽ Goleadores Históricos (${allTimeSc.length})</button>
      </div>`;

      let subHtml = "";
      if (activeCareerHistSub === "winners") {
        const palmaresCard = winners.length === 0
          ? `<div class="text-muted" style="padding:0.75rem;">Todavía no terminó ninguna temporada. Al completar la Fecha 22 verás aquí el palmarés de todos los clubes campeones de Liga A, B y C.</div>`
          : `<div class="card" style="padding:0.75rem;overflow-x:auto;margin-bottom:0.75rem;">
              <div style="font-weight:800;font-size:0.86rem;color:#facc15;margin-bottom:0.45rem;">🏆 Palmarés Histórico de Clubes (Ligas y Copa Nacional)</div>
              <table class="champ-table">
                <thead><tr><th>#</th><th>Club</th><th>🏆 Liga A</th><th>🏅 Copa</th><th>🥈 Liga B</th><th>🥉 Liga C</th><th>Total</th></tr></thead>
                <tbody>
                  ${winners.map((w, i) => `<tr class="${w.team === champ.userTeam ? "champ-row-user" : ""}">
                    <td>${i + 1}</td>
                    <td style="text-align:left;">${escapeHtml(w.team)}${getClubOvrPillHtml(w.team)}${w.team === champ.userTeam ? " ⭐" : ""}</td>
                    <td style="color:#facc15;font-weight:800;">${w.A || "—"}</td>
                    <td style="color:#fde047;font-weight:800;">${w.cup || "—"}</td>
                    <td style="color:#7dd3fc;font-weight:700;">${w.B || "—"}</td>
                    <td style="color:#fdba74;font-weight:700;">${w.C || "—"}</td>
                    <td><strong>${w.total}</strong></td>
                  </tr>`).join("")}
                </tbody>
              </table>
            </div>`;

        const histTable = hist.length === 0
          ? ""
          : `<div class="card" style="padding:0.75rem;overflow-x:auto;">
              <div style="font-weight:800;font-size:0.86rem;color:#38bdf8;margin-bottom:0.45rem;">📜 Campeones Temporada a Temporada</div>
              <table class="champ-table">
                <thead><tr><th>Temp.</th><th>🏆 Liga A</th><th>🏅 Copa Nacional</th><th>🥈 Liga B</th><th>🥉 Liga C</th><th>⚽ Goleador</th></tr></thead>
                <tbody>
                  ${hist.map((h) => `<tr>
                    <td><strong>T${h.season}</strong></td>
                    <td style="font-weight:700;color:${h.championA === champ.userTeam ? "#facc15" : "#f8fafc"};">${escapeHtml(h.championA || "-")}</td>
                    <td style="font-weight:700;color:${h.cupChampion === champ.userTeam ? "#fde047" : "#e2e8f0"};">${escapeHtml(h.cupChampion || "—")}</td>
                    <td style="color:${h.championB === champ.userTeam ? "#38bdf8" : "#cbd5e1"};">${escapeHtml(h.championB || "-")}</td>
                    <td style="color:${h.championC === champ.userTeam ? "#38bdf8" : "#cbd5e1"};">${escapeHtml(h.championC || "-")}</td>
                    <td>${h.topScorer ? `${escapeHtml(h.topScorer.player)} (${h.topScorer.goals})` : "—"}</td>
                  </tr>`).join("")}
                </tbody>
              </table>
            </div>`;
        subHtml = palmaresCard + histTable;
      } else if (activeCareerHistSub === "scorers") {
        subHtml = allTimeSc.length === 0
          ? `<div class="text-muted" style="padding:0.75rem;">Todavía no se convirtieron goles en esta carrera.</div>`
          : `<div class="card" style="padding:0.75rem;overflow-x:auto;">
              <div style="font-weight:800;font-size:0.86rem;color:#38bdf8;margin-bottom:0.45rem;">⚽ Goleadores Históricos de la Carrera (Liga + Copa Nacional)</div>
              <table class="champ-table">
                <thead><tr><th>#</th><th>Jugador</th><th>Club</th><th>Esta Temp.</th><th>Total Carrera</th></tr></thead>
                <tbody>${allTimeSc.map((s, i) => `<tr class="${s.team === champ.userTeam ? "champ-row-user" : ""}">
                  <td>${i + 1}</td>
                  <td style="text-align:left;">${escapeHtml(s.player)}</td>
                  <td style="text-align:left;">${escapeHtml(s.team)}${s.team === champ.userTeam ? " ⭐" : ""}</td>
                  <td style="color:#94a3b8;">${s.seasonGoals || 0}</td>
                  <td><strong style="color:#34d399;">⚽ ${s.goals}</strong></td>
                </tr>`).join("")}</tbody>
              </table>
            </div>`;
      } else {
        // 'evolution': Evolución de mi equipo temporada a temporada + Goleadores acumulados de mi club
        const evoRows = evo ? evo.seasons : [];
        const evoTable = `<div class="card" style="padding:0.75rem;overflow-x:auto;margin-bottom:0.75rem;">
          <div style="font-weight:800;font-size:0.86rem;color:#38bdf8;margin-bottom:0.45rem;">📈 Evolución de ${escapeHtml(champ.userTeam)} por Temporada</div>
          <table class="champ-table">
            <thead><tr><th>Temp.</th><th>División</th><th>Pos.</th><th>PJ</th><th>G-E-P</th><th>GF-GC</th><th>Pts</th><th>Resultado</th></tr></thead>
            <tbody>
              ${evoRows.map((row) => `<tr class="${row.inProgress ? "champ-row-user" : ""}">
                <td><strong>T${row.season}</strong></td>
                <td>${divPillHtml(row.division)}</td>
                <td><strong>${row.pos ? row.pos + "°" : "—"}</strong></td>
                <td>${row.record.pj}</td>
                <td>${row.record.g}-${row.record.e}-${row.record.p}</td>
                <td>${row.record.gf}-${row.record.gc}</td>
                <td><strong>${row.record.pts}</strong></td>
                <td style="font-size:0.72rem;white-space:nowrap;">${outcomeBadge(row)}</td>
              </tr>`).join("")}
            </tbody>
          </table>
        </div>`;

        const myScTable = myScorers.length === 0
          ? `<div class="card" style="padding:0.75rem;"><div style="font-weight:800;font-size:0.86rem;color:#facc15;margin-bottom:0.25rem;">⚽ Goleadores Acumulados de ${escapeHtml(champ.userTeam)}</div><div class="text-muted" style="font-size:0.8rem;">Tus jugadores aparecerán aquí apenas anoten su primer gol en la carrera.</div></div>`
          : `<div class="card" style="padding:0.75rem;overflow-x:auto;">
              <div style="font-weight:800;font-size:0.86rem;color:#facc15;margin-bottom:0.45rem;">⚽ Goleadores Acumulados de ${escapeHtml(champ.userTeam)}</div>
              <table class="champ-table">
                <thead><tr><th>#</th><th>Jugador</th><th>Temp. Actual</th><th>Total Carrera</th></tr></thead>
                <tbody>${myScorers.map((s, i) => `<tr class="${i === 0 ? "champ-row-champ" : ""}">
                  <td>${i + 1}</td>
                  <td style="text-align:left;font-weight:${i === 0 ? "800" : "600"};">${escapeHtml(s.player)}${i === 0 ? " 👑" : ""}</td>
                  <td style="color:#94a3b8;">${s.seasonGoals || 0}</td>
                  <td><strong style="color:#facc15;">⚽ ${s.goals}</strong></td>
                </tr>`).join("")}</tbody>
              </table>
            </div>`;
        subHtml = evoTable + myScTable;
      }

      return cards + subNav + subHtml;
    };

    const renderNationalCupView = () => {
      const cup = champ.nationalCup;
      if (!cup) return `<div class="text-muted" style="padding:0.75rem;">Copa Nacional no iniciada.</div>`;
      const sched = BG.Championship.getCupScheduleForChamp
        ? BG.Championship.getCupScheduleForChamp(champ)
        : (BG.Championship.CUP_SCHEDULE || []);
      const nextSched = cup.nextCupIdx < sched.length ? sched[cup.nextCupIdx] : null;
      const firstCupRoundAfter = (sched[0] && sched[0].afterLeagueRound) || 3;
      const statusHtml = cup.champion
        ? `<div style="font-size:0.96rem;font-weight:900;color:#facc15;">🏆 ¡CAMPEÓN DE COPA NACIONAL (T${cup.season || champ.seasonNumber}): ${escapeHtml(cup.champion)}!${cup.runnerUp ? ` <span style="color:#cbd5e1;font-weight:600;font-size:0.8rem;">(Subcampeón: ${escapeHtml(cup.runnerUp)})</span>` : ""}</div>`
        : isCupActiveNow
          ? `<div style="font-size:0.92rem;font-weight:800;color:#fde047;">⚡ Ronda en curso: ${escapeHtml((cup.rounds[cup.activeRoundIdx] && cup.rounds[cup.activeRoundIdx].label) || "")} — Eliminación directa (Alargue + Penales)</div>`
          : `<div style="font-size:0.88rem;font-weight:700;color:#e2e8f0;">⏳ Próxima ronda: <strong style="color:#38bdf8;">${escapeHtml(nextSched ? nextSched.label : "Finalizada")}</strong> (se juega tras la Fecha ${nextSched ? nextSched.afterLeagueRound : 21} de Liga)</div>`;

      const userStatus = cup.champion === champ.userTeam
        ? `<span style="color:#facc15;font-weight:800;">🎉 ¡Ganaste la Copa Nacional!</span>`
        : cup.userEliminated
          ? `<span style="color:#f87171;font-weight:700;">Tu club quedó eliminado esta temporada (la copa sigue disputándose).</span>`
          : `<span style="color:#34d399;font-weight:700;">✅ ${escapeHtml(champ.userTeam)} sigue en carrera por el trofeo.</span>`;

      const banner = `<div class="cup-banner-card">
        <div style="font-weight:900;font-size:0.98rem;color:#f8fafc;margin-bottom:0.2rem;">🏅 Copa Nacional — 36 Clubes (A + B + C • Eliminación Directa)</div>
        ${statusHtml}
        <div style="font-size:0.76rem;color:#94a3b8;margin-top:0.25rem;">Sorteo abierto desde 16avos: ¡un club de Liga C puede eliminar a un gigante de Liga A! • ${userStatus}</div>
      </div>`;

      const roundsList = (cup.rounds || []).filter(Boolean);
      if (roundsList.length === 0) {
        return banner + `<div class="card" style="padding:0.85rem;font-size:0.82rem;color:#cbd5e1;">
          La <strong>Ronda Preliminar</strong> (8 clubes de Liga C → 4 clasificados a 16avos) se sortea automáticamente al completar la <strong>Fecha ${firstCupRoundAfter}</strong> de liga.
        </div>`;
      }

      const divTag = (d) => (d ? `<span class="cup-div-tag div-${d}">${d}</span>` : "");
      const bracketHtml = `<div class="champ-bracket">` + roundsList.map((rd) => `
        <div class="champ-bracket-col">
          <div class="champ-bracket-title">🏅 ${escapeHtml(rd.label)}</div>
          ${(rd.matches || []).map((m) => {
            const isU = m.home === champ.userTeam || m.away === champ.userTeam;
            const pTag = m.penHome !== null ? ` (${m.penHome}-${m.penAway} pen)` : "";
            return `<div class="champ-match-card ${isU ? "is-user" : ""}">
              <div style="display:flex;justify-content:space-between;gap:0.3rem;${m.winner === m.home ? "font-weight:800;color:#34d399;" : ""}">
                <span>${escapeHtml(m.home)}${divTag(m.homeDiv)}</span><strong>${m.played ? m.homeScore : "-"}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;gap:0.3rem;margin-top:0.2rem;${m.winner === m.away ? "font-weight:800;color:#34d399;" : ""}">
                <span>${escapeHtml(m.away)}${divTag(m.awayDiv)}</span><strong>${m.played ? m.awayScore : "-"}</strong>
              </div>
              ${pTag ? `<div style="font-size:0.7rem;color:#facc15;text-align:right;margin-top:0.15rem;">Penales${pTag}</div>` : ""}
            </div>`;
          }).join("")}
        </div>`).join("") + `</div>`;

      return banner + bracketHtml;
    };

    if (activeChampTab === "standings") {
      if (isCareer) {
        const curV = activeCareerDivView || userDiv || "A";
        const contentHtml = curV === "CUP"
          ? renderNationalCupView()
          : curV === "ALL"
            ? renderCareerDivisionTable("A") + renderCareerDivisionTable("B") + renderCareerDivisionTable("C")
            : renderCareerDivisionTable(curV);
        bodyEl.innerHTML = renderSeasonEndBanner() + contentHtml;
      } else if (champ.kind === "worldcup") {
        let html = "";
        if (champ.knockoutRounds && champ.knockoutRounds.length > 0) {
          html += `<h4 style="margin:0 0 0.5rem 0;color:#facc15;">🏆 Fase Eliminatoria</h4>` + renderKnockoutBracketHtml(champ);
          html += `<h4 style="margin:1rem 0 0.5rem 0;color:#cbd5e1;">📋 Tablas de Grupos</h4>`;
        }
        html += `<div class="champ-groups-grid">` + champ.groups.map((g) => {
          const rows = BG.Championship.computeGroupTable(g.teams, g.matches);
          return `<div class="card champ-pro-table-card">
            <div style="font-weight:800;font-size:0.86rem;color:#38bdf8;margin-bottom:0.4rem;">${escapeHtml(g.name)}</div>
            <table class="champ-table is-pro">
              <thead><tr><th class="ct-col-pos">#</th><th class="ct-col-team">${escapeHtml(tr("Equipo"))}</th><th>PJ</th><th>PG</th><th>PE</th><th>PP</th><th>DG</th><th class="ct-col-pts">PTS</th></tr></thead>
              <tbody>
                ${rows.map((r, i) => `<tr class="${r.team === champ.userTeam ? "champ-row-user" : ""} ${i < 2 ? "champ-row-promo" : ""}">
                  <td class="ct-col-pos"><span class="ct-pos-badge ${i < 2 ? "is-promo" : ""}">${i + 1}</span></td>
                  <td class="ct-col-team">${renderTeamCellHtml(r.team)}</td>
                  <td>${r.pj}</td><td>${r.g}</td><td>${r.e}</td><td>${r.p}</td>
                  <td><span class="ct-dg ${r.dg > 0 ? "is-pos" : r.dg < 0 ? "is-neg" : ""}">${r.dg >= 0 ? "+" + r.dg : r.dg}</span></td>
                  <td class="ct-col-pts"><span class="ct-pts-pill">${r.pts}</span></td>
                </tr>`).join("")}
              </tbody>
            </table>
          </div>`;
        }).join("") + `</div>`;
        bodyEl.innerHTML = html;
      } else if (champ.kind === "league") {
        const allM = champ.leagueRounds.flatMap((r) => r.matches);
        const rows = BG.Championship.computeGroupTable(champ.teams, allM);
        bodyEl.innerHTML = `<div class="card champ-pro-table-card">
          <table class="champ-table is-pro">
            <thead><tr><th class="ct-col-pos">#</th><th class="ct-col-team">${escapeHtml(tr("Equipo"))}</th><th>PJ</th><th>PG</th><th>PE</th><th>PP</th><th>GF</th><th>GC</th><th>DG</th><th class="ct-col-pts">PTS</th><th>${escapeHtml(tr("Zona"))}</th></tr></thead>
            <tbody>
              ${rows.map((r, i) => `<tr class="${r.team === champ.userTeam ? "champ-row-user" : ""} ${i === 0 ? "champ-row-champ" : ""}">
                <td class="ct-col-pos"><span class="ct-pos-badge ${i === 0 ? "is-champ" : ""}">${i + 1}</span></td>
                <td class="ct-col-team">${renderTeamCellHtml(r.team)}</td>
                <td>${r.pj}</td><td>${r.g}</td><td>${r.e}</td><td>${r.p}</td><td>${r.gf}</td><td>${r.gc}</td>
                <td><span class="ct-dg ${r.dg > 0 ? "is-pos" : r.dg < 0 ? "is-neg" : ""}">${r.dg >= 0 ? "+" + r.dg : r.dg}</span></td>
                <td class="ct-col-pts"><span class="ct-pts-pill">${r.pts}</span></td>
                <td style="white-space:nowrap;">${i === 0 ? `<span class="ct-zone-pill is-champ">🏆 ${escapeHtml(tr("Campeón"))}</span>` : `<span class="ct-zone-pill is-stay">—</span>`}</td>
              </tr>`).join("")}
            </tbody>
          </table>
        </div>`;
      } else {
        bodyEl.innerHTML = renderKnockoutBracketHtml(champ);
      }
    } else if (activeChampTab === "cup" && isCareer) {
      bodyEl.innerHTML = renderNationalCupView();
    } else if (activeChampTab === "matches") {
      const subSwitch = `<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.7rem;">
        <div class="champ-inline-seg">
          <button type="button" class="btn btn-xs ${activeChampMatchesSub === "round" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setChampMatchesSub('round')">📅 ${escapeHtml(tr("Fecha Actual"))}</button>
          <button type="button" class="btn btn-xs ${activeChampMatchesSub === "upcoming" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setChampMatchesSub('upcoming')">🗓️ ${escapeHtml(tr("Próximos Partidos"))}</button>
          <button type="button" class="btn btn-xs ${activeChampMatchesSub === "results" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setChampMatchesSub('results')">📜 ${escapeHtml(tr("Resultados"))}</button>
        </div>
      </div>`;

      if (activeChampMatchesSub === "round") {
        const curScope = isCareer ? (activeCareerDivView || userDiv || "A") : "ALL";
        let shownMatches = [];
        let emptyRoundHtml = "";
        let roundHeaderHtml = "";
        if (isCareer && curScope === "CUP") {
          const cup = champ.nationalCup;
          const rounds = (cup && Array.isArray(cup.rounds)) ? cup.rounds.filter(Boolean) : [];
          if (rounds.length === 0) {
            const sched = BG.Championship.getCupScheduleForChamp
              ? BG.Championship.getCupScheduleForChamp(champ)
              : (BG.Championship.CUP_SCHEDULE || []);
            const firstCupRoundAfter = (sched[0] && sched[0].afterLeagueRound) || 3;
            emptyRoundHtml = `<div class="card" style="padding:0.85rem;font-size:0.82rem;color:#cbd5e1;">${escapeHtml(tr("La Copa Nacional aún no disputó partidos esta temporada."))} (Fecha ${firstCupRoundAfter})</div>`;
          } else {
            const activeRd = (cup.activeRoundIdx >= 0 && cup.rounds[cup.activeRoundIdx])
              ? cup.rounds[cup.activeRoundIdx]
              : rounds[rounds.length - 1];
            shownMatches = (activeRd && Array.isArray(activeRd.matches)) ? activeRd.matches : [];
            if (activeRd && activeRd.label) {
              roundHeaderHtml = `<div style="font-weight:800;font-size:0.84rem;color:#fde047;margin-bottom:0.5rem;">🏅 ${escapeHtml(tr(activeRd.label))}</div>`;
            }
          }
        } else if (isCareer && ["A", "B", "C"].includes(curScope)) {
          const div = champ.divisions && champ.divisions[curScope];
          const rd = div && div.rounds ? div.rounds[champ.currentRoundIndex] : null;
          if (rd && Array.isArray(rd.matches)) {
            shownMatches = rd.matches;
          } else {
            shownMatches = BG.Championship.getActiveRoundMatches(champ).filter((m) => m.division === curScope);
          }
          if (shownMatches.length === 0) {
            emptyRoundHtml = renderSeasonEndBanner() + `<div class="text-muted" style="padding:0.75rem;">Temporada ${champ.seasonNumber || 1} finalizada. Pulsá "Comenzar Temporada ${(champ.seasonNumber || 1) + 1}" para seguir.</div>`;
          }
        } else {
          const matches = BG.Championship.getActiveRoundMatches(champ);
          if (matches.length === 0) {
            emptyRoundHtml = renderSeasonEndBanner() + `<div class="text-muted" style="padding:0.75rem;">${isCareer ? `Temporada ${champ.seasonNumber || 1} finalizada. Pulsá "Comenzar Temporada ${(champ.seasonNumber || 1) + 1}" para seguir.` : "El campeonato finalizó."}</div>`;
          } else {
            shownMatches = matches;
          }
        }

        if (shownMatches.length === 0) {
          bodyEl.innerHTML = subSwitch + emptyRoundHtml;
        } else {
          bodyEl.innerHTML = subSwitch + roundHeaderHtml + `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:0.55rem;">` +
            shownMatches.map((m) => {
              const isU = m.home === champ.userTeam || m.away === champ.userTeam;
              const scoreStr = m.played
                ? `<strong>${m.homeScore} - ${m.awayScore}</strong>${m.penHome !== null ? ` <small style="color:#facc15;">(${m.penHome}-${m.penAway} pen)</small>` : ""}`
                : `<span style="color:#94a3b8;">vs</span>`;
              return `<div class="champ-match-card ${isU ? "is-user" : ""}">
                <div style="font-size:0.7rem;color:#94a3b8;margin-bottom:0.2rem;">${escapeHtml(m.stage)}</div>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;">
                  <span style="${m.home === champ.userTeam ? "color:#38bdf8;font-weight:800;" : ""}">${escapeHtml(m.home)}</span>
                  <span>${scoreStr}</span>
                  <span style="text-align:right;${m.away === champ.userTeam ? "color:#38bdf8;font-weight:800;" : ""}">${escapeHtml(m.away)}</span>
                </div>
              </div>`;
            }).join("") + `</div>`;
        }
      } else if (activeChampMatchesSub === "upcoming") {
        const curScope = isCareer ? (activeCareerDivView || userDiv || "A") : "ALL";
        const sections = BG.Championship.getUpcomingRoundsSchedule ? BG.Championship.getUpcomingRoundsSchedule(champ) : [];
        const scopedSections = isCareer
          ? sections
              .filter((sec) => {
                if (curScope === "CUP") return String(sec.key || "").startsWith("cup_");
                if (["A", "B", "C"].includes(curScope)) return !String(sec.key || "").startsWith("cup_");
                return true;
              })
              .map((sec) => ({
                ...sec,
                matches: ["A", "B", "C"].includes(curScope)
                  ? sec.matches.filter((m) => m.division === curScope)
                  : sec.matches,
              }))
              .filter((sec) => sec.matches.length > 0)
          : sections;
        const filteredSections = scopedSections
          .map((sec) => ({
            ...sec,
            matches: champResultsFilter === "mine"
              ? sec.matches.filter((m) => m.home === champ.userTeam || m.away === champ.userTeam)
              : sec.matches,
          }))
          .filter((sec) => sec.matches.length > 0);
        const totalPending = filteredSections.reduce((a, s) => a + s.matches.length, 0);

        const filterBar = `
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.75rem;">
            <div style="display:flex;gap:0.4rem;">
              <button type="button" class="btn btn-xs ${champResultsFilter === "all" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setChampResultsFilter('all')">📋 ${escapeHtml(tr("Todos los partidos"))}</button>
              <button type="button" class="btn btn-xs ${champResultsFilter === "mine" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setChampResultsFilter('mine')">⭐ ${escapeHtml(tr("Solo"))} ${escapeHtml(champ.userTeam)}</button>
            </div>
            <span style="font-size:0.75rem;color:#94a3b8;">${totalPending} ${escapeHtml(tr("partido(s) pendiente(s)"))}</span>
          </div>`;

        let cupSchedHtml = "";
        if (isCareer && curScope === "CUP" && champ.nationalCup) {
          const sched = BG.Championship.getCupScheduleForChamp
            ? BG.Championship.getCupScheduleForChamp(champ)
            : (BG.Championship.CUP_SCHEDULE || []);
          const nextIdx = Number(champ.nationalCup.nextCupIdx) || 0;
          const futureCupRounds = sched.filter((s) => s.idx >= nextIdx && !(champ.nationalCup.rounds && champ.nationalCup.rounds[s.idx]));
          if (futureCupRounds.length > 0) {
            cupSchedHtml = `<div class="card" style="padding:0.75rem 0.9rem;margin-top:0.75rem;font-size:0.8rem;color:#cbd5e1;">
              <div style="font-weight:800;color:#fde047;margin-bottom:0.35rem;">🏅 ${escapeHtml(tr("Rondas futuras de Copa Nacional (sorteo al finalizar cada fecha):"))}</div>
              <div style="display:flex;flex-wrap:wrap;gap:0.45rem;">
                ${futureCupRounds.map((s) => `<span class="home-mode-pill">${escapeHtml(tr(s.label))} • ${escapeHtml(tr("Tras Fecha"))} ${s.afterLeagueRound}</span>`).join("")}
              </div>
            </div>`;
          }
        }

        if (filteredSections.length === 0) {
          bodyEl.innerHTML = subSwitch + filterBar + (cupSchedHtml || `<div class="text-muted" style="padding:0.75rem;">${escapeHtml(tr("No quedan partidos pendientes en este torneo."))}</div>`);
        } else {
          bodyEl.innerHTML = subSwitch + filterBar + filteredSections.map((sec) => `
            <div style="margin-bottom:0.85rem;">
              <div style="font-weight:800;font-size:0.82rem;color:#facc15;margin-bottom:0.38rem;border-bottom:1px solid rgba(148,163,184,0.2);padding-bottom:0.2rem;display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
                <span>${escapeHtml(sec.label)}</span>
                <span class="text-muted" style="font-weight:600;">(${sec.matches.length})</span>
                ${sec.isCurrent ? `<span class="home-mode-pill is-green" style="font-size:0.62rem;">⚡ ${escapeHtml(tr("Actual"))}</span>` : ""}
              </div>
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:0.5rem;">
                ${sec.matches.map((m) => {
                  const isU = m.home === champ.userTeam || m.away === champ.userTeam;
                  return `<div class="champ-match-card ${isU ? "is-user" : ""}">
                    <div style="font-size:0.69rem;color:#94a3b8;margin-bottom:0.18rem;">${escapeHtml(m.stage)}</div>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;">
                      <span style="${m.home === champ.userTeam ? "color:#38bdf8;font-weight:800;" : ""}">${escapeHtml(m.home)}</span>
                      <span style="color:#64748b;font-weight:700;font-size:0.76rem;">vs</span>
                      <span style="text-align:right;${m.away === champ.userTeam ? "color:#38bdf8;font-weight:800;" : ""}">${escapeHtml(m.away)}</span>
                    </div>
                  </div>`;
                }).join("")}
              </div>
            </div>
          `).join("") + cupSchedHtml;
        }
      } else {
        const curScope = isCareer ? (activeCareerDivView || userDiv || "A") : "ALL";
        const sections = BG.Championship.getPlayedRoundsHistory ? BG.Championship.getPlayedRoundsHistory(champ) : [];
        const scopedSections = isCareer
          ? sections
              .filter((sec) => {
                if (curScope === "CUP") return String(sec.key || "").startsWith("cup_");
                if (["A", "B", "C"].includes(curScope)) return !String(sec.key || "").startsWith("cup_");
                return true;
              })
              .map((sec) => ({
                ...sec,
                matches: ["A", "B", "C"].includes(curScope)
                  ? sec.matches.filter((m) => m.division === curScope)
                  : sec.matches,
              }))
              .filter((sec) => sec.matches.length > 0)
          : sections;
        const filteredSections = scopedSections
          .map((sec) => ({
            ...sec,
            matches: champResultsFilter === "mine"
              ? sec.matches.filter((m) => m.home === champ.userTeam || m.away === champ.userTeam)
              : sec.matches,
          }))
          .filter((sec) => sec.matches.length > 0);

        const filterBar = `
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.75rem;">
            <div style="display:flex;gap:0.4rem;">
              <button type="button" class="btn btn-xs ${champResultsFilter === "all" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setChampResultsFilter('all')">📋 Todos los partidos</button>
              <button type="button" class="btn btn-xs ${champResultsFilter === "mine" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setChampResultsFilter('mine')">⭐ Solo ${escapeHtml(champ.userTeam)}</button>
            </div>
            <span style="font-size:0.75rem;color:#94a3b8;">${filteredSections.reduce((a, s) => a + s.matches.length, 0)} partido(s) jugado(s)</span>
          </div>`;

        if (filteredSections.length === 0) {
          bodyEl.innerHTML = subSwitch + filterBar + `<div class="text-muted" style="padding:0.75rem;">Todavía no hay resultados pasados registrados en este campeonato.</div>`;
        } else {
          const renderMatchEvents = (m) => {
            const evs = Array.isArray(m.events) ? m.events : [];
            const goals = evs.filter((e) => e.type === "goal");
            const reds = evs.filter((e) => e.type === "red");
            if (goals.length === 0 && reds.length === 0) return "";
            const parts = [];
            if (goals.length > 0) {
              parts.push(`⚽ ${goals.map((g) => `${escapeHtml(g.playerName || "Jug")} (${escapeHtml((g.teamName || "").slice(0, 10))})`).join(", ")}`);
            }
            if (reds.length > 0) {
              parts.push(`🟥 ${reds.map((r) => `${escapeHtml(r.playerName || "Jug")} (${escapeHtml((r.teamName || "").slice(0, 10))})`).join(", ")}`);
            }
            return `<div style="font-size:0.69rem;color:#94a3b8;margin-top:0.3rem;padding-top:0.25rem;border-top:1px solid rgba(148,163,184,0.14);line-height:1.35;">${parts.join(" • ")}</div>`;
          };

          const sectionsHtml = filteredSections
            .map((sec) => {
              const cardsHtml = sec.matches
                .map((m) => {
                  const isU = m.home === champ.userTeam || m.away === champ.userTeam;
                  let userOutcomePill = "";
                  if (isU) {
                    const userHome = m.home === champ.userTeam;
                    const uG = userHome ? m.homeScore : m.awayScore;
                    const rG = userHome ? m.awayScore : m.homeScore;
                    const wonPen = m.penHome !== null && m.winner === champ.userTeam;
                    const lostPen = m.penHome !== null && m.winner && m.winner !== champ.userTeam;
                    if (uG > rG || wonPen) {
                      userOutcomePill = `<span style="font-size:0.66rem;font-weight:800;color:#34d399;background:rgba(16,185,129,0.16);padding:0.08rem 0.4rem;border-radius:999px;">🟢 Victoria</span>`;
                    } else if (uG < rG || lostPen) {
                      userOutcomePill = `<span style="font-size:0.66rem;font-weight:800;color:#f87171;background:rgba(239,68,68,0.16);padding:0.08rem 0.4rem;border-radius:999px;">🔴 Derrota</span>`;
                    } else {
                      userOutcomePill = `<span style="font-size:0.66rem;font-weight:800;color:#fbbf24;background:rgba(251,191,36,0.16);padding:0.08rem 0.4rem;border-radius:999px;">🟡 Empate</span>`;
                    }
                  }
                  const scoreStr = `<strong>${m.homeScore} - ${m.awayScore}</strong>${m.penHome !== null ? ` <small style="color:#facc15;">(${m.penHome}-${m.penAway} pen)</small>` : ""}`;
                  return `<div class="champ-match-card ${isU ? "is-user" : ""}">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:0.35rem;margin-bottom:0.2rem;">
                      <span style="font-size:0.7rem;color:#94a3b8;">${escapeHtml(m.stage || m.groupName || sec.label)}</span>
                      ${userOutcomePill}
                    </div>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;">
                      <span style="${m.home === champ.userTeam ? "color:#38bdf8;font-weight:800;" : m.winner === m.home ? "font-weight:700;color:#e2e8f0;" : ""}">${escapeHtml(m.home)}</span>
                      <span style="white-space:nowrap;">${scoreStr}</span>
                      <span style="text-align:right;${m.away === champ.userTeam ? "color:#38bdf8;font-weight:800;" : m.winner === m.away ? "font-weight:700;color:#e2e8f0;" : ""}">${escapeHtml(m.away)}</span>
                    </div>
                    ${renderMatchEvents(m)}
                  </div>`;
                })
                .join("");
              return `<div style="margin-bottom:0.95rem;">
                <div style="font-weight:800;font-size:0.86rem;color:#facc15;margin-bottom:0.45rem;border-bottom:1px solid rgba(148,163,184,0.18);padding-bottom:0.25rem;">
                  ${escapeHtml(sec.label)} <span style="font-weight:600;color:#94a3b8;font-size:0.74rem;">(${sec.matches.length})</span>
                </div>
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:0.55rem;">${cardsHtml}</div>
              </div>`;
            })
            .join("");
          bodyEl.innerHTML = subSwitch + filterBar + sectionsHtml;
        }
      }
    } else if (activeChampTab === "stats") {
      const statsScope = isCareer ? (activeCareerDivView || userDiv || "A") : "ALL";
      const isCupScope = isCareer && statsScope === "CUP";
      const isSingleDivScope = isCareer && ["A", "B", "C"].includes(statsScope);
      const histCount = (champ.seasonHistory || []).length;
      const statsSubBar = `<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.7rem;">
        <div class="champ-inline-seg">
          <button type="button" class="btn btn-xs ${activeChampStatsSub === "scorers" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setChampStatsSub('scorers')">⚽ ${escapeHtml(tr("Goleadores"))}</button>
          <button type="button" class="btn btn-xs ${activeChampStatsSub === "cards" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setChampStatsSub('cards')">🟥 ${escapeHtml(tr("Tarjetas y Sanciones"))}</button>
          ${isCareer ? `<button type="button" class="btn btn-xs ${activeChampStatsSub === "history" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setChampStatsSub('history')">${isCupScope ? `🏆 ${escapeHtml(tr("Historial de Copa"))}` : isSingleDivScope ? `📜 ${escapeHtml(tr(`Historial Liga ${statsScope}`))}` : `📜 ${escapeHtml(tr("Palmarés e Historial"))}`} (${histCount})</button>` : ""}
        </div>
        ${isCareer && statsScope !== "ALL" ? `<span class="text-muted" style="font-size:0.74rem;font-weight:700;">${isCupScope ? `🏅 ${escapeHtml(tr("Copa Nacional"))}` : `${divIcon(statsScope)} Liga ${statsScope}`} · T${champ.seasonNumber || 1}</span>` : ""}
      </div>`;

      const statsTeamFilterBar = `<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.45rem;margin-bottom:0.65rem;">
        <div class="champ-inline-seg">
          <button type="button" class="btn btn-xs ${activeChampStatsTeamFilter === "all" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setChampStatsTeamFilter('all')">📋 ${escapeHtml(tr("Todos"))}</button>
          <button type="button" class="btn btn-xs ${activeChampStatsTeamFilter === "mine" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setChampStatsTeamFilter('mine')">⭐ ${escapeHtml(tr("Solo"))} ${escapeHtml(champ.userTeam)}</button>
        </div>
      </div>`;

      const buildGfReconcileNote = (divKey, playerList) => {
        if (activeChampStatsTeamFilter !== "mine" || !isCareer || divKey !== userDiv) return "";
        const tbl = BG.Championship.getDivisionTable ? BG.Championship.getDivisionTable(champ, divKey) : [];
        const userRow = tbl.find((r) => r.team === champ.userTeam);
        if (!userRow) return "";
        const sumPlayerGoals = (playerList || []).reduce((acc, s) => acc + (s.leagueGoals || 0), 0);
        if (userRow.gf <= sumPlayerGoals) return "";
        const diff = userRow.gf - sumPlayerGoals;
        return `<div class="text-muted" style="font-size:0.73rem;margin-top:0.5rem;">Tabla: ${userRow.gf} GF (${sumPlayerGoals} goles de jugadores + ${diff} en contra / reglamentarios)</div>`;
      };

      const renderCupHistoryView = () => {
        const cs = champ.careerStats || {};
        const hist = Array.isArray(champ.seasonHistory) ? champ.seasonHistory.filter((h) => h.cupChampion) : [];
        const winners = BG.Championship.getCareerLeagueWinners
          ? BG.Championship.getCareerLeagueWinners(champ, "CUP")
          : [];
        const cupAllTimeSc = BG.Championship.getCareerAllTimeScorers
          ? BG.Championship.getCareerAllTimeScorers(champ, 25, null, "CUP")
          : [];
        const strip = `<div class="career-trophy-strip">
          <div class="career-trophy-card" style="border-color:rgba(253,224,71,0.5);"><div class="career-trophy-val" style="color:#fde047;">🏅 ${cs.titlesCup || 0}</div><div class="career-trophy-lbl">${escapeHtml(tr("Títulos de Copa"))}</div></div>
          <div class="career-trophy-card"><div class="career-trophy-val">${hist.length}</div><div class="career-trophy-lbl">${escapeHtml(tr("Temporada Actual"))} (${champ.seasonNumber || 1})</div></div>
        </div>`;
        const cupSubNav = `<div style="display:flex;gap:0.4rem;flex-wrap:wrap;margin-bottom:0.75rem;">
          <button type="button" class="btn btn-xs ${activeCareerHistSub !== "scorers" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setCareerHistSub('winners')">🏅 ${escapeHtml(tr("Campeones de Copa"))} (${hist.length})</button>
          <button type="button" class="btn btn-xs ${activeCareerHistSub === "scorers" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setCareerHistSub('scorers')">⚽ ${escapeHtml(tr("Goleadores Históricos Copa"))} (${cupAllTimeSc.length})</button>
        </div>`;
        if (activeCareerHistSub === "scorers") {
          const archiveNote = hist.length > 0 && !(cs.allTimeScorersByScope)
            ? `<div class="text-muted" style="font-size:0.72rem;margin-top:0.45rem;">${escapeHtml(tr("El desglose histórico por división se archiva desde esta temporada."))}</div>`
            : "";
          return strip + cupSubNav + (cupAllTimeSc.length === 0
            ? `<div class="text-muted" style="padding:0.75rem;">${escapeHtml(tr("Todavía no hay goleadores históricos registrados en esta competición."))}</div>${archiveNote}`
            : `<div class="card" style="padding:0.75rem;overflow-x:auto;">
                <div style="font-weight:800;font-size:0.86rem;color:#fde047;margin-bottom:0.45rem;">⚽ ${escapeHtml(tr("Goleadores Históricos Copa"))}</div>
                <table class="champ-table">
                  <thead><tr><th>#</th><th>Jugador</th><th>Club</th><th>Esta Temp.</th><th>Total</th></tr></thead>
                  <tbody>${cupAllTimeSc.map((s, i) => `<tr class="${s.team === champ.userTeam ? "champ-row-user" : ""}">
                    <td>${i + 1}</td>
                    <td style="text-align:left;">${escapeHtml(s.player)}</td>
                    <td style="text-align:left;">${escapeHtml(s.team)}${s.team === champ.userTeam ? " ⭐" : ""}</td>
                    <td style="color:#94a3b8;">${s.seasonGoals || 0}</td>
                    <td><strong style="color:#facc15;">⚽ ${s.goals}</strong></td>
                  </tr>`).join("")}</tbody>
                </table>
                ${archiveNote}
              </div>`);
        }
        if (hist.length === 0) {
          return strip + cupSubNav + `<div class="card" style="padding:0.85rem;font-size:0.82rem;color:#cbd5e1;">${escapeHtml(tr("Todavía no finalizó ninguna edición de la Copa Nacional."))}</div>`;
        }
        const palmaresCard = winners.length > 0
          ? `<div class="card" style="padding:0.75rem;overflow-x:auto;margin-bottom:0.75rem;">
              <div style="font-weight:800;font-size:0.86rem;color:#fde047;margin-bottom:0.45rem;">🏅 ${escapeHtml(tr("Palmarés de Copa Nacional"))}</div>
              <table class="champ-table">
                <thead><tr><th>#</th><th>Club</th><th>🏅 ${escapeHtml(tr("Títulos de Copa"))}</th></tr></thead>
                <tbody>${winners.map((w, i) => `<tr class="${w.team === champ.userTeam ? "champ-row-user" : ""}">
                  <td>${i + 1}</td>
                  <td style="text-align:left;">${escapeHtml(w.team)}${getClubOvrPillHtml(w.team)}${w.team === champ.userTeam ? " ⭐" : ""}</td>
                  <td style="color:#fde047;font-weight:800;">${w.titles}</td>
                </tr>`).join("")}</tbody>
              </table>
            </div>`
          : "";
        const seasonsCard = `<div class="card" style="padding:0.75rem;overflow-x:auto;">
          <div style="font-weight:800;font-size:0.86rem;color:#38bdf8;margin-bottom:0.45rem;">📜 ${escapeHtml(tr("Campeones de Copa Nacional por Temporada"))}</div>
          <table class="champ-table">
            <thead><tr><th>Temp.</th><th>🏅 ${escapeHtml(tr("Campeón"))}</th><th>${escapeHtml(tr("Subcampeón"))}</th><th>⚽ ${escapeHtml(tr("Goleador"))}</th></tr></thead>
            <tbody>${hist.map((h) => `<tr>
              <td><strong>T${h.season}</strong></td>
              <td style="font-weight:700;color:${h.cupChampion === champ.userTeam ? "#fde047" : "#f8fafc"};">${escapeHtml(h.cupChampion)}</td>
              <td style="color:#cbd5e1;">${escapeHtml(h.cupRunnerUp || "—")}</td>
              <td>${h.topScorerCup ? `${escapeHtml(h.topScorerCup.player)} (${h.topScorerCup.goals})` : "—"}</td>
            </tr>`).join("")}</tbody>
          </table>
        </div>`;
        return strip + cupSubNav + palmaresCard + seasonsCard;
      };

      if (activeChampStatsSub === "history" && isCareer) {
        bodyEl.innerHTML = statsSubBar + (isCupScope ? renderCupHistoryView() : renderCareerHistoryView(statsScope));
      } else if (activeChampStatsSub === "cards") {
        const onlyMine = activeChampStatsTeamFilter === "mine";
        const rawList = BG.Championship.getDisciplineTable(champ, onlyMine ? 999 : 30, statsScope);
        const list = onlyMine ? rawList.filter((c) => c.team === champ.userTeam) : rawList;
        const emptyCardsMsg = isCareer && statsScope !== "ALL"
          ? tr("Sin tarjetas ni expulsiones en esta competición todavía.")
          : tr("Sin tarjetas ni expulsiones registradas todavía.");
        bodyEl.innerHTML = statsSubBar + statsTeamFilterBar + (list.length === 0
          ? `<div class="text-muted" style="padding:0.75rem;">${escapeHtml(emptyCardsMsg)}</div>`
          : `<div class="card" style="padding:0.75rem;overflow-x:auto;"><table class="champ-table">
              <thead><tr><th>Jugador</th><th>Club</th><th>🟨</th><th>🟥</th><th>Fechas Sanción</th><th>Pendientes</th></tr></thead>
              <tbody>${list.map((c) => `<tr class="${c.team === champ.userTeam ? "champ-row-user" : ""}">
                <td style="text-align:left;">${escapeHtml(c.player)}</td><td style="text-align:left;">${escapeHtml(c.team)}</td>
                <td>${c.yellows}</td><td style="color:#f87171;font-weight:700;">${c.reds}</td>
                <td>${c.suspAccum}</td><td>${c.pendingSusp > 0 ? `<span class="badge badge-danger">${c.pendingSusp} fecha(s)</span>` : "—"}</td>
              </tr>`).join("")}</tbody>
            </table></div>`);
      } else if (isCupScope) {
        const onlyMine = activeChampStatsTeamFilter === "mine";
        const rawList = BG.Championship.getTopScorers(champ, onlyMine ? 999 : 30, "cup", null);
        const list = onlyMine ? rawList.filter((s) => s.team === champ.userTeam) : rawList;
        if (list.length === 0) {
          const emptyMsg = onlyMine
            ? tr("Tu club todavía no anotó goles en esta competición esta temporada.")
            : tr("Todavía no se convirtieron goles en la Copa Nacional esta temporada.");
          bodyEl.innerHTML = statsSubBar + statsTeamFilterBar + `<div class="text-muted" style="padding:0.75rem;">${escapeHtml(emptyMsg)}</div>`;
        } else {
          bodyEl.innerHTML = statsSubBar + statsTeamFilterBar + `<div class="card" style="padding:0.75rem;overflow-x:auto;"><table class="champ-table">
              <thead><tr><th>#</th><th>Jugador</th><th>Club</th><th>${escapeHtml(tr("Goles Copa"))}</th></tr></thead>
              <tbody>${list.map((s, i) => `<tr class="${s.team === champ.userTeam ? "champ-row-user" : ""}">
                <td>${i + 1}</td>
                <td style="text-align:left;">${escapeHtml(s.player)}</td>
                <td style="text-align:left;">${escapeHtml(s.team)}</td>
                <td><strong style="color:#facc15;">⚽ ${s.cupGoals || 0}</strong></td>
              </tr>`).join("")}</tbody>
            </table></div>`;
        }
      } else if (isSingleDivScope) {
        const onlyMine = activeChampStatsTeamFilter === "mine";
        const rawList = BG.Championship.getTopScorers(champ, onlyMine ? 999 : 30, "league", statsScope);
        const list = onlyMine ? rawList.filter((s) => s.team === champ.userTeam) : rawList;
        const gfNote = buildGfReconcileNote(statsScope, list);
        if (list.length === 0) {
          const emptyDivKey = onlyMine
            ? "Tu club todavía no anotó goles en esta competición esta temporada."
            : `Todavía no se convirtieron goles en la Liga ${statsScope} esta temporada.`;
          bodyEl.innerHTML = statsSubBar + statsTeamFilterBar + `<div class="text-muted" style="padding:0.75rem;">${escapeHtml(tr(emptyDivKey))}</div>${gfNote}`;
        } else {
          bodyEl.innerHTML = statsSubBar + statsTeamFilterBar + `<div class="card" style="padding:0.75rem;overflow-x:auto;"><table class="champ-table">
              <thead><tr><th>#</th><th>Jugador</th><th>Club</th><th>${escapeHtml(tr(`Goles Liga ${statsScope}`))}</th></tr></thead>
              <tbody>${list.map((s, i) => `<tr class="${s.team === champ.userTeam ? "champ-row-user" : ""}">
                <td>${i + 1}</td>
                <td style="text-align:left;">${escapeHtml(s.player)}</td>
                <td style="text-align:left;">${escapeHtml(s.team)}</td>
                <td><strong style="color:#38bdf8;">⚽ ${s.leagueGoals || 0}</strong></td>
              </tr>`).join("")}</tbody>
            </table>${gfNote}</div>`;
        }
      } else {
        const onlyMine = activeChampStatsTeamFilter === "mine";
        const compFilter = isCareer ? activeChampScorerFilter : "all";
        const rawList = BG.Championship.getTopScorers(champ, onlyMine ? 999 : 30, compFilter, null);
        const filteredByComp = compFilter === "league"
          ? rawList.filter((s) => (s.leagueGoals || 0) > 0)
          : compFilter === "cup"
          ? rawList.filter((s) => (s.cupGoals || 0) > 0)
          : rawList;
        const list = onlyMine ? filteredByComp.filter((s) => s.team === champ.userTeam) : filteredByComp;
        const filterBar = isCareer
          ? `<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.45rem;margin-bottom:0.65rem;">
              <div class="champ-inline-seg">
                <button type="button" class="btn btn-xs ${compFilter === "all" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setChampScorerFilter('all')">🏆 Temporada (Liga + Copa)</button>
                <button type="button" class="btn btn-xs ${compFilter === "league" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setChampScorerFilter('league')">📊 Solo Liga</button>
                <button type="button" class="btn btn-xs ${compFilter === "cup" ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.setChampScorerFilter('cup')">🏅 Solo Copa Nacional</button>
              </div>
              <span class="text-muted" style="font-size:0.74rem;">Temporada ${champ.seasonNumber || 1}</span>
            </div>`
          : "";
        if (list.length === 0) {
          const emptyMsg = onlyMine
            ? tr("Tu club todavía no anotó goles en esta competición esta temporada.")
            : compFilter === "cup"
              ? "Todavía no se convirtieron goles en la Copa Nacional esta temporada."
              : compFilter === "league"
              ? "Todavía no se convirtieron goles en la Liga esta temporada."
              : "Todavía no se convirtieron goles en el campeonato.";
          bodyEl.innerHTML = statsSubBar + statsTeamFilterBar + filterBar + `<div class="text-muted" style="padding:0.75rem;">${emptyMsg}</div>`;
        } else if (isCareer && compFilter === "league") {
          bodyEl.innerHTML = statsSubBar + statsTeamFilterBar + filterBar + `<div class="card" style="padding:0.75rem;overflow-x:auto;"><table class="champ-table">
              <thead><tr><th>#</th><th>Jugador</th><th>Club</th><th>Goles Liga</th></tr></thead>
              <tbody>${list.map((s, i) => `<tr class="${s.team === champ.userTeam ? "champ-row-user" : ""}">
                <td>${i + 1}</td>
                <td style="text-align:left;">${escapeHtml(s.player)}</td>
                <td style="text-align:left;">${escapeHtml(s.team)}</td>
                <td><strong style="color:#38bdf8;">⚽ ${s.leagueGoals || 0}</strong></td>
              </tr>`).join("")}</tbody>
            </table></div>`;
        } else if (isCareer && compFilter === "cup") {
          bodyEl.innerHTML = statsSubBar + statsTeamFilterBar + filterBar + `<div class="card" style="padding:0.75rem;overflow-x:auto;"><table class="champ-table">
              <thead><tr><th>#</th><th>Jugador</th><th>Club</th><th>Goles Copa</th></tr></thead>
              <tbody>${list.map((s, i) => `<tr class="${s.team === champ.userTeam ? "champ-row-user" : ""}">
                <td>${i + 1}</td>
                <td style="text-align:left;">${escapeHtml(s.player)}</td>
                <td style="text-align:left;">${escapeHtml(s.team)}</td>
                <td><strong style="color:#facc15;">⚽ ${s.cupGoals || 0}</strong></td>
              </tr>`).join("")}</tbody>
            </table></div>`;
        } else if (isCareer) {
          bodyEl.innerHTML = statsSubBar + statsTeamFilterBar + filterBar + `<div class="card" style="padding:0.75rem;overflow-x:auto;"><table class="champ-table">
              <thead><tr><th>#</th><th>Jugador</th><th>Club</th><th>Liga</th><th>Copa</th><th>Total</th></tr></thead>
              <tbody>${list.map((s, i) => `<tr class="${s.team === champ.userTeam ? "champ-row-user" : ""}">
                <td>${i + 1}</td>
                <td style="text-align:left;">${escapeHtml(s.player)}</td>
                <td style="text-align:left;">${escapeHtml(s.team)}</td>
                <td style="color:#cbd5e1;">${s.leagueGoals || 0}</td>
                <td style="color:#cbd5e1;">${s.cupGoals || 0}</td>
                <td><strong style="color:#34d399;">⚽ ${s.goals}</strong></td>
              </tr>`).join("")}</tbody>
            </table></div>`;
        } else {
          bodyEl.innerHTML = statsSubBar + statsTeamFilterBar + `<div class="card" style="padding:0.75rem;overflow-x:auto;"><table class="champ-table">
              <thead><tr><th>#</th><th>Jugador</th><th>Club</th><th>Goles</th></tr></thead>
              <tbody>${list.map((s, i) => `<tr class="${s.team === champ.userTeam ? "champ-row-user" : ""}">
                <td>${i + 1}</td><td style="text-align:left;">${escapeHtml(s.player)}</td><td style="text-align:left;">${escapeHtml(s.team)}</td><td><strong>⚽ ${s.goals}</strong></td>
              </tr>`).join("")}</tbody>
            </table></div>`;
        }
      }
    }
  }

  function renderKnockoutBracketHtml(champ) {
    if (!champ.knockoutRounds || champ.knockoutRounds.length === 0) {
      return `<div class="text-muted">Aún no comenzó la fase eliminatoria.</div>`;
    }
    return `<div class="champ-bracket-grid">` + champ.knockoutRounds.map((rd) => `
      <div class="champ-bracket-col">
        <div style="font-weight:800;font-size:0.84rem;color:#facc15;text-align:center;">${escapeHtml(rd.label)}</div>
        ${rd.matches.map((m) => {
          const isU = m.home === champ.userTeam || m.away === champ.userTeam;
          const pTag = m.penHome !== null ? ` (${m.penHome}-${m.penAway} pen)` : "";
          return `<div class="champ-match-card ${isU ? "is-user" : ""}">
            <div style="display:flex;justify-content:space-between;${m.winner === m.home ? "font-weight:800;color:#34d399;" : ""}">
              <span>${escapeHtml(m.home)}</span><strong>${m.played ? m.homeScore : "-"}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;margin-top:0.2rem;${m.winner === m.away ? "font-weight:800;color:#34d399;" : ""}">
              <span>${escapeHtml(m.away)}</span><strong>${m.played ? m.awayScore : "-"}</strong>
            </div>
            ${pTag ? `<div style="font-size:0.7rem;color:#facc15;text-align:right;margin-top:0.15rem;">Penales${pTag}</div>` : ""}
          </div>`;
        }).join("")}
      </div>
    `).join("") + `</div>`;
  }

  async function playNextChampionshipMatch() {
    if (!activeChamp || !BG.Championship) return;
    if (Date.now() - lastSeasonStartTs < 900) return;
    const m = BG.Championship.getNextUserMatch(activeChamp);
    if (!m) return;
    const btn = el("btnChampPlayNext");
    if (btn) { btn.disabled = true; btn.textContent = "⏳ Preparando partido oficial..."; }
    try {
      const userIsHome = m.home === activeChamp.userTeam;
      const suspHome = BG.Championship.getSuspendedPlayersForTeam(activeChamp, m.home);
      const suspAway = BG.Championship.getSuspendedPlayersForTeam(activeChamp, m.away);
      const userLineup = getCustomLineupForSlot("champActive", activeChamp.userTeam) || getCustomLineupForSlot("champ", activeChamp.userTeam);
      await launchConfiguredMatch({
        team1Name: m.home,
        team2Name: m.away,
        form1: userIsHome ? activeChamp.userFormation : "4.3.3 Saque inicial",
        form2: !userIsHome ? activeChamp.userFormation : "4.3.3 Saque inicial",
        lineup1: userIsHome ? userLineup : null,
        lineup2: !userIsHome ? userLineup : null,
        mode: "ai",
        aiTeam: userIsHome ? 1 : 0,
        aiDifficulty: activeChamp.aiDifficulty,
        matchDurationMin: activeChamp.matchDurationMin || 15,
        showAimArrow: true,
        suspendedTeam1: suspHome,
        suspendedTeam2: suspAway,
        championshipCtx: {
          matchId: m.id,
          stageName: m.stage,
          seasonNum: activeChamp.seasonNum || 1,
          division: activeChamp.division || "",
          knockout: m.knockout,
        },
      });
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function finishChampionshipMatch() {
    if (!matchState || !matchState.championshipCtx || !activeChamp || !BG.Championship) return;
    const ctx = matchState.championshipCtx;
    const s0 = matchState.teams[0].score;
    const s1 = matchState.teams[1].score;
    let penScores = null;
    if (ctx.knockout && s0 === s1) {
      if (matchState.shootout && Array.isArray(matchState.shootout.scores) && matchState.shootout.scores[0] !== matchState.shootout.scores[1]) {
        penScores = matchState.shootout.scores.slice();
      } else {
        penScores = BG.Championship.simulatePenaltyShootout();
      }
      if (typeof window.showToast === "function") {
        const winName = penScores[0] > penScores[1] ? matchState.teams[0].name : matchState.teams[1].name;
        window.showToast(`🎯 Definición por Penales: ${matchState.teams[0].name} ${penScores[0]} - ${penScores[1]} ${matchState.teams[1].name} (Avanza ${winName})`, "success");
      }
    }
    const btn = el("btnChampSaveResult");
    if (btn) { btn.disabled = true; btn.textContent = "⏳ Simulando resto de la fecha..."; }
    try {
      await BG.Championship.recordUserMatchAndSimulateRest(
        activeChamp,
        ctx.matchId,
        s0,
        s1,
        matchState.matchEvents || [],
        penScores
      );
      await backToSetup(true);
      renderChampionshipHub();
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function simulateChampionshipRound() {
    if (!activeChamp || !BG.Championship || isSimulatingChampRound) return;
    if (Date.now() - lastSeasonStartTs < 900) return;
    const pendingUserMatch = BG.Championship.getNextUserMatch ? BG.Championship.getNextUserMatch(activeChamp) : null;
    if (pendingUserMatch) {
      const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
      const ok = await uiConfirm({
        title: tr("⏭️ Simular Fecha"),
        message: tr("⚠️ ¿Simular esta fecha completa sin jugar tu partido? El resultado de tu equipo se calculará automáticamente."),
        confirmText: tr("Simular Fecha"),
        cancelText: tr("Cancelar"),
      });
      if (!ok) return;
    }
    isSimulatingChampRound = true;
    try {
      await BG.Championship.simulateCurrentRoundAll(activeChamp);
      renderChampionshipHub();
    } finally {
      isSimulatingChampRound = false;
    }
  }

  // ==================== SELECTOR DE 11 INICIAL, POSICIONES Y PREDETERMINADO ====================

  function getFormationForSlot(slotKey, teamName) {
    const savedDef = teamName && BG.Attributes && BG.Attributes.loadDefaultLineup
      ? BG.Attributes.loadDefaultLineup(teamName)
      : null;
    if (slotKey === "clubEditor") {
      return (savedDef && savedDef.formation) || "4.3.3 Saque inicial";
    }
    if (slotKey === "champActive") {
      return (activeChamp && activeChamp.userFormation) || (savedDef && savedDef.formation) || "4.3.3 Saque inicial";
    }
    const formSelId = SLOT_FORM_MAP[slotKey];
    const selVal = formSelId ? el(formSelId)?.value : "";
    return selVal || (savedDef && savedDef.formation) || "4.3.3 Saque inicial";
  }

  function cloneDraftCoordsForFormation(formationName) {
    const descs = BG.Attributes.getFormationSlotDescriptors(formationName || "4.3.3 Saque inicial");
    return descs.slice(0, 11).map((d, idx) => ({
      role: d.role || (idx === 0 ? "GK" : "MC"),
      shortRole: d.shortRole || (idx === 0 ? "GK" : "MC"),
      fx: Math.max(0.03, Math.min(0.96, Number.isFinite(Number(d.fx)) ? Number(d.fx) : ((Number(d.px) || 50) / 100))),
      fy: Math.max(0.07, Math.min(0.93, Number.isFinite(Number(d.fy)) ? Number(d.fy) : ((Number(d.py) || 50) / 100))),
    }));
  }

  async function openLineupModalForTeam(teamName) {
    return openLineupModal("clubEditor", teamName);
  }

  async function openLineupModal(slotKey, explicitTeamName) {
    let teamName = "";
    if (explicitTeamName) {
      teamName = String(explicitTeamName);
    } else if (slotKey === "champActive") {
      teamName = activeChamp ? activeChamp.userTeam : "";
    } else {
      const selId = SLOT_SELECT_MAP[slotKey];
      teamName = selId ? (el(selId)?.value || "") : "";
    }
    if (!teamName || teamName === "__RANDOM__") {
      const trE = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
      if (typeof window.showToast === "function") {
        window.showToast(trE(teamName === "__RANDOM__" ? "Elegí un club específico para personalizar su 11 inicial." : "Elegí un equipo primero"), "error");
      }
      return;
    }

    const dlg = el("modalGameLineup");
    if (!dlg) return;

    const formationName = getFormationForSlot(slotKey, teamName);
    const rawPlayers = await fetchTeamPlayers(teamName);
    const curCustom = getCustomLineupForSlot(slotKey, teamName);
    const suspendedObjs =
      slotKey === "champActive" && activeChamp && BG.Championship
        ? BG.Championship.getSuspendedPlayersForTeam(activeChamp, teamName)
        : [];
    const suspendedNames = suspendedObjs.map((s) => s.player);
    const roster = BG.Attributes.buildMatchRoster(teamName, rawPlayers, curCustom, suspendedNames, formationName);
    const resList = Array.isArray(roster.reserves) ? roster.reserves : [];

    const allPlayers = [...roster.starters, ...roster.bench, ...resList];
    const palette = BG.Attributes.getTeamPalette ? BG.Attributes.getTeamPalette(teamName, 0) : { primary: "#0284c7", accent: "#38bdf8", secondary: "#f8fafc" };

    // slots[0] = Golero, slots[1..10] = 10 puestos de campo
    const slots = roster.starters.map((p) => (p ? p.playerKey : null));
    while (slots.length < 11) slots.push(null);
    const benchKeys = roster.bench.slice(0, 7).map((p) => p.playerKey);

    lineupEditor = {
      slotKey,
      teamName,
      formationName,
      palette,
      rawPlayers,
      allPlayers,
      suspendedObjs,
      slots,
      benchKeys,
      selectedSlot: null,
      selectedBenchKey: null,
      editFormationMode: false,
      zoomMode: "full",
      showLabels: true,
      kickoffGuide: /saque inicial|kickoff/i.test(String(formationName || "")),
      draftCoords: cloneDraftCoordsForFormation(formationName),
    };

    renderLineupModal();
    if (!dlg.open) dlg.showModal();
  }

  function closeLineupModal() {
    if (lineupTacticsBoardInst && typeof lineupTacticsBoardInst.destroy === "function") {
      lineupTacticsBoardInst.destroy();
      lineupTacticsBoardInst = null;
    }
    const dlg = el("modalGameLineup");
    if (dlg && dlg.open) dlg.close();
  }

  function lineupChangeFormation(newForm) {
    if (!lineupEditor || !newForm) return;
    lineupEditor.formationName = newForm;
    lineupEditor.draftCoords = cloneDraftCoordsForFormation(newForm);
    lineupEditor.kickoffGuide = /saque inicial|kickoff/i.test(String(newForm || ""));
    // Sincronizar también el selector de formación en la pantalla principal si existe
    const formSelId = SLOT_FORM_MAP[lineupEditor.slotKey];
    const formSel = formSelId ? el(formSelId) : null;
    if (formSel && Array.from(formSel.options).some((o) => o.value === newForm)) {
      formSel.value = newForm;
    }
    if (lineupEditor.slotKey === "champActive" && activeChamp) {
      activeChamp.userFormation = newForm;
      if (BG.Championship) BG.Championship.save(activeChamp);
    }
    renderLineupModal();
  }

  function lineupSetEditFormationMode(flag) {
    if (!lineupEditor) return;
    lineupEditor.editFormationMode = !!flag;
    lineupEditor.selectedSlot = null;
    lineupEditor.selectedBenchKey = null;
    if (lineupEditor.editFormationMode) {
      lineupEditor.draftCoords = cloneDraftCoordsForFormation(lineupEditor.formationName);
      lineupEditor.kickoffGuide = /saque inicial|kickoff/i.test(String(lineupEditor.formationName || ""));
    }
    renderLineupModal();
  }

  function lineupToggleZoom() {
    if (!lineupEditor) return;
    lineupEditor.zoomMode = lineupEditor.zoomMode === "box" ? "full" : "box";
    renderLineupModal();
  }

  function lineupToggleLabels() {
    if (!lineupEditor) return;
    lineupEditor.showLabels = !lineupEditor.showLabels;
    renderLineupModal();
  }

  function lineupToggleKickoffGuide() {
    if (!lineupEditor) return;
    lineupEditor.kickoffGuide = !lineupEditor.kickoffGuide;
    renderLineupModal();
  }

  function lineupStartFreeDrag(ev, slotIdx) {
    if (!lineupEditor || !lineupEditor.editFormationMode) return;
    if (ev.button !== undefined && ev.button !== 0) return;
    const node = ev.currentTarget;
    const pitch = node && node.closest ? node.closest(".game-lineup-pitch") : null;
    if (!node || !pitch) return;
    ev.preventDefault();
    ev.stopPropagation();

    const rect = pitch.getBoundingClientRect();
    const moveTo = (clientX, clientY) => {
      const rx = (clientX - rect.left) / rect.width;
      const ry = (clientY - rect.top) / rect.height;
      const fx = Math.max(0, Math.min(1, (rx - 0.045) / 0.91));
      const fy = Math.max(0.02, Math.min(0.98, (ry - 0.03) / 0.94));
      if (lineupEditor.draftCoords[slotIdx]) {
        lineupEditor.draftCoords[slotIdx].fx = Math.round(fx * 1000) / 1000;
        lineupEditor.draftCoords[slotIdx].fy = Math.round(fy * 1000) / 1000;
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

  async function lineupSaveFormation(asNew) {
    if (!lineupEditor || !BG.Rules || typeof BG.Rules.saveFormationBySlots !== "function") return;
    let targetName = lineupEditor.formationName;
    if (asNew) {
      const trF = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
      const input = await uiPrompt({
        title: trF("💾 Guardar Formación"),
        message: trF("Nombre para la nueva formación:"),
        placeholder: trF("Ej: 4.3.3 Ataque"),
        confirmText: trF("Guardar"),
        cancelText: trF("Cancelar"),
        maxLength: 32,
      });
      if (!input || !input.trim()) return;
      targetName = input.trim().slice(0, 32);
    }
    if (typeof BG.Rules.canCreateNewCustomFormation === "function") {
      const cap = BG.Rules.canCreateNewCustomFormation(targetName);
      if (!cap.ok) {
        if (BG.Edition && typeof BG.Edition.openDlcPrompt === "function") {
          BG.Edition.openDlcPrompt(`Límite de formaciones (${cap.count}/${cap.max}) — Más formaciones guardadas`, "club_manager");
        }
        return;
      }
    }
    const coords = lineupEditor.draftCoords && lineupEditor.draftCoords.length >= 11
      ? lineupEditor.draftCoords
      : cloneDraftCoordsForFormation(lineupEditor.formationName);
    const ok = BG.Rules.saveFormationBySlots(targetName, coords, true);
    if (!ok) {
      if (typeof window.showToast === "function") window.showToast("No se pudo guardar la formación.", "error");
      return;
    }
    lineupEditor.formationName = targetName;
    refreshAllFormationSelects();
    const formSelId = SLOT_FORM_MAP[lineupEditor.slotKey];
    const formSel = formSelId ? el(formSelId) : null;
    if (formSel && Array.from(formSel.options).some((o) => o.value === targetName)) {
      formSel.value = targetName;
    }
    if (typeof window.showToast === "function") {
      const trF = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
      window.showToast(`💾 ${trF("Formación")} "${trF(targetName)}" ${trF("guardada y lista para usar.")}`, "success");
    }
    renderLineupModal();
  }

  function lineupResetOrDeleteFormation() {
    if (!lineupEditor || !BG.Rules) return;
    const allForms = BG.Rules.listSavedFormations();
    const cur = allForms.find((f) => f.name === lineupEditor.formationName);
    if (!cur) return;
    if (cur.modifiedBuiltIn) {
      BG.Rules.resetBuiltInFormation(cur.name);
      lineupEditor.draftCoords = cloneDraftCoordsForFormation(cur.name);
      refreshAllFormationSelects();
      if (typeof window.showToast === "function") window.showToast(`↺ Formación "${cur.name}" restaurada a sus posiciones originales.`, "info");
      renderLineupModal();
    } else if (cur.custom) {
      BG.Rules.deleteSavedFormation(cur.name);
      lineupEditor.formationName = "4.3.3 Saque inicial";
      lineupEditor.draftCoords = cloneDraftCoordsForFormation(lineupEditor.formationName);
      refreshAllFormationSelects();
      if (typeof window.showToast === "function") window.showToast(`🗑️ Formación "${cur.name}" eliminada.`, "info");
      renderLineupModal();
    }
  }

  function renderLineupModal() {
    if (!lineupEditor) return;
    const ed = lineupEditor;
    const byKey = new Map(ed.allPlayers.map((p) => [p.playerKey, p]));
    const idxByKey = new Map(ed.allPlayers.map((p, idx) => [p.playerKey, idx]));
    const slotDescs = BG.Attributes.getFormationSlotDescriptors(ed.formationName);

    const occupiedKeys = new Set(ed.slots.filter(Boolean));
    const benchKeySet = new Set();
    const benchPlayers = [];
    if (Array.isArray(ed.benchKeys)) {
      ed.benchKeys.forEach((k) => {
        if (!k || occupiedKeys.has(k) || benchKeySet.has(k)) return;
        const p = byKey.get(k);
        if (p) { benchKeySet.add(k); benchPlayers.push(p); }
      });
    }
    const reservePlayers = ed.allPlayers.filter((p) => !occupiedKeys.has(p.playerKey) && !benchKeySet.has(p.playerKey));
    // Completar banco hasta 7 si algún suplente pasó a titular
    while (benchPlayers.length < 7 && reservePlayers.length > 0) {
      const moved = reservePlayers.shift();
      benchKeySet.add(moved.playerKey);
      benchPlayers.push(moved);
    }
    ed.benchKeys = benchPlayers.map((p) => p.playerKey);

    const filledCount = ed.slots.filter(Boolean).length;
    const isValid = filledCount === 11 && !!ed.slots[0];
    const hasDef = BG.Attributes.hasDefaultLineup(ed.teamName);
    const allSavedMeta = BG.Rules && BG.Rules.listSavedFormations ? BG.Rules.listSavedFormations() : [];
    const curFormMeta = allSavedMeta.find((f) => f.name === ed.formationName) || null;

    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const titleEl = el("gameLineupModalTitle");
    if (titleEl) {
      titleEl.innerHTML = `👥 ${escapeHtml(tr("11 Inicial y Posiciones"))} — ${escapeHtml(ed.teamName)} ${hasDef ? `<span class="game-lineup-pill is-default" style="margin-left:0.4rem;">⭐ ${escapeHtml(tr("Predeterminado"))}</span>` : ""}`;
    }
    const subEl = el("gameLineupModalSub");
    if (subEl) {
      subEl.textContent = tr(`Plantel (${ed.allPlayers.length}) • Tocá o arrastrá jugadores para intercambiar puestos o hacer cambios en 1 clic.`);
    }

    const lineClassFor = (posStr) => {
      const s = String(posStr || "");
      if (/arquero|golero|portero|\bgk\b/i.test(s)) return "is-line-gk";
      if (/defens|central|lateral|\bdfc\b|\blt\b/i.test(s)) return "is-line-def";
      if (/delanter|extremo|\bdl\b|\bext\b/i.test(s)) return "is-line-fwd";
      return "is-line-mid";
    };
    const roundOvr = (v) => Math.max(1, Math.round(Number(v) || 0));

    // Calcular Media del 11 titular y por líneas en tiempo real
    const activeStarters = ed.slots.map((k) => (k ? byKey.get(k) : null)).filter(Boolean);
    const avgOvr = (arr, fallback) => {
      if (!arr.length) return fallback;
      const sum = arr.reduce((a, p) => a + roundOvr(p.puntaje), 0);
      return Math.round(sum / arr.length);
    };
    const team11Ovr = avgOvr(activeStarters, 60);
    const gkArr = activeStarters.filter((_, idx) => idx === 0);
    const defArr = activeStarters.filter((p, idx) => idx > 0 && lineClassFor(slotDescs[idx] ? slotDescs[idx].shortRole : p.pos) === "is-line-def");
    const midArr = activeStarters.filter((p, idx) => idx > 0 && lineClassFor(slotDescs[idx] ? slotDescs[idx].shortRole : p.pos) === "is-line-mid");
    const fwdArr = activeStarters.filter((p, idx) => idx > 0 && lineClassFor(slotDescs[idx] ? slotDescs[idx].shortRole : p.pos) === "is-line-fwd");
    const starVal = Math.max(1, Math.min(5, 1 + ((Math.max(50, Math.min(92, team11Ovr)) - 50) / 42) * 4));
    const starFull = Math.round(starVal * 2) / 2;
    let starsHtml = "";
    for (let si = 1; si <= 5; si++) {
      if (starFull >= si) starsHtml += `<span class="pcf-star is-full">★</span>`;
      else if (starFull >= si - 0.5) starsHtml += `<span class="pcf-star is-half">★</span>`;
      else starsHtml += `<span class="pcf-star is-empty">☆</span>`;
    }
    const lineBarsHtml = [
      { label: "ARCO", icon: "🧤", val: avgOvr(gkArr, team11Ovr), cls: "is-gk" },
      { label: "DEFENSA", icon: "🛡️", val: avgOvr(defArr, team11Ovr), cls: "is-def" },
      { label: "MEDIO", icon: "⚙️", val: avgOvr(midArr, team11Ovr), cls: "is-mid" },
      { label: "ATAQUE", icon: "⚡", val: avgOvr(fwdArr, team11Ovr), cls: "is-fwd" },
    ].map((ln) => {
      const pct = Math.max(8, Math.min(100, Math.round(((ln.val - 45) / 54) * 100)));
      return `<div class="pcf-line-row ${ln.cls}">
        <span class="pcf-line-name">${ln.icon} ${escapeHtml(tr(ln.label))}</span>
        <div class="pcf-line-track"><i style="width:${pct}%;"></i></div>
        <strong class="pcf-line-val">${ln.val}</strong>
      </div>`;
    }).join("");

    // Opciones de formación para vista previa en la mini-cancha (integradas primero, luego personalizadas)
    const listedForms = (BG.Rules && BG.Rules.listSavedFormations ? BG.Rules.listSavedFormations() : []).map((f) => f.name);
    const allFormNames = Array.from(new Set([...listedForms, ed.formationName]));

    // Hint interactivo según si hay un puesto o suplente seleccionado
    const selDesc = ed.selectedSlot !== null ? slotDescs[ed.selectedSlot] : null;
    const selPlayer = ed.selectedSlot !== null && ed.slots[ed.selectedSlot] ? byKey.get(ed.slots[ed.selectedSlot]) : null;
    const selBench = ed.selectedBenchKey ? byKey.get(ed.selectedBenchKey) : null;
    const hasAnySelection = ed.selectedSlot !== null || !!selBench;

    let pitchHintHtml = "";
    if (ed.editFormationMode) {
      pitchHintHtml = `📐 <strong>${escapeHtml(tr("Arrastrá cualquier botón (1:1 con la mesa real) o usá las flechas del teclado para ajuste fino."))}</strong>`;
    } else if (selBench) {
      pitchHintHtml = `<span style="color:#6ee7b7;font-weight:800;">🪑 ${escapeHtml(tr("Suplente elegido"))}: #${escapeHtml(selBench.number)} ${escapeHtml(selBench.shortName)}</span> — ${escapeHtml(tr("Tocá un titular o puesto en la cancha para hacer el cambio."))}
         <button type="button" class="btn btn-outline btn-xs" style="margin-left:0.35rem;" onclick="BotonGame.UI.lineupClearSelection()">✕ ${escapeHtml(tr("Cancelar"))}</button>`;
    } else if (selDesc) {
      pitchHintHtml = `<span style="color:#fde047;font-weight:800;">📍 ${escapeHtml(tr("Puesto elegido"))}: #${ed.selectedSlot + 1} ${escapeHtml(tr(selDesc.shortRole))}${selPlayer ? ` (${escapeHtml(selPlayer.shortName)})` : ` ${escapeHtml(tr("(Vacío)"))}`}</span> — ${escapeHtml(tr("Tocá otro puesto para intercambiar o tocá un suplente para ponerlo ahí."))}
         <button type="button" class="btn btn-outline btn-xs" style="margin-left:0.35rem;" onclick="BotonGame.UI.lineupClearSelection()">✕ ${escapeHtml(tr("Cancelar"))}</button>`;
    } else {
      pitchHintHtml = escapeHtml(tr("Tocá o arrastrá un botón sobre otro para cambiar puestos (o elegí un suplente)."));
    }

    const pal = ed.palette;
    const isFreeEdit = !!ed.editFormationMode;
    const coordsSrc = (isFreeEdit && Array.isArray(ed.draftCoords) && ed.draftCoords.length >= 11)
      ? ed.draftCoords
      : slotDescs;

    const formToolsHtml = isFreeEdit
      ? `<div class="lp-form-tools">
          <button type="button" class="btn btn-success btn-xs" onclick="BotonGame.UI.lineupSaveFormation(false)">💾 ${escapeHtml(tr("Guardar cambios"))}</button>
          <button type="button" class="btn btn-primary btn-xs" onclick="BotonGame.UI.lineupSaveFormation(true)">➕ ${escapeHtml(tr("Guardar como Nueva"))}</button>
          ${curFormMeta && curFormMeta.modifiedBuiltIn ? `<button type="button" class="btn btn-outline btn-xs" onclick="BotonGame.UI.lineupResetOrDeleteFormation()">↺ ${escapeHtml(tr("Restaurar"))}</button>` : ""}
          ${curFormMeta && curFormMeta.custom ? `<button type="button" class="btn btn-outline btn-xs" style="color:#fca5a5;" onclick="BotonGame.UI.lineupResetOrDeleteFormation()">🗑️ ${escapeHtml(tr("Eliminar"))}</button>` : ""}
        </div>`
      : "";

    const rightPaneHtml = `
      <div class="lp-right-pane">
        <div class="pcf-ovr-card lp-ovr-card">
          <div class="pcf-ovr-head">
            <div class="pcf-ovr-meta">
              <div class="pcf-ovr-label">${escapeHtml(tr("MEDIA DEL 11"))}</div>
              <div class="pcf-ovr-stars">${starsHtml}</div>
            </div>
            <div class="pcf-ovr-big">${team11Ovr}</div>
          </div>
          <div class="pcf-line-bars">${lineBarsHtml}</div>
        </div>

        <div class="game-lineup-pitch-wrap lp-pitch-panel">
          <div class="game-lineup-pitch-bar">
            <div style="display:flex;align-items:center;gap:0.35rem;width:100%;justify-content:space-between;flex-wrap:wrap;">
              <div class="lp-mode-switch">
                <button type="button" class="btn btn-xs ${!isFreeEdit ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.lineupSetEditFormationMode(false)">🔄 ${escapeHtml(tr("Jugadores"))}</button>
                <button type="button" class="btn btn-xs ${isFreeEdit ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.lineupSetEditFormationMode(true)">📐 ${escapeHtml(tr("Mover Botones"))}</button>
              </div>
              <select class="form-control" style="padding:0.18rem 0.45rem;font-size:0.75rem;height:auto;width:auto;min-width:155px;" onchange="BotonGame.UI.lineupChangeFormation(this.value)">
                ${allFormNames.map((fn) => {
                  const fm = allSavedMeta.find((x) => x.name === fn);
                  const prefix = fm && (fm.custom || fm.modifiedBuiltIn) ? "⭐ " : "";
                  return `<option value="${escapeHtml(fn)}" ${fn === ed.formationName ? "selected" : ""}>${prefix}${escapeHtml(tr(fn))}</option>`;
                }).join("")}
              </select>
            </div>
            ${formToolsHtml}
          </div>
          <div class="tactics-view-tools">
            <button type="button" class="tactics-tool-pill${ed.zoomMode === "box" ? " is-active" : ""}" onclick="BotonGame.UI.lineupToggleZoom()">${ed.zoomMode === "box" ? `🌐 ${escapeHtml(tr("Cancha completa"))}` : `🔍 ${escapeHtml(tr("Zoom Área"))}`}</button>
            <button type="button" class="tactics-tool-pill${ed.showLabels ? " is-active" : ""}" onclick="BotonGame.UI.lineupToggleLabels()">🏷️ ${escapeHtml(tr("Nombres"))}</button>
            ${isFreeEdit ? `<button type="button" class="tactics-tool-pill${ed.kickoffGuide ? " is-active" : ""}" onclick="BotonGame.UI.lineupToggleKickoffGuide()">⚽ ${escapeHtml(tr("Límite saque"))}</button>` : ""}
          </div>
          <div id="lineupTacticsBoardHost" class="tactics-board-host"></div>
          <div id="lineupTacticsInspector" class="tactics-board-inspector"></div>
          <div class="lp-pitch-status ${hasAnySelection || isFreeEdit ? "is-active" : ""}">${pitchHintHtml}</div>
        </div>
      </div>`;

    // Tabla unificada estilo PC Fútbol (Titulares + Suplentes en un solo scroll cómodo)
    const tableHeadHtml = `<div class="lp-table-head">
      <span>${escapeHtml(tr("Puesto"))}</span>
      <span style="text-align:center;">#</span>
      <span>${escapeHtml(tr("Jugador"))}</span>
      <span>${escapeHtml(tr("Atributos clave"))}</span>
      <span style="text-align:center;">OVR</span>
      <span style="text-align:center;"></span>
    </div>`;

    const POS_SORT_RANK = { GK: 0, DFC: 1, LT: 2, MC: 3, ARM: 4, EXT: 5, DL: 6 };
    const orderedSlotIndices = slotDescs
      .map((_, idx) => idx)
      .sort((a, b) => {
        const dA = slotDescs[a] || {};
        const dB = slotDescs[b] || {};
        const rA = POS_SORT_RANK[BG.Attributes.normalizePos(dA.role || dA.shortRole)] ?? 9;
        const rB = POS_SORT_RANK[BG.Attributes.normalizePos(dB.role || dB.shortRole)] ?? 9;
        if (rA !== rB) return rA - rB;
        const fxDiff = (Number(dA.fx) || 0) - (Number(dB.fx) || 0);
        if (Math.abs(fxDiff) > 0.02) return fxDiff;
        const fyDiff = (Number(dA.fy) || 0.5) - (Number(dB.fy) || 0.5);
        if (Math.abs(fyDiff) > 0.01) return fyDiff;
        return a - b;
      });
    const startersHtml = orderedSlotIndices
      .map((sIdx) => {
        const desc = slotDescs[sIdx];
        const key = ed.slots[sIdx];
        const p = key ? byKey.get(key) : null;
        const isSel = ed.selectedSlot === sIdx;
        const isTarget = !isSel && hasAnySelection;
        const isGk = sIdx === 0;
        const lineCls = isGk ? "is-line-gk" : lineClassFor(desc.shortRole);
        const slotShortLoc = BG.Attributes.formatPosShort ? BG.Attributes.formatPosShort(desc.role || desc.shortRole) : desc.shortRole;
        const slotLblLoc = BG.Attributes.formatSlotLabel ? BG.Attributes.formatSlotLabel(desc) : slotShortLoc;
        const posBadge = `<span class="lp-pos-chip ${lineCls}" data-no-i18n="1" title="${escapeHtml(slotLblLoc)}">${isGk ? "🧤" : `${sIdx}.`} ${escapeHtml(slotShortLoc)}</span>`;

        if (!p) {
          return `<div class="lp-row is-empty ${lineCls} ${isSel ? "is-selected" : ""} ${isTarget ? "is-swap-target" : ""}"
            data-lp-row="${sIdx}"
            ondragover="event.preventDefault()"
            ondrop="BotonGame.UI.lineupDropOnSlot(event, ${sIdx})"
            onclick="BotonGame.UI.lineupClickSlot(${sIdx})">
            ${posBadge}
            <span class="lp-num">—</span>
            <span class="lp-empty-txt">${escapeHtml(tr("Vacante — tocá y elegí un suplente"))}</span>
            <span></span>
            <span class="lp-ovr">—</span>
            <span></span>
          </div>`;
        }
        const natCode = p.naturalPos || BG.Attributes.normalizePos(p.pos);
        const natShortLoc = BG.Attributes.formatPosShort ? BG.Attributes.formatPosShort(natCode) : natCode;
        const eff = BG.Attributes.computeSlotEffectiveOvr
          ? BG.Attributes.computeSlotEffectiveOvr(p, desc.role || desc.shortRole)
          : { natCode, affinity: BG.Attributes.posAffinityScore ? BG.Attributes.posAffinityScore(natCode, desc.shortRole) : 100, natOvr: roundOvr(p.puntaje), effOvr: roundOvr(p.puntaje), delta: 0 };
        const ovrInt = eff.effOvr;
        const tierCls = eff.delta < 0 ? "is-oop" : (ovrInt >= 85 ? "is-gold" : ovrInt >= 74 ? "is-blue" : "is-base");
        const ovrTitle = eff.delta < 0
          ? `${tr("OVR en cancha")}: ${eff.effOvr} (${tr("Pos. natural")} ${natShortLoc}: ${eff.natOvr}, ${eff.delta})`
          : `${tr("Pos. natural")} ${natShortLoc}: ${eff.natOvr}`;
        const actionBtn = isTarget
          ? `<button type="button" class="btn btn-primary btn-xs lp-act-btn" onclick="event.stopPropagation();BotonGame.UI.lineupClickSlot(${sIdx})" title="${escapeHtml(tr("Intercambiar con la selección"))}">⇄ ${escapeHtml(tr("Cambiar"))}</button>`
          : `<button type="button" class="btn btn-outline btn-xs lp-act-btn" onclick="event.stopPropagation();BotonGame.UI.lineupVacateSlot(${sIdx})" title="Enviar al banco y dejar este puesto libre">⬇️</button>`;
        const natBadge = eff.affinity >= 100
          ? `<span class="nat-pos-tag is-match" data-no-i18n="1" title="${escapeHtml(tr("Pos. natural"))}: ${escapeHtml(natShortLoc)}">✓ ${escapeHtml(tr("Nat."))}: ${escapeHtml(natShortLoc)}</span>`
          : eff.affinity >= 68
            ? `<span class="nat-pos-tag is-compat" data-no-i18n="1" title="${escapeHtml(tr("Pos. natural"))}: ${escapeHtml(natShortLoc)}">~ ${escapeHtml(tr("Nat."))}: ${escapeHtml(natShortLoc)}</span>`
            : `<span class="nat-pos-tag is-oop" data-no-i18n="1" title="${escapeHtml(tr("Fuera de puesto"))} (${escapeHtml(tr("Pos. natural"))}: ${escapeHtml(natShortLoc)})">⚠ ${escapeHtml(tr("Nat."))}: ${escapeHtml(natShortLoc)}</span>`;
        return `<div class="lp-row ${lineCls} ${isSel ? "is-selected" : ""} ${isTarget ? "is-swap-target" : ""}"
          data-lp-row="${sIdx}"
          draggable="true"
          ondragstart="BotonGame.UI.lineupDragStart(event, 'slot', ${sIdx})"
          ondragover="event.preventDefault()"
          ondrop="BotonGame.UI.lineupDropOnSlot(event, ${sIdx})"
          onmouseenter="BotonGame.UI.lineupHoverSlot(${sIdx})"
          onmouseleave="BotonGame.UI.lineupHoverSlot(-1)"
          onclick="BotonGame.UI.lineupClickSlot(${sIdx})">
          ${posBadge}
          <span class="lp-num">#${escapeHtml(p.number)}</span>
          <div class="lp-name-cell">
            <strong>${escapeHtml(p.name)}</strong>
            <small>${natBadge}</small>
          </div>
          <div class="lp-attrs-cell">${escapeHtml(formatTopPosAttrs(p, desc.shortRole))}</div>
          <span class="club-rating-badge lp-ovr-pill ${tierCls}" data-no-i18n="1" title="${escapeHtml(ovrTitle)}">${ovrInt}</span>
          <div class="lp-act-cell">${actionBtn}</div>
        </div>`;
      })
      .join("");

    const firstEmpty = ed.slots.findIndex((k) => !k);
    const buildPoolRowHtml = (p, isReserve) => {
      const pIdx = idxByKey.get(p.playerKey);
      const isBenchSel = ed.selectedBenchKey === p.playerKey;
      const lineCls = lineClassFor(p.pos);
      const ovrInt = roundOvr(p.puntaje);
      const tierCls = ovrInt >= 85 ? "is-gold" : ovrInt >= 74 ? "is-blue" : "is-base";
      const targetPosLbl = ed.selectedSlot !== null ? slotDescs[ed.selectedSlot].shortRole : (firstEmpty >= 0 ? slotDescs[firstEmpty].shortRole : p.pos);
      const targetPosLoc = BG.Attributes.formatPosShort ? BG.Attributes.formatPosShort(targetPosLbl) : targetPosLbl;
      const bNatCode = p.naturalPos || BG.Attributes.normalizePos(p.pos);
      const bNatShort = BG.Attributes.formatPosShort ? BG.Attributes.formatPosShort(bNatCode) : bNatCode;
      const actionLabel = isBenchSel
        ? `✕`
        : ed.selectedSlot !== null
          ? `⇄ ${targetPosLoc}`
          : firstEmpty >= 0
            ? `⬆️ ${targetPosLoc}`
            : `⇄ ${tr("Elegir")}`;
      const btnCls = isBenchSel ? "btn-warning" : (ed.selectedSlot !== null || firstEmpty >= 0 ? "btn-primary" : "btn-outline");
      const bSlotAff = ed.selectedSlot !== null && BG.Attributes.posAffinityScore
        ? BG.Attributes.posAffinityScore(bNatCode, slotDescs[ed.selectedSlot].shortRole)
        : 0;
      const bNatBadge = `<span class="nat-pos-tag ${bSlotAff >= 80 ? "is-match" : "is-compat"}" data-no-i18n="1">${bSlotAff >= 80 ? "✓ " : ""}${escapeHtml(tr("Nat."))}: ${escapeHtml(bNatShort)}</span>`;
      return `<div class="lp-row ${isReserve ? "is-reserve" : "is-bench"} ${lineCls} ${isBenchSel ? "is-selected" : ""} ${hasAnySelection && !isBenchSel ? "is-swap-target" : ""}"
        draggable="true"
        ondragstart="BotonGame.UI.lineupDragStart(event, 'bench', ${pIdx})"
        ondragover="event.preventDefault()"
        ondrop="BotonGame.UI.lineupDropOnBench(event, ${pIdx})"
        onclick="BotonGame.UI.lineupClickBench(${pIdx})">
        <span class="lp-pos-chip ${lineCls}" data-no-i18n="1">${escapeHtml(bNatShort)}</span>
        <span class="lp-num">#${escapeHtml(p.number)}</span>
        <div class="lp-name-cell">
          <strong>${escapeHtml(p.name)}</strong>
          <small>${bNatBadge}</small>
        </div>
        <div class="lp-attrs-cell">${escapeHtml(formatTopPosAttrs(p, targetPosLbl))}</div>
        <span class="club-rating-badge lp-ovr-pill ${tierCls}">${ovrInt}</span>
        <div class="lp-act-cell">
          <button type="button" class="btn ${btnCls} btn-xs lp-act-btn" onclick="event.stopPropagation();BotonGame.UI.lineupClickBench(${pIdx})" title="${escapeHtml(tr("Tocá un titular o puesto en la cancha para hacer el cambio."))}">${escapeHtml(actionLabel)}</button>
        </div>
      </div>`;
    };
    const sortPoolByPos = (arr) =>
      arr.slice().sort((a, b) => {
        const rA = POS_SORT_RANK[BG.Attributes.normalizePos(a.naturalPos || a.pos)] ?? 9;
        const rB = POS_SORT_RANK[BG.Attributes.normalizePos(b.naturalPos || b.pos)] ?? 9;
        if (rA !== rB) return rA - rB;
        return (Number(b.puntaje) || 0) - (Number(a.puntaje) || 0);
      });
    const benchHtml = sortPoolByPos(benchPlayers).map((p) => buildPoolRowHtml(p, false)).join("");
    const reservesHtml = sortPoolByPos(reservePlayers).map((p) => buildPoolRowHtml(p, true)).join("");

    const suspBannerHtml =
      Array.isArray(ed.suspendedObjs) && ed.suspendedObjs.length > 0
        ? `<div style="padding:0.42rem 0.65rem;border-radius:8px;background:rgba(239,68,68,0.14);border:1px solid rgba(248,113,113,0.4);color:#fca5a5;font-size:0.76rem;">
            ⛔ <strong>Sancionados esta fecha (fuera del plantel hasta cumplir pena):</strong>
            ${ed.suspendedObjs.map((s) => `${escapeHtml(s.player)} (${s.remaining} fecha${s.remaining === 1 ? "" : "s"})`).join(", ")}
          </div>`
        : "";

    const bodyEl = el("gameLineupModalBody");
    if (bodyEl) {
      bodyEl.innerHTML = `
        ${suspBannerHtml}
        <div class="lp-workspace">
          <div class="lp-squad-pane">
            <div class="lp-table-scroll">
              ${tableHeadHtml}
              <div class="pcf-section-divider is-starters">
                <span>⚽ ${escapeHtml(tr("TITULARES"))} (${filledCount}/11)</span>
                <span style="font-size:0.68rem;color:${isValid ? "#6ee7b7" : "#fde047"};">${isValid ? escapeHtml(tr("✅ 11 puestos completos")) : `Faltan ${11 - filledCount}`}</span>
              </div>
              ${startersHtml}
              <div class="pcf-section-divider is-bench">
                <span>🪑 ${escapeHtml(tr("SUPLENTES"))} (${benchPlayers.length}/7)</span>
              </div>
              ${benchHtml || `<div class="text-muted" style="font-size:0.8rem;padding:0.65rem;">${escapeHtml(tr("Sin suplentes"))}</div>`}
              ${reservePlayers.length > 0 ? `<div class="pcf-section-divider is-reserves">
                <span>📋 ${escapeHtml(tr("NO CONVOCADOS"))} (${reservePlayers.length})</span>
              </div>${reservesHtml}` : ""}
            </div>
          </div>
          ${rightPaneHtml}
        </div>`;
    }

    const footEl = el("gameLineupModalFooter");
    if (footEl) {
      footEl.innerHTML = `
        <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-xs" onclick="BotonGame.UI.lineupSortByNaturalPos()" title="Acomodar automáticamente los 10 titulares de campo en sus puestos naturales">✨ Ordenar por posición</button>
          <button type="button" class="btn btn-primary btn-xs" onclick="BotonGame.UI.lineupAutoPick()">⚡ ${escapeHtml(tr("Mejor 11 (OVR actual)"))}</button>
          ${hasDef ? `<button type="button" class="btn btn-outline btn-xs" style="color:#fca5a5;border-color:rgba(248,113,113,0.45);" onclick="BotonGame.UI.lineupClearDefault()">🗑️ Quitar Predeterminado</button>` : ""}
        </div>
        <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
          ${ed.slotKey === "clubEditor" ? "" : `<button type="button" class="btn btn-outline btn-sm" ${isValid ? "" : "disabled"} onclick="BotonGame.UI.lineupApply(false)">✅ Usar solo este partido</button>`}
          <button type="button" class="btn btn-success btn-sm" style="font-weight:800;" ${isValid ? "" : "disabled"} onclick="BotonGame.UI.lineupApply(true)">${ed.slotKey === "clubEditor" ? "⭐ Guardar 11 Predeterminado" : "⭐ Guardar Predeterminado y Usar"}</button>
        </div>`;
    }

    // Montar / actualizar la Pizarra Táctica 1:1 en Canvas dentro del modal
    const tbHost = el("lineupTacticsBoardHost");
    const tbInsp = el("lineupTacticsInspector");
    if (tbHost && BG.TacticsBoard && typeof BG.TacticsBoard.mount === "function") {
      const tbSlots = slotDescs.map((desc, sIdx) => {
        const key = ed.slots[sIdx];
        const p = key ? byKey.get(key) : null;
        const co = coordsSrc[sIdx] || desc;
        const rawR = p && p.phys && Number.isFinite(Number(p.phys.radius)) ? Number(p.phys.radius) : null;
        const diam = (p && p.attrs && Number(p.attrs.diametro)) || (p && p.raw && Number(p.raw.diametro)) || 14;
        const effSlot = (p && BG.Attributes.computeSlotEffectiveOvr)
          ? BG.Attributes.computeSlotEffectiveOvr(p, desc.role || desc.shortRole)
          : { natCode: p ? (p.naturalPos || p.pos) : desc.shortRole, affinity: 100, natOvr: p ? roundOvr(p.puntaje) : 0, effOvr: p ? roundOvr(p.puntaje) : 0, delta: 0 };
        const shortRoleLoc = BG.Attributes.formatPosShort ? BG.Attributes.formatPosShort(desc.role || desc.shortRole) : desc.shortRole;
        const slotLblLoc = BG.Attributes.formatSlotLabel ? BG.Attributes.formatSlotLabel(desc) : shortRoleLoc;
        const natShortLoc = BG.Attributes.formatPosShort ? BG.Attributes.formatPosShort(effSlot.natCode) : effSlot.natCode;
        return {
          number: p ? (p.number || sIdx + 1) : "?",
          shortName: p ? p.shortName : tr("(Vacío)"),
          name: p ? p.name : tr("Vacante"),
          pos: p ? p.pos : desc.shortRole,
          shortRole: shortRoleLoc,
          slotLabel: slotLblLoc,
          natShort: natShortLoc,
          ovr: p ? effSlot.effOvr : 0,
          natOvr: p ? effSlot.natOvr : 0,
          isOop: !!(p && effSlot.affinity < 68),
          isCompat: !!(p && effSlot.affinity >= 68 && effSlot.affinity < 100),
          diametro: diam,
          radiusCm: rawR,
          fx: Math.max(0, Math.min(1, Number(co.fx) || 0)),
          fy: Math.max(0, Math.min(1, Number(co.fy) || 0.5)),
          isEmpty: !p,
        };
      });
      const updateTbInsp = (slotIdx, cmPos) => {
        if (!tbInsp) return;
        if (slotIdx < 0 || !tbSlots[slotIdx] || !cmPos) {
          tbInsp.innerHTML = `<span class="tb-insp-muted">📏 ${escapeHtml(tr("Escala real 1:1 (165 × 100 cm) — Elegí un botón para ver diámetro y posición exacta."))}</span>`;
          return;
        }
        const sl = tbSlots[slotIdx];
        const oopTxt = !sl.isEmpty && sl.ovr < sl.natOvr ? ` <span style="color:#fcd34d;font-weight:800;">(${escapeHtml(tr("Nat."))} ${sl.natOvr})</span>` : "";
        tbInsp.innerHTML = `<span class="tb-insp-main" data-no-i18n="1"><strong>${sl.isEmpty ? "—" : `#${escapeHtml(sl.number)} ${escapeHtml(sl.shortName)}`}</strong> <span class="tb-insp-chip">${escapeHtml(sl.slotLabel || sl.shortRole)}</span>${!sl.isEmpty && sl.natShort ? ` <span class="tb-insp-chip" style="opacity:0.85;">${escapeHtml(tr("Nat."))}: ${escapeHtml(sl.natShort)}</span>` : ""}${sl.ovr ? ` <span class="tb-insp-ovr">OVR ${sl.ovr}${oopTxt}</span>` : ""}</span>
          <span class="tb-insp-coords">Ø ${cmPos.diamCm.toFixed(1)} cm • X ${cmPos.x.toFixed(1)} cm • Y ${cmPos.y.toFixed(1)} cm</span>`;
      };
      lineupTacticsBoardInst = BG.TacticsBoard.mount(tbHost, {
        slots: tbSlots,
        teamColor: pal.primary || "#0284c7",
        borderColor: pal.secondary || "#f8fafc",
        editMode: isFreeEdit,
        selectedSlot: ed.selectedSlot !== null ? ed.selectedSlot : -1,
        hoveredSlot: -1,
        hasBenchSelection: !!ed.selectedBenchKey,
        zoom: ed.zoomMode || "full",
        showLabels: ed.showLabels !== false,
        enforceKickoff: isFreeEdit && !!ed.kickoffGuide,
        onCoordChange(slotIdx, fx, fy) {
          if (ed.draftCoords && ed.draftCoords[slotIdx]) {
            ed.draftCoords[slotIdx].fx = fx;
            ed.draftCoords[slotIdx].fy = fy;
          }
          if (tbSlots[slotIdx]) {
            tbSlots[slotIdx].fx = fx;
            tbSlots[slotIdx].fy = fy;
          }
        },
        onClickSlot(slotIdx) {
          if (isFreeEdit) {
            ed.selectedSlot = slotIdx;
            return;
          }
          lineupClickSlot(slotIdx);
        },
        onSwapSlots(a, b) {
          if (isFreeEdit || a === b) return;
          const tmp = ed.slots[a];
          ed.slots[a] = ed.slots[b];
          ed.slots[b] = tmp;
          ed.selectedSlot = null;
          ed.selectedBenchKey = null;
          renderLineupModal();
        },
        onDropExternal(ev, slotIdx) {
          lineupDropOnSlot(ev, slotIdx);
        },
        onHoverChange(hIdx) {
          document.querySelectorAll(".lp-row.is-hovered").forEach((n) => n.classList.remove("is-hovered"));
          if (hIdx >= 0) document.querySelector(`.lp-row[data-lp-row="${hIdx}"]`)?.classList.add("is-hovered");
        },
        onInspect: updateTbInsp,
      });
    }
  }

  function lineupClearSelection() {
    if (!lineupEditor) return;
    lineupEditor.selectedSlot = null;
    lineupEditor.selectedBenchKey = null;
    renderLineupModal();
  }

  function lineupHoverSlot(slotIdx) {
    document.querySelectorAll(".lp-row.is-hovered").forEach((n) => n.classList.remove("is-hovered"));
    if (lineupTacticsBoardInst && typeof lineupTacticsBoardInst.setHoveredSlot === "function") {
      lineupTacticsBoardInst.setHoveredSlot(slotIdx);
    }
    if (slotIdx < 0) return;
    document.querySelector(`.lp-row[data-lp-row="${slotIdx}"]`)?.classList.add("is-hovered");
  }

  function lineupClickSlot(slotIdx) {
    if (!lineupEditor || lineupEditor.editFormationMode || slotIdx < 0 || slotIdx >= 11) return;
    if (lineupEditor.selectedBenchKey) {
      const oldStarter = lineupEditor.slots[slotIdx];
      const incoming = lineupEditor.selectedBenchKey;
      const bPos = Array.isArray(lineupEditor.benchKeys) ? lineupEditor.benchKeys.indexOf(incoming) : -1;
      lineupEditor.slots[slotIdx] = incoming;
      if (bPos >= 0) {
        if (oldStarter) lineupEditor.benchKeys[bPos] = oldStarter;
        else lineupEditor.benchKeys.splice(bPos, 1);
      }
      lineupEditor.selectedBenchKey = null;
      lineupEditor.selectedSlot = null;
      renderLineupModal();
      return;
    }
    if (lineupEditor.selectedSlot === null) {
      lineupEditor.selectedSlot = slotIdx;
    } else if (lineupEditor.selectedSlot === slotIdx) {
      lineupEditor.selectedSlot = null;
    } else {
      // Intercambiar las posiciones de ambos puestos
      const a = lineupEditor.selectedSlot;
      const tmp = lineupEditor.slots[a];
      lineupEditor.slots[a] = lineupEditor.slots[slotIdx];
      lineupEditor.slots[slotIdx] = tmp;
      lineupEditor.selectedSlot = null;
    }
    renderLineupModal();
  }

  function lineupVacateSlot(slotIdx) {
    if (!lineupEditor || slotIdx < 0 || slotIdx >= 11) return;
    const oldStarter = lineupEditor.slots[slotIdx];
    lineupEditor.slots[slotIdx] = null;
    if (oldStarter && Array.isArray(lineupEditor.benchKeys) && !lineupEditor.benchKeys.includes(oldStarter)) {
      lineupEditor.benchKeys.unshift(oldStarter);
    }
    lineupEditor.selectedSlot = slotIdx;
    lineupEditor.selectedBenchKey = null;
    renderLineupModal();
  }

  function lineupClickBench(playerIdx) {
    if (!lineupEditor || lineupEditor.editFormationMode) return;
    const p = lineupEditor.allPlayers[playerIdx];
    if (!p) return;
    // Si ya hay un suplente/no convocado elegido y tocamos otro distinto: intercambiar entre banco y no convocados!
    if (lineupEditor.selectedBenchKey && lineupEditor.selectedBenchKey !== p.playerKey) {
      const kA = lineupEditor.selectedBenchKey;
      const kB = p.playerKey;
      const iA = lineupEditor.benchKeys.indexOf(kA);
      const iB = lineupEditor.benchKeys.indexOf(kB);
      if (iA >= 0 && iB < 0) lineupEditor.benchKeys[iA] = kB;
      else if (iB >= 0 && iA < 0) lineupEditor.benchKeys[iB] = kA;
      else if (iA >= 0 && iB >= 0) {
        const tmp = lineupEditor.benchKeys[iA];
        lineupEditor.benchKeys[iA] = lineupEditor.benchKeys[iB];
        lineupEditor.benchKeys[iB] = tmp;
      }
      lineupEditor.selectedBenchKey = null;
      renderLineupModal();
      return;
    }
    let targetSlot = lineupEditor.selectedSlot;
    if (targetSlot === null) {
      targetSlot = lineupEditor.slots.findIndex((k) => !k);
    }
    if (targetSlot < 0 || targetSlot === null) {
      lineupEditor.selectedBenchKey = lineupEditor.selectedBenchKey === p.playerKey ? null : p.playerKey;
      renderLineupModal();
      return;
    }
    const oldStarter = lineupEditor.slots[targetSlot];
    const bPos = lineupEditor.benchKeys.indexOf(p.playerKey);
    lineupEditor.slots[targetSlot] = p.playerKey;
    if (bPos >= 0) {
      if (oldStarter) lineupEditor.benchKeys[bPos] = oldStarter;
      else lineupEditor.benchKeys.splice(bPos, 1);
    }
    lineupEditor.selectedBenchKey = null;
    const nextEmpty = lineupEditor.slots.findIndex((k) => !k);
    lineupEditor.selectedSlot = nextEmpty >= 0 ? nextEmpty : null;
    renderLineupModal();
  }

  function lineupDragStart(ev, kind, index) {
    if (!ev || !ev.dataTransfer) return;
    ev.dataTransfer.effectAllowed = "move";
    ev.dataTransfer.setData("text/plain", JSON.stringify({ kind, index }));
  }

  function lineupDropOnSlot(ev, targetSlot) {
    if (!ev || !lineupEditor || targetSlot < 0 || targetSlot >= 11) return;
    ev.preventDefault();
    try {
      const raw = ev.dataTransfer.getData("text/plain");
      const data = JSON.parse(raw);
      if (data.kind === "slot" && typeof data.index === "number" && data.index >= 0 && data.index < 11) {
        if (data.index !== targetSlot) {
          const tmp = lineupEditor.slots[data.index];
          lineupEditor.slots[data.index] = lineupEditor.slots[targetSlot];
          lineupEditor.slots[targetSlot] = tmp;
        }
        lineupEditor.selectedSlot = null;
        lineupEditor.selectedBenchKey = null;
        renderLineupModal();
      } else if (data.kind === "bench" && typeof data.index === "number") {
        const p = lineupEditor.allPlayers[data.index];
        if (p) {
          const oldStarter = lineupEditor.slots[targetSlot];
          const bPos = Array.isArray(lineupEditor.benchKeys) ? lineupEditor.benchKeys.indexOf(p.playerKey) : -1;
          lineupEditor.slots[targetSlot] = p.playerKey;
          if (bPos >= 0) {
            if (oldStarter) lineupEditor.benchKeys[bPos] = oldStarter;
            else lineupEditor.benchKeys.splice(bPos, 1);
          }
          lineupEditor.selectedSlot = null;
          lineupEditor.selectedBenchKey = null;
          renderLineupModal();
        }
      }
    } catch (_) {}
  }

  function lineupDropOnBench(ev, benchPlayerIdx) {
    if (!ev || !lineupEditor) return;
    ev.preventDefault();
    try {
      const raw = ev.dataTransfer.getData("text/plain");
      const data = JSON.parse(raw);
      const benchP = lineupEditor.allPlayers[benchPlayerIdx];
      if (!benchP) return;
      if (data.kind === "slot" && typeof data.index === "number" && data.index >= 0 && data.index < 11) {
        const oldStarter = lineupEditor.slots[data.index];
        const bPos = Array.isArray(lineupEditor.benchKeys) ? lineupEditor.benchKeys.indexOf(benchP.playerKey) : -1;
        lineupEditor.slots[data.index] = benchP.playerKey;
        if (bPos >= 0) {
          if (oldStarter) lineupEditor.benchKeys[bPos] = oldStarter;
          else lineupEditor.benchKeys.splice(bPos, 1);
        }
        lineupEditor.selectedSlot = null;
        lineupEditor.selectedBenchKey = null;
        renderLineupModal();
      } else if (data.kind === "bench" && typeof data.index === "number" && Array.isArray(lineupEditor.benchKeys)) {
        const dragP = lineupEditor.allPlayers[data.index];
        if (dragP && dragP.playerKey !== benchP.playerKey) {
          const iA = lineupEditor.benchKeys.indexOf(dragP.playerKey);
          const iB = lineupEditor.benchKeys.indexOf(benchP.playerKey);
          if (iA >= 0 && iB < 0) lineupEditor.benchKeys[iA] = benchP.playerKey;
          else if (iB >= 0 && iA < 0) lineupEditor.benchKeys[iB] = dragP.playerKey;
          else if (iA >= 0 && iB >= 0) {
            const tmp = lineupEditor.benchKeys[iA];
            lineupEditor.benchKeys[iA] = lineupEditor.benchKeys[iB];
            lineupEditor.benchKeys[iB] = tmp;
          }
          lineupEditor.selectedBenchKey = null;
          renderLineupModal();
        }
      }
    } catch (_) {}
  }

  function lineupSortByNaturalPos() {
    if (!lineupEditor) return;
    const byKey = new Map(lineupEditor.allPlayers.map((p) => [p.playerKey, p]));
    const fieldPlayers = lineupEditor.slots.slice(1).map((k) => (k ? byKey.get(k) : null)).filter(Boolean);
    if (fieldPlayers.length === 0) return;
    const ordered = BG.Attributes.autoOrderPlayersToFormation(fieldPlayers, lineupEditor.formationName);
    for (let i = 0; i < 10; i++) {
      lineupEditor.slots[i + 1] = ordered[i] ? ordered[i].playerKey : null;
    }
    lineupEditor.selectedSlot = null;
    renderLineupModal();
  }

  function lineupAutoPick() {
    if (!lineupEditor || !BG.Attributes) return;
    const suspNames = Array.isArray(lineupEditor.suspendedObjs) ? lineupEditor.suspendedObjs.map((s) => s.player) : [];
    const formName = lineupEditor.formationName || "4.3.3 Saque inicial";
    let res = null;
    if (typeof BG.Attributes.computeBestXIByCurrentOvr === "function") {
      res = BG.Attributes.computeBestXIByCurrentOvr(lineupEditor.allPlayers, formName, suspNames);
    }
    if (res && Array.isArray(res.starters) && res.starters.filter(Boolean).length === 11) {
      lineupEditor.slots = res.starters.map((p) => (p ? p.playerKey : null));
      lineupEditor.benchKeys = (res.bench || []).slice(0, 7).map((p) => p.playerKey);
      lineupEditor.allPlayers = [...res.starters, ...(res.bench || []), ...(res.reserves || [])].filter(Boolean);
      const trB = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
      if (typeof window.showToast === "function") {
        window.showToast(`⚡ ${trB("Mejor 11 armado")} (${trB(formName)} • OVR ${res.avgOvr})`, "success");
      }
    }
    lineupEditor.selectedSlot = null;
    lineupEditor.selectedBenchKey = null;
    renderLineupModal();
  }

  function lineupClearDefault() {
    if (!lineupEditor) return;
    BG.Attributes.clearDefaultLineup(lineupEditor.teamName);
    delete slotCustomLineups[lineupEditor.slotKey];
    updateLineupBadges();
    renderLineupModal();
    if (typeof window.showToast === "function") {
      window.showToast(`Se quitó el 11 predeterminado de ${lineupEditor.teamName}`, "info");
    }
  }

  function lineupApply(saveAsDefault) {
    if (!lineupEditor || lineupEditor.slots.filter(Boolean).length !== 11 || !lineupEditor.slots[0]) return;
    const byKey = new Map(lineupEditor.allPlayers.map((p) => [p.playerKey, p]));
    const gkObj = byKey.get(lineupEditor.slots[0]);
    const outfieldObjs = lineupEditor.slots.slice(1).map((k) => byKey.get(k));
    if (!gkObj || outfieldObjs.some((p) => !p)) return;

    const benchObjs = (Array.isArray(lineupEditor.benchKeys) ? lineupEditor.benchKeys : [])
      .slice(0, 7)
      .map((k) => byKey.get(k))
      .filter(Boolean);
    const payload = {
      gk: gkObj.name,
      outfield: outfieldObjs.map((p) => p.name),
      bench: benchObjs.map((p) => p.name),
      formation: lineupEditor.formationName || "4.3.3 Saque inicial",
    };

    if (saveAsDefault) {
      BG.Attributes.saveDefaultLineup(lineupEditor.teamName, payload);
      Object.keys(slotCustomLineups).forEach((sk) => {
        if (slotCustomLineups[sk] && slotCustomLineups[sk].team === lineupEditor.teamName) {
          delete slotCustomLineups[sk];
        }
      });
      Object.entries(SLOT_SELECT_MAP).forEach(([sk, tSelId]) => {
        const tSel = el(tSelId);
        const fSel = SLOT_FORM_MAP[sk] ? el(SLOT_FORM_MAP[sk]) : null;
        if (tSel && fSel && tSel.value === lineupEditor.teamName) {
          if (Array.from(fSel.options).some((o) => o.value === payload.formation)) {
            fSel.value = payload.formation;
          }
        }
      });
      if (activeChamp && activeChamp.userTeam === lineupEditor.teamName) {
        activeChamp.userFormation = payload.formation;
        if (BG.Championship) BG.Championship.save(activeChamp);
      }
      if (typeof window.showToast === "function") {
        window.showToast(`⭐ 11 inicial, suplentes y formación de ${lineupEditor.teamName} guardados como predeterminados`, "success");
      }
    } else {
      slotCustomLineups[lineupEditor.slotKey] = {
        team: lineupEditor.teamName,
        gk: payload.gk,
        outfield: payload.outfield,
        bench: payload.bench,
        formation: payload.formation,
      };
      const formSelId = SLOT_FORM_MAP[lineupEditor.slotKey];
      const formSel = formSelId ? el(formSelId) : null;
      if (formSel && Array.from(formSel.options).some((o) => o.value === payload.formation)) {
        formSel.value = payload.formation;
      }
      if (typeof window.showToast === "function") {
        window.showToast(`✅ 11 inicial y posiciones de ${lineupEditor.teamName} aplicados para este partido`, "success");
      }
    }
    updateLineupBadges();
    closeLineupModal();
    if (window.StandaloneApp && typeof window.StandaloneApp.refreshClubEditorView === "function") {
      window.StandaloneApp.refreshClubEditorView();
    }
  }

  // ==================== CAMBIOS EN VIVO DURANTE EL PARTIDO (MÁX. 5 POR EQUIPO) ====================

  function getAllowedSubTeams(st) {
    if (!st) return [];
    if (st.mode === "2p") return [0, 1];
    if (st.mode === "online" && st.onlineRoom) return [st.onlineRoom.seat];
    return [1 - st.aiTeam];
  }

  function openSubsModal() {
    if (!matchState) return;
    const st = matchState;
    if (st.phase === "FULL_TIME") {
      if (typeof window.showToast === "function") window.showToast("El partido ya finalizó.", "info");
      return;
    }
    if (st.phase === "RESOLVING") {
      if (typeof window.showToast === "function") window.showToast("Esperá a que termine el movimiento actual para hacer cambios.", "info");
      return;
    }

    const allowed = getAllowedSubTeams(st);
    const defaultTeam = allowed.includes(st.phaseTeam) ? st.phaseTeam : allowed[0];

    subsEditor.wasPausedBefore = !!st.isPaused;
    if (st.mode !== "online") {
      st.isPaused = true;
    }
    subsEditor.open = true;
    subsEditor.teamIdx = defaultTeam;
    subsEditor.outBtnId = null;
    subsEditor.benchIdx = null;

    renderSubsModal();
    el("gameSubsOverlay")?.classList.remove("hidden");
    syncHud();
  }

  function closeSubsModal() {
    if (!subsEditor.open) return;
    subsEditor.open = false;
    subsEditor.outBtnId = null;
    subsEditor.benchIdx = null;
    el("gameSubsOverlay")?.classList.add("hidden");
    if (matchState) {
      if (matchState.mode !== "online") {
        matchState.isPaused = !!subsEditor.wasPausedBefore;
      }
      syncHud();
    }
  }

  function subsSelectTeam(teamIdx) {
    if (!matchState) return;
    const allowed = getAllowedSubTeams(matchState);
    if (!allowed.includes(teamIdx)) return;
    subsEditor.teamIdx = teamIdx;
    subsEditor.outBtnId = null;
    subsEditor.benchIdx = null;
    renderSubsModal();
  }

  function subsPickOut(btnId) {
    subsEditor.outBtnId = subsEditor.outBtnId === btnId ? null : btnId;
    renderSubsModal();
  }

  function subsPickIn(idx) {
    subsEditor.benchIdx = subsEditor.benchIdx === idx ? null : idx;
    renderSubsModal();
  }

  function renderSubsModal() {
    if (!matchState) return;
    const st = matchState;
    const allowed = getAllowedSubTeams(st);
    const tIdx = allowed.includes(subsEditor.teamIdx) ? subsEditor.teamIdx : allowed[0];
    subsEditor.teamIdx = tIdx;
    const team = st.teams[tIdx];
    const maxSubs = team.maxSubs || BG.Rules.MAX_SUBS_PER_MATCH || 3;
    const used = team.subsUsed || 0;
    const remaining = Math.max(0, maxSubs - used);

    const tabsEl = el("gameSubsTeamTabs");
    if (tabsEl) {
      tabsEl.innerHTML = allowed
        .map((idx) => {
          const t = st.teams[idx];
          const u = t.subsUsed || 0;
          const active = idx === tIdx;
          return `<button type="button" class="btn btn-xs ${active ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.subsSelectTeam(${idx})">
            <span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${t.palette.primary};margin-right:0.35rem;"></span>
            ${escapeHtml(t.name)} (${u}/${maxSubs})
          </button>`;
        })
        .join("");
    }

    const subTitleEl = el("gameSubsSubtitle");
    if (subTitleEl) {
      subTitleEl.textContent = `${team.name} • Cambios realizados: ${used}/${maxSubs} (${remaining} disponible${remaining === 1 ? "" : "s"}) • Los expulsados no pueden ser sustituidos.`;
    }

    const onField = st.buttons.filter((b) => b.team === tIdx);
    const bench = Array.isArray(team.bench) ? team.bench : [];
    const realBenchCount = bench.filter((p) => !p.isFictional).length;
    const fictBenchCount = bench.filter((p) => p.isFictional).length;

    const fieldHtml = onField
      .map((b) => {
        const disabled = b.expelled || remaining <= 0;
        const selected = subsEditor.outBtnId === b.id;
        return `<div class="game-player-row ${b.isGK ? "is-gk" : ""} ${selected ? "is-selected" : ""} ${disabled ? "is-disabled" : "is-clickable"}" ${disabled ? "" : `onclick="BotonGame.UI.subsPickOut('${escapeHtml(b.id)}')"`}>
          <div style="display:flex;align-items:center;gap:0.45rem;min-width:0;">
            <span style="font-family:monospace;font-weight:800;color:#38bdf8;min-width:24px;">#${escapeHtml(b.number)}</span>
            <div style="min-width:0;">
              <div style="font-weight:700;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ${escapeHtml(b.name)} ${b.isGK ? "🧤" : ""} ${b.yellowCards > 0 && !b.expelled ? "🟨" : ""}
              </div>
              <div style="font-size:0.7rem;color:#94a3b8;">${escapeHtml(b.pos)} • OVR ${b.puntaje} • ${escapeHtml(formatTopPosAttrs(b, b.pos))}</div>
            </div>
          </div>
          <div style="flex-shrink:0;font-size:0.72rem;font-weight:700;">
            ${b.expelled ? '<span style="color:#f87171;">🟥 Expulsado</span>' : selected ? '<span style="color:#f87171;">⬇️ Sale</span>' : '<span style="color:#94a3b8;">En cancha</span>'}
          </div>
        </div>`;
      })
      .join("");

    const benchHtml = bench
      .map((p, idx) => {
        const disabled = remaining <= 0;
        const selected = subsEditor.benchIdx === idx;
        return `<div class="game-player-row ${p.isGK ? "is-gk" : ""} ${selected ? "is-selected" : ""} ${disabled ? "is-disabled" : "is-clickable"}" ${disabled ? "" : `onclick="BotonGame.UI.subsPickIn(${idx})"`}>
          <div style="display:flex;align-items:center;gap:0.45rem;min-width:0;">
            <span style="font-family:monospace;font-weight:800;color:#34d399;min-width:24px;">#${escapeHtml(p.number)}</span>
            <div style="min-width:0;">
              <div style="font-weight:700;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ${escapeHtml(p.name)} ${p.isGK ? "🧤" : ""}
              </div>
              <div style="font-size:0.7rem;color:#94a3b8;">${escapeHtml(p.pos)} • OVR ${p.puntaje} • ${escapeHtml(formatTopPosAttrs(p, p.pos))}</div>
            </div>
          </div>
          <div style="flex-shrink:0;font-size:0.72rem;font-weight:700;">
            ${selected ? '<span style="color:#34d399;">⬆️ Entra</span>' : '<span style="color:#94a3b8;">Suplente</span>'}
          </div>
        </div>`;
      })
      .join("");

    const historyHtml =
      Array.isArray(team.substitutions) && team.substitutions.length > 0
        ? `<div style="margin-top:0.75rem;padding-top:0.6rem;border-top:1px solid rgba(148,163,184,0.18);">
            <div style="font-size:0.76rem;font-weight:700;color:#94a3b8;margin-bottom:0.35rem;">📋 Cambios realizados por ${escapeHtml(team.name)} (${used}/${maxSubs}):</div>
            <div style="display:flex;flex-wrap:wrap;gap:0.4rem;">
              ${team.substitutions
                .map(
                  (s) => `<span style="font-size:0.74rem;padding:0.2rem 0.5rem;border-radius:6px;background:rgba(30,41,59,0.8);border:1px solid rgba(148,163,184,0.2);color:#e2e8f0;">
                    <strong style="color:#94a3b8;">${s.stamp}</strong> ⬆️ #${escapeHtml(s.inNumber)} ${escapeHtml(s.inName)} / ⬇️ #${escapeHtml(s.outNumber)} ${escapeHtml(s.outName)}
                  </span>`
                )
                .join("")}
            </div>
          </div>`
        : "";

    const suspTeamHtml =
      Array.isArray(team.suspended) && team.suspended.length > 0
        ? `<div style="margin-top:0.65rem;padding:0.45rem 0.65rem;border-radius:8px;background:rgba(239,68,68,0.14);border:1px solid rgba(248,113,113,0.4);color:#fca5a5;font-size:0.75rem;">
            ⛔ <strong>Sancionados esta fecha (vuelven al cumplir pena):</strong>
            ${team.suspended.map((s) => `${escapeHtml(s.player || s)} (${s.remaining || 1}f)`).join(", ")}
          </div>`
        : "";

    const bodyEl = el("gameSubsBody");
    if (bodyEl) {
      bodyEl.innerHTML = `
        <div class="game-subs-grid">
          <div class="game-lineup-col">
            <div class="game-lineup-col-title">
              <span>⬇️ En Cancha (Elegí quién sale)</span>
              <span style="font-size:0.72rem;color:#94a3b8;">${onField.filter((b) => !b.expelled).length} activos</span>
            </div>
            <div class="game-lineup-list" style="max-height:44vh;">${fieldHtml}</div>
          </div>
          <div class="game-lineup-col">
            <div class="game-lineup-col-title">
              <span>⬆️ Suplentes (Elegí quién entra)</span>
            </div>
            <div class="game-lineup-list" style="max-height:44vh;">${benchHtml || '<div class="text-muted" style="font-size:0.8rem;">No quedan suplentes disponibles.</div>'}</div>
          </div>
        </div>
        ${suspTeamHtml}
        ${historyHtml}`;
    }

    const outBtn = onField.find((b) => b.id === subsEditor.outBtnId);
    const inPlayer = subsEditor.benchIdx !== null ? bench[subsEditor.benchIdx] : null;
    const canConfirm = !!(outBtn && inPlayer && remaining > 0);

    const footEl = el("gameSubsFooter");
    if (footEl) {
      footEl.innerHTML = `
        <div style="font-size:0.8rem;color:#cbd5e1;">
          ${
            remaining <= 0
              ? `<span style="color:#f87171;font-weight:700;">⛔ ${escapeHtml(team.name)} ya agotó sus ${maxSubs} cambios.</span>`
              : canConfirm
              ? `⬇️ <strong>#${escapeHtml(outBtn.number)} ${escapeHtml(outBtn.name)}</strong>  ⟶  ⬆️ <strong style="color:#34d399;">#${escapeHtml(inPlayer.number)} ${escapeHtml(inPlayer.name)}</strong>`
              : "Seleccioná un jugador en cancha (izquierda) y un suplente (derecha)."
          }
        </div>
        <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" onclick="BotonGame.UI.closeSubsModal()">Cerrar</button>
          <button type="button" class="btn btn-success btn-sm" style="font-weight:800;" ${canConfirm ? "" : "disabled"} onclick="BotonGame.UI.confirmSubstitution()">🔄 Confirmar Cambio</button>
        </div>`;
    }
  }

  function confirmSubstitution() {
    if (!matchState || subsEditor.outBtnId === null || subsEditor.benchIdx === null) return;
    const st = matchState;
    const tIdx = subsEditor.teamIdx;
    const res = BG.Rules.makeSubstitution(st, tIdx, subsEditor.outBtnId, subsEditor.benchIdx);
    if (!res.ok) {
      if (typeof window.showToast === "function") window.showToast(res.error || "No se pudo realizar el cambio", "error");
      return;
    }
    if (st.mode === "online" && BG.Online && BG.Online.sendSubstitution) {
      BG.Online.sendSubstitution(tIdx, subsEditor.outBtnId, res.incomingPlayer);
    }
    if (typeof window.showToast === "function") {
      window.showToast(`🔄 Cambio ${res.subsUsed}/${res.maxSubs}: #${res.newBtn.number} ${res.newBtn.shortName} por #${res.outBtn.number} ${res.outBtn.shortName}`, "success");
    }
    subsEditor.outBtnId = null;
    subsEditor.benchIdx = null;
    forceRenderNextFrame = true;
    renderSubsModal();
    syncHud();
  }

  function onBootstrapLoaded() {
    populateTeamSelectors();
    refreshAllFormationSelects();
    syncAllFormSelectsToTeams();
    applyEditionUiRules();
    syncQuickMatchCrests();
    if (BG.Championship) {
      activeChamp = BG.Championship.loadSaved();
    }
    reconcileActiveChampTeamName();
    renderHomeHub();
  }

  function syncAfterClubRename(oldName, newName) {
    if (!activeChamp && BG.Championship) {
      activeChamp = BG.Championship.loadSaved();
    }
    if (activeChamp && oldName && newName && oldName !== newName && BG.Championship && typeof BG.Championship.renameTeamInChamp === "function") {
      BG.Championship.renameTeamInChamp(activeChamp, oldName, newName);
    }
    renderHomeHub();
    syncQuickMatchCrests();
    if (activeChamp && el("gameSubView_champ") && !el("gameSubView_champ").classList.contains("hidden")) {
      renderChampionshipHub();
    }
  }

  function refreshClubViews() {
    if (!activeChamp && BG.Championship) {
      activeChamp = BG.Championship.loadSaved();
    }
    renderHomeHub();
    syncQuickMatchCrests();
    if (activeChamp || (el("gameSubView_champ") && !el("gameSubView_champ").classList.contains("hidden"))) {
      renderChampionshipHub();
    }
  }

  function buildMatchSummaryHtml(st) {
    const tr = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);
    const t0 = st.teams[0] || { name: "Equipo 1", score: 0 };
    const t1 = st.teams[1] || { name: "Equipo 2", score: 0 };
    const s0 = Number(t0.score) || 0;
    const s1 = Number(t1.score) || 0;
    const hasShootout = !!(st.shootout && st.shootout.winner !== null);
    const winIdx = hasShootout
      ? st.shootout.winner
      : (s0 > s1 ? 0 : (s1 > s0 ? 1 : -1));

    const ctxEl = el("gameMatchContextBadge");
    let ctxLabel = (ctxEl && !ctxEl.classList.contains("hidden") && ctxEl.textContent)
      ? ctxEl.textContent.trim()
      : "";
    if (!ctxLabel) {
      if (st.championshipCtx) {
        const sTag = st.championshipCtx.seasonNum > 1 ? `T${st.championshipCtx.seasonNum} • ` : "";
        ctxLabel = `🏆 ${sTag}${st.championshipCtx.stageName || tr("Campeonato")}`;
      } else if (st.mode === "online") {
        ctxLabel = "🌐 Online Ranked";
      } else {
        ctxLabel = `⚽ ${tr("Partido Amistoso")}`;
      }
    }

    const crestHtml = (name) => {
      const url = typeof window.getTeamBadgeUrl === "function" ? window.getTeamBadgeUrl(name) : "";
      return url
        ? `<img src="${escapeHtml(url)}" alt="${escapeHtml(name)}" class="ms-crest-img">`
        : `<span class="ms-crest-fallback">🛡️</span>`;
    };

    const events = Array.isArray(st.matchEvents) ? st.matchEvents : [];
    const renderGoalsFor = (ti) => {
      const list = events.filter((ev) => ev && (ev.type === "goal" || ev.type === "own_goal") && ev.teamIdx === ti);
      if (!list.length) return `<div class="ms-ev-empty">${escapeHtml(tr("Sin goles"))}</div>`;
      return list.map((ev) => {
        const min = ev.minute != null ? `${ev.minute}'` : "";
        const num = ev.number ? `#${escapeHtml(String(ev.number))} ` : "";
        const name = escapeHtml(ev.playerName || (ti === 0 ? t0.name : t1.name));
        const ogTag = ev.type === "own_goal" ? ` <span class="ms-ev-tag is-og">(${escapeHtml(tr("e/c"))})</span>` : "";
        return `<div class="ms-ev-item is-goal"><span class="ms-ev-icon">⚽</span><span class="ms-ev-min">${escapeHtml(min)}</span><span class="ms-ev-txt">${num}${name}${ogTag}</span></div>`;
      }).join("");
    };
    const renderCardsFor = (ti) => {
      const list = events.filter((ev) => ev && (ev.type === "yellow" || ev.type === "red") && ev.teamIdx === ti);
      if (!list.length) return `<div class="ms-ev-empty">${escapeHtml(tr("Sin tarjetas"))}</div>`;
      return list.map((ev) => {
        const isRed = ev.type === "red";
        const min = ev.minute != null ? `${ev.minute}'` : "";
        const num = ev.number ? `#${escapeHtml(String(ev.number))} ` : "";
        const name = escapeHtml(ev.playerName || "");
        const susp = (isRed && Number(ev.suspensionMatches) > 1)
          ? ` <span class="ms-ev-tag is-red">${Number(ev.suspensionMatches)} ${escapeHtml(tr("fechas"))}</span>`
          : "";
        return `<div class="ms-ev-item ${isRed ? "is-red" : "is-yellow"}"><span class="ms-ev-icon">${isRed ? "🟥" : "🟨"}</span><span class="ms-ev-min">${escapeHtml(min)}</span><span class="ms-ev-txt">${num}${name}${susp}</span></div>`;
      }).join("");
    };

    const shootoutHtml = hasShootout
      ? `<div class="ms-shootout-pill">🎯 ${escapeHtml(tr("Penales"))}: ${st.shootout.scores[0]} - ${st.shootout.scores[1]}</div>`
      : "";

    let onlinePillHtml = "";
    if (st.mode === "online" && st.onlineRoom) {
      const sumText = el("gameOnlinePostSummary")?.textContent?.trim() || "";
      if (sumText) onlinePillHtml = `<div class="ms-online-pill">${escapeHtml(sumText)}</div>`;
    }

    let footerHtml = "";
    if (st.championshipCtx) {
      const isKoDraw = st.championshipCtx.knockout && s0 === s1;
      const saveLbl = hasShootout
        ? `🏆 Guardar Resultado (${st.shootout.scores[0]}-${st.shootout.scores[1]} pen.) y Avanzar en el Campeonato`
        : isKoDraw
          ? "🎯 Definir por Penales y Avanzar en el Campeonato"
          : "🏆 Guardar Resultado, Simular Fecha y Volver al Campeonato";
      footerHtml = `
        <button type="button" class="btn btn-success btn-sm ms-cta-main" onclick="BotonGame.UI.finishChampionshipMatch()">${escapeHtml(tr(saveLbl))}</button>
        <button type="button" class="btn btn-outline btn-sm" onclick="BotonGame.UI.dismissMatchSummary()">${escapeHtml(tr("🎬 Ver mesa / Replays"))}</button>
      `;
    } else if (st.mode === "online" && st.onlineRoom) {
      const rep = st.onlineReport;
      const bo = (rep && rep.seriesBestOf) || st.onlineRoom.seriesBestOf || 1;
      const seriesDone = rep && rep.seriesWinner !== null && rep.seriesWinner !== undefined;
      const isNextBo3 = bo === 3 && !seriesDone;
      let rmLbl = isNextBo3
        ? `⚔️ Jugar Partido ${(st.onlineRoom.seriesGameNum || 1) + 1}/3`
        : tr("⚔️ Pedir Revancha");
      let rmDisabled = false;
      if (st.onlineRematchRequested) {
        rmLbl = tr("⏳ Esperando al rival...");
        rmDisabled = true;
      } else if (st.onlineOpponentWantsRematch) {
        rmLbl = isNextBo3 ? tr("🔥 Aceptar Siguiente Partido (Bo3)") : tr("🔥 ¡Aceptar Revancha!");
      }
      footerHtml = `
        <button type="button" class="btn btn-success btn-sm ms-cta-main" ${rmDisabled ? "disabled" : ""} onclick="BotonGame.UI.requestOnlineRematch()">${escapeHtml(rmLbl)}</button>
        <button type="button" class="btn btn-outline btn-sm" onclick="BotonGame.UI.backToSetup(true)">${escapeHtml(tr("← Lobby Online"))}</button>
        <button type="button" class="btn btn-outline btn-sm" onclick="BotonGame.UI.dismissMatchSummary()">${escapeHtml(tr("🎬 Ver mesa"))}</button>
      `;
    } else {
      footerHtml = `
        <button type="button" class="btn btn-success btn-sm ms-cta-main" onclick="BotonGame.UI.rematchCurrentQuickMatch()">${escapeHtml(tr("🔄 Jugar de Nuevo"))}</button>
        <button type="button" class="btn btn-outline btn-sm" onclick="BotonGame.UI.backToSetup(true)">${escapeHtml(tr("↩ Volver al Menú"))}</button>
        <button type="button" class="btn btn-outline btn-sm" onclick="BotonGame.UI.dismissMatchSummary()">${escapeHtml(tr("🎬 Ver mesa / Replays"))}</button>
      `;
    }

    return `
      <div class="match-summary-card" role="dialog" aria-modal="true" aria-label="${escapeHtml(tr("Resumen del Partido"))}">
        <div class="ms-head">
          <div class="ms-head-title">${escapeHtml(tr("🏁 FINAL DEL PARTIDO"))}</div>
          <div class="ms-head-ctx">${escapeHtml(ctxLabel)}</div>
          <button type="button" class="ms-close-btn" onclick="BotonGame.UI.dismissMatchSummary()" title="${escapeHtml(tr("Cerrar"))}" aria-label="${escapeHtml(tr("Cerrar"))}">✕</button>
        </div>

        <div class="ms-score-hero">
          <div class="ms-team-col${winIdx === 0 ? " is-winner" : ""}">
            ${crestHtml(t0.name)}
            <div class="ms-team-name">${escapeHtml(t0.name)}</div>
          </div>
          <div class="ms-score-center">
            <div class="ms-score-nums">
              <span class="${winIdx === 0 ? "is-win" : ""}">${s0}</span>
              <span class="ms-score-dash">-</span>
              <span class="${winIdx === 1 ? "is-win" : ""}">${s1}</span>
            </div>
            ${shootoutHtml}
          </div>
          <div class="ms-team-col${winIdx === 1 ? " is-winner" : ""}">
            ${crestHtml(t1.name)}
            <div class="ms-team-name">${escapeHtml(t1.name)}</div>
          </div>
        </div>

        ${onlinePillHtml}

        <div class="ms-events-grid">
          <div class="ms-events-col">
            <div class="ms-sec-title">${escapeHtml(tr("⚽ Goles"))}</div>
            ${renderGoalsFor(0)}
            <div class="ms-sec-title is-cards">${escapeHtml(tr("🟨🟥 Tarjetas"))}</div>
            ${renderCardsFor(0)}
          </div>
          <div class="ms-events-col">
            <div class="ms-sec-title">${escapeHtml(tr("⚽ Goles"))}</div>
            ${renderGoalsFor(1)}
            <div class="ms-sec-title is-cards">${escapeHtml(tr("🟨🟥 Tarjetas"))}</div>
            ${renderCardsFor(1)}
          </div>
        </div>

        <div class="ms-footer">
          ${footerHtml}
        </div>
      </div>
    `;
  }

  function renderMatchSummaryOverlay(st, force) {
    const overlay = el("gameMatchSummaryOverlay");
    if (!overlay || !st) return;
    const evs = Array.isArray(st.matchEvents) ? st.matchEvents : [];
    const rep = st.onlineReport;
    const so = st.shootout;
    const sig = [
      st.teams[0]?.score || 0,
      st.teams[1]?.score || 0,
      evs.length,
      so ? `${so.scores?.[0]}-${so.scores?.[1]}-${so.winner}` : "",
      rep ? `${rep.elo0}-${rep.elo1}-${rep.delta0}-${rep.delta1}-${rep.seriesWinner}` : "",
      st.onlineRematchRequested ? 1 : 0,
      st.onlineOpponentWantsRematch ? 1 : 0,
      window.BotonI18n && window.BotonI18n.getLang ? window.BotonI18n.getLang() : "",
    ].join("|");
    if (!force && overlay.dataset.msSig === sig) return;
    overlay.dataset.msSig = sig;
    overlay.innerHTML = buildMatchSummaryHtml(st);
  }

  function openMatchSummary() {
    if (!matchState || matchState.phase !== "FULL_TIME" || matchState.challenge) return;
    matchState._matchSummaryDismissed = false;
    const overlay = el("gameMatchSummaryOverlay");
    if (!overlay) return;
    renderMatchSummaryOverlay(matchState, true);
    overlay.classList.remove("hidden");
  }

  function dismissMatchSummary() {
    if (matchState) matchState._matchSummaryDismissed = true;
    el("gameMatchSummaryOverlay")?.classList.add("hidden");
  }

  async function rematchCurrentQuickMatch() {
    const st = matchState;
    if (!st || st.championshipCtx || st.mode === "online" || st.challenge) {
      await backToSetup(true);
      return;
    }
    const overlay = el("gameMatchSummaryOverlay");
    if (overlay) overlay.classList.add("hidden");
    const team1Name = st.teams[0]?.name;
    const team2Name = st.teams[1]?.name;
    const mode = st.mode === "2p" ? "2p" : "ai";
    const aiDifficulty = clamp(Number(st.aiDifficulty || el("gameAiDifficulty")?.value) || 3, 1, 5);
    const matchDurationMin = Number(st.matchDurationMin || el("gameMatchDuration")?.value) || 15;
    const form1 = el("gameForm1")?.value || "4.3.3 Saque inicial";
    const form2 = mode === "2p" ? (el("gameForm2")?.value || "4.3.3 Saque inicial") : "4.3.3 Saque inicial";
    const showAimArrow = st.showAimArrow !== false;
    if (!team1Name || !team2Name) {
      await backToSetup(true);
      return;
    }
    await launchConfiguredMatch({
      team1Name,
      team2Name,
      form1,
      form2,
      lineup1: getCustomLineupForSlot("quick1", team1Name),
      lineup2: mode === "2p" ? getCustomLineupForSlot("quick2", team2Name) : null,
      mode,
      aiTeam: 1,
      aiDifficulty,
      matchDurationMin,
      showAimArrow,
    });
  }

  // ==================== CAMPO DE ENTRENAMIENTO LIBRE (v1.23.0) ====================

  function switchQuickSubTab(sub) {
    const isTrain = sub === "training";
    el("btnQuickSub_match")?.classList.toggle("is-active", !isTrain);
    el("btnQuickSub_training")?.classList.toggle("is-active", isTrain);
    el("quickPanel_match")?.classList.toggle("hidden", isTrain);
    el("quickPanel_training")?.classList.toggle("hidden", !isTrain);
    if (isTrain) {
      const trSel = el("trainTeamSelect");
      const g1 = el("gameTeam1");
      if (trSel && g1 && (!trSel.value || !Array.from(trSel.options).some((o) => o.value === trSel.value)) && g1.value) {
        trSel.value = g1.value;
      }
      syncQuickMatchCrests();
    }
  }

  function selectTrainingDrill(drillId) {
    const inp = el("trainDrillId");
    if (inp) inp.value = drillId;
    document.querySelectorAll("#trainDrillsGrid .train-drill-card").forEach((card) => {
      card.classList.toggle("is-active", card.getAttribute("data-drill") === drillId);
    });
    if (BG.Training) {
      const d = BG.Training.getDrill(drillId);
      if (el("trainWallSelect")) el("trainWallSelect").value = String(d.defaultWall);
      if (el("trainGkSelect")) el("trainGkSelect").value = d.defaultGk;
      if (el("trainSquadSelect")) el("trainSquadSelect").value = String(d.defaultSquad);
      if (el("trainRepeatSelect")) el("trainRepeatSelect").value = d.defaultAutoRepeat ? "1" : "0";
    }
  }

  async function startTrainingSession() {
    if (!BG.Training) return;
    const equipos = getBootstrapTeams();
    const team1Name = el("trainTeamSelect")?.value || el("gameTeam1")?.value || (equipos[0] && (equipos[0].nombre || equipos[0])) || "Mostar Velez";
    const rivalCand = (equipos.find((e) => (e.nombre || e) !== team1Name) || {}).nombre || "World BC";
    const drillId = el("trainDrillId")?.value || "freekick";
    const wallCount = Number(el("trainWallSelect")?.value ?? 3);
    const gkMode = el("trainGkSelect")?.value || "smart";
    const squadCount = Number(el("trainSquadSelect")?.value || 1);
    const autoRepeat = el("trainRepeatSelect")?.value !== "0";
    const showAimArrow = el("trainShowArrowSetup") ? !!el("trainShowArrowSetup").checked : true;

    await launchConfiguredMatch({
      team1Name,
      team2Name: rivalCand,
      form1: "4.3.3 Saque inicial",
      form2: "4.3.3 Saque inicial",
      lineup1: getCustomLineupForSlot("quick1", team1Name),
      mode: "ai",
      aiTeam: 1,
      aiDifficulty: 3,
      matchDurationMin: 15,
      showAimArrow,
      trainingConfig: { drillId, wallCount, gkMode, squadCount, autoRepeat },
    });
  }

  function renderTrainingHudBar(st) {
    const bar = el("gameTrainingHudBar");
    if (!bar || !st || !st.training || !BG.Training) return;
    const trn = st.training;
    const trT = (s) => (window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s);

    const drillOpts = BG.Training.DRILLS.map((d) =>
      `<option value="${d.id}"${d.id === trn.drillId ? " selected" : ""}>${d.icon} ${escapeHtml(trT(d.title))}</option>`
    ).join("");

    const shooterBtns = (st.buttons || []).filter((b) => b.team === 0);
    const shooterOpts = shooterBtns.map((b) =>
      `<option value="${b.slot}"${Number(b.slot) === Number(trn.shooterSlot) ? " selected" : ""}>#${escapeHtml(b.number)} ${escapeHtml(b.shortName)} (${b.attrs ? b.attrs.angulo_borde : "-"})</option>`
    ).join("");

    const wallOpts = [0, 1, 2, 3, 4].map((n) =>
      `<option value="${n}"${Number(trn.wallCount) === n ? " selected" : ""}>🧱 ${trT("Barrera")}: ${n}</option>`
    ).join("");

    const gkLbl = trn.gkMode === "smart" ? `🤖 ${trT("Golero IA")}` : trn.gkMode === "static" ? `🧤 ${trT("Golero Fijo")}` : `🚫 ${trT("Sin Golero")}`;
    const cornerBtn = trn.drillId === "corner"
      ? `<button type="button" class="btn btn-outline btn-xs trn-hud-btn" onclick="BotonGame.UI.trainingToggleCornerSide()">🚩 ${trn.cornerSide === "bottom" ? "↓" : "↑"}</button>`
      : "";
    const noteHtml = trn.lastNote ? `<span class="trn-hud-note">${escapeHtml(trn.lastNote)}</span>` : "";

    bar.innerHTML = `
      <div class="trn-hud-group">
        <select class="trn-hud-sel" onchange="BotonGame.UI.trainingSetDrill(this.value)">${drillOpts}</select>
        <select class="trn-hud-sel" title="Ejecutante (ángulo borde)" onchange="BotonGame.UI.trainingSetShooter(this.value)">${shooterOpts}</select>
        <select class="trn-hud-sel" onchange="BotonGame.UI.trainingSetWall(this.value)">${wallOpts}</select>
        <button type="button" class="btn btn-outline btn-xs trn-hud-btn" onclick="BotonGame.UI.trainingCycleGk()">${escapeHtml(gkLbl)}</button>
        <select class="trn-hud-sel" onchange="BotonGame.UI.trainingSetSquadCount(this.value)">
          <option value="1"${trn.squadCount === 1 ? " selected" : ""}>👤 1</option>
          <option value="3"${trn.squadCount === 3 ? " selected" : ""}>👥 3</option>
          <option value="11"${trn.squadCount === 11 ? " selected" : ""}>🏟️ 11</option>
        </select>
        ${cornerBtn}
      </div>
      <div class="trn-hud-group">
        <button type="button" class="btn btn-xs trn-hud-btn ${trn.arrangeMode ? "btn-warning" : "btn-outline"}" title="${escapeHtml(trT("Mover libremente jugadores y pelota (Tecla M o Clic derecho)"))}" onclick="BotonGame.UI.trainingToggleArrange()">${escapeHtml(trT(trn.arrangeMode ? "✅ Listo para tirar" : "✋ Mover jugadores"))}</button>
        <button type="button" class="btn btn-xs trn-hud-btn ${trn.autoRepeat ? "btn-primary" : "btn-outline"}" onclick="BotonGame.UI.trainingToggleAutoRepeat()">${escapeHtml(trT(trn.autoRepeat ? "Auto-repetir" : "Continuo"))}</button>
        <button type="button" class="btn btn-success btn-xs trn-hud-btn" title="${escapeHtml(trT("Volver a la posición inicial (Tecla R)"))}" onclick="BotonGame.UI.trainingRepeatShot()">🔄 ${escapeHtml(trT("Reiniciar jugada"))}</button>
        <span class="trn-hud-stats">⚽ ${trn.goals}/${trn.shots} • 🔥 ${trn.streak}</span>
        ${noteHtml}
        <button type="button" class="btn btn-outline btn-xs trn-hud-btn" title="${escapeHtml(trT("Reiniciar contador"))}" onclick="BotonGame.UI.trainingResetStats()">↺ 0/0</button>
      </div>
    `;
  }

  function trainingSetDrill(drillId) { if (matchState && matchState.training && BG.Training) { BG.Training.setDrill(matchState, drillId); forceRenderNextFrame = true; syncHud(); } }
  function trainingSetShooter(slotIdx) { if (matchState && matchState.training && BG.Training) { BG.Training.setShooterSlot(matchState, slotIdx); forceRenderNextFrame = true; syncHud(); } }
  function trainingSetWall(count) { if (matchState && matchState.training && BG.Training) { BG.Training.setWallCount(matchState, count); forceRenderNextFrame = true; syncHud(); } }
  function trainingCycleGk() { if (matchState && matchState.training && BG.Training) { BG.Training.cycleGkMode(matchState); forceRenderNextFrame = true; syncHud(); } }
  function trainingSetSquadCount(count) { if (matchState && matchState.training && BG.Training) { BG.Training.setSquadCount(matchState, count); forceRenderNextFrame = true; syncHud(); } }
  function trainingToggleAutoRepeat() { if (matchState && matchState.training && BG.Training) { BG.Training.toggleAutoRepeat(matchState); syncHud(); } }
  function trainingToggleArrange() { if (matchState && matchState.training && BG.Training) { BG.Training.toggleArrangeMode(matchState); forceRenderNextFrame = true; syncHud(); } }
  function trainingToggleCornerSide() { if (matchState && matchState.training && BG.Training) { BG.Training.toggleCornerSide(matchState); forceRenderNextFrame = true; syncHud(); } }
  function trainingRepeatShot() { if (matchState && matchState.training && BG.Training) { BG.Training.restoreSnapshot(matchState); forceRenderNextFrame = true; syncHud(); } }
  function trainingResetStats() { if (matchState && matchState.training && BG.Training) { BG.Training.resetStats(matchState); syncHud(); } }

  function refreshForLanguageChange() {
    const safeRun = (fn) => {
      try { fn(); } catch (_) {}
    };
    safeRun(() => renderHomeHub());
    safeRun(() => renderAiMemoryBanner());
    safeRun(() => refreshAllFormationSelects());
    safeRun(() => updateLineupBadges());
    safeRun(() => syncQuickMatchCrests());
    safeRun(() => renderDlcStorePanel());
    safeRun(() => renderOnlineRewardsPanel(lastOnlineBoardRes || {}));
    safeRun(() => renderOnlineMissionsPanel(lastOnlineBoardRes || {}));
    safeRun(() => renderChallengesHub());
    if (activeChamp || (el("gameSubView_champ") && !el("gameSubView_champ").classList.contains("hidden"))) {
      safeRun(() => renderChampionshipHub());
    }
    if (lineupEditor && el("modalGameLineup") && el("modalGameLineup").open) {
      safeRun(() => renderLineupModal());
    }
    if (matchState) {
      safeRun(() => syncHud());
      if (matchState.training && BG.Training) {
        safeRun(() => { BG.Training.refreshBanner(matchState); renderTrainingHudBar(matchState); });
      }
      if (matchState.phase === "FULL_TIME" && !matchState.challenge && !matchState.training && !matchState._matchSummaryDismissed) {
        safeRun(() => renderMatchSummaryOverlay(matchState, true));
      }
    }
  }

  BG.UI = {
    init,
    refreshForLanguageChange,
    renderHomeHub,
    renderChampionshipHub,
    refreshClubViews,
    syncAfterClubRename,
    onBootstrapLoaded,
    switchSetupView,
    openPrestigeShop,
    setRewardsTab,
    renderDlcStorePanel,
    equipDlcBundle,
    toggleDlcPreview,
    setShopCategory,
    rerollDailyMission,
    startNewMatch,
    backToSetup,
    toggleFullscreen,
    setCameraMode,
    toggleButtonSkin,
    applySelectedQuickFormation,
    saveCurrentQuickFormation,
    deleteSelectedQuickFormation,
    confirmCurrentPhase,
    autoArrangeCurrentPhase,
    callCoinToss,
    tossChoice,
    toggleAimArrow,
    togglePauseClock,
    resetAiMemory,
    openLineupModal,
    openLineupModalForTeam,
    closeLineupModal,
    lineupChangeFormation,
    lineupClearSelection,
    lineupClickSlot,
    lineupVacateSlot,
    lineupClickBench,
    lineupDragStart,
    lineupDropOnSlot,
    lineupDropOnBench,
    lineupHoverSlot,
    lineupSetEditFormationMode,
    lineupToggleZoom,
    lineupToggleLabels,
    lineupToggleKickoffGuide,
    lineupStartFreeDrag,
    lineupSaveFormation,
    lineupResetOrDeleteFormation,
    refreshAllFormationSelects,
    lineupSortByNaturalPos,
    lineupAutoPick,
    lineupClearDefault,
    lineupApply,
    openSubsModal,
    closeSubsModal,
    subsSelectTeam,
    subsPickOut,
    subsPickIn,
    confirmSubstitution,
    toggleReplayPanel,
    playSelectedReplay,
    setReplaySpeed,
    toggleReplayPause,
    seekReplay,
    closeReplay,
    setOnlineTab,
    saveOnlineNickname,
    refreshOnlineLobby,
    refreshOnlineLeaderboard,
    unlockOnlineCosmetic,
    equipOnlineCosmetic,
    quickMatchOnline,
    joinPublicLobbyRoom,
    requestOnlineRematch,
    createOnlineRoom,
    createPublicOnlineRoom,
    joinOnlineRoom,
    copyOnlineCode,
    copyOnlineInviteLink,
    cancelOnlineRoom,
    createChampionship,
    resetChampionship,
    setChampTab,
    setChampMatchesSub,
    setChampStatsSub,
    setChampScorerFilter,
    setChampStatsTeamFilter,
    setCareerDivView,
    selectCareerComp,
    setCareerHistSub,
    startNextCareerSeason,
    setChampResultsFilter,
    champRandomizeTeams,
    champClearSelectedTeams,
    champToggleTeam,
    renderChampTeamsPicker,
    playNextChampionshipMatch,
    finishChampionshipMatch,
    simulateChampionshipRound,
    selectTableTheme,
    cycleTableTheme,
    openThemeModal,
    closeThemeModal,
    openBallPickerModal,
    closeBallPickerModal,
    dismissEventBanner,
    openMatchSummary,
    dismissMatchSummary,
    rematchCurrentQuickMatch,
    toggleEventsLogMode,
    setBallPickerTab,
    cycleBallSkin,
    setChallengeCategory,
    startChallenge,
    retryActiveChallenge,
    nextChallenge,
    exitChallengeToHub,
    switchQuickSubTab,
    selectTrainingDrill,
    startTrainingSession,
    trainingSetDrill,
    trainingSetShooter,
    trainingSetWall,
    trainingCycleGk,
    trainingSetSquadCount,
    trainingToggleAutoRepeat,
    trainingToggleArrange,
    trainingToggleCornerSide,
    trainingRepeatShot,
    trainingResetStats,
    syncQuickMatchCrests,
  };
})(window.BotonGame);
