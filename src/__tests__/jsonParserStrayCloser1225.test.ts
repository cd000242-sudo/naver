/**
 * [2026-12-25] Sonnet closed the first section twice — `"evidence":["…"]}},{"title":…` — and the whole article was lost
 * ("Expected ',' or ']' after array element"). The extra brace is the only defect, so it is the only thing removed.
 */
import { describe, expect, it } from 'vitest';
import { dropStrayClosers } from '../jsonBracketCloser';
import { safeParseJson } from '../jsonParser';

const section = (title: string) => `{"title":"${title}","content":"점프선은 있어도\\n차가 있어야 하죠 :}} ㅎㅎ","evidence":["최대 2,500A {피크}"]}`;
const article = (joint: string) =>
  `{"selectedTitle":"방전된 아침에 꺼낼 점프스타터","introduction":"틱틱..","headings":[${section('옆 차 없이')}${joint}${section('캠핑장에서도')}],"conclusion":"트렁크를 열면 됩니다"}`;

describe('one closing brace too many inside a list', () => {
  it('keeps the whole article', () => {
    const parsed = safeParseJson<Record<string, any>>(article('},'));
    expect(parsed).toEqual(JSON.parse(article(',')));
    expect(parsed.headings).toHaveLength(2);
    expect(parsed.conclusion).toBe('트렁크를 열면 됩니다');
  });

  it('also drops it after the last element', () => {
    expect(dropStrayClosers('{"a":[{"b":1}, {"b":2}} ],"c":3}')).toBe('{"a":[{"b":1}, {"b":2} ],"c":3}');
  });

  it('leaves everything else to the other repairs', () => {
    expect(dropStrayClosers(article(','))).toBeNull();
    expect(dropStrayClosers('{"a":[{"b":1}},"c":3}')).toBeNull();
    expect(dropStrayClosers('{"a":[1}')).toBeNull();
    expect(dropStrayClosers('{"a":1}}')).toBeNull();
    expect(dropStrayClosers('{"a":"잘린 문장')).toBeNull();
  });
});
