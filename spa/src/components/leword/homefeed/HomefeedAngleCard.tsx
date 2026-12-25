import { useState } from 'react';
import type { AnglePack } from '../../../lib/anglePack';
import type { BenchmarkCandidate } from '../../../lib/homefeedBenchmarkModel.mjs';
import { homeInstruction, type WritingInput } from '../../../lib/homeWriting';
import { HomeSteps } from '../HomeSteps';
import { Thumb } from './BenchmarkSources';
import './HomefeedAngleCard.css';

type Props = { c: BenchmarkCandidate; pack: AnglePack; input: WritingInput; open: boolean };

const isPost = (url: string) => /blog\.naver\.com/.test(url);
const Source = ({ url }: { url: string }) => <a href={url} target="_blank" rel="noopener noreferrer">{isPost(url) ? '블로그 글' : '기사'} ↗</a>;

/**
 * A benchmark card with angles found for it (2026-12-25 owner: "I do not know how to use this card").
 * Three things in order: pick an angle, pick a title, copy the instruction. The rest is there when the reader asks for it.
 */
export default function HomefeedAngleCard({ c, pack, input, open }: Props) {
    const [at, setAt] = useState(0);
    const [second, setSecond] = useState(false);
    const [word, setWord] = useState('');
    const [notice, setNotice] = useState('');
    const [manual, setManual] = useState('');
    const angle = pack.angles[at] ?? pack.angles[0];
    const title = (second && angle.titles[1]) || angle.titles[0];
    const own: WritingInput = { ...input, title, written: true, pack };
    const hook = pack.hooks.find((item) => item.word === word);
    const photo = c.sources.find((source) => source.image) ?? c.sources[0];

    async function copy(text: string, done: string) {
        try {
            await navigator.clipboard.writeText(text);
            setManual(''); setNotice(done);
        } catch {
            setManual(text); setNotice('아래 내용을 선택해 직접 복사하세요.');
        }
    }
    const choose = (next: () => void) => { next(); setNotice(''); setManual(''); };

    return <div className="hfa">
        <div className="hfa-step">
            <p className="hfa-label">1. 각도를 고르세요</p>
            <div className="hfa-kinds" role="group" aria-label="각도 고르기">
                {pack.angles.map((item, i) => <button key={item.kind} type="button" aria-pressed={i === at} onClick={() => choose(() => { setAt(i); setSecond(false); })}>{item.kind}</button>)}
            </div>
            <div className="hfa-why">
                {photo && <span className="hfa-photo"><Thumb s={photo} label="원문"/></span>}
                <p>{angle.why}{angle.photo && <small>첫 사진은 {angle.photo}</small>}</p>
            </div>
        </div>
        <div className="hfa-step">
            <p className="hfa-label">2. 제목을 고르세요</p>
            <ul className="hfa-titles">
                {angle.titles.map((text) => <li key={text} className={text === title ? 'on' : ''}>
                    <button type="button" className="pick" aria-pressed={text === title} onClick={() => choose(() => setSecond(text === angle.titles[1]))}>{text}</button>
                    <button type="button" className="copy" aria-label={`제목 복사: ${text}`} onClick={() => void copy(text, '제목을 복사했습니다.')}>복사</button>
                </li>)}
            </ul>
        </div>
        <div className="hfa-step">
            <p className="hfa-label">3. 복사해서 AI에 붙여 넣으세요</p>
            <button type="button" className="hfa-main" onClick={() => void copy(homeInstruction(own), '작성 지시문을 복사했습니다. 검색이 되는 AI에 붙여 넣으세요.')}>작성 지시문 복사</button>
            {notice && <p className="hfa-notice" role="status">{notice}</p>}
            {manual && <textarea readOnly rows={4} aria-label="복사할 내용" value={manual} onFocus={(e) => e.currentTarget.select()}/>}
        </div>
        {pack.hooks.length > 0 && <div className="hfa-words">
            <p className="hfa-label">제목에 박으면 눈에 걸리는 말</p>
            <div>{pack.hooks.map((item) => <button key={item.word} type="button" aria-expanded={item.word === word} onClick={() => setWord(item.word === word ? '' : item.word)}>{item.word}</button>)}</div>
            {hook && <p role="status">{hook.text} <Source url={hook.url}/></p>}
        </div>}
        {open && <>
            <div className="hfa-facts">
                <h4>이 각도에 들어갈 사실</h4>
                <ul>{angle.facts.map((fact) => <li key={fact.text}>{fact.text} <Source url={fact.url}/></li>)}</ul>
                <small>AI가 원문과 기사에서 찾은 내용입니다. 블로그 글에서 온 것은 기사로 한 번 더 확인하고 쓰세요.</small>
            </div>
            {pack.avoid.length > 0 && <div className="hfa-facts"><h4>이 소재에서 피할 것</h4><ul>{pack.avoid.map((line) => <li key={line}>{line}</li>)}</ul></div>}
            <details className="hfb-reference"><summary>쓰는 순서 자세히 보기</summary><HomeSteps input={own}/></details>
        </>}
    </div>;
}
