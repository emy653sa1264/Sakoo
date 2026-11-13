import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { PanelController } from './panel.controller';

@Module({ imports: [UsersModule], controllers: [PanelController] })
export class PanelModule {}
