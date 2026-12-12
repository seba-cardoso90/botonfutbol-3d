/**
 * BotónFútbol 3D — Sistema Completo de Idiomas (ES / PT / EN)
 * - Detecta automáticamente el idioma del navegador la primera vez y guarda la preferencia en localStorage.
 * - Traduce tanto etiquetas estáticas ([data-i18n]) como toda la UI dinámica generada por el motor
 *   (campeonatos, tablas, llaves, sorteos, pelotas paradas, relato, inspector, cambios, 11 inicial y alertas)
 *   conservando el texto canónico original para permitir cambiar entre ES / PT / EN en vivo sin recargar.
 */
(function () {
  "use strict";

  const LANG_KEY = "botonfutbol_lang_v1";

  const DICT = {
    es: {
      brand_sub: "Simulador Oficial de Fútbol de Botones • Edición Offline",
      btn_help: "📖 Cómo Jugar",
      btn_clubs: "🛠️ Mis Clubes",
      btn_feedback: "💬 Feedback",
      btn_install: "📲 Instalar App",
      sound_on: "🔊 Sonido: ON",
      sound_off: "🔇 Sonido: OFF",
      rotate_tip: "📱 Girá el teléfono en horizontal para ver la mesa completa con máxima comodidad.",
      hub_title: "🎮 Elegí tu Modo de Juego",
      hub_sub: "48 clubes originales con atributos físicos reales (altura, diámetro, pulido, limado e inclinación), 5 niveles de IA con aprendizaje táctico, Carrera 3 Ligas A/B/C, campeonatos completos y reglamento oficial.",
      tab_quick: "⚽ Partido Rápido",
      tab_online: "🌐 Multijugador Online",
      tab_champ: "🏆 Campeonatos (1 Jugador)",
      online_beta_tag: "1 vs 1 por código en tiempo real",
      online_create_title: "🏠 Crear Sala Online",
      online_create_desc: "Generá un código de 6 letras y pasáselo a tu rival por WhatsApp para jugar 1 vs 1 a distancia.",
      online_join_title: "🚀 Unirse a una Sala",
      online_join_desc: "Ingresá el código que te compartió el anfitrión, elegí tu club y saltá a la mesa.",
      online_code_lbl: "Código de Sala (6 caracteres)",
      online_arrow_lbl: "🏹 Habilitar flecha guía (fija para ambos jugadores)",
      online_lobby_title: "Sala creada — Compartí este código con tu rival:",
      online_lobby_wait: "⏳ Esperando que tu rival se conecte a la sala...",
      online_copy_code: "📋 Copiar Código",
      online_copy_link: "🔗 Copiar Enlace",
      online_cancel: "✕ Cancelar Sala",
      tab_editor: "🛠️ Crear / Editar Mi Club",
      lbl_team1: "Equipo Local / Jugador 1",
      lbl_team2: "Equipo Visitante / Jugador 2 (o IA)",
      lbl_form: "Formación inicial",
      btn_lineup: "👥 Elegir 11 inicial",
      lbl_mode: "Modalidad de Juego",
      opt_mode_ai: "🤖 1 Jugador vs Máquina (IA Táctica)",
      opt_mode_2p: "👥 2 Jugadores en este dispositivo (Turnos • 15s)",
      lbl_ai_diff: "Nivel de Dificultad de la IA",
      opt_ai_1: "⭐ Nivel 1 — Principiante (Muy Fácil)",
      opt_ai_2: "⭐⭐ Nivel 2 — Amateur (Fácil)",
      opt_ai_3: "⭐⭐⭐ Nivel 3 — Competitivo (Simulación física)",
      opt_ai_4: "⭐⭐⭐⭐ Nivel 4 — Profesional (Defensa 2-ply + Aprendizaje)",
      opt_ai_5: "⭐⭐⭐⭐⭐ Nivel 5 — Maestro (Precisión máxima + Aprendizaje)",
      lbl_duration: "Tiempo de Juego",
      opt_dur_5: "⏱️ 5 minutos",
      opt_dur_10: "⏱️ 10 minutos",
      opt_dur_15: "⏱️ 15 minutos (Oficial)",
      lbl_arrow_setup: "🏹 Mostrar flecha guía de dirección al apuntar",
      btn_start_match: "⚽ Saltar a la Mesa",
      lbl_champ_format: "Formato del Campeonato",
      opt_carrera36: "🏟️ Carrera 3 Ligas A/B/C (36 equipos • Ida y Vuelta • Temporadas)",
      lbl_start_div: "División inicial de tu club",
      opt_div_c: "🥉 Liga C (Desafío completo: ascender hasta Liga A)",
      opt_div_b: "🥈 Liga B (División Intermedia)",
      opt_div_a: "🏆 Liga A (Primera División)",
      opt_div_rand: "🎲 Sortear división al azar",
      opt_mundial32: "🌍 Mundial Clásico (32 equipos • 8 grupos + Playoffs)",
      opt_mundial16: "🌐 Copa Continental (16 equipos • 4 grupos + Playoffs)",
      opt_copa32: "🏆 Copa Eliminación Directa (32 equipos)",
      opt_copa16: "🏆 Copa Eliminación Directa (16 equipos)",
      opt_copa8: "🏆 Copa Eliminación Directa (8 equipos)",
      opt_liga10: "📊 Liga Todos contra Todos (10 equipos)",
      opt_liga16: "📊 Liga Todos contra Todos (16 equipos)",
      lbl_your_team: "Tu Equipo",
      lbl_your_form: "Tu Formación Base",
      lbl_champ_ai: "Nivel de la IA",
      lbl_champ_dur: "Tiempo por Partido (fijo)",
      opt_cdur_5: "⏱️ 5 minutos (Alargue 1:30)",
      opt_cdur_10: "⏱️ 10 minutos (Alargue 2:30)",
      opt_cdur_15: "⏱️ 15 minutos (Alargue 5:00)",
      champ_picker_title: "🏟️ Equipos Participantes:",
      champ_picker_hint: "Elegí manualmente los clubes rivales o usá el botón para sortearlos todos al azar.",
      ph_search_club: "🔍 Buscar club...",
      btn_rand_all: "🎲 Todos al azar (menos el mío)",
      btn_rand_fill: "✨ Completar faltantes",
      btn_clear: "🧹 Limpiar",
      btn_start_champ: "🏆 Sortear e Iniciar Campeonato",
      tab_standings: "📋 Tablas / Llaves",
      tab_round: "📅 Fecha Actual",
      tab_results: "📜 Resultados",
      tab_scorers: "⚽ Goleadores",
      tab_cards: "🟥 Tarjetas y Sanciones",
      cam_table: "📐 3D Mesa",
      cam_aim: "👁️ 3D Púa",
      cam_2d: "🗺️ 2.5D",
      btn_fullscreen: "⛶ Pantalla Completa",
      btn_pause: "⏸ Pausar",
      btn_exit: "↩ Salir",
      pause_title: "⏸ PARTIDO EN PAUSA",
      pause_desc: "El tiempo está detenido. No se pueden mover botones ni realizar disparos hasta reanudar.",
      pause_resume: "▶ Reanudar Partido",
      inspector_title: "🔎 Ficha Física del Botón",
      inspector_hint: "Elevación automática = Inclinación (1–20) + Fuerza",
      log_title: "📜 Relato de Jugadas",
      subs_title: "🔄 Cambios de Jugadores",
      subs_sub: "Máximo 5 cambios por partido por equipo • Los expulsados no pueden sustituirse.",
      lineup_title: "👥 Elegir 11 Inicial",
      help_title: "📖 Cómo Jugar a BotónFútbol 3D",
      help_sub: "Guía rápida de controles (PC y celular) y reglamento oficial",
      help_1_t: "1. Apuntar y Disparar",
      help_1_p: "Tocá tu botón y arrastrá hacia atrás como una honda para regular dirección y potencia. En celular también podés tocar tu botón una vez y luego arrastrar desde cualquier espacio libre para no tapar la pelota con el dedo.",
      help_2_t: "2. Regla de Gol",
      help_2_p: "Solo vale gol cuando la pelota parte desde campo rival (o en penales). Cada botón tiene inclinación física (1–20): a mayor inclinación y fuerza, más se eleva la pelota.",
      help_3_t: "3. Faltas (2 y 4 Dedos)",
      help_3_p: "Golpear un rival sin tocar la pelota y desplazarlo ≥2 dedos es amarilla y tiro libre; más de 4 dedos es roja directa. Dentro del área propia es penal desde el punto central.",
      help_4_t: "4. Pelotas Paradas y Alargue",
      help_4_p: "Arrastrá tus botones para acomodar barreras, saques de arco, córners y penales. En eliminación directa empatada se juega alargue proporcional y tanda de penales real.",
      help_5_t: "5. Cámaras y Celular",
      help_5_p: "Usá 📐 3D Mesa, 👁️ 3D Púa o 🗺️ 2.5D (ultraliviana). En celular, girá en horizontal y tocá ⛶ Pantalla Completa para aprovechar toda la pantalla.",
      help_6_t: "6. Instalable y 100% Offline",
      help_6_p: "Instalá la app desde el menú del navegador ('Agregar a pantalla de inicio') y jugá campeonatos completos sin internet.",
      help_ok: "¡Entendido, a jugar!",
      editor_title: "🛠️ Mis Clubes Personalizados",
      editor_sub: "Creá tus propios equipos con escudo y plantel (se guardan en tu dispositivo para Partidos y Campeonatos).",
      editor_new: "➕ Nuevo Club",
      editor_name: "Nombre del Club",
      editor_crest: "📷 Escudo",
      editor_roster: "Plantel (Dorsal • Nombre • Posición — mínimo 11 jugadores):",
      editor_del: "🗑️ Eliminar Club",
      editor_close: "Cerrar",
      editor_save: "💾 Guardar Club",
      fb_title: "💬 Enviar Feedback / Reportar Bug",
      fb_sub: "Tu opinión nos ayuda a pulir el juego antes del lanzamiento oficial en tiendas.",
      fb_type: "Tipo de mensaje",
      fb_opt_bug: "🐛 Reportar un error / bug",
      fb_opt_idea: "💡 Sugerencia de mejora",
      fb_opt_mobile: "📱 Experiencia en celular / controles",
      fb_msg: "Contanos qué pasó o qué mejorarías",
      fb_ph: "Ej: En celular en modo 3D Púa me gustaría que...",
      fb_copy: "📋 Copiar reporte para WhatsApp / Email",
      fb_close: "Cerrar",
      fb_copied: "✅ Reporte copiado al portapapeles. ¡Pegalo en WhatsApp o email para enviarlo!",
      fb_empty: "Escribí un breve comentario antes de copiar el reporte.",
      inst_title: "📲 Instalar BotónFútbol 3D como App",
      inst_sub: "Queda en tu pantalla de inicio a pantalla completa y funciona 100% sin internet.",
      inst_ios_1: "1. Tocá el botón Compartir (icono ⬆️ dentro de un cuadrado) en la barra de Safari.",
      inst_ios_2: "2. Deslizá hacia abajo y tocá \"Agregar a inicio\" (Add to Home Screen).",
      inst_ios_3: "3. Tocá \"Agregar\" arriba a la derecha. ¡Listo!",
      inst_other_1: "1. Abrí el menú de tu navegador (⋮ o ⋯).",
      inst_other_2: "2. Elegí \"Instalar aplicación\" o \"Agregar a pantalla de inicio\".",
      inst_ok: "Entendido",
      upd_msg: "✨ Hay una nueva versión lista",
      upd_btn: "🔄 Actualizar ahora",
    },

    pt: {
      brand_sub: "Simulador Oficial de Futebol de Botão • Edição Offline",
      btn_help: "📖 Como Jogar",
      btn_clubs: "🛠️ Meus Clubes",
      btn_feedback: "💬 Feedback",
      btn_install: "📲 Instalar App",
      sound_on: "🔊 Som: ON",
      sound_off: "🔇 Som: OFF",
      rotate_tip: "📱 Gire o celular na horizontal para ver a mesa inteira com mais conforto.",
      hub_title: "🎮 Escolha seu Modo de Jogo",
      hub_sub: "48 clubes originais com atributos físicos reais (altura, diâmetro, polimento, limado e inclinação), 5 níveis de IA com aprendizado tático, Carreira 3 Ligas A/B/C, campeonatos completos e regras oficiais.",
      tab_quick: "⚽ Partida Rápida",
      tab_online: "🌐 Multijogador Online",
      tab_champ: "🏆 Campeonatos (1 Jogador)",
      online_beta_tag: "1 vs 1 por código em tempo real",
      online_create_title: "🏠 Criar Sala Online",
      online_create_desc: "Gere um código de 6 letras e envie ao seu rival pelo WhatsApp para jogar 1 vs 1 à distância.",
      online_join_title: "🚀 Entrar em uma Sala",
      online_join_desc: "Digite o código enviado pelo anfitrião, escolha seu clube e vá para a mesa.",
      online_code_lbl: "Código da Sala (6 caracteres)",
      online_arrow_lbl: "🏹 Ativar seta guia (fixa para ambos os jogadores)",
      online_lobby_title: "Sala criada — Compartilhe este código com seu rival:",
      online_lobby_wait: "⏳ Aguardando seu rival entrar na sala...",
      online_copy_code: "📋 Copiar Código",
      online_copy_link: "🔗 Copiar Link",
      online_cancel: "✕ Cancelar Sala",
      tab_editor: "🛠️ Criar / Editar Meu Clube",
      lbl_team1: "Time da Casa / Jogador 1",
      lbl_team2: "Visitante / Jogador 2 (ou IA)",
      lbl_form: "Formação inicial",
      btn_lineup: "👥 Escolher 11 iniciais",
      lbl_mode: "Modalidade de Jogo",
      opt_mode_ai: "🤖 1 Jogador vs Máquina (IA Tática)",
      opt_mode_2p: "👥 2 Jogadores neste dispositivo (Turnos • 15s)",
      lbl_ai_diff: "Nível de Dificuldade da IA",
      opt_ai_1: "⭐ Nível 1 — Iniciante (Muito Fácil)",
      opt_ai_2: "⭐⭐ Nível 2 — Amador (Fácil)",
      opt_ai_3: "⭐⭐⭐ Nível 3 — Competitivo (Simulação física)",
      opt_ai_4: "⭐⭐⭐⭐ Nível 4 — Profissional (Defesa 2-ply + Aprendizado)",
      opt_ai_5: "⭐⭐⭐⭐⭐ Nível 5 — Mestre (Precisão máxima + Aprendizado)",
      lbl_duration: "Tempo de Jogo",
      opt_dur_5: "⏱️ 5 minutos",
      opt_dur_10: "⏱️ 10 minutos",
      opt_dur_15: "⏱️ 15 minutos (Oficial)",
      lbl_arrow_setup: "🏹 Mostrar seta guia de direção ao mirar",
      btn_start_match: "⚽ Ir para a Mesa",
      lbl_champ_format: "Formato do Campeonato",
      opt_carrera36: "🏟️ Carreira 3 Ligas A/B/C (36 times • Turno e Returno • Temporadas)",
      lbl_start_div: "Divisão inicial do seu clube",
      opt_div_c: "🥉 Liga C (Desafio completo: subir até a Liga A)",
      opt_div_b: "🥈 Liga B (Divisão Intermediária)",
      opt_div_a: "🏆 Liga A (Primeira Divisão)",
      opt_div_rand: "🎲 Sortear divisão aleatoriamente",
      opt_mundial32: "🌍 Copa do Mundo (32 times • 8 grupos + Mata-mata)",
      opt_mundial16: "🌐 Copa Continental (16 times • 4 grupos + Mata-mata)",
      opt_copa32: "🏆 Copa Mata-mata (32 times)",
      opt_copa16: "🏆 Copa Mata-mata (16 times)",
      opt_copa8: "🏆 Copa Mata-mata (8 times)",
      opt_liga10: "📊 Liga Pontos Corridos (10 times)",
      opt_liga16: "📊 Liga Pontos Corridos (16 times)",
      lbl_your_team: "Seu Time",
      lbl_your_form: "Sua Formação Base",
      lbl_champ_ai: "Nível da IA",
      lbl_champ_dur: "Tempo por Partida (fixo)",
      opt_cdur_5: "⏱️ 5 minutos (Prorrogação 1:30)",
      opt_cdur_10: "⏱️ 10 minutos (Prorrogação 2:30)",
      opt_cdur_15: "⏱️ 15 minutos (Prorrogação 5:00)",
      champ_picker_title: "🏟️ Clubes Participantes:",
      champ_picker_hint: "Escolha os rivais manualmente ou clique para sortear todos aleatoriamente.",
      ph_search_club: "🔍 Buscar clube...",
      btn_rand_all: "🎲 Todos aleatórios (menos o meu)",
      btn_rand_fill: "✨ Completar faltantes",
      btn_clear: "🧹 Limpar",
      btn_start_champ: "🏆 Sortear e Iniciar Campeonato",
      tab_standings: "📋 Tabelas / Chaves",
      tab_round: "📅 Rodada Atual",
      tab_results: "📜 Resultados",
      tab_scorers: "⚽ Artilheiros",
      tab_cards: "🟥 Cartões e Suspensões",
      cam_table: "📐 3D Mesa",
      cam_aim: "👁️ 3D Palheta",
      cam_2d: "🗺️ 2.5D",
      btn_fullscreen: "⛶ Tela Cheia",
      btn_pause: "⏸ Pausar",
      btn_exit: "↩ Sair",
      pause_title: "⏸ PARTIDA PAUSADA",
      pause_desc: "O relógio está parado. Não é possível mover botões nem chutar até retomar.",
      pause_resume: "▶ Retomar Partida",
      inspector_title: "🔎 Ficha Física do Botão",
      inspector_hint: "Elevação automática = Inclinação (1–20) + Força",
      log_title: "📜 Lances da Partida",
      subs_title: "🔄 Substituições",
      subs_sub: "Máximo de 5 substituições por partida por time • Expulsos não podem ser substituídos.",
      lineup_title: "👥 Escolher 11 Iniciais",
      help_title: "📖 Como Jogar BotónFútbol 3D",
      help_sub: "Guia rápido de controles (PC e celular) e regras oficiais",
      help_1_t: "1. Mirar e Chutar",
      help_1_p: "Toque no seu botão e arraste para trás como um estilingue para ajustar direção e força. No celular, você também pode tocar no botão uma vez e arrastar de qualquer espaço livre para não tampar a bola com o dedo.",
      help_2_t: "2. Regra do Gol",
      help_2_p: "O gol só vale quando a bola parte do campo adversário (ou em pênaltis). Cada botão tem inclinação física própria (1–20): quanto maior a inclinação e a força, mais a bola sobe.",
      help_3_t: "3. Faltas (2 e 4 Dedos)",
      help_3_p: "Acertar um rival sem tocar na bola e deslocá-lo ≥2 dedos dá amarelo e falta; mais de 4 dedos dá cartão vermelho direto. Dentro da própria área é pênalti do ponto central.",
      help_4_t: "4. Bolas Paradas e Prorrogação",
      help_4_p: "Arraste seus botões para montar barreiras, tiros de meta, escanteios e pênaltis. Em mata-mata empatado há prorrogação proporcional e disputa real de pênaltis.",
      help_5_t: "5. Câmeras e Celular",
      help_5_p: "Alterne entre 📐 3D Mesa, 👁️ 3D Palheta ou 🗺️ 2.5D (super leve). No celular, gire na horizontal e use ⛶ Tela Cheia.",
      help_6_t: "6. Instalável e 100% Offline",
      help_6_p: "Instale pelo menu do navegador ('Adicionar à tela inicial') e jogue campeonatos completos sem internet.",
      help_ok: "Entendi, vamos jogar!",
      editor_title: "🛠️ Meus Clubes Personalizados",
      editor_sub: "Crie seus próprios times com escudo e elenco (salvos no seu dispositivo para Partidas e Campeonatos).",
      editor_new: "➕ Novo Clube",
      editor_name: "Nome do Clube",
      editor_crest: "📷 Escudo",
      editor_roster: "Elenco (Número • Nome • Posição — mínimo 11 jogadores):",
      editor_del: "🗑️ Excluir Clube",
      editor_close: "Fechar",
      editor_save: "💾 Salvar Clube",
      fb_title: "💬 Enviar Feedback / Reportar Bug",
      fb_sub: "Sua opinião ajuda a melhorar o jogo antes do lançamento oficial nas lojas.",
      fb_type: "Tipo de mensagem",
      fb_opt_bug: "🐛 Reportar erro / bug",
      fb_opt_idea: "💡 Sugestão de melhoria",
      fb_opt_mobile: "📱 Experiência no celular / controles",
      fb_msg: "Conte o que aconteceu ou o que melhoraria",
      fb_ph: "Ex: No celular em 3D Palheta eu gostaria que...",
      fb_copy: "📋 Copiar relato para WhatsApp / Email",
      fb_close: "Fechar",
      fb_copied: "✅ Relato copiado! Cole no WhatsApp ou email para enviar.",
      fb_empty: "Escreva um breve comentário antes de copiar o relato.",
      inst_title: "📲 Instalar BotónFútbol 3D como App",
      inst_sub: "Fica na sua tela inicial em tela cheia e funciona 100% sem internet.",
      inst_ios_1: "1. Toque no botão Compartilhar (ícone ⬆️ dentro de um quadrado) na barra do Safari.",
      inst_ios_2: "2. Role para baixo e toque em \"Adicionar à Tela de Início\".",
      inst_ios_3: "3. Toque em \"Adicionar\" no canto superior direito. Pronto!",
      inst_other_1: "1. Abra o menu do navegador (⋮ ou ⋯).",
      inst_other_2: "2. Escolha \"Instalar aplicativo\" ou \"Adicionar à tela inicial\".",
      inst_ok: "Entendi",
      upd_msg: "✨ Nova versão disponível",
      upd_btn: "🔄 Atualizar agora",
    },

    en: {
      brand_sub: "Authentic Button Football Simulator • Offline Edition",
      btn_help: "📖 How to Play",
      btn_clubs: "🛠️ My Clubs",
      btn_feedback: "💬 Feedback",
      btn_install: "📲 Install App",
      sound_on: "🔊 Sound: ON",
      sound_off: "🔇 Sound: OFF",
      rotate_tip: "📱 Rotate your phone to landscape for the best full-table experience.",
      hub_title: "🎮 Choose Game Mode",
      hub_sub: "48 original clubs with real physical button attributes (height, diameter, polish, edge bevel & loft), 5 adaptive AI levels, 3-Tier A/B/C Career Mode, full tournaments, extra time & penalty shootouts.",
      tab_quick: "⚽ Quick Match",
      tab_online: "🌐 Online Multiplayer",
      tab_champ: "🏆 Tournaments (1 Player)",
      online_beta_tag: "Real-time 1v1 room code match",
      online_create_title: "🏠 Create Online Room",
      online_create_desc: "Generate a 6-character code and share it via WhatsApp to play 1 vs 1 remotely.",
      online_join_title: "🚀 Join a Room",
      online_join_desc: "Enter the host's room code, pick your club, and kick off.",
      online_code_lbl: "Room Code (6 characters)",
      online_arrow_lbl: "🏹 Enable aim arrow (locked for both players)",
      online_lobby_title: "Room created — Share this code with your opponent:",
      online_lobby_wait: "⏳ Waiting for your opponent to join the room...",
      online_copy_code: "📋 Copy Code",
      online_copy_link: "🔗 Copy Invite Link",
      online_cancel: "✕ Cancel Room",
      tab_editor: "🛠️ Create / Edit Club",
      lbl_team1: "Home Team / Player 1",
      lbl_team2: "Away Team / Player 2 (or AI)",
      lbl_form: "Starting formation",
      btn_lineup: "👥 Pick Starting 11",
      lbl_mode: "Game Mode",
      opt_mode_ai: "🤖 1 Player vs AI (Tactical Engine)",
      opt_mode_2p: "👥 2 Players on this device (Alternating • 15s)",
      lbl_ai_diff: "AI Difficulty Level",
      opt_ai_1: "⭐ Level 1 — Beginner (Very Easy)",
      opt_ai_2: "⭐⭐ Level 2 — Amateur (Easy)",
      opt_ai_3: "⭐⭐⭐ Level 3 — Competitive (Physics Sim)",
      opt_ai_4: "⭐⭐⭐⭐ Level 4 — Pro (2-ply Defense + Learning)",
      opt_ai_5: "⭐⭐⭐⭐⭐ Level 5 — Master (Max Precision + Learning)",
      lbl_duration: "Match Duration",
      opt_dur_5: "⏱️ 5 minutes",
      opt_dur_10: "⏱️ 10 minutes",
      opt_dur_15: "⏱️ 15 minutes (Official)",
      lbl_arrow_setup: "🏹 Show directional aim arrow",
      btn_start_match: "⚽ Kick Off",
      lbl_champ_format: "Tournament Format",
      opt_carrera36: "🏟️ 3-League Career A/B/C (36 teams • Home & Away • Unlimited Seasons)",
      lbl_start_div: "Your Club's Starting Division",
      opt_div_c: "🥉 League C (Full climb: promote all the way to League A)",
      opt_div_b: "🥈 League B (Second Tier)",
      opt_div_a: "🏆 League A (Top Tier)",
      opt_div_rand: "🎲 Random starting division",
      opt_mundial32: "🌍 World Cup (32 teams • 8 groups + Knockouts)",
      opt_mundial16: "🌐 Continental Cup (16 teams • 4 groups + Knockouts)",
      opt_copa32: "🏆 Knockout Cup (32 teams)",
      opt_copa16: "🏆 Knockout Cup (16 teams)",
      opt_copa8: "🏆 Knockout Cup (8 teams)",
      opt_liga10: "📊 Round-Robin League (10 teams)",
      opt_liga16: "📊 Round-Robin League (16 teams)",
      lbl_your_team: "Your Club",
      lbl_your_form: "Base Formation",
      lbl_champ_ai: "AI Level",
      lbl_champ_dur: "Match Duration (fixed)",
      opt_cdur_5: "⏱️ 5 min (Extra Time 1:30)",
      opt_cdur_10: "⏱️ 10 min (Extra Time 2:30)",
      opt_cdur_15: "⏱️ 15 min (Extra Time 5:00)",
      champ_picker_title: "🏟️ Participating Teams:",
      champ_picker_hint: "Pick opponent clubs manually or randomize all remaining teams.",
      ph_search_club: "🔍 Search club...",
      btn_rand_all: "🎲 Randomize all (except mine)",
      btn_rand_fill: "✨ Fill remaining",
      btn_clear: "🧹 Clear",
      btn_start_champ: "🏆 Draw & Start Tournament",
      tab_standings: "📋 Tables / Bracket",
      tab_round: "📅 Current Round",
      tab_results: "📜 Results",
      tab_scorers: "⚽ Top Scorers",
      tab_cards: "🟥 Cards & Bans",
      cam_table: "📐 3D Table",
      cam_aim: "👁️ 3D Flick",
      cam_2d: "🗺️ 2.5D",
      btn_fullscreen: "⛶ Fullscreen",
      btn_pause: "⏸ Pause",
      btn_exit: "↩ Exit",
      pause_title: "⏸ MATCH PAUSED",
      pause_desc: "The clock is stopped. Buttons cannot be moved or flicked until you resume.",
      pause_resume: "▶ Resume Match",
      inspector_title: "🔎 Button Physical Specs",
      inspector_hint: "Auto loft = Edge slope (1–20) + Power",
      log_title: "📜 Match Commentary",
      subs_title: "🔄 Substitutions",
      subs_sub: "Max 5 substitutions per team per match • Sent-off players cannot be replaced.",
      lineup_title: "👥 Pick Starting 11",
      help_title: "📖 How to Play BotónFútbol 3D",
      help_sub: "Quick controls (Desktop & Mobile) and official tabletop rules",
      help_1_t: "1. Aim & Flick",
      help_1_p: "Touch or click your button and drag backward like a slingshot to set direction and power. On mobile, you can also tap your button once and drag anywhere on open pitch so your finger never blocks the ball.",
      help_2_t: "2. Goal Rule",
      help_2_p: "Goals only count when shot from the opponent's half (or penalties). Each button has a physical edge slope (1–20): higher slope + power lifts the ball higher.",
      help_3_t: "3. Fouls (2 & 4 Fingers)",
      help_3_p: "Hitting a rival without touching the ball and pushing them ≥2 fingers is a yellow card & free kick; >4 fingers is a straight red card. Inside your own box it's a penalty from the center spot.",
      help_4_t: "4. Set Pieces & Shootouts",
      help_4_p: "Drag buttons to build walls, goal kicks, corners and penalties. Drawn knockout ties go to proportional extra time and a playable penalty shootout.",
      help_5_t: "5. Cameras & Mobile",
      help_5_p: "Switch between 📐 3D Table, 👁️ 3D Flick, or ultra-light 🗺️ 2.5D. On phones, rotate horizontally and tap ⛶ Fullscreen.",
      help_6_t: "6. Installable & 100% Offline",
      help_6_p: "Install from your browser menu ('Add to Home Screen') and play full tournaments with zero internet connection.",
      help_ok: "Got it, let's play!",
      editor_title: "🛠️ My Custom Clubs",
      editor_sub: "Create your own teams with custom crest and roster (saved locally for Quick Matches & Tournaments).",
      editor_new: "➕ New Club",
      editor_name: "Club Name",
      editor_crest: "📷 Crest",
      editor_roster: "Squad (Number • Name • Position — min 11 players):",
      editor_del: "🗑️ Delete Club",
      editor_close: "Close",
      editor_save: "💾 Save Club",
      fb_title: "💬 Send Feedback / Report Bug",
      fb_sub: "Your feedback helps us polish the game before official store launch.",
      fb_type: "Message type",
      fb_opt_bug: "🐛 Report a bug",
      fb_opt_idea: "💡 Feature suggestion",
      fb_opt_mobile: "📱 Mobile controls / UX",
      fb_msg: "Tell us what happened or what you'd improve",
      fb_ph: "E.g. On mobile 3D Flick view I would like...",
      fb_copy: "📋 Copy report for WhatsApp / Email",
      fb_close: "Close",
      fb_copied: "✅ Report copied to clipboard! Paste it in WhatsApp or email to send.",
      fb_empty: "Please write a short note before copying the report.",
      inst_title: "📲 Install BotónFútbol 3D as an App",
      inst_sub: "Adds a full-screen icon to your home screen and works 100% offline.",
      inst_ios_1: "1. Tap the Share button (⬆️ square icon) in Safari's toolbar.",
      inst_ios_2: "2. Scroll down and tap \"Add to Home Screen\".",
      inst_ios_3: "3. Tap \"Add\" in the top-right corner. Done!",
      inst_other_1: "1. Open your browser menu (⋮ or ⋯).",
      inst_other_2: "2. Choose \"Install app\" or \"Add to Home Screen\".",
      inst_ok: "Got it",
      upd_msg: "✨ New version available",
      upd_btn: "🔄 Update now",
    },
  };

  // ==================== TRADUCTOR DINÁMICO EXACTO (ES -> PT / EN) ====================
  const EXACT_MAP = {
    // Tablas de posiciones y estadísticas
    "Equipo": { pt: "Time", en: "Team" },
    "Equipo 1": { pt: "Time 1", en: "Team 1" },
    "Equipo 2": { pt: "Time 2", en: "Team 2" },
    "Pos / Equipo": { pt: "Pos / Time", en: "Pos / Team" },
    "PJ": { pt: "J", en: "P" },
    "G": { pt: "V", en: "W" },
    "E": { pt: "E", en: "D" },
    "P": { pt: "D", en: "L" },
    "GF": { pt: "GP", en: "GF" },
    "GC": { pt: "GC", en: "GA" },
    "DG": { pt: "SG", en: "GD" },
    "Pts": { pt: "Pts", en: "Pts" },
    "Jugador": { pt: "Jogador", en: "Player" },
    "Club": { pt: "Clube", en: "Club" },
    "Goles": { pt: "Gols", en: "Goals" },
    "Fechas Sanción": { pt: "Jogos Susp.", en: "Ban Matches" },
    "Pendientes": { pt: "Pendentes", en: "Pending" },

    // Posiciones, estados y chips
    "Golero": { pt: "Goleiro", en: "Goalkeeper" },
    "Def. Central": { pt: "Zagueiro", en: "Center Back" },
    "Defensor": { pt: "Defensor", en: "Defender" },
    "Lateral": { pt: "Lateral", en: "Full-Back" },
    "Volante": { pt: "Meia", en: "Midfielder" },
    "Enganche": { pt: "Armador", en: "Playmaker" },
    "Delantero": { pt: "Atacante", en: "Forward" },
    "Automático": { pt: "Automático", en: "Automatic" },
    "Personalizado": { pt: "Personalizado", en: "Custom" },
    "Personalizada": { pt: "Personalizada", en: "Custom" },
    "Predeterminado": { pt: "Padrão", en: "Default" },
    "Ficticio": { pt: "Fictício", en: "Generated" },
    "Real": { pt: "Real", en: "Real" },
    "Suplente": { pt: "Reserva", en: "Sub" },
    "Titular": { pt: "Titular", en: "Starter" },
    "(Vacío)": { pt: "(Vazio)", en: "(Empty)" },
    "Elegí puesto": { pt: "Escolha posição", en: "Pick position" },
    "Atributos Reales": { pt: "Atributos Reais", en: "Real Specs" },
    "Parcial Real": { pt: "Parcial Real", en: "Partial Real" },
    "Estimados (Sim)": { pt: "Estimados (Sim)", en: "Estimated (Sim)" },
    "Diám": { pt: "Diâm", en: "Diam" },
    "Alt": { pt: "Alt", en: "Hgt" },
    "Peso": { pt: "Peso", en: "Wgt" },
    "Pul": { pt: "Pol", en: "Pol" },
    "Lim": { pt: "Lim", en: "Bev" },
    "Elev": { pt: "Elev", en: "Loft" },
    "Vel": { pt: "Vel", en: "Spd" },
    "Dist": { pt: "Dist", en: "Pwr" },

    // Formaciones por defecto
    "4.3.3 Saque inicial (Por defecto)": { pt: "4.3.3 Saída inicial (Padrão)", en: "4.3.3 Kickoff (Default)" },
    "4.3.3 Saque inicial": { pt: "4.3.3 Saída inicial", en: "4.3.3 Kickoff" },
    "4.3.3 Saque arco ofensivo": { pt: "4.3.3 Tiro de meta ofensivo", en: "4.3.3 Attacking Goal Kick" },
    "4.3.3 Saque arco defensivo": { pt: "4.3.3 Tiro de meta defensivo", en: "4.3.3 Defensive Goal Kick" },

    // Controles de la arena y botones
    "🔘 Vista: Uniforme": { pt: "🔘 Visual: Uniforme", en: "🔘 View: Uniform" },
    "🔘 Vista: Botón Real": { pt: "🔘 Visual: Botão Real", en: "🔘 View: Real Button" },
    "🧑 Vista: Retratos": { pt: "🧑 Visual: Retratos", en: "🧑 View: Portraits" },
    "🏹 Flecha: ON": { pt: "🏹 Seta: ON", en: "🏹 Arrow: ON" },
    "🏹 Flecha: OFF": { pt: "🏹 Seta: OFF", en: "🏹 Arrow: OFF" },
    "🏹 Flecha: ON (Fija 1v1)": { pt: "🏹 Seta: ON (Fixa 1v1)", en: "🏹 Arrow: ON (Fixed 1v1)" },
    "🏹 Flecha: OFF (Fija 1v1)": { pt: "🏹 Seta: OFF (Fixa 1v1)", en: "🏹 Arrow: OFF (Fixed 1v1)" },
    "🎬 Viendo Replay": { pt: "🎬 Vendo Replay", en: "🎬 Watching Replay" },
    "⚡ Aplicar": { pt: "⚡ Aplicar", en: "⚡ Apply" },
    "✨ Auto": { pt: "✨ Auto", en: "✨ Auto" },
    "✅ Confirmar": { pt: "✅ Confirmar", en: "✅ Confirm" },
    "Cerrar": { pt: "Fechar", en: "Close" },
    "Mostrar / ocultar opciones": { pt: "Mostrar / ocultar opções", en: "Show / hide options" },
    "Pantalla Completa": { pt: "Tela Cheia", en: "Fullscreen" },
    "⛶ Pantalla Completa": { pt: "⛶ Tela Cheia", en: "⛶ Fullscreen" },
    "🗗 Salir Completa": { pt: "🗗 Sair Tela Cheia", en: "🗗 Exit Fullscreen" },
    "🌐 Crear Sala y Generar Código": { pt: "🌐 Criar Sala e Gerar Código", en: "🌐 Create Room & Generate Code" },
    "⚽ Unirse al Partido": { pt: "⚽ Entrar na Partida", en: "⚽ Join Match" },
    "⏳ Creando sala...": { pt: "⏳ Criando sala...", en: "⏳ Creating room..." },
    "⏳ Conectando...": { pt: "⏳ Conectando...", en: "⏳ Connecting..." },
    "⏳ Conectando con servidor online...": { pt: "⏳ Conectando ao servidor online...", en: "⏳ Connecting to online server..." },
    "🟢 Servidor online listo para jugar 1 vs 1": { pt: "🟢 Servidor online pronto para jogar 1 vs 1", en: "🟢 Online server ready for 1v1" },
    "🟡 Servidor despertando (reintentá en unos segundos al crear/unirte)": { pt: "🟡 Servidor acordando (tente novamente em alguns segundos)", en: "🟡 Server waking up (retry in a few seconds if needed)" },
    "⚠️ Tu rival salió de la sala online.": { pt: "⚠️ Seu rival saiu da sala online.", en: "⚠️ Your opponent left the online room." },
    "📡 Tu rival se desconectó. Si no vuelve en 15s, ganás el partido.": { pt: "📡 Seu rival desconectou. Se não voltar em 15s, você vence a partida.", en: "📡 Your opponent disconnected. If they don't return in 15s, you win the match." },
    "✅ Tu rival se reconectó. ¡Sigue el partido!": { pt: "✅ Seu rival reconectou. A partida continua!", en: "✅ Your opponent reconnected. Match resumes!" },
    "🏆 VICTORIA POR DESCONEXIÓN": { pt: "🏆 VITÓRIA POR DESCONEXÃO", en: "🏆 WIN BY DISCONNECT" },
    "⏱️ TIEMPO DE TIRO AGOTADO (10s)": { pt: "⏱️ TEMPO DE CHUTE ESGOTADO (10s)", en: "⏱️ SHOT CLOCK EXPIRED (10s)" },
    "⏱️ TIEMPO DE TIRO AGOTADO": { pt: "⏱️ TEMPO DE CHUTE ESGOTADO", en: "⏱️ SHOT CLOCK EXPIRED" },
    "No se pudo conectar al servidor online. Reintentá en unos segundos.": { pt: "Não foi possível conectar ao servidor online. Tente novamente em alguns segundos.", en: "Could not reach the online server. Try again in a few seconds." },
    "Sin conexión con el servidor online": { pt: "Sem conexão com o servidor online", en: "No connection to online server" },
    "Ingresá el código de sala.": { pt: "Digite o código da sala.", en: "Enter the room code." },
    "La sala ya está completa (2 jugadores).": { pt: "A sala já está cheia (2 jogadores).", en: "The room is already full (2 players)." },
    "La sala ya fue cerrada.": { pt: "A sala já foi encerrada.", en: "This room has already closed." },
    "Sala no encontrada o expirada.": { pt: "Sala não encontrada ou expirada.", en: "Room not found or expired." },
    "Error al crear sala": { pt: "Erro ao criar sala", en: "Error creating room" },
    "No se pudo unir a la sala": { pt: "Não foi possível entrar na sala", en: "Could not join room" },
    "⚽ Saltar a la Mesa": { pt: "⚽ Ir para a Mesa", en: "⚽ Kick Off" },
    "⏳ Cargando planteles...": { pt: "⏳ Carregando elencos...", en: "⏳ Loading squads..." },
    "⏳ Preparando mesa...": { pt: "⏳ Preparando mesa...", en: "⏳ Setting up table..." },
    "▶ Reanudar": { pt: "▶ Retomar", en: "▶ Resume" },
    "⏸ Pausar": { pt: "⏸ Pausar", en: "⏸ Pause" },

    // Campeonatos
    "👥 Elegir 11 inicial": { pt: "👥 Escolher 11 iniciais", en: "👥 Pick Starting 11" },
    "👥 Elegir 11 Inicial": { pt: "👥 Escolher 11 Iniciais", en: "👥 Pick Starting 11" },
    "🗑️ Nuevo Torneo": { pt: "🗑️ Novo Torneio", en: "🗑️ New Tournament" },
    "📋 Todos los partidos": { pt: "📋 Todas as partidas", en: "📋 All matches" },
    "🏆 Fase Eliminatoria": { pt: "🏆 Fase Mata-mata", en: "🏆 Knockout Stage" },
    "📋 Tablas de Grupos": { pt: "📋 Tabelas dos Grupos", en: "📋 Group Tables" },
    "Playoffs Eliminatorios": { pt: "Mata-mata", en: "Knockout Playoffs" },
    "Torneo Finalizado": { pt: "Torneio Finalizado", en: "Tournament Finished" },
    "🎉 ¡SALISTE CAMPEÓN!": { pt: "🎉 VOCÊ É CAMPEÃO!", en: "🎉 YOU ARE THE CHAMPION!" },
    "⏭️ Simular Fecha Restante (Ya fuiste eliminado)": { pt: "⏭️ Simular Rodada Restante (Você foi eliminado)", en: "⏭️ Simulate Remaining Round (Eliminated)" },
    "⏳ Preparando partido oficial...": { pt: "⏳ Preparando partida oficial...", en: "⏳ Setting up official match..." },
    "El campeonato finalizó.": { pt: "O campeonato terminou.", en: "The tournament has finished." },
    "Todavía no hay resultados pasados registrados en este campeonato.": { pt: "Ainda não há resultados registrados neste campeonato.", en: "No past results recorded in this tournament yet." },
    "Todavía no se convirtieron goles en el campeonato.": { pt: "Ainda não foram marcados gols no campeonato.", en: "No goals scored in this tournament yet." },
    "Sin tarjetas ni expulsiones registradas todavía.": { pt: "Nenhum cartão ou expulsão registrado ainda.", en: "No cards or red-card bans recorded yet." },
    "Aún no comenzó la fase eliminatoria.": { pt: "A fase mata-mata ainda não começou.", en: "The knockout stage hasn't started yet." },
    "🟢 Victoria": { pt: "🟢 Vitória", en: "🟢 Win" },
    "🔴 Derrota": { pt: "🔴 Derrota", en: "🔴 Loss" },
    "🟡 Empate": { pt: "🟡 Empate", en: "🟡 Draw" },
    "Empate": { pt: "Empate", en: "Draw" },
    "Dieciseisavos de Final": { pt: "16 avos de Final", en: "Round of 32" },
    "Octavos de Final": { pt: "Oitavas de Final", en: "Round of 16" },
    "Cuartos de Final": { pt: "Quartas de Final", en: "Quarter-Finals" },
    "Semifinales": { pt: "Semifinais", en: "Semi-Finals" },
    "Final": { pt: "Final", en: "Final" },
    "⭐ Tu Club": { pt: "⭐ Seu Clube", en: "⭐ Your Club" },

    // Botones de confirmación de fases
    "✅ Confirmar Formación": { pt: "✅ Confirmar Formação", en: "✅ Confirm Formation" },
    "✅ Confirmar Sacador e Iniciar": { pt: "✅ Confirmar Cobrador e Iniciar", en: "✅ Confirm Taker & Kick Off" },
    "✅ Confirmar Pateador (1/3)": { pt: "✅ Confirmar Cobrador (1/3)", en: "✅ Confirm Taker (1/3)" },
    "✅ Confirmar Golero y Defensa (2/3)": { pt: "✅ Confirmar Goleiro e Defesa (2/3)", en: "✅ Confirm Keeper & Defense (2/3)" },
    "✅ Confirmar Atacantes y Patear (3/3)": { pt: "✅ Confirmar Atacantes e Chutar (3/3)", en: "✅ Confirm Attackers & Shoot (3/3)" },
    "✅ Confirmar Pateador (1/2)": { pt: "✅ Confirmar Cobrador (1/2)", en: "✅ Confirm Taker (1/2)" },
    "✅ Confirmar Golero y Patear (2/2)": { pt: "✅ Confirmar Goleiro e Chutar (2/2)", en: "✅ Confirm Keeper & Shoot (2/2)" },
    "✅ Confirmar Pateador": { pt: "✅ Confirmar Cobrador", en: "✅ Confirm Taker" },
    "✅ Confirmar Defensa": { pt: "✅ Confirmar Defesa", en: "✅ Confirm Defense" },
    "✅ Confirmar Ataque y Patear": { pt: "✅ Confirmar Ataque e Chutar", en: "✅ Confirm Attack & Shoot" },
    "✅ Confirmar y Ejecutar Tiro Libre": { pt: "✅ Confirmar e Cobrar Falta", en: "✅ Confirm & Take Free Kick" },
    "✅ Confirmar Atacantes": { pt: "✅ Confirmar Atacantes", en: "✅ Confirm Attackers" },
    "✅ Confirmar Lanzador y Ejecutar": { pt: "✅ Confirmar Cobrador e Bater", en: "✅ Confirm Taker & Take Kick" },
    "✅ Confirmar Mis Botones": { pt: "✅ Confirmar Meus Botões", en: "✅ Confirm My Buttons" },
    "✅ Confirmar Rival y Sacar": { pt: "✅ Confirmar Rival e Cobrar", en: "✅ Confirm Opponent & Kick" },
    "✅ Confirmar Sacador de Banda": { pt: "✅ Confirmar Cobrador Lateral", en: "✅ Confirm Throw-In Taker" },
    "🎯 Definir por Penales y Avanzar en el Campeonato": { pt: "🎯 Decidir nos Pênaltis e Avançar", en: "🎯 Go to Penalty Shootout & Advance" },
    "🏆 Guardar Resultado, Simular Fecha y Volver al Campeonato": { pt: "🏆 Salvar Resultado, Simular Rodada e Voltar", en: "🏆 Save Result, Sim Round & Return" },
    "🏆 Guardar Resultado y Simular Fecha": { pt: "🏆 Salvar Resultado e Simular Rodada", en: "🏆 Save Result & Simulate Round" },

    // Sorteo inicial
    "Sorteo inicial": { pt: "Sorteio inicial", en: "Coin Toss" },
    "⬅️ Elegir Cancha Izquierda": { pt: "⬅️ Escolher Campo Esquerdo", en: "⬅️ Choose Left Side" },
    "➡️ Elegir Cancha Derecha": { pt: "➡️ Escolher Campo Direito", en: "➡️ Choose Right Side" },
    "⚽ Elegir Sacar Primero": { pt: "⚽ Escolher Saída de Bola", en: "⚽ Choose Kickoff First" },
    "🛡️ Que saque el Rival": { pt: "🛡️ Deixar Rival Sair", en: "🛡️ Let Opponent Kick Off" },
    "⚽ Sacar Primero": { pt: "⚽ Sair Primeiro", en: "⚽ Kick Off First" },
    "⬅️ Cancha Izquierda": { pt: "⬅️ Campo Esquerdo", en: "⬅️ Left Side" },
    "➡️ Cancha Derecha": { pt: "➡️ Campo Direito", en: "➡️ Right Side" },
    "lado de cancha": { pt: "lado do campo", en: "pitch side" },
    "quién saca": { pt: "quem dá a saída", en: "who kicks off" },

    // Modales de 11 inicial, Cambios e Inspector
    "✨ Ordenar por posición": { pt: "✨ Ordenar por posição", en: "✨ Sort by position" },
    "↺ Auto (Mejores 11)": { pt: "↺ Auto (Melhores 11)", en: "↺ Auto (Best 11)" },
    "🗑️ Quitar Predeterminado": { pt: "🗑️ Remover Padrão", en: "🗑️ Clear Default" },
    "✅ Usar solo este partido": { pt: "✅ Usar só nesta partida", en: "✅ Use for this match only" },
    "⭐ Guardar Predeterminado y Usar": { pt: "⭐ Salvar como Padrão e Usar", en: "⭐ Save as Default & Use" },
    "Sin suplentes": { pt: "Sem reservas", en: "No substitutes" },
    "Vacante — tocá y elegí un suplente": { pt: "Vago — toque e escolha um reserva", en: "Empty — tap and pick a sub" },
    "✅ 11 puestos completos": { pt: "✅ 11 posições completas", en: "✅ All 11 spots filled" },
    "⬇️ En Cancha (Elegí quién sale)": { pt: "⬇️ Em Campo (Escolha quem sai)", en: "⬇️ On Pitch (Pick who comes off)" },
    "⬆️ Suplentes (Elegí quién entra)": { pt: "⬆️ Reservas (Escolha quem entra)", en: "⬆️ Bench (Pick who comes on)" },
    "⬆️ Entra": { pt: "⬆️ Entra", en: "⬆️ Sub In" },
    "🟥 Expulsado": { pt: "🟥 Expulso", en: "🟥 Sent Off" },
    "No quedan suplentes disponibles.": { pt: "Não há mais reservas disponíveis.", en: "No substitutes remaining." },
    "Seleccioná un jugador en cancha (izquierda) y un suplente (derecha).": { pt: "Selecione um jogador em campo (esquerda) e um reserva (direita).", en: "Select a player on the pitch (left) and a substitute (right)." },
    "🔄 Confirmar Cambio": { pt: "🔄 Confirmar Substituição", en: "🔄 Confirm Substitution" },
    "El partido está por comenzar...": { pt: "A partida está prestes a começar...", en: "Match is about to begin..." },
    "Tocá o arrastrá cualquiera de tus botones para ver sus atributos físicos (diámetro, altura, pulido, limado e inclinación/elevación).": {
      pt: "Toque ou arraste qualquer botão seu para ver seus atributos físicos (diâmetro, altura, polimento, limado e inclinação/elevação).",
      en: "Tap or drag any of your buttons to inspect its physical specs (diameter, height, polish, bevel & loft slope).",
    },
    "Memoria Táctica IA:": { pt: "Memória Tática da IA:", en: "AI Tactical Memory:" },
    "Lista para aprender tu estilo de juego (se activa en Niveles 4 y 5).": {
      pt: "Pronta para aprender seu estilo de jogo (ativa nos Níveis 4 e 5).",
      en: "Ready to learn your playing style (active on Levels 4 & 5).",
    },
    "Borrar aprendizaje acumulado de la IA": { pt: "Limpar aprendizado acumulado da IA", en: "Reset accumulated AI learning" },
    "¿Reiniciar la memoria táctica aprendida por la IA?": { pt: "Reiniciar a memória tática aprendida pela IA?", en: "Reset the AI's learned tactical memory?" },
    "Memoria táctica de la IA reiniciada": { pt: "Memória tática da IA reiniciada", en: "AI tactical memory reset" },
    "¿Seguro que querés cerrar el campeonato actual y crear uno nuevo?": {
      pt: "Tem certeza que deseja encerrar o campeonato atual e criar um novo?",
      en: "Are you sure you want to close the current tournament and start a new one?",
    },
    "Nombre para guardar esta formación (ej: Mi defensa córner, Saque ofensivo):": {
      pt: "Nome para salvar esta formação (ex: Minha defesa escanteio, Tiro de meta ofensivo):",
      en: "Name to save this formation (e.g. My corner defense, Attacking goal kick):",
    },
    "Copiá este reporte:": { pt: "Copie este relato:", en: "Copy this report:" },
    "Todavía no hay disparos grabados para repetir": { pt: "Ainda não há chutes gravados para repetir", en: "No recorded shots to replay yet" },
    "Elegí dos equipos para comenzar": { pt: "Escolha dois times para começar", en: "Choose two teams to start" },
    "El partido ya finalizó.": { pt: "A partida já terminou.", en: "The match has already ended." },
    "Esperá a que termine el movimiento actual para hacer cambios.": { pt: "Aguarde o lance atual terminar para fazer substituições.", en: "Wait for the current play to finish before making subs." },
    "Esperá a que termine la jugada actual para realizar cambios.": { pt: "Aguarde a jogada atual terminar para fazer substituições.", en: "Wait for the current play to finish before making subs." },
    "Ese jugador ya pateó en esta ronda de penales. Elegí otro disponible.": { pt: "Esse jogador já cobrou nesta série de pênaltis. Escolha outro disponível.", en: "That player already took a kick in this shootout round. Pick another." },
    "Vista 3D no disponible en este navegador": { pt: "Modo 3D indisponível neste navegador", en: "3D view is unavailable in this browser" },
    "Ingresá un nombre de club (mínimo 2 letras).": { pt: "Digite o nome do clube (mínimo 2 letras).", en: "Enter a club name (at least 2 letters)." },
    "Escribí un breve comentario antes de copiar.": { pt: "Escreva um breve comentário antes de copiar.", en: "Write a short comment before copying." },
    "📲 ¡BotónFútbol 3D instalado en tu dispositivo!": { pt: "📲 BotónFútbol 3D instalado no seu dispositivo!", en: "📲 BotónFútbol 3D installed on your device!" },
    "👋 ¡Bienvenido! Tocá '📖 Cómo Jugar' arriba para ver los controles y reglas.": { pt: "👋 Bem-vindo! Toque em '📖 Como Jogar' acima para ver os controles e regras.", en: "👋 Welcome! Tap '📖 How to Play' above for controls & rules." },

    // Mensajes de reglas / fases
    "🎯 Pelota en campo rival — ¡Gol habilitado!": { pt: "🎯 Bola no campo adversário — Gol liberado!", en: "🎯 Ball in opponent's half — Goal enabled!" },
    "Acomodá tus botones dentro de tu campo y fuera del círculo central.": { pt: "Posicione seus botões no seu campo e fora do círculo central.", en: "Place your buttons in your own half and outside the center circle." },
    "Clic en otro botón tuyo para cambiar de sacador y ARRASTRALO alrededor de la pelota central para elegir ángulo y distancia.": {
      pt: "Clique em outro botão seu para trocar o cobrador e ARRASTE-O em volta da bola central para escolher ângulo e distância.",
      en: "Click another button to change the taker and DRAG it around the center ball to pick angle and distance.",
    },
    "Elegí cualquiera de tus botones para ejecutar el saque de arco.": { pt: "Escolha qualquer um dos seus botões para cobrar o tiro de meta.", en: "Choose any of your buttons to take the goal kick." },
    "Paso 1/2: Arrastrá la pelota dentro de tu área y acomodá tus botones (sin entrar al área rival).": {
      pt: "Passo 1/2: Arraste a bola dentro da sua área e posicione seus botões (sem entrar na área rival).",
      en: "Step 1/2: Drag the ball inside your penalty box and arrange your buttons (stay out of the rival box).",
    },
    "Paso 2/2: Acomodá libremente tus botones (fuera del área rival y a ≥4 dedos; tu golero puede quedar 50% en su arco).": {
      pt: "Passo 2/2: Posicione seus botões livremente (fora da área rival e a ≥4 dedos; seu goleiro pode ficar 50% no gol).",
      en: "Step 2/2: Arrange your buttons freely (outside the rival box & ≥4 fingers away; keeper may be 50% in goal).",
    },
    "Clic en otro botón para cambiar de sacador (el anterior vuelve a su lugar) y ARRASTRALO alrededor de la pelota.": {
      pt: "Clique em outro botão para trocar o cobrador (o anterior volta ao lugar) e ARRASTE-O em volta da bola.",
      en: "Click another button to switch taker (previous returns) and DRAG it around the ball.",
    },
    "Sin mano si cae sobre un botón • Este lanzador no podrá tirar en el próximo turno.": {
      pt: "Sem toque de mão se cair sobre um botão • Este cobrador não poderá jogar no próximo turno.",
      en: "No handball if it lands on a button • This taker cannot shoot on the next turn.",
    },
    "Paso 1/3: Elegí y arrastrá tu pateador (podés sacarlo fuera de la línea si es cerca de la banda). Luego acomoda la defensa.": {
      pt: "Passo 1/3: Escolha e arraste seu cobrador (pode sair da linha perto da lateral). Depois a defesa se posiciona.",
      en: "Step 1/3: Pick and drag your taker (may cross the line near touchline). Defense sets up next.",
    },
    "Paso 1/2: Jugadores apartados a 4 dedos. Elegí y arrastrá tu pateador (podés acomodarlo fuera de la línea si es cerca de la banda).": {
      pt: "Passo 1/2: Jogadores afastados a 4 dedos. Escolha e arraste seu cobrador (pode ficar fora da linha perto da lateral).",
      en: "Step 1/2: Players spaced 4 fingers away. Pick and drag your taker (may sit outside near touchline).",
    },
    "Paso 2/3: Arrastrá tus botones (barrera, golero y marcas a ≥4 dedos de la pelota) y pulsá Confirmar.": {
      pt: "Passo 2/3: Arraste seus botões (barreira, goleiro e marcação a ≥4 dedos da bola) e clique em Confirmar.",
      en: "Step 2/3: Drag your buttons (wall, keeper & markers ≥4 fingers from the ball) and press Confirm.",
    },
    "Paso 3/3: Acomodá el resto de tus jugadores y pulsá Confirmar para patear.": {
      pt: "Passo 3/3: Posicione o restante dos seus jogadores e clique em Confirmar para chutar.",
      en: "Step 3/3: Position your remaining players and press Confirm to shoot.",
    },
    "🎯 Campo rival: ¡Gol habilitado! Ajustá dirección y potencia (la elevación surge de la inclinación del botón).": {
      pt: "🎯 Campo adversário: Gol liberado! Ajuste direção e força (a elevação vem da inclinação do botão).",
      en: "🎯 Opponent half: Goal enabled! Aim direction and power (loft comes from the button's edge slope).",
    },
    "Paso 2/2: Podés mover 1 botón a elección a cualquier punto de la cancha (a ≥4 dedos) y Confirmar.": {
      pt: "Passo 2/2: Você pode mover 1 botão à escolha para qualquer ponto do campo (a ≥4 dedos) e Confirmar.",
      en: "Step 2/2: You may move 1 button anywhere on the pitch (≥4 fingers away) and Confirm.",
    },
    "📍 Campo propio (no vale gol directo). Ejecutá el pase o despeje.": {
      pt: "📍 Campo próprio (não vale gol direto). Faça o passe ou afastamento.",
      en: "📍 Own half (no direct goal). Execute a pass or clearance.",
    },
    "Paso 2/3: Acomodá tus atacantes libremente (¡podés meterlos dentro del área rival!) y Confirmá.": {
      pt: "Passo 2/3: Posicione seus atacantes livremente (você pode colocá-los na área rival!) e Confirme.",
      en: "Step 2/3: Position your attackers freely (you CAN place them inside the rival box!) and Confirm.",
    },
    "Paso 2/3: Acomodá tus atacantes (TODOS deben quedar FUERA del área rival) y Confirmá.": {
      pt: "Passo 2/3: Posicione seus atacantes (TODOS devem ficar FORA da área rival) e Confirme.",
      en: "Step 2/3: Position your attackers (ALL must stay OUTSIDE the rival box) and Confirm.",
    },
    "Paso 3/3: Clic en un botón tuyo para elegirlo (el anterior vuelve a su lugar) y ARRASTRALO alrededor de la pelota.": {
      pt: "Passo 3/3: Clique em um botão seu para escolhê-lo (o anterior volta) e ARRASTE-O em volta da bola.",
      en: "Step 3/3: Click one of your buttons to select it (previous returns) and DRAG it around the ball.",
    },
    "Apuntá dirección y fuerza para enviar el centro o buscar el gol olímpico.": {
      pt: "Mire direção e força para cruzar ou tentar o gol olímpico.",
      en: "Aim direction and power to cross or go for an Olympic goal.",
    },
    "Paso 2/3: Arrastrá al golero en el arco y acomodá al resto de tu equipo fuera del pasillo amarillo por si hay rebote.": {
      pt: "Passo 2/3: Arraste o goleiro no gol e posicione o resto do time fora do corredor amarelo caso haja rebote.",
      en: "Step 2/3: Drag your goalkeeper on the goal line and place teammates outside the yellow lane for rebounds.",
    },
    "Paso 3/3: Acomodá al resto de tu equipo fuera del pasillo amarillo por si el penal es errado y la jugada continúa.": {
      pt: "Passo 3/3: Posicione o resto do time fora do corredor amarelo caso o pênalti seja perdido e o lance siga.",
      en: "Step 3/3: Place your teammates outside the yellow lane in case the penalty misses and play continues.",
    },
    "Paso 1/2: Elegí un pateador disponible (sin repetir) y acomodalo junto al punto central.": {
      pt: "Passo 1/2: Escolha um cobrador disponível (sem repetir) e posicione-o no ponto central.",
      en: "Step 1/2: Pick an available kicker (no repeats) and place them at the center spot.",
    },
    "⚽ ¡GOL EN CONTRA!": { pt: "⚽ GOL CONTRA!", en: "⚽ OWN GOAL!" },
    "⬆️ POR ARRIBA DEL TRAVESAÑO": { pt: "⬆️ POR CIMA DO TRAVESSÃO", en: "⬆️ OVER THE CROSSBAR" },
    "🚩 CÓRNER (TRAVESAÑO PROPIO)": { pt: "🚩 ESCANTEIO (TRAVESSÃO PRÓPRIO)", en: "🚩 CORNER (OWN CROSSBAR)" },
    "🚩 FALTA": { pt: "🚩 FALTA", en: "🚩 FOUL" },
    "🟥 EXPULSIÓN Y FALTA": { pt: "🟥 EXPULSÃO E FALTA", en: "🟥 RED CARD & FOUL" },
    "🟨 FALTA Y AMARILLA": { pt: "🟨 FALTA E AMARELO", en: "🟨 FOUL & YELLOW CARD" },
    "🟨🟥 SEGUNDA AMARILLA": { pt: "🟨🟥 SEGUNDO AMARELO", en: "🟨🟥 SECOND YELLOW" },
    "🚫 SIN VALIDEZ DE GOL": { pt: "🚫 GOL ANULADO", en: "🚫 GOAL DISALLOWED" },
    "Falta dentro del área": { pt: "Falta dentro da área", en: "Foul inside the box" },
    "Falta": { pt: "Falta", en: "Foul" },
    "Saque lateral al arco (no vale gol)": { pt: "Lateral direto ao gol (não vale gol)", en: "Throw-in into goal (not a goal)" },
    "El ejecutante no tocó la pelota (no vale gol)": { pt: "O cobrador não tocou na bola (não vale gol)", en: "Shooter did not touch the ball (not a goal)" },
    "Tiro desde campo propio (no vale gol)": { pt: "Chute do próprio campo (não vale gol)", en: "Shot from own half (not a goal)" },
    "📊 Las 3 Ligas": { pt: "📊 As 3 Ligas", en: "📊 All 3 Leagues" },
    "Primera División": { pt: "Primeira Divisão", en: "First Division" },
    "Segunda División": { pt: "Segunda Divisão", en: "Second Division" },
    "Tercera División": { pt: "Terceira Divisão", en: "Third Division" },
    "⭐ Tu División": { pt: "⭐ Sua Divisão", en: "⭐ Your Division" },
    "⏭️ Simular Fecha": { pt: "⏭️ Simular Rodada", en: "⏭️ Simulate Round" },
    "Temporadas Jugadas": { pt: "Temporadas Jogadas", en: "Seasons Played" },
    "Títulos Liga A": { pt: "Títulos Liga A", en: "League A Titles" },
    "Títulos Liga B": { pt: "Títulos Liga B", en: "League B Titles" },
    "Títulos Liga C": { pt: "Títulos Liga C", en: "League C Titles" },
    "Ascensos": { pt: "Acessos", en: "Promotions" },
    "Descensos": { pt: "Rebaixamentos", en: "Relegations" },
    "📜 Historial de Temporadas": { pt: "📜 Histórico de Temporadas", en: "📜 Season History" },
    "⚽ Goleadores Históricos de la Carrera": { pt: "⚽ Artilheiros Históricos da Carreira", en: "⚽ All-Time Career Top Scorers" },
    "Temporada Actual": { pt: "Temporada Atual", en: "Current Season" },
    "Ascensos / Descensos": { pt: "Acessos / Rebaixamentos", en: "Promotions / Relegations" },
    "Goles Favor / Contra": { pt: "Gols Pró / Contra", en: "Goals For / Against" },
    "Mejor Puesto": { pt: "Melhor Colocação", en: "Best Finish" },
    "📈 Mi Evolución y Mis Goleadores": { pt: "📈 Minha Evolução e Meus Artilheiros", en: "📈 My Evolution & Club Scorers" },
    "🏆 Palmarés Histórico de Clubes (Todas las Ligas)": { pt: "🏆 Galeria de Campeões (Todas as Ligas)", en: "🏆 All-Time Club Winners (All Leagues)" },
    "📜 Campeones Temporada a Temporada": { pt: "📜 Campeões Temporada a Temporada", en: "📜 Season-by-Season Champions" },
    "⚽ Goleadores Históricos de la Carrera (36 clubes)": { pt: "⚽ Artilheiros Históricos da Carreira (36 clubes)", en: "⚽ All-Time Career Top Scorers (36 clubs)" },
    "⏳ En curso": { pt: "⏳ Em andamento", en: "⏳ In progress" },
    "✅ Permanencia": { pt: "✅ Permanência", en: "✅ Stayed" },
  };

  // ==================== REGLAS REGEX PARA FRASES DINÁMICAS (ES -> PT / EN) ====================
  const REGEX_RULES = {
    pt: [
      [/👥 11 Inicial y Posiciones — /g, "👥 11 Iniciais e Posições — "],
      [/⭐ Predeterminado/g, "⭐ Padrão"],
      [/Cambios realizados: (\d+)\/(\d+) \((\d+) disponibles?\) • Los expulsados no pueden ser sustituidos\./g, "Substituições feitas: $1/$2 ($3 disponível/eis) • Expulsos não podem ser substituídos."],
      [/📡 Tu rival se desconectó — esperando reconexión \((\d+)s\)\.\.\. Si no vuelve, ganás el partido\./g, "📡 Seu rival desconectou — aguardando reconexão ($1s)... Se não voltar, você vence."],
      [/🏁 FINAL POR DESCONEXIÓN:/g, "🏁 FIM POR DESCONEXÃO:"],
      [/se desconectó por más de 15 segundos • Ganó /g, "desconectou por mais de 15 segundos • Venceu "],
      [/no volvió en 15s • Ganó /g, "não voltou em 15s • Venceu "],
      [/Tiempo límite de tiro \(10s\) cumplido para ([^—]+)— pierde el turno\. Juega ([^.]+)\./g, "Tempo limite de chute (10s) esgotado para $1— perdeu a vez. Joga $2."],
      [/perdió el turno • Juega /g, "perdeu a vez • Joga "],
      [/superó los 10s \(penal errado\)\./g, "passou dos 10s (pênalti perdido)."],
      [/Código (\S+) copiado al portapapeles/g, "Código $1 copiado"],
      [/Enlace de invitación copiado \((\S+)\)/g, "Link de convite copiado ($1)"],
      [/🌐 Conectado a sala (\S+) \((Local|Visitante)\)/g, "🌐 Conectado à sala $1 ($2)"],
      [/No existe una sala activa con código (\S+)\./g, "Não existe sala ativa com o código $1."],
      [/\bSala (\S+) • /g, "Sala $1 • "],
      [/\bALARGUE\b/g, "PRORR."],
      [/\bTu turno\b/g, "Sua vez"],
      [/\bTurno rival\b/g, "Vez do rival"],
      [/\bFinalizado\b/g, "Encerrado"],
      [/\bSin replays\b/g, "Sem replays"],
      [/Mundial Clásico \((\d+) equipos\)/g, "Copa do Mundo ($1 times)"],
      [/Copa Continental \((\d+) equipos\)/g, "Copa Continental ($1 times)"],
      [/Copa Eliminación Directa \((\d+) equipos\)/g, "Copa Mata-mata ($1 times)"],
      [/Carrera 3 Ligas A\/B\/C \(36 equipos • Ida y Vuelta\)/g, "Carreira 3 Ligas A/B/C (36 times • Turno e Returno)"],
      [/• Temp\. (\d+)/g, "• Temp. $1"],
      [/Temporada (\d+)/g, "Temporada $1"],
      [/\(Ida\)/g, "(Ida)"],
      [/\(Vuelta\)/g, "(Volta)"],
      [/🏆 Títulos Liga A:/g, "🏆 Títulos Liga A:"],
      [/• 🔺 Ascensos:/g, "• 🔺 Acessos:"],
      [/• 🔻 Descensos:/g, "• 🔻 Rebaixamentos:"],
      [/⚽ Jugar vs /g, "⚽ Jogar vs "],
      [/Liga Todos contra Todos \((\d+) equipos\)/g, "Liga Pontos Corridos ($1 times)"],
      [/Ronda \((\d+) equipos\)/g, "Rodada ($1 times)"],
      [/\bTu club:/g, "Seu clube:"],
      [/\bGrupos \(Fecha (\d+)\)/g, "Grupos (Rodada $1)"],
      [/\bLiga \(Fecha (\d+)\)/g, "Liga (Rodada $1)"],
      [/\bFase de Grupos • Fecha (\d+)/g, "Fase de Grupos • Rodada $1"],
      [/\bLiga • Fecha (\d+)/g, "Liga • Rodada $1"],
      [/\bJugar vs /g, "Jogar vs "],
      [/\bGrupo ([A-H]) • Fecha (\d+)/g, "Grupo $1 • Rodada $2"],
      [/\bFecha (\d+) de (\d+)/g, "Rodada $1 de $2"],
      [/\bFecha (\d+)/g, "Rodada $1"],
      [/\bCampeón:/g, "Campeão:"],
      [/⭐ Solo /g, "⭐ Apenas "],
      [/(\d+) partido\(s\) jugado\(s\)/g, "$1 partida(s) jogada(s)"],
      [/(\d+) fecha\(s\)/g, "$1 jogo(s)"],
      [/(\d+) fechas\b/g, "$1 jogos"],
      [/(\d+) fecha\b/g, "$1 jogo"],
      [/Sancionados en ([^:]+):/g, "Suspensos em $1:"],
      [/Sancionados esta fecha \(fuera del plantel hasta cumplir pena\):/g, "Suspensos nesta rodada (fora do elenco até cumprir pena):"],
      [/Sancionados esta fecha \(vuelven al cumplir pena\):/g, "Suspensos nesta rodada (voltam ao cumprir pena):"],
      [/🔄 Cambios \(([^)]+)\)/g, "🔄 Subst. ($1)"],
      [/⚡ Fuerza (\d+)% • Raso 0% \(Inclinación ([^)]+)\)/g, "⚡ Força $1% • Rasteiro 0% (Inclinação $2)"],
      [/⚡ Fuerza (\d+)% • 📐 Elev\. auto (\d+)% \(Inclinación ([^)]+)\)/g, "⚡ Força $1% • 📐 Elev. auto $2% (Inclinação $3)"],
      [/a 75% fuerza → ~(\d+)% elev\./g, "a 75% força → ~$1% elev."],
      [/pared vertical \(0% raso\)/g, "parede vertical (0% rasteiro)"],
      [/Turno de (.+)/g, "Vez de $1"],
      [/ganó el sorteo\. Elegí /g, "venceu o sorteio. Escolha "],
      [/ O /g, " OU "],
      [/para elegir la opción restante \(saque inicial\):/g, "para escolher a opção restante (saída inicial):"],
      [/para elegir la opción restante \(lado de la cancha\):/g, "para escolher a opção restante (lado do campo):"],
      [/Saque inicial — Acomoda /g, "Saída inicial — Posiciona "],
      [/Reanudación — Acomoda /g, "Reinício — Posiciona "],
      [/Saque Inicial — Acomoda sacador \(([^)]+)\)/g, "Saída Inicial — Posicione o cobrador ($1)"],
      [/Saque de Arco — Acomoda /g, "Tiro de Meta — Posiciona "],
      [/Saque de Arco — Ejecuta /g, "Tiro de Meta — Cobra "],
      [/Saque de arco para /g, "Tiro de meta para "],
      [/Saque de Banda — Acomoda lanzador \(([^)]+)\)/g, "Lateral — Posicione o cobrador ($1)"],
      [/Saque de Banda — Ejecuta /g, "Lateral — Cobra "],
      [/Saque de banda para /g, "Lateral para "],
      [/Córner — Acomoda /g, "Escanteio — Posiciona "],
      [/Córner — Acomodar lanzador \(([^)]+)\)/g, "Escanteio — Posicionar cobrador ($1)"],
      [/Córner — ¡Ejecuta ([^!]+)!/g, "Escanteio — Cobra $1!"],
      [/Córner provocado por defensa \(atacantes PUEDEN entrar al área\)/g, "Escanteio cedido pela defesa (atacantes PODEM entrar na área)"],
      [/Córner provocado por ataque \(atacantes NO pueden entrar al área\)/g, "Escanteio pelo ataque (atacantes NÃO podem entrar na área)"],
      [/Paso 1\/3: ([^.]+)\. Acomodá tu defensa \(a ≥4 dedos de la pelota\) y pulsá Confirmar\./g, "Passo 1/3: $1. Posicione sua defesa (a ≥4 dedos da bola) e clique em Confirmar."],
      [/Córner para /g, "Escanteio para "],
      [/Tiro Libre en campo rival \(([^)]+)\) — /g, "Falta no campo adversário ($1) — "],
      [/Tiro Libre en campo propio \(([^)]+)\) — /g, "Falta no campo próprio ($1) — "],
      [/Tiro Libre — Acomoda /g, "Falta — Posiciona "],
      [/Tiro Libre — ¡Dispara ([^!]+)!/g, "Falta — Chuta $1!"],
      [/Tiro Libre — Defensa \(([^)]+)\)/g, "Falta — Defesa ($1)"],
      [/Tiro Libre — Ejecuta /g, "Falta — Cobra "],
      [/¡PENAL! — Acomoda pateador \(([^)]+)\)/g, "PÊNALTI! — Posicione o cobrador ($1)"],
      [/¡PENAL! — Acomoda Golero y Equipo \(([^)]+)\)/g, "PÊNALTI! — Posicione Goleiro e Time ($1)"],
      [/¡PENAL! — Acomoda Atacantes \(([^)]+)\)/g, "PÊNALTI! — Posicione Atacantes ($1)"],
      [/🎯 ¡EJECUTA EL PENAL — ([^!]+)!/g, "🎯 COBRA O PÊNALTI — $1!"],
      [/🎯 PENALES \(([^)]+)\) — Acomoda Golero \(([^)]+)\)/g, "🎯 PÊNALTIS ($1) — Posicione o Goleiro ($2)"],
      [/🎯 ¡PATEA ([^(]+)\(([^)]+)\)! • Penales /g, "🎯 CHUTA $1($2)! • Pênaltis "],
      [/Paso 2\/2 \(Penal #(\d+)\): Ubicá a tu golero sobre el arco y Confirmá para el disparo\./g, "Passo 2/2 (Pênalti #$1): Posicione seu goleiro no gol e Confirme para o chute."],
      [/MUERTE SÚBITA \(Penal #(\d+)\)/g, "MORTE SÚBITA (Pênalti #$1)"],
      [/Penal (\d+)\/5/g, "Pênalti $1/5"],
      [/Penales \(([^)]+)\)/g, "Pênaltis ($1)"],
      [/🏆 Guardar Resultado \(([^)]+)\) y Avanzar en el Campeonato/g, "🏆 Salvar Resultado ($1) e Avançar"],
      [/⚽ Titulares por Puesto \((\d+)\/11\)/g, "⚽ Titulares por Posição ($1/11)"],
      [/Faltan (\d+) puesto\(s\)/g, "Faltam $1 posição(ões)"],
      [/🪑 Suplentes \((\d+)\)/g, "🪑 Reservas ($1)"],
      [/(\d+) reales/g, "$1 reais"],
      [/\+ (\d+) ficticios/g, "+ $1 fictícios"],
      [/(\d+) activos/g, "$1 ativos"],
      [/⬅️ Arco propio/g, "⬅️ Próprio gol"],
      [/Ataque ➡️/g, "Ataque ➡️"],
      [/📋 Cambios realizados por ([^(]+)\(([^)]+)\):/g, "📋 Substituições feitas por $1($2):"],
      [/⛔ ([^y]+) ya agotó sus (\d+) cambios\./g, "⛔ $1 já usou todas as $2 substituições."],
      [/Plantel: (\d+) reais/g, "Elenco: $1 reais"],
      [/Tocá o arrastrá jugadores en la cancha para definir exactamente dónde juega cada uno\./g, "Toque ou arraste jogadores no campo para definir exatamente onde cada um joga."],
      [/✅ Cupo completo \((\d+) equipos listos para sortear\)\. Podés cambiar cualquiera haciendo clic\./g, "✅ Vagas completas ($1 times prontos para o sorteio). Você pode trocar clicando."],
      [/Elegí (\d+) rival(?:es)? más o pulsá "Completar faltantes" \/ "Todos al azar" \(al iniciar también se completan automáticamente\)\./g, "Escolha mais $1 rival(is) ou clique em \"Completar faltantes\" / \"Todos aleatórios\"."],
      [/🏆 ¡(.+) sorteado!/g, "🏆 $1 sorteado!"],
      [/🏆 Ganó /g, "🏆 Venceu "],
      [/🏆 ¡GANÓ ([^!]+)!/g, "🏆 VENCEU $1!"],
      [/Ganó /g, "Venceu "],
      [/¡Pitazo! Saca ([^.]+)\./g, "Apito inicial! Sai $1."],
      [/¡GOOOOL(.*?) de ([^!]+)! Anotó ([^.]+)\./g, "GOOOOL$1 de $2! Marcou $3."],
      [/⚽ ¡GOOOL DE ([^!]+)!/g, "⚽ GOOOL DE $1!"],
      [/⚽ ¡GOL de ([^!]+)!/g, "⚽ GOL de $1!"],
      [/¡ROJA DIRECTA! ([^(]+)\(([^)]+)\) desplazó ([\d.]+) dedos([^.]*) sin pelota\./g, "VERMELHO DIRETO! $1($2) deslocou $3 dedos$4 sem bola."],
      [/Falta y Amarilla a ([^(]+)\(([^)]+)\) — ([\d.]+) dedos([^.]*) sin pelota\./g, "Falta e Amarelo para $1($2) — $3 dedos$4 sem bola."],
      [/Falta de ([^(]+)\(([^)]+)\) — golpeó a un rival contra la pelota sin tocarla\./g, "Falta de $1($2) — empurrou um rival contra a bola sem tocá-la."],
      [/empujó al rival contra la pelota \(debe tocarla el ejecutante\)\./g, "empurrou o rival contra a bola (o cobrador deve tocá-la)."],
      [/desplazó ([\d.]+) dedos/g, "deslocou $1 dedos"],
      [/ hasta la banda/g, " até a linha lateral"],
      [/bloqueado \(sacó lateral\)/g, "bloqueado (cobrou lateral)"],
      [/ÚLTIMA JUGADA \(termina con Gol o Saque de Arco\)/g, "ÚLTIMA JOGADA (termina com Gol ou Tiro de Meta)"],
      [/Alargue (\S+) cumplido/g, "Prorrogação $1 encerrada"],
      [/cumplidos —/g, "encerrados —"],
      [/⏱️ ¡ALARGUE \(([^)]+)\)!/g, "⏱️ PRORROGAÇÃO ($1)!"],
      [/\(de Penal\)/g, "(de Pênalti)"],
      [/\(Tras Alargue\)/g, "(Após Prorrogação)"],
      [/Salió de la cancha y volvió contra la banda de salida:/g, "Saiu do campo e voltou na linha de saída:"],
      [/✅ Club "([^"]+)" guardado y listo para jugar\./g, "✅ Clube \"$1\" salvo e pronto para jogar."],
      [/🗑️ Club "([^"]+)" eliminado\./g, "🗑️ Clube \"$1\" excluído."],
      [/⭐ 11 inicial y posiciones de (.+) guardados como predeterminados/g, "⭐ 11 iniciais e posições de $1 salvos como padrão"],
      [/✅ 11 inicial y posiciones de (.+) aplicados para este partido/g, "✅ 11 iniciais e posições de $1 aplicados nesta partida"],
    ],
    en: [
      [/👥 11 Inicial y Posiciones — /g, "👥 Starting 11 & Positions — "],
      [/⭐ Predeterminado/g, "⭐ Default"],
      [/Cambios realizados: (\d+)\/(\d+) \((\d+) disponibles?\) • Los expulsados no pueden ser sustituidos\./g, "Substitutions used: $1/$2 ($3 remaining) • Sent-off players cannot be replaced."],
      [/📡 Tu rival se desconectó — esperando reconexión \((\d+)s\)\.\.\. Si no vuelve, ganás el partido\./g, "📡 Opponent disconnected — waiting for reconnect ($1s)... You win by forfeit if they don't return."],
      [/🏁 FINAL POR DESCONEXIÓN:/g, "🏁 MATCH ENDED BY DISCONNECT:"],
      [/se desconectó por más de 15 segundos • Ganó /g, "disconnected for over 15 seconds • Winner: "],
      [/no volvió en 15s • Ganó /g, "did not return in 15s • Winner: "],
      [/Tiempo límite de tiro \(10s\) cumplido para ([^—]+)— pierde el turno\. Juega ([^.]+)\./g, "Shot clock (10s) expired for $1— turn forfeited. $2 to play."],
      [/perdió el turno • Juega /g, "lost their turn • Now playing: "],
      [/superó los 10s \(penal errado\)\./g, "exceeded 10s (missed penalty)."],
      [/Código (\S+) copiado al portapapeles/g, "Room code $1 copied to clipboard"],
      [/Enlace de invitación copiado \((\S+)\)/g, "Invite link copied ($1)"],
      [/🌐 Conectado a sala (\S+) \(Local\)/g, "🌐 Connected to room $1 (Home)"],
      [/🌐 Conectado a sala (\S+) \(Visitante\)/g, "🌐 Connected to room $1 (Away)"],
      [/No existe una sala activa con código (\S+)\./g, "No active room found with code $1."],
      [/\bSala (\S+) • /g, "Room $1 • "],
      [/\+ ÚLT\./g, "+ FINAL"],
      [/\bALARGUE\b/g, "ET"],
      [/\bTu turno\b/g, "Your turn"],
      [/\bTurno rival\b/g, "Opponent's turn"],
      [/\bFinalizado\b/g, "Finished"],
      [/\bSin replays\b/g, "No replays"],
      [/Mundial Clásico \((\d+) equipos\)/g, "World Cup ($1 teams)"],
      [/Copa Continental \((\d+) equipos\)/g, "Continental Cup ($1 teams)"],
      [/Copa Eliminación Directa \((\d+) equipos\)/g, "Knockout Cup ($1 teams)"],
      [/Carrera 3 Ligas A\/B\/C \(36 equipos • Ida y Vuelta\)/g, "3-League Career A/B/C (36 teams • Home & Away)"],
      [/• Temp\. (\d+)/g, "• Season $1"],
      [/Temporada (\d+)/g, "Season $1"],
      [/\(Ida\)/g, "(1st Leg)"],
      [/\(Vuelta\)/g, "(2nd Leg)"],
      [/🏆 Títulos Liga A:/g, "🏆 League A Titles:"],
      [/• 🔺 Ascensos:/g, "• 🔺 Promotions:"],
      [/• 🔻 Descensos:/g, "• 🔻 Relegations:"],
      [/Liga ([ABC])/g, "League $1"],
      [/⚽ Jugar vs /g, "⚽ Play vs "],
      [/Liga Todos contra Todos \((\d+) equipos\)/g, "Round-Robin League ($1 teams)"],
      [/Ronda \((\d+) equipos\)/g, "Round of $1"],
      [/\bTu club:/g, "Your club:"],
      [/\bIA Nv\.(\d+)/g, "AI Lv.$1"],
      [/\(Principiante\)/g, "(Beginner)"],
      [/\(Competitivo\)/g, "(Competitive)"],
      [/\(Profesional\)/g, "(Pro)"],
      [/\(Maestro\)/g, "(Master)"],
      [/\bGrupos \(Fecha (\d+)\)/g, "Groups (Matchday $1)"],
      [/\bLiga \(Fecha (\d+)\)/g, "League (Matchday $1)"],
      [/\bFase de Grupos • Fecha (\d+)/g, "Group Stage • Matchday $1"],
      [/\bLiga • Fecha (\d+)/g, "League • Matchday $1"],
      [/\bJugar vs /g, "Play vs "],
      [/\bGrupo ([A-H]) • Fecha (\d+)/g, "Group $1 • Matchday $2"],
      [/\bGrupo ([A-H])\b/g, "Group $1"],
      [/\bFecha (\d+) de (\d+)/g, "Matchday $1 of $2"],
      [/\bFecha (\d+)/g, "Matchday $1"],
      [/\bCampeón:/g, "Champion:"],
      [/⭐ Solo /g, "⭐ Only "],
      [/(\d+) partido\(s\) jugado\(s\)/g, "$1 match(es) played"],
      [/(\d+) fecha\(s\)/g, "$1 match(es)"],
      [/(\d+) fechas\b/g, "$1 matches"],
      [/(\d+) fecha\b/g, "$1 match"],
      [/Sancionados en ([^:]+):/g, "Suspended for $1:"],
      [/Sancionados esta fecha \(fuera del plantel hasta cumplir pena\):/g, "Suspended this match (unavailable until ban is served):"],
      [/Sancionados esta fecha \(vuelven al cumplir pena\):/g, "Suspended this match (return after ban):"],
      [/🔄 Cambios \(([^)]+)\)/g, "🔄 Subs ($1)"],
      [/⚡ Fuerza (\d+)% • Raso 0% \(Inclinación ([^)]+)\)/g, "⚡ Power $1% • Flat 0% (Slope $2)"],
      [/⚡ Fuerza (\d+)% • 📐 Elev\. auto (\d+)% \(Inclinación ([^)]+)\)/g, "⚡ Power $1% • 📐 Auto Loft $2% (Slope $3)"],
      [/a 75% fuerza → ~(\d+)% elev\./g, "at 75% power → ~$1% loft"],
      [/pared vertical \(0% raso\)/g, "vertical edge (0% flat)"],
      [/Turno de (.+)/g, "$1's turn"],
      [/ganó el sorteo\. Elegí /g, "won the coin toss. Choose "],
      [/ O /g, " OR "],
      [/para elegir la opción restante \(saque inicial\):/g, "to choose the remaining option (kickoff):"],
      [/para elegir la opción restante \(lado de la cancha\):/g, "to choose the remaining option (pitch side):"],
      [/Saque inicial — Acomoda /g, "Kickoff — Arrange "],
      [/Reanudación — Acomoda /g, "Restart — Arrange "],
      [/Saque Inicial — Acomoda sacador \(([^)]+)\)/g, "Kickoff — Place Taker ($1)"],
      [/Saque de Arco — Acomoda /g, "Goal Kick — Arrange "],
      [/Saque de Arco — Ejecuta /g, "Goal Kick — Taken by "],
      [/Saque de arco para /g, "Goal kick for "],
      [/Saque de Banda — Acomoda lanzador \(([^)]+)\)/g, "Throw-In — Place Taker ($1)"],
      [/Saque de Banda — Ejecuta /g, "Throw-In — Taken by "],
      [/Saque de banda para /g, "Throw-in for "],
      [/Córner — Acomoda /g, "Corner — Arrange "],
      [/Córner — Acomodar lanzador \(([^)]+)\)/g, "Corner — Place Taker ($1)"],
      [/Córner — ¡Ejecuta ([^!]+)!/g, "Corner — Taken by $1!"],
      [/Córner provocado por defensa \(atacantes PUEDEN entrar al área\)/g, "Corner conceded by defense (attackers MAY enter the box)"],
      [/Córner provocado por ataque \(atacantes NO pueden entrar al área\)/g, "Corner via attack (attackers must stay OUTSIDE the box)"],
      [/Paso 1\/3: ([^.]+)\. Acomodá tu defensa \(a ≥4 dedos de la pelota\) y pulsá Confirmar\./g, "Step 1/3: $1. Arrange your defense (≥4 fingers from ball) and press Confirm."],
      [/Córner para /g, "Corner for "],
      [/Tiro Libre en campo rival \(([^)]+)\) — /g, "Free Kick in opponent half ($1) — "],
      [/Tiro Libre en campo propio \(([^)]+)\) — /g, "Free Kick in own half ($1) — "],
      [/Tiro Libre — Acomoda /g, "Free Kick — Arrange "],
      [/Tiro Libre — ¡Dispara ([^!]+)!/g, "Free Kick — $1 shoots!"],
      [/Tiro Libre — Defensa \(([^)]+)\)/g, "Free Kick — Defense ($1)"],
      [/Tiro Libre — Ejecuta /g, "Free Kick — Taken by "],
      [/¡PENAL! — Acomoda pateador \(([^)]+)\)/g, "PENALTY! — Place Taker ($1)"],
      [/¡PENAL! — Acomoda Golero y Equipo \(([^)]+)\)/g, "PENALTY! — Place Keeper & Team ($1)"],
      [/¡PENAL! — Acomoda Atacantes \(([^)]+)\)/g, "PENALTY! — Place Attackers ($1)"],
      [/🎯 ¡EJECUTA EL PENAL — ([^!]+)!/g, "🎯 PENALTY KICK — $1!"],
      [/🎯 PENALES \(([^)]+)\) — Acomoda Golero \(([^)]+)\)/g, "🎯 SHOOTOUT ($1) — Place Keeper ($2)"],
      [/🎯 ¡PATEA ([^(]+)\(([^)]+)\)! • Penales /g, "🎯 $1($2) TO SHOOT! • Shootout "],
      [/Paso 2\/2 \(Penal #(\d+)\): Ubicá a tu golero sobre el arco y Confirmá para el disparo\./g, "Step 2/2 (Kick #$1): Place your goalkeeper on the line and Confirm for the shot."],
      [/MUERTE SÚBITA \(Penal #(\d+)\)/g, "SUDDEN DEATH (Kick #$1)"],
      [/Penal (\d+)\/5/g, "Kick $1/5"],
      [/Penales \(([^)]+)\)/g, "Penalties ($1)"],
      [/🏆 Guardar Resultado \(([^)]+)\) y Avanzar en el Campeonato/g, "🏆 Save Result ($1) & Advance"],
      [/⚽ Titulares por Puesto \((\d+)\/11\)/g, "⚽ Starters by Position ($1/11)"],
      [/Faltan (\d+) puesto\(s\)/g, "$1 spot(s) remaining"],
      [/🪑 Suplentes \((\d+)\)/g, "🪑 Bench ($1)"],
      [/(\d+) reales/g, "$1 real"],
      [/\+ (\d+) ficticios/g, "+ $1 generated"],
      [/(\d+) activos/g, "$1 active"],
      [/⬅️ Arco propio/g, "⬅️ Own goal"],
      [/Ataque ➡️/g, "Attack ➡️"],
      [/📋 Cambios realizados por ([^(]+)\(([^)]+)\):/g, "📋 Substitutions made by $1($2):"],
      [/⛔ ([^y]+) ya agotó sus (\d+) cambios\./g, "⛔ $1 has used all $2 substitutions."],
      [/Plantel: (\d+) real/g, "Squad: $1 real"],
      [/Tocá o arrastrá jugadores en la cancha para definir exactamente dónde juega cada uno\./g, "Tap or drag players on the pitch to set exactly where each one plays."],
      [/✅ Cupo completo \((\d+) equipos listos para sortear\)\. Podés cambiar cualquiera haciendo clic\./g, "✅ Roster full ($1 teams ready to draw). Click any club to swap."],
      [/Elegí (\d+) rival(?:es)? más o pulsá "Completar faltantes" \/ "Todos al azar" \(al iniciar también se completan automáticamente\)\./g, "Pick $1 more opponent(s) or click \"Fill remaining\" / \"Randomize all\"."],
      [/🏆 ¡(.+) sorteado!/g, "🏆 $1 draw complete!"],
      [/🏆 Ganó /g, "🏆 Winner: "],
      [/🏆 ¡GANÓ ([^!]+)!/g, "🏆 $1 WINS!"],
      [/Ganó /g, "Winner: "],
      [/¡Pitazo! Saca ([^.]+)\./g, "Whistle! $1 kicks off."],
      [/¡GOOOOL(.*?) de ([^!]+)! Anotó ([^.]+)\./g, "GOOOAL$1 for $2! Scored by $3."],
      [/⚽ ¡GOOOL DE ([^!]+)!/g, "⚽ GOAL FOR $1!"],
      [/⚽ ¡GOL de ([^!]+)!/g, "⚽ GOAL by $1!"],
      [/¡ROJA DIRECTA! ([^(]+)\(([^)]+)\) desplazó ([\d.]+) dedos([^.]*) sin pelota\./g, "STRAIGHT RED! $1($2) pushed rival $3 fingers$4 without touching ball."],
      [/Falta y Amarilla a ([^(]+)\(([^)]+)\) — ([\d.]+) dedos([^.]*) sin pelota\./g, "Foul & Yellow to $1($2) — $3 fingers$4 without ball."],
      [/Falta de ([^(]+)\(([^)]+)\) — golpeó a un rival contra la pelota sin tocarla\./g, "Foul by $1($2) — pushed a rival button into the ball without touching it."],
      [/empujó al rival contra la pelota \(debe tocarla el ejecutante\)\./g, "pushed rival into the ball (the shooter must touch the ball)."],
      [/desplazó ([\d.]+) dedos/g, "pushed rival $1 fingers"],
      [/ hasta la banda/g, " to the touchline"],
      [/bloqueado \(sacó lateral\)/g, "locked (took throw-in)"],
      [/ÚLTIMA JUGADA \(termina con Gol o Saque de Arco\)/g, "FINAL PLAY (ends on Goal or Goal Kick)"],
      [/Alargue (\S+) cumplido/g, "Extra time $1 elapsed"],
      [/cumplidos —/g, "elapsed —"],
      [/⏱️ ¡ALARGUE \(([^)]+)\)!/g, "⏱️ EXTRA TIME ($1)!"],
      [/\(de Penal\)/g, "(Penalty)"],
      [/\(Tras Alargue\)/g, "(After Extra Time)"],
      [/Salió de la cancha y volvió contra la banda de salida:/g, "Exited pitch and returned to touchline:"],
      [/✅ Club "([^"]+)" guardado y listo para jugar\./g, "✅ Club \"$1\" saved and ready to play."],
      [/🗑️ Club "([^"]+)" eliminado\./g, "🗑️ Club \"$1\" deleted."],
      [/⭐ 11 inicial y posiciones de (.+) guardados como predeterminados/g, "⭐ Starting 11 & positions for $1 saved as default"],
      [/✅ 11 inicial y posiciones de (.+) aplicados para este partido/g, "✅ Starting 11 & positions for $1 applied for this match"],
    ],
  };

  function detectInitialLang() {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (saved && DICT[saved]) return saved;
    } catch (_) {}
    const nav = String(navigator.language || "es").toLowerCase();
    if (nav.startsWith("pt")) return "pt";
    if (nav.startsWith("en")) return "en";
    return "es";
  }

  let currentLang = detectInitialLang();
  let observer = null;
  let isApplying = false;

  function t(key) {
    const pack = DICT[currentLang] || DICT.es;
    return pack[key] !== undefined ? pack[key] : (DICT.es[key] || key);
  }

  function tr(rawStr) {
    if (typeof rawStr !== "string" || !rawStr) return rawStr;
    if (currentLang === "es") return rawStr;
    const trimmed = rawStr.trim();
    if (!trimmed) return rawStr;

    const lead = rawStr.slice(0, rawStr.indexOf(trimmed));
    const trail = rawStr.slice(rawStr.indexOf(trimmed) + trimmed.length);

    const exact = EXACT_MAP[trimmed];
    if (exact && exact[currentLang] !== undefined) {
      return lead + exact[currentLang] + trail;
    }

    let out = trimmed;
    const rules = REGEX_RULES[currentLang];
    if (rules) {
      for (let i = 0; i < rules.length; i++) {
        out = out.replace(rules[i][0], rules[i][1]);
      }
    }
    return lead + out + trail;
  }

  function shouldSkipElement(el, skipDataI18n) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName;
    if (tag === "SCRIPT" || tag === "STYLE" || tag === "TEXTAREA" || tag === "CODE") return true;
    if (skipDataI18n && el.hasAttribute && el.hasAttribute("data-i18n")) return true;
    if (el.id === "langSelect") return true;
    return false;
  }

  function translateTextNode(node, skipDataI18n) {
    if (!node || node.nodeType !== 3) return;
    const parent = node.parentElement;
    if (parent && shouldSkipElement(parent, skipDataI18n)) return;
    const cur = node.nodeValue;
    if (!cur || !cur.trim()) return;

    // Si el texto fue modificado por el código JS del juego, actualizar el texto canónico en español
    if (node._i18nOrig === undefined || (node._i18nOut !== undefined && cur !== node._i18nOut)) {
      node._i18nOrig = cur;
    }

    const desired = currentLang === "es" ? node._i18nOrig : tr(node._i18nOrig);
    node._i18nOut = desired;
    if (cur !== desired) {
      node.nodeValue = desired;
    }
  }

  function translateElementAttrs(el, skipDataI18n) {
    if (!el || el.nodeType !== 1 || shouldSkipElement(el, skipDataI18n)) return;
    if (el.hasAttribute("title")) {
      const cur = el.getAttribute("title");
      if (el._i18nTitleOrig === undefined || (el._i18nTitleOut !== undefined && cur !== el._i18nTitleOut)) {
        el._i18nTitleOrig = cur;
      }
      const desired = currentLang === "es" ? el._i18nTitleOrig : tr(el._i18nTitleOrig);
      el._i18nTitleOut = desired;
      if (cur !== desired) el.setAttribute("title", desired);
    }
  }

  function translateSubtree(root, skipDataI18n) {
    if (!root) return;
    isApplying = true;
    try {
      if (root.nodeType === 3) {
        translateTextNode(root, skipDataI18n);
        return;
      }
      if (root.nodeType === 1) {
        if (shouldSkipElement(root, skipDataI18n)) return;
        translateElementAttrs(root, skipDataI18n);
      }
      const walker = document.createTreeWalker(
        root,
        NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
        {
          acceptNode: (n) => {
            if (n.nodeType === 1 && shouldSkipElement(n, skipDataI18n)) return NodeFilter.FILTER_REJECT;
            return NodeFilter.FILTER_ACCEPT;
          },
        }
      );
      let n;
      while ((n = walker.nextNode())) {
        if (n.nodeType === 3) translateTextNode(n, skipDataI18n);
        else if (n.nodeType === 1) translateElementAttrs(n, skipDataI18n);
      }
    } finally {
      isApplying = false;
    }
  }

  function ensureObserver() {
    if (observer || typeof MutationObserver === "undefined" || !document.body) return;
    observer = new MutationObserver((mutations) => {
      if (isApplying || currentLang === "es") return;
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        if (m.type === "characterData") {
          isApplying = true;
          try {
            // En mutaciones dinámicas hechas por el juego, traducir incluso si el elemento tenía data-i18n
            translateTextNode(m.target, false);
          } finally {
            isApplying = false;
          }
        } else if (m.type === "childList" && m.addedNodes && m.addedNodes.length > 0) {
          for (let j = 0; j < m.addedNodes.length; j++) {
            translateSubtree(m.addedNodes[j], false);
          }
        }
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }

  function applyTranslations() {
    document.documentElement.lang = currentLang;
    isApplying = true;
    try {
      document.querySelectorAll("[data-i18n]").forEach((el) => {
        const key = el.getAttribute("data-i18n");
        if (key) el.textContent = t(key);
      });
      document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
        const key = el.getAttribute("data-i18n-placeholder");
        if (key) el.setAttribute("placeholder", t(key));
      });
      const sel = document.getElementById("langSelect");
      if (sel && sel.value !== currentLang) sel.value = currentLang;
      if (window.BotonSound && typeof window.BotonSound.syncLabels === "function") {
        window.BotonSound.syncLabels();
      }
    } finally {
      isApplying = false;
    }
    if (document.body) {
      translateSubtree(document.body, true);
      ensureObserver();
    }
  }

  function setLang(lang) {
    if (!DICT[lang]) return;
    currentLang = lang;
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch (_) {}
    applyTranslations();
  }

  window.BotonI18n = {
    t,
    tr,
    setLang,
    getLang: () => currentLang,
    applyTranslations,
  };

  document.addEventListener("DOMContentLoaded", applyTranslations);
})();
