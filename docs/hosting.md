# Public build

The game is on a public URL that needs no sign-in:

- Preview: <https://glimmerfall-arena-kb5vcr-preview.freebuff.site>
- Site id: `1f5c1f4e-77c1-4c4f-9a1e-2c6e9d0b7a41`
- Worker: `scripts/site-worker.mjs`, which serves `dist/` through `env.ASSETS`.
- Manifest: `site.manifest.json`.

The Freebuff dev-server preview is private to the project owner. This site is
the public copy.

## Deploy again

```sh
npm run build
cp -r /tmp/glimmermoba-build/dist ./dist   # the build mirror writes there
```

Then deploy `site.manifest.json` to the preview environment of the site above,
and publish it.

## Firebase hosting

`firebase deploy --only hosting,firestore:rules` for `glimmermoba.web.app`
still needs a current `FIREBASE_TOKEN`. The token in the project secrets is
rejected with HTTP 401, so that host still serves the older build.
