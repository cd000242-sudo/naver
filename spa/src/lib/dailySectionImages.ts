import type {DailyStory} from './dailyTen';
import {needsActualScene} from './dailyScenes';

type Story=Pick<DailyStory,'title'|'keyword'|'category'|'plan'|'media'>;
type Shot=[guide:string,drawing:string,caption:string,reference?:RegExp];
type Series=[RegExp,Shot,Shot,Shot];

// Match the editor's subject and the individual source label. A new clip or different cast
// must never inherit the previous scene's instructions just because it is first in the list.
const scenes:Series[]=[
    [/고현정.*하객룩/,
        ['실내 정면 사진에서 허리선을 가르는 벨트와 손에 든 가방 색을 함께 보세요.','갈색 긴 원피스 도식에 검은 허리띠와 손가방을 같은 색으로 표시','허리선과 액세서리의 색 대비',/스타투데이/],
        ['입장 영상은 옆선과 가방을 확인하는 용도입니다. 벨트가 없는 모습은 직접 찍어 비교하세요.','옷걸이에 건 같은 갈색 원피스를 좌우에 놓고 오른쪽에만 검은 벨트를 추가','벨트 유무에 따른 비교 예시',/입장 옆모습/],
        ['도착 사진은 서 있을 때의 옷 길이만 참고하고 앉은 자세는 직접 재현하세요.','의자와 무릎 높이를 옆면 선으로 그리고 허리띠가 접히는 위치에 빈 원을 표시','앉을 때 확인할 허리선',/도착 사진/]],
    [/김태리.*하객룩/,
        ['전신 사진에서 워커 윗선과 양말이 맞닿은 경계를 확인하세요.','검은 워커 입구 위에 민트색 양말이 살짝 드러난 확대 도식','발목에 드러나는 색의 면적',/OSEN/],
        ['기사 사진의 색만 기준으로 삼고 양말이 가려진 비교 컷은 직접 연출하세요.','같은 검은 워커 두 짝에 민트색 양말을 넣고 한쪽은 신발 안으로 접어 비교','양말 높이에 따른 색 대비',/OSEN/],
        ['걸어 나올 때 발목이 보이는 구간을 보세요. 앉은 모습은 영상으로 단정하지 마세요.','검은 워커의 목과 양말 경계를 표시한 두 각도의 단면 그림','움직일 때 확인할 양말 길이',/전신/]],
    [/나솔사계/,
        ['출연자 이름과 기수를 방송 자막으로 대조하세요.','서로 다른 색의 빈 이름표 두 개와 기수 표시용 빈칸','두 출연자의 기수 비교',/이름 자막/],
        ['이번 입소 장면과 이전 기수 영상을 구분하세요. 이전 출연은 방송사 원본을 따로 확인하세요.','과거와 현재를 나누는 두 열에 비어 있는 소개 카드 두 장씩 배치','이전 출연과 재출연 구분',/재출연 장면/],
        ['두 사람이 함께 앉은 본편을 기준으로 예고와 대조하세요.','두 개의 영상 띠에 재생 기호와 빈 회차 표시 칸 배치','예고와 본편을 보는 순서',/함께 앉은/]],
    [/35기/,
        ['이름 자막이 보이는 사진을 쓰세요. 사진 한 장으로 선택 결과를 추측하지 마세요.','색이 다른 빈 원 두 줄을 마주 놓고 화살표를 수동으로 넣을 공간 확보','본방 확인 후 채울 첫인상 선택도',/방송 사진/],
        ['본편과 예고를 분리하고 나온 사람과 자막을 확인하세요.','필름 두 줄의 시작점에 색이 다른 재생 기호를 배치','방송분과 예고 구분',/여성 첫인상/],
        ['후속 선택은 해당 회차의 공식 영상이 공개된 뒤 확인하세요.','달력 옆에 빈 체크칸과 물음표 모양의 작은 아이콘 배치','다음 회차 확인 항목']],
    [/천천히 강렬하게/,
        ['공식 스틸에서 무대와 인물의 위치를 살펴보세요.','마이크와 무대 조명을 중심에 두고 아래에 빈 회차 칸 배치','장면을 다시 찾는 단서',/스틸/],
        ['예고 속 대화 직전과 직후를 확인하되 실제 본편 순서와 구분하세요.','말풍선이 비어 있는 세 장의 장면 카드를 왼쪽부터 나열','장면 전후 비교',/공식 예고편/],
        ['공개 시각은 예고편을 근거로 쓰지 말고 공식 작품 페이지에서 확인하세요.','달력과 시계 아이콘 아래에 공개일과 채널을 적을 빈칸','공개 일정 안내']],
    [/박민.*수비/,
        ['기존 경기 수비 사진이라고 밝히세요. 이적이나 지명 발표를 보여 주는 사진으로 쓰지 마세요.','위에서 본 야구장 내야에 포지션별 빈 원과 범례 자리 배치','수비 위치 설명도',/더블플레이/],
        ['다이빙 수비 영상은 수비 범위를 보여 주는 한 장면입니다. 시즌별 기록은 KBO 공식 기록으로 별도 대조하세요.','야구장 옆에 포지션과 시즌별 출전 기록을 입력할 빈 격자 두 열','출전 기록 비교 틀',/다이빙 수비/],
        ['구단 발표문에서 발표일과 지명 여부를 확인한 뒤 넣으세요.','빈 공지 카드와 달력 사이에 점선 화살표 표시','구단 발표 확인 순서']],
];

function illustration(s:Story,i:number,heading:string,actual:boolean):Shot {
    if(actual){
        const sports=/스포츠|야구|보상선수|이닝|축구/.test(s.category+s.keyword);
        const shapes=sports?['경기장 평면도에 위치 표시용 빈 원 배치','시즌별 기록을 나란히 채울 빈 통계표','구단 발표와 경기 일정을 분리한 달력']:
            ['회차와 등장인물을 연결할 빈 이름표 배치','장면 전후를 대조하는 빈 필름 두 컷','공식 공개 일정을 채울 달력과 빈 체크칸'];
        return [['당사자·장소·날짜가 일치하는 공식 사진을 찾으세요.','앞뒤 장면과 원본 설명을 확인하고 같은 시점의 자료끼리 대조하세요.','최신 공식 공지 또는 본편의 공개 날짜가 보이는 출처를 찾으세요.'][i],
            shapes[i],sports?['경기 위치','기록 비교','구단 일정'][i]:['등장인물','장면 비교','공개 일정'][i]];
    }
    const labels=['핵심 단서','조건별 비교','마지막 점검'];
    const frames=['중심 사물 한 점과 관찰할 부분을 확대한 원형 창','동일 구도의 좌우 두 칸에서 달라지는 조건 한 곳만 강조','확인 순서를 따라 빈 체크칸 세 개와 아이콘을 세로 배치'];
    return [i===0?s.plan.visual:i===1?'조건 하나만 달리한 비교 자료를 직접 만드세요.':'확인 경로와 다음 행동을 한 장에 정리하세요.',
        '주제는 「'+heading+'」. '+frames[i],s.keyword+' '+labels[i]];
}

export function sectionImages(s:Story){
    const {scene}=s.media;
    const actual=!!scene||/연예|스포츠|나는 솔로/.test(s.category)||needsActualScene(s.keyword,s.title);
    const profile=scene&&scenes.find(([match])=>match.test(scene.subject));
    const series:Shot[]=profile?[profile[1],profile[2],profile[3]]:[];
    const candidates=scene?[...scene.photos,...scene.clips]:[];
    return s.plan.outline.map((heading,i)=>{
        const [guide,drawing,label,match]=series[i]??illustration(s,i,heading,actual);
        const source=match&&candidates.find(c=>match.test(c.label));
        const seconds=source&&'seconds' in source&&typeof source.seconds==='number'?source.seconds:null;
        const time=seconds===null?'':[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
        const ref=source?{link:source.link,label:source.label+(time?' · '+time:''),detail:source.detail}:null;
        const query=s.keyword+' '+label+' '+['공식 사진','원본 장면','공식 발표'][i];
        const search=!ref&&actual?'https://search.naver.com/search.naver?where=image&query='+encodeURIComponent(query):'';
        const prompt='16:9 가로형 설명 삽화. '+drawing+'. 흰 바탕에 짙은 남색 선과 청록색 포인트. 오른쪽에 설명을 넣을 여백을 남기고 글자·숫자·로고는 그리지 마세요. 실제 인물과 사건, 사진, 방송 화면은 재현하지 마세요.';
        return {heading,guide,ref,search,prompt,caption:'AI 생성 일러스트 · '+label};
    });
}

export function sectionBrief(s:Story){
    return '\n\n【소제목별 이미지】\n원문은 참고용이며 게시 허락은 별도로 확인하세요. AI 설명 그림에는 표시 문구를 붙이고 실제 현장 사진과 구분하세요.\n'+
        sectionImages(s).map(({heading,guide,ref,search,prompt,caption},i)=>[
            (i+1)+'. '+heading,guide,ref?ref.label+' '+ref.link:search?'이미지 검색 · 원문 미확인 '+search:'',
            'AI 생성 문구 · '+prompt,'표시 문구 · '+caption,
        ].filter(Boolean).join('\n')).join('\n\n');
}
