import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import app from './app.js';
import { pingDatabase } from './config/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const PORT = Number(process.env.PORT || 4000);

async function start() {
  try {
    await pingDatabase();
    app.listen(PORT, () => {
      console.log(`KINETIC ERP API listening on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('Failed to connect to MySQL:', err);
    process.exit(1);
  }
}

start();
