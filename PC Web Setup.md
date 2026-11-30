# PC Web Setup (for the repo owner)

The branch `pc-web` is a PC web app of Colonist Custom: the game server runs inside the host's browser tab, friends join with an invite code (WebRTC), nothing to host or pay for. It includes every DLC (Tidebound, Bulwark, and the rest). It is separate from `main` and from the phone PWA on `mobile-port`; nothing on those branches changes.

It only needs GitHub Pages turned on once. This takes about two minutes and needs admin access to the repo.

## One-time setup

1. Open **Settings > Pages**. Under **Build and deployment**, set **Source** to **GitHub Actions**. (A private repo on a free account cannot use Pages: the repo must be public.)
2. Open **Settings > Environments > github-pages**. Under **Deployment branches and tags**, add a rule for the branch `pc-web`. (If it already says "No restriction", skip this.)
3. Open the **Actions** tab, pick **Deploy PC web app (serverless invite codes) to GitHub Pages**, click **Run workflow**, choose branch `pc-web`. Every later push to `pc-web` deploys by itself.
4. When the run is green, the site is at `https://<owner>.github.io/colonist-custom-catan/` (for this repo: `damainzane.github.io/colonist-custom-catan`). It is not the same address as the phone PWA (`mishter-cuh-tan`), so that one keeps working as before.

## Using it

- Open the site in Chrome or Edge. The install icon at the right end of the address bar adds it as an app.
- Host: type a name, **Create game**, then the link icon on the left copies an invite link; the code is also in the toast. Friends open the link or type the code in the invite box and press **Join game**.
- The host's tab runs the game: if the host closes it, the game ends for everyone.

## If the workflow fails

- Tests step times out (the map generation tests run near the 5 s limit on slow machines): re-run once. If it keeps failing, delete the `npx vitest run` line in `.github/workflows/deploy-pc-web.yml`.
- "Branch is not allowed to deploy to github-pages": step 2 was missed.
- Players cannot connect to each other across the internet: some networks block WebRTC. Two players on the same computer connect without it.

## Not yet verified (as of 2026-11-30)

The service worker and the install prompt, WebRTC between two different computers, and a full Bulwark game in this build. Checked: typecheck, tests, and a host tab plus a second tab joining by invite code on one machine.
