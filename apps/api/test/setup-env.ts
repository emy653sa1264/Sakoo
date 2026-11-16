import { fileURLToPath } from 'node:url';

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = `mongodb://localhost:27017/${process.env.TEST_MONGO_DB ?? 'seko_test'}`;
process.env.REDIS_URL = `redis://localhost:6379/${process.env.TEST_REDIS_DB ?? '15'}`;
process.env.JWT_ACCESS_SECRET = 'test-access-secret-0123456789abcdef0123';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-0123456789abcdef012';
process.env.UPLOAD_DIR = fileURLToPath(new URL('./.uploads', import.meta.url));
process.env.SUPER_ADMIN_MOBILE = '09120000000';
process.env.SUPER_ADMIN_PASSWORD = 'Admin@1234';
process.env.WEB_ORIGIN = 'http://localhost:5173';
