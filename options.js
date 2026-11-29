import { DEFAULT_SETTINGS, loadSettings, saveSettings, defaultProfile, isEdited } from './lib/defaults.js';
import { FONTS } from './lib/fonts.js';

const $ = (id) => document.getElementById(id);
let profiles = [];

async function loadModels(current) {
  const sel = $('model');
  sel.innerHTML = '';
  let names = [];
  try {
    const res = await fetch(`${$('ollamaUrl').value}/api/tags`);
    names = (await res.json()).models.map((m) => m.name);
    $('modelHint').textContent = `${names.length} models installed in Ollama.`;
  } catch {
    $('modelHint').textContent = 'Cannot reach Ollama. Start it, then reload this page.';
  }
  if (current && !names.includes(current)) names.unshift(current);
  for (const n of names) sel.add(new Option(n, n, false, n === current));
}

function renderProfiles() {
  const box = $('profiles');
  box.innerHTML = '';
  profiles.forEach((p, i) => {
    const node = $('profileTpl').content.cloneNode(true);
    const badge = node.querySelector('[data-edited]');
    const restore = node.querySelector('[data-act="restore"]');
    const showEdited = () => (badge.hidden = restore.hidden = !isEdited(p));
    node.querySelectorAll('[data-k]').forEach((el) => {
      el.value = p[el.dataset.k];
      el.addEventListener('input', () => {
        p[el.dataset.k] = el.value;
        showEdited();
      });
    });
    showEdited();
    restore.onclick = () => {
      profiles[i] = structuredClone(defaultProfile(p.id));
      renderProfiles();
    };
    node.querySelector('[data-act="remove"]').onclick = () => {
      profiles.splice(i, 1);
      renderProfiles();
    };
    node.querySelector('[data-act="up"]').onclick = () => {
      if (i > 0) [profiles[i - 1], profiles[i]] = [profiles[i], profiles[i - 1]];
      renderProfiles();
    };
    box.append(node);
  });
}

function selectedFont() {
  return document.querySelector('input[name=font]:checked')?.value || DEFAULT_SETTINGS.font;
}

function updatePreview() {
  $('textSizeValue').textContent = $('textSize').value;
  $('fontPreview').style.fontFamily = FONTS[selectedFont()].stack;
  $('fontPreview').style.fontSize = `${$('textSize').value}px`;
}

function renderFonts(current) {
  $('fontList').innerHTML = '';
  for (const [key, f] of Object.entries(FONTS)) {
    const label = document.createElement('label');
    label.className = 'font-option';
    label.innerHTML = `<input type="radio" name="font"><span class="font-name"></span><span class="hint"></span>`;
    label.querySelector('input').value = key;
    label.querySelector('input').checked = key === current;
    label.querySelector('.font-name').textContent = f.name;
    label.querySelector('.font-name').style.fontFamily = f.stack;
    label.querySelector('.hint').textContent = f.note;
    label.querySelector('input').addEventListener('change', updatePreview);
    $('fontList').append(label);
  }
}

$('textSize').addEventListener('input', updatePreview);
$('fontTest').addEventListener('click', () => chrome.tabs.create({ url: 'fonttest.html' }));

function render(s) {
  renderFonts(s.font);
  $('textSize').value = s.textSize;
  updatePreview();
  $('ollamaUrl').value = s.ollamaUrl;
  $('numCtx').value = s.numCtx;
  $('maxComments').value = s.maxComments;
  $('chunkPrompt').value = s.chunkPrompt;
  profiles = structuredClone(s.profiles);
  renderProfiles();
  loadModels(s.model);
}

$('addProfile').onclick = () => {
  profiles.push({ id: `p${Date.now()}`, name: 'New profile', match: '^https://example\\.com/', extractor: 'page', prompt: '' });
  renderProfiles();
};

$('save').onclick = async () => {
  for (const p of profiles) {
    try {
      new RegExp(p.match);
    } catch {
      $('saved').textContent = `Bad URL pattern in "${p.name}".`;
      return;
    }
  }
  await saveSettings({
    ollamaUrl: $('ollamaUrl').value.replace(/\/$/, ''),
    model: $('model').value,
    numCtx: Number($('numCtx').value),
    maxComments: Number($('maxComments').value),
    font: selectedFont(),
    textSize: Number($('textSize').value),
    chunkPrompt: $('chunkPrompt').value,
    profiles,
  });
  $('saved').textContent = 'Saved.';
  setTimeout(() => ($('saved').textContent = ''), 2000);
};

$('reset').onclick = () => {
  render(DEFAULT_SETTINGS);
  $('saved').textContent = 'Defaults loaded. Click Save to keep them.';
};

render(await loadSettings());
chrome.storage.onChanged.addListener(async (c) => {
  if (c.settings) {
    const s = await loadSettings();
    renderFonts(s.font);
    $('textSize').value = s.textSize;
    updatePreview();
  }
});
