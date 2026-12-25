// Visual preference is stored locally in this browser, never sent to the bot.
(() => {
  'use strict';
  const key = 'bot_ui_theme_v1';
  const colors = { dark:'#171331', light:'#e9e0dd', ocean:'#102233', forest:'#102820' };
  const normalize = value => Object.prototype.hasOwnProperty.call(colors, value) ? value : 'dark';
  function readSaved() { try { return normalize(localStorage.getItem(key)); } catch { return 'dark'; } }
  let current = readSaved();
  function updateSurface() {
    const active = document.querySelector('.tabs .tab.act')?.dataset.tab || '';
    document.documentElement.dataset.activeTab = active;
    // Older sections contain fixed light text. Keep their original dark surfaces legible.
    document.documentElement.dataset.themeSurface = ['settings','replies','groups','channels'].includes(active) ? 'light' : 'dark';
  }
  function apply(value, persist) {
    current = normalize(value);
    document.documentElement.dataset.theme = current;
    if (persist) { try { localStorage.setItem(key, current); } catch {} }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', colors[current]);
    window.dispatchEvent(new CustomEvent('app-theme-change', {detail:{theme:current}}));
    return current;
  }
  function watchTabs() {
    updateSurface();
    const tabs = document.querySelector('.tabs');
    if (tabs) new MutationObserver(updateSurface).observe(tabs, {attributes:true,attributeFilter:['class'],subtree:true});
  }
  window.AppTheme = { get: () => current, set: value => apply(value, true) };
  window.addEventListener('storage', event => { if (event.key === key || event.key === null) apply(readSaved(), false); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchTabs, {once:true}); else watchTabs();
  apply(current, false);
})();
