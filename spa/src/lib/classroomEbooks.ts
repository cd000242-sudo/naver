// Free books shown in the classroom "전자책" tab, in the order a beginner should read them.
export type Ebook={
    id:string;
    kind:string;
    /** Badge beside the kind; without it the book wears EDITION. */
    edition?:string;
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
    {
        id:'shopping-shorts-lim',
        kind:'쇼핑숏츠 무료 전자책',
        edition:'2026년 11월 기준',
        title:['쇼핑숏츠로','수익 만들기'],
        intro:'짧은 영상으로 물건을 소개하고 수수료를 받고 싶다면 이 책입니다. 상품 고르기, 휴대폰으로 찍는 6컷, 첫 문구 30개, 광고 표시하는 법을 유튜브 · 인스타그램 · 틱톡 · 네이버 클립으로 나눠 따라 합니다. 90일 실행표도 들어 있습니다.',
        base:'/ebooks/shopping-shorts-lim',
        download:'리더스프로_임성화(부방장)_강사_쇼핑숏츠_전자책.pdf',
        meta:'리더스프로 임성화(부방장) 강사　·　75쪽　·　PDF\u00a06.5\u00a0MB',
        extras:[],
    },
    {
        id:'instagram-affiliate-lim',
        kind:'인스타그램 무료 전자책',
        edition:'2026년 11월 기준',
        title:['인스타그램 · 페이스북으로','제휴 수익 만들기'],
        intro:'인스타그램을 처음 만드는 분도 화면을 보고 그대로 누르면 됩니다. 새 계정 만들기부터 소개글, 제휴 링크 거는 자리, 꼭 넣어야 하는 광고 문구, 계정이 잠기지 않는 첫 7일까지 실제 화면으로 보여 드립니다. 30일 실행표와 AI 프롬프트 5가지도 있습니다.',
        base:'/ebooks/instagram-affiliate-lim',
        download:'리더스프로_임성화(부방장)_강사_인스타그램_페이스북_제휴수익_전자책.pdf',
        meta:'리더스프로 임성화(부방장) 강사　·　80쪽　·　PDF\u00a06.3\u00a0MB',
        extras:[],
    },
];
