export type Lesson={id:string;title:string;seconds:number;practice:string;cover:readonly [string,string];goal:string};
export type Course={id:string;title:string;planned?:number;lessons:readonly Lesson[]};
export type Selection={tab:'free'|'paid'|'ebooks';course:Course;lesson:Lesson;number:number;next?:Lesson};
export const courses:readonly Course[];
export const lessons:readonly Lesson[];
export function locate(search:string):Selection;
export function videoSource(id:string):string|null;
export function readProgress(value:string|null):string[];
export function timeLabel(seconds:number):string;
