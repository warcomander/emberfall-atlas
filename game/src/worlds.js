// Emberfall Atlas content catalog: 8 worlds x 6 mazes = 48 campaign
// mazes, 6 lantern keepers with real stat differences, 4 game modes.
// Level parameters scale inside each world; the 6th maze of every world
// is a warden-guarded summit with a boss guardian on the exit route.

export const WORLDS = [
  { id: 'emberwood', name: 'Emberwood', tag: 'Hedge gardens, harvest moon',
    sky: ['#101a3a', '#1b2a5e'], floorA: '#27335f', floorB: '#232e57',
    wall: '#2fa36b', wallDark: '#1c6b45', wallHi: '#57c98c', accent: '#ffb347',
    deco: 'leaf', warden: 'Stone Owl', boss: 'The Hedgerow King' },
  { id: 'sunken', name: 'Sunken Atlas', tag: 'Drowned libraries, ink water',
    sky: ['#04222e', '#0a3a4a'], floorA: '#0d4356', floorB: '#0a3a4c',
    wall: '#1f8a9e', wallDark: '#126273', wallHi: '#3fb8cc', accent: '#ffd166',
    deco: 'bubble', warden: 'Ink Wraith', boss: 'The Drowned Cartographer' },
  { id: 'crystal', name: 'Crystal Hollow', tag: 'Amethyst caverns that hum',
    sky: ['#1c0f38', '#2e1a5e'], floorA: '#38246b', floorB: '#31205e',
    wall: '#8b5cf6', wallDark: '#5f3bb8', wallHi: '#b794ff', accent: '#7df9ff',
    deco: 'shard', warden: 'Prism Golem', boss: 'Mother of Geodes' },
  { id: 'bazaar', name: 'Dusk Bazaar', tag: 'Lantern stalls and locked alleys',
    sky: ['#2e1408', '#57260e'], floorA: '#5e3418', floorB: '#532d14',
    wall: '#c96f2e', wallDark: '#8f4c1a', wallHi: '#eda04f', accent: '#ffe08a',
    deco: 'lantern', warden: 'Brass Jackal', boss: 'The Tollkeeper' },
  { id: 'frostveil', name: 'Frostveil', tag: 'Aurora ice, brittle silence',
    sky: ['#0a1e3c', '#14365e'], floorA: '#1d4a75', floorB: '#194066',
    wall: '#7cc7e8', wallDark: '#4a8fb8', wallHi: '#c4ecff', accent: '#a7f3d0',
    deco: 'snow', warden: 'Rime Stag', boss: 'The Winter Warden' },
  { id: 'verdant', name: 'Verdant Ruins', tag: 'Temples the jungle reclaimed',
    sky: ['#0a2a16', '#14401f'], floorA: '#1c5230', floorB: '#174628',
    wall: '#4caf50', wallDark: '#2e7d32', wallHi: '#81c784', accent: '#ffec8b',
    deco: 'vine', warden: 'Moss Jaguar', boss: 'The Rootbound Idol' },
  { id: 'neon', name: 'Neon Undercroft', tag: 'A grid-city below the city',
    sky: ['#0d0221', '#1c0545'], floorA: '#241055', floorB: '#1e0d47',
    wall: '#ff2e88', wallDark: '#b3125f', wallHi: '#ff7ab8', accent: '#00f5d4',
    deco: 'circuit', warden: 'Sentinel Drone', boss: 'The Gridmother' },
  { id: 'starfall', name: 'Starfall Summit', tag: 'Where fallen stars are kept',
    sky: ['#050818', '#101a45'], floorA: '#1a2560', floorB: '#151e50',
    wall: '#5b7fff', wallDark: '#3753b8', wallHi: '#93aaff', accent: '#ffe66d',
    deco: 'star', warden: 'Comet Knight', boss: 'The Last Astronomer' },
];

const LEVEL_NAMES = [
  ['First Embers', 'Keykeeper Walk', 'Owl Hollow', 'Twin Locks', 'The Dim Arcade', 'Hedgerow Throne'],
  ['Inkwell Steps', 'Tidebound Stacks', 'The Submerged Index', 'Pearl Vault', 'Wraith Gallery', 'Cartographer’s Deep'],
  ['Amethyst Mouth', 'Echoing Facets', 'The Singing Seam', 'Prism Crossing', 'Geode Heart', 'Mother’s Vault'],
  ['Spice Alley', 'The Toll Lanes', 'Lantern Rows', 'Jackal Market', 'Silk & Brass', 'Tollkeeper’s Gate'],
  ['First Snow', 'Aurora Steps', 'The Brittle Maze', 'Stagwood', 'Frozen Bells', 'Winter Court'],
  ['Broken Colonnade', 'Jaguar Steps', 'The Drowned Court', 'Root Tunnels', 'Idol Approach', 'Rootbound Heart'],
  ['Boot Sector', 'Neon Alleys', 'The Firewall', 'Drone Yards', 'Core Approach', 'Gridmother’s Core'],
  ['Meteor Steps', 'Comet Watch', 'The Star Vaults', 'Astronomer’s Maze', 'Falling Light', 'The Last Observatory'],
];

// cols/rows grow per level; doors = colored key gates on the solution
// route; wardens patrol; fog = lantern radius in cells (shrinks late).
function levelParams(world, step) {
  const base = world * 1.6 + step;
  return {
    cols: Math.min(27, 13 + Math.round(base * 1.05)),
    rows: Math.min(19, 9 + Math.round(base * 0.72)),
    doors: step < 1 ? 1 : step < 3 ? 2 : 3,
    wardens: step === 0 ? 1 : step < 3 ? 2 : step < 5 ? 3 : 4,
    gems: 4 + step + Math.floor(world / 2),
    traps: step === 0 ? 0 : 2 + step,
    fog: Math.max(2.1, 3.4 - world * 0.12 - step * 0.14),
    braid: 0.10 + step * 0.015,
    boss: step === 5,
    switchGate: step >= 2,
    portal: step >= 1,
  };
}

export const LEVELS = [];
WORLDS.forEach((world, wi) => {
  for (let step = 0; step < 6; step++) {
    LEVELS.push({
      index: wi * 6 + step,
      world: wi,
      step,
      name: LEVEL_NAMES[wi][step],
      ...levelParams(wi, step),
    });
  }
});

export const KEEPERS = [
  { id: 'pip', name: 'Pip the Fox', species: 'fox', body: '#e8734a', belly: '#fff3e0', ear: '#c2502a',
    speed: 1.0, fogBonus: 0, hearts: 3, trait: 'Balanced keeper' },
  { id: 'miso', name: 'Miso the Cat', species: 'cat', body: '#7d8fc9', belly: '#eef1ff', ear: '#55659e',
    speed: 1.12, fogBonus: -0.2, hearts: 3, trait: 'Fast paws, dimmer lantern' },
  { id: 'wren', name: 'Wren the Owl', species: 'owl', body: '#9a7bc8', belly: '#f3eaff', ear: '#6f52a3',
    speed: 0.94, fogBonus: 0.7, hearts: 3, trait: 'Sees far through fog' },
  { id: 'nix', name: 'Nix the Mouse', species: 'mouse', body: '#8fae94', belly: '#f2f7ee', ear: '#5f7d66',
    speed: 1.05, fogBonus: 0.2, hearts: 3, trait: 'Quiet steps, noticed late' },
  { id: 'toto', name: 'Toto the Bear', species: 'bear', body: '#b07a4f', belly: '#f7e8d5', ear: '#7d5327',
    speed: 0.9, fogBonus: 0, hearts: 4, trait: 'Four hearts, sturdy stride' },
  { id: 'bibi', name: 'Bibi the Rabbit', species: 'rabbit', body: '#e8b7d4', belly: '#fff5fa', ear: '#c07ba6',
    speed: 1.18, fogBonus: -0.3, hearts: 2, trait: 'Blazing fast, two hearts' },
];

export const MODES = [
  { id: 'campaign', name: 'Campaign', tag: '48 mazes · 8 worlds' },
  { id: 'daily', name: 'Daily Atlas', tag: 'One seeded maze a day' },
  { id: 'endless', name: 'Endless Descent', tag: 'Deeper until you fall' },
  { id: 'timetrial', name: 'Time Trial', tag: 'Beat the par clock' },
];

export const KEY_COLORS = [
  { name: 'gold', main: '#ffcf3f', dark: '#c9930a', glow: 'rgba(255,207,63,.55)' },
  { name: 'violet', main: '#b07fff', dark: '#6d3bd1', glow: 'rgba(176,127,255,.55)' },
  { name: 'teal', main: '#2ee6c8', dark: '#0d9488', glow: 'rgba(46,230,200,.55)' },
];

export function levelSeed(levelIndex, runSeed) {
  return (levelIndex + 1) * 1000003 + (runSeed >>> 0);
}
