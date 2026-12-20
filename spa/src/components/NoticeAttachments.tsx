import { useEffect, useRef, useState } from 'react';
import { normalizeNoticeFiles, type NoticeFile } from '../lib/noticeFiles.mjs';
import { fetchNoticeFile, saveNoticeFile } from '../lib/noticeDownload';
import './NoticeAttachments.css';

function fileSize(bytes: number) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 ** 2) return Number((bytes / 1024).toFixed(1)) + ' KB';
    return Number((bytes / (1024 ** 2)).toFixed(1)) + ' MB';
}

function Download({ file }: { file: NoticeFile }) {
    const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'error'>('idle');
    const request = useRef<AbortController | null>(null);
    useEffect(() => () => request.current?.abort(), []);
    async function download() {
        if (request.current) return;
        const controller = new AbortController();
        request.current = controller;
        const timeout = window.setTimeout(() => {
            controller.abort();
            setState('error');
        }, 60_000);
        setState('busy');
        try {
            const blob = await fetchNoticeFile(file, controller.signal);
            if (controller.signal.aborted) return;
            saveNoticeFile(file, blob);
            setState('sent');
        } catch {
            if (!controller.signal.aborted) setState('error');
        } finally {
            window.clearTimeout(timeout);
            request.current = null;
        }
    }
    const label = { idle: '다운로드', busy: '받는 중…', sent: '다시 받기', error: '다시 시도' }[state];
    return <div className="lp-file-item">
        <button type="button" className="lp-file-button" disabled={state === 'busy'}
            aria-label={file.name + ' ' + fileSize(file.size) + ' ' + label} onClick={download}>
            <span className="lp-file-meta"><b>{file.name}</b><small>{fileSize(file.size)}</small></span>
            <span className="lp-file-action">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" />
                </svg>
                {label}
            </span>
        </button>
        <span role="status" className="lp-file-status" data-error={state === 'error'}>
            {state === 'sent' ? '다운로드를 시작했습니다.' : state === 'error' ? '파일을 받지 못했습니다. 공지를 새로고침하거나 다시 시도해 주세요.' : ''}
        </span>
    </div>;
}

export default function NoticeAttachments({ files }: { files?: readonly NoticeFile[] }) {
    const safe = normalizeNoticeFiles(files);
    if (!safe.length) return null;
    return <div className="lp-notice-files" role="group" aria-label="공지 첨부파일">
        <strong>첨부파일 {safe.length}개</strong>
        {safe.map(file => <Download file={file} key={file.id} />)}
    </div>;
}
