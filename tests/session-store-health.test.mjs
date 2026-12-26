import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sessionStoreFailure, sessionStoreStatus } from '../src/lib/session/store-diagnostics.mjs';

const names = ['id_hash', 'user_id', 'access_token', 'refresh_token', 'access_expires_at', 'access_refresh_at',
  'expires_at', 'refresh_state', 'credential_version', 'refresh_attempt_id', 'refresh_deadline', 'failure_reason', 'updated_at'];
const columns = names.map(column_name => ({ column_name, is_nullable: 'YES' }));
function pool(rows, allowed = true) {
  return { async query(sql) { return { rows: sql.includes('information_schema.columns') ? rows : [{ allowed }] }; } };
}

test('readiness rejects legacy backend_session_id NOT NULL before a login insert', async () => {
  assert.deepEqual(await sessionStoreStatus(pool([...columns, { column_name: 'backend_session_id', is_nullable: 'NO' }])),
    { ready: false, reason: 'SessionSchemaUpgradeRequired' });
  assert.equal((await sessionStoreStatus(pool([...columns, { column_name: 'backend_session_id', is_nullable: 'YES' }]))).ready, true);
  assert.equal((await sessionStoreStatus(pool(columns))).ready, true);
});

test('readiness rejects missing table/columns and insufficient runtime privileges', async () => {
  assert.equal((await sessionStoreStatus(pool([]))).reason, 'SessionSchemaUpgradeRequired');
  assert.equal((await sessionStoreStatus(pool(columns.slice(1)))).ready, false);
  assert.equal((await sessionStoreStatus(pool(columns, false))).reason, 'SessionStorePermissionDenied');
});

test('database failures use fixed diagnostics and discard sensitive failed-row detail', async () => {
  const error = { code: '23502', column: 'backend_session_id', message: 'secret-jwt', detail: 'secret-password' };
  assert.equal(sessionStoreFailure(error), 'SessionSchemaUpgradeRequired');
  assert.equal(sessionStoreFailure({ code: '42501' }), 'SessionStorePermissionDenied');
  assert.equal(sessionStoreFailure({ code: '28P01' }), 'SessionStoreAuthenticationFailed');
  assert.equal(sessionStoreFailure({ code: 'ECONNREFUSED' }), 'SessionStoreUnavailable');
  assert.deepEqual(await sessionStoreStatus({ query: async () => { throw error; } }),
    { ready: false, reason: 'SessionSchemaUpgradeRequired' });
});
