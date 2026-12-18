import { SessionService } from '../../src/lib/session/session.service.ts';
import { sessionPool } from '../../src/lib/session/session.repository.ts';
console.info = (...args) => console.error(...args);
try {
  const service = new SessionService();
  const credentials = await Promise.all(Array.from({ length: Number(process.argv[3]) }, () => service.valid(process.argv[2], 'worker-request')));
  process.stdout.write(JSON.stringify(credentials.map(value => ({ version: value.version, userId: value.row.user_id }))));
} catch { process.exitCode = 1; }
finally { await sessionPool().end(); }
