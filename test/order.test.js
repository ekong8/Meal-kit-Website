const { test, before, after } = require("node:test")
const assert = require("node:assert/strict")
const { start, stop, createClient, createMember } = require("./helpers")
const Meal = require("../models/meal")
const Order = require("../models/order")
const User = require("../models/User")
const mailer = require("../lib/mailer")
const { checkout } = require("../services/checkout")
const { getCartView } = require("../services/cart")
const { seed } = require("../scripts/seed")

let stew, pancake
before(async () => {
  await start()
  stew = await Meal.findOne({ name: "Squid mixed stew" }) // $15.95
  pancake = await Meal.findOne({ name: "Seafood scallion pancake" }) // $11.49
})
after(stop)

const addToCart = (request, meal, quantity, extra = {}) =>
  request("POST", "/order/cart?_method=PUT", { mealId: String(meal._id), quantity, ...extra })
const ordersOf = async (username) => Order.find({ userId: (await User.findOne({ username }))._id })

test("상품을 담아 주문하면 합계가 맞고 장바구니가 비워진다", async () => {
  const { request, username } = await createMember()
  await addToCart(request, stew, "2")
  await addToCart(request, pancake, "1")

  const response = await request("POST", "/order/cart/checkout")
  assert.equal(response.status, 302)

  const [order] = await ordersOf(username)
  assert.equal(order.totalPrice, 43.39)
  assert.match(order.orderNumber, /^KF-\d{8}-[0-9A-F]{8}$/)
  assert.match((await request("GET", response.location)).body, /43\.39/)
  assert.match((await request("GET", "/order/cart")).body, /Your cart is empty/)
})

test("화면에서 가격을 바꿔 보내도 DB의 가격으로 계산한다", async () => {
  const { request, username } = await createMember()
  await addToCart(request, stew, "1", { price: "0.01", totalPrice: "0.01" })
  await request("POST", "/order/cart/checkout", { totalPrice: "0.01" })
  assert.equal((await ordersOf(username))[0].totalPrice, 15.95)
})

test("음수, 0, 소수, 문자가 섞인 수량은 거절한다", async () => {
  const { request, username } = await createMember()
  for (const quantity of ["-3", "0", "1.5", "2abc", "", "21"]) {
    assert.equal((await addToCart(request, stew, quantity)).status, 400, `quantity=${quantity}`)
  }
  assert.equal((await request("POST", "/order/cart/checkout")).status, 400)
  assert.equal((await ordersOf(username)).length, 0)
})

test("같은 상품을 나눠 담아도 최대 수량을 넘을 수 없다", async () => {
  const { request } = await createMember()
  assert.equal((await addToCart(request, stew, "15")).status, 302)
  assert.equal((await addToCart(request, stew, "6")).status, 400)
  assert.equal((await addToCart(request, stew, "5")).status, 302)
})

test("빈 장바구니로는 주문할 수 없다", async () => {
  const { request, username } = await createMember()
  assert.equal((await request("POST", "/order/cart/checkout")).status, 400)
  assert.equal((await ordersOf(username)).length, 0)
})

test("주문 버튼을 동시에 다섯 번 눌러도 주문은 한 건이다", async () => {
  const { request, username } = await createMember()
  await addToCart(request, stew, "1")
  const responses = await Promise.all(Array.from({ length: 5 }, () => request("POST", "/order/cart/checkout")))
  assert.equal(responses.filter((r) => r.status === 302).length, 1)
  assert.equal((await ordersOf(username)).length, 1)
})

test("메일 발송이 실패해도 주문은 성공한다", async (t) => {
  t.mock.method(console, "error", () => {})
  const send = t.mock.method(mailer, "send", async () => {
    throw new Error("mail server down")
  })
  const { request, username } = await createMember()
  await addToCart(request, stew, "1")
  assert.equal((await request("POST", "/order/cart/checkout")).status, 302)
  assert.equal((await ordersOf(username)).length, 1)
  await new Promise((resolve) => setTimeout(resolve, 200))
  assert.equal(send.mock.callCount(), 2) // 가입 메일 + 영수증 메일
})

test("주문 저장에 실패하면 장바구니를 되돌린다", async (t) => {
  const { request, username } = await createMember()
  await addToCart(request, stew, "2")
  const { _id } = await User.findOne({ username })

  t.mock.method(Order, "create", async () => {
    throw new Error("db error")
  })
  await assert.rejects(checkout(_id), /db error/)
  const cart = await getCartView(_id)
  assert.equal(cart.items[0].quantity, 2)
})

test("상품 가격이 바뀌어도 지난 주문 금액은 그대로다", async () => {
  const { request, username } = await createMember()
  const meal = await Meal.create({ ...pancake.toObject(), _id: undefined, name: "Price test", price: 10 })
  await addToCart(request, meal, "1")
  await request("POST", "/order/cart/checkout")
  await Meal.updateOne({ _id: meal._id }, { price: 99 })
  assert.equal((await ordersOf(username))[0].details[0].price, 10)
})

test("다른 회원의 주문은 볼 수 없다", async () => {
  const owner = await createMember()
  await addToCart(owner.request, stew, "1")
  const { location } = await owner.request("POST", "/order/cart/checkout")
  const stranger = await createMember()
  assert.equal((await stranger.request("GET", location)).status, 404)
})

test("로그인하지 않으면 주문 기능을 쓸 수 없다", async () => {
  const guest = createClient()
  assert.equal((await guest("POST", "/order/cart/checkout")).location, "/user/login")
})

test("화면을 옮기지 않고 담으면 JSON으로 장바구니 수량을 돌려준다", async () => {
  const { request } = await createMember()
  const json = { accept: "application/json" }
  const form = { mealId: String(stew._id), quantity: "3" }

  const added = await request("POST", "/order/cart?_method=PUT", form, json)
  assert.equal(added.status, 200)
  assert.deepEqual(JSON.parse(added.body), { cartCount: 3 })

  const rejected = await request("POST", "/order/cart?_method=PUT", { ...form, quantity: "-1" }, json)
  assert.equal(rejected.status, 400)
  assert.match(JSON.parse(rejected.body).message, /whole number/)
  assert.match((await request("GET", "/menu")).body, /data-cart-count>3</)
})

test("장바구니에서 수량을 바꿀 수 있고, 잘못된 수량은 거절한다", async () => {
  const { request } = await createMember()
  await addToCart(request, stew, "1")
  const url = `/order/cart/meal/${stew._id}?_method=PUT`

  assert.equal((await request("POST", url, { quantity: "4" })).status, 302)
  assert.match((await request("GET", "/order/cart")).body, /63\.80/)
  assert.equal((await request("POST", url, { quantity: "-4" })).status, 400)
  assert.match((await request("GET", "/order/cart")).body, /63\.80/)
})

test("가입하면 환영 화면으로 가고, 로그인하면 대시보드로 간다", async () => {
  const { request, username } = await createMember()
  assert.match((await request("GET", "/user/welcome")).body, /Welcome, Test/)
  assert.match((await request("GET", "/user/dashboard/user")).body, /Welcome, Test Member/)
  await request("POST", "/user/logout")
  assert.equal((await request("GET", "/order/cart")).location, "/user/login")
  assert.equal((await request("POST", "/user/login", { username, password: "password123" })).location, "/user/dashboard")
})

test("메뉴는 카테고리별로 묶이고, 카테고리가 없어진 상품도 보인다", async () => {
  await Meal.updateOne({ name: "Cold Soba noodles" }, { category: "deleted-category" })
  const { body } = await createClient()("GET", "/menu")
  assert.match(body, /<h2>Classic<\/h2>[\s\S]*<h2>Easy prep<\/h2>[\s\S]*<h2>Other<\/h2>[\s\S]*Cold Soba noodles/)
  assert.match(body, /Shrimp, Squid, Scallion/) // 카드에 재료 표시
  await Meal.updateOne({ name: "Cold Soba noodles" }, { category: "easy-prep" })
})

test("베스트셀러로 지정한 상품은 몇 개든 메인에 모두 나온다", async () => {
  await Meal.updateMany({}, { topmenu: true })
  const { body } = await createClient()("GET", "/")
  assert.equal(body.match(/class="tile photo"/g).length, await Meal.countDocuments())
})

test("영수증 메일에 상품 사진, 가격, 수량, 합계가 들어간다", async (t) => {
  const sent = []
  t.mock.method(mailer, "send", async (message) => void sent.push(message))
  const { request } = await createMember()
  await addToCart(request, stew, "2")
  await request("POST", "/order/cart/checkout")
  await new Promise((resolve) => setTimeout(resolve, 200))
  assert.match(sent[0].html, /Hello, Test Member/)
  assert.match(sent[1].html, /<img src="https:\/\/images[\s\S]*Quantity: 2[\s\S]*31\.90/)
})

test("이전 버전의 예시 상품은 새 사진으로 바뀌고, 직접 올린 사진은 유지된다", async () => {
  await Meal.collection.updateOne({ name: "Bibimbap" }, { $set: { pic: "/img/meals/bibimbap.jpg" }, $unset: { spice: "" } })
  await Meal.updateOne({ name: "Cold Soba noodles" }, { pic: "/img/meals/cold-soba.svg" })
  await Meal.updateOne({ name: "Army base stew" }, { pic: "/uploads/mine.jpg" })
  await seed()
  const bibimbap = await Meal.findOne({ name: "Bibimbap" })
  assert.match(bibimbap.pic, /^https:\/\/images\.unsplash\.com\//)
  assert.match((await Meal.findOne({ name: "Cold Soba noodles" })).pic, /^https:\/\/images\.unsplash\.com\//)
  assert.equal(bibimbap.spice, 2)
  assert.equal((await Meal.findOne({ name: "Army base stew" })).pic, "/uploads/mine.jpg")
})
