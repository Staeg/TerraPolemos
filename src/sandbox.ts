import { plural, ROSTER, UNITS } from './data/units.ts';
import { REASON_COLORS, Scene } from './render/scene.ts';
import { STRIDE, type Frame, type ToWorker } from './sim/protocol.ts';
import { lineUp, type SpawnUnit } from './sim/scenario.ts';
import { REASON_TEXT } from './sim/sim.ts';
import { DEFAULT_TUNING, type Tuning } from './sim/tuning.ts';
import { button, byId, el } from './ui/dom.ts';
import './ui/sandbox.css';

// Troops of each type, in the order of the roster; missing ones are 0.
const PRESETS: [string, [number[], number[]]][] = [
  ['2 to 1', [[96, 0, 0, 0, 0], [48, 0, 0, 0, 0]]],
  ['One of each', [[24, 3, 14, 6, 10], [24, 3, 14, 6, 10]]],
  ['Late game', [[120, 15, 70, 30, 50], [120, 15, 70, 30, 50]]],
  ['Trolls v soldiers', [[0, 6, 0, 0, 0], [48, 0, 0, 0, 0]]],
  ['Riders v archers', [[24, 0, 0, 0, 20], [48, 0, 28, 0, 0]]],
  ['Whole roster', [ROSTER.map((u) => u.squadSize), ROSTER.map((u) => u.squadSize)]],
  ['Necromancers', [[72, 0, 0, 0, 0, 15], [96]]],
  ['Air battle', [[0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 32], [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 18]]],
  ['Divebomb', [[0, 0, 0, 0, 0, 0, 0, 14, 0, 0, 0, 12], [72]]],
  ['Titan v archers', [[24, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], [24, 0, 28]]],
  ['Even 1,000', [[600, 15, 200, 60, 120], [600, 15, 200, 60, 120]]],
];
const SLIDERS: [keyof Tuning, string, string, number, number, number][] = [
  ['slowdown', 'Engagement slowdown', 'Movement lost per enemy within 1m. 1 = 17% for soldiers, 4% for trolls.', 0, 2, 0.05],
  ['boldness', 'Boldness', 'Extra engaged enemies everyone accepts.', -2, 4, 0.5],
  ['aggression', 'Aggression', 'Pull towards enemies.', 0, 3, 0.1],
  ['foresight', 'Foresight', 'Backing away early when badly outnumbered nearby.', 0, 8, 0.25],
  ['crowdFear', 'Fear of crowds', 'Dislike of more engaged enemies than accepted.', 0, 4, 0.1],
  ['surroundFear', 'Fear of being surrounded', 'Dislike of losing an escape route.', 0, 15, 0.5],
  ['flanking', 'Flanking', 'Pull towards enemies’ sides and backs.', 0, 3, 0.1],
  ['spacing', 'Ally spacing', 'Dislike of standing close to allies.', 0, 3, 0.1],
  ['makeRoom', 'Making room', 'Stepping aside for a retreating ally.', 0, 4, 0.1],
  ['congestion', 'Going around', 'How strongly a crowded front sends others around it.', 0, 6, 0.25],
  ['commitment', 'Commitment', 'Seconds a unit favours its last choice.', 0, 2, 0.1],
];

const $ = byId;
const canvas = $('view') as HTMLCanvasElement;
const panel = $('panel');
const scene = new Scene(canvas);
const worker = new Worker(new URL('./sim/worker.ts', import.meta.url), { type: 'module' });
const send = (m: ToWorker) => worker.postMessage(m);

scene.setInsets(300, 0);
scene.view(75);
let armies: [number[], number[]] = structuredClone(PRESETS[0][1]);
let seed = 1;
let tuning: Tuning = { ...DEFAULT_TUNING };
let speed = 1;
let battle = 0;
let latest: Frame | null = null;
let units: SpawnUnit[] = [];

function start(): void {
  units = [...lineUp(0, armies[0]), ...lineUp(1, armies[1])];
  latest = null;
  scene.show(units);
  send({ kind: 'start', battle: ++battle, units, seed, tuning });
}

// --- Panel ---------------------------------------------------------------
const speeds = [0, 0.25, 1, 2, 4].map((v) => {
  const b = button(v === 0 ? 'Pause' : `${v}x`, () => setSpeed(v));
  return [v, b] as const;
});
function setSpeed(v: number): void {
  speed = v;
  send({ kind: 'speed', value: v });
  for (const [s, b] of speeds) b.setAttribute('aria-pressed', String(s === v));
}

const armyInputs = ROSTER.map((def, type) => [0, 1].map((team) => {
  const input = el('input', { type: 'number', min: '0', max: '1000' });
  input.setAttribute('aria-label', `${team ? 'Red' : 'Blue'} ${plural(def).toLowerCase()}`);
  input.onchange = () => {
    armies[team][type] = Math.min(Number(input.max), Math.max(0, Math.round(Number(input.value) || 0)));
    start();
    showArmies();
  };
  return input;
}));
function showArmies(): void {
  armyInputs.forEach((pair, type) => pair.forEach((input, team) => { input.value = String(armies[team][type] ?? 0); }));
}

const seedText = el('span', { className: 'muted' });
function restart(newSeed: number): void {
  seed = newSeed;
  seedText.textContent = `Seed ${seed}`;
  start();
}

const tuningBox = el('div');
function showTuning(): void {
  tuningBox.replaceChildren(...SLIDERS.map(([key, label, hint, min, max, step]) => {
    const out = el('output', { textContent: String(tuning[key]) });
    const input = el('input', { type: 'range', min: String(min), max: String(max), step: String(step) });
    input.value = String(tuning[key]);
    input.setAttribute('aria-label', label);
    input.oninput = () => {
      tuning = { ...tuning, [key]: Number(input.value) };
      out.textContent = input.value;
      send({ kind: 'tuning', value: tuning });
    };
    return el('div', { className: 'field', title: hint }, el('span', { textContent: label }), out, input);
  }));
}

const legendCounts = REASON_TEXT.map(() => el('span', { className: 'muted' }));
const legend = el('ul', { className: 'legend', hidden: true }, ...REASON_TEXT.map((text, k) => {
  const dot = el('i');
  dot.style.background = `#${REASON_COLORS[k].toString(16).padStart(6, '0')}`;
  return el('li', {}, dot, text, legendCounts[k]);
}));
const colorToggle = button('Colour by behaviour', () => {
  scene.colorByReason = !scene.colorByReason;
  colorToggle.setAttribute('aria-pressed', String(scene.colorByReason));
  legend.hidden = !scene.colorByReason;
});

panel.append(
  el('h2', { textContent: 'Battle' }),
  el('div', { className: 'row' }, ...PRESETS.map(([name, value]) => button(name, () => {
    armies = structuredClone(value);
    showArmies();
    start();
  }))),
  el('div', { className: 'army' }, el('span'), el('span', { className: 'blue', textContent: 'Blue' }), el('span', { className: 'red', textContent: 'Red' })),
  ...ROSTER.map((def, type) => el('div', { className: 'army' }, plural(def), ...armyInputs[type])),
  el('div', { className: 'row' }, button('Replay', () => restart(seed)), button('New seed', () => restart(seed + 1)), seedText),
  el('h2', { textContent: 'Time' }),
  el('div', { className: 'row' }, ...speeds.map(([, b]) => b), button('Step', () => { setSpeed(0); send({ kind: 'step' }); })),
  el('h2', { textContent: 'Behaviour' }),
  el('div', { className: 'row' }, colorToggle),
  legend,
  el('h2', { textContent: 'Tuning (applies live)' }),
  tuningBox,
  button('Reset tuning', () => { tuning = { ...DEFAULT_TUNING }; showTuning(); send({ kind: 'tuning', value: tuning }); }),
  el('p', { className: 'muted', textContent: 'Drag to pan, right-drag to rotate, scroll to zoom. Click a unit to see its reasoning.' }),
);

// --- Picking -------------------------------------------------------------
let downX = 0, downY = 0;
canvas.addEventListener('pointerdown', (e) => { downX = e.clientX; downY = e.clientY; });
canvas.addEventListener('pointerup', (e) => {
  if (e.button !== 0 || Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
  scene.selected = scene.pick(e.clientX, e.clientY);
  send({ kind: 'select', id: scene.selected });
});

// --- Updates -------------------------------------------------------------
function show(frame: Frame): void {
  const result = frame.winner === null ? '' : frame.winner === -1 ? 'Draw' : `${frame.winner ? 'Red' : 'Blue'} wins`;
  $('score').replaceChildren(
    el('b', { className: 'blue', textContent: String(frame.living[0]) }), ' v ',
    el('b', { className: 'red', textContent: String(frame.living[1]) }),
    el('span', { className: 'muted', textContent: `  ${(frame.tick / 20).toFixed(0)}s  ${frame.tickMs.toFixed(1)}ms per tick  ${fps} fps  ` }),
    el('strong', { textContent: result }),
  );
  if (scene.colorByReason) {
    const counts = REASON_TEXT.map(() => 0);
    for (let i = 0; i * STRIDE < frame.units.length; i++) if (frame.units[i * STRIDE + 4] > 0) counts[frame.units[i * STRIDE + 5]]++;
    counts.forEach((c, k) => { legendCounts[k].textContent = String(c); });
  }
  const s = frame.inspection;
  $('inspector').hidden = !s;
  scene.target = s?.alive ? s.target : -1;
  if (!s) return;
  const def = UNITS[s.type];
  const fact = (k: string, v: string) => [el('dt', { textContent: k }), el('dd', { textContent: v })];
  $('inspector').replaceChildren(
    el('h3', { className: s.team ? 'red' : 'blue', textContent: `${def.name} ${s.id}` }),
    el('p', {}, el('strong', { textContent: s.alive ? REASON_TEXT[s.reason] : 'Dead' })),
    el('p', { className: 'muted', textContent: def.temperament }),
    el('dl', {}, ...fact('Health', `${Math.ceil(s.hp)} / ${s.maxHp}`),
      ...fact('Engaged enemies', `${s.engaged} (accepts ${s.tolerance.toFixed(0)})`),
      ...fact('Movement speed', `${Math.round(s.speedFraction * 100)}%`)),
  );
}

worker.onmessage = (e: MessageEvent<Frame>) => {
  if (e.data.battle !== battle) return;
  scene.push(e.data);
  latest = e.data;
};

let frames = 0, fps = 0, fpsSince = performance.now(), shown: Frame | null = null;
function loop(): void {
  requestAnimationFrame(loop);
  scene.render();
  frames++;
  const now = performance.now();
  if (now - fpsSince > 1000) { fps = Math.round((frames * 1000) / (now - fpsSince)); frames = 0; fpsSince = now; }
  if (latest && latest !== shown) { shown = latest; show(latest); }
}

showArmies();
showTuning();
setSpeed(speed);
restart(seed);
loop();
