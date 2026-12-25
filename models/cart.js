const mongoose = require("mongoose")

const cartSchema = new mongoose.Schema({
  // 회원 한 명이 장바구니를 하나만 갖도록 고유 인덱스를 둡니다.
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "Users", required: true, unique: true },
  meals: {
    type: [
      {
        _id: false,
        meal: { type: mongoose.Schema.Types.ObjectId, ref: "mealPackage", required: true },
        quantity: { type: Number, required: true, min: 1 },
      },
    ],
    default: [],
  },
})

module.exports = mongoose.model("Cart", cartSchema)
