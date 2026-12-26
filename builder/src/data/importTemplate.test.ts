import { describe, expect, it } from 'vitest';
import { convertTemplate } from './importTemplate';

const brand = { company: 'Acme', footer: '1 Main St' };

describe('convertTemplate', () => {
  it('reads Salesforce Classic merge fields', () => {
    const out = convertTemplate(
      {
        name: 'Renewal',
        subject: 'Hi {!Contact.FirstName}',
        html: '<html><head><style>p{color:red}</style></head><body><p>{!NullValue(Contact.FirstName, "there")} at {!Account.Name}, {!Organization.Name}</p></body></html>',
      },
      brand,
    );
    expect(out.targetObject).toBe('Contact');
    expect(out.subject).toBe('Hi {{Contact.FirstName}}');
    expect(out.html).toContain('<style>p{color:red}</style>');
    expect(out.html).toContain('<p>{{Contact.FirstName}} at {{Contact.Account.Name}}, Acme</p>');
    expect(out.html).not.toContain('<body');
    expect(out.notes).toEqual([]);
  });
  it('unwraps Classic letterhead sections', () => {
    const out = convertTemplate({ name: 'L', html: '<table><tr><td><![CDATA[<div>Hello, {!Contact.Name}</div>]]></td></tr></table>' }, brand);
    expect(out.html).toBe('<table><tr><td><div>Hello, {{Contact.Name}}</div></td></tr></table>');
  });
  it('reads Lightning fields and reports what needs a person', () => {
    const out = convertTemplate(
      { name: 'Case', subject: 'Case {{{Case.CaseNumber}}}', text: 'Dear {{{Recipient.FirstName}}}, from {{{Sender.Name}}}' },
      brand,
    );
    expect(out.targetObject).toBe('Case');
    expect(out.html).toBe('');
    expect(out.text).toBe('Dear {{Case.Contact.FirstName}}, from {{Sender.Name}}');
    expect(out.notes[0]).toBe('Replace by hand: Sender.Name.');
  });
  it('reads a Mailchimp file', () => {
    const out = convertTemplate(
      {
        name: 'news',
        html:
          '<!doctype html><html><head><title>*|MC:SUBJECT|*</title></head><body><h1 mc:edit="top">Hi *|FNAME|*</h1>' +
          '*|IF:VIP|*<p>VIP</p>*|END:IF|*<p>*|LIST:COMPANY|* *|HTML:LIST_ADDRESS_HTML|*</p>' +
          '<a href="*|UNSUB|*">unsubscribe</a><p>*|BIRTHDAY|*</p></body></html>',
      },
      brand,
    );
    expect(out.html).toBe('<h1>Hi {{Contact.FirstName}}</h1><p>VIP</p><p>Acme 1 Main St</p><p>*|BIRTHDAY|*</p>');
    expect(out.notes).toHaveLength(3);
    expect(out.notes[0]).toContain('*|BIRTHDAY|*');
  });
  it('keeps the object that Salesforce stored', () => {
    expect(convertTemplate({ name: 'X', text: 'Hi {{{Lead.Name}}}', object: 'Lead' }, brand).text).toBe('Hi {{Lead.Name}}');
  });
});
