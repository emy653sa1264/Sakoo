import type { OfferCard, OfferDto, OfferInput, OfferPatch, OfferStatus } from '@seko/shared';
import { api } from '@/lib/api';

export type { OfferCard, OfferDto, OfferInput };

export interface OfferPage {
  items: OfferCard[];
  total: number;
  page: number;
  pageSize: number;
}

export const offerKeys = {
  public: (q: object) => ['offers', 'public', q] as const,
  space: (id: string) => ['offers', 'space', id] as const,
  mine: ['offers', 'mine'] as const,
};

export const fetchOffers = (q: { sportId?: string; cityId?: string; page?: number; pageSize?: number }) =>
  api<OfferPage>('/offers', { query: q as Record<string, string | number | undefined> });
export const fetchSpaceOffers = (spaceId: string) => api<OfferCard[]>(`/spaces/${encodeURIComponent(spaceId)}/offers`);

export const fetchMyOffers = () => api<OfferDto[]>('/offers/mine');
export const createOffer = (body: OfferInput) => api<OfferDto>('/offers/mine', { method: 'POST', body });
export const updateOffer = (id: string, body: OfferPatch) => api<OfferDto>(`/offers/mine/${encodeURIComponent(id)}`, { method: 'PATCH', body });
export const pauseOffer = (id: string) => api<OfferDto>(`/offers/mine/${encodeURIComponent(id)}/pause`, { method: 'POST' });
export const activateOffer = (id: string) => api<OfferDto>(`/offers/mine/${encodeURIComponent(id)}/activate`, { method: 'POST' });

export const OFFER_STATUS_LABEL: Record<OfferStatus, string> = { active: 'فعال', paused: 'متوقف', expired: 'منقضی', booked: 'رزرو شد' };
export const OFFER_STATUS_TONE: Record<OfferStatus, 'success' | 'neutral' | 'primary'> = { active: 'success', paused: 'neutral', expired: 'neutral', booked: 'primary' };
