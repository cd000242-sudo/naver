// Build-time only. Process public photos in memory. Never describe a person or infer the object
// responsible for a color. Do not publish raw pixels, coordinates, hashes or remote error text.
import sharp from 'sharp';
import {isPhotoUrl} from '../src/lib/postPhotoUrl.mjs';

const SIDE=120, SIZE=SIDE*SIDE, MAX_BYTES=2_000_000, MAX_PIXELS=12_000_000;
const names=['빨간색','주황색','노란색','초록색','청록색','파란색','보라색','분홍색'];
const places=['왼쪽 위','가운데 위','오른쪽 위','왼쪽 가운데','정중앙','오른쪽 가운데','왼쪽 아래','가운데 아래','오른쪽 아래'];
const limits=[15,43,69,158,197,258,306,350];

function hue(r,g,b){
 const high=Math.max(r,g,b),span=high-Math.min(r,g,b);
 // Strong chroma only. Raise the bar around common neutral/warm tones.
 if(high<130||span/high<0.63)return -1;
 const h=60*(high===r?(g-b)/span:high===g?2+(b-r)/span:4+(r-g)/span);
 if(h>=15&&h<43&&span/high<0.78)return -1;
 return (h+360)%360;
}

// One connected area (even across grid boundaries) is a single point of color.
function regions(rgb){
 const bins=new Uint8Array(SIZE),angles=new Float32Array(SIZE);
 const groups=names.map(()=>({count:0,spots:[]}));
 for(let i=0;i<SIZE;i++){
  const h=hue(rgb[3*i],rgb[3*i+1],rgb[3*i+2]);
  if(h<0)continue;
  const color=h>=350?0:limits.findIndex(edge=>h<edge);
  angles[i]=h>=350?h-360:h;
  bins[i]=color+1;
  groups[color].count++;
 }
 const queue=new Int32Array(SIZE);
 for(let start=0;start<SIZE;start++){
  const id=bins[start];
  if(!id)continue;
  bins[start]=0;queue[0]=start;
  let n=1,sx=0,sy=0,sh=0;
  for(let j=0;j<n;j++){
   const i=queue[j],x=i%SIDE,y=Math.floor(i/SIDE);
   sx+=x;sy+=y;sh+=angles[i];
   for(let yy=Math.max(0,y-1);yy<=Math.min(SIDE-1,y+1);yy++){
    for(let xx=Math.max(0,x-1);xx<=Math.min(SIDE-1,x+1);xx++){
     const next=yy*SIDE+xx;
     if(bins[next]===id){bins[next]=0;queue[n++]=next;}
    }
   }
  }
  if(n<0.0025*SIZE||n>0.08*SIZE)continue;
  const x=sx/n,y=sy/n,col=Math.floor(x*3/SIDE),row=Math.floor(y*3/SIDE);
  groups[id-1].spots.push({n,x,y,col,row,zone:row*3+col,h:sh/n});
 }
 return groups;
}

function findAccent(rgb){
 let top=0,accent;
 for(const [index,{count,spots}] of regions(rgb).entries()){
  if(count>0.12*SIZE)continue;
  for(const [i,a] of spots.entries())for(const b of spots.slice(i+1)){
   if(Math.abs(a.h-b.h)>16||a.n+b.n<count*0.45)continue;
   if(Math.max(Math.abs(a.col-b.col),Math.abs(a.row-b.row))<2)continue;
   if(Math.hypot(a.x-b.x,a.y-b.y)<0.42*SIDE)continue;
   const strength=Math.min(a.n,b.n);
   if(strength<=top)continue;
   top=strength;
   accent={color:names[index],first:places[Math.min(a.zone,b.zone)],second:places[Math.max(a.zone,b.zone)]};
  }
 }
 return accent;
}

// Compare tile means within one post only. A local change can matter even if overall colors match.
function tileMeans(rgb){
 const tiles=new Float32Array(12*12*3);
 for(let i=0;i<SIZE;i++){
  const tile=12*Math.floor(i/(SIDE*10))+Math.floor((i%SIDE)/10);
  for(let c=0;c<3;c++)tiles[3*tile+c]+=rgb[3*i+c]/100;
 }
 return tiles;
}
function similar(a,b){
 let total=0;
 for(let i=0;i<a.length;i++){
  const diff=Math.abs(a[i]-b[i]);
  if(diff>14)return false;
  total+=diff;
 }
 return total<2*a.length;
}

const formats={
 'image/jpeg':buf=>buf[0]===255&&buf[1]===216&&buf[2]===255,
 'image/png':buf=>buf.subarray(0,8).toString('hex')==='89504e470d0a1a0a',
 'image/webp':buf=>buf.toString('latin1',0,4)==='RIFF'&&buf.toString('latin1',8,12)==='WEBP',
};
export async function readPhoto(response,budget,signal,vision=false){
 const mime=response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
 if(response.status!==200||response.redirected||!Object.hasOwn(formats,mime)||
    Number(response.headers.get('content-length'))>Math.min(MAX_BYTES,budget.remaining)){
  response.body?.cancel().catch(()=>{});
  return;
 }
 let size=0;
 const chunks=[];
 for await(const chunk of response.body){
  size+=chunk.length;
  budget.remaining-=chunk.length;
  if(signal.aborted||size>MAX_BYTES||budget.remaining<0)return;
  chunks.push(chunk);
 }
 const data=Buffer.concat(chunks,size);
 if(signal.aborted||!formats[mime](data))return;
 const picture=sharp(data,{limitInputPixels:MAX_PIXELS,failOn:'warning'}).timeout({seconds:1});
 const info=await picture.metadata();
 if(signal.aborted||mime!=='image/'+info.format||info.pages>1||info.width<200||info.height<200)return;
 if(vision){
  const resized=await picture.autoOrient().resize({width:576,height:576,fit:'inside',withoutEnlargement:true})
   .flatten({background:'#fff'}).toColourspace('srgb').jpeg({quality:88}).toBuffer();
  return signal.aborted?undefined:'data:image/jpeg;base64,'+resized.toString('base64');
 }
 const rgb=await picture.autoOrient().resize(SIDE,SIDE,{fit:'fill'}).toColourspace('srgb')
  .flatten({background:'#ffffff'}).raw().toBuffer();
 if(signal.aborted||rgb.length!==SIZE*3)return;
 return {accent:findAccent(rgb),tiles:tileMeans(rgb)};
}

// Schedule the first shot of every story before taking a second from any one story.
function sampleUrls(contexts){
 const rows=contexts.slice(0,24).map(row=>{
  const valid=Array.isArray(row?.photos)?row.photos.slice(0,8).filter(p=>isPhotoUrl(p?.src)):[];
  return valid.length?[valid[0],...valid.slice(1).sort((a,b)=>(b.labels?.length||0)-(a.labels?.length||0))]:[];
 });
 const urls=new Set();
 for(let n=0;n<8&&urls.size<96;n++)for(const row of rows){
  if(row[n]&&urls.size<96)urls.add(row[n].src);
 }
 return [...urls];
}

function annotate(context,results){
 if(!Array.isArray(context?.photos))return context;
 const seen=[];
 const photos=context.photos.flatMap(photo=>{
  const result=results.get(photo?.src);
  if(result?.missing)return [];
  if(!result)return [photo];
  if(seen.some(tiles=>similar(tiles,result.tiles)))return [];
  seen.push(result.tiles);
  return [result.accent?{...photo,accent:result.accent}:photo];
 });
 return {...context,photos};
}

export async function measurePhotos(contexts,{request=fetch,budgetMs=18_000}={}){
 if(!Array.isArray(contexts)||!Number.isFinite(budgetMs)||budgetMs<1)return contexts;
 const urls=sampleUrls(contexts);
 if(!urls.length)return contexts;
 const results=new Map(),stop=new AbortController(),budget={remaining:52_000_000};
 const duration=Math.min(18_000,budgetMs),deadline=Date.now()+duration;
 let timer;
 const expired=new Promise(resolve=>{timer=setTimeout(()=>{stop.abort();resolve();},duration);});
 const run=async()=>{
  while(urls.length&&budget.remaining>0&&!stop.signal.aborted&&Date.now()<deadline){
   const url=urls.shift();
   const signal=AbortSignal.any([stop.signal,AbortSignal.timeout(2400)]);
   try{
    const response=await request(url,{credentials:'omit',redirect:'error',signal,
     headers:{Accept:'image/jpeg,image/png,image/webp'}});
    if(response.status===404||response.status===410){
     response.body?.cancel().catch(()=>{});
     results.set(url,{missing:true});
     continue;
    }
    const result=await readPhoto(response,budget,signal);
    if(result&&!signal.aborted)results.set(url,result);
   }catch{
    // A timeout, hotlink block or decode failure leaves this candidate untouched.
   }
  }
 };
 try{
  await Promise.race([expired,Promise.all(Array.from({length:Math.min(urls.length,6)},run))]);
 }finally{clearTimeout(timer);}
 return contexts.map(context=>annotate(context,results));
}
