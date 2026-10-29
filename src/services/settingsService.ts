import { getDb, isTauri } from './db';
import type { EnabledPayments } from '@/types';
import { ALL_PAYMENTS_ON } from '@/types';

export const settingsService = {
  async getPaymentsConfig(): Promise<EnabledPayments> {
    if (!isTauri()) {
      try {
        const raw = localStorage.getItem('sweetpos-payments');
        if (raw) return JSON.parse(raw);
      } catch {
        // fallback
      }
      return { ...ALL_PAYMENTS_ON };
    }

    try {
      const db = await getDb();
      const rows = await db.select<{ value: string }[]>(
        "SELECT value FROM app_settings WHERE key = 'enabled_payments'"
      );
      if (rows.length > 0 && rows[0].value) {
        return JSON.parse(rows[0].value);
      }
    } catch (e) {
      console.warn('Error reading payments config from db:', e);
    }
    return { ...ALL_PAYMENTS_ON };
  },

  async savePaymentsConfig(config: EnabledPayments): Promise<void> {
    if (!isTauri()) {
      try {
        localStorage.setItem('sweetpos-payments', JSON.stringify(config));
      } catch {
        // fallback
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      `INSERT INTO app_settings (key, value) VALUES ('enabled_payments', $1)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [JSON.stringify(config)]
    );
  },

  async getQrImage(): Promise<string | null> {
    if (!isTauri()) {
      try {
        return localStorage.getItem('sweetpos-qr-image');
      } catch {
        return null;
      }
    }

    try {
      const db = await getDb();
      const rows = await db.select<{ value: string }[]>(
        "SELECT value FROM app_settings WHERE key = 'qr_image'"
      );
      if (rows.length > 0) return rows[0].value;
    } catch (e) {
      console.warn('Error reading qr image from db:', e);
    }
    return null;
  },

  async saveQrImage(img: string | null): Promise<void> {
    if (!isTauri()) {
      try {
        if (img) localStorage.setItem('sweetpos-qr-image', img);
        else localStorage.removeItem('sweetpos-qr-image');
      } catch {
        // fallback
      }
      return;
    }

    const db = await getDb();
    if (img) {
      await db.execute(
        `INSERT INTO app_settings (key, value) VALUES ('qr_image', $1)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [img]
      );
    } else {
      await db.execute("DELETE FROM app_settings WHERE key = 'qr_image'");
    }
  },
};
