/** Age in days -> what a person says. Its own file: several boards need these words without the product tables. */
export function spokenAge(age) {
  if (age === null || age === undefined) return '날짜 없음';
  if (age < 1) return '오늘';
  if (age < 2) return '어제';
  if (age < 7) return `${Math.floor(age)}일 전`;
  if (age < 30) return `${Math.floor(age / 7)}주 전`;
  if (age < 365) return `${Math.floor(age / 30)}개월 전`;
  return `${Math.floor(age / 365)}년 전`;
}

/** How soon the small blog got in: a post of age 1 seen on the page got there within a day. True on any later day too. */
export const withinDays = (age) => (age < 1 ? '쓴 그날' : age < 2 ? '쓴 지 하루 만에' : `쓴 지 ${Math.floor(age)}일 안에`);
