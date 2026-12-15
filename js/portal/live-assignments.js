// Phase 5 — assignments on the real database, for REAL student and professor accounts (demo accounts keep the demo views).
// Rules (deadline, lateness, versions, who sees a grade) live on the server: see
// supabase/migrations/20270104000000_assignments.sql. This file only shows them and calls the functions.
(() => {
  const SV = P.V.student, BUCKET = 'submissions';
  const live = () => P.me && P.me.live;
  const sb = () => P.sb;
  const by = (rows, k = 'id') => Object.fromEntries((rows || []).map(x => [x[k], x]));
  const pname = p => !p ? '–' : P.lang === 'ko' ? (p.full_name_ko || p.full_name) : p.full_name;
  const ctitle = c => !c ? '?' : P.lang === 'ko' ? (c.title_ko || c.title) : c.title;
  const fdate = iso => new Date(iso).toLocaleString(P.lang === 'ko' ? 'ko-KR' : 'en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const local = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16) };
  const num = n => Number(n).toString();
  const ERR = { GW001: ['마감이 지나 제출할 수 없습니다', 'The deadline has passed — late work is not accepted'], GW002: ['이미 채점되어 수정할 수 없습니다', 'Already graded — it can no longer be changed'],
    '42501': ['권한이 없거나 제출할 수 없는 과제입니다', 'Not allowed, or the assignment is not open to you'], '23503': ['제출물이 있는 과제는 삭제할 수 없습니다', 'An assignment with submissions cannot be deleted'],
    '23514': ['값이 규칙에 맞지 않습니다 (배점, 감점률, 파일 형식을 확인하세요)', 'A value breaks a rule (check points, penalty, file types)'] };
  const fail = e => { const m = ERR[e.code]; toast(m ? T(...m) : T('처리할 수 없습니다: ', 'Cannot do this: ') + e.message) };
  const loadErr = (e, el) => { el.innerHTML = `<div class="callout">${T('불러오지 못했습니다. 마이그레이션(20270104000000_assignments.sql)이 적용됐는지 확인하세요.', 'Could not load. Check that migration 20270104000000_assignments.sql has been applied.')}<div class="xs mute" style="margin-top:6px">${esc((e && e.message) || '')}</div></div>` };
  const guard = async (el, fn) => { try { el.innerHTML = await fn() } catch (e) { loadErr(e, el) } };
  const safeName = n => n.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80);
  const fileName = p => String(p || '').split('/').pop().replace(/^[0-9a-f-]{36}-/, '');
  const must = r => { if (r.error) throw r.error; return r.data };
  const policyTxt = a => a.allow_late ? T('마감 후 제출 가능', 'Late work accepted') + (a.late_penalty_pct != null ? ` (${T('감점', 'penalty')} ${num(a.late_penalty_pct)}%)` : '') : T('마감 후 제출 불가', 'No late work');

  P.ACT.laFile = async el => { const { data, error } = await sb().storage.from(BUCKET).createSignedUrl(el.dataset.path, 60); if (error || !data) return toast(T('파일을 열 수 없습니다', 'Could not open the file')); window.open(data.signedUrl, '_blank', 'noopener') };
  const fileBtn = p => p ? `<button class="chip" data-act="laFile" data-path="${esc(p)}">${esc(fileName(p))}</button>` : '';

  /* ================= student ================= */
  const stu = {};   // state for the open screen
  async function loadStu() {
    const uid = P.me.uid, en = must(await sb().from('enrollments').select('offering_id').eq('student_id', uid).eq('status', 'enrolled')), ids = en.map(x => x.offering_id);
    if (!ids.length) return { assigns: [], subs: [], grades: {}, course: {}, off: {} };
    const [offs, courses] = await Promise.all([sb().from('offerings').select('*').in('id', ids), sb().from('courses').select('*')]);
    const assigns = must(await sb().from('assignments').select('*').in('offering_id', ids).order('due_at'));
    const subs = assigns.length ? must(await sb().from('submissions').select('*').in('assignment_id', assigns.map(a => a.id)).order('version')) : [];
    const grades = subs.length ? must(await sb().from('submission_grades').select('*').in('submission_id', subs.map(s => s.id))) : [];
    return { assigns, subs, grades: by(grades, 'submission_id'), course: by(must(courses)), off: by(must(offs)) };
  }
  const latest = (S, aid) => S.subs.filter(s => s.assignment_id === aid).pop();
  const statusChip = (S, a) => { const s = latest(S, a.id), g = s && S.grades[s.id];
    if (g) return `<span class="chip ok">${num(g.final_score)}/${num(a.points)}</span>`;
    if (s) return `<span class="chip ${s.is_late ? 'warn' : 'blue'}">${T('제출됨', 'Submitted')} v${s.version}${s.is_late ? ' · ' + T('지각', 'late') : ''}</span>`;
    const closed = new Date(a.due_at) < new Date() && !a.allow_late;
    return `<span class="chip ${closed ? 'bad' : new Date(a.due_at) - Date.now() < 2 * 864e5 ? 'warn' : ''}">${closed ? T('마감됨', 'Closed') : T('미제출', 'Not submitted')}</span>` };

  const listHtml = async () => {
    const S = await loadStu(); Object.assign(stu, S); if (!S.assigns.length) return `<div class="card"><div class="empty">${T('공개된 과제가 없습니다', 'No assignments yet')}</div></div>`;
    const open = S.assigns.filter(a => !latest(S, a.id) && (new Date(a.due_at) >= new Date() || a.allow_late)), rest = S.assigns.filter(a => !open.includes(a));
    const row = a => { const c = S.course[(S.off[a.offering_id] || {}).course_id];
      return `<div class="click" data-act="laOpen" data-id="${a.id}" style="cursor:pointer">${ico('task')}<div class="gr"><b>${esc(a.title)}</b><div class="xs mute">${esc(c ? c.code : '')} · ${T('마감', 'Due')} ${esc(fdate(a.due_at))} · ${num(a.points)}${T('점', ' pts')}</div></div>${statusChip(S, a)}</div>` };
    return `<div class="card"><h2>${T('제출할 과제', 'To hand in')} <small>${open.length}</small></h2><div class="list">${open.map(row).join('') || `<div class="empty">${T('모두 제출했어요', 'All handed in')}</div>`}</div></div>${rest.length ? `<div class="card" style="margin-top:14px"><h2>${T('제출 완료·마감', 'Handed in / closed')}</h2><div class="list">${rest.map(row).join('')}</div></div>` : ''}` };
  wrapView(SV, 'assignments', () => ({ title: T('과제', 'Assignments'), html: `<div id="la"><div class="empty">…</div></div>`, after: () => guard($('#la'), listHtml) }));

  P.liveHooks.stuTodo = async M => { const ids = M.offs.map(o => o.id); if (!ids.length) return 0; const as = must(await sb().from('assignments').select('id, due_at, allow_late, offering_id').in('offering_id', ids)); if (!as.length) return 0;
    const subs = must(await sb().from('submissions').select('assignment_id').in('assignment_id', as.map(a => a.id))), done = new Set(subs.map(s => s.assignment_id));
    return as.filter(a => !done.has(a.id) && (new Date(a.due_at) >= new Date() || a.allow_late)).length };

  async function openStu(id) {
    const S = stu, a = S.assigns.find(x => x.id === id); if (!a) return; const mine = S.subs.filter(s => s.assignment_id === id), last = mine[mine.length - 1], g = last && S.grades[last.id];
    const c = S.course[(S.off[a.offering_id] || {}).course_id], closed = new Date(a.due_at) < new Date() && !a.allow_late;
    P.modal(mdHead(esc(a.title)) + `<div class="xs mute" style="margin-bottom:10px">${esc(c ? c.code + ' · ' + ctitle(c) : '')} · ${T('마감', 'Due')} ${esc(fdate(a.due_at))} · ${num(a.points)}${T('점', ' pts')} · ${policyTxt(a)}${a.file_types.length ? ' · ' + T('허용 파일', 'Files') + ': ' + esc(a.file_types.join(', ')) : ''}</div>
${a.instructions ? `<div style="white-space:pre-wrap;line-height:1.65;margin-bottom:12px">${esc(a.instructions)}</div>` : ''}
${a.rubric.length ? `<h3 style="margin:10px 0 6px">${T('채점 기준', 'Rubric')}</h3><div class="list">${a.rubric.map(r => `<div><div class="gr">${esc(r.criterion)}</div>${r.points != null ? `<span class="xs mute">${num(r.points)}${T('점', ' pts')}</span>` : ''}</div>`).join('')}</div>` : ''}
${g ? `<div class="card" style="margin:14px 0;background:var(--bg2,#f6f6f9)"><h3 style="margin:0 0 6px">${T('채점 결과', 'Result')}</h3><div class="d" style="font-size:30px">${num(g.final_score)} <span class="mute" style="font-size:16px">/ ${num(a.points)}</span></div>${last.is_late && last.penalty_pct > 0 ? `<div class="xs mute">${T('지각 감점', 'Late penalty')} ${num(last.penalty_pct)}% (${T('원점수', 'raw')} ${num(g.score)})</div>` : ''}${g.feedback ? `<p style="white-space:pre-wrap;margin:10px 0 0">${esc(g.feedback)}</p>` : ''}${g.feedback_file_path ? `<div style="margin-top:10px">${fileBtn(g.feedback_file_path)}</div>` : ''}</div>` : ''}
<h3 style="margin:14px 0 6px">${T('내 제출', 'My submissions')}</h3><div class="list">${[...mine].reverse().map(s => `<div style="display:block"><div class="row sp"><b>v${s.version}</b><span class="xs mute">${esc(fdate(s.submitted_at))} ${s.is_late ? `<span class="chip warn">${T('지각', 'late')}</span>` : ''}</span></div>${s.body ? `<div class="xs" style="white-space:pre-wrap;margin-top:4px">${esc(s.body.length > 400 ? s.body.slice(0, 400) + '…' : s.body)}</div>` : ''}${s.file_path ? `<div style="margin-top:6px">${fileBtn(s.file_path)}</div>` : ''}</div>`).join('') || `<span class="mute sm">${T('아직 제출하지 않았습니다', 'Nothing handed in yet')}</span>`}</div>
${closed ? `<div class="callout" style="margin-top:14px">${T('마감되어 제출할 수 없습니다.', 'Closed — you can no longer submit.')}</div>` : `<form class="frm" data-submit="laSubmit" data-id="${id}" style="margin-top:14px"><h3 style="margin:0">${mine.length ? T('다시 제출 (새 버전)', 'Submit again (new version)') : T('제출', 'Submit')}</h3><textarea class="ta" name="body" placeholder="${T('내용 (파일만 제출해도 됩니다)', 'Text (or just attach a file)')}"></textarea><input class="in" type="file" name="file"><button class="btn dk">${T('제출', 'Submit')}</button><p class="xs mute">${T('제출한 뒤 채점되면 수정할 수 없습니다. 파일은 최대 20MB [확인].', 'Once graded it cannot be changed. Files up to 20 MB [confirm].')}</p></form>`}`, { drawer: true });
  }
  Object.assign(P.ACT, {
    laOpen: async el => { if (!(stu.assigns || []).some(a => a.id === el.dataset.id)) { try { Object.assign(stu, await loadStu()) } catch (e) { return fail(e) } } openStu(el.dataset.id) },
    laSubmit: async f => { const d = new FormData(f), aid = f.dataset.id, file = d.get('file'), body = (d.get('body') || '').trim(), btn = f.querySelector('button'); let path = null;
      if (!body && !(file && file.size)) return toast(T('내용이나 파일을 넣어 주세요', 'Add text or a file'));
      if (file && file.size > 20 * 1024 * 1024) return toast(T('파일이 너무 큽니다 (20MB 이하)', 'File too large (20 MB max)'));
      btn.disabled = true;
      try {
        if (file && file.size) { path = `${aid}/${P.me.uid}/${crypto.randomUUID()}-${safeName(file.name)}`; const up = await sb().storage.from(BUCKET).upload(path, file, { upsert: false }); if (up.error) { path = null; return toast(T('파일을 올리지 못했습니다: ', 'Upload failed: ') + up.error.message) } }
        const { error } = await sb().rpc('submit_assignment', { p_assignment: aid, p_body: body || null, p_file_path: path });
        if (error) { if (path) await sb().storage.from(BUCKET).remove([path]); return fail(error) }
        toast(T('제출했습니다', 'Submitted')); const el = $('#la'); if (el) { await guard(el, listHtml); openStu(aid) } else { Object.assign(stu, await loadStu()); P.close(); P.render() }
      } finally { btn.disabled = false } }
  });
  function wrapView(V, name, fn) { const prev = V[name]; V[name] = a => live() ? fn(a || []) : prev(a) }

  /* ================= professor: the "Assignments" tab on a course ================= */
  const PA = {};   // { oid, roster, pp, assigns }
  P.liveProfTabs.assignments = { label: ['과제', 'Assignments'], render: async (oid, ctx) => {
    const assigns = must(await sb().from('assignments').select('*').eq('offering_id', oid).order('due_at'));
    const subs = assigns.length ? must(await sb().from('submissions').select('assignment_id, student_id, version').in('assignment_id', assigns.map(a => a.id))) : [];
    Object.assign(PA, { oid, roster: ctx.roster, pp: ctx.pp, assigns });
    const n = ctx.roster.length;
    return `<div class="row" style="margin:14px 0;gap:10px"><button class="btn xs dk" data-act="laEdit">+ ${T('과제 만들기', 'New assignment')}</button></div><div class="card"><div class="list">${assigns.map(a => { const mine = subs.filter(s => s.assignment_id === a.id), who = new Set(mine.map(s => s.student_id)).size;
      return `<div>${ico('task')}<div class="gr"><b>${esc(a.title)}</b><div class="xs mute">${T('마감', 'Due')} ${esc(fdate(a.due_at))} · ${num(a.points)}${T('점', ' pts')} · ${T('제출', 'Handed in')} ${who}/${n}</div></div><span class="chip ${a.published ? 'ok' : ''}">${a.published ? T('공개', 'Published') : T('비공개', 'Draft')}</span><button class="btn xs ac" data-act="laGrade" data-id="${a.id}">${T('채점', 'Grade')}</button><button class="btn xs line" data-act="laEdit" data-id="${a.id}">${T('수정', 'Edit')}</button></div>` }).join('') || `<div class="empty">${T('아직 과제가 없습니다', 'No assignments yet')}</div>`}</div></div>` } };

  const parseRubric = t => String(t || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => { const i = l.lastIndexOf('|'), pts = i > 0 ? Number(l.slice(i + 1)) : NaN; return Number.isFinite(pts) ? { criterion: l.slice(0, i).trim(), points: pts } : { criterion: l, points: null } });
  const parseTypes = t => [...new Set(String(t || '').toLowerCase().split(/[\s,]+/).map(x => x.replace(/^\./, '')).filter(x => /^[a-z0-9]+$/.test(x)))];
  Object.assign(P.ACT, {
    laEdit: el => { const a = el && el.dataset && el.dataset.id ? PA.assigns.find(x => x.id === el.dataset.id) : null;
      P.modal(mdHead(a ? T('과제 수정', 'Edit assignment') : T('과제 만들기', 'New assignment')) + `<form class="frm" data-submit="laSave" data-id="${a ? a.id : ''}"><label class="fl">${T('제목', 'Title')}<input class="in" name="title" value="${esc(a ? a.title : '')}" required></label><label class="fl">${T('연결할 강의 (선택)', 'Attach to a lecture (optional)')}<select class="sel" name="lesson"><option value="">${T('— 강의에 연결하지 않음 —', '— not attached —')}</option>${((P.liveCourse && P.liveCourse.lessons) || []).map(l => `<option value="${l.id}" ${(a && a.lesson_id === l.id) || (!a && el && el.dataset && el.dataset.lesson === l.id) ? 'selected' : ''}>${esc(l.title)}</option>`).join('')}</select></label><label class="fl">${T('안내', 'Instructions')}<textarea class="ta" name="instructions">${esc(a ? a.instructions || '' : '')}</textarea></label>
<div class="two"><label class="fl">${T('마감 일시', 'Due')}<input class="in" type="datetime-local" name="due" value="${a ? local(a.due_at) : ''}" required></label><label class="fl">${T('배점', 'Points')}<input class="in" type="number" name="points" min="0.01" step="any" value="${a ? num(a.points) : ''}" required></label></div>
<div class="two"><label class="fl" style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="allow_late" ${a && a.allow_late ? 'checked' : ''}> ${T('마감 후 제출 허용', 'Accept late work')}</label><label class="fl">${T('지각 감점 % (비우면 없음) [확인]', 'Late penalty % (blank = none) [confirm]')}<input class="in" type="number" name="penalty" min="0" max="100" step="any" value="${a && a.late_penalty_pct != null ? num(a.late_penalty_pct) : ''}"></label></div>
<label class="fl">${T('허용 파일 형식 (쉼표로 구분, 비우면 제한 없음)', 'Allowed file types (comma separated, blank = any)')}<input class="in" name="types" placeholder="pdf, docx" value="${esc(a ? a.file_types.join(', ') : '')}"></label>
<label class="fl">${T('채점 기준 (한 줄에 하나: 항목 | 점수)', 'Rubric (one per line: criterion | points)')}<textarea class="ta" name="rubric" placeholder="${T('논리 전개 | 40', 'Argument | 40')}">${esc(a ? a.rubric.map(r => r.criterion + (r.points != null ? ' | ' + r.points : '')).join('\n') : '')}</textarea></label>
<label class="fl" style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="published" ${a && a.published ? 'checked' : ''}> ${T('학생에게 공개', 'Publish to students')}</label>
<div class="row" style="gap:10px"><button class="btn dk">${T('저장', 'Save')}</button>${a ? `<button type="button" class="btn line" data-act="laDel" data-id="${a.id}">${T('삭제', 'Delete')}</button>` : ''}</div></form>`) },
    laSave: async f => { const d = new FormData(f), id = f.dataset.id, pen = d.get('penalty');
      const rec = { title: d.get('title').trim(), instructions: (d.get('instructions') || '').trim() || null, due_at: new Date(d.get('due')).toISOString(), points: Number(d.get('points')), allow_late: d.get('allow_late') === 'on',
        late_penalty_pct: pen === '' ? null : Number(pen), file_types: parseTypes(d.get('types')), rubric: parseRubric(d.get('rubric')), published: d.get('published') === 'on', lesson_id: d.get('lesson') || null };
      const { error } = id ? await sb().from('assignments').update(rec).eq('id', id) : await sb().from('assignments').insert({ ...rec, offering_id: (P.liveCourse && P.liveCourse.oid) || PA.oid }); if (error) return fail(error); P.close(); P.render() },
    laDel: async el => { if (!confirm(T('이 과제를 삭제할까요?', 'Delete this assignment?'))) return; const { error } = await sb().from('assignments').delete().eq('id', el.dataset.id); if (error) return fail(error); P.close(); P.render() },
    laGrade: el => gradeDrawer(el.dataset.id),
    laSaveGrade: async f => { const d = new FormData(f), score = Number(d.get('score')), file = d.get('file'), btn = f.querySelector('button'); let path = null;
      if (d.get('score') === '' || !Number.isFinite(score)) return toast(T('점수를 입력해 주세요', 'Enter a score')); btn.disabled = true;
      try {
        if (file && file.size) { path = `${f.dataset.aid}/feedback/${f.dataset.student}/${crypto.randomUUID()}-${safeName(file.name)}`; const up = await sb().storage.from(BUCKET).upload(path, file, { upsert: false }); if (up.error) { path = null; return toast(T('파일을 올리지 못했습니다: ', 'Upload failed: ') + up.error.message) } }
        const { error } = await sb().rpc('grade_submission', { p_submission: f.dataset.sid, p_score: score, p_feedback: (d.get('feedback') || '').trim() || null, p_feedback_file: path });
        if (error) { if (path) await sb().storage.from(BUCKET).remove([path]); return toast(error.message.startsWith('score must') ? T('점수는 0과 배점 사이여야 합니다', 'Score must be between 0 and the points') : T('채점하지 못했습니다: ', 'Could not grade: ') + error.message) }
        toast(T('채점했습니다 (공개 전에는 학생에게 보이지 않습니다)', 'Graded (hidden from the student until released)')); gradeDrawer(f.dataset.aid);
      } finally { btn.disabled = false } },
    laRelease: async el => { const { data, error } = await sb().rpc('release_submissions', { p_assignment: el.dataset.id, p_release: el.dataset.on === 'true' }); if (error) return fail(error);
      toast(el.dataset.on === 'true' ? T(`${data}건을 학생에게 공개했습니다`, `Released ${data} to students`) : T(`${data}건을 비공개로 바꿨습니다`, `Hid ${data} from students`)); gradeDrawer(el.dataset.id) }
  });

  async function gradeDrawer(aid) {
    let a, subs, grades;
    try { a = PA.assigns.find(x => x.id === aid) || must(await sb().from('assignments').select('*').eq('id', aid))[0];
      subs = must(await sb().from('submissions').select('*').eq('assignment_id', aid).order('version')); grades = by(subs.length ? must(await sb().from('submission_grades').select('*').in('submission_id', subs.map(s => s.id))) : [], 'submission_id') } catch (e) { return toast(e.message) }
    const rows = PA.roster.map(e => { const mine = subs.filter(s => s.student_id === e.student_id), s = mine[mine.length - 1], g = s && grades[s.id], p = PA.pp[e.student_id];
      if (!s) return `<div style="display:block;opacity:.7"><b>${esc(pname(p))}</b> <span class="chip">${T('미제출', 'Not submitted')}</span></div>`;
      return `<div style="display:block"><div class="row sp"><b>${esc(pname(p))}</b><span class="xs mute">v${s.version} · ${esc(fdate(s.submitted_at))} ${s.is_late ? `<span class="chip warn">${T('지각', 'late')}${s.penalty_pct > 0 ? ' −' + num(s.penalty_pct) + '%' : ''}</span>` : ''} ${g ? `<span class="chip ${g.released ? 'ok' : 'blue'}">${g.released ? T('공개됨', 'Released') : T('채점됨', 'Graded')} ${num(g.final_score)}</span>` : ''}</span></div>
${s.body ? `<div class="xs" style="white-space:pre-wrap;margin:6px 0">${esc(s.body.length > 600 ? s.body.slice(0, 600) + '…' : s.body)}</div>` : ''}${s.file_path ? `<div style="margin:6px 0">${fileBtn(s.file_path)}</div>` : ''}
<form class="frm" data-submit="laSaveGrade" data-aid="${aid}" data-sid="${s.id}" data-student="${e.student_id}" style="margin-top:6px"><div class="two"><input class="in" type="number" name="score" min="0" max="${num(a.points)}" step="any" placeholder="${T('점수', 'Score')} / ${num(a.points)}" value="${g ? num(g.score) : ''}" aria-label="${T('점수', 'Score')}"><input class="in" type="file" name="file" aria-label="${T('첨삭 파일', 'Feedback file')}"></div><textarea class="ta" name="feedback" placeholder="${T('코멘트', 'Comment')}" style="min-height:60px">${esc(g ? g.feedback || '' : '')}</textarea>${g && g.feedback_file_path ? `<div>${fileBtn(g.feedback_file_path)}</div>` : ''}<button class="btn line sm">${g ? T('채점 수정', 'Update grade') : T('채점 저장', 'Save grade')}</button></form></div>` }).join('');
    const nGraded = Object.keys(grades).length, nRel = Object.values(grades).filter(g => g.released).length;
    P.modal(mdHead(esc(a.title)) + `<div class="xs mute" style="margin-bottom:10px">${T('마감', 'Due')} ${esc(fdate(a.due_at))} · ${num(a.points)}${T('점', ' pts')} · ${policyTxt(a)}</div><div class="row" style="gap:8px;margin-bottom:12px;flex-wrap:wrap"><button class="btn xs dk" data-act="laRelease" data-id="${aid}" data-on="true" ${nGraded ? '' : 'disabled'}>${T('채점 완료분 학생에게 공개', 'Release graded work')}</button><button class="btn xs line" data-act="laRelease" data-id="${aid}" data-on="false" ${nRel ? '' : 'disabled'}>${T('공개 취소', 'Hide again')}</button><span class="xs mute">${T('채점됨', 'Graded')} ${nGraded} · ${T('공개됨', 'Released')} ${nRel}</span></div><div class="list">${rows || `<span class="mute sm">${T('수강생이 없습니다', 'No students')}</span>`}</div>`, { drawer: true });
  }
})();
