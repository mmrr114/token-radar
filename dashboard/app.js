// Token Radar's dark dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and
// renders the ranked board, a filterable table, a per-protocol detail drawer with the model's own
// inputs and the farm plan board.json carries for that row. No network: every byte it shows is in
// data.js. The farm plan is shown exactly as the model wrote it, never regenerated in the page.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  // The model in one function: the page recomputes a row from the snapshot figures and checks the
  // number board.json carries, so the page's code and the board's data are visibly the same arithmetic.
  var CAT_MULT = {
    'Risk Curators': 1.15, 'Chain': 1.15, 'RWA': 1.1, 'Onchain Capital Allocator': 1.1,
    'Yield': 1.05, 'Basis Trading': 1.05, 'Dexs': 0.95, 'Derivatives': 0.95,
    'Insurance': 0.95, 'Payments': 0.95, 'Staking Pool': 0.9,
    'Governance Incentives': 0.9, 'Stablecoin Wrapper': 0.9
  };
  function impliedOf(row, model) {
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var maturity = model.maturity_floor + model.maturity_range * (1 - Math.exp(-Math.max(age, 0) / model.age_half_life));
    var chainMult = 1 + model.chain_step * Math.min((row.chains || []).length, model.chain_cap);
    var scaleMult = Math.min(1, Math.max(model.scale_floor, Math.pow(row.tvl_usd / model.scale_ref, model.scale_exponent)));
    var catMult = CAT_MULT[row.category] || 1;
    return Math.max(1, Math.round(row.tvl_usd * model.base_multiple * catMult * growthMult * chainMult * maturity * scaleMult));
  }

  // The value breakdown: the TVL base, then each multiplier in turn with the running value, so the
  // detail view shows how the implied value is reached instead of only the total. The row's stored
  // multipliers are rounded to four decimals, so the last step carries the board's own figure.
  function breakdownOf(row, model) {
    var steps = [];
    var running = row.tvl_usd * model.base_multiple;
    steps.push({ label: 'TVL base', factor: model.base_multiple, value: Math.round(running) });
    var factors = [
      ['Category', row.category_multiple],
      ['Seven-day growth', row.growth_multiplier],
      ['Chain breadth', row.chain_multiplier],
      ['Maturity', row.maturity_multiplier],
      ['Scale', row.scale_multiplier]
    ];
    factors.forEach(function (f) {
      running = running * f[1];
      steps.push({ label: f[0], factor: f[1], value: Math.round(running) });
    });
    steps[steps.length - 1].value = row.implied_value_usd;
    return steps;
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' },
        el('span', { class: 'mark', 'aria-hidden': 'true' }),
        el('div', null,
          el('div', { class: 'brand-name', text: 'Token Radar' }),
          el('div', { class: 'brand-sub', text: 'Pre-token protocols, ranked before the token exists' })
        )
      ),
      el('div', { class: 'top-meta' },
        el('span', null, 'Snapshot ', el('b', { text: DATA.as_of })),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', null, 'Model ', el('b', { text: DATA.model_version }))
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor. Implied value is a model, not a promise.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) }))
      )
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    var filtered = state.q.trim() !== '' || state.category !== 'all';
    var count = state.tab === 'pre-token'
      ? el('span', { class: 'count', 'aria-live': 'polite' }, el('b', { text: String(rows().length) }), ' of ' + DATA.board_size + ' rows shown')
      : el('span', { class: 'count', 'aria-live': 'polite' }, el('b', { text: String(DATA.live.length) }), ' live-token protocols, set aside');
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('span', { class: 'field-label', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      filtered && state.tab === 'pre-token'
        ? el('button', { class: 'clear-chip', type: 'button', text: 'Clear filters x', onclick: function () { state.q = ''; state.category = 'all'; writeHash(); render(); } })
        : null,
      count
    );
  }

  // A sortable column head: the active sort carries a filled arrow and aria-sort, the rest a
  // faint idle arrow so the affordance is visible before anyone hovers.
  function sortHeader(key, label, numeric) {
    var active = state.sort === key;
    return el('th', {
        scope: 'col',
        'class': numeric ? 'r' : null,
        'aria-sort': active ? (state.dir < 0 ? 'descending' : 'ascending') : null
      },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        el('span', { 'class': active ? 'arrow' : 'arrow-idle', 'aria-hidden': 'true', text: active ? (state.dir < 0 ? '▼' : '▲') : '↕' })
      )
    );
  }

  // "Risk Curators · Base, Ethereum +9 more" — the first two chains plus a count of the rest.
  function chainLine(row) {
    var chains = row.chains || [];
    var shown = chains.slice(0, 2).join(', ');
    var rest = chains.length - 2;
    return (row.category || 'Other') + ' · ' + (shown || 'unnamed chain') + (rest > 0 ? ' +' + rest + ' more' : '');
  }

  function growthPill(change) {
    if (change === null || change === undefined) return el('span', { class: 'pill flat', text: 'n/a' });
    return el('span', { class: 'pill ' + (change > 0 ? 'pos' : change < 0 ? 'neg' : 'flat'), text: fmtPct(change) });
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; writeHash(); render(); } })
      ));
    }
    var max = list.reduce(function (m, r) { return Math.max(m, r.implied_value_usd); }, 1);
    var tbody = el('tbody');
    list.forEach(function (r) {
      var nameCell = el('div', { class: 'name' },
        el('span', { class: 'name-line' },
          el('b', { text: r.name }),
          r.watchlist
            ? el('span', { class: 'tag', text: 'WATCHLIST' })
            : el('span', { class: 'tag early', text: 'EARLY' })
        ),
        el('span', { class: 'sub', text: chainLine(r) })
      );
      var tr = el('tr', {
        'class': r.rank <= 3 ? 'top3' : null,
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        'aria-label': 'Rank ' + r.rank + ', ' + r.name + ', implied value ' + fmtUsd(r.implied_value_usd) + '. Open details.',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', null, el('span', { class: 'rank-badge', text: String(r.rank) })),
        el('td', null, nameCell),
        el('td', { class: 'num r', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'r' }, growthPill(r.change_7d)),
        el('td', { class: 'num r', text: fmtAge(r.age_days) }),
        el('td', { class: 'r' }, el('div', { class: 'implied' },
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) }),
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(2, Math.round((r.implied_value_usd / max) * 100)) + '%' }))
        )),
        el('td', null, el('span', { class: 'status', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { text: 'Pre-token protocols, strongest implied value first. The bar is each value against the strongest row shown. Select a row for its model inputs and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL', true),
            sortHeader('growth', '7d', true),
            sortHeader('age', 'Age', true),
            sortHeader('implied', 'Implied value', true),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', null, el('span', { class: 'status live', text: 'live' })),
        el('td', null, el('div', { class: 'name' }, el('span', { class: 'name-line' }, el('b', { text: r.name })), el('span', { class: 'sub', text: chainLine(r) }))),
        el('td', { class: 'num r', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'r' }, growthPill(r.change_7d)),
        el('td', { class: 'num r', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status live', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking, never mixed into it.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', 'class': 'r', text: 'TVL' }), el('th', { scope: 'col', 'class': 'r', text: '7d' }), el('th', { scope: 'col', 'class': 'r', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( tvl_usd x ' + m.base_multiple + ' x category (' + 'risk curators and chains 1.15, RWA and allocators 1.10, yield and basis 1.05, DEX and derivatives 0.95, staking and governance 0.90, else 1.00' + ') x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (1 + ' + m.chain_step + ' x min(chains, ' + m.chain_cap + ')) x (' + m.maturity_floor + ' + ' + m.maturity_range + ' x (1 - exp(-age_days / ' + m.age_half_life + '))) x clamp((tvl_usd / ' + m.scale_ref + ') ^ ' + m.scale_exponent + ', ' + m.scale_floor + ', 1) )'
      ),
      el('p', { class: 'sub', text: 'TVL and seven-day growth come from the snapshot. Age is the time since the protocol was first listed, the best record of how long it has run with no token; an unlisted age uses ' + m.unknown_age_days + ' days. Chain breadth counts the chains the protocol runs on. The scale term prices mega-TVL nearer book value. The early radar is every pre-token protocol below the watchlist floor, by TVL, and the live-token protocols are set aside with their market caps shown.' })
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = row.farm_steps || [];
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (row.watchlist ? '  ·  Watchlist' : '') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    var recomputed = impliedOf(row, DATA.model);
    dialog.appendChild(el('div', { class: 'hero' },
      el('div', null,
        el('div', { class: 'hero-label', text: 'Implied value · model ' + DATA.model_version }),
        el('div', { class: 'hero-value', text: fmtUsd(row.implied_value_usd) })
      ),
      el('p', { class: 'hero-note', text: 'One function scores every protocol; no name is special-cased. An estimate, not a price.' })
    ));
    dialog.appendChild(el('div', { class: 'stat-grid' },
      el('div', { class: 'stat' }, el('span', { text: 'TVL' }), el('b', { text: fmtUsd(row.tvl_usd) })),
      el('div', { class: 'stat' }, el('span', { text: '7d growth' }), el('b', { 'class': row.change_7d === null ? '' : row.change_7d >= 0 ? 'pos' : 'neg', text: fmtPct(row.change_7d) })),
      el('div', { class: 'stat' }, el('span', { text: 'Age' }), el('b', { text: fmtAge(row.age_days) })),
      el('div', { class: 'stat' }, el('span', { text: 'Chains' }), el('b', { text: String((row.chains || []).length) }))
    ));
    var stepsBreak = breakdownOf(row, DATA.model);
    var breakMax = stepsBreak.reduce(function (m, s) { return Math.max(m, s.value); }, 1);
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'How the value is built' }),
      el('div', { class: 'breakdown' }, stepsBreak.map(function (s, i) {
        var last = i === stepsBreak.length - 1;
        return el('div', { class: 'break-row' + (last ? ' final' : '') },
          el('span', { class: 'break-label' }, (last ? 'Implied value' : s.label) + '  ', el('b', { text: 'x ' + s.factor })),
          el('span', { class: 'num', text: fmtUsd(s.value) }),
          el('div', { class: 'break-bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(2, Math.round((s.value / breakMax) * 100)) + '%' }))
        );
      })),
      el('p', { class: 'note', text: 'Each step multiplies the running value by one factor from the snapshot figures. The page recomputes this row from those figures as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ' — the same number board.json carries, so the page and the board are the same arithmetic.' : ' — which differs from the board, so the data would be stale.') })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan — ' + steps.length + ' steps, with cost and time' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function footer() {
    return el('footer', { class: 'foot' },
      el('span', { text: 'Snapshot ' + DATA.as_of + ' · DefiLlama protocol index · model ' + DATA.model_version }),
      el('span', { text: DATA.watchlist_size + ' watchlist + ' + DATA.early_size + ' early pre-token rows ranked; ' + DATA.live_size + ' live-token protocols set aside, never ranked.' }),
      el('span', { text: 'Implied value is a model output, not a price or a promise of an airdrop.' })
    );
  }

  function render() {
    // Rebuilding the page on each keystroke would drop the caret; remember where focus was
    // (the search box above all) and put it back with its selection after the rebuild.
    var active = document.activeElement;
    var focusId = active && active.id ? active.id : null;
    var selStart = focusId && typeof active.selectionStart === 'number' ? active.selectionStart : null;
    var selEnd = focusId && typeof active.selectionEnd === 'number' ? active.selectionEnd : null;
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    shell.appendChild(footer());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
    if (focusId) {
      var next = document.getElementById(focusId);
      if (next) {
        next.focus();
        if (selStart !== null && typeof next.setSelectionRange === 'function') {
          try { next.setSelectionRange(selStart, selEnd); } catch (e) { /* select elements refuse ranges */ }
        }
      }
    }
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
