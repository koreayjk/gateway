// Phase 4 — course content and lecture viewing on the real database, for REAL student and professor accounts.
// Demo accounts keep the demo views (this file wraps them). Screens that are not connected yet (assignments, exams,
// grades…) say so for real accounts instead of showing demo data. Rules live in
// supabase/migrations/20270103000000_course_content.sql (RLS + record_progress()).
(() => {
  const SV = P.V.student, PV = P.V.professor, BUCKET = 'course-materials';
  P.liveProfTabs = P.liveProfTabs || {};   // extra tabs on the professor's course screen: { label: [ko, en], render: async (offeringId, ctx) => html }
  P.liveHooks = P.liveHooks || {};         // stuTodo(M) -> number of assignments still to hand in
  const live = () => P.me && P.me.live;
  const wrap = (V, name, fn) => { const demo = V[name]; V[name] = a => live() ? fn(a || []) : demo(a) };
  const pname = p => !p ? '–' : P.lang === 'ko' ? (p.full_name_ko || p.full_name) : p.full_name;
  const ctitle = c => !c ? '?' : P.lang === 'ko' ? (c.title_ko || c.title) : c.title;
  const by = (rows, k = 'id') => Object.fromEntries((rows || []).map(x => [x[k], x]));
  const fdate = iso => new Date(iso).toLocaleString(P.lang === 'ko' ? 'ko-KR' : 'en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const isOpen = m => new Date(m.opens_at).getTime() <= Date.now();
  const cover = s => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) % 360; return `background:linear-gradient(135deg,hsl(${h} 45% 30%),hsl(${(h + 50) % 360} 50% 16%))` };
  const ERR = { '42501': ['권한이 없거나 아직 공개되지 않았습니다', 'Not allowed, or not open yet'], '23505': ['이미 같은 순서의 항목이 있습니다. 다시 시도하세요', 'That position is taken — try again'],
    '23514': ['값이 규칙에 맞지 않습니다 (Vimeo ID·링크 형식을 확인하세요)', 'A value breaks a rule (check the Vimeo ID or link)'], '23503': ['다른 기록이 사용 중입니다', 'In use by other records'] };
  const fail = e => { const m = ERR[e.code]; toast(m ? T(...m) : T('처리할 수 없습니다: ', 'Cannot do this: ') + e.message) };
  const loadErr = (e, el) => { el.innerHTML = `<div class="callout">${T('불러오지 못했습니다. 마이그레이션(20270103000000_course_content.sql)이 적용됐는지 확인하세요.', 'Could not load. Check that migration 20270103000000_course_content.sql has been applied.')}<div class="xs mute" style="margin-top:6px">${esc((e && e.message) || '')}</div></div>` };
  const soon = ko => () => ({ title: T(...ko), html: `<div class="card"><div class="empty">${T('이 화면은 아직 실제 데이터와 연결되지 않았습니다. 이후 단계에서 연결됩니다.', 'This screen is not connected to real data yet. It arrives in a later phase.')}</div></div>` });
  // a Vimeo link or bare id -> { id, hash }; unlisted links carry a hash after the id
  const vimeo = s => { s = String(s || '').trim(); const m = s.match(/vimeo\.com\/(?:video\/|manage\/videos\/)?(\d{6,12})(?:\/([0-9a-f]{6,20}))?/) || s.match(/^(\d{6,12})$/); return m ? { id: m[1], hash: m[2] || null } : null };
  const playerUrl = l => `https://player.vimeo.com/video/${encodeURIComponent(l.video_ref)}?${l.video_hash ? 'h=' + encodeURIComponent(l.video_hash) + '&' : ''}dnt=1&title=0&byline=0&portrait=0`;
  const body = (html, after) => ({ html: `<div id="lc"><div class="empty">…</div></div>`, after: async () => { const el = $('#lc'); try { el.innerHTML = await html(); after && after() } catch (e) { loadErr(e, el) } } });
  const sb = () => P.sb;
  const pct = n => Math.round(n);

  async function loadMine() {   // the signed-in user's offerings (student: enrolled; professor: teaching) with course + term + people
    const uid = P.me.uid, teach = P.me.role === 'professor';
    let offs;
    if (teach) { const r = await sb().from('offerings').select('*').eq('professor_id', uid); if (r.error) throw r.error; offs = r.data }
    else { const e = await sb().from('enrollments').select('offering_id').eq('student_id', uid).eq('status', 'enrolled'); if (e.error) throw e.error;
      const ids = e.data.map(x => x.offering_id); if (!ids.length) return { offs: [], course: {}, term: {}, prof: {} };
      const r = await sb().from('offerings').select('*').in('id', ids); if (r.error) throw r.error; offs = r.data }
    const [c, t, p] = await Promise.all([sb().from('courses').select('*'), sb().from('terms').select('*'), sb().from('profiles').select('id, role, full_name, full_name_ko')]);
    for (const x of [c, t, p]) if (x.error) throw x.error;
    return { offs, course: by(c.data), term: by(t.data), prof: by(p.data) };
  }
  async function loadContent(offIds) {   // modules + lessons (RLS already hides what the caller may not see) + progress
    if (!offIds.length) return { mods: [], lessons: [], prog: [] };
    const m = await sb().from('modules').select('*').in('offering_id', offIds).order('position'); if (m.error) throw m.error;
    const mids = m.data.map(x => x.id);
    const l = mids.length ? await sb().from('lessons').select('*').in('module_id', mids).order('position') : { data: [] }; if (l.error) throw l.error;
    const pr = l.data.length ? await sb().from('lesson_progress').select('*').in('lesson_id', l.data.map(x => x.id)) : { data: [] }; if (pr.error) throw pr.error;
    return { mods: m.data, lessons: l.data, prog: pr.data };
  }
  const progMap = (prog, sid) => Object.fromEntries(prog.filter(p => !sid || p.student_id === sid).map(p => [p.lesson_id, p]));

  /* ================= student ================= */
  const stuCards = (M, C) => M.offs.map(o => { const c = M.course[o.course_id], mids = new Set(C.mods.filter(m => m.offering_id === o.id).map(m => m.id)), vids = C.lessons.filter(l => mids.has(l.module_id) && l.kind === 'video'),
      pm = progMap(C.prog, P.me.uid), done = vids.filter(l => pm[l.id] && pm[l.id].completed_at).length, p = vids.length ? done / vids.length * 100 : 0;
    return `<a class="card cc" href="#/courses/${o.id}"><div class="cv" style="${cover(c && c.code)}">${esc(c ? c.code : '')}-${esc(o.section)}</div><h3>${esc(ctitle(c))}</h3><div class="mute xs">${esc(pname(M.prof[o.professor_id]))} · ${c ? c.credits : ''}${T('학점', ' cr')}</div><div class="pb"><i style="width:${p}%"></i></div><div class="xs mute">${T('강의 완료', 'Lectures done')} ${done}/${vids.length}</div></a>` }).join('');
  const noCourses = `<div class="card"><div class="empty">${T('수강 중인 과목이 없습니다. 행정실에서 수강 등록을 하면 나타납니다.', 'No courses yet. They appear once the office enrols you.')}</div></div>`;

  wrap(SV, 'dashboard', () => ({ title: T('안녕하세요, ', 'Welcome, ') + esc(P.me.name || ''), ...body(async () => { const M = await loadMine(), C = await loadContent(M.offs.map(o => o.id));
    const vids = C.lessons.filter(l => l.kind === 'video' && C.mods.find(m => m.id === l.module_id && isOpen(m))), pm = progMap(C.prog, P.me.uid), done = vids.filter(l => pm[l.id] && pm[l.id].completed_at).length;
    const todo = P.liveHooks.stuTodo ? await P.liveHooks.stuTodo(M) : null;
    return `<div class="grid g${todo === null ? 3 : 4}" style="margin-bottom:18px"><div class="card kpi"><small>${T('수강 과목', 'Courses')}</small><b>${M.offs.length}</b></div>${todo === null ? '' : `<div class="card kpi"><small>${T('제출할 과제', 'To submit')}</small><b>${todo}</b><a class="xs" href="#/assignments">${T('과제 보기', 'View')}</a></div>`}<div class="card kpi"><small>${T('공개된 강의', 'Open lectures')}</small><b>${vids.length}</b></div><div class="card kpi"><small>${T('시청 완료', 'Watched')}</small><b>${done}</b><span class="xs mute">${vids.length ? pct(done / vids.length * 100) : 0}%</span></div></div>
<div class="card"><h2>${T('내 과목', 'My courses')}<a class="btn xs line" href="#/courses">${T('전체', 'All')}</a></h2>${M.offs.length ? `<div class="grid g3" style="gap:12px">${stuCards(M, C)}</div>` : `<div class="empty">${T('수강 중인 과목이 없습니다', 'No courses yet')}</div>`}</div>` }) }));

  wrap(SV, 'courses', a => a[0] ? stuDetail(a) : { title: T('내 과목', 'My courses'), ...body(async () => { const M = await loadMine(), C = await loadContent(M.offs.map(o => o.id)); return M.offs.length ? `<div class="grid g3">${stuCards(M, C)}</div>` : noCourses }) });
  ['assignments', 'exams', 'grades', 'documents', 'calendar'].forEach((n, i) => wrap(SV, n, soon([['과제', 'Assignments'], ['시험', 'Exams'], ['성적·학적', 'Grades & record'], ['증명서', 'Documents'], ['일정·공지', 'Calendar & news']][i])));

  function stuDetail(a) {
    const oid = a[0], lid = a[2];
    return { title: T('내 과목', 'My courses'), keepScroll: !!lid, ...body(async () => {
      const M = await loadMine(), o = M.offs.find(x => x.id === oid);
      if (!o) return `<a class="mute sm" href="#/courses">← ${T('내 과목', 'My courses')}</a><div class="card" style="margin-top:12px"><div class="empty">${T('이 과목을 찾을 수 없습니다', 'Course not found')}</div></div>`;
      const C = await loadContent([oid]), c = M.course[o.course_id], pm = progMap(C.prog, P.me.uid), open = C.mods.filter(isOpen);
      const all = C.lessons.filter(l => open.some(m => m.id === l.module_id)).sort((x, y) => open.findIndex(m => m.id === x.module_id) - open.findIndex(m => m.id === y.module_id) || x.position - y.position);
      const cur = all.find(l => l.id === lid) || all.find(l => l.kind === 'video' && !(pm[l.id] && pm[l.id].completed_at)) || all[0];
      stuDetail.ctx = { cur, pm };
      const list = C.mods.map(m => `<div class="mod"><div class="mh"><span>${esc(m.title)}</span>${isOpen(m) ? '' : `<span class="chip">${T('공개 예정', 'Opens')} ${esc(fdate(m.opens_at))}</span>`}</div>${C.lessons.filter(l => l.module_id === m.id).map(l => { const p = pm[l.id], w = p ? p.percent : 0;
        return `<div class="les${cur && l.id === cur.id ? ' on' : ''}" onclick="P.go('courses/${oid}/lessons/${l.id}')"><span class="dot ${p && p.completed_at ? 'done' : w > 0 ? 'part' : ''}">${p && p.completed_at ? '✓' : ''}</span><div style="flex:1;min-width:0">${esc(l.title)}<div class="xs mute">${l.kind === 'video' ? (l.duration_sec ? Math.round(l.duration_sec / 60) + ' ' + T('분', 'min') + (w > 0 && !p.completed_at ? ' · ' : '') : '') + (w > 0 && !p.completed_at ? w + '%' : '') : ({ reading: T('읽기', 'Reading'), file: T('자료', 'File'), link: T('링크', 'Link') })[l.kind]}</div></div></div>` }).join('')}</div>`).join('') || `<div class="empty">${T('아직 공개된 강의가 없습니다', 'No lectures yet')}</div>`;
      const player = !cur ? `<div class="empty card">${T('아직 공개된 강의가 없습니다', 'No lectures open yet')}</div>` : lessonPanel(cur, pm[cur.id]);
      return `<a class="mute sm" href="#/courses">← ${T('내 과목', 'My courses')}</a><div style="margin:10px 0 18px"><h2 class="d" style="font-size:28px;letter-spacing:-.03em">${esc(c ? c.code : '')} · ${esc(ctitle(c))}</h2><div class="mute sm">${esc(pname(M.prof[o.professor_id]))}</div></div>
<div class="grid" style="grid-template-columns:1.7fr 1fr;align-items:start" id="lg"><div>${player}</div><div>${list}</div></div><style>@media(max-width:900px){#lg{grid-template-columns:1fr!important}}</style>` }, () => { const x = stuDetail.ctx; x && x.cur && x.cur.kind === 'video' && trackVimeo(x.cur, x.pm[x.cur.id]) }) };
  }
  function lessonPanel(l, p) {
    const w = p ? p.percent : 0;
    if (l.kind === 'video') return `<div class="player"><iframe id="vm" src="${playerUrl(l)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen title="${esc(l.title)}"></iframe></div>
<div class="card" style="margin-top:14px"><div class="row sp" style="flex-wrap:wrap"><div><h3 style="margin:0">${esc(l.title)}</h3><div class="xs mute">${T('Vimeo 영상 · 기준 이상 시청하면 출석으로 기록됩니다', 'Vimeo video · watching past the threshold counts as attendance')}</div></div><span class="chip ${p && p.completed_at ? 'ok' : ''}" id="wchip">${w}%</span></div><div class="pb" style="margin-top:12px"><i id="wbar" style="width:${w}%"></i></div></div>`;
    if (l.kind === 'reading') return `<div class="card"><h3 style="margin:0 0 10px">${esc(l.title)}</h3><div style="white-space:pre-wrap;line-height:1.7">${esc(l.body || '')}</div></div>`;
    if (l.kind === 'file') return `<div class="card"><h3 style="margin:0 0 10px">${esc(l.title)}</h3>${l.body ? `<p style="white-space:pre-wrap">${esc(l.body)}</p>` : ''}<button class="btn dk" data-act="lcDownload" data-path="${esc(l.file_path)}">${T('자료 열기', 'Open file')}</button></div>`;
    return `<div class="card"><h3 style="margin:0 0 10px">${esc(l.title)}</h3>${l.body ? `<p style="white-space:pre-wrap">${esc(l.body)}</p>` : ''}<a class="btn dk" href="${esc(l.link_url)}" target="_blank" rel="noopener noreferrer">${T('링크 열기', 'Open link')}</a></div>`;
  }
  // Vimeo Player SDK: report the furthest point watched; the server keeps the maximum and decides when it counts as done.
  function trackVimeo(l, p) {
    const iframe = $('#vm'); if (!iframe) return; let best = p ? p.percent : 0, sent = best;
    const send = async (pc, sec) => { const { data, error } = await sb().rpc('record_progress', { p_lesson: l.id, p_percent: pc, p_seconds: Math.floor(sec) }); if (error) return; sent = data; best = Math.max(best, data); ui(data) };
    const ui = v => { const b = $('#wbar'), c = $('#wchip'); b && (b.style.width = v + '%'); c && (c.textContent = v + '%') };
    const go = () => { try { const pl = new Vimeo.Player(iframe);
      pl.on('timeupdate', d => { const pc = Math.floor(d.percent * 100); if (pc > best) { best = pc; ui(pc); if (pc >= sent + 5) { sent = pc; send(pc, d.seconds) } } });
      pl.on('pause', d => { const pc = Math.floor(d.percent * 100); if (pc > sent) send(pc, d.seconds) });
      pl.on('ended', d => send(100, d.duration || d.seconds)) } catch (e) {} };
    if (window.Vimeo) go(); else { const s = document.createElement('script'); s.src = 'https://player.vimeo.com/api/player.js'; s.onload = go; s.onerror = () => {}; document.head.appendChild(s) }
  }
  P.ACT.lcDownload = async el => { const { data, error } = await sb().storage.from(BUCKET).createSignedUrl(el.dataset.path, 60); if (error || !data) return toast(T('파일을 열 수 없습니다', 'Could not open the file')); window.open(data.signedUrl, '_blank', 'noopener') };

  /* ================= professor ================= */
  const profCards = (M, C) => M.offs.map(o => { const c = M.course[o.course_id], t = M.term[o.term_id];
    return `<a class="card cc" href="#/courses/${o.id}"><div class="cv" style="${cover(c && c.code)}">${esc(c ? c.code : '')}-${esc(o.section)}</div><h3>${esc(ctitle(c))}</h3><div class="mute xs">${esc(t ? t.code : '')} · ${C.mods.filter(m => m.offering_id === o.id).length} ${T('주차', 'weeks')}</div></a>` }).join('');
  const noTeach = `<div class="card"><div class="empty">${T('담당 강좌가 없습니다. 행정실이 강좌를 개설하고 담당 교수로 지정하면 나타납니다.', 'No offerings yet. They appear once the office assigns you to one.')}</div></div>`;
  wrap(PV, 'dashboard', () => ({ title: T('안녕하세요, ', 'Welcome, ') + esc(P.me.name || ''), ...body(async () => { const M = await loadMine(), C = await loadContent(M.offs.map(o => o.id));
    return `<div class="grid g3" style="margin-bottom:18px"><div class="card kpi"><small>${T('담당 강좌', 'Offerings')}</small><b>${M.offs.length}</b></div><div class="card kpi"><small>${T('주차', 'Weeks')}</small><b>${C.mods.length}</b></div><div class="card kpi"><small>${T('강의·자료', 'Lessons')}</small><b>${C.lessons.length}</b></div></div><div class="card"><h2>${T('내 과목', 'My courses')}<a class="btn xs line" href="#/courses">${T('전체', 'All')}</a></h2>${M.offs.length ? `<div class="grid g3" style="gap:12px">${profCards(M, C)}</div>` : `<div class="empty">${T('담당 강좌가 없습니다', 'No offerings yet')}</div>`}</div>` }) }));
  wrap(PV, 'courses', a => a[0] ? profDetail(a) : { title: T('내 과목', 'My courses'), ...body(async () => { const M = await loadMine(), C = await loadContent(M.offs.map(o => o.id)); return M.offs.length ? `<div class="grid g3">${profCards(M, C)}</div>` : noTeach }) });
  wrap(PV, 'bank', soon(['문제은행', 'Question bank'])); wrap(PV, 'calendar', soon(['일정·공지', 'Calendar & news']));
  wrap(PV, 'videos', () => ({ title: T('Vimeo 영상', 'Vimeo library'), ...body(async () => { const M = await loadMine(), C = await loadContent(M.offs.map(o => o.id)), vids = C.lessons.filter(l => l.kind === 'video'), mo = by(C.mods), oo = by(M.offs);
    return `<div class="grid g2"><div class="card"><h2>${T('영상 연결 확인', 'Check a Vimeo link')}</h2><form class="frm" data-submit="lcPreview"><label class="fl">${T('Vimeo 링크 또는 ID', 'Vimeo link or ID')}<input class="in" name="v" placeholder="https://vimeo.com/76979871" required></label><button class="btn dk sm">${T('미리보기', 'Preview')}</button></form><div id="vprev" style="margin-top:14px"></div></div>
<div class="card"><h2>${T('연결된 영상', 'Linked videos')} <small>${vids.length}</small></h2><div class="list">${vids.map(l => { const o = oo[mo[l.module_id].offering_id]; return `<div>${ico('vid')}<div class="gr"><b>${esc(l.title)}</b><div class="xs mute">${esc(((M.course[o.course_id]) || {}).code || '')} · Vimeo ${esc(l.video_ref)}</div></div></div>` }).join('') || `<div class="empty">${T('아직 없습니다', 'None yet')}</div>`}</div></div></div>` }) }));
  P.ACT.lcPreview = f => { const v = vimeo(new FormData(f).get('v')); $('#vprev').innerHTML = v ? `<div class="player"><iframe src="${playerUrl({ video_ref: v.id, video_hash: v.hash })}" allowfullscreen title="Vimeo"></iframe></div>` : `<div class="callout">${T('Vimeo 링크를 확인해 주세요', 'Check the Vimeo link')}</div>` };

  const PD = {};   // detail state for the professor's course screen
  function profDetail(a) {
    const oid = a[0], tab = a[1] === 'students' || P.liveProfTabs[a[1]] ? a[1] : 'lessons';
    return { title: T('내 과목', 'My courses'), ...body(async () => {
      const M = await loadMine(), o = M.offs.find(x => x.id === oid);
      if (!o) return `<a class="mute sm" href="#/courses">← ${T('내 과목', 'My courses')}</a><div class="card" style="margin-top:12px"><div class="empty">${T('이 과목을 찾을 수 없습니다', 'Course not found')}</div></div>`;
      const C = await loadContent([oid]), en = await sb().from('enrollments').select('student_id, status').eq('offering_id', oid); if (en.error) throw en.error;
      const pr = await sb().from('profiles').select('id, full_name, full_name_ko, email'); if (pr.error) throw pr.error;
      const roster = en.data.filter(e => e.status === 'enrolled'), pp = by(pr.data), c = M.course[o.course_id];
      Object.assign(PD, { oid, mods: C.mods, lessons: C.lessons });
      const tabs = [['lessons', '강의 구성', 'Lessons'], ...Object.entries(P.liveProfTabs).map(([k, v]) => [k, ...v.label]), ['students', '수강생', 'Students']];
      const head = `<a class="mute sm" href="#/courses">← ${T('내 과목', 'My courses')}</a><h2 class="d" style="font-size:28px;margin:10px 0 4px">${esc(c ? c.code : '')} · ${esc(ctitle(c))}</h2><div class="mute sm" style="margin-bottom:18px">${roster.length}${o.capacity ? '/' + o.capacity : ''} ${T('명', 'students')}</div><div class="tabs">${tabs.map(t => `<button class="${t[0] === tab ? 'on' : ''}" onclick="P.go('courses/${oid}/${t[0]}')">${T(t[1], t[2])}</button>`).join('')}</div>`;
      const vidIds = C.lessons.filter(l => l.kind === 'video').map(l => l.id);
      if (P.liveProfTabs[tab]) return head + await P.liveProfTabs[tab].render(oid, { o, roster, pp, C });
      if (tab === 'students') return head + `<div class="card" style="margin-top:14px"><div class="tw"><table class="t"><thead><tr><th>${T('이름', 'Name')}</th><th>${T('시청 완료', 'Done')}</th><th>${T('평균 시청률', 'Avg. watch')}</th></tr></thead><tbody>${roster.map(e => { const pm = progMap(C.prog, e.student_id), done = vidIds.filter(i => pm[i] && pm[i].completed_at).length, avg = vidIds.length ? vidIds.reduce((s, i) => s + (pm[i] ? pm[i].percent : 0), 0) / vidIds.length : 0;
        return `<tr><td><b>${esc(pname(pp[e.student_id]))}</b><div class="xs mute">${esc((pp[e.student_id] || {}).email || '')}</div></td><td>${done}/${vidIds.length}</td><td style="min-width:140px"><div class="row"><div class="pb ${avg < 50 ? 'bad' : ''}" style="flex:1"><i style="width:${avg}%"></i></div><span class="xs">${pct(avg)}%</span></div></td></tr>` }).join('') || `<tr><td colspan="3" class="empty">${T('수강생이 없습니다', 'No students')}</td></tr>`}</tbody></table></div></div>`;
      return head + `<div class="row" style="margin:14px 0;gap:10px"><button class="btn xs dk" data-act="lcAddMod">+ ${T('주차 추가', 'Add week')}</button></div>` + (C.mods.map(m => `<div class="mod"><div class="mh"><span>${esc(m.title)} <span class="chip ${isOpen(m) ? 'ok' : ''}">${isOpen(m) ? T('공개', 'Open') : T('공개 ', 'Opens ') + esc(fdate(m.opens_at))}</span></span><span class="row" style="gap:6px"><button class="btn xs line" data-act="lcEditMod" data-m="${m.id}">${T('수정', 'Edit')}</button><button class="btn xs line" data-act="lcAddLesson" data-m="${m.id}">+ ${T('강의', 'Lesson')}</button></span></div>${C.lessons.filter(l => l.module_id === m.id).map(l => { const done = roster.filter(e => { const x = C.prog.find(p => p.student_id === e.student_id && p.lesson_id === l.id); return x && x.completed_at }).length;
        return `<div class="les" style="cursor:default">${ico(l.kind === 'video' ? 'vid' : 'doc').replace('<svg', '<svg width="18" height="18"')}<div style="flex:1;min-width:0">${esc(l.title)}<div class="xs mute">${({ video: 'Vimeo ' + l.video_ref, reading: T('읽기', 'Reading'), file: T('파일', 'File'), link: T('링크', 'Link') })[l.kind]}${l.kind === 'video' ? ` · ${T('완료', 'Done')} ${done}/${roster.length}` : ''}</div></div><button class="btn xs bad" data-act="lcDelLesson" data-l="${l.id}" aria-label="${T('삭제', 'Delete')}">✕</button></div>` }).join('') || `<div class="empty">${T('강의를 추가하세요', 'Add a lesson')}</div>`}</div>`).join('') || `<div class="card"><div class="empty">${T('아직 주차가 없습니다. ‘주차 추가’로 시작하세요.', 'No weeks yet. Start with “Add week”.')}</div></div>`) }) };
  }
  const local = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16) };
  const redo = () => P.render();
  Object.assign(P.ACT, {
    lcAddMod: () => P.modal(mdHead(T('주차 추가', 'Add week')) + `<form class="frm" data-submit="lcSaveMod"><label class="fl">${T('제목', 'Title')}<input class="in" name="title" required></label><label class="fl">${T('공개 일시 (이전에는 학생에게 보이지 않습니다)', 'Opens at (hidden from students before)')}<input class="in" type="datetime-local" name="opens" value="${local(Date.now())}" required></label><button class="btn dk">${T('저장', 'Save')}</button></form>`),
    lcEditMod: el => { const m = PD.mods.find(x => x.id === el.dataset.m); P.modal(mdHead(T('주차 수정', 'Edit week')) + `<form class="frm" data-submit="lcSaveMod" data-id="${m.id}"><label class="fl">${T('제목', 'Title')}<input class="in" name="title" value="${esc(m.title)}" required></label><label class="fl">${T('공개 일시', 'Opens at')}<input class="in" type="datetime-local" name="opens" value="${local(m.opens_at)}" required></label><div class="row" style="gap:10px"><button class="btn dk">${T('저장', 'Save')}</button><button type="button" class="btn line" data-act="lcDelMod" data-m="${m.id}">${T('주차 삭제', 'Delete week')}</button></div></form>`) },
    lcSaveMod: async f => { const d = new FormData(f), rec = { title: d.get('title').trim(), opens_at: new Date(d.get('opens')).toISOString() }, id = f.dataset.id;
      const { error } = id ? await sb().from('modules').update(rec).eq('id', id) : await sb().from('modules').insert({ ...rec, offering_id: PD.oid, position: Math.max(0, ...PD.mods.map(m => m.position)) + 1 });
      if (error) return fail(error); P.close(); redo() },
    lcDelMod: async el => { if (!confirm(T('이 주차와 안의 강의를 모두 삭제할까요? 학생의 시청 기록도 함께 삭제됩니다.', 'Delete this week with all its lessons? Viewing records go with it.'))) return; const { error } = await sb().from('modules').delete().eq('id', el.dataset.m); if (error) return fail(error); P.close(); redo() },
    lcAddLesson: el => P.modal(mdHead(T('강의 추가', 'Add lesson')) + `<form class="frm" data-submit="lcSaveLesson" data-m="${el.dataset.m}"><label class="fl">${T('종류', 'Type')}<select class="sel" name="kind" data-change="lcKind"><option value="video">${T('영상 (Vimeo)', 'Video (Vimeo)')}</option><option value="reading">${T('읽기 자료', 'Reading')}</option><option value="file">${T('파일', 'File')}</option><option value="link">${T('링크', 'Link')}</option></select></label>
<label class="fl">${T('제목', 'Title')}<input class="in" name="title" required></label>
<div data-k="video"><label class="fl">${T('Vimeo 링크 또는 ID', 'Vimeo link or ID')}<input class="in" name="v" placeholder="https://vimeo.com/76979871"></label><label class="fl">${T('길이(분)', 'Length (min)')}<input class="in" type="number" name="min" min="1"></label><p class="xs mute">${T('Vimeo에서 “Hide from Vimeo.com”과 “지정한 도메인에서만 재생”으로 설정하면 우리 사이트에서만 재생됩니다.', 'In Vimeo, hide it from Vimeo.com and allow embedding only on our domain so it plays only here.')}</p></div>
<div data-k="reading file link" hidden><label class="fl">${T('내용 / 설명', 'Text / description')}<textarea class="ta" name="body"></textarea></label></div>
<div data-k="file" hidden><label class="fl">${T('파일', 'File')}<input class="in" type="file" name="file"></label></div>
<div data-k="link" hidden><label class="fl">URL<input class="in" type="url" name="url" placeholder="https://"></label></div>
<button class="btn dk">${T('저장', 'Save')}</button></form>`),
    lcKind: el => { const f = el.closest('form'); f.querySelectorAll('[data-k]').forEach(x => { x.hidden = !x.dataset.k.split(' ').includes(el.value) }) },
    lcSaveLesson: async f => { const d = new FormData(f), mid = f.dataset.m, kind = d.get('kind'), btn = f.querySelector('button:not([type=button])'); btn.disabled = true;
      const rec = { module_id: mid, title: d.get('title').trim(), kind, position: Math.max(0, ...PD.lessons.filter(l => l.module_id === mid).map(l => l.position)) + 1 }; let path = null;
      try {
        if (kind === 'video') { const v = vimeo(d.get('v')); if (!v) return toast(T('Vimeo 링크를 확인해 주세요', 'Check the Vimeo link')); Object.assign(rec, { video_provider: 'vimeo', video_ref: v.id, video_hash: v.hash, duration_sec: +d.get('min') > 0 ? Math.round(+d.get('min') * 60) : null }) }
        if (kind === 'reading' || kind === 'file' || kind === 'link') rec.body = (d.get('body') || '').trim() || null;
        if (kind === 'link') { const u = (d.get('url') || '').trim(); if (!/^https?:\/\//i.test(u)) return toast(T('http(s):// 로 시작하는 주소를 넣어 주세요', 'Enter a URL starting with http(s)://')); rec.link_url = u }
        if (kind === 'file') { const file = d.get('file'); if (!file || !file.size) return toast(T('파일을 선택해 주세요', 'Choose a file'));
          path = `${PD.oid}/${crypto.randomUUID()}-${file.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-80)}`; const up = await sb().storage.from(BUCKET).upload(path, file, { upsert: false }); if (up.error) return toast(T('파일을 올리지 못했습니다: ', 'Upload failed: ') + up.error.message); rec.file_path = path }
        const { error } = await sb().from('lessons').insert(rec);
        if (error) { if (path) await sb().storage.from(BUCKET).remove([path]); return fail(error) }
        P.close(); redo();
      } finally { btn.disabled = false } },
    lcDelLesson: async el => { if (!confirm(T('이 강의를 삭제할까요? 학생의 시청 기록도 함께 삭제됩니다.', 'Delete this lesson? Viewing records go with it.'))) return; const l = PD.lessons.find(x => x.id === el.dataset.l);
      const { error } = await sb().from('lessons').delete().eq('id', l.id); if (error) return fail(error); if (l.file_path) await sb().storage.from(BUCKET).remove([l.file_path]); redo() }
  });
})();
