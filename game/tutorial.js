/**
 * ButtonPitch 3D — Tutorial Interactivo con Burbujas Conversacionales (v1.10.0)
 * - Dos recorridos guiados cortos (Menú Principal + Primer Partido)
 * - Estilo burbuja de chat/conversación con cola direccional y halo luminoso
 * - Permite "Omitir ahora" (no vuelve a salir en esta sesión) o "No volver a mostrar" (permanente)
 */
window.BotonGame = window.BotonGame || {};

(function (BG) {
  "use strict";

  const NEVER_KEY = "botonfutbol_tutorial_never_v1";
  const DONE_KEYS = {
    home: "botonfutbol_tutorial_home_done_v1",
    match: "botonfutbol_tutorial_match_done_v1",
  };
  const sessionSkipped = { home: false, match: false };

  const TOURS = {
    home: [
      {
        selector: "#gameHomeProgressionStrip",
        title: "👋 ¡Bienvenido a ButtonPitch 3D!",
        text: "Acá ves tu Nivel, tus ⭐ Prestigio y tu misión diaria. Ganás puntos en todos los modos (Offline u Online).",
      },
      {
        selector: ".home-mode-grid",
        title: "🎮 Elegí cómo jugar",
        text: "Partido Rápido, Campeonatos (3 Ligas + Copa Nacional), 28 Desafíos para entrenar y Online con Ranking Mundial.",
      },
      {
        selector: "#btnHomeShop",
        title: "⭐ Tienda 3D sin pagos extra",
        text: "Canjeá tus estrellas por pelotas, festejos de gol 3D, acabados de botón, arcos, banderines y estadios nuevos.",
      },
      {
        selector: "#btnHomeMyClubs",
        title: "🛡️ Tu propio Club",
        text: "Creá tu club, diseñá el escudo, elegí tu 11 titular y entrená atributo por atributo con tus PE.",
      },
      {
        selector: 'button[data-i18n="btn_help"]',
        title: "📖 Reglamento y ayuda",
        text: "Consultá las reglas oficiales, la guía de los 8 atributos o repetí este tutorial cuando quieras.",
      },
    ],
    match: [
      {
        selector: ".game-scoreboard",
        title: "⏱️ Marcador y reloj",
        text: "Acá seguís el resultado, el tiempo del partido y el cronómetro de turno para que cada jugada tenga ritmo.",
      },
      {
        selector: "#gameArenaWrap",
        title: "🎯 Cómo disparar",
        text: "Hacé clic (o tocá) tu botón y arrastrá hacia atrás como una gomera. Soltá para patear con esa dirección y fuerza.",
      },
      {
        selector: "#gameSelectedBtnInfo",
        title: "📏 8 atributos físicos reales",
        text: "Cada botón tiene su propio diámetro, altura, peso y ángulo del borde. El golero tiene ángulo 1 (siempre raso).",
      },
      {
        selector: ".game-phase-banner",
        title: "📣 Turnos y pelotas paradas",
        text: "Este panel te indica de quién es el turno, qué pelota parada se cobra y cuándo pulsar Confirmar.",
      },
      {
        selector: "#btnArenaSystemMenu",
        title: "⚙️ Opciones y paneles",
        text: "Usá la barra superior para cambiar vista, estilo o pausar, abrí ⚙️ para sistema y flecha, y minimizá los paneles laterales para agrandar la mesa.",
      },
    ],
  };

  let activeTour = null;
  let stepIdx = 0;
  let layerEl = null;
  let spotlightEl = null;
  let bubbleEl = null;
  let resizeBound = false;

  function tr(s) {
    return window.BotonI18n && typeof window.BotonI18n.tr === "function" ? window.BotonI18n.tr(s) : s;
  }

  function isNeverShow() {
    try {
      return localStorage.getItem(NEVER_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function isDone(tourId) {
    try {
      return localStorage.getItem(DONE_KEYS[tourId]) === "1";
    } catch (_) {
      return false;
    }
  }

  function markDone(tourId) {
    try {
      localStorage.setItem(DONE_KEYS[tourId], "1");
    } catch (_) {}
  }

  function ensureLayer() {
    if (layerEl) return;
    layerEl = document.createElement("div");
    layerEl.id = "coachTutorialLayer";
    layerEl.className = "coach-tutorial-layer hidden";
    layerEl.innerHTML = `
      <div class="coach-backdrop" onclick="BotonGame.Tutorial.next()"></div>
      <div class="coach-spotlight"></div>
      <div class="coach-bubble" role="dialog" aria-live="polite">
        <div class="coach-bubble-tail"></div>
        <div class="coach-bubble-head">
          <div class="coach-avatar">🧑‍🏫</div>
          <div class="coach-bubble-meta">
            <div class="coach-bubble-title"></div>
            <div class="coach-bubble-step"></div>
          </div>
          <button type="button" class="coach-close-x" onclick="BotonGame.Tutorial.skipNow()" aria-label="Cerrar">✕</button>
        </div>
        <div class="coach-bubble-text"></div>
        <div class="coach-bubble-actions">
          <button type="button" class="btn btn-outline btn-xs coach-btn-prev" onclick="BotonGame.Tutorial.prev()">← Atrás</button>
          <button type="button" class="btn btn-glossy-green btn-xs coach-btn-next" onclick="BotonGame.Tutorial.next()">Siguiente →</button>
        </div>
        <div class="coach-bubble-dismiss">
          <button type="button" class="coach-link-btn" onclick="BotonGame.Tutorial.skipNow()">Omitir ahora</button>
          <span>•</span>
          <button type="button" class="coach-link-btn is-never" onclick="BotonGame.Tutorial.dismissForever()">No volver a mostrar</button>
        </div>
      </div>
    `;
    document.body.appendChild(layerEl);
    spotlightEl = layerEl.querySelector(".coach-spotlight");
    bubbleEl = layerEl.querySelector(".coach-bubble");

    if (!resizeBound) {
      resizeBound = true;
      window.addEventListener("resize", () => {
        if (activeTour) renderStep();
      });
      window.addEventListener("keydown", (ev) => {
        if (!activeTour) return;
        if (ev.key === "Escape") skipNow();
        else if (ev.key === "ArrowRight" || ev.key === "Enter") next();
        else if (ev.key === "ArrowLeft") prev();
      });
    }
  }

  function renderStep() {
    if (!activeTour || !TOURS[activeTour]) return;
    const steps = TOURS[activeTour];
    const step = steps[stepIdx];
    if (!step) {
      finish();
      return;
    }
    ensureLayer();
    layerEl.classList.remove("hidden");

    const titleEl = bubbleEl.querySelector(".coach-bubble-title");
    const stepEl = bubbleEl.querySelector(".coach-bubble-step");
    const textEl = bubbleEl.querySelector(".coach-bubble-text");
    const prevBtn = bubbleEl.querySelector(".coach-btn-prev");
    const nextBtn = bubbleEl.querySelector(".coach-btn-next");
    const dismissBtns = bubbleEl.querySelectorAll(".coach-link-btn");

    if (titleEl) titleEl.textContent = tr(step.title);
    if (stepEl) stepEl.textContent = `${stepIdx + 1} / ${steps.length}`;
    if (textEl) textEl.textContent = tr(step.text);
    if (prevBtn) {
      prevBtn.style.visibility = stepIdx === 0 ? "hidden" : "visible";
      prevBtn.textContent = tr("← Atrás");
    }
    if (nextBtn) {
      nextBtn.textContent = tr(stepIdx === steps.length - 1 ? "¡Entendido! ⚽" : "Siguiente →");
    }
    if (dismissBtns[0]) dismissBtns[0].textContent = tr("Omitir ahora");
    if (dismissBtns[1]) dismissBtns[1].textContent = tr("No volver a mostrar");

    const target = step.selector ? document.querySelector(step.selector) : null;
    const rect = target ? target.getBoundingClientRect() : null;
    const visibleTarget = !!(rect && rect.width > 8 && rect.height > 8 && rect.bottom > 0 && rect.top < window.innerHeight);

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const bw = Math.min(340, vw - 24);
    bubbleEl.style.width = `${bw}px`;
    bubbleEl.classList.remove("tail-top", "tail-bottom", "tail-none");

    if (visibleTarget && spotlightEl) {
      const pad = 6;
      const sx = Math.max(4, rect.left - pad);
      const sy = Math.max(4, rect.top - pad);
      const sw = Math.min(vw - 8, rect.width + pad * 2);
      const sh = Math.min(vh - 8, rect.height + pad * 2);
      spotlightEl.classList.remove("hidden");
      spotlightEl.style.left = `${sx}px`;
      spotlightEl.style.top = `${sy}px`;
      spotlightEl.style.width = `${sw}px`;
      spotlightEl.style.height = `${sh}px`;

      const bh = bubbleEl.offsetHeight || 195;
      const spaceBelow = vh - rect.bottom;
      const spaceAbove = rect.top;
      let top;
      if (spaceBelow >= bh + 22 || spaceBelow >= spaceAbove) {
        top = Math.min(vh - bh - 12, rect.bottom + 14);
        bubbleEl.classList.add("tail-top");
      } else {
        top = Math.max(12, rect.top - bh - 14);
        bubbleEl.classList.add("tail-bottom");
      }
      const centerX = rect.left + rect.width * 0.5;
      const left = Math.max(12, Math.min(vw - bw - 12, centerX - bw * 0.5));
      bubbleEl.style.left = `${left}px`;
      bubbleEl.style.top = `${top}px`;
      const tailX = Math.max(24, Math.min(bw - 24, centerX - left));
      bubbleEl.style.setProperty("--tail-x", `${tailX}px`);
    } else {
      if (spotlightEl) spotlightEl.classList.add("hidden");
      const bh = bubbleEl.offsetHeight || 195;
      bubbleEl.style.left = `${Math.max(12, (vw - bw) * 0.5)}px`;
      bubbleEl.style.top = `${Math.max(16, (vh - bh) * 0.5)}px`;
      bubbleEl.classList.add("tail-none");
    }
  }

  function start(tourId, force) {
    if (!TOURS[tourId]) return;
    if (!force && (isNeverShow() || isDone(tourId) || sessionSkipped[tourId])) return;
    activeTour = tourId;
    stepIdx = 0;
    renderStep();
  }

  function maybeStart(tourId) {
    if (isNeverShow() || isDone(tourId) || sessionSkipped[tourId]) return;
    // Esperar a que no haya un modal abierto encima
    if (document.querySelector("dialog[open]")) return;
    start(tourId, false);
  }

  function next() {
    if (!activeTour) return;
    const steps = TOURS[activeTour];
    if (stepIdx < steps.length - 1) {
      stepIdx++;
      renderStep();
    } else {
      finish();
    }
  }

  function prev() {
    if (!activeTour) return;
    if (stepIdx > 0) {
      stepIdx--;
      renderStep();
    }
  }

  function closeLayer() {
    activeTour = null;
    if (layerEl) layerEl.classList.add("hidden");
  }

  function finish() {
    if (activeTour) markDone(activeTour);
    closeLayer();
  }

  function skipNow() {
    if (activeTour) sessionSkipped[activeTour] = true;
    closeLayer();
  }

  function dismissForever() {
    try {
      localStorage.setItem(NEVER_KEY, "1");
    } catch (_) {}
    closeLayer();
    if (typeof window.showToast === "function") {
      window.showToast(tr("Tutorial desactivado. Podés repetirlo cuando quieras desde «Cómo Jugar»."), "info");
    }
  }

  function replay() {
    try {
      localStorage.removeItem(NEVER_KEY);
      localStorage.removeItem(DONE_KEYS.home);
      localStorage.removeItem(DONE_KEYS.match);
    } catch (_) {}
    sessionSkipped.home = false;
    sessionSkipped.match = false;
    const inMatch = document.body.classList.contains("match-active");
    start(inMatch ? "match" : "home", true);
  }

  BG.Tutorial = {
    start,
    maybeStart,
    next,
    prev,
    skipNow,
    dismissForever,
    replay,
    isActive: () => !!activeTour,
  };
})(window.BotonGame);
