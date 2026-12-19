import assert from 'node:assert/strict';
import test from 'node:test';
import { callsSocketTarget } from '../lib/calls-socket-path.ts';

test('Render style address keeps the default path and WebSocket only', () => {
  assert.deepEqual(callsSocketTarget('https://ptms-api.onrender.com/api/v1'), {
    origin: 'https://ptms-api.onrender.com', path: '/socket.io', transports: ['websocket'],
  });
});

test('MIS style address uses the /ptms prefix and allows the polling fallback', () => {
  assert.deepEqual(callsSocketTarget('https://restgk.guanzongroup.com.ph/ptms/api/v1/'), {
    origin: 'https://restgk.guanzongroup.com.ph', path: '/ptms/socket.io', transports: ['polling', 'websocket'],
  });
});
