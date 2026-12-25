import { describe, it, expect } from 'vitest';
import {
  normalizeCode,
  CODE_INPUT_PATTERN,
  canAsk,
} from './chatCodeClient';

describe('chatCodeClient 순수 헬퍼', () => {
  it('normalizeCode: 대문자화 + 2-6 하이픈 삽입', () => {
    expect(normalizeCode('hw3f9k2a')).toBe('HW-3F9K2A');
    expect(normalizeCode('HW-3F9K2A')).toBe('HW-3F9K2A');
    expect(normalizeCode('  hw3f9k2a  ')).toBe('HW-3F9K2A');
  });

  it('CODE_INPUT_PATTERN: 유효/무효 코드 구분', () => {
    expect(CODE_INPUT_PATTERN.test('HW-3F9K2A')).toBe(true);
    expect(CODE_INPUT_PATTERN.test('HW3F9K2A')).toBe(true);
    expect(CODE_INPUT_PATTERN.test('HW-3F9')).toBe(false);
    expect(CODE_INPUT_PATTERN.test('완전히다른값')).toBe(false);
  });

  it('canAsk: 이용권이 있거나 포함된 질문이 남았을 때만', () => {
    expect(canAsk({ kind: 'pass', endsAt: null })).toBe(true);
    expect(canAsk({ kind: 'questions', remaining: 1 })).toBe(true);
    expect(canAsk({ kind: 'questions', remaining: 0 })).toBe(false);
    expect(canAsk({ kind: 'none', ended: true })).toBe(false);
  });
});
