const Meal = require("../models/meal")
const Category = require("../models/mealCategory")
const User = require("../models/User")
const meals = require("../sample-data/meals.json")

const categories = [
  { name: "classic", displayName: "Classic" },
  { name: "easy-prep", displayName: "Easy prep" },
]

// 여러 번 실행해도 데이터가 중복되지 않습니다.
async function seed() {
  if ((await Category.countDocuments()) === 0) await Category.insertMany(categories)
  if ((await Meal.countDocuments()) === 0) {
    await Meal.insertMany(meals)
    console.log(`Seeded ${meals.length} meals`)
  }

  // 이전 버전의 예시 상품은 새 사진으로 바꾸고 맵기 정보를 채웁니다. 관리자가 올린 사진(/uploads)은 건드리지 않습니다.
  for (const { name, pic, spice, included } of meals) {
    await Meal.updateOne({ name, pic: /^\/img\/meals\// }, { $set: { pic, spice, included } })
  }

  // 관리자 계정은 코드에 적지 않고 환경 변수로만 만듭니다.
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env
  if (ADMIN_EMAIL && ADMIN_PASSWORD && !(await User.exists({ username: ADMIN_EMAIL.toLowerCase() }))) {
    await User.create({
      firstName: "K-Food",
      lastName: "Admin",
      username: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
      isClerk: true,
    })
    console.log("Created the admin account")
  }
}

module.exports = { seed }

if (require.main === module) {
  require("dotenv").config()
  const mongoose = require("mongoose")
  mongoose
    .connect(process.env.MONGO_DB_CONNECTION_STRING)
    .then(seed)
    .then(() => mongoose.disconnect())
    .catch((err) => {
      console.error(err.message)
      process.exit(1)
    })
}
