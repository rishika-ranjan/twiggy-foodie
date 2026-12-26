declare module 'nodemailer' {
  type TransportOptions = {
    host: string;
    port: number;
    secure: boolean;
    requireTLS: boolean;
    auth: { user: string; pass: string };
    connectionTimeout: number;
    greetingTimeout: number;
    socketTimeout: number;
  };

  type EmailMessage = { from: string; to: string; subject: string; text: string };

  const nodemailer: {
    createTransport(options: TransportOptions): { sendMail(message: EmailMessage): Promise<unknown> };
  };
  export default nodemailer;
}
