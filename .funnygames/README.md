# Mah static release adapter

Use Node 26 or newer and the committed npm lockfile:

```sh
npm ci
node --test .funnygames/build.test.mjs
GAME_RELEASE_ID="${GITHUB_SHA}-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}" \
GAME_BASE_PATH="/releases/${GITHUB_SHA}-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}/" \
node .funnygames/build.mjs
```

Both variables are required. The adapter validates a lowercase 40-character SHA,
positive run ID and attempt, and the exact paired base path before touching `dist`.
It compiles production source once with Angular's base href and deploy URL set to
that release directory. Upload only `dist` under the matching immutable prefix;
`index.html` is the entrypoint. Missing files should return 404. No router fallback,
backend, runtime configuration request, or service worker is needed.

The adapter scopes the web manifest and browser tile icon to this release, removes
Angular's prerender report, and includes the upstream MIT license, dependency
licenses, font license and font, icon, image, pattern, and tileset attribution.
Existing development, production and Tauri build commands remain unchanged.

Saves use the existing origin-wide `mah.*` localStorage keys and schema. Release
paths do not enter save keys; retain the same game origin between releases.
The normal production profile uses bundled tile art and local translations, fonts,
board definitions and backgrounds. Credit and project links remain user actions.

For browser verification on a fresh origin: skip the tutorial with
`button.tutorial-btn-skip`, choose `.overlay-newgame .preview`, request a hint with
`button:has(app-icon-hint)`, and activate the two
`app-board g.draw.hinted:not(.hidden)` elements with Enter. The visible tile count
falls by two. Reloading a second release on the same origin resumes that board.
