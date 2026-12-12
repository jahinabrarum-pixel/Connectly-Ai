import test from 'node:test';
import assert from 'node:assert/strict';
import { io as ioClient } from 'socket.io-client';
import { createConnectlyServer } from './app';

test('Express API and Socket.IO reject unauthenticated requests', async () => {
  const { httpServer, io } = createConnectlyServer();

  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = httpServer.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Health endpoint succeeds
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as { ok: boolean };
    assert.equal(healthJson.ok, true);

    // 2. Protected session endpoint rejects missing token
    const sessionRes = await fetch(`${baseUrl}/api/auth/session`);
    assert.equal(sessionRes.status, 401);

    // 3. Socket.IO rejects missing token
    const missingTokenErr = await new Promise<string>((resolve) => {
      const s = ioClient(baseUrl, {
        transports: ['websocket'],
        reconnection: false,
      });
      s.on('connect_error', (err) => {
        s.close();
        resolve(err.message);
      });
      s.on('connect', () => {
        s.close();
        resolve('UNEXPECTED_CONNECT');
      });
    });
    assert.equal(missingTokenErr, 'Authentication token is required.');

    // 4. Socket.IO rejects bogus token
    const badTokenErr = await new Promise<string>((resolve) => {
      const s = ioClient(baseUrl, {
        transports: ['websocket'],
        reconnection: false,
        auth: { token: 'invalid.jwt.token' },
      });
      s.on('connect_error', (err) => {
        s.close();
        resolve(err.message);
      });
      s.on('connect', () => {
        s.close();
        resolve('UNEXPECTED_CONNECT');
      });
    });
    assert.equal(
      badTokenErr,
      'Unauthorized: invalid or expired Firebase ID token.'
    );
  } finally {
    await new Promise<void>((resolve) => io.close(() => resolve()));
    httpServer.close();
  }
});
