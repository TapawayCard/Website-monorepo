import crypto from "crypto";
import bcrypt from "bcryptjs";

export function hashPassword(plain: string) {
  return bcrypt.hash(plain, 10);
}

export function verifyPassword(plain: string, hash: string) {
  return bcrypt.compare(plain, hash);
}

// A real bcrypt hash (same cost as user hashes) of a random throwaway string,
// generated once at startup. Comparing against it when an email has no account
// makes "no such user" take as long as "wrong password", so response timing
// can't reveal which emails are registered.
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString("hex"), 10);
export async function burnPasswordCheck(plain: string) {
  await bcrypt.compare(plain, DUMMY_HASH).catch(() => false);
}
