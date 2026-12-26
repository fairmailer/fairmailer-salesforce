// Run only in a disposable scratch org without live sending credentials.
System.assert([SELECT IsSandbox FROM Organization LIMIT 1].IsSandbox);
if ([SELECT COUNT() FROM Lead WHERE LastName='PreviewControl']==0)
    insert new Lead(LastName='PreviewControl',FirstName='FairMailerQA',Company='Fixture',Email='preview@example.org');
if ([SELECT COUNT() FROM Campaign WHERE Name='FairMailer QA campaign']==0) {
    Campaign sample=new Campaign(Name='FairMailer QA campaign',IsActive=true);
    insert sample;
    List<Contact> contacts=new List<Contact>();
    for(Integer i=0;i<4;i++) {
        String email='qa'+i+'@example.org';
        contacts.add(new Contact(LastName='Review '+i,Email=email,
            FairMailer_Opt_In_Email__c=i==0?null:i==1?'old@example.org':email,HasOptedOutOfEmail=i==2));
    }
    insert contacts;
    List<CampaignMember> members=new List<CampaignMember>();
    for(Contact person:contacts)members.add(new CampaignMember(CampaignId=sample.Id,ContactId=person.Id));
    insert members;
}
if ([SELECT COUNT() FROM FairMailer_Template__c WHERE Slug__c='qa-review']==0)
    insert new FairMailer_Template__c(Name='QA review template',Slug__c='qa-review',Target_Object__c='Contact',
        Subject__c='QA review',Text_Body__c='Hello',HTML_Body__c='<p>Hello</p>',Variables_JSON__c='[]');
