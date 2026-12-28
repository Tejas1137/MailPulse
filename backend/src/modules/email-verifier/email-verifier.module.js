import { Global, Module } from '@nestjs/common';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { EmailVerificationPolicyService } from './email-verification-policy.service';
import { EmailVerificationWorkerService } from './email-verification-worker.service';
import { EmailVerifierController } from './email-verifier.controller';
import { EmailVerifierService } from './email-verifier.service';
import { ZeroBounceProvider } from './providers/zerobounce.provider';

@Global()
@Module({
  controllers: [EmailVerifierController],
  providers: [
    ZeroBounceProvider,
    EmailVerificationPolicyService,
    EmailVerifierService,
    EmailVerificationWorkerService,
    PermissionsGuard,
  ],
  exports: [
    EmailVerificationPolicyService,
    EmailVerifierService,
  ],
})
export class EmailVerifierModule {}
