// src/renderer/modules/todayHomePictures.ts
// [2026-12-28 owner] "Show pictures with the home-feed topics, in a grid": puts a news photo into the picture place of every
// card on the screen. Only cards that are shown are asked for. The photo is for looking at; it never goes into a post.

interface TodayHomePicture { readonly image: string; readonly source: string }

/** Answers of this run of the app: a card that is drawn again gets its picture at once. */
const todayHomePictures = new Map<string, TodayHomePicture>();

function todayHomePutPicture(place: Element, picture: TodayHomePicture): void {
  if (place.querySelector('img')) return;
  const image = document.createElement('img');
  image.alt = '';
  image.src = picture.image;
  place.append(image);
  if (!picture.source) return;
  const source = document.createElement('span');
  source.textContent = `사진 ${picture.source}`;
  place.append(source);
}

async function todayHomeAskPicture(place: HTMLElement, id: string): Promise<void> {
  try {
    const reply = await (window as any).api?.getHomefeedPicture?.(id);
    if (!reply || typeof reply.image !== 'string' || !reply.image.startsWith('data:image/jpeg;base64,')) return;
    const picture: TodayHomePicture = { image: reply.image, source: String(reply.source || '') };
    todayHomePictures.set(id, picture);
    todayHomePutPicture(place, picture);
  } catch (error) {
    // The words of the topic stay in the picture's place.
    console.warn('[TodayHome] 글감 사진을 받지 못했습니다:', (error as Error)?.message);
  }
}

export function todayHomeFillPictures(list: HTMLElement): void {
  list.querySelectorAll<HTMLElement>('.today-home-photo[data-photo-of]').forEach((place) => {
    const id = place.dataset.photoOf || '';
    const known = todayHomePictures.get(id);
    if (known) todayHomePutPicture(place, known);
    else void todayHomeAskPicture(place, id);
  });
}
