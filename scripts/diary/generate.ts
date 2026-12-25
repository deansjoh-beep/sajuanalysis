/**
 * 운세 PDF 생성기 — 대장 상품별 결과물(OWNER 2026-12-25): PDF = 신년운세 + 다이어리 5권 + 운세 캘린더, DRY = 다이어리 5권, CAL = 운세 캘린더.
 *
 * 지금 연결된 것: 입력 검증 → 만세력 4기둥(사이트와 같은 buildMyeongsikFromBirth).
 * 준비된 것: 용신 → profile → 날짜 등급·대운 교체일(engine/plan.ts planDiary, 3단계),
 *   연간판·분기판 렌더(engine/ — 원본 파이썬과 HTML 동일, 골든) + 크롬 PDF + 넘침·글꼴 검사
 *   → engine/index.ts renderDiaryBooks(input).
 *   LLM 작가(writer/, 4단계) → content.json — 이름은 표지에만 쓰고 작가 모델에는 보내지 않는다.
 * 다이어리(PDF)는 시험 생성 3건·사람 표본 점검을 마쳐 ENGINE_READY.PDF = true (2026-12-21).
 * 운세 캘린더(CAL)도 시험 3건(14쪽·넘침 0)·PDF 점검을 마쳐 ENGINE_READY.CAL = true (2026-12-21).
 */
import { buildMyeongsikFromBirth, type MyeongsikParams } from '../../src/lib/buildMyeongsik.ts';
import { isValidBirthDate } from '../../src/utils/birthDate.ts';
import { EngineNotReadyError, type DiaryJob, type GeneratedFiles } from './batchCore.ts';
import { FORTUNE_PRODUCTS, type FortuneKind } from '../../src/lib/diary/products.ts';
import { planDiary, type DiaryPlan } from './engine/plan.ts';
import { renderCalendar, renderDiaryBooks } from './engine/index.ts';
import { writeContent, type Llm } from './writer/index.ts';
import type { CalendarInput, DiaryContent } from './engine/index.ts';
import { anthropicWriter } from './writer/anthropic.ts';
import { anthropicReportLlm, renderYearlyReport, type ReportLlm } from './yearlyReport.ts';
import type { BirthFormInput } from '../../src/lib/runReportGeneration.ts';

/** 다이어리·캘린더 대상 해 — 상품 이름(diary2027·calendar2027)과 같다 */
export const FORTUNE_YEAR = 2027;

/** 대장 값 → 계산 부분(명식·profile·날짜 등급·대운). myeongsikFromJob 으로 검증한 뒤에 부른다. */
export function planFromJob(job: DiaryJob, year = FORTUNE_YEAR): DiaryPlan {
  return planDiary(
    { birthDate: job.birthDate, calendar: job.calendar as DiaryPlan['birth']['calendar'], birthTime: job.birthTime, gender: job.gender as '남' | '여' },
    year,
  );
}

/**
 * 상품별 엔진 준비 여부.
 * - PDF(신년운세+다이어리+캘린더)·DRY(다이어리만): HANDOFF.md 2~4단계 — 렌더·profile·LLM 작가.
 * - CAL(운세 캘린더, 9절): engine/calendar.ts — annual-saju-calendar 스킬 render.py 이식(A4 가로 14쪽).
 *   다이어리와 같은 profile·날짜 등급·작가 글(DiaryContent)을 쓴다 — 두 상품을 함께 사면 글은 한 번만 쓴다.
 *   품질 검사는 해설 누락 0건 + 넘침 0건 + 정확히 14쪽(batchCore.qualityIssues).
 */
export const ENGINE_READY: Record<FortuneKind, boolean> = { PDF: true, DRY: true, CAL: true };

/** 대장 값 → 생년월일 입력값. 입력이 깨져 있으면 사람이 알아볼 수 있는 오류(실패횟수로 셈). */
export function birthFromJob(job: DiaryJob): BirthFormInput {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(job.birthDate);
  if (!m) throw new Error(`생년월일 형식 오류(${job.birthDate || '빈 값'})`);
  const calendarType = job.calendar === '양력' ? 'solar' : job.calendar === '음력' ? 'lunar' : job.calendar === '음력(윤달)' ? 'leap' : null;
  if (!calendarType) throw new Error(`양력음력 값 오류(${job.calendar || '빈 값'})`);
  if (!isValidBirthDate(Number(m[1]), Number(m[2]), Number(m[3]), calendarType)) throw new Error('존재하지 않는 날짜');
  if (job.gender !== '남' && job.gender !== '여') throw new Error(`성별 값 오류(${job.gender || '빈 값'})`);
  const unknownTime = job.birthTime === '모름';
  if (!unknownTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(job.birthTime)) throw new Error(`태어난시각 형식 오류(${job.birthTime || '빈 값'})`);
  return {
    dateStr: job.birthDate,
    timeStr: unknownTime ? '12:00' : job.birthTime,
    isLunar: calendarType !== 'solar',
    isLeap: calendarType === 'leap',
    gender: job.gender === '남' ? 'M' : 'F',
    unknownTime,
  };
}

/** 대장 값 → 명식 */
export const myeongsikFromJob = (job: DiaryJob): MyeongsikParams => buildMyeongsikFromBirth(birthFromJob(job));

/**
 * 한 사람의 상품들 생성 — 명식·profile(용신 가중치)은 한 번만 계산하고 상품별 결과물을 만든다(9절).
 * 입력이 깨져 있으면 일반 오류(실패로 셈), 엔진이 준비 전이면 EngineNotReadyError(실패로 세지 않음).
 */
export async function generateFortune(person: DiaryJob, kinds: FortuneKind[], opts: { llm?: Llm; reportLlm?: ReportLlm } = {}): Promise<Partial<Record<FortuneKind, GeneratedFiles>>> {
  const myeongsik = myeongsikFromJob(person);
  // 한 사람당 한 번 — 다이어리와 캘린더가 같은 profile 을 쓴다(9절). 계산 오류는 엔진 준비와 무관하게 여기서 드러난다.
  const plan = planFromJob(person);
  const notReady = kinds.filter((k) => !ENGINE_READY[k]);
  if (notReady.length) {
    throw new EngineNotReadyError(
      `${notReady.map((k) => FORTUNE_PRODUCTS[k].noun).join('·')} PDF 엔진 준비 전(명식 ${myeongsik.pillars.day}일주 확인됨)`,
    );
  }
  const out: Partial<Record<FortuneKind, GeneratedFiles>> = {};
  // 글은 한 번만 쓴다 — 다이어리와 캘린더가 같은 content 를 쓴다. 글 검사에 남은 문제는 두 상품 모두의 issues 가 된다.
  // 신년운세는 다른 글이라 동시에 쓴다. 실패해도 함께 산 캘린더 주문은 나가도록 종합 묶음의 문제로만 남긴다.
  const [w, yearly] = await Promise.all([
    writeContent(plan, FORTUNE_YEAR, { name: person.name }, opts.llm ?? anthropicWriter()),
    kinds.includes('PDF')
      ? renderYearlyReport(birthFromJob(person), person.code, opts.reportLlm ?? anthropicReportLlm()).catch((e: unknown) => ({
          pdf: undefined,
          issues: [`신년운세 생성 실패: ${e instanceof Error ? e.message : String(e)}`],
        }))
      : null,
  ]);
  // 캘린더는 종합 묶음에도, 단품·신년운세 포함분에도 같은 파일이 들어간다
  const cal = kinds.includes('PDF') || kinds.includes('CAL') ? await renderCalendar(calendarInput(plan, w.content)) : null;
  if (kinds.includes('PDF') || kinds.includes('DRY')) {
    const r = await renderDiaryBooks(diaryInput(plan, w.content));
    const issues = [...w.issues, ...r.issues];
    if (kinds.includes('PDF')) out.PDF = { files: { ...(yearly?.pdf ? { yearly: yearly.pdf } : {}), ...r.files, ...cal?.files }, issues: [...(yearly?.issues ?? []), ...issues, ...(cal?.issues ?? [])] };
    if (kinds.includes('DRY')) out.DRY = { files: r.files, issues };
  }
  if (cal && kinds.includes('CAL')) out.CAL = { files: cal.files, issues: [...w.issues, ...cal.issues] };
  return out;
}

function diaryInput(plan: DiaryPlan, content: DiaryContent, year = FORTUNE_YEAR) {
  return { year, content, days: plan.days, natal: plan.natal, birth: plan.birth, daeunChange: plan.daeunChange, daeun: plan.daeun };
}

export function calendarInput(plan: DiaryPlan, content: DiaryContent, year = FORTUNE_YEAR): CalendarInput {
  return { year, content, days: plan.days, natal: plan.natal, birth: plan.birth, daeunList: plan.profile.daeun, jeolOverride: plan.profile.jeol_override };
}

/** 다이어리 5권 — 작가 글(검사 포함) → 렌더·PDF(넘침·글꼴 검사). 글 검사에 남은 문제도 issues 로 넘겨 실패 처리한다. */
export async function diaryBooks(person: Pick<DiaryJob, 'name'>, plan: DiaryPlan, llm: Llm, year = FORTUNE_YEAR): Promise<GeneratedFiles> {
  const w = await writeContent(plan, year, { name: person.name }, llm);
  const r = await renderDiaryBooks(diaryInput(plan, w.content, year));
  return { files: r.files, issues: [...w.issues, ...r.issues] };
}

/** @deprecated 다이어리만 — generateFortune(job, ['PDF']) */
export async function generateDiary(job: DiaryJob): Promise<GeneratedFiles> {
  const out = await generateFortune(job, ['PDF']);
  return out.PDF ?? { files: {}, issues: ['생성 결과 없음'] };
}
