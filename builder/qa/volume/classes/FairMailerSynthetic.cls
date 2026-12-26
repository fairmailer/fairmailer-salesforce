// Disposable scratch org fixture, outside the package directory.
public class FairMailerSynthetic implements Queueable {
    private Integer startIndex;
    private Id source;
    public FairMailerSynthetic(Id campaign,Integer initialIndex) {source=campaign; startIndex=initialIndex;}
    public void execute(QueueableContext ctx) {
        System.assert([SELECT IsSandbox FROM Organization LIMIT 1].IsSandbox);
        System.assertEquals('FM Synthetic QA',[SELECT Name FROM Campaign WHERE Id=:source].Name);
        System.assert(startIndex>=0 && startIndex<50000 && Math.mod(startIndex,1000)==0);
        System.assertEquals(startIndex,[SELECT COUNT() FROM CampaignMember WHERE CampaignId=:source]);
        List<Contact> contacts=new List<Contact>();
        for(Integer i=startIndex;i<startIndex+1000;i++) {
            String email='test'+i+'@example.org';
            contacts.add(new Contact(LastName='Example'+i,FirstName='Ada',Email=email,FairMailer_Opt_In_Email__c=email));
        }
        insert contacts;
        List<CampaignMember> audience=new List<CampaignMember>();
        for(Contact person:contacts) audience.add(new CampaignMember(CampaignId=source,ContactId=person.Id));
        insert audience;
        if(Math.mod(startIndex+1000,5000)!=0) System.enqueueJob(new FairMailerSynthetic(source,startIndex+1000));
    }
}
