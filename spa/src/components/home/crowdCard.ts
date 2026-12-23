import { crowdSpots, perPost, stageLink, type StageRow } from '../../lib/crowdStage.mjs';
import { drawPerson, STAGE_GROUND, STAGE_INK } from './crowdDraw';

/** Portrait 4:5: fills a phone in KakaoTalk, Threads and Instagram without being cropped. */
export const CARD = { width: 1080, height: 1350 } as const;
const FACE = "'Pretendard Variable', Pretendard, system-ui, sans-serif";
const number = (value: number) => value.toLocaleString('ko-KR');

/** Largest size (down to `min`) at which the words fit in the given lines; Korean breaks at spaces, long words by letter. */
function fit(ctx: CanvasRenderingContext2D, text: string, width: number, max: number, min: number, lines: number) {
    for (let size = max; ; size -= 4) {
        ctx.font = `800 ${size}px ${FACE}`;
        const out: string[] = [];
        let line = '';
        for (const word of text.split(/\s+/)) {
            const joined = line ? `${line} ${word}` : word;
            if (!line || ctx.measureText(joined).width <= width) line = joined;
            else { out.push(line); line = word; }
        }
        out.push(line);
        if (size <= min || (out.length <= lines && out.every((part) => ctx.measureText(part).width <= width))) return { size, lines: out };
    }
}

/** The card people send: the same crowd, the keyword and the measured figures, and where it came from. */
export async function drawCrowdCard(canvas: HTMLCanvasElement, row: StageRow, seed: number): Promise<void> {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('이 브라우저에서는 카드를 만들 수 없습니다.');
    await document.fonts?.load(`800 60px ${FACE}`, row.keyword).catch(() => undefined);
    canvas.width = CARD.width;
    canvas.height = CARD.height;
    ctx.fillStyle = STAGE_GROUND;
    ctx.fillRect(0, 0, CARD.width, CARD.height);

    const top = 236;
    const area = { width: CARD.width, height: CARD.height - top - 120 };
    const paper = { x: CARD.width / 2, y: area.height / 2, width: 680, height: 400 };
    ctx.save();
    ctx.translate(0, top);
    const { step, spots } = crowdSpots(perPost(row), area, paper, seed, 1.9);
    for (const [index, spot] of spots.entries()) drawPerson(ctx, spot.x, spot.y, step, Math.atan2(paper.y - spot.y, paper.x - spot.x), (index * 7) % 5);
    ctx.translate(paper.x, paper.y);
    ctx.shadowColor = 'rgba(29, 22, 5, 0.28)';
    ctx.shadowBlur = 44;
    ctx.shadowOffsetY = 16;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(-paper.width / 2, -paper.height / 2, paper.width, paper.height, 22);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.textAlign = 'center';
    ctx.fillStyle = STAGE_INK;
    const oneLine = fit(ctx, row.keyword, paper.width - 80, 76, 54, 1);
    const word = oneLine.lines.length === 1 ? oneLine : fit(ctx, row.keyword, paper.width - 80, 68, 40, 2);
    const lineHeight = word.size * 1.16;
    const base = -62 - ((word.lines.length - 1) * lineHeight) / 2;
    word.lines.forEach((line, index) => ctx.fillText(line, 0, base + index * lineHeight));
    const figure = `글 하나에 ${number(perPost(row))}명꼴`;
    ctx.font = `900 82px ${FACE}`;
    const wide = ctx.measureText(figure).width;
    if (wide > paper.width - 72) ctx.font = `900 ${Math.floor((82 * (paper.width - 72)) / wide)}px ${FACE}`;
    ctx.fillText(figure, 0, 50);
    ctx.font = `500 33px ${FACE}`;
    ctx.fillStyle = '#545b63';
    ctx.fillText(`한 달 검색 ${number(row.searchVolume)}번 · 블로그 글 ${number(row.documentCount)}개`, 0, 126);
    ctx.restore();

    ctx.fillStyle = STAGE_INK;
    ctx.textAlign = 'left';
    ctx.font = `900 74px ${FACE}`;
    ctx.fillText('사람은 몰리는데', 64, 116);
    ctx.fillText('글이 모자란 자리', 64, 202);
    ctx.font = `700 36px ${FACE}`;
    ctx.fillText('leaderspro.kr', 64, CARD.height - 50);
    ctx.textAlign = 'right';
    ctx.font = `500 32px ${FACE}`;
    ctx.fillText('한 사람 = 검색 한 번', CARD.width - 64, CARD.height - 50);
}

export function cardFile(canvas: HTMLCanvasElement, row: StageRow): Promise<File> {
    return new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
            if (blob) resolve(new File([blob], `글감카드_${row.keyword.replace(/[\\/:*?"<>|\s]+/g, '_')}.png`, { type: 'image/png' }));
            else reject(new Error('카드 이미지를 만들지 못했습니다.'));
        }, 'image/png');
    });
}

export const cardLink = (row: StageRow) => stageLink(row.keyword);
