/* Stand-alone stand-in for the Claude artifact "dash" runtime, so the command center runs on any static host. */
(function () {
  'use strict';
  const calcs = {}, draws = {}, listeners = [], store = { learners: null, cohorts: null };
  const status = { learners: 'loading', cohorts: 'loading' };
  const results = {}, state = {};
  let params = {
    cohort: '2026-11', week: '5', dim: 'class', unit: 'pct', f_tier: 'action', f_class: '', f_level: '', f_reason: '', f_wk: '',
    min_weeks: '1', scope: 'cohort', f_channel: '', f_partner: '', view: 'exec', f_play: 'all'
  };
  try {
    const q = new URLSearchParams(location.hash.slice(1));
    q.forEach((v, k) => { if (k in params) params[k] = v; });
  } catch (e) { /* ignore */ }

  function evalAll() {
    Object.keys(calcs).forEach((k) => { delete results[k]; delete state[k]; });
    const get = (id) => {
      if (id in store && !(id in calcs)) return store[id];
      if (id in results) return results[id];
      if (state[id] === 'error') throw new Error('upstream ' + id);
      const c = calcs[id];
      if (!c) throw new Error('unknown ' + id);
      try {
        results[id] = c.fn.apply(null, c.inputs.map(get));
        state[id] = 'ok';
        return results[id];
      } catch (e) { state[id] = 'error'; console.error('calc ' + id, e); throw e; }
    };
    Object.keys(calcs).forEach((id) => { try { get(id); } catch (e) { /* recorded */ } });
  }
  function redraw() {
    const ready = status.learners === 'ok' && status.cohorts === 'ok';
    if (ready) evalAll();
    listeners.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
    Object.keys(draws).forEach((name) => {
      document.querySelectorAll('[data-draw="' + name + '"]').forEach((el) => {
        try { draws[name](el); } catch (e) { console.error('draw ' + name, e); }
      });
    });
  }
  window.dash = {
    colors: ['#2f6fd6', '#3aa563', '#e0b000', '#ee8620', '#df4535', '#8f2d3a'],
    calc(id, o) { calcs[id] = o; },
    draw(name, fn) { draws[name] = fn; },
    onData(fn) { listeners.push(fn); },
    params() { return params; },
    setParams(p) {
      params = Object.assign({}, params, p);
      try {
        const q = new URLSearchParams();
        ['view', 'cohort', 'week'].forEach((k) => q.set(k, params[k]));
        history.replaceState(null, '', '#' + q.toString());
      } catch (e) { /* ignore */ }
      redraw();
    },
    data(id) {
      if (id in store && !(id in calcs)) return { status: status[id], data: store[id] };
      if (!(id in calcs)) return { status: 'missing', data: null };
      if (status.learners !== 'ok' || status.cohorts !== 'ok') return { status: status.learners === 'error' || status.cohorts === 'error' ? 'error' : 'loading', data: null };
      return state[id] === 'ok' ? { status: 'ok', data: results[id] } : { status: 'error', data: null };
    }
  };
  function unpack(p) {
    const B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', D = 'MTWRF', E = Date.UTC(2026, 7, 1), T = p.t, out = [];
    for (let i = 0; i < p.n; i++) {
      const s = p.r.substr(i * p.w, p.w); let o = 0;
      const c1 = () => B.indexOf(s[o++]), c2 = () => { const a = B.indexOf(s[o++]), b = B.indexOf(s[o++]); return a * 64 + b; };
      const date = (n) => (n === 4095 ? null : new Date(E + n * 864e5).toISOString().slice(0, 10));
      const r = {};
      r.id = 'L-' + c2(); r.cohort = T.cohort[c1()]; r.class_slot = T.class_slot[c1()]; r.ai_level = T.ai_level[c1()]; r.started = c1(); r.day_one = date(c2());
      for (let k = 1; k <= 6; k++) { const m = c1(); r['w' + k] = m === 63 ? null : D.split('').filter((_, j) => m & (1 << j)).join(''); }
      r.last_active = date(c2()); r.objectives_marked = c1(); r.finished_getting_started = c1(); r.quizzes_passed = c1(); r.completed = c1();
      r.likely_reason = T.likely_reason[c1()]; r.tuition = T.tuition[c1()]; r.channel = T.channel[c1()]; r.partner = T.partner[c1()];
      out.push(r);
    }
    return out;
  }
  ['learners', 'cohorts'].forEach((k) => {
    fetch('data/' + (k === 'learners' ? 'learners.pack' : k) + '.json').then((r) => r.json()).then((d) => {
      if (k === 'learners') d = unpack(d); store[k] = d; status[k] = 'ok'; redraw(); })
      .catch((e) => { status[k] = 'error'; console.error(e); redraw(); });
  });
  window.addEventListener('DOMContentLoaded', redraw);
})();
