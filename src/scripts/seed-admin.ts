import "dotenv/config";

import mongoose from "mongoose";

import { AuthUser, AuthUserSchema } from "../auth/auth-user.schema";
import { hashPassword } from "../auth/password";

async function seedAdmin(): Promise<void> {
  const mongoUri = process.env.MONGODB_URI?.trim();
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const name = process.env.ADMIN_NAME?.trim() || "Chainpuria Admin";

  if (!mongoUri) throw new Error("MONGODB_URI is required.");
  if (!email || !email.includes("@")) throw new Error("ADMIN_EMAIL must be a valid email.");
  if (!password || password.length < 8) throw new Error("ADMIN_PASSWORD must be at least 8 characters.");

  await mongoose.connect(mongoUri);
  const model = mongoose.models[AuthUser.name] ?? mongoose.model(AuthUser.name, AuthUserSchema);
  await model.findOneAndUpdate(
    { email },
    { $set: { email, name, passwordHash: hashPassword(password), role: "admin", active: true }, $unset: { employeeId: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  await mongoose.disconnect();
  console.log(`Admin account ready for ${email}.`);
}

seedAdmin().catch(async (error: unknown) => {
  await mongoose.disconnect().catch(() => undefined);
  console.error(error);
  process.exitCode = 1;
});
