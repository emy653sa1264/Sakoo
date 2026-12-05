export const OnboardingRoles = ['coach', 'student', 'parent', 'club_manager', 'seller'] as const;
export type OnboardingRole = (typeof OnboardingRoles)[number];

export interface OnboardingStep {
  key: string;
  label: string;
  /** Why it matters, shown for the next step. */
  hint: string;
  /** Where the step is done. */
  to: string;
  action: string;
  done: boolean;
}
export interface OnboardingDto {
  steps: OnboardingStep[];
}
