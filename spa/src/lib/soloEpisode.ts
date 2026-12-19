export type SoloShot={image:string;url:string;credit:string;caption:string};
export type SoloMoment={id:string;seconds:number;caption:string};
export type SoloIdea={
    id:string;focus:string;terms:string[];title:string;seo:string;reason:string;lead:string;
    steps:string[];thumb:string;shots:SoloShot[];moments?:SoloMoment[];source:string;
};
const sbs=(id:string,file:string,caption:string):SoloShot=>({
    credit:'SBS Plus · 공식 클립',url:'https://programs.sbs.co.kr/plus/iamsolo/clip/69611/'+id,
    image:'https://img2.sbs.co.kr/img/seditor/VD/2026/12/16/'+file+'-1280-0.jpg',caption,
});
const article='https://isplus.com/article/view/isp202612170005';
const recap='https://www.starnewskorea.com/broadcast-show/2026/12/17/2026121707240578743';
const choice='https://www5.newsen.com/news_view.php?uid=202612170800202410';
const hand=sbs('22000641354','UWq1797407045664','흰 티와 주황 손도장이 함께 보이는 여성 선택 공식 표지. 표를 준 방향을 본문에서 짚으세요.');
const flowers=sbs('22000641345','OtY1797405927576','남성 여섯 명과 영자·정숙이 함께 보이는 남성 선택 편 표지. 표의 수는 방송 결과로 확인하세요.');
const youngMen=sbs('22000641350','ufw1797406467908','왼쪽부터 영수·영호·영식. 이름이 함께 보이는 입장 편 표지로 세 사람을 구별하세요.');
const men=sbs('22000641343','fzZ1797405537946','광수·영철·상철의 이름이 나오는 입장 편 표지. 선택 결과를 보여 주는 사진과 구분하세요.');
const women=sbs('22000641347','KOJ1797406210057','왼쪽부터 영자·옥순·현숙. 세 사람의 이름이 보이는 공식 소개 컷입니다.');
const first=sbs('22000641352','F5H1797406800919','영숙·정숙·순자의 이름과 얼굴이 한 화면에 보이는 공식 소개 컷입니다.');
const jeong={credit:'머니투데이 · 첫 사진',image:'https://thumb.mt.co.kr/cdn-cgi/image/f=avif/21/2026/12/2026121708137245264_1.jpg',
    url:'https://www.mt.co.kr/amp/entertainment/2026/12/17/2026121708137245264',caption:'검은 상의를 입고 웃는 정숙과 이름 자막이 한 프레임에 잡힙니다. 첫 등장 소개에 적합합니다.'};
const portrait={credit:'일간스포츠 · 첫 사진',image:'https://isp.edailystatic.com/data/isp/image/2026/12/17/isp20261217000006.956x.0.png',
    url:article,caption:'상대의 말을 듣는 정숙의 얼굴이 크게 보입니다. 이 표정을 말투에 대한 반응으로 단정하지 마세요.'};
const youngJa={credit:'텐아시아 · 첫 사진',image:'https://img.tenasia.co.kr/photo/202612/BF.46771016.1.jpg',
    url:'https://www.tenasia.co.kr/article/2026121751584',caption:'흰 셔츠에 머리를 묶은 영자의 단독 컷입니다. 본문 첫 질문 앞에 배치하세요.'};
const close={credit:'씨네진 · 방송 사진',image:'https://cinejin.co.kr/storage/cmukw3vym00002wtabj0pirbt/articles/8da47626-193e-4cfc-8dd5-9f11e5898b1f.jpg',
    url:'https://cinejin.co.kr/article/605879657503',caption:'꽃을 든 영자와 방송 자막이 함께 보이는 장면. 대화 내용을 확인한 뒤 연결하세요.'};
const tension={credit:'ENA · 공식 클립',image:'https://i.ytimg.com/vi/yNAvzMBY1sA/hqdefault.jpg',
    url:'https://www.youtube.com/watch?v=yNAvzMBY1sA',caption:'영식과 영수가 양쪽에 보이는 ENA 첫인상 선택 편 표지. 실제 대화 순서는 클립에서 확인하세요.'};
const group={credit:'엑스포츠뉴스 · 남성 입장 사진',image:'https://image.xportsnews.com/contents/images/upload/article/2026/1217/1797464090772413.webp',
    url:'https://www.xportsnews.com/article/2229722',caption:'남성 여섯 명이 두 열로 나옵니다. 왼쪽 위 영수, 오른쪽 위 영호의 이름 자막을 확인하세요.'};
const cast={credit:'엑스포츠뉴스 · 여성 입장 사진',image:'https://image.xportsnews.com/contents/images/upload/article/2026/1217/1797464097476511.webp',
    url:group.url,caption:'여성 여섯 명의 입장 장면. 아래 줄 왼쪽은 옥순, 오른쪽은 현숙입니다.'};
const male=(seconds:number,caption:string)=>({id:'uN9KlDop3uo',seconds,caption});
const female=(seconds:number,caption:string)=>({id:'vjtOQl3LQsg',seconds,caption});
const ideas:SoloIdea[]=[
    {
        id:'three',focus:'정숙 · 3표의 행방',terms:['정숙','3표'],
        title:'나는솔로 35기 정숙, 꽃다발 세 개 받고 손도장은 다른 사람에게',
        seo:'나는솔로 35기 정숙 첫인상 3표, 정숙이 선택한 사람은 영식',
        thumb:'세 표 밖의 한 사람',reason:'남자 셋이 고른 사람과 그 사람이 고른 상대를 나란히 놓으면, 표 수만 봤을 때 놓친 선택이 보입니다.',
        lead:'정숙을 선택한 사람은 영수·영호·상철이었다. 정숙이 손도장을 찍은 흰 티셔츠의 주인은 세 사람 중에 없던 영식이었다.',
        steps:['영수와 영호가 함께 다가간 순간부터 상철이 마지막으로 합류할 때까지 순서대로 쓴다.','정숙이 받은 표와 건넨 표를 반대 방향 화살표 두 줄로 그린다.','영식도 정숙을 골랐을까? 영식이 꽃다발을 건넨 영자까지 보여 주고 첫인상 결과에서 멈춘다.'],
        shots:[jeong,flowers,hand],source:article
    },
    {
        id:'change',focus:'영식·영수 · 손도장',terms:['영식','영수'],
        title:'나는솔로 35기 영식도 영수도 두 표, 영자의 손도장에 표정이 갈렸다',
        seo:'나는솔로 35기 영식 영수 첫인상 선택과 영자의 손도장 순서',
        thumb:'같은 두 표, 다른 표정',reason:'득표수는 같은데 기분은 왜 달라졌을까요? 영자가 누구에게 갔는지 시간 순서로 따라가면 이해됩니다.',
        lead:'정숙과 순자의 손도장을 받은 영식은 웃었다. 자신이 먼저 선택한 영자가 영수에게 향한 뒤, 영식은 기분이 달라졌다고 말했다.',
        steps:['정숙과 순자가 영식을 차례로 고르는 장면을 먼저 제시한다.','영식의 꽃다발은 영자에게, 영자의 손도장은 영수에게 갔다는 차이를 짚는다.','현장에서 영식이 한 말과 이후 영수의 인터뷰를 나눠 적고, 상대를 겨냥한 의도는 추측하지 않는다.'],
        shots:[tension,hand,youngJa],source:youngJa.url,
        moments:[male(337,'영식이 영자를 선택했다는 자막과 꽃다발이 함께 보입니다.')]
    },
    {
        id:'ride',focus:'정숙·영식 · 차 안 대화',terms:['정숙','영식','말투'],
        title:'영식에게 손도장 찍은 35기 정숙, 차에서 내린 뒤 꺼낸 두 이름',
        seo:'나는솔로 35기 정숙 영식 차 안 대화와 인터뷰에서 언급한 상철·영수',
        thumb:'손도장 그다음',reason:'첫 선택과 인터뷰 사이에 일어난 일을 따라갑니다. 마음이 완전히 바뀌었다는 해석보다 실제로 언급한 두 이름이 핵심입니다.',
        lead:'정숙은 영식을 선택한 뒤 함께 차를 탔다. 이후 인터뷰에서는 영식의 말투가 아쉬웠다며 상철과 영수도 알아보고 싶다고 했다.',
        steps:['흰 티셔츠에 손도장을 찍은 사람과 받은 사람을 먼저 밝힌다.','차 안에서 보여 준 준비성과 정숙이 뒤에 언급한 말투를 분리한다.','상철과 영수가 앞서 정숙을 골랐다는 맥락으로 돌아가고, 다음 선택은 열어 둔다.'],
        shots:[portrait,hand,youngMen],source:recap
    },
    {
        id:'dish',focus:'영자·영식·영철 · 같은 질문',terms:['영자','요리'],
        title:'35기 영자의 한 가지 질문, 영철은 소고기뭇국을 꼽고 영식은 직접 하겠다고 했다',
        seo:'나는솔로 35기 영자 첫인상 선택, 영식과 영철의 요리 대답 비교',
        thumb:'한 질문, 두 대답',reason:'같은 질문에서 한 사람은 먹고 싶은 음식을, 다른 사람은 자신이 할 일을 떠올렸습니다. 시청자가 대답을 비교해 볼 여지가 생깁니다.',
        lead:'영자는 자신을 고른 두 사람에게 결혼 후 처음 먹고 싶은 요리를 물었다. 영철은 소고기뭇국과 소시지를 꼽았고 영식은 직접 요리할 수 있다고 했다.',
        steps:['영자에게 두 사람이 나란히 관심을 보인 상황을 한 문장으로 설명한다.','질문 한 줄 아래 두 대답을 놓고 표현의 차이만 짚는다.','영자의 이후 손도장은 영수에게 갔다. 앞선 질문이 그 선택의 원인이었다고 쓰지 않는다.'],
        shots:[close,youngJa,group],source:choice,
        moments:[male(337,'두 사람 사이로 꽃이 보이고 영자를 지목하는 자막이 뜹니다. 요리 질문 전의 선택 장면입니다.')]
    },
    {
        id:'zero',focus:'첫인상 선택표 · 12명',terms:['첫인상','선택'],
        title:'나는솔로 35기, 열두 명이 한 명씩 골랐는데 서로 마주 본 화살표는 0개',
        seo:'나는솔로 35기 첫인상 선택 결과 12명, 꽃다발과 손도장 전체 표',
        thumb:'서로 고른 쌍은 0',reason:'표가 몰린 정숙과 영자부터 반대 방향으로 따라가면 누구와 누구의 선택이 엇갈렸는지 한눈에 풀립니다.',
        lead:'35기 첫인상 선택에서는 서로를 고른 쌍이 없었다. 꽃다발을 받은 사람과 손도장을 받은 사람을 두 줄로 나누면 이유가 보인다.',
        steps:['남성 선택을 영수·영호·상철 → 정숙, 영식·영철 → 영자, 광수 → 옥순으로 정리한다.','여성 선택을 영숙 → 상철, 정숙·순자 → 영식, 영자·옥순 → 영수, 현숙 → 영호로 대조한다.','하나의 표에 왕복 화살표가 있는지 확인한다. 본방 첫인상 결과와 시즌 최종 선택을 분명히 구분한다.'],
        shots:[hand,flowers,cast],source:article,
        moments:[female(27,'영숙이 상철을 지목하는 이름 자막입니다.'),female(31,'상철의 흰 티에 주황색 손도장이 보입니다.')]
    },
    {
        id:'first',focus:'영숙·상철 · 첫 손도장',terms:['영숙','상철'],
        title:'35기 첫 손도장은 상철에게, 영숙의 선택을 거꾸로 따라가 봤더니',
        seo:'나는솔로 35기 영숙이 고른 상철, 첫인상 선택 순서와 손도장',
        thumb:'첫 번째 손도장',reason:'상철이 마지막으로 전한 꽃다발과 영숙이 맨 먼저 찍은 손도장을 연결하면 첫날의 엇갈림을 짧게 보여 줄 수 있습니다.',
        lead:'영숙은 첫 번째로 나가 상철의 흰 티셔츠에 손도장을 남겼다. 앞서 남성 선택에서 마지막 주자였던 상철은 정숙에게 꽃을 건넸다.',
        steps:['영숙이 상철을 지목하는 자막과 손도장이 찍힌 시점을 구분한다.','앞선 남성 선택으로 돌아가 상철이 누구에게 갔는지 짚는다.','영숙 → 상철 → 정숙의 흐름을 한 줄로 정리하고 누가 관심이 없었다는 식의 결론은 피한다.'],
        shots:[hand,first,men],source:article,
        moments:[female(27,'영숙 이름과 상철을 지목하는 자막이 나옵니다.'),female(31,'흰 티 위에 주황 손도장이 선명하게 남습니다.')]
    },
    {
        id:'taste',focus:'현숙·영호 · 이동 중 대화',terms:['현숙','영호'],
        title:'나는솔로 35기 현숙이 고른 영호, 꽃다발은 빗나갔지만 대화는 세 번 통했다',
        seo:'나는솔로 35기 현숙 영호 첫인상 선택 후 대화에서 찾은 공통점',
        thumb:'취향이 겹친 세 가지',reason:'엇갈린 첫인상 결과 뒤에 이어진 대화에 주목합니다. 운동·음식·술이라는 구체적인 세 항목을 제목의 답으로 돌려줍니다.',
        lead:'영호는 정숙을, 현숙은 영호를 골랐다. 이동 중 두 사람은 운동과 음식, 술 취향에서 공통점을 찾았다.',
        steps:['영호가 먼저 건넨 꽃다발과 현숙의 손도장이 향한 곳을 비교한다.','공통 관심사를 세 줄로 풀되 종목이나 주종은 방송에서 확인한 범위만 쓴다.','대화가 이어진 사실까지만 정리한다. 호감 순위나 최종 결과를 예측하지 않는다.'],
        shots:[{...women,caption:'오른쪽 끝 현숙의 얼굴과 이름을 확인하세요. 본문에는 입장 화면임을 밝히세요.'},{...youngMen,caption:'가운데 인물이 영호입니다. 서로 다른 입장 컷을 함께 차 안에 있던 장면으로 설명하지 마세요.'}],source:article
    },
    {
        id:'kwang',focus:'옥순·광수 · 자기표현',terms:['광수','옥순'],
        title:'옥순이 강렬한 한마디를 부탁하자, 35기 광수의 대답은 “그냥 나”였다',
        seo:'나는솔로 35기 광수 옥순 첫인상 선택, 자기표현 질문과 대답',
        thumb:'광수의 짧은 답',reason:'한 사람의 질문과 대답 한 쌍으로 도입을 짧게 만들 수 있습니다. 멘트 뒤에 실제 선택 방향까지 보여 주세요.',
        lead:'옥순을 선택한 광수는 자신을 강렬하게 표현해 달라는 부탁을 받았다. 광수의 답은 자신은 그저 자신이라는 짧은 말이었다.',
        steps:['옥순이 부탁한 내용과 광수가 대답한 순서를 복원한다.','다른 사람이 대신 붙인 성격 평가 없이 짧은 답변을 풀어 쓴다.','옥순의 손도장이 영수에게 향한 장면은 별도의 선택으로 다룬다.'],
        shots:[{...women,caption:'가운데 옥순의 이름이 보이는 공식 소개 화면입니다. 대화 전 인물 소개에 쓰세요.'},{...men,caption:'왼쪽 광수의 얼굴과 이름이 함께 보입니다. 실제 대화는 남성 선택 영상을 대조하세요.'},flowers],source:choice
    },
    {
        id:'family',focus:'영수 · 입소 인터뷰',terms:['영수','부모님'],
        title:'나는솔로 35기 영수, 이상형을 말하다 부모님 이야기를 꺼낸 장면',
        seo:'나는솔로 35기 영수 사전 인터뷰와 첫인상 선택 순서',
        thumb:'영수가 꺼낸 기준',reason:'사전 인터뷰에서 밝힌 생각과 첫날의 실제 선택을 구분합니다. 둘 사이를 억지로 인과관계로 묶지 않는 것이 중요합니다.',
        lead:'영수는 사전 인터뷰에서 결혼 상대를 두고 부모님의 기대도 고려한다고 설명했다. 첫인상 선택에서는 정숙에게 꽃을 건넸다.',
        steps:['어떤 기대를 고려한다고 영수 스스로 말했는지 간접화법으로 옮긴다.','영수가 선택한 정숙, 영수를 선택한 영자·옥순을 나눠 적는다.','두 장면의 연결은 편집상 순서로만 설명하고 가족의 의사나 실제 결혼 조건을 단정하지 않는다.'],
        shots:[{...youngMen,caption:'왼쪽 영수의 얼굴과 이름을 확인하세요. 영호·영식과 섞이지 않게 이름 자막을 남기세요.'},group,flowers],source:recap
    },
    {
        id:'two',focus:'영자·옥순 · 두 번째 선택',terms:['영자','옥순','영수'],
        title:'나는솔로 35기 영자와 옥순, 받은 꽃은 다른데 손도장은 같은 티셔츠에',
        seo:'나는솔로 35기 영자와 옥순의 첫인상 선택, 영수에게 향한 두 표',
        thumb:'다른 꽃, 같은 손도장',reason:'두 여자의 선택이 만나는 지점을 사진과 짧은 표로 보여 주면 앞선 남성 선택을 기억하지 못하는 독자도 따라올 수 있습니다.',
        lead:'영자에게 꽃다발을 건넨 사람은 영식과 영철, 옥순에게 건넨 사람은 광수였다. 영자와 옥순은 둘 다 영수에게 손도장을 찍었다.',
        steps:['영자와 옥순이 받은 꽃다발을 두 줄로 나눈다.','각각의 손도장이 같은 사람에게 향한 걸 보여 준다.','영수가 먼저 골랐던 사람은 정숙이었다는 사실과 함께 첫날의 선택만 정리한다.'],
        shots:[{...women,caption:'왼쪽 영자와 가운데 옥순이 보이는 35기 입장 표지입니다. 손도장을 찍는 순서는 공식 영상에서 확인하세요.'},hand,youngMen],source:article
    },
];
export const soloEpisode={season:35,episode:284,day:'2026-12-16',ideas};
