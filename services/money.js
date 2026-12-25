// 0.1 + 0.2 === 0.30000000000000004 같은 소수 오차를 피하려고 센트(정수) 단위로 계산합니다.
const toCents = (price) => Math.round(price * 100)

function calculateTotal(items) {
  const cents = items.reduce((sum, item) => sum + toCents(item.price) * item.quantity, 0)
  return cents / 100
}

module.exports = { calculateTotal }
