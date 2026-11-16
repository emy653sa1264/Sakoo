import { API_BASE } from './api';

/** Token-free URL of a published file (approved coach photos, product images, blog covers) for <img src>. */
export const publicFileUrl = (id: string) => `${API_BASE}/public/files/${encodeURIComponent(id)}`;
