const express = require("express")
const bcrypt = require("bcryptjs")
const User = require("../models/User")
const Meal = require("../models/meal")
const Category = require("../models/mealCategory")
const Order = require("../models/order")
const { describe, isEnabled: isPaymentEnabled } = require("../services/payment")
const mailer = require("../lib/mailer")
const viewEngine = require("../renderer")
const asyncHandler = require("../middleware/asyncHandler")
const { isLoggedIn, isLoggedOut, isAdmin } = require("../middleware/user")

const router = express.Router()

// 세션에는 화면에 필요한 값만 담습니다. 비밀번호 해시는 넣지 않습니다.
function logIn(req, user) {
  return new Promise((resolve, reject) => {
    // 로그인할 때 세션 ID를 새로 만들어 세션 고정 공격을 막습니다.
    req.session.regenerate((err) => {
      if (err) return reject(err)
      req.session.user = {
        _id: String(user._id),
        firstName: user.firstName,
        lastName: user.lastName,
        username: user.username,
        isClerk: user.isClerk,
      }
      resolve()
    })
  })
}

function validateRegistration({ firstName, lastName, username, password, passwordConfirm }) {
  const errors = {}
  if (!firstName?.trim()) errors.fName = ["Please enter your first name."]
  if (!lastName?.trim()) errors.lName = ["Please enter your last name."]
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(username?.trim() || "")) errors.username = ["Please enter a valid email."]
  // bcrypt는 72바이트까지만 사용합니다.
  if (!password || password.length < 8 || Buffer.byteLength(password) > 72) {
    errors.password = ["Password should be 8-72 characters long."]
  }
  if (password !== passwordConfirm) errors.passwordConfirm = ["Password is not the same."]
  return errors
}

router.get("/registration", isLoggedOut, (req, res) => res.render("user/registration", { title: "Sign up" }))

router.post("/registration", isLoggedOut, asyncHandler(async (req, res) => {
  const { firstName, lastName, username, password } = req.body
  const errors = validateRegistration(req.body)

  if (Object.keys(errors).length === 0) {
    try {
      const user = await User.create({ firstName, lastName, username, password })
      await logIn(req, user)
      mailer.sendQuietly({
        to: user.username,
        subject: "Welcome to K-Food!",
        html: await viewEngine.render("views/templates/welcomeMail.hbs", {
          user: user.toObject(),
          siteUrl: mailer.siteUrl(),
        }),
      })
      return res.redirect("/user/welcome")
    } catch (err) {
      // 11000은 고유 인덱스 중복 오류입니다. 동시에 가입해도 DB가 막아 줍니다.
      if (err.code !== 11000) throw err
      errors.other = ["This email is already registered."]
    }
  }

  res.status(400).render("user/registration", { firstName, lastName, username, errors })
}))

router.get("/welcome", isLoggedIn, (req, res) => res.render("general/welcome", { title: "Welcome" }))

router.get("/login", isLoggedOut, (req, res) => res.render("user/login", { title: "Log in" }))

router.post("/login", isLoggedOut, asyncHandler(async (req, res) => {
  const { username = "", password = "" } = req.body
  const user = await User.findOne({ username: username.trim().toLowerCase() })

  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).render("user/login", {
      username,
      errors: { others: ["Sorry, your username or password was not correct."] },
    })
  }

  await logIn(req, user)
  res.redirect("/user/dashboard")
}))

router.post("/logout", isLoggedIn, (req, res, next) => {
  req.session.destroy((err) => (err ? next(err) : res.redirect("/user/login")))
})

router.get("/dashboard", isLoggedIn, (req, res) => {
  res.redirect(req.session.user.isClerk ? "/user/dashboard/admin" : "/user/dashboard/user")
})

router.get("/dashboard/admin", isAdmin, asyncHandler(async (req, res) => {
  const [meals, categories] = await Promise.all([Meal.find().lean(), Category.find().lean()])
  const nameOf = new Map(categories.map((c) => [c.name, c.displayName || c.name]))
  res.render("user/dashAdmin", {
    title: "Manage meals",
    meals: meals.map((meal) => ({ ...meal, categoryName: nameOf.get(meal.category) || "None" })),
    categories,
    paymentConsoleUrl: isPaymentEnabled() && process.env.PAYMENT_API_URL,
  })
}))

router.get("/dashboard/user", isLoggedIn, asyncHandler(async (req, res) => {
  const orders = await Order.find({ userId: req.session.user._id }).sort("-createdAt").limit(20).lean()
  res.render("user/dashUser", {
    title: "My orders",
    orders: orders.map((order) => ({ ...order, payment: describe(order) })),
  })
}))

module.exports = router
