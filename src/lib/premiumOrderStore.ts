// 리포트 생성 파이프가 공유하는 타입 정의.
// (레거시 Firestore premiumOrders 주문 흐름은 제거됨 — 이 파일은 이제 타입 전용이다.)

export interface LifeEvent {
  year: number;
  description: string;
}

export type ProductType = 'premium' | 'yearly2026' | 'jobCareer' | 'loveMarriage' | 'yearly2027' | 'diary2027' | 'calendar2027' | 'compat';

export interface ReportInputData {
  name: string;
  gender: 'M' | 'F';
  birthDate: string;
  birthTime: string;
  isLunar: boolean;
  isLeap: boolean;
  unknownTime: boolean;
  concern: string;
  interest: string;
  reportLevel: 'basic' | 'advanced' | 'both';
  lifeEvents: LifeEvent[];
  adminNotes: string;
  productType?: ProductType;
  currentJob?: string;
  workHistory?: string;
  relationshipStatus?: string;
  /** 궁합 리포트의 상대 — 계산에만 쓰고 프롬프트에는 넣지 않는다(간지만 들어간다). */
  partner?: ReportPartnerBirth;
}

/** 상대의 생년월일시. 이름은 받지 않는다. */
export interface ReportPartnerBirth {
  gender: 'M' | 'F';
  birthDate: string;
  birthTime: string;
  isLunar: boolean;
  isLeap: boolean;
  unknownTime: boolean;
}

export interface ReportSection {
  id: string;
  title: string;
  summary: string;
  content: string;
  daeunBlocks?: DaeunBlock[];
}

export interface DaeunBlock {
  label: string;
  startAge: number;
  endAge: number;
  content: string;
  lifeEvents: LifeEvent[];
}
