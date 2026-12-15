// Weekly class timetables, shared by the demo and the live portal (live-schedule.js).
// A meeting is { weekday: 1-5 (Mon-Fri), start: 'HH:MM', end: 'HH:MM', room }.
// A class on a timetable is { id, name, sub, meetings, kind }: kind '' is a scheduled class,
// 'preview' a class being considered that fits, 'clash' one that overlaps another class.
const SCH_DAYS = [1, 2, 3, 4, 5];
const schMin = hm => { const [h, m] = hm.split(':'); return +h * 60 + +m };
const schTime = hm => fmt.time('2026-01-05T' + hm.slice(0, 5));
// 2026-01-05 is a Monday
const schDay = (d, weekday = 'short') => new Intl.DateTimeFormat(I18N.LANGS[I18N.lang].locale, { weekday }).format(new Date(2026, 0, 4 + d));
const schOverlap = (a, b) => a.weekday === b.weekday && schMin(a.start) < schMin(b.end) && schMin(b.start) < schMin(a.end);
// the classes in `list` that `cand` overlaps, each with the first meeting where they meet
function schClashes(cand, list) {
  return list.filter(c => c.id !== cand.id).map(c => {
    for (const m of cand.meetings) { const o = c.meetings.find(x => schOverlap(m, x)); if (o) return { c, m: o } }
    return null;
  }).filter(Boolean);
}
// "Mon, Wed, Fri 9:00 AM–9:50 AM · Tue 10:00 AM–11:20 AM"
function schWhen(meetings) {
  const g = new Map();
  [...meetings].sort((a, b) => a.weekday - b.weekday).forEach(m => { const k = m.start + '-' + m.end; if (!g.has(k)) g.set(k, { m, days: [] }); g.get(k).days.push(m.weekday) });
  return [...g.values()].sort((a, b) => schMin(a.m.start) - schMin(b.m.start)).map(x => `${x.days.map(d => schDay(d)).join(', ')} ${schTime(x.m.start)}–${schTime(x.m.end)}`).join(' · ');
}
const schRooms = meetings => [...new Set(meetings.map(m => m.room).filter(Boolean))].join(', ');
// scheduled classes that overlap each other (`over`) are outlined in red
function schMark(list) {
  return list.map(c => ({ ...c, over: !c.kind && schClashes(c, list.filter(x => !x.kind)).length > 0 }));
}

// The week as five day columns on a shared time axis (a list per day on phones).
function schGrid(list, label) {
  const timed = list.filter(c => c.meetings.length), all = timed.flatMap(c => c.meetings);
  let lo = 8 * 60, hi = 15 * 60 + 15;
  all.forEach(m => { lo = Math.min(lo, schMin(m.start)); hi = Math.max(hi, schMin(m.end)) });
  lo = Math.floor(lo / 60) * 60; hi = Math.ceil(hi / 60) * 60;
  const pct = v => ((v - lo) / (hi - lo) * 100).toFixed(3) + '%';
  const hours = []; for (let h = lo; h < hi; h += 60) hours.push(h);
  const axis = `<div class="tt-axis" aria-hidden="true">${hours.map(h => `<span style="top:${pct(h)}">${esc(schTime(String(h / 60).padStart(2, '0') + ':00'))}</span>`).join('')}</div>`;
  // a scheduled class's meeting that a class being considered runs into
  const hit = (c, m) => timed.some(o => (o.kind === 'clash' || o.over) && o.id !== c.id && o.meetings.some(x => schOverlap(m, x)));
  const cols = SCH_DAYS.map(d => {
    const items = timed.flatMap(c => c.meetings.filter(m => m.weekday === d).map(m => ({ c, m }))).sort((a, b) => schMin(a.m.start) - schMin(b.m.start) || (a.c.kind ? 1 : -1));
    return `<section class="tt-col" data-d="${d}" aria-label="${esc(schDay(d, 'long'))}"><h3>${esc(schDay(d))}</h3><ul style="--rows:${hours.length}">${hours.map(h => `<li class="tt-line" aria-hidden="true" style="top:${pct(h)}"></li>`).join('')}
${items.map(({ c, m }) => `<li class="tt-b${c.kind ? ' k-' + c.kind : ''}${!c.kind && hit(c, m) ? ' hit' : ''}" style="top:${pct(schMin(m.start))};height:${pct(lo + schMin(m.end) - schMin(m.start))}"><b>${esc(c.name)}</b><small>${esc(schTime(m.start))}–${esc(schTime(m.end))}${m.room ? ' · ' + esc(m.room) : ''}</small>${c.kind === 'clash' ? `<em>${esc(t('sch.clash'))}</em>` : c.kind === 'preview' ? `<em>${esc(t('sch.preview'))}</em>` : ''}</li>`).join('')}
${items.length ? '' : `<li class="tt-none">${esc(t('sch.noClassDay'))}</li>`}</ul></section>`;
  }).join('');
  const untimed = list.filter(c => !c.meetings.length && c.kind !== 'preview' && c.kind !== 'clash');
  const day = schToday();
  const pick = `<div class="tt-pick" role="group" aria-label="${esc(t('sch.pickDay'))}">${SCH_DAYS.map(d => `<button type="button" aria-pressed="${d === day}" onclick="schPickDay(${d})">${esc(schDay(d))}</button>`).join('')}</div>`;
  return `<div class="tt" data-day="${day}" role="group" aria-label="${esc(label)}">${pick}${axis}<div class="tt-days">${cols}</div></div>`
    + (untimed.length ? `<p class="tt-untimed">${esc(t('sch.untimed', { names: untimed.map(c => c.name).join(', ') }))}</p>` : '');
}
// phones show one day at a time: today on a school day, else the day picked last (Monday at first)
let SCH_DAY = null;
const schToday = () => { const g = new Date().getDay(); return SCH_DAY || (g >= 1 && g <= 5 ? g : 1) };
function schPickDay(d) {
  SCH_DAY = d;
  document.querySelectorAll('.tt').forEach(el => { el.dataset.day = d; el.querySelectorAll('.tt-pick button').forEach((b, i) => b.setAttribute('aria-pressed', String(i + 1 === d))) });
}
// a child's week and the list of classes under it (parents: demo and live);
// `hr` = { name, onclick } names the homeroom teacher, whose classes (c.hrT) are tagged
const schHrTag = () => ` <span class="tag gold">${esc(t('msg.homeroom'))}</span>`;
const schHrClassTag = () => ` <span class="tag gold">${esc(t('live.cls.homeroomTag'))}</span>`;
function schKidBox(name, sub, list, hr) {
  const rows = list.slice().sort((a, b) => (b.hr ? 1 : 0) - (a.hr ? 1 : 0) || a.name.localeCompare(b.name));
  return `<div class="box sch-kid"><h2>${esc(name)}</h2><div class="sub">${esc(sub)}</div>${hr ? hrLine(hr.name, hr.onclick) : ''}
${rows.length ? schGrid(schMark(rows), t('sch.weekOf', { name })) + `<div class="tbl-wrap"><table class="sch-t"><tr><th>${esc(t('th.course'))}</th><th>${esc(t('th.teacher'))}</th><th>${esc(t('sch.th.when'))}</th><th>${esc(t('sch.th.room'))}</th></tr>
${rows.map(c => `<tr><td><b>${esc(c.name)}</b></td><td>${esc(c.sub || '—')}${c.hrT ? schHrTag() : ''}</td><td>${esc(c.meetings.length ? schWhen(c.meetings) : t('sch.noTime'))}</td><td>${esc(schRooms(c.meetings) || '—')}</td></tr>`).join('')}</table></div>`
    : `<div class="empty">${esc(t('sch.empty'))}</div>`}
<p class="fin-note">${esc(t('sch.parentNote'))}</p></div>`;
}

// a teacher's own week: their classes, with rooms and how many students each has
function schTeacherBox(name, list) {
  const rows = list.slice().sort((a, b) => (a.meetings.length ? Math.min(...a.meetings.map(m => schMin(m.start))) : 1e4) - (b.meetings.length ? Math.min(...b.meetings.map(m => schMin(m.start))) : 1e4) || a.name.localeCompare(b.name));
  const mins = rows.reduce((a, c) => a + c.meetings.reduce((x, m) => x + schMin(m.end) - schMin(m.start), 0), 0);
  const hours = Math.round(mins / 6) / 10;
  return `<div class="box sch-kid sch-teacher"><h2>${esc(t('sch.t.title'))}</h2><div class="sub">${esc(name)} · ${esc(t('sch.t.sub', { n: rows.length, h: hours.toLocaleString(I18N.LANGS[I18N.lang].locale) }))}</div>
${rows.length ? schGrid(schMark(rows), t('sch.weekOf', { name })) + `<div class="tbl-wrap"><table class="sch-t"><tr><th>${esc(t('th.course'))}</th><th>${esc(t('sch.th.when'))}</th><th>${esc(t('sch.th.room'))}</th><th class="num">${esc(t('sch.th.students'))}</th></tr>
${rows.map(c => `<tr><td><b>${esc(c.name)}</b>${c.hr ? schHrClassTag() : ''}${c.sub ? `<small>${esc(c.sub)}</small>` : ''}</td><td>${esc(c.meetings.length ? schWhen(c.meetings) : t('sch.noTime'))}</td><td>${esc(schRooms(c.meetings) || '—')}</td><td class="num">${c.n ?? '—'}</td></tr>`).join('')}</table></div>`
    : `<div class="empty">${esc(t('sch.t.empty'))}</div>`}
<p class="fin-note">${esc(t('sch.t.note'))}</p></div>`;
}

// ---------- demo data: the two demo children's weeks ----------
const schM = (days, start, end, room) => days.map(weekday => ({ weekday, start, end, room }));
const SCH_DEMO = {
  grace: [
    ['Homeroom 10', 'Mrs. Taylor', schM([1, 2, 3, 4, 5], '08:00', '08:25', '201')],
    ['Algebra II', 'Mr. Collins', schM([1, 2, 3, 4, 5], '08:30', '09:20', '105')],
    ['English II (Honors)', 'Mrs. Taylor', schM([1, 2, 3, 4, 5], '09:25', '10:15', '201')],
    ['Biology', 'Dr. Reyes', [...schM([1, 3, 5], '10:20', '11:10', 'Lab'), ...schM([2, 4], '10:20', '11:50', 'Lab')]],
    ['World History', 'Mr. Bennett', schM([1, 2, 3, 4, 5], '12:30', '13:20', '204')],
    ['Bible: Life of Christ', 'Pastor Hale', schM([1, 2, 3, 4, 5], '13:25', '14:15', 'Chapel')],
    ['Spanish II', 'Sra. Morales', schM([1, 3, 5], '14:20', '15:10', '110')]
  ],
  joshua: [
    ['Reading & Language Arts', 'Mrs. Allen', schM([1, 2, 3, 4, 5], '08:30', '10:00', '12')],
    ['Mathematics', 'Mrs. Allen', schM([1, 2, 3, 4, 5], '10:10', '11:10', '12')],
    ['Science', 'Mrs. Allen', schM([1, 3, 5], '12:30', '13:20', '12')],
    ['Social Studies', 'Mrs. Allen', schM([2, 4], '12:30', '13:20', '12')],
    ['Bible', 'Mrs. Allen', schM([1, 2, 3, 4, 5], '13:25', '14:00', '12')],
    ['Spanish', 'Sra. Morales', schM([2, 4], '14:10', '14:50', '110')]
  ]
};
// Mrs. Taylor (the demo teacher): English II (Honors) is period 2, the class in her gradebook
const SCH_TEACHER_DEMO = [
  ['Homeroom 10', 'Grade 10', schM([1, 2, 3, 4, 5], '08:00', '08:25', '201'), 3],
  ['English I', 'Grade 9', schM([1, 2, 3, 4, 5], '08:30', '09:20', '201'), 14],
  ['English II (Honors)', 'Grade 10', schM([1, 2, 3, 4, 5], '09:25', '10:15', '201'), 5],
  ['English III', 'Grade 11', schM([1, 2, 3, 4, 5], '10:20', '11:10', '201'), 12],
  ['Writing Lab', 'Grades 9–12', schM([2, 4], '12:30', '13:20', 'Library'), 8],
  ['English IV', 'Grade 12', schM([1, 3, 5], '13:25', '14:15', '201'), 9]
];
function schTeacherDemoView() {
  return schTeacherBox('Mrs. Sarah Taylor', SCH_TEACHER_DEMO.map(([name, sub, meetings, n], i) => ({ id: 't' + i, name, sub, meetings, n, kind: '', hr: name.startsWith('Homeroom') })));
}
function schDemoView() {
  const c = kid(), hr = c.homeroom;
  const list = (SCH_DEMO[c.key] || []).map(([name, sub, meetings], i) => ({ id: c.key + i, name, sub, meetings, kind: '', hr: name.startsWith('Homeroom'), hrT: !!hr && sub === hr.short }));
  return kidBar() + schKidBox(c.name, t('sch.sub', { grade: gradeTxt(c) }), list, hr && { name: hr.name, onclick: `S.thread=${hr.thread};go('msg')` });
}
