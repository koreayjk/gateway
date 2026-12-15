// Live class schedules (Supabase). Loaded after live-academics.js.
//   office:  Schedules: a grade's common schedule (saving it enrolls or drops that grade's students)
//            and each student's own schedule (enrollments), with a class list that shows at a glance
//            whether a class fits or overlaps the schedule; class times are set in the class form.
//   parent:  Schedule: each child's week.
// Tables (migration 20261217000000): class_meetings (read with the class; office writes) and
// grade_classes (office only). Students and parents never change a schedule.
Object.assign(LIVE, { meet: [], gradeCls: [], sch: { mode: 'grade', grade: null, sid: null, hover: null, draft: null, q: '', all: false } });

async function liveLoadMeetings() {
  const sb = LIVE.sb;
  const [m, g] = await Promise.all([
    sb.from('class_meetings').select('id,class_id,weekday,starts_at,ends_at,room').order('weekday').order('starts_at'),
    liveIsAdmin() ? sb.from('grade_classes').select('grade,class_id') : null
  ]);
  if (!m.error && m.data) LIVE.meet = m.data;
  if (g && !g.error && g.data) LIVE.gradeCls = g.data;
}
const liveMeetings = cid => LIVE.meet.filter(m => m.class_id === cid).map(m => ({ weekday: m.weekday, start: m.starts_at.slice(0, 5), end: m.ends_at.slice(0, 5), room: m.room || '' }));
const liveSchClass = (c, kind = '') => ({ id: c.id, name: c.name, sub: liveTeacherName(c), meetings: liveMeetings(c.id), kind });
const liveStuClassIds = sid => LIVE.enroll.filter(e => e.student_id === sid).map(e => e.class_id);
const liveGradeSaved = g => LIVE.gradeCls.filter(x => x.grade === g).map(x => x.class_id);
const liveDivOf = g => g <= 5 ? 'lower' : g <= 8 ? 'middle' : 'upper';
// enrollment against a class's capacity
const liveSeats = cid => LIVE.enroll.filter(e => e.class_id === cid).length;
const liveFull = c => !!c.capacity && liveSeats(c.id) >= c.capacity;
const liveSeatsTxt = c => c.capacity ? t('cap.seats', { n: liveSeats(c.id), cap: c.capacity }) : t('live.cls.nStudents', { n: liveSeats(c.id) });
const liveActive = () => (LIVE.students.length ? LIVE.students : LIVE.kids).filter(s => !((LIVE.records || {})[s.id] || {}).withdrawn);

// ---------- parent: each child's week ----------
function liveSchParentView() {
  const kids = LIVE.kids;
  if (!kids.length) return `<div class="box"><div class="empty">${esc(t('live.acad.noKids'))}</div></div>`;
  return kids.map(s => {
    const cls = liveStuClassIds(s.id).map(id => LIVE.classes.find(c => c.id === id)).filter(Boolean);
    // the homeroom class's teacher, as in Academics; only parents get the Message link
    const hrc = cls.find(c => c.homeroom && c.teacher_id);
    const hr = hrc && { name: liveTeacherName(hrc), onclick: LIVE.profile.role === 'parent' ? `liveMsgTo('${s.id}','${hrc.teacher_id}')` : '' };
    return schKidBox(liveStuName(s), t('sch.sub', { grade: liveGrade(s.grade) }),
      cls.map(c => ({ ...liveSchClass(c), hr: !!c.homeroom, hrT: !!hrc && c.teacher_id === hrc.teacher_id })), hr);
  }).join('');
}

// ---------- a teacher's own week (teachers, and office staff who teach) ----------
function liveSchTeacherView() {
  return schTeacherBox(LIVE.profile.full_name, liveOwnClasses().map(c => ({ ...liveSchClass(c), sub: c.period ? t('live.cls.periodN', { n: c.period }) : '', n: liveSeats(c.id), hr: !!c.homeroom })));
}

// ---------- office: grade and student schedules ----------
function liveSchState() {
  const x = LIVE.sch, pool = liveActive();
  if (x.grade === null) x.grade = pool.length ? pool[0].grade : 9;
  if (x.mode === 'mine' && !liveOwnClasses().length) x.mode = 'grade';
  if (x.mode === 'student' && !pool.some(s => s.id === x.sid)) x.sid = (pool.find(s => s.grade === x.grade) || pool[0] || {}).id || null;
  return x;
}
// the class ids on the schedule being edited
function liveSchCurrent() {
  const x = liveSchState();
  if (x.mode === 'grade') return x.draft || liveGradeSaved(x.grade);
  return x.sid ? liveStuClassIds(x.sid) : [];
}
const liveSchCls = id => LIVE.classes.find(c => c.id === id);
function liveSchList(withHover = true) {
  const x = LIVE.sch, cur = liveSchCurrent(), list = cur.map(liveSchCls).filter(Boolean).map(c => liveSchClass(c));
  const h = withHover && x.hover && !cur.includes(x.hover) && liveSchCls(x.hover);
  if (h) { const c = liveSchClass(h); c.kind = schClashes(c, list).length ? 'clash' : 'preview'; list.push(c) }
  return schMark(list);
}
function liveSchGridHtml() {
  const x = LIVE.sch, s = x.mode === 'student' && liveStudent(x.sid);
  return schGrid(liveSchList(), x.mode === 'grade' ? t('sch.gradeTitle', { grade: liveGrade(x.grade) }) : t('sch.weekOf', { name: s ? liveStuName(s) : '' }));
}
// the preview needs the week beside the class list; stacked (narrow screens) it would move the list
function liveSchHover(id) {
  if (LIVE.sch.hover === id || (id && matchMedia('(max-width:1100px)').matches)) return;
  LIVE.sch.hover = id;
  const el = document.getElementById('schGrid'); if (el) el.innerHTML = liveSchGridHtml();
}
function liveSchOfficeView() {
  const x = liveSchState(), pool = liveActive();
  const tab = (k, l) => `<button class="${x.mode === k ? 'on' : ''}" aria-pressed="${x.mode === k}" onclick="liveSchMode('${k}')">${esc(t(l))}</button>`;
  const head = `<div class="kids off-tabs" role="group" aria-label="${esc(t('sch.tabs'))}">${tab('grade', 'sch.tab.grade')}${tab('student', 'sch.tab.student')}${liveOwnClasses().length ? tab('mine', 'sch.tab.mine') : ''}</div>`;
  if (x.mode === 'mine') return head + liveSchTeacherView();
  if (!LIVE.classes.length) return head + `<div class="box"><div class="empty">${esc(t('sch.noClasses'))}</div></div>`;
  const pick = x.mode === 'grade'
    ? `<div class="live-pick live-pick-one"><div><label for="schGrade">${esc(t('sch.grade'))}</label><select id="schGrade" onchange="liveSchGrade(+this.value)">${LIVE_GRADES.map(g => `<option value="${g}"${g === x.grade ? ' selected' : ''}>${esc(liveGrade(g))}</option>`).join('')}</select></div></div>`
    : `<div class="live-pick live-pick-one"><div><label for="schStu">${esc(t('sch.student'))}</label><select id="schStu" onchange="liveSchStudent(this.value)">${pool.map(s => `<option value="${s.id}"${s.id === x.sid ? ' selected' : ''}>${esc(liveStuName(s))} · ${esc(liveGrade(s.grade))}</option>`).join('')}</select></div></div>`;
  if (x.mode === 'student' && !x.sid) return head + `<div class="box"><div class="empty">${esc(t('live.acct.noStudents'))}</div></div>`;
  return head + pick + `<div class="sch-wrap">${liveSchMainBox()}${liveSchCatalog()}</div>`;
}
function liveSchMainBox() {
  const x = LIVE.sch, cur = liveSchCurrent(), list = liveSchList(false), clashes = list.filter(c => c.over).length;
  let title, sub, act = '', extra = '';
  if (x.mode === 'grade') {
    const saved = liveGradeSaved(x.grade), n = liveActive().filter(s => s.grade === x.grade).length;
    const dirty = !!x.draft && (x.draft.length !== saved.length || x.draft.some(id => !saved.includes(id)));
    title = t('sch.gradeTitle', { grade: liveGrade(x.grade) }); sub = t('sch.gradeSub', { n });
    act = `${dirty ? `<span class="tag">${esc(t('gb.unsaved'))}</span><button class="sbtn" onclick="liveSchDiscard()">${esc(t('sch.discard'))}</button>` : ''}<button class="sbtn pri" onclick="liveSchApply()"${dirty ? '' : ' disabled'}>${esc(t('sch.apply', { n }))}</button>`;
  } else {
    const s = liveStudent(x.sid), base = liveGradeSaved(s.grade);
    const extraIds = cur.filter(id => !base.includes(id)), missing = base.filter(id => !cur.includes(id));
    title = liveStuName(s); sub = t('sch.stuSub', { grade: liveGrade(s.grade) });
    if (base.length && missing.length) act = `<button class="sbtn" onclick="liveSchFill()">${esc(t('sch.fill', { n: missing.length }))}</button>`;
    if (base.length && (extraIds.length || missing.length)) extra = `<p class="sch-diff">${extraIds.length ? `<span>${esc(t('sch.diffPlus', { names: extraIds.map(id => (liveSchCls(id) || {}).name).join(', ') }))}</span>` : ''}${missing.length ? `<span>${esc(t('sch.diffMinus', { names: missing.map(id => (liveSchCls(id) || {}).name).join(', ') }))}</span>` : ''}</p>`;
    else if (!base.length) extra = `<p class="sch-diff">${esc(t('sch.noGradeSchedule', { grade: liveGrade(s.grade) }))}</p>`;
  }
  return `<div class="box sch-main"><div class="boxh"><div><h2>${esc(title)}</h2><div class="sub">${esc(sub)} · ${esc(t('sch.nClasses', { n: cur.length }))}${clashes ? ` · <span class="sch-bad">${esc(t('sch.nClashes', { n: clashes }))}</span>` : ''}</div></div><div class="gbact">${act}</div></div>
${extra}<div id="schGrid">${liveSchGridHtml()}</div></div>`;
}
// every class with whether it fits the schedule being edited
function liveSchCatalog() {
  const x = LIVE.sch, cur = liveSchCurrent(), list = cur.map(liveSchCls).filter(Boolean).map(c => liveSchClass(c));
  const grade = x.mode === 'grade' ? x.grade : (liveStudent(x.sid) || {}).grade, div = liveDivOf(grade), q = x.q.trim().toLowerCase();
  const classes = LIVE.classes.filter(c => (x.all || c.division === div || cur.includes(c.id)) && (!q || (c.name + ' ' + liveTeacherName(c)).toLowerCase().includes(q)))
    .sort((a, b) => cur.includes(b.id) - cur.includes(a.id) || a.name.localeCompare(b.name));
  const row = c => {
    const on = cur.includes(c.id), sc = liveSchClass(c), cl = schClashes(sc, list), n = liveSeats(c.id);
    // a grade's schedule: how many it would hold once this grade's students are added
    const after = x.mode === 'grade' ? n + liveActive().filter(s => s.grade === x.grade && !liveStuClassIds(s.id).includes(c.id)).length : null;
    const full = c.capacity && (after !== null ? after > c.capacity : !on && n >= c.capacity);
    const seats = `<span class="sch-seat${full ? ' full' : ''}">${esc(c.capacity ? t('cap.seats', { n, cap: c.capacity }) : t('live.cls.nStudents', { n }))}${after !== null && after !== n ? ' ' + esc(t('cap.after', { n: after })) : ''}${full ? ' · ' + esc(t('cap.full')) : ''}</span>`;
    const st = !sc.meetings.length ? 'notime' : cl.length ? 'clash' : on ? 'on' : 'fits';
    const why = st === 'clash' ? t(on ? 'sch.st.overlaps' : 'sch.st.clash', { name: cl[0].c.name, when: `${schDay(cl[0].m.weekday)} ${schTime(cl[0].m.start)}` }) : t('sch.st.' + st);
    return `<li class="sch-c st-${st}${on ? ' on' : ''}" onmouseenter="liveSchHover('${c.id}')" onmouseleave="liveSchHover(null)" onfocusin="liveSchHover('${c.id}')" onfocusout="liveSchHover(null)">
<div><b>${esc(c.name)}${c.homeroom ? schHrClassTag() : ''}</b><small>${esc([liveTeacherName(c), sc.meetings.length ? schWhen(sc.meetings) : '', schRooms(sc.meetings)].filter(Boolean).join(' · '))}</small><span class="sch-st"><i aria-hidden="true"></i>${esc(why)}</span>${seats}</div>
<button class="sbtn${on ? '' : ' pri'}" onclick="liveSchToggle('${c.id}')" aria-label="${esc(t(on ? 'sch.removeA' : 'sch.addA', { name: c.name }))}">${esc(t(on ? 'sch.remove' : 'sch.add'))}</button></li>`;
  };
  return `<div class="box sch-cat"><h2>${esc(t('sch.catTitle'))}</h2><div class="sub">${esc(t('sch.catSub'))}</div>
<div class="sch-filter"><label class="sr" for="schQ">${esc(t('sch.search'))}</label><input id="schQ" type="search" placeholder="${esc(t('sch.search'))}" value="${esc(x.q)}" oninput="liveSchSearch(this.value)">
<label class="chk"><input type="checkbox"${x.all ? ' checked' : ''} onchange="LIVE.sch.all=this.checked;render()"> ${esc(t('sch.allDivs'))}</label></div>
<ul class="sch-list">${classes.map(row).join('') || `<li class="empty">${esc(t('sch.noMatch'))}</li>`}</ul></div>`;
}
function liveSchSearch(v) {
  LIVE.sch.q = v; render();
  const i = document.getElementById('schQ'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length) }
}
function liveSchLeave() { return !LIVE.sch.draft || confirm(t('sch.discardQ')) }
function liveSchMode(m) { if (!liveSchLeave()) return; Object.assign(LIVE.sch, { mode: m, draft: null, hover: null }); render() }
function liveSchGrade(g) { if (!liveSchLeave()) return render(); Object.assign(LIVE.sch, { grade: g, draft: null, hover: null }); render() }
function liveSchStudent(id) { Object.assign(LIVE.sch, { sid: id, hover: null }); render() }
function liveSchDiscard() { LIVE.sch.draft = null; render() }
function liveSchToggle(id) {
  const x = LIVE.sch, cur = liveSchCurrent(), on = cur.includes(id), c = liveSchCls(id);
  if (!on) {
    const cl = schClashes(liveSchClass(c), cur.map(liveSchCls).filter(Boolean).map(k => liveSchClass(k)));
    if (cl.length && !confirm(t('sch.confirmClash', { name: c.name, other: cl.map(k => k.c.name).join(', ') }))) return;
    if (x.mode === 'student' && liveFull(c) && !confirm(t('cap.fullQ', { name: c.name, n: liveSeats(c.id), cap: c.capacity }))) return;
  }
  x.hover = null;
  if (x.mode === 'grade') { x.draft = on ? cur.filter(k => k !== id) : [...cur, id]; return render() }
  const s = liveStudent(x.sid);
  liveRun(async () => {
    const q = LIVE.sb.from('enrollments');
    const { error } = await (on ? q.delete().eq('student_id', s.id).eq('class_id', id) : q.insert({ student_id: s.id, class_id: id }));
    if (error) return toast(t('live.saveFailed'));
    await liveLoadSchool(); render(); toast(t(on ? 'sch.removed' : 'sch.added', { name: c.name, student: liveStuName(s) }));
  });
}
// a student's schedule: add the grade's classes they don't have yet (skipping time clashes)
function liveSchFill() {
  const s = liveStudent(LIVE.sch.sid), cur = liveStuClassIds(s.id);
  const plan = liveSchPlan(s, liveGradeSaved(s.grade).filter(id => !cur.includes(id)), []);
  liveSchWrite(plan, [], () => toast(t('sch.filled', { n: plan.add.length }) + (plan.skipped.length ? ' ' + t('sch.skipped', { list: plan.skipped.join('; ') }) : '')));
}
// which enrollments to add for one student: a class that overlaps one they keep is skipped
function liveSchPlan(s, add, drop) {
  const keep = liveStuClassIds(s.id).filter(id => !drop.includes(id)), out = { add: [], drop: [], skipped: [] };
  const sched = keep.map(liveSchCls).filter(Boolean).map(c => liveSchClass(c));
  add.filter(id => !keep.includes(id)).forEach(id => {
    const c = liveSchClass(liveSchCls(id)), cl = schClashes(c, sched);
    if (cl.length) out.skipped.push(`${liveStuName(s)}: ${c.name} × ${cl[0].c.name}`);
    else { out.add.push({ student_id: s.id, class_id: id }); sched.push(c) }
  });
  drop.forEach(id => { if (liveStuClassIds(s.id).includes(id)) out.drop.push({ student_id: s.id, class_id: id }) });
  return out;
}
function liveSchWrite(plan, gradeRows, done) {
  liveRun(async () => {
    const sb = LIVE.sb;
    if (plan.add.length) { const r = await sb.from('enrollments').upsert(plan.add, { onConflict: 'student_id,class_id', ignoreDuplicates: true }); if (r.error) return toast(t('live.saveFailed')) }
    for (const cid of [...new Set(plan.drop.map(d => d.class_id))]) {
      const r = await sb.from('enrollments').delete().eq('class_id', cid).in('student_id', plan.drop.filter(d => d.class_id === cid).map(d => d.student_id));
      if (r.error) return toast(t('live.saveFailed'));
    }
    if (gradeRows) for (const step of gradeRows) { const r = await step(sb); if (r.error) return toast(t('live.saveFailed')) }
    LIVE.sch.draft = null;
    await Promise.all([liveLoadSchool(), liveLoadMeetings()]); render(); done();
  });
}
// a grade's common schedule: save it and enroll (or drop) every active student of that grade
function liveSchApply() {
  const x = LIVE.sch, saved = liveGradeSaved(x.grade), next = x.draft || saved;
  const add = next.filter(id => !saved.includes(id)), drop = saved.filter(id => !next.includes(id));
  const kids = liveActive().filter(s => s.grade === x.grade);
  const plan = { add: [], drop: [], skipped: [] };
  kids.forEach(s => { const p = liveSchPlan(s, add, drop); plan.add.push(...p.add); plan.drop.push(...p.drop); plan.skipped.push(...p.skipped) });
  // classes that would go over their capacity
  const over = add.map(liveSchCls).filter(c => c && c.capacity).map(c => ({ c, n: liveSeats(c.id) + plan.add.filter(a => a.class_id === c.id).length })).filter(o => o.n > o.c.capacity);
  const warn = over.length ? '\n\n' + t('cap.overList', { list: over.map(o => `${o.c.name} ${o.n}/${o.c.capacity}`).join(', ') }) : '';
  if (!confirm(t('sch.applyQ', { grade: liveGrade(x.grade), n: kids.length, add: add.length, drop: drop.length }) + warn)) return;
  const g = x.grade, steps = [];
  if (add.length) steps.push(sb => sb.from('grade_classes').insert(add.map(class_id => ({ grade: g, class_id }))));
  if (drop.length) steps.push(sb => sb.from('grade_classes').delete().eq('grade', g).in('class_id', drop));
  liveSchWrite(plan, steps, () => toast(t('sch.applied', { grade: liveGrade(g), n: kids.length }) + (plan.skipped.length ? ' ' + t('sch.skipped', { list: plan.skipped.join('; ') }) : '')));
}

// ---------- class roster with an attendance sheet for a month (office; printed in English) ----------
// One row per enrolled student with the basic record (grade, student ID, date of birth, guardians and
// their phone), and a column for every day of the month the class meets, leaving out the days off on
// the school calendar. Health notes are not printed.
function liveRosterMonths() {
  const d = today(), y = +d.slice(0, 4), m = +d.slice(5, 7), fy = m >= 8 ? y : y - 1;
  return Array.from({ length: 12 }, (_, i) => { const mm = (7 + i) % 12 + 1, yy = mm >= 8 ? fy : fy + 1; return `${yy}-${String(mm).padStart(2, '0')}` });
}
// the class's dates in a month: its meeting weekdays (Mon–Fri when it has no times), minus days off
function liveRosterDays(cid, month) {
  const wd = [...new Set(liveMeetings(cid).map(m => m.weekday))], days = wd.length ? wd : SCH_DAYS;
  const off = new Set();
  (S.events || []).filter(e => e.kind === 'off').forEach(e => {
    for (let d = new Date(e.date.slice(0, 10) + 'T12:00'), end = new Date((e.until || e.date).slice(0, 10) + 'T12:00'); d <= end; d.setDate(d.getDate() + 1)) off.add(localISO(d).slice(0, 10));
  });
  const out = [], skipped = [], d = new Date(month + '-01T12:00');
  for (; localISO(d).slice(0, 7) === month; d.setDate(d.getDate() + 1)) {
    const iso = localISO(d).slice(0, 10);
    if (!days.includes(d.getDay())) continue;
    (off.has(iso) ? skipped : out).push(iso);
  }
  return { out, skipped };
}
function liveRoster(cid, month) {
  const c = liveSchCls(cid); if (!c) return;
  month = month || today().slice(0, 7);
  const en = (iso, o) => new Date(iso + 'T12:00').toLocaleDateString('en-US', o);
  const kids = liveClassStudents(cid), meets = liveMeetings(cid), { out, skipped } = liveRosterDays(cid, month);
  const gradeEn = g => g === -1 ? 'Pre-K' : g === 0 ? 'K' : String(g);
  const guardians = s => ({ names: (LIVE.accts || []).filter(a => a.role === 'parent' && (a.students || []).includes(s.id)).map(a => a.full_name).join(', '), phone: ((LIVE.records || {})[s.id] || {}).phone || '' });
  const when = meets.length ? (() => { const g = new Map(); meets.forEach(m => { const k = m.start + '-' + m.end; if (!g.has(k)) g.set(k, { m, d: [] }); g.get(k).d.push(m.weekday) });
    return [...g.values()].map(x => `${x.d.map(d => en(`2026-01-0${4 + d}`, { weekday: 'short' })).join(', ')} ${fmtEnTime(x.m.start)}–${fmtEnTime(x.m.end)}`).join(' · ') })() : '';
  const rooms = schRooms(meets), term = liveTerm(month + '-15');
  // a heavier rule where a new week starts
  const cols = out.map((iso, i) => { const wk = i && new Date(iso + 'T12:00').getDay() <= new Date(out[i - 1] + 'T12:00').getDay();
    return `<th class="rd${wk ? ' wk' : ''}" scope="col"><small>${esc(en(iso, { weekday: 'narrow' }))}</small>${+iso.slice(8)}</th>` }).join('');
  const blank = out.map((iso, i) => `<td class="rd${i && new Date(iso + 'T12:00').getDay() <= new Date(out[i - 1] + 'T12:00').getDay() ? ' wk' : ''}"></td>`).join('') + '<td class="tot"></td><td class="tot"></td>';
  const guard = s => { const g = guardians(s); return g.names || g.phone ? `${esc(g.names)}${g.phone ? `<small>${esc(g.phone)}</small>` : ''}` : '' };
  const rows = kids.map((s, i) => `<tr><td class="num">${i + 1}</td><th scope="row" class="nm">${esc(s.last_name)}, ${esc(s.first_name)}</th><td class="c">${esc(gradeEn(s.grade))}</td><td>${esc(s.student_code || '')}</td><td>${esc(s.dob ? en(s.dob, { year: 'numeric', month: '2-digit', day: '2-digit' }) : '')}</td><td class="gd">${guard(s)}</td>${blank}</tr>`).join('')
    + [1, 2].map(i => `<tr class="extra"><td class="num">${kids.length + i}</td><td></td><td></td><td></td><td></td><td></td>${blank}</tr>`).join('');
  const seats = c.capacity ? `${kids.length} of ${c.capacity}` : String(kids.length);
  const monthEn = en(month + '-15', { month: 'long', year: 'numeric' });
  document.getElementById('doc').innerHTML = `<div class="doc-actions"><label class="sr" for="rosterMonth">${esc(t('roster.month'))}</label><select id="rosterMonth" onchange="liveRoster('${cid}', this.value)">${liveRosterMonths().map(m => `<option value="${m}"${m === month ? ' selected' : ''}>${esc(new Intl.DateTimeFormat(I18N.LANGS[I18N.lang].locale, { year: 'numeric', month: 'long' }).format(new Date(m + '-15T12:00')))}</option>`).join('')}</select>
<button onclick="closeModal()">${esc(t('docm.close'))}</button><button class="pri" onclick="window.print()">${esc(t('docm.print'))}</button></div>
<style>@page{size:letter landscape;margin:9mm 10mm}</style><div lang="en" class="fdoc roster">${fdHead({ office: 'Attendance Register', title: 'Class Roster', sub: monthEn,
    meta: [['Class', c.name], ['Teacher', liveTeacherName(c) || '—'], ['Meets', when || 'No set time'], ['Room', rooms || '—'], ['Term', term], ['Enrolled', seats]] })}
<div class="tbl-wrap" tabindex="0" role="region" aria-label="Roster"><table class="roster-t"><thead><tr><th class="num" scope="col">#</th><th scope="col">Student</th><th scope="col" class="c">Gr.</th><th scope="col">Student ID</th><th scope="col">Birth date</th><th scope="col">Guardian · phone</th>${cols}<th class="tot" scope="col" title="Absences">A</th><th class="tot" scope="col" title="Tardies">T</th></tr></thead><tbody>${rows}</tbody></table></div>
<div class="roster-b"><p class="roster-key"><b>Key</b><span><i>P</i>Present</span><span><i>A</i>Absent</span><span><i>T</i>Tardy</span><span><i>E</i>Excused</span>${skipped.length ? `<span class="ns">No school (school calendar): ${esc(skipped.map(d => en(d, { month: 'short', day: 'numeric' })).join(', '))}</span>` : ''}${out.length ? '' : '<span class="ns">The class has no meeting days this month.</span>'}</p>
<div class="roster-sign"><span>Teacher signature</span><span>Date</span><span>Reviewed by (office)</span><span>Date</span></div></div>
${fdFoot('Confidential student information — for school use only.', `${c.name} · ${monthEn} · printed ${en(today(), { year: 'numeric', month: 'long', day: 'numeric' })}`)}</div>`;
  openModal();
}
const fmtEnTime = hm => new Date('2026-01-05T' + hm + ':00').toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
