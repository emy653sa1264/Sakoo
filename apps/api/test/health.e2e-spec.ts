import { createTestApp, TestApp } from './test-app.js';

describe('health', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });

  it('GET /api/v1/health reports mongo and redis up', async () => {
    const res = await t.http().get('/api/v1/health').expect(200);
    expect(res.body).toEqual({ mongo: 'up', redis: 'up' });
  });
});
