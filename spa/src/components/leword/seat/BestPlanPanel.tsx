import { bestPlan } from '../../../lib/bestPlan';
import type { BestRow } from '../../../lib/todayBest.mjs';
import { PromptActions } from '../ReaderQuestions';

/** The writing plan of one word, opened under its row. */
export default function BestPlanPanel({ row, topic }: { row: BestRow; topic: string }) {
    const plan = bestPlan(row, topic);
    return (
        <section className="rq-plan tb-plan" aria-label={`${row.keyword} 글 방향`}>
            <h4>{row.keyword} {plan.reader && <span>· {plan.reader}</span>}</h4>
            <dl>
                <dt>첫 문단에서 답할 것</dt><dd>{plan.question}</dd>
                {plan.next.length > 0 && <><dt>이어서 다룰 말</dt><dd>{plan.next.join(' → ')}</dd></>}
                {plan.check && <><dt>원문 확인</dt><dd>{plan.check}</dd></>}
                {plan.revisit && <><dt>글 끝에 남길 것</dt><dd>{plan.revisit}</dd></>}
            </dl>
            <PromptActions prompt={plan.prompt} keyword={row.keyword} />
        </section>
    );
}
