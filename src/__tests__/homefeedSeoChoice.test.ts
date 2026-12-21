// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { readHomefeedSeoChoice } from '../renderer/modules/aiExperienceToggleGate.js';

const html = readFileSync('public/index.html', 'utf8');
const source = (name:string) => readFileSync('src/renderer/modules/' + name + '.ts','utf8');
const input = (id:string) => document.getElementById(id) as HTMLInputElement;

describe('homefeed search intent selector',()=>{
  beforeEach(()=>{
    document.body.innerHTML = '<input id="unified-content-mode" value="homefeed">' +
      html.slice(html.indexOf('<div id="content-mode-description-homefeed"'),html.indexOf('<div id="content-mode-description-mate"'));
  });
  it('is opt-in and keeps the standard mode selectable',()=>{
    expect(input('homefeed-style-default').checked).toBe(true);
    expect(readHomefeedSeoChoice('homefeed')).toBe(false);
    input('homefeed-style-seo').click();
    expect(readHomefeedSeoChoice('homefeed')).toBe(true);
    input('homefeed-style-default').click();
    expect(readHomefeedSeoChoice('homefeed')).toBe(false);
  });
  it('does not reuse the hidden preference outside homefeed or in a queued post',()=>{
    input('homefeed-style-seo').click();
    expect(readHomefeedSeoChoice('seo')).toBe(false);
    expect(readHomefeedSeoChoice('homefeed',true)).toBe(false);
    input('unified-content-mode').value='affiliate';
    expect(readHomefeedSeoChoice('homefeed')).toBe(false);
    document.body.innerHTML='';
    expect(readHomefeedSeoChoice('homefeed')).toBe(false);
  });
  it('shares the memo and observation controls between URL and keyword tabs',()=>{
    const shared=html.slice(html.indexOf('<div id="extra-request-block"'),html.indexOf('<span id="extra-request-home"'));
    expect(shared).toContain('id="unified-personal-experience"');
    expect(shared).toContain('id="ai-experience-generation"');
    expect(shared).toContain('id="unified-extra-request"');
    expect(html.match(/id="unified-personal-experience"/g)).toHaveLength(1);
    expect(source('tailUIUtils')).toContain('placeExtraRequestBlock(tab)');
  });
  it('routes one homefeed flag through keyword, URL and ordinary full-auto requests',()=>{
    expect(source('contentGeneration').match(/homefeedSeo: readHomefeedSeoChoice\(contentMode,/g)).toHaveLength(2);
    expect(source('fullAutoFlow')).toContain('homefeedSeo: readHomefeedSeoChoice(formData.contentMode,');
  });
});
