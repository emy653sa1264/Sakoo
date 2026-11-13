import { Logger } from '@nestjs/common';
import { Types } from 'mongoose';
import { AppError } from '../src/common/errors';
import { DocumentsService, STALE_PENDING_MS } from '../src/documents/documents.service';
import { DEFAULT_DOCUMENT_LIMITS } from '../src/settings/defaults';
import type { Role } from '../src/users/account-status';

const UID = new Types.ObjectId().toString();

function build(role: Role = 'student', limits = DEFAULT_DOCUMENT_LIMITS) {
  const calls: string[] = [];
  const storage = {
    createUploadTarget: jest.fn(async () => (calls.push('target'), { url: 'http://s3', fields: { a: 'b' } })),
    head: jest.fn(),
    sniff: jest.fn(),
    delete: jest.fn(async (k: string) => void calls.push(`delete:${k}`)),
  };
  const rows: { _id: Types.ObjectId; userId: Types.ObjectId; key: string; status: string; createdAt: Date; cleanupKeys?: string[] }[] = [];
  const model = {
    exists: jest.fn(async () => null),
    countDocuments: jest.fn(async () => 0),
    create: jest.fn(async (d: object) => ({ _id: new Types.ObjectId(), ...d })),
    find: jest.fn(() => ({ limit: () => ({ lean: async () => rows.filter((r) => r.cleanupKeys?.length) }) })),
    updateOne: jest.fn(async (q: { _id: Types.ObjectId }, u: { $unset?: object }) => {
      const r = rows.find((x) => x._id.equals(q._id));
      if (r && u.$unset) delete r.cleanupKeys;
      return { modifiedCount: r ? 1 : 0 };
    }),
    collection: {
      // stands in for the atomic pending_upload -> purging claim (pipeline update)
      updateMany: jest.fn(async (q: { createdAt: { $lt: Date } }) => {
        for (const r of rows) if (r.status === 'pending_upload' && r.createdAt < q.createdAt.$lt) Object.assign(r, { status: 'purging', cleanupKeys: [r.key] });
      }),
    },
    deleteOne: jest.fn(async (q: { _id: Types.ObjectId }) => {
      const i = rows.findIndex((r) => r._id.equals(q._id));
      if (i >= 0) rows.splice(i, 1);
      return { deletedCount: i >= 0 ? 1 : 0 };
    }),
  };
  const limiter = { hit: jest.fn(async () => ({ allowed: true, remaining: 1, retryAfterSeconds: 0 })) };
  const svc = new DocumentsService(
    model as never,
    storage as never,
    { getDocumentLimits: async () => structuredClone(limits) } as never,
    { getAuthState: async () => ({ role, status: 'unverified' }) } as never,
    { record: jest.fn() } as never,
    limiter as never,
    {} as never,
    { accountApproved: async () => undefined, accountRejected: async () => undefined } as never,
  );
  return { svc, storage, model, limiter, rows, calls };
}

const body = (over: Partial<{ type: string; size: number; mime: string }> = {}) =>
  ({ type: 'profile_photo', fileName: 'a.jpg', size: 1000, mime: 'image/jpeg', ...over }) as never;
const code = async (p: Promise<unknown>) => {
  const e = await p.then(() => null, (x: unknown) => x);
  return e instanceof AppError ? `${e.code}:${e.status}` : String(e);
};

describe('DocumentsService.createUploadUrl validation (fakes)', () => {
  it('rejects a type outside the role set before touching limiter, model writes or storage', async () => {
    const { svc, storage, model, limiter } = build('student');
    expect(await code(svc.createUploadUrl({ userId: UID }, body({ type: 'national_card' })))).toBe('DOCUMENT_TYPE_NOT_ALLOWED:409');
    expect(storage.createUploadTarget).not.toHaveBeenCalled();
    expect(model.create).not.toHaveBeenCalled();
    expect(limiter.hit).not.toHaveBeenCalled();
  });
  it('rejects oversize (422) and bad format (415) from the settings before anything else', async () => {
    const { svc, storage, model, limiter } = build('student');
    expect(await code(svc.createUploadUrl({ userId: UID }, body({ size: DEFAULT_DOCUMENT_LIMITS.profile_photo.maxBytes + 1 })))).toBe('DOCUMENT_TOO_LARGE:422');
    expect(await code(svc.createUploadUrl({ userId: UID }, body({ mime: 'application/pdf' })))).toBe('DOCUMENT_FORMAT_NOT_ALLOWED:415');
    expect(await code(svc.createUploadUrl({ userId: UID }, body({ mime: 'image/svg+xml' })))).toBe('DOCUMENT_FORMAT_NOT_ALLOWED:415');
    expect(storage.createUploadTarget).not.toHaveBeenCalled();
    expect(model.create).not.toHaveBeenCalled();
    expect(limiter.hit).not.toHaveBeenCalled();
  });
  it('uses the CURRENT settings value for the limit', async () => {
    const limits = structuredClone(DEFAULT_DOCUMENT_LIMITS);
    limits.profile_photo = { maxBytes: 500, mime: ['image/png'] };
    const { svc } = build('student', limits);
    expect(await code(svc.createUploadUrl({ userId: UID }, body({ size: 1000, mime: 'image/png' })))).toBe('DOCUMENT_TOO_LARGE:422');
    expect(await code(svc.createUploadUrl({ userId: UID }, body({ size: 100, mime: 'image/jpeg' })))).toBe('DOCUMENT_FORMAT_NOT_ALLOWED:415');
  });
  it('the 31st request in the hour is DOCUMENT_UPLOAD_LIMIT 429 and creates nothing', async () => {
    const { svc, storage, model, limiter } = build('student');
    limiter.hit.mockResolvedValueOnce({ allowed: false, remaining: 0, retryAfterSeconds: 99 });
    const e = await svc.createUploadUrl({ userId: UID }, body()).then(() => null, (x: unknown) => x as AppError);
    expect([e?.code, e?.status, e?.details]).toEqual(['DOCUMENT_UPLOAD_LIMIT', 429, { retryAfterSeconds: 99 }]);
    expect(storage.createUploadTarget).not.toHaveBeenCalled();
    expect(model.create).not.toHaveBeenCalled();
  });
  it('a valid request returns exactly {documentId, upload:{url,fields}} and the key stays internal', async () => {
    const { svc, model } = build('student');
    const r = await svc.createUploadUrl({ userId: UID }, body());
    expect(Object.keys(r).sort()).toEqual(['documentId', 'upload']);
    expect(r.upload).toEqual({ url: 'http://s3', fields: { a: 'b' } });
    const row = (model.create.mock.calls[0] as unknown as [{ key: string; status: string; originalNameSafe: string }])[0];
    expect(row).toMatchObject({ status: 'pending_upload', originalNameSafe: 'a.jpg' });
    expect(row.key).toMatch(new RegExp(`^docs/${UID}/[0-9a-f-]{36}\\.jpg$`));
  });
});

const K1 = `docs/${UID}/0b9a3c1e-5d2f-4a77-9c10-3e8f6a2b7d41.jpg`;
const K2 = `docs/${UID}/1b9a3c1e-5d2f-4a77-9c10-3e8f6a2b7d41.jpg`;

describe('DocumentsService.purgeStalePending (fakes)', () => {
  it('claims stale pending rows (1 h cutoff), deletes their object, then the row; fresh rows are untouched', async () => {
    const { svc, model, storage, rows, calls } = build();
    const now = new Date('2026-11-13T12:00:00Z');
    rows.push({ _id: new Types.ObjectId(), userId: new Types.ObjectId(UID), key: K1, status: 'pending_upload', createdAt: new Date(now.getTime() - STALE_PENDING_MS - 1) });
    rows.push({ _id: new Types.ObjectId(), userId: new Types.ObjectId(UID), key: K2, status: 'pending_upload', createdAt: new Date(now.getTime() - 60_000) });
    expect(await svc.purgeStalePending(now)).toEqual({ purged: 1, failed: 0 });
    expect(calls).toEqual([`delete:${K1}`]);
    expect(rows.map((r) => r.key)).toEqual([K2]);
    const q = (model.collection.updateMany.mock.calls[0] as unknown as [{ status: string; createdAt: { $lt: Date } }])[0];
    expect(q.status).toBe('pending_upload');
    expect(q.createdAt.$lt.getTime()).toBe(now.getTime() - STALE_PENDING_MS);
    expect(storage.delete).toHaveBeenCalledTimes(1);
  });
  it("refuses to delete a key that is not the owner's (shape and ownership asserted) and counts it failed", async () => {
    const { svc, storage, rows } = build();
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    rows.push({ _id: new Types.ObjectId(), userId: new Types.ObjectId(UID), key: `docs/${'b'.repeat(24)}/x.jpg`, status: 'pending_upload', createdAt: new Date(0) });
    expect(await svc.purgeStalePending()).toEqual({ purged: 0, failed: 1 });
    expect(storage.delete).not.toHaveBeenCalled();
    warn.mockRestore();
  });
  it('keeps the claimed row when the storage delete fails and counts it', async () => {
    const { svc, storage, rows } = build();
    rows.push({ _id: new Types.ObjectId(), userId: new Types.ObjectId(UID), key: K2, status: 'pending_upload', createdAt: new Date(0) });
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    storage.delete.mockRejectedValueOnce(new Error('endpoint http://secret'));
    expect(await svc.purgeStalePending()).toEqual({ purged: 0, failed: 1 });
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('purging'); // claimed, retried by the next run
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secret'); // the error message is never logged
    warn.mockRestore();
  });
});
