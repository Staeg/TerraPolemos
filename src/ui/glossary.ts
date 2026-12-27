import { UNITS } from '../data/units.ts';
import { ENGAGE_RANGE } from '../sim/sim.ts';
import { button, el } from './dom.ts';

const n = (v: number) => String(Math.round(v * 10) / 10);

/** Full numbers behind each troop, including the preferences not shown on cards. */
export function glossary(pictures: HTMLImageElement[], close: () => void): HTMLElement {
  const rules: [string, string][] = [
    ['Engaged', `An enemy within ${ENGAGE_RANGE}m counts as engaged. Each one slows movement, with no limit: a surrounded troop cannot move at all.`],
    ['Tolerance', 'How many engaged enemies a troop accepts. Beyond that it looks for a way out. Enemies busy with someone else worry it less.'],
    ['Escape room', 'Troops back off when enemies are closing the last open directions around them. Allies behind them step aside.'],
    ['Nerve', 'Nobody retreats forever. After a few seconds of backing off, a troop turns and fights.'],
    ['Going around', 'When the front is full, those behind look for a way around it. Larger armies wrap around smaller ones.'],
    ['Under pressure', 'Archers and wizards shoot half as often while an enemy is engaged with them.'],
    ['Blasts', 'Wizard blasts hit every enemy in the area and never your own troops.'],
    ['Stalemate', 'After 90 seconds everyone grows steadily bolder. After 180, the side with more left standing wins.'],
  ];
  return el('div', { className: 'glossary' },
    el('div', { className: 'head' }, el('h1', { textContent: 'Glossary' }), button('Close', close)),
    ...UNITS.map((u, k) => {
      const facts: [string, string][] = [
        ['Troops per squad', String(u.squadSize)], ['Health', n(u.health)],
        ['Damage', `${n(u.damage)} every ${n(u.attackEvery)}s`],
        ['Hits', u.blast > 0 ? `everything within ${n(u.blast)}m` : u.sweep > 1 ? `up to ${u.sweep} enemies` : 'one enemy'],
        ['Range', `${n(u.reach)}m`], ['Speed', `${n(u.speed)} m/s`],
        ['Slowed per engaged enemy', `${Math.round(u.slowPerEnemy * 100)}%`],
        ['Tolerance', `${u.tolerance} ${u.tolerance === 1 ? 'enemy' : 'enemies'}`],
        ['Preferred gap to allies', `${n(u.allySpacing)}m`],
        ['Caution', u.caution > 1.3 ? 'very high' : u.caution > 1 ? 'high' : u.caution > 0.5 ? 'normal' : 'very low'],
        ['Drawn to exposed sides', u.flanking > 1.5 ? 'strongly' : u.flanking > 0.5 ? 'yes' : u.flanking > 0 ? 'slightly' : 'no'],
      ];
      return el('article', {}, pictures[k].cloneNode() as HTMLElement,
        el('div', {}, el('h2', { textContent: u.name }), el('p', { textContent: u.temperament }),
          el('dl', {}, ...facts.flatMap(([a, b]) => [el('dt', { textContent: a }), el('dd', { textContent: b })]))));
    }),
    el('h2', { textContent: 'How troops think' }),
    el('dl', { className: 'rules' }, ...rules.flatMap(([a, b]) => [el('dt', { textContent: a }), el('dd', { textContent: b })])),
  );
}
