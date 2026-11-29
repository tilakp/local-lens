// Reading fonts the user can choose from. Research (Wallace et al., ACM TOCHI
// 2022) found that each reader has a different fastest font, up to 35% faster
// than their slowest, so the extension offers a choice and a speed test.
// The bundled fonts are in fonts/ (SIL OFL, see fonts/licenses/).

export const FONTS = {
  atkinson: {
    name: 'Atkinson Hyperlegible Next',
    stack: "'Atkinson Hyperlegible Next', system-ui, sans-serif",
    note: 'Sans. Letters like l, I, 1 and 0, O are easy to tell apart.',
  },
  lexend: {
    name: 'Lexend',
    stack: "'Lexend', system-ui, sans-serif",
    note: 'Sans. Wide letters, made for reading fluency.',
  },
  literata: {
    name: 'Literata',
    stack: "'Literata', Georgia, serif",
    note: 'Serif. Made for long reading on screens (Google Play Books).',
  },
  systemSans: {
    name: 'San Francisco',
    stack: 'system-ui, -apple-system, sans-serif',
    note: 'Sans. The Mac system font.',
  },
  systemSerif: {
    name: 'New York',
    stack: "ui-serif, 'New York', Georgia, serif",
    note: 'Serif. The Mac system serif.',
  },
};

export function applyReadingStyle(settings, root = document.documentElement) {
  const font = FONTS[settings.font] || FONTS.atkinson;
  root.style.setProperty('--read-font', font.stack);
  root.style.setProperty('--read-size', `${settings.textSize}px`);
}

// Font test scoring. runs: [{ trials: [{ font, wpm, correct }] }].
// A font's score is its mean words per minute over all runs. A passage counts
// only with a correct answer and a plausible pace: above 1000 wpm is skimming,
// below 50 wpm the reader was likely interrupted.
export const PACE = { min: 50, max: 1000 };

export function rankFonts(runs) {
  const by = {};
  for (const run of runs) {
    for (const t of run.trials) {
      by[t.font] ??= { font: t.font, wpms: [], missed: 0 };
      if (t.correct && t.wpm >= PACE.min && t.wpm <= PACE.max) by[t.font].wpms.push(t.wpm);
      else by[t.font].missed++;
    }
  }
  return Object.values(by)
    .map((f) => ({ ...f, wpm: f.wpms.length ? Math.round(f.wpms.reduce((a, b) => a + b, 0) / f.wpms.length) : null }))
    .sort((a, b) => (b.wpm ?? -1) - (a.wpm ?? -1));
}
