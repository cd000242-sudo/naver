/** Searches and captions only order inspections. A matching photograph must still pass visual review. */
const fashion = /공항\s*(?:패션|룩|스타일)|출국룩|출근룩|착장|사복\s*(?:패션|코디)|데일리룩|하객룩|레드카펫\s*(?:패션|룩)|스타\s*패션|airport\s*fashion/i;
const garments = /바라클라바|스커트|치마|재킷|자켓|셔츠|코트|카디건|가디건|패딩|원피스|드레스|점퍼|데님|청바지|팬츠|니트|스카프|목도리|머플러|모자|비니|선글라스|블라우스|가방|토트백|숄더백|백팩|클러치|부츠|구두|스니커즈|운동화|양말|벨트|귀걸이|목걸이|레깅스|후드티|블레이저|트렌치|수트|정장|민소매|카고팬츠|티셔츠/g;
const details = (s:string) => [...new Set(s.match(garments) || [])];

export function needsOutfit(topic:string, scene:string): boolean {
  return fashion.test(topic) || (/패션|코디|스타일링|공항|출국|입은|착용/.test(topic) && details(scene).length>0);
}

/** The first search names the distinctive piece(s). Subsequent passes use the other end of the look and its colour. */
export function outfitSearch(topic:string, scene:string, round:number):string | undefined {
  if (!needsOutfit(topic,scene)) return;
  const pieces = details(scene).filter(word => !topic.includes(word));
  if (!pieces.length) return;
  const colour = scene.match(/아이보리|베이지|블랙|화이트|브라운|그레이|블루|네이비|검은색|회색|은빛|빨간색|핑크/)?.[0];
  if (!round) return [topic,...pieces.slice(0,2)].join(' ');
  if (round===1) return [topic,pieces[pieces.length - 1],colour || '사진'].join(' ');
  return [topic,pieces[0],/공항|출국/.test(topic) ? '공항' : '착용'].join(' ');
}

/** Prefer pictures described by both venue and garments. Caption-only evidence is weaker than nearby text. */
export function outfitCaptionScore(topic:string, scene:string) {
  if (!needsOutfit(topic,scene)) return;
  const pieces = details(scene);
  const airport = /공항|출국|입국/.test(topic + scene);
  return (caption:string, near:string):number => {
    const text = caption + ' ' + near;
    const venue = airport && /공항|출국|입국/.test(text) ? 7 : 0;
    const catalogue = /쇼핑몰|최저가|상품\s*상세|구매\s*링크|단독\s*할인|장바구니/.test(text) ? 18 : 0;
    return pieces.reduce((n, item) => n + (near.includes(item) ? 8 : caption.includes(item) ? 4 : 0),venue - catalogue);
  };
}

export function outfitInstructions(heading:string):string {
  const emphasis = /썸네일|대표\s*(?:이미지|사진)|표지|thumbnail/i.test(heading)
    ? '대표 사진에는 주인공과 이 착장의 특징이 함께 선명하게 보여야 한다. 얼굴만 잘린 사진이나 다른 날의 인물 사진은 제외한다. 옷과 주인공이 분명한 전신 또는 상반신 컷에 높은 점수를 준다.'
    : '소제목의 핵심 아이템 또는 본문이 설명하는 디테일이 착용한 상태로 보여야 한다. 같은 착장이 출처와 사진에서 확인되면 해당 부분이 잘 보이는 다른 각도나 부분 확대도 direct다. 부수적 동작까지 일치할 필요는 없다.';
  return `# 착장 사진 필수 판정 (일반 보조 인물컷 허용보다 우선)
- 모든 통과 및 출처 표시 후보에 outfitMatch를 true 또는 false로 작성한다. 출처에서 주체가 확인되고 사진 속 옷의 색·모양·조합이 이 글의 해당 착장과 일치할 때만 true, evidenceLevel=direct다.
- ${emphasis}
- 쇼핑몰 상품 단독 컷, 옷걸이·마네킹, 다른 행사나 다른 옷, 출처 설명만 맞고 실제 화면에서 확인할 수 없는 경우는 outfitMatch=false, sectionRelevant=false다.
`;
}
