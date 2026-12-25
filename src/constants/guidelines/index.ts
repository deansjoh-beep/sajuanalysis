/**
 * 지침 통합 barrel
 * ─────────────────────────────────────────────────────────────
 * 각 지침 파일을 단일 진입점으로 re-export합니다.
 * 지침 내용을 수정할 때는 이 파일이 아닌 각 개별 파일을 직접 수정하세요.
 *
 *   간명해석지침     → saju.ts
 *   상담지침(공통)   → consulting-common.ts
 *   상담지침(기본)   → consulting-basic.ts
 *   상담지침(고급)   → consulting-advanced.ts
 *   리포트지침(공통) → report-common.ts
 *   리포트지침(기본) → report-basic.ts
 *   리포트지침(고급) → report-advanced.ts
 *   유료 리포트 서술 3원칙 → report-writing-style.ts
 *   일년운세(2026)   → yearly-fortune-2026.ts
 *   신년운세(2027)   → yearly-fortune-2027.ts
 *   직업운 리포트    → job-career.ts
 *   연애결혼운 리포트 → love-marriage.ts
 *   골든셋 모범예시(인생네비) → golden-lifenav.ts
 *   동기·행복 섹션(인생네비) → drive-section.ts
 */
export { SAJU_GUIDELINE } from './saju';
export { CONSULTING_GUIDELINE } from './consulting-common';
export { BASIC_CONSULTING_GUIDELINE } from './consulting-basic';
export { ADVANCED_CONSULTING_GUIDELINE } from './consulting-advanced';
export { CONSULTING_SCENARIO_GUIDELINE } from './consulting-scenario';
export { REPORT_GUIDELINE } from './report-common';
export { BASIC_REPORT_GUIDELINE } from './report-basic';
export { ADVANCED_REPORT_GUIDELINE } from './report-advanced';
export { REPORT_WRITING_STYLE_GUIDELINE } from './report-writing-style';
export { YEARLY_FORTUNE_2026_GUIDELINE } from './yearly-fortune-2026';
export { YEARLY_FORTUNE_2027_GUIDELINE, YEARLY_FORTUNE_2027_FINAL_RULES } from './yearly-fortune-2027';
export { JOB_CAREER_GUIDELINE } from './job-career';
export { LOVE_MARRIAGE_GUIDELINE } from './love-marriage';
export { COMPAT_GUIDELINE } from './compat';
export { GOLDEN_LIFENAV_EXAMPLE } from './golden-lifenav';
export { DRIVE_SECTION_GUIDELINE } from './drive-section';
