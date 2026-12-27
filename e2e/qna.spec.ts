import { test, expect, type Page } from '@playwright/test';

// 가상의 생년월일
const fillBirth = async (page: Page, date: string, gender: '남' | '여') => {
  await page.getByLabel('생년월일 8자리').fill(date);
  await page.getByLabel('모름').check();
  await page.getByRole('radio', { name: gender, exact: true }).check();
};
const QUESTIONS = ['2027년, 나에게 어떤 해일까요?', '회사를 옮겨도 될까요?', '돈이 왜 안 모일까요?', '언제 좋은 사람을 만날까요?', '나는 어떤 일을 잘할까요?', '요즘 왜 이렇게 안 풀릴까요?', '나는 어떤 사람일까요?', '내 사업을 시작해도 될까요?', '시험과 공부, 어떻게 준비할까요?', '건강을 위해 무엇을 챙길까요?', '이사는 언제가 좋을까요?', '사람 사이가 왜 힘들까요?'];

test.describe('문답형 첫 화면', () => {
  test.use({ reducedMotion: 'reduce' } as any);
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: '무엇을 도와드릴까요?' })).toBeVisible({ timeout: 20000 });
  });

  test('궁합을 뺀 질문이 모두 핵심 대답과 리포트로 이어진다', async ({ page }) => {
    for (const [i, q] of QUESTIONS.entries()) {
      await page.getByRole('button', { name: q }).first().click();
      // 생일은 첫 질문에서만 묻는다
      if (i === 0) {
        await fillBirth(page, '19900315', '여');
        await page.locator('form.birth button.main').click();
      }
      await expect(page.locator('.me')).toContainText(q);
      await expect(page.locator('.ans')).not.toBeEmpty();
      // 대답은 표가 아니라 이어지는 글이고, 끝에 이름을 적는다
      expect(await page.locator('.hanji p').count()).toBeGreaterThanOrEqual(5);
      await expect(page.locator('.hanji .from')).toContainText('유아이 드림');
      await expect(page.locator('.buy .price')).toHaveText(/원$/);
      await page.getByRole('button', { name: '다른 질문 고르기' }).click();
    }
  });

  test('직접 적은 질문과 생일이 구매 화면에 채워진다', async ({ page }) => {
    await page.getByLabel('궁금한 것 직접 적기').fill('내년에 이직해도 괜찮을까요');
    await page.getByRole('button', { name: '묻기', exact: true }).click();
    await page.locator('form.birth button.main').click();
    await expect(page.getByRole('alert')).toContainText('생년월일을 다시 확인');
    await fillBirth(page, '19900315', '여');
    await page.locator('form.birth button.main').click();
    await expect(page.locator('.near')).toContainText('회사를 옮겨도 될까요?');
    await page.locator('.buy button.main').click();
    await expect(page.getByRole('heading', { name: '직업·재물운 리포트' })).toBeVisible();
    await expect(page.getByLabel('가장 알고 싶은 것 (선택)')).toHaveValue('내년에 이직해도 괜찮을까요');
    // 이미 넣은 생일은 한 줄로 보여 주고, 고칠 때만 칸을 펼친다
    await expect(page.getByText(/^양력 1990년 3월 15일/)).toBeVisible();
    await expect(page.locator('select')).toHaveCount(0);
    await page.getByRole('button', { name: '내 생년월일시 고치기' }).click();
    await expect(page.locator('select').first()).toHaveValue('1990');
    // 뒤로 가면 읽던 대답이 그대로 있다
    await page.goBack();
    await expect(page.locator('.ans')).toBeVisible();
    await expect(page.locator('.me')).toContainText('내년에 이직해도 괜찮을까요');
  });

  test('궁합은 두 사람을 차례로 묻고 상대 정보도 구매 화면에 채운다', async ({ page }) => {
    await page.getByRole('button', { name: '우리 둘, 잘 맞을까요?' }).click();
    await fillBirth(page, '19900315', '여');
    await page.locator('form.birth button.main').click();
    await expect(page.getByRole('heading', { name: '상대는 언제 태어나셨나요?' })).toBeVisible();
    await fillBirth(page, '19880720', '남');
    await page.locator('form.birth button.main').click();
    await expect(page.locator('.ans')).toContainText('사이입니다');
    await page.locator('.buy button.main').click();
    await expect(page.getByText(/^양력 1990년 3월 15일/)).toBeVisible();
    await expect(page.getByRole('group', { name: '상대의 생년월일시' })).toContainText('양력 1988년 7월 20일');
    await page.getByRole('button', { name: '상대의 생년월일시 고치기' }).click();
    await expect(page.getByRole('group', { name: '상대의 생년월일시' }).locator('select').first()).toHaveValue('1988');
    await page.getByRole('button', { name: '읽던 대답으로 돌아가기' }).click();
    await expect(page.locator('.ans')).toContainText('사이입니다');
  });

  test('대답 뒤에 다음 질문을 고르면 생일을 다시 묻지 않는다', async ({ page }) => {
    await page.getByRole('button', { name: QUESTIONS[3] }).click();
    await fillBirth(page, '19900315', '여');
    await page.locator('form.birth button.main').click();
    await expect(page.getByText('양력 1990년 3월 15일 시간 모름 기준으로 본 답입니다.')).toBeVisible();
    await page.getByRole('button', { name: QUESTIONS[6] }).click();
    await expect(page.locator('.me')).toContainText(QUESTIONS[6]);
    // 이미 들은 대답은 다시 권하지 않는다
    await expect(page.locator('.mine').getByRole('button', { name: QUESTIONS[3] })).toHaveCount(0);
    await page.getByRole('button', { name: '다른 질문 고르기' }).click();
    await page.getByRole('button', { name: '우리 둘, 잘 맞을까요?' }).click();
    await expect(page.getByRole('heading', { name: '상대는 언제 태어나셨나요?' })).toBeVisible();
  });

  test('뒤로 가기는 앞 단계로 돌아간다', async ({ page }) => {
    await page.getByRole('button', { name: QUESTIONS[2] }).click();
    await fillBirth(page, '19900315', '여');
    await page.locator('form.birth button.main').click();
    await expect(page.locator('.ans')).toBeVisible();
    await page.goBack();
    await expect(page.locator('form.birth')).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', { name: '무엇을 도와드릴까요?' })).toBeVisible();
    await page.goForward();
    await expect(page.locator('form.birth')).toBeVisible();
  });

  test('못 알아들으면 되묻고, 위급한 말에는 도움받을 곳을 먼저 알린다', async ({ page }) => {
    const ask = async (q: string) => {
      await page.getByLabel('궁금한 것 직접 적기').fill(q);
      await page.getByRole('button', { name: '묻기', exact: true }).click();
    };
    await ask('강아지 이름 추천');
    await expect(page.getByRole('heading', { name: '어느 쪽에 가까우세요?' })).toBeVisible();
    await page.getByRole('button', { name: '질문 다시 적기' }).click();
    await ask('너무 힘들어서 죽고 싶어요');
    await expect(page.getByRole('link', { name: /109/ })).toHaveAttribute('href', 'tel:109');
  });

  test('후기는 HELP에 있고 첫 화면에는 회사 정보가 있다', async ({ page }) => {
    await expect(page.getByText('제2026-서울마포-2702호')).toBeAttached();
    await expect(page.getByRole('heading', { name: '고객 후기' })).toHaveCount(0);
    await page.getByRole('button', { name: 'HELP' }).first().click();
    await expect(page.getByRole('heading', { name: '고객 후기' })).toBeAttached();
  });
});
