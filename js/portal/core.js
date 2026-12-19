// Gateway Asia · ADVANCE portal — core: demo database, grade engine, shell, router.
// DEMO MODE: all data below is invented and lives in the browser (localStorage "gw.demo.v1").
// In phase 2+ the same view code is pointed at Supabase (see docs/02-data-model.md); grading and
// answer keys then move into SECURITY DEFINER functions — here they sit in KEYS, never in the objects
// handed to student views.
const P = { V: { student: {}, professor: {}, admin: {} }, ACT: {}, me: null, db: null, lang: 'ko', route: [] };
const DAY = 864e5, NOW = Date.now();
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
// seeded demo text is stored as "한국어\u0001English" so it follows the language switch; esc() picks the side
const esc = s => { s = String(s ?? ''); const i = s.indexOf('\u0001'); if (i >= 0) s = P.lang === 'ko' ? s.slice(0, i) : s.slice(i + 1);
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') };
try { P.lang = localStorage.getItem('gw.lang') || 'ko' } catch (e) {}
const T = (k, e) => P.lang === 'ko' ? k : e;
const fd = ts => new Date(ts).toLocaleDateString(P.lang === 'ko' ? 'ko-KR' : 'en-US', { month: 'short', day: 'numeric' });
const fdt = ts => new Date(ts).toLocaleString(P.lang === 'ko' ? 'ko-KR' : 'en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const pct = n => Math.round(n);
const sum = a => a.reduce((x, y) => x + y, 0);
const avg = a => a.length ? sum(a) / a.length : 0;
const uid = p => p + Math.random().toString(36).slice(2, 8);
const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2800) };

/* ---------- icons ---------- */
const IC = {
  home: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z', book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19a2 2 0 0 1 2-2h13',
  task: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9', exam: 'M8 3h8l4 4v14H4V3zM8 12h8M8 16h5', grade: 'M3 20h18M6 20V10M12 20V4M18 20v-7',
  doc: 'M7 3h8l4 4v14H7zM15 3v4h4M10 13h6M10 17h6', cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', users: 'M16 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM21 20v-2a4 4 0 0 0-3-3.9',
  board: 'M4 4h5v16H4zM10 4h5v10h-5zM16 4h4v7h-4z', cap: 'M2 9l10-5 10 5-10 5zM6 11.5V17c0 1.5 3 3 6 3s6-1.5 6-3v-5.5', chart: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
  live: 'M3 6h13v12H3zM16 10l5-3v10l-5-3', bank: 'M4 7c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 7v5c0 1.7 3.6 3 8 3s8-1.3 8-3V7M4 12v5c0 1.7 3.6 3 8 3s8-1.3 8-3v-5',
  bell: 'M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7zM10 20a2 2 0 0 0 4 0', alert: 'M12 4l9 16H3zM12 10v4M12 17.5v.5', more: 'M5 12h.01M12 12h.01M19 12h.01', vid: 'M5 4h14v16H5zM10 9l5 3-5 3z',
  cog: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2-1.2L14 3h-4l-.6 2.6a7 7 0 0 0-2 1.2l-2.3-.9-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-.9a7 7 0 0 0 2 1.2L10 21h4l.6-2.6a7 7 0 0 0 2-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z'
};
const ico = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${IC[n] || IC.more}"/></svg>`;

/* ---------- small charts (inline SVG) ---------- */
const spark = (v, c = '#F2B45A') => { const mx = Math.max(...v, 1), mn = Math.min(...v), w = 100 / (v.length - 1 || 1); const pts = v.map((x, i) => [i * w, 38 - ((x - mn) / ((mx - mn) || 1)) * 32]);
  const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(''); const id = 'g' + Math.random().toString(36).slice(2, 6);
  return `<svg class="sp" viewBox="0 0 100 44" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".35"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs><path d="${d}L100 44L0 44Z" fill="url(#${id})"/><path d="${d}" fill="none" stroke="${c}" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>` };
const ring = (p, s = 64, c = '#F2B45A') => { const r = s / 2 - 6, L = 2 * Math.PI * r; return `<svg width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" role="img" aria-label="${pct(p)}%"><circle cx="${s / 2}" cy="${s / 2}" r="${r}" fill="none" stroke="#e6e8ef" stroke-width="6"/><circle cx="${s / 2}" cy="${s / 2}" r="${r}" fill="none" stroke="${c}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${L * Math.min(p, 100) / 100} ${L}" transform="rotate(-90 ${s / 2} ${s / 2})"/><text x="50%" y="53%" text-anchor="middle" dominant-baseline="middle" font-size="${s / 4.2}" font-weight="700" fill="#16171C">${pct(p)}</text></svg>` };
const hbars = items => { const mx = Math.max(...items.map(i => i[1]), 1); return items.map(i => `<div style="margin:11px 0"><div class="row sp xs"><span>${esc(i[0])}</span><b>${i[2] ?? i[1]}</b></div><div class="pb" style="margin-top:5px"><i style="width:${i[1] / mx * 100}%"></i></div></div>`).join('') };
const area = (vals, labels) => { const mx = Math.max(...vals) * 1.15, w = 600, h = 190, st = w / (vals.length - 1); const pts = vals.map((v, i) => [i * st, h - 24 - v / mx * (h - 40)]); const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto" role="img" aria-label="trend"><defs><linearGradient id="ar" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#F2B45A" stop-opacity=".45"/><stop offset="1" stop-color="#F2B45A" stop-opacity="0"/></linearGradient></defs>${[0, 1, 2, 3].map(i => `<line x1="0" x2="${w}" y1="${20 + i * 48}" y2="${20 + i * 48}" stroke="#eef0f5"/>`).join('')}<path d="${d}L${w} ${h - 24}L0 ${h - 24}Z" fill="url(#ar)"/><path d="${d}" fill="none" stroke="#E58F3A" stroke-width="2.4"/>${pts.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="3.6" fill="#fff" stroke="#E58F3A" stroke-width="2"/><text x="${p[0]}" y="${h - 6}" font-size="11" fill="#6B6F7B" text-anchor="${i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle'}">${esc(labels[i])}</text>`).join('')}</svg>` };

/* ---------- demo database ---------- */
const GRADES = [[93, 'A', 4], [90, 'A-', 3.7], [87, 'B+', 3.3], [83, 'B', 3], [80, 'B-', 2.7], [77, 'C+', 2.3], [73, 'C', 2], [70, 'C-', 1.7], [60, 'D', 1], [0, 'F', 0]]; // scale to confirm [확인]
const letter = s => GRADES.find(g => s >= g[0]);
const VIMEO_DEMO = '76979871'; // placeholder public video; replace with Gateway's own Vimeo IDs

function seed() {
  const T = (k, e) => k + '\u0001' + e; // bilingual marker, resolved by esc() at render time
  const d = n => NOW + n * DAY;
  const S = [['김하준', 'Hajun Kim'], ['이서연', 'Seoyeon Lee'], ['박민재', 'Minjae Park'], ['최지우', 'Jiwoo Choi'], ['정유나', 'Yuna Jung'], ['강도윤', 'Doyun Kang'], ['조수아', 'Sua Cho'], ['윤재현', 'Jaehyun Yoon'], ['임나은', 'Naeun Lim'], ['한지호', 'Jiho Han'], ['오세린', 'Serin Oh'], ['신예준', 'Yejun Shin']];
  const students = S.map((n, i) => ({ id: 'S27' + String(i + 1).padStart(2, '0'), name: n[0], en: n[1], email: `student${i + 1}@example.invalid`, status: i === 9 ? 'leave' : i === 10 ? 'completed' : 'active', admitted: '2027-01-1' + (i % 9), goal: [24, 12, 48, 24, 24, 12, 48, 24, 24, 24, 12, 24][i], coh: i < 6 ? 1 : 2, phone: '010-0000-' + String(1000 + i * 37), note: '', hist: [{ at: d(-90), to: 'active', why: T('입학', 'Admitted') }] }));
  students[9].hist.push({ at: d(-20), to: 'leave', why: '개인 사정 (데모)' });
  const profs = [{ id: 'P01', name: '박성호 교수', en: 'Prof. Sungho Park', title: '신약학', email: 'prof1@example.invalid' }, { id: 'P02', name: '이은혜 교수', en: 'Prof. Eunhye Lee', title: '구약학', email: 'prof2@example.invalid' }, { id: 'P03', name: '정요한 교수', en: 'Prof. Johan Jung', title: '실천신학', email: 'prof3@example.invalid' }];
  const courses = [['ADV101', '성경 개론', 'Bible Survey', 3, 'christian'], ['ADV110', '구약개관', 'Old Testament Survey', 3, 'christian'], ['ADV120', '신약개관', 'New Testament Survey', 3, 'christian'], ['ADV201', '조직신학 입문', 'Intro to Systematic Theology', 3, 'christian'], ['ADV210', '교회사 개관', 'Church History Survey', 3, 'christian'], ['ADV301', '설교의 기초', 'Foundations of Preaching', 3, 'ministry'], ['ADV310', '리더십 원리', 'Principles of Leadership', 3, 'leadership'], ['ADV320', '선교학 입문', 'Intro to Missiology', 3, 'ministry']]
    .map(c => ({ id: c[0], ko: c[1], en: c[2], credits: c[3], kind: c[4] }));
  const W = { att: 10, hw: 30, mid: 30, fin: 30 };
  const offs = [['o1', 'ADV110', 'P02', 30, 'online'], ['o2', 'ADV120', 'P01', 30, 'online'], ['o3', 'ADV301', 'P03', 12, 'hybrid'], ['o4', 'ADV310', 'P03', 25, 'online'], ['o5', 'ADV201', 'P01', 20, 'online']]
    .map((o, i) => ({ id: o[0], course: o[1], prof: o[2], term: '2027-1', cap: o[3], mode: o[4], weights: { ...W }, syllabus: '', submitted: false, color: ['#3a2a1a,#c7783a', '#1b2140,#4a63c9', '#2a1b3a,#8a4fc9', '#12332c,#2fa57a', '#3a1b1b,#c9524a'][i], meet: [[1, 19, 21], [2, 19, 21], [3, 18, 20], [4, 19, 21], [5, 10, 12]][i] }));
  const mods = [], lessons = [];
  offs.forEach(o => ['창조와 언약', '약속과 구원', '왕국과 선지자', '회복과 소망'].forEach((t, m) => {
    const mid = `${o.id}m${m + 1}`; mods.push({ id: mid, off: o.id, pos: m + 1, title: T(`${m + 1}주차 — ${t}`, `Week ${m + 1} — ${t}`), opens: d((m - 2) * 7) });
    [1, 2].forEach(l => lessons.push({ id: `${mid}l${l}`, mod: mid, off: o.id, pos: l, title: `${t} · ${l}`, vimeo: VIMEO_DEMO, min: 24 + l * 7 + m * 3, files: l === 1 ? [`${t}-notes.pdf`] : [] }));
  }));
  const enr = []; const en = (s, o) => enr.push({ sid: s, off: o, status: 'enrolled', final: null });
  students.forEach((s, i) => { if (s.status === 'leave') return; ['o1', 'o2'].forEach(o => en(s.id, o)); if (i % 2 === 0) en(s.id, 'o3'); if (i % 3 === 0) en(s.id, 'o4'); if (i % 4 === 1) en(s.id, 'o5') });
  const prog = {}; // sid|lessonId -> watched %
  enr.forEach(e => { const si = students.findIndex(s => s.id === e.sid); lessons.filter(l => l.off === e.off).forEach((l, k) => { const mi = mods.find(m => m.id === l.mod).pos; if (mods.find(m => m.id === l.mod).opens > NOW) return;
    const lag = si % 5 === 3; prog[e.sid + '|' + l.id] = lag ? (k < 2 ? 100 : k < 3 ? 35 : 0) : (si % 7 === 0 ? [100, 100, 96, 80, 40][k] ?? 0 : mi < 3 ? 100 : [90, 60][k % 2]) }) });
  const assigns = [], subs = [];
  offs.forEach(o => { assigns.push({ id: o.id + 'a1', off: o.id, title: T('독후감 — 핵심 개념 정리', 'Reading response — key concepts'), due: d(-6), points: 100, late: true, penalty: 10, pub: true, text: T('수업 교재 1–3장을 읽고 A4 2매 이내로 정리하세요.', 'Read chapters 1–3 and summarise in up to two pages.') });
    assigns.push({ id: o.id + 'a2', off: o.id, title: T('중간 레포트 — 말씀 적용', 'Mid-term paper — application'), due: d(5), points: 100, late: false, penalty: 0, pub: true, text: T('한 단락의 본문을 택해 사역 현장에 적용하는 레포트 (A4 3매).', 'Choose a passage and apply it to your ministry (3 pages).') }) });
  enr.forEach(e => { const si = students.findIndex(s => s.id === e.sid); if (si % 6 === 5) return; subs.push({ id: uid('u'), a: e.off + 'a1', sid: e.sid, body: T('(데모 제출물) 핵심 개념을 정리했습니다.', '(demo submission) Key concepts summarised.'), file: 'report.pdf', at: d(-7 + (si % 3)), late: si % 6 === 4, score: 72 + ((si * 7 + e.off.length * 3) % 27), feedback: T('핵심을 잘 짚었습니다. 인용 출처를 보강하세요.', 'Good grasp of the core ideas; strengthen citations.'), released: true }) });
  const questions = [], KEYS = {};
  const q = (id, off, type, prompt, options, ans, pts = 10) => { questions.push({ id, off, type, prompt, options, points: pts }); KEYS[id] = ans };
  q('q1', 'o1', 'mc', T('창세기에서 하나님이 아브라함과 맺으신 언약의 표징은?', 'In Genesis, what is the sign of God’s covenant with Abraham?'), [T('무지개', 'The rainbow'), T('할례', 'Circumcision'), T('안식일', 'Sabbath'), T('유월절', 'Passover')], 1);
  q('q2', 'o1', 'tf', T('시내산 언약은 출애굽 이전에 주어졌다.', 'The Sinai covenant was given before the Exodus.'), null, false);
  q('q3', 'o1', 'multi', T('오경에 속하는 책을 모두 고르세요.', 'Select all books of the Pentateuch.'), ['Genesis', 'Joshua', 'Leviticus', 'Deuteronomy'], [0, 2, 3]);
  q('q4', 'o1', 'short', T('“여호와는 나의 ○○시니 내가 부족함이 없으리로다” 빈칸의 단어는?', 'Psalm 23: “The Lord is my ___; I shall not want.”'), null, ['목자', 'shepherd']);
  q('q5', 'o1', 'essay', T('언약 개념이 구약 전체에서 어떻게 전개되는지 서술하세요.', 'Describe how the covenant theme develops across the Old Testament.'), null, null, 20);
  q('q6', 'o2', 'mc', T('사복음서에 속하지 않는 책은?', 'Which is NOT a Gospel?'), ['Matthew', 'Mark', 'Acts', 'John'], 2);
  q('q7', 'o2', 'tf', T('바울은 로마서를 고린도에서 썼다는 견해가 일반적이다.', 'Romans is commonly thought to have been written from Corinth.'), null, true);
  const exams = [
    { id: 'e1', off: 'o1', kind: 'quiz', title: T('퀴즈 1 — 언약', 'Quiz 1 — Covenant'), opens: d(-1), closes: d(6), limit: 10, tries: 2, shuffle: true, release: 'full', qids: ['q1', 'q2', 'q3', 'q4', 'q5'], pub: true },
    { id: 'e2', off: 'o1', kind: 'midterm', title: T('중간고사', 'Midterm exam'), opens: d(4), closes: d(5), limit: 60, tries: 1, shuffle: true, release: 'score', qids: ['q1', 'q2', 'q3'], pub: true },
    { id: 'e3', off: 'o2', kind: 'quiz', title: T('퀴즈 1 — 복음서', 'Quiz 1 — Gospels'), opens: d(-2), closes: d(3), limit: 8, tries: 1, shuffle: false, release: 'score', qids: ['q6', 'q7'], pub: true }];
  const attempts = [];
  const sid1 = students[0].id; attempts.push({ id: 'at0', ex: 'e3', sid: sid1, start: d(-1.5), deadline: d(-1.5) + 8 * 6e4, submitted: d(-1.5) + 5 * 6e4, ans: { q6: 2, q7: true }, score: 20, status: 'graded' });
  students.forEach((s, i) => { if (i > 0 && i % 2 === 1 && s.status === 'active') attempts.push({ id: 'at' + i, ex: 'e3', sid: s.id, start: d(-1), deadline: d(-1) + 48e4, submitted: d(-1) + 3e5, ans: { q6: i % 4 === 1 ? 2 : 0, q7: true }, score: i % 4 === 1 ? 20 : 10, status: 'graded' }) });
  const ann = [{ id: 'n1', title: T('2027 봄학기 개강 안내', 'Spring 2027 term begins'), body: T('첫 주 강의가 공개되었습니다. Vimeo 영상은 포털 안에서 시청해 주세요.', 'Week 1 lectures are live. Please watch the Vimeo videos inside the portal.'), at: d(-10), aud: 'all' }, { id: 'n2', title: T('구약개관 퀴즈 1 안내', 'OT Survey Quiz 1'), body: T('제한 시간 10분, 2회까지 응시할 수 있습니다.', '10 minutes; two attempts allowed.'), at: d(-1), aud: 'o1' }, { id: 'n3', title: T('수강 정정 기간', 'Add/drop period'), body: T('수강 정정은 개강 후 2주까지 행정실에서 처리합니다.', 'Add/drop is handled by the office through week 2.'), at: d(-8), aud: 'all' }];
  const events = [{ id: 'v1', title: T('개강', 'Term begins'), at: d(-14), kind: 'term' }, { id: 'v2', title: T('수강 정정 마감', 'Add/drop deadline'), at: d(0), kind: 'term' }, { id: 'v3', title: T('구약개관 중간고사', 'OT Survey midterm'), at: d(4), kind: 'exam' }, { id: 'v4', title: T('성적 제출 마감', 'Grades due'), at: d(60), kind: 'term' }, { id: 'v5', title: T('ADVANCE 오리엔테이션 (Zoom)', 'ADVANCE orientation (Zoom)'), at: d(2), kind: 'live' }];
  const live = [{ id: 'l1', off: 'o1', at: d(0) + 2 * 36e5, title: T('구약개관 Q&A', 'OT Survey Q&A'), link: '' }, { id: 'l2', off: 'o3', at: d(1) + 6 * 36e5, title: T('설교 실습', 'Preaching lab'), link: '' }, { id: 'l3', off: 'o4', at: d(3) + 5 * 36e5, title: T('리더십 토론', 'Leadership seminar'), link: '' }];
  const stages = ['inquiry', 'applied', 'docs', 'interview', 'admitted', 'enrolled'];
  const apps = [['정서진', 'inquiry'], ['문가은', 'inquiry'], ['배도현', 'applied'], ['류하린', 'applied'], ['송지안', 'docs'], ['권민호', 'interview'], ['남유진', 'admitted'], ['홍태윤', 'enrolled']].map((a, i) => ({ id: 'ap' + i, name: a[0], stage: a[1], area: ['설교', '선교', '리더십', '청소년 사역'][i % 4], church: T('데모 교회', 'Demo Church'), at: d(-i * 2 - 1) }));
  const docs = [{ id: 'd1', sid: students[0].id, type: 'transcript', status: 'pending', at: d(-1) }, { id: 'd2', sid: students[1].id, type: 'enrollment', status: 'pending', at: d(-2) }, { id: 'd3', sid: students[2].id, type: 'enrollment', status: 'issued', at: d(-9) }];
  const trend = [14, 16, 19, 22, 21, 27, 32, 35];
  return { v: 1, students, profs, courses, offs, mods, lessons, enr, prog, assigns, subs, questions, KEYS, exams, attempts, ann, events, live, apps, stages, docs, trend, accounts: [] };
}
function load() { try { const x = JSON.parse(localStorage.getItem('gw.demo.v1')); if (x && x.v === 1) { x.students.forEach((s, i) => { if (s.coh === undefined) s.coh = i < 6 ? 1 : 2 }); return x } } catch (e) {} return seed() }
function save() { try { localStorage.setItem('gw.demo.v1', JSON.stringify(P.db)) } catch (e) {} }

/* ---------- lookups + grade engine ---------- */
const Q = {
  student: id => P.db.students.find(s => s.id === id), prof: id => P.db.profs.find(p => p.id === id), course: id => P.db.courses.find(c => c.id === id),
  off: id => P.db.offs.find(o => o.id === id), offCourse: o => Q.course(Q.off(o).course), cname: o => { const c = Q.offCourse(o); return T(c.ko, c.en) },
  pname: id => { const p = Q.prof(id); return p ? T(p.name, p.en) : '' }, sname: id => { const s = Q.student(id); return s ? T(s.name, s.en) : '' },
  enrolled: oid => P.db.enr.filter(e => e.off === oid && e.status === 'enrolled'), mine: sid => P.db.enr.filter(e => e.sid === sid && e.status === 'enrolled').map(e => e.off),
  lessons: oid => P.db.lessons.filter(l => l.off === oid), mods: oid => P.db.mods.filter(m => m.off === oid).sort((a, b) => a.pos - b.pos),
  watch: (sid, lid) => P.db.prog[sid + '|' + lid] || 0, open: m => m.opens <= NOW
};
const statusLbl = { active: ['재학', 'Active', 'ok'], leave: ['휴학', 'On leave', 'warn'], withdrawn: ['제적', 'Withdrawn', 'bad'], completed: ['수료', 'Completed', 'blue'], graduated: ['졸업', 'Graduated', 'blue'] };
const stChip = s => { const l = statusLbl[s]; return `<span class="chip ${l[2]}">${T(l[0], l[1])}</span>` };
function watchPct(sid, oid) { const ls = Q.lessons(oid).filter(l => Q.open(Q.mods(oid).find(m => m.id === l.mod))); return ls.length ? avg(ls.map(l => Q.watch(sid, l.id))) : 0 }
function examBest(sid, oid, kind) { const ex = P.db.exams.filter(e => e.off === oid && e.kind === kind); if (!ex.length) return null; const xs = ex.map(e => { const at = P.db.attempts.filter(a => a.ex === e.id && a.sid === sid && a.status === 'graded'); const max = sum(e.qids.map(i => P.db.questions.find(q => q.id === i).points)); return at.length ? Math.max(...at.map(a => a.score)) / max * 100 : null }).filter(x => x !== null); return xs.length ? avg(xs) : null }
function hwScore(sid, oid) { const as = P.db.assigns.filter(a => a.off === oid && a.pub); const xs = as.map(a => { const s = P.db.subs.filter(u => u.a === a.id && u.sid === sid).sort((x, y) => y.at - x.at)[0]; if (s && s.released && s.score != null) return s.score / a.points * 100; if (!s && a.due < NOW) return 0; return null }).filter(x => x !== null); return xs.length ? avg(xs) : null }
function calc(sid, oid) { const o = Q.off(oid), w = o.weights; const part = { att: watchPct(sid, oid), hw: hwScore(sid, oid), mid: examBest(sid, oid, 'midterm'), fin: examBest(sid, oid, 'final') };
  let tw = 0, ts = 0; Object.keys(w).forEach(k => { if (part[k] !== null) { tw += w[k]; ts += w[k] * part[k] } }); const total = tw ? ts / tw : null; const L = total === null ? null : letter(total); return { ...part, total, letter: L && L[1], gp: L && L[2] } }
function credits(sid) { const done = P.db.enr.filter(e => e.sid === sid && e.final && e.final.gp > 0); const cr = sum(done.map(e => Q.offCourse(e.off).credits)); const gpts = sum(done.map(e => e.final.gp * Q.offCourse(e.off).credits)); return { cr, gpa: cr ? gpts / cr : null } }

/* ---------- shell ---------- */
const NAV = {
  student: [['dashboard', '대시보드', 'Dashboard', 'home'], ['courses', '내 과목', 'My courses', 'book'], ['assignments', '과제', 'Assignments', 'task'], ['exams', '시험', 'Exams', 'exam'], ['grades', '성적·학적', 'Grades & record', 'grade'], ['documents', '증명서', 'Documents', 'doc'], ['calendar', '일정·공지', 'Calendar & news', 'cal']],
  professor: [['dashboard', '대시보드', 'Dashboard', 'home'], ['courses', '내 과목', 'My courses', 'book'], ['bank', '문제은행', 'Question bank', 'bank'], ['videos', 'Vimeo 영상', 'Vimeo library', 'vid'], ['berea', '베뢰아', 'Berea', 'users'], ['calendar', '일정·공지', 'Calendar & news', 'cal']],
  admin: [['dashboard', '대시보드', 'Dashboard', 'home'], ['@', '학생·입학', 'People & admissions'], ['admissions', '입학 보드', 'Admissions', 'board'], ['students', '학적·학생', 'Students', 'users'], ['faculty', '교수·계정', 'Faculty & accounts', 'cap'], ['@', '학사', 'Academics'], ['catalog', '교과목·과정', 'Catalog & programs', 'book'], ['offerings', '개설강좌·수강', 'Offerings & enrollment', 'cal'], ['live', '라이브 수업', 'Live classes', 'live'], ['attendance', '출결·학습경고', 'Attendance & alerts', 'alert'], ['grades', '성적 확정', 'Grade finalisation', 'grade'], ['audit', '졸업 사정', 'Degree audit', 'cap'], ['graduation', '졸업 신청', 'Graduation', 'cap'], ['@', '운영', 'Operations'], ['documents', '증명서 발급', 'Documents', 'doc'], ['notices', '공지·일정', 'Notices & calendar', 'bell'], ['reports', '리포트', 'Reports', 'chart']]
};
const TABS = { student: ['dashboard', 'courses', 'assignments', 'exams', 'grades'], professor: ['dashboard', 'courses', 'bank', 'videos', 'calendar'], admin: ['dashboard', 'admissions', 'students', 'offerings', 'attendance'] };
// a real admin account also gets the live academic-structure screen (js/portal/live.js)
const LIVE_TABS = ['dashboard', 'academics', 'finals', 'comms', 'admissions'];
const liveNav = r => r === 'admin' && P.me.live ? [...NAV.admin.slice(0, 6), ['academics', '학사 구조 (실제)', 'Academic structure (live)', 'book'], ['finals', '성적 확정 (실제)', 'Final grades (live)', 'grade'], ['syllabi', '강의계획서 승인', 'Syllabus approval', 'doc'], ['fees', '수수료 집계', 'Fee tally', 'chart'], ['budget', '센터 예산', 'Center budget', 'chart'], ['instructors', '강사 등록 신청', 'Instructor applications', 'users'], ['comms', '공지·증명서 (실제)', 'Notices & documents (live)', 'cal'], ...NAV.admin.slice(6)] : NAV[r];
const ROLE_LBL = { student: ['학생', 'Student'], professor: ['교수', 'Faculty'], admin: ['행정실', 'Academic office'] };
function badge(id) { const r = P.me.role; if (P.me.live && r !== 'admin') return 0; if (r === 'admin') { if (id === 'admissions') return P.db.apps.filter(a => ['applied', 'docs'].includes(a.stage)).length; if (id === 'documents') return P.db.docs.filter(d => d.status === 'pending').length }
  if (r === 'professor' && id === 'courses') return P.db.subs.filter(u => P.db.offs.find(o => o.id === P.db.assigns.find(a => a.id === u.a).off).prof === P.me.id && u.score == null).length;
  if (r === 'student' && id === 'assignments') return P.db.assigns.filter(a => a.pub && Q.mine(P.me.id).includes(a.off) && a.due > NOW && !P.db.subs.some(u => u.a === a.id && u.sid === P.me.id)).length; return 0 }
function shell(title, body, active) {
  const r = P.me.role, nav = liveNav(r), name = P.me.live && P.me.name ? P.me.name : r === 'admin' ? T('행정실', 'Academic office') : r === 'professor' ? Q.pname(P.me.id) : Q.sname(P.me.id);
  const side = nav.map(n => { if (n[0] === '@') return `<div class="grp">${T(n[1], n[2])}</div>`; const b = badge(n[0]); return `<a class="nv${n[0] === active ? ' on' : ''}" href="#/${n[0]}"${n[0] === active ? ' aria-current="page"' : ''}>${ico(n[3])}<span>${T(n[1], n[2])}</span>${b ? `<span class="bd">${b}</span>` : ''}</a>` }).join('');
  const tabs = (r === 'admin' && P.me.live ? LIVE_TABS : TABS[r]).map(id => { const n = nav.find(x => x[0] === id); return `<a href="#/${id}" class="${id === active ? 'on' : ''}">${ico(n[3])}<span>${T(n[1], n[2])}</span></a>` }).join('');
  return `<div class="app"><aside class="side" aria-label="Menu"><a class="brand lg" href="../" aria-label="Gateway Seminary · ADVANCE"><img src="../img/logo-gateway.svg" alt="" width="105" height="34"><small>ADVANCE</small></a>${side}
<div class="me"><div class="av">${esc(name[0])}</div><div style="min-width:0"><b style="display:block;font-size:13px;color:#fff">${esc(name)}</b><button data-act="logout" style="font-size:12px;color:#8e93a6">${T('로그아웃', 'Sign out')}</button></div></div></aside>
<div class="main"><header class="top"><h1>${title}</h1><span class="chip acc">${T(...ROLE_LBL[r])}</span><div class="lang" role="group" aria-label="Language"><button data-act="lang" data-l="ko" aria-pressed="${P.lang === 'ko'}">한</button><button data-act="lang" data-l="en" aria-pressed="${P.lang === 'en'}">EN</button></div></header>
<div class="view" id="view" tabindex="-1">${body}</div></div><nav class="tabbar" aria-label="Tabs">${tabs}</nav></div>`;
}

/* ---------- modal ---------- */
P.modal = (html, o = {}) => { P.close(); const ov = document.createElement('div'); ov.className = 'ov' + (o.drawer ? ' dr' : ''); ov.id = 'ov'; ov.innerHTML = `<div class="md${o.wide ? ' wide' : ''}" role="dialog" aria-modal="true">${html}</div>`; ov.addEventListener('mousedown', e => { if (e.target === ov) P.close() }); document.body.appendChild(ov); const f = ov.querySelector('input,select,textarea,button:not(.x)'); f && f.focus() };
P.close = () => { const o = $('#ov'); o && o.remove() };
addEventListener('keydown', e => { if (e.key === 'Escape') P.close() });
const COHORTS = [{ n: 1, ko: '1기', en: 'Cohort 1' }, { n: 2, ko: '2기', en: 'Cohort 2' }];   // demo only; the real database has its own cohorts table
const cohLbl = n => { const c = COHORTS.find(x => x.n === n); return c ? T(c.ko, c.en) : '–' };
const mdHead = t => `<h2>${t}<button class="x" data-act="close" aria-label="Close">✕</button></h2>`;

/* ---------- login ---------- */
function loginView() {
  return `<div class="login"><div class="art">
<a class="brand lg" href="../" style="position:absolute;left:36px;top:30px" aria-label="Gateway Seminary · ADVANCE"><img src="../img/logo-gateway.svg" alt="" width="105" height="34"><small>ADVANCE</small></a>
<h2 class="d">${T('강의실이<br>어디든, 같은 교실.', 'Wherever you are,<br>one classroom.')}</h2><p class="lead" style="color:#cfd2dc">${T('학생·교수·행정실이 함께 쓰는 통합 학사·강의 시스템', 'One academic system for students, faculty and the office')}</p></div>
<div class="card"><div class="box"><h1 class="d" style="font-size:30px;color:var(--ink)">${T('포털 로그인', 'Portal sign-in')}</h1><p class="mute sm" style="margin:8px 0 18px">${T('초대받은 계정으로만 로그인합니다. (공개 가입 없음)', 'Invitation-only accounts. No public sign-up.')}</p>
<form class="frm" data-submit="loginReal"><label class="fl">${T('이메일 또는 학번', 'Email or student ID')}<input class="in" type="text" name="email" autocomplete="username" autocapitalize="none" spellcheck="false" required placeholder="name@example.org"></label><label class="fl">${T('비밀번호', 'Password')}<input class="in" type="password" name="pw" autocomplete="current-password" required></label><button class="btn dk" ${P.sb ? '' : 'disabled'}>${P.checking ? T('확인 중…', 'Checking…') : T('로그인', 'Sign in')}</button><button type="button" class="btn xs line" data-act="forgot" ${P.sb ? '' : 'disabled'}>${T('비밀번호를 잊으셨나요?', 'Forgot password?')}</button>${P.msg ? `<div class="callout">${esc(P.msg)}</div>` : ''}</form>
<div class="row" style="margin:22px 0 4px"><hr style="flex:1;border:0;border-top:1px solid var(--lineD)"><span class="xs mute">${T('데모 체험 — 가짜 데이터', 'Try the demo — fake data')}</span><hr style="flex:1;border:0;border-top:1px solid var(--lineD)"></div>
<button class="roleb" data-act="demo" data-role="student"><span class="av">${T('학', 'S')}</span><div><b>${T('학생으로 체험', 'Student')}</b><span>${T('강의 시청 · 과제 · 시험 · 성적', 'Lectures · reports · exams · grades')}</span></div></button>
<button class="roleb" data-act="demo" data-role="professor"><span class="av">${T('교', 'F')}</span><div><b>${T('교수로 체험', 'Faculty')}</b><span>${T('강의 구성 · 채점 · 시험 출제 · 성적부', 'Lessons · grading · exams · gradebook')}</span></div></button>
<button class="roleb" data-act="demo" data-role="admin"><span class="av">${T('행', 'O')}</span><div><b>${T('행정실로 체험', 'Academic office')}</b><span>${T('입학 · 학적 · 수강 · 출결 · 성적 확정', 'Admissions · records · attendance · grades')}</span></div></button>
</div></div></div>`;
}

/* ---------- router + actions ---------- */
function setPwView() {
  return `<div class="login" style="grid-template-columns:1fr"><div class="card"><div class="box"><h1 class="d" style="font-size:28px;color:var(--ink)">${T('비밀번호 설정', 'Set your password')}</h1><p class="mute sm" style="margin:8px 0 18px">${T('처음 로그인하거나 비밀번호를 재설정합니다. 8자 이상.', 'First sign-in or password reset. At least 8 characters.')}</p><form class="frm" data-submit="savePw"><label class="fl">${T('새 비밀번호', 'New password')}<input class="in" type="password" name="pw" minlength="8" autocomplete="new-password" required></label><button class="btn dk">${T('저장하고 시작', 'Save and continue')}</button>${P.msg ? `<div class="callout">${esc(P.msg)}</div>` : ''}</form></div></div></div>`;
}
function render() {
  const app = $('#app'); P.close();
  const bar = $('.demo-bar span'); if (bar) bar.textContent = P.me && P.me.live ? T(P.me.role === 'admin' ? '실제 계정 — ‘학사 구조’·‘성적 확정’·‘공지·증명서’(실제) 화면만 실제 DB이고, 나머지 화면은 아직 데모 데이터입니다' : '실제 계정 — 대시보드·내 과목·과제·시험·성적·일정·공지·증명서는 실제 데이터이고, 나머지 화면은 아직 연결 전입니다', P.me.role === 'admin' ? 'Real account — only “Academic structure”, “Final grades” and “Notices & documents” (live) use the real database; other screens are still demo data' : 'Real account — dashboard, courses, assignments, exams, grades, calendar and documents use real data; the other screens are not connected yet') : T('데모 모드 — 모든 데이터는 가짜이며 이 브라우저에만 저장됩니다', 'Demo mode: fake data, stored in this browser only');
  if (P.setPw) { app.innerHTML = setPwView(); return }
  if (!P.me) { app.innerHTML = loginView(); document.title = 'Portal · Gateway Asia ADVANCE'; return }
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean); if (!parts.length) parts.push('dashboard'); P.route = parts;
  const V = P.V[P.me.role][parts[0]] || P.V[P.me.role].dashboard; const r = V(parts.slice(1));
  app.innerHTML = shell(r.title, r.html, P.V[P.me.role][parts[0]] ? parts[0] : 'dashboard'); document.title = r.title + ' · Gateway Asia'; r.after && r.after();
  if (!r.keepScroll) scrollTo(0, 0);
}
P.render = render;
P.go = h => { if (location.hash === '#/' + h) render(); else location.hash = '#/' + h };
addEventListener('hashchange', () => { if (P.me) render() });
document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (!el) return; const f = P.ACT[el.dataset.act]; if (f) { if (el.tagName === 'A' && el.getAttribute('href') && !el.getAttribute('href').startsWith('#')) return; e.preventDefault(); f(el, e) } });
document.addEventListener('submit', e => { const f = e.target.closest('form[data-submit]'); if (f) { e.preventDefault(); const a = P.ACT[f.dataset.submit]; a && a(f, e) } });
document.addEventListener('input', e => { const el = e.target.closest('[data-input]'); if (el) P.ACT[el.dataset.input](el, e) });
document.addEventListener('change', e => { const el = e.target.closest('[data-change]'); if (el) P.ACT[el.dataset.change](el, e) });
// A student number (no @) signs in with an internal address; protected students have no real e-mail. Same rule as the create-protected-student function.
// Print one part of the portal: copy it into a sheet that the print stylesheet shows alone.
P.printSheet = el => { if (!el) return window.print(); const d = document.createElement('div'); d.id = 'printSheet'; d.innerHTML = el.outerHTML; document.body.appendChild(d); document.body.classList.add('pr-on');
  const done = () => { document.body.classList.remove('pr-on'); d.remove(); window.removeEventListener('afterprint', done) }; window.addEventListener('afterprint', done); window.print() };
const loginEmail = v => { v = String(v || '').trim(); return v.includes('@') ? v : v.toLowerCase() + '@id.example.org' };
Object.assign(P.ACT, {
  close: () => P.close(),
  lang: el => { P.lang = el.dataset.l; try { localStorage.setItem('gw.lang', P.lang) } catch (e) {} if (P.me && !P.db.seededLang) { /* seed strings stay in the language they were created in; labels re-render */ } document.documentElement.lang = P.lang; render() },
  demo: el => { const role = el.dataset.role; P.me = { role, id: role === 'student' ? P.db.students[0].id : role === 'professor' ? 'P01' : 'admin' }; try { sessionStorage.setItem('gw.me', JSON.stringify(P.me)) } catch (e) {} location.hash = '#/dashboard'; render() },
  logout: () => { if (P.me && P.me.live && P.sb) P.sb.auth.signOut(); P.me = null; try { sessionStorage.removeItem('gw.me') } catch (e) {} history.replaceState(null, '', location.pathname); render() },
  reset: () => { try { localStorage.removeItem('gw.demo.v1') } catch (e) {} P.db = seed(); save(); toast(T('데모 데이터를 초기화했습니다', 'Demo data reset')); render() },
  loginReal: async f => { const d = new FormData(f); P.msg = ''; try { const { data, error } = await P.sb.auth.signInWithPassword({ email: loginEmail(d.get('email')), password: d.get('pw') });
      if (error) { P.msg = T('이메일(학번) 또는 비밀번호가 올바르지 않습니다.', 'Wrong email / student ID or password.'); return render() } await adopt(data.session); if (P.me) { location.hash = '#/dashboard'; } render() } catch (e) { P.msg = T('연결할 수 없습니다. 잠시 후 다시 시도해 주세요.', 'Could not connect. Please try again.'); render() } },
  forgot: async () => { const em = ($('input[name=email]') || {}).value; if (!em) return toast(T('이메일을 먼저 입력해 주세요', 'Enter your email first')); if (!em.includes('@')) return toast(T('학번 계정은 이메일로 재설정할 수 없습니다. 행정실에 문의해 주세요.', 'ID accounts cannot reset by email. Please ask the office.')); try { await P.sb.auth.resetPasswordForEmail(em.trim(), { redirectTo: location.origin + location.pathname }) } catch (e) {} toast(T('계정이 있다면 재설정 메일이 발송됩니다', 'If the account exists, a reset email is on its way')) },
  savePw: async f => { const pw = new FormData(f).get('pw'); const { error } = await P.sb.auth.updateUser({ password: pw }); if (error) { P.msg = T('비밀번호를 저장하지 못했습니다 (8자 이상, 너무 단순하지 않게).', 'Could not save the password (8+ characters, not too simple).'); return render() }
    P.msg = ''; P.setPw = false; history.replaceState(null, '', location.pathname); const { data } = await P.sb.auth.getSession(); await adopt(data.session); location.hash = '#/dashboard'; render() }
});
// real account -> role from the profiles table (RLS: you can read your own row while active).
// Views still show demo data under that role until phase 3.
async function adopt(session) {
  P.me = null; if (!session) return;
  const { data: pr } = await P.sb.from('profiles').select('role, full_name, full_name_ko, email, lang, active').eq('id', session.user.id).maybeSingle();
  if (!pr) { P.msg = T('이 계정에는 포털 권한이 없습니다. 행정실에 문의하세요.', 'This account has no portal access. Please contact the office.'); await P.sb.auth.signOut(); return }
  P.me = { role: pr.role, live: true, uid: session.user.id, email: pr.email, name: P.lang === 'ko' ? (pr.full_name_ko || pr.full_name) : pr.full_name, id: pr.role === 'student' ? P.db.students[0].id : pr.role === 'professor' ? 'P01' : 'admin' };
}
document.documentElement.lang = P.lang;
P.boot = () => { P.db = load(); try { P.me = JSON.parse(sessionStorage.getItem('gw.me')) } catch (e) {}
  const hash = location.hash, fromEmail = /access_token=/.test(hash) && /type=(invite|recovery)/.test(hash);
  if (fromEmail) P.checking = true; render(); // show the demo login at once; real auth is checked in the background
  if (typeof getSupabase !== 'function') return;
  getSupabase().then(async sb => { P.sb = sb; const { data } = await sb.auth.getSession(); P.checking = false;
    if (fromEmail && data.session) { P.setPw = true; history.replaceState(null, '', location.pathname) }
    else if (data.session && !(P.me && !P.me.live)) await adopt(data.session);
    render() }).catch(() => { P.checking = false; render() }) };

// Accessibility: a <select> without a label gets its first option's text (e.g. "All statuses") as its accessible name.
(() => {
  const fix = root => { root.matches && root.matches('.tw') && root.setAttribute('tabindex', '0'); root.querySelectorAll && root.querySelectorAll('.tw:not([tabindex])').forEach(t => t.setAttribute('tabindex', '0')); (root.querySelectorAll ? root.querySelectorAll('select:not([aria-label]):not([aria-labelledby])') : []).forEach(s => { if (s.labels && s.labels.length) return; const o = s.options[0]; s.setAttribute('aria-label', (o && o.textContent.trim()) || 'Select') }) };
  new MutationObserver(m => m.forEach(x => x.addedNodes.forEach(n => n.nodeType === 1 && fix(n)))).observe(document.documentElement, { childList: true, subtree: true });
})();
