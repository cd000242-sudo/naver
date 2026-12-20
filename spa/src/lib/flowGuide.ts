export type FlowAspect='9:16'|'16:9';
export type FlowDuration=4|6|8;

export const studioScenes:Readonly<Record<string,string>>={
    blog:'제주 오름의 억새가 바람에 눕는 순간, 능선 너머로 푸른 바다가 나타난다.',
    shopping:'좁은 세탁실에서 손이 접이식 건조대를 눌러 접고 세탁기 옆 틈에 밀어 넣는다.',
    webtoon:'수채화풍 만화 속 고양이가 종이컵을 앞발로 살짝 밀자 컵이 책상 끝에서 흔들린다.',
    architecture:'현수교의 주 케이블에서 상판까지 내려오는 가느다란 줄 사이로 노란 버스 한 대가 지나간다.',
    story:'작은 인형극 무대에 햇살이 비치자 나그네 인형이 두꺼운 외투의 단추를 푼다.',
    'webtoon-script':'만화 속 직장인이 휴대폰을 보고 미소 짓다가 눈이 동그래지고 손가락이 전송 버튼 앞에서 멈춘다.',
    cardnews:'위에서 내려다본 책상. 두 손이 충전선을 돌돌 말아 치우고 빈자리에 노트를 펼친다.',
    longform:'역광을 받은 창가의 화분. 화면이 조금씩 밝아지며 그림자 속 잎맥이 선명하게 드러난다.',
    travel:'바닷가 숙소에서 흰 커튼이 바람에 젖혀지고 창문 사이로 햇빛에 반짝이는 파도가 보인다.',
    trend:'좁은 현관에서 손이 신발장 아래 숨은 서랍을 꺼내고 운동화 한 켤레를 넣어 닫는다.',
    'video-cleanup':'송장이 없는 갈색 택배 상자를 두 손으로 돌려 뚜껑을 열자 얇은 포장지가 펼쳐진다.',
    threads:'아침 햇살이 드는 현관. 한 손이 미리 걸어 둔 가방과 열쇠를 한 번에 집어 든다.',
};

export function flowPrompt(scene:string,aspect:FlowAspect,duration:FlowDuration){
    const text=scene.trim();
    if(!text)return '';
    const framing=aspect==='9:16'
        ?'세로 쇼츠 9:16. 핵심 동작은 화면 가운데에 두고 아래쪽은 자막을 얹을 수 있게 비운다.'
        :'가로 영상 16:9. 주변 환경이 함께 보이도록 피사체가 움직이는 쪽에 여백을 둔다.';
    const pacing={
        4:'첫 프레임부터 동작을 시작하고 마지막 순간에 결과가 분명하게 보이도록 한다.',
        6:'첫 1초에 대상을 보여 주고 4초 동안 동작을 담은 뒤 마지막 1초는 결과를 보여 준다.',
        8:'첫 2초에 공간과 대상을 보여 주고 5초 동안 움직임을 따라간 뒤 마지막 1초는 정지한다.',
    };
    return [
        duration+'초 길이의 '+framing,
        text,
        pacing[duration],
        '컷 전환 없이 카메라를 부드럽게 움직인다. 피사체의 형태와 빛의 방향을 유지한다.',
        '장면에 맞는 자연스러운 현장음만 담고 화면에 자막이나 로고를 추가하지 않는다.',
    ].join('\n');
}
