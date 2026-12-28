/**
 * Provider-independent Email Verification Provider Contract.
 *
 * Every adapter must implement:
 * - getName(): string
 * - isConfigured(): boolean
 * - verifyEmail(normalizedEmail, config): Promise<{
 *     provider: string,
 *     status: 'VALID'|'INVALID'|'CATCH_ALL'|'UNKNOWN'|'SPAMTRAP'|'ABUSE'|'DO_NOT_MAIL',
 *     subStatus: EmailVerificationSubStatus,
 *     providerStatus: string | null,
 *     providerSubStatus: string | null,
 *     sanitizedResponse: object,
 *   }>
 *
 * Adapters must NEVER:
 * - Expose API keys in logs, responses, or thrown errors.
 * - Return fabricated VALID responses when credentials are missing or unreachable.
 */
export class EmailVerificationProviderContract {
  getName() {
    throw new Error('Not implemented');
  }

  isConfigured() {
    return false;
  }

  async verifyEmail() {
    throw new Error('Not implemented');
  }
}
