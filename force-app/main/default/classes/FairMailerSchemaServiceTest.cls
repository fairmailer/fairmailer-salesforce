@IsTest
private class FairMailerSchemaServiceTest {
    @IsTest
    static void returnsQueryableObjectsAndContactMergeFields() {
        List<FairMailerSchemaService.ObjectOption> objs = FairMailerSchemaService.getQueryableObjects();
        System.assert(!objs.isEmpty(), 'Expected standard objects like Contact');

        List<Map<String, Object>> fields = FairMailerSchemaService.getMergeFields('Contact');
        System.assert(!fields.isEmpty(), 'Expected Contact merge fields');

        Boolean foundFirstName = false;
        Boolean foundAccountName = false;
        for (Map<String, Object> f : fields) {
            if (f.get('mergeToken') == '{{Contact.FirstName}}') foundFirstName = true;
            if (f.get('mergeToken') == '{{Contact.Account.Name}}') foundAccountName = true;
        }
        System.assertEquals(true, foundFirstName, 'Expected direct Contact.FirstName token');
        System.assertEquals(true, foundAccountName, 'Expected related Contact.Account.Name token');
    }

    @IsTest
    static void resolvesRecordVariablesSafelyAndIgnoresInvalidTokens() {
        Account acct = new Account(Name = 'Northwind Traders');
        insert acct;
        Contact con = new Contact(
            FirstName = 'Grace',
            LastName = 'Hopper',
            Email = 'grace@northwind.example',
            AccountId = acct.Id
        );
        insert con;

        List<String> requested = new List<String>{
            'Contact.FirstName',
            'LastName',
            'Contact.Account.Name',
            'Contact.DoesNotExist__c',
            'Id FROM Account; --'
        };

        Map<String, Object> resolved = FairMailerSchemaService.resolveRecordVariables(con.Id, requested);

        System.assertEquals('Grace', resolved.get('Contact.FirstName'));
        System.assertEquals('Hopper', resolved.get('LastName'));
        System.assertEquals('Northwind Traders', resolved.get('Contact.Account.Name'));
        System.assertEquals(false, resolved.containsKey('Contact.DoesNotExist__c'));
        System.assertEquals(false, resolved.containsKey('Id FROM Account; --'));

        List<Map<String, Object>> foundContacts = FairMailerSchemaService.searchRecentRecords('Contact', 'Grace');
        System.assert(!foundContacts.isEmpty(), 'Expected searchRecentRecords to find Contact Grace');
        System.assertEquals(String.valueOf(con.Id), foundContacts[0].get('id'));

        // Verify non-Name SObject (Case uses CaseNumber) executes valid dynamic SOQL
        // without inserting a Case (customer orgs often have custom Case-creation Flows).
        List<Map<String, Object>> foundCases = FairMailerSchemaService.searchRecentRecords('Case', '');
        System.assertNotEquals(null, foundCases, 'Expected searchRecentRecords to execute cleanly on Case');
    }
}
