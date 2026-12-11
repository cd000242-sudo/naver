import { museColor as c } from './museStyles';

/** The hidden suffix is never rendered, including accessible text and attributes. */
export default function MuseMaskedCode({ code, used = false }: { code: string; used?: boolean }) {
  const prefix = code.slice(0, 2);
  return (
    <span role="img" aria-label={`코드 앞 2자리 ${prefix}, 나머지 4자리 숨김`} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: 30, fontWeight: 700, letterSpacing: 3, color: used ? c.green : c.ink }}>
      <span aria-hidden="true">{prefix}</span>
      <span aria-hidden="true" style={{ display: 'inline-block', width: '4ch', overflow: 'hidden', userSelect: 'none', filter: 'blur(1.5px)', opacity: 0.48, letterSpacing: 1 }}>▦▦▦▦</span>
    </span>
  );
}
