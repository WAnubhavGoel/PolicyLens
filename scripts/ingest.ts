import "dotenv/config";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { validateCatalogManifest } from "../src/contracts/catalog.ts";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import { chunkPages } from "./ingest-chunk.ts";
import {
  createEmbeddingAdapter,
  formatVectorForPg,
  type EmbeddingProviderName,
} from "./ingest-embed.ts";
import { extractPagesFromFile } from "./ingest-extract.ts";

type Command = "inspect" | "dry-run" | "ingest" | "resume";

function parseArgs(argv: string[]): {
  command: Command;
  productKey: string | null;
  provider: EmbeddingProviderName;
  stopAfterPage: number | null;
} {
  const commandRaw = argv[0];
  if (
    commandRaw !== "inspect" &&
    commandRaw !== "dry-run" &&
    commandRaw !== "ingest" &&
    commandRaw !== "resume"
  ) {
    console.error(
      "Usage: node scripts/ingest.ts <inspect|dry-run|ingest|resume> [--product KEY] [--provider fake|gemini] [--stop-after-page N]",
    );
    process.exit(1);
  }

  let productKey: string | null = null;
  let provider: EmbeddingProviderName = "fake";
  let stopAfterPage: number | null = null;

  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === "--product" && argv[i + 1]) {
      productKey = argv[i + 1];
      i += 1;
    } else if (arg === "--provider" && argv[i + 1]) {
      const value = argv[i + 1];
      if (value !== "fake" && value !== "gemini") {
        console.error("--provider must be 'fake' or 'gemini'.");
        process.exit(1);
      }
      provider = value;
      i += 1;
    } else if (arg === "--stop-after-page" && argv[i + 1]) {
      const value = Number(argv[i + 1]);
      if (!Number.isInteger(value) || value < 1) {
        console.error("--stop-after-page must be a positive integer.");
        process.exit(1);
      }
      stopAfterPage = value;
      i += 1;
    }
  }

  return { command: commandRaw, productKey, provider, stopAfterPage };
}

function sha256OfFile(filePath: string): string {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

const args = parseArgs(process.argv.slice(2));
const manifestPath = path.resolve(process.cwd(), "data/manifest.json");
const validation = validateCatalogManifest(
  JSON.parse(readFileSync(manifestPath, "utf8")),
);

if (!validation.ok) {
  console.error("Invalid manifest:");
  for (const err of validation.errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

const targets = validation.data.versions.flatMap((version) => {
  if (args.productKey && version.productKey !== args.productKey) {
    return [];
  }

  return version.documents
    .filter((doc) => doc.file !== null)
    .map((doc) => ({ version, doc }));
});

if (targets.length === 0) {
  console.error("No local documents matched the requested filter.");
  process.exit(1);
}

// Offline modes: inspect and dry-run never connect to the database.
if (args.command === "inspect" || args.command === "dry-run") {
  const adapter =
    args.command === "dry-run" ? createEmbeddingAdapter(args.provider) : null;

  for (const { version, doc } of targets) {
    const filePath = path.resolve(process.cwd(), "data", doc.file!);
    if (!existsSync(filePath)) {
      console.error(`Missing file: data/${doc.file}`);
      process.exit(1);
    }

    const actualHash = sha256OfFile(filePath);
    if (doc.checksumSha256 && actualHash !== doc.checksumSha256) {
      console.error(`Checksum mismatch: data/${doc.file}`);
      process.exit(1);
    }

    const pages = await extractPagesFromFile(filePath);
    const quarantined = pages.filter((p) => p.extractionStatus !== "OK").length;

    console.log(
      `\n[${version.productKey}] ${doc.docType} r${doc.revision} — ${pages.length} page(s), ${quarantined} blank/quarantined`,
    );

    if (args.command === "inspect") {
      for (const page of pages) {
        const note = page.qualityNote ? ` (${page.qualityNote})` : "";
        console.log(
          `  Page ${page.pageNumber}: ${page.extractionStatus}, ${page.rawText.length} chars${note}`,
        );
      }
    } else if (adapter) {
      const chunks = chunkPages(pages);
      const totalTokens = chunks.reduce(
        (sum, chunk) => sum + chunk.tokenEstimate,
        0,
      );
      console.log(
        `  Dry-run index=${adapter.indexVersion} (${adapter.dimensions}d, ${adapter.chunkerVersion})`,
      );
      console.log(`  Chunks=${chunks.length}, estimatedTokens=${totalTokens}`);
      for (const chunk of chunks) {
        console.log(
          `    p.${chunk.pageNumber}#${chunk.ordinal} clause=${chunk.clauseId ?? "-"} tokens=${chunk.tokenEstimate}`,
        );
      }
    }
  }

  process.exit(0);
}

// Database modes: ingest and resume.
const connectionString =
  process.env.DATABASE_URL?.trim() || process.env.DIRECT_URL?.trim();

if (!connectionString) {
  console.error("Set DATABASE_URL (or DIRECT_URL) in .env before ingesting.");
  process.exit(1);
}

const adapter = createEmbeddingAdapter(args.provider);
const pool = new Pool({ connectionString, max: 3 });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

try {
  // Never mix embedding spaces inside the same indexVersion.
  const existingIndex = await prisma.indexMetadata.findUnique({
    where: { indexVersion: adapter.indexVersion },
  });

  if (existingIndex) {
    if (
      existingIndex.provider !== adapter.provider ||
      existingIndex.modelName !== adapter.modelName ||
      existingIndex.dimensions !== adapter.dimensions ||
      existingIndex.chunkerVersion !== adapter.chunkerVersion
    ) {
      throw new Error(
        `Index metadata mismatch for ${adapter.indexVersion}. Create a new indexVersion instead of mixing embedding spaces.`,
      );
    }
  } else {
    await prisma.indexMetadata.create({
      data: {
        indexVersion: adapter.indexVersion,
        provider: adapter.provider,
        modelName: adapter.modelName,
        dimensions: adapter.dimensions,
        chunkerVersion: adapter.chunkerVersion,
        documentFormat: adapter.documentFormat,
        queryFormat: adapter.queryFormat,
      },
    });
  }

  for (const { version, doc } of targets) {
    const filePath = path.resolve(process.cwd(), "data", doc.file!);
    if (!existsSync(filePath)) {
      throw new Error(`Missing file: data/${doc.file}`);
    }

    const actualHash = sha256OfFile(filePath);
    if (doc.checksumSha256 && actualHash !== doc.checksumSha256) {
      throw new Error(`Checksum mismatch: data/${doc.file}`);
    }

    const dbDoc = await prisma.policyDocument.findFirst({
      where: {
        docType: doc.docType,
        revision: doc.revision,
        policyVersion: {
          versionLabel: version.versionLabel,
          product: { productKey: version.productKey },
        },
      },
      select: { id: true },
    });

    if (!dbDoc) {
      throw new Error(
        `Document ${version.productKey} ${doc.docType} r${doc.revision} not found in DB. Run npm run catalog:seed first.`,
      );
    }

    const pages = await extractPagesFromFile(filePath);
    const allChunks = chunkPages(pages);
    const quarantinedCount = pages.filter(
      (page) => page.extractionStatus !== "OK",
    ).length;

    const existingRun = await prisma.ingestionRun.findUnique({
      where: {
        documentId_indexVersion: {
          documentId: dbDoc.id,
          indexVersion: adapter.indexVersion,
        },
      },
    });

    if (args.command === "resume" && existingRun?.status === "COMPLETED") {
      console.log(
        `[${version.productKey}] already COMPLETED (${existingRun.chunksWritten} chunks).`,
      );
      continue;
    }

    const startAfterPage =
      args.command === "resume" && existingRun
        ? existingRun.lastCompletedPage
        : 0;

    await prisma.ingestionRun.upsert({
      where: {
        documentId_indexVersion: {
          documentId: dbDoc.id,
          indexVersion: adapter.indexVersion,
        },
      },
      create: {
        documentId: dbDoc.id,
        indexVersion: adapter.indexVersion,
        status: "RUNNING",
        lastCompletedPage: startAfterPage,
        totalPages: pages.length,
        chunksWritten: 0,
        quarantinedPages: quarantinedCount,
      },
      update: {
        status: "RUNNING",
        totalPages: pages.length,
        quarantinedPages: quarantinedCount,
        errorMessage: null,
        completedAt: null,
      },
    });

    let pausedEarly = false;

    for (const page of pages) {
      if (page.pageNumber <= startAfterPage) {
        console.log(
          `[${version.productKey}] skipping completed page ${page.pageNumber} (resume)`,
        );
        continue;
      }

      const savedPage = await prisma.documentPage.upsert({
        where: {
          documentId_pageNumber: {
            documentId: dbDoc.id,
            pageNumber: page.pageNumber,
          },
        },
        create: {
          documentId: dbDoc.id,
          pageNumber: page.pageNumber,
          printedLabel: page.printedLabel,
          rawText: page.rawText,
          extractionStatus: page.extractionStatus,
          qualityNote: page.qualityNote,
        },
        update: {
          printedLabel: page.printedLabel,
          rawText: page.rawText,
          extractionStatus: page.extractionStatus,
          qualityNote: page.qualityNote,
        },
        select: { id: true },
      });

      const pageChunks = allChunks.filter(
        (chunk) => chunk.pageNumber === page.pageNumber,
      );

      if (pageChunks.length > 0) {
        const vectors = await adapter.embedDocuments(
          pageChunks.map((chunk) => chunk.text),
        );

        for (let i = 0; i < pageChunks.length; i += 1) {
          const chunk = pageChunks[i];
          const vectorLiteral = formatVectorForPg(vectors[i]);

          const savedChunk = await prisma.documentChunk.upsert({
            where: {
              documentId_pageNumber_ordinal_indexVersion: {
                documentId: dbDoc.id,
                pageNumber: chunk.pageNumber,
                ordinal: chunk.ordinal,
                indexVersion: adapter.indexVersion,
              },
            },
            create: {
              documentId: dbDoc.id,
              documentPageId: savedPage.id,
              pageNumber: chunk.pageNumber,
              continuedToPage: chunk.continuedToPage,
              ordinal: chunk.ordinal,
              sectionPath: chunk.sectionPath,
              clauseId: chunk.clauseId,
              text: chunk.text,
              tokenEstimate: chunk.tokenEstimate,
              indexVersion: adapter.indexVersion,
              isPublished: false,
            },
            update: {
              documentPageId: savedPage.id,
              continuedToPage: chunk.continuedToPage,
              sectionPath: chunk.sectionPath,
              clauseId: chunk.clauseId,
              text: chunk.text,
              tokenEstimate: chunk.tokenEstimate,
              isPublished: false,
            },
            select: { id: true },
          });

          await prisma.$executeRaw`
            UPDATE "document_chunk"
            SET
              "embedding" = ${vectorLiteral}::vector,
              "searchVector" = to_tsvector('english', "text")
            WHERE "id" = ${savedChunk.id}
          `;
        }
      }

      await prisma.ingestionRun.update({
        where: {
          documentId_indexVersion: {
            documentId: dbDoc.id,
            indexVersion: adapter.indexVersion,
          },
        },
        data: {
          lastCompletedPage: page.pageNumber,
        },
      });

      console.log(
        `[${version.productKey}] staged page ${page.pageNumber}/${pages.length} (${pageChunks.length} chunks)`,
      );

      if (
        args.stopAfterPage !== null &&
        page.pageNumber === args.stopAfterPage &&
        page.pageNumber < pages.length
      ) {
        console.log(
          `[${version.productKey}] paused after page ${page.pageNumber}. Run resume to finish.`,
        );
        pausedEarly = true;
        break;
      }
    }

    if (pausedEarly) {
      continue;
    }

    // Publish all chunks for this (document, indexVersion) atomically once all pages finish.
    const publishedCount = await prisma.$transaction(async (tx) => {
      const updated = await tx.documentChunk.updateMany({
        where: {
          documentId: dbDoc.id,
          indexVersion: adapter.indexVersion,
        },
        data: { isPublished: true },
      });

      await tx.ingestionRun.update({
        where: {
          documentId_indexVersion: {
            documentId: dbDoc.id,
            indexVersion: adapter.indexVersion,
          },
        },
        data: {
          status: "COMPLETED",
          chunksWritten: updated.count,
          completedAt: new Date(),
          errorMessage: null,
        },
      });

      return updated.count;
    });

    console.log(
      `[${version.productKey}] COMPLETED index=${adapter.indexVersion} (${publishedCount} published chunks).`,
    );
  }
} finally {
  await prisma.$disconnect();
  await pool.end();
}
