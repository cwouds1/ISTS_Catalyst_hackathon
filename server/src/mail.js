// Sends the OTP. With SMTP_URL set (e.g. smtps://user:app-password@smtp.gmail.com) it emails;
// otherwise it prints the code in the server console (development only).
export async function sendOtp(email, code) {
  if (!process.env.SMTP_URL) {
    console.log(`\n[DEV] Verification code for ${email}: ${code}\n`);
    return;
  }
  const { default: nodemailer } = await import("nodemailer");
  const t = nodemailer.createTransport(process.env.SMTP_URL);
  await t.sendMail({
    from: process.env.MAIL_FROM || "Task Marketplace <no-reply@localhost>",
    to: email,
    subject: "Your verification code",
    text: `Your verification code is ${code}. It expires in 10 minutes. If you didn't sign up, ignore this email.`,
  });
}
