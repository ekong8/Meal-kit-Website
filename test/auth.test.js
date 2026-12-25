const { test, before, after } = require("node:test")
const assert = require("node:assert/strict")
const { start, stop, createClient, createMember } = require("./helpers")
const User = require("../models/User")
const Category = require("../models/mealCategory")
const Meal = require("../models/meal")

before(start)
after(stop)

const adminForm = { name: "hacked", displayName: "hacked" }

test("비밀번호는 해시로 저장하고, 정보를 다시 저장해도 로그인된다", async () => {
  const { username } = await createMember()
  const user = await User.findOne({ username })
  assert.match(user.password, /^\$2[aby]\$10\$/)
  user.firstName = "Changed"
  await user.save()

  const login = await createClient()("POST", "/user/login", { username, password: "password123" })
  assert.equal(login.status, 302)
})

test("틀린 비밀번호로는 로그인할 수 없다", async () => {
  const { username } = await createMember()
  const response = await createClient()("POST", "/user/login", { username, password: "wrong-password" })
  assert.equal(response.status, 401)
  assert.doesNotMatch(response.body, /wrong-password/)
})

test("같은 이메일로 두 번 가입할 수 없다", async () => {
  const { username } = await createMember()
  const response = await createClient()("POST", "/user/registration", {
    firstName: "A", lastName: "B", username, password: "password123", passwordConfirm: "password123",
  })
  assert.equal(response.status, 400)
  assert.equal(await User.countDocuments({ username }), 1)
})

test("가입할 때 관리자 권한을 요청해도 일반 회원이 된다", async () => {
  await createClient()("POST", "/user/registration", {
    firstName: "A", lastName: "B", username: "evil@example.com",
    password: "password123", passwordConfirm: "password123", isClerk: "true",
  })
  assert.equal((await User.findOne({ username: "evil@example.com" })).isClerk, false)
})

test("손님과 일반 회원은 관리자 기능을 쓸 수 없다", async () => {
  const guest = createClient()
  const { request: member } = await createMember()
  const meal = await Meal.findOne()

  assert.equal((await guest("POST", "/mealkit/category", adminForm)).location, "/user/login")
  assert.equal((await member("POST", "/mealkit/category", adminForm)).status, 403)
  assert.equal((await member("POST", `/mealkit/${meal._id}?_method=DELETE`)).status, 403)
  assert.equal((await member("GET", "/user/dashboard/admin")).status, 403)
  assert.equal(await Category.countDocuments({ name: "hacked" }), 0)
  assert.ok(await Meal.exists({ _id: meal._id }))
})

test("관리자는 카테고리를 추가하고 상품을 수정할 수 있다", async () => {
  await User.create({ firstName: "A", lastName: "D", username: "admin@example.com", password: "password123", isClerk: true })
  const admin = createClient()
  await admin("POST", "/user/login", { username: "admin@example.com", password: "password123" })

  assert.equal((await admin("POST", "/mealkit/category", { name: "vegan", displayName: "Vegan" })).status, 302)
  assert.ok(await Category.exists({ name: "vegan" }))

  const meal = await Meal.findOne()
  assert.equal((await admin("GET", `/mealkit/edit/${meal._id}`)).status, 200)
  const form = {
    name: meal.name, included: meal.included, desc: meal.desc, category: "vegan",
    price: "12.5", cookingTime: "10", servings: "2", calories: "300", topmenu: "no",
  }
  assert.equal((await admin("POST", `/mealkit/${meal._id}?_method=PUT`, form)).status, 302)
  const saved = await Meal.findById(meal._id)
  assert.equal(saved.price, 12.5)
  assert.equal(saved.pic, meal.pic) // 새 이미지를 올리지 않으면 기존 이미지 유지
  assert.equal((await admin("POST", `/mealkit/${meal._id}?_method=PUT`, { ...form, price: "-5" })).status, 400)
})

test("없는 페이지와 잘못된 상품 id는 404를 돌려준다", async () => {
  const guest = createClient()
  assert.equal((await guest("GET", "/nothing")).status, 404)
  assert.equal((await guest("GET", "/order/details/not-an-id")).status, 404)
  assert.equal((await guest("GET", "/healthz")).status, 200)
})
