import assert from 'node:assert/strict';
import test from 'node:test';
import { createLoader } from './helpers/load-ts.mjs';

const { sampleDate, searchSamples } = createLoader()('../../src/lib/needsSearchSamples.ts');
const trades = [
    'software', 'blogtool', 'development', 'automation', 'restaurant', 'cafe', 'catering',
    'hair', 'beauty', 'pet', 'stay', 'photo', 'flower', 'online', 'marketing', 'factory',
    'estate', 'repair', 'class', 'laundry',
];
const normalize = (word) => word.toLowerCase().replace(/\s/g, '');

test('자동완성은 업종별로 조회일과 원래 검색어를 남기며 비어 있는 업종은 허용한다', () => {
    assert.match(sampleDate, /^\d{4}-\d{2}-\d{2}$/);
    assert.deepEqual(Object.keys(searchSamples).sort(), [...trades].sort());
    const seen = new Set();
    for (const groups of Object.values(searchSamples)) {
        assert.ok(Array.isArray(groups) && groups.length <= 2);
        for (const { seed, words } of groups) {
            assert.ok(seed && seed.trim() === seed);
            assert.ok(words.length >= 2 && words.length <= 5, seed);
            for (const word of words) {
                assert.ok(word.trim() === word && normalize(word).includes(normalize(seed)), word);
                assert.ok(!seen.has(normalize(word)), word);
                assert.doesNotMatch(word, /[<>\n\r]|https?:/i);
                seen.add(normalize(word));
            }
        }
    }
});

test('소프트웨어·블로그 도구·맞춤 개발·업무 자동화의 검색 예시를 구분한다', () => {
    for (const [trade, signal] of Object.entries({
        software: /구독|라이선스|소프트웨어|무료체험/,
        blogtool: /블로그/,
        development: /개발|제작/,
        automation: /자동화/,
    })) {
        assert.ok(searchSamples[trade].some(({ words }) => words.some((word) => signal.test(word))), trade);
    }
});
