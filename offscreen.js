// Tells background.js the color scheme, now and when it changes.
// Chrome does not render a hidden page, so the media query "change" event can
// be late or missing. A check every 2 seconds catches the change.
const dark = matchMedia('(prefers-color-scheme: dark)');
let last;
function check() {
  const theme = dark.matches ? 'dark' : 'light';
  if (theme === last) return;
  last = theme;
  chrome.runtime.sendMessage({ theme });
}
dark.addEventListener('change', check);
setInterval(check, 2000);
check();
