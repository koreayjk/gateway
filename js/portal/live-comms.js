// Phase 8a — notices, calendar, messages and certificate requests on the real database, for REAL accounts
// (demo accounts keep the demo views). Who sees a notice, who may write to whom and who may download a document are
// decided in SQL: see supabase/migrations/20270107000000_communications.sql.
(() => {
  const SV = P.V.student, PV = P.V.professor, AV = P.V.admin, BUCKET = 'documents';
  const live = () => P.me && P.me.live;
  const sb = () => P.sb;
  const by = (rows, k = 'id') => Object.fromEntries((rows || []).map(x => [x[k], x]));
  const pname = p => !p ? '–' : P.lang === 'ko' ? (p.full_name_ko || p.full_name) : p.full_name;
  const ctitle = c => !c ? '?' : P.lang === 'ko' ? (c.title_ko || c.title) : c.title;
  const fdate = iso => new Date(iso).toLocaleString(P.lang === 'ko' ? 'ko-KR' : 'en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const fday = iso => new Date(iso).toLocaleDateString(P.lang === 'ko' ? 'ko-KR' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric', weekday: 'short' });
  const local = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16) };
  const must = r => { if (r.error) throw r.error; return r.data };
  const safeName = n => n.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80);
  const ERR = { GW301: ['같은 종류의 신청이 이미 진행 중입니다', 'You already have an open request of this kind'], '42501': ['권한이 없습니다', 'Not allowed'], '22023': ['값을 확인해 주세요', 'Check the value'], '23514': ['값이 규칙에 맞지 않습니다 (빈 칸이 없는지 확인)', 'A value breaks a rule (no empty fields)'] };
  const fail = e => { const m = ERR[e.code]; toast(m ? T(...m) : T('처리할 수 없습니다: ', 'Cannot do this: ') + e.message) };
  const loadErr = (e, el) => { el.innerHTML = `<div class="callout">${T('불러오지 못했습니다. 마이그레이션(20270107000000_communications.sql)이 적용됐는지 확인하세요.', 'Could not load. Check that migration 20270107000000_communications.sql has been applied.')}<div class="xs mute" style="margin-top:6px">${esc((e && e.message) || '')}</div></div>` };
  const guard = async (el, fn) => { try { el.innerHTML = await fn() } catch (e) { loadErr(e, el) } };
  function wrapView(V, name, fn) { const prev = V[name]; V[name] = a => live() ? fn(a || []) : prev(a) }
  const AUD = { all: ['전체', 'Everyone'], students: ['학생 전체', 'All students'], professors: ['교수 전체', 'All faculty'], program: ['프로그램', 'Program'], offering: ['과목', 'Course'] };
  const EV = { academic: ['학사', 'Academic'], exam: ['시험', 'Exam'], deadline: ['마감', 'Deadline'], holiday: ['휴일', 'Holiday'], other: ['기타', 'Other'] };
  const DK = { enrollment: ['재학증명서', 'Enrollment certificate'], transcript: ['성적증명서', 'Transcript'], graduation: ['졸업(예정)증명서', 'Graduation certificate'], other: ['기타', 'Other'] };
  const DS = { requested: ['접수', 'Requested', 'blue'], processing: ['처리 중', 'Processing', 'warn'], issued: ['발급 완료', 'Issued', 'ok'], rejected: ['반려', 'Rejected', 'bad'] };
  const LM = { tab: 'news', ctx: null };

  async function context() {   // who am I, and what may I post to
    const role = P.me.role, uid = P.me.uid;
    const [offs, courses, progs] = await Promise.all([sb().from('offerings').select('*'), sb().from('courses').select('*'), sb().from('programs').select('*')]);
    const c = by(must(courses)), o = must(offs).filter(x => role === 'admin' || x.professor_id === uid), pg = must(progs);
    return { role, uid, offs: o, c, progs: pg };
  }
  const audLabel = (x, C) => x.audience === 'offering' ? (() => { const o = C.allOffs[x.offering_id], c = o && C.c[o.course_id]; return c ? c.code : T(...AUD.offering) })() : x.audience === 'program' ? ((C.progs.find(p => p.id === x.program_id) || {}).code || T(...AUD.program)) : T(...AUD[x.audience]);

  /* ---------------- shared tabs ---------------- */
  const tabsBar = (tabs) => `<div class="tabs">${tabs.map(([k, ko, en]) => `<button class="${LM.tab === k ? 'on' : ''}" data-act="lmTab" data-t="${k}">${T(ko, en)}</button>`).join('')}</div>`;
  P.ACT.lmTab = el => { LM.tab = el.dataset.t; const e = $('#lm'); e && guard(e, LM.render) };

  const newsHtml = async C => {
    const [a, r] = await Promise.all([sb().from('announcements').select('*').order('published_at', { ascending: false }), sb().from('announcement_reads').select('announcement_id')]);
    const rows = must(a), seen = new Set(must(r).map(x => x.announcement_id)); LM.news = rows; LM.seen = seen;
    rows.sort((x, y) => (y.pinned - x.pinned) || (new Date(y.published_at) - new Date(x.published_at)));
    const canPost = C.role !== 'student' && (C.role === 'admin' || C.offs.length);
    return `${canPost ? `<div class="row" style="margin-bottom:12px"><button class="btn xs dk" data-act="lmNewsEdit">+ ${T('공지 작성', 'New notice')}</button></div>` : ''}<div class="card"><div class="list">${rows.map(x => { const unread = !seen.has(x.id) && x.created_by !== C.uid, future = new Date(x.published_at) > Date.now();
      return `<div class="click" data-act="lmNewsOpen" data-id="${x.id}" style="cursor:pointer"><div class="gr"><b style="${unread ? '' : 'font-weight:500'}">${esc(x.title)}</b><div class="xs mute">${esc(audLabel(x, C))} · ${esc(fdate(x.published_at))}</div></div>${x.pinned ? `<span class="chip acc">${T('고정', 'Pinned')}</span>` : ''}${future ? `<span class="chip warn">${T('예약', 'Scheduled')}</span>` : ''}${unread ? `<span class="chip blue">${T('새 글', 'New')}</span>` : ''}</div>` }).join('') || `<div class="empty">${T('공지가 없습니다', 'No notices')}</div>`}</div></div>` };
  const audFields = (C, x) => { const aud = x ? x.audience : (C.role === 'admin' ? 'all' : 'offering');
    const opts = (C.role === 'admin' ? ['all', 'students', 'professors', 'program', 'offering'] : ['offering']);
    return `<label class="fl">${T('대상', 'Audience')}<select class="in" name="audience" data-change="lmAud">${opts.map(k => `<option value="${k}" ${k === aud ? 'selected' : ''}>${T(...AUD[k])}</option>`).join('')}</select></label>
<label class="fl" data-for="program" ${aud === 'program' ? '' : 'hidden'}>${T('프로그램', 'Program')}<select class="in" name="program_id">${C.progs.map(p => `<option value="${p.id}" ${x && x.program_id === p.id ? 'selected' : ''}>${esc(p.code)} · ${esc(p.name)}</option>`).join('')}</select></label>
<label class="fl" data-for="offering" ${aud === 'offering' ? '' : 'hidden'}>${T('과목', 'Course')}<select class="in" name="offering_id">${C.offs.map(o => `<option value="${o.id}" ${x && x.offering_id === o.id ? 'selected' : ''}>${esc((C.c[o.course_id] || {}).code || '')} · ${esc(ctitle(C.c[o.course_id]))} (${esc(o.section)})</option>`).join('')}</select></label>` };
  P.ACT.lmAud = el => { const f = el.form; f.querySelectorAll('[data-for]').forEach(x => { x.hidden = x.dataset.for !== el.value }) };
  const audRec = d => { const aud = d.get('audience'); return { audience: aud, program_id: aud === 'program' ? d.get('program_id') : null, offering_id: aud === 'offering' ? d.get('offering_id') : null } };

  Object.assign(P.ACT, {
    lmNewsOpen: async el => { const x = LM.news.find(n => n.id === el.dataset.id), C = LM.C; if (!LM.seen.has(x.id) && x.created_by !== C.uid) { LM.seen.add(x.id); sb().from('announcement_reads').insert({ announcement_id: x.id }).then(() => {}) }
      const mine = x.created_by === C.uid || C.role === 'admin';
      P.modal(mdHead(esc(x.title)) + `<div class="xs mute" style="margin-bottom:12px">${esc(audLabel(x, C))} · ${esc(fdate(x.published_at))}</div><div style="white-space:pre-wrap;line-height:1.7">${esc(x.body)}</div>${mine ? `<div class="row" style="gap:8px;margin-top:18px"><button class="btn xs line" data-act="lmNewsEdit" data-id="${x.id}">${T('수정', 'Edit')}</button><button class="btn xs line" data-act="lmNewsDel" data-id="${x.id}">${T('삭제', 'Delete')}</button></div>` : ''}`, { drawer: true }) },
    lmNewsEdit: el => { const C = LM.C, x = el && el.dataset && el.dataset.id ? LM.news.find(n => n.id === el.dataset.id) : null;
      P.modal(mdHead(x ? T('공지 수정', 'Edit notice') : T('공지 작성', 'New notice')) + `<form class="frm" data-submit="lmNewsSave" data-id="${x ? x.id : ''}"><label class="fl">${T('제목', 'Title')}<input class="in" name="title" value="${esc(x ? x.title : '')}" required></label><label class="fl">${T('내용', 'Body')}<textarea class="ta" name="body" style="min-height:160px" required>${esc(x ? x.body : '')}</textarea></label>${audFields(C, x)}
<div class="two"><label class="fl">${T('게시 시각 (미래면 예약)', 'Publish at (future = scheduled)')}<input class="in" type="datetime-local" name="at" value="${local(x ? x.published_at : Date.now())}" required></label><label class="fl" style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="pinned" ${x && x.pinned ? 'checked' : ''}> ${T('상단 고정', 'Pin to top')}</label></div><button class="btn dk">${T('저장', 'Save')}</button></form>`) },
    lmNewsSave: async f => { const d = new FormData(f), id = f.dataset.id, rec = { title: d.get('title').trim(), body: d.get('body').trim(), pinned: d.get('pinned') === 'on', published_at: new Date(d.get('at')).toISOString(), ...audRec(d) };
      const { error } = id ? await sb().from('announcements').update(rec).eq('id', id) : await sb().from('announcements').insert(rec); if (error) return fail(error); P.close(); const e = $('#lm'); e && guard(e, LM.render) },
    lmNewsDel: async el => { if (!confirm(T('이 공지를 삭제할까요?', 'Delete this notice?'))) return; const { error } = await sb().from('announcements').delete().eq('id', el.dataset.id); if (error) return fail(error); P.close(); const e = $('#lm'); e && guard(e, LM.render) } });

  const eventsHtml = async C => {
    const rows = must(await sb().from('events').select('*').order('starts_at')); LM.events = rows; const now = Date.now(), up = rows.filter(e => new Date(e.ends_at || e.starts_at) >= now), past = rows.filter(e => !up.includes(e)).reverse();
    const canPost = C.role === 'admin' || C.offs.length, row = e => `<div>${ico('cal')}<div class="gr"><b>${esc(e.title)}</b><div class="xs mute">${esc(e.all_day ? fday(e.starts_at) : fdate(e.starts_at))}${e.ends_at && !e.all_day ? ' – ' + esc(fdate(e.ends_at)) : ''}${e.place ? ' · ' + esc(e.place) : ''} · ${esc(audLabel(e, C))}</div>${e.note ? `<div class="xs" style="margin-top:4px;white-space:pre-wrap">${esc(e.note)}</div>` : ''}</div><span class="chip">${T(...EV[e.kind])}</span>${e.created_by === C.uid || C.role === 'admin' ? `<button class="btn xs line" data-act="lmEvEdit" data-id="${e.id}">${T('수정', 'Edit')}</button>` : ''}</div>`;
    return `${canPost ? `<div class="row" style="margin-bottom:12px"><button class="btn xs dk" data-act="lmEvEdit">+ ${T('일정 추가', 'Add event')}</button></div>` : ''}<div class="card"><h2>${T('다가오는 일정', 'Upcoming')}</h2><div class="list">${up.map(row).join('') || `<div class="empty">${T('예정된 일정이 없습니다', 'Nothing scheduled')}</div>`}</div></div>${past.length ? `<div class="card" style="margin-top:14px"><h2>${T('지난 일정', 'Past')}</h2><div class="list" style="opacity:.7">${past.slice(0, 20).map(row).join('')}</div></div>` : ''}` };
  Object.assign(P.ACT, {
    lmEvEdit: el => { const C = LM.C, x = el && el.dataset && el.dataset.id ? LM.events.find(n => n.id === el.dataset.id) : null;
      P.modal(mdHead(x ? T('일정 수정', 'Edit event') : T('일정 추가', 'Add event')) + `<form class="frm" data-submit="lmEvSave" data-id="${x ? x.id : ''}"><label class="fl">${T('제목', 'Title')}<input class="in" name="title" value="${esc(x ? x.title : '')}" required></label>
<div class="two"><label class="fl">${T('종류', 'Kind')}<select class="in" name="kind">${Object.entries(EV).map(([k, v]) => `<option value="${k}" ${x && x.kind === k ? 'selected' : ''}>${T(...v)}</option>`).join('')}</select></label><label class="fl">${T('장소', 'Place')}<input class="in" name="place" value="${esc(x ? x.place || '' : '')}"></label></div>
<div class="two"><label class="fl">${T('시작', 'Starts')}<input class="in" type="datetime-local" name="starts" value="${x ? local(x.starts_at) : ''}" required></label><label class="fl">${T('끝 (선택)', 'Ends (optional)')}<input class="in" type="datetime-local" name="ends" value="${x && x.ends_at ? local(x.ends_at) : ''}"></label></div>
<label class="fl" style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="all_day" ${x && x.all_day ? 'checked' : ''}> ${T('종일', 'All day')}</label><label class="fl">${T('메모', 'Note')}<textarea class="ta" name="note" style="min-height:70px">${esc(x ? x.note || '' : '')}</textarea></label>${audFields(C, x)}
<div class="row" style="gap:10px"><button class="btn dk">${T('저장', 'Save')}</button>${x ? `<button type="button" class="btn line" data-act="lmEvDel" data-id="${x.id}">${T('삭제', 'Delete')}</button>` : ''}</div></form>`) },
    lmEvSave: async f => { const d = new FormData(f), id = f.dataset.id, rec = { title: d.get('title').trim(), kind: d.get('kind'), place: d.get('place').trim() || null, note: d.get('note').trim() || null, all_day: d.get('all_day') === 'on', starts_at: new Date(d.get('starts')).toISOString(), ends_at: d.get('ends') ? new Date(d.get('ends')).toISOString() : null, ...audRec(d) };
      if (rec.ends_at && rec.ends_at < rec.starts_at) return toast(T('끝이 시작보다 빠릅니다', 'The end is before the start'));
      const { error } = id ? await sb().from('events').update(rec).eq('id', id) : await sb().from('events').insert(rec); if (error) return fail(error); P.close(); const e = $('#lm'); e && guard(e, LM.render) },
    lmEvDel: async el => { if (!confirm(T('이 일정을 삭제할까요?', 'Delete this event?'))) return; const { error } = await sb().from('events').delete().eq('id', el.dataset.id); if (error) return fail(error); P.close(); const e = $('#lm'); e && guard(e, LM.render) } });

  /* ---------------- messages ---------------- */
  const msgHtml = async C => {
    const [m, c] = await Promise.all([sb().from('messages').select('*').order('created_at', { ascending: false }), sb().rpc('message_contacts', {})]); const rows = must(m), contacts = must(c);
    const pr = must(await sb().from('profiles').select('id, full_name, full_name_ko')); LM.msgs = rows; LM.contacts = contacts; LM.names = { ...by(pr), ...by(contacts) };
    const inbox = rows.filter(x => x.recipient_id === C.uid), sent = rows.filter(x => x.sender_id === C.uid), unread = inbox.filter(x => !x.read_at).length;
    const row = (x, mine) => `<div class="click" data-act="lmMsgOpen" data-id="${x.id}" style="cursor:pointer"><div class="gr"><b style="${!mine && !x.read_at ? '' : 'font-weight:500'}">${esc(x.subject)}</b><div class="xs mute">${mine ? T('받는 사람', 'To') : T('보낸 사람', 'From')} ${esc(pname(LM.names[mine ? x.recipient_id : x.sender_id]))} · ${esc(fdate(x.created_at))}</div></div>${!mine && !x.read_at ? `<span class="chip blue">${T('새 글', 'New')}</span>` : ''}</div>`;
    return `<div class="row" style="margin-bottom:12px"><button class="btn xs dk" data-act="lmMsgNew" ${contacts.length ? '' : 'disabled'}>+ ${T('메시지 쓰기', 'New message')}</button></div><div class="card"><h2>${T('받은 메시지', 'Inbox')} <small>${unread ? unread + ' ' + T('안 읽음', 'unread') : ''}</small></h2><div class="list">${inbox.map(x => row(x, false)).join('') || `<div class="empty">${T('받은 메시지가 없습니다', 'No messages')}</div>`}</div></div><div class="card" style="margin-top:14px"><h2>${T('보낸 메시지', 'Sent')}</h2><div class="list">${sent.map(x => row(x, true)).join('') || `<div class="empty">${T('보낸 메시지가 없습니다', 'Nothing sent')}</div>`}</div></div>` };
  Object.assign(P.ACT, {
    lmMsgNew: el => { const to = el && el.dataset && el.dataset.to, subj = (el && el.dataset && el.dataset.subj) || '';
      P.modal(mdHead(T('메시지 쓰기', 'New message')) + `<form class="frm" data-submit="lmMsgSend"><label class="fl">${T('받는 사람', 'To')}<select class="in" name="to" required>${LM.contacts.map(c => `<option value="${c.id}" ${c.id === to ? 'selected' : ''}>${esc(pname(c))} · ${({ admin: T('행정실', 'Office'), professor: T('교수', 'Faculty'), student: T('학생', 'Student') })[c.role]}</option>`).join('')}</select></label><label class="fl">${T('제목', 'Subject')}<input class="in" name="subject" value="${esc(subj)}" required maxlength="200"></label><label class="fl">${T('내용', 'Message')}<textarea class="ta" name="body" style="min-height:140px" required></textarea></label><button class="btn dk">${T('보내기', 'Send')}</button></form>`) },
    lmMsgSend: async f => { const d = new FormData(f), { error } = await sb().rpc('send_message', { p_recipient: d.get('to'), p_subject: d.get('subject'), p_body: d.get('body') }); if (error) return fail(error); toast(T('보냈습니다', 'Sent')); P.close(); const e = $('#lm'); e && guard(e, LM.render) },
    lmMsgOpen: async el => { const x = LM.msgs.find(m => m.id === el.dataset.id), mine = x.sender_id === LM.C.uid; if (!mine && !x.read_at) { x.read_at = new Date().toISOString(); sb().rpc('mark_message_read', { p_message: x.id }).then(() => {}) }
      P.modal(mdHead(esc(x.subject)) + `<div class="xs mute" style="margin-bottom:12px">${mine ? T('받는 사람', 'To') : T('보낸 사람', 'From')} ${esc(pname(LM.names[mine ? x.recipient_id : x.sender_id]))} · ${esc(fdate(x.created_at))}</div><div style="white-space:pre-wrap;line-height:1.7">${esc(x.body)}</div>${!mine && LM.contacts.some(c => c.id === x.sender_id) ? `<div style="margin-top:18px"><button class="btn xs dk" data-act="lmMsgNew" data-to="${x.sender_id}" data-subj="${esc(/^Re: /.test(x.subject) ? x.subject : 'Re: ' + x.subject)}">${T('답장', 'Reply')}</button></div>` : ''}`, { drawer: true }) } });

  /* ---------------- screens ---------------- */
  const commsScreen = (title, tabs) => () => ({ title: T(...title), html: `<div id="lm"><div class="empty">…</div></div>`, after: () => { if (!tabs.some(t => t[0] === LM.tab)) LM.tab = tabs[0][0];
    LM.render = async () => { const C = LM.C || (LM.C = await context()); const offs = must(await sb().from('offerings').select('id, course_id')); C.allOffs = by(offs);
      const body = LM.tab === 'news' ? await newsHtml(C) : LM.tab === 'events' ? await eventsHtml(C) : LM.tab === 'docs' ? await adminDocsHtml(C) : await msgHtml(C); return tabsBar(tabs) + body };
    LM.C = null; guard($('#lm'), LM.render) } });
  const TABS_USER = [['news', '공지', 'Notices'], ['events', '일정', 'Calendar'], ['msg', '메시지', 'Messages']];
  wrapView(SV, 'calendar', commsScreen(['일정·공지', 'Calendar & news'], TABS_USER)); wrapView(PV, 'calendar', commsScreen(['일정·공지', 'Calendar & news'], TABS_USER));
  AV.comms = commsScreen(['공지·일정·증명서 (실제)', 'Notices, calendar & documents (live)'], [['news', '공지', 'Notices'], ['events', '일정', 'Calendar'], ['docs', '증명서 요청', 'Document requests'], ['msg', '메시지', 'Messages']]);

  /* ---------------- certificates: student ---------------- */
  const myDocs = async () => {
    const rows = must(await sb().from('doc_requests').select('*').order('requested_at', { ascending: false }));
    return `<div class="card"><h2>${T('증명서 신청', 'Request a document')}</h2><form class="row" data-submit="dcRequest" style="gap:8px;flex-wrap:wrap;align-items:end"><label class="fl" style="min-width:180px">${T('종류', 'Type')}<select class="in" name="kind">${Object.entries(DK).map(([k, v]) => `<option value="${k}">${T(...v)}</option>`).join('')}</select></label><label class="fl" style="flex:1;min-width:200px">${T('메모 (용도·제출처)', 'Note (purpose, recipient)')}<input class="in" name="note" maxlength="300"></label><button class="btn xs dk">${T('신청', 'Request')}</button></form>
<p class="xs mute" style="margin-top:8px">${T('증명서는 행정실이 확인 후 PDF로 발급합니다. 발급 수수료·소요 일수는 학교 규정 [확인]에 따릅니다.', 'The office checks and issues a PDF. Fees and turnaround follow school policy [confirm].')}</p></div>
<div class="card" style="margin-top:14px"><h2>${T('신청 내역', 'My requests')}</h2><div class="list">${rows.map(r => `<div><div class="gr"><b>${T(...DK[r.kind])}</b><div class="xs mute">${esc(fdate(r.requested_at))}${r.note ? ' · ' + esc(r.note) : ''}${r.reject_reason ? ' · ' + esc(r.reject_reason) : ''}</div></div><span class="chip ${DS[r.status][2]}">${T(DS[r.status][0], DS[r.status][1])}</span>${r.status === 'issued' ? `<button class="btn xs dk" data-act="dcDownload" data-path="${esc(r.issued_path)}">${T('내려받기', 'Download')}</button>` : ''}</div>`).join('') || `<div class="empty">${T('신청 내역이 없습니다', 'No requests yet')}</div>`}</div></div>` };
  wrapView(SV, 'documents', () => ({ title: T('증명서', 'Documents'), html: `<div id="ld"><div class="empty">…</div></div>`, after: () => guard($('#ld'), myDocs) }));
  Object.assign(P.ACT, {
    dcRequest: async f => { const d = new FormData(f), { error } = await sb().rpc('request_document', { p_kind: d.get('kind'), p_note: d.get('note') || null }); if (error) return fail(error); toast(T('신청했습니다', 'Requested')); guard($('#ld'), myDocs) },
    dcDownload: async el => { const { data, error } = await sb().storage.from(BUCKET).createSignedUrl(el.dataset.path, 60); if (error || !data) return toast(T('파일을 열 수 없습니다', 'Could not open the file')); window.open(data.signedUrl, '_blank', 'noopener') } });

  /* ---------------- certificates: office queue ---------------- */
  async function adminDocsHtml() {
    const [r, p] = await Promise.all([sb().from('doc_requests').select('*').order('requested_at', { ascending: false }), sb().from('profiles').select('id, full_name, full_name_ko')]); const rows = must(r), pp = by(must(p)); LM.docs = rows; LM.pp = pp;
    const open = rows.filter(x => x.status === 'requested' || x.status === 'processing'), done = rows.filter(x => !open.includes(x)), row = x => `<div><div class="gr"><b>${esc(pname(pp[x.student_id]))}</b> · ${T(...DK[x.kind])}<div class="xs mute">${esc(fdate(x.requested_at))}${x.note ? ' · ' + esc(x.note) : ''}${x.reject_reason ? ' · ' + esc(x.reject_reason) : ''}</div></div><span class="chip ${DS[x.status][2]}">${T(DS[x.status][0], DS[x.status][1])}</span>${x.status === 'requested' ? `<button class="btn xs line" data-act="dcProcess" data-id="${x.id}">${T('처리 시작', 'Start')}</button>` : ''}${open.includes(x) ? `<button class="btn xs dk" data-act="dcIssue" data-id="${x.id}">${T('발급', 'Issue')}</button><button class="btn xs line" data-act="dcReject" data-id="${x.id}">${T('반려', 'Reject')}</button>` : ''}${x.status === 'issued' ? `<button class="btn xs line" data-act="dcDownload" data-path="${esc(x.issued_path)}">${T('파일', 'File')}</button>` : ''}</div>`;
    return `<div class="card"><h2>${T('처리할 요청', 'To process')} <small>${open.length}</small></h2><div class="list">${open.map(row).join('') || `<div class="empty">${T('대기 중인 요청이 없습니다', 'Nothing waiting')}</div>`}</div></div>${done.length ? `<div class="card" style="margin-top:14px"><h2>${T('처리 완료', 'Closed')}</h2><div class="list">${done.slice(0, 30).map(row).join('')}</div></div>` : ''}` }
  Object.assign(P.ACT, {
    dcProcess: async el => { const { error } = await sb().rpc('handle_document_request', { p_id: el.dataset.id, p_status: 'processing' }); if (error) return fail(error); const e = $('#lm'); e && guard(e, LM.render) },
    dcIssue: el => { const x = LM.docs.find(d => d.id === el.dataset.id); P.modal(mdHead(T('증명서 발급', 'Issue document')) + `<p class="sm" style="margin-bottom:10px"><b>${esc(pname(LM.pp[x.student_id]))}</b> · ${T(...DK[x.kind])}</p>${x.kind === 'other' ? '' : `<div class="callout" style="margin-bottom:12px"><b>${T('1. 증명서 만들기', '1. Create the certificate')}</b><div class="xs mute" style="margin:4px 0 8px">${T('학적·성적에서 자동으로 채운 Letter 1장 문서입니다. 미리보기에서 PDF로 저장한 뒤 아래에 올리세요.', 'A one-page Letter document filled from the student’s record. Save it as PDF from the preview, then upload it below.')}</div><button type="button" class="btn xs dk" data-act="dcGen" data-id="${x.id}">${T('증명서 만들기 · 미리보기', 'Create · preview')}</button></div><b class="sm">${T('2. PDF 올리기', '2. Upload the PDF')}</b>`}<form class="frm" data-submit="dcIssueSave" data-id="${x.id}" data-student="${x.student_id}"><label class="fl">${T('발급한 PDF', 'Issued PDF')}<input class="in" type="file" name="file" accept="application/pdf" required></label><button class="btn dk">${T('업로드하고 발급 완료', 'Upload and mark issued')}</button><p class="xs mute">${T('학생 본인과 행정실만 내려받을 수 있습니다 (짧은 유효시간의 링크).', 'Only the student and the office can download it (short-lived link).')}</p></form>`) },
    dcGen: async el => { const x = LM.docs.find(d => d.id === el.dataset.id), q = t => sb().from(t).select('*'), soft = async r => { try { return (await r).data || [] } catch (e) { return [] } };
      try {
        const sid = x.student_id, [rec, prof, en, offs, cours, progs, cohs] = await Promise.all([sb().from('student_records').select('*').eq('student_id', sid), sb().from('profiles').select('full_name, full_name_ko').eq('id', sid), sb().from('enrollments').select('offering_id, status, final_letter, grade_points').eq('student_id', sid), q('offerings'), q('courses'), q('programs'), soft(q('cohorts'))].map(r => Promise.resolve(r).then(v => v && v.error ? Promise.reject(v.error) : v)));
        const r = (rec.data || [])[0], pf = (prof.data || [])[0]; if (!r || !pf) return toast(T('학적이 없는 학생입니다. 먼저 학적을 만드세요.', 'This student has no record yet. Create the record first.'));
        const O = by(offs.data || []), C = by(cours.data || []), PG = by(progs.data || []), K = by(cohs), st = statusLbl[r.status] || [r.status, r.status];
        const graded = (en.data || []).filter(e => e.status === 'enrolled' && e.final_letter).map(e => { const c = C[(O[e.offering_id] || {}).course_id] || {}; return { code: c.code || '?', title: c.title || '?', credits: c.credits || 0, letter: e.final_letter, gp: Number(e.grade_points) } });
        const earned = graded.filter(g => g.gp > 0).reduce((a, g) => a + Number(g.credits), 0), tc = graded.reduce((a, g) => a + Number(g.credits), 0), gpa = tc ? graded.reduce((a, g) => a + g.gp * Number(g.credits), 0) / tc : 0;
        const coh = K[r.cohort_id], kind = x.kind === 'graduation' ? 'graduation' : x.kind;
        CERT.preview({ kind, name: pf.full_name_ko || pf.full_name, nameEn: pf.full_name, id: r.student_no, program: (PG[r.program_id] || {}).name || '', cohort: coh ? coh.name : '', admitted: r.admitted_on, statusKo: st[0], statusEn: st[1],
          rows: graded, credits: earned, gpa, serial: x.id.slice(0, 8).toUpperCase(), issued: new Date().toISOString().slice(0, 10) }, `<button class="btn line" data-act="dcIssue" data-id="${x.id}">${T('PDF 올리기로 돌아가기', 'Back to upload')}</button>`);
      } catch (e) { fail(e) } },
    dcIssueSave: async f => { const file = new FormData(f).get('file'), btn = f.querySelector('button'); if (!file || !file.size) return; if (file.size > 20 * 1024 * 1024) return toast(T('파일이 너무 큽니다 (20MB 이하)', 'File too large (20 MB max)'));
      btn.disabled = true; const path = `${f.dataset.student}/${crypto.randomUUID()}-${safeName(file.name)}`;
      try { const up = await sb().storage.from(BUCKET).upload(path, file, { upsert: false }); if (up.error) return toast(T('파일을 올리지 못했습니다: ', 'Upload failed: ') + up.error.message);
        const { error } = await sb().rpc('handle_document_request', { p_id: f.dataset.id, p_status: 'issued', p_file_path: path }); if (error) { await sb().storage.from(BUCKET).remove([path]); return fail(error) }
        toast(T('발급했습니다', 'Issued')); P.close(); const e = $('#lm'); e && guard(e, LM.render) } finally { btn.disabled = false } },
    dcReject: el => P.modal(mdHead(T('요청 반려', 'Reject request')) + `<form class="frm" data-submit="dcRejectSave" data-id="${el.dataset.id}"><label class="fl">${T('사유 (학생에게 보임)', 'Reason (shown to the student)')}<textarea class="ta" name="reason" required></textarea></label><button class="btn dk">${T('반려', 'Reject')}</button></form>`),
    dcRejectSave: async f => { const { error } = await sb().rpc('handle_document_request', { p_id: f.dataset.id, p_status: 'rejected', p_reason: new FormData(f).get('reason') }); if (error) return fail(error); P.close(); const e = $('#lm'); e && guard(e, LM.render) } });
})();
