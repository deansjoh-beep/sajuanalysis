/**
 * 실행 잠금 — 감시(watch)와 밤 점검(run)이 같은 주문을 동시에 만들지 않게 한다.
 * 비정상 종료로 남은 잠금(프로세스가 없거나 컴퓨터를 켜기 전에 만든 것)은 스스로 치운다.
 */
import { readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { uptime } from 'node:os';

const alive = (pid: number): boolean => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
};

export function isStaleLock(file: string, bootedAt = Date.now() - uptime() * 1000): boolean {
  try {
    return statSync(file).mtimeMs < bootedAt || !alive(Number(readFileSync(file, 'utf8').trim()));
  } catch {
    return false; // 그사이 풀린 잠금 — 다음 시도에서 잡는다
  }
}

/** 잠금을 잡으면 푸는 함수, 다른 실행이 쥐고 있으면 null */
export function acquireLock(file: string): (() => void) | null {
  for (let i = 0; i < 2; i++) {
    try {
      writeFileSync(file, String(process.pid), { flag: 'wx' });
      return () => rmSync(file, { force: true });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      if (!isStaleLock(file)) return null;
      rmSync(file, { force: true });
    }
  }
  return null;
}
