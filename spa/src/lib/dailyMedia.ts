import type {DailyProof} from './dailyProof';

// Curated public detail pages and CDN identifiers, checked 2026-12-18.
// Do not fetch URLs taken from post titles or advisor reports.
export const photoTerms='https://unsplash.com/license';
export const clipTerms='https://mixkit.co/license/modal/videoFree/';
function photo(slug:string,id:string,by:string,alt:string,top=false){
    return {link:'https://unsplash.com/photos/'+slug,src:'https://images.unsplash.com/'+id+'?fit=crop&w=1280&h=1280&q=88&fm=jpg',by,alt,top};
}
export const photos={
    car:photo('vehicle-key-and-fob-jtBmB4dB_jU','photo-1576411666423-53e284986604','Wassim Chouak','주차한 차 앞에서 자동차 열쇠를 쥔 손'),
    garage:photo('aerial-view-of-a-parking-lot-filled-with-cars-9Be9zl05K1k','photo-1772440222970-c1a9d5d38a19','Iain','주차선을 따라 줄지어 선 차들'),
    love:photo('two-cups-of-coffee-on-a-wooden-table-pSw5P8cSEGU','photo-1770486258267-e81e7bc73298','Tuba Duran','카페에서 마주 앉은 두 사람의 커피 잔'),
    ref:photo('empty-table-and-chairs-in-a-cafe-W8liJ-iQcUo','photo-1771532447002-0e0fa4884980','Maximilian Bungart','비어 있는 카페 자리'),
    goldring:photo('gold-ring-with-black-background-OHFL7XnCaK8','photo-1627293501081-a1f856f447b4','Alexis Antoine','검은 배경 위 금색 반지',true),
    gold:photo('a-close-up-of-some-gold-bars-on-a-table-QxHfNyWy1Xo','photo-1718752773216-8c6731ea35ac','Scottsdale Mint','선반에 놓인 골드바의 표면'),
    shop:photo('a-white-open-sign-hanging-on-a-door-swFaHS__Nkw','photo-1763168829003-33755769b975','Tim Mossholder','가게 문에 걸린 영업 중 팻말'),
    pension:photo('black-calculator-beside-black-pen-on-white-printer-paper-I3HPUolh5hA','photo-1625225233840-695456021cde','Mediamodifier','빈 종이와 계산기, 펜',true),
    device:photo('hand-holding-a-smartphone-with-a-blank-screen-jSQCLQA99Og','photo-1764406562219-105937cc3f95','Jakub Żerdzicki','손에 든 흰 화면의 스마트폰',true),
    phone:photo('a-cell-phone-and-ear-buds-on-a-table-vtVyDvxgR1M','photo-1515709790051-40aecd0710ed','Jess Bailey','책상 위 스마트폰과 이어폰'),
    mic:photo('a-microphone-on-a-stand-in-front-of-a-red-background-rAoQn6kwv64','photo-1631220706319-657942774d02','Allie Reefer','빈 객석 앞 무대 마이크'),
    movie2:photo('movie-clapperboard-with-popcorn-on-yellow-background-q8P8YoR6erg','photo-1598899134739-24c46f58b8c0','GR Stocks','팝콘과 영화 촬영용 슬레이트'),
    cinema:photo('empty-red-cinema-seats-with-projector-beam-eg3kfOaN3U4','photo-1774619755413-7c31ab3aabc3','Andrii Solok','불을 낮춘 상영관의 붉은 좌석'),
    bag:photo('a-black-leather-handbag-vCLzqu_xpzw','photo-1657603334984-65dff4699d76','Fauzan Fathullah','검은색 가죽 가방과 잠금장치'),
    buckle:photo('brown-leather-belt-with-silver-buckle-KAx7H0jxo28','photo-1624222247344-550fb60583dc','L S','갈색 벨트와 금속 버클'),
    baseball:photo('a-baseball-glove-laying-on-the-ground-in-the-grass-3myyC9IwBs8','photo-1719047165832-fc05c98e20b1','Yuma Nozaki','잔디에 놓인 야구 글러브'),
    field:photo('an-empty-baseball-stadium-with-red-seats-13JmeiEln6U','photo-1641780923614-098aa0b854e4','Andre Tan','비어 있는 야구장 관중석과 내야'),
    cart:photo('gray-and-red-shopping-carts-wL7pwimB78Q','photo-1525328437458-0c4d4db7cab4','Markus Spiske','매장 앞에 줄지어 선 카트'),
    bowl:photo('market-scale-with-fresh-produce-9gqYqFkTsMg','photo-1788278271481-fcc94170b104','Sara Hobbs','시장 좌판 위 과일과 저울'),
    laptop:photo('an-open-laptop-computer-sitting-on-top-of-a-desk-PAh3EcsXjwE','photo-1739969492827-f916ade672df','Tasha Kostyuk','열린 노트북과 키보드'),
    bill:photo('white-printer-paper-beside-black-pen-IqVqS1V1ch8','photo-1585119192382-71236d43b689','Markus Spiske','책상 위 빈 종이와 펜'),
    kitchen:photo('a-pan-on-a-stove-pABS6t4UfVU','photo-1656711781745-ba68661d06b7','David Mendoza','불 위에 놓인 조리용 팬'),
    food:photo('a-couple-of-raw-meat-on-a-cutting-board-VpSwmt0-FMQ','photo-1690983321750-ad6f6d59a84b','Sergey Kotenev','도마 위 손질 전 고기'),
    dress2:photo('elegant-white-wedding-gown-hanging-on-a-hanger-mGWsO8-yFMI','photo-1782787231777-57f68be77d76','Alexander Mass','옷걸이에 걸린 흰 웨딩드레스'),
    boots:photo('black-combat-boot-on-concrete-step-bz5IEJwtFBw','photo-1795178010006-94ce33820dc6','@anshved','계단 앞 검은 가죽 워커'),
    coat:photo('a-black-jacket-hanging-on-a-wall-next-to-a-white-chair-3S1feeK3ZJA','photo-1702026672242-c79a52996dd4','nens love','의자와 검은 겉옷'),
};
export type Photo=ReturnType<typeof photo>;

// 00:02 was checked in the public moving preview of each clip, not inferred from its title.
const clips={
    gold:{link:'https://mixkit.co/free-stock-video/gold-ingots-on-a-shelf-2862/',scene:'선반 위 골드바 세 개 · 한 돈의 실제 크기로 쓰지 마세요.'},
    cart:{link:'https://mixkit.co/free-stock-video/woman-picking-up-groceries-after-shopping-40176/',scene:'차에서 종이 장보기 봉투를 꺼내는 손과 파인애플'},
    baseball:{link:'https://mixkit.co/free-stock-video/batter-hits-a-baseball-853/',scene:'타석에 들어선 타자의 뒷모습 · 특정 선수로 소개하지 마세요.'},
    phone:{link:'https://mixkit.co/free-stock-video/hands-shown-texting-on-a-smartphone-144/',scene:'역광에서 스마트폰을 조작하는 손 · 설정 화면은 직접 촬영하세요.'},
    car:{link:'https://mixkit.co/free-stock-video/sunny-parking-lot-in-an-aerial-view-from-above-49817/',scene:'주차선을 위에서 내려다본 장면과 주차된 차량'},
    shop:{link:'https://mixkit.co/free-stock-video/coffee-shop-worker-using-a-coffee-machine-41857/',scene:'커피 머신이 작동하는 매장 안쪽을 가까이 잡은 장면'},
    payment:{link:'https://mixkit.co/free-stock-video/man-making-a-transaction-on-his-smartphone-with-his-card-18264/',scene:'휴대폰과 카드를 든 손 · 카드 정보가 보이지 않는지 확인하세요.'},
};
type Pair=[keyof typeof photos,keyof typeof photos];
type Watch={label:string;link:string};
const watch=(label:string,id:string):Watch=>({label,link:'https://www.youtube.com/watch?v='+id});
type Direction={
    topic:RegExp; pair:Pair; use:string; clip?:keyof typeof clips;
    previous?:string; weak?:string; related?:RegExp; watch?:Watch[];
};
const directions:Direction[]=[
    {topic:/김태리.*하객룩/,pair:['boots','bag'],related:/김태리.*하객|하객.*김태리/,
     use:'워커의 발목과 밑창이 보이게 두세요. 민트색 양말은 색상 예시로만 표시합니다. 실제 착장과 직접 연출한 컷은 구분하세요.',
     watch:[{label:'OSEN · 워커와 민트색 양말 확인',link:'https://www.osen.co.kr/article/G1112923142'}]},
    {topic:/고현정.*하객룩/,pair:['bag','buckle'],related:/고현정.*하객|하객.*고현정/,
     previous:'코트 벗는 순간, 겨울 하객룩은 어디서 달라질까?',
     weak:'겨울 하객룩만으로는 누가 누구의 결혼식에 갔는지 알 수 없습니다. 두 이름을 되살리고 사진에서 볼 벨트 한 줄을 짚습니다.',
     use:'검은 가방과 색상표로 벨트와 가방에 반복된 색을 보여 주세요. 두 번째 사진은 갈색 가죽의 질감 예시입니다. 두 소품 모두 실제 착용 제품은 아닙니다. 본문에는 허락받은 착장 사진이나 직접 찍은 갈색 옷과 검은 벨트가 더 정확합니다.',
     watch:[watch('뉴스인스타 · 하정우 결혼식에 참석한 고현정','1KHpnsrrc4Q'),
        {label:'스타투데이 · 브라운 원피스와 검은 벨트 사진 확인',link:'https://www.mk.co.kr/news/hot-issues/12233251'}]},
    {topic:/코스트코|트레이더스|창고형/,pair:['cart','bowl'],clip:'cart',related:/코스트코|트레이더스/,
     previous:'코스트코 대용량, 반만 쓰고 남겨도 더 쌀까?',
     weak:'기존 제안은 남의 카트를 따라 담고 싶은 마음을 빼고 가격만 남겼습니다. 카트 속 물건을 보여 주고 두 식구라면 무엇을 뺄지 고르게 하세요.',
     use:'입구의 카트를 대표로 쓰고 본문에서 저울로 분량을 설명하세요. 해당 지점 사진이나 직접 구매한 증거로 쓰지 마세요.'},
    {topic:/자동차세/,pair:['garage','car'],clip:'car',related:/자동차세/,
     previous:'자동차세 연납했다면 고지서에서 금액보다 먼저 볼 두 날짜',
     weak:'두 날짜를 먼저 말하면 무엇을 놓칠 수 있는지 잘 보이지 않습니다. 다른 집에 온 고지서가 우리 집에는 안 왔을 때의 걱정부터 짚으세요.',
     use:'차가 반복되는 주차장 전경 위에 고지서에 대한 질문만 올리세요. 실제 고지서를 쓸 때는 이름·차량번호·납부번호를 가리세요.'},
    {topic:/나는솔로|나는 솔로|나솔사계/,pair:['love','ref'],related:/35기.*첫인상|첫인상.*35기/,
     previous:'나는솔로 35기, 자기소개 전후에도 첫 선택이 같았을까?',
     weak:'어느 장면을 다시 볼지 모호하고 후속 선택이 이미 방송된 듯 읽힙니다. 기수와 방송에서 확인된 선택 한 번에 집중하세요.',
     use:'두 잔 사이의 빈자리에 시선이 가게 두세요. 일반 카페 사진이며 방송 출연자나 촬영지가 아닙니다.'},
    {topic:/금값|금 시세|금시세/,pair:['goldring','gold'],clip:'gold',
     previous:'살 때와 팔 때, 금값 1돈 가격표에서 헷갈리는 두 칸',
     weak:'표 읽는 법만 예고합니다. 같은 자리에서 사고 되팔면 얼마가 달라지는지 독자가 가늠할 수 있게 하세요.',
     use:'반지 하나를 크게 보이고 매입과 판매를 대비하세요. 사진의 금속 순도와 중량은 확인되지 않아 한 돈의 실물로 표기하지 마세요.'},
    {topic:/천천히 강렬하게/,pair:['movie2','cinema'],related:/천천히 강렬하게/,
     previous:'천천히 강렬하게 파트2, 짧은 영상만 봤을 때 놓치기 쉬운 첫 장면',
     weak:'다른 드라마 이름으로 바꿔도 성립합니다. 예고에서 확인한 인물이나 다시 만난 상황으로 범위를 좁히세요.',
     use:'슬레이트는 예고편 소개, 객석은 감상 글의 자료사진으로 쓰세요. 방송 화면이나 실제 촬영장처럼 소개하지 마세요.'},
    {topic:/지원금|바우처|장려금|보조금|지원사업/,pair:['shop','bill'],clip:'shop',
     previous:'신청 마감일까, 사용 기한일까? 소상공인 지원금 신청 날짜 읽는 법',
     weak:'신청 전인지 접수 후인지가 섞였습니다. 이미 신청한 사장님이 놓치기 쉬운 기한 하나부터 물어보세요.',
     use:'가게 문을 대표로 보여 주고, 본문은 공고의 신청과 사용 기한을 직접 만든 표로 나누세요. 매장은 수혜 업체가 아닙니다.'},
    {topic:/국민연금|실수령액|월급|급여/,pair:['pension','bill'],clip:'payment',
     previous:'월급은 같은데? 국민연금 보험료, 명세서에서 볼 한 줄',
     weak:'명세서에서 볼 한 줄이 내 통장에 어떤 차이를 만드는지 빠졌습니다. 전체 금액과 내가 부담할 금액을 분리하세요.',
     use:'계산기를 살리고 빈 종이에는 질문만 남기세요. 실제 금액은 공식 자료를 대조한 뒤 본문에 적으세요.'},
    {topic:/유튜브.*자막/,pair:['device','phone'],clip:'phone',
     previous:'유튜브 자막을 껐는데 다음 영상에서 또 뜰 때 볼 설정',
     weak:'기기와 설정 범위가 없습니다. 같은 계정에서 다른 기기로 바꿨을 때처럼 직접 확인할 조건을 주세요.',
     use:'기기를 들고 있는 손을 대표로, 본문은 본인 테스트 영상의 자막 버튼을 직접 캡처하세요. 계정·알림은 가리세요.',
     watch:[watch('YouTube Viewers · 자막 설정 소개 (2018년 화면)','Y7W41VMxyQE'),
        {label:'YouTube 고객센터 · 최신 자막 설정',link:'https://support.google.com/youtube/answer/100078?hl=ko'}]},
    {topic:/보상선수|투수 이닝|야구/,pair:['baseball','field'],clip:'baseball',related:/보상선수/,
     previous:'KIA FA 보상선수, 이름보다 먼저 볼 포지션과 빈자리',
     weak:'어느 구단의 어떤 선택인지 가려졌습니다. 확인된 당사자와 구단을 앞에 두고 미정인 지명은 가정으로 남기세요.',
     use:'글러브로 수비 위치를 떠올리게 하고 본문에는 구장 사진 위에 빈자리를 표시하세요. 특정 구단의 홈구장이나 선수 사진이 아닙니다.'},
    {topic:/하객룩|코디|머플러/,pair:['coat','bag'],related:/하객룩|코트/,use:'겉옷의 길이와 검은 소품에 초점을 맞추세요. 인물 착용 사진을 대신하는 연출 예시입니다.'},
    {topic:/드레스|웨딩/,pair:['dress2','bag'],related:/드레스|웨딩/,use:'드레스 상체와 허리선을 살린 뒤 본문에서 피팅 때 확인할 점을 짚으세요.'},
    {topic:/요금제|스마트폰|휴대폰|갤럭시|아이폰|앱 설정/,pair:['phone','device'],clip:'phone',use:'휴대폰을 크게 두고 본문에 실제 요금표나 설정 경로를 직접 정리하세요.'},
    {topic:/자동차|장롱면허|국내 출시|하이브리드/,pair:['car','garage'],clip:'car',use:'운전석에 앉기 전 열쇠를 쥔 순간으로 시작하세요. 특정 모델의 사진은 아닙니다.'},
    {topic:/주가|금리|대출|소득|세금|공제|연말정산|학비/,pair:['pension','laptop'],use:'계산기와 빈 종이로 비교할 금액을 떠올리게 하세요. 실제 시세 화면은 아닙니다.'},
    {topic:/함박|수육|요리|레시피|덮밥|샐러드|찌개|반찬|파스타/,pair:['kitchen','bowl'],use:'조리 준비와 계량을 보여 주는 예시입니다. 완성 사진은 실제 조리한 음식으로 교체하세요.'},
    {topic:/노트북|AI |면접|코딩|챗지피티/,pair:['laptop','bill'],use:'노트북을 중심에 두고 실제 작업을 따라 할 때 필요한 자료를 본문에 보여 주세요.'},
    {topic:/미스터트롯|콘서트|가요|공연/,pair:['mic','cinema'],use:'빈 무대의 마이크로 공연 분위기를 전하세요. 실제 행사 사진은 아닙니다.'},
    {topic:/쿠키영상|나솔|드라마|영화|파트\d|시즌\d/,pair:['cinema','movie2'],use:'관람 분위기만 보여 주세요. 작품 스틸컷이나 실재 인물로 소개하지 마세요.'},
    {topic:/예약|신청|마감|발표|접수/,pair:['bill','laptop'],use:'접수를 앞둔 책상 장면입니다. 실제 공고나 관공서 문서로 오인할 표현은 피하세요.'},
];

export function articleMedia(keyword:string,title:string){
    const dir=directions.find(x=>x.topic.test(keyword));
    const links:Watch[]=[...(dir?.watch??[])];
    if(/나는\s*솔로\s*35기/.test(keyword)&&/35기/.test(title)){
        links.push(watch('SBS Plus · 35기 남성 첫인상 선택','uN9KlDop3uo'),watch('SBS Plus · 35기 여성 첫인상 선택','vjtOQl3LQsg'));
    }
    if(/천천히 강렬하게/.test(keyword)&&/파트\s*2/.test(title))links.push(watch('Netflix Korea · 파트 2 공식 예고편','Xd3euvJgCPU'));
    const previous=dir?.previous||'';
    const match=previous.match(/코스트코|35기|소상공인|국민연금|KIA|파트2|1돈|연납/);
    const same=previous&&(!match||(keyword+' '+title).includes(match[0]))&&
        (!/코스트코/.test(keyword)||/카트/.test(title));
    return {photos:dir?.pair.map(key=>photos[key])??[],use:dir?.use||'',clip:dir?.clip?clips[dir.clip]:null,
        watch:links,previous:same?previous:'',weak:same?dir?.weak||'':'',related:dir?.related};
}
export type ArticleMedia=ReturnType<typeof articleMedia>;

export function exampleFor(own:DailyProof|null,media:ArticleMedia,proofs:DailyProof[]){
    if(own)return own;
    return media.related ? proofs.find(p=>media.related?.test(p.title))??null:null;
}

export function headlinePattern(ref:DailyProof){
    const t=ref.title;
    if(/하정우.*고현정.*하객룩/.test(t))return '누구의 결혼식에 누가 왔는지 먼저 보여 주고, 칭찬받은 옷이 궁금해지게 합니다. 칭찬의 범위는 확인이 필요합니다.';
    if(/카트.*4가지/.test(t))return '다른 사람 카트를 훔쳐보는 장면에 네 가지라는 범위를 붙여, 어떤 물건인지 끝까지 확인할 이유를 줍니다.';
    if(/보상선수/.test(t)&&/지명/.test(t))return '팬들이 아는 선수와 구단을 먼저 놓고 지명 가능성을 묻습니다. 이름만 바꿔 쓰기보다 그 선수가 들어갈 자리까지 보여 주세요.';
    if(/자동차세.*인상/.test(t))return '세금이 오르면 내 지출은 얼마나 달라질지 떠올리게 합니다. 인상 논의와 실제 납부는 별개이므로 해당 숫자는 옮기지 마세요.';
    return '';
}

export function mediaBrief(m:ArticleMedia){
    if(!m.photos.length)return '';
    const lines=['【사진과 영상 · 편집자 확인용】','다음은 일반 자료사진입니다. 방송·취재 현장이나 실제 상품 사진으로 설명하지 마세요. '+m.use,
        ...m.photos.map(p=>p.alt+' · '+p.by+' / Unsplash '+p.link),'사용 조건 '+photoTerms];
    if(m.clip)lines.push('Mixkit 자료 영상 00:02 · '+m.clip.scene+' '+m.clip.link+' / 캡처 전 조건 확인 '+clipTerms);
    for(const w of m.watch)lines.push('참고용 · 캡처 게시 허락 미확인 · '+w.label+' '+w.link);
    return '\n\n'+lines.join('\n');
}
