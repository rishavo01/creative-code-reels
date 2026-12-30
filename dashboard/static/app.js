(() => {
  'use strict';

  const state = {
    projects: [],
    queue: [],
    filter: new URLSearchParams(location.search).get('filter') || 'all',
    search: new URLSearchParams(location.search).get('q') || '',
    selected: new Set(),
    variants: {},
    busyRun: new Set(),
    activeStagePid: null,
    activeAssetsPid: null,
    activeLogsTarget: null, // { type: 'job'|'run', id: string, title: string }
    loadError: null,
  };

  const $ = (id) => document.getElementById(id);

  function syncUrl() {
    const u = new URL(location.href);
    if (state.filter && state.filter !== 'all') u.searchParams.set('filter', state.filter);
    else u.searchParams.delete('filter');
    if (state.search) u.searchParams.set('q', state.search);
    else u.searchParams.delete('q');
    history.replaceState(null, '', u);
  }

  let toastTimer = 0;
  function showToast(msg, isError = false) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.toggle('is-error', Boolean(isError));
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 4200);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatBytes(n) {
    if (!n && n !== 0) return '';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  async function api(path, opts = {}) {
    const res = await fetch(path, opts);
    let body = null;
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) body = await res.json();
    else body = await res.text();
    if (!res.ok) {
      const detail = body && typeof body === 'object' ? (body.detail || JSON.stringify(body)) : body;
      throw new Error(detail || `HTTP ${res.status}`);
    }
    return body;
  }

  function needsPersonalAsset(p) {
    return ['wrap-of-2026', 'love-letter-portrait', 'sorry-portrait', 'floating-flower-garden', 'hanuman-ji-particles', 'krishna-beats'].includes(p.id);
  }

  function matchesFilter(p) {
    if (state.filter === 'python' && p.category !== 'python') return false;
    if (state.filter === 'vite' && p.category !== 'vite') return false;
    if (state.filter === 'web' && p.category !== 'web') return false;
    if (state.filter === 'personal' && !needsPersonalAsset(p)) return false;
    if (state.filter === 'running' && !(p.run_state && p.run_state.running)) return false;

    if (state.search) {
      const q = state.search.toLowerCase();
      const hay = `${p.title} ${p.subtitle} ${p.folder} ${(p.tech || []).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }

  function activeJobForProject(pid) {
    return state.queue.find((j) => j.project_id === pid && (j.status === 'rendering' || j.status === 'queued'));
  }

  function assetSummary(p) {
    const slots = p.asset_state?.slots || {};
    let uploaded = 0;
    let protectedCount = 0;
    for (const k of Object.keys(slots)) {
      uploaded += (slots[k].files || []).length;
      protectedCount += (slots[k].protected_files || []).length;
    }
    if (!p.asset_state.ready) {
      return {
        needs: true,
        text: `Needs: ${p.asset_state.missing_required.join(', ')}`,
        count: uploaded + protectedCount,
      };
    }
    if (protectedCount > 0 || uploaded > 0) {
      const parts = [];
      if (protectedCount) parts.push(`${protectedCount} protected`);
      if (uploaded) parts.push(`${uploaded} uploaded`);
      return { needs: false, text: `Assets ready (${parts.join(', ')})`, count: uploaded + protectedCount };
    }
    const hasOptionalPhoto = Object.values(slots).some((s) => s.spec.kind === 'image' || s.spec.kind === 'images');
    return {
      needs: false,
      text: hasOptionalPhoto ? 'Optional photo / music supported' : 'Built-in assets ready (optional audio)',
      count: 0,
    };
  }

  function renderStats() {
    $('stat-total').textContent = String(state.projects.length || 20);
    const runningCount = state.projects.filter((p) => p.run_state?.running).length;
    $('stat-running').textContent = String(runningCount);
    const activeQueueCount = state.queue.filter((j) => j.status === 'queued' || j.status === 'rendering').length;
    $('stat-queued').textContent = String(activeQueueCount);

    $('selected-count').textContent = String(state.selected.size);
    $('queue-selected-btn').disabled = state.selected.size === 0;
  }

  let lastCatalogSignature = '';

  function buildCatalogSignature(list) {
    return list.map((p) => {
      const j = activeJobForProject(p.id);
      return [
        p.id,
        p.run_state?.running ? 1 : 0,
        p.run_state?.pid || '',
        state.busyRun.has(p.id) ? 1 : 0,
        state.selected.has(p.id) ? 1 : 0,
        JSON.stringify(p.asset_state?.missing_required || []),
        Object.values(p.asset_state?.slots || {}).map((s) => s.count).join(','),
        p.latest_render?.job_id || '',
        j ? `${j.id}:${j.status}:${Math.round(j.progress)}:${j.frame_text}` : '',
      ].join('|');
    }).join(';;');
  }

  function renderCatalog(force = false) {
    const container = $('catalog-container');
    if (state.loadError) {
      container.innerHTML = `<div class="state-box">Could not load projects: ${escapeHtml(state.loadError)}</div>`;
      lastCatalogSignature = 'err';
      return;
    }

    const filtered = state.projects.filter(matchesFilter);
    if (filtered.length === 0) {
      container.innerHTML = `<div class="state-box">No animations match the current filter. Reset filters or clear the search input.</div>`;
      lastCatalogSignature = 'empty';
      return;
    }

    const sig = buildCatalogSignature(filtered);
    if (!force && sig === lastCatalogSignature) return;
    lastCatalogSignature = sig;

    const catLabel = { python: 'Python 3.12', vite: 'React + Vite', web: 'Web / Three.js' };

    const cardsHtml = filtered.map((p) => {
      const isRunning = Boolean(p.run_state?.running);
      const isStarting = state.busyRun.has(p.id);
      const checked = state.selected.has(p.id) ? 'checked' : '';
      const asum = assetSummary(p);
      const activeJob = activeJobForProject(p.id);
      const pct = activeJob ? Math.min(1, Math.max(0, (activeJob.progress || 0) / 100)) : 0;
      const videoUrl = p.latest_render?.url || p.existing_video_url;
      const selectedVar = state.variants[p.id] ?? (p.variants && p.variants[0]?.path) ?? '';

      const variantSelect = (p.variants && p.variants.length > 0)
        ? `<div class="variant-row">
             <select data-action="variant" data-pid="${escapeHtml(p.id)}" aria-label="Launch mode for ${escapeHtml(p.title)}">
               ${p.variants.map((v) => `<option value="${escapeHtml(v.path)}" ${v.path === selectedVar ? 'selected' : ''}>Mode: ${escapeHtml(v.label)}</option>`).join('')}
             </select>
           </div>`
        : '';

      const statusBadge = isRunning
        ? `<span class="pill-tag running">${p.run_state.pid ? `Running (PID ${p.run_state.pid})` : 'Live in Stage'}</span>`
        : activeJob
          ? `<span class="pill-tag num">${activeJob.status === 'rendering' ? `Rendering ${Math.round(activeJob.progress)}%` : 'Queued'}</span>`
          : `<span class="pill-tag">${escapeHtml(catLabel[p.category] || p.category)}</span>`;

      return `
        <article class="project-card ${isRunning ? 'is-running' : ''}" data-card="${escapeHtml(p.id)}">
          <div class="card-preview" data-action="run" data-pid="${escapeHtml(p.id)}" title="Click to launch ${escapeHtml(p.title)}">
            ${p.preview_url ? `<img src="${escapeHtml(p.preview_url)}" alt="${escapeHtml(p.title)} preview" loading="lazy">` : ''}
            <div class="card-top-badges">
              <label class="select-box" onclick="event.stopPropagation()" title="Select for batch render queue">
                <input type="checkbox" data-action="select" data-pid="${escapeHtml(p.id)}" ${checked} aria-label="Select ${escapeHtml(p.title)}">
              </label>
              ${statusBadge}
            </div>
            <div class="card-bottom-overlay">
              <span class="pill-tag num">${escapeHtml(p.resolution)}</span>
              <span class="pill-tag num">${escapeHtml(p.default_duration)}s</span>
            </div>
            ${activeJob ? `<div class="card-progress-track"><div class="card-progress-fill" style="transform:scaleX(${pct})"></div></div>` : ''}
          </div>
          <div class="card-body">
            <h3 class="card-title">${escapeHtml(p.title)}</h3>
            <p class="card-desc">${escapeHtml(p.subtitle)}</p>
            <div class="tech-list">
              ${(p.tech || []).slice(0, 4).map((t) => `<span class="tech-chip">${escapeHtml(t)}</span>`).join('')}
            </div>
            <div class="asset-bar ${asum.needs ? 'needs-upload' : ''}">
              <span>${escapeHtml(asum.text)}</span>
              <button type="button" class="btn btn-sm" data-action="assets" data-pid="${escapeHtml(p.id)}">Upload</button>
            </div>
            ${variantSelect}
            <div class="card-actions">
              <button type="button" class="btn btn-run" data-action="run" data-pid="${escapeHtml(p.id)}" ${isStarting ? 'disabled' : ''}>
                ${isStarting ? 'Starting...' : (isRunning && p.run_state.live_url ? 'View Live' : 'Run')}
              </button>
              <button type="button" class="btn btn-danger" data-action="stop" data-pid="${escapeHtml(p.id)}" ${!isRunning ? 'disabled' : ''}>
                Stop
              </button>
              <button type="button" class="btn btn-primary" data-action="render" data-pid="${escapeHtml(p.id)}">
                Render
              </button>
            </div>
            <div class="card-subactions">
              ${videoUrl ? `<button type="button" class="btn btn-sm" data-action="watch" data-pid="${escapeHtml(p.id)}" data-url="${escapeHtml(videoUrl)}">${p.latest_render ? 'Play rendered MP4' : 'Play existing MP4'}</button>` : ''}
              <button type="button" class="btn btn-sm" data-action="run-logs" data-pid="${escapeHtml(p.id)}">Logs</button>
            </div>
          </div>
        </article>
      `;
    }).join('');

    container.innerHTML = `<div class="catalog-grid">${cardsHtml}</div>`;
  }

  function renderQueue() {
    const container = $('queue-container');
    if (!state.queue || state.queue.length === 0) {
      container.innerHTML = `<div class="state-box">No renders queued yet. Click Render on any card or select multiple animations to batch process safely on GPU.</div>`;
      return;
    }

    container.innerHTML = state.queue.map((j) => {
      const pct = Math.min(1, Math.max(0, (j.progress || 0) / 100));
      const isAct = j.status === 'rendering';
      const isFail = j.status === 'failed';
      return `
        <div class="job-item ${isAct ? 'is-rendering' : ''} ${isFail ? 'is-failed' : ''}">
          <div class="job-top">
            <span class="job-title">${escapeHtml(j.title)}</span>
            <span class="job-status ${escapeHtml(j.status)}">${escapeHtml(j.status)}</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="transform:scaleX(${pct})"></div>
          </div>
          <div class="job-meta num">
            <span>${escapeHtml(j.frame_text || '')}</span>
            <span>${Math.round(j.progress || 0)}% (${j.elapsed_sec || 0}s)</span>
          </div>
          ${j.error ? `<div class="job-error">${escapeHtml(j.error)}</div>` : ''}
          <div class="job-actions">
            ${j.output_url ? `<button type="button" class="btn btn-sm btn-run" data-qaction="play" data-url="${escapeHtml(j.output_url)}" data-title="${escapeHtml(j.title)}">Play MP4</button>` : ''}
            ${j.output_url ? `<a class="btn btn-sm" href="${escapeHtml(j.output_url)}" download="${escapeHtml(j.output_file)}">Download</a>` : ''}
            <button type="button" class="btn btn-sm" data-qaction="logs" data-jid="${escapeHtml(j.id)}" data-title="${escapeHtml(j.title)}">Logs</button>
            ${(j.status === 'queued' || j.status === 'rendering') ? `<button type="button" class="btn btn-sm btn-danger" data-qaction="cancel" data-jid="${escapeHtml(j.id)}">${j.status === 'rendering' ? 'Abort' : 'Cancel'}</button>` : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  // ───────────────────────────── Actions: Run / Stop / Render ─────────────────────────────
  async function handleRun(pid) {
    const p = state.projects.find((x) => x.id === pid);
    if (!p) return;

    // If already running with a live web URL, simply re-open the stage viewer
    if (p.run_state?.running && p.run_state.live_url) {
      openStageIframe(p, p.run_state.live_url);
      return;
    }

    const useFallback = $('use-fallback').checked;
    const variantPath = state.variants[pid] || null;
    state.busyRun.add(pid);
    renderCatalog(true);

    try {
      const res = await api(`/api/projects/${encodeURIComponent(pid)}/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ variant_path: variantPath, use_fallback: useFallback }),
      });
      await refreshState();
      if (res.run_state?.live_url) {
        openStageIframe(p, res.run_state.live_url);
      } else {
        showToast(`Opened desktop window for ${p.title} (PID ${res.run_state?.pid || ''}). Use Stop or Esc to close.`);
      }
    } catch (e) {
      showToast(e.message, true);
    } finally {
      state.busyRun.delete(pid);
      renderCatalog(true);
    }
  }

  async function handleStop(pid) {
    try {
      await api(`/api/projects/${encodeURIComponent(pid)}/stop`, { method: 'POST' });
      if (state.activeStagePid === pid) closeStageModal();
      await refreshState();
      showToast('Stopped animation.');
    } catch (e) {
      showToast(e.message, true);
    }
  }

  async function handleQueueRender(pids) {
    const quality = $('render-quality').value;
    const useFallback = $('use-fallback').checked;
    try {
      const res = await api('/api/queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project_ids: pids, quality, use_fallback: useFallback }),
      });
      state.queue = res.queue;
      renderStats();
      renderQueue();
      renderCatalog(true);
      showToast(`Added ${res.added.length} animation${res.added.length > 1 ? 's' : ''} to the render queue.`);
    } catch (e) {
      showToast(e.message, true);
    }
  }

  // ───────────────────────────── Stage / Video Modal ─────────────────────────────
  function openStageIframe(proj, url) {
    state.activeStagePid = proj.id;
    $('stage-title').textContent = `${proj.title} — Live interactive stage`;
    $('stage-ext-link').href = url;
    $('stage-ext-link').hidden = false;
    $('stage-stop-btn').hidden = false;
    $('stage-logs-btn').hidden = false;
    $('stage-content').innerHTML = `<iframe src="${escapeHtml(url)}" allow="autoplay; fullscreen"></iframe>`;
    $('stage-modal').hidden = false;
  }

  function openVideoPlayer(title, url, pid = null) {
    state.activeStagePid = pid;
    $('stage-title').textContent = `${title} — Video player`;
    $('stage-ext-link').href = url;
    $('stage-ext-link').hidden = false;
    $('stage-stop-btn').hidden = true;
    $('stage-logs-btn').hidden = !pid;
    $('stage-content').innerHTML = `<video src="${escapeHtml(url)}" controls autoplay loop playsinline></video>`;
    $('stage-modal').hidden = false;
  }

  function closeStageModal() {
    $('stage-content').innerHTML = '';
    $('stage-modal').hidden = true;
    state.activeStagePid = null;
  }

  // ───────────────────────────── Personal Assets Upload Modal ─────────────────────────────
  function openAssetsModal(pid) {
    const proj = state.projects.find((x) => x.id === pid);
    if (!proj) return;
    state.activeAssetsPid = pid;
    $('assets-title').textContent = `${proj.title} — Personal photos & audio`;
    renderAssetsBody(proj);
    $('assets-modal').hidden = false;
  }

  function renderAssetsBody(proj) {
    const slotsObj = proj.asset_state?.slots || {};
    const slotKeys = Object.keys(slotsObj);
    if (slotKeys.length === 0) {
      $('assets-body').innerHTML = `<div class="state-box">This animation generates everything procedurally and requires no external assets.</div>`;
      return;
    }

    $('assets-body').innerHTML = slotKeys.map((slotKey) => {
      const entry = slotsObj[slotKey];
      const spec = entry.spec;
      const files = entry.files || [];
      const prot = entry.protected_files || [];
      const isImg = spec.kind === 'image' || spec.kind === 'images';

      const protHtml = prot.map((f) => `
        <div class="file-tile">
          ${isImg ? `<img src="${escapeHtml(f.url)}" alt="${escapeHtml(f.name)}">` : ''}
          <span class="file-name" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</span>
          <span class="tech-chip">Protected existing</span>
        </div>
      `).join('');

      const upHtml = files.map((f) => `
        <div class="file-tile">
          ${isImg ? `<img src="${escapeHtml(f.url)}" alt="${escapeHtml(f.name)}">` : ''}
          <span class="file-name" title="${escapeHtml(f.name)}">${escapeHtml(f.name)} (${formatBytes(f.size)})</span>
          <button type="button" class="btn btn-sm btn-danger" data-del-slot="${escapeHtml(slotKey)}" data-del-file="${escapeHtml(f.name)}">Remove</button>
        </div>
      `).join('');

      return `
        <div class="slot-section">
          <div class="slot-head">
            <strong>${escapeHtml(spec.label)}</strong>
            <span class="tech-chip">${spec.required ? 'Required' : 'Optional'}</span>
          </div>
          <p class="slot-hint">${escapeHtml(spec.hint)}</p>
          <label class="dropzone">
            <span>Select ${spec.multiple ? 'one or more files' : 'a file'} (${escapeHtml(spec.accept)})</span>
            <span class="btn btn-sm btn-primary">Choose file${spec.multiple ? 's' : ''}</span>
            <input type="file" data-upload-slot="${escapeHtml(slotKey)}" accept="${escapeHtml(spec.accept)}" ${spec.multiple ? 'multiple' : ''}>
          </label>
          ${(prot.length + files.length) > 0 ? `<div class="file-grid">${protHtml}${upHtml}</div>` : ''}
        </div>
      `;
    }).join('');
  }

  async function uploadSlotFiles(pid, slot, fileList) {
    if (!fileList || fileList.length === 0) return;
    const fd = new FormData();
    for (const f of fileList) fd.append('files', f);
    showToast(`Uploading ${fileList.length} file${fileList.length > 1 ? 's' : ''}...`);
    try {
      const res = await api(`/api/projects/${encodeURIComponent(pid)}/assets/${encodeURIComponent(slot)}`, {
        method: 'POST',
        body: fd,
      });
      await refreshState();
      if (state.activeAssetsPid === pid) {
        const updated = state.projects.find((x) => x.id === pid);
        if (updated) renderAssetsBody(updated);
      }
      showToast(`Saved ${res.saved.length} file${res.saved.length > 1 ? 's' : ''}. Existing personal photos were left untouched.`);
    } catch (e) {
      showToast(e.message, true);
    }
  }

  async function deleteSlotFile(pid, slot, filename) {
    try {
      await api(`/api/projects/${encodeURIComponent(pid)}/assets/${encodeURIComponent(slot)}/${encodeURIComponent(filename)}`, {
        method: 'DELETE',
      });
      await refreshState();
      if (state.activeAssetsPid === pid) {
        const updated = state.projects.find((x) => x.id === pid);
        if (updated) renderAssetsBody(updated);
      }
      showToast(`Removed uploaded file ${filename}.`);
    } catch (e) {
      showToast(e.message, true);
    }
  }

  // ───────────────────────────── Logs & Error Inspector ─────────────────────────────
  async function openLogsModal(target) {
    state.activeLogsTarget = target;
    $('logs-title').textContent = `Logs — ${target.title}`;
    $('logs-pre').textContent = 'Loading logs...';
    $('logs-modal').hidden = false;
    await refreshActiveLogs();
  }

  async function refreshActiveLogs() {
    const t = state.activeLogsTarget;
    if (!t || $('logs-modal').hidden) return;
    try {
      let lines = [];
      if (t.type === 'job') {
        const job = await api(`/api/queue/${encodeURIComponent(t.id)}`);
        lines = job.logs || [];
        if (job.error) lines = [...lines, `ERROR: ${job.error}`];
      } else {
        const res = await api(`/api/projects/${encodeURIComponent(t.id)}/logs`);
        lines = res.logs || [];
      }
      const pre = $('logs-pre');
      if (lines.length === 0) {
        pre.textContent = 'No log lines recorded for this session yet.';
        return;
      }
      pre.innerHTML = lines.map((ln) => {
        const isErr = /\b(error|traceback|exception|failed|exit code [1-9])/i.test(ln);
        return isErr ? `<span class="log-err">${escapeHtml(ln)}</span>` : escapeHtml(ln);
      }).join('\n');
      pre.scrollTop = pre.scrollHeight;
    } catch (e) {
      $('logs-pre').textContent = `Error loading logs: ${e.message}`;
    }
  }

  // ───────────────────────────── Polling & Event Delegation ─────────────────────────────
  async function refreshState() {
    try {
      const data = await api('/api/state');
      state.projects = data.projects || [];
      state.queue = data.queue || [];
      state.loadError = null;
      renderStats();
      renderCatalog(false);
      renderQueue();
      if (!$('logs-modal').hidden) refreshActiveLogs();
    } catch (e) {
      state.loadError = e.message;
      renderCatalog(true);
    }
  }

  function bindEvents() {
    // Filter tabs
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.filter === state.filter));
      btn.addEventListener('click', () => {
        state.filter = btn.dataset.filter;
        document.querySelectorAll('.tab-btn').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        syncUrl();
        renderCatalog(true);
      });
    });

    // Search
    const sbox = $('search-box');
    sbox.value = state.search;
    sbox.addEventListener('input', () => {
      state.search = sbox.value.trim();
      syncUrl();
      renderCatalog(true);
    });

    // Batch queue selected
    $('queue-selected-btn').addEventListener('click', () => {
      if (state.selected.size === 0) return;
      const ids = Array.from(state.selected);
      state.selected.clear();
      handleQueueRender(ids);
    });

    // Clear queue
    $('clear-queue-btn').addEventListener('click', async () => {
      await api('/api/queue/clear', { method: 'POST' });
      await refreshState();
    });

    // Catalog click & change delegation
    $('catalog-container').addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.action === 'select') {
        const pid = t.dataset.pid;
        if (t.checked) state.selected.add(pid);
        else state.selected.delete(pid);
        renderStats();
      } else if (t.dataset.action === 'variant') {
        state.variants[t.dataset.pid] = t.value;
      }
    });

    $('catalog-container').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const act = btn.dataset.action;
      const pid = btn.dataset.pid;
      if (act === 'select' || act === 'variant') return;
      if (act === 'run') handleRun(pid);
      else if (act === 'stop') handleStop(pid);
      else if (act === 'render') handleQueueRender([pid]);
      else if (act === 'assets') openAssetsModal(pid);
      else if (act === 'watch') {
        const p = state.projects.find((x) => x.id === pid);
        openVideoPlayer(p ? p.title : pid, btn.dataset.url, pid);
      } else if (act === 'run-logs') {
        const p = state.projects.find((x) => x.id === pid);
        openLogsModal({ type: 'run', id: pid, title: p ? p.title : pid });
      }
    });

    // Queue panel delegation
    $('queue-container').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-qaction]');
      if (!btn) return;
      const act = btn.dataset.qaction;
      if (act === 'play') {
        openVideoPlayer(btn.dataset.title, btn.dataset.url);
      } else if (act === 'logs') {
        openLogsModal({ type: 'job', id: btn.dataset.jid, title: btn.dataset.title });
      } else if (act === 'cancel') {
        try {
          await api(`/api/queue/${encodeURIComponent(btn.dataset.jid)}/cancel`, { method: 'POST' });
          await refreshState();
          showToast('Cancelled render job.');
        } catch (err) {
          showToast(err.message, true);
        }
      }
    });

    // Stage modal buttons
    $('stage-close-btn').addEventListener('click', closeStageModal);
    $('stage-stop-btn').addEventListener('click', () => {
      if (state.activeStagePid) handleStop(state.activeStagePid);
    });
    $('stage-logs-btn').addEventListener('click', () => {
      if (!state.activeStagePid) return;
      const p = state.projects.find((x) => x.id === state.activeStagePid);
      openLogsModal({ type: 'run', id: state.activeStagePid, title: p ? p.title : state.activeStagePid });
    });

    // Assets modal events
    $('assets-close-btn').addEventListener('click', () => {
      $('assets-modal').hidden = true;
      state.activeAssetsPid = null;
    });
    $('assets-body').addEventListener('change', (e) => {
      const inp = e.target.closest('[data-upload-slot]');
      if (!inp || !state.activeAssetsPid) return;
      uploadSlotFiles(state.activeAssetsPid, inp.dataset.uploadSlot, inp.files);
    });
    $('assets-body').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-del-slot]');
      if (!btn || !state.activeAssetsPid) return;
      deleteSlotFile(state.activeAssetsPid, btn.dataset.delSlot, btn.dataset.delFile);
    });

    // Logs modal events
    $('logs-close-btn').addEventListener('click', () => {
      $('logs-modal').hidden = true;
      state.activeLogsTarget = null;
    });
    $('logs-refresh-btn').addEventListener('click', refreshActiveLogs);
    $('logs-copy-btn').addEventListener('click', async () => {
      await navigator.clipboard.writeText($('logs-pre').innerText);
      showToast('Copied logs to clipboard.');
    });

    // Backdrop & Escape close
    for (const id of ['stage-modal', 'assets-modal', 'logs-modal']) {
      $(id).addEventListener('click', (e) => {
        if (e.target === $(id)) {
          if (id === 'stage-modal') closeStageModal();
          else $(id).hidden = true;
        }
      });
    }
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!$('logs-modal').hidden) $('logs-modal').hidden = true;
        else if (!$('assets-modal').hidden) $('assets-modal').hidden = true;
        else if (!$('stage-modal').hidden) closeStageModal();
      }
    });
  }

  bindEvents();
  refreshState();
  setInterval(refreshState, 1400);
})();
