/**
 * [2026-12-30 사장님] "중앙정렬로 부탁해, 지금 글쓰기가 전부 좌측정렬이야."
 * The one place that says how body paragraphs are aligned in the NAVER editor. It replaces the left alignment of
 * 2026-09-02 (which had replaced the centre alignment of 2026-05-27). Every route reads it: the button pressed when
 * the editor opens, the pasted HTML, the typing reset paragraph, the coloured subheading and the line after link
 * cards. Changing only some of them leaves a post that is centred in one part and left in another.
 * Tables, heading boxes and the table of contents carry their own alignment and do not read this.
 */
export type ParagraphAlign = 'center' | 'left';

export const PARAGRAPH_ALIGN: ParagraphAlign = 'center';

/** The name shown in the run log. */
export const PARAGRAPH_ALIGN_LABEL = '가운데 정렬';

export const PARAGRAPH_ALIGN_STYLE = `text-align:${PARAGRAPH_ALIGN}`;
