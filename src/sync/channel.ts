/**
 * [Person 1 — feat/sync]
 * BroadcastChannel wrapper for 60 FPS bounds sync, input forwarding,
 * and authoritative WorldSnapshot distribution.
 */

import { CHANNEL_NAME, SyncMessage } from '../shared/protocol';

export class SyncChannel {
  private channel: BroadcastChannel;

  constructor() {
    this.channel = new BroadcastChannel(CHANNEL_NAME);
  }

  send(message: SyncMessage): void {
    this.channel.postMessage(message);
  }

  subscribe(handler: (message: SyncMessage) => void): () => void {
    const listener = (event: MessageEvent<SyncMessage>) => handler(event.data);
    this.channel.addEventListener('message', listener);
    return () => this.channel.removeEventListener('message', listener);
  }

  close(): void {
    this.channel.close();
  }
}
