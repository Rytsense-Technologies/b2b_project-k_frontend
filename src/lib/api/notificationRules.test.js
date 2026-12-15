// WIRE-11: the test-email route ignores scope, so the client does not send one.
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/axios', () => ({ default: { post: vi.fn(async () => ({ data: { status_key: 'sent' } })) } }));

const { default: api } = await import('@/lib/axios');
const { notificationRulesApi } = await import('./notificationRules');

describe('notificationRulesApi.sendTest', () => {
  it('posts with no scope body', async () => {
    await notificationRulesApi.sendTest('password_changed', { scope: 'tenant', scopeId: 't-1' });
    expect(api.post).toHaveBeenLastCalledWith('/notifications/rules/password_changed/test');
  });
});
