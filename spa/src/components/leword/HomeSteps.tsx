import { homeSteps, titleNote, type WritingInput } from '../../lib/homeWriting';
import './HomeSteps.css';

/** The home-feed guide on screen: what to do for this post, in writing order. The pasted instruction says the same at length. */
export function HomeSteps({ input }: { input: WritingInput }) {
    const steps = homeSteps(input);
    return <section className="hs" aria-label="홈판 글쓰기 순서">
        <h4>이 순서대로 쓰세요</h4>
        <ol>
            <li><b>제목</b><div>
                {input.written
                    ? <><p>{titleNote(input.title)}</p><small>제목이 약속한 답은 본문에서 꼭 주세요. 원문에 없는 말이 있으면 그 부분만 고칩니다.</small></>
                    : <><p>작성 지시문을 붙여 넣으면 AI가 이 소재로 제목 다섯 개를 만들어 하나를 고릅니다.</p><small>가장 센 말을 앞 10자 안에 놓고, 결론 하나는 본문을 위해 남겨 둡니다.</small></>}
            </div></li>
            {steps.map((step) => <li key={step.label}><b>{step.label}</b><div>
                <p>{step.text}</p>
                {step.list && step.list.length > 0 && <ul>{step.list.map((line) => <li key={line}>{line}</li>)}</ul>}
                {step.note && <small>{step.note}</small>}
            </div></li>)}
        </ol>
    </section>;
}
