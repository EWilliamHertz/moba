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

`https://glimmermoba.web.app` serves the same build as the public site.

### Deploy

```sh
npm run deploy:firebase                       # hosting and rules
npm run deploy:firebase -- --only hosting     # hosting only
npm run deploy:firebase -- --only firestore:rules
```

`scripts/firebase-deploy.mjs` reads the service account JSON from the
`FIREBASE_TOKEN` project secret and calls the Hosting and Firestore Rules APIs
directly. It writes no key file.

Do not use `firebase deploy` here. The CLI reads `FIREBASE_TOKEN` as a
`firebase login:ci` refresh token. A service account key in that variable gives
`HTTP Error: 401, invalid authentication credentials`. The CLI needs a key file
path in `GOOGLE_APPLICATION_CREDENTIALS` instead, and this project keeps no key
files.

### Check after a deploy

```sh
curl -s https://glimmermoba.web.app/ | grep -o 'index-[A-Za-z0-9_-]*\.js'
grep -o 'index-[A-Za-z0-9_-]*\.js' dist/index.html
```

Both hashes must match.
