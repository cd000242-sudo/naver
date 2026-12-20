import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {createLoader,React} from './helpers/load-ts.mjs';

const load=createLoader();
const {soloBoard,soloText}=load('../../src/lib/soloBoard.ts');
const {SoloPane}=load('../../src/components/leword/SoloPane.tsx');
const now=Date.parse('2026-12-19T01:00:00Z');
const base=soloBoard(null,null,null,now);
const story=base.ideas.find(s=>s.id==='zero');
const shot=story.shots[0];
const vision={
    source:shot.url,src:shot.image,checked:true,
    headline:'나는 솔로 35기, 흰 티셔츠에 남은 주황색 손도장은 누구의 선택일까?',
    detail:'흰색 티셔츠 앞에 주황색 손도장이 뚜렷하게 보입니다.',
    opening:'흰 티 위에 주황색 손도장이 먼저 눈에 들어옵니다.',
};
const boardFor=entry=>soloBoard(null,{vision:[entry]},null,now);
const html=board=>renderToStaticMarkup(React.createElement(SoloPane,{board}));

test('공식 사진이 여러 카드에 등장해도 사진 제목은 한 번만 추천하고 기존 제목과 영상도 유지한다',()=>{
    const board=boardFor(vision);
    const [picked]=board.ideas.filter(s=>s.title===vision.headline);
    assert.equal(picked?.id,story.id);
    assert.equal(board.ideas.filter(s=>s.title===vision.headline).length,1);
    const text=soloText(board,picked);
    for(const value of [vision.headline,vision.detail,vision.opening,vision.source,vision.src,'284회','35기','00:27','본방','사생활'])assert.ok(text.includes(value),value);
    assert.ok(soloText(board,picked,true).includes('선택한 홈판 제목　'+story.hook.alternative));
    assert.ok(soloText(board,picked,'scene').includes('선택한 홈판 제목　'+story.title));
    const ui=html({...board,ideas:[picked]});
    for(const value of [vision.headline,vision.detail,vision.opening,'AI 사진 분석',story.title,story.hook.alternative,'제목만 복사','작성 지시문 복사'])assert.ok(ui.includes(value),value);
    assert.equal(soloBoard(null,null,null,now).ideas.find(i=>i.id===story.id).title,story.title);
});
test('사진과 게시물 쌍이 다르거나 검토하지 않은 정보, 다른 기수·회차·예고는 채택하지 않는다',()=>{
    for(const override of [
        {source:vision.source+'0'},{src:vision.src.replace('.jpg','9.jpg')},{checked:false},
        {headline:vision.headline.replace('35기','36기')},{detail:'285회에서 볼 수 있는 주황색 손도장입니다.'},
        {opening:'다음 주 예고에서 볼 장면을 미리 봅니다.'},
    ]){
        const result=boardFor({...vision,...override});
        assert.deepEqual(result.ideas.map(x=>x.title),base.ideas.map(x=>x.title));
    }
    assert.equal(soloBoard(null,{vision:[vision]},null,now+11*86400000).ideas.length,0);
});
test('새 회차에서는 사진만으로 본방의 전후 관계를 가정하거나 예전 영상 시각을 붙이지 않는다',()=>{
    const clip={title:'영수와 영식의 저녁 대화',url:'https://programs.sbs.co.kr/plus/iamsolo/clip/69611/22000641999',image:'https://img2.sbs.co.kr/img/seditor/VD/2026/12/23/u2340000000000-1280-0.jpg'};
    const next={version:1,day:'2026-12-23',checkedAt:'2026-12-23T15:30:00Z',season:35,episode:285,clips:[clip,{...clip,title:'영자와 옥순의 대화',url:clip.url.replace('999','998')}]};
    const current={...vision,source:clip.url,src:clip.image,headline:'나는 솔로 35기, 저녁 대화에서 두 사람 사이 탁자에 놓인 물건은?',detail:'두 사람이 앉은 탁자 가운데 물병이 있습니다.',opening:'두 사람 사이에 놓인 탁자 위 물병이 눈에 들어와요.'};
    const board=soloBoard(next,{vision:[vision,current]},null,Date.parse('2026-12-24T01:00:00Z'));
    const [picked]=board.ideas;
    assert.equal(picked.title,current.headline);
    assert.equal(picked.hook,undefined);
    const text=soloText(board,picked);
    assert.match(text,/장면 확인용/);
    assert.doesNotMatch(text,/284회|00:27|주황색/);
    assert.ok(text.includes(current.detail));
    const ui=html(board);
    for(const value of ['장면 확인용 지시문 복사','제목만 복사',current.opening])assert.ok(ui.includes(value));
});
