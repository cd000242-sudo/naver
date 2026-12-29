import {useEffect,type RefObject} from 'react';

const FOCUSABLE='button:not(:disabled), a[href], input:not(:disabled)';

/** Keyboard and scroll rules of a payment window: focus goes in, Tab stays in, Esc closes, focus goes back. */
export function useDialog(box:RefObject<HTMLElement>,close:()=>void){
    useEffect(()=>{
        const before=document.activeElement as HTMLElement|null;
        const overflow=document.body.style.overflow;
        document.body.style.overflow='hidden';
        box.current?.querySelector('input')?.focus();
        const onKey=(event:KeyboardEvent)=>{
            if(event.key==='Escape'){event.preventDefault();close();return;}
            if(event.key!=='Tab')return;
            const items=box.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
            if(!items?.length)return;
            const edge=event.shiftKey?items[0]:items[items.length-1];
            if(document.activeElement!==edge)return;
            event.preventDefault();
            (event.shiftKey?items[items.length-1]:items[0]).focus();
        };
        document.addEventListener('keydown',onKey);
        return ()=>{
            document.body.style.overflow=overflow;
            document.removeEventListener('keydown',onKey);
            before?.focus();
        };
        // The window lives from open to close; `close` is a new function on every render of the page.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    },[]);
}
