import { LogMailTransport, MailModule, SmtpTransport } from '@nestjs/mail';

// Outgoing email over SMTP, from SMTP_HOST, SMTP_PORT, SMTP_USER,
// SMTP_PASSWORD and MAIL_FROM. Without SMTP_HOST and MAIL_FROM nothing is
// sent: reminder emails stay off (reminder-emails.service.ts).
export const mail = MailModule.forRootAsync({
  useFactory: () => {
    const env = process.env;
    if (!env.SMTP_HOST || !env.MAIL_FROM)
      return { transport: new LogMailTransport({ body: false }) };
    return {
      from: env.MAIL_FROM,
      transport: new SmtpTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT ? Number(env.SMTP_PORT) : undefined,
        ...(env.SMTP_USER
          ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD ?? '' } }
          : {}),
        pool: true,
      }),
    };
  },
});
