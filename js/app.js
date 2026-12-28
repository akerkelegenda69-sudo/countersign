/* Countersign interface. Every value typed by a user passes through esc() before it reaches the page. */
(function () {
  'use strict';
  const C = window.Core, S = window.Store, CFG = window.COUNTERSIGN_CONFIG, esc = C.esc;
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], main = $('#main');
  const ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }, del: k => { try { localStorage.removeItem(k); } catch (e) { /* ignored */ } } };
  const P = { home: 'M4 11l8-7 8 7v9H4zM10 20v-6h4v6', list: 'M5 4h14v17H5zM9 9h6M9 13h6M9 17h3', report: 'M4 20V10M10 20V4M16 20v-7M21 20H2', data: 'M4 6c0-3 16-3 16 0v12c0 3-16 3-16 0zM4 6c0 3 16 3 16 0M4 12c0 3 16 3 16 0', guide: 'M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zM12 6v14', talk: 'M4 5h16v11H10l-5 4v-4H4z', plus: 'M12 5v14M5 12h14', ok: 'M4 13l5 5L20 6', warn: 'M12 4v10M12 19v.5', clock: 'M12 7v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18z', down: 'M12 4v11M7 11l5 5 5-5M5 20h14', copy: 'M9 9h11v11H9zM5 15H4V4h11v1' };
  const ic = n => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + P[n] + '"/></svg>';
  const NAV = [['overview', 'Overview', 'home'], ['activities', 'Activities', 'list'], ['report', 'Report', 'report'], ['records', 'Data', 'data'], ['guide', 'Guide', 'guide'], ['feedback', 'Feedback', 'talk']];
  const st = { acts: [], team: {}, demo: ls.get('cs-mode') === 'demo', view: '', edit: null, filter: { q: '', type: '', status: '', group: 'date' }, shown: 100, rep: null, imp: null };
  const urls = new Map();

  /* ---------- shared pieces ---------- */
  let toastT = 0;
  function toast(msg, action, fn) {
    clearTimeout(toastT); const d = document.createElement('div'), s = document.createElement('span'); s.textContent = msg; d.append(s);
    if (action) { const b = document.createElement('button'); b.type = 'button'; b.textContent = action; b.onclick = () => { $('#toast').replaceChildren(); fn(); }; d.append(b); }
    $('#toast').replaceChildren(d); toastT = setTimeout(() => $('#toast').replaceChildren(), action ? 12000 : 5000);
  }
  /* Resolves true only when the main button is pressed. */
  function ask(title, html, yes, danger, no) {
    return new Promise(done => {
      const old = $('#dlg'); if (old.open) old.close('no');
      const d = document.createElement('dialog'); d.id = 'dlg'; d.setAttribute('aria-labelledby', 'dlg-t'); old.removeAttribute('id'); old.after(d); setTimeout(() => old.remove());
      d.innerHTML = '<h2 id="dlg-t">' + esc(title) + '</h2><div>' + html + '</div><div class="row">' + (no === null ? '' : '<button type="button" value="no">' + esc(no || 'Cancel') + '</button>') + '<button type="button" value="yes" class="' + (danger ? 'danger' : 'pri') + '">' + esc(yes) + '</button></div>';
      d.returnValue = 'no'; d.querySelectorAll('.row button').forEach(b => b.onclick = () => d.close(b.value)); d.onclose = () => done(d.returnValue === 'yes'); d.showModal(); d.querySelector('.row button').focus();
    });
  }
  const problem = e => { if (!e || e.constructor !== Error) console.error(e); /* plain Errors are our own messages to the user */ const full = e && (e.name === 'QuotaExceededError' || /quota/i.test(e.message || '')); return full ? 'This browser has no space left. Download a backup, then remove some photos or files.' : (e && e.message) || 'Something went wrong. Please try again.'; };
  async function copy(text, done) {
    try { await navigator.clipboard.writeText(text); toast(done || 'Copied'); }
    catch (e) { await ask('Copy this text', '<p>Your browser blocked copying. Select the text and copy it yourself.</p><textarea rows="9" readonly id="copybox">' + esc(text) + '</textarea>', 'Done', false, null); }
  }
  /* Saving files: a normal download, or the host's own tool when the page runs inside claude.ai. */
  const hosted = !!(window.claude && window.claude.use); let hostSave = hosted ? window.claude.use('downloads').catch(() => null) : null;
  async function saveFile(blob, name) {
    if (hosted) {
      const d = await Promise.race([hostSave, new Promise(r => setTimeout(r, 8000, null))]);
      if (!d) throw new Error('This preview page cannot save files. Use the full version of Countersign, or copy the report as text.');
      try { await d.save({ filename: name, data: blob }); } catch (e) { throw new Error('The file was not saved. Try again and allow the download.'); } return;
    }
    const a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  }
  const fileName = (kind, ext) => ((st.demo ? 'DEMO-' : '') + 'countersign-' + (st.team.number ? st.team.number + '-' : '') + kind + '-' + C.today() + '.' + ext);
  const busy = async (btn, label, fn) => { if (btn.disabled) return; const h = btn.innerHTML; btn.disabled = true; btn.textContent = label; try { return await fn(); } catch (e) { toast(problem(e)); } finally { btn.disabled = false; btn.innerHTML = h; } };
  async function fileUrl(f) { if (urls.has(f.id)) return urls.get(f.id); const r = await S.file(f.id); if (!r) return ''; const u = URL.createObjectURL(new Blob([r.data], { type: f.mime })); urls.set(f.id, u); return u; }
  const dropUrls = () => { urls.forEach(u => URL.revokeObjectURL(u)); urls.clear(); };
  async function reload() { st.acts = (await S.all()).sort(C.byDate); st.team = S.cleanTeam(await S.meta('team', {})); }
  const past = () => st.acts.filter(a => !C.isPlanned(a));
  const btn = (act, label, icon, cls) => '<button type="button" data-do="' + act + '" class="' + (cls || '') + '">' + (icon ? ic(icon) : '') + label + '</button>';
  const opt = (l, sel, blank) => (blank ? '<option value="">' + blank + '</option>' : '') + l.map(([v, t]) => '<option value="' + v + '"' + (v === sel ? ' selected' : '') + '>' + esc(t) + '</option>').join('');
  const typesOpt = (sel, blank) => opt(C.TYPES.map(t => [t.id, t.label]), sel, blank);
  function tags(a) {
    if (C.isPlanned(a)) return '<span class="tag t-dim">' + ic('clock') + 'Planned</span>';
    const o = a.claims.map(c => { const s = C.claimState(a, c); return s.state === 'backed' ? '<span class="tag t-ok">' + ic('ok') + s.term.label + '</span>' : '<span class="tag t-warn">' + ic('warn') + s.term.label + (s.state === 'noproof' ? ': no evidence' : ': incomplete') + '</span>'; });
    if (!a.claims.length) o.push(C.evidenceCount(a) ? '<span class="tag t-ok">' + ic('ok') + 'Evidence</span>' : '<span class="tag t-warn">' + ic('warn') + 'No evidence</span>');
    return o.join('');
  }
  const people = a => a.people == null ? 'people not recorded' : C.plural(a.people, 'person', 'people') + (a.basis === 'estimate' ? ' (estimate)' : '');
  const rowHtml = a => '<li><a class="act" href="#activity-' + a.id + '"><div class="day"><b>' + +a.date.slice(8) + '</b>' + C.MONTHS[+a.date.slice(5, 7) - 1].slice(0, 3) + '<br>' + a.date.slice(0, 4) + '</div><div><h3>' + esc(a.title) + '</h3><p class="meta">' + esc(C.typeLabel(a.type)) + ' · ' + esc(a.location) + ' · ' + people(a) + '</p></div><div class="tags">' + tags(a) + '</div></a></li>';
  const bars = (l, max) => '<div class="bars">' + l.map(([k, n, note]) => '<div class="bar"><b>' + esc(k) + '</b><div><i style="--v:' + n / max + '"></i><span>' + note + '</span></div></div>').join('') + '</div>';
  const head = (t, p, r) => '<div class="head"><div><h1>' + t + '</h1>' + (p ? '<p>' + p + '</p>' : '') + '</div>' + (r ? '<div class="row">' + r + '</div>' : '') + '</div>';
  const addBtn = '<a class="btn pri" href="#new">' + ic('plus') + 'Add activity</a>';

  function banners() {
    const b = [];
    if (st.demo) b.push('<div class="ban"><span><b>Demonstration mode.</b> This team and all its records are fictional. Your own records are kept separately.</span>' + btn('demo-off', 'Leave the demo') + '</div>');
    if (!S.persistent) b.push('<div class="ban"><span><b>Nothing will be kept.</b> This browser blocks storage, often because of a private window. Download a backup before you close the page.</span></div>');
    $('#banners').innerHTML = b.join('');
  }

  /* ---------- overview ---------- */
  function vOverview() {
    if (!st.acts.length) return head('Turn your outreach into a report you can prove', 'Record what your team did, attach evidence, and get an impact report in which every number comes from your own records.') +
      '<div class="start"><div><h2>Add an activity</h2><p>Name, date, type and place are enough to begin. It takes about a minute.</p>' + addBtn + '</div><div><h2>Bring in a spreadsheet</h2><p>Already keep a list? Paste it or open a CSV file and check every row first.</p><a class="btn" href="#records">Import records</a></div><div><h2>Look around first</h2><p>Open a fictional team’s records. They never mix with yours.</p>' + btn('demo-on', 'Open the demo') + '</div></div><ol class="sheet steps"><li><b>Record</b>What you did, when, where and with whom</li><li><b>Prove</b>Photos, sign-in sheets, letters or links</li><li><b>Check</b>FIRST outreach terms, requirement by requirement</li><li><b>Report</b>A PDF built only from your records</li></ol>';
    const l = past(), s = C.stats(l), r = C.buildReport(st.acts, st.team, {}), todo = l.map(a => [a, C.gaps(a)]).filter(x => x[1].length).sort((x, y) => (y[1][0].k === 'claim') - (x[1][0].k === 'claim') || (x[0].date < y[0].date ? 1 : -1)), next = st.acts.filter(a => C.isPlanned(a));
    const name = st.team.name ? esc(st.team.name) + (st.team.number ? ' #' + st.team.number : '') : 'Your outreach';
    const mx = Math.max(1, ...s.byMonth.map(m => m.count)), tx = Math.max(1, ...s.byType.map(m => m.count)), T = s.terms.filter(t => t.chosen);
    const ppl = m => m.unknown === m.count ? 'people not recorded' : C.plural(m.people, 'person', 'people');
    return head(name, st.team.name ? '' : 'Add your team name on the <a href="#records">Data page</a> so it appears in reports.', addBtn + '<a class="btn" href="#report">Build report</a>') +
      '<section class="sheet" aria-label="Totals"><dl>' + C.headline(r).map(([k, v, n]) => '<div><dt>' + k + '</dt><dd class="big">' + v + '</dd><dd><small>' + n + '</small></dd></div>').join('') + '</dl></section>' +
      '<div class="two"><section class="sec"><h2>What to fix next</h2>' + (todo.length ? '<ul class="list fix">' + todo.slice(0, 6).map(([a, g]) => '<li><a href="#activity-' + a.id + '"><b>' + esc(a.title) + '</b><span>' + g.map(x => x.t).join('. ') + '</span></a></li>').join('') + '</ul>' + (todo.length > 6 ? '<p style="margin-top:12px"><a href="#activities" data-do="see-gaps">See all ' + todo.length + '</a></p>' : '') : '<p>' + (l.length ? 'Every past activity has evidence, a people count and a description.' : 'No past activities yet.') + '</p>') + '</section>' +
      '<section class="sec"><h2>FIRST outreach terms</h2>' + (T.length ? '<ul class="list fix">' + T.map(t => '<li style="padding:11px 4px"><b>' + t.label + '</b>: ' + (t.met ? (t.teams ? C.plural(t.teams.length, 'team') : t.people != null ? C.plural(t.people, 'person', 'people') : C.plural(t.met, 'activity', 'activities')) : 'none complete yet') + '<br><span>' + [t.chosen - t.met ? C.plural(t.chosen - t.met, 'record') + ' missing a requirement' : '', t.met - t.backed ? C.plural(t.met - t.backed, 'record') + ' without evidence' : ''].filter(Boolean).join(', ') + '</span></li>').join('') + '</ul>' : '<p>Mark terms such as Reached or Mentored on an activity to see them here. The <a href="#guide">Guide</a> explains each one.</p>') + '</section>' +
      (s.count ? '<section class="sec"><h2>Activities by month</h2>' + bars(s.byMonth.slice(-12).map(m => [C.fmtMonth(m.ym), m.count, m.count + ' · ' + ppl(m)]), mx) + '</section><section class="sec"><h2>Activities by type</h2>' + bars(s.byType.map(m => [m.label, m.count, m.count + ' · ' + ppl(m)]), tx) + '</section>' : '') + '</div>' +
      (next.length ? '<section class="sec"><h2>Planned</h2><p class="hint">Not counted in totals or reports until the date arrives.</p><ul class="list" style="margin-top:10px">' + next.slice(0, 5).map(rowHtml).join('') + '</ul></section>' : '');
  }

  /* ---------- activities ---------- */
  function filtered() {
    const f = st.filter, q = f.q.toLocaleLowerCase().normalize('NFC').split(/\s+/).filter(Boolean);
    return st.acts.filter(a => {
      if (f.type && a.type !== f.type) return false; if (f.status === 'planned' && !C.isPlanned(a)) return false;
      if (f.status === 'gaps' && !C.gaps(a).length) return false; if (f.status === 'evidence' && !C.evidenceCount(a)) return false;
      if (!q.length) return true; const hay = [a.title, a.location, a.series, a.description, a.result, a.partners.join(' '), C.typeLabel(a.type), C.fmtDate(a.date), a.date, a.claims.map(c => C.term(c.term).label + ' ' + (c.teams || []).join(' ')).join(' ')].join(' ').toLocaleLowerCase(); return q.every(w => hay.includes(w));
    });
  }
  function listHtml() {
    const l = filtered(); if (!l.length) return '<div class="empty"><p>No activities match these filters.</p>' + btn('clear-filter', 'Clear filters') + '</div>';
    let g = C.group(l, st.filter.group), left = st.shown, h = ''; if (st.filter.group === 'date') g = g.reverse();
    for (const x of g) { if (left <= 0) break; const it = (st.filter.group === 'date' ? x.items.slice().reverse() : x.items).slice(0, left); left -= it.length; h += '<div class="grp"><h2>' + esc(x.label) + '</h2><span>' + C.plural(x.items.length, 'activity', 'activities') + '</span></div><ul class="list">' + it.map(rowHtml).join('') + '</ul>'; }
    return h + (l.length > st.shown ? '<p style="margin-top:18px">' + btn('more', 'Show more (' + C.fmtNum(l.length - st.shown) + ' left)') + '</p>' : '');
  }
  function vActivities() {
    if (!st.acts.length) return head('Activities') + '<div class="empty"><p>Nothing recorded yet. Add your first activity or import a list from the Data page.</p><div class="row">' + addBtn + '<a class="btn" href="#records">Import records</a></div></div>';
    const f = st.filter;
    return head('Activities', '', addBtn) + '<div class="tools"><div><label for="f-q">Search</label><input id="f-q" type="search" value="' + esc(f.q) + '" placeholder="Name, place, partner, team"></div><div><label for="f-type">Type</label><select id="f-type">' + typesOpt(f.type, 'All types') + '</select></div><div><label for="f-status">Status</label><select id="f-status">' + opt([['gaps', 'Needs attention'], ['evidence', 'Has evidence'], ['planned', 'Planned']], f.status, 'Any status') + '</select></div><div><label for="f-group">Group by</label><select id="f-group">' + opt([['date', 'Month'], ['type', 'Type']], f.group) + '</select></div></div><p class="hint" id="f-n" role="status"></p><div id="list"></div>';
  }
  function drawList() { if (!$('#list')) return; $('#list').innerHTML = listHtml(); const n = filtered().length; $('#f-n').textContent = n === st.acts.length ? C.plural(n, 'activity', 'activities') : n + ' of ' + C.plural(st.acts.length, 'activity', 'activities'); }

  /* ---------- editor ---------- */
  const draftKey = () => 'cs-draft-' + (st.demo ? 'demo' : 'real');
  function startEdit(id) {
    const a = id && st.acts.find(x => x.id === id); if (id && !a) return false;
    st.edit = { id: a ? a.id : '', base: a ? a.updatedAt : 0, orig: a || null, files: a ? a.files.map(f => ({ ...f })) : [], add: [], removed: [], dirty: false, restored: false, data: a ? { ...a } : { claims: [], links: [], partners: [], ...(st.preset || {}) } }; st.preset = null;
    try { const d = JSON.parse(ls.get(draftKey()) || 'null'); if (d && d.id === st.edit.id && d.base === st.edit.base) { st.edit.data = Object.assign({}, st.edit.data, d.data); st.edit.restored = st.edit.dirty = true; } } catch (e) { ls.del(draftKey()); }
    return true;
  }
  const fld = (id, label, inner, cls, hint) => '<div class="' + cls + '"><label for="' + id + '">' + label + '</label>' + (hint ? '<p class="hint" id="' + id + '-h" style="margin:-3px 0 5px">' + hint + '</p>' : '') + inner + '<p class="err" id="' + id + '-e"></p></div>';
  const inp = (id, v, at) => '<input id="' + id + '" name="' + id + '" value="' + esc(v == null ? '' : v) + '" ' + (at || '') + ' aria-describedby="' + id + '-e">';
  const area = (id, v, at) => '<textarea id="' + id + '" name="' + id + '" ' + (at || '') + ' aria-describedby="' + id + '-e">' + esc(v || '') + '</textarea>';
  function vEdit() {
    const e = st.edit, d = e.data, series = [...new Set(st.acts.map(a => a.series).filter(Boolean))], links = Array.isArray(d.links) ? d.links.join('\n') : d.links, partners = Array.isArray(d.partners) ? d.partners.join(', ') : d.partners;
    return head(e.id ? 'Edit activity' : 'Add activity', e.id ? '' : 'Only name, date, type and place are required. You can add the rest later.', '<a class="btn link" href="#activities">Back to activities</a>') +
      (e.restored ? '<div class="note" style="margin-bottom:20px">We restored the changes you had not saved. Files you had added need to be added again. ' + btn('discard-draft', 'Discard them', '', 'link') + '</div>' : '') +
      '<form class="edit" id="edit" novalidate><div id="sum"></div>' +
      '<fieldset><legend>What happened</legend><div class="grid">' + fld('title', 'Activity name', inp('title', d.title, 'autocomplete="off"'), 's6') + fld('date', 'Date', inp('date', d.date, 'type="date"'), 's2 h') + fld('endDate', 'End date <small>if longer than a day</small>', inp('endDate', d.endDate, 'type="date"'), 's2 h') + fld('type', 'Type', '<select id="type" name="type" aria-describedby="type-e">' + typesOpt(d.type, 'Choose') + '</select>', 's2') + fld('location', 'Place', inp('location', d.location, 'autocomplete="off" placeholder="School, city or Online"'), 's3') + fld('series', 'Program name <small>if it repeats</small>', inp('series', d.series, 'list="series-l" autocomplete="off" placeholder="Saturday robotics club"'), 's3') + '<datalist id="series-l">' + series.map(s => '<option value="' + esc(s) + '">').join('') + '</datalist>' + fld('description', 'What you did', area('description', d.description, 'rows="4"'), 's6', 'Leave out phone numbers and emails. For students, use a first name and last initial.') + fld('result', 'What changed because of it <small>optional</small>', area('result', d.result, 'rows="3"'), 's6') + fld('partners', 'Partners <small>separate with commas</small>', inp('partners', partners, 'autocomplete="off" placeholder="City Library, School 12"'), 's6') + '</div></fieldset>' +
      '<fieldset><legend>People and time</legend><div class="grid">' + fld('people', 'People who took part or watched', inp('people', d.people, 'inputmode="numeric" autocomplete="off"'), 's2', 'Leave empty if you do not know.') + fld('basis', 'Where the number comes from', '<select id="basis" name="basis" aria-describedby="basis-e">' + opt(C.BASES.map(b => [b.id, b.label]), d.basis, 'Choose') + '</select>', 's4', 'Reports show how many people were estimated.') + fld('members', 'Team members involved', inp('members', d.members, 'inputmode="numeric" autocomplete="off"'), 's3 h') + fld('hours', 'Hours each', inp('hours', d.hours, 'inputmode="decimal" autocomplete="off"'), 's3 h') + '</div></fieldset>' +
      '<fieldset><legend>Evidence</legend><div class="drop" id="drop"><b>Add photos or PDF files</b><p class="hint">JPG, PNG or WebP photos, or PDF up to 10 MB. Location data is removed from photos.</p><input type="file" id="files-in" multiple accept="image/jpeg,image/png,image/webp,application/pdf" aria-label="Add photos or PDF files"></div><p class="err" id="files-e" role="alert"></p><div class="files" id="files"></div><div style="margin-top:18px">' + fld('links', 'Links <small>one per line</small>', area('links', links, 'rows="2" placeholder="https://"'), '') + '</div></fieldset>' +
      '<fieldset><legend>FIRST outreach terms</legend><p class="hint" style="margin-bottom:14px">Optional. Choose a term you want to use for this activity, then tick only what is true. A term appears in your report only when its requirements are complete.</p><div id="terms">' + C.TERMS.map(t => termHtml(t, d.claims.find(c => c.term === t.id))).join('') + '</div></fieldset>' +
      '<div class="bar2"><button class="pri" id="save">Save activity</button><a class="btn" href="#activities">Cancel</a>' + (e.id ? btn('dup', 'Duplicate') + btn('del', 'Delete', '', 'danger') : '') + '</div></form>';
  }
  function termHtml(t, c) {
    const on = !!c, ck = ([id, label]) => '<label class="chk"><input type="checkbox" data-check="' + t.id + '" id="ck-' + t.id + '-' + id + '" value="' + id + '"' + (on && c.checks[id] ? ' checked' : '') + '><span>' + esc(label) + '</span></label>';
    return '<div class="term' + (on ? ' on' : '') + '" data-term="' + t.id + '"><label class="chk"><input type="checkbox" id="term-' + t.id + '" data-termbox="' + t.id + '"' + (on ? ' checked' : '') + '><span><b>' + t.label + '</b>. ' + t.short + '</span></label><div class="in"' + (on ? '' : ' hidden') + '>' + (t.any.length ? '<p class="lab" style="margin-top:8px">At least one of these</p>' + t.any.map(ck).join('') : '') + (t.all.length ? '<p class="lab" style="margin-top:8px">All of these</p>' + t.all.map(ck).join('') : '') +
      (t.teams ? '<div style="margin:10px 0">' + fld('teams-' + t.id, 'Which team or teams <small>separate with commas</small>', inp('teams-' + t.id, on ? (Array.isArray(c.teams) ? c.teams.join(', ') : c.teams) : '', 'autocomplete="off"'), '') + '</div>' : '') +
      '<p class="hint">' + t.not + ' Useful evidence: ' + t.proof.charAt(0).toLowerCase() + t.proof.slice(1) + '</p><div class="note" id="ts-' + t.id + '" style="margin-top:10px" role="status"></div></div></div>';
  }
  function readForm() {
    const f = $('#edit'), d = {}; for (const k of ['title', 'date', 'endDate', 'type', 'location', 'series', 'description', 'result', 'partners', 'people', 'basis', 'members', 'hours', 'links']) d[k] = f.elements[k].value;
    d.claims = C.TERMS.filter(t => $('#term-' + t.id).checked).map(t => { const c = { term: t.id, checks: {} }; $$('[data-check="' + t.id + '"]').forEach(x => { if (x.checked) c.checks[x.value] = true; }); if (t.teams) c.teams = $('#teams-' + t.id).value; return c; });
    d.links = d.links.split(/\s+/).filter(Boolean); return d;
  }
  function termStatus() {
    if (!$('#edit')) return; const r = C.validate(readForm()).value; r.files = st.edit.files;
    for (const c of r.claims) { const s = C.claimState(r, c), b = $('#ts-' + c.term); b.className = 'note ' + (s.state === 'backed' ? 'g' : 'w'); b.innerHTML = (s.met ? (s.state === 'backed' ? '<b>Complete, with evidence.</b>' : '<b>Requirements complete, no evidence yet.</b> Add a file or link above.') : '<b>Not complete.</b> Still missing:<ul>' + s.missing.map(m => '<li>' + esc(m) + '</li>').join('') + '</ul>') + '<div>' + btn('letter:' + c.term, 'Copy a confirmation letter to sign', 'copy', 'link') + '</div>'; }
  }
  async function drawFiles() {
    const e = st.edit, box = $('#files'); if (!e || !box) return;
    const src = await Promise.all(e.files.map(async f => { const n = e.add.find(x => x.id === f.id); if (n && !urls.has(f.id)) urls.set(f.id, URL.createObjectURL(new Blob([n.data], { type: f.mime }))); return fileUrl(f); }));
    if (st.edit !== e || !$('#files')) return;
    $('#files').innerHTML = e.files.map((f, i) => '<div class="file">' + (f.kind === 'photo' ? '<img src="' + src[i] + '" alt="' + esc(f.caption || f.name) + '">' : '') + '<p class="nm">' + (src[i] ? '<a href="' + src[i] + '" target="_blank" rel="noopener">' + esc(f.name) + '</a>' : esc(f.name) + ' (file missing)') + '</p>' + (f.kind === 'photo' ? '<div><label for="cap-' + f.id + '">Caption</label><input id="cap-' + f.id + '" data-cap="' + f.id + '" maxlength="' + C.LIMITS.caption + '" value="' + esc(f.caption) + '"></div><label class="chk"><input type="checkbox" id="okp-' + f.id + '" data-ok="' + f.id + '"' + (f.ok ? ' checked' : '') + '><span>We have permission to show this photo in reports</span></label>' : '<p class="hint">PDF, kept as evidence. Reports list its name only.</p>') + btn('unfile:' + f.id, 'Remove', '', 'danger') + '</div>').join('');
  }
  async function addFiles(list) {
    const e = st.edit, errs = []; if (!e || !list.length) return; $('#files-e').textContent = 'Adding files…';
    for (const f of [...list]) { if (e.files.length >= 20) { errs.push('An activity can hold up to 20 files'); break; } try { const r = await S.readFile(f); e.files.push(r.meta); e.add.push({ id: r.meta.id, data: r.data }); e.dirty = true; } catch (x) { errs.push(problem(x)); } }
    if (st.edit !== e || !$('#files-e')) return; $('#files-e').textContent = errs.join('. '); $('#files-in').value = ''; await drawFiles(); termStatus();
  }
  let draftT = 0;
  function touched() { const e = st.edit; if (!e) return; e.dirty = true; clearTimeout(draftT); draftT = setTimeout(() => { if (st.edit === e && $('#edit') && e.dirty) { ls.set(draftKey(), JSON.stringify({ id: e.id, base: e.base, data: readForm() })); } }, 400); }
  const endEdit = () => { clearTimeout(draftT); ls.del(draftKey()); st.edit = null; };
  function showErrors(errors) {
    $$('#edit .err').forEach(x => { if (x.id !== 'files-e') x.textContent = ''; }); $$('#edit [aria-invalid]').forEach(x => x.removeAttribute('aria-invalid'));
    const k = Object.keys(errors); k.forEach(i => { const e = $('#' + i + '-e'), f = $('#' + i); if (e) e.textContent = errors[i]; if (f) f.setAttribute('aria-invalid', 'true'); });
    $('#sum').innerHTML = k.length ? '<div class="sum" role="alert"><b>' + (k.length === 1 ? 'One thing needs fixing' : k.length + ' things need fixing') + '</b><ul>' + k.map(i => '<li><a href="#' + i + '" data-jump="' + i + '">' + esc(errors[i]) + '</a></li>').join('') + '</ul></div>' : '';
    if (k.length) { const f = $$('#edit [aria-invalid]')[0]; if (f) f.focus(); }
  }
  async function saveEdit() {
    const e = st.edit, v = C.validate(readForm()); showErrors(v.errors); if (!v.ok) return;
    if (!e.id && st.acts.length >= C.LIMITS.activities) { toast('This browser can hold up to ' + C.fmtNum(C.LIMITS.activities) + ' activities.'); return; }
    const a = v.value, dup = st.acts.find(x => x.id !== e.id && C.dupKey(x) === C.dupKey(a));
    if (dup && !(e.orig && C.dupKey(e.orig) === C.dupKey(a)) && !await ask('Is this a duplicate?', '<p>You already have \u201C' + esc(dup.title) + '\u201D on ' + C.fmtDate(dup.date) + ' at the same place. Saving both would count it twice.</p>', 'Save anyway', false, 'Go back')) return;
    const pv = C.privacyFlags([a.title, a.description, a.result].join('\n')); if (pv.length && !await ask('Check for personal details', '<p>The text seems to contain ' + pv.join(' and ') + '. Reports are often shared, so consider removing it.</p>', 'Save as it is', false, 'Go back')) return;
    if (st.edit !== e) return;
    const now = e.id && await S.get(e.id);
    if (e.id && !now && !await ask('This activity was deleted', '<p>It was removed in another tab while you were editing.</p>', 'Save it again')) return;
    if (now && now.updatedAt !== e.base && !await ask('Changed in another tab', '<p>This activity was saved somewhere else after you opened it. Saving now replaces that version.</p>', 'Replace it', true)) return;
    a.id = e.id || C.uid(); a.createdAt = e.orig ? e.orig.createdAt : Date.now(); a.updatedAt = Date.now(); a.files = e.files;
    await S.save(a, e.add.filter(x => e.files.some(f => f.id === x.id)), e.removed); S.askPersist(); endEdit(); dropUrls(); await reload(); const isNew = !e.id;
    go('activities'); toast(isNew ? 'Activity saved' : 'Changes saved');
  }
  async function removeAct(a) {
    if (!await ask('Delete this activity?', '<p>\u201C' + esc(a.title) + '\u201D' + (a.files.length ? ' and its ' + C.plural(a.files.length, 'file') : '') + ' will be removed from this browser.</p>', 'Delete', true)) return;
    const kept = (await Promise.all(a.files.map(f => S.file(f.id)))).filter(Boolean); await S.remove(a); endEdit(); dropUrls(); await reload(); go('activities');
    const m = st.demo; toast('Activity deleted', 'Undo', async () => { if (m !== st.demo) return; try { await S.save(a, kept, []); await reload(); render(); toast('Activity restored'); } catch (e) { toast(problem(e)); } });
  }

  /* ---------- report ---------- */
  const repDefault = () => ({ title: 'Outreach impact report', from: CFG.portfolioStart, to: '', groupBy: 'date', types: [], photos: true, details: true, paper: 'a4', summary: '', source: 'team' });
  const theReport = () => C.buildReport(st.acts, st.team, { ...st.rep, demo: st.demo });
  function paper(r, src) {
    const s = r.stats, tl = C.termLines(r), sec = (h, b) => '<section><h3>' + h + '</h3>' + b + '</section>', proof = r.list.filter(a => C.evidenceCount(a));
    return '<header>' + (r.demo ? '<p class="fic">FICTIONAL DEMONSTRATION DATA</p>' : '') + '<h2>' + esc(r.title) + '</h2><p>' + (esc([r.team.name, r.team.number && '#' + r.team.number, r.team.season].filter(Boolean).join(' · ')) || 'Team not named') + '<br>Period: ' + (C.fmtRange(r.from, r.to) || 'all dates') + '</p></header><div class="pb"><dl>' + C.headline(r).map(([k, v, n]) => '<div><dd class="big">' + v + '</dd><dt>' + k + '</dt><dd>' + n + '</dd></div>').join('') + '</dl>' +
      (r.typesFiltered ? '<p class="m">Includes only: ' + esc(r.typesFiltered.join(', ')) + '.</p>' : '') + (r.summary ? sec('Summary', '<p class="pre">' + esc(r.summary) + '</p><p class="m" style="margin-top:6px">' + C.SOURCE_NOTE[r.source] + '</p>') : '') +
      (s.count ? sec('Activities by type', '<ul>' + s.byType.map(x => '<li>' + esc(x.label) + ': ' + x.count + (x.unknown === x.count ? ' (people not recorded)' : ' (' + C.plural(x.people, 'person', 'people') + (x.unknown ? ', ' + x.unknown + ' not recorded' : '') + ')') + '</li>').join('') + '</ul>') : '<p>No past activities in this period.</p>') +
      (tl.length ? sec('FIRST outreach terms', '<ul>' + tl.map(t => '<li><b>' + t.label + ':</b> ' + esc(t.text) + '. <span class="m">' + t.proof + '</span></li>').join('') + '</ul>') : '') + (s.series.length ? sec('Continuing programs', '<ul>' + s.series.map(x => '<li><b>' + esc(x.name) + ':</b> ' + x.count + ' sessions, ' + C.fmtRange(x.from, x.to) + (x.unknown === x.count ? '' : ', ' + C.plural(x.people, 'person', 'people') + (x.unknown ? ' (' + x.unknown + ' not recorded)' : '')) + '</li>').join('') + '</ul>') : '') + (s.partners.length ? sec('Partners', '<p>' + esc(s.partners.join(', ')) + '</p>') : '') +
      (s.count ? sec('Activities', r.groups.map(g => '<h4>' + esc(g.label) + '</h4>' + g.items.map(a => { const ps = r.photos ? a.files.filter(f => f.kind === 'photo' && f.ok).slice(0, 2) : []; return '<article><b>' + esc(a.title) + '</b><p class="m">' + [C.fmtRange(a.date, a.endDate), esc(a.location), r.groupBy === 'type' ? '' : esc(C.typeLabel(a.type)), a.people == null ? 'People not recorded' : C.plural(a.people, 'person', 'people') + (a.basis ? ' (' + C.BASIS_SHORT[a.basis] + ')' : '')].filter(Boolean).join(' · ') + '</p>' + (r.details && a.description ? '<p class="pre">' + esc(a.description) + '</p>' : '') + (r.details && a.result ? '<p class="pre"><b>Result:</b> ' + esc(a.result) + '</p>' : '') + (ps.length ? '<div class="ph">' + ps.map(f => src(f) ? '<figure><img src="' + src(f) + '" alt="' + esc(f.caption || 'Photo from ' + a.title) + '">' + (f.caption ? '<figcaption>' + esc(f.caption) + '</figcaption>' : '') + '</figure>' : '').join('') + '</div>' : '') + '</article>'; }).join('')).join('')) : '') +
      (proof.length ? sec('Evidence on file', '<ul>' + proof.map(a => '<li>' + C.fmtDate(a.date) + ' ' + esc(a.title) + ': ' + a.files.map(f => esc(f.name)).concat(a.links.map(l => '<a href="' + esc(l) + '" rel="noopener noreferrer" target="_blank">' + esc(l) + '</a>')).join('; ') + '</li>').join('') + '</ul>') : '') + '<p class="m">' + C.METHOD_NOTE + '</p></div>';
  }
  function vReport() {
    if (!st.acts.length) return head('Impact report') + '<div class="empty"><p>A report is built from your recorded activities. Add one first.</p>' + addBtn + '</div>';
    const o = st.rep;
    return head('Impact report', 'The preview updates as you choose. Nothing is added that you did not record.') + '<div class="rep"><div class="opts" id="opts"><div><label for="r-title">Report title</label><input id="r-title" value="' + esc(o.title) + '" maxlength="120"></div>' +
      '<div class="grid" style="gap:12px"><div class="s3 h"><label for="r-from">From</label><input id="r-from" type="date" value="' + esc(o.from) + '"></div><div class="s3 h"><label for="r-to">To</label><input id="r-to" type="date" value="' + esc(o.to) + '"></div><div class="s6 row">' + btn('r-portfolio', 'FTC portfolio period') + btn('r-all', 'All dates') + '</div><p class="s6 err" id="r-date-e"></p></div><p class="hint" style="margin-top:-10px">FTC judges consider work since ' + C.fmtDate(CFG.portfolioStart) + ' (Competition Manual, A201).</p>' +
      '<div class="grid" style="gap:12px"><div class="s3 h"><label for="r-group">Order activities by</label><select id="r-group">' + opt([['date', 'Date'], ['type', 'Type']], o.groupBy) + '</select></div><div class="s3 h"><label for="r-paper">PDF paper</label><select id="r-paper">' + opt([['a4', 'A4'], ['letter', 'US Letter']], o.paper) + '</select></div></div>' +
      '<div><label class="chk"><input type="checkbox" id="r-details"' + (o.details ? ' checked' : '') + '>Descriptions and results</label><label class="chk"><input type="checkbox" id="r-photos"' + (o.photos ? ' checked' : '') + '>Photos marked as permitted</label></div>' +
      '<details' + (o.types.length ? ' open' : '') + '><summary>Limit to certain types</summary><div style="gap:0">' + C.TYPES.map(t => '<label class="chk"><input type="checkbox" data-rtype="' + t.id + '" id="rt-' + t.id + '"' + (o.types.includes(t.id) ? ' checked' : '') + '>' + t.label + '</label>').join('') + '</div></details>' +
      '<div><label for="r-summary">Summary <small>optional</small></label><textarea id="r-summary" rows="8" maxlength="6000">' + esc(o.summary) + '</textarea><div class="row" style="margin-top:8px">' + btn('r-draft', 'Draft from records') + btn('r-prompt', 'Copy facts for an AI assistant', 'copy') + '</div><p class="hint" style="margin-top:8px">Countersign contains no AI. If you use an assistant, paste its text above. The number check then compares it with your records.</p></div><div id="r-check" role="status"></div>' +
      '<div><label for="r-source">Who wrote the summary</label><select id="r-source">' + opt([['team', 'Our team'], ['records', 'Drafted from records'], ['ai', 'AI assistant, reviewed by us']], o.source) + '</select></div></div>' +
      '<div><div class="row" style="margin-bottom:14px">' + btn('x-pdf', 'Download PDF', 'down', 'pri') + btn('x-html', 'Web page', 'down') + btn('x-csv', 'Spreadsheet', 'down') + btn('x-md', 'Copy as text', 'copy') + '</div><div id="r-note"></div><article class="paper" id="paper" aria-label="Report preview"></article></div></div>';
  }
  let drawN = 0;
  async function drawReport() {
    const n = ++drawN, r = theReport(), need = r.photos ? r.list.flatMap(a => a.files.filter(f => f.kind === 'photo' && f.ok).slice(0, 2)) : [];
    const m = new Map(); for (const f of need) m.set(f.id, await fileUrl(f)); if (n !== drawN || !$('#paper')) return;
    $('#paper').innerHTML = paper(r, f => m.get(f.id)); const o = st.rep, bad = o.from && o.to && o.to < o.from; $('#r-date-e').textContent = bad ? 'The end date is before the start date' : '';
    $('#r-note').innerHTML = r.plannedLeftOut ? '<p class="hint" style="margin-bottom:10px">' + C.plural(r.plannedLeftOut, 'planned activity', 'planned activities') + ' left out.</p>' : ''; const outside = past().length - C.buildReport(st.acts, st.team, { ...st.rep, from: st.rep.from, to: st.rep.to, types: [] }).list.length; if (outside) $('#r-note').innerHTML += '<p class="hint" style="margin-bottom:10px">' + C.plural(outside, 'recorded activity is', 'recorded activities are') + ' outside this period.</p>';
    const k = C.checkNumbers(r.summary, r), pv = C.privacyFlags(r.summary);
    $('#r-check').innerHTML = !r.summary ? '' : (k.bad.length ? '<div class="note w"><b>Not found in your records:</b> ' + k.bad.map(x => esc(x.raw)).join(', ') + '<br>Correct the text, or check these numbers yourself.</div>' : '<div class="note g">' + (k.total ? '<b>Number check passed.</b> Each number in the summary also appears in the records of this report. Read the wording yourself: the check does not understand meaning.' : 'The summary contains no numbers to check. Read the wording yourself.') + '</div>') + (pv.length ? '<div class="note w" style="margin-top:8px">The summary seems to contain ' + pv.join(' and ') + '.</div>' : '');
  }
  async function exportOk(r) {
    if (st.rep.from && st.rep.to && st.rep.to < st.rep.from) { toast('Correct the dates first: the end is before the start.'); return false; }
    if (!r.stats.count) { toast('There are no past activities in this period, so there is nothing to export.'); return false; }
    const k = C.checkNumbers(r.summary, r); return !k.bad.length || ask('Some numbers are not in your records', '<p>The summary mentions ' + esc(k.bad.map(x => x.raw).join(', ')) + '. Countersign could not find a matching record. Export only if you can prove these numbers.</p>', 'Export anyway', false, 'Go back');
  }
  const dataUrl = b => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => no(f.error); f.readAsDataURL(b); });
  async function photoData(r) { const m = new Map(); if (r.photos) for (const a of r.list) for (const f of a.files.filter(x => x.kind === 'photo' && x.ok).slice(0, 2)) { const x = await S.file(f.id); if (x) m.set(f.id, await dataUrl(new Blob([x.data], { type: f.mime }))); } return m; }
  /* JPEG only inside the PDF: photos are stored as JPEG, restored backups may hold PNG or WebP. */
  async function jpegOnly(m) { for (const [k, v] of m) if (!v.startsWith('data:image/jpeg')) { const i = new Image(); i.src = v; await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0); m.set(k, c.toDataURL('image/jpeg', .85)); } return m; }
  async function xPdf() {
    const r = theReport(); if (!await exportOk(r)) return; const p = await window.makePdf(r, await jpegOnly(await photoData(r)), st.rep.paper); await saveFile(p.blob, fileName('report', 'pdf'));
    const mb = p.blob.size / 1048576, warn = [p.pages > 15 && 'An FTC portfolio is limited to 15 pages', mb >= 15 && 'and 15 MB'].filter(Boolean).join(' '); toast('PDF saved: ' + C.plural(p.pages, 'page') + ', ' + (mb < 1 ? Math.max(1, Math.round(mb * 1024)) + ' KB' : mb.toFixed(1) + ' MB') + '.' + (warn ? ' ' + warn + '.' : '') + (p.missing.length ? ' Some characters could not be printed and appear as \u201C?\u201D: ' + p.missing.slice(0, 5).join(' ') : ''));
  }
  async function xHtml() {
    const r = theReport(); if (!await exportOk(r)) return; const m = await photoData(r); let css = '';
    for (const s of document.styleSheets) { try { for (const q of s.cssRules) if (q.selectorText && q.selectorText.includes('.paper')) css += q.cssText + '\n'; } catch (e) { /* another origin */ } }
    await saveFile(new Blob(['<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(r.title) + '</title><style>:root{--line:#cfd4ea}*{box-sizing:border-box}body{margin:0;background:#f1f3fc;font:16px/1.55 system-ui,sans-serif;overflow-wrap:anywhere}h2,h3,h4,p{margin:0}.paper{max-width:860px;margin:24px auto}\n' + css + '@media(max-width:560px){.paper{margin:0}.paper dl{grid-template-columns:repeat(2,minmax(0,1fr))}}</style></head><body><article class="paper">' + paper(r, f => m.get(f.id)) + '</article></body></html>'], { type: 'text/html' }), fileName('report', 'html')); toast('Web page saved');
  }

  /* ---------- data page ---------- */
  function vRecords() {
    const t = st.team, n = st.acts.length, last = ls.get('cs-backup-' + (st.demo ? 'demo' : 'real'));
    return head('Data', 'Name your team, bring in existing records and keep a backup.') +
      '<section class="sec"><h2>Team</h2><form id="team" class="grid" style="max-width:820px" novalidate>' + fld('t-name', 'Team name', inp('t-name', t.name, 'maxlength="80" autocomplete="off"'), 's2') + fld('t-number', 'Team number', inp('t-number', t.number, 'inputmode="numeric" maxlength="6" autocomplete="off"'), 's2 h') + fld('t-season', 'Season', inp('t-season', t.season, 'maxlength="40" autocomplete="off" placeholder="2026-2027"'), 's2 h') + '<div class="s6"><button class="pri">Save team</button></div></form></section>' +
      '<section class="sec"><h2>Import a spreadsheet</h2><p class="hint" style="max-width:66ch;margin-bottom:12px">In Excel or Google Sheets, save the sheet as CSV, or copy the cells and paste them below. The first row must contain column names. You check every row before anything is saved.</p><div class="grid" style="max-width:820px"><div class="s6"><label for="csv">CSV file</label><input type="file" id="csv" accept=".csv,.tsv,.txt,text/csv"></div><div class="s6"><label for="paste">Or paste cells</label><textarea id="paste" rows="4"></textarea></div><div class="s6 row">' + btn('imp-read', 'Check pasted rows') + btn('imp-template', 'Download a template', 'down') + '</div></div><p class="err" id="imp-e" role="alert" style="margin-top:10px"></p><div id="imp"></div></section>' +
      '<section class="sec"><h2>Backup</h2><p style="max-width:66ch;margin-bottom:12px">Records live only in this browser. Clearing browser data deletes them, so download a backup after each session. A teammate can merge your backup into theirs.</p><p class="hint" style="margin-bottom:12px">' + C.plural(n, 'activity', 'activities') + ' stored. ' + (last ? 'Last backup: ' + C.fmtDate(last) + '.' : 'No backup downloaded yet.') + '</p><div class="row">' + btn('backup', 'Download backup', 'down', 'pri') + btn('csv-all', 'Download all as a spreadsheet', 'down') + '</div><div style="max-width:400px;margin-top:20px"><label for="restore">Open a backup</label><input type="file" id="restore" accept=".json,application/json"></div><p class="err" id="res-e" role="alert"></p></section>' +
      '<section class="sec"><h2>Demonstration</h2><p style="max-width:66ch;margin-bottom:12px">A fictional team with eight activities. It is stored separately and marked in every export.</p>' + (st.demo ? btn('demo-off', 'Leave the demo') + ' ' + btn('demo-reset', 'Reset the demo') : btn('demo-on', 'Open the demo')) + '</section>' +
      '<section class="sec"><h2>Delete everything</h2><p style="max-width:66ch;margin-bottom:12px">Removes ' + (st.demo ? 'the demonstration records' : 'your team details, activities and files') + ' from this browser. This cannot be undone.</p>' + btn('wipe', 'Delete all records', '', 'danger') + '</section>';
  }
  function readRows(text) {
    const rows = C.parseCSV(text); if (rows.length < 2) throw new Error('No rows found. The first row should contain column names, with activities below it.');
    if (rows.length > 2001) throw new Error('Import up to 2,000 rows at a time.'); if (rows[0].length < 2) throw new Error('Only one column found. Check that the file is saved as CSV.');
    st.imp = { head: rows[0], rows: rows.slice(1), map: C.guessMap(rows[0]), order: 'dmy' };
    const di = st.imp.map.date; if (di >= 0 && st.imp.rows.some(r => { const m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.]/.exec(r[di] || ''); return m && +m[1] <= 12 && +m[2] > 12; })) st.imp.order = 'mdy';
  }
  function drawImport() {
    const m = st.imp; if (!m) { $('#imp').innerHTML = ''; return; } const cols = m.head.map((h, i) => [String(i), h || 'Column ' + (i + 1)]); m.out = C.importRows(m.rows, m.map, m.order, st.acts);
    const good = m.out.filter(x => x.ok && !x.dup), dup = m.out.filter(x => x.dup), bad = m.out.filter(x => !x.ok);
    $('#imp').innerHTML = '<h3 style="margin:24px 0 12px">Match your columns</h3><div class="grid" style="gap:12px">' + C.FIELDS.map(f => '<div class="s2 h"><label for="m-' + f.id + '">' + f.label + (f.req ? ' <small>required</small>' : '') + '</label><select id="m-' + f.id + '" data-map="' + f.id + '">' + opt(cols, String(m.map[f.id]), 'Not in this sheet') + '</select></div>').join('') + '<div class="s2 h"><label for="m-order">Dates such as 03/04/2026</label><select id="m-order">' + opt([['dmy', 'Day first (3 April)'], ['mdy', 'Month first (March 4)']], m.order) + '</select></div></div>' +
      '<div class="note" style="margin:20px 0"><b>' + C.plural(good.length, 'row') + ' ready.</b> ' + (dup.length ? C.plural(dup.length, 'duplicate') + ' will be skipped. ' : '') + (bad.length ? C.plural(bad.length, 'row') + ' cannot be imported until fixed.' : '') + '</div><div class="row" style="margin-bottom:16px"><button type="button" class="pri" data-do="imp-save"' + (good.length ? '' : ' disabled') + '>Import ' + C.plural(good.length, 'activity', 'activities') + '</button>' + btn('imp-cancel', 'Cancel') + '</div><div class="scroll"><table class="stack"><thead><tr><th>Row</th><th>Date</th><th>Activity</th><th>People</th><th>Check</th></tr></thead><tbody>' + m.out.slice().sort((a, b) => a.ok - b.ok || a.line - b.line).slice(0, 60).map(x => '<tr><td>Row ' + x.line + '</td><td>' + (C.fmtRange(x.value.date, x.value.endDate) || 'No date') + '</td><td><b>' + (esc(x.value.title) || 'No name') + '</b><br>' + esc(C.typeLabel(x.value.type)) + ' · ' + esc(x.value.location) + '</td><td>' + (x.value.people == null ? 'Not given' : C.fmtNum(x.value.people)) + '</td><td>' + (x.ok ? x.dup ? '<span class="tag t-dim">Duplicate</span>' : '<span class="tag t-ok">' + ic('ok') + 'Ready</span>' : '<span class="tag t-warn">' + ic('warn') + 'Fix</span>') + ' <span class="hint">' + esc(Object.values(x.errors).concat(x.notes).join('. ')) + '</span></td></tr>').join('') + '</tbody></table></div>' + (m.out.length > 60 ? '<p class="hint" style="margin-top:8px">Showing 60 of ' + m.out.length + ' rows, problems first.</p>' : '');
  }
  async function fileText(f) { if (f.size > 5 * 1048576) throw new Error('This file is larger than 5 MB'); const b = await f.arrayBuffer(), h = new Uint8Array(b, 0, Math.min(4, b.byteLength)); if (h[0] === 0x50 && h[1] === 0x4B) throw new Error('This is an Excel workbook. In Excel or Google Sheets, save it as CSV first.'); if (h[0] === 0xFF && h[1] === 0xFE) return new TextDecoder('utf-16le').decode(b); try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { return new TextDecoder(/^(ru|kk|uk|be|bg)/i.test(navigator.language) ? 'windows-1251' : 'windows-1252').decode(b); } }
  async function restore(file) {
    const b = S.parseBackup(await file.text()); if (!b.acts.length) throw new Error('This backup contains no usable activities');
    if (b.demo !== st.demo) throw new Error(b.demo ? 'This backup holds fictional demo records. Open the demo first to load it.' : 'This is a backup of real records. Leave the demo first.');
    const d = $('#dlg'), cur = new Map(st.acts.map(a => [a.id, a])), fresh = b.acts.filter(a => !cur.has(a.id)), newer = b.acts.filter(a => cur.has(a.id) && a.updatedAt > cur.get(a.id).updatedAt);
    let how = 'merge';
    const info = '<p>' + (b.savedAt ? 'Saved ' + esc(C.fmtDate(b.savedAt.slice(0, 10))) + '. ' : '') + C.plural(b.acts.length, 'activity', 'activities') + ' and ' + C.plural(b.files.length, 'file') + '.' + (b.skipped ? ' ' + C.plural(b.skipped, 'damaged record') + ' will be left out.' : '') + (b.lost ? ' ' + C.plural(b.lost, 'file') + ' missing or damaged.' : '') + '</p>';
    if (st.acts.length) { const p = ask('Open this backup', info + '<label class="chk"><input type="radio" name="how" value="merge" checked><span><b>Merge.</b> Adds ' + fresh.length + ' new, updates ' + newer.length + ' that are newer in the backup, keeps everything else.</span></label><label class="chk"><input type="radio" name="how" value="replace"><span><b>Replace.</b> Deletes the ' + st.acts.length + ' stored here first.</span></label>', 'Continue'); d.querySelectorAll('[name=how]').forEach(x => x.onchange = () => how = x.value); if (!await p) return; }
    else if (!await ask('Open this backup', info, 'Load records')) return;
    if (how === 'replace' && st.acts.length && !await ask('Replace all records?', '<p>' + C.plural(st.acts.length, 'activity', 'activities') + ' in this browser will be deleted and replaced.</p>', 'Replace', true)) return;
    const use = how === 'replace' ? b.acts : fresh.concat(newer), ids = new Set(use.flatMap(a => a.files.map(f => f.id))), old = how === 'replace' ? [] : newer.flatMap(a => cur.get(a.id).files.map(f => f.id));
    if (how !== 'replace' && st.acts.length + fresh.length > C.LIMITS.activities) throw new Error('Together these are too many activities for one browser.');
    await S.apply(how === 'replace', use, b.files.filter(f => ids.has(f.id)), how === 'replace' || !st.team.name ? b.team : null, old); dropUrls(); await reload(); render(); toast(use.length ? C.plural(use.length, 'activity', 'activities') + ' loaded' : 'Nothing new in this backup');
  }

  /* ---------- guide and feedback ---------- */
  const SRC = { def: ['FIRST Tech Challenge Outreach Terms and Definitions, Rev. Sep 2026', 'https://www.firstinspires.org/hubfs/web/program/ftc/outreach-terms-and-definitions.pdf'], man: ['2026-2027 BIOBUZZ Competition Manual, Section 6 Awards', 'https://ftc-resources.firstinspires.org/ftc/game/manual-06'] }, ext = k => '<a href="' + SRC[k][1] + '" target="_blank" rel="noopener noreferrer">' + SRC[k][0] + '</a>';
  const vGuide = () => head('Guide', 'How Countersign works and what the official words mean.') +
    '<section class="sec"><h2>From records to report</h2><ol class="prose" style="padding-left:21px;margin:0"><li><b>Record</b> each activity soon after it happens. Four fields are enough to start.</li><li><b>Prove</b> it. Add a photo, a sign-in sheet or a letter. Copy the confirmation letter and ask your partner to countersign it.</li><li><b>Check</b> FIRST terms. Tick only the requirements that are true for that activity.</li><li><b>Report.</b> Choose the period, add a summary and download the PDF.</li></ol></section>' +
    '<section class="sec"><h2>FIRST outreach terms</h2><p class="prose" style="margin-bottom:14px">Shortened in our own words from ' + ext('def') + '. Read the original before you use a term in a portfolio or interview.</p>' + C.TERMS.map(t => '<details><summary>' + t.label + '. ' + t.short + '</summary><div class="prose">' + (t.any.length ? '<p>At least one of these:</p><ul>' + t.any.map(x => '<li>' + x[1] + '</li>').join('') + '</ul>' : '') + (t.all.length ? '<p>All of these:</p><ul>' + t.all.map(x => '<li>' + x[1] + '</li>').join('') + '</ul>' : '') + '<p>' + t.not + '</p><p><b>Useful evidence:</b> ' + t.proof + '</p></div></details>').join('') + '<p class="hint" style="margin-top:12px;max-width:70ch">Earlier editions also defined \u201CAssisted\u201D. We did not find it in the September 2026 edition, so Countersign does not offer it. Record that help under \u201CSupport for another team\u201D.</p></section>' +
    '<section class="sec"><h2>What judges look for</h2><div class="prose"><ul><li>Ongoing outreach is valued more highly than one-off events. Give repeated activities the same program name to show this.</li><li>Portfolios are limited to 15 pages, and only work since 1 January 2026 counts for this season.</li><li>Judges do not open links or watch videos, so put what matters in the document itself.</li><li>Use only first names and last initials for students.</li></ul><p class="hint">Source: ' + ext('man') + ', 6.1.4 and A201. Checked on 28 December 2026. The manual can change during the season.</p></div></section>' +
    '<section class="sec"><h2>How numbers are calculated</h2><div class="prose"><ul><li><b>People at activities</b> adds the number on each activity. Someone who came twice is counted twice.</li><li>Empty is not zero. Activities without a number are listed as \u201Cnot recorded\u201D.</li><li><b>Team member hours</b> multiplies members by hours each, only where both are filled in.</li><li>Planned activities are left out until their date arrives. An activity belongs to the period in which it started.</li><li><b>Reached</b> adds people only from activities where that term is complete.</li></ul></div></section>' +
    '<section class="sec"><h2>AI, privacy and limits</h2><div class="prose"><ul><li><b>AI.</b> Countersign was designed, written and tested with Claude, an AI assistant. The app itself contains no AI. Its draft summary follows fixed rules.</li><li><b>Privacy.</b> Records, photos and files stay in this browser and are not sent to a server. If you paste copied facts into an AI service, that service receives them.</li><li><b>Not verified by FIRST.</b> The requirement ticks are your own statement. Countersign is not an official FIRST product.</li><li><b>No shared account.</b> Teammates combine records by merging backup files.</li><li><b>Number check.</b> It finds numbers missing from your records. It cannot tell whether a sentence uses a number correctly.</li><li><b>PDF letters.</b> Latin, Greek and Cyrillic, including Kazakh, are supported. Other scripts need the web page export.</li></ul><p class="hint">Version ' + esc(CFG.version) + '</p></div></section>';
  const fbAll = () => { try { const x = JSON.parse(ls.get('cs-feedback') || '[]'); return Array.isArray(x) ? x : []; } catch (e) { return []; } };
  const KINDS = [['bug', 'Something is broken'], ['usability', 'Something is confusing'], ['missing', 'Something is missing'], ['idea', 'Suggestion'], ['praise', 'Something works well']], SAT = ['Very poor', 'Poor', 'Okay', 'Good', 'Very good'];
  const fbText = l => l.map(f => '[' + ((KINDS.find(k => k[0] === f.kind) || KINDS[3])[1]) + '] ' + f.at + (f.rate ? ' | Overall: ' + f.rate + '/5' : '') + (f.role ? ' | ' + f.role : '') + ' | v' + f.v + '\n' + f.text).join('\n\n');
  function vFeedback() {
    const l = fbAll(), url = /^https:\/\//.test(CFG.feedbackUrl) ? CFG.feedbackUrl : '';
    return head('Feedback', 'Tell us what broke, confused you or was missing. Please do not include names or contact details.') + '<div class="two"><form id="fb" novalidate style="display:grid;gap:18px;align-content:start"><div><label for="fb-kind">What is it about?</label><select id="fb-kind">' + opt(KINDS, 'bug') + '</select></div><div><label for="fb-text">What happened, or what would help?</label><textarea id="fb-text" rows="5" maxlength="2000" aria-describedby="fb-e"></textarea><p class="err" id="fb-e"></p></div><fieldset style="border:0;padding:0;margin:0"><legend class="lab" style="font-size:15px">Overall, how useful is Countersign? <small class="hint">optional</small></legend><div class="stars">' + SAT.map((s, i) => '<label><input type="radio" name="rate" id="rate-' + (i + 1) + '" value="' + (i + 1) + '">' + s + '</label>').join('') + '</div></fieldset><div><label for="fb-role">Your role <small>optional</small></label><select id="fb-role">' + opt([['Student on an FTC team', 'Student on an FTC team'], ['Coach or mentor', 'Coach or mentor'], ['Judge or volunteer', 'Judge or volunteer'], ['Other', 'Other']], '', 'Prefer not to say') + '</select></div><div><button class="pri">Save feedback</button></div></form>' +
      '<section><h2>' + (l.length ? 'Your saved feedback' : 'How it reaches the team') + '</h2><p style="margin:10px 0 14px">' + (url ? 'Send it through the team’s form, or copy it into the form.' : 'Feedback is saved in this browser only. Copy or download it and send it to the person who gave you the link.') + '</p><div class="row">' + (url ? '<a class="btn pri" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">Open the feedback form</a>' : '') + (l.length ? btn('fb-copy', 'Copy all', 'copy') + btn('fb-save', 'Download', 'down') : '') + '</div>' + (l.length ? '<ul class="list" style="margin-top:18px">' + l.map((f, i) => '<li style="padding:12px 0"><b>' + esc((KINDS.find(k => k[0] === f.kind) || KINDS[3])[1]) + '</b> <span class="hint">' + esc(f.at) + '</span><p style="white-space:pre-line">' + esc(f.text) + '</p>' + btn('fb-del:' + i, 'Remove', '', 'link') + '</li>').join('') + '</ul>' : '') + '</section></div>';
  }

  /* ---------- routing ---------- */
  const TITLES = { overview: 'Overview', activities: 'Activities', new: 'Add activity', edit: 'Edit activity', report: 'Report', records: 'Data', guide: 'Guide', feedback: 'Feedback' };
  let current = '';
  const parse = () => { const h = location.hash.slice(1); if (h.startsWith('activity-')) return ['edit', h.slice(9)]; return [TITLES[h] && h !== 'edit' ? h : 'overview', '']; };
  function go(h) { if (location.hash === '#' + h) route(true); else location.hash = h; }
  let leaving = false, started = false;
  async function route(force) {
    const h = location.hash.slice(1); if (h === 'main' || (h && !TITLES[h] && !h.startsWith('activity-') && document.getElementById(h))) { history.replaceState(null, '', '#' + current); return; }
    if (!force && h === current) return;
    if (st.edit && st.edit.dirty && h !== current && $('#edit')) {
      if (leaving) { return; } leaving = true; history.replaceState(null, '', '#' + current); const ok = await ask('Leave without saving?', '<p>Your changes to this activity will be lost.</p>', 'Leave', true, 'Keep editing'); leaving = false; if (!ok) return;
      endEdit(); dropUrls(); location.hash = h; if (location.hash.slice(1) !== h) return; if (current !== h) { return; }
    }
    current = h; const [v, id] = parse(); st.view = v; st.imp = null; if (v !== 'new' && v !== 'edit') st.edit = null; else if (!startEdit(id)) { toast('That activity no longer exists.'); st.view = 'activities'; current = 'activities'; history.replaceState(null, '', '#activities'); }
    render(); window.scrollTo(0, 0); if (started) main.focus({ preventScroll: true }); started = true;
  }
  const V = { overview: vOverview, activities: vActivities, new: vEdit, edit: vEdit, report: vReport, records: vRecords, guide: vGuide, feedback: vFeedback };
  function render() {
    const v = st.view; $('#nav').innerHTML = NAV.map(([id, t, i]) => '<a href="#' + id + '" data-n="' + id + '"' + (id === v || (id === 'activities' && (v === 'new' || v === 'edit')) ? ' aria-current="page"' : '') + '>' + ic(i) + t + '</a>').join('');
    document.title = TITLES[v] + ' · Countersign'; banners(); main.innerHTML = V[v]();
    if (v === 'activities') drawList(); if (v === 'report' && st.acts.length) drawReport(); if (v === 'new' || v === 'edit') { drawFiles(); termStatus(); }
  }
  async function setMode(demo) {
    if (st.edit && st.edit.dirty && !await ask('Leave without saving?', '<p>Your changes to this activity will be lost.</p>', 'Leave', true, 'Keep editing')) return;
    if (st.edit) endEdit(); st.demo = demo; ls.set('cs-mode', demo ? 'demo' : 'real'); dropUrls(); await S.open(demo ? 'demo' : 'real'); await reload();
    if (demo && !st.acts.length) { const d = await window.demoData(); await S.apply(true, d.acts, d.files, d.team); await reload(); }
    st.rep = Object.assign(repDefault(), await S.meta('report', {})); st.filter = { q: '', type: '', status: '', group: 'date' }; go('overview');
  }

  /* ---------- actions ---------- */
  const DO = {
    'demo-on': () => setMode(true), 'demo-off': () => setMode(false),
    'demo-reset': async () => { if (!await ask('Reset the demo?', '<p>Changes you made to the fictional records will be lost.</p>', 'Reset', true)) return; await S.clear(); await setMode(true); toast('Demo reset'); },
    'see-gaps': () => { st.filter = { q: '', type: '', status: 'gaps', group: 'date' }; },
    'clear-filter': () => { st.filter = { q: '', type: '', status: '', group: st.filter.group }; render(); }, more: () => { st.shown += 200; drawList(); },
    'discard-draft': () => { const id = st.edit.id; endEdit(); dropUrls(); startEdit(id); render(); },
    del: () => removeAct(st.edit.orig),
    dup: async () => { if (st.edit.dirty && !await ask('Leave without saving?', '<p>Your changes to this activity will be lost.</p>', 'Leave', true, 'Keep editing')) return; const a = st.edit.orig; endEdit(); st.preset = { ...a, id: undefined, date: '', endDate: '', people: null, basis: '', links: [], files: [], result: '', claims: a.claims.map(c => ({ ...c, checks: {} })) }; go('new'); toast('Copied. Set the new date and people, and tick FIRST terms again.'); },
    unfile: id => { const e = st.edit; if (!e.add.some(x => x.id === id)) e.removed.push(id); e.add = e.add.filter(x => x.id !== id); e.files = e.files.filter(f => f.id !== id); touched(); drawFiles(); termStatus(); $('#files-in').focus(); },
    letter: id => { const a = C.validate(readForm()).value, c = a.claims.find(x => x.term === id); if (!a.title || !a.date || !a.location) { toast('Fill in the name, date and place first.'); return; } return copy(C.letter(a, c, st.team), 'Letter copied. Paste it into a message or document.'); },
    'r-portfolio': () => setRep({ from: CFG.portfolioStart, to: '' }, true), 'r-all': () => setRep({ from: '', to: '' }, true),
    'r-draft': async () => { const t = C.draftSummary(theReport()); if (!t) { toast('There are no past activities in this period.'); return; } if (st.rep.summary.trim() && st.rep.summary.trim() !== t && !await ask('Replace the summary?', '<p>Your current text will be replaced by a draft from your records.</p>', 'Replace', true)) return; setRep({ summary: t, source: 'records' }, true); },
    'r-prompt': async () => { const r = theReport(); if (!r.stats.count) { toast('There are no past activities in this period.'); return; } if (await ask('Copy facts for an AI assistant', '<p>This copies the activities in this report with instructions to use only those facts. The assistant\u2019s provider will receive whatever you paste, so remove anything private first.</p>', 'Copy')) await copy(C.aiPrompt(r), 'Facts and instructions copied'); },
    'x-pdf': (a, b) => busy(b, 'Making PDF…', xPdf), 'x-html': (a, b) => busy(b, 'Saving…', xHtml), 'x-csv': (a, b) => busy(b, 'Saving…', async () => { const r = theReport(); if (!r.stats.count) { toast('There are no past activities in this period.'); return; } await saveFile(new Blob([C.toCSV(r.list)], { type: 'text/csv' }), fileName('activities', 'csv')); toast('Spreadsheet saved'); }),
    'x-md': async () => { const r = theReport(); if (await exportOk(r)) await copy(C.toMarkdown(r), 'Report copied as text'); },
    'imp-read': () => { try { readRows($('#paste').value); $('#imp-e').textContent = ''; drawImport(); } catch (e) { st.imp = null; drawImport(); $('#imp-e').textContent = e.message; } },
    'imp-template': (a, b) => busy(b, 'Saving…', async () => { await saveFile(new Blob(['\uFEFF' + C.FIELDS.map(f => f.label).join(',') + '\r\n'], { type: 'text/csv' }), 'countersign-template.csv'); toast('Template saved'); }),
    'imp-cancel': () => { st.imp = null; drawImport(); $('#paste').value = ''; $('#csv').value = ''; },
    'imp-save': (a, b) => busy(b, 'Importing…', async () => { const l = st.imp.out.filter(x => x.ok && !x.dup).map((x, i) => ({ ...x.value, id: C.uid(), createdAt: Date.now() + i, updatedAt: Date.now(), files: [] })); if (st.acts.length + l.length > C.LIMITS.activities) throw new Error('Together these are too many activities for one browser.'); await S.saveMany(l); S.askPersist(); st.imp = null; await reload(); go('activities'); toast(C.plural(l.length, 'activity', 'activities') + ' imported'); }),
    backup: (a, b) => busy(b, 'Saving…', async () => { await saveFile(await S.backup(), fileName('backup', 'json')); ls.set('cs-backup-' + (st.demo ? 'demo' : 'real'), C.today()); toast('Backup saved. Keep it somewhere safe.'); setTimeout(() => st.view === 'records' && !st.imp && render()); }),
    'csv-all': (a, b) => busy(b, 'Saving…', async () => { if (!st.acts.length) { toast('There are no activities yet.'); return; } await saveFile(new Blob([C.toCSV(st.acts)], { type: 'text/csv' }), fileName('all-activities', 'csv')); toast('Spreadsheet saved'); }),
    wipe: async () => { if (!await ask('Delete all records?', '<p>' + C.plural(st.acts.length, 'activity', 'activities') + ', all files and the team details will be deleted. Without a backup they cannot be recovered.</p>', 'Delete everything', true)) return; await S.clear(); ls.del(draftKey()); ls.del('cs-backup-' + (st.demo ? 'demo' : 'real')); dropUrls(); if (st.demo) return setMode(false); await reload(); st.rep = repDefault(); go('overview'); toast('All records deleted'); },
    'fb-copy': () => copy(fbText(fbAll()), 'Feedback copied'), 'fb-save': (a, b) => busy(b, 'Saving…', async () => { await saveFile(new Blob([fbText(fbAll())], { type: 'text/plain' }), 'countersign-feedback-' + C.today() + '.txt'); toast('Feedback saved'); }),
    'fb-del': i => { const l = fbAll(); l.splice(+i, 1); ls.set('cs-feedback', JSON.stringify(l)); render(); }
  };
  let repT = 0;
  function setRep(o, redraw) { Object.assign(st.rep, o); if (redraw) render(); else drawReport(); clearTimeout(repT); const rep = { ...st.rep }, m = st.demo; repT = setTimeout(() => { if (m === st.demo) S.setMeta('report', rep).catch(e => toast(problem(e))); }, 300); }

  document.addEventListener('click', async e => {
    const j = e.target.closest('[data-jump]'); if (j) { e.preventDefault(); const f = document.getElementById(j.dataset.jump); if (f) f.focus(); return; }
    if (e.target.id === 'skip') { e.preventDefault(); main.focus(); return; }
    const b = e.target.closest('[data-do]'); if (!b) return; const [k, arg] = b.dataset.do.split(':'); try { await DO[k](arg, b); } catch (x) { toast(problem(x)); }
  });
  document.addEventListener('input', e => {
    const t = e.target; if (t.closest('#edit')) { if (t.dataset.cap) { st.edit.files.find(f => f.id === t.dataset.cap).caption = C.clean(t.value, C.LIMITS.caption); } if (t.id !== 'files-in') touched(); if (['people', 'links'].includes(t.id) || t.id.startsWith('teams-')) termStatus(); return; }
    if (t.id === 'f-q') { st.filter.q = t.value; st.shown = 100; drawList(); }
    if (t.id === 'r-title') setRep({ title: t.value }); if (t.id === 'r-summary') setRep(st.rep.source === 'records' ? { summary: t.value, source: 'team' } : { summary: t.value }), $('#r-source').value = st.rep.source;
  });
  document.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset.termbox) { const w = t.closest('.term'); w.classList.toggle('on', t.checked); w.querySelector('.in').hidden = !t.checked; termStatus(); return; } if (t.dataset.check) { termStatus(); return; }
    if (t.dataset.ok) { st.edit.files.find(f => f.id === t.dataset.ok).ok = t.checked; return; } if (t.id === 'files-in') { addFiles(t.files); return; }
    if (t.id === 'f-type' || t.id === 'f-status' || t.id === 'f-group') { st.filter[t.id.slice(2)] = t.value; st.shown = 100; drawList(); return; }
    if (t.id === 'r-from' || t.id === 'r-to') setRep({ [t.id.slice(2)]: t.value }); if (t.id === 'r-group') setRep({ groupBy: t.value }); if (t.id === 'r-paper') setRep({ paper: t.value }); if (t.id === 'r-source') setRep({ source: t.value });
    if (t.id === 'r-details' || t.id === 'r-photos') setRep({ [t.id.slice(2)]: t.checked }); if (t.dataset.rtype) setRep({ types: $$('[data-rtype]').filter(x => x.checked).map(x => x.dataset.rtype) });
    if (t.dataset.map) { st.imp.map[t.dataset.map] = t.value === '' ? -1 : +t.value; drawImport(); $('#' + t.id).focus(); } if (t.id === 'm-order') { st.imp.order = t.value; drawImport(); $('#m-order').focus(); }
    if (t.id === 'csv' && t.files[0]) { try { readRows(await fileText(t.files[0])); $('#imp-e').textContent = ''; } catch (x) { st.imp = null; $('#imp-e').textContent = problem(x); } drawImport(); }
    if (t.id === 'restore' && t.files[0]) { const f = t.files[0]; $('#res-e').textContent = ''; try { await restore(f); } catch (x) { if ($('#res-e')) $('#res-e').textContent = problem(x); } if ($('#restore')) $('#restore').value = ''; }
  });
  document.addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target;
    if (f.id === 'edit') { const b = $('#save'); if (b.disabled) return; b.disabled = true; try { await saveEdit(); } catch (x) { toast(problem(x)); } finally { b.disabled = false; } }
    if (f.id === 'team') { const num = $('#t-number').value.trim().replace(/^#/, ''), bad = num && !/^\d{1,6}$/.test(num); $('#t-number-e').textContent = bad ? 'Use digits only' : ''; if (bad) { $('#t-number').focus(); return; } try { st.team = S.cleanTeam({ name: $('#t-name').value, number: num, season: $('#t-season').value }); await S.setMeta('team', st.team); toast('Team saved'); } catch (x) { toast(problem(x)); } }
    if (f.id === 'fb') { const text = C.clean($('#fb-text').value, 2000, true); $('#fb-e').textContent = text ? '' : 'Write a short note first'; if (!text) { $('#fb-text').focus(); return; } const r = f.querySelector('[name=rate]:checked'), l = fbAll(); l.unshift({ kind: $('#fb-kind').value, text, rate: r ? +r.value : 0, role: $('#fb-role').value, at: C.today(), v: CFG.version }); if (ls.set('cs-feedback', JSON.stringify(l.slice(0, 200)))) { render(); toast('Feedback saved. Copy or download it to send it.'); } else toast('This browser blocks storage. Copy your text and send it directly.'); }
  });
  for (const ev of ['dragover', 'drop', 'dragleave']) document.addEventListener(ev, e => { const has = e.dataTransfer && [...e.dataTransfer.types].includes('Files'); if (!has) return; const d = $('#drop'), inside = d && d.contains(e.target); if (ev !== 'dragleave') e.preventDefault(); if (d) d.classList.toggle('over', ev === 'dragover' && inside); if (ev === 'drop' && inside) addFiles(e.dataTransfer.files); });
  window.addEventListener('hashchange', () => route());
  window.addEventListener('beforeunload', e => { if (st.edit && st.edit.dirty) { e.preventDefault(); e.returnValue = ''; } });
  S.onExternal = async () => { await reload(); if (!['new', 'edit'].includes(st.view) && !st.imp && !(document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))) render(); };

  (async () => { try { await S.open(st.demo ? 'demo' : 'real'); await reload(); st.rep = Object.assign(repDefault(), await S.meta('report', {})); await route(true); } catch (e) { console.error(e); main.innerHTML = '<div class="empty"><h1>Countersign could not start</h1><p>' + esc(problem(e)) + '</p><p>Reload the page. If this keeps happening, try another browser.</p></div>'; } })();
})();
