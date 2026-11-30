import * as argon2 from "argon2";
import * as bcrypt from "bcryptjs";

export async function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 4,
  });
}

export async function verifyPassword(
  plain: string,
  storedHash: string,
): Promise<{ valid: boolean; needsRehash: boolean }> {
  if (storedHash.startsWith("$argon2")) {
    const valid = await argon2.verify(storedHash, plain).catch(() => false);
    return {
      valid,
      needsRehash: valid ? argon2.needsRehash(storedHash) : false,
    };
  }
  if (
    storedHash.startsWith("$2a$") ||
    storedHash.startsWith("$2b$") ||
    storedHash.startsWith("$2y$")
  ) {
    const valid = await bcrypt.compare(plain, storedHash).catch(() => false);
    return { valid, needsRehash: valid };
  }
  return { valid: false, needsRehash: false };
}
