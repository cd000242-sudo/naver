export function appRequest(brief: {
    outline: readonly { heading: string; text: string }[];
    guide?: {
        task?: string; opening?: string; evidence?: string; caution?: string; update?: string;
        include?: readonly string[]; avoid?: readonly string[];
        table?: { columns: readonly string[]; rows: readonly string[][] };
    };
}, title: string, keyword: string, day?: string): string;
