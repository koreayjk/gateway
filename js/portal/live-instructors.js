// Instructor registration applications (migration 20270126000000_instructor_applications.sql).
// Gateway Seminary approves instructors; the center only collects the registration form and forwards it unchanged.
// This view tracks: received -> sent to Gateway -> approved / declined by Gateway, with the form files attached. Nothing is sent automatically.
(() => {
  const AV = P.V.admin, sb = () => P.sb, live = () => P.me && P.me.live;
  const must = r => { if (r.error) throw r.error; return r.data };
  const BUCKET = 'instructor-docs';
  const ST = [['received', '접수', 'Received'], ['sent', 'Gateway 전달', 'Sent to Gateway'], ['approved', '승인', 'Approved'], ['declined', '반려', 'Declined']];
  const st = k => { const s = ST.find(x => x[0] === k) || [k, k, k]; return T(s[1], s[2]) };
  const safeName = n => n.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80);
  const fail = e => toast(e.code === '42501' ? T('권한이 없습니다', 'Not allowed') : T('처리할 수 없습니다: ', 'Cannot do this: ') + e.message);
  const S = { rows: [], filter: '' };
  const redo = () => { const el = $('#ins'); if (el) load(el).catch(() => {}) };
  async function load(el) {
    try { S.rows = must(await sb().from('instructor_applications').select('*').order('received_on', { ascending: false })) }
    catch (e) { el.innerHTML = `<div class="callout">${T('불러오지 못했습니다. 마이그레이션(20270126000000_instructor_applications.sql)이 적용됐는지 확인하세요.', 'Could not load. Check that migration 20270126000000_instructor_applications.sql is applied.')}</div>`; return }
    const rows = S.rows.filter(r => !S.filter || r.status === S.filter);
    el.innerHTML = `<div class="card"><h2>${T('강사 등록 신청', 'Instructor applications')}</h2>
<p class="mute" style="margin-bottom:12px">${T('강사 승인은 Gateway Seminary 본교가 합니다. 센터는 신청서를 받아 그대로 전달하고, 진행 상황만 기록합니다.', 'Gateway Seminary approves instructors. The center receives the registration form, forwards it unchanged and records the progress.')}</p>
<div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:12px"><button class="btn xs ${S.filter ? 'line' : 'dk'}" data-act="insFilter" data-s="">${T('전체', 'All')} ${S.rows.length}</button>${ST.map(([k]) => `<button class="btn xs ${S.filter === k ? 'dk' : 'line'}" data-act="insFilter" data-s="${k}">${st(k)} ${S.rows.filter(r => r.status === k).length}</button>`).join('')}<button class="btn xs dk" data-act="insForm" style="margin-left:auto">+ ${T('신청 등록', 'Add application')}</button></div>
<div class="tw"><table class="t"><thead><tr><th>${T('이름', 'Name')}</th><th>${T('분야', 'Area')}</th><th>${T('상태', 'Status')}</th><th>${T('접수', 'Received')}</th><th>${T('Gateway 전달', 'Sent')}</th></tr></thead><tbody>${rows.map(r => `<tr class="click" data-act="insOpen" data-id="${r.id}"><td><b>${esc(r.full_name)}</b></td><td>${esc(r.subject_area || '')}</td><td><span class="chip">${st(r.status)}</span></td><td>${esc(r.received_on)}</td><td>${esc(r.sent_on || '')}</td></tr>`).join('') || `<tr><td colspan="5" class="empty">${T('신청이 없습니다', 'No applications')}</td></tr>`}</tbody></table></div></div>`;
  }
  AV.instructors = () => !live() ? { title: T('강사 등록 신청', 'Instructor applications'), html: `<div class="empty">${T('실제 계정에서만 사용할 수 있습니다', 'Available for real accounts only')}</div>` }
    : { title: T('강사 등록 신청', 'Instructor applications'), html: '<div id="ins"></div>', after: () => { const el = $('#ins'); if (el) load(el).catch(fail) } };
  const field = (n, label, v = '', extra = '') => `<label class="fl">${label}<input class="in" name="${n}" value="${esc(v)}" ${extra}></label>`;
  const form = r => `<form class="frm" data-submit="insSave" data-id="${r ? r.id : ''}">${field('full_name', T('이름', 'Name'), r && r.full_name, 'required maxlength="120"')}<div class="two">${field('email', T('이메일', 'Email'), r && r.email, 'type="email"')}${field('phone', T('전화', 'Phone'), r && r.phone, 'maxlength="40"')}</div><div class="two">${field('country', T('국가', 'Country'), r && r.country, 'maxlength="80"')}${field('subject_area', T('담당 분야', 'Subject area'), r && r.subject_area, 'maxlength="200"')}</div>
${r ? `<div class="two">${field('sent_on', T('Gateway 전달일', 'Sent to Gateway on'), r.sent_on, 'type="date"')}${field('decided_on', T('Gateway 결정일', 'Gateway decision on'), r.decided_on, 'type="date"')}</div>${field('gateway_note', T('Gateway 회신', 'Gateway reply'), r.gateway_note, 'maxlength="2000"')}` : ''}
<label class="fl">${T('메모 (내부용)', 'Note (internal)')}<textarea class="in" name="note" rows="3" maxlength="4000">${esc((r && r.note) || '')}</textarea></label><button class="btn dk">${T('저장', 'Save')}</button></form>`;
  const filesCard = (r, files) => `<div class="card" style="margin-top:12px"><h2>${T('신청서 파일', 'Form files')}</h2><div class="list">${files.map(d => `<div><div class="gr"><b>${esc(d.label)}</b><div class="xs mute">${esc([d.file_name, fdt(d.created_at)].filter(Boolean).join(' · '))}</div></div><span><button class="btn xs line" data-act="insFileOpen" data-path="${esc(d.file_path)}">${T('열기', 'Open')}</button> <button class="btn xs line" data-act="insFileDel" data-id="${d.id}" data-app="${r.id}">${T('삭제', 'Delete')}</button></span></div>`).join('') || `<div class="empty">${T('아직 올린 파일이 없습니다', 'No files yet')}</div>`}</div>
<form class="frm" data-submit="insFileAdd" data-app="${r.id}" style="margin-top:12px"><label class="fl">${T('파일 이름', 'Label')}<input class="in" name="label" required maxlength="120" placeholder="${T('예: 강사 등록 신청서', 'e.g. Instructor registration form')}"></label><label class="fl">${T('파일', 'File')}<input class="in" type="file" name="file" required></label><button class="btn xs dk">${T('올리기', 'Upload')}</button></form></div>`;
  const reopen = id => { const e = document.createElement('i'); e.dataset.id = id; return P.ACT.insOpen(e) };
  Object.assign(P.ACT, {
    insFilter: el => { S.filter = el.dataset.s; redo() },
    insForm: () => P.modal(mdHead(T('강사 신청 등록', 'Add instructor application')) + form(null)),
    insSave: async f => {
      const d = new FormData(f), v = {}; ['full_name', 'email', 'phone', 'country', 'subject_area', 'note', 'sent_on', 'decided_on', 'gateway_note'].forEach(k => { if (d.has(k)) { const x = (d.get(k) || '').trim(); v[k] = x || null } });
      if (f.dataset.id) { if (v.decided_on !== undefined) v.status = v.decided_on ? (S.rows.find(r => r.id === f.dataset.id).status === 'declined' ? 'declined' : 'approved') : (v.sent_on ? 'sent' : 'received'); else if (v.sent_on !== undefined) v.status = v.sent_on ? 'sent' : 'received' }
      const { error } = f.dataset.id ? await sb().from('instructor_applications').update(v).eq('id', f.dataset.id) : await sb().from('instructor_applications').insert({ ...v, created_by: P.me.uid });
      if (error) return fail(error); P.close(); redo() },
    insOpen: async el => {
      const r = S.rows.find(x => x.id === el.dataset.id); if (!r) return; let files = [];
      try { files = must(await sb().from('instructor_app_files').select('*').eq('application_id', r.id).order('created_at')) || [] } catch (e) { return fail(e) }
      P.modal(mdHead(esc(r.full_name)) + `<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:12px">${ST.map(([k]) => `<button class="btn xs ${r.status === k ? 'dk' : 'line'}" data-act="insStatus" data-id="${r.id}" data-s="${k}" ${r.status === k ? 'disabled' : ''}>${st(k)}</button>`).join('')}</div>${form(r)}${filesCard(r, files)}<button class="btn xs line" style="margin-top:12px" data-act="insDel" data-id="${r.id}">${T('삭제', 'Delete')}</button>`, { wide: true }) },
    insStatus: async el => {
      const r = S.rows.find(x => x.id === el.dataset.id), s = el.dataset.s, today = new Date().toISOString().slice(0, 10), v = { status: s };
      if (s === 'received') { v.sent_on = null; v.decided_on = null } else if (s === 'sent') { v.sent_on = r.sent_on || today; v.decided_on = null } else { v.sent_on = r.sent_on || today; v.decided_on = today }
      const { error } = await sb().from('instructor_applications').update(v).eq('id', r.id); if (error) return fail(error); P.close(); redo() },
    insDel: async el => { if (!confirm(T('이 신청을 삭제할까요? 되돌릴 수 없습니다.', 'Delete this application? This cannot be undone.'))) return;
      const fr = await sb().from('instructor_app_files').select('file_path').eq('application_id', el.dataset.id); const paths = (fr.data || []).map(x => x.file_path);
      const { error } = await sb().from('instructor_applications').delete().eq('id', el.dataset.id); if (error) return fail(error);
      if (paths.length) await sb().storage.from(BUCKET).remove(paths); P.close(); redo() },
    insFileAdd: async f => {
      const d = new FormData(f), file = d.get('file'), label = (d.get('label') || '').trim(); if (!label || !file || !file.size) return;
      const path = `${f.dataset.app}/${crypto.randomUUID()}-${safeName(file.name)}`;
      const up = await sb().storage.from(BUCKET).upload(path, file, { upsert: false }); if (up.error) return toast(T('파일을 올리지 못했습니다: ', 'Upload failed: ') + up.error.message);
      const { error } = await sb().from('instructor_app_files').insert({ application_id: f.dataset.app, label, file_path: path, file_name: file.name.slice(0, 200), file_size: file.size, uploaded_by: P.me.uid });
      if (error) { await sb().storage.from(BUCKET).remove([path]); return fail(error) } reopen(f.dataset.app) },
    insFileOpen: async el => { const { data, error } = await sb().storage.from(BUCKET).createSignedUrl(el.dataset.path, 60); if (error || !data) return toast(T('파일을 열 수 없습니다', 'Could not open the file')); window.open(data.signedUrl, '_blank', 'noopener') },
    insFileDel: async el => { if (!confirm(T('이 파일을 삭제할까요?', 'Delete this file?'))) return;
      const r = await sb().from('instructor_app_files').select('file_path').eq('id', el.dataset.id); const path = ((r.data || [])[0] || {}).file_path;
      const { error } = await sb().from('instructor_app_files').delete().eq('id', el.dataset.id); if (error) return fail(error);
      if (path) await sb().storage.from(BUCKET).remove([path]); reopen(el.dataset.app) } });
})();
