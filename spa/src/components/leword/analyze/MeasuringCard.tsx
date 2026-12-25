import TitlesPhone from './TitlesPhone';

/** The same field while the figures are on their way, so the page does not jump when they arrive. */
export default function MeasuringCard({ keyword, titles }: { keyword: string; titles?: string[] }) {
    return (
        <div className="nw-card an-card" role="status">
            <div className="nw-card-copy">
                <h2>{keyword}</h2>
                <p className="an-verdict">네이버에 물어보는 중입니다.</p>
                <p className="nw-proof">한 달 검색량, 쌓인 글, 첫 화면 글 10개를 차례로 잽니다. 보통 몇 초 걸립니다.</p>
            </div>
            <TitlesPhone keyword={keyword} titles={titles} busy />
        </div>
    );
}
