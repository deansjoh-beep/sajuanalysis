# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

A Korean Saju (사주, Four Pillars of Destiny) analysis web app. React 19 + Vite frontend, a single `server.ts` Express dev server that also owns Firebase Admin + Puppeteer PDF generation, and Vercel serverless functions in `api/` for production. Content is driven by Gemini (`@google/genai`) using large, human-authored prompt "guidelines". Persistence and auth are Firebase (Firestore + Storage + Auth).

## Commands

```bash
npm run dev          # tsx server.ts — Express + Vite middleware on :3000 (dev & "start" both go through server.ts)
npm run build        # vite build → dist/
npm run start        # node server.ts (production-style, same entrypoint)
npm run lint         # tsc --noEmit (type check; there is no ESLint config)
npm run test         # vitest (watch)
npm run test:run     # vitest run (CI)
npm run test:e2e     # playwright test (auto-starts npm run dev via playwright.config.ts)
npm run test:e2e:ui  # playwright UI mode
```

Run a single unit test: `npx vitest run src/utils/saju.test.ts` (or `-t "<name pattern>"`).
Run a single e2e test: `npx playwright test e2e/app.smoke.spec.ts`.

Verification scripts (manse-력 sanity checks): `node scripts/verify-month-pillars-2026.mjs`, `node scripts/verify-year-pillars-range.mjs`.

Node **24.x** is required (`engines` in package.json).

## Environment

- `.env` / `.env.local` are loaded by `server.ts` via dotenv (`.env.local` does not override existing values).
- `GEMINI_API_KEY` / `ANTHROPIC_API_KEY` — server-side only. The browser calls the `/api/gemini/generate` and `/api/claude/generate` proxies; no key is shipped to the client (`/api/runtime-config` now returns `{}`). The proxies are guarded (`api/_lib/claude-guard.ts`, `gemini-guard.ts`): paid models or long output need an eligible order (`{ code, orderId }`) or `x-admin-token`; a new model must be added to the guard's list. `/api/generate-pdf` needs a purchased `code` or `x-admin-token`.
- `service-account.json` at repo root enables Firebase Admin (Firestore DB id is hardcoded to `ai-studio-fbfb1881-9f6e-4c3b-9700-cb6640ef2eb9`). Without it, Firebase Admin features (PDF report upload to Storage, blog admin) degrade.
- `FIREBASE_STORAGE_BUCKET`, `CHROME_PATH`, `KASI_API_KEY`, `APP_URL` — see server.ts and `.env.example`.
- `DISABLE_HMR=true` disables Vite HMR (used inside AI Studio to stop file-watch flicker during agent edits — see `vite.config.ts`).

## Architecture

### Two runtime shapes for the same API surface

- **Dev/local**: everything runs under `server.ts`. It boots Firebase Admin, mounts Vite in middleware mode, and hosts all `/api/*` routes directly (health, `runtime-config`, `generate-pdf`, member auth, payment/code, taekil engine).
- **Prod (Vercel)**: `vercel.json` points Vite at `dist/` and exposes the functions in `api/` (e.g. `api/generate-pdf.ts`, `api/payment.ts`, `api/code.ts`, `api/member.ts`). `api/_lib/firebase-admin-utils.ts` is the shared Admin bootstrap for these.

When adding an endpoint, wire it **both** into `server.ts` (for dev) and as a file under `api/` (for prod). The shapes must match; clients call `/api/...` identically.

### Frontend composition

- Single-page React 19 app. `src/App.tsx` (~3.9k LOC) is the top-level shell: it owns the tab router (`welcome | dashboard | chat | report | guide | blog | premium`), dark mode, Firebase wiring, and admin-route detection (`/admin`, `#admin`, or `?admin=true` — see `isAdminRoute()`).
- Per-tab state + actions are split into **hooks** (`src/hooks/useXxxTabState.ts` + `useXxxTabActions.ts`) and rendered through thin **tab components** (`src/components/tabs/*`). When adding features to a tab, extend the matching state/actions pair rather than stuffing logic into App.tsx.
- `src/lib/` holds non-UI services: `premiumOrderStore.ts`, `generatePremiumReport.ts`, `sendPremiumReportEmail.ts`, `modelTelemetry.ts` / `modelCooldown.ts` / `modelUtils.ts` (Gemini retry + error classification), `promptBuilders.ts`, `seoulDateGanji.ts`.
- Vite chunking is hand-tuned in `vite.config.ts` (`getManualChunk`): firebase, jspdf, recharts+d3, simplemde/codemirror, react-markdown/rehype/remark, i18next, lunar-javascript/luxon/tz-lookup ("saju-vendor"), framer-motion, lucide, react-dom. Preserve these groupings when introducing heavy deps.

### Saju / manse-력 engine

The fortune logic is the conceptual core and must stay internally consistent with the two design docs:
- **`MANSE_DATA_PIPELINE.md`** — user input → Luxon local time → true-solar-time correction → Korean historical time offsets → lunar-javascript → four pillars + 지장간, 십성, 십이운성, 신살, 공망, etc.
- **`MANSE_DAEUN_PIPELINE.md`** — 대운/세운 direction, 대운수 (days-to-solar-term ÷ 3), and how 십이운성 applies to each decade.

Implementation lives in `src/utils/saju.ts` (`getSajuData`, `getDaeunData`, `calculateYongshin`, `calculateDeity`, `calculateGyeok`, `getSipseung`, `getShinsal`, `getGongmang`, etc.) and `src/utils/sajuAlgorithm.ts`. `src/utils/taekilEngine.ts` implements 택일 (date selection), called from both the frontend and `server.ts`.

When editing these modules, keep `src/utils/saju.test.ts` passing and check behavior against the pipeline docs — constants (지장간 tables, 십이운성 조견표, 신살 규칙, 시간대 보정) are load-bearing.

### AI "guidelines" system

`src/constants/guidelines/` contains the prompts that steer Gemini output. Each file is a distinct persona/mode:

| File | Purpose |
|---|---|
| `saju.ts` | 간명 해석 기본 규칙 (SAJU_GUIDELINE) |
| `consulting-common.ts` / `-basic.ts` / `-advanced.ts` | Chat tab prompt tiers |
| `report-common.ts` / `-basic.ts` / `-advanced.ts` | Report tab prompt tiers |
| `yearly-fortune-2026.ts` | 2026 일년운세 premium report (판매 종료 — 재열람·재생성용으로 유지) |
| `yearly-fortune-2027.ts` | 2027 신년운세 premium report (정미 丁未년). v2(OWNER 2026-12-26): 재미·전달력·근거 3원칙, 해요체(이 상품만), 질문이 없으면 Part I = 생길 일 다섯 가지. 달 별점·좋은 날·조심할 날·대운 교체일은 `src/lib/diary/yearlyFacts.ts`가 다이어리와 같은 함수로 계산해 [계산된 근거]로 넣고, 별점·날짜 줄은 코드가 찍는다. 글 검사는 `checkYearlyText` |
| `job-career.ts` / `love-marriage.ts` | 직업·재물운 / 연애·결혼운 premium reports |
| `drive-section.ts` | 인생가이드북 `drive` 섹션(동기·행복) 지침. 판정과 상품별 재료는 `src/lib/analysis/driveProfile.ts`; 직업·연애·신년운세는 각 지침 안의 한 블록으로만 쓴다 |
| `report-writing-style.ts` | 유료 4종 공통 서술 원칙 v3 (OWNER 지시 2026-10-15) — 최우선 3원칙: ① 사주 용어를 전혀 모르는 독자(허용 기본어 사주·오행·대운·세운 4개뿐, 본문 전문 용어 금지 + 생활 언어 번역표) ② 비유 금지 → 실생활 행동·습관·선택·말투(스타일)로 구체 서술 ③ 섹션뿐 아니라 모든 문단이 결론 문장으로 시작. 같은 날 타사 AI 운세 결과물을 참조해 "쉬운 어휘 기준"(한자어→생활 어휘 치환표, "시사합니다"류 종결 금지, 월·연·대운 블록마다 생활 언어 한 줄 결론 제목, 직업명·숫자가 든 구체 조언, 독자 확인 문장, 잘 맞는 것/피할 것 양쪽 제시) 추가 — 유행어·한자 병기·단정은 가져오지 않고 합니다체 유지. system 말미 주입(간명 기본 규칙·상품 지침·골든셋의 "비유 사용" 지시보다 우선). `premiumReportCore.checkJargonDensity`가 본문 1,000자당 5회 초과를 품질 이슈로 잡는다(초급 모드; 비유·문단 결론은 기계 검사 없음) |
| `golden-lifenav.ts` | 인생네비 few-shot 예시 — 구성·깊이 기준으로만 주입(문체·비유는 v3 원칙이 우선) |
| `index.ts` | barrel — re-export only; never author content here |

These are treated as product content, not code comments. Edits to tone, section order, section markers, or file-name conventions are feature changes — see recent commits (e.g. `feat(saju-guideline): ...`, `feat(yearly-fortune): ...`) for the style. Accompanying spec tests: `src/constants/guidelines.test.ts`.

### Admin / premium order flow

`isAdminRoute()` swaps the shell for `AdminPage`. Admin generates the long-form PDF report via `api/generate-pdf.ts` (Puppeteer with `@sparticuz/chromium-min` on Vercel, local Chrome path fallback in dev). Firestore security is in `firestore.rules`; the Firestore **database id** is non-default — always pass `'ai-studio-fbfb1881-9f6e-4c3b-9700-cb6640ef2eb9'` when building new admin queries. (The legacy customer premium-order flow — Firestore `premiumOrders`, `api/premium-order(s)`, `api/premium-report/*`, order form / orders panel — was removed for security; sales/review admin now runs on the Postgres `SalesReviewPanel` path.)

### Postgres data layer (Phase 2)

`db/` holds the drizzle-orm Postgres layer for the commerce flow (decision D-0-2 — new saju data goes to Postgres, Firestore stays for blog/admin legacy):
- `db/schema.ts` — `codes` (사주 코드 + `myeongsik` JSONB), `orders`, `reports` (`expires_at` 72h). **No personally identifying columns, ever** — `db/schema.test.ts` enforces this (column names + migration SQL), and `assertNoPersonalKeys()` guards JSONB payloads at insert time. Keep it passing.
- `db/client.ts` — hosting-neutral: `DATABASE_URL`/`POSTGRES_URL` (pooled) → node-postgres; no URL in dev → PGlite fallback at `.pglite/` with auto-migration; no URL in production → APIs return 503.
- `db/purge.ts` — shared purge logic. `DELETE /api/code?code=` (or legacy `/api/purge`, kept via rewrite) hard-deletes a code and cascades to orders/reports (irrecoverable by design); `GET /api/code` with `Authorization: Bearer CRON_SECRET` deletes expired reports (daily Vercel cron). Hobby cron is once-daily, so read paths must also check `expires_at` themselves.
- Saju code system (Phase 2-3): `db/code.ts` — `lookupCode` (재열람: valid reports with content, expired → `regenerable` no-charge flag, `newYearDiscountPercent` 30 for repeat buyers — rate in `src/lib/repurchaseDiscount.ts`, applied and re-verified at `/api/payment/confirm` via `discountCode`, per-order `followupRemaining`), `redeemGiftCode` (fills `myeongsik` on unused gift codes, atomic `WHERE myeongsik IS NULL`), `consumeFollowup` (3 per order, atomic decrement), `saveReport` (persists generated report body, flips order to `generated`; re-save allowed only after expiry). All exposed through the single `api/code.ts` function (`GET ?code=` lookup / `POST /api/code/redeem|followup|save-report` via rewrite / `DELETE` purge / `GET`+cron-secret cleanup).
- 상담(채팅 탭): 별도 상품 "프리미엄 사주상담"(2026-12-26 OWNER 결정, DB 상품값 `consult`, 첫 상담부터 7일·질문 횟수 제한 없음, 무료 없음). **가격 미정이라 아직 판매하지 않는다**: `PRODUCT_PRICES`·`PRODUCT_ACCESS`·상품 목록에 없고, 판매를 열 때 가격·구매 화면을 연결하면서 `src/lib/consult/plan.ts`의 `CONSULT_SALE_START`를 채운다(그 뒤의 리포트 구매에는 상담 질문 3회가 없고, 그 전 구매분은 지킨다). **판매 전에는 구매자에게도 상담창을 열지 않는다**(OWNER 2026-12-26): `CONSULT_OPEN`이 `CONSULT_SALE_START`를 따라가며, 닫혀 있으면 메뉴·링크가 숨고 상담 API는 403 `CONSULT_CLOSED`를 준다. 이용 자격 판정은 `plan.ts` `consultAccess` 한 곳. `POST /api/code/consult`(`db/consult.ts`)가 상담 기본정보를 `consult_profiles`에 저장하고, `POST /api/code/consult-reply`(`db/consultReply.ts`)가 자격 확인·지침 조립·모델 호출(`CONSULT_MODEL`)을 한다. 새 고민은 상황 파악 → 핵심 확인 → 해답 정리 → 답변의 순서로 진행하고(`constants/guidelines/consulting-common.ts` v4). 사주 근거는 `lib/consult/readings.ts`가 계산한 풀이 재료(다섯 힘의 도움·부담, 힘끼리의 작용, 고민별로 볼 곳)에서 고르고, 지침 4번이 근거마다 다른 조언을 붙이게 한다, AI가 쓰는 상담 노트와 단계 표시는 `lib/consult/reply.ts`가 떼어 낸다. 노트와 다른 사람의 생년월일은 서버에 저장하지 않고 화면이 들고 있다가 다시 보낸다.
- Admin ops (Phase 2-5): `db/admin.ts` — `getAdminStats` (daily revenue/refunds + generation success rate, avg `generation_cost_krw`, validation-fail rate = `quality_score` < 80, review tallies), `sampleReportsForReview` (today's unexpired unreviewed, random 10), `saveReview` (approve/reject + tags, one row per report via upsert; `report_reviews` has NO FK so review history survives report purge). Endpoints live inside existing functions: `GET /api/payment/stats`, `GET /api/code?adminSample=1`, `POST /api/code/review` — all require `x-admin-token` = `ADMIN_ACCESS_TOKEN` (unset ⇒ admin APIs disabled). UI: `SalesReviewPanel` in AdminPage (`매출·검수` section; token kept in sessionStorage).
- Beta infra (Phase 3-2): `db/feedback.ts` — `submitFeedback` (rating 1–5 + multiple-choice answers validated against `FEEDBACK_QUESTIONS` allow-list + free text; one row per code+product, upsert) and `getFeedbackStats` (rating/answer distributions, recent comments — surfaced in `/api/payment/stats` as `feedbackStats` and rendered in SalesReviewPanel). `feedback` table has no FK so stats survive code purge. Endpoint: `POST /api/code/feedback`. Beta codes: `npx tsx scripts/issue-beta-codes.ts --count 300 --product yearly2026` (`db/beta.ts` — unused gift-style code + ₩0 paid order; set `DATABASE_URL` to target Neon, otherwise local PGlite). 문항·선택지는 OWNER 확정 전 임시안 — 바꿀 땐 `db/feedback.ts`와 `CodeLookupTab.tsx` 양쪽을 동기화.
- Viewer (Phase 2-4): `src/components/tabs/CodeLookupTab.tsx` (lazy `lookup` tab) — code lookup → 명식/orders summary, report section tabs, 월운 캘린더 (절입 구간 from `getWolunData`), gift-redeem form (builds `MyeongsikParams` client-side via `buildSajuAnalysis`), PDF via existing `/api/generate-pdf` (cover shows 간지+code only — never raw birth data), 절입 `.ics` download (`src/lib/jeolipIcs.ts`, pure client). Local PGlite dir `.pglite/` can go stale after a killed dev server or migration rewrite — delete it and re-run.
- Migrations: `npx drizzle-kit generate` (offline) → SQL in `drizzle/`; apply with `npx drizzle-kit migrate` once a DB is provisioned. If the local PGlite dev DB predates a migration rewrite, delete `.pglite/` and let it re-migrate.
- Payments (Phase 2-2): `api/_lib/toss.ts` (Toss confirm/cancel client, needs `TOSS_SECRET_KEY` — 503 until set), `db/payment.ts` (server-side price table `PRODUCT_PRICES` — placeholder until OWNER pricing lands; confirm flow = amount check → idempotent order_no guard → Toss confirm → issue code + insert order, auto-cancel on persistence failure), `db/code.ts` (saju code generator, charset excludes I/O/L/0/1). Endpoint: `api/payment.ts` (`/api/payment/confirm|refund` via rewrite; refund needs `x-admin-token` = `ADMIN_ACCESS_TOKEN`; post-generation refunds are denied by policy (403 `REFUND_NOT_ALLOWED`, OWNER 확정 2026-07-17) — 하자·오류 예외만 `force: true`로 환불). Express twins live in `server.ts`.
- 연간(신년) 운세 상품 (2026-10-12 2027 론치): 상품 ↔ 대상 연도는 `src/lib/yearlyFortuneProducts.ts`(`YEARLY_FORTUNE_TARGET_YEAR`)가 단일 소스 — `premiumReportCore`는 **오늘 연도가 아니라 상품 연도**의 세운·월주로 프롬프트를 조립하고(`buildYearlyFortunePrompt`, 대상 연도가 미래면 "다가오는 해" 시제 블록), `CodeLookupTab` 월운 캘린더·관리자 프리뷰 표지도 같은 표를 본다. 새해 상품 추가 체크리스트: enum(`db/schema.ts` + `drizzle-kit generate`) → `PRODUCT_PRICES` → `PRODUCT_ACCESS` → `YEARLY_FORTUNE_TARGET_YEAR` → 전용 지침 파일 → 라벨 맵(`code-email.ts`, `CodeLookupTab`, `SalesReviewPanel`, `CheckoutTab` 카탈로그, `PremiumProductsSection`, `ReportTabContent`, `DailyFortuneTab`). 지난 해 상품은 `PRODUCT_ACCESS`를 `'closed'`로 — 구매 화면에서 숨고 서버는 무료 발급·결제 승인(`PRODUCT_CLOSED` 410) 모두 거부하되 기존 코드의 재열람·재생성은 유지된다.
- 운세 다이어리(`diary2027`, 2026-12-21~): 리포트와 흐름이 다르다 — 결제 → **주문 대장(Google Sheets)** → 노트북 감시 `diary-batch watch`(작업 스케줄러 `yuai-diary-watch`, 20초마다 대장 확인)가 **주문 즉시** PDF 생성·업로드·메일(OWNER 2027-01-02; 주문당 3~4분). 밤 21:00(화·목 23:00) `run`은 놓친 주문·입력 요청 재발송·90일 정리용. 둘은 `~/diary-batch/run.lock`으로 겹치지 않고, 실패는 10분·1시간 뒤 다시, 3회째 `예외` + 운영자 메일. 노트북이 꺼지면 켜질 때까지 만들지 못한다(30분 넘으면 화면에 지연 안내). 제작 시점 문구는 `src/lib/diary/timing.ts` 한 곳, 환불 규정도 '결제 즉시 제작' 기준. 다이어리만 예외적으로 이름·생년월일·연락처·이메일을 **시트에** 남긴다(OWNER 결정, 별도 동의) — Postgres 에는 여전히 개인정보 없음. 코드: `api/_lib/diary/` (`googleSheets.ts` 의존성 없는 JWT 클라이언트, `ledger.ts` 열 이름·상태값 단일 소스, `email.ts` 메일 3종 문구, `storage.ts` Firebase Storage `diary/{코드}/{주문ID}/` + 15분 서명 URL + 90일 삭제, `handlers.ts` 공유 핸들러). 가격: `src/lib/diary/pricing.ts` `PDF_PRICE_SCHEDULE`(출시 기념가 9,900원 ~2027-03-31 → 19,900원)가 단일 소스 — 화면·결제 요청·승인 검증이 모두 이 표를 쓰고, 정가에 취소선·할인율 표기 금지(허위 종전가격). 금액은 `POST /api/payment/diary-intent`가 주문 생성 때 정해 orderId 에 HMAC 서명(`api/_lib/diary/intent.ts`, 3시간 유효)하고 승인 때 그 금액으로 검증한다(경계 넘긴 결제도 생성 때 금액). 엔드포인트: `POST /api/payment/diary-confirm`(대장 기록 실패 시 `afterPersist`로 자동 취소; 일반 `/confirm`은 다이어리 거부), `GET /api/code/diary-status`, `POST /api/code/diary-info`. 화면: `DiaryTab`(`/diary`, 결제 복귀 `?diary=return`, 정보 입력 `/diary#info=코드`), `DiaryStatusCard`(조회 탭). 메일의 코드 링크는 `?tab=lookup#code=` fragment. 배치: `npm run diary-batch -- watch | run [--dry]` (`scripts/diary-batch.ts` + `scripts/diary/batchCore.ts`; 설치 `scripts/diary/install-windows.ps1`·`install-macos.sh`). 엔진: `src/lib/diary/sajucal.ts`(파이썬 원본 골든 일치 — 실제 인물 골든 데이터는 gitignore된 `fixtures-private/`에만). PDF 렌더는 `scripts/diary/engine/`(원본 quarter.py·annual.py 이식 — 오세진 입력으로 HTML 이 원본과 글자 하나까지 같음, `golden.test.ts`는 gitignore된 `fixtures-private/diary/`가 있을 때만 돈다; 로컬 크롬 + Noto Sans/Serif KR 글꼴로 PDF, 쪽·칸 넘침과 글꼴 검사, 크롬 보정은 `chrome.css`에만; 음력 표기는 한국 음력 `korean-lunar-calendar` — lunar-javascript 는 중국 기준이라 2027 설날이 하루 다르다; 연도별 공휴일 표는 `engine/common.ts` HOLIDAYS, 표 없는 해는 오류). content.json 은 HANDOFF 스키마에 `annual`·`daeun`·`months[].kw` 를 더한 것(`engine/content.ts`, 글 안 굵게는 `**`). 용신→profile 은 `engine/profile.ts`(사이트 규칙 엔진 용신 → spec 가중치, 다이어리 온도는 일지까지 봄, 합거·삼합 규칙, 임계값 자동 조정) + `engine/plan.ts` `planDiary`(주문 → 명식·대운 교체일(대운 시작 연도의 양력 생일 다음 날)·앞뒤 해 날짜 등급) — 원본 손 profile 과 등급 분포 ±5일 검사는 비공개 픽스처가 있을 때만. LLM 작가는 `scripts/diary/writer/`(4단계): `facts.ts`가 엔진 결과를 쉬운 말 사실로 바꾸고(간지·별점·월 안내·최고/최악 날·notes 키는 엔진이 정함, 관계 태그는 T1… 내부 표시, 고객 이름은 보내지 않음) → `prompt.ts` 호출 14번(이야기 1 + 월 12 + 분기·연간판 1, 호출마다 JSON 스키마) → `rules.ts` 검사(길이·전문용어·한자·해요체·시기 이름) → 걸린 칸만 최대 2회 다시 쓰기 → `index.ts` `writeContent`가 DiaryContent 조립. 모델은 `anthropic.ts`(기본 `claude-opus-5-5`, `DIARY_WRITER_MODEL`로 변경, server-side fallback, 키는 배치 `.env.local`의 `ANTHROPIC_API_KEY`). 주문당 약 ₩1,800~2,300. 시험 생성: `npx tsx scripts/diary/writer/trial.ts --out <저장소 밖 폴더>`(가짜 명식 3개, 실제 과금). 시험 3건·사람 표본 점검을 마쳐 `ENGINE_READY.PDF`는 true(2026-12-21). 캘린더(`CAL`)도 시험 3건(14쪽·넘침 0)·PDF 점검을 마쳐 true(2026-12-21). 판매 화면(`PRODUCT_ACCESS.calendar2027`)도 2026-12-22 오픈.
- 운세 캘린더(`calendar2027`, 대장 상품 `CAL`, HANDOFF_PHASE2 9절): 다이어리(`PDF`)와 같은 대장·배치·메일·환불 규정. 상품별 값(이름·경로 `/calendar`·결제 접두어 `dc-`·가격표 `CAL_PRICE_SCHEDULE` 4,900 → 9,900)은 `src/lib/diary/products.ts` 한 곳. 결과물은 A4 가로 PDF 1개 **정확히 14쪽**(`batchCore.qualityIssues`), 파일 이름 `2027 운세캘린더 A4 {이름}.pdf`. 같은 사람(이름·성별·생년월일·양력음력·시각·이메일)이 두 상품을 같이 받으면 배치가 생성기를 한 번 부르고 도착 메일을 한 통으로 합친다. 캘린더 렌더는 `scripts/diary/engine/calendar.ts`(annual-saju-calendar 스킬 render.py 이식, 디자인·CSS 원본 그대로) — 다이어리와 **같은 planDiary 등급과 같은 작가 글(DiaryContent)**을 써서 두 상품의 좋은 날·조심할 날이 어긋나지 않고, 함께 산 주문은 글을 한 번만 쓴다(`generateFortune`). 스킬 content 칸 대응표는 파일 머리 주석. 검사: 해설 누락(`calendarIssues`)·넘침(`htmlToPdf` 273mm 폭)·정확히 14쪽. 캘린더만 산 주문도 작가 호출 14번(약 ₩1,800~2,300)이 든다. 사이트의 무료 연간 일진 캘린더(`src/lib/iljinCalendar.ts`, 12쪽)는 등급 규칙이 달라 이 상품에 쓰지 않는다. 스마트스토어 상품 번호 → 대장 상품 열은 `api/_lib/diary/smartstore.ts`(`SS_PRODUCT_ID_DIARY`/`SS_PRODUCT_ID_CAL`, 모르는 번호는 `예외`); 수집기(HANDOFF_PHASE3 3단계)는 `npm run smartstore-sync -- probe | run [--dry]`(`scripts/smartstore-sync.ts` + `scripts/smartstore/`: `commerceApi.ts` 토큰(bcrypt 서명; 값은 반드시 요청 본문 — 주소에 넣으면 모든 API 가 시간당 1회로 제한됨)·변경 주문·상세·발주 확인·발송 처리 — 변경 주문·상세 응답은 첫 실제 주문(2026-12-22)으로 확인, 발송 처리 응답은 아직 미확인; 배송 방법은 주문의 `expectedDeliveryMethod`(디지털은 `NOTHING`)를 그대로 쓴다, `options.ts` 옵션 글 해석, `syncCore.ts` 한 회차) — **노트북에서** 10분마다(작업 스케줄러 `yuai-smartstore-sync`) + 밤 배치 앞뒤로 한 번씩(OWNER 요청으로 Oracle 서버안을 대체, 2026-12-22). 설정은 `scripts/smartstore/setup-windows.ps1` 한 번(IP 복사 → 키 2개 숨김 입력 → probe → 자동 실행 등록). 집 IP 가 바뀌면 커머스API센터 허용 IP 를 다시 등록해야 하고, 실패 이유와 지금 IP 가 '오늘' 탭 "스마트스토어 오류" 줄에 남는다. 노트북에는 `DATABASE_URL`을 두지 않는다 — 코드 발급·전달 완료 표시는 관리자 API `POST /api/code/ss-issue`·`/mark-generated`(`api/_lib/diary/adminActions.ts` + `db/smartstore.ts`, `x-admin-token`)로 한다. 사주 코드는 Postgres `orders.order_no = ss-{상품주문번호}`로 멱등 발급(정보 대기면 빈 코드 → 정보 입력 때 redeem). 취소 요청은 메모만, 발송 처리 3회 실패면 `예외`. 서버 요약은 '오늘' 탭의 "스마트스토어 …" 줄(배치는 이 줄을 남긴다). 문자 안내는 서비스 미정이라 `deps.sms` 자리만 있고 지금은 메모 "문자 미발송". 고정 IP 리눅스 서버로 옮길 때의 예비 설치는 `scripts/smartstore/install-linux.sh`. 문자 서비스는 아직 정하지 않았다.
- 상품 구성(OWNER 2026-12-25, 최종): 묶음 `2027 신년운세 종합 묶음` 9,900(`PDF` = 신년운세 + 다이어리 5권 + 운세 캘린더, 파일 7개)·`2027 신년운세` 6,900(신년운세 + 14쪽 캘린더), 단품 4,900 — 신년운세·`2027 운세다이어리`(`DRY`, `/diary-only`)·`2027 운세캘린더`(`CAL`), 리포트 3종. 화면 목록은 `src/lib/productCatalog.ts` 한 곳(랜딩 `HeroMenu` + `CheckoutTab`), 나가는 파일은 `storage.ts` `FILES_BY_KIND`. 새 단품은 **DB enum 을 늘리지 않고** 주문번호 접두어로 구분한다: 신년운세 단품 = `yearly2027` + `ys-`(묶음은 `sj-`), 다이어리 단품 = `diary2027` + `do-`(묶음 `dy-`) — `products.ts` `skuOf`, 서버가 접두어로 금액을 검증한다. 묶음 신년운세만 승인 직후 대장에 0원 `CAL` 행을 넣고(`handlers.ts` `prepareIncludedCalendar`, 실패면 승인 전 거부·자동 취소) 이름·휴대폰·이메일을 받는다. 배치의 신년운세는 `scripts/diary/yearlyReport.ts`(시험 `yearlyTrial.ts`). 예전 12쪽 일진 캘린더는 대장에 캘린더가 없는 이전 신년운세 주문에만 보이고 단품에는 안 보인다. 무료 사주·이번 달 일진 캘린더 안내는 `/free`(`FreeTab`). 8종 전체 흐름 검사는 `api/_lib/payment.pipeline.test.ts`.
- 궁합 리포트(`compat`, 2026-12-26 제작, 판매 중): 두 사람을 받는 유일한 리포트. 별점 5가지·유형·3년 흐름은 `src/lib/analysis/compat.ts`가 계산하고(LLM 미사용, 두 사람을 바꿔도 같은 결과) 모델은 풀어 쓰기만 한다 — `applyCompatFacts`가 별점을 찍고 `checkCompatText`가 어긋난 글을 다시 쓰게 한다. 상대 입력은 `CompatInputFields`(구매·다시 만들기 공용), 확인은 `src/lib/compatForm.ts`. 상대의 생년월일은 `ReportAskInput.partner`로만 전달하고 서버·DB·프롬프트에 남기지 않는다(본문에는 간지만). 그래서 다시 만들 때 상대를 다시 받고, 결제 때와 같은 사람인지는 확인할 수 없다. 가격 4,900원(OWNER 확정 2026-12-26). 상대 정보 안내는 처리방침 4-2항(`guideDefaults.ts`) — 상대 정보 처리 방식을 바꾸면 함께 고칠 것. `drizzle/0007_compat.sql`은 `IF NOT EXISTS`라 다시 실행해도 안전하다. 운영 DB에는 이 SQL만 직접 실행했고 `__drizzle_migrations`에는 기록하지 않았다(뒤 번호로 기록하면 먼저 만들어진 PR 60의 상담 마이그레이션을 drizzle이 건너뛴다).
- 블로그 글별 주소(2026-12-23): `/blog`·`/blog/:id`·`/sitemap.xml`·`POST /api/blog/view` 는 모두 `api/blog.ts` 한 함수(로직 `api/_lib/blog.ts`, `server.ts` 에 쌍둥이). 글 페이지는 index.html 에 제목·설명·본문 텍스트를 넣어 보내고 SPA 가 이어받는다. 주소·메타 규칙은 `src/lib/blogRoutes.ts` 가 단일 소스(기본 제목·설명은 index.html 과 같아야 함 — 테스트가 검사). 주소 ↔ 화면 맞추기는 `useBlogTabState`. 사이트맵은 자동 생성이므로 `public/sitemap.xml` 을 다시 만들지 말 것(정적 파일이 rewrite 보다 먼저 나간다). 조회수는 보안 규칙상 방문자가 직접 못 올려 서버(Admin)가 올리고, 관리자 열람은 세지 않는다.
- 캐릭터 사이트 유입 집계(2026-12-25): 별도 사이트(`character-site`)의 구매 링크에 붙은 `utm_source=character-site`를 탭 안에서만 기억하고(`src/lib/characterVisit.ts`), 구매 화면 방문·결제 시도는 `POST /api/payment/track`, 결제 완료는 승인 직후 서버가 `usage_events`에 일별 횟수로 더한다(`ch-{visit|pay|paid}:{SKU}`, 규칙 `src/lib/characterSales.ts`). 개인정보·주문번호는 남기지 않고, 관리자 `영업 현황`(`GET /api/payment/sales`의 `character`)에서만 보인다. 새 상품은 `salesDashboard.ts` `PRODUCT_LABEL`에 있어야 집계된다.
- ⚠️ Vercel Hobby caps serverless functions at **12**. Removing the legacy premium-order/premium-report functions freed several slots, but stay mindful of the cap: prefer consolidating new endpoints into existing function files via a `vercel.json` rewrite (see `api/member.ts`, `api/payment.ts`, `api/code.ts` for the `?action=` dispatch pattern) rather than adding new files.

### Security layer

**HTTP headers** — `vercel.json` applies these globally via `"source": "/(.*)"`:
- `Strict-Transport-Security` (max-age=31536000, includeSubDomains, preload)
- `Content-Security-Policy` — allowlist-based; covers Gemini, Firebase, GA4, AdSense, Google Fonts, Naver/Pretendard fonts, YouTube embeds. Update the CSP when adding new external origins.
- `X-Frame-Options: SAMEORIGIN` + CSP `frame-ancestors 'self' https://ui-consulting-hub.replit.app` (click-jacking 방지; 회사 홈페이지의 iframe 삽입만 예외 허용 — 최신 브라우저는 `frame-ancestors`를 `X-Frame-Options`보다 우선한다)
- `X-Content-Type-Options`, `Referrer-Policy`

**Redirects** — `vercel.json` `redirects` (processed before the SPA catch-all rewrite) return 302 for:
- `*.map` files — source map exposure prevention
- `*.zip|bak|tar|gz|sql|dump|env|log|old|orig|backup|swp|db` — backup file scan protection

**Rate limiting** — `api/_lib/rate-limit.ts` exports a `createRateLimiter(config)` factory plus pre-configured per-endpoint limiters (`pdfLimiter`, `emailLimiter`, `uploadLimiter`, `orderCreateLimiter`, `taekilLimiter`, `generalLimiter`). Two adapter helpers:
- `expressRateLimit(limiter, skipFn?)` — Express middleware (used in `server.ts`)
- `checkVercelRateLimit(req, res, limiter)` — returns `false` and sends 429 when exceeded (used in Vercel function handlers)

All responses include RFC 9440 `RateLimit-*` headers. The store is a module-level `Map`; if Vercel cold-start isolation becomes a problem at scale, swap the store for `@upstash/ratelimit` + `@upstash/redis`.

When adding a new API endpoint, apply the appropriate limiter in **both** `server.ts` (Express middleware) and the corresponding `api/*.ts` handler (checkVercelRateLimit call).

**Public scripts** — `public/ga-init.js` (GA4 init) and `public/process-polyfill.js` (`window.process` shim) are loaded via `<script src="...">` in `index.html`. They exist because the CSP disallows `unsafe-inline` for scripts. Do not move them back inline.

**Build** — `vite.config.ts` sets `build.sourcemap: false` explicitly. Do not enable source maps for production builds.

## Design principles (못박힌 원칙 — 어기지 말 것)

이 사이트는 **최대한 단순한 디자인**을 원칙으로 한다. 새 컴포넌트를 만들거나 기존 페이지를 고칠 때 반드시 다음을 지킬 것:

- **텍스트 크기는 두 단계만 사용한다.** 본문(설명) `text-[14px]` (모바일 13px 허용) + 보조(라벨·캡션·배지·메타 정보) `text-[12px]`. 이 사이의 13.5px 같은 중간 단계, 11px 같은 더 작은 단계 신설 금지. 제목(`font-serif text-[18px]~text-[40px]`)과 버튼(`text-[13px]`/`text-[14px]`)은 별도 — 위 두 단계 규칙에서 제외.
- **장식적 요소를 더하지 않는다.** 섹션 헤더에 아이콘 박스, "분석 결론" 같은 메타 라벨, 골드 영문 캡션("MANSERYEOK", "Manseryeok")을 새로 추가하지 말 것. 의미가 텍스트로 충분히 전달되면 시각 장식은 제거.
- **일반 이론 vs 사용자 적용은 분리한다.** 한 카드/단락에 "이건 이런 개념입니다 + 당신의 경우 …"를 섞지 말고, 일반 설명 단락과 사용자 분석 단락을 별도 블록으로 둔다. "당신의 경우" 같은 라벨로 강조하지도 말 것 — 두 블록은 단순 단락 분리로 충분.
- **컨트롤은 한 곳에 모은다.** 페이지 단위 토글(예: 초급자/고급자)은 페이지 헤더 우측 상단 한 곳. 가운데 정렬한 큰 토글, 카드 사이 곳곳에 흩어진 미니 토글 금지.
- **단순화를 깨야 할 때는 명시적 사용자 요청이 있을 때만.** "더 풍부하게" 같은 자체 판단으로 장식을 다시 늘리지 말 것.

이 원칙은 만세력(`ManseTab`)·랜딩(`WelcomeTab`)·리포트(`ReportTabContent`)에 적용되었으며, 다른 탭으로 한지 톤을 확장할 때도 동일하게 적용한다.

## Conventions worth knowing

- **Language**: UI + content are Korean; commit messages use Korean Conventional Commits (e.g. `feat(yearly-fortune): ...`). Match this style.
- **i18n**: `src/i18n.ts` + `src/locales/{ko,en}.json` (react-i18next). Korean is primary.
- **Styling**: Tailwind v4 via `@tailwindcss/vite` (no `tailwind.config.js`). Reusable class strings live in `src/constants/styles.ts` (`GLASS_PANEL_CLASS`, `TAEKIL_FIELD_CLASS`, etc.) — prefer extending those over hand-rolling glass/panel styles.
- **Path alias**: `@/*` → repo root (`tsconfig.json` + `vite.config.ts`). App code mostly uses relative imports; use `@/` for cross-tree imports.
- **Lazy loading**: `FiveElementsPieChart` and `BlogTab` are `React.lazy`'d in `App.tsx`. Keep heavy, tab-gated components lazy.
- **No ESLint**: `npm run lint` is `tsc --noEmit`. There is no formatter config either — match surrounding style.
- **Tests**: Vitest uses `src/**` and excludes `e2e/`. Playwright tests live in `e2e/` and are configured to reuse an existing dev server locally.
