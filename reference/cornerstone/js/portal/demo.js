// Family Portal demo: in-memory fake data (resets on reload). All names are fictional.
// Roles: parent (one account, two children), teacher, admin (front office).
// Enumerations (categories, audiences, document types, statuses...) are stored
// as codes and translated at render time. Free text written by people stays as
// written; announcements and events may carry optional translations in `i18n`.
const localISO = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const S = {
role: null, view: 'home', thread: 1, child: 0, rejecting: null,
children: [
{ key: 'grace', name: 'Grace Kim', grade: 10, division: 'upper', intl: true, homeroom: { name: 'Mrs. Sarah Taylor', short: 'Mrs. Taylor', ini: 'ST', thread: 1 }, id: 'CCA-2026-0142', dob: 'March 14, 2011', entered: 'August 2024',
  grades: [
  { c: 'English II (Honors)', t: 'Mrs. Taylor', g: 'A', p: 96 }, { c: 'Algebra II', t: 'Mr. Collins', g: 'A-', p: 92 }, { c: 'Biology', t: 'Dr. Reyes', g: 'A', p: 95 },
  { c: 'World History', t: 'Mr. Bennett', g: 'B+', p: 89 }, { c: 'Bible: Life of Christ', t: 'Pastor Hale', g: 'A', p: 98 }, { c: 'Spanish II', t: 'Sra. Morales', g: 'A-', p: 91 }],
  attendance: { present: 62, absent: 1, tardy: 0, excused: 1, excusedOn: '2026-10-09' } },
{ key: 'joshua', name: 'Joshua Kim', grade: 4, division: 'lower', homeroom: { name: 'Mrs. Allen', short: 'Mrs. Allen', ini: 'MA', thread: 4 }, id: 'CCA-2026-0217', dob: 'September 2, 2017', entered: 'August 2023',
  grades: [
  { c: 'Reading & Language Arts', t: 'Mrs. Allen', g: 'A', p: 95 }, { c: 'Mathematics', t: 'Mrs. Allen', g: 'A-', p: 91 }, { c: 'Science', t: 'Mrs. Allen', g: 'A', p: 94 },
  { c: 'Social Studies', t: 'Mrs. Allen', g: 'B+', p: 88 }, { c: 'Bible', t: 'Mrs. Allen', g: 'A', p: 97 }, { c: 'Spanish', t: 'Sra. Morales', g: 'A', p: 93 }],
  attendance: { present: 61, absent: 2, tardy: 1, excused: 2, excusedOn: '2026-11-03' } }
],
announcements: [
{ id: 1, cat: 'event', aud: 'all', date: '2026-11-18', read: false,
  title: 'Christmas Program — Thursday, December 17',
  body: 'Save the date for our Christmas Program on Thursday, December 17. Your child’s teacher will send the time and details.',
  i18n: {
    ko: { title: '성탄 프로그램 — 12월 17일(목)', body: '12월 17일(목) 성탄 프로그램 날짜를 비워 두세요. 시간과 자세한 내용은 담임 선생님이 안내해 드립니다.' },
    zh: { title: '圣诞节目 — 12 月 17 日（周四）', body: '请预留 12 月 17 日（周四）参加圣诞节目。具体时间和详情将由孩子的老师另行通知。' },
    es: { title: 'Programa de Navidad — jueves 17 de diciembre', body: 'Reserve la fecha para nuestro Programa de Navidad el jueves 17 de diciembre. El maestro de su hijo le enviará la hora y los detalles.' }
  } },
{ id: 2, cat: 'urgent', aud: 'all', date: '2026-11-15', read: false,
  title: 'Thanksgiving Holiday — No School Nov 23–27',
  body: 'There is no school during the Thanksgiving Holiday, November 23–27. Classes resume Monday, November 30.',
  i18n: {
    ko: { title: '추수감사절 연휴 — 11월 23–27일 휴교', body: '추수감사절 연휴인 11월 23–27일에는 수업이 없습니다. 수업은 11월 30일(월)에 다시 시작합니다.' },
    zh: { title: '感恩节假期 — 11 月 23–27 日停课', body: '感恩节假期（11 月 23–27 日）停课。11 月 30 日（周一）复课。' },
    es: { title: 'Feriado de Acción de Gracias — No hay clases del 23 al 27 de nov.', body: 'No hay clases durante el feriado de Acción de Gracias, del 23 al 27 de noviembre. Las clases se reanudan el lunes 30 de noviembre.' }
  } },
{ id: 3, cat: 'academics', aud: 'upper', date: '2026-11-10', read: true,
  title: 'End of the First Semester',
  body: 'The first semester ends Friday, December 18, with a 1:00 PM early release. Teachers will post review guides in each course.',
  i18n: {
    ko: { title: '1학기 종료 안내', body: '1학기는 12월 18일(금)에 끝나며, 이날은 오후 1시에 일찍 하교합니다. 과목별 복습 자료는 선생님들이 올려 드립니다.' },
    zh: { title: '第一学期结束', body: '第一学期于 12 月 18 日（周五）结束，当天下午 1:00 提前放学。各科老师将发布复习资料。' },
    es: { title: 'Fin del primer semestre', body: 'El primer semestre termina el viernes 18 de diciembre, con salida temprano a la 1:00 p. m. Los maestros publicarán guías de repaso en cada materia.' }
  } }
],
// Dates from the school's 2026-27 calendar (files/calendar-2026-27.pdf).
// date = first day; until = last day (inclusive) for multi-day events; time = local start time
events: [
{ id: 'thanksgiving', kind: 'off', date: '2026-11-23', until: '2026-11-27', title: 'Thanksgiving Holiday', s: 'No school Nov 23–27', upcoming: true,
  i18n: { ko: { title: '추수감사절 연휴', s: '11월 23–27일 휴교' }, zh: { title: '感恩节假期', s: '11 月 23–27 日停课' }, es: { title: 'Feriado de Acción de Gracias', s: 'No hay clases del 23 al 27 de nov.' } } },
{ id: 'xmas-program', date: '2026-12-17', title: 'Christmas Program', s: 'All grades', upcoming: true,
  i18n: { ko: { title: '성탄 프로그램', s: '전 학년' }, zh: { title: '圣诞节目', s: '全体年级' }, es: { title: 'Programa de Navidad', s: 'Todos los grados' } } },
{ id: 'sem-end', kind: 'early', date: '2026-12-18', time: '13:00', title: 'End of first semester', s: '1:00 PM early release', upcoming: true,
  i18n: { ko: { title: '1학기 종료', s: '오후 1시 조기 하교' }, zh: { title: '第一学期结束', s: '下午 1:00 提前放学' }, es: { title: 'Fin del primer semestre', s: 'Salida a la 1:00 p. m.' } } },
{ id: 'xmas-break', kind: 'off', date: '2026-12-21', until: '2027-01-01', title: 'Christmas Holiday', s: 'No school Dec 21 – Jan 1', upcoming: true,
  i18n: { ko: { title: '성탄 방학', s: '12월 21일 – 1월 1일 휴교' }, zh: { title: '圣诞假期', s: '12 月 21 日至 1 月 1 日停课' }, es: { title: 'Vacaciones de Navidad', s: 'No hay clases del 21 de dic. al 1 de ene.' } } },
{ id: 'classes-resume', date: '2027-01-04', title: 'Classes resume', s: 'Fourth grading period begins',
  i18n: { ko: { title: '수업 재개', s: '4번째 성적 기간 시작' }, zh: { title: '复课', s: '第四个评分周期开始' }, es: { title: 'Se reanudan las clases', s: 'Comienza el cuarto periodo de calificaciones' } } },
{ id: 'mlk', kind: 'off', date: '2027-01-18', title: 'Martin Luther King Jr. Day', s: 'Holiday · no school',
  i18n: { ko: { title: '마틴 루터 킹 주니어의 날', s: '공휴일 · 휴교' }, zh: { title: '马丁·路德·金纪念日', s: '假日 · 停课' }, es: { title: 'Día de Martin Luther King Jr.', s: 'Feriado · no hay clases' } } },
{ id: 'walker-day', date: '2027-01-25', title: 'Bob & JoAnn Walker Day of Service', s: 'Students serve on and off campus',
  i18n: { ko: { title: 'Bob & JoAnn Walker 봉사의 날', s: '교내외 봉사 활동' }, zh: { title: 'Bob & JoAnn Walker 服务日', s: '学生在校内外服务' }, es: { title: 'Día de Servicio Bob & JoAnn Walker', s: 'Servicio dentro y fuera de la escuela' } } },
{ id: 'stanford', date: '2027-03-01', until: '2027-03-05', title: 'Stanford Achievement Testing', s: 'Mar 1–5',
  i18n: { ko: { title: 'Stanford 학업성취도 평가', s: '3월 1–5일' }, zh: { title: 'Stanford 学业成就测试', s: '3 月 1–5 日' }, es: { title: 'Prueba Stanford Achievement', s: 'Del 1 al 5 de marzo' } } },
{ id: 'spring-break', kind: 'off', date: '2027-03-15', until: '2027-03-19', title: 'Spring Break', s: 'No school Mar 15–19',
  i18n: { ko: { title: '봄 방학', s: '3월 15–19일 휴교' }, zh: { title: '春假', s: '3 月 15–19 日停课' }, es: { title: 'Vacaciones de primavera', s: 'No hay clases del 15 al 19 de marzo' } } },
{ id: 'good-friday', kind: 'off', date: '2027-03-26', title: 'Good Friday', s: 'Holiday · no school',
  i18n: { ko: { title: '성금요일', s: '공휴일 · 휴교' }, zh: { title: '耶稣受难日', s: '假日 · 停课' }, es: { title: 'Viernes Santo', s: 'Feriado · no hay clases' } } },
{ id: 'sat-1212', kind: 'sat', date: '2026-12-12', title: 'Saturday school', s: 'Make-up day for missed school',
  i18n: { ko: { title: '토요학교', s: '결석 보충 수업일' }, zh: { title: '周六补课', s: '缺课补课日' }, es: { title: 'Escuela sabatina', s: 'Día para recuperar clases' } } },
{ id: 'sat-1219', kind: 'sat', date: '2026-12-19', title: 'Saturday school', s: 'Make-up day for missed school',
  i18n: { ko: { title: '토요학교', s: '결석 보충 수업일' }, zh: { title: '周六补课', s: '缺课补课日' }, es: { title: 'Escuela sabatina', s: 'Día para recuperar clases' } } },
{ id: 'early-0122', kind: 'early', date: '2027-01-22', title: '1:00 PM early release', s: 'Staff development',
  i18n: { ko: { title: '오후 1시 조기 하교', s: '교직원 연수' }, zh: { title: '下午 1:00 提前放学', s: '教职员培训' }, es: { title: 'Salida temprano a la 1:00 PM', s: 'Capacitación del personal' } } },
{ id: 'early-0211', kind: 'early', date: '2027-02-11', title: '1:00 PM early release', s: 'Staff development',
  i18n: { ko: { title: '오후 1시 조기 하교', s: '교직원 연수' }, zh: { title: '下午 1:00 提前放学', s: '教职员培训' }, es: { title: 'Salida temprano a la 1:00 PM', s: 'Capacitación del personal' } } },
{ id: 'workday-0212', kind: 'off', date: '2027-02-12', title: 'Teacher work day', s: 'No school',
  i18n: { ko: { title: '교사 근무일', s: '휴교' }, zh: { title: '教师工作日', s: '停课' }, es: { title: 'Día de trabajo de maestros', s: 'No hay clases' } } },
{ id: 'early-0312', kind: 'early', date: '2027-03-12', title: '1:00 PM early release', s: 'Staff development',
  i18n: { ko: { title: '오후 1시 조기 하교', s: '교직원 연수' }, zh: { title: '下午 1:00 提前放学', s: '教职员培训' }, es: { title: 'Salida temprano a la 1:00 PM', s: 'Capacitación del personal' } } },
{ id: 'conf-0409', kind: 'early', date: '2027-04-09', title: 'End-of-year conferences', s: '1:00 PM early dismissal',
  i18n: { ko: { title: '학년말 학부모 상담', s: '오후 1시 조기 하교' }, zh: { title: '学年末家长会', s: '下午 1:00 提前放学' }, es: { title: 'Conferencias de fin de año', s: 'Salida temprano a la 1:00 PM' } } },
{ id: 'sat-0501', kind: 'sat', date: '2027-05-01', title: 'Saturday school', s: 'Make-up day for missed school',
  i18n: { ko: { title: '토요학교', s: '결석 보충 수업일' }, zh: { title: '周六补课', s: '缺课补课日' }, es: { title: 'Escuela sabatina', s: 'Día para recuperar clases' } } },
{ id: 'sat-0508', kind: 'sat', date: '2027-05-08', title: 'Saturday school', s: 'Make-up day for missed school',
  i18n: { ko: { title: '토요학교', s: '결석 보충 수업일' }, zh: { title: '周六补课', s: '缺课补课日' }, es: { title: 'Escuela sabatina', s: 'Día para recuperar clases' } } },
{ id: 'sat-0515', kind: 'sat', date: '2027-05-15', title: 'Saturday school', s: 'Make-up day for missed school',
  i18n: { ko: { title: '토요학교', s: '결석 보충 수업일' }, zh: { title: '周六补课', s: '缺课补课日' }, es: { title: 'Escuela sabatina', s: 'Día para recuperar clases' } } },
{ id: 'k-grad', date: '2027-05-10', title: 'Kindergarten Graduation', s: 'Kindergarten',
  i18n: { ko: { title: '킨더가튼 졸업식', s: '킨더가튼' }, zh: { title: '幼儿园毕业典礼', s: '幼儿园' }, es: { title: 'Graduación de kínder', s: 'Kínder' } } },
{ id: 'last-day', date: '2027-05-12', title: 'Last day of school', s: 'Awards Program · End of Year Celebration',
  i18n: { ko: { title: '마지막 수업일', s: '시상식 · 학년말 축하 행사' }, zh: { title: '最后上课日', s: '颁奖典礼 · 学年结束庆祝会' }, es: { title: 'Último día de clases', s: 'Entrega de premios · Celebración de fin de año' } } },
{ id: 'commencement', date: '2027-05-14', title: 'Senior Graduation', s: 'Class of 2027',
  i18n: { ko: { title: '고등학교 졸업식', s: '2027년 졸업반' }, zh: { title: '高中毕业典礼', s: '2027 届' }, es: { title: 'Graduación de último año', s: 'Generación 2027' } } }
],
docTypes: ['enrollment', 'attendance', 'transcript', 'reportCard', 'goodStanding', 'immunization', 'i20'],
// status: 0 submitted · 1 in review · 2 ready · 3 rejected (reason is staff free text, shown as written)
requests: [
{ id: 100, student: 'grace', type: 'i20', purpose: 'Visa renewal', lang: 'en', copies: 1, delivery: 'digital', date: '2026-11-05', status: 3, reason: 'Please upload a copy of the current passport photo page, then submit again.' },
{ id: 101, student: 'grace', type: 'enrollment', purpose: 'Visa / consulate', lang: 'en', copies: 1, delivery: 'digital', date: '2026-11-12', status: 2 },
{ id: 102, student: 'grace', type: 'transcript', purpose: 'Summer program application', lang: 'en', copies: 2, delivery: 'digital', date: '2026-11-17', status: 1 },
{ id: 103, student: 'joshua', type: 'attendance', purpose: null, lang: 'en_ko', copies: 1, delivery: 'pickup', date: '2026-11-19', status: 0 }
],
// owner = which staff account sees the thread (taylor = teacher demo, office = admin demo)
threads: [
{ id: 1, owner: 'taylor', student: 'grace', name: 'Mrs. Sarah Taylor', subj: 'English II', subjKey: 'msg.homeroom', ini: 'ST', unreadP: true, unreadT: false, msgs: [
  { from: 'staff', text: 'Hello Mr. and Mrs. Kim — Grace’s essay on Hebrews 11 was outstanding. I’d love to enter it in the regional writing competition. May I?', at: '2026-11-18T15:12' }] },
{ id: 2, owner: 'office', student: 'grace', nameKey: 'msg.office', subjKey: 'msg.admin', ini: 'FO', unreadP: false, unreadT: false, msgs: [
  { from: 'staff', text: 'Your Enrollment Verification Letter is ready to download in Documents.', at: '2026-11-14T10:02' },
  { from: 'parent', text: 'Thank you so much!', at: '2026-11-14T10:40' }] },
{ id: 3, owner: 'collins', student: 'grace', name: 'Mr. Collins', subj: 'Algebra II', ini: 'MC', unreadP: false, unreadT: false, msgs: [
  { from: 'parent', text: 'Could Grace get extra practice for the Unit 4 test?', at: '2026-11-06T19:15' },
  { from: 'staff', text: 'Absolutely — I’ve posted a practice set and I’m available Tuesdays after school.', at: '2026-11-07T08:01' }] },
{ id: 4, owner: 'allen', student: 'joshua', name: 'Mrs. Allen', subj: 'Grade 4', subjKey: 'msg.homeroom', ini: 'MA', unreadP: true, unreadT: false, msgs: [
  { from: 'staff', text: 'Joshua read the Scripture passage aloud in chapel this morning — clear and confident. You would have been proud!', at: '2026-11-19T11:20' }] },
{ id: 5, owner: 'office', student: 'joshua', nameKey: 'msg.office', subjKey: 'msg.admin', ini: 'FO', unreadP: false, unreadT: true, msgs: [
  { from: 'parent', text: 'Hello — could the attendance certificate for Joshua include a Korean translation? We will pick it up at the office.', at: '2026-11-19T08:45' }] }
]
};
// Mrs. Taylor's class (English II, Period 2) — the teacher edits it; Grace's English II
// grade in the parent view is computed from it, so both views always agree.
S.gradebook = { course: 'English II (Honors)', period: 2,
  assignments: [{ id: 'a1', name: 'Essay: Hebrews 11' }, { id: 'a2', name: 'Unit 3 Test' }],
  students: [
  { key: 'grace', name: 'Grace Kim', scores: { a1: 98, a2: 95 } }, { key: 'daniel', name: 'Daniel Park', scores: { a1: 91, a2: 88 } },
  { key: 'emma', name: 'Emma Johnson', scores: { a1: 94, a2: 90 } }, { key: 'noah', name: 'Noah Williams', scores: { a1: 86, a2: 84 } },
  { key: 'hannah', name: 'Hannah Lee', scores: { a1: 97, a2: 93 } }] };
S.attLog = {};      // { 'YYYY-MM-DD': { studentKey: 'present' | 'absent' | 'tardy' | 'excused' } }
S.updated = {};     // what the family should see flagged as new
S.gbDraft = null; S.attDraft = null;
const ATT = ['present', 'absent', 'tardy', 'excused'];
// grading scale from the 2026-27 Student Handbook: grades 1-5 use +/- letters,
// grades 6-12 use A/B/C/F (there is no D in grades 6-12)
const LETTERS_LOWER = [[97, 'A+'], [94, 'A'], [90, 'A-'], [87, 'B+'], [84, 'B'], [80, 'B-'], [77, 'C+'], [74, 'C'], [70, 'C-'], [66, 'D'], [0, 'F']];
const LETTERS_UPPER = [[90, 'A'], [80, 'B'], [70, 'C'], [0, 'F']];
const letter = (p, grade) => (grade >= 6 ? LETTERS_UPPER : LETTERS_LOWER).find(([m]) => p >= m)[1];
const GB_GRADE = 10;   // Mrs. Taylor's English II class is a 10th-grade course
const gbAvg = (gb, st) => { const v = gb.assignments.map(a => st.scores[a.id]).filter(x => typeof x === 'number'); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null };
const today = () => localISO().slice(0, 10);
// a child's courses with the teacher's live gradebook applied
function gradesOf(c) {
  return c.grades.map(g => {
    if (g.c !== S.gradebook.course) return { ...g, g: letter(g.p, c.grade) };
    const st = S.gradebook.students.find(x => x.key === c.key), p = st && gbAvg(S.gradebook, st);
    return p == null ? { ...g, g: letter(g.p, c.grade) } : { ...g, p, g: letter(p, c.grade), updated: !!(S.updated.grades && S.updated.grades[c.key]) };
  });
}
// semester totals plus today's entry from the teacher (tardy counts as present; excused as absent)
function attendanceOf(c) {
  const a = { ...c.attendance }, s = (S.attLog[today()] || {})[c.key];
  if (s === 'present') a.present++;
  else if (s === 'tardy') { a.present++; a.tardy++ }
  else if (s === 'absent') a.absent++;
  else if (s === 'excused') { a.absent++; a.excused++; a.excusedOn = today() }
  a.today = s;
  return a;
}
// accounts the office manages; the portal is invitation-only (no public sign-up)
S.accounts = [
{ id: 1, name: 'The Kim Family', email: 'kim.family@example.com', role: 'parent', students: ['grace', 'joshua'], lang: 'ko', status: 'active' },
{ id: 2, name: 'Mrs. Sarah Taylor', email: 's.taylor@example.com', role: 'teacher', students: [], lang: 'en', status: 'active' },
{ id: 3, name: 'Mrs. Allen', email: 'allen@example.com', role: 'teacher', students: [], lang: 'en', status: 'active' },
{ id: 4, name: 'Mr. Collins', email: 'collins@example.com', role: 'teacher', students: [], lang: 'en', status: 'active' },
{ id: 5, name: 'Front Office', email: 'office@example.com', role: 'admin', students: [], lang: 'en', status: 'active' },
{ id: 6, name: 'The Park Family', email: 'park.family@example.com', role: 'parent', students: ['daniel'], lang: 'en', status: 'invited', invited: '2026-11-19' }
];
S.mail = { tpl: 'invite', acct: 6, lang: null };
const ROLES = ['parent', 'teacher', 'admin'];
const STAFF_OWNER = { teacher: 'taylor', admin: 'office' };
const STEPS = ['submitted', 'review', 'ready'];
const TR_LANGS = ['ko', 'zh', 'es'];
const AUDS = ['all', 'lower', 'middle', 'upper', 'intl'];
const CATS = ['academics', 'event', 'urgent', 'community'];
const ICON = {
home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
ann: '<path d="M4 10v4h3l6 4V6L7 10H4zM17 9a4 4 0 0 1 0 6"/>',
msg: '<path d="M4 5h16v11H8l-4 4z"/>',
acad: '<path d="M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5"/>',
doc: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5"/>',
cal: '<path d="M4 6h16v15H4zM4 10h16M8 3v5M16 3v5"/>',
inbox: '<path d="M3 13l3-8h12l3 8v6H3zM3 13h5l1 2h6l1-2h5"/>',
check: '<path d="M9 4h6v3H9zM7 5H5v16h14V5h-2M8.5 14l2.5 2.5 5-5"/>',
roster: '<path d="M4 4h16v16H4zM8 9h8M8 13h8M8 17h5"/>',
money: '<path d="M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 9v.01M18 15v.01"/>',
up: '<path d="M12 16V4M7 9l5-5 5 5M4 15v5h16v-5"/>',
clock: '<path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2"/>',
users: '<path d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7.5M22 21a7 7 0 0 0-5-6.7"/>'
};
const ic = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${ICON[k]}</svg>`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tagCls = c => c === 'urgent' ? 'urgent' : c === 'event' ? 'gold' : c === 'academics' ? '' : 'green';
const fmt = I18N.fmt;
const kid = () => S.children[S.child];
const kidBy = key => S.children.find(c => c.key === key);
const gradeTxt = c => t('grade.n', { n: c.grade });
const opts = (list, prefix) => list.map(k => `<option value="${k}">${esc(t(prefix + k))}</option>`).join('');
const sameDay = (a, b) => a.slice(0, 10) === b.slice(0, 10);
const msgTime = iso => `${sameDay(iso, localISO()) ? t('msg.today') : fmt.day(iso)} · ${fmt.time(iso)}`;
const isStaff = () => S.role !== 'parent';
// what each role can see
const myThreads = () => S.role === 'parent' ? S.threads.filter(x => x.student === kid().key) : S.threads.filter(x => x.owner === STAFF_OWNER[S.role]);
const unread = x => S.role === 'parent' ? x.unreadP : x.unreadT;
// a parent sees school-wide notices plus those for their children's divisions (and International if a child is international)
const parentAnns = () => S.announcements.filter(a => a.aud === 'all' || S.children.some(c => c.division === a.aud || (a.aud === 'intl' && c.intl)));
const myRequests = () => S.requests.filter(r => r.student === kid().key);

// nav: [view, label key, icon, count]
function navItems() {
if (S.role === 'live') return liveNav();
if (S.role === 'parent') {
const ua = parentAnns().filter(a => !a.read).length, um = S.threads.filter(x => x.unreadP).length, rd = S.requests.filter(r => r.status === 2 && !r.dl).length;
return [['home', 'home', 'home'], ['ann', 'announcements', 'ann', ua], ['msg', 'messages', 'msg', um], ['acad', 'academics', 'acad'], ['sched', 'schedule', 'clock'], ['doc', 'documents', 'doc', rd], ['cal', 'calendar', 'cal']];
}
const um = myThreads().filter(x => x.unreadT).length;
if (S.role === 'teacher') return [['home', 'dashboard', 'home'], ['ann', 'postNotice', 'ann'], ['msg', 'messages', 'msg', um], ['hr', 'homeroom', 'roster'], ['acad', 'gradebook', 'acad'], ['att', 'attendance', 'check'], ['sched', 'mySchedule', 'clock'], ['cal', 'calendar', 'cal']];
const pend = S.requests.filter(r => r.status < 2).length;
const inv = S.accounts.filter(a => a.status === 'invited').length;
const late = typeof account === 'function' ? S.fin.students.map(account).filter(x => x.status === 'overdue').length : 0;
return [['home', 'dashboard', 'home'], ['doc', 'requests', 'inbox', pend], ['students', 'students', 'roster'], ['classes', 'classes', 'acad'], ['sched', 'schedules', 'clock'], ['gb', 'gradebook', 'acad'], ['att', 'attendance', 'check'], ['fin', 'tuition', 'money', late], ['people', 'accounts', 'users', inv], ['ann', 'postNotice', 'ann'], ['msg', 'messages', 'msg', um], ['cal', 'calendar', 'cal']];
}
function renderNav() {
const items = navItems();
const btn = (k, l, i, c, short) => `<button class="${S.view === k ? 'on' : ''}"${S.view === k ? ' aria-current="page"' : ''} onclick="go('${k}')">${ic(i)}<span>${esc(t((short ? 'tab.' : 'nav.') + l))}</span>${c ? `<span class="ct" aria-label="(${c})">${c}</span>` : ''}</button>`;
document.getElementById('pnav').innerHTML = items.map(([k, l, i, c]) => btn(k, l, i, c)).join('');
document.getElementById('mtab').innerHTML = items.map(([k, l, i, c]) => btn(k, l, i, c, true)).join('');
}
const ME = { parent: ['KF', 'var(--gold)', '#111'], teacher: ['ST', 'var(--navy3)', '#fff'], admin: ['FO', '#3a3a40', '#fff'] };
// sidebar subtitle follows who is signed in: Family / Staff / Office Portal
function setBrand(role) {
const el = document.getElementById('brandSub'), key = { teacher: 'brand.staff', admin: 'brand.office' }[role] || 'brand.portal';
el.dataset.i18n = key; el.textContent = t(key);
}
function renderMe() {
setBrand(S.role === 'live' ? LIVE.profile.role : S.role);
if (S.role === 'live') return liveMe();
const [ini, bg, fg] = ME[S.role], av = document.getElementById('meAv');
av.textContent = ini; av.style.background = bg; av.style.color = fg;
document.getElementById('meName').textContent = t('me.' + S.role + 'Name');
document.getElementById('meRole').textContent = t('me.' + S.role + 'Role');
}
// leaving a view discards unsaved gradebook/attendance drafts
function go(v) { S.view = v; S.rejecting = null; S.gbDraft = null; S.attDraft = null; render(); document.getElementById('pmain').scrollTop = 0 }
function closeLogin() { document.getElementById('login').classList.remove('open') }
function enter(r) {
S.role = r; S.view = 'home'; S.rejecting = null;
S.thread = myThreads()[0] ? myThreads()[0].id : 1;
closeLogin(); document.getElementById('portal').classList.add('open'); document.body.style.overflow = 'hidden';
render(); toast(t('toast.signed' + r[0].toUpperCase() + r.slice(1)))
}
// parent → teacher → admin → parent
function switchRole() { if (S.role === 'live') return; enter(ROLES[(ROLES.indexOf(S.role) + 1) % ROLES.length]) }
function pickChild(i) { S.child = i; const th = myThreads()[0]; if (th) S.thread = th.id; render() }
function exitPortal() { if (S.role === 'live') liveSignOut(); else location.href = '../' }
function render() {
if (!S.role) return;
renderMe(); renderNav();
const titles = {
  parent: { home: 'home', ann: 'announcements', msg: 'messages', acad: 'academics', sched: 'schedule', doc: 'documents', cal: 'calendar' },
  teacher: { home: 'dashboard', ann: 'postNotice', msg: 'messages', hr: 'homeroom', acad: 'gradebook', att: 'attendance', sched: 'mySchedule', cal: 'calendar' },
  admin: { home: 'dashboard', ann: 'postNotice', msg: 'messages', doc: 'requests', students: 'students', fin: 'tuition', settings: 'settings', people: 'accounts', classes: 'classes', sched: 'schedules', gb: 'gradebook', att: 'attendance', cal: 'calendar' },
  live: S.role === 'live' ? (liveIsStaff() ? { ann: 'postNotice', msg: 'messages', gb: 'gradebook', att: 'attendance', hr: 'homeroom', sched: 'mySchedule', cal: 'calendar', ...(liveIsAdmin() ? { doc: 'requests', fin: 'tuition', settings: 'settings', roster: 'students', classes: 'classes', sched: 'schedules', accts: 'accounts' } : {}) } : { ann: 'announcements', msg: 'messages', i20: 'i20', acad: 'academics', sched: 'schedule', doc: 'documents', fin: 'tuition', cal: 'calendar' }) : {} }[S.role];
if (!titles[S.view]) S.view = S.role === 'live' ? 'cal' : 'home';
document.getElementById('ptitle').textContent = t('title.' + titles[S.view]);
const V = { parent: P, teacher: T, admin: A, live: LV }[S.role];
document.getElementById('pbody').innerHTML = V[S.view]();
if (S.view === 'people') renderMail();
}
// the child's homeroom teacher above the Academics table (demo and live); the link opens their messages
const hrLine = (name, onclick) => `<p class="hr-line"><span class="tag gold">${esc(t('msg.homeroom'))}</span> <b>${esc(name)}</b>${onclick ? ` · <a href="#" onclick="${onclick};return false">${esc(t('hr.message'))}</a>` : ''}</p>`;
// child switcher (parent only): shown above every child-specific view
function kidBar() {
return `<div class="kids" role="group" aria-label="${esc(t('child.choose'))}"><span>${esc(t('child.viewing'))}</span>${S.children.map((c, i) => `<button class="${i === S.child ? 'on' : ''}" aria-pressed="${i === S.child}" onclick="pickChild(${i})">${esc(c.name.split(' ')[0])} · ${esc(gradeTxt(c))}</button>`).join('')}</div>`;
}

// ---------- calendar export: .ics (Apple / Outlook) and Google Calendar ----------
const ymd = iso => iso.slice(0, 10).replace(/-/g, '');
const nextDay = iso => { const d = new Date(iso.slice(0, 10) + 'T12:00'); d.setDate(d.getDate() + 1); return localISO(d).slice(0, 10) };
const icsEsc = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
function icsFold(line) { // RFC 5545: lines of at most 75 octets, continuation lines start with a space
  const enc = new TextEncoder(); const out = []; let cur = '';
  for (const ch of line) { if (enc.encode(cur + ch).length > (out.length ? 74 : 75)) { out.push(cur); cur = ch } else cur += ch }
  out.push(cur); return out.join('\r\n ');
}
function ics(evs) {
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Cornerstone Christian Academy//Family Portal Demo//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Cornerstone Christian Academy', 'X-WR-TIMEZONE:America/Chicago',
  // timed events use TZID=America/Chicago, which RFC 5545 requires to be defined (US Central, current DST rules)
  'BEGIN:VTIMEZONE', 'TZID:America/Chicago',
  'BEGIN:DAYLIGHT', 'TZOFFSETFROM:-0600', 'TZOFFSETTO:-0500', 'TZNAME:CDT', 'DTSTART:19700308T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:-0500', 'TZOFFSETTO:-0600', 'TZNAME:CST', 'DTSTART:19701101T020000', 'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU', 'END:STANDARD',
  'END:VTIMEZONE'];
evs.forEach(e => {
  L.push('BEGIN:VEVENT', `UID:${e.id}-${ymd(e.date)}@cornerstone-demo`, `DTSTAMP:${stamp}`);
  if (e.time) L.push(`DTSTART;TZID=America/Chicago:${ymd(e.date)}T${e.time.replace(':', '')}00`);
  else L.push(`DTSTART;VALUE=DATE:${ymd(e.date)}`, `DTEND;VALUE=DATE:${ymd(nextDay(e.until || e.date))}`);
  L.push(`SUMMARY:${icsEsc(I18N.tr(e, 'title'))}`, `DESCRIPTION:${icsEsc(I18N.tr(e, 's'))}`, `LOCATION:${icsEsc('Cornerstone Christian Academy, 3200 Cavitt Avenue, Bryan, TX 77801')}`, 'END:VEVENT');
});
L.push('END:VCALENDAR');
return L.map(icsFold).join('\r\n') + '\r\n';
}
function downloadIcs(id) {
const evs = id ? S.events.filter(e => e.id === id) : S.events;
const url = URL.createObjectURL(new Blob([ics(evs)], { type: 'text/calendar;charset=utf-8' }));
const a = document.createElement('a'); a.href = url; a.download = (id || 'cornerstone-calendar') + '.ics';
document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
toast(t('toast.icsDone'));
}
function gcalUrl(e) {
const dates = e.time ? `${ymd(e.date)}T${e.time.replace(':', '')}00/${ymd(e.date)}T${e.time.replace(':', '')}00` : `${ymd(e.date)}/${ymd(nextDay(e.until || e.date))}`;
const q = new URLSearchParams({ action: 'TEMPLATE', text: I18N.tr(e, 'title'), dates, details: I18N.tr(e, 's'), location: 'Cornerstone Christian Academy, 3200 Cavitt Avenue, Bryan, TX 77801', ctz: 'America/Chicago' });
return 'https://calendar.google.com/calendar/render?' + q;
}
// edit: the office's live calendar adds Edit / Delete (js/portal/live.js)
const evRow = (e, add, edit) => {
const title = I18N.tr(e, 'title'), sub = I18N.tr(e, 's');
return `<p><span class="dd">${fmt.dayNum(e.date)}<small>${esc(fmt.mon(e.date))}</small></span><span${add ? ' style="flex:1;min-width:0"' : ''}><b style="font-weight:600">${esc(title)}</b>${e.priv ? ` <span class="tag">${esc(t('live.private'))}</span>` : ''}${sub ? `<br><small style="color:var(--muted)">${esc(sub)}</small>` : ''}</span>${add ? `<span class="evx">${edit ? `<button class="sbtn" onclick="liveEdit('${e.id}')" aria-label="${esc(t('live.editX', { title }))}">${esc(t('live.edit'))}</button><button class="sbtn" onclick="liveDelete('${e.id}')" aria-label="${esc(t('live.deleteX', { title }))}">${esc(t('live.delete'))}</button>` : `<a class="sbtn" href="${esc(gcalUrl(e))}" target="_blank" rel="noopener" aria-label="${esc(t('cal.addGoogle', { title }))}">${esc(t('cal.google'))}</a><button class="sbtn" onclick="downloadIcs('${e.id}')" aria-label="${esc(t('cal.addIcs', { title }))}">.ics</button>`}</span>` : ''}</p>`;
};
// month grid: dates from S.events, coloured by kind (off = no school, early = 1:00 PM release, sat = Saturday school)
const CAL_MONTHS = ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05'];
function calMonth() {
  if (!S.calMonth) { const m = today().slice(0, 7); S.calMonth = CAL_MONTHS.includes(m) ? m : m < CAL_MONTHS[0] ? CAL_MONTHS[0] : CAL_MONTHS[CAL_MONTHS.length - 1] }
  return S.calMonth;
}
function calGo(step) { const i = CAL_MONTHS.indexOf(calMonth()) + step; if (i >= 0 && i < CAL_MONTHS.length) { S.calMonth = CAL_MONTHS[i]; render(); const b = document.querySelector(`.pcal-nav[data-step="${step}"]`); (b && !b.disabled ? b : document.querySelector('.pcal-head h3')).focus() } }
function calDays() { // ISO day -> events (multi-day ranges cover weekdays only)
  const m = {};
  for (const e of S.events) for (let d = new Date(e.date.slice(0, 10) + 'T12:00'), end = new Date((e.until || e.date).slice(0, 10) + 'T12:00'); d <= end; d.setDate(d.getDate() + 1)) {
    if (e.until && (d.getDay() === 0 || d.getDay() === 6)) continue;
    (m[localISO(d).slice(0, 10)] = m[localISO(d).slice(0, 10)] || []).push(e);
  }
  return m;
}
function calGrid() {
  const month = calMonth(), [y, mo] = month.split('-').map(Number), first = new Date(y, mo - 1, 1), n = new Date(y, mo, 0).getDate();
  const loc = I18N.LANGS[I18N.lang].locale, days = calDays(), td = today(), RANK = { off: 3, early: 2, sat: 1 };
  const title = new Intl.DateTimeFormat(loc, { month: 'long', year: 'numeric' }).format(first);
  const wk = [...Array(7)].map((_, i) => new Date(2026, 7, 2 + i));
  const cells = Array.from({ length: first.getDay() }, () => '<td></td>');
  for (let d = 1; d <= n; d++) {
    const iso = `${month}-${String(d).padStart(2, '0')}`, es = days[iso] || [];
    const kind = es.map(e => e.kind || 'event').sort((a, b) => (RANK[b] || 0) - (RANK[a] || 0))[0];
    const cls = [kind ? 'k-' + kind : '', es.some(e => !e.kind) && kind !== 'event' ? 'dot' : '', iso === td ? 'today' : ''].filter(Boolean).join(' ');
    cells.push(`<td${cls ? ` class="${cls}"` : ''}><span>${d}</span></td>`);
  }
  while (cells.length % 7) cells.push('<td></td>');
  const rows = []; for (let i = 0; i < cells.length; i += 7) rows.push('<tr>' + cells.slice(i, i + 7).join('') + '</tr>');
  const i = CAL_MONTHS.indexOf(month);
  return `<div class="pcal"><div class="pcal-head"><button class="pcal-nav" data-step="-1" onclick="calGo(-1)"${i === 0 ? ' disabled' : ''} aria-label="${esc(t('cal.prev'))}">‹</button><h3 tabindex="-1" aria-live="polite">${esc(title)}</h3><button class="pcal-nav" data-step="1" onclick="calGo(1)"${i === CAL_MONTHS.length - 1 ? ' disabled' : ''} aria-label="${esc(t('cal.next'))}">›</button></div>
<table><caption class="sr">${esc(title)}</caption><thead><tr>${wk.map(d => `<th scope="col"><abbr title="${esc(new Intl.DateTimeFormat(loc, { weekday: 'long' }).format(d))}">${esc(new Intl.DateTimeFormat(loc, { weekday: 'narrow' }).format(d))}</abbr></th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>
<ul class="pcal-key">${['off', 'early', 'sat', 'event'].map(k => `<li><i class="k-${k}" aria-hidden="true"></i>${esc(t('cal.k.' + k))}</li>`).join('')}</ul></div>`;
}
const calView = edit => {
  const month = calMonth();
  const list = S.events.filter(e => e.date.slice(0, 7) === month || (e.until && e.date.slice(0, 7) < month && e.until.slice(0, 7) >= month)).sort((a, b) => (a.date < b.date ? -1 : 1));
  return `<div class="box"><div class="boxh"><div><h2>${esc(t('cal.title'))}</h2><div class="sub">${esc(t('cal.sub'))} · ${esc(t('cal.exportSub'))}</div></div><button class="sbtn pri" onclick="downloadIcs()">${esc(t('cal.icsAll'))}</button></div>
<div class="pcal-wrap">${calGrid()}<div class="cal">${list.length ? list.map(e => evRow(e, true, edit)).join('') : `<p class="pcal-none">${esc(t('cal.none'))}</p>`}</div></div></div>`;
};

// ---------- shared pieces ----------
// del: the live portal's Delete button (js/portal/live.js); a.author: who posted it (live)
function annRow(a, full, del) { return `<div class="ann"><div class="t"><span class="tag ${tagCls(a.cat)}">${esc(t('cat.' + a.cat))}</span>${esc(fmt.day(a.date))} · ${esc(t('aud.' + a.aud))}${a.author ? ` · ${esc(a.author)}` : ''}${!a.read && (!full || a.live) ? ` · <b class="new">${esc(t('ann.new'))}</b>` : ''}</div><h3>${esc(I18N.tr(a, 'title'))}</h3>${full ? `<p>${esc(I18N.tr(a, 'body'))}</p>` : ''}${del ? `<button class="sbtn ann-del" onclick="liveDeleteAnn('${a.id}')" aria-label="${esc(t('live.deleteX', { title: I18N.tr(a, 'title') }))}">${esc(t('live.delete'))}</button>` : ''}</div>` }
const track = r => `<div class="rq-track${r.status === 3 ? ' rej' : ''}">${STEPS.map((s, i) => `<i class="${r.status !== 3 && i <= r.status ? 'on' : ''}"></i>`).join('')}</div>`;
const statusTxt = r => t(r.status === 3 ? 'status.rejected' : 'status.' + STEPS[r.status]);
// live: { list, canDelete(a) } for the live portal; the demo posts to S.announcements
function postForm(live) {
const name = l => I18N.LANGS[l].name;
return `<div class="grid2"><div class="box"><h2>${esc(t('post.title'))}</h2><div class="sub">${esc(t('post.sub'))}</div>
<label for="anT">${esc(t('post.fTitle'))}</label><input id="anT" placeholder="${esc(t('post.fTitlePh'))}">
<div class="row2"><div><label for="anA">${esc(t('post.audience'))}</label><select id="anA">${opts(AUDS, 'aud.')}</select></div>
<div><label for="anC">${esc(t('post.category'))}</label><select id="anC">${opts(CATS, 'cat.')}</select></div></div>
<label for="anB">${esc(t('post.message'))}</label><textarea id="anB" placeholder="${esc(t('post.messagePh'))}"></textarea>
<details class="trs"><summary>${esc(t('post.translations'))}</summary><div class="hint">${esc(t('post.translationsSub'))}</div>
${TR_LANGS.map(l => `<label for="anT_${l}">${esc(t('post.trTitle', { lang: name(l) }))}</label><input id="anT_${l}" lang="${l}">
<label for="anB_${l}">${esc(t('post.trMessage', { lang: name(l) }))}</label><textarea id="anB_${l}" lang="${l}" style="min-height:80px"></textarea>`).join('')}</details>
<button class="sbtn pri" style="margin-top:18px;padding:13px 22px" onclick="${live ? 'livePostAnn()' : 'postAnn()'}">${esc(t('post.publish'))}</button></div>
<div class="box"><h2>${esc(t('post.published'))}</h2><div class="sub">${esc(t('post.publishedSub'))}</div>${live ? (live.list.map(a => annRow(a, true, live.canDelete(a))).join('') || `<div class="empty">${esc(t('ann.empty'))}</div>`) : S.announcements.map(a => annRow(a, true)).join('')}</div></div>`;
}

// ---------- parent ----------
const P = {
home() {
const c = kid(), ua = parentAnns().filter(a => !a.read).length, gr = gradesOf(c);
const avg = Math.round(gr.reduce((a, g) => a + g.p, 0) / gr.length);
const att = attendanceOf(c); const pct = (att.present / (att.present + att.absent) * 100).toFixed(0);
return `${kidBar()}
<div class="welcome"><div class="img" style="background-image:url(../img/${c.division === 'lower' ? '6' : '3'}-800.webp)"></div>
<div class="eyebrow">${esc(t('greet.afternoon'))}</div><h2>${esc(t('home.welcomeParent'))}</h2>
<p>${esc(t('home.studentLine', { name: c.name, grade: gradeTxt(c), id: c.id }))}</p>
<div class="qa"><button onclick="go('doc')">${esc(t('qa.requestCert'))}</button><button onclick="go('msg')">${esc(t('qa.messageTeacher'))}</button><button onclick="go('acad')">${esc(t('qa.viewGrades'))}</button></div></div>
<div class="grid3" style="margin-bottom:24px">
<div class="box kpi"><span>${esc(t('kpi.average'))}</span><b>${avg}%</b><small>${esc(t('kpi.acrossCourses', { n: gr.length }))}</small></div>
<div class="box kpi"><span>${esc(t('kpi.attendance'))}</span><b>${pct}%</b><small>${esc(t('kpi.absences', { n: att.absent }))}</small></div>
<div class="box kpi"><span>${esc(t('kpi.unread'))}</span><b>${ua}</b><small><a href="#" onclick="go('ann');return false">${esc(t('kpi.readNow'))}</a></small></div>
</div>
${c.homeroom ? `<div class="box hr-card"><div class="av" aria-hidden="true">${c.homeroom.ini}</div><div><span class="eyebrow">${esc(t('hr.teacher'))}</span><b>${esc(c.homeroom.name)}</b><small>${esc(t('hr.teacherSub', { grade: gradeTxt(c) }))}</small></div><button class="sbtn" onclick="S.thread=${c.homeroom.thread};go('msg')" aria-label="${esc(t('hr.msg', { name: c.homeroom.name }))}">${esc(t('hr.message'))}</button></div>` : ''}
<div class="grid2">
<div class="box"><h2>${esc(t('home.latestAnn'))}</h2><div class="sub">${esc(t('home.latestAnnSub'))}</div>${parentAnns().slice(0, 3).map(a => annRow(a)).join('')}</div>
<div class="box"><h2>${esc(t('home.upcoming'))}</h2><div class="sub">${esc(t('home.upcomingSub'))}</div><div class="cal">${S.events.filter(e => e.upcoming).map(e => evRow(e)).join('')}</div></div>
</div>`;
},
ann() { return `<div class="box"><h2 class="sr">${esc(t('title.announcements'))}</h2>${parentAnns().map(a => { a.read = true; return annRow(a, true) }).join('') || `<div class="empty">${esc(t('ann.empty'))}</div>`}</div>` },
msg() { return kidBar() + msgView() },
acad() {
const c = kid(), att = attendanceOf(c);
const hr = c.homeroom;
return `${kidBar()}<div class="grid2"><div class="box"><h2>${esc(t('acad.semester'))}</h2><div class="sub">${esc(t('acad.sub', { name: c.name, grade: gradeTxt(c) }))}</div>
${hr ? hrLine(hr.name, `S.thread=${hr.thread};go('msg')`) : ''}
<div class="tbl-wrap"><table class="acadt"><tr><th>${esc(t('th.course'))}</th><th class="col-t">${esc(t('th.teacher'))}</th><th>${esc(t('th.progress'))}</th><th>${esc(t('th.grade'))}</th></tr>
${gradesOf(c).map(g => `<tr><td><b style="font-weight:600">${g.c}</b>${g.updated ? ` <span class="tag green">${esc(t('acad.updated'))}</span>` : ''}</td><td class="col-t" style="color:var(--muted)">${g.t}${hr && g.t === hr.short ? ` <span class="tag gold">${esc(t('msg.homeroom'))}</span>` : ''}</td><td><div class="bar2"><i style="width:${g.p}%"></i></div><small style="color:var(--muted)">${g.p}%</small></td><td class="grade">${g.g}</td></tr>`).join('')}
</table></div></div>
<div><div class="box kpi" style="margin-bottom:18px"><span>${esc(t('kpi.present'))}</span><b>${att.present}</b><small>${esc(t('kpi.daysSemester'))}</small></div>
<div class="box kpi" style="margin-bottom:18px"><span>${esc(t('kpi.absentTardy'))}</span><b>${att.absent} · ${att.tardy}</b><small>${esc(t('kpi.excused', { n: att.excused, date: fmt.day(att.excusedOn) }))}</small>${att.today ? `<small class="today">${esc(t('att.today', { status: t('att.s.' + att.today) }))}</small>` : ''}</div>
<div class="box"><h2>${esc(t('acad.needReport'))}</h2><div class="sub">${esc(t('acad.needReportSub'))}</div><button class="sbtn gold" onclick="go('doc')">${esc(t('acad.requestDoc'))}</button> <button class="sbtn" onclick="unofficialReport()">${esc(t(c.grade >= 9 ? 'acad.unofficialTranscript' : 'acad.unofficialReport'))}</button></div></div></div>`;
},
doc() {
const c = kid();
return `${kidBar()}<div class="grid2">
<div class="box"><h2>${esc(t('doc.requestTitle'))}</h2><div class="sub">${esc(t('doc.requestFor', { name: c.name }))} · ${esc(t('doc.requestSub'))}</div>
<label for="rqType">${esc(t('doc.type'))}</label><select id="rqType">${opts(S.docTypes, 'docType.')}</select>
<div class="row2"><div><label for="rqPurpose">${esc(t('doc.purpose'))}</label><input id="rqPurpose" placeholder="${esc(t('doc.purposePh'))}"></div>
<div><label for="rqCopies">${esc(t('doc.copies'))}</label><select id="rqCopies"><option>1</option><option>2</option><option>3</option></select></div></div>
<div class="row2"><div><label for="rqLang">${esc(t('doc.language'))}</label><select id="rqLang">${opts(['en', 'en_ko', 'en_zh', 'en_es'], 'docLang.')}</select></div>
<div><label for="rqDel">${esc(t('doc.delivery'))}</label><select id="rqDel">${opts(['digital', 'pickup', 'mail'], 'delivery.')}</select></div></div>
<div class="hint">${esc(t('doc.englishNote'))}</div>
<label for="rqNote">${esc(t('doc.notes'))}</label><textarea id="rqNote" placeholder="${esc(t('doc.notesPh'))}"></textarea>
<button class="sbtn pri" style="margin-top:18px;padding:13px 22px" onclick="submitReq()">${esc(t('doc.submit'))}</button>
</div>
<div class="box"><h2>${esc(t('doc.mine'))}</h2><div class="sub">${esc(t('doc.mineSub'))}</div>
${myRequests().slice().reverse().map(r => `<div class="req"><div><h3>${esc(t('docType.' + r.type))}</h3><small>#${r.id} · ${esc(fmt.day(r.date))} · ${esc(r.purpose === null ? t('doc.general') : r.purpose)} · ${esc(t('doc.copiesN', { n: r.copies }))}</small>
${track(r)}<small>${esc(statusTxt(r))}</small>${r.status === 3 ? `<p class="reason">${esc(t('doc.reason', { reason: r.reason }))}</p>` : ''}</div>
<div>${r.status === 2 ? `<button class="sbtn gold" onclick="openDoc(${r.id})">${esc(t('doc.download'))}</button>` : `<span class="tag${r.status === 3 ? ' urgent' : ''}">${esc(statusTxt(r))}</span>`}</div></div>`).join('') || `<div class="empty">${esc(t('doc.emptyMine'))}</div>`}
</div></div>`;
},
sched: () => schDemoView(),
cal: calView
};
function submitReq() {
const v = id => document.getElementById(id).value;
const id = Math.max(...S.requests.map(r => r.id)) + 1;
S.requests.push({ id, student: kid().key, type: v('rqType'), purpose: v('rqPurpose').trim() || null, lang: v('rqLang'), copies: +v('rqCopies'), delivery: v('rqDel'), note: v('rqNote').trim(), date: localISO().slice(0, 10), status: 0 });
toast(t('toast.reqSubmitted')); render();
}

// ---------- teacher ----------
const T = {
sched: () => schTeacherDemoView(),
home() {
const um = myThreads().filter(x => x.unreadT).length;
return `<div class="welcome"><div class="img" style="background-image:url(../img/2-800.webp)"></div>
<div class="eyebrow">${esc(t('t.eyebrow'))}</div><h2>${esc(t('t.welcome'))}</h2><p>${esc(t('t.welcomeSub'))}</p>
<div class="qa"><button onclick="go('att')">${esc(t('qa.attendance'))}</button><button onclick="go('acad')">${esc(t('qa.gradebook'))}</button><button onclick="go('ann')">${esc(t('qa.postNotice'))}</button><button onclick="go('msg')">${esc(t('qa.openMessages'))}</button></div></div>
<div class="grid3" style="margin-bottom:24px">
<div class="box kpi"><span>${esc(t('kpi.students'))}</span><b>${S.gradebook.students.length}</b><small>${esc(t('t.period', { course: S.gradebook.course, n: S.gradebook.period }))}</small></div>
<div class="box kpi"><span>${esc(t('kpi.unreadMsgs'))}</span><b>${um}</b><small>${esc(t('kpi.unreadMsgsSub'))}</small></div>
<div class="box kpi"><span>${esc(t('kpi.noticesPosted'))}</span><b>${S.announcements.length}</b><small>${esc(t('kpi.thisMonth'))}</small></div>
</div>
<div class="box"><h2>${esc(t('post.published'))}</h2><div class="sub">${esc(t('post.publishedSub'))}</div>${S.announcements.slice(0, 3).map(a => annRow(a, true)).join('')}</div>`;
},
ann: postForm,
msg() { return msgView() },
acad: gradebookView,
att: attendanceView,
cal: calView
};

// gradebook: edits go to a draft; Save publishes them to families
const gb = () => S.gbDraft || S.gradebook;
function gradebookView() {
const g = gb();
return `<div class="box"><div class="boxh"><div><h2>${esc(t('t.period', { course: g.course, n: g.period }))}</h2><div class="sub">${esc(t('gb.hint'))}</div></div>
<div class="gbact"><span class="tag" id="gbDirty"${S.gbDraft ? '' : ' hidden'}>${esc(t('gb.unsaved'))}</span><button class="sbtn pri" onclick="saveGrades()">${esc(t('gb.save'))}</button></div></div>
<div class="tbl-wrap"><table class="gb"><tr><th>${esc(t('th.student'))}</th>${g.assignments.map(a => `<th>${esc(a.name)}</th>`).join('')}<th>${esc(t('th.average'))}</th></tr>
${g.students.map(st => { const p = gbAvg(g, st); return `<tr><td><b style="font-weight:600">${esc(st.name)}</b></td>${g.assignments.map(a => `<td><input class="gbin" type="number" inputmode="numeric" min="0" max="100" step="1" value="${st.scores[a.id] ?? ''}" aria-label="${esc(t('gb.cell', { student: st.name, assignment: a.name }))}" oninput="gbInput(this,'${st.key}','${a.id}')"></td>`).join('')}<td class="grade" id="gbavg-${st.key}">${p == null ? '—' : `${p}% · ${letter(p, GB_GRADE)}`}</td></tr>` }).join('')}
</table></div>
<div class="gbadd"><label class="sr" for="gbNew">${esc(t('gb.addPh'))}</label><input id="gbNew" placeholder="${esc(t('gb.addPh'))}" onkeydown="if(event.key==='Enter'&&!event.isComposing)addAssignment()"><button class="sbtn" onclick="addAssignment()">${esc(t('gb.add'))}</button></div></div>`;
}
function gbDraft() { if (!S.gbDraft) S.gbDraft = JSON.parse(JSON.stringify(S.gradebook)); return S.gbDraft }
function gbInput(el, key, aid) {
const d = gbDraft(), st = d.students.find(x => x.key === key), raw = el.value.trim(), n = Number(raw);
const ok = raw === '' || (Number.isFinite(n) && n >= 0 && n <= 100);
el.setAttribute('aria-invalid', String(!ok)); el.classList.toggle('bad', !ok);
if (raw === '') delete st.scores[aid]; else st.scores[aid] = ok ? Math.round(n) : NaN;
const p = ok ? gbAvg(d, st) : null, cell = document.getElementById('gbavg-' + key);
if (cell) cell.textContent = !ok ? '—' : p == null ? '—' : `${p}% · ${letter(p, GB_GRADE)}`;
const dirty = document.getElementById('gbDirty'); if (dirty) dirty.hidden = false;
}
function saveGrades() {
if (!S.gbDraft) { toast(t('gb.saved')); return }
if (S.gbDraft.students.some(st => Object.values(st.scores).some(v => Number.isNaN(v)))) { toast(t('gb.invalid')); return }
const before = Object.fromEntries(S.gradebook.students.map(st => [st.key, gbAvg(S.gradebook, st)]));
S.gradebook = S.gbDraft; S.gbDraft = null;
S.updated.grades = S.updated.grades || {};
S.gradebook.students.forEach(st => { if (gbAvg(S.gradebook, st) !== before[st.key]) S.updated.grades[st.key] = true });
toast(t('gb.saved')); render();
}
function addAssignment() {
const i = document.getElementById('gbNew'), name = i.value.trim();
if (!name) { toast(t('gb.needName')); i.focus(); return }
gbDraft().assignments.push({ id: 'a' + Date.now(), name }); render();
}
// attendance for today: one radio group per student
function attendanceView() {
const g = S.gradebook, saved = S.attLog[today()], d = S.attDraft || (S.attDraft = { ...Object.fromEntries(g.students.map(st => [st.key, 'present'])), ...(saved || {}) });
const n = s => Object.values(d).filter(v => v === s).length;
return `<div class="box"><div class="boxh"><div><h2>${esc(t('att.title'))}</h2><div class="sub">${esc(t('att.sub', { course: t('t.period', { course: g.course, n: g.period }), date: fmt.long(today()) }))}</div></div>
<div class="gbact">${saved ? `<span class="tag green">${esc(t('att.savedTag'))}</span>` : ''}<button class="sbtn" onclick="attAll()">${esc(t('att.all'))}</button><button class="sbtn pri" onclick="saveAtt()">${esc(t('att.save'))}</button></div></div>
<p class="attsum" id="attSum">${esc(t('att.summary', { p: n('present'), a: n('absent'), t: n('tardy'), e: n('excused') }))}</p>
${g.students.map(st => `<fieldset class="attrow"><legend><b>${esc(st.name)}</b></legend><div class="seg">${ATT.map(s => `<label class="s-${s}"><input type="radio" name="att-${st.key}" value="${s}"${d[st.key] === s ? ' checked' : ''} onchange="attSet('${st.key}','${s}')"><span>${esc(t('att.s.' + s))}</span></label>`).join('')}</div></fieldset>`).join('')}
</div>`;
}
function attSet(key, s) {
S.attDraft[key] = s;
const d = S.attDraft, n = x => Object.values(d).filter(v => v === x).length, el = document.getElementById('attSum');
if (el) el.textContent = t('att.summary', { p: n('present'), a: n('absent'), t: n('tardy'), e: n('excused') });
}
function attAll() { Object.keys(S.attDraft).forEach(k => S.attDraft[k] = 'present'); render() }
function saveAtt() { S.attLog[today()] = { ...S.attDraft }; S.attDraft = null; toast(t('att.saved')); render() }

// ---------- accounts & invitations (admin) ----------
const ALL_STUDENTS = () => {
  const m = new Map(S.children.map(c => [c.key, c.name]));
  S.gradebook.students.forEach(s => { if (!m.has(s.key)) m.set(s.key, s.name) });
  return [...m].map(([key, name]) => ({ key, name }));
};
const stuName = k => (ALL_STUDENTS().find(s => s.key === k) || { name: k }).name;
const LANG_OPTS = () => Object.entries(I18N.LANGS).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join('');
function accountsView() {
const roleSel = S.inviteRole || 'parent';
const list = S.accounts.map(a => {
  const st = `<span class="tag ${a.status === 'active' ? 'green' : a.status === 'invited' ? 'gold' : 'urgent'}">${esc(t('acct.status.' + a.status))}</span>`;
  const acts = a.status === 'invited'
    ? `<button class="sbtn" onclick="previewMail(${a.id},'invite')">${esc(t('acct.preview'))}</button><button class="sbtn gold" onclick="openAccept(${a.id})">${esc(t('acct.accept'))}</button><button class="sbtn" onclick="revokeInvite(${a.id})">${esc(t('acct.revoke'))}</button>` : '';
  return `<div class="acct"><div class="acct-m"><b>${esc(a.name)}</b><small>${esc(a.email)} · ${esc(t('role.' + a.role))}${a.students.length ? ' · ' + esc(a.students.map(stuName).join(', ')) : ''}${a.invited ? ' · ' + esc(t('acct.sentOn', { date: fmt.day(a.invited) })) : ''}</small></div><div class="acct-a">${st}${acts}</div></div>`;
}).join('');
return `<div class="grid2">
<div class="box"><h2>${esc(t('acct.inviteTitle'))}</h2><div class="sub">${esc(t('acct.inviteSub'))}</div>
<div class="inq-err" id="invErr" role="alert" hidden></div>
<label for="invName">${esc(t('acct.name'))}</label><input id="invName" autocomplete="off">
<label for="invEmail">${esc(t('acct.email'))}</label><input id="invEmail" type="email" autocomplete="off">
<div class="row2"><div><label for="invRole">${esc(t('acct.role'))}</label><select id="invRole" onchange="S.inviteRole=this.value;document.getElementById('invKids').hidden=this.value!=='parent'">${['parent', 'teacher', 'admin'].map(r => `<option value="${r}"${r === roleSel ? ' selected' : ''}>${esc(t('role.' + r))}</option>`).join('')}</select></div>
<div><label for="invLang">${esc(t('acct.lang'))}</label><select id="invLang">${LANG_OPTS()}</select></div></div>
<fieldset class="invkids" id="invKids"${roleSel === 'parent' ? '' : ' hidden'}><legend>${esc(t('acct.students'))}</legend>${ALL_STUDENTS().map(s => `<label class="chk"><input type="checkbox" value="${s.key}"><span>${esc(s.name)}</span></label>`).join('')}</fieldset>
<button class="sbtn pri" style="margin-top:18px;padding:13px 22px" onclick="sendInvite()">${esc(t('acct.send'))}</button></div>
<div class="box"><h2>${esc(t('acct.listTitle'))}</h2><div class="sub">${esc(t('acct.listSub', { n: S.accounts.length }))}</div>${list}</div></div>
<div class="box" style="margin-top:24px"><div class="boxh"><div><h2>${esc(t('mail.title'))}</h2><div class="sub">${esc(t('mail.sub'))}</div></div>
<div class="mailctl"><label for="mailTpl" class="sr">${esc(t('mail.tpl'))}</label><select id="mailTpl" onchange="previewMail(null,this.value)">${['invite', 'ann', 'msg', 'doc'].map(k => `<option value="${k}"${S.mail.tpl === k ? ' selected' : ''}>${esc(t('mail.t.' + k))}</option>`).join('')}</select>
<label for="mailLang" class="sr">${esc(t('mail.lang'))}</label><select id="mailLang" onchange="S.mail.lang=this.value;renderMail()">${LANG_OPTS()}</select></div></div>
<div id="mailPrev" class="mailprev" aria-live="polite"></div></div>`;
}
function sendInvite() {
const v = id => document.getElementById(id).value.trim();
const name = v('invName'), email = v('invEmail'), role = v('invRole'), lang = v('invLang');
const kids = role === 'parent' ? [...document.querySelectorAll('#invKids input:checked')].map(i => i.value) : [];
const errs = [];
if (!name) errs.push(t('acct.e.name'));
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errs.push(t('acct.e.email'));
else if (S.accounts.some(a => a.email.toLowerCase() === email.toLowerCase() && a.status !== 'revoked')) errs.push(t('acct.e.dup'));
if (role === 'parent' && !kids.length) errs.push(t('acct.e.students'));
const box = document.getElementById('invErr');
if (errs.length) { box.hidden = false; box.textContent = errs.join(' '); return }
const id = Math.max(...S.accounts.map(a => a.id)) + 1;
S.accounts.push({ id, name, email, role, students: kids, lang, status: 'invited', invited: today() });
S.mail = { tpl: 'invite', acct: id, lang: null }; S.inviteRole = null;
toast(t('toast.invited', { email })); render();
}
function revokeInvite(id) { S.accounts.find(a => a.id === id).status = 'revoked'; toast(t('toast.revoked')); render() }
function previewMail(id, tpl) {
if (id) S.mail.acct = id;
if (tpl) S.mail.tpl = tpl;
S.mail.lang = null; // follow the recipient's language
if (S.view !== 'people') go('people'); else render();
document.getElementById('mailPrev').scrollIntoView({ block: 'nearest' });
}
// email preview in the RECIPIENT's language (independent of the UI language)
async function renderMail() {
const box = document.getElementById('mailPrev'); if (!box) return;
const tpl = S.mail.tpl;
const acct = (tpl === 'invite' ? S.accounts.find(a => a.id === S.mail.acct) : null) || S.accounts[0];
const L = S.mail.lang || acct.lang || 'en';
const sel = document.getElementById('mailLang'); if (sel) sel.value = L;
await I18N.loadLang(L);
const T = (k, v) => I18N.tIn(L, k, v), H = s => esc(s);
const first = acct.name;
let subject, lines, cta;
if (tpl === 'invite') {
  subject = T('em.invite.subject'); cta = T('em.invite.cta');
  lines = [T('em.hello', { name: first }), T('em.invite.p1', { role: T('em.role.' + acct.role) }), T('em.invite.p2')];
} else if (tpl === 'ann') {
  const a = S.announcements[0], title = (a.i18n && a.i18n[L] && a.i18n[L].title) || a.title, body = (a.i18n && a.i18n[L] && a.i18n[L].body) || a.body;
  subject = T('em.ann.subject', { title }); cta = T('em.ann.cta');
  lines = [T('em.hello', { name: first }), T('em.ann.p1'), `“${title}” — ${body}`];
} else if (tpl === 'msg') {
  const th = S.threads[0], m = th.msgs[th.msgs.length - 1];
  subject = T('em.msg.subject', { from: th.name }); cta = T('em.msg.cta');
  lines = [T('em.hello', { name: first }), T('em.msg.p1', { from: th.name, student: stuName(th.student) }), `“${m.text}”`];
} else {
  const doc = T('docType.enrollment');
  subject = T('em.doc.subject', { doc }); cta = T('em.doc.cta');
  lines = [T('em.hello', { name: first }), T('em.doc.p1', { doc, student: stuName('grace') }), T('em.doc.p2')];
}
box.innerHTML = `<div class="mail" lang="${L === 'zh' ? 'zh-Hans' : L}">
<dl class="mail-h"><div><dt>${esc(t('mail.from'))}</dt><dd>Cornerstone Christian Academy &lt;office@bvcca.com&gt;</dd></div><div><dt>${esc(t('mail.to'))}</dt><dd>${H(acct.name)} &lt;${H(acct.email)}&gt;</dd></div><div><dt>${esc(t('mail.subject'))}</dt><dd><b>${H(subject)}</b></dd></div></dl>
<div class="mail-b"><div class="mail-brand"><svg viewBox="0 0 44 52" aria-hidden="true"><use href="#crest"/></svg><span>Cornerstone Christian Academy</span></div>
${lines.map(l => `<p>${H(l)}</p>`).join('')}
<span class="mail-cta">${H(cta)}</span>
<p class="mail-f">${H(T('em.footer'))}<br>${H(T('em.why'))}</p></div></div>`;
}
// accept-invitation screen (what the invited person sees after clicking the email link)
let accId = null;
function openAccept(id) {
accId = id; const a = S.accounts.find(x => x.id === id), m = document.getElementById('accModal');
document.getElementById('accForm').innerHTML = `<div class="acc-brand"><svg viewBox="0 0 44 52" aria-hidden="true"><use href="#crest"/></svg><span>${esc(t('brand.portal'))}</span></div>
<h2 id="accTitle">${esc(t('acc.title'))}</h2><p class="acc-lead">${esc(t('acc.welcome', { name: a.name }))} ${esc(t('acc.lead'))}</p>
<div class="inq-err" id="accErr" role="alert" hidden></div>
<label for="accEmail">${esc(t('acct.email'))}</label><input id="accEmail" value="${esc(a.email)}" readonly>
<label for="accPw">${esc(t('acc.pw'))}</label><input id="accPw" type="password" autocomplete="new-password" aria-describedby="accHint"><small class="hint" id="accHint">${esc(t('acc.hint'))}</small>
<label for="accPw2">${esc(t('acc.pw2'))}</label><input id="accPw2" type="password" autocomplete="new-password">
<div class="acc-act"><button type="button" class="sbtn" onclick="closeAccept()">${esc(t('acc.cancel'))}</button><button type="submit" class="sbtn pri">${esc(t('acc.activate'))}</button></div>`;
m._back = document.activeElement; m.classList.add('open'); document.getElementById('accPw').focus();
}
function closeAccept() { const m = document.getElementById('accModal'); m.classList.remove('open'); if (m._back && m._back.focus) m._back.focus() }
function activateAccount(e) {
e.preventDefault();
const pw = document.getElementById('accPw').value, pw2 = document.getElementById('accPw2').value, box = document.getElementById('accErr');
const err = pw.length < 8 ? t('acc.e.short') : pw !== pw2 ? t('acc.e.match') : '';
if (err) { box.hidden = false; box.textContent = err; document.getElementById(pw.length < 8 ? 'accPw' : 'accPw2').focus(); return }
const a = S.accounts.find(x => x.id === accId); a.status = 'active'; delete a.invited;
closeAccept(); toast(t('toast.activated', { name: a.name })); render();
}

// ---------- admin (front office) ----------
const A = {
home() {
const pend = S.requests.filter(r => r.status < 2).length, issued = S.requests.filter(r => r.status === 2).length;
return `<div class="welcome"><div class="img" style="background-image:url(../img/0-800.webp)"></div>
<div class="eyebrow">${esc(t('a.eyebrow'))}</div><h2>${esc(t('a.welcome'))}</h2><p>${esc(t('t.welcomeSub'))}</p>
<div class="qa"><button onclick="go('doc')">${esc(t('qa.reviewRequests'))}</button><button onclick="go('people')">${esc(t('qa.invite'))}</button><button onclick="go('ann')">${esc(t('qa.postNotice'))}</button><button onclick="go('msg')">${esc(t('qa.openMessages'))}</button></div></div>
<div class="grid3" style="margin-bottom:24px">
<div class="box kpi"><span>${esc(t('kpi.pending'))}</span><b>${pend}</b><small>${esc(t('kpi.pendingSub'))}</small></div>
<div class="box kpi"><span>${esc(t('kpi.issued'))}</span><b>${issued}</b><small>${esc(t('kpi.issuedSub'))}</small></div>
<div class="box kpi"><span>${esc(t('kpi.noticesPosted'))}</span><b>${S.announcements.length}</b><small>${esc(t('kpi.thisMonth'))}</small></div>
</div>
<div class="box"><h2>${esc(t('t.queue'))}</h2><div class="sub">${esc(t('t.queueSub'))}</div>${reqQueue()}</div>`;
},
people: accountsView,
doc() { return `<div class="box"><h2>${esc(t('t.allRequests'))}</h2><div class="sub">${esc(t('t.allRequestsSub'))}</div>${reqQueue(true)}</div>` },
ann: postForm,
msg() { return msgView() },
cal: calView
};
function reqQueue(all) {
const list = S.requests.filter(r => all || r.status < 2).slice().reverse();
if (!list.length) return `<div class="empty">${esc(t('t.caughtUp'))}</div>`;
return list.map(r => {
  const c = kidBy(r.student);
  const actions = S.rejecting === r.id
    ? `<div class="rejf"><label for="rj${r.id}" class="sr">${esc(t('a.rejectPh'))}</label><input id="rj${r.id}" placeholder="${esc(t('a.rejectPh'))}"><button class="sbtn" onclick="S.rejecting=null;render()">${esc(t('a.cancel'))}</button><button class="sbtn danger" onclick="reject(${r.id})">${esc(t('a.rejectConfirm'))}</button></div>`
    : r.status === 0 ? `<button class="sbtn" onclick="adv(${r.id})">${esc(t('t.startReview'))}</button><button class="sbtn" onclick="startReject(${r.id})">${esc(t('a.reject'))}</button>`
    : r.status === 1 ? `<button class="sbtn gold" onclick="adv(${r.id})">${esc(t('t.approve'))}</button><button class="sbtn" onclick="startReject(${r.id})">${esc(t('a.reject'))}</button>`
    : r.status === 2 ? `<button class="sbtn" onclick="openDoc(${r.id})">${esc(t('t.preview'))}</button><span class="tag green" style="align-self:center">${esc(t('t.issued'))}</span>`
    : `<span class="tag urgent" style="align-self:center">${esc(t('status.rejected'))}</span>`;
  return `<div class="req"><div><h3>${esc(t('docType.' + r.type))}</h3><small>#${r.id} · ${esc(t('me.parentName'))} · ${esc(c.name)} (${esc(gradeTxt(c))}) · ${esc(r.purpose === null ? t('doc.general') : r.purpose)} · ${esc(t('docLang.' + r.lang))} · ${esc(t('delivery.' + r.delivery))}</small>
${track(r)}<small>${esc(statusTxt(r))}</small>${r.status === 3 ? `<p class="reason">${esc(t('doc.reason', { reason: r.reason }))}</p>` : ''}</div>
<div class="reqa">${actions}</div></div>`;
}).join('');
}
function adv(id) { const r = S.requests.find(x => x.id === id); r.status = Math.min(2, r.status + 1); toast(t(r.status === 2 ? 'toast.issued' : 'toast.inReview')); render() }
function startReject(id) { S.rejecting = id; render(); const i = document.getElementById('rj' + id); if (i) i.focus() }
function reject(id) {
const why = document.getElementById('rj' + id).value.trim();
if (!why) { toast(t('toast.needReason')); return }
const r = S.requests.find(x => x.id === id); r.status = 3; r.reason = why; S.rejecting = null;
toast(t('toast.rejected')); render();
}
function postAnn() {
const v = id => document.getElementById(id).value.trim();
const title = v('anT'), body = v('anB');
if (!title || !body) { toast(t('toast.needTitle')); return }
const i18n = {};
TR_LANGS.forEach(l => { const tt = v('anT_' + l), bb = v('anB_' + l); if (tt || bb) i18n[l] = { title: tt || title, body: bb || body } });
S.announcements.unshift({ id: Date.now(), title, body, i18n, date: localISO().slice(0, 10), cat: v('anC'), aud: v('anA'), read: false });
toast(t('toast.published')); render();
}

// ---------- messages (parent sees the current child's threads; staff see their own) ----------
function msgView() {
const list = myThreads();
if (!list.length) return `<div class="box"><div class="empty">${esc(t('msg.none'))}</div></div>`;
let th = list.find(x => x.id === S.thread); if (!th) { th = list[0]; S.thread = th.id }
if (S.role === 'parent') th.unreadP = false; else th.unreadT = false;
setTimeout(() => { renderNav(); const cb = document.getElementById('cb'); if (cb) cb.scrollTop = cb.scrollHeight }, 0);
const parent = S.role === 'parent', me = parent ? 'parent' : 'staff';
const tname = x => x.nameKey ? t(x.nameKey) : x.name;
const tsub = x => [x.subj, x.subjKey && t(x.subjKey)].filter(Boolean).join(' · ');
const name = x => parent ? tname(x) : t('me.parentName');
const sub = x => parent ? tsub(x) : t('msg.re', { student: kidBy(x.student).name, name: tname(x) });
const avBg = parent ? 'var(--navy3);color:#fff' : 'var(--gold)';
return `<div class="msgs"><div class="th-list">${list.map(x => `<button class="th ${x.id === th.id ? 'on' : ''}"${x.id === th.id ? ' aria-current="true"' : ''} onclick="S.thread=${x.id};render()"><div class="av" style="background:${avBg}">${parent ? x.ini : 'KF'}</div><div style="min-width:0"><b>${esc(name(x))}</b>${parent && x.subjKey === 'msg.homeroom' ? ` <span class="tag gold">${esc(t('msg.homeroom'))}</span>` : ''}<small>${esc(x.msgs[x.msgs.length - 1].text)}</small></div>${unread(x) ? '<span class="dot" aria-hidden="true"></span>' : ''}</button>`).join('')}</div>
<div class="conv"><div class="conv-h"><div class="av" style="background:${avBg}">${parent ? th.ini : 'KF'}</div><div><b>${esc(name(th))}</b><br><small style="color:var(--muted)">${esc(sub(th))}</small></div></div>
<div class="conv-b" id="cb">${th.msgs.map(m => `<div class="bub ${m.from === me ? 'me' : ''}">${esc(m.text)}<small>${esc(msgTime(m.at))}</small></div>`).join('')}</div>
<div class="conv-f"><input id="mIn" placeholder="${esc(t('msg.ph'))}" aria-label="${esc(t('msg.ph'))}" onkeydown="if(event.key==='Enter'&&!event.isComposing)send()"><button class="sbtn pri" onclick="send()">${esc(t('msg.send'))}</button></div></div></div>`;
}
function send() {
const v = document.getElementById('mIn').value.trim(); if (!v) return;
const th = S.threads.find(x => x.id === S.thread);
th.msgs.push({ from: S.role === 'parent' ? 'parent' : 'staff', text: v, at: localISO() });
if (S.role === 'parent') th.unreadT = true; else th.unreadP = true;
render(); toast(t(S.role === 'parent' ? 'toast.sentParent' : 'toast.sentTeacher'));
}

// Issued documents are official English records; only the modal buttons follow the UI language.
// One content model feeds both the on-screen preview (openDoc) and the PDF (js/portal/pdf.js).
function docContent(r) {
const s = kidBy(r.student), type = I18N.en('docType.' + r.type), grade = `Grade ${s.grade}`, school = 'Brazos Valley Cornerstone Christian Academy';
const P = (...parts) => parts.map(x => typeof x === 'string' ? { t: x } : x), B = t => ({ t, b: true });
const bodies = {
  enrollment: [P('This letter certifies that ', B(s.name), ` (Date of Birth: ${s.dob}; Student ID: ${s.id}) is currently enrolled as a full-time student in `, B(grade), ` at ${school} for the 2026–2027 academic year.`),
               P(`${s.name} has been enrolled continuously since ${s.entered} and is in good academic and disciplinary standing.`)],
  attendance: [P('This is to certify that ', B(s.name), ` (Student ID: ${s.id}) has attended ${school} in ${grade} during the Fall Semester 2026, with an attendance rate of 98%.`)],
  goodStanding: [P('This letter confirms that ', B(s.name), `, a ${grade} student (Student ID: ${s.id}), is a student in good standing academically, spiritually and behaviorally at ${school}.`)],
  i20: [P('This letter confirms that ', B(s.name), ` (Date of Birth: ${s.dob}; Student ID: ${s.id}) is enrolled as a full-time student in `, B(grade), ` at ${school}, an SEVP-certified school, for the 2026–2027 academic year.`),
        P(`Questions about this student's F-1 status may be directed to the school office.`)],
  immunization: [P('Enclosed is a copy of the immunization record on file for ', B(s.name), ` (Date of Birth: ${s.dob}; Student ID: ${s.id}), ${grade}, at ${school}.`),
        P('This copy reflects the records on file with the school office as of the date above.')]
};
// report cards and transcripts carry the student's grades (from the live gradebook) and attendance
const gt = gradeTable(s, r.type);
if (gt) { bodies.reportCard = gt.body; bodies.transcript = gt.body }
const ref = `CCA-${r.id}`;
if (r.unofficial) return { ...docBase(), title: (r.type === 'transcript' ? 'UNOFFICIAL TRANSCRIPT' : 'REPORT CARD — UNOFFICIAL COPY'), ref: `${s.id} · unofficial` };
return docBase();
function docBase() { return {
  school, address: '3200 Cavitt Avenue · Bryan, Texas 77801 · (979) 694-8200', date: 'November 20, 2026', ref, type, title: type.replace(/ \(International\)$/, '').toUpperCase(),
  salutation: 'To Whom It May Concern:',
  body: bodies[r.type] || [P('This document certifies the requested record — ', B(type), ' — for ', B(s.name), ` (Student ID: ${s.id}), ${grade}, issued by the Office of the Registrar of ${school}.`)],
  closing: 'Should you require further information, please contact the school office at (979) 694-8200.',
  signer: 'Head of School', signerLine: `Head of School · ${school}`,
  demo: 'Demo document — layout preview only. Not an official record.',
  file: `${r.unofficial ? s.id + '-unofficial' : ref}-${r.type}.pdf`,
  table: gt ? gt.table : null,
  unofficial: !!r.unofficial
} }
}
// grade points: 4.0 scale, +1 for AP, honors and dual credit (5.0), per the school's grading policy
const WEIGHTED = /\b(AP|Honors|Dual Credit)\b/i;
function gradePoints(letter, course) {
  const base = { 'A+': 4, A: 4, 'A-': 4, 'B+': 3, B: 3, 'B-': 3, 'C+': 2, C: 2, 'C-': 2, D: 1, F: 0 }[letter] ?? 0;
  return { u: base, w: base + (WEIGHTED.test(course) && base > 0 ? 1 : 0) };
}
function gradeTable(s, type) {
  if (type !== 'reportCard' && type !== 'transcript') return null;
  const gs = gradesOf(s), att = attendanceOf(s), grade = `Grade ${s.grade}`;
  const P = (...parts) => parts.map(x => typeof x === 'string' ? { t: x } : x), B = t => ({ t, b: true });
  const attLine = `Attendance this semester: ${att.present} days present, ${att.absent} absent (${att.excused} excused), ${att.tardy} tardy.`;
  if (type === 'transcript' && s.grade >= 9) {
    const pts = gs.map(g => gradePoints(g.g, g.c)), credits = gs.length;          // demo: one credit per full-year course
    const gpaU = (pts.reduce((a, x) => a + x.u, 0) / credits).toFixed(2), gpaW = (pts.reduce((a, x) => a + x.w, 0) / credits).toFixed(2);
    return {
      body: [P('This transcript records the coursework of ', B(s.name), ` (Date of Birth: ${s.dob}; Student ID: ${s.id}), ${grade}, at Brazos Valley Cornerstone Christian Academy for the 2026–2027 school year to date.`)],
      table: { cols: ['Course', 'Credit', 'Grade', 'Points'], widths: [0.52, 0.16, 0.16, 0.16],
        rows: gs.map((g, i) => [g.c, '1.0', g.g, pts[i].w.toFixed(1)]),
        foot: [`Credits attempted: ${credits}.0 · GPA ${gpaW} weighted (5.0 scale for AP, honors and dual credit) · ${gpaU} unweighted (4.0)`, attLine] }
    };
  }
  return {
    body: [P('This report card records the grades of ', B(s.name), ` (Student ID: ${s.id}), ${grade}, for the Fall Semester 2026 to date.`)],
    table: { cols: ['Course', 'Teacher', 'Average', 'Grade'], widths: [0.44, 0.28, 0.14, 0.14],
      rows: gs.map(g => [g.c, g.t, `${g.p}%`, g.g]),
      foot: [s.grade >= 6 ? 'Scale: A 90–100 · B 80–89 · C 70–79 · F 69 or below. Major grades 60%, teacher discretion 40%.' : 'Scale: A+ 97–100 · A 94–96 · A- 90–93 · B+ 87–89 · B 84–86 · B- 80–83 · C+ 77–79 · C 74–76 · C- 70–73 · D 66–69 · F 65 or below.', attLine] }
  };
}
// unofficial report card a parent can download straight from Academics (not a certified copy)
function unofficialReport() {
  const c = kid();
  S.tmpReq = { id: 'rc', student: c.key, type: c.grade >= 9 ? 'transcript' : 'reportCard', unofficial: true };
  openDoc('rc');
}
const findReq = id => id === 'rc' ? S.tmpReq : S.requests.find(x => x.id === id);
function openDoc(id) {
const r = findReq(id); if (S.role === 'parent' && !r.unofficial) r.dl = true;
const c = docContent(r), para = runs => `<p>${runs.map(x => x.b ? `<b>${esc(x.t)}</b>` : esc(x.t)).join('')}</p>`;
document.getElementById('doc').innerHTML = `
<div class="doc-actions"><button onclick="closeModal()">${esc(t('docm.close'))}</button><button onclick="window.print()">${esc(t('docm.print'))}</button><button class="pri" onclick="downloadDocPdf(${typeof r.id === 'string' ? `'${r.id}'` : r.id}, this)">${esc(t('docm.pdf'))}</button></div>
<div lang="en" class="cert${c.unofficial ? ' cert-unoff' : ''}">
<svg class="cert-wm" viewBox="0 0 140 200" aria-hidden="true"><use href="#crest"/></svg>
<header class="cert-h"><svg class="cert-crest" viewBox="0 0 140 200" role="img" aria-label="School crest"><use href="#crest"/></svg>
<small class="cert-k">${esc(certSplit(c.school)[0])}</small><b>${esc(certSplit(c.school)[1])}</b><small class="cert-k">Est. 2002 · Bryan, Texas</small>
<i class="cert-orn" aria-hidden="true"><span></span></i></header>
<h2>${esc(c.title)}</h2><p class="cert-office">Office of the Registrar</p>
<dl class="cert-meta"><div><dt>Date</dt><dd>${esc(c.date)}</dd></div><div><dt>Reference</dt><dd>${esc(c.ref)}</dd></div></dl>
${c.unofficial ? '<p class="unoff">FOR FAMILY REFERENCE · NOT A CERTIFIED RECORD</p>' : ''}<div class="cert-b"><p>${esc(c.salutation)}</p>${c.body.map(para).join('')}${c.table ? `<table class="doc-t"><tr>${c.table.cols.map(h => `<th>${esc(h)}</th>`).join('')}</tr>${c.table.rows.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</table>${c.table.foot.map(f => `<p class="doc-foot">${esc(f)}</p>`).join('')}` : ''}
<p>${esc(c.closing)}</p></div>
<div class="sig"><div class="sig-b"><p>Sincerely,</p><div class="sig-n">${esc(c.signer)}</div><p class="sig-l">${esc(c.signerLine)}</p></div>
${c.unofficial ? '' : certSeal()}</div>
<footer class="cert-f"><p>${esc(c.address)} · office@bvcca.com</p><p>${esc(c.demo)}</p></footer></div>`;
openModal();
}
// ---------- printed office forms (statement, application, class roster): one letterhead ----------
// fdHead({ office, title, sub, meta: [[label, value, strong?]] }) and fdFoot(left, right); English only.
const FD_ADDR = ['3200 Cavitt Avenue · Bryan, Texas 77801', '(979) 694-8200 · office@bvcca.com'];
function fdHead(o) {
  return `<header class="fd-h"><div class="fd-brand"><svg viewBox="0 0 140 200" role="img" aria-label="School crest"><use href="#crest"/></svg>
<div><small>Brazos Valley</small><b>Cornerstone Christian Academy</b>${FD_ADDR.map(l => `<span>${esc(l)}</span>`).join('')}</div></div>
<div class="fd-title"><small>${esc(o.office)}</small><h2>${esc(o.title)}</h2>${o.sub ? `<span>${esc(o.sub)}</span>` : ''}</div></header>
${o.meta ? `<dl class="fd-meta">${o.meta.filter(m => m && m[1] != null && m[1] !== '').map(([k, v, strong]) => `<div${strong ? ' class="hl"' : ''}><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}`;
}
const fdFoot = (left, right = '') => `<footer class="fd-f"><span>${esc(left)}</span><span>${esc(right)}</span></footer>`;
const fdDate = iso => new Date(iso.slice(0, 10) + 'T12:00').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

// "Brazos Valley Cornerstone Christian Academy" -> ["Brazos Valley", "Cornerstone Christian Academy"]
const certSplit = name => { const m = name.match(/^(Brazos Valley)\s+(.*)$/); return m ? [m[1], m[2]] : ['', name] };
// the school's gold foil seal (img/seal-cert, built by tools/seal); official copies only
const certSeal = () => '<img class="seal" src="../img/seal-cert.webp" width="360" height="360" alt="Official seal of Brazos Valley Cornerstone Christian Academy">';
function openModal() { const m = document.getElementById('docModal'); m._back = document.activeElement; m.classList.add('open'); m.querySelector('.doc-actions button').focus() }
function closeModal() { const m = document.getElementById('docModal'); m.classList.remove('open'); if (m._back && m._back.focus) m._back.focus() }
addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (document.getElementById('docModal').classList.contains('open')) closeModal();
  if (document.getElementById('accModal').classList.contains('open')) closeAccept();
});

// installable app: register the service worker; offer "Install" where the browser supports it
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; const b = document.getElementById('installBtn'); if (b) b.hidden = false });
function installApp() { if (!installEvt) return; installEvt.prompt(); installEvt.userChoice.finally(() => { installEvt = null; document.getElementById('installBtn').hidden = true }) }
// iPhone/iPad Safari has no install prompt: show the Add-to-Home-Screen hint instead
if (/iphone|ipad|ipod/i.test(navigator.userAgent) && !navigator.standalone) { const h = document.getElementById('iosHint'); if (h) h.hidden = false }

I18N.onChange(() => render());
I18N.init();
