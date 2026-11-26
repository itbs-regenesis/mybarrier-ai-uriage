import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { sql as dsql } from 'drizzle-orm';
import { hashPassword, MIN_PASSWORD_LENGTH } from '../src/server/auth/passwords';
import { auditLog, users } from '../src/server/db/schema';
import { uuidv7 } from '../src/domain/uuid';
import { arg, scriptDb } from './lib/db';

/**
 * Creates the first admin account (or resets its password with --reset).
 *   npm run admin:create -- --username admin --name "Admin Regenesis"
 * The password is read from ADMIN_PASSWORD or typed interactively (hidden). It is never hard-coded,
 * printed, or logged.
 */

async function promptHidden(question: string): Promise<string> {
  let muted = false;
  const out = new Writable({
    write(chunk, _enc, cb) {
      if (!muted) process.stdout.write(chunk);
      cb();
    },
  });
  const rl = createInterface({ input: process.stdin, output: out, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    muted = true;
  });
}

async function main() {
  const username = arg('username') ?? process.env.ADMIN_USERNAME;
  const displayName = arg('name') ?? process.env.ADMIN_NAME ?? username;
  if (!username || !/^[a-zA-Z0-9._-]{3,64}$/.test(username))
    throw new Error('Give --username (3 to 64 letters, digits, dot, dash, underscore)');
  let password = process.env.ADMIN_PASSWORD;
  if (!password) {
    password = await promptHidden(`Password for ${username} (at least ${MIN_PASSWORD_LENGTH} characters): `);
    const again = await promptHidden('Repeat the password: ');
    if (again !== password) throw new Error('Passwords do not match');
  }
  const passwordHash = await hashPassword(password);
  const { sql, db } = scriptDb('app');
  try {
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(dsql`lower(${users.username}) = ${username.toLowerCase()}`);
    if (existing[0]) {
      if (!process.argv.includes('--reset'))
        throw new Error('User exists; pass --reset to set a new password');
      await db
        .update(users)
        .set({ passwordHash, role: 'admin', active: true })
        .where(dsql`id = ${existing[0].id}`);
      await db.insert(auditLog).values({
        actorId: null,
        action: 'user.admin_reset_cli',
        targetType: 'user',
        targetId: existing[0].id,
      });
      console.log(JSON.stringify({ event: 'admin.reset', status: 'ok', username }));
    } else {
      const id = uuidv7();
      await db.insert(users).values({ id, username, displayName: displayName!, role: 'admin', passwordHash });
      await db
        .insert(auditLog)
        .values({ actorId: null, action: 'user.admin_create_cli', targetType: 'user', targetId: id });
      console.log(JSON.stringify({ event: 'admin.create', status: 'ok', username }));
    }
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(
    JSON.stringify({ event: 'admin.create', status: 'failed', message: String(err?.message ?? err) }),
  );
  process.exit(1);
});
