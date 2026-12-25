const express = require("express")
const Meal = require("../models/meal")
const Category = require("../models/mealCategory")
const asyncHandler = require("../middleware/asyncHandler")

const router = express.Router()

router.get("/", asyncHandler(async (req, res) => {
  const meals = await Meal.find().lean()
  const best = meals.filter((meal) => meal.topmenu)
  const quick = meals.filter((meal) => !best.includes(meal)).sort((a, b) => a.cookingTime - b.cookingTime).slice(0, 3)
  res.render("general/home", {
    isHome: true,
    best,
    quick,
    quickLimit: Math.max(...quick.map((meal) => meal.cookingTime)),
    mealCount: meals.length,
    fastest: Math.min(...meals.map((meal) => meal.cookingTime)),
    cheapest: Math.min(...meals.map((meal) => meal.price)),
  })
}))

router.get("/menu", asyncHandler(async (req, res) => {
  const [categories, meals] = await Promise.all([Category.find().sort("displayName").lean(), Meal.find().lean()])
  // 카테고리별로 묶어서 보여 줍니다. 카테고리가 지워진 상품은 Other로 모읍니다.
  const known = new Set(categories.map((category) => category.name))
  const groups = [
    ...categories.map(({ name, displayName }) => ({
      name,
      displayName: displayName || name,
      meals: meals.filter((meal) => meal.category === name),
    })),
    { name: "other", displayName: "Other", meals: meals.filter((meal) => !known.has(meal.category)) },
  ].filter((group) => group.meals.length)
  res.render("general/menu", { title: "Menu", groups, mealCount: meals.length })
}))

module.exports = router
