# Evolution Lab

An interactive web application for exploring **evolution, natural selection, predator-prey dynamics, and speciation** in real time. Powered by a deterministic, headless TypeScript simulation engine paired with a dark-microscopy 2D Canvas renderer, live scientific telemetry, and curated guided experiments.

---

## Features

### Real-Time Sandbox (`/sandbox`)
- **Procedural Organic Renderer:** Translucent cell membranes breathing with velocity and metabolism, genetically mapped body size and flagella speed, herbivore vs. carnivore morphology, climate tinting, vision cones, neural focus vectors, motion trails, and high-DPI (`devicePixelRatio`) pan & zoom.
- **Interactive World Controls:** Play/Pause, single-tick step, speed multipliers (`0.5×` – `10×`), reproducible seed input, mutation rate & strength multipliers, temperature & food abundance controls, plus one-click **Famine**, **Heat Wave**, **Ice Age**, and **Barrier Wall** triggers.
- **Direct Canvas Tools:** Inspect creatures, drop food clusters, or paint and erase obstacle walls directly on the arena.
- **Keyboard Shortcuts:** `Space` (Play/Pause), `.` (Step), `1–4` (Inspect / Drop Food / Paint Wall / Erase Wall), `]` (Toggle Controls Drawer), `A` (Toggle Analytics Panel), `Esc` (Clear selection / return to Inspect).

### Scientific Analytics & Creature Inspector
- **Population Dynamics Chart:** Responsive real-time SVG plot tracking Herbivores, Carnivores, and Food with disaster event markers and an interactive pointer crosshair.
- **Trait Distribution Histograms:** Live mean ± standard deviation and binned histograms for **Speed**, **Size**, **Vision Range**, and **Energy Efficiency**.
- **Phylogenetic Clade Explorer:** Ancestral root seeding with `Alive`, `Major`, and `All` lineage filters, canvas clade spotlighting, and an **Expand** modal with a ranked **Living Lineages** sidebar.
- **Creature Brain & Genome Inspector:** Inspect any organism's generation, age, energy reserve, offspring count, exact traits, **live `8 → 8 → 3` neural network diagram** with excitatory/inhibitory synaptic weights and activations, and a **Follow Camera** toggle.
- **Data Export:** One-click **CSV** and **JSON** export of sampled telemetry snapshots.

### Interactive Experiment Lab (`/lab`)
1. **Metabolic Trade-Offs (Speed vs. Efficiency):** Observe how food scarcity favors slow, energy-efficient organisms while abundance selects for speed.
2. **Predator-Prey Cycles (Lotka-Volterra):** Track coupled population oscillations and co-evolution of vision and speed.
3. **Allopatric Speciation (Geographic Isolation):** Splits an isolated arena with a central barrier wall and opposing spatial temperature/food gradients (`Hot / Scarce` west vs. `Cool / Rich` east) to drive divergent clades.
4. **Controlled A/B Trial:** Runs two synchronized, same-seed simulations side-by-side (Mutation `0.5× vs 3.5×` or Climate `0.50 vs 0.90`) with an interactive comparative delta chart (`AbDeltaChart`) and automated hypothesis check.
- Includes real-time evolutionary milestones, constrained experiment variables, extinction recovery overlays, and **Open in Full Sandbox** to transfer any live experiment snapshot directly into `/sandbox`.

---

## Tech Stack

- **UI & Routing:** React 19, TypeScript, React Router v7, Tailwind CSS v4
- **Build Tooling:** Vite 8
- **Testing:** Vitest 5
- **Simulation Core (`src/engine/`):** 100% framework-free TypeScript (zero React or DOM dependencies) featuring a seeded Mulberry32 PRNG, `SpatialHashGrid`, Structure-of-Arrays (SoA) typed pools, feed-forward `tanh` neural networks, metabolic/thermal energy trade-offs, and bounded clade lineage tracking.

---

## Getting Started

### Download (Windows `.exe`)
Download the standalone portable executable (`EvolutionLab-*-portable.exe`) from [GitHub Releases](https://github.com/tcan05/EvolutionLab/releases/latest) — no Node.js, npm, or browser setup required. Just double-click to run. *(Because the binary is unsigned, Windows SmartScreen may show "Windows protected your PC" on first launch; click **More info** → **Run anyway**.)*

### Prerequisites
- Node.js 22.12+ (Node 24 LTS recommended; see `.nvmrc`) and `npm`
- Dependencies are declared in `package.json` and locked in `package-lock.json`

### Installation & Development
```bash
npm ci
npm run dev
```
Open `http://localhost:5173` in your browser (`/` redirects to `/sandbox`; switch between **Sandbox** and **Experiment Lab** from the top bar).

### Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the Vite development server on port `5173` |
| `npm run build` | Type-check (`tsc -b`) and build the production bundle into `dist/` |
| `npm run preview` | Preview the production `dist/` build locally |
| `npm test` | Run all Vitest unit and architecture tests once |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run typecheck` | Run strict TypeScript type-checking (`tsc -b --noEmit`) |
| `npm run build:exe` | Build the production bundle and package a standalone Windows portable `.exe` into `release/` |

---

## Project Structure

```text
Evolution Lab/
├── .github/
│   └── workflows/
│       ├── ci.yml            # Typecheck, test, and build CI pipeline
│       └── release.yml       # Windows portable .exe build & GitHub Release workflow
├── electron/
│   └── main.cjs              # Electron desktop shell entry point
├── src/
│   ├── engine/               # Headless deterministic simulation engine (zero DOM/React)
│   ├── sandbox/              # 2D Canvas organic renderer, camera, trails, handoff, export
│   ├── lab/                  # Curated experiment scenarios & dual-engine A/B controller
│   ├── components/           # UI controls, telemetry charts, phylogeny explorer, inspector
│   └── pages/                # Route views (/sandbox, /lab)
├── .nvmrc                    # Recommended Node.js version (24 LTS)
├── index.html
├── package.json              # Scripts & dependency manifest
├── package-lock.json         # Exact dependency lockfile
├── vite.config.ts
└── vitest.config.ts
```

---

## Deployment

EvoLab compiles to a 100% static client-side bundle (`dist/`) with no backend required:
- **Build command:** `npm run build`
- **Output directory:** `dist`
- **Routing note:** Configure your static host (Vercel, Cloudflare Pages, Netlify, GitHub Pages) to rewrite unknown paths to `/index.html` so direct navigation to `/sandbox` and `/lab` works cleanly.
