/**
 * What makes a hand stop on a title, counted (2026-12-31, owner: "collect every element that makes people press, a quotation or something
 * that stands ready to be scolded, and do not let them collide").
 *
 * 610 stories, each with the title that rose to the first screen and four about the same story that did not. All were cut to the same 33
 * letters, and two readers marked 33 elements on every title without knowing which one had risen. `lift` is how many times as often the
 * element stands in a risen title, first reader / second reader; only what both found is in here. Titles with two of them stood 2.5 / 2.2
 * times as often among the risen ones, titles with none 0.6. Which blog, hour and photo it was decides too: this is what goes together
 * with rising, not a promise. What the titles made with it gained is written in titleContest/contestPrompts.ts.
 *
 * One source: the title contest, the shared title rules, the shape cards and the letter score take their words from here, so no two of
 * them can ask for opposite things. No real title or name is in this file; the examples are invented.
 */
export interface PressElement {
  readonly id: string;
  readonly name: string;
  readonly lift: readonly [number, number];
  readonly how: string;
  readonly example: string;
}

export const PRESS_ELEMENTS: readonly PressElement[] = [
  { id: 'mutter', name: '툭 뱉는 혼잣말', lift: [2.77, 2.8], how: '그 일을 본 내가 저도 모르게 뱉는 말. 사실에 바로 붙는다. 꼴은 글마다 다르다(~했네, ~할 듯, ~겠다, ~면 어쩌나, 얼마나 ~길래, 나 같으면 ~). 어느 글에나 붙는 감탄은 아니다', example: '칼국수 3천원에 전복까지 넣어 주네.. 시장 사장님 남는 게 있으려나' },
  { id: 'side', name: '한쪽 편에 서서 나무라기', lift: [1.87, 2.18], how: '욕먹을 각오로 한쪽 편을 든다. 그 결정, 그 값, 그 경기가 왜 말이 안 되는지 비꼬거나 따진다. "논란"이라고 이름 붙이지 않고 내가 직접 따진다', example: '스무 골 넣은 공격수를 벤치에 앉혀 놓고 0대 3.. 이럴 거면 왜 데려왔나' },
  { id: 'verdict', name: '잘라 말하는 판정', lift: [1.77, 1.83], how: '잘했는지 못했는지, 살렸는지 망쳤는지 재지 않고 자른다. 무엇을 보고 그러는지 같이 보인다', example: '바지 하나가 다 망쳤네.. 공항에 온 박아무개 200만원짜리 코트' },
  { id: 'status', name: '이름 대신 처지', lift: [1.86, 2.68], how: '이름 자리에 나이, 하던 일, 지나온 길을 넣어 부른다. 읽는 사람이 겹쳐 볼 처지면 더 좋다', example: '버스 운전 20년 하다가.. 환갑에 신인상 받은 배우' },
  { id: 'quote', name: '당사자의 진짜 말', lift: [1.34, 1.25], how: '짧고 세고 그 사람 목소리가 들리는 말을 큰따옴표로 연다. 점잖은 소감과 회사 말은 아니다', example: '"그 돈이면 안 뛴다" 재계약 자리 박차고 나온 주장' },
  { id: 'onlooker', name: '옆에서 본 사람의 말', lift: [2.1, 1.32], how: '팬, 가족, 이웃, 사 본 사람이 한 말. 자료에 있는 말만', example: '"우리 애도 시킬까" 세계 3위 되자 탁구장마다 줄 선 부모들' },
  { id: 'broken', name: '버리고 버림받은 사이', lift: [1.68, 1.58], how: '누가 누구를 내보내고, 등지고, 다시 품었는지 그 사이를 앞에 놓는다', example: '필요 없다며 내보낸 포수가.. 가을에 친정 상대로 끝내기' },
  { id: 'mismatch', name: '안 어울리는 둘', lift: [2.56, 1.43], how: '서로 안 어울리는 두 가지가 한 사람, 한 자리에 진짜로 있는 것', example: '시상식 레드카펫에 장화 신고 온 50대 배우' },
  { id: 'already', name: '남들은 벌써', lift: [2.68, 2.18], how: '벌써 그렇게 하는 사람들이 있다는 것. 자료에 있을 때만', example: '동네 카페 사장들은 벌써 바꿨다는 2만원짜리 저울' },
  { id: 'size', name: '크기만 말하고 값은 비우기', lift: [1.21, 2.36], how: '얼마나 큰지는 또렷이 말하고 그것이 무엇인지는 남긴다', example: '사흘을 고민하다 열어 본 봉투.. 온 식구가 말을 잃었다' },
];

const lines = (): string => PRESS_ELEMENTS.map(({ name, how, example }) => `- ${name}: ${how}. 예) ${example}`).join('\n');

/** Where a scolding title has to stop. The owner wants the argument, not a person torn down: "give them dopamine, not bait". */
export const PRESS_LIMIT = '나무라는 것은 한 일까지다: 구단과 감독의 결정, 경기 내용, 방송의 편집, 회사와 제도, 값, 옷 고른 솜씨. 됨됨이, 타고난 얼굴과 몸, 집안, 병, 죽음, 수사받는 일, 미성년자는 건드리지 않는다. 방송에 나온 일반인은 방송에서 한 말과 행동까지만. 나무랄 까닭이 글 안에 있어야 하고, 없는 다툼이나 연애를 만들지 않는다.';

/**
 * My own word may be sharp, but it carries time and cause too: the first run with these elements won more presses and doubled the titles two
 * readers marked, nearly all of them for what one little word had claimed ('in the end', 'after having', 'that is how he knows').
 */
export const PRESS_TRUTH = '세게 뱉는 말도 때와 까닭을 전한다. "결국, 끝내, 이제 와서, 또"는 이번 소식이 그 끝일 때만 쓰고, 전에 끝난 일이나 중간에 한 번 고른 일에 붙이지 않는다. "~해 놓고", "~하고도"는 글에 그 차례가 적혀 있을 때만. "~라서 아는 거네", "~니까 그렇지"처럼 그 사람 속이나 까닭을 넘겨짚지 않는다. "~하자", "~하더니", "저러니 ~하지"로 이은 두 일은 글에서도 이어진 일이어야 한다. 안 이어진 둘은 ".."로 끊어 나란히 놓는다. 극 중 인물이 겪은 일은 배역 이름으로 적어 배우가 겪은 일로 읽히지 않게 한다.';

/** What stood more often in the titles that did not rise, or made no difference at all. */
export const PRESS_DRAGS = `못 뜬 제목에 많았던 것: 쉼표로 이어 붙인 두 토막(뜬 제목 열에 셋, 못 뜬 제목 열에 다섯), 앞머리에서 확인하듯 묻기(왜, 누구, 얼마, ~일까), 줄거리와 일정과 가격 안내, 옷차림과 물건을 그대로 읊기.
있으나 마나 했던 것: "논란, 화제, 반응, 난리"라는 이름표, "~인 줄 알았는데"와 "정작"으로 뒤집기, 숫자 둘 견주기. 이것만 믿고 짓지 않는다.`;

/** What works where; the same element helps one kind of story and hurts another. */
export const PRESS_BY_FIELD = `운동 경기는 나무라기, 버리고 버림받은 사이, 선수의 진짜 말, 혼잣말. 옷은 판정, 혼잣말, 처지와 나이, 안 어울리는 둘이고 따옴표로 열 까닭이 없다. 연예인 소식은 이름 대신 처지, 당사자의 말, 하다 만 말. 드라마는 그 인물에게 벌어진 일의 단정과 판정. 연애 예능은 혼잣말과 나무라기이고 따옴표로 열 까닭이 없다. 주식은 옆에서 본 사람의 말과 큰돈. 물건과 생활과 제도는 남들은 벌써, 혼잣말, 한 집에서 벌어질 액수 하나.`;

/** The whole list, for the writers of the title contest. */
export const PRESS_ELEMENT_RULES = `누르게 하는 것들이다. 센 차례가 아니라 글에 맞는 것을 고른다. 한 제목에 둘을 겹친다. 하나도 없으면 지나치고, 셋을 넘기면 엉킨다.
${lines()}
갈래마다 듣는 것이 다르다. ${PRESS_BY_FIELD}
${PRESS_LIMIT}
${PRESS_TRUTH}
${PRESS_DRAGS}`;

/**
 * The same in short, for the shared title rules: they ride on every body prompt, whose length has a ceiling. Same order, same limits;
 * the names speak for themselves and are taken from the list above, so the two cannot drift apart.
 */
export const PRESS_SHORT = `누르게 하는 것에서 글에 맞는 둘을 겹친다: ${PRESS_ELEMENTS.map(({ name }) => name).join(', ')}. 욕먹을 각오로 한쪽 편을 들어도 된다.
   운동은 나무라기와 진짜 말, 옷은 판정과 혼잣말과 처지, 연예 소식은 처지와 진짜 말, 연애 예능은 혼잣말과 나무라기, 물건과 제도는 남들은 벌써와 액수 하나. 옷과 연애 예능은 따옴표로 열지 않아도 된다.
   나무라는 것은 한 일까지다(결정, 경기, 편집, 값, 옷 고른 솜씨). 됨됨이, 타고난 외모, 집안, 병, 죽음, 수사, 미성년자는 건드리지 않고, 까닭은 글 안에 있어야 한다.
   앞머리에서 묻기(왜, 누구, 얼마), 쉼표로 두 토막 잇기, 옷차림 읊기는 못 뜬 꼴이다. "논란, 화제", "~인 줄 알았는데", "정작"은 있으나 마나다.`;
