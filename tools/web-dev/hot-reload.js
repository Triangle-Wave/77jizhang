'use strict';

(() => {
  const client = document.getElementById('ledger-dev-client');
  let revision = Number(client.dataset.revision);
  let pendingReload = false;
  let reloading = false;
  let updateQueue = Promise.resolve();
  const events = new EventSource('/web/__dev/events');

  function showError(message) {
    console.error('[web-dev] ' + message);
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', () => showError(message), { once: true });
      return;
    }
    let bar = document.getElementById('ledger-dev-error');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'ledger-dev-error';
      bar.className = 'toast show';
      bar.setAttribute('role', 'alert');
      const text = document.createElement('span');
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = '重试';
      retry.style.cssText = 'margin-left:16px;min-height:44px;color:inherit;text-decoration:underline';
      retry.onclick = () => location.reload();
      bar.append(text, retry);
      document.body.append(bar);
    }
    bar.querySelector('span').textContent = message;
  }

  function isEditing(state) {
    return state.recordPanel || state.manualPanel || working ||
      document.querySelector('dialog[open], #account-add.mobile-active, #asset-review-editor.mobile-active') ||
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName);
  }

  function applyPendingReload() {
    if (!pendingReload || reloading) return;
    if (window.LedgerUI) {
      const state = window.LedgerUI.getState();
      if (isEditing(state)) return;
      window.LedgerNative.remember(JSON.stringify(state));
    }
    reloading = true;
    location.reload();
  }

  async function refreshStyles(files) {
    const links = [...document.querySelectorAll('link[rel="stylesheet"]')].filter(link => {
      const url = new URL(link.href);
      return url.origin === location.origin &&
        files.includes(decodeURIComponent(url.pathname.slice('/web/'.length)));
    });
    await Promise.all(links.map(link => new Promise((resolve, reject) => {
      const next = link.cloneNode();
      const url = new URL(link.href);
      url.searchParams.set('__source', String(revision));
      next.href = url.href;
      next.onload = () => { link.remove(); resolve(); };
      next.onerror = () => { next.remove(); reject(Error('样式加载失败')); };
      link.after(next);
    })));
  }

  async function update(change) {
    revision = change.revision;
    client.dataset.revision = String(revision);
    const structural = change.files.some(file => /\.(js|html)$/i.test(file));
    if (structural) {
      pendingReload = true;
      applyPendingReload();
      return;
    }
    const css = change.files.filter(file => /\.css$/i.test(file));
    const images = change.files.filter(file => /\.(png|jpe?g|webp|svg|woff2?)$/i.test(file));
    // Reload CSS for changed background images and fonts as well as explicit stylesheet edits.
    await refreshStyles(images.length
      ? [...document.querySelectorAll('link[rel="stylesheet"]')].map(link =>
          decodeURIComponent(new URL(link.href).pathname.slice('/web/'.length)))
      : css);
    if (!images.length) return;
    for (const image of document.querySelectorAll('img[src]')) {
      const url = new URL(image.getAttribute('src'), document.baseURI);
      if (url.origin === location.origin &&
          images.includes(decodeURIComponent(url.pathname.slice('/web/'.length)))) {
        url.searchParams.set('__source', String(revision));
        image.src = url.href;
      }
    }
  }

  events.addEventListener('ready', event => {
    const current = JSON.parse(event.data);
    document.getElementById('ledger-dev-error')?.remove();
    if (current.revision !== revision) {
      pendingReload = true;
      applyPendingReload();
    }
  });
  events.addEventListener('change', event => {
    const change = JSON.parse(event.data);
    updateQueue = updateQueue.then(() => update(change)).catch(error => showError(error.message));
  });
  events.onerror = () => showError('页面连接中断');

  window.addEventListener('error', event => {
    if (event.message) showError(event.message);
    else if (event.target instanceof Element && event.target.matches('script[src],link[href],img[src]')) {
      const url = new URL(event.target.src || event.target.href);
      if (url.origin === location.origin) showError('页面资源加载失败');
    }
  }, true);
  window.addEventListener('unhandledrejection', event => showError(String(event.reason)));

  const observer = new MutationObserver(() => applyPendingReload());
  document.addEventListener('DOMContentLoaded', () => {
    for (const id of ['record-panel', 'manual-panel', 'sheet', 'detailDialog']) {
      observer.observe(document.getElementById(id), { attributes: true, attributeFilter: ['hidden', 'open', 'class'] });
    }
    applyPendingReload();
  });
  document.addEventListener('focusout', () => setTimeout(applyPendingReload, 0));
  document.addEventListener('pointerup', () => setTimeout(applyPendingReload, 0));
  window.addEventListener('pagehide', () => { events.close(); observer.disconnect(); }, { once: true });
})();
