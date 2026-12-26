import { required } from './test-utils';
// Tests for remote feedback delivery (Web3Forms POST) and the offline retry queue.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { FeedbackCollector } from '../../src/analytics/feedback';

const validFeedback = { rating: 5, category: 'general', comment: 'Great app', allowContact: false };

describe('FeedbackCollector — remote delivery', () => {
  let collector: FeedbackCollector;

  beforeEach(() => {
    localStorage.clear();
    collector = new FeedbackCollector();
    global.fetch = vi.fn<typeof fetch>(async () => Response.json({ success: true }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not POST when no access key is configured', async () => {
    collector.remoteAccessKey = '';
    collector.submitFeedback({ ...validFeedback });
    await Promise.resolve();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('POSTs to the configured endpoint with the expected payload', async () => {
    collector.remoteAccessKey = 'test-key';
    const fb = collector.submitFeedback({ ...validFeedback });
    await collector.sendToRemote(fb); // deterministic await

    expect(global.fetch).toHaveBeenCalled();
    const [url, opts] = vi.mocked(global.fetch).mock.calls[0];
    expect(url).toBe('https://api.web3forms.com/submit');
    const rawBody = required(opts).body;
    if (typeof rawBody !== 'string') throw new Error('Expected JSON request body');
    const body = JSON.parse(rawBody);
    expect(body.access_key).toBe('test-key');
    // The payload reflects the stored (sanitized) values.
    expect(body.rating).toBe(fb.rating);
    expect(body.category).toBe(fb.category);
    expect(body.subject).toContain('ProfitPath Feedback');
  });

  it('never sends or stores the address query or hash, which can hold a shared scenario', () => {
    collector.remoteAccessKey = 'test-key';
    collector.submitFeedback({ ...validFeedback, url: 'https://example.test/app/?scenario=SECRET_PRICES&name=Client#SECRET_HASH' });

    const rawBody = required(vi.mocked(global.fetch).mock.calls[0][1]).body;
    if (typeof rawBody !== 'string') throw new Error('Expected JSON request body');
    expect(JSON.parse(rawBody).page).toBe('https://example.test/app/');
    expect(rawBody + JSON.stringify(collector.getAllFeedback())).not.toMatch(/SECRET|Client/);
  });

  it('marks the stored item synced after a successful send', async () => {
    collector.remoteAccessKey = 'test-key';
    const fb = collector.submitFeedback({ ...validFeedback });
    await collector.sendToRemote(fb);
    const stored = collector.getAllFeedback().find((f) => f.id === fb.id);
    expect(required(stored).synced).toBe(true);
  });

  it('leaves the item unsynced when the endpoint fails, and retries on flush', async () => {
    collector.remoteAccessKey = 'test-key';
    global.fetch = vi.fn<typeof fetch>(async () => Response.json({ success: false, message: 'nope' }, { status: 400 }));
    const fb = collector.submitFeedback({ ...validFeedback });
    await collector.sendToRemote(fb);
    expect(required(collector.getAllFeedback().find((f) => f.id === fb.id)).synced).toBe(false);

    // Endpoint recovers; flush should re-deliver the queued item.
    global.fetch = vi.fn<typeof fetch>(async () => Response.json({ success: true }));
    collector.flushUnsyncedFeedback();
    await Promise.resolve();
    await Promise.resolve();
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});
