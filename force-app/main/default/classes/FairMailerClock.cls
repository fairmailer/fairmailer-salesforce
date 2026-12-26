/** Finds each job at run time, so an active schedule does not block later deployments. */
public with sharing class FairMailerClock implements Schedulable {
    private String job;
    public FairMailerClock() { this('FairMailerReport', 'weekly'); }
    public FairMailerClock(String className, String action) { job = className + '.' + action; }

    public void execute(SchedulableContext context) {
        List<String> parts = job.split('\\.');
        ((Callable) Type.forName(parts[0]).newInstance()).call(parts[1], null);
    }
}
