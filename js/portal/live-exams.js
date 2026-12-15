// Phase 6 — question bank, exams and taking an exam on the real database, for REAL student and professor accounts
// (demo accounts keep the demo views). Every rule lives on the server: see supabase/migrations/20270105000000_exams.sql
//   • the student's browser never receives an answer key; get_attempt() sends only the questions;
//   • the clock is the server's (deadline_at); this file only shows a countdown and saves answers as they are typed;
//   • auto-grading, freezing of taken exams and who may see results are all decided in SQL.
(() => {
  const SV = P.V.student, PV = P.V.professor;
  const live = () => P.me && P.me.live;
  const sb = () => P.sb;
  const by = (rows, k = 'id') => Object.fromEntries((rows || []).map(x => [x[k], x]));
  const pname = p => !p ? '–' : P.lang === 'ko' ? (p.full_name_ko || p.full_name) : p.full_name;
  const ctitle = c => !c ? '?' : P.lang === 'ko' ? (c.title_ko || c.title) : c.title;
  const fdate = iso => new Date(iso).toLocaleString(P.lang === 'ko' ? 'ko-KR' : 'en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const local = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16) };
  const num = n => Number(n).toString();
  const must = r => { if (r.error) throw r.error; return r.data };
  const KIND = { quiz: ['퀴즈', 'Quiz'], midterm: ['중간고사', 'Midterm'], final: ['기말고사', 'Final'] };
  const QTYPE = { mc: ['객관식 (단일)', 'Multiple choice'], multi: ['객관식 (복수)', 'Multiple answers'], tf: ['참/거짓', 'True / false'], short: ['단답형', 'Short answer'], essay: ['서술형', 'Essay'] };
  const ERR = {
    GW101: ['지금은 응시할 수 있는 시간이 아닙니다', 'The exam is not open right now'], GW102: ['응시 횟수를 모두 사용했습니다', 'No attempts left'],
    GW103: ['시간이 종료되었습니다', 'Time is up'], GW104: ['이미 제출한 시험입니다', 'Already submitted'], GW105: ['결과가 아직 공개되지 않았습니다', 'Results have not been released yet'],
    '42501': ['권한이 없거나 열 수 없는 시험입니다', 'Not allowed, or the exam is not available to you'], '23503': ['시험에 사용된 문제는 삭제할 수 없습니다', 'A question used in an exam cannot be deleted'],
    '23514': ['값이 규칙에 맞지 않습니다', 'A value breaks a rule'], '23505': ['이미 같은 항목이 있습니다', 'Already there'] };
  const fail = e => { const m = ERR[e.code];
    toast(/taken|frozen/.test(e.message || '') ? T('응시 기록이 있는 시험의 문제는 바꿀 수 없습니다', 'Questions of a taken exam cannot be changed') : m ? T(...m) : T('처리할 수 없습니다: ', 'Cannot do this: ') + e.message) };
  const loadErr = (e, el) => { el.innerHTML = `<div class="callout">${T('불러오지 못했습니다. 마이그레이션(20270105000000_exams.sql)이 적용됐는지 확인하세요.', 'Could not load. Check that migration 20270105000000_exams.sql has been applied.')}<div class="xs mute" style="margin-top:6px">${esc((e && e.message) || '')}</div></div>` };
  const guard = async (el, fn) => { try { el.innerHTML = await fn() } catch (e) { loadErr(e, el) } };
  function wrapView(V, name, fn) { const prev = V[name]; V[name] = a => live() ? fn(a || []) : prev(a) }
  const screen = (title, id, fn) => ({ title, html: `<div id="${id}"><div class="empty">…</div></div>`, after: () => guard($('#' + id), fn) });

  /* ======================================================== student ======================================================== */
  const stu = {};
  async function loadStu() {
    const uid = P.me.uid, en = must(await sb().from('enrollments').select('offering_id').eq('student_id', uid).eq('status', 'enrolled')), ids = en.map(x => x.offering_id);
    if (!ids.length) return { ex: [], att: [], sc: {}, course: {}, off: {} };
    const [offs, courses] = await Promise.all([sb().from('offerings').select('*').in('id', ids), sb().from('courses').select('*')]);
    const ex = must(await sb().from('assessments').select('*').in('offering_id', ids).order('opens_at'));
    const att = ex.length ? must(await sb().from('attempts').select('*').in('assessment_id', ex.map(x => x.id)).order('attempt_no')) : [];
    const sc = att.length ? must(await sb().from('attempt_scores').select('*').in('attempt_id', att.map(x => x.id))) : [];
    return { ex, att, sc: by(sc, 'attempt_id'), course: by(must(courses)), off: by(must(offs)) };
  }
  const isOpen = e => { const n = Date.now(); return new Date(e.opens_at) <= n && n <= new Date(e.closes_at) };
  const released = e => e.released_at && e.release !== 'none';
  const listHtml = async () => {
    const S = await loadStu(); Object.assign(stu, S);
    if (!S.ex.length) return `<div class="card"><div class="empty">${T('공개된 시험이 없습니다', 'No exams yet')}</div></div>`;
    const row = e => { const mine = S.att.filter(a => a.assessment_id === e.id), run = mine.find(a => a.status === 'in_progress'), left = e.attempts_allowed - mine.length, c = S.course[(S.off[e.offering_id] || {}).course_id];
      const chip = run ? `<span class="chip warn">${T('진행 중', 'In progress')}</span>` : isOpen(e) ? (left > 0 ? `<span class="chip ok">${T('응시 가능', 'Open')}</span>` : `<span class="chip">${T('응시 완료', 'Done')}</span>`) : new Date(e.opens_at) > Date.now() ? `<span class="chip blue">${T('예정', 'Upcoming')}</span>` : `<span class="chip bad">${T('마감됨', 'Closed')}</span>`;
      const act = run || (isOpen(e) && left > 0) ? `<button class="btn xs dk" data-act="exStart" data-id="${e.id}">${run ? T('이어서 응시', 'Resume') : T('응시 시작', 'Start')}</button>` : '';
      const done = mine.filter(a => a.status !== 'in_progress').map(a => { const s = S.sc[a.id];
        return `<div class="xs" style="margin-top:6px;display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span class="mute">${T('시도', 'Attempt')} ${a.attempt_no} · ${esc(fdate(a.submitted_at || a.deadline_at))}</span>${released(e) ? `${s ? `<span class="chip ok">${num(s.score)}</span>` : `<span class="chip blue">${T('채점 중', 'Being graded')}</span>`}<button class="btn xs line" data-act="exResult" data-id="${a.id}">${T('결과 보기', 'View result')}</button>` : `<span class="chip">${T('제출됨 · 결과 비공개', 'Submitted · results not released')}</span>`}</div>` }).join('');
      return `<div style="display:block"><div class="row sp" style="gap:10px"><div class="gr"><b>${esc(e.title)}</b> <span class="chip">${T(...KIND[e.kind])}</span><div class="xs mute">${esc(c ? c.code : '')} · ${esc(fdate(e.opens_at))} – ${esc(fdate(e.closes_at))} · ${e.time_limit_min}${T('분', ' min')} · ${T('응시', 'Attempts')} ${mine.length}/${e.attempts_allowed}</div></div>${chip}${act}</div>${done}</div>` };
    return `<div class="card"><div class="list">${S.ex.map(row).join('')}</div></div><p class="xs mute" style="margin-top:10px">${T('시작하면 제한 시간이 흐르며 멈출 수 없습니다. 답은 입력하는 대로 자동 저장됩니다. 시험 중 창을 벗어난 횟수는 교수에게 기록으로만 전달됩니다 (감점 없음).', 'The clock starts when you begin and cannot be paused. Answers are saved as you type. Leaving the window is only noted for the professor — there is no penalty.')}</p>` };
  wrapView(SV, 'exams', () => screen(T('시험', 'Exams'), 'lx', listHtml));
  const reload = async () => { const el = $('#lx'); if (el) await guard(el, listHtml) };

  /* ---- taking an exam: a full-screen overlay; the server owns the clock ---- */
  const TK = { id: null, timers: {}, dirty: new Set(), flight: new Set(), blur: 0, sentBlur: 0, items: [], tick: null, skew: 0, deadline: 0 };
  const val = fs => { const t = fs.dataset.type, q = fs.dataset.q;
    if (t === 'mc') { const c = fs.querySelector('input:checked'); return c ? Number(c.value) : null }
    if (t === 'multi') { const c = [...fs.querySelectorAll('input:checked')].map(x => Number(x.value)); return c.length ? c : null }
    if (t === 'tf') { const c = fs.querySelector('input:checked'); return c ? c.value === 'true' : null }
    const v = fs.querySelector('input,textarea').value; return v.trim() ? v : null };
  const qHtml = (it, i, ans) => { const n = 'q' + i; let h;
    if (it.type === 'mc' || it.type === 'multi') h = it.options.map((o, k) => { const on = it.type === 'mc' ? ans === k : Array.isArray(ans) && ans.includes(k);
      return `<label class="xo"><input type="${it.type === 'mc' ? 'radio' : 'checkbox'}" name="${n}" value="${k}" ${on ? 'checked' : ''}><span>${esc(o)}</span></label>` }).join('');
    else if (it.type === 'tf') h = [[true, '참', 'True'], [false, '거짓', 'False']].map(([v, k, e]) => `<label class="xo"><input type="radio" name="${n}" value="${v}" ${ans === v ? 'checked' : ''}><span>${T(k, e)}</span></label>`).join('');
    else if (it.type === 'short') h = `<input class="in" name="${n}" autocomplete="off" value="${esc(ans || '')}" aria-label="${T('답', 'Answer')}">`;
    else h = `<textarea class="ta" name="${n}" style="min-height:160px" aria-label="${T('답', 'Answer')}">${esc(ans || '')}</textarea>`;
    return `<fieldset class="xq" data-q="${it.question_id}" data-type="${it.type}"><legend><span class="xn">${i + 1}</span><span class="xp">${num(it.points)}${T('점', ' pts')}</span></legend><div class="xt-p">${esc(it.prompt)}</div><div class="xa">${h}</div></fieldset>` };
  const status = (ko, en) => { const s = $('#xt-st'); if (s) s.textContent = T(ko, en) };
  async function saveQ(qid) {
    const fs = document.querySelector(`#xt fieldset[data-q="${qid}"]`); if (!fs || !TK.id) return;
    TK.dirty.delete(qid); const blur = TK.blur;
    const p = sb().rpc('save_answer', { p_attempt: TK.id, p_question: qid, p_response: val(fs), p_blur: blur }).then(({ error }) => {
      if (!error) { TK.sentBlur = Math.max(TK.sentBlur, blur); status('저장됨', 'Saved'); return }
      if (error.code === 'GW103' || error.code === 'GW104') return timeUp(); TK.dirty.add(qid); status('저장 실패 — 다시 시도합니다', 'Save failed — retrying') });
    TK.flight.add(p); p.finally(() => TK.flight.delete(p)); return p }
  const flush = async () => { Object.values(TK.timers).forEach(clearTimeout); TK.timers = {}; for (const q of [...TK.dirty]) saveQ(q);
    if (TK.blur > TK.sentBlur && TK.items[0]) saveQ(TK.items[0].question_id); await Promise.all([...TK.flight]) };
  const leave = () => { clearInterval(TK.tick); removeEventListener('blur', onBlur); removeEventListener('beforeunload', onUnload); const ov = $('#xt'); ov && ov.remove(); document.body.style.overflow = ''; TK.id = null };
  const onBlur = () => { if (TK.id) TK.blur++ };
  const onUnload = e => { if (TK.id) { e.preventDefault(); e.returnValue = '' } };
  async function timeUp() { if (!TK.id) return; const id = TK.id; leave(); await sb().rpc('get_attempt', { p_attempt: id }); toast(T('시간이 종료되어 자동으로 제출되었습니다', 'Time is up — your answers were submitted automatically')); P.render() }
  const clock = () => { const left = Math.max(0, TK.deadline - (Date.now() + TK.skew)), m = Math.floor(left / 60000), s = Math.floor(left % 60000 / 1000), el = $('#xt-time');
    if (el) { el.textContent = String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0'); el.classList.toggle('low', left < 5 * 60000) }
    if (left <= 0) timeUp() };
  async function takeOpen(aid) {
    const { data: g, error } = await sb().rpc('get_attempt', { p_attempt: aid }); if (error) return fail(error);
    if (g.attempt.status !== 'in_progress') { toast(T('이미 제출된 시험입니다', 'This attempt is already submitted')); return P.render() }
    leave(); P.close();
    Object.assign(TK, { id: aid, dirty: new Set(), flight: new Set(), timers: {}, blur: g.attempt.blur_count || 0, sentBlur: g.attempt.blur_count || 0, items: g.items, skew: Date.parse(g.attempt.server_now) - Date.now(), deadline: Date.parse(g.attempt.deadline_at) });
    const ov = document.createElement('div'); ov.id = 'xt'; ov.className = 'xt'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = `<div class="xt-bar"><b>${esc(g.attempt.title)}</b><span id="xt-st" class="xs mute"></span><span class="xt-time" id="xt-time" role="timer" aria-label="${T('남은 시간', 'Time left')}">--:--</span></div>
<div class="xt-body">${g.items.map((it, i) => qHtml(it, i, g.answers[it.question_id])).join('')}<div class="row" style="gap:12px;margin:22px 0 40px"><button class="btn dk" data-act="exSubmit">${T('제출하기', 'Submit')}</button><span class="xs mute">${T('제출 후에는 수정할 수 없습니다.', 'You cannot change answers after submitting.')}</span></div></div>`;
    ov.addEventListener('input', e => { const fs = e.target.closest('fieldset[data-q]'); if (!fs) return; const q = fs.dataset.q; TK.dirty.add(q); status('입력 중…', 'Typing…'); clearTimeout(TK.timers[q]); TK.timers[q] = setTimeout(() => saveQ(q), fs.dataset.type === 'essay' || fs.dataset.type === 'short' ? 800 : 150) });
    document.body.appendChild(ov); document.body.style.overflow = 'hidden'; addEventListener('blur', onBlur); addEventListener('beforeunload', onUnload); clock(); TK.tick = setInterval(clock, 1000) }
  Object.assign(P.ACT, {
    exStart: async el => { const e = stu.ex.find(x => x.id === el.dataset.id), run = stu.att.some(a => a.assessment_id === el.dataset.id && a.status === 'in_progress');
      if (!run && !confirm(T(`시작하면 ${e.time_limit_min}분 타이머가 시작되며 멈출 수 없습니다. 시작할까요?`, `The ${e.time_limit_min}-minute clock starts now and cannot be paused. Start?`))) return;
      const { data, error } = await sb().rpc('start_attempt', { p_assessment: el.dataset.id }); if (error) return fail(error); takeOpen(data) },
    exSubmit: async () => { await flush(); const un = [...document.querySelectorAll('#xt fieldset')].filter(fs => val(fs) === null).length;
      if (!confirm(un ? T(`답하지 않은 문항이 ${un}개 있습니다. 제출할까요?`, `${un} question(s) are unanswered. Submit anyway?`) : T('제출할까요? 제출 후에는 수정할 수 없습니다.', 'Submit now? You cannot change answers afterwards.'))) return;
      const { error } = await sb().rpc('submit_attempt', { p_attempt: TK.id }); if (error) { if (error.code === 'GW104' || error.code === 'GW103') return timeUp(); return fail(error) }
      leave(); toast(T('제출했습니다', 'Submitted')); P.render() },
    exResult: async el => { const { data: r, error } = await sb().rpc('get_attempt_result', { p_attempt: el.dataset.id }); if (error) return fail(error);
      const show = (it, v) => v == null ? `<span class="mute">${T('무응답', 'No answer')}</span>` : it.type === 'tf' ? (v ? T('참', 'True') : T('거짓', 'False')) : it.type === 'mc' || it.type === 'multi' ? [].concat(v).map(k => esc((it.options || [])[k] ?? k)).join(', ') : esc(v);
      const item = it => {
        const ok = it.score != null && Number(it.score) >= Number(it.points);
        return `<div style="display:block;padding:12px 0"><div class="row sp"><b>${esc(it.prompt)}</b><span class="chip ${it.score == null ? 'blue' : ok ? 'ok' : Number(it.score) > 0 ? 'warn' : 'bad'}">${it.score == null ? T('채점 중', 'Pending') : num(it.score) + '/' + num(it.points)}</span></div><div class="xs" style="margin-top:6px">${T('내 답', 'Your answer')}: ${show(it, it.response)}</div>${it.correct != null ? `<div class="xs mute">${T('정답', 'Correct')}: ${it.type === 'short' ? esc([].concat(it.correct).join(' / ')) : show(it, it.correct)}</div>` : ''}${it.feedback ? `<div class="xs" style="margin-top:6px;white-space:pre-wrap">${esc(it.feedback)}</div>` : ''}</div>` };
      P.modal(mdHead(esc(r.title)) + `<div class="d" style="font-size:34px">${r.score == null ? '–' : num(r.score)} <span class="mute" style="font-size:16px">/ ${num(r.total)}</span></div>${r.pending ? `<div class="callout" style="margin:10px 0">${T('서술형 채점이 끝나면 총점이 표시됩니다.', 'The total appears once essay answers are graded.')}</div>` : ''}${r.level === 'full' ? `<div class="list" style="margin-top:12px">${r.items.map(item).join('')}</div>` : ''}`, { drawer: true }) } });

  /* ======================================================== professor ======================================================== */
  const PX = {};   // { oid, roster, pp, qs, ex, items, att }
  const frozenQ = qid => PX.items.some(i => i.question_id === qid && PX.att.some(a => a.assessment_id === i.assessment_id));
  P.liveProfTabs.questions = { label: ['문제은행', 'Question bank'], render: async (oid, ctx) => {
    const qs = must(await sb().from('questions').select('*').eq('offering_id', oid).order('created_at')), ids = qs.map(q => q.id);
    const ex = must(await sb().from('assessments').select('id').eq('offering_id', oid)), exIds = ex.map(e => e.id);
    const items = exIds.length ? must(await sb().from('assessment_items').select('*').in('assessment_id', exIds)) : [], att = exIds.length ? must(await sb().from('attempts').select('id, assessment_id').in('assessment_id', exIds)) : [];
    Object.assign(PX, { oid, roster: ctx.roster, pp: ctx.pp, qs, items, att });
    const used = id => items.filter(i => i.question_id === id).length;
    return `<div class="row" style="margin:14px 0;gap:10px"><button class="btn xs dk" data-act="exQEdit">+ ${T('문제 추가', 'Add question')}</button><span class="xs mute">${T('정답은 교수·행정실만 볼 수 있습니다. 응시 기록이 있는 시험의 문제는 바꿀 수 없습니다.', 'Only faculty and the office can see answers. Questions of a taken exam are locked.')}</span></div>
<div class="card"><div class="list">${qs.map(q => `<div>${ico('bank')}<div class="gr"><b>${esc(q.prompt.length > 110 ? q.prompt.slice(0, 110) + '…' : q.prompt)}</b><div class="xs mute">${T(...QTYPE[q.type])} · ${num(q.points)}${T('점', ' pts')}${q.tags.length ? ' · ' + esc(q.tags.join(', ')) : ''} · ${T('시험', 'Exams')} ${used(q.id)}${frozenQ(q.id) ? ' · ' + T('잠김', 'locked') : ''}</div></div><button class="btn xs line" data-act="exQEdit" data-id="${q.id}">${T('수정', 'Edit')}</button></div>`).join('') || `<div class="empty">${T('아직 문제가 없습니다', 'No questions yet')}</div>`}</div></div>` } };

  const fields = (t) => `data-for="${t}"`;
  P.ACT.exType = el => { const f = el.form, t = f.type.value; f.querySelectorAll('[data-for]').forEach(x => { x.hidden = !x.dataset.for.split(' ').includes(t) }) };
  async function qEdit(id) {
    const q = id ? PX.qs.find(x => x.id === id) : null; let key = null;
    if (q && q.type !== 'essay') { const k = must(await sb().from('question_keys').select('*').eq('question_id', id)); key = k[0] || null }
    const lock = q && frozenQ(q.id), t = q ? q.type : 'mc', a = key ? key.answer : null;
    P.modal(mdHead(q ? T('문제 수정', 'Edit question') : T('문제 추가', 'Add question')) + (lock ? `<div class="callout" style="margin-bottom:10px">${T('응시 기록이 있는 시험에 쓰인 문제라 내용과 정답을 바꿀 수 없습니다 (태그만 수정 가능).', 'Used in a taken exam — text and answer are locked (tags can still change).')}</div>` : '') +
      `<form class="frm" data-submit="exQSave" data-id="${q ? q.id : ''}"><label class="fl">${T('유형', 'Type')}<select class="in" name="type" data-change="exType" ${q ? 'disabled' : ''}>${Object.entries(QTYPE).map(([k, v]) => `<option value="${k}" ${k === t ? 'selected' : ''}>${T(...v)}</option>`).join('')}</select></label>
<label class="fl">${T('문제', 'Question')}<textarea class="ta" name="prompt" required>${esc(q ? q.prompt : '')}</textarea></label>
<div class="two"><label class="fl">${T('기본 배점', 'Default points')}<input class="in" type="number" name="points" min="0.01" step="any" value="${q ? num(q.points) : '5'}" required></label><label class="fl">${T('태그 (쉼표)', 'Tags (comma)')}<input class="in" name="tags" value="${esc(q ? q.tags.join(', ') : '')}"></label></div>
<label class="fl" ${fields('mc multi')} ${['mc', 'multi'].includes(t) ? '' : 'hidden'}>${T('보기 (한 줄에 하나, 2~12개)', 'Options (one per line, 2–12)')}<textarea class="ta" name="options">${esc(q && q.options ? q.options.join('\n') : '')}</textarea></label>
<label class="fl" ${fields('mc')} ${t === 'mc' ? '' : 'hidden'}>${T('정답 번호', 'Correct option number')}<input class="in" type="number" name="k_mc" min="1" max="12" value="${t === 'mc' && a != null ? Number(a) + 1 : ''}"></label>
<label class="fl" ${fields('multi')} ${t === 'multi' ? '' : 'hidden'}>${T('정답 번호들 (쉼표, 예: 1, 3)', 'Correct option numbers (comma, e.g. 1, 3)')}<input class="in" name="k_multi" value="${t === 'multi' && Array.isArray(a) ? a.map(x => x + 1).join(', ') : ''}"></label>
<label class="fl" ${fields('multi')} ${t === 'multi' ? '' : 'hidden'} style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="partial" ${key && key.partial_credit ? 'checked' : ''}> ${T('부분 점수 (맞힌 수 − 틀린 수) [확인]', 'Partial credit (right − wrong) [confirm]')}</label>
<label class="fl" ${fields('tf')} ${t === 'tf' ? '' : 'hidden'}>${T('정답', 'Correct')}<select class="in" name="k_tf"><option value="true" ${a === true ? 'selected' : ''}>${T('참', 'True')}</option><option value="false" ${a === false ? 'selected' : ''}>${T('거짓', 'False')}</option></select></label>
<label class="fl" ${fields('short')} ${t === 'short' ? '' : 'hidden'}>${T('인정하는 답 (한 줄에 하나, 대소문자·공백 무시)', 'Accepted answers (one per line; case and spacing ignored)')}<textarea class="ta" name="k_short">${esc(t === 'short' && Array.isArray(a) ? a.join('\n') : '')}</textarea></label>
<p class="xs mute" ${fields('essay')} ${t === 'essay' ? '' : 'hidden'}>${T('서술형은 제출 후 교수가 직접 채점합니다.', 'Essays are graded by hand after submission.')}</p>
<div class="row" style="gap:10px"><button class="btn dk">${T('저장', 'Save')}</button>${q ? `<button type="button" class="btn line" data-act="exQDel" data-id="${q.id}">${T('삭제', 'Delete')}</button>` : ''}</div></form>`) }
  Object.assign(P.ACT, {
    exQEdit: el => qEdit(el && el.dataset && el.dataset.id).catch(e => toast(e.message)),
    exQSave: async f => { const d = new FormData(f), id = f.dataset.id, q = id ? PX.qs.find(x => x.id === id) : null, type = q ? q.type : d.get('type'), lines = s => String(s || '').split('\n').map(x => x.trim()).filter(Boolean);
      const rec = { prompt: d.get('prompt').trim(), points: Number(d.get('points')), tags: String(d.get('tags') || '').split(',').map(x => x.trim()).filter(Boolean) }; let key;
      if (type === 'mc' || type === 'multi') { rec.options = lines(d.get('options')); if (rec.options.length < 2 || rec.options.length > 12) return toast(T('보기는 2~12개여야 합니다', 'Provide 2 to 12 options')) } else rec.options = null;
      if (type === 'mc') { const k = Number(d.get('k_mc')); if (!Number.isInteger(k) || k < 1 || k > rec.options.length) return toast(T('정답 번호를 보기 범위 안에서 입력하세요', 'Enter a correct number within the options')); key = { answer: k - 1, partial_credit: false } }
      if (type === 'multi') { const ks = [...new Set(String(d.get('k_multi')).split(/[\s,]+/).filter(Boolean).map(Number))]; if (!ks.length || ks.some(k => !Number.isInteger(k) || k < 1 || k > rec.options.length)) return toast(T('정답 번호를 보기 범위 안에서 입력하세요', 'Enter correct numbers within the options')); key = { answer: ks.map(k => k - 1).sort((a, b) => a - b), partial_credit: d.get('partial') === 'on' } }
      if (type === 'tf') key = { answer: d.get('k_tf') === 'true', partial_credit: false };
      if (type === 'short') { const ks = lines(d.get('k_short')); if (!ks.length) return toast(T('인정하는 답을 한 개 이상 입력하세요', 'Enter at least one accepted answer')); key = { answer: ks, partial_credit: false } }
      let qid = id;
      if (id) { const { error } = await sb().from('questions').update({ ...rec, type }).eq('id', id); if (error) return fail(error) }
      else { const r = await sb().from('questions').insert({ ...rec, type, offering_id: PX.oid }).select('id').single(); if (r.error) return fail(r.error); qid = r.data.id }
      if (key) { const { error } = await sb().from('question_keys').upsert({ question_id: qid, ...key }); if (error) return fail(error) }
      P.close(); P.render() },
    exQDel: async el => { if (!confirm(T('이 문제를 삭제할까요?', 'Delete this question?'))) return; const { error } = await sb().from('questions').delete().eq('id', el.dataset.id); if (error) return fail(error); P.close(); P.render() } });

  /* ---- exams ---- */
  P.liveProfTabs.exams = { label: ['시험', 'Exams'], render: async (oid, ctx) => {
    const qs = must(await sb().from('questions').select('*').eq('offering_id', oid)), ex = must(await sb().from('assessments').select('*').eq('offering_id', oid).order('opens_at')), ids = ex.map(e => e.id);
    const items = ids.length ? must(await sb().from('assessment_items').select('*').in('assessment_id', ids)) : [], att = ids.length ? must(await sb().from('attempts').select('*').in('assessment_id', ids)) : [];
    Object.assign(PX, { oid, roster: ctx.roster, pp: ctx.pp, qs, ex, items, att });
    return `<div class="row" style="margin:14px 0;gap:10px"><button class="btn xs dk" data-act="exEdit">+ ${T('시험 만들기', 'New exam')}</button></div><div class="card"><div class="list">${ex.map(e => { const it = items.filter(i => i.assessment_id === e.id), tot = it.reduce((s, i) => s + Number(i.points), 0), at = att.filter(a => a.assessment_id === e.id), who = new Set(at.map(a => a.student_id)).size;
      return `<div>${ico('exam')}<div class="gr"><b>${esc(e.title)}</b> <span class="chip">${T(...KIND[e.kind])}</span><div class="xs mute">${esc(fdate(e.opens_at))} – ${esc(fdate(e.closes_at))} · ${e.time_limit_min}${T('분', ' min')} · ${T('응시', 'Attempts')} ${e.attempts_allowed} · ${it.length}${T('문항', ' q')} / ${num(tot)}${T('점', ' pts')} · ${T('응시자', 'Taken by')} ${who}/${ctx.roster.length}</div></div><span class="chip ${e.published ? 'ok' : ''}">${e.published ? T('공개', 'Published') : T('비공개', 'Draft')}</span>${e.released_at && e.release !== 'none' ? `<span class="chip blue">${e.release === 'full' ? T('답안 공개', 'Paper shown') : T('점수 공개', 'Score shown')}</span>` : ''}<button class="btn xs ac" data-act="exResults" data-id="${e.id}">${T('결과·채점', 'Results')}</button><button class="btn xs line" data-act="exItems" data-id="${e.id}">${T('문항', 'Questions')}</button><button class="btn xs line" data-act="exEdit" data-id="${e.id}">${T('설정', 'Settings')}</button></div>` }).join('') || `<div class="empty">${T('아직 시험이 없습니다', 'No exams yet')}</div>`}</div></div>` } };
  Object.assign(P.ACT, {
    exEdit: el => { const e = el && el.dataset && el.dataset.id ? PX.ex.find(x => x.id === el.dataset.id) : null;
      P.modal(mdHead(e ? T('시험 설정', 'Exam settings') : T('시험 만들기', 'New exam')) + `<form class="frm" data-submit="exSave" data-id="${e ? e.id : ''}"><div class="two"><label class="fl">${T('종류', 'Kind')}<select class="in" name="kind">${Object.entries(KIND).map(([k, v]) => `<option value="${k}" ${e && e.kind === k ? 'selected' : ''}>${T(...v)}</option>`).join('')}</select></label><label class="fl">${T('제목', 'Title')}<input class="in" name="title" value="${esc(e ? e.title : '')}" required></label></div>
<div class="two"><label class="fl">${T('응시 시작 가능', 'Opens')}<input class="in" type="datetime-local" name="opens" value="${e ? local(e.opens_at) : ''}" required></label><label class="fl">${T('응시 시작 마감', 'Last start')}<input class="in" type="datetime-local" name="closes" value="${e ? local(e.closes_at) : ''}" required></label></div>
<div class="two"><label class="fl">${T('제한 시간 (분)', 'Time limit (min)')}<input class="in" type="number" name="limit" min="1" max="600" value="${e ? e.time_limit_min : ''}" required></label><label class="fl">${T('응시 횟수', 'Attempts allowed')}<input class="in" type="number" name="attempts" min="1" max="20" value="${e ? e.attempts_allowed : ''}" required></label></div>
<label class="fl" style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="shuffle" ${e && e.shuffle ? 'checked' : ''}> ${T('문항 순서 섞기 (학생마다 다름)', 'Shuffle question order (per student)')}</label>
<label class="fl" style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="published" ${e && e.published ? 'checked' : ''}> ${T('학생에게 공개', 'Publish to students')}</label>
<p class="xs mute">${T('제한 시간·응시 횟수·시간대는 학교 규정 [확인]에 맞춰 직접 입력합니다. 응시 시작 마감 이후에는 새로 시작할 수 없고, 이미 시작한 응시는 제한 시간까지 계속됩니다.', 'Time limit, attempts and window follow the school’s rules [confirm]. After the last start time nobody can begin; attempts already running continue until their own limit.')}</p>
<div class="row" style="gap:10px"><button class="btn dk">${T('저장', 'Save')}</button>${e ? `<button type="button" class="btn line" data-act="exDel" data-id="${e.id}">${T('삭제', 'Delete')}</button>` : ''}</div></form>`) },
    exSave: async f => { const d = new FormData(f), id = f.dataset.id, rec = { kind: d.get('kind'), title: d.get('title').trim(), opens_at: new Date(d.get('opens')).toISOString(), closes_at: new Date(d.get('closes')).toISOString(), time_limit_min: Number(d.get('limit')), attempts_allowed: Number(d.get('attempts')), shuffle: d.get('shuffle') === 'on', published: d.get('published') === 'on' };
      if (new Date(rec.closes_at) <= new Date(rec.opens_at)) return toast(T('마감이 시작보다 늦어야 합니다', 'The end must be after the start'));
      const { error } = id ? await sb().from('assessments').update(rec).eq('id', id) : await sb().from('assessments').insert({ ...rec, offering_id: PX.oid }); if (error) return fail(error); P.close(); P.render() },
    exDel: async el => { if (!confirm(T('이 시험을 삭제할까요?', 'Delete this exam?'))) return; const { error } = await sb().from('assessments').delete().eq('id', el.dataset.id); if (error) return fail(error); P.close(); P.render() },
    exItems: el => itemsEditor(el.dataset.id),
    exAdd: async el => { const q = PX.qs.find(x => x.id === el.dataset.q), pos = Math.max(0, ...PX.items.filter(i => i.assessment_id === el.dataset.id).map(i => i.position)) + 1;
      const { error } = await sb().from('assessment_items').insert({ assessment_id: el.dataset.id, question_id: q.id, position: pos, points: q.points }); if (error) return fail(error); await refreshItems(); itemsEditor(el.dataset.id) },
    exRemove: async el => { const { error } = await sb().from('assessment_items').delete().eq('assessment_id', el.dataset.id).eq('question_id', el.dataset.q); if (error) return fail(error); await refreshItems(); itemsEditor(el.dataset.id) },
    exPoints: async f => { const pts = Number(new FormData(f).get('points')); if (!(pts > 0)) return toast(T('배점을 확인하세요', 'Check the points')); const { error } = await sb().from('assessment_items').update({ points: pts }).eq('assessment_id', f.dataset.id).eq('question_id', f.dataset.q); if (error) return fail(error); await refreshItems(); itemsEditor(f.dataset.id) } });
  const refreshItems = async () => { const ids = PX.ex.map(e => e.id); PX.items = ids.length ? must(await sb().from('assessment_items').select('*').in('assessment_id', ids)) : [] };
  function itemsEditor(eid) {
    const e = PX.ex.find(x => x.id === eid), mine = PX.items.filter(i => i.assessment_id === eid).sort((a, b) => a.position - b.position), taken = PX.att.some(a => a.assessment_id === eid), qs = by(PX.qs), rest = PX.qs.filter(q => !mine.some(i => i.question_id === q.id));
    P.modal(mdHead(esc(e.title) + ' · ' + T('문항', 'Questions')) + (taken ? `<div class="callout" style="margin-bottom:10px">${T('응시 기록이 있어 문항을 바꿀 수 없습니다.', 'This exam has been taken — its questions are locked.')}</div>` : '') +
      `<div class="xs mute" style="margin-bottom:8px">${mine.length}${T('문항', ' q')} · ${num(mine.reduce((s, i) => s + Number(i.points), 0))}${T('점', ' pts')}</div><div class="list">${mine.map((i, n) => { const q = qs[i.question_id]; return `<div style="display:block"><div class="row sp" style="gap:8px"><span><b>${n + 1}.</b> ${esc(q ? (q.prompt.length > 80 ? q.prompt.slice(0, 80) + '…' : q.prompt) : '?')} <span class="xs mute">${q ? T(...QTYPE[q.type]) : ''}</span></span>${taken ? `<span class="chip">${num(i.points)}</span>` : `<form class="row" data-submit="exPoints" data-id="${eid}" data-q="${i.question_id}" style="gap:6px"><input class="in" style="width:80px" type="number" name="points" min="0.01" step="any" value="${num(i.points)}" aria-label="${T('배점', 'Points')}"><button class="btn xs line">${T('배점', 'Pts')}</button><button type="button" class="btn xs line" data-act="exRemove" data-id="${eid}" data-q="${i.question_id}">✕</button></form>`}</div></div>` }).join('') || `<span class="mute sm">${T('문항이 없습니다', 'No questions yet')}</span>`}</div>` +
      (taken ? '' : `<h3 style="margin:16px 0 6px">${T('문제은행에서 추가', 'Add from the bank')}</h3><div class="list">${rest.map(q => `<div class="row sp"><span>${esc(q.prompt.length > 80 ? q.prompt.slice(0, 80) + '…' : q.prompt)} <span class="xs mute">${T(...QTYPE[q.type])} · ${num(q.points)}</span></span><button class="btn xs line" data-act="exAdd" data-id="${eid}" data-q="${q.id}">+</button></div>`).join('') || `<span class="mute sm">${T('추가할 문제가 없습니다. 문제은행 탭에서 만드세요.', 'Nothing left to add. Create questions in the bank tab.')}</span>`}</div>`), { drawer: true }) }

  /* ---- results, grading, release, extensions ---- */
  async function results(eid) {
    let e = PX.ex.find(x => x.id === eid), at, sc, ans;
    try { await sb().rpc('sweep_attempts', { p_assessment: eid });
      e = must(await sb().from('assessments').select('*').eq('id', eid))[0] || e;
      at = must(await sb().from('attempts').select('*').eq('assessment_id', eid).order('started_at'));
      sc = by(at.length ? must(await sb().from('attempt_scores').select('*').in('attempt_id', at.map(a => a.id))) : [], 'attempt_id');
      ans = at.length ? must(await sb().from('answers').select('*').in('attempt_id', at.map(a => a.id))) : [] } catch (x) { return toast(x.message) }
    const items = PX.items.filter(i => i.assessment_id === eid).sort((a, b) => a.position - b.position), qs = by(PX.qs), total = items.reduce((s, i) => s + Number(i.points), 0), name = sid => esc(pname(PX.pp[sid]));
    const essay = items.filter(i => (qs[i.question_id] || {}).type === 'essay');
    const rows = at.map(a => `<tr><td><b>${name(a.student_id)}</b></td><td>${a.attempt_no}</td><td><span class="chip ${a.status === 'graded' ? 'ok' : a.status === 'submitted' ? 'blue' : 'warn'}">${({ in_progress: T('응시 중', 'In progress'), submitted: T('채점 대기', 'To grade'), graded: T('채점 완료', 'Graded') })[a.status]}</span></td><td>${sc[a.id] ? num(sc[a.id].score) + ' / ' + num(total) : '–'}</td><td>${a.blur_count ? `<span class="chip ${a.blur_count > 5 ? 'warn' : ''}" title="${T('시험 중 창을 벗어난 횟수 (참고용)', 'Times the window lost focus (for reference only)')}">${a.blur_count}</span>` : '0'}</td></tr>`).join('');
    const toGrade = at.filter(a => a.status !== 'in_progress').flatMap(a => essay.map(i => ({ a, i, an: ans.find(x => x.attempt_id === a.id && x.question_id === i.question_id) })));
    P.modal(mdHead(esc(e.title) + ' · ' + T('결과·채점', 'Results')) +
      `<div class="card" style="margin-bottom:14px;background:var(--bg2,#f6f6f9)"><h3 style="margin:0 0 8px">${T('결과 공개', 'Release results')}</h3><form class="row" data-submit="exRelease" data-id="${eid}" style="gap:8px;flex-wrap:wrap"><select class="in" name="level" style="width:auto"><option value="none" ${e.release === 'none' || !e.released_at ? 'selected' : ''}>${T('공개 안 함', 'Hidden')}</option><option value="score" ${e.released_at && e.release === 'score' ? 'selected' : ''}>${T('점수만', 'Score only')}</option><option value="full" ${e.released_at && e.release === 'full' ? 'selected' : ''}>${T('점수 + 답안 + 정답', 'Score + paper + correct answers')}</option></select><button class="btn xs dk">${T('적용', 'Apply')}</button></form></div>
<div class="card" style="margin-bottom:14px"><h3 style="margin:0 0 8px">${T('시간 연장 (장애 학생 등)', 'Extra time (accommodation)')}</h3><form class="row" data-submit="exExtend" data-id="${eid}" style="gap:8px;flex-wrap:wrap"><select class="in" name="student" style="width:auto" aria-label="${T('학생', 'Student')}">${PX.roster.map(r => `<option value="${r.student_id}">${name(r.student_id)}</option>`).join('')}</select><input class="in" style="width:110px" type="number" name="min" min="0" max="1440" placeholder="${T('추가 분', 'Extra min')}" required aria-label="${T('추가 분', 'Extra minutes')}"><button class="btn xs line">${T('적용 (0=해제)', 'Apply (0 = remove)')}</button></form></div>
<h3 style="margin:0 0 6px">${T('응시 현황', 'Attempts')} <small>${at.length}</small></h3><div class="tw"><table class="t"><thead><tr><th>${T('학생', 'Student')}</th><th>#</th><th>${T('상태', 'Status')}</th><th>${T('점수', 'Score')}</th><th>${T('창 이탈', 'Blur')}</th></tr></thead><tbody>${rows || `<tr><td colspan="5" class="mute">${T('응시자가 없습니다', 'Nobody has taken it yet')}</td></tr>`}</tbody></table></div>` +
      (toGrade.length ? `<h3 style="margin:18px 0 6px">${T('서술형 채점', 'Essay grading')}</h3><div class="list">${toGrade.map(({ a, i, an }) => `<div style="display:block"><div class="row sp"><b>${name(a.student_id)}</b><span class="xs mute">#${a.attempt_no}</span></div><div class="xs mute" style="margin:4px 0">${esc(qs[i.question_id].prompt)}</div><div class="xs" style="white-space:pre-wrap;padding:8px 10px;background:var(--bg2,#f6f6f9);border-radius:12px">${an && an.response ? esc(an.response) : `<span class="mute">${T('무응답', 'No answer')}</span>`}</div>
<form class="row" data-submit="exGrade" data-id="${eid}" data-a="${a.id}" data-q="${i.question_id}" style="gap:8px;margin-top:8px;flex-wrap:wrap"><input class="in" style="width:100px" type="number" name="score" min="0" max="${num(i.points)}" step="any" placeholder="/ ${num(i.points)}" value="${an && an.manual_score != null ? num(an.manual_score) : ''}" required aria-label="${T('점수', 'Score')}"><input class="in" style="flex:1;min-width:140px" name="feedback" placeholder="${T('코멘트', 'Comment')}" value="${esc(an ? an.feedback || '' : '')}"><button class="btn xs line">${an && an.manual_score != null ? T('수정', 'Update') : T('채점', 'Grade')}</button></form></div>`).join('')}</div>` : ''), { drawer: true }) }
  Object.assign(P.ACT, {
    exResults: el => results(el.dataset.id),
    exGrade: async f => { const d = new FormData(f), { error } = await sb().rpc('grade_answer', { p_attempt: f.dataset.a, p_question: f.dataset.q, p_score: Number(d.get('score')), p_feedback: (d.get('feedback') || '').trim() || null });
      if (error) return error.code === '22023' ? toast(T('점수는 0과 배점 사이여야 합니다', 'Score must be between 0 and the points')) : fail(error); toast(T('채점했습니다', 'Graded')); results(f.dataset.id) },
    exRelease: async f => { const level = new FormData(f).get('level'), { error } = await sb().rpc('release_assessment', { p_assessment: f.dataset.id, p_level: level }); if (error) return fail(error);
      toast(level === 'none' ? T('결과를 비공개로 바꿨습니다', 'Results hidden') : T('학생에게 공개했습니다', 'Released to students')); results(f.dataset.id) },
    exExtend: async f => { const d = new FormData(f), { error } = await sb().rpc('grant_extension', { p_assessment: f.dataset.id, p_student: d.get('student'), p_extra_min: Number(d.get('min')) }); if (error) return fail(error); toast(T('적용했습니다', 'Applied')); results(f.dataset.id) } });

  /* professor sidebar "Question bank": pick a course */
  wrapView(PV, 'bank', () => screen(T('문제은행', 'Question bank'), 'lb', async () => {
    const offs = must(await sb().from('offerings').select('*').eq('professor_id', P.me.uid)), cs = by(must(await sb().from('courses').select('*')));
    if (!offs.length) return `<div class="card"><div class="empty">${T('담당 강좌가 없습니다', 'No offerings yet')}</div></div>`;
    return `<div class="card"><div class="list">${offs.map(o => { const c = cs[o.course_id]; return `<div>${ico('bank')}<div class="gr"><b>${esc(c ? c.code : '')} · ${esc(ctitle(c))}</b></div><a class="btn xs line" href="#/courses/${o.id}/questions">${T('문제은행', 'Questions')}</a><a class="btn xs dk" href="#/courses/${o.id}/exams">${T('시험', 'Exams')}</a></div>` }).join('')}</div></div>` }));
})();
