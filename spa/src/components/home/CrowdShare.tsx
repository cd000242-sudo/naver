import { useEffect, useRef, useState } from 'react';
import { stageShareText, type StageRow } from '../../lib/crowdStage.mjs';
import { cardFile, cardLink, drawCrowdCard } from './crowdCard';

type Props = { row: StageRow; seed: number; onClose: () => void };

/** The card is shown before it goes anywhere: send it (phones), save the picture, or copy the address. */
function CrowdShare({ row, seed, onClose }: Props) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [file, setFile] = useState<File | null>(null);
    const [note, setNote] = useState('');

    useEffect(() => {
        const dialog = dialogRef.current;
        if (dialog && !dialog.open) dialog.showModal();
        let alive = true;
        const canvas = canvasRef.current;
        if (canvas) {
            drawCrowdCard(canvas, row, seed)
                .then(() => cardFile(canvas, row))
                .then((made) => { if (alive) setFile(made); })
                .catch((error: unknown) => { if (alive) setNote(error instanceof Error ? error.message : '카드를 만들지 못했습니다.'); });
        }
        return () => { alive = false; };
    }, [row, seed]);

    const link = cardLink(row);
    const canSend = Boolean(file) && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file as File] });

    const send = async () => {
        if (!file) return;
        try {
            await navigator.share({ files: [file], text: `${stageShareText(row)}\n${link}` });
            setNote('보냈습니다.');
        } catch (error) {
            // Closing the device's share sheet is not a failure.
            if ((error as Error)?.name !== 'AbortError') setNote('보내지 못했습니다. 이미지를 저장해서 보내 주세요.');
        }
    };
    const save = () => {
        if (!file) return;
        const url = URL.createObjectURL(file);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = file.name;
        anchor.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
        setNote('이미지를 저장했습니다.');
    };
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(`${stageShareText(row)}\n${link}`);
            setNote('글과 주소를 복사했습니다. 붙여 넣으면 됩니다.');
        } catch {
            setNote(`복사하지 못했습니다. 주소: ${link}`);
        }
    };

    return (
        <dialog ref={dialogRef} className="cs-dialog" aria-label={`${row.keyword} 글감 카드`} onClose={onClose} onClick={(event) => { if (event.target === dialogRef.current) dialogRef.current?.close(); }}>
            <div className="cs-dialog-body">
                <canvas ref={canvasRef} className="cs-card" role="img" aria-label={stageShareText(row)} />
                <div className="cs-dialog-actions">
                    {canSend && <button type="button" className="cs-btn is-main" onClick={send}>카드 보내기</button>}
                    <button type="button" className={`cs-btn${canSend ? '' : ' is-main'}`} onClick={save} disabled={!file}>이미지 저장</button>
                    <button type="button" className="cs-btn" onClick={copy}>주소 복사</button>
                    <button type="button" className="cs-btn is-quiet" onClick={() => dialogRef.current?.close()}>닫기</button>
                </div>
                <p className="cs-note" role="status">{note}</p>
            </div>
        </dialog>
    );
}

export default CrowdShare;
