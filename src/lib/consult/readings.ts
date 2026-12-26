/**
 * 풀이 재료 — 십성·궁위 계산값을 상담에서 바로 쓸 수 있는 말(무슨 힘이 어디에 얼마나, 이 사람에게 도움인지 부담인지)로 옮긴다.
 *
 * 십성 이름만 주면 상담 AI가 고민과 이어 붙이지 못하고 성향을 짐작해 말한다. 여기서는 계산된 사실만 정리하고,
 * 고민에 어떻게 적용할지는 상담 지침(consulting-common.ts 4번)이 정한다.
 *
 * ⚠️ api/code.ts에서 닿는 파일이라 상대 import에 .js 확장자가 필요하다(Vercel Node ESM).
 */
import { isChung } from '../../utils/saju.js';
import { CONTROLLED_BY, CONTROLS, ELEMENT_KO, PRODUCED_BY, PRODUCES, type Ohaeng } from '../analysis/rules/tables.js';
import type { ConsultProfile, ProfilePillar } from './profile.js';

export type DeityGroup = '비겁' | '식상' | '재성' | '관성' | '인성';

const GROUP_OF: Record<string, DeityGroup> = {
  비견: '비겁', 겁재: '비겁',
  식신: '식상', 상관: '식상',
  편재: '재성', 정재: '재성',
  편관: '관성', 정관: '관성',
  편인: '인성', 정인: '인성',
};

const MEANING: Record<DeityGroup, string> = {
  비겁: '내 주장, 동료·형제·경쟁자, 돈을 나누는 일',
  식상: '말하고 만들고 일을 벌이는 힘',
  재성: '돈, 결과를 챙기고 관리하는 힘',
  관성: '직장, 책임, 규칙, 나를 누르는 압박',
  인성: '배움, 문서, 도와주는 사람, 쉬면서 채우는 힘',
};

const PALACE: Record<ProfilePillar['position'], string> = {
  년주: '집안·바깥 사회',
  월주: '일터·부모형제',
  일주: '나와 배우자',
  시주: '자녀·앞으로의 결과',
};

export const groupOf = (deity: string): DeityGroup | null => GROUP_OF[deity] ?? null;

/** 일간 기준으로 그 십성이 어떤 오행인지 */
function elementOfGroup(dayElement: string, group: DeityGroup): string {
  const day = (Object.keys(ELEMENT_KO) as Ohaeng[]).find((k) => ELEMENT_KO[k] === dayElement);
  if (!day) return '';
  const el: Record<DeityGroup, Ohaeng> = {
    비겁: day,
    식상: PRODUCES[day],
    재성: CONTROLS[day],
    관성: CONTROLLED_BY[day],
    인성: PRODUCED_BY[day],
  };
  return ELEMENT_KO[el[group]];
}

/** 이 사람에게 도움이 되는 힘인지 부담이 되는 힘인지 — 용신 체계 그대로 (profile.ts의 판정과 같은 우선순위) */
export function sideOfGroup(p: ConsultProfile, group: DeityGroup): '도움' | '부담' | '중립' {
  const el = elementOfGroup(p.dayMaster.element, group);
  const y = p.yongshin;
  if (el === y.primary || el === y.huisin) return '도움';
  if (el === y.gisin || el === y.gusin) return '부담';
  return el && el === y.johooHuisin ? '도움' : '중립';
}

/** '편재' → '편재(재성·부담)' */
export function deityText(p: ConsultProfile, deity: string): string {
  const g = groupOf(deity);
  return g ? `${deity}(${g}·${sideOfGroup(p, g)})` : deity;
}

/** '월주 지지와 충' → '월주(일터·부모형제) 지지와 충' */
export const contactText = (contact: string): string =>
  contact.replace(/^(년주|월주|일주|시주)/, (k) => `${k}(${PALACE[k as ProfilePillar['position']]})`);

const AMOUNT = (n: number) => (n === 0 ? '없음' : n === 1 ? '적음' : n === 2 ? '보통' : '많음');

/** 일간을 뺀 글자를 다섯 가지 힘으로 묶어 자리와 함께 센다. */
export function groupPositions(p: ConsultProfile): Record<DeityGroup, string[]> {
  const out: Record<DeityGroup, string[]> = { 비겁: [], 식상: [], 재성: [], 관성: [], 인성: [] };
  for (const x of p.pillars) {
    const stem = x.position === '일주' ? null : groupOf(x.stemDeity);
    const branch = groupOf(x.branchDeity);
    if (stem) out[stem].push(`${x.position} 위`);
    if (branch) out[branch].push(`${x.position} 아래`);
  }
  return out;
}

/**
 * 힘끼리의 작용 — 개수만 세면 같은 근거를 아무 고민에나 갖다 붙이게 된다. 실제로 있는 힘 사이의 작용만 적는다.
 * 많음은 3자리 이상, 적음은 1자리 이하.
 */
export function interactionLines(p: ConsultProfile): string[] {
  const pos = groupPositions(p);
  const n = (g: DeityGroup) => pos[g].length;
  const side = (g: DeityGroup) => sideOfGroup(p, g);
  const out: string[] = [];
  const add = (when: boolean, text: string) => when && out.push(text);
  add(n('식상') >= 3 && n('인성') <= 1, '식상 많음 + 인성 적음: 내보내는 만큼 채우지 못한다. 일이나 말을 늘릴수록 먼저 지친다.');
  add(n('식상') > 0 && side('인성') === '도움', '인성은 식상을 다스린다: 글로 정리한 것, 배운 틀, 도와주는 사람을 거치면 말과 벌이는 일이 알맞게 줄어든다.');
  add(n('식상') > 0 && n('재성') === 0, '식상은 있고 재성 없음: 만들고 알리는 데서 끝나고 값을 받고 챙기는 단계가 비기 쉽다.');
  add(n('식상') >= 3 && n('재성') === 1, '식상 많음 → 재성 한 자리: 벌이는 일은 여럿인데 돈으로 이어지는 길은 좁다. 여러 일보다 돈이 되는 한 가지에 모아야 남는다.');
  add(n('식상') >= 2 && n('관성') > 0, '식상은 관성과 부딪힌다: 규칙이나 윗사람의 압박을 받으면 말로 먼저 맞서기 쉽다.');
  add(n('비겁') >= 2 && n('재성') > 0, '비겁이 재성을 나눈다: 가까운 사람, 동업, 경쟁 때문에 돈이 갈라지기 쉽다. 몫과 한도를 먼저 정해야 한다.');
  add(n('재성') >= 3 && side('재성') === '부담', '재성 많음 + 부담: 챙길 돈과 일이 감당할 힘보다 크다. 규모를 키우기보다 맡을 양을 줄여야 남는다.');
  add(n('재성') > 0 && side('재성') === '부담' && side('인성') === '도움', '재성은 인성을 누른다: 돈이 급해지면 쉬는 일, 계약 검토, 주변의 조언을 먼저 건너뛰기 쉽다.');
  add(n('관성') >= 3 && side('관성') === '부담', '관성 많음 + 부담: 책임과 눈치가 먼저 와서 싫다는 말을 늦게 한다. 맡기 전에 한도를 정해야 한다.');
  add(n('관성') > 0 && n('인성') > 0 && side('인성') === '도움', '관성은 인성으로 이어진다: 정해진 규칙, 문서, 자격을 갖추면 책임이 짐이 아니라 나를 지키는 쪽으로 바뀐다.');
  add(n('인성') >= 3, '인성 많음: 알아보고 준비하는 시간이 길어져 시작이 늦다. 기한을 먼저 정해야 한다.');
  add(n('비겁') >= 3, '비겁 많음: 내 방식대로 하려는 힘이 세다. 함께 할 때는 결정권을 나눠 정해야 오래 간다.');
  add(n('관성') === 0, '관성 없음: 밖에서 정해 주는 기한과 규칙이 없으면 끝맺음이 늦어지기 쉽다.');
  return out;
}

/** 그 시기에 들어오는 두 힘을 까닭으로 적는다 — '인성(도움)·비겁(중립)' */
export function incomingText(p: ConsultProfile, r: { stemDeity: string; branchDeity: string }): string {
  const groups = [...new Set([groupOf(r.stemDeity), groupOf(r.branchDeity)].filter((g): g is DeityGroup => !!g))];
  return groups.map((g) => `${g}(${sideOfGroup(p, g)})`).join('·');
}

export function readingsText(p: ConsultProfile): string {
  const pos = groupPositions(p);
  const day = p.pillars.find((x) => x.position === '일주');
  const hour = p.pillars.find((x) => x.position === '시주');
  const male = p.gender === 'male';
  const spouse: DeityGroup = male ? '재성' : '관성';
  const child: DeityGroup = male ? '관성' : '식상';
  const brief = (g: DeityGroup) => `${g} ${pos[g].length ? `${pos[g].length}자리(${pos[g].join(', ')})` : '없음'}·${sideOfGroup(p, g)}`;
  const clashes = p.pillars.flatMap((a, i) =>
    p.pillars
      .slice(i + 1)
      .filter((b) => isChung(a.ganzhi[1], b.ganzhi[1]))
      .map((b) => `${a.position}(${PALACE[a.position]})와 ${b.position}(${PALACE[b.position]})`),
  );
  return [
    '[풀이 재료 — 다섯 가지 힘. 도움·부담은 이 사람에게 그런지이며 이미 계산된 값]',
    ...(Object.keys(pos) as DeityGroup[]).map(
      (g) => `${g}(${MEANING[g]}): ${pos[g].length}자리 ${AMOUNT(pos[g].length)}${pos[g].length ? ` — ${pos[g].join(', ')}` : ''} / ${sideOfGroup(p, g)}`,
    ),
    `자리의 뜻: ${(Object.keys(PALACE) as Array<keyof typeof PALACE>).map((k) => `${k}=${PALACE[k]}`).join(', ')}`,
    `서로 부딪히는 자리: ${clashes.join(' / ') || '없음'}`,
    ...(interactionLines(p).length ? ['[힘끼리의 작용 — 이 고민과 관계있는 한 가지를 골라 까닭으로 쓴다]', ...interactionLines(p)] : []),
    '[고민별로 먼저 볼 곳]',
    `돈·투자: ${brief('재성')}, 돈이 나뉘는 쪽 ${brief('비겁')}`,
    `사업·부업: 벌이는 힘 ${brief('식상')} → 돈으로 챙기는 힘 ${brief('재성')}, 버티는 힘 ${brief('인성')}`,
    `직장·승진·이직: ${brief('관성')}, 윗사람의 도움과 자격 ${brief('인성')}`,
    `동업·친구·형제: ${brief('비겁')}`,
    `배우자·연애: 배우자 자리 ${day ? `일주 아래 ${deityText(p, day.branchDeity)}` : '모름'}, 배우자를 뜻하는 ${brief(spouse)}`,
    `자녀: 자녀 자리 ${hour ? `시주 아래 ${deityText(p, hour.branchDeity)}` : '태어난 시간을 몰라 볼 수 없음'}, 자녀를 뜻하는 ${brief(child)}`,
    `문서·계약·공부·부모: ${brief('인성')}`,
  ].join('\n');
}
