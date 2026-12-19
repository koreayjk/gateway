// ADVANCE program catalog data, transcribed from the Gateway Seminary Academic Catalog excerpt (ADVANCE programs, pp. 187-208).
// Single source for the seed migration and the public Programs page — run `node tools/build-catalog.mjs` after editing.
// Entry forms in `need`:  'CLS1114'  = required course;   ['CLL1211','CLL1212'] = choose one (alternates).
// `open`: 'any' = no listed courses, any passed courses count;  'rest' = the listed core plus any other catalog course.
export const COURSES = {
  CLS1114: 'Old Testament Survey', CLS1314: 'New Testament Survey', CLL1211: 'Christian Theology I', CLL1212: 'Christian Theology II',
  CLL1113: 'Baptist Heritage and Practice', CLS2100: 'Exegesis in the Old Testament', CLS2300: 'Exegesis in the New Testament',
  CLL1111: 'Survey of Christian History', CLL2132: 'History of the Bible', CLE1310: 'Ministry Leadership and Administration',
  CLE2117: 'Conflict Management in Ministry', CLP3440: 'Effective Communication', CLP2131: 'Ministry of Supervision',
  CLS1411: 'Introduction to Biblical Greek I', CLS1412: 'Introduction to Biblical Greek II', CLS2400: 'Biblical Greek Exegesis',
  CLE2371: 'Making Disciples', CLS1211: 'Introduction to Biblical Hebrew I', CLS1212: 'Introduction to Biblical Hebrew II',
  CLS2200: 'Biblical Hebrew Exegesis', CLS1210: 'Survey of Biblical Hebrew', CLS1410: 'Survey of Biblical Greek',
  CLS2513: 'Biblical Languages: Methods & Applications', CLP2554: 'Introduction to Chaplaincy', CLP2511: 'Ministering in Crisis Situations',
  CLP2514: 'Addiction Ministry', CLE2613: 'Ministry to Children', CLE2611: 'Introduction to Early Childhood Education',
  CLE1112: 'Lifespan Development', CLE1412: 'Educational Ministry of the Church', CLE1411: 'Principles of Church Growth',
  CLI1313: 'Introduction to Church Planting', CLI2352: 'Developing a Church Plant', CLP1411: 'Introduction to Preaching',
  CLP1111: 'Foundations of Ministry', CLI1311: 'Basic Evangelism', CLI2324: 'Working with Small Groups',
  CLE1113: 'Principles and Approaches to Bible Teaching', CLI1211: 'Introduction to Missions', CLI1351: 'Missions, Evangelism & Church Planting',
  CLI2264: 'Reaching Unreached People Groups', CLE2319: 'Leading and Equipping Teams/Volunteers', CLM1911: 'Introduction to Church Music',
  CLP1611: 'Introduction to Worship', CLP1916: 'Christian Worship', CLP1511: 'Pastoral Ministry', CLE2412: 'Church Administration and Growth',
  CLP1512: 'Introduction to Christian Counseling', CLP2532: 'Marriage and Family Counseling', CLP1514: 'Basics of Counseling',
  CLL1310: 'Christian Philosophy', CLL1411: 'Christian Ethics', CLL3415: 'Christian Apologetics', CLL1312: 'Philosophical Theology',
  CLP2421: 'Planned Pulpit Leadership', CLE1211: 'Public Speaking for Christian Educators', CLS2521: 'How to Understand the Bible/Hermeneutics',
  CLP2000: "Women's Ministry", CLP2002: 'Contemporary Issues for Women in Ministry', CLE1313: "Women's Ministry Leadership",
  CLI2732: 'Reaching Youth', CLE2733: 'Teaching Youth', CLE2734: 'Leading Youth',
};
const MD = ['CLE2371', 'CLL2132'];
export const PROGRAMS = [
  // ---- diplomas
  { code: 'CMD-A', name: 'Christian Ministry Diploma', level: 'diploma', credits: 24, need: ['CLS1114', 'CLS1314', ['CLL1211', 'CLL1212'], 'CLL1113'], open: 'rest', note: 'Plus 12 hours of Christian studies electives. Which courses count as electives is [confirm].' },
  { code: 'MED-A', name: 'Ministry Essentials Diploma', level: 'diploma', credits: 24, need: [], open: 'any', note: 'Any 24 hours of electives. A course cannot count twice toward programs of the same level.' },
  { code: 'CML-A', name: 'Christian Ministry Leadership Diploma', level: 'leadership_diploma', credits: 48, need: ['CLS2100', 'CLS2300', ['CLL1211', 'CLL1212'], ['CLL1111', 'CLL2132'], 'CLE1310', 'CLE2117', 'CLP3440', 'CLP2131'], open: 'rest', note: 'Leadership courses are required for every 48-hour Leadership Diploma. The remaining hours are other catalog courses. [confirm]' },
  // ---- certificates
  { code: 'CMC-A', name: 'Christian Ministry Certificate', level: 'certificate', credits: 12, need: [], open: 'any', note: 'Any 12 hours of electives.' },
  { code: 'ICS-A', name: 'Introduction to Christian Studies Certificate', level: 'certificate', credits: 12, need: ['CLS1114', 'CLS1314', ['CLL1211', 'CLL1212'], 'CLL1113'] },
  { code: 'NCS-A', name: 'Intermediate Christian Studies Certificate', level: 'certificate', credits: 12, need: ['CLS2100', 'CLS2300', ['CLL1211', 'CLL1212'], ['CLL1111', 'CLL2132']] },
  { code: 'BGC-A', name: 'Biblical Greek Certificate', level: 'certificate', credits: 12, need: ['CLS1411', 'CLS1412', 'CLS2400', MD], note: 'The first three courses are taken in sequence.' },
  { code: 'BHC-A', name: 'Biblical Hebrew Certificate', level: 'certificate', credits: 12, need: ['CLS1211', 'CLS1212', 'CLS2200', MD], note: 'The first three courses are taken in sequence.' },
  { code: 'BLC-A', name: 'Biblical Languages Certificate', level: 'certificate', credits: 12, need: ['CLS1210', 'CLS1410', 'CLS2513', MD] },
  { code: 'CHC-A', name: 'Chaplaincy Certificate', level: 'certificate', credits: 12, need: ['CLP2554', 'CLP2511', 'CLP2514', 'CLE2371'] },
  { code: 'CDC-A', name: "Children's Ministry Certificate", level: 'certificate', credits: 12, need: ['CLE2613', 'CLE2611', 'CLE1112', 'CLE2371'] },
  { code: 'CEC-A', name: 'Church Education Certificate', level: 'certificate', credits: 12, need: ['CLE1412', 'CLE1112', 'CLE1411', 'CLE2371'] },
  { code: 'CPC-A', name: 'Church Planting Certificate', level: 'certificate', credits: 12, need: ['CLI1313', 'CLI2352', 'CLP1411', 'CLE2371'] },
  { code: 'DSC-A', name: 'Discipleship Certificate', level: 'certificate', credits: 12, need: ['CLP1111', 'CLI1311', 'CLI2324', 'CLE2371'] },
  { code: 'OMC-A', name: 'IMB On Mission Certificate', level: 'certificate', credits: 12, need: ['CLS1114', 'CLS1314', ['CLL1211', 'CLL1212'], ['CLE1113', 'CLE2371', 'CLI1211', 'CLI1351', 'CLI2264']], note: 'Meets the minimum coursework for spouse appointment with the International Mission Board, SBC. The last line is a general ministry elective; the catalog lists these as examples. [confirm]' },
  { code: 'LMC-A', name: 'Leadership in Ministry Certificate', level: 'certificate', credits: 12, need: ['CLE1310', 'CLE2117', 'CLP3440', 'CLP2131'] },
  { code: 'MEC-A', name: 'Ministry Essentials Certificate', level: 'certificate', credits: 12, need: [], open: 'any', note: 'Any 12 hours of electives.' },
  { code: 'MSC-A', name: 'Mission Studies Certificate', level: 'certificate', credits: 12, need: ['CLI1211', 'CLE2319', ['CLI1351', 'CLI2264'], 'CLE2371'], note: 'The catalog prints this table under the title "Discipleship Certificate". [confirm]' },
  { code: 'MMC-A', name: 'Music Ministry Certificate', level: 'certificate', credits: 12, need: ['CLM1911', 'CLP1611', 'CLP1916', 'CLE2371'] },
  { code: 'PMC-A', name: 'Pastoral Ministries Certificate', level: 'certificate', credits: 12, need: ['CLP1511', 'CLP1411', 'CLE2412', 'CLE2371'] },
  { code: 'PPC-A', name: 'Peer Counseling Certificate', level: 'certificate', credits: 12, need: ['CLP1512', 'CLP2532', 'CLP1514', 'CLE2371'] },
  { code: 'PAC-A', name: 'Philosophy & Apologetics Certificate', level: 'certificate', credits: 12, need: ['CLL1310', 'CLL1411', 'CLL3415', ['CLL1312', 'CLE2371']] },
  { code: 'PRC-A', name: 'Preaching Certificate', level: 'certificate', credits: 12, need: ['CLP1411', 'CLP2421', 'CLE2371'], open: 'prefix:CLP', note: 'The catalog lists a "Preaching Elective" under the same code CLP2421. Until Gateway clarifies, any CLP course counts as the elective. [confirm]' },
  { code: 'TTC-A', name: 'Transformational Teaching Certificate', level: 'certificate', credits: 12, need: ['CLE1113', 'CLS2521', ['CLE1412', 'CLE1211'], 'CLE2371'] },
  { code: 'WMC-A', name: "Women's Ministry Certificate", level: 'certificate', credits: 12, need: ['CLP2000', 'CLP2002', 'CLE1313', 'CLE2371'] },
  { code: 'YMC-A', name: 'Youth Ministry Certificate', level: 'certificate', credits: 12, need: ['CLI2732', 'CLE2733', 'CLE2734', 'CLE2371'] },
];
