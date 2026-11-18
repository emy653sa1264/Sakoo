import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Space, SpaceSchema } from './space.schema.js';
import { SportClub, SportClubSchema } from '../sport-clubs/sport-club.schema.js';
import { FilesModule } from '../files/files.controller.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { BookingsModule } from '../bookings/bookings.module.js';
import { ReferenceModule } from '../reference/reference.controller.js';
import { SpacesService } from './spaces.service.js';
import { OwnerSpacesController } from './owner-spaces.controller.js';
import { AdminSpacesController } from './admin-spaces.controller.js';
import { PublicSpacesController } from './public-spaces.controller.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Space.name, schema: SpaceSchema },
      { name: SportClub.name, schema: SportClubSchema },
    ]),
    FilesModule,
    NotificationsModule,
    ReferenceModule,
    BookingsModule,
  ],
  providers: [SpacesService],
  // Owner routes (`spaces/mine`) are registered before the public `spaces/:id` so `mine` is never taken as an id.
  controllers: [OwnerSpacesController, AdminSpacesController, PublicSpacesController],
  exports: [SpacesService],
})
export class SpacesModule {}
