import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { Application } from './application.schema.js';
import { User } from '../users/user.schema.js';

/**
 * Once per boot (idempotent): accounts without a national id get the one from their most recently decided approved
 * application. An id that would land on two accounts goes to neither (a warning is logged); an id another account
 * already holds is skipped. Never fails startup.
 */
@Injectable()
export class IdentityBackfill implements OnApplicationBootstrap {
  private readonly log = new Logger('IdentityBackfill');
  constructor(
    @InjectModel(Application.name) private readonly applications: Model<Application>,
    @InjectModel(User.name) private readonly users: Model<User>,
  ) {}

  async onApplicationBootstrap() {
    try {
      await this.run();
    } catch (e) {
      this.log.error(`national id backfill failed: ${String(e)}`);
    }
  }

  async run() {
    const missing = await this.users.find({ nationalId: { $exists: false } }, { _id: 1 }).lean();
    if (!missing.length) return;
    const latest = await this.applications.aggregate<{ _id: Types.ObjectId; nationalId: string; addedByCoach?: boolean }>([
      { $match: { userId: { $in: missing.map((u) => u._id) }, status: 'approved', 'data.nationalId': { $type: 'string', $ne: '' } } },
      { $sort: { decidedAt: -1, _id: -1 } },
      { $group: { _id: '$userId', nationalId: { $first: '$data.nationalId' }, addedByCoach: { $first: '$data.addedByCoach' } } },
    ]);
    const byId = new Map<string, typeof latest>();
    for (const row of latest) byId.set(row.nationalId, [...(byId.get(row.nationalId) ?? []), row]);
    for (const [nationalId, rows] of byId) {
      if (rows.length > 1) {
        this.log.warn(`national id shared by ${rows.length} accounts (${rows.map((r) => String(r._id)).join(', ')}); left unset`);
        continue;
      }
      const [row] = rows;
      try {
        await this.users.updateOne(
          { _id: row._id, nationalId: { $exists: false } },
          // An id a coach typed when creating the account was never checked against documents.
          { $set: { nationalId, identityVerified: !row.addedByCoach } },
        );
      } catch (e) {
        if ((e as { code?: number }).code !== 11000) throw e;
        this.log.warn(`national id of account ${String(row._id)} is held by another account; left unset`);
      }
    }
  }
}
