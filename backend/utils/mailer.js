const getBrevoConfig = () => {
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  const senderEmail = (
    process.env.BREVO_SENDER_EMAIL ||
    process.env.EMAIL_USER ||
    ''
  ).trim();
  const senderName = (process.env.BREVO_SENDER_NAME || 'Unity Mobile').trim();
  return { apiKey, senderEmail, senderName };
};

const isMailerConfigured = () => {
  const { apiKey, senderEmail } = getBrevoConfig();
  return Boolean(apiKey && senderEmail);
};

const sendOtpEmail = async ({ to, otp, purpose = 'Password Reset', username = 'admin' }) => {
  const { apiKey, senderEmail, senderName } = getBrevoConfig();
  if (!apiKey || !senderEmail) {
    const err = new Error('Email OTP service is not configured. Set BREVO_API_KEY and BREVO_SENDER_EMAIL.');
    err.statusCode = 503;
    throw err;
  }

  const subject = `Unity Mobile — ${purpose} Verification Code`;
  const textContent = [
    `Hello ${username},`,
    '',
    `Your Unity Mobile verification code for ${purpose} is: ${otp}`,
    '',
    'This code expires in 10 minutes. Do not share it with anyone.',
    'If you did not request this, you can safely ignore this email.',
  ].join('\n');

  const htmlContent = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
      <div style="margin-bottom: 16px;">
        <h2 style="margin: 0; font-size: 18px; color: #090d16;">Unity Mobile</h2>
        <p style="margin: 4px 0 0; font-size: 13px; color: #64748b;">${purpose} Verification</p>
      </div>
      <p style="font-size: 14px; color: #334155; line-height: 1.5;">
        Hello <strong>${username}</strong>, use the 6-digit verification code below to complete your ${purpose.toLowerCase()}:
      </p>
      <div style="margin: 20px 0; padding: 14px 20px; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 10px; text-align: center; font-size: 28px; font-weight: 800; letter-spacing: 6px; color: #090d16;">
        ${otp}
      </div>
      <p style="font-size: 12.5px; color: #64748b; margin-bottom: 0;">
        This code expires in <strong>10 minutes</strong>. Never share this code with anyone.
      </p>
    </div>
  `;

  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'api-key': apiKey,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      sender: { name: senderName, email: senderEmail },
      to: [{ email: to }],
      subject,
      textContent,
      htmlContent,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    const err = new Error(`Brevo email delivery failed (${response.status}): ${errText || response.statusText}`);
    err.statusCode = 502;
    throw err;
  }
};

module.exports = {
  isMailerConfigured,
  sendOtpEmail,
};
