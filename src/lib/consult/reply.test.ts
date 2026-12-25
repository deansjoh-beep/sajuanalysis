import { describe, expect, it } from 'vitest';
import { getScenarioById } from '../../constants/chatScenarios';
import { buildMyeongsikFromBirth } from '../buildMyeongsik';
import { calculateSajuForPerson } from './personTool';
import { buildConsultProfile } from './profile';
import { buildConsultPrompt } from './prompt';
import { isServiceQuestion, parseConsultReply } from './reply';
import { buildServiceContext } from './serviceContext';

const profile = buildConsultProfile(
  buildMyeongsikFromBirth({ dateStr: '1991-07-23', timeStr: '09:00', isLunar: false, isLeap: false, gender: 'F', unknownTime: false }),
  2026,
);

describe('상담 답변 처리', () => {
  it('단계 표시를 가려내고 화면에서는 지운다', () => {
    expect(parseConsultReply('[상황파악]\n지금 다니는 곳이 있으세요?')).toEqual({ text: '지금 다니는 곳이 있으세요?', stage: 'ask', note: null });
    expect(parseConsultReply('[이용안내]\n메일로 요청하세요.').stage).toBe('service');
    expect(parseConsultReply('[답변]\n**결론**입니다')).toMatchObject({ text: '결론입니다', stage: 'answer' });
    expect(parseConsultReply('표시 없는 답').stage).toBe('answer');
  });

  it('서비스 질문에만 안내 자료를 붙이고, 자료에는 현재 상품과 환불 정책이 있다', () => {
    expect(isServiceQuestion('리포트 환불 되나요?')).toBe(true);
    expect(isServiceQuestion('상담 질문은 몇 번 할 수 있어요?')).toBe(true);
    expect(isServiceQuestion('내년에 이직해도 될까요?')).toBe(false);
    const text = buildServiceContext();
    expect(text).toContain('인생가이드북 9,900원');
    expect(text).toContain('환불');
    expect(text).not.toContain('5회 무료');
  });

  it('상담 노트는 떼어 내고, 닫히지 않은 노트나 빈 답변은 실패로 본다', () => {
    expect(parseConsultReply('<상담노트>\n고민: 이직\n</상담노트>\n[핵심확인]\n맞나요?')).toEqual({ text: '맞나요?', stage: 'confirm', note: '고민: 이직' });
    expect(() => parseConsultReply('<상담노트>\n고민: 이직\n[답변]\n이직하세요')).toThrow();
    expect(() => parseConsultReply('<상담노트>x</상담노트>\n[답변]')).toThrow();
  });

  it('이번 질문에만 필요한 자료는 캐시되는 부분과 나눈다', () => {
    const base = { name: '', mode: 'basic' as const, profile };
    const plain = buildConsultPrompt({ ...base, question: '이직해도 될까요?' });
    const refund = buildConsultPrompt({ ...base, question: '환불 되나요?' });
    const topic = buildConsultPrompt({ ...base, question: '올해', topic: getScenarioById('yearly'), cardSummary: '카드 내용' });
    expect(plain.turn).toBe('');
    expect(refund.stable).toBe(plain.stable);
    expect(topic.stable).toBe(plain.stable);
    expect(refund.turn).toContain('서비스 안내 자료');
    expect(topic.turn).toContain('카드 내용');
    expect(plain.stable).toContain('[상담 기본정보');
  });

  it('다른 사람의 사주를 계산하고, 잘못된 입력은 이유를 돌려준다', () => {
    const ok = calculateSajuForPerson({ birthDate: '1990-01-01', isLunar: false, gender: 'M', personName: '남편' });
    expect(ok.ok).toBe(true);
    expect(ok.text).toContain('남편');
    expect(calculateSajuForPerson({ birthDate: '90년생', isLunar: false, gender: 'M' }).ok).toBe(false);
    expect(calculateSajuForPerson({ birthDate: '1990-01-01', isLunar: false }).ok).toBe(false);
  });
});
