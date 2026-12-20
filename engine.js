// Pure logic: no DOM, no storage. Loaded by the app and by tests.
(function (root) {
  'use strict';

  const STATUSES = ['unchecked', 'needs_source', 'interpretation', 'no_rule'];

  // Levels a toxicity offers. Lab toxicities take their levels from the protocol.
  function levelsFor(data, toxId, protoId) {
    const tox = data.toxicities.toxicities[toxId];
    if (!tox) return [];
    if (tox.kind === 'lab') {
      const p = protoId && data.protocols[protoId];
      const table = p && p.labTables && p.labTables[toxId];
      return table ? table.levels : [];
    }
    return tox.levels || [];
  }

  function findLevel(data, toxId, protoId, key) {
    return levelsFor(data, toxId, protoId).find(l => l.key === key) || null;
  }

  // Does a rule cover this level? Rules name either grades or level keys.
  function ruleMatches(rule, level) {
    if (rule.levels) return rule.levels.includes(level.key);
    if (rule.grades && level.grades) return level.grades.some(g => rule.grades.includes(g));
    return false;
  }

  // Evaluate a lab test such as {all:[{input:'anc', gte:1.5}]} against numbers.
  function passes(cond, values) {
    const v = values[cond.input];
    if (typeof v !== 'number' || Number.isNaN(v)) return null;
    if ('gte' in cond && !(v >= cond.gte)) return false;
    if ('lt' in cond && !(v < cond.lt)) return false;
    if ('gt' in cond && !(v > cond.gt)) return false;
    if ('lte' in cond && !(v <= cond.lte)) return false;
    return true;
  }

  function evalTest(test, values) {
    if (test.all) {
      const r = test.all.map(c => passes(c, values));
      if (r.includes(false)) return false;
      return r.includes(null) ? null : true;
    }
    if (test.any) {
      const r = test.any.map(c => passes(c, values));
      if (r.includes(true)) return true;
      return r.includes(null) ? null : false;
    }
    return null;
  }

  // Pick the lab level from entered numbers. Returns a level key or null.
  // Tables marked pick:'worst' list bands mildest first; the most severe band
  // that matches wins, but only once every more severe band can be ruled out.
  function classifyLab(data, toxId, protoId, values) {
    const levels = levelsFor(data, toxId, protoId);
    const p = protoId && data.protocols[protoId];
    const table = p && p.labTables && p.labTables[toxId];
    if (table && table.pick === 'worst') {
      for (let i = levels.length - 1; i >= 0; i--) {
        const r = levels[i].test ? evalTest(levels[i].test, values) : false;
        if (r === true) return levels[i].key;
        if (r === null) return null;
      }
      return null;
    }
    const hits = levels.filter(l => l.test && evalTest(l.test, values) === true);
    return hits.length === 1 ? hits[0].key : null;
  }

  // Grade range a general rule covers, and the condition to show when the
  // chosen level is wider than that range.
  function generalCondition(g, grades) {
    const lo = g.minGrade, hi = g.maxGrade;
    const inRange = x => x >= lo && (hi === undefined || x <= hi);
    if (!grades.some(inRange)) return null;
    if (grades.every(inRange)) return { ok: true, condition: g.condition };
    const label = hi === undefined ? 'If grade ' + lo + ' or higher' : lo === hi ? 'If grade ' + lo : 'If grade ' + lo + ' to ' + hi;
    return { ok: true, condition: g.condition ? label + '. ' + g.condition : label };
  }

  const NO_RULE = {
    action: 'Your call',
    detail: 'Neither the protocol nor SCIMMUNE gives a rule for this.',
    status: 'no_rule',
    src: null
  };

  // One entry per drug in the protocol, in protocol order. Each has items[].
  function drugActions(data, protoId, toxId, levelKey) {
    const p = data.protocols[protoId];
    const tox = data.toxicities.toxicities[toxId];
    const level = findLevel(data, toxId, protoId, levelKey);
    if (!p || !tox || !level) return [];
    const specific = (p.specificTables || []).includes(toxId);
    const grades = level.grades || [];
    const maxG = grades.length ? Math.max(...grades) : null;

    return p.drugs.map(drug => {
      let items = ((p.rules || {})[toxId] || [])
        .filter(r => r.drugs.includes(drug.id) && ruleMatches(r, level))
        .map(r => ({ ...r, from: 'protocol' }));

      if (!items.length && drug.class) {
        const cls = data.classes[drug.class];
        items = ((cls && cls.rules[toxId]) || [])
          .filter(r => ruleMatches(r, level))
          .map(r => ({ ...r, from: 'class' }));
      }

      if (!items.length && !specific && tox.kind !== 'lab' && maxG !== null) {
        items = (p.general || [])
          .filter(g => g.drugs.includes(drug.id))
          .map(g => ({ g, c: generalCondition(g, grades) }))
          .filter(x => x.c)
          .map(x => ({ ...x.g, from: 'general', condition: x.c.condition }));
      }

      if (!items.length) items = [{ ...NO_RULE, from: 'none' }];
      return { drug, items };
    });
  }

  // Merge drugs that got the very same advice, so the screen stays short.
  function groupActions(rows) {
    const out = [];
    for (const row of rows) {
      const sig = JSON.stringify(row.items.map(i => [i.action, i.detail, i.status, i.condition || '', i.choice || '', i.src]));
      const hit = out.find(o => o.sig === sig);
      if (hit) hit.drugs.push(row.drug);
      else out.push({ sig, drugs: [row.drug], items: row.items });
    }
    return out;
  }

  function management(data, protoId, toxId, levelKey) {
    const tox = data.toxicities.toxicities[toxId];
    if (!tox) return [];
    const m = tox.management || {};
    const list = [...(m['*'] || []), ...(m[levelKey] || [])];
    const p = protoId && data.protocols[protoId];
    const pm = p && p.management && p.management[toxId];
    if (pm) list.push(...(pm['*'] || []).map(i => ({ ...i, fromProtocol: true })),
                      ...(pm[levelKey] || []).map(i => ({ ...i, fromProtocol: true })));
    return list;
  }

  // Search symptoms by name and aliases. Empty query returns all.
  function searchToxicities(data, query) {
    const q = (query || '').trim().toLowerCase();
    const all = Object.entries(data.toxicities.toxicities);
    if (!q) return all.map(([id]) => id);
    const words = q.split(/\s+/);
    return all.filter(([, t]) => {
      const hay = (t.name + ' ' + (t.aliases || []).join(' ')).toLowerCase();
      return words.every(w => hay.includes(w));
    }).map(([id]) => id);
  }

  function searchProtocols(data, query) {
    const q = (query || '').trim().toLowerCase();
    return Object.entries(data.protocols).filter(([, p]) => {
      if (!q) return true;
      const hay = (p.code + ' ' + p.title + ' ' + p.site + ' ' + p.drugs.map(d => d.name).join(' ')).toLowerCase();
      return q.split(/\s+/).every(w => hay.includes(w));
    }).map(([id]) => id);
  }

  // Symptoms to list for a protocol: lab pages appear only if the protocol
  // has a table or a note for them.
  function listFor(data, protoId, ids) {
    const p = data.protocols[protoId];
    if (!p) return ids;
    return ids.filter(id => data.toxicities.toxicities[id].kind !== 'lab' ||
      (p.labTables && p.labTables[id]) || (p.labNotes && p.labNotes[id]));
  }

  // What kind of guidance a symptom has for a protocol, for the list screen.
  function coverage(data, protoId, toxId) {
    const p = data.protocols[protoId];
    if (!p) return '';
    if (!(p.labTables || {})[toxId] && (p.labNotes || {})[toxId]) return 'No table in this protocol';
    const hasProto = !!((p.rules || {})[toxId] || (p.labTables || {})[toxId]);
    const hasClass = p.drugs.some(d => d.class && data.classes[d.class] && data.classes[d.class].rules[toxId]);
    if (hasProto && hasClass) return 'Protocol and SCIMMUNE rules';
    if (hasProto) return 'Protocol dose rule';
    if (hasClass) return 'SCIMMUNE rule, plus the protocol\'s general rule';
    return 'Other guidelines. Protocol\'s general rule at grade 3+';
  }

  // Data checks: return a list of problems. Empty means good.
  function validate(data) {
    const errs = [];
    const S = data.sources;
    const checkItem = (it, where) => {
      if (!STATUSES.includes(it.status)) errs.push(where + ': bad status ' + it.status);
      if (it.src === null || it.src === undefined) {
        if (it.status !== 'needs_source' && it.status !== 'no_rule') errs.push(where + ': no source but status ' + it.status);
      } else if (!S[it.src.id]) errs.push(where + ': unknown source ' + it.src.id);
      if (it.status === 'interpretation' && !it.choice) errs.push(where + ': interpretation without a reason');
      if (it.checked === true) errs.push(where + ': marked checked (only David sets this)');
    };
    const toxes = data.toxicities.toxicities;
    for (const [id, t] of Object.entries(toxes)) {
      if (!data.toxicities.groups.includes(t.group)) errs.push(id + ': unknown group');
      if (t.kind === 'graded') {
        if (!t.levels || !t.levels.length) errs.push(id + ': no levels');
        if (t.grading) checkItem({ ...t.grading, status: t.grading.status }, id + ' grading');
      }
      const keys = new Set((t.levels || []).map(l => l.key));
      for (const [k, items] of Object.entries(t.management || {})) {
        if (k !== '*' && t.kind === 'graded' && !keys.has(k)) errs.push(id + ': management for unknown level ' + k);
        items.forEach((it, i) => checkItem(it, id + ' management ' + k + '[' + i + ']'));
      }
    }
    for (const [cid, c] of Object.entries(data.classes)) {
      for (const [tid, rules] of Object.entries(c.rules)) {
        if (!toxes[tid]) errs.push(cid + ': rule for unknown toxicity ' + tid);
        rules.forEach((r, i) => checkItem(r, cid + ' ' + tid + '[' + i + ']'));
      }
    }
    for (const [pid, p] of Object.entries(data.protocols)) {
      const ids = new Set(p.drugs.map(d => d.id));
      if (!S[p.source]) errs.push(pid + ': unknown source');
      for (const d of p.drugs) if (d.class && !data.classes[d.class]) errs.push(pid + ': unknown class ' + d.class);
      for (const [tid, notes] of Object.entries(p.labNotes || {})) {
        if (!toxes[tid] || toxes[tid].kind !== 'lab') errs.push(pid + ': lab note for ' + tid);
        notes.forEach((n, i) => checkItem(n, pid + ' labNotes ' + tid + '[' + i + ']'));
      }
      for (const [tid, tb] of Object.entries(p.labTables || {})) {
        if (!toxes[tid] || toxes[tid].kind !== 'lab') errs.push(pid + ': lab table for ' + tid);
        const ins = new Set(tb.inputs.map(x => x.id));
        tb.levels.forEach(l => [...(l.test.all || []), ...(l.test.any || [])].forEach(c => {
          if (!ins.has(c.input)) errs.push(pid + ' ' + tid + ' ' + l.key + ': unknown input ' + c.input);
        }));
      }
      (p.general || []).forEach((g, i) => {
        if (g.maxGrade !== undefined && g.maxGrade < g.minGrade) errs.push(pid + ' general[' + i + ']: maxGrade below minGrade');
        checkItem(g, pid + ' general[' + i + ']');
        g.drugs.forEach(d => { if (!ids.has(d)) errs.push(pid + ' general: unknown drug ' + d); });
      });
      for (const [tid, rules] of Object.entries(p.rules || {})) {
        if (!toxes[tid]) errs.push(pid + ': rule for unknown toxicity ' + tid);
        const keys = new Set(levelsFor(data, tid, pid).map(l => l.key));
        rules.forEach((r, i) => {
          const where = pid + ' ' + tid + '[' + i + ']';
          checkItem(r, where);
          r.drugs.forEach(d => { if (!ids.has(d)) errs.push(where + ': unknown drug ' + d); });
          (r.levels || []).forEach(k => { if (!keys.has(k)) errs.push(where + ': unknown level ' + k); });
        });
      }
      for (const [tid, t] of Object.entries(p.labTables || {})) {
        if (!toxes[tid] || toxes[tid].kind !== 'lab') errs.push(pid + ': lab table for non-lab toxicity ' + tid);
        if (!S[t.src.id]) errs.push(pid + ' lab ' + tid + ': unknown source');
      }
      for (const [tid, byLevel] of Object.entries(p.management || {})) {
        for (const [k, items] of Object.entries(byLevel)) items.forEach((it, i) => checkItem(it, pid + ' management ' + tid + ' ' + k + '[' + i + ']'));
      }
    }
    return errs;
  }

  const api = { levelsFor, findLevel, ruleMatches, evalTest, classifyLab, drugActions, groupActions,
                management, searchToxicities, searchProtocols, listFor, coverage, validate, STATUSES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Engine = api;
})(typeof window !== 'undefined' ? window : globalThis);
