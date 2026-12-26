@IsTest
private class FairMailerSchemaServiceTest {
    @TestSetup
    static void grantWorkspaceAccess() {
        Id admin = [SELECT Id FROM PermissionSet WHERE Name = 'FairMailer_Admin' LIMIT 1].Id;
        Id actor = UserInfo.getUserId();
        if ([SELECT COUNT() FROM PermissionSetAssignment WHERE AssigneeId = :actor AND PermissionSetId = :admin] == 0) {
            insert new PermissionSetAssignment(PermissionSetId = admin, AssigneeId = actor);
        }
    }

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
        System.runAs(new User(Id = UserInfo.getUserId())) {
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

        // 2-level parent traversal (Contact.Account.Owner.Name)
        Map<String, Object> deep = FairMailerSchemaService.resolveRecordVariables(
            con.Id,
            new List<String>{ 'Contact.Account.Owner.Name' }
        );
        System.assert(deep.containsKey('Contact.Account.Owner.Name'), 'Expected 2-level parent lookup to resolve');

        // Org profile detection & searchable objects
        Map<String, Object> profile = FairMailerSchemaService.detectOrgProfile();
        System.assertNotEquals(null, profile.get('primary'));
        List<FairMailerSchemaService.ObjectOption> searched = FairMailerSchemaService.searchQueryableObjects('Contact');
        System.assert(!searched.isEmpty(), 'Expected searchQueryableObjects to find Contact');

        // Bulk variable resolution uses 1 SOQL query across multiple records
        Contact con2 = new Contact(FirstName = 'Alan', LastName = 'Turing', Email = 'alan@northwind.example', AccountId = acct.Id);
        insert con2;
        Map<Id, Map<String, Object>> bulkResolved = FairMailerSchemaService.resolveRecordVariablesBulk(
            new Set<Id>{ con.Id, con2.Id },
            new List<String>{ 'Contact.FirstName', 'Contact.Account.Name' }
        );
        System.assertEquals('Grace', bulkResolved.get(con.Id).get('Contact.FirstName'));
        System.assertEquals('Alan', bulkResolved.get(con2.Id).get('Contact.FirstName'));

        // Recipient path heuristic & parent opt-out path resolution
        System.assertEquals('Email', FairMailerSchemaService.guessRecipientFieldPath('Contact'));
        System.assertEquals(
            'HasOptedOutOfEmail',
            FairMailerSchemaService.resolveOptOutPath(Contact.SObjectType.getDescribe(), 'Email')
        );
        System.assertEquals(
            'Contact.HasOptedOutOfEmail',
            FairMailerSchemaService.resolveOptOutPath(Case.SObjectType.getDescribe(), 'Contact.Email')
        );

        // Currency, Date, and DateTime formatting helpers
        System.assertEquals(
            Decimal.valueOf('1250.00').setScale(2).format(),
            FairMailerSchemaService.formatFieldValue(Decimal.valueOf('1250'), Schema.DisplayType.CURRENCY)
        );
        System.assertEquals(
            '2026-12-21',
            FairMailerSchemaService.formatFieldValue(Date.newInstance(2026, 12, 21), Schema.DisplayType.DATE)
        );
        System.assertEquals(
            '2026-12-21',
            FairMailerSchemaService.formatFieldValue(
                Datetime.newInstanceGmt(2026, 12, 21, 0, 0, 0),
                Schema.DisplayType.DATETIME
            )
        );

        List<Map<String, Object>> foundContacts = FairMailerSchemaService.searchRecentRecords('Contact', 'Grace');
        System.assert(!foundContacts.isEmpty(), 'Expected searchRecentRecords to find Contact Grace');
        System.assertEquals(String.valueOf(con.Id), foundContacts[0].get('id'));

        // Verify non-Name SObject (Case uses CaseNumber) executes valid dynamic SOQL
        // without inserting a Case (customer orgs often have custom Case-creation Flows).
        List<Map<String, Object>> foundCases = FairMailerSchemaService.searchRecentRecords('Case', '');
        System.assertNotEquals(null, foundCases, 'Expected searchRecentRecords to execute cleanly on Case');
        }
    }
}
