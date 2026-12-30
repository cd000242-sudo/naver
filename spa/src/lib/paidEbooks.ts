// Paid books of the classroom "전자책" tab. The files lie in public/ebooks/paid/ only encrypted (the site repository is
// public); the server hands out the key of a book to the accounts that may read it (action "ebook-shelf").
// Adding a book: its row here, a product in productCatalog.ts, and the same id in EbookShelf.js on the server.
export type PaidBookId='ebookhome'|'ebookai';
export type PaidFile={
    /** File name in public/ebooks/paid/ without ".bin". */
    file:string;
    label:string;
    note:string;
    /** Name of the file on the reader's own device. */
    download:string;
    mime:'application/pdf'|'text/plain;charset=utf-8'|'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
};
export type PaidBook={
    id:PaidBookId;
    kind:string;
    title:[string,string];
    intro:string;
    /** Public address without extension: .jpg is the cover, -preview.pdf the free pages. */
    base:string;
    meta:string;
    chapters:PaidFile[];
    extras:PaidFile[];
};
const PDF='application/pdf' as const,TEXT='text/plain;charset=utf-8' as const;
const homeChapter=(n:number,title:string,pages:number):PaidFile=>
    ({file:'home-'+n,label:n+'화 '+title,note:pages+'쪽',download:'홈판_실전편_2027년판_'+n+'화.pdf',mime:PDF});

export const paidBooks:PaidBook[]=[
    {
        id:'ebookhome',
        kind:'홈판 실전편',
        title:['홈판에 쓴 글,','다음 한 편을 바꾸는 법'],
        intro:'주제를 정하는 날부터 제목, 첫 세 줄, 사진, 올린 뒤 이어 쓰기까지 여덟 화로 나눴습니다. 실제 네이버 화면에 번호를 붙여, 누르는 곳부터 하나씩 따라 합니다. 홈판 인기 글 1,090편을 재 본 결과와, 제 블로그 · 가족 · 회원분들의 실제 기록으로 썼습니다.',
        base:'/ebooks/homefeed-pro-2027',
        meta:'리더남 지음　·　8화 291쪽　·　지시문과 채우는 쪽 포함',
        chapters:[
            homeChapter(1,'한 달 5만 원부터 시작합시다',38),
            homeChapter(2,'같은 소식인데 왜 저 글만 뜰까요?',39),
            homeChapter(3,'누르고 싶은 제목은 이름부터 말하지 않습니다',35),
            homeChapter(4,'들어온 사람을 붙잡는 건 첫 세 줄, 쉰 글자입니다',39),
            homeChapter(5,'뜬 글의 첫 사진에는 글자가 거의 없었습니다',34),
            homeChapter(6,'조용하던 글이 열이레째 날에 2,680번 읽혔습니다',35),
            homeChapter(7,'한 번 오른 블로그는 또 오른 비율이 열세 배였습니다',36),
            homeChapter(8,'소식 한 줄이 글 한 편이 될 때까지 옆에서 봅니다',35),
        ],
        extras:[
            {file:'home-prompts',label:'지시문 13개와 문구 8개',note:'붙여 넣기용',download:'홈판_붙여넣는글_모음.txt',mime:TEXT},
            {file:'home-sheets',label:'채우는 쪽 34장',note:'인쇄용',download:'홈판_채우는쪽_인쇄용.pdf',mime:PDF},
        ],
    },
    {
        id:'ebookai',
        kind:'AI 브리핑 완성편',
        title:['네이버가 답을 쓸 때','가져가는 글'],
        intro:'검색하면 맨 위에 먼저 나오는 네이버 AI의 답. 그 답에 실린 블로그 글 1,240편을 뜯어 보고, 질문 고르기부터 글 뼈대, 고치는 날까지 실제 화면을 보며 하나씩 따라 합니다. 지금 문이 열린 질문 99개도 들어 있습니다.',
        base:'/ebooks/ai-briefing-2027',
        meta:'리더남 지음　·　96쪽　·　질문 모음과 지시문 포함',
        chapters:[
            {file:'ai',label:'AI 브리핑 완성편 전체',note:'96쪽',download:'AI브리핑_완성편_2027년판.pdf',mime:PDF},
        ],
        extras:[
            {file:'ai-questions',label:'AI가 답한 질문 모음',note:'엑셀',download:'AI가_답한_질문_모음.xlsx',mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'},
            {file:'ai-prompts',label:'지시문 여섯 개',note:'붙여 넣기용',download:'AI브리핑_지시문_여섯개.txt',mime:TEXT},
        ],
    },
];
