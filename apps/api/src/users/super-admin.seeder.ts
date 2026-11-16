import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { hash } from '@node-rs/argon2';
import { User } from './user.schema.js';
import { env } from '../config/env.js';

/** Idempotently ensures the configured super admin exists. */
@Injectable()
export class SuperAdminSeeder implements OnApplicationBootstrap {
  constructor(@InjectModel(User.name) private readonly users: Model<User>) {}

  onApplicationBootstrap() {
    return this.run();
  }

  async run() {
    const { SUPER_ADMIN_MOBILE: mobile, SUPER_ADMIN_PASSWORD: password } = env();
    if (await this.users.exists({ mobile })) return;
    await this.users.create({
      mobile,
      passwordHash: await hash(password),
      firstName: 'مدیر',
      lastName: 'کل',
      roles: [{ role: 'super_admin', status: 'approved' }],
      activeRole: 'super_admin',
    });
  }
}
