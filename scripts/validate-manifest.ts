import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { validateCatalogManifest } from "../src/contracts/catalog.ts";

const manifestPath = path.resolve(process.cwd(), "data/manifest.json");
const rawText = readFileSync(manifestPath, "utf8");
const rawJson: unknown = JSON.parse(rawText);

const validation = validateCatalogManifest(rawJson);

if (!validation.ok) {
  console.error("Catalog manifest validation failed:");
  for (const err of validation.errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

const checksumErrors: string[] = [];

for (const version of validation.data.versions) {
  for (const doc of version.documents) {
    if (!doc.file) {
      continue;
    }

    const fullPath = path.resolve(process.cwd(), "data", doc.file);
    if (!existsSync(fullPath)) {
      checksumErrors.push(
        `${version.productKey}@${version.versionLabel}: missing file data/${doc.file}`,
      );
      continue;
    }

    if (doc.checksumSha256) {
      const fileBytes = readFileSync(fullPath);
      const actualHash = createHash("sha256").update(fileBytes).digest("hex");

      if (actualHash !== doc.checksumSha256) {
        checksumErrors.push(
          `${version.productKey}@${version.versionLabel}: SHA-256 mismatch for data/${doc.file}`,
        );
      }
    }
  }
}

if (checksumErrors.length > 0) {
  console.error("Catalog file verification failed:");
  for (const err of checksumErrors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

const counts = {
  HEALTH: { fixtures: 0, drafts: 0, other: 0 },
  TERM_LIFE: { fixtures: 0, drafts: 0, other: 0 },
  MOTOR: { fixtures: 0, drafts: 0, other: 0 },
};

for (const version of validation.data.versions) {
  if (version.isSynthetic) {
    counts[version.category].fixtures += 1;
  } else if (version.reviewState === "DRAFT") {
    counts[version.category].drafts += 1;
  } else {
    counts[version.category].other += 1;
  }
}

console.log("Manifest valid.");
console.log(
  `  HEALTH:    ${counts.HEALTH.drafts} real drafts, ${counts.HEALTH.fixtures} synthetic fixtures`,
);
console.log(
  `  TERM_LIFE: ${counts.TERM_LIFE.drafts} real drafts, ${counts.TERM_LIFE.fixtures} synthetic fixtures`,
);
console.log(
  `  MOTOR:     ${counts.MOTOR.drafts} real drafts, ${counts.MOTOR.fixtures} synthetic fixtures`,
);
console.log(`  TOTAL:     ${validation.data.versions.length} versions`);
