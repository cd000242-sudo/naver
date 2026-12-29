// Asks the server which paid books this login may read, and opens an encrypted book file in the browser.
// Keys and opened files stay in memory: nothing here is written to localStorage.
import {callWithToken} from './communityApi';
import type {PaidBookId,PaidFile} from './paidEbooks';

export type ShelfBook={id:PaidBookId;open:true;key:string}|{id:PaidBookId;open:false;code:string;message:string};
export type Shelf={kind:'guest'}|{kind:'error';message:string}|{kind:'ready';books:ShelfBook[]};

const IV_BYTES=12;

function toBook(raw:unknown):ShelfBook|null{
    const book=(raw&&typeof raw==='object'?raw:{}) as Record<string,unknown>;
    if(book.id!=='ebookhome'&&book.id!=='ebookai')return null;
    if(book.open===true&&typeof book.key==='string'&&book.key)return {id:book.id,open:true,key:book.key};
    return {id:book.id,open:false,code:String(book.code||'NO_LICENSE'),message:String(book.message||'')};
}

export async function loadShelf():Promise<Shelf>{
    const result=await callWithToken<{books?:unknown}>('ebook-shelf');
    if(result.ok){
        const list=Array.isArray(result.books)?result.books:[];
        return {kind:'ready',books:list.map(toBook).filter((book):book is ShelfBook=>book!==null)};
    }
    if(result.code==='LOGIN_REQUIRED'||result.code==='SESSION_INVALID')return {kind:'guest'};
    return {kind:'error',message:result.message};
}

const fromBase64=(value:string)=>Uint8Array.from(atob(value),letter=>letter.charCodeAt(0));

/** File layout: 12-byte IV, then the ciphertext with its 16-byte tag. A wrong key or a damaged file throws. */
export async function decryptBook(sealed:ArrayBuffer,key:string):Promise<ArrayBuffer>{
    const secret=await crypto.subtle.importKey('raw',fromBase64(key),'AES-GCM',false,['decrypt']);
    return crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(sealed,0,IV_BYTES)},secret,new Uint8Array(sealed,IV_BYTES));
}

/** Fetches and opens one file; the answer is an address that works in this browser tab only. */
export async function openPaidFile(file:PaidFile,key:string):Promise<string>{
    const response=await fetch('/ebooks/paid/'+file.file+'.bin');
    if(!response.ok)throw new Error('download '+response.status);
    const plain=await decryptBook(await response.arrayBuffer(),key);
    return URL.createObjectURL(new Blob([plain],{type:file.mime}));
}
