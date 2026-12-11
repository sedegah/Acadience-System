import fs from "node:fs";
import path from "node:path";
import { db, dbFile, ROOT } from "../server/db.js";

const backupDir = path.resolve(process.env.ACADIENCE_BACKUP_DIR || path.join(ROOT, "data", "backups"));
fs.mkdirSync(backupDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const target = path.join(backupDir, `acadience-${stamp}.sqlite`);
const escaped = target.replace(/'/g, "''");

db.exec(`VACUUM INTO '${escaped}'`);

const stats = fs.statSync(target);
console.log(`Backup written: ${target} (${stats.size} bytes) from ${dbFile}`);
