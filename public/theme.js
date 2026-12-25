// Theme is a local visual preference; it is never sent to the bot or GitHub.
(() => {
  'use strict';
  const key = 'bot_ui_theme_v1';
  function readSaved() {
    try { return localStorage.getItem(key) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; }
  }
  let current = readSaved();
  function get() { return current; }
  function apply(value, persist) {
    const theme = value === 'light' ? 'light' : 'dark';
    current = theme;
    document.documentElement.dataset.theme = theme;
    if (persist) { try { localStorage.setItem(key, theme); } catch {} }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#faf5f3' : '#171331');
    window.dispatchEvent(new CustomEvent('app-theme-change', {detail:{theme}}));
    return theme;
  }
  window.AppTheme = { get, set: value => apply(value, true) };
  window.addEventListener('storage', event => { if (event.key === key) apply(readSaved(), false); });
  apply(get(), false);
})();
