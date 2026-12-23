import { CoachShareKinds, PERCENT_TOTAL_ERROR, percentTotal, type CoachShareKind, type CoachShareRule } from '@seko/shared';
import { AppException } from '../common/errors.js';

type Rules = Partial<Record<CoachShareKind, CoachShareRule>>;

/** Refuses a configuration whose percent shares for one purchase kind add up to more than 100%. */
export function assertPercentRoom(coach: Rules | undefined, beneficiaries: { active: boolean; rules?: Rules }[], judgesPercent = 0) {
  for (const kind of CoachShareKinds) {
    if (percentTotal(kind, coach, beneficiaries, judgesPercent) > 100) throw new AppException('SHARE_TOTAL_EXCEEDED', PERCENT_TOTAL_ERROR, 400);
  }
}
