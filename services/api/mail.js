import nodemailer from 'nodemailer';

let transport;
function getTransport() {
  if (transport) return transport;
  if (!process.env.SMTP_HOST || !process.env.SMTP_FROM_EMAIL) {
    throw new Error('SMTP is not configured. Set SMTP_HOST and SMTP_FROM_EMAIL.');
  }
  transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD || '' } : undefined,
  });
  return transport;
}

const appUrl = () => String(process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
const from = () => ({ name: process.env.SMTP_FROM_NAME || 'NexWeb', address: process.env.SMTP_FROM_EMAIL });
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function send({ to, subject, html, text }) {
  return getTransport().sendMail({ from: from(), to, subject, html, text });
}

export async function sendVerificationEmail({ to, name, token }) {
  const link = `${appUrl()}/verify-email?token=${encodeURIComponent(token)}`;
  const who = escape(name || 'there');
  return send({
    to, subject: 'Verify your NexWeb email',
    text: `Hello ${name || 'there'},\n\nVerify your NexWeb email: ${link}\n\nThis link expires in 24 hours and can be used once. If you did not create this account, ignore this email.`,
    html: `<div style="font:16px Arial;line-height:1.6;color:#123"><h2>Welcome to NexWeb, ${who}</h2><p>Verify your email to use the Webmaster Portal.</p><p><a href="${link}" style="background:#0f3630;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">Verify email</a></p><p>This link expires in 24 hours and can be used once.</p><p>If you did not create this account, ignore this email.</p></div>`,
  });
}

export async function sendPasswordResetEmail({ to, name, token }) {
  const link = `${appUrl()}/reset-password?token=${encodeURIComponent(token)}`;
  const who = escape(name || 'there');
  return send({
    to, subject: 'Reset your NexWeb password',
    text: `Hello ${name || 'there'},\n\nReset your NexWeb password: ${link}\n\nThis link expires in 1 hour and can be used once. If you did not request this, ignore this email.`,
    html: `<div style="font:16px Arial;line-height:1.6;color:#123"><h2>Password reset</h2><p>Hello ${who},</p><p>Use the button below to set a new password.</p><p><a href="${link}" style="background:#0f3630;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">Reset password</a></p><p>This link expires in 1 hour and can be used once. If you did not request this, ignore this email.</p></div>`,
  });
}

export async function sendPasswordChangedEmail({ to, name }) {
  return send({
    to, subject: 'Your NexWeb password changed',
    text: `Hello ${name || 'there'},\n\nYour NexWeb password was changed. If this was not you, use password recovery and contact an administrator.`,
    html: `<div style="font:16px Arial;line-height:1.6;color:#123"><h2>Password changed</h2><p>Hello ${escape(name || 'there')},</p><p>Your NexWeb password was changed. If this was not you, reset it now and contact an administrator.</p></div>`,
  });
}

export async function verifySmtp() {
  await getTransport().verify();
  return true;
}
