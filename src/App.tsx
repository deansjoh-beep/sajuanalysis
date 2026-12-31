import { SpaLink } from './components/SpaLink';
import { catalogItem, type CatalogId } from './lib/productCatalog';
import React, { Suspense, useState, useEffect, useRef, useMemo, useCallback } from "react";
import { GoogleGenAI, Type } from "@google/genai";
import { 
  Send, 
  User, 
  Sparkles, 
  RefreshCw, 
  MessageCircle,
  FileText,
  LayoutDashboard,
  Compass,
  Calendar,
  Clock,
  ChevronRight,
  ChevronDown,
  Info,
  Database,
  Lock,
  Puzzle,
  Bot,
  BookOpen,
  Zap,
  Cpu,
  Waves,
  Download,
  Mail,
  Check,
  Mic,
  ExternalLink,
  Ticket,
  Gift,
  Star
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { getSajuData, getDaeunData, calculateYongshin, hanjaToHangul, elementMap, yinYangMap, calculateDeity, calculateGyeok, getSipseung, getShinsal, getGongmang, getYangin, getCheoneulGuiin, isWonjin, isGoegang, isHyeong, isPa, isHae, isChung, getYukhap, getMunchang, getHakdang } from "./utils/saju";
import { SUGGESTED_QUESTIONS, CATEGORIES, BASIC_CHAT_CATEGORIES, BASIC_CATEGORY_QUESTION_POOL } from "./constants/questions";
import { TAEKIL_CATEGORY_FORM_FIELDS } from "./constants/taekil";
import { GLASS_TAB_BG_CLASS, GLASS_PANEL_CLASS, GLASS_PANEL_STRONG_CLASS, TAB_TRANSITION } from "./constants/styles";
import { BlogPost } from "./constants/blog";
import { Newspaper, ArrowLeft, Trash2, Briefcase } from "lucide-react";
import { BlogMediaAsset } from "./components/BlogMediaLibrary";
import { ChatTabContent } from "./components/tabs/ChatTabContent";
import { TaekilTabContent } from "./components/tabs/TaekilTabContent";
import WelcomeTab from "./components/tabs/WelcomeTab";
import type { CheckoutAsk } from "./components/welcome/QnaHome";
import ManseTab from "./components/tabs/ManseTab";
import { useChatTabState, isTextMessage } from "./hooks/useChatTabState";
import { useReportTabState } from "./hooks/useReportTabState";
import { useTaekilTabState } from "./hooks/useTaekilTabState";
import { useChatTabActions } from "./hooks/useChatTabActions";
import { useTaekilTabActions } from "./hooks/useTaekilTabActions";
import { useChatSendAction } from "./hooks/useChatSendAction";
import { useReportGenerationAction } from "./hooks/useReportGenerationAction";
import { useAdminAuthActions } from "./hooks/useAdminAuthActions";
import { useBlogTabState } from "./hooks/useBlogTabState";

import { SAJU_GUIDELINE, CONSULTING_GUIDELINE, REPORT_GUIDELINE, BASIC_CONSULTING_GUIDELINE, ADVANCED_CONSULTING_GUIDELINE, BASIC_REPORT_GUIDELINE, ADVANCED_REPORT_GUIDELINE } from "./constants/guidelines";
import { AdminPage, GUIDELINE_KEYS } from "./components/admin/AdminPage";
import { getSeoulTodayParts } from "./lib/seoulDateGanji";
import { getModelTelemetrySnapshot, clearModelTelemetry } from "./lib/modelTelemetry";
import { parseModelErrorPayload, isRetryableModelError, isModelSelectionError, runWithModelRetry, waitMs } from "./lib/modelUtils";
import { db, auth, ref, uploadBytes, getDownloadURL, listAll, storage } from "./firebase";
import { 
  collection, 
  updateDoc, 
  onSnapshot, 
  query, 
  orderBy, 
  getDocFromServer, 
  increment,
  doc,
  getDoc
} from "firebase/firestore";
import { onAuthStateChanged, User as FirebaseUser } from "firebase/auth";
import ComingSoon from "./components/ComingSoon";

const FiveElementsPieChart = React.lazy(() => import("./components/FiveElementsPieChart"));
const LazyBlogTab = React.lazy(() => import("./components/tabs/BlogTab").then((mod) => ({ default: mod.BlogTab })));
const LazyCodeLookupTab = React.lazy(() => import("./components/tabs/CodeLookupTab"));
const LazyCheckoutTab = React.lazy(() => import("./components/tabs/CheckoutTab"));
const LazyDiaryTab = React.lazy(() => import("./components/tabs/DiaryTab"));
const LazyReviewsTab = React.lazy(() => import("./components/tabs/ReviewsTab"));
const LazyFreeTab = React.lazy(() => import("./components/tabs/FreeTab"));

// 리포트 구매·조회 탭 정식 오픈(무료 개방). 상품별 개방 여부는 db/productAccess.ts가 관리한다.
// 전체를 다시 "준비 중"으로 닫으려면 true로 되돌린다.
const REPORTS_COMING_SOON = false;

// 라우트/Gemini/관리자/Firestore 에러/블로그 헬퍼/타입/renderChatPlainText
// 는 모두 전용 모듈로 분리됨. (App.tsx 슬림화)
import { isAdminRoute, isReportMakerRoute, isPremiumE2EMode } from "./lib/routes";
import {
  proxyGenerateContent,
  getPreferredGeminiModels,
} from "./lib/geminiClient";
import {
  normalizeEmail,
  normalizeEmailForCompare,
  getAllowedAdminEmails,
} from "./lib/adminAuth";
import { handleFirestoreError } from "./lib/firestoreErrors";
import { stripRichText, createDefaultNewPost } from "./lib/blogHelpers";
import { parseBlogPath } from "./lib/blogRoutes";
import type {
  Guidelines,
  UserData,
  SuggestionSource,
} from "./types/app";
import { DEFAULT_USER_DATA } from "./types/app";
import { clearPurchaseDraft } from "./lib/purchaseDraft";
import { birthInputError } from "./utils/birthDate";
import { loadStoredUserData, saveStoredUserData, clearStoredUserData } from "./lib/userDataStorage";
import type { TeaserInput } from "./lib/landingTeaser";
import { renderChatPlainText } from "./components/chat/renderChatPlainText";

const LazyPremiumReportMakerPage = React.lazy(() => import("./components/admin/PremiumReportMakerPage").then((mod) => ({ default: mod.PremiumReportMakerPage })));
const LazyReportTabContent = React.lazy(() => import("./components/tabs/ReportTabContent").then((mod) => ({ default: mod.ReportTabContent })));
const LazyGuideTabContent = React.lazy(() => import("./components/tabs/GuideTabContent").then((mod) => ({ default: mod.GuideTabContent })));
import { ReviewModal, type ReviewSource } from "./components/ReviewModal";
import { useReviewsRoute } from "./hooks/useReviewsRoute";
import { isReviewsPath } from "./lib/reviews";
import { LoginModal } from "./components/auth/LoginModal";
import { MemberButton } from "./components/auth/MemberButton";
import { upsertMemberProfile, saveMemberSaju } from "./lib/memberStore";
import { logoutMember, completeKakaoLogin } from "./lib/memberAuth";
import { buildChatSaju } from "./lib/consult/profile";
import { CONSULT_OPEN } from "./lib/consult/plan";
import { clearConsultCodes, rememberConsultCode, startConsultByBirth, startConsultByCode, type ConsultSession } from "./lib/consult/session";
import { buildMyeongsikFromBirth, myeongsikMatches } from "./lib/buildMyeongsik";
import { userDataToBirthForm } from "./components/BirthInputFields";

const App: React.FC = () => {
  // 관리자 라우트 감지 (마운트 시 1회)
  const [showAdminPage, setShowAdminPage] = useState(isAdminRoute);
  // 리포트 제작 라우트 감지 (마운트 시 1회)
  const [showReportMakerPage] = useState(isReportMakerRoute);

  // Navigation
  const [activeTab, setActiveTab] = useState<"welcome" | "dashboard" | "taekil" | "chat" | "report" | "guide" | "blog" | "daily" | "lookup" | "checkout" | "diary" | "diaryOnly" | "calendar" | "free" | "reviews">(
    // 토스 결제 후 successUrl/failUrl로 복귀하면 결제 탭에서 승인 처리를 이어받는다.
    typeof window !== "undefined" && /[?&]checkout=(return|fail)/.test(window.location.search) ? "checkout"
      // 운세 캘린더 상품 페이지(/calendar) — 결제 복귀·정보 입력 링크도 같은 경로(/calendar?diary=…, /calendar#info=)
      : typeof window !== "undefined" && /^\/calendar(\/|$)/.test(window.location.pathname) ? "calendar"
      // 운세다이어리 단품(/diary-only) — 결제 복귀도 같은 경로라 /diary 보다 먼저 본다
      : typeof window !== "undefined" && /^\/diary-only(\/|$)/.test(window.location.pathname) ? "diaryOnly"
      // 무료 사주·일진 캘린더(/free)
      : typeof window !== "undefined" && /^\/free(\/|$)/.test(window.location.pathname) ? "free"
      // 전체 후기(/reviews)
      : typeof window !== "undefined" && isReviewsPath(window.location.pathname) ? "reviews"
      // 신년운세 종합 묶음 상품 페이지(/diary) · 결제 복귀(?diary=return|fail) · 정보 입력 링크(/diary#info=)
      : typeof window !== "undefined" && (/^\/diary(\/|$)/.test(window.location.pathname) || /[?&]diary=(return|fail)/.test(window.location.search)) ? "diary"
      // 블로그 목록·글(/blog, /blog/:id) — 글 선택은 useBlogTabState 가 주소를 보고 한다
      : typeof window !== "undefined" && parseBlogPath(window.location.pathname).isBlog ? "blog"
      : "welcome"
  );
  // 랜딩 상품 카드에서 고른 상품 — "사용자가 명시적으로 고른 것"만 담는다(1회성).
  // ⚠️ 기본값을 특정 상품으로 두면 안 된다. 그러면 아무것도 고르지 않고 네비 '리포트 구매'로
  //    들어온 경우와 구분되지 않아 구매 탭이 선택 화면을 건너뛴다(2026-07 평생 사주 무료 오픈 때 발생).
  const [orderProductType, setOrderProductType] = useState<CatalogId | null>(() => {
    // 상품 바로가기 주소(?tab=checkout&product=…) — 다이어리·캘린더는 전용 페이지 주소를 쓴다
    const item = typeof window !== 'undefined' ? catalogItem(new URLSearchParams(window.location.search).get('product')) : null;
    return item && !item.kind ? item.id : null;
  });
  // 리포트 생성 완료 시 조회 탭이 자동 조회할 코드 (CheckoutTab onReportReady → CodeLookupTab initialCode)
  /** 첫 화면에서 받은 질문과 상대 정보 — 구매 화면이 한 번 읽고 비운다 */
  const [checkoutAsk, setCheckoutAsk] = useState<CheckoutAsk | null>(null);
  const [lookupAutoCode, setLookupAutoCode] = useState<string | null>(null);
  const [guideSubPage, setGuideSubPage] = useState<"main" | "privacy" | "terms" | "refund" | "about" | "contact" | "taekil">("main");
  // 첫 화면의 대답에서 구매로 온 손님이 뒤로 가면 읽던 대답으로 돌려보낸다(QnaHome이 단계를 기억한다).
  useEffect(() => {
    if (activeTab !== 'checkout') return;
    const back = (e: PopStateEvent) => { if (typeof e.state?.qna === 'number' && !e.state.buying) setActiveTab('welcome'); };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, [activeTab]);
  // 구매 도중 처리방침을 열었을 때 되돌아갈 구매 탭
  const [purchaseReturnTab, setPurchaseReturnTab] = useState<typeof activeTab | null>(null);
  useEffect(() => {
    if (activeTab !== 'guide') setPurchaseReturnTab(null);
  }, [activeTab]);
  const openPrivacyFromPurchase = () => {
    setPurchaseReturnTab(activeTab);
    setGuideSubPage('privacy');
    setActiveTab('guide');
  };
  const isDarkMode = false;
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  // 후기 작성 진입점 — reviews.sourcePage로 저장돼 동선별 유입을 집계하는 근거가 된다.
  const [reviewSource, setReviewSource] = useState<ReviewSource>('header');
  const openReviewModal = useCallback((source: ReviewSource) => {
    setReviewSource(source);
    setReviewModalOpen(true);
  }, []);
  const [reviewsRefreshKey, setReviewsRefreshKey] = useState(0);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  // State
  // 재방문 시 이전에 입력한 생년월일시 복원 (이 브라우저 localStorage에만 보관 — 서버 미전송)
  const [userData, setUserData] = useState<UserData>(() => loadStoredUserData() ?? { ...DEFAULT_USER_DATA });
  // 기본값 그대로면 저장하지 않는다 — 실제 입력만 보관 (StrictMode 이중 실행에도 안전).
  useEffect(() => {
    if (JSON.stringify(userData) === JSON.stringify(DEFAULT_USER_DATA)) return;
    saveStoredUserData(userData);
  }, [userData]);
  const [sajuResult, setSajuResult] = useState<any[]>([]);
  const [daeunResult, setDaeunResult] = useState<any[]>([]);
  const [selectedDaeunIdx, setSelectedDaeunIdx] = useState<number | null>(null);
  const [yongshinResult, setYongshinResult] = useState<any>(null);
  const [gyeokResult, setGyeokResult] = useState<any>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStep, setAnalysisStep] = useState(0);

  // 지침 기본 하드코딩값
  const defaultGuidelines: Record<string, string> = {
    saju: SAJU_GUIDELINE,
    consulting: CONSULTING_GUIDELINE,
    basicConsulting: BASIC_CONSULTING_GUIDELINE,
    advancedConsulting: ADVANCED_CONSULTING_GUIDELINE,
    report: REPORT_GUIDELINE,
    basicReport: BASIC_REPORT_GUIDELINE,
    advancedReport: ADVANCED_REPORT_GUIDELINE,
  };

  const [guidelines, setGuidelines] = useState<Guidelines | null>({
    saju: SAJU_GUIDELINE,
    consulting: CONSULTING_GUIDELINE,
    report: REPORT_GUIDELINE
  });
  const [guidelinesError, setGuidelinesError] = useState<string | null>(null);
  // 가이드 페이지 커스텀 콘텐츠 (Firestore)
  const [guideAboutContent, setGuideAboutContent] = useState<string>('');
  const [guideTermsContent, setGuideTermsContent] = useState<string>('');
  const [guidePrivacyContent, setGuidePrivacyContent] = useState<string>('');
  const [guideContactContent, setGuideContactContent] = useState<string>('');
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const {
    messages,
    setMessages,
    consultationMode,
    setConsultationMode,
    basicSelectedCategory,
    setBasicSelectedCategory,
    basicAskedByCategory,
    setBasicAskedByCategory,
    selectedCategory,
    setSelectedCategory,
    refreshKey,
    setRefreshKey,
    input,
    setInput,
    loading,
    setLoading,
    modeNotice,
    setModeNotice,
    isListening,
    setIsListening,
    voiceStatusMessage,
    setVoiceStatusMessage,
    activeCode,
    setActiveCode,
    activeChatRequestIdRef,
    consultationModeRef,
    preservedChatContextRef,
    modeNoticeTimerRef,
    recognitionRef
  } = useChatTabState(BASIC_CHAT_CATEGORIES[0]);

  const {
    reportContent,
    setReportContent,
    isPrinting,
    setIsPrinting
  } = useReportTabState();

  // 상담 중인 고객의 기본정보 — 상담 화면은 만세력 화면 상태(sajuResult)가 아니라 이것만 본다.
  const [consult, setConsult] = useState<ConsultSession | null>(null);
  const chatSaju = useMemo(() => (consult ? buildChatSaju(consult.myeongsik) : null), [consult]);

  const taekilState = useTaekilTabState(TAEKIL_CATEGORY_FORM_FIELDS);
  
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const daeunScrollRef = useRef<HTMLDivElement>(null);
  const currentSeoulYear = getSeoulTodayParts().year;

  // 대운 스크롤: 현재 대운을 화면 중앙으로
  const scrollDaeunToCenter = useCallback(() => {
    if (!daeunScrollRef.current || daeunResult.length === 0) return;
    const currentAge = currentSeoulYear - parseInt(userData.birthYear); // 만 나이(연 나이) — 대운 startAge와 동일 기준
    const activeIndex = daeunResult.findIndex((dy: any, i: number) =>
      currentAge >= dy.startAge && (i === daeunResult.length - 1 || currentAge < daeunResult[i + 1].startAge)
    );
    if (activeIndex === -1) return;
    const container = daeunScrollRef.current;
    const el = container?.children[activeIndex] as HTMLElement | undefined;
    if (container && el) {
      const scrollLeft = el.offsetLeft - container.offsetWidth / 2 + el.offsetWidth / 2;
      container.scrollTo({ left: scrollLeft, behavior: 'smooth' });
    }
  }, [daeunResult, userData.birthYear, currentSeoulYear]);

  useEffect(() => {
    if (activeTab === "dashboard" && daeunResult.length > 0) {
      // 탭 전환/분석 완료 후 여유를 두고 스크롤
      const t1 = setTimeout(scrollDaeunToCenter, 400);
      const t2 = setTimeout(scrollDaeunToCenter, 900); // 렌더링 완료 보장
      return () => { clearTimeout(t1); clearTimeout(t2); };
    }
  }, [activeTab, daeunResult, scrollDaeunToCenter]);

  const [showInlineSuggestions, setShowInlineSuggestions] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const allowedAdminEmails = getAllowedAdminEmails();
  const premiumE2EMode = isPremiumE2EMode();
  const e2eAdminUser = useMemo(
    () => ({ uid: 'e2e-admin', email: 'e2e-admin@test.local' } as FirebaseUser),
    []
  );
  const effectiveUser = premiumE2EMode ? (user ?? e2eAdminUser) : user;
  const effectiveIsAdmin = premiumE2EMode ? true : isAdmin;
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [suggestionsError, setSuggestionsError] = useState<string | null>(null);
  const [suggestionsSource, setSuggestionsSource] = useState<SuggestionSource>(null);
  const [aiSuggestionRequestCount, setAiSuggestionRequestCount] = useState(0);
  const suggestionCacheRef = useRef<Record<string, { questions: string[]; source: SuggestionSource; createdAt: number }>>({});
  const activeSuggestionRequestIdRef = useRef(0);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
    };
  }, []);

  // 외부 진입 처리: 탭 딥링크(?tab=...) + 정책 페이지 딥링크(?policy=refund) + 카카오 로그인 콜백(?code=)
  // ⚠️ ?tab=checkout(상품 페이지)·?policy=refund(취소·환불 정책)는 PG 심사에서 요구하는 직접 접속 URL이다.
  //    탭 이름을 바꾸거나 허용 목록에서 빼면 심사 제출 URL이 깨진다.
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);

      // 카카오 로그인 콜백
      const code = params.get('code');
      if (code) {
        completeKakaoLogin(code)
          .catch((e) => console.warn('[kakao] login failed:', e?.message || e))
          .finally(() => {
            const url = new URL(window.location.href);
            url.searchParams.delete('code');
            url.searchParams.delete('state');
            window.history.replaceState({}, '', url.pathname + url.search + url.hash);
          });
        return;
      }

      // 정책 페이지 딥링크 (?policy=refund|terms|privacy|about|contact)
      const policy = params.get('policy');
      const allowedPolicies = ['refund', 'terms', 'privacy', 'about', 'contact'] as const;
      if (policy && (allowedPolicies as readonly string[]).includes(policy)) {
        setGuideSubPage(policy as (typeof allowedPolicies)[number]);
        setActiveTab('guide');
        return;
      }

      // 푸시 알림 딥링크 + 외부 제출용 직접 접속 URL
      // 'daily'(오늘의 운세)는 탭 미배선 상태 — 렌더 분기가 생기기 전까지 허용하면 빈 화면이 되므로 제외.
      // (과거 푸시의 ?tab=daily 링크는 기본 탭인 랜딩으로 폴백된다)
      const tab = params.get('tab');
      const allowed = ['welcome', 'dashboard', ...(CONSULT_OPEN ? ['chat'] : []), 'report', 'guide', 'blog', 'checkout', 'lookup', 'taekil', 'diary', 'diaryOnly', 'calendar', 'free', 'reviews'];
      if (tab && allowed.includes(tab)) {
        setActiveTab(tab as any);
      }
      // 다이어리 안내 메일의 사주 코드 링크(?tab=lookup#code=XX-XXXXXX) — 코드는 fragment 로만 받아
      // 서버 로그·Referer 에 남지 않게 하고, 읽은 즉시 주소창에서 지운다.
      const hashCode = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('code');
      if (tab === 'lookup' && hashCode && /^[A-Za-z0-9]{2}-[A-Za-z0-9]{6}$/.test(hashCode)) {
        setLookupAutoCode(hashCode.toUpperCase());
        window.history.replaceState({}, '', window.location.pathname + window.location.search);
      }
    } catch {
      // 무시
    }
  }, []);

  // Firebase Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      const comparableUserEmail = normalizeEmailForCompare(firebaseUser?.email);
      const adminEmailSet = new Set(getAllowedAdminEmails().map((email) => normalizeEmailForCompare(email)));
      const adminMatched = adminEmailSet.has(comparableUserEmail);

      setUser(firebaseUser);
      setIsAdmin(adminMatched);

      // 로그인 상태가 복원되면 회원 프로필을 동기화 (최초 로그인 시 생성, 재방문 시 lastLoginAt 갱신)
      if (firebaseUser) {
        upsertMemberProfile(firebaseUser).catch((err) =>
          console.warn('[member] profile upsert skipped:', err?.message || err),
        );
      }
    });
    return () => unsubscribe();
  }, []);

  useReviewsRoute(activeTab, setActiveTab);
  const blogTab = useBlogTabState({
    activeTab,
    setActiveTab,
    user,
    isAdmin,
    handleFirestoreError,
    stripRichText,
    createDefaultNewPost
  });

  const handleReset = () => {
    if (window.confirm("입력하신 생년월일과 이 브라우저에 보관된 정보를 지울까요? 지우면 되돌릴 수 없습니다.")) {
      clearStoredUserData();
      clearConsultCodes();
      activeChatRequestIdRef.current += 1;
      setConsult(null);
      setActiveCode(null);
      clearPurchaseDraft();
      setUserData({ ...DEFAULT_USER_DATA });
      setMessages([]);
      setSajuResult([]);
      setDaeunResult([]);
      setYongshinResult(null);
      setGyeokResult(null);
      preservedChatContextRef.current = [];
      setReportContent(null);
      setActiveTab("welcome");
      setInput("");
      setLoading(false);
      setIsAnalyzing(false);
      setAnalysisStep(0);
      setAiSuggestionRequestCount(0);
    }
  };

  // Firestore에서 지침 로드 (관리자가 저장한 값 우선 적용)
  useEffect(() => {
    const loadGuidelinesFromFirestore = async () => {
      const keyMap: Record<string, keyof Guidelines> = {
        [GUIDELINE_KEYS.saju]: 'saju',
        [GUIDELINE_KEYS.consulting]: 'consulting',
        [GUIDELINE_KEYS.report]: 'report',
      };

      const updates: Partial<Guidelines> = {};
      for (const [firestoreKey, guidelineField] of Object.entries(keyMap)) {
        try {
          const snap = await getDoc(doc(db, 'system_config', firestoreKey));
          if (snap.exists()) {
            const content = snap.data()?.content;
            if (content && typeof content === 'string' && content.trim()) {
              updates[guidelineField] = content;
            }
          }
        } catch {
          // 로드 실패 시 하드코딩 기본값 유지
        }
      }

      if (Object.keys(updates).length > 0) {
        setGuidelines(prev => prev ? { ...prev, ...updates } : prev);
      }

      // 가이드 서브페이지 커스텀 콘텐츠 로드
      const guidePageKeys: { key: string; setter: (v: string) => void }[] = [
        { key: GUIDELINE_KEYS.guideAbout, setter: setGuideAboutContent },
        { key: GUIDELINE_KEYS.guideTerms, setter: setGuideTermsContent },
        { key: GUIDELINE_KEYS.guidePrivacy, setter: setGuidePrivacyContent },
        { key: GUIDELINE_KEYS.guideContact, setter: setGuideContactContent },
      ];
      await Promise.all(guidePageKeys.map(async ({ key, setter }) => {
        try {
          const snap = await getDoc(doc(db, 'system_config', key));
          if (snap.exists()) {
            const content = snap.data()?.content;
            if (typeof content === 'string') setter(content);
          }
        } catch {
          // 무시
        }
      }));
    };

    loadGuidelinesFromFirestore();
  }, []);

  // 관리자 지침 변경 핸들러 (AdminPage에서 저장 후 실시간 반영)
  const handleGuidelinesChange = useCallback((key: string, value: string) => {
    if (key === 'saju') setGuidelines(prev => prev ? { ...prev, saju: value } : prev);
    else if (key === 'consulting') setGuidelines(prev => prev ? { ...prev, consulting: value } : prev);
    else if (key === 'report') setGuidelines(prev => prev ? { ...prev, report: value } : prev);
    else if (key === 'guideAbout') setGuideAboutContent(value);
    else if (key === 'guideTerms') setGuideTermsContent(value);
    else if (key === 'guidePrivacy') setGuidePrivacyContent(value);
    else if (key === 'guideContact') setGuideContactContent(value);
  }, []);

  // Auto scroll
  // Force rebuild
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    setShowInlineSuggestions(false);
  }, [messages.length]);

  // 사주 계산에 실제로 쓰이는 필드만의 시그니처 — 같은 생년월일시면 재계산(및 상담 초기화)을 건너뛴다.
  const birthSignature = (d: UserData) =>
    [d.birthYear, d.birthMonth, d.birthDay, d.unknownTime ? 'x' : `${d.birthHour}:${d.birthMinute}`, d.calendarType, d.gender].join('|');
  const lastAnalyzedRef = useRef<string>('');

  // Saju Calculation Trigger — 랜딩 티저(handleTeaserToManse)·리포트 구매(silent)가 공유.
  // silent: 연출·탭 이동 없이 계산만 수행(리포트 구매에서 입력한 생년월일시를 상담·만세력에 재사용).
  const runAnalysis = async (data: UserData, opts: { silent?: boolean } = {}) => {
    const silent = opts.silent === true;
    if (!silent) {
      setIsAnalyzing(true);
      setAnalysisStep(0);
    }

    try {
      if (!silent) {
        const steps = [
          "천문 데이터를 분석하고 있습니다...",
          "사주 팔자를 산출하고 있습니다...",
          "대운의 흐름을 파악하고 있습니다...",
          "현대적 해석을 준비하고 있습니다..."
        ];

        for (let i = 0; i < steps.length; i++) {
          setAnalysisStep(i);
          await new Promise(resolve => setTimeout(resolve, 800));
        }
      }

      const dateStr = `${data.birthYear}-${data.birthMonth.padStart(2, '0')}-${data.birthDay.padStart(2, '0')}`;
      const timeStr = data.unknownTime ? '12:00' : `${data.birthHour.padStart(2, '0')}:${data.birthMinute.padStart(2, '0')}`;
      const isLunar = data.calendarType !== 'solar';
      const isLeap = data.calendarType === 'leap';

      const result = getSajuData(dateStr, timeStr, isLunar, isLeap, data.unknownTime);
      const daeun = getDaeunData(dateStr, timeStr, isLunar, isLeap, data.gender, data.unknownTime);
      const yongshin = calculateYongshin(result);
      const gyeok = calculateGyeok(result);

      setSajuResult(result);
      setDaeunResult(daeun);
      // 현재 대운 자동 선택
      {
        const age = currentSeoulYear - parseInt(data.birthYear); // 만 나이 기준
        const idx = daeun.findIndex((dy: any, i: number) =>
          age >= dy.startAge && (i === daeun.length - 1 || age < daeun[i + 1].startAge)
        );
        setSelectedDaeunIdx(idx >= 0 ? idx : 0);
      }
      setYongshinResult(yongshin);
      setGyeokResult(gyeok);
      // 다른 사람의 정보로 바뀌면 상담은 처음 화면(정보 확인)부터 다시 시작한다
      if (lastAnalyzedRef.current !== birthSignature(data)) closeConsult();
      lastAnalyzedRef.current = birthSignature(data);

      // 로그인한 회원이면 사주 프로필을 저장 → 개인화에 사용
      if (user) {
        saveMemberSaju(user.uid, {
          name: data.name,
          birthYear: data.birthYear,
          birthMonth: data.birthMonth,
          birthDay: data.birthDay,
          birthHour: data.birthHour,
          birthMinute: data.birthMinute,
          calendarType: data.calendarType,
          gender: data.gender,
          unknownTime: data.unknownTime,
        }).catch((e) => console.warn('[member] saju save skipped:', e?.message || e));
      }

      setReportContent(null);
      setConsultationMode('basic');
      consultationModeRef.current = 'basic';
      if (!silent) {
        setActiveTab("dashboard");
      }

      // Reset chat with context
      if (consultationMode === 'basic') {
        setBasicSelectedCategory(BASIC_CHAT_CATEGORIES[0]);
        setBasicAskedByCategory({});
      } else {
        setRefreshKey(prev => prev + 1);
      }
      setAiSuggestionRequestCount(0);
      preservedChatContextRef.current = [];
      // 빈 상태로 두면 상담 탭 진입 시 오프닝(명식 카드 + 시나리오 버튼)이 인사를 대신한다.
      setMessages([]);
    } catch (err: any) {
      console.error("Analysis error:", err);
      if (!silent) alert("사주 분석 중 오류가 발생했습니다. 입력 정보를 확인해 주세요.");
    } finally {
      if (!silent) setIsAnalyzing(false);
    }
  };

  // 랜딩 티저 입력 → 전역 UserData 머지 (이름은 선택 입력 — 비어 있으면 기존 값 유지)
  const mergeTeaserInput = (t: TeaserInput): UserData => ({
    ...userData,
    name: t.name.trim() || userData.name,
    birthYear: t.birthYear,
    birthMonth: t.birthMonth,
    birthDay: t.birthDay,
    birthHour: t.unknownTime ? userData.birthHour : t.birthHour,
    birthMinute: '0',
    calendarType: t.calendarType,
    gender: t.gender,
    unknownTime: t.unknownTime,
  });

  // 랜딩 티저 → 만세력 직행
  const handleTeaserToManse = (t: TeaserInput) => {
    const merged = mergeTeaserInput(t);
    setUserData(merged);
    void runAnalysis(merged);
  };

  // 티저 입력 전역 머지 (제출 시·결제 직행 시 공용) — 결제 폼 프리필과 브라우저 보관의 소스.
  // 사주 계산은 하지 않는다 (만세력 직행은 handleTeaserToManse, 결제는 onBirthConfirmed가 silent 수행).
  const handleTeaserToCheckout = (t: TeaserInput) => {
    setUserData(mergeTeaserInput(t));
  };

  // 리포트 구매에서 생년월일시 확정 → 상담·만세력에서 재입력 없이 그대로 사용.
  // 같은 명식이면 재계산(과 그에 따른 상담 초기화)을 건너뛴다.
  const handleCheckoutBirthConfirmed = (u: UserData) => {
    setUserData(u);
    if (birthSignature(u) !== lastAnalyzedRef.current) {
      void runAnalysis(u, { silent: true });
    }
  };

  const resetChat = () => {
    activeChatRequestIdRef.current += 1;
    setLoading(false);
    setInput('');
    setMessages([]);
    preservedChatContextRef.current = [];
    setBasicAskedByCategory({});
    setAiSuggestionRequestCount(0);
  };

  const closeConsult = () => {
    setConsult(null);
    setActiveCode(null);
    resetChat();
  };

  const openConsult = (session: ConsultSession) => {
    resetChat();
    setConsult(session);
    setActiveCode(session.codeInfo);
  };

  /** 상담 시작 — 생년월일시로. 실패하면 화면에 보일 문장을 돌려준다. */
  const handleConsultWithBirth = async (u: UserData): Promise<string | null> => {
    const birthError = birthInputError(u);
    if (birthError) return birthError;
    const res = await startConsultByBirth(u);
    if (res.ok === false) return res.message;
    setUserData(u);
    // 만세력 화면도 같은 정보로 맞춘다(같은 정보면 건너뜀)
    if (birthSignature(u) !== lastAnalyzedRef.current) await runAnalysis(u, { silent: true });
    openConsult(res.session);
    return null;
  };

  /** 상담 시작 — 사주 코드로. 같은 사람의 상담 중이면 대화를 이어 간다. */
  const handleConsultWithCode = async (code: string): Promise<string | null> => {
    const res = await startConsultByCode(code);
    if (res.ok === false) return res.message;
    if (consult && myeongsikMatches(consult.myeongsik, res.session.myeongsik)) {
      setConsult({ ...res.session, name: consult.name });
      setActiveCode(res.session.codeInfo);
      setMessages((prev) => [...prev, { role: 'model', text: '코드를 확인했습니다. 이어서 질문해 주세요.' }]);
    } else {
      openConsult(res.session);
    }
    return null;
  };

  // 리포트 생성 완료 → 조회 탭으로 자동 이동, 코드 자동 조회(클릭 없이 표시)
  const handleReportReady = (code: string) => {
    // 이 사주로 상담하면 방금 받은 코드(추가 질문 포함)를 이어 쓴다
    try {
      rememberConsultCode(buildMyeongsikFromBirth(userDataToBirthForm(userData)), code);
      setConsult(null);
      setActiveCode(null);
    } catch {
      // 코드는 화면에 보이므로 상담에서 직접 입력할 수 있다
    }
    setLookupAutoCode(code);
    setActiveTab('lookup');
  };

  const pickRandomQuestions = (source: string[], count: number, exclude: string[] = []) => {
    const excluded = new Set(exclude);
    const filtered = source.filter(q => !excluded.has(q));
    const base = filtered.length >= count ? filtered : source;
    return [...base].sort(() => 0.5 - Math.random()).slice(0, Math.min(count, base.length));
  };

  const getBasicCategorySuggestions = (category: string, exclude: string[] = []) => {
    const pool = BASIC_CATEGORY_QUESTION_POOL[category] || [];
    if (pool.length === 0) return [];
    return pickRandomQuestions(pool, 3, exclude);
  };

  const chatGender = consult ? (consult.myeongsik.gender === 'male' ? 'M' : 'F') : userData.gender;

  const getCurrentAgeGroup = () => {
    const currentYear = new Date().getFullYear();
    const birthYear = consult?.myeongsik.birthYear ?? parseInt(userData.birthYear);
    const age = currentYear - birthYear + 1;

    if (age >= 70) return '70대↑';
    if (age >= 60) return '60대';
    if (age >= 50) return '50대';
    if (age >= 40) return '40대';
    if (age >= 30) return '30대';
    if (age >= 20) return '20대';
    return '10대';
  };

  const getProfileCategoryQuestions = () => {
    const ageGroup = getCurrentAgeGroup();
    const genderKey = chatGender === 'M' ? '남' : '여';
    const groupData = SUGGESTED_QUESTIONS[ageGroup as keyof typeof SUGGESTED_QUESTIONS];
    const genderData = groupData?.[genderKey as keyof typeof groupData];
    const categoryQuestions = genderData?.[selectedCategory as keyof typeof genderData] as string[] | undefined;
    return categoryQuestions || [];
  };

  const extractQuestionsFromModelText = (rawText: string, exclude: string[]) => {
    const safeText = String(rawText || '').trim();
    if (!safeText) return [];

    const excluded = new Set(exclude.map((q) => q.trim()));
    let questions: string[] = [];

    const arrayMatch = safeText.match(/\[[\s\S]*\]/);
    if (arrayMatch) {
      try {
        const parsed = JSON.parse(arrayMatch[0]);
        if (Array.isArray(parsed)) {
          questions = parsed.map((item) => String(item || '').trim());
        }
      } catch {
        // fallback parser below
      }
    }

    if (questions.length === 0) {
      questions = safeText
        .split('\n')
        .map((line) => line.replace(/^\s*[-*\d.)]+\s*/, '').trim())
        .filter(Boolean);
    }

    const deduped = Array.from(new Set(questions))
      .filter((q) => q.length >= 6 && q.length <= 80)
      .filter((q) => !excluded.has(q));

    return deduped.slice(0, 3);
  };

  const generateDynamicSuggestions = useCallback(async () => {
    if (activeTab !== 'chat' || !consult || guidelinesError) {
      return;
    }

    const modeCategory = consultationMode === 'basic' ? basicSelectedCategory : selectedCategory;
    const ageGroup = getCurrentAgeGroup();
    const genderText = chatGender === 'M' ? '남성' : '여성';
    const alreadyAsked = consultationMode === 'basic' ? (basicAskedByCategory[basicSelectedCategory] || []) : [];
    const profileKey = [
      consultationMode,
      modeCategory,
      ageGroup,
      chatGender,
      refreshKey,
      'ai'
    ].join('::');

    const cache = suggestionCacheRef.current[profileKey];
    const cacheTtlMs = 15 * 60 * 1000;
    if (cache && Date.now() - cache.createdAt < cacheTtlMs) {
      setSuggestions(cache.questions);
      setSuggestionsSource(cache.source);
      setSuggestionsError(null);
      return;
    }

    setSuggestionsLoading(true);
    setSuggestionsError(null);
    const requestId = ++activeSuggestionRequestIdRef.current;

    const fallback = consultationMode === 'basic'
      ? getBasicCategorySuggestions(basicSelectedCategory, alreadyAsked)
      : pickRandomQuestions(getProfileCategoryQuestions(), 3);

    try {
      const models = getPreferredGeminiModels();
      const prompt = [
        '당신은 한국 사용자에게 사주 상담 시작 질문을 추천하는 도우미다.',
        `상담 모드: ${consultationMode === 'basic' ? '초급자' : '고급자'}`,
        `카테고리: ${modeCategory}`,
        `연령대: ${ageGroup}`,
        `성별: ${genderText}`,
        `이미 사용한 질문(피할 것): ${alreadyAsked.join(' | ') || '없음'}`,
        '요구사항:',
        '1) 실제 운세 상담에서 많이 묻는 자연스러운 한국어 질문 3개',
        '2) 서로 중복되지 않게 작성',
        '3) 공격적/선정적/의학적 진단 표현 금지',
        '4) 결과는 JSON 배열만 출력. 예: ["...", "...", "..."]'
      ].join('\n');

      let generated: string[] = [];
      let lastError: any = null;

      for (const model of models) {
        try {
          const result = await runWithModelRetry(
            () => proxyGenerateContent({
              model,
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              config: {
                temperature: 0.7,
                maxOutputTokens: 512
              }
            }),
            2
          );

          generated = extractQuestionsFromModelText(result?.text || '', alreadyAsked);
          if (generated.length >= 3) {
            break;
          }
        } catch (err: any) {
          lastError = err;
          if (!isRetryableModelError(err) && !isModelSelectionError(err)) {
            throw err;
          }
        }
      }

      if (requestId !== activeSuggestionRequestIdRef.current) {
        return;
      }

      if (generated.length < 3) {
        throw lastError || new Error('추천 질문 생성 실패');
      }

      setSuggestions(generated.slice(0, 3));
      setSuggestionsSource('dynamic');
      setSuggestionsError(null);
      suggestionCacheRef.current[profileKey] = {
        questions: generated.slice(0, 3),
        source: 'dynamic',
        createdAt: Date.now()
      };
    } catch (err: any) {
      if (requestId !== activeSuggestionRequestIdRef.current) {
        return;
      }

      const parsed = parseModelErrorPayload(err);
      console.warn('[SUGGESTIONS] dynamic generation failed, fallback to static pool', parsed);

      const fallbackQuestions = fallback.length > 0 ? fallback : [
        '올해 운세에서 가장 중요한 포인트 3가지를 알려주세요.',
        '지금 시점에 가장 조심해야 할 선택은 무엇인가요?',
        '다음 3개월 행동전략을 간단히 알려주세요.'
      ];

      setSuggestions(fallbackQuestions.slice(0, 3));
      setSuggestionsSource('fallback');
      setSuggestionsError('일시적으로 기본 추천 질문으로 표시 중입니다.');
      suggestionCacheRef.current[profileKey] = {
        questions: fallbackQuestions.slice(0, 3),
        source: 'fallback',
        createdAt: Date.now()
      };
    } finally {
      if (requestId === activeSuggestionRequestIdRef.current) {
        setSuggestionsLoading(false);
      }
    }
  }, [
    activeTab,
    consult,
    guidelinesError,
    consultationMode,
    basicSelectedCategory,
    selectedCategory,
    basicAskedByCategory,
    refreshKey
  ]);

  const handleDownloadChat = () => {
    if (messages.length === 0) return;
    
    const chatContent = messages
      .filter(isTextMessage)
      .map(msg => {
        const role = msg.role === 'user' ? '나' : '유아이';
        return `[${role}]\n${msg.text}\n`;
      }).join('\n---\n\n');
    
    const blob = new Blob([`유아이 운세 상담 내역\n날짜: ${new Date().toLocaleString()}\n\n${chatContent}`], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `유아이_상담내역_${new Date().toISOString().slice(0,10)}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    if (activeTab !== 'chat') return;

    const asked = consultationMode === 'basic'
      ? (basicAskedByCategory[basicSelectedCategory] || [])
      : [];

    const staticSuggestions = consultationMode === 'basic'
      ? getBasicCategorySuggestions(basicSelectedCategory, asked)
      : pickRandomQuestions(getProfileCategoryQuestions(), 3);

    setSuggestions(staticSuggestions);
    setSuggestionsSource('static');
    setSuggestionsError(null);
  }, [activeTab, consultationMode, basicSelectedCategory, basicAskedByCategory, selectedCategory, userData.birthYear, userData.gender, refreshKey]);

  const handleGenerateAiSuggestions = useCallback(async () => {
    if (aiSuggestionRequestCount >= 2) {
      setSuggestionsError('AI 추천 질문 생성은 상담당 2회까지 가능합니다.');
      return;
    }

    setAiSuggestionRequestCount((prev) => prev + 1);
    await generateDynamicSuggestions();
  }, [aiSuggestionRequestCount, generateDynamicSuggestions]);

  useEffect(() => {
    consultationModeRef.current = consultationMode;
  }, [consultationMode]);

  useEffect(() => {
    (window as any).getModelTelemetrySnapshot = getModelTelemetrySnapshot;
    (window as any).clearModelTelemetry = clearModelTelemetry;
    (window as any).getAuthDebugState = () => ({
      email: user?.email || null,
      normalizedEmail: normalizeEmail(user?.email),
      comparableEmail: normalizeEmailForCompare(user?.email),
      isAdmin,
      allowedAdmins: getAllowedAdminEmails(),
      allowedAdminsComparable: getAllowedAdminEmails().map((email) => normalizeEmailForCompare(email))
    });
  }, [user, isAdmin]);

  const { handleSend, handleScenarioSelect } = useChatSendAction({
    input,
    loading,
    sajuResult: chatSaju?.sajuResult ?? [],
    daeunResult: chatSaju?.daeunResult ?? [],
    yongshinResult: chatSaju?.yongshinResult ?? null,
    gyeokResult: chatSaju?.gyeokResult ?? null,
    consult,
    messages,
    basicSelectedCategory,
    setInput,
    setRefreshKey,
    setMessages,
    setLoading,
    setBasicAskedByCategory,
    activeChatRequestIdRef,
    consultationModeRef,
    preservedChatContextRef,
    activeCode,
    setActiveCode,
  });

  const { handleGenerateReport } = useReportGenerationAction({
    loading,
    guidelines,
    guidelinesError,
    sajuResult,
    daeunResult,
    yongshinResult,
    gyeokResult,
    birthYear: userData.birthYear,
    userName: userData.name,
    consultationModeRef,
    isAdmin,
    setActiveTab,
    setLoading,
    setReportContent,
    preferredModels: getPreferredGeminiModels(),
  });

  const { handleLogin, handleLogout } = useAdminAuthActions({
    setIsLoggingIn
  });

  const {
    switchConsultationMode,
    handleSuggestionClick,
    handleVoiceInput
  } = useChatTabActions({
    isListening,
    loading,
    messages,
    consultationMode,
    basicSelectedCategory,
    setLoading,
    setMessages,
    setInput,
    setRefreshKey,
    setBasicAskedByCategory,
    setConsultationMode,
    setModeNotice,
    setIsListening,
    setVoiceStatusMessage,
    activeChatRequestIdRef,
    consultationModeRef,
    preservedChatContextRef,
    modeNoticeTimerRef,
    recognitionRef,
    handleSend
  });

  const { handleGenerateTaekil } = useTaekilTabActions({
    userData,
    taekilActiveCategory: taekilState.taekilActiveCategory,
    taekilActiveFields: taekilState.taekilActiveFields,
    taekilFormValues: taekilState.taekilFormValues,
    marriagePeriodStart: taekilState.marriagePeriodStart,
    marriagePeriodEnd: taekilState.marriagePeriodEnd,
    spouseName: taekilState.spouseName,
    spouseGender: taekilState.spouseGender,
    spouseBirthYear: taekilState.spouseBirthYear,
    spouseBirthMonth: taekilState.spouseBirthMonth,
    spouseBirthDay: taekilState.spouseBirthDay,
    spouseBirthHour: taekilState.spouseBirthHour,
    spouseBirthMinute: taekilState.spouseBirthMinute,
    spouseCalendarType: taekilState.spouseCalendarType,
    spouseUnknownTime: taekilState.spouseUnknownTime,
    preferredWeekday1: taekilState.preferredWeekday1,
    preferredWeekday2: taekilState.preferredWeekday2,
    preferredWeekday3: taekilState.preferredWeekday3,
    avoidDateInputs: taekilState.avoidDateInputs,
    moveCurrentAddress: taekilState.moveCurrentAddress,
    moveTargetAddress: taekilState.moveTargetAddress,
    movePeriodStart: taekilState.movePeriodStart,
    movePeriodEnd: taekilState.movePeriodEnd,
    movePreferredWeekday1: taekilState.movePreferredWeekday1,
    movePreferredWeekday2: taekilState.movePreferredWeekday2,
    movePreferredWeekday3: taekilState.movePreferredWeekday3,
    moveFamilyBirthDates: taekilState.moveFamilyBirthDates,
    movePriority: taekilState.movePriority,
    moveOnlyWeekend: taekilState.moveOnlyWeekend,
    childFatherBirthDate: taekilState.childFatherBirthDate,
    childFatherBirthTime: taekilState.childFatherBirthTime,
    childMotherBirthDate: taekilState.childMotherBirthDate,
    childMotherBirthTime: taekilState.childMotherBirthTime,
    childFetusGender: taekilState.childFetusGender,
    childbirthPeriodStart: taekilState.childbirthPeriodStart,
    childbirthPeriodEnd: taekilState.childbirthPeriodEnd,
    generalPeriodStart: taekilState.generalPeriodStart,
    generalPeriodEnd: taekilState.generalPeriodEnd,
    generalPreferredWeekday1: taekilState.generalPreferredWeekday1,
    generalPreferredWeekday2: taekilState.generalPreferredWeekday2,
    generalPreferredWeekday3: taekilState.generalPreferredWeekday3,
    generalAvoidDateInputs: taekilState.generalAvoidDateInputs,
    taekilAdditionalInfo: taekilState.taekilAdditionalInfo,
    setTaekilLoading: taekilState.setTaekilLoading,
    setTaekilError: taekilState.setTaekilError,
    setTaekilNotice: taekilState.setTaekilNotice,
    setTaekilResults: taekilState.setTaekilResults,
    setSelectedTaekilDate: taekilState.setSelectedTaekilDate,
  });

  const getChartData = () => {
    const counts: Record<string, number> = { wood: 0, fire: 0, earth: 0, metal: 0, water: 0 };
    sajuResult.filter(p => !userData.unknownTime || p.title !== '시주').forEach(p => {
      counts[p.stem.element]++;
      counts[p.branch.element]++;
    });
    return [
      { name: '목(木)', value: counts.wood, color: '#10b981' },
      { name: '화(火)', value: counts.fire, color: '#f43f5e' },
      { name: '토(土)', value: counts.earth, color: '#f59e0b' },
      { name: '금(金)', value: counts.metal, color: '#94a3b8' },
      { name: '수(水)', value: counts.water, color: '#6366f1' },
    ].filter(d => d.value > 0);
  };

  const hiddenStemExposureText = useMemo(() => {
    if (!sajuResult || sajuResult.length === 0) return '';

    const visiblePillars = sajuResult.filter(p => !userData.unknownTime || p.title !== '시주');
    const heavenlyStems = visiblePillars.map(p => p.stem.hanja).filter(Boolean);

    const descriptions = visiblePillars
      .map(p => {
        const hiddenHanguls = p.branch.hidden ? p.branch.hidden.split(', ') : [];
        const hiddenHanjas = hiddenHanguls
          .map((h: string) => Object.keys(hanjaToHangul).find(key => hanjaToHangul[key] === h) || '')
          .filter(Boolean);

        const exposedHanjas = hiddenHanjas.filter(h => heavenlyStems.includes(h));
        if (exposedHanjas.length === 0) return '';

        const exposedLabel = exposedHanjas
          .map(h => `${hanjaToHangul[h]}(${h})`)
          .join(', ');

        return `${p.title} ${p.branch.hangul}(${p.branch.hanja})의 지장간 중 ${exposedLabel}이(가) 천간에 투출되어 실제 작용력이 더 뚜렷하게 드러납니다.`;
      })
      .filter(Boolean);

    if (descriptions.length === 0) return '';
    return `투출 해석: ${descriptions.join(' ')}`;
  }, [sajuResult, userData.unknownTime]);

  const COLORS = ['#10b981', '#f43f5e', '#f59e0b', '#94a3b8', '#6366f1'];

  // Render Admin Page (when URL is /admin, #admin, or ?admin=true)
  if (showAdminPage) {
    return (
      <AdminPage
        user={effectiveUser}
        isAdmin={effectiveIsAdmin}
        isLoggingIn={isLoggingIn}
        allowedAdminEmails={allowedAdminEmails}
        blog={blogTab}
        defaultGuidelines={defaultGuidelines}
        onGuidelinesChange={handleGuidelinesChange}
        onLogin={handleLogin}
        onLogout={handleLogout}
      />
    );
  }

  // Render Report Maker Page (when URL is /report-maker or #report-maker)
  if (showReportMakerPage) {
    return (
      <React.Suspense fallback={<div className="h-full bg-gradient-to-br from-slate-100 via-cyan-50/60 to-indigo-100/70 flex items-center justify-center"><div className="w-8 h-8 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" /></div>}>
        <LazyPremiumReportMakerPage
          user={effectiveUser}
          isAdmin={effectiveIsAdmin}
          isLoggingIn={isLoggingIn}
          allowedAdminEmails={allowedAdminEmails}
          onLogin={handleLogin}
          onLogout={handleLogout}
        />
      </React.Suspense>
    );
  }

  // Render Main App
  return (
    <div className={`h-dvh bg-zinc-200 flex items-center justify-center p-0 md:p-4 overflow-hidden`}>
      {/* Analysis Progress Overlay */}
      <AnimatePresence>
        {isAnalyzing && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md"
          >
            <div className="text-center space-y-8 max-w-xs w-full px-6">
              <div className="relative w-24 h-24 mx-auto">
                <motion.div 
                  animate={{ rotate: 360 }}
                  transition={{ duration: 10, repeat: Infinity, ease: "linear" }}
                  className="absolute inset-0 border-2 border-indigo-500/30 rounded-full border-t-indigo-500"
                />
                <motion.div 
                  animate={{ rotate: -360 }}
                  transition={{ duration: 15, repeat: Infinity, ease: "linear" }}
                  className="absolute inset-4 border border-emerald-500/30 rounded-full border-b-emerald-500"
                />
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="w-2 h-2 bg-white rounded-full animate-pulse" />
                </div>
              </div>
              
              <div className="space-y-4">
                <motion.p 
                  key={analysisStep}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="text-[16px] font-medium text-white"
                >
                  {[
                    "천문 데이터를 분석하고 있습니다...",
                    "사주 팔자를 산출하고 있습니다...",
                    "대운의 흐름을 파악하고 있습니다...",
                    "현대적 해석을 준비하고 있습니다..."
                  ][analysisStep]}
                </motion.p>
                
                <div className="w-full h-1 bg-white/10 rounded-full overflow-hidden">
                  <motion.div 
                    initial={{ width: "0%" }}
                    animate={{ width: `${(analysisStep + 1) * 25}%` }}
                    className="h-full bg-indigo-500"
                  />
                </div>
                
                <p className="text-[11px] text-white/40">잠시만 기다려 주세요. 정밀한 분석이 진행 중입니다.</p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className={`w-full h-full md:h-screen text-[#1a1a1a] overflow-hidden shadow-2xl relative flex flex-col transition-all duration-300 font-sans ${GLASS_TAB_BG_CLASS}`}>
        {/* Navigation Header — 기와집 스타일 */}
        <div className="sticky top-0 z-30 bg-[#e8dcc0]">
        <header
          className="px-4 pb-3 md:px-10 flex items-center justify-between safe-top-px"
          style={{
            backgroundColor: '#432a18',
            backgroundImage: [
              'repeating-linear-gradient(135deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 1px, transparent 1px, transparent 22px)',
              'repeating-linear-gradient(45deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 1px, transparent 1px, transparent 22px)',
              'linear-gradient(180deg, #4f3320 0%, #432a18 100%)',
            ].join(', '),
          }}
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg border border-seal/40 bg-seal/10 flex items-center justify-center">
              <span className="font-serif font-bold text-[13px] text-seal">命</span>
            </div>
            <div className="flex flex-col">
              <h1 className="text-[15px] md:text-[16px] whitespace-nowrap font-title font-bold tracking-tight text-white">유아이 운세</h1>
              <p className="hidden xl:block whitespace-nowrap text-[11px] text-white/35 uppercase tracking-widest font-bold">전문 사주 분석</p>
            </div>
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1 lg:gap-2">
            {[
              { id: "welcome", label: "HOME" },
              { id: "dashboard", label: "만세력" },
              ...(CONSULT_OPEN ? [{ id: "chat", label: "상담" }] : []),
              { id: "checkout", label: "리포트 구매" },
              { id: "lookup", label: "리포트 조회" },
              { id: "blog", label: "블로그" },
              { id: "guide", label: "HELP" }
            ].map((tab) => {
              const className = `px-3 lg:px-4 py-2 whitespace-nowrap rounded-xl transition-all text-[14px] font-bold tracking-tight ${
                activeTab === tab.id
                  ? 'bg-white/15 text-white'
                  : 'text-white/70 hover:text-white hover:bg-white/10'
              }`;
              // 블로그는 검색엔진이 따라올 수 있게 실제 링크로 둔다
              return tab.id === 'blog' ? (
                <SpaLink key={tab.id} href="/blog" onNavigate={blogTab.openBlogList} className={className}>
                  {tab.label}
                </SpaLink>
              ) : (
                <button key={tab.id} onClick={() => setActiveTab(tab.id as any)} className={className}>
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1 md:gap-2">
            {activeTab === "chat" && (
              <button
                onClick={handleDownloadChat}
                disabled={messages.length === 0}
                className="p-2 md:px-3 md:py-1.5 rounded-lg hover:bg-white/10 text-white/55 hover:text-white transition-all flex items-center gap-2 disabled:opacity-30"
                title="상담 내용 저장"
              >
                <Download className="w-4 h-4" />
                <span className="hidden xl:block whitespace-nowrap text-[13px] font-bold">텍스트 저장</span>
              </button>
            )}
            {/* 후기 남기기 버튼 */}
            <button
              onClick={() => openReviewModal('header')}
              className="p-2 md:px-3 md:py-1.5 rounded-lg hover:bg-white/10 text-amber-300 hover:text-amber-200 transition-all flex items-center gap-2"
              title="후기 남기기"
            >
              <Star className="w-4 h-4" />
              <span className="hidden xl:block whitespace-nowrap text-[13px] font-bold">후기 남기기</span>
            </button>
            {/* 회원 로그인/프로필 */}
            <MemberButton
              user={user}
              isAdmin={isAdmin}
              onLoginClick={() => setLoginModalOpen(true)}
              onLogout={logoutMember}
              onOpenSavedCodes={() => setActiveTab("lookup")}
            />
            <button
              onClick={handleReset}
              className="p-2 md:px-3 md:py-1.5 rounded-lg hover:bg-white/10 text-white/70 hover:text-white transition-all flex items-center gap-2"
              title="입력 정보 지우기"
            >
              <Trash2 className="w-4 h-4" />
              <span className="hidden xl:block whitespace-nowrap text-[13px] font-bold">입력 정보 지우기</span>
            </button>
          </div>
        </header>
        {/* 막새기와 처마 장식 — 기와 이미지 기반 스캘럽 에지 */}
        <div
          aria-hidden="true"
          style={{
            height: '20px',
            // 첫 화면은 종이색이 처마 바로 아래까지 올라와 틈으로 바탕색이 비치지 않게 한다
            marginBottom: activeTab === 'welcome' ? '-20px' : undefined,
            backgroundImage: 'radial-gradient(circle at 50% 0%, #432a18 0%, #432a18 73%, transparent 74%)',
            backgroundSize: '28px 20px',
            backgroundRepeat: 'repeat-x',
            backgroundPosition: '0 0',
            pointerEvents: 'none',
            filter: 'drop-shadow(0 5px 8px rgba(0,0,0,0.45))',
          }}
        />
        </div>

        {/* Main Content Area */}
        <main className="flex-1 overflow-hidden flex flex-col relative">
          <AnimatePresence mode="wait">
          {activeTab === "welcome" && (
            <WelcomeTab
              userData={userData}
              setUserData={setUserData}
              currentSeoulYear={currentSeoulYear}
              onBuy={(id, ask) => {
                setOrderProductType(id);
                setCheckoutAsk(ask);
                setActiveTab('checkout');
              }}
              onOpenProducts={() => setActiveTab('checkout')}
              onOpenFree={() => setActiveTab('free')}
              onOpenBlog={blogTab.openBlogList}
              onOpenPolicy={(page) => {
                setGuideSubPage(page);
                setActiveTab('guide');
              }}
            />
          )}

          {activeTab === "reviews" && (
            <Suspense fallback={<div className="absolute inset-0 flex items-center justify-center bg-paper-50 text-ink-500 text-[14px]">불러오는 중...</div>}>
              <LazyReviewsTab
                onWriteReview={() => openReviewModal('reviews-page')}
                onGoHome={() => setActiveTab('welcome')}
                refreshKey={reviewsRefreshKey}
              />
            </Suspense>
          )}

          {activeTab === "free" && (
            <Suspense fallback={<div className="absolute inset-0 flex items-center justify-center bg-paper-50 text-ink-500 text-[14px]">불러오는 중...</div>}>
              <LazyFreeTab
                currentSeoulYear={currentSeoulYear}
                initialBirth={userData}
                onSubmitted={handleTeaserToCheckout}
                onOpenManse={handleTeaserToManse}
                onOpenCheckout={(input) => {
                  handleTeaserToCheckout(input);
                  setActiveTab('checkout');
                }}
                onOpenPrivacy={() => {
                  setGuideSubPage('privacy');
                  setActiveTab('guide');
                }}
                onWriteReview={() => openReviewModal('welcome-teaser')}
                onGetReport={() => setActiveTab('checkout')}
                onGoLookup={() => setActiveTab('lookup')}
              />
            </Suspense>
          )}

          {activeTab === "dashboard" && (
            <ManseTab
              userData={userData}
              sajuResult={sajuResult}
              daeunResult={daeunResult}
              yongshinResult={yongshinResult}
              gyeokResult={gyeokResult}
              selectedDaeunIdx={selectedDaeunIdx}
              setSelectedDaeunIdx={setSelectedDaeunIdx}
              daeunScrollRef={daeunScrollRef}
              currentSeoulYear={currentSeoulYear}
              setActiveTab={setActiveTab}
            />
          )}

          {activeTab === "lookup" && (
            REPORTS_COMING_SOON ? (
              <ComingSoon title="리포트 조회" />
            ) : (
              <Suspense fallback={<div className="absolute inset-0 flex items-center justify-center bg-paper-50 text-ink-500 text-[14px]">불러오는 중...</div>}>
                <LazyCodeLookupTab
                  initialCode={lookupAutoCode ?? undefined}
                  onWriteReview={openReviewModal}
                  memberUid={user?.uid ?? null}
                  memberName={user?.displayName ?? null}
                  onRequestLogin={() => setLoginModalOpen(true)}
                  onStartConsult={!CONSULT_OPEN ? undefined : async (code) => {
                    const message = await handleConsultWithCode(code);
                    if (message) return message;
                    setActiveTab('chat');
                    return null;
                  }}
                />
              </Suspense>
            )
          )}

          {activeTab === "checkout" && (
            REPORTS_COMING_SOON ? (
              <ComingSoon title="리포트 구매" />
            ) : (
              <Suspense fallback={<div className="absolute inset-0 flex items-center justify-center bg-paper-50 text-ink-500 text-[14px]">불러오는 중...</div>}>
                <LazyCheckoutTab
                  initialProduct={orderProductType ?? undefined}
                  initialAsk={checkoutAsk ?? undefined}
                  onPreselectConsumed={() => {
                    setOrderProductType(null);
                    setCheckoutAsk(null);
                  }}
                  userData={userData}
                  setUserData={setUserData}
                  currentSeoulYear={currentSeoulYear}
                  onBirthConfirmed={handleCheckoutBirthConfirmed}
                  onReportReady={handleReportReady}
                  onOpenPrivacy={openPrivacyFromPurchase}
                  memberUid={user?.uid ?? null}
                  onOpenDiary={(kind) => setActiveTab(kind === 'CAL' ? 'calendar' : kind === 'DRY' ? 'diaryOnly' : 'diary')}
                />
              </Suspense>
            )
          )}

          {(activeTab === "diary" || activeTab === "diaryOnly" || activeTab === "calendar") && (
            <Suspense fallback={<div className="absolute inset-0 flex items-center justify-center bg-paper-50 text-ink-500 text-[14px]">불러오는 중...</div>}>
              <LazyDiaryTab
                key={activeTab}
                kind={activeTab === "calendar" ? "CAL" : activeTab === "diaryOnly" ? "DRY" : "PDF"}
                userData={userData}
                setUserData={setUserData}
                currentSeoulYear={currentSeoulYear}
                onOpenPrivacy={openPrivacyFromPurchase}
                onOpenLookup={handleReportReady}
              />
            </Suspense>
          )}

          {activeTab === "taekil" && (
            <TaekilTabContent taekil={taekilState} onGenerate={handleGenerateTaekil} />
          )}

          {activeTab === "chat" && (
            <ChatTabContent
              consultationMode={consultationMode}
              switchConsultationMode={switchConsultationMode}
              consult={consult}
              sajuResult={chatSaju?.sajuResult ?? []}
              yongshinResult={chatSaju?.yongshinResult ?? null}
              userData={userData}
              hasBirthInfo={birthInputError(userData) === null}
              currentSeoulYear={currentSeoulYear}
              onStartWithBirth={handleConsultWithBirth}
              onStartWithCode={handleConsultWithCode}
              onCloseConsult={closeConsult}
              messages={messages}
              loading={loading}
              modeNotice={modeNotice}
              scrollRef={scrollRef}
              input={input}
              setInput={setInput}
              handleSend={handleSend}
              handleSuggestionClick={handleSuggestionClick}
              handleScenarioSelect={handleScenarioSelect}
              activeCode={activeCode}
              handleVoiceInput={handleVoiceInput}
              isListening={isListening}
              voiceStatusMessage={voiceStatusMessage}
              setOrderProductType={setOrderProductType}
              setActiveTab={setActiveTab}
              suggestions={suggestions}
              suggestionsLoading={suggestionsLoading}
              suggestionsError={suggestionsError}
              suggestionsSource={suggestionsSource}
              showInlineSuggestions={showInlineSuggestions}
              setShowInlineSuggestions={setShowInlineSuggestions}
              setRefreshKey={setRefreshKey}
              handleGenerateAiSuggestions={handleGenerateAiSuggestions}
              aiSuggestionRequestCount={aiSuggestionRequestCount}
              basicSelectedCategory={basicSelectedCategory}
              setBasicSelectedCategory={setBasicSelectedCategory}
              selectedCategory={selectedCategory}
              setSelectedCategory={setSelectedCategory}
            />
          )}

          {activeTab === "report" && (
            <Suspense fallback={<div className="p-8 text-center text-[13px] text-zinc-500">리포트 탭을 불러오는 중...</div>}>
              <LazyReportTabContent
                tabTransition={TAB_TRANSITION}
                glassTabBgClass={GLASS_TAB_BG_CLASS}
                glassPanelStrongClass={GLASS_PANEL_STRONG_CLASS}
                loading={loading}
                sajuResultLength={sajuResult.length}
                reportContent={reportContent}
                isPrinting={isPrinting}
                userName={userData.name}
                consultationMode={consultationMode}
                consultationModeRef={consultationModeRef}
                setIsPrinting={setIsPrinting}
                setConsultationMode={setConsultationMode}
                setReportContent={setReportContent}
                handleGenerateReport={handleGenerateReport}
                onGoToOrder={() => { setOrderProductType('premium'); setActiveTab("checkout"); }}
                onGoToYearlyOrder={() => { setOrderProductType('yearly2027'); setActiveTab("checkout"); }}
                onGoToJobCareer={() => { setOrderProductType('jobCareer'); setActiveTab("checkout"); }}
                onGoToLoveMarriage={() => { setOrderProductType('loveMarriage'); setActiveTab("checkout"); }}
              />
            </Suspense>
          )}

          {activeTab === "guide" && (
            <Suspense fallback={<div className="absolute inset-0 flex items-center justify-center text-[13px] text-zinc-500">가이드 화면 불러오는 중...</div>}>
              <LazyGuideTabContent
                tabTransition={TAB_TRANSITION}
                glassTabBgClass={GLASS_TAB_BG_CLASS}
                glassPanelClass={GLASS_PANEL_CLASS}
                glassPanelStrongClass={GLASS_PANEL_STRONG_CLASS}
                guideSubPage={guideSubPage}
                setGuideSubPage={setGuideSubPage}
                onReturnToPurchase={purchaseReturnTab ? () => setActiveTab(purchaseReturnTab) : undefined}
                guideAboutContent={guideAboutContent}
                guideTermsContent={guideTermsContent}
                guidePrivacyContent={guidePrivacyContent}
                guideContactContent={guideContactContent}
                onWriteReview={() => openReviewModal('help-reviews')}
                onOpenReviews={() => setActiveTab('reviews')}
                reviewsRefreshKey={reviewsRefreshKey}
              />
            </Suspense>
          )}

          {activeTab === "blog" && (
            <Suspense fallback={<div className="absolute inset-0 flex items-center justify-center text-[13px] text-zinc-500">블로그 화면 불러오는 중...</div>}>
              <LazyBlogTab
                tabTransition={TAB_TRANSITION}
                blog={blogTab}
                isAdmin={isAdmin}
                allowedAdminEmails={allowedAdminEmails}
                user={user}
                isLoggingIn={isLoggingIn}
                stripRichText={stripRichText}
                onLogin={handleLogin}
                onLogout={handleLogout}
              />
            </Suspense>
          )}

        </AnimatePresence>
      </main>

      {/* Mobile Navigation — 기와집 스타일 */}
      <nav
        className="md:hidden px-2 pt-3 pb-2 border-t border-white/10 z-30 safe-bottom-px"
        style={{
          background: '#432a18',
          backgroundImage: [
            'repeating-linear-gradient(135deg, rgba(255,255,255,0.025) 0px, rgba(255,255,255,0.025) 1px, transparent 1px, transparent 22px)',
            'repeating-linear-gradient(45deg, rgba(255,255,255,0.025) 0px, rgba(255,255,255,0.025) 1px, transparent 1px, transparent 22px)',
          ].join(', '),
          boxShadow: '0 -1px 0 rgba(168,138,74,0.18)',
        }}
      >
        <div className="max-w-md mx-auto flex items-center justify-around">
          {[
            { id: "welcome", label: "HOME" },
            { id: "dashboard", label: "만세력" },
            ...(CONSULT_OPEN ? [{ id: "chat", label: "상담" }] : []),
            { id: "checkout", label: "구매" },
            { id: "lookup", label: "조회" },
            { id: "blog", label: "블로그" },
            { id: "guide", label: "HELP" }
          ].map((tab) => {
            const className = `relative flex flex-col items-center gap-1 py-1 px-2 transition-all ${
              activeTab === tab.id ? 'text-white' : 'text-white/70'
            }`;
            const content = (
              <>
                {activeTab === tab.id && (
                  <motion.div
                    layoutId="activeTab"
                    className="absolute -top-1 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-full"
                    style={{ background: '#a88a4a' }}
                  />
                )}
                <span className="text-[11px] font-title font-bold tracking-tighter">{tab.label}</span>
              </>
            );
            return tab.id === 'blog' ? (
              <SpaLink key={tab.id} href="/blog" onNavigate={blogTab.openBlogList} className={className}>
                {content}
              </SpaLink>
            ) : (
              <button key={tab.id} onClick={() => setActiveTab(tab.id as any)} className={className}>
                {content}
              </button>
            );
          })}
        </div>
      </nav>

      {/* 후기 작성 모달 */}
      <ReviewModal
        isOpen={reviewModalOpen}
        onClose={() => setReviewModalOpen(false)}
        sourcePage={reviewSource}
        onSubmitted={() => setReviewsRefreshKey(k => k + 1)}
      />
      <LoginModal
        isOpen={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
      />
      </div>
    </div>
  );
};

export default App;
