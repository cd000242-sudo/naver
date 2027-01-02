import { bestPlan } from '../../../lib/bestPlan';
import type { BestRow } from '../../../lib/todayBest.mjs';
import { WritingPlanView } from '../WritingPlanView';

export default function BestPlanPanel({ row, topic }: { row: BestRow; topic: string }) {
    return <WritingPlanView key={row.keyword} keyword={row.keyword} plan={bestPlan(row,topic)} />;
}
