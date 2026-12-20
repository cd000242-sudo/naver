// A single in-page illustration is mounted at a time. All gradients are local to this route.
function Paint(){
    const palettes:Record<string,string[]>={
        coin:['#fffad1','#ffe781','#ffb720','#e88706','#ffdb4d','#ffae16'],
        rim:['#ffad09','#ffe581','#fffbc6','#ffcc38','#e57200','#ffb61b','#fffa9e'],
        side:['#ffe864','#cd6200','#ffae15','#fff27b','#ffc121','#e47803','#ffdd37'],
        stamp:['#cb6001','#ffb303','#ffd33b','#ffef8c'],
        gold:['#ffffd5','#fff698','#ffda45','#ffaf0c'],
        left:['#dbfff4','#41eeba','#0bba8e','#008969','#004437'],
        right:['#68ffd9','#15c7a2','#007962','#033c38','#042322'],
        top:['#ecfff9','#7affe1','#42edb3','#26c896'],
        blue:['#b9ffff','#4cceff','#207dff','#5140f4'],
        purple:['#ffdafd','#f59fff','#a272ff','#6650ff','#4520ad'],
        orange:['#fff2b3','#ffbd63','#ff7256','#fc485b','#c80b37'],
        white:['#ffffff','#f6ffff','#c0dffc','#86a9df'],
        line:['#58feb0','#bbff68','#f9ff6d'],
    };
    return <defs>
        {Object.entries(palettes).map(([name,stops])=><linearGradient id={'art-'+name} key={name}
            x1="0%" x2={['left','right'].includes(name)?'12%':'76%'} y1="0%" y2="100%">
            {stops.map((color,i)=><stop key={i} offset={i/(stops.length-1)} stopColor={color}/>)}
        </linearGradient>)}
        <radialGradient id="art-halo">
            <stop stopColor="white" stopOpacity=".78"/><stop offset="1" stopColor="white" stopOpacity="0"/>
        </radialGradient>
        <mask id="art-floor"><rect width="600" height="390" fill="url(#art-halo)"/></mask>
        <path id="art-star" d="M0-22C2-5 5-2 19 0 5 2 2 5 0 22-2 5-5 2-19 0-5-2-2-5 0-22"/>
        <path id="art-won" d="m-42-35 16 69L0-30l26 64 16-69M-55-8H55M-54 11H54"
            fill="none" strokeWidth="11" strokeLinejoin="round" strokeLinecap="round"/>
    </defs>;
}
const fill=(paint:string)=>'url(#art-'+paint+')';

function Coin({x,y,angle,scale,small=false}:{x:number;y:number;angle:number;scale:number;small?:boolean}){
    return <g transform={'translate('+x+' '+y+') rotate('+angle+') scale('+scale+')'}>
        <g className={small?'cr-satellite':'cr-token'}>
            <g transform={'scale('+(small ? .59 : .88)+' 1)'}>
                <path d="M0-101H17A101 101 0 0 1 17 101H0Z" fill={fill('side')} stroke="#ffc739" strokeWidth="2"/>
                {Array.from({length:32},(_,i)=>{
                    const a=(i-15.5)*.095;
                    return <path key={i} d={'M'+101*Math.cos(a)+' '+101*Math.sin(a)+'h16'} stroke="#a45003" strokeWidth="2" opacity=".48"/>;
                })}
                <circle r="101" fill={fill('coin')} stroke={fill('rim')} strokeWidth="3"/>
                <circle r="96" fill="none" stroke="#ffffcd" strokeWidth="2" opacity=".62"/>
                <circle r="84" cy="2" fill="none" stroke="#fff48a" strokeWidth="4"/>
                <circle r="84" fill={fill('stamp')} stroke="#da7701" strokeWidth="3"/>
                <circle r="79" fill={fill('coin')} stroke="#ffe982" strokeWidth="2"/>
                <circle r="73" fill="none" stroke="#fff198" strokeDasharray="1.5 6" strokeWidth="2.5"/>
                <use href="#art-won" stroke="#d47400" transform="translate(2,6)"/>
                <use href="#art-won" stroke="#f69b00" transform="translate(1,3)"/>
                <use href="#art-won" stroke={fill('gold')}/>
                <path d="M-98 24A101 101 0 0 1 26-97Q-65-66-98 24" fill="white" opacity=".6"/>
            </g>
        </g>
    </g>;
}
function Bars(){
    const points=[[125,308,55],[195,315,94],[265,305,141],[335,286,177],[405,263,196]];
    return <g>
        <g opacity=".44" mask="url(#art-floor)" stroke="#88ffdc" strokeWidth=".9">
            {Array.from({length:13},(_,i)=><path key={i} d={'M0 '+(246+i*23)+'l600-203M600 '+(251+i*23)+'L0 '+(48+i*23)}/>)}
        </g>
        {points.map(([x,y,h],i)=><g key={x} transform={'translate('+x+' '+y+')'}>
            <g className="cr-bar" style={{animationDelay:(.045+i*.085)+'s'}} strokeLinejoin="round">
                <path d={'M-32 0 0 12V'+(12-h)+'l-32-12Z'} fill={fill('left')} stroke="#97ffdf" strokeOpacity=".6"/>
                <path d={'M32 0 0 12V'+(12-h)+'l32-12Z'} fill={fill('right')} stroke="#5bfaba" strokeOpacity=".52"/>
                <path d={'M-32 '+(-h)+'l32-12 32 12-32 12Z'} fill={fill('top')} stroke="#defff9" strokeWidth="1.7"/>
                <path d={'M-28 -1V'+(5-h)+'l8 3V2Z'} fill="white" opacity=".18"/>
                <path d={'M4 9V'+(15-h)+'l23-9V0Z'} fill="#00292b" opacity=".18"/>
            </g>
        </g>)}
    </g>;
}
function Revenue(){
    return <>
        <Bars/>
        <g className="cr-chart">
            <path className="cr-trendline" pathLength="1" d="M51 286Q128 206 207 212T354 185Q451 142 498 53"
                stroke={fill('line')} fill="none" strokeWidth="11" strokeLinecap="round"/>
            <path className="cr-tip" d="M463 47 516 26Q522 24 521 31L514 87Q513 93 508 88L493 63 465 55Q454 52 463 47" fill="#f7ff75"/>
        </g>
        <Coin x={153} y={105} angle={31} scale={.39} small/>
        <Coin x={315} y={212} angle={-17} scale={1.04}/>
        <Coin x={483} y={261} angle={28} scale={.48} small/>
    </>;
}
function Citation(){
    return <g className="cr-object">
        <g transform="translate(170 71) rotate(-9 110 119)">
            <rect x="-9" y="5" width="224" height="244" rx="26" fill={fill('blue')}/>
            <rect width="224" height="244" rx="26" fill={fill('white')} stroke="white" strokeWidth="3"/>
            <path d="M32 91H186M32 116H130M32 152H191M32 178H163M32 205H182" stroke="#7696d5" strokeWidth="9" strokeLinecap="round"/>
            <path d="M23 152H203" stroke="#4ed6ff" strokeWidth="26" opacity=".65" className="cr-highlight"/>
            <path d="M24 41h28v23H24q0-31 24-41M65 41h28v23H65q0-31 24-41" fill="#357cf3"/>
        </g>
        <g className="cr-token">
            <path d="m397 214 82 78" stroke="#173777" strokeWidth="36" strokeLinecap="round"/>
            <path d="m397 211 82 78" stroke={fill('blue')} strokeWidth="30" strokeLinecap="round"/>
            <circle cx="358" cy="165" r="78" fill="#184599" opacity=".86" stroke="#123878" strokeWidth="15"/>
            <circle cx="358" cy="158" r="78" fill={fill('blue')} fillOpacity=".6" stroke={fill('white')} strokeWidth="13"/>
            <use href="#art-star" transform="translate(349 161) scale(2.15)" fill="white"/>
            <use href="#art-star" transform="translate(386 133) scale(.85)" fill="#e7ff78"/>
        </g>
    </g>;
}
function Prompt(){
    return <g className="cr-object">
        <g transform="translate(110 91) rotate(-8 170 104)">
            <rect x="-5" y="9" width="338" height="211" rx="25" fill={fill('purple')}/>
            <rect width="338" height="211" rx="25" fill="#29195f" stroke="#ccaaff" strokeWidth="3"/>
            <path d="M0 51H338" stroke="#a789e8" strokeOpacity=".6"/>
            {[0,1,2].map(i=><circle key={i} cx={31+25*i} cy="26" r="6" fill={['#ff94cd','#ffdd85','#8df8cd'][i]}/>)}
            <path d="m36 86 30 25-30 25M95 133h66" fill="none" stroke={fill('white')} strokeWidth="13" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M36 172H265" fill="none" stroke="#c59cf9" strokeWidth="10" strokeLinecap="round" className="cr-highlight"/>
        </g>
        <g className="cr-token">
            <use href="#art-star" transform="translate(410 99) scale(3.6)" fill={fill('purple')}/>
            <path d="m274 175 156 58-61 19 32 56-33 18-33-56-32 44Z" fill="#6740df" stroke="#6344ed" strokeLinejoin="round" strokeWidth="12"/>
            <path d="m276 163 152 59-62 18 33 56-30 17-33-56-32 43Z" fill={fill('white')} stroke="white" strokeLinejoin="round" strokeWidth="6"/>
        </g>
    </g>;
}
function Rocket(){
    return <g className="cr-object">
        <g transform="translate(319 170) rotate(39)">
            <path d="M-35 82Q-56 133 0 237Q57 126 35 82" fill={fill('orange')}/>
            <path d="M-20 79Q-43 122 0 185Q39 125 20 79" fill="#fffc97"/>
            <path d="M-33-28Q-103 0-100 107L-38 68H40L100 107Q103 0 33-28" fill={fill('orange')}/>
            <rect x="-43" y="56" width="86" height="45" rx="15" fill="#b42c4f"/>
            <path d="M0-163C-56-119-81-15-48 72Q0 94 48 72C81-15 56-119 0-163" fill={fill('white')}/>
            <path d="M0-163Q-23-145-43-96Q0-77 43-96Q25-142 0-163" fill={fill('orange')}/>
            <ellipse cy="-21" rx="36" ry="38" fill={fill('orange')}/>
            <circle cy="-22" r="27" fill="#1c2f53" stroke="#912447" strokeWidth="4"/>
            <path d="M-19-21Q-19-39-1-41" stroke="#e6feff" fill="none" strokeWidth="5" strokeLinecap="round"/>
            <path d="M0 15Q-27 42 0 118Q27 42 0 15" fill={fill('orange')}/>
        </g>
        <path d="m96 214 84-68m88 183 64-53M67 283l49-40m246 41 48-39" stroke="#ffb798" strokeLinecap="round" strokeWidth="3" className="cr-highlight"/>
    </g>;
}
export function ClassroomArt({course}:{course:string}){
    return <svg className="cr-illustration" aria-hidden="true" viewBox="0 0 600 390" focusable="false">
        <Paint/>
        <g mask="url(#art-floor)" fill="none" stroke="currentColor">
            {[144,177,213,253].map((r,i)=><circle key={r} cx="310" cy="190" r={r}
                opacity=".32" strokeDasharray={i%2?'2 7':'none'}/>)}
        </g>
        {course==='basic'?<Revenue/>:course==='briefing'?<Citation/>:course==='prompt'?<Prompt/>:<Rocket/>}
        {[[76,163,.8],[217,62,.46],[406,114,.64],[465,201,.85],[115,329,.48],[538,146,.43],[232,267,.85]].map(([x,y,s],i)=>
            <g key={x} transform={'translate('+x+' '+y+') scale('+s+')'}>
                <g className="cr-glint" style={{animationDelay:(i*.19)+'s'}}>
                    <circle r="26" fill={fill('halo')} opacity=".55"/>
                    <use href="#art-star" fill={i%2?'#faff95':'#fff'}/>
                </g>
            </g>)}
    </svg>;
}
