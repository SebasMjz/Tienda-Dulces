import { getDb, isTauri } from './db';
import type { AuditLog } from '@/types';

let memoryAuditLogs: AuditLog[] = [];

export const auditService = {
  async getAll(): Promise<AuditLog[]> {
    if (!isTauri()) {
      return [...memoryAuditLogs];
    }
    try {
      const db = await getDb();
      const rows = await db.select<{
        id: string;
        timestamp: string;
        user: string;
        action: string;
        details: string;
        entity_type: string | null;
        entity_id: string | null;
      }[]>('SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 200');

      return rows.map((r) => ({
        id: r.id,
        timestamp: r.timestamp,
        user: r.user,
        action: r.action,
        details: r.details,
        entityType: (r.entity_type as AuditLog['entityType']) ?? undefined,
        entityId: r.entity_id ?? undefined,
      }));
    } catch (err) {
      console.error('Error al obtener registros de auditoría:', err);
      return [...memoryAuditLogs];
    }
  },

  async log(
    action: string,
    details: string,
    user: string,
    entityType?: AuditLog['entityType'],
    entityId?: string
  ): Promise<void> {
    const entry: AuditLog = {
      id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toLocaleString('es-BO'),
      user: user || 'Sistema',
      action,
      details,
      entityType,
      entityId,
    };

    memoryAuditLogs = [entry, ...memoryAuditLogs];

    if (isTauri()) {
      try {
        const db = await getDb();
        await db.execute(
          `INSERT INTO audit_logs (id, timestamp, user, action, details, entity_type, entity_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            entry.id,
            entry.timestamp,
            entry.user,
            entry.action,
            entry.details,
            entry.entityType || null,
            entry.entityId || null,
          ]
        );
      } catch (err) {
        console.error('Error al registrar auditoría en SQLite:', err);
      }
    }
  },
};
