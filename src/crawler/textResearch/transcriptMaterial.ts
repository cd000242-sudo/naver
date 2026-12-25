// Adds transcript documents to the article bundle, continuing its "[자료 N — title]" numbering.
import { makeSourceId, type SourceDocument } from '../../content/sourceDocument.js';

export interface MaterialBundle {
  text: string;
  count: number;
  urls: string[];
  documents: SourceDocument[];
}

const HEADER = '=== 사실 자료 (수치·조건·절차는 이 범위에서만 사용) ===\n'
  + "※ '[자료 N]' 번호표는 내부 표기다 — 본문에 옮겨 적지 마라.";

export function transcriptBlock(document: SourceDocument, number: number): string {
  return `[자료 ${number} — ${document.title}]\n${document.body}`;
}

export function appendTranscripts(bundle: MaterialBundle, transcripts: readonly SourceDocument[]): MaterialBundle {
  if (transcripts.length === 0) return bundle;
  const blocks = transcripts.map((d, i) => transcriptBlock(d, bundle.count + i + 1)).join('\n\n');
  return {
    text: `${bundle.text || HEADER}\n\n${blocks}`,
    count: bundle.count + transcripts.length,
    urls: [...bundle.urls, ...transcripts.map((d) => d.url)],
    documents: [
      ...bundle.documents,
      ...transcripts.map((d, i) => ({ ...d, id: makeSourceId(bundle.documents.length + i + 1) })),
    ],
  };
}
