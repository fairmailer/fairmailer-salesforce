/**
 * Bell and mobile notifications for people who asked for them. Messages carry counts and
 * error codes only. At most one failure alert an hour and one bounce alert a day.
 */
public without sharing class FairMailerAlerts {
    private static FairMailer_Brand__c saved;
    @TestVisible private static List<String> sent = new List<String>();

    private static FairMailer_Brand__c settings() {
        if (saved == null) {
            List<FairMailer_Brand__c> rows = [SELECT Id, Alert_Users__c, Store_Content__c, Last_Alert__c, Last_Bounce_Alert__c
                FROM FairMailer_Brand__c WHERE Key__c = 'default' LIMIT 1];
            saved = rows.isEmpty() ? new FairMailer_Brand__c(Store_Content__c = false) : rows[0];
        }
        return saved;
    }
    private static Boolean room() {
        return Limits.getQueries() + 4 < Limits.getLimitQueries() && Limits.getDmlStatements() + 3 < Limits.getLimitDmlStatements();
    }

    public static Boolean keepsContent() {
        return (saved != null || room()) && settings().Store_Content__c == true;
    }

    /** Emails nobody is watching: Flow, Apex and bulk runs. The composer reports its own errors. */
    public static void failures(List<FairMailerSendEmail.Request> failed, String code) {
        try {
            Integer count = 0;
            Boolean mine = false;
            for (FairMailerSendEmail.Request req : failed) {
                // Unlogged requests must stay free of DML so that later callouts in the same Flow still work.
                if (req == null || String.isBlank(req.recordId) && String.isBlank(req.logRecordId)) continue;
                if (req.idempotencyKey != null && req.idempotencyKey.startsWith('sf-record-')) mine = true;
                else count++;
            }
            if ((count == 0 && !mine) || !room()) return;
            String reason = String.isBlank(code) ? '' : ' Reason: ' + code.replace('_', ' ') + '.';
            if (mine && (System.isQueueable() || System.isBatch())) tell(new Set<String>{ UserInfo.getUserId() }, 'Your email was not sent',
                'Open the record to review it before you try again.' + reason);
            FairMailer_Brand__c s = settings();
            if (count == 0 || s.Id == null || String.isBlank(s.Alert_Users__c) ||
                (s.Last_Alert__c != null && s.Last_Alert__c > System.now().addHours(-1))) return;
            s.Last_Alert__c = System.now();
            update new FairMailer_Brand__c(Id = s.Id, Last_Alert__c = s.Last_Alert__c);
            tell(people(s.Alert_Users__c), count == 1 ? 'An email was not sent' : count + ' emails were not sent',
                'Open Activity in FairMailer to review.' + reason);
        } catch (Exception ignored) {
            System.debug(LoggingLevel.WARN, 'FairMailer alert unavailable');
        }
    }

    /** Called after a status sync found new bounces. A few bounces are normal, a high rate is not. */
    public static void bounces() {
        try {
            if (!room()) return;
            FairMailer_Brand__c s = settings();
            if (s.Id == null || String.isBlank(s.Alert_Users__c) ||
                (s.Last_Bounce_Alert__c != null && s.Last_Bounce_Alert__c > System.now().addDays(-1))) return;
            Integer bounced = 0, total = 0;
            for (AggregateResult row : [SELECT Status__c state, COUNT(Id) n FROM FairMailer_Activity__c
                WHERE CreatedDate = LAST_N_DAYS:7 AND (NOT Status__c LIKE 'Test · %')
                AND (Template__c = null OR Template__c != '[Studio preview]') GROUP BY Status__c]) {
                Integer n = (Integer) row.get('n');
                if (new Set<String>{ 'bounced', 'complained', 'rejected' }.contains((String) row.get('state'))) bounced += n;
                total += n;
            }
            if (bounced < 5 || bounced * 100 < total * 5) return;
            s.Last_Bounce_Alert__c = System.now();
            update new FairMailer_Brand__c(Id = s.Id, Last_Bounce_Alert__c = s.Last_Bounce_Alert__c);
            tell(people(s.Alert_Users__c), 'More emails are bouncing',
                bounced + ' of ' + total + ' emails bounced in the last 7 days. Review the addresses before the next bulk send.');
        } catch (Exception ignored) {
            System.debug(LoggingLevel.WARN, 'FairMailer alert unavailable');
        }
    }

    public static Set<String> people(String ids) {
        Set<Id> wanted = new Set<Id>();
        for (String item : (ids == null ? '' : ids).split(',')) if (String.isNotBlank(item)) wanted.add(Id.valueOf(item.trim()));
        Set<String> active = new Set<String>();
        for (User u : [SELECT Id FROM User WHERE Id IN :wanted AND IsActive = true LIMIT 100]) active.add(u.Id);
        return active;
    }

    public static void tell(Set<String> users, String title, String body) {
        if (users.isEmpty()) return;
        sent.add(title);
        if (Test.isRunningTest()) return;
        List<CustomNotificationType> kinds = [SELECT Id FROM CustomNotificationType WHERE DeveloperName = 'FairMailer_Alert' LIMIT 1];
        if (kinds.isEmpty()) return;
        Messaging.CustomNotification note = new Messaging.CustomNotification();
        note.setNotificationTypeId(kinds[0].Id);
        note.setTitle(title);
        note.setBody(body);
        note.setTargetPageRef('{"type":"standard__navItemPage","attributes":{"apiName":"FairMailer_Home"}}');
        note.send(users);
    }
}
