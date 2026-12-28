const HTML_ESCAPE_MAP = Object.freeze({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
});

export function escapeHtml(value) {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value).replace(/[&<>"']/g, (char) => HTML_ESCAPE_MAP[char]);
}

export function buildActionUrl(baseUrl, token, requireHttps = false) {
  if (typeof baseUrl !== 'string' || baseUrl.trim().length === 0) {
    return null;
  }

  let parsed;
  try {
    parsed = new URL(baseUrl.trim());
  } catch {
    return null;
  }

  if (requireHttps && parsed.protocol !== 'https:') {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  parsed.searchParams.set('token', token);
  return parsed.toString();
}

function formatExpiration(expiresAt) {
  if (!expiresAt) {
    return 'soon';
  }
  const date = expiresAt instanceof Date ? expiresAt : new Date(expiresAt);
  if (Number.isNaN(date.getTime())) {
    return 'soon';
  }
  return date.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

function wrapEmailLayout({ brandName, heading, bodyHtml, buttonLabel, actionUrl, footerNote }) {
  const safeBrand = escapeHtml(brandName);
  const safeHeading = escapeHtml(heading);
  const safeButton = escapeHtml(buttonLabel);
  const safeUrl = escapeHtml(actionUrl);
  const safeFooter = escapeHtml(footerNote);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeHeading}</title>
</head>
<body style="margin:0;padding:0;background-color:#F5F7FB;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#FFFFFF;border-radius:12px;border:1px solid #E2E8F0;overflow:hidden;">
          <tr>
            <td style="background-color:#0F172A;padding:20px 28px;color:#FFFFFF;font-size:18px;font-weight:700;">
              ${safeBrand}
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <h1 style="margin:0 0 16px 0;font-size:22px;line-height:1.3;color:#0F172A;">${safeHeading}</h1>
              ${bodyHtml}
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0;">
                <tr>
                  <td style="border-radius:8px;background-color:#4F46E5;">
                    <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:14px;">
                      ${safeButton}
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 8px 0;font-size:13px;color:#475569;">If the button does not work, copy and paste this link into your browser:</p>
              <p style="margin:0 0 20px 0;font-size:12px;word-break:break-all;color:#4F46E5;">
                <a href="${safeUrl}" style="color:#4F46E5;text-decoration:underline;">${safeUrl}</a>
              </p>
              <p style="margin:0;padding-top:16px;border-top:1px solid #E2E8F0;font-size:12px;line-height:1.5;color:#64748B;">
                ${safeFooter}
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderEmailVerificationTemplate({ brandName, verificationUrl, expiresAt }) {
  const expiryText = formatExpiration(expiresAt);
  const subject = 'Verify your email address';
  const safeBrand = escapeHtml(brandName);
  const safeExpiry = escapeHtml(expiryText);

  const html = wrapEmailLayout({
    brandName,
    heading: subject,
    bodyHtml: `
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">
        Thanks for joining ${safeBrand}. Please verify your email address to activate full access to your workspace.
      </p>
      <p style="margin:0;font-size:14px;line-height:1.6;color:#334155;">
        This verification link expires on <strong>${safeExpiry}</strong>.
      </p>
    `,
    buttonLabel: 'Verify Email Address',
    actionUrl: verificationUrl,
    footerNote:
      'If you did not create an account or request this verification email, you can safely ignore this message.',
  });

  const text = [
    subject,
    '',
    `Thanks for joining ${brandName}. Please verify your email address using the link below:`,
    verificationUrl,
    '',
    `This link expires on ${expiryText}.`,
    'If you did not request this verification email, you can safely ignore this message.',
  ].join('\n');

  return { subject, html, text };
}

export function renderPasswordResetTemplate({ brandName, resetUrl, expiresAt }) {
  const expiryText = formatExpiration(expiresAt);
  const subject = 'Reset your password';
  const safeBrand = escapeHtml(brandName);
  const safeExpiry = escapeHtml(expiryText);

  const html = wrapEmailLayout({
    brandName,
    heading: subject,
    bodyHtml: `
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">
        We received a request to reset the password for your ${safeBrand} account.
      </p>
      <p style="margin:0;font-size:14px;line-height:1.6;color:#334155;">
        This reset link expires on <strong>${safeExpiry}</strong> and can only be used once.
      </p>
    `,
    buttonLabel: 'Reset Password',
    actionUrl: resetUrl,
    footerNote:
      'Security notice: If you did not request a password reset, please ignore this email or contact your administrator. Your password has not been changed.',
  });

  const text = [
    subject,
    '',
    `We received a request to reset the password for your ${brandName} account.`,
    'Use the link below to choose a new password:',
    resetUrl,
    '',
    `This link expires on ${expiryText} and can only be used once.`,
    'Security notice: If you did not request a password reset, you can safely ignore this email.',
  ].join('\n');

  return { subject, html, text };
}

export function renderOrganizationInvitationTemplate({
  brandName,
  organizationName,
  inviterName,
  roleName,
  acceptUrl,
  expiresAt,
}) {
  const expiryText = formatExpiration(expiresAt);
  const subject = 'You have been invited to join an organization';
  const safeOrg = escapeHtml(organizationName);
  const safeInviter = inviterName ? escapeHtml(inviterName) : null;
  const safeRole = roleName ? escapeHtml(roleName) : null;
  const safeExpiry = escapeHtml(expiryText);

  const introLine = safeInviter
    ? `<strong>${safeInviter}</strong> has invited you to join <strong>${safeOrg}</strong>`
    : `You have been invited to join <strong>${safeOrg}</strong>`;
  const roleSuffix = safeRole ? ` as <strong>${safeRole}</strong>.` : '.';

  const plainIntro = inviterName
    ? `${inviterName} has invited you to join ${organizationName}`
    : `You have been invited to join ${organizationName}`;
  const plainRole = roleName ? ` as ${roleName}.` : '.';

  const html = wrapEmailLayout({
    brandName,
    heading: subject,
    bodyHtml: `
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">
        ${introLine}${roleSuffix}
      </p>
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">
        Click the button below to accept the invitation. If you do not have an account yet, you will be prompted to set up your name and password.
      </p>
      <p style="margin:0;font-size:14px;line-height:1.6;color:#334155;">
        This invitation expires on <strong>${safeExpiry}</strong>.
      </p>
    `,
    buttonLabel: 'Accept Invitation',
    actionUrl: acceptUrl,
    footerNote:
      'If you were not expecting this invitation, you can safely ignore this email.',
  });

  const text = [
    subject,
    '',
    `${plainIntro}${plainRole}`,
    'Accept your invitation using the link below (new users will be asked to create a password):',
    acceptUrl,
    '',
    `This invitation expires on ${expiryText}.`,
    'If you were not expecting this invitation, you can safely ignore this email.',
  ].join('\n');

  return { subject, html, text };
}
