import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import type { CommissionHistoryItem, CommissionOverrideDto, CommissionOverrideScope, CommissionPlatformInput, CommissionSettingsDto } from '@seko/shared';
import { Space } from '../spaces/space.schema.js';
import { User } from '../users/user.schema.js';
import { SettingsService } from '../settings/settings.module.js';
import { AuditService } from '../audit/audit.service.js';
import { AppException } from '../common/errors.js';
import { CommissionOverride } from './earnings.schema.js';

const notFound = (what: string) => new AppException('NOT_FOUND', `${what} پیدا نشد.`, 404);
const SPLIT_RULE = /^(spaces\.commission|revenue\.|coachShare)/;
type Actor = { id: string; role: string };

@Injectable()
export class CommissionService {
  constructor(
    @InjectModel(CommissionOverride.name) private readonly overrides: Model<CommissionOverride>,
    @InjectModel(Space.name) private readonly spaces: Model<Space>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  async get(): Promise<CommissionSettingsDto> {
    const s = await this.settings.get();
    const rows = await this.overrides.find({}).sort({ updatedAt: -1 }).lean();
    const spaceIds = rows.filter((r) => r.scope === 'space').map((r) => r.targetId);
    const ownerIds = rows.filter((r) => r.scope === 'owner').map((r) => r.targetId);
    const [spaces, owners, ownerSpaces] = await Promise.all([
      this.spaces.find({ _id: { $in: spaceIds } }).select({ name: 1 }).lean(),
      this.users.find({ _id: { $in: ownerIds } }).select({ firstName: 1, lastName: 1 }).lean(),
      this.spaces.find({ ownerId: { $in: ownerIds } }).select({ ownerId: 1, clubName: 1 }).lean(),
    ]);
    const name = (r: (typeof rows)[number]) => {
      if (r.scope === 'space') return spaces.find((x) => x._id.equals(r.targetId))?.name ?? '-';
      const club = ownerSpaces.find((x) => x.ownerId.equals(r.targetId))?.clubName;
      const u = owners.find((x) => x._id.equals(r.targetId));
      return club ?? ([u?.firstName, u?.lastName].filter(Boolean).join(' ') || '-');
    };
    const overrides: CommissionOverrideDto[] = rows.map((r) => ({ scope: r.scope, targetId: String(r.targetId), targetName: name(r), percent: r.percent, updatedAt: r.updatedAt.toISOString() }));
    return { percent: s.spaces.commissionPercent, basis: s.spaces.commissionBasis, overrides };
  }

  /** Platform percent / basis. Goes through the settings service, which writes the audit row. */
  async setPlatform(input: CommissionPlatformInput, actor: Actor): Promise<CommissionSettingsDto> {
    const spaces: Record<string, unknown> = {};
    if (input.percent !== undefined) spaces.commissionPercent = input.percent;
    if (input.basis !== undefined) spaces.commissionBasis = input.basis;
    if (Object.keys(spaces).length) await this.settings.update({ spaces } as never, actor);
    return this.get();
  }

  private async assertTarget(scope: CommissionOverrideScope, id: string): Promise<Types.ObjectId> {
    if (!isValidObjectId(id)) throw notFound(scope === 'space' ? 'فضا' : 'مالک');
    const oid = new Types.ObjectId(id);
    if (scope === 'space') {
      if (!(await this.spaces.exists({ _id: oid }))) throw notFound('فضا');
    } else if (!(await this.spaces.exists({ ownerId: oid })) && !(await this.users.exists({ _id: oid, roles: { $elemMatch: { role: { $in: ['club_manager', 'coach'] }, status: 'approved' } } }))) {
      throw notFound('مالک');
    }
    return oid;
  }

  async setOverride(scope: CommissionOverrideScope, id: string, percent: number, actor: Actor): Promise<CommissionSettingsDto> {
    const targetId = await this.assertTarget(scope, id);
    const before = await this.overrides.findOne({ scope, targetId }).lean();
    await this.overrides.updateOne({ scope, targetId }, { $set: { percent } }, { upsert: true });
    if (before?.percent !== percent) {
      await this.audit.record({ actorId: actor.id, actorRole: actor.role, action: 'commission.override.set', entity: 'commission', entityId: `${scope}:${id}`, changes: { percent: { before: before?.percent ?? null, after: percent } } });
    }
    return this.get();
  }

  async clearOverride(scope: CommissionOverrideScope, id: string, actor: Actor): Promise<CommissionSettingsDto> {
    if (!isValidObjectId(id)) throw notFound('پیکربندی');
    const before = await this.overrides.findOneAndDelete({ scope, targetId: new Types.ObjectId(id) }).lean();
    if (before) {
      await this.audit.record({ actorId: actor.id, actorRole: actor.role, action: 'commission.override.clear', entity: 'commission', entityId: `${scope}:${id}`, changes: { percent: { before: before.percent, after: null } } });
    }
    return this.get();
  }

  /** Commission-related audit rows: override changes plus every change of the split rules. */
  async history(limit = 50): Promise<CommissionHistoryItem[]> {
    const [own, platform] = await Promise.all([this.audit.list({ entity: 'commission', limit: 200 }), this.audit.list({ entity: 'settings', limit: 200 })]);
    const ours = platform.filter((r) => Object.keys(r.changes).some((k) => SPLIT_RULE.test(k)));
    return [...own, ...ours]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit)
      .map((r) => ({ id: r.id, actorId: r.actorId, action: r.action, changes: r.changes, createdAt: r.createdAt.toISOString() }));
  }
}
