const mongoose = require("mongoose")

const mealSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  included: { type: String, required: true, trim: true },
  desc: { type: String, required: true, trim: true },
  category: { type: String, required: true },
  price: { type: Number, required: true, min: 0.01 },
  cookingTime: { type: Number, required: true, min: 1 },
  servings: { type: Number, required: true, min: 1 },
  calories: { type: Number, required: true, min: 0 },
  topmenu: { type: Boolean, default: false },
  pic: { type: String }, // 예: /img/meals/bibimbap.jpg
  createdAt: { type: Date, default: Date.now },
})

module.exports = mongoose.model("mealPackage", mealSchema)
