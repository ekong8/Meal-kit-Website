const express = require("express")
const Meal = require("../models/meal")
const Category = require("../models/mealCategory")
const asyncHandler = require("../middleware/asyncHandler")

const router = express.Router()

router.get("/", asyncHandler(async (req, res) => {
  const meals = await Meal.find().lean()
  res.render("general/home", {
    meals: meals.filter((meal) => meal.topmenu).slice(0, 4),
    mealCount: meals.length,
    fastest: Math.min(...meals.map((meal) => meal.cookingTime)),
  })
}))

router.get("/menu", asyncHandler(async (req, res) => {
  const [categories, meals] = await Promise.all([Category.find().sort("displayName").lean(), Meal.find().lean()])
  const used = new Set(meals.map((meal) => meal.category))
  res.render("general/menu", {
    title: "Menu",
    meals,
    categories: categories.filter((category) => used.has(category.name)),
  })
}))

module.exports = router
