import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultDbPath = path.resolve(__dirname, "../data/twiggy.db");
export const DB_PATH = process.env.TWIGGY_DB_PATH
  ? path.resolve(process.env.TWIGGY_DB_PATH)
  : defaultDbPath;

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  initSchema(db);
  dbInstance = db;
  return db;
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

export function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      city TEXT NOT NULL,
      diet TEXT NOT NULL DEFAULT 'vegetarian',
      allergies_json TEXT NOT NULL DEFAULT '[]',
      avoid_traces INTEGER NOT NULL DEFAULT 1,
      preferred_spice TEXT NOT NULL DEFAULT 'spicy',
      default_budget_inr INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS addresses (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      label TEXT NOT NULL,
      line1 TEXT NOT NULL,
      area TEXT NOT NULL,
      city TEXT NOT NULL,
      pincode TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS auth_tokens (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      label TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS restaurants (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      area TEXT NOT NULL,
      cuisines_json TEXT NOT NULL,
      rating REAL NOT NULL,
      rating_count INTEGER NOT NULL,
      delivery_time_min INTEGER NOT NULL,
      delivery_fee_inr INTEGER NOT NULL,
      packaging_fee_inr INTEGER NOT NULL,
      is_pure_veg INTEGER NOT NULL DEFAULT 0,
      is_open INTEGER NOT NULL DEFAULT 1,
      price_for_two_inr INTEGER NOT NULL,
      image_url TEXT NOT NULL,
      tagline TEXT NOT NULL,
      kitchen_allergen_note TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      price_inr INTEGER NOT NULL,
      prep_time_min INTEGER NOT NULL,
      is_veg INTEGER NOT NULL,
      is_vegan INTEGER NOT NULL,
      is_jain INTEGER NOT NULL,
      contains_egg INTEGER NOT NULL DEFAULT 0,
      spice_level TEXT NOT NULL,
      allergens_json TEXT NOT NULL,
      may_contain_traces_json TEXT NOT NULL,
      ingredients_json TEXT NOT NULL,
      calories INTEGER NOT NULL,
      protein_grams INTEGER NOT NULL,
      in_stock INTEGER NOT NULL DEFAULT 1,
      rating REAL NOT NULL,
      is_bestseller INTEGER NOT NULL DEFAULT 0,
      image_url TEXT NOT NULL,
      FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS carts (
      user_id TEXT PRIMARY KEY,
      restaurant_id TEXT,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      menu_item_id TEXT NOT NULL,
      restaurant_id TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      special_instructions TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT UNIQUE,
      user_id TEXT NOT NULL,
      restaurant_id TEXT NOT NULL,
      restaurant_name TEXT NOT NULL,
      restaurant_city TEXT NOT NULL,
      address_json TEXT NOT NULL,
      status TEXT NOT NULL,
      items_json TEXT NOT NULL,
      pricing_json TEXT NOT NULL,
      eta_min INTEGER NOT NULL,
      rider_name TEXT,
      rider_phone TEXT,
      safety_attestation_json TEXT NOT NULL,
      timeline_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);
}
