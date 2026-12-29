// Free books shown in the classroom "전자책" tab, in the order a beginner should read them.
export type Ebook={
    id:string;
    kind:string;
    title:[string,string];
    intro:string;
    /** Public file address without extension; the cover uses the same name with .jpg. */
    base:string;
    download:string;
    meta:string;
    extras:{href:string;download:string;label:string}[];
};
export const EDITION='2027년판';
export const ebooks:Ebook[]=[
    {
        id:'naver-blog-starter',
        kind:'네이버 블로그 무료 입문서',
        title:['블로그, 첫 글부터','첫 신청까지'],
        intro:'블로그가 처음이라면 이 책부터 보세요. 주제를 정하고, 검색량을 보고 쓸 말을 고르고, 사진을 찍어 한 편을 올린 뒤 애드포스트를 신청하는 데까지 따라 합니다. 2027년 쉬는 날마다 글을 언제 올리면 되는지도 날짜로 적어 두었습니다.',
        base:'/ebooks/naver-blog-starter-2027',
        download:'네이버블로그_무료입문서_2027년판.pdf',
        meta:'리더남 지음　·　56쪽　·　PDF 2.9 MB',
        extras:[
            {href:'/ebooks/naver-blog-starter-2027-prompt.txt',download:'글_지시문.txt',label:'글 지시문 (붙여 넣기용)'},
            {href:'/ebooks/naver-blog-starter-2027-worksheets.pdf',download:'채우는쪽_인쇄용.pdf',label:'채우는 쪽 6장 (인쇄용)'},
        ],
    },
    {
        id:'homefeed-starter',
        kind:'홈판 무료입문편',
        title:['네이버 홈판,','내 글이 뜨는 길'],
        intro:'글이 어느 정도 쌓였고 홈판이 궁금하다면 이 책입니다. 대표 사진을 고르고 제목과 첫 문단을 쓴 뒤, 발행 7일 후 통계에서 다음 글감을 찾아보세요. 2027년에 글을 올리기 전 확인할 것 한 쪽을 새로 넣었습니다.',
        // The address keeps its first name so links shared before the 2027 edition still open the latest book.
        base:'/ebooks/homefeed-starter-revised',
        download:'홈판_무료입문편_2027년판.pdf',
        meta:'리더남 지음　·　41쪽　·　PDF 4.6 MB',
        extras:[],
    },
];
