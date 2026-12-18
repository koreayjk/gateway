// One-page certificate / transcript, US Letter portrait (8.5 x 11 in = 816 x 1056 px). Pure renderer: pass the data in, get HTML back.
// Used by the demo (student.js docHtml) and by the live office screen (live-comms.js). Printing hides everything but .cert (see portal.css).
// Nothing here is official until Gateway approves the logo, letterhead, signatory and seal [확인].
const CERT = {
  kinds: {
    enrollment: ['CERTIFICATE OF ENROLLMENT', '재학증명서'],
    transcript: ['OFFICIAL TRANSCRIPT', '성적증명서'],
    completion: ['CERTIFICATE OF COMPLETION', '수료증명서'],
    graduation: ['CERTIFICATE OF GRADUATION', '졸업(예정)증명서']
  },
  // d: { kind, name, nameEn, id, program, cohort, admitted, statusKo, statusEn, rows:[{code,title,credits,letter}], credits, gpa, serial, issued }
  html(d) {
    const [en, ko] = CERT.kinds[d.kind] || CERT.kinds.enrollment, tr = d.kind === 'transcript', e = esc;
    const row = (k, ke, v) => `<div class="cr"><span>${k}<i>${ke}</i></span><b>${v}</b></div>`;
    const who = d.nameEn && d.nameEn !== d.name ? `${e(d.name)} <em>(${e(d.nameEn)})</em>` : e(d.name);
    const status = { enrollment: 'is currently enrolled in', transcript: 'has the following academic record in', completion: 'has completed', graduation: 'is eligible to graduate from' }[d.kind] || 'is enrolled in';
    const all = d.rows || [], rows = all.length > 14 ? all.slice(0, 13) : all, compact = rows.length > 5 ? ' tiny' : '';
    return `<div class="cert${compact}${tr ? ' tr' : ''}" id="cert"><div class="ch"><img src="../img/logo-gateway.svg" alt="Gateway Seminary" width="190" height="61"><div class="cc"><b>Gateway Asia Bible Institute</b><span>ADVANCE program · center P2</span><span>${e(T('주소·연락처', 'Address · contact'))} [확인]</span></div></div><div class="stripe"></div>
<div class="cb"><div class="ct"><small>${e(ko)}</small><h3>${en}</h3></div>
<p class="lead">${tr ? 'This transcript records the academic work of' : 'This is to certify that'}</p><div class="nm">${who}</div>
<p class="lead">${tr ? '' : `${status} the ADVANCE program of Gateway Seminary${d.program ? ' (' + e(d.program) + ')' : ''}, offered through Gateway Asia Bible Institute.`}</p>
<div class="cg">${row('Student ID', '학번', e(d.id))}${row('Status', '학적', e(d.statusEn) + ' · ' + e(d.statusKo))}${row('Admitted', '입학일', e(d.admitted || '–'))}${row('Program', '과정', e(d.program || '–'))}${d.cohort ? row('Cohort', '기수', e(d.cohort)) : ''}</div>
${tr ? '' : `<p class="req">This certificate is issued at the request of the student. Its authenticity can be confirmed with the Academic Office [확인].<br><span>본 증명서는 본인의 요청에 따라 발급되었으며, 진위는 학사 행정실에 확인할 수 있습니다.</span></p>`}${tr ? `<table class="ctbl"><thead><tr><th>Code</th><th>Course · 과목</th><th>Credits</th><th>Grade</th></tr></thead><tbody>${rows.length ? rows.map(r => `<tr><td>${e(r.code)}</td><td>${e(r.title)}</td><td>${e(r.credits)}</td><td>${e(r.letter)}</td></tr>`).join('') : `<tr><td colspan="4" class="none">No finalised grades yet</td></tr>`}</tbody></table>${all.length > rows.length ? `<div class="more">+ ${all.length - rows.length} more courses on the full record</div>` : ''}<div class="sum"><span>Credits earned <i>이수 학점</i> <b>${e(d.credits)}</b></span><span>GPA <b>${d.gpa ? Number(d.gpa).toFixed(2) : '–'}</b></span></div>
<p class="fine">Grade scale and GPA rules are set by Gateway [확인].</p>` : ''}</div>
<div class="cf"><div class="sg"><div class="ln"></div><span>Authorized signatory · 서명자 [확인]</span></div><div class="seal"><span>SEAL<br>직인 [확인]</span></div><div class="is"><span>Issued · 발급일</span><b>${e(d.issued)}</b><span>No. ${e(d.serial)}</span></div></div>
<div class="note">${e(T('센터 사본 · 디자인 제안 — Gateway Seminary 공식 문서 아님', 'Center copy · design proposal — not an official Gateway Seminary document'))}</div></div>`;
  },
  // Show the page at its true size when there is room, otherwise scale it down to fit (never changes what prints).
  fit(root) { const c = (root || document).querySelector('#cert'); if (!c) return; const box = c.parentElement, w = box.clientWidth - 26; c.style.zoom = Math.min(1, w / 816) },
  preview(d, extra) { P.modal(mdHead(T('문서 미리보기', 'Document preview')) + `<div class="certbox">${CERT.html(d)}</div><div class="row" style="margin-top:16px;gap:10px;flex-wrap:wrap"><button class="btn dk" onclick="print()">${T('PDF로 인쇄/저장 (Letter)', 'Print / save as PDF (Letter)')}</button>${extra || ''}</div><p class="xs mute" style="margin-top:8px">${T('인쇄 창에서 용지는 Letter, 여백은 ‘없음’, ‘배경 그래픽’ 켜기를 선택하세요.', 'In the print dialog choose Letter, margins None, and turn on Background graphics.')}</p>`, { wide: true }); requestAnimationFrame(() => CERT.fit()) }
};
addEventListener('resize', () => CERT.fit());
