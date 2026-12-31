import type { UserData } from '../types/app';
import type { MyeongsikParams } from '../lib/buildMyeongsik';
import { KO } from '../lib/diary/sajucal';
import { toDiaryFields } from '../lib/diary/orderFields';

/** 간지 한 기둥의 한글 읽기 — '庚午' → '경오' */
const hangulReading = (gz: string) => [...gz].map((c) => KO[c] ?? c).join('');

/** 결제 직전 "이 사주가 맞나요?" 확인 — 리포트 구매와 다이어리·캘린더 구매가 함께 쓴다. */
export function BirthConfirm({ userData, myeongsik }: { userData: UserData; myeongsik: MyeongsikParams }) {
  const f = toDiaryFields(userData, '', '', '');
  const pillars: Array<[string, string | null]> = [
    ['태어난 시', myeongsik.pillars.hour],
    ['태어난 날', myeongsik.pillars.day],
    ['태어난 달', myeongsik.pillars.month],
    ['태어난 해', myeongsik.pillars.year],
  ];
  return (
    <>
      <h3 className="font-serif text-[18px] font-bold text-ink-900">이 사주가 맞나요?</h3>
      <p className="text-[14px] text-ink-700 leading-relaxed">
        {f.birthDate.replace(/-/g, '. ')}. ({f.calendar}) · 태어난 시각 {f.birthTime} · {f.gender === '남' ? '남성' : '여성'}
      </p>
      <div className="grid grid-cols-4 gap-2 text-center">
        {pillars.map(([label, gz]) => (
          <div key={label} className="rounded-xl border border-ink-300/40 px-2 py-3 space-y-1">
            <p className="text-[12px] text-ink-500">{label}</p>
            <p className="font-serif text-[18px] font-bold text-ink-900">{gz ?? '—'}</p>
            <p className="text-[12px] text-ink-500">{gz ? hangulReading(gz) : '모름'}</p>
          </div>
        ))}
      </div>
    </>
  );
}
