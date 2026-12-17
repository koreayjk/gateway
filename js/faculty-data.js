// Faculty shown on /faculty/. Add one object per person ONLY after Gateway confirms the name, title and wording [확인].
// photo: path under img/ ; soon: true shows an "Upcoming" tag (teaching is planned, not yet confirmed).
// Detail popup fields (all optional, shown only when filled): eduKo/eduEn = array of degrees, bioKo/bioEn, areaKo/areaEn.
// Bios and lecture areas are left out until Gateway supplies real text (the draft cards only had template wording).
const FACULTY = [
  { ko: '한주영', titleKo: '강사', titleEn: 'Instructor', photo: 'img/faculty/han-juyoung.jpg', soon: true },
  { ko: '조지혁', titleKo: '강사', titleEn: 'Instructor', photo: 'img/faculty/jo-jihyuk.jpg', soon: true },
  { ko: 'Stephen Kim', en: 'Stephen Kim', titleKo: '강사', titleEn: 'Instructor' },
  { ko: '현정애', titleKo: '강사', titleEn: 'Instructor', areaKo: '조직신학', areaEn: 'Systematic Theology', photo: 'img/faculty/hyun-jeongae.jpg' },
  { ko: '장두진', titleKo: '강사', titleEn: 'Instructor', photo: 'img/faculty/jang-dujin.jpg', soon: true },
  { ko: '조재영', titleKo: '강사', titleEn: 'Instructor', photo: 'img/faculty/jo-jaeyoung.jpg', soon: true },
  { ko: '박성훈', titleKo: '강사', titleEn: 'Instructor', photo: 'img/faculty/park-seonghun.jpg' }
];
