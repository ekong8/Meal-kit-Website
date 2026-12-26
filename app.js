const express = require("express")
const session = require("express-session")
const fileUpload = require("express-fileupload")
const methodOverride = require("method-override")
const mongoose = require("mongoose")
const viewEngine = require("./renderer")
const asyncHandler = require("./middleware/asyncHandler")
const { getCartCount } = require("./services/cart")

// sessionStore를 넘기지 않으면 메모리에 저장합니다. (테스트용)
function createApp({ sessionStore, secret }) {
  if (!secret) throw new Error("SECRET_KEY 환경 변수가 필요합니다.")

  const app = express()
  const isProduction = process.env.NODE_ENV === "production"

  // Render 같은 서비스는 프록시 뒤에서 실행되므로 HTTPS 여부를 프록시 헤더로 판단합니다.
  if (isProduction) app.set("trust proxy", 1)
  app.disable("x-powered-by")

  app.get("/healthz", (req, res) => {
    const connected = mongoose.connection.readyState === 1
    res.status(connected ? 200 : 503).json({ status: connected ? "ok" : "db-disconnected" })
  })

  app.use(express.static("public"))
  app.use("/payment", require("./controllers/payment"))
  app.use(express.urlencoded({ extended: false }))
  // HTML form은 PUT, DELETE를 보낼 수 없어서 ?_method=PUT 형태로 받습니다. (POST 요청만 허용)
  app.use(methodOverride("_method", { methods: ["POST"] }))
  app.use(fileUpload({ limits: { fileSize: 2 * 1024 * 1024 }, abortOnLimit: true }))

  app.engine(".hbs", viewEngine.engine)
  app.set("view engine", ".hbs")

  app.use(
    session({
      secret,
      store: sessionStore,
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        sameSite: "lax", // 다른 사이트에서 보낸 POST 요청에는 쿠키가 붙지 않습니다. (CSRF 완화)
        secure: isProduction,
        maxAge: 1000 * 60 * 60 * 24,
      },
    })
  )

  app.use(
    asyncHandler(async (req, res, next) => {
      res.locals.user = req.session.user
      res.locals.path = req.path
      // 상단 메뉴에 장바구니 수량을 보여 줍니다.
      if (req.method === "GET" && req.session.user) {
        res.locals.cartCount = await getCartCount(req.session.user._id)
      }
      next()
    })
  )

  app.use("/", require("./controllers/general"))
  app.use("/user", require("./controllers/user"))
  app.use("/mealkit", require("./controllers/mealkit"))
  app.use("/order", require("./controllers/order"))

  app.use((req, res) => {
    res.status(404).render("general/error", {
      title: "Page not found",
      message: "The page you are looking for does not exist.",
    })
  })

  app.use((err, req, res, next) => {
    // 잘못된 형식의 id로 조회하면 Mongoose가 CastError를 던집니다.
    const notFound = err.name === "CastError"
    if (!notFound) console.error(err)
    res.status(notFound ? 404 : 500).render("general/error", {
      title: notFound ? "Not found" : "Something went wrong",
      message: notFound ? "We could not find that item." : "Please try again in a moment.",
    })
  })

  return app
}

module.exports = createApp
