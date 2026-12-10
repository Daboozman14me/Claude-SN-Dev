import assert from "node:assert/strict";
import test from "node:test";
import {
  programManifestProjectSchema,
  programManifestSchema,
  programRegistrySchema,
} from "../src/assisted-contracts.js";
import { validateAssistedScaffoldingJson } from "../src/validate-assisted-scaffolding.js";

test("registry accepts a well-formed multi-program entry list", () => {
  const registry = validateAssistedScaffoldingJson(
    "registry",
    JSON.stringify({
      programs: [
        {
          alias: "contoso",
          client: "Contoso",
          program: "CONTOSOPROGRAM",
          storageType: "git",
          location: "https://github.com/Contoso/CONTOSOPROGRAM",
        },
        {
          alias: "fabrikam",
          client: "Fabrikam",
          program: "Fabrikam",
          storageType: "sharepoint",
          location: "https://fabrikam.sharepoint.com/sites/Delivery",
          localRoot: "E:\\SHAREPT1",
        },
      ],
    }),
  );
  assert.equal(registry.programs.length, 2);
});

test("a SharePoint program needs its OneDrive-synced folder, not just its web address", () => {
  const entry = { alias: "ops", client: "Contoso", program: "Contoso Ops", storageType: "sharepoint", location: "https://contoso.sharepoint.com/sites/ContosoOps" };
  assert.throws(() => programRegistrySchema.parse({ programs: [entry] }), /needs localRoot: the OneDrive-synced folder/);
  assert.throws(() => programRegistrySchema.parse({ programs: [{ ...entry, localRoot: entry.location }] }), /not its web address/);
  assert.doesNotThrow(() => programRegistrySchema.parse({ programs: [{ ...entry, localRoot: "C:\\Users\\x\\Contoso\\ContosoOps - Delivery" }] }));
});

test("registry rejects a duplicate alias", () => {
  assert.throws(() =>
    programRegistrySchema.parse({
      programs: [
        {
          alias: "contoso",
          client: "Contoso",
          program: "P1",
          storageType: "git",
          location: "https://github.com/Contoso/P1",
        },
        {
          alias: "contoso",
          client: "Contoso",
          program: "P2",
          storageType: "git",
          location: "https://github.com/Contoso/P2",
        },
      ],
    }),
  );
});

test("git manifest requires org", () => {
  assert.throws(() =>
    programManifestSchema.parse({
      program: "CONTOSOPROGRAM",
      client: "Contoso",
      storageType: "git",
      projects: [],
    }),
  );
});

test("sharepoint/local manifest requires root", () => {
  assert.throws(() =>
    programManifestSchema.parse({
      program: "Fabrikam",
      client: "Fabrikam",
      storageType: "sharepoint",
      projects: [],
    }),
  );
});

test("manifest accepts a project entry and rejects a duplicate application", () => {
  const manifest = programManifestSchema.parse({
    program: "CONTOSOPROGRAM",
    client: "Contoso",
    storageType: "git",
    org: "Contoso",
    projects: [
      { application: "Project1", repo: "https://github.com/Contoso/Project1" },
    ],
  });
  assert.equal(manifest.projects.length, 1);

  assert.throws(() =>
    programManifestSchema.parse({
      program: "CONTOSOPROGRAM",
      client: "Contoso",
      storageType: "git",
      org: "Contoso",
      projects: [
        { application: "Project1", repo: "https://github.com/Contoso/Project1" },
        {
          application: "Project1",
          repo: "https://github.com/Contoso/Project1-dup",
        },
      ],
    }),
  );
});

test("project entry needs either repo or folder", () => {
  assert.throws(() =>
    programManifestSchema.parse({
      program: "Fabrikam",
      client: "Fabrikam",
      storageType: "sharepoint",
      root: "E:\\SHAREPT1",
      projects: [{ application: "Project1" }],
    }),
  );
});

test("project entry may record a ServiceNow instance alias, never a credential", () => {
  const manifest = programManifestSchema.parse({
    program: "CONTOSOPROGRAM",
    client: "Contoso",
    storageType: "git",
    org: "Contoso",
    projects: [
      {
        application: "Project1",
        repo: "https://github.com/Contoso/Project1",
        serviceNowInstance: { alias: "contoso-prod", url: "https://contoso.service-now.com" },
      },
    ],
  });
  assert.equal(
    manifest.projects[0]!.serviceNowInstance!.alias,
    "contoso-prod",
  );

  assert.throws(() =>
    programManifestProjectSchema.parse({
      application: "Project1",
      repo: "https://github.com/Contoso/Project1",
      serviceNowInstance: {
        alias: "contoso-prod",
        password: "should-never-be-a-field",
      },
    }),
  );
});
