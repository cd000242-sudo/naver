import { useEffect, useRef, useState } from 'react';
import {
    analyzeKeyword, fetchKeywordDocs, fetchKeywordExpansions, fetchKeywordFrontal,
    type KeywordAnalysis, type KeywordUsage, type KinPostIdea,
} from '../../../lib/keywordApi';
import { bridgeFailureNote, bridgePostIdeas, usablePostIdeas } from '../../../lib/bridge';
import { rememberWord } from '../../../lib/analyzeStart';
import { compactText, expansionTier } from '../../../lib/expansionTier';
import type { NextWord } from '../../../lib/keywordVerdict';
import { loadUserKeys } from '../../../lib/userKeys';

/** What the golden board already measured for the same word: ads, the free seat and the views of questions cannot be measured on demand. */
export type BoardJoinRow = {
    keyword: string;
    openSlot?: number | null;
    whySearch?: { text: string; basis?: string } | null;
    serp?: { adCount?: number | null };
    kinTop?: Array<{ title: string; link: string; views?: number | null; answers?: number | null }> | null;
    keywordPool?: Array<{ keyword: string; searchVolume: number | null }> | null;
    subKeywords?: Array<{ keyword: string; searchVolume: number | null }>;
};
export type Question = { title: string; link: string; views?: number | null; answers?: number | null };
export type Ideas = { status: 'idle' | 'loading' | 'done' | 'error'; list?: KinPostIdea[]; message?: string };
type ExtraWord = { keyword: string; searchVolume: number | null; drifted?: boolean };

/** Naver slows down above 40 lookups at once: 40 all came back, 60 were 83%, 92 were 54% (measured 2026-08). */
const DOCS_AT_ONCE = 40;
const WORDS_MAX = 120;

/** Same word written with other spaces counts once; words without a measured volume have nothing to compare. */
function nextWords(result: KeywordAnalysis | null, board: BoardJoinRow | null, extra: ExtraWord[]): NextWord[] {
    if (!result) return [];
    const seen = new Set([compactText(result.keyword)]);
    return [...(board?.subKeywords ?? []), ...(board?.keywordPool ?? []), ...result.related, ...extra]
        .filter(({ keyword, searchVolume }) => {
            const key = compactText(keyword);
            if (!key || seen.has(key)) return false;
            seen.add(key);
            return typeof searchVolume === 'number' && searchVolume > 0;
        })
        .map((word) => ({ keyword: word.keyword, searchVolume: word.searchVolume, drifted: Boolean((word as ExtraWord).drifted), tier: expansionTier(word.keyword, result.keyword) }))
        .sort((a, b) => a.tier - b.tier || (b.searchVolume ?? 0) - (a.searchVolume ?? 0))
        .slice(0, WORDS_MAX);
}

export default function useKeywordAnalysis(initialKeyword: string) {
    const [error, setError] = useState<{ code?: string; message?: string; missing?: string[] }>({});
    const [keyword, setKeyword] = useState(initialKeyword);
    const [result, setResult] = useState<KeywordAnalysis | null>(null);
    const [asked, setAsked] = useState('');
    const [loading, setLoading] = useState(false);
    const [usage, setUsage] = useState<KeywordUsage | null>(null);
    const [boardRows, setBoardRows] = useState<BoardJoinRow[]>([]);
    const [docs, setDocs] = useState<Record<string, number>>({});
    const [many, setMany] = useState<ReadonlySet<string>>(new Set());
    const [docsBusy, setDocsBusy] = useState(false);
    const [titles, setTitles] = useState<Record<string, string[]>>({});
    const [titlesBusy, setTitlesBusy] = useState(0);
    const [extra, setExtra] = useState<ExtraWord[]>([]);
    const [extraDone, setExtraDone] = useState(false);
    const [ideas, setIdeas] = useState<Ideas>({ status: 'idle' });
    const [trail, setTrail] = useState<string[]>([]);
    /** Only the last request may write on the screen: digging twice in a row must not bring the first answer back. */
    const ticket = useRef(0);
    const boardAsked = useRef(false);
    const docsAsked = useRef<Set<string>>(new Set());
    const docsInFlight = useRef(0);
    const titlesAsked = useRef<Set<string>>(new Set());

    const askTitles = (words: string[]) => {
        const targets = [...new Set(words)].filter((word) => !titlesAsked.current.has(word));
        if (!targets.length) return;
        targets.forEach((word) => titlesAsked.current.add(word));
        setTitlesBusy((n) => n + 1);
        fetchKeywordFrontal(targets)
            .then((res) => {
                const got = res.ok ? res.data?.titles : null;
                if (got && Object.keys(got).length) setTitles((prev) => ({ ...prev, ...got }));
                // A page that did not open may be asked again the next time the word is measured.
                targets.filter((word) => !got?.[word]).forEach((word) => titlesAsked.current.delete(word));
            })
            .catch(() => { targets.forEach((word) => titlesAsked.current.delete(word)); })
            .finally(() => setTitlesBusy((n) => n - 1));
    };

    /** The board is 2.6 MB: it is read when the first word is measured, not when the tab opens. */
    const askBoard = () => {
        if (boardAsked.current) return;
        boardAsked.current = true;
        fetch('/data/preemption-board.json')
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => { if (Array.isArray(data?.rows)) setBoardRows(data.rows); })
            .catch(() => { /* No board: the word is still measured. */ });
    };

    const run = async (target: string) => {
        const word = target.trim();
        if (!word) return;
        const mine = ++ticket.current;
        setAsked(word);
        setLoading(true);
        setIdeas({ status: 'idle' });
        setError({});
        askBoard();
        const response = await analyzeKeyword(word);
        if (mine !== ticket.current) return;
        setLoading(false);
        if (response.usage) setUsage(response.usage);
        if (!response.ok || !response.data) {
            setResult(null);
            setError({ code: response.error, message: response.message, missing: response.missing });
            return;
        }
        // Nothing of the previous subject may leak into the new one.
        setExtra([]);
        setExtraDone(false);
        setDocs({});
        setMany(new Set());
        docsAsked.current = new Set();
        setResult(response.data);
        rememberWord(response.data.keyword);
    };

    useEffect(() => {
        if (!initialKeyword) return;
        setKeyword(initialKeyword);
        void run(initialKeyword);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [initialKeyword]);

    const boardRow = result ? boardRows.find((row) => compactText(row.keyword) === compactText(result.keyword)) ?? null : null;
    const words = nextWords(result, boardRow, extra);

    /*
     * No cancel and no busy flag in the dependencies: a flag there re-ran the effect and cancelled the request it had just
     * sent, and the screen stayed on "measuring" (2026-08-23). A late answer is still a fact about its word.
     */
    const docsWanted = [...new Set([...words.slice(0, DOCS_AT_ONCE).map((row) => row.keyword), ...(result?.related.map((row) => row.keyword) ?? [])])];
    useEffect(() => {
        if (!result) return;
        const targets = docsWanted.filter((word) => !docsAsked.current.has(word));
        if (!targets.length) return;
        targets.forEach((word) => docsAsked.current.add(word));
        docsInFlight.current += 1;
        setDocsBusy(true);
        fetchKeywordDocs(targets)
            .then((res) => {
                if (!res.ok || !res.data) return;
                const found = res.data;
                setDocs((prev) => ({ ...prev, ...found.docs }));
                if (found.many.length) setMany((prev) => new Set([...prev, ...found.many]));
            })
            .catch(() => { /* Not measured stays blank, never 0. */ })
            .finally(() => { docsInFlight.current -= 1; if (docsInFlight.current === 0) setDocsBusy(false); });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [result, docsWanted.join('\n')]);

    /* One results page weighs 400 KB, so only the word itself, 12 of its own subject and the 8 most searched are opened. */
    const titlesWanted = result ? [
        result.keyword,
        ...words.filter((row) => row.tier <= 2).slice(0, 12).map((row) => row.keyword),
        ...[...result.related].sort((a, b) => (b.searchVolume || 0) - (a.searchVolume || 0)).slice(0, 8).map((row) => row.keyword),
    ] : [];
    useEffect(() => {
        if (!result) return;
        // The word itself goes alone: its page fills the picture first, before the twenty others.
        askTitles([result.keyword]);
        askTitles(titlesWanted);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [result, titlesWanted.join('\n')]);

    useEffect(() => {
        if (!result) return undefined;
        const mine = ticket.current;
        let cancelled = false;
        const current = () => !cancelled && mine === ticket.current;
        fetchKeywordExpansions(result.keyword)
            .then((res) => { if (current() && res.ok && res.data) setExtra(res.data.items.map(({ keyword: word, searchVolume, drifted }) => ({ keyword: word, searchVolume, drifted }))); })
            .catch(() => { /* The related words of the first answer are still there. */ })
            .finally(() => { if (current()) setExtraDone(true); });
        return () => { cancelled = true; };
    }, [result]);

    /** One step deeper: the word we stand on goes to the trail. */
    const dig = (next: string) => {
        if (!result || !next.trim()) return;
        setTrail((prev) => [...prev, result.keyword].slice(-6));
        setKeyword(next);
        void run(next);
    };
    /** A new subject typed or tapped at the door: the old trail does not belong to it. */
    const start = (next: string) => { setTrail([]); setKeyword(next); void run(next); };
    const back = (step: string) => { setTrail((prev) => prev.slice(0, prev.indexOf(step))); setKeyword(step); void run(step); };

    /** Titles come only through the reader's own subscription in the PC app: the site holds no AI key (owner 2026-09-16). */
    const makeIdeas = async () => {
        if (!result || loading || ideas.status === 'loading') return;
        const mine = ticket.current;
        setIdeas({ status: 'loading' });
        const answer = await bridgePostIdeas({ kind: 'keyword', keyword: result.keyword, context: boardRow?.whySearch?.text || '', provider: String(loadUserKeys().aiProvider || '') });
        if (mine !== ticket.current) return;
        if (answer.status !== 'ok') { setIdeas({ status: 'error', message: bridgeFailureNote(answer, '만들지 못했습니다') }); return; }
        const usable = usablePostIdeas(answer.ideas);
        setIdeas(usable.length ? { status: 'done', list: usable } : { status: 'error', message: `${answer.provider} 가 제목을 못 만들었습니다. 다시 눌러 주세요.` });
    };

    const questions: Question[] = (boardRow?.kinTop?.length ? boardRow.kinTop : result?.kinTop) || [];
    return {
        keyword, setKeyword, asked, result, loading, error, usage, boardRow, words, docs, many, docsBusy, titles, titlesBusy: titlesBusy > 0,
        extraDone, ideas, trail, questions, run, dig, start, back, makeIdeas,
    };
}
