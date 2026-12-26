import React, { useState } from 'react';
import { BirthInputFields } from '../BirthInputFields';
import { CONSULT_DAYS, CONSULT_NAME, CONSULT_SALE_START } from '../../lib/consult/plan';
import type { UserData } from '../../types/app';

interface ConsultStartProps {
  userData: UserData;
  /** 고객이 직접 입력한 정보가 있는지 (기본값이면 false) */
  hasBirthInfo: boolean;
  currentSeoulYear: number;
  onStartWithBirth: (u: UserData) => Promise<string | null>;
  onStartWithCode: (code: string) => Promise<string | null>;
}

const CALENDAR_LABEL = { solar: '양력', lunar: '음력', leap: '음력 윤달' } as const;

const PRIMARY = 'w-full min-h-[44px] rounded-xl bg-ink-900 text-paper-50 text-[14px] font-bold disabled:opacity-50';
const SECONDARY = 'min-h-[44px] px-4 rounded-xl border border-ink-300/40 bg-paper-50/75 text-ink-700 text-[14px] font-bold disabled:opacity-50';

/** 상담 첫 화면 — 입력해 둔 정보 확인, 새 입력, 사주 코드 중 하나로 시작한다. */
export const ConsultStart: React.FC<ConsultStartProps> = ({
  userData,
  hasBirthInfo,
  currentSeoulYear,
  onStartWithBirth,
  onStartWithCode,
}) => {
  const [editing, setEditing] = useState(!hasBirthInfo);
  const [form, setForm] = useState<UserData>(userData);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ at: 'birth' | 'code'; text: string } | null>(null);

  const run = async (at: 'birth' | 'code', start: () => Promise<string | null>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const message = await start();
    // 성공하면 이 화면은 사라진다
    if (message) {
      setError({ at, text: message });
      setBusy(false);
    }
  };

  const summary = `${userData.gender === 'M' ? '남' : '여'} · ${CALENDAR_LABEL[userData.calendarType]} ${userData.birthYear}년 ${userData.birthMonth}월 ${userData.birthDay}일 · ${
    userData.unknownTime ? '태어난 시간 모름' : `${userData.birthHour}시 ${userData.birthMinute}분`
  }`;

  return (
    <div className="mx-auto w-full max-w-xl space-y-6 py-4">
      <p className="text-[14px] leading-relaxed text-ink-700">
        {CONSULT_NAME}은 상황을 먼저 여쭙고, 문제의 핵심을 함께 확인한 뒤 답을 드리는 상담입니다. 첫 상담부터 {CONSULT_DAYS}일 동안 횟수
        제한 없이 물어보실 수 있습니다.
        {!CONSULT_SALE_START && ' 지금은 판매를 준비하고 있으며, 리포트를 구매하신 분은 받으신 사주 코드로 포함된 질문을 쓰실 수 있습니다.'}
      </p>

      <div className="space-y-1">
        <h3 className="font-serif text-[18px] font-bold text-ink-900">
          {editing ? '생년월일시를 알려 주세요' : '이 정보로 상담할까요?'}
        </h3>
        <p className="text-[14px] text-ink-700">
          {editing ? '사주와 대운, 앞으로 5년의 흐름을 먼저 정리한 뒤 상담을 시작합니다.' : `${userData.name ? `${userData.name} · ` : ''}${summary}`}
        </p>
      </div>

      {editing ? (
        <div className="space-y-4">
          <label className="block space-y-1">
            <span className="text-[12px] text-ink-500">이름 또는 별명 (선택)</span>
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              maxLength={20}
              disabled={busy}
              className="w-full min-h-[44px] rounded-xl border border-ink-300/40 bg-paper-50/80 px-3 text-[14px] text-ink-900"
            />
          </label>
          <BirthInputFields value={form} onChange={setForm} disabled={busy} currentSeoulYear={currentSeoulYear} />
          <button className={PRIMARY} disabled={busy} onClick={() => run('birth', () => onStartWithBirth(form))}>
            {busy ? '사주를 정리하는 중...' : '상담 시작'}
          </button>
        </div>
      ) : (
        <div className="flex gap-2">
          <button className={PRIMARY} disabled={busy} onClick={() => run('birth', () => onStartWithBirth(userData))}>
            {busy ? '사주를 정리하는 중...' : '이 정보로 상담 시작'}
          </button>
          <button className={`${SECONDARY} shrink-0`} disabled={busy} onClick={() => setEditing(true)}>
            다시 입력
          </button>
        </div>
      )}
      {error?.at === 'birth' && <p className="text-[14px] text-rose-600">{error.text}</p>}

      <div className="space-y-2 border-t border-ink-300/25 pt-4">
        <label htmlFor="consultCode" className="block text-[14px] text-ink-700">
          사주 코드가 있으면 생년월일을 입력하지 않아도 됩니다.
        </label>
        <div className="flex gap-2">
          <input
            id="consultCode"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && code.trim() && run('code', () => onStartWithCode(code))}
            placeholder="예: HW-3F9K2A"
            disabled={busy}
            className="min-w-0 flex-1 min-h-[44px] rounded-xl border border-ink-300/40 bg-paper-50/80 px-3 text-[14px] text-ink-900 placeholder:text-ink-400"
          />
          <button className={`${SECONDARY} shrink-0`} disabled={busy || !code.trim()} onClick={() => run('code', () => onStartWithCode(code))}>
            코드로 시작
          </button>
        </div>
        {error?.at === 'code' && <p className="text-[14px] text-rose-600">{error.text}</p>}
      </div>

      <p className="text-[12px] leading-relaxed text-ink-500">
        상담을 시작하면 사주 코드가 만들어지고, 그 코드에 사주 여덟 글자·성별·출생 연도와 이를 풀어 낸 상담 기본정보가 1년간
        보관됩니다. 이름과 입력하신 생년월일시 자체는 코드에 담지 않습니다. 상담 내용은 답변을 만들기 위해 AI 서비스(Google,
        Anthropic)로 전달됩니다.
      </p>
    </div>
  );
};
