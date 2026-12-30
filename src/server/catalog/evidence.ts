import "server-only";
import { isDatabaseConfigured } from "@/server/lib/config";
import { getPrisma } from "@/server/lib/db";

export type EvidenceDetail = {
  id: string;
  kind: "DOCUMENT" | "RULE";
  productName: string;
  insurerName: string;
  isSynthetic: boolean;
  uin: string | null;
  versionLabel: string;
  reviewState: string;
  reviewedAt: string | null;
  sourceUrl: string;
  docType: string;
  revision: number;
  pageNumber: number | null;
  section: string | null;
  ruleSummary: string | null;
  pageText: string | null;
};

export async function getEvidenceDetail(
  id: string,
  requestedPage: number | null,
): Promise<EvidenceDetail | null> {
  if (!isDatabaseConfigured()) {
    return null;
  }

  const prisma = getPrisma();

  // Check if ID matches a reviewed PolicyDocument first.
  const document = await prisma.policyDocument.findUnique({
    where: { id },
    include: {
      policyVersion: {
        include: {
          product: { include: { insurer: true } },
        },
      },
      pages:
        requestedPage !== null
          ? {
              where: { pageNumber: requestedPage },
              take: 1,
            }
          : {
              orderBy: { pageNumber: "asc" },
              take: 1,
            },
    },
  });

  if (document) {
    const page = document.pages[0] ?? null;

    return {
      id: document.id,
      kind: "DOCUMENT",
      productName: document.policyVersion.product.name,
      insurerName: document.policyVersion.product.insurer.name,
      isSynthetic: document.policyVersion.product.isSynthetic,
      uin: document.policyVersion.uin,
      versionLabel: document.policyVersion.versionLabel,
      reviewState: document.reviewState,
      reviewedAt: document.reviewedAt?.toISOString() ?? null,
      sourceUrl: document.sourceUrl,
      docType: document.docType,
      revision: document.revision,
      pageNumber: page?.pageNumber ?? null,
      section: null,
      ruleSummary: null,
      // Only expose extracted text for reviewed documents; drafts return link/metadata only.
      pageText:
        document.reviewState === "REVIEWED" ? (page?.rawText ?? null) : null,
    };
  }

  // Otherwise check if ID matches a RuleFact.
  const rule = await prisma.ruleFact.findUnique({
    where: { id },
    include: {
      document: {
        include: {
          policyVersion: {
            include: {
              product: { include: { insurer: true } },
            },
          },
        },
      },
    },
  });

  if (!rule) {
    return null;
  }

  const page = await prisma.documentPage.findUnique({
    where: {
      documentId_pageNumber: {
        documentId: rule.documentId,
        pageNumber: rule.evidencePage,
      },
    },
    select: { rawText: true },
  });

  let summary = `${rule.ruleKey} (${rule.operator})`;
  if (rule.valueNumber !== null) {
    summary =
      `${rule.ruleKey}: ${rule.valueNumber.toString()} ${rule.unit ?? ""}`.trim();
  } else if (rule.valueBoolean !== null) {
    summary = `${rule.ruleKey}: ${rule.valueBoolean ? "Yes" : "No"}`;
  } else if (rule.valueText) {
    summary = `${rule.ruleKey}: ${rule.valueText}`;
  }

  return {
    id: rule.id,
    kind: "RULE",
    productName: rule.document.policyVersion.product.name,
    insurerName: rule.document.policyVersion.product.insurer.name,
    isSynthetic: rule.document.policyVersion.product.isSynthetic,
    uin: rule.document.policyVersion.uin,
    versionLabel: rule.document.policyVersion.versionLabel,
    reviewState: rule.reviewState,
    reviewedAt: rule.reviewedAt?.toISOString() ?? null,
    sourceUrl: rule.document.sourceUrl,
    docType: rule.document.docType,
    revision: rule.document.revision,
    pageNumber: rule.evidencePage,
    section: rule.evidenceSection,
    ruleSummary: summary,
    pageText: rule.reviewState === "REVIEWED" ? (page?.rawText ?? null) : null,
  };
}
