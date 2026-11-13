import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { Types } from 'mongoose';
import { DocumentQueueQueryDto, RejectDocumentDto } from '../src/admin/admin-documents.dto';
import { AppError } from '../src/common/errors';
import { DocumentsService } from '../src/documents/documents.service';
import type { AccountStatus, Role } from '../src/users/account-status';

const fields = (cls: new () => object, plain: object) => validateSync(plainToInstance(cls, plain)).map((e) => e.property);

describe('RejectDocumentDto', () => {
  it.each([[{}], [{ reason: '' }], [{ reason: 'abcd' }], [{ reason: '    ' }], [{ reason: 7 }], [{ reason: 'x'.repeat(501) }]])('refuses %j', (b) => {
    expect(fields(RejectDocumentDto, b)).toEqual(['reason']);
  });
  it('accepts 5+ characters and trims', () => {
    const o = plainToInstance(RejectDocumentDto, { reason: '  پنج حرف  ' });
    expect(validateSync(o)).toEqual([]);
    expect(o.reason).toBe('پنج حرف');
  });
});

describe('DocumentQueueQueryDto', () => {
  it('turns a single value into an array and strings into integers', () => {
    const o = plainToInstance(DocumentQueueQueryDto, { provinceId: 'a'.repeat(24), page: '2', pageSize: '50' });
    expect(validateSync(o)).toEqual([]);
    expect(o.provinceId).toEqual(['a'.repeat(24)]);
    expect([o.page, o.pageSize]).toEqual([2, 50]);
  });
  it.each([[{ status: 'pending_upload' }], [{ role: 'super_admin' }], [{ provinceId: ['x'] }], [{ pageSize: '101' }], [{ page: '0' }]])('refuses %j', (b) => {
    expect(fields(DocumentQueueQueryDto, b).length).toBeGreaterThan(0);
  });
});

function build(role: Role, status: AccountStatus, live: { type: string; status: string }[], setStatus = jest.fn(async () => 'pending_review')) {
  const events = { accountApproved: jest.fn(async () => undefined), accountRejected: jest.fn(async () => undefined) };
  const model = { find: () => ({ select: () => ({ lean: async () => live }) }) };
  const svc = new DocumentsService(
    model as never, {} as never, {} as never,
    { getAuthState: async () => ({ role, status }), setStatus } as never,
    {} as never, {} as never, {} as never, events as never,
  );
  return { svc, setStatus, events };
}
const UID = new Types.ObjectId().toString();

describe('DocumentsService.evaluateAccount (fakes)', () => {
  it('trainer: needs every required document approved', async () => {
    const part = build('trainer', 'pending_review', [{ type: 'profile_photo', status: 'approved' }, { type: 'national_card', status: 'uploaded' }]);
    expect(await part.svc.evaluateAccount(UID)).toBe(false);
    expect(part.setStatus).not.toHaveBeenCalled();
    const all = build('trainer', 'pending_review', ['profile_photo', 'national_card', 'coaching_certificate'].map((type) => ({ type, status: 'approved' })));
    expect(await all.svc.evaluateAccount(UID)).toBe(true);
    expect(all.setStatus).toHaveBeenCalledWith(UID, 'approved', { id: null, role: null });
    expect(all.events.accountApproved).toHaveBeenCalledTimes(1);
  });
  it('student: an uploaded photo is enough; other statuses are untouched', async () => {
    expect(await build('student', 'pending_review', [{ type: 'profile_photo', status: 'uploaded' }]).svc.evaluateAccount(UID)).toBe(true);
    for (const s of ['unverified', 'approved', 'rejected', 'suspended', 'blocked'] as AccountStatus[]) {
      const b = build('student', s, [{ type: 'profile_photo', status: 'uploaded' }]);
      expect(await b.svc.evaluateAccount(UID)).toBe(false);
      expect(b.setStatus).not.toHaveBeenCalled();
    }
  });
  it('losing the race (INVALID_STATUS_TRANSITION) is false, emits nothing and does not throw', async () => {
    const lost = jest.fn(async () => { throw new AppError('INVALID_STATUS_TRANSITION', 409); });
    const b = build('student', 'pending_review', [{ type: 'profile_photo', status: 'uploaded' }], lost as never);
    expect(await b.svc.evaluateAccount(UID)).toBe(false);
    expect(b.events.accountApproved).not.toHaveBeenCalled();
  });
  it('other errors propagate; a failing event does not undo the approval', async () => {
    const boom = jest.fn(async () => { throw new Error('db'); });
    await expect(build('student', 'pending_review', [{ type: 'profile_photo', status: 'uploaded' }], boom as never).svc.evaluateAccount(UID)).rejects.toThrow('db');
    const b = build('student', 'pending_review', [{ type: 'profile_photo', status: 'uploaded' }]);
    b.events.accountApproved.mockRejectedValueOnce(new Error('sms down'));
    expect(await b.svc.evaluateAccount(UID)).toBe(true);
  });
  it('staff roles have no documents to evaluate', async () => {
    expect(await build('users_admin', 'pending_review', []).svc.evaluateAccount(UID)).toBe(false);
  });
});
