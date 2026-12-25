const Cart = require("../models/cart")
const Meal = require("../models/meal")
const { OrderError } = require("./errors")
const { calculateTotal } = require("./money")

const MAX_QUANTITY = 20

// "2"는 2로 바꾸고 "-3", "0", "1.5", "2abc"는 거절합니다.
// parseInt만 쓰면 "-3"과 "2abc"가 통과합니다.
function parseQuantity(value) {
  if (!/^[1-9]\d{0,2}$/.test(String(value ?? "").trim())) return null
  const quantity = Number(value)
  return quantity <= MAX_QUANTITY ? quantity : null
}

async function getCart(userId) {
  return Cart.findOneAndUpdate({ userId }, {}, { upsert: true, returnDocument: "after", setDefaultsOnInsert: true })
}

async function getCartView(userId) {
  const cart = await (await getCart(userId)).populate("meals.meal")
  const items = cart.meals
    .filter((item) => item.meal) // 관리자가 삭제한 상품은 제외
    .map(({ meal, quantity }) => ({
      _id: String(meal._id),
      name: meal.name,
      pic: meal.pic,
      price: meal.price,
      quantity,
      subtotal: calculateTotal([{ price: meal.price, quantity }]),
    }))
  return { items, totalPrice: calculateTotal(items) }
}

async function addToCart(userId, mealId, rawQuantity) {
  const quantity = parseQuantity(rawQuantity)
  if (!quantity) {
    throw new OrderError("INVALID_QUANTITY", `Quantity must be a whole number from 1 to ${MAX_QUANTITY}.`)
  }
  if (!(await Meal.exists({ _id: mealId }))) {
    throw new OrderError("MEAL_NOT_FOUND", "No such meal was found.")
  }

  await getCart(userId)

  // 이미 담긴 상품이면 수량을 더합니다. 합이 최대 수량을 넘으면 조건에 맞지 않아 수정되지 않습니다.
  const increased = await Cart.updateOne(
    { userId, meals: { $elemMatch: { meal: mealId, quantity: { $lte: MAX_QUANTITY - quantity } } } },
    { $inc: { "meals.$.quantity": quantity } }
  )
  if (increased.modifiedCount) return

  const added = await Cart.updateOne(
    { userId, "meals.meal": { $ne: mealId } },
    { $push: { meals: { meal: mealId, quantity } } }
  )
  if (!added.modifiedCount) {
    throw new OrderError("INVALID_QUANTITY", `You can order up to ${MAX_QUANTITY} of each meal.`)
  }
}

async function setQuantity(userId, mealId, rawQuantity) {
  const quantity = parseQuantity(rawQuantity)
  if (!quantity) {
    throw new OrderError("INVALID_QUANTITY", `Quantity must be a whole number from 1 to ${MAX_QUANTITY}.`)
  }
  await Cart.updateOne({ userId, "meals.meal": mealId }, { $set: { "meals.$.quantity": quantity } })
}

async function getCartCount(userId) {
  const cart = await Cart.findOne({ userId }).lean()
  return cart ? cart.meals.reduce((sum, item) => sum + item.quantity, 0) : 0
}

async function removeFromCart(userId, mealId) {
  await Cart.updateOne({ userId }, { $pull: { meals: { meal: mealId } } })
}

module.exports = { MAX_QUANTITY, parseQuantity, getCartView, getCartCount, addToCart, setQuantity, removeFromCart }
