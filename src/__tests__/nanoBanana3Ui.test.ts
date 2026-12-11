import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(file, 'utf8');

describe('Nano Banana 3 UI compatibility and pricing', () => {
  it('keeps stored provider and slot keys while showing the current model', () => {
    const html = read('public/index.html');
    expect(html).toMatch(/value="nano-banana-2"[^>]*>나노바나나3<\/option>/);
    expect(html).toMatch(/value="gemini-3-1-flash" selected>[^<]*나노바나나3/);
    expect(html).toContain('gemini-nano-banana-3');
    expect(html).toContain('입력·사고 토큰 비용 별도');
  });
  it('updates per-image output estimates without implying a free API tier', () => {
    const labels = read('src/renderer/utils/imageCostUtils.ts');
    expect(labels).toContain("if (p === 'nano-banana-2') return '나노바나나3 (1K 출력 약 ₩46/장, 입력·사고 비용 별도)'");
    const studio = read('src/renderer/modules/imageGenStudioCore.ts');
    expect(studio).toMatch(/value: 'nano-banana-2', label: '[^']*나노바나나3[^']*', costKrw: 46/);
    expect(read('public/index.html')).toContain('API 무료 티어 없음');
  });
});
