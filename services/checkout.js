const crypto = require("crypto")
const Cart = require("../models/cart")
const Meal = require("../models/meal")
const Order = require("../models/order")
const { OrderError } = require("./errors")
const { calculateTotal } = require("./money")
const { newPayment } = require("./payment")

function createOrderNumber(now = new Date()) {
  const date = now.toISOString().slice(0, 10).replace(/-/g, "")
  return `KF-${date}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`
}

/**
 * 장바구니를 주문으로 바꿉니다.
 *
 * 1. "비어 있지 않은 장바구니"를 찾아 비우는 작업을 한 번에 처리합니다.
 *    주문 버튼을 동시에 두 번 눌러도 상품을 가져가는 요청은 하나뿐입니다.
 * 2. 가격은 화면에서 받지 않고 DB에서 다시 읽습니다.
 * 3. 주문 저장에 실패하면 장바구니를 되돌립니다.
 */
async function checkout(userId) {
  const claimed = await Cart.findOneAndUpdate(
    { userId, "meals.0": { $exists: true } },
    { $set: { meals: [] } },
    { returnDocument: "before" }
  )
  if (!claimed) throw new OrderError("EMPTY_CART", "Your cart is empty.")

  try {
    const meals = await Meal.find({ _id: { $in: claimed.meals.map((item) => item.meal) } })
    const mealById = new Map(meals.map((meal) => [String(meal._id), meal]))

    const details = claimed.meals.map(({ meal: mealId, quantity }) => {
      const meal = mealById.get(String(mealId))
      if (!meal) {
        throw new OrderError("MEAL_NOT_FOUND", "A meal in your cart is no longer available. Please check your cart.")
      }
      return { meal: meal._id, name: meal.name, price: meal.price, quantity }
    })

    const totalPrice = calculateTotal(details)
    return await Order.create({
      orderNumber: createOrderNumber(),
      userId,
      details,
      totalPrice,
      payment: newPayment(totalPrice),
    })
  } catch (err) {
    await Cart.updateOne({ userId }, { $push: { meals: { $each: claimed.meals.map((m) => m.toObject()) } } })
    throw err
  }
}

module.exports = { checkout, createOrderNumber }
