import type { CSSProperties } from 'react';

export const museColor = { ink: '#202823', muted: '#66736b', line: '#dce4dd', gold: '#987923', goldSoft: '#faf4df', green: '#167344', greenSoft: '#eff9f2', white: '#ffffff' };
export const museStyles = {
  row: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 } as CSSProperties,
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 265px), 1fr))', gap: 16 } as CSSProperties,
  panel: { background: museColor.white, border: `1px solid ${museColor.line}`, borderRadius: 18, padding: 'clamp(18px, 3vw, 28px)' } as CSSProperties,
  button: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: 44, padding: '10px 16px', border: `1px solid ${museColor.line}`, borderRadius: 10, background: museColor.white, color: museColor.ink, font: 'inherit', fontSize: 14, fontWeight: 600, textDecoration: 'none', cursor: 'pointer', gap: 8 } as CSSProperties,
  primary: { background: museColor.green, borderColor: museColor.green, color: museColor.white } as CSSProperties,
  muted: { color: museColor.muted, fontSize: 14, lineHeight: 1.7, margin: 0 } as CSSProperties,
  h2: { margin: 0, fontSize: 22, fontWeight: 700, color: museColor.ink, lineHeight: 1.4 } as CSSProperties,
};

export const disabledStyle = (disabled: boolean): CSSProperties => disabled ? { opacity: 0.55, cursor: 'not-allowed' } : {};
