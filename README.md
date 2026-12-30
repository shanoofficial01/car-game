# TURBO ARCADE

Browser-based, real-time multiplayer retro-arcade game suite built with **Vite**, **TypeScript**, **HTML5 Canvas**, and **Web Audio API**, ready to deploy as a static site on **GitHub Pages**.

## Game Modes

1. **Retro Car Race (`src/games/car-race`)**
   - **Vehicles:** `APEX GT-90` (Supra-inspired coupe), `BAVARIA E30` (classic sports sedan), `STRATOS V12` (vintage wedge supercar)
   - **Tracks:** Coastal Highway, Neon City Circuit, Desert Canyon, Mountain Touge
   - **Mechanics:** Multi-lap racing, drift-charging boost meter, nitro burst, slipstream drafting, car-to-car & barrier collisions, sequential checkpoint validation, live minimap & leaderboard.

2. **Jet Race Combat Racing (`src/games/jet-race`)**
   - **Jets:** `F-89 FALCON`, `SU-99 PHANTOM`, `YF-23 VANGUARD`
   - **Biomes:** Sunset Archipelago, Storm Valley (lightning flashes), Orbital Canyon
   - **Mechanics:** High-speed sky rings, rapid autocannon, target-lock homing missiles with EMP slow/stun, evasive barrel-roll shield (breaks locks), ammo/boost/repair pickups, smoke trails on low HP, respawn recovery, and scrolling hit/kill-feed.

3. **UFC / Boxing Fight (`src/games/ufc-fight`)**
   - **Fighters:** `IRON MIKE` (short-range pressure brawler, explosive hooks/uppercuts, peek-a-boo dodge) & `THE GREATEST` (long reach, snapping jabs, fluid footwork, lethal counter-punch bonus)
   - **Arenas:** Vegas Octagon & Midnight Boxing Ring
   - **Mechanics:** 1v1 fighting (with live spectator & winner-stays tournament rotation for 3+ players), light/heavy strikes, **Double Punch (1-2 combo)**, **Roundhouse Kick**, **Dive / Flying Lunge**, block & timed parry, dodge i-frames, stamina & exhaustion, knockdowns, referee counts, KO/TKO bell, and Judges' Decision scorecards.

## Controls

| Mode | Move / Steer | Action 1 (`J`/`Z`) | Action 2 (`K`/`X`/`Shift`) | Action 3 (`L`/`C`) | Boost / Dodge (`Space`) | Extra Combat Keys |
| --- | --- | --- | --- | --- | --- | --- |
| **Car Race** | `WASD` / Arrows | Nitro | Drift (charges boost) | Brake / Reverse | Nitro Boost | — |
| **Jet Race** | `WASD` / Arrows | Autocannon | Homing Missile | Barrel-Roll Shield | Afterburner | — |
| **UFC Fight** | `A`/`D` or `←`/`→` | Light Jab | Heavy Hook / Uppercut | Block (tap = Parry) | Dodge / Slip (`S` too) | `U`/`Q` Kick · `I`/`R` Double Punch · `O`/`F` Dive |

Multi-touch on-screen controls (with thumb-slide steering and dedicated `KICK`, `2× HIT`, and `DIVE` buttons in UFC Fight) are automatically enabled on mobile/coarse-pointer screens and can be toggled from the top HUD bar at any time.

## Local Development

```bash
npm install
npm run dev
```

Open the printed local URL (typically `http://localhost:5173`).

### Commands

- `npm run dev` — start Vite dev server
- `npm run typecheck` — run strict TypeScript check (`tsc --noEmit`)
- `npm test` — run Vitest unit tests
- `npm run build` — typecheck and produce production static bundle in `dist/`
- `npm run preview` — preview production build locally

## Friend Mode & Networking

No manual server setup is required for online play:

1. **PeerJS WebRTC P2P (Default):** Works directly from GitHub Pages using public STUN servers (`stun.l.google.com:19302`) and WebRTC data channels. The host creates a private room with a 6-character code and shareable `?room=CODE` invite link. Start unlocks once at least 2 connected human players are in the room.
2. **Same-Browser Tabs (`local-tab`):** Uses `BroadcastChannel` so you can test multiplayer across two tabs in the same browser with zero internet or signaling latency. Select **Same-Browser Tabs** under *Network Transport* on the home screen.
3. **Optional WebSocket Relay (`relay/server.mjs`):** For strict corporate/symmetric NAT networks where direct P2P WebRTC is blocked, deploy the lightweight included relay server:

```bash
cd relay
npm install
PORT=8787 npm start
```

Then select **Custom WebSocket Relay** under *Network Transport* and enter your `ws://` or `wss://` relay URL.

## Deploying to GitHub Pages

The repository includes `.github/workflows/deploy.yml`, which automatically runs `npm test` and `npm run build` and publishes `./dist` using relative asset paths (`base: './'`).

1. Push your branch to `main` on GitHub.
2. In your GitHub repository, open **Settings → Pages**.
3. Under **Build and deployment → Source**, select **GitHub Actions**.
4. Trigger the workflow by pushing to `main` (or running **Deploy to GitHub Pages** manually from the **Actions** tab).

## Project Structure

```text
src/
  engine/       # Fixed-timestep loop, input manager, camera shake, particles, canvas helpers, Web Audio synth
  net/          # Protocol, transport adapters (PeerJS, WebSocket, BroadcastChannel), sync & RoomManager
  games/
    spline.ts   # Closed Catmull-Rom spline builder & self-intersection validator
    registry.ts # Game mode metadata & engine factory
    car-race/   # Retro Car Race roster, 4 tracks, physics engine, renderer
    jet-race/   # Jet Race roster, 3 sky biomes, combat engine, renderer
    ufc-fight/  # Heavyweight roster, octagon/ring arenas, fight engine, renderer
  ui/           # Home, Lobby, TouchControls, MatchOverlay views
  types/        # Shared core TypeScript interfaces
  __tests__/    # Vitest unit test suites
relay/          # Optional standalone WebSocket room relay server
```
