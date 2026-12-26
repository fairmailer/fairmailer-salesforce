public with sharing class FairMailerCredential {
    // Only the native Salesforce dialog handles the secret. Never return an API
    // response or exception containing credential data to the caller.
    @AuraEnabled
    public static Boolean saveKey(String apiKey) {
        UserPermissionAccess access = [
            SELECT PermissionsManageNamedCredentials, PermissionsCustomizeApplication
            FROM UserPermissionAccess LIMIT 1
        ];
        if (!access.PermissionsManageNamedCredentials && !access.PermissionsCustomizeApplication) {
            return false;
        }
        ConnectApi.CredentialInput input = buildInput(apiKey);
        if (input == null) return false;
        try {
            writer.write(input, false);
            return true;
        } catch (ExistingPrincipalException ignored) {
            try {
                writer.write(input, true);
                return true;
            } catch (Exception retryFailed) {
                return false;
            }
        } catch (Exception ignored) {
            return false;
        }
    }

    @TestVisible private static Writer writer = new Writer();
    public class ExistingPrincipalException extends Exception {}
    public virtual class Writer {
        public virtual void write(ConnectApi.CredentialInput input, Boolean replaceKey) {
            if (replaceKey) ConnectApi.NamedCredentials.updateCredential(input);
            else {
                try { ConnectApi.NamedCredentials.createCredential(input); }
                catch (ConnectApi.ConnectApiException failure) { throw new ExistingPrincipalException(); }
            }
        }
    }
    @TestVisible
    private static ConnectApi.CredentialInput buildInput(String apiKey) {
        if (String.isBlank(apiKey) || !Pattern.matches('ce_(test|live)_[0-9a-f]{64}', apiKey.trim())) {
            return null;
        }
        ConnectApi.CredentialValueInput secret = new ConnectApi.CredentialValueInput();
        secret.encrypted = true;
        secret.value = apiKey.trim();
        ConnectApi.CredentialInput input = new ConnectApi.CredentialInput();
        input.authenticationProtocol = ConnectApi.CredentialAuthenticationProtocol.Custom;
        input.externalCredential = 'FairMailer';
        input.principalName = 'FairMailer';
        input.principalType = ConnectApi.CredentialPrincipalType.NamedPrincipal;
        input.credentials = new Map<String, ConnectApi.CredentialValueInput>{ 'ApiKey' => secret };
        return input;
    }
}
