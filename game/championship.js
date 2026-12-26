/**
 * BotonGame - Motor de Campeonatos para 1 Jugador (Mundial 32, Copa Continental 16, Eliminación Directa, Liga)
 * - Jugás con tu equipo en la mesa 3D/2.5D; el resto de partidos se simulan automáticamente con planteles reales.
 * - Registra tabla de posiciones/grupos, llaves eliminatorias, goleadores, amarillas, rojas y fechas de suspensión acumulativas.
 * - Persiste automáticamente en localStorage sin alterar la base de datos real (botonapp.db).
 */
window.BotonGame = window.BotonGame || {};

(function (BG) {
  "use strict";

  const STORAGE_KEY_FULL = "botonapp_virtual_championship_v1";
  const STORAGE_KEY_DEMO = "botonapp_virtual_championship_demo_v1";
  function getStorageKey() {
    return BG.Edition && typeof BG.Edition.isDemo === "function" && BG.Edition.isDemo()
      ? STORAGE_KEY_DEMO
      : STORAGE_KEY_FULL;
  }
  const rosterCache = new Map(); // teamName -> [{ nombre_completo, posicion_actual, puntaje, numero_actual }]

  const FORMATS = {
    carrera36: { id: "carrera36", name: "🏟️ Carrera 3 Ligas A/B/C (36 equipos • Ida y Vuelta)", teamCount: 36, kind: "career_leagues", divisionSize: 12, promoCount: 3, relegCount: 3 },
    mundial32: { id: "mundial32", name: "🌍 Mundial Clásico (32 equipos)", teamCount: 32, kind: "worldcup", groupSize: 4 },
    mundial16: { id: "mundial16", name: "🌐 Copa Continental (16 equipos)", teamCount: 16, kind: "worldcup", groupSize: 4 },
    copa32:    { id: "copa32",    name: "🏆 Copa Eliminación Directa (32 equipos)", teamCount: 32, kind: "knockout" },
    copa16:    { id: "copa16",    name: "🏆 Copa Eliminación Directa (16 equipos)", teamCount: 16, kind: "knockout" },
    copa8:     { id: "copa8",     name: "🏆 Copa Eliminación Directa (8 equipos)",  teamCount: 8,  kind: "knockout" },
    liga10:    { id: "liga10",    name: "📊 Liga Todos contra Todos (10 equipos)",  teamCount: 10, kind: "league" },
    liga16:    { id: "liga16",    name: "📊 Liga Todos contra Todos (16 equipos)",  teamCount: 16, kind: "league" },
  };

  const DIVISION_META = [
    { key: "A", name: "Liga A", tier: 1, icon: "🏆" },
    { key: "B", name: "Liga B", tier: 2, icon: "🥈" },
    { key: "C", name: "Liga C", tier: 3, icon: "🥉" },
  ];

  // Copa Nacional (36 clubes a eliminación directa en paralelo a las 22 fechas de Liga)
  // Ronda 0: Preliminar (8 clubes de Liga C -> 4 ganadores) tras Fecha 3
  // Ronda 1: 16avos de Final (32 clubes: 4 ganadores + 4 Liga C + 12 Liga B + 12 Liga A, sorteo abierto!) tras Fecha 6
  // Ronda 2: Octavos (16) tras Fecha 10 | Ronda 3: Cuartos (8) tras Fecha 14
  // Ronda 4: Semifinales (4) tras Fecha 18 | Ronda 5: Final (2) tras Fecha 21
  const CUP_SCHEDULE_2LEG = [
    { idx: 0, label: "Ronda Preliminar", afterLeagueRound: 3 },
    { idx: 1, label: "Dieciseisavos de Final", afterLeagueRound: 6 },
    { idx: 2, label: "Octavos de Final", afterLeagueRound: 10 },
    { idx: 3, label: "Cuartos de Final", afterLeagueRound: 14 },
    { idx: 4, label: "Semifinales", afterLeagueRound: 18 },
    { idx: 5, label: "Final de Copa Nacional", afterLeagueRound: 21 },
  ];

  const CUP_SCHEDULE_1LEG = [
    { idx: 0, label: "Ronda Preliminar", afterLeagueRound: 2 },
    { idx: 1, label: "Dieciseisavos de Final", afterLeagueRound: 4 },
    { idx: 2, label: "Octavos de Final", afterLeagueRound: 6 },
    { idx: 3, label: "Cuartos de Final", afterLeagueRound: 8 },
    { idx: 4, label: "Semifinales", afterLeagueRound: 9 },
    { idx: 5, label: "Final de Copa Nacional", afterLeagueRound: 10 },
  ];

  const CUP_SCHEDULE = CUP_SCHEDULE_2LEG;

  function getCupScheduleForChamp(champ) {
    return champ && Number(champ.legs) === 1 ? CUP_SCHEDULE_1LEG : CUP_SCHEDULE_2LEG;
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  const LEGACY_CLUB_RENAMES = {
    "Casablanca FC": "Puerto Marfil FC",
    "Cervera FC": "Atlético Caleta",
    "Estudiantil": "Academia del Prado",
    "New CF": "Horizonte CF",
    "Strong": "Titanes del Oeste",
    "Royalty": "Corona Dorada FC",
    "Cyndal": "Brisa Austral",
  };

  const LEGACY_PLAYER_FALLBACKS = {
    "Puerto Marfil FC": ["Ramiro Ibarra", "Nicolás Benítez", "Agustín Pezzella", "Tomás Ferreyra", "Luciano Villalba"],
    "Atlético Caleta": ["Adrián Valdivia", "Marcos Cifuentes", "Darío Riquelme", "Pablo Santoro", "Héctor Navarrete"],
    "Academia del Prado": ["Rodrigo Mansilla", "Ezequiel Durán", "Valentín Sosa", "Patricio Herrera", "Camilo Espinoza"],
    "Horizonte CF": ["Luka Novak", "Mateo Kranjc", "Filip Horvat", "Andrej Kovač", "Tomasz Zieliński"],
    "Titanes del Oeste": ["Gael Morales", "Thiago Nogueira", "Caio Teixeira", "Rafael Peixoto", "Vitor Azevedo"],
    "Corona Dorada FC": ["Olivier Laurent", "Bastien Moreau", "Hugo Lefèvre", "Théo Mercier", "Clément Girard"],
    "Brisa Austral": ["Callum MacLeod", "Liam Gallagher", "Owen Pritchard", "Declan Byrne", "Connor Walsh"],
  };

  function mapLegacyPlayer(newTeam, oldPlayer) {
    const pool = LEGACY_PLAYER_FALLBACKS[newTeam];
    if (!pool || pool.length === 0) return oldPlayer;
    if (pool.includes(oldPlayer)) return oldPlayer;
    let h = 0;
    const s = String(oldPlayer || "");
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return pool[h % pool.length];
  }

  function migrateLegacyClubNames(champ) {
    if (!champ || typeof champ !== "object") return false;
    let changed = false;

    const renameStr = (val) => {
      if (typeof val === "string" && LEGACY_CLUB_RENAMES[val]) {
        changed = true;
        return LEGACY_CLUB_RENAMES[val];
      }
      return val;
    };

    const migrateKeyedPlayerMap = (obj, mode) => {
      if (!obj || typeof obj !== "object") return;
      const entries = Object.entries(obj);
      let mapChanged = false;
      const next = {};
      for (const [k, v] of entries) {
        const sep = k.indexOf("::");
        if (sep > 0) {
          const oldTeam = k.slice(0, sep);
          const oldPlayer = k.slice(sep + 2);
          const newTeam = LEGACY_CLUB_RENAMES[oldTeam];
          if (newTeam) {
            mapChanged = true;
            changed = true;
            const newPlayer = mapLegacyPlayer(newTeam, oldPlayer);
            const nk = `${newTeam}::${newPlayer}`;
            if (mode === "susp") {
              next[nk] = Math.max(next[nk] || 0, Number(v) || 0);
            } else if (mode === "scorer") {
              if (!next[nk]) next[nk] = { team: newTeam, player: newPlayer, goals: 0 };
              next[nk].goals += Number(v && v.goals) || 0;
            } else if (mode === "card") {
              if (!next[nk]) next[nk] = { team: newTeam, player: newPlayer, yellows: 0, reds: 0, suspAccum: 0 };
              next[nk].yellows += Number(v && v.yellows) || 0;
              next[nk].reds += Number(v && v.reds) || 0;
              next[nk].suspAccum += Number(v && v.suspAccum) || 0;
            }
            continue;
          }
        }
        if (mode === "scorer" && v && LEGACY_CLUB_RENAMES[v.team]) {
          const nt = LEGACY_CLUB_RENAMES[v.team];
          const np = mapLegacyPlayer(nt, v.player);
          const nk = `${nt}::${np}`;
          mapChanged = true;
          changed = true;
          if (!next[nk]) next[nk] = { team: nt, player: np, goals: 0 };
          next[nk].goals += Number(v.goals) || 0;
        } else if (mode === "card" && v && LEGACY_CLUB_RENAMES[v.team]) {
          const nt = LEGACY_CLUB_RENAMES[v.team];
          const np = mapLegacyPlayer(nt, v.player);
          const nk = `${nt}::${np}`;
          mapChanged = true;
          changed = true;
          if (!next[nk]) next[nk] = { team: nt, player: np, yellows: 0, reds: 0, suspAccum: 0 };
          next[nk].yellows += Number(v.yellows) || 0;
          next[nk].reds += Number(v.reds) || 0;
          next[nk].suspAccum += Number(v.suspAccum) || 0;
        } else {
          next[k] = v;
        }
      }
      if (mapChanged) {
        for (const k of Object.keys(obj)) delete obj[k];
        Object.assign(obj, next);
      }
    };

    const walk = (node) => {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) {
          if (typeof node[i] === "string") {
            node[i] = renameStr(node[i]);
          } else if (node[i] && typeof node[i] === "object") {
            walk(node[i]);
          }
        }
        return;
      }
      // Si es un objeto { team, player, ... } cuyo club fue renombrado, actualizar también player
      if (typeof node.team === "string" && LEGACY_CLUB_RENAMES[node.team]) {
        const nt = LEGACY_CLUB_RENAMES[node.team];
        node.team = nt;
        if (typeof node.player === "string") node.player = mapLegacyPlayer(nt, node.player);
        changed = true;
      }
      for (const key of Object.keys(node)) {
        if (key === "scorers" || key === "allTimeScorers" || key === "cards" || key === "suspensions") continue;
        const val = node[key];
        const newKey = LEGACY_CLUB_RENAMES[key] || key;
        if (newKey !== key) {
          changed = true;
          node[newKey] = val;
          delete node[key];
        }
        const targetVal = node[newKey];
        if (typeof targetVal === "string") {
          node[newKey] = renameStr(targetVal);
        } else if (targetVal && typeof targetVal === "object") {
          walk(targetVal);
        }
      }
    };

    migrateKeyedPlayerMap(champ.scorers, "scorer");
    migrateKeyedPlayerMap(champ.cards, "card");
    migrateKeyedPlayerMap(champ.suspensions, "susp");
    if (champ.careerStats && champ.careerStats.allTimeScorers) {
      migrateKeyedPlayerMap(champ.careerStats.allTimeScorers, "scorer");
    }
    walk(champ);
    return changed;
  }

  function loadSaved() {
    try {
      const raw = localStorage.getItem(getStorageKey());
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.id) return null;
      if (BG.Edition && typeof BG.Edition.isDemo === "function" && BG.Edition.isDemo() && !BG.Edition.canUseFormat(parsed.formatId)) {
        return null;
      }
      if (migrateLegacyClubNames(parsed)) {
        save(parsed);
      }
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function save(champ) {
    try {
      const key = getStorageKey();
      if (!champ) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, JSON.stringify(champ));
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

  function getClubRating(teamName) {
    if (typeof window.getTeamRating === "function") {
      const r = Number(window.getTeamRating(teamName));
      if (Number.isFinite(r) && r >= 1 && r <= 100) return r;
    }
    return 74;
  }

  function teamPowerFromRoster(roster, teamName) {
    const clubR = teamName ? getClubRating(teamName) : null;
    if (!roster || roster.length === 0) return clubR || 74;
    const nums = roster.map((p) => Number(p.puntaje || p.valor || 0)).filter((n) => Number.isFinite(n) && n > 0);
    if (nums.length === 0) return clubR || 74;
    nums.sort((a, b) => b - a);
    const top11 = nums.slice(0, 11);
    const rosterAvg = top11.reduce((s, v) => s + v, 0) / top11.length;
    return clubR ? clubR * 0.72 + rosterAvg * 0.28 : rosterAvg;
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
   * Genera fixture de división: 1 rueda (11 fechas) o Ida y Vuelta (22 fechas).
   */
  function buildDoubleRoundRobin(teamList, divKey, divLabel, seasonNum, legsOpt) {
    const legs = Number(legsOpt) === 1 ? 1 : 2;
    const shuffled = shuffle(teamList);
    const firstLeg = roundRobinRounds(shuffled);
    const totalRounds = firstLeg.length * legs;
    const rounds = [];
    let mIdx = 1;
    const mk = (rIdx, legLabel, h, a) => ({
      id: `s${seasonNum}_${divKey}_r${rIdx + 1}_m${mIdx++}`,
      stage: legs === 2
        ? `${divLabel} • Fecha ${rIdx + 1}/${totalRounds} (${legLabel})`
        : `${divLabel} • Fecha ${rIdx + 1}/${totalRounds}`,
      roundIdx: rIdx,
      division: divKey,
      groupName: divLabel,
      home: h,
      away: a,
      knockout: false,
      played: false,
      homeScore: null,
      awayScore: null,
      penHome: null,
      penAway: null,
      winner: null,
      events: [],
    });

    firstLeg.forEach((pairs, rIdx) => {
      rounds.push({
        roundIdx: rIdx,
        leg: legs === 2 ? "Ida" : "Única",
        label: legs === 2
          ? `${divLabel} • Fecha ${rIdx + 1} de ${totalRounds} (Ida)`
          : `${divLabel} • Fecha ${rIdx + 1} de ${totalRounds}`,
        matches: pairs.map(([h, a]) => mk(rIdx, "Ida", h, a)),
      });
    });

    if (legs === 2) {
      firstLeg.forEach((pairs, idx) => {
        const rIdx = firstLeg.length + idx;
        rounds.push({
          roundIdx: rIdx,
          leg: "Vuelta",
          label: `${divLabel} • Fecha ${rIdx + 1} de ${totalRounds} (Vuelta)`,
          matches: pairs.map(([h, a]) => mk(rIdx, "Vuelta", a, h)),
        });
      });
    }

    return rounds;
  }

  /**
   * Crea un nuevo Campeonato Virtual para 1 jugador usando clubes reales/originales.
   */
  function createChampionship({ formatId, userTeam, userFormation, aiDifficulty, matchDurationMin, allEquipos, selectedTeams, startDivision, legs }) {
    const fmt = FORMATS[formatId] || FORMATS.mundial32;
    const durMin = [5, 10, 15].includes(Number(matchDurationMin)) ? Number(matchDurationMin) : 15;
    const legsNum = Number(legs) === 1 ? 1 : 2;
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

    // 2. Completar los cupos restantes al azar entre los demás clubes del catálogo
    if (chosen.length < fmt.teamCount) {
      const remainingPool = shuffle(uniqueNames.filter((n) => !chosenSet.has(n)));
      for (const n of remainingPool) {
        if (chosen.length >= fmt.teamCount) break;
        chosen.push(n);
        chosenSet.add(n);
      }
    }

    // 3. Si el catálogo tuviera menos equipos que el formato, rellenar con invitados
    let guestIdx = 1;
    while (chosen.length < fmt.teamCount) {
      chosen.push(`Club Invitado ${guestIdx++}`);
    }
    const teamsShuffled = shuffle(chosen);

    const champ = {
      id: `champ_${Date.now()}`,
      createdAt: new Date().toISOString(),
      formatId: fmt.id,
      formatName:
        fmt.kind === "career_leagues"
          ? `🏟️ Carrera 3 Ligas A/B/C (36 equipos • ${legsNum === 1 ? "Una Rueda" : "Ida y Vuelta"})`
          : fmt.kind === "league"
            ? `${fmt.name} • ${legsNum === 1 ? "Una Rueda" : "Ida y Vuelta"}`
            : fmt.name,
      kind: fmt.kind,
      legs: legsNum,
      userTeam,
      userFormation: userFormation || "4-4-2",
      aiDifficulty: Math.max(1, Math.min(5, Number(aiDifficulty) || 3)),
      matchDurationMin: durMin,
      teams: teamsShuffled,
      phase:
        fmt.kind === "career_leagues"
          ? "career_leagues"
          : fmt.kind === "knockout"
            ? "knockout"
            : fmt.kind === "league"
              ? "league"
              : "groups", // groups | knockout | league | career_leagues | season_end | finished
      currentRoundIndex: 0,
      seasonNumber: 1,
      divisions: null,      // Solo en career_leagues: { A, B, C }
      lastSeasonSummary: null,
      seasonHistory: [],
      careerStats: {
        seasonsPlayed: 0,
        titlesA: 0,
        titlesB: 0,
        titlesC: 0,
        titlesCup: 0,
        promotions: 0,
        relegations: 0,
        allTimeScorers: {},
      },
      nationalCup: null,   // Solo en career_leagues: Copa Nacional de 36 clubes en paralelo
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

    if (fmt.kind === "career_leagues") {
      const divSize = fmt.divisionSize || 12;
      // Ordenar a los otros 35 clubes por nivel real (1..100) con leve variación orgánica (±3.5)
      // para que Liga A arranque con los clubes más fuertes, Liga B intermedios y Liga C en desarrollo
      const others = teamsShuffled
        .filter((t) => t !== userTeam)
        .map((t) => ({ name: t, seed: getClubRating(t) + (Math.random() - 0.5) * 7 }))
        .sort((a, b) => b.seed - a.seed)
        .map((x) => x.name);
      const divBuckets = { A: [], B: [], C: [] };
      const pref = ["A", "B", "C"].includes(startDivision) ? startDivision : ["A", "B", "C"][Math.floor(Math.random() * 3)];
      champ.startDivision = pref;
      divBuckets[pref].push(userTeam);
      let cursor = 0;
      for (const meta of DIVISION_META) {
        while (divBuckets[meta.key].length < divSize && cursor < others.length) {
          divBuckets[meta.key].push(others[cursor++]);
        }
      }
      champ.divisions = {};
      for (const meta of DIVISION_META) {
        const dTeams = divBuckets[meta.key];
        champ.divisions[meta.key] = {
          key: meta.key,
          name: meta.name,
          tier: meta.tier,
          icon: meta.icon,
          teams: dTeams,
          rounds: buildDoubleRoundRobin(dTeams, meta.key, meta.name, 1, legsNum),
        };
      }
      champ.nationalCup = createNationalCupState(champ.divisions, 1);
    } else if (fmt.kind === "worldcup") {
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
      const totalR = rr.length * legsNum;
      rr.forEach((pairs, rIdx) => {
        champ.leagueRounds.push({
          roundIdx: rIdx,
          label: `Fecha ${rIdx + 1} de ${totalR}${legsNum === 2 ? " (Ida)" : ""}`,
          matches: pairs.map(([h, a]) => mkMatch(`Fecha ${rIdx + 1}/${totalR}`, rIdx, h, a, false, "Liga")),
        });
      });
      if (legsNum === 2) {
        rr.forEach((pairs, idx) => {
          const rIdx = rr.length + idx;
          champ.leagueRounds.push({
            roundIdx: rIdx,
            label: `Fecha ${rIdx + 1} de ${totalR} (Vuelta)`,
            matches: pairs.map(([h, a]) => mkMatch(`Fecha ${rIdx + 1}/${totalR}`, rIdx, a, h, false, "Liga")),
          });
        });
      }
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

  function getTeamDivision(champ, teamName) {
    if (!champ || champ.kind !== "career_leagues" || !champ.divisions || !teamName) return null;
    for (const meta of DIVISION_META) {
      const div = champ.divisions[meta.key];
      if (div && Array.isArray(div.teams) && div.teams.includes(teamName)) return meta.key;
    }
    return null;
  }

  function getUserDivision(champ) {
    return getTeamDivision(champ, champ && champ.userTeam);
  }

  function getDivisionTable(champ, divKey) {
    if (!champ || !champ.divisions || !champ.divisions[divKey]) return [];
    const div = champ.divisions[divKey];
    const allM = (div.rounds || []).flatMap((r) => r.matches || []);
    return computeGroupTable(div.teams || [], allM);
  }

  function createNationalCupState(divisions, seasonNum) {
    const cTeams = shuffle((divisions && divisions.C && divisions.C.teams) || []);
    const prelimTeams = cTeams.slice(0, 8);
    const prelimByesC = cTeams.slice(8); // 4 equipos de Liga C arrancan directo en 16avos
    return {
      season: seasonNum || 1,
      activeRoundIdx: -1, // -1 = jugando Liga; 0..5 = jugando esa ronda de Copa Nacional
      nextCupIdx: 0,
      prelimTeams,
      prelimByesC,
      rounds: [], // [{ cupIdx, label, matches: [...] }]
      champion: null,
      runnerUp: null,
      userEliminated: false,
    };
  }

  function ensureNationalCup(champ) {
    if (!champ || champ.kind !== "career_leagues" || !champ.divisions) return null;
    if (!champ.nationalCup) {
      champ.nationalCup = createNationalCupState(champ.divisions, champ.seasonNumber || 1);
    }
    if (champ.careerStats && typeof champ.careerStats.titlesCup !== "number") {
      champ.careerStats.titlesCup = 0;
    }
    return champ.nationalCup;
  }

  function makeCupMatch(champ, cupIdx, label, matchNum, home, away) {
    return {
      id: `cup_s${champ.seasonNumber || 1}_r${cupIdx}_m${matchNum}`,
      stage: `Copa Nacional • ${label}`,
      cupStage: label,
      cupRoundIdx: cupIdx,
      isCup: true,
      roundIdx: cupIdx,
      groupName: `Copa Nacional • ${label}`,
      home,
      away,
      homeDiv: getTeamDivision(champ, home) || "",
      awayDiv: getTeamDivision(champ, away) || "",
      knockout: true,
      played: false,
      homeScore: null,
      awayScore: null,
      penHome: null,
      penAway: null,
      winner: null,
      events: [],
    };
  }

  function buildNextCupRound(champ, cupIdx) {
    const cup = ensureNationalCup(champ);
    if (!cup) return null;
    const schedList = getCupScheduleForChamp(champ);
    const sched = schedList[cupIdx];
    if (!sched) return null;

    let pairs = [];
    if (cupIdx === 0) {
      // Ronda Preliminar: 8 clubes de Liga C -> 4 cruces
      const pool = shuffle(cup.prelimTeams && cup.prelimTeams.length >= 2 ? cup.prelimTeams : ((champ.divisions.C && champ.divisions.C.teams) || []).slice(0, 8));
      for (let i = 0; i + 1 < pool.length; i += 2) {
        pairs.push([pool[i], pool[i + 1]]);
      }
    } else if (cupIdx === 1) {
      // Dieciseisavos de Final (32 clubes): 4 ganadores Preliminar + 4 Liga C restantes + 12 Liga B + 12 Liga A (sorteo abierto!)
      const prev = cup.rounds[0];
      const prelimWinners = prev ? prev.matches.map((m) => m.winner).filter(Boolean) : [];
      const pool32 = shuffle([
        ...prelimWinners,
        ...(cup.prelimByesC || []),
        ...((champ.divisions.B && champ.divisions.B.teams) || []),
        ...((champ.divisions.A && champ.divisions.A.teams) || []),
      ]);
      for (let i = 0; i + 1 < pool32.length; i += 2) {
        pairs.push([pool32[i], pool32[i + 1]]);
      }
    } else {
      const prev = cup.rounds[cupIdx - 1];
      const winners = prev ? prev.matches.map((m) => m.winner).filter(Boolean) : [];
      for (let i = 0; i + 1 < winners.length; i += 2) {
        pairs.push([winners[i], winners[i + 1]]);
      }
    }

    const roundObj = {
      cupIdx,
      label: sched.label,
      matches: pairs.map(([h, a], idx) => makeCupMatch(champ, cupIdx, sched.label, idx + 1, h, a)),
    };
    cup.rounds[cupIdx] = roundObj;
    cup.activeRoundIdx = cupIdx;
    return roundObj;
  }

  function isNationalCupActive(champ) {
    return !!(
      champ &&
      champ.phase === "career_leagues" &&
      champ.nationalCup &&
      champ.nationalCup.activeRoundIdx >= 0 &&
      champ.nationalCup.rounds &&
      champ.nationalCup.rounds[champ.nationalCup.activeRoundIdx]
    );
  }

  function getActiveRoundMatches(champ) {
    if (!champ || champ.phase === "finished" || champ.phase === "season_end") return [];
    if (champ.phase === "career_leagues" && champ.divisions) {
      if (isNationalCupActive(champ)) {
        const rd = champ.nationalCup.rounds[champ.nationalCup.activeRoundIdx];
        return rd && Array.isArray(rd.matches) ? rd.matches : [];
      }
      const list = [];
      for (const meta of DIVISION_META) {
        const div = champ.divisions[meta.key];
        const rd = div && div.rounds ? div.rounds[champ.currentRoundIndex] : null;
        if (rd && Array.isArray(rd.matches)) {
          for (const m of rd.matches) list.push(m);
        }
      }
      return list;
    }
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
    if (!champ || champ.phase === "finished" || champ.phase === "season_end") return null;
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

  function registerEventsIntoStats(champ, events, isCupMatch) {
    for (const ev of events || []) {
      const team = ev.teamName;
      const player = ev.playerName || "Jugador";
      if (!team) continue;
      const key = `${team}::${player}`;

      if (ev.type === "goal") {
        if (!champ.scorers[key]) champ.scorers[key] = { team, player, goals: 0, leagueGoals: 0, cupGoals: 0 };
        champ.scorers[key].goals++;
        if (isCupMatch) {
          champ.scorers[key].cupGoals = (champ.scorers[key].cupGoals || 0) + 1;
        } else {
          champ.scorers[key].leagueGoals = (champ.scorers[key].leagueGoals || 0) + 1;
        }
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

    const pwrH = teamPowerFromRoster(poolH, match.home);
    const pwrA = teamPowerFromRoster(poolA, match.away);
    const diff = (pwrH - pwrA) * 0.052;
    const durMin = Math.max(5, Number(champ && champ.matchDurationMin) || 15);
    const durScale = durMin <= 5 ? 0.78 : durMin <= 10 ? 0.90 : 1.0;
    const lambdaH = Math.max(0.22, Math.min(3.2, (1.35 + diff) * durScale));
    const lambdaA = Math.max(0.22, Math.min(3.2, (1.35 - diff) * durScale));

    const poisson = (lam) => {
      const L = Math.exp(-lam);
      let k = 0, p = 1;
      do { k++; p *= Math.random(); } while (p > L && k < 8);
      return k - 1;
    };

    const gH = poisson(lambdaH);
    const gA = poisson(lambdaA);
    const events = [];

    const scorerWeight = (p) => {
      const pos = String((p && (p.posicion_actual || p.posicion_ideal)) || "").trim().toUpperCase();
      let base = 1.4;
      if (pos === "DL" || pos.includes("DEL") || pos.includes("ATA") || pos === "CF" || pos === "ST") base = 3.0;
      else if (pos === "EXT" || pos.includes("EXTR") || pos.includes("PUNTERO") || pos.includes("WING")) base = 2.4;
      else if (pos === "ARM" || pos.includes("ENG") || pos === "MP") base = 2.1;
      else if (pos === "MC" || pos.includes("MED") || pos.includes("VOL")) base = 1.5;
      else if (pos === "LT" || pos.includes("LAT")) base = 0.95;
      else if (pos === "DFC" || pos.includes("DEF") || pos === "DC") base = 0.70;
      else if (pos === "GK" || pos.includes("ARQ") || pos.includes("GOL")) base = 0.08;
      // Leve afinidad goleadora determinista por jugador (0.75..1.35) para repartir goles de forma natural
      const nm = String((p && (p.nombre_completo || p.nombre)) || "");
      let h = 2166136261;
      for (let i = 0; i < nm.length; i++) {
        h ^= nm.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      const affinity = 0.75 + (((h >>> 0) % 1000) / 1000) * 0.60;
      return base * affinity;
    };

    const pickScorer = (pool) => {
      if (!pool || pool.length === 0) return "Jugador";
      let totalW = 0;
      const weights = new Array(pool.length);
      for (let i = 0; i < pool.length; i++) {
        const w = scorerWeight(pool[i]);
        weights[i] = w;
        totalW += w;
      }
      let r = Math.random() * totalW;
      for (let i = 0; i < pool.length; i++) {
        r -= weights[i];
        if (r <= 0) {
          const p = pool[i];
          return (p && (p.nombre_completo || p.nombre)) || "Jugador";
        }
      }
      const last = pool[pool.length - 1];
      return (last && (last.nombre_completo || last.nombre)) || "Jugador";
    };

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
    registerEventsIntoStats(champ, events, !!match.isCup);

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
    registerEventsIntoStats(champ, matchEvents || [], !!target.isCup);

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

    await advancePhaseIfRoundDone(champ);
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
    await advancePhaseIfRoundDone(champ);
    save(champ);
    return champ;
  }

  async function processScheduledCupRounds(champ) {
    const cup = ensureNationalCup(champ);
    if (!cup || cup.champion) return;
    const schedList = getCupScheduleForChamp(champ);

    while (cup.nextCupIdx < schedList.length) {
      const sched = schedList[cup.nextCupIdx];
      if (champ.currentRoundIndex < sched.afterLeagueRound) break;

      const rd = buildNextCupRound(champ, cup.nextCupIdx);
      if (!rd || rd.matches.length === 0) {
        cup.activeRoundIdx = -1;
        cup.nextCupIdx++;
        continue;
      }

      const userPlays = rd.matches.some((m) => m.home === champ.userTeam || m.away === champ.userTeam);
      if (userPlays) {
        // El usuario juega esta ronda de Copa Nacional en vivo
        cup.activeRoundIdx = cup.nextCupIdx;
        return;
      }

      // El usuario no juega esta ronda (bye en Preliminar o ya eliminado) -> simular silenciosamente
      for (const m of rd.matches) {
        if (!m.played) await simulateSingleMatch(champ, m);
      }
      completeFinishedCupRound(champ, rd);
    }
  }

  function completeFinishedCupRound(champ, rd) {
    const cup = champ.nationalCup;
    if (!cup || !rd) return;
    const userMatch = rd.matches.find((m) => m.home === champ.userTeam || m.away === champ.userTeam);
    if (userMatch && userMatch.winner && userMatch.winner !== champ.userTeam) {
      cup.userEliminated = true;
    }
    if (rd.cupIdx >= CUP_SCHEDULE.length - 1 || rd.matches.length <= 1) {
      const finalM = rd.matches[0];
      cup.champion = finalM ? finalM.winner : null;
      cup.runnerUp = finalM ? (finalM.winner === finalM.home ? finalM.away : finalM.home) : null;
      cup.activeRoundIdx = -1;
      cup.nextCupIdx = CUP_SCHEDULE.length;
      if (cup.champion && cup.champion === champ.userTeam) {
        BG.Progression?.recordChampionshipMilestone?.("title");
        window.StandaloneApp?.recordCustomClubMilestone?.(champ.userTeam, "title");
      }
    } else {
      cup.activeRoundIdx = -1;
      cup.nextCupIdx = rd.cupIdx + 1;
    }
  }

  async function advancePhaseIfRoundDone(champ) {
    const curMatches = getActiveRoundMatches(champ);
    if (curMatches.length === 0 || curMatches.some((m) => !m.played)) return;

    if (champ.phase === "career_leagues" && champ.divisions) {
      const totalRounds = (champ.divisions.A && champ.divisions.A.rounds ? champ.divisions.A.rounds.length : 22);
      if (isNationalCupActive(champ)) {
        const rd = champ.nationalCup.rounds[champ.nationalCup.activeRoundIdx];
        completeFinishedCupRound(champ, rd);
        await processScheduledCupRounds(champ);
        if (!isNationalCupActive(champ) && champ.currentRoundIndex >= totalRounds) {
          finalizeCareerSeason(champ);
        }
        return;
      }

      if (champ.currentRoundIndex + 1 < totalRounds) {
        champ.currentRoundIndex++;
        await processScheduledCupRounds(champ);
      } else {
        // Asegurar que la Copa Nacional haya coronado campeón antes de cerrar la temporada
        champ.currentRoundIndex = totalRounds;
        await processScheduledCupRounds(champ);
        if (isNationalCupActive(champ)) return;
        finalizeCareerSeason(champ);
      }
    } else if (champ.phase === "groups") {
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
        if (champ.champion && champ.champion === champ.userTeam) {
          BG.Progression?.recordChampionshipMilestone?.("title");
          window.StandaloneApp?.recordCustomClubMilestone?.(champ.userTeam, "title");
        }
        window.StandaloneApp?.clearPresetClubOverride?.(champ.userTeam);
      }
    } else if (champ.phase === "knockout") {
      const lastRound = champ.knockoutRounds[champ.knockoutRounds.length - 1];
      const winners = lastRound.matches.map((m) => m.winner).filter(Boolean);
      if (winners.length <= 1) {
        const finalM = lastRound.matches[0];
        champ.phase = "finished";
        champ.champion = finalM ? finalM.winner : null;
        champ.runnerUp = finalM ? (finalM.winner === finalM.home ? finalM.away : finalM.home) : null;
        if (champ.champion && champ.champion === champ.userTeam) {
          BG.Progression?.recordChampionshipMilestone?.("title");
          window.StandaloneApp?.recordCustomClubMilestone?.(champ.userTeam, "title");
        }
        window.StandaloneApp?.clearPresetClubOverride?.(champ.userTeam);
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

  /**
   * Cierra la temporada actual de Carrera 3 Ligas, calcula ascensos/descensos (3 y 3),
   * actualiza el palmarés histórico y prepara la transición a la siguiente temporada.
   */
  function finalizeCareerSeason(champ) {
    const tA = getDivisionTable(champ, "A");
    const tB = getDivisionTable(champ, "B");
    const tC = getDivisionTable(champ, "C");

    const champA = tA[0] ? tA[0].team : null;
    const runnerA = tA[1] ? tA[1].team : null;
    const champB = tB[0] ? tB[0].team : null;
    const champC = tC[0] ? tC[0].team : null;

    const relegatedToB = tA.slice(9, 12).map((r) => r.team);
    const promotedToA = tB.slice(0, 3).map((r) => r.team);
    const relegatedToC = tB.slice(9, 12).map((r) => r.team);
    const promotedToB = tC.slice(0, 3).map((r) => r.team);

    const userDiv = getUserDivision(champ) || "C";
    const userTable = userDiv === "A" ? tA : userDiv === "B" ? tB : tC;
    const userIdx = userTable.findIndex((r) => r.team === champ.userTeam);
    const userRow = userIdx >= 0 ? userTable[userIdx] : null;
    const userPos = userIdx >= 0 ? userIdx + 1 : 0;
    const userPts = userRow ? userRow.pts : 0;
    const userRecord = userRow
      ? { pj: userRow.pj, g: userRow.g, e: userRow.e, p: userRow.p, gf: userRow.gf, gc: userRow.gc, dg: userRow.dg, pts: userRow.pts }
      : { pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, dg: 0, pts: 0 };

    let userOutcome = "stayed";
    let userNextDiv = userDiv;
    if (userDiv === "A") {
      if (userPos === 1) userOutcome = "champion_a";
      else if (userPos >= 10) { userOutcome = "relegated"; userNextDiv = "B"; }
    } else if (userDiv === "B") {
      if (userPos <= 3) { userOutcome = userPos === 1 ? "champion_b_promoted" : "promoted"; userNextDiv = "A"; }
      else if (userPos >= 10) { userOutcome = "relegated"; userNextDiv = "C"; }
    } else if (userDiv === "C") {
      if (userPos <= 3) { userOutcome = userPos === 1 ? "champion_c_promoted" : "promoted"; userNextDiv = "B"; }
    }

    if (!champ.careerStats) {
      champ.careerStats = { seasonsPlayed: 0, titlesA: 0, titlesB: 0, titlesC: 0, titlesCup: 0, promotions: 0, relegations: 0, allTimeScorers: {} };
    }
    const cs = champ.careerStats;
    if (typeof cs.titlesCup !== "number") cs.titlesCup = 0;
    const cupChampion = (champ.nationalCup && champ.nationalCup.champion) || null;
    const cupRunnerUp = (champ.nationalCup && champ.nationalCup.runnerUp) || null;
    cs.seasonsPlayed++;
    if (champA === champ.userTeam) cs.titlesA++;
    if (champB === champ.userTeam) cs.titlesB++;
    if (champC === champ.userTeam) cs.titlesC++;
    if (cupChampion === champ.userTeam) cs.titlesCup++;
    if (userOutcome === "promoted" || userOutcome === "champion_b_promoted" || userOutcome === "champion_c_promoted") cs.promotions++;
    if (userOutcome === "relegated") cs.relegations++;

    // Acumular goleadores históricos de toda la carrera (claves normalizadas)
    if (!cs.allTimeScorers) cs.allTimeScorers = {};
    for (const sc of Object.values(champ.scorers || {})) {
      if (!sc || !sc.team) continue;
      const normK = `${sc.team}::${sc.player || "Jugador"}`;
      if (!cs.allTimeScorers[normK]) cs.allTimeScorers[normK] = { team: sc.team, player: sc.player || "Jugador", goals: 0 };
      cs.allTimeScorers[normK].goals += sc.goals || 0;
    }

    // Archivar goleadores históricos estrictamente por competición / división
    if (!cs.allTimeScorersByScope) cs.allTimeScorersByScope = { A: {}, B: {}, C: {}, CUP: {} };
    for (const scKey of ["A", "B", "C", "CUP"]) {
      if (!cs.allTimeScorersByScope[scKey]) cs.allTimeScorersByScope[scKey] = {};
      const bucket = cs.allTimeScorersByScope[scKey];
      const list = scKey === "CUP"
        ? getTopScorers(champ, 999, "cup", null)
        : getTopScorers(champ, 999, "league", scKey);
      for (const s of list) {
        const g = scKey === "CUP" ? (s.cupGoals || 0) : (s.leagueGoals || 0);
        if (g <= 0) continue;
        const mk = `${s.team}::${s.player}`;
        if (!bucket[mk]) bucket[mk] = { team: s.team, player: s.player, goals: 0 };
        bucket[mk].goals += g;
      }
    }

    const topSeason = getTopScorers(champ, 1)[0] || null;
    const topA = getTopScorers(champ, 1, "league", "A")[0] || null;
    const topB = getTopScorers(champ, 1, "league", "B")[0] || null;
    const topC = getTopScorers(champ, 1, "league", "C")[0] || null;
    const topCup = getTopScorers(champ, 1, "cup", null)[0] || null;
    const summary = {
      season: champ.seasonNumber || 1,
      championA: champA,
      runnerUpA: runnerA,
      championB: champB,
      championC: champC,
      cupChampion,
      cupRunnerUp,
      promotedToA,
      relegatedToB,
      promotedToB,
      relegatedToC,
      userDivision: userDiv,
      userNextDivision: userNextDiv,
      userPos,
      userPts,
      userRecord,
      userOutcome,
      topScorer: topSeason ? { player: topSeason.player, team: topSeason.team, goals: topSeason.goals } : null,
      topScorerA: topA ? { player: topA.player, team: topA.team, goals: topA.leagueGoals || topA.goals } : null,
      topScorerB: topB ? { player: topB.player, team: topB.team, goals: topB.leagueGoals || topB.goals } : null,
      topScorerC: topC ? { player: topC.player, team: topC.team, goals: topC.leagueGoals || topC.goals } : null,
      topScorerCup: topCup ? { player: topCup.player, team: topCup.team, goals: topCup.cupGoals || topCup.goals } : null,
    };

    if (!Array.isArray(champ.seasonHistory)) champ.seasonHistory = [];
    champ.seasonHistory.unshift(summary);
    champ.lastSeasonSummary = summary;
    champ.champion = champA;
    champ.runnerUp = runnerA;
    champ.phase = "season_end";
    if (BG.Achievements && typeof BG.Achievements.onCareerSeasonEnded === "function") {
      BG.Achievements.onCareerSeasonEnded(summary, champ.userTeam, champ);
    }
    if (userOutcome === "champion_a") {
      BG.Progression?.recordChampionshipMilestone?.("title");
      window.StandaloneApp?.recordCustomClubMilestone?.(champ.userTeam, "title");
    } else if (userOutcome === "promoted" || userOutcome === "champion_b_promoted" || userOutcome === "champion_c_promoted") {
      BG.Progression?.recordChampionshipMilestone?.("promotion");
      window.StandaloneApp?.recordCustomClubMilestone?.(champ.userTeam, "promotion");
    }
  }

  /**
   * Inicia la siguiente temporada aplicando los 3 ascensos y 3 descensos entre Liga A, Liga B y Liga C
   * y generando un nuevo fixture completo de 22 fechas (Ida y Vuelta).
   */
  function startNextCareerSeason(champ) {
    if (!champ || champ.kind !== "career_leagues" || champ.phase !== "season_end" || !champ.divisions) {
      return champ;
    }
    const tA = getDivisionTable(champ, "A").map((r) => r.team);
    const tB = getDivisionTable(champ, "B").map((r) => r.team);
    const tC = getDivisionTable(champ, "C").map((r) => r.team);

    const nextA = [...tA.slice(0, 9), ...tB.slice(0, 3)];
    const nextB = [...tA.slice(9, 12), ...tB.slice(3, 9), ...tC.slice(0, 3)];
    const nextC = [...tB.slice(9, 12), ...tC.slice(3, 12)];

    const nextSeason = (champ.seasonNumber || 1) + 1;
    champ.seasonNumber = nextSeason;
    champ.currentRoundIndex = 0;
    champ.phase = "career_leagues";
    champ.champion = null;
    champ.runnerUp = null;
    champ.lastSeasonSummary = null;
    champ.scorers = {};
    champ.cards = {};
    champ.suspensions = {};

    const nextMap = { A: nextA, B: nextB, C: nextC };
    const legsNum = Number(champ.legs) === 1 ? 1 : 2;
    champ.divisions = {};
    for (const meta of DIVISION_META) {
      const dTeams = nextMap[meta.key];
      champ.divisions[meta.key] = {
        key: meta.key,
        name: meta.name,
        tier: meta.tier,
        icon: meta.icon,
        teams: dTeams,
        rounds: buildDoubleRoundRobin(dTeams, meta.key, meta.name, nextSeason, legsNum),
      };
    }
    champ.nationalCup = createNationalCupState(champ.divisions, nextSeason);

    save(champ);
    return champ;
  }

  /**
   * Devuelve goleadores históricos acumulados (temporadas finalizadas + goles en curso de la temporada actual).
   * Si se pasa teamFilter, devuelve únicamente los jugadores de ese club (ej. goles acumulados de tu equipo).
   * Si se pasa scope ('A' | 'B' | 'C' | 'CUP'), filtra estrictamente a esa competición/división.
   */
  function getCareerAllTimeScorers(champ, limit, teamFilter, scope) {
    if (!champ) return [];
    const scScope = ["A", "B", "C", "CUP"].includes(scope) ? scope : null;
    const map = {};

    if (scScope) {
      const byScope = (champ.careerStats && champ.careerStats.allTimeScorersByScope) || {};
      const pastBucket = byScope[scScope] || {};
      for (const sc of Object.values(pastBucket)) {
        if (!sc || !sc.team) continue;
        if (teamFilter && sc.team !== teamFilter) continue;
        const pl = sc.player || "Jugador";
        const mk = `${sc.team}::${pl}`;
        if (!map[mk]) map[mk] = { team: sc.team, player: pl, pastGoals: 0, seasonGoals: 0, goals: 0 };
        map[mk].pastGoals += sc.goals || 0;
        map[mk].goals = map[mk].pastGoals + map[mk].seasonGoals;
      }
      const curList = scScope === "CUP"
        ? getTopScorers(champ, 999, "cup", null)
        : getTopScorers(champ, 999, "league", scScope);
      const alreadyArchived = champ.phase === "season_end" && Object.keys(pastBucket).length > 0;
      for (const sc of curList) {
        if (teamFilter && sc.team !== teamFilter) continue;
        const g = scScope === "CUP" ? (sc.cupGoals || 0) : (sc.leagueGoals || 0);
        if (g <= 0) continue;
        const mk = `${sc.team}::${sc.player}`;
        if (!map[mk]) map[mk] = { team: sc.team, player: sc.player, pastGoals: 0, seasonGoals: 0, goals: 0 };
        if (alreadyArchived) {
          map[mk].seasonGoals = g;
        } else {
          map[mk].seasonGoals += g;
          map[mk].goals = map[mk].pastGoals + map[mk].seasonGoals;
        }
      }
      return Object.values(map)
        .filter((x) => x.goals > 0)
        .sort((a, b) => b.goals - a.goals || b.seasonGoals - a.seasonGoals || a.player.localeCompare(b.player))
        .slice(0, limit || 25);
    }

    const past = (champ.careerStats && champ.careerStats.allTimeScorers) || {};
    for (const sc of Object.values(past)) {
      if (!sc || !sc.team) continue;
      if (teamFilter && sc.team !== teamFilter) continue;
      const pl = sc.player || "Jugador";
      const mk = `${sc.team}::${pl}`;
      if (!map[mk]) map[mk] = { team: sc.team, player: pl, pastGoals: 0, seasonGoals: 0, goals: 0 };
      map[mk].pastGoals += sc.goals || 0;
      map[mk].goals = map[mk].pastGoals + map[mk].seasonGoals;
    }
    // Sumar la temporada actual SOLO si aún no fue volcada a allTimeScorers (es decir, si phase !== 'season_end')
    if (champ.phase !== "season_end") {
      for (const sc of Object.values(champ.scorers || {})) {
        if (!sc || !sc.team) continue;
        if (teamFilter && sc.team !== teamFilter) continue;
        const pl = sc.player || "Jugador";
        const mk = `${sc.team}::${pl}`;
        if (!map[mk]) {
          map[mk] = { team: sc.team, player: pl, pastGoals: 0, seasonGoals: 0, goals: 0 };
        }
        map[mk].seasonGoals += sc.goals || 0;
        map[mk].goals = map[mk].pastGoals + map[mk].seasonGoals;
      }
    } else {
      // En season_end, la temporada recién cerrada ya está sumada en pastGoals; mostrar sus goles de esta temporada como referencia
      for (const sc of Object.values(champ.scorers || {})) {
        if (!sc || !sc.team) continue;
        if (teamFilter && sc.team !== teamFilter) continue;
        const pl = sc.player || "Jugador";
        const mk = `${sc.team}::${pl}`;
        if (map[mk]) map[mk].seasonGoals = (map[mk].seasonGoals || 0) + (sc.goals || 0);
      }
    }
    return Object.values(map)
      .filter((x) => x.goals > 0)
      .sort((a, b) => b.goals - a.goals || b.seasonGoals - a.seasonGoals || a.player.localeCompare(b.player))
      .slice(0, limit || 25);
  }

  /**
   * Palmarés histórico de ganadores de Liga A, Liga B, Liga C y Copa Nacional.
   * Si se pasa divFilter ('A' | 'B' | 'C' | 'CUP'), devuelve solo clubes campeones de esa competición.
   */
  function getCareerLeagueWinners(champ, divFilter) {
    const hist = Array.isArray(champ && champ.seasonHistory) ? champ.seasonHistory : [];
    const clubMap = {};
    const addTitle = (team, divKey) => {
      if (!team) return;
      if (!clubMap[team]) clubMap[team] = { team, A: 0, B: 0, C: 0, cup: 0, total: 0, titles: 0 };
      clubMap[team][divKey]++;
      clubMap[team].total++;
    };
    for (const h of hist) {
      addTitle(h.championA, "A");
      addTitle(h.championB, "B");
      addTitle(h.championC, "C");
      addTitle(h.cupChampion, "cup");
    }
    if (["A", "B", "C", "CUP"].includes(divFilter)) {
      const key = divFilter === "CUP" ? "cup" : divFilter;
      return Object.values(clubMap)
        .filter((c) => (c[key] || 0) > 0)
        .map((c) => ({ ...c, titles: c[key] || 0 }))
        .sort((a, b) => (b.titles - a.titles) || a.team.localeCompare(b.team));
    }
    return Object.values(clubMap).sort(
      (a, b) => (b.A - a.A) || (b.cup - a.cup) || (b.B - a.B) || (b.C - a.C) || (b.total - a.total) || a.team.localeCompare(b.team)
    );
  }

  /**
   * Resumen acumulado y evolución temporada a temporada del club del usuario (incluyendo la temporada en curso).
   * Si se pasa divFilter ('A' | 'B' | 'C'), filtra únicamente las temporadas en esa división.
   */
  function getUserCareerEvolution(champ, divFilter) {
    if (!champ || champ.kind !== "career_leagues") return null;
    const onlyDiv = ["A", "B", "C"].includes(divFilter) ? divFilter : null;
    const hist = Array.isArray(champ.seasonHistory) ? champ.seasonHistory : [];
    const seasons = [];
    const totals = { pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, pts: 0 };
    let bestTier = 99;
    let bestPos = 99;
    let bestLabel = "—";
    const tierOrder = { A: 1, B: 2, C: 3 };

    const updateBest = (divKey, pos) => {
      const t = tierOrder[divKey] || 9;
      if (pos > 0 && (t < bestTier || (t === bestTier && pos < bestPos))) {
        bestTier = t;
        bestPos = pos;
        bestLabel = `${pos}° Liga ${divKey}`;
      }
    };

    // Temporada en curso (si no está ya cerrada en seasonHistory)
    if (champ.phase !== "season_end" && champ.divisions) {
      const uDiv = getUserDivision(champ) || "C";
      if (!onlyDiv || uDiv === onlyDiv) {
        const tbl = getDivisionTable(champ, uDiv);
        const idx = tbl.findIndex((r) => r.team === champ.userTeam);
        const row = idx >= 0 ? tbl[idx] : { pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, dg: 0, pts: 0 };
        const pos = idx >= 0 ? idx + 1 : 0;
        if (row.pj > 0) updateBest(uDiv, pos);
        totals.pj += row.pj; totals.g += row.g; totals.e += row.e; totals.p += row.p;
        totals.gf += row.gf; totals.gc += row.gc; totals.pts += row.pts;
        seasons.push({
          season: champ.seasonNumber || 1,
          inProgress: true,
          division: uDiv,
          pos,
          record: row,
          outcome: "in_progress",
        });
      }
    }

    for (const h of hist) {
      if (onlyDiv && h.userDivision !== onlyDiv) continue;
      const rec = h.userRecord || { pj: 22, g: 0, e: 0, p: 0, gf: 0, gc: 0, dg: 0, pts: h.userPts || 0 };
      totals.pj += rec.pj || 0;
      totals.g += rec.g || 0;
      totals.e += rec.e || 0;
      totals.p += rec.p || 0;
      totals.gf += rec.gf || 0;
      totals.gc += rec.gc || 0;
      totals.pts += rec.pts || h.userPts || 0;
      updateBest(h.userDivision, h.userPos);
      seasons.push({
        season: h.season,
        inProgress: false,
        division: h.userDivision,
        pos: h.userPos,
        record: rec,
        outcome: h.userOutcome,
        nextDivision: h.userNextDivision,
      });
    }

    const effPct = totals.pj > 0 ? Math.round((totals.pts / (totals.pj * 3)) * 100) : 0;
    return { totals, effPct, bestLabel, seasons };
  }

  function getTopScorers(champ, limit, competitionFilter, divisionFilter) {
    const mode = competitionFilter === "league" || competitionFilter === "cup" ? competitionFilter : "all";
    const divKey = ["A", "B", "C"].includes(divisionFilter) ? divisionFilter : null;
    if (!champ) return [];

    // En Carrera 3 Ligas, reconstruir/verificar desglose exacto Liga (y división) vs Copa desde los partidos jugados
    // (100% retrocompatible con carreras guardadas antes de separar leagueGoals / cupGoals)
    if (champ.kind === "career_leagues" && champ.divisions) {
      const byKey = {};
      const addGoal = (team, player, isCup) => {
        if (!team) return;
        const pl = player || "Jugador";
        const key = `${team}::${pl}`;
        if (!byKey[key]) byKey[key] = { team, player: pl, goals: 0, leagueGoals: 0, cupGoals: 0 };
        byKey[key].goals++;
        if (isCup) byKey[key].cupGoals++;
        else byKey[key].leagueGoals++;
      };
      if (mode !== "cup") {
        const divKeys = divKey ? [divKey] : DIVISION_META.map((meta) => meta.key);
        for (const k of divKeys) {
          const div = champ.divisions[k];
          for (const rd of (div && div.rounds) || []) {
            for (const m of (rd && rd.matches) || []) {
              if (!m || !m.played || !Array.isArray(m.events)) continue;
              for (const ev of m.events) {
                if (ev && ev.type === "goal") addGoal(ev.teamName, ev.playerName, false);
              }
            }
          }
        }
      }
      if (!divKey && mode !== "league" && champ.nationalCup && Array.isArray(champ.nationalCup.rounds)) {
        for (const rd of champ.nationalCup.rounds) {
          for (const m of (rd && rd.matches) || []) {
            if (!m || !m.played || !Array.isArray(m.events)) continue;
            for (const ev of m.events) {
              if (ev && ev.type === "goal") addGoal(ev.teamName, ev.playerName, true);
            }
          }
        }
      }
      const list = Object.values(byKey);
      if (list.length > 0 || divKey || mode === "cup" || mode === "league") {
        return list
          .map((s) => ({
            ...s,
            displayGoals: mode === "league" ? s.leagueGoals : mode === "cup" ? s.cupGoals : s.goals,
          }))
          .filter((s) => s.displayGoals > 0)
          .sort((a, b) => b.displayGoals - a.displayGoals || b.goals - a.goals || a.player.localeCompare(b.player))
          .slice(0, limit || 20);
      }
    }

    return Object.values(champ.scorers || {})
      .map((s) => {
        const lg = typeof s.leagueGoals === "number" ? s.leagueGoals : s.goals;
        const cg = typeof s.cupGoals === "number" ? s.cupGoals : 0;
        const dg = mode === "league" ? lg : mode === "cup" ? cg : s.goals;
        return { ...s, leagueGoals: lg, cupGoals: cg, displayGoals: dg };
      })
      .filter((s) => s.displayGoals > 0)
      .sort((a, b) => b.displayGoals - a.displayGoals || b.goals - a.goals || a.player.localeCompare(b.player))
      .slice(0, limit || 20);
  }

  function getDisciplineTable(champ, limit, scope) {
    if (champ && champ.kind === "career_leagues" && champ.divisions && ["A", "B", "C", "CUP"].includes(scope)) {
      const rounds = scope === "CUP"
        ? ((champ.nationalCup && champ.nationalCup.rounds) || [])
        : ((champ.divisions[scope] && champ.divisions[scope].rounds) || []);
      const byKey = {};
      for (const rd of rounds) {
        for (const m of (rd && rd.matches) || []) {
          if (!m || !m.played || !Array.isArray(m.events)) continue;
          for (const ev of m.events) {
            if (!ev || (ev.type !== "yellow" && ev.type !== "red") || !ev.teamName) continue;
            const team = ev.teamName;
            const player = ev.playerName || "Jugador";
            const key = `${team}::${player}`;
            if (!byKey[key]) byKey[key] = { team, player, yellows: 0, reds: 0, suspAccum: 0 };
            if (ev.type === "yellow") {
              byKey[key].yellows++;
            } else {
              byKey[key].reds++;
              byKey[key].suspAccum += Math.max(1, Number(ev.suspensionMatches) || 1);
            }
          }
        }
      }
      return Object.entries(byKey)
        .map(([key, c]) => ({
          ...c,
          pendingSusp: (champ.suspensions && champ.suspensions[key]) || 0,
        }))
        .sort((a, b) => (b.reds - a.reds) || (b.pendingSusp - a.pendingSusp) || (b.yellows - a.yellows) || a.player.localeCompare(b.player))
        .slice(0, limit || 25);
    }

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

    if (champ.kind === "career_leagues" && champ.divisions) {
      const totalRounds = (champ.divisions.A && champ.divisions.A.rounds ? champ.divisions.A.rounds.length : 22);
      for (let rIdx = 0; rIdx < totalRounds; rIdx++) {
        const played = [];
        for (const meta of DIVISION_META) {
          const div = champ.divisions[meta.key];
          const rd = div && div.rounds ? div.rounds[rIdx] : null;
          if (rd && Array.isArray(rd.matches)) {
            for (const m of rd.matches) {
              if (m.played) played.push(m);
            }
          }
        }
        if (played.length > 0) {
          const leg = rIdx < totalRounds / 2 ? "Ida" : "Vuelta";
          sections.push({
            key: `car_s${champ.seasonNumber || 1}_r${rIdx}`,
            label: `Temporada ${champ.seasonNumber || 1} • Fecha ${rIdx + 1}/${totalRounds} (${leg})`,
            order: rIdx,
            matches: played,
          });
        }
      }
      if (champ.nationalCup && Array.isArray(champ.nationalCup.rounds)) {
        champ.nationalCup.rounds.forEach((rd, idx) => {
          const played = (rd && rd.matches ? rd.matches : []).filter((m) => m.played);
          if (played.length > 0) {
            const sched = CUP_SCHEDULE[idx];
            sections.push({
              key: `cup_s${champ.seasonNumber || 1}_r${idx}`,
              label: `🏆 Copa Nacional • ${rd.label || `Ronda ${idx + 1}`}`,
              order: (sched ? sched.afterLeagueRound : idx) - 0.1,
              matches: played,
            });
          }
        });
        sections.sort((a, b) => a.order - b.order);
      }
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

  /**
   * Devuelve todas las fechas/fases futuras pendientes del campeonato en orden cronológico ascendente.
   */
  function getUpcomingRoundsSchedule(champ) {
    if (!champ || champ.phase === "finished" || champ.phase === "season_end") return [];
    const sections = [];

    if (champ.kind === "career_leagues" && champ.divisions) {
      const totalRounds = (champ.divisions.A && champ.divisions.A.rounds ? champ.divisions.A.rounds.length : 22);
      const isCupNow = isNationalCupActive(champ);
      for (let rIdx = 0; rIdx < totalRounds; rIdx++) {
        const pending = [];
        for (const meta of DIVISION_META) {
          const div = champ.divisions[meta.key];
          const rd = div && div.rounds ? div.rounds[rIdx] : null;
          if (rd && Array.isArray(rd.matches)) {
            for (const m of rd.matches) {
              if (!m.played) pending.push(m);
            }
          }
        }
        if (pending.length > 0) {
          const leg = Number(champ.legs) === 1 ? "" : (rIdx < totalRounds / 2 ? " (Ida)" : " (Vuelta)");
          sections.push({
            key: `car_s${champ.seasonNumber || 1}_r${rIdx}`,
            label: `Temporada ${champ.seasonNumber || 1} • Fecha ${rIdx + 1}/${totalRounds}${leg}`,
            order: rIdx,
            isCurrent: !isCupNow && rIdx === champ.currentRoundIndex,
            matches: pending,
          });
        }
      }
      if (champ.nationalCup && Array.isArray(champ.nationalCup.rounds)) {
        const schedList = getCupScheduleForChamp(champ);
        champ.nationalCup.rounds.forEach((rd, idx) => {
          const pending = (rd && rd.matches ? rd.matches : []).filter((m) => !m.played);
          if (pending.length > 0) {
            const sched = schedList[idx];
            sections.push({
              key: `cup_s${champ.seasonNumber || 1}_r${idx}`,
              label: `🏆 Copa Nacional • ${rd.label || `Ronda ${idx + 1}`}`,
              order: (sched ? sched.afterLeagueRound : idx) - 0.1,
              isCurrent: isCupNow && idx === champ.nationalCup.activeRoundIdx,
              matches: pending,
            });
          }
        });
      }
      sections.sort((a, b) => a.order - b.order);
      return sections;
    }

    if (champ.kind === "worldcup" && Array.isArray(champ.groups)) {
      const byRound = new Map();
      for (const g of champ.groups) {
        for (const m of g.matches || []) {
          if (m.played) continue;
          const rIdx = Number(m.roundIdx) || 0;
          if (!byRound.has(rIdx)) {
            byRound.set(rIdx, {
              key: `grp_${rIdx}`,
              label: `Fase de Grupos • Fecha ${rIdx + 1}`,
              order: rIdx,
              isCurrent: champ.phase === "groups" && rIdx === champ.currentRoundIndex,
              matches: [],
            });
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
        const pending = (rd.matches || []).filter((m) => !m.played);
        if (pending.length > 0) {
          sections.push({
            key: `lg_${idx}`,
            label: `Liga • Fecha ${idx + 1}/${champ.leagueRounds.length}`,
            order: idx,
            isCurrent: champ.phase === "league" && idx === champ.currentRoundIndex,
            matches: pending,
          });
        }
      });
    }

    if (Array.isArray(champ.knockoutRounds)) {
      champ.knockoutRounds.forEach((rd, idx) => {
        const pending = (rd.matches || []).filter((m) => !m.played);
        if (pending.length > 0) {
          sections.push({
            key: `ko_${idx}`,
            label: `Eliminatoria • ${rd.label || `Ronda ${idx + 1}`}`,
            order: 100 + idx,
            isCurrent: champ.phase === "knockout" && idx === champ.knockoutRounds.length - 1,
            matches: pending,
          });
        }
      });
    }

    return sections;
  }

  function renameTeamInChamp(champ, oldName, newName) {
    if (!champ || !oldName || !newName || oldName === newName) return false;
    const oldNorm = String(oldName).trim().toLowerCase();
    let changed = false;

    function walk(node) {
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) {
          if (typeof node[i] === "string" && node[i].trim().toLowerCase() === oldNorm) {
            node[i] = newName;
            changed = true;
          } else if (node[i] && typeof node[i] === "object") {
            walk(node[i]);
          }
        }
        return;
      }
      if (!node || typeof node !== "object") return;
      const keys = Object.keys(node);
      for (const k of keys) {
        const val = node[k];
        if (typeof val === "string" && val.trim().toLowerCase() === oldNorm) {
          node[k] = newName;
          changed = true;
        } else if (val && typeof val === "object") {
          walk(val);
        }
        if (k.trim().toLowerCase() === oldNorm && k !== newName) {
          node[newName] = node[k];
          delete node[k];
          changed = true;
        }
      }
    }

    walk(champ);

    // Re-key composite "team::player" maps and merge any split counters after club rename
    const rekeyPlayerMap = (obj, kind) => {
      if (!obj || typeof obj !== "object") return;
      const entries = Object.entries(obj);
      let mapChanged = false;
      const next = {};
      for (const [k, v] of entries) {
        let nk = k;
        const sep = k.indexOf("::");
        if (sep > 0 && k.slice(0, sep).trim().toLowerCase() === oldNorm) {
          nk = `${newName}::${k.slice(sep + 2)}`;
          mapChanged = true;
          changed = true;
        }
        if (kind === "susp") {
          next[nk] = Math.max(Number(next[nk]) || 0, Number(v) || 0);
        } else if (kind === "scorer") {
          const team = (v && v.team && String(v.team).trim().toLowerCase() === oldNorm) ? newName : ((v && v.team) || newName);
          const player = (v && v.player) || (sep > 0 ? k.slice(sep + 2) : "Jugador");
          if (!next[nk]) {
            next[nk] = { team, player, goals: 0, leagueGoals: 0, cupGoals: 0 };
          }
          next[nk].goals += Number(v && v.goals) || 0;
          if (typeof (v && v.leagueGoals) === "number") next[nk].leagueGoals += v.leagueGoals;
          if (typeof (v && v.cupGoals) === "number") next[nk].cupGoals += v.cupGoals;
        } else if (kind === "card") {
          const team = (v && v.team && String(v.team).trim().toLowerCase() === oldNorm) ? newName : ((v && v.team) || newName);
          const player = (v && v.player) || (sep > 0 ? k.slice(sep + 2) : "Jugador");
          if (!next[nk]) {
            next[nk] = { team, player, yellows: 0, reds: 0, suspAccum: 0 };
          }
          next[nk].yellows += Number(v && v.yellows) || 0;
          next[nk].reds += Number(v && v.reds) || 0;
          next[nk].suspAccum += Number(v && v.suspAccum) || 0;
        } else {
          next[nk] = v;
        }
      }
      if (mapChanged) {
        for (const k of Object.keys(obj)) delete obj[k];
        Object.assign(obj, next);
      }
    };

    rekeyPlayerMap(champ.scorers, "scorer");
    rekeyPlayerMap(champ.cards, "card");
    rekeyPlayerMap(champ.suspensions, "susp");
    if (champ.careerStats) {
      rekeyPlayerMap(champ.careerStats.allTimeScorers, "scorer");
      if (champ.careerStats.allTimeScorersByScope) {
        for (const bk of Object.keys(champ.careerStats.allTimeScorersByScope)) {
          rekeyPlayerMap(champ.careerStats.allTimeScorersByScope[bk], "scorer");
        }
      }
    }

    if (changed) save(champ);
    return changed;
  }

  function getTeamStandingSummary(champ, teamName) {
    if (!champ || !teamName) return null;
    if (champ.kind === "career_leagues" && champ.divisions) {
      const divKey = getTeamDivision(champ, teamName);
      if (!divKey) return null;
      const rows = getDivisionTable(champ, divKey);
      const idx = rows.findIndex((r) => r.team === teamName);
      if (idx < 0) return null;
      return Object.assign({ pos: idx + 1, total: rows.length, divKey, groupName: null }, rows[idx]);
    }
    if (champ.kind === "league" && Array.isArray(champ.leagueRounds)) {
      const allM = champ.leagueRounds.flatMap((r) => r.matches || []);
      const rows = computeGroupTable(champ.teams || [], allM);
      const idx = rows.findIndex((r) => r.team === teamName);
      if (idx < 0) return null;
      return Object.assign({ pos: idx + 1, total: rows.length, divKey: null, groupName: null }, rows[idx]);
    }
    if (champ.kind === "worldcup" && Array.isArray(champ.groups)) {
      for (const g of champ.groups) {
        if (!Array.isArray(g.teams) || !g.teams.includes(teamName)) continue;
        const rows = computeGroupTable(g.teams, g.matches || []);
        const idx = rows.findIndex((r) => r.team === teamName);
        if (idx >= 0) {
          return Object.assign({ pos: idx + 1, total: rows.length, divKey: null, groupName: g.name }, rows[idx]);
        }
      }
    }
    return null;
  }

  function getTeamRecentForm(champ, teamName, limit) {
    if (!champ || !teamName) return [];
    const maxN = Math.max(1, Number(limit) || 5);
    const items = [];
    const pushMatch = (m, order, isCupFlag) => {
      if (!m || !m.played || (m.home !== teamName && m.away !== teamName)) return;
      const isHome = m.home === teamName;
      const uG = Number(isHome ? m.homeScore : m.awayScore) || 0;
      const rG = Number(isHome ? m.awayScore : m.homeScore) || 0;
      const hasPen = m.penHome !== null && m.penHome !== undefined;
      let res = "D";
      if (uG > rG) res = "W";
      else if (uG < rG) res = "L";
      else if (hasPen && m.winner) res = m.winner === teamName ? "W" : "L";
      items.push({
        order,
        res,
        isHome,
        opponent: isHome ? m.away : m.home,
        score: `${uG}-${rG}`,
        pen: hasPen ? `${isHome ? m.penHome : m.penAway}-${isHome ? m.penAway : m.penHome}` : null,
        isCup: !!isCupFlag,
        stage: m.stage || "",
      });
    };

    if (champ.kind === "career_leagues" && champ.divisions) {
      const divKey = getTeamDivision(champ, teamName);
      const div = divKey ? champ.divisions[divKey] : null;
      if (div && Array.isArray(div.rounds)) {
        div.rounds.forEach((rd, rIdx) => {
          (rd.matches || []).forEach((m) => pushMatch(m, rIdx * 10, false));
        });
      }
      if (champ.nationalCup && Array.isArray(champ.nationalCup.rounds)) {
        const sched = getCupScheduleForChamp(champ);
        champ.nationalCup.rounds.forEach((rd, cIdx) => {
          const afterR = (sched[cIdx] && sched[cIdx].afterLeagueRound) || (cIdx * 4 + 3);
          if (rd && Array.isArray(rd.matches)) {
            rd.matches.forEach((m) => pushMatch(m, (afterR - 1) * 10 + 5, true));
          }
        });
      }
    } else if (champ.kind === "league" && Array.isArray(champ.leagueRounds)) {
      champ.leagueRounds.forEach((rd, rIdx) => {
        (rd.matches || []).forEach((m) => pushMatch(m, rIdx * 10, false));
      });
    } else if (champ.kind === "worldcup") {
      (champ.groups || []).forEach((g) => {
        (g.matches || []).forEach((m) => pushMatch(m, (Number(m.roundIdx) || 0) * 10, false));
      });
      (champ.knockoutRounds || []).forEach((rd, kIdx) => {
        (rd.matches || []).forEach((m) => pushMatch(m, 100 + kIdx * 10, true));
      });
    } else if (Array.isArray(champ.knockoutRounds)) {
      champ.knockoutRounds.forEach((rd, kIdx) => {
        (rd.matches || []).forEach((m) => pushMatch(m, kIdx * 10, true));
      });
    }

    items.sort((a, b) => a.order - b.order);
    return items.slice(-maxN);
  }

  BG.Championship = {
    FORMATS,
    DIVISION_META,
    CUP_SCHEDULE,
    getCupScheduleForChamp,
    loadSaved,
    save,
    renameTeamInChamp,
    createChampionship,
    computeGroupTable,
    getTeamDivision,
    getUserDivision,
    getDivisionTable,
    getTeamStandingSummary,
    getTeamRecentForm,
    ensureNationalCup,
    isNationalCupActive,
    startNextCareerSeason,
    getActiveRoundMatches,
    getPlayedRoundsHistory,
    getUpcomingRoundsSchedule,
    getNextUserMatch,
    getSuspendedPlayersForTeam,
    recordUserMatchAndSimulateRest,
    simulateCurrentRoundAll,
    simulatePenaltyShootout,
    getTopScorers,
    getCareerAllTimeScorers,
    getCareerLeagueWinners,
    getUserCareerEvolution,
    getDisciplineTable,
  };
})(window.BotonGame);
