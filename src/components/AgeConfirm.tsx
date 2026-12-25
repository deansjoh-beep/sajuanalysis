/** 만 14세 확인 칸 — 주문·정보 입력·로그인이 함께 쓴다. 미리 체크해 두지 않는다(개인정보 보호법 제22조의2). */
export const AGE_REQUIRED = '만 14세 이상인지 확인해 주세요.';

export function AgeConfirm({
  checked,
  onChange,
  missing = false,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  /** 확인 없이 진행하려 했을 때 칸 바로 아래에 안내를 띄운다. */
  missing?: boolean;
}) {
  return (
    <div className="space-y-1">
      <label className="flex items-start gap-2 min-h-[44px] py-2 text-[14px] text-ink-900 leading-relaxed">
        <input type="checkbox" className="mt-1 w-4 h-4 shrink-0" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span>
          만 14세 이상입니다. (필수)
          <span className="block text-[12px] text-ink-500">자녀의 사주는 보호자가 직접 입력해 주세요.</span>
        </span>
      </label>
      {missing && !checked && (
        <p role="alert" className="text-[12px] text-red-600">
          {AGE_REQUIRED}
        </p>
      )}
    </div>
  );
}
