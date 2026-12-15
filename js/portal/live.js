// Phase 3 — academic structure on the real database (Supabase). Office only; reachable when signed in with a real
// admin account. Everything here reads and writes through RLS and the SECURITY DEFINER functions in
// supabase/migrations/20270102000000_academic_core.sql. No values are pre-filled: the office enters them.
(() => {
  const AV = P.V.admin, L = { tab: 'students', q: '' };
  const TABS = [['students', '학생·학적', 'Students'], ['offerings', '개설강좌·수강', 'Offerings'], ['courses', '교과목', 'Courses'], ['terms', '학기', 'Terms'], ['programs', '과정', 'Programs']];
  const WD = [['월', 'Mon'], ['화', 'Tue'], ['수', 'Wed'], ['목', 'Thu'], ['금', 'Fri'], ['토', 'Sat'], ['일', 'Sun']];
  const MODE = { online: ['온라인', 'Online'], in_person: ['대면', 'In person'], hybrid: ['혼합', 'Hybrid'] };
  const ERR = { '23505': ['이미 있는 값입니다 (코드·학번·분반 중복, 또는 이미 수강 중)', 'Already exists (duplicate code, number or section, or already enrolled)'],
    '53400': ['정원이 찼습니다', 'This offering is full'], '23503': ['다른 기록이 사용 중이라 삭제·변경할 수 없습니다', 'Other records use it, so it cannot be deleted or changed'],
    '23514': ['값이 규칙에 맞지 않습니다 (날짜 순서, 학점, 정원, 시간을 확인하세요)', 'A value breaks a rule (check date order, credits, capacity, times)'], '42501': ['권한이 없습니다', 'Not allowed'] };
  const fail = e => { const m = ERR[e.code]; toast(m ? T(...m) : T('처리할 수 없습니다: ', 'Cannot do this: ') + e.message) };
  const pname = p => !p ? '–' : P.lang === 'ko' ? (p.full_name_ko || p.full_name) : p.full_name;
  const dash = v => v === null || v === undefined || v === '' ? '–' : v;
  const by = (arr, k = 'id') => Object.fromEntries(arr.map(x => [x[k], x]));
  const cur = () => (P.route[0] === 'academics' && TABS.some(t => t[0] === P.route[1])) ? P.route[1] : 'students';
  const ok = async (q, after) => { const { error } = await q; if (error) return fail(error), false; if (after) after(); return true };
  const tm = t => String(t).slice(0, 5);

  async function load() {
    const q = t => P.sb.from(t).select('*');
    const r = await Promise.all([q('programs').order('code'), q('terms').order('starts_on', { ascending: false }), q('courses').order('code'), q('offerings'), q('offering_meetings'),
      q('student_records'), P.sb.from('enrollments').select('student_id, offering_id, status'), P.sb.from('profiles').select('id, role, full_name, full_name_ko, email, active')]);
    const bad = r.find(x => x.error); if (bad) throw bad.error;
    [L.programs, L.terms, L.courses, L.offs, L.meets, L.recs, L.enr, L.profiles] = r.map(x => x.data);
    L.prog = by(L.programs); L.term = by(L.terms); L.course = by(L.courses); L.off = by(L.offs); L.prof = by(L.profiles); L.rec = by(L.recs, 'student_id');
  }
  const taken = id => L.enr.filter(e => e.offering_id === id && e.status === 'enrolled').length;
  const offLabel = o => { const c = L.course[o.course_id], t = L.term[o.term_id]; return `${c ? c.code : '?'}-${o.section} · ${t ? t.code : '?'}` };
  const meetTxt = id => L.meets.filter(m => m.offering_id === id).sort((a, b) => a.weekday - b.weekday || a.starts_at.localeCompare(b.starts_at)).map(m => `${T(...WD[m.weekday - 1])} ${tm(m.starts_at)}–${tm(m.ends_at)}`).join(', ');

  async function refresh() {
    const el = $('#acBody'); if (!el) return;
    try { await load() } catch (e) { el.innerHTML = `<div class="callout">${T('학사 데이터를 불러오지 못했습니다. 마이그레이션(20270102000000_academic_core.sql)이 적용됐는지 확인하세요.', 'Could not load academic data. Check that migration 20270102000000_academic_core.sql has been applied.')}<div class="xs mute" style="margin-top:6px">${esc(e.message || '')}</div></div>`; return }
    el.innerHTML = VIEWS[cur()]();
  }
  P.ACT.acReload = refresh;

  AV.academics = () => !P.me.live ? { title: T('학사 구조', 'Academic structure'), html: `<div class="callout">${T('실제 계정으로 로그인해야 쓸 수 있는 화면입니다. 데모에서는 ‘교과목·과정’, ‘개설강좌·수강’ 화면을 사용하세요.', 'This screen needs a real account. In the demo, use “Catalog & programs” and “Offerings & enrollment”.')}</div>` } : ({ title: T('학사 구조', 'Academic structure'), after: refresh,
    html: `<p class="mute sm" style="margin-bottom:12px">${T('실제 데이터베이스에 저장됩니다. 수치(학점·정원·학번 형식 등)는 게이트웨이 확정 전이라 행정실이 직접 입력합니다.', 'Saved in the real database. Values (credits, capacity, student-number format…) are not confirmed by Gateway yet, so the office enters them.')}</p>
<div class="tabs" role="tablist">${TABS.map(t => `<button role="tab" aria-selected="${cur() === t[0]}" class="${cur() === t[0] ? 'on' : ''}" data-act="acTab" data-t="${t[0]}">${T(t[1], t[2])}</button>`).join('')}</div>
<div id="acBody" style="margin-top:14px"><div class="empty">…</div></div>` });

  const empty = (ko, en) => `<div class="empty">${T(ko, en)}</div>`;
  const needs = (c, ko, en) => c ? '' : `<div class="callout" style="margin-bottom:12px">${T(ko, en)}</div>`;
  const yn = b => `<span class="chip ${b ? 'ok' : ''}">${b ? T('사용', 'Active') : T('중지', 'Inactive')}</span>`;
  const table = (head, rows, none) => `<div class="card"><div class="tw"><table class="t"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr><td colspan="${head.length}" class="empty">${none}</td></tr>`}</tbody></table></div></div>`;

  const VIEWS = {
    programs: () => `<div class="tools"><button class="btn xs dk" data-act="acForm" data-k="programs">+ ${T('과정 추가', 'Add program')}</button><span class="mute sm">${T('예: 12·24·48시간 과정 — 실제 이름과 학점은 게이트웨이 확인 후 입력', 'e.g. the 12/24/48-hour levels — enter real names and credits after Gateway confirms')}</span></div>` +
      table([T('코드', 'Code'), T('이름', 'Name'), T('총 학점', 'Credits'), T('최소 GPA', 'Min GPA'), T('상태', 'Status')], L.programs.map(p => `<tr class="click" data-act="acForm" data-k="programs" data-id="${p.id}"><td>${esc(p.code)}</td><td><b>${esc(P.lang === 'ko' ? p.name_ko || p.name : p.name)}</b></td><td>${dash(p.total_credits)}</td><td>${dash(p.min_gpa)}</td><td>${yn(p.active)}</td></tr>`), empty('아직 과정이 없습니다', 'No programs yet')),
    terms: () => `<div class="tools"><button class="btn xs dk" data-act="acForm" data-k="terms">+ ${T('학기 추가', 'Add term')}</button></div>` +
      table([T('코드', 'Code'), T('이름', 'Name'), T('기간', 'Dates'), T('수강정정 마감', 'Add/drop until'), T('성적 마감', 'Grades due')], L.terms.map(t => `<tr class="click" data-act="acForm" data-k="terms" data-id="${t.id}"><td>${esc(t.code)}</td><td><b>${esc(P.lang === 'ko' ? t.name_ko || t.name : t.name)}</b></td><td>${t.starts_on} → ${t.ends_on}</td><td>${dash(t.add_drop_until)}</td><td>${dash(t.grades_due_on)}</td></tr>`), empty('아직 학기가 없습니다', 'No terms yet')),
    courses: () => `<div class="tools"><button class="btn xs dk" data-act="acForm" data-k="courses">+ ${T('교과목 추가', 'Add course')}</button></div>` +
      table([T('코드', 'Code'), T('과목명', 'Title'), T('학점', 'Credits'), T('상태', 'Status')], L.courses.map(c => `<tr class="click" data-act="acForm" data-k="courses" data-id="${c.id}"><td>${esc(c.code)}</td><td><b>${esc(P.lang === 'ko' ? c.title_ko || c.title : c.title)}</b></td><td>${c.credits}</td><td>${yn(c.active)}</td></tr>`), empty('아직 교과목이 없습니다', 'No courses yet')),
    offerings: () => needs(L.courses.length && L.terms.length, '먼저 교과목과 학기를 추가하세요.', 'Add a course and a term first.') +
      `<div class="tools"><button class="btn xs dk" data-act="offForm" ${L.courses.length && L.terms.length ? '' : 'disabled'}>+ ${T('강좌 개설', 'Open an offering')}</button></div>` +
      table([T('강좌', 'Offering'), T('과목', 'Course'), T('담당 교수', 'Faculty'), T('수강/정원', 'Seats'), T('방식', 'Mode'), T('시간', 'Meets')], L.offs.map(o => { const c = L.course[o.course_id], n = taken(o.id), full = o.capacity && n >= o.capacity;
        return `<tr class="click" data-act="offDetail" data-id="${o.id}"><td>${esc(offLabel(o))}</td><td><b>${esc(c ? (P.lang === 'ko' ? c.title_ko || c.title : c.title) : '?')}</b></td><td>${esc(pname(L.prof[o.professor_id]))}</td><td><span class="chip ${full ? 'bad' : ''}">${n}/${o.capacity ?? '∞'}</span></td><td>${T(...MODE[o.mode])}</td><td class="xs">${esc(meetTxt(o.id)) || '–'}</td></tr>` }), empty('아직 개설된 강좌가 없습니다', 'No offerings yet')),
    students: () => { const noRec = L.profiles.filter(p => p.role === 'student' && !L.rec[p.id]), q = L.q.toLowerCase();
      const rows = L.recs.filter(r => !q || (r.student_no + (L.prof[r.student_id] ? L.prof[r.student_id].full_name + L.prof[r.student_id].email : '')).toLowerCase().includes(q));
      return (noRec.length ? `<div class="card" style="margin-bottom:14px"><h2>${T('학적이 없는 학생 계정', 'Student accounts without a record')} <span class="chip warn">${noRec.length}</span></h2><div class="list">${noRec.map(p => `<div><div class="av sm">${esc(pname(p)[0] || '?')}</div><div class="gr"><b>${esc(pname(p))}</b><div class="xs mute">${esc(p.email)}</div></div><button class="btn xs ac" data-act="recForm" data-id="${p.id}">${T('학적 만들기', 'Create record')}</button></div>`).join('')}</div></div>` : '') +
      `<div class="tools"><input class="in" placeholder="${T('이름·이메일·학번 검색', 'Search name, email or ID')}" value="${esc(L.q)}" data-input="acSearch" style="min-width:240px"><span class="mute sm">${T('학생 계정은 ‘교수·계정’ 화면에서 초대합니다.', 'Invite student accounts from “Faculty & accounts”.')}</span></div><div id="acStu">${stuTable(rows)}</div>` }
  };
  const stuTable = rows => table([T('학번', 'ID'), T('이름', 'Name'), T('과정', 'Program'), T('입학일', 'Admitted'), T('상태', 'Status')], rows.map(r => { const p = L.prof[r.student_id], g = L.prog[r.program_id];
    return `<tr class="click" data-act="stuDetailL" data-id="${r.student_id}"><td>${esc(r.student_no)}</td><td><b>${esc(pname(p))}</b><div class="xs mute">${esc(p ? p.email : '')}</div></td><td>${esc(g ? g.code : '–')}</td><td>${r.admitted_on}</td><td>${stChip(r.status)}</td></tr>` }), empty('학적이 있는 학생이 없습니다', 'No student records yet'));

  /* ---- plain catalog forms (programs, terms, courses) ---- */
  const SCHEMA = {
    programs: { t: ['과정', 'Program'], f: [['code', '코드 (영문 대문자)', 'Code (capitals)', 'code'], ['name', '이름 (영문)', 'Name (English)', 'text', 1], ['name_ko', '이름 (한글)', 'Name (Korean)', 'text'], ['total_credits', '총 학점', 'Total credits', 'number'], ['min_gpa', '졸업 최소 GPA', 'Minimum GPA', 'number'], ['active', '사용', 'Active', 'bool']] },
    terms: { t: ['학기', 'Term'], f: [['code', '코드 (예: 2027-1)', 'Code (e.g. 2027-1)', 'text', 1], ['name', '이름 (영문)', 'Name (English)', 'text', 1], ['name_ko', '이름 (한글)', 'Name (Korean)', 'text'], ['starts_on', '시작일', 'Starts', 'date', 1], ['ends_on', '종료일', 'Ends', 'date', 1], ['add_drop_until', '수강정정 마감일', 'Add/drop until', 'date'], ['grades_due_on', '성적 제출 마감일', 'Grades due', 'date']] },
    courses: { t: ['교과목', 'Course'], f: [['code', '코드 (영문 대문자)', 'Code (capitals)', 'code'], ['title', '과목명 (영문)', 'Title (English)', 'text', 1], ['title_ko', '과목명 (한글)', 'Title (Korean)', 'text'], ['credits', '학점', 'Credits', 'number', 1], ['description', '설명', 'Description', 'area'], ['active', '사용', 'Active', 'bool']] }
  };
  const input = (f, v) => { const [k, ko, en, ty, req] = f, lab = T(ko, en), val = v === null || v === undefined ? '' : v;
    if (ty === 'bool') return `<label class="fl" style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="${k}" ${v === undefined || v ? 'checked' : ''}> ${lab}</label>`;
    if (ty === 'area') return `<label class="fl">${lab}<textarea class="ta" name="${k}">${esc(val)}</textarea></label>`;
    return `<label class="fl">${lab}<input class="in" name="${k}" type="${ty === 'code' ? 'text' : ty}" ${ty === 'number' ? 'step="any" min="0"' : ''} ${ty === 'code' ? 'style="text-transform:uppercase" pattern="[A-Za-z0-9._\\-]{2,24}"' : ''} value="${esc(val)}" ${req || ty === 'code' ? 'required' : ''}></label>` };
  Object.assign(P.ACT, {
    acTab: el => P.go('academics/' + el.dataset.t),
    acSearch: el => { L.q = el.value; const q = L.q.toLowerCase(); $('#acStu').innerHTML = stuTable(L.recs.filter(r => !q || (r.student_no + (L.prof[r.student_id] ? L.prof[r.student_id].full_name + L.prof[r.student_id].email : '')).toLowerCase().includes(q))) },
    acForm: el => { const k = el.dataset.k, S = SCHEMA[k], row = el.dataset.id ? L[{ programs: 'prog', terms: 'term', courses: 'course' }[k]][el.dataset.id] : null;
      P.modal(mdHead(T(...S.t) + (row ? '' : ' · ' + T('추가', 'Add'))) + `<form class="frm" data-submit="acSave" data-k="${k}" data-id="${row ? row.id : ''}">${S.f.map(f => input(f, row ? row[f[0]] : undefined)).join('')}<div class="row" style="gap:10px"><button class="btn dk">${T('저장', 'Save')}</button>${row ? `<button type="button" class="btn line" data-act="acDel" data-k="${k}" data-id="${row.id}">${T('삭제', 'Delete')}</button>` : ''}</div></form>`) },
    acSave: async f => { const k = f.dataset.k, id = f.dataset.id, d = new FormData(f), rec = {};
      SCHEMA[k].f.forEach(([n, , , ty]) => { let v = d.get(n); if (ty === 'bool') v = d.get(n) === 'on'; else if (v === '' || v === null) v = null; else if (ty === 'number') v = Number(v); else if (ty === 'code') v = v.trim().toUpperCase(); else v = v.trim(); rec[n] = v });
      if (await ok(id ? P.sb.from(k).update(rec).eq('id', id) : P.sb.from(k).insert(rec))) { P.close(); toast(T('저장했습니다', 'Saved')); refresh() } },
    acDel: async el => { if (!confirm(T('삭제할까요? 되돌릴 수 없습니다.', 'Delete? This cannot be undone.'))) return; if (await ok(P.sb.from(el.dataset.k).delete().eq('id', el.dataset.id))) { P.close(); toast(T('삭제했습니다', 'Deleted')); refresh() } }
  });

  /* ---- offerings ---- */
  const opt = (rows, val, lab, sel) => rows.map(r => `<option value="${r[val]}" ${r[val] === sel ? 'selected' : ''}>${esc(lab(r))}</option>`).join('');
  Object.assign(P.ACT, {
    offForm: el => { const o = el && el.dataset && el.dataset.id ? L.off[el.dataset.id] : null, profs = L.profiles.filter(p => p.role === 'professor' && p.active);
      P.modal(mdHead(o ? T('강좌 수정', 'Edit offering') : T('강좌 개설', 'Open an offering')) + `<form class="frm" data-submit="offSave" data-id="${o ? o.id : ''}"><div class="two"><label class="fl">${T('교과목', 'Course')}<select class="sel" name="course_id" required>${opt(L.courses, 'id', c => `${c.code} · ${c.title}`, o && o.course_id)}</select></label><label class="fl">${T('학기', 'Term')}<select class="sel" name="term_id" required>${opt(L.terms, 'id', t => t.code, o && o.term_id)}</select></label></div>
<div class="two"><label class="fl">${T('담당 교수', 'Faculty')}<select class="sel" name="professor_id"><option value="">${T('미정', 'Not assigned')}</option>${opt(profs, 'id', p => pname(p), o && o.professor_id)}</select></label><label class="fl">${T('분반', 'Section')}<input class="in" name="section" value="${esc(o ? o.section : '1')}" required></label></div>
<div class="two"><label class="fl">${T('정원 (비우면 제한 없음)', 'Capacity (blank = no limit)')}<input class="in" type="number" min="1" name="capacity" value="${o && o.capacity ? o.capacity : ''}"></label><label class="fl">${T('방식', 'Mode')}<select class="sel" name="mode">${Object.keys(MODE).map(m => `<option value="${m}" ${o && o.mode === m ? 'selected' : ''}>${T(...MODE[m])}</option>`).join('')}</select></label></div>
<div class="row" style="gap:10px"><button class="btn dk">${T('저장', 'Save')}</button>${o ? `<button type="button" class="btn line" data-act="acDel" data-k="offerings" data-id="${o.id}">${T('삭제', 'Delete')}</button>` : ''}</div></form>`) },
    offSave: async f => { const d = new FormData(f), id = f.dataset.id, rec = { course_id: d.get('course_id'), term_id: d.get('term_id'), professor_id: d.get('professor_id') || null, section: d.get('section').trim(), capacity: d.get('capacity') ? Number(d.get('capacity')) : null, mode: d.get('mode') };
      if (await ok(id ? P.sb.from('offerings').update(rec).eq('id', id) : P.sb.from('offerings').insert(rec))) { P.close(); toast(T('저장했습니다', 'Saved')); await refresh(); if (id) P.ACT.offDetail({ dataset: { id } }) } },
    offDetail: async el => { const id = el.dataset.id; await offDrawer(id) },
    meetAdd: async f => { const d = new FormData(f); if (await ok(P.sb.from('offering_meetings').insert({ offering_id: f.dataset.id, weekday: Number(d.get('weekday')), starts_at: d.get('starts_at'), ends_at: d.get('ends_at'), room: d.get('room') || null }))) { await refresh(); offDrawer(f.dataset.id) } },
    meetDel: async el => { if (await ok(P.sb.from('offering_meetings').delete().eq('id', el.dataset.mid))) { await refresh(); offDrawer(el.dataset.id) } },
    enrollAdd: async f => { const sid = new FormData(f).get('sid'), off = f.dataset.id; if (!sid) return;
      const mine = new Set(L.enr.filter(e => e.student_id === sid && e.status === 'enrolled').map(e => e.offering_id)), cur = L.off[off], mm = L.meets.filter(m => m.offering_id === off);
      const clash = L.meets.some(m => mine.has(m.offering_id) && L.off[m.offering_id].term_id === cur.term_id && mm.some(x => x.weekday === m.weekday && x.starts_at < m.ends_at && m.starts_at < x.ends_at));
      if (clash && !confirm(T('이 학생의 다른 수강 과목과 시간이 겹칩니다. 그래도 등록할까요?', 'This overlaps another course the student takes. Enrol anyway?'))) return;
      const { error } = await P.sb.rpc('enroll_student', { p_student: sid, p_offering: off }); if (error) return fail(error); toast(T('수강 등록했습니다', 'Enrolled')); await refresh(); offDrawer(off) },
    enrollDrop: async el => { if (!confirm(T('수강을 취소할까요?', 'Remove this enrolment?'))) return; const { data, error } = await P.sb.rpc('drop_enrollment', { p_student: el.dataset.sid, p_offering: el.dataset.id }); if (error) return fail(error);
      toast(data === 'withdrawn' ? T('수강정정 기간이 지나 ‘철회’로 기록했습니다', 'Add/drop window has passed — recorded as withdrawn') : T('수강을 취소했습니다', 'Dropped')); await refresh(); offDrawer(el.dataset.id) }
  });
  async function offDrawer(id) { const o = L.off[id]; if (!o) return; const c = L.course[o.course_id], enr = L.enr.filter(e => e.offering_id === id), active = enr.filter(e => e.status === 'enrolled'), n = active.length;
    const inIds = new Set(active.map(e => e.student_id)), cand = L.recs.filter(r => r.status === 'active' && !inIds.has(r.student_id));
    P.modal(mdHead(esc(offLabel(o))) + `<p style="margin:0 0 12px"><b>${esc(c ? (P.lang === 'ko' ? c.title_ko || c.title : c.title) : '')}</b> · ${esc(pname(L.prof[o.professor_id]))} · <span class="chip ${o.capacity && n >= o.capacity ? 'bad' : ''}">${n}/${o.capacity ?? '∞'}</span> <button class="btn xs line" data-act="offForm" data-id="${id}">${T('수정', 'Edit')}</button></p>
<h3 style="margin:14px 0 6px">${T('수업 시간', 'Meetings')}</h3><div class="list">${L.meets.filter(m => m.offering_id === id).sort((a, b) => a.weekday - b.weekday).map(m => `<div><div class="gr"><b>${T(...WD[m.weekday - 1])} ${tm(m.starts_at)}–${tm(m.ends_at)}</b><div class="xs mute">${esc(m.room || '')}</div></div><button class="btn xs line" data-act="meetDel" data-id="${id}" data-mid="${m.id}" aria-label="${T('삭제', 'Delete')}">✕</button></div>`).join('') || `<span class="mute sm">–</span>`}</div>
<form class="frm" data-submit="meetAdd" data-id="${id}" style="margin-top:8px"><div class="two"><select class="sel" name="weekday" aria-label="${T('요일', 'Weekday')}">${WD.map((w, i) => `<option value="${i + 1}">${T(...w)}</option>`).join('')}</select><input class="in" name="room" placeholder="${T('강의실 / 링크 메모', 'Room / note')}"></div><div class="two"><input class="in" type="time" name="starts_at" required aria-label="${T('시작', 'Start')}"><input class="in" type="time" name="ends_at" required aria-label="${T('종료', 'End')}"></div><button class="btn line sm">${T('시간 추가', 'Add meeting')}</button></form>
<h3 style="margin:18px 0 6px">${T('수강생', 'Roster')}</h3><div class="list">${enr.map(e => { const p = L.prof[e.student_id], r = L.rec[e.student_id]; return `<div><div class="gr"><b>${esc(pname(p))}</b><div class="xs mute">${esc(r ? r.student_no : '')}${e.status !== 'enrolled' ? ' · ' + (e.status === 'dropped' ? T('취소', 'Dropped') : T('철회', 'Withdrawn')) : ''}</div></div>${e.status === 'enrolled' ? `<button class="btn xs line" data-act="enrollDrop" data-id="${id}" data-sid="${e.student_id}">${T('취소', 'Drop')}</button>` : ''}</div>` }).join('') || `<span class="mute sm">${T('아직 수강생이 없습니다', 'No students yet')}</span>`}</div>
<form class="frm" data-submit="enrollAdd" data-id="${id}" style="margin-top:8px"><div class="two"><select class="sel" name="sid" aria-label="${T('학생', 'Student')}">${cand.length ? opt(cand, 'student_id', r => `${r.student_no} · ${pname(L.prof[r.student_id])}`) : `<option value="">${T('등록 가능한 재학생 없음', 'No eligible students')}</option>`}</select><button class="btn dk sm" ${cand.length ? '' : 'disabled'}>${T('수강 등록', 'Enrol')}</button></div></form>`, { drawer: true }) }

  /* ---- student records ---- */
  Object.assign(P.ACT, {
    recForm: el => { const p = L.prof[el.dataset.id]; P.modal(mdHead(T('학적 만들기', 'Create student record')) + `<p class="mute sm" style="margin:0 0 10px">${esc(pname(p))} · ${esc(p.email)}</p><form class="frm" data-submit="recSave" data-id="${p.id}"><label class="fl">${T('학번 (형식은 게이트웨이 확정 후 정해집니다)', 'Student ID (format to be confirmed by Gateway)')}<input class="in" name="no" required></label><div class="two"><label class="fl">${T('과정', 'Program')}<select class="sel" name="program"><option value="">${T('미정', 'Not set')}</option>${opt(L.programs.filter(g => g.active), 'id', g => g.code)}</select></label><label class="fl">${T('입학일', 'Admitted on')}<input class="in" type="date" name="on" value="${new Date().toISOString().slice(0, 10)}" required></label></div><button class="btn dk">${T('만들기', 'Create')}</button></form>`) },
    recSave: async f => { const d = new FormData(f); const { error } = await P.sb.rpc('create_student_record', { p_student: f.dataset.id, p_student_no: d.get('no'), p_program: d.get('program') || null, p_admitted_on: d.get('on') }); if (error) return fail(error); P.close(); toast(T('학적을 만들었습니다', 'Record created')); refresh() },
    stuDetailL: async el => { const id = el.dataset.id, p = L.prof[id], r = L.rec[id];
      const [h, pv] = await Promise.all([P.sb.from('status_history').select('*').eq('student_id', id).order('created_at', { ascending: false }), P.sb.from('student_private').select('*').eq('student_id', id).maybeSingle()]);
      const mine = L.enr.filter(e => e.student_id === id);
      P.modal(mdHead(esc(pname(p))) + `<div class="row" style="gap:8px;margin-bottom:12px">${stChip(r.status)}<span class="chip">${esc(r.student_no)}</span><span class="chip">${esc((L.prog[r.program_id] || {}).code || '–')}</span></div><p class="mute sm" style="margin:0 0 12px">${esc(p.email)}</p>
<h3 style="margin:6px 0">${T('수강', 'Enrolments')}</h3><div class="list">${mine.map(e => `<div><div class="gr"><b>${esc(offLabel(L.off[e.offering_id]))}</b></div><span class="chip ${e.status === 'enrolled' ? 'ok' : ''}">${e.status === 'enrolled' ? T('수강중', 'Enrolled') : e.status === 'dropped' ? T('취소', 'Dropped') : T('철회', 'Withdrawn')}</span></div>`).join('') || `<span class="mute sm">–</span>`}</div>
<h3 style="margin:18px 0 6px">${T('학적 상태 변경', 'Change status')}</h3><form class="frm" data-submit="stuStatus" data-id="${id}"><div class="two"><select class="sel" name="st">${Object.keys(statusLbl).map(k => `<option value="${k}" ${r.status === k ? 'selected' : ''}>${T(...statusLbl[k].slice(0, 2))}</option>`).join('')}</select><input class="in" type="date" name="on" value="${new Date().toISOString().slice(0, 10)}" required aria-label="${T('적용일', 'Effective date')}"></div><input class="in" name="why" placeholder="${T('사유', 'Reason')}" required><button class="btn dk">${T('변경 기록', 'Save change')}</button></form>
<h3 style="margin:18px 0 6px">${T('변경 이력', 'History')}</h3><div class="list">${(h.data || []).map(x => `<div><div class="gr"><b>${x.from_status ? T(...statusLbl[x.from_status].slice(0, 2)) + ' → ' : ''}${T(...statusLbl[x.to_status].slice(0, 2))}</b><div class="xs mute">${esc(x.reason)}</div></div><span class="xs mute">${x.effective_on}</span></div>`).join('')}</div>
<h3 style="margin:18px 0 6px">${T('연락처·비공개 메모 (행정실만)', 'Contact & private note (office only)')}</h3><form class="frm" data-submit="stuPrivate" data-id="${id}"><div class="two"><input class="in" name="phone" placeholder="${T('전화', 'Phone')}" value="${esc((pv.data || {}).phone || '')}"><input class="in" name="address" placeholder="${T('주소', 'Address')}" value="${esc((pv.data || {}).address || '')}"></div><textarea class="ta" name="note" style="min-height:70px">${esc((pv.data || {}).note_private || '')}</textarea><button class="btn line sm">${T('저장', 'Save')}</button></form>`, { drawer: true }) },
    stuStatus: async f => { const d = new FormData(f), id = f.dataset.id; if (d.get('st') === L.rec[id].status) return toast(T('같은 상태입니다', 'Same status'));
      const { error } = await P.sb.rpc('set_student_status', { p_student: id, p_status: d.get('st'), p_reason: d.get('why'), p_effective_on: d.get('on') }); if (error) return fail(error); toast(T('변경 이력을 기록했습니다', 'Change logged')); await refresh(); P.ACT.stuDetailL({ dataset: { id } }) },
    stuPrivate: async f => { const d = new FormData(f); if (await ok(P.sb.from('student_private').update({ phone: d.get('phone') || null, address: d.get('address') || null, note_private: d.get('note') || null }).eq('student_id', f.dataset.id))) toast(T('저장했습니다', 'Saved')) }
  });
})();
