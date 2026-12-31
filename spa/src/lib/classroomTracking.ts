import {lessons} from './classroom.mjs';
import {createLessonCounter} from './lessonCounter.mjs';
import {GAS_URL} from './siteOps';

type EventItem={id:string;played:boolean;watched:number;position:number;closed:boolean};
type Batch={action:'classroom-events';visit:string;seq:number;items:EventItem[]};
const catalog=new Map(lessons.map(item=>[item.id,item.seconds]));
const HEARTBEAT=45000;
type Send=(batch:Batch,urgent:boolean)=>void;
type Counter=ReturnType<typeof createLessonCounter>;
type Entry={counter:Counter;state:number;lastSent:number;closed:boolean};

export function canMeasure(env:Window){
    try{
        return ['leaderspro.kr','www.leaderspro.kr'].includes(env.location.hostname)
            &&!(env.navigator as Navigator & {globalPrivacyControl?:boolean}).globalPrivacyControl
            &&env.localStorage.getItem('lp_analytics_exclude')!=='1'
            &&env.sessionStorage.getItem('lp_admin_logged_in')!=='1'
            &&env.sessionStorage.getItem('admin_auth')!=='1';
    }catch{return false;}
}

// One random visit per classroom mount. No account, browser identifier or referrer travels in a batch.
export function createVisit(visit:string,send:Send){
    const entries=new Map<string,Entry>();
    const pending=new Set<string>();
    let seq=0;
    let deferred:ReturnType<typeof setTimeout>|undefined;
    function flush(urgent=false){
        clearTimeout(deferred);
        deferred=undefined;
        if(!pending.size)return;
        const items=Array.from(pending,id=>{
            const item=entries.get(id)!;
            const snapshot=item.counter.snapshot();
            return {id,...snapshot,position:snapshot.played?snapshot.position:0,closed:item.closed};
        });
        pending.clear();
        send({action:'classroom-events',visit,seq:++seq,items},urgent);
    }
    function see(id:string){
        const duration=catalog.get(id);
        if(entries.has(id)||!duration)return;
        entries.set(id,{counter:createLessonCounter(duration),state:-1,lastSent:0,closed:false});
        pending.add(id);
        deferred??=setTimeout(()=>flush(),1500);
    }
    function close(id:string){
        const entry=entries.get(id);
        if(!entry||entry.closed)return;
        entry.counter.suspend();
        entry.state=-1;
        entry.closed=true;
        if(entry.counter.snapshot().played)pending.add(id);
        flush(true);
    }
    function sample(id:string,position:number,state:number,time:number,rate:number){
        see(id);
        const entry=entries.get(id);
        if(!entry||!Number.isFinite(position)||![0,1,2,3].includes(state))return;
        const before=entry.counter.snapshot();
        const playing=state===1;
        if(!playing&&(!before.played||entry.closed))return;
        const ended=state===0;
        const duration=catalog.get(id)!;
        entry.counter.sample(ended&&position===0?duration:position,playing,time,rate);
        const wasPlaying=entry.state===1;
        const reopened=entry.closed;
        entry.state=state;
        entry.closed=false;
        if(ended){close(id);return;}
        const threshold=Math.ceil(duration*.9);
        const finished=before.watched<threshold&&entry.counter.snapshot().watched>=threshold;
        if(finished||(playing&&(!before.played||reopened||time-entry.lastSent>=HEARTBEAT))){
            pending.add(id);
            entry.lastSent=time;
            flush();
        }else if(wasPlaying&&!playing){
            // Merge short buffering / pause transitions into a single checkpoint.
            pending.add(id);
            deferred??=setTimeout(()=>flush(),3000);
        }else if(playing&&before.played){
            pending.delete(id);
        }
    }
    function checkpoint(id:string){
        const entry=entries.get(id);
        if(entry&&!entry.closed&&entry.counter.snapshot().played)pending.add(id);
        flush(true);
    }
    return {see,close,sample,flush,checkpoint};
}
type Visit=ReturnType<typeof createVisit>;

type Video={
    getCurrentTime:()=>number;
    getPlayerState:()=>number;
    getPlaybackRate:()=>number;
    destroy:()=>void;
};
type VideoApi={Player:new (frame:HTMLIFrameElement,options:{
    events:{onReady:()=>void;onStateChange:(event:{data:number})=>void;onError:()=>void}
})=>Video};
let apiLoading:Promise<VideoApi>|undefined;
function loadVideoApi():Promise<VideoApi>{
    if(window.YT?.Player)return Promise.resolve(window.YT);
    if(apiLoading)return apiLoading;
    // The site's music player also loads this API. Leave its global callback alone.
    apiLoading=new Promise<VideoApi>((resolve,reject)=>{
        let attempts=0;
        const timer=window.setInterval(()=>{
            if(window.YT?.Player){
                clearInterval(timer);resolve(window.YT);
            }else if(++attempts>=200){
                clearInterval(timer);apiLoading=undefined;reject(new Error('Player API unavailable'));
            }
        },100);
        if(!document.querySelector('script[src*="youtube.com/iframe_api"]')){
            const script=document.createElement('script');
            script.src='https://www.youtube.com/iframe_api';
            script.async=true;
            document.head.appendChild(script);
        }
    });
    return apiLoading;
}

export function listenPlayer(frame:HTMLIFrameElement,visit:Visit,load=loadVideoApi){
    const id=frame.dataset.lessonFrame!;
    visit.see(id);
    let player:Video|undefined,interval:ReturnType<typeof setInterval>|undefined,disposed=false;
    function read(state?:number){
        if(!player||disposed)return;
        try{
            const status=state??player.getPlayerState();
            visit.sample(id,player.getCurrentTime(),status,performance.now(),player.getPlaybackRate());
        }catch{/* The iframe can disappear between a route change and cleanup. */}
    }
    void load().then(api=>{
        if(disposed)return;
        player=new api.Player(frame,{events:{
            onReady:()=>{
                if(disposed)return;
                read();
                clearInterval(interval);
                interval=setInterval(()=>read(),500);
            },
            onStateChange:event=>read(event.data),
            onError:()=>{if(!disposed)visit.close(id);},
        }});
    }).catch(()=>{/* A blocked API must leave the original iframe playable. */});
    return ()=>{
        if(disposed)return;
        clearInterval(interval);
        disposed=true;
        visit.close(id);
        try{player?.destroy();}catch{/* React has already removed the iframe. */}
    };
}

export function observeListings(root:HTMLElement,visit:Visit){
    const seen=new Set<string>();
    const active=new Map<HTMLElement,ReturnType<typeof setTimeout>|undefined>();
    const cancel=(item:HTMLElement)=>{
        clearTimeout(active.get(item));
        active.set(item,undefined);
    };
    const observer=new IntersectionObserver(changes=>{
        for(const event of changes){
            const item=event.target as HTMLElement;
            if(!active.has(item))continue;
            cancel(item);
            const id=item.dataset.lessonOffer;
            if(!id||seen.has(id)||event.intersectionRatio<.5||document.hidden)continue;
            active.set(item,setTimeout(()=>{
                if(!document.hidden&&root.contains(item)&&item.dataset.lessonOffer===id){
                    visit.see(id);
                    seen.add(id);
                }
            },1000));
        }
    },{threshold:[.5]});
    function reset(){
        observer.disconnect();
        active.forEach((timer)=>clearTimeout(timer));
        active.clear();
    }
    function sync(){
        for(const [item,timer] of active){
            if(root.contains(item))continue;
            clearTimeout(timer);observer.unobserve(item);active.delete(item);
        }
        for(const item of root.querySelectorAll<HTMLElement>('[data-lesson-offer]')){
            if(active.has(item)||seen.has(item.dataset.lessonOffer!))continue;
            active.set(item,undefined);
            observer.observe(item);
        }
    }
    sync();
    return {reset,sync};
}

function deliver(batch:Batch,urgent:boolean){
    const body=JSON.stringify(batch);
    const send=()=>fetch(GAS_URL,{method:'POST',keepalive:true,credentials:'omit',referrerPolicy:'no-referrer',
        headers:{'Content-Type':'text/plain;charset=utf-8'},body})
        .then(async response=>{
            if(!response.ok||!(await response.json())?.ok)throw new Error('Event not accepted');
        });
    // Retry once with exactly the same sequence; the aggregator discards duplicates.
    void send().catch(()=>{if(!urgent)window.setTimeout(()=>{void send().catch(()=>undefined);},3500);});
}

export function trackClassroom(root:HTMLElement){
    if(!canMeasure(window)||!window.crypto?.getRandomValues)return;
    const visitId='c_'+Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
    const visit=createVisit(visitId,deliver);
    const listings=typeof IntersectionObserver==='function'?observeListings(root,visit):null;
    let current:HTMLIFrameElement|null=null;
    let stop:(()=>void)|undefined;
    function sync(){
        listings?.sync();
        const frame=root.querySelector<HTMLIFrameElement>('iframe[data-lesson-frame]');
        if(current===frame)return;
        stop?.();current=frame;
        stop=frame?listenPlayer(frame,visit):undefined;
    }
    function visibility(){
        listings?.reset();
        if(document.hidden)visit.checkpoint(current?.dataset.lessonFrame??'');
        else sync();
    }
    function leave(){
        if(current)visit.close(current.dataset.lessonFrame!);
        visit.flush(true);
    }
    const changes=new MutationObserver(sync);
    changes.observe(root,{childList:true,subtree:true});
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('pagehide',leave);
    sync();
    return ()=>{
        changes.disconnect();
        document.removeEventListener('visibilitychange',visibility);
        window.removeEventListener('pagehide',leave);
        listings?.reset();stop?.();visit.flush(true);
    };
}
