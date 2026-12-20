// UI. Holds state in memory only: nothing is saved, logged or put in the URL.
(function () {
  'use strict';
  const E = window.Engine;
  const root = document.getElementById('app');
  let data = null;
  // values: lab numbers typed on the current screen; cleared when leaving it.
  let state = { screen: 'home', proto: null, tox: null, level: null, q: '', tq: '', values: {} };

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function load() {
    const get = f => fetch('data/' + f).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
    const [sources, toxicities, protocols, classes] = await Promise.all(
      ['sources.json', 'toxicities.json', 'protocol-rules.json', 'class-rules.json'].map(get));
    data = { sources, toxicities, protocols, classes };
    const problems = E.validate(data);
    if (problems.length) console.warn('Data problems:', problems);
    data.problems = problems;
  }

  // ---------- small pieces ----------
  function chipClass(action) {
    const a = action.toLowerCase();
    if (/^stop|^discontinue/.test(a)) return 'stop';
    if (/your call/.test(a)) return 'call';
    if (/^hold|^delay|^interrupt/.test(a)) return 'hold';
    if (/^100%|^continue|^give|^maintain/.test(a)) return 'go';
    if (/^\d|^−|level|mg\/m/.test(a)) return 'part';
    return 'hold';
  }

  // Page numbers get a 'p'; other locators (abstract, sec 4.2) show as written.
  function pg(page) { return /^\d/.test(String(page)) ? 'p' + page : String(page); }

  function srcLine(it) {
    const tags = [];
    let text;
    if (!it.src) {
      text = it.status === 'no_rule' ? 'No rule found' : '';
      if (it.status === 'needs_source') tags.push('<span class="tag warn">No source yet</span>');
    } else {
      const s = data.sources[it.src.id];
      const name = s ? s.title.replace(/^BC Cancer /, '').replace(/ protocol.*$/, '') : it.src.id;
      text = name + (it.src.page ? ' ' + pg(it.src.page) : '');
      if (!it.src.page) tags.push('<span class="tag warn">Not yet re-read from source</span>');
    }
    if (it.choice) tags.push('<span class="tag choice">Claude\'s choice</span>');
    if (it.checked !== true) tags.push('<span class="tag">Unchecked</span>');
    const why = it.choice ? '<details class="why"><summary>Why Claude chose this</summary>' + esc(it.choice) + '</details>' : '';
    return '<div class="src">' + esc(text) + ' ' + tags.join(' ') + '</div>' + why;
  }

  function topbar() {
    return '<div class="topbar">Personal reference. Nothing here has been checked by David yet.</div>';
  }

  // ---------- screens ----------
  function home() {
    const protos = E.searchProtocols(data, state.q);
    const toxIds = state.tq.trim() ? E.searchToxicities(data, state.tq) : [];
    return topbar() + '<main>' +
      '<h1>Toxicity guide</h1>' +
      '<div class="field"><label for="q">Which protocol is the patient on?</label>' +
      '<input id="q" class="search" type="search" autocomplete="off" placeholder="Code, drug or site" value="' + esc(state.q) + '"></div>' +
      '<div id="protoList" class="levels">' + protoButtons(protos) + '</div>' +
      '<div class="field"><label for="tq">Or look up a symptom</label>' +
      '<input id="tq" class="search" type="search" autocomplete="off" placeholder="Rash, diarrhea, creatinine" value="' + esc(state.tq) + '"></div>' +
      '<div id="toxList">' + (state.tq.trim() ? toxList(toxIds, null) : '<button class="back" data-act="browse" style="margin:0">Browse all symptoms</button>') + '</div>' +
      legend() + '</main>';
  }

  function protoButtons(ids) {
    if (!ids.length) return '<p class="empty">No protocol matches. Only LUAVPPPMB is built so far.</p>';
    return ids.map(id => {
      const p = data.protocols[id];
      return '<button class="proto-btn" data-act="proto" data-id="' + esc(id) + '"><span class="code">' + esc(p.code) +
        '</span><span>' + esc(p.title) + '</span><span class="small">' + esc(p.site) + '</span></button>';
    }).join('');
  }

  function toxList(ids, protoId) {
    if (!ids.length) return '<p class="empty">No symptom matches yet.</p>';
    const T = data.toxicities;
    return T.groups.map(g => {
      const inG = ids.filter(id => T.toxicities[id].group === g);
      if (!inG.length) return '';
      return '<div class="field"><h2>' + esc(g) + '</h2><div class="list">' + inG.map(id => {
        const t = T.toxicities[id];
        const sub = protoId ? E.coverage(data, protoId, id) : (t.prompt || '');
        return '<button data-act="tox" data-id="' + esc(id) + '"><span class="t">' + esc(t.name) + '</span><span class="s">' + esc(sub) + '</span></button>';
      }).join('') + '</div></div>';
    }).join('');
  }

  function protocolScreen() {
    const p = data.protocols[state.proto];
    const ids = E.listFor(data, state.proto, E.searchToxicities(data, state.tq));
    const s = data.sources[p.source];
    return topbar() + '<main>' +
      '<button class="back" data-act="home">All protocols</button>' +
      '<div><h1>' + esc(p.code) + '</h1><p>' + esc(p.title) + '</p><p class="muted">' + esc(p.schedule) + '</p>' +
      '<p class="muted">Protocol revised ' + esc(fmtDate(p.revised)) + (s && s.readFromPdf ? ', read from the PDF ' + esc(fmtDate(s.readFromPdf)) : '') + '</p>' +
      '<p class="muted">Drugs: ' + p.drugs.map(d => esc(d.name) + (d.note ? ' (' + esc(d.note) + ')' : '')).join(', ') + '</p></div>' +
      '<div class="field"><label for="tq">What\'s the problem today?</label>' +
      '<input id="tq" class="search" type="search" autocomplete="off" placeholder="Rash, diarrhea, creatinine" value="' + esc(state.tq) + '"></div>' +
      '<div id="toxList">' + toxList(ids, state.proto) + '</div></main>';
  }

  function toxScreen() {
    const t = data.toxicities.toxicities[state.tox];
    const p = state.proto && data.protocols[state.proto];
    const backTo = p ? '<button class="back" data-act="protoBack">Back to ' + esc(p.code) + '</button>' : '<button class="back" data-act="home">Home</button>';
    let gradingLine = '';
    if (t.kind === 'lab') {
      const table = p && p.labTables && p.labTables[state.tox];
      gradingLine = table ? '<div class="src">Cutoffs: ' + esc(sourceName(table.src)) + ' ' + esc(pg(table.src.page)) + ' <span class="tag">Unchecked</span></div>' : '';
    } else if (t.grading) {
      gradingLine = '<div class="src">Grading: ' + esc(sourceName(t.grading.src)) + (t.grading.src.page ? ' ' + esc(pg(t.grading.src.page)) : '') +
        (t.grading.src.page ? '' : ' <span class="tag warn">Not yet re-read from source</span>') + ' <span class="tag">Unchecked</span></div>' +
        (t.grading.note ? '<p class="muted small">' + esc(t.grading.note) + '</p>' : '');
    }
    return topbar() + '<main>' + backTo +
      '<div><h1>' + esc(t.name) + '</h1>' + (p ? '<p class="muted">On ' + esc(p.code) + '</p>' : '') +
      '<p class="muted">' + esc(t.prompt || '') + '</p>' + gradingLine + '</div>' +
      levelPicker(t, p) +
      '<div id="result">' + resultHtml() + '</div></main>';
  }

  function levelPicker(t, p) {
    if (t.kind === 'lab') {
      const table = p && p.labTables && p.labTables[state.tox];
      if (!table && p) {
        const notes = (p.labNotes && p.labNotes[state.tox]) || [];
        return '<div class="card"><h2>No table in ' + esc(p.code) + '</h2>' + (notes.length ? notes.map(n =>
          '<div class="step"><span class="k">' + esc(n.label) + '</span><span>' + esc(n.text) + '</span>' + srcLine(n) + '</div>').join('') :
          '<p>This protocol gives no cutoffs for this.</p>') + '</div>';
      }
      if (!table) return pickProtocolCard('The cutoffs for this come from the protocol.', id => {
        const q = data.protocols[id];
        return q.labTables && q.labTables[state.tox];
      });
      const inputs = '<div class="inputs">' + table.inputs.map(i =>
        '<label>' + esc(i.label) + ' <span class="unit">' + esc(i.unit) + '</span>' +
        '<input data-input="' + esc(i.id) + '" type="number" inputmode="decimal" step="any" autocomplete="off" value="' +
        esc(state.values[i.id] ?? '') + '"></label>').join('') + '</div>';
      return '<div class="field"><h2>' + esc(table.prompt) + '</h2><p class="muted small">Type values, or tap a band. Nothing is saved.</p>' + inputs + '</div>' +
        '<div class="levels" id="levels">' + levelButtons(table.levels) + '</div>';
    }
    return '<div class="levels" id="levels">' + levelButtons(t.levels) + '</div>';
  }

  function levelButtons(levels) {
    return levels.map(l => '<button class="level" data-act="level" data-key="' + esc(l.key) + '" aria-pressed="' + (state.level === l.key) + '">' +
      '<span class="l">' + esc(l.label) + '</span><span class="d">' + esc(l.definition) + '</span></button>').join('');
  }

  function pickProtocolCard(msg, keep) {
    return '<div class="card"><h2>Which protocol?</h2><p>' + esc(msg) + '</p>' +
      Object.keys(data.protocols).filter(keep || (() => true)).map(id => '<button class="proto-btn" data-act="setProto" data-id="' + esc(id) + '"><span class="code">' +
        esc(data.protocols[id].code) + '</span><span>' + esc(data.protocols[id].title) + '</span></button>').join('') + '</div>';
  }

  function resultHtml() {
    if (!state.level) return '';
    const p = state.proto && data.protocols[state.proto];
    let html = '';
    const used = new Set();
    if (p) {
      const groups = E.groupActions(E.drugActions(data, state.proto, state.tox, state.level));
      html += '<div class="card tight"><h2>What to do with each drug</h2>' + groups.map(g => {
        const names = g.drugs.map(d => esc(d.name) + (d.note ? ' <span class="note">(' + esc(d.note) + ')</span>' : '')).join(', ');
        const items = g.items.map((it, i) => {
          if (it.src) used.add(it.src.id);
          const head = (it.condition ? '<span class="cond">' + esc(it.condition) + '</span>' : '');
          return (i ? '<div class="sub">' : '<div>') +
            '<div class="row-head">' + (i ? head : '<span class="drug">' + names + '</span>') + '<span class="chip ' + chipClass(it.action) + '">' + esc(it.action) + '</span></div>' +
            (i === 0 && it.condition ? head : '') +
            (it.detail ? '<p>' + esc(it.detail) + '</p>' : '') + srcLine(it) + '</div>';
        }).join('');
        return '<div class="row">' + items + '</div>';
      }).join('') + '</div>';
    } else if (data.toxicities.toxicities[state.tox].kind !== 'lab') {
      html += pickProtocolCard('Pick a protocol to see what to do with each drug.');
    }
    const steps = E.management(data, state.proto, state.tox, state.level);
    html += '<div class="card"><h2>Management</h2>' + (steps.length ? steps.map(s => {
      if (s.src) used.add(s.src.id);
      return '<div class="step"><span class="k">' + esc(s.label) + '</span><span>' + esc(s.text) + '</span>' + srcLine(s) + '</div>';
    }).join('') : '<p class="empty">No management advice from the sources read so far. Your call.</p>') + '</div>';
    const t = data.toxicities.toxicities[state.tox];
    if (t.grading && t.grading.src) used.add(t.grading.src.id);
    if (p) used.add(p.source);
    html += '<div class="field links"><h3>Check the sources</h3>' + [...used].map(id => {
      const s = data.sources[id];
      if (!s) return '';
      const when = s.revised ? ', revised ' + fmtDate(s.revised) : '';
      return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title + when) + (s.note ? ' <small>' + esc(s.note) + '</small>' : '') + '</a>';
    }).join('') + '</div>';
    return html;
  }

  function legend() {
    return '<div class="notice"><h3>What the labels mean</h3><div class="legend">' +
      '<span class="tag">Unchecked</span><span>Read from the source by Claude, not yet checked by you.</span>' +
      '<span class="tag choice">Claude\'s choice</span><span>The sources were unclear or disagreed. Tap "Why" for the reason.</span>' +
      '<span class="tag warn">Not yet re-read from source</span><span>Carried over from the prototype. Not yet read from the PDF.</span>' +
      '<span class="tag warn">No source yet</span><span>General knowledge. Needs a source.</span>' +
      '<span class="chip call">Your call</span><span>No source gives a rule. The decision is yours.</span>' +
      '</div></div>';
  }

  function sourceName(src) {
    const s = src && data.sources[src.id];
    return s ? s.title.replace(/^BC Cancer /, '').replace(/ protocol.*$/, '') : (src ? src.id : '');
  }

  function fmtDate(iso) {
    if (!iso) return '';
    const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(iso);
    if (!m) return iso;
    const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1];
    return (m[3] ? +m[3] + ' ' : '') + mon + ' ' + m[1];
  }

  // ---------- render and events ----------
  function render() {
    if (state.screen === 'protocol') root.innerHTML = protocolScreen();
    else if (state.screen === 'tox') root.innerHTML = toxScreen();
    else root.innerHTML = home();
  }

  function go(patch, push = true) {
    const leaving = patch.screen && patch.screen !== state.screen;
    if (leaving || 'tox' in patch) { state.values = {}; state.level = patch.level || null; }
    Object.assign(state, patch);
    if (push) history.pushState({ screen: state.screen, proto: state.proto, tox: state.tox }, '');
    render();
    window.scrollTo(0, 0);
  }

  window.addEventListener('popstate', e => {
    const s = e.state || { screen: 'home', proto: null, tox: null };
    state.values = {}; state.level = null;
    Object.assign(state, s);
    render();
  });

  root.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act, id = b.dataset.id;
    if (act === 'proto') go({ screen: 'protocol', proto: id, tq: '' });
    else if (act === 'home') go({ screen: 'home', proto: null, tq: '' });
    else if (act === 'protoBack') go({ screen: 'protocol', tq: '' });
    else if (act === 'tox') go({ screen: 'tox', tox: id });
    else if (act === 'browse') { document.getElementById('toxList').innerHTML = toxList(E.searchToxicities(data, ''), null); }
    else if (act === 'setProto') { state.proto = id; history.replaceState({ screen: state.screen, proto: id, tox: state.tox }, ''); render(); }
    else if (act === 'level') {
      state.level = b.dataset.key;
      document.querySelectorAll('[data-act="level"]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.key === state.level)));
      document.getElementById('result').innerHTML = resultHtml();
    }
  });

  root.addEventListener('input', e => {
    const el = e.target;
    if (el.id === 'q') { state.q = el.value; document.getElementById('protoList').innerHTML = protoButtons(E.searchProtocols(data, state.q)); }
    else if (el.id === 'tq') {
      state.tq = el.value;
      const ids = state.screen === 'home' && !state.tq.trim() ? null : E.searchToxicities(data, state.tq);
      document.getElementById('toxList').innerHTML = ids ? toxList(ids, state.screen === 'protocol' ? state.proto : null)
        : '<button class="back" data-act="browse" style="margin:0">Browse all symptoms</button>';
    } else if (el.dataset.input) {
      const v = el.value.trim() === '' ? undefined : parseFloat(el.value);
      state.values[el.dataset.input] = v;
      const key = E.classifyLab(data, state.tox, state.proto, state.values);
      if (key !== state.level) {
        state.level = key;
        document.querySelectorAll('[data-act="level"]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.key === key)));
        document.getElementById('result').innerHTML = resultHtml();
      }
    }
  });

  load().then(() => {
    history.replaceState({ screen: 'home', proto: null, tox: null }, '');
    render();
  }).catch(err => {
    root.innerHTML = topbar() + '<main><h1>Could not load the data</h1><p>' + esc(err.message) + '</p></main>';
  });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
