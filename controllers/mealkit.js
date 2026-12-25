const crypto = require("crypto")
const path = require("path")
const express = require("express")
const Meal = require("../models/meal")
const Category = require("../models/mealCategory")
const Cart = require("../models/cart")
const asyncHandler = require("../middleware/asyncHandler")
const { isAdmin } = require("../middleware/user")

const router = express.Router()

// 이 파일의 모든 기능은 관리자만 쓸 수 있습니다.
router.use(isAdmin)

const IMAGE_TYPES = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif" }

async function validateMeal(body, image, { imageRequired }) {
  const err = {}
  const text = (field, label) => {
    const value = body[field]?.trim()
    if (!value) err[field] = [`${label} is required.`]
    return value
  }
  const number = (field, label, min) => {
    const value = Number(body[field])
    if (!body[field]?.trim() || !Number.isFinite(value) || value < min) {
      err[field] = [`${label} must be a number of ${min} or more.`]
    }
    return value
  }

  const values = {
    name: text("name", "Title"),
    included: text("included", "Included items"),
    desc: text("desc", "Description"),
    category: body.category,
    price: Math.round(number("price", "Price", 0.01) * 100) / 100,
    cookingTime: number("cookingTime", "Cooking time", 1),
    servings: number("servings", "Servings", 1),
    calories: number("calories", "Calories", 0),
    spice: ["1", "2"].includes(body.spice) ? Number(body.spice) : 0,
    topmenu: body.topmenu === "yes",
  }
  if (!["yes", "no"].includes(body.topmenu)) err.topmenu = ["Please select yes or no."]
  if (!(await Category.exists({ name: String(body.category) }))) err.category = ["Please select a category."]
  if (imageRequired && !image) err.image = ["Please upload an image."]
  if (image && !IMAGE_TYPES[image.mimetype]) err.image = ["Only JPG, PNG, WEBP and GIF images are allowed."]

  return { values, err, valid: Object.keys(err).length === 0 }
}

// 사용자가 올린 파일 이름은 쓰지 않고 새 이름을 만듭니다.
async function saveImage(image) {
  const filename = crypto.randomUUID() + IMAGE_TYPES[image.mimetype]
  await image.mv(path.join("public", "uploads", filename))
  return `/uploads/${filename}`
}

const renderForm = async (res, view, data, status = 200) =>
  res.status(status).render(view, { ...data, categories: await Category.find().lean() })

router.get("/create", asyncHandler((req, res) => renderForm(res, "mealkit/create", {})))

router.post("/", asyncHandler(async (req, res) => {
  const image = req.files?.image
  const { values, err, valid } = await validateMeal(req.body, image, { imageRequired: true })
  if (!valid) return renderForm(res, "mealkit/create", { meal: req.body, err }, 400)

  await Meal.create({ ...values, pic: await saveImage(image) })
  res.redirect("/user/dashboard")
}))

router.get("/edit/:id", asyncHandler(async (req, res, next) => {
  const meal = await Meal.findById(req.params.id).lean()
  if (!meal) return next()
  await renderForm(res, "mealkit/edit", { meal: { ...meal, topmenu: meal.topmenu ? "yes" : "no" } })
}))

router.post("/category", asyncHandler(async (req, res) => {
  const name = req.body.name?.trim()
  if (!name) return res.status(400).send("Name is required.")
  if (await Category.exists({ name })) return res.status(409).send("This category already exists.")
  await Category.create({ name, displayName: req.body.displayName?.trim() || name })
  res.redirect("/user/dashboard")
}))

router.delete("/category/:name", asyncHandler(async (req, res) => {
  if (await Meal.exists({ category: req.params.name })) {
    return res.status(409).send("Meals are still using this category.")
  }
  await Category.deleteOne({ name: req.params.name })
  res.redirect("/user/dashboard")
}))

router.put("/:id", asyncHandler(async (req, res, next) => {
  const meal = await Meal.findById(req.params.id)
  if (!meal) return next()

  const image = req.files?.image
  const { values, err, valid } = await validateMeal(req.body, image, { imageRequired: false })
  if (!valid) return renderForm(res, "mealkit/edit", { meal: { ...req.body, _id: meal._id, pic: meal.pic }, err }, 400)

  meal.set(values)
  if (image) meal.pic = await saveImage(image) // 새 이미지를 올렸을 때만 바꿉니다.
  await meal.save()
  res.redirect("/user/dashboard")
}))

router.delete("/:id", asyncHandler(async (req, res) => {
  await Meal.deleteOne({ _id: req.params.id })
  await Cart.updateMany({}, { $pull: { meals: { meal: req.params.id } } })
  res.redirect("/user/dashboard")
}))

module.exports = router
