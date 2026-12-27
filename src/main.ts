import type { AiReply, AiRequest } from './ai/worker.ts';
import type { Difficulty, Placement } from './ai/opponent.ts';
import { describe, STATUSES } from './data/abilities.ts';
import { plural, ROSTER, UNITS } from './data/units.ts';
import { hexAt } from './match/board.ts';
import { Match, muster, SQUAD_COST, START_HEALTH, type PlacedSquad, type RoundResult } from './match/match.ts';
import { Scene } from './render/scene.ts';
import type { Frame, ToWorker } from './sim/protocol.ts';
import { REASON_TEXT } from './sim/sim.ts';
import { button, byId, el } from './ui/dom.ts';
import { glossary } from './ui/glossary.ts';
import { portraits } from './ui/portraits.ts';
import './ui/game.css';

const canvas = byId('view') as HTMLCanvasElement;
const top = byId('top'), bottom = byId('bottom'), notice = byId('notice'), inspector = byId('inspector');
const dialog = byId('dialog') as HTMLDialogElement;
const scene = new Scene(canvas);
const pictures = portraits();
const simulation = new Worker(new URL('./sim/worker.ts', import.meta.url), { type: 'module' });
const thinker = new Worker(new URL('./ai/worker.ts', import.meta.url), { type: 'module' });
const send = (m: ToWorker) => simulation.postMessage(m);

type Phase = 'title' | 'placing' | 'waiting' | 'battle' | 'result';
let phase: Phase = 'title';
let match = new Match();
let difficulty: Difficulty = 'normal';
/** Troop type picked in the shop, or the squad being moved. */
let holding: { type: number; squad?: PlacedSquad } | null = null;
let aiRequest = 0;
let aiSquads: Placement[] | null = null;
let battle = 0;
let speed = 1;
let latest: Frame | null = null;
let shown: Frame | null = null;
let endedAt = 0;

// --- Phases --------------------------------------------------------------
function newMatch(level: Difficulty): void {
  difficulty = level;
  match = new Match();
  startPlacing();
  scene.view(viewDistance());
}

function startPlacing(): void {
  phase = 'placing';
  holding = null;
  inspector.hidden = true;
  if (dialog.open) dialog.close();
  // The AI decides from what it could see at the start of the round, never from what you do now.
  aiSquads = null;
  const request: AiRequest = {
    id: ++aiRequest, difficulty, count: Math.floor(match.gold[1] / SQUAD_COST),
    known: match.visibleTo(1).map(({ type, team, col, row }) => ({ type, team, col, row })),
  };
  thinker.postMessage(request);
  say(match.round === 1 ? 'Choose a squad below, then click a hex on your side.' : `Round ${match.round}. The enemy will reinforce too.`);
  refresh();
}

thinker.onmessage = (e: MessageEvent<AiReply>) => {
  if (e.data.id !== aiRequest) return;
  aiSquads = e.data.squads;
  if (phase === 'waiting') startBattle();
};

function ready(): void {
  if (phase !== 'placing') return;
  if (!match.squads.some((s) => s.team === 0)) { say('Place at least one squad first.'); return; }
  holding = null;
  phase = 'waiting';
  if (aiSquads) startBattle();
  else { say('The enemy is still deploying…'); refresh(); }
}

function startBattle(): void {
  for (const s of aiSquads!) match.buy(1, s.type, s.col, s.row);
  phase = 'battle';
  endedAt = 0;
  latest = shown = null;
  const units = muster(match.squads);
  scene.setHexes(null);
  scene.show(units);
  send({ kind: 'speed', value: speed });
  send({ kind: 'start', battle: ++battle, units, seed: Math.floor(Math.random() * 2 ** 31) });
  say('');
  drawTop();
  drawBottom();
}

simulation.onmessage = (e: MessageEvent<Frame>) => {
  if (e.data.battle !== battle || phase !== 'battle') return;
  scene.push(e.data);
  latest = e.data;
  if (e.data.winner !== null && endedAt === 0) endedAt = performance.now();
};

function endBattle(frame: Frame): void {
  phase = 'result';
  const winner = frame.winner!;
  const result = match.finishRound(winner, winner >= 0 ? frame.value[winner] : 0);
  inspector.hidden = true;
  drawTop();
  bottom.hidden = true;
  showResult(result);
}

// --- Drawing -------------------------------------------------------------
function viewDistance(): number {
  // Narrow windows need to stand further back to see the whole board.
  // So do those where the shop takes up much of the height.
  const covered = Math.max(0, bottom.offsetHeight - 150) / innerHeight;
  return Math.min(150, 118 * Math.max(1 + covered, 1.5 / (innerWidth / innerHeight)));
}
function say(text: string): void { notice.textContent = text; }

function refresh(): void {
  scene.show(muster(match.visibleTo(0)));
  scene.setHexes((team, col, row) => {
    const s = match.at(team, col, row);
    if (team === 1) return s && !match.movable(s) ? 'enemy' : 'enemyFree';
    return !s ? 'free' : match.movable(s) ? 'new' : 'locked';
  });
  drawTop();
  drawBottom();
  scene.setInsets(0, bottom.offsetHeight + 12);
}

/** Takes a troop type from the shop, showing its temperament while you choose where to put it. */
function pickUp(type: number | null): void {
  holding = type === null ? null : { type };
  say(type === null ? '' : `${plural(UNITS[type])}. ${UNITS[type].temperament}${(UNITS[type].abilities ?? []).map((a) => ` ${a.name}: ${describe(a)}`).join('')}`);
  drawBottom();
}

function healthBar(team: number): HTMLElement {
  const fill = el('i');
  fill.style.width = `${(match.health[team] / START_HEALTH) * 100}%`;
  const living = phase === 'battle' && latest ? ` · ${latest.living[team]} fighting` : '';
  return el('div', { className: `side ${team ? 'red' : 'blue'}` },
    el('span', { textContent: `${team ? 'Enemy' : 'You'}${living}` }),
    el('b', { textContent: String(match.health[team]) }),
    el('div', { className: 'bar' }, fill));
}

function drawTop(): void {
  top.hidden = false;
  const last = match.history.length;
  top.replaceChildren(
    healthBar(0),
    el('div', { className: 'round' }, el('strong', { textContent: `Round ${phase === 'result' ? last : match.round}` }),
      button('Glossary', () => openDialog(glossary(pictures, () => dialog.close())), 'link')),
    healthBar(1),
  );
}

function drawBottom(): void {
  bottom.hidden = false;
  if (phase === 'battle') {
    bottom.className = 'battle';
    bottom.replaceChildren(
      ...[0, 1, 2, 4].map((v) => {
        const b = button(v ? `${v}x` : 'Pause', () => { speed = v || speed; send({ kind: 'speed', value: v }); mark(v); });
        b.dataset.speed = String(v);
        return b;
      }),
      button('Skip to result', () => { send({ kind: 'skip' }); mark(-1); }),
    );
    mark(speed);
    return;
  }
  bottom.className = 'shop';
  const gold = match.gold[0], canBuy = gold >= SQUAD_COST && phase === 'placing';
  bottom.replaceChildren(
    el('div', { className: 'cards' }, ...ROSTER.map((def, type) => {
      const card = el('button', {
        type: 'button', className: 'card', disabled: !canBuy, title: `${plural(def)}. ${def.temperament}`,
        onclick: () => { pickUp(holding?.type === type && !holding.squad ? null : type); },
      }, pictures[type].cloneNode() as HTMLElement,
      el('strong', { textContent: def.name }),
      el('span', { textContent: def.squadSize === 1 ? '1 troop' : `${def.squadSize} troops` }),
      el('small', { textContent: def.temperament.split(':')[0] }));
      card.setAttribute('aria-pressed', String(holding?.type === type && !holding.squad));
      return card;
    })),
    el('div', { className: 'actions' },
      el('div', { className: 'gold' }, el('b', { textContent: String(gold) }), ` gold · squads cost ${SQUAD_COST}`),
      holding?.squad
        ? button('Sell squad', () => { match.sell(holding!.squad!); holding = null; refresh(); })
        : el('span', { className: 'muted', textContent: 'Unspent gold is kept.' }),
      el('button', { type: 'button', className: 'primary', textContent: phase === 'waiting' ? 'Waiting…' : 'Fight', disabled: phase !== 'placing', onclick: ready })),
  );
}
function mark(v: number): void {
  for (const b of bottom.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.speed === String(v)));
}

function openDialog(...content: Node[]): void {
  dialog.replaceChildren(...content);
  if (!dialog.open) dialog.showModal();
}
// Only the glossary may be dismissed with Escape; other dialogs need a choice.
dialog.addEventListener('cancel', (e) => { if (!dialog.querySelector('.glossary')) e.preventDefault(); });

function showTitle(): void {
  phase = 'title';
  top.hidden = bottom.hidden = true;
  say('');
  scene.setHexes(null);
  scene.show(muster([0, 1].flatMap((team) => [4, 0, 1, 0, 0, 1, 4].map((type, k) => ({ type, team, col: k + 3, row: 0 }))
    .concat([2, 3, 2, 3, 2].map((type, k) => ({ type, team, col: k + 4, row: 1 }))))));
  scene.vista();
  const levels: [Difficulty, string, string][] = [
    ['easy', 'Easy', 'Acts on its first idea'], ['normal', 'Normal', 'Rehearses a few plans'], ['hard', 'Hard', 'Rehearses many plans'],
  ];
  openDialog(el('div', { className: 'title' },
    el('h1', { textContent: 'TerraPolemos' }),
    el('p', { textContent: 'Place your squads. After that, every soldier decides for itself.' }),
    el('div', { className: 'levels' }, ...levels.map(([level, name, hint]) =>
      el('button', { type: 'button', onclick: () => newMatch(level) }, el('strong', { textContent: name }), el('span', { textContent: hint })))),
    el('p', { className: 'muted', textContent: 'Squads you place stay for the whole match and return at full strength each round. The loser of a round takes damage for every enemy squad left standing.' }),
  ));
}

function showResult(r: RoundResult): void {
  const won = r.winner === 0, draw = r.winner < 0;
  const over = match.over;
  const heading = over ? (match.health[0] > 0 ? 'Victory' : 'Defeat') : draw ? 'Draw' : won ? 'Round won' : 'Round lost';
  const line = draw ? 'Nobody was left standing.' : `${won ? 'The enemy loses' : 'You lose'} ${r.damage} health. ${won ? 'You' : 'The enemy'} had ${r.survivors.toFixed(1)} squads left.`;
  openDialog(el('div', { className: `result ${draw ? '' : won ? 'won' : 'lost'}` },
    el('h1', { textContent: heading }),
    el('p', { textContent: line }),
    el('p', { className: 'muted', textContent: over ? `The match lasted ${match.history.length} rounds.` : `Health: you ${match.health[0]}, enemy ${match.health[1]}. You receive ${Match.income(match.round)} gold.` }),
    over
      ? el('div', { className: 'row' }, button('Play again', () => newMatch(difficulty), 'primary'), button('Change difficulty', showTitle))
      : button('Next round', startPlacing, 'primary'),
  ));
}

const STATUS_TEXT = {
  cursed: (v: number) => `misses ${Math.round(v * 100)}%`,
  frenzied: (v: number) => `attacks ${Math.round(v * 100)}% faster`,
  stunned: () => 'cannot act',
};

function drawInspector(frame: Frame): void {
  const s = frame.inspection;
  inspector.hidden = !s;
  scene.target = s?.alive ? s.target : -1;
  if (!s) return;
  const def = UNITS[s.type];
  const fact = (k: string, v: string) => [el('dt', { textContent: k }), el('dd', { textContent: v })];
  inspector.replaceChildren(
    el('h2', { className: s.team ? 'red' : 'blue', textContent: `${s.team ? 'Enemy' : 'Your'} ${def.name.toLowerCase()}` }),
    el('p', {}, el('strong', { textContent: s.alive ? REASON_TEXT[s.reason] : 'Fallen' })),
    el('dl', {}, ...fact('Health', `${Math.ceil(s.hp)} / ${def.health}`),
      ...fact('Enemies within 1m', `${s.engaged} (accepts ${s.tolerance.toFixed(0)})`),
      ...fact('Movement speed', `${Math.round(s.speedFraction * 100)}%`),
      ...(s.alive ? STATUSES.flatMap((name, k) => (s.statuses[k] > 0 ? fact(name[0].toUpperCase() + name.slice(1), STATUS_TEXT[name](s.statuses[k])) : [])) : [])),
  );
}

// --- Pointer -------------------------------------------------------------
const hexUnder = (e: PointerEvent) => {
  const p = scene.groundAt(e.clientX, e.clientY);
  return p && hexAt(0, p.x, p.y);
};
let downX = 0, downY = 0;
canvas.addEventListener('pointerdown', (e) => { downX = e.clientX; downY = e.clientY; });
canvas.addEventListener('pointermove', (e) => {
  if (phase !== 'placing') return;
  const hex = hexUnder(e);
  const squad = hex && match.at(0, hex.col, hex.row);
  scene.setHover(holding || squad ? hex : null, holding ? !squad : !!squad && match.movable(squad));
  canvas.style.cursor = holding || (squad && match.movable(squad)) ? 'pointer' : '';
});
canvas.addEventListener('pointerup', (e) => {
  if (e.button !== 0 || Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
  if (phase === 'battle') {
    scene.selected = scene.pick(e.clientX, e.clientY);
    send({ kind: 'select', id: scene.selected });
    return;
  }
  if (phase !== 'placing') return;
  const hex = hexUnder(e);
  if (!hex) { if (holding) { holding = null; drawBottom(); } return; }
  const squad = match.at(0, hex.col, hex.row);
  if (squad) {
    if (match.movable(squad)) {
      holding = holding?.squad === squad ? null : { type: squad.type, squad };
      say(holding ? 'Click a free hex to move this squad, or sell it.' : '');
    } else say(`${plural(UNITS[squad.type])} from round ${squad.round} hold their ground.`);
    drawBottom();
  } else if (holding?.squad) {
    match.move(holding.squad, hex.col, hex.row);
    holding = null;
    say('');
    refresh();
  } else if (holding) {
    if (match.buy(0, holding.type, hex.col, hex.row)) say('');
    // Keep the same troop in hand while there is gold for more.
    if (match.gold[0] < SQUAD_COST) { holding = null; say('All gold spent. Press Fight when ready.'); }
    refresh();
  } else say('Choose a squad below first.');
});
addEventListener('keydown', (e) => {
  if (dialog.open) return;
  if (e.key === 'Escape' && holding) { holding = null; drawBottom(); }
  // 1-9, then 0 for the tenth.
  const type = e.key === '0' ? 9 : Number(e.key) - 1;
  if (phase === 'placing' && type >= 0 && type < ROSTER.length && match.gold[0] >= SQUAD_COST) pickUp(type);
});

// --- Loop ----------------------------------------------------------------
function loop(): void {
  requestAnimationFrame(loop);
  scene.render();
  if (phase !== 'battle' || !latest) return;
  if (latest !== shown) { shown = latest; drawTop(); drawInspector(latest); }
  // Let the last blows land before announcing the result.
  if (endedAt > 0 && performance.now() - endedAt > 1500) endBattle(latest);
}
scene.setInsets(0, 150);
showTitle();
loop();
