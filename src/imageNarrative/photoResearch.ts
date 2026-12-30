/** Joins the photo post to the result page of the word customers type (2026-12-30; what is asked: narrativeBuilder/photoStudy.ts). */
import { fetchPostBody } from '../analytics/serpProbe.js';
import { readSearchScreen } from '../crawler/searchScreen/searchScreenPage.js';
import { studyForPhotos, type PhotoStudy, type PhotoStudyInput } from './narrativeBuilder/photoStudy.js';

export const createPhotoResearch = (word?: string) => (input: Omit<PhotoStudyInput, 'word'>): Promise<PhotoStudy | null> =>
  studyForPhotos({ ...input, word }, { readScreen: (keyword) => readSearchScreen(keyword), readBody: (url) => fetchPostBody(url) });
