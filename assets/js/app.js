(function () {
  'use strict';

  var RECENT_KEY = 'materialViewer.recent';
  var RECENT_MAX = 8;
  var PDFJS_BASE = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  var TYPE_LABEL = { html: 'HTML', pdf: 'PDF', markdown: 'Markdown' };
  var CHIP_ORDER = ['html', 'pdf', 'markdown'];
  var UNCATEGORIZED = 'Uncategorized';

  var manifest = { materials: [] };
  var byId = {};
  var query = '';
  var typeFilter = 'all';
  var categoryFilter = 'all';
  var tagFilter = 'all';
  var els = {};

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  function init() {
    els = {
      brandCount: id('brandCount'),
      search: id('search'),
      chips: id('chips'),
      categoryFilter: id('categoryFilter'),
      tagFilter: id('tagFilter'),
      cont: id('continue'),
      contTitle: id('continueTitle'),
      contDesc: id('continueDesc'),
      contBtn: id('continueBtn'),
      recent: id('recent'),
      recentGrid: id('recentGrid'),
      groups: id('groups'),
      empty: id('empty'),
      dashboard: id('dashboard'),
      viewer: id('viewer'),
      viewerBody: id('viewerBody'),
      viewerTitle: id('viewerTitle'),
      viewerBadge: id('viewerBadge'),
      viewerOpen: id('viewerOpen'),
      backBtn: id('backBtn')
    };

    els.search.addEventListener('input', function () {
      query = this.value.trim().toLowerCase();
      render();
    });
    els.categoryFilter.addEventListener('change', function () {
      categoryFilter = this.value;
      render();
    });
    els.tagFilter.addEventListener('change', function () {
      tagFilter = this.value;
      render();
    });
    els.contBtn.addEventListener('click', function () {
      var ids = getRecentIds();
      if (ids.length) openById(ids[0], true);
    });
    els.backBtn.addEventListener('click', closeViewer);
    document.addEventListener('keydown', onKey);
    window.addEventListener('hashchange', routeFromHash);

    loadManifest();
  }

  function id(x) { return document.getElementById(x); }

  /* ---------- data ---------- */

  function loadManifest() {
    fetch('manifest.json', { cache: 'no-cache' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        manifest = data && Array.isArray(data.materials) ? data : { materials: [] };
        manifest.materials.forEach(function (m) { byId[m.id] = m; });
        var visible = visibleMaterials();
        els.brandCount.textContent = visible.length
          ? visible.length + (visible.length === 1 ? ' item' : ' items')
          : '';
        buildControls();
        render();
        routeFromHash();
      })
      .catch(function () {
        els.groups.innerHTML = '';
        els.empty.hidden = false;
        els.empty.textContent = 'Could not load manifest.json. Run "node scripts/build-manifest.js" and serve the site over http.';
      });
  }

  function visibleMaterials() {
    return manifest.materials.filter(function (m) { return !m.hidden; });
  }

  function categoryOf(m) { return m.category || UNCATEGORIZED; }

  /* ---------- recent ---------- */

  function getRecentIds() {
    try {
      var v = JSON.parse(localStorage.getItem(RECENT_KEY));
      return Array.isArray(v) ? v : [];
    } catch (_) { return []; }
  }

  function pushRecent(mid) {
    var list = getRecentIds().filter(function (x) { return x !== mid; });
    list.unshift(mid);
    list = list.slice(0, RECENT_MAX);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch (_) {}
  }

  function recentMaterials() {
    return getRecentIds().map(function (mid) {
      var m = byId[mid];
      return m && !m.hidden ? m : null;
    }).filter(Boolean);
  }

  /* ---------- controls ---------- */

  function buildControls() {
    var visible = visibleMaterials();
    var counts = { html: 0, pdf: 0, markdown: 0 };
    var cats = {};
    var tags = {};
    visible.forEach(function (m) {
      counts[m.type] = (counts[m.type] || 0) + 1;
      cats[categoryOf(m)] = true;
      m.tags.forEach(function (t) { tags[t] = true; });
    });

    // type chips
    var defs = [{ key: 'all', label: 'All', n: visible.length }];
    CHIP_ORDER.forEach(function (t) {
      if (counts[t]) defs.push({ key: t, label: TYPE_LABEL[t], n: counts[t] });
    });
    els.chips.innerHTML = '';
    defs.forEach(function (d) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = d.label + ' ' + d.n;
      b.setAttribute('aria-pressed', String(typeFilter === d.key));
      b.addEventListener('click', function () {
        typeFilter = d.key;
        buildControls();
        render();
      });
      els.chips.appendChild(b);
    });

    categoryFilter = fillSelect(els.categoryFilter, 'All categories', Object.keys(cats).sort(), categoryFilter);
    tagFilter = fillSelect(els.tagFilter, 'All tags', Object.keys(tags).sort(), tagFilter);
  }

  function fillSelect(sel, allLabel, values, current) {
    sel.innerHTML = '';
    var all = document.createElement('option');
    all.value = 'all';
    all.textContent = allLabel;
    sel.appendChild(all);
    values.forEach(function (v) {
      var o = document.createElement('option');
      o.value = v;
      o.textContent = v;
      sel.appendChild(o);
    });
    var resolved = values.indexOf(current) !== -1 ? current : 'all';
    sel.value = resolved;
    return resolved;
  }

  function filtersActive() {
    return !!query || typeFilter !== 'all' || categoryFilter !== 'all' || tagFilter !== 'all';
  }

  function matches(m) {
    if (typeFilter !== 'all' && m.type !== typeFilter) return false;
    if (categoryFilter !== 'all' && categoryOf(m) !== categoryFilter) return false;
    if (tagFilter !== 'all' && m.tags.indexOf(tagFilter) === -1) return false;
    if (!query) return true;
    var hay = (m.title + ' ' + (m.description || '') + ' ' + m.filename + ' ' + m.folder + ' ' + (m.category || '') + ' ' + m.tags.join(' ')).toLowerCase();
    return hay.indexOf(query) !== -1;
  }

  /* ---------- dashboard ---------- */

  function render() {
    var list = visibleMaterials().filter(matches);

    renderContinue();
    renderRecent();
    renderGroups(list);

    els.empty.hidden = list.length !== 0;
    els.empty.textContent = filtersActive() ? 'No materials match your search.' : 'No materials found.';
  }

  function renderContinue() {
    // The most recent pick always sits at the top for one-click "resume".
    // Hidden while any filter/search is active so it never contradicts the results.
    var recents = recentMaterials();
    if (recents.length && !filtersActive()) {
      var m = recents[0];
      els.cont.hidden = false;
      els.contTitle.textContent = m.title;
      els.contDesc.textContent = m.description || (TYPE_LABEL[m.type] || '') + ' · ' + categoryOf(m);
    } else {
      els.cont.hidden = true;
    }
  }

  function renderRecent() {
    var recents = recentMaterials();
    if (recents.length && !filtersActive()) {
      els.recent.hidden = false;
      els.recentGrid.innerHTML = '';
      recents.forEach(function (m) { els.recentGrid.appendChild(makeCard(m)); });
    } else {
      els.recent.hidden = true;
    }
  }

  function renderGroups(list) {
    els.groups.innerHTML = '';

    if (filtersActive()) {
      if (list.length) els.groups.appendChild(block('Results (' + list.length + ')', list));
      return;
    }

    var byCat = {};
    var order = [];
    list.forEach(function (m) {
      var c = categoryOf(m);
      if (!byCat[c]) { byCat[c] = []; order.push(c); }
      byCat[c].push(m);
    });
    order.sort(function (a, b) { return a.localeCompare(b); });
    order.forEach(function (c) {
      els.groups.appendChild(block(c, byCat[c]));
    });
  }

  function block(title, items) {
    var section = document.createElement('section');
    section.className = 'block';
    var h = document.createElement('h2');
    h.className = 'block-title';
    h.textContent = title;
    section.appendChild(h);
    var grid = document.createElement('div');
    grid.className = 'grid';
    items.forEach(function (m) { grid.appendChild(makeCard(m)); });
    section.appendChild(grid);
    return section;
  }

  function makeCard(m) {
    var card = document.createElement('button');
    card.type = 'button';
    card.className = 'card';
    card.setAttribute('data-id', m.id);

    var top = document.createElement('span');
    top.className = 'card-top';
    var badge = document.createElement('span');
    badge.className = 'badge';
    badge.setAttribute('data-type', m.type);
    badge.textContent = TYPE_LABEL[m.type] || m.type;
    top.appendChild(badge);
    if (m.category) {
      var cat = document.createElement('span');
      cat.className = 'card-cat';
      cat.textContent = m.category;
      top.appendChild(cat);
    }
    card.appendChild(top);

    var title = document.createElement('span');
    title.className = 'card-title';
    title.textContent = m.title;
    card.appendChild(title);

    if (m.description) {
      var desc = document.createElement('span');
      desc.className = 'card-desc';
      desc.textContent = m.description;
      card.appendChild(desc);
    }

    if (m.tags.length) {
      var tagWrap = document.createElement('span');
      tagWrap.className = 'card-tags';
      m.tags.forEach(function (t) {
        var tag = document.createElement('span');
        tag.className = 'tag';
        tag.textContent = t;
        tagWrap.appendChild(tag);
      });
      card.appendChild(tagWrap);
    }

    var meta = document.createElement('span');
    meta.className = 'card-meta';
    meta.textContent = [m.folder, fmtSize(m.size)].filter(Boolean).join(' · ');
    card.appendChild(meta);

    card.addEventListener('click', function () { openById(m.id, true); });
    return card;
  }

  function fmtSize(bytes) {
    if (!bytes) return '';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(bytes < 10240 ? 1 : 0) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
  }

  /* ---------- routing ---------- */

  function routeFromHash() {
    var mid = (location.hash || '').replace(/^#/, '');
    try { mid = decodeURIComponent(mid); } catch (_) { mid = ''; }
    if (mid && byId[mid]) {
      pushRecent(mid);
      renderViewer(byId[mid]);
    } else {
      closeViewer();
    }
  }

  function openById(mid, push) {
    var m = byId[mid];
    if (!m) return;
    if (push) {
      var target = '#' + encodeURIComponent(mid);
      if (location.hash !== target) { location.hash = target; return; } // hashchange renders
    }
    pushRecent(mid);
    renderViewer(m);
  }

  function closeViewer() {
    els.viewer.hidden = true;
    els.dashboard.hidden = false;
    els.viewerBody.innerHTML = '';
    if (location.hash) {
      history.replaceState(null, '', location.pathname + location.search);
    }
    render();
  }

  /* ---------- viewer ---------- */

  function renderViewer(m) {
    els.dashboard.hidden = true;
    els.viewer.hidden = false;
    els.viewerTitle.textContent = m.title;
    els.viewerBadge.textContent = TYPE_LABEL[m.type] || m.type;
    els.viewerBadge.setAttribute('data-type', m.type);
    // Markdown has no native browser rendering, so "open in new tab" must point
    // back at the app's own rendered view (via the deep link) instead of the raw .md file.
    els.viewerOpen.href = m.type === 'markdown'
      ? '#' + encodeURIComponent(m.path)
      : encodeURI(m.path);
    els.viewerBody.scrollTop = 0;

    if (m.type === 'html') renderHtml(m);
    else if (m.type === 'pdf') renderPdf(m);
    else if (m.type === 'markdown') renderMarkdown(m);
    else els.viewerBody.innerHTML = '<p class="status">Unsupported file type.</p>';
  }

  function renderHtml(m) {
    var body = els.viewerBody;
    body.className = 'viewer-body flush';
    body.innerHTML = '';
    var frame = document.createElement('iframe');
    frame.className = 'frame';
    frame.setAttribute('title', m.title);
    frame.setAttribute('sandbox', 'allow-scripts allow-popups allow-forms allow-modals allow-downloads');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    frame.src = encodeURI(m.path);
    body.appendChild(frame);
  }

  function renderPdf(m) {
    var body = els.viewerBody;
    body.className = 'viewer-body';
    if (!window.pdfjsLib) {
      body.innerHTML = '<p class="status">PDF viewer could not be loaded (check your connection).</p>';
      return;
    }
    body.innerHTML = '<p class="status">Loading PDF…</p>';
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_BASE + 'pdf.worker.min.js';

    window.pdfjsLib.getDocument(encodeURI(m.path)).promise
      .then(function (doc) {
        body.innerHTML = '';
        var wrap = document.createElement('div');
        wrap.className = 'pdf';
        body.appendChild(wrap);
        var target = Math.min(Math.max(body.clientWidth - 32, 320), 1100);

        var chain = Promise.resolve();
        for (var p = 1; p <= doc.numPages; p++) {
          chain = chain.then(function (pageNum) {
            return doc.getPage(pageNum).then(function (page) {
              var base = page.getViewport({ scale: 1 });
              var viewport = page.getViewport({ scale: target / base.width });
              var dpr = window.devicePixelRatio || 1;
              var canvas = document.createElement('canvas');
              canvas.width = Math.floor(viewport.width * dpr);
              canvas.height = Math.floor(viewport.height * dpr);
              canvas.style.width = Math.floor(viewport.width) + 'px';
              canvas.style.height = Math.floor(viewport.height) + 'px';
              wrap.appendChild(canvas);
              return page.render({
                canvasContext: canvas.getContext('2d'),
                viewport: viewport,
                transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null
              }).promise;
            });
          }.bind(null, p));
        }
        return chain;
      })
      .catch(function () {
        body.innerHTML = '<p class="status">Could not open this PDF.</p>';
      });
  }

  function renderMarkdown(m) {
    var body = els.viewerBody;
    body.className = 'viewer-body';
    body.innerHTML = '<p class="status">Loading…</p>';

    fetch(encodeURI(m.path))
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
      })
      .then(function (text) {
        text = text.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\s*(?:\r?\n|$)/, '');
        text = stripUnresolvedImages(text);
        var html;
        if (window.marked) html = window.marked.parse(text, { gfm: true });
        else html = '<pre>' + escapeHtml(text) + '</pre>';
        if (window.DOMPurify) html = window.DOMPurify.sanitize(html, { ADD_ATTR: ['target'] });
        body.innerHTML = '<article class="markdown">' + html + '</article>';
        resolveRelativeUrls(body.querySelector('.markdown'), m.path);
      })
      .catch(function () {
        body.innerHTML = '<p class="status">Could not open this file.</p>';
      });
  }

  function stripUnresolvedImages(text) {
    // Export tools often emit reference-style images like "![][image1]" whose
    // "[image1]: ..." definitions never made it into the file. marked renders
    // those as literal text. Drop the ones with no matching definition.
    var defined = {};
    text.replace(/^\s*\[([^\]]+)\]:\s*\S+/gm, function (_, ref) {
      defined[ref.toLowerCase()] = true;
      return '';
    });
    return text.replace(/!\[([^\]]*)\]\[([^\]]*)\]/g, function (whole, alt, ref) {
      var key = (ref || alt || '').toLowerCase();
      return defined[key] ? whole : '';
    });
  }

  function resolveRelativeUrls(root, filePath) {
    if (!root) return;
    var dir = filePath.replace(/[^/]*$/, '');
    root.querySelectorAll('img[src], a[href]').forEach(function (el) {
      var attr = el.tagName === 'IMG' ? 'src' : 'href';
      var val = el.getAttribute(attr);
      if (!val || /^(?:[a-z]+:|\/|#|data:)/i.test(val)) return;
      el.setAttribute(attr, encodeURI(dir + val));
    });
  }

  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- keyboard ---------- */

  function onKey(e) {
    if (e.key === 'Escape' && !els.viewer.hidden) {
      closeViewer();
      return;
    }
    var t = e.target;
    var typing = t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    if (e.key === '/' && els.viewer.hidden && !typing) {
      e.preventDefault();
      els.search.focus();
    }
  }
})();
