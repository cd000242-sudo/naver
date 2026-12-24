import { useState } from 'react';
import { briefHomeGuide, briefGroup, sourceDay } from '../../../lib/briefPicks';
import { copyBriefImages, copyBriefPlan, planBrief } from '../../../lib/topicBriefPlan';
import { briefVolumeLabel, searchVolumeLabel, type TopicBriefView } from '../../../lib/topicBriefsModel';
import CopyButton from './CopyButton';

const TITLES = 3;
type Kind = 'search' | 'home';

/** Titles of one kind. Pressing one makes it the title of the guide below. */
function TitleChoice({ label, titles, chosen, onChoose }: { label: string; titles: readonly string[]; chosen: string; onChoose: (title: string) => void }) {
    return (
        <div className="pb-titles" role="group" aria-label={label}>
            <h3>{label}</h3>
            <ul>{titles.map((title) => (
                <li key={title}>
                    <button type="button" aria-pressed={chosen === title} onClick={() => onChoose(title)}>{title}</button>
                    <CopyButton className="pb-copy" done="복사됨" text={() => title}>복사</CopyButton>
                </li>
            ))}</ul>
        </div>
    );
}

/** One checked news topic opened: what happened, how many look for it, titles, and the guide to paste into an AI. */
export default function BriefNowCard({ brief, onAnalyze }: { brief: TopicBriefView; onAnalyze?: (keyword: string) => void }) {
    const first = planBrief(brief);
    const [picked, setPicked] = useState<Record<Kind, string>>({ search: first.seoTitles[0], home: first.homeTitles[0] });
    const [last, setLast] = useState<Kind>('search');
    const plan = planBrief(brief, picked[last]);
    const choose = (kind: Kind) => (title: string) => { setPicked((now) => ({ ...now, [kind]: title })); setLast(kind); };
    const volume = briefVolumeLabel(brief.core);
    const day = sourceDay(brief);
    return (
        <div className="nw-card is-wide">
            <div className="nw-card-copy">
                <h2>{picked[last]}</h2>
                <p className="nw-proof">{brief.summary}</p>
                <p className="nw-tags"><span>원문 {brief.sources.length}곳 확인</span>{day && <span>{day} 기사</span>}<span>{briefGroup(brief.field)}</span></p>
                <dl className="nw-facts">
                    <div><dt>찾는 말</dt><dd>{brief.core.keyword}</dd></div>
                    <div><dt>한 달 검색</dt><dd>{volume === '미측정' ? '아직 못 쟀음' : `${volume}번`}</dd></div>
                    <div><dt>쌓인 블로그 글</dt><dd>{brief.core.documentCount === null ? '아직 못 쟀음' : `${searchVolumeLabel(brief.core.documentCount)}개`}</dd></div>
                </dl>
                <div className="pb-title-pair">
                    <TitleChoice label="검색용 제목" titles={first.seoTitles.slice(0, TITLES)} chosen={picked.search} onChoose={choose('search')} />
                    <TitleChoice label="홈판용 제목" titles={first.homeTitles.slice(0, TITLES)} chosen={picked.home} onChoose={choose('home')} />
                </div>
                <p className="pb-how">지침을 복사해 챗GPT나 클로드에 붙여 넣으면 글이 나옵니다. 위에서 고른 제목이 그대로 들어갑니다.</p>
                <div className="nw-actions">
                    <CopyButton className="is-main" done="붙여 넣으세요" text={() => copyBriefPlan(brief, picked.search)}>검색용 글쓰기 지침 복사</CopyButton>
                    <CopyButton className="is-main" done="붙여 넣으세요" text={() => briefHomeGuide(brief, picked.home)}>홈판용 글쓰기 지침 복사</CopyButton>
                    <CopyButton text={() => copyBriefImages(brief, picked[last])}>이미지 지침 복사</CopyButton>
                    {brief.sources[0] && <a href={brief.sources[0].link} target="_blank" rel="noreferrer">원문 보기 ↗</a>}
                    {onAnalyze && <button type="button" onClick={() => onAnalyze(brief.core.keyword)}>키워드 분석</button>}
                </div>
                <details className="pb-fold">
                    <summary>본문 순서와 넣을 내용 보기</summary>
                    <ol>{plan.sections.map((section) => <li key={section.heading}><strong>{section.heading}</strong> {section.body}</li>)}</ol>
                    <h3>꼭 넣을 것</h3>
                    <ul>{plan.include.map((line) => <li key={line}>{line}</li>)}</ul>
                    <h3>넣지 않을 것</h3>
                    <ul>{plan.avoid.map((line) => <li key={line}>{line}</li>)}</ul>
                    <h3>원문</h3>
                    <ul>{brief.sources.map((source) => <li key={source.link}><a href={source.link} target="_blank" rel="noreferrer">{source.title} ↗</a> {source.press}</li>)}</ul>
                </details>
            </div>
        </div>
    );
}
