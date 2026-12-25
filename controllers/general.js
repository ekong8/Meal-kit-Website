const express = require("express")
const Meal = require("../models/meal")
const Category = require("../models/mealCategory")
const asyncHandler = require("../middleware/asyncHandler")

const router = express.Router()

router.get("/", asyncHandler(async (req, res) => {
  res.render("general/home", { showHero: true, meals: await Meal.find({ topmenu: true }).lean() })
}))

router.get("/menu", asyncHandler(async (req, res) => {
  const [categories, meals] = await Promise.all([Category.find().sort("displayName").lean(), Meal.find().lean()])
  const groups = categories
    .map((category) => ({
      displayName: category.displayName || category.name,
      meals: meals.filter((meal) => meal.category === category.name),
    }))
    .filter((group) => group.meals.length)
  res.render("general/menu", { groups })
}))

module.exports = router
