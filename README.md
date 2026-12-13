# Blind Drivers · 13 Neurons on Unseen Circuits

An interactive 4-page **Hour of AI Explorable Explanation** (~30 minutes, 14+ interactive micro-explorables & full labs) built for a **3-person team** with Vite, Tailwind CSS, HTML5 Canvas, procedural Web Audio API, and dependency-free Vanilla JavaScript.

---

## 4-Page Structure & Interactive Explorables

| Page | Modules | Interactive Experiences |
| :--- | :--- | :--- |
| **01 · Single Car** | `src/pages/page1_single.js`<br>`src/explorables/heroDodge.js`<br>`src/explorables/blindSpotScrub.js`<br>`src/explorables/cornerMicroscope.js` | **1.0 Hero Obstacle Dodge:** Click/drag orange cones directly in front of a live 13-neuron blind car.<br>**1.1 Blindfold Drive:** Manual driving on 4,000px circuits with sonar radar rings & optional Web Audio sonar pings.<br>**1.2 Inline Scrubbed Numbers:** Drag `65°` and `185px` inside the prose to watch the blind-spot wedge expand live.<br>**1.3 4x Corner Microscope & Policy Field:** Drag the car around a zoomed 90° hairpin and watch the entire vector steering decision field bend live as you edit neuron weights.<br>**1.4 Solo (1+1) Hill-Climber:** Train one car against its green dashed ghost path. |
| **02 · The Swarm** | `src/pages/page2_swarm.js`<br>`src/explorables/mutationWind.js` | **2.1 Full 60-Car Swarm Arena:** Live Sensor Fan Angle updates, crash sparks, 4-sector conquest bar, click-any-car brain inspector, & **Evolution Filmstrip (Onion-Skin milestone overlays)**.<br>**2.2 Mutation Wind:** One slider blows Gaussian noise across 25 offspring trajectories around a sharp S-bend simultaneously.<br>**2.3 Controlled A/B Evolution Comparator** & **2.4 Gen 0 vs. Champion 50-Parameter DNA Matrix**. |
| **03 · The Race** | `src/pages/page3_race.js`<br>`src/explorables/turn1Poll.js` | **3.0 "Who Survives Turn 1?" Prediction Poll:** Predict before firing a 4-second zoomed Turn 1 overfitting micro-race.<br>**3.1 5-Car Unseen Grand Prix:** Race independent Champions, Oval Specialist, Reflex baseline, your saved brain, or join with WASD across 4 unseen GP tracks, a procedural generator, and a validated Draw-Your-Own Track Studio.<br>**3.2 Mid-Race Fault Injection & Gaussian Ray Noise**.<br>**3.3 Async 5-Circuit Championship Points Table**. |
| **04 · How It Works** | `src/pages/page4_howitworks.js` | **4.1** Draggable 2D Ray-Segment Intersection geometry lab.<br>**4.2** Single Neuron weighted sum & live `tanh(z)` curve explorer.<br>**4.3** Breed **real** `CHAMPION_DNA` × `ENDURANCE_DNA` / `OVAL_SPECIALIST_DNA`, watch the newborn child drive live, and **click any gene tile to flip its sign (`× -1`) mid-lap**! |

---

## Core Engine (`src/engine/`)

- `neuralNet.js` — `5 → 6 → 2` (13 neurons, 50 parameters) feedforward network, Box-Muller Gaussian mutation & sensor noise, readable synapse descriptor.
- `track.js` — Long `1120 × 680` Catmull-Rom circuits (0 self-intersections), `16×10` spatial grid accelerator, validated procedural generator & freehand stroke builder.
- `physics.js` — Spatial-grid 5-ray distance sensors, oriented-box collisions, speed trail recording, gate-0 lap timing & sector splits.
- `evolution.js` — `SingleCarTrainer` (1+1 ghost climber) & `EvolutionManager` (parallel swarm neuroevolution).
- `renderer.js` — Motorsport Canvas 2D renderer: F1 curvature-based red/cream apex kerbs, speed-heatmap trails, turning front wheels, brake lights, `SparkSystem` crash particles, sonar radar rings, onion-skin layers, 13-neuron diagram, & telemetry charts.
- `sound.js` — Opt-in procedural Web Audio API sound effects (Blindfold sonar ping, pentatonic milestone chimes, crash spark crackle, slider ticks). Zero audio files!
- `presets.js` — Independent real evolved 50-parameter DNA vectors (`CHAMPION_DNA`, `ENDURANCE_DNA`, `OVAL_SPECIALIST_DNA`).

---

## Run & Build

```bash
npm install
npm run dev     # Local dev server
npm run build   # Static production bundle in dist/
```

100% procedural Canvas, Tailwind CSS, and Web Audio API — zero AI-generated images or audio assets.
