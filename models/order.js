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
    // 결제 기능을 켰을 때 만든 주문에만 있습니다. 금액은 원화입니다.
    payment: {
      type: new mongoose.Schema(
        {
          status: { type: String, enum: ["PENDING", "PAID", "FAILED", "PARTIAL_CANCELED", "CANCELED"], required: true },
          amount: { type: Number, required: true },
          canceledAmount: { type: Number, default: 0 },
          refundedAt: Date,
          tid: String,
          reason: String,
        },
        { _id: false }
      ),
    },
  },
  { timestamps: true }
)

module.exports = mongoose.model("Order", orderSchema)
