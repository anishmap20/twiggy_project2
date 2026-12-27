import crypto from "node:crypto";
import { getDb } from "./db.js";
import type { Allergen, City, Diet, SpiceLevel, UserAddress, UserProfile } from "@twiggy/shared";

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 32).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(":");
  if (!salt || !key) return false;
  const hash = crypto.scryptSync(password, salt, 32).toString("hex");
  return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(key, "hex"));
}

export function createToken(userId: string, label = "API Session"): string {
  const db = getDb();
  const token = `twg_${crypto.randomBytes(20).toString("hex")}`;
  db.prepare(
    "INSERT INTO auth_tokens (token, user_id, label, created_at) VALUES (?, ?, ?, ?)"
  ).run(token, userId, label, new Date().toISOString());
  return token;
}

export function getUserByToken(token: string): UserProfile | null {
  if (!token) return null;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.* FROM auth_tokens t
       JOIN users u ON u.id = t.user_id
       WHERE t.token = ?`
    )
    .get(token) as Record<string, unknown> | undefined;
  if (!row) return null;
  return mapUserRow(row);
}

export function getUserById(userId: string): UserProfile | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;
  return mapUserRow(row);
}

export function getUserByEmail(email: string): { user: UserProfile; passwordHash: string } | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM users WHERE lower(email) = lower(?)").get(email) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;
  return {
    user: mapUserRow(row),
    passwordHash: String(row.password_hash),
  };
}

export function mapUserRow(row: Record<string, unknown>): UserProfile {
  const db = getDb();
  const addressRows = db
    .prepare("SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC")
    .all(String(row.id)) as Array<Record<string, unknown>>;

  const addresses: UserAddress[] = addressRows.map((a) => ({
    id: String(a.id),
    label: String(a.label),
    line1: String(a.line1),
    area: String(a.area),
    city: String(a.city) as City,
    pincode: String(a.pincode),
    isDefault: Boolean(a.is_default),
  }));

  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    city: String(row.city) as City,
    diet: String(row.diet) as Diet,
    allergies: JSON.parse(String(row.allergies_json)) as Allergen[],
    avoidTraces: Boolean(row.avoid_traces),
    preferredSpice: String(row.preferred_spice) as SpiceLevel,
    defaultBudgetInr: row.default_budget_inr ? Number(row.default_budget_inr) : undefined,
    addresses,
    createdAt: String(row.created_at),
  };
}

export function listDemoAccounts(): Array<{
  id: string;
  name: string;
  email: string;
  city: City;
  diet: Diet;
  allergies: Allergen[];
  token: string;
}> {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.city, u.diet, u.allergies_json,
              (SELECT t.token FROM auth_tokens t WHERE t.user_id = u.id ORDER BY t.created_at ASC LIMIT 1) AS token
       FROM users u
       WHERE u.email IN ('aarav@twiggy.in', 'priya@twiggy.in', 'rohan@twiggy.in')
       ORDER BY u.email ASC`
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    email: String(r.email),
    city: String(r.city) as City,
    diet: String(r.diet) as Diet,
    allergies: JSON.parse(String(r.allergies_json)) as Allergen[],
    token: String(r.token ?? ""),
  }));
}
