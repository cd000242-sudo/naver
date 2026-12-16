// src/renderer/modules/issueCollectMode.ts
// 이슈 끝판왕 수집 mode: checkbox UI + renderer-side orchestration.
// Branches off the 이미지 관리탭 "AI 자동 수집" button; the legacy keyword/URL
// flows stay untouched when the checkbox is off.
// Inline bundle = single scope → all top-level identifiers prefixed issueCollect*.

import { ensureIssueCopyrightConsent, ensureIssueVisionChoice } from './issueCollectConsent.js';
import { photoCheckRetryLoop } from './photoCheckChoice.js';
import { ISSUE_COLLECT_TITLE_ONLY_HINT, issueCollectReadArticleBody, issueCollectReadIntro } from './issueCollectArticle.js';
import { issueCollectMissingRequired, issueCollectReplacedLine, issueCollectSaveSlotImages, issueCollectSlotAction, issueCollectSummaryLine } from './issueCollectPlacement.js';
import { issueCollectGalleryReset, issueCollectGalleryShow } from './issueCollectGallery.js';

// Globals provided by other inlined modules (single-scope bundle).
declare function getCurrentImageHeadings(): any[];
declare function displayGeneratedImages(images: any[]): void;
declare function updatePromptItemsWithImages(images: any[]): void;
declare function updateReserveImagesThumbnails(): void;

// [2026-08-16] 사용자 요청으로 체크박스 옵트인 제거 — 키워드 모드는 항상 이슈 하네스가
// 기본 동작이다 (URL 입력 시에만 기존 URL 수집 유지, 분기는 headingImageGen.ts).
const ISSUE_COLLECT_LOG = '[IssueCollect]';
const ISSUE_DISK_SAVE_CAP_PER_HEADING = 15;

/** Match each heading title to its body paragraph from structuredContent. */
/** 배지·이모지·공백을 제거해 카드 제목과 본문 소제목을 같은 기준으로 비교한다. */
function issueCollectNormalizeTitle(s: string): string {
    return String(s || '')
        .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}️]/gu, '')
        .replace(/[·:,.!?"'()[\]]/g, '')
        .replace(/\s+/g, '')
        .trim();
}

/** Filtering empty slots changes indices: only an unambiguous normalized title owns a body. */
function issueCollectBuildHeadingInputs(headingTitles: string[]): Array<{ title: string; body?: string }> {
    const sc = (window as any).currentStructuredContent;
    const scHeadings: any[] = Array.isArray(sc?.headings) ? sc.headings : [];
    const bodyOf = (h: any): string => String(h?.content || h?.body || h?.summary || '').trim();

    return headingTitles.map((title) => {
        const norm = issueCollectNormalizeTitle(title);
        const matches = norm ? scHeadings.filter((h: any) => issueCollectNormalizeTitle(h?.title) === norm) : [];
        const body = matches.length === 1 ? bodyOf(matches[0]) : '';
        return { title, body: body || undefined };
    });
}

/**
 * Run the issue endgame collection and place/save results.
 * Returns the number of placed images.
 */
export async function runIssueEndgameCollect(
    searchKeyword: string,
    appendLogFn: (msg: string) => void,
    opts?: { onlyEmptyHeadings?: boolean },
): Promise<number> {
    // [2026-12-01] One way, no switch: news / official photos first, then only the still-empty headings are searched wider (main side).
    const consent = await ensureIssueCopyrightConsent();
    if (!consent) {
        appendLogFn('⛔ 저작권 동의가 없어 이슈 수집을 중단했습니다.');
        return 0;
    }
    // [2026-12-05] Every collection asks who checks the photos: a subscription, a paid AI (only when picked) or the free judgement.
    const visionChoice = await ensureIssueVisionChoice();
    if (!visionChoice) {
        appendLogFn('⛔ 이미지 검사 방식을 고르지 않아 수집을 중단했습니다.');
        return 0;
    }
    appendLogFn(visionChoice.line || '🆓 사진 검사: 무료 판정');

    const currentHeadings = getCurrentImageHeadings();
    let headingTitles: string[] = currentHeadings.map(
        (h: any, i: number) => String(h?.title || '').trim() || `소제목 ${i + 1}`,
    );
    // [2026-08-17] 공식문서 캡처 모드의 잔여 채움 — 캡처가 이미 배치된 소제목은
    // 검색 수집을 건너뛴다 (시간·API 절약, 캡처 우선 원칙).
    if (opts?.onlyEmptyHeadings) {
        const ImageManagerRef = (window as any).ImageManager;
        const before = headingTitles.length;
        headingTitles = headingTitles.filter((h) => {
            try { return !(ImageManagerRef?.getImages?.(h)?.length > 0); } catch { return true; }
        });
        if (headingTitles.length < before) {
            appendLogFn(`ℹ️ 이미 이미지가 있는 소제목 ${before - headingTitles.length}개는 수집 생략`);
        }
        if (headingTitles.length === 0) {
            appendLogFn('✅ 모든 소제목에 이미지가 이미 배치되어 추가 수집이 필요 없습니다.');
            return 0;
        }
    }
    if (headingTitles.length === 0) {
        appendLogFn('⚠️ 소제목이 없습니다. 글 생성 또는 소제목 분석 후 다시 시도하세요.');
        return 0;
    }

    const headingInputs = issueCollectBuildHeadingInputs(headingTitles);
    const introText = issueCollectReadIntro();
    const articleBody = issueCollectReadArticleBody();
    const bodiesFound = headingInputs.filter((h) => h.body).length;
    appendLogFn(`🏆 이슈 끝판왕 수집 시작: ${headingTitles.length}개 소제목 (본문 확보 ${bodiesFound}개, 서론 ${introText ? '확보' : '없음'})`);
    if (bodiesFound === 0 && !introText && !articleBody) {
        appendLogFn(`⚠️ 본문·서론을 못 읽었습니다 — ${ISSUE_COLLECT_TITLE_ONLY_HINT}`);
    }
    appendLogFn('🧠 제목·서론·본문과 소제목에 맞는 최신 자료를 찾고 사진을 검수합니다. 부족한 원자료는 검색을 바꿔 추적하므로 수분이 걸릴 수 있습니다.');

    // [2026-08-16] 중앙 진행 모달 + 메인 프로세스 실시간 진행 이벤트 (사용자 요청:
    // "수집할 때 작업하는 화면이라도 띄우면 좋겠다"). 모달 실패는 수집에 영향 없음.
    const progressModal = (window as any).aiProgressModal || null;
    let unsubscribeProgress: (() => void) | undefined;
    try {
        progressModal?.show?.('🏆 이슈 끝판왕 이미지 수집', {
            icon: '🏆',
            initialLog: `${headingTitles.length}개 소제목 · 뉴스·공식 사진부터 검수하고, 빈 칸과 부족한 원자료를 자동으로 보강합니다.`,
        });
        progressModal?.update?.(2, '🚀 수집 파이프라인 시동 중...');
        issueCollectGalleryReset();
        unsubscribeProgress = (window as any).api?.onIssueCollectProgress?.((info: any) => {
            try {
                // [2026-12-16] A picture just captured or placed: one more thumbnail in the "가져온 사진" row.
                if (info?.preview) issueCollectGalleryShow(info.preview);
                if (typeof info?.percent === 'number' && info?.message) {
                    progressModal?.update?.(info.percent, info.message);
                    progressModal?.addLog?.(info.message);
                }
            } catch { /* modal update only */ }
        });
    } catch { /* progress UI is optional */ }

    let result: any;
    try {
        const issueCollectPayload = {
            title: searchKeyword,
            headings: headingInputs,
            mainKeyword: searchKeyword,
            intro: introText,
            articleBody,
            paidVisionCheck: visionChoice.paid,
            photoCheckMode: visionChoice.mode,
        };
        result = await (window as any).api.collectIssueImages(issueCollectPayload);
        // [2026-11-15] The photo-check engine could not run (limit / login): ask how to go on, then collect again from the start.
        //   "직접 고를게요" hands the failure back unchanged, so it ends below exactly as before.
        result = await photoCheckRetryLoop(
            result,
            // The re-run offers subscriptions and the free check only: the paid consent of the first pick must not ride along.
            (mode) => (window as any).api.collectIssueImages({ ...issueCollectPayload, paidVisionCheck: false, photoCheckMode: mode }),
            appendLogFn,
        );
    } catch (ipcError: any) {
        // Thrown (not returned) failure — close the modal before rethrowing,
        // otherwise it stays stuck at the last percent.
        try {
            progressModal?.complete?.(false, {
                failureTitle: '이슈 수집 실패',
                failureIcon: '❌',
                failureLog: ipcError?.message || String(ipcError),
            });
        } catch { /* ignore */ }
        throw ipcError;
    } finally {
        try { unsubscribeProgress?.(); } catch { /* ignore */ }
    }

    if (!result?.success) {
        appendLogFn(`❌ 이슈 수집 실패: ${result?.message || '알 수 없는 오류'}`);
        try {
            progressModal?.complete?.(false, {
                failureTitle: '이슈 수집 실패',
                failureIcon: '❌',
                failureLog: result?.message || '알 수 없는 오류',
            });
        } catch { /* ignore */ }
        return 0;
    }

    const imageMap: Record<string, string[]> = result.images || {};
    const candidateMap: Record<string, any[]> = result.candidates || {};
    const stats = result.stats || {};
    appendLogFn(`📊 후보 ${stats.totalCandidates ?? '?'}장 → 필터 ${stats.afterFilter ?? '?'}장 → 클린 ${stats.cleanTotal ?? '?'}장 (AI플랜: ${stats.aiPlanUsed ? 'ON' : '휴리스틱'})`);
    if (!stats.aiPlanUsed) appendLogFn(`⚠️ 본문 분석 실패 — 소제목 글자로 검색했습니다${stats.planFallbackReason ? ` (${stats.planFallbackReason})` : ''}`);
    if (stats.visionUsed) {
        const engine = stats.visionVendor ? ` · ${stats.visionVendor}${stats.visionFree ? ' (구독, 추가 과금 0)' : ''}` : '';
        appendLogFn(`👁️ Vision 게이트${engine}: ${stats.visionInspected ?? 0}장 검사, 지각 중복 ${stats.perceptualDuplicates ?? 0}장 통합`);
    } else {
        const wmSkipped = Number(stats.watermarkRejected) || 0;
        // The owner may have picked the free check at the start window: that is a choice, not an engine failure.
        const lead = visionChoice.mode === 'caption' ? '🆓 무료 판정으로 진행했습니다' : '⚠️ 고른 AI 엔진으로 이미지 검사를 할 수 없어 캡션 텍스트로 관련성을 판정했습니다(무료)';
        appendLogFn(`${lead} — 워터마크·로고는 무료 픽셀 검사로 걸렀지만(의심 ${wmSkipped}장 제외) 옅은 워터마크는 놓칠 수 있고 구도는 미검사입니다.`);
    }

    // [2026-12-16] Cancelled from the progress window: what was found before the stop is still placed below.
    if (result.cancelled) appendLogFn('⏹️ 수집을 취소했습니다 — 그때까지 찾은 사진은 그대로 넣습니다.');
    // Only a run that widened sends these lines (the notice and what it filled, or why it stopped); otherwise nothing is added.
    for (const line of Array.isArray(result.widen?.lines) ? result.widen.lines : []) appendLogFn(String(line));

    const ImageManager = (window as any).ImageManager;
    const postTitle = String(
        (window as any).currentStructuredContent?.selectedTitle
        || (window as any).currentStructuredContent?.title
        || searchKeyword,
    ).trim();
    const postId = `issue-${Date.now()}`;

    let placedCount = 0; let replacedCount = 0; let emptyCount = 0; // counted per slot
    let savedToDisk = 0; let saveFailures = 0; let missingImages = 0;
    const placedForUI: any[] = [];
    try { progressModal?.update?.(96, '💾 수집 이미지를 디스크에 저장하고 배치하는 중...'); } catch { /* ignore */ }

    for (const heading of headingTitles) {
        const placedUrls = Array.isArray(imageMap[heading]) ? imageMap[heading] : [];
        const candidates = Array.isArray(candidateMap[heading]) ? candidateMap[heading] : [];
        const saved = await issueCollectSaveSlotImages({ selectedUrls: placedUrls, candidates, sources: result.sources,
            reserveCap: ISSUE_DISK_SAVE_CAP_PER_HEADING,
            blockedFallbackUrls: [...Object.entries(imageMap).filter(([key]) => key !== heading).flatMap(([, urls]) => Array.isArray(urls) ? urls : []), ...placedForUI.map(image => image.url)],
            download: async (url) => (window as any).api?.downloadAndSaveImage?.(url, heading, postTitle, postId),
        });
        savedToDisk += saved.savedToDisk; saveFailures += saved.failedDownloads; missingImages += saved.missing;
        if (saved.failedDownloads) appendLogFn(`⚠️ "${heading}" 사진 저장 실패 ${saved.failedDownloads}장${saved.replacements ? ` · 같은 소제목 검수 사진 ${saved.replacements}장으로 대체` : ''}`);
        if (saved.images.length === 0 && placedUrls.length > 0) {
            appendLogFn(`⚠️ "${heading}" → 저장 가능한 사진이 없어 기존 이미지를 유지합니다.`);
            continue;
        }

        if (placedUrls.length === 0) {
            emptyCount++;
            appendLogFn(`ℹ️ "${heading}" → 맞는 사진을 못 찾아 그대로 둡니다 (AI 생성 안 함)`);
            continue;
        }

        // [v2.11.422] Collecting again replaces what the slot held (owner 2026-12-02); an empty slot is simply filled.
        const slotAction = issueCollectSlotAction(ImageManager?.getImages?.(heading));
        // [2026-08-17] 소제목당 다중 배치 — 클린 상위 N장을 전부 ImageManager에 넣는다.
        const entries = saved.images.map((photo, idx) => {
            return {
                ...photo,
                previewDataUrl: photo.previewDataUrl || photo.url,
                heading,
                prompt: heading,
                timestamp: Date.now() + idx,
                isCollected: true,
                savedToLocal: photo.filePath,
                source: 'issue-endgame',
            };
        });
        if (slotAction === 'replace' && typeof ImageManager?.replaceImages === 'function') ImageManager.replaceImages(heading, entries);
        else entries.forEach((entry) => ImageManager?.addImage?.(heading, entry));
        placedForUI.push(...entries.map((entry) => ({ ...entry })));
        if (slotAction === 'replace') { replacedCount++; appendLogFn(issueCollectReplacedLine(heading)); } else placedCount++;
        // [2026-12-16] A captured broadcast scene: which clip and which moment ("2분 13초"). Screen only — the caption is not changed.
        for (const photo of saved.images) if (photo.sourceDetail) appendLogFn(`🎬 "${heading}" ← ${photo.sourceDetail}`);
    }

    if (placedForUI.length > 0) {
        try {
            // Semi-auto publishing reads this same manager. Show every selected photo even on the first
            // collection, including second photos and unchanged slots; disk-only candidates stay out.
            const uiImages = typeof ImageManager?.getAllImages === 'function' ? ImageManager.getAllImages() : placedForUI;
            (window as any).generatedImages = (window as any).imageManagementGeneratedImages = uiImages;
            try { displayGeneratedImages(uiImages); } catch { /* grid not mounted */ }
            try { updatePromptItemsWithImages(uiImages); } catch { /* cards not mounted */ }
            try { updateReserveImagesThumbnails(); } catch { /* reserve UI not mounted */ }
        } catch (e: any) {
            console.warn(`${ISSUE_COLLECT_LOG} UI 갱신 실패 (저장은 정상): ${e?.message}`);
        }
    }

    const requiredMissing = issueCollectMissingRequired(result.coverage, heading => ImageManager?.getImages?.(heading) || []);
    const coverageNote = requiredMissing > 0 ? ` · 필수 자료 ${requiredMissing}칸 미확보` : '';
    const placementSummary = issueCollectSummaryLine({ placed: placedCount, replaced: replacedCount, empty: emptyCount, savedToDisk });
    appendLogFn((missingImages > 0 ? placementSummary.replace('✅ 이슈 끝판왕 수집 완료:', placedCount + replacedCount > 0 ? '⚠️ 사진 일부만 배치됨:' : '⚠️ 사진 저장 실패:') : placementSummary) + coverageNote);
    if (saveFailures) appendLogFn(`⚠️ 사진 저장 실패 ${saveFailures}장 · 미배치 ${missingImages}장. 저장된 사진만 반영했습니다. 연결 상태를 확인한 뒤 다시 수집해 주세요.`);
    if (savedToDisk > 0) appendLogFn(`📁 저장 위치: Downloads/naver-blog-images/${postTitle}/`);
    try {
        progressModal?.complete?.(!(missingImages > 0 && placedCount + replacedCount === 0), {
            successTitle: result.cancelled ? '수집 취소됨' : missingImages > 0 ? '사진 일부만 배치됨' : requiredMissing > 0 ? '수집 완료 · 자료 일부 미확보' : '이슈 수집 완료',
            successIcon: '🏆',
            failureTitle: '사진을 저장하지 못했습니다', failureIcon: '⚠️', failureLog: `기존 이미지를 유지했습니다. 연결 상태를 확인한 뒤 다시 수집해 주세요.${coverageNote}`,
            successLog: `${placedCount + replacedCount}칸 배치 · ${savedToDisk}장 저장${missingImages ? ` · 사진 ${missingImages}장 저장 실패` : ''}${coverageNote}${savedToDisk > 0 ? ` (Downloads/naver-blog-images/${postTitle}/)` : ''}`,
        });
    } catch { /* ignore */ }
    try {
        window.dispatchEvent(new CustomEvent('image-collection-completed', { detail: { savedToDisk, postTitle } }));
    } catch { /* ignore */ }
    return placedCount + replacedCount;
}
