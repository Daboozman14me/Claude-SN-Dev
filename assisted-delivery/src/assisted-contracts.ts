import { z } from "zod";
import { isAbsolute, relative, resolve } from "node:path";

export const ASSISTED_CONTRACT_VERSION = "1.0.0" as const;

export const assistedDocumentFormatSchema = z.enum([
  "docx",
  "pptx",
  "pdf",
  "html",
  "markdown",
  "txt",
  "json",
]);
export type AssistedDocumentFormat = z.infer<
  typeof assistedDocumentFormatSchema
>;

const filePathSchema = z.string().min(1);
export const assistedSourceLocationSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("file"), path: filePathSchema }),
  z.object({
    kind: z.literal("heading"),
    path: filePathSchema,
    heading: z.string().min(1),
    level: z.number().int().positive().optional(),
  }),
  z.object({
    kind: z.literal("paragraph"),
    path: filePathSchema,
    paragraph: z.number().int().positive(),
  }),
  z.object({
    kind: z.literal("table"),
    path: filePathSchema,
    table: z.number().int().positive(),
    row: z.number().int().positive().optional(),
  }),
  z.object({
    kind: z.literal("slide_table"),
    path: filePathSchema,
    slide: z.number().int().positive(),
    table: z.number().int().positive(),
    title: z.string().min(1).optional(),
  }),
  z.object({
    kind: z.literal("slide"),
    path: filePathSchema,
    slide: z.number().int().positive(),
    title: z.string().min(1).optional(),
  }),
  z.object({
    kind: z.literal("speaker_notes"),
    path: filePathSchema,
    slide: z.number().int().positive(),
  }),
  z.object({
    kind: z.literal("page"),
    path: filePathSchema,
    page: z.number().int().positive(),
  }),
  z
    .object({
      kind: z.literal("line"),
      path: filePathSchema,
      line: z.number().int().positive(),
      endLine: z.number().int().positive().optional(),
    })
    .superRefine((value, context) => {
      if (value.endLine !== undefined && value.endLine < value.line) {
        context.addIssue({
          code: "custom",
          path: ["endLine"],
          message: "endLine must not precede line.",
        });
      }
    }),
  z.object({
    kind: z.literal("json_pointer"),
    path: filePathSchema,
    pointer: z.union([z.literal(""), z.string().startsWith("/")]),
  }),
]);
export type AssistedSourceLocation = z.infer<
  typeof assistedSourceLocationSchema
>;

export const assistedDocumentUnitSchema = z.object({
  id: z.string().min(1),
  type: z.enum([
    "heading",
    "document_text",
    "paragraph",
    "table",
    "slide_title",
    "slide_text",
    "speaker_notes",
    "page_text",
    "line",
    "json_value",
  ]),
  text: z.string().min(1),
  location: assistedSourceLocationSchema,
});
export type AssistedDocumentUnit = z.infer<
  typeof assistedDocumentUnitSchema
>;

export const normalizedInputDocumentSchema = z
  .object({
    contractVersion: z.literal(ASSISTED_CONTRACT_VERSION),
    id: z.string().min(1),
    title: z.string().min(1),
    format: assistedDocumentFormatSchema,
    sourcePath: z.string().min(1),
    units: z.array(assistedDocumentUnitSchema),
    warnings: z.array(z.string().min(1)).default([]),
  })
  .superRefine((value, context) => {
    const unitIds = new Set<string>();
    for (const unit of value.units) {
      if (unitIds.has(unit.id)) {
        context.addIssue({
          code: "custom",
          path: ["units", unit.id],
          message: `Duplicate document unit ID '${unit.id}'.`,
        });
      }
      unitIds.add(unit.id);
      if (unit.location.path !== value.sourcePath) {
        context.addIssue({
          code: "custom",
          path: ["units", unit.id, "location", "path"],
          message: `Unit '${unit.id}' location must use the document sourcePath.`,
        });
      }
    }
    if (value.units.length === 0 && value.warnings.length === 0) {
      context.addIssue({
        code: "custom",
        path: ["warnings"],
        message: "A document with no readable units must explain why.",
      });
    }
  });
export type NormalizedInputDocument = z.infer<
  typeof normalizedInputDocumentSchema
>;

export const ingestedFileInventorySchema = z.object({
  path: filePathSchema,
  supported: z.boolean(),
  readable: z.boolean(),
  included: z.boolean(),
  format: assistedDocumentFormatSchema.optional(),
  unitCount: z.number().int().nonnegative(),
  warnings: z.array(z.string().min(1)),
});
export type IngestedFileInventory = z.infer<
  typeof ingestedFileInventorySchema
>;

export const assistedCitationSchema = z.object({
  id: z.string().min(1),
  documentId: z.string().min(1),
  unitId: z.string().min(1),
  location: assistedSourceLocationSchema,
  quote: z.string().min(1).optional(),
});
export type AssistedCitation = z.infer<typeof assistedCitationSchema>;

const citationIdsSchema = z
  .array(z.string().min(1).max(200))
  .max(500)
  .default([]);
const observationSchema = z
  .object({
    id: z.string().min(1).max(200),
    text: z.string().min(1).max(10_000),
    citationIds: citationIdsSchema,
  })
  .strict();

export const assistedResearchEvidenceSchema = z
  .object({
    id: z.string().min(1).max(200),
    table: z.string().min(1).max(200),
    sysId: z.string().min(1).max(100).optional(),
    recordLabel: z.string().min(1).max(1_000).optional(),
    field: z.string().min(1).max(200).optional(),
    scope: z.enum(["application", "direct_dependency"]),
    evidenceFile: filePathSchema.max(4_096),
    queryDescription: z.string().min(1).max(1_000),
  })
  .strict();
export type AssistedResearchEvidence = z.infer<
  typeof assistedResearchEvidenceSchema
>;

export const assistedResearchFindingSchema = z
  .object({
    id: z.string().min(1).max(200),
    category: z.enum([
      "data_model",
      "automation",
      "integration",
      "security",
      "user_experience",
      "operations",
      "other",
    ]),
    title: z.string().min(1).max(500),
    detail: z.string().min(1).max(10_000),
    relevance: z.string().min(1).max(5_000),
    evidenceIds: z.array(z.string().min(1).max(200)).min(1).max(100),
  })
  .strict();
export type AssistedResearchFinding = z.infer<
  typeof assistedResearchFindingSchema
>;

export const assistedResearchInventoryRecordSchema = z
  .object({
    id: z.string().min(1).max(200),
    sysId: z.string().regex(/^[0-9a-f]{32}$/i),
    name: z.string().min(1).max(1_000),
    table: z.string().min(1).max(500).optional(),
    summary: z.string().min(1).max(5_000),
    attributes: z
      .record(z.string().min(1).max(200), z.string().max(5_000).nullable())
      .default({}),
    evidenceIds: z.array(z.string().min(1).max(200)).min(1).max(100),
  })
  .strict();

export const assistedResearchInventoryCategorySchema = z
  .object({
    category: z.string().min(1).max(200),
    count: z.number().int().nonnegative(),
    records: z.array(assistedResearchInventoryRecordSchema).max(10_000),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.count !== value.records.length) {
      context.addIssue({
        code: "custom",
        path: ["records"],
        message:
          "Research inventory count must equal the number of individually retained records.",
      });
    }
  });

export const assistedResearchRelationshipSchema = z
  .object({
    source: z.string().min(1).max(1_000),
    target: z.string().min(1).max(1_000),
    kind: z.enum([
      "extends",
      "references",
      "reads",
      "writes",
      "invokes",
      "transforms_to",
      "triggers",
      "integrates_with",
    ]),
    confidence: z.enum(["confirmed", "derived", "hypothesis"]),
    evidenceIds: z.array(z.string().min(1).max(200)).min(1).max(100),
  })
  .strict();

export const assistedResearchLifecycleValueSchema = z
  .object({
    table: z.string().min(1).max(500),
    field: z.string().min(1).max(200),
    value: z.string().max(500),
    label: z.string().min(1).max(500),
    sequence: z.number().int().optional(),
    active: z.boolean().optional(),
    evidenceIds: z.array(z.string().min(1).max(200)).min(1).max(100),
  })
  .strict();

export const REQUIRED_RESEARCH_INVENTORY_CATEGORIES = [
  "tables",
  "dictionary_fields",
  "business_rules",
  "client_scripts",
  "script_includes",
  "ui_policies",
  "ui_actions",
  "acls",
  "acl_roles",
  "roles",
  "flows",
  "workflows",
  "scripted_rest_apis",
  "scripted_rest_operations",
  "rest_messages",
  "scheduled_jobs",
  "properties",
  "transform_maps",
  "transform_field_maps",
  "fix_scripts",
  "email_notifications",
  "event_registry",
  "inbound_email_actions",
] as const;

// Categories added after the first research reports were written: required only for research done
// since this date, so earlier reports stay valid.
export const EXTENDED_RESEARCH_CATEGORIES_SINCE = "2026-11-28T00:00:00Z";
export const EXTENDED_RESEARCH_INVENTORY_CATEGORIES = [
  "ui_policy_actions",
  "flow_triggers",
  "flow_actions",
  "flow_logic",
  "ui_scripts",
  "ui_pages",
  "data_policies",
  "data_policy_rules",
  "script_actions",
] as const;

export const assistedApplicationResearchPackageSchema = z
  .object({
    contractVersion: z.literal(ASSISTED_CONTRACT_VERSION),
    packageType: z.literal("application_research"),
    packageId: z.string().min(1).max(200),
    title: z.string().min(1).max(500),
    researchedAt: z.string().datetime({ offset: true }),
    application: z
      .object({
        name: z.string().min(1).max(500),
        scope: z.string().min(1).max(200),
        sysId: z.string().min(1).max(100),
        instance: z.string().min(1).max(500),
      })
      .strict(),
    requestContext: z
      .object({
        targetApplication: z.string().min(1).max(500),
        objective: z.string().min(1).max(5_000),
        externalSystems: z
          .array(z.string().min(1).max(500))
          .max(100)
          .default([]),
        designConstraints: z
          .array(z.string().min(1).max(500))
          .max(100)
          .default([]),
        researchScope: z.literal("application_and_direct_dependencies"),
      })
      .strict(),
    summary: z.string().min(1).max(20_000),
    artifactCounts: z
      .array(
        z
          .object({
            category: z.string().min(1).max(200),
            count: z.number().int().nonnegative(),
          })
          .strict(),
      )
      .max(100)
      .default([]),
    inventory: z
      .array(assistedResearchInventoryCategorySchema)
      .min(1)
      .max(200),
    relationships: z.array(assistedResearchRelationshipSchema).max(5_000),
    lifecycle: z.array(assistedResearchLifecycleValueSchema).max(5_000),
    evidence: z.array(assistedResearchEvidenceSchema).min(1).max(500),
    findings: z.array(assistedResearchFindingSchema).min(1).max(100),
    informationToConfirm: z
      .array(observationSchema)
      .length(0, {
        message:
          "Current-state research cannot contain information-to-confirm questions; route them to the solution recommendation.",
      })
      .default([]),
    limitations: z.array(z.string().min(1).max(5_000)).max(50).default([]),
    artifacts: z
      .object({
        markdown: filePathSchema.max(4_096),
        json: filePathSchema.max(4_096),
        evidenceDirectory: filePathSchema.max(4_096),
      })
      .strict(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.requestContext.targetApplication.toLocaleLowerCase() !==
      value.application.name.toLocaleLowerCase()
    ) {
      context.addIssue({
        code: "custom",
        path: ["requestContext", "targetApplication"],
        message:
          "Research package application identity must match the requested target application.",
      });
    }
    if (
      value.requestContext.externalSystems.some(
        (system) =>
          system.toLocaleLowerCase() ===
          value.application.name.toLocaleLowerCase(),
      )
    ) {
      context.addIssue({
        code: "custom",
        path: ["requestContext", "externalSystems"],
        message:
          "The target application must not be classified as an external system.",
      });
    }
    const evidenceIds = new Set<string>();
    for (const evidence of value.evidence) {
      if (evidenceIds.has(evidence.id)) {
        context.addIssue({
          code: "custom",
          path: ["evidence", evidence.id],
          message: `Duplicate research evidence ID '${evidence.id}'.`,
        });
      }
      evidenceIds.add(evidence.id);
      const evidenceRelativePath = relative(
        resolve(value.artifacts.evidenceDirectory),
        resolve(evidence.evidenceFile),
      );
      if (
        evidenceRelativePath === "" ||
        evidenceRelativePath.startsWith("..") ||
        isAbsolute(evidenceRelativePath)
      ) {
        context.addIssue({
          code: "custom",
          path: ["evidence", evidence.id, "evidenceFile"],
          message: `Research evidence '${evidence.id}' must be stored under the package evidence directory.`,
        });
      }
    }

    const artifactCounts = new Map<string, number>();
    for (const artifactCount of value.artifactCounts) {
      if (artifactCounts.has(artifactCount.category)) {
        context.addIssue({
          code: "custom",
          path: ["artifactCounts", artifactCount.category],
          message: `Duplicate artifact count category '${artifactCount.category}'.`,
        });
      }
      artifactCounts.set(artifactCount.category, artifactCount.count);
    }

    const inventoryCategories = new Set<string>();
    for (const inventory of value.inventory) {
      if (inventoryCategories.has(inventory.category)) {
        context.addIssue({
          code: "custom",
          path: ["inventory", inventory.category],
          message: `Duplicate research inventory category '${inventory.category}'.`,
        });
      }
      inventoryCategories.add(inventory.category);
      if (artifactCounts.get(inventory.category) !== inventory.count) {
        context.addIssue({
          code: "custom",
          path: ["inventory", inventory.category, "count"],
          message: `Research inventory category '${inventory.category}' must match artifactCounts.`,
        });
      }
      const recordIds = new Set<string>();
      const recordSysIds = new Set<string>();
      for (const record of inventory.records) {
        if (recordIds.has(record.id)) {
          context.addIssue({
            code: "custom",
            path: ["inventory", inventory.category, record.id],
            message: `Duplicate inventory record ID '${record.id}' in category '${inventory.category}'.`,
          });
        }
        recordIds.add(record.id);
        if (record.sysId) {
          const normalizedSysId = record.sysId.toLocaleLowerCase();
          if (recordSysIds.has(normalizedSysId)) {
            context.addIssue({
              code: "custom",
              path: ["inventory", inventory.category, record.id, "sysId"],
              message: `Duplicate inventory sys_id '${record.sysId}' in category '${inventory.category}'.`,
            });
          }
          recordSysIds.add(normalizedSysId);
        }
        for (const evidenceId of record.evidenceIds) {
          if (!evidenceIds.has(evidenceId)) {
            context.addIssue({
              code: "custom",
              path: ["inventory", inventory.category, record.name, "evidenceIds"],
              message: `Inventory record '${record.name}' references unknown evidence '${evidenceId}'.`,
            });
          }
        }
      }
    }
    for (const category of artifactCounts.keys()) {
      if (!inventoryCategories.has(category)) {
        context.addIssue({
          code: "custom",
          path: ["inventory"],
          message: `Artifact count category '${category}' is missing from the research inventory.`,
        });
      }
    }
    for (const category of REQUIRED_RESEARCH_INVENTORY_CATEGORIES) {
      if (!inventoryCategories.has(category)) {
        context.addIssue({
          code: "custom",
          path: ["inventory"],
          message: `Required research inventory category '${category}' is missing.`,
        });
      }
    }
    if (Date.parse(value.researchedAt) >= Date.parse(EXTENDED_RESEARCH_CATEGORIES_SINCE)) {
      for (const category of EXTENDED_RESEARCH_INVENTORY_CATEGORIES) {
        if (!inventoryCategories.has(category)) {
          context.addIssue({
            code: "custom",
            path: ["inventory"],
            message: `Research done since ${EXTENDED_RESEARCH_CATEGORIES_SINCE.slice(0, 10)} must include category '${category}' (zero records is fine).`,
          });
        }
      }
    }
    for (const relationship of value.relationships) {
      for (const evidenceId of relationship.evidenceIds) {
        if (!evidenceIds.has(evidenceId)) {
          context.addIssue({
            code: "custom",
            path: ["relationships", relationship.source, relationship.target],
            message: `Research relationship references unknown evidence '${evidenceId}'.`,
          });
        }
      }
    }
    for (const lifecycleValue of value.lifecycle) {
      for (const evidenceId of lifecycleValue.evidenceIds) {
        if (!evidenceIds.has(evidenceId)) {
          context.addIssue({
            code: "custom",
            path: ["lifecycle", lifecycleValue.table, lifecycleValue.field],
            message: `Research lifecycle value references unknown evidence '${evidenceId}'.`,
          });
        }
      }
    }

    const findingIds = new Set<string>();
    for (const finding of value.findings) {
      if (findingIds.has(finding.id)) {
        context.addIssue({
          code: "custom",
          path: ["findings", finding.id],
          message: `Duplicate research finding ID '${finding.id}'.`,
        });
      }
      findingIds.add(finding.id);
      for (const evidenceId of finding.evidenceIds) {
        if (!evidenceIds.has(evidenceId)) {
          context.addIssue({
            code: "custom",
            path: ["findings", finding.id, "evidenceIds"],
            message: `Finding '${finding.id}' references unknown evidence '${evidenceId}'.`,
          });
        }
      }
    }
  });
export type AssistedApplicationResearchPackage = z.infer<
  typeof assistedApplicationResearchPackageSchema
>;

// ---------------------------------------------------------------------------
// Research lookup: a small, targeted read for an agent that paused mid-work
// (Solution Advisor, Technical Design) because it needed a few exact
// current-state facts. More than MAX_RESEARCH_LOOKUP_ITEMS means full research.

export const MAX_RESEARCH_LOOKUP_ITEMS = 10;

export const researchLookupItemSchema = z
  .object({
    id: z.string().regex(/^LK-[0-9]{2}$/),
    what: z.string().min(1).max(1_000),
    why: z.string().min(1).max(1_000),
    table: z.string().min(1).max(200).optional(),
  })
  .strict();

// What a paused agent hands back: the items, batched, and who asked.
export const researchLookupRequestSchema = z
  .object({
    requestedBy: z.enum(["assisted-delivery-solution-advisor", "assisted-delivery-technical-design"]),
    application: z.string().min(1).max(500),
    workLabel: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
    items: z.array(researchLookupItemSchema).min(1).max(MAX_RESEARCH_LOOKUP_ITEMS),
  })
  .strict()
  .superRefine((value, context) => {
    const ids = value.items.map((item) => item.id);
    if (new Set(ids).size !== ids.length) {
      context.addIssue({ code: "custom", path: ["items"], message: "Lookup item IDs must be unique." });
    }
  });
export type ResearchLookupRequest = z.infer<typeof researchLookupRequestSchema>;

export const researchLookupRecordSchema = z
  .object({
    table: z.string().min(1).max(200),
    sysId: z.string().regex(/^[0-9a-f]{32}$/i),
    name: z.string().min(1).max(1_000),
    // The record's sys_updated_on when read; a later lookup compares it to decide reuse.
    sysUpdatedOn: z.string().min(1).max(100),
    evidenceFile: filePathSchema.max(4_096),
  })
  .strict();

export const researchLookupResultSchema = z
  .object({
    itemId: z.string().regex(/^LK-[0-9]{2}$/),
    status: z.enum(["answered", "not_found", "partial"]),
    answer: z.string().min(1).max(10_000),
    records: z.array(researchLookupRecordSchema).max(200).default([]),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.status === "answered" && value.records.length === 0) {
      context.addIssue({ code: "custom", path: ["records"], message: `An answered lookup item (${value.itemId}) cites at least one record.` });
    }
  });

export const researchLookupPackageSchema = z
  .object({
    contractVersion: z.literal(ASSISTED_CONTRACT_VERSION),
    packageType: z.literal("research_lookup"),
    packageId: z.string().min(1).max(200),
    title: z.string().min(1).max(500),
    lookedUpAt: z.string().datetime({ offset: true }),
    instance: z.string().min(1).max(500),
    request: researchLookupRequestSchema,
    results: z.array(researchLookupResultSchema).min(1).max(MAX_RESEARCH_LOOKUP_ITEMS),
    // Set when an earlier lookup was reused because none of its records had changed.
    reusedFrom: z
      .object({ path: filePathSchema, checkedAt: z.string().datetime({ offset: true }) })
      .strict()
      .optional(),
    limitations: z.array(z.string().min(1).max(5_000)).max(100).default([]),
    artifacts: z
      .object({
        markdown: filePathSchema,
        json: filePathSchema,
        evidenceDirectory: filePathSchema,
      })
      .strict(),
  })
  .strict()
  .superRefine((value, context) => {
    const requested = new Set(value.request.items.map((item) => item.id));
    const answered = new Set(value.results.map((result) => result.itemId));
    for (const id of requested) {
      if (!answered.has(id)) context.addIssue({ code: "custom", path: ["results"], message: `Lookup item ${id} has no result.` });
    }
    for (const id of answered) {
      if (!requested.has(id)) context.addIssue({ code: "custom", path: ["results"], message: `Result for ${id}, which was not requested.` });
    }
  });
export type ResearchLookupPackage = z.infer<typeof researchLookupPackageSchema>;

function validateDocumentsAndCitations(
  documents: readonly NormalizedInputDocument[],
  citations: readonly AssistedCitation[],
  context: z.RefinementCtx,
): void {
  const documentsById = new Map<string, NormalizedInputDocument>();
  for (const document of documents) {
    if (documentsById.has(document.id)) {
      context.addIssue({
        code: "custom",
        path: ["documents", document.id],
        message: `Duplicate document ID '${document.id}'.`,
      });
    }
    documentsById.set(document.id, document);
  }

  const citationIds = new Set<string>();
  for (const citation of citations) {
    if (citationIds.has(citation.id)) {
      context.addIssue({
        code: "custom",
        path: ["citations", citation.id],
        message: `Duplicate citation ID '${citation.id}'.`,
      });
    }
    citationIds.add(citation.id);
    const document = documentsById.get(citation.documentId);
    const unit = document?.units.find(
      (candidate) => candidate.id === citation.unitId,
    );
    if (!document) {
      context.addIssue({
        code: "custom",
        path: ["citations", citation.id, "documentId"],
        message: `Citation '${citation.id}' references an unknown document.`,
      });
    } else if (!unit) {
      context.addIssue({
        code: "custom",
        path: ["citations", citation.id, "unitId"],
        message: `Citation '${citation.id}' references an unknown document unit.`,
      });
    } else {
      if (
        JSON.stringify(citation.location) !== JSON.stringify(unit.location)
      ) {
        context.addIssue({
          code: "custom",
          path: ["citations", citation.id, "location"],
          message: `Citation '${citation.id}' location must match its document unit.`,
        });
      }
      if (citation.quote && !unit.text.includes(citation.quote)) {
        context.addIssue({
          code: "custom",
          path: ["citations", citation.id, "quote"],
          message: `Citation '${citation.id}' quote is not present in its document unit.`,
        });
      }
    }
  }
}

function validateSourceInventory(
  inventory: readonly IngestedFileInventory[],
  documents: readonly NormalizedInputDocument[],
  context: z.RefinementCtx,
): void {
  const inventoryByPath = new Map<string, IngestedFileInventory>();
  for (const entry of inventory) {
    if (inventoryByPath.has(entry.path)) {
      context.addIssue({
        code: "custom",
        path: ["sourceInventory", entry.path],
        message: `Duplicate source inventory path '${entry.path}'.`,
      });
    }
    inventoryByPath.set(entry.path, entry);
    if (!entry.included && entry.warnings.length === 0) {
      context.addIssue({
        code: "custom",
        path: ["sourceInventory", entry.path, "warnings"],
        message: `Excluded input '${entry.path}' must explain why it was not included.`,
      });
    }
  }

  const documentsByPath = new Map(
    documents.map((document) => [document.sourcePath, document]),
  );
  if (documentsByPath.size !== documents.length) {
    const seen = new Set<string>();
    for (const document of documents) {
      if (seen.has(document.sourcePath)) {
        context.addIssue({
          code: "custom",
          path: ["documents", document.id, "sourcePath"],
          message: `Duplicate document source path '${document.sourcePath}'.`,
        });
      }
      seen.add(document.sourcePath);
    }
  }
  for (const document of documents) {
    const entry = inventoryByPath.get(document.sourcePath);
    if (!entry) {
      context.addIssue({
        code: "custom",
        path: ["documents", document.id, "sourcePath"],
        message: `Document '${document.id}' is missing from sourceInventory.`,
      });
      continue;
    }
    if (
      !entry.supported ||
      !entry.included ||
      entry.format !== document.format ||
      entry.unitCount !== document.units.length ||
      entry.readable !== (document.units.length > 0)
    ) {
      context.addIssue({
        code: "custom",
        path: ["sourceInventory", entry.path],
        message: `Inventory entry for '${entry.path}' does not match its normalized document.`,
      });
    }
  }
  for (const entry of inventory) {
    if (entry.included !== documentsByPath.has(entry.path)) {
      context.addIssue({
        code: "custom",
        path: ["sourceInventory", entry.path, "included"],
        message: `Inventory inclusion for '${entry.path}' does not match the package documents.`,
      });
    }
  }
}

function validateCitationReferences(
  references: readonly { id: string; citationIds: readonly string[] }[],
  citations: readonly AssistedCitation[],
  path: string,
  context: z.RefinementCtx,
): void {
  const known = new Set(citations.map((citation) => citation.id));
  for (const reference of references) {
    for (const citationId of reference.citationIds) {
      if (!known.has(citationId)) {
        context.addIssue({
          code: "custom",
          path: [path, reference.id, "citationIds"],
          message: `'${reference.id}' references unknown citation '${citationId}'.`,
        });
      }
    }
  }
}

export const solutionRecommendationSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  rationale: z.string().min(1),
  implementationConsiderations: z.array(z.string().min(1)).default([]),
  citationIds: z.array(z.string().min(1)).min(1),
});

export const solutionAlternativeSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  tradeoffs: z.array(z.string().min(1)).min(1),
  citationIds: citationIdsSchema,
});

export const solutionRiskSchema = z.object({
  id: z.string().min(1),
  description: z.string().min(1),
  mitigation: z.string().min(1).optional(),
  citationIds: citationIdsSchema,
});

const assistedArtifactPairSchema = z
  .object({
    html: filePathSchema.max(4_096),
    json: filePathSchema.max(4_096),
  })
  .strict();

export const solutionRecommendationPackageSchema = z
  .object({
    contractVersion: z.literal(ASSISTED_CONTRACT_VERSION),
    packageType: z.literal("solution_recommendation"),
    packageId: z.string().min(1),
    title: z.string().min(1),
    summary: z.string().min(1),
    artifacts: assistedArtifactPairSchema,
    sourceInventory: z.array(ingestedFileInventorySchema).min(1),
    documents: z.array(normalizedInputDocumentSchema).min(1),
    citations: z.array(assistedCitationSchema).min(1),
    recommendations: z.array(solutionRecommendationSchema).min(1),
    alternatives: z.array(solutionAlternativeSchema).default([]),
    risks: z.array(solutionRiskSchema).default([]),
    assumptions: z.array(observationSchema).default([]),
    questions: z.array(observationSchema).default([]),
    warnings: z.array(z.string().min(1)).default([]),
  })
  .superRefine((value, context) => {
    validateSourceInventory(value.sourceInventory, value.documents, context);
    validateDocumentsAndCitations(value.documents, value.citations, context);
    validateCitationReferences(
      [
        ...value.recommendations,
        ...value.alternatives,
        ...value.risks,
        ...value.assumptions,
        ...value.questions,
      ],
      value.citations,
      "recommendationContent",
      context,
    );
  });
export type SolutionRecommendationPackage = z.infer<
  typeof solutionRecommendationPackageSchema
>;

export const TECHNICAL_DESIGN_AREAS = [
  "architecture",
  "data_model",
  "server_logic",
  "client_experience",
  "security",
  "integration",
  "automation",
  "operations",
  "migration",
  "testing",
] as const;
const technicalDesignAreaSchema = z.enum(TECHNICAL_DESIGN_AREAS);

export const technicalDesignDecisionSchema = z
  .object({
    id: z.string().min(1).max(200),
    area: technicalDesignAreaSchema,
    title: z.string().min(1).max(500),
    design: z.string().min(1).max(20_000),
    rationale: z.string().min(1).max(10_000),
    affectedArtifacts: z
      .array(
        z
          .object({
            name: z.string().min(1).max(1_000),
            type: z.string().min(1).max(500),
            action: z.enum(["create", "modify", "reuse", "retire"]),
            behavior: z.string().min(1).max(10_000),
          })
          .strict(),
      )
      .min(1)
      .max(500),
    citationIds: z.array(z.string().min(1).max(200)).min(1).max(100),
  })
  .strict();

export const technicalDesignEvaluationFindingSchema = z
  .object({
    id: z.string().min(1).max(200),
    area: technicalDesignAreaSchema,
    coverage: z.enum(["addressed", "partial", "missing", "not_applicable"]),
    severity: z.enum(["high", "medium", "low", "advisory"]),
    title: z.string().min(1).max(500),
    observation: z.string().min(1).max(20_000),
    impact: z.string().min(1).max(10_000),
    recommendation: z.string().min(1).max(10_000),
    citationIds: z.array(z.string().min(1).max(200)).min(1).max(100),
  })
  .strict();

export const technicalDesignCoverageSchema = z
  .object({
    area: technicalDesignAreaSchema,
    coverage: z.enum(["addressed", "partial", "missing", "not_applicable"]),
    explanation: z.string().min(1).max(10_000),
    citationIds: z.array(z.string().min(1).max(200)).min(1).max(100),
  })
  .strict();

const technicalDesignArtifactPairSchema = z
  .object({
    markdown: filePathSchema.max(4_096),
    json: filePathSchema.max(4_096),
  })
  .strict();

export const technicalDesignPackageSchema = z
  .object({
    contractVersion: z.literal(ASSISTED_CONTRACT_VERSION),
    packageType: z.literal("technical_design"),
    packageId: z.string().min(1).max(200),
    mode: z.enum(["design", "evaluation"]),
    title: z.string().min(1).max(500),
    application: z.string().min(1).max(500),
    objective: z.string().min(1).max(5_000),
    summary: z.string().min(1).max(20_000),
    evaluatedDesignDocumentId: z.string().min(1).max(200).nullable(),
    artifacts: technicalDesignArtifactPairSchema,
    sourceInventory: z.array(ingestedFileInventorySchema).min(1),
    documents: z.array(normalizedInputDocumentSchema).min(1),
    citations: z.array(assistedCitationSchema).min(1),
    currentStateConstraints: z.array(observationSchema).default([]),
    designDecisions: z.array(technicalDesignDecisionSchema).max(500).default([]),
    evaluationCoverage: z
      .array(technicalDesignCoverageSchema)
      .max(TECHNICAL_DESIGN_AREAS.length)
      .default([]),
    evaluationFindings: z
      .array(technicalDesignEvaluationFindingSchema)
      .max(500)
      .default([]),
    risks: z.array(solutionRiskSchema).default([]),
    assumptions: z.array(observationSchema).default([]),
    questions: z.array(observationSchema).default([]),
    warnings: z.array(z.string().min(1).max(5_000)).default([]),
  })
  .strict()
  .superRefine((value, context) => {
    validateSourceInventory(value.sourceInventory, value.documents, context);
    validateDocumentsAndCitations(value.documents, value.citations, context);
    validateCitationReferences(
      [
        ...value.currentStateConstraints,
        ...value.designDecisions,
        ...value.evaluationCoverage.map((coverage) => ({
          ...coverage,
          id: coverage.area,
        })),
        ...value.evaluationFindings,
        ...value.risks,
        ...value.assumptions,
        ...value.questions,
      ],
      value.citations,
      "technicalDesignContent",
      context,
    );
    if (value.mode === "design" && value.designDecisions.length === 0) {
      context.addIssue({
        code: "custom",
        path: ["designDecisions"],
        message: "Design mode requires at least one technical design decision.",
      });
    }
    if (
      value.mode === "design" &&
      value.evaluatedDesignDocumentId !== null
    ) {
      context.addIssue({
        code: "custom",
        path: ["evaluatedDesignDocumentId"],
        message: "Design mode cannot identify an evaluated design document.",
      });
    }
    if (value.mode === "design" && value.evaluationCoverage.length > 0) {
      context.addIssue({
        code: "custom",
        path: ["evaluationCoverage"],
        message: "Design mode cannot contain evaluation coverage.",
      });
    }
    if (value.mode === "evaluation" && value.evaluationFindings.length === 0) {
      context.addIssue({
        code: "custom",
        path: ["evaluationFindings"],
        message:
          "Evaluation mode requires at least one technical design finding.",
      });
    }
    const designDocument =
      value.mode === "evaluation"
        ? value.documents.find(
            (document) => document.id === value.evaluatedDesignDocumentId,
          )
        : undefined;
    if (value.mode === "evaluation" && !designDocument) {
      context.addIssue({
        code: "custom",
        path: ["evaluatedDesignDocumentId"],
        message:
          "Evaluation mode requires an evaluated design document included in documents.",
      });
    }
    if (value.mode === "evaluation") {
      const coverageAreas = value.evaluationCoverage.map(
        (coverage) => coverage.area,
      );
      const uniqueAreas = new Set(coverageAreas);
      if (
        coverageAreas.length !== TECHNICAL_DESIGN_AREAS.length ||
        uniqueAreas.size !== TECHNICAL_DESIGN_AREAS.length ||
        TECHNICAL_DESIGN_AREAS.some((area) => !uniqueAreas.has(area))
      ) {
        context.addIssue({
          code: "custom",
          path: ["evaluationCoverage"],
          message:
            "Evaluation mode requires exactly one coverage assessment for every technical-design area.",
        });
      }
      const designCitationIds = new Set(
        value.citations
          .filter(
            (citation) =>
              citation.documentId === value.evaluatedDesignDocumentId,
          )
          .map((citation) => citation.id),
      );
      for (const [path, entries] of [
        ["evaluationCoverage", value.evaluationCoverage],
        ["evaluationFindings", value.evaluationFindings],
      ] as const) {
        for (const entry of entries) {
          if (
            !entry.citationIds.some((citationId) =>
              designCitationIds.has(citationId),
            )
          ) {
            context.addIssue({
              code: "custom",
              path: [path, entry.area, "citationIds"],
              message:
                "Evaluation coverage and findings must cite the evaluated design document.",
            });
          }
        }
      }
    }
    if (
      value.mode === "design" &&
      value.evaluationFindings.length > 0
    ) {
      context.addIssue({
        code: "custom",
        path: ["evaluationFindings"],
        message: "Design mode cannot contain evaluation findings.",
      });
    }
    if (
      value.mode === "evaluation" &&
      value.designDecisions.length > 0
    ) {
      context.addIssue({
        code: "custom",
        path: ["designDecisions"],
        message: "Evaluation mode cannot introduce design decisions.",
      });
    }
  });
export type TechnicalDesignPackage = z.infer<
  typeof technicalDesignPackageSchema
>;

const storyDraftContentSchema = z
  .string()
  .min(1)
  .refine(
    (value) =>
      !/\b(?:CLIENT NAME|APPLICATION NAME|INSTANCE NAME)\b/i.test(value),
    "Delivered Story content cannot contain generic client, application, or instance placeholders.",
  );

const storyDraftObservationSchema = z
  .object({
    id: z.string().min(1).max(200),
    text: storyDraftContentSchema,
    citationIds: citationIdsSchema,
  })
  .strict();

export const assistedAcceptanceCriterionSchema = z.object({
  id: z.string().min(1),
  text: storyDraftContentSchema.refine(
    (value) => {
      const clauses = value
        .trim()
        .match(/^Given\b([\s\S]*?)\bWhen\b([\s\S]*?)\bThen\b([\s\S]*)$/i);
      return (
        clauses !== null &&
        clauses.slice(1).every((clause) => /\w/.test(clause))
      );
    },
    "Acceptance criteria must use explicit Given / When / Then format.",
  ),
  citationIds: z.array(z.string().min(1)).min(1),
});

export const assistedStorySchema = z.object({
  id: z.string().min(1),
  title: storyDraftContentSchema,
  userStory: storyDraftContentSchema.optional(),
  description: storyDraftContentSchema,
  citationIds: z.array(z.string().min(1)).min(1),
  acceptanceCriteria: z.array(assistedAcceptanceCriterionSchema).min(1),
  dependencyIds: z.array(z.string().min(1)).default([]),
  assumptions: z.array(storyDraftContentSchema).default([]),
  questions: z.array(storyDraftContentSchema).default([]),
});

export const assistedEpicSchema = z.object({
  id: z.string().min(1),
  title: storyDraftContentSchema,
  objective: storyDraftContentSchema,
  storyIds: z.array(z.string().min(1)).min(1),
  citationIds: z.array(z.string().min(1)).min(1),
});

export const storyDraftPackageSchema = z
  .object({
    contractVersion: z.literal(ASSISTED_CONTRACT_VERSION),
    packageType: z.literal("story_draft"),
    packageId: z.string().min(1),
    title: storyDraftContentSchema,
    artifacts: assistedArtifactPairSchema,
    sourceInventory: z.array(ingestedFileInventorySchema).min(1),
    documents: z.array(normalizedInputDocumentSchema).min(1),
    authoritativeDocumentIds: z.array(z.string().min(1)).min(1),
    citations: z.array(assistedCitationSchema).min(1),
    epics: z.array(assistedEpicSchema).min(1),
    stories: z.array(assistedStorySchema).min(1),
    assumptions: z.array(storyDraftObservationSchema).default([]),
    questions: z.array(storyDraftObservationSchema).default([]),
    warnings: z.array(storyDraftContentSchema).default([]),
    // Major changes are designed before stories are written; only a human-confirmed
    // minor change (a label, a form question) may skip the design.
    designBasis: z.discriminatedUnion("kind", [
      z
        .object({
          kind: z.literal("technical_design"),
          path: filePathSchema.max(4_096),
          packageId: z.string().min(1),
        })
        .strict(),
      z
        .object({
          kind: z.literal("not_required"),
          changeSize: z.literal("minor"),
          reason: z.string().min(10).max(2_000),
          confirmedAt: z.string().datetime(),
        })
        .strict(),
    ]),
  })
  .superRefine((value, context) => {
    if (value.designBasis.kind === "technical_design") {
      const stem = resolve(value.designBasis.path).replace(/\.(json|md)$/i, "").toLocaleLowerCase();
      const designDocument = value.documents.find(
        (document) => resolve(document.sourcePath).replace(/\.(json|md)$/i, "").toLocaleLowerCase() === stem,
      );
      if (!designDocument || !value.authoritativeDocumentIds.includes(designDocument.id)) {
        context.addIssue({
          code: "custom",
          path: ["designBasis", "path"],
          message: "The technical design the stories are based on must be one of their authoritative documents.",
        });
      }
    } else if (value.epics.length > 1 || value.stories.length > 3) {
      context.addIssue({
        code: "custom",
        path: ["designBasis"],
        message: `A minor change has at most 1 epic and 3 stories (this draft has ${value.epics.length} and ${value.stories.length}); design it first.`,
      });
    }
    validateSourceInventory(value.sourceInventory, value.documents, context);
    validateDocumentsAndCitations(value.documents, value.citations, context);
    const documentIds = new Set(value.documents.map((document) => document.id));
    const authoritativeDocumentIds = new Set<string>();
    for (const documentId of value.authoritativeDocumentIds) {
      if (authoritativeDocumentIds.has(documentId)) {
        context.addIssue({
          code: "custom",
          path: ["authoritativeDocumentIds"],
          message: `Duplicate authoritative document '${documentId}'.`,
        });
      }
      authoritativeDocumentIds.add(documentId);
      if (!documentIds.has(documentId)) {
        context.addIssue({
          code: "custom",
          path: ["authoritativeDocumentIds"],
          message: `Unknown authoritative document '${documentId}'.`,
        });
      }
    }
    const citations = [
      ...value.epics,
      ...value.stories,
      ...value.stories.flatMap((story) => story.acceptanceCriteria),
      ...value.assumptions,
      ...value.questions,
    ];
    validateCitationReferences(
      citations,
      value.citations,
      "storyContent",
      context,
    );
    const citationsById = new Map(
      value.citations.map((citation) => [citation.id, citation]),
    );
    for (const content of [
      ...value.epics,
      ...value.stories,
      ...value.stories.flatMap((story) => story.acceptanceCriteria),
    ]) {
      const hasAuthoritativeCitation = content.citationIds.some((citationId) => {
        const citation = citationsById.get(citationId);
        return (
          citation !== undefined &&
          authoritativeDocumentIds.has(citation.documentId)
        );
      });
      if (!hasAuthoritativeCitation) {
        context.addIssue({
          code: "custom",
          path: ["storyContent", content.id, "citationIds"],
          message: `'${content.id}' must cite at least one authoritative document.`,
        });
      }
    }

    const storyIds = new Set<string>();
    const storyById = new Map(value.stories.map((story) => [story.id, story]));
    for (const story of value.stories) {
      if (storyIds.has(story.id)) {
        context.addIssue({
          code: "custom",
          path: ["stories", story.id],
          message: `Duplicate story ID '${story.id}'.`,
        });
      }
      storyIds.add(story.id);
      const criterionIds = new Set<string>();
      for (const criterion of story.acceptanceCriteria) {
        if (criterionIds.has(criterion.id)) {
          context.addIssue({
            code: "custom",
            path: ["stories", story.id, "acceptanceCriteria", criterion.id],
            message: `Duplicate acceptance criterion ID '${criterion.id}'.`,
          });
        }
        criterionIds.add(criterion.id);
      }
      for (const dependencyId of story.dependencyIds) {
        if (!storyById.has(dependencyId)) {
          context.addIssue({
            code: "custom",
            path: ["stories", story.id, "dependencyIds"],
            message: `Story '${story.id}' references unknown dependency '${dependencyId}'.`,
          });
        } else if (dependencyId === story.id) {
          context.addIssue({
            code: "custom",
            path: ["stories", story.id, "dependencyIds"],
            message: `Story '${story.id}' cannot depend on itself.`,
          });
        }
      }
    }

    const memberships = new Map<string, number>();
    const epicIds = new Set<string>();
    for (const epic of value.epics) {
      if (epicIds.has(epic.id)) {
        context.addIssue({
          code: "custom",
          path: ["epics", epic.id],
          message: `Duplicate epic ID '${epic.id}'.`,
        });
      }
      epicIds.add(epic.id);
      for (const storyId of epic.storyIds) {
        if (!storyById.has(storyId)) {
          context.addIssue({
            code: "custom",
            path: ["epics", epic.id, "storyIds"],
            message: `Epic '${epic.id}' references unknown story '${storyId}'.`,
          });
        }
        memberships.set(storyId, (memberships.get(storyId) ?? 0) + 1);
      }
    }
    for (const storyId of storyIds) {
      if (memberships.get(storyId) !== 1) {
        context.addIssue({
          code: "custom",
          path: ["stories", storyId],
          message: `Story '${storyId}' must belong to exactly one epic.`,
        });
      }
    }

    const visiting = new Set<string>();
    const visited = new Set<string>();
    const visit = (storyId: string): void => {
      if (visiting.has(storyId)) {
        context.addIssue({
          code: "custom",
          path: ["stories", storyId, "dependencyIds"],
          message: `Story dependency cycle includes '${storyId}'.`,
        });
        return;
      }
      if (visited.has(storyId)) {
        return;
      }
      visiting.add(storyId);
      storyById.get(storyId)?.dependencyIds.forEach(visit);
      visiting.delete(storyId);
      visited.add(storyId);
    };
    storyIds.forEach(visit);
  });
export type StoryDraftPackage = z.infer<typeof storyDraftPackageSchema>;

export const TEST_SCENARIO_CATEGORIES = [
  "functional",
  "validation",
  "permissions",
  "security",
  "integration",
  "negative",
  "regression",
  "recovery",
  "ui",
  "operations",
  "performance",
] as const;

const testPlanAcceptanceCriterionSchema = z
  .object({
    id: z.string().min(1).max(200),
    text: z.string().min(1).max(10_000),
    citationIds: z.array(z.string().min(1).max(200)).min(1).max(100),
  })
  .strict();

const testPlanSourceStorySchema = z
  .object({
    id: z.string().min(1).max(200),
    title: z.string().min(1).max(1_000),
    acceptanceCriteria: z
      .array(testPlanAcceptanceCriterionSchema)
      .max(500),
    citationIds: z.array(z.string().min(1).max(200)).min(1).max(100),
  })
  .strict();

// At most this many inferred edge-case scenarios per acceptance criterion.
export const MAX_INFERRED_SCENARIOS_PER_CRITERION = 2;

export const testScenarioSchema = z
  .object({
    id: z.string().min(1).max(200),
    storyId: z.string().min(1).max(200),
    // Required except for design-sourced scenarios, which test a design decision the criteria do not state.
    acceptanceCriterionIds: z
      .array(z.string().min(1).max(200))
      .max(100),
    title: z.string().min(1).max(1_000),
    given: z.string().min(1).max(10_000),
    when: z.string().min(1).max(10_000),
    then: z.string().min(1).max(10_000),
    category: z.enum(TEST_SCENARIO_CATEGORIES),
    priority: z.enum(["high", "medium", "low"]),
    source: z.enum(["acceptance_criteria", "inferred", "design"]),
    // Technical design decision IDs (TD-NN) a design-sourced scenario tests.
    designDecisionIds: z.array(z.string().min(1).max(200)).max(50).optional(),
    // Whether the scenario suits ServiceNow's Automated Test Framework, when the project uses ATF.
    atf: z
      .object({ candidate: z.boolean(), reason: z.string().min(1).max(1_000) })
      .strict()
      .optional(),
    citationIds: z.array(z.string().min(1).max(200)).min(1).max(100),
  })
  .strict();

export const testCoverageGapSchema = z
  .object({
    id: z.string().min(1).max(200),
    storyId: z.string().min(1).max(200),
    acceptanceCriterionId: z.string().min(1).max(200).nullable(),
    reason: z.enum([
      "missing_acceptance_criteria",
      "vague",
      "conflicting",
      "untestable",
      "missing_detail",
    ]),
    description: z.string().min(1).max(10_000),
    citationIds: z.array(z.string().min(1).max(200)).min(1).max(100),
  })
  .strict();

const testPlanArtifactSchema = z
  .object({
    markdown: filePathSchema.max(4_096),
    json: filePathSchema.max(4_096),
  })
  .strict();

export const testPlanPackageSchema = z
  .object({
    contractVersion: z.literal(ASSISTED_CONTRACT_VERSION),
    packageType: z.literal("test_plan"),
    packageId: z.string().min(1).max(200),
    title: z.string().min(1).max(500),
    application: z.string().min(1).max(500),
    sourceStoryDocumentId: z.string().min(1).max(200),
    // The technical design used as a second source, when one was supplied.
    sourceDesignDocumentId: z.string().min(1).max(200).optional(),
    // From the project setup: when "enabled", every scenario says whether it is an ATF candidate.
    atf: z.enum(["enabled", "deferred", "unknown"]).optional(),
    artifacts: testPlanArtifactSchema,
    sourceInventory: z.array(ingestedFileInventorySchema).min(1),
    documents: z.array(normalizedInputDocumentSchema).min(1),
    citations: z.array(assistedCitationSchema).min(1),
    stories: z.array(testPlanSourceStorySchema).min(1).max(1_000),
    scenarios: z.array(testScenarioSchema).max(20_000),
    coverageGaps: z.array(testCoverageGapSchema).max(5_000).default([]),
    assumptions: z.array(observationSchema).default([]),
    warnings: z.array(z.string().min(1).max(5_000)).default([]),
  })
  .strict()
  .superRefine((value, context) => {
    validateSourceInventory(value.sourceInventory, value.documents, context);
    validateDocumentsAndCitations(value.documents, value.citations, context);
    if (
      !value.documents.some(
        (document) => document.id === value.sourceStoryDocumentId,
      )
    ) {
      context.addIssue({
        code: "custom",
        path: ["sourceStoryDocumentId"],
        message:
          "Test plan sourceStoryDocumentId must identify an included document.",
      });
    }
    validateCitationReferences(
      [
        ...value.stories,
        ...value.stories.flatMap((story) => story.acceptanceCriteria),
        ...value.scenarios,
        ...value.coverageGaps,
        ...value.assumptions,
      ],
      value.citations,
      "testPlanContent",
      context,
    );
    const sourceCitationIds = new Set(
      value.citations
        .filter(
          (citation) => citation.documentId === value.sourceStoryDocumentId,
        )
        .map((citation) => citation.id),
    );
    const storyById = new Map<string, (typeof value.stories)[number]>();
    const criterionToStory = new Map<string, string>();
    for (const story of value.stories) {
      if (storyById.has(story.id)) {
        context.addIssue({
          code: "custom",
          path: ["stories", story.id],
          message: `Duplicate test-plan Story ID '${story.id}'.`,
        });
      }
      storyById.set(story.id, story);
      if (
        !story.citationIds.some((citationId) =>
          sourceCitationIds.has(citationId),
        )
      ) {
        context.addIssue({
          code: "custom",
          path: ["stories", story.id, "citationIds"],
          message: `Test-plan Story '${story.id}' must cite the source Story document.`,
        });
      }
      for (const criterion of story.acceptanceCriteria) {
        if (criterionToStory.has(criterion.id)) {
          context.addIssue({
            code: "custom",
            path: ["stories", story.id, "acceptanceCriteria", criterion.id],
            message: `Duplicate test-plan acceptance criterion ID '${criterion.id}'.`,
          });
        }
        criterionToStory.set(criterion.id, story.id);
        if (
          !criterion.citationIds.some((citationId) =>
            sourceCitationIds.has(citationId),
          )
        ) {
          context.addIssue({
            code: "custom",
            path: [
              "stories",
              story.id,
              "acceptanceCriteria",
              criterion.id,
              "citationIds",
            ],
            message: `Acceptance criterion '${criterion.id}' must cite the source Story document.`,
          });
        }
      }
    }

    const scenarioIds = new Set<string>();
    const coveredStories = new Set<string>();
    const coveredCriteria = new Set<string>();
    const inferredPerCriterion = new Map<string, number>();
    const designCitationIds = new Set(
      value.citations
        .filter((citation) => citation.documentId === value.sourceDesignDocumentId)
        .map((citation) => citation.id),
    );
    if (
      value.sourceDesignDocumentId &&
      !value.documents.some((document) => document.id === value.sourceDesignDocumentId)
    ) {
      context.addIssue({
        code: "custom",
        path: ["sourceDesignDocumentId"],
        message: "Test plan sourceDesignDocumentId must identify an included document.",
      });
    }
    for (const scenario of value.scenarios) {
      if (scenarioIds.has(scenario.id)) {
        context.addIssue({
          code: "custom",
          path: ["scenarios", scenario.id],
          message: `Duplicate test scenario ID '${scenario.id}'.`,
        });
      }
      scenarioIds.add(scenario.id);
      if (!storyById.has(scenario.storyId)) {
        context.addIssue({
          code: "custom",
          path: ["scenarios", scenario.id, "storyId"],
          message: `Scenario '${scenario.id}' references unknown Story '${scenario.storyId}'.`,
        });
      } else {
        coveredStories.add(scenario.storyId);
      }
      for (const criterionId of scenario.acceptanceCriterionIds) {
        const criterion = storyById
          .get(scenario.storyId)
          ?.acceptanceCriteria.find(
            (candidate) => candidate.id === criterionId,
          );
        if (!criterion || criterionToStory.get(criterionId) !== scenario.storyId) {
          context.addIssue({
            code: "custom",
            path: ["scenarios", scenario.id, "acceptanceCriterionIds"],
            message: `Scenario '${scenario.id}' references criterion '${criterionId}' outside Story '${scenario.storyId}'.`,
          });
        } else {
          coveredCriteria.add(criterionId);
          if (
            !scenario.citationIds.some((citationId) =>
              criterion.citationIds.includes(citationId),
            )
          ) {
            context.addIssue({
              code: "custom",
              path: ["scenarios", scenario.id, "citationIds"],
              message: `Scenario '${scenario.id}' must cite referenced acceptance criterion '${criterionId}'.`,
            });
          }
        }
      }
      if (
        scenario.source !== "design" &&
        !scenario.citationIds.some((citationId) =>
          sourceCitationIds.has(citationId),
        )
      ) {
        context.addIssue({
          code: "custom",
          path: ["scenarios", scenario.id, "citationIds"],
          message: `Scenario '${scenario.id}' must cite the source Story document.`,
        });
      }
      if (scenario.source !== "design" && scenario.acceptanceCriterionIds.length === 0) {
        context.addIssue({
          code: "custom",
          path: ["scenarios", scenario.id, "acceptanceCriterionIds"],
          message: `Scenario '${scenario.id}' must reference at least one acceptance criterion (only design-sourced scenarios may test a design decision alone).`,
        });
      }
      if (scenario.source === "design") {
        if (!value.sourceDesignDocumentId || !scenario.citationIds.some((id) => designCitationIds.has(id))) {
          context.addIssue({
            code: "custom",
            path: ["scenarios", scenario.id, "citationIds"],
            message: `Design-sourced scenario '${scenario.id}' must cite the technical design (sourceDesignDocumentId).`,
          });
        }
        if (!scenario.designDecisionIds || scenario.designDecisionIds.length === 0) {
          context.addIssue({
            code: "custom",
            path: ["scenarios", scenario.id, "designDecisionIds"],
            message: `Design-sourced scenario '${scenario.id}' must name the design decisions (TD-NN) it tests.`,
          });
        }
      }
      if (scenario.source === "inferred") {
        if (scenario.priority === "high") {
          context.addIssue({
            code: "custom",
            path: ["scenarios", scenario.id, "priority"],
            message: `Inferred scenario '${scenario.id}' cannot be high priority.`,
          });
        }
        for (const criterionId of scenario.acceptanceCriterionIds) {
          const count = (inferredPerCriterion.get(criterionId) ?? 0) + 1;
          inferredPerCriterion.set(criterionId, count);
          if (count === MAX_INFERRED_SCENARIOS_PER_CRITERION + 1) {
            context.addIssue({
              code: "custom",
              path: ["scenarios", scenario.id, "acceptanceCriterionIds"],
              message: `Criterion '${criterionId}' has more than ${MAX_INFERRED_SCENARIOS_PER_CRITERION} inferred edge-case scenarios.`,
            });
          }
        }
      }
      if (value.atf === "enabled" && !scenario.atf) {
        context.addIssue({
          code: "custom",
          path: ["scenarios", scenario.id, "atf"],
          message: `The project uses ATF, so scenario '${scenario.id}' must say whether it is an ATF candidate and why.`,
        });
      }
    }

    const gapIds = new Set<string>();
    const gapStories = new Set<string>();
    const gapCriteria = new Set<string>();
    for (const gap of value.coverageGaps) {
      if (gapIds.has(gap.id)) {
        context.addIssue({
          code: "custom",
          path: ["coverageGaps", gap.id],
          message: `Duplicate coverage-gap ID '${gap.id}'.`,
        });
      }
      gapIds.add(gap.id);
      if (!storyById.has(gap.storyId)) {
        context.addIssue({
          code: "custom",
          path: ["coverageGaps", gap.id, "storyId"],
          message: `Coverage gap '${gap.id}' references unknown Story '${gap.storyId}'.`,
        });
      } else {
        gapStories.add(gap.storyId);
      }
      if (gap.acceptanceCriterionId !== null) {
        if (criterionToStory.get(gap.acceptanceCriterionId) !== gap.storyId) {
          context.addIssue({
            code: "custom",
            path: ["coverageGaps", gap.id, "acceptanceCriterionId"],
            message: `Coverage gap '${gap.id}' references a criterion outside Story '${gap.storyId}'.`,
          });
        } else {
          gapCriteria.add(gap.acceptanceCriterionId);
          const criterion = storyById
            .get(gap.storyId)
            ?.acceptanceCriteria.find(
              (candidate) =>
                candidate.id === gap.acceptanceCriterionId,
            );
          if (
            !gap.citationIds.some((citationId) =>
              criterion?.citationIds.includes(citationId),
            )
          ) {
            context.addIssue({
              code: "custom",
              path: ["coverageGaps", gap.id, "citationIds"],
              message: `Coverage gap '${gap.id}' must cite its acceptance criterion.`,
            });
          }
        }
      } else if (
        !gap.citationIds.some((citationId) =>
          sourceCitationIds.has(citationId),
        )
      ) {
        context.addIssue({
          code: "custom",
          path: ["coverageGaps", gap.id, "citationIds"],
          message: `Story-level coverage gap '${gap.id}' must cite the source Story document.`,
        });
      }
    }
    for (const story of value.stories) {
      if (!coveredStories.has(story.id) && !gapStories.has(story.id)) {
        context.addIssue({
          code: "custom",
          path: ["stories", story.id],
          message: `Story '${story.id}' requires scenarios or a coverage gap.`,
        });
      }
      for (const criterion of story.acceptanceCriteria) {
        if (
          !coveredCriteria.has(criterion.id) &&
          !gapCriteria.has(criterion.id)
        ) {
          context.addIssue({
            code: "custom",
            path: ["stories", story.id, "acceptanceCriteria", criterion.id],
            message: `Acceptance criterion '${criterion.id}' requires a scenario or coverage gap.`,
          });
        }
      }
    }
  });
export type TestPlanPackage = z.infer<typeof testPlanPackageSchema>;

export const REQUIREMENT_TYPES = [
  "functional",
  "non_functional",
  "constraint",
  "assumption",
] as const;

export const REQUIREMENT_CATEGORIES = [
  "integration",
  "security",
  "data",
  "ux",
  "reporting",
  "performance",
  "compliance",
  "operations",
  "other",
] as const;

export const REQUIREMENT_PRIORITY_LEVELS = [
  "high",
  "medium",
  "low",
  "unspecified",
] as const;
export const REQUIREMENT_PRIORITY_BASES = [
  "stated",
  "inferred",
  "not_stated",
] as const;

export const extractedRequirementSchema = z
  .object({
    id: z.string().min(1).max(200),
    title: z.string().min(1).max(500),
    verbatimText: z.string().min(1).max(5_000),
    type: z.enum(REQUIREMENT_TYPES),
    categories: z.array(z.enum(REQUIREMENT_CATEGORIES)).min(1).max(9),
    priority: z.enum(REQUIREMENT_PRIORITY_LEVELS),
    priorityBasis: z.enum(REQUIREMENT_PRIORITY_BASES),
    isAmbiguous: z.boolean(),
    ambiguityNote: z.string().min(1).max(2_000).optional(),
    splitGroupId: z.string().min(1).max(200).optional(),
    citationIds: z.array(z.string().min(1).max(200)).min(1).max(50),
  })
  .strict();
export type ExtractedRequirement = z.infer<typeof extractedRequirementSchema>;

const requirementsExtractionArtifactPairSchema = z
  .object({
    html: filePathSchema.max(4_096),
    json: filePathSchema.max(4_096),
  })
  .strict();

export const requirementsExtractionPackageSchema = z
  .object({
    contractVersion: z.literal(ASSISTED_CONTRACT_VERSION),
    packageType: z.literal("requirements_extraction"),
    packageId: z.string().min(1).max(200),
    title: z.string().min(1).max(500),
    summary: z.string().min(1).max(20_000),
    artifacts: requirementsExtractionArtifactPairSchema,
    sourceInventory: z.array(ingestedFileInventorySchema).min(1),
    documents: z.array(normalizedInputDocumentSchema).min(1),
    citations: z.array(assistedCitationSchema).min(1),
    requirements: z.array(extractedRequirementSchema).min(1).max(5_000),
    assumptions: z.array(observationSchema).default([]),
    questions: z.array(observationSchema).default([]),
    warnings: z.array(z.string().min(1).max(5_000)).default([]),
    // The same requirement in two places, or two places that disagree. Entries are never merged; a
    // conflict is also raised as an open question.
    crossReferences: z
      .array(
        z
          .object({
            id: z.string().regex(/^XR-[0-9]{2,}$/),
            kind: z.enum(["possible_duplicate", "conflict"]),
            requirementIds: z.array(z.string().min(1).max(200)).min(2).max(20),
            note: z.string().min(1).max(2_000),
            questionId: z.string().min(1).max(200).optional(),
          })
          .strict(),
      )
      .max(1_000)
      .default([]),
    // Every included document either yields a requirement or is listed here with why (newer registers).
    noRequirementsFound: z
      .array(z.object({ documentId: z.string().min(1).max(200), reason: z.string().min(1).max(2_000) }).strict())
      .max(1_000)
      .optional(),
    // When an earlier register exists for the same work: what changed since it.
    comparedTo: z.object({ path: filePathSchema, packageId: z.string().min(1).max(200) }).strict().optional(),
    changes: z
      .array(
        z
          .object({
            kind: z.enum(["added", "removed", "reworded"]),
            requirementId: z.string().min(1).max(200).optional(),
            previousRequirementId: z.string().min(1).max(200).optional(),
            note: z.string().min(1).max(2_000),
          })
          .strict(),
      )
      .max(5_000)
      .optional(),
  })
  .strict()
  .superRefine((value, context) => {
    const issue = (path: (string | number)[], message: string): void => context.addIssue({ code: "custom", path, message });
    const known = new Set(value.requirements.map((requirement) => requirement.id));
    const questionIds = new Set(value.questions.map((question) => question.id));
    for (const reference of value.crossReferences) {
      if (new Set(reference.requirementIds).size !== reference.requirementIds.length) issue(["crossReferences", reference.id], `${reference.id} lists a requirement twice.`);
      for (const id of reference.requirementIds) {
        if (!known.has(id)) issue(["crossReferences", reference.id], `${reference.id} references unknown requirement '${id}'.`);
      }
      if (reference.kind === "conflict" && (!reference.questionId || !questionIds.has(reference.questionId))) {
        issue(["crossReferences", reference.id, "questionId"], `Conflict ${reference.id} must be raised as an open question (questionId).`);
      }
    }
    if (value.noRequirementsFound) {
      const citationDocument = new Map(value.citations.map((citation) => [citation.id, citation.documentId]));
      const yielding = new Set(value.requirements.flatMap((requirement) => requirement.citationIds.map((id) => citationDocument.get(id))));
      const listed = new Set(value.noRequirementsFound.map((entry) => entry.documentId));
      for (const document of value.documents) {
        if (!yielding.has(document.id) && !listed.has(document.id)) {
          issue(["noRequirementsFound"], `Document '${document.title}' (${document.id}) yielded no requirement and is not listed in noRequirementsFound.`);
        }
      }
    }
    if (value.comparedTo && !value.changes) issue(["changes"], "A register compared to an earlier one lists its changes (an empty list means none).");
    if (value.changes && !value.comparedTo) issue(["comparedTo"], "Changes need the earlier register they are measured against (comparedTo).");
    (value.changes ?? []).forEach((change, index) => {
      if (change.kind !== "removed" && (!change.requirementId || !known.has(change.requirementId))) {
        issue(["changes", index, "requirementId"], `An ${change.kind} change names the current requirement it concerns.`);
      }
      if (change.kind !== "added" && !change.previousRequirementId) {
        issue(["changes", index, "previousRequirementId"], `A ${change.kind} change names the earlier requirement it concerns.`);
      }
    });
  })
  .superRefine((value, context) => {
    validateSourceInventory(value.sourceInventory, value.documents, context);
    validateDocumentsAndCitations(value.documents, value.citations, context);
    validateCitationReferences(
      [...value.requirements, ...value.assumptions, ...value.questions],
      value.citations,
      "requirementContent",
      context,
    );

    const citationsById = new Map(
      value.citations.map((citation) => [citation.id, citation]),
    );
    const requirementIds = new Set<string>();
    for (const requirement of value.requirements) {
      if (requirementIds.has(requirement.id)) {
        context.addIssue({
          code: "custom",
          path: ["requirements", requirement.id],
          message: `Duplicate requirement ID '${requirement.id}'.`,
        });
      }
      requirementIds.add(requirement.id);

      if (
        new Set(requirement.categories).size !== requirement.categories.length
      ) {
        context.addIssue({
          code: "custom",
          path: ["requirements", requirement.id, "categories"],
          message: `Requirement '${requirement.id}' lists duplicate category tags.`,
        });
      }

      if (requirement.isAmbiguous && !requirement.ambiguityNote) {
        context.addIssue({
          code: "custom",
          path: ["requirements", requirement.id, "ambiguityNote"],
          message: `Requirement '${requirement.id}' is flagged ambiguous and must include an ambiguityNote.`,
        });
      }
      if (!requirement.isAmbiguous && requirement.ambiguityNote) {
        context.addIssue({
          code: "custom",
          path: ["requirements", requirement.id, "ambiguityNote"],
          message: `Requirement '${requirement.id}' is not flagged ambiguous and must not carry an ambiguityNote.`,
        });
      }

      const basisMatchesLevel =
        (requirement.priority === "unspecified" &&
          requirement.priorityBasis === "not_stated") ||
        (requirement.priority !== "unspecified" &&
          requirement.priorityBasis !== "not_stated");
      if (!basisMatchesLevel) {
        context.addIssue({
          code: "custom",
          path: ["requirements", requirement.id, "priorityBasis"],
          message: `Requirement '${requirement.id}' priority/priorityBasis pairing is inconsistent ('unspecified' must pair with 'not_stated' and vice versa).`,
        });
      }

      const grounded = requirement.citationIds.some(
        (citationId) =>
          citationsById.get(citationId)?.quote === requirement.verbatimText,
      );
      if (!grounded) {
        context.addIssue({
          code: "custom",
          path: ["requirements", requirement.id, "verbatimText"],
          message: `Requirement '${requirement.id}' verbatimText must exactly match the quote of one of its cited citations.`,
        });
      }
    }

    const groups = new Map<string, ExtractedRequirement[]>();
    for (const requirement of value.requirements) {
      if (!requirement.splitGroupId) continue;
      const list = groups.get(requirement.splitGroupId) ?? [];
      list.push(requirement);
      groups.set(requirement.splitGroupId, list);
    }
    for (const [groupId, members] of groups) {
      if (members.length < 2) {
        context.addIssue({
          code: "custom",
          path: ["requirements", groupId, "splitGroupId"],
          message: `splitGroupId '${groupId}' must be shared by at least two requirement entries.`,
        });
      }
      const documentIds = new Set(
        members.flatMap((member) =>
          member.citationIds
            .map((id) => citationsById.get(id)?.documentId)
            .filter((id): id is string => id !== undefined),
        ),
      );
      if (documentIds.size > 1) {
        context.addIssue({
          code: "custom",
          path: ["requirements", groupId, "splitGroupId"],
          message: `splitGroupId '${groupId}' members must cite the same source document.`,
        });
      }
    }
  });
export type RequirementsExtractionPackage = z.infer<
  typeof requirementsExtractionPackageSchema
>;

export const LOE_WORKBOOK_COLUMN_ROLES = [
  "action",
  "functional_group",
  "feature",
  "simple_definition",
  "medium_definition",
  "complex_definition",
  "help",
  "user_story",
  "user_story_abbreviation",
  "user_story_in_out_scope",
  "simple_units",
  "medium_units",
  "complex_units",
  "total_units",
  "line_item_adjustor",
  "comments",
] as const;
export const loeWorkbookColumnRoleSchema = z.enum(LOE_WORKBOOK_COLUMN_ROLES);
export type LoeWorkbookColumnRole = z.infer<typeof loeWorkbookColumnRoleSchema>;

export const loeFunctionalGroupSchema = z
  .object({
    id: z.string().min(1).max(200),
    name: z.string().min(1).max(500),
    headerRow: z.number().int().positive(),
    firstFeatureRow: z.number().int().positive(),
    lastFeatureRow: z.number().int().positive(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.lastFeatureRow < value.firstFeatureRow) {
      context.addIssue({
        code: "custom",
        path: ["lastFeatureRow"],
        message: "lastFeatureRow must not precede firstFeatureRow.",
      });
    }
    if (value.firstFeatureRow <= value.headerRow) {
      context.addIssue({
        code: "custom",
        path: ["firstFeatureRow"],
        message: "firstFeatureRow must come after headerRow.",
      });
    }
  });
export type LoeFunctionalGroup = z.infer<typeof loeFunctionalGroupSchema>;

export const loeFeatureRowSchema = z
  .object({
    row: z.number().int().positive(),
    functionalGroupId: z.string().min(1).max(200),
    feature: z.string().min(1).max(1_000),
    simpleDefinition: z.string().max(10_000).optional(),
    mediumDefinition: z.string().max(10_000).optional(),
    complexDefinition: z.string().max(10_000).optional(),
    helpText: z.string().max(10_000).optional(),
  })
  .strict();
export type LoeFeatureRow = z.infer<typeof loeFeatureRowSchema>;

export const loeWorkbookStructureSchema = z
  .object({
    templateFileName: z.string().min(1).max(1_000),
    templateFingerprint: z.string().min(1).max(200),
    capturedAt: z.string().datetime({ offset: true }),
    sheetName: z.literal("Module Scope"),
    headerRow: z.number().int().positive(),
    columns: z.record(z.string().min(1), z.string().regex(/^[A-Z]+$/)),
    functionalGroups: z.array(loeFunctionalGroupSchema).min(1).max(2_000),
    featureRows: z.array(loeFeatureRowSchema).min(1).max(20_000),
  })
  .strict()
  .superRefine((value, context) => {
    for (const role of Object.keys(value.columns)) {
      if (!LOE_WORKBOOK_COLUMN_ROLES.includes(role as LoeWorkbookColumnRole)) {
        context.addIssue({
          code: "custom",
          path: ["columns", role],
          message: `Unknown LOE workbook column role '${role}'.`,
        });
      }
    }
    for (const requiredRole of ["action", "functional_group", "feature"] as const) {
      if (!value.columns[requiredRole]) {
        context.addIssue({
          code: "custom",
          path: ["columns", requiredRole],
          message: `LOE workbook structure is missing required column role '${requiredRole}'.`,
        });
      }
    }
    const groupIds = new Set<string>();
    for (const group of value.functionalGroups) {
      if (groupIds.has(group.id)) {
        context.addIssue({
          code: "custom",
          path: ["functionalGroups", group.id],
          message: `Duplicate functional group ID '${group.id}'.`,
        });
      }
      groupIds.add(group.id);
    }
    const rows = new Set<number>();
    for (const featureRow of value.featureRows) {
      if (rows.has(featureRow.row)) {
        context.addIssue({
          code: "custom",
          path: ["featureRows", featureRow.row],
          message: `Duplicate feature row '${featureRow.row}'.`,
        });
      }
      rows.add(featureRow.row);
      if (!groupIds.has(featureRow.functionalGroupId)) {
        context.addIssue({
          code: "custom",
          path: ["featureRows", featureRow.row, "functionalGroupId"],
          message: `Feature row '${featureRow.row}' references unknown functional group '${featureRow.functionalGroupId}'.`,
        });
      }
    }
  });
export type LoeWorkbookStructure = z.infer<typeof loeWorkbookStructureSchema>;

export const LOE_STRUCTURAL_CHANGE_KINDS = [
  "functional_group_added",
  "functional_group_removed",
  "functional_group_renamed",
  "feature_row_added",
  "feature_row_removed",
  "feature_row_modified",
  "column_layout_changed",
] as const;

export const loeStructuralChangeSchema = z
  .object({
    kind: z.enum(LOE_STRUCTURAL_CHANGE_KINDS),
    description: z.string().min(1).max(2_000),
  })
  .strict();
export type LoeStructuralChange = z.infer<typeof loeStructuralChangeSchema>;

export const LOE_SCOPE_DECISIONS = ["in_scope", "out_of_scope"] as const;
export const loeScopeDecisionSchema = z.enum(LOE_SCOPE_DECISIONS);

export const LOE_EVIDENCE_BASIS = ["stated", "derived"] as const;
export const loeEvidenceBasisSchema = z.enum(LOE_EVIDENCE_BASIS);

export const LOE_SIZING_BASIS = ["stated", "benchmark"] as const;
export const loeSizingBasisSchema = z.enum(LOE_SIZING_BASIS);

export const loeScopingDecisionSchema = z
  .object({
    id: z.string().min(1).max(200),
    row: z.number().int().positive(),
    functionalGroupId: z.string().min(1).max(200),
    feature: z.string().min(1).max(1_000),
    decision: loeScopeDecisionSchema,
    evidenceBasis: loeEvidenceBasisSchema,
    derivationRationale: z.string().min(1).max(2_000).optional(),
    simpleUnits: z.number().int().nonnegative().default(0),
    mediumUnits: z.number().int().nonnegative().default(0),
    complexUnits: z.number().int().nonnegative().default(0),
    sizingBasis: loeSizingBasisSchema.optional(),
    benchmarkRationale: z.string().min(1).max(2_000).optional(),
    comment: z.string().min(1).max(2_000).optional(),
    rationale: z.string().min(1).max(5_000),
    isAmbiguous: z.boolean(),
    ambiguityNote: z.string().min(1).max(2_000).optional(),
    citationIds: z.array(z.string().min(1).max(200)).min(1).max(500),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.isAmbiguous && !value.ambiguityNote) {
      context.addIssue({
        code: "custom",
        path: ["ambiguityNote"],
        message: `Decision '${value.id}' is flagged ambiguous and must include an ambiguityNote.`,
      });
    }
    if (!value.isAmbiguous && value.ambiguityNote) {
      context.addIssue({
        code: "custom",
        path: ["ambiguityNote"],
        message: `Decision '${value.id}' is not flagged ambiguous and must not carry an ambiguityNote.`,
      });
    }
    if (value.evidenceBasis === "derived" && !value.derivationRationale) {
      context.addIssue({
        code: "custom",
        path: ["derivationRationale"],
        message: `Decision '${value.id}' has evidenceBasis 'derived' and must include a derivationRationale.`,
      });
    }
    if (value.evidenceBasis === "stated" && value.derivationRationale) {
      context.addIssue({
        code: "custom",
        path: ["derivationRationale"],
        message: `Decision '${value.id}' has evidenceBasis 'stated' and must not carry a derivationRationale.`,
      });
    }
    if (value.decision === "out_of_scope" && value.evidenceBasis !== "stated") {
      context.addIssue({
        code: "custom",
        path: ["evidenceBasis"],
        message: `Decision '${value.id}' is out_of_scope and must have evidenceBasis 'stated' — exclusions are never derived.`,
      });
    }
    if (value.sizingBasis === "benchmark" && !value.benchmarkRationale) {
      context.addIssue({
        code: "custom",
        path: ["benchmarkRationale"],
        message: `Decision '${value.id}' has sizingBasis 'benchmark' and must include a benchmarkRationale.`,
      });
    }
    if (value.sizingBasis === "stated" && value.benchmarkRationale) {
      context.addIssue({
        code: "custom",
        path: ["benchmarkRationale"],
        message: `Decision '${value.id}' has sizingBasis 'stated' and must not carry a benchmarkRationale.`,
      });
    }
    const totalUnits =
      value.simpleUnits + value.mediumUnits + value.complexUnits;
    if (value.decision === "out_of_scope" && totalUnits !== 0) {
      context.addIssue({
        code: "custom",
        path: ["decision"],
        message: `Decision '${value.id}' is out_of_scope and must have zero Simple/Medium/Complex units.`,
      });
    }
    if (value.decision === "out_of_scope" && value.sizingBasis) {
      context.addIssue({
        code: "custom",
        path: ["sizingBasis"],
        message: `Decision '${value.id}' is out_of_scope and must not carry a sizingBasis.`,
      });
    }
    if (
      value.decision === "in_scope" &&
      totalUnits === 0 &&
      !value.isAmbiguous
    ) {
      context.addIssue({
        code: "custom",
        path: ["decision"],
        message: `Decision '${value.id}' is in_scope with zero units and must either state nonzero units or be flagged isAmbiguous with an explanatory note.`,
      });
    }
    if (value.isAmbiguous && totalUnits !== 0) {
      context.addIssue({
        code: "custom",
        path: ["isAmbiguous"],
        message: `Decision '${value.id}' is flagged ambiguous and must have zero Simple/Medium/Complex units — an ambiguous row cannot also carry a sizingBasis.`,
      });
    }
    if (value.decision === "in_scope" && totalUnits > 0 && !value.sizingBasis) {
      context.addIssue({
        code: "custom",
        path: ["sizingBasis"],
        message: `Decision '${value.id}' has nonzero units and must declare a sizingBasis ('stated' or 'benchmark').`,
      });
    }
  });
export type LoeScopingDecision = z.infer<typeof loeScopingDecisionSchema>;

const loeArtifactSetSchema = z
  .object({
    html: filePathSchema.max(4_096),
    json: filePathSchema.max(4_096),
    xlsm: filePathSchema.max(4_096).optional(),
  })
  .strict();

export const levelOfEffortPackageSchema = z
  .object({
    contractVersion: z.literal(ASSISTED_CONTRACT_VERSION),
    packageType: z.literal("level_of_effort"),
    packageId: z.string().min(1).max(200),
    title: z.string().min(1).max(500),
    summary: z.string().min(1).max(20_000),
    artifacts: loeArtifactSetSchema,
    requirementsSourcePackageId: z.string().min(1).max(200),
    sourceInventory: z.array(ingestedFileInventorySchema).min(1),
    documents: z.array(normalizedInputDocumentSchema).min(1),
    citations: z.array(assistedCitationSchema).min(1),
    workbookStructure: loeWorkbookStructureSchema,
    structuralChanges: z.array(loeStructuralChangeSchema).default([]),
    decisions: z.array(loeScopingDecisionSchema).min(1).max(20_000),
    assumptions: z.array(observationSchema).default([]),
    questions: z.array(observationSchema).default([]),
    warnings: z.array(z.string().min(1).max(5_000)).default([]),
  })
  .strict()
  .superRefine((value, context) => {
    validateSourceInventory(value.sourceInventory, value.documents, context);
    validateDocumentsAndCitations(value.documents, value.citations, context);
    validateCitationReferences(
      [...value.decisions, ...value.assumptions, ...value.questions],
      value.citations,
      "levelOfEffortContent",
      context,
    );

    const groupIds = new Set(
      value.workbookStructure.functionalGroups.map((group) => group.id),
    );
    const rows = new Set(
      value.workbookStructure.featureRows.map((featureRow) => featureRow.row),
    );
    const decisionIds = new Set<string>();
    const decidedRows = new Set<number>();
    for (const decision of value.decisions) {
      if (decisionIds.has(decision.id)) {
        context.addIssue({
          code: "custom",
          path: ["decisions", decision.id],
          message: `Duplicate decision ID '${decision.id}'.`,
        });
      }
      decisionIds.add(decision.id);
      if (decidedRows.has(decision.row)) {
        context.addIssue({
          code: "custom",
          path: ["decisions", decision.id, "row"],
          message: `Row '${decision.row}' has more than one scoping decision.`,
        });
      }
      decidedRows.add(decision.row);
      if (!rows.has(decision.row)) {
        context.addIssue({
          code: "custom",
          path: ["decisions", decision.id, "row"],
          message: `Decision '${decision.id}' references unknown workbook row '${decision.row}'.`,
        });
      }
      if (!groupIds.has(decision.functionalGroupId)) {
        context.addIssue({
          code: "custom",
          path: ["decisions", decision.id, "functionalGroupId"],
          message: `Decision '${decision.id}' references unknown functional group '${decision.functionalGroupId}'.`,
        });
      }
    }
  });
export type LevelOfEffortPackage = z.infer<typeof levelOfEffortPackageSchema>;

export const programStorageTypeSchema = z.enum(["git", "sharepoint", "local"]);
export type ProgramStorageType = z.infer<typeof programStorageTypeSchema>;

export const programRegistryEntrySchema = z
  .object({
    alias: z.string().min(1),
    client: z.string().min(1),
    program: z.string().min(1),
    storageType: programStorageTypeSchema,
    location: z.string().min(1),
    localRoot: z.string().min(1).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    // Agents write documents to a folder on disk; a SharePoint program needs its OneDrive-synced copy.
    if (value.storageType === "sharepoint" && (!value.localRoot || /^https?:/i.test(value.localRoot))) {
      context.addIssue({
        code: "custom",
        path: ["localRoot"],
        message: `SharePoint program '${value.alias}' needs localRoot: the OneDrive-synced folder of the library on this computer, not its web address.`,
      });
    }
  });
export type ProgramRegistryEntry = z.infer<typeof programRegistryEntrySchema>;

export const programRegistrySchema = z
  .object({
    programs: z.array(programRegistryEntrySchema).default([]),
  })
  .strict()
  .superRefine((value, context) => {
    const aliases = new Set<string>();
    for (const entry of value.programs) {
      if (aliases.has(entry.alias)) {
        context.addIssue({
          code: "custom",
          path: ["programs", entry.alias],
          message: `Duplicate program alias '${entry.alias}'.`,
        });
      }
      aliases.add(entry.alias);
    }
  });
export type ProgramRegistry = z.infer<typeof programRegistrySchema>;

export const programManifestServiceNowInstanceSchema = z
  .object({
    alias: z.string().min(1),
    url: z.string().min(1).optional(),
  })
  .strict();
export type ProgramManifestServiceNowInstance = z.infer<
  typeof programManifestServiceNowInstanceSchema
>;

// ---------------------------------------------------------------------------
// Project setup: the answers to the scaffolding setup interview, recorded once
// per application so later agents read them instead of asking again. Names only,
// never secret values (every object is strict).

export const PROJECT_SETUP_STATUSES = ["answered", "default", "skipped"] as const;
const setupSectionBase = {
  status: z.enum(PROJECT_SETUP_STATUSES),
  decidedAt: z.string().min(1),
  note: z.string().min(1).max(5_000).optional(),
};

export const projectSetupSchema = z
  .object({
    project: z
      .object({
        ...setupSectionBase,
        appForm: z.enum(["fluent", "classic"]).optional(),
        change: z.enum(["new_app", "existing_app"]).optional(),
        scope: z.string().regex(/^x_[a-z0-9]+_[a-z0-9_]+$/).optional(),
        companyCode: z.string().regex(/^[0-9a-z]+$/).optional(),
        localPath: z.string().min(1).optional(),
      })
      .strict()
      .optional(),
    instances: z
      .object({
        ...setupSectionBase,
        list: z
          .array(
            z
              .object({
                alias: z.string().min(1),
                url: z.string().min(1).optional(),
                purpose: z.enum(["dev", "test", "prod"]),
                companyCodeVerifiedAt: z.string().min(1).optional(),
              })
              .strict(),
          )
          .default([]),
      })
      .strict()
      .optional(),
    instanceAccess: z
      .object({
        ...setupSectionBase,
        sdkAlias: z.string().min(1).optional(),
        basicAuthForHumans: z.enum(["allowed", "blocked", "unknown"]).optional(),
      })
      .strict()
      .optional(),
    deploy: z
      .object({
        ...setupSectionBase,
        method: z.enum(["github_actions", "update_set_import", "manual"]).optional(),
        repo: z.string().min(1).optional(),
        environments: z
          .array(
            z
              .object({
                instanceAlias: z.string().min(1),
                githubEnvironment: z.string().min(1),
                authType: z.enum(["basic", "oauth"]),
                secretsInPlace: z.boolean(),
              })
              .strict(),
          )
          .default([]),
        deployUser: z
          .object({ userName: z.string().min(1), identityType: z.enum(["human", "machine"]) })
          .strict()
          .optional(),
      })
      .strict()
      .optional(),
    agile: z
      .object({
        ...setupSectionBase,
        use: z.boolean().optional(),
        framework: z.enum(["classic", "safe", "cwm"]).optional(),
        menuActive: z.enum(["yes", "no", "unknown"]).optional(),
        team: z.object({ name: z.string().min(1).max(80), members: z.array(z.string().min(1)).default([]) }).strict().optional(),
        product: z.object({ name: z.string().min(1).max(100) }).strict().optional(),
        numberingStart: z.number().int().min(1).max(9_999_999).optional(),
        importMethod: z.literal("xml_import").optional(),
      })
      .strict()
      .optional(),
    quality: z
      .object({
        ...setupSectionBase,
        atf: z.enum(["enabled", "deferred"]).optional(),
        runtimeAccessTracking: z.enum(["enforcing", "permissive"]).optional(),
        findingsDecidedBy: z.string().min(1).optional(),
      })
      .strict()
      .optional(),
    decisions: z
      .object({ ...setupSectionBase, logPath: z.string().min(1).optional() })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((value, context) => {
    const issue = (path: (string | number)[], message: string): void => {
      context.addIssue({ code: "custom", path, message });
    };
    const decided = (section: { status: string } | undefined): boolean => Boolean(section && section.status !== "skipped");
    const require = (name: string, section: Record<string, unknown> | undefined, fields: string[]): void => {
      if (!decided(section as { status: string } | undefined)) return;
      for (const field of fields) {
        if (section![field] === undefined) issue([name, field], `An ${section!.status} ${name} section needs '${field}'.`);
      }
    };
    const { project, instances, instanceAccess, deploy, agile, quality, decisions } = value;
    require("project", project, ["appForm", "change"]);
    require("instanceAccess", instanceAccess, ["basicAuthForHumans"]);
    require("deploy", deploy, ["method"]);
    require("agile", agile, ["use"]);
    require("quality", quality, ["atf", "runtimeAccessTracking"]);
    require("decisions", decisions, ["logPath"]);
    if (decided(instances) && instances!.list.length === 0) issue(["instances", "list"], "A decided instances section lists at least one instance.");

    if (project?.scope && project.companyCode && project.change === "new_app") {
      if (!project.scope.startsWith(`x_${project.companyCode}_`)) {
        issue(["project", "scope"], `A new app's scope must start with x_${project.companyCode}_ (the instance company code).`);
      }
      if (project.scope.length > 18) issue(["project", "scope"], "A scope is at most 18 characters.");
    }
    if (decided(deploy) && deploy!.method === "github_actions") {
      if (!deploy!.repo) issue(["deploy", "repo"], "GitHub Actions deploys need the repo.");
      if (deploy!.environments.length === 0) issue(["deploy", "environments"], "GitHub Actions deploys need one environment per target instance.");
      if (deploy!.environments.some((environment) => environment.authType === "oauth") && deploy!.deployUser?.identityType !== "human") {
        issue(["deploy", "deployUser"], "OAuth installs run as a Human deploy user (now-sdk install refuses Machine users).");
      }
    }
    const known = new Set((instances?.list ?? []).map((instance) => instance.alias));
    deploy?.environments.forEach((environment, index) => {
      if (known.size > 0 && !known.has(environment.instanceAlias)) {
        issue(["deploy", "environments", index, "instanceAlias"], `Instance '${environment.instanceAlias}' is not in the instances list.`);
      }
    });
    if (decided(agile) && agile!.use) {
      if (!agile!.framework) issue(["agile", "framework"], "Using Agile needs a framework (classic, safe or cwm).");
      if (!agile!.menuActive) issue(["agile", "menuActive"], "Record whether the framework's menu is active (yes, no, unknown).");
    }
  });
export type ProjectSetup = z.infer<typeof projectSetupSchema>;

export const programManifestProjectSchema = z
  .object({
    application: z.string().min(1),
    repo: z.string().min(1).optional(),
    folder: z.string().min(1).optional(),
    serviceNowInstance: programManifestServiceNowInstanceSchema.optional(),
    setup: projectSetupSchema.optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (!value.repo && !value.folder) {
      context.addIssue({
        code: "custom",
        path: ["repo"],
        message: "Project entry must set either 'repo' or 'folder'.",
      });
    }
  });
export type ProgramManifestProject = z.infer<
  typeof programManifestProjectSchema
>;

export const programManifestSchema = z
  .object({
    program: z.string().min(1),
    client: z.string().min(1),
    storageType: programStorageTypeSchema,
    org: z.string().min(1).optional(),
    root: z.string().min(1).optional(),
    projects: z.array(programManifestProjectSchema).default([]),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.storageType === "git" && !value.org) {
      context.addIssue({
        code: "custom",
        path: ["org"],
        message: "Git-backed manifests must set 'org'.",
      });
    }
    if (value.storageType !== "git" && !value.root) {
      context.addIssue({
        code: "custom",
        path: ["root"],
        message: "SharePoint/local manifests must set 'root'.",
      });
    }
    const applications = new Set<string>();
    for (const project of value.projects) {
      if (applications.has(project.application)) {
        context.addIssue({
          code: "custom",
          path: ["projects", project.application],
          message: `Duplicate application '${project.application}'.`,
        });
      }
      applications.add(project.application);
    }
  });
export type ProgramManifest = z.infer<typeof programManifestSchema>;

export const CODE_REVIEW_SOURCE_KINDS = [
  "fluent",
  "server_script",
  "client_script",
  "update_set_xml",
  "app_xml",
  "config",
  "other",
] as const;
export const CODE_REVIEW_SEVERITIES = [
  "critical",
  "high",
  "medium",
  "low",
  "info",
] as const;
export const CODE_REVIEW_CATEGORIES = [
  "logic",
  "typo",
  "security",
  "performance",
  "best_practice",
  "maintainability",
  "fluent_convention",
  "upgrade_safety",
] as const;
export const CODE_REVIEW_CONFIDENCE_LEVELS = [
  "confirmed",
  "likely",
  "possible",
] as const;
export const CODE_REVIEW_VERIFICATION_STATUSES = [
  "confirmed",
  "refuted",
  "not_checked",
  "not_applicable",
] as const;
export const CODE_REVIEW_DECISION_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "deferred",
] as const;
export const CODE_REVIEW_RESOLUTION_STATUSES = [
  "resolved",
  "unresolved",
  "regressed",
  "not_applicable",
] as const;

const lineNumberSchema = z.number().int().min(1);
const findingIdSchema = z.string().regex(/^F-[0-9]{3,}$/);
const sysIdSchema = z.string().regex(/^[0-9a-f]{32}$/);

export const codeReviewScriptFieldSchema = z
  .object({
    field: z.string().min(1),
    startLine: lineNumberSchema,
    endLine: lineNumberSchema,
  })
  .strict();

export const codeReviewSourceRecordSchema = z
  .object({
    table: z.string().min(1),
    name: z.string().min(1).optional(),
    sysId: sysIdSchema.optional(),
    startLine: lineNumberSchema,
    endLine: lineNumberSchema,
    scriptFields: z.array(codeReviewScriptFieldSchema).default([]),
  })
  .strict();

export const codeReviewSourceSchema = z
  .object({
    id: z.string().min(1).max(200),
    path: filePathSchema.max(4_096),
    kind: z.enum(CODE_REVIEW_SOURCE_KINDS),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    lineCount: z.number().int().min(0),
    records: z.array(codeReviewSourceRecordSchema).default([]),
  })
  .strict();

export const codeReviewDecisionSchema = z
  .object({
    status: z.enum(CODE_REVIEW_DECISION_STATUSES),
    note: z.string().min(1).max(10_000).optional(),
    decidedOn: z.string().datetime().optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.status !== "pending" && !value.decidedOn) {
      context.addIssue({
        code: "custom",
        path: ["decidedOn"],
        message: "A non-pending decision must record 'decidedOn'.",
      });
    }
  });

export const codeReviewFindingSchema = z
  .object({
    id: findingIdSchema,
    title: z.string().min(1).max(500),
    severity: z.enum(CODE_REVIEW_SEVERITIES),
    category: z.enum(CODE_REVIEW_CATEGORIES),
    confidence: z.enum(CODE_REVIEW_CONFIDENCE_LEVELS),
    location: z
      .object({
        sourceId: z.string().min(1),
        path: filePathSchema.max(4_096),
        startLine: lineNumberSchema,
        endLine: lineNumberSchema,
        recordTable: z.string().min(1).optional(),
        recordName: z.string().min(1).optional(),
        sysId: sysIdSchema.optional(),
      })
      .strict(),
    currentCode: z.string().min(1).max(20_000),
    suggestedCode: z.string().min(1).max(20_000).nullable(),
    rationale: z.string().min(1).max(10_000),
    practiceReference: z.string().min(1).max(1_000),
    instanceVerification: z
      .object({
        status: z.enum(CODE_REVIEW_VERIFICATION_STATUSES),
        query: z.string().min(1).max(2_000).optional(),
        result: z.string().min(1).max(5_000).optional(),
      })
      .strict(),
    decision: codeReviewDecisionSchema,
    // A finding the automated fixer must not apply (for example a secret, masked in currentCode).
    manualFix: z.object({ reason: z.string().min(1).max(2_000) }).strict().optional(),
    // A finding held to the project's own standards file rather than ServiceNow's published guidance.
    teamStandard: z
      .object({
        rule: z.string().min(1).max(2_000),
        statedSeverity: z.enum(CODE_REVIEW_SEVERITIES).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

// Replaces a secret's value wherever a finding would otherwise copy it.
export const SECRET_MASK = "[secret masked]";
// Literal credentials in code: a password/key/token assigned a quoted value (not a version number such
// as a dependency named "password": "^4.0.1"), or a well-known key prefix.
export const SECRET_LITERAL =
  /\b(password|passwd|api[_-]?key|apikey|client[_-]?secret|access[_-]?token|auth[_-]?token)\b["']?\s*[:=]\s*["'`](?!\[secret masked\])(?![\^~><=]*\d+(\.\d+)+)[^"'`\s]{6,}["'`]|\b(sk_live_|sk_test_|ghp_|gho_|xox[bp]-|AKIA)[A-Za-z0-9_-]{8,}/i;

export const codeReviewPackageSchema = z
  .object({
    contractVersion: z.literal(ASSISTED_CONTRACT_VERSION),
    packageType: z.literal("code_review"),
    packageId: z.string().min(1),
    title: z.string().min(1),
    summary: z.string().min(1),
    artifacts: assistedArtifactPairSchema,
    target: z
      .object({
        application: z.string().min(1).optional(),
        scope: z.string().min(1).optional(),
        instanceAlias: z.string().min(1).optional(),
      })
      .strict(),
    reviewedSources: z.array(codeReviewSourceSchema).min(1),
    findings: z.array(codeReviewFindingSchema).default([]),
    priorReview: z
      .object({
        packageId: z.string().min(1),
        jsonPath: filePathSchema.max(4_096),
        resolutions: z
          .array(
            z
              .object({
                findingId: findingIdSchema,
                status: z.enum(CODE_REVIEW_RESOLUTION_STATUSES),
                note: z.string().min(1).max(10_000),
              })
              .strict(),
          )
          .default([]),
      })
      .strict()
      .optional(),
    implementation: z
      .object({
        packageId: z.string().min(1),
        jsonPath: filePathSchema.max(4_096),
      })
      .strict()
      .optional(),
    // The project's own coding standards, when it has a file of them.
    teamStandards: z
      .object({ path: filePathSchema.max(4_096), sha256: z.string().regex(/^[0-9a-f]{64}$/) })
      .strict()
      .optional(),
    assumptions: z.array(observationSchema).default([]),
    limitations: z.array(observationSchema).default([]),
    warnings: z.array(z.string().min(1)).default([]),
  })
  .strict()
  .superRefine((value, context) => {
    value.findings.forEach((finding, index) => {
      const issue = (field: string, message: string): void =>
        context.addIssue({ code: "custom", path: ["findings", index, field], message });
      for (const [field, text] of [["currentCode", finding.currentCode], ["suggestedCode", finding.suggestedCode ?? ""], ["rationale", finding.rationale]] as const) {
        if (SECRET_LITERAL.test(text)) issue(field, `Finding '${finding.id}' ${field} holds a secret value; replace it with ${SECRET_MASK} and mark the finding manualFix.`);
      }
      if (finding.currentCode.includes(SECRET_MASK) && !finding.manualFix) {
        issue("manualFix", `Finding '${finding.id}' masks a secret, so it must be marked manualFix (the fixer cannot match masked code).`);
      }
      if (finding.manualFix && finding.suggestedCode !== null) {
        issue("suggestedCode", `Finding '${finding.id}' is a manual fix, so suggestedCode must be null; describe the fix in the rationale.`);
      }
      if (finding.teamStandard) {
        if (!value.teamStandards) issue("teamStandard", `Finding '${finding.id}' cites a team standard, but the review records no teamStandards file.`);
        const allowed = finding.teamStandard.statedSeverity
          ? [finding.teamStandard.statedSeverity]
          : ["medium", "low", "info"];
        if (!allowed.includes(finding.severity)) {
          issue("severity", `Team-standard finding '${finding.id}' is '${finding.severity}'; without a severity stated in the standard it is at most medium.`);
        }
      }
    });
  })
  .superRefine((value, context) => {
    const sources = new Map<string, z.infer<typeof codeReviewSourceSchema>>();
    value.reviewedSources.forEach((source, index) => {
      if (sources.has(source.id)) {
        context.addIssue({
          code: "custom",
          path: ["reviewedSources", index, "id"],
          message: `Duplicate reviewed source id '${source.id}'.`,
        });
      }
      sources.set(source.id, source);
      source.records.forEach((record, recordIndex) => {
        if (
          record.endLine < record.startLine ||
          record.endLine > source.lineCount
        ) {
          context.addIssue({
            code: "custom",
            path: ["reviewedSources", index, "records", recordIndex],
            message: `Record line range ${record.startLine}-${record.endLine} is outside source '${source.id}'.`,
          });
        }
      });
    });

    const findingIds = new Set<string>();
    value.findings.forEach((finding, index) => {
      const path = ["findings", index];
      if (findingIds.has(finding.id)) {
        context.addIssue({
          code: "custom",
          path: [...path, "id"],
          message: `Duplicate finding id '${finding.id}'.`,
        });
      }
      findingIds.add(finding.id);
      const { location } = finding;
      if (location.endLine < location.startLine) {
        context.addIssue({
          code: "custom",
          path: [...path, "location", "endLine"],
          message: `Finding '${finding.id}' endLine precedes startLine.`,
        });
      }
      const source = sources.get(location.sourceId);
      if (!source) {
        context.addIssue({
          code: "custom",
          path: [...path, "location", "sourceId"],
          message: `Finding '${finding.id}' cites unknown source '${location.sourceId}'.`,
        });
      } else {
        if (resolve(source.path) !== resolve(location.path)) {
          context.addIssue({
            code: "custom",
            path: [...path, "location", "path"],
            message: `Finding '${finding.id}' path does not match source '${source.id}'.`,
          });
        }
        if (location.endLine > source.lineCount) {
          context.addIssue({
            code: "custom",
            path: [...path, "location", "endLine"],
            message: `Finding '${finding.id}' ends past the last line of '${source.id}'.`,
          });
        }
      }
      if (
        finding.suggestedCode !== null &&
        finding.suggestedCode.trim() === finding.currentCode.trim()
      ) {
        context.addIssue({
          code: "custom",
          path: [...path, "suggestedCode"],
          message: `Finding '${finding.id}' suggestedCode is identical to currentCode; use null when no code change is proposed.`,
        });
      }
      const verification = finding.instanceVerification;
      const checked =
        verification.status === "confirmed" ||
        verification.status === "refuted";
      if (checked && (!verification.query || !verification.result)) {
        context.addIssue({
          code: "custom",
          path: [...path, "instanceVerification"],
          message: `Finding '${finding.id}' instance verification '${verification.status}' must record its query and result.`,
        });
      }
      if (checked && !value.target.instanceAlias) {
        context.addIssue({
          code: "custom",
          path: [...path, "instanceVerification"],
          message: `Finding '${finding.id}' was verified against an instance but target.instanceAlias is not set.`,
        });
      }
    });

    const resolvedIds = new Set<string>();
    value.priorReview?.resolutions.forEach((resolution, index) => {
      if (resolvedIds.has(resolution.findingId)) {
        context.addIssue({
          code: "custom",
          path: ["priorReview", "resolutions", index, "findingId"],
          message: `Duplicate prior-review resolution for '${resolution.findingId}'.`,
        });
      }
      resolvedIds.add(resolution.findingId);
    });
  });
export type CodeReviewPackage = z.infer<typeof codeReviewPackageSchema>;
export type CodeReviewFinding = z.infer<typeof codeReviewFindingSchema>;

export const CODE_IMPLEMENTATION_MODES = ["build", "fix"] as const;
export const CODE_IMPLEMENTATION_REFERENCE_KINDS = [
  "request",
  "story",
  "acceptance_criterion",
  "design_decision",
  "finding",
  // An ATF test written for a test-plan scenario flagged as an ATF candidate.
  "test_scenario",
] as const;
export const CODE_IMPLEMENTATION_CHANGE_ACTIONS = [
  "created",
  "modified",
  "deleted",
] as const;
export const CODE_IMPLEMENTATION_STORY_STATUSES = [
  "implemented",
  "partial",
  "blocked",
  "not_started",
] as const;
export const CODE_IMPLEMENTATION_FIX_OUTCOMES = [
  "applied",
  "skipped_drift",
  "skipped_not_approved",
  "skipped_no_change",
  "skipped_out_of_scope",
  "failed",
] as const;
export const CODE_IMPLEMENTATION_BUILD_STATUSES = [
  "passed",
  "failed",
  "not_run",
] as const;

const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/);
const packageReferenceSchema = z
  .object({
    path: filePathSchema.max(4_096),
    packageId: z.string().min(1).optional(),
  })
  .strict();

// Fluent definitions and keys.ts must never be deleted by the writer: removing them
// generates upgrade-time deletes on every instance the app is installed on.
function isFluentDefinitionPath(path: string): boolean {
  return /\.now\.ts$/i.test(path) || /(^|[\\/])keys\.ts$/i.test(path);
}

function isInsideRoot(root: string, path: string): boolean {
  const fromRoot = relative(resolve(root), resolve(path));
  return fromRoot !== "" && !fromRoot.startsWith("..") && !isAbsolute(fromRoot);
}

export const codeImplementationChangeSchema = z
  .object({
    path: filePathSchema.max(4_096),
    action: z.enum(CODE_IMPLEMENTATION_CHANGE_ACTIONS),
    sha256After: sha256Schema.optional(),
    implements: z
      .array(
        z
          .object({
            kind: z.enum(CODE_IMPLEMENTATION_REFERENCE_KINDS),
            id: z.string().min(1).max(200),
          })
          .strict(),
      )
      .min(1),
    summary: z.string().min(1).max(5_000),
  })
  .strict();

export const CODE_IMPLEMENTATION_OUTPUT_FORMS = [
  "fluent",
  "copy_paste",
  "background_script",
  "fix_script",
] as const;
export const CODE_IMPLEMENTATION_APP_FORMS = ["fluent", "classic"] as const;
export const CODE_IMPLEMENTATION_APP_LOCATIONS = ["local_project", "git_repo", "instance"] as const;
export const CODE_IMPLEMENTATION_CHANGE_SOURCES = ["stories", "findings", "request"] as const;
export const CODE_IMPLEMENTATION_STATE_METHODS = [
  "local_project",
  "instance_query",
  "update_set_export",
  "research_report",
] as const;
export const CODE_IMPLEMENTATION_PARITY = ["matches", "known_differences", "differs", "not_checked"] as const;
export const CODE_IMPLEMENTATION_STATE_CHECKS = ["matches", "differs", "missing", "new"] as const;
export const CODE_IMPLEMENTATION_RUN_STATUSES = ["completed", "stopped"] as const;
export const CODE_IMPLEMENTATION_KNOWN_DIFFERENCE_KINDS = ["records", "undeployed_commits"] as const;
export const CODE_IMPLEMENTATION_DELIVERABLE_KINDS = [
  "background_script",
  "fix_script",
  "rollback_script",
  "readme",
  "paste_instructions",
] as const;

export const codeImplementationDeliverableSchema = z
  .object({
    id: z.string().regex(/^D-[0-9]{2,}$/),
    kind: z.enum(CODE_IMPLEMENTATION_DELIVERABLE_KINDS),
    title: z.string().min(1).max(500),
    path: filePathSchema.max(4_096).optional(),
    sha256: sha256Schema.optional(),
    order: z.number().int().min(1).optional(),
    applicationScope: z.string().min(1).max(100).optional(),
    updateSetGuidance: z.string().min(1).max(2_000).optional(),
    rollbackFor: z.string().regex(/^D-[0-9]{2,}$/).optional(),
    // Copy/paste instructions: where to go and exactly what to set, rendered into the report.
    paste: z
      .object({
        navigation: z.string().min(1).max(500),
        record: z.string().min(1).max(500),
        fields: z
          .array(
            z
              .object({
                field: z.string().min(1).max(200),
                currentValue: z.string().max(100_000).optional(),
                newValue: z.string().max(100_000),
              })
              .strict(),
          )
          .min(1),
      })
      .strict()
      .optional(),
    targets: z
      .array(
        z
          .object({
            table: z.string().min(1),
            name: z.string().min(1),
            field: z.string().min(1).optional(),
          })
          .strict(),
      )
      .default([]),
    implements: z
      .array(
        z
          .object({
            kind: z.enum(CODE_IMPLEMENTATION_REFERENCE_KINDS),
            id: z.string().min(1).max(200),
          })
          .strict(),
      )
      .default([]),
  })
  .strict();

const PRIMARY_SCRIPT_KIND = {
  background_script: "background_script",
  fix_script: "fix_script",
} as const;
const ALLOWED_DELIVERABLE_KINDS: Record<string, readonly string[]> = {
  background_script: ["background_script", "rollback_script", "readme"],
  fix_script: ["fix_script", "rollback_script", "readme"],
  copy_paste: ["paste_instructions", "readme"],
};

export const codeImplementationPackageSchema = z
  .object({
    contractVersion: z.literal(ASSISTED_CONTRACT_VERSION),
    packageType: z.literal("code_implementation"),
    packageId: z.string().min(1),
    title: z.string().min(1),
    summary: z.string().min(1),
    artifacts: assistedArtifactPairSchema,
    mode: z.enum(CODE_IMPLEMENTATION_MODES),
    outputForm: z.enum(CODE_IMPLEMENTATION_OUTPUT_FORMS),
    runStatus: z.enum(CODE_IMPLEMENTATION_RUN_STATUSES),
    questions: z.array(z.string().min(1).max(2_000)).default([]),
    workOrder: z
      .object({
        appForm: z.enum(CODE_IMPLEMENTATION_APP_FORMS),
        appLocation: z
          .object({
            kind: z.enum(CODE_IMPLEMENTATION_APP_LOCATIONS),
            path: filePathSchema.max(4_096).optional(),
            repoUrl: z.string().url().optional(),
            instanceAlias: z.string().min(1).optional(),
          })
          .strict(),
        target: z
          .object({
            application: z.string().min(1).max(200),
            scope: z.string().regex(/^x_[a-z0-9_]+$/).max(18),
            instanceAlias: z.string().min(1),
          })
          .strict(),
        changeSource: z
          .object({
            kind: z.enum(CODE_IMPLEMENTATION_CHANGE_SOURCES),
            description: z.string().min(1).max(5_000),
          })
          .strict(),
        runScope: z.string().min(1).max(2_000),
        knownDifferences: z
          .array(
            z
              .object({
                id: z.string().regex(/^KD-[0-9]{2,}$/),
                // records: named records differ for a stated reason.
                // undeployed_commits: the project is ahead of the instance by commits since `sinceCommit`.
                kind: z.enum(CODE_IMPLEMENTATION_KNOWN_DIFFERENCE_KINDS).default("records"),
                table: z.string().min(1).optional(),
                sinceCommit: z.string().regex(/^[0-9a-f]{7,40}$/).optional(),
                records: z.string().min(1).max(2_000),
                reason: z.string().min(1).max(2_000),
              })
              .strict(),
          )
          .default([]),
        confirmedAt: z.string().datetime(),
      })
      .strict(),
    currentState: z
      .object({
        method: z.enum(CODE_IMPLEMENTATION_STATE_METHODS),
        parity: z.enum(CODE_IMPLEMENTATION_PARITY),
        checks: z
          .array(
            z
              .object({
                table: z.string().min(1),
                name: z.string().min(1),
                status: z.enum(CODE_IMPLEMENTATION_STATE_CHECKS),
                detail: z.string().min(1).max(5_000),
                knownDifference: z.string().regex(/^KD-[0-9]{2,}$/).optional(),
                // Project file holding the record; required when citing an undeployed_commits difference.
                path: filePathSchema.max(4_096).optional(),
              })
              .strict(),
          )
          .default([]),
      })
      .strict(),
    project: z
      .object({
        root: filePathSchema.max(4_096),
        scope: z.string().regex(/^x_[a-z0-9_]+$/).max(18),
        appName: z.string().min(1).max(200),
        created: z.boolean(),
      })
      .strict()
      .optional(),
    inputs: z
      .object({
        storyPackage: packageReferenceSchema.optional(),
        technicalDesignPackage: packageReferenceSchema.optional(),
        testPlan: packageReferenceSchema.optional(),
        codeReview: packageReferenceSchema.optional(),
      })
      .strict(),
    requestedStoryIds: z.array(z.string().min(1)).default([]),
    baseline: z
      .object({
        root: filePathSchema.max(4_096).optional(),
        capturedAt: z.string().datetime(),
        files: z
          .array(z.object({ path: filePathSchema.max(4_096), sha256: sha256Schema }).strict())
          .default([]),
      })
      .strict()
      .optional(),
    changes: z.array(codeImplementationChangeSchema).default([]),
    deliverables: z.array(codeImplementationDeliverableSchema).default([]),
    storyCoverage: z
      .array(
        z
          .object({
            storyId: z.string().min(1),
            status: z.enum(CODE_IMPLEMENTATION_STORY_STATUSES),
            note: z.string().min(1).max(5_000),
          })
          .strict(),
      )
      .default([]),
    fixResults: z
      .array(
        z
          .object({
            findingId: findingIdSchema,
            outcome: z.enum(CODE_IMPLEMENTATION_FIX_OUTCOMES),
            detail: z.string().min(1).max(5_000),
          })
          .strict(),
      )
      .default([]),
    build: z
      .object({
        command: z.string().min(1).max(500),
        status: z.enum(CODE_IMPLEMENTATION_BUILD_STATUSES),
        errorCount: z.number().int().min(0),
        warningCount: z.number().int().min(0),
        excerpt: z.string().max(10_000).optional(),
      })
      .strict()
      .optional(),
    instanceChecks: z
      .array(
        z
          .object({
            query: z.string().min(1).max(2_000),
            result: z.string().min(1).max(5_000),
          })
          .strict(),
      )
      .default([]),
    assumptions: z.array(observationSchema).default([]),
    limitations: z.array(observationSchema).default([]),
    warnings: z.array(z.string().min(1)).default([]),
  })
  .strict()
  .superRefine((value, context) => {
    const issue = (path: (string | number)[], message: string): void => {
      context.addIssue({ code: "custom", path, message });
    };
    const completed = value.runStatus === "completed";
    const fluent = value.outputForm === "fluent";
    const { workOrder } = value;

    // Work order and run status
    if (value.runStatus === "stopped" && value.questions.length === 0) {
      issue(["questions"], "A stopped run must record the questions the human needs to answer.");
    }
    if (value.currentState.parity === "differs" && completed) {
      issue(["runStatus"], "The local project differs from the instance; the run must stop and ask.");
    }
    // Differences the human already confirmed are expected; anything else must stop the run.
    const knownDifferences = new Map(workOrder.knownDifferences.map((entry) => [entry.id, entry]));
    if (knownDifferences.size !== workOrder.knownDifferences.length) {
      issue(["workOrder", "knownDifferences"], "Known difference ids must be unique.");
    }
    workOrder.knownDifferences.forEach((known, index) => {
      const path = ["workOrder", "knownDifferences", index];
      if (known.kind === "records") {
        if (!known.table) issue([...path, "table"], `Known difference '${known.id}' must name its table.`);
        if (known.sinceCommit) issue([...path, "sinceCommit"], `Only an undeployed_commits difference gives sinceCommit.`);
      } else {
        if (!known.sinceCommit) issue([...path, "sinceCommit"], `Known difference '${known.id}' must give the commit the instance was last deployed from.`);
        if (workOrder.appForm !== "fluent" || workOrder.appLocation.kind === "instance") {
          issue([...path, "kind"], "Undeployed commits apply only to a Fluent project held in git.");
        }
      }
    });
    let unexplained = 0;
    let explained = 0;
    value.currentState.checks.forEach((check, index) => {
      const path = ["currentState", "checks", index, "knownDifference"];
      const isDifference = check.status === "differs" || check.status === "missing";
      if (check.knownDifference) {
        const known = knownDifferences.get(check.knownDifference);
        if (!known) issue(path, `Check '${check.name}' cites unknown known difference '${check.knownDifference}'.`);
        else if (known.kind === "records" && known.table !== check.table) {
          issue(path, `Known difference '${known.id}' covers table '${known.table}', not '${check.table}'.`);
        } else if (known.kind === "undeployed_commits" && !check.path) {
          issue(["currentState", "checks", index, "path"], `Check '${check.name}' cites undeployed commits, so it must give the project file that holds the record.`);
        }
        if (!isDifference) issue(path, `Check '${check.name}' is '${check.status}', so it needs no known difference.`);
        explained += 1;
      } else if (isDifference) {
        unexplained += 1;
      }
    });
    const { parity } = value.currentState;
    if (unexplained > 0 && parity !== "differs") {
      issue(["currentState", "parity"], `${unexplained} check(s) differ without a confirmed known difference; parity must be 'differs'.`);
    }
    if (parity === "matches" && explained > 0) {
      issue(["currentState", "parity"], "Checks that differ as known differences need parity 'known_differences', not 'matches'.");
    }
    if (parity === "known_differences" && (explained === 0 || unexplained > 0)) {
      issue(["currentState", "parity"], "Parity 'known_differences' needs at least one check explained by a known difference and none unexplained.");
    }
    if (workOrder.appForm === "classic" && fluent) {
      issue(["outputForm"], "A classic application cannot receive Fluent output.");
    }
    if ((value.mode === "fix") !== (workOrder.changeSource.kind === "findings")) {
      issue(["workOrder", "changeSource", "kind"], "Fix mode works from findings; build mode works from stories or a request.");
    }
    if (workOrder.appLocation.kind === "git_repo" && !workOrder.appLocation.repoUrl) {
      issue(["workOrder", "appLocation", "repoUrl"], "A git_repo location must give repoUrl.");
    }
    if (workOrder.appLocation.kind === "local_project" && !workOrder.appLocation.path) {
      issue(["workOrder", "appLocation", "path"], "A local_project location must give path.");
    }

    // Mode inputs
    const referenceKinds = new Set(
      [...value.changes, ...value.deliverables].flatMap((item) => item.implements.map((ref) => ref.kind)),
    );
    if (value.mode === "build") {
      if (workOrder.changeSource.kind === "stories") {
        if (!value.inputs.storyPackage || !value.inputs.technicalDesignPackage) {
          issue(["inputs"], "Story-driven build mode requires both a storyPackage and a technicalDesignPackage.");
        }
        if (value.requestedStoryIds.length === 0) {
          issue(["requestedStoryIds"], "Story-driven build mode requires at least one requested story id.");
        }
      } else if (value.requestedStoryIds.length > 0 || value.storyCoverage.length > 0) {
        issue(["requestedStoryIds"], "A request-driven build does not request or cover stories.");
      }
      if (value.inputs.codeReview) issue(["inputs", "codeReview"], "Build mode must not take a codeReview input.");
      if (value.fixResults.length > 0) issue(["fixResults"], "Build mode cannot record fixResults.");
      if (referenceKinds.has("finding")) {
        issue(["changes"], "Build-mode output implements stories, design decisions, or the request, not findings.");
      }
      if (workOrder.changeSource.kind === "stories" && referenceKinds.has("request")) {
        issue(["changes"], "Story-driven output cites stories or design decisions, not a request.");
      }
      if (referenceKinds.has("test_scenario") && !value.inputs.testPlan) {
        issue(["inputs", "testPlan"], "ATF tests that implement test scenarios need the test plan as an input.");
      }
      const covered = new Set(value.storyCoverage.map((entry) => entry.storyId));
      for (const storyId of value.requestedStoryIds) {
        if (!covered.has(storyId)) issue(["storyCoverage"], `Requested story '${storyId}' has no storyCoverage entry.`);
      }
    } else {
      if (!value.inputs.codeReview) issue(["inputs", "codeReview"], "Fix mode requires a codeReview input.");
      if (value.requestedStoryIds.length > 0 || value.storyCoverage.length > 0) {
        issue(["requestedStoryIds"], "Fix mode cannot request or cover stories.");
      }
      if (completed && value.fixResults.length === 0) {
        issue(["fixResults"], "A completed fix run must record a fixResults entry per finding.");
      }
      if ([...referenceKinds].some((kind) => kind !== "finding")) {
        issue(["changes"], "Fix-mode output implements approved findings only.");
      }
      if (value.project?.created) issue(["project", "created"], "Fix mode cannot create a project.");
    }

    // Fix results bookkeeping
    const appliedIds = new Set<string>();
    const resultIds = new Set<string>();
    value.fixResults.forEach((result, index) => {
      if (resultIds.has(result.findingId)) {
        issue(["fixResults", index, "findingId"], `Duplicate fixResults entry for '${result.findingId}'.`);
      }
      resultIds.add(result.findingId);
      if (result.outcome === "applied") appliedIds.add(result.findingId);
    });
    const implementedFindings = new Set(
      [...value.changes, ...value.deliverables].flatMap((item) =>
        item.implements.filter((ref) => ref.kind === "finding").map((ref) => ref.id),
      ),
    );
    for (const id of appliedIds) {
      if (!implementedFindings.has(id)) issue(["fixResults"], `Finding '${id}' is marked applied but no change implements it.`);
    }
    for (const id of implementedFindings) {
      if (!appliedIds.has(id)) issue(["changes"], `A change implements finding '${id}', which is not marked applied.`);
    }

    if (fluent && !completed) {
      if (value.changes.length > 0 || value.deliverables.length > 0) {
        issue(["changes"], "A stopped run must not record changes or deliverables.");
      }
      return;
    }
    if (fluent) {
      if (!value.project || !value.baseline || !value.build) {
        issue(["outputForm"], "Fluent output requires project, baseline, and build.");
        return;
      }
      if (value.deliverables.length > 0) issue(["deliverables"], "Fluent output records file changes, not deliverables.");
      if (value.project.scope !== workOrder.target.scope) {
        issue(["project", "scope"], "The project scope does not match the confirmed work order.");
      }
      if (value.project.created && value.baseline.files.length > 0) {
        issue(["baseline", "files"], "A newly created project must start from an empty baseline.");
      }
      if (value.baseline.root && resolve(value.baseline.root) !== resolve(value.project.root)) {
        issue(["baseline", "root"], "The baseline snapshot was taken of a different folder than project.root.");
      }
      if (value.build.status === "passed" && value.build.errorCount > 0) {
        issue(["build", "errorCount"], "A passed build cannot report errors.");
      }
      const root = value.project.root;
      value.baseline.files.forEach((file, index) => {
        if (!isInsideRoot(root, file.path)) {
          issue(["baseline", "files", index, "path"], `Baseline file '${file.path}' is outside the project root.`);
        }
      });
      const baselinePaths = new Set(value.baseline.files.map((file) => resolve(file.path)));
      const changedPaths = new Set<string>();
      value.changes.forEach((change, index) => {
        const path = ["changes", index];
        const resolved = resolve(change.path);
        if (changedPaths.has(resolved)) issue([...path, "path"], `Duplicate change for '${change.path}'.`);
        changedPaths.add(resolved);
        if (!isInsideRoot(root, change.path)) issue([...path, "path"], `Change '${change.path}' is outside the project root.`);
        if (change.action === "deleted") {
          if (change.sha256After) issue([...path, "sha256After"], "A deleted file has no sha256After.");
          if (isFluentDefinitionPath(change.path)) {
            issue([...path, "action"], `Deleting Fluent definition '${change.path}' is forbidden; report it instead.`);
          }
        } else if (!change.sha256After) {
          issue([...path, "sha256After"], `Change '${change.path}' must record sha256After.`);
        }
        const inBaseline = baselinePaths.has(resolved);
        if (change.action === "created" && inBaseline) {
          issue([...path, "action"], `'${change.path}' already existed in the baseline; use 'modified'.`);
        }
        if (change.action !== "created" && !inBaseline) {
          issue([...path, "action"], `'${change.path}' was not in the baseline, so it cannot be ${change.action}.`);
        }
      });
      return;
    }

    // Copy/paste, background-script, and fix-script output
    if (value.project || value.baseline || value.build || value.changes.length > 0) {
      issue(["outputForm"], `${value.outputForm} output produces deliverables only; project, baseline, build, and changes are Fluent-only.`);
    }
    const allowed = ALLOWED_DELIVERABLE_KINDS[value.outputForm]!;
    const ids = new Set<string>();
    const orders = new Set<number>();
    const primaryKind = PRIMARY_SCRIPT_KIND[value.outputForm as keyof typeof PRIMARY_SCRIPT_KIND];
    value.deliverables.forEach((deliverable, index) => {
      const path = ["deliverables", index];
      if (ids.has(deliverable.id)) issue([...path, "id"], `Duplicate deliverable id '${deliverable.id}'.`);
      ids.add(deliverable.id);
      if (!allowed.includes(deliverable.kind)) {
        issue([...path, "kind"], `${value.outputForm} output cannot contain a '${deliverable.kind}' deliverable.`);
      }
      const isScript = deliverable.kind === "background_script" || deliverable.kind === "fix_script" || deliverable.kind === "rollback_script";
      if (isScript || deliverable.kind === "readme") {
        if (!deliverable.path || !deliverable.sha256) issue([...path], `Deliverable '${deliverable.id}' must give its file path and sha256.`);
      }
      if (isScript) {
        if (deliverable.order === undefined) issue([...path, "order"], `Script '${deliverable.id}' must give its run order.`);
        else if (orders.has(deliverable.order)) issue([...path, "order"], `Run order ${deliverable.order} is used by more than one script.`);
        else orders.add(deliverable.order);
        if (!deliverable.applicationScope) issue([...path, "applicationScope"], `Script '${deliverable.id}' must name the application scope to run it in.`);
      }
      if (deliverable.kind !== "readme" && deliverable.implements.length === 0) {
        issue([...path, "implements"], `Deliverable '${deliverable.id}' must cite what it implements.`);
      }
      if (deliverable.kind !== "readme" && deliverable.targets.length === 0) {
        issue([...path, "targets"], `Deliverable '${deliverable.id}' must name the records it changes.`);
      }
      if (deliverable.kind === "rollback_script" && !deliverable.rollbackFor) {
        issue([...path, "rollbackFor"], `Rollback '${deliverable.id}' must name the script it undoes.`);
      }
      if ((deliverable.kind === "paste_instructions") !== Boolean(deliverable.paste)) {
        issue([...path, "paste"], `Only paste_instructions deliverables carry 'paste', and each one must ('${deliverable.id}').`);
      }
      if (deliverable.kind === "paste_instructions" && !deliverable.applicationScope) {
        issue([...path, "applicationScope"], `Paste instructions '${deliverable.id}' must name the application scope to select.`);
      }
    });
    const primaries = value.deliverables.filter((deliverable) => deliverable.kind === primaryKind);
    for (const rollback of value.deliverables.filter((deliverable) => deliverable.kind === "rollback_script")) {
      if (rollback.rollbackFor && !primaries.some((primary) => primary.id === rollback.rollbackFor)) {
        issue(["deliverables"], `Rollback '${rollback.id}' undoes unknown script '${rollback.rollbackFor}'.`);
      }
    }
    for (const primary of primaries) {
      if (!value.deliverables.some((deliverable) => deliverable.kind === "rollback_script" && deliverable.rollbackFor === primary.id)) {
        issue(["deliverables"], `Script '${primary.id}' has no rollback script.`);
      }
    }
    if (primaries.length > 1 && !value.deliverables.some((deliverable) => deliverable.kind === "readme")) {
      issue(["deliverables"], "More than one script requires a readme giving run order and scope.");
    }
    if (completed) {
      const work = value.deliverables.filter((deliverable) => deliverable.kind !== "readme" && deliverable.kind !== "rollback_script");
      if (work.length === 0) issue(["deliverables"], `A completed ${value.outputForm} run must produce at least one deliverable.`);
    } else if (value.deliverables.length > 0) {
      issue(["deliverables"], "A stopped run must not record changes or deliverables.");
    }
  });
export type CodeImplementationPackage = z.infer<typeof codeImplementationPackageSchema>;
export type CodeImplementationDeliverable = z.infer<typeof codeImplementationDeliverableSchema>;

// A completion report is composed by toolkit code from one completed implementation
// package and the review of exactly that work, so it can never disagree with either.
const completionWorkItemSchema = z
  .object({
    ref: z.string().min(1).max(4_096),
    kind: z.string().min(1).max(100),
    detail: z.string().min(1).max(5_000),
    implements: z.array(z.string().min(1).max(200)).default([]),
  })
  .strict();

export const completionReportPackageSchema = z
  .object({
    contractVersion: z.literal(ASSISTED_CONTRACT_VERSION),
    packageType: z.literal("completion_report"),
    packageId: z.string().min(1),
    title: z.string().min(1),
    summary: z.string().min(1),
    artifacts: assistedArtifactPairSchema,
    composedAt: z.string().datetime(),
    implementation: z
      .object({
        packageId: z.string().min(1),
        jsonPath: filePathSchema.max(4_096),
        sha256: sha256Schema,
        mode: z.enum(CODE_IMPLEMENTATION_MODES),
        outputForm: z.enum(CODE_IMPLEMENTATION_OUTPUT_FORMS),
        application: z.string().min(1),
        scope: z.string().min(1),
        instanceAlias: z.string().min(1),
      })
      .strict(),
    review: z
      .object({
        packageId: z.string().min(1),
        jsonPath: filePathSchema.max(4_096),
        sha256: sha256Schema,
      })
      .strict(),
    work: z.array(completionWorkItemSchema).min(1),
    storyCoverage: z
      .array(z.object({ storyId: z.string().min(1), status: z.string().min(1), note: z.string().min(1) }).strict())
      .default([]),
    fixResults: z
      .array(
        z
          .object({
            findingId: findingIdSchema,
            outcome: z.enum(CODE_IMPLEMENTATION_FIX_OUTCOMES),
            resolution: z.enum(CODE_REVIEW_RESOLUTION_STATUSES).nullable(),
            note: z.string().min(1).max(10_000),
          })
          .strict(),
      )
      .default([]),
    build: z.object({ status: z.string().min(1), errorCount: z.number().int().min(0), warningCount: z.number().int().min(0) }).strict().nullable(),
    findings: z
      .array(
        z
          .object({
            id: findingIdSchema,
            title: z.string().min(1),
            severity: z.enum(CODE_REVIEW_SEVERITIES),
            category: z.string().min(1),
            location: z.string().min(1),
            hasSuggestedCode: z.boolean(),
            decision: z.enum(CODE_REVIEW_DECISION_STATUSES),
          })
          .strict(),
      )
      .default([]),
    severityCounts: z.record(z.enum(CODE_REVIEW_SEVERITIES), z.number().int().min(0)),
    nextSteps: z.array(z.string().min(1)).min(1),
  })
  .strict();
export type CompletionReportPackage = z.infer<typeof completionReportPackageSchema>;

// ---------------------------------------------------------------------------
// Backlog package: an approved story draft mapped onto ServiceNow Agile
// (rm_release_scrum, rm_sprint, rm_epic, rm_story) for an owner-run XML import.

export const BACKLOG_MODES = ["load", "sync", "verify"] as const;
export const BACKLOG_TABLES = [
  "cmdb_application_product_model",
  "sys_user_group",
  "sys_user_grmember",
  "rm_release_scrum",
  "rm_sprint",
  "rm_epic",
  "rm_story",
] as const;
export type BacklogTable = (typeof BACKLOG_TABLES)[number];
export const BACKLOG_AGILE_TABLES: readonly BacklogTable[] = ["rm_release_scrum", "rm_sprint", "rm_epic", "rm_story"];
export const BACKLOG_SOURCE_KINDS = ["product", "team", "team_member", "release", "sprint", "epic", "story"] as const;
export const BACKLOG_STORY_STATES = ["-6", "1", "2", "-7", "-8", "3", "4"] as const;
export const BACKLOG_PLANNING_STATES = ["-6", "1", "2", "3", "4"] as const;
export const BACKLOG_STORY_BASES = ["deployed", "owner_confirmed", "partial", "implemented_not_deployed", "deferred", "not_started"] as const;
export const BACKLOG_VERIFICATION_STATUSES = ["matches", "missing", "differs"] as const;
export const BACKLOG_PRECHECK_STATUSES = ["absent", "matches_package", "changed_on_instance"] as const;
export const BACKLOG_TABLE_FOR_KIND = {
  product: "cmdb_application_product_model",
  team: "sys_user_group",
  team_member: "sys_user_grmember",
  release: "rm_release_scrum",
  sprint: "rm_sprint",
  epic: "rm_epic",
  story: "rm_story",
} as const;
export const BACKLOG_NUMBER_PREFIXES: Partial<Record<BacklogTable, string>> = {
  rm_release_scrum: "RLSE",
  rm_sprint: "SPNT",
  rm_epic: "EPIC",
  rm_story: "STRY",
};
export const BACKLOG_FIELDS: Record<BacklogTable, readonly string[]> = {
  cmdb_application_product_model: ["name", "short_description"],
  sys_user_group: ["name", "type", "active", "description"],
  sys_user_grmember: ["group", "user"],
  rm_release_scrum: ["number", "short_description", "start_date", "end_date", "state"],
  rm_sprint: ["number", "short_description", "release", "assignment_group", "start_date", "end_date", "state"],
  rm_epic: ["number", "short_description", "description", "product", "assignment_group", "state"],
  rm_story: [
    "number", "short_description", "description", "acceptance_criteria", "epic", "sprint", "release",
    "product", "assignment_group", "state", "classification",
  ],
};
export const BACKLOG_REFERENCE_FIELDS: Record<string, BacklogTable> = {
  release: "rm_release_scrum",
  sprint: "rm_sprint",
  epic: "rm_epic",
  product: "cmdb_application_product_model",
  assignment_group: "sys_user_group",
  group: "sys_user_group",
};

const glideDateTimeSchema = z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
const backlogNoteSchema = z.object({ id: z.string().min(1).max(200), text: z.string().min(1).max(10_000) }).strict();
const backlogEvidenceSchema = z
  .object({
    path: filePathSchema.max(4_096),
    packageId: z.string().min(1),
    note: z.string().min(1).max(5_000),
  })
  .strict();

export const backlogRecordSchema = z
  .object({
    table: z.enum(BACKLOG_TABLES),
    sysId: sysIdSchema,
    source: z.object({ kind: z.enum(BACKLOG_SOURCE_KINDS), id: z.string().min(1).max(200) }).strict(),
    fields: z.record(z.string().min(1), z.string().max(200_000)),
  })
  .strict();
export type BacklogRecord = z.infer<typeof backlogRecordSchema>;

const backlogPlanSchema = z
  .object({
    // Created only when the owner names them; the agent never invents a team or product.
    product: z
      .object({ name: z.string().min(1).max(100), description: z.string().max(1_000).default("") })
      .strict()
      .optional(),
    team: z
      .object({
        name: z.string().min(1).max(80),
        typeSysIds: z.array(sysIdSchema).default([]),
        description: z.string().max(1_000).default(""),
        members: z.array(z.object({ userName: z.string().min(1), sysId: sysIdSchema }).strict()).default([]),
      })
      .strict()
      .optional(),
    numbering: z.object({ start: z.number().int().min(1).max(9_999_999) }).strict().optional(),
    releases: z
      .array(
        z
          .object({
            id: z.string().min(1).max(100),
            name: z.string().min(1).max(160),
            startDate: glideDateTimeSchema,
            endDate: glideDateTimeSchema,
            state: z.enum(BACKLOG_PLANNING_STATES),
          })
          .strict(),
      )
      .default([]),
    sprints: z
      .array(
        z
          .object({
            id: z.string().min(1).max(100),
            name: z.string().min(1).max(160),
            releaseId: z.string().min(1).max(100),
            epicIds: z.array(z.string().min(1)).min(1),
            startDate: glideDateTimeSchema,
            endDate: glideDateTimeSchema,
            state: z.enum(BACKLOG_PLANNING_STATES),
          })
          .strict(),
      )
      .default([]),
    epicStateOverrides: z
      .array(
        z
          .object({
            epicId: z.string().min(1),
            state: z.enum(BACKLOG_PLANNING_STATES),
            reason: z.string().min(1).max(5_000),
          })
          .strict(),
      )
      .default([]),
  })
  .strict();
export type BacklogPlan = z.infer<typeof backlogPlanSchema>;

export const backlogPackageSchema = z
  .object({
    contractVersion: z.literal(ASSISTED_CONTRACT_VERSION),
    packageType: z.literal("backlog"),
    packageId: z.string().min(1),
    title: z.string().min(1),
    summary: z.string().min(1),
    artifacts: assistedArtifactPairSchema,
    modes: z.array(z.enum(BACKLOG_MODES)).min(1),
    target: z.object({ application: z.string().min(1), instanceAlias: z.string().min(1) }).strict(),
    storyDraft: z
      .object({ path: filePathSchema.max(4_096), packageId: z.string().min(1), sha256: sha256Schema })
      .strict(),
    progressSources: z.array(backlogEvidenceSchema).default([]),
    plan: backlogPlanSchema,
    storyStatus: z
      .array(
        z
          .object({
            storyId: z.string().min(1),
            state: z.enum(BACKLOG_STORY_STATES),
            basis: z.enum(BACKLOG_STORY_BASES),
            evidence: z.array(backlogEvidenceSchema).default([]),
            note: z.string().min(1).max(5_000).optional(),
          })
          .strict(),
      )
      .min(1),
    records: z.array(backlogRecordSchema).default([]),
    // Record fields holding text that reads like an instruction (copied unchanged from the approved
    // stories), for the owner to check before importing. Derived by backlog:build.
    reviewBeforeImport: z
      .array(
        z
          .object({
            table: z.enum(BACKLOG_TABLES),
            sysId: sysIdSchema,
            record: z.string().max(1_000),
            field: z.string().min(1),
            excerpt: z.string().min(1).max(1_000),
          })
          .strict(),
      )
      .default([]),
    // The owner's one-time confirmation that the backlog lives on a production instance.
    productionConfirmed: z
      .object({ instanceAlias: z.string().min(1), confirmedAt: z.string().min(1), note: z.string().min(1).max(1_000) })
      .strict()
      .optional(),
    importFiles: z
      .array(
        z
          .object({
            path: filePathSchema.max(4_096),
            sha256: sha256Schema,
            tables: z.array(z.enum(BACKLOG_TABLES)).min(1),
            recordCount: z.number().int().min(1),
          })
          .strict(),
      )
      .default([]),
    unloadDate: glideDateTimeSchema,
    precheck: z
      .array(
        z
          .object({
            sysId: sysIdSchema,
            status: z.enum(BACKLOG_PRECHECK_STATUSES),
            fields: z.array(z.string().min(1)).default([]),
            approvedOverwrite: z.string().min(1).max(5_000).optional(),
          })
          .strict(),
      )
      .default([]),
    instanceChecks: z
      .array(z.object({ query: z.string().min(1).max(2_000), result: z.string().min(1).max(5_000) }).strict())
      .default([]),
    verification: z
      .array(
        z
          .object({
            sysId: sysIdSchema,
            status: z.enum(BACKLOG_VERIFICATION_STATUSES),
            fields: z.array(z.string().min(1)).default([]),
            note: z.string().min(1).max(5_000).optional(),
          })
          .strict(),
      )
      .default([]),
    questions: z.array(backlogNoteSchema).default([]),
    assumptions: z.array(backlogNoteSchema).default([]),
    limitations: z.array(backlogNoteSchema).default([]),
    warnings: z.array(z.string().min(1)).default([]),
  })
  .strict()
  .superRefine((value, context) => {
    const issue = (path: (string | number)[], message: string): void => {
      context.addIssue({ code: "custom", path, message });
    };
    if (new Set(value.modes).size !== value.modes.length) issue(["modes"], "Modes must be unique.");

    // Plan
    const releaseIds = new Set(value.plan.releases.map((release) => release.id));
    if (releaseIds.size !== value.plan.releases.length) issue(["plan", "releases"], "Release ids must be unique.");
    if (new Set(value.plan.sprints.map((sprint) => sprint.id)).size !== value.plan.sprints.length) {
      issue(["plan", "sprints"], "Sprint ids must be unique.");
    }
    const plannedEpics = new Set<string>();
    value.plan.sprints.forEach((sprint, index) => {
      if (!releaseIds.has(sprint.releaseId)) issue(["plan", "sprints", index, "releaseId"], `Unknown release '${sprint.releaseId}'.`);
      for (const epicId of sprint.epicIds) {
        if (plannedEpics.has(epicId)) issue(["plan", "sprints", index, "epicIds"], `Epic '${epicId}' is in more than one sprint.`);
        plannedEpics.add(epicId);
      }
      if (sprint.endDate < sprint.startDate) issue(["plan", "sprints", index, "endDate"], "Sprint ends before it starts.");
    });
    value.plan.releases.forEach((release, index) => {
      if (release.endDate < release.startDate) issue(["plan", "releases", index, "endDate"], "Release ends before it starts.");
    });

    // Story status: state must follow the evidence
    const statusIds = new Set<string>();
    value.storyStatus.forEach((status, index) => {
      const at = ["storyStatus", index];
      if (statusIds.has(status.storyId)) issue([...at, "storyId"], `Duplicate status for '${status.storyId}'.`);
      statusIds.add(status.storyId);
      if (status.state === "3" && status.basis !== "deployed" && status.basis !== "owner_confirmed") {
        issue([...at, "basis"], "A Complete story must be implemented in a deployed version or confirmed done by the owner.");
      }
      if ((status.basis === "deployed" || status.basis === "owner_confirmed") && status.state !== "3") {
        issue([...at, "state"], "A story implemented in a deployed version, or confirmed done by the owner, is Complete (3).");
      }
      if (status.basis === "owner_confirmed" && !status.note) issue([...at, "note"], "An owner-confirmed story needs a note saying who confirmed it and when.");
      if (status.basis === "partial" && status.state !== "2") issue([...at, "state"], "A partly implemented story is Work in progress (2).");
      if (status.basis === "implemented_not_deployed" && status.state !== "-7") {
        issue([...at, "state"], "A story implemented but not deployed is Ready for testing (-7).");
      }
      if ((status.basis === "deferred" || status.basis === "not_started") && !["-6", "1"].includes(status.state)) {
        issue([...at, "state"], "A deferred or not-started story is Draft (-6) or Ready (1).");
      }
      if (["deployed", "partial", "implemented_not_deployed"].includes(status.basis) && status.evidence.length === 0) {
        issue([...at, "evidence"], "Implemented stories need code-implementation evidence.");
      }
      if (status.basis === "deferred" && !status.note) issue([...at, "note"], "A deferred story needs a note saying who deferred it.");
    });

    // Records
    const bySysId = new Map<string, BacklogRecord>();
    value.records.forEach((record, index) => {
      const at = ["records", index];
      if (bySysId.has(record.sysId)) issue([...at, "sysId"], `Duplicate sys_id '${record.sysId}'.`);
      bySysId.set(record.sysId, record);
      if (BACKLOG_TABLE_FOR_KIND[record.source.kind] !== record.table) {
        issue([...at, "table"], `A ${record.source.kind} record belongs in ${BACKLOG_TABLE_FOR_KIND[record.source.kind]}.`);
      }
      const allowed = BACKLOG_FIELDS[record.table];
      for (const field of Object.keys(record.fields)) {
        if (!allowed.includes(field)) issue([...at, "fields", field], `Field '${field}' is not written to ${record.table}.`);
      }
      if (BACKLOG_AGILE_TABLES.includes(record.table)) {
        const states: readonly string[] = record.table === "rm_story" ? BACKLOG_STORY_STATES : BACKLOG_PLANNING_STATES;
        if (!states.includes(record.fields.state ?? "")) issue([...at, "fields", "state"], `Invalid ${record.table} state '${record.fields.state ?? ""}'.`);
        if (!record.fields.short_description) issue([...at, "fields", "short_description"], "Every Agile record needs a short_description.");
      } else if (record.table !== "sys_user_grmember" && !record.fields.name) {
        issue([...at, "fields", "name"], `A ${record.table} record needs a name.`);
      }
    });
    value.records.forEach((record, index) => {
      for (const [field, table] of Object.entries(BACKLOG_REFERENCE_FIELDS)) {
        const ref = record.fields[field];
        if (ref === undefined || ref === "") continue;
        if (bySysId.get(ref)?.table !== table) {
          issue(["records", index, "fields", field], `Reference '${ref}' is not a ${table} record in this package.`);
        }
      }
      if (record.table === "rm_sprint" && !record.fields.release) issue(["records", index, "fields", "release"], "A sprint must reference its release.");
      if (record.table === "sys_user_grmember" && !record.fields.user) issue(["records", index, "fields", "user"], "A team membership names its user.");
    });

    // Instance safety: never overwrite owner edits silently
    value.precheck.forEach((entry, index) => {
      if (!bySysId.has(entry.sysId)) issue(["precheck", index, "sysId"], "Precheck names a record that is not in the package.");
      if (entry.status === "changed_on_instance" && !entry.approvedOverwrite) {
        issue(["precheck", index, "approvedOverwrite"], "A record changed on the instance needs the owner's approval to overwrite it.");
      }
    });
    if (value.modes.includes("verify")) {
      const verified = new Set(value.verification.map((entry) => entry.sysId));
      value.records.forEach((record, index) => {
        if (!verified.has(record.sysId)) issue(["records", index], `Record ${record.source.kind} ${record.source.id} was not verified.`);
      });
      value.verification.forEach((entry, index) => {
        if (entry.status !== "matches" && !entry.note) issue(["verification", index, "note"], "A missing or different record needs a note.");
      });
    }
    const fileRecords = value.importFiles.reduce((sum, file) => sum + file.recordCount, 0);
    if (value.importFiles.length > 0 && fileRecords !== value.records.length) {
      issue(["importFiles"], `Import files hold ${fileRecords} records but the package has ${value.records.length}.`);
    }
  });
export type BacklogPackage = z.infer<typeof backlogPackageSchema>;

// ---------------------------------------------------------------------------
// User guide: how to use and administer the delivered capability, written from
// the other agents' artifacts and checked read-only against the instance.

export const USER_GUIDE_SOURCE_KINDS = [
  "story_draft", "technical_design", "code_implementation", "completion_report", "research", "owner_decisions",
] as const;
export const USER_GUIDE_AUDIENCES = ["end_user", "admin"] as const;
export const USER_GUIDE_UI_KINDS = [
  "module", "ui_action", "field", "property", "notification", "role", "table",
  "business_rule", "scheduled_job", "user", "event", "client_script",
] as const;
export const USER_GUIDE_REFERENCE_KINDS = [
  "story", "design_decision", "owner_decision", "research_finding", "instance_check", "known_limitation",
] as const;

const userGuideIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/);

const userGuideSectionSchema = z
  .object({
    id: userGuideIdSchema,
    title: z.string().min(1).max(200),
    intro: z.string().min(1).max(5_000),
    steps: z
      .array(
        z
          .object({
            text: z.string().min(1).max(2_000),
            screenshot: z.object({ id: userGuideIdSchema, caption: z.string().min(1).max(300) }).strict().optional(),
          })
          .strict(),
      )
      .default([]),
    notes: z.array(z.string().min(1).max(2_000)).default([]),
    uiRefs: z
      .array(
        z
          .object({ kind: z.enum(USER_GUIDE_UI_KINDS), name: z.string().min(1).max(200), checkId: userGuideIdSchema })
          .strict(),
      )
      .default([]),
    references: z
      .array(z.object({ kind: z.enum(USER_GUIDE_REFERENCE_KINDS), id: z.string().min(1).max(200) }).strict())
      .min(1),
  })
  .strict();

export const userGuidePackageSchema = z
  .object({
    contractVersion: z.literal(ASSISTED_CONTRACT_VERSION),
    packageType: z.literal("user_guide"),
    packageId: z.string().min(1),
    title: z.string().min(1),
    summary: z.string().min(1),
    artifacts: assistedArtifactPairSchema,
    target: z
      .object({
        application: z.string().min(1),
        scope: z.string().min(1),
        instanceAlias: z.string().min(1),
        version: z.string().min(1),
      })
      .strict(),
    sources: z
      .array(
        z
          .object({
            kind: z.enum(USER_GUIDE_SOURCE_KINDS),
            path: filePathSchema.max(4_096),
            packageId: z.string().min(1).optional(),
            sha256: sha256Schema,
          })
          .strict(),
      )
      .min(1),
    parts: z
      .array(
        z
          .object({ audience: z.enum(USER_GUIDE_AUDIENCES), title: z.string().min(1).max(200), sections: z.array(userGuideSectionSchema).min(1) })
          .strict(),
      )
      .length(2),
    diagrams: z
      .array(z.object({ id: userGuideIdSchema, title: z.string().min(1).max(200), mermaid: z.string().min(1).max(20_000) }).strict())
      .default([]),
    featureCoverage: z
      .array(
        z
          .object({
            storyId: z.string().min(1),
            sectionIds: z.array(userGuideIdSchema).default([]),
            notCoveredReason: z.string().min(1).max(2_000).optional(),
          })
          .strict(),
      )
      .min(1),
    // An owner decision can defer work a report calls implemented, or confirm work it calls partial.
    storyStatusOverrides: z
      .array(
        z
          .object({ storyId: z.string().min(1), status: z.enum(["implemented", "deferred"]), ownerDecisionId: z.string().min(1), note: z.string().min(1).max(2_000) })
          .strict(),
      )
      .default([]),
    knownLimitations: z.array(z.object({ id: z.string().min(1).max(200), text: z.string().min(1).max(5_000) }).strict()).default([]),
    instanceChecks: z
      .array(z.object({ id: userGuideIdSchema, query: z.string().min(1).max(2_000), result: z.string().min(1).max(5_000) }).strict())
      .min(1),
    questions: z.array(z.object({ id: z.string().min(1).max(200), text: z.string().min(1).max(5_000) }).strict()).default([]),
    assumptions: z.array(z.object({ id: z.string().min(1).max(200), text: z.string().min(1).max(5_000) }).strict()).default([]),
  })
  .strict()
  .superRefine((value, context) => {
    const issue = (path: (string | number)[], message: string): void => {
      context.addIssue({ code: "custom", path, message });
    };
    const audiences = value.parts.map((part) => part.audience);
    if (!audiences.includes("end_user") || !audiences.includes("admin")) {
      issue(["parts"], "A user guide has one end_user part and one admin part.");
    }
    const sectionIds = new Set<string>();
    const screenshotIds = new Set<string>();
    const checkIds = new Set(value.instanceChecks.map((check) => check.id));
    if (checkIds.size !== value.instanceChecks.length) issue(["instanceChecks"], "Instance check ids must be unique.");
    value.parts.forEach((part, partIndex) => {
      part.sections.forEach((section, sectionIndex) => {
        const at = ["parts", partIndex, "sections", sectionIndex];
        if (sectionIds.has(section.id)) issue([...at, "id"], `Duplicate section id '${section.id}'.`);
        sectionIds.add(section.id);
        section.steps.forEach((step, stepIndex) => {
          if (!step.screenshot) return;
          if (screenshotIds.has(step.screenshot.id)) issue([...at, "steps", stepIndex, "screenshot", "id"], `Duplicate screenshot id '${step.screenshot.id}'.`);
          screenshotIds.add(step.screenshot.id);
        });
        section.uiRefs.forEach((ref, refIndex) => {
          if (!checkIds.has(ref.checkId)) {
            issue([...at, "uiRefs", refIndex, "checkId"], `'${ref.name}' cites instance check '${ref.checkId}', which is not recorded.`);
          }
        });
      });
    });
    const covered = new Set<string>();
    value.featureCoverage.forEach((entry, index) => {
      if (covered.has(entry.storyId)) issue(["featureCoverage", index, "storyId"], `Duplicate coverage for '${entry.storyId}'.`);
      covered.add(entry.storyId);
      if (entry.sectionIds.length === 0 && !entry.notCoveredReason) {
        issue(["featureCoverage", index], `Story ${entry.storyId} needs guide sections or a reason it is not covered.`);
      }
      for (const sectionId of entry.sectionIds) {
        if (!sectionIds.has(sectionId)) issue(["featureCoverage", index, "sectionIds"], `Unknown section '${sectionId}'.`);
      }
    });
    if (new Set(value.diagrams.map((diagram) => diagram.id)).size !== value.diagrams.length) issue(["diagrams"], "Diagram ids must be unique.");
  });
export type UserGuidePackage = z.infer<typeof userGuidePackageSchema>;

// ---------------------------------------------------------------------------
// Update set delta: only what changed between the version on a target instance
// and the new version of a Fluent app, packaged as an importable update set, with
// a read-only precheck that the target really is at the baseline (mixed mode).

export const DELTA_CHANGES = ["added", "changed", "deleted"] as const;
export const DELTA_PRECHECK_STATUSES = [
  "absent", "unexpected_present", "matches_baseline", "already_applied", "changed_on_instance", "not_compared",
] as const;
const DELTA_BLOCKING = new Set(["unexpected_present", "changed_on_instance"]);
const gitCommitSchema = z.string().regex(/^[0-9a-f]{40}$/);

export const updateSetDeltaPackageSchema = z
  .object({
    contractVersion: z.literal(ASSISTED_CONTRACT_VERSION),
    packageType: z.literal("update_set_delta"),
    packageId: z.string().min(1),
    title: z.string().min(1),
    summary: z.string().min(1),
    artifacts: assistedArtifactPairSchema,
    target: z
      .object({ application: z.string().min(1), scope: z.string().min(1), scopeSysId: sysIdSchema, instanceAlias: z.string().min(1) })
      .strict(),
    project: filePathSchema.max(4_096),
    from: z.object({ ref: z.string().min(1), commit: gitCommitSchema, version: z.string().min(1) }).strict(),
    to: z.object({ ref: z.string().min(1), commit: gitCommitSchema, version: z.string().min(1) }).strict(),
    includeDemo: z.boolean().default(false),
    timestamp: z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/),
    builds: z.object({ directory: filePathSchema.max(4_096), fromSha: sha256Schema, toSha: sha256Schema }).strict(),
    entries: z
      .array(
        z
          .object({
            name: z.string().min(1),
            folder: z.enum(["scope", "dictionary", "author_elective_update", "update", "unload.demo"]),
            table: z.string().min(1),
            sysId: sysIdSchema.optional(),
            change: z.enum(DELTA_CHANGES),
            fieldsChanged: z.array(z.string().min(1)).default([]),
          })
          .strict(),
      )
      .default([]),
    updateSet: z
      .object({ name: z.string().min(1), path: filePathSchema.max(4_096), sha256: sha256Schema, entryCount: z.number().int().min(0) })
      .strict(),
    precheck: z
      .array(
        z
          .object({
            name: z.string().min(1),
            status: z.enum(DELTA_PRECHECK_STATUSES),
            fields: z.array(z.string().min(1)).default([]),
            changedBy: z.string().min(1).optional(),
            changedOn: z.string().min(1).optional(),
            approvedOverwrite: z.string().min(1).max(5_000).optional(),
          })
          .strict(),
      )
      .default([]),
    verification: z
      .array(z.object({ name: z.string().min(1), status: z.enum(DELTA_PRECHECK_STATUSES), fields: z.array(z.string()).default([]) }).strict())
      .default([]),
    warnings: z.array(z.string().min(1)).default([]),
    questions: z.array(z.object({ id: z.string().min(1).max(200), text: z.string().min(1).max(5_000) }).strict()).default([]),
    limitations: z.array(z.object({ id: z.string().min(1).max(200), text: z.string().min(1).max(5_000) }).strict()).default([]),
  })
  .strict()
  .superRefine((value, context) => {
    const issue = (path: (string | number)[], message: string): void => {
      context.addIssue({ code: "custom", path, message });
    };
    const names = new Set<string>();
    value.entries.forEach((entry, index) => {
      if (names.has(entry.name)) issue(["entries", index, "name"], `Duplicate entry '${entry.name}'.`);
      names.add(entry.name);
    });
    if (value.updateSet.entryCount !== value.entries.length) issue(["updateSet", "entryCount"], "Entry count does not match the entries.");
    value.precheck.forEach((check, index) => {
      if (!names.has(check.name)) issue(["precheck", index, "name"], `Precheck names '${check.name}', which is not in the delta.`);
      if (DELTA_BLOCKING.has(check.status) && !check.approvedOverwrite) {
        issue(["precheck", index, "approvedOverwrite"], `'${check.name}' is ${check.status.replace(/_/g, " ")} on the target; it needs the owner's approval or a rebuilt delta.`);
      }
    });
    if (value.from.commit === value.to.commit) issue(["to", "commit"], "From and to are the same commit; there is no delta.");
  });
export type UpdateSetDeltaPackage = z.infer<typeof updateSetDeltaPackageSchema>;
