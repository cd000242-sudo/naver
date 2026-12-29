import {useEffect,useState} from 'react';
import {GAS_URL} from './siteOps';

/**
 * 올인원 100명 한정 (2026-12-29 사장님): 첫 결제 250,000원(프로그램 개발비 · 첫 30일 포함) → 30일마다 20,000원. 부가세 포함.
 * The server (FounderOffer.js in the Apps Script project) holds the same figures and refuses anything else, so a price
 * change must be made in both places, together with the consent words that carry the two amounts.
 */
export const FOUNDER={
    productId:'all100-monthly', rowId:'store:all100-monthly@ALL', name:'올인원 100명 한정',
    first:250000, monthly:20000, seats:100, days:30,
    consent:'founder-250000-20000-v1', backConsent:'founder-back-20000-v1',
} as const;

export type FounderSeats={open:boolean;left:number|null};
/** Until the server answers the offer is shown as open: the server checks the seat again before any card is charged. */
const UNKNOWN:FounderSeats={open:true,left:null};
let asked:Promise<FounderSeats>|null=null;

async function askSeats():Promise<FounderSeats>{
    try{
        const response=await fetch(GAS_URL+'?action=founder-seats');
        const reply=await response.json() as {ok?:boolean;open?:boolean;left?:unknown};
        if(reply?.ok!==true||typeof reply.open!=='boolean')return UNKNOWN;
        return {open:reply.open,left:Number.isSafeInteger(reply.left)?reply.left as number:null};
    }catch{return UNKNOWN;}
}

export function useFounderSeats():FounderSeats{
    const [seats,setSeats]=useState<FounderSeats>(UNKNOWN);
    useEffect(()=>{
        let current=true;
        asked??=askSeats();
        void asked.then(answer=>{if(current)setSeats(answer);});
        return ()=>{current=false;};
    },[]);
    return seats;
}
