// The stand-in engine of the title contest tests: it answers every question of the contest from a small script.
import type { StructuredContent } from '../../contentGenerator';
import { runTitleContest, type TitleContestInput } from '../../content/titleContest/runTitleContest';

export const CURRENT = '개그맨 김두팔이 산 주식이 많이 오른 이야기';
export const BODY = `개그맨 김두팔은 2009년에 이 주식을 40만원어치 샀다고 했어요.
그는 방송에서 "그냥 잊고 살았어요"라고 말했어요. 지금 그 주식은 900만원이 됐대요.
아내 이름으로 만든 계좌라 본인은 비밀번호도 몰랐다고 하네요. 78세가 된 지금도 계좌를 안 연다고 했어요.
옆에 앉은 후배가 왜 안 파느냐고 묻자 한참 웃기만 했어요. 저라면 하루도 못 참았을 것 같아요.
방송이 끝날 무렵에는 다음 달에 손주 돌잔치가 있다는 이야기도 꺼냈어요. 그때도 이 돈은 안 건드리겠다고 했고요.`;
export const content = { selectedTitle: CURRENT, introduction: BODY, bodyPlain: BODY, headings: [], conclusion: '', titleCandidates: [{ text: CURRENT }], titleAlternatives: ['예전 후보 제목은 그대로 남아야 한다'] } as unknown as StructuredContent;
export const GOOD = '40만원에 산 주식이 지금 900만원.. 78세 김두팔이 계좌를 안 여는';
export const SECOND = '"그냥 잊고 살았어요" 40만원어치 주식을 묻어 둔 개그맨 김두팔';
export const THIRD = '비밀번호도 모르는 계좌에 900만원이 들어 있던 김두팔';
export const FOURTH = '왜 안 파느냐고 묻자 웃기만 한 78세 개그맨 김두팔';
export const WRONG = '김두팔이 40만원에 산 주식을 아내 몰래 팔아 버린 날';
const written = (titles: readonly string[]): string => `- 찾은 사실\n[제목]\n${titles.map((title, i) => `${i + 1}. ${title}`).join('\n')}`;

/** Ranks the titles it is shown by the given order, whatever numbers they carry this time. */
export const reader = (prompt: string, wanted: readonly string[]): string => {
  const list = [...(prompt.split('[묶음 1]').at(-1) ?? '').matchAll(/^(\d+)\. (.+)$/gmu)].map((m) => ({ n: m[1], text: m[2].replace(/…$/u, '') }));
  const place = (text: string): number => { const at = wanted.findIndex((title) => title.startsWith(text)); return at < 0 ? 99 : at; };
  return [...list].sort((a, b) => place(a.text) - place(b.text)).map(({ n }) => n).join(', ');
};
export const verdicts = (prompt: string, bad: readonly string[]): string => [...(prompt.split(/\[(?:자료|글) 끝\]/u).at(-1) ?? '').matchAll(/^(\d+)\. (.+)$/gmu)]
  .map((m) => (bad.includes(m[2]) ? `${m[1]}: X 글에 없는 일` : `${m[1]}: O`)).join('\n');

export const orders = (prompt: string, bad: readonly string[]): string => `차례: 2009년 주식을 삼 → 지금 900만원\n${verdicts(prompt, bad).replace(/: (O|X).*$/gmu, '. (알게 되는 일) → $1 때')}`;

/** The comparing question lists "1. 제목: …" with the reading under it. */
export const compared = (prompt: string, bad: readonly string[]): string => `차례: 2009년 주식을 삼 → 지금 900만원\n${[...(prompt.split('[글 끝]').at(-1) ?? '').matchAll(/^(\d+)\. 제목: (.+)$/gmu)]
  .map((m) => `${m[1]}. 견준 말 → ${bad.includes(m[2]) ? 'X 때' : 'O'}`).join('\n')}`;

const kindOf = (prompt: string): string => {
  if (prompt.startsWith('네이버 블로그 글의 제목을 짓는다')) return prompt.includes('잘못 알게 만든 데를 고쳐서') ? 'mend' : 'write';
  if (prompt.includes('제목만 보고 알게 된 것을 네 줄로')) return 'blind';
  if (prompt.includes('[묶음 1]')) return 'vote';
  if (!prompt.includes('[글 끝]')) return 'check';
  return prompt.includes('제목만 보고 알게 된 것을 적어 두었다') ? 'compare' : 'order';
};

export interface Script { readonly lists?: readonly (readonly string[])[]; readonly wanted?: readonly string[]; readonly bad?: readonly string[]; readonly vote?: (prompt: string) => string; readonly check?: (prompt: string) => string; readonly events?: (prompt: string) => string;
  /** What a reader who saw only the title writes down, and which titles were misread. */
  readonly blind?: (prompt: string) => string; readonly misread?: readonly string[]; readonly mended?: readonly string[] }
export function play(script: Script = {}, extra: Partial<TitleContestInput> = {}) {
  const asked: string[] = []; const logs: string[] = [];
  const lists = script.lists ?? [[WRONG, GOOD, SECOND], [THIRD, FOURTH]];
  const call = async (prompt: string): Promise<string> => {
    const kind = kindOf(prompt);
    asked.push(kind);
    if (kind === 'write') return written(lists[asked.filter((k) => k === 'write').length - 1] ?? []);
    if (kind === 'vote') return script.vote ? script.vote(prompt) : reader(prompt, script.wanted ?? [WRONG, GOOD, SECOND, THIRD, FOURTH, CURRENT]);
    if (kind === 'mend') return written(script.mended ?? []);
    if (kind === 'blind') return script.blind ? script.blind(prompt) : '소식: 주식이 올랐다\n때: 방금\n까닭: 없음\n임자: 김두팔';
    if (kind === 'compare') return compared(prompt, script.misread ?? []);
    if (kind === 'order') return script.events ? script.events(prompt) : orders(prompt, []);
    return script.check ? script.check(prompt) : verdicts(prompt, script.bad ?? [WRONG]);
  };
  const input: TitleContestInput = { content, mode: 'homefeed', provider: 'agent-claude', material: BODY, keyword: '김두팔 주식', titleLocked: false, resolveCall: async () => call, env: {}, onLog: (line) => logs.push(line), ...extra };
  return { asked, logs, result: runTitleContest(input) };
}

