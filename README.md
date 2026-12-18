# Gateway Asia · ADVANCE

Gateway Asia Bible Institute, Gateway Seminary의 ADVANCE 프로그램 — 공개 홈페이지 + 통합 학사·강의 포털(학생·교수·행정실).
**디자인 제안 단계**입니다(`noindex`, 상단 배너). 게이트웨이 이름·로고는 본교 승인 후 사용합니다.

## 구조
| 경로 | 내용 |
|---|---|
| `index.html`, `about/`, `programs/`, `admissions/`, `contact/` | 공개 사이트 (한/영, `<k>`/`<e>` 태그로 양국어) |
| `portal/` + `js/portal/*.js` | 포털 **데모 모드**(가짜 데이터, 브라우저 localStorage). 로그인 화면에서 역할 선택 |
| `css/` | `base.css`(토큰·공통), `site.css`(공개), `portal.css`(포털) — 강조색은 `base.css`의 `--acc` 한 곳 |
| `supabase/` | 코너스톤에서 가져온 참고용(2단계에서 새 프로젝트용으로 재작성) |
| `reference/cornerstone/` | 코너스톤 원본 코드 (로그인·초대·입학·증명서 등 재사용 참고) |
| `docs/`, `CLAUDE.md` | 기능명세·데이터모델·진행계획·확인할 질문 |

## 영상
**Vimeo**로 확정. 강의는 Vimeo ID만 저장하고 포털 안에서 Player SDK로 재생·시청률(90% 이상 = 출석)을 기록합니다.
Vimeo에서 *Hide from Vimeo.com* + 우리 도메인만 임베드 허용으로 설정하세요.

## 실행·테스트
```bash
python3 -m http.server 4173   # http://localhost:4173/
npm install && npx playwright test
```
