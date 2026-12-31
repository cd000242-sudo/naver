// The catalogue mounts a single set of paint servers. Covers share materials, not episode indices.
const paints={
    paper:['#fff','#fcfefd','#dbe8f0'],edge:['#c1d3df','#9cb4c5','#859dad'],
    mint:['#7ef2c3','#14c48d','#00846e'],forest:['#169879','#06705c','#00493c'],
    sky:['#89ddff','#458dff','#2254cd'],blue:['#4f88ed','#224bb3','#182e73'],
    iris:['#ceafff','#9367fa','#5c3dbb'],ink:['#838da1','#354357','#1a263b'],
    gold:['#fff2a3','#ffca43','#f49212'],rim:['#ffd264','#f8a00b','#db720c'],
    pink:['#ffbac7','#ff6985','#db3553'],orange:['#ffc27f','#ff8355','#ec4926'],
};
type Material=keyof typeof paints;
const ink=(paint:Material)=>'url(#cr-cover-'+paint+')';
export function CoverPaint(){
    return <svg className="cr-palette" aria-hidden="true" width="0" height="0" focusable="false">
        <defs>
            {Object.entries(paints).map(([id,colors])=>
                <linearGradient key={id} id={'cr-cover-'+id} x2=".54" y2="1">
                    {colors.map((color,i)=><stop key={i} offset={i/2} stopColor={color}/>)}
                </linearGradient>)}
            <path id="cr-spark" d="M0-15Q2-2 14 0Q2 2 0 15Q-2 2-14 0Q-2-2 0-15Z"/>
        </defs>
    </svg>;
}

function Tile({fill='paper',edge='edge',w=98,h=86,r=14}:{
    fill?:Material;edge?:Material;w?:number;h?:number;r?:number;
}){
    return <>
        <rect x={-w/2} y={4-h/2} width={w} height={h} rx={r} fill={ink(edge)}/>
        <rect x={-w/2} y={-h/2} width={w} height={h} rx={r} fill={ink(fill)} stroke="#fff" strokeOpacity=".48" strokeWidth="1.5"/>
    </>;
}
function Coin({scale=1}){
    return <g transform={'scale('+scale+') rotate(14)'}>
        <ellipse cy="4" rx="32" ry="33" fill={ink('rim')}/>
        <circle r="32" fill={ink('gold')} stroke="#fff4b8" strokeWidth="2"/>
        <circle r="25" stroke="#e39719" strokeWidth="2" fill="none"/>
        <path d="M-14-10l7 21 7-20 7 20 7-21M-17-1h34" stroke="#fffbe1" fill="none" strokeWidth="5"/>
    </g>;
}
function Lens(){
    return <g transform="rotate(-10)">
        <path d="M19 19l25 27" stroke={ink('ink')} strokeWidth="14"/>
        <path d="M22 18l6 7" stroke="#cfdfed" strokeWidth="12"/>
        <circle cy="3" r="29" fill="#126b7a"/>
        <circle r="29" fill="#e4fdff" stroke={ink('sky')} strokeWidth="9"/>
        <path d="M-15 0a17 17 0 0 1 14-16" fill="none" stroke="#fff" strokeWidth="6"/>
    </g>;
}
function Chart({color='mint'}:{color?:Material}){
    return <g transform="rotate(-7)">
        <Tile w={111} h={82}/>
        {[19,34,24,49].map((h,i)=><rect x={i*20-37} y={25-h} width="13" height={h} rx="4" fill={ink(color)} key={i}/>)}
        <path d="M-37-22h18" stroke="#aabcc9" strokeWidth="6"/>
    </g>;
}
function Wallet(){
    return <>
        <g transform="translate(-11 11) rotate(-10)">
            <Tile fill="forest" edge="forest" w={110} h={78}/>
            <g transform="translate(4 -18) rotate(20)"><Tile w={79} h={58} fill="gold" edge="rim" r={7}/></g>
            <g transform="translate(-4 -11) rotate(-4)"><Tile w={91} h={57} r={6}/></g>
            <g transform="translate(0 9)"><Tile fill="mint" edge="forest" w={110} h={62} r={11}/></g>
            <rect x="22" y="-4" width="38" height="24" rx="9" fill={ink('forest')}/>
            <circle cx="34" cy="8" r="5" fill="#ffe8a2"/>
        </g>
        <g transform="translate(39 -24)"><Coin scale={.94}/></g>
    </>;
}
function MapPin(){
    return <>
        <g transform="translate(-5 18) rotate(-9)">
            <path d="M-60-24l38-8 43 10 39-8v57l-39 8-43-10-38 9Z" fill={ink('paper')} stroke="#fff" strokeWidth="3"/>
            <path d="M-22-32l43 10v57l-43-10Z" fill="#c1dede"/>
            <path d="M-58 18l36-25 43 17 37-20" stroke="#35b492" strokeWidth="8" fill="none"/>
            <path d="M-39-27v30m60 6v24" stroke="#ffbf3b" strokeWidth="6"/>
        </g>
        <g transform="translate(9 -22) rotate(9)">
            <path d="M0 44C-5 44-33 12-33-4a33 33 0 1 1 66 0C33 12 5 44 0 44" fill={ink('orange')} stroke="#fff6" strokeWidth="2"/>
            <circle r="14" cy="-6" fill="#ffefd6" stroke="#df542b" strokeWidth="3"/>
        </g>
    </>;
}
function Profile(){
    return <>
        <g transform="rotate(-9)">
            <Tile w={110} h={90}/>
            <circle cx="-24" cy="-4" r="13" fill={ink('iris')}/>
            <path d="M-45 27q1-22 21-22t21 22Z" fill={ink('iris')}/>
            <path d="M8 4h28M8 18h19" fill="none" stroke="#aabcc9" strokeWidth="6"/>
            {[0,1,2].map(i=><circle key={i} cx={-39+i*10} cy="-30" r="3" fill="#baced3"/>)}
        </g>
        <g transform="translate(42 -27) rotate(10)">
            <circle cy="3" r="25" fill="#087869"/><circle r="25" fill={ink('mint')}/>
            <path d="M-11 1l8 8L12-8" stroke="white" strokeWidth="6" fill="none"/>
        </g>
    </>;
}
function Trophy(){
    return <g transform="rotate(7)">
        <path d="M-26-31h-26q0 34 35 34M26-31h26Q52 3 17 3" fill="none" stroke={ink('rim')} strokeWidth="10"/>
        <path d="M-7 3H7l5 36h-24Z" fill={ink('rim')}/>
        <path d="M-35-43h70v15q0 46-35 46t-35-46Z" fill={ink('gold')} stroke="#ffd361" strokeWidth="2"/>
        <rect x="-40" y="-49" width="80" height="11" rx="5.5" fill={ink('gold')}/>
        <path d="M-7-20l8-7v28" stroke="white" strokeWidth="7" fill="none"/>
        <g transform="translate(0 42)"><Tile w={57} h={17} fill="ink" edge="blue" r={5}/></g>
    </g>;
}
function Page(){
    return <g transform="translate(-9 -1) rotate(-10)">
        <Tile w={83} h={99}/>
        <path d="M-24-30h28" stroke={ink('sky')} strokeWidth="9"/>
        <path d="M-24-10h47m-47 14h39m-39 15h44m-44 13h23" stroke="#b2c5d4" strokeWidth="5"/>
    </g>;
}
function Quote(){
    return <><Page/><g transform="translate(30 10) rotate(9)">
        <Tile fill="sky" edge="blue" w={74} h={56}/>
        <path d="M7 18v27l21-20" fill="#2f6cdf"/>
        {[-12,10].map(x=><path key={x} transform={'translate('+x+' 0)'} d="M5-13Q-10-6-7 10H7V-3H2l7-6Z" fill="#fff"/>)}
    </g></>;
}
function Pencil(){
    return <><Page/><g transform="translate(30 1) rotate(32)">
        <rect x="-13" y="-52" width="26" height="29" rx="7" fill={ink('pink')}/>
        <path d="M-13-34h26v63L0 53l-13-24Z" fill="#ffd092"/>
        <path d="M-13-34h26v64l-12-5-14 5Z" fill={ink('gold')}/>
        <path d="M5-32h8v62l-8-4Z" fill="#f59c1d"/>
        <path d="M-6 42H6L0 53Z" fill={ink('ink')}/>
        <rect x="-14" y="-37" width="28" height="9" rx="3" fill="#bfccdf"/>
    </g></>;
}
function Idea(){
    return <g transform="rotate(12)">
        <path d="M-14 19c0-15-21-13-21-37a35 35 0 1 1 70 0c0 24-21 22-21 37Z" fill={ink('gold')}/>
        <path d="M-22-23q2-12 16-16M-10-8L0 2l10-10M0 2v20" strokeWidth="5" stroke="#fff9d2" fill="none"/>
        <rect x="-15" y="21" width="30" height="25" rx="10" fill={ink('iris')}/>
        <path d="M-13 27h26m-26 9h26" stroke="#6342b5" strokeWidth="5"/>
        <path d="M-50-20h-11m111 0h11M-47 9l-10 7m104-7 10 7M-43-46l-8-7m94 7 8-7" strokeWidth="6" stroke="#a183e6"/>
    </g>;
}
function Target(){
    return <g transform="rotate(-8)">
        <circle cy="5" r="50" fill="#7352cb"/>
        {[50,39,28,17,8].map((r,i)=><circle key={r} r={r} fill={i%2?ink('paper'):ink('iris')}/>)}
        <path d="M0 0l49-35" stroke="#423376" strokeWidth="6"/>
        <path d="M30-23l6-19 30-13-6 16 9 7-30 12Z" fill={ink('gold')}/>
    </g>;
}
function Heart(){
    return <>
        <g transform="translate(-11 -5) rotate(-7)">
            <Tile w={84} h={91}/>
            <rect x="-31" y="-34" width="62" height="42" rx="7" fill={ink('sky')}/>
            <path d="M-30 3l20-21L4-4l7-6 19 13Z" fill="#cdffef"/>
            <path d="M-27 20h39m-39 11h26" stroke="#a1b9cb" strokeWidth="5"/>
        </g>
        <g transform="translate(32 22) rotate(12)">
            <path d="M0 30C-70-10-22-48 0-23 22-48 70-10 0 30" fill={ink('pink')} stroke="#fff5" strokeWidth="2"/>
            <path d="M-24-12q2-8 10-8" stroke="#fff8" fill="none" strokeWidth="5"/>
        </g>
    </>;
}
function Send(){
    return <g transform="translate(0 2) rotate(-6)">
        <path d="M-67-7 65-49 17 51-11 26-31 43-32 9Z" fill={ink('rim')}/>
        <path d="M-67-11 65-53 17 46-31 7Z" fill={ink('paper')}/>
        <path d="M-31 7 65-53-11 22-31 40Z" fill={ink('orange')}/>
        <path d="M-11 22 65-53 17 46Z" fill="#ffefcc"/>
        <path d="M-70 33l18-11m-4 25 12-8" strokeWidth="5" stroke="#f1906b"/>
    </g>;
}
function Calendar(){
    return <g transform="rotate(-8)">
        <Tile w={104} h={88}/>
        <path d="M-52-15v-15q0-14 14-14h76q14 0 14 14v15Z" fill={ink('orange')}/>
        <path d="M-25-50v18m50-18v18" stroke={ink('ink')} strokeWidth="9"/>
        {[0,1,2,3,4,5,6,7].map(n=><rect key={n} x={n%4*21-38} y={Math.floor(n/4)*20-4} width="13" height="13" rx="4" fill="#d4dfe6"/>)}
        <g transform="translate(40 26) rotate(12)">
            <circle r="27" fill={ink('orange')}/>
            <path d="M-12 8l10-10 7 5 8-13m-9 0h9v9" stroke="white" strokeWidth="4.5" fill="none"/>
        </g>
    </g>;
}
const artwork:Record<string,()=>JSX.Element>={
    _ypOrZk97Y8:Wallet,QphqRYJMjag:MapPin,
    'pS6nxY-vTuk':()=><><Chart/><g transform="translate(30 9) scale(.94)"><Lens/></g></>,
    'ga0478iPlok':Profile,imyuEQOa7rI:Trophy,kXiJZCSxbo8:Quote,
    '2B05Tl9kXSU':()=><><g transform="translate(-24 -6) scale(.86)"><Page/></g><g transform="translate(14 -1) scale(1.18)"><Lens/></g></>,
    r3d28xK1GEA:Pencil,JUpbRmpFUWA:Idea,'4gv7wSL9Utw':Target,Th7vBIzIUes:Heart,
    'U-NvkWUtlMY':Send,'0KjfTQwWXKg':()=><Chart color="orange"/>,nZdXspkAnXo:Calendar,
};

export function LessonCover({id}:{id:string}){
    const Artwork=artwork[id]??Page;
    return <svg className="cr-cover" viewBox="-144 -81 288 162" aria-hidden="true" focusable="false"
        strokeLinecap="round" strokeLinejoin="round">
        <g fill="none" stroke="white" opacity=".56" transform="rotate(-22)">
            <ellipse rx="117" ry="49"/><ellipse rx="131" ry="57" opacity=".55"/>
        </g>
        <circle cx="-89" cy="48" r="4" fill="#fff9"/>
        <circle cx="92" cy="-43" r="3" fill="white"/>
        <use href="#cr-spark" fill="white" transform="translate(-82 -25) scale(.78)"/>
        <use href="#cr-spark" fill="white" transform="translate(83 14) scale(.52)"/>
        <g className="cr-cover-object"><Artwork/></g>
    </svg>;
}
