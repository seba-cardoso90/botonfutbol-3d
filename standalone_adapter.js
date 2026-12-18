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

  // ==================== TOAST NOTIFICATIONS ====================
  window.showToast = function (message, type) {
    const container = document.getElementById("toastContainer");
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

  function getTrainingCost(rating) {
    const r = Math.round(Number(rating) || CUSTOM_CLUB_START_RATING);
    if (r >= CUSTOM_CLUB_MAX_RATING) return null;
    if (r < 70) return 2;
    if (r < 80) return 3;
    if (r < 87) return 5;
    return 8;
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
    { num: "14", pos: "Volante", name: "Volante Suplente" },
    { num: "15", pos: "Mediocampista", name: "Medio Suplente" },
    { num: "16", pos: "Delantero", name: "Delantero Suplente" },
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
      <div class="club-evo-sub">+2 PE por partido • +2 por victoria • +1 por valla invicta • Suba automática cada 5 goles o 3 vallas invictas</div>`;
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

  function renderRosterRows(roster) {
    const box = document.getElementById("clubEditorRosterRows");
    if (!box) return;
    const club = editingCustomIdx >= 0 ? customClubs[editingCustomIdx] : null;
    const pe = club ? (club.trainingPoints || 0) : 0;
    const positions = ["Arquero", "Defensa", "Lateral", "Volante", "Mediocampista", "Extremo", "Delantero"];
    const rows = roster && roster.length ? roster : DEFAULT_ROSTER_TEMPLATE.map((r, i) => ({
      numero_actual: r.num,
      nombre_completo: r.name,
      posicion_actual: r.pos,
      puntaje: starterInitialRating(i, r.pos),
      careerGoals: 0,
      careerCleanSheets: 0,
    }));

    box.innerHTML = rows
      .map((p, i) => {
        const opts = positions
          .map((pos) => `<option value="${pos}"${(p.posicion_actual || "Volante") === pos ? " selected" : ""}>${pos}</option>`)
          .join("");
        const rat = Math.max(50, Math.min(CUSTOM_CLUB_MAX_RATING, Math.round(Number(p.puntaje) || starterInitialRating(i, p.posicion_actual))));
        const cost = getTrainingCost(rat);
        const tierCls = rat >= 85 ? "is-gold" : rat >= 74 ? "is-blue" : "is-base";
        const statTip = isGkPos(p.posicion_actual)
          ? `🧤 ${p.careerCleanSheets || 0} vallas • ${p.csBank || 0}/3 próx.`
          : `⚽ ${p.careerGoals || 0} goles • ${p.goalsBank || 0}/5 próx.`;
        let trainHtml = "";
        if (!club) {
          trainHtml = `<button type="button" class="btn-train-player" disabled title="Guardá el club primero">Nv.${rat}</button>`;
        } else if (cost === null) {
          trainHtml = `<button type="button" class="btn-train-player is-max" disabled>✓ MAX</button>`;
        } else {
          const canAfford = pe >= cost;
          trainHtml = `<button type="button" class="btn-train-player ${canAfford ? "can-train" : ""}" ${canAfford ? "" : "disabled"} onclick="StandaloneApp.trainCustomPlayer(${i})" title="${statTip}">+1 (${cost} PE)</button>`;
        }
        return `
          <input type="text" class="form-control" data-field="num" data-idx="${i}" value="${escapeHtml(p.numero_actual || String(i + 1))}" maxlength="3" style="padding:0.25rem 0.35rem;font-size:0.76rem;text-align:center;">
          <input type="text" class="form-control" data-field="name" data-idx="${i}" value="${escapeHtml(p.nombre_completo || "")}" maxlength="30" placeholder="Nombre del jugador" style="padding:0.25rem 0.45rem;font-size:0.76rem;">
          <select class="form-control" data-field="pos" data-idx="${i}" style="padding:0.25rem 0.3rem;font-size:0.74rem;">${opts}</select>
          <span class="club-rating-badge ${tierCls}" title="${escapeHtml(statTip)}">${rat}</span>
          ${trainHtml}
        `;
      })
      .join("");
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
    pendingCrestDataUrl = "";
    const nameIn = document.getElementById("clubEditorName");
    if (nameIn) nameIn.value = "";
    const delBtn = document.getElementById("btnDeleteCustomClub");
    if (delBtn) delBtn.classList.add("hidden");
    updateCrestPreview();
    renderClubEditorEvoBar();
    renderRosterRows(null);
    renderCustomClubList();
  }

  function selectCustomClub(idx) {
    const c = customClubs[idx];
    if (!c) return;
    editingCustomIdx = idx;
    pendingCrestDataUrl = c.escudo || "";
    const nameIn = document.getElementById("clubEditorName");
    if (nameIn) nameIn.value = c.nombre || "";
    const delBtn = document.getElementById("btnDeleteCustomClub");
    if (delBtn) delBtn.classList.remove("hidden");
    updateCrestPreview();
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
    const prevRoster = existingClub && Array.isArray(existingClub.jugadores) ? existingClub.jugadores : [];

    const box = document.getElementById("clubEditorRosterRows");
    const nums = box ? box.querySelectorAll('[data-field="num"]') : [];
    const names = box ? box.querySelectorAll('[data-field="name"]') : [];
    const poss = box ? box.querySelectorAll('[data-field="pos"]') : [];
    const roster = [];
    for (let i = 0; i < names.length; i++) {
      const pName = String(names[i].value || "").trim();
      if (!pName) continue;
      const pPos = (poss[i] && poss[i].value) || "Volante";
      const prevP = prevRoster[i] || prevRoster.find((rp) => normKey(rp.nombre_completo) === normKey(pName)) || null;
      roster.push({
        nombre_completo: pName,
        club_actual: clubName,
        numero_actual: String((nums[i] && nums[i].value) || i + 1).trim(),
        posicion_actual: pPos,
        foto: (prevP && prevP.foto) || "",
        puntaje: prevP && Number.isFinite(Number(prevP.puntaje)) ? Number(prevP.puntaje) : starterInitialRating(i, pPos),
        careerGoals: prevP ? (Number(prevP.careerGoals) || 0) : 0,
        goalsBank: prevP ? (Number(prevP.goalsBank) || 0) : 0,
        careerCleanSheets: prevP ? (Number(prevP.careerCleanSheets) || 0) : 0,
        csBank: prevP ? (Number(prevP.csBank) || 0) : 0,
      });
    }
    if (roster.length < 11) {
      window.showToast("El plantel necesita al menos 11 jugadores con nombre.", "warning");
      return;
    }

    const record = {
      nombre: clubName,
      escudo: pendingCrestDataUrl || "",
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
    renderClubEditorEvoBar();
    renderRosterRows(record.jugadores);
    renderCustomClubList();
    const delBtn = document.getElementById("btnDeleteCustomClub");
    if (delBtn) delBtn.classList.remove("hidden");
    if (window.BotonGame && window.BotonGame.Achievements && typeof window.BotonGame.Achievements.onCustomClubSaved === "function") {
      window.BotonGame.Achievements.onCustomClubSaved();
    }
    window.showToast(`✅ Club "${clubName}" (Nv. ${record.nivel}) guardado y listo para jugar.`, "success");
  }

  function trainCustomPlayer(playerIdx) {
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
      return;
    }
    if ((club.trainingPoints || 0) < cost) {
      window.showToast(`Necesitás ${cost} PE para mejorar a este jugador (tenés ${club.trainingPoints || 0} PE).`, "warning");
      return;
    }
    club.trainingPoints -= cost;
    p.puntaje = Math.min(CUSTOM_CLUB_MAX_RATING, (Number(p.puntaje) || CUSTOM_CLUB_START_RATING) + 1);
    recomputeClubRating(club);
    saveCustomClubsToStorage();
    rebuildClubIndex();
    refreshGameSelectors();
    renderClubEditorEvoBar();
    renderRosterRows(club.jugadores);
    renderCustomClubList();
    window.showToast(`📈 ${p.nombre_completo} subió a ${p.puntaje} (Club Nv. ${club.nivel})`, "success");
  }

  function recordCustomClubMatch({ teamName, won, cleanSheet, scorerEntries, gkName }) {
    const key = normKey(teamName);
    const club = customClubs.find((c) => normKey(c.nombre) === key);
    if (!club) return null;
    normalizeCustomClub(club);
    const peGained = 2 + (won ? 2 : 0) + (cleanSheet ? 1 : 0);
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
        while (player.goalsBank >= 5 && player.puntaje < CUSTOM_CLUB_MAX_RATING) {
          player.goalsBank -= 5;
          player.puntaje += 1;
          levelUps.push({ name: player.nombre_completo, newRating: player.puntaje, reason: "5 goles" });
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
        while (gk.csBank >= 3 && gk.puntaje < CUSTOM_CLUB_MAX_RATING) {
          gk.csBank -= 3;
          gk.puntaje += 1;
          levelUps.push({ name: gk.nombre_completo, newRating: gk.puntaje, reason: "3 vallas invictas" });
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
    const peGained = kind === "title" ? 15 : 10;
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
    const removed = customClubs.splice(editingCustomIdx, 1)[0];
    saveCustomClubsToStorage();
    rebuildClubIndex();
    refreshGameSelectors();
    startNewCustomClub();
    window.showToast(`🗑️ Club "${removed.nombre}" eliminado.`, "info");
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
    const msg = String((msgEl && msgEl.value) || "").trim();
    const tr = (k, fb) => (window.BotonI18n ? window.BotonI18n.t(k) : fb);
    if (!msg) {
      window.showToast(tr("fb_empty", "Escribí un breve comentario antes de copiar."), "warning");
      return;
    }
    const report = [
      "=== BotónFútbol 3D — Feedback ===",
      `Tipo: ${(typeEl && typeEl.value) || "General"}`,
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
      closeFeedbackModal();
    } catch (_) {
      const copyPrompt = window.BotonI18n ? window.BotonI18n.tr("Copiá este reporte:") : "Copiá este reporte:";
      window.prompt(copyPrompt, report);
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
    window.showToast("📲 ¡BotónFútbol 3D instalado en tu dispositivo!", "success");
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

    // Mostrar tip de tutorial solo la primera vez que entra un tester nuevo
    try {
      if (!localStorage.getItem("botonfutbol_seen_welcome_v1")) {
        localStorage.setItem("botonfutbol_seen_welcome_v1", "1");
        setTimeout(() => {
          window.showToast("👋 ¡Bienvenido! Tocá '📖 Cómo Jugar' arriba para ver los controles y reglas.", "info");
        }, 700);
      }
    } catch (_) {}
  }

  window.StandaloneApp = {
    init,
    openClubEditor,
    openClubEditorFor,
    closeClubEditor,
    startNewCustomClub,
    selectCustomClub,
    onCustomCrestFile,
    saveCustomClub,
    deleteCustomClub,
    trainCustomPlayer,
    recordCustomClubMatch,
    recordCustomClubMilestone,
    getCustomClubMeta,
    openHelpModal,
    closeHelpModal,
    switchHelpTab,
    openFeedbackModal,
    closeFeedbackModal,
    copyFeedbackReport,
    promptInstallPwa,
    closeInstallModal,
    toggleArenaControls,
    applyPendingUpdate,
  };

  document.addEventListener("DOMContentLoaded", init);
})();
