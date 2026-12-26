/** The Monday summary. It goes to Salesforce users through Salesforce, so it uses no FairMailer quota. */
public without sharing class FairMailerReport implements Callable {
    public static final String JOB_NAME = 'FairMailer weekly summary';

    public Object call(String action, Map<String, Object> args) {
        if (action == 'weekly') sendAll();
        return null;
    }

    public static void ensureScheduled() {
        if ([SELECT COUNT() FROM CronTrigger WHERE CronJobDetail.Name = :JOB_NAME] == 0)
            System.schedule(JOB_NAME, '0 0 8 ? * MON', new FairMailerClock());
    }
    public static void stop() {
        for (CronTrigger job : [SELECT Id FROM CronTrigger WHERE CronJobDetail.Name = :JOB_NAME]) System.abortJob(job.Id);
    }

    @TestVisible
    private static List<Messaging.SingleEmailMessage> compose() {
        List<FairMailer_Brand__c> rows = [SELECT Report_Users__c FROM FairMailer_Brand__c WHERE Key__c = 'default' LIMIT 1];
        List<Messaging.SingleEmailMessage> mails = new List<Messaging.SingleEmailMessage>();
        if (rows.isEmpty() || String.isBlank(rows[0].Report_Users__c)) return mails;
        Set<String> users = FairMailerAlerts.people(rows[0].Report_Users__c);
        // Org totals follow Salesforce access. Everyone else reads about their own emails.
        Set<String> all = new Set<String>();
        for (PermissionSetAssignment a : [SELECT AssigneeId FROM PermissionSetAssignment
            WHERE AssigneeId IN :users AND PermissionSet.PermissionsViewAllData = true]) all.add(a.AssigneeId);
        for (String user : users) {
            if (Limits.getQueries() + 6 > Limits.getLimitQueries()) break;
            Map<String, Integer> now = totals(user, all.contains(user), 7);
            Map<String, Integer> before = totals(user, all.contains(user), 14);
            if (now.get('total') == 0 && before.get('total') == 0) continue;
            Messaging.SingleEmailMessage mail = new Messaging.SingleEmailMessage();
            mail.setTargetObjectId(user);
            mail.setSaveAsActivity(false);
            mail.setSenderDisplayName('FairMailer');
            mail.setSubject('Your emails last week: ' + now.get('total').format() + ' sent, ' + share(now) + ' delivered');
            mail.setPlainTextBody(words(now, before, all.contains(user)));
            mail.setHtmlBody(page(now, before, all.contains(user), topTemplates(user, all.contains(user))));
            mails.add(mail);
        }
        return mails;
    }
    public static void sendAll() {
        List<Messaging.SingleEmailMessage> mails = compose();
        if (!mails.isEmpty()) Messaging.sendEmail(mails, false);
    }

    private static String scope(Boolean all) {
        return ' FROM FairMailer_Activity__c WHERE CreatedDate >= :lo AND CreatedDate < :hi AND (NOT Status__c LIKE \'Test · %\')' +
            ' AND (Template__c = null OR Template__c != \'[Studio preview]\')' + (all ? '' : ' AND CreatedById = :who');
    }
    private static Map<String, Integer> totals(Id who, Boolean all, Integer daysAgo) {
        Datetime lo = Datetime.newInstance(Date.today().addDays(-daysAgo), Time.newInstance(0, 0, 0, 0));
        Datetime hi = lo.addDays(7);
        Map<String, Integer> out = new Map<String, Integer>{ 'total' => 0, 'delivered' => 0, 'bounced' => 0, 'failed' => 0 };
        for (AggregateResult row : Database.query('SELECT Status__c state, COUNT(Id) n' + scope(all) + ' GROUP BY Status__c')) {
            Integer n = (Integer) row.get('n');
            String state = (String) row.get('state');
            String key = state == 'delivered' ? 'delivered'
                : new Set<String>{ 'bounced', 'complained', 'rejected', 'suppressed' }.contains(state) ? 'bounced'
                : new Set<String>{ 'failed', 'retryable' }.contains(state) ? 'failed' : null;
            out.put('total', out.get('total') + n);
            if (key != null) out.put(key, out.get(key) + n);
        }
        return out;
    }
    private static List<AggregateResult> topTemplates(Id who, Boolean all) {
        Datetime lo = Datetime.newInstance(Date.today().addDays(-7), Time.newInstance(0, 0, 0, 0));
        Datetime hi = lo.addDays(7);
        return Database.query('SELECT Template__c name, COUNT(Id) n' + scope(all) + ' GROUP BY Template__c ORDER BY COUNT(Id) DESC LIMIT 3');
    }
    private static String share(Map<String, Integer> t) {
        return t.get('total') == 0 ? '0%' : (100.0 * t.get('delivered') / t.get('total')).setScale(1) + '%';
    }
    private static String whose(Boolean all) {
        return all ? 'Everyone in your org' : 'Emails you sent';
    }
    private static String words(Map<String, Integer> now, Map<String, Integer> before, Boolean all) {
        return whose(all) + '\n\nSent: ' + now.get('total') + ' (week before: ' + before.get('total') + ')\nDelivered: ' + share(now) +
            '\nBounced: ' + now.get('bounced') + '\nNot sent: ' + now.get('failed') + '\n\n' + home();
    }
    private static String home() {
        return Url.getOrgDomainUrl().toExternalForm() + '/lightning/n/FairMailer_Home';
    }
    private static String page(Map<String, Integer> now, Map<String, Integer> before, Boolean all, List<AggregateResult> top) {
        String html = '<div style="max-width:520px;font-family:Arial,Helvetica,sans-serif;color:#10264d;font-size:15px;line-height:1.5">' +
            '<p style="margin:0 0 4px;color:#4a5b78">' + whose(all) + ', last 7 days</p>' +
            '<p style="margin:0;font-size:40px;font-weight:bold;letter-spacing:-1px">' + now.get('total').format() + ' sent</p>' +
            '<p style="margin:0 0 24px;color:#4a5b78">' + before.get('total').format() + ' the week before</p><table width="100%" cellpadding="0" cellspacing="0">';
        for (List<String> row : new List<List<String>>{
            new List<String>{ 'Delivered', share(now) }, new List<String>{ 'Bounced', now.get('bounced').format() },
            new List<String>{ 'Not sent', now.get('failed').format() } }) html += line(row[0], row[1]);
        html += '</table>';
        if (!top.isEmpty()) {
            html += '<p style="margin:28px 0 4px;font-size:17px;font-weight:bold">Most used</p><table width="100%" cellpadding="0" cellspacing="0">';
            for (AggregateResult row : top) html += line(row.get('name') == null ? 'Direct email' : ((String) row.get('name')).escapeHtml4(),
                ((Integer) row.get('n')).format());
            html += '</table>';
        }
        return html + '<p style="margin:28px 0"><a href="' + home() + '" style="display:inline-block;padding:12px 20px;border-radius:10px;' +
            'background:#10264d;color:#ffffff;text-decoration:none;font-weight:bold">Open FairMailer</a></p>' +
            '<p style="margin:0;color:#4a5b78;font-size:13px">You asked for this summary. Turn it off under Delivery health in FairMailer.</p></div>';
    }
    private static String line(String label, String value) {
        return '<tr><td style="padding:10px 0;border-bottom:1px solid #e6edf4;color:#4a5b78">' + label +
            '</td><td align="right" style="padding:10px 0;border-bottom:1px solid #e6edf4;font-weight:bold">' + value + '</td></tr>';
    }
}
