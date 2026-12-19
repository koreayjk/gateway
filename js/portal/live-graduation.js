// Graduation application on the real database (migration 20270118000000_grading_graduation.sql).
// Student: under Grades & record, apply for a program you have completed and give the English name to print.
// Office: "Graduation" page to approve, reject (with a note) and mark issued. Completion is checked by the database, not here.
(() => {
  const SV = P.V.student, AV = P.V.admin, sb = () => P.sb, live = () => P.me && P.me.live;
  const must = r => { if (r.error) throw r.error; return r.data };
  const ERR = { GW501: ['아직 이수가 끝나지 않은 과정입니다', 'This program is not complete yet'], GW502: ['이미 신청했습니다', 'You have already applied'], GW503: ['지금 상태에서는 할 수 없습니다', 'Not possible in the current state'],
    '22023': ['영문 이름을 알파벳으로 입력하세요 (반려할 때는 사유 필수)', 'Use English letters for the printed name (a note is required when rejecting)'], '42501': ['권한이 없습니다', 'Not allowed'] };
  const fail = e => { const m = ERR[e.code]; toast(m ? T(...m) : T('처리할 수 없습니다: ', 'Cannot do this: ') + e.message) };
  const ST = { submitted: ['검토 대기', 'Awaiting review', 'blue'], approved: ['승인', 'Approved', 'ok'], rejected: ['반려', 'Rejected', 'bad'], issued: ['발급 완료', 'Issued', 'ok'] };
  const chip = s => `<span class="chip ${ST[s][2]}">${T(ST[s][0], ST[s][1])}</span>`;
  const pn = p => !p ? '?' : P.lang === 'ko' ? (p.name_ko || p.name) : p.name;
  const fday = d => d ? new Date(d).toLocaleDateString(P.lang === 'ko' ? 'ko-KR' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '–';

  /* ---- student ---- */
  const prev = SV.grades;
  SV.grades = a => { const v = prev(a); if (!live()) return v;
    return { ...v, html: v.html + '<div id="gd"></div>', after: async () => { if (v.after) await v.after(); const el = $('#gd'); if (!el) return;
      try { const [au, pg, ga] = await Promise.all([sb().rpc('achievement_audit', {}), sb().from('programs').select('id, code, name, name_ko'), sb().from('graduation_applications').select('*')]);
        const items = au.error || !au.data ? [] : au.data.items || [], progs = Object.fromEntries(must(pg).map(p => [p.code, p])), apps = must(ga), byProg = Object.fromEntries(apps.filter(x => x.status !== 'rejected').map(x => [x.program_id, x]));
        const ready = items.filter(i => i.complete && progs[i.code] && !byProg[progs[i.code].id]);
        if (!ready.length && !apps.length) return;
        el.innerHTML = `<div class="card" style="margin-top:14px"><h2>${T('졸업·수료 신청', 'Apply to graduate')}</h2><div class="list">${apps.map(x => { const p = Object.values(progs).find(q => q.id === x.program_id);
          return `<div><div class="gr"><b>${esc(pn(p))}</b><div class="xs mute">${esc(x.printed_name)} · ${esc(fday(x.applied_at))}${x.note ? ' · ' + esc(x.note) : ''}</div></div>${chip(x.status)}</div>` }).join('')}
${ready.map(i => `<form class="frm" data-submit="gdApply" data-code="${esc(i.code)}" style="margin-top:8px"><div class="gr"><b>${esc(P.lang === 'ko' ? i.name_ko || i.name : i.name)}</b> <span class="chip ok">${T('이수 완료', 'Complete')}</span></div><div class="two"><label class="fl">${T('증서에 인쇄할 영문 이름', 'Name to print on the certificate (English)')}<input class="in" name="printed_name" required maxlength="80" pattern="[A-Za-z][A-Za-z .'\\-]{1,78}" placeholder="Minjun Kim"></label><button class="btn dk sm">${T('신청', 'Apply')}</button></div></form>`).join('')}</div>
<p class="xs mute" style="margin-top:10px">${T('졸업비 $90 (운영 매뉴얼 기준) [확인]. 공식 증서는 Gateway가 발급하고, 센터 사본은 별도입니다.', 'Graduation fee $90 (Operations Manual) [confirm]. Gateway issues the official certificate; the center copy is separate.')}</p></div>` } catch (e) { /* migration not applied yet */ } } } };

  /* ---- office ---- */
  AV.graduation = () => !live() ? { title: T('졸업 신청', 'Graduation'), html: `<div class="empty">${T('실제 계정에서만 사용할 수 있습니다', 'Available for real accounts only')}</div>` } : ({ title: T('졸업 신청', 'Graduation'), html: '<div id="gdo"><div class="empty">…</div></div>', after: async () => {
    const el = $('#gdo'); try {
      const [ga, pg, pr] = await Promise.all([sb().from('graduation_applications').select('*').order('applied_at', { ascending: false }), sb().from('programs').select('id, name, name_ko'), sb().from('profiles').select('id, full_name, full_name_ko')]);
      const progs = Object.fromEntries(must(pg).map(p => [p.id, p])), pp = Object.fromEntries(must(pr).map(p => [p.id, { name: p.full_name, name_ko: p.full_name_ko }])), rank = { submitted: 0, approved: 1, issued: 2, rejected: 3 };
      const rows = must(ga).sort((a, b) => rank[a.status] - rank[b.status]);
      el.innerHTML = `<div class="card"><h2>${T('졸업·수료 신청', 'Graduation applications')} <small>${rows.filter(x => x.status === 'submitted').length} ${T('검토 대기', 'awaiting')}</small></h2><div class="list">${rows.map(x => `<div><div class="gr"><b>${esc(pn(pp[x.student_id]))}</b> · ${esc(pn(progs[x.program_id]))}<div class="xs mute">${T('증서 영문 이름', 'Printed name')}: <b>${esc(x.printed_name)}</b> · ${esc(fday(x.applied_at))}${x.note ? ' · ' + esc(x.note) : ''}</div></div>${chip(x.status)}
${x.status === 'submitted' ? `<button class="btn xs dk" data-act="gdReview" data-id="${x.id}" data-s="approved">${T('승인', 'Approve')}</button><button class="btn xs line" data-act="gdReview" data-id="${x.id}" data-s="rejected">${T('반려', 'Reject')}</button>` : x.status === 'approved' ? `<button class="btn xs dk" data-act="gdReview" data-id="${x.id}" data-s="issued">${T('발급 완료 표시', 'Mark issued')}</button>` : ''}</div>`).join('') || `<div class="empty">${T('신청이 없습니다', 'No applications')}</div>`}</div><p class="xs mute" style="margin-top:10px">${T('공식 증서는 Gateway가 발급합니다. 여기서는 센터 사본 발급 여부를 기록합니다.', 'Gateway issues the official certificate; this records the center copy.')}</p></div>`;
    } catch (e) { el.innerHTML = `<div class="callout">${T('불러오지 못했습니다. 마이그레이션(20270118000000_grading_graduation.sql)을 확인하세요.', 'Could not load. Check migration 20270118000000_grading_graduation.sql.')}</div>` } } });

  Object.assign(P.ACT, {
    gdApply: async f => { const code = f.dataset.code, { data: ps, error: e1 } = await sb().from('programs').select('id').eq('code', code); if (e1 || !ps.length) return fail(e1 || { code: '22023', message: 'program' });
      const { error } = await sb().rpc('apply_graduation', { p_program: ps[0].id, p_printed_name: new FormData(f).get('printed_name') }); if (error) return fail(error); toast(T('신청했습니다', 'Applied')); P.render() },
    gdReview: async el => { let note = null; if (el.dataset.s === 'rejected') { note = prompt(T('반려 사유를 입력하세요', 'Reason for rejecting')); if (!note) return }
      const { error } = await sb().rpc('review_graduation', { p_id: el.dataset.id, p_status: el.dataset.s, p_note: note }); if (error) return fail(error); toast(T('저장했습니다', 'Saved')); P.render() }
  });
})();
