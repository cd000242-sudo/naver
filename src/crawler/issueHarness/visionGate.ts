// src/crawler/issueHarness/visionGate.ts
// Vision gate: the only stage that actually LOOKS at each image.
// Rejects visible watermarks, text overlays (captions/subtitles), and
// press/broadcast logos — URL heuristics cannot see any of these.
// 판정 벤더는 사용자가 고른 글생성 엔진을 따라간다(visionRoute.ts) — GPT면 GPT,
// Claude면 Claude, 에이전트면 구독 CLI(API 과금 0). 8장씩 묶어 한 번에 보내고
// 실행당 상한(visionBudget)으로 최악의 비용을 막는다.

import { toVisionJpegBase64, type FetchedCandidate } from './candidateFetcher.js';
import { judgeImagesWithRoute } from './visionJudges.js';
import { classifyVisionEngineFailure } from './visionEngineError.js';
import type { IssueVisionRoute } from './visionRoute.js';
import { isBroadcastSceneCandidate } from './sceneCaptureFiles.js';

const LOG = '[IssueVisionGate]';
const BATCH_SIZE = 8;

export interface VisionVerdict {
  clean: boolean;
  reason?: string;
  /**
   * [2026-08-18] 주체가 단독(또는 주인공)으로 담긴 사진인가.
   * 여러 인물이 섞인 기사 콜라주보다 단독 사진을 우선 배치하기 위한 랭킹 신호.
   * 판정 실패/누락 시 false — 통과 여부에는 영향 없고 순위만 뒤로 밀린다.
   */
  soloSubject?: boolean;
}

export interface VisionGateBudget {
  /** Max images inspected per collection run (cost ceiling). */
  maxImages: number;
  inspected: number;
}

export function createVisionBudget(maxImages = 120): VisionGateBudget {
  return { maxImages, inspected: 0 };
}

/** 주제 컨텍스트 — 관련성 판정의 기준. 없으면 관련성 검사를 못 하므로 게이트가 막는다. */
export interface VisionSubjectContext {
  /** 글의 핵심 주체 (인물/팀). 예: "한다감" */
  mainSubject: string;
  /** 이 후보들이 들어갈 소제목 */
  heading: string;
  /**
   * [2026-08-17] 사건 맥락 — 소제목만으로는 "무슨 일인지" 모른다.
   * 예: "한다감이 시험관 시술로 임신, 미운 우리 새끼에서 남편이 눈물"
   */
  contextSummary?: string;
  /** 사건 무대 프로그램·행사명 (예: "미운 우리 새끼") */
  programName?: string;
  /** 이 소제목의 본문 발췌 — 어떤 장면을 원하는지 판정 기준 */
  headingBody?: string;
  /** [2026-09-17] 주체 유형 — private 면 공인 사진은 전부 동명이인으로 본다. */
  subjectType?: import('./types.js').IssueSubjectType;
}

/**
 * [2026-08-17] 관련성 판정 추가 — 라이브 실측: "깨끗한 고양이 사진"과
 * "깨끗한 패션 화보"가 워터마크/자막/로고/품질 4항목을 전부 통과해 연예 이슈
 * 글에 배치됐다. 게이트가 "깨끗한가"만 보고 "주제와 맞는가"를 안 봤기 때문.
 * 같은 배치 호출에 relevant 판정을 얹어 비용 증가 없이 막는다 (fail-closed).
 */
/**
 * [2026-11-29] Scenes captured from a broadcaster's own YouTube clip carry subtitles and the channel logo by design
 * (사장님 본보기 글 = 자막이 박힌 방송 화면 + "사진 : 채널A …"). For them only relevance, photo-ness and quality decide.
 */
const BROADCAST_SCENE_RULE = `
# 방송 장면 캡처
이 이미지들은 방송사 공식 영상에서 직접 캡처한 방송 장면입니다. 방송 자막·프로그램 로고·방송사 워터마크는
정상이므로 감점하지 않습니다(watermark·textOverlay 는 판정에 쓰지 않음). 방송 장면은 카메라로 찍은 화면이므로
isPhoto=true 로 봅니다. 단, 광고 화면·검은 화면·장면 전환 효과만 있는 화면은 lowQuality=true.
`;

function buildVisionPrompt(ctx: VisionSubjectContext, broadcastScene = false): string {
  const body = String(ctx.headingBody || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  return `당신은 블로그용 이미지 검수자입니다. 아래 이미지들을 순서대로 검사하세요.

# 이 글이 다루는 사건
- 핵심 주체: ${ctx.mainSubject}
${ctx.subjectType === 'private' ? `- 주체 신원: 유명인이 아닌 사건 당사자(일반인)입니다. 얼굴이 공개된 인물이 아니므로
  연예인·아이돌·치어리더·운동선수·배우 등 공인의 화보·무대·경기·방송 출연 사진은 이름이 같아도
  동명이인입니다 → relevant=false. 사건 당사자임을 사진 맥락(사건 현장·문서·해당 보도 자막)으로
  확인할 수 없으면 false.
` : ''}${ctx.programName ? `- 사건 무대(프로그램/행사): ${ctx.programName}\n` : ''}${ctx.contextSummary ? `- 사건 요약: ${ctx.contextSummary}\n` : ''}- 이 이미지가 들어갈 소제목: ${ctx.heading}
${body ? `- 해당 소제목 본문: ${body}\n` : ''}
각 이미지에 대해 판정:
- relevant: 이 사진이 위 사건의 주체 본인(인물이면 그 인물)이 담겼거나, 사건 무대(해당
  프로그램/행사 현장)를 보여주는가.
  ⚠️ 주체가 인물인데 다른 사람·동물·상품·풍경·패션화보만 있으면 false.
  주체 인물이 사진에 없으면 false. 확신 없으면 false.
  ✅ 소제목 문구와 글자 그대로 안 맞아도, 사건의 주체·무대가 맞으면 true
     (소제목은 후킹 표현이라 글자 그대로 볼 필요 없음).
- watermark: 사진 위에 얹힌 반투명/각인 워터마크가 보이는가.
  ⚠️ 언론사명·사이트 주소 글자(예: "○○뉴스", "www.○○.co.kr")가 사진 위에 얹혀 있으면
  크기가 작아도 반드시 true. 스톡사진 판매 마크도 true.
  ✅ 글자 없는 아주 작은 방송사 채널 심볼(로고 마크)만 있으면 false로 둔다.
- textOverlay: 자막·캡션·제목 텍스트·말풍선 등 글자가 이미지 위에 얹혀 있는가
  (옷의 로고 프린트, 배경 간판·현수막의 자연스러운 글자는 제외)
- lowQuality: 심하게 흐리거나 깨졌거나 스크린샷 UI(브라우저·앱 화면)가 섞여 있는가

- isPhoto: 카메라로 촬영된 실제 사진인가.
  ⚠️ 차트·통계 그래프·앱/웹 화면 캡처·순위표·포스터·로고 이미지·글자만 있는 이미지·
  일러스트는 false. (실측: 멜론 차트 캡처가 인물 사진 자리에 들어갔다)
- soloSubject: 주체가 혼자 담겼거나 명백한 주인공인가. 여러 인물이 나란히 배치된
  콜라주·단체사진이면 false (탈락 사유는 아니고 순위만 뒤로 밀림)

${broadcastScene ? `${BROADCAST_SCENE_RULE}
clean = relevant와 isPhoto가 모두 true이고 lowQuality가 아니오일 때만 true.` : 'clean = relevant와 isPhoto가 모두 true이고, watermark·textOverlay·lowQuality 3가지가 모두 아니오일 때만 true.'}
reason에는 false인 이유를 짧게 쓰세요 (예: "무관-고양이", "자막", "워터마크").

응답은 JSON 배열만 출력 (이미지 순서대로, 설명 금지):
[{"index":1,"relevant":true,"isPhoto":true,"clean":true,"soloSubject":true,"reason":""},{"index":2,"relevant":false,"isPhoto":false,"clean":false,"soloSubject":false,"reason":"차트 캡처"}]`;
}

/** Exported for unit tests — fail-closed verdict parsing. */
export function parseVerdicts(text: string, count: number): VisionVerdict[] {
  const fallback: VisionVerdict[] = Array.from({ length: count }, () => ({
    clean: false,
    reason: 'parse-failed',
  }));
  const cleaned = text.replace(/```(?:json)?/gi, '').trim();
  const jsonMatch = cleaned.match(/\[[\s\S]*\]/);
  if (!jsonMatch) return fallback;
  try {
    const parsed = JSON.parse(jsonMatch[0]) as Array<{ index?: number; clean?: boolean; relevant?: boolean; isPhoto?: boolean; soloSubject?: boolean; reason?: string }>;
    return Array.from({ length: count }, (_, i) => {
      const match = parsed.find((p) => p.index === i + 1);
      // Fail-closed: an image the model did not judge is NOT clean.
      if (!match) return { clean: false, reason: 'no-verdict' };
      // 관련성은 별도 AND 조건 — 모델이 clean=true를 주면서 relevant를 빼먹거나
      // false로 주는 경우가 있어(라이브 실측: 무관 사진 통과) 코드에서 강제한다.
      const relevant = match.relevant === true;
      // [2026-08-18] 실제 사진 요건 — 차트 캡처·그래픽이 인물 자리에 들어가던 실측 대응.
      // 모델이 isPhoto를 빼먹으면 통과 불가(fail-closed).
      const isPhoto = match.isPhoto === true;
      const cleanFlags = match.clean === true;
      const reasonFallback = !relevant ? 'irrelevant' : (!isPhoto ? 'not-photo' : '');
      return {
        clean: relevant && isPhoto && cleanFlags,
        reason: String(match.reason || reasonFallback),
        soloSubject: match.soloSubject === true,
      };
    });
  } catch {
    return fallback;
  }
}

async function judgeBatch(
  batch: FetchedCandidate[],
  route: IssueVisionRoute,
  ctx: VisionSubjectContext,
): Promise<VisionVerdict[]> {
  const images = [];
  for (const item of batch) {
    images.push({ base64: await toVisionJpegBase64(item.buffer) });
  }
  const scene = batch.every((item) => isBroadcastSceneCandidate(item.candidate));
  const text = await judgeImagesWithRoute(images, buildVisionPrompt(ctx, scene), route);
  return parseVerdicts(text.trim(), batch.length);
}

/**
 * Run the Vision gate over fetched candidates.
 * Returns only clean survivors: broadcast scenes first (judged in their own batches), then the rest in input order.
 * - No usable route → the caller never gets here (free caption gate instead).
 * - Budget exhausted → remaining images are not inspected (not passed).
 * - A failed batch call rejects that batch (fail-closed, never fail-open).
 * - Exception: a usage limit / lost login / refused key throws VisionEngineUnavailableError at the first failure
 *   (the check cannot run at all — see visionEngineError.ts), so no further batch is sent.
 */
export async function runVisionGate(
  items: FetchedCandidate[],
  route: IssueVisionRoute,
  budget: VisionGateBudget,
  ctx: VisionSubjectContext,
  earlyExitAt?: number,
): Promise<FetchedCandidate[]> {
  if (items.length === 0) return [];
  // 주체가 없으면 관련성을 판정할 기준이 없다 → 전량 탈락(빈 슬롯).
  // 엉뚱한 이미지를 배치하는 것보다 비우는 게 낫다는 정책과 동일.
  if (!ctx.mainSubject?.trim()) {
    console.warn(`${LOG} ⛔ 핵심 주체 미상 — 관련성 판정 불가로 ${items.length}장 전량 미배치`);
    return [];
  }
  const survivors: FetchedCandidate[] = [];
  // A batch never mixes broadcast scenes with other photos: each kind gets its own rule in the prompt.
  const scenes = items.filter((item) => isBroadcastSceneCandidate(item.candidate));
  const queue = [...scenes, ...items.filter((item) => !isBroadcastSceneCandidate(item.candidate))];

  for (let i = 0; i < queue.length; ) {
    if (earlyExitAt !== undefined && survivors.length >= earlyExitAt) break;
    const remainingBudget = budget.maxImages - budget.inspected;
    if (remainingBudget <= 0) {
      console.log(`${LOG} 💸 비전 예산 소진 (${budget.maxImages}장) — 잔여 후보 미검사`);
      break;
    }
    const groupEnd = i < scenes.length ? scenes.length : queue.length;
    const batch = queue.slice(i, Math.min(i + BATCH_SIZE, i + remainingBudget, groupEnd));
    i += batch.length;
    budget.inspected += batch.length;
    try {
      const verdicts = await judgeBatch(batch, route, ctx);
      batch.forEach((item, idx) => {
        if (verdicts[idx]?.clean) {
          // 단독 인물 여부를 후보에 실어 보낸다 — 랭킹에서 콜라주보다 앞세운다.
          survivors.push({ ...item, soloSubject: verdicts[idx]?.soloSubject === true });
        } else {
          console.log(
            `${LOG} 🚫 탈락 (${verdicts[idx]?.reason || '?'}): ${item.candidate.url.slice(0, 70)}`,
          );
        }
      });
    } catch (error) {
      // A usage limit / lost login / refused key fails every remaining call the same way — stop now and say why
      // instead of burning one call per batch and reporting "no matching photo".
      const unavailable = classifyVisionEngineFailure(error, route);
      if (unavailable) {
        console.warn(`${LOG} ⛔ 검사 엔진 사용 불가 (${unavailable.reason}) — 수집을 멈춥니다: ${unavailable.message}`);
        throw unavailable;
      }
      console.warn(`${LOG} ⚠️ 배치 검사 실패 (fail-closed, ${batch.length}장 탈락): ${(error as Error).message}`);
    }
  }

  console.log(`${LOG} ✅ ${items.length}장 중 ${survivors.length}장 통과 (검사 누적 ${budget.inspected}장)`);
  return survivors;
}
