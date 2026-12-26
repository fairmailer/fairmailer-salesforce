const DONE = ['sent', 'delivered', 'opened', 'clicked'];
const BAD = ['failed', 'error', 'retryable', 'bounced', 'complained', 'rejected', 'suppressed'];
const WORDS: Record<string, string> = {
  failed: 'Not sent',
  error: 'Not sent',
  retryable: 'Not sent. You can try again.',
  complained: 'Marked as spam',
};

/** Stored statuses look like "delivered" or "Test · delivered". */
export function describeStatus(raw: string): { kind: 'synced' | 'draft' | 'error'; text: string } {
  const parts = (raw || '').split(' · ');
  const code = parts.pop()!.toLowerCase();
  const word = WORDS[code] || code.charAt(0).toUpperCase() + code.slice(1).replace(/_/g, ' ') || 'Status unknown';
  return {
    kind: BAD.includes(code) ? 'error' : DONE.includes(code) ? 'synced' : 'draft',
    text: (parts.length ? 'Test: ' : '') + word,
  };
}

export const count = (n: number, one: string, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;
export const verifiedSender = (domains: { domain: string; status: string }[] | undefined) => {
  const domain = domains?.find((d) => d.status === 'verified')?.domain;
  return domain ? `noreply@${domain}` : '';
};
