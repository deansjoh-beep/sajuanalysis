import type { ReactNode } from 'react';
import { BirthInputFields, type BirthDraft } from './BirthInputFields';
import { COMPAT_RELATIONSHIPS, type CompatRelationship } from '../lib/analysis/compat';

/** 궁합 리포트의 상대 입력값. 이름은 받지 않는다. */
export interface CompatPartnerForm {
  relationship: CompatRelationship | null;
  birth: BirthDraft;
}

/**
 * 상대 입력 칸 — 구매 화면·선물 등록·다시 만들기가 함께 쓴다.
 * 상대의 생년월일은 리포트를 만드는 동안에만 쓰고 저장하지 않는다.
 */
export function CompatInputFields({
  value,
  onChange,
  currentSeoulYear,
  told,
}: {
  value: CompatPartnerForm;
  onChange: (v: CompatPartnerForm) => void;
  currentSeoulYear: number;
  /** 상대의 생일을 이미 받았으면 입력 칸 대신 보여 줄 것 */
  told?: ReactNode;
}) {
  return (
    <div className="space-y-5">
      <fieldset className="space-y-2">
        <legend className="text-[14px] font-bold text-ink-900">두 분은 어떤 사이인가요?</legend>
        <div className="grid grid-cols-2 gap-2">
          {COMPAT_RELATIONSHIPS.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={value.relationship === r}
              onClick={() => onChange({ ...value, relationship: r })}
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-[14px] ${
                value.relationship === r ? 'border-[#432a18] bg-[#432a18] text-paper-50 font-bold' : 'border-ink-300/40 text-ink-700'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="space-y-2 border-t border-ink-300/20 pt-4">
        <legend className="sr-only">상대의 생년월일시</legend>
        <p className="text-[14px] font-bold text-ink-900" aria-hidden="true">상대의 생년월일시</p>
        <p className="text-[12px] text-ink-500 leading-relaxed">
          상대에게 알리고 허락을 받은 정보만 입력해 주세요. 리포트를 만드는 데만 쓰고 저장하지 않습니다.
          {!told && ' 태어난 시간을 모르면 ‘생시를 몰라요’를 선택하시면 됩니다.'}
        </p>
        {told ?? (
          <BirthInputFields
            value={value.birth}
            onChange={(birth) => onChange({ ...value, birth })}
            currentSeoulYear={currentSeoulYear}
          />
        )}
      </fieldset>
    </div>
  );
}
