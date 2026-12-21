/**
 * 다이어리 생성기 — 대장 주문 1건 → 5권 PDF.
 *
 * 지금 연결된 것: 입력 검증 → 만세력 4기둥(사이트와 같은 buildMyeongsikFromBirth).
 * 아직 자리만 있는 것(HANDOFF.md 2~4단계):
 *   - 용신 → profile 자동 생성(3단계) → sajucal.rateYear 로 날짜 점수·등급
 *   - LLM 작가(4단계) → content.json
 *   - 연간판·분기판 HTML 렌더 + Chromium PDF + 자동 검사(2단계: 쪽수 4의 배수·넘침 표식·금지어)
 * 엔진이 준비되면 아래 TODO 자리에 붙이고 ENGINE_READY 를 true 로 바꾼다.
 */
import { buildMyeongsikFromBirth, type MyeongsikParams } from '../../src/lib/buildMyeongsik.ts';
import { isValidBirthDate } from '../../src/utils/birthDate.ts';
import { EngineNotReadyError, type DiaryJob, type GeneratedFiles } from './batchCore.ts';
import { FORTUNE_PRODUCTS, type FortuneKind } from '../../src/lib/diary/products.ts';

/**
 * 상품별 엔진 준비 여부.
 * - PDF(다이어리): HANDOFF.md 2~4단계 — 렌더·profile·LLM 작가.
 * - CAL(운세 캘린더, 9절): reference/calendar_engine/ (annual-saju-calendar 스킬 사본)의 sajucal.py + render.py
 *   (profile.json + content.json → A4 가로 14쪽). 다이어리와 같은 profile 을 쓰고, writer 프롬프트에 스킬 SKILL.md
 *   4단계 문장 원칙을 넣는다. 품질 검사는 render --check 누락 0건 + 정확히 14쪽(batchCore.qualityIssues).
 *   ⚠️ 엔진 사본이 아직 저장소에 없다.
 */
export const ENGINE_READY: Record<FortuneKind, boolean> = { PDF: false, CAL: false };

/** 대장 값 → 명식. 입력이 깨져 있으면 사람이 알아볼 수 있는 오류(실패횟수로 셈). */
export function myeongsikFromJob(job: DiaryJob): MyeongsikParams {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(job.birthDate);
  if (!m) throw new Error(`생년월일 형식 오류(${job.birthDate || '빈 값'})`);
  const calendarType = job.calendar === '양력' ? 'solar' : job.calendar === '음력' ? 'lunar' : job.calendar === '음력(윤달)' ? 'leap' : null;
  if (!calendarType) throw new Error(`양력음력 값 오류(${job.calendar || '빈 값'})`);
  if (!isValidBirthDate(Number(m[1]), Number(m[2]), Number(m[3]), calendarType)) throw new Error('존재하지 않는 날짜');
  if (job.gender !== '남' && job.gender !== '여') throw new Error(`성별 값 오류(${job.gender || '빈 값'})`);
  const unknownTime = job.birthTime === '모름';
  if (!unknownTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(job.birthTime)) throw new Error(`태어난시각 형식 오류(${job.birthTime || '빈 값'})`);
  return buildMyeongsikFromBirth({
    dateStr: job.birthDate,
    timeStr: unknownTime ? '12:00' : job.birthTime,
    isLunar: calendarType !== 'solar',
    isLeap: calendarType === 'leap',
    gender: job.gender === '남' ? 'M' : 'F',
    unknownTime,
  });
}

/**
 * 한 사람의 상품들 생성 — 명식·profile(용신 가중치)은 한 번만 계산하고 상품별 결과물을 만든다(9절).
 * 입력이 깨져 있으면 일반 오류(실패로 셈), 엔진이 준비 전이면 EngineNotReadyError(실패로 세지 않음).
 */
export async function generateFortune(person: DiaryJob, kinds: FortuneKind[]): Promise<Partial<Record<FortuneKind, GeneratedFiles>>> {
  const myeongsik = myeongsikFromJob(person);
  const notReady = kinds.filter((k) => !ENGINE_READY[k]);
  if (notReady.length) {
    throw new EngineNotReadyError(
      `${notReady.map((k) => FORTUNE_PRODUCTS[k].noun).join('·')} PDF 엔진 준비 전(명식 ${myeongsik.pillars.day}일주 확인됨)`,
    );
  }
  // TODO(엔진 연결): profile = 용신 → 가중치(한 번) → 상품별 content(LLM) → 렌더 → { files, issues }
  throw new EngineNotReadyError();
}

/** @deprecated 다이어리만 — generateFortune(job, ['PDF']) */
export async function generateDiary(job: DiaryJob): Promise<GeneratedFiles> {
  const out = await generateFortune(job, ['PDF']);
  return out.PDF ?? { files: {}, issues: ['생성 결과 없음'] };
}
