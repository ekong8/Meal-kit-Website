const Meal = require("../models/meal")
const mailer = require("../lib/mailer")
const viewEngine = require("../renderer")

// 주문 영수증 메일. 실패해도 주문에는 영향이 없도록 오류는 기록만 합니다.
async function sendReceipt(user, order) {
  try {
    const meals = await Meal.find({ _id: { $in: order.details.map((item) => item.meal) } }).lean()
    const picOf = new Map(meals.map((meal) => [String(meal._id), meal.pic]))
    const details = order.details.map((item) => {
      const pic = picOf.get(String(item.meal))
      return { ...item, pic: pic && new URL(pic, mailer.siteUrl()).href }
    })
    const html = await viewEngine.render("views/templates/orderReceipt.hbs", { ...order, details, user })
    await mailer.sendQuietly({ to: user.username, subject: "K-Food Order Receipt", html })
  } catch (err) {
    console.error("Failed to create the receipt:", err.message)
  }
}

module.exports = { sendReceipt }
