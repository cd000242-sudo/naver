import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {React,createLoader} from './helpers/load-ts.mjs';

const load=createLoader();
const {flowPrompt,studioScenes}=load('../../src/lib/flowGuide.ts');
const {studioTools}=load('../../src/lib/studioTour.ts');
const {StudioTour}=load('../../src/components/products/StudioTour.tsx');

test('제작 스튜디오의 열두 메뉴마다 별도 장면 예시를 제공하고 확대 기능과 분리한다',()=>{
    const examples=studioTools.map(tool=>studioScenes[tool.id]);
    assert.equal(new Set(examples).size,12);
    assert.ok(examples.every(example=>example.length>20));
    const html=renderToStaticMarkup(React.createElement(StudioTour));
    assert.ok(html.includes('Google Flow로 영상 만들기'));
    assert.ok(html.indexOf('Google Flow로 영상 만들기')<html.indexOf('role="tablist"'));
    assert.equal((html.match(/<dialog\b/g)??[]).length,1);
    assert.match(html,/스튜디오 화면 확대 보기/);
});

test('두 화면 비율과 세 길이 조합에서 선택한 장면과 동작 지시를 함께 복사한다',()=>{
    for(const ratio of ['9:16','16:9'])for(const duration of [4,6,8]){
        const script=flowPrompt('  손끝에 앉은 나비가 날개를 펼친다.  ',ratio,duration);
        assert.ok(script.includes(ratio)&&script.includes(duration+'초'));
        assert.match(script,/손끝에 앉은 나비가 날개를 펼친다\./);
        assert.match(script,/카메라/);
        assert.doesNotMatch(script,/https?:|크레딧/);
    }
    assert.equal(flowPrompt(' \n ','16:9',4),'');
});

// Exercise the component's own callbacks. No clipboard, network or Google account is used.
function view(t,writeText,seed){
    const slots=[];
    let cursor=0;
    const {FlowGuide}=createLoader({
        ...React,
        useId:()=>':test:',
        useRef:current=>slots[cursor++]??={current},
        useState(initial){
            const i=cursor++;
            if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;
            return [slots[i],value=>{slots[i]=typeof value==='function'?value(slots[i]):value;}];
        },
    })('../../src/components/products/FlowGuide.tsx');
    const oldDoc=Object.getOwnPropertyDescriptor(globalThis,'document');
    const oldNav=Object.getOwnPropertyDescriptor(globalThis,'navigator');
    const restore=(name,descriptor)=>{
        if(descriptor)Object.defineProperty(globalThis,name,descriptor);
        else Reflect.deleteProperty(globalThis,name);
    };
    t.after(()=>{restore('document',oldDoc);restore('navigator',oldNav);});
    Object.defineProperty(globalThis,'document',{configurable:true,value:{body:{nodeType:1}}});
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{clipboard:{writeText}}});
    const walk=node=>Array.isArray(node)?node.flatMap(walk):node?.props?[node,...walk(node.props.children)]:walkPortal(node);
    const walkPortal=node=>node?.containerInfo?walk(node.children):[];
    return ()=>{
        cursor=0;
        const root=FlowGuide({seed});
        const nodes=walk(root);
        const dialog=nodes.find(n=>n.type==='dialog');
        const button=s=>nodes.find(n=>n.type==='button'&&[n.props['aria-label'],n.props.children].includes(s));
        const field=nodes.find(n=>n.type==='textarea'&&!n.props.readOnly);
        const fallback=nodes.find(n=>n.type==='textarea'&&n.props.readOnly);
        return {dialog,button,field,fallback,html:renderToStaticMarkup(dialog)};
    };
}

test('장면 편집과 선택, 수동 복사와 생성 페이지 이동을 분리하고 무료 조건을 안내한다',async t=>{
    const written=[];
    const render=view(t,async s=>written.push(s),'퇴근길 버스가 정류장에 들어선다.');
    const initial=render();
    let open=false;
    initial.dialog.ref.current={showModal(){open=true;},close(){open=false;}};
    initial.button('Google Flow로 영상 만들기').props.onClick();
    assert.equal(open,true);
    assert.match(initial.field.props.value,/퇴근길/);
    assert.match(initial.html,/https:\/\/flow\.google\.com\//);
    assert.match(initial.html,/Veo 3\.1 Lite/);
    for(const text of ['720p','50크레딧','10크레딧','5회','워터마크','잔액','혼잡'])assert.ok(initial.html.includes(text),text);
    initial.field.props.onChange({currentTarget:{value:'하얀 꽃이 핀다.'}});
    render().button('가로 16:9').props.onClick();
    render().button('8초').props.onClick();
    await render().button('프롬프트 복사').props.onClick();
    assert.deepEqual(written,[flowPrompt('하얀 꽃이 핀다.','16:9',8)]);
    assert.match(render().html,/복사했/);
    render().button('닫기').props.onClick();
    assert.equal(open,false);
    render().dialog.props.onClose();
    assert.doesNotMatch(render().html,/복사했/);
});

test('복사가 거절되어도 직접 선택 가능하고, 빈 장면은 복사하지 않는다',async t=>{
    const render=view(t,async()=>{throw Error('clipboard blocked');});
    const example=render().field.props.value;
    assert.ok(example.length>20);
    await render().button('프롬프트 복사').props.onClick();
    assert.equal(render().fallback.props.value,flowPrompt(example,'9:16',6));
    let selected=false;
    render().fallback.props.onFocus({currentTarget:{select(){selected=true;}}});
    assert.ok(selected);
    render().field.props.onChange({currentTarget:{value:'  '}});
    assert.ok(render().button('프롬프트 복사').props.disabled);
    assert.equal(render().fallback,undefined);
});

test('복사 중에 장면이 바뀌면 이전 문안의 완료 메시지를 지운다',async t=>{
    let finish;
    const render=view(t,()=>new Promise(resolve=>{finish=resolve;}));
    const copying=render().button('프롬프트 복사').props.onClick();
    assert.ok(render().button('프롬프트 복사').props.disabled);
    await render().button('프롬프트 복사').props.onClick();
    render().field.props.onChange({currentTarget:{value:'시계의 초침이 움직인다.'}});
    finish();
    await copying;
    assert.doesNotMatch(render().html,/복사했습니다/);
    assert.equal(render().fallback,undefined);
});
