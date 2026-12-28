// Issue photo collection shared by the image tab and opted-in homefeed drafts.
// Inline bundle = single scope → all top-level identifiers prefixed issueCollect*.

import { ensureIssueCopyrightConsent, ensureIssueVisionChoice, issueVisionChoiceDirect } from './issueCollectConsent.js';
import { photoCheckRetryLoop } from './photoCheckChoice.js';
import { ISSUE_COLLECT_TITLE_ONLY_HINT, issueCollectReadArticleBody, issueCollectReadIntro } from './issueCollectArticle.js';
import { issueCollectMissingRequired, issueCollectReplacedLine, issueCollectSaveSlotImages, issueCollectSlotAction, issueCollectSummaryLine } from './issueCollectPlacement.js';
import { issueCollectGalleryReset, issueCollectGalleryShow } from './issueCollectGallery.js';

// Globals provided by other inlined modules (single-scope bundle).
declare function getCurrentImageHeadings(): any[];
declare function displayGeneratedImages(images: any[]): void;
declare function updatePromptItemsWithImages(images: any[]): void;
declare function updateReserveImagesThumbnails(): void;

const ISSUE_COLLECT_LOG = '[IssueCollect]';
const ISSUE_DISK_SAVE_CAP_PER_HEADING = 15;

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
    const bodyOf = (h: any): string => `${h?.photoHint ? `[넣을 사진: ${h.photoHint}]\n` : ''}${String(h?.content || h?.body || h?.summary || '')}`.trim(); // same line as content/photoNotes

    return headingTitles.map((title) => {
        const norm = issueCollectNormalizeTitle(title);
        const matches = norm ? scHeadings.filter((h: any) => issueCollectNormalizeTitle(h?.title) === norm) : [];
        const body = matches.length === 1 ? bodyOf(matches[0]) : '';
        return { title, body: body || undefined };
    });
}

/** Collect and save photos, returning the number of filled or replaced slots. */
export async function runIssueEndgameCollect(
    searchKeyword: string,
    appendLogFn: (msg: string) => void,
    opts?: { onlyEmptyHeadings?: boolean; mainKeyword?: string; isCurrentDraft?: () => boolean; direct?: boolean },
): Promise<number> {
    const draftChanged = () => opts?.isCurrentDraft?.() === false;
    const progressModal = (window as any).aiProgressModal || null;
    const progressTitle = '🏆 이슈 끝판왕 이미지 수집';
    const stopForDraftChange = () => {
        if (progressModal?.progressTitle?.textContent === progressTitle) progressModal.hide?.();
        appendLogFn('⏹️ 원고가 바뀌어 이전 글의 사진 배치를 중단했습니다.');
        return 0;
    };
    if (draftChanged()) return stopForDraftChange();
    const consent = await ensureIssueCopyrightConsent();
    if (draftChanged()) return stopForDraftChange();
    if (!consent) {
        appendLogFn('⛔ 저작권 동의가 없어 이슈 수집을 중단했습니다.');
        return 0;
    }
    const visionChoice = await (opts?.direct ? issueVisionChoiceDirect() : ensureIssueVisionChoice());
    if (draftChanged()) return stopForDraftChange();
    if (!visionChoice) {
        appendLogFn('⛔ 이미지 검사 방식을 고르지 않아 수집을 중단했습니다.');
        return 0;
    }
    appendLogFn(visionChoice.line || '🆓 사진 검사: 무료 판정');

    const currentHeadings = getCurrentImageHeadings();
    let headingTitles: string[] = currentHeadings.map(
        (h: any, i: number) => String(h?.title || '').trim() || `소제목 ${i + 1}`,
    );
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

    let unsubscribeProgress: (() => void) | undefined;
    try {
        progressModal?.show?.(progressTitle, {
            icon: '🏆',
            initialLog: `${headingTitles.length}개 소제목 · 뉴스·공식 사진부터 검수하고, 빈 칸과 부족한 원자료를 자동으로 보강합니다.`,
        });
        progressModal?.update?.(2, '🚀 수집 파이프라인 시동 중...');
        issueCollectGalleryReset();
        unsubscribeProgress = (window as any).api?.onIssueCollectProgress?.((info: any) => {
            if (draftChanged()) return;
            try {
                if (info?.preview) issueCollectGalleryShow(info.preview);
                if (typeof info?.percent === 'number' && info?.message) {
                    progressModal?.update?.(info.percent, info.message);
                    progressModal?.addLog?.(info.message);
                }
            } catch { /* modal update only */ }
        });
    } catch { /* progress UI is optional */ }

    let activeVisionMode = visionChoice.mode;
    let result: any;
    try {
        const issueCollectPayload = {
            title: searchKeyword,
            headings: headingInputs,
            mainKeyword: opts?.mainKeyword?.trim() || searchKeyword,
            intro: introText,
            articleBody,
            paidVisionCheck: visionChoice.paid,
            photoCheckMode: visionChoice.mode,
        };
        result = await (window as any).api.collectIssueImages(issueCollectPayload);
        if (draftChanged()) return stopForDraftChange();
        result = await photoCheckRetryLoop(
            result,
            // Rebuild consent on every attempt. Only the paid Claude button asks for a new, single-run approval.
            async (mode) => {
                if (draftChanged()) return undefined;
                activeVisionMode = mode;
                const next = await (window as any).api.collectIssueImages({
                    ...issueCollectPayload, photoCheckMode: mode,
                    paidVisionCheck: mode === 'api-claude', paidClaudePhotoRetry: mode === 'api-claude',
                });
                return draftChanged() ? undefined : next;
            },
            appendLogFn,
        );
    } catch (ipcError: any) {
        if (draftChanged()) return stopForDraftChange();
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

    if (draftChanged()) return stopForDraftChange();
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
        const lead = activeVisionMode === 'caption' ? '🆓 무료 판정으로 진행했습니다' : '⚠️ 고른 AI 엔진으로 이미지 검사를 할 수 없어 캡션 텍스트로 관련성을 판정했습니다(무료)';
        appendLogFn(`${lead} — 워터마크·로고는 무료 픽셀 검사로 걸렀지만(의심 ${wmSkipped}장 제외) 옅은 워터마크는 놓칠 수 있고 구도는 미검사입니다.`);
    }

    if (result.cancelled) appendLogFn('⏹️ 수집을 취소했습니다 — 그때까지 찾은 사진은 그대로 넣습니다.');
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
        // The user can minimize collection, change drafts or add a photo while
        // the IPC request or any of the slot's downloads are in flight.
        const filled = () => opts?.onlyEmptyHeadings && ImageManager?.getImages?.(heading)?.length > 0;
        if (filled()) continue;
        const placedUrls = Array.isArray(imageMap[heading]) ? imageMap[heading] : [];
        const candidates = Array.isArray(candidateMap[heading]) ? candidateMap[heading] : [];
        const saved = await issueCollectSaveSlotImages({ selectedUrls: placedUrls, candidates, sources: result.sources,
            reserveCap: result.cancelled ? 0 : ISSUE_DISK_SAVE_CAP_PER_HEADING,
            requireScoredFallback: stats.visionUsed === true,
            isFallbackUsed: url => ImageManager?.getAllImages?.()?.some((image: any) => image?.url === url),
            blockedFallbackUrls: [...Object.entries(imageMap).filter(([key]) => key !== heading).flatMap(([, urls]) => Array.isArray(urls) ? urls : []), ...placedForUI.map(image => image.url)],
            download: async (url) => {
                if (draftChanged() || filled()) return undefined;
                return (window as any).api?.downloadAndSaveImage?.(url, heading, postTitle, postId);
            },
        });
        if (draftChanged()) return stopForDraftChange();
        if (filled()) continue;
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

        const slotAction = issueCollectSlotAction(ImageManager?.getImages?.(heading));
        if (opts?.onlyEmptyHeadings && slotAction === 'replace') continue;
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
    const unfilled = headingTitles.filter(h => !ImageManager?.getImages?.(h)?.length);
    const emptyNote = unfilled.length ? ` · 빈칸 ${unfilled.length}개` : '';
    const noneFound = !result.cancelled && unfilled.length > 0 && placedCount + replacedCount === 0;
    if (unfilled.length) appendLogFn(`📷 사진을 확인해 주세요 — ${unfilled.join(' / ')}`);
    try {
        progressModal?.complete?.(!noneFound && !(missingImages > 0 && placedCount + replacedCount === 0), {
            successTitle: result.cancelled ? '수집 취소됨' : missingImages > 0 ? '사진 일부만 배치됨'
                : requiredMissing > 0 ? '수집 완료 · 자료 일부 미확보' : unfilled.length ? '사진 일부만 배치됨' : '이슈 수집 완료',
            successIcon: '🏆',
            failureTitle: missingImages ? '사진을 저장하지 못했습니다' : '원고에 맞는 사진을 찾지 못했습니다',
            failureIcon: '⚠️', failureLog: missingImages ? `기존 이미지를 유지했습니다. 연결 상태를 확인한 뒤 다시 수집해 주세요.${coverageNote}` : `원고를 유지했습니다${emptyNote}`,
            successLog: `${placedCount + replacedCount}칸 배치 · ${savedToDisk}장 저장${emptyNote}${missingImages ? ` · 사진 ${missingImages}장 저장 실패` : ''}${coverageNote}${savedToDisk > 0 ? ` (Downloads/naver-blog-images/${postTitle}/)` : ''}`,
        });
    } catch { /* ignore */ }
    try {
        window.dispatchEvent(new CustomEvent('image-collection-completed', { detail: { savedToDisk, postTitle } }));
    } catch { /* ignore */ }
    return placedCount + replacedCount;
}
