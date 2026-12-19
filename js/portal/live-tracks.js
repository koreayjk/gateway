// Student "My semester plan" card on the real database (migration 20270119000000_tracks.sql).
// The office sets which courses each track takes in semesters 1-4; the track comes from the student's cohort.
// Shown under Grades & record, with each course marked done, in progress or upcoming.
(() => {
  const SV = P.V.student, sb = () => P.sb, live = () => P.me && P.me.live;
  const must = r => { if (r.error) throw r.error; return r.data };
  const soft = q => Promise.resolve().then(() => q).then(x => x.error ? { data: [] } : x, () => ({ data: [] }));
  const ct = c => !c ? '?' : P.lang === 'ko' ? (c.title_ko || c.title) : c.title;
  const prev = SV.grades;
  SV.grades = a => { const v = prev(a); if (!live()) return v;
    return { ...v, html: v.html + '<div id="tp"></div>', after: async () => { if (v.after) await v.after(); const el = $('#tp'); if (!el) return;
      try {
        const rec = must(await sb().from('student_records').select('cohort_id').eq('student_id', P.me.uid))[0];
        if (!rec || !rec.cohort_id) return;
        const coh = must(await sb().from('cohorts').select('track_id').eq('id', rec.cohort_id))[0];
        if (!coh || !coh.track_id) return;
        const [tr, pl, cc, en, of] = await Promise.all([sb().from('tracks').select('*').eq('id', coh.track_id), sb().from('track_plan').select('*').eq('track_id', coh.track_id).order('semester_no').order('position'), sb().from('courses').select('*'),
          soft(sb().from('enrollments').select('offering_id, status, final_letter')), soft(sb().from('offerings').select('id, course_id'))]);
        const t = must(tr)[0], plan = must(pl); if (!t || !plan.length) return;
        const cm = Object.fromEntries(must(cc).map(c => [c.id, c])), om = Object.fromEntries((of.data || []).map(o => [o.id, o.course_id]));
        const st = {}; for (const e of en.data || []) { const cid = om[e.offering_id]; if (!cid) continue; if (e.final_letter && e.status !== 'withdrawn') st[cid] = 'done'; else if (e.status === 'enrolled' && st[cid] !== 'done') st[cid] = 'now' }
        const chip = cid => st[cid] === 'done' ? `<span class="chip ok">${T('이수', 'Completed')}</span>` : st[cid] === 'now' ? `<span class="chip">${T('수강 중', 'In progress')}</span>` : `<span class="chip">${T('예정', 'Upcoming')}</span>`;
        const nm = P.lang === 'ko' ? (t.name_ko || t.name) : t.name;
        el.innerHTML = `<div class="card" style="margin-top:14px"><h2>${T('학기별 수강 계획', 'Semester plan')} <small>${esc(nm)}</small></h2><p class="mute sm" style="margin:0 0 10px">${T('행정실이 정한 학기별 과목입니다. 학기당 ' + t.courses_per_term + '과목, 총 ' + t.semesters + '학기.', 'Courses set by the office: ' + t.courses_per_term + ' per semester, ' + t.semesters + ' semesters in all.')}</p><div class="list">${Array.from({ length: t.semesters }, (_, i) => { const rows = plan.filter(p => p.semester_no === i + 1);
          return `<div><div class="gr"><b>${T((i + 1) + '학기', 'Semester ' + (i + 1))}</b><div style="flex:1">${rows.map(p => `<div class="row sp" style="gap:8px"><span>${esc(cm[p.course_id] ? cm[p.course_id].code + ' · ' + ct(cm[p.course_id]) : '?')}</span>${chip(p.course_id)}</div>`).join('') || `<span class="mute sm">${T('미정', 'Not set yet')}</span>`}</div></div></div>` }).join('')}</div></div>`;
      } catch (e) { /* migration not applied yet: show nothing */ }
    } } };
})();
