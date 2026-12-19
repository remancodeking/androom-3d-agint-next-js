import "dotenv/config";
import path from "node:path";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { User } from "../src/models/User";

// Load .env.local first (Next.js convention), then fallback to .env
dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });
dotenv.config({ path: path.resolve(process.cwd(), ".env") });

async function seedAdmin() {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    console.error("ERROR: MONGODB_URI is missing. Add it to agent-app/.env.local first.");
    process.exit(1);
  }

  const name = process.env.ADMIN_NAME?.trim() || "Studio Admin";
  const email = (process.env.ADMIN_EMAIL?.trim() || "admin@agentstudio.local").toLowerCase();
  const password = process.env.ADMIN_PASSWORD?.trim();

  if (!password || password.length < 8) {
    console.error(
      "ERROR: Set ADMIN_PASSWORD (at least 8 characters) in agent-app/.env.local or your shell environment before running seed:admin.",
    );
    process.exit(1);
  }

  const dbName = process.env.MONGODB_DB_NAME?.trim() || "agent_studio_prod";
  if (dbName.toLowerCase() === "test") {
    console.error("ERROR: Refusing to seed into the 'test' database. Set MONGODB_DB_NAME to a dedicated database.");
    process.exit(1);
  }

  await mongoose.connect(uri, { dbName });
  console.log(`Connected to MongoDB database: ${dbName}`);

  const passwordHash = await bcrypt.hash(password, 12);
  const existing = await User.findOne({ email });

  if (existing) {
    existing.name = name;
    existing.passwordHash = passwordHash;
    existing.role = "admin";
    await existing.save();
    console.log(`Updated existing admin user: ${email}`);
  } else {
    await User.create({
      name,
      email,
      passwordHash,
      role: "admin",
      avatarUrl: "",
    });
    console.log(`Created admin user: ${email}`);
  }

  await mongoose.disconnect();
}

seedAdmin().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
