// Editorial references. Source pages and timed links only, no third-party images served as downloads.
type Reference={label:string;link:string;detail:string};
export type Scene={subject:string;photos:Reference[];clips:(Reference&{seconds:number})[];note:string};
const photo=(label:string,link:string,detail:string)=>({label,link,detail});
const clip=(label:string,id:string,seconds:number,detail:string)=>({
    label,seconds,detail,link:'https://www.youtube.com/watch?v='+id+'&t='+seconds+'s'
});
const wedding='VLhnUbNKbFQ',arrival='1KHpnsrrc4Q';
const guest:Scene={
    subject:'하정우 결혼식 · 고현정 하객룩',
    photos:[
        photo('추천 1 · 스타투데이 두 번째 사진','https://www.mk.co.kr/news/hot-issues/12233251','고현정이 정면을 본 실내 세로 사진. 얼굴과 풍성한 소매, 검은 벨트와 클러치가 함께 보입니다.'),
        photo('추천 2 · 뉴스엔 도착 사진','https://s.newsen.com/news_view.php?uid=202612131903511510','흰 차에서 내리는 순간. 갈색 원피스의 길이와 검은 부츠가 한 화면에 나옵니다.'),
    ],
    clips:[
        clip('픽콘 · 입장 옆모습',wedding,348,'옆얼굴과 땋은 머리, 갈색 옷의 허리선과 손에 든 검은 클러치가 보입니다.'),
        clip('뉴스인스타 · 정면',arrival,112,'이름 자막과 양손으로 클러치를 든 모습이 함께 보입니다.'),
        clip('뉴스인스타 쇼츠 · 세로 구도','XZDqC6T8fK0',5,'차 옆을 걷는 옆모습입니다. 화면 중앙에 방송 자막이 겹칩니다.'),
    ],
    note:'제목이 벨트를 짚으므로 실내 정면 컷을 우선하세요. 얼굴부터 허리 아래까지 살리고 입장 영상은 별개로 소개하세요. 도착 화면에서는 벨트가 선명하지 않습니다.',
};
const boots:Scene={
    subject:'하정우 결혼식 · 김태리 하객룩',
    photos:[photo('OSEN · 첫 사진 왼쪽','https://www.osen.co.kr/article/G1112923142','김태리가 걸을 때 짧은 하의와 워커 사이에 양말 색이 드러나는 전신 장면입니다.')],
    clips:[clip('픽콘 · 걷는 순간',wedding,441,'어두운 아우터와 짧은 하의, 스타킹, 가방을 함께 볼 수 있습니다.'),
        clip('뉴스인스타 · 전신',arrival,135,'이름 자막이 뜨고 차량 사이를 걸어 나옵니다. 발목이 잘리지 않도록 보세요.')],
    note:'얼굴과 워커를 모두 살린 세로 구도를 먼저 보세요. 양말 색은 기사 사진에서 대조하고 영상만 보고 색을 단정하지 마세요.',
};
const reunion:Scene={
    subject:'나솔사계 196회 · 사계민박 재출연',
    photos:[photo('톱스타뉴스 · 재출연 장면','https://www.topstarnews.net/news/articleView.html?idxno=16303136','18기 영식과 20기 영호의 입소를 다룬 방송 사진을 확인하세요.')],
    clips:[clip('ENA · 함께 앉은 장면','tpyB-CfEKik',247,'평상에서 밝은 재킷의 영호와 갈색 재킷의 영식이 서로를 보고 대화합니다.'),
        clip('ENA · 이름 자막','tpyB-CfEKik',251,'20기 영호 자막으로 인물을 대조하세요.')],
    note:'두 사람을 함께 담은 장면에 기수만 짧게 짚으세요. 재출연 동기나 방송 밖 사생활은 추측하지 마세요.',
};
const solo:Scene={
    subject:'나는 SOLO 35기 · 284회 첫인상 선택',
    photos:[photo('머니투데이 · 첫 번째 방송 사진','https://www.mt.co.kr/amp/entertainment/2026/12/17/2026121708137245264','35기 정숙의 얼굴과 이름이 함께 보이는 장면입니다.')],
    clips:[clip('SBS Plus · 남성 첫인상 선택','uN9KlDop3uo',337,'꽃다발 사이로 두 사람이 보이고 영자를 선택했다는 자막이 나옵니다.'),
        clip('SBS Plus · 여성 첫인상 선택','vjtOQl3LQsg',27,'영숙 이름표와 상철을 지목하는 자막이 나옵니다.')],
    note:'사진과 영상 속 선택자는 서로 다릅니다. 첫인상 선택만 설명하고 최종 커플로 연결하지 마세요.',
};
const drama:Scene={
    subject:'천천히 강렬하게 · 파트 2',
    photos:[photo('맥스무비 · 넷플릭스 공개 스틸','https://www.maxmovie.com/news/articleView.html?idxno=503450','첫 사진은 무대 위 마이크를 잡은 인물입니다. 그 아래 모음에서 다른 인물 장면도 확인하세요.')],
    clips:[clip('넷플릭스 코리아 · 공식 예고편','Xd3euvJgCPU',18,'두 사람이 벽에 기대어 서 있고 노래에 관해 묻는 자막이 나옵니다.'),
        clip('넷플릭스 코리아 · 명함 이야기','Xd3euvJgCPU',11,'원형 조명 앞에 쟁반을 든 인물이 보입니다.')],
    note:'관계가 드러나는 두 사람의 모습과 직접 정리한 관계도를 짝지으세요. 예고편의 편집 순서를 본편 사건 순서로 단정하지 마세요.',
};
const baseball:Scene={
    subject:'KIA 박민 · 실제 수비 장면',
    photos:[photo('OSEN · 더블플레이 수비','https://www.chosun.com/sports/sports_photo/2026/10/11/GU4WKOJZMQ4TONZUME4GMNJTGQ/','박민이 주자 옆에서 송구하는 장면입니다. 얼굴과 글러브, 수비 동작을 함께 보세요.')],
    clips:[clip('JTBC · 박민 다이빙 수비','WI_0_gtGWLw',17,'유격수 박민이 2루 옆 타구를 향해 몸을 날립니다. 내야 전체 구도에서 수비 위치를 볼 수 있습니다.')],
    note:'사진과 영상은 서로 다른 경기입니다. 이적 또는 지명 발표 장면으로 소개하지 마세요.',
};
export function sceneFor(keyword:string,title:string):Scene|null{
    if(/아닌|아니라|대신|합성|패러디/.test(title))return null;
    if(keyword==='고현정 하객룩'&&/하정우\s*결혼식.*고현정\s*하객룩/.test(title))return guest;
    if(keyword==='김태리 하객룩'&&/결혼식에 워커를.*김태리 하객룩/.test(title))return boots;
    if(keyword==='나솔사계 재출연'&&/18기\s*영식/.test(title)&&/20기\s*영호/.test(title))return reunion;
    if(/^나는솔로 35기(?: 정숙)?$/.test(keyword)&&/35\s*기/.test(title)){
        return keyword.endsWith('정숙')?{...solo,clips:[],note:'정숙의 이름을 확인할 수 있는 장면입니다. 다른 출연자의 선택 장면을 대체해서 쓰지 마세요.'}:solo;
    }
    if(keyword.includes('천천히 강렬하게')&&/천천히\s*강렬하게.*파트\s*2/.test(title))return drama;
    if(/보상선수/.test(keyword)&&/KIA/i.test(title)&&/내야.*박민/.test(title))return baseball;
    return null;
}
export const needsActualScene=(keyword:string,title:string)=>
    /하객룩|나솔|나는\s*솔로|천천히 강렬하게|보상선수|출연|쿠키영상|콘서트|연예인|재출연|드라마|미스터트롯/.test(keyword)
    ||/하객룩|첫인상 선택|결혼식.*포착|선공개|경기\s*하이라이트/.test(title);
export function sceneBrief(s:Scene){
    const fmt=(x:number)=>String(x).padStart(2,'0');
    return '\n\n'+['【실제 장면 · 편집자 참고용】 '+s.subject,s.note,
        ...s.photos.map(p=>p.label+' · '+p.detail+' '+p.link),
        ...s.clips.map(c=>c.label+' '+fmt(Math.floor(c.seconds/60))+':'+fmt(c.seconds%60)+' · '+c.detail+' '+c.link),
        '캡처 게시 허락 미확인. 사진과 영상은 확인용 링크입니다. 허락 없이 재게시하거나 일반 자료사진으로 인물을 대신하지 마세요.'].join('\n');
}
