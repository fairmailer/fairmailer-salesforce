// Disposable scratch org only. The random slug deliberately has no synced template.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";

const org = process.argv[2];
assert(
  org && process.argv.includes("--disposable"),
  "Pass a disposable scratch org alias and --disposable",
);
function sf(args, input) {
  const output = execFileSync("sf", [...args, "-o", org, "--json"], {
    input,
    encoding: "utf8",
  });
  return JSON.parse(output.slice(output.indexOf("{"))).result;
}
const slug = "qa-" + randomBytes(6).toString("hex");
const definition = sf(
  ["apex", "run"],
  `
System.assert([SELECT IsSandbox FROM Organization LIMIT 1].IsSandbox);
System.assertEquals(0,[SELECT COUNT() FROM FairMailer_Template__c WHERE Slug__c='${slug}']);
FairMailerFlow.Recipe r=(FairMailerFlow.Recipe)JSON.deserialize('{"slug":"${slug}","entity":"Lead","name":"QA Lead","timing":"create","recipient":"Email","sender":"test@example.org"}',FairMailerFlow.Recipe.class);
System.debug('QA_MODEL='+JSON.serialize(FairMailerFlow.definition(r)));`,
);
const model = JSON.parse(
  definition.logs
    .split("\n")
    .find((l) => l.includes("USER_DEBUG") && l.includes("QA_MODEL="))
    .split("QA_MODEL=")[1],
);
assert(
  model.Metadata.actionCalls[0].inputParameters.some(
    (p) => p.name === "retryPath" && p.value.stringValue === "Email",
  ),
);
const { expirationDate } = sf(["org", "display"]);
assert(expirationDate, "Use a scratch org");
async function api(path, method = "GET", body) {
  const args = [
    "api",
    "request",
    "rest",
    "/services/data/v62.0/" + path,
    "-o",
    org,
    "-X",
    method,
  ];
  if (body) args.push("-b", JSON.stringify(body));
  let output;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      output = execFileSync("sf", args, { encoding: "utf8" }).trim();
      break;
    } catch (e) {
      if (
        method === "POST" ||
        attempt === 2 ||
        !/ECONNRESET|fetch failed|ETIMEDOUT/.test(e.message)
      )
        throw e;
      await wait(1000);
    }
  }
  if (output) return JSON.parse(output);
}
const query = async (soql, tooling = false) =>
  (
    await api(
      (tooling ? "tooling/" : "") + "query?q=" + encodeURIComponent(soql),
    )
  ).records;
const active = await query("SELECT Id FROM Flow WHERE Status='Active'", true);
assert.equal(active.length, 0, "Use an isolated org with no active flows");
const flow = await api("tooling/sobjects/Flow", "POST", model);
const [{ DefinitionId }] = await query(
  "SELECT DefinitionId FROM Flow WHERE Id='" + flow.id + "'",
  true,
);
const setVersion = (activeVersionNumber) =>
  api("tooling/sobjects/FlowDefinition/" + DefinitionId, "PATCH", {
    Metadata: { activeVersionNumber },
  });
try {
  await setVersion(1);
  const records = [
    { Email: "valid@example.org" },
    { Email: "skip@example.org", HasOptedOutOfEmail: true },
    {},
  ].map((fields, i) => ({
    attributes: { type: "Lead" },
    Company: slug,
    LastName: slug + i,
    ...fields,
  }));
  const created = await api("composite/sobjects", "POST", {
    allOrNone: true,
    records,
  });
  assert(
    created.every((row) => row.success),
    JSON.stringify(created),
  );
  let rows = [];
  for (let i = 0; i < 30 && !rows.length; i++) {
    await wait(2000);
    rows = await query(
      "SELECT RecordId__c,ErrorCode__c FROM FairMailer_Activity__c WHERE Template__c='" +
        slug +
        "'",
    );
  }
  assert.equal(rows.length, 1);
  assert.equal(rows[0].RecordId__c, created[0].id);
  assert.equal(rows[0].ErrorCode__c, "template_not_synced");
  console.log(
    "Asynchronous Lead Flow reached the sync guard once. Opted-out and empty addresses skipped.",
  );
} finally {
  await setVersion(0);
  const [row] = await query(
    "SELECT ActiveVersionId FROM FlowDefinition WHERE Id='" +
      DefinitionId +
      "'",
    true,
  );
  assert.equal(row.ActiveVersionId, null);
  console.log("QA Flow deactivated.");
}
