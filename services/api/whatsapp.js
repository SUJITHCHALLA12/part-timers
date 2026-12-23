// Official Meta WhatsApp Cloud API OTP sender.
// All configuration comes from the environment; never hardcode tokens or IDs.
function isWhatsAppConfigured() {
  return Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

async function sendWhatsAppOtp(phone, code) {
  const version = process.env.WHATSAPP_API_VERSION || "v23.0";
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const template = process.env.WHATSAPP_OTP_TEMPLATE || "part_timers_otp";
  const language = process.env.WHATSAPP_OTP_TEMPLATE_LANG || "en";
  const to = String(phone).replace(/\D/g, ""); // E.164 digits, e.g. 91XXXXXXXXXX
  const res = await fetch(
    "https://graph.facebook.com/" + version + "/" + phoneNumberId + "/messages",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + process.env.WHATSAPP_ACCESS_TOKEN,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: template,
          language: { code: language },
          components: [
            { type: "body", parameters: [{ type: "text", text: code }] },
            {
              type: "button",
              sub_type: "url",
              index: "0",
              parameters: [{ type: "text", text: code }],
            },
          ],
        },
      }),
    }
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error("WhatsApp Cloud API error " + res.status + (detail ? ": " + detail.slice(0, 300) : ""));
  }
  return res.json().catch(() => ({}));
}

module.exports = { sendWhatsAppOtp, isWhatsAppConfigured };
