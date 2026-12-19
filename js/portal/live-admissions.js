// Phase 8b — the admissions board on the real database, for REAL accounts (demo accounts keep the demo board).
// Cards arrive from the public application (Edge Function) or are added by hand; stage changes go through move_admission() so each is logged.
(() => {
  const AV = P.V.admin, sb = () => P.sb, live = () => P.me && P.me.live;
  const must = r => { if (r.error) throw r.error; return r.data };
  const STAGES = [['inquiry', '문의', 'Inquiry'], ['applied', '지원', 'Applied'], ['docs', '서류', 'Documents'], ['interview', '면접', 'Interview'], ['admitted', '합격', 'Admitted'], ['enrolled', '등록', 'Enrolled'], ['declined', '종료', 'Closed']];
  const AREA = { preaching: ['설교', 'Preaching'], missions: ['선교', 'Missions'], leadership: ['리더십', 'Leadership'], discipleship: ['제자훈련', 'Discipleship'], youth: ['청소년 사역', 'Youth ministry'], other: ['기타', 'Other'] };
  const ANS = { birth_date: ['생년월일', 'Date of birth'], years_christian: ['신앙 햇수', 'Years as a Christian'], pastor_name: ['담임목사', 'Pastor'], pastor_email: ['담임목사 이메일 (추천서 요청 대상)', 'Pastor email (for the church endorsement)'],
    ref1_name: ['추천인 1', 'Reference 1'], ref1_contact: ['추천인 1 연락처', 'Reference 1 contact'], ref2_name: ['추천인 2', 'Reference 2'], ref2_contact: ['추천인 2 연락처', 'Reference 2 contact'],
    enrollment_type: ['수강 형태', 'Enrolment type'], other_school: ['다른 센터·학교 등록', 'Other center / school'], statement: ['지원 동기', 'Statement'], ethics: ['윤리강령 동의', 'Accepted the Ethical Conduct Standard'], agree: ['동의', 'Agreed (18+, 1 year as a believer)'] };
  const st = k => { const s = STAGES.find(x => x[0] === k) || [k, k, k]; return T(s[1], s[2]) };
  const area = k => k ? (AREA[k] ? T(...AREA[k]) : k) : '';
  const fail = e => toast(e.code === '42501' ? T('권한이 없습니다', 'Not allowed') : T('처리할 수 없습니다: ', 'Cannot do this: ') + e.message);
  const BD = { rows: [] };
  const load = async () => {
    const el = $('#adm'); if (!el) return;
    try { BD.rows = must(await sb().from('admissions').select('*').order('created_at', { ascending: false })); el.innerHTML = board() }
    catch (e) { el.innerHTML = `<div class="callout">${T('불러오지 못했습니다. 마이그레이션(20270108000000_admissions.sql)이 적용됐는지 확인하세요.', 'Could not load. Check that migration 20270108000000_admissions.sql has been applied.')}<div class="xs mute">${esc(e.message || '')}</div></div>` }
  };
  const board = () => `<div class="kb">${STAGES.map(([k]) => { const r = BD.rows.filter(x => x.stage === k); return `<div class="kc"><h4>${st(k)} <span class="chip">${r.length}</span></h4>${r.map(a => `<button class="kk" data-act="admOpen" data-id="${a.id}" style="text-align:left;width:100%"><b>${esc(a.full_name)}</b><span class="mute">${esc([area(a.ministry_area), a.church].filter(Boolean).join(' · '))}</span><div class="xs mute" style="margin-top:3px">${esc(a.stage_on)}${a.application_id ? ' · ' + T('웹 지원서', 'web form') : ''}</div></button>`).join('')}</div>` }).join('')}</div>`;
  const BUCKET = 'admission-docs';
  const safeName = n => n.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80);
  const size = n => n == null ? '' : n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
  const docsCard = (a, docs) => `<div class="card" style="margin-top:12px"><h2>${T('제출 서류', 'Documents')}</h2>${docs === null ? `<div class="callout">${T('서류 기능을 쓰려면 마이그레이션(20270124000000_admission_docs.sql)을 적용하세요.', 'Apply migration 20270124000000_admission_docs.sql to use documents.')}</div>` : `<div class="list">${docs.map(d => `<div><div class="gr"><b>${esc(d.label)}</b><div class="xs mute">${esc([d.file_name, size(d.file_size), fdt(d.created_at)].filter(Boolean).join(' · '))}</div></div><span><button class="btn xs line" data-act="admDocOpen" data-path="${esc(d.file_path)}">${T('열기', 'Open')}</button> <button class="btn xs line" data-act="admDocDel" data-id="${d.id}" data-adm="${a.id}">${T('삭제', 'Delete')}</button></span></div>`).join('') || `<div class="empty">${T('아직 올린 서류가 없습니다', 'No documents yet')}</div>`}</div>
    <form class="frm" data-submit="admDocAdd" data-adm="${a.id}" style="margin-top:12px"><label class="fl">${T('서류 이름', 'Document')}<input class="in" name="label" required maxlength="120" placeholder="${T('예: 담임목사 추천서', "e.g. Pastor's recommendation")}"></label><label class="fl">${T('파일', 'File')}<input class="in" type="file" name="file" required></label><button class="btn xs dk">${T('올리기', 'Upload')}</button></form>`}</div>`;
  const prevAdm = AV.admissions;
  const demo = prevAdm;
  AV.admissions = a => live() ? liveView() : demo(a);
  const liveView = () => ({ title: T('입학 보드 (실제)', 'Admissions (live)'), html: `<div class="tools"><button class="btn xs dk" data-act="admNew">+ ${T('문의 등록', 'Add inquiry')}</button><span class="mute sm">${T('웹 지원서가 제출되면 ‘지원’ 칸에 자동으로 들어옵니다. 단계는 사무실 워크플로 [확인].', 'Web applications land in “Applied” automatically. Stages are the office workflow [confirm].')}</span></div><div id="adm"><div class="empty">…</div></div>`, after: load });

  const field = (n, label, v = '', extra = '') => `<label class="fl">${label}<input class="in" name="${n}" value="${esc(v)}" ${extra}></label>`;
  const form = (a) => `<form class="frm" data-submit="admSave" data-id="${a ? a.id : ''}">${field('full_name', T('이름', 'Name'), a && a.full_name, 'required maxlength="120"')}${field('email', T('이메일', 'Email'), a && a.email, 'type="email" maxlength="254"')}${field('phone', T('전화', 'Phone'), a && a.phone, 'maxlength="40"')}${field('country', T('국가', 'Country'), a && a.country, 'maxlength="80"')}${field('church', T('교회', 'Church'), a && a.church, 'maxlength="200"')}<label class="fl">${T('사역 분야', 'Ministry area')}<select class="in" name="ministry_area"><option value="">-</option>${Object.entries(AREA).map(([k, v]) => `<option value="${k}" ${a && a.ministry_area === k ? 'selected' : ''}>${T(...v)}</option>`).join('')}</select></label><label class="fl">${T('메모 (내부용)', 'Internal note')}<textarea class="ta" name="note" maxlength="4000">${esc(a && a.note || '')}</textarea></label><button class="btn dk">${T('저장', 'Save')}</button></form>`;

  Object.assign(P.ACT, {
    admNew: () => P.modal(mdHead(T('문의 등록', 'Add inquiry')) + form(null)),
    admSave: async f => {
      const d = new FormData(f), v = {}; ['full_name', 'email', 'phone', 'country', 'church', 'ministry_area', 'note'].forEach(k => { const x = (d.get(k) || '').trim(); v[k] = x || null });
      const { error } = f.dataset.id ? await sb().from('admissions').update(v).eq('id', f.dataset.id) : await sb().from('admissions').insert({ ...v, lang: P.lang });
      if (error) return fail(error); P.close(); load() },
    admOpen: async el => {
      const a = BD.rows.find(x => x.id === el.dataset.id); if (!a) return; let app = null, ev = [];
      try { if (a.application_id) { const r = await sb().from('applications').select('*').eq('id', a.application_id); app = (must(r) || [])[0] || null } ev = must(await sb().from('admission_events').select('*').eq('admission_id', a.id).order('changed_at', { ascending: false })) } catch (e) { return fail(e) }
      let docs = []; try { docs = must(await sb().from('admission_docs').select('*').eq('admission_id', a.id).order('created_at')) || [] } catch (e) { docs = null }
      const ans = app ? Object.entries(app.answers || {}).filter(([k]) => ANS[k]).map(([k, v]) => `<div><b>${T(...ANS[k])}</b><div style="white-space:pre-wrap">${esc(typeof v === 'boolean' ? (v ? '✓' : '–') : v)}</div></div>`).join('') : '';
      P.modal(mdHead(esc(a.full_name)) + `<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:12px">${STAGES.map(([k]) => `<button class="btn xs ${a.stage === k ? 'dk' : 'line'}" data-act="admMove" data-id="${a.id}" data-stage="${k}" ${a.stage === k ? 'disabled' : ''}>${st(k)}</button>`).join('')}</div>${ans ? `<div class="card" style="margin-bottom:12px"><h2>${T('지원서 내용', 'Application')}</h2>${ans}</div>` : ''}${form(a)}${docsCard(a, docs)}<div class="card" style="margin-top:12px"><h2>${T('단계 기록', 'History')}</h2><div class="list">${ev.map(e => `<div><div class="gr">${e.from_stage ? st(e.from_stage) + ' → ' : ''}<b>${st(e.to_stage)}</b>${e.note ? `<div class="xs mute">${esc(e.note)}</div>` : ''}</div><span class="xs mute">${esc(fdt(e.changed_at))}</span></div>`).join('') || `<div class="empty">${T('기록 없음', 'No changes yet')}</div>`}</div></div><button class="btn xs line" style="margin-top:12px" data-act="admDel" data-id="${a.id}">${T('삭제', 'Delete')}</button>`, { wide: true }) },
    admDocAdd: async f => {
      const d = new FormData(f), file = d.get('file'), label = (d.get('label') || '').trim(); if (!label || !file || !file.size) return;
      const path = `${f.dataset.adm}/${crypto.randomUUID()}-${safeName(file.name)}`;
      const up = await sb().storage.from(BUCKET).upload(path, file, { upsert: false }); if (up.error) return toast(T('파일을 올리지 못했습니다: ', 'Upload failed: ') + up.error.message);
      const { error } = await sb().from('admission_docs').insert({ admission_id: f.dataset.adm, label, file_path: path, file_name: file.name.slice(0, 200), file_size: file.size, uploaded_by: P.me.uid });
      if (error) { await sb().storage.from(BUCKET).remove([path]); return fail(error) }
      const el = document.createElement('i'); el.dataset.id = f.dataset.adm; P.ACT.admOpen(el) },
    admDocOpen: async el => { const { data, error } = await sb().storage.from(BUCKET).createSignedUrl(el.dataset.path, 60); if (error || !data) return toast(T('파일을 열 수 없습니다', 'Could not open the file')); window.open(data.signedUrl, '_blank', 'noopener') },
    admDocDel: async el => {
      if (!confirm(T('이 서류를 삭제할까요?', 'Delete this document?'))) return;
      const r = await sb().from('admission_docs').select('file_path').eq('id', el.dataset.id); const path = ((r.data || [])[0] || {}).file_path;
      const { error } = await sb().from('admission_docs').delete().eq('id', el.dataset.id); if (error) return fail(error);
      if (path) await sb().storage.from(BUCKET).remove([path]);
      const e2 = document.createElement('i'); e2.dataset.id = el.dataset.adm; P.ACT.admOpen(e2) },
    admMove: async el => { const { error } = await sb().rpc('move_admission', { p_id: el.dataset.id, p_stage: el.dataset.stage, p_note: null }); if (error) return fail(error); P.close(); load() },
    admDel: async el => { if (!confirm(T('이 카드를 삭제할까요? 되돌릴 수 없습니다.', 'Delete this card? This cannot be undone.'))) return; const { error } = await sb().from('admissions').delete().eq('id', el.dataset.id); if (error) return fail(error); P.close(); load() } });
})();
