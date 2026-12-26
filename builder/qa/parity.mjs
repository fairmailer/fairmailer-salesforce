import { execFileSync } from 'node:child_process';
import { deepStrictEqual, equal } from 'node:assert/strict';

// Compare the actual Apex generator with the independently deployed XML export.
// Use a single anonymous read-only script. No DML, callouts or Flow activation.
export function checkParity(recipes, flowXml, org) {
  const sender = 'qa@example.org';
  const models = recipes.map(({ object, subject, body, ...recipe }) => ({
    ...recipe,
    entity: object,
    sender,
  }));
  const input = JSON.stringify(models).replaceAll('\\', '\\\\').replaceAll("'", "\\'");
  const apex = `for(FairMailerFlow.Recipe r:(List<FairMailerFlow.Recipe>)JSON.deserialize('${input}',List<FairMailerFlow.Recipe>.class)) {
 System.debug('FM_MODEL='+JSON.serialize(FairMailerFlow.definition(r))); }`;
  const output = execFileSync('sf', ['apex', 'run', '-o', org, '--json'], {
    input: apex,
    encoding: 'utf8',
    env: { ...process.env, NODE_ENV: 'production' },
  });
  const rows = JSON.parse(output.slice(output.indexOf('{')))
    .result.logs.split('\n')
    .filter((l) => l.includes('USER_DEBUG') && l.includes('FM_MODEL='))
    .map((l) => JSON.parse(l.split('FM_MODEL=')[1]));
  equal(rows.length, recipes.length);
  const expected = JSON.parse(
    execFileSync(
      'python3',
      [
        '-c',
        `
import json,sys,xml.etree.ElementTree as ET
arrays='actionCalls inputParameters decisions rules conditions formulas recordLookups filters scheduledPaths'.split()
def parse(e):
 if len(e)==0:
  key=e.tag.split('}')[-1]
  if key in ('apiVersion','locationX','locationY','offsetNumber'): return float(e.text)
  if key in ('booleanValue','doesRequireRecordChangedToMeetCriteria','storeOutputAutomatically','getFirstRecordOnly','assignNullValuesIfNoRecordsFound'): return e.text=='true'
  return e.text
 out={}
 for child in e:
  key=child.tag.split('}')[-1]
  if key in arrays: out.setdefault(key,[]).append(parse(child))
  else: out[key]=parse(child)
 return out
print(json.dumps([parse(ET.fromstring(x)) for x in json.load(sys.stdin)]))
`,
      ],
      { input: JSON.stringify(recipes.map((r) => flowXml(r, sender))), encoding: 'utf8' },
    ),
  );
  for (const [i, row] of rows.entries()) {
    const { description, ...metadata } = row.Metadata;
    equal(description.startsWith('FairMailer ' + recipes[i].slug + ' '), true);
    deepStrictEqual(metadata, expected[i]);
  }
  console.log('Apex and XML match for all ' + recipes.length + ' workflows.');
}
