import { writingCase } from './goldenWritingCases.mjs';

// The tables are writing templates, never observations about prices, supply or eligibility.
function rental(focus,titles) {
  if(/정산|반납/.test(focus))return {
    action:'예약 견적과 반납 명세에서 같은 항목을 연결하세요. 첫 사진에 주행료가 표시된 줄을 짚어 주세요.',
    answer:'반납 뒤 앱에서 [메뉴 이름] → [이용 내역] → [해당 예약]을 열어 [주행료 항목]을 보세요. 예약액과 최종 합계의 차이는 [추가 항목·금액]입니다.',
    table:{columns:['확인 시점','찾을 항목','금액'],rows:[
      ['예약할 때','대여료와 선택한 보장 비용','[예약액]원'],['반납한 뒤','거리와 주행료','[주행료]원'],
      ['최종 명세','그 외 정산 항목과 합계','[총액]원']]},
    evidence:'같은 예약 건의 결제 내역과 반납 명세를 나란히 붙이세요. 이름·번호판·결제 정보는 가리세요.',
    caution:'명세가 없다면 공식 계산 예시라고 밝히고 실제로 결제했다는 표현은 빼세요.'
  };
  const both=titles.filter(t=>/\b30\s*(?:km|킬로미터)/i.test(t)&&/\b100\s*(?:km|킬로미터)/i.test(t)).length;
  const distance=titles.filter(t=>/\d+\s*(?:km|킬로미터)/i.test(t)).length;
  const comparison='상위 제목 '+titles.length+'개 중 거리를 숫자로 쓴 제목은 '+distance+'개입니다. '+(both?'30km와 100km를 함께 쓴 제목도 '+both+'개 있어요.':'30km와 100km를 함께 쓴 제목은 없었습니다.');
  const round=focus.includes('왕복')?'왕복 ':'';
  return {
    comparison,
    action:'같은 차종·대여 시간·할인 조건에서 '+round+'거리만 바꿔 보세요. 첫 줄에 차액을 쓰고 바로 아래에 계산표를 넣으세요.',
    answer:'[차종]을 [시간] 동안 빌릴 때 '+round+'30km와 100km의 예상 반납 총액 차이는 [B−A]원입니다. 예약액과 별도 비용을 같게 두면 70km를 더 달리는 데 드는 돈은 두 주행료의 차이입니다.',
    table:{columns:['비교 항목',round+'30km',round+'100km'],rows:[
      ['예약 결제액','[예약액]원','같은 예약액'],['거리별 주행료','[30km 계산액]원','[100km 계산액]원'],
      ['별도 비용','[항목·금액]','[항목·금액]'],['예상 총액','[합계 A]원','[합계 B]원'],
      ['차액','기준 거리','B − A']]},
    evidence:'첫 문단 아래에 날짜·차종·시간이 보이는 예약 화면을 넣으세요. 표 아래에는 해당 차량의 공식 요금표에서 거리별 단가가 보이는 부분과 적용일을 붙이세요.',
    caution:'총액은 예약액에 주행료와 별도 비용을 더한 값입니다. 구간별 단가가 다르면 구간마다 계산하세요. 예약액에 이미 포함된 항목과 표에서 제외한 통행료 등을 밝혀 주세요.'
  };
}

function family(focus) {
  const evidence='첫 표 아래에 농장 공식 예약 화면의 날짜·회차·인원 선택란과 요금 안내를 붙이세요. 아이 나이와 확인 시각을 함께 적으세요.';
  const caution='표시가 없는 요금을 무료로 보지 마세요. 실제로 선택할 수 없는 조합은 가격 대신 “예약 불가” 또는 “문의 필요”로 구분하세요.';
  if(/수확|포장비/.test(focus))return {evidence,caution,
    action:'보호자 표에 포함된 수확량과 추가 포장비를 분리해서, 어느 표를 사야 한 팩을 더 가져갈 수 있는지 설명하세요.',
    answer:'[농장]의 [보호자 표 이름]에는 수확물 [포함 조건]이 적용됩니다. 추가로 가져갈 때 포장 비용은 [조건]입니다.',
    table:{columns:['선택한 표','포함 수확량','추가 비용'],rows:[['아이 체험권','[공지 단위]','[포장비]'],['보호자 표','[반출 조건]','[추가 단가]']]}};
  if(/아이 둘|형제/.test(focus))return {evidence,caution,
    action:'보호자 한 명이 아이 둘을 동반할 수 있는지 첫 줄에서 답하고, 연령에 따라 필요한 표가 달라지는지 보여 주세요.',
    answer:'[농장]에서 보호자 한 명이 아이 둘과 가려면 [동반 기준]을 확인해야 합니다. [나이] 기준으로 필요한 표는 [표 종류·장수]입니다.',
    table:{columns:['가족 구성','보호자 동반 기준','예약 인원·총액'],rows:[['어른 1명 + 아이 1명','[나이 조건]','[인원·요금]'],['어른 1명 + 아이 2명','[동반 가능 인원]','[인원·요금]']]}};
  if(/동반 입장|참여 비용/.test(focus))return {evidence,caution,
    action:'어른이 구경만 할 때와 직접 딸 때를 나눠 예약 화면에서 고를 표 이름과 차액을 알려 주세요.',
    answer:'아이가 혼자 체험할 때 보호자는 [표 이름]을 선택합니다. 보호자도 체험하면 [표 이름]으로 바뀌고 차액은 [금액]원입니다.',
    table:{columns:['보호자 행동','선택할 표','가족 총액'],rows:[['동반 입장만','[입장권 조건]','[아이 + 동반 요금]'],['함께 체험','[체험권 조건]','[아이 + 체험 요금]']]}};
  return {evidence,caution,
    action:'같은 농장·회차에서 아이 한 명을 기준으로 보호자를 한 명 더 추가해 보세요. 예약 인원과 실제 결제액이 어떻게 달라지는지 첫 표에 넣으세요.',
    answer:'[농장]의 [방문일·회차]에 아이 한 명과 어른 한 명이면 [A]원, 어른 두 명이면 [B]원입니다. 보호자를 추가할 때는 [예약 옵션]을 고르면 됩니다.',
    table:{columns:['가족 구성','선택할 표와 수량','결제 총액'],rows:[['아이 1명 + 보호자 1명','[체험권·동반권]','[A]원'],['아이 1명 + 보호자 2명','[추가 인원 선택]','[B]원'],['보호자 1명 추가','[변경 가능 여부]','B − A']]}};
}

function updateTip(kind,terms) {
  if(/보호자|현장 접수|예약|촬영일|주차장|마지막 탑승/.test(terms))
    return '내일 출발 전 운영 공지와 예약 가능 여부를 다시 확인하세요. 달라졌다면 첫 줄과 표를 함께 고치고 확인 시각을 남기세요.';
  if(kind==='event')return '내일 공식 발표가 나오면 제목의 예정 표현과 첫 문단을 함께 갱신하고 발표 시각과 원문을 붙이세요.';
  return '내일 오전에 표의 근거 자료를 다시 열어 변경된 항목과 확인 시각을 첫 문단에 반영하세요.';
}

function recipe(item,outline) {
  const {angle,keyword,titles}=item;
  const focus=angle.writingFocus||'';
  if(/주행요금|주행거리/.test(angle.terms))return rental(focus,titles);
  if(/보호자.*동반 비용/.test(angle.terms)){
    const entry=family(focus);
    return /딸기/.test(keyword)?entry:{...entry,answer:entry.answer.replace('농장','체험장'),evidence:entry.evidence.replace('농장','체험장')};
  }
  return writingCase(item,outline);
}

export function buildWritingGuide(item,outline) {
  const {state,overlap,angle:a,niche,keyword,titles,tight,nicheHits,kind}=item;
  if(overlap || (state ? state!=='open' : !a.confidence) || !titles.length)return;
  const {action,comparison,...details}=recipe(item,outline);
  const keywords=(a.writingFocus||a.terms).split(' · ');
  const terms=keywords.slice(0,2).join('·')+(keywords.length>2?' 등':'');
  const hits=a.focusHits?.[0]??a.mentions;
  const other=a.focusHits?.[1]??nicheHits;
  const concept=a.narrowed&&!a.writingFocus?'리필과 교체 방법을 함께 언급한 제목은':terms+' 관련 표현은';
  const base=(niche?'대표어 ':'')+'‘'+keyword+'’ 상위 제목 '+titles.length+'개 중 '+hits+'개';
  const second=niche&&tight?.titles?.length&&Number.isInteger(other)?', 틈새어 ‘'+niche+'’ 제목 '+tight.titles.length+'개 중 '+other+'개':'';
  const proof=Number.isInteger(hits)?concept+' '+base+second+'입니다. ':'‘'+(niche||keyword)+'’ 글에 적용해 보세요. ';
  const strategy=(comparison&&!niche&&!a.writingFocus?comparison+' ':proof)+action;
  return {...details,strategy,task:action,update:state?updateTip(kind,a.terms):''};
}

export function writingCopy(g) {
  if(!g)return [];
  return ['','상위 제목과 다르게 쓸 부분',g.strategy,'','첫 문단 답변 예시 · 대괄호는 확인한 값으로 바꾸세요',g.answer,
    '','본문에 넣을 표',...[g.table.columns,...g.table.rows].map(row=>row.join('\t')),
    '','근거 자료 배치',g.evidence,'발행 전 확인',g.caution,...(g.update?['내일 갱신',g.update]:[])];
}
