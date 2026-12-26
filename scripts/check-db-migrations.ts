/**
 * 운영 DB 마이그레이션 적용 여부 확인 — 읽기만 한다(SELECT 만, 아무것도 바꾸지 않음).
 *
 *   $env:DATABASE_URL = '<Neon 주소>'; npx tsx scripts/check-db-migrations.ts
 *
 * 주소는 터미널에만 넣고 출력·로그에 남기지 않는다. 출력은 적용된 마이그레이션 목록과 product 값 목록뿐.
 */
import { readFileSync } from 'node:fs';
import pg from 'pg';

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!url) {
  console.error('DATABASE_URL 이 없어요. 터미널에서 $env:DATABASE_URL 을 넣고 다시 실행하세요.');
  process.exit(1);
}

const journal = JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8')) as { entries: Array<{ tag: string; when: number }> };
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query('BEGIN READ ONLY');
  const applied = await client.query<{ created_at: string }>('SELECT created_at FROM drizzle.__drizzle_migrations ORDER BY created_at');
  const appliedAt = new Set(applied.rows.map((r) => String(r.created_at)));
  console.log('마이그레이션:');
  for (const e of journal.entries) console.log(`  ${appliedAt.has(String(e.when)) ? '적용됨  ' : '적용 안 됨'} ${e.tag}`);
  const en = await client.query<{ v: string }>('SELECT unnest(enum_range(NULL::product))::text AS v');
  const values = en.rows.map((r) => r.v);
  console.log(`product 값: ${values.join(', ')}`);
  for (const v of ['diary2027', 'calendar2027', 'compat', 'consult']) console.log(`  ${v}: ${values.includes(v) ? '있음' : '없음'}`);
  await client.query('ROLLBACK');
} finally {
  await client.end();
}
