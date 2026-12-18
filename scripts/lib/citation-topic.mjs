// Group alternate programme spellings without rewriting the actual search or its evidence.
export const SOLO_TOPIC='나는 솔로';

export function topicFor(keyword,original){
 if(typeof keyword!=='string')return original;
 const title=keyword.replace(/ /g,'').toLowerCase();
 return /^(?:나는(?:솔로|solo)(?!몬)|나솔(?!로몬))/.test(title)?SOLO_TOPIC:original;
}

export function queryKey(keyword){
 const key=keyword.replace(/ /g,'').toLowerCase();
 if(topicFor(keyword,null)!==SOLO_TOPIC)return key;
 return key.replace(/^(?:나는(?:솔로|solo)|나솔)/,'나는솔로');
}
