// Phase 9a — learning alerts on the real database (office only). The office types the thresholds: Gateway's policy is not decided [확인].
(() => {
  const AV = P.V.admin, sb = () => P.sb, live = () => P.me && P.me.live, prev = AV.attendance;
  const by = (rows, k = 'id') => Object.fromEntries((rows || []).map(x => [x[k], x]));
  const must = r => { if (r.error) throw r.error; return r.data };
  const RS = { overdue: ['과제 미제출', 'Overdue work', 'bad'], inactive: ['학습 활동 없음', 'No activity', 'warn'] };
  const pname = p => !p ? '–' : P.lang === 'ko' ? (p.full_name_ko || p.full_name) : p.full_name;
  AV.attendance = a => live() ? ({ title: T('학습 경고 (실제)', 'Learning alerts (live)'), html: `<div class="card"><h2>${T('기준 입력', 'Thresholds')}</h2><form class="row" data-submit="alRun" style="gap:8px;flex-wrap:wrap;align-items:end"><label class="fl">${T('활동 없는 일수 이상', 'Days without activity ≥')}<input class="in" name="days" type="number" min="1" max="365" required></label><label class="fl">${T('미제출 과제 수 이상', 'Overdue assignments ≥')}<input class="in" name="min" type="number" min="1" max="50" required></label><button class="btn xs dk">${T('조회', 'Check')}</button></form><p class="xs mute" style="margin-top:8px">${T('기준은 학교 정책 [확인] — 기본값이 없어 직접 입력합니다. 시작한 지 오래된 과목의 공개된 과제·레슨만 계산합니다.', 'Thresholds follow school policy [confirm]; there are no defaults. Only published assignments and opened modules count.')}</p></div><div id="al" style="margin-top:14px"></div>`, after: () => {} }) : prev(a);
  P.ACT.alRun = async f => {
    const d = new FormData(f), el = $('#al'); el.innerHTML = `<div class="empty">…</div>`;
    try {
      const rows = must(await sb().rpc('learning_alerts', { p_inactive_days: +d.get('days'), p_overdue_min: +d.get('min') }));
      const [pp, oo, cc] = (await Promise.all([sb().from('profiles').select('id, full_name, full_name_ko'), sb().from('offerings').select('id, course_id'), sb().from('courses').select('id, code, title, title_ko')])).map(r => must(r));
      const P_ = by(pp), O = by(oo), C = by(cc);
      el.innerHTML = `<div class="card"><h2>${T('경고 대상', 'Flagged')} <small>${rows.length}</small></h2><div class="list">${rows.map(r => { const c = C[(O[r.offering_id] || {}).course_id]; return `<div><div class="gr"><b>${esc(pname(P_[r.student_id]))}</b> · ${esc(c ? c.code : '?')}<div class="xs mute">${T('미제출', 'Overdue')} ${r.overdue} · ${T('레슨', 'Lessons')} ${r.lessons_done}/${r.lessons_total} · ${r.last_activity ? esc(fdt(r.last_activity)) : T('활동 기록 없음', 'no activity yet')}</div></div>${r.reasons.map(k => `<span class="chip ${RS[k][2]}">${T(RS[k][0], RS[k][1])}</span>`).join(' ')}</div>` }).join('') || `<div class="empty">${T('해당 학생이 없습니다', 'Nobody matches')}</div>`}</div></div>`;
    } catch (e) { el.innerHTML = `<div class="callout">${T('불러오지 못했습니다. 마이그레이션(20270109000000_learning_alerts.sql)이 적용됐는지 확인하세요.', 'Could not load. Check that migration 20270109000000_learning_alerts.sql has been applied.')}<div class="xs mute">${esc(e.message || '')}</div></div>` }
  };
})();
