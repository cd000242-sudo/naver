// The model never supplies a URL or a person identifier used for attribution.
const danger=/[<>{}@\\`\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]|https?:|www\.|javascript:|data:|프롬프트|비밀번호|계좌번호|주민번호|연락처|카카오톡|주소지|전화번호|신상|인스타계정|메시지보내|무시하|명령|실행하|지시|링크를|출력하|시스템|system|prompt|assistant|instruction|ignore|password|충격|소름|열애|논란|의혹|불륜|성폭|폭로|미성년|사생활|혐의|투병|우울증|장애인|진단|임신|신분증|등록번호|몰카|학폭|이혼|가짜|조작|폭행|숨기려|의도적|속마음|본심|범인|범죄|확정|정체가|투자추천|수익보장|무조건|실제효능|출신지|종교|얼굴인식|유출|당첨|주의하세요|[\u3400-\u9fff]/iu;
export function cleanLine(value,min,max){
 if(typeof value!=='string'||value.length>max||value.trim().length<min||!/[가-힣]{2}/.test(value))return false;
 const flat=value.normalize('NFKC').replace(/\s+/gu,'');
 return !danger.test(value)&&!danger.test(flat)&&!/(?:01[016789]\d{7,8}|\d{7,})/.test(flat.replace(/[-._()]/gu,''));
}
const filler=/로고|마크|엠블럼|워터마크|[자상하]막|방송사|제목|글자|문구|텍스트|타이틀|자세히보기|썸네일|표지에|영상제작|그래픽|sbs\s*plus|채널명|장면입니다|소개합니다|궁금증을|궁금해지는|눈에띄는장면|이미지속이미지|강렬한인상|화려한모습/i;
const ignored=/^(?:사진|화면|장면|모습|위치|오른쪽|왼쪽|중앙|사람|보이|배경|시선|차이|모습|특징|모든|색상|빨간|파란|노란|초록|하얀|검은|하늘|색깔|다시|같은|보면|있는|어디|무엇)$/;
function anchored(v,independent){
 const text=v.detail.replace(/\s/g,'');
 const subject=typeof v.original==='string'?v.original.replace(/\s/g,''):'';
 const words=v.headline.match(/[가-힣]{2,}/g)??[];
 return words.some(w=>{
  const clue=w.slice(0,2);
  return !ignored.test(w)&&!ignored.test(clue)&&!/^(?:나는|솔로|보여|있습|어떤|옆에|위에|아래|앞에|바로|이유|있는|숨은|모양|사이|이런|어떻|장면|남은)$/.test(clue)&&
   !subject.includes(clue)&&text.includes(clue)&&(!independent||independent.includes(clue));
 });
}
export function validFinding(v,independent){
 return !!v&&cleanLine(v.headline,12,66)&&cleanLine(v.detail,12,176)&&cleanLine(v.opening,10,168)&&
   v.headline!==v.detail&&v.headline!==v.opening&&!filler.test((v.headline+v.detail+v.opening).replace(/\s/g,''))&&anchored(v,independent);
}
export function officialShot(url,image){
 return typeof url==='string'&&typeof image==='string'&&
  /^https:\/\/programs\.sbs\.co\.kr\/plus\/iamsolo\/clip\/69611\/\d{11}$/.test(url)&&
  /^https:\/\/img2\.sbs\.co\.kr\/img\/seditor\/VD\/\d{4}\/\d\d\/\d\d\/[a-zA-Z0-9]{8,42}-1280-0\.jpg$/.test(image);
}
