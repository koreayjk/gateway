// Cohort attendance on the real database (office). Pick a course, a lecture and a cohort, then mark the whole cohort as having attended in person
// (or clear it) in one click. It sits above the learning alerts on the Attendance page. Uses mark_cohort_attendance (migration 20270111000000_cohorts.sql).
(() => {
  const AV = P.V.admin, sb = () => P.sb, live = () => P.me && P.me.live, prev = AV.attendance;
  const must = r => { if (r.error) throw r.error; return r.data };
  const S = {};
  const nm = (en, ko) => P.lang === 'ko' ? ko || en : en;
  AV.attendance = a => { const v = prev(a); if (!live()) return v;
    return { ...v, html: `<div class="card" style="margin-bottom:14px"><h2>${T('수업 출석 일괄 처리 (기수 단위)', 'Mark attendance by cohort')}</h2><p class="xs mute" style="margin:0 0 10px">${T('기수를 고르면 그 기수의 수강생 전원을 오프라인 수업 출석으로 한 번에 표시합니다. 다른 학생의 표시는 그대로 두며, 개별 수정은 교수의 ‘출석·시청 현황’에서 합니다.', 'Choose a cohort to mark all its enrolled students as present in person at once. Other students’ marks stay as they are; individual changes are made in the professor’s attendance list.')}</p><div id="caBody"><div class="empty">…</div></div></div>` + v.html, after: () => { v.after && v.after(); caLoad() } } };
  async function caLoad() {
    const el = $('#caBody'); if (!el) return;
    try {
      const [oo, cc, ch] = await Promise.all([sb().from('offerings').select('id, course_id, section, cohort_id, term_id'), sb().from('courses').select('id, code, title, title_ko'), sb().from('cohorts').select('id, number, name, name_ko').order('number')]).then(r => r.map(must));
      S.offs = oo; S.course = Object.fromEntries(cc.map(c => [c.id, c])); S.cohorts = ch;
      if (!ch.length) return el.innerHTML = `<div class="empty">${T('먼저 ‘학사 구조 → 기수’에서 기수를 만드세요.', 'Create cohorts first under Academic structure → Cohorts.')}</div>`;
      if (!oo.length) return el.innerHTML = `<div class="empty">${T('개설된 강좌가 없습니다', 'No offerings yet')}</div>`;
      S.oid = S.oid && oo.some(o => o.id === S.oid) ? S.oid : oo[0].id;
      el.innerHTML = `<div class="row" style="gap:8px;flex-wrap:wrap;align-items:end"><label class="fl">${T('강좌', 'Course')}<select class="sel" data-change="caOff">${oo.map(o => { const c = S.course[o.course_id]; return `<option value="${o.id}" ${o.id === S.oid ? 'selected' : ''}>${esc((c ? c.code : '?') + '-' + o.section + (c ? ' · ' + nm(c.title, c.title_ko) : ''))}</option>` }).join('')}</select></label><label class="fl">${T('강의', 'Lecture')}<select class="sel" id="caLes" data-change="caInfo"><option>…</option></select></label><label class="fl">${T('기수', 'Cohort')}<select class="sel" id="caCoh" data-change="caInfo">${ch.map(c => `<option value="${c.id}">${esc(c.number + '. ' + nm(c.name, c.name_ko))}</option>`).join('')}</select></label></div><div class="sm" id="caInfo" style="margin:10px 0"></div><div class="row" style="gap:8px"><button class="btn xs dk" data-act="caMark" data-on="1">${T('기수 전체 출석 처리', 'Mark whole cohort present')}</button><button class="btn xs line" data-act="caMark" data-on="">${T('기수 전체 해제', 'Clear whole cohort')}</button></div>`;
      const o = oo.find(x => x.id === S.oid); if (o && o.cohort_id) { const sel = $('#caCoh'); if (sel) sel.value = o.cohort_id }
      await caLessons();
    } catch (e) { el.innerHTML = `<div class="callout">${T('불러오지 못했습니다. 마이그레이션(20270111000000_cohorts.sql)이 적용됐는지 확인하세요.', 'Could not load. Check that migration 20270111000000_cohorts.sql has been applied.')}<div class="xs mute">${esc(e.message || '')}</div></div>` }
  }
  async function caLessons() {
    const mods = must(await sb().from('modules').select('id, position, title').eq('offering_id', S.oid).order('position')), sel = $('#caLes'); if (!sel) return;
    const les = mods.length ? must(await sb().from('lessons').select('id, module_id, position, title, kind').in('module_id', mods.map(m => m.id)).eq('kind', 'video')) : [];
    const mp = Object.fromEntries(mods.map(m => [m.id, m]));
    S.les = les.sort((a, b) => mp[a.module_id].position - mp[b.module_id].position || a.position - b.position);
    sel.innerHTML = S.les.map(l => `<option value="${l.id}">${esc(mp[l.module_id].title + ' · ' + l.title)}</option>`).join('') || `<option value="">${T('영상 강의가 없습니다', 'No video lectures')}</option>`;
    P.ACT.caInfo();
  }
  Object.assign(P.ACT, {
    caOff: el => { S.oid = el.value; const o = S.offs.find(x => x.id === S.oid); if (o && o.cohort_id) $('#caCoh').value = o.cohort_id; caLessons().catch(() => {}) },
    caInfo: async () => { const les = $('#caLes') && $('#caLes').value, coh = $('#caCoh') && $('#caCoh').value, el = $('#caInfo'); if (!el) return; if (!les) return el.textContent = '';
      try {
        const en = must(await sb().from('enrollments').select('student_id').eq('offering_id', S.oid).eq('status', 'enrolled')), rec = must(await sb().from('student_records').select('student_id, cohort_id').eq('cohort_id', coh));
        const ids = new Set(rec.map(r => r.student_id)), inCourse = en.filter(e => ids.has(e.student_id)).map(e => e.student_id);
        const pr = inCourse.length ? must(await sb().from('lesson_progress').select('student_id, source').eq('lesson_id', les).eq('source', 'offline').in('student_id', inCourse)) : [];
        el.innerHTML = T(`이 강좌를 듣는 이 기수 학생 <b>${inCourse.length}</b>명 중 <b>${pr.length}</b>명이 오프라인 출석으로 표시돼 있습니다.`, `<b>${pr.length}</b> of <b>${inCourse.length}</b> students of this cohort in the course are marked present in person.`);
      } catch (e) { el.textContent = '' } },
    caMark: async el => { const les = $('#caLes').value, coh = $('#caCoh').value, on = !!el.dataset.on; if (!les || !coh) return toast(T('강의와 기수를 고르세요', 'Choose a lecture and a cohort'));
      if (!confirm(on ? T('이 기수의 수강생 전원을 출석으로 표시할까요?', 'Mark every enrolled student of this cohort as present?') : T('이 기수의 출석 표시를 모두 해제할까요? (온라인 시청 기록은 돌아옵니다)', 'Clear this cohort’s present marks? (Online progress comes back.)'))) return;
      const { data, error } = await sb().rpc('mark_cohort_attendance', { p_lesson: les, p_cohort: coh, p_on: on }); if (error) return toast(error.code === '42501' ? T('권한이 없습니다', 'Not allowed') : T('처리할 수 없습니다: ', 'Cannot do this: ') + error.message);
      toast(on ? T(`${data}명을 출석 처리했습니다`, `${data} student(s) marked present`) : T(`${data}명의 출석 표시를 해제했습니다`, `Cleared for ${data} student(s)`)); P.ACT.caInfo() }
  });
})();
