import type { IssueSourceAdapter, HeadingQuerySet, IssueCandidateImage } from './types.js';

export interface SourceStep {
  adapter: IssueSourceAdapter;
  /** Picks the query variant this step should use (empty string → skip). */
  pickQuery: (qs: HeadingQuerySet) => string;
  maxImages: number;
}

/** Group independent requests, but return the original priority order. Each
 * lane is serial, including all browser sessions and login prompts. */
export async function orderedLanes<T, R>(
  steps: readonly T[], lane: (step:T) => string, run: (step:T) => Promise<R[]>,
): Promise<R[]> {
  const groups = new Map<string, {index:number; step:T}[]>();
  steps.forEach((step,index)=>{
    const key = lane(step);
    groups.set(key,[...(groups.get(key) || []),{index,step}]);
  });
  const results = new Map<number,R[]>();
  await Promise.all([...groups.values()].map(async entries=>{
    for(const {index,step} of entries) results.set(index,await run(step));
  }));
  return steps.flatMap((_,index)=>results.get(index) || []);
}

type Pending<T> = { index:number; result: Promise<{data:T}|{error:unknown}> };

/** Only prepares candidate URLs. No inspection quota, ranking or placement
 * is committed speculatively. Join outstanding work before closing the browser. */
export function createLookahead<T>(load:(index:number)=>Promise<T>,signal?:AbortSignal) {
  let pending:Pending<T>|undefined;
  let closed=false;
  return {
    start(index:number) {
      if(closed || signal?.aborted || pending) return;
      pending={ index,result:load(index).then(data=>({data}),error=>({error})) };
    },
    async take(index:number):Promise<T> {
      const saved=pending;
      if(!saved) return load(index);
      pending=undefined;
      const result=await saved.result;
      if('error' in result) throw result.error;
      return saved.index===index ? result.data : load(index);
    },
    async close() {
      closed=true;
      if(pending) await pending.result;
      pending=undefined;
    },
  };
}

function pause(minMs: number, maxMs: number): Promise<void> {
  return new Promise((r) => setTimeout(r, minMs + Math.random() * (maxMs - minMs)));
}

export async function runTier(
  tier: SourceStep[],
  qs: HeadingQuerySet,
  seenQueries: Set<string>, signal?: AbortSignal, overlap?:readonly SourceStep[],
): Promise<IssueCandidateImage[]> {
  const requests = tier.flatMap(step => {
    const query = (step.pickQuery(qs) || '').trim();
    if (!query || signal?.aborted) return [];
    // The same adapter+query pair never runs twice per heading.
    const key = `${step.adapter.name}::${query}`;
    if (seenQueries.has(key)) return [];
    seenQueries.add(key);
    return [{step,query}];
  });
  // Keep API ordering and spacing for the same service. Browser captures and
  // their login prompts must never overlap each other.
  return orderedLanes(requests, ({step}) => {
    if (!overlap) return 'serial';
    if (overlap.includes(step)) return step.adapter.name === 'duckduckgo' ? 'ddg'
      : step.adapter.name === 'youtube' ? 'browser' : 'naver';
    return 'browser';
  }, async ({step,query}) => {
    if (signal?.aborted) return [];
    try {
      return await step.adapter.search(query, step.maxImages, { heading: qs.heading });
    } catch (error) {
      // Adapters guarantee [] on failure, but a belt-and-braces catch keeps
      // one misbehaving source from killing the whole heading.
      console.warn(`[IssueHarness] ${step.adapter.name} 예외: ${(error as Error).message}`);
      return [];
    } finally {
      if (!signal?.aborted) await pause(250, 700);
    }
  });
}
