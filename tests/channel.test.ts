import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { SyncChannel } from '../src/sync/channel';
import type { SyncMessage } from '../src/shared/protocol';

function receiveNext(receiver: SyncChannel, send: () => void): Promise<SyncMessage> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { unsubscribe(); reject(new Error('BroadcastChannel delivery timed out')); }, 1500);
    const unsubscribe = receiver.subscribe((message) => {
      clearTimeout(timer);
      unsubscribe();
      resolve(message);
    });
    try { send(); } catch (error) { clearTimeout(timer); unsubscribe(); reject(error); }
  });
}

describe('real BroadcastChannel wrapper', { concurrency: false }, () => {
  test('delivers to another instance without delivering back to the sender', async () => {
    const sender = new SyncChannel();
    const receiver = new SyncChannel();
    let selfDeliveries = 0;
    sender.subscribe(() => { selfDeliveries += 1; });
    try {
      const message = await receiveNext(receiver, () => sender.send({ type: 'LOAD_LEVEL', levelId: 'level-1' }));
      assert.deepEqual(message, { type: 'LOAD_LEVEL', levelId: 'level-1' });
      assert.equal(selfDeliveries, 0);
    } finally { sender.close(); receiver.close(); }
  });

  test('unsubscribe removes only that subscription while other listeners keep receiving', async () => {
    const sender = new SyncChannel();
    const receiver = new SyncChannel();
    const observed: SyncMessage[] = [];
    const unsubscribe = receiver.subscribe((message) => observed.push(message));
    try {
      await receiveNext(receiver, () => sender.send({ type: 'LOAD_LEVEL', levelId: 'level-1' }));
      unsubscribe();
      unsubscribe();
      const second = await receiveNext(receiver, () => sender.send({ type: 'RESET_LEVEL' }));
      assert.deepEqual(second, { type: 'RESET_LEVEL' });
      assert.deepEqual(observed, [{ type: 'LOAD_LEVEL', levelId: 'level-1' }]);
    } finally { sender.close(); receiver.close(); }
  });

  test('messages are structured clones captured at send time', async () => {
    const sender = new SyncChannel();
    const receiver = new SyncChannel();
    const message: SyncMessage = {
      type: 'WINDOW_BOUNDS',
      payload: { mode: 'past', viewportX: 10, viewportY: 20, width: 340, height: 340, focusedAt: 100, aliveAt: 200 },
    };
    try {
      const receiving = receiveNext(receiver, () => sender.send(message));
      message.payload.viewportX = 999;
      const received = await receiving;
      assert.equal(received.type, 'WINDOW_BOUNDS');
      if (received.type !== 'WINDOW_BOUNDS') throw new Error('Unexpected message type');
      assert.equal(received.payload.viewportX, 10);
      assert.notEqual(received.payload, message.payload);
      received.payload.viewportY = 777;
      assert.equal(message.payload.viewportY, 20);
    } finally { sender.close(); receiver.close(); }
  });

  test('close stops receiving and disallows further sending', async () => {
    const sender = new SyncChannel();
    const closed = new SyncChannel();
    const observer = new SyncChannel();
    let closedDeliveries = 0;
    closed.subscribe(() => { closedDeliveries += 1; });
    try {
      closed.close();
      closed.close();
      assert.throws(() => closed.send({ type: 'RESET_LEVEL' }));
      await receiveNext(observer, () => sender.send({ type: 'RESET_LEVEL' }));
      assert.equal(closedDeliveries, 0);
    } finally { sender.close(); closed.close(); observer.close(); }
  });
});
