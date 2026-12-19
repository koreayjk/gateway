// Berea groups on the real database (migration 20270117000000_berea.sql).
//  * Berea leader (a professor account): a "Berea" page with each student's credits, courses in progress and study plan; plan editing and enrolment.
//  * Student: a "My study plan" card under Grades & record.
// Who may see or change what is decided by the database (RLS and the berea_overview / leader_enroll functions); this file only shows it.
(() => {
  const PV = P.V.professor, SV = P.V.student, sb = () => P.sb, live = () => P.me && P.me.live;
  const must = r => { if (r.error) throw r.error; return r.data };
  const TARGET = 24;   // credits of the basic programme [confirm]
  const S = {};
  const ERR = { '42501': ['권한이 없습니다', 'Not allowed'], '22023': ['이 학생은 이 수업에 등록할 수 없습니다 (다른 베뢰아·기수 전용이거나 활성 학적이 아닙니다)', 'This student cannot join that class (another Berea or cohort, or no active record)'], '23505': ['이미 등록되어 있습니다', 'Already enrolled'], '53400': ['정원이 찼습니다', 'The class is full'] };
  const fail = e => { const m = ERR[e.code]; toast(m ? T(...m) : T('처리할 수 없습니다: ', 'Cannot do this: ') + e.message) };
  const ct = c => !c ? '?' : P.lang === 'ko' ? (c.title_ko || c.title) : c.title;
  const bn = b => b ? (P.lang === 'ko' ? (b.name_ko || b.name) + ' 베뢰아' : b.name + ' Berea') : '';
  const cn = b => b ? (P.lang === 'ko' ? b.country_name_ko || b.country_name : b.country_name) : '';
  const tn = t => t ? (P.lang === 'ko' ? t.name_ko || t.name : t.name) || t.code : '';
  const sname = s => P.lang === 'ko' ? (s.name_ko || s.name) : s.name;
  const pct = n => Math.min(100, Math.round(n / TARGET * 100));

  PV.berea = () => !live() ? { title: T('베뢰아', 'Berea'), html: `<div class="empty">${T('실제 계정에서만 사용할 수 있습니다', 'Available for real accounts only')}</div>` } : ({ title: T('베뢰아', 'Berea'), html: '<div id="br"><div class="empty">…</div></div>', after: async () => {
    const el = $('#br'); try { await load(el) } catch (e) { el.innerHTML = `<div class="callout">${T('불러오지 못했습니다. 마이그레이션(20270117000000_berea.sql)이 적용됐는지 확인하세요.', 'Could not load. Check that migration 20270117000000_berea.sql has been applied.')}</div>` } } });

  async function load(el) {
    const [bb, cc, tt] = await Promise.all([sb().from('bereas').select('*').eq('leader_id', P.me.uid).order('country_code'), sb().from('courses').select('*').order('code'), sb().from('terms').select('*').order('starts_on')]);
    const bs = must(bb).filter(b => b.active); S.courses = must(cc).filter(c => c.active !== false); S.terms = must(tt); S.cmap = Object.fromEntries(S.courses.map(c => [c.id, c])); S.tmap = Object.fromEntries(S.terms.map(t => [t.id, t]));
    if (!bs.length) return void (el.innerHTML = `<div class="empty">${T('리더로 지정된 베뢰아가 없습니다. 행정실에 문의하세요.', 'You are not the leader of a Berea yet. Ask the office.')}</div>`);
    S.bid = S.bid && bs.some(b => b.id === S.bid) ? S.bid : bs[0].id; S.bs = bs;
    S.ov = must(await sb().rpc('berea_overview', { p_berea: S.bid })); const b = S.ov.berea, st = S.ov.students;
    const core = S.courses.filter(c => c.is_core);
    el.innerHTML = `${bs.length > 1 ? `<label class="fl" style="max-width:320px">${T('베뢰아', 'Berea')}<select class="sel" data-change="brPick">${bs.map(x => `<option value="${x.id}" ${x.id === S.bid ? 'selected' : ''}>${esc(cn(x) + ' · ' + bn(x))}</option>`).join('')}</select></label>` : ''}
<div class="card"><h2>${esc(cn(b))} · ${esc(bn(b))} <small>${st.length} ${T('명', 'students')}</small></h2>
<div class="xs mute" style="margin-bottom:10px">${core.length ? T('핵심 과목 (센터가 줌으로 직접 강의): ', 'Core courses (taught live by the Institute): ') + core.map(c => esc(c.code)).join(' · ') : T('아직 핵심 과목이 지정되지 않았습니다 (행정실 → 교과목).', 'No core courses are marked yet (office → Courses).')}</div>
<div class="tw"><table class="t"><thead><tr><th>${T('학생', 'Student')}</th><th>${T('이수 학점', 'Credits')}</th><th>${T('수강 중', 'In progress')}</th><th>${T('계획', 'Planned')}</th></tr></thead><tbody>${st.map(s => `<tr class="click" data-act="brStudent" data-id="${s.student_id}"><td><b>${esc(sname(s))}</b> ${s.protected ? `<span class="chip">${T('보호', 'Protected')}</span>` : ''}<div class="xs mute">${esc(s.student_no || '')}${s.email ? ' · ' + esc(s.email) : ''}</div></td><td style="min-width:150px"><div class="row"><div class="pb" style="flex:1"><i style="width:${pct(Number(s.credits_earned))}%"></i></div><span class="xs">${Number(s.credits_earned)}/${TARGET}</span></div></td><td>${s.current.length}</td><td>${s.plan.length}</td></tr>`).join('') || `<tr><td colspan="4" class="empty">${T('이 베뢰아에 배정된 학생이 없습니다', 'No students in this Berea yet')}</td></tr>`}</tbody></table></div></div>`;
  }

  function statusOf(s, c) { const p = s.plan.find(x => x.course_id === c.id);
    return s.done.includes(c.id) ? ['done', T('이수', 'Completed'), 'ok'] : s.current.includes(c.id) ? ['now', T('수강 중', 'In progress'), 'blue'] : p ? ['plan', p.term_id ? T('계획 · ', 'Planned · ') + tn(S.tmap[p.term_id]) : T('계획됨', 'Planned'), ''] : ['none', T('미계획', 'Not planned'), 'warn'] }

  async function drawStudent(id) {
    const s = S.ov.students.find(x => x.student_id === id); if (!s) return;
    const offs = must(await sb().from('offerings').select('*')); S.offs = offs;
    const rows = S.courses.map(c => { const [k, label, tone] = statusOf(s, c), p = s.plan.find(x => x.course_id === c.id);
      const open = offs.filter(o => o.course_id === c.id && (o.berea_id === null || o.berea_id === S.bid));
      return `<div><div class="gr"><b>${esc(c.code)} · ${esc(ct(c))}</b> ${c.is_core ? `<span class="chip">${T('핵심', 'Core')}</span>` : ''}<div class="xs mute">${Number(c.credits)} ${T('학점', 'cr')}</div></div><span class="chip ${tone}">${label}</span>
${k === 'done' || k === 'now' ? '' : `<select class="sel" data-change="brPlan" data-sid="${id}" data-cid="${c.id}" aria-label="${T('학기', 'Term')}"><option value="">${T('미정', 'No term')}</option>${S.terms.map(t => `<option value="${t.id}" ${p && p.term_id === t.id ? 'selected' : ''}>${esc(tn(t))}</option>`).join('')}</select>${p ? '' : `<button class="btn xs line" data-act="brAdd" data-sid="${id}" data-cid="${c.id}">${T('계획에 추가', 'Add to plan')}</button>`}${p ? `<button class="btn xs line" data-act="brDel" data-sid="${id}" data-cid="${c.id}" aria-label="${T('계획에서 빼기', 'Remove from plan')}">✕</button>` : ''}${open.length ? `<button class="btn xs dk" data-act="brEnroll" data-sid="${id}" data-cid="${c.id}">${T('수강 등록', 'Enrol')}</button>` : ''}`}</div>` }).join('');
    P.modal(mdHead(esc(sname(s)) + ' <span class="xs mute">' + Number(s.credits_earned) + '/' + TARGET + ' ' + T('학점', 'credits') + '</span>') + `<div class="xs mute" style="margin-bottom:8px">${T('이수 학점 목표는 24학점 [확인]. 수강 등록은 모든 베뢰아 공통 수업(줌)과 이 베뢰아 전용 수업만 가능합니다.', 'The target is 24 credits [confirm]. You can enrol into shared (Zoom) classes and this Berea’s own classes only.')}</div><div class="list" id="brRows">${rows || `<div class="empty">${T('교과목이 없습니다', 'No courses')}</div>`}</div>`, { wide: true });
  }
  async function reload(id) { const el = $('#br'); S.ov = must(await sb().rpc('berea_overview', { p_berea: S.bid })); if (el) await load(el); if (id) await drawStudent(id) }

  Object.assign(P.ACT, {
    brPick: async el => { S.bid = el.value; await load($('#br')) },
    brStudent: el => drawStudent(el.dataset.id),
    brAdd: async el => { const { error } = await sb().from('study_plan_items').insert({ student_id: el.dataset.sid, course_id: el.dataset.cid }); if (error) return fail(error); await reload(el.dataset.sid) },
    brPlan: async el => { const { error } = await sb().from('study_plan_items').update({ term_id: el.value || null }).eq('student_id', el.dataset.sid).eq('course_id', el.dataset.cid);
      if (error) return fail(error); const s = S.ov.students.find(x => x.student_id === el.dataset.sid), p = s.plan.find(x => x.course_id === el.dataset.cid);
      if (!p) { const r = await sb().from('study_plan_items').insert({ student_id: el.dataset.sid, course_id: el.dataset.cid, term_id: el.value || null }); if (r.error) return fail(r.error) }
      await reload(el.dataset.sid) },
    brDel: async el => { const { error } = await sb().from('study_plan_items').delete().eq('student_id', el.dataset.sid).eq('course_id', el.dataset.cid); if (error) return fail(error); await reload(el.dataset.sid) },
    brEnroll: async el => { const c = S.cmap[el.dataset.cid], open = S.offs.filter(o => o.course_id === c.id && (o.berea_id === null || o.berea_id === S.bid));
      // the class that matches the planned term, else the latest open one
      const s = S.ov.students.find(x => x.student_id === el.dataset.sid), p = s.plan.find(x => x.course_id === c.id), o = open.find(x => p && x.term_id === p.term_id) || open[open.length - 1];
      if (!confirm(T(`${ct(c)} (${tn(S.tmap[o.term_id])}${o.berea_id ? ' · 베뢰아 전용' : ' · 공통 줌 수업'}) 수업에 등록할까요?`, `Enrol in ${ct(c)} (${tn(S.tmap[o.term_id])}${o.berea_id ? ', Berea class' : ', shared Zoom class'})?`))) return;
      const { error } = await sb().rpc('leader_enroll', { p_student: el.dataset.sid, p_offering: o.id }); if (error) return fail(error); toast(T('수강 등록했습니다', 'Enrolled')); await reload(el.dataset.sid) }
  });

  /* ---- student: "My study plan" under Grades & record ---- */
  const prev = SV.grades;
  SV.grades = a => { const v = prev(a); if (!live()) return v;
    return { ...v, html: v.html + '<div id="bp"></div>', after: async () => { if (v.after) await v.after(); const el = $('#bp'); if (!el) return;
      try { const [pl, cc, tt, bb] = await Promise.all([sb().from('study_plan_items').select('*'), sb().from('courses').select('*'), sb().from('terms').select('*'), sb().from('bereas').select('*')]);
        const plan = must(pl), cm = Object.fromEntries(must(cc).map(c => [c.id, c])), tm = Object.fromEntries(must(tt).map(t => [t.id, t])), b = must(bb)[0];
        if (!plan.length && !b) return;
        el.innerHTML = `<div class="card" style="margin-top:14px"><h2>${T('내 이수 계획', 'My study plan')} ${b ? `<small>${esc(cn(b))} · ${esc(bn(b))}</small>` : ''}</h2><div class="list">${plan.map(p => `<div><div class="gr"><b>${esc((cm[p.course_id] || {}).code || '')} · ${esc(ct(cm[p.course_id]))}</b></div><span class="chip">${p.term_id ? esc(tn(tm[p.term_id])) : T('학기 미정', 'Term not set')}</span></div>`).join('') || `<div class="empty">${T('아직 계획이 없습니다. 베뢰아 리더가 계획을 세워 줍니다.', 'No plan yet. Your Berea leader will set it up with you.')}</div>`}</div></div>` } catch (e) { /* migration not applied yet: show nothing */ } } } };
})();
