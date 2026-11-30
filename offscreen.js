// Tells background.js the color scheme, now and when it changes.
const dark = matchMedia('(prefers-color-scheme: dark)');
const send = () => chrome.runtime.sendMessage({ theme: dark.matches ? 'dark' : 'light' });
dark.addEventListener('change', send);
send();
