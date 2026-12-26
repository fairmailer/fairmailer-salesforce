@IsTest
private class FairMailerCredentialTest {
    private class FakeWriter extends FairMailerCredential.Writer {
        public Boolean exists=true, blocked=false;
        public override void write(ConnectApi.CredentialInput input, Boolean replaceKey) {
            if (blocked && (!exists || replaceKey)) throw new IllegalArgumentException('Unavailable');
            if (!replaceKey && exists) throw new FairMailerCredential.ExistingPrincipalException('Existing principal');
        }
    }
    @IsTest static void handlesWriteFailures() {
        FakeWriter writer=new FakeWriter();
        FairMailerCredential.writer=writer;
        String key='ce_test_'+'b'.repeat(64);
        writer.exists=false;
        System.assert(FairMailerCredential.saveKey(key));
        writer.blocked=true;
        System.assert(!FairMailerCredential.saveKey(key));
        writer.exists=true;
        System.assert(!FairMailerCredential.saveKey(key));
    }
    @IsTest static void replacesExistingKey() {
        FairMailerCredential.writer = new FakeWriter();
        System.assert(FairMailerCredential.saveKey('ce_test_' + 'b'.repeat(64)));
    }
    @IsTest static void rejectsMalformedInput() {
        System.assertEquals(null, FairMailerCredential.buildInput(null));
        System.assertEquals(false, FairMailerCredential.saveKey('ce_test_partial'));
        System.assertEquals(null, FairMailerCredential.buildInput('Bearer ce_live_' + 'a'.repeat(64)));
    }

    @IsTest static void targetsOnlyEncryptedFairMailerKey() {
        for (String kind : new List<String>{'test', 'live'}) {
            String sample = 'ce_' + kind + '_' + 'a'.repeat(64);
            ConnectApi.CredentialInput input = FairMailerCredential.buildInput(' ' + sample + ' ');
            System.assertEquals('FairMailer', input.externalCredential);
            System.assertEquals('FairMailer', input.principalName);
            System.assertEquals(ConnectApi.CredentialPrincipalType.NamedPrincipal, input.principalType);
            System.assertEquals(ConnectApi.CredentialAuthenticationProtocol.Custom, input.authenticationProtocol);
            System.assertEquals(1, input.credentials.size());
            System.assert(input.credentials.get('ApiKey').encrypted);
            System.assertEquals(sample, input.credentials.get('ApiKey').value);
        }
    }
}
