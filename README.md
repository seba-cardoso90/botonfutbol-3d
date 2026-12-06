# BotónFútbol 3D — Edición Standalone (PWA Offline)

Versión independiente, liviana (~4,6 MB), 100% offline y libre de marcas registradas del simulador de Fútbol de Botones.

## Qué incluye
- **36 clubes originales** con sus escudos, planteles reales y texturas físicas de botones (`data/clubs.json`), sin dependencia de `botonapp.db` ni servidor Python.
- **Editor de Clubes Personalizados (`🛠️ Mis Clubes`)**: cualquier jugador puede crear sus propios equipos con escudo e identidad y usarlos en Partidos Rápidos o Campeonatos.
- **Sonido procedural Web Audio (`sound.js`)**: clic de púa, silbato arbitral y festejo de gol (0 KB de archivos externos, con botón de silencio).
- **Tutorial integrado (`📖 Cómo Jugar`)** + aviso de orientación horizontal en celulares.
- **PWA instalable (`manifest.json` + `sw.js`)**: se puede instalar en Android, iPhone y PC desde el navegador y jugar sin internet.

## Cómo probarlo ahora mismo (gratis, en tu PC)
1. Hacé doble clic en `probar_local.bat` (o ejecutá `python -m http.server 8085` dentro de esta carpeta).
2. Abrí `http://localhost:8085`.

## Cómo publicarlo gratis para testers (costo $0)
- **Opción A — GitHub Pages (gratis):**
  1. Creá un repositorio nuevo en GitHub (ej. `botonfutbol-3d`).
  2. Subí el contenido de esta carpeta `BotonFutbol-Standalone/`.
  3. En *Settings → Pages*, activá despliegue desde la rama `main` (`/` root).
  4. Te dará un link HTTPS listo para compartir por WhatsApp y probar como PWA instalable en cualquier celular.
- **Opción B — Cloudflare Pages / Netlify Drop / itch.io (gratis):**
  - Arrastrá esta carpeta (o un `.zip` de su contenido) y queda publicada al instante con HTTPS.
