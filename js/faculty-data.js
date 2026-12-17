// Faculty shown on /faculty/. Add one object per person ONLY after Gateway confirms the name, title and wording [확인].
// photo: path under img/ ; soon: true shows an "Upcoming" tag (teaching is planned, not yet confirmed).
// Detail popup fields (all optional, shown only when filled): eduKo/eduEn = array of degrees, careerKo = array of career lines, bioKo/bioEn, areaKo/areaEn.
// Bios and lecture areas are left out until Gateway supplies real text (the draft cards only had template wording).
// Career lines copied from the supplied profile cards (identical on all of them; Gateway to confirm).
const CAREER = ['IM선교회 한국본부 대표', '한국다음세대살리기 운동본부 대표', '게이트웨이 교무위원회 위원장 / 교무처장'];
const FACULTY = [
  { careerKo: CAREER, ko: '한주영', titleKo: '강사', titleEn: 'Instructor', photo: 'img/faculty/han-juyoung.jpg', soon: true },
  { careerKo: CAREER, ko: '조지혁', titleKo: '강사', titleEn: 'Instructor', photo: 'img/faculty/jo-jihyuk.jpg', soon: true },
  { ko: 'Stephen Kim', en: 'Stephen Kim', titleKo: '강사', titleEn: 'Instructor' },
  { careerKo: CAREER, ko: '현정애', titleKo: '강사', titleEn: 'Instructor', areaKo: '조직신학', areaEn: 'Systematic Theology', photo: 'img/faculty/hyun-jeongae.jpg' },
  { careerKo: CAREER, ko: '장두진', titleKo: '강사', titleEn: 'Instructor', photo: 'img/faculty/jang-dujin.jpg', soon: true },
  { careerKo: CAREER, ko: '조재영', titleKo: '강사', titleEn: 'Instructor', photo: 'img/faculty/jo-jaeyoung.jpg', soon: true },
  { careerKo: CAREER, ko: '박성훈', titleKo: '강사', titleEn: 'Instructor', photo: 'img/faculty/park-seonghun.jpg' }
];
