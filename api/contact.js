const { createHash } = require("node:crypto");
  const { authorizedParties } = require("./_clerk");
  const text = value => typeof value === "string" ? value.trim() : "";
  const hasControl = value => /[\x00-\x1f\x7f]/.test(value);
  const validEmail = value => !hasControl(value) && /^[^\s@<>,]+@[^\s@<>,]+\.[^\s@<>,]+$/.test(value);
  // Resend documents these addresses for simulated deliveries. Treat unknown
  // environments as non-production; a shared config must never email a real
  // support inbox from verification or report sandbox-only delivery as live.
  const isResendTestDomain = value => /@resend\.dev$/i.test(value);
  const isResendTestRecipient = value => /^(?:(?:delivered|bounced|complained)(?:\+[a-z0-9._-]+)?|suppressed)@resend\.dev$/i.test(value);
  function contactConfigured() {
    const sender = text(process.env.SUPPORT_EMAIL_FROM);
    const recipient = text(process.env.SUPPORT_EMAIL_TO);
    const key = text(process.env.RESEND_API_KEY);
    const production = process.env.VERCEL_ENV === "production";
    const senderEmail = sender.includes("<") ? /^.*<([^<>]+)>$/.exec(sender)?.[1] : sender;
    return Boolean(key && !/\s/.test(key) && !hasControl(key) && validEmail(recipient)
      && (production ? !isResendTestDomain(recipient) : isResendTestRecipient(recipient))
      && !hasControl(sender) && senderEmail && validEmail(senderEmail));
  }
  function escapeHtml(value) {
    return value.replace(/[&<>"']/g, character => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[character]);
  }
  module.exports = async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");
    // Availability never exposes the private sender, recipient or credential.
    if (req.method === "GET") return res.status(200).json({ available: contactConfigured() });
    if (req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return res.status(405).json({ error: "Método no permitido." });
    }
    const headers = req.headers || {};
    if (!authorizedParties().includes(headers.origin) || headers["sec-fetch-site"] === "cross-site") {
      return res.status(403).json({ error: "Abre el formulario de ayuda de MomentumVelo para enviar tu consulta." });
    }
    if (String(headers["content-type"] || "").split(";")[0].trim().toLowerCase() !== "application/json") {
      return res.status(415).json({ error: "Envía la consulta desde el formulario de ayuda." });
    }
    const body = req.body || {};
    if (text(body.website)) return res.status(200).json({ received: false, ignored: true });
    const name=text(body.name), email=text(body.email).toLowerCase(), topic=text(body.topic), message=text(body.message);
    if (name.length<2 || name.length>80 || !validEmail(email) || email.length>180 || topic.length>80
        || hasControl(name) || hasControl(topic) || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(message)
        || message.length<10 || message.length>3000 || body.acceptedPrivacy!==true) {
      return res.status(400).json({ error: "Revisa tu nombre, correo, consulta y la aceptación de privacidad." });
    }
    if (!contactConfigured()) return res.status(503).json({
      available:false, error:"El envío de consultas todavía no está disponible. Conserva tu texto como borrador."
    });
    const html = `<h2>Nueva consulta de MomentumVelo</h2>
      <p><strong>Nombre:</strong> ${escapeHtml(name)}</p>
      <p><strong>Correo:</strong> ${escapeHtml(email)}</p>
      <p><strong>Tema:</strong> ${escapeHtml(topic || "General")}</p>
      <p><strong>Mensaje:</strong></p><p>${escapeHtml(message).replace(/\n/g,"<br>")}</p>`;
    const emailBody=JSON.stringify({
      from:text(process.env.SUPPORT_EMAIL_FROM),to:[text(process.env.SUPPORT_EMAIL_TO)],reply_to:email,
      subject:`[MomentumVelo] ${topic || "Consulta de ayuda"}`,html
    });
    const idempotencyKey=`support-${createHash("sha256").update(emailBody).digest("hex")}`;
    let providerStatus=null;
    try {
      const response=await fetch("https://api.resend.com/emails",{
        method:"POST",headers:{Authorization:`Bearer ${text(process.env.RESEND_API_KEY)}`,"Content-Type":"application/json","Idempotency-Key":idempotencyKey},
        body:emailBody,signal:AbortSignal.timeout(10000)
      });
      providerStatus=response.status;
      const data=await response.json();
      if (!response.ok || typeof data?.id!=="string" || !/^[A-Za-z0-9_-]{8,128}$/.test(data.id)) throw new Error("provider_not_confirmed");
      return res.status(200).json({received:true,status:"accepted",id:data.id});
    } catch (_) {
      console.warn("support_email_not_confirmed",{status:Number.isInteger(providerStatus)?providerStatus:null});
      return res.status(502).json({error:"El envío no se ha confirmado. Conservamos el texto en el formulario. Puedes guardar un borrador o reintentar la misma consulta."});
    }
  };
