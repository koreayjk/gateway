// Student views + shared views (calendar, transcript document, lesson player)
const SV = P.V.student;
const me = () => P.me.id;
const cv = o => { const [a, b] = Q.off(o).color.split(','); return `background:linear-gradient(135deg,${a},${b})` };
const dueChip = ts => { const d = Math.ceil((ts - NOW) / DAY); return ts < NOW ? `<span class="chip bad">${T('마감 지남', 'Past due')}</span>` : `<span class="chip ${d <= 2 ? 'warn' : ''}">D-${d}</span>` };
const courseCard = (o, extra = '') => { const c = Q.offCourse(o); return `<a class="card cc" href="#/courses/${o}"><div class="cv" style="${cv(o)}">${c.id}</div><h3>${esc(T(c.ko, c.en))}</h3><div class="mute xs">${esc(Q.pname(Q.off(o).prof))} · ${c.credits}${T('학점', ' cr')}</div>${extra}</a>` };

/* ---- shared: transcript / certificate document (letterhead) ---- */
function docHtml(sid, type) {
  const s = Q.student(sid), cr = credits(sid), fin = P.db.enr.filter(e => e.sid === sid && e.final);
  const title = { enrollment: ['재학증명서', 'Certificate of Enrollment'], transcript: ['성적증명서', 'Official Transcript'], completion: ['수료증명서', 'Certificate of Completion'] }[type];
  return `<div class="fdoc"><div class="lh"><div><b style="font-size:19px">Gateway Seminary Asia · ADVANCE</b><div style="font-size:12px;color:#555">${T('주소·연락처', 'Address · contact')} [확인]</div></div><div style="font-size:11px;color:#888">${T('디자인 제안 — 공식 문서 아님', 'Design proposal — not an official document')}</div></div>
<h3>${T(...title)}</h3><table><tr><th>${T('이름', 'Name')}</th><td>${esc(s.name)} (${esc(s.en)})</td><th>${T('학번', 'Student ID')}</th><td>${s.id}</td></tr><tr><th>${T('입학일', 'Admitted')}</th><td>${s.admitted}</td><th>${T('상태', 'Status')}</th><td>${T(...statusLbl[s.status].slice(0, 2))}</td></tr></table>
${type === 'transcript' ? `<table><tr><th>${T('코드', 'Code')}</th><th>${T('과목', 'Course')}</th><th>${T('학점', 'Cr')}</th><th>${T('등급', 'Grade')}</th></tr>${fin.length ? fin.map(e => `<tr><td>${Q.off(e.off).course}</td><td>${esc(Q.cname(e.off))}</td><td>${Q.offCourse(e.off).credits}</td><td>${e.final.letter}</td></tr>`).join('') : `<tr><td colspan="4">${T('확정된 성적이 없습니다 (데모)', 'No finalised grades yet (demo)')}</td></tr>`}</table><p style="margin-top:12px;font-size:13px">${T('이수 학점', 'Credits earned')}: <b>${cr.cr}</b> · GPA: <b>${cr.gpa ? cr.gpa.toFixed(2) : '–'}</b></p>` : `<p style="margin:22px 0;font-size:14px;line-height:1.7">${T('위 사람은 본 프로그램에 위와 같이 재적하고 있음을 증명합니다.', 'This certifies that the above-named person is enrolled in the program as stated.')}</p>`}
<p style="margin-top:36px;font-size:12px;color:#666">${T('발급일', 'Issued')}: ${new Date().toLocaleDateString()} · ${T('서명자·직인', 'Signatory & seal')} [확인]</p></div>`;
}
P.ACT.viewDoc = el => P.modal(mdHead(T('문서 미리보기', 'Document preview')) + docHtml(el.dataset.sid, el.dataset.type) + `<div class="row" style="margin-top:16px"><button class="btn dk" onclick="print()">${T('PDF로 인쇄/저장', 'Print / save as PDF')}</button></div>`, { wide: true });

/* ---- calendar & news (all roles) ---- */
function calView() {
  const evs = [...P.db.events].sort((a, b) => a.at - b.at), ann = [...P.db.ann].sort((a, b) => b.at - a.at);
  return { title: T('일정·공지', 'Calendar & news'), html: `<div class="grid g2"><div class="card"><h2>${T('학사 일정', 'Academic calendar')} ${P.me.role === 'admin' ? `<a class="btn xs line" href="#/notices">${T('편집', 'Edit')}</a>` : ''}</h2><div class="list">${evs.map(e => `<div><div class="av sm" style="background:${e.at < NOW ? '#dfe2ea' : ''}">${new Date(e.at).getDate()}</div><div class="gr"><b>${esc(e.title)}</b><div class="xs mute">${fd(e.at)}</div></div><span class="chip ${e.kind === 'exam' ? 'bad' : e.kind === 'live' ? 'blue' : ''}">${e.kind}</span></div>`).join('')}</div></div>
<div class="card"><h2>${T('공지', 'Announcements')}</h2><div class="list">${ann.map(a => `<div style="display:block"><b>${esc(a.title)}</b><div class="sm mute" style="margin-top:3px">${esc(a.body)}</div><div class="xs mute" style="margin-top:6px">${fd(a.at)} · ${a.aud === 'all' ? T('전체', 'All') : esc(Q.cname(a.aud))}</div></div>`).join('')}</div></div></div>` };
}
SV.calendar = calView; P.V.professor.calendar = calView;

/* ---- dashboard ---- */
SV.dashboard = () => {
  const mine = Q.mine(me()), s = Q.student(me()), cr = credits(me());
  const todo = P.db.assigns.filter(a => a.pub && mine.includes(a.off) && a.due > NOW && !P.db.subs.some(u => u.a === a.id && u.sid === me())).sort((a, b) => a.due - b.due);
  const exs = P.db.exams.filter(e => e.pub && mine.includes(e.off) && e.closes > NOW).sort((a, b) => a.opens - b.opens);
  const lives = P.db.live.filter(l => mine.includes(l.off) && l.at > NOW - 36e5).sort((a, b) => a.at - b.at);
  const w = avg(mine.map(o => watchPct(me(), o)));
  return { title: T('안녕하세요, ', 'Welcome, ') + esc(T(s.name, s.en)), html: `<div class="grid g4" style="margin-bottom:18px">
<div class="card kpi"><small>${T('수강 과목', 'Courses')}</small><b>${mine.length}</b></div>
<div class="card kpi"><small>${T('강의 시청률', 'Watch rate')}</small><b>${pct(w)}%</b>${spark([40, 52, 55, 61, 70, w])}</div>
<div class="card kpi"><small>${T('제출할 과제', 'To submit')}</small><b>${todo.length}</b></div>
<div class="card kpi"><small>GPA</small><b>${cr.gpa ? cr.gpa.toFixed(2) : '–'}</b><span class="xs mute">${cr.cr}/${s.goal} ${T('학점', 'credits')}</span></div></div>
<div class="grid g2"><div class="grid" style="align-content:start"><div class="card"><h2>${T('내 과목', 'My courses')}<a class="btn xs line" href="#/courses">${T('전체', 'All')}</a></h2><div class="grid g3" style="gap:12px">${mine.map(o => courseCard(o, `<div class="pb"><i style="width:${watchPct(me(), o)}%"></i></div><div class="xs mute">${T('시청', 'Watched')} ${pct(watchPct(me(), o))}%</div>`)).join('')}</div></div>
<div class="card"><h2>${T('다음 할 일', 'Up next')}</h2><div class="list">${[...todo.map(a => `<a href="#/assignments">${ico('task')}<div class="gr"><b>${esc(a.title)}</b><div class="xs mute">${esc(Q.cname(a.off))} · ${fdt(a.due)}</div></div>${dueChip(a.due)}</a>`), ...exs.map(e => `<a href="#/exams">${ico('exam')}<div class="gr"><b>${esc(e.title)}</b><div class="xs mute">${esc(Q.cname(e.off))} · ${fdt(e.opens)} – ${fdt(e.closes)}</div></div><span class="chip ${e.opens < NOW ? 'ok' : ''}">${e.opens < NOW ? T('응시 가능', 'Open') : T('예정', 'Soon')}</span></a>`)].join('') || `<div class="empty">${T('모두 완료했어요 🎉', 'All caught up')}</div>`}</div></div></div>
<div class="grid" style="align-content:start"><div class="card"><h2>${T('예정된 라이브 수업', 'Live classes')}</h2><div class="list">${lives.map(l => `<div>${ico('live')}<div class="gr"><b>${esc(l.title)}</b><div class="xs mute">${fdt(l.at)} · ${esc(Q.cname(l.off))}</div></div><button class="btn xs ac" data-act="joinLive">${T('입장', 'Join')}</button></div>`).join('') || `<div class="empty">${T('예정 없음', 'None scheduled')}</div>`}</div></div>
<div class="card"><h2>${T('공지', 'News')}</h2><div class="list">${[...P.db.ann].sort((a, b) => b.at - a.at).slice(0, 3).map(a => `<div style="display:block"><b>${esc(a.title)}</b><div class="xs mute">${fd(a.at)}</div></div>`).join('')}</div></div></div></div>` };
};
P.ACT.joinLive = () => toast(T('라이브 수업 링크는 행정실이 등록하면 활성화됩니다 (Zoom/ClassIn 등) [확인]', 'The live link activates once the office adds it (Zoom/ClassIn…) [confirm]'));

/* ---- courses ---- */
SV.courses = a => {
  if (a[0]) return courseDetail(a);
  return { title: T('내 과목', 'My courses'), html: `<div class="grid g3">${Q.mine(me()).map(o => courseCard(o, `<div class="pb"><i style="width:${watchPct(me(), o)}%"></i></div>`)).join('')}</div>` };
};
function courseDetail(a) {
  const oid = a[0], tab = a[1] || 'lessons', o = Q.off(oid), c = Q.offCourse(oid);
  const tabs = [['lessons', '강의', 'Lessons'], ['assignments', '과제', 'Assignments'], ['exams', '시험', 'Exams'], ['grade', '성적', 'Grade'], ['syllabus', '강의계획서', 'Syllabus']];
  const head = `<a class="mute sm" href="#/courses">← ${T('내 과목', 'My courses')}</a><div class="row sp" style="margin:10px 0 18px;flex-wrap:wrap"><div><h2 class="d" style="font-size:28px;letter-spacing:-.03em">${c.id} · ${esc(T(c.ko, c.en))}</h2><div class="mute sm">${esc(Q.pname(o.prof))} · ${c.credits}${T('학점', ' credits')} · ${o.mode === 'online' ? T('온라인', 'Online') : T('혼합', 'Hybrid')}</div></div></div><div class="tabs">${tabs.map(t => `<button class="${t[0] === tab ? 'on' : ''}" onclick="P.go('courses/${oid}/${t[0]}')">${T(t[1], t[2])}</button>`).join('')}</div>`;
  let body = '', after;
  if (tab === 'lessons') { const r = lessonsTab(oid, a[2]); body = r.html; after = r.after }
  if (tab === 'assignments') body = `<div class="card">${assignList(P.db.assigns.filter(x => x.off === oid && x.pub))}</div>`;
  if (tab === 'exams') body = `<div class="card">${examList(P.db.exams.filter(x => x.off === oid && x.pub))}</div>`;
  if (tab === 'grade') { const g = calc(me(), oid), w = o.weights; body = `<div class="grid g2"><div class="card"><h2>${T('현재 점수', 'Current score')}</h2><div class="row" style="gap:24px">${ring(g.total ?? 0, 110)}<div><div class="d" style="font-size:40px">${g.letter || '–'}</div><div class="mute sm">${T('평가 비율 반영, 확정 전', 'Weighted, not yet final')}</div></div></div></div><div class="card"><h2>${T('구성', 'Breakdown')}</h2>${[['att', T('출석(시청)', 'Attendance')], ['hw', T('과제', 'Reports')], ['mid', T('중간고사', 'Midterm')], ['fin', T('기말고사', 'Final')]].map(k => `<div class="row sp sm" style="margin:12px 0 4px"><span>${k[1]} <span class="mute xs">(${w[k[0]]}%)</span></span><b>${g[k[0]] == null ? '–' : pct(g[k[0]])}</b></div><div class="pb"><i style="width:${g[k[0]] || 0}%"></i></div>`).join('')}</div></div>` }
  if (tab === 'syllabus') body = `<div class="card"><h2>${T('평가 비율', 'Grading')}</h2><p class="sm">${T('출석', 'Attendance')} ${o.weights.att}% · ${T('과제', 'Reports')} ${o.weights.hw}% · ${T('중간', 'Midterm')} ${o.weights.mid}% · ${T('기말', 'Final')} ${o.weights.fin}%</p><p class="mute sm" style="margin-top:12px">${esc(o.syllabus) || T('강의계획서가 아직 등록되지 않았습니다 (교수가 작성).', 'Syllabus not yet posted (faculty writes it).')}</p></div>`;
  return { title: T('내 과목', 'My courses'), html: head + body, after, keepScroll: tab === 'lessons' && !!a[2] };
}
function lessonsTab(oid, lid) {
  const mods = Q.mods(oid), all = Q.lessons(oid), open = all.filter(l => Q.open(mods.find(m => m.id === l.mod)));
  const cur = all.find(l => l.id === lid) || open.find(l => Q.watch(me(), l.id) < 90) || open[0] || all[0];
  const list = mods.map(m => `<div class="mod"><div class="mh"><span>${esc(m.title)}</span>${Q.open(m) ? '' : `<span class="chip">${T('공개 예정', 'Opens')} ${fd(m.opens)}</span>`}</div>${all.filter(l => l.mod === m.id).map(l => { const w = Q.watch(me(), l.id), lock = !Q.open(m); return `<div class="les${cur && l.id === cur.id ? ' on' : ''}" ${lock ? 'style="opacity:.5;cursor:not-allowed"' : `onclick="P.go('courses/${oid}/lessons/${l.id}')"`}><span class="dot ${w >= 90 ? 'done' : w > 0 ? 'part' : ''}">${w >= 90 ? '✓' : ''}</span><div style="flex:1;min-width:0">${esc(l.title)}<div class="xs mute">${l.min} ${T('분', 'min')}${w > 0 && w < 90 ? ` · ${pct(w)}%` : ''}</div></div></div>` }).join('')}</div>`).join('');
  const lockCur = cur && !Q.open(mods.find(m => m.id === cur.mod));
  const player = !cur ? `<div class="empty">${T('강의가 없습니다', 'No lessons')}</div>` : lockCur ? `<div class="empty card">${T('아직 공개되지 않았습니다', 'Not open yet')}</div>` : `<div class="player"><iframe id="vm" src="https://player.vimeo.com/video/${esc(cur.vimeo)}?dnt=1&title=0&byline=0&portrait=0" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen title="${esc(cur.title)}"></iframe></div>
<div class="card" style="margin-top:14px"><div class="row sp" style="flex-wrap:wrap"><div><h3 style="margin:0">${esc(cur.title)}</h3><div class="xs mute">${T('Vimeo 영상 · 90% 이상 시청하면 출석으로 기록됩니다', 'Vimeo video · 90%+ watched counts as attendance')}</div></div><div class="row"><span class="chip ${Q.watch(me(), cur.id) >= 90 ? 'ok' : ''}" id="wchip">${pct(Q.watch(me(), cur.id))}%</span><button class="btn xs line" data-act="markWatched" data-lid="${cur.id}">${T('시청 완료로 표시 (데모)', 'Mark watched (demo)')}</button></div></div><div class="pb" style="margin-top:12px"><i id="wbar" style="width:${Q.watch(me(), cur.id)}%"></i></div>
${cur.files.length ? `<div style="margin-top:14px">${cur.files.map(f => `<button class="chip" data-act="dlFile" data-f="${esc(f)}">${ico('doc').replace('<svg', '<svg width="14" height="14"')} ${esc(f)}</button>`).join(' ')}</div>` : ''}</div>`;
  return { html: `<div class="grid" style="grid-template-columns:1.7fr 1fr;align-items:start" id="lg"><div>${player}</div><div>${list}</div></div><style>@media(max-width:900px){#lg{grid-template-columns:1fr!important}}</style>`, after: () => cur && !lockCur && trackVimeo(cur.id) };
}
function trackVimeo(lid) { // Vimeo Player SDK: record the furthest point watched as a percentage
  const iframe = $('#vm'); if (!iframe) return; const go = () => { try { const pl = new Vimeo.Player(iframe); pl.on('timeupdate', d => { const p = Math.floor(d.percent * 100), k = me() + '|' + lid; if (p > (P.db.prog[k] || 0)) { P.db.prog[k] = p; const b = $('#wbar'), c = $('#wchip'); b && (b.style.width = p + '%'); c && (c.textContent = p + '%', p >= 90 && c.classList.add('ok')); if (p % 5 === 0) save() } }) } catch (e) {} };
  if (window.Vimeo) go(); else { const s = document.createElement('script'); s.src = 'https://player.vimeo.com/api/player.js'; s.onload = go; s.onerror = () => {}; document.head.appendChild(s) } }
Object.assign(P.ACT, {
  markWatched: el => { P.db.prog[me() + '|' + el.dataset.lid] = 100; save(); toast(T('시청 완료로 기록했습니다', 'Marked as watched')); P.render() },
  dlFile: el => toast(T('자료 다운로드는 비공개 저장소의 짧은 유효 링크로 제공됩니다 (2단계)', 'Downloads use short-lived signed links from private storage (phase 4)') + ' — ' + el.dataset.f)
});

/* ---- assignments ---- */
function assignList(list, sid = me()) {
  if (!list.length) return `<div class="empty">${T('과제가 없습니다', 'No assignments')}</div>`;
  return `<div class="list">${list.sort((a, b) => a.due - b.due).map(a => { const u = P.db.subs.filter(x => x.a === a.id && x.sid === sid).sort((x, y) => y.at - x.at)[0];
    const st = u ? (u.released && u.score != null ? `<span class="chip ok">${u.score}/${a.points}</span>` : `<span class="chip blue">${T('제출됨', 'Submitted')}${u.late ? ' · ' + T('지각', 'late') : ''}</span>`) : dueChip(a.due);
    return `<div>${ico('task')}<div class="gr"><b>${esc(a.title)}</b><div class="xs mute">${esc(Q.cname(a.off))} · ${T('마감', 'Due')} ${fdt(a.due)} · ${a.points}${T('점', ' pts')}</div>${u && u.released && u.feedback ? `<div class="sm" style="margin-top:6px;color:#59607a">“${esc(u.feedback)}”</div>` : ''}</div>${st}<button class="btn xs ${u ? 'line' : 'ac'}" data-act="openSubmit" data-id="${a.id}">${u ? T('다시 제출', 'Resubmit') : T('제출', 'Submit')}</button></div>` }).join('')}</div>`;
}
SV.assignments = () => ({ title: T('과제', 'Assignments'), html: `<div class="card">${assignList(P.db.assigns.filter(a => a.pub && Q.mine(me()).includes(a.off)))}</div>` });
Object.assign(P.ACT, {
  openSubmit: el => { const a = P.db.assigns.find(x => x.id === el.dataset.id), late = a.due < NOW;
    P.modal(mdHead(esc(a.title)) + `<p class="sm mute">${esc(a.text)}</p><p class="xs" style="margin:10px 0">${T('마감', 'Due')}: ${fdt(a.due)} · ${a.points}${T('점', ' pts')}${late ? ` — <b style="color:var(--bad)">${a.late ? T('지각 제출 (감점 ' + a.penalty + '%)', 'Late (−' + a.penalty + '%)') : T('마감되었습니다', 'Closed')}</b>` : ''}</p>
<form class="frm" data-submit="doSubmit" data-id="${a.id}"><label class="fl">${T('본문 작성', 'Write here')}<textarea class="ta" name="body"></textarea></label><label class="fl">${T('파일 첨부 (PDF·DOCX·HWP) [확인]', 'Attach a file (PDF/DOCX/HWP) [confirm]')}<input class="in" type="file" name="file" accept=".pdf,.doc,.docx,.hwp"></label><button class="btn dk" ${late && !a.late ? 'disabled' : ''}>${T('제출하기', 'Submit')}</button></form>`) },
  doSubmit: f => { const a = P.db.assigns.find(x => x.id === f.dataset.id), fd_ = new FormData(f), file = fd_.get('file'); const body = (fd_.get('body') || '').trim();
    if (!body && !(file && file.name)) return toast(T('내용이나 파일을 입력해 주세요', 'Add text or a file'));
    P.db.subs.push({ id: uid('u'), a: a.id, sid: me(), body, file: file && file.name || '', at: Date.now(), late: a.due < Date.now(), score: null, feedback: '', released: false }); save(); P.close(); toast(T('제출했습니다', 'Submitted')); P.render() }
});

/* ---- exams ---- */
function examList(list) {
  if (!list.length) return `<div class="empty">${T('시험이 없습니다', 'No exams')}</div>`;
  return `<div class="list">${list.sort((a, b) => a.opens - b.opens).map(e => { const at = P.db.attempts.filter(x => x.ex === e.id && x.sid === me()), done = at.filter(x => x.submitted), prog = at.find(x => !x.submitted), open = e.opens <= NOW && e.closes > NOW, left = e.tries - at.length;
    const best = done.length ? Math.max(...done.map(x => x.score)) : null, max = sum(e.qids.map(i => P.db.questions.find(q => q.id === i).points));
    return `<div>${ico('exam')}<div class="gr"><b>${esc(e.title)}</b><div class="xs mute">${esc(Q.cname(e.off))} · ${e.limit} ${T('분', 'min')} · ${T('응시', 'Tries')} ${at.length}/${e.tries} · ${fdt(e.opens)} – ${fdt(e.closes)}</div></div>${done.length && e.release !== 'none' ? `<span class="chip ok">${best}/${max}</span>` : `<span class="chip ${open ? 'ok' : ''}">${open ? T('응시 가능', 'Open') : e.opens > NOW ? T('예정', 'Soon') : T('종료', 'Closed')}</span>`}
${prog ? `<a class="btn xs ac" href="#/exams/take/${prog.id}">${T('이어서', 'Resume')}</a>` : open && left > 0 ? `<button class="btn xs ac" data-act="startExam" data-id="${e.id}">${T('응시 시작', 'Start')}</button>` : ''}${done.length ? `<a class="btn xs line" href="#/exams/result/${done[done.length - 1].id}">${T('결과', 'Result')}</a>` : ''}</div>` }).join('')}</div>`;
}
const shuffle = (arr, seed) => { const a = [...arr]; let s = [...seed].reduce((x, c) => x * 31 + c.charCodeAt(0) >>> 0, 7); for (let i = a.length - 1; i > 0; i--) { s = (s * 1664525 + 1013904223) >>> 0; const j = s % (i + 1);[a[i], a[j]] = [a[j], a[i]] } return a };
// Demo stand-in for the SECURITY DEFINER grading function (phase 6): compares answers with KEYS.
function gradeAttempt(at) { const ex = P.db.exams.find(e => e.id === at.ex); let sc = 0, pend = false;
  ex.qids.forEach(id => { const q = P.db.questions.find(x => x.id === id), k = P.db.KEYS[id], a = at.ans[id]; let ok = false;
    if (q.type === 'mc' || q.type === 'tf') ok = a === k; else if (q.type === 'multi') ok = Array.isArray(a) && JSON.stringify([...a].sort()) === JSON.stringify([...k].sort());
    else if (q.type === 'short') ok = typeof a === 'string' && k.includes(a.trim().toLowerCase()); else pend = true;
    if (ok) sc += q.points; if (q.type === 'essay' && at.manual && at.manual[id] != null) sc += at.manual[id] });
  at.score = sc; at.status = pend && !(at.manual && Object.keys(at.manual).length) ? 'submitted' : 'graded' }
P.gradeAttempt = gradeAttempt;
SV.exams = a => {
  if (a[0] === 'take') return examTake(a[1]); if (a[0] === 'result') return examResult(a[1]);
  return { title: T('시험', 'Exams'), html: `<div class="card">${examList(P.db.exams.filter(e => e.pub && Q.mine(me()).includes(e.off)))}</div>` } };
P.ACT.startExam = el => { const e = P.db.exams.find(x => x.id === el.dataset.id); P.modal(mdHead(esc(e.title)) + `<p class="sm">${T('제한 시간', 'Time limit')}: <b>${e.limit} ${T('분', 'min')}</b> · ${T('시간이 지나면 자동 제출됩니다. 시작하면 타이머를 멈출 수 없습니다.', 'Auto-submits when time ends. The timer cannot be paused once started.')}</p><label class="opt" style="margin:14px 0"><input type="checkbox" id="pledge"> ${T('정직하게 응시하겠다고 서약합니다.', 'I pledge to take this exam honestly.')}</label><button class="btn dk" data-act="beginExam" data-id="${e.id}">${T('시작', 'Begin')}</button>`) };
P.ACT.beginExam = el => { if (!$('#pledge').checked) return toast(T('서약에 체크해 주세요', 'Please tick the pledge')); const e = P.db.exams.find(x => x.id === el.dataset.id), now = Date.now(); const at = { id: uid('at'), ex: e.id, sid: me(), start: now, deadline: Math.min(now + e.limit * 6e4, e.closes), submitted: null, ans: {}, score: null, status: 'in_progress', blur: 0 }; P.db.attempts.push(at); save(); P.close(); location.hash = '#/exams/take/' + at.id };
let examTimer;
function examTake(id) {
  const at = P.db.attempts.find(a => a.id === id); if (!at || at.sid !== me()) return { title: T('시험', 'Exams'), html: `<div class="empty">404</div>` };
  if (at.submitted) return examResult(id); const ex = P.db.exams.find(e => e.id === at.ex); const qs = (ex.shuffle ? shuffle(ex.qids, at.id) : ex.qids).map(i => P.db.questions.find(q => q.id === i));
  const field = (q, i) => { const a = at.ans[q.id]; const body = q.type === 'mc' ? q.options.map((o, k) => `<label class="opt"><input type="radio" name="${q.id}" value="${k}" ${a === k ? 'checked' : ''} data-input="saveAns" data-q="${q.id}"> ${esc(o)}</label>`).join('')
    : q.type === 'multi' ? q.options.map((o, k) => `<label class="opt"><input type="checkbox" name="${q.id}" value="${k}" ${Array.isArray(a) && a.includes(k) ? 'checked' : ''} data-input="saveAns" data-q="${q.id}"> ${esc(o)}</label>`).join('')
    : q.type === 'tf' ? [[true, T('참', 'True')], [false, T('거짓', 'False')]].map(o => `<label class="opt"><input type="radio" name="${q.id}" value="${o[0]}" ${a === o[0] ? 'checked' : ''} data-input="saveAns" data-q="${q.id}"> ${o[1]}</label>`).join('')
    : `<${q.type === 'essay' ? 'textarea class="ta"' : 'input class="in" style="width:100%;margin-top:8px"'} data-input="saveAns" data-q="${q.id}" ${q.type === 'essay' ? '' : `value="${esc(a || '')}"`}>${q.type === 'essay' ? esc(a || '') + '</textarea>' : ''}`;
    return `<div class="qcard"><div class="row sp"><b>${i + 1}. ${esc(q.prompt)}</b><span class="chip">${q.points}${T('점', ' pts')}</span></div>${body}</div>` };
  return { title: esc(ex.title), html: `<div class="timer" id="tm"><span>${esc(Q.cname(ex.off))} · <span id="saved">${T('자동 저장됨', 'Autosaved')}</span></span><b id="tl">--:--</b></div>${qs.map(field).join('')}<button class="btn dk" data-act="submitExam" data-id="${at.id}">${T('제출하기', 'Submit exam')}</button>`, keepScroll: true,
    after: () => { clearInterval(examTimer); const tick = () => { const left = at.deadline - Date.now(); if (left <= 0) { clearInterval(examTimer); P.ACT.submitExam({ dataset: { id: at.id } }, null, true); return } const m = Math.floor(left / 6e4), s = Math.floor(left % 6e4 / 1e3), el = $('#tl'); if (!el) return clearInterval(examTimer); el.textContent = `${m}:${String(s).padStart(2, '0')}`; $('#tm').classList.toggle('low', left < 6e4) }; tick(); examTimer = setInterval(tick, 500);
      addEventListener('blur', () => { at.blur = (at.blur || 0) + 1; save() }, { once: true }) } };
}
P.ACT.saveAns = el => { const at = P.db.attempts.find(a => a.id === P.route[2]); if (!at || at.submitted) return; const id = el.dataset.q, q = P.db.questions.find(x => x.id === id);
  if (q.type === 'mc') at.ans[id] = +el.value; else if (q.type === 'tf') at.ans[id] = el.value === 'true'; else if (q.type === 'multi') at.ans[id] = $$(`input[name="${id}"]:checked`).map(x => +x.value); else at.ans[id] = el.value;
  if (Date.now() > at.deadline + 3000) return; save(); const s = $('#saved'); s && (s.textContent = T('자동 저장됨 ', 'Autosaved ') + new Date().toLocaleTimeString()) };
P.ACT.submitExam = (el, _e, auto) => { const at = P.db.attempts.find(a => a.id === el.dataset.id); if (!at || at.submitted) return; if (!auto && !confirm(T('제출하시겠습니까?', 'Submit now?'))) return; clearInterval(examTimer); at.submitted = Date.now(); gradeAttempt(at); save(); if (auto) toast(T('시간이 끝나 자동 제출되었습니다', 'Time is up — submitted automatically')); location.hash = '#/exams/result/' + at.id; P.render() };
function examResult(id) {
  const at = P.db.attempts.find(a => a.id === id), ex = P.db.exams.find(e => e.id === at.ex), max = sum(ex.qids.map(i => P.db.questions.find(q => q.id === i).points));
  const show = ex.release !== 'none' && at.status === 'graded'; const full = ex.release === 'full' && show;
  return { title: esc(ex.title), html: `<div class="card" style="max-width:560px"><h2>${T('제출 완료', 'Submitted')}</h2><div class="row" style="gap:22px">${show ? ring(at.score / max * 100, 100) : ''}<div>${show ? `<div class="d" style="font-size:38px">${at.score}/${max}</div>` : `<p>${at.status === 'submitted' ? T('서술형은 교수 채점 후 공개됩니다.', 'Essay questions await faculty grading.') : T('결과는 교수가 공개한 뒤 확인할 수 있습니다.', 'Results appear once faculty releases them.')}</p>`}<div class="xs mute">${T('제출', 'Submitted')} ${fdt(at.submitted)}</div></div></div></div>
${full ? ex.qids.map((i, n) => { const q = P.db.questions.find(x => x.id === i), k = P.db.KEYS[i], a = at.ans[i]; const ok = q.type === 'essay' ? null : (q.type === 'short' ? typeof a === 'string' && k.includes(a.trim().toLowerCase()) : JSON.stringify(a) === JSON.stringify(k)); return `<div class="qcard"><div class="row sp"><b>${n + 1}. ${esc(q.prompt)}</b>${ok === null ? `<span class="chip">${T('서술형', 'Essay')}</span>` : `<span class="chip ${ok ? 'ok' : 'bad'}">${ok ? T('정답', 'Correct') : T('오답', 'Incorrect')}</span>`}</div></div>` }).join('') : ''}<p style="margin-top:14px"><a class="btn line" href="#/exams">${T('시험 목록', 'Back to exams')}</a></p>` };
}

/* ---- grades & record ---- */
SV.grades = () => {
  const s = Q.student(me()), cr = credits(me()), mine = Q.mine(me()), done = Math.min(100, cr.cr / s.goal * 100);
  const req = P.db.courses.filter(c => c.kind === 'christian'); const taken = id => P.db.enr.some(e => e.sid === me() && e.final && e.final.gp > 0 && Q.off(e.off).course === id);
  return { title: T('성적·학적', 'Grades & record'), html: `<div class="grid g3" style="margin-bottom:18px"><div class="card kpi"><small>GPA</small><b>${cr.gpa ? cr.gpa.toFixed(2) : '–'}</b></div><div class="card kpi"><small>${T('이수 학점', 'Credits earned')}</small><b>${cr.cr}<span class="mute" style="font-size:18px"> / ${s.goal}</span></b></div><div class="card kpi"><small>${T('상태', 'Status')}</small><b style="font-size:24px;padding-top:6px">${stChip(s.status)}</b></div></div>
<div class="grid g2"><div class="card"><h2>${T('과목별 점수', 'Current courses')}</h2><div class="tw"><table class="t"><thead><tr><th>${T('과목', 'Course')}</th><th>${T('출석', 'Att')}</th><th>${T('과제', 'Reports')}</th><th>${T('중간', 'Mid')}</th><th>${T('기말', 'Final')}</th><th>${T('종합', 'Total')}</th></tr></thead><tbody>${mine.map(o => { const g = calc(me(), o), n = x => x == null ? '–' : pct(x); const e = P.db.enr.find(x => x.sid === me() && x.off === o); return `<tr><td><b>${esc(Q.cname(o))}</b></td><td>${n(g.att)}</td><td>${n(g.hw)}</td><td>${n(g.mid)}</td><td>${n(g.fin)}</td><td><b>${n(g.total)}</b> ${e.final ? `<span class="chip ok">${e.final.letter}</span>` : g.letter ? `<span class="chip">${g.letter}*</span>` : ''}</td></tr>` }).join('')}</tbody></table></div><p class="xs mute" style="margin-top:10px">* ${T('확정 전 예상 등급 · 등급 구간과 GPA 기준은 확인 필요', 'Provisional grade; scale and GPA basis to be confirmed')} [확인]</p></div>
<div class="card"><h2>${T('졸업(수료) 진행', 'Progress to completion')}</h2><div class="row" style="gap:20px">${ring(done, 96)}<div><b>${cr.cr} / ${s.goal} ${T('학점', 'credits')}</b><div class="xs mute">${s.goal === 12 ? T('수료증', 'Certificate') : s.goal === 24 ? T('디플로마', 'Diploma') : T('리더십 디플로마', 'Leadership Diploma')}</div></div></div><div style="margin-top:16px">${req.slice(0, 4).map(c => `<div class="row sm" style="padding:6px 0"><span class="dot ${taken(c.id) ? 'done' : ''}">${taken(c.id) ? '✓' : ''}</span>${c.id} ${esc(T(c.ko, c.en))}</div>`).join('')}</div><button class="btn line sm" style="margin-top:14px" data-act="viewDoc" data-sid="${me()}" data-type="transcript">${T('비공식 성적표 보기', 'View unofficial transcript')}</button></div></div>` };
};

/* ---- documents ---- */
SV.documents = () => { const mine = P.db.docs.filter(d => d.sid === me()).sort((a, b) => b.at - a.at); const nm = { enrollment: ['재학증명서', 'Enrollment certificate'], transcript: ['성적증명서', 'Transcript'], completion: ['수료증명서', 'Completion certificate'] };
  return { title: T('증명서', 'Documents'), html: `<div class="grid g2"><div class="card"><h2>${T('증명서 신청', 'Request a document')}</h2><form class="frm" data-submit="reqDoc"><label class="fl">${T('종류', 'Type')}<select class="sel" name="type">${Object.keys(nm).map(k => `<option value="${k}">${T(...nm[k])}</option>`).join('')}</select></label><button class="btn dk">${T('신청', 'Request')}</button></form></div>
<div class="card"><h2>${T('신청 내역', 'My requests')}</h2><div class="list">${mine.map(d => `<div>${ico('doc')}<div class="gr"><b>${T(...nm[d.type])}</b><div class="xs mute">${fd(d.at)}</div></div><span class="chip ${d.status === 'issued' ? 'ok' : 'warn'}">${d.status === 'issued' ? T('발급 완료', 'Issued') : T('처리 중', 'Pending')}</span>${d.status === 'issued' ? `<button class="btn xs line" data-act="viewDoc" data-sid="${d.sid}" data-type="${d.type}">${T('열기', 'Open')}</button>` : ''}</div>`).join('') || `<div class="empty">${T('신청 내역이 없습니다', 'No requests')}</div>`}</div></div></div>` } };
P.ACT.reqDoc = f => { P.db.docs.push({ id: uid('d'), sid: me(), type: new FormData(f).get('type'), status: 'pending', at: Date.now() }); save(); toast(T('신청했습니다. 행정실에서 처리합니다.', 'Requested. The office will process it.')); P.render() };
