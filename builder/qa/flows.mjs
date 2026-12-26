import { checkParity } from './parity.mjs';
import { createServer } from 'vite';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const org = process.argv[2];
if (!org) throw Error('Provide an isolated QA org with Quotes enabled and FairMailer installed');
const root = mkdtempSync(join(tmpdir(), 'fm-flows-'));
const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: 'custom',
});
try {
  const { recipes: defaults, flowXml } = await server.ssrLoadModule('/src/data/automations.ts');
  const all = process.argv.includes("--tracking") ? defaults.map(recipe => ({ ...recipe, tracking: true })) : defaults;
  // Keep the Apex debug log and XML subprocess input small even on orgs with verbose tracing.
  for (let i = 0; i < all.length; i += 8) checkParity(all.slice(i, i + 8), flowXml, org);
  console.log('Compared all ' + all.length + ' workflows.');
  const fixtures = {
    Invoice__c: { Billing_Email__c: 'Email', Due_Date__c: 'Date', Status__c: 'Text' },
    Appointment__c: { Email__c: 'Email', Start__c: 'DateTime', Status__c: 'Text' },
    Placement__c: { Candidate__c: 'Lookup', End_Date__c: 'Date', Status__c: 'Text' },
  };
  let recipes = all;
  if (process.argv.includes('--available')) {
    const names = [...new Set(all.map((r) => r.object))];
    const query =
      "SELECT QualifiedApiName FROM EntityDefinition WHERE QualifiedApiName IN ('" + names.join("','") + "')";
    const data = JSON.parse(
      execFileSync('sf', ['data', 'query', '--query', query, '-o', org, '--json'], { encoding: 'utf8' }),
    );
    const available = new Set(data.result.records.map((row) => row.QualifiedApiName));
    for (const entity of Object.keys(fixtures)) {
      if (available.has(entity)) delete fixtures[entity];
      else available.add(entity);
    }
    console.log('Using temporary fixture schemas:', Object.keys(fixtures).join(', '));
    recipes = all.filter((r) => available.has(r.object));
    console.log(
      'Schemas unavailable for metadata validation:',
      names.filter((n) => !available.has(n)).join(', ') || 'none',
    );
    if (!recipes.some((r) => r.cadence)) throw Error('Contract is required for renewal QA');
  }
  const write = (path, xml) => writeFileSync(join(root, path), xml);
  write(
    'sfdx-project.json',
    JSON.stringify({
      packageDirectories: [{ path: 'qa', default: true }],
      namespace: '',
      sourceApiVersion: '62.0',
    }),
  );
  mkdirSync(join(root, 'qa/flows'), { recursive: true });
  const ns = 'xmlns="http://soap.sforce.com/2006/04/metadata"';
  for (const [entity, fields] of Object.entries(fixtures)) {
    const dir = 'qa/objects/' + entity;
    mkdirSync(join(root, dir, 'fields'), { recursive: true });
    const label = entity.split('__')[0];
    if (entity.endsWith('__c'))
      write(
        dir + '/' + entity + '.object-meta.xml',
        `<CustomObject ${ns}><deploymentStatus>Deployed</deploymentStatus><label>${label}</label><nameField><label>Name</label><type>Text</type></nameField><pluralLabel>${label}s</pluralLabel><sharingModel>ReadWrite</sharingModel></CustomObject>`,
      );
    for (const [field, type] of Object.entries(fields)) {
      const details =
        type === 'Text'
          ? '<length>80</length>'
          : type === 'Lookup'
            ? '<referenceTo>Contact</referenceTo><relationshipLabel>QA Placements</relationshipLabel><relationshipName>FM_QA_Placements</relationshipName>'
            : '';
      write(
        dir + '/fields/' + field + '.field-meta.xml',
        `<CustomField ${ns}><fullName>${field}</fullName><label>${field.split('__')[0]}</label>${details}<type>${type}</type></CustomField>`,
      );
    }
  }
  for (const recipe of recipes)
    write(
      'qa/flows/FM_' + recipe.slug.replaceAll('-', '_') + '.flow-meta.xml',
      flowXml(recipe, 'qa@example.org'),
    );
  const args = ['project', 'deploy', 'start', '--dry-run', '-d', 'qa', '-o', org, '-w', '12', '--json'];
  let output;
  try {
    output = execFileSync('sf', args, {
      cwd: root,
      env: { ...process.env, NODE_ENV: 'production' },
      encoding: 'utf8',
    });
  } catch (e) {
    output = e.stdout || '{}';
  }
  const result = JSON.parse(output);
  const details = result.result?.details;
  if (
    result.status !== 0 ||
    !result.result.checkOnly ||
    details.componentSuccesses.filter((c) => c.componentType === 'Flow').length !== recipes.length
  ) {
    console.error(details?.componentFailures?.map((c) => [c.fullName, c.problem]) || result.message);
    throw Error('Salesforce did not validate every Flow');
  }
  console.log('Salesforce validated all ' + recipes.length + ' draft Flows (dry run).');
} finally {
  await server.close();
  rmSync(root, { recursive: true, force: true });
}
