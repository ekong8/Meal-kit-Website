const mongoose = require("mongoose")

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, required: true, unique: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "Users", required: true, index: true },
    // 상품 가격이 나중에 바뀌어도 주문 기록은 그대로여야 하므로 주문 시점의 이름과 가격을 저장합니다.
    details: [
      {
        _id: false,
        meal: { type: mongoose.Schema.Types.ObjectId, ref: "mealPackage" },
        name: { type: String, required: true },
        price: { type: Number, required: true, min: 0 },
        quantity: { type: Number, required: true, min: 1 },
      },
    ],
    totalPrice: { type: Number, required: true, min: 0 },
  },
  { timestamps: true }
)

module.exports = mongoose.model("Order", orderSchema)
