// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and
// renders the evidence first — the universe funnel, the top pick, the held-out checks — then
// the ranked board, a per-protocol detail view with the model's own arithmetic, the live set,
// the set-aside products, and the model panel. No network: every byte it shows is in data.js.
//
// The page recomputes each row's implied value and farm tiers from the same figures the model
// used (category intercept and slope, growth, maturity, TVL share), so the board's numbers
// and the page's arithmetic are visibly the same. Farm steps ship with the data, byte for
// byte the strings board.json carries.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', value: 'all', odds: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null, view: null };
  var M = DATA.model;
  var C = DATA.counts;
  var V = DATA.validation;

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
  function fmtOdds(o) { return Math.round(o * 100) + '%'; }

  // The model in two functions: the page recomputes a row from the snapshot figures the model
  // shipped with it, so the board's number and the page's arithmetic can be compared on sight.
  function impliedOf(row) {
    var raw = Math.exp(row.category_intercept + row.category_slope * Math.log(Math.max(1, row.tvl_usd)));
    var multiple = Math.min(M.multiple_cap, Math.max(M.multiple_floor, raw / Math.max(1, row.tvl_usd)));
    var growth = Math.min(M.growth_cap, Math.max(M.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + M.growth_weight * Math.tanh(growth / M.growth_scale);
    var age = row.age_days === null || row.age_days === undefined ? DATA.unknown_age_days : row.age_days;
    var maturity = M.maturity_floor + M.maturity_range * (Math.log1p(Math.min(Math.max(age, 0), M.maturity_days)) / Math.log1p(M.maturity_days));
    return Math.max(1, Math.round(row.tvl_usd * multiple * growthMult * maturity));
  }
  function tiersOf(row) {
    var weeks = Math.ceil(row.hold_days / 7);
    var gasTotal = Math.round(row.gas_per_tx * (3 + weeks) * 100) / 100;
    return [100, 500, 2500].map(function (capital) {
      var share = capital / (row.tvl_usd + capital);
      var slice = function (v) { return Math.round(share * v * 100) / 100; };
      return {
        capital: capital,
        tvl_share_pct: Math.round(share * 100 * 1e4) / 1e4,
        slice_low: slice(row.value_range[0]),
        slice_mid: slice(row.implied_value_usd),
        slice_high: slice(row.value_range[1]),
        gas_total: gasTotal,
        net_mid: Math.round((slice(row.implied_value_usd) - gasTotal) * 100) / 100
      };
    });
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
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

  // --- state -------------------------------------------------------------------------------
  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('value')) state.value = params.get('value');
    if (params.get('odds')) state.odds = params.get('odds');
    if (params.get('tab')) state.tab = params.get('tab');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('view')) state.view = params.get('view');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.value !== 'all') params.set('value', state.value);
    if (state.odds !== 'all') params.set('odds', state.odds);
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    if (state.view) params.set('view', state.view);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  function clearFilters() {
    state.q = ''; state.category = 'all'; state.chain = 'all'; state.value = 'all'; state.odds = 'all';
    writeHash(); render();
  }
  function resetState() {
    state.q = ''; state.category = 'all'; state.chain = 'all'; state.value = 'all'; state.odds = 'all';
    state.tab = 'pre-token'; state.sort = 'implied'; state.dir = -1; state.selected = null; state.view = null;
  }

  var VALUE_BANDS = [
    { value: 'all', label: 'Any value', test: function () { return true; } },
    { value: 'billion', label: '$100M and up', test: function (v) { return v >= 1e8; } },
    { value: 'ten', label: '$10M – $100M', test: function (v) { return v >= 1e7 && v < 1e8; } },
    { value: 'under', label: 'Under $10M', test: function (v) { return v < 1e7; } }
  ];
  var ODDS_BANDS = [
    { value: 'all', label: 'Any odds', test: function () { return true; } },
    { value: 'high', label: '60% and up', test: function (o) { return o >= 0.6; } },
    { value: 'mid', label: '40% – 60%', test: function (o) { return o >= 0.4 && o < 0.6; } },
    { value: 'low', label: 'Under 40%', test: function (o) { return o < 0.4; } }
  ];
  function bandOf(bands, value) {
    for (var i = 0; i < bands.length; i++) if (bands[i].value === value) return bands[i];
    return bands[0];
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    var vb = bandOf(VALUE_BANDS, state.value);
    var ob = bandOf(ODDS_BANDS, state.odds);
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (!vb.test(r.implied_value_usd)) return false;
      if (!ob.test(r.launch_odds)) return false;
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
      else if (key === 'odds') { av = a.launch_odds; bv = b.launch_odds; }
      else if (key === 'rank') { av = -a.rank; bv = -b.rank; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  // --- sections ------------------------------------------------------------------------------
  function masthead() {
    var top = DATA.rows[0];
    return el('div', { class: 'masthead' },
      el('div', { class: 'top' },
        el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
        el('div', { class: 'top-meta' },
          el('span', null, 'Snapshot ', el('b', { text: DATA.as_of })),
          el('span', null, 'Watchlist floor ', el('b', { text: '$' + Math.round(DATA.floor_usd / 1e6) + 'M TVL' })),
          el('span', null, 'Model ', el('b', { text: DATA.model_version }))
        )
      ),
      el('h1', { text: 'Which pre-token protocol is worth farming next?' }),
      el('p', { class: 'lede-text' },
        'Every protocol in the sealed snapshot is accounted for below: the ones whose token already trades, the wrapped and staked products of those tokens, and the ' + C.ranked + ' that record no token at all. Those ' + C.ranked + ' are ranked by an implied value from a size curve fit to the market itself, each with peer launch odds, a bootstrap rank range, and a costed farm plan. ',
        el('b', { text: top ? 'Top of the board: ' + top.name + ' at ' + fmtUsd(top.implied_value_usd) + ' (rank range ' + top.rank_range[0] + '–' + top.rank_range[1] + ').' : '' })
      ),
      el('div', { class: 'funnel' },
        el('span', null, el('b', { text: String(C.protocols) }), ' protocols in the snapshot'),
        el('span', null, el('b', { text: String(C.live) }), ' already trade — set aside'),
        el('span', null, el('b', { text: String(C.no_token) }), ' record no token'),
        el('span', null, el('b', { text: String(C.excluded_products) }), ' of those are wrapped/staked products — set aside'),
        el('span', { class: 'hot' }, el('b', { text: String(C.ranked) }), ' ranked, watchlist ' + C.watchlist + '/' + C.watchlist)
      )
    );
  }

  function stats() {
    var bt = V.backtest;
    return el('div', { class: 'stats' },
      el('div', { class: 'stat' }, el('span', { text: 'Pre-token universe ranked' }), el('b', { text: String(C.ranked) }), el('small', { text: 'watchlist ' + C.watchlist + ' / ' + C.watchlist + ' covered, every row a snapshot protocol' })),
      el('div', { class: 'stat' }, el('span', { text: 'Size curve' }), el('b', { text: DATA.curve.slope.toFixed(2) + ' slope' }), el('small', { text: 'Huber log-log fit over ' + DATA.curve.n + ' live comparables, per-category lines shrunk to it' })),
      el('div', { class: 'stat' }, el('span', { text: 'Held-out backtest' }), el('b', { text: '×' + Math.exp(bt.median_abs_log_error).toFixed(2) }), el('small', { text: 'typical held-out prediction error; ' + Math.round(bt.within_2x_share * 100) + '% land within 2× (' + bt.n_test + ' held out)' })),
      el('div', { class: 'stat' }, el('span', { text: 'Launch-odds AUC' }), el('b', { text: V.odds.auc.toFixed(3) }), el('small', { text: 'held-out, ' + V.odds.n_test + ' protocols; 0.5 is a coin flip, calibration ' + Math.round(V.odds.mean_predicted * 100) + '% predicted vs ' + Math.round(V.odds.observed_rate * 100) + '% observed' }))
    );
  }

  function topPick() {
    var top = DATA.rows[0];
    if (!top) return null;
    return el('section', { class: 'top-pick' },
      el('div', null,
        el('span', { class: 'kicker', text: 'Top pick · rank 1 of ' + C.ranked }),
        el('h2', { text: top.name }),
        el('p', { class: 'sub', text: (top.category || 'Other') + ' on ' + (top.chains && top.chains.length ? top.chains.join(', ') : 'an unnamed chain') + ' · listed ' + (top.listed_at || 'on an unknown date') + ' · records no token' + (top.on_watchlist ? ' · on the watchlist' : '') }),
        el('div', { class: 'nums' },
          el('div', null, el('span', { text: 'Implied value' }), el('b', { text: fmtUsd(top.implied_value_usd) })),
          el('div', null, el('span', { text: 'Value range (p10–p90)' }), el('b', { text: fmtUsd(top.value_range[0]) + ' – ' + fmtUsd(top.value_range[1]) })),
          el('div', null, el('span', { text: 'Rank range' }), el('b', { text: top.rank_range[0] + ' – ' + top.rank_range[1] })),
          el('div', null, el('span', { text: 'Launch odds' }), el('b', { text: fmtOdds(top.launch_odds) })),
          el('div', null, el('span', { text: 'TVL' }), el('b', { text: fmtUsd(top.tvl_usd) }))
        )
      ),
      el('button', { class: 'button ghost-light', type: 'button', text: 'Open its farm plan', onclick: function () { openDetail(top.slug); } })
    );
  }

  function method() {
    var steps = [
      ['1 · Size curve', 'A Huber fit of log market cap on log TVL over ' + DATA.curve.n + ' live comparables; each category keeps its own line, shrunk toward the global one.'],
      ['2 · Growth & age', 'A tanh tilt from the 7-day TVL change and a log-age maturity term: time run with no token counts, with diminishing returns.'],
      ['3 · Launch odds', 'The share of similar-age, similar-size peers that already record a token, with the category rate as prior. Held-out AUC ' + V.odds.auc.toFixed(3) + '.'],
      ['4 · Rank ranges', M.bootstrap_runs + ' deterministic bootstrap refits of the curve; every row carries its p10–p90 rank and value, not a point alone.']
    ];
    return el('div', { class: 'method' }, steps.map(function (s) {
      var at = s[0].indexOf(' · ');
      return el('div', null,
        el('b', null, el('span', { class: 'step-n', text: s[0].slice(0, at) }), s[0].slice(at)),
        el('p', { text: s[1] })
      );
    }));
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    function select(id, label, options, current, apply) {
      var node = el('select', { id: id, 'aria-label': label },
        options.map(function (o) { return el('option', { value: o.value, text: o.label, selected: o.value === current ? 'selected' : null }); })
      );
      node.addEventListener('change', function () { apply(node.value); writeHash(); render(); });
      return el('div', { class: 'field' }, el('label', { for: id, text: label }), node);
    }
    function tabButton(tab, label) {
      return el('button', { type: 'button', 'aria-pressed': state.tab === tab ? 'true' : 'false', text: label, onclick: function () { state.tab = tab; writeHash(); render(); } });
    }
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      select('category', 'Category', [{ value: 'all', label: 'All categories' }].concat(categories.map(function (c) { return { value: c, label: c }; })), state.category, function (v) { state.category = v; }),
      select('chain', 'Chain', [{ value: 'all', label: 'All chains' }].concat(chains.map(function (c) { return { value: c, label: c }; })), state.chain, function (v) { state.chain = v; }),
      select('value', 'Implied value', VALUE_BANDS, state.value, function (v) { state.value = v; }),
      select('odds', 'Launch odds', ODDS_BANDS, state.odds, function (v) { state.odds = v; }),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Universe' }), el('div', { class: 'tabs' },
        tabButton('pre-token', 'Pre-token'),
        tabButton('live', 'Live token'),
        tabButton('aside', 'Set aside')
      )),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' of ' + C.ranked + ' rows shown' : state.tab === 'live' ? DATA.live.length + ' largest live-token protocols' : DATA.excluded.length + ' wrapped/staked products set aside' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category, chain, value or odds band to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: clearFilters })
      ));
    }
    var max = DATA.rows[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        class: 'clickable',
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'rank-cell' },
          el('span', { class: 'rank' + (r.rank <= 3 ? ' top3' : ''), text: String(r.rank) }),
          el('small', { text: r.rank_range[0] + '–' + r.rank_range[1] })
        ),
        el('td', null, el('div', { class: 'name' },
          el('b', null, r.name, r.on_watchlist ? el('span', { class: 'watch-dot', title: 'On the watchlist' }) : null),
          el('span', { class: 'sub', text: (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') + (r.on_watchlist ? ' · watchlist' : '') })
        )),
        el('td', null, el('span', { class: 'chip', text: r.category || 'Other' })),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'meter-cell' },
          el('div', { class: 'meter amber', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.round(r.launch_odds * 100) + '%' })),
          el('span', { class: 'num', text: fmtOdds(r.launch_odds) })
        )),
        el('td', null, el('div', { class: 'meter-cell' },
          el('div', null,
            el('div', { class: 'meter', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
            el('small', { text: fmtUsd(r.value_range[0]) + ' – ' + fmtUsd(r.value_range[1]) })
          ),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('span', { class: 'status', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Rank and value carry their bootstrap p10–p90 ranges; the amber dot marks the watchlist. Select a row for its model, odds and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('rank', 'Rank'),
            sortHeader('name', 'Protocol'),
            el('th', { scope: 'col', text: 'Category' }),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('odds', 'Launch odds'),
            sortHeader('implied', 'Implied value'),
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
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', null, el('span', { class: 'chip', text: r.category || 'Other' })),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'num', text: r.ratio === null ? 'n/a' : r.ratio.toFixed(3) + 'x' })
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Live token: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking — and the ' + C.comparables + ' of them that are not wrapped products are the comparables the size curve is fit on.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Mcap / TVL' }))),
          tbody
        )
      )
    );
  }

  function asideTable() {
    var tbody = el('tbody');
    DATA.excluded.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', null, el('span', { class: 'status aside', text: 'set aside' })),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: r.slug }))),
        el('td', null, el('span', { class: 'chip', text: r.category || 'Other' })),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'sub', text: r.reason })
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Set aside: these protocols record no token of their own, but each is a wrapped, staked or bridged product of a token that already trades — the same rule that builds the watchlist, applied at every size. Ranking them as pre-token would farm a token that exists under another name, so the radar names them here instead of hiding them.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: 'Why set aside' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var bt = V.backtest;
    var od = V.odds;
    var catRows = DATA.curve.categories.slice().sort(function (a, b) { return b.multiple_at_100m - a.multiple_at_100m; }).map(function (c) {
      return el('tr', null,
        el('td', null, el('b', { text: c.category })),
        el('td', { class: 'num', text: String(c.comparable_count) }),
        el('td', { class: 'num', text: c.slope.toFixed(3) }),
        el('td', { class: 'num', text: c.median_ratio.toFixed(3) + 'x' }),
        el('td', { class: 'num', text: c.multiple_at_100m.toFixed(3) + 'x' })
      );
    });
    return el('section', { class: 'panel model' },
      el('h2', { text: 'The model, and the evidence for it' }, el('span', { class: 'tag', text: 'model ' + DATA.model_version })),
      el('p', { class: 'sub', text: 'One function scores every row, from the snapshot figures alone: TVL, the seven-day change, and how long the protocol has run with no token. No protocol name is special-cased and no row is hand-picked; the page recomputes each row from these same inputs and shows the result in its detail view.' }),
      el('div', { class: 'formula' },
        el('b', { text: 'implied = round( curve(tvl) × growth × maturity )' }),
        el('br'),
        'curve: log mcap = a' + 'cat' + ' + b' + 'cat' + ' · log tvl — Huber fit over ' + DATA.curve.n + ' comparables (global a = ' + DATA.curve.intercept.toFixed(3) + ', b = ' + DATA.curve.slope.toFixed(3) + '); each category\u2019s line shrunk toward the global one (slope n/(n+' + M.slope_shrink_k + '), intercept n/(n+' + M.intercept_shrink_k + ')); implied multiple clamped to ' + M.multiple_floor + '×–' + M.multiple_cap + '×',
        el('br'),
        'growth = 1 + ' + M.growth_weight + ' · tanh(clamp(change_7d, ' + M.growth_floor + ', ' + M.growth_cap + ') / ' + M.growth_scale + ')',
        el('br'),
        'maturity = ' + M.maturity_floor + ' + ' + M.maturity_range + ' · log1p(age_days) / log1p(' + M.maturity_days + '); an unknown age uses the snapshot\u2019s median listed age, ' + DATA.unknown_age_days + ' days',
        el('br'),
        'launch odds = (launched peers + ' + M.odds_smooth + ' · category rate) / (peers + ' + M.odds_smooth + '), peers = same age band × size band, category rate smoothed toward the global rate by ' + M.category_smooth
      ),
      el('div', { class: 'evidence' },
        el('div', { class: 'box' },
          el('h3', { text: 'Valuation backtest (held out)' }),
          el('span', { class: 'big', text: '×' + Math.exp(bt.median_abs_log_error).toFixed(2) }),
          el('p', { text: 'typical error. Every fifth comparable (' + bt.n_test + ' of ' + (bt.n_train + bt.n_test) + ') was held out, the curve refit without it, and its market cap predicted: median absolute log error ' + bt.median_abs_log_error.toFixed(3) + ', ' + Math.round(bt.within_2x_share * 100) + '% of predictions within a factor of two, and the 80% residual interval covered ' + Math.round(bt.interval80_coverage * 100) + '% of held-out protocols. The tails are fatter than the interval admits — which is why every row carries a bootstrap range instead of a point alone. The shrinkage constants were picked on this same split from a small grid, so treat the error as a lower bound.' })
        ),
        el('div', { class: 'box' },
          el('h3', { text: 'Launch odds (held out)' }),
          el('span', { class: 'big', text: 'AUC ' + od.auc.toFixed(3) }),
          el('p', { text: 'The odds table was fit on one deterministic half of the peer universe and scored on the other (' + od.n_test + ' protocols, ' + od.n_launched + ' already launched): AUC ' + od.auc.toFixed(3) + ' against a base rate of ' + Math.round(od.base_rate * 100) + '%, mean prediction ' + Math.round(od.mean_predicted * 100) + '% against ' + Math.round(od.observed_rate * 100) + '% observed. Age and size carry the signal; the category rate is the prior each cell shrinks toward. Odds say how often peers like this one already record a token — never that this one will.' })
        )
      ),
      el('h3', { text: 'Category curves' }),
      el('div', { class: 'comp-wrap' },
        el('table', null,
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', text: 'Live peers' }), el('th', { scope: 'col', text: 'Slope' }), el('th', { scope: 'col', text: 'Median mcap / TVL' }), el('th', { scope: 'col', text: 'Curve multiple at $100M' }))),
          el('tbody', null, catRows)
        )
      ),
      el('p', { class: 'sub', text: 'Uncertainty: ' + M.bootstrap_runs + ' bootstrap resamples of the ' + DATA.curve.n + ' comparables (fixed seed ' + M.bootstrap_seed + '), the curve refit and every row rescored each time; the p10–p90 of rank and value ride on each row. A protocol records no token when the snapshot carries no market cap, CoinGecko id or symbol for it — the record, not proof: a ranked protocol may still have a token the record does not carry. Implied value is this radar\u2019s own estimate, not a price and not a promise.' })
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function rangeBar(lo, hi, point, min, max, logScale) {
    var pos = function (v) {
      if (logScale) return ((Math.log(Math.max(1, v)) - Math.log(min)) / (Math.log(max) - Math.log(min))) * 100;
      return ((v - min) / (max - min)) * 100;
    };
    var left = Math.max(0, Math.min(100, pos(lo)));
    var right = Math.max(0, Math.min(100, pos(hi)));
    var at = Math.max(0, Math.min(100, pos(point)));
    return el('div', null,
      el('div', { class: 'rangebar', 'aria-hidden': 'true' },
        el('i', { style: 'left:' + left.toFixed(1) + '%;width:' + Math.max(1, right - left).toFixed(1) + '%' }),
        el('u', { style: 'left:calc(' + at.toFixed(1) + '% - 1px)' })
      ),
      el('div', { class: 'range-labels' }, el('span', { text: logScale ? fmtUsd(lo) : String(lo) }), el('span', { text: logScale ? fmtUsd(point) : String(point) }), el('span', { text: logScale ? fmtUsd(hi) : String(hi) }))
    );
  }

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var recomputed = impliedOf(row);
    var agrees = Math.abs(recomputed - row.implied_value_usd) <= 1;
    var tiers = tiersOf(row);
    var tiersAgree = tiers.every(function (t, i) { return Math.abs(t.slice_mid - row.tiers[i].slice_mid) <= 0.01; });
    var catPeers = DATA.comparables.filter(function (c) { return c.category === (row.category || 'Other'); });
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + C.ranked + ' · ' + (row.category || 'Other') + (row.on_watchlist ? ' · watchlist' : '') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: 'On ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') + ' · listed ' + (row.listed_at || 'on an unknown date') + ' · records no token' })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Curve prediction (' + (row.category || 'Other') + ' line, ' + row.comparable_count + ' live peer' + (row.comparable_count === 1 ? '' : 's') + ')' }), el('b', { text: fmtUsd(row.curve_prediction_usd) })),
        el('div', null, el('span', { text: 'Curve multiple at this TVL' }), el('b', { text: row.curve_multiple.toFixed(3) + '×' })),
        el('div', null, el('span', { text: 'Seven-day growth → multiplier' }), el('b', { text: fmtPct(row.change_7d) + ' → ' + row.growth_multiplier.toFixed(3) + '×' })),
        el('div', null, el('span', { text: 'Age with no token → maturity' }), el('b', { text: fmtAge(row.age_days) + ' → ' + row.maturity_multiplier.toFixed(3) + '×' })),
        el('div', { class: 'total' }, el('span', { text: 'Implied value' }), el('b', { text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', null,
        'Model ' + DATA.model_version + ': this page recomputes the row as ' + fmtUsd(recomputed) + ' — ',
        agrees ? el('span', { class: 'agree', text: 'the same number board.json carries' }) : el('span', { text: 'which differs from the board, so the data would be stale' }),
        '. An estimate, not a price.'
      )
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Uncertainty (' + M.bootstrap_runs + ' bootstrap refits)' }),
      el('p', { text: 'Rank range, p10–p90 across resampled curves (marker: the board rank):' }),
      rangeBar(row.rank_range[0], row.rank_range[1], row.rank, 1, C.ranked, false),
      el('p', { text: 'Implied value range, p10–p90 (log scale):' }),
      rangeBar(row.value_range[0], row.value_range[1], row.implied_value_usd, Math.max(1, row.value_range[0] / 4), row.value_range[1] * 4, true)
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Launch odds' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Peers of similar age and size' }), el('b', { text: String(row.peer_count) })),
        el('div', null, el('span', { text: 'Of those, already record a token' }), el('b', { text: String(row.peer_launched) })),
        el('div', null, el('span', { text: (row.category || 'Other') + ' base rate (prior)' }), el('b', { text: fmtOdds(row.category_base_rate) })),
        el('div', { class: 'total' }, el('span', { text: 'Launch odds' }), el('b', { text: fmtOdds(row.launch_odds) }))
      ),
      el('p', { text: 'How often peers like this one already record a token, smoothed toward the category rate. Held-out AUC ' + V.odds.auc.toFixed(3) + '. It is a peer frequency, never a prediction about this protocol.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm economics (scenario arithmetic)' }),
      el('p', { text: 'Hold ' + row.hold_days + ' days; gas about $' + row.gas_per_tx + ' a transaction on ' + (row.chains && row.chains.length ? row.chains[0] : 'its main chain') + ' (an estimate). A tier\u2019s slice is its share of TVL applied to the implied value — a way to compare farms, not a promise of a token.' + (tiersAgree ? ' This page recomputes the same slices.' : '') }),
      el('table', { class: 'tiers' },
        el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Capital' }), el('th', { scope: 'col', text: 'Share of TVL' }), el('th', { scope: 'col', text: 'Pro-rata slice (p10–p90)' }), el('th', { scope: 'col', text: 'Gas' }), el('th', { scope: 'col', text: 'Net at point estimate' }))),
        el('tbody', null, tiers.map(function (t) {
          return el('tr', null,
            el('td', { class: 'num', text: '$' + t.capital.toLocaleString('en-US') }),
            el('td', { class: 'num', text: t.tvl_share_pct.toFixed(5) + '%' }),
            el('td', { class: 'num', text: fmtUsd(t.slice_mid) + ' (' + fmtUsd(t.slice_low) + '–' + fmtUsd(t.slice_high) + ')' }),
            el('td', { class: 'num', text: '$' + t.gas_total.toFixed(2) }),
            el('td', { class: 'num', text: fmtUsd(t.net_mid) })
          );
        }))
      )
    ));
    dialog.appendChild(el('section', { class: 'detail-section', id: 'farm-plan' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, row.farm_steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Category comparables' }),
      catPeers.length > 0
        ? el('div', { class: 'comp-wrap' }, el('table', null,
            el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Live peer' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Mcap / TVL' }))),
            el('tbody', null, catPeers.slice().sort(function (a, b) { return b.tvl_usd - a.tvl_usd; }).map(function (c) {
              return el('tr', null,
                el('td', null, el('b', { text: c.name })),
                el('td', { class: 'num', text: fmtUsd(c.tvl_usd) }),
                el('td', { class: 'num', text: fmtUsd(c.mcap_usd) }),
                el('td', { class: 'num', text: c.ratio.toFixed(3) + '×' })
              );
            }))
          ))
        : el('p', { text: 'No live peer in this category anchors a line of its own, so the global curve (a = ' + DATA.curve.intercept.toFixed(3) + ', b = ' + DATA.curve.slope.toFixed(3) + ') prices this row — the honest fallback, stated rather than hidden.' })
    ));
    dialog.appendChild(el('div', { class: 'note', text: 'Farming never guarantees a token or an airdrop. Never pay to claim, never share a seed phrase, and only use funds you can afford to keep locked for the hold period.' }));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
    // A #view=plan deep link lands on the farm plan: the plan is the point of the detail
    // view, and a reader following a shared link should not have to hunt for it.
    if (state.view === 'plan') {
      var plan = dialog.querySelector('#farm-plan');
      if (plan) {
        window.requestAnimationFrame(function () {
          dialog.scrollTop = Math.max(0, plan.offsetTop - 16);
        });
      }
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(masthead());
    shell.appendChild(stats());
    var pick = topPick();
    if (pick) shell.appendChild(pick);
    shell.appendChild(method());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : state.tab === 'live' ? liveTable() : asideTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    shell.appendChild(el('p', { class: 'foot', text: 'Token Radar reads one sealed snapshot of the protocol universe (' + DATA.as_of + ', ' + C.protocols + ' protocols) and nothing else: no network, no live prices, no hand-kept list. A protocol records no token when the snapshot carries no market cap, CoinGecko id or symbol for it — the record, not proof. Implied value is this radar\u2019s own estimate, not a price and not a promise; farm economics are scenario arithmetic for comparing farms, never a forecast of a token or an airdrop.' }));
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
    else if (dialog.open) dialog.close();
  }

  readHash();
  render();
  window.addEventListener('hashchange', function () { resetState(); readHash(); render(); });
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
