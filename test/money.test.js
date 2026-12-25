const { test } = require("node:test")
const assert = require("node:assert/strict")
const { calculateTotal } = require("../services/money")
const { parseQuantity } = require("../services/cart")

test("소수 오차 없이 합계를 계산한다", () => {
  assert.equal(calculateTotal([{ price: 0.1, quantity: 1 }, { price: 0.2, quantity: 1 }]), 0.3)
  assert.equal(calculateTotal([{ price: 15.95, quantity: 3 }]), 47.85)
  assert.equal(calculateTotal([]), 0)
})

test("수량은 1부터 20까지의 정수만 허용한다", () => {
  assert.equal(parseQuantity("20"), 20)
  for (const value of ["-1", "0", "21", "1.5", "2abc", "1e1", undefined]) assert.equal(parseQuantity(value), null)
})
