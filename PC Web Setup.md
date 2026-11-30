# PC Web Setup (for the repo owner)

The branch `pc-web` is a PC web app of Colonist Custom: the game server runs inside the host's browser tab, friends join with an invite code (WebRTC), nothing to host or pay for. It includes every DLC (Tidebound, Bulwark, and the rest).

Because `colonist-custom-catan` and `mishter-cuh-tan` are the same GitHub repository, **both** GitHub Pages workflows (`deploy-pages.yml` on `mobile-port` and `deploy-pc-web.yml` on `pc-web`) assemble and publish both apps side by side so neither overwrites the other:

- **Phone & iOS PWA (`mobile-port`):** `https://damainzane.github.io/mishter-cuh-tan/`
- **PC web app (`pc-web`):** `https://damainzane.github.io/mishter-cuh-tan/pc/`

## One-time setup

1. Open **Settings > Pages**. Under **Build and deployment**, make sure **Source** is set to **GitHub Actions**. (A private repo on a free account cannot use Pages: the repo must be public.)
2. Open **Settings > Environments > github-pages**. Under **Deployment branches and tags**, make sure both `mobile-port` and `pc-web` are allowed to deploy. (If it already says "No restriction", skip this.)
3. Open the **Actions** tab, pick **Deploy PC web app (serverless invite codes) to GitHub Pages**, click **Run workflow**, choose branch `pc-web`. Every later push to `pc-web` or `mobile-port` rebuilds and deploys both `/` and `/pc/` together.
4. When the run is green:
   - PC web app: `https://damainzane.github.io/mishter-cuh-tan/pc/`
   - Phone / iOS PWA: `https://damainzane.github.io/mishter-cuh-tan/`

## Using it

- Open `https://damainzane.github.io/mishter-cuh-tan/pc/` in Chrome or Edge. The install icon at the right end of the address bar adds it as a standalone app (with its own PWA scope and cache separate from the phone PWA).
- Host: type a name, **Create game**, then the link icon on the left copies an invite link (`.../pc/?room=CODE`); the code is also in the toast. Friends open the link or type the code in the invite box and press **Join game**.
- The host's tab runs the game: if the host closes it, the game ends for everyone.

## If the workflow fails

- Tests step times out on a slow runner: the workflow passes `--testTimeout=15000`; re-run once if a map generation test still flakes.
- "Branch is not allowed to deploy to github-pages": step 2 was missed for `pc-web` (note: pushing to `mobile-port` also publishes both `/` and `/pc/`).
- Players cannot connect to each other across the internet: some networks block WebRTC. Two players on the same computer connect without it.

## Not yet verified (as of 2026-11-30)

The service worker and the install prompt on GitHub Pages, WebRTC between two different computers, and a full Bulwark game in this build. Checked: typecheck, full test suite, build, and local browser launch.
