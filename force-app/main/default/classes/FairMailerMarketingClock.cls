public with sharing class FairMailerMarketingClock implements Schedulable {
    public static void ensureScheduled() {
        String name='FairMailer campaign retry '+UserInfo.getUserId();
        if([SELECT COUNT() FROM CronTrigger WHERE CronJobDetail.Name=:name AND State IN ('WAITING','ACQUIRED','EXECUTING')]==0)
            System.schedule(name,'0 15 * * * ?',new FairMailerMarketingClock());
    }
    public void execute(SchedulableContext ctx) { FairMailerMarketing.resumeDue(); }
}
