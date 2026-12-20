import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createLoader} from './helpers/load-ts.mjs';
const {earlyDebates,debateText}=createLoader()('../../src/lib/earlyDebates.ts');
const now=Date.parse('2026-12-20T00:25:00Z');
const row=(n,title,minutes=20,oid=n)=>({url:'https://n.news.naver.com/mnews/article/'+String(oid).padStart(3,'0')+'/'+String(n).padStart(10,'0'),title,at:now-minutes*60000,outlet:'news'+oid+'.co.kr'});
const data=articles=>({articles,generatedAt:new Date(now).toISOString()});
const fee=[row(1,'한빛시 버스 기본요금 인상 놓고 시민 반발',13),row(2,'한빛시 버스 요금 인상 발표에 통근 비용 부담은',29)];
const sport=[row(4,'L리그 결승 오심 논란에 구단 공식 항의',17),row(5,'L리그 결승 판정 항의에 심판 설명 공개',8),row(6,'L리그 결승 오심 항의 심판 판정 사유 나와',32)];
test('의견이 엇갈릴 이유와 속도를 구분하고 초기 이슈의 양쪽 질문 및 근거를 복사한다',()=>{
 const rows=earlyDebates(data([...fee,...sport]),now);
 assert.equal(rows.length,2);
 const bus=rows.find(r=>r.topic.includes('한빛시'));
 assert.equal(bus.stage,'초기 포착');assert.match(bus.basis,/2곳/);assert.match(bus.headline,/버스/);
 assert.match(rows.find(r=>r.topic.includes('리그')).basis,/3곳/);
 for(const s of [bus.left,bus.right,bus.check,bus.opening,bus.headline,bus.photo,fee[0].url,fee[1].url,'원문'])assert.ok(debateText(bus).includes(s),s);
 assert.doesNotMatch(debateText(bus),/최초 보도|무조건|사람들 모두|누리꾼 분노/);
});
test('중복 송고, 한 매체, 한쪽 지역만 겹침, 시간 오류와 민감한 의혹 차단',()=>{
 for(const other of [{...fee[1],outlet:fee[0].outlet},row(2,fee[1].title,29,1),row(2,fee[0].title),row(2,'한빛시 지하철 기본요금 인상 논란'),row(2,'한빛시 버스 요금 인상 개인 비리 의혹'),row(2,fee[1].title,-1),{...fee[1],url:'https://n.news.naver.com.evil.com/attack'}])
  assert.equal(earlyDebates(data([fee[0],other]),now).length,0,other.title);
 assert.equal(earlyDebates(data(fee),now+7*3600000).length,0);
 assert.equal(earlyDebates({...data(fee),retained:true},now+46*60000).length,0);
 assert.equal(earlyDebates({...data(fee),retained:true},now+40*60000).length,1);
 assert.equal(earlyDebates(data([row(1,'유명배우 사생활 논란 해명'),row(2,'유명배우 사생활의 진실을 두고 논쟁')]),now).length,0);
 assert.equal(earlyDebates(data([row(1,'가을야구 결승 승리 오늘 우승'),row(2,'가을야구 결승 마무리 마지막 경기')]),now).length,0);
});
test('같은 주제의 보도 매체 수가 늘 때만 확산 표시, 카테고리와 최신성 유지',()=>{
 const set=[...sport,row(8,'L리그 결승 재심 청구 구단주 심판단에 의견서 제출',85)];
 const [a]=earlyDebates(data(set),now,'스포츠');assert.equal(a.stage,'확산 중');
 assert.match(a.basis,/1곳.*3곳/);assert.equal(earlyDebates(data(set),now,'주거').length,0);
 assert.notEqual(earlyDebates(data(sport),now)[0].stage,'확산 중');
 assert.equal(earlyDebates(null,now).length,0);
});
test('같은 매체가 후속 기사를 내도 앞 시간대의 매체 수와 최초 보도는 유지한다',()=>{
 const older=[row(11,'한빛시 버스 배차 조정 예고 운송 비용 설명',70,1),
  row(12,'한빛시 버스 요금안 공개 학생 예외 검토',75,2),
  row(13,'한빛시 버스 교통위원회 공청회 개최',88,3)];
 const [falling]=earlyDebates(data([...fee,...older]),now);
 assert.notEqual(falling.stage,'확산 중');
 const first=row(15,'한빛시 버스 교통비 지원 방안 의결',180,1);
 const [old]=earlyDebates(data([...fee,first]),now);
 assert.equal(old.firstAt,first.at);
 assert.equal(old.stage,'관찰 중');
 assert.match(old.basis,/2곳/);
});
test('같은 시간에 비용 전가와 행사 철회, 기관 이전이 나와도 충돌 지점을 구분한다',()=>{
 const fees=[row(21,'고객이 거부한 설치비 대리점에 전가한 봄가구'),row(22,'봄가구 고객 설치비 비용 누가 대신 냈나')];
 const union=[row(23,'단풍은행 노조 본점 이전 반발하던 결의대회 접었다'),row(24,'단풍은행 노조 본점 사수 집회 취소')];
 const move=[row(25,'대통령 새빛청 지방 이전 강행에 직원 반발'),row(26,'새빛청 대통령 발언에 독립적 업무 가능 여부 주목')];
 const [fee,rally,office]=[fees,union,move].map(set=>earlyDebates(data(set),now)[0]);
 assert.match(fee.headline,/설치비/);assert.match(fee.headline,/누가/);
 assert.match(rally.headline,/취소/);assert.match(rally.headline,/요구|입장/);
 assert.match(office.headline,/새빛청.*이전/);assert.doesNotMatch(office.topic,/대통령/);
 assert.equal(new Set([fee,rally,office].map(s=>s.check)).size,3);
 const [demand]=earlyDebates(data([row(27,'단풍은행 노조 본점 이전 철회 요구 집회'),row(28,'단풍은행 노조 본점 사수 집회 강행 반발')]),now);
 assert.doesNotMatch(demand.headline,/집회 철회|요구도 달라/);
 const [pending]=earlyDebates(data([row(29,'단풍은행 노조 본점 사수 집회 취소 검토'),row(30,'단풍은행 노조 본점 이전 반발')]),now);
 assert.doesNotMatch(pending.headline,/집회 취소|요구도 달라/);
 const unrelated=[row(31,'해솔청 지방 이전 갈등 끝에 조직 개편'),row(32,'별빛은행 지방 이전 준비 대상 발표')];
 assert.equal(earlyDebates(data(unrelated),now).length,0);
 const later=[row(33,'단풍은행 노조 본점 사수 집회 계획 변경',4,23),row(34,'단풍은행 노조 본점 사수 향후 대책',8,24)];
 const [issue]=earlyDebates(data([...union,...later]),now);
 assert.ok(issue.sources.some(s=>s.title.includes('반발')));
 assert.ok(issue.sources.some(s=>s.title.includes('취소')));
 for(const x of [fee,rally,office])assert.notEqual(x.opening,'‘'+x.topic+'’에서 먼저 확인할 건 이 질문입니다. '+x.headline.slice(x.topic.length+2));
});
