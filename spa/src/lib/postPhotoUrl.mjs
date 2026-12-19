// Public SmartEditor uploads only. No redirects, arbitrary queries or thumbnail placeholders.
const upload=/^https:\/\/postfiles\.pstatic\.net\/[\w-]{8,40}={0,2}\/[\w.-]{60,240}\/([\w.,%~()+-]{1,800}\.(?:jpe?g|png|webp|avif))(?:\?type=w(?:[4-9]\d\d|1\d{3}|2[0-4]\d\d))?$/i;
const unsafeName=/[/\\?#%<>"'@:\p{C}]|01[016789][. _-]?\d{3,4}[. _-]?\d{4}|(?:^|[^\d])\d{6}[. _-]?[1-8]\d{6}(?!\d)|주민(?:등록)?번호|계좌번호|전화번호|개인정보|(?:^|[_.-])(?:blank|spacer|pixel|tracking|transparent|adpost|banner|loading)(?:[_.-]|$)/iu;

export function isPhotoUrl(input){
 if(typeof input!=='string'||input.length>1150)return false;
 const parts=upload.exec(input);
 if(!parts)return false;
 try{
  return !unsafeName.test(decodeURIComponent(parts[1]).normalize('NFKC'));
 }catch{
  return false;
 }
}
