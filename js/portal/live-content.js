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
  // Protected students: the database hides their profile from professors; show the student number instead of a blank.
  P.withMasked = async (map, ids) => { const miss = ids.filter(i => !map[i]); if (!miss.length) return map;
    try { const r = await sb().from('student_records').select('student_id, student_no').in('student_id', miss); (r.data || []).forEach(x => { map[x.student_id] = { id: x.student_id, full_name: x.student_no, full_name_ko: x.student_no, email: null, masked: true } }) } catch (e) {}
    return map };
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
    if (teach) { let ids = []; try { const a = await sb().from('offering_instructors').select('offering_id').eq('professor_id', uid); ids = (a.error ? [] : a.data || []).map(x => x.offering_id) } catch (e) { /* migration 20270116 not applied yet */ }   // assistants see their courses too
      const [r, r2] = await Promise.all([sb().from('offerings').select('*').eq('professor_id', uid), ids.length ? sb().from('offerings').select('*').in('id', ids) : { data: [] }]); if (r.error) throw r.error; offs = [...r.data, ...(r2.data || [])] }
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
      const hw = (await sb().from('assignments').select('id, title, due_at, points, allow_late, lesson_id').eq('offering_id', oid).order('due_at')).data || [], hsub = hw.length ? ((await sb().from('submissions').select('assignment_id, version, is_late').in('assignment_id', hw.map(a => a.id))).data || []) : [];
      const hwOf = l => hw.filter(a => a.lesson_id === l.id), hwChip = a => hsub.some(x => x.assignment_id === a.id) ? `<span class="chip ok">${T('제출 완료', 'Handed in')}</span>` : (new Date(a.due_at) < new Date() && !a.allow_late) ? `<span class="chip bad">${T('마감됨', 'Closed')}</span>` : `<span class="chip warn">${T('미제출', 'Not handed in')}</span>`;
      const all = C.lessons.filter(l => open.some(m => m.id === l.module_id)).sort((x, y) => open.findIndex(m => m.id === x.module_id) - open.findIndex(m => m.id === y.module_id) || x.position - y.position);
      const cur = all.find(l => l.id === lid) || all.find(l => l.kind === 'video' && !(pm[l.id] && pm[l.id].completed_at)) || all[0];
      stuDetail.ctx = { cur, pm };
      const hwChipOf = l => hwOf(l).length ? ` · ${T('숙제', 'Homework')} ${hwOf(l).filter(a => hsub.some(x => x.assignment_id === a.id)).length}/${hwOf(l).length}` : '';
      const list = C.mods.map(m => `<div class="mod"><div class="mh"><span>${esc(m.title)}</span>${isOpen(m) ? '' : `<span class="chip">${T('공개 예정', 'Opens')} ${esc(fdate(m.opens_at))}</span>`}</div>${C.lessons.filter(l => l.module_id === m.id).map(l => { const p = pm[l.id], w = p ? p.percent : 0;
        return `<div class="les${cur && l.id === cur.id ? ' on' : ''}" onclick="P.go('courses/${oid}/lessons/${l.id}')"><span class="dot ${p && p.completed_at ? 'done' : w > 0 ? 'part' : ''}" ${p && !p.completed_at && p.position_sec > 5 ? 'title="' + T('이어보기', 'Resume') + '"' : ''}>${p && p.completed_at ? '✓' : ''}</span><div style="flex:1;min-width:0">${esc(l.title)}<div class="xs mute">${l.kind === 'video' ? (l.duration_sec ? Math.round(l.duration_sec / 60) + ' ' + T('분', 'min') + (w > 0 && !p.completed_at ? ' · ' : '') : '') + (w > 0 && !p.completed_at ? w + '%' : '') + (p && p.source === 'offline' ? (l.duration_sec ? ' · ' : '') + T('오프라인 출석', 'Attended in person') : '') : ({ reading: T('읽기', 'Reading'), file: T('자료', 'File'), link: T('링크', 'Link') })[l.kind]}${hwChipOf(l)}</div></div></div>` }).join('')}</div>`).join('') || `<div class="empty">${T('아직 공개된 강의가 없습니다', 'No lectures yet')}</div>`;
      const player = !cur ? `<div class="empty card">${T('아직 공개된 강의가 없습니다', 'No lectures open yet')}</div>` : lessonPanel(cur, pm[cur.id], hwOf(cur).map(a => ({ ...a, chip: hwChip(a), done: hsub.some(x => x.assignment_id === a.id) })));
      return `<a class="mute sm" href="#/courses">← ${T('내 과목', 'My courses')}</a><div style="margin:10px 0 18px"><h2 class="d" style="font-size:28px;letter-spacing:-.03em">${esc(c ? c.code : '')} · ${esc(ctitle(c))}</h2><div class="mute sm">${esc(pname(M.prof[o.professor_id]))}</div></div>
<div class="grid" style="grid-template-columns:1.7fr 1fr;align-items:start" id="lg"><div>${player}</div><div>${list}</div></div><style>@media(max-width:900px){#lg{grid-template-columns:1fr!important}}</style>` }, () => { const x = stuDetail.ctx; x && x.cur && x.cur.kind === 'video' && trackVimeo(x.cur, x.pm[x.cur.id]) }) };
  }
  const hwBlock = hws => hws && hws.length ? `<div class="card" style="margin-top:14px"><h3 style="margin:0 0 8px">${T('이 강의의 숙제', 'Homework for this lecture')}</h3><div class="list">${hws.map(a => `<div>${ico('task')}<div class="gr"><b>${esc(a.title)}</b><div class="xs mute">${T('마감', 'Due')} ${esc(fdate(a.due_at))} · ${Number(a.points)}${T('점', ' pts')}</div></div>${a.chip}<button class="btn xs dk" data-act="laOpen" data-id="${a.id}">${a.done ? T('보기·다시 제출', 'View · resubmit') : T('숙제하기', 'Do homework')}</button></div>`).join('')}</div></div>` : '';
  function lessonPanel(l, p, hws) {
    const w = p ? p.percent : 0, off = p && p.source === 'offline';
    if (l.kind === 'video') return (off ? `<div class="callout" style="margin-bottom:14px"><b>${T('오프라인 수업에 출석하셨습니다.', 'You attended this lecture in person.')}</b> ${T('이 영상은 시청하지 않아도 출석으로 처리됩니다. 숙제만 제출하세요.', 'Watching the video is not required — just hand in the homework.')}</div>` : '') + `<div class="player"><iframe id="vm" src="${playerUrl(l)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen title="${esc(l.title)}"></iframe></div>
<div class="card" style="margin-top:14px"><div class="row sp" style="flex-wrap:wrap"><div><h3 style="margin:0">${esc(l.title)}</h3><div class="xs mute">${T('Vimeo 영상 · 기준 이상 시청하면 출석으로 기록됩니다', 'Vimeo video · watching past the threshold counts as attendance')}<br>${T('1.5배속까지 가능 · 건너뛰어 앞으로 갈 수 없음 · 보던 곳에서 이어서 재생됩니다', 'Up to 1.5x speed · no skipping ahead · resumes where you stopped')}</div></div><span class="chip ${p && p.completed_at ? 'ok' : ''}" id="wchip">${w}%</span></div><div class="pbm" style="margin-top:12px"><div class="pb"><i id="wbar" style="width:${w}%"></i></div><span class="bm" id="wbm"${p && p.position_sec > 5 && l.duration_sec ? '' : ' hidden'} style="left:${l.duration_sec ? Math.min(100, (p && p.position_sec || 0) / l.duration_sec * 100) : 0}%"><i aria-hidden="true"></i><b>${T('이어보기', 'Resume')} ${p && p.position_sec ? Math.floor(p.position_sec / 60) + ':' + String(p.position_sec % 60).padStart(2, '0') : ''}</b></span></div></div>${hwBlock(hws)}`;
    if (l.kind === 'reading') return `<div class="card"><h3 style="margin:0 0 10px">${esc(l.title)}</h3><div style="white-space:pre-wrap;line-height:1.7">${esc(l.body || '')}</div></div>${hwBlock(hws)}`;
    if (l.kind === 'file') return `<div class="card"><h3 style="margin:0 0 10px">${esc(l.title)}</h3>${l.body ? `<p style="white-space:pre-wrap">${esc(l.body)}</p>` : ''}<button class="btn dk" data-act="lcDownload" data-path="${esc(l.file_path)}">${T('자료 열기', 'Open file')}</button></div>${hwBlock(hws)}`;
    return `<div class="card"><h3 style="margin:0 0 10px">${esc(l.title)}</h3>${l.body ? `<p style="white-space:pre-wrap">${esc(l.body)}</p>` : ''}<a class="btn dk" href="${esc(l.link_url)}" target="_blank" rel="noopener noreferrer">${T('링크 열기', 'Open link')}</a></div>${hwBlock(hws)}`;
  }
  // Vimeo Player SDK. What counts is only the seconds actually played, in order: the browser keeps the played ranges and sends them
  // to record_watch(), which unions them and refuses claims faster than real time. Playback is capped at 1.5x, a jump ahead of the
  // furthest watched point is rolled back, and the last position is stored so the lecture resumes there.
  function trackVimeo(l, p) {
    const iframe = $('#vm'); if (!iframe || (p && p.source === 'offline')) return;
    const MAXRATE = 1.5; let ranges = ((p && p.ranges) || []).map(r => r.slice()), cur = null, dur = l.duration_sec || 0, sentAt = 0, pos = (p && p.position_sec) || 0, furthest = ranges.reduce((m, r) => Math.max(m, r[1]), 0), busy = false, again = false;
    const merge = rs => { const out = []; for (const r of rs.slice().sort((a, b) => a[0] - b[0])) { const t = out[out.length - 1]; if (t && r[0] <= t[1]) t[1] = Math.max(t[1], r[1]); else out.push([r[0], r[1]]) } return out };
    const close = () => { if (cur) { const s0 = Math.floor(cur.s), e0 = Math.floor(cur.e); if (e0 > s0) { ranges = merge(ranges.concat([[s0, e0]])); furthest = Math.max(furthest, e0) } cur = null } };
    const allowed = () => Math.max(furthest, cur ? cur.e : 0);
    const ui = (v, done) => { const b = $('#wbar'), c = $('#wchip'); b && (b.style.width = v + '%'); if (c) { c.textContent = v + '%'; c.classList.toggle('ok', !!done) } };
    const snapshot = () => merge(cur && Math.floor(cur.e) > Math.floor(cur.s) ? ranges.concat([[Math.floor(cur.s), Math.floor(cur.e)]]) : ranges);
    const send = async () => { const rs = snapshot(); if (!rs.length) return; if (busy) { again = true; return } busy = true; sentAt = Date.now();
      try { const { data, error } = await sb().rpc('record_watch', { p_lesson: l.id, p_ranges: rs, p_position: Math.floor(pos), p_duration: dur || null }); if (!error && data) ui(data.percent, data.completed) } finally { busy = false; if (again) { again = false; send() } } };
    const mmss = sec => Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0');
    const mark = () => { const m = $('#wbm'); if (!m || !dur) return; m.hidden = pos <= 5; m.style.left = Math.min(100, pos / dur * 100) + '%'; const t = m.querySelector('b'); if (t) t.textContent = T('이어보기', 'Resume') + ' ' + mmss(pos) };
    const go = () => { try { const pl = new Vimeo.Player(iframe);
      pl.getDuration().then(d => { dur = dur || Math.floor(d); mark() }).catch(() => {});
      pl.ready().then(() => { if (pos > 5) pl.getDuration().then(d => { if (pos < d - 5) pl.setCurrentTime(pos).then(() => toast(T('이어 보기: ', 'Resuming at ') + mmss(pos))) }) }).catch(() => {});
      const cap = () => pl.getPlaybackRate().then(r => { if (r > MAXRATE) { pl.setPlaybackRate(MAXRATE); toast(T('배속은 최대 1.5배까지 가능합니다', 'Playback is limited to 1.5x')) } }).catch(() => {});
      pl.on('playbackratechange', cap); pl.on('play', cap);
      pl.on('timeupdate', d => { const t = d.seconds;
        if (t > allowed() + 3) { const back = allowed(); close(); pl.setCurrentTime(back); toast(T('건너뛰어 앞으로 갈 수 없습니다. 앞부분부터 시청해 주세요.', 'You cannot skip ahead — watch the earlier part first.')); return }
        if (cur && t >= cur.e && t - cur.e <= 2.5) cur.e = t; else { close(); cur = { s: t, e: t } }
        pos = t; mark(); if (Date.now() - sentAt > 15000) send() });
      pl.on('pause', d => { pos = d.seconds; send() }); pl.on('ended', d => { pos = 0; send() });
      document.addEventListener('visibilitychange', () => { if (document.hidden) send() });
      window.addEventListener('hashchange', () => send(), { once: true }) } catch (e) {} };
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
      const soft = async q => { try { return (await q).data || [] } catch (e) { return [] } };   // cohorts are optional: an older database simply shows no cohort buttons
      const [rc, ch] = await Promise.all([soft(sb().from('student_records').select('student_id, cohort_id')), soft(sb().from('cohorts').select('id, number, name, name_ko').order('number'))]);
      const roster = en.data.filter(e => e.status === 'enrolled'), pp = await P.withMasked(by(pr.data), en.data.filter(e => e.status === 'enrolled').map(e => e.student_id)), c = M.course[o.course_id];
      PD.coh = Object.fromEntries(rc.map(r => [r.student_id, r.cohort_id])); PD.cohorts = ch;
      const hwRows = (await sb().from('assignments').select('id, lesson_id').eq('offering_id', oid)).data || [];
      Object.assign(PD, { oid, mods: C.mods, lessons: C.lessons, roster, pp, prog: C.prog }); P.liveCourse = { oid, lessons: C.lessons };
      const tabs = [['lessons', '강의 구성', 'Lessons'], ...Object.entries(P.liveProfTabs).map(([k, v]) => [k, ...v.label]), ['students', '수강생', 'Students']];
      const head = `<a class="mute sm" href="#/courses">← ${T('내 과목', 'My courses')}</a><h2 class="d" style="font-size:28px;margin:10px 0 4px">${esc(c ? c.code : '')} · ${esc(ctitle(c))}</h2><div class="mute sm" style="margin-bottom:18px">${roster.length}${o.capacity ? '/' + o.capacity : ''} ${T('명', 'students')}</div><div class="tabs">${tabs.map(t => `<button class="${t[0] === tab ? 'on' : ''}" onclick="P.go('courses/${oid}/${t[0]}')">${T(t[1], t[2])}</button>`).join('')}</div>`;
      const vidIds = C.lessons.filter(l => l.kind === 'video').map(l => l.id);
      if (P.liveProfTabs[tab]) return head + await P.liveProfTabs[tab].render(oid, { o, roster, pp, C });
      if (tab === 'students') return head + `<div class="card" style="margin-top:14px"><div class="tw"><table class="t"><thead><tr><th>${T('이름', 'Name')}</th><th>${T('시청 완료', 'Done')}</th><th>${T('평균 시청률', 'Avg. watch')}</th></tr></thead><tbody>${roster.map(e => { const pm = progMap(C.prog, e.student_id), done = vidIds.filter(i => pm[i] && pm[i].completed_at).length, avg = vidIds.length ? vidIds.reduce((s, i) => s + (pm[i] ? pm[i].percent : 0), 0) / vidIds.length : 0;
        return `<tr><td><b>${esc(pname(pp[e.student_id]))}</b><div class="xs mute">${esc((pp[e.student_id] || {}).email || '')}</div></td><td>${done}/${vidIds.length}</td><td style="min-width:140px"><div class="row"><div class="pb ${avg < 50 ? 'bad' : ''}" style="flex:1"><i style="width:${avg}%"></i></div><span class="xs">${pct(avg)}%</span></div></td></tr>` }).join('') || `<tr><td colspan="3" class="empty">${T('수강생이 없습니다', 'No students')}</td></tr>`}</tbody></table></div></div>`;
      return head + `<div class="row" style="margin:14px 0;gap:10px"><button class="btn xs dk" data-act="lcAddMod">+ ${T('주차 추가', 'Add week')}</button><button class="btn xs line" data-act="lcWeekly">${T('주차 자동 생성 (15~16주)', 'Create weekly structure (15–16 weeks)')}</button></div>` + (C.mods.map(m => `<div class="mod"><div class="mh"><span>${esc(m.title)} <span class="chip ${isOpen(m) ? 'ok' : ''}">${isOpen(m) ? T('공개', 'Open') : T('공개 ', 'Opens ') + esc(fdate(m.opens_at))}</span></span><span class="row" style="gap:6px"><button class="btn xs line" data-act="lcEditMod" data-m="${m.id}">${T('수정', 'Edit')}</button><button class="btn xs line" data-act="lcAddLesson" data-m="${m.id}">+ ${T('강의', 'Lesson')}</button></span></div>${C.lessons.filter(l => l.module_id === m.id).map(l => { const done = roster.filter(e => { const x = C.prog.find(p => p.student_id === e.student_id && p.lesson_id === l.id); return x && x.completed_at }).length;
        return `<div class="les" style="cursor:default">${ico(l.kind === 'video' ? 'vid' : 'doc').replace('<svg', '<svg width="18" height="18"')}<div style="flex:1;min-width:0">${esc(l.title)}<div class="xs mute">${({ video: 'Vimeo ' + l.video_ref, reading: T('읽기', 'Reading'), file: T('파일', 'File'), link: T('링크', 'Link') })[l.kind]}${l.kind === 'video' ? ` · ${T('완료', 'Done')} ${done}/${roster.length}` : ''}${hwRows.filter(h => h.lesson_id === l.id).length ? ` · ${T('숙제', 'Homework')} ${hwRows.filter(h => h.lesson_id === l.id).length}` : ''}</div></div>${l.kind === 'video' ? `<button class="btn xs line" data-act="lcAttend" data-l="${l.id}">${T('출석·시청 현황', 'Attendance')}</button>` : ''}<button class="btn xs line" data-act="laEdit" data-lesson="${l.id}">+ ${T('숙제', 'Homework')}</button><button class="btn xs bad" data-act="lcDelLesson" data-l="${l.id}" aria-label="${T('삭제', 'Delete')}">✕</button></div>` }).join('') || `<div class="empty">${T('강의를 추가하세요', 'Add a lesson')}</div>`}</div>`).join('') || `<div class="card"><div class="empty">${T('아직 주차가 없습니다. ‘주차 추가’로 시작하세요.', 'No weeks yet. Start with “Add week”.')}</div></div>`) }) };
  }
  const local = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16) };
  const redo = () => P.render();
  const cohName = id => { const c = (PD.cohorts || []).find(x => x.id === id); return c ? (P.lang === 'ko' ? c.name_ko || c.name : c.name) : '' };
  // quick select by cohort: only cohorts that actually have students in this course
  const cohBar = () => { const ids = [...new Set(PD.roster.map(e => PD.coh[e.student_id]).filter(Boolean))]; if (!ids.length) return '';
    return `<div class="row" style="gap:8px;margin-bottom:8px;flex-wrap:wrap"><select class="sel" id="attCoh" aria-label="${T('기수', 'Cohort')}">${ids.map(id => `<option value="${id}">${esc(cohName(id))} (${PD.roster.filter(e => PD.coh[e.student_id] === id).length})</option>`).join('')}</select><button type="button" class="btn xs ac" data-act="lcAttendCoh" data-on="1">${T('기수 전체 출석', 'Whole cohort present')}</button><button type="button" class="btn xs line" data-act="lcAttendCoh" data-on="">${T('기수 전체 해제', 'Clear cohort')}</button></div>` };
  const attStatus = (pr) => !pr ? `<span class="chip">${T('미시청', 'Not watched')}</span>` : pr.source === 'offline' ? `<span class="chip ok">${T('오프라인 출석', 'In person')}</span>` : `<span class="chip ${pr.completed_at ? 'ok' : pr.percent > 0 ? 'warn' : ''}">${T('온라인', 'Online')} ${pr.percent}%${pr.rate_flags ? ' ⚠' : ''}</span>`;
  Object.assign(P.ACT, {
    lcAttend: el => { const l = PD.lessons.find(x => x.id === el.dataset.l), pm = Object.fromEntries(PD.prog.filter(x => x.lesson_id === l.id).map(x => [x.student_id, x]));
      P.modal(mdHead(T('출석·시청 현황', 'Attendance')) + `<p class="sm" style="margin-bottom:6px"><b>${esc(l.title)}</b></p><p class="xs mute" style="margin-bottom:12px">${T('오프라인 수업에 참석한 학생을 체크하면 온라인 시청 없이 출석으로 처리되고, 숙제만 제출하면 됩니다. 체크를 풀면 온라인 시청 기록으로 돌아갑니다.', 'Tick the students who attended in person: they count as having watched and only need to hand in the homework. Un-ticking restores their online record.')}</p>
<form class="frm" data-submit="lcAttendSave" data-l="${l.id}">${cohBar()}<div class="row" style="gap:8px;margin-bottom:8px"><button type="button" class="btn xs line" data-act="lcAttendAll" data-on="1">${T('전체 선택', 'Select all')}</button><button type="button" class="btn xs line" data-act="lcAttendAll" data-on="">${T('전체 해제', 'Clear')}</button></div>
<div class="list" style="max-height:52vh;overflow:auto">${PD.roster.map(e => `<label style="display:flex;gap:10px;align-items:center;padding:8px 0;cursor:pointer"><input type="checkbox" name="s" value="${e.student_id}" ${pm[e.student_id] && pm[e.student_id].source === 'offline' ? 'checked' : ''}><span style="flex:1"><b>${esc(pname(PD.pp[e.student_id]))}</b>${PD.coh[e.student_id] ? ` <span class="chip">${esc(cohName(PD.coh[e.student_id]))}</span>` : ''}</span>${attStatus(pm[e.student_id])}</label>`).join('') || `<div class="empty">${T('수강생이 없습니다', 'No students')}</div>`}</div>
<button class="btn dk" style="margin-top:12px">${T('저장', 'Save')}</button></form>`, { wide: true }) },
    lcAttendCoh: el => { const f = el.closest('form'), c = f.querySelector('#attCoh').value; f.querySelectorAll('input[name=s]').forEach(i => { if (PD.coh[i.value] === c) i.checked = !!el.dataset.on }) },
    lcAttendAll: el => { el.closest('form').querySelectorAll('input[name=s]').forEach(c => { c.checked = !!el.dataset.on }) },
    lcAttendSave: async f => { const ids = [...f.querySelectorAll('input[name=s]:checked')].map(c => c.value), { error } = await sb().rpc('mark_offline_attendance', { p_lesson: f.dataset.l, p_students: ids }); if (error) return fail(error); toast(T('저장했습니다 — 오프라인 출석 ', 'Saved — in person: ') + ids.length); P.close(); redo() },
    lcWeekly: () => P.modal(mdHead(T('주차 자동 생성', 'Create weekly structure')) + `<form class="frm" data-submit="lcWeeklySave"><p class="mute sm">${T('1주차부터 한 주 간격으로 공개되는 주차를 만듭니다. 이미 있는 주차는 그대로 두고 뒤에 이어 붙입니다. 매주 과제 마감일은 과제 탭에서 정하세요.', 'Creates weeks opening one week apart from week 1. Existing weeks stay; new ones follow them. Set each week\'s assignment deadline under Assignments.')}</p><div class="two"><label class="fl">${T('1주차 시작일', 'Week 1 starts')}<input class="in" type="date" name="start" required></label><label class="fl">${T('주 수', 'Weeks')}<input class="in" type="number" min="1" max="30" name="weeks" value="15" required></label></div><button class="btn dk">${T('만들기', 'Create')}</button></form>`),
    lcWeeklySave: async f => { const d = new FormData(f); const { data, error } = await sb().rpc('create_weekly_modules', { p_offering: PD.oid, p_start: d.get('start'), p_weeks: Number(d.get('weeks')) }); if (error) return fail(error); P.close(); toast(T(data + '개 주차를 만들었습니다', data + ' weeks created')); redo() },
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
