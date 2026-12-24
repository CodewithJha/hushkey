import { describe, expect, it } from 'vitest';
import { lanAddress, startPhoneAlert } from '../electron/phoneAlert';

describe('phone alert page', () => {
  it('tells only the holder of the link whether help is wanted', async () => {
    let since: number | null = null;
    const alert = (await startPhoneAlert(() => since, '127.0.0.1'))!;
    try {
      expect(await (await fetch(alert.url)).text()).toContain('Turn on alerts');
      expect(await (await fetch(alert.url + 'state')).json()).toEqual({ helpSince: null });
      since = 123;
      expect(await (await fetch(alert.url + 'state')).json()).toEqual({ helpSince: 123 });
      const origin = new URL(alert.url).origin;
      expect((await fetch(origin + '/state')).status).toBe(404);
      expect((await fetch(origin + '/wrong/state')).status).toBe(404);
      expect((await fetch(alert.url + 'state', { method: 'POST' })).status).toBe(404);
    } finally {
      await alert.close();
    }
  });

  it('picks a real network address, and none when offline', () => {
    const lo = { family: 'IPv4' as const, internal: true, address: '127.0.0.1', netmask: '', mac: '', cidr: null };
    expect(lanAddress({ lo: [lo] })).toBeNull();
    expect(lanAddress({ lo: [lo], en0: [{ ...lo, internal: false, address: '192.168.1.20' }] })).toBe('192.168.1.20');
  });
});
