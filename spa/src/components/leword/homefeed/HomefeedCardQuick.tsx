import { useState } from 'react';
import type { Direction } from '../../../lib/homeDirection';
import type { BenchmarkCandidate } from '../../../lib/homefeedBenchmarkModel.mjs';
import type { KeywordEnrich } from '../../../lib/keywordEnrich.mjs';
import { channelCount, sourceTops } from './beginnerRank';
import { Thumb } from './BenchmarkSources';

type Props = {
    c: BenchmarkCandidate;
    /** The full writing instruction for this card. */
    instruction: string;
    /** A title written for this card, or '' when there is none yet. */
    title: string;
    direction: Direction;
    enrich?: KeywordEnrich;
};

/** Measured facts only: nothing here predicts exposure. */
function facts(c: BenchmarkCandidate, searchFirst: boolean, enrich?: KeywordEnrich): string[] {
    const grown = c.sources.map((s) => s.growth?.likes).filter((g) => g && g.change > 0).sort((a, b) => b!.change - a!.change)[0];
    const tops = sourceTops(c);
    const volume = enrich?.measure?.searchVolume;
    return [
        searchFirst ? '검색에 더 맞는 소재' : '',
        `관련 글 ${channelCount(c)}곳`,
        grown ? `공감 +${grown.change.toLocaleString('ko-KR')}` : '',
        tops ? `원문 블로그 홈판 ${tops}회` : '',
        typeof volume === 'number' ? `월 검색 ${volume.toLocaleString('ko-KR')}` : '',
    ].filter(Boolean);
}

/** What a closed card shows: photo, the title to use, how to write it, and the two copy buttons. */
export default function HomefeedCardQuick({ c, instruction, title, direction, enrich }: Props) {
    const way = direction.angle || c.summary;
    const [notice, setNotice] = useState('');
    const [manual, setManual] = useState('');
    const photo = c.sources.find((s) => s.image) ?? c.sources[0];
    async function copy(text: string, done: string) {
        try {
            await navigator.clipboard.writeText(text);
            setManual(''); setNotice(done);
        } catch {
            setManual(text); setNotice('아래 내용을 선택해 직접 복사하세요.');
        }
    }
    return <div className="hfq">
        {photo && <span className="hfq-photo"><Thumb s={photo} label="원문"/></span>}
        <div className="hfq-body">
            {title && <p className="hfq-title"><span>추천 제목</span><strong>{title}</strong></p>}
            {way && (direction.angle || !title) && <p className="hfq-way"><span>{direction.angle ? '비어 있는 각도' : '소재 요약'}</span>{way}</p>}
            <p className="hfq-facts">{facts(c, direction.searchFirst, enrich).map((text) => <span key={text}>{text}</span>)}</p>
        </div>
        <div className="hfq-actions">
            <button type="button" className="main" onClick={() => void copy(instruction, '작성 지시문을 복사했습니다. 검색이 되는 AI에 붙여 넣으세요.')}>작성 지시문 복사</button>
            {title && <button type="button" onClick={() => void copy(title, '추천 제목을 복사했습니다.')}>추천 제목 복사</button>}
        </div>
        {notice && <p className="hfq-notice" role="status">{notice}</p>}
        {manual && <textarea readOnly rows={4} aria-label="복사할 내용" value={manual} onFocus={(e) => e.currentTarget.select()}/>}
    </div>;
}
