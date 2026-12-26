const express = require("express")
const Order = require("../models/order")
const User = require("../models/User")
const payment = require("../services/payment")
const { sendReceipt } = require("../services/receipt")
const asyncHandler = require("../middleware/asyncHandler")

const router = express.Router()

payment.onPaid = async (orderNumber) => {
  try {
    const order = await Order.findOne({ orderNumber }).lean()
    const user = await User.findById(order.userId).lean()
    if (user) await sendReceipt(user, order)
  } catch (err) {
    console.error("Failed to send the receipt:", err.message)
  }
}

// 결제 서버가 승인과 취소 결과를 보내는 주소입니다. 로그인 대신 서명으로 확인합니다.
// 서명은 받은 글자 그대로 계산해야 하므로 JSON으로 바꾸기 전의 본문(raw)을 받습니다.
router.post("/notify", express.raw({ type: "application/json", limit: "10kb" }), asyncHandler(async (req, res) => {
  if (!payment.isEnabled() || !Buffer.isBuffer(req.body)) return res.sendStatus(404)
  const valid = payment.isValidSignature({
    timestamp: req.get("X-Timestamp"),
    signature: req.get("X-Signature"),
    body: req.body,
  })
  if (!valid) return res.sendStatus(401)

  const result = await payment.applyResult(JSON.parse(req.body))
  if (result === "amount-mismatch") {
    console.error("Payment amount does not match the order")
    return res.sendStatus(409)
  }
  // 이 쇼핑몰의 주문이 아니거나 이미 반영한 통보면 다시 보내지 않도록 200으로 답합니다.
  res.json({ result })
}))

module.exports = router
