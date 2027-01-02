import type {CSSProperties as Style} from 'react';
export const text='#142f29',green='#056346',pale='#edf7f1',muted='#49635b',rule='1px solid #cbdcd3';
export const flow:Style={display:'flex',flexWrap:'wrap',gap:8,alignItems:'center',minWidth:0};
export const grid:Style={display:'grid',gridTemplateColumns:'minmax(0,1fr)',gap:12,minWidth:0};
export const card:Style={...grid,background:'#fff',color:text,border:rule,borderRadius:14,padding:'clamp(12px,2vw,20px)'};
export const small:Style={fontSize:13,lineHeight:1.6,color:muted,margin:0};
export const action:Style={fontSize:14,fontWeight:750,border:rule,background:'white',color:green,minHeight:41,
    borderRadius:9,cursor:'pointer',padding:'9px 13px',textDecoration:'none',lineHeight:1.5,overflowWrap:'anywhere'};
export const filled:Style={...action,borderColor:green,color:'white',background:green};
export const tag:Style={fontSize:12,fontWeight:750,padding:'4px 8px',borderRadius:6,background:pale,color:green};
export const dt=(t:number)=>new Date(t).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
export const num=(n:number|null|undefined)=>typeof n==='number'&&Number.isFinite(n)?n.toLocaleString('ko-KR'):'—';
