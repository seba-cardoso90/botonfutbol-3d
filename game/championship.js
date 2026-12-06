/**
 * BotonGame - Motor de Campeonatos para 1 Jugador (Mundial 32, Copa Continental 16, Eliminación Directa, Liga)
 * - Jugás con tu equipo en la mesa 3D/2.5D; el resto de partidos se simulan automáticamente con planteles reales.
 * - Registra tabla de posiciones/grupos, llaves eliminatorias, goleadores, amarillas, rojas y fechas de suspensión acumulativas.
 * - Persiste automáticamente en localStorage sin alterar la base de datos real (botonapp.db).
 */
window.BotonGame = window.BotonGame || {};

(function (BG) {
  "use strict";

  const STORAGE_KEY = "botonapp_virtual_championship_v1";
  const rosterCache = new Map(); // teamName -> [{ nombre_completo, posicion_actual, puntaje, numero_actual }]

  const FORMATS = {
    mundial32: { id: "mundial32", name: "🌍 Mundial Clásico (32 equipos)", teamCount: 32, kind: "worldcup", groupSize: 4 },
    mundial16: { id: "mundial16", name: "🌐 Copa Continental (16 equipos)", teamCount: 16, kind: "worldcup", groupSize: 4 },
    copa32:    { id: "copa32",    name: "🏆 Copa Eliminación Directa (32 equipos)", teamCount: 32, kind: "knockout" },
    copa16:    { id: "copa16",    name: "🏆 Copa Eliminación Directa (16 equipos)", teamCount: 16, kind: "knockout" },
    copa8:     { id: "copa8",     name: "🏆 Copa Eliminación Directa (8 equipos)",  teamCount: 8,  kind: "knockout" },
    liga10:    { id: "liga10",    name: "📊 Liga Todos contra Todos (10 equipos)",  teamCount: 10, kind: "league" },
    liga16:    { id: "liga16",    name: "📊 Liga Todos contra Todos (16 equipos)",  teamCount: 16, kind: "league" },
  };

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function loadSaved() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.id ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function save(champ) {
    try {
      if (!champ) {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(champ));
      }
    } catch (_) {}
  }

  async function fetchRosterCached(teamName) {
    if (rosterCache.has(teamName)) return rosterCache.get(teamName);
    try {
      const res = await fetch(`/api/players?team=${encodeURIComponent(teamName)}`);
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list) && list.length > 0) {
          rosterCache.set(teamName, list);
          return list;
        }
      }
    } catch (_) {}
    const fallback = Array.from({ length: 11 }, (_, idx) => ({
      nombre_completo: idx === 0 ? `Golero (${teamName})` : `${teamName} #${idx + 1}`,
      posicion_actual: idx === 0 ? "GK" : idx <= 4 ? "DFC" : idx <= 8 ? "MC" : "EXT",
      numero_actual: String(idx + 1),
      puntaje: 70,
    }));
    rosterCache.set(teamName, fallback);
    return fallback;
  }

  function teamPowerFromRoster(roster) {
    if (!roster || roster.length === 0) return 70;
    const nums = roster.map((p) => Number(p.puntaje || p.valor || 70)).filter((n) => Number.isFinite(n) && n > 0);
    if (nums.length === 0) return 70;
    nums.sort((a, b) => b - a);
    const top11 = nums.slice(0, 11);
    return top11.reduce((s, v) => s + v, 0) / top11.length;
  }

  function roundRobinRounds(teamList) {
    const teams = teamList.slice();
    if (teams.length % 2 === 1) teams.push(null);
    const n = teams.length;
    const rounds = [];
    for (let r = 0; r < n - 1; r++) {
      const matches = [];
      for (let i = 0; i < n / 2; i++) {
        const a = teams[i];
        const b = teams[n - 1 - i];
        if (a && b) {
          matches.push(r % 2 === 0 ? [a, b] : [b, a]);
        }
      }
      rounds.push(matches);
      const last = teams.pop();
      teams.splice(1, 0, last);
    }
    return rounds;
  }

  function knockoutStageLabel(matchCount) {
    if (matchCount >= 16) return "Dieciseisavos de Final";
    if (matchCount === 8) return "Octavos de Final";
    if (matchCount === 4) return "Cuartos de Final";
    if (matchCount === 2) return "Semifinales";
    if (matchCount === 1) return "Final";
    return `Ronda (${matchCount * 2} equipos)`;
  }

  /**
   * Crea un nuevo Campeonato Virtual para 1 jugador usando clubes reales de Botonapp.
   */
  function createChampionship({ formatId, userTeam, userFormation, aiDifficulty, matchDurationMin, allEquipos, selectedTeams }) {
    const fmt = FORMATS[formatId] || FORMATS.mundial32;
    const durMin = [5, 10, 15].includes(Number(matchDurationMin)) ? Number(matchDurationMin) : 15;
    const rawNames = (allEquipos || [])
      .map((e) => (typeof e === "string" ? e : e.nombre))
      .filter(Boolean);
    const uniqueNames = Array.from(new Set(rawNames));

    const chosen = [userTeam];
    const chosenSet = new Set([userTeam]);

    // 1. Incluir primero los rivales elegidos manualmente por el usuario (si los hay)
    if (Array.isArray(selectedTeams) && selectedTeams.length > 0) {
      for (const name of selectedTeams) {
        if (chosen.length >= fmt.teamCount) break;
        if (!name || chosenSet.has(name)) continue;
        chosen.push(name);
        chosenSet.add(name);
      }
    }

    // 2. Completar los cupos restantes al azar entre los demás clubes reales
    if (chosen.length < fmt.teamCount) {
      const remainingPool = shuffle(uniqueNames.filter((n) => !chosenSet.has(n)));
      for (const n of remainingPool) {
        if (chosen.length >= fmt.teamCount) break;
        chosen.push(n);
        chosenSet.add(n);
      }
    }

    // 3. Si el catálogo real tuviera menos equipos que el formato, rellenar con invitados
    let guestIdx = 1;
    while (chosen.length < fmt.teamCount) {
      chosen.push(`Club Invitado ${guestIdx++}`);
    }
    const teamsShuffled = shuffle(chosen);

    const champ = {
      id: `champ_${Date.now()}`,
      createdAt: new Date().toISOString(),
      formatId: fmt.id,
      formatName: fmt.name,
      kind: fmt.kind,
      userTeam,
      userFormation: userFormation || "4-4-2",
      aiDifficulty: Math.max(1, Math.min(5, Number(aiDifficulty) || 3)),
      matchDurationMin: durMin,
      teams: teamsShuffled,
      phase: fmt.kind === "knockout" ? "knockout" : fmt.kind === "league" ? "league" : "groups", // groups | knockout | league | finished
      currentRoundIndex: 0,
      groups: [],          // [{ name: 'Grupo A', teams: [...], matches: [...] }]
      leagueRounds: [],    // [{ roundNum, label, matches: [...] }]
      knockoutRounds: [],  // [{ roundIdx, label, matches: [...] }]
      scorers: {},         // "team::player" -> { team, player, goals }
      cards: {},           // "team::player" -> { team, player, yellows, reds, suspAccum }
      suspensions: {},     // "team::player" -> remainingMatches (int > 0)
      champion: null,
      runnerUp: null,
      userEliminated: false,
      matchHistory: [],    // Últimos resultados destacados
    };

    let mCounter = 1;
    const mkMatch = (stage, roundIdx, home, away, knockout, groupName) => ({
      id: `m_${mCounter++}`,
      stage,
      roundIdx,
      groupName: groupName || "",
      home,
      away,
      knockout: !!knockout,
      played: false,
      homeScore: null,
      awayScore: null,
      penHome: null,
      penAway: null,
      winner: null,
      events: [],
    });

    if (fmt.kind === "worldcup") {
      const gSize = fmt.groupSize || 4;
      const gCount = Math.floor(teamsShuffled.length / gSize);
      const letters = "ABCDEFGH";
      for (let g = 0; g < gCount; g++) {
        const gTeams = teamsShuffled.slice(g * gSize, (g + 1) * gSize);
        const rr = roundRobinRounds(gTeams);
        const gMatches = [];
        rr.forEach((pairs, rIdx) => {
          pairs.forEach(([h, a]) => {
            gMatches.push(mkMatch(`Grupo ${letters[g]} • Fecha ${rIdx + 1}`, rIdx, h, a, false, `Grupo ${letters[g]}`));
          });
        });
        champ.groups.push({
          name: `Grupo ${letters[g]}`,
          teams: gTeams,
          matches: gMatches,
        });
      }
    } else if (fmt.kind === "league") {
      const rr = roundRobinRounds(teamsShuffled);
      rr.forEach((pairs, rIdx) => {
        champ.leagueRounds.push({
          roundIdx: rIdx,
          label: `Fecha ${rIdx + 1} de ${rr.length}`,
          matches: pairs.map(([h, a]) => mkMatch(`Fecha ${rIdx + 1}`, rIdx, h, a, false, "Liga")),
        });
      });
    } else if (fmt.kind === "knockout") {
      const pairs = [];
      for (let i = 0; i < teamsShuffled.length; i += 2) {
        pairs.push([teamsShuffled[i], teamsShuffled[i + 1]]);
      }
      const label = knockoutStageLabel(pairs.length);
      champ.knockoutRounds.push({
        roundIdx: 0,
        label,
        matches: pairs.map(([h, a]) => mkMatch(label, 0, h, a, true, label)),
      });
    }

    save(champ);
    return champ;
  }

  function computeGroupTable(teams, matches) {
    const map = {};
    for (const t of teams) {
      map[t] = { team: t, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, dg: 0, pts: 0 };
    }
    for (const m of matches) {
      if (!m.played) continue;
      const H = map[m.home];
      const A = map[m.away];
      if (!H || !A) continue;
      H.pj++; A.pj++;
      H.gf += m.homeScore; H.gc += m.awayScore;
      A.gf += m.awayScore; A.gc += m.homeScore;
      if (m.homeScore > m.awayScore) { H.g++; H.pts += 3; A.p++; }
      else if (m.awayScore > m.homeScore) { A.g++; A.pts += 3; H.p++; }
      else { H.e++; H.pts += 1; A.e++; A.pts += 1; }
    }
    const rows = Object.values(map);
    rows.forEach((r) => { r.dg = r.gf - r.gc; });
    rows.sort((a, b) => (b.pts - a.pts) || (b.dg - a.dg) || (b.gf - a.gf) || a.team.localeCompare(b.team));
    return rows;
  }

  function getActiveRoundMatches(champ) {
    if (!champ || champ.phase === "finished") return [];
    if (champ.phase === "groups") {
      const list = [];
      for (const g of champ.groups) {
        for (const m of g.matches) {
          if (m.roundIdx === champ.currentRoundIndex) list.push(m);
        }
      }
      return list;
    }
    if (champ.phase === "league") {
      const r = champ.leagueRounds[champ.currentRoundIndex];
      return r ? r.matches : [];
    }
    if (champ.phase === "knockout") {
      const r = champ.knockoutRounds[champ.knockoutRounds.length - 1];
      return r ? r.matches : [];
    }
    return [];
  }

  function getNextUserMatch(champ) {
    if (!champ || champ.phase === "finished") return null;
    const matches = getActiveRoundMatches(champ);
    return matches.find((m) => !m.played && (m.home === champ.userTeam || m.away === champ.userTeam)) || null;
  }

  function getSuspendedPlayersForTeam(champ, teamName) {
    if (!champ || !champ.suspensions) return [];
    const prefix = `${teamName}::`;
    const out = [];
    for (const [k, rem] of Object.entries(champ.suspensions)) {
      if (k.startsWith(prefix) && rem > 0) {
        out.push({ player: k.slice(prefix.length), remaining: rem });
      }
    }
    return out;
  }

  function decrementSuspensionsForTeam(champ, teamName) {
    if (!champ || !champ.suspensions) return;
    const prefix = `${teamName}::`;
    for (const k of Object.keys(champ.suspensions)) {
      if (k.startsWith(prefix)) {
        champ.suspensions[k] = Math.max(0, (champ.suspensions[k] || 0) - 1);
        if (champ.suspensions[k] <= 0) delete champ.suspensions[k];
      }
    }
  }

  function registerEventsIntoStats(champ, events) {
    for (const ev of events || []) {
      const team = ev.teamName;
      const player = ev.playerName || "Jugador";
      if (!team) continue;
      const key = `${team}::${player}`;

      if (ev.type === "goal") {
        if (!champ.scorers[key]) champ.scorers[key] = { team, player, goals: 0 };
        champ.scorers[key].goals++;
      } else if (ev.type === "yellow") {
        if (!champ.cards[key]) champ.cards[key] = { team, player, yellows: 0, reds: 0, suspAccum: 0 };
        champ.cards[key].yellows++;
      } else if (ev.type === "red") {
        if (!champ.cards[key]) champ.cards[key] = { team, player, yellows: 0, reds: 0, suspAccum: 0 };
        const susp = Math.max(1, Number(ev.suspensionMatches) || 1);
        champ.cards[key].reds++;
        champ.cards[key].suspAccum += susp;
        champ.suspensions[key] = (champ.suspensions[key] || 0) + susp;
      }
    }
  }

  function simulatePenaltyShootout() {
    let p0 = 0;
    let p1 = 0;
    for (let i = 0; i < 5; i++) {
      if (Math.random() < 0.74) p0++;
      if (Math.random() < 0.74) p1++;
    }
    let guard = 0;
    while (p0 === p1 && guard < 20) {
      const a = Math.random() < 0.72 ? 1 : 0;
      const b = Math.random() < 0.72 ? 1 : 0;
      p0 += a;
      p1 += b;
      guard++;
    }
    if (p0 === p1) p0++;
    return [p0, p1];
  }

  async function simulateSingleMatch(champ, match) {
    const [rHome, rAway] = await Promise.all([
      fetchRosterCached(match.home),
      fetchRosterCached(match.away),
    ]);
    const suspHome = new Set(getSuspendedPlayersForTeam(champ, match.home).map((s) => s.player));
    const suspAway = new Set(getSuspendedPlayersForTeam(champ, match.away).map((s) => s.player));
    const availHome = rHome.filter((p) => !suspHome.has(p.nombre_completo || p.nombre));
    const availAway = rAway.filter((p) => !suspAway.has(p.nombre_completo || p.nombre));
    const poolH = availHome.length > 0 ? availHome : rHome;
    const poolA = availAway.length > 0 ? availAway : rAway;

    const pwrH = teamPowerFromRoster(poolH);
    const pwrA = teamPowerFromRoster(poolA);
    const diff = (pwrH - pwrA) * 0.045;
    const lambdaH = Math.max(0.35, Math.min(3.1, 1.35 + diff));
    const lambdaA = Math.max(0.35, Math.min(3.1, 1.35 - diff));

    const poisson = (lam) => {
      const L = Math.exp(-lam);
      let k = 0, p = 1;
      do { k++; p *= Math.random(); } while (p > L && k < 8);
      return k - 1;
    };

    const gH = poisson(lambdaH);
    const gA = poisson(lambdaA);
    const events = [];

    const pickScorer = (pool) => {
      const attackers = pool.filter((p) => {
        const pos = String(p.posicion_actual || "").toUpperCase();
        return pos.includes("DEL") || pos.includes("EXT") || pos.includes("ARM") || pos.includes("MED") || pos.includes("MC");
      });
      const src = attackers.length > 0 && Math.random() < 0.8 ? attackers : pool;
      const p = src[Math.floor(Math.random() * src.length)];
      return (p && (p.nombre_completo || p.nombre)) || "Jugador";
    };

    const durMin = Math.max(5, Number(champ && champ.matchDurationMin) || 15);
    for (let i = 0; i < gH; i++) {
      events.push({ type: "goal", teamName: match.home, playerName: pickScorer(poolH), minute: 1 + Math.floor(Math.random() * durMin) });
    }
    for (let i = 0; i < gA; i++) {
      events.push({ type: "goal", teamName: match.away, playerName: pickScorer(poolA), minute: 1 + Math.floor(Math.random() * durMin) });
    }

    // Simular disciplina realista (amarillas y ocasional roja con 1-2 fechas)
    const addCardsFor = (teamName, pool) => {
      if (Math.random() < 0.42) {
        const p = pool[Math.floor(Math.random() * pool.length)];
        events.push({ type: "yellow", teamName, playerName: (p && (p.nombre_completo || p.nombre)) || "Jugador", minute: 1 + Math.floor(Math.random() * durMin) });
      }
      if (Math.random() < 0.08) {
        const p = pool[Math.floor(Math.random() * pool.length)];
        const suspMatches = Math.random() < 0.25 ? 2 : 1;
        events.push({ type: "red", teamName, playerName: (p && (p.nombre_completo || p.nombre)) || "Jugador", minute: 1 + Math.floor(Math.random() * durMin), suspensionMatches: suspMatches });
      }
    };
    addCardsFor(match.home, poolH);
    addCardsFor(match.away, poolA);

    // Cumplir suspensiones previas antes de sumar las nuevas de este partido
    decrementSuspensionsForTeam(champ, match.home);
    decrementSuspensionsForTeam(champ, match.away);
    registerEventsIntoStats(champ, events);

    match.played = true;
    match.homeScore = gH;
    match.awayScore = gA;
    match.events = events;

    if (match.knockout && gH === gA) {
      const [pH, pA] = simulatePenaltyShootout();
      match.penHome = pH;
      match.penAway = pA;
      match.winner = pH > pA ? match.home : match.away;
    } else if (gH > gA) {
      match.winner = match.home;
    } else if (gA > gH) {
      match.winner = match.away;
    } else {
      match.winner = null;
    }
  }

  /**
   * Registra el resultado real del partido jugado en vivo por el usuario,
   * simula todos los demás partidos de la misma fecha y avanza de fase si corresponde.
   */
  async function recordUserMatchAndSimulateRest(champ, matchId, homeScore, awayScore, matchEvents, penScores) {
    const roundMatches = getActiveRoundMatches(champ);
    const target = roundMatches.find((m) => m.id === matchId);
    if (!target || target.played) return champ;

    // Primero cumplir suspensiones de esta fecha para los 2 clubes del usuario
    decrementSuspensionsForTeam(champ, target.home);
    decrementSuspensionsForTeam(champ, target.away);
    registerEventsIntoStats(champ, matchEvents || []);

    target.played = true;
    target.homeScore = homeScore;
    target.awayScore = awayScore;
    target.events = matchEvents || [];

    if (target.knockout && homeScore === awayScore) {
      const [pH, pA] = penScores || simulatePenaltyShootout();
      target.penHome = pH;
      target.penAway = pA;
      target.winner = pH > pA ? target.home : target.away;
    } else if (homeScore > awayScore) {
      target.winner = target.home;
    } else if (awayScore > homeScore) {
      target.winner = target.away;
    } else {
      target.winner = null;
    }

    // Simular todos los demás partidos pendientes de esta misma fecha
    for (const m of roundMatches) {
      if (!m.played) {
        await simulateSingleMatch(champ, m);
      }
    }

    advancePhaseIfRoundDone(champ);
    save(champ);
    return champ;
  }

  /**
   * Permite simular una fecha completa (por ejemplo si el usuario ya quedó eliminado y quiere ver quién sale campeón!).
   */
  async function simulateCurrentRoundAll(champ) {
    const roundMatches = getActiveRoundMatches(champ);
    for (const m of roundMatches) {
      if (!m.played) {
        await simulateSingleMatch(champ, m);
      }
    }
    advancePhaseIfRoundDone(champ);
    save(champ);
    return champ;
  }

  function advancePhaseIfRoundDone(champ) {
    const curMatches = getActiveRoundMatches(champ);
    if (curMatches.length === 0 || curMatches.some((m) => !m.played)) return;

    if (champ.phase === "groups") {
      // Total de fechas en grupos = groupSize - 1 (3 fechas para grupos de 4)
      const totalGroupRounds = (champ.groups[0] ? champ.groups[0].teams.length - 1 : 3);
      if (champ.currentRoundIndex + 1 < totalGroupRounds) {
        champ.currentRoundIndex++;
      } else {
        // Clasifican 1° y 2° de cada grupo a llaves cruzadas (1A vs 2B, 1B vs 2A, ...)
        const standings = champ.groups.map((g) => computeGroupTable(g.teams, g.matches));
        const qualifiers = [];
        for (let i = 0; i < standings.length; i += 2) {
          const g1 = standings[i];
          const g2 = standings[i + 1];
          if (g1 && g2) {
            qualifiers.push([g1[0].team, g2[1].team]);
            qualifiers.push([g2[0].team, g1[1].team]);
          }
        }
        const stageLabel = knockoutStageLabel(qualifiers.length);
        let idBase = Date.now();
        champ.phase = "knockout";
        champ.currentRoundIndex = 0;
        champ.knockoutRounds = [{
          roundIdx: 0,
          label: stageLabel,
          matches: qualifiers.map(([h, a], idx) => ({
            id: `ko_${idBase}_${idx}`,
            stage: stageLabel,
            roundIdx: 0,
            groupName: stageLabel,
            home: h,
            away: a,
            knockout: true,
            played: false,
            homeScore: null,
            awayScore: null,
            penHome: null,
            penAway: null,
            winner: null,
            events: [],
          })),
        }];
        const userStillIn = qualifiers.some(([h, a]) => h === champ.userTeam || a === champ.userTeam);
        if (!userStillIn) champ.userEliminated = true;
      }
    } else if (champ.phase === "league") {
      if (champ.currentRoundIndex + 1 < champ.leagueRounds.length) {
        champ.currentRoundIndex++;
      } else {
        const allM = champ.leagueRounds.flatMap((r) => r.matches);
        const table = computeGroupTable(champ.teams, allM);
        champ.phase = "finished";
        champ.champion = table[0] ? table[0].team : null;
        champ.runnerUp = table[1] ? table[1].team : null;
      }
    } else if (champ.phase === "knockout") {
      const lastRound = champ.knockoutRounds[champ.knockoutRounds.length - 1];
      const winners = lastRound.matches.map((m) => m.winner).filter(Boolean);
      if (winners.length <= 1) {
        const finalM = lastRound.matches[0];
        champ.phase = "finished";
        champ.champion = finalM ? finalM.winner : null;
        champ.runnerUp = finalM ? (finalM.winner === finalM.home ? finalM.away : finalM.home) : null;
      } else {
        const pairs = [];
        for (let i = 0; i < winners.length; i += 2) {
          if (winners[i + 1]) pairs.push([winners[i], winners[i + 1]]);
        }
        const nextIdx = champ.knockoutRounds.length;
        const stageLabel = knockoutStageLabel(pairs.length);
        let idBase = Date.now();
        champ.knockoutRounds.push({
          roundIdx: nextIdx,
          label: stageLabel,
          matches: pairs.map(([h, a], idx) => ({
            id: `ko_${nextIdx}_${idBase}_${idx}`,
            stage: stageLabel,
            roundIdx: nextIdx,
            groupName: stageLabel,
            home: h,
            away: a,
            knockout: true,
            played: false,
            homeScore: null,
            awayScore: null,
            penHome: null,
            penAway: null,
            winner: null,
            events: [],
          })),
        });
        const userStillIn = winners.includes(champ.userTeam);
        if (!userStillIn) champ.userEliminated = true;
      }
    }
  }

  function getTopScorers(champ, limit) {
    return Object.values((champ && champ.scorers) || {})
      .sort((a, b) => b.goals - a.goals || a.player.localeCompare(b.player))
      .slice(0, limit || 20);
  }

  function getDisciplineTable(champ, limit) {
    return Object.values((champ && champ.cards) || {})
      .map((c) => ({
        ...c,
        pendingSusp: (champ.suspensions && champ.suspensions[`${c.team}::${c.player}`]) || 0,
      }))
      .sort((a, b) => (b.reds - a.reds) || (b.pendingSusp - a.pendingSusp) || (b.yellows - a.yellows))
      .slice(0, limit || 25);
  }

  /**
   * Devuelve todos los resultados ya disputados del campeonato agrupados por Fecha / Fase
   * (del más reciente al más antiguo).
   */
  function getPlayedRoundsHistory(champ) {
    if (!champ) return [];
    const sections = [];

    if (champ.kind === "worldcup" && Array.isArray(champ.groups)) {
      const byRound = new Map();
      for (const g of champ.groups) {
        for (const m of g.matches || []) {
          if (!m.played) continue;
          const rIdx = Number(m.roundIdx) || 0;
          if (!byRound.has(rIdx)) {
            byRound.set(rIdx, { key: `grp_${rIdx}`, label: `Fase de Grupos • Fecha ${rIdx + 1}`, order: rIdx, matches: [] });
          }
          byRound.get(rIdx).matches.push(m);
        }
      }
      Array.from(byRound.values())
        .sort((a, b) => a.order - b.order)
        .forEach((s) => sections.push(s));
    }

    if (champ.kind === "league" && Array.isArray(champ.leagueRounds)) {
      champ.leagueRounds.forEach((rd, idx) => {
        const played = (rd.matches || []).filter((m) => m.played);
        if (played.length > 0) {
          sections.push({
            key: `lg_${idx}`,
            label: `Liga • Fecha ${idx + 1}`,
            order: idx,
            matches: played,
          });
        }
      });
    }

    if (Array.isArray(champ.knockoutRounds)) {
      champ.knockoutRounds.forEach((rd, idx) => {
        const played = (rd.matches || []).filter((m) => m.played);
        if (played.length > 0) {
          sections.push({
            key: `ko_${idx}`,
            label: `Eliminatoria • ${rd.label || `Ronda ${idx + 1}`}`,
            order: 100 + idx,
            matches: played,
          });
        }
      });
    }

    return sections.reverse();
  }

  BG.Championship = {
    FORMATS,
    loadSaved,
    save,
    createChampionship,
    computeGroupTable,
    getActiveRoundMatches,
    getPlayedRoundsHistory,
    getNextUserMatch,
    getSuspendedPlayersForTeam,
    recordUserMatchAndSimulateRest,
    simulateCurrentRoundAll,
    simulatePenaltyShootout,
    getTopScorers,
    getDisciplineTable,
  };
})(window.BotonGame);
