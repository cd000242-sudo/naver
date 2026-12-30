/** Which ending the passes after the draft hold the article to: the person's choice, else the voice the article already has (2026-12-30). */
import { endingToKeep, type SentenceEnding } from '../sentenceEnding.js';
import { buildArticleModel, renderVisibleArticle } from '../../quality/critique/sectionModel.js';

interface EndingSource { readonly sentenceEnding?: unknown; readonly toneStyle?: unknown; readonly categoryHint?: unknown }

export function keptEnding(source: EndingSource, content: Parameters<typeof buildArticleModel>[0]): SentenceEnding {
  const model = buildArticleModel(content);
  const article = renderVisibleArticle({ ...model, sections: model.sections.filter((section) => section.kind !== 'cta'), hashtags: [] });
  return endingToKeep({ chosen: source.sentenceEnding, article, toneStyle: source.toneStyle, category: source.categoryHint });
}
