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
  spice: { type: Number, enum: [0, 1, 2], default: 0 }, // 0 안 매움, 1 약간 매움, 2 매움
  topmenu: { type: Boolean, default: false },
  pic: { type: String }, // 사진 주소. 예: https://images.unsplash.com/..., /uploads/...
  createdAt: { type: Date, default: Date.now },
})

module.exports = mongoose.model("mealPackage", mealSchema)
