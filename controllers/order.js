const express = require("express")
const Meal = require("../models/meal")
const Order = require("../models/order")
const mailer = require("../lib/mailer")
const { MAX_QUANTITY, getCartView, getCartCount, addToCart, setQuantity, removeFromCart } = require("../services/cart")
const { checkout } = require("../services/checkout")
const { OrderError } = require("../services/errors")
const payment = require("../services/payment")
const { sendReceipt } = require("../services/receipt")
const asyncHandler = require("../middleware/asyncHandler")
const { isLoggedIn } = require("../middleware/user")

const router = express.Router()

const showOrderError = (res, err) =>
  res.status(400).render("general/error", { title: "We could not process your request", message: err.message })

router.get("/details/:id", asyncHandler(async (req, res, next) => {
  const meal = await Meal.findById(req.params.id).lean()
  if (!meal) return next()
  const related = await Meal.find({ category: meal.category, _id: { $ne: meal._id } }).limit(3).lean()
  res.render("mealkit/details", {
    title: meal.name,
    meal,
    related,
    ingredients: meal.included.split(",").map((name) => name.trim()).filter(Boolean),
    maxQuantity: MAX_QUANTITY,
  })
}))

router.get("/cart", isLoggedIn, asyncHandler(async (req, res) => {
  payment.wakeUp()
  res.render("mealkit/cart", {
    title: "Cart",
    paymentEnabled: payment.isEnabled(),
    maxQuantity: MAX_QUANTITY,
    ...(await getCartView(req.session.user._id)),
  })
}))

router.put("/cart", isLoggedIn, asyncHandler(async (req, res) => {
  // 메뉴 화면은 페이지를 옮기지 않고 담기 때문에 JSON으로 요청합니다.
  const wantsJson = req.accepts(["html", "json"]) === "json"
  const userId = req.session.user._id
  try {
    await addToCart(userId, req.body.mealId, req.body.quantity)
    if (wantsJson) return res.json({ cartCount: await getCartCount(userId) })
    res.redirect("/order/cart")
  } catch (err) {
    if (!(err instanceof OrderError)) throw err
    if (wantsJson) return res.status(400).json({ message: err.message })
    showOrderError(res, err)
  }
}))

router.put("/cart/meal/:id", isLoggedIn, asyncHandler(async (req, res) => {
  try {
    await setQuantity(req.session.user._id, req.params.id, req.body.quantity)
    res.redirect("/order/cart")
  } catch (err) {
    if (!(err instanceof OrderError)) throw err
    showOrderError(res, err)
  }
}))

router.delete("/cart/meal/:id", isLoggedIn, asyncHandler(async (req, res) => {
  await removeFromCart(req.session.user._id, req.params.id)
  res.redirect("/order/cart")
}))

router.post("/cart/checkout", isLoggedIn, asyncHandler(async (req, res) => {
  let order
  try {
    order = await checkout(req.session.user._id)
  } catch (err) {
    if (!(err instanceof OrderError)) throw err
    return showOrderError(res, err)
  }

  // 주문은 이미 저장됐습니다. 메일은 기다리지 않고 보내며, 실패해도 주문 결과에 영향이 없습니다.
  // 결제 기능을 켰으면 영수증은 결제가 끝난 뒤에 보냅니다. (controllers/payment.js)
  if (order.payment) await payment.pay(order, req.body.card)
  else sendReceipt(req.session.user, order.toObject())
  res.redirect(`/order/complete/${order.orderNumber}`)
}))

router.get("/complete/:orderNumber", isLoggedIn, asyncHandler(async (req, res, next) => {
  // userId까지 함께 찾아 다른 회원의 주문은 볼 수 없습니다.
  const order = await Order.findOne({
    orderNumber: req.params.orderNumber,
    userId: req.session.user._id,
  }).lean()
  if (!order) return next()
  res.render("mealkit/confirm", {
    title: "Your order",
    order,
    payment: payment.describe(order),
    refundFailed: req.query.refund === "failed",
    mailEnabled: mailer.isEnabled(),
  })
}))

// 결제가 거절됐거나 결과를 받지 못한 주문을 다시 결제합니다.
router.post("/complete/:orderNumber/pay", isLoggedIn, asyncHandler(async (req, res, next) => {
  const order = await Order.findOne({ orderNumber: req.params.orderNumber, userId: req.session.user._id }).lean()
  if (!order) return next()
  if (payment.describe(order)?.canPay) await payment.pay(order, req.body.card)
  res.redirect(`/order/complete/${order.orderNumber}`)
}))

// 주문을 취소하고 남은 금액을 모두 환불합니다. 본인 주문만 할 수 있습니다.
router.post("/complete/:orderNumber/refund", isLoggedIn, asyncHandler(async (req, res, next) => {
  const order = await Order.findOne({ orderNumber: req.params.orderNumber, userId: req.session.user._id }).lean()
  if (!order) return next()
  const failed = payment.describe(order)?.canRefund && !(await payment.refund(order))
  res.redirect(`/order/complete/${order.orderNumber}${failed ? "?refund=failed" : ""}`)
}))

module.exports = router
