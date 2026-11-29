// "Find my fastest font": a short reading speed test, based on the method in
// Wallace et al., "Towards Individuated Reading Experiences" (ACM TOCHI 2022).
// One practice passage, then one passage per font in random order. Each
// passage is followed by a question. Speed counts only with a correct answer.

import { loadSettings, saveSettings } from './lib/defaults.js';
import { FONTS, rankFonts } from './lib/fonts.js';

const PASSAGES = [
  {
    text: 'Tea is one of the most common drinks in the world. All true tea comes from the leaves of one plant, Camellia sinensis. Green tea and black tea differ mainly in how the leaves are processed after picking. For black tea, the leaves are rolled and left in the air, which lets them oxidize and turn dark. For green tea, the leaves are heated soon after picking, which stops this change and keeps them green. Herbal drinks such as mint or chamomile are often called tea, but they do not contain leaves from this plant. In many countries, people add milk or sugar to black tea, while green tea is usually drunk plain.',
    question: 'What makes black tea leaves turn dark?',
    options: ['They are left in the air and oxidize', 'They are roasted over a fire', 'They come from a different plant'],
  },
  {
    text: 'Before satellite navigation, sailors used lighthouses to find their way at night. Each lighthouse has its own pattern of light, called its characteristic. One light might flash every five seconds, while another nearby might show two quick flashes and then a long dark period. Sailors carried charts that listed these patterns, so they could tell which lighthouse they saw and work out their position. In the nineteenth century, many lighthouses used a Fresnel lens. This lens is made of many rings of glass that bend the light into a strong, narrow beam. It can send a beam far out to sea while being much thinner and lighter than a normal lens of the same size.',
    question: 'How did sailors know which lighthouse they were looking at?',
    options: ['By its pattern of light flashes', 'By the color of its tower', 'By radio messages from the keeper'],
  },
  {
    text: 'A honeybee colony can contain tens of thousands of bees, but only one of them is the queen. Most of the others are female worker bees. Young workers stay inside the hive, where they clean cells, feed larvae, and build wax comb. Older workers fly out to collect nectar and pollen from flowers. When a worker finds a good source of food, she returns to the hive and performs a waggle dance. The direction of the dance tells the other bees which way to fly, relative to the sun, and the length of the dance tells them how far away the flowers are. In this way, a colony can quickly send many workers to the best flowers nearby.',
    question: 'What does the length of the waggle dance tell other bees?',
    options: ['How far away the food is', 'How much food there is', 'Which kind of flower it is'],
  },
  {
    text: 'A glacier is a large mass of ice that moves slowly over land. It forms where more snow falls in winter than melts in summer. Year after year, the snow builds up and is pressed into dense ice by the weight of the layers above it. When the ice becomes thick enough, it starts to flow downhill under its own weight, often only a few centimeters per day. As a glacier moves, it carries rocks that scrape the ground below it. Over thousands of years, this can carve deep valleys with a wide U shape. Many of these valleys can still be seen today in places where the glaciers melted long ago, such as Norway and the Alps.',
    question: 'Why does a glacier start to move?',
    options: ['Its own weight makes it flow downhill', 'Strong winds push it forward', 'Warm water flows under it in summer'],
  },
  {
    text: 'The first bicycles, in the early nineteenth century, had no pedals. Riders sat on a wooden frame and pushed against the ground with their feet. Later designs added pedals to the front wheel. To go faster with each turn of the pedals, makers made the front wheel larger and larger, which led to the high-wheel bicycle. These machines were fast but dangerous, because a rider could easily fall forward from a great height. In the 1880s, the safety bicycle solved this problem. It had two wheels of the same size and a chain that drove the rear wheel. Because the chain could turn the wheel faster than the pedals, the wheels no longer had to be large.',
    question: 'What allowed bicycle wheels to become small again?',
    options: ['A chain that drove the rear wheel', 'Tires filled with air', 'Frames made of lighter metal'],
  },
  {
    text: 'Every flat map of the world has a problem: the Earth is round, and a round surface cannot be laid flat without stretching some parts. Mapmakers choose a projection, which is a method for making this change. The Mercator projection, made in 1569, keeps directions correct, so a straight line on the map is a line of constant compass heading. This made it very useful for sailors. However, it makes areas near the poles look much larger than they are. On a Mercator map, Greenland looks about as large as Africa, but Africa is in fact about fourteen times larger. Other projections keep areas correct, but they bend the shapes of the continents instead.',
    question: 'Why was the Mercator projection useful for sailors?',
    options: ['It kept compass directions correct', 'It showed the correct size of each area', 'It showed how deep the oceans are'],
  },
];
// In each question above, the first option is the correct one. The options are
// shuffled before they are shown.

const $ = (id) => document.getElementById(id);
const screen = $('screen');
const shuffle = (a) => a.map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map(([, v]) => v);
const words = (t) => t.split(/\s+/).length;

let settings;
let trials;
let results;

function el(tag, props = {}, ...children) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}

function show(...nodes) {
  screen.replaceChildren(...nodes);
  screen.querySelector('button.primary')?.focus();
}

function dots(i) {
  return el('div', { className: 'dots' }, ...trials.map((_, k) => el('span', { className: k < i ? 'done' : k === i ? 'now' : '' })));
}

function intro() {
  show(
    el('p', {}, 'You read 6 short passages: 1 for practice, then 1 in each font. After each passage, answer one question about it.'),
    el('p', {}, 'Read at your normal pace, the way you read a summary. Do not rush and do not skim. The test measures how fast you read when you understand the text.'),
    el('p', { className: 'note' }, `The text uses your current size, ${settings.textSize} px, and the same column width as the side panel.`),
    el('div', { className: 'actions' }, el('button', { className: 'primary', textContent: 'Start the test', onclick: start })),
  );
}

function start() {
  const fonts = shuffle(Object.keys(FONTS));
  const passages = shuffle(PASSAGES.slice(1));
  trials = [{ passage: PASSAGES[0], font: 'systemSans', practice: true }, ...fonts.map((font, k) => ({ passage: passages[k], font }))];
  results = [];
  ready(0);
}

function ready(i) {
  const t = trials[i];
  show(
    dots(i),
    el('div', { className: 'step', textContent: t.practice ? 'Practice' : `Passage ${i} of ${trials.length - 1}` }),
    el('p', { style: 'margin-top:10px' }, 'Click Start, read the passage, then click Done.'),
    el('div', { className: 'actions' }, el('button', { className: 'primary', textContent: 'Start reading', onclick: () => read(i) })),
  );
}

function read(i) {
  const t = trials[i];
  const passage = el('div', { className: 'passage', textContent: t.passage.text });
  passage.style.fontFamily = FONTS[t.font].stack;
  passage.style.fontSize = `${settings.textSize}px`;
  let startTime;
  show(
    dots(i),
    el('div', { className: 'step', textContent: t.practice ? 'Practice' : `Passage ${i} of ${trials.length - 1}` }),
    passage,
    el('div', { className: 'actions' }, el('button', { className: 'primary', textContent: 'Done', onclick: () => ask(i, performance.now() - startTime) })),
  );
  // Start the clock when the text is on screen.
  requestAnimationFrame(() => requestAnimationFrame(() => (startTime = performance.now())));
}

function ask(i, ms) {
  const t = trials[i];
  const correctText = t.passage.options[0];
  const answer = (choice) => {
    if (!t.practice) {
      results.push({ font: t.font, wpm: Math.round(words(t.passage.text) / (ms / 60000)), correct: choice === correctText });
    }
    if (i + 1 < trials.length) ready(i + 1);
    else finish();
  };
  show(
    dots(i),
    el('div', { className: 'step', textContent: 'Question' }),
    el('p', { style: 'margin-top:10px;font-weight:600', textContent: t.passage.question }),
    el('div', { className: 'options' }, ...shuffle(t.passage.options).map((o) => el('button', { textContent: o, onclick: () => answer(o) }))),
  );
}

async function finish() {
  const { fontTestRuns = [] } = await chrome.storage.local.get('fontTestRuns');
  fontTestRuns.push({ date: new Date().toISOString(), textSize: settings.textSize, trials: results });
  await chrome.storage.local.set({ fontTestRuns });
  showResults(fontTestRuns);
}

function showResults(runs) {
  const ranked = rankFonts(runs);
  const scored = ranked.filter((f) => f.wpm);
  const best = scored[0];
  const slowest = scored[scored.length - 1];
  const max = best?.wpm || 1;

  const bars = el('div', { className: 'bars' }, ...ranked.map((f) => {
    const name = el('span', { className: 'bar-name', textContent: FONTS[f.font].name });
    name.style.fontFamily = FONTS[f.font].stack;
    const fill = el('div', { className: 'bar-fill' });
    fill.style.width = `${f.wpm ? (f.wpm / max) * 100 : 0}%`;
    const label = f.wpm ? `${f.wpm} wpm` : 'not counted';
    return el('div', { className: `bar-row${f === best ? ' best' : ''}` }, name, el('div', { className: 'bar-track' }, fill), el('span', { className: 'bar-wpm', textContent: label }));
  }));

  const runsText = runs.length === 1 ? 'this run' : `the average of your ${runs.length} runs`;
  const nodes = [el('div', { className: 'step', textContent: 'Your result' })];
  if (best) {
    const winner = el('p', { className: 'winner' }, 'Your fastest font: ', el('strong', { textContent: FONTS[best.font].name }));
    winner.querySelector('strong').style.fontFamily = FONTS[best.font].stack;
    const gain = slowest && slowest !== best ? Math.round((best.wpm / slowest.wpm - 1) * 100) : 0;
    nodes.push(winner, el('p', { className: 'note', textContent: `${best.wpm} words per minute${gain ? `, ${gain}% faster than your slowest font` : ''}. Based on ${runsText}. Only passages with a correct answer and a normal reading pace count.` }));
  } else {
    nodes.push(el('p', {}, 'No passage counted, because of wrong answers or a pace that was too fast or too slow. Read at your normal pace and try again.'));
  }
  nodes.push(bars);
  nodes.push(el('p', { className: 'note', textContent: 'Speed changes from day to day and between passages. For a reliable result, run the test 2 or 3 times. Each run uses a new order.' }));

  const actions = el('div', { className: 'actions' });
  if (best) {
    actions.append(el('button', {
      className: 'primary',
      textContent: settings.font === best.font ? `${FONTS[best.font].name} is in use` : `Use ${FONTS[best.font].name}`,
      disabled: settings.font === best.font,
      onclick: async (e) => {
        settings = await loadSettings();
        settings.font = best.font;
        await saveSettings(settings);
        e.target.textContent = `${FONTS[best.font].name} is in use`;
        e.target.disabled = true;
      },
    }));
  }
  actions.append(el('button', { textContent: 'Run again', onclick: start }));
  if (runs.length > 1) {
    actions.append(el('button', {
      textContent: 'Clear past runs',
      onclick: async () => {
        await chrome.storage.local.set({ fontTestRuns: runs.slice(-1) });
        showResults(runs.slice(-1));
      },
    }));
  }
  nodes.push(actions);
  show(...nodes);
}

settings = await loadSettings();
intro();
