(function () {
  'use strict';
  const fmtN = d3.format(',');
  const usd = d3.format('$,.0f');
  const num = (v) => (v == null ? '—' : fmtN(v));
  const pc = (v) => (v == null ? '—' : Math.round(v) + '%');
  const sgn = (v) => (v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v)));
  const ACTION = ['Slipping', 'At risk', 'Critical', 'Pre-start: no class'];
  const FILTER_RESET = { f_class: '', f_level: '', f_reason: '', f_wk: '', f_channel: '', f_partner: '' };
  const TIER_COLOR = {
    'Completed': 'var(--s-completed)',
    'Active': 'var(--s-active)',
    'Slipping': 'var(--s-slipping)',
    'At risk': 'var(--s-atrisk)',
    'Critical': 'var(--s-critical)',
    'Dropped': 'var(--s-dropped)',
    'Never started': 'var(--s-never)',
    'Pre-start: no class': 'var(--s-atrisk)',
    'Pre-start: ready': 'var(--s-never)'
  };

  /* Sample contact details. The live product supplies real name, email, phone and Discord handle. */
  const FIRST = ['Maya','Jordan','Priya','Carlos','Aisha','Daniel','Sofia','Marcus','Elena','Tyrell','Hannah','Luis','Naomi','Andre','Grace','Victor','Imani','Owen','Lucia','Devon','Tessa','Rafael','Keisha','Noah','Camila','Isaiah','Mei','Brandon','Zara','Eli','Gabriela','Terrence','Alina','Marcos','Jada','Henry','Rosa','Malik','Chloe'];
  const LAST = ['Ortiz','Bennett','Patel','Ramirez','Johnson','Kim','Alvarez','Brooks','Nguyen','Washington','Cohen','Mendez','Foster','Okafor','Reyes','Hughes','Santos','Dawson','Park','Coleman','Rivera','Murphy','Singh','Torres','Hayes','Lopez','Grant','Chen','Webb','Morales'];
  const contactFor = (id) => {
    const n = parseInt(String(id).replace(/\D/g, ''), 10) || 0;
    const first = FIRST[(n * 7) % FIRST.length], last = LAST[(n * 13 + 5) % LAST.length];
    return { first: first, name: first + ' ' + last, email: (first + '.' + last + '.' + n).toLowerCase() + '@example.com' };
  };
  const SUBJECTS = { class: 'Hold your seat: pick your class slot', noshow: 'We missed you on day one', nomark: 'One five-minute step to get on the board', quiz: 'About your quiz: let us help', slip: 'Checking in', risk: 'Let us get you back on track', crit: 'Can we talk today?', winback: 'We would love to have you back' };
  const draftFor = (r) => {
    const link = 'https://learn.example.com/' + r.play + '/' + String(r.id).toLowerCase();
    let msg = String(r.message || '').replace(/^(Hi|Hey) \{name\},\s*/, '').replace(/\{link\}/g, link).replace(/\{name\}/g, r.first);
    msg = msg.charAt(0).toUpperCase() + msg.slice(1);
    const bits = [];
    if (r.class_label && r.class_label !== 'No class picked') bits.push('your class is ' + r.class_label.split(' · ')[0]);
    if (r.started && r.days_inactive != null && r.play !== 'winback') bits.push('it has been ' + r.days_inactive + ' days since your last active day');
    const ctx = bits.length ? '\n\nFor reference: ' + bits.join(', and ') + '.' : '';
    return { to: r.email, subject: SUBJECTS[r.play] || 'Checking in', body: 'Hi ' + r.first + ',\n\n' + msg + ctx + '\n\nWarmly,\nThe Student Success team' };
  };
  const SENT = {};

  /* ---------------- calculations ---------------- */

  dash.calc('roster', {
    title: 'Learner status roster',
    description: 'Each learner with status (Active, Slipping, At risk, Critical, Dropped), days since last activity and active days per week, worked out from the sample learner roster.',
    inputs: ['learners', 'cohorts'],
    fn: (learners, cohorts) => {
      const DAY = 864e5, asOf = Date.parse(cohorts[0].as_of), info = {};
      cohorts.forEach((c) => {
        const s = Date.parse(c.start_date);
        info[c.cohort] = { start: s, el: asOf < s ? 0 : Math.min(6, Math.floor((asOf - s) / DAY / 7) + 1), ended: (asOf - s) / DAY >= 42 };
      });
      return learners.map((r) => {
        const ci = info[r.cohort], started = Number(r.started) === 1, o = {};
        let lastWk = 0;
        for (let k = 1; k <= 6; k++) {
          const w = r['w' + k];
          o['w' + k] = w == null ? null : w;
          o['d' + k] = w == null ? null : w.length;
          if (w) lastWk = k;
        }
        let tier, di = null;
        if (!started) {
          tier = ci.start > asOf ? (r.class_slot === 'No class picked' ? 'Pre-start: no class' : 'Pre-start: ready') : 'Never started';
        } else {
          di = Math.round((asOf - Date.parse(r.last_active || r.day_one)) / DAY);
          if (Number(r.completed) === 1) tier = 'Completed';
          else if (ci.ended || di >= 21) tier = 'Dropped';
          else if (di >= 14) tier = 'Critical';
          else if (di >= 7) tier = 'At risk';
          else if (di >= 3) tier = 'Slipping';
          else tier = 'Active';
        }
        return Object.assign({
          id: r.id, cohort: r.cohort, class_slot: r.class_slot, ai_level: r.ai_level, tuition: Number(r.tuition) || 0, channel: r.channel, partner: r.partner,
          class_label: r.class_slot === 'No class picked' ? 'No class picked' : r.class_slot + ' · ' + r.ai_level,
          started: started ? 1 : 0, tier: tier, days_inactive: di, last_active: r.last_active,
          last_wk: started ? lastWk : null, ever_active: started && lastWk > 0 ? 1 : 0,
          objectives_marked: r.objectives_marked, quizzes_passed: r.quizzes_passed, fgs: Number(r.finished_getting_started) || 0, completed: Number(r.completed),
          likely_reason: r.likely_reason, weeks_elapsed: ci.el, ended: ci.ended ? 1 : 0
        }, o);
      });
    }
  });

  dash.calc('cohort_summary', {
    title: 'Cohort summary',
    description: 'One row per cohort: registered, started, learners active in each week 1 to 6, finished, dropped.',
    inputs: ['roster', 'cohorts'],
    fn: (roster, cohorts) => cohorts.map((c) => {
      const rs = roster.filter((r) => r.cohort === c.cohort), st = rs.filter((r) => r.started === 1);
      const el = rs.length ? rs[0].weeks_elapsed : 0, ended = rs.length ? rs[0].ended === 1 : false;
      const o = {
        cohort: c.cohort, label: c.label, start_date: c.start_date, as_of: c.as_of, weeks_elapsed: el,
        in_progress: !ended && el > 0 ? el : 0, pre: st.length === 0 ? 1 : 0, ended: ended ? 1 : 0,
        registered: rs.length, started: st.length,
        start_rate: st.length ? Math.round(1000 * st.length / rs.length) / 10 : null,
        ever_active: st.filter((r) => r.ever_active === 1).length,
        completed: st.filter((r) => r.tier === 'Completed').length,
        dropped: rs.filter((r) => r.tier === 'Dropped').length,
        needs_outreach: rs.filter((r) => ['Slipping', 'At risk', 'Critical', 'Pre-start: no class'].indexOf(r.tier) >= 0).length
      };
      o.completion_rate = ended && st.length ? Math.round(1000 * o.completed / st.length) / 10 : null;
      for (let k = 1; k <= 6; k++) {
        const a = el >= k && st.length ? st.filter((r) => r['d' + k] > 0).length : null;
        o['a' + k] = a;
        o['p' + k] = a == null ? null : Math.round(1000 * a / st.length) / 10;
      }
      return o;
    })
  });

  dash.calc('ledger', {
    title: 'Tuition ledger per learner',
    description: 'For each learner: tuition paid, weeks charged under the refund policy, the part kept and the part refunded (or refundable if they leave now).',
    inputs: ['roster'],
    fn: (roster) => {
      const P = dash.params(), mw = Number(P.min_weeks), minW = isNaN(mw) ? 1 : mw;
      return roster.map((r) => {
        let cw, bucket;
        if (r.tier === 'Pre-start: no class' || r.tier === 'Pre-start: ready') { cw = 0; bucket = 'Registered, not started yet'; }
        else if (r.tier === 'Never started') { cw = 0; bucket = 'Never started'; }
        else if (r.tier === 'Completed') { cw = 6; bucket = 'Completed'; }
        else { cw = r.last_wk > 0 ? r.last_wk : minW; bucket = r.tier === 'Dropped' ? 'Dropped' : 'Still in program'; }
        const earned = Math.round(r.tuition * cw / 6), unearned = r.tuition - earned;
        return {
          id: r.id, cohort: r.cohort, tier: r.tier, bucket: bucket, last_wk: r.last_wk, weeks_charged: cw,
          tuition: r.tuition, earned: earned, unearned: unearned,
          at_risk: ['Slipping', 'At risk', 'Critical', 'Pre-start: no class'].indexOf(r.tier) >= 0 ? unearned : 0
        };
      });
    }
  });

  dash.calc('money_kpis', {
    title: 'Money for the selected cohort',
    description: 'Tuition paid in, kept, refunded, still to earn from learners in the program, and at risk of refund.',
    inputs: ['ledger', 'cohort_summary'],
    fn: (lg, cs) => {
      const P = dash.params(), c = cs.find((x) => x.cohort === P.cohort) || cs[0], rs = lg.filter((r) => r.cohort === c.cohort);
      const sum = (a, f) => a.reduce((s, x) => s + f(x), 0), r1 = (v) => Math.round(v * 10) / 10;
      const collected = sum(rs, (r) => r.tuition);
      const kept = sum(rs.filter((r) => r.bucket !== 'Registered, not started yet'), (r) => r.earned);
      const refunded = sum(rs.filter((r) => r.bucket === 'Never started' || r.bucket === 'Dropped'), (r) => r.unearned);
      return [{
        cohort: c.cohort, label: c.label, pre: c.pre, learners: rs.length, collected: collected, kept: kept, refunded: refunded,
        open_unearned: sum(rs.filter((r) => r.bucket === 'Still in program'), (r) => r.unearned),
        held: sum(rs.filter((r) => r.bucket === 'Registered, not started yet'), (r) => r.tuition),
        at_risk: sum(rs, (r) => r.at_risk),
        kept_pct: collected ? r1(100 * kept / collected) : null, refunded_pct: collected ? r1(100 * refunded / collected) : null,
        avg_paid: rs.length ? Math.round(collected / rs.length) : null
      }];
    }
  });

  dash.calc('money_rows', {
    title: 'Money by what happened to the learner',
    description: 'Learners grouped by outcome (never started, dropped after N weeks, completed, still in program) with tuition paid, kept and refunded.',
    inputs: ['ledger'],
    fn: (lg) => {
      const P = dash.params(), rs = lg.filter((r) => r.cohort === P.cohort), rows = [];
      const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
      const add = (key, label, a, wc, settled) => {
        if (!a.length) return;
        rows.push({
          key: key, label: label, learners: a.length, paid: sum(a, (r) => r.tuition), weeks_charged: wc,
          kept: sum(a, (r) => r.earned), refunded: settled ? sum(a, (r) => r.unearned) : 0, open: settled ? 0 : sum(a, (r) => r.unearned)
        });
      };
      add('pre', 'Registered, not started yet (held)', rs.filter((r) => r.bucket === 'Registered, not started yet'), null, false);
      add('ns', 'Never started: full refund', rs.filter((r) => r.bucket === 'Never started'), 0, true);
      for (let w = 0; w <= 6; w++) {
        add('d' + w, w === 0 ? 'Dropped, charged for 0 of 6 weeks (full refund)' : 'Dropped, charged for ' + w + ' of 6 weeks', rs.filter((r) => r.bucket === 'Dropped' && r.weeks_charged === w), w, true);
      }
      add('done', 'Completed all 6 weeks', rs.filter((r) => r.bucket === 'Completed'), 6, true);
      add('open', 'Still in the program', rs.filter((r) => r.bucket === 'Still in program'), null, false);
      return rows;
    }
  });

  dash.calc('money_cohorts', {
    title: 'Money by cohort',
    description: 'For every cohort: tuition paid in, kept, refunded and still to earn.',
    inputs: ['ledger', 'cohort_summary'],
    fn: (lg, cs) => cs.map((c) => {
      const rs = lg.filter((r) => r.cohort === c.cohort), sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
      const collected = sum(rs, (r) => r.tuition), kept = sum(rs.filter((r) => r.bucket !== 'Registered, not started yet'), (r) => r.earned);
      return {
        cohort: c.cohort, label: c.label, learners: rs.length, collected: collected, kept: kept,
        refunded: sum(rs.filter((r) => r.bucket === 'Never started' || r.bucket === 'Dropped'), (r) => r.unearned),
        open_unearned: sum(rs.filter((r) => r.bucket === 'Still in program'), (r) => r.unearned),
        kept_pct: c.pre || !collected ? null : Math.round(1000 * kept / collected) / 10
      };
    })
  });

  dash.calc('sources', {
    title: 'Performance by channel and partner',
    description: 'For each channel (how learners came in) and each sponsor or partner: learners, start rate, engagement in the selected week, drop-offs, outreach needed, and tuition kept, refunded and at risk.',
    inputs: ['roster', 'ledger', 'cohort_summary'],
    fn: (roster, ledger, cs) => {
      const P = dash.params(), wk = Number(P.week) || 1, all = P.scope === 'all';
      const lg = {}, co = {};
      ledger.forEach((l) => { lg[l.id] = l; });
      cs.forEach((c) => { co[c.cohort] = c; });
      const rs = roster.filter((r) => all || r.cohort === P.cohort);
      const ACT = ['Slipping', 'At risk', 'Critical', 'Pre-start: no class'];
      const sum = (a, f) => a.reduce((s, x) => s + f(x), 0), p1 = (n, d) => (d ? Math.round(1000 * n / d) / 10 : null);
      const build = (level, keyOf, labelOf, chanOf, prefix) => {
        const m = {};
        rs.forEach((r) => { const k = keyOf(r); if (k == null) return; (m[k] = m[k] || []).push(r); });
        return Object.keys(m).map((k) => {
          const g = m[k], begun = g.filter((r) => co[r.cohort].started > 0), st = g.filter((r) => r.started === 1);
          const elig = st.filter((r) => co[r.cohort].weeks_elapsed >= wk), ended = st.filter((r) => co[r.cohort].ended === 1);
          const gl = g.map((r) => lg[r.id]);
          const paid = sum(begun, (r) => r.tuition), kept = sum(gl.filter((l) => co[l.cohort].started > 0), (l) => l.earned);
          return {
            key: prefix + k, level: level, label: labelOf(g[0]), channel: chanOf(g[0]), learners: g.length, started: st.length,
            start_rate: p1(st.length, begun.length), no_mark_pct: p1(st.filter((r) => r.ever_active === 0).length, st.length),
            wk_active_pct: p1(elig.filter((r) => r['d' + wk] > 0).length, elig.length),
            finished_pct: p1(ended.filter((r) => r.tier === 'Completed').length, ended.length),
            dropped: g.filter((r) => r.tier === 'Dropped').length, needs_outreach: g.filter((r) => ACT.indexOf(r.tier) >= 0).length,
            paid_in: sum(g, (r) => r.tuition), kept: kept, kept_pct: p1(kept, paid),
            refunded: sum(gl.filter((l) => l.bucket === 'Never started' || l.bucket === 'Dropped'), (l) => l.unearned),
            at_risk: sum(gl, (l) => l.at_risk)
          };
        });
      };
      const ch = build('channel', (r) => r.channel, (r) => r.channel, (r) => r.channel, 'c:');
      const pa = build('partner', (r) => (r.partner === 'Self-pay' ? null : r.channel + '|' + r.partner), (r) => r.partner, (r) => r.channel, 'p:');
      const order = (dir) => (a, b) => (a.wk_active_pct == null) - (b.wk_active_pct == null) || dir * ((a.wk_active_pct || 0) - (b.wk_active_pct || 0)) || b.learners - a.learners;
      ch.sort(order(-1));
      pa.sort(order(1));
      return ch.concat(pa);
    }
  });

  dash.calc('playbook', {
    title: 'Outreach playbook',
    description: 'The outreach plays: who qualifies, when to reach out, which channel to write on, and a starter message.',
    inputs: ['cohorts'],
    fn: () => [
      { key: 'class', order: 1, signal: 'Registered, no class picked', when: 'Now, before day one', how: 'Email + Text', style: 'Short. One action, link in the first line.', message: 'Hi {name}, your cohort starts {date}. Pick your class slot here so your seat is held: {link}' },
      { key: 'noshow', order: 2, signal: 'Registered, never attended day one', when: 'Within 2 days of day one, again on day 7', how: 'Text + Email', style: 'Warm, no guilt. Offer a catch-up session they can book in one tap.', message: 'Hi {name}, we missed you on day one and your seat is still yours. Here is a catch-up session: {link}. Want me to book it for you?' },
      { key: 'nomark', order: 3, signal: 'Attended day one, never marked an objective', when: 'Day 3 after starting', how: 'Text + Discord', style: 'Casual and tiny. Ask for one five-minute step, offer a walkthrough.', message: 'Hi {name}, quick one: mark your first objective in Getting started (about 5 minutes) and you are on the board. Stuck? Reply and I will walk you through it.' },
      { key: 'quiz', order: 4, signal: 'Sat a quiz and did not pass', when: 'Within 24 hours of the quiz', how: 'Email + Discord office hours', style: 'A different conversation: ask what tripped them up, offer a study guide and a retake. Log their answer for the product owner.', message: 'Hi {name}, a quiz is a checkpoint, not a verdict. Which question felt unclear? Here is a short study guide and a retake slot: {link}' },
      { key: 'slip', order: 5, signal: 'Slipping: quiet 3 to 6 days', when: 'Same day the status changes', how: 'Discord', style: 'Light and friendly, from the coordinator, not a bot.', message: 'Hey {name}, haven\'t seen you in a few days. Everything okay? Anything in the way I can clear?' },
      { key: 'risk', order: 6, signal: 'At risk: quiet 7 to 13 days', when: 'Day 7, then day 10', how: 'Email + Discord', style: 'Personal. Ask what is in the way, offer a different class slot or a 1:1.', message: 'Hi {name}, it has been a week. I would like to help you get back on track. Would a different class time or a quick 1:1 help? Reply with what works.' },
      { key: 'crit', order: 7, signal: 'Critical: quiet 14 to 20 days', when: 'Today. The 21-day drop line is close', how: 'Text, then phone call', style: 'Direct and caring. Offer a restart plan that fits their week.', message: 'Hi {name}, you are close to being dropped from the program and I do not want that. Can we talk for 10 minutes today and set a restart plan?' },
      { key: 'winback', order: 8, signal: 'Dropped: quiet 21+ days', when: 'Right after the drop line, then monthly', how: 'Email + Text', style: 'No pressure. Offer to rejoin the next cohort. Ask why, and log the reason.', message: 'Hi {name}, we would love to have you back. You can pick up where you left off or join the next cohort: {link}. What got in the way?' }
    ]
  });

  dash.calc('outreach', {
    title: 'Outreach list per learner',
    description: 'For each learner in the selected cohort, the single best next outreach play based on their status, activity and quiz results.',
    inputs: ['roster'],
    fn: (roster) => {
      const P = dash.params();
      return roster.filter((r) => r.cohort === P.cohort).map((r) => {
        let play = '';
        const t = r.tier;
        if (t === 'Pre-start: no class') play = 'class';
        else if (t === 'Never started') play = 'noshow';
        else if (t === 'Dropped') play = 'winback';
        else if (t === 'Completed' || t === 'Pre-start: ready') play = '';
        else if (r.likely_reason && r.likely_reason.indexOf('Sat a quiz') === 0 && t !== 'Active') play = 'quiz';
        else if (t === 'Slipping' || t === 'At risk' || t === 'Critical') play = r.ever_active === 0 ? 'nomark' : t === 'Slipping' ? 'slip' : t === 'At risk' ? 'risk' : 'crit';
        else if (t === 'Active' && r.fgs === 1 && Number(r.quizzes_passed) === 0 && r.ended === 0 && r.weeks_elapsed >= 3) play = 'quiz';
        const quiz = r.completed ? 'Passed all' : Number(r.quizzes_passed) > 0 ? r.quizzes_passed + ' passed' : r.likely_reason && r.likely_reason.indexOf('Sat a quiz') === 0 ? 'Sat, not passed' : r.fgs === 1 ? 'None passed' : r.started ? 'Not reached' : '—';
        return {
          id: r.id, cohort: r.cohort, class_label: r.class_label, source: r.partner === 'Self-pay' ? 'Self-pay' : r.channel + ' · ' + r.partner,
          tier: t, days_inactive: r.days_inactive, started: r.started, registered: 1, play: play, quiz: quiz, quiz_flag: quiz === 'Sat, not passed' || quiz === 'None passed' ? 1 : 0,
          w1: r.d1, w2: r.d2, w3: r.d3, w4: r.d4, w5: r.d5, w6: r.d6, weeks_elapsed: r.weeks_elapsed, ended: r.ended, tuition: r.tuition
        };
      });
    }
  });

  dash.calc('plays', {
    title: 'Outreach playbook with counts',
    description: 'Each outreach play with how many learners in the selected cohort currently qualify.',
    inputs: ['playbook', 'outreach'],
    fn: (pb, ou) => pb.map((p) => Object.assign({}, p, { count: ou.filter((r) => r.play === p.key).length }))
  });

  dash.calc('journey', {
    title: 'Learner journey rows',
    description: 'Learners who need outreach, most urgent first, with their activity in each of the six weeks. Filtered by the play chosen above the table.',
    inputs: ['outreach', 'playbook'],
    fn: (ou, pb) => {
      const P = dash.params(), f = P.f_play || 'all', lab = {};
      pb.forEach((p) => { lab[p.key] = p; });
      const pri = { crit: 0, risk: 1, quiz: 2, nomark: 3, slip: 4, class: 5, noshow: 6, winback: 7 };
      const rows = ou.filter((r) => r.play && (f === 'all' ? r.play !== 'winback' : r.play === f))
        .sort((a, b) => (pri[a.play] - pri[b.play]) || (b.days_inactive || 0) - (a.days_inactive || 0));
      return rows.slice(0, 80).map((r) => Object.assign({}, r, contactFor(r.id), { play_label: lab[r.play].signal, how: lab[r.play].how, when_: lab[r.play].when, message: lab[r.play].message, total: rows.length }));
    }
  });

  dash.calc('journey_meta', {
    title: 'Journey list counts',
    description: 'How many learners match the outreach filter and how many are shown, plus whole-cohort activity at each step of the six weeks.',
    inputs: ['outreach', 'journey', 'cohort_summary'],
    fn: (ou, jr, cs) => {
      const P = dash.params(), c = cs.find((x) => x.cohort === P.cohort) || {};
      const total = jr.length ? jr[0].total : 0;
      return [{ total: total, shown: jr.length, registered: c.registered, started: c.started, start_rate: c.start_rate, p1: c.p1, p2: c.p2, p3: c.p3, p4: c.p4, p5: c.p5, p6: c.p6, el: c.weeks_elapsed }];
    }
  });

  dash.calc('po_feedback', {
    title: 'Feedback for the product owner',
    description: 'Where learners stall in the course, ranked by how many are affected, each with a pointed ask for the product owner and developer.',
    inputs: ['roster'],
    fn: (roster) => {
      const P = dash.params(), rs = roster.filter((r) => r.cohort === P.cohort), st = rs.filter((r) => r.started === 1), out = [];
      if (!st.length) return [{ order: 0, tone: 'warn', title: 'This cohort has not started yet', evidence: 'Choose a cohort that has started to see where learners stall.', ask: '' }];
      const n = st.length, p = (a, b) => (b ? Math.round(100 * a / b) : 0);
      const nomark = st.filter((r) => r.ever_active === 0).length;
      const marked = n - nomark;
      const fgs = st.filter((r) => r.fgs === 1).length;
      const stuckGS = st.filter((r) => r.ever_active === 1 && r.fgs === 0 && r.tier !== 'Completed').length;
      const qwall = st.filter((r) => r.fgs === 1 && Number(r.quizzes_passed) === 0).length;
      const qfail = st.filter((r) => r.likely_reason && r.likely_reason.indexOf('Sat a quiz') === 0).length;
      const lw = {};
      st.filter((r) => r.completed === 0 && r.last_wk > 0).forEach((r) => { lw[r.last_wk] = (lw[r.last_wk] || 0) + 1; });
      const wk = Object.keys(lw).sort((a, b) => lw[b] - lw[a])[0];
      const nc = rs.filter((r) => r.class_slot === 'No class picked').length;
      const noshow = rs.length - n;
      out.push({ order: nomark / n, tone: nomark / n > 0.3 ? 'bad' : 'warn', title: 'Day one does not lead to a first action', evidence: nomark + ' of ' + n + ' learners (' + p(nomark, n) + '%) attended day one and never marked a single objective.', ask: 'Make the first objective part of the live session itself, not homework. Review the last ten minutes of day one: what exactly are learners told to do next, and where do they do it?' });
      if (stuckGS > 0) out.push({ order: stuckGS / n, tone: stuckGS / n > 0.1 ? 'bad' : 'warn', title: 'Getting started loses people halfway', evidence: stuckGS + ' learners (' + p(stuckGS, n) + '% of those who started) marked an objective but never finished Getting started.', ask: 'Tell us which step they stop on. We need a completion event for every step in Getting started, and a decision on which step to simplify first.' });
      if (qwall > 0 || qfail > 0) out.push({ order: Math.max(qwall, qfail) / Math.max(1, fgs) + 0.2, tone: Math.max(qwall, qfail) / Math.max(1, fgs) > 0.15 ? 'bad' : 'warn', title: 'The first quiz is a wall', evidence: qwall + ' of ' + fgs + ' learners who finished Getting started (' + p(qwall, fgs) + '%) have not passed a single quiz, and ' + qfail + ' sat a quiz, failed, and never retried.', ask: 'Show us question-level results: which questions fail most, and how many attempts it takes. If a question fails for most learners, the lesson before it is the problem. Add a retake with feedback on the first attempt, and cut the gap between lesson and quiz.' });
      if (wk) out.push({ order: lw[wk] / n, tone: 'warn', title: 'Week ' + wk + ' is where the most learners last showed up', evidence: lw[wk] + ' of ' + n + ' learners (' + p(lw[wk], n) + '%) were last active in week ' + wk + ' and did not come back.', ask: 'Review week ' + wk + ': how much time does it ask for, and does it assume something week ' + (Number(wk) - 1 || 1) + ' did not teach? The goal is a gentler learning curve, not an easier course.' });
      if (nc > 0) out.push({ order: nc / Math.max(1, rs.length), tone: nc / rs.length > 0.1 ? 'bad' : 'warn', title: 'Registration lets people through without a class', evidence: nc + ' of ' + rs.length + ' registered learners (' + p(nc, rs.length) + '%) never picked a class.', ask: 'Make class selection a required step of registration, or block the confirmation email until it is done.' });
      if (noshow > 0) out.push({ order: noshow / Math.max(1, rs.length), tone: noshow / rs.length > 0.25 ? 'bad' : 'warn', title: 'Registered learners never reach day one', evidence: noshow + ' of ' + rs.length + ' registered learners (' + p(noshow, rs.length) + '%) never attended day one.', ask: 'Send reminders automatically before day one with a one-tap calendar add, and give a catch-up link in the same message.' });
      return out.sort((x, y) => y.order - x.order).map((o, i) => Object.assign({}, o, { order: i }));
    }
  });

  dash.calc('kpis', {
    title: 'Headline numbers for the selected cohort and week',
    description: 'Registered, started, no mark yet, active in the chosen week (with change against the previous cohort), needing outreach, dropped.',
    inputs: ['roster', 'cohort_summary'],
    fn: (roster, cs) => {
      const P = dash.params(), wk = Number(P.week) || 1;
      const c = cs.find((x) => x.cohort === P.cohort) || cs[0];
      const st = roster.filter((r) => r.cohort === c.cohort && r.started === 1);
      const wkActive = c.weeks_elapsed >= wk && c.started ? st.filter((r) => r['d' + wk] > 0).length : null;
      const wkPct = wkActive == null ? null : Math.round(1000 * wkActive / c.started) / 10;
      const prevs = cs.filter((x) => x.start_date < c.start_date && x.started > 0 && x['p' + wk] != null);
      const prev = prevs.length ? prevs[prevs.length - 1] : null;
      return [{
        cohort: c.cohort, label: c.label, pre: c.pre, registered: c.registered, started: c.started, start_rate: c.start_rate,
        no_show: c.started > 0 ? c.registered - c.started : null, ever_active: c.ever_active,
        no_mark: c.started ? c.started - c.ever_active : null,
        no_mark_pct: c.started ? Math.round(1000 * (c.started - c.ever_active) / c.started) / 10 : null,
        week: wk, week_active: wkActive, week_pct: wkPct, week_partial: c.in_progress === wk ? 1 : 0,
        prev_label: prev ? prev.label : null, prev_pct: prev ? prev['p' + wk] : null,
        delta_pts: prev && wkPct != null ? Math.round(wkPct - prev['p' + wk]) : null,
        needs_outreach: c.needs_outreach, dropped: c.dropped, completed: c.completed,
        passed_quiz: st.filter((r) => r.quizzes_passed > 0).length
      }];
    }
  });

  dash.calc('funnel', {
    title: 'Funnel for the selected cohort',
    description: 'Registered, attended day one, marked a first objective, active in each week, finished.',
    inputs: ['cohort_summary'],
    fn: (cs) => {
      const P = dash.params(), c = cs.find((x) => x.cohort === P.cohort) || cs[0], rows = [];
      const add = (stage, n, of, note, change) => rows.push({
        order: rows.length + 1, stage: stage, n: n, of: of, note: note || '', change: change,
        pct: n == null ? null : Math.round(1000 * n / (of === 'registered' ? c.registered : c.started || 1)) / 10
      });
      add('Registered', c.registered, 'registered', '', null);
      if (c.started === 0) {
        add('Attended day one', null, 'registered', 'Starts ' + c.start_date, null);
        return rows;
      }
      add('Attended day one', c.started, 'registered', '', c.started - c.registered);
      add('Marked an objective', c.ever_active, 'started', 'at any point', c.ever_active - c.started);
      let prev = null;
      for (let k = 1; k <= c.weeks_elapsed; k++) {
        const a = c['a' + k];
        add('Active in week ' + k, a, 'started', k === c.in_progress ? 'week in progress' : '', prev == null ? null : a - prev);
        prev = a;
      }
      if (c.ended) add('Finished the program', c.completed, 'started', '', null);
      return rows;
    }
  });

  dash.calc('dropoff', {
    title: 'When learners drop off',
    description: 'For learners who are gone or slipping, the week they were last active.',
    inputs: ['roster', 'cohort_summary'],
    fn: (roster, cs) => {
      const P = dash.params(), c = cs.find((x) => x.cohort === P.cohort) || cs[0];
      const rs = roster.filter((r) => r.cohort === c.cohort), st = rs.filter((r) => r.started === 1), rows = [];
      if (c.started > 0) rows.push({ key: 'ns', label: 'Never attended day one', dropped: c.registered - c.started, recoverable: 0, total: c.registered - c.started });
      for (let k = 0; k <= c.weeks_elapsed && c.started > 0; k++) {
        const d = st.filter((r) => r.last_wk === k && r.tier === 'Dropped').length;
        const rec = st.filter((r) => r.last_wk === k && ['Slipping', 'At risk', 'Critical'].indexOf(r.tier) >= 0).length;
        rows.push({ key: String(k), label: k === 0 ? 'Attended, never marked an objective' : 'Last active in week ' + k + (k === c.in_progress ? ' (this week)' : ''), dropped: d, recoverable: rec, total: d + rec });
      }
      return rows;
    }
  });

  dash.calc('reasons', {
    title: 'Likely reasons',
    description: 'Learners who are gone, recoverable or never started, grouped by the likely reason inferred from what they did.',
    inputs: ['roster'],
    fn: (roster) => {
      const P = dash.params(), map = {};
      roster.filter((r) => r.cohort === P.cohort && r.likely_reason).forEach((r) => {
        let g = null;
        if (r.tier === 'Dropped') g = 'dropped';
        else if (['Slipping', 'At risk', 'Critical', 'Pre-start: no class'].indexOf(r.tier) >= 0) g = 'recoverable';
        else if (r.tier === 'Never started') g = 'noshow';
        if (!g) return;
        const o = map[r.likely_reason] || (map[r.likely_reason] = { reason: r.likely_reason, dropped: 0, recoverable: 0, noshow: 0, total: 0 });
        o[g]++; o.total++;
      });
      return Object.keys(map).map((k) => map[k]).sort((a, b) => b.total - a.total);
    }
  });

  dash.calc('tiers', {
    title: 'Status counts',
    description: 'How many learners are in each status for the selected cohort.',
    inputs: ['roster'],
    fn: (roster) => {
      const P = dash.params(), order = ['Completed', 'Active', 'Slipping', 'At risk', 'Critical', 'Dropped', 'Never started', 'Pre-start: no class', 'Pre-start: ready'];
      const rs = roster.filter((r) => r.cohort === P.cohort);
      return order.map((t, i) => ({ tier: t, order: i, n: rs.filter((r) => r.tier === t).length })).filter((r) => r.n > 0);
    }
  });

  dash.calc('breakdown', {
    title: 'Breakdown by class and AI level',
    description: 'For the selected cohort and week: enrolled, active that week, passed a quiz, gone and recoverable, by class slot and by AI level.',
    inputs: ['roster', 'cohort_summary'],
    fn: (roster, cs) => {
      const P = dash.params(), wk = Number(P.week) || 1, c = cs.find((x) => x.cohort === P.cohort) || cs[0];
      const rs = roster.filter((r) => r.cohort === c.cohort), rows = [];
      const mk = (dim, key, label, test) => {
        const g = rs.filter(test), st = g.filter((r) => r.started === 1);
        const act = c.weeks_elapsed >= wk && st.length ? st.filter((r) => r['d' + wk] > 0).length : null;
        return {
          dim: dim, key: key, label: label, registered: g.length, enrolled: st.length, pre: c.started === 0 ? 1 : 0,
          active_wk: act, active_pct: act == null ? null : Math.round(1000 * act / st.length) / 10,
          passed_quiz: st.filter((r) => r.quizzes_passed > 0).length,
          dropped: g.filter((r) => r.tier === 'Dropped').length,
          recoverable: g.filter((r) => ['Slipping', 'At risk', 'Critical', 'Pre-start: no class'].indexOf(r.tier) >= 0).length
        };
      };
      const labels = Array.from(new Set(rs.map((r) => r.class_label)));
      const size = (l) => rs.filter((r) => r.class_label === l && (c.started === 0 || r.started === 1)).length;
      labels.sort((a, b) => (a === 'No class picked') - (b === 'No class picked') || size(b) - size(a));
      labels.forEach((l) => rows.push(mk('class', l, l, (r) => r.class_label === l)));
      ['AI fresh', 'AI familiar', 'AI fluent', 'Not set'].forEach((l) => {
        if (rs.some((r) => r.ai_level === l)) rows.push(mk('level', l, l === 'Not set' ? 'No AI level set (no class picked)' : l, (r) => r.ai_level === l));
      });
      return rows;
    }
  });

  dash.calc('daily', {
    title: 'Learners active each day',
    description: 'For the selected cohort and week, how many learners were active on each weekday.',
    inputs: ['roster', 'cohort_summary'],
    fn: (roster, cs) => {
      const P = dash.params(), wk = Number(P.week) || 1, c = cs.find((x) => x.cohort === P.cohort) || cs[0];
      const st = roster.filter((r) => r.cohort === c.cohort && r.started === 1);
      const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], L = 'MTWRF', DAY = 864e5;
      const base = Date.parse(c.start_date) + 7 * (wk - 1) * DAY;
      const today = Math.min(4, Math.max(0, new Date(Date.parse(c.as_of)).getUTCDay() - 1));
      return names.map((nm, i) => {
        const live = c.in_progress === wk;
        const future = live && i > today;
        return {
          day: nm, label: nm + ' ' + new Date(base + i * DAY).getUTCDate(),
          n: c.weeks_elapsed >= wk && !future ? st.filter((r) => (r['w' + wk] || '').indexOf(L[i]) >= 0).length : null,
          partial: live && i === today ? 1 : 0
        };
      });
    }
  });

  dash.calc('days_dist', {
    title: 'Days active in the week',
    description: 'For the selected cohort and week, how many starters were active on 5, 4, 3, 2, 1 or no days.',
    inputs: ['roster', 'cohort_summary'],
    fn: (roster, cs) => {
      const P = dash.params(), wk = Number(P.week) || 1, c = cs.find((x) => x.cohort === P.cohort) || cs[0];
      const st = roster.filter((r) => r.cohort === c.cohort && r.started === 1);
      return [5, 4, 3, 2, 1, 0].map((d) => ({
        days: d, label: d === 0 ? 'None' : d + (d === 1 ? ' day' : ' days'),
        n: c.weeks_elapsed >= wk && st.length ? st.filter((r) => r['d' + wk] === d).length : null
      }));
    }
  });

  dash.calc('learners_matching', {
    title: 'Learners matching the current filters',
    description: 'Learners in the selected cohort who match the status, class, AI level, reason and last-active-week filters, most urgent first, with tuition paid, refund amount and a suggested action.',
    inputs: ['roster', 'ledger'],
    fn: (roster, ledger) => {
      const P = dash.params(), money = {};
      ledger.forEach((l) => { money[l.id] = l; });
      const sets = { action: ACTION_SET(), lost: ACTION_SET().concat(['Dropped', 'Never started']) };
      function ACTION_SET() { return ['Slipping', 'At risk', 'Critical', 'Pre-start: no class']; }
      const order = ['Critical', 'At risk', 'Slipping', 'Pre-start: no class', 'Dropped', 'Never started', 'Active', 'Completed', 'Pre-start: ready'];
      const byReason = {
        'No class picked': 'Help them pick a class slot',
        'Attended day one, never marked an objective': 'Day-3 nudge: mark the first objective',
        'Stalled before finishing Getting started': 'Offer a 1:1 walkthrough of Getting started',
        'Sat a quiz, did not pass, no retake': 'Invite to retake the quiz with a study guide',
        'Missed live class, never rejoined': 'Offer a different class slot',
        'Activity gaps widening': 'Check in on pace and blockers',
        'Registered, did not attend day one': 'Call or text: offer a catch-up session'
      };
      const byTier = { 'Critical': 'Director or coach call today', 'At risk': 'Personal outreach this week', 'Slipping': 'Quick check-in message', 'Dropped': 'Win-back message, log their reason', 'Never started': 'Offer a catch-up or next cohort', 'Pre-start: no class': 'Nudge to pick a class before day one' };
      let rows = roster.filter((r) => (P.scope === 'all' && (P.f_channel || P.f_partner)) || r.cohort === P.cohort);
      if (P.f_channel) rows = rows.filter((r) => r.channel === P.f_channel);
      if (P.f_partner) rows = rows.filter((r) => r.partner === P.f_partner);
      const t = P.f_tier || 'action';
      if (t !== 'all') rows = rows.filter((r) => sets[t] ? sets[t].indexOf(r.tier) >= 0 : r.tier === t);
      if (P.f_class) rows = rows.filter((r) => r.class_label === P.f_class);
      if (P.f_level) rows = rows.filter((r) => r.ai_level === P.f_level);
      if (P.f_reason) rows = rows.filter((r) => r.likely_reason === P.f_reason);
      if (P.f_wk === 'ns') rows = rows.filter((r) => r.tier === 'Never started');
      else if (P.f_wk !== '' && P.f_wk != null) rows = rows.filter((r) => r.started === 1 && r.last_wk === Number(P.f_wk) && r.tier !== 'Active' && r.tier !== 'Completed');
      rows.sort((a, b) => order.indexOf(a.tier) - order.indexOf(b.tier) || (b.days_inactive || 0) - (a.days_inactive || 0));
      return rows.map((r) => {
        const base = byReason[r.likely_reason] || byTier[r.tier] || '';
        return {
          id: r.id, cohort: r.cohort, source: r.partner === 'Self-pay' ? 'Self-pay' : r.channel + ' · ' + r.partner, class_label: r.class_label, ai_level: r.ai_level, tier: r.tier, days_inactive: r.days_inactive,
          last_active: r.last_active, last_wk: r.last_wk, objectives_marked: r.objectives_marked, quizzes_passed: r.quizzes_passed,
          likely_reason: r.likely_reason, tuition: r.tuition, unearned: money[r.id] ? money[r.id].unearned : null,
          action: r.tier === 'Dropped' ? 'Win-back: ' + base.charAt(0).toLowerCase() + base.slice(1) : (r.tier === 'Active' || r.tier === 'Completed' || r.tier === 'Pre-start: ready') ? '' : base
        };
      });
    }
  });

  dash.calc('learners_view', {
    title: 'Learners shown in the list',
    description: 'The first 150 learners matching the filters.',
    inputs: ['learners_matching'],
    fn: (m) => m.slice(0, 150)
  });

  dash.calc('drill_meta', {
    title: 'Learner list counts',
    description: 'How many learners match the filters and how many are shown.',
    inputs: ['learners_matching'],
    fn: (m) => [{ total: m.length, shown: Math.min(150, m.length) }]
  });

  dash.calc('exec_summary', {
    title: 'Executive summary',
    description: 'Plain-English findings for the selected cohort and week: the bottom line, what is going well, what can improve and what is going wrong.',
    inputs: ['roster', 'cohort_summary', 'kpis', 'breakdown', 'money_kpis'],
    fn: (roster, cs, kp, bd, mk) => {
      const P = dash.params(), k = kp[0], wk = k.week, c = cs.find((x) => x.cohort === P.cohort) || cs[0];
      const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const fmtDate = (iso) => { const d = new Date(Date.parse(iso)); return DOW[d.getUTCDay()] + ', ' + MON[d.getUTCMonth()] + ' ' + d.getUTCDate(); };
      const num = (n) => Number(n).toLocaleString('en-US'), r1 = (v) => Math.round(v), pc = (n, d) => (d ? Math.round(100 * n / d) : 0);
      const m = mk[0], usd = (n) => '$' + Math.round(n).toLocaleString('en-US');
      const out = [], add = (kind, pri, text, tone) => out.push({ kind: kind, pri: pri, text: text, tone: tone || null });
      const avg = (a, f) => (a.length ? a.reduce((s, x) => s + f(x), 0) / a.length : null);
      const prior = cs.filter((x) => x.start_date < c.start_date && x.started > 0);
      const cls = bd.filter((r) => r.dim === 'class'), real = cls.filter((r) => r.key !== 'No class picked'), noc = cls.find((r) => r.key === 'No class picked');
      const lev = bd.filter((r) => r.dim === 'level');
      if (c.started === 0) {
        const nc = noc ? noc.registered : 0, ns = avg(prior, (x) => 100 * (x.registered - x.started) / x.registered);
        add('verdict', 1, c.label + ' starts ' + fmtDate(c.start_date) + '. There is nothing to judge yet. The job now is getting registered learners to show up.', 'mixed');
        add('good', 1, num(c.registered) + ' learners have registered, and ' + num(c.registered - nc) + ' of them have already picked a class.');
        if (nc > 0) add('improve', 2, num(nc) + ' registered learners (' + pc(nc, c.registered) + '%) have not picked a class yet. Nudge them before day one.');
        if (ns != null) add('wrong', 1, 'The biggest risk is no-shows. In earlier cohorts about ' + r1(ns) + '% of registered learners never showed up on day one. At that rate, roughly ' + r1(c.registered * ns / 100) + ' of these ' + num(c.registered) + ' will not attend, which would mean about ' + usd(c.registered * ns / 100 * (m.avg_paid || 0)) + ' in refunds.');
      } else {
        const rate = c.start_rate, pr = avg(prior, (x) => x.start_rate), pa = avg(prior.filter((x) => x.ended && x.completion_rate != null), (x) => x.completion_rate);
        // bottom line
        if (c.ended) {
          if (pa == null) add('verdict', 1, c.label + ': ' + num(c.completed) + ' of ' + num(c.started) + ' learners who started finished the program (' + r1(c.completion_rate) + '%).', 'mixed');
          else {
            const diff = c.completion_rate - pa;
            add('verdict', 1, c.label + ': ' + num(c.completed) + ' of ' + num(c.started) + ' learners who started finished the program (' + r1(c.completion_rate) + '%), ' + (diff >= 2 ? 'ahead of' : diff <= -2 ? 'behind' : 'in line with') + ' earlier cohorts (' + r1(pa) + '%).', diff >= 2 ? 'good' : diff <= -2 ? 'bad' : 'mixed');
          }
        } else if (k.week_pct == null) {
          add('verdict', 1, c.label + ' has not reached week ' + wk + ' yet.', 'mixed');
        } else if (k.delta_pts == null) {
          add('verdict', 1, c.label + ' is in progress. In week ' + wk + ', ' + r1(k.week_pct) + '% of learners who started were active. There is no earlier cohort to compare against yet.', 'mixed');
        } else {
          const d = k.delta_pts;
          add('verdict', 1, c.label + ' is ' + (d <= -10 ? 'running well behind' : d <= -3 ? 'behind' : d >= 5 ? 'ahead of' : 'about level with') + ' ' + k.prev_label + '. In week ' + wk + ', ' + r1(k.week_pct) + '% of learners who started were active, compared with ' + r1(k.prev_pct) + '%' + (k.week_partial ? ' (the week is not over yet).' : '.'), d <= -10 ? 'bad' : d <= -3 ? 'mixed' : 'good');
        }
        // going well
        if (pr == null) add('good', 1, num(c.started) + ' of ' + num(c.registered) + ' registered learners (' + r1(rate) + '%) showed up on day one.');
        else if (rate >= pr - 2) add('good', rate > pr + 2 ? 4 : 2, num(c.started) + ' of ' + num(c.registered) + ' registered learners (' + r1(rate) + '%) showed up on day one, ' + (rate > pr + 2 ? 'better than' : 'in line with') + ' earlier cohorts (' + r1(pr) + '%).');
        if (c.ever_active > 0 && k.passed_quiz / c.ever_active >= 0.75) add('good', 3, 'Learners who do engage succeed: ' + num(k.passed_quiz) + ' of the ' + num(c.ever_active) + ' who marked an objective have passed a quiz (' + pc(k.passed_quiz, c.ever_active) + '%).');
        const strong = real.filter((r) => r.active_pct != null && r.enrolled >= 3 && r.active_pct >= 45).sort((a, b) => b.active_pct - a.active_pct || b.enrolled - a.enrolled)[0];
        if (strong) add('good', 3, strong.label + ' is the strongest class: ' + strong.active_wk + ' of ' + strong.enrolled + ' learners (' + r1(strong.active_pct) + '%) were active in week ' + wk + '.');
        if (k.delta_pts != null && k.delta_pts >= 5) add('good', 5, 'Week ' + wk + ' engagement (' + r1(k.week_pct) + '%) is ' + k.delta_pts + ' points ahead of ' + k.prev_label + '.');
        if (c.ended && c.completion_rate != null) {
          if (pa != null && c.completion_rate > pa + 2) add('good', 5, num(c.completed) + ' learners finished the program (' + r1(c.completion_rate) + '%), up from ' + r1(pa) + '% in earlier cohorts.');
          else add('good', 1, num(c.completed) + ' learners finished the program (' + r1(c.completion_rate) + '%).');
        }
        // can improve
        let best = null;
        const upTo = c.in_progress ? c.in_progress - 1 : c.weeks_elapsed;
        for (let i = 1; i < upTo; i++) { const a = c['a' + i], b = c['a' + (i + 1)]; if (a != null && b != null && a - b > 0 && (!best || a - b > best.n)) best = { i: i, n: a - b }; }
        if (best && best.n >= 5) add('improve', 3, 'The biggest week-to-week loss is between week ' + best.i + ' and week ' + (best.i + 1) + ': ' + best.n + ' fewer learners were active. A mid-course check-in could catch them.');
        if (noc && noc.enrolled > 0 && pc(noc.enrolled, c.started) >= 10) add('improve', 4, num(noc.enrolled) + ' learners (' + pc(noc.enrolled, c.started) + '% of those who started) never picked a class' + (noc.active_wk != null ? ', and ' + (noc.active_wk === 0 ? 'none' : noc.active_wk) + ' of them were active in week ' + wk : '') + '. Getting them into a class is the simplest fix.');
        const big = real.filter((r) => r.enrolled >= 10 && r.active_pct != null).sort((a, b) => a.active_pct - b.active_pct)[0];
        if (big && big.active_pct < 25) add('improve', 4, big.label + ' has ' + big.enrolled + ' learners but only ' + big.active_wk + ' (' + r1(big.active_pct) + '%) were active in week ' + wk + '. It is worth finding out what is different about this class.');
        const fr = lev.find((r) => r.key === 'AI fresh'), fl = lev.find((r) => r.key === 'AI fluent');
        if (fr && fl && fr.enrolled >= 5 && fl.enrolled >= 5 && fr.active_pct != null && fl.active_pct != null && fl.active_pct - fr.active_pct >= 15) add('improve', 3, 'Newer learners are struggling more: ' + r1(fr.active_pct) + '% of AI fresh learners were active in week ' + wk + ', against ' + r1(fl.active_pct) + '% of AI fluent learners.');
        if (c.needs_outreach > 0 && !c.ended) add('improve', 5, num(c.needs_outreach) + ' learners have gone quiet for 3 to 20 days but can still be won back. A personal message this week is the best lever' + (m.at_risk > 0 ? ', with ' + usd(m.at_risk) + ' of tuition riding on it.' : '.'));
        if (pr != null && rate < pr - 2) add('improve', 4, 'Only ' + r1(rate) + '% of registered learners showed up on day one, below the ' + r1(pr) + '% of earlier cohorts.');
        if (m.kept > 0 && m.kept_pct >= 50) add('good', 3, 'We have kept ' + usd(m.kept) + ' of the ' + usd(m.collected) + ' paid in (' + r1(m.kept_pct) + '%) after refunds.');
        // going wrong
        if (m.refunded_pct != null && m.refunded_pct >= 25) add('wrong', 5, usd(m.refunded) + ' of the ' + usd(m.collected) + ' paid in (' + r1(m.refunded_pct) + '%) has been refunded, mostly from learners who never started or left early.');
        if (k.no_mark != null && k.no_mark_pct >= 25) add('wrong', 5, num(k.no_mark) + ' learners (' + r1(k.no_mark_pct) + '%) attended day one but never marked a single objective.');
        if (c.ended) { if (c.completion_rate != null && c.completion_rate < 30) add('wrong', 5, 'Only ' + num(c.completed) + ' of the ' + num(c.started) + ' learners who started (' + r1(c.completion_rate) + '%) finished the program.'); }
        else if (c.started && c.dropped / c.started >= 0.4) add('wrong', 4, num(c.dropped) + ' of ' + num(c.started) + ' learners (' + pc(c.dropped, c.started) + '%) have had no activity for three weeks or more.');
        if (k.delta_pts != null && k.delta_pts <= -10) add('wrong', 5, 'Week ' + wk + ' engagement is ' + r1(k.week_pct) + '%, versus ' + r1(k.prev_pct) + '% for ' + k.prev_label + ' at the same point, a gap of ' + Math.abs(k.delta_pts) + ' points' + (k.week_partial ? ' (the week is not over yet).' : '.'));
        const nsh = c.registered - c.started;
        if (pc(nsh, c.registered) >= 30) add('wrong', 3, num(nsh) + ' of ' + num(c.registered) + ' registered learners (' + pc(nsh, c.registered) + '%) never showed up for day one.');
      }
      if (c.started > 0 && k.week_pct != null) {
        const stc = roster.filter((r) => r.cohort === c.cohort && r.started === 1 && c.weeks_elapsed >= wk);
        const grp = (f) => {
          const mm = {};
          stc.forEach((r) => {
            const key = f(r);
            if (key == null) return;
            const o = mm[key] || (mm[key] = { k: key, n: 0, a: 0, act: 0, ch: r.channel });
            o.n++;
            if (r['d' + wk] > 0) o.a++;
            if (['Slipping', 'At risk', 'Critical'].indexOf(r.tier) >= 0) o.act++;
          });
          return Object.keys(mm).map((key) => mm[key]).filter((o) => o.n >= 8);
        };
        const overall = stc.filter((r) => r['d' + wk] > 0).length / stc.length;
        const chs = grp((r) => r.channel).sort((x, y) => y.a / y.n - x.a / x.n), pts = grp((r) => (r.partner === 'Self-pay' ? null : r.partner)).sort((x, y) => x.a / x.n - y.a / y.n);
        if (chs.length >= 2 && chs[0].a / chs[0].n - overall >= 0.05) add('good', 4, chs[0].k + ' is the best-performing channel: ' + pc(chs[0].a, chs[0].n) + '% of its learners were active in week ' + wk + ', against ' + r1(100 * overall) + '% overall.');
        if (pts.length && overall - pts[0].a / pts[0].n >= 0.10) add('improve', 5, 'Call ' + pts[0].k + ' (' + pts[0].ch + '): only ' + pts[0].a + ' of its ' + pts[0].n + ' learners (' + pc(pts[0].a, pts[0].n) + '%) were active in week ' + wk + ', against ' + r1(100 * overall) + '% overall' + (pts[0].act > 0 ? ', and ' + pts[0].act + ' of them can still be won back.' : '.'));
      }
      const fallback = { good: 'No area is clearly ahead of earlier cohorts yet.', improve: 'Nothing stands out. Keep an eye on the early-warning list below.', wrong: 'No major red flags for this cohort and week.' };
      const rows = [];
      ['verdict', 'good', 'improve', 'wrong'].forEach((kind) => {
        const picks = out.filter((x) => x.kind === kind).sort((a, b) => b.pri - a.pri).slice(0, kind === 'verdict' ? 1 : 3);
        if (!picks.length) picks.push({ kind: kind, text: fallback[kind], tone: null });
        picks.forEach((x) => rows.push({ kind: x.kind, order: rows.length, text: x.text, tone: x.tone }));
      });
      return rows;
    }
  });

  /* ---------------- helpers ---------------- */

  const h = (tag, cls, txt) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  };
  const mark = (e, src, field, row) => {
    e.setAttribute('data-source', src);
    e.setAttribute('data-field', field);
    if (row != null) e.setAttribute('data-row', String(row));
    return e;
  };
  const vs = (txt, cls, src, field, row) => mark(h('span', cls, txt), src, field, row);

  function load(el, ids, cols) {
    const gs = ids.map((i) => dash.data(i));
    const loading = gs.some((g) => g.status === 'loading');
    el.classList.toggle('dash-skeleton', loading);
    if (gs.every((g) => g.status === 'ok')) return gs.map((g) => g.data);
    if (loading) { el.replaceChildren(); return null; }
    const bad = gs.some((g) => g.status === 'error' || g.status === 'missing');
    const msg = bad ? 'This part could not load.' : 'Waiting on data access.';
    if (cols) { const tr = h('tr'), td = h('td', 'scc-fail', msg); td.colSpan = cols; tr.append(td); el.replaceChildren(tr); }
    else el.replaceChildren(h('p', 'scc-fail', msg));
    return null;
  }

  function tipper(host) {
    const t = h('div', 'scc-tip');
    t.hidden = true;
    host.append(t);
    return {
      show(ev, lines) {
        t.replaceChildren(...lines.map((l, i) => h('div', i ? '' : 'scc-tip-h', l)));
        t.hidden = false;
        const r = host.getBoundingClientRect();
        let x = ev.clientX - r.left + 12;
        const y = ev.clientY - r.top + 14, w = t.offsetWidth;
        if (x + w > r.width) x = Math.max(0, ev.clientX - r.left - w - 12);
        t.style.left = x + 'px';
        t.style.top = y + 'px';
      },
      hide() { t.hidden = true; }
    };
  }

  function barRows(el, rows, o) {
    let tip = null;
    const list = h('div', 'scc-list');
    rows.forEach((r, i) => {
      const row = h(o.onClick ? 'button' : 'div', 'scc-row' + (o.active && o.active(r) ? ' is-on' : ''));
      if (o.onClick) { row.type = 'button'; row.addEventListener('click', () => o.onClick(r)); }
      const lab = h('div', 'scc-lab');
      const lm = h('span', 'scc-lab-main', o.label(r));
      if (o.labelClass && o.labelClass(r)) lm.classList.add(o.labelClass(r));
      lab.append(lm);
      const sub = o.sub ? o.sub(r) : '';
      if (sub) lab.append(h('span', 'scc-lab-sub', sub));
      const track = h('div', 'scc-track');
      o.segs(r).forEach((s) => {
        if (!s.v) return;
        const seg = h('i', 'scc-seg');
        seg.style.width = (100 * s.v / o.max) + '%';
        seg.style.background = s.color;
        track.append(seg);
      });
      const val = h('div', 'scc-val');
      o.vals(r, i).forEach((v) => val.append(v));
      row.append(lab, track, val);
      row.addEventListener('pointermove', (ev) => tip && tip.show(ev, o.tip(r)));
      row.addEventListener('pointerleave', () => tip && tip.hide());
      list.append(row);
    });
    el.replaceChildren(list);
    tip = tipper(el);
  }

  function put(name, id, field, fmt, cls) {
    dash.draw(name, (el) => {
      const g = dash.data(id);
      el.classList.toggle('dash-skeleton', g.status === 'loading');
      if (g.status !== 'ok' || !g.data.length) { el.textContent = '—'; return; }
      const row = g.data[0], v = row[field];
      el.textContent = fmt ? fmt(v, row) : (v == null ? '—' : String(v));
      if (cls) cls(el, v, row);
    });
  }
  const goodBad = (el, v) => { el.classList.toggle('good', v != null && v > 0); el.classList.toggle('bad', v != null && v < 0); };

  function summaryRow(id) {
    const g = dash.data('cohort_summary');
    return g.status === 'ok' ? g.data.find((x) => x.cohort === id) : null;
  }
  function selectCohort(id) {
    const c = summaryRow(id);
    if (!c) return;
    dash.setParams(Object.assign({ cohort: id, week: String(c.in_progress || c.weeks_elapsed || 1), f_tier: 'action' }, FILTER_RESET));
  }
  function drill(p) {
    dash.setParams(Object.assign({}, FILTER_RESET, { view: 'warning' }, p));
    setTimeout(() => {
      const t = document.getElementById('learners-card');
      if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }
  const short = (label) => String(label || '').split(' ')[0].slice(0, 3);
  const thresholdClass = (p) => (p == null ? '' : p < 25 ? 'bad' : p < 45 ? 'warn' : 'good');

  /* ---------------- controls (listeners only) ---------------- */

  document.querySelectorAll('[data-wk]').forEach((b) => b.addEventListener('click', () => dash.setParams({ week: b.getAttribute('data-wk') })));
  document.querySelectorAll('[data-dim]').forEach((b) => b.addEventListener('click', () => dash.setParams({ dim: b.getAttribute('data-dim') })));
  document.querySelectorAll('[data-minw]').forEach((b) => b.addEventListener('click', () => dash.setParams({ min_weeks: b.getAttribute('data-minw') })));
  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => dash.setParams({ view: b.getAttribute('data-view') })));
  document.querySelectorAll('[data-play]').forEach((b) => b.addEventListener('click', () => dash.setParams({ f_play: b.getAttribute('data-play') })));
  document.querySelectorAll('[data-scope]').forEach((b) => b.addEventListener('click', () => dash.setParams({ scope: b.getAttribute('data-scope') })));
  document.querySelectorAll('[data-unit]').forEach((b) => b.addEventListener('click', () => dash.setParams({ unit: b.getAttribute('data-unit') })));
  document.querySelectorAll('[data-tier]').forEach((b) => b.addEventListener('click', () => dash.setParams({ f_tier: b.getAttribute('data-tier') })));

  dash.onData(() => {
    const P = dash.params(), cs = dash.data('cohort_summary');
    const c = cs.status === 'ok' ? cs.data.find((x) => x.cohort === P.cohort) : null;
    document.querySelectorAll('[data-wk]').forEach((b) => {
      const k = Number(b.getAttribute('data-wk')), on = String(P.week) === b.getAttribute('data-wk');
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.disabled = c ? k > c.weeks_elapsed : false;
    });
    document.querySelectorAll('[data-dim]').forEach((b) => { const on = P.dim === b.getAttribute('data-dim'); b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    document.querySelectorAll('[data-unit]').forEach((b) => { const on = P.unit === b.getAttribute('data-unit'); b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    document.querySelectorAll('[data-tier]').forEach((b) => { const on = P.f_tier === b.getAttribute('data-tier'); b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    document.querySelectorAll('[data-minw]').forEach((b) => { const on = String(P.min_weeks) === b.getAttribute('data-minw'); b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    document.querySelectorAll('[data-scope]').forEach((b) => { const on = P.scope === b.getAttribute('data-scope'); b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    document.querySelectorAll('[data-view]').forEach((b) => { const on = (P.view || 'exec') === b.getAttribute('data-view'); b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    document.querySelectorAll('[data-play]').forEach((b) => { const on = (P.f_play || 'all') === b.getAttribute('data-play'); b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    document.querySelectorAll('[data-pane]').forEach((t) => { t.hidden = (P.view || 'exec') !== t.getAttribute('data-pane'); });
    document.querySelectorAll('#mom-pct').forEach((t) => { t.hidden = P.unit === 'n'; });
    document.querySelectorAll('#mom-n').forEach((t) => { t.hidden = P.unit !== 'n'; });
  });

  /* ---------------- drawings ---------------- */


  function execList(name, kind) {
    dash.draw(name, (el) => {
      const d = load(el, ['exec_summary']);
      if (!d) return;
      el.replaceChildren(...d[0].map((r, i) => [r, i]).filter((p) => p[0].kind === kind).map((p) => mark(h('li', '', p[0].text), 'exec_summary', 'text', p[1])));
    });
  }
  execList('x_good', 'good');
  execList('x_improve', 'improve');
  execList('x_wrong', 'wrong');
  put('x_label', 'kpis', 'label');
  put('x_week', 'kpis', 'week');
  dash.draw('x_verdict', (el) => {
    const d = load(el, ['exec_summary']);
    if (!d) return;
    const i = d[0].findIndex((r) => r.kind === 'verdict');
    if (i < 0) { el.textContent = ''; return; }
    el.textContent = d[0][i].text;
    el.setAttribute('data-field', 'text');
    el.setAttribute('data-row', String(i));
    ['good', 'mixed', 'bad'].forEach((t) => el.classList.toggle('tone-' + t, d[0][i].tone === t));
  });

  put('m_paid', 'money_kpis', 'collected', (v) => usd(v));
  put('m_learners', 'money_kpis', 'learners', num);
  put('m_avg', 'money_kpis', 'avg_paid', (v) => usd(v));
  put('m_kept', 'money_kpis', 'kept', (v) => usd(v));
  put('m_kept_pct', 'money_kpis', 'kept_pct', pc);
  put('m_refunded', 'money_kpis', 'refunded', (v) => usd(v));
  put('m_refunded_pct', 'money_kpis', 'refunded_pct', pc);
  put('m_open', 'money_kpis', 'open_unearned', (v) => usd(v));
  put('m_atrisk', 'money_kpis', 'at_risk', (v) => usd(v));

  dash.draw('money_bar', (el) => {
    const d = load(el, ['money_kpis']);
    if (!d) return;
    const m = d[0][0];
    const segs = [
      { k: 'kept', label: 'Kept', v: m.kept, color: 'var(--s-completed)' },
      { k: 'open_unearned', label: 'Still to earn', v: m.open_unearned, color: 'var(--c-count)' },
      { k: 'held', label: 'Held until day one', v: m.held, color: 'var(--s-never)' },
      { k: 'refunded', label: 'Refunded', v: m.refunded, color: 'var(--s-dropped)' }
    ].filter((s) => s.v > 0);
    const total = m.collected || 1;
    let tip = null;
    const stack = h('div', 'scc-stack');
    stack.setAttribute('role', 'img');
    stack.setAttribute('aria-label', 'Tuition paid in, split into kept, still to earn, held and refunded');
    segs.forEach((s) => {
      const b = h('div');
      b.style.flex = s.v + ' 1 0';
      b.style.background = s.color;
      b.style.minWidth = '3px';
      b.addEventListener('pointermove', (ev) => tip && tip.show(ev, [s.label, usd(s.v) + ' · ' + pc(100 * s.v / total) + ' of paid in']));
      b.addEventListener('pointerleave', () => tip && tip.hide());
      stack.append(b);
    });
    const legend = h('div', 'scc-legend');
    segs.forEach((s) => {
      const sp = h('span'), sw = h('i');
      sw.style.background = s.color;
      sp.append(sw, s.label + ' ', vs(usd(s.v), '', 'money_kpis', s.k, 0));
      legend.append(sp);
    });
    el.replaceChildren(stack, legend);
    tip = tipper(el);
  });

  dash.draw('money_body', (tb) => {
    const d = load(tb, ['money_rows'], 7);
    if (!d) return;
    tb.replaceChildren(...d[0].map((r) => {
      const tr = h('tr');
      tr.setAttribute('data-key', r.key);
      [['label', r.label], ['learners', num(r.learners)], ['paid', usd(r.paid)], ['weeks_charged', r.weeks_charged == null ? '—' : String(r.weeks_charged)], ['kept', usd(r.kept)], ['refunded', usd(r.refunded)], ['open', usd(r.open)]].forEach((c) => tr.append(h('td', c[0] === 'label' ? '' : 'num', c[1])));
      return tr;
    }));
  });

  dash.draw('moneyc_body', (tb) => {
    const d = load(tb, ['money_cohorts'], 6);
    if (!d) return;
    const P = dash.params();
    tb.replaceChildren(...d[0].map((r) => {
      const tr = h('tr', r.cohort === P.cohort ? 'is-sel' : '');
      tr.setAttribute('data-key', r.cohort);
      tr.tabIndex = 0;
      tr.addEventListener('click', () => selectCohort(r.cohort));
      tr.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); selectCohort(r.cohort); } });
      [['label', r.label], ['collected', usd(r.collected)], ['kept', usd(r.kept)], ['refunded', usd(r.refunded)], ['open_unearned', usd(r.open_unearned)], ['kept_pct', pc(r.kept_pct)]].forEach((c) => tr.append(h('td', c[0] === 'label' ? '' : 'num', c[1])));
      return tr;
    }));
  });

  const heatBg = (v) => (v == null ? '' : 'color-mix(in srgb, ' + (v >= 45 ? 'var(--s-active)' : v >= 25 ? 'var(--s-slipping)' : 'var(--s-critical)') + ' 42%, transparent)');
  function sourceBody(tb, level, cells) {
    const d = load(tb, ['sources'], cells.length);
    if (!d) return;
    const P = dash.params(), rows = d[0].filter((r) => r.level === level);
    if (!rows.length) { const tr = h('tr'), td = h('td', 'scc-fail', 'No learners in this view.'); td.colSpan = cells.length; tr.append(td); tb.replaceChildren(tr); return; }
    tb.replaceChildren(...rows.map((r) => {
      const tr = h('tr', (level === 'channel' ? P.f_channel === r.label : P.f_partner === r.label) ? 'is-sel' : '');
      tr.setAttribute('data-key', r.key);
      tr.tabIndex = 0;
      const go = () => drill(level === 'channel' ? { f_channel: r.label, f_tier: 'all' } : { f_partner: r.label, f_tier: 'all' });
      tr.addEventListener('click', go);
      tr.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(); } });
      cells.forEach((c) => {
        const v = r[c.f], td = h('td', c.f === 'label' || c.f === 'channel' ? '' : 'num', v == null ? '—' : c.fmt ? c.fmt(v) : String(v));
        if (c.heat && v != null) td.style.background = heatBg(v);
        tr.append(td);
      });
      return tr;
    }));
  }
  dash.draw('channels_body', (tb) => sourceBody(tb, 'channel', [
    { f: 'label' }, { f: 'learners', fmt: num }, { f: 'started', fmt: num }, { f: 'start_rate', fmt: pc }, { f: 'no_mark_pct', fmt: pc },
    { f: 'wk_active_pct', fmt: pc, heat: true }, { f: 'finished_pct', fmt: pc }, { f: 'dropped', fmt: num }, { f: 'needs_outreach', fmt: num },
    { f: 'paid_in', fmt: usd }, { f: 'kept_pct', fmt: pc }, { f: 'at_risk', fmt: usd }, { f: 'refunded', fmt: usd }]));
  dash.draw('partners_body', (tb) => sourceBody(tb, 'partner', [
    { f: 'label' }, { f: 'channel' }, { f: 'learners', fmt: num }, { f: 'started', fmt: num }, { f: 'wk_active_pct', fmt: pc, heat: true },
    { f: 'no_mark_pct', fmt: pc }, { f: 'dropped', fmt: num }, { f: 'needs_outreach', fmt: num }, { f: 'at_risk', fmt: usd }, { f: 'refunded', fmt: usd }]));

  dash.draw('plays_body', (tb) => {
    const d = load(tb, ['plays'], 6);
    if (!d) return;
    const P = dash.params(), f = P.f_play || 'all';
    tb.replaceChildren(...d[0].map((r) => {
      const tr = h('tr', f === r.key ? 'is-sel' : '');
      tr.setAttribute('data-key', r.key);
      tr.tabIndex = 0;
      const go = () => dash.setParams({ f_play: f === r.key ? 'all' : r.key });
      tr.addEventListener('click', go);
      tr.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(); } });
      const c = (txt, cls) => h('td', cls || 'txt', txt);
      tr.append(c(r.signal, 'txt b'), c(num(r.count), 'num'), c(r.when), c(r.how), c(r.style), c(r.message));
      return tr;
    }));
  });


  /* ---------------- light / dark mode ---------------- */
  (function themeToggle() {
    const KEY = 'scc_theme', root = document.documentElement;
    const get = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
    const put = (v) => { try { localStorage.setItem(KEY, v); } catch (e) { /* storage unavailable */ } };
    const systemDark = () => window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark = () => { const t = root.getAttribute('data-theme'); return t ? t === 'dark' : systemDark(); };
    const saved = get();
    if (saved === 'light' || saved === 'dark') root.setAttribute('data-theme', saved);
    const label = () => { const b = document.getElementById('theme-toggle'); if (b) b.textContent = isDark() ? 'Light mode' : 'Dark mode'; };
    const wire = () => {
      const b = document.getElementById('theme-toggle');
      if (!b || b._wired) return label();
      b._wired = true;
      b.addEventListener('click', () => { const next = isDark() ? 'light' : 'dark'; root.setAttribute('data-theme', next); put(next); label(); });
      label();
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
    setTimeout(wire, 400);
  })();

  /* ---------------- student file: communication log per learner ---------------- */
  const LOG_KEY = 'scc_student_log', STAFF_KEY = 'scc_staff_name', DAYMS = 864e5;
  let MEM = null, FR = [], FRMAP = {};
  const mem = () => { if (!MEM) { try { MEM = JSON.parse(localStorage.getItem(LOG_KEY) || '{}') || {}; } catch (e) { MEM = {}; } } return MEM; };
  const logAdd = (id, e) => { const m = mem(); (m[id] = m[id] || []).push(e); try { localStorage.setItem(LOG_KEY, JSON.stringify(m)); } catch (x) { /* storage unavailable: kept for this visit */ } };
  const staffName = () => { try { return localStorage.getItem(STAFF_KEY) || ''; } catch (e) { return ''; } };
  const fmtDT = (iso) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  const fmtD = (ms) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const REPLIES = ['Sorry, work has been crazy. I will get back to it this weekend.', 'A family thing came up. Is there a later class time I could switch to?', 'I got stuck on the first quiz and felt behind, so I stopped.', 'Thanks for checking in. I will log in tonight.'];

  /* Sample history so each file has something to read. The live product writes the real log. */
  function seedLog(r) {
    const n = parseInt(String(r.id).replace(/\D/g, ''), 10) || 0, S = Date.parse(r.start_date), A = Date.parse(r.as_of), out = [];
    const add = (t, ch, dir, subject, body, outcome, by) => { if (t <= A) out.push({ t: new Date(t + (9 + (n % 8)) * 36e5).toISOString(), ch: ch, dir: dir, subject: subject, body: body, outcome: outcome || '', by: by || (dir === 'In' ? r.name : 'Student Success team'), sample: 1 }); };
    const reply = (t, ch, k) => add(t, ch, 'In', 'Reply', REPLIES[(n + k) % REPLIES.length], 'Received', r.name);
    add(S - 14 * DAYMS, 'Email', 'Out', 'Welcome to the program', 'Hi ' + r.first + ', welcome. Your cohort starts ' + fmtD(S) + '. Here is what to expect in the first week.', 'Delivered');
    if (r.class_slot !== 'No class picked') add(S - 10 * DAYMS, 'Email', 'Out', 'Your class slot is confirmed', 'Your class is ' + r.class_slot + '. We have held your seat.', 'Delivered');
    else { add(S - 7 * DAYMS, 'Email', 'Out', 'Pick your class slot', 'Hi ' + r.first + ', please pick your class slot so your seat is held.', 'No reply'); add(S - 3 * DAYMS, 'Text', 'Out', 'Pick your class slot (reminder)', 'Quick reminder to pick your class slot before ' + fmtD(S) + '.', 'No reply'); }
    add(S - DAYMS, 'Text', 'Out', 'Day one is tomorrow', 'Hi ' + r.first + ', day one is tomorrow. See you there.', 'Delivered');
    if (!r.started && S <= A) {
      add(S + DAYMS, 'Text', 'Out', 'We missed you on day one', 'Hi ' + r.first + ', we missed you on day one and your seat is still yours. Want a catch-up session?', 'No reply');
      const rep = n % 3 === 0;
      add(S + 4 * DAYMS, 'Email', 'Out', 'Catch-up session offer', 'Here is a catch-up session you can book in one tap.', rep ? 'Replied' : 'No reply');
      if (rep) reply(S + 5 * DAYMS, 'Email', 0);
    }
    if (r.started && r.last_active) {
      const la = Date.parse(r.last_active), bad = ['Slipping', 'At risk', 'Critical', 'Dropped'].indexOf(r.tier) >= 0;
      if (bad) { const rep = n % 2 === 1; add(la + 3 * DAYMS, 'Discord', 'Out', 'Check-in', 'Hey ' + r.first + ', have not seen you in a few days. Everything okay?', rep ? 'Replied' : 'No reply'); if (rep) reply(la + 4 * DAYMS, 'Discord', 1); }
      if (['At risk', 'Critical', 'Dropped'].indexOf(r.tier) >= 0) add(la + 7 * DAYMS, 'Email', 'Out', 'Let us get you back on track', 'It has been a week. Would a different class time or a quick 1:1 help?', 'No reply');
      if (['Critical', 'Dropped'].indexOf(r.tier) >= 0) add(la + 14 * DAYMS, 'Text', 'Out', 'Can we talk today?', 'You are close to being dropped and I do not want that. Can we talk for 10 minutes today?', 'No reply');
      if (r.tier === 'Dropped') add(la + 21 * DAYMS, 'Email', 'Out', 'We would love to have you back', 'You can pick up where you left off or join the next cohort.', 'No reply');
      if (r.likely_reason && r.likely_reason.indexOf('Sat a quiz') === 0 && r.tier !== 'Completed') { add(la + DAYMS, 'Discord', 'Out', 'About your quiz', 'A quiz is a checkpoint, not a verdict. Which question felt unclear?', 'Replied'); add(la + 2 * DAYMS, 'Discord', 'In', 'Reply', 'Question 4 made no sense to me. The example did not match the question.', 'Received', r.name); }
      if (r.tier === 'Completed') add(la + DAYMS, 'Email', 'Out', 'Congratulations on finishing', 'You finished the program. Here is what comes next.', 'Delivered');
    }
    return out;
  }
  const fileLog = (r) => seedLog(r).concat(mem()[r.id] || []).sort((a, b) => (a.t < b.t ? 1 : -1));

  /* Sample test scores in percent. The live product sends real scores (points earned and points possible). */
  const PASS_MARK = 70;
  function scoresFor(r, c) {
    const n = parseInt(String(r.id).replace(/\D/g, ''), 10) || 0, S = Date.parse(c.start_date), A = Date.parse(c.as_of), out = [];
    const p = Math.min(6, Number(r.quizzes_passed) || 0), fail = r.started && r.likely_reason && r.likely_reason.indexOf('Sat a quiz') === 0 && !r.completed;
    const total = Math.min(6, p + (fail ? 1 : 0));
    for (let k = 1; k <= total; k++) {
      const t = S + (7 * k - 3) * DAYMS;
      if (t > A) break;
      const bad = fail && k === total;
      out.push({ n: k, name: 'Quiz ' + k, t: t, pct: bad ? 38 + ((n * 11) % 28) : PASS_MARK + ((n * 7 + k * 13) % 29), attempts: bad ? 1 : 1 + ((n + k) % 4 === 0 ? 1 : 0) });
    }
    return out;
  }

  dash.calc('files_roster', {
    title: 'Student files roster',
    description: 'Every learner with name, email, cohort, status, weekly activity and the suggested next outreach, used by the student search and the student file.',
    inputs: ['roster', 'cohorts', 'playbook'],
    fn: (roster, cohorts, pb) => {
      const lab = {}, co = {};
      pb.forEach((p) => { lab[p.key] = p; });
      cohorts.forEach((c) => { co[c.cohort] = c; });
      return roster.map((r) => {
        let play = '';
        if (r.tier === 'Pre-start: no class') play = 'class';
        else if (r.tier === 'Never started') play = 'noshow';
        else if (r.tier === 'Dropped') play = 'winback';
        else if (r.tier === 'Completed' || r.tier === 'Pre-start: ready') play = '';
        else if (r.likely_reason && r.likely_reason.indexOf('Sat a quiz') === 0 && r.tier !== 'Active') play = 'quiz';
        else if (r.tier === 'Slipping') play = r.ever_active === 0 ? 'nomark' : 'slip';
        else if (r.tier === 'At risk') play = r.ever_active === 0 ? 'nomark' : 'risk';
        else if (r.tier === 'Critical') play = r.ever_active === 0 ? 'nomark' : 'crit';
        const p = lab[play || 'slip'], c = co[r.cohort];
        const quiz = r.completed ? 'Passed all' : Number(r.quizzes_passed) > 0 ? r.quizzes_passed + ' passed' : r.started ? 'None passed' : '—';
        return Object.assign({}, r, contactFor(r.id), {
          scores: scoresFor(r, c), cohort_label: c.label, start_date: c.start_date, as_of: c.as_of, play: play || 'slip', suggested: play ? 1 : 0, quiz: quiz,
          play_label: play ? p.signal : 'Routine check-in', how: p.how, when_: play ? p.when : 'Any time', message: p.message
        });
      });
    }
  });

  const SF_DEFS = [
    ['Student file', 'One page per student with their details, weekly activity, test scores and every contact we have had with them.'],
    ['Contact', 'One entry in the log: a message sent, a message received, a call, a meeting or a note. Each has a date and time, a channel, a direction, who made it, and an outcome.'],
    ['Channel', 'How the contact happened: Email, Text, Discord, Phone call, In person, or Note (an internal note with no message sent).'],
    ['Direction', 'Sent means we reached out to the student. From student means they contacted us.'],
    ['Outcome', 'What happened. Delivered: sent and not rejected. Replied: the student answered. No reply: no answer yet. Booked a call: a time was agreed. Resolved: the issue is closed. Escalated: passed to a manager. Left a message: voicemail or message with no answer. Received: a message from the student. Approved and sent: written in Review outreach, approved by staff.'],
    ['Test score (percent)', 'Points earned divided by points possible, times 100, shown as a whole percent.'],
    ['Pass mark', PASS_MARK + ' percent. This is an assumption in the mock-up. Instructors must confirm the real mark.'],
    ['Average score', 'The mean of the counted score for each quiz taken, every quiz weighted equally.'],
    ['Latest score', 'The score on the most recent quiz the student sat.'],
    ['Counted attempt', 'When a student retakes a quiz, the best attempt is the one counted for passed and for the average. To confirm with instructors.'],
    ['Not yet available', 'The student has not sat a quiz, or the live product has not sent the score yet.'],
    ['Days quiet', 'Days since the student last marked an objective or sat a quiz. Students who attended day one but never marked anything are counted from day one.'],
    ['Last contact', 'The date and time of the newest entry in the log, in either direction.'],
    ['Sample history', 'Contacts invented for this mock-up. Real ones come from the live product and carry no such label.']
  ];
  const SF_LIMITS = [
    'Names and email addresses are made up. Every address ends in example.com, so nothing real can be emailed by accident.',
    'The earlier history in each file is invented. Only contacts you log or approve here are real entries, and they are kept in this browser only. Another person opening this page will not see them, and clearing the browser deletes them.',
    'There is no sign-in. You type your own name when logging. Entries cannot be edited, deleted or time-stamped by a server, and there is no record of who changed what.',
    'Test scores are invented, shown as one attempt per quiz, and use an assumed pass mark of ' + PASS_MARK + ' percent. There is no question-level detail and no retake history.',
    'Review outreach and Approve and send open your own email app with the message filled in. Nothing is sent from this page. Text and Discord messages cannot be sent at all, and there is no delivery, bounce, open or reply tracking, so a reply has to be logged by hand.',
    'Download exports only what is in this browser, which is the sample history plus your own entries.',
    'The page cannot control who sees student files. Access depends on how the link is shared. A live version needs sign-in, roles (who may view or write), an audit trail, consent for text messages, and a retention rule for student data.'
  ];
  const sup = (n) => h('sup', 'sf-n', String(n));

  const SF = { back: null, pan: null, id: null };
  function csvOf(r) {
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = [['When', 'Channel', 'Direction', 'By', 'Subject', 'Message', 'Outcome', 'Sample history'].map(q).join(',')];
    fileLog(r).forEach((e) => rows.push([fmtDT(e.t), e.ch, e.dir === 'Out' ? 'Sent to student' : 'From student', e.by, e.subject, e.body, e.outcome, e.sample ? 'yes' : 'no'].map(q).join(',')));
    return rows.join('\r\n');
  }
  function buildFile() {
    const back = h('div', 'sf-back'), pan = h('aside', 'sf');
    back.hidden = true; pan.setAttribute('role', 'dialog'); pan.setAttribute('aria-label', 'Student file');
    back.append(pan); document.body.append(back);
    const close = () => { back.hidden = true; document.body.classList.remove('rv-lock'); };
    back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !back.hidden && (!RV || RV.back.hidden)) close(); });
    SF.back = back; SF.pan = pan; SF.close = close;
  }
  function renderFile() {
    const r = FRMAP[SF.id]; if (!r) return;
    const log = fileLog(r), pan = SF.pan;
    const head = h('div', 'sf-head'), x = h('button', 'rv-x', '×'), who = h('div', 'sf-who');
    x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.addEventListener('click', SF.close);
    const t = h('h3', '', r.name), pill = h('span', 'tier', r.tier);
    pill.style.setProperty('--tc', TIER_COLOR[r.tier] || 'var(--cds-chart-muted)');
    who.append(t, pill);
    head.append(who, x);
    const meta = h('div', 'rv-ctx'); const metaNote = h('p', 'sf-sum', 'Sample student details'); metaNote.append(sup(1));
    [['Student ID', r.id], ['Email', r.email], ['Cohort', r.cohort_label], ['Class', r.class_label], ['Channel', r.partner === 'Self-pay' ? 'Self-pay' : r.channel + ' · ' + r.partner], ['Tuition', usd(r.tuition)], ['Last active', r.last_active ? r.last_active + (r.days_inactive != null ? ' (' + r.days_inactive + ' days ago)' : '') : 'Never'], ['Quizzes', r.quiz]].forEach((p) => { const d = h('div', 'rv-c'); d.append(h('span', '', p[0]), h('b', '', p[1])); meta.append(d); });
    const strip = h('div', 'sf-strip');
    const cell = (lab, txt, cls) => { const c = h('div', 'sf-cell ' + cls); c.append(h('span', '', lab), h('b', '', txt)); return c; };
    strip.append(cell('Registered', '✓', 'jc-reg'), cell('Day one', r.started ? '✓' : '✗', r.started ? 'jc-ok' : 'jc-0'));
    for (let k = 1; k <= 6; k++) { const v = r['d' + k]; strip.append(cell('Wk ' + k, v == null ? '·' : String(v), v == null ? 'jc-na' : v === 0 ? 'jc-0' : v < 3 ? 'jc-1' : 'jc-3')); }
    const acts = h('div', 'rv-foot'), rev = h('button', 'scc-btn is-on', 'Review outreach (' + r.play_label + ')'), dl = h('button', 'scc-btn', 'Download this log (CSV)');
    rev.type = 'button'; dl.type = 'button';
    rev.addEventListener('click', () => openReview(r, rev));
    rev.append(sup(5)); dl.append(sup(6));
    dl.addEventListener('click', () => { try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csvOf(r)], { type: 'text/csv' })); a.download = r.id + '-communication-log.csv'; document.body.append(a); a.click(); a.remove(); } catch (e) { toast('Download is not available here.'); } });
    acts.append(rev, h('span', 'rv-sp'), dl);
    const sum = h('p', 'sf-sum'), outs = log.filter((e) => e.dir === 'Out').length, ins = log.length - outs, last = log[0];
    sum.textContent = log.length + ' contacts logged (' + outs + ' sent, ' + ins + ' from the student)' + (last ? '. Last contact: ' + last.ch + ' on ' + fmtDT(last.t) + '.' : '.');
    sum.append(sup(2));

    /* test scores */
    const sc = h('div', 'sf-sc'), sh = h('h4', 'sf-h', 'Test scores (percent)');
    sh.append(sup(4)); sc.append(sh);
    if (!r.scores.length) sc.append(h('p', 'scc-note', 'Not yet available. ' + (r.started ? 'This student has not sat a quiz that has been scored.' : 'This student has not started.') + ' Scores appear here as the live product sends them.'));
    else {
      const avg = Math.round(r.scores.reduce((a, s) => a + s.pct, 0) / r.scores.length), lastS = r.scores[r.scores.length - 1], np = r.scores.filter((s) => s.pct >= PASS_MARK).length;
      sc.append(h('p', 'sf-sum', 'Average ' + avg + '% · Latest ' + lastS.pct + '% (' + lastS.name + ') · ' + np + ' of ' + r.scores.length + ' passed · Pass mark ' + PASS_MARK + '%'));
      r.scores.forEach((s) => {
        const row = h('div', 'sf-score'), bar = h('div', 'sf-bar'), fill = h('i', ''), pass = s.pct >= PASS_MARK;
        fill.style.width = s.pct + '%'; fill.style.background = pass ? 'var(--s-active,#22b05d)' : 'var(--s-critical,#e5372a)';
        const mk = h('b', 'sf-pm'); mk.style.left = PASS_MARK + '%'; bar.append(fill, mk);
        row.append(h('span', 'sf-qn', s.name), h('span', 'sf-qd', fmtD(s.t)), bar, h('span', 'sf-pct ' + (pass ? 'good' : 'bad'), s.pct + '%'), h('span', 'sf-res2', pass ? 'Passed' : 'Not passed'));
        sc.append(row);
      });
    }
    /* log a contact */
    const form = h('div', 'sf-form'), lab = (tx, el) => { const l = h('label', 'qa-f'); l.append(h('span', '', tx), el); return l; };
    const by = h('input'), ch = h('select'), dir = h('select'), oc = h('select'), subj = h('input'), note = h('textarea'), err = h('p', 'rv-err'), save = h('button', 'scc-btn is-on', 'Save to student file');
    by.type = 'text'; by.placeholder = 'Your name'; by.value = staffName(); subj.type = 'text'; subj.placeholder = 'Optional'; note.rows = 3; note.placeholder = 'What was said, what was agreed, what happens next'; err.hidden = true; save.type = 'button';
    ['Email', 'Text', 'Discord', 'Phone call', 'In person', 'Note'].forEach((v) => ch.append(new Option(v, v)));
    dir.append(new Option('We contacted them', 'Out'), new Option('They contacted us', 'In'));
    ['Replied', 'No reply', 'Booked a call', 'Resolved', 'Escalated', 'Left a message'].forEach((v) => oc.append(new Option(v, v)));
    const g = h('div', 'qa-row'); g.append(lab('Your name', by), lab('Channel', ch), lab('Direction', dir), lab('Outcome', oc));
    const fh = h('h4', 'sf-h', 'Log a contact'); fh.append(sup(3));
    form.append(fh, g, lab('Subject', subj), lab('Notes', note), err, save);
    save.addEventListener('click', () => {
      if (!by.value.trim()) { err.textContent = 'Add your name so the log shows who made the contact.'; err.hidden = false; by.focus(); return; }
      if (!note.value.trim()) { err.textContent = 'Write a note about the contact.'; err.hidden = false; note.focus(); return; }
      try { localStorage.setItem(STAFF_KEY, by.value.trim()); } catch (e) { /* ignore */ }
      logAdd(r.id, { t: new Date().toISOString(), ch: ch.value, dir: dir.value, subject: subj.value.trim() || (dir.value === 'Out' ? 'Contact' : 'Reply'), body: note.value.trim(), outcome: oc.value, by: dir.value === 'Out' ? by.value.trim() : r.name, sample: 0 });
      renderFile();
      toast('Saved to ' + r.name + "'s file.");
    });
    /* timeline */
    const tl = h('div', 'sf-tl');
    tl.append(h('h4', 'sf-h', 'Communication history, newest first'));
    if (!log.length) tl.append(h('p', 'scc-note', 'No contact yet.'));
    log.forEach((e) => {
      const it = h('div', 'sf-it ' + (e.dir === 'In' ? 'is-in' : 'is-out')), top = h('div', 'sf-top');
      top.append(h('span', 'sf-ch ch-' + e.ch.replace(/\s/g, '').toLowerCase(), e.ch), h('b', '', e.subject || ''), h('span', 'sf-when', fmtDT(e.t)));
      const sub = h('div', 'sf-sub'); sub.append(h('span', '', (e.dir === 'Out' ? 'Sent by ' : 'From ') + e.by));
      if (e.outcome) sub.append(h('span', 'sf-oc', e.outcome));
      if (e.sample) sub.append(h('span', 'sf-sample', 'sample history'));
      it.append(top, sub, h('p', 'sf-body', e.body));
      tl.append(it);
    });

    /* definitions and limits */
    const lim = h('div', 'sf-lim'), lh = h('h4', 'sf-h', 'Limits of this mock-up'), ol = h('ol', 'sf-ol');
    SF_LIMITS.forEach((t) => ol.append(h('li', '', t)));
    lim.append(lh, ol);
    const defs = h('details', 'sf-defs'), ds = h('summary', '', 'Definitions used in this file'), dl2 = h('dl', 'sf-dl');
    SF_DEFS.forEach((d) => { dl2.append(h('dt', '', d[0]), h('dd', '', d[1])); });
    const full = h('button', 'scc-btn', 'See what the live product must send');
    full.type = 'button';
    full.addEventListener('click', () => { SF.close(); const det = document.querySelector('#data-needs details'); if (det) { det.open = true; det.scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
    defs.append(ds, dl2);
    const tail = h('div', 'sf-tail'); tail.append(defs, full);
    pan.replaceChildren(head, h('p', 'rv-mock', 'Mock-up. Numbered notes mark the limits listed at the bottom of this file. The live product would keep one shared log per student across email, text, Discord and calls.'), meta, metaNote, strip, sum, acts, sc, form, tl, lim, tail);
  }
  function openFile(id) {
    if (!FRMAP[id]) return;
    if (!SF.back) buildFile();
    SF.id = id; renderFile();
    SF.back.hidden = false; document.body.classList.add('rv-lock');
    SF.pan.scrollTop = 0;
  }

  dash.draw('student_find', (el) => {
    const d = load(el, ['files_roster']);
    if (!d) return;
    FR = d[0]; FRMAP = {}; FR.forEach((r) => { FRMAP[r.id] = r; });
    if (el._built) return;
    el._built = true;
    const box = h('div', 'sf-find'), inp = h('input'), res = h('div', 'sf-res');
    inp.type = 'search'; inp.placeholder = 'Find a student by name, ID or email'; inp.autocomplete = 'off'; inp.setAttribute('aria-label', 'Find a student');
    res.hidden = true; let sel = 0, hits = [];
    const show = () => {
      const q = inp.value.trim().toLowerCase();
      if (!q) { res.hidden = true; return; }
      const sc = (r) => { const nm = r.name.toLowerCase(), id = r.id.toLowerCase(), em = r.email.toLowerCase(); if (id === q || nm === q) return 0; if (nm.indexOf(q) === 0 || r.first.toLowerCase() === q || id.indexOf(q) === 0 || em.indexOf(q) === 0) return 1; if (nm.indexOf(q) >= 0 || id.indexOf(q) >= 0 || em.indexOf(q) >= 0 || r.cohort_label.toLowerCase().indexOf(q) >= 0) return 2; return 9; };
      const all = FR.map((r) => [sc(r), r]).filter((x) => x[0] < 9);
      all.sort((a, b) => a[0] - b[0] || (a[1].cohort < b[1].cohort ? 1 : -1) || (a[1].name < b[1].name ? -1 : 1));
      hits = all.slice(0, 8).map((x) => x[1]); sel = 0;
      res.replaceChildren(...(hits.length ? hits.map((r, i) => {
        const b = h('button', 'sf-hit' + (i === 0 ? ' is-on' : '')), s = h('span', 'tier', r.tier);
        s.style.setProperty('--tc', TIER_COLOR[r.tier] || 'var(--cds-chart-muted)'); b.type = 'button';
        b.append(h('b', '', r.name), h('span', 'sf-hid', r.id + ' · ' + r.cohort_label), s);
        b.addEventListener('mousedown', (ev) => { ev.preventDefault(); pick(r); });
        return b;
      }) : [h('p', 'sf-none', 'No student matches. ' + (FR.length ? 'Try a name, an ID like L-1003, or an email.' : ''))]));
      if (all.length > 8) res.append(h('p', 'sf-none', (all.length - 8) + ' more. Keep typing to narrow it.'));
      res.hidden = false;
    };
    const mark2 = () => res.querySelectorAll('.sf-hit').forEach((b, i) => b.classList.toggle('is-on', i === sel));
    const pick = (r) => { inp.value = ''; res.hidden = true; openFile(r.id); };
    inp.addEventListener('input', show);
    inp.addEventListener('focus', show);
    inp.addEventListener('blur', () => { setTimeout(() => { res.hidden = true; }, 120); });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' && hits.length) { sel = (sel + 1) % hits.length; mark2(); e.preventDefault(); }
      else if (e.key === 'ArrowUp' && hits.length) { sel = (sel + hits.length - 1) % hits.length; mark2(); e.preventDefault(); }
      else if (e.key === 'Enter' && hits[sel]) { pick(hits[sel]); }
      else if (e.key === 'Escape') { res.hidden = true; inp.blur(); }
    });
    box.append(inp, res);
    el.replaceChildren(box);
  });

  /* ---------------- review-outreach dialog ---------------- */
  let RV = null;
  function buildReview() {
    const back = h('div', 'rv-back'), box = h('div', 'rv');
    back.hidden = true;
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'rv-title');
    const head = h('div', 'rv-head'), title = h('h3', '', 'Review outreach'), x = h('button', 'rv-x', '×');
    title.id = 'rv-title'; x.type = 'button'; x.setAttribute('aria-label', 'Close');
    head.append(title, x);
    const mock = h('p', 'rv-mock', 'Mock-up: sample learner and an example.com address, so nothing real is ever sent. Approve opens your email app with this exact message so you can see the flow. The live product would send it for you on the channel shown and log it on the learner.');
    const ctx = h('div', 'rv-ctx');
    const lab = (t, el) => { const l = h('label', 'rv-f'); l.append(h('span', '', t), el); return l; };
    const to = h('input'), subj = h('input'), body = h('textarea');
    to.type = 'email'; to.autocomplete = 'off'; subj.type = 'text'; body.rows = 12;
    const err = h('p', 'rv-err'); err.hidden = true;
    const foot = h('div', 'rv-foot'), reset = h('button', 'scc-btn', 'Reset to suggestion'), copy = h('button', 'scc-btn', 'Copy message'), cancel = h('button', 'scc-btn', 'Cancel'), ok = h('button', 'scc-btn is-on rv-ok', 'Approve and send');
    [reset, copy, cancel, ok].forEach((b) => { b.type = 'button'; });
    const sp = h('span', 'rv-sp');
    foot.append(reset, copy, sp, cancel, ok);
    box.append(head, mock, ctx, lab('To', to), lab('Subject', subj), lab('Message (edit freely)', body), err, foot);
    back.append(box);
    document.body.append(back);
    const close = () => { back.hidden = true; document.body.classList.remove('rv-lock'); if (RV.opener) RV.opener.focus(); };
    back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
    x.addEventListener('click', close); cancel.addEventListener('click', close);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !back.hidden) close(); });
    reset.addEventListener('click', () => { const d = draftFor(RV.row); to.value = d.to; subj.value = d.subject; body.value = d.body; err.hidden = true; });
    copy.addEventListener('click', () => {
      const t = 'To: ' + to.value + '\nSubject: ' + subj.value + '\n\n' + body.value;
      const done = () => { copy.textContent = 'Copied ✓'; setTimeout(() => { copy.textContent = 'Copy message'; }, 1500); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, () => { body.select(); });
      else { body.select(); }
    });
    ok.addEventListener('click', () => {
      const addr = to.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) { err.textContent = 'Enter a valid email address in the To box.'; err.hidden = false; to.focus(); return; }
      if (!body.value.trim()) { err.textContent = 'The message is empty.'; err.hidden = false; body.focus(); return; }
      err.hidden = true;
      const a = document.createElement('a');
      a.href = 'mailto:' + encodeURIComponent(addr).replace(/%40/g, '@') + '?subject=' + encodeURIComponent(subj.value) + '&body=' + encodeURIComponent(body.value.replace(/\n/g, '\r\n'));
      a.target = '_blank'; a.rel = 'noopener';
      document.body.append(a); a.click(); a.remove();
      SENT[RV.row.id] = { at: new Date().toISOString(), to: addr };
      logAdd(RV.row.id, { t: new Date().toISOString(), ch: 'Email', dir: 'Out', subject: subj.value, body: body.value, outcome: 'Approved and sent', by: staffName() || 'You', sample: 0, to: addr });
      if (SF.back && !SF.back.hidden && SF.id === RV.row.id) renderFile();
      if (RV.opener) { RV.opener.textContent = 'Sent ✓ · Review again'; RV.opener.classList.add('is-sent'); }
      close();
      toast('Approved for ' + RV.row.name + '. Your email app should open with the message ready.');
    });
    RV = { back: back, ctx: ctx, to: to, subj: subj, body: body, err: err, reset: reset, row: null, opener: null };
  }
  function toast(t) {
    const el = h('div', 'rv-toast', t);
    document.body.append(el);
    setTimeout(() => el.remove(), 4500);
  }
  function openReview(r, opener) {
    if (!RV) buildReview();
    RV.row = r; RV.opener = opener;
    RV.ctx.replaceChildren(
      ...[['Learner', r.name + ' (' + r.id + ')'], ['Status', r.tier + (r.days_inactive != null ? ', ' + r.days_inactive + ' days quiet' : '')], ['Why reach out', r.play_label], ['Best channel', r.how + ' · ' + r.when_]].map((p) => {
        const d = h('div', 'rv-c'); d.append(h('span', '', p[0]), h('b', '', p[1])); return d;
      })
    );
    RV.reset.click();
    RV.back.hidden = false;
    document.body.classList.add('rv-lock');
    RV.body.focus();
    RV.body.setSelectionRange(0, 0);
  }

  /* ---------------- senior leader questions ---------------- */
  const QA_KEY = 'scc_leader_questions';
  const HEAD_CX = { title: 'Head of CX', email: 'mario@uncommonwaters.ai', cc: 'mario@grupoquinteros.com' }; 
  const qaLoad = () => { try { return JSON.parse(localStorage.getItem(QA_KEY) || '[]'); } catch (e) { return []; } };
  const qaSave = (a) => { try { localStorage.setItem(QA_KEY, JSON.stringify(a.slice(0, 20))); } catch (e) { /* storage unavailable */ } };
  dash.draw('lead_qa', (el) => {
    const d = load(el, ['exec_summary']);
    if (!d) return;
    const P = dash.params(), vi = d[0].findIndex((r) => r.kind === 'verdict');
    const ctx = { cohort: P.cohort, week: P.week, verdict: vi >= 0 ? d[0][vi].text : '' };
    if (el._qa) { el._qa.ctx = ctx; return; }
    const st = el._qa = { ctx: ctx };
    const field = (t, node) => { const l = h('label', 'qa-f'); l.append(h('span', '', t), node); return l; };
    const name = h('input'), mail = h('input'), about = h('select'), kind = h('select'), msg = h('textarea'), err = h('p', 'rv-err'), list = h('div', 'qa-list');
    name.type = 'text'; name.placeholder = 'Your name'; name.autocomplete = 'name';
    mail.type = 'email'; mail.placeholder = 'you@company.com'; mail.autocomplete = 'email';
    ['The overall headline', 'What is going well', 'What can improve', 'What is going wrong', 'Money and refunds', 'Channels and partners', 'Something else'].forEach((t) => about.append(new Option(t, t)));
    ['Question', 'Comment', 'Decision needed'].forEach((t) => kind.append(new Option(t, t)));
    msg.rows = 4; msg.placeholder = 'What would you like to ask or say?';
    err.hidden = true;
    const send = h('button', 'scc-btn is-on', 'Notify Head of CX');
    send.type = 'button';
    const row = h('div', 'qa-row'); row.append(field('Your name', name), field('Your email address (for the reply)', mail), field('About', about), field('Type', kind));
    const foot = h('div', 'rv-foot'); foot.append(send);
    const showList = () => {
      const a = qaLoad();
      list.replaceChildren(...(a.length ? [h('h3', 'qa-h', 'Your recent questions and comments (this browser)')] : []), ...a.map((n) => {
        const it = h('div', 'qa-it'), top = h('div', 'qa-top');
        top.append(h('b', '', n.kind + ' · ' + n.about), h('span', '', n.when + ' · ' + n.where));
        it.append(top, h('p', '', n.text), h('p', 'qa-wait', 'Open · assigned to the Head of CX for action. Reply will go to ' + (n.reply || 'your email') + '. In the live product the response would appear here.'));
        return it;
      }));
    };
    send.addEventListener('click', () => {
      const text = msg.value.trim(), who = name.value.trim();
      if (!who) { err.textContent = 'Add your name so the Head of CX knows who is asking.'; err.hidden = false; name.focus(); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail.value.trim())) { err.textContent = 'Add your email address so the Head of CX knows where to reply.'; err.hidden = false; mail.focus(); return; }
      if (!text) { err.textContent = 'Write your question or comment first.'; err.hidden = false; msg.focus(); return; }
      err.hidden = true;
      const c = st.ctx, where = c.cohort + ' wk ' + c.week;
      const subject = '[Command Center · action needed] ' + kind.value + ' on ' + about.value.toLowerCase() + ' · ' + where;
      const body = 'Hi, a senior leader left this on the Command Center. Please review it and reply to them.\n\n' + text + '\n\nFrom: ' + who + '\nReply to: ' + mail.value.trim() + '\nAbout: ' + about.value + '\nCohort and week: ' + where + '\n\nHeadline at the time:\n' + c.verdict + '\n\n(Sample data from the mock-up.)';
      const a = document.createElement('a');
      a.href = 'mailto:' + HEAD_CX.email + '?cc=' + HEAD_CX.cc + '&subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body.replace(/\n/g, '\r\n'));
      a.target = '_blank'; a.rel = 'noopener';
      document.body.append(a); a.click(); a.remove();
      const all = qaLoad(); all.unshift({ reply: mail.value.trim(), kind: kind.value, about: about.value, text: text, when: new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), where: where });
      qaSave(all); msg.value = ''; showList();
      toast('Head of CX notified, Mario copied. Your email app should open with the message ready.');
    });
    el.append(row, field('Your question or comment', msg), err, foot, list);
    showList();
  });

  dash.draw('journey_strip', (el) => {
    const d = load(el, ['journey_meta']);
    if (!d) return;
    const m = d[0][0];
    if (!m) { el.replaceChildren(); return; }
    const box = (lab, val, sub, cls) => { const b = h('div', 'jr-box ' + (cls || '')); b.append(h('div', 'l', lab), h('div', 'n', val), h('div', 's', sub)); return b; };
    const kids = [box('Registered', num(m.registered), 'everyone', 'jr-reg'), box('Day one', num(m.started), pc(m.start_rate) + ' attended', m.start_rate < 60 ? 'jr-bad' : 'jr-ok')];
    for (let k = 1; k <= 6; k++) {
      const v = m['p' + k];
      kids.push(box('Week ' + k, v == null ? '—' : pc(v), v == null ? 'not reached' : 'were active', v == null ? 'jr-na' : v < 25 ? 'jr-bad' : v < 45 ? 'jr-mid' : 'jr-ok'));
    }
    el.replaceChildren(...kids);
  });

  dash.draw('journey_body', (tb) => {
    const d = load(tb, ['journey'], 14);
    if (!d) return;
    const rows = d[0];
    if (!rows.length) { const tr = h('tr'), td = h('td', 'scc-fail', 'No learners in this group right now.'); td.colSpan = 14; tr.append(td); tb.replaceChildren(tr); return; }
    tb.replaceChildren(...rows.map((r) => {
      const tr = h('tr');
      tr.setAttribute('data-key', r.id);
      const who = h('td', 'txt b'), nm = h('button', 'sf-link', r.name);
      nm.type = 'button'; nm.title = 'Open student file';
      nm.addEventListener('click', (ev) => { ev.stopPropagation(); openFile(r.id); });
      who.append(nm, h('div', 'jr-id', r.id));
      tr.append(who);
      const reg = h('td', 'jc jc-reg', '✓');
      reg.title = 'Registered';
      const one = h('td', 'jc ' + (r.started ? 'jc-ok' : 'jc-0'), r.started ? '✓' : '✗');
      one.title = r.started ? 'Attended day one' : 'Did not attend day one';
      tr.append(reg, one);
      for (let k = 1; k <= 6; k++) {
        const v = r['w' + k];
        let cls = 'jc-na', txt = '·', ttl = 'Not reached yet';
        if (v != null) {
          if (v === 0 && !r.ended && k === r.weeks_elapsed) { cls = 'jc-part'; txt = '0'; ttl = 'Week in progress, no activity yet'; }
          else { cls = v === 0 ? 'jc-0' : v < 3 ? 'jc-1' : 'jc-3'; txt = String(v); ttl = v + ' active day' + (v === 1 ? '' : 's') + ' in week ' + k; }
        } else if (!r.started) { txt = '—'; ttl = 'Never started'; }
        const td = h('td', 'jc ' + cls, txt);
        td.title = ttl;
        tr.append(td);
      }
      const q = h('td', 'txt' + (r.quiz_flag ? ' bad' : ''), r.quiz);
      const st = h('td', 'tier', r.tier);
      st.style.setProperty('--tc', TIER_COLOR[r.tier] || 'var(--cds-chart-muted)');
      tr.append(q, st, h('td', 'num', r.days_inactive == null ? '—' : String(r.days_inactive)), h('td', 'txt', r.play_label), h('td', 'txt b', r.how));
      const act = h('td', 'jr-act'), btn = h('button', 'scc-btn rv-open' + (SENT[r.id] ? ' is-sent' : ''), SENT[r.id] ? 'Sent ✓ · Review again' : 'Review outreach');
      btn.type = 'button';
      btn.addEventListener('click', (ev) => { ev.stopPropagation(); openReview(r, btn); });
      act.append(btn);
      tr.append(act);
      return tr;
    }));
  });

  dash.draw('journey_note', (el) => {
    const d = load(el, ['journey_meta']);
    if (!d) return;
    const m = d[0][0];
    el.textContent = m ? 'Showing ' + fmtN(m.shown) + ' of ' + fmtN(m.total) + ' learners, most urgent first.' : '';
  });

  dash.draw('po_body', (el) => {
    const d = load(el, ['po_feedback']);
    if (!d) return;
    el.replaceChildren(...d[0].map((r, i) => {
      const card = h('div', 'po-item po-' + r.tone);
      card.setAttribute('data-key', String(i));
      card.append(mark(h('h4', '', r.title), 'po_feedback', 'title', i), mark(h('p', '', r.evidence), 'po_feedback', 'evidence', i));
      if (r.ask) { const a = h('p', 'po-ask'); a.append(h('b', '', 'Ask of the product owner: '), document.createTextNode(r.ask)); card.append(a); }
      return card;
    }));
  });

  dash.draw('asof', (el) => {
    const g = dash.data('cohort_summary');
    if (g.status !== 'ok' || !g.data.length) { el.textContent = '—'; return; }
    el.textContent = d3.utcFormat('%a, %b %-d, %Y')(new Date(Date.parse(g.data[0].as_of)));
  });

  dash.draw('cohort_sel', (sel) => {
    const g = dash.data('cohort_summary');
    if (g.status !== 'ok') return;
    sel.replaceChildren(...g.data.map((c) => new Option(c.label + (c.pre ? ' (starts ' + c.start_date + ')' : c.in_progress ? ' (in progress)' : ''), c.cohort)));
    sel.value = dash.params().cohort;
    sel.onchange = () => selectCohort(sel.value);
  });


  put('k_reg', 'kpis', 'registered', num);
  put('k_noshow', 'kpis', 'no_show', num);
  put('k_started', 'kpis', 'started', num);
  put('k_start_rate', 'kpis', 'start_rate', pc);
  put('k_nomark', 'kpis', 'no_mark', num);
  put('k_nomark_pct', 'kpis', 'no_mark_pct', pc);
  put('k_week', 'kpis', 'week');
  put('k_week_active', 'kpis', 'week_active', num);
  put('k_week_pct', 'kpis', 'week_pct', pc);
  put('k_delta', 'kpis', 'delta_pts', sgn, goodBad);
  put('k_outreach', 'kpis', 'needs_outreach', num);
  put('k_dropped', 'kpis', 'dropped', num);
  put('k_completed', 'kpis', 'completed', num);
  put('b_week', 'kpis', 'week');
  put('d_week', 'kpis', 'week');
  put('dd_week', 'kpis', 'week');
  put('d_shown', 'drill_meta', 'shown', num);
  put('d_total', 'drill_meta', 'total', num);

  dash.draw('funnel', (el) => {
    const d = load(el, ['funnel']);
    if (!d) return;
    const rows = d[0], max = Math.max(1, rows[0].n || 1);
    barRows(el, rows, {
      max: max,
      label: (r) => r.stage,
      sub: (r) => r.note,
      segs: (r) => [{ v: r.n || 0, color: /^Active/.test(r.stage) ? 'var(--s-active)' : /^Finished/.test(r.stage) ? 'var(--s-completed)' : 'var(--c-count)' }],
      vals: (r, i) => {
        const out = [vs(num(r.n), 'n', 'funnel', 'n', i)];
        if (r.pct != null) { const p = h('span', 't'); p.append(vs(pc(r.pct), '', 'funnel', 'pct', i), ' of ' + r.of); out.push(p); }
        if (r.change != null) {
          const c = h('span', 't ' + (r.change < 0 ? 'bad' : 'good'));
          c.append(vs((r.change < 0 ? '−' : '+') + fmtN(Math.abs(r.change)), '', 'funnel', 'change', i));
          out.push(c);
        }
        return out;
      },
      tip: (r) => [r.stage, r.n == null ? 'Not started yet' : fmtN(r.n) + ' learners' + (r.pct != null ? ' · ' + pc(r.pct) + ' of ' + r.of : ''), r.change != null ? 'Change since the step above: ' + (r.change < 0 ? '−' : '+') + fmtN(Math.abs(r.change)) : '']
        .filter(Boolean)
    });
  });

  dash.draw('dropoff', (el) => {
    const d = load(el, ['dropoff']);
    if (!d) return;
    const rows = d[0], P = dash.params();
    if (!rows.length) { el.replaceChildren(h('p', 'scc-fail', 'No one has started this cohort yet.')); return; }
    barRows(el, rows, {
      max: Math.max(1, d3.max(rows, (r) => r.total)),
      label: (r) => r.label,
      segs: (r) => [{ v: r.dropped, color: 'var(--s-dropped)' }, { v: r.recoverable, color: 'var(--s-atrisk)' }],
      active: (r) => P.f_wk === r.key,
      onClick: (r) => drill({ f_wk: r.key, f_tier: 'lost' }),
      vals: (r, i) => {
        const t = h('span', 't');
        t.append(vs(num(r.dropped), '', 'dropoff', 'dropped', i), ' gone · ', vs(num(r.recoverable), '', 'dropoff', 'recoverable', i), ' recoverable');
        return [vs(num(r.total), 'n', 'dropoff', 'total', i), t];
      },
      tip: (r) => [r.label, fmtN(r.dropped) + ' gone (21+ days quiet)', fmtN(r.recoverable) + ' still recoverable', 'Click to list them']
    });
  });

  dash.draw('reasons', (el) => {
    const d = load(el, ['reasons']);
    if (!d) return;
    const rows = d[0], P = dash.params();
    if (!rows.length) { el.replaceChildren(h('p', 'scc-fail', 'Nobody is gone or slipping in this cohort yet.')); return; }
    barRows(el, rows, {
      max: Math.max(1, d3.max(rows, (r) => r.total)),
      label: (r) => r.reason,
      segs: (r) => [{ v: r.dropped, color: 'var(--s-dropped)' }, { v: r.recoverable, color: 'var(--s-atrisk)' }, { v: r.noshow, color: 'var(--s-never)' }],
      active: (r) => P.f_reason === r.reason,
      onClick: (r) => drill({ f_reason: r.reason, f_tier: 'lost' }),
      vals: (r, i) => {
        const t = h('span', 't');
        t.append(vs(num(r.dropped), '', 'reasons', 'dropped', i), ' gone · ', vs(num(r.recoverable), '', 'reasons', 'recoverable', i), ' recoverable');
        if (r.noshow) t.append(' · ', vs(num(r.noshow), '', 'reasons', 'noshow', i), ' never started');
        return [vs(num(r.total), 'n', 'reasons', 'total', i), t];
      },
      tip: (r) => [r.reason, fmtN(r.dropped) + ' gone', fmtN(r.recoverable) + ' recoverable', fmtN(r.noshow) + ' never attended day one', 'Click to list them']
    });
  });

  dash.draw('tiers', (el) => {
    const d = load(el, ['tiers', 'kpis']);
    if (!d) return;
    const rows = d[0], P = dash.params(), total = d3.sum(rows, (r) => r.n) || 1;
    const stack = h('div', 'scc-stack');
    stack.setAttribute('role', 'group');
    stack.setAttribute('aria-label', 'Learners by status');
    let tip = null;
    rows.forEach((r) => {
      const b = h('button');
      b.type = 'button';
      b.style.flex = r.n + ' 1 0';
      b.style.background = TIER_COLOR[r.tier];
      b.setAttribute('aria-label', r.tier + ': ' + r.n);
      b.addEventListener('click', () => dash.setParams({ f_tier: r.tier }));
      b.addEventListener('pointermove', (ev) => tip && tip.show(ev, [r.tier, fmtN(r.n) + ' learners · ' + pc(100 * r.n / total)]));
      b.addEventListener('pointerleave', () => tip && tip.hide());
      stack.append(b);
    });
    const chips = h('div', 'scc-chips');
    const k = d[1][0];
    const lead = h('button', 'scc-chip' + (P.f_tier === 'action' ? ' is-on' : ''));
    lead.type = 'button';
    const li = h('i'); li.style.background = 'var(--s-atrisk)';
    lead.append(li, 'Needs outreach now ', vs(num(k.needs_outreach), 'n', 'kpis', 'needs_outreach', 0));
    lead.addEventListener('click', () => dash.setParams({ f_tier: 'action' }));
    chips.append(lead);
    rows.forEach((r, i) => {
      const c = h('button', 'scc-chip' + (P.f_tier === r.tier ? ' is-on' : ''));
      c.type = 'button';
      const sw = h('i'); sw.style.background = TIER_COLOR[r.tier];
      c.append(sw, r.tier + ' ', vs(num(r.n), 'n', 'tiers', 'n', i));
      c.addEventListener('click', () => dash.setParams({ f_tier: r.tier }));
      chips.append(c);
    });
    el.replaceChildren(stack, chips);
    tip = tipper(el);
  });

  dash.draw('breakdown', (el) => {
    const d = load(el, ['breakdown']);
    if (!d) return;
    const P = dash.params(), all = d[0], rows = all.filter((r) => r.dim === P.dim);
    const idx = (r) => all.indexOf(r);
    const pre = rows.length && rows[0].pre === 1;
    barRows(el, rows, {
      max: Math.max(1, d3.max(rows, (r) => (pre ? r.registered : r.enrolled))),
      label: (r) => r.label,
      labelClass: (r) => (r.key === 'No class picked' ? 'bad' : ''),
      sub: (r) => (r.key === 'No class picked' ? (pre ? 'registered, no live session chosen' : 'enrolled, but never chose a live session') : ''),
      segs: (r) => (pre ? [{ v: r.registered, color: 'var(--c-count)' }] : [{ v: r.active_wk || 0, color: 'var(--s-active)' }, { v: Math.max(0, r.enrolled - (r.active_wk || 0)), color: 'color-mix(in srgb, var(--s-active) 25%, transparent)' }]),
      active: (r) => (r.dim === 'class' ? P.f_class === r.key : P.f_level === r.key),
      onClick: (r) => drill(Object.assign({ f_tier: 'all' }, r.dim === 'class' ? { f_class: r.key } : { f_level: r.key })),
      vals: (r) => {
        const i = idx(r);
        if (pre) { const t = h('span', 't'); t.append(vs(num(r.registered), 'n', 'breakdown', 'registered', i), ' registered'); return [t]; }
        const a = h('span', 't');
        a.append(vs(num(r.active_wk), 'n', 'breakdown', 'active_wk', i), ' of ', vs(num(r.enrolled), '', 'breakdown', 'enrolled', i), ' active (');
        const p = vs(pc(r.active_pct), thresholdClass(r.active_pct), 'breakdown', 'active_pct', i);
        a.append(p, ')');
        const q = h('span', 't'); q.append('passed quiz ', vs(num(r.passed_quiz), '', 'breakdown', 'passed_quiz', i));
        const o = h('span', 't'); o.append('need outreach ', vs(num(r.recoverable), '', 'breakdown', 'recoverable', i));
        return [a, q, o];
      },
      tip: (r) => [r.label, pre ? fmtN(r.registered) + ' registered' : fmtN(r.enrolled) + ' enrolled · ' + num(r.active_wk) + ' active this week (' + pc(r.active_pct) + ')', fmtN(r.passed_quiz) + ' passed a quiz', fmtN(r.dropped) + ' gone · ' + fmtN(r.recoverable) + ' recoverable', 'Click to list them']
    });
  });

  dash.draw('daily', (el) => {
    const d = load(el, ['daily']);
    if (!d) return;
    const rows = d[0];
    if (rows.every((r) => r.n == null)) { el.replaceChildren(h('p', 'scc-fail', 'This week has not happened yet for this cohort.')); return; }
    barRows(el, rows, {
      max: Math.max(1, d3.max(rows, (r) => r.n || 0)),
      label: (r) => r.label,
      segs: (r) => [{ v: r.n || 0, color: 'var(--s-active)' }],
      vals: (r, i) => { const o = [vs(num(r.n), 'n', 'daily', 'n', i)]; if (r.partial) o.push(h('span', 't', 'so far')); return o; },
      tip: (r) => [r.label, r.n == null ? 'Not yet' : fmtN(r.n) + ' learners active']
    });
  });

  dash.draw('days', (el) => {
    const d = load(el, ['days_dist']);
    if (!d) return;
    const rows = d[0];
    if (rows.every((r) => r.n == null)) { el.replaceChildren(h('p', 'scc-fail', 'This week has not happened yet for this cohort.')); return; }
    barRows(el, rows, {
      max: Math.max(1, d3.max(rows, (r) => r.n || 0)),
      label: (r) => r.label,
      segs: (r) => [{ v: r.n || 0, color: r.days === 0 ? 'var(--s-critical)' : 'var(--s-active)' }],
      vals: (r, i) => [vs(num(r.n), 'n', 'days_dist', 'n', i)],
      tip: (r) => [r.label + ' active', fmtN(r.n || 0) + ' learners']
    });
  });

  function momBody(tb, cols, fmt) {
    const d = load(tb, ['cohort_summary'], cols.length);
    if (!d) return;
    const P = dash.params(), rows = d[0];
    tb.replaceChildren(...rows.map((r) => {
      const tr = h('tr', r.cohort === P.cohort ? 'is-sel' : '');
      tr.setAttribute('data-key', r.cohort);
      tr.tabIndex = 0;
      tr.addEventListener('click', () => selectCohort(r.cohort));
      tr.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); selectCohort(r.cohort); } });
      cols.forEach((c) => {
        const v = r[c.f], td = h('td', v == null && c.f !== 'label' ? 'na' : '', c.f === 'label' ? v : fmt(c, v, r));
        if (c.heat && v != null) {
          const hc = c.heat(v, r);
          td.style.background = 'color-mix(in srgb, ' + hc.color + ' ' + hc.pct + '%, transparent)';
          if (c.k && r.in_progress === c.k) td.classList.add('partial');
        }
        tr.append(td);
      });
      return tr;
    }));
  }
  const weeks = [1, 2, 3, 4, 5, 6];
  dash.draw('mom_pct_body', (tb) => momBody(tb,
    [{ f: 'label' }, { f: 'registered' }, { f: 'start_rate' }].concat(weeks.map((k) => ({ f: 'p' + k, k: k, heat: (v) => ({ color: v >= 45 ? 'var(--s-active)' : v >= 25 ? 'var(--s-slipping)' : 'var(--s-critical)', pct: 42 }) }))).concat([{ f: 'completion_rate' }, { f: 'dropped' }]),
    (c, v) => (c.f === 'registered' || c.f === 'dropped' ? num(v) : pc(v))));
  dash.draw('mom_n_body', (tb) => {
    const g = dash.data('cohort_summary');
    const mx = g.status === 'ok' ? Math.max(1, d3.max(g.data, (r) => r.started)) : 1;
    momBody(tb,
      [{ f: 'label' }, { f: 'registered' }, { f: 'started' }].concat(weeks.map((k) => ({ f: 'a' + k, k: k, heat: (v) => ({ color: 'var(--c-count)', pct: Math.round(8 + 45 * v / mx) }) }))).concat([{ f: 'completed' }, { f: 'dropped' }]),
      (c, v) => num(v));
  });

  dash.draw('curves', (el) => {
    const d = load(el, ['cohort_summary']);
    if (!d) return;
    const P = dash.params(), cs = d[0].filter((c) => c.started > 0);
    const W = Math.max(280, el.clientWidth || 720), H = Math.round(Math.min(320, Math.max(220, W * 0.55)));
    const m = { t: 12, r: 44, b: 30, l: 40 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
    const top = Math.max(10, Math.ceil(d3.max(cs, (c) => d3.max(weeks, (k) => c['p' + k])) / 10) * 10);
    const x = d3.scaleLinear().domain([1, 6]).range([0, iw]), y = d3.scaleLinear().domain([0, top]).range([ih, 0]);
    const svg = d3.create('svg').attr('viewBox', '0 0 ' + W + ' ' + H).attr('width', W).attr('height', H).style('max-width', '100%').style('height', 'auto').attr('role', 'img')
      .attr('aria-label', 'Line chart of the share of starters active in each week 1 to 6, one line per cohort');
    const g = svg.append('g').attr('transform', 'translate(' + m.l + ',' + m.t + ')');
    y.ticks(4).forEach((t) => {
      g.append('line').attr('x1', 0).attr('x2', iw).attr('y1', y(t)).attr('y2', y(t)).style('stroke', 'var(--cds-chart-grid)');
      g.append('text').attr('x', -8).attr('y', y(t)).attr('dy', '0.32em').attr('text-anchor', 'end').style('fill', 'var(--cds-text-secondary)').style('font-size', 'var(--cds-font-size-caption)').text(t + '%');
    });
    weeks.forEach((k) => g.append('text').attr('x', x(k)).attr('y', ih + 20).attr('text-anchor', k === 1 ? 'start' : k === 6 ? 'end' : 'middle').style('fill', 'var(--cds-text-secondary)').style('font-size', 'var(--cds-font-size-caption)').text('Wk ' + k));
    const ends = [];
    cs.forEach((c, i) => {
      const sel = c.cohort === P.cohort, color = sel ? 'var(--c-count)' : 'var(--s-never)';
      const pts = weeks.filter((k) => c['p' + k] != null).map((k) => ({ k: k, v: c['p' + k], part: k === c.in_progress }));
      const solid = pts.filter((p) => !p.part), line = d3.line().x((p) => x(p.k)).y((p) => y(p.v));
      g.append('path').attr('d', line(solid)).attr('fill', 'none').style('stroke', color).attr('stroke-width', sel ? 3 : 1.75).attr('opacity', sel ? 1 : 0.7);
      const pp = pts.find((p) => p.part);
      if (pp && solid.length) g.append('path').attr('d', line([solid[solid.length - 1], pp])).attr('fill', 'none').style('stroke', color).attr('stroke-width', sel ? 3 : 1.75).attr('stroke-dasharray', '4 3');
      pts.forEach((p) => g.append('circle').attr('cx', x(p.k)).attr('cy', y(p.v)).attr('r', sel ? 4 : 3).style('fill', p.part ? 'var(--color-bg)' : color).style('stroke', color).attr('stroke-width', 1.5));
      const last = pts[pts.length - 1];
      ends.push({ k: last.k, y: y(last.v), color: color, text: short(c.label) });
    });
    const byK = {};
    ends.forEach((e) => (byK[e.k] = byK[e.k] || []).push(e));
    Object.keys(byK).forEach((key) => {
      const grp = byK[key].sort((p, q) => p.y - q.y);
      for (let j = 1; j < grp.length; j++) if (grp[j].y - grp[j - 1].y < 16) grp[j].y = grp[j - 1].y + 16;
      grp.forEach((e) => g.append('text').attr('x', x(e.k) + 8).attr('y', e.y).attr('dy', '0.32em').style('fill', e.color).style('font-size', 'var(--cds-font-size-caption)').text(e.text));
    });
    const hit = g.append('rect').attr('width', iw + 20).attr('height', ih).attr('x', -10).attr('fill', 'transparent');
    el.replaceChildren(svg.node());
    const tip = tipper(el);
    hit.on('pointermove', (ev) => {
      const k = Math.max(1, Math.min(6, Math.round(x.invert(d3.pointer(ev, g.node())[0]))));
      const lines = ['Week ' + k].concat(cs.filter((c) => c['p' + k] != null).map((c) => c.label + ': ' + pc(c['p' + k]) + ' (' + fmtN(c['a' + k]) + ' of ' + fmtN(c.started) + ')' + (c.in_progress === k ? ' · in progress' : '')));
      tip.show(ev, lines);
    }).on('pointerleave', () => tip.hide());
    const legend = h('div', 'scc-chips');
    legend.style.marginTop = '10px';
    cs.forEach((c, i) => {
      const b = h('button', 'scc-chip' + (c.cohort === P.cohort ? ' is-on' : ''));
      b.type = 'button';
      const sw = h('i'); sw.style.background = c.cohort === P.cohort ? 'var(--c-count)' : 'var(--s-never)';
      b.append(sw, c.label);
      b.addEventListener('click', () => selectCohort(c.cohort));
      legend.append(b);
    });
    el.append(legend);
  });

  dash.draw('activefilters', (el) => {
    const P = dash.params(), chips = [];
    const wkLabel = (v) => (v === 'ns' ? 'Never attended day one' : v === '0' ? 'Attended, never marked an objective' : 'Last active in week ' + v);
    if (P.f_channel) chips.push(['Channel: ' + P.f_channel, 'f_channel']);
    if (P.f_partner) chips.push(['Partner: ' + P.f_partner, 'f_partner']);
    if (P.f_class) chips.push(['Class: ' + P.f_class, 'f_class']);
    if (P.f_level) chips.push(['AI level: ' + P.f_level, 'f_level']);
    if (P.f_reason) chips.push(['Reason: ' + P.f_reason, 'f_reason']);
    if (P.f_wk !== '' && P.f_wk != null) chips.push([wkLabel(String(P.f_wk)), 'f_wk']);
    if (!chips.length) { el.replaceChildren(); return; }
    const out = [h('span', 'lbl', 'Filtered by')];
    chips.forEach((c) => {
      const b = h('button', 'scc-chip', '× ' + c[0]);
      b.type = 'button';
      b.setAttribute('aria-label', 'Remove filter ' + c[0]);
      b.addEventListener('click', () => dash.setParams({ [c[1]]: '' }));
      out.push(b);
    });
    const clear = h('button', 'scc-btn', 'Clear filters');
    clear.type = 'button';
    clear.addEventListener('click', () => dash.setParams(Object.assign({ f_tier: 'action' }, FILTER_RESET)));
    out.push(clear);
    el.replaceChildren(...out);
  });

  const COLS = ['id', 'cohort', 'source', 'class_label', 'tier', 'days_inactive', 'last_active', 'last_wk', 'objectives_marked', 'quizzes_passed', 'tuition', 'unearned', 'likely_reason', 'action'];
  const MONEY_COLS = ['tuition', 'unearned'];
  dash.draw('learners_body', (tb) => {
    const d = load(tb, ['learners_view'], COLS.length);
    if (!d) return;
    const rows = d[0];
    if (!rows.length) {
      const tr = h('tr'), td = h('td', 'scc-fail', 'No learners match these filters. Remove a filter or choose another status to widen the list.');
      td.colSpan = COLS.length;
      tr.append(td);
      tb.replaceChildren(tr);
      return;
    }
    tb.replaceChildren(...rows.map((r) => {
      const tr = h('tr');
      tr.setAttribute('data-key', r.id);
      COLS.forEach((c) => {
        const v = r[c], td = h('td', c === 'tier' ? 'tier' : c === 'likely_reason' ? 'reason' : c === 'action' ? 'action' : '', v == null || v === '' ? '—' : MONEY_COLS.indexOf(c) >= 0 ? usd(v) : String(v));
        if (c === 'tier') td.style.setProperty('--tc', TIER_COLOR[v] || 'var(--cds-chart-muted)');
        tr.append(td);
      });
      return tr;
    }));
  });
})();
