@IsTest
public class FairMailerCaseFixture {
    // Demo orgs distinguish imported fixtures from interactive cases using the account batch ID.
    public static Id accountId() {
        Account account=new Account(Name='FairMailer Case QA');
        if(Schema.SObjectType.Account.fields.getMap().containsKey('analyticsdemo_batch_id__c'))
            account.put('analyticsdemo_batch_id__c','FairMailerQA');
        insert account;
        return account.Id;
    }
}
