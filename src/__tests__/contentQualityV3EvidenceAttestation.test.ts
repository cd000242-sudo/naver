import { describe, expect, it, vi } from 'vitest';

import {
  APPROVED_CONTENT_QUALITY_V3_EVIDENCE_ARTIFACT_SHA256,
  CONTENT_QUALITY_V3_EVIDENCE_ATTESTATION_SCHEMA_VERSION,
  CONTENT_QUALITY_V3_EVIDENCE_LOCALE,
  CONTENT_QUALITY_V3_EVIDENCE_MODEL,
  CONTENT_QUALITY_V3_EVIDENCE_PROVIDER,
  computeContentQualityV3EvidenceArtifactSha256,
  evaluateContentQualityV3EvidenceAttestation as evaluateEvidenceAttestation,
  type ContentQualityV3CanonicalEvidence,
  type ContentQualityV3EvidenceAttestation,
  type ContentQualityV3EvidenceAttestationMetadata,
} from '../contentQualityV3/evidenceAttestation.js';
import { getCurrentContentQualityV3EvidenceBindings } from '../contentQualityV3/currentEvidenceBindings.js';
import { CONTENT_QUALITY_V3_CANDIDATE_RUNTIME_SHA256 } from '../contentQualityV3/candidateRuntimeFingerprint.js';

const RAW_EVIDENCE_PACKAGE_SHA256 = '9'.repeat(64);

function evaluateContentQualityV3EvidenceAttestation(
  value: unknown,
  recordedEvidence: ContentQualityV3CanonicalEvidence,
  expectedRunId: string | undefined,
) {
  return evaluateEvidenceAttestation(
    value,
    recordedEvidence,
    expectedRunId,
    RAW_EVIDENCE_PACKAGE_SHA256,
  );
}

function metadata(
  overrides: Partial<ContentQualityV3EvidenceAttestationMetadata> = {},
): ContentQualityV3EvidenceAttestationMetadata {
  return {
    schemaVersion: CONTENT_QUALITY_V3_EVIDENCE_ATTESTATION_SCHEMA_VERSION,
    provider: CONTENT_QUALITY_V3_EVIDENCE_PROVIDER,
    model: CONTENT_QUALITY_V3_EVIDENCE_MODEL,
    locale: CONTENT_QUALITY_V3_EVIDENCE_LOCALE,
    runId: 'run-1',
    rawEvidencePackageSha256: RAW_EVIDENCE_PACKAGE_SHA256,
    ...getCurrentContentQualityV3EvidenceBindings(),
    ...overrides,
  };
}

function evidence(): ContentQualityV3CanonicalEvidence {
  return {
    cases: [{ caseId: 'case-1', candidateQualityScore: 91 }],
    pairwiseJudgments: [{
      judgmentId: 'judgment-1',
      runId: 'run-1',
      verdict: 'CANDIDATE_WIN',
    }],
  };
}

function attestation(
  value = evidence(),
  pinned = metadata(),
): ContentQualityV3EvidenceAttestation {
  return {
    ...pinned,
    artifactSha256: computeContentQualityV3EvidenceArtifactSha256(value, pinned),
  };
}

function deepFreeze<T>(value: T): T {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  return Object.freeze(value);
}

describe('Content Quality V3 evidence attestation', () => {
  it('uses deterministic key-sorted SHA-256 without mutating immutable evidence', () => {
    const first = deepFreeze(evidence());
    const reordered = deepFreeze<ContentQualityV3CanonicalEvidence>({
      cases: [{ candidateQualityScore: 91, caseId: 'case-1' }],
      pairwiseJudgments: [{
        verdict: 'CANDIDATE_WIN',
        runId: 'run-1',
        judgmentId: 'judgment-1',
      }],
    });
    const before = structuredClone(first);

    const firstDigest = computeContentQualityV3EvidenceArtifactSha256(first, metadata());
    const secondDigest = computeContentQualityV3EvidenceArtifactSha256(reordered, metadata());

    expect(firstDigest).toMatch(/^[a-f0-9]{64}$/);
    expect(secondDigest).toBe(firstDigest);
    expect(first).toEqual(before);
    expect(CONTENT_QUALITY_V3_EVIDENCE_ATTESTATION_SCHEMA_VERSION).toBe(2);
  });

  it('is fail-closed when missing and leaves self-consistent evidence unapproved', () => {
    const value = evidence();
    const missing = evaluateContentQualityV3EvidenceAttestation(undefined, value, 'run-1');
    const fabricated = evaluateContentQualityV3EvidenceAttestation(
      attestation(value),
      value,
      'run-1',
    );

    expect(missing).toEqual({ status: 'MISSING' });
    expect(fabricated).toEqual({ status: 'UNAPPROVED' });
    expect(Object.isFrozen(missing)).toBe(true);
    expect(Object.isFrozen(fabricated)).toBe(true);
    expect(APPROVED_CONTENT_QUALITY_V3_EVIDENCE_ARTIFACT_SHA256).toEqual([]);
    expect(Object.isFrozen(APPROVED_CONTENT_QUALITY_V3_EVIDENCE_ARTIFACT_SHA256)).toBe(true);
  });

  it('rejects self-consistent caller-declared artifact pins that do not match current artifacts', () => {
    const value = evidence();
    const callerPins = metadata({
      promptBundleSha256: '0'.repeat(64),
      outputSchemaSha256: '0'.repeat(64),
      corpusSha256: '0'.repeat(64),
      legacyBaselineSha256: '0'.repeat(64),
      candidateRuntimeSha256: '0'.repeat(64),
    });

    expect(evaluateContentQualityV3EvidenceAttestation(
      attestation(value, callerPins),
      value,
      'run-1',
    )).toEqual({ status: 'INVALID' });
  });

  it('requires the attested raw evidence package digest to match a separately verified package', () => {
    const value = evidence();
    const candidate = attestation(value);

    expect(evaluateEvidenceAttestation(
      candidate,
      value,
      'run-1',
      undefined,
    )).toEqual({ status: 'INVALID' });
    expect(evaluateEvidenceAttestation(
      candidate,
      value,
      'run-1',
      '8'.repeat(64),
    )).toEqual({ status: 'INVALID' });
    expect(evaluateEvidenceAttestation(
      candidate,
      value,
      'run-1',
      RAW_EVIDENCE_PACKAGE_SHA256,
    )).toEqual({ status: 'UNAPPROVED' });
  });

  it('caches one immutable current-artifact identity and rejects each stale pin', () => {
    const current = getCurrentContentQualityV3EvidenceBindings();
    const value = evidence();

    expect(getCurrentContentQualityV3EvidenceBindings()).toBe(current);
    expect(Object.isFrozen(current)).toBe(true);
    expect(current).toEqual({
      promptBundleSha256:
        // [2026-09-30] V3 SOURCE_TRUTH 에 주체 귀속·문서 화자 금지 1줄 + 사례 1/2 따름 문장을 단정형으로 교체
        // v2.11.442: homefeed now includes the default voice and repetition review.
        // 홈판 검색 의도 및 작성자 경험 지침 반영. 실측한 프롬프트 묶음 지문.
        '6383a65f55f9cbb48150d80701f11716b03e9df0157ed94a2ef2bd504646fbc6',
      outputSchemaSha256:
        'd2a8e746c86950e548e63f5eff7cbe00a9fc1dbf8a057b12ed7a1d36c8b07cd4',
      corpusSha256:
        'cf1721af51303263182a38f7618f5431f4534858c5a9655c33fa90c61abf33f0',
      legacyBaselineSha256:
        // [2026-08-12] 제미나이 3티어 배선(modelRegistry 티어·표시이름 분리)으로 재계산
        // [2026-08-14] 모드별 소제목 스펙 2종이 베이스라인에 편입(108→110) + promptLoader 변경으로 재계산
        // [2026-08-19] 노출 글 구조 블록 주입(promptLoader structureGuideBlock)으로 재계산
        // [2026-08-20] 홈판 제목 클릭사유 개편(title/homefeed/base.prompt 0점 패턴 추가)으로 재계산
        // [2026-08-20] 본선 배선(contentJsonPromptFormat clickReason·whyClick·훅 계약)으로 재계산
        // [2026-08-20] SEO 검색 클릭 계약 + 쇼핑 제품명+상황+후킹 계약 배선으로 재계산
        // [2026-08-20 3차] mate·business 클릭 계약 + 사진(imageNarrative) titleReason 계약으로 재계산
        // [2026-08-27] 프롬프트 슬림화 — 자가점검 체크리스트 제거 + 장식 구분선 220줄 제거로 재계산
        // [2026-08-27 2차] 제목 길이 계약을 JSON 스키마 필드로 올리며 재계산
        // [2026-08-27 3차] 홈판 사전분석에 surprisingFact(의외 지점) 필드 신설로 재계산
        // [2026-09-01] SEO 소제목 골격 반복 금지를 구체 확인 항목으로 바꾸며 재계산
        //   (실측: 소제목 6/6 이 "수치 나열, 명사형 설명구" 동일 골격이었다)
        // [2026-09-01 2차] GEO 오버레이에 유효 수치 정의 추가로 재계산
        //   (실측: "사진 검색 결과 419개" 같은 파이프라인 내부 수치가 근거로 실렸다)
        // [2026-09-01 3차] 시청 · 관람 경험을 체험 금지에서 분리하며 재계산
        //   (드라마를 본 것은 실존 인물을 만난 것이 아니다 — 선은 작품이 아니라 사람에서 긋는다)
        // [2026-09-01 4차] 요약표 규율(본문보다 강하게 말하지 않기 · 무관한 축 금지)로 재계산
        //   (실측: 본문은 "과대포장을 덜어냈을 때의 체감"인데 표는 "30% 늘어난 사례"로 단정)
        // [2026-09-01 5차] 매 섹션 강제 템플릿 완화로 재계산
        //   (expert_review 가 매 H3 마지막에 [한 줄 판정] 을 강제하고 있었다 — 앞 내용 재진술이라 이탈을 부른다)
        // [2026-09-01 6차] evidence 근거 인용 필드 신설 + 요약표 조건 칸 + 분량 압력 제거로 재계산
        //   (사장님: "검사를 해서 다시쓰기를 하면 의미가 없어" — 첫 호출에서 지키게 하는 유일한 레버가 스키마 필드다)
        // [2026-09-01 7차] 소제목 종결형 강제 해제로 재계산
        //   (출력 형식이 조립 맨 뒤라 headings-homefeed 의 모범 예시 "이 조건에서 갈립니다" 를 금지하고 있었다)
        // [2026-09-01 8차] 페르소나 교착 해소 + 업체 해시태그 배선으로 재계산
        //   (expert_review 가 "3년간 200개 봤습니다" 를 시키면서 같은 파일이 그것을 금지했다)
        // [2026-09-01 9차] storyteller 오감·시간축 강제 해소 + mate FAQ 개수 강제 해소로 재계산
        //   (프롬프트가 자료로는 채울 수 없는 것을 "반드시"로 요구하던 자리들)
        // [2026-09-02 10차] 본문 프롬프트에 오늘 날짜 주입으로 재계산
        //   (지난해 행사를 "오는 17일부터" 로 옮겨 없는 행사를 안내하던 것)
        // [2026-09-02 11차] 산문 지시가 흘려서 dateBasis 스키마 필드로 형태 변경
        // [2026-09-02 12차] 검색용 조합어 표시 배선으로 재계산
        // [2026-09-02 13차] dateBasis 서술 금지 조항 추가로 재계산
        // [2026-09-02 14차] 멘토 어미 믹싱 · 공통 격식 오르내림 조항으로 재계산
        // [2026-09-02 15차] 홈판 문단 규칙 1~2문장 → 2~3문장(사장님 결정)으로 재계산
        // [2026-09-03] 쇼핑 1인칭 전환 — promptLoader(리뷰 라벨·활용 지침 분기) + 평가기 옵트인 스레딩 + qualityEvaluator 입력으로 재계산
        // [2026-09-03] 여행 글 4지적 대응 — 재료 등급 안내 중계 금지 · 소제목 명사구/질문형 · 키워드 글 안전점수 URL 임계 분리로 재계산
        //   (safetyEval sourceIsUrl · qualityEvaluator · seo/base.prompt R0-3 · headings-seo.prompt)
        // [2026-09-03 2차] 주제 3종 자체 생성 — exposure-structure 에 같은 수 다른 표기 되풀이 금지 추가로 재계산
        // [2026-09-04] 홈판·SEO 평가기에 직접 인용 커버리지 항목 추가로 재계산
        // [2026-09-04 2차] 홈판 평가기 상황·가치 단서 export(도입부 패치가 같은 단서를 씀)로 재계산
        // [2026-09-04 3차] 사건/의혹 글 주장·사실 규율(issue-claim-discipline) promptLoader 배선으로 재계산
        // [2026-09-06 R2] finalVerdict 스키마 필드 + 모드별 결론 계약 교체(contentJsonPromptFormat · mate/base.prompt)로 재계산
        // [2026-09-09] 사진 글 소제목을 문장형으로(imageNarrative/base.prompt M3 · 출력 스키마)로 재계산
        // [2026-09-09] 사진별 문단 계약(imageNarrative/base.prompt paragraphs)으로 재계산
        // [2026-09-09] 장소 단위 섹션 계약(섹션을 임의로 합치거나 쪼개지 않는다)으로 재계산
        // [2026-09-09] 소제목 계약 강화(장소의 의미 함축·숫자 표기)로 재계산
        // [2026-09-09] 같은 장소가 두 섹션으로 나뉠 때 장면으로 가르는 계약 추가로 재계산
        // [2026-09-10] gpt-image-2.5 flare/sunburst 레지스트리 등록(modelRegistry)으로 재계산
        // [2026-09-10 2차] 사진 글 제목 계약 복구로 재계산 — imageNarrative 모드 프롬프트 5개가
        //   JSON 스키마를 다시 선언하며 titleReason·paragraphs 를 빠뜨려 base 제목 계약이
        //   조용히 사라지고 있었다(실측: 여행 글 5편이 전부 라벨형 제목). 스키마 재선언을
        //   제거하고, base 에 검색 수요 규칙(TT6)을 추가 + 제목 계약 번호를 TT 로 분리
        //   (travel.prompt 의 T1~T6 과 이름표가 겹쳤다).
        // [2026-09-10 3차] OpenAI 추론 계열 판정을 버전 하드코딩에서 함수로 옮겨 재계산 —
        //   startsWith('gpt-5.6-') 가 gpt-6-astra 를 놓쳐 temperature 를 실어 보내던 것
        //   (modelRegistry.ts 만 바뀌었음을 재계산으로 확인).
        // [2026-09-10 4차] 쇼핑 제목 계약으로 재계산 — 노출률 45%(홈판·SEO 83%)의 원인이
        //   제목 모양이었다(모델명·판촉 브래킷 미노출군 5/6 vs 상황어 노출군 4/5).
        //   상품명으로 검색하면 상위가 스마트스토어·공식몰이라 블로그가 낄 자리가 없다.
        //   (shopping_review.prompt 1개만 바뀌었음을 재계산으로 확인)
        // [2026-09-11] 홈판 제목 후킹 하한을 프롬프트에 신설해 재계산 — homefeed/base.prompt 의
        //   금지 표현 15개 대 장려 1개가 밋밋한 제목의 뿌리였다. 후킹을 쓰라는 지시가 없어
        //   모델의 최적해가 "아무 약속도 하지 않는 제목"이 됐다. TITLE 절에 구조 하한
        //   (대조·인용·결론차단 중 최소 1개 + 요약형 종결 금지)을 추가했다.
        //   (homefeed/base.prompt 1개만 바뀌었음을 재계산으로 확인)
        // [2026-09-11 2차] 본문 질문 하한을 신설해 재계산 — 6월 글(사장님이 "사람보다 사람"으로
        //   기억)과 9월 글을 가른 단일 최대 신호가 질문이었다. 편당 4.82개 → 0.78개(6.2배 감소),
        //   중반 60% 구간이 3.06 → 0.57 로 절대 손실 최대. 원인은 8개 카테고리 프롬프트에 깔린
        //   "자료에 답이 없는 질문은 세우지 않는다" 조건뿐이고 질문을 던지라는 지시가 없던 것.
        //   하한 2개는 6월 88% 통과 / 9월 17% 통과로 분별된다(점수 항목은 만들지 않았다 —
        //   9월 83%가 미달이라 감점을 넣으면 전수 재생성이 걸린다).
        //   (homefeed/base.prompt 1개만 바뀌었음을 재계산으로 확인)
        // [2026-09-15] 요약표 스키마를 끌 수 있게 하면서 contentJsonPromptFormat.ts 가 바뀌어 재계산.
        //   (베이스라인 110개 중 그 1개만 바뀌었음을 legacy-baseline-pin.mjs dry-run 으로 확인)
        // [2026-09-17] 홈판 실측 반영으로 homefeed/base.prompt 1개만 바뀜어 재계산.
        //   (답 위치 분기 8~20%/10~36% · 제목 장치 5종 · [ANGLE] 카테고리 기회지수)
        //   legacy-baseline-pin.mjs dry-run 으로 110개 중 1개만 변경됨을 확인
        // [2026-09-17 2차] 홈판 제목 폭 기준 28~42 → 하한 33 · 상한 조건부로 재계산.
        //   (base.prompt · title/homefeed 프롬프트 숫자가 함께 바뀜었다)
        // [2026-09-22 audit P0 item 16] 프롬프트 다이어트 — "숫자 없는 문장이 낫다" 4곳 제거 · HW 개수 의무 해제 ·
        //   평가 우선순위(팩트>의도>구체성>밀도>최신성>구조>문체) 명시로 재계산
        // [2026-09-22 P1 4a] 프롬프트 다이어트 1차 — STYLE OVERRIDE 꼬리 사본 제거·구매자 신뢰 원칙 모드 조건부·
        //   H5/H6 귀속·숫자 정본, 서식 정본(2열 표 허용), 홈판 제목 통계 17줄→규칙 3줄, 날짜 규율 정본으로 재계산
        // [2026-09-22 P1 4b] 프롬프트 다이어트 2차 — geo-overlay.prompt G1/G2/G4/자가점검 제거(권위 시그널·
        //   검증가능성 수치금지만 유지), exposure-structure ES-1/ES-2를 base SECTION 4로 병합·ES-3 역사서술
        //   3줄 제거로 재계산
        // [2026-09-22 P1 4b-2] official-exposure-rubric.prompt(영어 2,510자) + seo-90-quality.prompt
        //   (영어 881자) → 한국어 5줄 우선순위 블록 + SEO 전용 1줄로 축소(A#8/B#6)로 재계산
        // [2026-09-22 P1 홈판 병합] TITLE/GAMMA-7/RETENTION 정본화, ISSUE-STORY 통계 압축, MODE VOICE·90+·상위노출 원칙·
        //   구조 규칙·제목 조건 중복 제거, SD 오버레이 홈판 제외로 재계산
        // [2026-09-30] 문서 화자 말투 금지 — seo/base.prompt H6 ⛔ 확장(적혀 있습니다·해당 보도는·읽는 편이) +
        //   human-writing-anti-pattern §4 주체 귀속 조항·자가점검 1줄로 재계산
        // [2026-10-10] 덕트테이프 모델 정책(modelRegistry 2모델 정리 + 정규화 함수)으로 재계산
        // [2026-10-10 2차] 옛 gpt-image-2 → Sunburst 이관 규칙(normalizeOpenaiImageModel)으로 재계산
        // [2026-10-10 3차] 덕트테이프 기본 모델 Sunburst(옛 1/1.5/2·빈 값 → Sunburst, 명시 Flare 유지)로 재계산
        // [2026-10-20] 나노바나나2 = Nano Banana 2.1(gemini-nano-banana-2.1) + 직전 ID NANO_BANANA_2_PREV 로 재계산
        // [2026-11-03] 지원 종료 엔진 정리 — modelRegistry.normalizeImageProvider 의 deepinfra 별칭 접기 제거로 재계산
        // [2026-11-03] API 글 모델 최신화(gpt-6.x · Claude 5.5/5.1 · Gemini 3.8/3.5 Lite, modelRegistry 표시이름·해석) 로 재계산
        // [2026-11-05] 업체 홍보 개편(business/base.prompt [FLOOR]·[NEXT STEP]·[SEARCH], promptLoader·contentJsonPromptFormat, 업체 제목 프롬프트 정리)으로 재계산 (LF 체크아웃 바이트 기준)
        // [2026-11-05 2차] 업체 홍보: 다른 업체 상호·가격·사례 금지(입력 충실도 6번 · 최종 확인 7번)로 재계산
        // [2026-11-05 3차] 업체 홍보: 무관한 뉴스 금지 · 비어 있는 칸(🔇) 언급 금지로 재계산
        // [2026-11-06] SEO: 현재 상태 먼저 · 공식 자료 우선 · 키워드 반복 금지 · 같은 틀 반복 금지로 재계산
        // [2026-11-06] SEO: 현재 상태 먼저 · 공식 자료 우선 · 키워드 반복 금지 · 같은 틀 반복 금지로 재계산
        // [2026-11-06] SEO: 현재 상태 먼저 · 공식 자료 우선 · 키워드 반복 금지 · 같은 틀 반복 금지로 재계산
        // [2026-11-06] gpt-image-2.6 sunburst/flare 레지스트리 등록 + 기본 모델 변경(modelRegistry 1개만 바뀜)으로 재계산
        // [2026-11-07] 모델 목록 정리(Opus 5.5 · GPT-6 Astra · Gemini 4 Argon 선택지 - modelRegistry 1개만 바뀜)로 재계산
        // [2026-11-16] 홈판 지침 v5.2 1단계 — 홈판 프롬프트 7종 + 소제목 4~6개 정책 + 스포츠 배선으로 재계산
        //   (homefeed/base·health·it·living·fashion·entertainment·sports · headings-homefeed · promptLoader · contentJsonPromptFormat)
        //   + 제목 길이 33~42 → 25~40(홈판·제목 전용 프롬프트·점수기)
        // [2026-11-16] 홈판 평서체 주제(연예·스포츠·IT·자동차) 분기 — 베이스라인 대상 4개(promptLoader ·
        //   contentJsonPromptFormat · quality90Gate · humanlikeEval)로 재계산. 런타임 지문은 여기에 더해
        //   contentGenerator · contentVoiceProfile · content/homefeedPlainRegister(신규)도 함께 바뀜
        // [2026-11-16] 홈판 주제 장치 블록(9개 주제, content/homefeedTopicCraft) 배선 — promptLoader 로 재계산
        // [2026-11-17] 홈판 제목 규칙 한 줄(숫자에는 대상을 붙인다) — homefeed/base.prompt 로 재계산
        // [2026-12-01] 홈판 제목을 강의와 맞춤 — homefeed/base.prompt(순서: 앞쪽에 이름과 사건, 뒤쪽에 이야기) ·
        //   evaluators/homefeedEval(질문 표시 가치 신호 · 알고보니 · 길이 폭 정책)로 재계산
        // [2026-12-01 2차] 홈판 본문을 강의와 맞춤 — homefeed/base.prompt(도입 · 문단 2문장 · 숫자 대상 · 끝 질문 하나) ·
        //   promptLoader(구조 힌트 · 톤의 명사형 금지 · 마무리 문구) · contentJsonPromptFormat(끝 질문)으로 재계산
        // [2026-12-01 3차] 홈판 도입 금지 줄에 "피드에서 ○○를 보면 헷갈리죠" 정해진 공감 문구 · "~해 볼게요 전부" 추가(homefeed/base.prompt)로 재계산
        // [2026-12-08] homefeed/base.prompt 제목 [센 훅] 규칙 추가로 재계산
        // [2026-12-08] 홈판 강후킹 제목 규칙(promptLoader · contentJsonPromptFormat · base.prompt)으로 재계산
        // [2026-12-09] 홈판 본문을 R16 방식으로(도입 · 소제목 · 줄기 · 의견 · 맺음 · 존댓말 · 표 없음) — base · headings-homefeed ·
        //   homefeed-90-quality · fashion · health · life 프롬프트 + promptLoader · contentJsonPromptFormat 으로 재계산
        // [2026-12-11] Nano Banana 3 모델 등록 (modelRegistry 한 파일 변경 확인).
        // 시청 경험 근거를 명시한 두 프롬프트 변경을 검토한 뒤 측정한 기준값.
        // [2026-12-25] 쇼핑 화자 "제가 골라 드릴게요" 배선(promptLoader)으로 재계산
        'aefecd77db9d623d72dd369236d0342f13740c3a287cc8e9ef996ef1347627a9',
      candidateRuntimeSha256: CONTENT_QUALITY_V3_CANDIDATE_RUNTIME_SHA256,
    });

    for (const key of [
      'promptBundleSha256',
      'outputSchemaSha256',
      'corpusSha256',
      'legacyBaselineSha256',
      'candidateRuntimeSha256',
    ] as const) {
      const stale = metadata({ [key]: 'f'.repeat(64) });
      expect(evaluateContentQualityV3EvidenceAttestation(
        attestation(value, stale),
        value,
        'run-1',
      )).toEqual({ status: 'INVALID' });
    }
  });

  it('fails closed when the raw legacy baseline cannot be loaded', async () => {
    const value = evidence();
    const candidate = attestation(value);
    vi.resetModules();
    vi.doMock('node:fs', () => ({
      readFileSync: () => {
        throw new Error('baseline unavailable');
      },
    }));

    try {
      const freshModule = await import('../contentQualityV3/evidenceAttestation.js');
      expect(freshModule.evaluateContentQualityV3EvidenceAttestation(
        candidate,
        value,
        'run-1',
        RAW_EVIDENCE_PACKAGE_SHA256,
      )).toEqual({ status: 'INVALID' });
    } finally {
      vi.doUnmock('node:fs');
      vi.resetModules();
    }
  });

  it('detects evidence tampering and rejects stale current-artifact pins', () => {
    const originalEvidence = evidence();
    const originalAttestation = attestation(originalEvidence);
    const tamperedMetric: ContentQualityV3CanonicalEvidence = {
      ...originalEvidence,
      cases: [{ caseId: 'case-1', candidateQualityScore: 92 }],
    };
    const tamperedVerdict: ContentQualityV3CanonicalEvidence = {
      ...originalEvidence,
      pairwiseJudgments: [{
        judgmentId: 'judgment-1',
        runId: 'run-1',
        verdict: 'LEGACY_WIN',
      }],
    };
    const tamperedMetadata = {
      ...originalAttestation,
      corpusSha256: '5'.repeat(64),
    };
    const tamperedRunEvidence: ContentQualityV3CanonicalEvidence = {
      ...originalEvidence,
      pairwiseJudgments: [{
        judgmentId: 'judgment-1',
        runId: 'run-2',
        verdict: 'CANDIDATE_WIN',
      }],
    };
    const tamperedRunAttestation = {
      ...originalAttestation,
      runId: 'run-2',
    };

    for (const [candidate, candidateEvidence, runId] of [
      [originalAttestation, tamperedMetric, 'run-1'],
      [originalAttestation, tamperedVerdict, 'run-1'],
      [tamperedRunAttestation, tamperedRunEvidence, 'run-2'],
    ] as const) {
      expect(evaluateContentQualityV3EvidenceAttestation(
        candidate,
        candidateEvidence,
        runId,
      )).toEqual({ status: 'DIGEST_MISMATCH' });
    }

    expect(evaluateContentQualityV3EvidenceAttestation(
      tamperedMetadata,
      originalEvidence,
      'run-1',
    )).toEqual({ status: 'INVALID' });
  });

  it('rejects run replay against a different recorded run before approval', () => {
    const originalEvidence = evidence();
    const originalAttestation = attestation(originalEvidence);
    const replayedEvidence: ContentQualityV3CanonicalEvidence = {
      cases: [{ caseId: 'case-replayed', candidateQualityScore: 91 }],
      pairwiseJudgments: originalEvidence.pairwiseJudgments,
    };

    expect(evaluateContentQualityV3EvidenceAttestation(
      originalAttestation,
      replayedEvidence,
      'run-1',
    )).toEqual({ status: 'DIGEST_MISMATCH' });
    expect(evaluateContentQualityV3EvidenceAttestation(
      { ...originalAttestation, runId: 'run-2' },
      originalEvidence,
      'run-1',
    )).toEqual({ status: 'INVALID' });
  });

  it('rejects extra keys, accessors, custom prototypes, proxies, and invalid pinned metadata', () => {
    const value = evidence();
    const valid = attestation(value);
    let accessorReads = 0;
    const accessor = { ...valid };
    Object.defineProperty(accessor, 'artifactSha256', {
      configurable: true,
      enumerable: true,
      get: () => {
        accessorReads += 1;
        return valid.artifactSha256;
      },
    });
    const customPrototype = Object.assign(Object.create({ inherited: true }), valid);
    const hostileProxy = new Proxy({ ...valid }, {
      ownKeys: () => {
        throw new Error('hostile ownKeys trap');
      },
    });
    const invalidValues: unknown[] = [
      null,
      { ...valid, extra: true },
      accessor,
      customPrototype,
      hostileProxy,
      { ...valid, schemaVersion: 1 },
      { ...valid, provider: 'openai' },
      { ...valid, model: 'gemini-3.5-flash' },
      { ...valid, locale: 'en-US' },
      { ...valid, runId: '' },
      { ...valid, promptBundleSha256: 'A'.repeat(64) },
      { ...valid, candidateRuntimeSha256: 'A'.repeat(64) },
      { ...valid, rawEvidencePackageSha256: 'A'.repeat(64) },
      { ...valid, artifactSha256: 'not-a-sha256' },
    ];

    for (const invalidValue of invalidValues) {
      expect(evaluateContentQualityV3EvidenceAttestation(
        invalidValue,
        value,
        'run-1',
      )).toEqual({ status: 'INVALID' });
    }
    expect(accessorReads).toBe(0);
  });

  it('bounds direct canonicalization arrays, strings, and own keys against memory abuse', () => {
    const oversizedArray = new Array(50_001);
    const oversizedString = 'x'.repeat(4_097);
    const excessiveKeys = Object.fromEntries(
      Array.from({ length: 65 }, (_, index) => [`key${index}`, index]),
    );
    const sparseArray = new Array(1);
    const extraKeyArray = [{}] as unknown[] & { extra?: true };
    extraKeyArray.extra = true;
    const customPrototypeArray: unknown[] = [{}];
    Object.setPrototypeOf(customPrototypeArray, Object.create(Array.prototype));
    let excessiveDepth: Record<string, unknown> = { value: 'leaf' };
    for (let depth = 0; depth < 20; depth += 1) {
      excessiveDepth = { nested: excessiveDepth };
    }
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;

    for (const cases of [
      oversizedArray,
      [{ value: oversizedString }],
      [excessiveKeys],
      sparseArray,
      extraKeyArray,
      customPrototypeArray,
      [excessiveDepth],
      [cyclic],
    ]) {
      expect(() => computeContentQualityV3EvidenceArtifactSha256(
        { cases, pairwiseJudgments: [] },
        metadata(),
      )).toThrow('INVALID_EVIDENCE_ATTESTATION');
    }
  });

  it('rejects hostile direct evidence containers without invoking accessors', () => {
    let accessorReads = 0;
    const accessorEvidence = { pairwiseJudgments: [] } as Record<string, unknown>;
    Object.defineProperty(accessorEvidence, 'cases', {
      configurable: true,
      enumerable: true,
      get: () => {
        accessorReads += 1;
        return [];
      },
    });
    const extraEvidence = { cases: [], pairwiseJudgments: [], extra: true };
    const customPrototypeEvidence = Object.assign(
      Object.create({ inherited: true }),
      { cases: [], pairwiseJudgments: [] },
    );

    for (const candidate of [accessorEvidence, extraEvidence, customPrototypeEvidence]) {
      expect(() => computeContentQualityV3EvidenceArtifactSha256(
        candidate as unknown as ContentQualityV3CanonicalEvidence,
        metadata(),
      )).toThrow('INVALID_EVIDENCE_ATTESTATION');
    }
    expect(accessorReads).toBe(0);
  });

  it('does not accept environment, config-shaped, or extra-argument approval overrides', () => {
    const value = evidence();
    const fabricated = attestation(value);
    const envKey = 'CONTENT_QUALITY_V3_APPROVED_ARTIFACT_SHA256';
    const previous = process.env[envKey];
    process.env[envKey] = fabricated.artifactSha256;
    const invokeWithOverride = evaluateContentQualityV3EvidenceAttestation as unknown as (
      attestationValue: unknown,
      evidenceValue: ContentQualityV3CanonicalEvidence,
      expectedRunId: string,
      ignoredApprovalOverride: unknown,
    ) => ReturnType<typeof evaluateContentQualityV3EvidenceAttestation>;

    try {
      expect(invokeWithOverride(
        fabricated,
        value,
        'run-1',
        { approvedArtifactSha256: [fabricated.artifactSha256] },
      )).toEqual({ status: 'UNAPPROVED' });
    } finally {
      if (previous === undefined) delete process.env[envKey];
      else process.env[envKey] = previous;
    }
  });
});
