// 사용자에게 그대로 보여줘도 되는 오류입니다.
class OrderError extends Error {
  constructor(code, message) {
    super(message)
    this.name = "OrderError"
    this.code = code
  }
}

module.exports = { OrderError }
