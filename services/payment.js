const crypto = require("crypto")
const Order = require("../models/order")

// 결제는 직접 만든 결제 서버(https://github.com/ekong8/payment-settlement-server)에 맡깁니다.
// 환경 변수 세 개가 모두 있을 때만 켜지고, 없으면 결제 없이 주문만 저장합니다.
const TIMEOUT_MS = 8000
const RETRY_DELAYS_MS = [3000, 5000, 10000, 20000, 30000, 60000]
const MAX_CLOCK_GAP_SECONDS = 300
const CARDS = ["SUCCESS", "LIMIT_EXCEEDED"]

const isEnabled = () =>
  Boolean(process.env.PAYMENT_API_URL && process.env.PAYMENT_API_KEY && process.env.PAYMENT_NOTIFY_SECRET)

// 결제 서버는 원화만 받으므로 정해 둔 환율로 바꿉니다.
const toKrw = (usd) => Math.round(usd * Number(process.env.KRW_PER_USD || 1400))

const newPayment = (totalPrice) => (isEnabled() ? { status: "PENDING", amount: toKrw(totalPrice) } : undefined)

async function callApi(path, body) {
  const response = await fetch(new URL(path, process.env.PAYMENT_API_URL), {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", "X-API-KEY": process.env.PAYMENT_API_KEY },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (response.status >= 500) throw new Error(`Payment API responded with ${response.status}`)
  return { response, result: await response.json() }
}

/**
 * 결제를 요청합니다. 주문번호로 요청하므로 여러 번 보내도 한 번만 결제됩니다.
 * 응답이 없으면 실패로 단정하지 않고 PENDING으로 둔 채 뒤에서 다시 요청합니다.
 */
async function pay(order, card = "SUCCESS", attempt = 0) {
  try {
    const { response, result } = await callApi("/v1/payments", {
      orderNo: order.orderNumber,
      productName: productName(order).slice(0, 100),
      amount: order.payment.amount,
      card: CARDS.includes(card) ? card : "SUCCESS",
    })

    if (response.status === 402) return markDeclined(order.orderNumber, result.declineReason)
    if (!response.ok) {
      console.error("Payment request rejected:", response.status, result.code)
      return markDeclined(order.orderNumber, "결제 요청이 거절되었습니다.")
    }
    return await applyResult(result)
  } catch (err) {
    console.error(`Payment attempt ${attempt + 1} failed:`, err.message)
    retryLater(order.orderNumber, card, attempt)
  }
}

function retryLater(orderNumber, card, attempt) {
  if (attempt >= RETRY_DELAYS_MS.length) return
  setTimeout(async () => {
    try {
      // 그사이 결제통보를 받아 끝났으면 다시 요청하지 않습니다.
      const order = await Order.findOne({ orderNumber, "payment.status": "PENDING" }).lean()
      if (order) await pay(order, card, attempt + 1)
    } catch (err) {
      console.error("Payment retry failed:", err.message)
    }
  }, module.exports.retryDelays[attempt]).unref()
}

function productName({ details }) {
  return details.length === 1 ? details[0].name : `${details[0].name} 외 ${details.length - 1}건`
}

/**
 * 아직 환불하지 않은 금액을 모두 환불합니다.
 * 취소 번호를 주문번호와 이미 환불한 금액으로 만들어, 여러 번 눌러도 한 번만 환불됩니다.
 *
 * @returns {Promise<boolean>} 환불됐으면 true
 */
async function refund({ orderNumber, payment }) {
  const path = `/v1/payments/${payment.tid}`
  try {
    const { response, result } = await callApi(`${path}/cancels`, {
      cancelId: `REFUND-${orderNumber}-${payment.canceledAmount}`,
      amount: payment.amount - payment.canceledAmount,
      reason: "고객 주문 취소",
    })
    if (response.ok) {
      await applyResult(result)
      return true
    }
    console.error("Refund request rejected:", response.status, result.code)
    // 관리자가 먼저 환불했을 수 있으므로 결제 서버의 최신 상태를 가져와 맞춥니다.
    const latest = await callApi(path)
    if (latest.response.ok) await applyResult(latest.result)
    return latest.result.status === "CANCELED"
  } catch (err) {
    console.error("Refund failed:", err.message)
    return false
  }
}

const markDeclined = (orderNumber, reason) =>
  Order.updateOne(
    { orderNumber, "payment.status": { $in: ["PENDING", "FAILED"] } },
    { $set: { "payment.status": "FAILED", "payment.reason": reason } }
  )

/**
 * 승인 응답이나 결제통보를 주문에 반영합니다. 같은 내용이 여러 번 와도 결과가 같습니다.
 * 취소 금액은 늘어나기만 하므로, 늦게 도착한 예전 통보가 최신 상태를 덮어쓰지 못합니다.
 *
 * @returns {"applied" | "stale" | "unknown-order" | "amount-mismatch"}
 */
async function applyResult({ orderNo, tid, status, amount, canceledAmount }) {
  const current = await Order.findOne({ orderNumber: orderNo }).lean()
  if (!current?.payment) return "unknown-order"
  if (current.payment.amount !== amount) return "amount-mismatch"

  const before = await Order.findOneAndUpdate(
    { orderNumber: orderNo, "payment.canceledAmount": { $lte: canceledAmount } },
    {
      $set: {
        "payment.status": status === "APPROVED" ? "PAID" : status,
        "payment.tid": tid,
        "payment.canceledAmount": canceledAmount,
        ...(canceledAmount > current.payment.canceledAmount && { "payment.refundedAt": new Date() }),
      },
      $unset: { "payment.reason": 1 },
    },
    { returnDocument: "before" }
  )
  if (!before) return "stale"
  // 결제 전이던 주문이 처음 결제됐을 때만 알려, 영수증을 한 번만 보냅니다.
  if (["PENDING", "FAILED"].includes(before.payment.status) && status === "APPROVED") {
    module.exports.onPaid(orderNo)
  }
  return "applied"
}

/** 결제 서버가 보낸 통보가 맞는지 서명으로 확인합니다. */
function isValidSignature({ timestamp, signature, body }) {
  if (!/^\d+$/.test(timestamp ?? "") || !/^[0-9a-f]{64}$/.test(signature ?? "")) return false
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > MAX_CLOCK_GAP_SECONDS) return false
  const expected = crypto.createHmac("sha256", process.env.PAYMENT_NOTIFY_SECRET).update(`${timestamp}.`).update(body).digest()
  return crypto.timingSafeEqual(expected, Buffer.from(signature, "hex"))
}

// 무료 서버는 쉬고 있으면 깨어나는 데 시간이 걸려, 장바구니를 열 때 미리 깨워 둡니다.
function wakeUp() {
  if (isEnabled()) fetch(process.env.PAYMENT_API_URL, { signal: AbortSignal.timeout(60000) }).catch(() => {})
}

const LABELS = {
  PENDING: "Confirming payment",
  PAID: "Paid",
  FAILED: "Payment failed",
  PARTIAL_CANCELED: "Partly refunded",
  CANCELED: "Refunded",
}

/** 화면에 보여 줄 결제 정보. 결제 기능이 없을 때 만든 주문이면 null입니다. */
function describe({ payment }) {
  if (!payment) return null
  const krw = (value) => `₩${value.toLocaleString("en-US")}`
  return {
    label: LABELS[payment.status],
    amount: krw(payment.amount),
    refunded: payment.canceledAmount > 0 && krw(payment.canceledAmount),
    refundedAt: payment.refundedAt,
    refundable: krw(payment.amount - payment.canceledAmount),
    tid: payment.tid,
    pending: payment.status === "PENDING",
    failed: payment.status === "FAILED",
    canceled: payment.status === "CANCELED",
    canPay: isEnabled() && ["PENDING", "FAILED"].includes(payment.status),
    canRefund: isEnabled() && ["PAID", "PARTIAL_CANCELED"].includes(payment.status),
  }
}

module.exports = {
  isEnabled, newPayment, pay, refund, applyResult, isValidSignature, wakeUp, describe,
  retryDelays: RETRY_DELAYS_MS,
  onPaid: () => {},
}
