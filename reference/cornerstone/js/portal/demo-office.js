// Demo office: Classes, Schedules, Gradebook and Attendance for the demo admin, using the live
// portal's own views (live-academics.js, live-schedule.js) on an in-memory stand-in for the
// Supabase client. Nothing leaves the browser; a reload starts over. Loaded after live-schedule.js.
// The students are the demo office roster (S.fin.students); teachers, classes, times, grades and
// attendance below are fictional (the same teachers as the parent demo's schedule).
const DEMO_OFFICE_ID = 'demo-office';

// ---------- a small in-memory Supabase client: the query-builder calls the live modules make ----------
function demoSb(tables) {
  const keyOf = (row, cols) => cols.map(c => String(row[c])).join('\u0001');
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2));
  class Q {
    constructor(name) { this.name = name; this.op = 'select'; this.filters = []; this.orders = []; this.max = null }
    get rows() { return tables[this.name] || (tables[this.name] = []) }
    select() { return this }
    insert(rows) { this.op = 'insert'; this.payload = [].concat(rows); return this }
    upsert(rows, o = {}) { this.op = 'upsert'; this.payload = [].concat(rows); this.conflict = (o.onConflict || 'id').split(','); this.ignore = !!o.ignoreDuplicates; return this }
    update(v) { this.op = 'update'; this.payload = v; return this }
    delete() { this.op = 'delete'; return this }
    eq(c, v) { this.filters.push(r => r[c] === v); return this }
    neq(c, v) { this.filters.push(r => r[c] !== v); return this }
    in(c, v) { this.filters.push(r => v.includes(r[c])); return this }
    gte(c, v) { this.filters.push(r => r[c] >= v); return this }
    lte(c, v) { this.filters.push(r => r[c] <= v); return this }
    is(c, v) { this.filters.push(r => (r[c] ?? null) === v); return this }
    order(c, o = {}) { this.orders.push([c, o.ascending === false ? -1 : 1]); return this }
    limit(n) { this.max = n; return this }
    match(r) { return this.filters.every(f => f(r)) }
    run() {
      const t = this.rows;
      if (this.op === 'select') {
        let out = t.filter(r => this.match(r)).map(r => ({ ...r }));
        if (this.orders.length) out.sort((a, b) => { for (const [c, d] of this.orders) { if (a[c] < b[c]) return -d; if (a[c] > b[c]) return d } return 0 });
        return this.max ? out.slice(0, this.max) : out;
      }
      if (this.op === 'insert') { this.payload.forEach(r => t.push({ id: uid(), ...r })); return null }
      if (this.op === 'upsert') {
        this.payload.forEach(r => {
          const i = t.findIndex(x => keyOf(x, this.conflict) === keyOf(r, this.conflict));
          if (i < 0) t.push({ id: uid(), ...r }); else if (!this.ignore) t[i] = { ...t[i], ...r };
        });
        return null;
      }
      if (this.op === 'update') { t.forEach(r => { if (this.match(r)) Object.assign(r, this.payload) }); return null }
      // delete; a class takes its enrollments, times, grade schedules and grades with it (ON DELETE CASCADE)
      const gone = t.filter(r => this.match(r));
      tables[this.name] = t.filter(r => !this.match(r));
      if (this.name === 'classes') {
        const ids = gone.map(r => r.id);
        ['enrollments', 'class_meetings', 'grade_classes', 'grades'].forEach(k => { tables[k] = (tables[k] || []).filter(r => !ids.includes(r.class_id)) });
      }
      return null;
    }
    then(ok, bad) {
      let res;
      try { res = { data: this.run(), error: null } } catch (e) { res = { data: null, error: { message: String(e) } } }
      return Promise.resolve(res).then(ok, bad);
    }
  }
  return { from: name => new Q(name) };
}

// ---------- fictional school data ----------
const DEMO_STAFF = [['t-collins', 'Mr. Collins'], ['t-taylor', 'Mrs. Sarah Taylor'], ['t-reyes', 'Dr. Reyes'], ['t-bennett', 'Mr. Bennett'], ['t-hale', 'Pastor Hale'], ['t-morales', 'Sra. Morales'], ['t-allen', 'Mrs. Allen'], ['t-brooks', 'Ms. Brooks']];
const DM = (days, s, e, room) => days.map(weekday => ({ weekday, starts_at: s + ':00', ends_at: e + ':00', room }));
const MTWRF = [1, 2, 3, 4, 5], MWF = [1, 3, 5], TR = [2, 4];
// [id, name, division, period, teacher, capacity, homeroom, meetings, students]
const DEMO_CLASSES = [
  ['c-alg2', 'Algebra II', 'upper', 1, 't-collins', 16, false, DM(MTWRF, '08:30', '09:20', '105'), ['S101', 'S107', 'S109']],
  ['c-eng2', 'English II (Honors)', 'upper', 2, 't-taylor', 15, false, DM(MTWRF, '09:25', '10:15', '201'), ['S101', 'S107', 'S109']],
  ['c-bio', 'Biology', 'upper', 3, 't-reyes', 16, false, [...DM(MWF, '10:20', '11:10', 'Lab'), ...DM(TR, '10:20', '11:50', 'Lab')], ['S101', 'S107', 'S109']],
  ['c-whist', 'World History', 'upper', 4, 't-bennett', null, false, DM(MTWRF, '12:30', '13:20', '204'), ['S101', 'S107']],
  ['c-bible', 'Bible: Life of Christ', 'upper', 5, 't-hale', null, false, DM(MTWRF, '13:25', '14:15', 'Chapel'), ['S101', 'S107', 'S109', 'S106']],
  ['c-span2', 'Spanish II', 'upper', 6, 't-morales', 12, false, DM(MWF, '14:20', '15:10', '110'), ['S101', 'S109']],
  ['c-hr10', 'Homeroom 10', 'upper', null, 't-taylor', null, true, DM(MTWRF, '08:00', '08:25', '201'), ['S101', 'S107', 'S109']],
  ['c-eng3', 'English III', 'upper', 3, 't-taylor', 15, false, DM(MTWRF, '10:20', '11:10', '201'), ['S106']],
  ['c-precalc', 'Pre-Calculus', 'upper', 2, 't-collins', 16, false, DM(MTWRF, '09:25', '10:15', '105'), ['S106']],
  ['c-chem', 'Chemistry', 'upper', 4, 't-reyes', 16, false, DM(MTWRF, '12:30', '13:20', 'Lab'), ['S106']],
  ['c-year', 'Yearbook', 'upper', null, 't-bennett', 2, false, [], ['S106', 'S109']],
  ['c-ms-sci', 'Life Science', 'middle', 1, 't-reyes', 18, false, DM(MTWRF, '08:30', '09:20', 'Lab'), ['S103', 'S108', 'S111']],
  ['c-ms-tx', 'Texas History', 'middle', 2, 't-bennett', null, false, DM(MTWRF, '09:25', '10:15', '204'), ['S103', 'S108']],
  ['c-ms-bible', 'Bible 6–8', 'middle', 3, 't-hale', null, false, DM(MTWRF, '10:20', '11:10', 'Chapel'), ['S103', 'S108']],
  ['c-ms-eng', 'English 6–8', 'middle', 4, 't-taylor', 18, false, DM(MTWRF, '12:30', '13:20', '201'), ['S103', 'S108', 'S111']],
  ['c-band', 'Band', 'middle', null, 't-morales', 20, false, DM(TR, '13:25', '14:05', '130'), ['S103', 'S108']],
  ['c-ms-math', 'Math 7–8', 'middle', 6, 't-collins', 18, false, DM(MTWRF, '14:20', '15:10', '105'), ['S103', 'S108']],
  ['c-ls-read', 'Reading & Language Arts 2–4', 'lower', null, 't-allen', 14, false, DM(MTWRF, '08:30', '10:00', '12'), ['S102', 'S104', 'S110']],
  ['c-ls-math', 'Mathematics 2–4', 'lower', null, 't-allen', 14, false, DM(MTWRF, '10:10', '11:10', '12'), ['S102', 'S104', 'S110']],
  ['c-ls-span', 'Spanish K–5', 'lower', null, 't-morales', null, false, DM(TR, '14:10', '14:50', '110'), ['S102', 'S104']],
  ['c-k', 'Kindergarten', 'lower', null, 't-brooks', 12, true, DM(MTWRF, '08:00', '11:30', '3'), ['S105']]
];
// each grade's common schedule (Hannah has Yearbook instead of World History, Daniel has no Spanish II,
// Ava is missing Spanish K–5, grade 6 has none: the Student schedules tab shows those differences)
const DEMO_GRADE_CLASSES = {
  10: ['c-alg2', 'c-eng2', 'c-bio', 'c-whist', 'c-bible', 'c-span2', 'c-hr10'],
  11: ['c-eng3', 'c-precalc', 'c-chem', 'c-bible'],
  7: ['c-ms-sci', 'c-ms-tx', 'c-ms-bible', 'c-ms-eng', 'c-band', 'c-ms-math'],
  8: ['c-ms-sci', 'c-ms-tx', 'c-ms-bible', 'c-ms-eng', 'c-band', 'c-ms-math'],
  2: ['c-ls-read', 'c-ls-math', 'c-ls-span'], 3: ['c-ls-read', 'c-ls-math', 'c-ls-span'], 4: ['c-ls-read', 'c-ls-math', 'c-ls-span'],
  0: ['c-k']
};
// a stable pseudo-random number in [0, 1) for the fake scores and absences
const demoHash = s => { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) } return ((h >>> 0) % 10000) / 10000 };
const DEMO_LEVEL = { S101: 91, S102: 88, S103: 86, S104: 84, S105: 92, S106: 89, S107: 83, S108: 72, S109: 94, S110: 87, S111: 80 };
const DEMO_ASG = {
  weighted: [['Quiz 1', 'daily'], ['Unit 1 Test', 'major'], ['Homework', 'daily'], ['Unit 2 Test', 'major'], ['Project', 'major']],
  lower: [['Reading check 1', 'major'], ['Unit 1', 'major'], ['Reading check 2', 'major'], ['Unit 2', 'major']]
};
function demoOfficeTables() {
  const term = liveTerm(), stamp = new Date().toISOString();
  const classes = DEMO_CLASSES.map(([id, name, division, period, teacher_id, capacity, homeroom]) => ({ id, name, division, period, teacher_id, capacity, homeroom }));
  const enrollments = DEMO_CLASSES.flatMap(c => c[8].map(student_id => ({ student_id, class_id: c[0] })));
  const class_meetings = DEMO_CLASSES.flatMap(c => c[7].map((m, i) => ({ id: `${c[0]}-m${i}`, class_id: c[0], ...m })));
  const grade_classes = Object.entries(DEMO_GRADE_CLASSES).flatMap(([g, ids]) => ids.map(class_id => ({ grade: +g, class_id })));
  const grades = [];
  DEMO_CLASSES.filter(c => !c[6] || c[2] === 'lower').filter(c => c[7].length).forEach(c => {
    (c[2] === 'lower' ? DEMO_ASG.lower : DEMO_ASG.weighted).forEach(([label, kind], i) => c[8].forEach(sid => {
      const score = Math.max(55, Math.min(100, Math.round((DEMO_LEVEL[sid] || 85) + (demoHash(sid + c[0] + label) - 0.5) * 16)));
      grades.push({ id: `${c[0]}-${sid}-${i}`, student_id: sid, class_id: c[0], term, label, kind, score, updated_at: stamp });
    }));
  });
  // attendance for the school days of the last four weeks (today is left for the office to take)
  const off = new Set((S.events || []).filter(e => e.kind === 'off').flatMap(e => { const out = [], d = new Date(e.date + 'T12:00'), end = e.until || e.date; while (localISO(d).slice(0, 10) <= end) { out.push(localISO(d).slice(0, 10)); d.setDate(d.getDate() + 1) } return out }));
  const attendance = [], d = new Date(today() + 'T12:00');
  for (let i = 0; i < 28; i++) {
    d.setDate(d.getDate() - 1);
    const iso = localISO(d).slice(0, 10), wd = d.getDay();
    if (wd === 0 || wd === 6 || off.has(iso) || iso < liveYearStart()) continue;
    S.fin.students.forEach(s => {
      const r = demoHash(s.id + iso), status = r < 0.04 ? 'absent' : r < 0.07 ? 'tardy' : r < 0.085 ? 'excused' : 'present';
      attendance.push({ id: `a-${s.id}-${iso}`, student_id: s.id, date: iso, status, recorded_by: 't-taylor' });
    });
  }
  // Daniel is late often enough to be on the homeroom's watch list (5 tardies this semester)
  attendance.filter(r => r.student_id === 'S107' && r.date >= liveSemStart()).slice(0, 5).forEach(r => { r.status = 'tardy' });
  return { classes, enrollments, class_meetings, grade_classes, grades, attendance, students: [] };
}

// ---------- the demo office's students, parents and records, kept in step with the Students page ----------
const DEMO_OFFICE = { tables: null };
function demoStudents() {
  return S.fin.students.map(s => {
    const [first, ...rest] = s.name.split(' ');
    return { id: s.id, first_name: first, last_name: rest.join(' '), grade: s.grade, student_code: s.id, dob: s.dob || null, entered_on: s.start || null, is_international: false };
  }).sort((a, b) => a.grade - b.grade || a.last_name.localeCompare(b.last_name));
}
function demoOfficeSync() {
  const D = DEMO_OFFICE;
  if (!D.tables) {
    D.tables = demoOfficeTables();
    LIVE.sb = demoSb(D.tables);
    LIVE.sch.grade = 10;   // open Schedules on the grade with the most to show
  }
  // the office, or Mrs. Taylor (the demo teacher), whose Homeroom 10 is Grace, Daniel and Hannah
  const teacher = S.role === 'teacher';
  LIVE.user = { id: teacher ? 't-taylor' : DEMO_OFFICE_ID, demo: true };
  LIVE.profile = { full_name: teacher ? t('me.teacherName') : t('me.adminName'), role: teacher ? 'teacher' : 'admin', lang: I18N.lang };
  const T = D.tables;
  T.students = demoStudents();
  const parents = new Map();
  S.fin.students.forEach(s => (s.guardians || []).forEach(g => {
    if (!parents.has(g.name)) parents.set(g.name, { id: 'p-' + g.name, role: 'parent', full_name: g.name, email: g.email, lang: g.lang, students: [] });
    parents.get(g.name).students.push(s.id);
  }));
  LIVE.accts = [...DEMO_STAFF.map(([id, full_name]) => ({ id, role: 'teacher', full_name })), { id: DEMO_OFFICE_ID, role: 'admin', full_name: t('me.adminName') }, ...parents.values()];
  // whom the homeroom teacher can message: each student's parents
  LIVE.contacts = [...parents.values()].flatMap(p => p.students.map(student_id => ({ student_id, person_id: p.id, person_name: p.full_name })));
  LIVE.records = Object.fromEntries(S.fin.students.map(s => [s.id, { phone: (s.guardians[0] || {}).phone || '', withdrawn: !!s.withdrawn }]));
  // the same rows liveLoadSchool() and liveLoadMeetings() read after a save
  const sel = (k, cmp) => T[k].map(r => ({ ...r })).sort(cmp || (() => 0));
  LIVE.kids = T.students.map(r => ({ ...r }));
  LIVE.classes = sel('classes', (a, b) => a.name.localeCompare(b.name));
  LIVE.enroll = sel('enrollments');
  LIVE.grades = sel('grades');
  LIVE.att = T.attendance.filter(r => r.date >= liveYearStart()).map(r => ({ ...r }));
  LIVE.meet = sel('class_meetings', (a, b) => a.weekday - b.weekday || a.starts_at.localeCompare(b.starts_at));
  LIVE.gradeCls = sel('grade_classes');
}
// each view syncs first, so students added or withdrawn on the Students page show up here
const demoOffice = view => () => { demoOfficeSync(); return view() };
T.hr = demoOffice(liveHrView);
// a homeroom parent's Message button: the demo has the Kim family's conversation only
const DEMO_THREAD_KEY = { S101: 'grace', S102: 'joshua' };
const liveMsgToLive = liveMsgTo;
liveMsgTo = function (student_id, person_id) {
  if (!(LIVE.user && LIVE.user.demo)) return liveMsgToLive(student_id, person_id);
  const th = S.threads.find(x => x.owner === STAFF_OWNER[S.role] && x.student === DEMO_THREAD_KEY[student_id]);
  if (!th) return toast(t('hr.demoMsg'));
  S.thread = th.id; go('msg');
};
Object.assign(A, {
  classes: demoOffice(liveClassesView),
  sched: demoOffice(liveSchOfficeView),
  gb: demoOffice(liveGradebookView),
  att: demoOffice(liveAttView)
});
