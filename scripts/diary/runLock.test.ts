import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { acquireLock, isStaleLock } from './runLock.ts';

let dir: string;
let file: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'lock-')); file = join(dir, 'run.lock'); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('실행 잠금', () => {
  it('한 번에 하나만 잡고, 풀면 다시 잡힌다', () => {
    const release = acquireLock(file);
    expect(release).toBeTypeOf('function');
    expect(acquireLock(file)).toBeNull();
    release!();
    expect(existsSync(file)).toBe(false);
    expect(acquireLock(file)).toBeTypeOf('function');
  });
  it('죽은 프로세스가 남긴 잠금은 치우고 잡는다', () => {
    writeFileSync(file, '2147483646');
    expect(acquireLock(file)).toBeTypeOf('function');
  });
  it('컴퓨터를 켜기 전에 만든 잠금은 같은 번호의 프로세스가 있어도 낡은 것', () => {
    writeFileSync(file, String(process.pid));
    expect(isStaleLock(file)).toBe(false);
    expect(isStaleLock(file, Date.now() + 60_000)).toBe(true);
  });
});
