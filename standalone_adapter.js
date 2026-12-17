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

  // ==================== GESTIÓN DE CLUBES OFFLINE ====================
  function loadCustomClubs() {
    try {
      const raw = localStorage.getItem(CUSTOM_CLUBS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      customClubs = Array.isArray(parsed) ? parsed : [];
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
      equipos.push({
        nombre: c.nombre,
        escudo: c.escudo || "",
        apodo: c.apodo || "",
        nivel: Math.max(1, Math.min(100, Number(c.nivel) || 74)),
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
        return `
          <div class="club-list-item${idx === editingCustomIdx ? " active" : ""}" onclick="StandaloneApp.selectCustomClub(${idx})">
            <span style="display:flex;align-items:center;gap:0.4rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
              ${badge} <span>${escapeHtml(c.nombre)}</span>
            </span>
            <span style="font-size:0.7rem;color:#94a3b8;">${(c.jugadores || []).length}j</span>
          </div>
        `;
      })
      .join("");
  }

  function renderRosterRows(roster) {
    const box = document.getElementById("clubEditorRosterRows");
    if (!box) return;
    const positions = ["Arquero", "Defensa", "Lateral", "Volante", "Mediocampista", "Extremo", "Delantero"];
    const rows = roster && roster.length ? roster : DEFAULT_ROSTER_TEMPLATE.map((r) => ({
      numero_actual: r.num,
      nombre_completo: r.name,
      posicion_actual: r.pos,
    }));

    box.innerHTML = rows
      .map((p, i) => {
        const opts = positions
          .map((pos) => `<option value="${pos}"${(p.posicion_actual || "Volante") === pos ? " selected" : ""}>${pos}</option>`)
          .join("");
        return `
          <input type="text" class="form-control" data-field="num" data-idx="${i}" value="${escapeHtml(p.numero_actual || String(i + 1))}" maxlength="3" style="padding:0.28rem 0.4rem;font-size:0.78rem;text-align:center;">
          <input type="text" class="form-control" data-field="name" data-idx="${i}" value="${escapeHtml(p.nombre_completo || "")}" maxlength="30" placeholder="Nombre del jugador" style="padding:0.28rem 0.5rem;font-size:0.78rem;">
          <select class="form-control" data-field="pos" data-idx="${i}" style="padding:0.28rem 0.35rem;font-size:0.76rem;">${opts}</select>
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

    const box = document.getElementById("clubEditorRosterRows");
    const nums = box ? box.querySelectorAll('[data-field="num"]') : [];
    const names = box ? box.querySelectorAll('[data-field="name"]') : [];
    const poss = box ? box.querySelectorAll('[data-field="pos"]') : [];
    const roster = [];
    for (let i = 0; i < names.length; i++) {
      const pName = String(names[i].value || "").trim();
      if (!pName) continue;
      roster.push({
        nombre_completo: pName,
        club_actual: clubName,
        numero_actual: String((nums[i] && nums[i].value) || i + 1).trim(),
        posicion_actual: (poss[i] && poss[i].value) || "Volante",
        foto: "",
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
      jugadores: roster,
    };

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
    renderCustomClubList();
    const delBtn = document.getElementById("btnDeleteCustomClub");
    if (delBtn) delBtn.classList.remove("hidden");
    if (window.BotonGame && window.BotonGame.Achievements && typeof window.BotonGame.Achievements.onCustomClubSaved === "function") {
      window.BotonGame.Achievements.onCustomClubSaved();
    }
    window.showToast(`✅ Club "${clubName}" guardado y listo para jugar.`, "success");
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
      renderCustomClubList();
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
    closeClubEditor,
    startNewCustomClub,
    selectCustomClub,
    onCustomCrestFile,
    saveCustomClub,
    deleteCustomClub,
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
