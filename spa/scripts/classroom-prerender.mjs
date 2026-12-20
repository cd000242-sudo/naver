const escapeText = (text) => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** The same public course catalog drives the page and its pre-rendered list of lessons. */
export function classroomPrerender(courses) {
  const sections = courses.map((course) => {
    const lessons = course.lessons.map(({ id, title }, index) =>
      `<li><a href="/classroom?lesson=${encodeURIComponent(id)}">${index + 1}화 · ${escapeText(title)}</a></li>`
    );
    const progress = course.planned > lessons.length
      ? `<p>총 ${Number(course.planned)}화 예정 · 현재 ${lessons.length}화 공개</p>` : '';
    return [
      `<section><h2><a href="/classroom?course=${encodeURIComponent(course.id)}">${escapeText(course.title)}</a></h2>`,
      progress, '<ol>', ...lessons, '</ol></section>',
    ].join('');
  });
  return [
    '<main><h1>강의실</h1>',
    '<p>리더남의 무료 강의입니다. 배우고 싶은 과정에서 회차를 선택하세요.</p>',
    ...sections,
    '<nav aria-label="강의실 자료"><a href="/classroom?tab=paid">유료 강의</a> · <a href="/classroom?tab=ebooks">전자책</a></nav>',
    '</main>',
  ].join('');
}
