# Build the player copy of the game

This makes the version of the game that goes online: the readable source stays in the repo, and only
the built copy is ever published. The build bundles all of `03-ape-gore-playground` into a handful of
files with short names, no comments and no readable structure, scrambles the strings, and copies the
models, textures, sounds and licences as they are.

```
npm install --prefix tools/build
npm run build --prefix tools/build
```

It writes `dist/` (git-ignored). Serve `dist/` as the site root. **Never serve the repo itself** — that is
the readable source.

What's scrambled, and what isn't:
- The JavaScript is bundled, minified, renamed and string-encrypted. It's very hard to read, but a browser
  game still has to send its code to each player, so a determined person could trace through it. This stops
  casual copying, not everything.
- The per-call scrambling tricks (control-flow flattening, dead-code injection) are left OFF on purpose, so
  the Quest's frame rate is not hit. The scramble cost is a one-time load cost.
- The assets (`.glb`, `.webp`, `.png`, sounds, fonts) are copied as they are. A browser downloads them to
  draw and play them, so they can always be pulled from the browser cache. There's no way to fully hide
  them in a web game.

## Hosting the built copy
- **Cloudflare Pages (free, works from a private repo):** connect the repo; build command
  `npm install --prefix tools/build && npm run build --prefix tools/build`, output directory `dist`.
- **GitHub Pages:** serving Pages from a private repo needs a paid plan, and Pages would serve the repo
  root (the readable source) unless a build step publishes `dist/` to the Pages branch instead.
