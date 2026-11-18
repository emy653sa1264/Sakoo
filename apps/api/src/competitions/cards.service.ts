import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types } from 'mongoose';
import { rankLabel } from '@seko/shared';
import type { AthleteCardDto, CardVerifyDto } from '@seko/shared';
import { AthleteCard, type AthleteCardDocument, Competition, type CompetitionRegistrationDocument } from './competition.schema.js';
import { isDup } from './competitions.helpers.js';
import { env } from '../config/env.js';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(randomBytes(10), (b) => ALPHABET[b % ALPHABET.length]).join('');

@Injectable()
export class CardsService {
  constructor(
    @InjectModel(AthleteCard.name) private readonly cards: Model<AthleteCard>,
    @InjectModel(Competition.name) private readonly competitions: Model<Competition>,
  ) {}

  toDto(c: AthleteCardDocument): AthleteCardDto {
    return {
      code: c.code,
      qrPayload: `${env().WEB_ORIGIN}/competitions/verify/${c.code}`,
      status: c.status,
      competitionId: String(c.competitionId),
      competitionTitle: c.competitionTitle,
      eventDate: c.eventDate,
      venue: c.venue,
      athleteName: c.athleteName,
      ...(c.clubName ? { clubName: c.clubName } : {}),
      ...(c.categoryLabel ? { categoryLabel: c.categoryLabel } : {}),
      bibNumber: c.bibNumber,
      ...(c.result ? { result: { rank: c.result.rank, label: c.result.label } } : {}),
      issuedAt: c.issuedAt.toISOString(),
    };
  }

  /** Issues (or re-activates) the card of a paid registration; returns the card with the bib number. Idempotent. */
  async issue(reg: CompetitionRegistrationDocument, comp: { _id: Types.ObjectId; title: string; eventDate: string; venue: string }): Promise<AthleteCardDocument> {
    const existing = await this.cards.findOne({ registrationId: reg._id });
    if (existing) {
      const fresh = await this.cards.findOneAndUpdate(
        { _id: existing._id },
        { $set: { status: 'active', athleteName: reg.athleteName, clubName: reg.clubName, categoryLabel: reg.categoryLabel } },
        { returnDocument: 'after' },
      );
      return fresh!;
    }
    // Atomic sequence per competition; a lost race wastes a number but never duplicates one.
    const seq = await this.competitions.findOneAndUpdate({ _id: comp._id }, { $inc: { bibCounter: 1 } }, { returnDocument: 'after' }).lean();
    const bib = reg.bibNumber ?? (seq?.bibCounter ?? 1) + 100;
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.cards.create({
          code: newCode(),
          registrationId: reg._id,
          competitionId: reg.competitionId,
          athleteId: reg.athleteId,
          payerId: reg.payerId,
          athleteName: reg.athleteName,
          clubName: reg.clubName,
          competitionTitle: comp.title,
          eventDate: comp.eventDate,
          venue: comp.venue,
          categoryLabel: reg.categoryLabel,
          bibNumber: bib,
          status: 'active',
        });
      } catch (e) {
        if (!isDup(e)) throw e;
        const again = await this.cards.findOne({ registrationId: reg._id });
        if (again) return again; // a parallel issuer won
        if (attempt > 5) throw e;
      }
    }
  }

  async syncLabel(registrationId: Types.ObjectId, categoryLabel: string | undefined) {
    await this.cards.updateOne({ registrationId }, categoryLabel ? { $set: { categoryLabel } } : { $unset: { categoryLabel: '' } });
  }

  async revoke(registrationId: Types.ObjectId) {
    await this.cards.updateOne({ registrationId }, { $set: { status: 'revoked' } });
  }

  async setResult(registrationId: Types.ObjectId, rank: number) {
    await this.cards.updateOne({ registrationId, status: 'active' }, { $set: { result: { rank, label: rankLabel(rank) } } });
  }

  async mine(userId: Types.ObjectId): Promise<AthleteCardDto[]> {
    const rows = await this.cards.find({ $or: [{ athleteId: userId }, { payerId: userId }], status: 'active' }).sort({ issuedAt: -1 }).exec();
    return rows.map((c) => this.toDto(c));
  }

  /** Public: reveals only the name, the competition and the result. */
  async verify(code: string): Promise<CardVerifyDto> {
    if (!/^[A-Z0-9]{10}$/.test(code)) return { valid: false };
    const c = await this.cards.findOne({ code, status: 'active' }).lean();
    if (!c) return { valid: false };
    return { valid: true, name: c.athleteName, competition: c.competitionTitle, ...(c.result ? { result: { rank: c.result.rank, label: c.result.label } } : {}) };
  }
}
