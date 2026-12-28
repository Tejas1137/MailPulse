import { Global, Module } from '@nestjs/common';
import { ResendProvider } from './providers/resend.provider';
import { TransactionalEmailService } from './transactional-email.service';

@Global()
@Module({
  providers: [ResendProvider, TransactionalEmailService],
  exports: [ResendProvider, TransactionalEmailService],
})
export class TransactionalEmailModule {}
