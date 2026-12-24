import type { LaneId } from '../components/leword/affiliateLanes';
export function publicProductUrl(lane: LaneId, value?: string): string;
export function issuedLink(lane: LaneId, value?: string): string;
export function shareStorageKey(member: string, lane: LaneId, product: { productId?: string; canonical?: string; brand?: string; name?: string }): string;
export function officialIssueUrl(lane: LaneId, spaceId?: string, query?: string): string;
export function spaceIdFrom(text: string): string;
export function clipboardIssuedLink(lane: LaneId, text: string): string;
export function productImageUrl(value?: string): string;
export function shareContent(name: string, link: string, image?: string): { plain: string; html: string } | null;
