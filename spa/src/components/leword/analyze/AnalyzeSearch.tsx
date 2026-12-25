interface Props { value: string; busy: boolean; onChange: (value: string) => void; onSubmit: () => void }

/** The one thing to do on this tab. */
export default function AnalyzeSearch({ value, busy, onChange, onSubmit }: Props) {
    return (
        <form className="an-search" onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>
            <input type="search" value={value} onChange={(event) => onChange(event.target.value)} placeholder="글로 쓰려는 말을 넣어 보세요" aria-label="분석할 키워드" enterKeyHint="search" />
            <button type="submit" disabled={busy || !value.trim()}>{busy ? '재는 중…' : '재 보기'}</button>
        </form>
    );
}
