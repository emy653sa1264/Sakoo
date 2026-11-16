import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import { Message, toMessageDto } from './message.schema.js';
import { ParentLink } from '../training/training.schemas.js';
import { RosterService, type Id, oid } from '../training/roster.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AppException } from '../common/errors.js';

/** Which side of the thread the caller is on. */
export type Side = 'parent' | 'coach';

interface Peer {
  id: Types.ObjectId;
  children: { id: string; name: string }[];
}

const threadNotFound = () => new AppException('THREAD_NOT_FOUND', 'گفت‌وگو یافت نشد.', 404);
const other = (side: Side): Side => (side === 'parent' ? 'coach' : 'parent');
const field = (side: Side) => (side === 'parent' ? 'parentId' : 'coachId');
const PREVIEW = 80;

/**
 * Text messages between a parent and any (active) coach of one of their linked children. A pair may talk only
 * while that link exists; the thread is keyed by (parentId, coachId), not by child.
 */
@Injectable()
export class MessagesService {
  constructor(
    @InjectModel(Message.name) private readonly messages: Model<Message>,
    @InjectModel(ParentLink.name) private readonly links: Model<ParentLink>,
    private readonly roster: RosterService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Everyone `me` may talk to on `side`, with the children that connect them. */
  private async peers(side: Side, me: Id): Promise<Map<string, Peer>> {
    const out = new Map<string, Peer>();
    if (side === 'parent') {
      const childIds = (await this.links.find({ parentId: oid(me) }).sort({ createdAt: 1 }).lean()).map((l) => l.studentId);
      const [coaches, names] = await Promise.all([Promise.all(childIds.map((c) => this.roster.coachesOf(c))), this.roster.people(childIds, 'student')]);
      childIds.forEach((c, i) => {
        for (const coach of coaches[i]) {
          const p = out.get(String(coach)) ?? { id: coach, children: [] };
          p.children.push({ id: String(c), name: names.get(String(c))?.name ?? '' });
          out.set(String(coach), p);
        }
      });
    } else {
      const students = await this.roster.studentIdsOf(me);
      const links = await this.links.find({ studentId: { $in: students } }).sort({ createdAt: 1 }).lean();
      const names = await this.roster.people(links.map((l) => l.studentId), 'student');
      for (const l of links) {
        const p = out.get(String(l.parentId)) ?? { id: l.parentId, children: [] };
        p.children.push({ id: String(l.studentId), name: names.get(String(l.studentId))?.name ?? '' });
        out.set(String(l.parentId), p);
      }
    }
    return out;
  }

  private async peer(side: Side, me: Id, peerId: string): Promise<Peer> {
    if (!isValidObjectId(peerId)) throw threadNotFound();
    const p = (await this.peers(side, me)).get(peerId);
    if (!p) throw threadNotFound();
    return p;
  }

  private pair(side: Side, me: Id, peerId: Types.ObjectId) {
    return { [field(side)]: oid(me), [field(other(side))]: peerId };
  }

  async threads(side: Side, me: Id) {
    const peers = [...(await this.peers(side, me)).values()];
    if (!peers.length) return [];
    const mine = oid(me);
    const [names, stats] = await Promise.all([
      this.roster.people(peers.map((p) => p.id), other(side)),
      this.messages.aggregate<{ _id: Types.ObjectId; last: Message & { _id: Types.ObjectId }; unread: number }>([
        { $match: { [field(side)]: mine, [field(other(side))]: { $in: peers.map((p) => p.id) } } },
        { $sort: { _id: -1 } },
        {
          $group: {
            _id: `$${field(other(side))}`,
            last: { $first: '$$ROOT' },
            unread: { $sum: { $cond: [{ $and: [{ $eq: ['$recipientId', mine] }, { $not: ['$readAt'] }] }, 1, 0] } },
          },
        },
      ]),
    ]);
    const byPeer = new Map(stats.map((s) => [String(s._id), s]));
    return peers
      .map((p) => {
        const s = byPeer.get(String(p.id));
        return {
          peerId: String(p.id),
          peerName: names.get(String(p.id))?.name ?? '',
          children: p.children,
          unread: s?.unread ?? 0,
          lastMessage: s ? toMessageDto(s.last, mine) : null,
        };
      })
      .sort((a, b) => {
        const ta = a.lastMessage ? +new Date(a.lastMessage.createdAt) : 0;
        const tb = b.lastMessage ? +new Date(b.lastMessage.createdAt) : 0;
        return tb - ta || a.peerName.localeCompare(b.peerName, 'fa');
      });
  }

  /** Incoming messages of the thread, and their bell notifications, become read. */
  private async markThreadRead(pair: object, mine: Types.ObjectId, peerId: Id) {
    await Promise.all([
      this.messages.updateMany({ ...pair, recipientId: mine, readAt: { $exists: false } }, { $set: { readAt: new Date() } }),
      this.notifications.markReadWhere(mine, 'message_received', { senderId: String(peerId) }),
    ]);
  }

  /** One page (newest first, returned oldest → newest); opening it marks incoming messages read. */
  async thread(side: Side, me: Id, peerId: string, q: { before?: string; limit: number }) {
    const p = await this.peer(side, me, peerId);
    const mine = oid(me);
    const pair = this.pair(side, me, p.id);
    const filter = q.before ? { ...pair, _id: { $lt: oid(q.before) } } : pair;
    const [page, person] = await Promise.all([
      this.messages.find(filter).sort({ _id: -1 }).limit(q.limit + 1).lean(),
      this.roster.person(p.id, other(side)),
    ]);
    await this.markThreadRead(pair, mine, p.id);
    return {
      peer: { id: String(p.id), name: person.name, children: p.children },
      items: page.slice(0, q.limit).reverse().map((m) => toMessageDto(m, mine)),
      hasMore: page.length > q.limit,
    };
  }

  async send(side: Side, me: Id, peerId: string, body: string) {
    const p = await this.peer(side, me, peerId);
    const mine = oid(me);
    const pair = this.pair(side, me, p.id);
    const hadUnread = await this.messages.exists({ ...pair, recipientId: p.id, readAt: { $exists: false } });
    const doc = await this.messages.create({ ...pair, senderId: mine, recipientId: p.id, body });
    // Replying means the sender has seen the thread.
    await this.markThreadRead(pair, mine, p.id);
    if (!hadUnread) {
      const sender = await this.roster.person(mine, side);
      this.notifications.notifyQuietly([p.id], {
        type: 'message_received',
        title: `پیام جدید از ${sender.name}`,
        body: body.length > PREVIEW ? `${body.slice(0, PREVIEW)}…` : body,
        link: side === 'parent' ? `/coach/messages?parent=${String(mine)}` : `/parent/messages?coach=${String(mine)}`,
        data: { messageId: doc.id, senderId: String(mine) },
      });
    }
    return toMessageDto(doc.toObject(), mine);
  }

  /** Unread messages from peers the user may still talk to, across the given sides. */
  async unreadCount(me: Id, sides: Side[]) {
    const mine = oid(me);
    const or = [];
    for (const side of sides) {
      const ids = [...(await this.peers(side, me)).values()].map((p) => p.id);
      if (ids.length) or.push({ [field(side)]: mine, [field(other(side))]: { $in: ids } });
    }
    if (!or.length) return 0;
    return this.messages.countDocuments({ recipientId: mine, readAt: { $exists: false }, $or: or });
  }
}
