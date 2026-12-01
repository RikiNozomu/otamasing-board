import { hash, verify } from "@node-rs/argon2";

// OWASP-recommended Argon2id settings (m=19 MiB, t=2, p=1).
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

export function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  return verify(passwordHash, password);
}

/** Verified against when the username is unknown, so response time doesn't reveal which usernames exist. */
let dummyHash: Promise<string> | undefined;
export function dummyVerify(password: string): Promise<boolean> {
  dummyHash ??= hash("not-a-real-password", OPTIONS);
  return dummyHash.then((h) => verify(h, password));
}
