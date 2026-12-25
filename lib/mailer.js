// 메일은 Resend의 HTTP API로 보냅니다.
// Render 무료 서버는 SMTP 포트(25, 465, 587)를 막기 때문에 SMTP를 쓰지 않습니다.
// RESEND_API_KEY가 없으면 메일을 건너뛰므로 메일 설정 없이도 사이트가 동작합니다.
async function send({ to, subject, html }) {
  const { RESEND_API_KEY, MAIL_FROM = "onboarding@resend.dev" } = process.env
  if (!RESEND_API_KEY) return { skipped: true }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: MAIL_FROM, to, subject, html }),
    signal: AbortSignal.timeout(5000),
  })
  if (!response.ok) throw new Error(`Mail API responded with ${response.status}`)
  return { skipped: false }
}

// 메일 실패가 가입이나 주문을 실패로 만들면 안 되므로 오류는 기록만 합니다.
async function sendQuietly(message) {
  try {
    await module.exports.send(message)
  } catch (err) {
    console.error("Failed to send mail:", err.message)
  }
}

module.exports = { send, sendQuietly }
