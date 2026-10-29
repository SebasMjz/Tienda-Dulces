import { getDb, isTauri } from './db';
import type { User } from '@/types';

let memoryUsers: User[] = [
  {
    id: 'u_admin',
    name: 'Administrador',
    username: 'admin',
    password: 'admin123',
    role: 'Administrador',
    branch: 'Sucursal Cochabamba - Tiquipaya',
    cashRegister: 'Todas',
    active: true,
    lastLogin: '',
    avatarColor: 'from-brand-500 to-accent-600',
  },
];

export const userService = {
  async getAll(): Promise<User[]> {
    if (!isTauri()) {
      return [...memoryUsers];
    }
    try {
      const db = await getDb();
      const rows = await db.select<{
        id: string;
        name: string;
        username: string;
        password: string;
        role: string;
        branch: string;
        cash_register: string;
        active: number;
        last_login: string;
        avatar_color: string;
      }[]>('SELECT * FROM users ORDER BY name ASC');

      if (!rows || rows.length === 0) {
        // Si no hay usuarios en la BD, reinsertar y retornar el admin por defecto
        try {
          await db.execute(
            `INSERT OR IGNORE INTO users (id, name, username, password, role, branch, cash_register, active, last_login, avatar_color)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
            [
              'u_admin',
              'Administrador',
              'admin',
              'admin123',
              'Administrador',
              'Sucursal Cochabamba - Tiquipaya',
              'Todas',
              1,
              '',
              'from-brand-500 to-accent-600',
            ]
          );
        } catch (e) {
          console.warn('No se pudo reinsertar admin por defecto:', e);
        }
        return [...memoryUsers];
      }

      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        username: r.username,
        password: r.password,
        role: r.role as User['role'],
        branch: r.branch,
        cashRegister: r.cash_register,
        active: Boolean(r.active),
        lastLogin: r.last_login || '',
        avatarColor: r.avatar_color || 'from-brand-500 to-accent-600',
      }));
    } catch (err) {
      console.error('Error cargando usuarios desde SQLite:', err);
      return [...memoryUsers];
    }
  },

  async save(user: User): Promise<void> {
    if (!isTauri()) {
      const idx = memoryUsers.findIndex((u) => u.id === user.id);
      if (idx >= 0) memoryUsers[idx] = user;
      else memoryUsers.push(user);
      return;
    }

    const db = await getDb();
    await db.execute(
      `INSERT INTO users (id, name, username, password, role, branch, cash_register, active, last_login, avatar_color)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         username = excluded.username,
         password = excluded.password,
         role = excluded.role,
         branch = excluded.branch,
         cash_register = excluded.cash_register,
         active = excluded.active,
         last_login = excluded.last_login,
         avatar_color = excluded.avatar_color`,
      [
        user.id,
        user.name,
        user.username,
        user.password,
        user.role,
        user.branch,
        user.cashRegister,
        user.active ? 1 : 0,
        user.lastLogin,
        user.avatarColor,
      ]
    );
  },

  async updateLastLogin(userId: string, timestamp: string): Promise<void> {
    if (!isTauri()) {
      memoryUsers = memoryUsers.map((u) => (u.id === userId ? { ...u, lastLogin: timestamp } : u));
      return;
    }

    const db = await getDb();
    await db.execute('UPDATE users SET last_login = $1 WHERE id = $2', [timestamp, userId]);
  },

  async delete(userId: string): Promise<void> {
    if (!isTauri()) {
      memoryUsers = memoryUsers.filter((u) => u.id !== userId);
      return;
    }

    const db = await getDb();
    await db.execute('DELETE FROM users WHERE id = $1', [userId]);
  },
};
