(function () {
  'use strict';
  var meta = window.PAGE_CACHE_META || { version: 'unknown', count: 0 };
  var panel = document.querySelector('.cache-panel');
  var title = document.getElementById('cache-title');
  var detail = document.getElementById('cache-detail');
  var version = document.getElementById('cache-version');
  var percent = document.getElementById('cache-percent');
  var progress = document.getElementById('cache-progress');
  var fill = document.getElementById('cache-fill');
  var activate = document.getElementById('activate-page');
  var retry = document.getElementById('retry-cache');
  var badge = document.getElementById('update-badge');
  var badgeText = document.getElementById('update-badge-text');
  var status = document.getElementById('status-text');
  var started = false;
  var ready = false;
  var onlineOnly = false;
  var reloading = false;
  var registration = null;
  var updating = false;
  var updateInProgress = false;
  var lastProgress = 0;
  var currentVersion = meta.version;
  var marker = 'elnino-cache-updated:' + location.pathname;

  function showBadge(text, completed) {
    badgeText.textContent = text;
    badge.setAttribute('data-state', completed ? 'done' : 'new');
    badge.hidden = false;
  }
  function setVersion(value) {
    version.textContent = value && value !== 'unknown' ? 'v.' + value : 'Version unavailable';
  }
  function draw(pct, text, description, state) {
    if (started) return;
    lastProgress = Math.max(0, Math.min(100, Math.round(pct || 0)));
    fill.style.width = lastProgress + '%';
    percent.textContent = lastProgress + '%';
    progress.setAttribute('aria-valuenow', String(lastProgress));
    title.textContent = text;
    detail.textContent = description;
    panel.setAttribute('data-state', state || 'working');
    activate.disabled = !(ready || onlineOnly);
  }
  function markReady(description) {
    if (started || reloading) return;
    ready = true;
    onlineOnly = false;
    updating = false;
    updateInProgress = false;
    retry.hidden = true;
    setVersion(currentVersion);
    draw(100, 'Page cache ready', description || 'All local page files are cached. Activate when ready.', 'ready');
  }
  function showError(message, allowOnline) {
    if (started || reloading) return;
    ready = false;
    onlineOnly = !!allowOnline;
    updateInProgress = false;
    updating = false;
    retry.hidden = false;
    activate.innerHTML = '<span aria-hidden="true">▶</span> ' + (onlineOnly ? 'Activate Online' : 'Activate Page');
    draw(lastProgress, 'Cache unavailable', message, 'error');
  }
  function reportProgress(done, total, update, file) {
    if (started || reloading) return;
    ready = false;
    onlineOnly = false;
    retry.hidden = true;
    updating = !!update;
    updateInProgress = true;
    var count = total > 0 ? done + ' / ' + total + ' files' : 'Downloading local files…';
    var pct = total > 0 ? Math.round(done * 100 / total) : 0;
    if (updating) showBadge('NEW UPDATE · ' + pct + '%', false);
    draw(pct, updating ? 'Updating page cache' : 'Building page cache', count + (file ? ' · ' + file : ''), 'working');
  }
  function reloadUpdated(nextVersion) {
    if (started || reloading) return;
    reloading = true;
    ready = false;
    onlineOnly = false;
    setVersion(nextVersion || currentVersion);
    showBadge('NEW UPDATE · 100%', false);
    draw(100, 'Update complete', 'Reloading the updated page automatically…', 'ready');
    try { sessionStorage.setItem(marker, nextVersion || 'updated'); } catch (_) {}
    setTimeout(function () { location.reload(); }, 900);
  }

  function launch() {
    if (started || reloading || (!ready && !onlineOnly)) return;
    started = true;
    activate.disabled = true;
    activate.innerHTML = '<span aria-hidden="true">✓</span> Activated';
    retry.hidden = true;
    status.textContent = 'Starting…';
    document.getElementById('logs-placeholder').hidden = true;
    title.textContent = onlineOnly ? 'Online mode activated' : 'Page activated';
    detail.textContent = 'Logs are now running. Automatic updates pause during execution.';
    // Load the existing entry only after an explicit press.
    function load(src, fail) {
      var script = document.createElement('script');
      script.src = src;
      script.async = false;
      script.onerror = fail;
      document.body.appendChild(script);
    }
    load('src/main.js', function () {
      status.textContent = 'Loading failed';
      document.getElementById('logs-placeholder').textContent = 'Could not load the local entry script. Reload to retry.';
      document.getElementById('logs-placeholder').hidden = false;
    });
  }
  activate.addEventListener('click', launch);
  retry.addEventListener('click', function () { location.reload(); });
  setVersion(currentVersion);
  try {
    if (sessionStorage.getItem(marker)) {
      sessionStorage.removeItem(marker);
      showBadge('NEW UPDATE INSTALLED', true);
      setTimeout(function () { if (!updating) badge.hidden = true; }, 15000);
    }
  } catch (_) {}

  function requestStatus(worker) {
    if (worker) {
      try { worker.postMessage({ type: 'GET_CACHE_STATUS' }); } catch (_) {}
    }
  }
  function permitWaiting() {
    if (registration && registration.waiting && !started) {
      registration.waiting.postMessage({ type: 'ACTIVATE_UPDATE' });
    }
  }
  function watchWorker(worker) {
    if (!worker) return;
    worker.addEventListener('statechange', function () {
      if (worker.state === 'installed') { permitWaiting(); setTimeout(permitWaiting, 100); }
      if (worker.state === 'activated') requestStatus(worker);
      if (worker.state === 'redundant' && !registration.active && !ready) {
        showError('The cache installation failed. Check the connection and retry.', false);
      }
    });
    if (worker.state === 'installed') { permitWaiting(); setTimeout(permitWaiting, 100); }
    if (worker.state === 'activated') requestStatus(worker);
  }

  function modernCache() {
    var sw = navigator.serviceWorker;
    sw.addEventListener('message', function (event) {
      var msg = event.data || {};
      if (started || reloading) return;
      if (msg.type === 'CACHE_PROGRESS') {
        reportProgress(msg.done, msg.total, msg.version !== currentVersion || !!sw.controller, msg.file);
      } else if (msg.type === 'CACHE_FINISHED') {
        reportProgress(msg.total, msg.total, msg.version !== currentVersion || !!sw.controller);
        detail.textContent = 'All files saved. Finalizing the cache…';
        permitWaiting();
      } else if (msg.type === 'CACHE_STATUS') {
        if (!msg.complete) {
          showError('Some cached files are missing. Check the server and retry.', false);
        } else if (msg.version !== currentVersion) {
          reloadUpdated(msg.version);
        } else if (!updateInProgress || !updating) {
          markReady(msg.total + ' / ' + msg.total + ' local files cached. Activate when ready.');
        }
      } else if (msg.type === 'CACHE_ACTIVE') {
        if (msg.version !== currentVersion) reloadUpdated(msg.version);
        else markReady(msg.total + ' / ' + msg.total + ' local files cached. Activate when ready.');
      } else if (msg.type === 'CACHE_ERROR') {
        if (sw.controller) {
          markReady('Update failed. Your existing cache is still available.');
          showBadge('UPDATE FAILED', false);
        } else {
          showError('Could not finish caching local files. Check your connection and retry.', false);
        }
      }
    });
    sw.addEventListener('controllerchange', function () {
      requestStatus(sw.controller);
    });
    sw.getRegistration().then(function (existing) {
      return existing || sw.register('sw.js', { updateViaCache: 'none' });
    }).then(function (reg) {
      registration = reg;
      reg.addEventListener('updatefound', function () { watchWorker(reg.installing); });
      watchWorker(reg.installing);
      permitWaiting();
      if (reg.active) requestStatus(reg.active);
      function check() {
        if (!started && !reloading && !updateInProgress && ready && navigator.onLine !== false) {
          reg.update().catch(function () {});
        }
      }
      setInterval(check, 60000);
      window.addEventListener('online', check);
      window.addEventListener('focus', check);
      setTimeout(check, 3000);
    }).catch(function () {
      if (window.applicationCache) legacyCache();
      else showError('Persistent cache could not be enabled. A trusted HTTPS or localhost connection may be required.', true);
    });
  }

  function legacyCache() {
    var app = window.applicationCache;
    if (!app || typeof app.addEventListener !== 'function') {
      showError('This browser does not support persistent page caching. You can activate online.', true);
      return;
    }
    var wasCached = app.status === 1 || app.status === 4;
    app.addEventListener('checking', function () {
      if (!ready && !started) draw(0, 'Checking cache', 'Checking for a new page version…', 'working');
    });
    app.addEventListener('downloading', function () {
      reportProgress(0, meta.count, wasCached);
    });
    app.addEventListener('progress', function (ev) {
      reportProgress(ev.loaded || 0, ev.total || meta.count, wasCached);
    });
    app.addEventListener('cached', function () {
      wasCached = true;
      markReady('Local page cache saved. Activate when ready.');
    });
    app.addEventListener('noupdate', function () {
      wasCached = true;
      markReady('Local page cache is up to date. Activate when ready.');
    });
    function applyUpdate() {
      if (started || reloading) return;
      try {
        app.swapCache();
        reloadUpdated('updated');
      } catch (_) { showError('The cache update could not be applied. Retry the cache.', false); }
    }
    app.addEventListener('updateready', applyUpdate);
    app.addEventListener('obsolete', function () {
      showError('The cache manifest is no longer available on the server.', true);
    });
    app.addEventListener('error', function () {
      if (started) return;
      if (wasCached && (app.status === 1 || app.status === 4)) {
        if (app.status === 4) applyUpdate();
        else markReady('Existing offline cache is available. Could not check for an update.');
      } else {
        showError('Cache failed. Confirm the manifest is served as text/cache-manifest, then retry.', false);
      }
    });
    function check() {
      if (started || reloading || updateInProgress || navigator.onLine === false) return;
      try { app.update(); } catch (_) {}
    }
    if (app.status === 4) applyUpdate();
    else if (app.status === 1) { markReady('Existing local page cache is ready. Activate when ready.'); check(); }
    else if (app.status === 3) reportProgress(0, meta.count, wasCached);
    setInterval(check, 60000);
    window.addEventListener('online', check);
    window.addEventListener('focus', check);
    setTimeout(function () {
      if (!ready && !updateInProgress && !started && app.status === 0) {
        showError('The browser could not associate this page with its cache manifest.', true);
      }
    }, 6000);
  }

  if ('serviceWorker' in navigator && window.isSecureContext) modernCache();
  else if (window.applicationCache) legacyCache();
  else showError('Persistent cache requires AppCache or Service Worker support. You can activate online.', true);
})();
