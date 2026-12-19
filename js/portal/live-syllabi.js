// Syllabus approval on the real database (migration 20270114000000_syllabi.sql).
// Professor: a "Syllabus" tab on the course screen (locked fields shown read-only, the rest editable until submitted).
// Office: a review list with approve / return. Rules live in the database; this file only shows them.
(() => {
  const AV = P.V.admin, sb = () => P.sb, live = () => P.me && P.me.live;
  const must = r => { if (r.error) throw r.error; return r.data };
  const ERR = { GW301: ['필수 항목을 모두 채우세요 (반려 시에는 사유 필수)', 'Fill in every required field (a note is required when returning)'], GW302: ['지금 상태에서는 할 수 없습니다', 'Not possible in the current state'], '42501': ['권한이 없습니다', 'Not allowed'] };
  const fail = e => { const m = ERR[e.code]; toast(m ? T(...m) : T('처리할 수 없습니다: ', 'Cannot do this: ') + e.message) };
  const ST = { draft: ['작성 중', 'Draft', ''], submitted: ['검토 대기', 'Awaiting review', 'blue'], approved: ['승인', 'Approved', 'ok'], returned: ['반려', 'Returned', 'bad'] };
  const chip = s => `<span class="chip ${ST[s][2]}">${T(ST[s][0], ST[s][1])}</span>`;
  const ctitle = c => !c ? '?' : P.lang === 'ko' ? (c.title_ko || c.title) : c.title;
  const fday = d => d ? new Date(d).toLocaleDateString(P.lang === 'ko' ? 'ko-KR' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '–';
  const FIELDS = [['contact', '연락처 (이메일·전화·면담 시간)', 'Contact (email, phone, office hours)', 2], ['meeting_times', '수업 시간', 'Meeting times', 2], ['components', '평가 구성 (비율)', 'Course components (weights)', 3], ['assignments', '과제 안내', 'Assignments', 3], ['late_policy', '지각 과제 정책', 'Late-work policy', 2], ['schedule', '주차별 일정', 'Weekly schedule', 6], ['bibliography', '참고 문헌', 'Bibliography', 3]];
  const REQ = new Set(['contact', 'meeting_times', 'components', 'late_policy', 'schedule']);
  const S = {};
  const lateOf = (s, due) => s && s.submitted_at && due && new Date(s.submitted_at) > new Date(due + 'T23:59:59');
  const dueChip = (s, due) => !due ? '' : lateOf(s, due) ? `<span class="chip bad">${T('기한 초과 제출', 'Submitted late')}</span>` : '';

  /* ---- professor tab ---- */
  P.liveProfTabs.syllabus = { label: ['강의계획서', 'Syllabus'], render: async (oid, ctx) => {
    const [sy, due, sc, cs] = await Promise.all([sb().from('syllabi').select('*').eq('offering_id', oid), sb().rpc('syllabus_due', { off: oid }), sb().from('grade_scale').select('letter, min_score').order('min_score', { ascending: false }), sb().from('courses').select('*').eq('id', ctx.o.course_id)]);
    const s = must(sy)[0] || null, cr = must(cs)[0] || null, dueOn = due.error ? null : due.data;
    S.oid = oid; S.s = s;
    const open = !s || s.status === 'draft' || s.status === 'returned';
    const locked = `<div class="card" style="margin-top:14px"><h2>${T('고정 항목', 'Locked by the program')} <small>${T('Gateway 양식 — 수정 불가', 'Gateway template — read only')}</small></h2><div style="margin-top:6px"><b>${esc(cr ? cr.code : '')} · ${esc(ctitle(cr))}</b> · ${cr ? Number(cr.credits) : '–'} ${T('학점', 'credits')}</div><div class="xs" style="margin-top:4px">${esc(cr && cr.description || '') || T('과목 설명 없음 [확인]', 'No description yet [confirm]')}</div><div class="xs mute" style="margin-top:6px">${T('과목명·코드·학점·설명·성적 구간은 교과목 정보에서 그대로 가져옵니다.', 'Title, code, credits, description and grading scale come straight from the course record.')}</div><div class="xs" style="margin-top:8px">${must(sc).map(r => `${esc(r.letter)} ≥ ${Number(r.min_score)}`).join(' · ') || T('등급 구간표 미설정 [확인]', 'Grade scale not set [confirm]')}</div></div>`;
    const banner = s && s.status === 'returned' && s.review_note ? `<div class="callout" style="margin-top:14px"><b>${T('반려 사유', 'Returned with note')}</b><div>${esc(s.review_note)}</div></div>` : '';
    const form = `<form class="frm card" style="margin-top:14px" data-submit="sySave">${FIELDS.map(([k, ko, en, rows]) => `<label class="fl">${T(ko, en)}${REQ.has(k) ? ' *' : ''}<textarea class="in" name="${k}" rows="${rows}" ${open ? '' : 'disabled'}>${esc(s ? s[k] : '')}</textarea></label>`).join('')}
${open ? `<div class="row" style="gap:8px"><button class="btn xs line" type="submit">${T('임시 저장', 'Save draft')}</button>${ctx.o.professor_id === P.me.uid ? `<button class="btn xs dk" type="button" data-act="sySubmit">${T('행정실에 제출', 'Submit to the office')}</button>` : `<span class="xs mute">${T('제출은 주 강사만 할 수 있습니다', 'Only the primary instructor can submit')}</span>`}</div>` : `<div class="xs mute">${T('제출 후에는 행정실이 반려하기 전까지 수정할 수 없습니다.', 'Locked until the office returns it.')}</div>`}</form>`;
    return `<div class="row" style="margin:14px 0 0;gap:10px;flex-wrap:wrap;align-items:center">${chip(s ? s.status : 'draft')} ${dueOn ? `<span class="xs mute">${T('제출 기한 (개강 6주 전)', 'Due (6 weeks before term)')}: ${esc(fday(dueOn))}</span>` : `<span class="xs mute">${T('학기 시작일이 없어 기한을 계산할 수 없습니다 [확인]', 'The term has no start date, so no due date [confirm]')}</span>`} ${dueChip(s, dueOn)}</div>${banner}${locked}${form}`;
  } };
  const read = f => Object.fromEntries(FIELDS.map(([k]) => [k, (new FormData(f).get(k) || '').toString()]));
  const save = async f => { const v = read(f); const r = S.s ? await sb().from('syllabi').update(v).eq('offering_id', S.oid) : await sb().from('syllabi').insert({ offering_id: S.oid, ...v }); if (r.error) { fail(r.error); return false } S.s = S.s || { ...v }; return true };

  /* ---- office review ---- */
  AV.syllabi = () => !live() ? { title: T('강의계획서', 'Syllabi'), html: `<div class="empty">${T('실제 계정에서만 사용할 수 있습니다', 'Available for real accounts only')}</div>` } : ({ title: T('강의계획서 승인', 'Syllabus approval'), html: '<div id="sy"><div class="empty">…</div></div>', after: async () => {
    const el = $('#sy'); try {
      const [ss, oo, cc, tt, pp] = await Promise.all(['syllabi', 'offerings', 'courses', 'terms', 'profiles'].map(t => sb().from(t).select('*')));
      const sm = Object.fromEntries(must(ss).map(x => [x.offering_id, x])), c = Object.fromEntries(must(cc).map(x => [x.id, x])), t = Object.fromEntries(must(tt).map(x => [x.id, x])), p = Object.fromEntries(must(pp).map(x => [x.id, x]));
      S.all = sm; const o = must(oo), rank = { submitted: 0, returned: 1, draft: 2, approved: 3, none: 2 };
      const st = x => (sm[x.id] || {}).status || 'none';
      const rows = [...o].sort((a, b) => rank[st(a)] - rank[st(b)]).map(x => { const s = sm[x.id], k = st(x), cr = c[x.course_id], due = (t[x.term_id] || {}).starts_on ? new Date(new Date(t[x.term_id].starts_on).getTime() - 42 * 864e5).toISOString().slice(0, 10) : null;
        return `<div><div class="gr"><b>${esc(cr ? cr.code : '')} · ${esc(ctitle(cr))}</b><div class="xs mute">${esc((t[x.term_id] || {}).code || '')} · ${esc((p[x.professor_id] || {}).full_name || '–')} · ${T('기한', 'Due')} ${esc(fday(due))}${s && s.submitted_at ? ' · ' + T('제출', 'Sent') + ' ' + esc(fday(s.submitted_at)) : ''}</div></div>${k === 'none' ? `<span class="chip">${T('미작성', 'Not started')}</span>` : chip(k)}${dueChip(s, due)}${s ? `<button class="btn xs ${k === 'submitted' ? 'dk' : 'line'}" data-act="syOpen" data-id="${x.id}">${k === 'submitted' ? T('검토', 'Review') : T('보기', 'View')}</button>` : ''}</div>` }).join('');
      S.off = Object.fromEntries(o.map(x => [x.id, { o: x, c: c[x.course_id] }]));
      el.innerHTML = `<div class="card"><h2>${T('강의계획서', 'Syllabi')} <small>${o.filter(x => st(x) === 'submitted').length} ${T('검토 대기', 'awaiting')}</small></h2><div class="xs mute" style="margin-bottom:8px">${T('강사는 개강 6주 전까지 제출하고, 센터 디렉터가 검토한 뒤 ADVANCE 사무국에 전달합니다 (운영 매뉴얼 §4).', 'Instructors submit 6 weeks before the term; the director reviews and forwards to the ADVANCE office (Manual §4).')}</div><div class="list">${rows || `<div class="empty">${T('개설 강좌가 없습니다', 'No offerings')}</div>`}</div></div>`;
    } catch (e) { el.innerHTML = `<div class="callout">${T('불러오지 못했습니다. 마이그레이션(20270114000000_syllabi.sql)이 적용됐는지 확인하세요.', 'Could not load. Check that migration 20270114000000_syllabi.sql has been applied.')}</div>` }
  } });

  Object.assign(P.ACT, {
    sySave: async f => { if (await save(f)) { toast(T('저장했습니다', 'Saved')); P.render() } },
    sySubmit: async el => { const f = el.closest('form'); if (!(await save(f))) return;
      const { error } = await sb().rpc('submit_syllabus', { p_offering: S.oid }); if (error) return fail(error); toast(T('제출했습니다', 'Submitted')); P.render() },
    syOpen: el => { const s = S.all[el.dataset.id], x = S.off[el.dataset.id], sub = s.status === 'submitted';
      P.modal(mdHead(`${x.c ? x.c.code : ''} · ${ctitle(x.c)}`) + `<div class="frm">${FIELDS.map(([k, ko, en]) => `<div><div class="xs mute">${T(ko, en)}</div><div style="white-space:pre-wrap">${esc(s[k]) || '–'}</div></div>`).join('')}
${sub ? `<label class="fl">${T('반려 사유 (반려할 때 필수)', 'Note (required when returning)')}<textarea class="in" id="syNote" rows="3"></textarea></label><div class="row" style="gap:8px"><button class="btn xs dk" data-act="syReview" data-id="${el.dataset.id}" data-ok="1">${T('승인', 'Approve')}</button><button class="btn xs line" data-act="syReview" data-id="${el.dataset.id}">${T('반려', 'Return')}</button></div>`
        : s.status === 'approved' ? `<label class="fl">${T('수정 요청 사유', 'Note for the instructor')}<textarea class="in" id="syNote" rows="2"></textarea></label><button class="btn xs line" data-act="syReopen" data-id="${el.dataset.id}">${T('수정 요청 (다시 열기)', 'Reopen for edits')}</button>` : (s.review_note ? `<div class="callout">${esc(s.review_note)}</div>` : '')}</div>`, { wide: true }) },
    syReview: async el => { const { error } = await sb().rpc('review_syllabus', { p_offering: el.dataset.id, p_approve: !!el.dataset.ok, p_note: ($('#syNote') || {}).value || null }); if (error) return fail(error); P.close(); toast(el.dataset.ok ? T('승인했습니다', 'Approved') : T('반려했습니다', 'Returned')); P.render() },
    syReopen: async el => { const { error } = await sb().rpc('reopen_syllabus', { p_offering: el.dataset.id, p_note: ($('#syNote') || {}).value || '' }); if (error) return fail(error); P.close(); toast(T('다시 열었습니다', 'Reopened')); P.render() }
  });
})();
