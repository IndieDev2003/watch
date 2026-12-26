import nodemailer, { type Transporter } from "nodemailer";
import { Resend } from "resend";
import { serverConfig } from "./config";

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

const globalForEmail = globalThis as typeof globalThis & {
  __wpResendClient?: Resend;
  __wpSmtpTransporter?: Transporter;
};

function getResendClient(): Resend {
  if (!globalForEmail.__wpResendClient) {
    globalForEmail.__wpResendClient = new Resend(serverConfig.RESEND_API_KEY);
  }
  return globalForEmail.__wpResendClient;
}

function getSmtpTransporter(): Transporter {
  if (!globalForEmail.__wpSmtpTransporter) {
    globalForEmail.__wpSmtpTransporter = nodemailer.createTransport({
      host: serverConfig.SMTP_HOST,
      port: serverConfig.SMTP_PORT,
      secure: serverConfig.SMTP_SECURE || serverConfig.SMTP_PORT === 465,
      auth: serverConfig.SMTP_USER
        ? {
            user: serverConfig.SMTP_USER,
            pass: serverConfig.SMTP_PASS,
          }
        : undefined,
    });
  }
  return globalForEmail.__wpSmtpTransporter;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function resolveProvider(): "resend" | "smtp" | "console" {
  const pref = serverConfig.EMAIL_PROVIDER.toLowerCase();
  if (pref === "resend") {
    return serverConfig.RESEND_API_KEY ? "resend" : "console";
  }
  if (pref === "smtp") {
    return serverConfig.SMTP_HOST ? "smtp" : "console";
  }
  if (serverConfig.RESEND_API_KEY) return "resend";
  if (serverConfig.SMTP_HOST) return "smtp";
  return "console";
}

export async function sendEmail(message: EmailMessage): Promise<void> {
  const provider = resolveProvider();

  if (provider === "resend") {
    const resend = getResendClient();
    const { error } = await resend.emails.send({
      from: serverConfig.EMAIL_FROM,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
    });
    if (error) {
      throw new Error(`Resend email failed: ${error.message}`);
    }
    return;
  }

  if (provider === "smtp") {
    const transporter = getSmtpTransporter();
    await transporter.sendMail({
      from: serverConfig.EMAIL_FROM,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
    });
    return;
  }

  console.log(
    `[email] No provider configured (set RESEND_API_KEY or SMTP_HOST). To: ${message.to} | Subject: ${message.subject}\n${message.text}`
  );
}

function renderActionEmail({
  greeting,
  intro,
  buttonLabel,
  url,
  outro,
}: {
  greeting: string;
  intro: string;
  buttonLabel: string;
  url: string;
  outro: string;
}): { html: string; text: string } {
  const safeGreeting = escapeHtml(greeting);
  const safeIntro = escapeHtml(intro);
  const safeLabel = escapeHtml(buttonLabel);
  const safeUrl = escapeHtml(url);
  const safeOutro = escapeHtml(outro);

  return {
    text: `${greeting}\n\n${intro}\n${url}\n\n${outro}`,
    html: `<div style="font-family:sans-serif;line-height:1.5;max-width:520px;margin:0 auto;padding:24px;">
  <p>${safeGreeting}</p>
  <p>${safeIntro}</p>
  <p style="margin:24px 0;">
    <a href="${safeUrl}" style="background:#171717;color:#ffffff;padding:10px 18px;border-radius:6px;text-decoration:none;display:inline-block;">${safeLabel}</a>
  </p>
  <p style="font-size:13px;color:#666;">Or copy this link: <a href="${safeUrl}">${safeUrl}</a></p>
  <p style="font-size:13px;color:#666;">${safeOutro}</p>
</div>`,
  };
}

export async function sendVerificationEmail({
  to,
  name,
  url,
}: {
  to: string;
  name?: string | null;
  url: string;
}): Promise<void> {
  const content = renderActionEmail({
    greeting: `Hi ${name || "there"},`,
    intro: "Confirm your email address to finish setting up your WatchParty account.",
    buttonLabel: "Verify Email",
    url,
    outro: "If you did not create a WatchParty account, you can safely ignore this email.",
  });
  await sendEmail({
    to,
    subject: "Verify your WatchParty email",
    ...content,
  });
}

export async function sendPasswordResetEmail({
  to,
  name,
  url,
}: {
  to: string;
  name?: string | null;
  url: string;
}): Promise<void> {
  const content = renderActionEmail({
    greeting: `Hi ${name || "there"},`,
    intro: "Click the link below to reset your WatchParty password.",
    buttonLabel: "Reset Password",
    url,
    outro: "If you did not request a password reset, you can safely ignore this email.",
  });
  await sendEmail({
    to,
    subject: "Reset your WatchParty password",
    ...content,
  });
}

export async function sendChangeEmailConfirmation({
  to,
  newEmail,
  name,
  url,
}: {
  to: string;
  newEmail: string;
  name?: string | null;
  url: string;
}): Promise<void> {
  const content = renderActionEmail({
    greeting: `Hi ${name || "there"},`,
    intro: `Confirm that you want to change your WatchParty email address to ${newEmail}.`,
    buttonLabel: "Confirm Email Change",
    url,
    outro: "If you did not request this change, please ignore this email and secure your account.",
  });
  await sendEmail({
    to,
    subject: "Confirm your WatchParty email change",
    ...content,
  });
}
