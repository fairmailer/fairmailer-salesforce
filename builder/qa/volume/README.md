# Disposable org marketing volume check

Run only in a new scratch org with no customer data, automations or real sending keys. Use a **test-only marketing workspace**. This fixture writes 50,000 Contacts, 50,000 Campaign Members and up to 50,001 enrollments. Reserve storage and Async Apex capacity before starting. Never install the fixture in a customer org.

1. Install the package, assign FairMailer Admin and FairMailer Marketing Connect and connect a test key. Create the PreviewControl Lead as described in the live Studio QA setup.
2. Deploy only the fixture class with `sf project deploy start -o <scratch> -d builder/qa/volume/classes`. Run the following anonymous Apex to prepare the source.

```apex
System.assert([SELECT IsSandbox FROM Organization LIMIT 1].IsSandbox);
System.assertEquals(0,[SELECT COUNT() FROM Campaign WHERE Name='FM Synthetic QA']);
Campaign c=new Campaign(Name='FM Synthetic QA',IsActive=true);
insert c;
insert new FairMailer_Template__c(Name='QA campaign',Slug__c='qa-campaign',
    Target_Object__c='Contact',Subject__c='QA {{Contact.FirstName}}',
    Text_Body__c='Test {{Contact.FirstName}}',Variables_JSON__c='["Contact.FirstName"]');
System.enqueueJob(new FairMailerSynthetic(c.Id,0));
```

3. Let each 5,000-member chain finish. Start the next with `System.enqueueJob(new FairMailerSynthetic([SELECT Id FROM Campaign WHERE Name='FM Synthetic QA'].Id,5000));` and repeat at 10,000 through 45,000. **Run serially** to avoid locks on the shared Campaign. Check the actual count after each chain. If interrupted, resume at the first missing 1,000-record boundary after checking the last committed email.
4. Check that exactly 50,000 members exist. Use Tools → Sales follow-up & campaigns → FairMailer Marketing, select the test campaign, Contact and QA campaign template, enter **QA volume** and a synthetic postal address, then prepare the audience.
5. Wait for Review. Verify the eligible count, matching test sender and **TEST · No delivery**. Run `PW_CHANNEL=chrome npm run qa:live -- <scratch> --broadcast` to exercise the Lightning review. Stop if there is any live delivery control. Choose **Start simulation** only in test mode.
6. Inspect Apex Jobs and use the query below to compare final outcomes. Expect 50,000 Simulated rows, zero remaining, skipped or failed rows, one Finished header and no Batch Apex errors. Refresh progress in Lightning and verify the counts again. Revoke the test credential and let the scratch org expire.

```sql
SELECT State__c, Reason__c, COUNT(Id)
FROM FairMailer_Sequence__c
WHERE Run__c = 'QA volume'
GROUP BY State__c, Reason__c
```

Allow for scheduling delays. A simulation covers the Salesforce queue, consent checks, payloads, authentication and gateway ledger. It does not exercise live sending capacity, real-world inbox placement or delivery to external recipients.
