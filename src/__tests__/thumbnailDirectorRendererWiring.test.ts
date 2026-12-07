// SPEC-NAVER-IMAGE-2026 — the renderer keeps the director's flags on the image tab thumbnail slot.
// The image tab's per-heading function keeps only the URL of a result, so without this chain a number
// card would get a second title overlay at publish and a real-photo composite would be AI-marked.
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';

const read = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf-8');

describe('renderer wiring for the thumbnail director', () => {
  const wrapper = read('renderer/modules/costAndAutoGen.ts');
  const imageTab = read('renderer/modules/headingImageGen.ts');

  it('the wrapper records the returned flags at the single IPC point', () => {
    expect(wrapper).toMatch(/const ipcResult = await Promise\.race\(\[\s*window\.api\.generateImages\(options\)/);
    expect(wrapper).toMatch(/rememberThumbDirectorMeta\(options, ipcResult\);\s*return ipcResult;/);
  });

  it('baked text and real photos are only offered on the image tab slot of the bound article', () => {
    expect(wrapper).toMatch(/const imageTabSlot = canUseStructuredContext && String\(items\[0\]\?\.heading \|\| ''\)\.trim\(\) === THUMB_DIRECTOR_SLOT;/);
    expect(wrapper).toMatch(/allowBakedText: imageTabSlot/);
    expect(wrapper).toMatch(/realImages: offerPlacedPhotos \? readThumbDirectorRealImages\(\) : \[\]/);
  });

  // [2026-12-05 owner] "썸네일 재생성하니까 … 수집한 이미지를 가지고 생성하네?" — log of that day: two presses of [재생성]
  //   with the OpenAI engine both returned the same collected photo of another heading in 0.5 s; the engine never ran.
  it('[재생성] on the thumbnail lets the picked engine draw: photos of other slots are not offered', () => {
    expect(wrapper).toMatch(/const offerPlacedPhotos = imageTabSlot && options\?\.regenerate !== true;/);
    expect(wrapper).not.toMatch(/realImages: imageTabSlot \?/);
  });

  it('the manual thumbnail editors never opt in (their own background prompt stays)', () => {
    expect(wrapper).toMatch(/THUMB_DIRECTOR_TOOL_HEADINGS = new Set\(\['thumbnail-bg', '썸네일 배경'\]\)/);
    expect(wrapper).toMatch(/options\?\.styleHint === 'background'\) return false;/);
    expect(wrapper).toMatch(/!isThumbDirectorItem\(items\[0\], options\)\) return options\.thumbnailDirector;/);
    // the two call sites the rule exists for
    expect(read('renderer/modules/thumbnailGenerator.ts')).toMatch(/heading: 'thumbnail-bg'/);
    expect(read('renderer/modules/thumbnailPreview.ts')).toMatch(/heading: '썸네일 배경'/);
  });

  it("a regeneration or a saved manual prompt keeps the user's prompt (keepPrompt)", () => {
    expect(wrapper).toMatch(/if \(options\?\.regenerate === true\) return true;/);
    expect(wrapper).toMatch(/getManualEnglishPromptOverrideForHeading\(heading\)/);
    expect(wrapper).toMatch(/\{ keepPrompt: true \}/);
  });

  it('the main multi-account thumbnail opts in explicitly', () => {
    expect(read('main.ts')).toMatch(/thumbnailDirector: \{\}, \/\/ opt-in: this is the article thumbnail/);
  });

  it('real photos are only sent while the thumbnail slot is empty', () => {
    expect(wrapper).toMatch(/if \(Array\.isArray\(current\) && current\.length > 0\) return \[\];/);
  });

  it('image tab text mode: checked → include, anything else → exclude (an unticked box is never AUTO, owner 2026-11-27)', () => {
    expect(wrapper).toMatch(/\.\.\.\(imageTabSlot \? \{ textMode: readThumbDirectorTextMode\(\) \} : \{\}\)/);
    const reader = wrapper.slice(wrapper.indexOf('function readThumbDirectorTextMode'), wrapper.indexOf('function buildThumbDirectorRequest'));
    expect(reader).toMatch(/if \(raw === 'true'\) return 'include';/);
    expect(reader).toMatch(/return 'exclude';/);
    expect(reader).not.toMatch(/'auto'/);
  });

  it('the director notice reaches the image tab log', () => {
    expect(wrapper).toMatch(/if \(image\.directorNotice\) \{[\s\S]{0,120}appendLog\(`💡 \$\{String\(image\.directorNotice\)\}`, 'images-log-output'\)/);
  });

  it('removed high-quality toggle cannot leave hidden multi-generation enabled', () => {
    const html = read('../public/index.html');
    const tab = read('renderer/modules/imageManagementTab.ts');
    const preferences = read('runtime/imageStudioPreferences.ts');
    expect(html).not.toMatch(/id="image-thumbnail-quality-high"/);
    expect(tab).not.toContain('thumbnailQualityCheckbox');
    expect(preferences).toContain("thumbnailQualityMode: 'standard'");
  });

  it('the image tab merges the flags at its single return and carries them through normalization', () => {
    expect(imageTab).toMatch(/\.\.\.takeThumbnailDirectorMeta\(headingForImage, imageUrl\),\s*url: imageUrl,/);
    expect(imageTab).toMatch(/\.\.\.\(img\?\.disableTextOverlay === true \? \{ disableTextOverlay: true \} : \{\}\)/);
    expect(imageTab).toMatch(/\.\.\.\(img\?\.isCollected === true \? \{ isCollected: true \} : \{\}\)/);
  });

  it('the thumbnail mirror keeps a real-photo provider instead of the selected engine', () => {
    const mirror = imageTab.indexOf("heading: '🖼️ 썸네일',\r\n                isThumbnail: true,") >= 0
      ? imageTab.indexOf("heading: '🖼️ 썸네일',\r\n                isThumbnail: true,")
      : imageTab.indexOf("heading: '🖼️ 썸네일',\n                isThumbnail: true,");
    expect(mirror).toBeGreaterThan(-1);
    expect(imageTab.slice(mirror, mirror + 400)).toContain('provider: img.provider || imageSource,');
  });
});
