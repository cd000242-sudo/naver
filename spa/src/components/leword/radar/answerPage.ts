import type { Place } from '../../../lib/radarPlaces';

/** On Knowledge iN the answer box can be opened straight away. */
export const openAnswerPage = (place: Pick<Place, 'source' | 'link'>) => (place.source === 'kin' ? `${place.link}${place.link.includes('?') ? '&' : '?'}answerWrite=Y#smartEditorArea` : place.link);
