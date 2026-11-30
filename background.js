// Open the side panel when the toolbar icon is clicked.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

// Chrome does not change an extension's toolbar icon for dark mode. A service
// worker cannot read the color scheme, so an offscreen page reads it and
// sends it here.
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.theme !== 'light' && msg?.theme !== 'dark') return;
  chrome.action.setIcon({
    path: { 16: `icons/toolbar-${msg.theme}16.png`, 32: `icons/toolbar-${msg.theme}32.png` },
  });
});

async function watchTheme() {
  if (await chrome.offscreen.hasDocument()) return;
  await chrome.offscreen
    .createDocument({ url: 'offscreen.html', reasons: ['MATCH_MEDIA'], justification: 'Match the toolbar icon to the light or dark theme.' })
    .catch(() => {}); // already created by a parallel start
}
chrome.runtime.onStartup.addListener(watchTheme); // wakes the worker when Chrome starts
watchTheme();
