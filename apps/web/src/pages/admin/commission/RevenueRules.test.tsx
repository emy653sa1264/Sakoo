import { DEFAULT_REVENUE_SETTINGS } from '@seko/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RevenueRules } from './RevenueRules';

const save = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock('@/features/admin/platform-api', () => ({
  saveSettings: save,
  fetchSettings: async () => ({ revenue: DEFAULT_REVENUE_SETTINGS, coachShare: { club_fee: { enabled: false, mode: 'percent', value: 10 }, shop_order: { enabled: true, mode: 'percent', value: 10 } } }),
}));

describe('RevenueRules', () => {
  it('works out the platform share, blocks more than 100% and saves the coach club share with the rest', async () => {
    render(<QueryClientProvider client={new QueryClient()}><RevenueRules /></QueryClientProvider>);
    const coach = await screen.findByLabelText('سهم مربی: عضویت کلوب حرفه‌ای');
    const row = coach.closest('tr')!;
    const button = screen.getByRole('button', { name: 'ذخیرهٔ سهم‌ها' });
    fireEvent.change(coach, { target: { value: '80' } });
    expect(within(row).getByText('بیش از ۱۰۰٪')).toBeTruthy();
    expect(button).toHaveProperty('disabled', true);
    fireEvent.change(coach, { target: { value: '۱۰' } });
    expect(within(row).getByText('۶۰٪')).toBeTruthy();
    fireEvent.click(button);
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]).toMatchObject([{ revenue: { clubJudgesPercent: 30, competitionCoachPercent: null, platformCompetitionCoachPercent: 15, parentsCoachPercent: 85, leagueCoachPercent: 0 }, coachShare: { club_fee: { enabled: true, mode: 'percent', value: 10 } } }]);
  });
});
