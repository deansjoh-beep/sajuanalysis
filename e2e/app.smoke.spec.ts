import { expect, test } from '@playwright/test';

test.describe('앱 전체 스모크 E2E', () => {
  test('헤더/네비게이션이 렌더링된다', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByText('유아이 사주상담').first()).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole('button', { name: 'HOME' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: '만세력' }).first()).toBeVisible();
    // 상담은 판매 전이라 메뉴에 없다
    await expect(page.getByRole('button', { name: '상담', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '리포트 구매' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: '리포트 조회' }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: '블로그' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'HELP' }).first()).toBeVisible();
  });

  test('상담 주소로 바로 와도 상담창이 열리지 않는다', async ({ page }) => {
    await page.goto('/?tab=chat');
    await expect(page.getByRole('button', { name: 'HOME' }).first()).toBeVisible({ timeout: 20000 });
    await expect(page.getByText('텍스트 저장')).toHaveCount(0);
    await expect(page.getByText('코드로 시작')).toHaveCount(0);
  });

  test('주요 탭 전환이 동작한다', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('유아이 사주상담').first()).toBeVisible({ timeout: 20000 });

    await page.getByRole('button', { name: '리포트 조회' }).first().click();
    await expect(page.getByText('구매 시 받은 사주 코드로 리포트를 다시 열람하세요', { exact: false }).first()).toBeVisible();

    await page.getByRole('button', { name: '리포트 구매' }).first().click();
    await expect(page.getByRole('heading', { name: '리포트 받기' }).first()).toBeVisible();
  });
});
