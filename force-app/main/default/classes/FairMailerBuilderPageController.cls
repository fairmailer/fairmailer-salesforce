/**
 * Controller for FairMailerTemplateBuilder.page exposing the exact Lightning origin
 * so the embedded React builder restricts postMessage calls strictly to this org.
 */
public with sharing class FairMailerBuilderPageController {
    public String getLexOrigin() {
        return 'https://' + DomainCreator.getLightningHostname();
    }
}
