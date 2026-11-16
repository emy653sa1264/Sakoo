import { MockClubPaymentGateway } from '../src/pro-clubs/club-payment.gateway.js';
import { env } from '../src/config/env.js';

/** The mock confirms every payment it started without the user paying anything: it must never run in production. */
describe('MockClubPaymentGateway', () => {
  const original = env().NODE_ENV;
  afterEach(() => {
    env().NODE_ENV = original;
  });

  it('refuses to start or verify payments in production', async () => {
    const gw = new MockClubPaymentGateway();
    const { trackId } = await gw.request({ amount: 1000, orderId: 'x', description: 'd' });
    env().NODE_ENV = 'production';
    await expect(gw.request({ amount: 1000, orderId: 'y', description: 'd' })).rejects.toThrow(/production/);
    await expect(gw.verify(trackId)).rejects.toThrow(/production/);
  });
});
