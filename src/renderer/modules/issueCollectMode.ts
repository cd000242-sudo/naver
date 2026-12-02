// src/renderer/modules/issueCollectMode.ts
// 이슈 끝판왕 수집 mode: checkbox UI + renderer-side orchestration.
// Branches off the 이미지 관리탭 "AI 자동 수집" button; the legacy keyword/URL
// flows stay untouched when the checkbox is off.
// Inline bundle = single scope → all top-level identifiers prefixed issueCollect*.

import { ensureIssueCopyrightConsent, ensureIssueVisionChoice } from './issueCollectConsent.js';
import { photoCheckRetryLoop } from './photoCheckChoice.js';
import { ISSUE_COLLECT_TITLE_ONLY_HINT, issueCollectReadArticleBody, issueCollectReadIntro } from './issueCollectArticle.js';
import { issueCollectKeptLine, issueCollectReplacedLine, issueCollectSlotAction, issueCollectSummaryLine } from './issueCollectPlacement.js';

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

/**
 * 소제목별 본문 매칭. [2026-08-17] 정확 일치만 쓰던 기존 방식은 카드 제목에 배지·이모지가
 * 섞이면 실패해 본문이 통째로 빠졌고(AI가 후킹 소제목만 보고 검색어를 만들어 무관 이미지
 * 수집), 그래서 정규화 비교 → 부분 포함 → 인덱스 순서 폴백까지 3단으로 확장한다.
 */
function issueCollectBuildHeadingInputs(headingTitles: string[]): Array<{ title: string; body?: string }> {
    const sc = (window as any).currentStructuredContent;
    const scHeadings: any[] = Array.isArray(sc?.headings) ? sc.headings : [];
    const bodyOf = (h: any): string => String(h?.content || h?.body || h?.summary || '').trim();

    // 썸네일 카드처럼 본문 소제목이 아닌 항목을 제외한 실제 소제목 순서 목록
    const realHeadingTitles = headingTitles.filter((t) => !t.includes('썸네일') && !t.includes('마무리'));

    return headingTitles.map((title) => {
        const norm = issueCollectNormalizeTitle(title);
        let match = scHeadings.find((h: any) => issueCollectNormalizeTitle(h?.title) === norm);
        if (!match && norm.length >= 6) {
            match = scHeadings.find((h: any) => {
                const hn = issueCollectNormalizeTitle(h?.title);
                return hn.length >= 6 && (hn.includes(norm) || norm.includes(hn));
            });
        }
        if (!match) {
            // 인덱스 폴백 — 카드 순서와 본문 소제목 순서는 같은 구조에서 생성된다.
            const idx = realHeadingTitles.indexOf(title);
            if (idx >= 0 && scHeadings[idx]) match = scHeadings[idx];
        }
        const body = bodyOf(match);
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
    // [2026-09-17] 유료 AI 검사는 기본 OFF — 매 수집마다 무료/유료를 고른다(구독 엔진이면 묻지 않음).
    const visionChoice = await ensureIssueVisionChoice();
    if (!visionChoice) {
        appendLogFn('⛔ 이미지 검사 방식을 고르지 않아 수집을 중단했습니다.');
        return 0;
    }
    appendLogFn(visionChoice.paid ? '💳 이미지 검사: AI 검사(유료, 최저가 모델)' : '🆓 이미지 검사: 캡션 판정(무료)');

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
    appendLogFn('🧠 고른 AI 엔진이 제목·서론·본문 전체와 소제목을 읽고 사건 맥락을 파악 → 맥락 기반 검색 → 관련성 검증 중... (1~3분)');

    // [2026-08-16] 중앙 진행 모달 + 메인 프로세스 실시간 진행 이벤트 (사용자 요청:
    // "수집할 때 작업하는 화면이라도 띄우면 좋겠다"). 모달 실패는 수집에 영향 없음.
    const progressModal = (window as any).aiProgressModal || null;
    let unsubscribeProgress: (() => void) | undefined;
    try {
        progressModal?.show?.('🏆 이슈 끝판왕 이미지 수집', {
            icon: '🏆',
            initialLog: `${headingTitles.length}개 소제목 · 뉴스·공식 사진부터 찾고, 빈 칸만 넓혀 찾습니다. (1~3분)`,
        });
        progressModal?.update?.(2, '🚀 수집 파이프라인 시동 중...');
        unsubscribeProgress = (window as any).api?.onIssueCollectProgress?.((info: any) => {
            try {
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
        };
        result = await (window as any).api.collectIssueImages(issueCollectPayload);
        // [2026-11-15] The photo-check engine could not run (limit / login): ask how to go on, then collect again from the start.
        //   "직접 고를게요" hands the failure back unchanged, so it ends below exactly as before.
        result = await photoCheckRetryLoop(
            result,
            (mode) => (window as any).api.collectIssueImages({ ...issueCollectPayload, photoCheckMode: mode }),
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
        appendLogFn(`⚠️ 고른 AI 엔진으로 이미지 검사를 할 수 없어 캡션 텍스트로 관련성을 판정했습니다(무료) — 워터마크·로고는 무료 픽셀 검사로 걸렀지만(의심 ${wmSkipped}장 제외) 옅은 워터마크는 놓칠 수 있고 구도는 미검사입니다.`);
    }

    // Only a run that widened sends these lines (the notice and what it filled, or why it stopped); otherwise nothing is added.
    for (const line of Array.isArray(result.widen?.lines) ? result.widen.lines : []) appendLogFn(String(line));

    const ImageManager = (window as any).ImageManager;
    const postTitle = String(
        (window as any).currentStructuredContent?.selectedTitle
        || (window as any).currentStructuredContent?.title
        || searchKeyword,
    ).trim();
    const postId = `issue-${Date.now()}`;

    let placedCount = 0; let replacedCount = 0; let keptCount = 0; let emptyCount = 0;
    let savedToDisk = 0;
    const placedForUI: any[] = [];
    try { progressModal?.update?.(96, '💾 수집 이미지를 디스크에 저장하고 배치하는 중...'); } catch { /* ignore */ }

    for (const heading of headingTitles) {
        const placedUrls = imageMap[heading] || [];
        const candidates = candidateMap[heading] || [];

        // Save the surviving candidate pool to disk (manual replacement pool).
        const toSave = candidates.slice(0, ISSUE_DISK_SAVE_CAP_PER_HEADING);
        const savedByUrl: Record<string, { filePath?: string; previewDataUrl?: string }> = {};
        for (let idx = 0; idx < toSave.length; idx++) {
            try {
                const dl = await (window as any).api?.downloadAndSaveImage?.(toSave[idx].url, heading, postTitle, postId);
                if (dl?.success && dl.filePath) {
                    savedToDisk++;
                    if (placedUrls.includes(toSave[idx].url)) {
                        savedByUrl[toSave[idx].url] = { filePath: dl.filePath, previewDataUrl: dl.previewDataUrl };
                    }
                }
            } catch { /* per-image save failure is non-fatal */ }
        }

        if (placedUrls.length === 0) {
            emptyCount++;
            appendLogFn(`ℹ️ "${heading}" → 깨끗한 이미지 없음, 빈 슬롯 유지 (AI 생성 안 함)`);
            continue;
        }

        // [v2.11.421] A slot that already holds a picture: an engine-drawn one gives way to the real photo, a real one stays.
        const slotAction = issueCollectSlotAction(ImageManager?.getImages?.(heading));
        if (slotAction === 'keep-existing') {
            keptCount++;
            appendLogFn(issueCollectKeptLine(heading));
            continue;
        }

        // [2026-08-17] 소제목당 다중 배치 — 클린 상위 N장을 전부 ImageManager에 넣는다(바꿀 때는 대표 한 장만).
        (slotAction === 'replace-ai' ? placedUrls.slice(0, 1) : placedUrls).forEach((placedUrl, idx) => {
            const saved = savedByUrl[placedUrl] || {};
            const entry = {
                url: placedUrl,
                filePath: saved.filePath,
                previewDataUrl: saved.previewDataUrl || placedUrl,
                heading,
                prompt: heading,
                timestamp: Date.now() + idx,
                isCollected: true,
                savedToLocal: saved.filePath,
                source: 'issue-endgame',
                // Publisher + article page from main (og:site_name, else host) — same source line as 관련 사진 찾기.
                ...(result.sources?.[placedUrl] ? { sourceUrl: result.sources[placedUrl].sourceUrl, caption: result.sources[placedUrl].caption } : {}),
            };
            if (slotAction === 'replace-ai') ImageManager?.setImage?.(heading, entry);
            else { ImageManager?.addImage?.(heading, entry); placedCount++; }
            if (idx === 0) placedForUI.push({ ...entry });
        });
        if (slotAction === 'replace-ai') { replacedCount++; appendLogFn(issueCollectReplacedLine(heading)); }
    }

    if (placedForUI.length > 0) {
        try {
            // A replacement leaves other slots' pictures in place: redraw from the whole list, not only the new photos.
            const uiImages = replacedCount > 0 && typeof ImageManager?.getAllImages === 'function' ? ImageManager.getAllImages() : placedForUI;
            (window as any).generatedImages = (window as any).imageManagementGeneratedImages = uiImages;
            try { displayGeneratedImages(uiImages); } catch { /* grid not mounted */ }
            try { updatePromptItemsWithImages(uiImages); } catch { /* cards not mounted */ }
            try { updateReserveImagesThumbnails(); } catch { /* reserve UI not mounted */ }
        } catch (e: any) {
            console.warn(`${ISSUE_COLLECT_LOG} UI 갱신 실패 (저장은 정상): ${e?.message}`);
        }
    }

    appendLogFn(issueCollectSummaryLine({ placed: placedCount, replaced: replacedCount, kept: keptCount, empty: emptyCount, savedToDisk }));
    if (savedToDisk > 0) appendLogFn(`📁 저장 위치: Downloads/naver-blog-images/${postTitle}/`);
    try {
        progressModal?.complete?.(true, {
            successTitle: '이슈 수집 완료',
            successIcon: '🏆',
            successLog: `${placedCount + replacedCount}칸 배치 · ${savedToDisk}장 저장${savedToDisk > 0 ? ` (Downloads/naver-blog-images/${postTitle}/)` : ''}`,
        });
    } catch { /* ignore */ }
    try {
        window.dispatchEvent(new CustomEvent('image-collection-completed', { detail: { savedToDisk, postTitle } }));
    } catch { /* ignore */ }
    return placedCount + replacedCount;
}
