const { test, before, after, beforeEach } = require("node:test")
const assert = require("node:assert/strict")
const crypto = require("crypto")
const { createServer } = require("http")
const { start, stop, createMember, url } = require("./helpers")
const Meal = require("../models/meal")
const Order = require("../models/order")
const mailer = require("../lib/mailer")
const payment = require("../services/payment")

const SECRET = "notify-secret"
let stew
let bank // 결제 서버 흉내
let requests
let answer

before(async () => {
  bank = createServer((req, res) => {
    let body = ""
    req.on("data", (chunk) => (body += chunk))
    req.on("end", () => {
      if (req.method === "GET") return res.end()
      const request = JSON.parse(body)
      requests.push({ ...request, apiKey: req.headers["x-api-key"] })
      const { http, ...result } = answer(request)
      res.writeHead(http, { "content-type": "application/json" }).end(JSON.stringify(result))
    })
  })
  await new Promise((resolve) => bank.listen(0, "127.0.0.1", resolve))
  Object.assign(process.env, {
    PAYMENT_API_URL: `http://127.0.0.1:${bank.address().port}`,
    PAYMENT_API_KEY: "test-key",
    PAYMENT_NOTIFY_SECRET: SECRET,
    KRW_PER_USD: "1400",
  })
  await start()
  stew = await Meal.findOne({ name: "Squid mixed stew" }) // $15.95 = 22,330원
})
after(async () => {
  bank.close()
  bank.closeAllConnections()
  await stop()
})

const approve = ({ orderNo, amount }) => ({ http: 200, ...result(orderNo, amount) })
const result = (orderNo, amount, extra) => ({ orderNo, tid: "T1", status: "APPROVED", amount, canceledAmount: 0, ...extra })
beforeEach(() => {
  requests = []
  answer = approve
  payment.retryDelays.fill(50)
})

async function order(card) {
  const { request } = await createMember()
  await request("POST", "/order/cart?_method=PUT", { mealId: String(stew._id), quantity: "1" })
  const { location } = await request("POST", "/order/cart/checkout", card && { card })
  return { request, location, orderNumber: location.split("/").pop() }
}
const paymentOf = async (orderNumber) => (await Order.findOne({ orderNumber }).lean()).payment

async function notify(content, { secret = SECRET, timestamp = Math.floor(Date.now() / 1000), sentBody } = {}) {
  const body = JSON.stringify(content)
  const signature = crypto.createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")
  return fetch(url("/payment/notify"), {
    method: "POST",
    headers: { "content-type": "application/json", "x-timestamp": String(timestamp), "x-signature": signature },
    body: sentBody ?? body,
  })
}

async function waitFor(check) {
  for (let i = 0; i < 60; i++) {
    if (await check()) return
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  assert.fail("기다리던 상태가 되지 않았습니다.")
}

test("주문하면 서버가 계산한 금액으로 결제하고, 결제 완료로 보인다", async () => {
  const { request, location, orderNumber } = await order()
  assert.deepEqual(requests, [
    { orderNo: orderNumber, productName: "Squid mixed stew", amount: 22330, card: "SUCCESS", apiKey: "test-key" },
  ])
  assert.equal((await paymentOf(orderNumber)).status, "PAID")
  assert.match((await request("GET", location)).body, /<dd>Paid<\/dd>[\s\S]*₩22,330/)
  assert.match((await request("GET", "/user/dashboard/user")).body, /<strong>Paid<\/strong>/)
})

test("카드가 거절되면 주문은 남고, 다른 카드로 다시 결제할 수 있다", async () => {
  answer = () => ({ http: 402, declineReason: "카드 한도를 초과했습니다." })
  const { request, location, orderNumber } = await order("LIMIT_EXCEEDED")
  assert.equal(requests[0].card, "LIMIT_EXCEEDED")
  assert.match((await request("GET", location)).body, /Payment failed[\s\S]*Try the payment again/)

  answer = approve
  assert.equal((await request("POST", `${location}/pay`, { card: "SUCCESS" })).location, location)
  assert.equal((await paymentOf(orderNumber)).status, "PAID")
  await request("POST", `${location}/pay`)
  assert.equal(requests.length, 2) // 이미 결제된 주문은 다시 요청하지 않습니다.
})

test("결제 서버가 응답하지 않으면 실패로 단정하지 않고 같은 주문번호로 다시 요청한다", async (t) => {
  t.mock.method(console, "error", () => {})
  answer = (request) => (requests.length < 3 ? { http: 503 } : approve(request))
  const { request, location, orderNumber } = await order()
  assert.match((await request("GET", location)).body, /Confirming payment/)
  await waitFor(async () => (await paymentOf(orderNumber)).status === "PAID")
  assert.deepEqual(new Set(requests.map((r) => r.orderNo)), new Set([orderNumber]))
})

test("응답을 못 받았어도 결제통보가 오면 결제 완료가 된다", async (t) => {
  t.mock.method(console, "error", () => {})
  payment.retryDelays.fill(60000)
  answer = () => ({ http: 503 })
  const { orderNumber } = await order()
  assert.equal((await notify(result(orderNumber, 22330))).status, 200)
  assert.equal((await paymentOf(orderNumber)).status, "PAID")
})

test("취소 통보가 환불로 반영되고, 늦게 온 승인 통보가 덮어쓰지 않는다", async () => {
  const { request, location, orderNumber } = await order()
  await notify(result(orderNumber, 22330, { status: "PARTIAL_CANCELED", canceledAmount: 5000 }))
  assert.match((await request("GET", location)).body, /Partly refunded[\s\S]*₩5,000/)
  await notify(result(orderNumber, 22330, { status: "CANCELED", canceledAmount: 22330 }))

  const late = await notify(result(orderNumber, 22330))
  assert.deepEqual(await late.json(), { result: "stale" })
  assert.equal((await paymentOf(orderNumber)).status, "CANCELED")
})

test("서명이 틀리거나, 내용이 바뀌었거나, 오래된 통보는 거절한다", async (t) => {
  t.mock.method(console, "error", () => {})
  payment.retryDelays.fill(60000)
  answer = () => ({ http: 503 })
  const { orderNumber } = await order()
  const content = result(orderNumber, 22330)
  const old = Math.floor(Date.now() / 1000) - 600

  assert.equal((await notify(content, { secret: "wrong" })).status, 401)
  assert.equal((await notify(content, { sentBody: JSON.stringify({ ...content, amount: 1 }) })).status, 401)
  assert.equal((await notify(content, { timestamp: old })).status, 401)
  assert.equal((await notify({ ...content, amount: 100 })).status, 409) // 서명은 맞지만 주문 금액과 다름
  assert.equal((await paymentOf(orderNumber)).status, "PENDING")
})

test("모르는 주문의 통보는 200으로 답해 다시 보내지 않게 한다", async () => {
  const response = await notify(result("WEB-123", 15000))
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { result: "unknown-order" })
})

test("영수증은 결제가 끝난 뒤 한 번만 보낸다", async (t) => {
  const subjects = []
  t.mock.method(mailer, "send", async ({ subject }) => void subjects.push(subject))
  answer = () => ({ http: 402, declineReason: "한도 초과" })
  const { request, location, orderNumber } = await order()
  const receipts = () => subjects.filter((subject) => /Receipt/.test(subject)).length
  assert.equal(receipts(), 0)

  answer = approve
  await request("POST", `${location}/pay`)
  await notify(result(orderNumber, 22330))
  await waitFor(() => receipts() > 0)
  await new Promise((resolve) => setTimeout(resolve, 200))
  assert.equal(receipts(), 1)
})

test("다른 회원의 주문은 결제할 수 없다", async () => {
  answer = () => ({ http: 402, declineReason: "한도 초과" })
  const { location } = await order()
  const { request } = await createMember()
  assert.equal((await request("POST", `${location}/pay`)).status, 404)
})
