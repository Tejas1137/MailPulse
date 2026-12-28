import 'antd/dist/reset.css';
import Providers from './providers';
import { env } from '@/config/env';

export const metadata = {
  title: `${env.appName} — Email Marketing SaaS Platform`,
  description:
    'MailPulse helps businesses manage email campaigns, grow their audience, automate email marketing workflows, and understand campaign performance.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
