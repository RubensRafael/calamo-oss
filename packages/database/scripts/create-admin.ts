// Usage (from repo root):
//   npm run db:create-admin --workspace packages/database -- --email admin@calamo.dev --name "Name" --password "secret"
import "dotenv/config";
import * as bcrypt from "bcrypt";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

function arg(name: string): string | undefined {
  const flag = `--${name}`;
  const index = process.argv.indexOf(flag);
  return index !== -1 ? process.argv[index + 1] : undefined;
}

async function main() {
  const email = arg("email");
  const name = arg("name");
  const password = arg("password");

  if (!email || !name || !password) {
    console.error(
      "Usage: tsx scripts/create-admin.ts --email <email> --name <name> --password <password>",
    );
    process.exit(1);
  }

  const existing = await prisma.adminUser.findUnique({ where: { email } });
  if (existing) {
    console.error(
      `Error: admin with email "${email}" already exists (id: ${existing.id})`,
    );
    process.exit(1);
  }

  const hashed = await bcrypt.hash(password, 10);
  const admin = await prisma.adminUser.create({
    data: { email, name, password: hashed },
  });

  console.log(`Admin created — id: ${admin.id} | email: ${admin.email}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
