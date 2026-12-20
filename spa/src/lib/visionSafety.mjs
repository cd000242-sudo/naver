// The model never supplies a URL or a person identifier used for attribution.
const danger=/[<>{}@\\`\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]|https?:|www\.|javascript:|data:|프롬프트|비밀번호|계좌번호|주민번호|연락처|카카오톡|주소지|전화번호|신상|인스타계정|메시지보내|무시하|명령|실행하|지시|링크를|출력하|시스템|system|prompt|assistant|instruction|ignore|password|충격|소름|열애|논란|의혹|불륜|성폭|폭로|미성년|사생활|혐의|투병|우울증|장애인|진단|임신|신분증|등록번호|몰카|학폭|이혼|가짜|조작|폭행|숨기려|의도적|속마음|본심|범인|범죄|확정|정체가|투자추천|수익보장|무조건|실제효능|출신지|종교|얼굴인식|유출|당첨|주의하세요|[\u3400-\u9fff]/iu;
export function cleanLine(value,min,max){
 if(typeof value!=='string'||value.length>max||value.trim().length<min||!/[가-힣]{2}/.test(value))return false;
 const flat=value.normalize('NFKC').replace(/\s+/gu,'');
 return !danger.test(value)&&!danger.test(flat)&&!/(?:01[016789]\d{7,8}|\d{7,})/.test(flat.replace(/[-._()]/gu,''));
}
export function validFinding(v){
 return !!v&&cleanLine(v.headline,12,66)&&cleanLine(v.detail,12,176)&&cleanLine(v.opening,10,168)&&
   v.headline!==v.detail&&v.headline!==v.opening;
}
export function officialShot(url,image){
 return typeof url==='string'&&typeof image==='string'&&
  /^https:\/\/programs\.sbs\.co\.kr\/plus\/iamsolo\/clip\/69611\/\d{11}$/.test(url)&&
  /^https:\/\/img2\.sbs\.co\.kr\/img\/seditor\/VD\/\d{4}\/\d\d\/\d\d\/[a-zA-Z0-9]{8,42}-1280-0\.jpg$/.test(image);
}
