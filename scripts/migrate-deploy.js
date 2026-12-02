// Build step: `prisma migrate deploy`, retried. Migrations use the direct (non-pooled) Neon address,
// which fails fast (P1001) while a suspended Neon database is still waking up, so try a few times.
const { execSync } = require("child_process");

const waits = [0, 5, 10, 20]; // seconds before each try
for (let i = 0; i < waits.length; i++) {
  if (waits[i]) {
    console.log(`prisma migrate deploy failed, retrying in ${waits[i]}s (try ${i + 1} of ${waits.length})`);
    execSync(`sleep ${waits[i]}`);
  }
  try {
    execSync("npx prisma migrate deploy", { stdio: "inherit" });
    process.exit(0);
  } catch {
    // retry
  }
}
process.exit(1);
