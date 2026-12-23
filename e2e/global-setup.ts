import { execSync } from 'node:child_process';

/** Fresh, deterministic data for every run (isolated E2E database). */
export default function globalSetup() {
  const db = process.env.E2E_DB ?? 'physio360_e2e';
  // migrate:fresh wipes the database: never the development one (.env DB_DATABASE).
  if (db === 'physio360') throw new Error('E2E_DB=physio360 is the development database. Use physio360_e2e or physio360_test.');
  execSync('php artisan migrate:fresh --seed --force', {
    cwd: '../physio-360-backend',
    stdio: 'inherit',
    env: { ...process.env, DB_DATABASE: db, APP_ENV: 'local', MAIL_MAILER: 'array', QUEUE_CONNECTION: 'sync' },
  });
}
